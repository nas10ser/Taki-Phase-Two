'use strict';
/**
 * edgeFn — تشغيلُ دالّة حافةٍ (Deno) كما هي تحت Node، للاختبار (v17.33).
 *
 * الدالّةُ تُترجَم بـTypeScript ثمّ تُنفَّذ، والرقعةُ ثلاثُ نقاطٍ لا غير:
 *   · `Deno.serve(handler)` ⇒ يُلتقط المعالج ويُعاد.
 *   · `Deno.env.get(name)`  ⇒ من `env` الممرَّر (والغائبُ `undefined` كما في Deno).
 *   · استيرادُ عميل القاعدة (`esm.sh` أو `npm:`) ⇒ `{ createClient }` الممرَّر.
 * وأيُّ استيرادٍ آخر يُمرَّر في `imports` بنصّه ورقمِ إصداره، وإلّا يرمي: دالّةٌ تستورد ما لا
 * نعرفه لا تُختبر بصمتٍ على نصفها.
 * و`globals` أسماءٌ عامّةٌ تُحجب عن هذه النسخة وحدها (ساعةٌ ثابتة · سجلٌّ يُقرأ) — لا تُمسّ العامّةُ نفسُها.
 * و`fetch` يُمرَّر اسماً محلّياً فيحجب العامّ: نداءٌ إلى الشبكة من اختبارٍ خطأٌ يُرى لا يُنتظر.
 *
 * 🪤 الخادمُ الوهميُّ لا يكون أرحمَ من الحقيقيّ (درسُ v17.25): عميلُ القاعدة الذي يُمرَّر هنا يرمي على
 *    كلّ جدولٍ أو طريقةٍ لا يعرفها، ويُعيد الأعمدةَ المطلوبة وحدها — انظر `strictAdmin` أدناه.
 */
/* global Request */
const fs = require('fs');
const path = require('path');
const ts = require('typescript');

const SUPABASE_IMPORT = 'https://esm.sh/@supabase/supabase-js@2';
const SUPABASE_IMPORTS = [SUPABASE_IMPORT, 'npm:@supabase/supabase-js@2'];

const compiled = new Map();
/** نصُّ TypeScript ⇐ جافاسكربت. والنصُّ نفسُه يُترجَم مرّةً: الاختبارُ يُشغّله لكلّ حالة. */
function compileTs(source, label = 'module') {
    if (!compiled.has(source)) {
        const js = ts.transpileModule(source, {
            compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
            reportDiagnostics: true,
        });
        if (js.diagnostics && js.diagnostics.length) {
            throw new Error(`${label}: لا تُترجَم — ` + js.diagnostics
                .map((d) => ts.flattenDiagnosticMessageText(d.messageText, ' ')).join(' | '));
        }
        compiled.set(source, js.outputText);
    }
    return compiled.get(source);
}

/** يُحمّل الدالّة من نصّها (لا من مسارها) — فتُشغَّل الكسراتُ على نصٍّ معدَّلٍ بلا كتابة ملفّ. */
function loadEdgeSource(source, { env = {}, createClient, fetch: fetchImpl, imports = {}, globals = {}, label = 'edge function' } = {}) {
    const js = compileTs(source, label);
    let handler = null;
    const Deno = {
        env: { get: (k) => env[k] },
        serve: (h) => { handler = h; },
    };
    const req = (id) => {
        if (Object.prototype.hasOwnProperty.call(imports, id)) return imports[id];
        if (SUPABASE_IMPORTS.includes(id)) {
            if (typeof createClient !== 'function') throw new Error(`${label}: تستورد عميلَ القاعدة ولم يُمرَّر createClient`);
            return { createClient };
        }
        throw new Error(`${label}: استيرادٌ غيرُ متوقَّع «${id}»`);
    };
    const netFetch = fetchImpl || (() => { throw new Error(`${label}: نداءُ شبكةٍ بلا fetch ممرَّر`); });
    new Function('require', 'exports', 'Deno', 'fetch', ...Object.keys(globals), js)(req, {}, Deno, netFetch, ...Object.values(globals));
    if (typeof handler !== 'function') throw new Error(`${label}: لم تنادِ Deno.serve`);
    return handler;
}

const readEdgeSource = (rel) => fs.readFileSync(path.join(__dirname, '..', '..', rel), 'utf8');

/** نداءُ POST بجسم JSON — يُعيد الحالةَ والجسمَ مقروءاً. */
async function post(handler, body, headers = {}) {
    const res = await handler(new Request('http://edge.test/fn', {
        method: 'POST',
        headers: { 'content-type': 'application/json', ...headers },
        body: JSON.stringify(body),
    }));
    let json = null;
    try { json = await res.json(); } catch { /* ليس json */ }
    return { status: res.status, body: json };
}

/**
 * عميلُ قاعدةٍ وهميٌّ صارم. `tables` خريطةُ الجدول ⇐ صفوفه، و`auth`/`rpc` معالجاتٌ يمرّرها الاختبار.
 * كلُّ نداءٍ يُسجَّل في `calls` بترتيبه. والاستعلامُ يدعم ما تستعمله دوالُّنا وحده:
 *   select(cols).eq(col,v).maybeSingle() · insert(row) · upsert(row,opts)
 *   update(patch).eq(col,v) · update(patch).or(expr).neq(col,v)
 *   select(cols).eq(col,v)[.in(col,list)][.order(col,opts)][.limit(n)] ⇒ قائمة
 *   delete({count})[.eq(col,v)][.lte(col,v)] ⇒ `count` لمن طلبه وحده
 * وجدولٌ قيمتُه `{ error }` تتعذّر قراءتُه: يعود `{ data: null, error }` ولا يرمي — كالحقيقيّ.
 * و`select` يُعيد الأعمدةَ المسمّاة وحدها — فدالّةٌ تقرأ عموداً لم تطلبه ترى `undefined` كما في PostgREST.
 */
function strictAdmin({ tables = {}, auth = {}, rpc = {} } = {}) {
    const calls = [];
    const rows = (t) => {
        if (!Object.prototype.hasOwnProperty.call(tables, t)) throw new Error(`جدولٌ غيرُ معروفٍ للعميل الوهميّ: ${t}`);
        return tables[t];
    };
    const pick = (row, cols) => {
        if (cols === '*') return { ...row };
        const o = {};
        for (const c of String(cols).split(',').map((x) => x.trim()).filter(Boolean)) {
            if (!Object.prototype.hasOwnProperty.call(row, c)) throw new Error(`عمودٌ غيرُ معروف: ${c}`);
            o[c] = row[c];
        }
        return o;
    };
    const from = (table) => {
        const st = { table, op: null, cols: '*', patch: null, filters: [], order: null, limit: Infinity, count: false };
        const match = (row) => st.filters.every(([k, col, v]) => {
            if (k === 'eq') return row[col] === v;
            if (k === 'neq') return row[col] !== v;
            if (k === 'in') return v.includes(row[col]);
            if (k === 'lte') return row[col] <= v;
            if (k === 'or') {
                return String(col).split(',').some((part) => {
                    const m = /^([a-z_]+)\.eq\.(.+)$/.exec(part.trim());
                    if (!m) throw new Error(`صيغةُ or غيرُ مدعومة: ${part}`);
                    return String(row[m[1]]) === m[2];
                });
            }
            throw new Error(`مرشِّحٌ غيرُ مدعوم: ${k}`);
        });
        const run = () => {
            if (rows(table).error) return { data: null, error: rows(table).error, count: null };
            if (st.op === 'select') {
                const hit = rows(table).filter(match);
                if (st.order) hit.sort((a, b) => (a[st.order[0]] < b[st.order[0]] ? -1 : 1) * (st.order[1] ? 1 : -1));
                const got = hit.slice(0, st.limit);
                calls.push({ kind: 'select', table, cols: st.cols, filters: st.filters, count: got.length });
                return { data: got.map((r) => pick(r, st.cols)), error: null };
            }
            if (st.op === 'delete') {
                if (!st.filters.length) throw new Error(`حذفٌ بلا مرشِّح على ${table}`);
                const list = rows(table);
                const hit = list.filter(match);
                hit.forEach((r) => list.splice(list.indexOf(r), 1));
                calls.push({ kind: 'delete', table, filters: st.filters, count: hit.length });
                return { data: null, error: null, count: st.count ? hit.length : null };
            }
            if (st.op === 'update') {
                const hit = rows(table).filter(match);
                hit.forEach((r) => Object.assign(r, st.patch));
                calls.push({ kind: 'update', table, patch: st.patch, filters: st.filters, count: hit.length });
                return { data: null, error: null };
            }
            throw new Error(`سلسلةٌ بلا نهايةٍ معروفة على ${table}`);
        };
        const q = {
            select(cols = '*') { if (st.op) throw new Error('select بعد عمليّةٍ أخرى'); st.op = 'select'; st.cols = cols; return q; },
            update(patch) { st.op = 'update'; st.patch = patch; return q; },
            delete(opts) { st.op = 'delete'; st.count = opts?.count === 'exact'; return q; },
            in(col, list) { st.filters.push(['in', col, list]); return q; },
            lte(col, v) { st.filters.push(['lte', col, v]); return q; },
            order(col, opts) { st.order = [col, opts?.ascending !== false]; return q; },
            limit(n) { st.limit = n; return q; },
            eq(col, v) { st.filters.push(['eq', col, v]); return q; },
            neq(col, v) { st.filters.push(['neq', col, v]); return q; },
            or(expr) { st.filters.push(['or', expr, null]); return q; },
            async maybeSingle() {
                if (st.op !== 'select') throw new Error('maybeSingle بلا select');
                if (rows(table).error) return { data: null, error: rows(table).error };
                const hit = rows(table).filter(match);
                calls.push({ kind: 'select', table, cols: st.cols, filters: st.filters, count: hit.length });
                if (hit.length > 1) return { data: null, error: { message: 'multiple rows' } };
                return { data: hit.length ? pick(hit[0], st.cols) : null, error: null };
            },
            async insert(row) {
                rows(table).push({ ...row });
                calls.push({ kind: 'insert', table, row });
                return { data: null, error: null };
            },
            async upsert(row, opts) {
                const key = (opts && opts.onConflict) || 'id';
                const list = rows(table);
                const i = list.findIndex((r) => r[key] === row[key]);
                if (i >= 0) Object.assign(list[i], row); else list.push({ ...row });
                calls.push({ kind: 'upsert', table, row, onConflict: key });
                return { data: null, error: null };
            },
            // السلسلةُ المنتظَرة مباشرةً (`await from(t).update(p).eq(...)`)
            then(resolve, reject) { return Promise.resolve().then(run).then(resolve, reject); },
        };
        return q;
    };
    const guarded = (name, table, nested = {}) => new Proxy({}, {
        get(_t, prop) {
            if (prop === 'then') return undefined;
            if (Object.prototype.hasOwnProperty.call(nested, prop)) return nested[prop];
            const fn = table[prop];
            if (typeof fn !== 'function') throw new Error(`${name}.${String(prop)} غيرُ معروفٍ للعميل الوهميّ`);
            return async (...args) => {
                calls.push({ kind: `${name}.${String(prop)}`, args });
                return fn(...args);
            };
        },
    });
    const client = {
        from,
        rpc: async (fn, args) => {
            if (typeof rpc[fn] !== 'function') throw new Error(`rpc غيرُ معروف: ${fn}`);
            calls.push({ kind: 'rpc', fn, args });
            return rpc[fn](args);
        },
        auth: guarded('auth', auth.self || {}, { admin: guarded('auth.admin', auth.admin || {}) }),
    };
    return { client, calls, createClient: () => client };
}

module.exports = { loadEdgeSource, readEdgeSource, post, strictAdmin, SUPABASE_IMPORT, compileTs };
