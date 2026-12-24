/**
 * RevokeVerification — سحبُ توثيقٍ معتمد من بطاقة الطلب نفسِها (v17.35 · أمرُ ناصر ٢١ ديسمبر)
 * ═══════════════════════════════════════════════════════════════════════════
 * «لا أستطيع إلغاء أيّ تاجرٍ موثَّق، وقد يكون ليس هو صاحبَ الشأن». الدالّةُ
 * `admin_revoke_verification` قائمةٌ على الخادم منذ v14.95 ولم يكن لها زرٌّ في أيّ
 * شاشة — فكان التوثيقُ باباً يُفتح ولا يُغلق.
 *
 * ── ثلاثةُ قراراتٍ مقصودة ─────────────────────────────────────────────────
 * • السببُ إلزاميّ: هو ما يقرؤه التاجر في إشعاره وفي بطاقة التوثيق، وسحبٌ بلا سببٍ
 *   يُرسله إلينا يسأل «لماذا؟».
 * • الأثرُ يُقال قبل الضغط لا بعده: تُوقَف عروضُه المنشورة وتزول علامةُ «موثّق»،
 *   وطلباتُه القائمة تكمل — وهو حرفياً ما تفعله الدالّة.
 * • النجاحُ بدليل: عددُ العروض التي أوقفتها القاعدة يُعرض كما أعادته، و`ok:false`
 *   يصل بـ`error=null` من PostgREST فيُفحص هو لا الخطأ وحده (درسُ `adminResolve`).
 *   و«هل يستطيع أن يُعيد عروضه بنفسه؟» جوابُ بوّابة النشر على الخادم لا افتراضُ
 *   الشاشة: التوثيقُ يمنع النشر في وضع «إلزاميّ» وحده.
 *
 * 🪤 ضغطتان سريعتان = نداءان: القفلُ مرجعٌ يُرفع قبل أوّل `await` (حالةُ React
 *    لا تصل المعالجَ الثاني إلّا بعد الرسم).
 * 🪤 `NOT_VERIFIED` ليس عطلاً: أدمنٌ آخر سحبه (أو انتهت الوثيقة) والشاشةُ قديمة —
 *    فيُقال ذلك ويُعاد جلبُ الطابور.
 */
import React, { useRef, useState } from 'react';
import { useApp } from '../../../context/AppContext';
import { toneBg, toneFg } from '../ui';
import { arCount, DEALS } from '../../../utils/arPlural';
import { verificationRepository } from '../../../repositories/verificationRepository';
import type { AdminVerificationRow } from '../../../repositories/verificationRepository';

/** أقصى طول للسبب — يصل التاجرَ إشعاراً، وإشعارٌ بطول صفحةٍ لا يُقرأ. */
export const REVOKE_REASON_MAX = 300;

/** بلا سبب: تقولها الشاشةُ قبل النداء، والخادمُ لسببٍ لا نصَّ فيه (نقاطٌ وحدها) — جملةٌ واحدة. */
const NEEDS_REASON = 'اكتب سبب السحب — هو ما يصل التاجر، ولا يُسحب توثيقٌ بلا سبب.';

/** ما يُقال بعد سحبٍ ناجح — العددُ وحكمُ النشر ممّا أعادته القاعدة، والغائبُ لا يُقال فيه شيء. */
export const revokeDoneText = (paused: number, canPublish?: boolean): string => [
    '🚫 سُحب التوثيق ووصل التاجرَ إشعارٌ بالسبب.',
    paused > 0
        ? `عددُ ما أُوقف من عروضه المنشورة: ${arCount(paused, DEALS)}.`
        : 'لم يكن له عرضٌ منشورٌ ليُوقَف.',
    canPublish === false ? 'ولا يستطيع النشر حتى تعتمد له طلبَ توثيقٍ جديداً.' : '',
    canPublish === true
        ? '⚠️ ووضعُ التوثيق الحاليّ لا يمنع النشر، فيستطيع إعادة نشر عروضه بنفسه. لمنعه: بطاقة «سياسة التوثيق» في هذه الشاشة ← «إلزام»، و«وضع السفر» مطفأ.'
        : '',
].filter(Boolean).join('\n');

const meta: React.CSSProperties = { fontSize: '.68rem', fontWeight: 800, color: 'var(--adm-fg-3)' };
const field: React.CSSProperties = {
    width: '100%', padding: '9px 11px', fontSize: '.85rem', fontWeight: 700,
    borderRadius: 'var(--adm-r-sm)', border: '1px solid var(--adm-border)',
    background: 'var(--adm-surface-2)', color: 'var(--adm-fg)', fontFamily: 'inherit',
};

export const RevokeVerification: React.FC<{
    row: AdminVerificationRow;
    /** بعد سحبٍ ناجح (أو حالٍ تبيّن أنها تغيّرت) — يُعيد المنادي جلبَ الطابور. */
    onDone: () => void;
}> = ({ row, onDone }) => {
    const { customAlert, customConfirm } = useApp();
    const [reason, setReason] = useState('');
    const [busy, setBusy] = useState(false);
    const [err, setErr] = useState('');
    const inFlight = useRef(false);

    const revoke = async () => {
        if (inFlight.current) return;
        const why = reason.trim();
        if (!why) { setErr(NEEDS_REASON); return; }
        inFlight.current = true;
        try {
            const ok = await customConfirm(
                `🚫 سحب توثيق «${row.shop || row.storeId}»؟\n\n`
                + `السبب الذي سيصل التاجر: ${why}\n\n`
                + 'ستزول علامة «موثّق» عن متجره، وتُوقَف عروضه المنشورة الآن، ويصله إشعارٌ بالسبب. '
                + 'طلباته القائمة تكمل كما هي، وله أن يرسل طلب توثيقٍ جديداً تراجعه أنت.');
            if (!ok) return;
            setBusy(true); setErr('');
            const r = await verificationRepository.adminRevoke(row.storeId, why);
            setBusy(false);
            if (!r.ok) {
                if (r.error === 'NOT_VERIFIED') {
                    await customAlert('هذا المتجر لم يعد موثّقاً — سُحب توثيقه أو انتهت وثيقته قبل ضغطتك. تُحدَّث القائمة الآن.');
                    onDone();
                    return;
                }
                setErr(r.error === 'REASON_REQUIRED' ? NEEDS_REASON
                    : r.msg || `تعذّر سحب التوثيق (${r.error || 'خطأ غير معروف'}).`);
                return;
            }
            await customAlert(revokeDoneText(r.pausedDeals || 0, r.canPublish));
            onDone();
        } finally {
            inFlight.current = false;
        }
    };

    return (
        <div style={{ display: 'grid', gap: 7, marginTop: 4, paddingTop: 10, borderTop: '1px dashed var(--adm-border)' }}>
            <label style={meta} htmlFor={`revoke-${row.id}`}>سحب التوثيق — والسبب هو ما يصل التاجر</label>
            <textarea
                id={`revoke-${row.id}`} value={reason} rows={2} maxLength={REVOKE_REASON_MAX}
                onChange={(e) => { setReason(e.target.value); setErr(''); }}
                placeholder="مثال: تبيّن أن السجلّ ليس باسم صاحب هذا الحساب"
                className="adm-focusable" style={{ ...field, resize: 'vertical', lineHeight: 1.7 }}
            />
            {err && (
                <div role="alert" style={{
                    padding: '9px 11px', borderRadius: 'var(--adm-r-sm)', whiteSpace: 'pre-wrap',
                    background: 'var(--adm-bad-bg)', color: 'var(--adm-bad-fg)', lineHeight: 1.75,
                    fontSize: '.79rem', fontWeight: 700,
                }}>{err}</div>
            )}
            <button
                type="button" onClick={revoke} disabled={busy} className="adm-focusable"
                style={{
                    width: '100%', padding: '10px 16px', borderRadius: 'var(--adm-r-sm)',
                    border: '1px solid transparent', fontSize: '.84rem', fontWeight: 800,
                    cursor: busy ? 'not-allowed' : 'pointer', opacity: busy ? .5 : 1,
                    background: toneBg('bad'), color: toneFg('bad'),
                }}
            >{busy ? '⏳ جارٍ السحب…' : '🚫 سحب التوثيق'}</button>
        </div>
    );
};

export default RevokeVerification;
