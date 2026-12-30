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
 *     وما لا يُقرأ يُرسل كما هو بلا كلمةٍ للتاجر (أمرُ ناصر، ٣٠ ديسمبر: «ليس هناك داع لابلاغ التاجر بها وانما هي خاصه بالادمن»).
 *  ⑥ والأدمنُ يفتح الصورةَ برابطٍ موقَّتٍ يعمل داخل التطبيق.
 *  ⑦ والمستودعُ خاصٌّ بسقفٍ وسياسات، والقاعدةُ لا تحفظ رقمَ هويّة.
 *  🔨 وكلُّ فحصٍ يُكسر فيسقط.
 */
process.exitCode = 1;
/* global Blob */

const { read, makeLoader, live } = require('./lib/realModules');
const { uploadQuotaText } = makeLoader()('src/utils/attachments.ts');
const { webcrypto } = require('crypto');
const path = require('path');
const { walk } = require('./lib/walk');
const ROOT = path.join(__dirname, '..');

const CARD = 'src/components/seller/VerificationCard.tsx';
const REPO = 'src/repositories/verificationRepository.ts';
const DOC = 'src/utils/crDoc.ts';
const SHRINK = 'src/utils/imageCompression.ts';
const REVIEW = 'src/components/admin/verification/VerificationReview.tsx';
const BUCKET = 'supabase/migrations/v17_18_cr_owner_nid_and_doc.sql';
const NO_ID = 'supabase/migrations/v17_35b_drop_owner_nid.sql';
const NEW_ID = 'src/utils/newId.ts';

const IDENTITY = /هوي[ّ]?[ةت]|إقام[ةت]|السجل المدني|national id|iqama/i;
/** ما يُنادى فيه `randomUUID` بلا سؤالٍ عن وجودها: كلُّ نداءٍ يقابله ذكرٌ لها بلا قوسين. */
const unguarded = (s) => (s.match(/randomUUID\s*\(\s*\)/g) || []).length > (s.match(/randomUUID(?!\s*\()/g) || []).length;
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
/** أوّلُ بايتات كلّ صيغة: النوعُ يُقرأ منها لا من الاسم. */
const HEAD = { 'image/jpeg': [0xFF, 0xD8, 0xFF, 0xE0], 'image/png': [0x89, 0x50, 0x4E, 0x47], 'image/webp': [...Buffer.from('RIFF0000WEBP')], 'application/pdf': [...Buffer.from('%PDF-1.7')], 'image/heic': [0, 0, 0, 24, ...Buffer.from('ftypheic')], 'image/gif': [...Buffer.from('GIF89a')], 'text/html': [...Buffer.from('<!doctype html>')] };
const file = (size, bytes = 'image/jpeg', name = 'cr.jpg', type = bytes) => { const b = Buffer.alloc(size); Buffer.from(HEAD[bytes]).copy(b); return new FakeFile([b], name, { type }); };

/** ضاغطٌ بديل: يُخرج `small` ويحفظ ما طُلب منه — أو يعيد ما لم يرسمه كما هو (`broken`). */
const loadDoc = (t, { small = 300 * KB, broken = false, same = false } = {}) => {
    const asked = [];
    const load = makeLoader({ patched: { [DOC]: t.doc }, globals: { File: FakeFile }, stubs: { imageCompression: {
        compressImage: async (f, o) => { if (!f.type.startsWith('image/')) return f; asked.push(o); return same || broken ? f : file(small); },
    } } });
    return { ...load(DOC), asked };
};

/** الضاغطُ نفسُه فوق متصفّحٍ بديل: صورةٌ بمقاس `w×h` (أو لا تُفكّ)، ويخرج من اللوحة `drawn` كيلوبايت. */
const loadReal = (t, { w = 3000, h = 4000, drawn = 300, decodes = true, canvas = 'ready' } = {}) => {
    const drew = [];
    const load = makeLoader({ patched: { [DOC]: t.doc, [SHRINK]: t.shrink }, globals: {
        File: FakeFile, URL: { createObjectURL: () => 'blob:x', revokeObjectURL() {} },
        createImageBitmap: async () => { if (!decodes) throw new Error('InvalidStateError'); return { width: w, height: h, close() {} }; },
        Image: class { set src(_) { void Promise.resolve().then(() => this.onerror()); } },
        document: { createElement: () => { const c = { getContext: () => (canvas === 'none' ? null : { fillRect() {}, drawImage() {} }), toBlob: (done) => { drew.push([c.width, c.height]); done(canvas === 'ready' ? file(drawn * KB) : null); } }; return c; } },
    } });
    return { ...load(DOC), ...load(SHRINK), drew };
};

/** بطاقةُ التاجر نفسُها، بمستودع البيانات نفسِه، على خادمٍ بديل: `upload`/`link` نجح أم لا. */
const openCard = async (t, language, { upload = true, link = true, shrink = async () => file(300 * KB), crypto = webcrypto } = {}) => {
    const sent = [];
    let open = false, row = null;
    const state = () => ({ ok: true, mode: 'required', sla_hours: 24, verified: false, has_open: open, status: open ? 'submitted' : 'none' });
    const own = { select: () => own, eq: () => own, order: () => own, limit: async () => ({ data: open ? [row] : [], error: null }) };
    const supabase = {
        from: () => own,
        rpc: async (fn, args) => {
            if (fn === 'my_verification_state') return { data: state(), error: null };
            sent.push({ fn, args: JSON.parse(JSON.stringify(args ?? null)) });
            if (fn === 'merchant_submit_verification') { open = true; row = { id: 'v1', status: 'submitted', doc_kind: args.p_kind, doc_number: args.p_number, claimed_name: args.p_legal_name, doc_expiry: args.p_expiry, doc_path: null }; return { data: { ok: true, id: 'v1' }, error: null }; }
            if (fn === 'merchant_withdraw_verification') { open = false; return { data: { ok: true }, error: null }; }
            if (fn === 'merchant_set_verification_doc' && link) row.doc_path = args.p_doc_path;
            if (fn === 'merchant_set_verification_doc') return { data: link ? { ok: true, id: 'v1' } : { ok: false, error: 'NOT_OPEN' }, error: null };
            return { data: null, error: { message: `لا دالّةَ ${fn}` } };
        },
        storage: { from: (bucket) => ({ upload: async (path, f, o) => {
            sent.push({ bucket, path, size: f.size, as: o.contentType });
            return upload === true ? { data: {}, error: null } : { data: null, error: { message: upload || 'Failed to fetch' } };
        } }) },
    };
    const load = makeLoader({
        patched: { [CARD]: t.card, [REPO]: t.repo, [DOC]: t.doc, [NEW_ID]: t.newId }, globals: { File: FakeFile, crypto },
        stubs: {
            'utils/anchorJump': { jumpToAnchor: () => () => {}, isAnchorOnScreen: () => true },
            'services/supabaseClient': { supabase }, 'utils/logger': { logger: { info() {}, warn() {}, error() {}, debug() {} } },
            'react-router-dom': { useHistory: () => ({ push() {} }) },
            'utils/helpers': { normalizeArabicNumerals: (x) => x },
            imageCompression: { compressImage: shrink },
            'context/AppContext': { useApp: () => ({ user: { id: 'S1' }, language, platformSettings: { verification: { mode: 'required' } }, platformSettingsReady: true }) },
        },
    });
    const ui = live(load(CARD).default, {});
    await ui.settle();
    const inputs = () => ui.all((e) => e.type === 'input');
    const type = (i, value) => { inputs()[i].props.onChange({ target: { value } }); ui.draw(); };
    const attach = async () => { await inputs().find((e) => e.props.type === 'file').props.onChange({ target: { files: [file(9 * KB * KB)] } }); await ui.settle(); };
    const send = () => ui.press(language === 'ar' ? 'أرسل للتوثيق' : 'Submit for verification');
    const choose = async (...files) => { const target = { files, value: 'cr.jpg' }; await inputs().find((e) => e.props.type === 'file').props.onChange({ target }); return target.value; };
    return { ui, sent, inputs, type, attach, send, choose };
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
        const ready = c.ui.text().includes('جاهزة — 300 كيلوبايت.');
        await c.send();
        const [ask, up, link] = c.sent;
        out.sends = ready && c.sent.length === 3 && ask.fn === 'merchant_submit_verification'
            && JSON.stringify(ask.args) === JSON.stringify({ p_kind: 'cr', p_number: '1010123456', p_legal_name: 'مؤسسة الورد', p_expiry: null })
            && up.bucket === 'verifications' && /^S1\/v1\/[0-9a-f-]{36}\.jpeg$/.test(up.path) && up.size === 300 * KB
            && link.fn === 'merchant_set_verification_doc' && JSON.stringify(link.args) === JSON.stringify({ p_doc_path: up.path })
            && c.ui.text().includes('وصلنا طلبك.');
    }
    { // ③ وأرسل والصورةُ تُجهَّز: يُقال ذلك، ويزول حين تجهز، ولا يزول معه خطأٌ آخر
        const hurry = async (language) => {
            let ready; const c = await openCard(t, language, { shrink: () => new Promise((r) => { ready = () => r(file(300 * KB)); }) }); await fillCr(c, language);
            const [WAIT, BUSY, DONE, ATTACH] = language === 'ar' ? ['ما زلنا نجهّز صورة السجل. انتظر حتى تظهر كلمة «جاهزة» ثم أرسل.', '⏳ نجهّز الصورة…', 'جاهزة — 300', 'أرفق صورةً واضحةً'] : ['We are still preparing the register image. Wait until you see “Ready”, then submit.', '⏳ Preparing the image…', 'Ready — 300', 'Attach a clear photo'];
            const chosen = c.attach(); await c.ui.settle(); const shown = c.ui.text().includes(BUSY); await c.send();
            const told = c.ui.text().includes(WAIT) && !c.ui.text().includes(ATTACH) && c.sent.length === 0;
            if (!told) { ready(); await chosen; return false; }
            c.type(0, '12'); await c.send(); const wrong = c.ui.all((e) => e.props?.role === 'alert' || /رقم|number/i.test(String(e.props?.children))).length; ready(); await chosen; await c.ui.settle();
            const after = c.ui.text(); c.type(0, '1010123456'); await c.send();
            return shown && told && wrong > 0 && after.includes(DONE) && !after.includes(BUSY) && !after.includes(WAIT) && c.sent.length === 3;
        };
        out.hurried = await hurry('ar') && await hurry('en');
        let done; const c = await openCard(t, 'ar', { shrink: () => new Promise((r) => { done = () => r(file(300 * KB)); }) }); await fillCr(c, 'ar'); const chosen = c.attach(); await c.ui.settle(); await c.send(); const before = c.sent.length === 0 && c.ui.text().includes('ما زلنا نجهّز'); done(); await chosen; await c.ui.settle();
        out.hurried = out.hurried && before && !c.ui.text().includes('ما زلنا نجهّز') && c.ui.text().includes('جاهزة — 300');
    }
    { // ③ وبعد السحب، أو تبديل النوع: الحقلُ فارغٌ وما وراءه كذلك
        const c = await openCard(t, 'ar'); await fillCr(c, 'ar'); await c.attach(); await c.send(); const first = c.sent.length === 3;
        if (c.ui.buttons('اسحب الطلب').length) await c.ui.press('اسحب الطلب'); const gone = c.inputs().some((e) => e.props.type === 'file') && !c.ui.text().includes('جاهزة'); await c.send();
        const d = await openCard(t, 'ar'); await fillCr(d, 'ar'); await d.attach(); await pick(d, 'ar', 'freelance'); await pick(d, 'ar', 'cr'); const swapped = !d.ui.text().includes('جاهزة'); d.type(0, '1010123456'); await d.send();
        out.fresh = first && gone && c.sent.length === 4 && c.sent[3].fn === 'merchant_withdraw_verification' && c.ui.text().includes('أرفق صورةً واضحةً') && swapped && d.sent.length === 0;
    }
    { // ③ وجوّالٌ قديمٌ (iOS قبل 15.4) لا يعرف `randomUUID`
        const old = { getRandomValues: (b) => webcrypto.getRandomValues(b) }, path = async () => { const c = await openCard(t, 'ar', { crypto: old }); await fillCr(c, 'ar'); await c.attach(); await Promise.resolve(c.send()).catch(() => {}); await c.ui.settle(); return c.sent.length === 3 && c.ui.text().includes('وصلنا طلبك.') ? c.sent[1].path : ''; };
        const [a, b] = [await path(), await path()]; out.old = [a, b].every((p) => /^S1\/v1\/[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}\.jpeg$/.test(p)) && a !== b
            && t.sources.length > 200 && !t.sources.concat(strip(t.newId)).some(unguarded);
    }
    { // ④ ما تعذّر يُقال
        const told = [];
        const LOST = ['وصل طلبُك، لكن تعذّر إرسال صورة السجل. أرسلها من جديد.', 'We have your request, but the register image did not arrive. Please send it again.'];
        for (const [plan, ar, en] of [[{ upload: false }, ...LOST], [{ link: false }, ...LOST],
            [{ upload: 'insert into "objects" - STORAGE_QUOTA_EXCEEDED' }, uploadQuotaText(true), uploadQuotaText(false)]]) {
            for (const [language, text, green, exit] of [['ar', ar, 'وصلنا طلبك.', 'اسحب الطلب'], ['en', en, 'We have your request.', 'Withdraw']]) {
                const c = await openCard(t, language, plan); await fillCr(c, language); await c.attach(); await c.send();
                told.push(c.ui.text().includes(text) && !c.ui.text().includes(green) && c.ui.buttons(exit).length === 1 && c.ui.buttons(language === 'ar' ? 'أرسل الصورة' : 'Send the image').length === 1 && c.inputs().length === 1);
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
        const stuck = await loadDoc(t, { small: 3 * KB * KB }).prepareCrDoc(file(9 * KB * KB), true), heavy = await loadReal(t, { decodes: false }).prepareCrDoc(file(5 * KB * KB), true);
        out.limits = pdf.ok && pdf.file.size === 120 * KB && d.asked.length === 1 && !bigPdf.ok && /too large/i.test(bigPdf.error)
            && !stuck.ok && /كبير/.test(stuck.error) && heavy.error === 'الملف كبير (5.0 م.ب). أرفق لقطة شاشة للسجل، أو ملف PDF أصغر.' && d.CR_DOC_MAX_BYTES === 2097152;
    }
    { // ⑤أ (v17.56، أمرُ ناصر) ما لا يُقرأ — تالفٌ، أو ليس صورة، أو جهازٌ لا يعطي لوحة — يُرسل كما هو، ولا كلمةَ للتاجر عنه
        const src = file(200 * KB), whole = async (o) => { const d = loadReal(t, o), got = await d.prepareCrDoc(src, true); return got.ok && got.file.size === src.size && got.file.type === 'image/jpeg' && await d.compressImage(src) === src; };
        const quiet = [await whole({ decodes: false }), await whole({ canvas: 'none' }), await whole({ canvas: 'empty' })];
        for (const [language, ready] of [['ar', 'جاهزة — 40 كيلوبايت.'], ['en', 'Ready — 40 KB.']]) {
            const c = await openCard(t, language, { shrink: async (f) => f }); await fillCr(c, language);
            const kept = await c.choose(file(40 * KB, 'text/html', 'text.jpg', 'image/jpeg')); await c.ui.settle();
            quiet.push(kept === 'cr.jpg' && c.ui.text().includes(ready) && c.ui.all((e) => e.props?.role === 'alert').length === 0);
            await c.send();
            quiet.push(c.sent.length === 3 && c.sent[1].size === 40 * KB && c.sent[1].as === 'image/jpeg' && c.sent[2].args.p_doc_path === c.sent[1].path && c.ui.text().includes(language === 'ar' ? 'وصلنا طلبك.' : 'We have your request.'));
        }
        out.damaged = quiet.length === 7 && quiet.every(Boolean);
    }
    { // ⑤ز لا بايتاتَ فيه: لا شيء يُرسل، فيُطلب اختيارُه ثانيةً
        const away = file(200 * KB); away.slice = () => ({ arrayBuffer: async () => { throw new Error('NotReadableError'); } });
        const d = loadReal(t), said = [await d.prepareCrDoc(away, true), await d.prepareCrDoc(file(0), true), await d.prepareCrDoc(away, false)];
        out.nothing = said.map((r) => (r.ok ? 'مرّ' : r.error)).join('|') === ['لم يصل الملف من جهازك. اختره مرة أخرى.', 'لم يصل الملف من جهازك. اختره مرة أخرى.', 'The file did not arrive from your device. Choose it again.'].join('|');
    }
    { // ⑤ج ما يُرفع هو ما رسمناه دائماً: ملفٌّ صغيرٌ بمقاسٍ هائلٍ كان يمرّ كما هو لأن المضغوطَ أثقلُ منه
        const wide = loadReal(t, { w: 16000, h: 16000, drawn: 400 }), move = file(90 * KB, 'image/gif', 'cr.gif'), gif = await loadReal(t).prepareCrDoc(move, true), got = await wide.prepareCrDoc(file(50 * KB, 'image/png', 'cr.png'), true), deal = await wide.compressImage(file(200 * KB, 'image/png', 'deal.png'));
        out.redrawn = got.ok && got.file.type === 'image/jpeg' && got.file.size === 400 * KB && wide.drew[0].join() === '1600,1600' && deal.type === 'image/png'
            && gif.ok && gif.file.size === 300 * KB && await loadReal(t, { drawn: 30 }).compressImage(move) === move;   // وبانرُ GIF المتحرّكُ كما هو
    }
    { // ⑤د اختار ملفّاً ثمّ غيرَه والأوّلُ يُجهَّز: المرسَلُ هو الأخير
        let open; const slow = new Promise((r) => { open = r; }), c = await openCard(t, 'ar', { shrink: async (f) => { if (f.size === 9 * KB) { await slow; return file(111 * KB); } return file(222 * KB); } });
        await fillCr(c, 'ar'); const first = c.choose(file(9 * KB)); await c.ui.settle(); await c.choose(file(8 * KB)); await c.ui.settle(); open(); await first; await c.ui.settle();
        const shown = c.ui.text().includes('جاهزة — 222 كيلوبايت'); await c.send(); out.latest = shown && c.sent[1]?.size === 222 * KB;
    }
    { // ⑤هـ ملفٌّ لم يكتمل تنزيلُه من السحابة ثمّ اكتمل: المتصفّحُ لا يُبلّغ باختياره ثانيةً والحقلُ يحمله
        const away = file(9 * KB); away.slice = () => ({ arrayBuffer: async () => { throw new Error('NotReadableError'); } });
        const c = await openCard(t, 'ar', { shrink: async () => file(222 * KB) }), told = () => c.ui.text().includes('لم يصل الملف من جهازك');
        await fillCr(c, 'ar'); const refused = await c.choose(away); await c.ui.settle(); const asked = told(); const taken = await c.choose(file(9 * KB)); await c.ui.settle();
        out.retry = refused === '' && asked && taken === 'cr.jpg' && !told() && c.ui.text().includes('جاهزة — 222 كيلوبايت');
    }
    { // ⑤ب ما هو صورةٌ أو PDF يُخزَّن بنوعه ولو لم يقله المتصفّح، وما لا نعرفه يُخزَّن بنوعٍ يقبله المستودعُ وبايتاتُه كما هي
        const d = loadDoc(t), is = async (...a) => { const src = file(...a), got = await d.prepareCrDoc(src, true); return got.ok ? got.file.type + (got.file.size === src.size ? '' : '*') : got.error; };
        out.kinds = await is(200 * KB, 'image/jpeg', 'cr', '') === 'image/jpeg*' && (await d.prepareCrDoc(file(9 * KB * KB, 'image/jpeg', 'cr', ''), true)).file?.size === 300 * KB && await is(200 * KB, 'application/pdf', 'cr', '') === 'application/pdf'
            && await is(200 * KB, 'application/pdf', 'cr.jpg', 'image/jpeg') === 'application/pdf' && await is(200 * KB, 'text/html', 'cr.jpg', '') === 'image/jpeg' && await is(200 * KB, 'image/heic', 'cr.heic', '') === 'image/jpeg'
            && (await loadDoc(t, { broken: true }).prepareCrDoc(file(200 * KB, 'image/heic', 'cr.heic'), false)).file?.type === 'image/jpeg'
            && (await loadDoc(t, { same: true }).prepareCrDoc(file(200 * KB, 'image/png', 'cr.jpg', 'image/jpeg'), true)).file.type === 'image/png';
    }
    { // ⑥ شاشةُ المراجعة: `window.open` لا تفتح شيئاً في التطبيق المثبَّت، بلا خطأ
        const r = strip(t.review); const repo = strip(t.repo);
        out.review = /row\.docPath && \(\s*<RegisterDoc key=\{row\.docPath\} path=\{row\.docPath\} waiting=\{!decided\}>/.test(r) && !/window\.open\(/.test(r)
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
    hurried: '③ ومن أرسل والصورةُ تُجهَّز يُقال له ذلك، ويزول حين تجهز',
    fresh: '③ وبعد السحب لا يُرسَل ملفٌّ لا يُرى في حقله',
    old: '③ وجوّالٌ قديمٌ لا يعرف randomUUID يرفع صورتَه',
    tells: '④ وفشلُ الرفع أو الربط يُقال بلا بشرى فوقه، وزرُّ السحب المذكور على الشاشة',
    full: '④ ونصيبٌ امتلأ يُقال هو، لا انقطاعٌ تُصلحه إعادة',
    shrinks: '⑤ صورةُ هاتفٍ (٩ م.ب) تُضغط قبل الرفع بمقاسٍ يُقرأ',
    limits: '⑤ والسقفُ على المضغوط، وPDF كما هو',
    damaged: '⑤ وما لا يُقرأ يُرسل كما هو، ولا يُقال للتاجر عنه شيء',
    nothing: '⑤ وملفٌّ لم يصل من الجهاز يُطلب اختيارُه ثانيةً',
    redrawn: '⑤ وما يُرفع هو ما رسمناه: لا مقاسَ هائلاً في ملفٍّ صغير',
    latest: '⑤ والمرسَلُ آخرُ ما اختاره ولو تأخّر تجهيزُ الأوّل',
    retry: '⑤ وما لم يصل يُختار ثانيةً فيُقرأ',
    kinds: '⑤ والنوعُ من بايتات الملفّ، وما لا نعرفه يُرسل بنوعٍ يقبله المستودع',
    review: '⑥ والأدمنُ يفتح الصورةَ برابطٍ موقَّتٍ يعمل داخل التطبيق، ولا سطرَ هويّةٍ في بطاقته',
    bucket: '⑦ المستودعُ خاصٌّ بسقف ٢ م.ب وثلاث سياسات، والقراءةُ لصاحبه ومن يراجع',
    dropped: '⑦ والقاعدةُ لا تحفظ رقمَ هويّة، ودالّةُ الربط تكتفي بمسار الصورة',
};

(async () => {
    const text = { card: read(CARD), repo: read(REPO), doc: read(DOC), shrink: read(SHRINK), review: read(REVIEW), bucket: read(BUCKET), noId: read(NO_ID), newId: read(NEW_ID) };
    text.sources = walk(ROOT, ['src'], /\.tsx?$/).filter((f) => path.normalize(f) !== path.normalize(NEW_ID)).map((f) => strip(read(f)));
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
    await breakIt('والصورةُ تُطلب من كلّ نوع', 'card', "const needsDoc = kind === 'cr';", "const needsDoc = kind !== '';", ['asks', 'fresh']);
    await breakIt('ويخرج الطلبُ بلا صورة', 'card', 'if (needsDoc && !docFile) {', 'if (false) {', ['needsPhoto', 'hurried', 'fresh']);
    await breakIt('ويُرسَل رقمُ هويّةٍ مع الربط', 'repo', '{ p_doc_path: docPath }', "{ p_owner_nid: '1012345678', p_doc_path: docPath }", ['sends']);
    await breakIt('والصورةُ في مجلّد الطلب لا الحساب', 'repo', '`${ownerUid}/${verId}/', '`${verId}/${ownerUid}/', ['sends', 'old']);
    await breakIt('وبشرى النجاح فوق الفشل', 'card', 'if (lacking) setErr(lacking); else if (now) setNote(', 'if (lacking) setErr(lacking); if (now) setNote(', ['tells', 'full']);
    await breakIt('ونصيبٌ امتلأ يُقال عنه انقطاع (كما كان)', 'card', 'if (up.full) return uploadQuotaText(isRTL);', '', ['full']);
    await breakIt('والسببُ لا يصل البطاقة', 'repo', 'full: uploadQuotaReached(error) }', 'full: false }', ['full']);
    await breakIt('ولا يُكمَّل الطلبُ من مكانه (كما كان)', 'card', "const lackingDoc = sends?.open?.docKind === 'cr' && !sends.open.hasDoc && (", 'const lackingDoc = false && (', ['tells', 'full']);
    await breakIt('والسقفُ يُقاس على الخام فتُردّ صورةُ الهاتف', 'doc', 'if (out.size > CR_DOC_MAX_BYTES) {', 'if (file.size > CR_DOC_MAX_BYTES) {', ['sends', 'tells', 'shrinks', 'full', 'kinds', 'hurried', 'fresh', 'old']);
    await breakIt('وتعود رسالةُ «تعذّرت القراءة» إلى التاجر (العيبُ نفسُه)', 'doc', "return as(out, (await fileKind(out)) ?? 'image/jpeg');", 'const k = await fileKind(out); return k ? as(out, k) : null;', ['damaged', 'kinds']);
    await breakIt('والتالفةُ تُردّ', 'shrink', '    } catch {\n        return file;\n    } finally {', '    } catch (e) {\n        throw e;\n    } finally {', ['damaged', 'limits']);
    await breakIt('ونوعٌ لا يقبله المستودع', 'doc', "?? 'image/jpeg'", "?? 'image/heic'", ['damaged', 'kinds']);
    await breakIt('وملفٌّ فارغٌ يُرسل', 'doc', 'if (!file?.size) return null;', '', ['nothing']);
    await breakIt('وما لم يصل يُعلّق الشاشة', 'doc', '} catch { return null; }', '} catch { return file; }', ['nothing', 'retry']);
    await breakIt('وGIF لا يُرسم للسجلّ', 'shrink', "file.type === 'image/gif' && !redraw", "file.type === 'image/gif'", ['redrawn']);
    await breakIt('أو يُرسم للبانر فيقف', 'shrink', "if (file.type === 'image/gif' && !redraw) return file;", '', ['redrawn']);
    await breakIt('وما ثقل بعد الرسم يُرفع أصلُه', 'shrink', 'blob.size >= file.size && !redraw', 'blob.size >= file.size', ['redrawn']);
    await breakIt('وصورُ العروض تُرسم ولو ثقلت', 'shrink', 'blob.size >= file.size && !redraw', 'false', ['redrawn']);
    await breakIt('والأوّلُ يُكتب فوق الأخير', 'card', 'if (turn !== docTurn.current) return;', '', ['latest']);
    await breakIt('والحقلُ يبقى يحمل ما رُفض (كما كان)', 'card', " input.value = '';", '', ['retry']);
    await breakIt('ويُفرَّغ مع القبول', 'card', 'setDocFile(r.file);', "setDocFile(r.file); input.value = '';", ['damaged', 'retry']);
    await breakIt('ومن أرسل وهي تُجهَّز يُقال له «أرفق صورة» (كما كان)', 'card', 'const WANT_FILE = preparing ? NOT_YET : ATTACH;', 'const WANT_FILE = ATTACH;', ['hurried']);
    await breakIt('وتبقى الجملةُ بجوار «جاهزة»', 'card', " setErr(e => (e === NOT_YET || e === ATTACH ? '' : e));", '', ['hurried']);
    await breakIt('والملفُّ السابقُ يُرسَل وحقلُه فارغ (كما كان)', 'card', 'React.useEffect(() => { docTurn.current++; setDocFile(null); setPreparing(false); }, [open, needsDoc, waiting]);', '', ['fresh']);
    await breakIt('أو بعد السحب وحده', 'card', '[open, needsDoc, waiting]', '[open, needsDoc]', ['fresh']);
    await breakIt('وإرسالُه من جوّالٍ قديمٍ لا ينتهي (كما كان)', 'newId', "if (typeof crypto.randomUUID === 'function') return", 'return', ['old']);
    await breakIt('ولا سقفَ بعد الضغط', 'doc', 'if (out.size > CR_DOC_MAX_BYTES) {', 'if (false) {', ['limits']);
    await breakIt('وتصير الصورةُ مصغّرةً لا تُقرأ', 'doc', 'maxDim: 1600', 'maxDim: 600', ['shrinks', 'redrawn']);
    await breakIt('والنوعُ من اسم الملفّ', 'doc', 'compressImage(given ? as(file, given) : file,', 'compressImage(file,', ['kinds']);
    await breakIt('والأدمنُ يفتحها بنافذةٍ لا تفتح في التطبيق', 'review', '<RegisterDoc key={row.docPath} path={row.docPath} waiting={!decided}>', '<RegisterDoc key={row.docPath} path={row.docPath}><button onClick={() => window.open(row.docPath!)} />', ['review']);
    await breakIt('والرابطُ يوماً', 'repo', 'createSignedUrl(path, 3600)', 'createSignedUrl(path, 86400)', ['review']);
    await breakIt('والمستودعُ عامّ', 'bucket', 'SET public = false, file_size_limit', 'SET public = true, file_size_limit', ['bucket']);
    await breakIt('والعمودُ باقٍ في القاعدة', 'noId', 'ALTER TABLE public.store_verifications DROP COLUMN IF EXISTS owner_nid;', '', ['dropped']);
    check('ولكلّ فحصٍ كسرتُه', Object.keys(NAMES).every((k) => broken.has(k)), Object.keys(NAMES).filter((k) => !broken.has(k)).join(' '));

    console.log(`\n${failed ? '❌' : '✅'} توثيقُ السجل التجاريّ: ${passed} نجح · ${failed} فشل`);
    process.exitCode = failed ? 1 : 0;
})().catch((e) => { console.error('❌', e); process.exitCode = 1; });
