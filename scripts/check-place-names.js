#!/usr/bin/env node
'use strict';
/**
 * check-place-names.js — نصٌّ يدلّ على زرٍّ يُسمّيه كما يُرسم، بلغة القارئ (v17.45).
 * ═══════════════════════════════════════════════════════════════════════════════
 * سبعةُ مواضع كانت تدلّ من عنده مشكلةٌ على زرّ «الشكاوى / تواصل الإدارة» في القائمة، والزرُّ لم يعد هناك منذ نُقل إلى أسفل
 * الصفحة باسمٍ آخر؛ وسؤالٌ يدلّ التاجرَ على «إعدادات الحساب»، ولا شيءَ في تاكي بهذا الاسم. ومن لا يجد البابَ لا يشتكي.
 *
 *  ① كلُّ مكانٍ تدلّ عليه النصوصُ مرسومٌ باسمه في ملفّه، بالعربيّة وبالإنجليزيّة.
 *  ② ولا نصَّ ظاهراً يحمل اسماً زال (الموقع والبوتان).
 *  🔨 وكلُّ فحصٍ يُكسر.
 */
process.exitCode = 1;

const { ROOT, read, makeLoader } = require('./lib/realModules');
const { walk } = require('./lib/walk');

let pass = 0, fail = 0;
const check = (name, ok, detail) => { if (ok) pass++; else fail++; console.log(`${ok ? '  ✓' : '  ✗'} ${name}${!ok && detail ? ` — ${detail}` : ''}`); };
const bare = (s) => s.replace(/(^[ \t]*|\{)\/\*[\s\S]*?\*\//gm, '$1').replace(/^\s*\/\/.*$/gm, '').replace(/\s\/\/\s[^'"`\n]*$/gm, '');

/** المكان · أين يُرسم. ومن زاد مكاناً يدلّ عليه نصٌّ زاده هنا. */
const PLACES = [
    { ar: 'أرسل شكوى للإدارة', en: 'Send a complaint', drawn: 'src/components/SiteFooter.tsx' },
    { ar: 'حسابي', en: 'Profile', drawn: 'src/components/BottomNav.tsx' },
    { ar: 'حذف الحساب', en: 'Delete Account', drawn: 'src/pages/Profile.tsx' },
    { ar: 'اشتراك متجرك', en: 'Your store subscription', drawn: 'src/pages/Subscription.tsx' },
];
const GONE = [
    [/الشكاوى\s*\/\s*تواصل/, 'زرُّ الشكاوى القديم'], [/«\s*(?:📣\s*)?الشكاوى\s*»/, 'زرُّ الشكاوى القديم'], [/[“"«](?:📣\s*)?Complaints[”"»] (?:button|in the)/i, 'زرُّ الشكاوى القديم'],
    [/[«“"](?:إعدادات الحساب|Account settings)[»”"]/i, '«إعدادات الحساب» لا وجودَ لها'], [/باقات الاشتراك 🚀|Subscription packages 🚀/i, 'عنوانُ صفحة الاشتراك القديم'],
];

const drawn = (p, src = bare(read(p.drawn))) => [p.ar, p.en].filter((t) => !new RegExp(`['"\`>]\\s*${t}\\s*['"\`<]`).test(src));
const gone = (src) => { const text = bare(src); return GONE.filter(([re]) => re.test(text)).map(([re, why]) => `${why}: ${text.match(re)[0]}`); };

console.log('\nأسماءُ الأماكن التي تدلّ عليها النصوص');
for (const p of PLACES) check(`① «${p.ar}» · “${p.en}” مرسومٌ في ${p.drawn.split('/').pop()}`, drawn(p).length === 0, `غائب: ${drawn(p).join(' · ')}`);

const { sendComplaintPlace } = makeLoader()('src/data/complaints.ts');
const quoted = (s) => [...s.matchAll(/[«“]([^»”]+)[»”]/g)].map((m) => m[1]);
check('① وعبارةُ «أين تُرسل الشكوى» لا تُسمّي إلّا أماكنَ مرسومة', ['ar', 'en'].every((l) => { const names = quoted(sendComplaintPlace(l === 'ar')); return names.length === 2 && names.every((n) => PLACES.some((p) => p[l] === n)); }), [sendComplaintPlace(true), sendComplaintPlace(false)].join(' · '));

const files = walk(ROOT, ['src', 'server', 'shared']).filter((f) => /\.(tsx?|js|json)$/.test(f) && !/node_modules/.test(f));
const hits = files.flatMap((f) => gone(read(f)).map((h) => `${f} — ${h}`));
check(`② لا اسمَ زال في نصٍّ ظاهر (${files.length} ملفّاً)`, files.length > 300 && hits.length === 0, hits.slice(0, 6).join('\n      '));

console.log('\n🔨 كسرات');
const footer = bare(read(PLACES[0].drawn));
check('🔨 زرٌّ تغيّر اسمُه بالعربيّة يُرى', drawn(PLACES[0], footer.split('أرسل شكوى للإدارة').join('راسلنا')).join() === 'أرسل شكوى للإدارة');
check('🔨 وزرٌّ تغيّر اسمُه بالإنجليزيّة يُرى', drawn(PLACES[0], footer.split('Send a complaint').join('Write to us')).join() === 'Send a complaint');
check('🔨 وتعليقٌ يذكر الاسمَ ليس رسماً له', drawn(PLACES[0], bare("// 'أرسل شكوى للإدارة' : 'Send a complaint'\nconst x = 1;")).length === 2);
for (const [text, n] of [["'أرسلها من زرّ «الشكاوى / تواصل الإدارة» في القائمة'", 1], ["'افتح «📣 الشكاوى»'", 1], ["'send it from the “Complaints” button in the menu'", 1], ['<p>From «Account settings» → «Delete account».</p>', 1], ["'📣 الشكاوى والاقتراحات والاستفسارات'", 0], ["'from the gateway account settings'", 0], ['// كان «الشكاوى / تواصل الإدارة»', 0]]) {
    check(`🔨 ${n ? 'يُمسك' : 'ولا يُتَّهم'}: ${text.slice(0, 60)}`, gone(text).length === n, gone(text).join());
}

console.log(`\n${fail ? '❌' : '✅'} أسماءُ الأماكن: ${pass} نجح · ${fail} فشل`);
process.exitCode = fail ? 1 : 0;
