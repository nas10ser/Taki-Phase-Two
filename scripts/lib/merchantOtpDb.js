'use strict';
/**
 * merchantOtpDb — بديلُ قاعدة البيانات لدالّة `merchant-otp` في الاختبارات (v17.48).
 *
 * الدوالُّ الأربعُ (`merchant_otp_reserve` · `_delivery` · `_open` · `_verify`) تتبع نصَّ الهجرة قراراً بقرار، وقورنت بها على
 * PostgreSQL 17.6 بسلاسلَ عشوائيّة: الجوابُ نفسُه والصفوفُ نفسُها. تغيّر حدٌّ أو ترتيبٌ هناك ⇒ يُغيَّر هنا وتُعاد المقارنة.
 *
 * 🪤 لا يكون أرحمَ من الحقيقيّ: اسمُ دالّةٍ أو معاملٍ ليس في الهجرة يُردّ `PGRST202` كما يردّه PostgREST، وأخطاءُ
 *    العميل تعود في `error` ولا تُرمى، والجدولُ نفسُه لا يُقرأ بمفتاح الخدمة.
 */
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const { sqlCode } = require('./migrationText');
const { signatures } = require('./rpcCalls');

const MIGRATION = 'supabase/migrations/v17_48_merchant_phone_otp.sql';
const SIGS = signatures(sqlCode(fs.readFileSync(path.join(__dirname, '..', '..', MIGRATION), 'utf8')));

const SEC = 1000, MIN = 60 * SEC, HOUR = 60 * MIN;
const GAP = 60 * SEC, LIFE = 5 * MIN, PER_HOUR = 5, ALL_PER_HOUR = 60, TRIES = 5;
const UUID = /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;

/** `taki_internal.sa_mobile` */
const saMobile = (p) => {
    const m = /^(?:00)?(?:966)?0*(5\d{8})$/.exec(String(p ?? '')
        .replace(/[٠-٩]/g, (d) => d.charCodeAt(0) - 0x0660).replace(/[۰-۹]/g, (d) => d.charCodeAt(0) - 0x06F0).replace(/[^0-9]/g, ''));
    return m ? `966${m[1]}` : null;
};
/** كما يصل عبر الشبكة: نسخةٌ لا مرجع. */
const asJson = (v) => JSON.parse(JSON.stringify(v));
const spellings = (p) => [`0${p.slice(3)}`, p.slice(3), p, `+${p}`, `00${p}`];
const no = (code, until, now) => ({ ok: false, code, ...(until ? { retry_after: Math.max(1, Math.ceil((until - now) / SEC)) } : {}) });
class SqlError extends Error { constructor(code, message) { super(message); this.code = code; } }

/**
 * `now()` ساعةُ الاختبار بالمِلّي، ولا تُعيد لحظةً مرّتين. و`setting` قيمةُ المفتاح أو `undefined` لغيابه.
 * `sessions`: رمزُ الجلسة ⇐ معرّفُ صاحبها. و`down`: ما تعطّل (`settings` · `auth` · `rpc`).
 */
function otpDb({ now, setting, users = [], sessions = {}, serviceKey }) {
    const db = { setting, users, sessions, rows: [], calls: [], clients: [], down: new Set() };
    const on = () => db.setting?.enabled === true;
    const user = (id) => users.find((u) => u.id === id);
    const taken = (phone, except) => users.some((u) => spellings(phone).includes(u.phone) && u.id !== except);
    const recent = (rows, span, t) => rows.filter((o) => o.created_at > t - span).sort((a, b) => b.created_at - a.created_at);

    /** `taki_internal.merchant_otp_ip`: بصمةُ عنوان الجهاز الذي ينادي. */
    const ipHash = (key, ip) => {
        if ((key ?? '').length < 32) throw new SqlError('22023', 'BAD_ARGUMENT');
        return crypto.createHash('sha256').update(`${key}:${ip || 'noip'}`).digest('hex');
    };

    const fns = {
        merchant_otp_reserve({ p_id, p_purpose, p_phone, p_hash, p_ip_key, p_user = null, p_trial = false }, ip) {
            const ip_hash = ipHash(p_ip_key, ip);
            if (!p_id || !['register', 'change_phone'].includes(p_purpose) || !/^9665\d{8}$/.test(p_phone ?? '') || !/^[0-9a-f]{64}$/.test(p_hash ?? '')) throw new SqlError('22023', 'BAD_ARGUMENT');
            if (!p_trial) {
                if (!on()) return no('OFF');
                if (p_purpose === 'change_phone') {
                    const u = user(p_user);
                    if (!u || u.deleted_at) return no('AUTH_REQUIRED');
                    if (u.user_type === 'buyer') return no('NOT_A_MERCHANT');
                    if (saMobile(u.phone) === p_phone) return no('SAME_PHONE');
                }
                if (taken(p_phone, p_user)) return no('PHONE_TAKEN');
            }
            const t = now();
            const spent = recent(db.rows.filter((o) => o.delivery !== 'failed'), HOUR, t);
            const full = [spent.filter((o) => o.phone === p_phone), spent.filter((o) => o.ip_hash === ip_hash)]
                .filter((l) => l.length >= PER_HOUR).map((l) => l[PER_HOUR - 1].created_at + HOUR);
            if (full.length) return no('HOURLY_LIMIT', Math.max(...full), t);
            const [last] = recent(db.rows.filter((o) => o.phone === p_phone || o.ip_hash === ip_hash), GAP, t);
            if (last) return no('WAIT', last.created_at + GAP, t);
            if (spent.length >= ALL_PER_HOUR) return no('BUSY', spent[ALL_PER_HOUR - 1].created_at + HOUR, t);
            if (p_purpose === 'change_phone' && p_user === null) throw new SqlError('23514', 'merchant_phone_otps_owner');
            if (db.rows.some((o) => o.id === p_id)) throw new SqlError('23505', 'merchant_phone_otps_pkey');
            db.rows.push({ id: p_id, phone: p_phone, purpose: p_purpose, merchant_id: p_user, code_hash: p_hash, expires_at: t + LIFE, attempts: 0, strays: 0, verified_at: null, created_at: t, ip_hash, delivery: 'pending', used_at: null });
            return { ok: true, resend_in: GAP / SEC, expires_in: LIFE / SEC };
        },
        merchant_otp_delivery({ p_id, p_delivery }) {
            if (!['sent', 'unknown', 'failed'].includes(p_delivery)) throw new SqlError('22023', 'BAD_ARGUMENT');
            const o = db.rows.find((x) => x.id === p_id && x.delivery === 'pending');
            if (o) o.delivery = p_delivery;
            return !!o;
        },
        merchant_otp_open({ p_purpose, p_phone, p_user = null, p_trial = false }) {
            if (!p_trial && !on()) return no('OFF');
            const [o] = recent(db.rows.filter((x) => x.phone === p_phone && x.purpose === p_purpose && x.delivery !== 'failed'), Infinity, 0);
            return !o || (p_purpose === 'change_phone' && o.merchant_id !== p_user) ? no('NO_CODE') : { ok: true, id: o.id };
        },
        merchant_otp_verify({ p_id, p_hash, p_ip_key, p_user = null, p_trial = false }, ip) {
            const mine = ipHash(p_ip_key, ip);
            if (!p_trial && !on()) return no('OFF');
            const o = db.rows.find((x) => x.id === p_id);
            if (!o || o.delivery === 'failed' || (o.purpose === 'change_phone' && o.merchant_id !== p_user)) return no('NO_CODE');
            const t = now();
            if (db.rows.some((x) => x.phone === o.phone && x.purpose === o.purpose && x.delivery !== 'failed' && x.created_at > o.created_at)
                || (o.verified_at === null ? o.expires_at : o.verified_at + HOUR) <= t) return no('EXPIRED');
            const count = o.purpose === 'change_phone' || o.ip_hash === mine ? 'attempts' : 'strays';
            if (o[count] >= TRIES) return no('TOO_MANY_ATTEMPTS');
            if (o.code_hash !== p_hash) {
                o[count]++;
                return o[count] >= TRIES ? no('TOO_MANY_ATTEMPTS') : { ...no('WRONG_CODE'), attempts_left: TRIES - o[count] };
            }
            const yes = { ok: true, verified: true };
            if (o.purpose === 'register') {
                if (o.used_at !== null) return no('EXPIRED');
                Object.assign(o, { verified_at: o.verified_at ?? t, merchant_id: p_user, used_at: p_trial ? t : null });
                return p_trial ? yes : { ...yes, proof: o.id };
            }
            const u = user(p_user);
            if (!u || u.deleted_at) return no('AUTH_REQUIRED');
            if (o.verified_at !== null) return saMobile(u.phone) === o.phone ? yes : no('EXPIRED');
            if (u.user_type === 'buyer') return no('NOT_A_MERCHANT');
            if (taken(o.phone, u.id)) return no('PHONE_TAKEN');
            const local = `0${o.phone.slice(3)}`, was = (u.phone ?? '').trim(), contact = (u.contact_phone ?? '').trim();
            if (contact && was && (contact === was || (saMobile(contact) !== null && saMobile(contact) === saMobile(was)))) u.contact_phone = local;
            Object.assign(u, { phone: local, phone_verified_at: t });
            Object.assign(o, { verified_at: t, used_at: t });
            return yes;
        },
    };

    db.rpc = async (name, args, ip = '') => {
        db.calls.push({ name, args });
        if (db.down.has('rpc')) return { data: null, error: { code: '', message: 'TypeError: fetch failed' } };
        const sig = fns[name] && SIGS[name], given = Object.keys(args);
        if (!sig || given.some((a) => !sig.all.includes(a)) || sig.must.some((a) => !given.includes(a))) {
            return { data: null, error: { code: 'PGRST202', message: `Could not find the function public.${name}(${given.sort().join(', ')}) in the schema cache` } };
        }
        if ('p_id' in args && !UUID.test(args.p_id)) return { data: null, error: { code: '22P02', message: 'invalid input syntax for type uuid' } };
        try {
            return { data: asJson(fns[name](args, ip)), error: null };
        } catch (e) {
            if (!(e instanceof SqlError)) throw e;
            return { data: null, error: { code: e.code, message: e.message } };
        }
    };

    db.createClient = (url, key, opts) => {
        if (key !== serviceKey) throw new Error('عميلُ القاعدة بغير مفتاح الخدمة');
        const ip = opts?.global?.headers?.['x-forwarded-for'] ?? '';
        db.clients.push({ url, ip });
        return {
            rpc: (name, args) => db.rpc(name, args, ip),
            from: (table) => {
                if (table !== 'platform_settings') throw new Error(`جدولٌ لا تقرؤه الدالّة: ${table}`);
                return { select: (cols) => ({ eq: (col, v) => ({ maybeSingle: async () => {
                    if (cols !== 'value' || col !== 'key') throw new Error(`قراءةٌ لا نعرفها: ${cols} · ${col}`);
                    if (db.down.has('settings')) return { data: null, error: { code: '57014', message: 'canceling statement due to statement timeout' } };
                    return { data: v === 'merchant_phone_otp' && db.setting !== undefined ? { value: asJson(db.setting) } : null, error: null };
                } }) }) };
            },
            auth: { getUser: async (token) => {
                if (db.down.has('auth')) return { data: { user: null }, error: { name: 'AuthRetryableFetchError', status: 0 } };
                const id = db.sessions[token];
                return id ? { data: { user: { id } }, error: null } : { data: { user: null }, error: { name: 'AuthApiError', status: 403, code: 'bad_jwt' } };
            } },
        };
    };
    return db;
}

module.exports = { otpDb, MIGRATION, SIGS };
