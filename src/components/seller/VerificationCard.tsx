/**
 * VerificationCard — «توثيق المتجر» في لوحة التاجر (v14.95)
 * ═══════════════════════════════════════════════════════════════════════════
 * هذه البطاقة هي **الطريق الوحيد** الذي يُوثَّق منه تاجر. فإن غمضت أو نقصت
 * حالةٌ من حالاتها بقي تاجرٌ بلا توثيقٍ ولا يعرف لماذا — ولا شيء في أي سجلّ
 * يصرخ. لذلك ستّ حالاتٍ مكتوبةٌ بالكامل، لكلٍّ نصُّها **وفعلُها التالي**، ولا
 * حالةَ تنتهي بطريقٍ مسدود. ولغتُها البصرية لغةُ جارتَيها في العمود نفسه
 * (`SetupPath` · `VatStatusCard`): صندوقٌ بـ`var(--card-bg)` وحافةٌ علوية بلون
 * الحالة، وعنوانٌ ثمّ **سببٌ بجملةٍ لا مصطلح**، ثمّ الفعل.
 *
 * ── قراراتٌ مقصودة ───────────────────────────────────────────────────────
 * • **لا تُرسم إطلاقاً حين يكون الوضع `off`**: إعدادٌ مُطفأ يعني ألّا يرى التاجر
 *   ذِكراً لميزةٍ لا أثر لها، لا بطاقةً تسأله عن شيءٍ لا يلزمه.
 * • **الوضعُ والمهلة من ردّ الخادم متى وصل** (`my_verification_state` تُرجعهما
 *   بعد أثر «السفر»)، وإعداداتُ المنصّة مصدرُهما قبل وصوله فلا يومض شيء. 🪤
 *   مصدران لرقمٍ واحد ينحرفان — فالخادم هو الحَكَم، والآخر ريثما يُجيب.
 * • **وثيقة العمل الحر مقبولةٌ كالسجل التجاري تماماً** — صراحةً في شرح الخيار
 *   نفسه. البائع الفرد بائعٌ نظاميّ، وإخفاءُ ذلك يصرف نصف التجّار.
 * • **تاريخ الانتهاء اختياريّ** ويُقال للتاجر لماذا: النظام التجاري الجديد ألغى
 *   تاريخ انتهاء السجل. حقلٌ إلزاميّ هنا كان سيوقف تاجراً سجلُّه سليم.
 * • **ولا رسالةَ خطأٍ تُخترع هنا**: الدوال تُرجع رمزاً و`submitErrorText` تنطق
 *   به — مكانٌ واحد لا ينحرف عن نصّ البوتين ولا عن الهجرة.
 *
 * 🪤 **لا نجاحَ بلا دليل**: ردُّ الدالّة jsonb، و`ok:false` تصل بـ`error=null`
 *    فتبدو نجاحاً لمن يفحص `error` وحده. فبعد كل إرسالٍ أو سحبٍ نُعيد قراءة
 *    الحالة ونشترط أنها **تغيّرت فعلاً** قبل أن نقول «تمّ».
 * 🪤 ولا نرسم `null` حتى يصل الردّ (درس v13.61): يقفز بكل ما تحته. أوّل زيارةٍ
 *    هيكلٌ شبحيّ بارتفاعٍ مقارب، وما بعدها من ذاكرة الوحدة — **لا localStorage**:
 *    هنا رقم وثيقةٍ واسمٌ نظاميّ، وهما بيانات التاجر لا زينةَ واجهة.
 * 🪤 ورقمُ الساعات لا يُصاغ يدوياً («٦ ساعة» / «1 hours») — `holdLabelGen` وحده.
 */
import React, { useCallback, useEffect, useState } from 'react';
import { prepareCrDoc, CR_DOC_PICK } from '../../utils/crDoc';
import { useHistory } from 'react-router-dom';
import { useApp } from '../../context/AppContext';
import { normalizeArabicNumerals } from '../../utils/helpers';
import { holdLabelGen, hoursOrDaysGen } from '../../utils/bookingHold';
import { uploadQuotaText } from '../../utils/attachments';
import { isAnchorOnScreen, jumpToAnchor } from '../../utils/anchorJump';
import { retryWhenSeen } from '../../utils/retryWhenSeen';
import { readMyState, useVerificationNews } from '../../hooks/useVerificationNews';
import {
    verificationRepository, DOC_KINDS, docKindInfo, rejectReason, sameRegister, submitErrorText,
    DocKind, MySends, MyVerification, SentRegister,
} from '../../repositories/verificationRepository';

/**
 * لماذا هذا الخيار — جملةٌ واحدة لكلٍّ. و`DOC_KINDS` تحمل الاسم وصيغة الرقم
 * ومن أين يُجلب؛ أمّا **معنى** الخيار للتاجر فنصٌّ تملكه هذه الشاشة، وفيه
 * الجملة التي لا يصحّ أن تغيب: العمل الحرّ مقبولٌ كالسجل التجاري بلا فرق.
 */
const WHY: Record<DocKind, { ar: string; en: string }> = {
    business_sa: {
        ar: 'منشأتك مسجّلة في المركز السعودي للأعمال — وهو أسرع طريقٍ إن كان رقمك جاهزاً.',
        en: 'Your establishment is registered with the Saudi Business Center — the fastest route if you already have the number.',
    },
    cr: {
        ar: 'لديك سجلٌّ تجاريّ باسم منشأتك، وهو الأشهر بين المحلّات والمؤسسات.',
        en: 'You hold a commercial registration in your establishment’s name — the most common case for shops.',
    },
    freelance: {
        ar: 'تبيع باسمك أنت بوثيقة العمل الحر — ونقبلها كالسجل التجاري تماماً بلا أي فرق: البائع الفرد بائعٌ نظاميّ.',
        en: 'You sell in your own name with a freelance certificate — we accept it exactly like a commercial registration, with no difference: an individual seller is fully legitimate.',
    },
};

/** آخر حالةٍ معروفة لكل تاجر — تنجو من التنقّل بين تبويبات اللوحة. */
const memCache = new Map<string, MyVerification>();

/** 🪤 `ar-SA` وحدها تُخرج التاريخ هجرياً — `-u-ca-gregory` إلزامية. */
const fmtDate = (s: string | null, isRTL: boolean): string => {
    if (!s) return '';
    const d = new Date(s);
    if (!Number.isFinite(d.getTime())) return '';
    return d.toLocaleDateString(isRTL ? 'ar-SA-u-ca-gregory' : 'en-GB', { day: 'numeric', month: 'short', year: 'numeric' });
};

/** الرقم مقنّعاً إلا آخر أربعة — لا داعي لعرضه كاملاً على شاشةٍ في محلّ. */
const maskNum = (n: string | null): string => {
    const s = String(n || '');
    return s.length <= 4 ? s : '•'.repeat(Math.min(s.length - 4, 12)) + s.slice(-4);
};

const H: React.CSSProperties = { fontWeight: 900, fontSize: '0.95rem', color: 'var(--text-primary)' };
const P: React.CSSProperties = { fontSize: '0.78rem', fontWeight: 700, color: 'var(--text-secondary)', lineHeight: 1.85, marginTop: 8 };
const LBL: React.CSSProperties = { fontWeight: 900, fontSize: '0.78rem', color: 'var(--text-primary)', margin: '14px 0 6px' };
const HINT: React.CSSProperties = { fontSize: '0.72rem', fontWeight: 700, color: 'var(--text-secondary)', marginTop: 5, lineHeight: 1.75 };
const INP: React.CSSProperties = {
    width: '100%', padding: '11px 14px', borderRadius: 12, fontSize: '16px', fontFamily: 'inherit',
    border: '1px solid var(--border-color)', background: 'var(--body-bg)', color: 'var(--text-primary)', outline: 'none',
};
const TINT: React.CSSProperties = {
    marginTop: 12, padding: '10px 12px', borderRadius: 12, background: 'rgba(245,158,11,0.10)',
    border: '1px solid rgba(245,158,11,0.35)', fontSize: '0.74rem', fontWeight: 800,
    lineHeight: 1.8, color: 'var(--text-primary)',
};
const QUOTE: React.CSSProperties = {
    marginTop: 10, padding: '10px 12px', borderRadius: 12, background: 'var(--body-bg)',
    border: '1px solid var(--border-color)', fontSize: '0.75rem', fontWeight: 700,
    lineHeight: 1.8, color: 'var(--text-primary)',
};
const GHOST: React.CSSProperties = {
    padding: '11px 16px', borderRadius: 12, border: '1px solid var(--border-color)', background: 'transparent',
    color: 'var(--text-primary)', fontWeight: 900, fontSize: '0.8rem', cursor: 'pointer', fontFamily: 'inherit', minHeight: 42,
};
const GO = 'linear-gradient(135deg,#0d9488,#0f766e)';
const btn = (bg: string, off = false): React.CSSProperties => ({
    padding: '11px 16px', borderRadius: 12, border: 'none', color: '#fff', fontWeight: 900, fontSize: '0.82rem',
    cursor: off ? 'default' : 'pointer', background: bg, opacity: off ? 0.5 : 1, fontFamily: 'inherit', minHeight: 42,
});

/** موضعُ البطاقة في الصفحة، في كلّ حالاتها. */
const CARD_ID = 'taki-verification';
const NOTHING_SENT: MySends = { open: null, refused: null, typed: null };

const VerificationCard: React.FC = () => {
    const { user, language, platformSettings, platformSettingsReady } = useApp();
    const history = useHistory();
    const isRTL = language === 'ar';
    const t = (ar: string, en: string) => (isRTL ? ar : en);

    const userId = user?.id ? String(user.id) : '';
    const [st, setSt] = useState<MyVerification | null>(() => memCache.get(userId) ?? null);
    const [settled, setSettled] = useState<boolean>(() => memCache.has(userId));
    const [notMerchant, setNotMerchant] = useState(false);
    const [open, setOpen] = useState(false);
    const [kind, setKind] = useState<DocKind | ''>('');
    const [num, setNum] = useState('');
    const [legal, setLegal] = useState('');
    const [docFile, setDocFile] = useState<File | null>(null);
    const [preparing, setPreparing] = useState(false);
    const docTurn = React.useRef(0);
    const [expiry, setExpiry] = useState('');
    const [doing, setDoing] = useState<'' | 'send' | 'attach' | 'withdraw'>('');
    const busy = doing !== '', writing = React.useRef(false), turn = React.useRef(0);
    const [err, setErr] = useState('');
    const [note, setNote] = useState('');
    const [sends, setSends] = useState<MySends | null>(null);   // طلباتُه عند الخادم؛ `null` = لم تُقرأ بعد
    const [writes, setWrites] = useState(0);                    // وتُقرأ بعد كلّ ما يكتبه
    const kept = React.useRef<SentRegister | null>(null);       // ما كتبه في هذه الزيارة ولم يقبله الخادم
    const [asked, setAsked] = useState(false);   // أجاب الخادمُ (أو تعذّر) في هذه الزيارة: المعروضُ ليس لقطةً قديمة
    const news = useVerificationNews();

    // الإعدادات مصدرُ الوضع والمهلة **ريثما** يُجيب الخادم؛ ثمّ ردُّه هو الحَكَم
    // (وهو وحده الذي طبّق أثر «السفر» على الوضع).
    const cfg = platformSettings?.verification;
    const setMode = cfg?.mode ?? 'off';
    const mode = st ? st.mode : (cfg?.vacation && setMode === 'required' ? 'advisory' : setMode);
    const slaRaw = Number(st ? st.slaHours : cfg?.slaHours);
    const sla = Number.isFinite(slaRaw) && slaRaw > 0 ? slaRaw : 24;
    // v16.23 — تُصاغ أياماً حين تكون المهلةُ أياماً (٢٤٠ ساعة ⇒ «١٠ أيام»).
    const slaAr = hoursOrDaysGen(sla, true);
    const slaEn = hoursOrDaysGen(sla, false);

    /** لا نجلب إلا حين لا نعلم يقيناً أنها مُطفأة — فإعداداتٌ لم تصل ليست «off». */
    const shouldLoad = !!userId && (!platformSettingsReady || setMode !== 'off');

    const onScreen = React.useRef(st);
    const show = useCallback((next: MyVerification) => { memCache.set(userId, next); onScreen.current = next; setSt(next); }, [userId]);

    const retry = React.useRef({ stop: () => { /* لا موعدَ بعد */ }, ms: 5_000 }), here = React.useRef(true);
    useEffect(() => { here.current = true; return () => { here.current = false; retry.current.stop(); }; }, []);

    const load = useCallback(async function read(): Promise<void> {
        if (writing.current) return;               // يقرأ `became` بعد ما يُكتب: وقراءةٌ في منتصف الرفع كانت تقلب النموذجَ «قيد المراجعة»
        retry.current.stop();
        const mine = ++turn.current, res = await readMyState();
        if (mine !== turn.current) return;         // خرج قبل ما كُتب بعده: جوابُه القديم كان يُعيد الشاشةَ إلى ما قبل الضغطة
        setSettled(true); setAsked(true);
        if (!res.ok) {                             // لم يُجب ⇐ تبقى آخر حالة معروفة، ويُسأل ثانيةً ما دام ينظر إليها
            const r = retry.current;
            if (here.current) { r.stop = retryWhenSeen(() => { void read(); }, r.ms); r.ms = Math.min(60_000, r.ms * 2); }
            return;
        }
        retry.current.ms = 5_000;
        if (!res.state) { setNotMerchant(true); return; }
        // قرارٌ وصل والبطاقةُ مفتوحة: ما قيل عن الطلب قبله («وصلنا طلبك» · «اسحبه وأرسله») انتهى
        const was = onScreen.current, now = res.state;
        if (was && (was.status !== now.status || was.decidedAt !== now.decidedAt)) { setErr(''); setNote(''); if (now.hasOpen) setOpen(false); }
        show(now);
    }, [show]);

    // و`news`: القرارُ يصل إشعاراً، فتتبدّل البطاقةُ المفتوحةُ معه
    useEffect(() => { if (shouldLoad) load(); }, [shouldLoad, load, news]);

    // v17.56 — هل وصلت صورةُ طلبه، وهل رُدّ له تحديثٌ وهو موثّق: يُسأل مع كلّ تبدّلٍ في الحال
    const known = st && st.status !== 'none' ? [st.status, st.submittedAt, st.decidedAt].join() : '';
    useEffect(() => {
        if (!known) return undefined;
        let alive = true;
        void verificationRepository.mySends(userId).then((r) => { if (alive) setSends((was) => r ?? was ?? NOTHING_SENT); });
        return () => { alive = false; };
    }, [userId, known, news, writes]);
    const refused = sends?.refused;

    /**
     * v16.52 — حين لا يبقى إلا نوعٌ واحدٌ متاح يُختار وحده. ولو أطفأ الأدمنُ
     * النوعَ الذي كان التاجرُ قد اختاره وهو يملأ النموذج، يُفرَّغ الاختيارُ
     * فلا يُرسل طلباً يُرفض بـ`KIND_DISABLED`.
     */
    useEffect(() => {
        const ks = st?.kinds;
        if (!ks) return;
        const open = DOC_KINDS.filter(k => ks[k.kind] !== false).map(k => k.kind);
        setKind(prev => (prev && open.includes(prev as DocKind)
            ? prev
            : (open.length === 1 ? open[0] : '')));
    }, [st?.kinds]);

    /** يفتح النموذج مملوءاً بما أرسله التاجر آخر مرّة — لا يُعيد كتابته. */
    const openForm = (from: MyVerification) => {
        // v16.52 — نوعُه السابق إن كان ما زال مفتوحاً، وإلّا الوحيدُ المتاح.
        const open = DOC_KINDS.filter(k => from.kinds?.[k.kind] !== false).map(k => k.kind);
        const last = kept.current ?? sends?.typed, prev = (last?.docKind || from.docKind || '') as DocKind | '';
        setKind(prev && open.includes(prev) ? prev : (open.length === 1 ? open[0] : ''));
        // الموثّقُ يُحدّث ما اعتُمد له — إلّا أن يكون قد كتب بعده ما لم يُعتمد (رُدّ، أو سحبه): فيُصحّح ذاك
        setNum(last ? last.docNumber : from.docNumber || '');
        setLegal(last ? last.name : (from.status === 'approved' && from.legalName) || from.claimedName || from.legalName || '');
        const until = String((last ? last.docExpiry : from.docExpiry) || '');
        setExpiry(/^\d{4}-\d{2}-\d{2}$/.test(until) ? until : '');
        setErr(''); setNote(''); setOpen(true);
    };

    /**
     * v17.56 — النموذجُ أطولُ من الشاشة، فحين يُطوى بعد الإرسال تبقى البطاقةُ فوق الشاشة كلُّها (قِيس): فلا يرى التاجرُ
     * «وصلنا طلبك» ولا «وصل طلبُك بلا الصورة». فتعود أمامه، ويُفتح له النموذجُ أمامه إن جاء من محرّر المتجر.
     */
    const lead = () => { jumpToAnchor(CARD_ID); };
    const begin = (what: 'send' | 'attach' | 'withdraw') => { writing.current = true; turn.current++; setDoing(what); };

    // v17.56 — «تحديث السجل التجاري» في محرّر صفحة المتجر يصل هنا: `/seller?register=update`
    const wanted = React.useRef(/[?&]register=update\b/.test(history.location?.search || ''));
    useEffect(() => {
        if (!wanted.current || !st || !asked || (st.status === 'approved' && !sends)) return;
        wanted.current = false;
        history.replace('/seller');
        if (open) return;                          // فتحه بنفسه قبل أن يُجيب الخادم: لا يُمحى ما كتبه
        if (st.status === 'approved') openForm(st);
        lead();
    }, [st, asked, sends, open, history]);

    /**
     * الدليل لا الادّعاء: بعد كلّ كتابةٍ نقرأ الحالَ ونعرضها، نجحت أو رُدّت: «لديك طلبٌ قيد المراجعة، اسحبه أوّلاً» كانت
     * تُقال وزرُّ السحب غائب (طلبٌ أُرسل من جهازٍ آخر، أو ضاع جوابُه). `null` = تعذّرت القراءة، فتُعاد وحدها.
     * 🪤 و`near` يُقاس قبل أن يُطوى النموذج: من غادر البطاقةَ والصورةُ تُرفع كانت صفحتُه تُرمى إلى أعلاها بعد ثانيتين.
     */
    const settle = async () => {
        const read = await verificationRepository.myState(), now = read.ok ? read.state ?? null : null;
        const near = isAnchorOnScreen(CARD_ID);
        writing.current = false; setDoing(''); setWrites((n) => n + 1);
        if (now) show(now); else void load();
        return { now, near };
    };

    /** يُعيد ما عند الخادم. و`want`: ما كان ينبغي أن يكون — فجوابٌ ضاع وقد تمّ العمل ليس خطأً. */
    const became = async (want: (v: MyVerification) => boolean, res: { ok: boolean; error?: string }, failed: string) => {
        const { now, near } = await settle();
        // `res.ok` ولا طلبَ مفتوح: بُتَّ فيه وهو يُرسَل، فالبطاقةُ تعرض القرار
        const done = !!now && (res.ok || want(now));
        if (done) { setOpen(false); if (near) lead(); }
        // 🪤 لا يُعرض نصُّ خطأ الخادم الخام: التاجر يقرأ جملة لا رسالة PostgREST.
        if (!done || res.error) setErr(!res.ok ? submitErrorText(res.error, isRTL) || failed
            : t('نفّذنا طلبك على الخادم، لكن تعذّر تحديث هذه الشاشة الآن — حدّث الصفحة لتراه.',
                'Your request went through on the server, but this screen could not refresh — reload the page to see it.'));
        return now;
    };

    /**
     * 🔴 v17.18 (أمرُ ناصر) — **صورةُ السجل** مع طلب السجل التجاريّ وحده، تصل لوحةَ
     *    الأدمن؛ وبقيّةُ الوثائق كما كانت. ورقمُ هويّة المالك طُلب معها حتى v17.42 ثمّ
     *    أمر ناصر بحذفه: لا يُطلب ولا يُرسَل، وعمودُه حُذف من القاعدة (v17_35b).
     * 🪤 والصورةُ تُضغط **قبل** الرفع (`utils/crDoc.ts`): مستندٌ يُقرأ لا صورةٌ
     *    تُزيَّن — ١٦٠٠ بكسل بجودة ٠٫٧٥ فيبقى النصُّ مقروءاً والحجمُ مئاتِ
     *    الكيلوبايتات. والسقفُ يُقاس **بعد** الضغط لا قبله.
     */
    const needsDoc = kind === 'cr';
    const ATTACH = t('أرفق صورةً واضحةً من السجل التجاريّ.', 'Attach a clear photo of the commercial register.');
    const NOT_YET = t('ما زلنا نجهّز صورة السجل. انتظر حتى تظهر كلمة «جاهزة» ثم أرسل.', 'We are still preparing the register image. Wait until you see “Ready”, then submit.');
    const WANT_FILE = preparing ? NOT_YET : ATTACH;
    // 🪤 حقلُ الملفّ يعود فارغاً كلّما ظهر النموذجُ من جديد أو تبدّل النوع: وكان الملفُّ السابقُ يبقى وراءه، فيُرسَل بعد السحب وهو لا يُرى
    const waiting = !!st?.hasOpen;
    React.useEffect(() => { docTurn.current++; setDocFile(null); setPreparing(false); }, [open, needsDoc, waiting]);
    /** يرفع صورةَ السجل ويربطها بالطلب `id`. فراغٌ = وصلت، وإلّا ما يُقال للتاجر. */
    const sendDoc = async (id: string | undefined, file: File | null): Promise<string> => {
        const failed = t('وصل طلبُك، لكن تعذّر إرسال صورة السجل. أرسلها من جديد.', 'We have your request, but the register image did not arrive. Please send it again.');
        if (!id || !file) return failed;
        const up = await verificationRepository.uploadDoc(userId, id, file);
        if (up.full) return uploadQuotaText(isRTL);
        if (up.path && (await verificationRepository.setDoc(up.path)).ok) return '';
        return (await verificationRepository.mySends(userId))?.open?.hasDoc ? '' : failed;   // رُبطت وضاع الجواب
    };

    const submit = async () => {
        setErr(''); setNote('');
        const n = num.trim(), nm = legal.trim();
        const info = docKindInfo(kind as DocKind);
        if (!kind || !info) { setErr(t('اختر نوع الوثيقة أوّلاً.', 'Choose a document type first.')); return; }
        if (!info.test(n)) { setErr(t(info.hintAr, info.hintEn)); return; }
        if (nm.length < 3) { setErr(t('اكتب الاسم المسجَّل كاملاً كما في الوثيقة.', 'Write the full registered name exactly as on the document.')); return; }
        // v16.52 — نفسُ شرط الخادم، مكتوباً هنا ليصل التاجرَ **قبل** النداء.
        // 🪤 وهو تكرارٌ مقصود لا مصدرٌ ثانٍ: الخادمُ يبقى الحَكَم، ونصُّ رفضه
        //    (`EXPIRY_REQUIRED`) معرَّفٌ في مكانٍ واحدٍ يقرؤه الاثنان.
        const rule = kind === 'cr' ? 'none' : kind === 'freelance' ? 'required' : 'optional';
        if (rule === 'required' && !expiry) {
            setErr(submitErrorText('EXPIRY_REQUIRED', isRTL) || ''); return;
        }
        if (rule !== 'none' && expiry && expiry <= new Date().toISOString().slice(0, 10)) {
            setErr(submitErrorText('EXPIRY_PAST', isRTL) || ''); return;
        }
        if (needsDoc && !docFile) {
            setErr(WANT_FILE); return;
        }
        begin('send');
        // السجلُّ التجاريُّ بلا تاريخٍ دائماً — والخادمُ يُهمله أيضاً، فلا يُرسَل.
        const entry: SentRegister = { docKind: kind as DocKind, docNumber: n, name: nm, docExpiry: rule === 'none' ? null : (expiry || null) };
        let res = await verificationRepository.submit(entry.docKind, n, nm, entry.docExpiry);
        // v17.56 — ضاع الجوابُ أو قيل «لديك طلب»: إن كان المفتوحُ هو ما أرسله نفسَه أُكمل بصورته. وإن خالفه في رقمٍ
        // أو اسمٍ أو تاريخ فهو طلبٌ آخر، ولا يُقال «وصلنا طلبك» عن كلامٍ لم يصل.
        if (!res.ok && (!res.error || res.error === 'ALREADY_PENDING')) {
            const there = (await verificationRepository.mySends(userId))?.open;
            if (there) res = !there.hasDoc && sameRegister(there, entry) ? { ok: true, id: there.id } : { ok: false, error: 'ALREADY_PENDING' };
        }
        kept.current = res.ok ? null : entry;
        // 🔴 **ونجاحُ الطلب وحده ليس نجاحَ العمليّة.** الطلبُ يصل، ثمّ قد يسقط
        //    رفعُ الصورة — وكانت الشاشةُ تعرض التحذيرَ **وبشرى «وصلنا طلبك»
        //    معاً** (كلاهما مُصيَّرٌ في آنٍ واحد)، فيقرأ التاجرُ الأخضرَ ويمضي،
        //    ويبقى الطلبُ بلا مستندٍ فيُرفض بلا أن يفهم لماذا.
        const lacking = needsDoc && res.ok ? await sendDoc(res.id, docFile) : '';
        if (res.ok && res.id) setSends({ open: { ...entry, id: res.id, hasDoc: !lacking }, refused: null, typed: null });
        const now = await became(v => v.hasOpen, res, t('تعذّر إرسال الطلب — حاول مرّة أخرى.', 'Could not submit — please try again.'));
        if (!res.ok || (now && !now.hasOpen)) return;
        if (lacking) setErr(lacking); else if (now) setNote(t('وصلنا طلبك.', 'We have your request.'));
    };

    /** v17.56 — صورةٌ لم تصل مع الطلب تُرفَق به وهو قيد المراجعة: كان عليه أن يسحبه ويُعيد كتابتَه، وله ثلاثةُ طلباتٍ في اليوم. */
    const attach = async () => {
        setErr(''); setNote('');
        if (!docFile) { setErr(WANT_FILE); return; }
        begin('attach');
        const to = (await verificationRepository.mySends(userId))?.open;
        const lacking = await sendDoc(to?.id, docFile);
        if (to && !lacking) setSends({ open: { ...to, hasDoc: true }, refused: null, typed: null });
        const { now } = await settle();
        if (now && !now.hasOpen) return;           // بُتَّ فيه وهي تُرفع: البطاقةُ تعرض القرار
        if (lacking) setErr(lacking); else setNote(t('وصلتنا صورة السجل.', 'We have the register image.'));
    };

    const withdraw = async () => {
        setErr(''); setNote(''); begin('withdraw');
        const res = await verificationRepository.withdraw();
        const now = await became(v => !v.hasOpen, res, t('تعذّر سحب الطلب — ما زال قيد المراجعة.', 'Could not withdraw — the request is still under review.'));
        if (res.ok && now && !now.hasOpen) setNote(t('سُحب طلبك.', 'Your request was withdrawn.'));
    };

    if (mode === 'off' || !userId || notMerchant) return null;

    // أوّل زيارة على هذا الجهاز: هيكلٌ يحجز المساحة فلا تقفز البطاقات تحته.
    if (!settled) {
        return (
            <section aria-hidden style={{
                background: 'var(--card-bg)', borderRadius: 18, padding: 18, marginBottom: 16,
                border: '1px solid var(--border-color)', minHeight: 180, display: 'flex', flexDirection: 'column', gap: 12,
            }}>
                {['55%', '100%', '84%'].map(w => <div key={w} className="taki-skeleton" style={{ height: 16, width: w, borderRadius: 8 }} />)}
                <div className="taki-skeleton" style={{ height: 42, width: '100%', borderRadius: 12, marginTop: 6 }} />
            </section>
        );
    }

    const s = st;
    const status = s?.status ?? 'none';
    const box = (accent: string): React.CSSProperties => ({
        background: 'var(--card-bg)', borderRadius: 18, padding: 18, marginBottom: 16,
        border: '1px solid var(--border-color)', borderTop: `3px solid ${accent}`,
        textAlign: isRTL ? 'right' : 'left',
    });
    const kindName = (k: DocKind | null) => {
        const i = docKindInfo(k);
        return i ? t(i.ar, i.en) : t('وثيقة', 'Document');
    };
    const feedback = (
        <>
            {err && <div role="alert" style={{ ...HINT, marginTop: 12, color: 'var(--danger)', fontWeight: 900 }}>⚠️ {err}</div>}
            {note && <div style={{ ...HINT, marginTop: 12, color: '#0d9488', fontWeight: 900 }}>✅ {note}</div>}
        </>
    );
    const again = (label: string) => (
        <div style={{ marginTop: 14 }}>
            <button type="button" onClick={() => s && openForm(s)} style={btn(GO)}>{label}</button>
        </div>
    );
    const docField = (
        <>
            <input type="file" accept={CR_DOC_PICK} aria-label={t('صورة السجل', 'Register image')}
                onChange={async (e) => {
                    const input = e.target, f = input.files?.[0], turn = ++docTurn.current;
                    setDocFile(null); setPreparing(!!f);
                    if (!f) return;
                    setErr('');
                    // 🪤 الضغطُ **قبل** الرفع: السقفُ يُقاس بعده لا قبله،
                    //    فصورةُ هاتفٍ ٨ م.ب تمرّ لأنها تصل مضغوطة.
                    const r = await prepareCrDoc(f, isRTL);
                    if (turn !== docTurn.current) return;   // اختار ملفّاً آخر والأوّلُ يُجهَّز
                    setPreparing(false);
                    // 🪤 يُفرَّغ مع الردّ: الملفُّ نفسُه إن اختِير ثانيةً (اكتمل تنزيلُه من السحابة) لا يُبلّغ به المتصفّحُ والحقلُ يحمله
                    if (!r.ok) { setErr(r.error); input.value = ''; return; }
                    setDocFile(r.file); setErr(e => (e === NOT_YET || e === ATTACH ? '' : e));
                }}
                style={{ ...INP, padding: 8 }} />
            {/* 🔴 أمرُ ناصر (١٧ ديسمبر): يبقى تأكيدُ الحجم بعد الاختيار
                وحدَه — وشرحُ «تُصغَّر تلقائياً» حُذف. الشاشةُ تقول ما
                **حدث** لا ما سيحدث. */}
            {preparing && <div role="status" style={HINT}>{t('⏳ نجهّز الصورة…', '⏳ Preparing the image…')}</div>}
            {docFile && (
                <div style={HINT}>
                    {t(`جاهزة — ${(docFile.size / 1024).toFixed(0)} كيلوبايت.`,
                        `Ready — ${(docFile.size / 1024).toFixed(0)} KB.`)}
                </div>
            )}
        </>
    );
    // v17.56 — طلبُ السجل بلا صورته: يُقال له كلّما فتح البطاقة، ويُكمله من مكانه
    const lackingDoc = sends?.open?.docKind === 'cr' && !sends.open.hasDoc && (
        <div style={QUOTE}>
            <div style={{ fontWeight: 900 }}>⚠️ {t('لم تصلنا صورة السجل مع طلبك.', 'We did not receive the register image with your request.')}</div>
            <div style={{ marginBottom: 8 }}>{t('أرفقها هنا ليكتمل الطلب.', 'Attach it here to complete the request.')}</div>
            {docField}
            <button type="button" onClick={attach} disabled={busy} style={{ ...btn(GO, busy), marginTop: 10 }}>
                {doing === 'attach' ? t('جارٍ الإرسال…', 'Sending…') : t('أرسل الصورة', 'Send the image')}
            </button>
        </div>
    );
    const withdrawBtn = (
        <div style={{ marginTop: 14 }}>
            <button type="button" onClick={withdraw} disabled={busy} style={{ ...GHOST, opacity: busy ? 0.5 : 1 }}>
                {doing === 'withdraw' ? t('جارٍ السحب…', 'Withdrawing…') : t('اسحب الطلب', 'Withdraw request')}
            </button>
        </div>
    );

    // ── النموذج: مشتركٌ بين «لا توثيق» و«مرفوض» و«منتهٍ» و«تجديد» ──
    const picked = docKindInfo(kind as DocKind);

    /**
     * v16.52 — الأنواعُ التي فتحها الأدمن وحدها (أمرُ ناصر: «قد أبدأ فقط
     * بالسجل التجاري وبعدها منصّة الأعمال»). والمصدرُ هو ردُّ الخادم نفسُه
     * الذي تفرضه `merchant_submit_verification` — فلا تعرض الشاشةُ خياراً
     * يرفضه الخادمُ بعد الضغط.
     * 🪤 وحين لم يصل ردٌّ بعد تُعرض الثلاثة: ذاك ما كانت عليه الشاشةُ قبل
     *    هذه الميزة، وإخفاؤها على ظنٍّ أسوأ من إظهارِ خيارٍ قد يُرفض.
     */
    const kindsOn = st?.kinds;
    const availableKinds = DOC_KINDS.filter(k => !kindsOn || kindsOn[k.kind] !== false);
    const noKinds = availableKinds.length === 0;
    // v17.56 — ما يُرسله الموثّق: النوعُ المفتوحُ إن كان واحداً، وإلّا نوعُ وثيقته إن كان ما زال مفتوحاً
    const updates = availableKinds.length === 1 ? availableKinds[0].kind : availableKinds.find(k => k.kind === s?.docKind)?.kind;
    const UPDATE = updates === 'cr' ? t('تحديث السجل التجاري', 'Update commercial registration') : t('تحديث وثيقة التوثيق', 'Update verification document');

    /**
     * شرطُ التاريخ بحسب نظام كلّ وثيقة — ونسخةٌ **مطابقةٌ** لما تفرضه القاعدة:
     *  · السجلُّ التجاريّ: لا تاريخَ انتهاءٍ له إطلاقاً ⇒ يُخفى الحقل.
     *  · وثيقةُ العمل الحر: تنتهي فعلاً، والتنبيهُ المبكّر مبنيٌّ على هذا
     *    الحقل وحده ⇒ **إلزاميّ** (أمرُ ناصر: «فتعطي التاجر بالمبادرة
     *    بالتحديث قبل انتهاء التاريخ»).
     *  · منصّةُ الأعمال: اختياريّ.
     */
    const expiryRule: 'none' | 'required' | 'optional' =
        kind === 'cr' ? 'none' : kind === 'freelance' ? 'required' : 'optional';
    const form = (
        <>
            {noKinds && (
                <div style={{ background: 'rgba(245,158,11,0.12)', border: '1px solid rgba(245,158,11,0.45)',
                              color: '#b45309', borderRadius: 12, padding: '10px 12px',
                              fontSize: '0.8rem', fontWeight: 800, lineHeight: 1.8, marginTop: 16 }}>
                    {t('التوثيق متوقّف مؤقّتاً — لا نستقبل طلبات جديدة الآن. تواصل مع إدارة تاكي.',
                        'Verification is paused — we are not taking new requests right now. Contact TAKI.')}
                </div>
            )}
            {/* 🪤 نوعٌ واحدٌ متاحٌ يبقى معروضاً لا مخفيّاً: التاجرُ يحتاج أن يقرأ
                **أيَّ** وثيقةٍ نطلبها قبل أن يبحث عن رقمها. وهو مُختارٌ سلفاً
                فلا يضغط اختياراً لا بديل له. */}
            <div style={{ ...LBL, marginTop: 16, display: noKinds ? 'none' : undefined }}>{t('١) نوع الوثيقة', '1) Document type')}</div>
            <div role="radiogroup" aria-label={t('نوع الوثيقة', 'Document type')} style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                {availableKinds.map(k => {
                    const on = kind === k.kind;
                    return (
                        <button key={k.kind} type="button" role="radio" aria-checked={on} onClick={() => setKind(k.kind)} style={{
                            textAlign: isRTL ? 'right' : 'left', padding: '12px 14px', borderRadius: 14, cursor: 'pointer',
                            fontFamily: 'inherit', border: on ? '2px solid #0d9488' : '1px solid var(--border-color)',
                            background: on ? 'rgba(13,148,136,0.10)' : 'var(--body-bg)',
                        }}>
                            <div style={{ fontWeight: 900, fontSize: '0.85rem', color: 'var(--text-primary)' }}>
                                <span aria-hidden="true">{on ? '◉' : '○'}</span> {t(k.ar, k.en)}
                            </div>
                            <div style={{ fontSize: '0.73rem', fontWeight: 700, color: 'var(--text-secondary)', lineHeight: 1.75, marginTop: 4 }}>
                                {t(WHY[k.kind].ar, WHY[k.kind].en)}
                            </div>
                        </button>
                    );
                })}
            </div>

            <div style={LBL}>{t('٢) رقم الوثيقة', '2) Document number')}</div>
            <input value={num} inputMode="numeric" aria-label={t('رقم الوثيقة', 'Document number')}
                onChange={e => setNum(normalizeArabicNumerals(e.target.value).replace(/[^0-9A-Za-z]/g, '').slice(0, 24))}
                style={{ ...INP, direction: 'ltr', textAlign: isRTL ? 'right' : 'left' }} />
            <div style={HINT}>
                {picked ? t(picked.hintAr, picked.hintEn) : t('اختر نوع الوثيقة أوّلاً ليظهر لك شكل الرقم المطلوب.', 'Pick a document type first to see the expected number format.')}
                {' '}{t('والأرقام العربية والإنجليزية كلاهما يُقبل.', 'Arabic and English numerals are both accepted.')}
                {picked && (
                    <> <a href={picked.url} target="_blank" rel="noreferrer" style={{ color: 'var(--primary)', fontWeight: 900 }}>
                        {t('من أين أجلب الرقم؟', 'Where do I find it?')}
                    </a></>
                )}
            </div>

            <div style={LBL}>{t('٣) الاسم النظامي', '3) Legal name')}</div>
            <input value={legal} aria-label={t('الاسم النظامي', 'Legal name')}
                onChange={e => setLegal(e.target.value.slice(0, 160))} style={INP} />
            <div style={HINT}>{t('اكتبه كما هو في السجل بالضبط — اختلافُ حرفٍ واحد يؤخّر المراجعة.', 'Write it exactly as in the registry — one differing letter delays the review.')}</div>

            {/* 🔴 v17.18 (أمرُ ناصر) — صورةُ السجل للسجل التجاريّ وحده، وتصل لوحةَ الأدمن. */}
            {needsDoc && (
                <>
                    <div style={LBL}>{t('٤) صورة السجل التجاري', '4) Commercial register image')}</div>
                    {docField}
                </>
            )}

            {expiryRule !== 'none' && (
                <>
                    <div style={LBL}>
                        {expiryRule === 'required'
                            ? t('٤) تاريخ انتهاء الوثيقة', '4) Document expiry date')
                            : t('٤) تاريخ الانتهاء (اختياري)', '4) Expiry date (optional)')}
                        {expiryRule === 'required' && <span style={{ color: '#dc2626' }} aria-hidden="true"> *</span>}
                    </div>
                    <input type="date" value={expiry} aria-label={t('تاريخ انتهاء الوثيقة', 'Document expiry date')}
                        required={expiryRule === 'required'}
                        onChange={e => setExpiry(e.target.value)}
                        style={{ ...INP, direction: 'ltr', textAlign: isRTL ? 'right' : 'left' }} />
                    <div style={HINT}>
                        {expiryRule === 'required'
                            ? t('وثيقة العمل الحر تنتهي صلاحيتها — اكتب التاريخ لنُنبّهك قبل انتهائها فتجدّدها في وقتها.',
                                'A freelance document expires — enter the date so we can remind you before it lapses.')
                            : t('اكتبه إن كان في وثيقتك تاريخُ انتهاء، لنُنبّهك قبله.',
                                'Enter it if your document carries an expiry date, so we can remind you beforehand.')}
                    </div>
                </>
            )}

            <div style={{ ...HINT, marginTop: 14 }}>
                {/* 🔴 **والنصُّ يتبع الكود.** كان هنا «ولا نطلب صورة الوثيقة — الرقم
                    والاسم فقط» وصار كذباً على السجل التجاريّ لحظةَ طلبِنا صورتَه
                    (v17.18). الوعدُ يبقى صادقاً حيث ما زال يُنفَّذ، لا أكثر. */}
                {needsDoc
                    ? t(`⏳ نراجع الطلب خلال ${slaAr} عادةً، ويصلك إشعارٌ بالنتيجة.`,
                        `⏳ We usually review within ${slaEn} and notify you either way.`)
                    : t(`⏳ نراجع الطلب خلال ${slaAr} عادةً، ويصلك إشعارٌ بالنتيجة. ولا نطلب صورة الوثيقة — الرقم والاسم فقط.`,
                        `⏳ We usually review within ${slaEn} and notify you either way. We never ask for a scan — only the number and the name.`)}
            </div>
            {feedback}
            <div style={{ display: 'flex', gap: 8, marginTop: 14, flexWrap: 'wrap' }}>
                <button type="button" onClick={submit} disabled={busy} style={{ ...btn(GO, busy), flex: 1, minWidth: 150 }}>
                    {busy ? t('جارٍ الإرسال…', 'Sending…') : status === 'approved' ? t('أرسل التحديث', 'Send update') : t('أرسل للتوثيق', 'Submit for verification')}
                </button>
                {status !== 'none' && status !== 'withdrawn' && status !== 'superseded' && (
                    <button type="button" onClick={() => { setOpen(false); setErr(''); lead(); }} style={GHOST}>{t('إلغاء', 'Cancel')}</button>
                )}
            </div>
        </>
    );

    // ── ✅⏳ موثَّقٌ وتحديثُه قيد المراجعة (v17.56) — والخادمُ يُعيد الطلبَ المفتوحَ لا المعتمد ──
    if (s && status === 'submitted' && s.verified) {
        return (
            <section id={CARD_ID} style={box('#0d9488')}>
                <div style={H}>✅ {t('متجرك موثّق', 'Your store is verified')}</div>
                <div style={QUOTE}>
                    <div style={{ fontWeight: 900 }}>
                        ⏳ {s.docKind === 'cr' ? t('تحديث السجل التجاري قيد المراجعة', 'Your commercial registration update is under review') : t('تحديث وثيقة التوثيق قيد المراجعة', 'Your verification document update is under review')}
                    </div>
                    <div style={{ marginTop: 6 }}>
                        {kindName(s.docKind)}{s.docNumber ? <> · <span style={{ direction: 'ltr', unicodeBidi: 'isolate' }}>{maskNum(s.docNumber)}</span></> : null}
                        {s.submittedAt ? t(` · أُرسل في ${fmtDate(s.submittedAt, true)}`, ` · sent on ${fmtDate(s.submittedAt, false)}`) : ''}
                    </div>
                </div>
                <div style={P}>
                    {t(`يبقى متجرك موثّقا كما هو حتى تنتهي المراجعة. نراجع الطلبات خلال ${slaAr} عادةً، ويصلك إشعارٌ بالنتيجة سواء قُبل أو لم يُقبل.`,
                        `Your store stays verified as it is until the review is done. We usually review within ${slaEn}, and you get a notification whether it is accepted or not.`)}
                </div>
                {lackingDoc}
                {feedback}
                {withdrawBtn}
            </section>
        );
    }

    // ── ⏳ قيد المراجعة ──
    if (s && status === 'submitted') {
        return (
            <section id={CARD_ID} style={box('#3b82f6')}>
                <div style={H}>⏳ {t('طلبك قيد المراجعة', 'Your request is under review')}</div>
                <div style={P}>
                    {s.submittedAt
                        ? t(`أرسلتَه في ${fmtDate(s.submittedAt, true)}.`, `Sent on ${fmtDate(s.submittedAt, false)}.`)
                        : t('أرسلتَ طلب التوثيق.', 'Your verification request was sent.')}{' '}
                    {t(`نراجع الطلبات خلال ${slaAr} عادةً، ويصلك إشعارٌ بالنتيجة سواء قُبل أو لم يُقبل.`,
                        `We usually review within ${slaEn}, and you get a notification whether it is accepted or not.`)}
                </div>
                <div style={{ ...P, marginTop: 6 }}>
                    {kindName(s.docKind)}{s.docNumber ? ` · ${maskNum(s.docNumber)}` : ''}
                </div>
                {lackingDoc}
                {feedback}
                {withdrawBtn}
            </section>
        );
    }

    // ── ✅ موثَّق — ويُحدّث سجلَّه بنفسه والتوثيق قائم (v17.56، أمرُ ناصر) ──
    if (s && status === 'approved') {
        const why = rejectReason(refused?.code);
        return (
            <section id={CARD_ID} style={box('#0d9488')}>
                <div style={H}>✅ {t('متجرك موثّق', 'Your store is verified')}</div>
                <div style={P}>
                    {kindName(s.docKind)}
                    {s.docNumber ? <> · <span style={{ direction: 'ltr', unicodeBidi: 'isolate' }}>{maskNum(s.docNumber)}</span></> : null}
                    {s.decidedAt ? t(` · وُثّق في ${fmtDate(s.decidedAt, true)}`, ` · verified on ${fmtDate(s.decidedAt, false)}`) : ''}
                </div>
                {s.legalName && <div style={{ ...P, marginTop: 4 }}>{t('الاسم المسجَّل:', 'Registered name:')} {s.legalName}</div>}
                {s.docExpiry && (
                    <div style={TINT}>
                        {t(`تنتهي صلاحية وثيقتك في ${fmtDate(s.docExpiry, true)} — جدّدها قبل ذلك كي لا ينقطع توثيقك.`,
                            `Your document expires on ${fmtDate(s.docExpiry, false)} — renew before then so your badge is not interrupted.`)}
                    </div>
                )}
                {refused && (
                    <div style={QUOTE}>
                        <div style={{ fontWeight: 900 }}>
                            ❌ {refused.sentAt
                                ? t(`لم يُقبل التحديث الذي أرسلته في ${fmtDate(refused.sentAt, true)}.`, `The update you sent on ${fmtDate(refused.sentAt, false)} was not accepted.`)
                                : t('لم يُقبل آخر تحديث أرسلته.', 'Your last update was not accepted.')}
                        </div>
                        {why && <div>{t(why.merchantAr, why.merchantEn)}</div>}
                        {refused.note && <div>{t('ملاحظة المراجع:', 'Reviewer’s note:')} {refused.note}</div>}
                        <div>{t('ومتجرك ما زال موثّقا كما هو.', 'Your store is still verified as it was.')}</div>
                    </div>
                )}
                {open ? (
                    <>
                        <div style={P}>
                            {updates === 'cr'
                                ? t('أرسل بيانات سجلك الجديد وصورته فنراجعها.', 'Send your new registration details and its image and we will review them.')
                                : t('أرسل بيانات وثيقتك الجديدة فنراجعها.', 'Send your new document details and we will review them.')}{' '}
                            {t('ويبقى متجرك موثّقا كما هو حتى نعتمد الجديد.', 'Your store stays verified as it is until the new one is approved.')}
                        </div>
                        {form}
                    </>
                ) : (
                    <>
                        {feedback}
                        {!noKinds && <div style={{ marginTop: 14 }}>
                            <button type="button" onClick={() => openForm(s)} style={GHOST}>{s.docExpiry && updates !== 'cr' ? t('جدّد التوثيق', 'Renew verification') : UPDATE}</button>
                        </div>}
                    </>
                )}
            </section>
        );
    }

    // ── ❌ لم يُقبل ──
    if (s && status === 'rejected') {
        const r = rejectReason(s.rejectCode);
        return (
            <section id={CARD_ID} style={box('#dc2626')}>
                <div style={H}>❌ {t('لم نستطع توثيق متجرك', 'We could not verify your store')}</div>
                <div style={P}>
                    {r ? t(r.merchantAr, r.merchantEn) : t('لم تُذكر لنا تفاصيل أكثر من ذلك.', 'No further detail was recorded.')}
                </div>
                {s.adminNote && <div style={QUOTE}>{t('ملاحظة المراجع:', 'Reviewer’s note:')} {s.adminNote}</div>}
                <div style={{ ...P, marginTop: 8 }}>
                    {t('صحّح ما سبق وأرسل من جديد — وبياناتك السابقة محفوظة لك في النموذج.',
                        'Fix the above and send again — your previous entries are pre-filled in the form.')}
                </div>
                {open ? form : again(t('أرسل من جديد', 'Send again'))}
            </section>
        );
    }

    // ── ⌛ انتهت الصلاحية ──
    if (s && status === 'expired') {
        return (
            <section id={CARD_ID} style={box('#f59e0b')}>
                <div style={H}>⌛ {t('انتهت صلاحية توثيقك', 'Your verification has expired')}</div>
                <div style={P}>
                    {s.docExpiry
                        ? t(`انتهت وثيقتك في ${fmtDate(s.docExpiry, true)}، فتوقّفت علامة «موثّق» على متجرك.`,
                            `Your document expired on ${fmtDate(s.docExpiry, false)}, so the “verified” badge is paused.`)
                        : t('انتهت صلاحية وثيقتك، فتوقّفت علامة «موثّق» على متجرك.', 'Your document expired, so the “verified” badge is paused.')}{' '}
                    {t('أرسل وثيقتك المجدَّدة ويعود التوثيق.', 'Send your renewed document and it comes back.')}
                </div>
                {open ? form : again(t('جدّد التوثيق', 'Renew verification'))}
            </section>
        );
    }

    // ── 🚫 سُحب التوثيق — قرارُ إدارة: يُقال سببُه، وطريقُ العودة طلبٌ جديدٌ تراجعه الإدارة ──
    // 🪤 v17.35: كانت هذه البطاقةُ بلا نموذج («الطريقُ محادثةٌ معنا») ولم يكن للأدمن زرُّ سحبٍ
    //    أصلاً — فلمّا صار السحبُ ممكناً صارت طريقاً مسدوداً: لا التاجرُ يُرسل ولا الأدمنُ يُعيد.
    //    والقاعدةُ تقبل طلباً جديداً بعد السحب، والمراجعُ يرى على الطلب أن توثيقَه سُحب ولماذا.
    if (s && status === 'revoked') {
        const r = rejectReason(s.rejectCode);
        return (
            <section id={CARD_ID} style={box('#dc2626')}>
                <div style={H}>🚫 {t('سُحب توثيق متجرك', 'Your store’s verification was revoked')}</div>
                <div style={P}>
                    {s.adminNote || (r ? t(r.merchantAr, r.merchantEn) : t('لم تُذكر لنا تفاصيل أكثر من ذلك.', 'No further detail was recorded.'))}
                </div>
                <div style={{ ...P, marginTop: 6 }}>
                    {t('إن كان في الأمر لبس فراسل الإدارة وسنراجعه معك. ولك أن ترسل طلب توثيقٍ جديداً بوثيقتك الصحيحة فنراجعه.',
                        'If this is a misunderstanding, message us and we will review it with you. You can also send a new verification request with the correct document and we will review it.')}
                </div>
                {open ? form : (
                    <div style={{ marginTop: 14, display: 'flex', gap: 10, flexWrap: 'wrap' }}>
                        <button type="button" onClick={() => openForm(s)} style={btn(GO)}>
                            {t('أرسل طلب توثيق جديد', 'Send a new verification request')}
                        </button>
                        <button type="button" onClick={() => history.push('/complaints')} style={btn('#dc2626')}>
                            {t('تواصل مع الإدارة', 'Contact support')}
                        </button>
                    </div>
                )}
            </section>
        );
    }

    // ── 🪪 لا توثيق بعد (ويشمل المسحوب والمُستبدَل: الطريق أمامه النموذج) ──
    return (
        <section id={CARD_ID} style={box('#f59e0b')}>
            <div style={H}>🪪 {t('وثّق متجرك', 'Verify your store')}</div>
            <div style={P}>
                {t('التوثيق يعني أن تاكي تأكّدت أن خلف هذا المتجر جهةً حقيقية باسمٍ مسجَّل. المشتري يرى ذلك على صفحتك، وهو أكثر ما يطمئنه قبل أن يدفع لمتجرٍ لم يشترِ منه من قبل.',
                    'Verification means TAKI has confirmed that a real, registered party stands behind this store. Buyers see that on your page, and it is what reassures them most before paying a store they have never bought from.')}
            </div>
            {mode === 'required' && (
                <div style={TINT}>
                    {t('⚠️ نشرُ عرضٍ جديد صار يحتاج توثيقاً. وعروضك المنشورة الآن لا تُمسّ — تبقى تعمل كما هي.',
                        '⚠️ Publishing a new deal now requires verification. Your already-published deals are untouched and keep running.')}
                </div>
            )}
            {form}
        </section>
    );
};

export default VerificationCard;
