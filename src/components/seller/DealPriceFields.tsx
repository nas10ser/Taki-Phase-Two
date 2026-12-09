import React from 'react';
import { normalizeArabicNumerals, sanitizeDecimalInput } from '../../utils/helpers';
import { splitInclusive, fmtSAR } from '../../utils/vat';

/**
 * حقولُ سعر العرض — الأصليُّ وبعدَ الخصم **ونسبةُ الخصم** (v16.33).
 * ═══════════════════════════════════════════════════════════════════════════
 * 🔴 طلبُ ناصر (١٧ نوفمبر): «لا يوجد خيار يحدد السعر على نسبة الخصم اللي انا
 *    احدده». وكانت النسبةُ مخرَجاً في اتجاهٍ واحد: تُحسب من السعرين وتُعرض
 *    شارةً للقراءة (`خصم ٢٥٪ 🔥`) ولا يستطيع التاجرُ الكتابةَ فيها. فمن يفكّر
 *    بالنسبة — وهو ما يفعله أهلُ التخفيضات — كان عليه أن يضرب ويقسم بنفسه.
 *
 * ولماذا ملفٌّ مستقلّ لا إضافةٌ في `SellerDashboard.tsx`: ذاك الملفُّ **على
 * سقفه بالضبط** في `scripts/file-size-ledger.json`، والسقّافةُ تصميمٌ لا عقبة
 * (قاعدةُ المشروع: «قلّص، لا ترفع السقف»). فخرجت الكتلةُ كاملةً إلى هنا.
 *
 * 🪤 والاتجاهان لا يتصارعان: النسبةُ **تُرى مشتقّةً** من السعرين دائماً، ولا
 *    تصير حالةً مستقلّة إلّا أثناء الكتابة فيها (`draft`)، ثمّ تعود إلى
 *    الاشتقاق عند الخروج منها. فلا حلقةُ تحديثٍ بين حقلين يكتب كلٌّ منهما الآخر.
 * 🪤 ولا حالةَ جديدةً في الأب: لا `resetForm` تُنظَّف ولا `handleEdit` تُبذَر،
 *    فلا يقع فخُّ v14.72 (حقلٌ يُهيَّأ بافتراضيٍّ فيدهس بيانات المستخدم).
 * 🪤 والتعطيلُ يتبع السعرين حرفاً (`disabled={variantsDriving}`): حقلٌ يعمل
 *    بينما جاراه معطّلان يكتب رقماً يدهسه مؤقّتُ «أرخص نسخة» فوراً — وهو عينُ
 *    «الحقل الميّت» الذي قِيس في v16.30.
 * 🪤 والتقريبُ `Math.round(x*100)/100` لا قصّ: `sanitizeDecimalInput` تقصّ
 *    الخانة الثالثة، والقصُّ يُنتج نسبةً راجعةً مختلفةً عمّا كُتب.
 */

interface Props {
    isRTL: boolean;
    discountedPrice: string;
    setOriginalPrice: (v: string) => void;
    setDiscountedPrice: (v: string) => void;
    /** توجد نسخٌ للمنتج ⇒ السعران يُداران من مصفوفة النسخ لا من هنا. */
    variantsDriving: boolean;
    priceInvalid: boolean;
    vatRegistered: boolean;
    vatRate: number;
    inputGroupStyle: React.CSSProperties;
    labelStyle: React.CSSProperties;
    fieldInputStyle: React.CSSProperties;
}

/** أقلُّ نسبةٍ وأكثرُها. ١٠٠٪ تعني سعراً صفراً — عرضٌ مجّانيّ بلا قصد. */
export const PCT_MIN = 1;
export const PCT_MAX = 99;

/**
 * السعرُ بعد الخصم من الأصليّ ونسبةٍ مئوية — أو `null` إن كان المدخلُ لا يصلح.
 *
 * 🪤 التقريبُ إلى خانتين **تقريبٌ لا قصّ**: `sanitizeDecimalInput` في
 *    `helpers.ts` تقصّ الثالثة، والقصُّ يجعل النسبةَ الراجعة (المحسوبة من
 *    السعرين) تختلف عمّا كتبه التاجر — فيرى ٢٤٪ بعد أن كتب ٢٥٪.
 * 🪤 و`null` ليست صفراً: صفرٌ سعرٌ صالحٌ في الحساب، وإرجاعُه عند مدخلٍ فاسد
 *    يُنتج عرضاً مجّانياً بصمت.
 */
export const priceFromPct = (original: number, pct: number): number | null => {
    if (!Number.isFinite(original) || original <= 0) return null;
    if (!Number.isFinite(pct) || pct < PCT_MIN || pct > PCT_MAX) return null;
    return Math.round(original * (1 - pct / 100) * 100) / 100;
};

export const DealPriceFields: React.FC<Props> = ({
    isRTL, discountedPrice, setOriginalPrice, setDiscountedPrice,
    variantsDriving, priceInvalid, vatRegistered, vatRate,
    inputGroupStyle, labelStyle, fieldInputStyle,
}) => {
    const normalizedDiscountedPrice = normalizeArabicNumerals(discountedPrice);

    return (
        <>
            {/* 🔴 v16.79 — حقلٌ واحد. كان ثلاثةً (الأصليُّ · بعد الخصم · النسبة)،
                وسقطت الثلاثةُ إلى واحد: تاكي لا تعرض سعراً مشطوباً ولا نسبة.
                🪤 والسعرُ «الأصليّ» يتبع النهائيَّ حرفاً بحرف بدل أن يُحذف:
                   عمودُ `original_price` ما زال في القاعدة وفي الفواتير
                   المجمّدة، وتفريغُه يكسر ما صدر. يبقى مساوياً فلا يُنتج فرقاً. */}
            <div style={inputGroupStyle}>
                <div style={{ flex: 1 }}>
                    <label style={labelStyle}>
                        {isRTL ? 'السعر النهائي (شامل الضريبة)' : 'Final price (VAT incl.)'}
                    </label>
                    <input
                        type="text"
                        inputMode="decimal"
                        disabled={variantsDriving}
                        style={{
                            ...fieldInputStyle,
                            opacity: variantsDriving ? 0.55 : 1,
                            borderColor: priceInvalid ? 'var(--danger)' : (fieldInputStyle as any).borderColor,
                            boxShadow: priceInvalid ? '0 0 0 1px var(--danger) inset' : (fieldInputStyle as any).boxShadow,
                        }}
                        placeholder={isRTL ? 'مثال: 29' : 'e.g. 29'}
                        value={discountedPrice}
                        onChange={e => {
                            const v = sanitizeDecimalInput(normalizeArabicNumerals(e.target.value));
                            setDiscountedPrice(v);
                            setOriginalPrice(v);
                        }}
                    />
                    <div style={{ marginTop: 6, fontSize: '0.72rem', fontWeight: 700, color: 'var(--text-muted)', lineHeight: 1.6 }}>
                        {variantsDriving
                            ? (isRTL ? 'يُدار من «أنواع المنتج» بالأسفل.' : 'Managed by the product versions below.')
                            : (isRTL
                                ? 'سعرٌ واحدٌ واضح يراه المشتري. ولا تُكتب نسبةُ خصمٍ ولا سعرٌ سابق في أيّ حقل.'
                                : 'One clear price the buyer sees. No percentage and no previous price anywhere.')}
                    </div>
                </div>
            </div>

            {/* v13.30 — حاسبة ضريبة القيمة المضافة (طلب ناصر): السعر يُدخل
                شاملاً (نظام العرض السعودي)، والحاسبة تستخرج الضريبة المضمّنة
                لحظياً، ونفس القيمة تظهر على فاتورة الطلب تلقائياً. */}
            {(() => {
                const sell = Number(normalizedDiscountedPrice) || 0;
                if (!(sell > 0)) return null;
                // v14.17 — النسبة من مصدرها الوحيد لا من ثابتٍ في الكود،
                // والحاسبة تظهر فقط للتاجر المسجَّل ضريبياً: غير المسجَّل
                // لا يجوز له تحصيل ضريبة، وكانت البطاقة تَعِده بأنها
                // «تُطبع تلقائياً على فاتورة كل طلب» وهي لا تُطبع له.
                if (!vatRegistered) return null;
                const s = splitInclusive(sell, vatRate);
                return (
                    <div style={{
                        margin: '-12px 0 16px', padding: '10px 14px', borderRadius: 12,
                        background: 'rgba(13, 148, 136, 0.08)', border: '1px solid rgba(13, 148, 136, 0.35)',
                        color: 'var(--text-primary)', fontSize: '0.76rem', fontWeight: 800, lineHeight: 1.8,
                    }}>
                        🧾 {isRTL
                            ? <>حاسبة الضريبة ({vatRate}٪): سعر البيع <b>{fmtSAR(s.total)}</b> ر.س شامل الضريبة = الأساس <b>{fmtSAR(s.base)}</b> ر.س + ضريبة <b style={{ color: '#0d9488' }}>{fmtSAR(s.vat)}</b> ر.س — تُطبع تلقائياً على فاتورة كل طلب.</>
                            : <>VAT calculator ({vatRate}%): selling price <b>{fmtSAR(s.total)}</b> SAR incl. VAT = base <b>{fmtSAR(s.base)}</b> + VAT <b style={{ color: '#0d9488' }}>{fmtSAR(s.vat)}</b> — shown automatically on every order invoice.</>}
                    </div>
                );
            })()}

            {/* v12.62 — عندما توجد نسخ: السعران العامان يُضبطان تلقائياً
                على أرخص نسخة حتى لا يلتبس التاجر بين سعرين. */}
            {variantsDriving && (
                <div style={{
                    margin: '-12px 0 16px', padding: '10px 14px', borderRadius: 12,
                    background: 'var(--notif-unread-bg)', border: '1px solid var(--primary-light)',
                    color: 'var(--text-primary)', fontSize: '0.76rem', fontWeight: 700, lineHeight: 1.6,
                }}>
                    🧬 {isRTL
                        ? 'الأسعار تُدار الآن من «أنواع المنتج» بالأسفل — هذان الحقلان يُضبطان تلقائياً على أرخص نوع، والبطاقة ستعرض «يبدأ من».'
                        : 'Prices are now managed by the product versions below — these two fields auto-follow the cheapest version, and the card will show “From …”.'}
                </div>
            )}
        </>
    );
};

export default DealPriceFields;
