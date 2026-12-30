import { memoAsync, invalidateAsyncMemo } from '../utils/memoAsync';
import { supabase } from '../services/supabaseClient';
/**
 * platformSettings — إعدادات المنصّة: نوعُها وافتراضاتُها وقارئُها (v14.92)
 * ═══════════════════════════════════════════════════════════════════════════
 * كانت هذه كلها داخل `AppContext.tsx` — والسقّافة (`check-file-size.js`) تمنع
 * نموّه سطراً واحداً عمداً: ملفٌّ لا يُقرأ في جلسةٍ واحدة يصير التعديل فيه
 * تخميناً. فحين احتاج إعدادُ مهلة الشكاوى مكاناً، كان الصواب **تقليصه** لا
 * رفع سقفه.
 *
 * وهنا مصدرٌ واحد لثلاثة أشياء كانت متفرّقة ومعرّضة للانحراف:
 *   • النوع (كان مكتوباً مرّتين: في واجهة السياق وفي `useState`)،
 *   • الافتراضات،
 *   • **وقائمة المفاتيح المجلوبة** — 🪤 وقد انحرفت فعلاً: `complaints_sla_hours`
 *     كان له فرعُ تطبيقٍ ولم يكن في قائمة الجلب الأوّل، فما كان يصل إلا إن
 *     غيّره المدير أثناء فتح الصفحة. الآن القائمة تُشتقّ من نفس الجدول.
 */
import { setImageCdnHost } from '../utils/thumb';
import { SeasonCampaign, parseSeasonCampaign } from '../data/seasons';
import { SponsorLayout, DEFAULT_SPONSOR_LAYOUT, parseSponsorLayout } from '../utils/helpers';

export interface PlatformSettings {
    oauthGoogleEnabled: boolean;
    oauthAppleEnabled: boolean;
    telegramBotEnabled: boolean;
    whatsappBotEnabled: boolean;
    whatsappBotNumber: string;
    /**
     * v17.38 — أخدمةُ التوصيل مشغَّلةٌ على المنصّة؟ (بلاغُ ناصر: أوقفها من لوحة
     * المدير وبقيت ظاهرةً للعامّة.) القاعدةُ تمنع الطلبَ منذ v14.39، وهذا
     * المفتاحُ لما **يُعرَض**: `false` تُخفي كلَّ ذكرٍ لها في الموقع.
     */
    deliveryEnabled: boolean;
    seasonalTheme: string;
    seasonCampaign: SeasonCampaign | null;
    sponsorLayout: SponsorLayout;
    bannerSeconds: number;
    /**
     * كم ساعةً تبقى محادثةُ الطلب مفتوحةً **بعد إغلاقه**. ٠ = تُقفل فوراً.
     * 🔴 v16.18 (بلاغُ ناصر): الأسئلةُ الشائعة تقول «تواصل مع التاجر عبر شات
     *    الحجز» للاسترداد — والشاتُ كان يُقفل **في اللحظة نفسِها** التي
     *    يكتشف فيها المشتري عيباً. والقاعدةُ هي الحَكَم
     *    (`taki_chat_window_open`)، وهذه مرآةٌ لها لا حارس.
     */
    chatAfterCloseHours: number;
    /** v14.10 — مهلة الحجز بالساعات، مصدرها الوحيد صفّ `booking_holds`.
     *  الافتراضات هنا للعرض حتى يصل الصفّ، والقاعدة هي الحَكَم دائماً.
     *  v15.42 — و`selfCloseMinutes` كم دقيقةً بعد الحجز قبل أن يُسمح بالختم
     *  **بلا كود**: «استلمتُ طلبي» للمشتري، واختصارُ التسليم للتاجر. و٠ تعني
     *  «بلا مهلة» — فهي قيمةٌ صالحة لا عطل، ولذلك أرضيّتُها ٠ لا ٠٫٢٥.
     *  🪤 وحقلٌ داخل `booking_holds` لا مفتاحٌ جديد: المفتاحُ الجديد يحتاج
     *  ثلاثةَ مواضع (فرعٌ · جلبٌ · قائمةُ سماح RLS) ونسيانُ الثالث يُعيد
     *  `SELECT` بصفر صفوفٍ لا بخطأ (v14.92 · v15.25). */
    /** `pickupUntil`: موعدٌ يبقى إليه كلُّ طلب استلام ما لم يختر المتجرُ مهلته، ويسري ما بقي عليه `minHours` فأكثر (v17.58). */
    bookingHolds: { pickupHours: number; deliveryHours: number; selfCloseMinutes: number; pickupUntil: number | null; capUntil: number | null; minHours: number };
    /** v14.17 — نسبة ضريبة **طلبات التجار** من مصدرها الوحيد
     *  (`platform_settings.merchant_vat`). لا تُثبَّت في الكود: كانت مثبّتة
     *  في الموقع ومقروءة من القاعدة في البوتين، فاختلف الرقمان. */
    merchantVatRate: number;
    /** v14.93 — حدود محادثة الحجز. `perBooking = 0` تعني **بلا حدّ** — وهو
     *  الافتراض منذ v14.93: ثلاث رسائل كانت تُقفل المحادثة قبل أن يتّفق
     *  الطرفان على عنوان التوصيل أصلاً. و`perHour` حارس إغراق لكل مرسِل،
     *  وهو الجدار الفعليّ بعد رفع الحدّ الأوّل. */
    chatLimits: { perBooking: number; perHour: number };
    /** v14.95 — توثيق التجّار. `off` بلا أي أثر · `advisory` يُطلب ولا يُمنع ·
     *  `required` يمنع نشر عرضٍ **جديد** لغير الموثّق (والعروض الحيّة لا تُمسّ).
     *  و`vacation` يُنزِّل الأثر من `required` إلى `advisory` بضغطة — فغيابُ
     *  المراجع الوحيد لا يُجمّد تجّاره. */
    verification: { mode: 'off' | 'advisory' | 'required'; slaHours: number; vacation: boolean; showBadge: boolean };
    /** v14.97 — نافذة الاسترداد الفوري. `hours` **ليست مهلة احتجاز**: تاكي لا
     *  تحتفظ بالمال أصلاً (الدفع يذهب لحساب التاجر مباشرة). هي نافذةُ ضمانٍ
     *  إجرائيّ: خلالها يصل طلبُ الاسترداد التاجرَ فوراً ويُنفَّذ **بلا خطوة
     *  موافقة**. و`merchantButton` مفتاحُ إطفاءٍ فوريّ لزرّ «ردّ المبلغ».
     *  🪤 و`hours = 0` تعني «لا نافذة معلنة» — فلا تُصاغ جملةُ الضمان أصلاً. */
    refundWindow: { hours: number; merchantButton: boolean };
    /** v15.25 — مفتاحُ إظهار بطاقة «اربط مخزونك بنظامك» للتجّار.
     *  🔴 الافتراضُ **مطفأ** بقرار ناصر: الربطُ مبنيٌّ ومقيس، لكنّ سلّة وزد
     *     لا يعملان قبل تسجيل تطبيقَي تاكي لديهما — وبطاقةٌ لا تُنجز شيئاً
     *     أسوأُ من غيابها. ويبقى **ظاهراً لحساب الأدمن** ليجرّبه قبل الفتح.
     *  🪤 وفشلٌ مغلق: غيابُ الصفّ = مخفيّ، لا ظاهر. */
    stockLinkEnabled: boolean;
    /**
     * v17.47 — أيُثبت التاجرُ جوّالَه برمزٍ في رسالةٍ نصّية حين يفتح حساباً وحين يغيّر رقمَه؟
     * 🪤 مطفأٌ حتى يقول الصفُّ `{"enabled": true}` بلفظه: غيابُه أو تعذُّرُ قراءته يعني الشاشاتِ كما كانت. والقاعدةُ
     *    هي الحارس (`P0043`)، وهذا لِما يُعرض وحده. والمشتري لا يُسأل في الحالين (`hooks/useMerchantOtp.ts`).
     */
    merchantPhoneOtp: boolean;
    /**
     * عناوينُ التواصل المنشورة — **فارغةٌ افتراضاً، فلا تُعرض**.
     * 🔴 ولا تُكتب في الكود: عنوانٌ منشورٌ لا صندوقَ له يستقبله يعني
     *    مستخدماً يشكو إلى الفراغ، ومراجعاً في المتجر يُرسل ولا يُجاب.
     *    والمنفذُ ٢٥ محجوبٌ من جهاز ناصر ومن أوراكل معاً، فلا سبيلَ لي
     *    للتحقّق — فلا أنشرها إلّا بتأكيدٍ صريحٍ منه.
     */
    contactEmails: { info: string; complain: string };
}

/**
 * المفاتيح التي تُجلب عند الإقلاع — **مشتقّةٌ من فروع التطبيق أدناه**.
 *
 * 🔴 واستثناءٌ مقصودٌ من قاعدة «ثلاثة مواضع» (v14.92 · v15.25): مفاتيحُ
 *    **تنبيهات الخادم** (`alert_email` · `alert_channels`) **لا تُضاف هنا
 *    ولا إلى قائمة سماح `platform_settings_select`**. تلك القاعدةُ لمفتاحٍ
 *    **يقرؤه المتصفّح**؛ وهذان يقرؤهما موزّعٌ `SECURITY DEFINER` على القاعدة
 *    وحده (`taki_alert_dispatch`). و`alert_email` يحمل بريدَ ناصر الشخصيّ ⇒
 *    وضعُه في قائمة السماح العامّة **ينشره لكلّ زائرٍ مجهول**.
 *    وشاشاتُ الأدمن تقرأ الجدولَ مباشرةً بفرعِ `taki_admin_perm` القائم في
 *    نفس السياسة — ولذلك `capacity_limits` و`tax_settings` و`vapid_public_key`
 *    في قائمة السماح ولا أثرَ لها هنا. فمن أراد ضبطَ العنوان من اللوحة فلا
 *    يحتاج هذه القائمة، وإضافتُه إليها تسريبٌ لا إصلاح.
 */
export const PLATFORM_SETTING_KEYS = [
    'oauth_google_enabled', 'oauth_apple_enabled',
    'telegram_bot_enabled', 'whatsapp_bot_enabled', 'whatsapp_bot_number',
    'delivery_enabled',
    'seasonal_theme', 'season_campaign', 'sponsor_layout',
    'banner_autoplay_seconds', 'booking_holds', 'merchant_vat',
    'chat_after_close_hours',
    'chat_limits', 'verification', 'refund_window',
    'stock_link_enabled', 'image_cdn_host', 'contact_emails',
    'merchant_phone_otp',
    // 🔴 v16.25 — `tax_settings` أُضيف إلى **نفس الدفعة** لا إلى نداءٍ ثانٍ.
    //    قِيس على الإنتاج: كلُّ صفحةٍ فيها تذييلٌ كانت تُطلق نداءً مستقلّاً
    //    (`key=eq.tax_settings`) من `operatorIdentity`، وثالثاً من `useVatMode`
    //    في شاشات التاجر. والمفتاحُ في قائمة سماح RLS أصلاً، فإضافتُه هنا
    //    **صفرُ كلفة**: نفسُ الاستعلام بمفتاحٍ زائد.
    'tax_settings',
];

/**
 * جلبُ صفوف الإعدادات — **منفذٌ واحدٌ يناديه الجميع** (v16.25).
 *
 * 🔴 وكان لكلّ قارئٍ نداؤه: `AppContext` دفعةً، و`operatorIdentity` مفتاحاً،
 *    و`useVatMode` مفتاحاً، و`Subscription` مرّتين. فنفسُ الصفّ يُجلب ثلاثاً
 *    في فتحةٍ واحدة. الآن أيُّهم سبق يفتح الطلبَ، والبقيّةُ تنضمّ إليه —
 *    ومن يأتي خلال المهلة يُصيب المخزون بلا شبكة.
 * 🪤 والمهلةُ قصيرةٌ عمداً: الإعداداتُ تتغيّر نادراً، لكنّ `AppContext` يشترك
 *    على `platform_settings` لحظياً أصلاً، فالمخزونُ راحةٌ لا مصدرُ حقيقة.
 * 🪤 ويُبطَّل صراحةً بعد أيّ حفظٍ من لوحة الإدارة (`invalidatePlatformSettings`).
 */
export const fetchPlatformSettingRows = async (): Promise<Array<{ key: string; value: any }>> =>
    memoAsync('platform_settings:batch', 60_000, async () => {
        const { data, error } = await supabase
            .from('platform_settings').select('key, value').in('key', PLATFORM_SETTING_KEYS);
        if (error) throw error;
        return (data || []) as Array<{ key: string; value: any }>;
    });

/** قيمةُ مفتاحٍ واحدٍ من نفس الدفعة — بلا نداءٍ خاصٍّ به. */
export const fetchPlatformSetting = async (key: string): Promise<any> => {
    const rows = await fetchPlatformSettingRows();
    return rows.find(r => r.key === key)?.value ?? null;
};

export const invalidatePlatformSettings = (): void => {
    invalidateAsyncMemo('platform_settings:batch');
};

/**
 * رقمٌ ضمن مجال، وإلا الافتراضي. القيمة قد تصل نصّاً من jsonb.
 * 🪤 `exclusiveLo` ليست زينة: مهلة الحجز كانت `n > 0` لا `n >= 0`، وصفرُ ساعةٍ
 *    مهلةٌ منتهية قبل أن تبدأ.
 * 🪤 وتُقرأ بـ`parseFloat` لا `Number()`: `Number(null)` صفرٌ صالح — فنسبة
 *    ضريبةٍ `null` كانت ستصير **٠٪** بدل الافتراضي ١٥٪ (خطأٌ يصمت).
 */
/** مئةُ سنةٍ بالساعات، كما في `taki_hold_limit()`: حدُّ الحساب لا حدُّ المدير (v17.58). */
const LONGEST_HOLD = 876_000;
const num = (x: any, d: number, lo: number, hi: number, exclusiveLo = false): number => {
    const n = typeof x === 'number' ? x : parseFloat(String(x ?? ''));
    if (!Number.isFinite(n) || n > hi) return d;
    return (exclusiveLo ? n > lo : n >= lo) ? n : d;
};

export const defaultPlatformSettings = (seasonalTheme = ''): PlatformSettings => ({
    oauthGoogleEnabled: false,
    oauthAppleEnabled: false,
    // 🔴 مطفأٌ افتراضاً (كان `true`) — قرارُ ناصر ٨ نوفمبر ٢٠٢٦: **لا تيليجرام
    //    ولا واتساب في البداية**، وv15.80 مسحت معرِّفاتهما وأضافت حارساً يرفض
    //    تفعيلَ القناة حتى يُعاد إفصاحُها في سياسة الخصوصيّة
    //    (`BOT_CHANNEL_NOT_DISCLOSED`). والصفُّ الحيُّ `false` فعلاً — لكنّ
    //    الافتراضَ يحكم في حالتين قِيستا في `AppContext`: قبل وصول الجلب،
    //    و**إلى الأبد** إن فشل الجلب (`catch` يُبقي الافتراضات).
    //    فكان زرُّ «اربط تيليجرام» يظهر لقناةٍ لا تردّ — وزرٌّ لا يُنجز شيئاً
    //    أسوأُ من غيابه (نفسُ قاعدة `stockLinkEnabled` في v15.25).
    //    🪤 ويفشل **مغلقاً**: `=== true` في الفرع أدناه، فغيابُ الصفّ = مخفيّ.
    telegramBotEnabled: false,
    whatsappBotEnabled: false,
    whatsappBotNumber: '',
    // مخفيّةٌ حتى يُعرف أنها مشغَّلة: خدمةٌ أوقفها المديرُ لا تومض في أوّل رسمة،
    // ولا تظهر إن تعذّر الجلب.
    deliveryEnabled: false,
    seasonalTheme,
    seasonCampaign: null,
    sponsorLayout: DEFAULT_SPONSOR_LAYOUT,
    bannerSeconds: 2,
    chatAfterCloseHours: 72,
    bookingHolds: { pickupHours: 2, deliveryHours: 6, selfCloseMinutes: 10, pickupUntil: null, capUntil: null, minHours: 1 },
    merchantVatRate: 15,
    chatLimits: { perBooking: 0, perHour: 120 },
    verification: { mode: 'off', slaHours: 24, vacation: false, showBadge: false },
    refundWindow: { hours: 2, merchantButton: true },
    // 🔴 مطفأ افتراضياً: فشلٌ مغلق — غيابُ الصفّ يعني مخفيّاً لا ظاهراً.
    stockLinkEnabled: false,
    merchantPhoneOtp: false,
    contactEmails: { info: '', complain: '' },
});

/**
 * يُرجع التعديل الواجب على الحالة لمفتاحٍ واحد، أو `null` لمفتاحٍ لا يعنينا.
 * دالةٌ صافية عمداً: أثر الموسم على `<html>` يبقى عند المنادي لأنه DOM.
 */
export const applyPlatformSetting = (
    key: string, value: any,
): ((prev: PlatformSettings) => PlatformSettings) | null => {
    switch (key) {
        case 'oauth_google_enabled':
            return prev => ({ ...prev, oauthGoogleEnabled: value === true });
        case 'oauth_apple_enabled':
            return prev => ({ ...prev, oauthAppleEnabled: value === true });
        case 'telegram_bot_enabled':
            return prev => ({ ...prev, telegramBotEnabled: value === true });
        case 'whatsapp_bot_enabled':
            return prev => ({ ...prev, whatsappBotEnabled: value === true });
        case 'whatsapp_bot_number':
            // رقم واتساب الرسمي (أرقام فقط، مثل "9665…"). يبني رابط wa.me،
            // وفراغُه يُخفي الزرّ بدل أن يفتح رابطاً معطوباً (درس v14.77).
            return prev => ({ ...prev, whatsappBotNumber: typeof value === 'string' ? value.replace(/\D/g, '') : '' });
        case 'delivery_enabled':
            // 🪤 `!== 'false'` لا `=== true`: هكذا تقرؤها القاعدةُ نفسُها
            //    (`taki_delivery_globally_on`) — كلُّ قيمةٍ إلّا «false» تشغيل،
            //    والصفُّ قد يُكتب منطقيّاً أو نصّاً (v14.39c). وقراءتان مختلفتان
            //    للصفّ الواحد = موقعٌ يُخفي خدمةً تقبلها القاعدة، أو العكس.
            return prev => ({ ...prev, deliveryEnabled: String(value) !== 'false' });
        case 'seasonal_theme':
            // v12.44 — «هوية المواسم»: يختار المالك موسماً فتتبدّل كل الصفحات
            // المفتوحة لحظياً. الجلد نفسه CSS خالص مفتاحه <html data-season>.
            return prev => ({ ...prev, seasonalTheme: typeof value === 'string' ? value : '' });
        case 'season_campaign':
            // v12.48 — «حملة الموسم»: نوافذ التجار/العامة لصفحة عروض الموسم.
            return prev => ({ ...prev, seasonCampaign: parseSeasonCampaign(value) });
        case 'sponsor_layout':
            // v12.50 — «تحكم ترتيب الرعاة»: نمط ظهور الإعلانات في القوائم.
            return prev => ({ ...prev, sponsorLayout: parseSponsorLayout(value) });
        case 'booking_holds':
            // v14.10 — مهلة الحجز: استلام · توصيل. الرقم الوحيد في المنصّة كلها،
            // تقرؤه الواجهة والقاعدة والبوتان من هنا، ويسري تغييره بلا نشر.
            return prev => ({ ...prev, bookingHolds: {
                // v17.58 — وما دون «أقلّ ما يختاره التاجر» يُطبَّق ذلك الأقلُّ مكانَه، كما تفعل القاعدة: يُقال ما يسري
                pickupHours: Math.max(num((value || {}).min_hold_hours, 1, 0, LONGEST_HOLD, true), num((value || {}).pickup_hours, 2, 0, LONGEST_HOLD, true)),
                deliveryHours: Math.max(num((value || {}).min_hold_hours, 1, 0, LONGEST_HOLD, true), num((value || {}).delivery_hours, 6, 0, LONGEST_HOLD, true)),
                // v15.42 — صفرٌ مقبولٌ هنا (يُعطّل المهلة عمداً)، فـ`exclusiveLo`
                // مُطفأة — عكسَ الساعات حيث صفرٌ مهلةٌ منتهيةٌ قبل أن تبدأ.
                selfCloseMinutes: num((value || {}).self_close_minutes, 10, 0, 1440),
                pickupUntil: Number((value || {}).pickup_until) || null,
                capUntil: Number((value || {}).max_pickup_until) || null,
                minHours: num((value || {}).min_hold_hours, 1, 0, LONGEST_HOLD, true),
            } });
        case 'merchant_vat':
            // v14.17 — نسبة ضريبة طلبات التجار. للعرض فقط (حاسبة التاجر)؛
            // الفاتورة نفسها تحمل نسبتها مجمّدة من لحظة البيع.
            return prev => ({ ...prev, merchantVatRate: num((value || {}).rate, 15, 0, 100) });
        case 'chat_limits':
            // v14.93 — حدود المحادثة. 0 في per_booking = بلا حدّ، فلا يُقصّ
            // بـGREATEST إلى 1؛ والقاعدة هي الحَكَم دائماً وهذا للعرض فقط.
            return prev => ({ ...prev, chatLimits: {
                perBooking: num((value || {}).per_booking, 0, 0, 1000),
                perHour: num((value || {}).per_hour, 120, 1, 10000),
            } });
        case 'verification': {
            // v14.95 — وضعٌ غير معروف يُقرأ `off`: الافتراضُ الآمن ألّا نمنع أحداً.
            const v: any = value || {};
            const mode = ['off', 'advisory', 'required'].includes(v.mode) ? v.mode : 'off';
            return prev => ({ ...prev, verification: {
                mode, slaHours: num(v.sla_hours, 24, 1, 720),
                vacation: v.vacation === true, showBadge: v.show_badge === true,
            } });
        }
        case 'refund_window': {
            // v14.97 — نافذة الاسترداد المضمون + مفتاح زرّ التاجر. يطابق
            // `taki_refund_policy()` على القاعدة قصّاً وافتراضاً (٠‑٧٢٠ ساعة).
            // 🪤 والصفر مسموحٌ عمداً (`exclusiveLo=false`): «لا نافذة معلنة»
            //    حالةٌ صالحة تُخفي جملة الضمان، لا قيمةٌ فاسدة تُقصّ إلى ساعتين.
            const v: any = value || {};
            return prev => ({ ...prev, refundWindow: {
                hours: num(v.hours, 2, 0, 720),
                merchantButton: typeof v.merchant_button === 'boolean' ? v.merchant_button : true,
            } });
        }
        case 'contact_emails': {
            // 🪤 ويُنظَّف ما يُقرأ: عنوانٌ بصيغةٍ غريبةٍ في الإعداد يُنتج
            //    `mailto:` مكسوراً يفتح برنامجَ بريدٍ بعنوانٍ خاطئ — أسوأُ من
            //    لا عنوان. ما لا يطابق الصيغةَ يُهمَل فتبقى الخانةُ فارغةً.
            const ok = (v: unknown): string => {
                const t = String(v || '').trim();
                return /^[^\s@]+@([A-Za-z0-9-]+\.)+[A-Za-z]{2,}$/.test(t) ? t : '';
            };
            const v = (value || {}) as Record<string, unknown>;
            // 🔴 v16.06 — **حقلٌ واحدٌ كان يؤدّي وظيفتين، فأطفأت إحداهما الأخرى.**
            //    كان `--off` يمسح العنوانين من الصفّ نفسِه، و`taki_complaint_mail`
            //    على القاعدة يقرأ **نفسَ الصفّ** ليعرف **إلى أين يُرسل** الشكوى.
            //    فإخفاءُ العنوان عن صفحة «اتصل بنا» كان **يقطع تسليمَ الشكاوى
            //    بالبريد** بلا أن يقول ذلك أحد (قِيس: `v_to IS NULL` ⇒ يُسجَّل
            //    خطأٌ ولا تُرسل رسالة). وهو عينُ درس «عمودٌ بمعنيين».
            //  ⇒ العنوانان يبقيان في الصفّ **دائماً** (فالتسليمُ لا ينقطع)،
            //    و`public` وحده يقرّر الظهورَ على الصفحة. والافتراضُ **مخفيّ**:
            //    صفٌّ قديمٌ بلا الحقل لا يُنشر عنوانُه حتى يُقال ذلك صراحةً.
            //  🪤 وحقلٌ داخل الصفّ لا مفتاحٌ جديد — فالمفتاحُ الجديد يحتاج
            //    ثلاثةَ مواضع (فرعٌ · جلبٌ · قائمةُ سماح RLS) ونسيانُ الثالث
            //    يُعيد `SELECT` بصفر صفوفٍ لا بخطأ. (نفسُ نمط `booking_holds`.)
            const shown = v.public === true;
            return prev => ({ ...prev, contactEmails: {
                info: shown ? ok(v.info) : '',
                complain: shown ? ok(v.complain) : '',
            } });
        }
        case 'image_cdn_host':
            // v15.72 — مضيفُ شبكة التوصيل للصور. لا حالةَ واجهةٍ له: القارئُ
            // وحدةٌ نقيّةٌ (`utils/thumb.ts`) تقرؤه عند التصيير.
            // 🪤 والأثرُ هنا لا في AppContext: السقّافةُ رفضت نموَّ ذاك الملفّ
            //    (٣٩٤٨ سطراً) بسطرَي استيرادٍ ونداء — والقاعدةُ «قلّص لا ترفع
            //    السقف». ووضعُه هنا **أصحُّ** أصلاً: تعامُلُ المفتاح كلُّه في
            //    موضعٍ واحد بدل أن يُشطر بين ملفّين ينحرفان.
            // 🪤 وهو الأثرُ الوحيد في هذا المُختصِر، وهو مقبولٌ لأنه يُنادى
            //    مرّةً عند تحميل الإعدادات لا في كلّ تصيير.
            setImageCdnHost(value as unknown as string);
            // و`null` تعني «مفتاحٌ معروفٌ بلا تعديلِ حالة» — لا «مجهول»،
            // وإلّا سقط في `default` وبدا خطأً.
            return null;
        case 'stock_link_enabled':
            // v15.25 — إظهارُ بطاقة ربط المخزون للتجّار، بيد ناصر.
            // 🪤 `=== true` لا `!== false`: البوتُ «يفشل مفتوحاً» لأنه خدمةٌ
            //    قائمة، وهذه ميزةٌ **لم تُؤكَّد بعد** فتفشل **مغلقة**.
            return prev => ({ ...prev, stockLinkEnabled: value === true });
        case 'merchant_phone_otp':
            return prev => ({ ...prev, merchantPhoneOtp: (value || {}).enabled === true });
        case 'chat_after_close_hours':
            // 🪤 صفرٌ قيمةٌ صالحةٌ («تُقفل فوراً») فالحدُّ الأدنى ٠ لا ١.
            return prev => ({ ...prev, chatAfterCloseHours: num(value, 72, 0, 8760) });
        case 'banner_autoplay_seconds':
            // v12.71 — سرعة تنقّل بانر الرئيسية بيد المدير (الافتراضي ثانيتان).
            return prev => ({ ...prev, bannerSeconds: num(value, 2, 1, 120) });
        default:
            return null;
    }
};

/** أثر الموسم على `<html>` وعلى الذاكرة المحلّية — DOM لا حالة. */
export const applySeasonSkin = (value: any): void => {
    const seasonId = typeof value === 'string' ? value : '';
    try {
        if (seasonId) {
            document.documentElement.setAttribute('data-season', seasonId);
            localStorage.setItem('TAKI_SEASON', seasonId);
        } else {
            document.documentElement.removeAttribute('data-season');
            localStorage.removeItem('TAKI_SEASON');
        }
    } catch { /* localStorage may be blocked (private mode) */ }
};
