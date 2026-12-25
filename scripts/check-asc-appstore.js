#!/usr/bin/env node
/**
 * check-asc-appstore.js — **النشرُ الرسميّ في متجر أبل يُجرَّب على خادمٍ يرفض ما ترفضه أبل** (v17.47)
 *
 * الخادمُ الوهميّ يتحقّق من التوقيع فعلاً، ولا يُسند حزمةً إلى إصدارٍ لا يُعدَّل، ويرفض عنصراً مربوطاً
 * بطلبٍ آخر، ويرفض تقديمَ إصدارٍ بلا «ما الجديد» أو بلا حزمة — وتلك ردودُ أبل المقيسة في
 * `store/APP-STORE-REQUIREMENTS.md`. ولكلّ حكمٍ كسرةٌ تُسقطه.
 */
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const Module = require('module');

process.exitCode = 1;
const FILE = path.join(__dirname, 'asc-appstore.js');
const SRC = fs.readFileSync(FILE, 'utf8');
const load = (src) => {
    const m = new Module(FILE, module); m.filename = FILE; m.paths = module.paths; m._compile(src, FILE); return m.exports;
};

const keys = crypto.generateKeyPairSync('ec', { namedCurve: 'P-256' });
const creds = { keyPem: keys.privateKey.export({ type: 'pkcs8', format: 'pem' }), keyId: 'KID', issuer: 'ISS' };
const SECRET = 'كلمة-سرّ-المراجعة';

/** متجرُ أبل بحالٍ معطاة. `writes` كلُّ كتابةٍ وصلت، بالترتيب. */
function apple({ versions = [], submissions = [], build = 'VALID', review = true, slowBuild = 0, stuck = false }) {
    const db = {
        versions: versions.map((v, i) => ({ id: `v${i}`, name: v[0], state: v[1], build: v[2] || null, at: `2026-12-0${9 - i}`, news: {} })),
        subs: submissions.map((s, i) => ({ id: `s${i}`, state: s[0], items: s[1] || [], at: s[0] === 'READY_FOR_REVIEW' ? null : '2026-12-08' })),
    };
    const writes = [], asked = [];
    let polls = 0;
    const editable = (v) => ['PREPARE_FOR_SUBMISSION', 'DEVELOPER_REJECTED', 'REJECTED', 'METADATA_REJECTED', 'INVALID_BINARY'].includes(v.state);
    const reply = (status, body) => ({ status, text: async () => (body === undefined ? '' : JSON.stringify(body)) });
    const deny = (status, code, detail) => reply(status, { errors: [{ code, detail }] });
    const fetchFn = async (url, { method, headers, body }) => {
        const [h, b, sig] = headers.Authorization.replace('Bearer ', '').split('.');
        const claims = JSON.parse(Buffer.from(b, 'base64url'));
        const signed = crypto.verify('sha256', Buffer.from(`${h}.${b}`), { key: keys.publicKey, dsaEncoding: 'ieee-p1363' }, Buffer.from(sig, 'base64url'));
        if (!signed || claims.aud !== 'appstoreconnect-v1' || claims.exp - claims.iat > 1200) return deny(401, 'NOT_AUTHORIZED', 'token');
        const p = decodeURIComponent(url.replace('http://apple', ''));
        const data = body ? JSON.parse(body).data : null;
        if (method === 'GET') asked.push(p); else writes.push(`${method} ${p}`);
        const vOf = (id) => db.versions.find((v) => v.id === id);
        let m;
        if (p.startsWith('/v1/apps?')) return reply(200, { data: [{ id: 'app' }] });
        if (method === 'GET' && p.startsWith('/v1/apps/app/appStoreVersions?')) {
            return reply(200, {
                data: db.versions.map((v) => ({ id: v.id, attributes: { versionString: v.name, appVersionState: v.state, createdDate: v.at }, relationships: { build: { data: v.build ? { id: `b${v.build}` } : null } } })),
                included: db.versions.filter((v) => v.build).map((v) => ({ type: 'builds', id: `b${v.build}`, attributes: { version: v.build } })),
            });
        }
        if (method === 'GET' && p.startsWith('/v1/reviewSubmissions?')) {
            return reply(200, { data: db.subs.map((s) => ({ id: s.id, attributes: { state: s.state, submittedDate: s.at } })) });
        }
        if (method === 'GET' && (m = p.match(/^\/v1\/reviewSubmissions\/(\w+)\/items/))) {
            return reply(200, { data: db.subs.find((s) => s.id === m[1]).items.map((v) => ({ relationships: { appStoreVersion: { data: { id: v } } } })) });
        }
        if (method === 'GET' && p.startsWith('/v1/builds?')) {
            polls += 1;
            if (build === null) return reply(200, { data: [] });
            return reply(200, { data: [{ id: 'b174700', attributes: { version: '174700', processingState: polls <= slowBuild ? 'PROCESSING' : build } }] });
        }
        if ((m = p.match(/^\/v1\/appStoreVersions\/(\w+)\/appStoreVersionLocalizations/))) {
            return reply(200, { data: ['ar-SA', 'en-US'].map((l) => ({ id: `${m[1]}.${l}`, attributes: { locale: l, description: 'وصف', keywords: 'كلمة', whatsNew: vOf(m[1]).news[l] } })) });
        }
        if ((m = p.match(/^\/v1\/appStoreVersions\/(\w+)\/appStoreReviewDetail(.*)$/))) {
            if (!review) return reply(200, { data: null });
            const only = /fields\[appStoreReviewDetails\]=demoAccountRequired$/.test(m[2]);
            return reply(200, { data: { attributes: only ? { demoAccountRequired: true } : { demoAccountRequired: true, demoAccountPassword: SECRET } } });
        }
        if (method === 'PATCH' && (m = p.match(/^\/v1\/appStoreVersionLocalizations\/(\w+)\.(.+)$/))) {
            vOf(m[1]).news[m[2]] = data.attributes.whatsNew; return reply(200, { data: {} });
        }
        if (method === 'POST' && p === '/v1/appStoreVersions') {
            if (db.versions.some(editable)) return deny(409, 'ENTITY_ERROR', 'You cannot create a new version of the App in the current state.');
            const v = { id: 'vnew', name: data.attributes.versionString, state: 'PREPARE_FOR_SUBMISSION', build: null, at: '2026-12-25', news: {}, later: db.versions.length > 0 };
            db.versions.push(v); return reply(201, { data: { id: v.id } });
        }
        if (method === 'PATCH' && (m = p.match(/^\/v1\/appStoreVersions\/(\w+)\/relationships\/build$/))) {
            const v = vOf(m[1]); if (!editable(v)) return deny(409, 'STATE_ERROR', `build cannot be changed in ${v.state}`);
            v.build = '174700'; return reply(204);
        }
        if (method === 'POST' && p === '/v1/reviewSubmissions') { db.subs.push({ id: 'snew', state: 'READY_FOR_REVIEW', items: [], at: null }); return reply(201, { data: { id: 'snew' } }); }
        if (method === 'POST' && p === '/v1/reviewSubmissionItems') {
            const v = data.relationships.appStoreVersion.data.id;
            if (db.subs.some((s) => s.items.includes(v) && s.state !== 'COMPLETE')) return deny(409, 'STATE_ERROR.ITEM_PART_OF_ANOTHER_SUBMISSION', 'item');
            db.subs.find((s) => s.id === data.relationships.reviewSubmission.data.id).items.push(v); return reply(201, { data: {} });
        }
        if (method === 'PATCH' && (m = p.match(/^\/v1\/reviewSubmissions\/(\w+)$/))) {
            const s = db.subs.find((x) => x.id === m[1]);
            if (data.attributes.canceled) { s.state = 'COMPLETE'; s.items.forEach((v) => { vOf(v).state = 'DEVELOPER_REJECTED'; }); return reply(200, { data: {} }); }
            const v = vOf(s.items[0]);
            if (!v || !v.build) return deny(409, 'STATE_ERROR', 'Version is not ready to be submitted yet');
            if (v.later && (!v.news['ar-SA'] || !v.news['en-US'])) return deny(409, 'STATE_ERROR', 'whatsNew is required');
            if (!stuck) { s.state = 'WAITING_FOR_REVIEW'; v.state = 'WAITING_FOR_REVIEW'; }
            return reply(200, { data: {} });
        }
        return deny(404, 'NOT_FOUND', `${method} ${p}`);
    };
    return { fetchFn, writes, asked, db };
}

async function go(mod, world, opts = {}) {
    const a = apple(world), out = [];
    let code;
    try {
        code = await mod.run({ action: 'submit', creds, version: '17.47', buildNo: '174700', whatsNew: { ar: 'جديد', en: 'new' }, copyright: '2026 TAKI',
            base: 'http://apple', log: (t) => out.push(t), pollMs: 1, budgetMs: 40, ...opts, fetchFn: a.fetchFn });
    } catch (e) { code = 1; out.push(`!${e.message}`); }
    return { ...a, code, out: out.join('\n') };
}

const REJECTED = { versions: [['1.0', 'REJECTED', '167000']], submissions: [['UNRESOLVED_ISSUES', ['v0']]] };
const WAITING = { versions: [['1.0', 'WAITING_FOR_REVIEW', '167000']], submissions: [['WAITING_FOR_REVIEW', ['v0']]] };
const LIVE = { versions: [['1.0', 'READY_FOR_DISTRIBUTION', '167000']], submissions: [['COMPLETE', ['v0']]] };

const CASES = {
    'القراءةُ لا تكتب شيئاً': async (m) => { const r = await go(m, LIVE, { action: 'state' }); return r.code === 0 && !r.writes.length && /الخطوة: new/.test(r.out) && /1\.0 · READY_FOR_DISTRIBUTION · الحزمة 167000/.test(r.out); },
    'منشورٌ: إصدارٌ جديدٌ بنصّه وحزمته ثمّ يُقدَّم': async (m) => { const r = await go(m, LIVE); const v = r.db.versions.find((x) => x.name === '17.47'); return r.code === 0 && v?.state === 'WAITING_FOR_REVIEW' && v.build === '174700' && v.news['ar-SA'] === 'جديد' && v.news['en-US'] === 'new'; },
    'أوّلُ إصدارٍ بلا «ما الجديد»': async (m) => { const r = await go(m, {}); return r.code === 0 && !r.writes.some((w) => /Localizations/.test(w)); },
    'قابلٌ للتعديل: لا إصدارَ جديد': async (m) => { const r = await go(m, { versions: [['1.0', 'DEVELOPER_REJECTED', '167000']] }); return r.code === 0 && r.db.versions.length === 1 && r.db.versions[0].build === '174700' && r.db.versions[0].state === 'WAITING_FOR_REVIEW'; },
    'مرفوضٌ مفتوح: تُسند الحزمةُ ويُسمّى الزرّان': async (m) => { const r = await go(m, REJECTED); return r.code === 0 && r.writes.length === 1 && r.db.versions[0].build === '174700' && /Update Review.*Resubmit to App Review/.test(r.out); },
    'ينتظر المراجعة: لا يُسحب بلا طلب': async (m) => { const r = await go(m, WAITING); return r.code === 1 && !r.writes.length && /بخيار الاستبدال/.test(r.out); },
    'ينتظر وبطلبٍ صريح: يُسحب ثمّ يُقدَّم الجديد': async (m) => { const r = await go(m, WAITING, { replaceWaiting: true }); return r.code === 0 && r.db.versions[0].build === '174700' && r.db.subs[0].state === 'COMPLETE' && r.db.versions[0].state === 'WAITING_FOR_REVIEW'; },
    'قيد المراجعة: لا يُمسّ ولو طُلب الاستبدال': async (m) => { const r = await go(m, { versions: [['1.0', 'IN_REVIEW', '167000']], submissions: [['IN_REVIEW', ['v0']]] }, { replaceWaiting: true }); return r.code === 1 && !r.writes.length; },
    'حالةٌ لا نعرفها تقف': async (m) => { const r = await go(m, { versions: [['1.0', 'PENDING_APPLE_RELEASE', '167000']] }); return r.code === 1 && !r.writes.length; },
    'حزمةٌ لم تصل: لا كتابة': async (m) => { const r = await go(m, LIVE, {}); const n = await go(m, { ...LIVE, build: null }); const f = await go(m, { ...LIVE, build: 'FAILED' }); return r.code === 0 && n.code === 1 && !n.writes.length && f.code === 1 && !f.writes.length; },
    'حزمةٌ تُعالَج تُنتظر': async (m) => { const r = await go(m, { ...LIVE, slowBuild: 3 }, { budgetMs: 2000 }); return r.code === 0; },
    'مسودّةٌ قائمةٌ يُعاد استعمالُها': async (m) => { const r = await go(m, { versions: [['1.0', 'PREPARE_FOR_SUBMISSION', null]], submissions: [['READY_FOR_REVIEW', []]] }); const h = await go(m, { versions: [['1.0', 'PREPARE_FOR_SUBMISSION', null]], submissions: [['READY_FOR_REVIEW', ['v0']]] }); return r.code === 0 && h.code === 0 && ![...r.writes, ...h.writes].includes('POST /v1/reviewSubmissions') && r.writes.includes('POST /v1/reviewSubmissionItems') && !h.writes.includes('POST /v1/reviewSubmissionItems'); },
    'بلا بيانات حساب المراجعة لا يُقدَّم': async (m) => { const r = await go(m, { ...LIVE, review: false }); return r.code === 1 && !r.writes.some((w) => /reviewSubmission/.test(w)); },
    'رفضُ أبل يوقف بنصّه': async (m) => { const r = await go(m, { versions: [['1.0', 'REJECTED', '167000']], submissions: [['COMPLETE', []], ['COMPLETING', ['v0']]] }); const s = await go(m, { ...LIVE, stuck: true }); return r.code === 1 && !r.writes.length && s.code === 1 && /لم تتغيّر حالتُه/.test(s.out); },
    'لا سرَّ في السجلّ': async (m) => { const all = [await go(m, LIVE), await go(m, REJECTED), await go(m, WAITING)]; return all.every((r) => !r.out.includes(SECRET) && !/BEGIN|Bearer|eyJ/.test(r.out)) && all[0].asked.filter((a) => /appStoreReviewDetail/.test(a)).every((a) => /fields\[/.test(a)); },
};

/** كلُّ كسرةٍ: المرساةُ · بديلُها · الفحصُ الذي يجب أن يسقط. */
const BREAKS = [
    ["if (action !== 'submit') return 0;", '', 'القراءةُ لا تكتب شيئاً'],
    ['const texts = version ? (await', 'const texts = !version ? (await', 'أوّلُ إصدارٍ بلا «ما الجديد»'],
    ['whatsNew.ar : whatsNew.en', 'whatsNew.en : whatsNew.ar', 'منشورٌ: إصدارٌ جديدٌ بنصّه وحزمته ثمّ يُقدَّم'],
    ["if (EDITABLE.includes(version.state)) return { act: 'submit'", "if (EDITABLE.includes(version.state)) return { act: 'new'", 'قابلٌ للتعديل: لا إصدارَ جديد'],
    ["if (at('UNRESOLVED_ISSUES')) return { act: 'attach' };", '', 'مرفوضٌ مفتوح: تُسند الحزمةُ ويُسمّى الزرّان'],
    ['return replaceWaiting ? {', 'return !replaceWaiting ? {', 'ينتظر المراجعة: لا يُسحب بلا طلب'],
    ['attributes: { canceled: true }', 'attributes: { submitted: true }', 'ينتظر وبطلبٍ صريح: يُسحب ثمّ يُقدَّم الجديد'],
    ["if (at('IN_REVIEW')) return { act: 'stop', why: 'IN_REVIEW' };", '', 'قيد المراجعة: لا يُمسّ ولو طُلب الاستبدال', "return { act: 'stop', why: version.state };", "return { act: 'submit' };"],
    ["return { act: 'stop', why: version.state };", "return { act: 'submit' };", 'حالةٌ لا نعرفها تقف'],
    ["if (build?.attributes?.processingState !== 'VALID') {", 'if (!build) {', 'حزمةٌ لم تصل: لا كتابة'],
    ["(b) => !!b && b.attributes?.processingState !== 'PROCESSING');", '(b) => !!b);', 'حزمةٌ تُعالَج تُنتظر'],
    ['const sub = plan.draft || (await', 'const sub = (await', 'مسودّةٌ قائمةٌ يُعاد استعمالُها'],
    ['if (!inside) {', 'if (true) {', 'مسودّةٌ قائمةٌ يُعاد استعمالُها'],
    ['if (review?.attributes?.demoAccountRequired !== true) {', 'if (false) {', 'بلا بيانات حساب المراجعة لا يُقدَّم'],
    ["if (at('CANCELING') || at('COMPLETING')) return { act: 'stop', why: 'BUSY' };", '', 'رفضُ أبل يوقف بنصّه'],
    ["if (!['WAITING_FOR_REVIEW', 'IN_REVIEW'].includes(sent)) {", 'if (!sent) {', 'رفضُ أبل يوقف بنصّه'],
    ['?fields[appStoreReviewDetails]=demoAccountRequired', '', 'لا سرَّ في السجلّ'],
    ["dsaEncoding: 'ieee-p1363'", "dsaEncoding: 'der'", 'القراءةُ لا تكتب شيئاً'],
];

(async () => {
    const real = load(SRC);
    const bad = [];
    for (const [name, f] of Object.entries(CASES)) if (!(await f(real))) bad.push(name);
    let broken = 0;
    for (const [a, b, name, a2, b2] of BREAKS) {
        if (SRC.split(a).length !== 2) { bad.push(`كسرة: المرساةُ ليست فريدة — ${a.slice(0, 50)}`); continue; }
        let src = SRC.replace(a, () => b); if (a2) src = src.replace(a2, () => b2);
        if (await CASES[name](load(src))) bad.push(`كسرةٌ لم تُسقط «${name}» — ${a.slice(0, 50)}`); else broken += 1;
    }
    const yml = fs.readFileSync(path.join(__dirname, '..', '.github', 'workflows', 'appstore-release.yml'), 'utf8').replace(/^\s*#.*$/gm, '');
    if (!/^on:\s*\n\s+workflow_dispatch:/m.test(yml) || /^\s+(push|schedule|pull_request|workflow_run):/m.test(yml)) bad.push('السيرُ يُشغَّل بيدٍ بشريّة وحدها');
    if (!/default: state/.test(yml)) bad.push('افتراضُ السير القراءة');
    const news = JSON.parse(fs.readFileSync(path.join(__dirname, '..', 'store', 'whats-new.json'), 'utf8'));
    if (!news.ar || !news.en || news.ar.length > 4000 || news.en.length > 4000 || /[\u0600-\u06FF]/.test(news.en)) bad.push('نصُّ «ما الجديد» باللغتين وضمن سقفه');
    if (bad.length) { console.log(`❌ متجرُ أبل:\n${bad.map((b) => `   ✗ ${b}`).join('\n')}`); return; }
    console.log(`✅ متجرُ أبل: ${Object.keys(CASES).length} حالة · ${broken} كسرة`);
    process.exitCode = 0;
})();
