#!/usr/bin/env node
/**
 * asc-appstore.js — **النشرُ الرسميّ في متجر أبل** (v17.47)
 * ═════════════════════════════════════════════════
 *   node scripts/asc-appstore.js state    ⇐ يقرأ ولا يكتب: ما حالُ الإصدار، وما الذي سيقع عند التقديم؟
 *   node scripts/asc-appstore.js submit   ⇐ يُسند حزمةَ هذه النسخة إلى إصدار المتجر ثمّ يقدّمه للمراجعة.
 *
 * يُشغَّل من `.github/workflows/appstore-release.yml` بيدٍ بشريّة وحدها، وبعد أن تصل الحزمةُ أبل
 * (`build-ios.yml` بخيار الرفع). ورقمُ الحزمة من `package.json` كما يكتبه البناء.
 *
 * القرارُ في `planFor` وحدها، بلا نداء — وما لا نعرف عاقبتَه يقف ولا يُخمَّن:
 *   · `IN_REVIEW` لا يُمسّ · `WAITING_FOR_REVIEW` لا يُسحب إلّا بطلبٍ صريح (`REPLACE_WAITING=yes`).
 *   · طلبٌ مرفوضٌ مفتوح (`UNRESOLVED_ISSUES`): تُسند الحزمةُ ويُضغط الزرّان من الويب — إعادةُ إرساله
 *     بالواجهة البرمجيّة تردّها أبل (`store/APP-STORE-REQUIREMENTS.md` § ٦ب، مقيس).
 *   · ومسودّةُ طلبٍ قائمةٌ يُعاد استعمالُها: طلبٌ فارغٌ جديدٌ لا يُحذف برمجيّاً.
 *
 * 🔐 السجلُّ عامّ: لا يُطبع مفتاحٌ ولا توكن، ولا تُقرأ بياناتُ حساب المراجعة إلّا حقلُ «هل يلزم؟»
 *    (`fields[…]`) — فقراءتُها كاملةً تُعيد كلمةَ السرّ نصّاً.
 */
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

const ROOT = path.join(__dirname, '..');
const API = 'https://api.appstoreconnect.apple.com';
const BUNDLE_ID = 'net.takisa.app';

const LIVE = ['READY_FOR_SALE', 'READY_FOR_DISTRIBUTION', 'REPLACED_WITH_NEW_VERSION',
    'REMOVED_FROM_SALE', 'DEVELOPER_REMOVED_FROM_SALE'];
const EDITABLE = ['PREPARE_FOR_SUBMISSION', 'DEVELOPER_REJECTED', 'REJECTED', 'METADATA_REJECTED', 'INVALID_BINARY'];
const OPEN = ['READY_FOR_REVIEW', 'WAITING_FOR_REVIEW', 'IN_REVIEW', 'UNRESOLVED_ISSUES', 'CANCELING', 'COMPLETING'];

const STOP = {
    IN_REVIEW: 'المراجعُ يعمل على الإصدار الآن — لا يُمسّ حتى يصدر القرار.',
    WAITING_FOR_REVIEW: 'إصدارٌ ينتظر المراجعةَ الآن. لاستبدال حزمته شغّل السير بخيار الاستبدال.',
    BUSY: 'طلبُ مراجعةٍ يُغلَق الآن عند أبل — أعِد بعد دقائق.',
    PENDING_DEVELOPER_RELEASE: 'إصدارٌ موافَقٌ عليه ينتظر زرَّ «Release This Version» في صفحته.',
};

/** ماذا يلزم؟ قرارٌ واحدٌ من حالِ أحدث إصدارٍ والطلبات المفتوحة — بلا نداء. */
function planFor({ version, submissions, replaceWaiting }) {
    const at = (state) => submissions.find((s) => s.state === state);
    const draft = at('READY_FOR_REVIEW');
    if (at('IN_REVIEW')) return { act: 'stop', why: 'IN_REVIEW' };
    if (at('CANCELING') || at('COMPLETING')) return { act: 'stop', why: 'BUSY' };
    if (at('UNRESOLVED_ISSUES')) return { act: 'attach' };
    if (at('WAITING_FOR_REVIEW')) {
        return replaceWaiting ? { act: 'replace', cancel: at('WAITING_FOR_REVIEW').id } : { act: 'stop', why: 'WAITING_FOR_REVIEW' };
    }
    if (!version || LIVE.includes(version.state)) return { act: 'new', draft: draft?.id };
    if (EDITABLE.includes(version.state)) return { act: 'submit', draft: draft?.id };
    return { act: 'stop', why: version.state };
}

function mintToken({ keyPem, keyId, issuer }) {
    const now = Math.floor(Date.now() / 1000);
    const part = (o) => Buffer.from(JSON.stringify(o)).toString('base64url');
    const head = part({ alg: 'ES256', kid: keyId, typ: 'JWT' });
    const body = part({ iss: issuer, iat: now, exp: now + 15 * 60, aud: 'appstoreconnect-v1' });
    // JOSE لا DER: بالصيغة الافتراضيّة تردّ أبل ٤٠١ بلا سبب.
    const sig = crypto.sign('sha256', Buffer.from(`${head}.${body}`), { key: keyPem, dsaEncoding: 'ieee-p1363' });
    return `${head}.${body}.${sig.toString('base64url')}`;
}

const ref = (type, id) => ({ data: { type, id } });

/** يُعيد رمزَ الخروج: ٠ تمّ أو لا شيء يلزم · ١ لم يتمّ. */
async function run({ action, replaceWaiting = false, creds, version: ver, buildNo, whatsNew, copyright,
    fetchFn = fetch, base = API, log = console.log, pollMs = 15000, budgetMs = 20 * 60 * 1000 }) {
    const say = (level, text) => {
        log(text);
        if (level && process.env.GITHUB_ACTIONS === 'true') log(`::${level} title=App Store::${text.replace(/\r?\n/g, ' ')}`);
    };
    /** ردٌّ غيرُ مقبولٍ يوقف كلَّ شيءٍ برمز أبل ونصّها — ولا كتابةَ بعده. */
    const call = async (method, p, data) => {
        const r = await fetchFn(base + p, {
            method,
            headers: { Authorization: `Bearer ${mintToken(creds)}`, 'Content-Type': 'application/json' },
            body: data ? JSON.stringify({ data }) : undefined,
        });
        const text = await r.text();
        let json = null; try { json = text ? JSON.parse(text) : null; } catch { /* ليس JSON */ }
        if (r.status < 200 || r.status > 299) {
            const e = json?.errors?.[0];
            throw new Error(`${method} ${p.split('?')[0]} ⇐ ${r.status} ${e?.code || ''} ${e?.detail || ''}`.trim());
        }
        return json;
    };
    const until = async (read, done) => {
        const end = Date.now() + budgetMs;
        for (;;) {
            const now = await read();
            if (done(now) || Date.now() >= end) return now;
            await new Promise((ok) => setTimeout(ok, pollMs));
        }
    };

    const appId = (await call('GET', `/v1/apps?filter[bundleId]=${BUNDLE_ID}&limit=1`))?.data?.[0]?.id;
    if (!appId) throw new Error(`لا تطبيقَ بالمعرّف ${BUNDLE_ID}`);

    const readVersions = async () => ((await call('GET',
        `/v1/apps/${appId}/appStoreVersions?filter[platform]=IOS&include=build&limit=10`)));
    const readSubmissions = async () => ((await call('GET',
        `/v1/reviewSubmissions?filter[app]=${appId}&filter[platform]=IOS&limit=20`))?.data || [])
        .map((s) => ({ id: s.id, state: s.attributes?.state, at: s.attributes?.submittedDate }));

    const raw = await readVersions();
    const builds = new Map((raw?.included || []).filter((i) => i.type === 'builds').map((b) => [b.id, b.attributes?.version]));
    const versions = (raw?.data || []).map((v) => ({
        id: v.id, name: v.attributes?.versionString, state: v.attributes?.appVersionState || v.attributes?.appStoreState,
        at: v.attributes?.createdDate || '', build: builds.get(v.relationships?.build?.data?.id) || '—',
    })).sort((a, b) => (a.at < b.at ? 1 : -1));
    const submissions = await readSubmissions();
    const version = versions[0];
    const plan = planFor({ version, submissions, replaceWaiting });

    say('', `── حالُ المتجر`);
    for (const v of versions) say('', `الإصدار ${v.name} · ${v.state} · الحزمة ${v.build} · ${v.at.slice(0, 10)}`);
    for (const s of submissions) say('', `طلبُ مراجعة · ${s.state} · ${(s.at || 'لم يُرسل').slice(0, 10)}`);
    if (version) {
        const texts = (await call('GET', `/v1/appStoreVersions/${version.id}/appStoreVersionLocalizations?limit=20`))?.data || [];
        for (const t of texts) {
            const n = (k) => (t.attributes?.[k] || '').length;
            say('', `نصوصُ ${t.attributes?.locale} · وصف ${n('description')} · كلمات ${n('keywords')} · جديد ${n('whatsNew')}`);
        }
    }
    say('notice', `الخطوة: ${plan.act}${plan.why ? ` (${plan.why})` : ''} — أحدثُ إصدار ${version ? `${version.name} ${version.state}` : 'لا إصدار'}`);
    if (action !== 'submit') return 0;
    if (plan.act === 'stop') { say('warning', `لم يُقدَّم شيء: ${STOP[plan.why] || `حالةٌ لا نعرف عاقبتَها (${plan.why})`}`); return 1; }

    // الحزمةُ أوّلاً: لا يُكتب شيءٌ عند أبل قبل أن تكون جاهزة.
    const build = await until(async () => (await call('GET',
        `/v1/builds?filter[app]=${appId}&filter[version]=${buildNo}&sort=-uploadedDate&limit=1`))?.data?.[0],
    (b) => !!b && b.attributes?.processingState !== 'PROCESSING');
    if (build?.attributes?.processingState !== 'VALID') {
        say('error', `الحزمة ${buildNo} ليست جاهزةً عند أبل (${build?.attributes?.processingState || 'لم تظهر'}) — لم يُكتب شيء.`);
        return 1;
    }

    let id = version?.id;
    if (plan.act === 'replace') {
        await call('PATCH', `/v1/reviewSubmissions/${plan.cancel}`,
            { type: 'reviewSubmissions', id: plan.cancel, attributes: { canceled: true } });
        const left = await until(readSubmissions, (all) => !all.some((s) => s.id === plan.cancel && OPEN.includes(s.state)));
        if (left.some((s) => s.id === plan.cancel && OPEN.includes(s.state))) {
            say('error', 'سُحب الطلبُ السابق ولم تُغلقه أبل بعد — أعِد التشغيل بعد دقائق.'); return 1;
        }
    }
    if (plan.act === 'new') {
        id = (await call('POST', '/v1/appStoreVersions', {
            type: 'appStoreVersions',
            attributes: { platform: 'IOS', versionString: ver, releaseType: 'AFTER_APPROVAL', copyright },
            relationships: { app: ref('apps', appId) },
        }))?.data?.id;
        // «ما الجديد» يلزم كلَّ لغةٍ في إصدارٍ بعد الأوّل، ولا يُقبل في الأوّل.
        const texts = version ? (await call('GET', `/v1/appStoreVersions/${id}/appStoreVersionLocalizations?limit=20`))?.data || [] : [];
        for (const t of texts) {
            const text = /^ar/.test(t.attributes?.locale || '') ? whatsNew.ar : whatsNew.en;
            await call('PATCH', `/v1/appStoreVersionLocalizations/${t.id}`,
                { type: 'appStoreVersionLocalizations', id: t.id, attributes: { whatsNew: text } });
        }
    }
    await call('PATCH', `/v1/appStoreVersions/${id}/relationships/build`, { type: 'builds', id: build.id });
    say('', `أُسندت الحزمة ${buildNo} إلى الإصدار ${plan.act === 'new' ? ver : version.name}.`);

    if (plan.act === 'attach') {
        say('warning', 'بقي زرّان من صفحة الإصدار في App Store Connect: «Update Review» ثمّ «Resubmit to App Review».');
        return 0;
    }

    const review = (await call('GET', `/v1/appStoreVersions/${id}/appStoreReviewDetail?fields[appStoreReviewDetails]=demoAccountRequired`))?.data;
    if (review?.attributes?.demoAccountRequired !== true) {
        say('error', 'بياناتُ حساب المراجعة غيرُ موجودةٍ في هذا الإصدار — تُكتب من صفحته ثمّ يُعاد التشغيل. لم يُقدَّم.');
        return 1;
    }

    const sub = plan.draft || (await call('POST', '/v1/reviewSubmissions', {
        type: 'reviewSubmissions', attributes: { platform: 'IOS' }, relationships: { app: ref('apps', appId) },
    }))?.data?.id;
    const inside = plan.draft
        ? ((await call('GET', `/v1/reviewSubmissions/${sub}/items?include=appStoreVersion&limit=50`))?.data || [])
            .some((i) => i.relationships?.appStoreVersion?.data?.id === id) : false;
    if (!inside) {
        await call('POST', '/v1/reviewSubmissionItems', {
            type: 'reviewSubmissionItems',
            relationships: { reviewSubmission: ref('reviewSubmissions', sub), appStoreVersion: ref('appStoreVersions', id) },
        });
    }
    await call('PATCH', `/v1/reviewSubmissions/${sub}`, { type: 'reviewSubmissions', id: sub, attributes: { submitted: true } });

    // «أُرسل» تُقال بقراءةٍ بعد الكتابة، لا بقبول الكتابة.
    const sent = (await until(readSubmissions, (all) => ['WAITING_FOR_REVIEW', 'IN_REVIEW'].includes(all.find((s) => s.id === sub)?.state)))
        .find((s) => s.id === sub)?.state;
    if (!['WAITING_FOR_REVIEW', 'IN_REVIEW'].includes(sent)) { say('error', `قُبل الإرسالُ ولم تتغيّر حالتُه (${sent}).`); return 1; }
    say('notice', `✅ قُدّم الإصدار ${plan.act === 'new' ? ver : version.name} بالحزمة ${buildNo} — ${sent}`);
    return 0;
}

module.exports = { run, planFor, mintToken };

if (require.main === module) {
    const pkg = JSON.parse(fs.readFileSync(path.join(ROOT, 'package.json'), 'utf8')).version.split('.').slice(0, 3);
    const news = JSON.parse(fs.readFileSync(path.join(ROOT, 'store', 'whats-new.json'), 'utf8'));
    const key = (process.env.ASC_KEY || '').trim();
    const creds = {
        keyPem: key ? Buffer.from(key, 'base64').toString('utf8') : '',
        keyId: (process.env.ASC_KEY_ID || '').trim(), issuer: (process.env.ASC_ISSUER || '').trim(),
    };
    if (!creds.keyPem || !creds.keyId || !creds.issuer) {
        console.log('::error title=App Store::لا مفتاحَ App Store Connect في البيئة.');
        process.exit(1);
    }
    run({
        action: process.argv[2] === 'submit' ? 'submit' : 'state',
        replaceWaiting: process.env.REPLACE_WAITING === 'yes',
        creds, whatsNew: news,
        version: `${Number(pkg[0])}.${Number(pkg[1])}`,
        buildNo: pkg.map((n) => String(parseInt(n, 10)).padStart(2, '0')).join(''),
        copyright: `${new Date().getUTCFullYear()} TAKI`,
    }).then((code) => { process.exitCode = code; }, (e) => {
        console.log(`::error title=App Store::${String(e?.message || e).replace(/\r?\n/g, ' ').slice(0, 400)}`);
        process.exitCode = 1;
    });
}
