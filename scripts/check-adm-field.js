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

/**
 * ④ مفتاحُ تشغيلٍ مسارُه هو الزرُّ نفسُه: `styles.css` تعطي كلَّ زرٍّ ٤٤ بكسلاً على الأقلّ (مساحةُ إصبع)، فيُمطّ المسارُ
 *    دائرةً ويقع قرصُه خارجه (v17.45: ثلاثُ شاشات). المسارُ عنصرٌ داخل الزرّ — وهو ما تفعله `AdmSwitch`.
 */
const squeezed = (src) => {
    const out = [];
    for (let i = src.indexOf('<button'); i >= 0; i = src.indexOf('<button', i + 1)) {
        let depth = 0, j = i;
        for (; j < src.length; j++) { if (src[j] === '{') depth++; else if (src[j] === '}') depth--; else if (src[j] === '>' && !depth && src[j - 1] !== '=') break; }
        const tag = src.slice(i, j);
        const round = /rounded-full|borderRadius: 999/.test(tag);
        const size = /width: (\d+), height: (\d+)\b/.exec(tag);
        // أعرضُ من ارتفاعه: زرٌّ دائريٌّ (٣٦×٣٦) يكبر دائرةً ولا يتشوّه.
        const thin = /\bh-[5-7]\b/.test(tag) && /\bw-1[0-4]\b/.test(tag) || (!!size && Number(size[2]) < 44 && Number(size[1]) - Number(size[2]) >= 10);
        if (round && thin && !/minHeight/.test(tag)) out.push(src.slice(0, i).split('\n').length);
    }
    return out;
};
const OLD = [
    '<button type="button" onClick={onFlip} className={`relative inline-flex h-6 w-11 items-center rounded-full ${on ? "a" : "b"}`}>',
    '<button onClick={() => setOn(v => !v)} className="relative inline-flex h-7 w-12 items-center rounded-full" style={{ background: x }}>',
    "<button role=\"switch\" onClick={() => go({ ...form })} style={{ position: 'relative', width: 44, height: 24, borderRadius: 999 }}>",
];
const bent = files.flatMap((f) => squeezed(strip(fs.readFileSync(f, 'utf8'))).map((n) => `${path.relative(root, f)}:${n}`));
ck('والفاحصُ يمسك المفاتيحَ الثلاثة كما كانت، ولا يتّهم مفتاحَ الطقم',
    OLD.every((t) => squeezed(t).length === 1) && squeezed("<button style={{ width: 46, minHeight: 44, borderRadius: 999 }}><span style={{ width: 46, height: 26, borderRadius: 999 }} /></button>").length === 0
    && squeezed('<button style={{ width: 36, height: 36, borderRadius: 999 }}>').length === 0);
ck('ولا مفتاحَ تشغيلٍ يُمطّ دائرةً: المسارُ داخل الزرّ لا هو الزرّ', bent.length === 0, `استعمل AdmSwitch: ${bent.join(' · ')}`);

console.log(`\n${fail ? '❌' : '✅'} حقولُ الأرقام: ${pass} ناجحاً · ${fail} فاشلاً`);
process.exit(fail ? 1 : 0);
