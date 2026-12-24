#!/usr/bin/env node
'use strict';
/**
 * test-text-limits.js — خانةُ النصّ الحرّ تقف عند حدٍّ يقبله الخادم (v17.42).
 * ═══════════════════════════════════════════════════════════════════════════════════════════
 * الخادمُ يقيس كلَّ نصٍّ يصله (`tr_client_write_size`). فلا يكتب أحدٌ صفحةً ثمّ يُقال له بعد الإرسال «أطولُ من المسموح»:
 *
 *  ① كلُّ `<textarea` يراها مشترٍ أو تاجرٌ لها حدّ (`maxLength`، أو قصٌّ في `onChange`).
 *  ② وحدُّها لا يزيد على حدّ العمود الذي تُكتب فيه — يُقرأ من الهجرة نفسِها.
 *  ③ وخانةٌ جديدة لا تمرّ حتى يُقال هنا أين تُحفظ.
 *  🔨 وكلُّ فحصٍ يُكسر فيسقط.
 * الشاشاتُ تُقرأ بمحلّل TypeScript لا بنمطٍ نصّيّ: `=>` داخل الوسم تقطع كلَّ نمط.
 */
process.exitCode = 1;

const fs = require('fs');
const path = require('path');
const ts = require('typescript');
const { walk } = require('./lib/walk');

const ROOT = path.join(__dirname, '..');
const SQL = 'supabase/migrations/v17_42_stored_values_checked.sql';

/** أين تُحفظ كلُّ خانة: «الملفُّ · القيمة» ⇒ [الجدول، العمود]. */
const BOXES = {
    'components/BookingThread.tsx · draft': ['booking_messages', 'body'],
    'components/BuyerAddressCard.tsx · details': ['user_addresses', 'details'],
    'components/ComplaintDialog.tsx · message': ['complaints', 'message'],
    'components/ReportDialog.tsx · reason': ['reports', 'reason'],
    'components/ReviewList.tsx · replyDrafts': ['ratings', 'reply'],
    'components/seller/MerchantComplaints.tsx · draft': ['complaint_replies', 'body'],
    'components/seller/StorePoliciesCard.tsx · policy': ['store_profiles', 'refund_policy'],
    'components/seller/StorePoliciesCard.tsx · terms': ['store_profiles', 'store_terms'],
    'context/AppContext.tsx · #custom-prompt-input': ['bookings', 'merchant_note'],
    'context/AppContext.tsx · ratingComment': ['ratings', 'comment'],
    'pages/DealDetails.tsx · bookingNotes': ['bookings', 'notes'],
    'pages/DealDetails.tsx · reviewComment': ['ratings', 'comment'],
    'pages/MyComplaints.tsx · draft': ['complaint_replies', 'body'],
    'pages/SellerDashboard.tsx · description': ['deals', 'description'],
    'pages/SellerDashboard.tsx · replyDrafts': ['ratings', 'reply'],
    'pages/StoreDetails.tsx · editBio': ['store_profiles', 'bio'],
    'pages/StoreDetails.tsx · replyDrafts': ['ratings', 'reply'],
};

let passed = 0;
let failed = 0;
const check = (name, ok, detail) => {
    if (ok) passed++; else failed++;
    console.log(`${ok ? '  ✓' : '  ✗'} ${name}${!ok && detail ? ` — ${detail}` : ''}`);
};

/** حدودُ الخادم: `tr_client_write_size('المفتاح', 'بايتاتُ الصفّ', 'أحرفُ النصّ', 'عمود=حدّ' …)` لكلّ جدول. */
const serverCaps = (sql) => {
    const caps = {};
    for (const m of sql.matchAll(/\(\s*'([a-z_]+)',\s*(?:'tr_a01_client_size',\s*)?'BEFORE [^']+',\s*\$a\$(?:tr_client_write_size\()?('[^$]+?')\)?\$a\$\)/g)) {
        const [, , text, ...own] = m[2].split(',').map((x) => x.trim().replace(/^'|'$/g, ''));
        caps[m[1]] = { '*': Number(text), ...Object.fromEntries(own.map((o) => [o.split('=')[0], Number(o.split('=')[1])])) };
    }
    return caps;
};
const capOf = (caps, [table, column]) => (caps[table] ? caps[table][column] ?? caps[table]['*'] : undefined);

/** خاناتُ ملفٍّ واحد: قيمتُها وحدُّها وسطرُها. */
const boxesIn = (file, src) => {
    const tree = ts.createSourceFile(file, src, ts.ScriptTarget.ES2022, true, ts.ScriptKind.TSX);
    const constants = Object.fromEntries([...src.matchAll(/^\s*(?:export )?const ([A-Z_]+) = (\d+);/gm)].map((m) => [m[1], Number(m[2])]));
    const found = [];
    const visit = (node) => {
        if ((ts.isJsxSelfClosingElement(node) || ts.isJsxOpeningElement(node)) && node.tagName.getText() === 'textarea') {
            const attr = {};
            for (const a of node.attributes.properties) if (ts.isJsxAttribute(a)) attr[a.name.getText()] = a.initializer ? a.initializer.getText().replace(/^\{|\}$/g, '') : 'true';
            const cut = /\.slice\(0, (\d+)\)/.exec(attr.onChange || '');
            const max = attr.maxLength !== undefined ? (constants[attr.maxLength] ?? Number(attr.maxLength)) : cut ? Number(cut[1]) : NaN;
            const value = attr.value ? /^[A-Za-z]+/.exec(attr.value.trim())[0] : `#${(attr.id || '').replace(/"/g, '')}`;
            found.push({ name: `${path.relative('src', file)} · ${value}`, max, line: tree.getLineAndCharacterOfPosition(node.getStart()).line + 1 });
        }
        ts.forEachChild(node, visit);
    };
    visit(tree);
    return found;
};

const FILES = walk(ROOT, ['src'], /\.tsx$/).filter((f) => !/^src\/(pages|components)\/admin\//.test(f));
const source = Object.fromEntries(FILES.map((f) => [f, fs.readFileSync(path.join(ROOT, f), 'utf8')]));
const migration = fs.readFileSync(path.join(ROOT, SQL), 'utf8');

const cases = (src, sql, boxes) => {
    const caps = serverCaps(sql);
    const found = Object.entries(src).flatMap(([f, s]) => (s.includes('<textarea') ? boxesIn(f, s) : []));
    const over = found.filter((b) => boxes[b.name] && !(b.max <= capOf(caps, boxes[b.name])));
    return {
        found,
        limited: { ok: found.length >= 17 && found.every((b) => Number.isInteger(b.max) && b.max > 0), detail: found.filter((b) => !(b.max > 0)).map((b) => `${b.name}:${b.line}`).join(' · ') },
        within: { ok: found.length > 0 && over.filter((b) => b.max > 0).length === 0 && Object.values(boxes).every((at) => capOf(caps, at) > 0), detail: over.map((b) => `${b.name} ${b.max} > ${capOf(caps, boxes[b.name])}`).join(' · ') },
        named: { ok: found.every((b) => boxes[b.name]) && Object.keys(boxes).every((n) => found.some((b) => b.name === n)), detail: found.filter((b) => !boxes[b.name]).map((b) => b.name).join(' · ') || Object.keys(boxes).filter((n) => !found.some((b) => b.name === n)).join(' · ') },
    };
};
const NAMES = { limited: '① لكلّ خانةِ نصٍّ حدّ', within: '② ولا يزيد على ما يقبله الخادم', named: '③ ومعلومٌ أين تُحفظ كلُّ خانة' };

console.log('\nخاناتُ النصّ الحرّ وحدودُ الخادم');
const now = cases(source, migration, BOXES);
for (const k of Object.keys(NAMES)) check(NAMES[k], now[k].ok, now[k].detail);
console.log(`    ${now.found.length} خانة · أكبرُها ${Math.max(...now.found.map((b) => b.max))} حرف`);

console.log('\n🔨 كسرات');
const breakIt = (name, file, from, to, mustFail) => {
    const src = { ...source }; let sql = migration;
    const body = file === SQL ? migration : source[file];
    if (!body || body.split(from).length !== 2) { check(`🔨 ${name}`, false, 'المرساةُ ليست فريدة'); return; }
    if (file === SQL) sql = body.replace(from, () => to); else src[file] = body.replace(from, () => to);
    const got = cases(src, sql, BOXES);
    const fell = Object.keys(NAMES).filter((k) => !got[k].ok).sort().join(' ');
    check(`🔨 ${name}`, fell === [...mustFail].sort().join(' '), `سقط: «${fell}» والمقصود: «${mustFail.join(' ')}»`);
};
breakIt('خانةٌ بلا حدّ', 'src/components/ComplaintDialog.tsx', '<textarea maxLength={10000}', '<textarea', ['limited']);
breakIt('خانةٌ تقبل أكثر من الخادم', 'src/components/ReportDialog.tsx', '<textarea maxLength={4000}', '<textarea maxLength={4001}', ['within']);
breakIt('والخادمُ ضُيّق وحده', SQL, "'notes=20000'", "'notes=900'", ['within']);
breakIt('خانةٌ جديدةٌ لا يُعرف أين تُحفظ', 'src/pages/MyComplaints.tsx', 'value={draft}', 'value={another}', ['named']);

console.log(`\n${failed ? '❌' : '✅'} خاناتُ النصّ: ${passed} نجح · ${failed} فشل`);
process.exitCode = failed ? 1 : 0;
