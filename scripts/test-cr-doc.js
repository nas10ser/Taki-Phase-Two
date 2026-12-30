#!/usr/bin/env node
'use strict';
/**
 * test-cr-doc.js — توثيقٌ بسجلٍّ تجاريّ: رقمُ السجل والاسمُ وصورتُه، ولا رقمَ هويّة (v17.43).
 * ═══════════════════════════════════════════════════════════════════════════
 * أمرُ ناصر (١٧ ديسمبر): صورةٌ من السجل تصل لوحةَ الأدمن، «والصورةُ صغيرة». وأمرُه (٢١ ديسمبر): «احذف
 * اضافة رقم السجل المدني لاننا لا نحتاجها وابقي البقية». فبطاقةُ التاجر الحقيقيّة تُملأ وتُرسَل على مستودعٍ بديل:
 *
 *  ① السجلُّ يطلب ثلاثةً لا غير — ولا كلمةَ «هويّة» ولا «إقامة» بأيّ لغة — وغيرُه لا يطلب صورة.
 *  ② وبلا صورةٍ لا يخرج طلب.
 *  ③ ومعها: الطلبُ ⇐ الصورةُ في مجلّد الحساب ⇐ الربطُ بمسارها **وحده**.
 *  ④ وفشلُ الرفع أو الربط يُقال، ولا بشرى نجاحٍ فوقه، والمخرجُ المذكور موجودٌ على الشاشة.
 *  ⑤ والصورةُ تُضغط قبل الرفع، والسقفُ يُقاس على المضغوط، وPDF يمرّ كما هو.
 *  ⑥ والأدمنُ يفتح الصورةَ برابطٍ موقَّتٍ يعمل داخل التطبيق.
 *  ⑦ والمستودعُ خاصٌّ بسقفٍ وسياسات، والقاعدةُ لا تحفظ رقمَ هويّة.
 *  🔨 وكلُّ فحصٍ يُكسر فيسقط.
 */
process.exitCode = 1;
/* global Blob */

const { read, makeLoader, live } = require('./lib/realModules');
const { uploadQuotaText } = makeLoader()('src/utils/attachments.ts');

const CARD = 'src/components/seller/VerificationCard.tsx';
const REPO = 'src/repositories/verificationRepository.ts';
const DOC = 'src/utils/crDoc.ts';
const REVIEW = 'src/components/admin/verification/VerificationReview.tsx';
const BUCKET = 'supabase/migrations/v17_18_cr_owner_nid_and_doc.sql';
const NO_ID = 'supabase/migrations/v17_35b_drop_owner_nid.sql';

const IDENTITY = /هوي[ّ]?[ةت]|إقام[ةت]|السجل المدني|national id|iqama/i;
const strip = (s) => s
    .replace(/(^[ \t]*|\{)\/\*[\s\S]*?\*\//gm, '$1')
    .replace(/^[ \t]*(?:\/\/|--)[^\n]*$/gm, '');

let passed = 0;
let failed = 0;
const check = (name, ok, detail) => {
    if (ok) passed++; else failed++;
    console.log(`${ok ? '  ✓' : '  ✗'} ${name}${!ok && detail ? ` — ${detail}` : ''}`);
};

class FakeFile extends Blob {
    constructor(parts, name, opts) { super(parts, opts); this.name = name; }
}
const KB = 1024;
const file = (size, type = 'image/jpeg', name = 'cr.jpg') => new FakeFile([Buffer.alloc(size)], name, { type });

/** ضاغطٌ بديل: يُخرج `small` ويحفظ ما طُلب منه — أو يرمي. */
const loadDoc = (t, { small = 300 * KB, broken = false } = {}) => {
    const asked = [];
    const load = makeLoader({ patched: { [DOC]: t.doc }, stubs: { imageCompression: {
        compressImage: async (f, o) => { asked.push(o); if (broken) throw new Error('canvas'); return file(small); },
    } } });
    return { ...load(DOC), asked };
};

/** بطاقةُ التاجر نفسُها، بمستودع البيانات نفسِه، على خادمٍ بديل: `upload`/`link` نجح أم لا. */
const openCard = async (t, language, { upload = true, link = true } = {}) => {
    const sent = [];
    let open = false;
    const state = () => ({ ok: true, mode: 'required', sla_hours: 24, verified: false, has_open: open, status: open ? 'submitted' : 'none' });
    const supabase = {
        rpc: async (fn, args) => {
            if (fn === 'my_verification_state') return { data: state(), error: null };
            sent.push({ fn, args: JSON.parse(JSON.stringify(args)) });
            if (fn === 'merchant_submit_verification') { open = true; return { data: { ok: true, id: 'v1' }, error: null }; }
            if (fn === 'merchant_set_verification_doc') return { data: link ? { ok: true, id: 'v1' } : { ok: false, error: 'NOT_OPEN' }, error: null };
            return { data: null, error: { message: `لا دالّةَ ${fn}` } };
        },
        storage: { from: (bucket) => ({ upload: async (path, f) => {
            sent.push({ bucket, path, size: f.size });
            return upload === true ? { data: {}, error: null } : { data: null, error: { message: upload || 'Failed to fetch' } };
        } }) },
    };
    const load = makeLoader({
        patched: { [CARD]: t.card, [REPO]: t.repo, [DOC]: t.doc },
        stubs: {
            'services/supabaseClient': { supabase }, 'utils/logger': { logger: { info() {}, warn() {}, error() {}, debug() {} } },
            'react-router-dom': { useHistory: () => ({ push() {} }) },
            'utils/helpers': { normalizeArabicNumerals: (x) => x },
            imageCompression: { compressImage: async () => file(300 * KB) },
            'context/AppContext': { useApp: () => ({ user: { id: 'S1' }, language, platformSettings: { verification: { mode: 'required' } }, platformSettingsReady: true }) },
        },
    });
    const ui = live(load(CARD).default, {});
    await ui.settle();
    const inputs = () => ui.all((e) => e.type === 'input');
    const type = (i, value) => { inputs()[i].props.onChange({ target: { value } }); ui.draw(); };
    const attach = async () => { await inputs().find((e) => e.props.type === 'file').props.onChange({ target: { files: [file(9 * KB * KB)] } }); await ui.settle(); };
    const send = () => ui.press(language === 'ar' ? 'أرسل للتوثيق' : 'Submit for verification');
    return { ui, sent, inputs, type, attach, send };
};
const KIND = { ar: { cr: 'السجل التجاري', freelance: 'وثيقة العمل الحر', business_sa: 'منصّة الأعمال' }, en: { cr: 'Commercial Registration', freelance: 'Freelance document', business_sa: 'Business Center' } };
const pick = async (c, language, kind) => {
    const hit = c.ui.all((e) => e.type === 'button' && e.props.role === 'radio').filter((b) => JSON.stringify(b.props.children).includes(KIND[language][kind]));
    hit[0].props.onClick();
    await c.ui.settle();
};
const fillCr = async (c, language) => { await pick(c, language, 'cr'); c.type(0, '1010123456'); c.type(1, 'مؤسسة الورد'); };

const cases = async (t) => {
    const out = {};
    { // ① ما يُطلب
        const seen = [];
        for (const language of ['ar', 'en']) {
            const c = await openCard(t, language);
            await pick(c, language, 'cr');
            seen.push(c.inputs().length === 3 && c.inputs()[2].props.type === 'file' && !IDENTITY.test(c.ui.text())
                && c.ui.text().includes(language === 'ar' ? '٤) صورة السجل التجاري' : '4) Commercial register image'));
            for (const other of ['freelance', 'business_sa']) {
                await pick(c, language, other);
                seen.push(!c.inputs().some((e) => e.props.type === 'file') && !IDENTITY.test(c.ui.text()));
            }
        }
        out.asks = seen.length === 6 && seen.every(Boolean);
    }
    { // ② بلا صورة
        const c = await openCard(t, 'ar'); await fillCr(c, 'ar'); await c.send();
        const e = await openCard(t, 'en'); await fillCr(e, 'en'); await e.send();
        out.needsPhoto = c.sent.length === 0 && c.ui.text().includes('أرفق صورةً واضحةً من السجل التجاريّ.')
            && e.sent.length === 0 && e.ui.text().includes('Attach a clear photo of the commercial register.');
    }
    { // ③ الطلب ⇐ الصورة ⇐ الربط
        const c = await openCard(t, 'ar'); await fillCr(c, 'ar'); await c.attach();
        const ready = c.ui.text().includes('جاهزة — 300 كيلوبايت بعد الضغط.');
        await c.send();
        const [ask, up, link] = c.sent;
        out.sends = ready && c.sent.length === 3 && ask.fn === 'merchant_submit_verification'
            && JSON.stringify(ask.args) === JSON.stringify({ p_kind: 'cr', p_number: '1010123456', p_legal_name: 'مؤسسة الورد', p_expiry: null })
            && up.bucket === 'verifications' && /^S1\/v1\/[0-9a-f-]{36}\.jpeg$/.test(up.path) && up.size === 300 * KB
            && link.fn === 'merchant_set_verification_doc' && JSON.stringify(link.args) === JSON.stringify({ p_doc_path: up.path })
            && c.ui.text().includes('وصلنا طلبك.');
    }
    { // ④ ما تعذّر يُقال
        const told = [];
        for (const [plan, ar, en] of [[{ upload: false }, 'تعذّر رفعُ الصورة — اسحب الطلب', 'could not upload — withdraw it'], [{ link: false }, 'تعذّر ربطُ الصورة — اسحب الطلب', 'could not be linked — withdraw it'],
            [{ upload: 'insert into "objects" - STORAGE_QUOTA_EXCEEDED' }, `${uploadQuotaText(true)} وصل طلبُك بلا الصورة: اسحبه وأرسله من جديد معها حين يعود الرفع.`, `${uploadQuotaText(false)} Your request arrived without the image: withdraw it and send it again with the image once uploads resume.`]]) {
            for (const [language, text, green, exit] of [['ar', ar, 'وصلنا طلبك.', 'اسحب الطلب'], ['en', en, 'We have your request.', 'Withdraw']]) {
                const c = await openCard(t, language, plan); await fillCr(c, language); await c.attach(); await c.send();
                told.push(c.ui.text().includes(text) && !c.ui.text().includes(green) && c.ui.buttons(exit).length === 1);
            }
        }
        out.tells = told.length === 6 && told.slice(0, 4).every(Boolean);
        out.full = told.length === 6 && told.slice(4).every(Boolean);
    }
    { // ⑤ الصورةُ صغيرةٌ ومقروءة
        const d = loadDoc(t);
        const phone = await d.prepareCrDoc(file(9 * KB * KB), true);
        out.shrinks = phone.ok && phone.file.size === 300 * KB && d.asked.length === 1 && d.asked[0].maxDim >= 1400;
        const pdf = await d.prepareCrDoc(file(120 * KB, 'application/pdf', 'cr.pdf'), true);
        const bigPdf = await d.prepareCrDoc(file(3 * KB * KB, 'application/pdf', 'cr.pdf'), false);
        const stuck = await loadDoc(t, { small: 3 * KB * KB }).prepareCrDoc(file(9 * KB * KB), true);
        const raw = await loadDoc(t, { broken: true }).prepareCrDoc(file(900 * KB), true);
        out.limits = pdf.ok && pdf.file.size === 120 * KB && d.asked.length === 1 && !bigPdf.ok && /too large/i.test(bigPdf.error)
            && !stuck.ok && /كبير/.test(stuck.error) && raw.ok && raw.file.size === 900 * KB && d.CR_DOC_MAX_BYTES === 2097152;
    }
    { // ⑥ شاشةُ المراجعة: `window.open` لا تفتح شيئاً في التطبيق المثبَّت، بلا خطأ
        const r = strip(t.review); const repo = strip(t.repo);
        out.review = /row\.docPath && <RegisterDoc path=\{row\.docPath\} \/>/.test(r) && !/window\.open\(/.test(r)
            && !/ownerNid|هوية المالك/.test(r) && /createSignedUrl\(path, 3600\)/.test(repo);
    }
    { // ⑦ القاعدةُ والتخزين
        out.bucket = t.bucket.includes("VALUES ('verifications', 'verifications', false, 2097152,") && t.bucket.includes('SET public = false, file_size_limit = 2097152,')
            && ['verif_docs_write', 'verif_docs_read', 'verif_docs_del'].every((p) => t.bucket.includes(p)) && /taki_admin_perm\('tab_verification'\)/.test(t.bucket);
        out.dropped = /DROP COLUMN IF EXISTS owner_nid;/.test(strip(t.noId))
            && /merchant_set_verification_doc\(p_owner_nid text DEFAULT NULL::text, p_doc_path text DEFAULT NULL::text\)/.test(t.noId);
    }
    return out;
};

const NAMES = {
    asks: '① السجلُّ يطلب رقمَه والاسمَ وصورتَه لا غير، وغيرُه بلا صورة — وباللغتين لا ذكرَ لهويّةٍ ولا إقامة',
    needsPhoto: '② وبلا صورةٍ لا يخرج طلب، ويُقال السبب',
    sends: '③ الطلبُ ثمّ الصورةُ في مجلّد الحساب ثمّ الربطُ بمسارها وحده',
    tells: '④ وفشلُ الرفع أو الربط يُقال بلا بشرى فوقه، وزرُّ السحب المذكور على الشاشة',
    full: '④ ونصيبٌ امتلأ يُقال هو، لا انقطاعٌ تُصلحه إعادة',
    shrinks: '⑤ صورةُ هاتفٍ (٩ م.ب) تُضغط قبل الرفع بمقاسٍ يُقرأ',
    limits: '⑤ والسقفُ على المضغوط، وPDF كما هو، وضغطٌ تعذّر لا يمنع صورةً تحت السقف',
    review: '⑥ والأدمنُ يفتح الصورةَ برابطٍ موقَّتٍ يعمل داخل التطبيق، ولا سطرَ هويّةٍ في بطاقته',
    bucket: '⑦ المستودعُ خاصٌّ بسقف ٢ م.ب وثلاث سياسات، والقراءةُ لصاحبه ومن يراجع',
    dropped: '⑦ والقاعدةُ لا تحفظ رقمَ هويّة، ودالّةُ الربط تكتفي بمسار الصورة',
};

(async () => {
    const text = { card: read(CARD), repo: read(REPO), doc: read(DOC), review: read(REVIEW), bucket: read(BUCKET), noId: read(NO_ID) };
    console.log('\nتوثيقٌ بسجلٍّ تجاريّ: رقمُه واسمُه وصورتُه');
    const now = await cases(text);
    for (const k of Object.keys(NAMES)) check(NAMES[k], now[k] === true);

    const broken = new Set();
    const breakIt = async (name, key, from, to, mustFail) => {
        if (text[key].split(from).length !== 2) { check(`🔨 ${name}`, false, `المرساةُ ليست فريدة (${text[key].split(from).length - 1})`); return; }
        const got = await cases({ ...text, [key]: text[key].replace(from, () => to) });
        const fell = Object.keys(NAMES).filter((k) => got[k] !== true).sort().join(' ');
        mustFail.forEach((k) => broken.add(k));
        check(`🔨 ${name}`, fell === [...mustFail].sort().join(' '), `سقط: «${fell}» والمقصود: «${mustFail.join(' ')}»`);
    };
    console.log('\n🔨 كسرات');
    const photo = "<div style={LBL}>{t('٤) صورة السجل التجاري', '4) Commercial register image')}</div>";
    await breakIt('تعود خانةُ الهويّة', 'card', photo, `<div style={LBL}>{t('٤) رقم الهوية', '4) National ID')}</div><input aria-label="x" />\n${photo}`, ['asks']);
    await breakIt('والصورةُ تُطلب من كلّ نوع', 'card', "const needsDoc = kind === 'cr';", "const needsDoc = kind !== '';", ['asks']);
    await breakIt('ويخرج الطلبُ بلا صورة', 'card', 'if (needsDoc && !docFile) {', 'if (false) {', ['needsPhoto']);
    await breakIt('ويُرسَل رقمُ هويّةٍ مع الربط', 'repo', '{ p_doc_path: docPath }', "{ p_owner_nid: '1012345678', p_doc_path: docPath }", ['sends']);
    await breakIt('والصورةُ في مجلّد الطلب لا الحساب', 'repo', '`${ownerUid}/${verId}/', '`${verId}/${ownerUid}/', ['sends']);
    await breakIt('وبشرى النجاح فوق الفشل', 'card', 'if (ok && !docFailed) setNote(', 'if (ok) setNote(', ['tells', 'full']);
    await breakIt('ونصيبٌ امتلأ يُقال عنه انقطاع (كما كان)', 'card', 'setErr(up.full ?', 'setErr(false ?', ['full']);
    await breakIt('والسببُ لا يصل البطاقة', 'repo', 'full: uploadQuotaReached(error) }', 'full: false }', ['full']);
    await breakIt('والمذكورُ نموذجٌ لا يظهر', 'card', 'تعذّر رفعُ الصورة — اسحب الطلب', 'تعذّر رفعُ الصورة — افتح الطلب', ['tells']);
    await breakIt('والسقفُ يُقاس على الخام فتُردّ صورةُ الهاتف', 'doc', 'if (out.size > CR_DOC_MAX_BYTES) {', 'if (file.size > CR_DOC_MAX_BYTES) {', ['sends', 'tells', 'shrinks', 'full']);
    await breakIt('ولا سقفَ بعد الضغط', 'doc', 'if (out.size > CR_DOC_MAX_BYTES) {', 'if (false) {', ['limits']);
    await breakIt('وتصير الصورةُ مصغّرةً لا تُقرأ', 'doc', 'maxDim: 1600', 'maxDim: 600', ['shrinks']);
    await breakIt('وPDF يُضغط فيصير صورةً بيضاء', 'doc', 'if (!isPdf) {', 'if (file) {', ['limits']);
    await breakIt('والأدمنُ يفتحها بنافذةٍ لا تفتح في التطبيق', 'review', '<RegisterDoc path={row.docPath} />', '<button onClick={() => window.open(row.docPath!)} />', ['review']);
    await breakIt('والرابطُ يوماً', 'repo', 'createSignedUrl(path, 3600)', 'createSignedUrl(path, 86400)', ['review']);
    await breakIt('والمستودعُ عامّ', 'bucket', 'SET public = false, file_size_limit', 'SET public = true, file_size_limit', ['bucket']);
    await breakIt('والعمودُ باقٍ في القاعدة', 'noId', 'ALTER TABLE public.store_verifications DROP COLUMN IF EXISTS owner_nid;', '', ['dropped']);
    check('ولكلّ فحصٍ كسرتُه', Object.keys(NAMES).every((k) => broken.has(k)), Object.keys(NAMES).filter((k) => !broken.has(k)).join(' '));

    console.log(`\n${failed ? '❌' : '✅'} توثيقُ السجل التجاريّ: ${passed} نجح · ${failed} فشل`);
    process.exitCode = failed ? 1 : 0;
})().catch((e) => { console.error('❌', e); process.exitCode = 1; });
