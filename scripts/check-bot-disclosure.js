#!/usr/bin/env node
/**
 * check-bot-disclosure.js — إفصاحُ قناتَي المراسلة (v16.56)
 *
 * ── العيبُ الذي يحرسه ───────────────────────────────────────────────────
 * 🔴 **نصٌّ وقفلٌ يفترقان.** في v15.80 أُسقط إفصاحُ تيليجرام وواتساب من سياسة
 *    الخصوصية، ووُضع مشغّلٌ في القاعدة يرفض تشغيلَ القناة حتى يُعاد
 *    (`BOT_CHANNEL_NOT_DISCLOSED`). وفي v16.56 أُعيد. وفي **v16.57** (أمرُ
 *    ناصر) صار **يتبع مفتاحَي البوتين آلياً**: يظهر مع التشغيل ويختفي مع
 *    الإطفاء. والخطرُ في الاتجاهين، وكلاهما خطأٌ واحدٌ معكوس:
 *      · نصٌّ يَعِد بقناةٍ لا نُقدّمها.
 *      · أو معالجةٌ تقع بلا إفصاح.
 *    ⇒ فما يُحرَس الآن ليس **وجودَ** النصّ بل **ارتباطَه بالمفتاح**: أربعةُ
 *      مواضعَ كلُّها مشروطةٌ بنفس الشرط، والشرطُ مشتقٌّ من المفتاحين.
 *
 * 🪤 والحارسُ **نصّيٌّ بالضرورة**: Vercel تبني بلا شبكةٍ إلى القاعدة، فلا
 *    يستطيع قراءةَ `bot_channels_disclosed`. فما يضمنه هو **اتّساقُ النصّ
 *    مع نفسه**: المواضعُ الأربعةُ معاً أو لا شيء.
 *
 * 🪤 ويُجرَّد التعليقُ قبل أيّ فحص: هذا الملفُّ يذكر نفسَ الكلمات.
 */
const fs = require('fs');
const path = require('path');

const R = (p) => fs.readFileSync(path.join(__dirname, '..', p), 'utf8');
const strip = (src) => src
    .replace(/(^[ \t]*|\{)\/\*[\s\S]*?\*\//gm, '$1')
    .replace(/^[ \t]*\/\/[^\n]*$/gm, '')
    .replace(/\{\/\*[\s\S]*?\*\/\}/g, '')
    .replace(/<!--[\s\S]*?-->/g, '');

let pass = 0, fail = 0;
const check = (name, ok, detail) => {
    console.log(`${ok ? '  ✓' : '  ✗'} ${name}`);
    if (!ok && detail) console.log(`      ${detail}`);
    ok ? pass++ : fail++;
};

const PRIV = strip(R('src/pages/legal/Privacy.tsx'));

console.log('\nإفصاحُ قناتَي المراسلة — النصُّ والقفلُ لا يفترقان');

/**
 * المواضعُ الأربعةُ التي أُسقطت في v15.80 وأُعيدت في v16.56 — كلُّ موضعٍ
 * بعربيّته وإنجليزيّته. ومرساةُ كلٍّ **جملةٌ من داخله** لا كلمةٌ عامّة:
 * «تيليجرام» وحدها تظهر في شاشاتٍ أخرى كثيرة فلا تصلح دليلاً.
 */
const SPOTS = [
    { ar: 'عبر بوت تاكي على تيليجرام وواتساب',       en: 'the TAKI bot on Telegram and WhatsApp',   what: 'نطاقُ السياسة' },
    { ar: 'بيانات قنوات المراسلة',                    en: 'Messaging-channel data',                   what: 'ما نجمعه' },
    { ar: 'عبر قنوات المراسلة',                       en: 'Through messaging channels',               what: 'مصادرُ الجمع' },
    { ar: 'قناتا المراسلة',                            en: null,                                       what: 'النقلُ خارج المملكة' },
];

// ── ① الشرطُ نفسُه: مشتقٌّ من المفتاحين، لا من شيءٍ آخر ─────────────────
check('`botsOn` مشتقٌّ من مفتاحَي البوتين',
    /const botsOn = platformSettings\?\.telegramBotEnabled === true\s*\n?\s*\|\| platformSettings\?\.whatsappBotEnabled === true/.test(PRIV),
    'الشرطُ يجب أن يقرأ المفتاحين الحيَّين — لا ثابتاً ولا مفتاحاً ثالثاً');
check('وافتراضُه إخفاءٌ لا إظهار (`=== true`)',
    !/telegramBotEnabled !== false/.test(PRIV),
    'بـ`!== false` يصير المفتاحُ الغائبُ «مشغَّلاً»، فتظهر فقرةٌ عن قناةٍ مطفأة '
    + 'في اللحظة التي لم تصل فيها الإعداداتُ بعد');

// ── ② والمواضعُ الأربعةُ كلُّها مشروطةٌ بنفس الشرط ────────────────────────
for (const s of SPOTS) {
    const at = PRIV.indexOf(s.ar);
    check(`الإفصاحُ في «${s.what}» — عربيّ · موجودٌ ومشروط`,
        at > -1 && /botsOn/.test(PRIV.slice(Math.max(0, at - 260), at + 40)),
        at < 0
            ? 'سقط النصُّ من سياسة الخصوصية — فلن يظهر ولو شُغّل البوت'
            : 'النصُّ موجودٌ **بلا شرط** — فيَعِد بقناةٍ قد تكون مطفأة');
    if (s.en) {
        const ate = PRIV.indexOf(s.en);
        check(`والإنجليزيّ`,
            ate > -1 && /botsOn/.test(PRIV.slice(Math.max(0, ate - 260), ate + 40)),
            'النسخةُ الإنجليزيّة ناقصةٌ أو غيرُ مشروطة — والوثيقتان نصٌّ واحد.');
    }
}

// ── ③ و`index.html` ثابتٌ لا يقبل شرطاً — فيُعلَن ذلك صراحةً ─────────────
// 🪤 وهو وصفُ ميزةٍ لمحرّكات البحث لا إفصاحٌ قانونيّ؛ والإفصاحُ القانونيُّ
//    كلُّه في `Privacy.tsx` وهو آليّ. فما يُحرَس هنا أن السببَ مكتوبٌ لمن يأتي
//    بعدُ، لا أن النصَّ موجودٌ أو غائب.
check('`index.html` يُعلن أن موضعَه يدويٌّ وسببَه',
    R('index.html').includes('تقرؤه محرّكاتُ البحث قبل أن يعمل أيُّ كود'),
    'بلا هذا البيان يظنّ القادمُ أن الإفصاح سقط سهواً فيُعيده بلا شرط');

// ── ④ ولا تذكره صفحةٌ سواها، ولا يُذكر وهو مطفأ (v17.56) ──────────────────
// أمرُ ناصر (٣٠ ديسمبر ٢٠٢٦): «احذف الجزء المذكور فيها البوت حيث لا أريد أيَّ جزءٍ خاصٍّ بالبوت، وكذلك في الأسئلة والأجوبة».
{
    /** الكلمةُ بما يلتصق بها («بوتنا» · «ببوت» · «والبوتين»)، لا ما يبدأ بها («بوتيك» · bottom · robots). */
    const NAMED = /(?<![\u0621-\u064A])[وف]?(?:ال|بال|كال|لل|[بلك])?بوت(?:ات|ان|ين|ا|نا|ه|ها|ك|كم|هم)?(?![\u0621-\u064A])|تيليجرام|تلجرام|(?<![\w-])bots?(?![\w-])|telegram/i;
    /** منعُ الآلات المسيئة في الشروط: كلامٌ عمّن يستعمل الموقع بها، لا عن بوتَي تاكي. */
    const ABUSE = /running bots without permission|تشغيل bots دون إذن|\(bots?\)(?= (?:without express permission|دون إذن صريح))/g;
    const names = (src) => NAMED.test(strip(src).replace(ABUSE, ''));
    const said = ['من بوتنا', 'أو ببوت تاكي', 'والبوتين معاً', 'لبوتات المتجر', 'our bot does it', 'From Telegram'], unsaid = ['بوتيك الورد', 'at the bottom', 'robots.txt', 'running bots without permission'];
    check('ونمطُ الحارس يمسك الكلمةَ بما يلتصق بها، ولا يمسك غيرَها', said.every(names) && !unsaid.some(names), `فات: ${said.filter((x) => !names(x)).join('، ')} · زاد: ${unsaid.filter(names).join('، ')}`);
    const pages = fs.readdirSync(path.join(__dirname, '../src/pages/legal')).filter(f => /\.tsx$/.test(f) && f !== 'Privacy.tsx');
    const naming = [...pages.map(f => `src/pages/legal/${f}`), 'src/components/seller/SetupPath.tsx', 'index.html'].filter(f => names(R(f)));
    check(`صفحاتُ السياسات والأسئلة (${pages.length}) والمسارُ المرشد وصفحةُ الدخول لا تذكر البوت`, pages.length >= 6 && pages.includes('FAQ.tsx') && !naming.length,
        `يذكره: ${naming.join('، ') || pages.join('، ')}`);
    const { contactEraseConfirm } = require('./lib/realModules').makeLoader({})('src/utils/accountEdit.ts');
    const off = [undefined, null, {}, { telegramBotEnabled: false, whatsappBotEnabled: false }], on = [{ telegramBotEnabled: true }, { whatsappBotEnabled: true }];
    check('وسؤالُ حذف رقم التواصل يذكره حين يعمل أحدُهما وحده، ولا يذكره وإعدادُه لم يصل',
        off.every(s => contactEraseConfirm(s).every(t => !NAMED.test(t))) && on.every(s => /بوتا/.test(contactEraseConfirm(s)[0]) && /bots/.test(contactEraseConfirm(s)[1])),
        contactEraseConfirm().join(' · '));
    const tracker = strip(R('src/components/seller/DeliveryTrackerCard.tsx')), at = tracker.indexOf('«الموقع الحيّ» من بوت');
    check('وبطاقةُ المندوب كذلك', at > 0 && /telegramBotEnabled === true && \(isRTL\s*\?\s*'[^']*$/.test(tracker.slice(0, at)));
}

// ── والوعدُ يُتتبَّع إلى الكود الذي ينفّذه (درس v14.82) ───────────────────
check('ووعدُ «تسجيل الخروج» منفَّذٌ في تيليجرام',
    /logout/.test(R('server/bot.js')),
    'الوثيقةُ تَعِد بأمرٍ لا وجودَ له');
check('وفي واتساب',
    /تسجيل الخروج|logout/.test(R('server/flows/whatsapp.js')),
    'الوثيقةُ تَعِد بخيارٍ لا وجودَ له في قائمة واتساب');
check('ووعدُ «رمزٌ مؤقّت تُصدره من التطبيق» منفَّذ',
    /bot_create_link_token/.test(R('src/components/TelegramLinkButton.tsx')),
    'الوثيقةُ تَعِد بمسارِ ربطٍ لا وجودَ له');

// ── ورمزُ الحارس يُترجَم للمستخدم ولا يظهر خاماً ────────────────────────
{
    const w = strip(R('src/services/platformSettingWrite.ts'));
    check('رمزُ `BOT_CHANNEL_NOT_DISCLOSED` مترجَمٌ في مسار كتابة الإعدادات',
        /BOT_CHANNEL_NOT_DISCLOSED/.test(w) && /سياسةُ الخصوصية لا تذكر/.test(w),
        'بلاغُ ناصر ٢٤ نوفمبر: ظهر الرمزُ إنجليزياً خاماً بلا سببٍ ولا خطوةٍ تالية');
    check('ويُطابَق بالاحتواء لا بالمساواة',
        /raw\.includes\(g\.code\)/.test(w),
        'رسالةُ PostgREST تلفّ الرمزَ بنصٍّ آخر، فالمساواةُ تُسقط المطابقة');
    check('ويُفحص `hint` و`details` أيضاً',
        /\.hint/.test(w) && /\.details/.test(w),
        'الحارسُ يضع الرمزَ في HINT، وبعضُ الرموز لا تعبر إلّا فيه (درس v15.74)');
}

console.log(`\n${fail === 0 ? '✅' : '❌'} ${pass} ناجح · ${fail} فاشل\n`);
process.exit(fail === 0 ? 0 : 1);
