/**
 * merchant-otp — رمزُ التحقّق من جوّال التاجر (v17.48)
 * ═══════════════════════════════════════════════════════════════════════════
 *   send    { op, purpose: 'register' | 'change_phone', phone, captcha? }  ⇒ { ok, resend_in, expires_in }
 *   verify  { op, purpose, phone, code }                                  ⇒ { ok, verified, proof? }
 *   والرفضُ { ok: false, code, retry_after?, attempts_left? }
 *
 *  - المشتري لا يصل هنا: التسجيلُ لمتجرٍ جديد، والتغييرُ لتاجرٍ داخلٍ بجلسته.
 *  - الإعدادُ `merchant_phone_otp` مطفأٌ أو لا يُقرأ ⇒ `OFF`، ولا رسالةَ ولا كتابة.
 *  - الرمزُ نولّده نحن ولا يعود في جوابٍ ولا يُكتب في سجلٍّ ولا جدول: في القاعدة بصمتُه وحدها، ومفتاحُها ليس فيها.
 *  - الحدودُ والحكمُ في القاعدة (`merchant_otp_reserve` · `merchant_otp_verify`)، وتُسأل قبل المزوّد لا بعده.
 *  - 🪤 التسجيلُ بابٌ عامٌّ يُنفِق مالاً: رمزُ الكابتشا يُفحص أوّلاً، فلا يحرق غريبٌ حصّةَ رقمٍ ليس له. والفحصُ عند
 *    GoTrue كما في `phone-login`: سرُّ Cloudflare عندها وحدها.
 *  - 🪤 `x-forwarded-for` تُمرَّر حرفيّاً ولا تُحسب هنا: `_taki_client_ip()` تعدّ من آخرها، وGoTrue من أوّلها.
 *  - المزوّدُ لم يُجب في الوقت ⇒ الرمزُ يبقى صالحاً ويُقال إنه قد يصل (`uncertain`): لا نعرف أنه لم يُرسَل.
 *
 *  ops_*  لأمر التشغيل على الخادم (`supabase/ops/set-otp-key.sh`) بمفتاح الخدمة وحده: الرصيدُ، ورسالةُ تجربةٍ تمرّ من
 *         الطريق نفسِه والمفتاحُ ما زال مطفأً. ومن غيره جوابُها جوابُ طلبٍ لا نعرفه.
 */

import { createClient } from 'npm:@supabase/supabase-js@2';
import { CORS, hmacSha256Hex, json, newCode, readBalance, saudiMobile, sendSms, sixDigits, timingSafeEqual } from './helpers.ts';

const URL_ = Deno.env.get('SUPABASE_URL') ?? '';
const SERVICE_KEY = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') ?? '';
const ANON_KEY = Deno.env.get('SUPABASE_ANON_KEY') ?? '';
const AUTH_WAIT_MS = 6_000;

const STATUS: Record<string, number> = {
    OFF: 403, BAD_REQUEST: 400, BAD_PHONE: 400, AUTH_REQUIRED: 401, NOT_A_MERCHANT: 403, PHONE_TAKEN: 409, SAME_PHONE: 409,
    CAPTCHA: 400, WAIT: 429, HOURLY_LIMIT: 429, BUSY: 503, SEND_FAILED: 503, NO_CODE: 409, EXPIRED: 410, WRONG_CODE: 400, TOO_MANY_ATTEMPTS: 429,
};
const PURPOSES = ['register', 'change_phone'];

class Refusal extends Error {
    constructor(readonly code: string, readonly more: Record<string, unknown> = {}) { super(code); }
}

/** عميلُ الخدمة لهذا الطلب، وعنوانُ صاحبه معه كما وصل. */
const clientFor = (xff: string) => createClient(URL_, SERVICE_KEY, {
    auth: { persistSession: false, autoRefreshToken: false },
    global: { headers: xff ? { 'x-forwarded-for': xff } : {} },
});
type Db = ReturnType<typeof clientFor>;

/** دالّةُ القاعدة تقول `{ ok:false, code }` فيصير رفضاً، وما تعذّر سؤالُها عنه يصير `trouble`. */
async function ask(db: Db, fn: string, args: Record<string, unknown>, trouble: string): Promise<Record<string, unknown>> {
    const { data, error } = await db.rpc(fn, args);
    if (error || !data) {
        console.error('merchant-otp:', fn, error?.code || 'no data');
        throw new Refusal(trouble);
    }
    if (data.ok !== true) {
        const { ok: _, code, ...more } = data;
        throw new Refusal(String(code), more);
    }
    return data;
}

async function isOn(db: Db): Promise<boolean> {
    const { data, error } = await db.from('platform_settings').select('value').eq('key', 'merchant_phone_otp').maybeSingle();
    return !error && data?.value?.enabled === true;
}

/** صاحبُ الجلسة، أو `null` لزائر. وخدمةُ دخولٍ لا تُجيب ليست «زائراً»: يُعاد الطلب. */
async function sessionUser(db: Db, bearer: string, trouble: string): Promise<string | null> {
    if (!bearer || bearer === ANON_KEY) return null;
    const { data, error } = await db.auth.getUser(bearer);
    if (data?.user?.id) return data.user.id;
    const status = Number(error?.status ?? 0);
    if (status < 400 || status === 429 || status >= 500) throw new Refusal(trouble);
    return null;
}

/** بريدٌ لا يملكه أحد: GoTrue تفحص الكابتشا قبل أن تبحث عنه، فـ«بياناتٌ خاطئة» تعني أن الرمزَ قُبل. */
async function passCaptcha(token: string, xff: string): Promise<void> {
    if (!token) throw new Refusal('CAPTCHA');
    let why = '';
    try {
        const res = await fetch(`${URL_}/auth/v1/token?grant_type=password`, {
            method: 'POST',
            headers: {
                'apikey': ANON_KEY,
                'Authorization': `Bearer ${ANON_KEY}`,
                'Content-Type': 'application/json',
                ...(xff ? { 'x-forwarded-for': xff } : {}),
            },
            body: JSON.stringify({
                email: `${crypto.randomUUID()}@no-such-account.invalid`,
                password: crypto.randomUUID(),
                gotrue_meta_security: { captcha_token: token },
            }),
            signal: AbortSignal.timeout(AUTH_WAIT_MS),
        });
        why = String((await res.json().catch(() => null))?.error_code || '');
    } catch { /* لم تُجب */ }
    if (why === 'captcha_failed') throw new Refusal('CAPTCHA');
    if (why !== 'invalid_credentials') throw new Refusal('SEND_FAILED');
}

/** بصمةُ عنوان الجهاز تُحسب بمفتاحٍ مشتقٍّ لا بمفتاح الخدمة. */
const ipKey = () => hmacSha256Hex(SERVICE_KEY, 'merchant-otp:ip');
const codeHash = (id: string, phone: string, purpose: string, code: string) => hmacSha256Hex(SERVICE_KEY, `${id}:${phone}:${purpose}:${code}`);

async function send(db: Db, purpose: string, phone: string, user: string | null, trial = false) {
    const id = crypto.randomUUID();
    const code = newCode();
    const got = await ask(db, 'merchant_otp_reserve', {
        p_id: id, p_purpose: purpose, p_phone: phone, p_hash: await codeHash(id, phone, purpose, code),
        p_ip_key: await ipKey(), p_user: user, p_trial: trial,
    }, 'SEND_FAILED');
    const delivery = await sendSms(Deno.env.get('OTP_API_KEY') ?? '', Deno.env.get('OTP_TEMPLATE_ID') ?? '', phone, code);
    // ما لم يُكتب يبقى «نودي المزوّد»: يُحسب كأنه أُرسل، والرمزُ صالح.
    const { error } = await db.rpc('merchant_otp_delivery', { p_id: id, p_delivery: delivery });
    if (error) console.error('merchant-otp: merchant_otp_delivery', error.code);
    if (delivery === 'failed') throw new Refusal('SEND_FAILED', { retry_after: got.resend_in });
    return { ok: true, resend_in: got.resend_in, expires_in: got.expires_in, ...(delivery === 'unknown' ? { uncertain: true } : {}) };
}

async function verify(db: Db, purpose: string, phone: string, code: string, user: string | null, trial = false) {
    const open = await ask(db, 'merchant_otp_open', { p_purpose: purpose, p_phone: phone, p_user: user, p_trial: trial }, 'BUSY');
    const id = String(open.id);
    const got = await ask(db, 'merchant_otp_verify', {
        p_id: id, p_hash: await codeHash(id, phone, purpose, code), p_ip_key: await ipKey(), p_user: user, p_trial: trial,
    }, 'BUSY');
    return { ok: true, verified: true, ...(got.proof ? { proof: got.proof } : {}) };
}

async function answer(body: Record<string, unknown>, bearer: string, xff: string): Promise<unknown> {
    const db = clientFor(xff);
    const op = String(body.op || '');
    const phone = saudiMobile(body.phone);
    const code = sixDigits(body.code);

    if (op.startsWith('ops_') && timingSafeEqual(bearer, SERVICE_KEY)) {
        if (op === 'ops_balance') {
            const key = Deno.env.get('OTP_API_KEY') ?? '';
            const got = key ? await readBalance(key) : { why: 'KEY_MISSING' };
            return 'balance' in got ? { ok: true, balance: got.balance } : { ok: false, code: got.why };
        }
        if (!phone) throw new Refusal('BAD_PHONE');
        if (op === 'ops_send') return await send(db, 'register', phone, null, true);
        if (op === 'ops_verify' && code) return await verify(db, 'register', phone, code, null, true);
    }

    const purpose = String(body.purpose || '');
    if (!['send', 'verify'].includes(op) || !PURPOSES.includes(purpose)) throw new Refusal('BAD_REQUEST');
    if (!(await isOn(db))) throw new Refusal('OFF');
    if (!phone) throw new Refusal('BAD_PHONE');
    if (op === 'verify' && !code) throw new Refusal('BAD_REQUEST');

    if (op === 'send' && purpose === 'register') await passCaptcha(String(body.captcha || ''), xff);
    // التسجيلُ لا يحتاج جلسة، لكنّ من دخل بحساب Google ليصير تاجراً يُربط تحقّقُه بحسابه.
    const user = await sessionUser(db, bearer, op === 'send' ? 'SEND_FAILED' : 'BUSY');
    if (purpose === 'change_phone' && !user) throw new Refusal('AUTH_REQUIRED');
    return op === 'send' ? await send(db, purpose, phone, user) : await verify(db, purpose, phone, code, user);
}

Deno.serve(async (req: Request) => {
    if (req.method === 'OPTIONS') return new Response('ok', { headers: CORS });
    if (req.method !== 'POST') return json(405, { ok: false, code: 'BAD_REQUEST' });
    try {
        if (!URL_ || !SERVICE_KEY || !ANON_KEY) throw new Refusal('BUSY');
        const body = await req.json().catch(() => null);
        if (!body || typeof body !== 'object') throw new Refusal('BAD_REQUEST');
        const bearer = (req.headers.get('authorization') || '').replace(/^Bearer\s+/i, '');
        return json(200, await answer(body, bearer, req.headers.get('x-forwarded-for') || ''));
    } catch (e) {
        if (e instanceof Refusal) return json(STATUS[e.code] ?? 503, { ok: false, code: e.code, ...e.more });
        console.error('merchant-otp:', (e as Error)?.name);   // الاسمُ وحده: نصُّ الخطأ قد يحمل رقماً
        return json(503, { ok: false, code: 'BUSY' });
    }
});
