#!/usr/bin/env node
'use strict';
/**
 * test-branch-card.js — بطاقةُ الموقع (الاسمُ · العنوانُ · الرقم)، بالتنفيذ — v17.32 (AUD-CONTACT-1)
 * ═══════════════════════════════════════════════════════════════════════════
 * `branchRepository.setCard` هي ما يحفظ بطاقةَ الموقع من صفحة المتجر. يُشغّلها هذا الاختبارُ كما تُشحن (مترجمةً
 * بـTypeScript) أمام خادمٍ وهميٍّ لا يكون أرحمَ من الحقيقيّ:
 *   · مشغّلُ `tr_norm_branch_phone` ← `taki_norm_branch_phone` **مقروءاً من الهجرة نفسِها**: يُطابَق جسمُ الدالّة
 *     كلُّه على بنيته، وتُؤخذ منه متغيّراتُه وحدها (جدولُ الأرقام · الأنماط · حدُّ الطول). فإن تغيّرت الدالّةُ في أيّ
 *     ملفٍّ سقط الفحص، ولا يبقى الوهميُّ على نسخةٍ قديمة. ويجتاز الوهميُّ فحوصَ الهجرة نفسِها (§③ فيها).
 *     v17.32 (VB-1): كلُّ تعريفٍ في كلّ ملفّ SQL — بأيّ حالةِ أحرفٍ وبـ`public.` أو بدونه وبأيّ وسمِ دولار — وكلُّ
 *     `CREATE`/`DROP TRIGGER tr_norm_branch_phone`: كلُّ إنشاءٍ على `phone` وحده، ولا حذفَ بلا إنشاءٍ بعده في ملفّه. ولهذا
 *     القارئ كسراتُه (ملفٌّ يُضاف في الذاكرة) وضابطٌ بالصيغ نفسِها سليمةً.
 *     v17.32 (VB1-N1): وتُمحى التعليقاتُ خارج السلاسل وأجسامِ الدولار قبل القراءة (تعليقٌ بين `FUNCTION` واسمِه لا يُخفي
 *     تعريفاً)، ونصٌّ مبتورٌ مشكلةٌ لا يُبتلع، ولا مشغّلَ على الفروع باسمٍ آخر ينفّذ `tg_norm_branch_phone`.
 *     ويقصّ الوهميُّ ما تقصّه `btrim` وحده — قِيس على PostgreSQL 16 بالدالّة نفسِها (VB-3).
 *   · حارسُ الاسم المكرّر (`taki_guard_branch_name_dup`) ثمّ التطبيع، بترتيب أسماء المشغّلين كما يجريان.
 *   · وRLS (`branches_update_own`): موقعُ متجرٍ آخر يعود بصفر صفوفٍ بلا خطأ.
 *   · ويُرسَل الجسمُ JSON كما تُرسله المكتبة، ويُرمى كلُّ جدولٍ أو عمودٍ أو مرشِّحٍ لا يحاكيه الوهميّ.
 * ويقيس:
 *   ① جدولَ صيغٍ يكتبها التجّار: هل حُفظ، وما أُرسل بعينه، أو أيُّ رسالةٍ ردّته — والفراغُ وحده محوٌ، والمسافاتُ حول
 *      الرقم تُقصّ قبل أن يُرسَل (VB-3).
 *   ② وعلى مدوّنةٍ من الصيغ، الشروطَ التي وُضعت لها قاعدةُ الرقم (`isBranchPhone`):
 *      (أ) ما قبله v17.31 ويقبله الخادمُ يُحفظ كما كُتب — والمجّانيُّ 800 خاصّةً (AUD-CONTACT-1).
 *      (ب) ولا يُرسَل رقمٌ يردّه الخادم: ردُّه عامٌّ («حاول مرّةً أخرى بعد قليل») والإعادةُ لا تُصلح رقماً.
 *      (ج) ولا يُقبل ما رفضه v17.31: القاعدةُ تُصلح ولا تتوسّع.
 *      (د) وشرطُها الأوّل وحده قاعدةُ الخادم بعينها: لو كان لكلّ رقمٍ واتساب (`waNumber` يقبل كلَّ شيء)
 *          لقُبل ما يقبله الخادمُ بالضبط — فإن اتّسع الشرطُ الثاني يوماً لم يُرسَل ما يردّه الخادم.
 * ولكلّ سطرٍ في القاعدة كسرةٌ تُحقن في المصدر الحقيقيّ في الذاكرة (المرساةُ فريدةٌ والحقنُ واقع، أو يتوقّف الفحص)،
 * ويجب أن تُسقط ما يخصّها **بأعيانه** — لا أقلّ ولا أكثر — **وللسبب المقصود**، ويُطبع ما سقط.
 *
 * التشغيل:  node scripts/test-branch-card.js
 */
const fs = require('fs');
const path = require('path');
const Module = require('module');
const { walk } = require('./lib/walk');
const { ROOT, ts, same, jsonb, takiNorm } = require('./lib/profileHarness');

const REPO = 'src/repositories/branchRepository.ts';
const PE = 'src/utils/publishError.ts';
const PHONE = 'shared/phone.js';
const SQL = 'supabase/JEDDAH_v16_53_branch_contact.sql';
const read = (rel) => fs.readFileSync(path.join(ROOT, rel), 'utf8');

let pass = 0;
let fail = 0;
let finished = false;
const check = (label, ok, detail) => {
    if (ok) { pass++; console.log('  ✓ ' + label); return; }
    fail++;
    console.log('  ✗ ' + label);
    if (detail) console.log('      ' + String(detail).slice(0, 1500));
};
// وعدٌ معلّقٌ يُفرغ حلقةَ الأحداث فيخرج Node بصفرٍ بلا ملخّص (CLAUDE.md v17.25) — فلا خروجَ قبل الملخّص.
process.on('beforeExit', () => { if (!finished) { console.log('\n❌ لم يكتمل الفحص — وعدٌ معلّق'); process.exit(1); } });

/* ═════════════════════════ الخادمُ الوهميّ: من الهجرة نفسِها ═════════════════════════ */
const REJECT = Symbol('BRANCH_PHONE_INVALID');
/**
 * تعريفُ الدالّة وحده (`CREATE [OR REPLACE] FUNCTION`) — لا `GRANT`/`REVOKE … ON FUNCTION` ولا ذكرٌ بعد `--` في سطره.
 * 🔴 v17.32 (VB-1): بأيّ حالةِ أحرف، وبـ`public.` أو بدونه، والاسمُ بين علامتي تنصيصٍ أو بدونهما. كان يشترط
 *    `public.` بحروفٍ كبيرة، فتعريفٌ أحدثُ بلا مخطّط (صيغةٌ شائعةٌ في هجراتنا) لا يُرى: تبقى المرآةُ على قاعدةٍ لم تعد
 *    على الخادم والسلسلةُ خضراء (قاسه المراجع).
 */
const DEF = (fn) => new RegExp(`CREATE\\s+(?:OR\\s+REPLACE\\s+)?FUNCTION\\s+(?:"?public"?\\s*\\.\\s*)?"?${fn}"?\\s*\\(`, 'gi');
/** ما قبل الموضع في سطره تعليقٌ (`--`)؟ — فذكرُ تعريفٍ أو مشغّلٍ في تعليقٍ لا يُحسب. */
const inLineComment = (src, at) => src.slice(src.lastIndexOf('\n', at - 1) + 1, at).includes('--');
// v17.32 (VB1-N1) — تُمحى تعليقاتُ SQL (`--` والتعليقُ الكتليّ المتداخل كما في PostgreSQL، ويصير مسافةً) **خارج** السلاسل
//    والمعرّفات المنصوصة وأجسامِ الدولار، قبل أن يُبحث عن تعريفٍ أو مشغّل: `FUNCTION /* v18 */ public.x(` تعريفٌ يقبله الخادم،
//    وكان نمطٌ يشترط مسافةً بين الكلمتين لا يراه. وما بين علامتي دولارٍ يبقى كما هو — جسمُ دالّةٍ أو سلسلة، لا يُقرأ كوداً
//    (درسُ v17.27) — وتعليقُ `--` داخله يبقى مستثنىً بـ`inLineComment`. و`E'…'` تُهرَّب بالشرطة المائلة، وفي هجراتنا منها.
//    ونصٌّ ينتهي داخل سلسلةٍ أو جسمٍ أو تعليق: القراءةُ لا تُؤتمن على ما بعده ⇒ `unterminated` يُسجَّل مشكلةً ولا يُبتلع.
const stripSqlComments = (src) => {
    const out = [];
    const n = src.length;
    const ident = (c) => c !== undefined && /[A-Za-z0-9_$\u0080-\uffff]/.test(c);
    let from = 0;
    let i = 0;
    let unterminated = null;
    const skip = (to, put) => { out.push(src.slice(from, i), put); i = to; from = to; };
    while (i < n && !unterminated) {
        const c = src[i];
        const d = src[i + 1];
        if (c === '-' && d === '-') { const e = src.indexOf('\n', i); skip(e < 0 ? n : e, ''); continue; }
        if (c === '/' && d === '*') {
            let depth = 1;
            let j = i + 2;
            while (j < n && depth) {
                if (src[j] === '/' && src[j + 1] === '*') { depth++; j += 2; } else if (src[j] === '*' && src[j + 1] === '/') { depth--; j += 2; } else j++;
            }
            if (depth) unterminated = 'comment';
            skip(j, ' ');
            continue;
        }
        if (c === "'" || c === '"') {
            const esc = c === "'" && /[Ee]/.test(src[i - 1] || '') && !ident(src[i - 2]);
            let j = i + 1;
            for (;;) {
                if (j >= n) { unterminated = c === "'" ? 'string' : 'identifier'; break; }
                if (esc && src[j] === '\\') { j += 2; continue; }
                if (src[j] === c) { if (src[j + 1] === c) { j += 2; continue; } j++; break; }
                j++;
            }
            i = j;
            continue;
        }
        if (c === '$' && !ident(src[i - 1])) {
            const tag = /^\$(?:[A-Za-z_\u0080-\uffff][A-Za-z0-9_\u0080-\uffff]*)?\$/.exec(src.slice(i, i + 64));
            if (tag) {
                const close = src.indexOf(tag[0], i + tag[0].length);
                if (close < 0) unterminated = 'dollar ' + tag[0];
                i = close < 0 ? n : close + tag[0].length;
                continue;
            }
        }
        i++;
    }
    out.push(src.slice(from));
    return { text: out.join(''), unterminated };
};
/** أجسامُ كلِّ تعريفاتها في النصّ بترتيبها (لا الأوّلُ وحده)، بأيّ وسمِ دولار — و`null` لتعريفٍ لا يُقرأ جسمُه. */
const bodiesOf = (src, fn) => [...src.matchAll(DEF(fn))].filter((m) => !inLineComment(src, m.index)).map((m) => {
    const b = /^[^)]*\)[\s\S]*?\bAS\s+\$(\w*)\$([\s\S]*?)\$\1\$/i.exec(src.slice(m.index + m[0].length));
    return b && b[2].replace(/--[^\n]*/g, '').replace(/\s+/g, ' ').trim();
});
/** بنيةُ `taki_norm_branch_phone` كما كُتبت — والمتغيّراتُ وحدها مأسورة: جدولُ الأرقام · الأنماط · حدُّ الطول. */
const NORM_SHAPE = new RegExp('^' + [
    "DECLARE v text := COALESCE\\(p_raw, ''\\); v_d text; BEGIN",
    "v := translate\\(v, '([^']+)', '([^']+)'\\);",
    'v := btrim\\(v\\);',
    "IF v = '' THEN RETURN NULL; END IF;",
    "v_d := regexp_replace\\(v, '\\[\\^0-9\\]', '', 'g'\\);",
    "IF v_d = '' THEN RAISE EXCEPTION 'BRANCH_PHONE_INVALID' USING ERRCODE = 'P0001'; END IF;",
    "IF (v_d ~ '[^']+'(?: OR v_d ~ '[^']+')*) THEN RETURN left\\(v, (\\d+)\\); END IF;",
    "RAISE EXCEPTION 'BRANCH_PHONE_INVALID' USING ERRCODE = 'P0001'; END$",
].join(' '));
const TRIGGER_BODY = 'BEGIN IF NEW.phone IS NOT NULL THEN NEW.phone := public.taki_norm_branch_phone(NEW.phone); END IF; RETURN NEW; END';

/**
 * `taki_norm_branch_phone` بلغة JavaScript: `null` (فراغ ⇒ «الموحّد») · النصُّ المحفوظ · أو `REJECT` (يرفع الخادمُ
 * `BRANCH_PHONE_INVALID` برمز `P0001`). 🪤 ودلالاتُ الدوالّ المبنيّة كما في PostgreSQL لا كما في JavaScript:
 * `btrim(v)` تقصّ المسافةَ وحدها (لا السطرَ ولا الجدولة) · و`[^0-9]` لاتينيّةٌ وحدها · و`left(v, n)` محارفُ لا وحداتُ UTF-16.
 */
const mirrorOf = (body) => {
    const m = NORM_SHAPE.exec(body || '');
    if (!m) return null;
    const [, from, to, ors, cap] = m;
    const F = [...from];
    const T = [...to];
    if (F.length !== T.length) return null;
    const pats = [...ors.matchAll(/v_d ~ '([^']+)'/g)].map((x) => x[1]);
    const res = pats.map((p) => new RegExp(p));
    const fn = (raw) => {
        let v = [...String(raw)].map((ch) => { const i = F.indexOf(ch); return i < 0 ? ch : T[i]; }).join('');
        v = v.replace(/^ +| +$/g, '');
        if (v === '') return null;
        const d = v.replace(/[^0-9]/g, '');
        if (d === '' || !res.some((re) => re.test(d))) return REJECT;
        return [...v].slice(0, Number(cap)).join('');
    };
    fn.shape = JSON.stringify({ from, to, pats, cap });
    return fn;
};
/** `CREATE [OR REPLACE] TRIGGER tr_norm_branch_phone …;` و`DROP TRIGGER [IF EXISTS] tr_norm_branch_phone …;` — بأيّ حالةِ أحرف. */
const TRIG_STMT = /\b(CREATE\s+(?:OR\s+REPLACE\s+)?(?:CONSTRAINT\s+)?TRIGGER|DROP\s+TRIGGER(?:\s+IF\s+EXISTS)?)\s+"?tr_norm_branch_phone"?(?=[\s;])[^;]*;/gi;
/**
 * v17.32 (VB1-N1) — وكلُّ `CREATE [OR REPLACE] [CONSTRAINT] TRIGGER` أيّاً كان اسمُه: مشغّلٌ باسمٍ آخر ينفّذ `tg_norm_branch_phone`
 * (`tr_norm_branch_phone_all … BEFORE UPDATE`) يُطبّع الرقمَ في كلّ UPDATE كأنّ القيدَ على `phone` لم يكن، ونمطُ الاسم لا يراه.
 * فمن ينفّذ دالّةَ التطبيع هو المشغّلُ الواحدُ باسمه (والمنصوصُ يُقارَن حرفاً: `"TR_NORM…"` في PostgreSQL مشغّلٌ آخر).
 */
const ANY_TRIG = /\bCREATE\s+(?:OR\s+REPLACE\s+)?(?:CONSTRAINT\s+)?TRIGGER\s+("[^"]*"|[A-Za-z_][\w$]*)[^;]*;/gi;
const RUNS_NORM = /\bEXECUTE\s+(?:FUNCTION|PROCEDURE)\s+(?:"?public"?\s*\.\s*)?"?tg_norm_branch_phone"?\s*\(/i;
const ON_BRANCHES = /\bON\s+(?:"?public"?\s*\.\s*)?"?store_branches"?(?=[\s;])/i;
const isCanonicalTrigger = (name) => (name.startsWith('"') ? name === '"tr_norm_branch_phone"' : name.toLowerCase() === 'tr_norm_branch_phone');
/** شكلُ المشغّل الوحيد: على `phone` وحده — فإن اتّسع (كلُّ UPDATE) عاد رقمٌ قديمٌ محفوظٌ يمنع كلَّ تعديلٍ للاسم والعنوان. */
const TRIGGER_SHAPE = 'create trigger tr_norm_branch_phone before insert or update of phone on store_branches for each row execute function tg_norm_branch_phone();';
/** تطبيعٌ لا يغيّر المعنى: حالةُ الأحرف · `public.` · علاماتُ التنصيص · `OR REPLACE` · `EXECUTE PROCEDURE` · المسافات. */
const normTrigger = (stmt) => stmt.toLowerCase().replace(/"/g, '').replace(/\bpublic\s*\.\s*/g, '').replace(/\bor\s+replace\s+/, '')
    .replace(/\bexecute\s+procedure\b/, 'execute function').replace(/\s+/g, ' ').replace(/\s*\(\s*/g, '(').replace(/\s*\)/g, ')')
    .replace(/\s*;$/, ';').trim();
/**
 * ما يعرفه الوهميُّ عن الخادم، من نصوص الملفّات بترتيبها: كلُّ تعريفٍ لـ`taki_norm_branch_phone` (مرآتُه) ولـ
 * `tg_norm_branch_phone` (جسمُه) في كلّ ملفّ، وكلُّ `CREATE`/`DROP` لـ`tr_norm_branch_phone` — وما يخالف بأسمائه في
 * `problems`. والمرآةُ من آخر تعريفٍ بترتيب المسارات (ولا فرقَ ما دامت التعريفاتُ كلُّها بنيةً واحدة، وهو الشرط).
 * دالّةٌ نقيّة: كسراتُ VB-1 تُضيف ملفّاً في الذاكرة، فلا يُكتب في `supabase/` شيء.
 */
const serverRule = (files) => {
    const norm = [];
    const tg = [];
    const trig = [];
    const alias = [];
    const cut = [];
    for (const [f, raw] of files) {
        // v17.32 (VB1-N1) — التعليقاتُ خارج السلاسل والأجسام تُمحى أوّلاً، وما يبقى يُقرأ كما كان.
        const { text: src, unterminated } = stripSqlComments(raw);
        if (unterminated) cut.push({ f, unterminated });
        for (const b of bodiesOf(src, 'taki_norm_branch_phone')) norm.push({ f, mirror: mirrorOf(b) });
        for (const b of bodiesOf(src, 'tg_norm_branch_phone')) tg.push({ f, ok: b === TRIGGER_BODY });
        for (const m of src.matchAll(TRIG_STMT)) {
            if (inLineComment(src, m.index)) continue;
            const kind = /^drop/i.test(m[1]) ? 'drop' : 'create';
            trig.push({ f, kind, ok: kind === 'drop' || normTrigger(m[0]) === TRIGGER_SHAPE });
        }
        for (const m of src.matchAll(ANY_TRIG)) {
            if (inLineComment(src, m.index) || !ON_BRANCHES.test(m[0]) || !RUNS_NORM.test(m[0]) || isCanonicalTrigger(m[1])) continue;
            alias.push({ f, name: m[1] });
        }
    }
    const problems = [];
    for (const c of cut) problems.push('sql:unterminated@' + c.f);
    for (const a of alias) problems.push('trigger:alias@' + a.f);
    const own = norm.find((d) => d.f === SQL && d.mirror);
    if (!own) problems.push('norm:migration');
    for (const d of norm) {
        if (!d.mirror) problems.push('norm:unreadable@' + d.f);
        else if (own && d.mirror.shape !== own.mirror.shape) problems.push('norm:differs@' + d.f);
    }
    if (!tg.some((d) => d.f === SQL)) problems.push('tg:migration');
    for (const d of tg) if (!d.ok) problems.push('tg:differs@' + d.f);
    if (!trig.some((t) => t.f === SQL && t.kind === 'create' && t.ok)) problems.push('trigger:migration');
    trig.forEach((t, i) => {
        if (t.kind === 'create' && !t.ok) problems.push('trigger:shape@' + t.f);
        // حذفٌ بلا إعادةِ إنشاءٍ بعده في الملفّ نفسِه — والترتيبُ بين الملفّات لا يُعرف من أسمائها، فلا يُعتمد عليه.
        if (t.kind === 'drop' && !trig.slice(i + 1).some((u) => u.f === t.f && u.kind === 'create')) problems.push('trigger:dropped@' + t.f);
    });
    return { norm, tg, trig, alias, cut, problems, mirror: norm.length ? norm[norm.length - 1].mirror : null };
};
/** كلُّ ملفٍّ في `supabase/` (بترتيب المسارات) — فتعريفٌ أحدثُ (أو لقطةُ العقل الحيّ بعد تجديدها) يُقاس أيضاً. */
const SQL_FILES = walk(ROOT, ['supabase'], /\.sql$/).map((f) => f.split(path.sep).join('/'));
const SQL_TEXTS = SQL_FILES.map((f) => [f, read(f)]);
const RULE = serverRule(SQL_TEXTS);
/** المرآة — وإن لم تُبنَ توقّف الفحصُ عند أوّل سطرٍ من `main` لا هنا. */
const dbPhone = RULE.mirror;

/* ═════════════════════════ الوحداتُ الحقيقيّة ═════════════════════════ */
const tsc = (code) => ts.transpileModule(code, {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2019, esModuleInterop: true },
}).outputText;
const evalModule = (js, req) => {
    const mod = { exports: {} };
    new Function('module', 'exports', 'require', js)(mod, mod.exports, req);
    return mod.exports;
};
/** `shared/phone.js` من نصّه (لا من ذاكرة `require`)، أو بكسرةٍ مرساتُها فريدة. */
const loadPhone = (muts = []) => {
    const file = path.join(ROOT, PHONE);
    let code = fs.readFileSync(file, 'utf8');
    for (const { anchor, to } of muts) {
        if (code.split(anchor).length !== 2) throw new Error(`مرساةُ الكسرة ليست فريدة في ${PHONE} — الكسرةُ غيرُ موثوقة`);
        code = code.replace(anchor, () => to);
    }
    const mod = new Module(file, module);
    mod.filename = file;
    mod.paths = Module._nodeModulePaths(path.dirname(file));
    mod._compile(code, file);
    return mod.exports;
};
const P = loadPhone();
/** (د): كلُّ رقمٍ «له واتساب» — فيُحيَّد الشرطُ الثاني ويبقى الأوّلُ وحده. */
const ALL_WA = { ...P, waNumber: () => '966500000000' };
/** ما تستورده `publishError.ts` من جوارها: صيغُ العدد وجملُ سقف المواقع — كما تُشحن. */
const nearPE = (id) => {
    if (id !== './locationCapText' && id !== './arPlural') throw new Error(`استيرادٌ لا يعرفه الاختبار في ${PE}: ${id}`);
    return evalModule(tsc(read(`src/utils/${id.slice(2)}.ts`)), nearPE);
};
const PE_MOD = evalModule(tsc(read(PE)), nearPE);
/** `waNumber` كما شُحن في v17.31: نصُّ اليوم بلا سطر 800 (SEG32-5) — الفرقُ السلوكيُّ الوحيدُ بين النسختين (قِيس على 6622f33). */
const P1731 = loadPhone([{ anchor: "    if (/^800\\d{7}$/.test(d)) return '';\n", to: '' }]);
/** قاعدةُ v17.31 كما شُحنت في `setCard` (على النصّ بعد `toLatinDigits` و`trim`، قبل القصّ). */
const v1731 = (r) => {
    const d = r.replace(/\D/g, '');
    return P1731.waNumber(r) !== '' || /^0?5\d{8}$/.test(d) || /^(011|012|013|014|016|017)\d{7}$/.test(d);
};

/**
 * `branchRepository` من مصدره (أو بكسرةٍ فيه)، وعميلُ سوبابيس يُحال إلى خادمِ الحالة الجارية (`env.db`).
 * و`phone` وحدةُ الأرقام: الحقيقيّة، أو `ALL_WA` لـ(د).
 */
const loadRepo = (env, muts = [], phone = P) => {
    let code = read(REPO);
    for (const { anchor, to } of muts) {
        if (code.split(anchor).length !== 2) throw new Error(`مرساةُ الكسرة ليست فريدة في ${REPO} — الكسرةُ غيرُ موثوقة`);
        const next = code.replace(anchor, () => to);
        if (next === code) throw new Error('كسرةٌ لم تُحقن — الفحصُ غيرُ موثوق');
        code = next;
    }
    return evalModule(tsc(code), (id) => {
        if (id === '../services/supabaseClient') return { supabase: { from: (t) => env.db.from(t) } };
        if (id === '../utils/publishError') return PE_MOD;
        if (id === '../utils/locationCapText') return nearPE('./locationCapText');
        if (id === '../../shared/phone') return phone;
        throw new Error(`استيرادٌ لا يعرفه الاختبار في ${REPO}: ${id}`);
    }).branchRepository;
};

/* ═════════════════════════ الخادمُ الوهميّ: الجدول ═════════════════════════ */
const ME = 'm-me';
const OWN = 'br-own';
const TWIN = 'br-twin';          // موقعٌ آخر للمتجر نفسِه
const FOREIGN = 'br-foreign';    // موقعُ متجرٍ آخر
/** ما يحاكي الوهميُّ مشغّلاته من الأعمدة — وغيرُه يُرمى: مشغّلاتُ السقف والعرض لا يحاكيها. */
const COLS = new Set(['name_ar', 'address', 'phone']);
const DUP_HINT = 'لديك موقعٌ نشطٌ بهذا الاسم. سمِّ الموقعين باسمين مختلفين (واكتب عنوان كلٍّ منهما) ليفرّق المشتري بينهما.';
const pgErr = (message, hint = null) => ({ code: 'P0001', details: null, hint, message });
const refusedBy = (error) => ({ data: null, error, count: null, status: 400, statusText: 'Bad Request' });

const makeDb = () => {
    const rows = {
        [OWN]: { id: OWN, merchant_id: ME, name_ar: 'فرع الدمام', address: null, phone: null, is_active: true },
        [TWIN]: { id: TWIN, merchant_id: ME, name_ar: 'فرع الخبر', address: null, phone: null, is_active: true },
        [FOREIGN]: { id: FOREIGN, merchant_id: 'm-other', name_ar: 'فرع جدة', address: null, phone: null, is_active: true },
    };
    const db = { rows, sent: [] };
    db.from = (table) => {
        if (table !== 'store_branches') throw new Error('جدولٌ لا يحاكيه الوهميّ: ' + table);
        return { update: (body) => ({ eq: (col, id) => {
            if (col !== 'id') throw new Error('مرشِّحٌ لا يحاكيه الوهميّ: ' + col);
            return { select: async (cols) => {
                if (cols !== 'id') throw new Error('أعمدةُ ردٍّ لا يحاكيها الوهميّ: ' + cols);
                const sent = JSON.parse(JSON.stringify(body));             // كما تُرسله المكتبة
                for (const k of Object.keys(sent)) if (!COLS.has(k)) throw new Error('عمودٌ لا يحاكي الوهميُّ مشغّلاته: ' + k);
                db.sent.push(sent);
                await null;
                const old = rows[id];
                // RLS: صفُّ متجرٍ آخر لا يُرى — صفرُ صفوفٍ بلا خطأ، ولا يجري عليه مشغّل.
                if (!old || old.merchant_id !== ME) return { data: [], error: null, count: null, status: 200, statusText: 'OK' };
                const NEW = { ...old, ...sent };
                // مشغّلاتُ BEFORE بترتيب أسمائها: `tr_guard_branch_name_dup` (OF name_ar) قبل `tr_norm_branch_phone` (OF phone).
                if ('name_ar' in sent && NEW.is_active === true) {
                    const n = takiNorm(NEW.name_ar || '');
                    const twin = n !== null && Object.values(rows).some((b) => b.merchant_id === NEW.merchant_id && b.id !== id
                        && b.is_active !== false && takiNorm(b.name_ar || '') === n);
                    if (twin) return refusedBy(pgErr('BRANCH_NAME_DUP:' + NEW.name_ar, DUP_HINT));
                }
                if ('phone' in sent && NEW.phone !== null) {
                    const v = dbPhone(NEW.phone);
                    if (v === REJECT) return refusedBy(pgErr('BRANCH_PHONE_INVALID'));
                    NEW.phone = v;
                }
                rows[id] = NEW;
                return { data: [{ id }], error: null, count: null, status: 200, statusText: 'OK' };
            } };
        } }) };
    };
    return db;
};

/* ═════════════════════════ النتيجة: ما قرأه التاجرُ وما أُرسل ═════════════════════════ */
const CLIENT = 'رقم الفرع غير صالح — اكتبه هكذا: 05XXXXXXXX أو 011XXXXXXX.';
const DUP = 'لديك موقعٌ آخر بهذا الاسم. اختر اسماً يميّزه (واكتب عنوانه) ليفرّق المشتري بينهما.';
const NO_ROW = 'لم يُحفَظ التغيير — لا صلاحية لك على هذا الموقع. حدّث الصفحة وحاول مجدداً.';
/** ما يقرؤه التاجرُ حين يردّ الخادمُ الرقم — من `saveErrorMessage` الحقيقيّة. */
const SERVER = PE_MOD.saveErrorMessage(pgErr('BRANCH_PHONE_INVALID'), true);
const TAG = new Map([[CLIENT, 'رقم'], [DUP, 'تكرار'], [NO_ROW, 'صلاحية'], [SERVER, 'خادم']]);
const J = (v) => JSON.stringify(jsonb(v));
/** «حُفظ|رقم|خادم|… ما أُرسل» — والإرسالُ جسمُ الطلب كما وصل الخادم، أو «—» إن لم يُرسَل شيء. */
const outcome = (res, db) => {
    const err = res && res.ok === true && !res.error ? 'حُفظ' : (TAG.get(res && res.error) || 'نصّ:' + String(res && res.error));
    const sent = db.sent.length === 0 ? '—' : db.sent.length === 1 ? J(db.sent[0]) : 'طلبات:' + db.sent.length;
    return `${err} ${sent}`;
};
const quiet = async (fn) => {
    const e = console.error;
    console.error = () => {};                 // `setCard` تسجّل ردَّ الخادم — سجلٌّ للمطوّر لا نتيجة
    try { return await fn(); } finally { console.error = e; }
};

/* ═════════════════════════ ① الجدول ═════════════════════════ */
const NAME = 'فرع الدمام';
const ADDR = 'طريق الملك فهد';
/** كما يُرسلها `saveBranchCard` في صفحة المتجر: الاسمُ والعنوانُ والرقمُ معاً، والرقمُ نصُّ الحقل. */
const card = (phone) => ({ nameAr: NAME, address: ADDR, phone });
const saved = (phone) => 'حُفظ ' + J({ name_ar: NAME, address: ADDR, phone });
const REFUSED = 'رقم —';
/** [المعرّف · ما يُرسَل إلى `setCard` · النتيجة · الموقع] */
const ROWS = [
    ['جوّال 05', card('0551234567'), saved('0551234567')],
    ['جوّالٌ بأرقامٍ عربيّة', card('٠٥٥١٢٣٤٥٦٧'), saved('0551234567')],
    ['جوّالٌ بلا صفر', card('551234567'), saved('551234567')],
    ['جوّالٌ بـ+966 ومسافات', card('+966 55 123 4567'), saved('+966 55 123 4567')],
    ['جوّالٌ بـ00966', card('00966551234567'), saved('00966551234567')],
    ['جوّالٌ بـ+966 ثمّ صفر', card('+966 0 55 123 4567'), saved('+966 0 55 123 4567')],
    ['ثابت', card('0112345678'), saved('0112345678')],
    ['دوليّ', card('+44 20 7946 0958'), saved('+44 20 7946 0958')],
    // AUD-CONTACT-1: المجّانيُّ لا واتساب له — ويبقى رقماً يُتّصل به، قبله v17.31 ويقبله الخادم.
    ['المجّانيّ 800', card('8001234567'), saved('8001234567')],
    ['المجّانيّ بمسافات', card('800 123 4567'), saved('800 123 4567')],
    ['المجّانيّ بأرقامٍ عربيّة', card('٨٠٠ ١٢٣ ٤٥٦٧'), saved('800 123 4567')],
    ['المجّانيّ بـ00', card('00800 123 4567'), saved('00800 123 4567')],
    // يُردّ هنا قبل أن يُرسَل: ما يردّه الخادم، وما رفضه v17.31 (والرقمُ يُحفظ كما كُتب، فـ`tel:966…` لا يُطلب محلّياً).
    ['الموحّد 920', card('920012345'), REFUSED],
    ['قصير', card('12345'), REFUSED],
    ['966 أمام ثابت', card('966112345678'), REFUSED],
    ['ثابتٌ بلا منطقة', card('0152345678'), REFUSED],
    ['المجّانيّ بـ+966', card('+966 800 123 4567'), REFUSED],
    ['ستَّ عشرةَ خانة', card('0044 20 7946 0958 12'), REFUSED],
    ['سبعَ عشرةَ خانة', card('0044 20 7946 0958 123'), REFUSED],
    ['أصفارٌ بعد 966', card('+966 0000 55 123 4567'), REFUSED],
    ['أطولُ من الحقل', card('+' + ' '.repeat(22) + '0551234567'), REFUSED],
    // المحوُ، وما لا رقمَ فيه لا يُفحص رقمُه.
    ['محو', card(''), saved(null)],
    // VB-3 — فراغٌ وحده محوٌ مقصودٌ كما في v17.31 (قِيس بتشغيل نسختها)، ومسافاتٌ حول الرقم تُقصّ قبل أن يُرسَل. و`btrim`
    //    في الخادم تقصّ المسافةَ وحدها (قِيس على PostgreSQL 16): NBSP وحدها تُردّ لو وصلته — فقصُّ `setCard` هو ما يجعلها محواً.
    ['فراغٌ بمسافات', card('   '), saved(null)],
    ['مسافةٌ غيرُ فاصلة', card('\u00a0'), saved(null)],
    ['جوّالٌ بين مسافات', card('  0501234567  '), saved('0501234567')],
    ['الاسمُ وحده', { nameAr: 'فرع الدمام الشمالي' }, 'حُفظ ' + J({ name_ar: 'فرع الدمام الشمالي' })],
    ['العنوانُ وحده', { address: 'طريق الملك فهد، حي الشاطئ' }, 'حُفظ ' + J({ address: 'طريق الملك فهد، حي الشاطئ' })],
    ['لا حقل', {}, 'حُفظ —'],
    // وما يردّه الخادمُ لغير الرقم — فالوهميُّ يحرسه كالحقيقيّ.
    ['اسمُ موقعٍ آخر', { nameAr: 'فرع الخبر' }, 'تكرار ' + J({ name_ar: 'فرع الخبر' })],
    ['موقعُ متجرٍ آخر', card('0551234567'), 'صلاحية ' + J({ name_ar: NAME, address: ADDR, phone: '0551234567' }), FOREIGN],
];

/* ═════════════════════════ ② المدوّنة ═════════════════════════ */
/**
 * بادئاتٌ يكتبها الناس × أطوالٌ إلى سبعَ عشرةَ خانة × أربعةُ أنماطِ أرقام — متّصلةً، وبمسافةٍ كلَّ ثلاث، وبعد كلّ خانة.
 * VB-3: وكلُّ صيغةٍ منها مرّةً ثانيةً بين فراغين (بالتناوب: مسافاتٌ · NBSP · جدولةٌ وسطر · مسافةٌ عريضة)، وفراغٌ وحده بأنواعه.
 */
const PADS = [(s) => `  ${s}  `, (s) => `\u00a0${s}\u00a0`, (s) => `\t${s}\n`, (s) => `\u3000${s}`];
const BLANKS = ['', '   ', '\u00a0', '\t', '\n', '\u3000', '\ufeff', ' \u00a0 '];
const CORPUS = (() => {
    const out = new Set();
    const PRE = ['', '+', '0', '00', '000', '5', '05', '005', '966', '9660', '96600', '9660000', '00966', '009660', '00966000',
        '+966', '+9660', '+96600',
        '800', '0800', '00800', '+800', '966800', '+966800', '920', '011', '013', '015', '017', '018', '01', '1', '9',
        '44', '0044', '+44', '971', '00971', '+971'];
    const FILL = ['1234567890123456789', '0000000000000000000', '5555555555555555555', '9876543210987654321'];
    for (const p of PRE) for (let n = 0; n <= 17; n++) for (const f of FILL) {
        const s = p + f.slice(0, n);
        out.add(s);
        out.add(s.replace(/(\d{3})(?=\d)/g, '$1 '));
        out.add(s.replace(/(\d)(?=\d)/g, '$1 '));        // يتجاوز الحقلَ فيُقصّ
        out.add(s.replace(/(\d)(?=\d)/g, '$1  '));       // ويُقصّ إلى أقلَّ من عشر خانات
    }
    const plain = [...out];
    plain.forEach((s, i) => out.add(PADS[i % PADS.length](s)));
    for (const b of BLANKS) out.add(b);
    return [...out];
})();
const FIELD = 24;                                          // `maxLength` حقلِ الرقم في `StoreBranchRow`
const latin = (raw) => P.toLatinDigits(raw).trim();
/** ما يُحفظ لنصٍّ بعد القصّ: الفراغُ محوٌ (`null`) — كما في v17.31، والخادمُ يردّ `''` إلى NULL أيضاً — وغيرُه كما هو. */
const savedAs = (r) => 'حُفظ ' + J({ phone: r === '' ? null : r });
/** ما تحتاجه الخاصّيّاتُ لتكون فحصاً لا فراغاً — من المرايا وحدها، لا من القاعدة المفحوصة. */
const spanOf = () => {
    let premise = 0;
    let premise800 = 0;
    let traps = 0;
    let over = 0;
    let dbYes = 0;
    let nine = 0;
    let blank = 0;
    let padded = 0;
    for (const raw of CORPUS) {
        const r = latin(raw);
        if (r === '') blank++;
        else if (raw !== raw.replace(/^\s+|\s+$/g, '') && v1731(r) && dbPhone(r) !== REJECT) padded++;
        const d = r.replace(/\D/g, '');
        const cut = r.slice(0, FIELD);
        if (r.length > FIELD) over++;
        if (dbPhone(cut) !== REJECT) dbYes++;
        if (/^[0-46-9]\d{8}$/.test(cut.replace(/\D/g, ''))) nine++;          // حدُّ «عشرُ خانات» من تحته
        if (r.length <= FIELD && v1731(r) && dbPhone(r) !== REJECT) {
            premise++;
            if (/^(?:00)?800\d{7}$/.test(d)) premise800++;
        }
        if (v1731(r) && dbPhone(r.slice(0, FIELD)) === REJECT) traps++;
    }
    return { premise, premise800, traps, over, dbYes, dbNo: CORPUS.length - dbYes, nine, blank, padded };
};

/* ═════════════════════════ السيناريو ═════════════════════════ */
/** يُشغّل الجدولَ والمدوّنةَ على المصدر (أو على كسرةٍ فيه)، ويُعيد ما سقط بأسمائه وما رآه فيه. */
const run = (muts = []) => quiet(async () => {
    const env = { db: null };
    const repo = loadRepo(env, muts);
    const solo = loadRepo(env, muts, ALL_WA);
    const attempt = async (on, patch, r = repo) => {
        env.db = makeDb();
        const res = await r.setCard(on, patch, true);
        return outcome(res, env.db);
    };
    const ok = {};
    const got = {};
    const put = (id, good, seen) => {
        if (id in ok) throw new Error('معرّفٌ مكرّر: ' + id);
        ok[id] = good; got[id] = seen;
    };
    for (const [id, patch, want, on = OWN] of ROWS) {
        const seen = await attempt(on, patch);
        put('card:' + id, seen === want, seen);
    }
    const bad = { a: [], b: [], c: [], d: [] };
    for (const raw of CORPUS) {
        const seen = await attempt(OWN, { phone: raw });
        const r = latin(raw);
        const cut = r.slice(0, FIELD);
        const fits = r.length <= FIELD;
        if (fits && (r === '' || v1731(r)) && dbPhone(r) !== REJECT && seen !== savedAs(r)) bad.a.push([raw, seen]);
        if (seen !== REFUSED && seen !== savedAs(cut)) bad.b.push([raw, seen]);
        if (fits && r !== '' && seen.startsWith('حُفظ ') && !v1731(r)) bad.c.push([raw, seen]);
        const alone = await attempt(OWN, { phone: raw }, solo);
        if (alone !== (dbPhone(cut) === REJECT ? REFUSED : savedAs(cut))) bad.d.push([raw, alone]);
    }
    for (const k of ['a', 'b', 'c', 'd']) put('prop:' + k, bad[k].length === 0, { n: bad[k].length, some: bad[k].slice(0, 4) });
    const fell = Object.keys(ok).filter((id) => !ok[id]);
    return { ran: Object.keys(ok).length, fell, got: Object.fromEntries(fell.map((id) => [id, got[id]])) };
});

/* ═════════════════════════ الكسرات ═════════════════════════ */
const M = (...pairs) => pairs.map(([anchor, to]) => ({ anchor, to }));
const CALL = '                if (!isBranchPhone(raw)) {\n';
const B_NO_800 = M([' || /^(?:00)?800\\d{7}$/.test(d)', '']);
const B_WA_ONLY = M([CALL, '                if (!waNumber(raw)) {\n']);
const B_ANY_DIGIT = M([CALL, '                if (!/\\d/.test(raw)) {\n']);
const B_NO_SERVER = M(["    if (!/^5\\d{8}$/.test(d) && !/^\\d{10,15}$/.test(d)) return false;\n", '']);
const B_NO_NINE = M(['if (!/^5\\d{8}$/.test(d) && !/^\\d{10,15}$/', 'if (!/^\\d{10,15}$/']);
const B_SIXTEEN = M(['!/^\\d{10,15}$/.test(d)', '!/^\\d{10,16}$/.test(d)']);
const B_NINE_ANY = M(['!/^\\d{10,15}$/.test(d)', '!/^\\d{9,15}$/.test(d)']);
const B_NO_LAND = M([' || /^(011|012|013|014|016|017)\\d{7}$/.test(d)', '']);
const B_NO_00 = M(['/^(?:00)?800\\d{7}$/', '/^800\\d{7}$/']);
const B_NO_WA = M(["return waNumber(raw) !== '' || ", 'return ']);
const B_RAW_DIGITS = M(["    const d = raw.replace(/\\D/g, '');\n    if (!/^5", '    const d = raw;\n    if (!/^5']);
const B_CUT_AFTER = M(
    ["const raw = toLatinDigits(String(patch.phone ?? '')).trim().slice(0, 24);", "const raw = toLatinDigits(String(patch.phone ?? '')).trim();"],
    ['                row.phone = raw;\n', '                row.phone = raw.slice(0, 24);\n'],
);
const B_NO_CUT = M(["const raw = toLatinDigits(String(patch.phone ?? '')).trim().slice(0, 24);", "const raw = toLatinDigits(String(patch.phone ?? '')).trim();"]);
// VB-3 — المحوُ يُقرَّر على ما بعد القصّ، والقصُّ قبل الفحص.
const B_ERASE_RAW = M(['            if (!raw) {\n', "            if (!String(patch.phone ?? '')) {\n"]);
const B_NO_TRIM = M(["const raw = toLatinDigits(String(patch.phone ?? '')).trim().slice(0, 24);", "const raw = toLatinDigits(String(patch.phone ?? '')).slice(0, 24);"]);

const main = async () => {
    console.log('\n📍 بطاقةُ الموقع — رقمُ الفرع بالتنفيذ');
    // ── الوهميُّ مرآةُ الخادم، لا تخمينُه ──
    const defFiles = [...new Set(RULE.norm.map((d) => d.f))];
    if (!dbPhone) {
        console.log(`\n❌ تعذّر بناءُ مرآة \`taki_norm_branch_phone\` (${defFiles.join(' · ') || 'لا ملفّ يعرّفها'}) — تغيّرت بنيتُها: حدّث الوهميّ`);
        finished = true;
        process.exit(1);
    }
    const SPAN = spanOf();
    const ruleSeen = (r) => JSON.stringify({ problems: r.problems, norm: r.norm.map((d) => [d.f, d.mirror && d.mirror.shape]),
        tg: r.tg.map((d) => [d.f, d.ok]), trig: r.trig.map((t) => [t.f, t.kind, t.ok]), alias: r.alias, cut: r.cut });
    check(`الوهميُّ من الهجرة نفسِها: كلُّ تعريفٍ لـ\`taki_norm_branch_phone\` في ${SQL_FILES.length} ملفّ SQL (بأيّ حالةِ أحرفٍ وبمخطّطٍ أو بدونه — ${RULE.norm.length} في ${defFiles.join(' · ') || 'لا ملفّ'}) بنيةٌ واحدةٌ مقروءةٌ كلُّها، ومشغّلُها في كلّ \`CREATE\` على \`phone\` وحده ولا \`DROP\` بلا إعادة، ولا مشغّلَ على الفروع باسمٍ آخر ينفّذ التطبيع`,
        RULE.problems.length === 0, ruleSeen(RULE));
    // 🔨 VB-1 — كسراتُ القارئ: ملفٌّ يُضاف في الذاكرة بعد ملفّات SQL كلِّها، فيجب أن يُسقط الفحصَ الأوّلَ بسببه هو وحده (بأعيان
    //    المشكلات) — ويُرى ما أُضيف أوّلاً، وإلّا فالكسرةُ لم تُحقن. والضابطُ بالصيغ نفسِها سليمةً يمرّ: القارئُ لا يتّهم الشكل.
    const NORM_RAW = (() => {
        const t = read(SQL);
        const at = t.indexOf('CREATE OR REPLACE FUNCTION public.taki_norm_branch_phone(');
        const m = at < 0 ? null : /AS \$function\$([\s\S]*?)\$function\$/.exec(t.slice(at));
        return m ? m[1] : '';
    })();
    // 🪤 الاستبدالُ بدالّة: `$'` في نصّ الاستبدال نمطٌ خاصّ («ما بعد المطابَق») فيُفسد الجسم — وقع هنا أوّلَ مرّة.
    const NINE = NORM_RAW.replace("v_d ~ '^[0-9]{10,15}$'", () => "v_d ~ '^[0-9]{9,15}$'");
    const lowerDef = (body, tag = '$$', name = 'taki_norm_branch_phone') =>
        `create or replace function ${name}(p_raw text)\nreturns text language plpgsql immutable\nas ${tag}${body}${tag};\n`;
    const KV = 'supabase/zz_kasra_vb1.sql';
    const kv = (label, text, expect, seen, why) => {
        const r = serverRule([...SQL_TEXTS, [KV, text]]);
        let injected = false;
        try { injected = !!seen(r); } catch { injected = false; }
        // ما تضيفه الكسرةُ فوق مشكلات الشجرة نفسِها (صفرٌ وهي سليمة) — فلا تسقط الكسراتُ معاً لعيبٍ في غيرها.
        const delta = [...RULE.problems, ...expect].sort();
        check(`${label} ⇒ ${why} — المشكلات: ${r.problems.join(' ، ') || 'لا شيء'}`, injected && same([...r.problems].sort(), delta), ruleSeen(r));
    };
    const fromKv = (list) => list.filter((d) => d.f === KV);
    kv('كسرة: تعريفٌ بلا مخطّطٍ وبأحرفٍ صغيرة ووسمِ «$$»، بقاعدةٍ أوسع (تسعُ خانات)', lowerDef(NINE), ['norm:differs@' + KV],
        (r) => fromKv(r.norm).length === 1 && fromKv(r.norm)[0].mirror
            && JSON.parse(fromKv(r.norm)[0].mirror.shape).pats.includes('^[0-9]{9,15}$')
            && !JSON.parse(r.norm.find((d) => d.f === SQL).mirror.shape).pats.includes('^[0-9]{9,15}$'),
        'يُرى التعريفُ ويُقرأ، وبنيتُه تخالف الهجرة');
    kv('كسرة: تعريفان في ملفٍّ واحد — الأوّلُ كالهجرة والثاني أوسع', lowerDef(NORM_RAW) + lowerDef(NINE), ['norm:differs@' + KV],
        (r) => fromKv(r.norm).map((d) => d.mirror && JSON.parse(d.mirror.shape).pats.includes('^[0-9]{9,15}$')).join() === 'false,true',
        'يُرى التعريفان كلاهما، والثاني يخالف');
    kv('كسرة: المشغّلُ على كلّ UPDATE', 'DROP TRIGGER IF EXISTS tr_norm_branch_phone ON public.store_branches;\n'
        + 'CREATE TRIGGER tr_norm_branch_phone\n    BEFORE INSERT OR UPDATE ON public.store_branches\n'
        + '    FOR EACH ROW EXECUTE FUNCTION public.tg_norm_branch_phone();\n', ['trigger:shape@' + KV],
        (r) => fromKv(r.trig).map((t) => t.kind).join() === 'drop,create', 'يُرى المشغّلُ الأوسع فيسقط شكلُه');
    kv('كسرة: حذفُ المشغّل بلا إعادة', 'drop trigger if exists tr_norm_branch_phone on store_branches;\n', ['trigger:dropped@' + KV],
        (r) => fromKv(r.trig).map((t) => t.kind).join() === 'drop', 'يُرى الحذفُ ولا إنشاءَ بعده');
    // v17.32 (VB1-N1) — مشغّلٌ ثانٍ باسمٍ آخر · وتعليقٌ بين `FUNCTION` واسمِه · وسلاسلُ فيها علامةُ تعليقٍ ليست تعليقاً · ونصٌّ مبتور.
    kv('كسرة: مشغّلٌ ثانٍ باسمٍ آخر ينفّذ التطبيعَ على كلّ UPDATE',
        'CREATE TRIGGER tr_norm_branch_phone_all BEFORE UPDATE ON public.store_branches FOR EACH ROW EXECUTE FUNCTION public.tg_norm_branch_phone();\n',
        ['trigger:alias@' + KV], (r) => fromKv(r.alias).map((a) => a.name).join() === 'tr_norm_branch_phone_all' && fromKv(r.trig).length === 0,
        'يُرى المشغّلُ ولو لم يحمل الاسمَ فيسقط');
    kv('كسرة: تعريفٌ بتعليقٍ بين `FUNCTION` واسمِه، بقاعدةٍ أوسع (تسعُ خانات)',
        lowerDef(NINE).replace('create or replace function ', () => 'CREATE OR REPLACE FUNCTION /* v18 */ public.'), ['norm:differs@' + KV],
        (r) => fromKv(r.norm).length === 1 && fromKv(r.norm)[0].mirror && JSON.parse(fromKv(r.norm)[0].mirror.shape).pats.includes('^[0-9]{9,15}$'),
        'يُرى التعريفُ ويُقرأ، وبنيتُه تخالف الهجرة');
    kv('كسرة: علاماتُ تعليقٍ داخل سلسلةٍ و`E\'…\'` وسلسلةِ دولار — ثمّ تعريفٌ أوسع',
        "select '/*' as a, E'\\'/*' as b, $re$/*$re$ as c;\n" + lowerDef(NINE), ['norm:differs@' + KV],
        (r) => fromKv(r.norm).length === 1 && fromKv(r.norm)[0].mirror && JSON.parse(fromKv(r.norm)[0].mirror.shape).pats.includes('^[0-9]{9,15}$'),
        'لا تُحسب العلامةُ في السلسلة تعليقاً يبتلع ما بعده، فيُرى التعريف');
    kv('كسرة: نصٌّ ينتهي داخل جسم دالّة', lowerDef(NORM_RAW).replace(/\$\$;\n$/, () => ''), ['norm:unreadable@' + KV, 'sql:unterminated@' + KV],
        (r) => fromKv(r.cut).map((c) => c.unterminated).join() === 'dollar $$' && fromKv(r.norm).length === 1,
        'يُقال إن القراءةَ بُترت، ولا يُبنى على ما بعدها');
    kv('ضابط: التعليقُ في كلّ موضعٍ من التعريف والمشغّل سليمين، ومشغّلٌ باسمٍ آخر في تعليقٍ كتليٍّ متداخل أو على جدولٍ غيرِ الفروع',
        '/* create trigger tr_x before update on store_branches for each row execute function tg_norm_branch_phone();\n'
        + '   /* متداخل */ create trigger tr_y before update on store_branches for each row execute function tg_norm_branch_phone(); */\n'
        + 'create trigger tr_z before update on public.store_branches_archive for each row execute function tg_norm_branch_phone();\n'
        + lowerDef(NORM_RAW, '$fn$', '"public"."taki_norm_branch_phone"').replace('create or replace function', () => 'create /* c */ or replace function -- c\n')
        + 'create trigger tr_norm_branch_phone /* phone; only */ before insert or update of phone on store_branches -- c;\n'
        + '  for each row execute function tg_norm_branch_phone();\n', [],
        (r) => fromKv(r.norm).length === 1 && fromKv(r.norm)[0].mirror && fromKv(r.trig).map((t) => `${t.kind}:${t.ok}`).join() === 'create:true'
            && fromKv(r.alias).length === 0 && fromKv(r.cut).length === 0,
        'يُرى التعريفُ والمشغّلُ ولا مشكلة');
    kv('ضابط: الصيغُ نفسُها سليمةً — بتنصيصٍ وبلا مخطّط، و`OR REPLACE TRIGGER` و`EXECUTE PROCEDURE`، وتعريفٌ ومشغّلٌ أوسعُ في تعليق',
        '-- create or replace function taki_norm_branch_phone(p_raw text) returns text language sql as $$ select p_raw $$;\n'
        + '-- create trigger tr_norm_branch_phone before insert or update on store_branches for each row execute function tg_norm_branch_phone();\n'
        + lowerDef(NORM_RAW, '$fn$', '"public"."taki_norm_branch_phone"')
        + 'drop trigger if exists "tr_norm_branch_phone" on store_branches;\n'
        + 'create or replace trigger tr_norm_branch_phone before insert or update of phone on "public"."store_branches"\n'
        + '  for each row execute procedure tg_norm_branch_phone ();\n', [],
        (r) => fromKv(r.norm).length === 1 && fromKv(r.norm)[0].mirror && fromKv(r.trig).map((t) => `${t.kind}:${t.ok}`).join() === 'drop:true,create:true',
        'يُرى التعريفُ والمشغّلُ ولا مشكلة');
    // فحوصُ الهجرة نفسِها (§③ فيها) على المرآة — فلا تكون المرآةُ أرحمَ ممّا اختبره كاتبُ الدالّة.
    const own = [['٠٥٥١٢٣٤٥٦٧', '0551234567'], ['  +966 55 123 4567 ', '+966 55 123 4567'], ['013 8123456', '013 8123456'],
        ['   ', null], ['123', REJECT], ['هاتف', REJECT]];
    check(`والمرآةُ تجتاز فحوصَ الهجرة الستّة: الأرقامُ العربيّة · الدوليّ · الثابت · الفراغ ⇐ NULL · والرفضُ برمزه`,
        own.every(([raw, want]) => dbPhone(raw) === want), JSON.stringify(own.map(([raw]) => String(dbPhone(raw)))));
    // VB-3 — وقصُّ المرآة قصُّ `btrim` بعينه، لا قصُّ JavaScript: قِيس على PostgreSQL 16 بدالّة الهجرة نفسِها (٢٢ ديسمبر ٢٠٢٦،
    //    `postgres --single` على عنقودٍ محلّيّ): المسافةُ وحدها تُقصّ، وNBSP والجدولةُ والسطرُ والمسافةُ العريضة وBOM تبقى —
    //    فالفراغُ منها وحده يُردّ (`P0001`)، والرقمُ بينها يُحفظ بها. ومرآةٌ تقصّها كلَّها أرحمُ من الخادم (CLAUDE.md v17.25).
    const PG16 = [['   ', null], ['\u00a0', REJECT], ['\t', REJECT], ['\n', REJECT], ['\u3000', REJECT], ['\ufeff', REJECT],
        [' \u00a0 ', REJECT], ['  0501234567  ', '0501234567'], ['\u00a00501234567\u00a0', '\u00a00501234567\u00a0'],
        ['\t0501234567\n', '\t0501234567\n']];
    check('والمرآةُ تقصّ ما تقصّه `btrim` وحده (قِيس على PostgreSQL 16): المسافةُ تُقصّ، والفراغُ غيرُها يبقى — عشرُ حالات',
        PG16.every(([raw, want]) => dbPhone(raw) === want),
        JSON.stringify(PG16.map(([raw]) => [raw, dbPhone(raw) === REJECT ? 'REJECT' : dbPhone(raw)])));
    check(`ورسائلُ الرفض أربعٌ مختلفة (رسالةُ الرقم · المكرّر · الصلاحية · ردُّ الخادم العامّ): «${SERVER}»`,
        new Set([CLIENT, DUP, NO_ROW, SERVER]).size === 4 && typeof SERVER === 'string' && SERVER.length > 0, SERVER);

    const base = await run().catch((e) => ({ error: String(e && e.message || e) }));
    const fellIn = (prefix) => (base.fell || []).filter((id) => id.startsWith(prefix));
    const shown = (prefix) => JSON.stringify({ fell: fellIn(prefix), got: base.got });
    check(`① بطاقةُ الموقع في ${ROWS.length} حالة: ما يُحفظ يُرسَل كما كُتب (بأرقامٍ لاتينيّة)، والمجّانيُّ 800 يُحفظ، وما لا يصحّ يُردّ هنا بلا إرسال، والمحوُ ⇐ null`,
        !base.error && fellIn('card:').length === 0, base.error || shown('card:'));
    check(`② (أ) ما قبله v17.31 ويقبله الخادمُ يُحفظ كما كُتب — ${SPAN.premise} صيغةً من ${CORPUS.length} (منها ${SPAN.premise800} مجّانيّة و${SPAN.padded} بين فراغين تُقصّ)، والفراغُ وحده محوٌ (${SPAN.blank})`,
        !base.error && !fellIn('prop:a').length, base.error || shown('prop:a'));
    check(`② (ب) ولا يُرسَل رقمٌ يردّه الخادم — ${CORPUS.length} صيغةً (منها ${SPAN.traps} كان v17.31 يقبلها والخادمُ يردّها · و${SPAN.over} أطولُ من الحقل)`,
        !base.error && !fellIn('prop:b').length, base.error || shown('prop:b'));
    check('② (ج) ولا يُقبل ما رفضه v17.31 — القاعدةُ تُصلح ولا تتوسّع',
        !base.error && !fellIn('prop:c').length, base.error || shown('prop:c'));
    check(`② (د) والشرطُ الأوّلُ وحده قاعدةُ الخادم بعينها: لو كان لكلّ رقمٍ واتساب لحُفظ ما يقبله الخادمُ (${SPAN.dbYes}) ورُدّ هنا ما يردّه (${SPAN.dbNo}، منها ${SPAN.nine} بتسعِ خاناتٍ لا تبدأ بـ5)`,
        !base.error && !fellIn('prop:d').length, base.error || shown('prop:d'));
    // جدولٌ ينقص يمرّ بلا أن يُسقط شيئاً — فعددُه مقيسٌ، والمدوّنةُ تُقاس سعتُها لا وجودُها.
    check(`والجدولُ والمدوّنةُ كاملان: ${base.ran} حالةً جرت (${ROWS.length} + 4 ≥ 34) · مدوّنةٌ ≥ 5000 بشروطٍ ≥ 300 · 20 · 50 · 500 · 500 · 500 · 20 · 8 · 300`,
        !base.error && base.ran === ROWS.length + 4 && ROWS.length >= 30 && CORPUS.length >= 5000 && SPAN.blank >= 8 && SPAN.padded >= 300
        && SPAN.premise >= 300 && SPAN.premise800 >= 20 && SPAN.traps >= 50 && SPAN.over >= 500
        && SPAN.dbYes >= 500 && SPAN.dbNo >= 500 && SPAN.nine >= 20,
        JSON.stringify({ ran: base.ran, rows: ROWS.length, corpus: CORPUS.length, SPAN }));

    // ③ v17.41 — وتاجرٌ على الواجهة الإنجليزيّة يقرأ كلَّ رفضٍ بلغته (كانت ثلاثُ جملٍ عربيّةً دائماً، والرابعةُ من الخادم).
    const AR = /[\u0600-\u06FF]/;
    const CAP_DB = { from: () => ({ update: () => ({ eq: () => ({ select: async () => ({ data: null, error: pgErr('BRANCH_DISPLAY_CAP:2') }) }) }) }) };
    const english = (muts = []) => quiet(async () => {
        const env = { db: null };
        const repo = loadRepo(env, muts);
        const seen = {};
        for (const [id, on, patch] of [['اسمٌ فارغ', OWN, { nameAr: '  ' }], ['رقمٌ لا يصحّ', OWN, card('920012345')],
            ['موقعُ متجرٍ آخر', FOREIGN, card('0551234567')], ['اسمٌ مكرّر', OWN, { nameAr: 'فرع الخبر' }]]) {
            env.db = makeDb();
            seen[id] = await repo.setCard(on, patch, false);
        }
        env.db = CAP_DB;
        seen['سقفُ العرض'] = await repo.setDisplayed(OWN, true, false);
        return seen;
    });
    const arabicIn = (seen) => Object.keys(seen).filter((k) => seen[k].ok !== false || !seen[k].error || AR.test(seen[k].error));
    const en = await english();
    check(`③ وبالإنجليزيّة: ${Object.keys(en).length} حالاتِ رفضٍ كلُّها جملةٌ إنجليزيّة — «${en['رقمٌ لا يصحّ'].error}»`,
        Object.keys(en).length === 5 && !arabicIn(en).length && /\b2 locations\b/.test(en['سقفُ العرض'].error), JSON.stringify(arabicIn(en)));
    for (const [label, mutation, expect] of [
        ['رسالةُ الرقم بالعربيّة دائماً', M(["error: isRTL ? 'رقم الفرع غير صالح", "error: true ? 'رقم الفرع غير صالح"]), ['رقمٌ لا يصحّ']],
        ['رسالةُ الصلاحية بالعربيّة دائماً', M(['const notSaved = (isRTL: boolean): string => isRTL\n', 'const notSaved = (isRTL: boolean): string => (isRTL || true)\n']), ['موقعُ متجرٍ آخر']],
        ['سقفُ العرض بالعربيّة دائماً', M(['displayCapText(Number(m[1]), isRTL)', 'displayCapText(Number(m[1]), true)']), ['سقفُ العرض']],
    ]) {
        const fell = arabicIn(await english(mutation));
        check(`كسرة: ${label} ⇒ يسقط ${expect.join(' ، ')} وحده`, same(fell, expect), JSON.stringify(fell));
    }

    console.log('🔨 كسراتٌ مقصودة — كلٌّ يُسقط حالاتِه بأعيانها، وللسبب المقصود');
    const kf = async (label, mutation, expect, because, why) => {
        let out;
        try { out = await run(mutation); } catch (e) { out = { error: String(e && e.message || e) }; }
        const fell = Array.isArray(out.fell) ? out.fell : [];
        let reason = false;
        try { reason = !out.error && !!because(out.got || {}); } catch { reason = false; }
        check(`${label} ⇒ ${why} — سقط: ${fell.join(' ، ') || 'لا شيء'}`,
            !out.error && same([...fell].sort(), [...expect].sort()) && reason, JSON.stringify(out));
    };
    const MOBILE = ['card:جوّال 05', 'card:جوّالٌ بأرقامٍ عربيّة', 'card:جوّالٌ بلا صفر', 'card:جوّالٌ بـ+966 ومسافات', 'card:جوّالٌ بـ00966',
        'card:جوّالٌ بـ+966 ثمّ صفر', 'card:جوّالٌ بين مسافات'];
    const TOLL = ['card:المجّانيّ 800', 'card:المجّانيّ بمسافات', 'card:المجّانيّ بأرقامٍ عربيّة', 'card:المجّانيّ بـ00'];
    const LONG = ['card:ستَّ عشرةَ خانة', 'card:سبعَ عشرةَ خانة', 'card:أصفارٌ بعد 966'];     // له واتساب، ويردّه الخادم
    await kf('لا مكانَ للمجّانيّ', B_NO_800, [...TOLL, 'prop:a'],
        (g) => g['card:المجّانيّ 800'] === REFUSED, 'يُردّ 800 الذي قبله v17.31 ويقبله الخادم (AUD-CONTACT-1)');
    await kf('الصلاحيةُ = واتساب', B_WA_ONLY,
        ['card:ثابت', ...TOLL, ...LONG, 'prop:a', 'prop:b', 'prop:d'],
        (g) => g['card:ثابت'] === REFUSED && g['card:سبعَ عشرةَ خانة'].startsWith('خادم '),
        'يُردّ الثابتُ والمجّانيّ، ويُرسَل ما يردّه الخادمُ فيقرأ التاجرُ «حاول مرّةً أخرى»');
    await kf('كلُّ ما فيه رقم', B_ANY_DIGIT,
        ['card:الموحّد 920', 'card:قصير', 'card:966 أمام ثابت', 'card:ثابتٌ بلا منطقة', 'card:المجّانيّ بـ+966',
            ...LONG, 'card:أطولُ من الحقل', 'prop:b', 'prop:c', 'prop:d'],
        (g) => g['card:الموحّد 920'].startsWith('خادم ') && g['card:966 أمام ثابت'].startsWith('حُفظ '),
        'يُرسَل 920 فيردّه الخادم، ويُحفظ ما رفضه v17.31');
    await kf('بلا شرط الخادم', B_NO_SERVER, [...LONG, 'prop:b', 'prop:d'],
        (g) => g['card:ستَّ عشرةَ خانة'].startsWith('خادم '), 'يُرسَل ما له واتساب ويردّه الخادم (أكثرُ من خمسَ عشرةَ خانة)');
    await kf('بلا الجوّال ذي التسع', B_NO_NINE, ['card:جوّالٌ بلا صفر', 'prop:a', 'prop:d'],
        (g) => g['card:جوّالٌ بلا صفر'] === REFUSED, 'يُردّ الجوّالُ بلا صفر وقد قبله الخادمُ وv17.31');
    await kf('ستَّ عشرةَ خانة', B_SIXTEEN, ['card:ستَّ عشرةَ خانة', 'card:أصفارٌ بعد 966', 'prop:b', 'prop:d'],
        (g) => g['card:ستَّ عشرةَ خانة'].startsWith('خادم '), 'يُرسَل رقمٌ بستَّ عشرةَ خانة فيردّه الخادم');
    await kf('بلا الثابت', B_NO_LAND, ['card:ثابت', 'prop:a'],
        (g) => g['card:ثابت'] === REFUSED, 'يُردّ الهاتفُ الثابت (لا واتساب له)');
    await kf('المجّانيُّ بلا 00', B_NO_00, ['card:المجّانيّ بـ00', 'prop:a'],
        (g) => g['card:المجّانيّ بـ00'] === REFUSED, 'يُردّ «00800…» وقد قبله v17.31 (كان `waNumber` يُسقط الصفرين)');
    await kf('بلا واتساب', B_NO_WA, [...MOBILE, 'card:دوليّ', 'card:موقعُ متجرٍ آخر', 'prop:a', 'prop:d'],
        (g) => g['card:جوّال 05'] === REFUSED && g['card:دوليّ'] === REFUSED, 'يُردّ الجوّالُ والدوليّ');
    await kf('الأرقامُ بنصّها', B_RAW_DIGITS,
        ['card:جوّالٌ بـ+966 ومسافات', 'card:جوّالٌ بـ+966 ثمّ صفر', 'card:دوليّ', 'card:المجّانيّ بمسافات', 'card:المجّانيّ بأرقامٍ عربيّة',
            'card:المجّانيّ بـ00', 'prop:a', 'prop:d'],
        (g) => g['card:المجّانيّ بمسافات'] === REFUSED, 'يُردّ كلُّ رقمٍ كُتب بمسافاتٍ أو بـ«+»');
    await kf('يُفحص ما كُتب ويُرسَل المقصوص', B_CUT_AFTER, ['card:أطولُ من الحقل', 'prop:b', 'prop:d'],
        (g) => g['card:أطولُ من الحقل'].startsWith('خادم '), 'يُفحص النصُّ كاملاً ويُرسَل أوّلُه فيردّه الخادم (كما في v17.31)');
    // والخادمُ يفحص النصَّ كلَّه ويحفظ أوّلَه (`left(v, 24)`) — فما يُحفظ رقمٌ غيرُ الذي فُحص («+» ومسافاتٌ وصفر).
    await kf('لا قصّ', B_NO_CUT, ['card:أطولُ من الحقل', 'prop:b', 'prop:d'], (g) => {
        const s = String(g['card:أطولُ من الحقل']);
        if (!s.startsWith('حُفظ ')) return false;
        const sent = JSON.parse(s.slice('حُفظ '.length)).phone;
        return sent.length > FIELD && dbPhone(sent).replace(/\D/g, '') === '0';
    }, 'يُرسَل النصُّ كاملاً فيحفظ الخادمُ أوّلَه — رقماً غيرَ الذي فُحص');
    const cutDigits = (raw) => latin(raw).slice(0, FIELD).replace(/\D/g, '');
    await kf('تسعُ خاناتٍ أيّاً كانت', B_NINE_ANY, ['prop:d'],
        (g) => g['prop:d'].some.length > 0 && g['prop:d'].some.every(([raw, seen]) => /^[0-46-9]\d{8}$/.test(cutDigits(raw)) && seen.startsWith('خادم ')),
        'الشرطُ الأوّلُ يقبل تسعَ خاناتٍ يردّها الخادم (الموحّد 920 منها) — والشرطُ الثاني يحجبها اليومَ وحده');
    // VB-3 — فراغٌ وحده: يُقرأ رقماً لا محواً، فيقرأ التاجرُ «رقم الفرع غير صالح» ولا يُرسَل شيء.
    await kf('المحوُ على النصّ قبل القصّ', B_ERASE_RAW, ['card:فراغٌ بمسافات', 'card:مسافةٌ غيرُ فاصلة', 'prop:a', 'prop:d'],
        (g) => g['card:فراغٌ بمسافات'] === REFUSED && g['card:مسافةٌ غيرُ فاصلة'] === REFUSED
            && g['prop:a'].some.every(([raw, seen]) => latin(raw) === '' && seen === REFUSED),
        'الفراغُ وحده يُردّ «رقماً غيرَ صالح» بدل أن يُمحى');
    // VB-3 — بلا قصّ: الفراغُ وحده يُردّ، والرقمُ بين مسافاتٍ يُرسَل بها (والخادمُ لا يقصّ NBSP ولا الجدولة فيحفظها).
    await kf('بلا قصّ', B_NO_TRIM, ['card:فراغٌ بمسافات', 'card:مسافةٌ غيرُ فاصلة', 'card:جوّالٌ بين مسافات', 'prop:a', 'prop:b', 'prop:d'],
        (g) => g['card:جوّالٌ بين مسافات'] === 'حُفظ ' + J({ name_ar: NAME, address: ADDR, phone: '  0501234567  ' })
            && g['card:فراغٌ بمسافات'] === REFUSED,
        'يُرسَل الرقمُ بمسافاته، ويُردّ الفراغُ وحده');

    console.log(fail ? `\n❌ ${pass} ناجح · ${fail} فاشل` : `\n✅ ${pass} ناجح · 0 فاشل`);
    finished = true;
    process.exit(fail ? 1 : 0);
};

main().catch((e) => {
    console.log('\n❌ تعذّر التشغيل: ' + (e && e.stack || e));
    finished = true;
    process.exit(1);
});
