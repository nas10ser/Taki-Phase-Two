#!/usr/bin/env node
/**
 * «🔒 مغلق الآن» يظهر **قبل** الدخول للعرض (v16.98)
 * ═══════════════════════════════════════════════════════════════════════════
 * 🔴 بلاغُ ناصر: «في منتج شاي الجمر حاطّ ساعاتٍ محدّدة، ولكن في الصفحة الرئيسية
 *    لا يوجد علامةٌ أن العرض مغلق، فيضطرّ أن يدخل وعندما يريد الحجز يجد ساعاتِ
 *    الحجز. ضع شيئاً يُفهم من الصفحة الرئيسية — نفس طريقة إغلاق المحل».
 *
 * 🪤 **والبياناتُ كانت موجودةً طوال الوقت**: `daily_windows` في `DEAL_SELECT`
 *    ومُسنَدٌ إلى نوع العرض، وتعليقُ `dealWindowState` يقول «تُقرأ في **البطاقة**
 *    وصفحة العرض وزرِّ الحجز» — والبطاقةُ وحدها لم تقرأه قطّ. فالعيبُ لم يكن
 *    نقصَ بيانات بل **وعداً في تعليقٍ لم يُنفَّذ**.
 *
 * 🪤 وأسوأُ ما كان: البطاقةُ تعرض عدّاداً تنازلياً على عرضٍ لا يُحجز الآن —
 *    رقمٌ يَعِد بما لا يُعطى.
 *
 * 🪤 ودالّةٌ واحدةٌ تحكم البطاقةَ وزرَّ الحجز: نسختان تعني بطاقةً تقول «متاح»
 *    وزرّاً يقول «خارج وقت العرض».
 */
const fs = require('fs');
const path = require('path');
const root = path.join(__dirname, '..');
const R = (p) => fs.readFileSync(path.join(root, p), 'utf8');
const stripJs = (t) => t
    .replace(/(^[ \t]*|\{)\/\*[\s\S]*?\*\//gm, '$1')
    .replace(/^[ \t]*\/\/[^\n]*$/gm, '');

let pass = 0, fail = 0;
const ck = (n, ok, why) => { console.log(`${ok ? '  ✓' : '  ✗'} ${n}`); if (!ok && why) console.log('      ' + why); ok ? pass++ : fail++; };

console.log('\n«مغلق الآن» على البطاقة وفي البوتين');

// ── الموقع: البطاقةُ تقرأ الحالةَ وتعرضها ───────────────────────────────
const card = stripJs(R('src/components/DealCard.tsx'));
ck('البطاقةُ تستعمل `dealWindowState` نفسَها',
    /import \{ dealWindowState \}/.test(card) && /dealWindowState\(deal\.dailyWindows/.test(card),
    'نسخةٌ ثانيةٌ من المنطق تعني بطاقةً تخالف زرَّ الحجز');
ck('وتُظهر «مغلق الآن» حين تكون النافذةُ مغلقة',
    /dealWin\.gated && !dealWin\.open/.test(card) && /مغلق الآن/.test(card) && /Closed now/.test(card),
    'لم يُعثر على شرطِ الإغلاق أو نصِّه بلغتيه');

// 🪤 والبياناتُ تصل البطاقةَ فعلاً — وإلّا كان الشرطُ أعلاه ميّتاً دائماً.
const repo = stripJs(R('src/repositories/dealRepository.ts'));
ck('`daily_windows` في أعمدة الجلب', /'daily_windows'/.test(repo));
ck('ومُسنَدٌ إلى `dailyWindows` على العرض', /dailyWindows:\s*d\.daily_windows/.test(repo));
ck('ومُعلَنٌ في نوع العرض', /dailyWindows\?:/.test(stripJs(R('src/data/mock.ts'))));

// ── البوتان: نفسُ الإشارة، لا الجدولُ وحده ──────────────────────────────
const H = require(path.join(root, 'server/lib/hours.js'));
const i18n = JSON.parse(R('server/lib/i18n-data.json'));
ck('نصُّ «مغلق الآن» موجودٌ بلغتيه',
    !!(i18n.deal_window_closed_now && i18n.deal_window_closed_now.ar && i18n.deal_window_closed_now.en));

const nowRiyadh = new Intl.DateTimeFormat('en-GB', { timeZone: 'Asia/Riyadh', hour: '2-digit', minute: '2-digit', hour12: false }).format(new Date());
const h = parseInt(nowRiyadh.slice(0, 2), 10);
const two = (n) => String(((n % 24) + 24) % 24).padStart(2, '0') + ':00';
const mk = (shifts) => { const d = { enabled: true, days: {} }; for (let i = 0; i < 7; i++) d.days[i] = shifts; return d; };
const CLOSED = mk([[two(h + 3), two(h + 4)]]);          // تبدأ بعد ثلاث ساعات
const OPEN   = mk([[two(h - 1), two(h + 1)]]);          // تضمّ هذه اللحظة

ck('نافذةٌ لم تبدأ بعدُ ⇒ مغلقة', H.windowOpenNow(CLOSED) === false, `الآن ${nowRiyadh}`);
ck('ونافذةٌ تضمّ الآن ⇒ مفتوحة', H.windowOpenNow(OPEN) === true, `الآن ${nowRiyadh}`);
ck('وبلا نوافذٍ ⇒ مفتوحة (فشلٌ مفتوح)', H.windowOpenNow(null) === true);
ck('ونافذةُ ٢٤ ساعة ⇒ مفتوحة', H.windowOpenNow(mk([['00:00', '24:00']])) === true);

const closedLines = H.windowLines(CLOSED, null, 'q470_deal_window');
const openLines   = H.windowLines(OPEN,   null, 'q470_deal_window');
ck('سطرُ البوت يقول «مغلق الآن» قبل الجدول',
    closedLines.length === 2 && /مغلق الآن/.test(closedLines[0]),
    JSON.stringify(closedLines));
ck('ولا يقولها وهي مفتوحة',
    openLines.length === 1 && !/مغلق/.test(openLines[0]),
    JSON.stringify(openLines));

console.log(`\n${fail ? '❌' : '✅'} ${pass} ناجحاً · ${fail} فاشلاً\n`);
process.exit(fail ? 1 : 0);
