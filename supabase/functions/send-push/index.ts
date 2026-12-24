/**
 * send-push — إشعارُ الجهاز بقنواته الثلاث: المتصفّح (Web Push) · أبل (APNs) · جوجل (FCM)
 * ═══════════════════════════════════════════════════════════════════════════════════
 * تناديها القاعدةُ وحدها (`handle_notification_push` ⇐ `pg_net`) عند كلّ إشعارٍ لمن له جهازٌ مسجَّل.
 *
 * الأمان: المفاتيحُ من البيئة ومن الخزنة (`app_secrets`، تقرؤها `service_role` وحدها) ولا يخرج منها
 * شيءٌ في ردٍّ ولا سجلّ — ولا رمزُ جهاز. وعنوانُ المتصفّح يكتبه صاحبُه في صفّه ⇒ لا يُرسَل إلّا إلى
 * خدمات الدفع المعروفة، وإلّا صار الخادمُ يطرق أيَّ عنوانٍ يختاره زائر.
 *
 * العقد مع `sw.js` ومع التطبيق: `notifId` وحده يصل الجهاز، وصفحةُ الإشعارات تعرف منه الوجهة
 * (`/notifications?open=…`). و`data.url` للنسخ التي لم تُحدَّث بعد.
 *
 * و`{"check":true}` تسأل أبل وجوجل هل يقبلان المفتاح — برمزٍ وهميّ، فلا يصل أحداً شيء. يناديها
 * `supabase/ops/set-push-keys.sh` قبل أن يفتح القناةَ للتطبيق.
 */
import { createClient } from 'npm:@supabase/supabase-js@2';
import webpush from 'npm:web-push@3.6.7';
import { p256 } from 'npm:@noble/curves@2.5.2/nist.js';

const VAPID_PUBLIC = Deno.env.get('VAPID_PUBLIC_KEY') || '';
const VAPID_PRIVATE = Deno.env.get('VAPID_PRIVATE_KEY') || '';
const VAPID_SUBJECT = Deno.env.get('VAPID_SUBJECT') || 'mailto:support@takisa.net';
const PUSH_SECRET = Deno.env.get('PUSH_SHARED_SECRET') || '';

const APP_ID = 'net.takisa.app';
const TTL_SECONDS = 86400;
/** القاعدةُ تقطع النداءَ بعد خمس ثوانٍ (`timeout_milliseconds`) — فيُعرف الجوابُ قبلها. */
const DEADLINE_MS = 4000;
/** أجهزةٌ لحسابٍ واحد. (والتطبيقُ محدودٌ في القاعدة: `device_push_claim`.) */
const MAX_BROWSERS = 20;

if (VAPID_PUBLIC && VAPID_PRIVATE) webpush.setVapidDetails(VAPID_SUBJECT, VAPID_PUBLIC, VAPID_PRIVATE);

const db = createClient(
    Deno.env.get('SUPABASE_URL')!,
    Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!,
    { auth: { persistSession: false } },
);

const utf8 = new TextEncoder();

/** مقارنةٌ لا يفضح زمنُها كم حرفاً صحّ من السرّ. */
function timingSafeEqual(a: string, b: string): boolean {
    const x = utf8.encode(a);
    const y = utf8.encode(b);
    if (x.length !== y.length) return false;
    let diff = 0;
    for (let i = 0; i < x.length; i++) diff |= x[i] ^ y[i];
    return diff === 0;
}

const json = (body: unknown, status = 200) =>
    new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });

/** سقفُ أبل وجوجل والمتصفّحات نحو ٤ كيلوبايت، وما زاد يُرفض كلُّه بلا كلمة ⇒ يُقصّ النصُّ عند حرفٍ كامل. */
function clip(text: string, max: number): string {
    let used = 5;   // علامتا التنصيص و«…»
    let out = '';
    for (const ch of text) {
        used += utf8.encode(JSON.stringify(ch)).length - 2;
        if (used > max) return `${out}…`;
        out += ch;
    }
    return text;
}

interface Note { title: string; body: string; type: string; notifId: string }

/** رفضٌ أجابت به الخدمةُ نفسُها — نصُّه لنا. */
class Refused extends Error {}

/** ما جرى مع جهازٍ واحد. `why`: ما قالته الخدمةُ نفسُها — يُعدّ في الردّ ولا يحمل رمزَ جهاز. */
interface Outcome { sent: boolean; dead?: boolean; deadAt?: number; why?: string }

/** اسمُ الخطأ لا نصُّه: النصُّ قد يحمل ما لا يُعاد في ردّ. */
const failure = (e: unknown): Outcome => ({ sent: false, why: e instanceof Refused ? e.message : (e as Error)?.name });

// ── مفاتيحُ التطبيقين (الخزنة) ────────────────────────────────────────────────

const APP_KEYS = ['apns_key_p8', 'apns_key_id', 'apns_team_id', 'fcm_service_account'];
let keys: { at: number; map: Record<string, string> } | null = null;

async function appKeys(): Promise<Record<string, string>> {
    if (keys && Date.now() - keys.at < 60_000) return keys.map;
    const { data, error } = await db.from('app_secrets').select('key,value').in('key', APP_KEYS);
    if (error) throw new Refused('KEYS_READ_FAILED');
    const map = Object.fromEntries((data ?? []).map((r: { key: string; value: string }) => [r.key, r.value]));
    keys = { at: Date.now(), map };
    return map;
}

const base64url = (bytes: Uint8Array): string =>
    btoa(String.fromCharCode(...bytes)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
const part = (value: unknown): string => base64url(utf8.encode(JSON.stringify(value)));

/** محتوى ملفّ مفتاحٍ خاصّ بصيغة PKCS#8 (نصُّ PEM). */
const pemBytes = (pem: string): Uint8Array =>
    Uint8Array.from(atob(pem.replace(/-----[^-]+-----|\s/g, '')), (c) => c.charCodeAt(0));

// ── المتصفّح ─────────────────────────────────────────────────────────────────

const PUSH_SERVICES = ['googleapis.com', 'google.com', 'mozilla.com', 'push.apple.com', 'notify.windows.com'];

function isPushService(endpoint: string): boolean {
    try {
        const u = new URL(endpoint);
        return u.protocol === 'https:' && u.port === ''
            && PUSH_SERVICES.some((host) => u.hostname.endsWith(`.${host}`));
    } catch { return false; }
}

async function toBrowser(sub: { endpoint: string; p256dh: string; auth: string }, note: Note, signal: AbortSignal): Promise<Outcome> {
    if (!VAPID_PUBLIC || !VAPID_PRIVATE) return { sent: false, why: 'VAPID_UNSET' };
    if (!isPushService(sub.endpoint)) return { sent: false, why: 'unknown push service' };
    try {
        const open = note.notifId ? `/notifications?open=${encodeURIComponent(note.notifId)}` : '/notifications';
        const req = webpush.generateRequestDetails(
            { endpoint: sub.endpoint, keys: { p256dh: sub.p256dh, auth: sub.auth } },
            JSON.stringify({ ...note, data: { url: open } }),
            { TTL: TTL_SECONDS, urgency: 'normal' },
        );
        const res = await fetch(req.endpoint, { method: 'POST', headers: req.headers, body: req.body, redirect: 'manual', signal });
        await res.body?.cancel();
        return { sent: res.ok, dead: res.status === 404 || res.status === 410, why: String(res.status) };
    } catch (e) { return failure(e); }
}

// ── أبل ──────────────────────────────────────────────────────────────────────

/**
 * توقيعُ الهويّة عند أبل يعيش ساعةً ولا يُبدَّل أكثرَ من مرّةٍ كلَّ عشرين دقيقة (وإلّا `429`). والعاملُ هنا
 * يعيش دقيقة، ولا ذاكرةَ مشتركة ⇒ كلُّ عاملٍ يصنع **التوقيعَ نفسَه حرفاً بحرف**: وقتٌ مقرَّبٌ إلى أربعين
 * دقيقة، وتوقيعٌ بلا عشوائيّة (RFC 6979 — و`crypto.subtle` عشوائيّ).
 */
async function apnsBearer(k: Record<string, string>): Promise<string> {
    const head = part({ alg: 'ES256', kid: k.apns_key_id });
    const claims = part({ iss: k.apns_team_id, iat: Math.floor(Date.now() / 1000 / 2400) * 2400 });
    const key = await crypto.subtle.importKey(
        'pkcs8', pemBytes(k.apns_key_p8), { name: 'ECDSA', namedCurve: 'P-256' }, true, ['sign']);
    const { d } = await crypto.subtle.exportKey('jwk', key);
    const secret = Uint8Array.from(atob(d!.replace(/-/g, '+').replace(/_/g, '/')), (c) => c.charCodeAt(0));
    return `${head}.${claims}.${base64url(p256.sign(utf8.encode(`${head}.${claims}`), secret, { lowS: false }))}`;
}

async function toIphone(token: string, note: Note, k: Record<string, string>, signal: AbortSignal): Promise<Outcome> {
    if (!k.apns_key_p8 || !k.apns_key_id || !k.apns_team_id) return { sent: false, why: 'NO_KEY' };
    try {
        const res = await fetch(`https://api.push.apple.com/3/device/${token}`, {
            method: 'POST',
            headers: {
                authorization: `bearer ${await apnsBearer(k)}`,
                'apns-topic': APP_ID,
                'apns-push-type': 'alert',
                'apns-priority': '10',
                'apns-expiration': String(Math.floor(Date.now() / 1000) + TTL_SECONDS),
                ...(note.notifId && note.notifId.length <= 64 ? { 'apns-collapse-id': note.notifId } : {}),
            },
            body: JSON.stringify({ aps: { alert: { title: note.title, body: note.body }, sound: 'default' }, notifId: note.notifId }),
            signal,
        });
        const answer = await res.json().catch(() => ({}));
        const why = `${res.status} ${answer.reason ?? ''}`.trim();
        // «غيرُ مسجَّل» معه وقتُه: جهازٌ أعاد التسجيلَ بعده حيّ
        if (res.status === 410) return { sent: false, dead: true, deadAt: answer.timestamp, why };
        return { sent: res.ok, dead: ['BadDeviceToken', 'DeviceTokenNotForTopic'].includes(answer.reason), why };
    } catch (e) { return failure(e); }
}

// ── جوجل ─────────────────────────────────────────────────────────────────────

let fcm: { until: number; token: string } | null = null;

async function fcmBearer(account: { client_email: string; private_key: string }, signal: AbortSignal): Promise<string> {
    const now = Math.floor(Date.now() / 1000);
    if (fcm && fcm.until > now) return fcm.token;
    const aud = 'https://oauth2.googleapis.com/token';
    const body = `${part({ alg: 'RS256', typ: 'JWT' })}.${part({
        iss: account.client_email, scope: 'https://www.googleapis.com/auth/firebase.messaging', aud, iat: now, exp: now + 3600,
    })}`;
    const key = await crypto.subtle.importKey(
        'pkcs8', pemBytes(account.private_key), { name: 'RSASSA-PKCS1-v1_5', hash: 'SHA-256' }, false, ['sign']);
    const signature = new Uint8Array(await crypto.subtle.sign('RSASSA-PKCS1-v1_5', key, utf8.encode(body)));
    const res = await fetch(aud, {
        method: 'POST',
        body: new URLSearchParams({ grant_type: 'urn:ietf:params:oauth:grant-type:jwt-bearer', assertion: `${body}.${base64url(signature)}` }),
        signal,
    });
    const answer = await res.json().catch(() => ({}));
    if (!answer.access_token) throw new Refused(`oauth ${res.status} ${answer.error ?? ''}`.trim());
    fcm = { until: now + Number(answer.expires_in ?? 0) - 300, token: answer.access_token };
    return fcm.token;
}

async function toAndroid(token: string, note: Note, k: Record<string, string>, signal: AbortSignal, dryRun = false): Promise<Outcome> {
    if (!k.fcm_service_account) return { sent: false, why: 'NO_KEY' };
    try {
        const account = JSON.parse(k.fcm_service_account);
        const res = await fetch(`https://fcm.googleapis.com/v1/projects/${encodeURIComponent(account.project_id)}/messages:send`, {
            method: 'POST',
            headers: { authorization: `Bearer ${await fcmBearer(account, signal)}`, 'Content-Type': 'application/json' },
            body: JSON.stringify({
                validate_only: dryRun,
                message: {
                    token,
                    notification: { title: note.title, body: note.body },
                    data: { notifId: note.notifId },
                    android: {
                        priority: 'HIGH',
                        ttl: `${TTL_SECONDS}s`,
                        notification: { channel_id: 'taki', ...(note.notifId ? { tag: note.notifId } : {}) },
                    },
                },
            }),
            signal,
        });
        const answer = await res.json().catch(() => ({}));
        const code = answer.error?.details?.find((d: { errorCode?: string }) => d.errorCode)?.errorCode ?? answer.error?.status ?? '';
        return { sent: res.ok, dead: code === 'UNREGISTERED', why: `${res.status} ${code}`.trim() };
    } catch (e) { return failure(e); }
}

// ── الباب ────────────────────────────────────────────────────────────────────

/** هل تقبل أبل وجوجل مفتاحَينا؟ رمزٌ وهميّ: «رمزُ الجهاز خطأ» يعني أن المفتاحَ نفسَه قُبل. */
async function check(signal: AbortSignal): Promise<Response> {
    keys = fcm = null;   // المفتاحُ حُفظ للتوّ: لا يُجاب بما قُرئ قبله
    const k = await appKeys();
    const note = { title: 'TAKI', body: 'TAKI', type: 'check', notifId: '' };
    const [ios, android] = await Promise.all([
        toIphone('0'.repeat(64), note, k, signal),
        toAndroid('0'.repeat(64), note, k, signal, true),
    ]);
    return json({
        ios: ios.why === '400 BadDeviceToken' ? 'ok' : ios.why,
        android: android.why === '400 INVALID_ARGUMENT' ? 'ok' : android.why,
    });
}

Deno.serve(async (req: Request) => {
    if (req.method !== 'POST') return json({ error: 'METHOD_NOT_ALLOWED' }, 405);
    if (!PUSH_SECRET) return json({ error: 'PUSH_SECRET_UNSET' }, 503);
    if (!timingSafeEqual(req.headers.get('x-push-secret') || '', PUSH_SECRET)) return json({ error: 'UNAUTHORIZED' }, 401);

    const p: Record<string, unknown> = await req.json().catch(() => null) ?? {};
    const signal = AbortSignal.timeout(DEADLINE_MS);
    try {
        if (p.check === true) return await check(signal);

        const userId = String(p.userId ?? '');
        if (!userId) return json({ error: 'MISSING_USER' }, 400);

        const [who, browsers, phones] = await Promise.all([
            db.from('users').select('preferred_lang').eq('id', userId).maybeSingle(),
            db.from('push_subscriptions').select('endpoint,p256dh,auth').eq('user_id', userId)
                .order('last_used_at', { ascending: false }).limit(MAX_BROWSERS),
            db.from('device_push_tokens').select('token,platform').eq('user_id', userId),
        ]);
        if (browsers.error || phones.error) return json({ error: 'DEVICES_READ_FAILED' }, 500);

        // لغةُ صاحب الجهاز — تُحسم هنا مرّةً: الجهازُ يعرض ما يصله كما هو
        const lang = who.data?.preferred_lang === 'en' ? 'en' : 'ar';
        const pick = (en: unknown, ar: unknown) => String((lang === 'en' ? en || ar : ar) ?? '');
        const note: Note = {
            title: clip(pick(p.titleEn, p.titleAr) || 'TAKI', 300),
            body: clip(pick(p.bodyEn, p.bodyAr), 1800),
            type: String(p.type ?? 'system'),
            notifId: String(p.notifId ?? ''),
        };

        const k = phones.data.length ? await appKeys() : {};
        const jobs: { channel: string; table: string; column: string; id: string; done: Promise<Outcome> }[] = [
            ...browsers.data.map((s) => ({
                channel: 'web', table: 'push_subscriptions', column: 'endpoint', id: s.endpoint, done: toBrowser(s, note, signal),
            })),
            ...phones.data.map((d) => ({
                channel: d.platform, table: 'device_push_tokens', column: 'token', id: d.token,
                done: d.platform === 'ios' ? toIphone(d.token, note, k, signal) : toAndroid(d.token, note, k, signal),
            })),
        ];

        let sent = 0;
        let dropped = 0;
        const problems: Record<string, number> = {};
        await Promise.all(jobs.map(async (job) => {
            const o = await job.done;
            if (o.sent) { sent++; return; }
            const label = `${job.channel}: ${o.why}`;
            problems[label] = (problems[label] ?? 0) + 1;
            if (!o.dead) return;
            // جهازٌ لم يعد موجوداً: يُمحى فلا يُطرق عند كلّ إشعار
            let gone = db.from(job.table).delete({ count: 'exact' }).eq(job.column, job.id);
            if (o.deadAt) gone = gone.lte('last_used_at', new Date(o.deadAt).toISOString());
            const { count } = await gone;   // قبل الجمع: `dropped += await …` تقرأ العددَ القديم فيضيع عدُّ جارٍ
            dropped += count ?? 0;
        }));

        const failed = jobs.length - sent;
        if (failed > dropped) console.warn('send-push:', JSON.stringify(problems));
        return json({ sent, failed, dropped, lang, problems });
    } catch (e) {
        const { why } = failure(e);
        console.error('send-push:', why);
        return json({ error: why }, 500);
    }
});
