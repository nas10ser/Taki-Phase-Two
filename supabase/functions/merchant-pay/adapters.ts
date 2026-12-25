/**
 * adapters.ts — طبقة «مهايئ المزود» الموحدة (v12.81)
 *
 * القاعدة الذهبية (من المخطط المعتمد): الكود العام لا يعرف اسم أي مزود.
 * كل مزود ملف/كائن واحد يلتزم الواجهة الإلزامية:
 *   createHostedPayment(cfg, ctx) → { url, ref }
 *   verifyCredentials(cfg)        → { ok, error? }
 *   confirmPayment(cfg, ref, barcode) → { paid, amountSar, ref? }   ← نداء خادم→خادم دائماً
 *   verifyWebhook(cfg, evt)       → { sigOk, ref?, barcode? }
 *   refundPayment(cfg, ref, amountSar, reason, barcode?) → { ok, refundRef?, reason? }  (v14.96)
 *
 * قواعد أمان مشتركة ينفذها الموجّه (index.ts) فوق هذه الطبقة:
 *  - التأكيد النهائي حصراً بنداء خادم→خادم (لا يُصدَّق رد متصفح المشتري)
 *  - مطابقة المبلغ والعملة مع الحجز قبل التعليم كمدفوع
 *  - idempotency عبر UNIQUE(provider, payment_ref) في قاعدة البيانات
 *  - وللاسترداد: قفلٌ ذرّي في القاعدة **قبل** نداء المزوّد — فلا شيء في هذه
 *    الطبقة يمنع نداءين من ردّ المال مرّتين (v14.96)
 *
 * إضافة مزود جديد = كائن جديد هنا + سطر في ADAPTERS. لا شيء آخر
 * 🔴 v17.17 — وأُسقط المزوّدُ التجريبيُّ `sim` نهائياً (أمرُ ناصر قبل الرفع
 *    للمتجر): كان يختم الطلبَ «مدفوعاً» بلا أن يمرّ ريال.
 */

import { basicAuth, hmacSha256Hex, round2, sha256Hex, timingSafeEqual, toMinor } from './helpers.ts';

export interface GatewayCfg {
    provider: string;
    publishable_key: string | null;
    secret_key: string | null;
    webhook_secret: string | null;
    extra_config: Record<string, unknown>;
}

export interface PayCtx {
    barcode: string;
    amountSar: number;
    description: string;
    merchantId: string;
    buyerName: string;
    buyerEmail: string;
    /** عودة المتصفح بعد الدفع (تمر عبر op=return للتأكيد الخادمي ثم التحويل للموقع) */
    returnUrl: string;
    /** استقبال إشعارات المزود خادم→خادم */
    webhookUrl: string;
    /** صفحة وسيطة نستضيفها (payfort/hyperpay) — موقّعة HMAC */
    pageUrl: string;
    lang: 'ar' | 'en';
}

export interface CreatedPayment { url: string; ref: string; }
/**
 * نتيجة التأكيد الخادمي — **و`paid:true` يستلزم `amountSar` موجباً** (v15.79).
 *
 * 🔴 الخلل الذي أُغلق: المنادي (`applyConfirmed`) كان يستبدل المبلغَ الغائب
 *    بـ**إجمالي الفاتورة** نفسِه، فتنجح المقارنةُ `got >= expected` دائماً —
 *    أي أن أيَّ ردِّ تأكيدٍ بشكلِ نجاحٍ وبلا مبلغ كان يختم الطلبَ «مدفوعاً»
 *    بلا أن يمرّ ريال. فصار العقدُ هنا: **مبلغٌ مجهولٌ ليس نجاحاً**، ومن لا
 *    يستطيع أن يقول كم وصل لا يقول «وصل».
 * 🪤 ولذلك `amountSar` **إلزاميّ** في النوع لا اختياريّ: نسيانُه في مهايئٍ
 *    جديد يُسقط `npx tsc` بدل أن يصير ثغرةً صامتة.
 */
export interface ConfirmUnpaid { paid: false; amountSar?: number; ref?: string; reason?: string; }
export interface ConfirmPaid { paid: true; amountSar: number; ref?: string; reason?: string; }
export type ConfirmResult = ConfirmUnpaid | ConfirmPaid;
export interface WebhookEvt {
    headers: Record<string, string>;
    rawBody: string;
    body: Record<string, unknown>;
    query: URLSearchParams;
}
export interface WebhookCheck { sigOk: boolean; ref?: string; barcode?: string; reason?: string; }

/**
 * نتيجة استرداد لدى المزوّد (v14.96) — **عقدٌ ثلاثيّ لا ثنائيّ**، وهذا هو
 * الفرق بين «ردّ المال مرّة» و«ردّه مرّتين»:
 *
 *  • `{ ok: true }`  ⇒ المزوّد **قَبِل** الاسترداد (نُفّذ، أو دخل طابور تنفيذه).
 *                       لا يُعاد النداء بعدها أبداً.
 *  • `{ ok: false }` ⇒ رفضٌ **قاطع**، لم يتحرّك ريالٌ واحد ⇒ يجوز فكّ القفل
 *                       وإعادة المحاولة.
 *  • `throw`         ⇒ النتيجة **غير معلومة** (انقطاع شبكة، أو حالة غامضة من
 *                       المزوّد) ⇒ 🔴 لا يُفكّ القفل: فكّه يفتح باب استردادٍ
 *                       مزدوج، والمال هنا مال التاجر لا مال تاكي.
 */
export interface RefundResult { ok: boolean; refundRef?: string; reason?: string; }

export interface ProviderAdapter {
    createHostedPayment(cfg: GatewayCfg, ctx: PayCtx): Promise<CreatedPayment>;
    verifyCredentials(cfg: GatewayCfg): Promise<{ ok: boolean; error?: string }>;
    confirmPayment(cfg: GatewayCfg, ref: string, barcode: string): Promise<ConfirmResult>;
    verifyWebhook(cfg: GatewayCfg, evt: WebhookEvt): Promise<WebhookCheck>;
    /** payfort/hyperpay: صفحة وسيطة — البقية لا تحتاجها */
    renderPage?(cfg: GatewayCfg, ctx: PayCtx): Promise<string>;
    /**
     * استرداد فعليّ لدى المزوّد — «يردّ التاجر المال بنقرة واحدة» (v14.96).
     *
     * 🪤 **الاسترداد ليس خاملَ التكرار عند أيّ مزوّد في هذا الملف**: نداءان
     *    يعنيان استردادين. ميسر وتاب وبيتابس وهايبر باي بلا مفتاح تكرارٍ
     *    إطلاقاً؛ وتشيك‑أوت وبيفورت وحدهما يقبلان مفتاحاً نرسله ثابتاً مشتقّاً
     *    من رقم الطلب. فالحارس الحقيقي هو قفل القاعدة
     *    `taki_claim_booking_refund` **قبل** النداء — لا شيء في هذه الطبقة.
     * 🪤 و«٢٠٠ بجسمٍ فاشل» ليس نجاحاً: كل تطبيقٍ هنا يقرأ حقل الحالة نفسه.
     *
     * @param ref       مرجع الدفعة المخزَّن (`bookings.payment_ref`)
     * @param amountSar المبلغ بالريال — الجزئيّ ممكنٌ ببنيته، والمنادي يرسل الكامل
     * @param reason    سبب التاجر (يُرسل للمزوّد حيث يقبل وصفاً)
     * @param barcode   رقم الطلب — بيفورت وبيتابس يطلبانه مرجعاً للعملية الأصلية
     */
    refundPayment?(cfg: GatewayCfg, ref: string, amountSar: number, reason: string, barcode?: string): Promise<RefundResult>;
}

const str = (v: unknown): string => (v === null || v === undefined ? '' : String(v));

/**
 * مبلغٌ يصحّ أن يُقارَن بالفاتورة، أو `null` ⇒ «لا أعرف» (v15.79).
 *
 * 🪤 و`Number(undefined)` = `NaN` و`Number(null)` = **صفرٌ صالح**، وكلاهما كان
 *    يمرّ عبر `Number(j?.amount || 0)` فيخرج صفراً يبدو رقماً. الصفرُ هنا
 *    ليس «مجّاناً» بل «حقلٌ غائب» — ويُفرَّق عنه صراحةً.
 */
const amountOf = (v: unknown): number | null => {
    const n = Number(v);
    return Number.isFinite(n) && n > 0 ? round2(n) : null;
};

/**
 * عملةُ العملية: الريالُ وحده يُقارَن بفاتورتنا.
 * 🪤 ومقارنةُ المبلغ **عميّةٌ عن العملة**: ٩٥ ين ليست ٩٥ ريالاً. والغيابُ لا
 *    يُجرَّم (بعض المزوّدين لا يُعيد الحقل في ردّ الاستعلام) — ونُجرّم المُعلَن
 *    المخالف وحده.
 */
const sarOk = (v: unknown): boolean => {
    const c = str(v).toUpperCase();
    return !c || c === 'SAR';
};

const moyasar: ProviderAdapter = {
    async createHostedPayment(cfg, ctx) {
        const r = await fetch('https://api.moyasar.com/v1/invoices', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json', Authorization: basicAuth(cfg.secret_key || '') },
            body: JSON.stringify({
                amount: toMinor(ctx.amountSar),
                currency: 'SAR',
                description: ctx.description,
                callback_url: ctx.webhookUrl,
                success_url: ctx.returnUrl,
                metadata: { barcode: ctx.barcode, merchant_id: ctx.merchantId },
            }),
        });
        const j = await r.json().catch(() => ({}));
        if (!r.ok || !j?.url || !j?.id) throw new Error(`moyasar_create_failed:${r.status}:${str(j?.message)}`);
        return { url: String(j.url), ref: String(j.id) };
    },
    async verifyCredentials(cfg) {
        const r = await fetch('https://api.moyasar.com/v1/invoices?limit=1', {
            headers: { Authorization: basicAuth(cfg.secret_key || '') },
        });
        return r.ok ? { ok: true } : { ok: false, error: `moyasar_auth_${r.status}` };
    },
    async confirmPayment(cfg, ref) {
        const r = await fetch(`https://api.moyasar.com/v1/invoices/${encodeURIComponent(ref)}`, {
            headers: { Authorization: basicAuth(cfg.secret_key || '') },
        });
        const j = await r.json().catch(() => ({}));
        if (!r.ok) return { paid: false, reason: `moyasar_fetch_${r.status}` };
        if (str(j?.status) !== 'paid') return { paid: false, reason: `moyasar_${str(j?.status) || 'no_status'}` };
        if (!sarOk(j?.currency)) return { paid: false, reason: `moyasar_currency_${str(j?.currency)}` };
        // المبلغ عند ميسر بالهللات — والغائبُ منه «لا أعرف» لا صفر (v15.79)
        const amountSar = amountOf(Number(j?.amount) / 100);
        if (amountSar === null) return { paid: false, reason: 'moyasar_no_amount' };
        return { paid: true, amountSar, ref };
    },
    async verifyWebhook(cfg, evt) {
        // ميسر يرسل secret_token في الحمولة — ثم التأكيد الفعلي بجلب الفاتورة (server→server)
        const token = str(evt.body?.secret_token);
        if (cfg.webhook_secret && (!token || !timingSafeEqual(token, cfg.webhook_secret))) {
            return { sigOk: false, reason: 'bad_secret_token' };
        }
        const data = (evt.body?.data || {}) as Record<string, unknown>;
        const ref = str(data?.invoice_id) || str(data?.id) || str(evt.body?.id);
        const meta = (data?.metadata || {}) as Record<string, unknown>;
        return { sigOk: true, ref, barcode: str(meta?.barcode) };
    },
    /**
     * 📄 https://docs.moyasar.com/api/payments/05-refund-payment/
     *    `POST /v1/payments/{id}/refund` — المبلغ بالهللات (وحذفه = استرداد كامل)،
     *    والحالة بعده `refunded`، وحقل `refunded` يحمل المبلغ المسترَدّ فعلاً.
     * 🪤 ومرجعنا المخزَّن **فاتورة لا دفعة** (أنشأنا `invoice` في
     *    `createHostedPayment`) ونقطةُ الاسترداد على الدفعة — فنجلب الفاتورة
     *    ونأخذ دفعتها المدفوعة أوّلاً:
     *    📄 https://docs.moyasar.com/api/invoices/04-show-invoice/ (مصفوفة `payments`)
     * 🪤 ولا مفتاح تكرار عند ميسر: نداءان = استردادان.
     */
    async refundPayment(cfg, ref, amountSar) {
        const auth = basicAuth(cfg.secret_key || '');
        let paymentId = '';
        const inv = await fetch(`https://api.moyasar.com/v1/invoices/${encodeURIComponent(ref)}`, {
            headers: { Authorization: auth },
        });
        if (inv.ok) {
            const ij = await inv.json().catch(() => ({}));
            const list = (Array.isArray(ij?.payments) ? ij.payments : []) as Record<string, unknown>[];
            const paid = list.find((p) => p?.status === 'paid' || p?.status === 'captured');
            const already = list.find((p) => p?.status === 'refunded');
            // مسترَدّة أصلاً عند ميسر: نجاحٌ صادق لا رفضٌ يُبقي التاجر في حلقة إعادة
            if (!paid && already) return { ok: true, refundRef: str(already.id) };
            paymentId = str(paid?.id);
            if (!paymentId) return { ok: false, reason: 'moyasar_no_payment_on_invoice' };
        } else if (inv.status === 404) {
            paymentId = ref; // المرجع دفعة مباشرة لا فاتورة
        } else if (inv.status === 401 || inv.status === 403) {
            return { ok: false, reason: `moyasar_auth_${inv.status}` };
        } else {
            // لا نعرف حال الفاتورة ⇒ لا نُقدِم، ولا يُفكّ القفل
            throw new Error(`moyasar_invoice_lookup_${inv.status}`);
        }
        const r = await fetch(`https://api.moyasar.com/v1/payments/${encodeURIComponent(paymentId)}/refund`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json', Authorization: auth },
            body: JSON.stringify({ amount: toMinor(amountSar) }),
        });
        const j = await r.json().catch(() => ({}));
        if (r.status >= 500) throw new Error(`moyasar_refund_${r.status}`);
        if (!r.ok) return { ok: false, reason: `moyasar_refund_${r.status}:${str(j?.message) || str(j?.type)}`.slice(0, 160) };
        // ٢٠٠ بجسمٍ فاشل ليس نجاحاً — الحكم على الحالة والمبلغ المسترَدّ وحدهما
        const okBody = str(j?.status) === 'refunded' || Number(j?.refunded || 0) >= toMinor(amountSar);
        if (!okBody) return { ok: false, reason: `moyasar_status_${str(j?.status) || 'unknown'}` };
        return { ok: true, refundRef: str(j?.id) || paymentId };
    },
};

// ============================================================
// Tap (تاب) — charges API + صفحة دفع مستضافة
// ============================================================
const tap: ProviderAdapter = {
    async createHostedPayment(cfg, ctx) {
        const r = await fetch('https://api.tap.company/v2/charges/', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${cfg.secret_key || ''}` },
            body: JSON.stringify({
                amount: ctx.amountSar,
                currency: 'SAR',
                description: ctx.description,
                customer: { first_name: ctx.buyerName || 'TAKI', email: ctx.buyerEmail },
                source: { id: 'src_all' },
                redirect: { url: ctx.returnUrl },
                post: { url: ctx.webhookUrl },
                reference: { transaction: ctx.barcode, order: ctx.barcode },
                metadata: { barcode: ctx.barcode, merchant_id: ctx.merchantId },
            }),
        });
        const j = await r.json().catch(() => ({}));
        const url = j?.transaction?.url;
        if (!r.ok || !url || !j?.id) throw new Error(`tap_create_failed:${r.status}:${str(j?.errors?.[0]?.description)}`);
        return { url: String(url), ref: String(j.id) };
    },
    async verifyCredentials(cfg) {
        const r = await fetch('https://api.tap.company/v2/charges/list', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${cfg.secret_key || ''}` },
            body: JSON.stringify({ limit: 1 }),
        });
        return r.ok ? { ok: true } : { ok: false, error: `tap_auth_${r.status}` };
    },
    async confirmPayment(cfg, ref) {
        const r = await fetch(`https://api.tap.company/v2/charges/${encodeURIComponent(ref)}`, {
            headers: { Authorization: `Bearer ${cfg.secret_key || ''}` },
        });
        const j = await r.json().catch(() => ({}));
        if (!r.ok) return { paid: false, reason: `tap_fetch_${r.status}` };
        if (str(j?.status) !== 'CAPTURED') return { paid: false, reason: `tap_${str(j?.status) || 'no_status'}` };
        if (!sarOk(j?.currency)) return { paid: false, reason: `tap_currency_${str(j?.currency)}` };
        // تاب بوحداتٍ كبرى عشرية (كما في الإنشاء حرفياً) — لا بالهللات
        const amountSar = amountOf(j?.amount);
        if (amountSar === null) return { paid: false, reason: 'tap_no_amount' };
        return { paid: true, amountSar, ref };
    },
    async verifyWebhook(cfg, evt) {
        // تاب يرسل hashstring — لكن الحكم النهائي دائماً لجلب الـcharge بمفتاحنا
        // السري (لا يمكن لمهاجم أن يجعل API تاب يقول CAPTURED عن عملية وهمية).
        const id = str(evt.body?.id);
        const meta = (evt.body?.metadata || {}) as Record<string, unknown>;
        const refObj = (evt.body?.reference || {}) as Record<string, unknown>;
        if (!id) return { sigOk: false, reason: 'no_charge_id' };
        return { sigOk: true, ref: id, barcode: str(meta?.barcode) || str(refObj?.order) };
    },
    /**
     * 📄 https://developers.tap.company/reference/create-a-refund
     *    `POST https://api.tap.company/v2/refunds` بـ `{ charge_id, amount, currency, reason }`.
     *    والمبلغ **بوحدات كبرى عشرية** كما في إنشاء الـcharge حرفياً (الوثيقة:
     *    «حتى منزلتين عشريتين» لغير BHD/KWD/OMR) — لا بالهللات.
     *    و`reason` من مجموعة مغلقة: `duplicate | fraudulent | requested_by_customer`.
     * 📄 الحالات: https://developers.tap.company/reference/refunds
     *    REFUNDED/ACCEPTED/PENDING/IN_PROGRESS = قُبل ⇒ لا يُعاد أبداً.
     *    DECLINED/REJECTED/FAILED/RESTRICTED = رفضٌ قاطع.
     *    وTIMED_OUT/UNKNOWN غامضتان ⇒ استثناء يُبقي القفل (لا استرداد مزدوج).
     * 🪤 لا مفتاح تكرار عند تاب: نداءان = استردادان.
     */
    async refundPayment(cfg, ref, amountSar, reason, barcode) {
        const r = await fetch('https://api.tap.company/v2/refunds', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${cfg.secret_key || ''}` },
            body: JSON.stringify({
                charge_id: ref,
                amount: round2(amountSar),
                currency: 'SAR',
                reason: 'requested_by_customer',
                description: reason.slice(0, 200),
                reference: { merchant: barcode || ref },
                metadata: { barcode: barcode || '' },
            }),
        });
        const j = await r.json().catch(() => ({}));
        if (r.status >= 500) throw new Error(`tap_refund_${r.status}`);
        if (!r.ok) {
            return { ok: false, reason: `tap_refund_${r.status}:${str(j?.errors?.[0]?.description) || str(j?.message)}`.slice(0, 160) };
        }
        const st = str(j?.status).toUpperCase();
        if (/^(REFUNDED|ACCEPTED|PENDING|IN_PROGRESS)$/.test(st)) return { ok: true, refundRef: str(j?.id) || ref };
        if (/^(DECLINED|REJECTED|FAILED|RESTRICTED)$/.test(st)) {
            return { ok: false, reason: `tap_${st}:${str(j?.response?.message)}`.slice(0, 160) };
        }
        throw new Error(`tap_refund_unclear_${st || 'no_status'}`);
    },
};

// ============================================================
// PayTabs (بيتابس) — hosted page + توقيع server-key للـcallback
// ============================================================
const paytabs: ProviderAdapter = {
    async createHostedPayment(cfg, ctx) {
        const r = await fetch('https://secure.paytabs.sa/payment/request', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json', Authorization: cfg.secret_key || '' },
            body: JSON.stringify({
                profile_id: Number(str(cfg.extra_config?.profile_id)) || undefined,
                tran_type: 'sale',
                tran_class: 'ecom',
                cart_id: ctx.barcode,
                cart_currency: 'SAR',
                cart_amount: ctx.amountSar,
                cart_description: ctx.description,
                paypage_lang: ctx.lang,
                hide_shipping: true,
                callback: ctx.webhookUrl,
                return: ctx.returnUrl,
                customer_details: { name: ctx.buyerName || 'TAKI', email: ctx.buyerEmail, country: 'SA' },
            }),
        });
        const j = await r.json().catch(() => ({}));
        if (!r.ok || !j?.redirect_url || !j?.tran_ref) throw new Error(`paytabs_create_failed:${r.status}:${str(j?.message)}`);
        return { url: String(j.redirect_url), ref: String(j.tran_ref) };
    },
    async verifyCredentials(cfg) {
        // استعلام عن مرجع وهمي: 401 = مفاتيح خاطئة؛ أي رد آخر = المصادقة سليمة
        const r = await fetch('https://secure.paytabs.sa/payment/query', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json', Authorization: cfg.secret_key || '' },
            body: JSON.stringify({ profile_id: Number(str(cfg.extra_config?.profile_id)) || 0, tran_ref: 'TST0000000000000' }),
        });
        if (r.status === 401 || r.status === 403) return { ok: false, error: `paytabs_auth_${r.status}` };
        return { ok: true };
    },
    async confirmPayment(cfg, ref) {
        const r = await fetch('https://secure.paytabs.sa/payment/query', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json', Authorization: cfg.secret_key || '' },
            body: JSON.stringify({ profile_id: Number(str(cfg.extra_config?.profile_id)) || 0, tran_ref: ref }),
        });
        const j = await r.json().catch(() => ({}));
        if (!r.ok) return { paid: false, reason: `paytabs_query_${r.status}` };
        const st = str(j?.payment_result?.response_status);
        if (st !== 'A') return { paid: false, reason: `paytabs_${st || 'no_status'}` };
        if (!sarOk(j?.cart_currency)) return { paid: false, reason: `paytabs_currency_${str(j?.cart_currency)}` };
        // `cart_amount` بوحداتٍ كبرى (ريال) كما أُرسل في الإنشاء
        const amountSar = amountOf(j?.cart_amount);
        if (amountSar === null) return { paid: false, reason: 'paytabs_no_amount' };
        return { paid: true, amountSar, ref };
    },
    async verifyWebhook(cfg, evt) {
        // HMAC-SHA256 للجسم الخام بمفتاح الخادم — ثم استعلام تأكيدي server→server
        const sig = str(evt.headers['signature']);
        if (sig) {
            const calc = await hmacSha256Hex(cfg.secret_key || '', evt.rawBody);
            if (!timingSafeEqual(calc.toLowerCase(), sig.toLowerCase())) return { sigOk: false, reason: 'bad_signature' };
        }
        const ref = str(evt.body?.tran_ref) || str(evt.body?.tranRef);
        const barcode = str(evt.body?.cart_id) || str(evt.body?.cartId);
        if (!ref) return { sigOk: false, reason: 'no_tran_ref' };
        return { sigOk: true, ref, barcode };
    },
    /**
     * 📄 https://docs.paytabs.com/PT2-API-Endpoints/Integration-Types-Manuals/Own-Form/Own-Form-Step-7-Manage-Transactions/Own-Form-Step-7-Refund-Transaction/
     *    نفس نقطة `/payment/request` بـ `tran_type:'refund'` و`tran_ref` = مرجع
     *    البيع الأصلي، والمبلغ `cart_amount` **بوحدات كبرى** (ريال) كما في الإنشاء.
     *    والنجاح `payment_result.response_status = 'A'` وحدها؛ و`'P'` قيد التنفيذ
     *    (قُبل ⇒ لا يُعاد)، و`'H'` معلّقٌ لمراجعة ⇒ غامض فيُرفع استثناء.
     * 🪤 لا مفتاح تكرار: نداءان = استردادان.
     */
    async refundPayment(cfg, ref, amountSar, reason, barcode) {
        const r = await fetch('https://secure.paytabs.sa/payment/request', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json', Authorization: cfg.secret_key || '' },
            body: JSON.stringify({
                profile_id: Number(str(cfg.extra_config?.profile_id)) || undefined,
                tran_type: 'refund',
                tran_class: 'ecom',
                tran_ref: ref,
                cart_id: barcode || ref,
                cart_currency: 'SAR',
                cart_amount: round2(amountSar),
                cart_description: `TAKI refund ${barcode || ref} — ${reason}`.slice(0, 90),
            }),
        });
        const j = await r.json().catch(() => ({}));
        if (r.status >= 500) throw new Error(`paytabs_refund_${r.status}`);
        if (!r.ok) return { ok: false, reason: `paytabs_refund_${r.status}:${str(j?.message)}`.slice(0, 160) };
        const st = str(j?.payment_result?.response_status).toUpperCase();
        const msg = str(j?.payment_result?.response_message) || str(j?.message);
        if (st === 'A' || st === 'P') return { ok: true, refundRef: str(j?.tran_ref) || ref };
        if (!st || st === 'H') throw new Error(`paytabs_refund_unclear_${st || 'no_status'}:${msg}`.slice(0, 160));
        return { ok: false, reason: `paytabs_${st}:${msg}`.slice(0, 160) };
    },
};

// ============================================================
// Amazon Payment Services «بيفورت — PayFort سابقاً»
// توقيع SHA-256 بعبارتي request/response (تُخزنان في Vault)
// secret_key = SHA Request Phrase / webhook_secret = SHA Response Phrase
// extra_config: access_code, merchant_identifier, test_mode
// ============================================================
async function payfortSign(phrase: string, fields: Record<string, string>): Promise<string> {
    const keys = Object.keys(fields).filter((k) => k !== 'signature').sort();
    return await sha256Hex(phrase + keys.map((k) => `${k}=${fields[k]}`).join('') + phrase);
}
const payfortHost = (cfg: GatewayCfg) =>
    cfg.extra_config?.test_mode ? 'https://sbcheckout.payfort.com' : 'https://checkout.payfort.com';
const payfortApiHost = (cfg: GatewayCfg) =>
    cfg.extra_config?.test_mode ? 'https://sbpaymentservices.payfort.com' : 'https://paymentservices.payfort.com';

const payfort: ProviderAdapter = {
    async createHostedPayment(_cfg, ctx) {
        // بيفورت يتطلب POST لنموذج موقّع — الرابط يمر عبر صفحتنا الوسيطة الموقعة
        return { url: ctx.pageUrl, ref: ctx.barcode };
    },
    async renderPage(cfg, ctx) {
        const fields: Record<string, string> = {
            command: 'PURCHASE',
            access_code: str(cfg.extra_config?.access_code),
            merchant_identifier: str(cfg.extra_config?.merchant_identifier),
            merchant_reference: ctx.barcode,
            amount: String(toMinor(ctx.amountSar)),
            currency: 'SAR',
            language: ctx.lang,
            customer_email: ctx.buyerEmail,
            return_url: ctx.returnUrl,
        };
        fields.signature = await payfortSign(cfg.secret_key || '', fields);
        const inputs = Object.entries(fields)
            .map(([k, v]) => `<input type="hidden" name="${k}" value="${v.replace(/"/g, '&quot;')}">`)
            .join('\n');
        return `<!DOCTYPE html><html dir="rtl" lang="ar"><head><meta charset="utf-8"><title>تحويل آمن للدفع…</title>
<meta name="viewport" content="width=device-width, initial-scale=1"></head>
<body style="font-family:-apple-system,Tahoma,sans-serif;display:flex;align-items:center;justify-content:center;min-height:100vh;margin:0;background:#f8fafc">
<div style="text-align:center"><div style="font-size:2.5rem">🔒</div>
<p style="font-weight:800">جاري تحويلك لصفحة الدفع الآمنة…</p>
<form id="pf" method="post" action="${payfortHost(cfg)}/FortAPI/paymentPage">${inputs}</form>
<script>document.getElementById('pf').submit();</script></div></body></html>`;
    },
    async verifyCredentials(cfg) {
        const fields: Record<string, string> = {
            query_command: 'CHECK_STATUS',
            access_code: str(cfg.extra_config?.access_code),
            merchant_identifier: str(cfg.extra_config?.merchant_identifier),
            merchant_reference: 'TAKI-VERIFY',
            language: 'en',
        };
        fields.signature = await payfortSign(cfg.secret_key || '', fields);
        const r = await fetch(`${payfortApiHost(cfg)}/FortAPI/paymentApi`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(fields),
        });
        const j = await r.json().catch(() => ({}));
        const msg = str(j?.response_message);
        if (!msg) return { ok: false, error: 'payfort_no_response' };
        if (/signature|access code|merchant identifier/i.test(msg) && !/success|no.*record/i.test(msg)) {
            return { ok: false, error: `payfort_${msg}` };
        }
        return { ok: true };
    },
    async confirmPayment(cfg, _ref, barcode) {
        const fields: Record<string, string> = {
            query_command: 'CHECK_STATUS',
            access_code: str(cfg.extra_config?.access_code),
            merchant_identifier: str(cfg.extra_config?.merchant_identifier),
            merchant_reference: barcode,
            language: 'en',
        };
        fields.signature = await payfortSign(cfg.secret_key || '', fields);
        const r = await fetch(`${payfortApiHost(cfg)}/FortAPI/paymentApi`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(fields),
        });
        const j = await r.json().catch(() => ({}));
        // transaction_status '14' = Purchase Success
        if (str(j?.transaction_status) !== '14') {
            return { paid: false, reason: `payfort_${str(j?.transaction_status) || 'no_status'}` };
        }
        if (!sarOk(j?.currency)) return { paid: false, reason: `payfort_currency_${str(j?.currency)}` };
        /**
         * 🔴 v15.79 — كان هذا المهايئ **لا يُرجع مبلغاً إطلاقاً**، وتعليقُه يقول
         * إن المبلغ «محميٌّ بالتوقيع في نموذج الإنشاء فالمطابقة تتمّ هناك».
         * وهذا صحيحٌ عن النموذج وخطأٌ عن المطابقة: المنادي كان يستبدل الغائبَ
         * بإجمالي الفاتورة فلا تُطابق شيئاً — أيُّ ردّ `14` يختم «مدفوع».
         * فالمبلغ يُقرأ من ردّ `CHECK_STATUS` نفسِه (**بأصغر وحدة** كما أُرسل
         * في `PURCHASE`)، و`captured_amount` بديلٌ حين يُعيده المزوّد وحده.
         * 🪤 وإن غاب الحقلان فلا ختمَ — ولا استبدالَ بالمتوقَّع أبداً.
         */
        const amountSar = amountOf(Number(j?.amount) / 100) ?? amountOf(Number(j?.captured_amount) / 100);
        if (amountSar === null) return { paid: false, reason: 'payfort_no_amount' };
        return { paid: true, amountSar, ref: str(j?.fort_id) || barcode };
    },
    async verifyWebhook(cfg, evt) {
        // إشعار بيفورت (feed/return) موقّع بعبارة الـresponse — نتحقق بإعادة الحساب
        const params: Record<string, string> = {};
        for (const [k, v] of Object.entries(evt.body)) params[k] = str(v);
        for (const [k, v] of evt.query.entries()) if (!(k in params)) params[k] = v;
        delete params.op; delete params.provider; delete params.m; delete params.barcode;
        const given = str(params.signature);
        if (!given) return { sigOk: false, reason: 'no_signature' };
        const calc = await payfortSign(cfg.webhook_secret || '', params);
        if (!timingSafeEqual(calc.toLowerCase(), given.toLowerCase())) return { sigOk: false, reason: 'bad_signature' };
        return { sigOk: true, ref: str(params.fort_id) || str(params.merchant_reference), barcode: str(params.merchant_reference) };
    },
    /**
     * 📄 https://paymentservices.amazon.com/docs/api/managing-payments/refund
     *    `command='REFUND'` على نفس `FortAPI/paymentApi`، والمبلغ **بأصغر وحدة**
     *    (هللات)، والتوقيع بعبارة الطلب (SHA Request Phrase = `secret_key` عندنا،
     *    وهي نفسها المستعملة في `PURCHASE` و`CHECK_STATUS`).
     *    و`fort_id` أو `merchant_reference` — «واحدٌ منهما يكفي» ونرسل الاثنين.
     * 📄 والنجاح `status = '06'`:
     *    https://paymentservices.amazon.com/docs/managing-payments/refunding-payment
     * ✅ `maintenance_reference` مفتاح تكرارٍ حقيقي عند المزوّد نفسه («يسمح بإعادة
     *    المحاولة بنفس المرجع») — نشتقّه ثابتاً من رقم الطلب، فإعادةُ محاولةٍ
     *    بنفسه لا تُنتج استرداداً ثانياً. وهو وتشيك‑أوت الوحيدان بهذه الحماية.
     */
    async refundPayment(cfg, ref, amountSar, _reason, barcode) {
        const mref = barcode || ref;
        const fields: Record<string, string> = {
            command: 'REFUND',
            access_code: str(cfg.extra_config?.access_code),
            merchant_identifier: str(cfg.extra_config?.merchant_identifier),
            merchant_reference: mref,
            amount: String(toMinor(amountSar)),
            currency: 'SAR',
            language: 'ar',
            maintenance_reference: `TKRF-${mref}`,
            // 🪤 لا نصّ حرّ (ولا عربيّ) داخل حقلٍ **مُوقَّع**: التوقيع يُحسب على
            //    القيمة الخام، وأي اختلاف ترميزٍ بيننا وبين المزوّد يُبطله
            //    فيُرفض الاسترداد بلا سببٍ ظاهر. السبب محفوظ عندنا في القاعدة.
            order_description: `TAKI refund ${mref}`.slice(0, 150),
        };
        if (ref && ref !== mref) fields.fort_id = ref;
        fields.signature = await payfortSign(cfg.secret_key || '', fields);
        const r = await fetch(`${payfortApiHost(cfg)}/FortAPI/paymentApi`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(fields),
        });
        const j = await r.json().catch(() => ({}));
        if (r.status >= 500) throw new Error(`payfort_refund_${r.status}`);
        const st = str(j?.status);
        const msg = str(j?.response_message);
        if (st === '06') return { ok: true, refundRef: str(j?.fort_id) || `TKRF-${mref}` };
        // '08' استرداد فاشل · '00' طلب غير صالح — رفضٌ قاطع بلا حركة مال
        if (st === '08' || st === '00') return { ok: false, reason: `payfort_${st}:${msg}`.slice(0, 160) };
        throw new Error(`payfort_refund_unclear_${st || 'no_status'}:${msg}`.slice(0, 160));
    },
};

// ============================================================
// HyperPay (هايبر باي) — CopyandPay: التأكيد حصراً بالاستعلام عن
// resourcePath بسر الحساب — لا اعتماد على أي رد راجع للمتصفح
// extra_config: entity_id, test_mode
// ============================================================
const hyperpayHost = (cfg: GatewayCfg) =>
    cfg.extra_config?.test_mode ? 'https://eu-test.oppwa.com' : 'https://eu-prod.oppwa.com';
const HYPERPAY_OK = /^(000\.000\.|000\.100\.1|000\.[36])/;

/**
 * 🔴 **مسارُ الدفعة لا يختاره المتصفّح** (v15.79) — وهذه كانت الثغرة الحقيقية.
 *
 * `?op=return` سطحٌ **بلا أيّ مصادقة** (هو متصفّحُ المشتري عائداً من البوّابة،
 * قِيس: `curl -X POST …?op=return -d '{}'` ⇒ 303). وكان يقبل `resourcePath`
 * كما هو متى بدأ بشرطة، فيصير المنادي هو من **يختار مسارَ النداء** على مضيف
 * OPPWA — ويُنفَّذ بـ`Authorization: Bearer <مفتاح التاجر السريّ>`. ومسارُ
 * التقارير `/v1/query` يردّ برمزِ نجاحِ **الاستعلام** وبلا `amount` في الجذر،
 * فيجتمع «شكلُ نجاح» مع «بلا مبلغ» ⇒ ختمٌ «مدفوع» بصفر ريال.
 *
 * فالمقبولُ مسارُ **دفعةِ جلسةِ سحبٍ حقيقيّة** وحده، مثبَّتُ الطرفين:
 *   `/v1/checkouts/<id>/payment`
 * 🪤 ولا يُوسَّع هذا النمط لـ`[\s\S]` ولا تُترك نهايتُه مفتوحة: `$` هو ما يمنع
 *    `/v1/checkouts/x/payment/../../query`.
 */
export const HYPERPAY_RP_OK = /^\/v1\/checkouts\/[A-Za-z0-9._-]{8,}\/payment$/;

const hyperpay: ProviderAdapter = {
    async createHostedPayment(_cfg, ctx) {
        // الودجت يحتاج صفحة تستضيف paymentWidgets.js — عبر صفحتنا الوسيطة الموقعة
        return { url: ctx.pageUrl, ref: ctx.barcode };
    },
    async renderPage(cfg, ctx) {
        const host = hyperpayHost(cfg);
        const body = new URLSearchParams({
            entityId: str(cfg.extra_config?.entity_id),
            amount: ctx.amountSar.toFixed(2),
            currency: 'SAR',
            paymentType: 'DB',
            merchantTransactionId: ctx.barcode,
        });
        const r = await fetch(`${host}/v1/checkouts`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/x-www-form-urlencoded', Authorization: `Bearer ${cfg.secret_key || ''}` },
            body: body.toString(),
        });
        const j = await r.json().catch(() => ({}));
        if (!r.ok || !j?.id) throw new Error(`hyperpay_checkout_failed:${r.status}:${str(j?.result?.description)}`);
        return `<!DOCTYPE html><html dir="rtl" lang="ar"><head><meta charset="utf-8"><title>الدفع الآمن</title>
<meta name="viewport" content="width=device-width, initial-scale=1">
<script src="${host}/v1/paymentWidgets.js?checkoutId=${encodeURIComponent(String(j.id))}"></script></head>
<body style="font-family:-apple-system,Tahoma,sans-serif;margin:0;background:#f8fafc;padding:24px 12px">
<div style="max-width:480px;margin:0 auto"><h3 style="text-align:center">💳 أكمل الدفع بأمان</h3>
<form action="${ctx.returnUrl.replace(/"/g, '&quot;')}" class="paymentWidgets" data-brands="MADA VISA MASTER"></form>
</div></body></html>`;
    },
    async verifyCredentials(cfg) {
        // إنشاء جلسة checkout بريال واحد = فحص مصادقة نظيف (لا يُحصَّل أي مبلغ)
        const host = hyperpayHost(cfg);
        const body = new URLSearchParams({
            entityId: str(cfg.extra_config?.entity_id),
            amount: '1.00',
            currency: 'SAR',
            paymentType: 'DB',
            merchantTransactionId: 'TAKI-VERIFY',
        });
        const r = await fetch(`${host}/v1/checkouts`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/x-www-form-urlencoded', Authorization: `Bearer ${cfg.secret_key || ''}` },
            body: body.toString(),
        });
        const j = await r.json().catch(() => ({}));
        return r.ok && j?.id ? { ok: true } : { ok: false, error: `hyperpay_${r.status}_${str(j?.result?.description)}` };
    },
    async confirmPayment(cfg, ref, barcode) {
        const host = hyperpayHost(cfg);
        const entity = encodeURIComponent(str(cfg.extra_config?.entity_id));
        // ref هنا = resourcePath القادم من مسار العودة — ويُقبَل بنمطه المثبَّت وحده
        if (HYPERPAY_RP_OK.test(ref)) {
            const r = await fetch(`${host}${ref}?entityId=${entity}`, {
                headers: { Authorization: `Bearer ${cfg.secret_key || ''}` },
            });
            // 🪤 و«٢٠٠ بجسمٍ فاشل ليس نجاحاً» يسبقه «ردٌّ غيرُ ٢٠٠ ليس جواباً»:
            //    جسمُ خطأٍ قد يحمل `result.code` بشكلِ نجاحٍ لعمليةٍ أخرى.
            if (!r.ok) return { paid: false, reason: `hyperpay_fetch_${r.status}` };
            const j = await r.json().catch(() => ({}));
            const code = str(j?.result?.code);
            if (!HYPERPAY_OK.test(code)) return { paid: false, reason: code || 'hyperpay_no_code' };
            if (!sarOk(j?.currency)) return { paid: false, reason: `hyperpay_currency_${str(j?.currency)}` };
            const amountSar = amountOf(j?.amount);
            if (amountSar === null) return { paid: false, reason: 'hyperpay_no_amount' };
            return { paid: true, amountSar, ref: str(j?.id) || barcode, reason: code };
        }
        // 🔴 وأيُّ مسارٍ خارج النمط **رفضٌ صريح** لا سقوطٌ هادئ إلى الفرع التالي:
        //    السقوطُ الهادئ يُحوّل مسارَ مهاجمٍ إلى استعلامٍ ينجح بلا مبلغ.
        if (ref.includes('/')) return { paid: false, reason: 'hyperpay_bad_resource_path' };
        // بديل: استعلام التقارير برقم عمليتنا — وبنفس الشرط حرفياً
        const r = await fetch(`${host}/v1/query?entityId=${entity}&merchantTransactionId=${encodeURIComponent(barcode)}`, {
            headers: { Authorization: `Bearer ${cfg.secret_key || ''}` },
        });
        if (!r.ok) return { paid: false, reason: `hyperpay_query_${r.status}` };
        const j = await r.json().catch(() => ({}));
        const p = (Array.isArray(j?.payments) ? j.payments[0] : null) as Record<string, unknown> | null;
        const code = str((p?.result as Record<string, unknown>)?.code);
        if (!HYPERPAY_OK.test(code)) return { paid: false, reason: code || 'hyperpay_no_code' };
        if (!sarOk(p?.currency)) return { paid: false, reason: `hyperpay_currency_${str(p?.currency)}` };
        // 🔴 وهنا كان الصفرُ يمرّ: ردُّ `/v1/query` يحمل رمزَ نجاحِ الاستعلام
        //    وبلا `amount` في الجذر ⇒ صفرٌ يُستبدل عند المنادي بالفاتورة كلّها.
        const amountSar = amountOf(p?.amount);
        if (amountSar === null) return { paid: false, reason: 'hyperpay_no_amount' };
        return { paid: true, amountSar, ref: str(p?.id) || barcode, reason: code };
    },
    async verifyWebhook(_cfg, evt) {
        // إشعارات هايبر باي مشفّرة — القاعدة المعتمدة: الاستعلام server→server
        // فقط؛ نتعامل مع الإشعار كمنبّه لإعادة الاستعلام بالمرجع إن وُجد.
        const barcode = str((evt.body?.payload as Record<string, unknown>)?.merchantTransactionId);
        return { sigOk: true, ref: '', barcode };
    },
    /**
     * 📄 استرداد الـback‑office على منصّة OPPWA/ACI التي يقوم عليها هايبر باي:
     *    `POST {host}/v1/payments/{paymentId}` بـ `paymentType=RF` مع `entityId`
     *    و`amount` (وحدات كبرى بمنزلتين) و`currency` — والمصادقة `Bearer`
     *    بالمفتاح السري، أي نفس قناة التحصيل حرفياً. (نموذج الوثيقة الرسمي:
     *    `-d "entityId=…" -d "amount=10.00" -d "currency=…" -d "paymentType=RF"`.)
     * 🪤 و`ref` هنا يجب أن يكون **معرّف دفعة** (يخزّنه `confirmPayment` من
     *    `j.id`)؛ فإن كان مساراً (`resourcePath`) أو رقم الطلب نفسه فلا استرداد
     *    ممكن — ونقولها صراحةً بدل نجاحٍ كاذب.
     * 🪤 ولا مفتاح تكرار: نداءان = استردادان.
     */
    async refundPayment(cfg, ref, amountSar, _reason, barcode) {
        if (!ref || ref.startsWith('/') || (barcode && ref === barcode)) {
            return { ok: false, reason: 'hyperpay_no_payment_id' };
        }
        const host = hyperpayHost(cfg);
        const body = new URLSearchParams({
            entityId: str(cfg.extra_config?.entity_id),
            amount: round2(amountSar).toFixed(2),
            currency: 'SAR',
            paymentType: 'RF',
        });
        const r = await fetch(`${host}/v1/payments/${encodeURIComponent(ref)}`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/x-www-form-urlencoded', Authorization: `Bearer ${cfg.secret_key || ''}` },
            body: body.toString(),
        });
        const j = await r.json().catch(() => ({}));
        if (r.status >= 500) throw new Error(`hyperpay_refund_${r.status}`);
        const code = str(j?.result?.code);
        const desc = str(j?.result?.description);
        // نجاح، أو `000.200.*` «قيد المعالجة» — وكلاهما **قُبل** فلا يُعاد أبداً
        if (HYPERPAY_OK.test(code) || /^000\.200/.test(code)) return { ok: true, refundRef: str(j?.id) || ref };
        // `900.*`/`999.*` خلل اتصالٍ بالمستحوِذ ⇒ النتيجة غير معلومة
        if (!code || /^(900\.|999\.)/.test(code)) throw new Error(`hyperpay_refund_unclear_${code || r.status}`);
        return { ok: false, reason: `hyperpay_${code}:${desc}`.slice(0, 160) };
    },
};

// ============================================================
// Checkout.com — Hosted Payments Page + HMAC webhook
// ============================================================
const checkoutHost = (cfg: GatewayCfg) =>
    (cfg.secret_key || '').startsWith('sk_sbox_') ? 'https://api.sandbox.checkout.com' : 'https://api.checkout.com';

const checkout: ProviderAdapter = {
    async createHostedPayment(cfg, ctx) {
        const payload: Record<string, unknown> = {
            amount: toMinor(ctx.amountSar),
            currency: 'SAR',
            reference: ctx.barcode,
            description: ctx.description,
            billing: { address: { country: 'SA' } },
            success_url: ctx.returnUrl,
            failure_url: ctx.returnUrl,
            cancel_url: ctx.returnUrl,
            metadata: { barcode: ctx.barcode, merchant_id: ctx.merchantId },
        };
        const channel = str(cfg.extra_config?.processing_channel_id);
        if (channel) payload.processing_channel_id = channel;
        const r = await fetch(`${checkoutHost(cfg)}/hosted-payments`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${cfg.secret_key || ''}` },
            body: JSON.stringify(payload),
        });
        const j = await r.json().catch(() => ({}));
        const url = j?._links?.redirect?.href;
        if (!r.ok || !url || !j?.id) throw new Error(`checkout_create_failed:${r.status}:${str(j?.error_codes?.[0])}`);
        return { url: String(url), ref: String(j.id) };
    },
    async verifyCredentials(cfg) {
        const r = await fetch(`${checkoutHost(cfg)}/event-types`, {
            headers: { Authorization: `Bearer ${cfg.secret_key || ''}` },
        });
        if (r.status === 401 || r.status === 403) return { ok: false, error: `checkout_auth_${r.status}` };
        return { ok: true };
    },
    async confirmPayment(cfg, ref) {
        // يقبل payment id أو cko-session-id
        const r = await fetch(`${checkoutHost(cfg)}/payments/${encodeURIComponent(ref)}`, {
            headers: { Authorization: `Bearer ${cfg.secret_key || ''}` },
        });
        const j = await r.json().catch(() => ({}));
        if (!r.ok) return { paid: false, reason: `checkout_fetch_${r.status}` };
        const status = str(j?.status);
        if (j?.approved !== true || !(status === 'Captured' || status === 'Paid' || status === 'Authorized')) {
            return { paid: false, reason: `checkout_${status || 'no_status'}` };
        }
        if (!sarOk(j?.currency)) return { paid: false, reason: `checkout_currency_${str(j?.currency)}` };
        // تشيك‑أوت بأصغر وحدة (هللات)
        const amountSar = amountOf(Number(j?.amount) / 100);
        if (amountSar === null) return { paid: false, reason: 'checkout_no_amount' };
        return { paid: true, amountSar, ref: str(j?.id) || ref };
    },
    async verifyWebhook(cfg, evt) {
        const sig = str(evt.headers['cko-signature']);
        if (cfg.webhook_secret) {
            if (!sig) return { sigOk: false, reason: 'no_signature' };
            const calc = await hmacSha256Hex(cfg.webhook_secret, evt.rawBody);
            if (!timingSafeEqual(calc.toLowerCase(), sig.toLowerCase())) return { sigOk: false, reason: 'bad_signature' };
        }
        const data = (evt.body?.data || {}) as Record<string, unknown>;
        const meta = (data?.metadata || {}) as Record<string, unknown>;
        return { sigOk: true, ref: str(data?.id), barcode: str(meta?.barcode) || str(data?.reference) };
    },
    /**
     * 📄 https://www.checkout.com/docs/payments/manage-payments/refund-a-payment/refund-a-payment-with-a-reference
     *    `POST /payments/{id}/refunds` بـ `{ amount (بأصغر وحدة), reference, metadata }`
     *    ⇒ **202** بجسم `{ action_id, reference, _links }`.
     * 🪤 والاسترداد هنا **غير متزامن**: ٢٠٢ تعني «قُبل» لا «تمّ»، والحسم النهائي
     *    يأتي بـwebhook. ولذلك ٢٠٢ عندنا `ok:true` — لأن إعادة النداء بعدها
     *    تُنتج استرداداً ثانياً فعليّاً، وهذا أسوأ من انتظار تأكيد.
     * ✅ والمزوّد الوحيد هنا بمفتاح تكرارٍ معلَن: `Cko-Idempotency-Key`
     *    📄 https://www.checkout.com/docs/developer-resources/api/idempotency
     *    (يُحفظ ٧٢ ساعة) — نشتقّه ثابتاً من الطلب والمرجع والمبلغ، فإعادةُ
     *    محاولةٍ خلال المهلة تعيد نفس الجواب بلا خصمٍ ثانٍ.
     */
    async refundPayment(cfg, ref, amountSar, reason, barcode) {
        const idem = (await sha256Hex(`taki-refund|${barcode || ''}|${ref}|${toMinor(amountSar)}`)).slice(0, 40);
        const r = await fetch(`${checkoutHost(cfg)}/payments/${encodeURIComponent(ref)}/refunds`, {
            method: 'POST',
            headers: {
                'Content-Type': 'application/json',
                Authorization: `Bearer ${cfg.secret_key || ''}`,
                'Cko-Idempotency-Key': idem,
            },
            body: JSON.stringify({
                amount: toMinor(amountSar),
                reference: barcode || ref,
                metadata: { barcode: barcode || '', taki_reason: reason.slice(0, 120) },
            }),
        });
        const j = await r.json().catch(() => ({}));
        if (r.status === 200 || r.status === 201 || r.status === 202) {
            return { ok: true, refundRef: str(j?.action_id) || str(j?.reference) || idem };
        }
        if (r.status >= 500) throw new Error(`checkout_refund_${r.status}`);
        const codes = Array.isArray(j?.error_codes) ? j.error_codes.join(',') : '';
        return { ok: false, reason: `checkout_refund_${r.status}:${codes || str(j?.error_type)}`.slice(0, 160) };
    },
};

export const ADAPTERS: Record<string, ProviderAdapter> = { moyasar, tap, paytabs, payfort, hyperpay, checkout };

// ─────────────── اشتراكُ تاكي نفسِه (v17.46) ───────────────
// فاتورةٌ على حساب تاكي في ميسر بمفتاحها هي — لا شأنَ لها بحسابات التجّار فوقها.
// ولا يُصدَّق من أيّ نداءٍ قادمٍ غيرُ رقم الفاتورة: حالُها ومبلغُها يُقرآن من ميسر.
// 📄 https://docs.moyasar.com/api/invoices
const SUB_INVOICES = 'https://api.moyasar.com/v1/invoices';

/** ما قالته ميسر عن فاتورة. المبلغُ بالهللات كما أرسلته، والغائبُ غائبٌ لا صفر. */
export interface SubInvoice { ref: string; status: string; amount?: number; currency?: string; paid_at?: string; }
/** `refused`: لم تقبل المفتاحَ (أو عنوانَ خادمنا) · `unreachable`: لم تُجب، فيُسأل ثانيةً · `rejected`: ردّت الطلبَ نفسَه */
export type SubProblem = 'refused' | 'unreachable' | 'rejected';
export type SubResult<T> = { ok: true; value: T } | { ok: false; problem: SubProblem };

async function subCall(key: string, path: string, method = 'GET', payload?: unknown, waitMs = 12_000): Promise<SubResult<{ status: number; body: Record<string, unknown> }>> {
    try {
        const r = await fetch(SUB_INVOICES + path, {
            method,
            headers: { Authorization: basicAuth(key), ...(payload ? { 'Content-Type': 'application/json' } : {}) },
            body: payload ? JSON.stringify(payload) : undefined,
            signal: AbortSignal.timeout(waitMs),
        });
        const text = await r.text();
        let body: Record<string, unknown> = {};
        try { body = JSON.parse(text) || {}; } catch { /* جسمٌ ليس JSON: لا يُبنى عليه شيء */ }
        if (r.status === 401 || r.status === 403) return { ok: false, problem: 'refused' };
        if (r.status === 429 || r.status >= 500) return { ok: false, problem: 'unreachable' };
        if (!r.ok && r.status !== 404) {
            console.error(`sub_gateway_${r.status}:`, str(body.type), str(body.message).slice(0, 160));
            return { ok: false, problem: 'rejected' };
        }
        return { ok: true, value: { status: r.status, body } };
    } catch (e) {
        console.error('sub_gateway_unreachable:', str((e as Error)?.name));
        return { ok: false, problem: 'unreachable' };
    }
}

/** صفحةُ الدفع عند ميسر وحدها: لا يُرسَل تاجرٌ ليدفع في عنوانٍ غيرها. */
function isGatewayPage(url: string): boolean {
    try {
        const u = new URL(url);
        return u.protocol === 'https:' && !u.username && !u.port && /(^|\.)moyasar\.com$/.test(u.hostname);
    } catch { return false; }
}

export async function subCreateInvoice(key: string, ask: {
    halalas: number; description: string; expiresAt: string; notifyUrl: string; returnUrl: string; metadata: Record<string, string>;
}): Promise<SubResult<{ ref: string; url: string }>> {
    const r = await subCall(key, '', 'POST', {
        amount: ask.halalas,
        currency: 'SAR',
        description: ask.description,
        callback_url: ask.notifyUrl,
        success_url: ask.returnUrl,
        back_url: ask.returnUrl,
        expired_at: new Date(ask.expiresAt).toISOString(),
        metadata: ask.metadata,
    });
    if (!r.ok) return r;
    const ref = str(r.value.body.id);
    const url = str(r.value.body.url);
    if (ref && isGatewayPage(url)) return { ok: true, value: { ref, url } };
    console.error('sub_gateway_page:', ref ? 'address' : 'no_ref');
    return { ok: false, problem: 'rejected' };
}

/** حالُ فاتورةٍ عند ميسر. وما لا تعرفه يُقال عنه ذلك (`missing`) ولا يُحسب «لم يُدفع». */
export async function subReadInvoice(key: string, ref: string, waitMs?: number): Promise<SubResult<SubInvoice>> {
    const r = await subCall(key, `/${encodeURIComponent(ref)}`, 'GET', undefined, waitMs);
    if (!r.ok) return r;
    if (r.value.status === 404) return { ok: true, value: { ref, status: 'missing' } };
    const b = r.value.body;
    if (str(b.id) !== ref || !str(b.status)) return { ok: false, problem: 'rejected' };   // جوابٌ لا يخصّ ما سألنا عنه
    const paid = (Array.isArray(b.payments) ? b.payments as Record<string, unknown>[] : []).find((p) => p?.status === 'paid');
    // أكّد البنكُ دفعةً بعد أن أُغلقت صفحتُها: الفاتورةُ «ملغاة» والمالُ وصل. فالحكمُ لما دُفع، بمبلغه هو.
    const late = !!paid && !['paid', 'refunded', 'voided'].includes(str(b.status));
    const money = late ? paid : b;
    return {
        ok: true,
        value: {
            ref,
            status: late ? 'paid' : str(b.status),
            ...(Number.isInteger(money.amount) ? { amount: money.amount as number } : {}),
            ...(str(money.currency) ? { currency: str(money.currency) } : {}),
            ...(paid && (str(paid.updated_at) || str(paid.created_at)) ? { paid_at: str(paid.updated_at) || str(paid.created_at) } : {}),
        },
    };
}

/** فاتورةٌ حلّت محلَّها أخرى تُغلق عند ميسر. وتعذُّرُه لا يُضيّع شيئاً: ما دُفع منهما يُنفَّذ — فلا يُنتظر طويلاً. */
export async function subCancelInvoice(key: string, ref: string): Promise<void> {
    await subCall(key, `/${encodeURIComponent(ref)}/cancel`, 'PUT', undefined, 4_000);
}

/** هل تقبل ميسر هذا المفتاحَ من خادمنا؟ */
export async function subKeyWorks(key: string): Promise<SubResult<true>> {
    const r = await subCall(key, '?limit=1');
    if (!r.ok) return r;
    return r.value.status === 200 ? { ok: true, value: true } : { ok: false, problem: 'rejected' };
}
