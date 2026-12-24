/**
 * DeliveryStatus — رأسُ بطاقة «خدمة التوصيل» ومفتاحُها (v17.38)
 * ═══════════════════════════════════════════════════════════════
 * خرجا من `DeliveryCard` ومعهما عيبان كانا يجعلان التاجرَ يظنّ التوصيلَ
 * موقوفاً وهو ظاهرٌ للمشترين (بلاغُ ناصر: «تمّ إلغاؤها … ولا زالت ظاهرة»):
 *
 * 🔴 **الرأسُ كان يقرأ المربّعَ لا المحفوظ**: يُزيل التاجرُ العلامةَ فتقول
 *    البطاقةُ «موقوفة» في اللحظة نفسِها — قبل «حفظ» — فيُغلقها ويمضي ولم
 *    يُكتب شيء. ⇒ الرأسُ يقول **ما على الخادم**، وما لم يُحفظ يقوله سطرٌ
 *    تحت المربّع حتى يُحفظ.
 * 🔴 **وإيقافُ الإدارة لمتجرٍ بعينه** كان يصل إشعاراً وحده، والبطاقةُ بعده
 *    تقول «مفعّلة». ⇒ يُقال في الرأس، والسببُ تحته.
 */
import React, { useEffect, useState } from 'react';
import { supabase } from '../../services/supabaseClient';

export interface DeliveryBlock { on: boolean; reason: string }

/**
 * هل أوقفت الإدارةُ التوصيلَ على هذا المتجر؟
 * 🪤 قراءةٌ منفصلةٌ عن إعدادات البطاقة عمداً: لو رُفض أحدُ هذين العمودين على
 *    خادمٍ أقدم لسقطت القراءةُ كلُّها وانقفل الحفظ — والتفصيلُ لا يُسقط الأصل.
 */
export const useDeliveryBlock = (userId: string, open: boolean): DeliveryBlock | null => {
    const [block, setBlock] = useState<DeliveryBlock | null>(null);
    useEffect(() => {
        if (!open || !userId) return;
        let alive = true;
        const read = async (): Promise<void> => {
            const { data, error } = await supabase
                .from('store_profiles')
                .select('delivery_blocked_by_admin,delivery_block_reason')
                .eq('store_id', userId)
                .maybeSingle();
            if (!alive || error) return;
            const row = data as { delivery_blocked_by_admin?: boolean; delivery_block_reason?: string | null } | null;
            setBlock({ on: row?.delivery_blocked_by_admin === true, reason: (row?.delivery_block_reason || '').trim() });
        };
        void read().catch(() => { /* تفصيلٌ لا يُسقط البطاقة */ });
        return () => { alive = false; };
    }, [userId, open]);
    return block;
};

type T = (ar: string, en: string) => string;

/** سطرُ الحالة: ما على الخادم — لا ما على المربّع. و`savedOn` الفارغةُ «لم تُقرأ» لا «موقوفة». */
export const deliveryStateLine = (t: T, p: { loaded: boolean; savedOn: boolean | null; zones: number; block: DeliveryBlock | null }): string => {
    if (p.block?.on) return t('موقوفة بقرار إدارة تاكي — كل الطلبات استلام من المتجر', 'Paused by TAKI administration — all orders are pickup');
    if (!p.loaded) return t('وصّل طلباتك إلى عنوان المشتري داخل نطاق ترسمه لكل فرع', 'Deliver to buyers inside a zone you draw per branch');
    if (p.savedOn === null) return t('تعذّرت قراءة حالتها الآن', 'Its current status could not be read');
    return p.savedOn
        ? t(`مفعّلة · ${p.zones} نطاق`, `On · ${p.zones} zone(s)`)
        : t('موقوفة — كل الطلبات استلام من المتجر', 'Off — all orders are pickup');
};

const notice: React.CSSProperties = {
    background: 'rgba(245,158,11,0.14)', border: '1.5px solid rgba(245,158,11,0.5)', borderRadius: 14,
    padding: '11px 13px', fontSize: '0.82rem', fontWeight: 800, color: 'var(--text-primary)', lineHeight: 1.7,
};

export const DeliveryHeader: React.FC<{
    t: T; line: string; open: boolean; onToggle: () => void; buttonStyle: React.CSSProperties;
}> = ({ t, line, open, onToggle, buttonStyle }) => (
    <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 10 }}>
        <div style={{ minWidth: 0 }}>
            <h3 style={{ fontSize: '1rem', fontWeight: 900, margin: 0, color: 'var(--text-primary)' }}>
                🚚 {t('خدمة التوصيل', 'Delivery service')}
            </h3>
            <div style={{ fontSize: '0.78rem', color: 'var(--text-secondary)', fontWeight: 700, marginTop: 4 }}>
                {line}
            </div>
        </div>
        <button type="button" onClick={onToggle} style={buttonStyle}>
            {open ? t('إغلاق', 'Close') : t('إدارة', 'Manage')}
        </button>
    </div>
);

export const DeliverySwitch: React.FC<{
    t: T; enabled: boolean; savedOn: boolean | null; onChange: (on: boolean) => void; block: DeliveryBlock | null;
}> = ({ t, enabled, savedOn, onChange, block }) => (
    <>
        {block?.on && (
            <div style={notice}>
                {t('⏸ أوقفت إدارة تاكي التوصيل على متجرك، فلا يظهر لأي مشترٍ مهما كانت إعداداتك هنا. الاستلام من المتجر يعمل كالمعتاد.',
                    '⏸ TAKI administration has paused delivery for your store, so no buyer sees it whatever you set here. Store pickup works as usual.')}
                {block.reason && <div style={{ marginTop: 4 }}>{t('السبب: ', 'Reason: ')}{block.reason}</div>}
            </div>
        )}
        <label style={{ display: 'flex', alignItems: 'center', gap: 10, cursor: 'pointer', background: 'var(--body-bg)', border: '1.5px solid var(--border-color)', borderRadius: 14, padding: '12px 14px' }}>
            <input type="checkbox" checked={enabled} onChange={e => onChange(e.target.checked)} style={{ width: 20, height: 20, accentColor: 'var(--primary)' }} />
            <span style={{ fontWeight: 900, fontSize: '0.9rem', color: 'var(--text-primary)' }}>
                {t('تشغيل خدمة التوصيل لمتجري', 'Enable delivery for my store')}
            </span>
        </label>
        {savedOn !== null && enabled !== savedOn && (
            <div role="status" style={notice}>
                {enabled
                    ? t('لم يُحفظ بعد: التوصيل ما زال موقوفاً حتى تضغط «حفظ إعدادات التوصيل» أدناه.',
                        'Not saved yet: delivery stays off until you press “Save delivery settings” below.')
                    : t('لم يُحفظ بعد: التوصيل ما زال ظاهراً للمشترين حتى تضغط «حفظ إعدادات التوصيل» أدناه.',
                        'Not saved yet: buyers still see delivery until you press “Save delivery settings” below.')}
            </div>
        )}
    </>
);
