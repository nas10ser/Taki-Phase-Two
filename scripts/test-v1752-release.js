#!/usr/bin/env node
/**
 * سعةُ الخادم وصلاحيّاتُ المساعدين — ما يُشغَّل على جدة يطابق ما في الموقع (v17.52).
 * ════════════════════════════════════════════════════════════════════════════
 *  ① الهجرتان: تقفان عند أوّل خطأ · حارسُ المختبر · معاملةٌ واحدة · وهما ما جُرِّب على PostgreSQL وخدمةِ التخزين حرفاً بحرف.
 *  ② كلُّ مستودعٍ يرفع إليه الموقعُ له نصيبٌ للموثَّق ولغيره، واسمُ الرفض هو ما تعرفه الشاشة، برمزٍ تُمرّر الخدمةُ نصَّه.
 *  ③ ما أُغلق لا يستعمله شيءٌ عندنا: لا رفعَ متقطّعاً ولا موقَّعاً، ولا قراءةَ لمخطّط التخزين من واجهة القاعدة.
 *  ④ كلُّ دالّةِ إدارةٍ يناديها الموقعُ لها صلاحيّةٌ مكتوبة: ما بلا صفٍّ للمدير الأعلى وحده، فيُردّ عنه المساعدُ بلا سببٍ ظاهر.
 *  ⑤ وصورةُ المحادثة: الشاشةُ تعرف أنّ النصيبَ امتلأ.
 *  ⑥ ملفُّ الإصدار يضع ما قبله أوّلاً (v17.51) ثمّ هذه: أمرٌ واحد.
 *  🔨 وكلُّ فحصٍ يُكسر وحده فيسقط هو.
 */
'use strict';
process.exitCode = 1;

const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const { sqlCode, migrationBasics } = require('./lib/migrationText');
const { callsIn, sources } = require('./lib/rpcCalls');
const { makeLoader } = require('./lib/realModules');
const { walk } = require('./lib/walk');

const ROOT = path.join(__dirname, '..');
const read = (f) => fs.readFileSync(path.join(ROOT, f), 'utf8');
const FILES = {
    room: 'supabase/migrations/v17_52_server_limits.sql', perms: 'supabase/migrations/v17_52b_helper_permissions.sql',
    release: 'supabase/ops/releases/v17.52.release', before: 'supabase/ops/releases/v17.51.release',
    words: 'src/utils/attachments.ts', chat: 'src/services/chatAttachments.ts',
};
/** بصمتا ما جُرِّب. تُحدَّثان بعد إعادة التجربة — لا قبلها. */
const REHEARSED = {
    room: 'c1a7ae61c72a4caba158b47c36b3266d4822ed59cd77e37c09e4ad4eddfe2b23',
    perms: '8d891400c98478bd1872bd7737ef6f73b7330d2059452cd677826466bed9af89',
};
const hashOf = (s) => crypto.createHash('sha256').update(s, 'utf8').digest('hex');

let passed = 0, failed = 0;
const check = (name, ok, detail) => { if (ok) passed++; else failed++; console.log(`${ok ? '  ✓' : '  ✗'} ${name}${!ok && detail ? ` — ${detail}` : ''}`); };
const strip = (s) => s.replace(/\/\*[\s\S]*?\*\//g, '').replace(/(^|[^:'"`])\/\/[^\n]*/g, '$1');
const lines = (release) => release.split('\n').filter((l) => l && !l.startsWith('#'));

// ═══ ما في الموقع والدوالّ والبوتات — يُقرأ مرّةً واحدة ═══
const CODE = walk(ROOT, ['src', 'shared', 'api', 'supabase/functions'], /\.(tsx?|m?js)$/).map((f) => [f, strip(read(f))]);
/** المستودعاتُ التي يرفع إليها الموقع، باسمها أو بثابتها في الملفّ نفسِه. */
const buckets = () => {
    const out = new Set();
    for (const [f, src] of CODE) {
        if (!f.startsWith('src/')) continue;
        for (const m of src.matchAll(/storage\s*\.from\(\s*(?:'([a-z]+)'|([A-Z_]+))\s*\)\s*\.upload\(/g)) out.add(m[1] || (new RegExp(`const ${m[2]} = '([a-z]+)'`).exec(src) || [])[1] || `؟${f}`);
    }
    return [...out].sort();
};
/** النصوصُ كما كُتبت، بتعليقاتها: بها تُحسب البصمات. */
const RAW = new Map();
/** آخرُ نصٍّ لكلّ دالّةٍ عامّة: ما كُتب قبل تصدير القاعدة، ثمّ التصدير، ثمّ الهجراتُ بترتيبها. */
const bodies = () => {
    const out = new Map();
    const rank = (f) => (f.startsWith('supabase/migrations/') ? 2 : f === 'supabase/schema/10-live-db-logic.sql' ? 1 : 0);
    const files = walk(ROOT, ['supabase'], /\.sql$/).sort((a, b) => rank(a) - rank(b) || a.localeCompare(b, 'en', { numeric: true }));
    for (const f of files) for (const m of read(f).matchAll(/CREATE (?:OR REPLACE )?FUNCTION (?:public\.)?([a-z_0-9]+)\s*\([\s\S]*?\bAS\s+(\$\w*\$)([\s\S]*?)\2/gi)) { out.set(m[1], sqlCode(m[3])); RAW.set(m[1], m[3]); }
    return out;
};
/** ما كُتب له صفٌّ من قبل. */
const mapped = () => {
    const out = new Set();
    for (const f of walk(ROOT, ['supabase'], /\.sql$/)) {
        for (const m of read(f).matchAll(/INSERT\s+INTO\s+(?:public\.)?admin_rpc_permissions\b([\s\S]*?);/gi)) for (const t of m[1].matchAll(/\(\s*'([a-z_0-9]+)'\s*,\s*'[a-z_0-9]+'/g)) out.add(t[1]);
    }
    return out;
};
const FACTS = { buckets: buckets(), bodies: bodies(), mapped: mapped(), calls: [...new Set(sources().flatMap(([f, s]) => callsIn(f, s)).map((c) => c.fn))] };
const GATE = /\bis_admin\s*\(|_admin_require_ctx/;
const md5 = (s) => crypto.createHash('md5').update(s, 'utf8').digest('hex');
/** من يكتفي بأن المنادي مدير، أيّاً كانت صلاحيّتُه. */
const ROLE_ONLY = /v_caller_role\s*(?:IS DISTINCT FROM|<>|!=)\s*'admin'|NOT EXISTS \(SELECT 1 FROM public\.users u WHERE u\.id = v_uid AND u\.user_type\s*=\s*'admin'\)/;
const ASKS = /\b(?:is_admin|_admin_require_ctx|taki_admin_perm|has_admin_permission|is_super_admin|taki_admin_finance)\s*\(/;
/** ما حذفته هجرةُ الاشتراك: نصُّه باقٍ في التصدير، ولم يعد في القاعدة. */
const GONE = [...((/v_names constant text\[\] := ARRAY\[([\s\S]*?)\];/.exec(read('supabase/migrations/v17_45_subscription.sql')) || [])[1] || '').matchAll(/'([a-z_]+)'/g)].map((m) => m[1]);
/** صفوفُ التعديل في الهجرة، مطبَّقةً على ما في المستودع: البصمةُ قبله وبعده، وكلُّ موضعٍ مرّةً واحدة. */
const gatesOf = (perms) => [...((/FOR r IN SELECT \* FROM \(VALUES\n( {4}\('public\.admin_update_user[\s\S]*?)\n {2}\) x\(sig, was, now, old, new\)/.exec(perms) || [])[1] || '')
    .matchAll(/\('public\.([a-z_0-9]+)\([^']*\)', '([0-9a-f]{32})', '([0-9a-f]{32})', ARRAY\[([\s\S]*?)\], ARRAY\[([\s\S]*?)\]\)/g)].map(([, fn, was, now, a, b]) => {
    const [olds, news] = [[a, 'a'], [b, 'b']].map(([s, q]) => [...s.matchAll(new RegExp(`\\$${q}\\$([\\s\\S]*?)\\$${q}\\$`, 'g'))].map((m) => m[1]));
    let body = RAW.get(fn) || ''; const start = md5(body) === was; let once = olds.length > 0 && olds.length === news.length;
    olds.forEach((o, i) => { once = once && body.split(o).length === 2; body = body.replace(o, () => news[i]); });
    return { fn, ok: start && once && md5(body) === now, body: sqlCode(body) };
});

const cases = async (t) => {
    const room = sqlCode(t.room), perms = sqlCode(t.perms), basics = [t.room, t.perms].map(migrationBasics);
    const limits = (/CREATE OR REPLACE FUNCTION storage\.taki_upload_limits\(\)([\s\S]*?)\$fn\$;/.exec(room) || [])[1] || '';
    const shares = [...limits.matchAll(/\('([a-z]+)', (true|false), (\d+), (\d+)\)/g)].map((m) => ({ bucket: m[1], known: m[2] === 'true', files: +m[3], mb: +m[4] }));
    const share = (bucket, known) => shares.find((s) => s.bucket === bucket && s.known === known);
    const named = (/NEW\.bucket_id NOT IN \(([^)]*)\)/.exec(limits) || [])[1] || '';
    const quota = [...limits.matchAll(/RAISE EXCEPTION '([A-Z_]+)' USING ERRCODE = '(\w+)'/g)].map((m) => [m[1], m[2]]);
    const { uploadQuotaReached, uploadQuotaText } = makeLoader({ patched: { [FILES.words]: t.words } })(FILES.words);
    const grants = [...((/CREATE TEMP TABLE v1752_map[\s\S]*?\) x\(perm, fns\)/.exec(perms) || [])[0] || '').matchAll(/\('([a-z_*]+)',\s*'([a-z_0-9\s]+)'\)/g)].map((m) => [m[1], m[2].trim().split(/\s+/)]);
    const map = new Set(grants.flatMap(([, fns]) => fns)), whoHas = (fn) => grants.filter(([, fns]) => fns.includes(fn)).map(([p]) => p).join(' ');
    /** بصمةُ جسم الدالّة كما تكتبه الهجرة. */
    const written = (name) => { const m = new RegExp(`CREATE OR REPLACE FUNCTION public\\.${name}\\([\\s\\S]*?AS \\$function\\$([\\s\\S]*?)\\$function\\$;`).exec(t.perms); return m ? crypto.createHash('md5').update(m[1]).digest('hex') : ''; };
    const known = [...t.perms.matchAll(/\('public\.(is_admin|_admin_require_ctx)\([a-z]*\)',\s*'([0-9a-f]{32})', '([0-9a-f]{32})'\)/g)];
    const swap = (/WITH old_rows AS \(([\s\S]*?)SELECT set_config\('taki\.v1752b_old'/.exec(perms) || [])[1] || '';
    const picks = perms.match(/SELECT u\.id INTO v_(?:admin|id) FROM [^;]*;/g) || [];
    const orphan = FACTS.calls.filter((fn) => fn.startsWith('admin_')).filter((fn) => { const b = FACTS.bodies.get(fn); return !b || (GATE.test(b) && !map.has(fn) && !FACTS.mapped.has(fn)); });
    const chatOf = async (error) => makeLoader({ patched: { [FILES.words]: t.words, [FILES.chat]: t.chat }, globals: { crypto: { randomUUID: () => 'x' } }, stubs: {
        supabaseClient: { supabase: { storage: { from: () => ({ upload: async () => ({ error }) }) } } }, 'utils/logger': { logger: { warn() {} } } } })(FILES.chat).chatAttachments.upload('B1', { name: 'a.jpg', type: 'image/jpeg' });
    const [sent, cut, full] = await Promise.all([chatOf(null), chatOf({ message: 'Failed to fetch' }), chatOf({ message: 'insert into "objects" - STORAGE_QUOTA_EXCEEDED' })]);
    const now = lines(t.release), was = lines(t.before);
    const gates = gatesOf(t.perms), after = new Map([...FACTS.bodies, ...gates.map((g) => [g.fn, g.body])]);
    const loose = [...gates.filter((g) => !g.ok).map((g) => g.fn), ...[...after].filter(([fn, b]) => ROLE_ONLY.test(b) && !ASKS.test(b) && !GONE.includes(fn)).map(([fn]) => fn)];
    return {
        basics: basics.every((b) => b.stopFirst && b.labGuard && b.oneTransaction),
        bytes: Object.entries(REHEARSED).every(([k, h]) => hashOf(t[k]) === h),
        shares: FACTS.buckets.length > 3 && FACTS.buckets.every((b) => named.includes(`'${b}'`) && [true, false].every((k) => (share(b, k)?.files || 0) >= 40 && share(b, k).mb > 0)),
        // منتجاتُ المتجر بلا حدّ: الصورةُ ثلاثةُ ملفّات، فعشرون ألفَ صورةٍ في شهرٍ للموثَّق.
        wide: (share('deals', true)?.files || 0) >= 60000 && (share('deals', false)?.files || 0) >= 3000 && share('deals', true).mb * 1024 / share('deals', true).files > 300,
        name: quota.some(([m, c]) => c === '42501' && uploadQuotaReached({ message: `insert into "objects" - ${m}` })) && quota.every(([, c]) => c === '42501') && !uploadQuotaReached({ message: 'Failed to fetch' }) && !uploadQuotaReached(null)
            && !/[\u0600-\u06FF]/.test(uploadQuotaText(false)) && /[\u0600-\u06FF]/.test(uploadQuotaText(true)),
        clock: /NEW\.created_at := now\(\);/.test(limits) && /o\.created_at > now\(\) - c_days/.test(limits) && /NEW\.owner_id::uuid/.test(limits),
        kinds: /\nBEGIN\s+IF COALESCE\(current_setting\('storage\.operation', true\), ''\) NOT IN \('', 'storage\.object\.upload'\) THEN\s+RAISE EXCEPTION 'UPLOAD_KIND_REFUSED'/.test(limits) && !CODE.some(([, s]) => /createSignedUploadUrl|uploadToSignedUrl|upload\/resumable|tus-js-client/.test(s)),
        schema: /SET pgrst\.db_schemas TO %L', current_database\(\), 'public, graphql_public'\);/.test(room) && /NOTIFY pgrst, 'reload config';/.test(room) && !CODE.some(([, s]) => /\.schema\(\s*['"`]storage/.test(s)),
        fuse: ['analytics_events', 'store_analytics_events', 'site_sessions'].every((x) => new RegExp(`BEFORE INSERT ON public\\.${x}\\s+FOR EACH ROW EXECUTE FUNCTION taki_internal\\.table_fuse\\('\\d+'\\);`).test(room))
            && /THEN RETURN NULL; END IF;/.test((/FUNCTION taki_internal\.table_fuse\(\)([\s\S]*?)\$fn\$;/.exec(room) || [])[1] || ''),
        map: map.size > 80 && orphan.length === 0,
        keep: /^\s*DELETE FROM public\.admin_rpc_permissions r\s+WHERE r\.required_perm LIKE 'tab\\_%'\s+AND EXISTS \(SELECT 1 FROM v1752_map m WHERE m\.fn = r\.rpc_name AND m\.perm LIKE 'action\\_%'\)\s+RETURNING r\.\*\s+\), kept AS \(\s+INSERT INTO public\.taki_restore_copies \(source, kind, payload\)\s+SELECT 'v17\.52', 'admin_rpc_permissions', to_jsonb\(o\) FROM old_rows o/.test(swap)
            && (perms.match(/(DELETE FROM|UPDATE) public\.admin_rpc_permissions/g) || []).length === 1 && /AND NOT EXISTS \(SELECT 1 FROM public\.admin_rpc_permissions r WHERE r\.rpc_name = m\.fn AND r\.required_perm NOT LIKE 'tab\\_%'\)\s+ON CONFLICT \(rpc_name, required_perm\) DO NOTHING;/.test(perms),
        gates: gates.length === 11 && loose.length === 0,
        extra: whoHas('admin_broadcast_notification') === 'action_manage_campaigns' && whoHas('broadcast_campaign') === 'action_manage_campaigns' && whoHas('admin_search_users') === 'tab_sellers tab_buyers tab_admins'
            && whoHas('admin_store_list') === 'tab_analytics' && whoHas('admin_store_order_stats') === 'tab_analytics' && !/v1752_also/.test(perms),
        known: known.length === 2 && known.every(([, fn, was, now]) => written(fn) === now && was !== now) && /WHERE md5\(p\.prosrc\) NOT IN \(x\.was, x\.now\)\s+LOOP RAISE EXCEPTION/.test(perms),
        unused: whoHas('admin_soft_delete_user') === '' && /REVOKE ALL ON FUNCTION public\.admin_soft_delete_user\(text\) FROM PUBLIC, anon, authenticated;/.test(perms) && /has_function_privilege\('authenticated', to_regprocedure\('public\.admin_soft_delete_user\(text\)'\), 'EXECUTE'\)/.test(perms),
        ids: picks.length === 2 && picks.every((q) => q.includes("u.id ~ '^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$'")),
        sizes: (room.match(/GREATEST\(\(o\.metadata ->> 'size'\)::numeric, 0\)/g) || []).length === 2 && (room.match(/->> 'size'\)::numeric/g) || []).length === 2,
        owner: /EXECUTE format\('GRANT EXECUTE ON FUNCTION taki_internal\.admin_ctx_perms\(text\) TO %I', r\.o\);/.test(perms),
        chat: sent.path === 'B1/x.jpg' && !sent.full && cut.path === null && !cut.full && full.path === null && full.full,
        release: was.length > 2 && now.slice(0, was.length).join('\n') === was.join('\n') && now.slice(was.length).join() === `sql|${path.basename(FILES.room)},sql|${path.basename(FILES.perms)}`,
        why: { map: orphan.join(' '), gates: `${gates.length} · ${loose.join(' ')}`, shares: FACTS.buckets.join(' '), name: quota.map((q) => q.join(' ')).join(' · ') },
    };
};
const NAMES = {
    basics: '① الهجرتان تقفان عند أوّل خطأ · حارسُ المختبر · معاملةٌ واحدة', bytes: '① وهما ما جُرِّب',
    shares: '② كلُّ مستودعٍ يرفع إليه الموقعُ له نصيبٌ للموثَّق ولغيره', wide: '② ومنتجاتُ المتجر الموثَّق بلا حدٍّ يُحسّ', name: '② واسمُ الرفض تعرفه الشاشة، برمزٍ يصل نصُّه', clock: '② والنافذةُ بساعة الخادم وبصاحب الملفّ في أيّ عمودَيه',
    kinds: '③ الرفعُ من طريقٍ واحدٍ لكلّ كاتب، وغيرُه لا يستعمله شيء', schema: '③ ومخطّطُ التخزين خارجَ واجهة القاعدة ولا يقرؤه شيء', fuse: '③ وسجلّاتُ الزوّار الثلاثةُ تقف عند حجمها بلا خطأ',
    map: '④ كلُّ دالّةِ إدارةٍ يناديها الموقعُ لها صلاحيّةٌ مكتوبة', keep: '④ وصفُّ فعلٍ اختير يبقى، وصفوفُ الشاشات الأقدمُ تُحفظ قبل أن يحلّ محلَّها صفُّ الفعل', known: '④ ونصٌّ ثالثٌ على الخادم يوقفها، وبصمةُ الجديد بصمةُ ما تكتبه', unused: '④ ودالّةٌ لا يناديها شيءٌ لا تُنادى من خارج الخادم', ids: '④ وحسابا التجربة ممّن معرّفُه uuid', sizes: '② ولا يُنقص حجمٌ سالبٌ من النصيب', owner: '④ وتُنفَّذ بصلاحيّة مالك من يناديها',
    gates: '④ ولا دالّةَ تكتفي بأن المنادي مدير، والنصُّ قبل التعديل وبعده بصمتُه معروفة', extra: '④ ولا تأخذ شاشةٌ ما ليس لها: الإرسالُ للجميع بصلاحيّته وحدها، والتحليلاتُ بقائمة متاجرَ لا بحثِ حسابات',
    chat: '⑤ وصورةُ المحادثة: امتلاءُ النصيب غيرُ انقطاع الاتصال', release: '⑥ ملفُّ الإصدار: ما في v17.51 ثمّ الهجرتان',
};

(async () => {
    const text = Object.fromEntries(Object.entries(FILES).map(([k, f]) => [k, read(f)]));
    if (process.argv.includes('--hash')) for (const k of Object.keys(REHEARSED)) console.log(k, hashOf(text[k]));
    console.log('\nسعةُ الخادم وصلاحيّاتُ المساعدين');
    const now = await cases(text);
    for (const k of Object.keys(NAMES)) check(NAMES[k], now[k] === true, now.why[k]);

    console.log('\n🔨 كسرات');
    const broken = new Set();
    const breakIt = async (name, key, from, to, mustFail) => {
        if (text[key].split(from).length !== 2) { check(`🔨 ${name}`, false, `المرساةُ ليست فريدة (${text[key].split(from).length - 1})`); return; }
        const got = await cases({ ...text, [key]: text[key].replace(from, () => to) });
        const fell = Object.keys(NAMES).filter((k) => k !== 'bytes' && got[k] !== true).sort().join(' ');
        mustFail.forEach((k) => broken.add(k));
        check(`🔨 ${name}`, fell === [...mustFail].sort().join(' '), `سقط: «${fell}» والمقصود: «${mustFail.join(' ')}»`);
    };
    await breakIt('تُكمل بعد الخطأ', 'room', '\\set ON_ERROR_STOP on\n', '', ['basics']);
    await breakIt('مستودعُ المحادثة بلا نصيب', 'room', "('deals', 'chat', 'complaints', 'verifications')", "('deals', 'complaints', 'verifications')", ['shares']);
    await breakIt('الموثَّقُ يقف عند ستّمئة', 'room', "('deals', true, 60000,", "('deals', true, 600,", ['wide']);
    await breakIt('الرفضُ برمزٍ لا تعرفه الخدمة', 'room', "'STORAGE_QUOTA_EXCEEDED' USING ERRCODE = '42501'", "'STORAGE_QUOTA_EXCEEDED' USING ERRCODE = 'P0012'", ['name']);
    await breakIt('والشاشةُ تنتظر اسماً آخر', 'words', "includes('STORAGE_QUOTA_EXCEEDED')", "includes('STORAGE_FULL')", ['name', 'chat']);
    await breakIt('تاريخُ الملفّ كما كتبه صاحبُه', 'room', '  NEW.created_at := now();\n', '', ['clock']);
    await breakIt('طريقٌ ثانٍ للرفع', 'room', "NOT IN ('', 'storage.object.upload')", "NOT IN ('', 'storage.object.upload', 'storage.tus.upload.create')", ['kinds']);
    await breakIt('والطريقُ يُسأل عنه بعد الصاحب', 'room', "BEGIN\n  -- الرفعُ من طريقٍ واحد", "BEGIN\n  IF NEW.owner IS NULL THEN RETURN NEW; END IF;\n  -- الرفعُ من طريقٍ واحد", ['kinds']);
    await breakIt('والمخطّطُ مفتوح', 'room', "'public, graphql_public');", "'public, graphql_public, storage');", ['schema']);
    await breakIt('سجلٌّ بلا قاطع', 'room', 'BEFORE INSERT ON public.site_sessions ', 'BEFORE INSERT ON public.user_sessions ', ['fuse']);
    await breakIt('دالّةٌ بلا صلاحيّة', 'perms', 'admin_user_cohorts', '', ['map']);
    await breakIt('صفٌّ اختير لفعلٍ يُضاف إليه', 'perms', " AND r.required_perm NOT LIKE 'tab\\_%')\nON CONFLICT", ' AND false)\nON CONFLICT', ['keep']);
    await breakIt('والصفوفُ الأقدمُ تُمحى بلا نسخة', 'perms', "  INSERT INTO public.taki_restore_copies (source, kind, payload)\n  SELECT 'v17.52', 'admin_rpc_permissions', to_jsonb(o) FROM old_rows o\n  RETURNING payload ->> 'rpc_name' AS fn", '  SELECT o.rpc_name AS fn FROM old_rows o', ['keep']);
    await breakIt('ويُمحى صفُّ فعلٍ اختير', 'perms', "   WHERE r.required_perm LIKE 'tab\\_%'\n", '   WHERE true\n', ['keep']);
    await breakIt('والنصُّ الثالثُ يُدهس', 'perms', 'NOT IN (x.was, x.now)', 'NOT IN (x.was, x.now, md5(p.prosrc))', ['known']);
    await breakIt('والبصمةُ لغير ما يُكتب', 'perms', 'dc06a723312f4546783dc2f40c89249c', 'dc06a723312f4546783dc2f40c89249d', ['known']);
    await breakIt('والدالّةُ المتروكةُ باقية', 'perms', '    REVOKE ALL ON FUNCTION public.admin_soft_delete_user(text) FROM PUBLIC, anon, authenticated;\n', '    NULL;\n', ['unused']);
    await breakIt('وحسابُ تجربةٍ بأيّ معرّف', 'perms', " AND u.id ~ '^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$' ORDER BY u.id LIMIT 1;\n  IF v_id", ' ORDER BY u.id LIMIT 1;\n  IF v_id', ['ids']);
    await breakIt('والحجمُ السالبُ يُنقص', 'room', "THEN GREATEST((o.metadata ->> 'size')::numeric, 0) ELSE 0 END), 0)", "THEN (o.metadata ->> 'size')::numeric ELSE 0 END), 0)", ['sizes']);
    await breakIt('والمسابقاتُ تُرسل للجميع', 'perms', "'admin_custom_draw admin_custom_draw_preview", "'admin_broadcast_notification admin_custom_draw admin_custom_draw_preview", ['extra']);
    await breakIt('والتحليلاتُ تبحث في الحسابات', 'perms', 'admin_revenue_forecast admin_store_list', 'admin_revenue_forecast admin_search_users admin_store_list', ['extra']);
    await breakIt('الردُّ باسم المتجر لأيّ مساعد', 'perms', '$b$NOT public.is_super_admin()$b$', '$b$NOT public.is_admin()$b$', ['gates']);
    await breakIt('دالّةٌ نُسيت', 'perms', (/ {4}\('public\.delete_rating\(text\)'[\s\S]*?\]\),\n/.exec(text.perms) || ['؟'])[0], '', ['gates']);
    await breakIt('والمساعدُ يُردّ من كلّ دالّة', 'perms', "    EXECUTE format('GRANT EXECUTE ON FUNCTION taki_internal.admin_ctx_perms(text) TO %I', r.o);\n", '', ['owner']);
    await breakIt('المحادثةُ تقول «تأكّد من اتصالك»', 'chat', 'full: uploadQuotaReached(error)', 'full: false', ['chat']);
    await breakIt('الإصدارُ بلا ما قبله', 'release', 'sql|v17_51b_private_reads.sql\n', '', ['release']);
    check('ولكلّ فحصٍ كسرتُه', Object.keys(NAMES).every((k) => k === 'bytes' || broken.has(k)), Object.keys(NAMES).filter((k) => !broken.has(k)).join(' '));

    console.log(`\n${failed ? '❌' : '✅'} سعةُ الخادم وصلاحيّاتُ المساعدين: ${passed} نجح · ${failed} فشل`);
    process.exitCode = failed ? 1 : 0;
})().catch((e) => { console.error('❌', e); process.exitCode = 1; });
