#!/usr/bin/env node
'use strict';
/**
 * test-photo-upload.js — صورةُ المنتج: تُرفع رابطاً، أو يُقال لِمَ لم تُرفع (v17.42).
 * ═══════════════════════════════════════════════════════════════════════════════════════════
 * كان ما يتعذّر رفعُه يدخل العرضَ نفسَه نصّاً (`data:`) بمئات الكيلوبايت: يُثقل كلَّ قائمةٍ يظهر فيها ولا مصغّرةَ له.
 *
 *  ① ما سببُه الاتصالُ يُسأل صاحبُه عن إعادته، والسؤالُ يقول السبب بلغته، ويتوقّف متى قال لا.
 *  ② وما رفضه الفحصُ (حجمٌ · صيغةٌ · محتوى) لا يُسأل عنه: إعادتُه لا تُصلحه.
 *  ③ وصورةٌ قديمةٌ محفوظةٌ نصّاً تُرفع عند الحفظ بنوعها وبايتاتها؛ وما تعذّر يبقى كما هو.
 *  ④ ونموذجُ العرض لا يُدخل نصَّ صورةٍ في العرض.
 *  🔨 وكلُّ فحصٍ يُكسر فيسقط.
 * الوحدةُ تُشغَّل كما تُشحن (`uploadImage` نفسُها على مستودعٍ بديل)، لا نسخةٌ منها.
 */
process.exitCode = 1;
/* global Blob */

const { read, makeLoader } = require('./lib/realModules');

const FILE = 'src/services/storageService.ts';
const FORM = 'src/pages/SellerDashboard.tsx';
const AR = /[\u0600-\u06FF]/;

let passed = 0;
let failed = 0;
const check = (name, ok, detail) => {
    if (ok) passed++; else failed++;
    console.log(`${ok ? '  ✓' : '  ✗'} ${name}${!ok && detail ? ` — ${detail}` : ''}`);
};

class FakeFile extends Blob {
    constructor(parts, name, opts) { super(parts, opts); this.name = name; }
}

/** مستودعٌ يردّ على كلّ رفعةٍ للأصل بما في `plan` بالترتيب: `true` نجح · `false` انقطع · نصٌّ = ردٌّ من الخادم بهذا النصّ. */
const page = (source, { plan = [], verdict = { ok: true } } = {}) => {
    const sent = [];
    const supabase = {
        auth: { getUser: async () => ({ data: { user: { id: 'u1' } } }) },
        storage: { from: () => ({
            upload: async (name, file) => {
                if (/_[ht]\.jpg$/.test(name)) return { data: {}, error: null };
                sent.push({ name, type: file.type, bytes: Buffer.from(await file.arrayBuffer()).toString('hex') });
                const step = plan.shift();
                return step === false || typeof step === 'string' ? { data: null, error: { message: step || 'Failed to fetch' } } : { data: {}, error: null };
            },
            getPublicUrl: (name) => ({ data: { publicUrl: `https://api.test/${name}` } }),
        }) },
    };
    const quiet = { info() {}, warn() {}, error() {}, debug() {} };
    const load = makeLoader({
        patched: { [FILE]: source },
        stubs: {
            supabaseClient: { supabase },
            moderationService: { moderationService: { checkImage: async () => verdict, reportBlockedUpload() {} } },
            'utils/logger': { logger: quiet },
        },
        globals: {
            File: FakeFile, console: { ...console, error() {}, warn() {} },
            setTimeout: (f, ms) => setTimeout(f, ms).unref(),   // مهلةُ الرفع (٣٠ ث) تبقى بعد نجاحه: لا ينتظرها الاختبار
        },
    });
    return { ...load(FILE), sent };
};
const photo = (type = 'image/jpeg', size = 8) => new FakeFile([Buffer.alloc(size, 1)], 'p.jpg', { type });

/** من يُسأل: يجيب بما في `says` بالترتيب ويحفظ ما سُئل. */
const asker = (...says) => { const heard = []; const buttons = []; const ask = async (q, l) => { heard.push(q); buttons.push(l && `${l.yes} · ${l.no}`); return says.shift() === true; }; return { ask, heard, buttons }; };

const cases = async (t) => {
    const out = {};
    { // ① الاتصال
        const p = page(t.file, { plan: [false, false, true] }); const a = asker(true, true);
        const url = await p.uploadPhotoAsking(photo(), true, a.ask);
        const q = page(t.file, { plan: [false, true] }); const b = asker(false);
        const none = await q.uploadPhotoAsking(photo(), false, b.ask);
        const ok = page(t.file, { plan: [true] }); const c = asker();
        const first = await ok.uploadPhotoAsking(photo(), true, c.ask);
        out.again = /^https:/.test(url || '') && p.sent.length === 3 && a.heard.length === 2 && /تحقّق من اتصالك/.test(a.heard[0]) && /مرّةً أخرى؟$/.test(a.heard[0]) && a.buttons[0] === 'أعد المحاولة · ليس الآن';
        out.stop = none === null && q.sent.length === 1 && b.heard.length === 1 && !AR.test(b.heard[0]) && /Try uploading it again\?$/.test(b.heard[0]) && b.buttons[0] === 'Try again · Not now';
        out.quiet = /^https:/.test(first || '') && c.heard.length === 0;
        const slow = page(t.file); const d = asker(false);
        slow.storageService.uploadImage = async () => { slow.storageService.lastBlockReason = 'timeout'; return null; };
        await slow.uploadPhotoAsking(photo(), true, d.ask);
        out.slow = d.heard.length === 1 && /استغرق الرفع وقتاً طويلاً/.test(d.heard[0]);
    }
    { // ② ما لا تُصلحه إعادة
        const got = [];
        for (const [why, file, verdict] of [['bad_type', photo('image/heic')], ['too_big', photo('image/jpeg', 26 * 1024 * 1024)], ['nsfw', photo(), { ok: false, label: 'x', score: 1 }]]) {
            const p = page(t.file, { verdict: verdict || { ok: true } }); const a = asker(true, true, true);
            const url = await p.uploadPhotoAsking(file, true, a.ask);
            got.push(url === null && p.storageService.lastBlockReason === why && a.heard.length === 0 && p.sent.length === 0);
        }
        out.refused = got.every(Boolean);
    }
    { // ② نصيبُ الحساب امتلأ — الردُّ بنصّه كما تكتبه خدمةُ التخزين (قيس على 1.60.4)
        const p = page(t.file, { plan: ['insert into "objects" ("bucket_id", "name", "owner") values ($1, $2, $3) - STORAGE_QUOTA_EXCEEDED', true] }); const a = asker(true);
        const url = await p.uploadPhotoAsking(photo(), true, a.ask);
        out.full = url === null && a.heard.length === 0 && p.sent.length === 1 && p.storageService.lastBlockReason === 'quota'
            && /فتوقّف الرفعُ من حسابك مؤقّتاً/.test(p.uploadFailureMessage(true)) && /paused for now/.test(p.uploadFailureMessage(false)) && !AR.test(p.uploadFailureMessage(false));
    }
    { // ③ صورةٌ محفوظةٌ نصّاً
        const kept = 'https://api.test/old.jpg?t=1'; const inline = `data:image/png;base64,${Buffer.from([1, 2, 250]).toString('base64')}`; const bad = 'data:image/png;base64,%%%';
        const p = page(t.file, { plan: [true] });
        const res = await p.storageService.uploadInlineImages([kept, inline, bad]);
        const q = page(t.file, { plan: [false] });
        const stays = await q.storageService.uploadInlineImages([inline]);
        out.inline = res.length === 3 && res[0] === kept && /^https:\/\/api\.test\/u1\//.test(res[1]) && res[2] === bad
            && p.sent.length === 1 && p.sent[0].type === 'image/png' && p.sent[0].bytes === '0102fa' && stays[0] === inline;
    }
    { // ④ النموذج
        const code = t.form.replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '');
        const body = (/const uploadCroppedFile = async \(cropped: File\) => \{([\s\S]*?)\n {4}\};/.exec(code) || [])[1] || '';
        out.form = /await uploadPhotoAsking\(cropped, isRTL, customConfirm\)/.test(body) && !/FileReader|readAsDataURL|dataUrl/.test(body)
            && /newDeal: Deal = \{ \.\.\.draft, images: await storageService\.uploadInlineImages\(images\),/.test(code);
        out.said = /lastBlockReason !== null && storageService\.lastBlockReason !== 'timeout'\) \{\s+customAlert\(`❌ \$\{uploadFailureMessage\(isRTL\)\}`\);/.test(body);
    }
    return out;
};

const NAMES = {
    again: '① انقطع الاتصال: يُسأل ويُعاد والصورةُ هي هي، والسؤالُ يقول السبب ويُسمّي زرّيه',
    stop: '① وقال لا: لا رفعةَ بعدها، والسؤالُ بالإنجليزيّة لقارئها',
    quiet: '① ونجح من أوّل مرّة: لا سؤال',
    slow: '① وطال الرفع: يُقال ذلك لا «تحقّق من الاتصال»',
    refused: '② صيغةٌ · حجمٌ · محتوى: لا يُسأل عن إعادتها ولا تصل المستودع',
    full: '② ونصيبُ الحساب امتلأ: لا يُسأل عن إعادتها، ويُقال السببُ وما يفعله',
    inline: '③ صورةٌ محفوظةٌ نصّاً تُرفع بنوعها وبايتاتها، وما تعذّر يبقى',
    form: '④ نموذجُ العرض لا يُدخل نصَّ صورةٍ في العرض، ويرفع القديمَ عند الحفظ',
    said: '④ ويقول كلَّ سببٍ لا تُصلحه إعادة',
};

(async () => {
    const text = { file: read(FILE), form: read(FORM) };
    console.log('\nصورةُ المنتج: تُرفع، أو يُقال لِمَ لم تُرفع');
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
    await breakIt('لا يُسأل عن الإعادة', 'file', "if (why !== null && why !== 'timeout') return null;", 'return null;', ['again', 'stop', 'slow']);
    await breakIt('يُسأل حتى حين نجح', 'file', '        if (url) return url;\n        const why', '        const why', ['again', 'quiet']);
    await breakIt('يُسأل عمّا لا تُصلحه إعادة', 'file', "if (why !== null && why !== 'timeout') return null;", '', ['refused', 'full']);
    await breakIt('نصيبٌ امتلأ يُقال عنه «تحقّق من اتصالك»', 'file', '} else if (uploadQuotaReached(error)) {', '} else if (false as boolean) {', ['full']);
    await breakIt('والنموذجُ لا يقول إلا الحجمَ والصيغة', 'form', "storageService.lastBlockReason !== null && storageService.lastBlockReason !== 'timeout'", "storageService.lastBlockReason === 'too_big' || storageService.lastBlockReason === 'bad_type'", ['said']);
    await breakIt('والمهلةُ لا تُسأل', 'file', "why !== null && why !== 'timeout'", 'why !== null', ['slow']);
    await breakIt('السؤالُ بالعربيّة لقارئ الإنجليزيّة', 'file', 'if (!await ask(isRTL\n', 'if (!await ask(true\n', ['stop']);
    await breakIt('والزرّان «موافق» و«إلغاء»', 'file', '?`, retryPhotoLabels(isRTL))) return null;', '?`, undefined as any)) return null;', ['again', 'stop']);
    await breakIt('القديمةُ تُرفع بنوعٍ آخر', 'file', "'photo.jpg', { type: m[1] }", "'photo.jpg', { type: 'image/jpeg' }", ['inline']);
    await breakIt('وما تعذّر رفعُه يُحذف من العرض', 'file', 'out.push(url || src);', 'if (url) out.push(url);', ['inline']);
    await breakIt('النموذجُ يحفظ ما فيه كما هو', 'form', 'images: await storageService.uploadInlineImages(images),', 'images,', ['form']);
    check('ولكلّ فحصٍ كسرتُه', Object.keys(NAMES).every((k) => broken.has(k)), Object.keys(NAMES).filter((k) => !broken.has(k)).join(' '));

    console.log(`\n${failed ? '❌' : '✅'} صورةُ المنتج: ${passed} نجح · ${failed} فشل`);
    process.exitCode = failed ? 1 : 0;
})().catch((e) => { console.error('❌', e); process.exitCode = 1; });
