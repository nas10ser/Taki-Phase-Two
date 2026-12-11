#!/usr/bin/env node
/**
 * أسبابُ «لم يعجبني» — أربعةُ مواضعَ لا تنحرف (v16.96)
 * ═══════════════════════════════════════════════════════════════════════════
 * 🔴 الرمزُ نفسُه مكتوبٌ **أربعَ مرّاتٍ بالضرورة**، لأن كلَّ بيئةٍ تحتاجه:
 *    ① قيدُ `deal_vote_reason_check` في القاعدة (يرفض ما ليس فيها)
 *    ② `DISLIKE_REASONS` في `src/utils/helpers.ts` (رقائقُ الموقع)
 *    ③ `VOTE_REASONS` في `server/lib/voteFlow.js` (أزرارُ البوتين)
 *    ④ مفاتيحُ `av_reason_*` في `server/lib/i18n-data.json` (نصوصُهما)
 *    وانحرافُ أيٍّ منها **لا يُخطئ**: رمزٌ لا تعرفه القاعدةُ يُحفظ `other`
 *    (فتضيع الإشارة)، ومفتاحُ نصٍّ ناقصٌ يُنتج زرّاً بلا عنوان، ورمزٌ في
 *    القاعدة بلا واجهةٍ لا يُسأل عنه أحدٌ أبداً.
 *
 * 🪤 ويُجرَّد التعليقُ قبل كلّ فحص — هذا الملفُّ يذكر كلَّ اسمٍ يبحث عنه،
 *    وحارسٌ يقرأ تعليقَ نفسِه يمرّ كاذباً (وقع ثلاثَ مرّاتٍ في هذا المشروع).
 */
const fs = require('fs');
const path = require('path');
const root = path.join(__dirname, '..');
const R = (p) => fs.readFileSync(path.join(root, p), 'utf8');
const stripJs = (t) => t
    .replace(/(^[ \t]*|\{)\/\*[\s\S]*?\*\//gm, '$1')
    .replace(/^[ \t]*\/\/[^\n]*$/gm, '');
const stripSql = (t) => t.replace(/^[ \t]*--[^\n]*$/gm, '');

let pass = 0, fail = 0;
const ck = (n, ok, why) => { console.log(`${ok ? '  ✓' : '  ✗'} ${n}`); if (!ok && why) console.log('      ' + why); ok ? pass++ : fail++; };
const same = (a, b) => a.length === b.length && a.every((x, i) => x === b[i]);

console.log('\nأسبابُ «لم يعجبني» — أربعةُ مواضع');

// ① القاعدة
const sql = stripSql(R('supabase/migrations/v16_93_loved_badge.sql'));
const mSql = sql.match(/reason\s+IN\s*\(([^)]+)\)/);
const dbCodes = mSql ? mSql[1].split(',').map(s => s.trim().replace(/^'|'$/g, '')).sort() : [];
ck('قيدُ القاعدة يُسمّي الرموز', dbCodes.length === 5, `وُجد ${dbCodes.length}: ${dbCodes}`);

// ② الموقع
const ts = stripJs(R('src/utils/helpers.ts'));
const mTs = ts.match(/DISLIKE_REASONS[\s\S]*?\[([\s\S]*?)\];/);
const webCodes = mTs ? [...mTs[1].matchAll(/code:\s*'([a-z]+)'/g)].map(m => m[1]).sort() : [];
ck('الموقع يطابق القاعدة', same(webCodes, dbCodes), `الموقع ${webCodes} · القاعدة ${dbCodes}`);

// ③ البوتان
const vf = stripJs(R('server/lib/voteFlow.js'));
const mVf = vf.match(/VOTE_REASONS\s*=\s*\[([^\]]+)\]/);
const botCodes = mVf ? mVf[1].split(',').map(s => s.trim().replace(/^'|'$/g, '')).filter(Boolean).sort() : [];
ck('البوتان يطابقان القاعدة', same(botCodes, dbCodes), `البوتان ${botCodes} · القاعدة ${dbCodes}`);

// ④ النصوص — مفتاحٌ لكلّ رمزٍ وبلغتين
const i18n = JSON.parse(R('server/lib/i18n-data.json'));
const missing = dbCodes.filter(c => !i18n[`av_reason_${c}`] || !i18n[`av_reason_${c}`].ar || !i18n[`av_reason_${c}`].en);
ck('لكلّ رمزٍ نصٌّ عربيٌّ وإنجليزيّ', missing.length === 0, `بلا نصّ: ${missing}`);
ck('ومفتاحُ «تخطّي السبب» موجود',
    !!(i18n.av_reason_skip && i18n.av_reason_skip.ar && i18n.av_reason_skip.en));

// ⑤ 🔴 ولا كلمةَ سعرٍ في أيّ نصِّ تصويت (قاعدةُ ناصر ١١: لا ادّعاءَ سعر)
const priced = Object.entries(i18n)
    .filter(([k]) => /^(av_|auth_)/.test(k))
    .filter(([, v]) => /سعر|تخفيض|خصم|وفّر|وفر|price|discount|save/i.test(`${v.ar || ''} ${v.en || ''}`))
    .map(([k]) => k);
ck('لا ادّعاءَ سعرٍ في نصوص التصويت', priced.length === 0, `مفاتيح: ${priced}`);

// ⑥ وفرزُ «العروض الحقيقية» سقط من البوتين كما سقط من الموقع
ck('لا مفتاحَ فرزٍ لـ«الحقيقية»', !i18n.sort_t_real && !i18n.sort_s_r);
const bot = stripJs(R('server/bot.js'));
ck('ولا زرَّ فرزٍ يناديه', !/\['p','d','n','r'\]/.test(bot) && !/r\s*:\s*'real'/.test(bot));

console.log(`\n${fail ? '❌' : '✅'} ${pass} ناجحاً · ${fail} فاشلاً\n`);
process.exit(fail ? 1 : 0);
