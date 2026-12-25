import { supabase } from '../services/supabaseClient';
import type { LocationPackage } from '../data/packages';
import { saveErrorMessage } from '../utils/publishError';
import { locationsText } from '../utils/subscription';
import { packageDays } from '../../shared/vatMath';

/**
 * كتالوجُ باقات المواقع وأسعارُها — صفٌّ واحدٌ في `platform_settings`، يقرؤه الجميع ويكتبه المديرُ الأعلى
 * وحده (حارسٌ في القاعدة منذ v17.45). ومصدرُ السعر واحد: ما هنا يُعرض للتاجر ويُحاسَب به.
 */
const KEY = 'location_packages';
/** الباقةُ التي يتبعها سقفُ مواقعِ متجرٍ لا باقةَ له. */
const DEFAULT_KEY = 'default_package_id';

const sanitize = (arr: any): LocationPackage[] => {
    if (!Array.isArray(arr)) return [];
    return arr.map((p: any, i: number) => ({
        id: Number(p?.id) || i + 1,
        max: Math.max(1, Math.round(Number(p?.max) || 1)),
        // السعرُ بخانتين عشريّتين: التقريبُ إلى عددٍ صحيح كان يحوّل 299.99 إلى 300.
        price: Math.max(0, Math.round((Number(p?.price) || 0) * 100) / 100),
        discount: Math.min(100, Math.max(0, Math.round(Number(p?.discount) || 0))),
        durationDays: packageDays(p?.durationDays),
        ar: String(p?.ar || `باقة ${i + 1}`),
        en: String(p?.en || `Package ${i + 1}`),
        active: p?.active !== false,
    }));
};

export interface Catalogue {
    packages: LocationPackage[];
    defaultId: number | null;
}

/** أثرُ تغيير الكتالوج على المتاجر المشتركة. */
export interface CapSync {
    updated: number;
    /** بقيت متاجرُ يصلها السقفُ الجديد من مهمّة الخادم. */
    more: boolean;
    /** متاجرُ لها سقفٌ خاصّ وضعته الإدارة، فلا تتبع باقتَها. */
    specialCount: number;
    special: Array<{ name: string; max: number }>;
}

export const packageRepository = {
    /**
     * كتالوجُ الباقات كما هو على الخادم. `null` = تعذّرت القراءة · `[]` = لا كتالوج.
     * 🔴 v17.45 — كان الفشلُ يعود بباقاتٍ مكتوبةٍ في الكود، فيرى التاجرُ أسعاراً ليست أسعارَنا، ويحفظها المديرُ
     *    فوق الكتالوج الحيّ بضغطة. السعرُ الذي لم يُقرأ لا يُعرض.
     */
    async load(): Promise<LocationPackage[] | null> {
        const { data, error } = await supabase.from('platform_settings').select('value').eq('key', KEY).maybeSingle();
        return error ? null : sanitize(data?.value);
    },

    /** للوحة المدير: الكتالوجُ ومعه الباقةُ الافتراضيّة. `null` = تعذّرت القراءة، فلا يُحفظ شيءٌ فوقها. */
    async loadCatalogue(): Promise<Catalogue | null> {
        const { data, error } = await supabase.from('platform_settings').select('key,value').in('key', [KEY, DEFAULT_KEY]);
        if (error || !data) return null;
        const of = (key: string): unknown => data.find((r: { key: string }) => r.key === key)?.value;
        const id = Number(of(DEFAULT_KEY));
        return { packages: sanitize(of(KEY)), defaultId: Number.isInteger(id) && id > 0 ? id : null };
    },

    /** الاثنان في جملةٍ واحدة: لا تُحفظ الباقاتُ ويبقى السقفُ الافتراضيُّ على باقةٍ أُخفيت. */
    async saveCatalogue({ packages, defaultId }: { packages: LocationPackage[]; defaultId: number }): Promise<{ success: boolean; error?: string }> {
        const updated_at = new Date().toISOString();
        const value = sanitize(packages).map((p) => ({
            ...p,
            // لا تعرضهما الواجهةُ الحاليّة؛ يقرؤهما التطبيقُ المثبَّت، فيُشتقّان من العدد ولا يبقيان على عددٍ تغيّر.
            descAr: p.max === 1 ? 'موقع واحد فقط' : `حتى ${locationsText(p.max, true)}`,
            descEn: p.max === 1 ? '1 location only' : `up to ${locationsText(p.max, false)}`,
        }));
        const { data, error } = await supabase.from('platform_settings')
            .upsert([{ key: KEY, value, updated_at }, { key: DEFAULT_KEY, value: defaultId, updated_at }], { onConflict: 'key' })
            .select('key');
        if (error) return { success: false, error: error.code === '42501' ? 'أسعار الباقات يغيّرها المدير الأعلى وحده.' : saveErrorMessage(error, true) };
        if ((data?.length ?? 0) < 2) return { success: false, error: 'لم تُحفظ الباقات. حدّث الصفحة ثم أعد المحاولة.' };
        return { success: true };
    },

    /** يصل سقفُ كلّ باقةٍ إلى المشتركين فيها. `null` = تعذّر. */
    async syncCaps(): Promise<CapSync | null> {
        const { data, error } = await supabase.rpc('admin_sync_package_limits');
        if (error || data?.success !== true) return null;
        const old = data.default_updated === undefined;
        const n = (v: unknown): number => (Number.isInteger(v) && Number(v) > 0 ? Number(v) : 0);
        return {
            // العددُ كلُّه، ومنه من لا باقةَ له (`default_updated`).
            updated: n(data.stores_updated),
            more: data.more === true,
            // خادمٌ لم تبلغه هجرةُ v17.45 يعدّ هنا من لا باقةَ له أصلاً، لا من وُضع له سقفٌ خاصّ.
            specialCount: old ? 0 : n(data.stores_unbound),
            special: !old && Array.isArray(data.unbound) ? data.unbound.map((x: any) => ({ name: String(x?.name || '—'), max: n(x?.max_branches) })) : [],
        };
    },
};
