import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useApp } from '../../context/AppContext';
import { storageService, uploadFailureMessage } from '../../services/storageService';
import BannerImageEditor from '../../components/BannerImageEditor';
import { contestRepository, Contest, ContestQuestion, SocialTask, ContestEntry, ContestStatus, QuestionType, DrawSource, DrawRole, DrawWinner, CustomDraw, winnerNotifyError } from '../../repositories/contestRepository';
import { BANNER } from '../../utils/imageCompression';
import { waLink } from '../../utils/helpers';
import { telHref } from '../../utils/telHref';
import {
    AdmSection, AdmPill, AdmEmpty, AdmSkeleton, AdmButton,
    AdmToolbar, AdmSearch, AdmSelect, admNum,
    admCount, USERS, SHOWN_F, ENTRIES, WINNERS,
} from '../../components/admin/ui';
import { ExportButton } from '../../components/admin/ExportButton';
import { AdmError } from '../../components/admin/ui';
import type { CsvColumn } from '../../utils/csvExport';
import { permLabel } from '../../data/adminPermissions';

/**
 * رقم الفائز + وسيلتا التواصل (v14.77).
 *
 * طلب ناصر: «أستطيع أنا كأدمن التواصل معه — يظهر لي رقمه لو احتجت الاتصال أو
 * الواتس». كان الظاهر رابط اتصالٍ وحده، والاتصال لا يصلح لتسليم جائزة: الرسالة
 * تبقى مكتوبةً ويردّ عليها صاحبها وقت فراغه.
 *
 * 🪤 وزرّ واتساب يظهر **فقط** حين يمكن اشتقاق رقمٍ سليم (`waLink` تُرجع فراغاً
 *    وإلا). رابطٌ معطوب يفتح واتساب على «الرقم غير صالح» فيُستنتج أن الفائز ليس
 *    على واتساب — وهو استنتاجٌ خاطئ يمنع تسليم الجائزة.
 * 🪤 ولونا الزرّ ثابتان لا متغيّرا ثيم: النصّ أبيض على أخضر واتساب، و
 *    `--text-primary` ليلاً أبيض فكان سيختفي.
 */
const WinnerContact: React.FC<{ phone?: string | null; name?: string | null }> = ({ phone, name }) => {
    const p = String(phone || '').trim();
    if (!p) return <span className="font-mono text-[var(--text-secondary)]" dir="ltr">—</span>;
    const wa = waLink(p);
    return (
        <span className="inline-flex items-center gap-1.5 min-w-0">
            <a href={telHref(p)} className="font-mono text-emerald-600 underline" dir="ltr" title="اتصال">{p}</a>
            {wa && (
                <a
                    href={wa}
                    target="_blank"
                    rel="noopener noreferrer"
                    title={`مراسلة ${name || p} على واتساب`}
                    aria-label={`مراسلة ${name || p} على واتساب`}
                    className="shrink-0 px-2 py-0.5 rounded-lg text-[11px] font-extrabold border"
                    style={{ background: '#25D366', color: '#ffffff', borderColor: '#1da851' }}
                >
                    💬 واتساب
                </a>
            )}
        </span>
    );
};

/**
 * AdminContests (v11.44) — create surveys/quizzes with prizes, auto-grade
 * entries, then run a privacy-aware draw. Light/dark safe (var(--*) + solid
 * tints, no light gradients). Gated by the `tab_contests` permission.
 */

const uid = () => Math.random().toString(36).slice(2, 9);

const STATUS_META: Record<ContestStatus, { label: string; bg: string }> = {
    draft:  { label: 'مسودة',  bg: '#64748b' },
    active: { label: 'مُفعّلة', bg: '#10b981' },
    closed: { label: 'مغلقة',  bg: '#f59e0b' },
    drawn:  { label: 'تم السحب', bg: '#8b5cf6' },
};

const inputCls = 'w-full px-3 py-2.5 bg-[var(--body-bg)] border border-[var(--border-color)] rounded-xl text-sm text-[var(--text-primary)] outline-none focus:border-emerald-500';
const labelCls = 'block text-xs font-bold text-[var(--text-secondary)] mb-1.5';

// v12.37 — the current set of correct answers for a choice question, with
// fallback to the legacy single correctAnswer (pre-multi contests).
const correctSetOf = (q: Partial<ContestQuestion>): string[] =>
    ((q.correctAnswers && q.correctAnswers.length ? q.correctAnswers : (q.correctAnswer ? [q.correctAnswer] : []))
        .filter((s) => (s || '').trim() !== ''));

const blankContest = (): Partial<Contest> => ({
    title: '', description: '', prize: '', status: 'draft',
    questions: [], social_tasks: [], pass_mode: 'all_correct',
    reveal_name: true, reveal_phone: 'last4', audience: 'all', banner_image: null, starts_at: null, ends_at: null,
    notify_inapp: true, announced_at: null,
});

const AdminContests: React.FC = () => {
    const { customAlert, customConfirm, hasPermission } = useApp();
    /** الإرسالُ للجميع صلاحيّةٌ وحدها: من لا يملكها يُنشئ المسابقة ويفعّلها، ويرسل إشعارَها من يملكها من زرّ القائمة. */
    const canAnnounce = hasPermission('action_manage_campaigns');
    const [view, setView] = useState<'list' | 'edit' | 'manage'>('list');
    const [contests, setContests] = useState<Contest[]>([]);
    const [failed, setFailed] = useState(false);
    const [loading, setLoading] = useState(true);
    const [counts, setCounts] = useState<Record<string, { total: number; qualified: number } | null>>({});
    const [draft, setDraft] = useState<Partial<Contest>>(blankContest());
    const [saving, setSaving] = useState(false);
    const [manageId, setManageId] = useState<string | null>(null);
    const [uploadingBanner, setUploadingBanner] = useState(false);
    const [bannerEditorSrc, setBannerEditorSrc] = useState<string | null>(null);
    const bannerInputRef = useRef<HTMLInputElement | null>(null);

    const load = useCallback(async () => {
        setLoading(true);
        const list = await contestRepository.list();
        setFailed(!list);
        setLoading(false);
        if (!list) return;
        setContests(list);
        // counts (best-effort)
        const c: typeof counts = {};
        await Promise.all(list.map(async (ct) => { c[ct.id] = await contestRepository.counts(ct.id); }));
        setCounts(c);
    }, []);
    useEffect(() => { load(); }, [load]);

    // ---------- editor helpers ----------
    const setField = (patch: Partial<Contest>) => setDraft((d) => ({ ...d, ...patch }));

    // Optional hero-banner image for the contest (shown in the home carousel).
    // Pick → open the WYSIWYG positioner (same 2:1 frame as the Tools banner
    // editor) so the owner sees exactly which part of the image lands in the
    // banner, then upload the cropped 1200×600 result. (v11.49 / framed v11.50)
    const onPickBanner = (file: File | null) => {
        if (!file) return;
        if (!file.type.startsWith('image/')) { customAlert('⚠️ يرجى اختيار صورة'); return; }
        if (file.size > 12 * 1024 * 1024) { customAlert('⚠️ حجم الصورة أكبر من 12MB'); return; }
        const reader = new FileReader();
        reader.onload = () => setBannerEditorSrc(String(reader.result));
        reader.onerror = () => customAlert('❌ تعذّرت قراءة الصورة. حاول مجدداً.');
        reader.readAsDataURL(file);
    };

    const onBannerCropApply = async (file: File) => {
        setBannerEditorSrc(null);
        setUploadingBanner(true);
        // v13.33 — بنر المسابقة: نفس مقاس بنرات الرئيسية
        const url = await storageService.uploadImage(file, { compress: BANNER, thumb: false });
        setUploadingBanner(false);
        if (url) setField({ banner_image: url });
        else await customAlert(`❌ تعذّر رفع الصورة — ${uploadFailureMessage(true)}`);
    };
    const addQuestion = () => setDraft((d) => ({ ...d, questions: [...(d.questions || []), { id: uid(), type: 'choice', prompt: '', options: ['', ''], correctAnswer: '', points: 1, required: true } as ContestQuestion] }));
    const updateQuestion = (id: string, patch: Partial<ContestQuestion>) =>
        setDraft((d) => ({ ...d, questions: (d.questions || []).map((q) => q.id === id ? { ...q, ...patch } : q) }));
    const removeQuestion = (id: string) => setDraft((d) => ({ ...d, questions: (d.questions || []).filter((q) => q.id !== id) }));

    // Switching the question TYPE resets the fields that don't apply, so the
    // editor never carries stale options/answers between types.
    //   نص (text)   = سؤال مفتوح بلا تصحيح  → no correct answer, no options
    //   فراغ (fill)  = إجابة نصية تُصحّح تلقائياً → correct answer, no options
    //   اختيارات     = اختيار من متعدد        → options + the correct one
    const changeQuestionType = (id: string, type: QuestionType) =>
        updateQuestion(id, type === 'choice'
            ? { type, options: ['', ''], correctAnswer: '', correctAnswers: [] }
            : { type, options: undefined, correctAnswer: '', correctAnswers: [] });

    const addOption = (qid: string) =>
        setDraft((d) => ({ ...d, questions: (d.questions || []).map((q) => q.id === qid ? { ...q, options: [...(q.options || []), ''] } : q) }));
    const updateOption = (qid: string, idx: number, val: string) =>
        setDraft((d) => ({ ...d, questions: (d.questions || []).map((q) => {
            if (q.id !== qid) return q;
            const opts = [...(q.options || [])];
            const prev = opts[idx];
            opts[idx] = val;
            // keep the «correct» markers on the same option while its text is edited
            const correctAnswers = correctSetOf(q).map((c) => (c === prev ? val : c));
            return { ...q, options: opts, correctAnswers, correctAnswer: correctAnswers[0] || '' };
        }) }));
    const removeOption = (qid: string, idx: number) =>
        setDraft((d) => ({ ...d, questions: (d.questions || []).map((q) => {
            if (q.id !== qid) return q;
            const removed = (q.options || [])[idx];
            const opts = (q.options || []).filter((_, i) => i !== idx);
            const correctAnswers = correctSetOf(q).filter((c) => c !== removed);
            return { ...q, options: opts, correctAnswers, correctAnswer: correctAnswers[0] || '' };
        }) }));
    // v12.37 — tapping a circle TOGGLES that option in the correct set, so the
    // owner can mark several right answers (tap again to unmark).
    const toggleCorrectOption = (qid: string, val: string) =>
        setDraft((d) => ({ ...d, questions: (d.questions || []).map((q) => {
            if (q.id !== qid) return q;
            const set = correctSetOf(q);
            const correctAnswers = set.includes(val) ? set.filter((c) => c !== val) : [...set, val];
            return { ...q, correctAnswers, correctAnswer: correctAnswers[0] || '' };
        }) }));
    const addTask = () => setDraft((d) => ({ ...d, social_tasks: [...(d.social_tasks || []), { id: uid(), prompt: '' }] }));
    const updateTask = (id: string, prompt: string) => setDraft((d) => ({ ...d, social_tasks: (d.social_tasks || []).map((t) => t.id === id ? { ...t, prompt } : t) }));
    const removeTask = (id: string) => setDraft((d) => ({ ...d, social_tasks: (d.social_tasks || []).filter((t) => t.id !== id) }));

    const openNew = () => { setDraft(blankContest()); setView('edit'); };
    const openEdit = (c: Contest) => { setDraft({ ...c }); setView('edit'); };

    const save = async () => {
        // Normalize questions: trim, drop blank options, and keep the «correct»
        // marker only if it still matches a real option.
        const cleaned = (draft.questions || []).map((q) => {
            const prompt = (q.prompt || '').trim();
            // Every question is worth 1 point — so a participant's result reads as
            // «صحيح / عدد الأسئلة» with no confusing weight number to manage.
            if (q.type === 'choice') {
                const options = (q.options || []).map((o) => o.trim()).filter(Boolean);
                // v12.37 — keep only markers that still match a real option (deduped).
                const correctAnswers = Array.from(new Set(
                    correctSetOf(q).map((c) => c.trim()).filter((c) => options.includes(c))
                ));
                return { ...q, prompt, options, correctAnswers, correctAnswer: correctAnswers[0] || '', points: 1 };
            }
            // نص (open) carries no correct answer; فراغ keeps its graded answer.
            return { ...q, prompt, options: undefined, correctAnswers: [], correctAnswer: q.type === 'fill' ? (q.correctAnswer || '').trim() : '', points: 1 };
        });
        // Validate before hitting the DB so the admin gets a clear, Arabic reason.
        for (let i = 0; i < cleaned.length; i++) {
            const q = cleaned[i];
            if (!q.prompt) { await customAlert(`السؤال رقم ${i + 1}: اكتب نص السؤال.`); return; }
            if (q.type === 'choice' && (q.options || []).length < 2) { await customAlert(`السؤال رقم ${i + 1}: أضف اختيارين على الأقل.`); return; }
        }
        setSaving(true);
        const res = await contestRepository.save({ ...draft, questions: cleaned });
        setSaving(false);
        if (!res.success) { await customAlert('❌ ' + (res.error || 'تعذّر الحفظ')); return; }
        await customAlert('✅ تم حفظ المسابقة.');
        // v12.35 — a contest saved while already active gets its announcement
        // too (same rule as the «تفعيل» button): toggle on + never sent before.
        if (res.id && draft.status === 'active' && draft.notify_inapp !== false && !draft.announced_at) {
            await maybeAnnounce({ ...(draft as Contest), id: res.id, status: 'active' });
        }
        setView('list');
        load();
    };

    // v12.35 — one announcement per contest (announced_at guards resends);
    // the manual «📣» button can force a resend after a confirm.
    const maybeAnnounce = async (c: Contest, force = false) => {
        if (!canAnnounce || (!force && (!c.notify_inapp || c.announced_at))) return;
        if (force && c.announced_at) {
            const ok = await customConfirm('سبق إرسال إشعار لهذه المسابقة. إرساله مرة أخرى للجميع؟');
            if (!ok) return;
        }
        const r = await contestRepository.announce(c);
        if (r.success) await customAlert(`📣 تم إرسال إشعار المسابقة داخل الموقع (${admCount(Number(r.notified ?? 0), USERS)}).`);
        else await customAlert('⚠️ تعذّر إرسال الإشعار: ' + (r.error || ''));
    };

    const changeStatus = async (c: Contest, status: ContestStatus) => {
        // v13.71 — كان يتجاهل `error` العائد: أي رفض من القاعدة (صلاحية أو
        // اتصال) يمرّ صامتاً، ثم يعيد `load()` رسم الحالة القديمة فيظنّ المدير
        // أن الزرّ «لا يعمل» بلا سبب. الآن يُقال السبب.
        const { error } = await contestRepository.setStatus(c.id, status);
        if (error) { await customAlert('❌ تعذّر تغيير حالة المسابقة: ' + (error.message || '')); return; }
        if (status === 'active') await maybeAnnounce({ ...c, status: 'active' });
        load();
    };

    const removeContest = async (c: Contest) => {
        if (!(await customConfirm(`حذف «${c.title}» وكل مشاركاتها؟`))) return;
        const { error } = await contestRepository.remove(c.id);
        if (error) { await customAlert('❌ تعذّر حذف المسابقة: ' + (error.message || '')); return; }
        load();
    };

    // ================= LIST =================
    if (view === 'list') {
        return (
            <div dir="rtl" className="space-y-3">
                <div className="bg-purple-50 border border-purple-200 rounded-2xl p-4 flex flex-wrap items-center justify-between gap-3">
                    <div className="flex items-center gap-3 min-w-0 flex-1">
                        <div className="text-2xl shrink-0">🎁</div>
                        <div className="min-w-0">
                            <div className="font-extrabold text-purple-900 text-base">المسابقات والاستبيانات</div>
                            <div className="text-xs text-purple-700 mt-0.5 leading-relaxed">أنشئ أسئلة بجوائز، صحّح تلقائياً، ثم اسحب الفائزين بخصوصية.</div>
                        </div>
                    </div>
                    <button onClick={openNew} className="shrink-0 px-4 py-2.5 rounded-xl text-sm font-extrabold text-white bg-purple-600 hover:bg-purple-700 active:scale-95 whitespace-nowrap">➕ مسابقة جديدة</button>
                </div>

                {/* v12.30 — سحب مخصص من نشاط المنصة (بدون أسئلة): مشترون حجزوا /
                    متاجر استقبلت حجوزات / كل المسجلين — بأي فترة وأي عدد فائزين. */}
                <CustomDrawBox />

                {!loading && failed && <AdmError message="تعذّر تحميل المسابقات." onRetry={load} />}
                {loading ? (
                    <div className="space-y-2">{[0, 1, 2].map((i) => <div key={i} className="h-28 bg-[var(--gray-100)] rounded-2xl animate-pulse" />)}</div>
                ) : contests.length === 0 ? !failed && (
                    <div className="text-center text-[var(--text-secondary)] py-16">لا توجد مسابقات بعد. اضغط «مسابقة جديدة».</div>
                ) : contests.map((c) => {
                    const sm = STATUS_META[c.status];
                    const ct = counts[c.id];
                    return (
                        <div key={c.id} className="bg-[var(--card-bg)] border border-[var(--border-color)] rounded-2xl p-4 shadow-sm">
                            <div className="flex items-start justify-between gap-2 mb-2">
                                <div className="min-w-0">
                                    <div className="font-extrabold text-[var(--text-primary)] text-base truncate">{c.title || '(بدون عنوان)'}</div>
                                    {c.prize && <div className="text-xs text-amber-600 font-bold mt-0.5">🏆 {c.prize}</div>}
                                </div>
                                <span className="text-[11px] font-extrabold text-white px-2.5 py-1 rounded-full whitespace-nowrap" style={{ background: sm.bg }}>{sm.label}</span>
                            </div>
                            <div className="flex flex-wrap gap-x-4 gap-y-1 text-[11px] text-[var(--text-secondary)] mb-3">
                                <span>📝 {c.questions.length} سؤال</span>
                                <span>👥 {ct ? ct.total : ct === null ? '—' : '…'} مشارك</span>
                                <span>✅ {ct ? ct.qualified : ct === null ? '—' : '…'} مؤهّل</span>
                            </div>
                            <div className="flex flex-wrap gap-2">
                                <button onClick={() => openEdit(c)} className="px-3 py-1.5 text-xs font-bold rounded-lg bg-[var(--body-bg)] border border-[var(--border-color)] text-[var(--text-primary)]">✏️ تعديل</button>
                                {/* 🪤 v14.89 — كان الشرط `status !== 'active'` وحده، فيبقى «تفعيل» ظاهراً
                                    **بعد السحب**: ضغطةٌ واحدة تُخفي صفحة الفائزين عن الجمهور
                                    وتعيد فتح باب المشاركة، بلا تحذير. لا تفعيل بعد سحب. */}
                                {c.status !== 'active' && c.status !== 'drawn' && (
                                    <button onClick={() => changeStatus(c, 'active')} className="px-3 py-1.5 text-xs font-bold rounded-lg"
                                        style={{ background: 'var(--adm-ok-bg)', color: 'var(--adm-ok-fg)', border: '1px solid transparent' }}>
                                        ▶️ تفعيل
                                    </button>
                                )}
                                {c.status === 'active' && <button onClick={() => changeStatus(c, 'closed')} className="px-3 py-1.5 text-xs font-bold rounded-lg bg-amber-500 text-white">⏸️ إغلاق</button>}
                                {c.status === 'active' && canAnnounce && (
                                    <button
                                        onClick={async () => { await maybeAnnounce(c, true); load(); }}
                                        className={`px-3 py-1.5 text-xs font-bold rounded-lg border ${c.announced_at ? 'bg-[var(--body-bg)] border-[var(--border-color)] text-[var(--text-secondary)]' : 'bg-sky-50 border-sky-200 text-sky-700'}`}
                                        title={c.announced_at ? 'سبق الإرسال — الضغط يعيد الإرسال بعد تأكيد' : 'إرسال إشعار داخل الموقع الآن'}
                                    >
                                        {c.announced_at ? '📣 أُرسل الإشعار ✓' : '📣 إرسال إشعار'}
                                    </button>
                                )}
                                <button onClick={() => { setManageId(c.id); setView('manage'); }} className="px-3 py-1.5 text-xs font-bold rounded-lg bg-purple-600 text-white">👥 المشاركات والسحب</button>
                                <button onClick={() => removeContest(c)} className="px-3 py-1.5 text-xs font-bold rounded-lg bg-red-50 text-red-600 border border-red-200">🗑 حذف</button>
                            </div>
                        </div>
                    );
                })}
            </div>
        );
    }

    // ================= EDITOR =================
    if (view === 'edit') {
        const qs = draft.questions || [];
        const tasks = draft.social_tasks || [];
        return (
            <div dir="rtl" className="space-y-4 max-w-2xl">
                <div className="flex items-center justify-between">
                    <h2 className="font-extrabold text-lg text-[var(--text-primary)]">{draft.id ? 'تعديل المسابقة' : 'مسابقة جديدة'}</h2>
                    <button onClick={() => setView('list')} className="text-sm font-bold text-[var(--text-secondary)]">رجوع →</button>
                </div>

                <div className="bg-[var(--card-bg)] border border-[var(--border-color)] rounded-2xl p-4 space-y-3">
                    <div><label className={labelCls}>عنوان المسابقة *</label><input className={inputCls} value={draft.title || ''} onChange={(e) => setField({ title: e.target.value })} placeholder="مثال: مسابقة رمضان" /></div>
                    <div><label className={labelCls}>وصف مختصر</label><textarea className={inputCls} rows={2} value={draft.description || ''} onChange={(e) => setField({ description: e.target.value })} /></div>
                    <div><label className={labelCls}>الجائزة</label><input className={inputCls} value={draft.prize || ''} onChange={(e) => setField({ prize: e.target.value })} placeholder="مثال: بطاقة هدية 500 ر.س" /></div>
                    <div className="grid grid-cols-2 gap-3">
                        <div>
                            <label className={labelCls}>يبدأ في <span style={{ fontWeight: 600, color: 'var(--adm-fg-3)' }}>(بتوقيتك)</span></label>
                            <input type="datetime-local" className={inputCls}
                                value={isoToLocalInput(draft.starts_at)}
                                onChange={(e) => setField({ starts_at: localInputToIso(e.target.value) })} />
                        </div>
                        <div>
                            <label className={labelCls}>ينتهي في <span style={{ fontWeight: 600, color: 'var(--adm-fg-3)' }}>(بتوقيتك)</span></label>
                            <input type="datetime-local" className={inputCls}
                                value={isoToLocalInput(draft.ends_at)}
                                onChange={(e) => setField({ ends_at: localInputToIso(e.target.value) })} />
                        </div>
                    </div>
                    <div>
                        <label className={labelCls}>لمن هذه المسابقة؟</label>
                        <select className={inputCls} value={draft.audience || 'all'} onChange={(e) => setField({ audience: e.target.value as any })}>
                            <option value="all">الجميع (مشترون + تجار)</option>
                            <option value="buyers">المشترون فقط</option>
                            <option value="sellers">التجار فقط</option>
                        </select>
                    </div>
                    {/* v12.35 — owner control: announce the contest in-app on activation or not */}
                    <label className="flex items-center justify-between text-sm text-[var(--text-primary)] bg-[var(--body-bg)] border border-[var(--border-color)] rounded-xl px-3 py-2.5 cursor-pointer">
                        <span>
                            📣 إرسال إشعار داخل الموقع عند التفعيل
                            <span className="block text-[11px] text-[var(--text-secondary)] mt-0.5">
                                {canAnnounce ? 'يصل الإشعار للجمهور المحدّد أعلاه (مرة واحدة فقط)' : `إرساله يحتاج صلاحية «${permLabel('action_manage_campaigns')}». يرسله من يملكها من زرّ «📣 إرسال إشعار» في قائمة المسابقات`}{draft.announced_at ? ' — ✓ سبق إرساله' : ''}
                            </span>
                        </span>
                        <input type="checkbox" className="w-5 h-5 accent-purple-600 shrink-0" disabled={!canAnnounce} checked={draft.notify_inapp !== false} onChange={(e) => setField({ notify_inapp: e.target.checked })} />
                    </label>
                    <div>
                        <label className={labelCls}>صورة بنر المسابقة (اختياري)</label>
                        <div className="text-[11px] text-[var(--text-secondary)] mb-2 leading-relaxed">
                            إن أضفت صورة احترافية ستظهر في بنر الصفحة الرئيسية بدل التصميم الافتراضي (إن تركتها فارغة يبقى الشكل الحالي). بعد اختيار الصورة يفتح محرّر فيه إطار البنر تماماً — حرّك الصورة وكبّرها لتحدّد الجزء الذي سينزل في البنر.
                        </div>
                        <input ref={bannerInputRef} type="file" accept="image/*" className="hidden" onChange={(e) => { onPickBanner(e.target.files?.[0] || null); e.target.value = ''; }} />
                        {draft.banner_image ? (
                            <div className="space-y-2">
                                <div className="relative rounded-xl overflow-hidden border border-[var(--border-color)]" style={{ aspectRatio: '2 / 1' }}>
                                    <img src={draft.banner_image} alt="بنر المسابقة" className="w-full h-full object-cover" />
                                </div>
                                <div className="flex gap-2">
                                    <button type="button" onClick={() => bannerInputRef.current?.click()} disabled={uploadingBanner} className="flex-1 py-2 rounded-lg text-xs font-bold bg-[var(--body-bg)] border border-[var(--border-color)] text-[var(--text-primary)] disabled:opacity-50">{uploadingBanner ? '...جاري الرفع' : '🔄 استبدال الصورة'}</button>
                                    <button type="button" onClick={() => setField({ banner_image: null })} className="px-3 py-2 rounded-lg text-xs font-bold bg-red-50 text-red-600 border border-red-200">🗑 إزالة</button>
                                </div>
                            </div>
                        ) : (
                            <button type="button" onClick={() => bannerInputRef.current?.click()} disabled={uploadingBanner} className="w-full py-3 rounded-xl text-xs font-bold bg-purple-50 text-purple-700 border border-dashed border-purple-300 disabled:opacity-50">
                                {uploadingBanner ? '...جاري الرفع' : '🖼️ ارفع صورة البنر'}
                            </button>
                        )}
                    </div>
                    <div>
                        <label className={labelCls}>شرط التأهّل للسحب</label>
                        <select className={inputCls} value={draft.pass_mode} onChange={(e) => setField({ pass_mode: e.target.value as any })}>
                            <option value="all_correct">يجب الإجابة على كل الأسئلة المُصحّحة بشكل صحيح</option>
                            <option value="any">إجابة صحيحة واحدة على الأقل تكفي</option>
                            <option value="collect">بدون تصحيح — كل من يشارك يدخل السحب</option>
                        </select>
                    </div>
                </div>

                {/* Questions builder */}
                <div className="bg-[var(--card-bg)] border border-[var(--border-color)] rounded-2xl p-4 space-y-3">
                    <div className="flex items-center justify-between">
                        <div className="font-bold text-[var(--text-primary)] text-sm">📝 الأسئلة</div>
                        <button onClick={addQuestion} className="px-3 py-1.5 text-xs font-bold rounded-lg bg-emerald-50 text-emerald-700 border border-emerald-200">➕ سؤال</button>
                    </div>
                    <div className="text-[11px] text-[var(--text-secondary)] leading-relaxed bg-[var(--body-bg)] rounded-xl p-2.5 border border-[var(--border-color)]">
                        <b className="text-[var(--text-primary)]">أنواع الأسئلة:</b>{' '}
                        <b className="text-purple-600">اختيارات</b> = اختيار من متعدد تُحدِّد صحيحه ·{' '}
                        <b className="text-purple-600">فراغ</b> = إجابة نصية تُصحَّح تلقائياً ·{' '}
                        <b className="text-purple-600">نص</b> = سؤال مفتوح بلا تصحيح.
                    </div>
                    {qs.length === 0 && <div className="text-xs text-[var(--text-secondary)]">لا أسئلة بعد. اضغط «➕ سؤال».</div>}
                    {qs.map((q, i) => (
                        <div key={q.id} className="bg-[var(--body-bg)] border border-[var(--border-color)] rounded-xl p-3 space-y-2">
                            <div className="flex items-center gap-2">
                                <span className="text-xs font-extrabold text-[var(--text-secondary)]">سؤال {i + 1}</span>
                                <select className="px-2 py-1.5 bg-[var(--card-bg)] border border-[var(--border-color)] rounded-lg text-xs text-[var(--text-primary)] outline-none" value={q.type} onChange={(e) => changeQuestionType(q.id, e.target.value as QuestionType)}>
                                    <option value="choice">اختيارات</option>
                                    <option value="fill">فراغ</option>
                                    <option value="text">نص</option>
                                </select>
                                <label className="flex items-center gap-1 text-[11px] text-[var(--text-secondary)] mr-auto"><input type="checkbox" checked={q.required !== false} onChange={(e) => updateQuestion(q.id, { required: e.target.checked })} /> إلزامي</label>
                                <button onClick={() => removeQuestion(q.id)} className="w-7 h-7 rounded-lg bg-red-50 text-red-600 text-sm">🗑</button>
                            </div>
                            <input className={inputCls} placeholder="نص السؤال" value={q.prompt} onChange={(e) => updateQuestion(q.id, { prompt: e.target.value })} />

                            {q.type === 'choice' && (
                                <div className="space-y-1.5">
                                    {/* v12.37 — عدة إجابات صحيحة: الدائرة تبديل (ضغطة تحدّد، ضغطة تلغي) */}
                                    <div className="text-[11px] text-[var(--text-secondary)]">اضغط الدائرة بجانب كل إجابة صحيحة ✅ — يمكنك تحديد <b>أكثر من واحدة</b>، والضغط مرة أخرى يلغيها.</div>
                                    {(q.options || []).map((opt, oi) => {
                                        const isCorrect = opt.trim() !== '' && correctSetOf(q).includes(opt);
                                        return (
                                            <div key={oi} className="flex items-center gap-2">
                                                <button type="button" onClick={() => opt.trim() && toggleCorrectOption(q.id, opt)} title={isCorrect ? 'إلغاء التحديد' : 'حدّد كإجابة صحيحة'}
                                                    className={`w-7 h-7 shrink-0 rounded-full border-2 flex items-center justify-center text-xs font-extrabold transition-colors ${isCorrect ? 'bg-emerald-500 border-emerald-500 text-white' : 'border-[var(--border-color)] text-transparent hover:border-emerald-400'}`}>✓</button>
                                                <input className={inputCls} placeholder={`الاختيار ${oi + 1}`} value={opt} onChange={(e) => updateOption(q.id, oi, e.target.value)} />
                                                <button type="button" onClick={() => removeOption(q.id, oi)} disabled={(q.options || []).length <= 2} title="حذف الاختيار" className="w-9 h-9 shrink-0 rounded-lg bg-red-50 text-red-600 text-sm disabled:opacity-30 disabled:cursor-not-allowed">🗑</button>
                                            </div>
                                        );
                                    })}
                                    <button type="button" onClick={() => addOption(q.id)} className="w-full py-2 rounded-lg text-xs font-bold bg-purple-50 text-purple-700 border border-dashed border-purple-300">➕ أضف اختيار</button>
                                    {correctSetOf(q).length === 0
                                        ? <div className="text-[11px] text-amber-600">لم تحدّد أي إجابة صحيحة (بلا تحديد = هذا السؤال بلا تصحيح).</div>
                                        : correctSetOf(q).length > 1 && <div className="text-[11px] text-emerald-600">✓ {correctSetOf(q).length} إجابات صحيحة — يكفي المشارك اختيار أي واحدة منها.</div>}
                                </div>
                            )}

                            {q.type === 'fill' && (
                                <input className={inputCls} placeholder="الإجابة الصحيحة (تُصحَّح تلقائياً بمطابقة النص)" value={q.correctAnswer || ''} onChange={(e) => updateQuestion(q.id, { correctAnswer: e.target.value })} />
                            )}

                            {q.type === 'text' && (
                                <div className="text-[11px] text-[var(--text-secondary)] bg-[var(--card-bg)] border border-dashed border-[var(--border-color)] rounded-lg px-3 py-2">📝 سؤال مفتوح — تُجمع إجابة المشارك بدون تصحيح.</div>
                            )}
                        </div>
                    ))}
                </div>

                {/* Social tasks */}
                <div className="bg-[var(--card-bg)] border border-[var(--border-color)] rounded-2xl p-4 space-y-3">
                    <div className="flex items-center justify-between">
                        <div className="font-bold text-[var(--text-primary)] text-sm">📣 مهام التفاعل (يكتبها المشارك)</div>
                        <button onClick={addTask} className="px-3 py-1.5 text-xs font-bold rounded-lg bg-sky-50 text-sky-700 border border-sky-200">➕ مهمة</button>
                    </div>
                    {tasks.length === 0 && <div className="text-xs text-[var(--text-secondary)]">مثال: «في أي منصة تابعتنا؟» أو «أين عملت منشن؟» — يكتب المشارك إجابته نصاً.</div>}
                    {tasks.map((t) => (
                        <div key={t.id} className="flex items-center gap-2">
                            <input className={inputCls} placeholder="نص المهمة" value={t.prompt} onChange={(e) => updateTask(t.id, e.target.value)} />
                            <button onClick={() => removeTask(t.id)} className="w-9 h-9 shrink-0 rounded-lg bg-red-50 text-red-600 text-sm">🗑</button>
                        </div>
                    ))}
                </div>

                {/* Privacy for the draw */}
                <div className="bg-[var(--card-bg)] border border-[var(--border-color)] rounded-2xl p-4 space-y-3">
                    <div className="font-bold text-[var(--text-primary)] text-sm">🔒 خصوصية السحب (ما يظهر للعالم)</div>
                    <label className="flex items-center justify-between text-sm text-[var(--text-primary)]">
                        إظهار اسم الفائز
                        <input type="checkbox" className="w-5 h-5 accent-purple-600" checked={draft.reveal_name !== false} onChange={(e) => setField({ reveal_name: e.target.checked })} />
                    </label>
                    <div>
                        <label className={labelCls}>إظهار رقم الجوال</label>
                        <select className={inputCls} value={draft.reveal_phone} onChange={(e) => setField({ reveal_phone: e.target.value as any })}>
                            <option value="last4">آخر 4 أرقام فقط (مثال: *** 4567)</option>
                            <option value="hidden">مخفي تماماً</option>
                            <option value="full">كامل (غير مُنصح به)</option>
                        </select>
                    </div>
                </div>

                <div className="flex gap-2">
                    <button onClick={() => setView('list')} className="flex-1 py-3 rounded-xl text-sm font-bold border border-[var(--border-color)] text-[var(--text-secondary)]">إلغاء</button>
                    <button onClick={save} disabled={saving} className="flex-[2] py-3 rounded-xl text-sm font-extrabold text-white bg-purple-600 disabled:opacity-50">{saving ? 'جاري الحفظ...' : '💾 حفظ المسابقة'}</button>
                </div>

                {/* WYSIWYG banner positioner (2:1 frame) — renders to <body>. */}
                {bannerEditorSrc && (
                    <BannerImageEditor
                        src={bannerEditorSrc}
                        isRTL
                        onApply={onBannerCropApply}
                        onCancel={() => setBannerEditorSrc(null)}
                    />
                )}
            </div>
        );
    }

    // ================= MANAGE (entries + draw) =================
    return <ManageContest contestId={manageId!} onBack={() => { setView('list'); load(); }} />;
};


// ═══════════════════════════════════════════════════════════════════════════
// إجابات المشاركة — سؤالاً سؤالاً (v14.89)
// 🪤 كانت تُنزَّل مع كل مشاركة ولا تُعرض في أي مكان.
// ═══════════════════════════════════════════════════════════════════════════

/** إجابةٌ صحيحة؟ — `undefined` تعني «لا تصحيح لهذا السؤال». */
function isAnswerRight(q: ContestQuestion, given: string | undefined): boolean | undefined {
    const right = (q.correctAnswers && q.correctAnswers.length)
        ? q.correctAnswers
        : (q.correctAnswer ? [q.correctAnswer] : []);
    if (!right.length) return undefined;
    if (given === undefined || given === '') return false;
    return right.some((r) => String(r).trim() === String(given).trim());
}

const EntryAnswers: React.FC<{ entry: ContestEntry; contest: Contest | null }> = ({ entry, contest }) => {
    const questions = contest?.questions ?? [];
    const social = contest?.social_tasks ?? [];
    if (!questions.length && !social.length) {
        return (
            <div style={{ fontSize: '.78rem', color: 'var(--adm-fg-3)', padding: '8px 0' }}>
                هذه المسابقة بلا أسئلة — المشاركة اسمٌ وجوالٌ فقط.
            </div>
        );
    }
    return (
        <div style={{ display: 'grid', gap: 8, marginTop: 10 }}>
            {questions.map((q, i) => {
                const given = entry.answers?.[q.id];
                const right = isAnswerRight(q, given);
                return (
                    <div key={q.id} style={{ display: 'grid', gap: 3 }}>
                        <div style={{ fontSize: '.74rem', fontWeight: 800, color: 'var(--adm-fg-2)' }}>
                            {i + 1}. {q.prompt}
                        </div>
                        <div style={{ display: 'flex', alignItems: 'center', gap: 7, flexWrap: 'wrap' }}>
                            <span
                                style={{
                                    fontSize: '.82rem', fontWeight: 700, color: 'var(--adm-fg)',
                                    background: 'var(--adm-surface-2)', border: '1px solid var(--adm-border)',
                                    borderRadius: 'var(--adm-r-sm)', padding: '4px 10px',
                                }}
                            >
                                {given && String(given).trim() ? given : '— لم يُجب'}
                            </span>
                            {right === true && <AdmPill tone="ok">صحيحة</AdmPill>}
                            {right === false && <AdmPill tone="bad">خاطئة</AdmPill>}
                            {right === undefined && <AdmPill tone="neutral">إجابة حرّة</AdmPill>}
                        </div>
                    </div>
                );
            })}
            {social.map((t) => (
                <div key={t.id} style={{ display: 'grid', gap: 3 }}>
                    <div style={{ fontSize: '.74rem', fontWeight: 800, color: 'var(--adm-fg-2)' }}>🔗 {t.prompt}</div>
                    <span
                        style={{
                            fontSize: '.82rem', fontWeight: 700, color: 'var(--adm-fg)',
                            background: 'var(--adm-surface-2)', border: '1px solid var(--adm-border)',
                            borderRadius: 'var(--adm-r-sm)', padding: '4px 10px', width: 'fit-content',
                        }}
                    >
                        {entry.social_answers?.[t.id] || '— لم يُجب'}
                    </span>
                </div>
            ))}
        </div>
    );
};

/** أعمدة CSV: ثابتةٌ خمسة ثمّ سؤالٌ لكل عمود — فالملفّ يُقرأ في أي جدول. */
function entryCsvColumns(contest: Contest | null): CsvColumn<any>[] {
    const base: CsvColumn<any>[] = [
        { header: 'الاسم', accessor: (r: any) => r['الاسم'] },
        { header: 'الجوال', accessor: (r: any) => r['الجوال'] },
        { header: 'التاريخ', accessor: (r: any) => r['التاريخ'] },
        { header: 'الدرجة', accessor: (r: any) => r['الدرجة'] },
        { header: 'الحالة', accessor: (r: any) => r['الحالة'] },
    ];
    (contest?.questions ?? []).forEach((q, i) => {
        const key = `س${i + 1}: ${q.prompt}`;
        base.push({ header: key, accessor: (r: any) => r[key] ?? '' });
    });
    (contest?.social_tasks ?? []).forEach((t, i) => {
        const key = `مهمّة${i + 1}: ${t.prompt}`;
        base.push({ header: key, accessor: (r: any) => r[key] ?? '' });
    });
    return base;
}

function answersAsColumns(e: ContestEntry, contest: Contest | null): Record<string, string> {
    const out: Record<string, string> = {};
    (contest?.questions ?? []).forEach((q, i) => {
        out[`س${i + 1}: ${q.prompt}`] = e.answers?.[q.id] ?? '';
    });
    (contest?.social_tasks ?? []).forEach((t, i) => {
        out[`مهمّة${i + 1}: ${t.prompt}`] = e.social_answers?.[t.id] ?? '';
    });
    return out;
}


/**
 * 🪤 v14.89 — فرقُ ثلاثِ ساعاتٍ صامت في كل مسابقةٍ مجدولة.
 *    `<input type="datetime-local">` يتكلّم **بتوقيت الجهاز**، والقيمة تُحفظ
 *    UTC. وكان العرض `iso.slice(0,16)` — أي يُظهر ساعة UTC حرفياً: تكتب
 *    ٩ مساءً بتوقيت الرياض فيُحفظ `18:00Z`، وعند فتح المسابقة للتعديل ترى
 *    ٦ مساءً. الدالّتان أدناه تترجمان في الاتّجاهين بتوقيت الجهاز.
 * 🪤 ولا `toISOString()` لبناء تاريخٍ محلّي — يرجع يوماً للوراء شرق غرينتش.
 */
const isoToLocalInput = (iso: string | null | undefined): string => {
    if (!iso) return '';
    const d = new Date(iso);
    if (Number.isNaN(d.getTime())) return '';
    const p = (n: number) => String(n).padStart(2, '0');
    return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}T${p(d.getHours())}:${p(d.getMinutes())}`;
};
const localInputToIso = (v: string): string | null => (v ? new Date(v).toISOString() : null);

// ---------- entries + draw sub-view ----------
const ManageContest: React.FC<{ contestId: string; onBack: () => void }> = ({ contestId, onBack }) => {
    const { customAlert, customConfirm, customPrompt } = useApp();
    const [contest, setContest] = useState<Contest | null>(null);
    const [entries, setEntries] = useState<ContestEntry[]>([]);
    /** العدد الحقيقي في القاعدة — قد يفوق المعروض، ويُقال صراحةً. */
    const [entriesTotal, setEntriesTotal] = useState(0);
    /** بحثٌ وترشيحٌ داخل المشاركات — لم يكن للجدول أيٌّ منهما. */
    const [entryQuery, setEntryQuery] = useState('');
    const [entryFilter, setEntryFilter] = useState<'all' | 'qualified' | 'unqualified' | 'winner'>('all');
    /** المشاركة المفتوحة لقراءة إجاباتها. */
    const [openEntry, setOpenEntry] = useState<string | null>(null);
    /** v14.65 — أي فائزٍ يُحفظ الآن تسليمُ جائزته (فلا يُضغط الزرّ مرّتين). */
    const [deliveringId, setDeliveringId] = useState<string | null>(null);
    const [notifyingId, setNotifyingId] = useState<string | null>(null);
    /** عدد من وصلهم إشعار السحب — يُقرأ مرّة عند إغلاق البكرة ثم يُمسح. */
    const notifiedRef = useRef<number | null>(null);
    const [loading, setLoading] = useState(true);
    const [failed, setFailed] = useState(false);
    const [drawCount, setDrawCount] = useState(1);
    const [showDraw, setShowDraw] = useState(false);
    const [resetting, setResetting] = useState(false);
    // Winner phones are hidden by default (so a glanced/screenshotted screen
    // never leaks them); revealed per-row on demand to call them. (v11.50)
    const [revealedPhones, setRevealedPhones] = useState<Set<string>>(new Set());
    const togglePhone = (id: string) => setRevealedPhones((s) => {
        const n = new Set(s);
        n.has(id) ? n.delete(id) : n.add(id);
        return n;
    });

    const load = useCallback(async () => {
        setLoading(true);
        const [c, e] = await Promise.all([contestRepository.get(contestId), contestRepository.entries(contestId)]);
        if (c) setContest(c);
        setFailed(!c || !e);
        if (e) { setEntries(e.rows); setEntriesTotal(e.total); }
        setLoading(false);
    }, [contestId]);
    useEffect(() => { load(); }, [load]);

    /** ما يراه القارئ فعلاً بعد البحث والترشيح — والتصدير يتبعه لا القائمة الخام. */
    const visibleEntries = useMemo(() => {
        const q = entryQuery.trim();
        return entries.filter((e) => {
            if (entryFilter === 'qualified' && !e.qualified) return false;
            if (entryFilter === 'unqualified' && e.qualified) return false;
            if (entryFilter === 'winner' && !e.is_winner) return false;
            if (!q) return true;
            return (e.name || '').includes(q) || (e.phone || '').includes(q);
        });
    }, [entries, entryQuery, entryFilter]);

    const qualified = entries.filter((e) => e.qualified);
    const winners = entries.filter((e) => e.is_winner);
    // Only not-yet-winners can be drawn — winners never repeat. (v11.49)
    const eligible = qualified.filter((e) => !e.is_winner);
    const remaining = eligible.length;

    const lost = contest ? 'تعذّر تحميل المشاركات.' : 'تعذّر تحميل المسابقة.';
    const openDraw = async () => {
        if (failed) { await customAlert(`${lost} أعد تحميلها قبل السحب.`); return; }
        if (qualified.length === 0) { await customAlert('لا يوجد مشاركون مؤهّلون للسحب بعد.'); return; }
        if (remaining === 0) { await customAlert('سُحب كل المؤهّلين — لا يوجد متبقّون. لإعادة السحب اضغط «إلغاء الفائزين».'); return; }
        const safe = Math.min(Math.max(1, drawCount), remaining);
        if (safe !== drawCount) setDrawCount(safe);
        setShowDraw(true);
    };

    /** v14.65 — تعليم الجائزة مُسلَّمة/غير مُسلَّمة مع ملاحظةٍ اختيارية. */
    const markDelivered = async (w: ContestEntry) => {
        const turningOn = !w.prize_delivered;
        let note: string | null = w.prize_note || null;
        if (turningOn) {
            const typed = await customPrompt('كيف سُلّمت الجائزة؟ (اختياري — مثال: سُلّمت باليد في الفرع، أو حُوّلت بنكياً)');
            if (typed === null) return;              // ألغى
            note = typed.trim() || null;
        }
        setDeliveringId(w.id);
        const ok = await contestRepository.setPrizeDelivered(w.id, turningOn, note ?? undefined);
        setDeliveringId(null);
        if (!ok) { await customAlert('❌ تعذّر حفظ حالة التسليم — أعد المحاولة.'); return; }
        await load();
    };

    /**
     * v16.55 (أمرُ ناصر) — إشعارُ الفائز **بيدك لا تلقائياً**: «قد يكون أحد
     * الشروط أن يضع حسابه في التواصل وأتأكّد أنه متابعني؛ فلو انرسل
     * أوتوماتيك قد لا يتحقّق الشرط».
     * 🪤 وتأكيدٌ قبل الإرسال: الإشعارُ يصل صندوقَ الفائز ولا يُسحب بعدها.
     */
    const notifyWinner = async (w: ContestEntry) => {
        if (w.notified_at) return;
        const ok = await customConfirm(
            `إرسال إشعار الفوز إلى «${w.name}»؟\n\n` +
            `يصل صندوقَ إشعاراته في تاكي فوراً، ولا يمكن سحبه بعدها.\n` +
            `تأكّد أوّلاً من شروط مسابقتك (المتابعة · حساب التواصل … ).`);
        if (!ok) return;
        setNotifyingId(w.id);
        const r = await contestRepository.notifyWinner(w.id);
        setNotifyingId(null);
        if (!r.ok) { await customAlert('❌ ' + winnerNotifyError(r.error)); return; }
        if (r.already) { await customAlert('ℹ️ سبق أن أُشعر هذا الفائز — لم يُرسل شيءٌ ثانية.'); }
        else { await customAlert('✅ وصله إشعار الفوز.'); }
        await load();
    };

    const resetWinners = async () => {
        if (!(await customConfirm('إلغاء كل الفائزين الحاليين والبدء من جديد؟', { yes: 'نعم، ابدأ من جديد', no: 'لا، أبقِهم' }))) return;
        setResetting(true);
        await contestRepository.resetWinners(contestId);
        setResetting(false);
        await load();
    };

    const maskPhone = (p: string) => {
        if (!contest) return p;
        if (contest.reveal_phone === 'hidden') return '••••••';
        if (contest.reveal_phone === 'full') return p;
        return '*** ' + (p.replace(/\D/g, '').slice(-4));
    };

    return (
        <div dir="rtl" className="space-y-3 max-w-3xl">
            <div className="flex items-center justify-between">
                <h2 className="font-extrabold text-lg text-[var(--text-primary)] truncate">{contest?.title || 'المشاركات'}</h2>
                <button onClick={onBack} className="text-sm font-bold text-[var(--text-secondary)]">رجوع →</button>
            </div>

            {/* Draw box */}
            <div className="bg-purple-50 border border-purple-200 rounded-2xl p-4">
                <div className="flex flex-wrap items-center gap-2 mb-2">
                    <div className="font-extrabold text-purple-900 text-sm">🎲 سحب الفائزين</div>
                    <span className="text-[11px] text-purple-700">({qualified.length} مؤهّل من {entries.length} مشارك · {winners.length} فاز · {remaining} متبقّ)</span>
                </div>
                <div className="flex items-center gap-2 flex-wrap">
                    <span className="text-xs text-purple-800 font-bold">كم فائزاً تسحب الآن؟</span>
                    <input type="number" min={1} max={Math.max(1, remaining)} value={drawCount} onChange={(e) => setDrawCount(Math.max(1, Math.min(remaining || 1, Number(e.target.value) || 1)))} className="w-20 px-2 py-2 bg-[var(--card-bg)] border border-purple-200 rounded-lg text-center font-bold text-[var(--text-primary)] outline-none disabled:opacity-50" disabled={remaining === 0} />
                    <button onClick={openDraw} disabled={remaining === 0} className="px-4 py-2 rounded-lg text-sm font-extrabold text-white bg-purple-600 active:scale-95 mr-auto disabled:opacity-50">🎲 اسحب الآن</button>
                </div>
                {remaining === 0 && winners.length > 0 && (
                    <div className="text-[11px] text-purple-700 mt-2">سُحب كل المؤهّلين. لإعادة السحب من البداية اضغط «إلغاء الفائزين» بالأسفل.</div>
                )}
                <div className="text-[11px] text-purple-700 mt-2 leading-relaxed">🔒 الفائز السابق لا يتكرّر — كل سحبة تختار من المتبقّين فقط.</div>
                {winners.length > 0 && (
                    <div className="mt-3 pt-3 border-t border-purple-200">
                        <div className="flex items-center justify-between gap-2 mb-1.5">
                            <div className="text-xs font-bold text-purple-900">🏆 الفائزون ({winners.length}) — 🔔 الإشعارُ بيدك: تحقّق من شروطك ثم اضغط «أرسل إشعاراً». 🔒 الأرقام مخفية، اضغط «اكشف الرقم» للاتصال (يظهر للعالم: {contest?.reveal_name === false ? 'بلا اسم' : 'بالاسم'} / {contest?.reveal_phone === 'full' ? 'الجوال كامل' : contest?.reveal_phone === 'hidden' ? 'بلا جوال' : 'آخر ٤ أرقام'})</div>
                            <button onClick={resetWinners} disabled={resetting} className="shrink-0 px-2.5 py-1 rounded-lg text-[11px] font-bold bg-red-50 text-red-600 border border-red-200 disabled:opacity-50">{resetting ? '...' : '♻️ إلغاء الفائزين'}</button>
                        </div>
                        <div className="space-y-1.5">
                            {winners.map((w) => {
                                const shown = revealedPhones.has(w.id);
                                return (
                                    /* v14.78 — 🪤 صفٌّ واحد بخمسة عناصر و`shrink-0` على الاسم
                                       كان يفيض على شاشة الجوال فيتداخل الرقمُ مع الاسم (بلاغ ناصر
                                       بصورة). الآن `flex-wrap`: ما لا يتّسع ينزل سطراً، والاسم
                                       `min-w-0` فيلتفّ بدل أن يدهس جاره. */
                                    <div key={w.id} className="flex items-center flex-wrap gap-x-2 gap-y-1.5 text-sm font-bold text-[var(--text-primary)] bg-[var(--card-bg)] border border-[var(--border-color)] rounded-xl px-2.5 py-2">
                                        <span className="min-w-0 break-words">🎉 {w.name}</span>
                                        {shown ? (
                                            <WinnerContact phone={w.phone} name={w.name} />
                                        ) : (
                                            <span className="font-mono text-[var(--text-secondary)] tracking-widest" dir="ltr">••••••••</span>
                                        )}
                                        <div className="flex items-center gap-1.5 ms-auto shrink-0">
                                        <button onClick={() => togglePhone(w.id)} className="shrink-0 px-2.5 py-1 rounded-lg text-[11px] font-extrabold bg-emerald-50 text-emerald-700 border border-emerald-200">
                                            {shown ? '🙈 إخفاء' : '🔓 اكشف الرقم'}
                                        </button>
                                        {/* 🔔 v16.55 (أمرُ ناصر) — إشعارُ الفوز **بيدك**:
                                            لم يعد يُرسَل تلقائياً مع السحب، لأن بعض شروط
                                            المسابقة لا تُفحص آلياً (المتابعة · حساب
                                            التواصل) فتتحقّق منها أوّلاً ثم تضغط. */}
                                        <button
                                            onClick={() => notifyWinner(w)}
                                            disabled={notifyingId === w.id || !!w.notified_at}
                                            title={w.notified_at
                                                ? `أُشعر ${new Date(w.notified_at).toLocaleDateString('ar-SA-u-ca-gregory')}`
                                                : 'أرسل إشعار الفوز إلى صندوق إشعاراته'}
                                            className={`shrink-0 px-2.5 py-1 rounded-lg text-[11px] font-extrabold border disabled:opacity-60 ${
                                                w.notified_at
                                                    ? 'bg-sky-600 text-white border-sky-700'
                                                    : 'bg-amber-50 text-amber-800 border-amber-300'}`}
                                        >
                                            {notifyingId === w.id ? '...' : (w.notified_at ? '✅ أُشعر' : '🔔 أرسل إشعاراً')}
                                        </button>
                                        {/* v14.65 — توثيق تسليم الجائزة: كانت المسابقة بجوائز
                                            بلا أي أثرٍ يقول «سُلِّمت» ولا متى. */}
                                        <button
                                            onClick={() => markDelivered(w)}
                                            disabled={deliveringId === w.id}
                                            title={w.prize_delivered && w.prize_delivered_at
                                                ? `سُلّمت ${new Date(w.prize_delivered_at).toLocaleDateString('ar-SA-u-ca-gregory')}${w.prize_note ? ' — ' + w.prize_note : ''}`
                                                : 'علّم الجائزة مُسلَّمة'}
                                            className={`shrink-0 px-2.5 py-1 rounded-lg text-[11px] font-extrabold border disabled:opacity-50 ${
                                                w.prize_delivered
                                                    ? 'bg-emerald-600 text-white border-emerald-700'
                                                    : 'bg-[var(--card-bg)] text-[var(--text-secondary)] border-[var(--border-color)]'}`}
                                        >
                                            {deliveringId === w.id ? '...' : (w.prize_delivered ? '✅ سُلِّمت' : '📦 لم تُسلَّم')}
                                        </button>
                                        {/* 🪤 v14.89 — توثيقُ التسليم كان مخبّأً في خاصّية `title`
                                            (تلميح الفأرة) — وناصر يعمل من الجوّال حيث لا تمرير
                                            فأرة إطلاقاً. أي أن ما يُكتب لا يُقرأ أبداً. */}
                                        {/* 🪤 والتاريخُ يُكتب تحت البطاقة لا في `title` وحده:
                                            ناصر يعمل من الجوّال حيث لا تمرير فأرةٍ إطلاقاً
                                            (درس v14.89 — ما يُكتب هناك لا يُقرأ أبداً). */}
                                        {w.notified_at && (
                                            <div style={{ width: '100%', marginTop: 5, fontSize: '.68rem', color: 'var(--adm-fg-3)', fontWeight: 700 }}>
                                                🔔 أُشعر {new Date(w.notified_at).toLocaleDateString('ar-SA-u-ca-gregory-nu-latn')}
                                            </div>
                                        )}
                                        {w.prize_delivered && (w.prize_delivered_at || w.prize_note) && (
                                            <div style={{ width: '100%', marginTop: 5, fontSize: '.68rem', color: 'var(--adm-ok-fg)', fontWeight: 700 }}>
                                                {w.prize_delivered_at && `سُلّمت ${new Date(w.prize_delivered_at).toLocaleDateString('ar-SA-u-ca-gregory-nu-latn')}`}
                                                {w.prize_note ? ` — ${w.prize_note}` : ''}
                                            </div>
                                        )}
                                        </div>
                                    </div>
                                );
                            })}
                        </div>
                    </div>
                )}
            </div>

            {/* ═══ المشاركات ═══
                🪤 v14.89 — أخطر عيبٍ في هذه الشاشة كان صامتاً: الحقلان
                `answers` و`social_answers` يُنزَّلان مع كل مشاركة **ولا
                يُعرضان في أي مكان**. أي أن الشاشة اسمها «المسابقات
                والاستبيانات» ولا سبيل فيها لقراءة إجابةِ استبيانٍ واحدة —
                بياناتٌ تُجمع من الناس ولا يراها أحد.
                وكان الجدول بلا بحثٍ ولا ترشيحٍ ولا تاريخٍ ولا تصدير،
                ومسقوفاً **بصمت** بألف مشاركة. */}
            <AdmSection
                title="المشاركات"
                icon="👥"
                desc={contest?.pass_mode === 'collect'
                    ? 'هذه المسابقة بلا تصحيح — كل من شارك يدخل السحب، فلا عمود درجة.'
                    : 'الدرجة تُحتسب آلياً من الإجابات الصحيحة التي حدّدتَها في الأسئلة.'}
                badge={failed ? undefined : {
                    text: entriesTotal > entries.length
                        ? `${admCount(entries.length, SHOWN_F)} من ${admNum(entriesTotal)}`
                        : admCount(entriesTotal, ENTRIES),
                    tone: entriesTotal > entries.length ? 'warn' : 'neutral',
                }}
                action={entries.length > 0 ? (
                    <ExportButton
                        rows={visibleEntries.map((e) => ({
                            الاسم: e.name,
                            الجوال: e.phone,
                            التاريخ: new Date(e.created_at).toLocaleString('ar-SA-u-ca-gregory-nu-latn'),
                            الدرجة: contest?.pass_mode === 'collect' ? '—' : `${e.score}/${e.max_score}`,
                            الحالة: e.is_winner ? 'فائز' : e.qualified ? 'مؤهّل' : 'غير مؤهّل',
                            ...answersAsColumns(e, contest),
                        }))}
                        columns={entryCsvColumns(contest)}
                        filenameStem={`taki-contest-${contestId}`}
                        label="📥 تصدير المشاركات وإجاباتها"
                        accent="emerald"
                        tooltip="ملفّ CSV فيه كل مشاركةٍ معروضة وإجاباتها سؤالاً سؤالاً"
                    />
                ) : undefined}
            >
                <AdmToolbar>
                    <AdmSearch
                        value={entryQuery}
                        onChange={setEntryQuery}
                        placeholder="ابحث باسم المشارك أو جواله…"
                        label="بحث في المشاركات"
                    />
                    <AdmSelect
                        label="الحالة"
                        value={entryFilter}
                        onChange={(v) => setEntryFilter(v as typeof entryFilter)}
                        options={[
                            { value: 'all', label: 'الكل' },
                            { value: 'qualified', label: 'المؤهّلون' },
                            { value: 'unqualified', label: 'غير المؤهّلين' },
                            { value: 'winner', label: 'الفائزون' },
                        ]}
                    />
                </AdmToolbar>

                {entriesTotal > entries.length && (
                    <div
                        style={{
                            marginBottom: 12, padding: '9px 12px', borderRadius: 'var(--adm-r-sm)',
                            background: 'var(--adm-warn-bg)', color: 'var(--adm-warn-fg)',
                            fontSize: '.78rem', fontWeight: 700, lineHeight: 1.8,
                        }}
                    >
                        تُعرض أحدث {admNum(entries.length)} مشاركة من أصل {admNum(entriesTotal)}.
                        والسحب لا يتأثّر: الفائزون يُختارون داخل القاعدة من <strong>كل</strong> المشاركات.
                    </div>
                )}

                {failed && !loading && <AdmError message={lost} onRetry={load} />}
                {loading ? (
                    <AdmSkeleton rows={5} height={46} />
                ) : entries.length === 0 ? !failed && (
                    <AdmEmpty
                        icon="👥"
                        title="لا مشاركات بعد"
                        hint="حين يشارك أول شخصٍ في هذه المسابقة، تظهر مشاركته وإجاباته هنا."
                    />
                ) : visibleEntries.length === 0 ? (
                    <AdmEmpty
                        icon="🔎"
                        title="لا مشاركة تطابق بحثك"
                        hint="جرّب اسماً آخر أو اختر «الكل» في الحالة."
                        action={<AdmButton size="sm" onClick={() => { setEntryQuery(''); setEntryFilter('all'); }}>امسح البحث</AdmButton>}
                    />
                ) : (
                    <div style={{ display: 'grid', gap: 6 }}>
                        {visibleEntries.map((e) => {
                            const open = openEntry === e.id;
                            return (
                                <div
                                    key={e.id}
                                    style={{
                                        border: '1px solid var(--adm-border)', borderRadius: 'var(--adm-r-sm)',
                                        background: 'var(--adm-surface)', overflow: 'hidden',
                                    }}
                                >
                                    <button
                                        type="button"
                                        onClick={() => setOpenEntry(open ? null : e.id)}
                                        aria-expanded={open}
                                        className="adm-focusable"
                                        style={{
                                            width: '100%', display: 'flex', alignItems: 'center', gap: 9,
                                            padding: '10px 12px', background: 'transparent', border: 'none',
                                            cursor: 'pointer', textAlign: 'right',
                                        }}
                                    >
                                        <span style={{ flex: 1, minWidth: 0 }}>
                                            <span style={{ display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
                                                {e.is_winner && <span title="فائز" aria-hidden="true">🏆</span>}
                                                <span style={{ fontWeight: 800, fontSize: '.86rem', color: 'var(--adm-fg)' }}>{e.name}</span>
                                                <AdmPill tone={e.is_winner ? 'info' : e.qualified ? 'ok' : 'neutral'}>
                                                    {e.is_winner ? 'فائز' : e.qualified ? 'مؤهّل' : 'غير مؤهّل'}
                                                </AdmPill>
                                                {contest?.pass_mode !== 'collect' && (
                                                    <span style={{ fontSize: '.72rem', color: 'var(--adm-fg-3)', fontVariantNumeric: 'tabular-nums' }}>
                                                        {admNum(e.score)}/{admNum(e.max_score)}
                                                    </span>
                                                )}
                                            </span>
                                            <span style={{ display: 'block', fontSize: '.7rem', color: 'var(--adm-fg-3)', marginTop: 3 }}>
                                                شارك {new Date(e.created_at).toLocaleString('ar-SA-u-ca-gregory-nu-latn')}
                                            </span>
                                        </span>
                                        <span aria-hidden="true" style={{ color: 'var(--adm-fg-3)', fontSize: '.75rem' }}>
                                            {open ? '▲ إخفاء الإجابات' : '▼ اقرأ الإجابات'}
                                        </span>
                                    </button>

                                    {open && (
                                        <div style={{ padding: '2px 12px 12px', borderTop: '1px solid var(--adm-border)' }}>
                                            <EntryAnswers entry={e} contest={contest} />
                                        </div>
                                    )}
                                </div>
                            );
                        })}
                    </div>
                )}
            </AdmSection>

            {showDraw && contest && (
                <DrawReel
                    entries={eligible}
                    count={drawCount}
                    revealName={contest.reveal_name !== false}
                    maskPhone={maskPhone}
                    drawFn={async () => {
                        const r = await contestRepository.draw(contestId, drawCount);
                        notifiedRef.current = r.notified ?? 0;
                        return r;
                    }}
                    onClose={async () => {
                        setShowDraw(false);
                        await load();
                        // v14.65 — الفائز صار يصله إشعارٌ في التطبيق. ونقول لناصر
                        // صراحةً كم وصل: صفرٌ يعني «لا حساب لأي فائز» فيُبلغهم يدوياً.
                        const n = notifiedRef.current;
                        notifiedRef.current = null;
                        if (n === null) return;
                        await customAlert(n > 0
                            ? `📣 وصل إشعارٌ في التطبيق إلى ${admCount(n, WINNERS, true)}. تواصل معهم لتسليم الجائزة، ثم علّمها «سُلِّمت».`
                            : 'ℹ️ لا حساب مرتبط بجوال أيٍّ من الفائزين — أبلغهم بالاتصال، ثم علّم الجائزة «سُلِّمت».');
                    }}
                />
            )}
        </div>
    );
};

// ---------- animated winner draw (slot-machine reel) ----------
// Fairness note: the REAL winners are decided server-side by the
// `draw_contest_winners` RPC (random + SECURITY DEFINER). The reel is purely
// cosmetic — it shuffles through participants and, when the admin presses «قف»,
// stops INSTANTLY on the winner the server already chose. (v11.49)
const CONFETTI = Array.from({ length: 14 }, (_, i) => ({
    e: ['🎉', '🎊', '⭐', '✨', '🏆', '🎈'][i % 6],
    left: `${(i * 7 + 4) % 94}%`,
    size: 14 + (i % 4) * 5,
    dur: 2.4 + (i % 5) * 0.4,
    delay: (i % 7) * 0.18,
}));

// v12.32 — the reel is shared: regular contest draws pass ContestEntry[],
// the custom draw passes a lightweight {id,name,phone} pool sample. Only
// id/name/phone are ever read here.
interface ReelEntry { id?: string; name: string; phone: string; }
const DrawReel: React.FC<{
    entries: ReelEntry[];
    count: number;
    revealName: boolean;
    maskPhone: (p: string) => string;
    drawFn: () => Promise<{ success: boolean; winners?: { name: string; phone: string }[]; error?: string }>;
    onClose: () => void;
}> = ({ entries, count, revealName, maskPhone, drawFn, onClose }) => {
    const [phase, setPhase] = useState<'spinning' | 'revealed' | 'error'>('spinning');
    const [display, setDisplay] = useState<{ id?: string; name: string; phone: string } | null>(entries[0] || null);
    const [winners, setWinners] = useState<{ name: string; phone: string }[] | null>(null);
    // Winners are revealed ONE AT A TIME; this is which one is shown now. (v11.50)
    const [revealIdx, setRevealIdx] = useState(0);
    const [errMsg, setErrMsg] = useState('');
    const [stopping, setStopping] = useState(false);

    const winnersRef = useRef<{ name: string; phone: string }[] | null>(null);
    const errRef = useRef<string | null>(null);
    const spinRef = useRef<ReturnType<typeof setInterval> | null>(null);
    const timeoutsRef = useRef<ReturnType<typeof setTimeout>[]>([]);
    const idxRef = useRef(0);

    // (Re)start the cosmetic spin through the eligible pool.
    const startSpin = () => {
        if (spinRef.current) clearInterval(spinRef.current);
        spinRef.current = setInterval(() => {
            if (entries.length === 0) return;
            idxRef.current = (idxRef.current + 1) % entries.length;
            setDisplay(entries[idxRef.current]);
        }, 70);
    };

    useEffect(() => {
        startSpin();
        // Real draw (server-side) — all `count` winners are chosen at once, then
        // revealed one-by-one as the admin stops the reel for each. (v11.50)
        drawFn()
            .then((res) => { if (res.success) winnersRef.current = res.winners || []; else errRef.current = res.error || 'تعذّر السحب'; })
            .catch((e) => { errRef.current = (e && e.message) || 'تعذّر السحب'; });
        return () => {
            if (spinRef.current) clearInterval(spinRef.current);
            timeoutsRef.current.forEach(clearTimeout);
        };
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, []);

    // Sudden stop on the CURRENT winner — no slow-down ramp. (v11.49/50)
    const stopOnCurrent = (wnrs: { name: string; phone: string }[]) => {
        const target = wnrs[revealIdx];
        if (target) setDisplay({ name: target.name, phone: target.phone });
        setWinners(wnrs);
        setPhase('revealed');
        setStopping(false);
    };

    const onStopClick = () => {
        if (stopping) return;
        setStopping(true);
        if (spinRef.current) { clearInterval(spinRef.current); spinRef.current = null; }
        // Wait only as long as the server needs, then stop instantly on the winner.
        const wait = (tries: number) => {
            if (winnersRef.current) { stopOnCurrent(winnersRef.current); return; }
            if (errRef.current) { setErrMsg(errRef.current); setPhase('error'); return; }
            if (tries > 80) { setErrMsg('تأخّر الاتصال — حاول مجدداً'); setPhase('error'); return; }
            const t = setTimeout(() => wait(tries + 1), 100);
            timeoutsRef.current.push(t);
        };
        wait(0);
    };

    // Spin for the next winner (winners already chosen server-side).
    const drawNext = () => {
        setRevealIdx((i) => i + 1);
        setPhase('spinning');
        startSpin();
    };

    const total = winners ? winners.length : count;
    const current = winners ? winners[revealIdx] : null;
    const hasMore = !!winners && revealIdx < winners.length - 1;

    return (
        <div dir="rtl" className="taki-overlay z-[100]" style={{ background: 'rgba(0,0,0,0.78)', backdropFilter: 'blur(4px)' }}>
            <div className="taki-overlay-card relative w-full max-w-md bg-[var(--card-bg)] rounded-3xl border border-purple-300 shadow-2xl overflow-hidden">
                <div className="px-5 py-4 text-center" style={{ background: 'var(--adm-fg)', color: 'var(--adm-surface)' }}>
                    <div className="text-base font-extrabold">🎲 سحب الفائزين</div>
                    <div className="text-[11px] opacity-90 mt-0.5">{count > 1 ? `الفائز ${revealIdx + 1} من ${total}` : 'فائز واحد'} · من {entries.length} مؤهّل</div>
                </div>

                {phase === 'revealed' && (
                    <div className="pointer-events-none absolute inset-0 overflow-hidden">
                        {CONFETTI.map((c, i) => (
                            <span key={i} style={{ position: 'absolute', left: c.left, top: '-8%', fontSize: c.size, animation: `taki-confetti ${c.dur}s linear ${c.delay}s infinite` }}>{c.e}</span>
                        ))}
                    </div>
                )}

                {phase === 'spinning' && (
                    <div className="p-6 text-center">
                        <div className="text-xs font-bold text-purple-600 mb-3 animate-pulse">{count > 1 ? `جارٍ اختيار الفائز ${revealIdx + 1}… ` : 'جارٍ خلط المشاركين… '}🎲</div>
                        <div className="relative mx-auto h-28 flex flex-col items-center justify-center rounded-2xl bg-[var(--body-bg)] border border-[var(--border-color)] overflow-hidden">
                            <div key={(display && display.id) || idxRef.current} className="px-4 w-full animate-taki-pop">
                                <div className="text-2xl font-extrabold text-[var(--text-primary)] truncate">{revealName ? (display ? display.name : '—') : 'مشارك'}</div>
                                <div className="text-sm font-mono text-[var(--text-secondary)] mt-1" dir="ltr">{display ? maskPhone(display.phone) : ''}</div>
                            </div>
                            <div className="absolute inset-x-0 top-0 h-7 bg-gradient-to-b from-[var(--body-bg)] to-transparent" />
                            <div className="absolute inset-x-0 bottom-0 h-7 bg-gradient-to-t from-[var(--body-bg)] to-transparent" />
                        </div>
                        <button onClick={onStopClick} disabled={stopping} className="adm-focusable mt-5 w-full py-4 font-extrabold text-lg active:scale-95 disabled:opacity-60"
                            style={{ background: 'var(--adm-bad-fg)', color: '#ffffff', border: 'none', borderRadius: 'var(--adm-r-sm)' }}>
                            {stopping ? '⏳ يُحسم الفائز…' : '🛑 قف'}
                        </button>
                        <button onClick={onClose} className="mt-2 w-full py-2 text-xs font-bold text-[var(--text-secondary)]">إلغاء</button>
                    </div>
                )}

                {phase === 'revealed' && (
                    <div className="relative p-6 text-center animate-taki-pop">
                        <div className="text-5xl mb-2">🎉</div>
                        <div className="text-lg font-extrabold text-[var(--text-primary)] mb-1">{count > 1 ? `الفائز ${revealIdx + 1} من ${total}` : 'الفائز'}</div>
                        {current ? (
                            <div className="flex items-center gap-2 bg-emerald-50 border border-emerald-200 rounded-xl px-3 py-3 mt-2">
                                <span className="text-xl">🏆</span>
                                <span className="font-extrabold text-emerald-900">{revealName ? current.name : `فائز ${revealIdx + 1}`}</span>
                                <span className="font-mono text-emerald-800 text-sm mr-auto" dir="ltr">{maskPhone(current.phone)}</span>
                            </div>
                        ) : (
                            <div className="text-sm text-[var(--text-secondary)] mt-2">لا يوجد فائزون.</div>
                        )}
                        {hasMore ? (
                            <button onClick={drawNext} className="adm-focusable mt-5 w-full py-3.5 font-extrabold active:scale-95" style={{ background: 'var(--adm-accent)', color: '#ffffff', border: 'none', borderRadius: 'var(--adm-r-sm)' }}>🎲 اسحب الفائز التالي</button>
                        ) : (
                            <button onClick={onClose} className="adm-focusable mt-5 w-full py-3.5 font-extrabold active:scale-95" style={{ background: 'var(--adm-accent)', color: '#ffffff', border: 'none', borderRadius: 'var(--adm-r-sm)' }}>✅ تم</button>
                        )}
                    </div>
                )}

                {phase === 'error' && (
                    <div className="p-6 text-center">
                        <div className="text-4xl mb-2">⚠️</div>
                        <div className="text-sm font-bold text-red-600 mb-4">{errMsg}</div>
                        <button onClick={onClose} className="w-full py-3 rounded-2xl text-white font-extrabold bg-[var(--text-secondary)]">إغلاق</button>
                    </div>
                )}
            </div>
        </div>
    );
};

// ---------- v12.30 — سحب مخصص من نشاط المنصة (بدون أسئلة) ----------
// المصدر: مشترون حجزوا خلال الفترة / متاجر استقبلت حجوزات / كل المسجلين
// (الجميع أو مشترين أو تجار). الفترة: اليوم/يومان/٣/٧/٣٠/الكل أو عدد أيام حر
// أو من-إلى. الاختيار العشوائي يتم في الخادم (admin_custom_draw) ويُحفظ
// تاريخياً في admin_draws.
type DrawPreset = '1' | '2' | '3' | '7' | '30' | 'all' | 'days' | 'custom';
const DRAW_PRESETS: { key: DrawPreset; label: string }[] = [
    { key: '1', label: 'اليوم' }, { key: '2', label: 'يومان' }, { key: '3', label: '٣ أيام' },
    { key: '7', label: '٧ أيام' }, { key: '30', label: '٣٠ يوماً' }, { key: 'all', label: 'الكل' },
    { key: 'days', label: 'عدد أيام' }, { key: 'custom', label: 'من / إلى' },
];
const DRAW_SOURCES: { key: DrawSource; label: string; hint: string }[] = [
    { key: 'buyers_booked', label: '🛍 المشترون الذين حجزوا خلال الفترة', hint: 'كل عميل لديه حجز (غير ملغي) في الفترة المحددة يدخل السحب.' },
    { key: 'stores_booked', label: '🏬 المتاجر التي استقبلت حجوزات خلال الفترة', hint: 'كل متجر وصله حجز (غير ملغي) في الفترة المحددة يدخل السحب.' },
    { key: 'registered', label: '👥 كل المسجلين في المنصة (حتى بدون شراء)', hint: 'كل من أنشأ حسابه خلال الفترة المحددة يدخل السحب — اختر الجميع أو المشترين أو التجار.' },
];
const isoDay = (d: Date) => d.toISOString().slice(0, 10);

const CustomDrawBox: React.FC = () => {
    const { customAlert } = useApp();
    const [open, setOpen] = useState(false);
    const [source, setSource] = useState<DrawSource>('buyers_booked');
    const [role, setRole] = useState<DrawRole>('all');
    const [preset, setPreset] = useState<DrawPreset>('7');
    const [days, setDays] = useState(7);
    const [from, setFrom] = useState(isoDay(new Date(Date.now() - 6 * 864e5)));
    const [to, setTo] = useState(isoDay(new Date()));
    const [count, setCount] = useState(1);
    const [title, setTitle] = useState('');
    const [drawing, setDrawing] = useState(false);
    // v12.32 — نفس بكرة السحب («قف») المستخدمة في المسابقات العادية: نجلب
    // عيّنة أسماء من المجمّع للدوران التجميلي، والفائز الحقيقي يُحسم في
    // الخادم (admin_custom_draw) ويتوقف عليه الزر فوراً.
    const [reel, setReel] = useState<{ sample: ReelEntry[]; count: number } | null>(null);
    const [history, setHistory] = useState<CustomDraw[]>([]);
    const [revealed, setRevealed] = useState<Set<string>>(new Set());

    const loadHistory = useCallback(async () => {
        setHistory(await contestRepository.listDraws());
    }, []);
    useEffect(() => { if (open) loadHistory(); }, [open, loadHistory]);

    const range = (): { from: string | null; to: string | null } => {
        if (preset === 'all') return { from: null, to: null };
        if (preset === 'days') return { from: new Date(Date.now() - Math.max(1, days) * 864e5).toISOString(), to: null };
        if (preset === 'custom') return {
            from: new Date(from + 'T00:00:00').toISOString(),
            to: new Date(new Date(to + 'T00:00:00').getTime() + 864e5).toISOString(),   // شامل يوم «إلى»
        };
        return { from: new Date(Date.now() - Number(preset) * 864e5).toISOString(), to: null };
    };

    // v12.32 — يفتح البكرة بعد التأكد أن المجمّع غير فارغ (عيّنة الدوران من
    // الخادم). السحب الفعلي يجري داخل البكرة (drawFn) والفائز يُكشف عند «قف».
    const runDraw = async () => {
        if (drawing || reel) return;
        setDrawing(true);
        const r = range();
        const preview = await contestRepository.drawPreview({
            source, role: source === 'registered' ? role : 'all',
            from: r.from, to: r.to,
        });
        setDrawing(false);
        if (!preview) { await customAlert('❌ تعذّر تحميل المشاركين. أعد المحاولة.'); return; }
        if (preview.pool === 0) {
            await customAlert('⚠️ لا يوجد أي مشارك مطابق في هذه الفترة.');
            return;
        }
        const safe = Math.max(1, Math.min(count || 1, Math.min(preview.pool, 500)));
        if (safe !== count) setCount(safe);
        setReel({ sample: preview.sample, count: safe });
    };

    // السحب الحقيقي الذي تنفّذه البكرة — يُخزَّن في السجل عبر admin_custom_draw.
    const reelDrawFn = async (): Promise<{ success: boolean; winners?: { name: string; phone: string }[]; error?: string }> => {
        const r = range();
        const res = await contestRepository.customDraw({
            source, role: source === 'registered' ? role : 'all',
            from: r.from, to: r.to,
            count: reel ? reel.count : Math.max(1, Math.min(count || 1, 500)),
            title: title.trim(),
        });
        if (!res.success) return { success: false, error: res.error };
        return {
            success: true,
            winners: (res.winners || []).map(w => ({
                name: w.shop || w.name || 'مشارك',
                phone: w.phone || '',
            })),
        };
    };

    const togglePhone = (key: string) => setRevealed(s => {
        const n = new Set(s);
        n.has(key) ? n.delete(key) : n.add(key);
        return n;
    });

    const winnerRow = (w: DrawWinner, key: string) => {
        const shown = revealed.has(key);
        return (
            /* v14.78 — نفس علاج صفّ الفائزين: يلتفّ بدل أن يفيض على الجوال. */
            <div key={key} className="flex items-center flex-wrap gap-x-2 gap-y-1.5 text-sm font-bold text-[var(--text-primary)] bg-[var(--card-bg)] border border-[var(--border-color)] rounded-xl px-3 py-2">
                <span className="shrink-0">🏆</span>
                <span className="min-w-0 break-words">{w.shop ? `${w.shop}` : (w.name || 'مشارك')}</span>
                {w.shop && w.name && <span className="text-[11px] text-[var(--text-secondary)] min-w-0 break-words">({w.name})</span>}
                {shown ? (
                    <WinnerContact phone={w.phone} name={w.name} />
                ) : (
                    <span className="font-mono text-[var(--text-secondary)] tracking-widest" dir="ltr">••••••••</span>
                )}
                <button onClick={() => togglePhone(key)} className="ms-auto shrink-0 px-2.5 py-1 rounded-lg text-[11px] font-extrabold bg-emerald-50 text-emerald-700 border border-emerald-200">
                    {shown ? '🙈' : '🔓 الرقم'}
                </button>
            </div>
        );
    };

    const srcMeta = DRAW_SOURCES.find(s => s.key === source)!;

    return (
        <div className="bg-[var(--card-bg)] border border-amber-300 rounded-2xl p-4 space-y-3">
            <button onClick={() => setOpen(o => !o)} className="w-full flex items-center justify-between gap-2 text-right">
                <div className="flex items-center gap-3 min-w-0">
                    <div className="text-2xl shrink-0">🎰</div>
                    <div className="min-w-0">
                        <div className="font-extrabold text-[var(--text-primary)] text-base">سحب مخصص — من نشاط المنصة</div>
                        <div className="text-xs text-[var(--text-secondary)] mt-0.5 leading-relaxed">
                            اسحب فائزين من المشترين الذين حجزوا، أو المتاجر النشطة، أو كل المسجلين — بأي فترة وأي عدد فائزين.
                        </div>
                    </div>
                </div>
                <span className="shrink-0 text-lg text-[var(--text-secondary)]">{open ? '▲' : '▼'}</span>
            </button>

            {open && (
                <>
                    <div>
                        <label className={labelCls}>من يدخل السحب؟</label>
                        <select className={inputCls} value={source} onChange={e => setSource(e.target.value as DrawSource)}>
                            {DRAW_SOURCES.map(s => <option key={s.key} value={s.key}>{s.label}</option>)}
                        </select>
                        <div className="text-[11px] text-[var(--text-secondary)] mt-1.5 leading-relaxed">💡 {srcMeta.hint}</div>
                    </div>

                    {source === 'registered' && (
                        <div>
                            <label className={labelCls}>فئة المسجلين</label>
                            <select className={inputCls} value={role} onChange={e => setRole(e.target.value as DrawRole)}>
                                <option value="all">الجميع (مشترون + تجار)</option>
                                <option value="buyers">المشترون فقط</option>
                                <option value="sellers">التجار فقط</option>
                            </select>
                        </div>
                    )}

                    <div>
                        <label className={labelCls}>الفترة الزمنية</label>
                        <div className="flex flex-wrap gap-1.5">
                            {DRAW_PRESETS.map(p => (
                                <button key={p.key} onClick={() => setPreset(p.key)}
                                    className={`px-2.5 py-1.5 rounded-lg text-[11px] font-extrabold ${preset === p.key ? 'bg-amber-500 text-white' : 'bg-[var(--gray-100)] text-[var(--text-secondary)]'}`}>
                                    {p.label}
                                </button>
                            ))}
                        </div>
                        {preset === 'days' && (
                            <div className="flex items-center gap-2 mt-2">
                                <span className="text-xs font-bold text-[var(--text-secondary)]">آخر</span>
                                <input type="number" min={1} max={3650} value={days}
                                    onChange={e => setDays(Math.max(1, Math.min(3650, Number(e.target.value) || 1)))}
                                    className="w-24 px-3 py-2 bg-[var(--body-bg)] border border-[var(--border-color)] rounded-xl text-sm font-bold text-center text-[var(--text-primary)]" />
                                <span className="text-xs font-bold text-[var(--text-secondary)]">يوماً</span>
                            </div>
                        )}
                        {preset === 'custom' && (
                            <div className="grid grid-cols-2 gap-3 mt-2">
                                <div>
                                    <label className={labelCls}>من تاريخ</label>
                                    <input type="date" className={inputCls} value={from} max={to} onChange={e => setFrom(e.target.value)} />
                                </div>
                                <div>
                                    <label className={labelCls}>إلى تاريخ</label>
                                    <input type="date" className={inputCls} value={to} min={from} max={isoDay(new Date())} onChange={e => setTo(e.target.value)} />
                                </div>
                            </div>
                        )}
                    </div>

                    <div className="grid grid-cols-2 gap-3">
                        <div>
                            <label className={labelCls}>عدد الفائزين</label>
                            <input type="number" min={1} max={500} value={count}
                                onChange={e => setCount(Math.max(1, Math.min(500, Number(e.target.value) || 1)))}
                                className={inputCls} />
                        </div>
                        <div>
                            <label className={labelCls}>اسم السحب (اختياري)</label>
                            <input className={inputCls} value={title} onChange={e => setTitle(e.target.value)} placeholder="مثال: سحب عملاء الويكند" />
                        </div>
                    </div>

                    <button onClick={runDraw} disabled={drawing || !!reel}
                        className="w-full py-3 rounded-xl text-sm font-extrabold text-white bg-amber-500 hover:bg-amber-600 active:scale-95 disabled:opacity-50">
                        {drawing ? '⏳ جاري تجهيز السحب…' : '🎲 اسحب الفائزين الآن'}
                    </button>
                    <div className="text-[10px] font-bold text-[var(--text-secondary)] text-center">
                        🎰 نفس آلية السحب في المسابقات: تدور الأسماء وتضغط «قف» ليتوقف على الفائز — والفائزون يُحفظون في السجل بالأسفل.
                    </div>

                    {history.length > 0 && (
                        <details className="pt-1">
                            <summary className="cursor-pointer text-xs font-extrabold text-[var(--text-secondary)]">🗂 سجل السحوبات السابقة ({history.length})</summary>
                            <div className="space-y-2 mt-2">
                                {history.map(h => (
                                    <div key={h.id} className="border border-[var(--border-color)] rounded-xl p-3 space-y-1.5">
                                        <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] font-bold text-[var(--text-secondary)]">
                                            <span className="text-[var(--text-primary)] font-extrabold">{h.title || DRAW_SOURCES.find(s => s.key === h.source)?.label || h.source}</span>
                                            <span>👥 {h.pool_size} مؤهّل</span>
                                            <span>🏆 {h.winners.length} فائز</span>
                                            <span>{new Date(h.created_at).toLocaleDateString('ar-SA-u-ca-gregory')}</span>
                                        </div>
                                        {h.winners.map((w, i) => winnerRow(w, `${h.id}_${i}`))}
                                    </div>
                                ))}
                            </div>
                        </details>
                    )}

                    {/* v12.32 — بكرة السحب المشتركة: «قف» يتوقف فوراً على الفائز
                        الذي اختاره الخادم (نفس عدالة سحب المسابقات العادية). */}
                    {reel && (
                        <DrawReel
                            entries={reel.sample}
                            count={reel.count}
                            revealName
                            maskPhone={(p) => '*** ' + p.replace(/\D/g, '').slice(-4)}
                            drawFn={reelDrawFn}
                            onClose={() => { setReel(null); setRevealed(new Set()); loadHistory(); }}
                        />
                    )}
                </>
            )}
        </div>
    );
};

export default AdminContests;
