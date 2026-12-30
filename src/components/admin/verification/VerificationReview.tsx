/**
 * VerificationReview — بطاقةُ قرارٍ واحد: نظرةٌ وضغطتان (v14.95)
 * ═══════════════════════════════════════════════════════════════════════════
 * المراجعُ واحدٌ ويقرأ على جوّاله. فكل ما يلزم القرار في بطاقةٍ واحدة بترتيب
 * القراءة لا بترتيب الجدول: **مَن** (المتجر وصاحبه) ثمّ **ماذا يدّعي** (الاسم
 * والرقم) ثمّ **أين يُتحقَّق** (زرّ السجل) ثمّ **القرار**.
 *
 * ── ثلاثة قراراتٍ مقصودة ─────────────────────────────────────────────────
 * • 🔴 **حقل «الاسم النظاميّ» يبدأ فارغاً**: ملؤه بما كتبه التاجر يجعل الاعتماد
 *   نسخاً لا تحقّقاً، والاسمُ هذا يُطبع على فاتورةٍ ضريبية. وبجانبه زرُّ «انسخ ما
 *   كتبه التاجر» — ضغطةٌ واحدة لكنها **قرارٌ واعٍ** (درس v14.71).
 * • 🔴 **الإقرار عند اختلاف الاسمين إلزاميّ** — والحَكَمُ القاعدة: إن تساهلت
 *   هذه الشاشة ردَّت `NAME_MISMATCH_UNACKED`، فيُعرض الاسمان ويُطلب الإقرار.
 * • **وثيقة العمل الحر لا سجلّ عامّ لها** — يُقال ذلك صراحةً في البطاقة
 *   (`assurance='declared'`)، فلا يبدو الإقرار سجلّاً.
 *
 * 🪤 ولا نجاحَ بلا دليل: `adminResolve` تُرجع `ok:false` **بـ`error=null` من
 *    PostgREST**، فمن يفحص الخطأ وحده يرى «نجاحاً» لقرارٍ لم يُكتب.
 */
import React, { useState } from 'react';
import { useApp } from '../../../context/AppContext';
import { CopyButton } from '../CopyButton';
import { AdmPill, AdmButton, toneBg, toneFg } from '../ui';
import type { Tone } from '../ui';
import { VerificationPill } from './VerificationPill';
import { RegisterDoc } from './RegisterDoc';
import { useLateRegisterDoc } from '../../../hooks/useLateRegisterDoc';
import { lazyBoundary } from '../../../utils/lazyBoundary';
import { RegistryPanel } from './RegistryPanel';
import { RevokeVerification } from './RevokeVerification';
import {
    REJECT_REASONS, kindLabel, registryUrl, registryMeta, sameName, fmtDate, updateLabel } from './verificationStatus';
import type { RejectCode } from './verificationStatus';
import { verificationRepository } from '../../../repositories/verificationRepository';
import type { AdminVerificationRow, CurrentRegister } from '../../../repositories/verificationRepository';

// القراءةُ لا تُنزَّل إلّا مع أوّل صورةٍ تُفتح. وهي تلميحٌ لا شرط: إن لم تصل بقيت الصورةُ والقرارُ كما هما (وفشلُ التنزيل كان يُسقط اللوحةَ كلَّها).
const ReadingNote: React.FC<{ role: 'status' | 'alert'; children: string }> = ({ role, children }) => (
    <p role={role} style={{ margin: 0, fontSize: '.76rem', lineHeight: 1.8, fontWeight: 600, color: 'var(--adm-fg-2)' }}>{children}</p>
);
const RegisterReading = lazyBoundary(
    () => import('./RegisterReading').catch(() => ({ default: () => <ReadingNote role="alert">تعذّر تحميل قارئ الصور. قارن الصورة بعينك بما كتبه التاجر، أو حدّث الصفحة لتحميله من جديد.</ReadingNote> })),
    <ReadingNote role="status">⏳ نجهّز قارئ الصورة…</ReadingNote>,
);

// ── أنماطٌ مشتركة: سطحٌ أفتح داخل البطاقة، وحافّةٌ من رموز الثيم ──────────
const panel: React.CSSProperties = {
    background: 'var(--adm-surface-3)', border: '1px solid var(--adm-border)',
    borderRadius: 'var(--adm-r-sm)', padding: '10px 12px',
};
const meta: React.CSSProperties = { fontSize: '.68rem', fontWeight: 800, color: 'var(--adm-fg-3)' };
const strong: React.CSSProperties = {
    fontSize: '.86rem', fontWeight: 800, color: 'var(--adm-fg)', wordBreak: 'break-word',
};
const field: React.CSSProperties = {
    width: '100%', padding: '9px 11px', fontSize: '.85rem', fontWeight: 700,
    borderRadius: 'var(--adm-r-sm)', border: '1px solid var(--adm-border)',
    background: 'var(--adm-surface-2)', color: 'var(--adm-fg)', fontFamily: 'inherit',
};

/** v17.35 — سحبٌ سابقٌ لتوثيق المتجر نفسِه: متى، ولماذا (كما كتبه مَن سحب). */
interface PriorRevocation { at: string | null; note: string | null }

/** ما اختلف بين المعتمد وما أرسله التاجر، بكلمةٍ يقرؤها المراجع قبل الأرقام. ولا يُقال عن الصورة إلا ما وصل. */
const changes = (was: CurrentRegister, row: AdminVerificationRow): string => {
    if (was.docKind !== row.docKind) return `نوع الوثيقة: صار ${kindLabel(row.docKind)}`;
    const number = was.docNumber.trim() !== row.docNumber.trim(), name = !sameName(was.legalName, row.claimedName);
    const said = [number && name ? 'الرقم والاسم' : number ? 'الرقم وحده، والاسم نفسه' : name ? 'الاسم وحده، والرقم نفسه' : 'الرقم والاسم كما هما'];
    if ((was.docExpiry || '') !== (row.docExpiry || '')) said.push(`تاريخ الانتهاء: كان ${was.docExpiry || 'بلا تاريخ'} وصار ${row.docExpiry || 'بلا تاريخ'}`);
    if (row.docKind === 'cr' && row.docPath && !number && !name) said.push('والصورة جديدة');
    return said.join('، ');
};

/** زرُّ قرارٍ بنغمة دلالة — النغمة تقول أثر الضغطة قبل الضغط. */
const ActBtn: React.FC<{
    tone: Tone; onClick: () => void; children: React.ReactNode; disabled?: boolean;
}> = ({ tone, onClick, children, disabled }) => (
    <button
        type="button" onClick={onClick} disabled={disabled} className="adm-focusable"
        style={{
            width: '100%', padding: '10px 16px', borderRadius: 'var(--adm-r-sm)',
            border: '1px solid transparent', fontSize: '.84rem', fontWeight: 800,
            cursor: disabled ? 'not-allowed' : 'pointer', opacity: disabled ? .5 : 1,
            background: toneBg(tone), color: toneFg(tone),
        }}
    >{children}</button>
);

const Line: React.FC<{ label: string; children: React.ReactNode }> = ({ label, children }) => (
    <div style={{ display: 'grid', gap: 3 }}>
        <span style={meta}>{label}</span>
        <div style={strong}>{children}</div>
    </div>
);

export const VerificationReview: React.FC<{
    row: AdminVerificationRow;
    /** بعد أي قرارٍ ناجح — يُعيد المنادي جلبَ الطابور والعدّادات. */
    onDone: () => void;
}> = ({ row: listed, onDone }) => {
    const { row, awaited } = useLateRegisterDoc(listed);
    const { customAlert, customConfirm } = useApp();
    const [legalName, setLegalName] = useState('');   // 🔴 يبدأ فارغاً عمداً
    const [expiry, setExpiry] = useState(row.docExpiry || '');
    const [ack, setAck] = useState(false);
    const [refused, setRefused] = useState('');   // اسمٌ طلب الخادمُ الإقرارَ باختلافه
    const [code, setCode] = useState<RejectCode | ''>('');
    const [note, setNote] = useState('');
    const [busy, setBusy] = useState('');
    const [err, setErr] = useState('');
    // v17.35 — طلبٌ جديدٌ من متجرٍ سُحب توثيقُه يُقال للمراجع قبل أن يعتمد: `undefined` لم يُجب
    // الخادمُ بعد · `null` لا سحبَ سابق · `'unknown'` تعذّرت القراءة (فلا يُقال «نظيف»).
    const [prior, setPrior] = useState<PriorRevocation | null | 'unknown' | undefined>(undefined);
    React.useEffect(() => {
        if (row.status !== 'submitted') return undefined;
        let alive = true;
        verificationRepository.lastRevocation(row.storeId, row.id).then((r) => {
            if (!alive) return;
            setPrior(!r.ok ? 'unknown' : r.found ? { at: r.at ?? null, note: r.note ?? null } : null);
        });
        return () => { alive = false; };
    }, [row.id, row.storeId, row.status]);

    const reg = registryMeta(row.docKind);
    const url = registryUrl(row.docKind);
    const decided = row.status !== 'submitted';
    // الاسم المكتوب (أو المُدّعى قبل الكتابة) مقابل اسم المتجر — عرضٌ لا حُكم.
    // 🪤 وما رآه الخادمُ مختلفاً يظهر صندوقُ إقراره ولو تساوى هنا: كانت الرسالةُ تطلب إقراراً لا موضعَ له.
    const differs = !sameName(legalName || row.claimedName, row.shop) || (!!refused && refused === legalName.trim());
    const needAck = differs && !ack;
    // v17.56 — متجرٌ موثّقٌ يُحدّث سجلَّه: الاعتمادُ يستبدل المعتمد، والرفضُ يُبقيه
    const now = decided ? null : row.current;
    const isCr = row.docKind === 'cr', fresh = isCr ? 'السجل الجديد' : 'الوثيقة الجديدة', held = now?.docKind === 'cr' ? 'بسجله المعتمد' : 'بوثيقته المعتمدة';

    const approve = async () => {
        const typed = legalName.trim();
        if (!typed) { setErr('اكتب الاسم النظاميّ كما هو في السجل — هو ما يُطبع على فاتورة هذا المتجر.'); return; }
        if (needAck) { setErr('الاسم النظاميّ يختلف عن اسم المتجر — أقرّ بذلك صراحةً قبل الاعتماد.'); return; }
        const ok = await customConfirm(
            `✅ ${now ? `اعتماد ${fresh} لمتجر` : 'اعتماد توثيق'} «${row.shop || row.storeId}»؟\n\n`
            + `الاسم النظاميّ: ${typed}\n`
            + `${kindLabel(row.docKind)}: ${row.docNumber}\n\n`
            + (now ? `يحلّ محلّ المعتمد الآن: ${now.docNumber}${now.legalName ? ` · ${now.legalName}` : ''}\n\nيبقى المتجر موثّقاً، ويُكتب الرقم الجديد في ملفّه، ويُطبع الاسم الجديد على فواتيره.`
                : 'سيصبح المتجر موثّقاً، ويُكتب الرقم في ملفّه، ويُطبع الاسم على فواتيره.'));
        if (!ok) return;
        setBusy('approve'); setErr('');
        const r = await verificationRepository.adminResolve({
            id: row.id, approve: true, legalName: typed, expiry: expiry || null, nameAck: ack,
        });
        setBusy('');
        if (!r.ok) {
            // 🪤 حَكَمُ الاسم هو القاعدة — هنا يُعرض اسماها هي لا ما في الشاشة.
            if (r.error === 'NAME_MISMATCH_UNACKED') {
                setErr(`القاعدة ترى الاسمين مختلفين:\nالسجل: ${r.legalName || typed}\nالمتجر: ${r.shop || row.shop || '—'}\nأقرّ بذلك ثمّ أعِد المحاولة.`);
                setAck(false);
                setRefused(typed);
                return;
            }
            setErr(r.msg || `تعذّر الاعتماد (${r.error || 'خطأ غير معروف'}).`);
            return;
        }
        await customAlert(`✅ ${now ? (isCr ? 'اعتُمد السجل الجديد — وصله إشعار، ومتجره موثّق به.' : 'اعتُمدت الوثيقة الجديدة — وصله إشعار، ومتجره موثّق بها.') : 'اعتُمد التوثيق — وصله إشعار، وصار متجره موثّقاً.'}\nولسحبه لاحقاً: اختر «موثّق» من الحالات أعلى الطابور وافتح بطاقته.`);
        onDone();
    };

    const reject = async () => {
        if (!code) { setErr('اختر سبب الرفض — هو ما يصل التاجر، ولا يُرفض طلبٌ بلا سبب.'); return; }
        const reason = REJECT_REASONS.find(r => r.code === code);
        if (code === 'other' && !note.trim()) { setErr('سبب «أخرى» بلا ملاحظة لا يقول للتاجر شيئاً — اكتب ما يصحّحه.'); return; }
        const ok = await customConfirm(
            `❌ رفض طلب «${row.shop || row.storeId}»؟\n\n`
            + `الذي سيصل التاجر: ${reason?.merchantAr || ''}\n`
            + (note.trim() ? `وملاحظتك: ${note.trim()}\n` : '')
            + (now ? `\nويبقى المتجر موثّقاً ${held}، وله أن يُصحّح ويُرسل من جديد.` : '\nوله أن يُصحّح ويُرسل من جديد.'));
        if (!ok) return;
        setBusy('reject'); setErr('');
        const r = await verificationRepository.adminResolve({
            id: row.id, approve: false, rejectCode: code, note: note.trim() || null,
        });
        setBusy('');
        if (!r.ok) { setErr(r.msg || `تعذّر الرفض (${r.error || 'خطأ غير معروف'}).`); return; }
        await customAlert(`❌ رُفض الطلب ووصل التاجرَ السبب.${now ? `\nومتجره ما زال موثّقاً ${held}.` : ''}`);
        onDone();
    };

    return (
        <div style={{ display: 'grid', gap: 12, marginTop: 12 }}>
            {/* ١) مَن — المتجر وصاحبه */}
            <div style={{ ...panel, display: 'grid', gap: 9 }}>
                <Line label="اسم المتجر على المنصّة">{row.shop || '—'}</Line>
                <Line label="الاسم الذي كتبه التاجر">{row.claimedName || '—'}</Line>
                {!row.nameMatches && (
                    <AdmPill tone="warn" title="اسم المتجر واسم الوثيقة مختلفان — جائزٌ نظاماً (اسمٌ تجاري)، لكنه يحتاج إقرارك.">
                        ⚠️ الاسم لا يطابق اسم المتجر
                    </AdmPill>
                )}
                <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center', fontSize: '.78rem', color: 'var(--adm-fg-2)', fontWeight: 700 }}>
                    <span>👤 {row.ownerName || '—'}</span>
                    {row.ownerPhone && (
                        <span style={{ display: 'inline-flex', alignItems: 'center', gap: 5 }}>
                            <span dir="ltr" style={{ fontVariantNumeric: 'tabular-nums' }}>📞 {row.ownerPhone}</span>
                            <CopyButton value={row.ownerPhone} label="الجوال" size="xs" />
                        </span>
                    )}
                </div>
            </div>

            {/* ١-ب) v17.56 — موثّقٌ يطلب التحديث: المعتمدُ الآن، وما الذي تغيّر */}
            {now && (
                <div style={{ ...panel, display: 'grid', gap: 9, justifyItems: 'start' }}>
                    <AdmPill tone="info">{updateLabel(row.docKind)}</AdmPill>
                    <div style={{ fontSize: '.78rem', lineHeight: 1.8, color: 'var(--adm-fg-2)', fontWeight: 600 }}>
                        يبقى المتجر موثّقا {held} حتى تقرّر. إن اعتمدت الجديد حلّ محلّه، وإن رفضته لم يتغيّر شيء.
                    </div>
                    <Line label={now.decidedAt ? `المعتمد الآن · ${fmtDate(now.decidedAt)}` : 'المعتمد الآن'}>
                        {kindLabel(now.docKind)} · <span dir="ltr" style={{ fontVariantNumeric: 'tabular-nums' }}>{now.docNumber}</span>{now.legalName ? ` · ${now.legalName}` : ''}{now.docExpiry ? ` · ينتهي ${now.docExpiry}` : ''}
                    </Line>
                    <Line label="ما الذي تغيّر؟">{changes(now, row)}</Line>
                </div>
            )}
            {!decided && row.current === undefined && (
                <div role="status" style={{ ...panel, fontSize: '.78rem', lineHeight: 1.8, color: 'var(--adm-warn-fg)', fontWeight: 700 }}>
                    ⚠️ لم نتأكد هل هذا المتجر موثّق الآن بسجل سابق. حدّث الصفحة قبل الاعتماد.
                </div>
            )}

            {/* ٢) ماذا يدّعي — الوثيقة ورقمها */}
            <div style={{ ...panel, display: 'grid', gap: 9 }}>
                <Line label="نوع الوثيقة">{kindLabel(row.docKind)}</Line>
                <div style={{ display: 'grid', gap: 3 }}>
                    <span style={meta}>الرقم</span>
                    <div style={{ display: 'flex', alignItems: 'center', gap: 7 }}>
                        <span dir="ltr" style={{ ...strong, fontVariantNumeric: 'tabular-nums', letterSpacing: '.03em' }}>
                            {row.docNumber}
                        </span>
                        <CopyButton value={row.docNumber} label="الرقم" size="xs" />
                    </div>
                </div>
                {row.dupNumber && (
                    <AdmPill tone="bad" title="نفس الرقم مسجَّل على طلبٍ آخر مفتوحٍ أو معتمد — تأكّد أيّهما صاحبه قبل الاعتماد.">
                        ⚠️ نفس الرقم في طلبٍ آخر
                    </AdmPill>
                )}
                {row.docExpiry && <Line label="تاريخ الانتهاء كما كتبه التاجر">{row.docExpiry}</Line>}

                {/* v17.18 (أمرُ ناصر) — صورةُ السجل كما أرفقها التاجر، وتُفتح هنا في مكانها (v17.54). */}
                {row.docKind === 'cr' && !row.docPath && (
                    <span style={{ fontSize: '.76rem', lineHeight: 1.8, color: 'var(--adm-warn-fg)', fontWeight: 700 }}>{awaited ? '⏳ لم تصل صورة السجل بعد، وقد تكون في الطريق. تظهر هنا وحدها حين تصل.' : '⚠️ لا صورة للسجل مع هذا الطلب.'}</span>
                )}
                {row.docPath && (
                    <RegisterDoc key={row.docPath} path={row.docPath} waiting={!decided}>
                        {(picture) => row.docKind === 'cr' && <RegisterReading picture={picture} number={row.docNumber} name={row.claimedName} owner={row.ownerName} />}
                    </RegisterDoc>
                )}
                <div style={{ fontSize: '.76rem', lineHeight: 1.8, color: 'var(--adm-fg-2)', fontWeight: 600 }}>
                    {reg.howAr}
                </div>
                {/* 🪤 معلَّقٌ على درجة الإسناد لا على وجود خانة البحث (v15.29):
                    لوثيقة العمل الحر خانةُ بحثٍ عامّة الآن، ومع ذلك يبقى الإسناد
                    بإقرارٍ لأن الخانة تُثبت المتجر لا الشخص. */}
                {reg.assurance === 'declared' && reg.caveatAr && (
                    <div style={{ fontSize: '.76rem', lineHeight: 1.8, color: 'var(--adm-warn-fg)', fontWeight: 700 }}>
                        {reg.caveatAr}
                    </div>
                )}
            </div>

            {/* ٢-ب) ماذا يقول السجلُّ الرسميّ — قبل زرّ «افتحه بنفسك» لا بعده:
                فما جاء من السجل آلياً يسبق ما يجب فتحُه يدوياً. */}
            <RegistryPanel verId={row.id} docKind={row.docKind} />

            {/* ٣) أين يُتحقَّق */}
            {url && (
                <a
                    href={url} target="_blank" rel="noopener noreferrer" className="adm-focusable"
                    style={{
                        display: 'block', textAlign: 'center', padding: '13px 16px', textDecoration: 'none',
                        borderRadius: 'var(--adm-r-sm)', background: 'var(--adm-accent)',
                        color: '#ffffff', fontSize: '.9rem', fontWeight: 900,
                    }}
                >
                    افتح السجل الرسمي ↗
                </a>
            )}

            {/* ٤) القرار — أو خلاصتُه إن كان قد صدر */}
            {decided ? (
                <div style={{ ...panel, display: 'grid', gap: 8 }}>
                    <div style={{ display: 'flex', gap: 7, alignItems: 'center', flexWrap: 'wrap' }}>
                        <VerificationPill status={row.status} />
                        <span style={meta}>{fmtDate(row.decidedAt)}</span>
                    </div>
                    {row.legalName && <Line label="الاسم النظاميّ المعتمد">{row.legalName}</Line>}
                    {row.rejectCode && (
                        <Line label="سبب الرفض">
                            {REJECT_REASONS.find(r => r.code === row.rejectCode)?.merchantAr || row.rejectCode}
                        </Line>
                    )}
                    {row.adminNote && <Line label="ملاحظة الإدارة">{row.adminNote}</Line>}
                    {/* v17.35 (أمرُ ناصر) — التوثيقُ المعتمد يُسحب من بطاقته: سببٌ ثمّ تأكيد. */}
                    {row.status === 'approved' && <RevokeVerification row={row} onDone={onDone} />}
                </div>
            ) : (
                <div style={{ ...panel, display: 'grid', gap: 11 }}>
                    {prior === 'unknown' && (
                        <div role="status" style={{ fontSize: '.78rem', lineHeight: 1.8, color: 'var(--adm-warn-fg)', fontWeight: 700 }}>
                            ⚠️ تعذّر التحقّق ممّا إذا كان توثيقُ هذا المتجر قد سُحب من قبل — أغلق البطاقة وافتحها قبل الاعتماد.
                        </div>
                    )}
                    {prior && prior !== 'unknown' && (
                        <div style={{ display: 'grid', gap: 6, justifyItems: 'start' }}>
                            <AdmPill tone="bad" title="سُحب توثيقُ هذا المتجر من قبل — اقرأ السبب قبل أن تعتمد طلبه الجديد.">
                                ⚠️ سبق سحبُ توثيق هذا المتجر
                            </AdmPill>
                            <Line label={prior.at ? `سبب السحب · ${fmtDate(prior.at)}` : 'سبب السحب'}>{prior.note || '—'}</Line>
                        </div>
                    )}
                    <div style={{ display: 'grid', gap: 5 }}>
                        <label style={meta} htmlFor={`lname-${row.id}`}>الاسم النظاميّ كما في السجل (تكتبه أنت بعد أن تراه)</label>
                        <input
                            id={`lname-${row.id}`} type="text" value={legalName}
                            onChange={(e) => { setLegalName(e.target.value); setErr(''); }}
                            placeholder="انسخه من صفحة السجل حرفاً بحرف"
                            className="adm-focusable" style={field}
                        />
                        {row.claimedName && (
                            <AdmButton size="sm" onClick={() => { setLegalName(row.claimedName || ''); setErr(''); }}>
                                ⧉ انسخ ما كتبه التاجر
                            </AdmButton>
                        )}
                    </div>

                    <div style={{ display: 'grid', gap: 5 }}>
                        <label style={meta} htmlFor={`exp-${row.id}`}>تاريخ انتهاء الوثيقة (اختياريّ — السجل الجديد بلا انتهاء)</label>
                        <input
                            id={`exp-${row.id}`} type="date" value={expiry}
                            onChange={(e) => setExpiry(e.target.value)}
                            className="adm-focusable" style={field}
                        />
                    </div>

                    {differs && (
                        <label style={{ display: 'flex', gap: 8, alignItems: 'flex-start', cursor: 'pointer', fontSize: '.8rem', fontWeight: 700, lineHeight: 1.7, color: 'var(--adm-fg)' }}>
                            <input type="checkbox" checked={ack} onChange={(e) => { setAck(e.target.checked); setErr(''); }} style={{ marginTop: 3 }} />
                            أُقرّ أن اسم المتجر يختلف عن الاسم النظاميّ وهذا مقبول
                        </label>
                    )}

                    {err && (
                        <div role="alert" style={{
                            padding: '9px 11px', borderRadius: 'var(--adm-r-sm)', whiteSpace: 'pre-wrap',
                            background: 'var(--adm-bad-bg)', color: 'var(--adm-bad-fg)', lineHeight: 1.75,
                            fontSize: '.79rem', fontWeight: 700,
                        }}>{err}</div>
                    )}

                    <ActBtn tone="ok" onClick={approve} disabled={!!busy}>
                        {busy === 'approve' ? '⏳ جارٍ الاعتماد…' : now ? `✅ اعتماد ${fresh}` : '✅ اعتماد التوثيق'}
                    </ActBtn>

                    <div style={{ display: 'grid', gap: 7 }}>
                        <label style={meta} htmlFor={`rej-${row.id}`}>أو ارفض — والسبب هو ما يصل التاجر</label>
                        <select
                            id={`rej-${row.id}`} value={code}
                            onChange={(e) => { setCode(e.target.value as RejectCode | ''); setErr(''); }}
                            className="adm-focusable" style={field}
                        >
                            <option value="">— اختر السبب —</option>
                            {REJECT_REASONS.map(r => <option key={r.code} value={r.code}>{r.ar}</option>)}
                        </select>
                        {code && (
                            <div style={{ fontSize: '.76rem', color: 'var(--adm-fg-2)', fontWeight: 700, lineHeight: 1.8 }}>
                                يقرأ التاجر: {REJECT_REASONS.find(r => r.code === code)?.merchantAr}
                            </div>
                        )}
                        <input
                            type="text" value={note} onChange={(e) => setNote(e.target.value)}
                            placeholder="ملاحظة تصل التاجر (اختيارية — إلزامية مع «أخرى»)"
                            className="adm-focusable" style={field}
                        />
                        <ActBtn tone="bad" onClick={reject} disabled={!!busy}>
                            {busy === 'reject' ? '⏳ جارٍ الرفض…' : '❌ رفض الطلب'}
                        </ActBtn>
                    </div>
                </div>
            )}
        </div>
    );
};

export default VerificationReview;
