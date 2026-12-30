/**
 * lib/holds.js — مهلة الحجز للبوتين (v14.12)
 * ═══════════════════════════════════════════════════════════════════════════
 * الرقم مصدره واحد: `platform_settings.booking_holds` على القاعدة، يضبطه ناصر
 * من لوحة المدير («⏳ مهلة الحجز» في تبويب الأدوات). هذا الملف يقرؤه ويخزّنه
 * دقيقةً واحدة — فتغيير اللوحة يصل البوتين خلال دقيقة بلا إعادة نشر.
 *
 * 🪤 لماذا وُجد: v14.10 نقلت المهلة إلى صفّ إعدادات واحد لكن نصوص البوتين بقيت
 *    تقول «ساعتان» و«ست ساعات» حرفياً. فأول ضبط من اللوحة كان سيجعل البوت يَعِد
 *    بما لا تفرضه القاعدة — وهو بالضبط نوع الانحراف الصامت الذي بُني كل التصميم
 *    على منعه.
 *
 * القراءة مباشرة من الجدول لا عبر دالة: سياسة `platform_settings_select` تسمح
 * بمفتاح `booking_holds` للجميع (v14.10b)، فالمفتاح العام يكفيه.
 *
 * الوحدة مشتركة بين `bot.js` و`flows/whatsapp.js` — نفس العملية ونفس النسخة،
 * فالتخزين المؤقت واحدٌ للقناتين (كل تعديل على البوت يمسّ الملفين معاً).
 */

const { arCount, enCount, FORMS } = require('../../shared/arPlural');
const { NAMES: SEASONS } = require('./season');

// الافتراضات تطابق `taki_booking_hold_hours` على القاعدة حرفياً، كي لا يَعِد
// البوت برقم لا تُطبّقه القاعدة لو تعذّرت القراءة لحظةً.
// v15.42 — و`selfClose` بالدقائق: كم بعد الحجز قبل أن يُسمح بالختم بلا كود.
const FALLBACK = { pickup: 2, delivery: 6, safety: 72, selfClose: 10 };
const TTL_MS = 60_000;

let _client = null;
let _cache = { ...FALLBACK };
let _at = 0;

/** يُنادى مرّة واحدة من bot.js بعد إنشاء عميل Supabase. */
function init(client) { _client = client; }

const saneMinutes = (x, d) => {
    const n = typeof x === 'number' ? x : parseFloat(String(x == null ? '' : x));
    return Number.isFinite(n) && n >= 0 && n <= 1440 ? n : d;
};

// 🪤 v15.50 — حدودُ **سلامةٍ** لا أرضيّة: القيمةُ القادمة من `store_policies`
//    مقصوصةٌ على القاعدة بـ`taki_booking_hold_min()` أصلاً. ورفعُ هذا الحدّ
//    إلى الأرضيّة كان يُنتج ارتداداً إلى افتراض المنصّة (٢) حيث تُنفّذ القاعدةُ
//    الأرضيّةَ (١) — رقمان مختلفان لنفس المتجر بين البوت والقاعدة.
const sane = (x, d) => {
    const n = typeof x === 'number' ? x : parseFloat(String(x == null ? '' : x));
    return Number.isFinite(n) && n > 0 && n <= 876000 ? n : d;      // مئةُ سنة، كما في `taki_hold_limit()`
};

/** أرقام المهلة الحالية — تُعيد آخر قيمة معروفة عند أي فشل عابر. */
async function get() {
    const now = Date.now();
    if (!_client || now - _at < TTL_MS) return _cache;
    _at = now;
    try {
        const { data } = await _client
            .from('platform_settings').select('value').eq('key', 'booking_holds').maybeSingle();
        const v = data && data.value ? data.value : {}, min = sane(v.min_hold_hours, 1);
        _cache = {
            // v17.58 — وما دون «أقلّ ما يختاره التاجر» يُطبَّق ذلك الأقلُّ مكانَه، كما تفعل القاعدة
            pickup:   Math.max(min, sane(v.pickup_hours, FALLBACK.pickup)),
            delivery: Math.max(min, sane(v.delivery_hours, FALLBACK.delivery)),
            safety:   sane(v.in_progress_hours, FALLBACK.safety),
            // 🪤 بمدى خاصّ: صفرٌ قيمةٌ صالحة تعني «بلا مهلة»، و`sane` ترفض ما
            //    دون ربع الساعة — فهي لا تصلح للدقائق.
            selfClose: saneMinutes(v.self_close_minutes, FALLBACK.selfClose),
            // v17.58 — موعدُ المنصّة لمن لم يختر، ما بقي عليه أقصرُ مهلةٍ فأكثر
            until: Number(v.pickup_until) >= now + min * 3600000 ? Number(v.pickup_until) : null,
        };
    } catch { /* أبقِ آخر قيمة معروفة */ }
    return _cache;
}

/**
 * v15.43 — مهلةُ **متجرٍ بعينه**: استثناؤه إن وُجد، وإلّا افتراضُ المنصّة.
 * ═══════════════════════════════════════════════════════════════════════════
 * صارت المهلةُ بيد التاجر (أمرُ ناصر)، فلم يَعُد رقمُ المنصّة صحيحاً لكلّ متجر.
 *
 * 🪤 والحسابُ على القاعدة لا هنا: `store_policies` تُعيد المهلةَ **الفعّالة**
 *    محسوبةً بـ`taki_booking_hold_hours(kind, store)` — وهي نفسُها الدالّةُ
 *    التي يستعملها مشغّلُ الحجز. فما يَعِد به البوتُ هو ما سيُطبَّق حرفاً بحرف.
 *    ولو حُسبت هنا لصارت نسخةً ثانية تنحرف — وهو العيبُ الذي بُني كلُّ هذا
 *    الملفّ على منعه (v14.12).
 * 🪤 وعند أيّ فشلٍ عابر تُعاد قيمةُ المنصّة لا صفرٌ ولا خطأ: وعدٌ تقريبيٌّ
 *    أهونُ من شاشةِ حجزٍ لا تُفتح.
 * 🪤 والتخزينُ دقيقةٌ واحدة لكلّ متجر — كحال قيم المنصّة بالضبط.
 */
const _storeCache = new Map();

async function forStore(storeId) {
    const base = await get();
    const id = String(storeId || '').trim();
    if (!id || !_client) return base;
    const now = Date.now();
    const hit = _storeCache.get(id);
    if (hit && now - hit.at < TTL_MS) return hit.v;
    try {
        const { data: d, error } = await _client.rpc('store_policies', { p_store_id: id });
        if (error || !d) return base;      // لا جوابَ عن المتجر: ما تقوله المنصّة بموعدها، ولا يُحفظ دقيقة
        const v = {
            ...base,
            pickup:   sane(d.hold_pickup_hours,   base.pickup),
            delivery: sane(d.hold_delivery_hours, base.delivery),
            // v17.57 — متجرٌ اختار تاريخاً ووقتاً: طلباتُ الاستلام تبقى إليه، ولا تُقال مدّة.
            until: Number(d.hold_pickup_until) || null,
            // v17.61 — ومهلتُه لعروض الموسم الجاري: يقرؤها `forDeal` وحده
            season: d.hold_season_id && Number(d.hold_season_ends) > now ? {
                id: d.hold_season_id, ends: Number(d.hold_season_ends),
                hours: sane(d.hold_season_hours, base.pickup), until: Number(d.hold_season_until) || null,
            } : null,
        };
        _storeCache.set(id, { v, at: now });
        return v;
    } catch { return base; }
}

/**
 * v17.61 — مهلةُ **عرضٍ بعينه**: عرضُ الموسم الجاري لا يبقى حجزُه بعد آخر يومٍ في الموسم (أمرُ ناصر)، وللمتجر أن يختار
 * له مهلةً وحدَه. والحسابُ حسابُ مشغّل الحجز (`taki_season_hold`)، وتوأمُه في الموقع `useStoreHold`.
 * 🪤 ووسمُ العرض من الجدول: بطاقةُ البوت (`bot_get_deal`) لا تحمله، ولا يُسأل عنه إلا والموسمُ جارٍ. فإن تعذّر السؤالُ
 *    قيل أقربُ الموعدين: وعدٌ يزيد على ما يكتبه الخادمُ أسوأُ من موعدٍ أقرب.
 */
async function forDeal(deal) {
    const h = await forStore(deal && deal.store_id), now = Date.now(), s = h.season;
    if (!s || !(s.ends > now) || !deal.id) return h;
    let tag, asked = false;
    try {
        const { data, error } = await _client.from('deals').select('season_id').eq('id', deal.id).maybeSingle();
        if (!error) { asked = true; tag = data && data.season_id; }
    } catch { /* كأنه لم يُجب */ }
    if (asked && tag !== s.id) return h;
    const end = Math.min(s.ends, s.until || now + s.hours * 3600000);
    if (!asked) {
        const near = Math.min(end, h.until || now + h.pickup * 3600000);
        return { ...h, until: near, pickup: (near - now) / 3600000 };
    }
    const day = (ms) => Math.floor((ms + 3 * 3600000) / 86400000), last = day(end) === day(s.ends);      // يومُ الرياض
    // ومدّةٌ تبلغ آخرَ يومٍ في الموسم تُقال بموعدها، كما في الموقع
    return { ...h, until: s.until || last ? end : null, pickup: (end - now) / 3600000, seasonLast: last ? s.id : null };
}

// 🔴 v15.50 — والعددُ من `arPlural` وحده: كانت هنا نسخةٌ رابعةٌ له تُنتج «1.5 ساعات».
/**
 * المدّةُ كما تُقال: من يومين فأكثر بالأيّام («يومان و6 ساعات») — توأمُ `windowLabel` في
 * `src/utils/pickupWindow.ts`، و`check-merchant-hold.js` يقارنهما. و`gen` بعد «خلال».
 */
function windowLabel(hours, lang, gen) {
    const say = (n, day) => (lang === 'en'
        ? enCount(n, day ? 'day' : 'hour', day ? 'days' : 'hours')
        : arCount(n, day ? FORMS.days : FORMS.hours, gen));
    const days = Math.floor(hours / 24), rest = hours - days * 24;
    if (days < 2) return say(hours, false);
    return rest ? `${say(days, true)}${lang === 'en' ? ' and ' : ' و'}${say(rest, false)}` : say(days, true);
}
/** «ساعتان» / «two hours» — صيغة الرفع. */
const label = (n, lang) => windowLabel(n, lang, false);
/** «خلال ساعتين» / «within two hours» — صيغة المجرور العربية. */
const labelGen = (n, lang) => windowLabel(n, lang, true);

/** «الخميس 2 يناير 2027، الساعة 4:30 م» بتوقيت السعودية — توأمُ `momentLabel` هناك. */
function momentLabel(ms, lang, now = Date.now()) {
    const ar = lang !== 'en';
    const say = (o, at) => new Intl.DateTimeFormat(`${ar ? 'ar-SA' : 'en-US'}-u-ca-gregory-nu-latn`, { timeZone: 'Asia/Riyadh', ...o }).format(at);
    const year = say({ year: 'numeric' }, ms) !== say({ year: 'numeric' }, now) ? { year: 'numeric' } : {};
    const day = say({ weekday: 'long', day: 'numeric', month: 'long', ...year }, ms);
    const time = say({ hour: 'numeric', minute: '2-digit', hour12: true }, ms);
    return ar ? `${day.replace('،', '')}، الساعة ${time}` : `${day} at ${time}`;
}

/** «15 رمضان 1448 هـ» — توأمُ `hijriLabel` هناك. */
const hijriLabel = (ms, lang) => new Intl.DateTimeFormat(`${lang === 'en' ? 'en-US' : 'ar-SA'}-u-ca-islamic-umalqura-nu-latn`,
    { timeZone: 'Asia/Riyadh', day: 'numeric', month: 'long', year: 'numeric' }).format(ms);

/** الموعدُ كما يُقال للمشتري قبل التأكيد، ومعه أنه آخرُ يومٍ في الموسم إن كان كذلك. */
function untilLabel(h, lang) {
    const at = momentLabel(h.until, lang), n = h.seasonLast && SEASONS[h.seasonLast];
    if (!n) return at;
    return lang === 'en' ? `${at} (${hijriLabel(h.until, lang)}), the last day of the ${n.en} season`
        : `${at} (${hijriLabel(h.until, lang)})، وهو آخر يوم في موسم ${n.ar}`;
}

/** ما بقي: «30 يوماً و04:12:33» من يومين فأكثر، ودونهما «05:12:33» كما كان. (كانت في كلّ بوتٍ نسخةٌ تكتب «744:00:00».) */
function leftLabel(ms, lang, now = Date.now()) {
    const all = Math.floor((ms - now) / 1000);
    if (!(ms > now)) return null;
    const p = (n) => String(n).padStart(2, '0');
    const days = all >= 2 * 86400 ? Math.floor(all / 86400) : 0, rest = all - days * 86400;
    const clock = `${p(Math.floor(rest / 3600))}:${p(Math.floor(rest / 60) % 60)}:${p(rest % 60)}`;
    return days ? `${label(days * 24, lang)}${lang === 'en' ? ' and ' : ' و'}${clock}` : clock;
}

/**
 * v15.44 — حالةُ «الختم بلا كود» لطلبٍ، بمرساةٍ مزدوجة.
 * ═══════════════════════════════════════════════════════════════════════════
 * أمرُ ناصر: الساعةُ من **تأكيد التاجر**. ومعها فتحةٌ احتياطيّة في آخر المهلة
 * لأن «لا تأكيدَ ⇒ لا زرَّ أبداً» تُسقط المشتري (قِيس: ١٤٪ من الطلبات المكتملة
 * لم تُؤكَّد قطّ). وتُعيد `null` حين يُفتح الزرّ، وإلّا `{seconds, acknowledged}`.
 *
 * 🔴 والمرساةُ تُقرأ من `ack_at_ms`/`booked_at_ms`/`expiry_time` لا من
 *    `booked_at`: الأخيرةُ **نصُّ وقتٍ** في ردّ `bot_get_my_bookings`
 *    (`to_timestamp`) و`Number()` عليها NaN — وهذا ما جعل بوّابةَ v15.42
 *    ميّتةً في القناتين. مفتاحٌ موجودٌ بالاسم ليس مفتاحاً صالحاً بالقيمة.
 */
function isAcknowledged(b) {
    return !!(b && (Number.isFinite(Number(b.ack_at_ms)) && Number(b.ack_at_ms) > 0
                    || b.status === 'acknowledged'));
}

/** أطولُ انتظارٍ لمن لم يؤكّد له المتجر، ولو بقي طلبُه محجوزاً شهراً — كما في الموقع والقاعدة. */
const UNCONFIRMED_WAIT_MS = 72 * 3600000;

// 🔴 والسقفُ (`expiry − دقيقة`) لازم: بدونه مهلةٌ قصيرة مع تأكيدٍ متأخّر
//    تُنتج نافذةً خالية — الزرُّ يُفتح بعد أن يُلغى الطلب.
function selfCloseOpensAt(b, minutes) {
    const ms = minutes * 60000;
    const bk = Number(b && b.booked_at_ms);
    const booked = Number.isFinite(bk) ? bk : 0;
    const ex = Number(b && b.expiry_time);
    const expiry = Number.isFinite(ex) ? ex : 0;
    const ack = Number(b && b.ack_at_ms);
    // 🔴 v15.47 — الأسبقُ من المرساتين: التأكيدُ يُعجّل الفتحَ ولا يؤجّله.
    if (!(minutes > 0)) return booked;
    const ackAt = (Number.isFinite(ack) && ack > 0)
        ? Math.max(booked + ms, ack + ms)
        : (b && b.status === 'acknowledged') ? booked + ms : Number.POSITIVE_INFINITY;
    const fallback = Math.max(booked + ms, Math.min((expiry > 0 ? expiry : Number.POSITIVE_INFINITY) - ms,
        booked > 0 ? booked + UNCONFIRMED_WAIT_MS : Number.POSITIVE_INFINITY));
    const raw = Math.min(ackAt, fallback);
    return expiry > 0 ? Math.min(raw, expiry - 60000) : raw;
}

async function selfCloseState(booking, lang, nowMs) {
    const h = await get();
    if (!(h.selfClose > 0)) return null;
    const left = Math.round((selfCloseOpensAt(booking, h.selfClose) - (nowMs || Date.now())) / 1000);
    if (!(left > 0)) return null;
    return { kind: 'waiting', seconds: left, acknowledged: isAcknowledged(booking), label: waitLabel(left, lang) };
}

/**
 * ثوانٍ متبقّية ⇒ نصٌّ مصوغ. يستعملها مَن يعرف الثواني من القاعدة
 * (`too_soon` تُرجع `wait_seconds`) ومَن يحسبها من `booked_at` معاً.
 * 🪤 ودقيقةٌ واحدة أرضيّةٌ ما بقيت ثانية: «بعد ٠ دقائق» ثم رفضٌ = كذب.
 * v17.57 — ومن ساعةٍ فأكثر بالساعات والأيّام، توأمُ `waitLabelGen` في `src/utils/bookingHold.ts`.
 */
function waitLabel(seconds, lang) {
    const mins = Math.max(1, Math.ceil(Number(seconds || 0) / 60)), rest = mins % 60;
    const say = (n) => (lang === 'en' ? enCount(n, 'minute', 'minutes') : arCount(n, 'minutes', true));   // المجرور: «بعد دقيقتين» لا «دقيقتان»
    if (mins < 60) return say(mins);
    if (mins >= 2880) return labelGen(Math.ceil(mins / 60), lang);
    return labelGen((mins - rest) / 60, lang) + (rest ? `${lang === 'en' ? ' and ' : ' و'}${say(rest)}` : '');
}

/**
 * مفردات رفض «استلمتُ طلبي» — موضعٌ واحد للقناتين.
 * 🪤 كان السلّم مكتوباً في `bot.js` و`flows/whatsapp.js` معاً، وهو بالضبط
 *    نوعُ الازدواج الذي أسكت البوتين عن أخطاء المحادثة من v12.22 إلى v14.96:
 *    رمزٌ يُضاف في القاعدة ويُنسى في إحدى النسختين.
 */
function receiptErrKey(error) {
    return ({
        too_soon: 'b_confirm_receipt_too_soon',
        not_acknowledged: 'b_confirm_receipt_not_acked',
        not_dispatched: 'b_confirm_receipt_not_sent',
        not_delivery: 'b_confirm_receipt_pickup',
        closed: 'b_confirm_receipt_closed',
    })[String(error || '')] || 'b_confirm_receipt_failed';
}

module.exports = { init, get, forStore, forDeal, label, labelGen, windowLabel, momentLabel, hijriLabel, untilLabel, leftLabel, isAcknowledged, selfCloseOpensAt, selfCloseState, waitLabel, receiptErrKey, FALLBACK };
