/**
 * parcelEnv.js — **قراءةُ متغيّرِ بناءٍ بنفس أسبقيّة Parcel** (v17.10)
 * ═══════════════════════════════════════════════════════════════════════════
 * 🔴 القاعدةُ التي كلّفت رفضَ أبل: **الوجودُ يغلب الصدق**. `dotenv` (الذي
 *    يقرؤه Parcel) **لا يدهس متغيّراً موجوداً ولو كان فارغاً** — فمتغيّرٌ
 *    موجودٌ وفارغٌ يُنتج حزمةً بلا قاعدة. وأيُّ قارئٍ يستعمل `||` يصير أكرمَ
 *    من المُجمِّع فيمرّ ما سيكسر. مصدرٌ واحدٌ هنا فلا تنحرف النسخ.
 */
const fs = require('fs');
const path = require('path');
const ROOT = path.join(__dirname, '..', '..');

/** يُرجع ما سيراه Parcel بالضبط — سلسلةً قد تكون فارغة. */
function read(key) {
    if (key in process.env) return String(process.env[key]);
    for (const f of ['.env', '.env.production', '.env.local']) {
        const p = path.join(ROOT, f);
        if (!fs.existsSync(p)) continue;
        const m = new RegExp(`^${key}=(.*)$`, 'm').exec(fs.readFileSync(p, 'utf8'));
        if (m) return m[1].trim().replace(/^["']|["']$/g, '');
    }
    return '';
}
module.exports = { read };
