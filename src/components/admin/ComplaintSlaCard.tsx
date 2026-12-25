/**
 * ComplaintSlaCard — «⏳ مهلة ردّ التاجر على الشكوى» للتجّار كلِّهم (v16.85)
 * ═══════════════════════════════════════════════════════════════════════════
 * 🔴 لماذا عادت: أُسقطت بطاقةُ المهلة في v15.94 **بأمر ناصر** — وكان الأمرُ
 *    صائباً حينها، إذ لم تكن تضبط إلّا جملةً في نافذة الشكوى وقد حُذفت تلك
 *    الجملة، «ومقبضٌ لا يُحرّك شيئاً أسوأُ من غيابه». لكنّ v16.81 جعلت
 *    `complaints_sla_hours` تقود **عدّادَ التاجر الحقيقيّ**
 *    (`merchant_due_at`) وتصعيدَ الإدارة — فصار إعداداً حيّاً **بلا شاشةٍ
 *    تضبطه**، وهي الحالةُ التي تُعيد ناصراً إليّ ليغيّر وعداً يُقال لتجّاره.
 *    (سأل حرفياً: «أين مهلة الرد على الشكاوي التي ذكرتها لجميع التجار؟».)
 *
 * 🪤 والمهلةُ تُختم **مرّةً واحدة** لحظةَ توجيه الشكوى إلى المتجر:
 *    `NEW.merchant_due_at := now() + …` داخل `tr_complaint_route_to_merchant`.
 *    فتغييرُ الرقم لا يُحرّك عدّاداً جارياً — وهذا مقصود (لا تُمدَّد مهلةُ
 *    تاجرٍ تأخّر بأثرٍ رجعيّ، ولا تُقصَّر على من بدأ على وعدٍ آخر). والبطاقةُ
 *    تقول ذلك صراحةً، فلا يظنّ المديرُ أن ضبطَه لم يُحفظ.
 *
 * 🪤 ولا رقمَ ساعاتٍ يُصاغ باليد: `hoursOrDaysGen` هي المكان الوحيد
 *    (قاعدةُ v14.92 — «٦ ساعة» و«1 hours» كلاهما خطأ).
 * 🪤 ولا تُرسم القيمةُ قبل وصولها: افتراضٌ معروضٌ ثمّ حفظٌ = كتابةُ رقمٍ
 *    افتراضيّ فوق رقمٍ حقيقيّ (درسُ لوحة الأدوات).
 */
import React, { useCallback, useEffect, useState } from 'react';
import { supabase } from '../../services/supabaseClient';
import { writePlatformSetting } from '../../services/platformSettingWrite';
import { useApp } from '../../context/AppContext';
import { hoursOrDaysGen } from '../../utils/bookingHold';
import { AdmSection, AdmSkeleton, AdmError, AdmButton, AdmNumber, ADM_FIELD } from './ui';

const KEY = 'complaints_sla_hours';
const DEFAULT_H = 24;
const MIN_H = 1;
const MAX_H = 720;      // ثلاثون يوماً — سقفٌ يمنع الخطأَ الكتابيّ لا أكثر

export const ComplaintSlaCard: React.FC = () => {
    const { customAlert } = useApp();
    const [hours, setHours] = useState<number | null>(null);
    const [saved, setSaved] = useState<number | null>(null);
    const [loading, setLoading] = useState(true);
    const [err, setErr] = useState('');
    const [saving, setSaving] = useState(false);

    const load = useCallback(async () => {
        setLoading(true); setErr('');
        const { data, error } = await supabase
            .from('platform_settings').select('value').eq('key', KEY).maybeSingle();
        if (error) { setErr(error.message); setLoading(false); return; }
        const n = Number(data?.value);
        const v = Number.isFinite(n) && n >= MIN_H && n <= MAX_H ? n : DEFAULT_H;
        setHours(v); setSaved(v); setLoading(false);
    }, []);
    useEffect(() => { void load(); }, [load]);

    const save = async () => {
        if (hours == null) return;
        if (!Number.isFinite(hours) || hours < MIN_H || hours > MAX_H) {
            await customAlert(`⚠️ المهلة بين ${hoursOrDaysGen(MIN_H, true)} و${hoursOrDaysGen(MAX_H, true)}.`);
            return;
        }
        setSaving(true);
        const e = await writePlatformSetting(KEY, hours, 'مهلة ردّ التاجر على شكوى المشتري (بالساعات)');
        setSaving(false);
        if (e) { await customAlert('❌ ' + e); return; }
        // 🪤 كلُّ كتابةٍ تُثبَت بقراءةٍ بعدها — وإلّا فهي وهم (قاعدةُ الخزنة).
        await load();
        await customAlert(`✅ صارت مهلةُ ردّ التاجر ${hoursOrDaysGen(hours, true)} — على الشكاوى الجديدة.`);
    };

    if (loading) return <AdmSkeleton />;
    if (err) return <AdmError message={err} onRetry={load} />;

    return (
        // 🔴 v16.87 — صعدت البطاقةُ إلى مستوى الشاشة (تُرى على كلّ تبويب،
        //    لا على «شكاوى للإدارة» وحده)، فصارت تُطوى: عنوانُها يبقى سطراً
        //    ظاهراً دائماً — وهو **نصُّ ما بحث عنه ناصر بالضبط** — ولا تزاحم
        //    قائمةَ البلاغات على الجوّال. ومفتوحةٌ افتراضياً فلا يحتاج نقرةً
        //    ليرى الرقم.
        <AdmSection
            title="⏳ مهلة ردّ التاجر على الشكوى"
            collapsible
            defaultOpen
            badge={{ text: hoursOrDaysGen(saved ?? DEFAULT_H, true), tone: 'info' }}
        >
            <div style={{ fontSize: '0.82rem', fontWeight: 700, lineHeight: 1.9, color: 'var(--text-secondary)', marginBottom: 12 }}>
                تسري على <b>كل التجّار</b>. حين تُوجَّه شكوى إلى متجر يبدأ عدّادُه بهذه المدّة،
                ويظهر في «شكاوى عملائي» عنده وفي هذه الشاشة عندك.
                <span style={{ display: 'block', marginTop: 6 }}>
                    ℹ️ الشكاوى <b>المفتوحة الآن</b> تحتفظ بمهلتها التي بدأت بها — التغييرُ
                    للشكاوى الجديدة. ولضبط شكوى بعينها استعمل «⏳ اضبط مهلة التاجر» على صفّها.
                </span>
            </div>

            <div style={{ display: 'flex', gap: 10, alignItems: 'center', flexWrap: 'wrap' }}>
                <AdmNumber
                    value={hours ?? DEFAULT_H}
                    onChange={setHours}
                    min={MIN_H}
                    max={MAX_H}
                    fallback={DEFAULT_H}
                    aria-label="مهلة ردّ التاجر بالساعات"
                    style={{ ...ADM_FIELD, width: 96 }}
                />
                <span style={{ fontWeight: 800, fontSize: '0.85rem', color: 'var(--text-primary)' }}>
                    ساعة — أي {hoursOrDaysGen(hours ?? DEFAULT_H, true)}
                </span>
                <AdmButton onClick={save} disabled={saving || hours === saved}>
                    {saving ? 'جارٍ الحفظ…' : hours === saved ? 'محفوظ' : 'حفظ'}
                </AdmButton>
            </div>
        </AdmSection>
    );
};

export default ComplaintSlaCard;
