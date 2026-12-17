#!/usr/bin/env node
/**
 * audit-i18n.js — **جردُ النصوص بلا مقابلٍ إنجليزيّ** (v17.22)
 * ═══════════════════════════════════════════════════════════════════════════
 * أمرُ ناصر (١٧ ديسمبر): «تأكّد أن كلَّ شيءٍ يُترجَم عدا ما لا يُترجَم».
 *
 * 🔴 **أداةُ جردٍ لا حارسَ بناء** — عمداً: المخرَجُ فيه إيجابيّاتٌ كاذبةٌ
 *    تحتاج عيناً (أزواجٌ في مصفوفة · نصّان متباعدان في كتلةٍ طويلة)، وحارسٌ
 *    يصرخ كذباً يُدرّب على تجاهله. يُشغَّل باليد عند مراجعة الترجمة:
 *      node scripts/audit-i18n.js
 *
 * 🪤 ولا تُحسب لوحةُ الأدمن (عربيّةٌ عمداً — ناصر وحده يراها) ولا الصفحاتُ
 *    القانونيّة (لها نسخٌ إنجليزيّةٌ مستقلّة) ولا كتالوجاتُ البيانات
 *    (تحمل `nameEn` على نفس الكائن).
 * 🪤 وقِيس تطوّرُ الأداة نفسِها: أوّلُ صيغةٍ قالت ٤٧٩٠ موضعاً لأنها جرّدت
 *    التعليقاتِ **قبل** عدّ الأسطر فانزاحت الأرقام، ولأنها حكمت على سطرٍ
 *    واحدٍ بينما `isRTL ? 'ع' : 'en'` ثلاثةُ أسطر. والصيغةُ الحالية ١٣٣،
 *    ومنها إيجابيّاتٌ كاذبةٌ باقية — فالرقمُ دليلُ مراجعةٍ لا حكم.
 */
const fs = require('fs'), path = require('path');
const ROOT = '/Users/nasser/Desktop/TAKI/src';
const AR = /[؀-ۿ]/;
const LAT = /['"`][^'"`\n]*[A-Za-z]{3}[^'"`\n]*['"`]/;   // سلسلةٌ لاتينيّةٌ مجاورة
const walk = (d, out = []) => {
    for (const f of fs.readdirSync(d, { withFileTypes: true })) {
        const p = path.join(d, f.name);
        if (f.isDirectory()) walk(p, out); else if (/\.tsx?$/.test(f.name)) out.push(p);
    }
    return out;
};
const EXCLUDE = /^(pages\/admin\/|components\/admin\/|pages\/legal\/|data\/|boot-watchdog)/;
const hits = [];
for (const file of walk(ROOT)) {
    const rel = file.replace(ROOT + '/', '');
    if (EXCLUDE.test(rel)) continue;
    const lines = fs.readFileSync(file, 'utf8').split('\n');   // بلا تجريد ⇒ الأرقامُ صادقة
    lines.forEach((line, i) => {
        const code = line.replace(/\/\/.*$/, '').replace(/\/\*.*?\*\//g, '');
        if (!AR.test(code)) return;
        if (/^\s*[*]/.test(line) || /^\s*\/\//.test(line)) return;     // تعليقُ كتلة
        if (!/['"`]/.test(code)) return;                                // نصٌّ حرفيٌّ فقط
        // نافذةُ ±٣ أسطر: هل فيها قرينةُ ترجمة؟
        const win = lines.slice(Math.max(0, i - 6), i + 7).join('\n');
        if (/\bt\(|isRTL|isAr\b|language\s*===|lang\s*===|\ben:\s*['"`]|_EN\b|geoName|locLabel|arPlural|\bL\(|\btr\(/.test(win)) return;
        if (LAT.test(code)) return;                                     // عربيٌّ وإنجليزيٌّ في نفس السطر
        if (/console\.|logger\.|aria-hidden|RegExp|\.test\(|\.replace\(|\.match\(|import |from '/.test(code)) return;
        hits.push({ file: rel, line: i + 1, text: line.trim().slice(0, 80) });
    });
}
const byFile = {};
for (const h of hits) (byFile[h.file] ||= []).push(h);
const files = Object.entries(byFile).sort((a, b) => b[1].length - a[1].length);
console.log('مواضعُ بلا قرينةِ ترجمة:', hits.length, '·', files.length, 'ملفّاً');
for (const [f, hs] of files.slice(0, 12)) console.log(`  ${String(hs.length).padStart(3)}  ${f}`);
console.log('\n── عيّنة ──');
for (const h of hits.slice(0, 16)) console.log(`  ${h.file}:${h.line}  ${h.text}`);
fs.writeFileSync('/tmp/i18n2.json', JSON.stringify(hits, null, 1));
