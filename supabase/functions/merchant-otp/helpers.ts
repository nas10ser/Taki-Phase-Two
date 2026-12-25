/**
 * helpers.ts — أدواتُ `merchant-otp`: الرقمُ والرمزُ والبصمةُ ومزوّدُ الرسائل (v17.48)
 */

const enc = new TextEncoder();

export const CORS: Record<string, string> = {
    'Access-Control-Allow-Origin': '*',
    'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
    'Access-Control-Allow-Methods': 'POST, OPTIONS',
};
export const json = (status: number, body: unknown): Response =>
    new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json', ...CORS } });

export async function hmacSha256Hex(key: string, msg: string): Promise<string> {
    const k = await crypto.subtle.importKey('raw', enc.encode(key), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
    const sig = await crypto.subtle.sign('HMAC', k, enc.encode(msg));
    return [...new Uint8Array(sig)].map((b) => b.toString(16).padStart(2, '0')).join('');
}

/** مقارنةٌ لا يقول وقتُها كم حرفاً تطابق. */
export function timingSafeEqual(a: string, b: string): boolean {
    const x = enc.encode(a), y = enc.encode(b);
    if (x.length !== y.length) return false;
    let diff = 0;
    for (let i = 0; i < x.length; i++) diff |= x[i] ^ y[i];
    return diff === 0;
}

/** الأرقامُ العربيّةُ والفارسيّةُ لاتينيّة، وبلا الفراغات والشرطات والأقواس وعلامات الاتّجاه التي تأتي مع اللصق. */
const digits = (raw: unknown): string =>
    (typeof raw === 'string' && raw.length <= 40 ? raw : '')
        .replace(/[٠-٩]/g, (d) => String(d.charCodeAt(0) - 0x0660))
        .replace(/[۰-۹]/g, (d) => String(d.charCodeAt(0) - 0x06F0))
        .replace(/[\s()\-\u200e\u200f\u202a-\u202e\u2066-\u2069]/g, '');

/** `05…` · `5…` · `9665…` · `+9665…` ⇐ `9665XXXXXXXX`، أو `''` لما ليس جوّالاً سعوديّاً. */
export const saudiMobile = (raw: unknown): string => {
    const m = /^(?:\+|00)?(?:966)?0*(5\d{8})$/.exec(digits(raw));
    return m ? '966' + m[1] : '';
};

/** ستُّ خانات، أو `''`. */
export const sixDigits = (raw: unknown): string => (/^\d{6}$/.exec(digits(raw)) || [''])[0];

/** رمزٌ من ستّ خاناتٍ متساوي الاحتمال: ما فوق آخر مليونٍ كامل يُعاد سحبُه، وإلّا رجحت الأرقامُ الأولى. */
export function newCode(): string {
    const top = Math.floor(0x1_0000_0000 / 1_000_000) * 1_000_000;
    const box = new Uint32Array(1);
    do crypto.getRandomValues(box); while (box[0] >= top);
    return String(box[0] % 1_000_000).padStart(6, '0');
}

// ── مزوّدُ الرسائل (Authentica) ─────────────────────────────────────────────
const API = 'https://api.authentica.sa/api/v2';
/** مع انتظار خدمة الدخول أقلُّ من سقف الشاشة (عشرون ثانية): تسمع الجوابَ لا الصمت. */
const SMS_WAIT_MS = 10_000;
const headers = (key: string) => ({ 'X-Authorization': key, 'Accept': 'application/json', 'Content-Type': 'application/json' });

/** ما نعرفه عن الرسالة: قَبِلها · رفضها فلا رمزَ عند أحد · لم يقل، فقد تصل. */
export type Delivery = 'sent' | 'failed' | 'unknown';

/** الخطأُ قبل أن يخرج الطلب (عنوانٌ لا يُعرف أو بابٌ مغلق): لم يصله شيء. وما بعده لا نعرف. */
const neverLeft = (e: unknown): boolean => /\(connect\)|dns error|connection refused/i.test(String((e as Error)?.message || ''));

/** 🔇 لا يُكتب في السجلّ رقمٌ ولا رمز: كلُّ خانةٍ في كلام المزوّد تصير «#». */
const quiet = (s: unknown): string => String(s ?? '').replace(/[\d٠-٩۰-۹]/g, '#').slice(0, 160);

export async function sendSms(key: string, template: string, phone: string, code: string): Promise<Delivery> {
    let status = 0;
    try {
        const res = await fetch(`${API}/send-otp`, {
            method: 'POST',
            headers: headers(key),
            body: JSON.stringify({ method: 'sms', phone: `+${phone}`, otp: code, ...(/^\d+$/.test(template) ? { template_id: Number(template) } : {}) }),
            signal: AbortSignal.timeout(SMS_WAIT_MS),
        });
        status = res.status;
        const body = await res.json().catch(() => null);
        if (res.ok && body?.success === true) return 'sent';
        console.error('merchant-otp: provider', status, quiet(body?.message ?? body?.errors?.[0]?.message));
        // جوابٌ من وسيطٍ في الطريق، أو قبولٌ لا يُقرأ: قد يكون المزوّدُ أرسلها.
        return (res.ok && body === null) || status === 502 || status === 504 || status >= 520 ? 'unknown' : 'failed';
    } catch (e) {
        console.error('merchant-otp: provider', status || 'no answer', quiet((e as Error)?.name));
        return neverLeft(e) ? 'failed' : 'unknown';
    }
}

/** الرصيدُ كما يكتبه المزوّد (نصٌّ)، أو سببُ تعذّره: المفتاحُ مرفوض، أو لا جوابَ منه. */
export async function readBalance(key: string): Promise<{ balance: string } | { why: 'KEY_REJECTED' | 'NO_ANSWER' }> {
    try {
        const res = await fetch(`${API}/balance`, { headers: headers(key), signal: AbortSignal.timeout(SMS_WAIT_MS) });
        const body = await res.json().catch(() => null);
        if (res.status === 401 || res.status === 403) return { why: 'KEY_REJECTED' };
        const balance = String(body?.data?.balance ?? '');
        return res.ok && body?.success === true && /^\d+(\.\d+)?$/.test(balance) ? { balance } : { why: 'NO_ANSWER' };
    } catch {
        return { why: 'NO_ANSWER' };
    }
}
