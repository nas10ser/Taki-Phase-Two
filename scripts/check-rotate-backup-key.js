#!/usr/bin/env node
/**
 * check-rotate-backup-key — ختمُ سكربت تبديل مفتاح النسخ الاحتياطية (v17.34c)
 * ═══════════════════════════════════════════════════════════════════════════
 * `supabase/ops/rotate-backup-key.sh` يبدّل مفتاحَ تشفير النسخ الخارجيّة كلِّها على خادم
 * الإنتاج. واختبارُه (`scripts/test-rotate-backup-key.sh`) يحتاج root وgpg حقيقيّاً، فلا
 * مكانَ له في كلّ بناء (Vercel تبني بلا هذا ولا ذاك). فالاختبارُ الكامل يختم ما قاسه:
 *     bash scripts/test-rotate-backup-key.sh --seal
 * وهذا الحارسُ — في `npm test` — يرفض:
 *   ① بايتاً تغيّر في السكربت أو في اختباره بعد الختم (وختماً غائباً أو ناقصاً).
 *   ② أن يختلف الأمران المكتوبان لناصر في `supabase/ops/RECOVERY.md` عمّا يُختبَر
 *      حرفياً (`ONE_CHECK` و`ONE_ROTATE` في ملفّ الاختبار — سيناريو oneliner يلصقهما).
 *
 * 🪤 حكمُ الختم دالّةٌ نقيّة ولها فحوصُها السالبة هنا: حارسٌ لا يُرى ساقطاً ليس حارساً.
 * 🪤 الختمُ لا يُحرَّر باليد: من غيّر السكربتَ أو اختبارَه يُعيد الاختبارَ الكامل.
 * 🪤 لا git ولا شبكة: يقرأ ثلاثةَ ملفّاتٍ ويحسب بصمتين.
 */
process.exitCode = 1;
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

const ROOT = path.join(__dirname, '..');
const SCRIPT = 'supabase/ops/rotate-backup-key.sh';
const TEST = 'scripts/test-rotate-backup-key.sh';
const SEALED = [SCRIPT, TEST];
const SEAL = 'scripts/test-rotate-backup-key.seal.json';
const DOC = 'supabase/ops/RECOVERY.md';

const readOrNull = (rel) => { try { return fs.readFileSync(path.join(ROOT, rel)); } catch { return null; } };
const sha = (buf) => (buf ? crypto.createHash('sha256').update(buf).digest('hex') : null);

/** الحكم: ختمٌ كاملٌ لهذه البايتات بعينها — وإلّا السبب. */
const sealVerdict = (seal, now) => {
    if (!seal || typeof seal !== 'object' || !seal.inputs || typeof seal.inputs !== 'object') return { ok: false, why: 'لا ختم' };
    const stale = SEALED.filter((f) => typeof now[f] !== 'string' || seal.inputs[f] !== now[f]);
    if (stale.length) return { ok: false, why: `تغيّر بعد الختم: ${stale.join(' · ')}` };
    const positive = (n) => Number.isInteger(n) && n > 0;
    if (seal.complete !== true || !positive(seal.scenarios) || !positive(seal.assertions) || !positive(seal.mutations)) {
        return { ok: false, why: 'الختمُ ناقص' };
    }
    return { ok: true, why: '' };
};

/** الأمران كما يُختبَران: يُقرآن من ملفّ الاختبار نفسِه، لا من نسخةٍ ثانية هنا. */
const pastedCommands = (testText) => {
    const pick = (name) => {
        const m = new RegExp(`^${name}='([^'\\n]+)'$`, 'm').exec(testText);
        return m ? m[1] : null;
    };
    return { check: pick('ONE_CHECK'), rotate: pick('ONE_ROTATE') };
};
/** ما يجب أن يصحّ في الأمرين وفي الوثيقة — يُعيد قائمةَ ما اختلّ (فارغةٌ = سليم). */
const commandProblems = (cmds, docText) => {
    const out = [];
    if (!cmds.check || !cmds.rotate) return ['ONE_CHECK أو ONE_ROTATE غيرُ موجودٍ في ملفّ الاختبار'];
    if (cmds.check.replace(' --check', '') !== cmds.rotate) out.push('الأمران يختلفان في غير «--check»');
    for (const [name, c] of Object.entries(cmds)) {
        if (!c.includes(`/<COMMIT>/${SCRIPT} `)) out.push(`أمرُ ${name} لا ينزّل ${SCRIPT} ببصمة إيداع`);
        if (!docText.includes(c)) out.push(`أمرُ ${name} ليس في ${DOC} حرفياً`);
    }
    return out;
};

let passed = 0;
let failed = 0;
const check = (label, cond) => {
    if (cond) { passed += 1; return; }
    failed += 1;
    console.error(`   ✗ ${label}`);
};

// ── فحوصُ الحارس نفسِه (سالبةٌ وموجبة) — على قيمٍ مصطنعة، فلا تعتمد على حال المستودع ──
{
    const now = { [SCRIPT]: 'a'.repeat(64), [TEST]: 'b'.repeat(64) };
    const good = { inputs: { ...now }, scenarios: 3, assertions: 9, mutations: 2, complete: true };
    check('ختمٌ لهذه البايتات بعينها يُقبل', sealVerdict(good, now).ok === true);
    check('بايتٌ تغيّر في أيٍّ من الملفّين ⇒ يُرفض ويُسمّى', SEALED.every((f) => {
        const v = sealVerdict(good, { ...now, [f]: 'c'.repeat(64) });
        return v.ok === false && v.why.includes(f);
    }));
    check('ملفٌّ غاب عن الختم ⇒ يُرفض', SEALED.every((f) => {
        const inputs = { ...now }; delete inputs[f];
        return sealVerdict({ ...good, inputs }, now).ok === false;
    }));
    check('ملفٌّ غاب عن القرص ⇒ يُرفض', SEALED.every((f) => sealVerdict(good, { ...now, [f]: null }).ok === false));
    check('لا ختم ⇒ يُرفض', [null, undefined, {}, { inputs: null }, 'x', 7].every((x) => sealVerdict(x, now).ok === false));
    check('ختمٌ ناقص ⇒ يُرفض', [{ complete: false }, { complete: 'true' }, { scenarios: 0 }, { assertions: -1 }, { mutations: 1.5 }, { mutations: '17' }]
        .every((x) => sealVerdict({ ...good, ...x }, now).why === 'الختمُ ناقص'));

    const a = "{ curl -fsSL https://x/<COMMIT>/supabase/ops/rotate-backup-key.sh -o ~/r.sh && bash ~/r.sh --check; } 2>&1 | tee ~/Desktop/result.txt";
    const b = a.replace(' --check', '');
    const text = `X=1\nONE_CHECK='${a}'\nONE_ROTATE='${b}'\n`;
    const cmds = pastedCommands(text);
    check('الأمران يُقرآن من ملفّ الاختبار كما كُتبا', cmds.check === a && cmds.rotate === b);
    check('أمران سليمان في وثيقةٍ تحملهما ⇒ لا خلل', commandProblems(cmds, `…\n${a}\n…\n${b}\n`).length === 0);
    check('أمرٌ غاب عن الوثيقة ⇒ يُسمّى', commandProblems(cmds, `…\n${a}\n`).some((p) => p.includes('rotate')));
    check('أمرٌ تغيّر فيه حرف ⇒ ليس في الوثيقة', commandProblems(cmds, `${a.replace('tee', 'tea')}\n${b}\n`).some((p) => p.includes('check')));
    check('أمران يختلفان في غير --check ⇒ يُرفض', commandProblems({ check: a, rotate: b.replace('result', 'other') }, `${a}\n${b}\n`).length > 0);
    check('أمرٌ بلا بصمة إيداع (اسمُ فرع) ⇒ يُرفض', commandProblems(pastedCommands(text.split('<COMMIT>').join('main')), text.split('<COMMIT>').join('main')).length > 0);
    check('اسمٌ غيرُ موجودٍ في ملفّ الاختبار ⇒ يُرفض', commandProblems(pastedCommands('X=1\n'), '').length === 1);
}
const selfChecks = passed + failed;

// ── الحكمُ الحقيقيّ ──
const now = Object.fromEntries(SEALED.map((f) => [f, sha(readOrNull(f))]));
let seal = null;
try { seal = JSON.parse(String(readOrNull(SEAL) || '')); } catch { /* لا ختم */ }
const verdict = sealVerdict(seal, now);
check(`① السكربتُ واختبارُه هما ما خُتم${verdict.ok ? ` (${seal.scenarios} سيناريو · ${seal.assertions} تأكيداً · ${seal.mutations} كسرة)` : ` — ${verdict.why}`}`, verdict.ok);

const testText = String(readOrNull(TEST) || '');
const docText = String(readOrNull(DOC) || '');
const problems = commandProblems(pastedCommands(testText), docText);
check(`② الأمران في ${DOC} هما ما يُختبَر حرفياً${problems.length ? ` — ${problems.join(' · ')}` : ''}`, problems.length === 0);

if (failed === 0 && passed === selfChecks + 2 && selfChecks > 0) {
    process.exitCode = 0;
    console.log(`✅ check-rotate-backup-key: ${passed} نجح · 0 فشل`);
} else {
    console.error(`❌ check-rotate-backup-key: ${passed} نجح · ${failed} فشل`);
    if (!verdict.ok) console.error('   العلاج: bash scripts/test-rotate-backup-key.sh --seal  (root + gpg، في حاوية اختبار) ثمّ أودِع ملفَّ الختم.');
}
