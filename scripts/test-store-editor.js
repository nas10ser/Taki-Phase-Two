#!/usr/bin/env node
/**
 * محرّرُ صفحة المتجر بالتنفيذ — `src/pages/StoreDetails.tsx` نفسُه يُرسم ويُضغط (v17.32 · المراجعة الثالثة)
 * ═══════════════════════════════════════════════════════════════════════════
 * أصلحت v17.32 في المحرّر ما وجدته المراجعةُ الثالثة (SCR-1..4 · STA-1 · TST-2)، وكان ما يحرسه مراسيَ نصّيّة
 * (⑤ في `test-account-screens.js`) لا تُشغّل الشاشة: ترى السطرَ ولا ترى ما يفعله عند الضغط.
 * هنا تُترجَم الشاشةُ بـ`transpileModule` وتُرسم بـReact المصغَّر (`lib/miniReact.js`)، وتُطلَق معالجاتُها الحقيقيّة —
 * زرُّ التعديل · الحقول · «حفظ البيانات» · الشعار — فوق الخادم المزيَّف (`lib/profileHarness.js`)، ويُقاس ما كُتب وما قيل:
 *   ①  SCR-3 · SEG32-5 حقلُ التواصل يُبقي الأرقامَ و«+» واحدةً في أوّله (والعربيّةُ تُقرأ) ونوعُه `tel`.
 *   ②  SCR-3 رقمٌ غيرُ صالح (رقمان متلاصقان · ناقص) يُرفض برسالته قبل أيّ كتابة.
 *   ③  SCR-3 «+966 50 …» يُحفظ «05…» عبر `updateProfile(…, رقمُ المتجر)`.
 *   ④⑤ SCR-2 المحوُ يُسأل عنه بنصّ «حسابي»: «لا» ⇒ لا شيء · «نعم» ⇒ يُمحى برسالةٍ تقول ذلك.
 *   ⑥  TST-2 الرقمُ الضريبيّ يُكتب إن غيّره التاجرُ وحده، وغيرُ الصالح يُرفض قبل أيّ كتابة.
 *   ⑦  SCR-1 أثناء الحفظ لا يُغلَق المحرّرُ ولا يُفتح ولا يبدأ حفظٌ ثانٍ، ورسالةٌ واحدة.
 *   ⑧  STA-1 تبدُّلُ الحساب أثناء الحفظ يوقفه برسالةٍ واحدة ويُغلق المحرّر — وبلا حفظٍ كذلك.
 *   ⑨  SCR-4 نبذةٌ قديمةٌ لم تُمسّ لا تمنع الحفظ، والمعدَّلةُ بادّعاءٍ سعريٍّ تُمنع قبل أيّ كتابة.
 *   ⑩  الشعار: حسابٌ تبدّل أثناء الرفع لا يُكتب الشعارُ في بطاقته · وحفظٌ ينجح أثناء الرفع لا يُسقطه (SEG32-1) ولا يُعيده
 *      الشعارُ إلى ما قبله (SEG32-6).
 *   ⑪  سقفُ الانتظار: بطاقةٌ لا تُجيب ⇒ رسالةُ التأخّر عند `PROFILE_WRITE_TIMEOUT_MS` بالضبط، والزرُّ يعود.
 *   ⑫  رفضُ القاعدة للادّعاء (`PRICE_CLAIM_NOT_ALLOWED`) يُقال برسالته، والمحرّرُ يبقى مفتوحاً.
 *   ⑬  SEG32-6 ما حُفظ تعرضه الصفحةُ ويُفتح به المحرّرُ التالي كما أعادته القاعدة — والعنوانُ (لا يصله تحديثٌ لحظيّ)
 *      كذلك ولو مُحي — فلا يُعيد الحفظُ التالي القديمَ فوق الجديد.
 *   ⑭–㉟ v17.32 (المراجعة الرابعة: AUD-STORECARD-1/2 · TQ-2/3/8 · CONTACT-1/2 — والخامسة: STORE-*) — النبذةُ والعنوانُ يُرسلان إن غيّرهما
 *      التاجرُ وحده، والعنوانُ لا يُفتح على بديلٍ فارغ (`?edit=1` ينتظر الحمولة ولا يُعيد فتحَ محرّرٍ فُتح باليد · مقفلٌ ما لم يُعرف وسببُه
 *      سطرٌ تحته · يُملأ حين يصل ولا يمسّ ما كُتب)، ويُرسل ما كان لحظةَ الضغط، وما يُعرض بعد الحفظ صفُّ القاعدة (وبلا صفٍّ: ما أُرسل مقصوصاً
 *      بالمحارف كما تقصّه) ولا يُكتب في صفّ متجرٍ آخر · ورقمُ النبذة الافتراضيّة معزولُ الاتّجاه · ورقمُ الفرع لا يُرسل ولا يُعكس ما لم يُمسّ.
 *   ㊱㊲ والسادسة (VS-*): يُرسل ما كان لحظةَ الضغط ولو وصلت الحمولةُ وسؤالُ المحو مفتوح · ورقمُ التواصل يُملأ حين يصل ملفُّ المتجر بعد الفتح
 *      إن لم يُمسّ · ورقمُ الفرع (أرقامٌ عربيّةٌ ومسافتان) يُعرض كما تخزّنه القاعدة · وسطرُ سبب العنوان يُرى كاملاً (لا يُخفى ولا يُقصّ).
 * حقيقيٌّ هنا: الشاشة · `withTimeout`/`TimeoutError` (`helpers.ts` — ساعتُه وحدها مزيَّفة فيُقاس السقفُ بلا انتظار) · `profileWrite.ts` ·
 * `profileWrites.ts` (`updateProfile` بحارسه) · `accountEdit.ts` · `priceClaim.ts` · `saudiVat.ts` · `useStoreTaxFields.ts` ·
 * `useStoreCardFields.ts` · `useStorePage.ts` (الحمولةُ و`patchOwner` — TQ-2) · `StoreBranchRow.tsx`.
 * ومزيَّف: الخادم — `merchant_set_store_card` كالحيّ حرفاً (TQ-8: `btrim` للمسافة وحدها · `left` بالمحارف · الفراغُ NULL · الوسيطُ NULL
 * يُبقي عمودَه · بلا سقفٍ للشعار · ويُعيد الصفّ)، و`taki_store_page` يُحسب لحظةَ وصول الطلب (RLS: صفُّك أو الأدمن) · ذاكرةُ الجلسة · المكوّناتُ العرضيّة.
 * 🪤 ولكلّ سطرٍ غيّرته المراجعةُ الرابعة كسرةٌ «دقيقة» (`kx`): تُشغَّل تحتها السيناريوهاتُ كلُّها، ويسقط ما سُمّي بعينه ولا شيءَ غيرُه، ولسببه.
 * 🪤 النقرةُ كنقرة المتصفّح: زرٌّ `disabled` لا يُطلق معالجَه. وما يُطلق المعالجَ متجاوزاً ذلك (مقبضٌ من رسمٍ سابق)
 *    يُسمّى في الفحص، فهو يختبر الحارسَ الثاني (`savingRef`) لا الأوّل.
 * ولكلّ فحصٍ كسرةٌ تُحقن في المصدر الحقيقيّ (مرساةٌ فريدةٌ أو يتوقّف، والحقنُ مَعدود) ويجب أن يسقط لسببه.
 */
const { settle, clone, same } = require('./lib/profileHarness');
const {
    SD, PW, ACC, HELPERS, PC, SP, HK, ROW, OLD_BIO, OLD_ADDRESS, B_ADDRESS, BRANCH_800, ADDR_EXAMPLE, ADDR_LOADING, ADDR_FAILED, ADDR_REASON_ID,
    makeWorld, nodes, textOf, headerToggle, saveBtn, phoneInput, bioInput, addressInput, vatInput, avatarInput, overlay, click, typeIn,
    cardCalls, addrState, inLang, ready, openEditor, opened, save, sent, none,
} = require('./lib/storeEditorHarness');

const NEW_ADDRESS = 'الدمام — حي الشاطئ';
const NEW_BIO = 'قهوةٌ مختصّةٌ تُحمَّص يومياً.';
const CLAIM_BIO = 'خصم ٥٠٪ على كلّ المنتجات';
/** النبذةُ الافتراضيّة التي حفظها الموقعُ قبل v14.72 لتجّارٍ لم يكتبوا نبذة (`review3/screens/claim-legacy-bio.js`). */
const LEGACY_BIO = 'متخصصون في تقديم أفضل المنتجات والعروض الحصرية. نفخر بخدمتكم وتوفير تجربة تسوق استثنائية وبأسعار مجنونة وحصرية في تاكي.\n\nللتواصل الجوال: ';
/** نبذةٌ يمرّرها حارسُ الواجهة ويرفضها الخادمُ المزيَّف بتلميح الادّعاء (حارسُ القاعدة أوسع). */
const SERVER_ONLY_CLAIM = 'قهوةٌ مختصّةٌ بأسعارٍ لا تُنافَس';
const VALID_VAT = '310123456700003';
const LOGO_URL = 'https://api.takisa.net/storage/v1/object/public/deals/A/logo.jpg';
const SAVED = '✅ تم حفظ التعديلات';
const ERASED = '✅ تم حفظ التعديلات، وحُذف رقم التواصل من صفحة متجرك.';
const VAT_BAD = '⚠️ الرقم الضريبي غير صحيح — صحّحه أو اتركه فارغاً.';
const X_ADDRESS = 'الخبر — حي الراكة';          // عنوانٌ كتبه جهازٌ آخر بعد فتح الصفحة
const OTHER_BIO = 'نبذةٌ كتبها جهازٌ آخر.';
/** TQ-3/TQ-8 — ما يختلف فيه صفُّ القاعدة عن تقليم المتصفّح: `left` تعدّ المحارفَ (٥٠٠ وجهٍ لا ٢٥٠) و`btrim` لا تمسّ السطرَ الجديد.
 *  STORE-TEST-FALLBACK-ADDR-CAP — والعنوانُ فوق سقفه (١ + ١٩ + ٣٠٠ = ٣٢٠ محرفاً بعد التقليم) فيُقصّ عند ٣٠٠ بالمحارف: يبقى السطرُ في أوّله
 *  و٢٨٠ وجهاً، لا نصفُ وجهٍ عند ٣٠٠ وحدة UTF-16 — وهو ما يُعكس بلا صفٍّ (`cardText`)، فسقفٌ آخرُ يُرى (`ADDR_CAP_500`). */
const F_BIO = '  ' + '\u{1F600}'.repeat(600);
const F_ADDRESS = '  \nالرياض — حي الملقا ' + '\u{1F600}'.repeat(300) + '  ';
const F_BIO_ROW = '\u{1F600}'.repeat(500);
const F_ADDRESS_ROW = '\nالرياض — حي الملقا ' + '\u{1F600}'.repeat(280);

/* ═════════════════════════ السيناريوهات ═════════════════════════ */
/** حقلُ العنوان معروفاً: قيمتُه، يُكتب فيه، ومثالُه — بلا سطر سببٍ ولا ربط. */
const known = (f, value) => !!f && f.value === value && !f.disabled && f.placeholder === ADDR_EXAMPLE && f.reason === null && f.describedBy === undefined
    && f.busy === false && f.opacity === 1;
/** وما لم يُعرف: فارغٌ مقفلٌ خافتٌ بلا مثال، وسببُه (`reason`) سطرٌ تحته مربوطٌ به (`aria-describedby`) يُرى كاملاً (`flaws`) — و`busy`: يُحمَّل. */
const locked = (f, reason, busy) => !!f && f.value === '' && f.disabled && f.placeholder === undefined && f.reason === reason
    && f.describedBy === ADDR_REASON_ID && same(f.flaws, []) && f.busy === busy && f.opacity === 0.6;
/** ① حقلُ التواصل. */
const contactField = async (M) => {
    const w = await opened(M);
    const typed = typeIn(w, phoneInput, '+966 50 123 4567');
    const latin = phoneInput(w.tree).props.value;
    typeIn(w, phoneInput, '٠٥٠١٢٣٤٥٦٧');
    return { typed, latin, arabic: phoneInput(w.tree).props.value, type: phoneInput(w.tree).props.type };
};
const fieldOk = (o) => o.typed === true && o.latin === '+966501234567' && o.arabic === '0501234567' && o.type === 'tel';

/** ② رقمٌ غيرُ صالح ومعه تعديلاتٌ صالحة (نبذة · رقمٌ ضريبيّ) — فـ«لا كتابة» تعني شيئاً. */
const invalidContact = async (M) => {
    const out = {};
    for (const [key, raw] of [['joined', '05012345670501234567'], ['short', '0501']]) {
        const w = makeWorld(M);
        await openEditor(w);
        typeIn(w, phoneInput, raw);
        typeIn(w, bioInput, NEW_BIO);
        typeIn(w, vatInput, VALID_VAT);
        await save(w);
        out[key] = { alerts: w.alerts, sent: sent(w), open: !!saveBtn(w.tree) };
    }
    return out;
};
const invalidOk = (o, T) => ['joined', 'short'].every((k) => same(o[k].alerts, [T.invalid]) && none(o[k].sent) && o[k].open);

/** ③ «+966 50 123 4567» ⇒ «0501234567» لمتجر الصفحة. */
const canonical = async (M) => {
    const w = await opened(M);
    typeIn(w, phoneInput, '+966 50 123 4567');
    await save(w);
    return { upd: w.updCalls, row: w.srv.rows.A.contact_phone, mirror: w.ctx.storeProfiles.A.contactPhone, alerts: w.alerts, open: !!saveBtn(w.tree) };
};
const canonicalOk = (o) => same(o.upd, [{ data: { contactPhone: '0501234567' }, expectId: 'A', argc: 2 }])
    && o.row === '0501234567' && o.mirror === '0501234567' && same(o.alerts, [SAVED]) && !o.open;

/** ④⑤ محوُ رقمٍ قائم: يُسأل، ويُجاب بـ`answer`. */
const erase = async (M, answer) => {
    const w = await opened(M);
    typeIn(w, phoneInput, '');
    await save(w);
    const asked = w.confirms.slice();
    const alertsWhileAsking = w.alerts.length;
    w.answer(answer);
    await settle();
    w.render();
    const b = saveBtn(w.tree);
    return { asked, alertsWhileAsking, upd: w.updCalls, sent: sent(w), alerts: w.alerts, open: !!b, saveEnabled: b ? !b.props.disabled : null,
        row: w.srv.rows.A.contact_phone, mirror: w.ctx.storeProfiles.A.contactPhone };
};
const eraseNoOk = (o, T) => same(o.asked, [T.eraseConfirm]) && none(o.sent) && o.alerts.length === 0 && o.open
    && o.saveEnabled === true && o.row === '0551112222';
const eraseYesOk = (o, T) => same(o.asked, [T.eraseConfirm]) && o.alertsWhileAsking === 0
    && same(o.upd, [{ data: { contactPhone: '' }, expectId: 'A', argc: 2 }]) && o.row === '' && o.mirror === ''
    && same(o.alerts, [ERASED]) && !o.open;

/** ⑥أ تاجرٌ لم يُجب عن الضريبة (لا رقمَ ولا وضع): حفظُ النبذة لا يكتب عنه «غيرُ مسجّل». */
const vatUntouched = async (M) => {
    const w = await opened(M);
    const field = vatInput(w.tree).props.value;
    typeIn(w, bioInput, NEW_BIO);
    await save(w);
    return { field, vat: w.vatCalls, storeRows: w.srv.writes().filter((x) => x.table === 'store_profiles').length,
        status: w.srv.stores.A.vat_status, alerts: w.alerts, cards: cardCalls(w).length };
};
const untouchedOk = (o) => o.field === '' && o.vat.length === 0 && o.storeRows === 0 && o.status === null && same(o.alerts, [SAVED]) && o.cards === 1;

/** ⑥ب رقمٌ ضريبيٌّ كُتب: نداءٌ واحد بالرقم. */
const vatTyped = async (M) => {
    const w = await opened(M);
    typeIn(w, vatInput, VALID_VAT);
    await save(w);
    return { vat: w.vatCalls, store: clone(w.srv.stores.A), alerts: w.alerts };
};
const typedOk = (o) => same(o.vat, [['A', VALID_VAT]]) && o.store.vat_number === VALID_VAT && o.store.vat_status === 'registered' && same(o.alerts, [SAVED]);

/** ⑥ج رقمٌ ضريبيٌّ ناقص ومعه رقمُ تواصلٍ ونبذةٌ صالحان. */
const vatInvalid = async (M) => {
    const w = await opened(M);
    typeIn(w, vatInput, '310');
    typeIn(w, phoneInput, '0501234567');
    typeIn(w, bioInput, NEW_BIO);
    await save(w);
    return { alerts: w.alerts, sent: sent(w), open: !!saveBtn(w.tree) };
};
const vatInvalidOk = (o) => same(o.alerts, [VAT_BAD]) && none(o.sent) && o.open;

/** ⑦أ حفظٌ معلَّق (البطاقةُ لم تُجب): زرّا التعديل والحفظ معطَّلان، ومقبضُ حفظٍ من رسمٍ سابق لا يبدأ حفظاً ثانياً. */
const pendingSave = async (M) => {
    const w = await opened(M);
    typeIn(w, bioInput, NEW_BIO);
    const staleSave = saveBtn(w.tree).props.onClick;
    w.cardModes.push('hold');
    await save(w);
    const hdr = headerToggle(w.tree), sv = saveBtn(w.tree);
    const o = { cards0: cardCalls(w).length, headerDisabled: hdr.props.disabled === true, saveDisabled: sv.props.disabled === true, saveLabel: textOf(sv) };
    o.domClick = click(hdr);
    await settle(); w.render();
    o.openAfterDomClick = !!saveBtn(w.tree);
    staleSave({});
    await settle(); w.render();
    o.cardsAfterStale = cardCalls(w).length;
    o.alertsBeforeRelease = w.alerts.length;
    w.releaseCards();
    await settle(); w.render();
    o.alerts = w.alerts.slice();
    o.closedAfter = !saveBtn(w.tree);
    const h2 = headerToggle(w.tree);
    o.headerAfter = { disabled: h2.props.disabled, label: textOf(h2) };
    return o;
};
const pendingOk = (o) => o.cards0 === 1 && o.headerDisabled && o.saveDisabled && o.saveLabel === 'جاري الحفظ…' && o.domClick === false
    && o.openAfterDomClick && o.cardsAfterStale === 1 && o.alertsBeforeRelease === 0 && same(o.alerts, [SAVED]) && o.closedAfter
    && o.headerAfter.disabled === false && o.headerAfter.label === 'تعديل البروفايل';

/** ⑦ب والحفظُ معلَّق يُغلَق المحرّرُ بتبدّل الحساب ثمّ يعود: لا يُفتح بالزرّ — ولا بمقبضٍ يتجاوز `disabled`. */
const openWhileSaving = async (M) => {
    const w = await opened(M);
    typeIn(w, bioInput, NEW_BIO);
    w.cardModes.push('hold');
    await save(w);
    w.switchAuth('B'); w.renderAs('B');
    w.switchAuth('A'); w.renderAs('A');
    const hdr = headerToggle(w.tree);
    const o = { label: textOf(hdr), disabled: hdr.props.disabled === true, closed: !saveBtn(w.tree) };
    o.domClick = click(hdr);
    await settle(); w.render();
    o.openedByDom = !!saveBtn(w.tree);
    headerToggle(w.tree).props.onClick({});
    await settle(); w.render();
    o.openedByBypass = !!saveBtn(w.tree);
    w.releaseCards();
    await settle(); w.render();
    o.alerts = w.alerts.slice();
    o.closedAfter = !saveBtn(w.tree);
    o.headerEnabled = headerToggle(w.tree).props.disabled === false;
    click(headerToggle(w.tree));
    await settle(); w.render();
    o.reopened = !!saveBtn(w.tree);
    return o;
};
const openWhileOk = (o) => o.label === 'تعديل البروفايل' && o.disabled && o.closed && o.domClick === false && !o.openedByDom
    && !o.openedByBypass && same(o.alerts, [SAVED]) && o.closedAfter && o.headerEnabled && o.reopened;

/** ⑧أ يتبدّل الحسابُ والرقمُ الضريبيُّ في الطريق (رقمٌ ونبذةٌ ينتظران دورهما). */
const switchMidSave = async (M) => {
    const w = await opened(M);
    typeIn(w, vatInput, VALID_VAT);
    typeIn(w, phoneInput, '0501234567');
    typeIn(w, bioInput, NEW_BIO);
    w.srv.hold = true;
    await save(w);
    const held = w.srv.held.length;
    w.switchAuth('B');          // مستمعُ الدخول: ذاكرةُ الجلسة والتوكن
    w.renderAs('B');            // ثمّ تتبعها الشاشة
    const closedAtOnce = !saveBtn(w.tree) && !phoneInput(w.tree);
    w.srv.hold = false;
    w.srv.release();
    await settle(); w.render();
    const o = { held, closedAtOnce, upd: w.updCalls.length, userRows: w.srv.writes().filter((x) => x.table === 'users').length,
        cards: cardCalls(w).length, alerts: w.alerts.slice(), rowB: clone(w.srv.rows.B), vatA: w.srv.stores.A.vat_number };
    w.switchAuth('A'); w.renderAs('A');
    o.closedOnReturn = !saveBtn(w.tree);
    return o;
};
const midSaveOk = (o, T) => o.held === 1 && o.closedAtOnce && o.upd === 0 && o.userRows === 0 && o.cards === 0
    && same(o.alerts, ['⚠️ ' + T.accountChanged]) && o.rowB.contact_phone === '0500000022' && o.rowB.bio === ''
    && o.vatA === VALID_VAT && o.closedOnReturn;

/** ⑧ب يتبدّل الحسابُ أثناء تحميل `supabaseClient` للبطاقة — بعد `go()` وقبل النداء. */
const switchAtImport = async (M) => {
    const w = await opened(M);
    typeIn(w, bioInput, NEW_BIO);
    w.importHook = () => w.switchAuth('B');
    await save(w);
    w.renderAs('B');
    return { fired: w.importHookFired, cards: cardCalls(w), alerts: w.alerts.slice(), closed: !saveBtn(w.tree) && !bioInput(w.tree), rowB: clone(w.srv.rows.B) };
};
const atImportOk = (o, T) => o.fired === 1 && o.cards.length === 0 && same(o.alerts, ['⚠️ ' + T.accountChanged]) && o.closed && o.rowB.bio === '';

/** ⑧ج المحرّرُ مفتوحٌ بلا حفظ، ويتبدّل الحسابُ ثمّ يعود: لا يعود المحرّرُ بما كُتب فيه لمتجرٍ آخر. */
const idleSwitch = async (M) => {
    const w = await opened(M);
    typeIn(w, bioInput, NEW_BIO);
    w.switchAuth('B'); w.renderAs('B');
    const asB = { editor: !!saveBtn(w.tree) || !!bioInput(w.tree), header: !!headerToggle(w.tree) };
    w.switchAuth('A'); w.renderAs('A');
    const hdr = headerToggle(w.tree);
    return { asB, editorBack: !!saveBtn(w.tree), header: hdr ? textOf(hdr) : null, alerts: w.alerts.slice(), sent: sent(w) };
};
const idleOk = (o) => !o.asB.editor && !o.asB.header && !o.editorBack && o.header === 'تعديل البروفايل' && o.alerts.length === 0 && none(o.sent);

/** ⑨أ النبذةُ الافتراضيّة القديمة (فيها «توفير») لم يمسّها: رقمٌ ضريبيٌّ ورقمُ تواصلٍ يُحفظان. */
const legacyBio = async (M) => {
    const w = await opened(M, { bio: LEGACY_BIO });
    const field = bioInput(w.tree).props.value;
    typeIn(w, vatInput, VALID_VAT);
    typeIn(w, phoneInput, '0501234567');
    await save(w);
    return { field, alerts: w.alerts, sent: sent(w), bios: cardCalls(w).map((c) => c.args.p_bio), open: !!saveBtn(w.tree) };
};
const legacyOk = (o, T) => T.legacyFlagged && o.field === LEGACY_BIO && same(o.alerts, [SAVED]) && o.sent.vat === 1 && o.sent.upd === 1
    && same(o.bios, []) && !o.open;

/** ⑨ب نبذةٌ عُدّلت بادّعاءٍ سعريّ ومعها تعديلاتٌ صالحة: تُمنع قبل أيّ كتابة. */
const claimBio = async (M) => {
    const w = await opened(M);
    typeIn(w, bioInput, CLAIM_BIO);
    typeIn(w, vatInput, VALID_VAT);
    typeIn(w, phoneInput, '0501234567');
    await save(w);
    return { alerts: w.alerts, sent: sent(w), open: !!saveBtn(w.tree) };
};
const claimOk = (o, T) => same(o.alerts, [T.claim]) && none(o.sent) && o.open;

/** ⑩ الشعار: `mode` = ما يقع أثناء الرفع ('' · 'full' · 'memory' · 'return'). */
const avatar = async (M, mode) => {
    const w = await opened(M);
    avatarInput(w.tree).props.onChange({ target: { files: [{ name: 'logo.jpg', type: 'image/jpeg', size: 2048 }] } });
    await settle(); w.render();
    const o = { uploads: w.storage.uploads.length, opts: w.storage.uploads[0] && clone(w.storage.uploads[0].o), overlay: overlay(w.tree) };
    if (mode === 'full') { w.switchAuth('B'); w.renderAs('B'); }
    if (mode === 'memory') w.switchAuth('B');                          // الشاشةُ لم تتبع بعد
    if (mode === 'return') { w.switchAuth('B'); w.renderAs('B'); w.switchAuth('A'); w.renderAs('A'); }
    if (w.storage.uploads[0]) w.storage.uploads[0].resolve(LOGO_URL);
    await settle(); w.render();
    return Object.assign(o, { cards: cardCalls(w), alerts: w.alerts.slice(), storeUpdates: w.storeUpdates.length, gaps: w.gaps,
        rowA: w.srv.rows.A.avatar_url, rowB: w.srv.rows.B.avatar_url, overlayAfter: overlay(w.tree) });
};
const avatarCtlOk = (o) => o.uploads === 1 && o.opts && o.opts.thumb === false && o.overlay && o.cards.length === 1 && o.cards[0].sess === 'A'
    && same(o.cards[0].args, { p_avatar_url: LOGO_URL }) && o.alerts.length === 0 && o.storeUpdates === 1 && o.gaps === 1
    && o.rowA === LOGO_URL && !o.overlayAfter;
const avatarStopOk = (o, T) => o.uploads === 1 && o.cards.length === 0 && same(o.alerts, ['⚠️ ' + T.accountChanged]) && o.storeUpdates === 0
    && o.gaps === 0 && o.rowA === null && o.rowB === null && !o.overlayAfter;

/** ⑩د حفظٌ ينجح أثناء رفع الشعار: يُغلق المحرّرَ والحسابُ هو هو — فيُكتب الشعارُ (SEG32-1) ولا يُعيد ما حُفظ (SEG32-6). */
const saveDuringUpload = async (M) => {
    const w = await opened(M);
    avatarInput(w.tree).props.onChange({ target: { files: [{ name: 'logo.jpg', type: 'image/jpeg', size: 2048 }] } });
    await settle(); w.render();
    typeIn(w, bioInput, NEW_BIO);
    await save(w);
    const closed = !saveBtn(w.tree);
    if (w.storage.uploads[0]) w.storage.uploads[0].resolve(LOGO_URL);
    await settle(); w.render();
    const sp = w.ctx.storeProfiles.A;
    return { closed, cards: cardCalls(w).map((c) => [c.sess, Object.keys(c.args).sort()]), alerts: w.alerts.slice(),
        page: { bio: sp.bio, avatar: sp.avatar_url, contact: sp.contactPhone },
        row: { bio: w.srv.rows.A.bio, avatar: w.srv.rows.A.avatar_url }, overlayAfter: overlay(w.tree) };
};
const saveDuringOk = (o) => o.closed && same(o.cards, [['A', ['p_address', 'p_bio']], ['A', ['p_avatar_url']]]) && same(o.alerts, [SAVED])
    && o.page.bio === NEW_BIO && o.page.avatar === LOGO_URL && o.page.contact === '0551112222'
    && o.row.bio === NEW_BIO && o.row.avatar === LOGO_URL && !o.overlayAfter;

/**
 * ⑬أ ما حُفظ يبقى: نبذةٌ وعنوانٌ جديدان بمسافاتٍ تُقلّمها القاعدة، ثمّ فتحٌ ثانٍ يُحفظ فيه رقمُ التواصل وحده (فلا بطاقة).
 * `noData`: القاعدةُ تكتب ولا تُعيد الصفّ (⑬ج) — فيُعكس ما أُرسل مطبَّعاً كما تطبّعه.
 */
const keptAfterSave = async (M, noData) => {
    const w = makeWorld(M);
    await ready(w);
    const before = textOf(w.tree).includes(OLD_ADDRESS);
    await openEditor(w);
    typeIn(w, bioInput, NEW_BIO + '  ');
    typeIn(w, addressInput, '  ' + NEW_ADDRESS + ' ');
    if (noData) w.cardModes.push('nodata');
    await save(w);
    const shown = textOf(w.tree);
    const first = { alerts: w.alerts.slice(), pageBio: w.ctx.storeProfiles.A.bio, shownNew: shown.includes(NEW_ADDRESS), shownOld: shown.includes(OLD_ADDRESS) };
    await openEditor(w);
    const reopened = { bio: bioInput(w.tree).props.value, address: addressInput(w.tree).props.value };
    typeIn(w, phoneInput, '0501234567');
    await save(w);
    return { before, first, reopened, cards: cardCalls(w).map((c) => c.args), row: { bio: w.srv.rows.A.bio, address: w.srv.rows.A.address },
        alerts: w.alerts.slice() };
};
const keptOk = (o) => o.before && same(o.first.alerts, [SAVED]) && o.first.pageBio === NEW_BIO && o.first.shownNew && !o.first.shownOld
    && o.reopened.bio === NEW_BIO && o.reopened.address === NEW_ADDRESS
    && same(o.cards, [{ p_bio: NEW_BIO + '  ', p_address: '  ' + NEW_ADDRESS + ' ' }])
    && o.row.bio === NEW_BIO && o.row.address === NEW_ADDRESS && same(o.alerts, [SAVED, SAVED]);

/** ⑬ب عنوانٌ مُحي يبقى ممحوّاً: لا تعود الصفحةُ إلى عنوانها القديم، ولا يُعيده الحفظُ التالي. */
const erasedAddress = async (M) => {
    const w = makeWorld(M);
    await ready(w);
    const before = textOf(w.tree).includes(OLD_ADDRESS);
    await openEditor(w);
    typeIn(w, addressInput, '');
    await save(w);
    const shownOld = textOf(w.tree).includes(OLD_ADDRESS);
    await openEditor(w);
    const reopened = addressInput(w.tree).props.value;
    typeIn(w, bioInput, NEW_BIO);
    await save(w);
    return { before, shownOld, reopened, cards: cardCalls(w).map((c) => c.args.p_address), row: w.srv.rows.A.address, alerts: w.alerts.slice() };
};
const erasedOk = (o) => o.before && !o.shownOld && o.reopened === '' && same(o.cards, ['', null]) && o.row === null && same(o.alerts, [SAVED, SAVED]);

/** ⑪ البطاقةُ لا تُجيب أبداً: الساعةُ تُقدَّم إلى السقف بالضبط، ثمّ يُعاد الحفظ. */
const timeoutFlow = async (M, T) => {
    const w = await opened(M);
    typeIn(w, bioInput, NEW_BIO);
    w.cardModes.push('hang');
    await save(w);
    const pending = w.clock.pending();
    await w.clock.advance(T.limit - 1); w.render();
    const sv = saveBtn(w.tree);
    const early = { alerts: w.alerts.length, saving: !!sv && sv.props.disabled === true };
    await w.clock.advance(1); w.render();
    const alerts = w.alerts.slice();
    const b = saveBtn(w.tree);
    const after = { open: !!b, enabled: !!b && !b.props.disabled, label: b ? textOf(b) : null };
    const retried = click(b);
    await settle(); w.render();
    return { pending, early, alerts, after, retried, cards: cardCalls(w).length, final: w.alerts.slice() };
};
const timeoutOk = (o, T) => T.timeout !== T.conn && same(o.pending, [T.limit]) && o.early.alerts === 0 && o.early.saving
    && same(o.alerts, ['⚠️ ' + T.timeout]) && o.after.open && o.after.enabled && o.after.label === 'حفظ البيانات' && o.retried
    && o.cards === 2 && same(o.final, ['⚠️ ' + T.timeout, SAVED]);

/** ⑫ القاعدةُ ترفض النبذةَ بتلميح الادّعاء. */
const hintFlow = async (M) => {
    const w = await opened(M);
    typeIn(w, bioInput, SERVER_ONLY_CLAIM);
    w.cardModes.push({ error: { code: 'P0001', message: 'price claim not allowed', details: null, hint: 'PRICE_CLAIM_NOT_ALLOWED' } });
    await save(w);
    const field = bioInput(w.tree);
    return { alerts: w.alerts, open: !!saveBtn(w.tree), field: field ? field.props.value : null, cards: cardCalls(w).length };
};
const hintOk = (o, T) => T.serverOnlyPasses && same(o.alerts, [T.claim]) && o.open && o.field === SERVER_ONLY_CLAIM && o.cards === 1;

/* ═══════ v17.32 · المراجعة الرابعة (AUD-STORECARD-1/2 · TQ-2/3/8 · CONTACT-1/2) — `useStorePage` الحقيقيّ تحت الشاشة ═══════ */
/** ⑭ (a) `?edit=1`: يُفتح بعد الحمولة لا قبلها وعلى عنوانها — ثمّ شعارٌ وحفظٌ بلا كتابة: لا يُرسل العنوانُ ولا يُمحى. */
const edit1Logo = async (M) => {
    const w = makeWorld(M, { search: '?edit=1', pageModes: ['hold'] });
    await ready(w);
    const openBefore = !!saveBtn(w.tree);
    w.releasePages(); await ready(w);
    await settle(); w.render();
    const field = addrState(w);
    if (!saveBtn(w.tree)) return { openBefore, opened: false };
    avatarInput(w.tree).props.onChange({ target: { files: [{ name: 'logo.jpg', type: 'image/jpeg', size: 2048 }] } });
    await settle(); w.render();
    w.storage.uploads[0].resolve(LOGO_URL); await settle(); w.render();
    await save(w);
    return { openBefore, field, cards: cardCalls(w).map((c) => c.args), alerts: w.alerts.slice(), open: !!saveBtn(w.tree), row: w.srv.rows.A.address };
};
const edit1LogoOk = (o) => !o.openBefore && o.opened !== false && known(o.field, OLD_ADDRESS)
    && same(o.cards, [{ p_avatar_url: LOGO_URL }]) && same(o.alerts, [SAVED]) && !o.open && o.row === OLD_ADDRESS;

/** ⑮ (b) `?edit=1` ثمّ النبذةُ وحدها: العنوانُ لا يُرسل ويبقى في الصفّ. */
const edit1Bio = async (M) => {
    const w = makeWorld(M, { search: '?edit=1' });
    await ready(w);
    await settle(); w.render();
    const opened = !!saveBtn(w.tree);
    if (!opened) return { opened };
    typeIn(w, bioInput, NEW_BIO);
    await save(w);
    return { opened, cards: cardCalls(w).map((c) => c.args), alerts: w.alerts.slice(), row: { bio: w.srv.rows.A.bio, address: w.srv.rows.A.address } };
};
const edit1BioOk = (o) => o.opened && same(o.cards, [{ p_bio: NEW_BIO, p_address: null }]) && same(o.alerts, [SAVED])
    && o.row.bio === NEW_BIO && o.row.address === OLD_ADDRESS;

/** ⑯ (c) الحمولةُ تعذّرت: حقلُ العنوان مقفلٌ وسطرٌ تحته يقول لماذا (بالعربيّة والإنجليزيّة)، وحفظُ رقم التواصل لا يمسّ العنوان. */
const payloadFailed = async (M) => {
    const w = await opened(M, { pageModes: ['fail'] });
    const field = addrState(w);
    const en = inLang(w, 'en', () => addrState(w));
    typeIn(w, phoneInput, '0501234567');
    await save(w);
    return { field, en, cards: cardCalls(w).length, alerts: w.alerts.slice(), row: w.srv.rows.A.address, contact: w.srv.rows.A.contact_phone };
};
const failedOk = (o) => locked(o.field, ADDR_FAILED[0], false) && locked(o.en, ADDR_FAILED[1], false)
    && o.cards === 0 && same(o.alerts, [SAVED]) && o.row === OLD_ADDRESS && o.contact === '0501234567';

/** ⑰ (d) فُتح المحرّرُ قبل الحمولة: العنوانُ مقفلٌ «يُحمَّل» ثمّ يُملأ حين تصل — والنبذةُ تتبع الدليلَ ما لم تُمسّ، ولا تتبعه بعد أن تُكتب. */
const lateLoad = async (M) => {
    const w = await opened(M, { pageModes: ['hold'] });
    const loading = addrState(w);
    const en = inLang(w, 'en', () => addrState(w));
    const dir = (b) => { const sp = w.ctx.storeProfiles; w.ctx.storeProfiles = { ...sp, A: { ...sp.A, bio: b } }; w.render(); };
    dir(OTHER_BIO);                                 // تحديثٌ لحظيٌّ للدليل والحقلُ لم يُمسّ
    const followed = bioInput(w.tree).props.value;
    typeIn(w, bioInput, NEW_BIO);
    dir(OLD_BIO);                                   // وبعد أن كتب
    const kept = bioInput(w.tree).props.value;
    w.releasePages(); await settle(); w.render();
    const landed = addrState(w);
    await save(w);
    return { loading, en, followed, kept, landed, cards: cardCalls(w).map((c) => c.args), alerts: w.alerts.slice(),
        row: { bio: w.srv.rows.A.bio, address: w.srv.rows.A.address } };
};
const lateOk = (o) => locked(o.loading, ADDR_LOADING[0], true) && locked(o.en, ADDR_LOADING[1], true) && o.followed === OTHER_BIO && o.kept === NEW_BIO
    && known(o.landed, OLD_ADDRESS) && same(o.cards, [{ p_bio: NEW_BIO, p_address: null }]) && same(o.alerts, [SAVED])
    && o.row.bio === NEW_BIO && o.row.address === OLD_ADDRESS;

/** ⑱ (d2) جهازٌ آخر غيّر العنوان، وحفظُ النبذة يعود بصفّه والتاجرُ يكتب عنواناً أثناءه: يبقى ما كتبه ويُحفظ في التالي، والصفحةُ تعرض الصفّ. */
const touchedKept = async (M) => {
    const w = await opened(M);
    w.srv.rows.A.address = X_ADDRESS;
    typeIn(w, bioInput, NEW_BIO);
    typeIn(w, phoneInput, '0501234567');
    w.srv.next.push({ on: 'update', kind: 'offline' });    // رقمُ التواصل يتعذّر فيبقى المحرّرُ مفتوحاً
    w.cardModes.push('hold');
    await save(w);
    typeIn(w, addressInput, NEW_ADDRESS);
    w.releaseCards(); await settle(); w.render();
    const mid = { field: addrState(w).value, header: textOf(w.tree).includes(X_ADDRESS), alerts: w.alerts.slice() };
    await save(w);
    return { mid, cards: cardCalls(w).map((c) => c.args), alerts: w.alerts.slice(), row: w.srv.rows.A.address, open: !!saveBtn(w.tree) };
};
const touchedOk = (o) => o.mid.field === NEW_ADDRESS && o.mid.header && o.mid.alerts.length === 1 && o.mid.alerts[0].startsWith('⚠️ رقم التواصل: ')
    && same(o.cards, [{ p_bio: NEW_BIO, p_address: null }, { p_bio: null, p_address: NEW_ADDRESS }]) && o.alerts.length === 2
    && o.alerts[1] === SAVED && o.row === NEW_ADDRESS && !o.open;

/** ⑲ (e) جهازٌ آخر غيّر العنوانَ بعد فتح الصفحة: حفظُ رقم التواصل وحده لا يُعيد القديم. */
const otherDevice = async (M) => {
    const w = await opened(M);
    w.srv.rows.A.address = X_ADDRESS;
    typeIn(w, phoneInput, '0501234567');
    await save(w);
    return { cards: cardCalls(w).length, alerts: w.alerts.slice(), row: w.srv.rows.A.address, contact: w.srv.rows.A.contact_phone };
};
const otherOk = (o) => o.cards === 0 && same(o.alerts, [SAVED]) && o.row === X_ADDRESS && o.contact === '0501234567';

/** ⑳ (e2) وغيّر النبذة: حفظُ العنوان وحده تعرض الصفحةُ بعده صفَّ القاعدة كلَّه (نبذةَ الجهاز الآخر)، والفتحُ التالي عليه بلا نداء. */
const otherDeviceBio = async (M) => {
    const w = await opened(M);
    w.srv.rows.A.bio = OTHER_BIO;
    typeIn(w, addressInput, NEW_ADDRESS);
    await save(w);
    const pageBio = w.ctx.storeProfiles.A.bio;
    await openEditor(w);
    const reopened = { bio: bioInput(w.tree).props.value, address: addrState(w).value };
    await save(w);
    return { pageBio, reopened, cards: cardCalls(w).map((c) => c.args), alerts: w.alerts.slice(), row: { bio: w.srv.rows.A.bio, address: w.srv.rows.A.address } };
};
const otherBioOk = (o) => o.pageBio === OTHER_BIO && o.reopened.bio === OTHER_BIO && o.reopened.address === NEW_ADDRESS
    && same(o.cards, [{ p_bio: null, p_address: NEW_ADDRESS }]) && same(o.alerts, [SAVED, SAVED]) && o.row.bio === OTHER_BIO && o.row.address === NEW_ADDRESS;

/** ㉑ (f) TQ-3: صفُّ القاعدة غيرُ تقليم المتصفّح — الصفحةُ والمحرّرُ التالي عليه، والحفظُ بعده بلا نداء. `noData`: وبلا صفٍّ (`cardText`). */
const storedRow = async (M, noData) => {
    const w = await opened(M);
    typeIn(w, bioInput, F_BIO);
    typeIn(w, addressInput, F_ADDRESS);
    if (noData) w.cardModes.push('nodata');
    await save(w);
    const pageBio = w.ctx.storeProfiles.A.bio;
    await openEditor(w);
    const reopened = { bio: bioInput(w.tree).props.value, address: addrState(w).value };
    await save(w);
    return { pageBio, reopened, cards: cardCalls(w).map((c) => c.args), alerts: w.alerts.slice(), row: { bio: w.srv.rows.A.bio, address: w.srv.rows.A.address } };
};
const storedOk = (o) => o.pageBio === F_BIO_ROW && o.reopened.bio === F_BIO_ROW && o.reopened.address === F_ADDRESS_ROW
    && same(o.cards, [{ p_bio: F_BIO, p_address: F_ADDRESS }]) && same(o.alerts, [SAVED, SAVED]) && o.row.bio === F_BIO_ROW && o.row.address === F_ADDRESS_ROW;

/** ㉒ (g) أدمنٌ يملك «أ» يحفظ عنوانَه وينتقل إلى «ب» قبل الجواب (نفسُ الشاشة): لا يُكتب في صفّ «ب» المعروض شيء. */
const adminNav = async (M) => {
    const w = await opened(M, { admin: true });
    typeIn(w, addressInput, NEW_ADDRESS);
    w.cardModes.push('hold');
    await save(w);
    w.routeId = 'B';
    await ready(w);
    const onB = textOf(w.tree).includes(B_ADDRESS);
    w.releaseCards(); await settle(); w.render();
    const t = textOf(w.tree);
    return { onB, after: { b: t.includes(B_ADDRESS), leaked: t.includes(NEW_ADDRESS) }, cards: cardCalls(w).map((c) => [c.sess, c.args]),
        alerts: w.alerts.slice(), rowA: w.srv.rows.A.address, rowB: w.srv.rows.B.address };
};
const adminNavOk = (o) => o.onB && o.after.b && !o.after.leaked && same(o.cards, [['A', { p_bio: null, p_address: NEW_ADDRESS }]])
    && same(o.alerts, [SAVED]) && o.rowA === NEW_ADDRESS && o.rowB === B_ADDRESS;

/** ㉓ (g2) من «ب» إلى «أ» بـ`?edit=1` وحمولةُ «أ» في الطريق: لا يظهر عنوانُ «ب» في حقل «أ» ولو لرسمة، ثمّ يُملأ بعنوان «أ».
 *     v17.54 — حمولةُ «ب» لا تُرسم لغيره (`got.of === promise`)، فلا يُفتح المحرّرُ على رسمه الأخير: ينتظر بطاقةَ «أ». وبلا ذلك يقول
 *     «تعذّر التحميل» عن عنوانٍ في الطريق (`PAGE_NO_RESET`). */
const staleNav = async (M) => {
    const w = makeWorld(M, { admin: true, pageModes: ['ok', 'hold'] });
    w.routeId = 'B';
    await ready(w);
    const onB = textOf(w.tree).includes(B_ADDRESS);
    w.routeId = 'A'; w.search = '?edit=1'; w.render();
    const flight = addrState(w);
    w.releasePages(); await settle(); w.render();
    await settle(); w.render();
    return { onB, flight, landed: addrState(w) };
};
// v17.54 — لا يُفتح المحرّرُ على رسم متجرٍ آخر: صفحةُ «أ» تنتظر بطاقتَها، فلا حقلَ في الطريق أصلاً (`null`). وصاحبُها يفتحه بيده فيراه مقفلاً: `late`.
const staleOk = (o) => o.onB && o.flight === null && known(o.landed, OLD_ADDRESS);

/** ㉔ (h) الحمولةُ تصل الصفحة: العنوانُ في رأسها بعد وصولها لا قبله. */
const headerShows = async (M) => {
    const w = makeWorld(M);
    w.render();
    const before = textOf(w.tree).includes(OLD_ADDRESS);
    await settle(); w.render();
    return { before, after: textOf(w.tree).includes(OLD_ADDRESS) };
};
const headerOk = (o) => !o.before && o.after;

/** ㉕ (i) لا تغيير: لا نداءَ ولا كتابة، و«تم الحفظ» والمحرّرُ يُغلق. */
const noChange = async (M) => {
    const w = await opened(M);
    await save(w);
    return { sent: sent(w), cardArgs: cardCalls(w).map((c) => c.args), alerts: w.alerts.slice(), open: !!saveBtn(w.tree) };
};
const noChangeOk = (o) => none(o.sent) && same(o.alerts, [SAVED]) && !o.open;

/** ㉖ (j) CONTACT-2: رقمُ التواصل في النبذة الافتراضيّة معزولُ الاتّجاه (U+2066 … U+2069) بالعربيّة والإنجليزيّة. */
const isolatedNumber = async (M) => {
    const w = makeWorld(M, { bio: '', contact: '+971501234567' });
    await ready(w);
    const para = () => nodes(w.tree).filter((n) => n.type === 'p').map(textOf).find((s) => /للتواصل|Contact:/.test(s)) || '';
    return { ar: para(), en: inLang(w, 'en', para) };
};
const isolatedOk = (o) => o.ar.includes('للتواصل: \u2066+971501234567\u2069') && o.en.includes('Contact: \u2066+971501234567\u2069');

/** ㉗ (k) CONTACT-1: تعديلُ اسم فرعٍ رقمُه المحفوظ «800…» ولآخرَ بلا رقم: لا يُرسل الرقم. `phone`: ورقمٌ كُتب يُرسل. */
const branchEdit = async (M, phone) => {
    const w = makeWorld(M, { branches: true });
    await ready(w);
    const Row = w.mod(ROW).default;
    const view = (bid) => { const n = nodes(w.tree).find((x) => x.type === Row && x.props.b.id === bid); return n ? n.type(n.props) : null; };
    const pick = (bid, pred, what) => { const x = nodes(view(bid)).find(pred); if (!x) throw new Error(`«${what}» غائبٌ في الفرع ${bid}`); return x; };
    const tap = (bid, label) => { click(pick(bid, (x) => x.type === 'button' && textOf(x).startsWith(label), label)); w.render(); };
    const put = (bid, aria, value) => { pick(bid, (x) => x.type === 'input' && x.props['aria-label'] === aria, aria).props.onChange({ target: { value } }); w.render(); };
    click(nodes(w.tree).find((x) => x.type === 'button' && textOf(x).startsWith('⚙️ تغيير المواقع الظاهرة'))); w.render();
    const ids = phone ? ['b1'] : ['b1', 'b2'], refused = [];
    for (const bid of ids) {
        tap(bid, '✏️');
        put(bid, 'اسم الموقع', 'فرع ' + bid + ' الجديد');
        if (phone) put(bid, 'رقم التواصل لهذا الفرع', phone);
        tap(bid, 'حفظ');
        await settle(); w.render();
        refused.push(textOf(w.tree).includes('رقم الفرع غير صالح'));   // قبل أن يمسحه فتحُ الفرع التالي
    }
    // STORE-BRANCH-MIRROR — الرقمُ في نسخة الصفحة بعد الحفظ: ما لم يُرسل يبقى كما وصل، وما أُرسل مطبَّعاً.
    const phoneOf = (bid) => { const n = nodes(w.tree).find((x) => x.type === Row && x.props.b.id === bid); return n ? n.props.b.phone : 'غائب'; };
    return { calls: w.branchCalls, refused, names: ids.every((bid) => textOf(view(bid)).includes('فرع ' + bid + ' الجديد')), phones: [phoneOf('b1'), phoneOf('b2')] };
};
const branchOk = (o) => same(o.calls.map((c) => c.slice(0, 2)), [['b1', ['address', 'nameAr']], ['b2', ['address', 'nameAr']]]) && same(o.refused, [false, false]) && o.names
    && same(o.phones, [BRANCH_800, null]);
/** VS-BRANCH-NORM-UNTESTED — رقمٌ يُغيّره التطبيعُ (أرقامٌ عربيّةٌ ومسافتان): يُرسل كما كُتب، والمستودعُ ومشغّلُ القاعدة يخزّنانه «0501234567»
 *  (`toLatinDigits` ثمّ التقليم · `translate` ثمّ `btrim`) — فنسخةُ الصفحة كذلك. ورقمٌ لاتينيٌّ بلا مسافة لا يمسّه التطبيعُ فلا يُرى إسقاطُه. */
const BRANCH_TYPED = ' ٠٥٠١٢٣٤٥٦٧ ';
const branchPhoneOk = (o) => same(o.calls, [['b1', ['address', 'nameAr', 'phone'], { nameAr: 'فرع b1 الجديد', address: 'طريق الملك فهد', phone: BRANCH_TYPED }]])
    && same(o.refused, [false]) && o.names && same(o.phones, ['0501234567', null]);

/** ㉘ (l) كتب ثمّ «إلغاء»، وتغيّر الدليلُ والمحرّرُ مغلق: الفتحُ التالي على المحفوظ، وحفظُه بلا نداء. */
const cancelReopen = async (M) => {
    const w = await opened(M);
    typeIn(w, bioInput, NEW_BIO);
    typeIn(w, addressInput, NEW_ADDRESS);
    click(headerToggle(w.tree));
    await settle(); w.render();
    const closed = !saveBtn(w.tree);
    const sp = w.ctx.storeProfiles;
    w.ctx.storeProfiles = { ...sp, A: { ...sp.A, bio: OTHER_BIO } };
    await openEditor(w);
    const reopened = { bio: bioInput(w.tree).props.value, address: addrState(w).value };
    await save(w);
    return { closed, reopened, cards: cardCalls(w).length, alerts: w.alerts.slice() };
};
const cancelOk = (o) => o.closed && o.reopened.bio === OTHER_BIO && o.reopened.address === OLD_ADDRESS && o.cards === 0 && same(o.alerts, [SAVED]);

/** ㉙ (m) الرقمُ الضريبيُّ وحده والحسابُ يتبدّل أثناءه: «تبدّل الحساب» تُقال ولو لم يبقَ للبطاقة ما تكتبه (`go()` قبل `cardArgs`). */
const vatSwitch = async (M) => {
    const w = await opened(M);
    typeIn(w, vatInput, VALID_VAT);
    w.srv.hold = true;
    await save(w);
    w.switchAuth('B'); w.srv.hold = false; w.srv.release();      // ذاكرةُ الجلسة وحدها: الشاشةُ لم تتبع بعد
    await settle(); w.render();
    return { alerts: w.alerts.slice(), cards: cardCalls(w).length, vat: w.srv.stores.A.vat_number };
};
const vatSwitchOk = (o, T) => same(o.alerts, ['⚠️ ' + T.accountChanged]) && o.cards === 0 && o.vat === VALID_VAT;

/** ㉚ (n) حُفظ العنوانُ وتعذّر رقمُ التواصل فبقي المحرّرُ مفتوحاً: الحفظُ التالي لا يُعيد العنوانَ ولا النبذة. */
const noResend = async (M) => {
    const w = await opened(M);
    typeIn(w, addressInput, NEW_ADDRESS);
    typeIn(w, phoneInput, '0501234567');
    w.srv.next.push({ on: 'update', kind: 'offline' });
    await save(w);
    const open = !!saveBtn(w.tree);
    await save(w);
    return { open, cards: cardCalls(w).map((c) => c.args), alerts: w.alerts.slice() };
};
const noResendOk = (o) => o.open && same(o.cards, [{ p_bio: null, p_address: NEW_ADDRESS }]) && o.alerts.length === 2 && o.alerts[1] === SAVED;

/** ㉛ (o · p) كُتب ولم يُعَد صفّ: يُعكس ما أُرسل وحده — `which`: العنوانُ ('address') أو النبذةُ ('bio'). */
const noDataHalf = async (M, which) => {
    const w = await opened(M);
    if (which === 'address') typeIn(w, addressInput, NEW_ADDRESS); else typeIn(w, bioInput, NEW_BIO);
    w.cardModes.push('nodata');
    await save(w);
    const t = textOf(w.tree);
    return { pageBio: w.ctx.storeProfiles.A.bio, newShown: t.includes(NEW_ADDRESS), oldShown: t.includes(OLD_ADDRESS), alerts: w.alerts.slice() };
};
const ndAddrOk = (o) => o.pageBio === OLD_BIO && o.newShown && !o.oldShown && same(o.alerts, [SAVED]);
const ndBioOk = (o) => o.pageBio === NEW_BIO && o.oldShown && same(o.alerts, [SAVED]);

/** ㉜ لا عنوانَ محفوظ (NULL): الحقلُ معروفٌ فارغٌ يُكتب فيه — لا «تعذّر التحميل». */
const noAddress = async (M) => {
    const w = await opened(M, { address: null });
    const field = addrState(w);
    typeIn(w, addressInput, NEW_ADDRESS);
    await save(w);
    return { field, cards: cardCalls(w).map((c) => c.args), row: w.srv.rows.A.address, alerts: w.alerts.slice() };
};
const noAddressOk = (o) => known(o.field, '')
    && same(o.cards, [{ p_bio: null, p_address: NEW_ADDRESS }]) && o.row === NEW_ADDRESS && same(o.alerts, [SAVED]);

/** ㉝ (q) STORE-EDIT1-REOPEN: `?edit=1` وحمولتُه في الطريق، ففتح التاجرُ المحرّرَ بيده وكتب النبذةَ ورقمَ التواصل والرقمَ الضريبيّ — وصولُها لا يُعيد
 *     فتحَه فوق ما كتب، والحفظُ يُرسله. (كان يُعاد فتحُه فيعود كلُّ حقلٍ إلى المحفوظ، ثمّ «تم حفظ التعديلات» ولا شيءَ يُرسل.) */
const edit1Manual = async (M) => {
    const w = makeWorld(M, { search: '?edit=1', pageModes: ['hold'] });
    await openEditor(w);
    typeIn(w, bioInput, NEW_BIO);
    typeIn(w, phoneInput, '0509998877');
    typeIn(w, vatInput, VALID_VAT);
    w.releasePages(); await settle(); w.render();
    await settle(); w.render();
    const kept = { bio: bioInput(w.tree).props.value, phone: phoneInput(w.tree).props.value, vat: vatInput(w.tree).props.value, address: addrState(w).value };
    await save(w);
    return { kept, cards: cardCalls(w).map((c) => c.args), upd: w.updCalls.slice(), vat: w.vatCalls.slice(), alerts: w.alerts.slice(), open: !!saveBtn(w.tree),
        row: { bio: w.srv.rows.A.bio, address: w.srv.rows.A.address, contact: w.srv.rows.A.contact_phone }, storeVat: w.srv.stores.A.vat_number };
};
const edit1ManualOk = (o) => same(o.kept, { bio: NEW_BIO, phone: '0509998877', vat: VALID_VAT, address: OLD_ADDRESS })
    && same(o.cards, [{ p_bio: NEW_BIO, p_address: null }]) && same(o.upd, [{ data: { contactPhone: '0509998877' }, expectId: 'A', argc: 2 }])
    && same(o.vat, [['A', VALID_VAT]]) && same(o.alerts, [SAVED]) && !o.open
    && same(o.row, { bio: NEW_BIO, address: OLD_ADDRESS, contact: '0509998877' }) && o.storeVat === VALID_VAT;

/** ㉞ (r) STORE-TEST-ARGS-CAPTURE: فُتح قبل الحمولة وكُتبت النبذةُ والرقمُ الضريبيّ، ثمّ تصل الحمولةُ والحفظُ ينتظر الرقمَ الضريبيّ — يُرسل ما كان لحظةَ
 *     الضغط (العنوانُ مجهولٌ فلا يُرسل)، لا فراغُ تلك اللحظة مقيساً على أساسٍ وصل بعدها (يمحو العنوانَ ويقول «تم الحفظ»: `ARGS_LATE`). */
const argsLate = async (M) => {
    const w = await opened(M, { pageModes: ['hold'] });
    typeIn(w, bioInput, NEW_BIO);
    typeIn(w, vatInput, VALID_VAT);
    w.srv.hold = true;
    await save(w);
    const held = w.srv.held.length;                 // الرقمُ الضريبيُّ ممسوكٌ والبطاقةُ تنتظر دورها
    w.releasePages(); await settle(); w.render();
    const landed = addrState(w).value;              // ووصل العنوانُ والحفظُ جارٍ
    w.srv.hold = false; w.srv.release();
    await settle(); w.render();
    return { held, landed, cards: cardCalls(w).map((c) => c.args), alerts: w.alerts.slice(), open: !!saveBtn(w.tree),
        row: { bio: w.srv.rows.A.bio, address: w.srv.rows.A.address }, storeVat: w.srv.stores.A.vat_number };
};
const argsLateOk = (o) => o.held === 1 && o.landed === OLD_ADDRESS && same(o.cards, [{ p_bio: NEW_BIO, p_address: null }]) && same(o.alerts, [SAVED])
    && !o.open && same(o.row, { bio: NEW_BIO, address: OLD_ADDRESS }) && o.storeVat === VALID_VAT;

/** ㉟ `?edit=1` والحمولةُ تتعذّر: يُفتح المحرّرُ مع ذلك (ما سوى العنوان يُكتب، والعنوانُ مقفلٌ يقول لماذا — ⑯). فانتظارُ «حمولةٍ لهذا المتجر»
 *     بـ`page.owner` كان سيُسقط الفتحَ هنا (`EDIT1_WAIT_OWNER`، STORE-TEST-STALENAV-PLACEHOLDER). */
const edit1Fail = async (M) => {
    const w = makeWorld(M, { search: '?edit=1', pageModes: ['fail'] });
    await ready(w);
    await settle(); w.render();
    return { opened: !!saveBtn(w.tree) };
};
const edit1FailOk = (o) => o.opened === true;

/** ㊱ (s) VS-ARGS-CONFIRM: فُتح قبل الحمولة ومحا رقمَ التواصل (بنبذةٍ جديدة وبدونها)، ووصلت الحمولةُ وسؤالُ المحو مفتوح — أوسعُ نافذةٍ في الحفظ، فهو
 *     ينتظر إنساناً. يُرسل ما كان لحظةَ الضغط: العنوانُ لا يُرسل ولا يُمحى (وبلا نبذةٍ لا نداء)، لا فراغُ تلك اللحظة مقيساً على أساسٍ وصل بعدها. */
const argsConfirm = async (M) => {
    const out = {};
    for (const bio of [NEW_BIO, null]) {
        const w = await opened(M, { pageModes: ['hold'] });
        if (bio) typeIn(w, bioInput, bio);
        typeIn(w, phoneInput, '');
        await save(w);
        const asked = w.confirms.length;
        w.releasePages(); await settle(); w.render();
        const landed = addrState(w).value;          // وصل العنوانُ والسؤالُ مفتوح
        w.answer(true); await settle(); w.render();
        out[bio ? 'bio' : 'plain'] = { asked, landed, cards: cardCalls(w).map((c) => c.args), alerts: w.alerts.slice(), open: !!saveBtn(w.tree),
            row: { bio: w.srv.rows.A.bio, address: w.srv.rows.A.address, contact: w.srv.rows.A.contact_phone } };
    }
    return out;
};
const argsConfirmOk = (o) => ['bio', 'plain'].every((k) => o[k].asked === 1 && o[k].landed === OLD_ADDRESS && same(o[k].alerts, [ERASED]) && !o[k].open
    && same(o[k].row, { bio: k === 'bio' ? NEW_BIO : OLD_BIO, address: OLD_ADDRESS, contact: '' }))
    && same(o.bio.cards, [{ p_bio: NEW_BIO, p_address: null }]) && same(o.plain.cards, []);

/** ㊲ (t) VS-CONTACT-NO-REFILL: فُتح المحرّرُ قبل أن يصل ملفُّ المتجر (الدليل) — رقمُ التواصل يُملأ حين يصل إن لم يُمسّ (هو وأساسُه: فلا يُرسله الحفظ)،
 *     ولا يُمسّ ما كتبه التاجرُ قبله (ويُحفظ). كان يبقى فارغاً ورقمُه ظاهرٌ على صفحته. */
const dirLate = async (M) => {
    const out = {};
    for (const typed of ['', '0509998877']) {
        const w = makeWorld(M);
        const dirA = w.ctx.storeProfiles.A;
        w.ctx.storeProfiles = { B: w.ctx.storeProfiles.B };        // ملفُّ «أ» لم يصل بعد
        await openEditor(w);
        const atOpen = phoneInput(w.tree).props.value;
        if (typed) typeIn(w, phoneInput, typed);
        w.ctx.storeProfiles = { ...w.ctx.storeProfiles, A: dirA }; w.render();
        const after = phoneInput(w.tree).props.value;
        await save(w);
        out[typed ? 'typed' : 'untouched'] = { atOpen, after, upd: w.updCalls.slice(), cards: cardCalls(w).length, alerts: w.alerts.slice(),
            open: !!saveBtn(w.tree), contact: w.srv.rows.A.contact_phone };
    }
    return out;
};
const dirLateOk = (o) => o.untouched.atOpen === '' && o.untouched.after === '0551112222' && same(o.untouched.upd, []) && o.untouched.contact === '0551112222'
    && o.typed.atOpen === '' && o.typed.after === '0509998877' && same(o.typed.upd, [{ data: { contactPhone: '0509998877' }, expectId: 'A', argc: 2 }])
    && o.typed.contact === '0509998877' && ['untouched', 'typed'].every((k) => o[k].cards === 0 && same(o[k].alerts, [SAVED]) && !o[k].open);

/* ═════════════════════════ الكسرات ═════════════════════════ */
const at = (file, anchor, to) => ({ [file]: [{ anchor, to }] });
/** كسراتُ ما لم تغيّره المراجعةُ الرابعة: كلٌّ على سيناريو بعينه. */
const M = {
    FILTER_RAW: at(SD, 'onChange={e => setEditPhone(contactInput(e.target.value))}', 'onChange={e => setEditPhone(e.target.value)}'),
    FILTER_NO_LATIN: at(SD, 'onChange={e => setEditPhone(contactInput(e.target.value))}', String.raw`onChange={e => setEditPhone(e.target.value.replace(/[^\d+]/g, ''))}`),
    NO_TEL: at(SD, `<input type="tel" aria-label={isRTL ? 'جوال المتجر'`, `<input aria-label={isRTL ? 'جوال المتجر'`),
    NO_VALID_GUARD: at(SD, 'if (!phone.valid) {', 'if (false) {'),
    VALID_ALWAYS: at(PW, "return { kind, next, valid: kind !== 'write' || isContactNumber(next) };", 'return { kind, next, valid: true };'),
    NO_CANON: at(PW, "return cc.startsWith('966') ? (saudiLocal(cc.slice(3).replace(/^0+/, '')) || '+' + cc) : '+' + cc;", "return '+' + cc;"),
    NO_EXPECT_ID: at(SD, 'await updateProfile({ contactPhone: phone.next }, id);', 'await updateProfile({ contactPhone: phone.next });'),
    NO_CONFIRM: at(SD, "if (phone.kind === 'erase' && !(await customConfirm(contactEraseConfirm(platformSettings)[isRTL ? 0 : 1]))) return;", ''),
    CONFIRM_TEXT: at(SD, 'customConfirm(contactEraseConfirm(platformSettings)[isRTL ? 0 : 1])', "customConfirm('هل تريد حذف الرقم؟')"),
    CONFIRM_INVERTED: at(SD, "phone.kind === 'erase' && !(await customConfirm(", "phone.kind === 'erase' && (await customConfirm("),
    ERASE_TEXT: at(SD, "? (isRTL ? '✅ تم حفظ التعديلات، وحُذف رقم التواصل من صفحة متجرك.'", "? (isRTL ? '✅ تم حفظ التعديلات'"),
    VAT_ALWAYS: at(SD, 'if (vatChanged && go())', 'if (vatBase !== null && go())'),
    VAT_NEVER: at(SD, 'const vatChanged = vatBase !== null && vatNext !== vatBase;', 'const vatChanged = false;'),
    VAT_NO_GUARD: at(SD, 'if (vatChanged && vatNext && !isValidSaudiVat(vatNext)) {', 'if (false) {'),
    HEADER_ENABLED: at(SD, '<button disabled={profileSaving} onClick={() => {', '<button disabled={false} onClick={() => {'),
    SAVE_NO_REF: at(SD, 'const handleSaveProfile = async () => {\n        if (savingRef.current || !ownerNow()) return;',
        'const handleSaveProfile = async () => {\n        if (!ownerNow()) return;'),
    SAVE_ENABLED: at(SD, 'onClick={() => { void handleSaveProfile(); }} disabled={profileSaving}', 'onClick={() => { void handleSaveProfile(); }} disabled={false}'),
    OPEN_NO_REF: at(SD, 'const openStoreEditor = () => {\n        if (savingRef.current || !ownerNow()) return;',
        'const openStoreEditor = () => {\n        if (!ownerNow()) return;'),
    GO_NO_LIVE: at(SD, 'const go = (): boolean => !switched && (live() || halt());', 'const go = (): boolean => !switched;'),
    HALT_TWICE: { [SD]: [
        { anchor: 'const go = (): boolean => !switched && (live() || halt());', to: 'const go = (): boolean => (live() || halt());' },
        { anchor: "if (!switched) failed.push(new ProfileWriteError('account_changed').message);", to: "failed.push(new ProfileWriteError('account_changed').message);" },
    ] },
    CARD_NO_LIVE: at(SD, "if (!live()) throw new ProfileWriteError('account_changed');", ''),
    CARD_NO_HALT: at(SD, "if ((cardError as { reason?: unknown } | null)?.reason === 'account_changed') halt();", 'if (false) halt();'),
    NO_OWNER_EFFECT: at(SD, 'if (!isOwner) { editSession.current++; setIsEditingStore(false); }', 'if (false) { editSession.current++; setIsEditingStore(false); }'),
    BIO_ALWAYS: at(SD, 'const bioClaim = editBio !== editBioBase.current\n', 'const bioClaim = true\n'),
    BIO_NO_STOP: at(SD, 'if (bioClaim) { customAlert(bioClaim); return; }', ''),
    AVATAR_NO_LOCAL: at(SD, 'updateStoreProfile(id, { avatar_url: url });', ''),
    AVATAR_STALE_SPREAD: at(SD, 'updateStoreProfile(id, { avatar_url: url });', 'updateStoreProfile(id, { ...profile, avatar_url: url });'),
    AVATAR_NO_GUARD: at(SD, 'if (!ownerNow()) {', 'if (false) {'),
    AVATAR_NO_OWNER: at(SD, 'if (!ownerNow()) {', 'if (!(user?.id === id)) {'),
    // ما كان قبل SEG32-1: جلسةُ المحرّر شرطٌ للشعار — وحفظٌ ينجح أثناء الرفع يُغلقه فيُبدّلها والحسابُ هو هو.
    AVATAR_EDITOR_SESSION: { [SD]: [
        { anchor: '        setIsUploading(true);\n', to: '        const session = editSession.current;\n        setIsUploading(true);\n' },
        { anchor: 'if (!ownerNow()) {', to: 'if (editSession.current !== session || !ownerNow()) {' },
    ] },
    NO_WITH_TIMEOUT: { [SD]: [
        { anchor: "await withTimeout(Promise.resolve(supabase.rpc('merchant_set_store_card', {", to: "await (Promise.resolve(supabase.rpc('merchant_set_store_card', {" },
        { anchor: '})), PROFILE_WRITE_TIMEOUT_MS);', to: '})));' },
    ] },
    NO_TIMEOUT_TEXT: at(ACC, "if ((error as { name?: unknown }).name === 'TimeoutError') {", 'if (false) {'),
    SAVING_KEPT: at(SD, '            savingRef.current = false;\n            setProfileSaving(false);', '            setProfileSaving(false);'),
    TIMEOUT_DOUBLE: at(SD, '})), PROFILE_WRITE_TIMEOUT_MS);', '})), PROFILE_WRITE_TIMEOUT_MS * 2);'),
    HINT_IGNORED: at(ACC, ".hint === 'PRICE_CLAIM_NOT_ALLOWED') return priceClaimMessage(", ".hint === 'PRICE_CLAIM_DISABLED') return priceClaimMessage("),
    CARD_FAIL_DROPPED: at(SD, 'if (cardFail) failed.push(cardFail);', 'if (false) failed.push(cardFail);'),
};

/**
 * v17.32 (المراجعة الرابعة) — كسراتُ ما غيّرته: `[الملفّ، المرساة، البديل]`. يُشغَّل تحت كلٍّ منها السيناريوهاتُ كلُّها (`kx`).
 * وكسراتُ `useStorePage.ts` (لم يتغيّر) تُثبت أن الاختبار يشغّله فعلاً (TQ-2).
 */
/** مرساةُ نمط سطر سبب العنوان — فريدةٌ بمعرّفه (النمطُ وحده يتكرّر في ملاحظة الدبّوس). */
const REASON_STYLE = `<div id="${ADDR_REASON_ID}" style={{ fontSize: '0.78rem', opacity: 0.75, lineHeight: 1.7`;
const X = {
    // ── useStoreCardFields.ts ──
    BIO_ALWAYS_SENT: [HK, 'const p_bio = bio !== bioBase.current ? bio : null;', 'const p_bio = bio;'],
    ADDR_ALWAYS_SENT: [HK, 'const p_address = addressBase.current !== null && address !== addressBase.current ? address : null;', 'const p_address = address;'],
    ADDR_UNKNOWN_SENT: [HK, 'const p_address = addressBase.current !== null && address !== addressBase.current', 'const p_address = address !== addressBase.current'],
    NO_SKIP: [HK, 'return p_bio === null && p_address === null ? null : { p_bio, p_address };', 'return { p_bio, p_address };'],
    SENT_NO_BIO: [HK, '        if (a.p_bio !== null) bioBase.current = a.p_bio;\n', ''],
    SENT_NO_ADDR: [HK, '        if (a.p_address !== null) addressBase.current = a.p_address;\n', ''],
    SENT_BIO_UNGUARDED: [HK, 'if (a.p_bio !== null) bioBase.current = a.p_bio;', 'bioBase.current = a.p_bio as string;'],
    SENT_ADDR_UNGUARDED: [HK, 'if (a.p_address !== null) addressBase.current = a.p_address;', 'addressBase.current = a.p_address;'],
    REFILL_BIO_NEVER: [HK, 'if (bio === bioBase.current) putBio(stored.bio);', 'if (false) putBio(stored.bio);'],
    REFILL_BIO_OVER: [HK, 'if (bio === bioBase.current) putBio(stored.bio);', 'if (stored.bio !== bioBase.current) putBio(stored.bio);'],
    REFILL_ADDR_NEVER: [HK, 'if (address === (addressBase.current ?? \'\')) putAddress(stored.address);', 'if (false) putAddress(stored.address);'],
    REFILL_ADDR_OVER: [HK, 'if (address === (addressBase.current ?? \'\')) putAddress(stored.address);', 'if (stored.address !== addressBase.current) putAddress(stored.address);'],
    REFILL_ADDR_STRICT: [HK, 'if (address === (addressBase.current ?? \'\'))', 'if (address === addressBase.current)'],
    REFILL_DEPS_EMPTY: [HK, '}, [stored.bio, stored.address, bio, address]);', '}, []);'],
    PUT_BIO_NO_BASE: [HK, '        bioBase.current = v;\n', ''],
    PUT_BIO_NO_VALUE: [HK, '        setBio(v);\n', ''],
    PUT_ADDR_NO_BASE: [HK, '        addressBase.current = v;\n', ''],
    PUT_ADDR_NO_VALUE: [HK, "        setAddress(v ?? '');\n", ''],
    PUT_ADDR_NULL: [HK, "setAddress(v ?? '');", 'setAddress(v as string);'],
    OPEN_BIO_ONLY: [HK, 'const open = () => { putBio(stored.bio); putAddress(stored.address); };', 'const open = () => { putBio(stored.bio); };'],
    OPEN_ADDR_ONLY: [HK, 'const open = () => { putBio(stored.bio); putAddress(stored.address); };', 'const open = () => { putAddress(stored.address); };'],
    KNOWN_ALWAYS: [HK, 'addressKnown: stored.address !== null,', 'addressKnown: true,'],
    TEXT_JS_TRIM: [HK, "[...s.replace(/^ +| +$/g, '')].slice(0, n).join('');", 's.trim().slice(0, n);'],
    ROW_NO_BIO: [HK, "? { bio: row.bio ?? '', address: row.address ?? '' }", "? { address: row.address ?? '' }"],
    ROW_NO_ADDR: [HK, "? { bio: row.bio ?? '', address: row.address ?? '' }", "? { bio: row.bio ?? '' }"],
    FALLBACK_BIO_UNSENT: [HK, '...(sent.p_bio !== null ? { bio: cardText(sent.p_bio, 500) } : {}),', "...({ bio: cardText(sent.p_bio ?? '', 500) }),"],
    FALLBACK_ADDR_UNSENT: [HK, '...(sent.p_address !== null ? { address: cardText(sent.p_address, 300) } : {}),', "...({ address: cardText(sent.p_address ?? '', 300) }),"],
    NO_FALLBACK: [HK, '    : {\n        ...(sent.p_bio', '    : {} || {\n        ...(sent.p_bio'],
    ADDR_CAP_500: [HK, 'address: cardText(sent.p_address, 300)', 'address: cardText(sent.p_address, 500)'],
    // ── useStorePage.ts (TQ-2: يُشغَّل حقيقياً) ──
    PATCH_NOOP: [SP, 'setGot((g) => (g.data.owner?.id === sid ? { ...g, data: { ...g.data, owner: { ...g.data.owner, ...fields } } } : g));', 'setGot((g) => g);'],
    PATCH_ANY_STORE: [SP, 'g.data.owner?.id === sid ?', 'g.data.owner ?'],
    PAGE_MEMO_STUCK: [SP, 'return useMemo(() => ({ ...data, patchOwner, retry }), [data, patchOwner, retry]);', 'return useMemo(() => ({ ...data, patchOwner, retry }), [patchOwner, retry]);'],
    PAGE_NO_RESET: [SP, 'got.of === promise ? got.data : EMPTY', 'got.data'],
    // ── StoreDetails.tsx ──
    // v17.54 — حارسان لا يكفي كسرُ أحدهما: الحمولةُ لا تُرسم لغير متجرها، والعنوانُ لا يُقرأ من صفّ غيره
    STORED_ANY_OWNER: { ...at(SP, 'got.of === promise ? got.data : EMPTY', 'got.data'), ...at(SD, 'const storedAddress = page.owner && page.owner.id === id ?', 'const storedAddress = page.owner ?') },
    STORED_UNKNOWN_EMPTY: [SD, "(page.owner.address || '') : null;", "(page.owner.address || '') : '';"],
    STORED_NULL_ADDRESS: [SD, "? (page.owner.address || '') : null;", '? page.owner.address : null;'],
    STORED_BIO_EMPTY: [SD, "useStoreCardFields({ bio: profile.bio || '',", "useStoreCardFields({ bio: '',"],
    CLAIM_BASE_LOST: [SD, 'bioBase: editBioBase } = card;', "} = card;\n    const editBioBase = { current: '' };"],
    OPEN_NO_CARD: [SD, '        card.open();\n', ''],
    EDIT1_NO_WAIT: [SD, '        if (!page.ready) return;\n', ''],
    EDIT1_DEPS: [SD, '}, [search, user?.id, id, profile, page.ready]);', '}, [search, user?.id, id, profile]);'],
    EDIT1_REOPENS: [SD, '        openedFromPath.current = true;\n        editSession.current++;\n', '        editSession.current++;\n'],
    EDIT1_WAIT_OWNER: [SD, '        if (!page.ready) return;\n', '        if (!page.ready || !(page.owner && page.owner.id === id)) return;\n'],
    // ما قبل الإصلاح: يُقرأ ما يُرسل بعد انتظار الرقمين، بإغلاق رسم الضغط (حالتُه) وأساسٍ حيّ (ما وصل بعده).
    ARGS_LATE: { [SD]: [
        { anchor: '        const cardArgs = card.args();\n', to: '' },
        { anchor: '            if (go() && cardArgs) {', to: '            const cardArgs = card.args();\n            if (go() && cardArgs) {' },
    ] },
    ARGS_NULL: [SD, 'const cardArgs = card.args();', 'const cardArgs = card.args() && null;'],
    GO_AFTER_ARGS: [SD, 'if (go() && cardArgs) {', 'if (cardArgs && go()) {'],
    CALL_SKIP_REMOVED: [SD, 'if (go() && cardArgs) {', 'if (go()) {'],
    CALL_BIO_FIELD: [SD, 'p_bio: cardArgs.p_bio,', 'p_bio: editBio,'],
    CALL_ADDR_FIELD: [SD, 'p_address: cardArgs.p_address,', 'p_address: card.address,'],
    ROW_IGNORED: [SD, "if (!error && data && typeof data === 'object') cardRow =", "if (false) cardRow ="],
    NO_SENT: [SD, '                        card.sent(cardArgs);\n', ''],
    CARD_MIRROR_SENT: [SD, 'const saved = savedCard(cardRow, cardArgs);',
        'const saved = { bio: cardArgs.p_bio ?? undefined, address: cardArgs.p_address ?? undefined };'],
    MIRROR_NO_BIO: [SD, '                        if (saved.bio !== undefined) updateStoreProfile(id, { bio: saved.bio });\n', ''],
    MIRROR_NO_ADDR: [SD, '                        if (saved.address !== undefined) page.patchOwner(id, { address: saved.address });\n', ''],
    MIRROR_BIO_ALWAYS: [SD, 'if (saved.bio !== undefined) updateStoreProfile(id, { bio: saved.bio });', "updateStoreProfile(id, { bio: saved.bio ?? '' });"],
    MIRROR_ADDR_ALWAYS: [SD, 'if (saved.address !== undefined) page.patchOwner(id, { address: saved.address });', "page.patchOwner(id, { address: saved.address ?? '' });"],
    MIRROR_ADDR_TRUTHY: [SD, 'if (saved.address !== undefined) page.patchOwner(', 'if (saved.address) page.patchOwner('],
    ADDR_NO_ARIA: [SD, "<input aria-label={isRTL ? 'عنوان المنشأة' : 'Business address'} value={card.address}", '<input value={card.address}'],
    ADDR_NO_VALUE: [SD, 'value={card.address} onChange', 'value="" onChange'],
    ADDR_NO_TYPING: [SD, 'onChange={e => card.setAddress(e.target.value)}', 'onChange={() => {}}'],
    ADDR_ENABLED: [SD, 'disabled={!card.addressKnown} aria-busy={!page.ready}', 'disabled={false} aria-busy={!page.ready}'],
    ADDR_NOT_BUSY: [SD, 'aria-busy={!page.ready}', 'aria-busy={false}'],
    ADDR_EXAMPLE_ALWAYS: [SD, "placeholder={card.addressKnown ? (isRTL ? 'مثال: الخبر — حي العليا'", "placeholder={true ? (isRTL ? 'مثال: الخبر — حي العليا'"],
    ADDR_REASON_SWAPPED: [SD, '{page.ready\n', '{!page.ready\n'],
    ADDR_REASON_HIDDEN: [SD, '{!card.addressKnown && (', '{false && ('],
    ADDR_REASON_ALWAYS: [SD, '{!card.addressKnown && (', '{true && ('],
    ADDR_NOT_DESCRIBED: [SD, "\n                                    aria-describedby={card.addressKnown ? undefined : 'store-address-reason'}", ''],
    ADDR_DESCRIBED_ALWAYS: [SD, "aria-describedby={card.addressKnown ? undefined : 'store-address-reason'}", "aria-describedby={'store-address-reason'}"],
    // ما قبل الإصلاح: السببُ مثالُ الحقل (يُقصّ في عرض الجوّال).
    ADDR_REASON_IN_PLACEHOLDER: [SD, "(isRTL ? 'مثال: الخبر — حي العليا' : 'e.g. Khobar — Olaya') : undefined}",
        "(isRTL ? 'مثال: الخبر — حي العليا' : 'e.g. Khobar — Olaya') : page.ready ? (isRTL ? 'تعذّر تحميل عنوانك المحفوظ — أعد فتح الصفحة لتغييره.'"
        + " : 'Your saved address could not be loaded — reopen the page to change it.') : (isRTL ? 'جارٍ تحميل عنوانك المحفوظ…' : 'Loading your saved address…')}"],
    ADDR_FAILED_AR_ONLY: [SD, "'Your saved address could not be loaded — reopen the page to change it.'", "'تعذّر تحميل عنوانك المحفوظ — أعد فتح الصفحة لتغييره.'"],
    ADDR_LOADING_AR_ONLY: [SD, "'Loading your saved address…'", "'جارٍ تحميل عنوانك المحفوظ…'"],
    ADDR_NOT_DIMMED: [SD, 'opacity: card.addressKnown ? 1 : 0.6 }}', 'opacity: 1 }}'],
    LRI_AR: [SD, '`\\n\\nللتواصل: \\u2066${storeContactPhone}\\u2069`', '`\\n\\nللتواصل: ${storeContactPhone}`'],
    LRI_EN: [SD, '`\\n\\nContact: \\u2066${storeContactPhone}\\u2069`', '`\\n\\nContact: ${storeContactPhone}`'],
    BRANCH_PHONE_EDITED: [SD, "const phoneEdited = branchDraft.phone !== (b.phone || '');", 'const phoneEdited = true;'],
    BRANCH_PHONE_NEVER: [SD, "const phoneEdited = branchDraft.phone !== (b.phone || '');", 'const phoneEdited = false;'],
    BRANCH_PHONE_NULL: [SD, "branchDraft.phone !== (b.phone || '');", 'branchDraft.phone !== b.phone;'],
    BRANCH_PHONE_SPREAD: [SD, '...(phoneEdited ? { phone: branchDraft.phone } : {}),', 'phone: branchDraft.phone,'],
    // STORE-BRANCH-MIRROR — ما قبل الإصلاح (يُطبَّع رقمٌ لم يُرسل في نسخة الصفحة) · ويُمحى منها.
    BRANCH_MIRROR_ALWAYS: [SD, '...(phoneEdited ? { phone: toLatinDigits(branchDraft.phone).trim().slice(0, 24) || null } : {}),',
        'phone: toLatinDigits(branchDraft.phone).trim().slice(0, 24) || null,'],
    BRANCH_MIRROR_BLANKS: [SD, '...(phoneEdited ? { phone: toLatinDigits(branchDraft.phone).trim().slice(0, 24) || null } : {}),',
        'phone: phoneEdited ? toLatinDigits(branchDraft.phone).trim().slice(0, 24) || null : null,'],
    // VS-BRANCH-NORM-UNTESTED — والرقمُ المُرسل في نسخة الصفحة: خاماً · بلا تحويل الأرقام · بلا تقليم.
    BRANCH_MIRROR_RAW: [SD, 'phone: toLatinDigits(branchDraft.phone).trim().slice(0, 24) || null } : {}),', 'phone: branchDraft.phone || null } : {}),'],
    BRANCH_MIRROR_NO_LATIN: [SD, 'phone: toLatinDigits(branchDraft.phone).trim().slice(0, 24) || null } : {}),', 'phone: branchDraft.phone.trim().slice(0, 24) || null } : {}),'],
    BRANCH_MIRROR_NO_TRIM: [SD, 'phone: toLatinDigits(branchDraft.phone).trim().slice(0, 24) || null } : {}),', 'phone: toLatinDigits(branchDraft.phone).slice(0, 24) || null } : {}),'],
    // VS-ARGS-CONFIRM — يُقرأ ما يُرسل بعد سؤال المحو (ينتظر إنساناً)، بإغلاق رسم الضغط وأساسٍ وصل أثناءه.
    ARGS_AFTER_CONFIRM: { [SD]: [
        { anchor: '        const cardArgs = card.args();\n', to: '' },
        { anchor: "if (phone.kind === 'erase' && !(await customConfirm(contactEraseConfirm(platformSettings)[isRTL ? 0 : 1]))) return;\n",
            to: "if (phone.kind === 'erase' && !(await customConfirm(contactEraseConfirm(platformSettings)[isRTL ? 0 : 1]))) return;\n            const cardArgs = card.args();\n" },
    ] },
    // VS-REASON-STYLE-UNTESTED — سطرُ السبب يُقصّ في سطرٍ واحد (العيبُ الأصليّ بالأنماط) · يُخفى · لا يُرى ولا يلتفّ (سمةُ `hidden` وشفافيّةٌ تامّة).
    REASON_NOWRAP: [SD, REASON_STYLE, REASON_STYLE + ", whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis'"],
    REASON_DISPLAY_NONE: [SD, REASON_STYLE, REASON_STYLE + ", display: 'none'"],
    REASON_INVISIBLE: [SD, REASON_STYLE, `<div hidden id="${ADDR_REASON_ID}" style={{ fontSize: '0.78rem', opacity: 0, lineHeight: 1.7, visibility: 'hidden', whiteSpace: 'pre'`],
    // VS-CONTACT-NO-REFILL — رقمُ التواصل لا يُملأ حين يصل · يُملأ فوق ما كتبه التاجر · يُملأ بلا أساسه · لا يُعاد الأثرُ حين يصل.
    CONTACT_REFILL_NEVER: [SD, 'if (editPhone === editPhoneBase.current && editPhone !== storeContactPhone) {', 'if (false) {'],
    CONTACT_REFILL_OVER: [SD, 'if (editPhone === editPhoneBase.current && editPhone !== storeContactPhone) {', 'if (storeContactPhone !== editPhoneBase.current) {'],
    CONTACT_REFILL_NO_BASE: [SD, '{ editPhoneBase.current = storeContactPhone; setEditPhone(storeContactPhone); }', '{ setEditPhone(storeContactPhone); }'],
    CONTACT_REFILL_DEPS: [SD, '}, [storeContactPhone, editPhone]);', '}, [editPhone]);'],
};
/** `[الملفّ، المرساة، البديل]` ⇒ ما يُحقن — أو كسرةٌ بأكثر من تعديلٍ مكتوبةٌ كما تُحقن. */
const mut = (k) => (Array.isArray(X[k]) ? at(...X[k]) : X[k]);

/* ═════════════════════════ التشغيل ═════════════════════════ */
/** السيناريوهاتُ بأسمائها — تُشغَّل كلُّها بلا كسرة، ثمّ تحت كلّ كسرةٍ دقيقة (`kx`). */
const SCEN = [
    ['field', '① حقلُ التواصل يُبقي الأرقامَ و«+» في أوّله («+966 50 123 4567» ⇒ «+966501234567»، والعربيّةُ تُقرأ) ونوعُه tel', contactField, fieldOk],
    ['invalid', '② رقمان متلاصقان أو رقمٌ ناقص ⇒ رسالةُ «رقمُ التواصل غيرُ صحيح» بنصّها ولا كتابةَ واحدة (لا ضريبة ولا رقم ولا بطاقة)', invalidContact, invalidOk],
    ['canon', '③ «+966 50 123 4567» ⇒ updateProfile({contactPhone:"0501234567"}, "A") ويصل الصفَّ وصفحةَ المتجر', canonical, canonicalOk],
    ['eraseNo', '④ محوُ الرقم يُسأل بنصّ «حسابي»، و«لا» ⇒ لا كتابةَ ولا رسالة والمحرّرُ مفتوحٌ يقبل الحفظ', erase, eraseNoOk, false],
    ['eraseYes', '⑤ و«نعم» ⇒ updateProfile({contactPhone:""}, "A") ورسالةُ «وحُذف رقم التواصل» والمحرّرُ يُغلق', erase, eraseYesOk, true],
    ['vatU', '⑥أ تاجرٌ لم يُجب عن الضريبة يحفظ نبذتَه ⇒ saveStoreVat لا تُنادى ووضعُه يبقى بلا جواب', vatUntouched, untouchedOk],
    ['vatT', '⑥ب رقمٌ ضريبيٌّ كُتب ⇒ saveStoreVat مرّةً واحدة بالرقم و«مسجَّل»', vatTyped, typedOk],
    ['vatBad', '⑥ج رقمٌ ضريبيٌّ ناقص ⇒ رسالتُه ولا كتابةَ واحدة (ولا رقمُ التواصل الصالح ولا النبذة)', vatInvalid, vatInvalidOk],
    ['pending', '⑦أ أثناء الحفظ: زرّا «إلغاء» و«جاري الحفظ…» معطَّلان، النقرةُ لا تُغلق، ومقبضُ حفظٍ سابق لا يبدأ ثانياً — ورسالةٌ واحدة', pendingSave, pendingOk],
    ['openWhile', '⑦ب أثناء الحفظ والمحرّرُ مغلق: «تعديل البروفايل» لا يفتحه ولو تجاوز النقرُ «disabled»، ويفتحه بعد الحفظ', openWhileSaving, openWhileOk],
    ['midSave', '⑧أ تبدّلُ الحساب والرقمُ الضريبيُّ في الطريق ⇒ لا رقمَ ولا بطاقةَ بعده، «تبدّل الحساب» مرّةً واحدة، والمحرّرُ مغلقٌ فوراً وبعد العودة', switchMidSave, midSaveOk],
    ['atImport', '⑧ب تبدّلُ الحساب أثناء تحميل العميل ⇒ لا نداءَ للبطاقة بتوكن الحساب الآخر، و«تبدّل الحساب» لا «تحقّق من اتصالك»', switchAtImport, atImportOk],
    ['idle', '⑧ج تبدّلُ الحساب والمحرّرُ مفتوحٌ بلا حفظ ⇒ يُغلَق، فلا يعود بما كُتب لمتجرٍ آخر', idleSwitch, idleOk],
    ['legacy', '⑨أ النبذةُ الافتراضيّة القديمة (يمسكها الحارس) لم تُمسّ ⇒ الرقمان يُحفظان ولا تُرسل النبذة', legacyBio, legacyOk],
    ['claim', '⑨ب نبذةٌ عُدّلت بادّعاءٍ سعريّ ⇒ رسالتُه قبل أيّ كتابة', claimBio, claimOk],
    ['av', '⑩ الشعارُ بلا تبدّل ⇒ يُكتب لصاحب الصفحة ويُعكس في ملفّه', avatar, avatarCtlOk, ''],
    ['avFull', '⑩أ تبدّلُ الحساب أثناء رفع الشعار ⇒ لا يُكتب في بطاقة أحد، و«تبدّل الحساب»', avatar, avatarStopOk, 'full'],
    ['avMem', '⑩ب وذاكرةُ الجلسة وحدها تبدّلت (الشاشةُ لم تتبع) ⇒ كذلك', avatar, avatarStopOk, 'memory'],
    ['avRet', '⑩ج وتبدّلَ ثمّ عاد أثناء الرفع ⇒ يُكتب لصاحبه بلا رسالة (الشعارُ لا يمرّ بالمحرّر — SEG32-1)', avatar, avatarCtlOk, 'return'],
    ['saveDuring', '⑩د حفظٌ ينجح أثناء الرفع فيُغلق المحرّر ⇒ يُكتب الشعارُ بلا «تبدّل الحساب»، ولا تعود الصفحةُ إلى ما قبل الحفظ', saveDuringUpload, saveDuringOk],
    ['timeout', '⑪ البطاقةُ لا تُجيب ⇒ عند PROFILE_WRITE_TIMEOUT_MS بالضبط رسالةُ التأخّر، والزرُّ يعود ويُعيد الحفظ', timeoutFlow, timeoutOk, 'T'],
    ['hint', '⑫ القاعدةُ ترفض النبذةَ بـPRICE_CLAIM_NOT_ALLOWED ⇒ رسالةُ الادّعاء والمحرّرُ مفتوحٌ بما كُتب', hintFlow, hintOk],
    ['kept', '⑬أ ما حُفظ يبقى: الصفحةُ تعرض النبذةَ والعنوانَ كما خزّنتهما القاعدة، والفتحُ التالي يبدأ بهما، والحفظُ التالي لا يُعيد القديم', keptAfterSave, keptOk],
    ['erased', '⑬ب عنوانٌ مُحي يبقى ممحوّاً في الصفحة والمحرّر والحفظِ التالي', erasedAddress, erasedOk],
    ['keptNoData', '⑬ج القاعدةُ كتبت ولم تُعِد الصفّ ⇒ يُعكس ما أُرسل مطبَّعاً', keptAfterSave, keptOk, true],
    ['edit1Logo', '⑭ (a) ?edit=1 يُفتح بعد الحمولة على العنوان المحفوظ، وشعارٌ ثمّ «حفظ» بلا كتابة ⇒ لا يُرسل العنوانُ ولا يُمحى', edit1Logo, edit1LogoOk],
    ['edit1Bio', '⑮ (b) ?edit=1 ثمّ النبذةُ وحدها ⇒ p_address = null والعنوانُ باقٍ في الصفّ', edit1Bio, edit1BioOk],
    ['failed', '⑯ (c) الحمولةُ تعذّرت ⇒ حقلُ العنوان مقفلٌ وتحته «تعذّر تحميل عنوانك» مربوطاً به (عربيّاً وإنجليزيّاً)، وحفظُ رقم التواصل لا يمسّه', payloadFailed, failedOk],
    ['late', '⑰ (d) فُتح قبل الحمولة ⇒ العنوانُ مقفلٌ وتحته «يُحمَّل» ثمّ يُملأ حين تصل، والنبذةُ تتبع الدليلَ ما لم تُمسّ ولا تتبعه بعد الكتابة', lateLoad, lateOk],
    ['touched', '⑱ (d2) صفٌّ يصل والتاجرُ يكتب العنوان ⇒ يبقى ما كتبه ويُحفظ في التالي، والصفحةُ تعرض الصفّ', touchedKept, touchedOk],
    ['otherDev', '⑲ (e) جهازٌ آخر غيّر العنوان ⇒ حفظُ رقم التواصل وحده لا يُعيد القديم', otherDevice, otherOk],
    ['otherDevBio', '⑳ (e2) وغيّر النبذة ⇒ حفظُ العنوان وحده تعرض الصفحةُ بعده صفَّ القاعدة كلَّه، والفتحُ التالي عليه بلا نداء', otherDeviceBio, otherBioOk],
    ['fRow', '㉑ (f) TQ-3: صفُّ القاعدة غيرُ تقليم المتصفّح (٥٠٠ وجهٍ · عنوانٌ فوق سقفه يبدأ بسطر) ⇒ الصفحةُ والمحرّرُ التالي عليه، والحفظُ بعده بلا نداء', storedRow, storedOk],
    ['fNoData', '㉑ب (f) وبلا صفٍّ من القاعدة ⇒ يُطبَّع ما أُرسل كما تطبّعه (`cardText`): المسافةُ وحدها تُقلَّم، والقصُّ عند ٣٠٠ محرف', storedRow, storedOk, true],
    ['adminNav', '㉒ (g) أدمنٌ يحفظ عنوانَ «أ» وينتقل إلى «ب» قبل الجواب ⇒ لا يُكتب في صفّ «ب» المعروض', adminNav, adminNavOk],
    ['staleNav', '㉓ (g2) من «ب» إلى «أ» بـ?edit=1 والحمولةُ في الطريق ⇒ لا يُفتح المحرّرُ على رسم «ب»: يُفتح حين تصل بطاقةُ «أ»، بعنوانه', staleNav, staleOk],
    ['header', '㉔ (h) الحمولةُ تصل الصفحة ⇒ العنوانُ في رأسها بعد وصولها', headerShows, headerOk],
    ['noChange', '㉕ (i) لا تغيير ⇒ لا نداءَ ولا كتابة، و«تم الحفظ» والمحرّرُ يُغلق', noChange, noChangeOk],
    ['lri', '㉖ (j) CONTACT-2: رقمُ التواصل في النبذة الافتراضيّة معزولُ الاتّجاه (U+2066 … U+2069) عربيّاً وإنجليزيّاً', isolatedNumber, isolatedOk],
    ['branch', '㉗ (k) CONTACT-1: تعديلُ اسم فرعٍ رقمُه «800…» محفوظ (ولآخرَ بلا رقم) ⇒ setCard بلا phone ويُحفظ، ورقمُه في الصفحة كما وصل', branchEdit, branchOk],
    ['branchPhone', '㉗ب ورقمٌ كُتب بأرقامٍ عربيّةٍ ومسافتين ⇒ يُرسل كما كُتب ويُعرض مطبَّعاً كما يخزّنه المستودعُ والقاعدة', branchEdit, branchPhoneOk, BRANCH_TYPED],
    ['cancel', '㉘ «إلغاء» بعد الكتابة والدليلُ تغيّر ⇒ الفتحُ التالي على المحفوظ، وحفظُه بلا نداء', cancelReopen, cancelOk],
    ['vatSwitch', '㉙ الرقمُ الضريبيُّ وحده والحسابُ يتبدّل أثناءه ⇒ «تبدّل الحساب» ولو لم يبقَ للبطاقة ما تكتبه', vatSwitch, vatSwitchOk],
    ['noResend', '㉚ حُفظ العنوانُ وتعذّر رقمُ التواصل ⇒ الحفظُ التالي لا يُعيد العنوان', noResend, noResendOk],
    ['noDataAddr', '㉛ كُتب العنوانُ وحده ولم يُعَد صفّ ⇒ يُعكس العنوانُ وحده والنبذةُ كما هي', noDataHalf, ndAddrOk, 'address'],
    ['noDataBio', '㉛ب والنبذةُ وحدها ⇒ تُعكس هي والعنوانُ كما هو', noDataHalf, ndBioOk, 'bio'],
    ['noAddr', '㉜ لا عنوانَ محفوظ (NULL) ⇒ الحقلُ معروفٌ فارغٌ يُكتب فيه، ويُحفظ', noAddress, noAddressOk],
    ['edit1Manual', '㉝ ?edit=1 والحمولةُ في الطريق ففُتح المحرّرُ باليد وكُتب ⇒ وصولُها لا يُعيد فتحَه فوق النبذة ورقم التواصل والرقم الضريبيّ، والحفظُ يُرسلها', edit1Manual, edit1ManualOk],
    ['argsLate', '㉞ الحمولةُ تصل والحفظُ ينتظر الرقمَ الضريبيّ ⇒ يُرسل ما كان لحظةَ الضغط: العنوانُ لا يُرسل ولا يُمحى', argsLate, argsLateOk],
    ['edit1Fail', '㉟ ?edit=1 والحمولةُ تتعذّر ⇒ يُفتح المحرّرُ مع ذلك', edit1Fail, edit1FailOk],
    ['argsConfirm', '㊱ محوُ رقم التواصل وتصل الحمولةُ وسؤالُه مفتوح ⇒ يُرسل ما كان لحظةَ الضغط: العنوانُ لا يُرسل ولا يُمحى، وبلا نبذةٍ لا نداء', argsConfirm, argsConfirmOk],
    ['dirLate', '㊲ فُتح المحرّرُ قبل ملفّ المتجر ⇒ رقمُ التواصل يُملأ حين يصل إن لم يُمسّ (ولا يُرسله الحفظ)، وما كُتب قبله يبقى ويُحفظ', dirLate, dirLateOk],
].map(([id, label, fn, ok, ...args]) => ({ id, label, fn, ok, args }));

/** النصوصُ المتوقَّعة من نسخةٍ بلا كسرات: كسرةٌ في `accountEdit.ts` لا تُغيّر ما يُقارَن به. */
const expectedTexts = () => {
    const ref = makeWorld();
    const acc = ref.mod(ACC), pw = ref.mod(PW), pc = ref.mod(PC), hp = ref.mod(HELPERS);
    const T = {
        invalid: '⚠️ ' + acc.CONTACT_INVALID_TEXT[0],
        eraseConfirm: acc.contactEraseConfirm()[0],
        accountChanged: new pw.ProfileWriteError('account_changed').message,
        claim: '⚠️ ' + pc.priceClaimMessage(acc.STORE_BIO_LABEL[0], true),
        timeout: acc.storeCardFailText(new hp.TimeoutError(pw.PROFILE_WRITE_TIMEOUT_MS), false),
        conn: acc.storeCardFailText({ message: 'Failed to fetch' }, false),
        limit: pw.PROFILE_WRITE_TIMEOUT_MS,
        legacyFlagged: pc.hasPriceClaim(LEGACY_BIO) === true,
        serverOnlyPasses: pc.hasPriceClaim(SERVER_ONLY_CLAIM) === false && pc.hasPriceClaim(NEW_BIO) === false,
    };
    if (Object.values(T).some((v) => v === '' || v == null) || !T.accountChanged.includes('تبدّل الحساب')) {
        throw new Error('نصٌّ متوقَّعٌ فارغٌ أو غيرُ ما يُظنّ: ' + JSON.stringify(T));
    }
    return T;
};

const main = async () => {
    let pass = 0, fail = 0, stage = 'البدء';
    const check = (n, ok, d) => { console.log(`${ok ? '  ✓' : '  ✗'} ${n}`); if (!ok && d) console.log('      ' + d); if (ok) pass++; else fail++; };
    process.on('beforeExit', () => {
        console.log(`  ✗ تعلّق عند «${stage}»: وعدٌ لم يُحسم — والتعلّقُ فشلٌ لا نجاح`);
        process.exit(1);
    });
    const attempt = async (label, fn, ...args) => {
        stage = label;
        try { return await fn(...args); } catch (e) { return { error: String(e && e.stack || e) }; }
    };
    const show = (o) => JSON.stringify(o).slice(0, 900);
    globalThis.document = { documentElement: { lang: 'ar' } };

    const T = expectedTexts();
    const argsOf = (s) => s.args.map((a) => (a === 'T' ? T : a));
    const runOne = (s, mutation, label) => attempt(label, s.fn, mutation, ...argsOf(s));
    const passes = (s, o) => { try { return !o.error && s.ok(o, T) === true; } catch { return false; } };

    console.log('\n🧾 محرّرُ صفحة المتجر — `StoreDetails.tsx` نفسُه يُرسم ويُضغط فوق `useStorePage.ts` الحقيقيّ');
    for (const s of SCEN) { const o = await runOne(s, {}, s.label); check(s.label, passes(s, o), show(o)); }

    console.log('\n🔨 كسراتٌ مقصودة — ما لم تغيّره المراجعةُ الرابعة (كلٌّ على سيناريوه)');
    const byId = Object.fromEntries(SCEN.map((s) => [s.id, s]));
    const k = async (label, id, mutation, caught, why) => {
        const s = byId[id];
        const o = await runOne(s, mutation, '🔨 ' + label);
        check(`${label} ⇒ ${why}`, !o.error && !passes(s, o) && caught(o), show(o));
    };
    await k('الحقلُ يقبل أيَّ نصّ', 'field', M.FILTER_RAW, (o) => o.latin === '+966 50 123 4567', 'تبقى المسافاتُ في الحقل فيسقط ①');
    await k('الحقلُ بلا toLatinDigits', 'field', M.FILTER_NO_LATIN, (o) => o.latin === '+966501234567' && o.arabic === '', 'تختفي الأرقامُ العربيّة فيسقط ①');
    await k('الحقلُ بلا type="tel"', 'field', M.NO_TEL, (o) => o.type === undefined, 'لوحةُ الأرقام لا تظهر فيسقط ①');
    await k('بلا رفض الرقم غير الصالح', 'invalid', M.NO_VALID_GUARD, (o) => o.joined.sent.upd === 1 && o.joined.sent.cards === 1, 'يُحفظ رقمان متلاصقان رقماً واحداً فيسقط ②');
    await k('`contactEdit` يعدّ كلَّ رقمٍ صالحاً', 'invalid', M.VALID_ALWAYS, (o) => o.short.sent.upd === 1, 'يُحفظ «0501» رقمَ تواصل فيسقط ②');
    await k('«+966» لا تصير «05»', 'canon', M.NO_CANON, (o) => o.upd.length === 0 && same(o.alerts, [T.invalid]), 'يُرفض «+966 50…» رقماً غيرَ صحيح فيسقط ③');
    await k('بلا رقم المتجر في updateProfile', 'canon', M.NO_EXPECT_ID, (o) => o.upd.length === 1 && o.upd[0].argc === 1, 'يُكتب بلا حارس الحساب فيسقط ③');
    await k('المحوُ بلا سؤال', 'eraseNo', M.NO_CONFIRM, (o) => o.asked.length === 0 && o.upd.length === 1 && o.row === '', 'يُمحى الرقمُ وقد أراد «لا» فيسقط ④');
    await k('سؤالٌ بنصٍّ آخر', 'eraseNo', M.CONFIRM_TEXT, (o) => same(o.asked, ['هل تريد حذف الرقم؟']), 'لا يُقال للتاجر إن البوتين يعرضان رقماً آخر فيسقط ④');
    await k('«نعم» تُقرأ «لا»', 'eraseYes', M.CONFIRM_INVERTED, (o) => o.upd.length === 0 && o.alerts.length === 0, 'لا يُمحى الرقمُ بعد «نعم» فيسقط ⑤');
    await k('رسالةُ المحو كرسالة الحفظ', 'eraseYes', M.ERASE_TEXT, (o) => same(o.alerts, [SAVED]) && o.row === '', 'لا يعرف التاجرُ أن رقمه حُذف فيسقط ⑤');
    await k('الضريبةُ تُكتب في كلّ حفظ (الكسرةُ المسمّاة)', 'vatU', M.VAT_ALWAYS, (o) => same(o.vat, [['A', null]]) && o.status === 'not_registered', 'يُعلَن «غيرُ مسجّل» عن تاجرٍ لم يُجب فيسقط ⑥أ');
    await k('الضريبةُ لا تُكتب أبداً', 'vatT', M.VAT_NEVER, (o) => o.vat.length === 0 && o.store.vat_number === null, 'يضيع الرقمُ المكتوب و«تم الحفظ» تقول غير ذلك فيسقط ⑥ب');
    await k('بلا فحص الرقم الضريبي قبل الكتابة', 'vatBad', M.VAT_NO_GUARD, (o) => o.sent.vat === 1 && o.sent.upd === 1 && o.sent.cards === 1, 'يُرفض الرقمُ بعد أن كُتب ما سواه فيسقط ⑥ج');
    await k('زرُّ «إلغاء» يعمل أثناء الحفظ', 'pending', M.HEADER_ENABLED, (o) => o.domClick === true && o.openAfterDomClick === false, 'يُغلَق المحرّرُ والحفظُ جارٍ فيسقط ⑦أ');
    await k('الحفظُ بلا savingRef', 'pending', M.SAVE_NO_REF, (o) => o.cardsAfterStale === 2, 'يبدأ حفظٌ ثانٍ وتصل رسالتان فيسقط ⑦أ');
    await k('زرُّ الحفظ غيرُ معطَّل', 'pending', M.SAVE_ENABLED, (o) => o.saveDisabled === false && o.cardsAfterStale === 1, 'يبقى «حفظ» قابلاً للضغط أثناء الحفظ فيسقط ⑦أ');
    await k('الفتحُ بلا savingRef', 'openWhile', M.OPEN_NO_REF, (o) => o.openedByBypass === true, 'يُفتح المحرّرُ والحفظُ جارٍ فيسقط ⑦ب');
    await k('`go()` لا يسأل عن الحساب', 'midSave', M.GO_NO_LIVE, (o) => o.upd === 1, 'يُرسَل رقمُ التواصل بعد التبدّل فيسقط ⑧أ');
    await k('بلا الحارسين اللذين يجعلانها مرّةً واحدة', 'midSave', M.HALT_TWICE,
        (o) => o.alerts.length === 1 && o.alerts[0].split(T.accountChanged).length - 1 === 2, 'تُقال «تبدّل الحساب» مرّتين فيسقط ⑧أ');
    await k('بلا السؤال بعد التحميل', 'atImport', M.CARD_NO_LIVE, (o) => o.cards.length === 1 && o.cards[0].sess === 'B' && o.rowB.bio === NEW_BIO, 'تُكتب نبذةُ المتجر في بطاقة الحساب الآخر فيسقط ⑧ب');
    await k('رفضُ التبدّل يُقرأ عطلَ اتصال', 'atImport', M.CARD_NO_HALT, (o) => same(o.alerts, ['⚠️ ' + T.conn]), 'يُقال «تحقّق من اتصالك» عن حسابٍ تبدّل فيسقط ⑧ب');
    await k('بلا إغلاق المحرّر عند التبدّل', 'idle', M.NO_OWNER_EFFECT, (o) => o.editorBack === true && o.header === 'إلغاء', 'يعود المحرّرُ مفتوحاً بما كُتب فيسقط ⑧ج');
    await k('النبذةُ تُفحص ولو لم تُمسّ', 'legacy', M.BIO_ALWAYS, (o) => same(o.alerts, [T.claim]) && o.sent.vat === 0, 'تمنع نبذةٌ قديمةٌ حفظَ الرقمين فيسقط ⑨أ');
    await k('الادّعاءُ يُقال ولا يمنع', 'claim', M.BIO_NO_STOP, (o) => o.sent.vat === 1 && o.sent.cards === 1, 'يُكتب الرقمان والبطاقة قبل رفض القاعدة فيسقط ⑨ب');
    await k('الشعارُ لا يُعكس في الملفّ', 'av', M.AVATAR_NO_LOCAL, (o) => o.cards.length === 1 && o.storeUpdates === 0, 'يبقى الشعارُ القديمُ في الصفحة فيسقط ⑩');
    await k('الشعارُ يُعكس بنسخة الملفّ من بدء الرفع', 'saveDuring', M.AVATAR_STALE_SPREAD,
        (o) => o.page.bio === OLD_BIO && o.row.bio === NEW_BIO && o.page.avatar === LOGO_URL, 'تعود الصفحةُ إلى النبذة القديمة بعد حفظها فيسقط ⑩د');
    await k('الشعارُ يشترط جلسةَ المحرّر (ما قبل SEG32-1)', 'saveDuring', M.AVATAR_EDITOR_SESSION,
        (o) => same(o.alerts, [SAVED, '⚠️ ' + T.accountChanged]) && o.cards.length === 1 && o.row.avatar === null,
        'يُقال «تبدّل الحساب» عن حسابٍ لم يتبدّل ولا يُكتب الشعارُ فيسقط ⑩د');
    await k('الشعارُ بلا حارس', 'avFull', M.AVATAR_NO_GUARD, (o) => o.cards.length === 1 && o.cards[0].sess === 'B' && o.rowB === LOGO_URL, 'يُكتب الشعارُ في بطاقة الحساب الآخر فيسقط ⑩أ');
    await k('الشعارُ بلا سؤال ذاكرة الجلسة', 'avMem', M.AVATAR_NO_OWNER, (o) => o.cards.length === 1 && o.rowB === LOGO_URL, 'يُكتب في بطاقة الحساب الآخر قبل أن تتبعه الشاشة فيسقط ⑩ب');
    await k('البطاقةُ بلا withTimeout', 'timeout', M.NO_WITH_TIMEOUT, (o) => o.pending.length === 0 && o.alerts.length === 0 && o.after.enabled === false, 'يدور الزرُّ إلى الأبد فيسقط ⑪');
    await k('storeCardFailText بلا فرع التأخّر', 'timeout', M.NO_TIMEOUT_TEXT, (o) => same(o.alerts, ['⚠️ ' + T.conn]), 'يُقال «تحقّق من اتصالك» عن خادمٍ تأخّر فيسقط ⑪');
    await k('savingRef لا يُحرَّر', 'timeout', M.SAVING_KEPT, (o) => o.after.enabled === true && o.cards === 1, 'يبدو الزرُّ جاهزاً ولا يحفظ فيسقط ⑪');
    await k('السقفُ ضعفُ PROFILE_WRITE_TIMEOUT_MS', 'timeout', M.TIMEOUT_DOUBLE, (o) => same(o.pending, [2 * T.limit]) && o.alerts.length === 0, 'لا تصل الرسالةُ عند السقف فيسقط ⑪');
    await k('تلميحُ الادّعاء لا يُقرأ', 'hint', M.HINT_IGNORED, (o) => same(o.alerts, ['⚠️ ' + T.conn]), 'يُعاد الحفظُ بلا نهاية على «تحقّق من اتصالك» فيسقط ⑫');
    await k('فشلُ البطاقة لا يُعدّ', 'hint', M.CARD_FAIL_DROPPED, (o) => same(o.alerts, [SAVED]) && !o.open, 'يُقال «تم الحفظ» ويُغلق المحرّرُ على نبذةٍ رُفضت فيسقط ⑫');

    console.log('\n🔬 كسراتٌ دقيقة — ما غيّرته المراجعةُ الرابعة: تُشغَّل تحتها السيناريوهاتُ كلُّها، ويسقط ما سُمّي وحده ولسببه');
    const kx = async (key, names, reason, why) => {
        const mutation = mut(key), fall = names.split(' ');
        // متوازيةً: كلُّ سيناريو عالَمٌ مستقلّ (خادمٌ وReact ووحداتٌ تُحمَّل له وحده)، والانتظارُ فيها مؤقّتاتٌ لا حساب.
        const outs = Object.fromEntries(await Promise.all(SCEN.map(async (s) => [s.id, await runOne(s, mutation, `🔬 ${key} · ${s.id}`)])));
        const failed = SCEN.filter((s) => !passes(s, outs[s.id])).map((s) => s.id);
        const exact = same(failed, SCEN.map((s) => s.id).filter((id) => fall.includes(id))) && fall.every((id) => byId[id]);
        let r = false;
        try { r = exact && reason(outs, T) === true; } catch { r = false; }
        check(`${key} ⇒ ${why} [${fall.join(' · ')}]`, r,
            exact ? 'السببُ غيرُ المقصود: ' + show(Object.fromEntries(fall.map((id) => [id, outs[id]])))
                : `سقط: [${failed.join(', ')}] — والمسمّى: [${fall.join(', ')}]` + (failed[0] ? ' · ' + show(outs[failed[0]]) : ''));
    };
    await KX(kx);

    console.log(`\n${fail === 0 ? '✅' : '❌'} ${pass} ناجح · ${fail} فاشل`);
    stage = 'انتهى';
    process.exitCode = fail === 0 ? 0 : 1;
    process.removeAllListeners('beforeExit');
};

/** الكسراتُ الدقيقة: `kx(مفتاحُ X، ما يسقط بعينه (بمسافات)، السببُ على مخرجات السيناريوهات، الوصف)`. */
const KX = async (kx) => {
    const idle = (o, a) => same(o.noChange.cardArgs, [a]);   // ما أرسله حفظٌ لم يتغيّر فيه شيء
    const landedEmpty = (o) => o.late.landed.value === '';
    // ── useStoreCardFields.ts
    await kx('BIO_ALWAYS_SENT', 'legacy kept keptNoData edit1Logo failed touched otherDev otherDevBio fRow fNoData adminNav noChange cancel noResend noAddr argsConfirm dirLate',
        (o) => idle(o, { p_bio: OLD_BIO, p_address: null }), 'تُرسل النبذةُ ولم تُمسّ');
    await kx('ADDR_ALWAYS_SENT', 'legacy kept erased keptNoData edit1Logo edit1Bio failed late touched otherDev otherDevBio fRow fNoData noChange cancel noResend edit1Manual argsLate argsConfirm dirLate',
        (o) => o.otherDev.row === OLD_ADDRESS && o.failed.row === null, 'يُعاد العنوانُ القديم فوق ما كتبه جهازٌ آخر، ويمحو المجهولُ المحفوظ');
    await kx('ADDR_UNKNOWN_SENT', 'failed argsLate argsConfirm', (o) => o.failed.cards === 1 && o.failed.row === null && o.argsLate.row.address === null,
        'يُرسل الحقلُ المجهول فراغاً فيُمحى العنوانُ المحفوظ');
    await kx('NO_SKIP', 'legacy kept keptNoData edit1Logo failed otherDev otherDevBio fRow fNoData noChange cancel noResend argsConfirm dirLate', (o) => idle(o, { p_bio: null, p_address: null }), 'يُنادى الخادمُ ولم يتغيّر شيء');
    await kx('SENT_NO_BIO', 'touched', (o) => same(o.touched.cards[1], { p_bio: NEW_BIO, p_address: NEW_ADDRESS }), 'يُعيد الحفظُ التالي النبذةَ المحفوظة');
    await kx('SENT_NO_ADDR', 'noResend', (o) => same(o.noResend.cards[1], { p_bio: null, p_address: NEW_ADDRESS }), 'يُعيد الحفظُ التالي العنوانَ المحفوظ');
    await kx('SENT_BIO_UNGUARDED', 'noResend', (o) => same(o.noResend.cards[1], { p_bio: OLD_BIO, p_address: null }), 'نبذةٌ لم تُرسل يصير أساسُها فراغاً فتُرسل في التالي');
    await kx('SENT_ADDR_UNGUARDED', 'touched', (o) => o.touched.cards.length === 1 && o.touched.alerts[1] === SAVED && o.touched.row === X_ADDRESS, 'عنوانٌ لم يُرسل يصير مجهولاً فيُقال «تم الحفظ» ولا يُحفظ ما كُتب بعده');
    await kx('REFILL_BIO_NEVER', 'late', (o) => o.late.followed === OLD_BIO, 'لا تتبع النبذةُ التي لم تُمسّ ما وصل');
    await kx('REFILL_BIO_OVER', 'late', (o) => o.late.followed === OTHER_BIO && o.late.kept === OLD_BIO, 'يُكتب ما وصل فوق النبذة التي كتبها التاجر');
    await kx('REFILL_ADDR_OVER', 'touched', (o) => o.touched.mid.field === X_ADDRESS, 'يُكتب العنوانُ الواصل فوق ما كتبه التاجر');
    await kx('REFILL_ADDR_NEVER', 'late edit1Manual argsLate argsConfirm', landedEmpty, 'لا يُملأ العنوانُ حين تصل الحمولة');
    await kx('REFILL_ADDR_STRICT', 'late edit1Manual argsLate argsConfirm', landedEmpty, 'الحقلُ المجهول لا يُعدّ «لم يُمسّ» فلا يُملأ حين تصل الحمولة');
    await kx('REFILL_DEPS_EMPTY', 'late edit1Manual argsLate argsConfirm', landedEmpty, 'لا يُعاد الملءُ حين يتغيّر المحفوظ');
    await kx('PUT_BIO_NO_BASE', 'legacy kept keptNoData edit1Logo failed late otherDev otherDevBio fRow fNoData adminNav noChange cancel noResend noAddr argsConfirm dirLate',
        (o) => idle(o, { p_bio: OLD_BIO, p_address: null }), 'أساسُ النبذة فارغٌ فتُعدّ معدَّلةً دائماً');
    await kx('PUT_BIO_NO_VALUE', 'legacy kept keptNoData edit1Logo failed late otherDev otherDevBio fRow fNoData adminNav noChange cancel noResend noDataAddr noAddr argsConfirm dirLate',
        (o) => idle(o, { p_bio: '', p_address: null }), 'تُفتح النبذةُ فارغةً فيمحوها الحفظ');
    await kx('PUT_ADDR_NO_BASE', 'kept erased keptNoData touched otherDevBio fRow fNoData adminNav noResend noDataAddr noAddr',
        (o) => o.noAddr.cards.length === 0 && same(o.noAddr.alerts, [SAVED]) && o.noAddr.row === null, 'يبقى العنوانُ «مجهولاً» فيُقال «تم الحفظ» ولا يُحفظ');
    await kx('PUT_ADDR_NO_VALUE', 'legacy kept keptNoData edit1Logo edit1Bio late touched otherDev fRow fNoData staleNav noChange cancel noDataBio edit1Manual argsLate argsConfirm dirLate',
        (o) => idle(o, { p_bio: null, p_address: '' }) && o.otherDev.row === null, 'يُفتح العنوانُ فارغاً فيمحوه الحفظ (العيبُ الأصليّ)');
    await kx('PUT_ADDR_NULL', 'failed late edit1Manual argsLate argsConfirm', (o) => o.failed.field.value === null, 'قيمةُ المجهول null فيبقى في الحقل ما كان فيه');
    await kx('OPEN_BIO_ONLY', 'cancel', (o) => o.cancel.reopened.address === NEW_ADDRESS && o.cancel.reopened.bio === OTHER_BIO, 'يعود العنوانُ الذي أُلغي');
    await kx('OPEN_ADDR_ONLY', 'cancel', (o) => o.cancel.reopened.bio === NEW_BIO && o.cancel.reopened.address === OLD_ADDRESS, 'تعود النبذةُ التي أُلغيت');
    await kx('KNOWN_ALWAYS', 'failed late', (o) => !o.failed.field.disabled && !o.late.loading.disabled, 'يُكتب في العنوان المجهول');
    await kx('TEXT_JS_TRIM', 'fNoData', (o) => o.fNoData.pageBio === '\u{1F600}'.repeat(250)
        && o.fNoData.reopened.address === 'الرياض — حي الملقا ' + '\u{1F600}'.repeat(140) + '\uD83D', 'يُقصّ بوحدات UTF-16 (نصفُ وجه) ويُقلَّم السطرُ — غيرُ ما خزّنته القاعدة');
    await kx('ROW_NO_BIO', 'saveDuring kept otherDevBio fRow', (o) => o.otherDevBio.pageBio === OLD_BIO && o.fRow.pageBio === OLD_BIO, 'لا تُعرض نبذةُ الصفّ');
    await kx('ROW_NO_ADDR', 'kept erased touched otherDevBio fRow', (o) => o.touched.mid.header === false && o.erased.shownOld === true, 'لا يُعرض عنوانُ الصفّ');
    await kx('FALLBACK_BIO_UNSENT', 'noDataAddr', (o) => o.noDataAddr.pageBio === '', 'بلا صفٍّ تُعكس نبذةٌ لم تُرسل فراغاً');
    await kx('FALLBACK_ADDR_UNSENT', 'noDataBio', (o) => o.noDataBio.oldShown === false, 'بلا صفٍّ يُعكس عنوانٌ لم يُرسل فراغاً');
    await kx('NO_FALLBACK', 'keptNoData fNoData noDataAddr noDataBio', (o) => o.noDataAddr.newShown === false && o.noDataBio.pageBio === OLD_BIO, 'بلا صفٍّ لا يُعكس ما حُفظ');
    await kx('ADDR_CAP_500', 'fNoData', (o) => [...o.fNoData.reopened.address].length === 320 && o.fNoData.reopened.address.endsWith('\u{1F600}'.repeat(300)),
        'بلا صفٍّ يُعكس العنوانُ فوق سقف القاعدة — غيرُ ما خزّنته');
    // ── useStorePage.ts
    await kx('PATCH_NOOP', 'kept erased keptNoData touched otherDevBio fRow fNoData noDataAddr', (o) => o.kept.first.shownOld && o.kept.reopened.address === OLD_ADDRESS,
        '`patchOwner` لا يكتب فتبقى الصفحةُ والمحرّرُ على العنوان القديم');
    await kx('PATCH_ANY_STORE', 'adminNav', (o) => o.adminNav.after.leaked === true, 'يُكتب عنوانُ «أ» في صفّ «ب» المعروض');
    await kx('PAGE_MEMO_STUCK', 'kept erased keptNoData edit1Logo edit1Bio failed late touched otherDevBio fRow fNoData adminNav staleNav header branch branchPhone cancel noResend noDataAddr noDataBio noAddr edit1Manual argsLate edit1Fail argsConfirm',
        (o) => o.header.after === false, 'لا تصل الحمولةُ الصفحةَ');
    await kx('PAGE_NO_RESET', 'staleNav', (o) => o.staleNav.flight.reason === ADDR_FAILED[0] && o.staleNav.flight.busy === false,
        'تبقى حمولةُ «ب» بعد الانتقال فيُقال «تعذّر التحميل» عن عنوانٍ في الطريق');
    // ── StoreDetails.tsx
    await kx('STORED_ANY_OWNER', 'staleNav', (o) => o.staleNav.flight.value === B_ADDRESS, 'يظهر عنوانُ «ب» في حقل «أ»');
    await kx('STORED_UNKNOWN_EMPTY', 'failed late', (o) => !o.failed.field.disabled && o.failed.field.placeholder === ADDR_EXAMPLE && o.failed.field.reason === null,
        'يُفتح المجهولُ بديلاً فارغاً يُكتب فيه');
    await kx('STORED_NULL_ADDRESS', 'noAddr', (o) => o.noAddr.field.disabled && o.noAddr.field.reason === ADDR_FAILED[0], 'عنوانٌ NULL محفوظ يُقرأ «تعذّر التحميل» فيُقفل');
    await kx('STORED_BIO_EMPTY', 'legacy kept keptNoData late otherDevBio fRow fNoData cancel', (o) => o.legacy.field === '' && o.cancel.reopened.bio === '', 'تُفتح النبذةُ فارغة');
    await kx('CLAIM_BASE_LOST', 'legacy', (o, T) => same(o.legacy.alerts, [T.claim]), 'تُفحص النبذةُ القديمة ولم تُمسّ فتمنع الحفظ');
    await kx('OPEN_NO_CARD', 'cancel', (o) => o.cancel.reopened.bio === NEW_BIO && o.cancel.reopened.address === NEW_ADDRESS, 'يعود المحرّرُ بما أُلغي');
    await kx('EDIT1_NO_WAIT', 'edit1Logo edit1Manual staleNav', (o) => o.edit1Logo.openBefore === true && /زرّ «تعديل البروفايل» غائب/.test(o.edit1Manual.error),
        'يُفتح المحرّرُ قبل الحمولة (فلا زرَّ يفتحه باليد)');
    await kx('EDIT1_DEPS', 'edit1Logo edit1Bio edit1Fail staleNav', (o) => o.edit1Bio.opened === false && o.edit1Logo.opened === false && o.edit1Fail.opened === false,
        'لا يُفتح المحرّرُ حين تصل الحمولة أو تتعذّر');
    await kx('EDIT1_REOPENS', 'edit1Manual', (o) => same(o.edit1Manual.kept, { bio: OLD_BIO, phone: '0551112222', vat: '', address: OLD_ADDRESS })
        && same(o.edit1Manual.cards, []) && o.edit1Manual.upd.length === 0 && o.edit1Manual.vat.length === 0 && same(o.edit1Manual.alerts, [SAVED]),
    'يُعاد فتحُ المحرّر فوق ما كُتب حين تصل الحمولة، ثمّ «تم الحفظ» ولا شيءَ يُرسل');
    await kx('EDIT1_WAIT_OWNER', 'edit1Fail', (o) => o.edit1Fail.opened === false,
        'يُنتظر صاحبُ الحمولة فلا يُفتح المحرّرُ حين تتعذّر');
    await kx('ARGS_LATE', 'argsLate argsConfirm', (o) => same(o.argsLate.cards, [{ p_bio: NEW_BIO, p_address: '' }]) && o.argsLate.row.address === null
        && same(o.argsLate.alerts, [SAVED]), 'يُقرأ ما يُرسل بعد الانتظار فيُمحى العنوانُ ويُقال «تم الحفظ»');
    await kx('ARGS_NULL', 'vatU pending openWhile atImport saveDuring timeout hint kept erased keptNoData edit1Bio late touched otherDevBio fRow fNoData adminNav noResend noDataAddr noDataBio noAddr edit1Manual argsLate argsConfirm',
        (o) => same(o.edit1Bio.cards, []) && same(o.edit1Bio.alerts, [SAVED]), 'لا تُرسل البطاقةُ ويُقال «تم الحفظ»');
    await kx('CALL_SKIP_REMOVED', 'canon eraseYes vatT legacy kept keptNoData edit1Logo failed otherDev otherDevBio fRow fNoData noChange cancel noResend argsConfirm dirLate',
        (o, T) => same(o.noChange.cardArgs, []) && same(o.noChange.alerts, ['⚠️ ' + T.conn]), 'تُدخل البطاقةُ ولا تغييرَ فيها فيُقال «تعذّر الحفظ» عن حفظٍ لم يُرسل');
    await kx('GO_AFTER_ARGS', 'vatSwitch', (o) => same(o.vatSwitch.alerts, [SAVED]), 'لا يُقال «تبدّل الحساب» حين لا يبقى للبطاقة ما تكتبه');
    await kx('CALL_BIO_FIELD', 'touched otherDevBio adminNav noResend noAddr', (o) => same(o.otherDevBio.cards, [{ p_bio: OLD_BIO, p_address: NEW_ADDRESS }])
        && o.otherDevBio.row.bio === OLD_BIO, 'تُكتب النبذةُ القديمة فوق ما كتبه جهازٌ آخر');
    await kx('CALL_ADDR_FIELD', 'erased edit1Bio late touched edit1Manual argsLate argsConfirm', (o) => same(o.edit1Bio.cards, [{ p_bio: NEW_BIO, p_address: OLD_ADDRESS }]), 'يُرسل العنوانُ ولم يتغيّر');
    await kx('ROW_IGNORED', 'touched otherDevBio', (o) => o.otherDevBio.pageBio === OLD_BIO && o.touched.mid.header === false, 'لا يُعرض ما كتبه جهازٌ آخر في الصفّ');
    await kx('NO_SENT', 'touched noResend', (o) => o.noResend.cards.length === 2 && same(o.touched.cards[1], { p_bio: NEW_BIO, p_address: NEW_ADDRESS }), 'يُعاد ما حُفظ في الحفظ التالي');
    await kx('CARD_MIRROR_SENT', 'kept keptNoData touched otherDevBio fRow fNoData', (o) => o.fRow.pageBio === F_BIO, 'تعرض الصفحةُ ما أُرسل لا الصفَّ المخزَّن');
    await kx('MIRROR_NO_BIO', 'saveDuring kept keptNoData otherDevBio fRow fNoData noDataBio', (o) => o.kept.first.pageBio === OLD_BIO, 'لا تُعكس النبذةُ المحفوظة');
    await kx('MIRROR_NO_ADDR', 'kept erased keptNoData touched otherDevBio fRow fNoData noDataAddr', (o) => o.kept.first.shownOld && !o.kept.first.shownNew, 'لا يُعكس العنوانُ المحفوظ');
    await kx('MIRROR_BIO_ALWAYS', 'noDataAddr', (o) => o.noDataAddr.pageBio === '', 'تُمحى النبذةُ من الصفحة ولم تُرسل');
    await kx('MIRROR_ADDR_ALWAYS', 'noDataBio', (o) => o.noDataBio.oldShown === false, 'يُمحى العنوانُ من الصفحة ولم يُرسل');
    await kx('MIRROR_ADDR_TRUTHY', 'erased', (o) => o.erased.shownOld === true, 'يبقى العنوانُ الممحوّ في الصفحة');
    await kx('ADDR_NO_ARIA', 'failed late', (o) => o.failed.field === null, 'الحقلُ بلا اسمٍ يُقرأ');
    await kx('ADDR_NO_VALUE', 'kept keptNoData edit1Logo late touched otherDevBio fRow fNoData staleNav cancel edit1Manual argsLate argsConfirm', (o) => o.edit1Logo.field.value === '', 'لا يعرض الحقلُ العنوان');
    await kx('ADDR_NO_TYPING', 'kept erased keptNoData touched otherDevBio fRow fNoData adminNav noResend noDataAddr noAddr', (o) => o.noAddr.cards.length === 0 && o.noAddr.row === null, 'ما يُكتب في الحقل لا يصله');
    await kx('ADDR_ENABLED', 'failed late', (o) => !o.failed.field.disabled && o.failed.field.reason === ADDR_FAILED[0], 'المجهولُ غيرُ مقفل');
    await kx('ADDR_NOT_BUSY', 'late', (o) => o.late.loading.busy === false, 'لا يُعلن الحقلُ أنه يُحمَّل');
    await kx('ADDR_EXAMPLE_ALWAYS', 'failed late', (o) => o.failed.field.placeholder === ADDR_EXAMPLE && o.failed.field.disabled && o.failed.field.reason === ADDR_FAILED[0],
        'المقفلُ يعرض مثالاً كأنه يُكتب فيه');
    await kx('ADDR_REASON_SWAPPED', 'failed late', (o) => o.failed.field.reason === ADDR_LOADING[0] && o.late.loading.reason === ADDR_FAILED[0],
        'يُقال «يُحمَّل» عمّا تعذّر و«تعذّر» عمّا يُحمَّل');
    await kx('ADDR_FAILED_AR_ONLY', 'failed', (o) => o.failed.en.reason === ADDR_FAILED[0], 'رسالةُ التعذّر عربيّةٌ للإنجليزيّ');
    await kx('ADDR_LOADING_AR_ONLY', 'late', (o) => o.late.en.reason === ADDR_LOADING[0], 'رسالةُ التحميل عربيّةٌ للإنجليزيّ');
    await kx('ADDR_NOT_DIMMED', 'failed late', (o) => o.failed.field.opacity === 1 && o.late.loading.opacity === 1, 'المقفلُ لا يبدو مقفلاً');
    await kx('ADDR_REASON_HIDDEN', 'failed late', (o) => o.failed.field.reason === null && o.failed.field.describedBy === ADDR_REASON_ID
        && o.late.loading.reason === null, 'المقفلُ لا يقول لماذا، ويُشير إلى سطرٍ غائب');
    await kx('ADDR_REASON_ALWAYS', 'edit1Logo late staleNav noAddr', (o) => o.edit1Logo.field.reason === ADDR_FAILED[0] && o.noAddr.field.reason === ADDR_FAILED[0],
        'يُقال «تعذّر التحميل» تحت عنوانٍ وصل');
    await kx('ADDR_NOT_DESCRIBED', 'failed late', (o) => o.failed.field.describedBy === undefined && o.failed.field.reason === ADDR_FAILED[0],
        'السببُ ظاهرٌ ولا يُقرأ مع الحقل (قارئُ الشاشة لا يربطه به)');
    await kx('ADDR_DESCRIBED_ALWAYS', 'edit1Logo late staleNav noAddr', (o) => o.edit1Logo.field.describedBy === ADDR_REASON_ID && o.edit1Logo.field.reason === null,
        'الحقلُ المعروف يُشير إلى سطرٍ غائب');
    await kx('ADDR_REASON_IN_PLACEHOLDER', 'failed late', (o) => o.failed.field.placeholder === ADDR_FAILED[0] && o.late.loading.placeholder === ADDR_LOADING[0]
        && o.failed.field.reason === ADDR_FAILED[0], 'يعود السببُ مثالاً للحقل فيُقصّ في عرض الجوّال');
    await kx('LRI_AR', 'lri', (o) => o.lri.ar.includes('للتواصل: +971501234567') && o.lri.en.includes('\u2066'), 'الرقمُ في السطر العربيّ بلا عزل');
    await kx('LRI_EN', 'lri', (o) => o.lri.en.includes('Contact: +971501234567') && o.lri.ar.includes('\u2066'), 'الرقمُ في السطر الإنجليزيّ بلا عزل');
    await kx('BRANCH_PHONE_EDITED', 'branch', (o) => same(o.branch.refused, [true, false]), 'يُرسل رقمٌ لم يُمسّ فيُرفض تعديلُ الاسم');
    await kx('BRANCH_PHONE_NEVER', 'branchPhone', (o) => same(o.branchPhone.calls.map((c) => c[1]), [['address', 'nameAr']]), 'لا يُرسل رقمٌ كُتب');
    await kx('BRANCH_PHONE_NULL', 'branch', (o) => same(o.branch.calls.map((c) => c[1]), [['address', 'nameAr'], ['address', 'nameAr', 'phone']]) && same(o.branch.refused, [false, false]), 'فرعٌ بلا رقمٍ يُعدّ رقمُه معدَّلاً');
    await kx('BRANCH_PHONE_SPREAD', 'branch', (o) => same(o.branch.refused, [true, false]), 'يُرسل الرقمُ دائماً فيُرفض تعديلُ الاسم');
    await kx('BRANCH_MIRROR_ALWAYS', 'branch', (o) => same(o.branch.phones, ['8001234567', null]) && same(o.branch.refused, [false, false]),
        'رقمٌ لم يُرسل يُطبَّع في الصفحة فيُخالف ما في القاعدة');
    await kx('BRANCH_MIRROR_BLANKS', 'branch', (o) => same(o.branch.phones, [null, null]) && same(o.branch.refused, [false, false]),
        'رقمٌ لم يُرسل يُمحى من الصفحة');
    // ── المراجعةُ الخامسة (VS-*) ──
    await kx('BRANCH_MIRROR_RAW', 'branchPhone', (o) => same(o.branchPhone.phones, [BRANCH_TYPED, null]) && same(o.branchPhone.refused, [false]),
        'تعرض الصفحةُ الرقمَ كما كُتب لا كما خُزّن');
    await kx('BRANCH_MIRROR_NO_LATIN', 'branchPhone', (o) => same(o.branchPhone.phones, ['٠٥٠١٢٣٤٥٦٧', null]), 'تعرض الصفحةُ أرقاماً عربيّةً خزّنتها القاعدةُ لاتينيّة');
    await kx('BRANCH_MIRROR_NO_TRIM', 'branchPhone', (o) => same(o.branchPhone.phones, [' 0501234567 ', null]), 'تعرض الصفحةُ مسافتين قلّمتهما القاعدة');
    await kx('ARGS_AFTER_CONFIRM', 'argsConfirm', (o) => ['bio', 'plain'].every((k) => o.argsConfirm[k].cards.some((c) => c.p_address === '')
        && o.argsConfirm[k].row.address === null && same(o.argsConfirm[k].alerts, [ERASED])), 'يُمحى العنوانُ المحفوظ ويُقال «حُفظ» — ولو لم يكتب التاجرُ نبذة');
    await kx('REASON_NOWRAP', 'failed late', (o) => same(o.failed.field.flaws, ['overflow', 'textOverflow', 'whiteSpace']) && o.failed.field.reason === ADDR_FAILED[0]
        && same(o.late.loading.flaws, ['overflow', 'textOverflow', 'whiteSpace']), 'يُقصّ سطرُ السبب في سطرٍ واحد');
    await kx('REASON_DISPLAY_NONE', 'failed late', (o) => same(o.failed.field.flaws, ['display']) && o.late.loading.reason === ADDR_LOADING[0],
        'يُخفى سطرُ السبب ونصُّه في الشجرة');
    await kx('REASON_INVISIBLE', 'failed late', (o) => same(o.failed.field.flaws, ['hidden', 'opacity', 'visibility', 'whiteSpace']), 'لا يُرى سطرُ السبب ولا يلتفّ');
    await kx('CONTACT_REFILL_NEVER', 'dirLate', (o) => o.dirLate.untouched.after === '' && o.dirLate.untouched.contact === '0551112222',
        'يبقى حقلُ التواصل فارغاً ورقمُه ظاهرٌ على الصفحة');
    await kx('CONTACT_REFILL_OVER', 'dirLate', (o) => o.dirLate.typed.after === '0551112222' && same(o.dirLate.typed.upd, []), 'يُكتب الرقمُ الواصل فوق ما كتبه التاجر');
    await kx('CONTACT_REFILL_NO_BASE', 'dirLate', (o) => same(o.dirLate.untouched.upd, [{ data: { contactPhone: '0551112222' }, expectId: 'A', argc: 2 }]),
        'يُرسل الحفظُ رقماً لم يمسّه التاجر');
    await kx('CONTACT_REFILL_DEPS', 'dirLate', (o) => o.dirLate.untouched.after === '', 'لا يُعاد الملءُ حين يصل الرقم');
};

if (require.main === module) {
    main().catch((e) => { console.log('✗ تعذّر التشغيل: ' + (e && e.stack || e)); process.exit(1); });
} else {
    // لمِسبارٍ يُعيد سيناريو بعينه (التحقّقُ من عيبٍ قبل الإبلاغ عنه) — لا يُشغَّل شيءٌ عند الاستيراد.
    module.exports = { makeWorld, openEditor, ready, save, click, typeIn, nodes, textOf, headerToggle, saveBtn, phoneInput, bioInput, addressInput, addrState,
        vatInput, avatarInput, cardCalls, sent, M, X, mut, SCEN, expectedTexts };
}
