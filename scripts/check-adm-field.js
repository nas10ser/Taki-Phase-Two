#!/usr/bin/env node
/**
 * حقلُ رقمٍ بلا خلفيّةٍ من رموزنا = المتصفّحُ يختارها (v16.89)
 * ═══════════════════════════════════════════════════════════════════════════
 * 🔴 بلاغُ ناصر: «مهلة التاجر موجودة، لكن عند الكتابة لونها أسود».
 *    `AdmNumber` تُصيّر `<input>` عارياً بـ`style`/`className` المنادي وحدَه.
 *    فمن لا يُمرّر **خلفيّةً** يترك المتصفّحَ يختارها، بينما ورقةُ أنماطنا
 *    تختار **لونَ النصّ** (`input { color: var(--text-primary) }`) — فيختار
 *    كلٌّ منهما وحده وقد يتضادّان.
 *
 * 🪤 وقِيس على بطاقةٍ حقيقيّة بورقة الأنماط نفسِها: الحقلُ العاري في الوضع
 *    الداكن خرج بخلفيّة `rgb(59,59,59)` وبطاقتُه `rgb(28,38,50)` — صندوقٌ
 *    رماديٌّ غريبٌ لا يطابق شيئاً. وبـ`ADM_FIELD` صارت الخلفيّةُ **نفسَ
 *    البطاقة** والنصُّ `--adm-fg` (تباين ١٣٫٩٦).
 *
 * 🪤 ولا يُفحص بوجود `style=` وحدها: `style={{ width: 70 }}` موجودةٌ ولا
 *    تحلّ شيئاً — كانت هي حالةَ `VisitorOverviewCard` بالضبط. يُشترط
 *    **مصدرُ لون**: `ADM_FIELD` أو `className` يحمل لوناً.
 */
const fs = require('fs');
const path = require('path');

const root = path.join(__dirname, '..');
let pass = 0, fail = 0;
const ck = (n, ok, why) => { console.log(`${ok ? '  ✓' : '  ✗'} ${n}`); if (!ok && why) console.log('      ' + why); ok ? pass++ : fail++; };

console.log('\nحقولُ الأرقام في لوحة الإدارة');

/** كلُّ ملفّات `src` — بلا git (Vercel تبني من أرشيف). */
const walk = (dir, out = []) => {
    for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
        const p = path.join(dir, e.name);
        if (e.isDirectory()) { if (e.name !== 'node_modules') walk(p, out); }
        else if (e.name.endsWith('.tsx')) out.push(p);
    }
    return out;
};

const strip = (t) => t
    .replace(/(^[ \t]*|\{)\/\*[\s\S]*?\*\//gm, '$1')
    .replace(/^[ \t]*\/\/[^\n]*$/gm, '');

const files = walk(path.join(root, 'src'));
const naked = [];
let total = 0;
for (const f of files) {
    const s = strip(fs.readFileSync(f, 'utf8'));
    let i = 0;
    for (;;) {
        i = s.indexOf('<AdmNumber', i);
        if (i < 0) break;
        const j = s.indexOf('/>', i);
        const tag = j > 0 ? s.slice(i, j + 2) : s.slice(i, i + 500);
        total++;
        // 🪤 ولا يكفي `style=` وحدها (`{{ width: 70 }}` لا تحلّ شيئاً)، ولا
        //    يكفي اسمُ متغيّرٍ وسيط: يُتتبَّع أن ذلك المتغيّر **مُشتقٌّ من
        //    `ADM_FIELD`** في نفس الملفّ — وإلّا فهي نسخةٌ ثانيةٌ تنحرف.
        // 🪤 ولا يكفي **وجودُ** `className`: `w-24` صنفٌ ولا لونَ فيه. يُشترط
        //    أن يحمل الصنفُ لوناً صراحةً (`text-[...]`) أو أن يأتي من المصدر.
        let hasColour = /ADM_FIELD/.test(tag)
            || /className="[^"]*text-\[/.test(tag)
            || /color:\s*'var\(--/.test(tag);
        if (!hasColour) {
            const spread = tag.match(/\.\.\.(\w+)/);
            if (spread) {
                const def = new RegExp('(?:const|let)\\s+' + spread[1] + '[^=]*=\\s*\\{\\s*\\.\\.\\.ADM_FIELD');
                hasColour = def.test(s);
            }
        }
        if (!hasColour) naked.push(`${path.relative(root, f)}:${s.slice(0, i).split('\n').length}`);
        i = j > 0 ? j + 2 : i + 10;
    }
}

// 🪤 وأرضيّةٌ للعدد: مسحٌ يجد صفرَ حقلٍ كان «ينجح» وهو لا يفحص شيئاً.
ck(`وُجدت حقولُ أرقامٍ لتُفحص (${total})`, total >= 10,
    'صفرٌ أو قليلٌ جداً = المسحُ انكسر، لا أن الشيفرة نظيفة');
ck(`كلُّ حقول الأرقام تأخذ لونَها وخلفيّتَها من رموزنا (${total} حقلاً)`,
    naked.length === 0,
    naked.length ? 'بلا مصدرِ لون: ' + naked.join(' · ') : '');

// والمصدرُ نفسُه يجب أن يحمل الاثنين — لا اللونَ وحده.
const fld = strip(fs.readFileSync(path.join(root, 'src/components/admin/ui/AdmNumber.tsx'), 'utf8'));
ck('و`ADM_FIELD` تحمل الخلفيّةَ **واللون** معاً',
    /export const ADM_FIELD/.test(fld)
    && /background: 'var\(--adm-surface\)'/.test(fld)
    && /color: 'var\(--adm-fg\)'/.test(fld),
    'لونٌ بلا خلفيّةٍ يُبقي للمتصفّح نصفَ القرار — وهو أصلُ العيب');

console.log(`\n${fail ? '❌' : '✅'} حقولُ الأرقام: ${pass} ناجحاً · ${fail} فاشلاً`);
process.exit(fail ? 1 : 0);
