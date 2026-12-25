#!/usr/bin/env node
/**
 * مخطّطُ FAQPage يُولَّد من `FAQ.tsx` نفسِه — لا نسخةً ثانية (v17.02)
 * ═══════════════════════════════════════════════════════════════════════════
 * 🔴 محرّكاتُ البحث والذكاء الاصطناعي تقتبس الأسئلةَ والأجوبة حين تجدها
 *    موسومةً بـ`FAQPage`. وصفحةُ أسئلتنا فيها **١٠٣ أسئلة** مكتوبةٌ بعناية —
 *    وكلُّها غيرُ مرئيّةٍ لأيّ زاحف (الموقعُ تطبيقُ صفحةٍ واحدة).
 * 🪤 **ولا تُكتب نسخةٌ ثانيةٌ من الأسئلة في ملفّ مخطّط**: نسختان تنحرفان عند
 *    أوّل تعديل، فيَعِد المخطَّطُ قوقل بجوابٍ لا وجودَ له على الصفحة — وهو
 *    سببُ عقوبةٍ لا فائدة. فتُستخرج من `FAQ.tsx` عند كلّ بناء.
 * 🪤 ويُقصّ العدد: `FAQPage` يُراد منه أهمُّ الأسئلة لا كلُّها، وصفحةٌ بمئة
 *    سؤالٍ موسوم تبدو حشواً.
 */
const fs = require('fs');
const path = require('path');

const ROOT = path.join(__dirname, '..');
const SRC = path.join(ROOT, 'src/pages/legal/FAQ.tsx');
const OUT = path.join(ROOT, 'dist/faq-schema.json');
const MAX = 20;

/**
 * يُحوّل JSX إلى نصٍّ عاديّ: الوسومُ تُنزع والكياناتُ تُفكّ والمسافاتُ تُوحَّد.
 *
 * v17.38 — وأشياءُ كانت تصل محرّكَ البحث مكسورة:
 *  · ما بين وسمَي `IfDelivery` **يُسقط**: هذا الملفُّ يُبنى بلا إعداداتٍ حيّة،
 *    والخدمةُ قد تكون موقوفة. (بلاغُ ناصر: أُلغيت وما زالت ظاهرة.)
 *  · وما بين وسمَي `InApp` كذلك (v17.40): كلامٌ لمن في تطبيق الجوّال، والباحثُ يصل الموقع.
 *  · وجملةٌ فيها رقمٌ حيّ (`HoldHours` · `ChatWindowHours`) **تُسقط كاملة**:
 *    كان الوسمُ يُنزع ويبقى «وافتراض تاكي لمتجرٍ لم يحدّدها: لطلب الاستلام».
 *  · وفاصلةُ المصفوفة بعد `</p>` كانت تدخل الجواب، ومسافةٌ قبل كلّ فاصلة.
 *
 * v17.45 — واسمُ زرّ الشكاوى يُقرأ من مصدره (`PLACE`)، وكلُّ تعبيرٍ آخر لا يعرفه هذا الملفُّ تُسقط جملتُه: كان يُنزع
 * وحده فتبقى «ارفع شكوى عبر .».
 */
const LIVE = '\u0000';
const PLACE = (() => {
    const m = fs.readFileSync(path.join(ROOT, 'src/data/complaints.ts'), 'utf8')
        .match(/sendComplaintPlace = \(isRTL: boolean\): string => isRTL\s+\? '([^']+)'\s+: '([^']+)'/);
    if (!m) throw new Error('build-faq-schema: لم أجد `sendComplaintPlace` في src/data/complaints.ts');
    return { true: m[1], false: m[2] };
})();
const toText = (jsx) => jsx
    .replace(/,\s*$/, '')
    .replace(/<(IfDelivery|InApp)>[\s\S]*?<\/\1>/g, '')
    .replace(/<(?:HoldHours|ChatWindowHours|RefundWindowHours)\b[^>]*\/>/g, LIVE)
    .replace(/\{'\s*'\}/g, ' ')
    .replace(/<\/?(?:strong|em|b|a|Link|code|span)\b[^>]*>/g, '')
    .replace(/<[^>]*>/g, ' ')   // و`<>` نفسُها: كانت تصل محرّكَ البحث حرفيّاً
    .replace(/\{sendComplaintPlace\((true|false)\)\}/g, (_, isRTL) => PLACE[isRTL])
    .replace(/\{[^{}]*\}/g, LIVE)
    .replace(/&nbsp;/g, ' ').replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<').replace(/&gt;/g, '>')
    .replace(/\\'/g, "'")
    .replace(/\s+/g, ' ')
    .split(/(?<=[.؟!])\s+/).filter((x) => !x.includes(LIVE)).join(' ')
    .trim();

function extract(src, listName) {
    const start = src.indexOf(`const ${listName}: QA[] = [`);
    if (start < 0) return [];
    // نهايةُ المصفوفة: أوّلُ `\n];` بعدها.
    const end = src.indexOf('\n];', start);
    const block = src.slice(start, end < 0 ? src.length : end);
    const out = [];
    const re = /\n\s*q:\s*'((?:[^'\\]|\\.)*)'\s*,\s*\n\s*a:\s*([\s\S]*?)\n\s*\},/g;
    let m;
    while ((m = re.exec(block)) !== null) {
        const q = m[1].replace(/\\'/g, "'").trim();
        const a = toText(m[2]);
        if (q && a && a.length > 20) out.push({ q, a });
    }
    return out;
}

/** المخطَّطُ كما يُكتب — ومنه يقرأ `check-delivery-visibility.js` ما يصل محرّكَ البحث. */
function buildSchema(src) {
    const items = [...extract(src, 'howItWorksAR'), ...extract(src, 'buyerFAQ_AR')].slice(0, MAX);
    return {
        '@context': 'https://schema.org',
        '@type': 'FAQPage',
        mainEntity: items.map(({ q, a }) => ({
            '@type': 'Question', name: q,
            acceptedAnswer: { '@type': 'Answer', text: a.length > 900 ? a.slice(0, 899) + '…' : a },
        })),
    };
}

module.exports = { buildSchema, SRC };

if (require.main === module) {
    const src = fs.readFileSync(SRC, 'utf8');
    const schema = buildSchema(src);
    if (!schema.mainEntity.length) {
        console.error('❌ البناء متوقّف: لم يُستخرج أيُّ سؤالٍ من FAQ.tsx');
        console.error('   المرساةُ `const buyerFAQ_AR: QA[] = [` أو شكلُ `q:`/`a:` تغيّر.');
        process.exit(1);
    }
    fs.mkdirSync(path.dirname(OUT), { recursive: true });
    fs.writeFileSync(OUT, JSON.stringify(schema));
    console.log(`✅ مخطّطُ الأسئلة: ${schema.mainEntity.length} سؤالاً من FAQ.tsx (من ${(src.match(/\n\s*q:\s*'/g) || []).length} في الملفّ)`);
}
