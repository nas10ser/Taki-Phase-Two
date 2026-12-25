/**
 * vatMath.js — سعرُ الباقة وضريبتُها بالهللات: **نسخةٌ واحدة** للموقع والبوتين.
 *
 * القاعدةُ هي التي تخصم (`taki_internal.bill`)، وتحسب بأعدادٍ عشريّةٍ تامّة وترفع النصف.
 * والحاسوبُ هنا يخزّن 14.50 × 15٪ على أنها 2.1749999 لا 2.175، فكان التقريبُ يُسقط هللة:
 * الخصمُ 16.68 والفاتورةُ 16.67 — وقِيس ذلك على ٦٩٢ سعراً من ٢٠٠ ألفٍ بضريبةٍ تُضاف فوق السعر.
 * ⇒ الحسابُ كلُّه بأعدادٍ صحيحة (هللات · والنسبةُ بأربع خانات)، ثمّ يُقسم مرّةً واحدة.
 *
 * 🪤 CommonJS عمداً (يقرؤه Node وParcel معاً).
 */
const SCALE = 1e4;

/**
 * @param {number} amount السعر
 * @param {number} rate النسبةُ المئويّة
 * @param {boolean} included السعرُ يشمل الضريبة؟ وإلّا أُضيفت فوقه
 * @returns {{ net: number, vat: number, total: number }} والصافي + الضريبة = الإجمالي دائماً
 */
const splitVat = (amount, rate, included) => {
    const h = Math.max(0, Math.round((Number(amount) || 0) * 100));
    const r = Math.max(0, Math.round((Number(rate) || 0) * SCALE));
    const d = 100 * SCALE + (included ? r : 0);
    const vat = Math.round((h * r) / d);
    return { net: (included ? h - vat : h) / 100, vat: vat / 100, total: (included ? h : h + vat) / 100 };
};

/** السعرُ بعد نسبته، بالهللة نفسِها التي تحسبها القاعدة (`taki_internal.package_net`). */
const netPrice = (p) => {
    const h = Math.max(0, Math.round((Number(p && p.price) || 0) * 100));
    const off = Math.min(100 * SCALE, Math.max(0, Math.round((Number(p && p.discount) || 0) * SCALE)));
    return Math.round((h * (100 * SCALE - off)) / (100 * SCALE)) / 100;
};

/** تُحصَّل ضريبةٌ على الاشتراك؟ مفعَّلةٌ **ورقمُها صحيح** — كما تحكم القاعدة (`taki_internal.bill`): لا ضريبةَ بلا رقم. */
const vatIsOn = (tax) => Boolean(tax) && tax.vat_enabled === true && /^3\d{13}3$/.test(String(tax.vat_number || '').trim());

/** أطولُ مدّةٍ لباقة — سقفُ القاعدة نفسُه: ما زاد عليه كان يُعرض كاملاً ويُعطى مقصوصاً. */
const PACKAGE_DAYS_MAX = 730;
const packageDays = (v) => Math.min(PACKAGE_DAYS_MAX, Math.max(1, Math.round(Number(v) || 30)));

module.exports = { splitVat, netPrice, vatIsOn, packageDays, PACKAGE_DAYS_MAX };
