#!/usr/bin/env node
/**
 * asc-distribute-build.js — **النسخةُ تصل المختبِرين وحدها** (v17.12)
 * ═══════════════════════════════════════════════════════════════════════════
 * 🔴 بلاغُ ناصر: «لم يجئني إيميلُ اختبارِ تعديلك الأخير». وقِيس أن الرفعَ إلى
 *    App Store Connect **يقع تلقائياً** في سير البناء ونجح — لكنّ أبل **لا
 *    تُرسل الإيميل ولا تُظهر النسخةَ في الجوّال** حتى تُضاف إلى **مجموعة
 *    اختبار**، وتلك كانت خطوةً يدويّةً عند ناصر في كلّ مرّة.
 *
 * ⇒ هذا السكربت يُسند النسخةَ المرفوعة توّاً إلى **المجموعة الداخليّة**
 *   (TestFlight)، فيصل الإشعارُ وتظهر النسخةُ بلا ضغطةٍ منه.
 *
 * ── حدودٌ مقصودةٌ لا تُتجاوَز ───────────────────────────────────────────────
 * 🔴 **اختبارٌ فقط** (أمرُ ناصر: «في حالة الاختبار فقط حالياً»): لا يَمسّ هذا
 *    الملفُّ نشرَ المتجر إطلاقاً — لا `appStoreVersions` ولا
 *    `reviewSubmissions` ولا `betaAppReviewSubmissions`. الوحيدُ الذي يكتب
 *    هو `POST /v1/betaGroups/{id}/relationships/builds`.
 * 🔴 **ولا يُفشل البناءَ أبداً**: يخرج بصفرٍ في كلّ الأحوال. رفعةٌ نجحت لا
 *    تُهدم لأجل راحةٍ لم تتمّ — تُطبع الحالةُ ويمضي.
 * 🪤 **ولا يُطبع سرٌّ**: لا المفتاحُ ولا التوكن ولا جزءٌ منهما. الطولُ فقط إن لزم.
 *
 * ── العقدُ، مقروءاً من وثيقة أبل (لا من الذاكرة) ───────────────────────────
 *   ترويسةُ JWT: `alg: ES256` · `kid` · `typ: JWT`
 *   حمولتُه: `iss` · `iat` · `exp` (**٢٠ دقيقةً سقفاً**) · `aud:
 *   appstoreconnect-v1` · و`scope` **اختياريّ**.
 *   والتوقيعُ ES256 بصيغة JOSE (`r‖s` خام) — ولذلك `dsaEncoding: 'ieee-p1363'`
 *   في Node؛ وبصيغة DER الافتراضيّة يردّ أبل 401.
 *   المسارات: `GET /v1/apps?filter[bundleId]=` ·
 *   `GET /v1/apps/{id}/betaGroups` (سمةُ `isInternalGroup`) ·
 *   `GET /v1/builds?filter[app]=&filter[version]=` (و`version` هو **رقمُ
 *   الحزمة** لا الإصدارُ التسويقيّ) · ثمّ `POST …/relationships/builds`.
 */
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

const ROOT = path.join(__dirname, '..');
const API = 'https://api.appstoreconnect.apple.com';
const BUNDLE_ID = process.env.ASC_BUNDLE_ID || 'net.takisa.app';
const WANT_GROUP = (process.env.ASC_BETA_GROUP || '').trim();
const POLL_MS = Number(process.env.ASC_POLL_MS || 30000);
const BUDGET_MS = Number(process.env.ASC_BUDGET_MS || 20 * 60 * 1000);

/**
 * خروجٌ ناعمٌ دائماً — البناءُ لا يُهدم لأجل خطوةِ راحة.
 * 🪤 **ويُكتب تنويهُ GitHub أيضاً**: سجلُّ الخطوة يحتاج توكنَ إدارةٍ لقراءته،
 *    بينما التنويهاتُ تُقرأ بلا توكن (درس v15.6x). وبلا ذلك تقول الوظيفةُ
 *    «نجحت» ولا نعرف أ أُسندت النسخةُ أم تُخطّيت — و«نجح» هنا لا يعني شيئاً
 *    لأن السكربتَ يخرج بصفرٍ في كلّ الأحوال.
 */
const soft = (icon, msg) => {
    const line = `${icon} توزيعُ الاختبار: ${msg}`;
    console.log(line);
    if (process.env.GITHUB_ACTIONS === 'true') {
        const lvl = icon === '✅' ? 'notice' : 'warning';
        console.log(`::${lvl} title=TestFlight::${line.replace(/\r?\n/g, ' ')}`);
    }
    process.exit(0);
};

// ── رقمُ الحزمة من نفس مصدر `ios-project-patch.js` فلا ينحرف الرقمان ───────
const pkgVer = JSON.parse(fs.readFileSync(path.join(ROOT, 'package.json'), 'utf8')).version;
const BUILD_NO = pkgVer.split('.').slice(0, 3).map((n) => String(parseInt(n, 10)).padStart(2, '0')).join('');

function readKey() {
    const b64 = process.env.ASC_KEY;
    if (b64 && b64.trim()) return Buffer.from(b64, 'base64').toString('utf8');
    const p = process.env.ASC_KEY_PATH;
    if (p && fs.existsSync(p)) return fs.readFileSync(p, 'utf8');
    return '';
}

function mintToken(keyPem, keyId, issuer) {
    const now = Math.floor(Date.now() / 1000);
    const b64u = (o) => Buffer.from(JSON.stringify(o)).toString('base64url');
    const head = b64u({ alg: 'ES256', kid: keyId, typ: 'JWT' });
    // 🪤 سقفُ أبل ٢٠ دقيقة؛ ١٥ تترك هامشاً لانحراف ساعةِ المنصّة.
    const body = b64u({ iss: issuer, iat: now, exp: now + 15 * 60, aud: 'appstoreconnect-v1' });
    const sig = crypto.sign('sha256', Buffer.from(`${head}.${body}`),
        { key: keyPem, dsaEncoding: 'ieee-p1363' }).toString('base64url');
    return `${head}.${body}.${sig}`;
}

async function main() {
    const keyId = (process.env.ASC_KEY_ID || '').trim();
    const issuer = (process.env.ASC_ISSUER || '').trim();
    const keyPem = readKey();
    if (!keyId || !issuer || !keyPem) {
        soft('ℹ️', 'لا اعتمادَ App Store Connect في البيئة — تُخطّى (الرفعُ نفسُه تمّ).');
    }

    let token;
    try { token = mintToken(keyPem, keyId, issuer); }
    catch (e) { soft('⚠️', `تعذّر توليدُ التوكن (${e.code || e.name || 'خطأ'}) — تُخطّى.`); }

    const base = process.env.ASC_API_BASE || API;
    const call = async (method, p, body) => {
        const r = await fetch(base + p, {
            method,
            headers: { Authorization: 'Bearer ' + token, 'Content-Type': 'application/json' },
            body: body ? JSON.stringify(body) : undefined,
        });
        const text = await r.text();
        let json = null; try { json = text ? JSON.parse(text) : null; } catch { /* ليس JSON */ }
        return { status: r.status, json, text };
    };

    // ① التطبيق
    const app = await call('GET', `/v1/apps?filter[bundleId]=${encodeURIComponent(BUNDLE_ID)}&limit=1`);
    if (app.status !== 200) soft('⚠️', `تعذّر قراءةُ التطبيق (${app.status}) — تُخطّى.`);
    const appId = app.json?.data?.[0]?.id;
    if (!appId) soft('⚠️', `لا تطبيقَ بالمعرّف ${BUNDLE_ID} — تُخطّى.`);

    // ② المجموعةُ الداخليّة
    const groups = await call('GET', `/v1/apps/${appId}/betaGroups?limit=200`);
    if (groups.status !== 200) soft('⚠️', `تعذّر قراءةُ مجموعات الاختبار (${groups.status}) — تُخطّى.`);
    const all = groups.json?.data || [];
    const internal = all.filter((g) => g.attributes?.isInternalGroup === true);
    const pick = WANT_GROUP
        ? internal.find((g) => (g.attributes?.name || '').trim() === WANT_GROUP)
        : internal[0];
    if (!pick) {
        console.log(`ℹ️ المجموعاتُ الموجودة: ${all.map((g) => `${g.attributes?.name}${g.attributes?.isInternalGroup ? ' (داخليّة)' : ''}`).join(' · ') || 'لا شيء'}`);
        soft('ℹ️', 'لا مجموعةَ اختبارٍ داخليّة. أنشئها مرّةً من App Store Connect ← TestFlight ← Internal Testing ← ＋، ثمّ تُسند كلُّ نسخةٍ وحدها.');
    }

    // ③ انتظارُ معالجة أبل
    const until = Date.now() + BUDGET_MS;
    let build = null, state = '—';
    while (Date.now() < until) {
        const r = await call('GET',
            `/v1/builds?filter[app]=${appId}&filter[version]=${encodeURIComponent(BUILD_NO)}&limit=1&sort=-uploadedDate`);
        if (r.status === 200 && r.json?.data?.[0]) {
            build = r.json.data[0];
            state = build.attributes?.processingState || '—';
            // 🪤 ولا يُشترط اسمُ حالةٍ بعينها: يُنتظر «قيد المعالجة» وحدها،
            //    فأيُّ قيمةٍ جديدةٍ من أبل لا تُجمّد الانتظارَ إلى الأبد.
            if (state !== 'PROCESSING') break;
        }
        await new Promise((res) => setTimeout(res, POLL_MS));
    }
    if (!build) soft('⚠️', `لم تظهر الحزمةُ ${BUILD_NO} عند أبل خلال المهلة — أضفها يدوياً هذه المرّة.`);
    if (state !== 'VALID') {
        soft('⚠️', `حالةُ الحزمة ${BUILD_NO} عند أبل: ${state} — لا تُسند. راجع بريدَ أبل.`);
    }

    // ④ الإسناد — **وللمجموعةِ الخارجيّة وحدها**
    // 🔴 المجموعةُ الداخليّةُ لا تُسنَد إليها حزمةٌ أصلاً، وأبل تردّ ٤٢٢:
    //    «Cannot add internal group to a build». ومختبِروها يستلمون **كلَّ**
    //    حزمةٍ تلقائياً بمجرّد انتهاء المعالجة.
    // 🪤 وهذا مُثبَتٌ في مشروعنا لا منقولٌ عن وثيقة: ناصر استلم ١٧٫٠٦ على
    //    TestFlight **قبل أن توجد هذه الخطوة إطلاقاً**. فكان النداءُ زائداً
    //    منذ كُتب، وأوّلُ تشغيلٍ حقيقيٍّ هو ما كشفه (v17.18).
    if (pick.attributes?.isInternalGroup === true) {
        soft('✅', `الحزمة ${BUILD_NO} (${pkgVer}) جاهزةٌ ومعالَجة — ومختبِرو «${pick.attributes?.name}» الداخليّون يستلمونها تلقائياً بلا إسناد.`);
    }

    const res = await call('POST', `/v1/betaGroups/${pick.id}/relationships/builds`,
        { data: [{ type: 'builds', id: build.id }] });
    if (res.status === 204 || res.status === 200 || res.status === 201) {
        soft('✅', `الحزمة ${BUILD_NO} (${pkgVer}) أُسندت إلى «${pick.attributes?.name}» — يصل الإشعارُ للمختبِرين.`);
    }
    const detail = res.json?.errors?.[0]?.detail || res.text?.slice(0, 200) || '';
    soft('⚠️', `تعذّر الإسناد (${res.status}) ${detail} — أضفها يدوياً هذه المرّة.`);
}

main().catch((e) => soft('⚠️', `عطلٌ غيرُ متوقَّع (${e?.name || 'خطأ'}) — تُخطّى.`));
