/**
 * dbRefusals.js — كلُّ رفضٍ تكتبه القاعدةُ، مقروءاً من نصّها (v17.41)
 *
 *   const refusals = readDb();
 *   refusals('cancel_booking')          ما ترفعه الدالّةُ وكلُّ دالّةٍ تناديها
 *   refusals('bookings:INSERT')         ما ترفعه مشغّلاتُ الجدول عند الإدراج
 *   refusals('bookings:UPDATE:status')  وعند تعديل هذه الأعمدة وحدها (`UPDATE OF` لغيرها لا تعمل) — وبلا أعمدةٍ: كلُّها
 *     ⇒ [{ fn, file, message, code, hint, dynamic }]
 *
 * المصدر: لقطةُ عقل القاعدة الحيّ (`supabase/schema/10-live-db-logic.sql`) وكلُّ هجرة، ولكلّ دالّةٍ **كلُّ** تعريفاتها:
 * اللقطةُ أقدمُ من هجراتٍ بعدها، وهجرةٌ في المستودع قد لم تُشغَّل بعد — فالجملةُ قد تأتي من أيّها.
 *
 * `%` في الجملة تصير مثالاً: اسماً بين «…» ورقماً في غيره. وما كلُّه متغيّرٌ (`RAISE EXCEPTION '%', v`) يُوسم `dynamic`
 * فلا يُعرف نصُّه من هنا — مثالُه على من يستعمله. و`taki_rate_check` تُقرأ من نداءاتها: نصُّها معاملٌ تمرّره كلُّ دالّة.
 *
 * 🪤 ولا يرى دالّةً تبنيها هجرةٌ بتحويل النصّ الحيّ (`replace` داخل `DO`) — تظهر حين تُجدَّد اللقطة.
 */
'use strict';
const fs = require('fs');
const path = require('path');

const ROOT = path.join(__dirname, '..', '..');
const SNAPSHOT = 'supabase/schema/10-live-db-logic.sql';
const MIGRATIONS = 'supabase/migrations';

const noComments = (sql) => sql.replace(/--[^\n]*/g, '');
const literal = (s) => s.replace(/''/g, "'");
const sample = (msg) => msg.replace(/«%»/g, '«قميص أحمر»').replace(/%/g, '3');
const setting = (tail, name) => (tail.match(new RegExp(`${name}\\s*=\\s*'([^']*)'`, 'i')) || [])[1] || '';

const raisedBy = (body, fn, file) => {
    const code = noComments(body);
    const out = [...code.matchAll(/RAISE\s+EXCEPTION\s+'((?:[^']|'')*)'([\s\S]*?);/gi)].map(([, msg, tail]) => ({
        fn, file, message: sample(literal(msg)), code: setting(tail, 'ERRCODE') || 'P0001', hint: setting(tail, 'HINT'),
        dynamic: /^%$/.test(msg.trim()),
    }));
    for (const [, args] of code.matchAll(/taki_rate_check\s*\(([\s\S]*?)\)\s*;/g)) {
        const said = [...args.matchAll(/'((?:[^']|'')*)'/g)].map((m) => literal(m[1]));
        if (said.length) out.push({ fn, file, message: said[said.length - 1], code: 'P0001', hint: 'P0011', dynamic: false });
    }
    return out;
};

/** `extra`: نصوصٌ تُضاف إلى ما في المستودع `[[اسم، نصّ]]` — لاختبارِ «حارسٌ جديدٌ في هجرةٍ جديدة». */
const readDb = ({ extra = [] } = {}) => {
    const files = [SNAPSHOT, ...fs.readdirSync(path.join(ROOT, MIGRATIONS)).filter((f) => f.endsWith('.sql')).map((f) => `${MIGRATIONS}/${f}`)]
        .map((f) => [path.basename(f), fs.readFileSync(path.join(ROOT, f), 'utf8')]);
    const defs = new Map(), triggers = [];
    for (const [file, sql] of [...files, ...extra]) {
        for (const m of sql.matchAll(/CREATE (?:OR REPLACE )?FUNCTION\s+(?:public\.)?"?(\w+)"?\s*\(([\s\S]*?)\$(\w*)\$([\s\S]*?)\$\3\$/gi)) {
            if (!defs.has(m[1])) defs.set(m[1], []);
            defs.get(m[1]).push({ body: m[4], file });
        }
        for (const m of sql.matchAll(/CREATE (?:OR REPLACE )?(?:CONSTRAINT )?TRIGGER\s+\w+\s+([^;]*?)\bON\s+(?:public\.)?(\w+)([^;]*?)EXECUTE (?:FUNCTION|PROCEDURE)\s+(?:public\.)?(\w+)/gi)) {
            const of = m[1].match(/UPDATE OF\s+([\w\s,]+?)(?:\s+OR\s|\s*$)/i);
            triggers.push({ when: m[1].toUpperCase(), of: of ? of[1].split(',').map((c) => c.trim()) : null, table: m[2], fn: m[4] });
        }
    }
    const reached = (names) => {
        const seen = new Set(), next = [...names];
        while (next.length) {
            const n = next.pop();
            if (seen.has(n) || !defs.has(n) || n === 'taki_rate_check') continue;
            seen.add(n);
            for (const d of defs.get(n)) for (const m of noComments(d.body).matchAll(/\b(\w+)\s*\(/g)) next.push(m[1]);
        }
        return seen;
    };
    const cache = new Map();
    const refusals = (target) => {
        if (cache.has(target)) return cache.get(target);
        const [name, event, columns] = target.split(':');
        const fires = (t) => t.table === name && t.when.includes(event)
            && (event !== 'UPDATE' || !columns || !t.of || columns.split(',').some((c) => t.of.includes(c)));
        const names = event ? triggers.filter(fires).map((t) => t.fn) : [name];
        const out = new Map();
        for (const fn of reached(names)) {
            for (const d of defs.get(fn)) for (const r of raisedBy(d.body, fn, d.file)) out.set(`${r.message}|${r.hint}`, r);
        }
        cache.set(target, [...out.values()]);
        return cache.get(target);
    };
    /** ما تُرجعه دالّةٌ نصّاً (`RETURN '…'`) — لما يُرفع بعدها متغيّراً. */
    refusals.returned = (fn) => (defs.get(fn) || []).flatMap((d) => [...noComments(d.body).matchAll(/RETURN\s+'((?:[^']|'')*)'\s*;/gi)].map((m) => literal(m[1])));
    return refusals;
};

module.exports = { readDb };
