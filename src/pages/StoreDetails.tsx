import React, { useMemo, useState, useEffect, useRef } from 'react';
import { useParams, useHistory, useLocation } from 'react-router-dom';
import BottomNav from '../components/BottomNav';
import StorePolicies from '../components/StorePolicies';
import DealCard from '../components/DealCard';
import { MyStoreRatings } from '../components/MyStoreRatings';
import { geoName, getCity, getStore } from '../data/mock';
import { useApp } from '../context/AppContext';
import SearchField from '../components/SearchField';
import useListSearch from '../hooks/useListSearch';
import { SellerTopBar } from '../components/SellerTopBar';
import { userRepository, mapPublicSellerRow } from '../repositories/userRepository';
import type { UserProfile } from '../services/authService';
import { branchRepository, StoreBranch } from '../repositories/branchRepository';
import { storeDoor, storeOf, useStorePage } from '../hooks/useStorePage';
import { useStoreDeals } from '../hooks/useStoreDeals';
import LoadFailed from '../components/LoadFailed';
import { dealService } from '../services/dealService';
import ReportDialog from '../components/ReportDialog';
import { blockService } from '../services/blockService';
import VerifiedBadge from '../components/VerifiedBadge';
import { notifySetupGapsChanged } from '../components/seller/SetupPath';
import { ShopHoursCard } from '../components/DealHours';
import { getLovedBadge, waLink, withTimeout } from '../utils/helpers';
import { telHref } from '../utils/telHref';
import { shownName } from '../utils/pageLang';
import { toLatinDigits } from '../../shared/phone';
import { priceClaimGuard } from '../utils/priceClaim';
import { contactEraseConfirm, CONTACT_INVALID_TEXT, STORE_BIO_LABEL, storeCardFailText } from '../utils/accountEdit';
import { contactEdit, contactInput, PROFILE_WRITE_TIMEOUT_MS, ProfileWriteError, saveStoreVat } from '../repositories/profileWrite';
import { authService } from '../services/authService';
import { isValidSaudiVat, vatDigits } from '../utils/saudiVat';
import { useStoreTaxFields } from '../hooks/useStoreTaxFields';
import { savedCard, useStoreCardFields } from '../hooks/useStoreCardFields';
import { crByVerificationText } from '../utils/publishError';
import StoreBranchRow from '../components/store/StoreBranchRow';
import { useStoreDealActions } from '../hooks/useStoreDealActions';
import { lazyBoundary } from '../utils/lazyBoundary';
import { CAP_UNKNOWN, outOf } from '../utils/locationCapText';
import { AVATAR } from '../utils/imageCompression';
import { placeLink, directionsLink, coordsOf } from '../utils/mapLinks';
import { applyPageSeo, applyJsonLd, storeJsonLd, storePageSeo, breadcrumbJsonLd } from '../utils/seo';
import { isDealSoldOut } from '../utils/dealAvailability';
import { useBandSurface } from '../utils/statusBand';

// v13.66 — خريطة فروع المتجر تُحمَّل عند الطلب فقط: مكتبة الخرائط ثقيلة ولا
// داعي لتحميلها مع كل فتح لصفحة متجر، فأغلب الزوار لا يضغطون الزرّ.
const StoreBranchesMap = lazyBoundary(() => import('../components/StoreBranchesMap'));

const StoreDetails: React.FC = () => {
    const { id } = useParams<{ id: string }>();
    const history = useHistory();
    const bandRef = useBandSurface();   // v17.30 — لوحُ شريط الحالة يرسم طلاءَ الرأس
    const { deals, language, user, effectiveUserType, followedMerchants, setFollowMerchant, blockedMerchants, setBlockMerchant, storeProfiles, updateStoreProfile, updateProfile, ensureStoreProfiles, customAlert, customConfirm, addReply, platformSettings } = useApp();

    const page = useStorePage(id);      // بطاقتُه وفروعُه وعددُ متابعيه: نداءٌ واحد (v16.20)
    const loaded = useStoreDeals(id);   // عروضُ هذا المتجر كلُّها: القائمةُ المشتركة قد لا تحويها
    const isRTL = language === 'ar';
    const isFollowed = followedMerchants.includes(id);
    const isBlocked = blockedMerchants.includes(id);
    // صاحب هذه الصفحة يشاهدها الآن (يفتحها من «صفحتي» في البار السفلي).
    const isOwner = !!user?.id && user.id === id;
    const [showReport, setShowReport] = useState(false);

    // v13.80 — دليل المتاجر مسقوف عند الفتح، فمتجر خارج الصفحة الأولى يُفتح
    // برابط مباشر كان سيظهر بلا اسم ولا شعار. نطلب ملفه بمعرّفه فور الدخول.
    useEffect(() => { if (id) ensureStoreProfiles([id]); }, [id, ensureStoreProfiles]);

    // الدليلُ العامّ قد لا يصله هذا المتجر (انقطاعٌ عند الفتح)، وبطاقتُه نفسُها في حمولة الصفحة. وإلّا قيل «لم يحدّد ساعات عمل» لمن حدّدها.
    const publicRow = page.store?.id === id ? page.store : null;
    const profile: Partial<UserProfile> = useMemo(() => storeProfiles[id] || (publicRow ? mapPublicSellerRow(publicRow) : {}), [storeProfiles, id, publicRow]);
    /**
     * v16.52 — رقمُ المتجر الموحّد: ما يرتدّ إليه أيُّ فرعٍ بلا رقمٍ خاصّ، وما تعرضه بطاقةُ التواصل أسفل
     * الصفحة والمحرّرُ — فلا رقمان مختلفان في شاشةٍ واحدة.
     * 🔴 v17.32 — رقمُ التواصل العامّ وحده، بلا ارتدادٍ إلى `phone` (جوّال الدخول الخاصّ): الزائرُ لا يصله
     *    أصلاً (`sellers_public` بلا `phone`)، وصاحبُ المتجر كان يراه زرَّ اتّصالٍ في «صفحتي» لا يراه زبونٌ
     *    واحد، والمحرّرُ يُفتح عليه فيظنّه رقمَ تواصله المحفوظ. («صفحتي» مرآةُ ما يراه الزبون — v13.74.)
     */
    const storeContactPhone = String((profile as any)?.contactPhone || '');

    const [isEditingStore, setIsEditingStore] = useState(false);
    // v13.61 (طلب ناصر): مواقع المتجر على الصفحة العامة — التاجر يختار أيّها
    // يظهر، والقاعدة تفرض حدّ باقته (لا الواجهة). الزائر يرى المعروض فقط.
    const [branches, setBranches] = useState<StoreBranch[]>([]);
    const [branchBusy, setBranchBusy] = useState<string | null>(null);
    const [branchMsg, setBranchMsg] = useState<string>('');
    // v13.74 — وضع «تغيير المواقع الظاهرة» لصاحب المتجر: مطويّ افتراضياً فلا
    // تظهر المواقع خارج الباقة على صفحته إلا حين يطلب تبديلها بنفسه.
    const [managingBranches, setManagingBranches] = useState(false);
    // v14.74 — تحرير بطاقة الموقع (الاسم + العنوان) داخل وضع الإدارة.
    // 🪤 المسوّدة تُفتح **من الصفّ لحظة الضغط** لا عند التحميل: قائمة الفروع
    //    تُعاد جلبها، فمسوّدةٌ مُهيّأة مبكراً تدهس ما وصل بعدها (نفس درس
    //    `useState(defaultBio)` في v14.72).
    const [editingBranchId, setEditingBranchId] = useState<string | null>(null);
    const [branchDraft, setBranchDraft] = useState<{ nameAr: string; address: string; phone: string }>({ nameAr: '', address: '', phone: '' });
    // v13.66 — خريطة «اعرض كل المواقع» داخل التطبيق (بدل بحث قوقل بالاسم).
    const [showBranchMap, setShowBranchMap] = useState(false);
    /** عددُ المتابعين لهذا المتجر. `missed`: تعذّر آخرُ سؤالٍ عنه، فيُسأل حين يعود الإنترنت، ويبقى ما عُرف قبله (v17.54). */
    const [followers, setFollowers] = useState<{ of?: string; n: number | null; missed: boolean }>({ n: null, missed: false });
    const [countTurn, setCountTurn] = useState(0);
    const followerCount = followers.of === id ? followers.n : null;
    const avatarInputRef = useRef<HTMLInputElement>(null);

    /**
     * 🔴 v17.24 — شارةُ «👥» تُقاس **بعد** أن تلتزم كتابةُ المتابعة.
     * كان هذا الأثرُ معلَّقاً على `[id, isFollowed]`، و`isFollowed` ينقلب
     * **تفاؤلياً** قبل أن يصل الحفظُ إلى القاعدة، والجوابُ مخزَّنٌ دقيقةً أصلاً
     * — فبقي الرقمُ القديم حتى تُفتح الصفحةُ بعد دقيقة.
     * (قِيس بالتنفيذ: حجزُ ٥ ⇐ الخادمُ ٦ ⇐ القراءةُ ٥؛ والقراءةُ عند الانقلاب ٥.)
     * ⇒ من يكتب يُسلّم وعدَ كتابته هنا، والأثرُ ينتظره ثمّ يُبطل ثمّ يسأل
     *   (`followerCountAfter`). ونقضُ الأثر يُسقط قراءةَ الفتح إن عادت متأخّرةً،
     *   فلا تكتب الرقمَ القديم فوق الجديد.
     * 🪤 والوعدُ موسومٌ بمتجره: كتابةٌ تُحسم بعد الانتقال إلى متجرٍ آخر لا تضع
     *    رقمَها على صفحته.
     */
    const [followWrite, setFollowWrite] = useState<{ store: string; done: Promise<unknown> } | null>(null);
    useEffect(() => {
        let cancelled = false;
        const after = followWrite?.store === id ? followWrite.done : null;
        const read: Promise<number | null> = after
            ? userRepository.followerCountAfter(id, after)
            : userRepository.getFollowerCount(id);
        void read.then((c) => { if (!cancelled) setFollowers((was) => ({ of: id, n: c ?? (was.of === id ? was.n : null), missed: c === null })); });
        return () => { cancelled = true; };
    }, [id, followWrite, page.failed, countTurn]);
    useEffect(() => {
        if (!followers.missed) return;
        const ask = () => setCountTurn((n) => n + 1);
        window.addEventListener('online', ask);
        return () => window.removeEventListener('online', ask);
    }, [followers]);

    // v12.38 — «المحلل الذكي»: سجّل زيارة صفحة المتجر (مرة لكل متجر في الجلسة؛
    // القاعدة تمنع التكرار خلال ٣٠ دقيقة أيضاً). صامتة تماماً ولا تعطل شيئاً،
    // ولا تُحسب زيارة صاحب المتجر لصفحته.
    useEffect(() => {
        if (!id || user?.id === id) return;
        try {
            const key = `taki_sv_${id}`;
            if (sessionStorage.getItem(key)) return;
            sessionStorage.setItem(key, '1');
        } catch { /* private mode — still track */ }
        import('../services/supabaseClient')
            .then(({ supabase }) => supabase.rpc('track_store_view', { p_store_id: id }))
            .catch(() => { /* best-effort */ });
    }, [id, user?.id]);

    const [editPhone, setEditPhone] = useState(storeContactPhone);
    // v17.32 — ما فُتح به المحرّر: الرقمُ يُكتب إن غيّره التاجرُ عنه، لا إن خالف ملفّاً وصل بعد الفتح.
    const editPhoneBase = useRef('');
    // v17.32 (VS-CONTACT-NO-REFILL) — وما يصل بعد الفتح (ملفُّ المتجر في الطريق) يملأ الحقلَ الذي لم يمسّه التاجرُ هو وأساسَه، كالنبذة والعنوان
    //    (`useStoreCardFields`)، ولا يمسّ ما كتبه. كان يبقى فارغاً ورقمُه ظاهرٌ على صفحته.
    useEffect(() => {
        if (editPhone === editPhoneBase.current && editPhone !== storeContactPhone) { editPhoneBase.current = storeContactPhone; setEditPhone(storeContactPhone); }
    }, [storeContactPhone, editPhone]);
    // 🔴 v17.32 — النبذةُ الافتراضيّة كلامُنا على لسان التاجر فلا تَعِد بشيء: كانت «وبأسعار مجنونة
    //    وحصرية في تاكي» (ادّعاءٌ سعريّ) و«للتواصل الجوال:» برقمٍ فارغٍ لكلّ زائر (`sellers_public`
    //    لا تحمل `phone`). والرقمُ نفسُ رقم بطاقة التواصل أسفل الصفحة.
    // v17.32 (AUD-CONTACT-2) — والرقمُ معزولُ الاتّجاه (U+2066 … U+2069): «+971…» في سطرٍ عربيّ كانت تُرسم «971…+».
    const defaultBio = profile.bio ? profile.bio : (isRTL
        ? 'تصفّح عروض هذا المتجر واحجز ما يناسبك.' + (storeContactPhone ? `\n\nللتواصل: \u2066${storeContactPhone}\u2069` : '')
        : 'Browse this store’s deals and book what suits you.' + (storeContactPhone ? `\n\nContact: \u2066${storeContactPhone}\u2069` : ''));
    // 🔴 v14.72 — كان `useState(defaultBio)`: أي أن مربّع التحرير يُولَد محشوّاً
    // بالنصّ التسويقي الجاهز حين لا نبذةَ للمتجر — أو حين لم يصل ملفُّ المتجر
    // بعد (وهو الشائع: `ensureStoreProfiles` غير متزامنة). فالنتيجتان:
    //   • تاجرٌ بلا نبذة يفتح التحرير ويحفظ ⇒ تُكتب له نبذةٌ لم يكتبها.
    //   • وتاجرٌ **له** نبذة يفتح التحرير قبل وصول ملفّه ⇒ الحفظ **يدهس
    //     نبذته** بالنصّ الجاهز. فقدُ بيانات، لا تجميل.
    // الآن: المربّع يبدأ بما كتبه هو فعلاً (أو فارغاً)، ويُزامَن عند كل فتح؛
    // و`defaultBio` تبقى للعرض وحده.
    /**
     * 🔴 v16.20 — صفُّ المالك من حمولة الصفحة (`page` أعلاه).
     * وكان هنا `userRepository.findById(id)` ⇒ `users?select=*`، وقِيس أنها
     * تعود **`[]` لكلّ زائر** (RLS تحصر `users` في صفّك أو الأدمن) — جولةُ
     * شبكةٍ كاملةٌ في كلّ فتحةٍ بلا بايتٍ مفيد. الآن `owner` يأتي داخل
     * الحمولة، وRLS تحكمه كما كانت تماماً: صفُّ المالك له، و`null` للزائر.
     */
    // v13.94 — SEO لصفحة المتجر: LocalBusiness يخدم البحث المحلّي («أفضل عروض
    // <المتجر> في <المدينة>») وهو أقرب ما يقتبسه جوجل في نتائج الخرائط.
    // 🪤 المدينةُ من فروعه المعروضة (إن كانت واحدة): الدليلُ العامّ بلا عمود مدينة، فلم تُكتب في الوصف قطّ حتى v17.41.
    const cityIds = [...new Set(page.branches.map(b => b.cityId || ''))];
    const seoCity = cityIds.length === 1 ? geoName(getCity(cityIds[0]), language) : '';
    useEffect(() => {
        const name = (profile as any)?.shop || (profile as any)?.name;
        if (!id || !name) return;
        const p = profile as any;
        const cleanupSeo = applyPageSeo(storePageSeo({ id, name, bio: p.bio, city: seoCity, image: p.avatar_url }, isRTL), isRTL);
        const cleanupBiz = applyJsonLd('store', storeJsonLd({
            id,
            shop: name,
            bio: (profile as any)?.bio,
            avatarUrl: (profile as any)?.avatar_url,
            city: seoCity,
            lat: (profile as any)?.lat,
            lng: (profile as any)?.lng,
        }));
        const cleanupCrumbs = applyJsonLd('store-crumbs', breadcrumbJsonLd([
            { name: isRTL ? 'الرئيسية' : 'Home', path: '/' },
            { name, path: `/store/${id}` },
        ]));
        return () => { cleanupSeo(); cleanupBiz(); cleanupCrumbs(); };
    }, [id, profile, seoCity, isRTL]);
    // 🔴 v17.32 (AUD-STORECARD-2) — النبذةُ والعنوانُ في `useStoreCardFields`: يُرسل منهما ما غيّره التاجرُ وحده. والعنوانُ
    //    يُعرف من صفّ صاحب هذه الصفحة في الحمولة وحدها (الدليلُ العامّ بلا عنوان) — وما لم يُعرف فمقفلٌ لا يُرسل.
    const storedAddress = page.owner && page.owner.id === id ? (page.owner.address || '') : null;
    const card = useStoreCardFields({ bio: profile.bio || '', address: storedAddress });
    // v17.32 (SCR-4) — النبذةُ التي فُتح بها المحرّر: فحصُ الادّعاء السعريّ لما غيّره التاجرُ وحده، كمشغّل القاعدة
    //    (`tr_guard_store_price_claim` يفحصها حين تتغيّر — قاعدةُ «سجين» في v16.92). نبذةٌ قديمةٌ لم يمسّها كانت تمنعه
    //    من حفظ رقمه الضريبيّ أو رقم التواصل حتى يُعيد كتابتها.
    const { bio: editBio, setBio: setEditBio, bioBase: editBioBase } = card;
    // v13.35 — الرقمُ الضريبيّ · v13.37 — والسجلُّ التجاريّ (للعرض وحده). يُقرآن عند كلّ فتحٍ للمحرّر، والرقمُ
    // يُكتب إن غيّره التاجرُ عمّا فُتح عليه وحده — القواعدُ وأسبابُها في `useStoreTaxFields`.
    const tax = useStoreTaxFields(id);
    /** v17.56 — إلى بطاقة التوثيق ونموذجُها مفتوح. ومن كتب في المحرّر ولم يحفظ يُسأل: الصفحةُ تُغلق وما كتبه يضيع. */
    const toRegisterUpdate = async () => {
        const vat = tax.base.current !== null && tax.vat.trim() !== tax.base.current;
        const unsaved = vat || !!card.args() || contactEdit(editPhoneBase.current, editPhone).kind !== 'unchanged';
        if (unsaved && !(await customConfirm(isRTL
            ? 'لم تحفظ ما كتبته في هذه الصفحة بعد، وسيضيع إن انتقلت الآن. هل تنتقل إلى تحديث السجل التجاري؟'
            : 'What you typed on this page is not saved yet and will be lost if you leave now. Go to the commercial registration update?'))) return;
        history.push('/seller?register=update');
    };
    const [profileSaving, setProfileSaving] = useState(false);
    /**
     * 🔴 v17.32 (SCR-1 · STA-1) — جلسةُ المحرّر وصاحبُه. كلُّ فتحٍ وإغلاقٍ جلسةٌ جديدة (`editSession`)، وما يكتبه الحفظُ
     *    بعد كلّ `await` لا يُكتب إلّا وجلستُه باقيةٌ وصاحبُ الصفحة هو الحسابُ المسجَّل الآن:
     *    · حفظٌ طويلٌ يُغلَق المحرّرُ ويُفتح أثناءه كان يُكمل فيكتب أساسَي الفتح الجديد بما حفظه قبله — فيُمحى الرقمُ
     *      الضريبيّ بالحفظ التالي أو يرجع رقمُ التواصل (قِيس بالكود الحقيقيّ). والزرُّ الآن لا يُغلِق ولا يَفتح أثناء الحفظ.
     *    · وتبويبٌ آخر يخرج ويدخل بحسابٍ آخر والمحرّرُ مفتوح (يتبدّل الحسابُ هنا في مكانه): كان ما كُتب لمتجرٍ يُحفظ في
     *      صفّ الحساب الآخر — رقمُ التواصل والنبذةُ والعنوان. الآن يُغلَق المحرّرُ ويتوقّف الحفظُ الجاري.
     *    🪤 والهويّةُ من ذاكرة الجلسة (`authService.getUser()`، يكتبها مستمعُ الدخول لحظةَ الحدث) لا من حالة الشاشة —
     *       تلك تتبعها بعد الرسم. ويبقى شقٌّ ضيّق: `merchant_set_store_card` تكتب لصاحب التوكن لحظةَ الإرسال.
     */
    const editSession = useRef(0);
    const savingRef = useRef(false);
    const ownerNow = (): boolean => !!id && (authService.getUser()?.id ?? user?.id) === id;
    const closeStoreEditor = () => { editSession.current++; setIsEditingStore(false); };
    useEffect(() => {
        if (!isOwner) { editSession.current++; setIsEditingStore(false); }
    }, [isOwner]);
    /**
     * يفتح المحرّرَ على ما هو محفوظٌ فعلاً — مسارٌ واحدٌ للزرّ ولخطوة مسار الإعداد (`?edit=1`).
     * 🪤 كانا نسختين، وانحرفتا مرّتين: أسقطت إحداهما `store.address` (v14.72c)، ثمّ فُتح المحرّرُ على جوّال
     *    الدخول في الاثنتين معاً (v17.32).
     * 🔴 v17.32 (STORE-EDIT1-REOPEN) — وكلُّ فتحٍ يُحسب فتحَ `?edit=1`: تاجرٌ فتحه بيده وحمولتُه في الطريق وكتب، فلمّا وصلت أعاد
     *    الأثرُ فتحَه فوق ما كتب (النبذة · رقم التواصل · الرقم الضريبيّ) — والحفظُ بعدها لا يُرسل شيئاً ويقول «تم حفظ التعديلات».
     */
    const openedFromPath = useRef(false);
    const openStoreEditor = () => {
        if (savingRef.current || !ownerNow()) return;
        openedFromPath.current = true;
        editSession.current++;
        card.open();
        editPhoneBase.current = storeContactPhone;
        setEditPhone(storeContactPhone);
        tax.load();
        setIsEditingStore(true);
    };
    // v14.72c — القدوم من خطوة «بطاقة المتجر» في مسار الإعداد: يُفتح المحرّر
    // فوراً ويُمرَّر إليه ما هو محفوظ فعلاً. 🪤 يُنتظر وصول ملفّ المتجر أوّلاً
    // (`profile.id`) وإلا فُتح المحرّر على حقولٍ فارغة ثم حفظها التاجر فوقها.
    const search = useLocation().search;
    useEffect(() => {
        if (openedFromPath.current) return;
        if (!user?.id || user.id !== id) return;
        if (new URLSearchParams(search).get('edit') !== '1') return;
        if (!profile || !(profile as any).id) return;   // الملفّ لم يصل بعد
        // v17.32 (AUD-STORECARD-2) — والحمولةُ كذلك: العنوانُ فيها وحدها، فالفتحُ قبلها كان يُفتح على بديلٍ فارغ.
        // 🪤 وبعد الانتقال من متجرٍ آخر في الشاشة نفسِها يجري الأثرُ على رسمٍ ما زالت فيه حمولةُ ذاك (`ready`) فيُفتح قبل حمولة
        //    هذا: والعنوانُ مقفلٌ «يُحمَّل» (`page.owner.id === id`) حتى تصل، ثمّ يُملأ لأنه لم يُمسّ (`staleNav` في الاختبار).
        if (!page.ready) return;
        openedFromPath.current = true;
        openStoreEditor();
        // `openStoreEditor` تُبنى في كلّ رسم فإضافتُها تُعيد الأثرَ مع كلّ رسم — والعلَمُ وحده يمنع الفتحَ الثاني.
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [search, user?.id, id, profile, page.ready]);
    const [isUploading, setIsUploading] = useState(false);
    const [viewTab, setViewTab] = useState<'active' | 'past' | 'reviews'>('active');
    // FB-style inline reply state for the Reviews tab — same pattern as
    // SellerDashboard/DealDetails. activeReplyId selects which review is in
    // compose/edit mode; replyDrafts keeps per-rating text so blurring or
    // re-opening the composer doesn't lose work.
    const [activeReplyId, setActiveReplyId] = useState<string | null>(null);
    const [replyDrafts, setReplyDrafts] = useState<Record<string, string>>({});

    const toggleFollow = async () => {
        const following = !isFollowed;
        const write = setFollowMerchant(id, following);
        setFollowWrite({ store: id, done: write });
        // 🔴 v17.32 — البشارةُ بعد الحفظ لا قبله: كانت تظهر والحفظُ يسقط. والفشلُ يقوله السياقُ بسببه.
        if (await write && following) {
             customAlert(isRTL ? 'سيصلك تنبيه بأحدث عروض هذا المحل 🔔' : 'You will be notified of new deals from this store 🔔');
        }
    };

    /**
     * v15.80 — الحجبُ يَحجب. وكان هذا الزرُّ يكتب `users.blocked_merchants`
     * وحدها: مصفوفةٌ تقرؤها دوالُّ التصفية، **ولا تقرؤها أيُّ دالّةٍ تكتب
     * رسالة** ⇒ المتجرُ «المحظور» يبقى يُراسلك ويصلك إشعارُه. والمصدرُ الآن
     * `user_blocks` ويُفرَض بمشغّلٍ على جدول الرسائل نفسِه.
     * 🪤 ونداءُ `setBlockMerchant` يبقى **بعد** نجاح القاعدة: هو من يُحدّث
     *    حالةَ الواجهة فتُصفّى الخلاصةُ فوراً بلا إعادة تحميل.
     * 🪤 ولا يُخبر المتجرُ بالحجب — لا إشعارٌ ولا وسم — وإلّا صار الحجبُ
     *    دعوةً للانتقام.
     */
    const toggleBlock = async () => {
        if (!user?.id) {
            customAlert(isRTL ? 'سجّل الدخول أولاً لحظر متجر.' : 'Sign in first to block a store.');
            return;
        }
        if (!isBlocked) {
            const ok = await customConfirm(isRTL
                ? `حظر هذا المتجر؟ لن تظهر لك عروضه في الرئيسية ولا في «حولي»، ولن تصلك أي تنبيهات منه — حتى لو طابقت تنبيهك الذكي — ولن تتبادلا رسائل على المحادثة.\n\nولا يُلغى طلبٌ قائم: على طلبٍ جارٍ مدفوعٍ${platformSettings?.deliveryEnabled ? ' أو توصيلٍ' : ''} تبقى رسائلُ تنسيقٍ محدودة حتى يُغلق الطلب، وإن لم ترد الطلبَ فألغِه من «طلباتي».\n\nولا يُخبر المتجرُ بذلك، ويمكنك إلغاء الحظر في أي وقت.`
                : `Block this store? Its deals disappear from Home and Nearby, you get no alerts from it — even ones matching your smart alert — and neither of you can message the other.\n\nAn existing order is not cancelled: on an open paid${platformSettings?.deliveryEnabled ? ' or delivery' : ''} order a limited number of coordination messages still get through until the order closes. Cancel the order from My Orders if you no longer want it.\n\nThe store is not told, and you can unblock anytime.`);
            if (!ok) return;
            const r = await blockService.block(user.id, id);
            if (!r.ok) {
                customAlert('⚠️ ' + (isRTL ? 'تعذّر الحظر — أعد المحاولة.' : 'Could not block — try again.'));
                return;
            }
            const write = setBlockMerchant(id, true);
            // v17.24 — الحجبُ يُسقط المتابعة (هنا وفي مشغّل المرآة على القاعدة)،
            // فتُقاس الشارةُ بعد حفظه كما بعد إلغاء المتابعة تماماً.
            if (isFollowed) setFollowWrite({ store: id, done: write });
            await write;
            customAlert(isRTL
                ? '🚫 تم حظر المتجر. لن تظهر لك عروضه ولا تنبيهاته، ولن تتبادلا رسائل.'
                : '🚫 Store blocked. Its deals and alerts are hidden, and messages are closed.');
        } else {
            const r = await blockService.unblock(user.id, id);
            if (!r.ok) {
                customAlert('⚠️ ' + (isRTL ? 'تعذّر إلغاء الحظر — أعد المحاولة.' : 'Could not unblock — try again.'));
                return;
            }
            await setBlockMerchant(id, false);
            customAlert(isRTL ? '✅ تم إلغاء حظر المتجر.' : '✅ Store unblocked.');
        }
    };

    /* v13.74 (بلاغ ناصر: «أنا في حساب N15 ويظهر لي تمتومي») — لا تداخل بين
     * حسابين إطلاقاً: الحساب واحد، اسم صاحبه «تمتومي» واسم متجره «N15».
     * الرسم المبدئي كان يقرأ `user.name || user.shop` (اسم الشخص أولاً) بينما
     * القراءة من القاعدة تقرأ `shop || name` (اسم المتجر أولاً) — فيظهر الاسمان
     * بالتناوب. وكان الأثر يُعيد ضبط المتجر كلما تغيّرت `deals` (وهي تتغيّر مع
     * كل ترقيم/realtime/ingest)، فيعود اسم الشخص إلى العنوان بعد كل تنقّل.
     *
     * الآن: الرسم المبدئي **يُحسب أثناء الرسم** لا في أثر جانبي، بنفس ترتيب
     * القاعدة؛ وردّ الشبكة لا يُعرض إلا إذا كان لهذا المُعرّف بعينه — فلا يمكن
     * لمتجر سابق أن يكتب فوق المتجر الحالي مهما تأخّر ردّه. */
    const localStore = useMemo(() => {
        if (!id) return null;
        const mock = getStore(id);
        if (mock) return mock as any;
        if (user?.id === id) {
            return {
                id,
                name: (user as any).shop || user.name || (isRTL ? 'متجر جديد' : 'New store'),
                rating: 5,
                lat: (user as any).lat ?? 0,
                lng: (user as any).lng ?? 0,
                googleMapsLink: (user as any).googleMapsLink || '',
                // v13.11 — نتركه فارغاً ليتكفّل منطق العرض بإظهار الموقع المحفوظ.
                address: (user as any).address || ''
            } as any;
        }
        const inferDeal = deals.find(d => d.storeId === id);
        if (inferDeal && (!page.ready || page.failed)) {      // أجاب الخادم: متجرٌ لا يُعرض للناس (موقوف) لا يُركَّب من عروضه
            return {
                id,
                name: inferDeal.shopName || (isRTL ? 'متجر غير معروف' : 'Unknown store'),
                rating: 5,
                lat: 0,
                lng: 0,
                googleMapsLink: '',
                address: ''
            } as any;
        }
        return null;
    }, [id, user, deals, isRTL, page.ready, page.failed]);

    // v17.32 (AUD-STORECARD-2) — الحمولةُ (`page`، v16.20) تُطلب أعلاه: حقلُ العنوان في المحرّر يقرأ صفَّ صاحبها.
    const fetchedStore = React.useMemo(() => storeOf(page, id, isRTL), [page.owner, page.store, id, isRTL]);
    const store = fetchedStore ?? localStore;
    const door = store ? 'open' : storeDoor(page, loaded.state);

    const handleSaveProfile = async () => {
        if (savingRef.current || !ownerNow()) return;
        // 🪤 v14.73d — `address` و`bio` كاتبُهما الوحيد `merchant_set_store_card` (أدناه).
        // 🔴 v17.32 — ورقمُ التواصل يُكتب بالحقل ويُنتظر: كان يمرّ بكاتبٍ يكتب الملفَّ كلَّه بلا
        //    انتظار فيسقط بصمت لكلّ تاجر، ومعه `phone` — رقمُ الدخول، وتغييرُه لبطاقة الحساب
        //    وحدها بعد إعادة تحقّق. ولا يُكتب إلّا إن غيّره التاجرُ عمّا فُتح به المحرّر: ملفٌّ يصل بعد
        //    الفتح ليس تغييراً منه، ومقارنتُه به كانت تمحو رقمَه بالفراغ الذي فُتح عليه الحقل.
        // 🔴 v17.32 — وكلُّ فحصٍ قبل أوّل كتابة: كان رقمٌ ضريبيٌّ يُحفظ ثمّ يُرفض ما بعده، فيُقال «لم يُحفظ» عن نصف حفظ.
        // 🔴 v17.32 — نبذةٌ فيها ادّعاءٌ سعريّ يُسمّى حقلُها هنا قبل الإرسال، ورفضُ القاعدة لها بسببه (`storeCardFailText`).
        // 🔴 v17.32 (AUD-STORECARD-2) — من النبذة والعنوان ما غيّره التاجرُ وحده (`null`: تُبقيه القاعدة)، و`null` كلُّه: لا تغيير.
        const cardArgs = card.args();
        const bioClaim = editBio !== editBioBase.current
            && priceClaimGuard([{ label: STORE_BIO_LABEL[isRTL ? 0 : 1], value: editBio }], isRTL);
        if (bioClaim) { customAlert(bioClaim); return; }
        // 🔴 v17.32 — الرقمُ الضريبيّ بالكاتب الموحّد (`saveStoreVat`) وإن غيّره التاجرُ وحده — انظر `useStoreTaxFields`.
        //    كان `upsert` ملفوفاً بـ`catch` فارغ: يرفضه حارسُ الاشتراك لكلّ تاجر (42501) والشاشةُ تقول «تم الحفظ».
        const vatBase = tax.base.current;
        const vatNext = tax.vat.trim();
        const vatChanged = vatBase !== null && vatNext !== vatBase;
        if (vatChanged && vatNext && !isValidSaudiVat(vatNext)) {
            customAlert(isRTL ? '⚠️ الرقم الضريبي غير صحيح — صحّحه أو اتركه فارغاً.' : '⚠️ Invalid VAT number — correct it or leave it empty.');
            return;
        }
        // 🔴 v17.32 (SCR-3) — رقمٌ واحدٌ كاملٌ يُطلب (`contactEdit(…).valid`)، والجوّالُ السعوديّ يُحفظ `05…` أيّاً كانت كتابتُه.
        const phone = contactEdit(editPhoneBase.current, editPhone);
        if (!phone.valid) { customAlert('⚠️ ' + CONTACT_INVALID_TEXT[isRTL ? 0 : 1]); return; }
        const session = editSession.current;
        const live = (): boolean => editSession.current === session && ownerNow();
        savingRef.current = true;
        setProfileSaving(true);
        try {
            // 🔴 v17.32 (SCR-2) — محوُ رقمٍ قائمٍ يُسأل عنه أوّلاً بنصّ «حسابي» نفسِه: كان «حفظ البيانات» يمحوه بلا كلمة.
            if (phone.kind === 'erase' && !(await customConfirm(contactEraseConfirm(platformSettings)[isRTL ? 0 : 1]))) return;
            const failed: string[] = [];
            let switched = false;
            /** توقّفَ الحفظ لأن الحساب تبدّل: يُقال مرّةً واحدة، ولا يُكتب بعده شيء ولو عاد الحساب. */
            const halt = (): false => {
                if (!switched) failed.push(new ProfileWriteError('account_changed').message);
                switched = true;
                return false;
            };
            /** يُكتب ما بعدها إن بقي المحرّرُ لصاحبه. */
            const go = (): boolean => !switched && (live() || halt());
            if (vatChanged && go()) {
                try {
                    await saveStoreVat(id, vatNext || null);
                    if (live()) tax.base.current = vatNext;
                    notifySetupGapsChanged();   // «حدّد وضعك الضريبي» خطوةٌ في المسار المرشد
                } catch (e: any) {
                    failed.push((isRTL ? 'الرقم الضريبي: ' : 'VAT number: ') + (e?.message || ''));
                }
            }
            if (phone.kind !== 'unchanged' && go()) {
                try {
                    await updateProfile({ contactPhone: phone.next }, id);   // ومعه ملفُّ المتجر الذي تقرؤه هذه الصفحة
                    if (live()) editPhoneBase.current = phone.next;
                } catch (e: any) {
                    if (e?.reason === 'account_changed') halt();
                    else failed.push((isRTL ? 'رقم التواصل: ' : 'Contact phone: ') + (e?.message || ''));
                }
            }
            // v14.71 — النبذة والعنوان يمرّان بالكاتب الموحَّد. قِيس على جدة: نبذةٌ
            // تُحفظ من الموقع كان البوت يُرجع «∅ لا شيء» مكانها، لأن الموقع يكتب
            // `users.bio` والبوتان يقرآن `store_profiles.bio`.
            // v17.32 (AUD-STORECARD-2) — ولا نداءَ إن لم يتغيّر منهما شيء. و`go()` أوّلاً كما كان: تبدُّلُ الحساب أثناء ما
            //    قبلها يُقال ولو لم يبقَ ما يُكتب.
            if (go() && cardArgs) {
                let cardError: unknown = null;
                let cardRow: { bio?: string | null; address?: string | null } | null = null;
                try {
                    const { supabase } = await import('../services/supabaseClient');
                    // الدالّةُ تكتب لصاحب التوكن (`auth.uid()`): يُسأل قبلها مباشرةً — `go()` أعلاه سبقه `import`.
                    if (!live()) throw new ProfileWriteError('account_changed');
                    const { data, error } = await withTimeout(Promise.resolve(supabase.rpc('merchant_set_store_card', {
                        p_bio: cardArgs.p_bio,
                        p_address: cardArgs.p_address,
                    })), PROFILE_WRITE_TIMEOUT_MS);
                    // 🔴 فخّ «الأزرار الصامتة» في CLAUDE.md: كان النداء ملفوفاً بـcatch
                    // فارغ وبلا فحص `error` — فلو فشل لرأى التاجر «✅ تم حفظ التعديلات»
                    // ولم يُحفظ شيء. كل كتابةٍ تُرجع `error` يجب فحصه.
                    cardError = error;
                    if (!error && data && typeof data === 'object') cardRow = data as typeof cardRow;
                } catch (e) { cardError = e || new Error('merchant_set_store_card threw'); }
                if ((cardError as { reason?: unknown } | null)?.reason === 'account_changed') halt();
                else {
                    const cardFail = storeCardFailText(cardError, !isRTL);
                    if (cardFail) failed.push(cardFail);
                    else {
                        card.sent(cardArgs);
                        // 🔴 v17.32 (SEG32-6) — ما حُفظ تعرضه الصفحةُ ويُفتح به المحرّرُ التالي، كما أعادته القاعدةُ بعد تطبيعها
                        //    (`taki_set_store_card`: تقليمٌ وسقفٌ والفراغُ NULL). كان يبقى ما قبله: النبذةُ حتى يصل التحديثُ
                        //    اللحظيّ، والعنوانُ أبداً (لا يصل به) — فيُرسل الحفظُ التالي القديمَ فوق الجديد بلا كلمة.
                        // v17.32 (AUD-STORECARD-2) — والصفُّ كلُّه ولو أُرسل نصفُه (هو المخزَّن: جهازٌ آخر غيّر النصفَ الآخر)، وبلا
                        //    صفٍّ فما أُرسل وحده مطبَّعاً كما تطبّعه القاعدة (`savedCard`).
                        const saved = savedCard(cardRow, cardArgs);
                        if (saved.bio !== undefined) updateStoreProfile(id, { bio: saved.bio });
                        if (saved.address !== undefined) page.patchOwner(id, { address: saved.address });
                        notifySetupGapsChanged();
                    }
                }
            }
            // ما لم يُحفظ يبقى في المحرّر المفتوح، فيُعاد بضغطة.
            if (!failed.length) closeStoreEditor();
            customAlert(failed.length ? '⚠️ ' + failed.join('\n')
                : phone.kind === 'erase'
                    ? (isRTL ? '✅ تم حفظ التعديلات، وحُذف رقم التواصل من صفحة متجرك.' : '✅ Changes saved, and the contact number was removed from your store page.')
                    : (isRTL ? '✅ تم حفظ التعديلات' : '✅ Changes saved'));
        } finally {
            savingRef.current = false;
            setProfileSaving(false);
        }
    };

    // v13.17 — «صفحتي» تُجدّد/تُفعّل العروض أيضاً، فتحتاج سقف الباقة نفسه الذي
    // تقرؤه لوحة التاجر (store_profiles.max_branches) لتوائم المواقع قبل الحفظ.
    // v16.20 — سقفُ الباقة يصل مع الحمولة؛ كان نداءً مستقلاً على `store_profiles`.
    // 🪤 ويبقى حالةً لا قيمةً مشتقّة: `prepareDealForActivation` يُعيد قراءتَه
    //    **من القاعدة لحظة الضغط** ويُحدّثه (درس v13.19) — وقيمةٌ مشتقّةٌ
    //    لا تقبل ذلك التحديث.
    const [ownerMaxLocations, setOwnerMaxLocations] = useState<number>(CAP_UNKNOWN);
    useEffect(() => {
        if (page.maxBranches && page.maxBranches > 0) setOwnerMaxLocations(page.maxBranches);
    }, [page.maxBranches]);

    // v16.20 — الفروعُ تصل مع الحمولة، والقاعدةُ هي من يفرّق بين المالك
    // والزائر (`taki_store_page`): المالكُ يرى كلَّ النشط، والزائرُ المعروضَ.
    // 🪤 ويبقى `setBranches` حالةً لأن التاجر يبدّل المعروضَ منها محلّياً.
    useEffect(() => { setBranches(page.branches); }, [page.branches]);

    /* v13.74 (أمر ناصر: «أظهر فقط موقعي المستخدم ضمن الباقة ولا تضيف الخيارات
     * الأخرى») — «صفحتي» صارت **مرآة لما يراه الزبون بالضبط**: المواقع المعروضة
     * فقط، مسقوفة بحدّ الباقة عند القراءة. فلو قلّص التاجر باقته إلى موقع واحد
     * لم يعد يرى بقية مواقعه المحفوظة مصفوفةً تحتها بعلامة «مخفي».
     * التبديل بينها لم يُحذف — انتقل خلف زرّ «تغيير المواقع الظاهرة» الذي لا
     * يظهر أصلاً إلا لصاحب المتجر وحين يكون لديه محفوظات خارج الباقة. */
    const displayedBranches = useMemo(() => {
        if (!isOwner) return branches;   // listDisplayed سقفَتها في المستودع
        // نفس ترتيب دالة المواءمة في القاعدة: الفرع الرئيسي ثم الأقدم.
        return branches
            .filter(b => b.showOnStorePage)
            .sort((a, b) => (Number(!!b.isPrimary) - Number(!!a.isPrimary))
                || String(a.createdAt || '').localeCompare(String(b.createdAt || '')))
            .slice(0, ownerMaxLocations);
    }, [branches, isOwner, ownerMaxLocations]);

    // v13.66 — الفروع التي تدخل الخريطة = عين ما تعرضه بطاقة «مواقع المتجر»
    // (مصدر واحد للاثنين حتى لا تختلف الخريطة عن القائمة أبداً).
    const mapBranches = displayedBranches;

    /** v14.74 — حفظ اسم الموقع وعنوانه. */
    const saveBranchCard = async (b: StoreBranch) => {
        setBranchBusy(b.id); setBranchMsg('');
        // 🔴 v17.32 (AUD-CONTACT-1) — الرقمُ يُرسل إن غيّره التاجرُ عمّا فُتحت عليه البطاقةُ وحده: كان يُرسل دائماً فيُفحص من
        //    جديد، فرقمٌ محفوظٌ لا يقبله فحصُ اليوم (رقمٌ موحّدٌ يبدأ بـ800) يمنع تعديلَ الاسم والعنوان. وبلا مفتاحٍ لا يمسّه المستودع.
        const phoneEdited = branchDraft.phone !== (b.phone || '');
        const res = await branchRepository.setCard(b.id, {
            nameAr: branchDraft.nameAr,
            address: branchDraft.address,
            ...(phoneEdited ? { phone: branchDraft.phone } : {}),
        }, isRTL);
        if (res.ok) {
            setBranches(prev => prev.map(x => x.id === b.id
                ? {
                    ...x,
                    nameAr: branchDraft.nameAr.trim().slice(0, 80),
                    address: branchDraft.address.trim().slice(0, 200) || null,
                    // 🪤 يُطبَّع هنا كما يُطبَّع في المستودع: لو بقيت النسخةُ المحلّية بأرقامٍ عربية لظهر الزرُّ معطوباً حتى التحديث.
                    //    v17.32 (STORE-BRANCH-MIRROR) — وإن أُرسل وحده: رقمٌ لم يُمسّ لا يكتبه المستودعُ فيبقى كما وصل.
                    ...(phoneEdited ? { phone: toLatinDigits(branchDraft.phone).trim().slice(0, 24) || null } : {}),
                }
                : x));
            setEditingBranchId(null);
        } else {
            setBranchMsg(res.error || (isRTL ? 'تعذّر الحفظ' : 'Could not save'));
        }
        setBranchBusy(null);
    };

    const toggleBranchDisplay = async (b: StoreBranch) => {
        setBranchBusy(b.id); setBranchMsg('');
        const res = await branchRepository.setDisplayed(b.id, !b.showOnStorePage, isRTL);
        if (res.ok) {
            setBranches(prev => prev.map(x => x.id === b.id ? { ...x, showOnStorePage: !b.showOnStorePage } : x));
        } else {
            setBranchMsg(res.error || (isRTL ? 'تعذّر الحفظ' : 'Could not save'));
        }
        setBranchBusy(null);
    };

    const { busyDealId, reActivateDeal, togglePauseDeal, handleDeleteDeal } =
        useStoreDealActions({ ownerMaxLocations, setOwnerMaxLocations, setViewTab });

    const handleAvatarUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
        const file = e.target.files?.[0];
        if (!file) return;
        // 🔴 v17.32 (STA-1) — والشعارُ كذلك: الرفعُ ثوانٍ، وحسابٌ تبدّل أثناءه لا يُكتب شعارُ هذا المتجر في بطاقته.
        //    🪤 والمقياسُ صاحبُ الجلسة وحده لا جلسةُ المحرّر: الشعارُ لا يمرّ بالمحرّر، وحفظٌ ينجح أثناء الرفع يُغلقه
        //    فيُبدّل جلستَه والحسابُ هو هو (SEG32-1: كان إنذاراً كاذباً ولم يُكتب الشعار).
        setIsUploading(true);
        try {
            const { storageService, uploadFailureMessage } = await import('../services/storageService');
            // v13.33 — شعار المتجر يُعرض في دائرة ٦٤ نقطة: ٤٠٠ بكسل تكفيه
            const url = await storageService.uploadImage(file, { compress: AVATAR, thumb: false });
            if (url) {
                // v14.71 — الحفظ عبر `merchant_set_store_card`: كان الموقع يكتب
                // `users.avatar_url` وحده والبوتان يقرآن `store_profiles` —
                // فشعارٌ يُرفع هنا لا يراه أحدٌ في البوت. الآن كاتبٌ واحد
                // للعمودين. والحالة المحلّية تُحدَّث كما كانت فلا تومض الصورة.
                const { supabase } = await import('../services/supabaseClient');
                if (!ownerNow()) {
                    customAlert('⚠️ ' + new ProfileWriteError('account_changed').message);
                    return;
                }
                const { error } = await supabase.rpc('merchant_set_store_card', { p_avatar_url: url });
                if (error) {
                    customAlert(isRTL ? '⚠️ تعذّر حفظ الشعار. حاول مرّة أخرى.' : '⚠️ Could not save the logo. Please try again.');
                    return;
                }
                // v17.32 (SEG32-6) — الشعارُ وحده: نسخةُ الملفّ كاملةً من لحظة بدء الرفع كانت تُعيد ما حُفظ أثناءه.
                updateStoreProfile(id, { avatar_url: url });
                notifySetupGapsChanged();
            } else if (storageService.lastBlockReason === 'nsfw') {
                // v12.31 — الصورة مرفوضة من فلتر المحتوى: لا fallback محلي.
                customAlert(isRTL
                    ? '🚫 تم رفض هذه الصورة — رصد نظام الحماية محتوى غير لائق فيها. المحاولة مسجّلة لدى الإدارة.'
                    : '🚫 This image was rejected — the safety filter detected inappropriate content. The attempt was logged.');
            } else {
                // 🔴 v14.71 — كان هنا ارتدادٌ يقرأ الصورة **الخام** كـdata URL
                // ويكتبها في `users.avatar_url`. صورة ٨ ميجابايت تصير نحو
                // ١٠٫٧ ميجابايت نصّاً داخل عمودٍ تقرؤه **كل** بطاقة عرضٍ لهذا
                // المتجر، وتُعاد في كل استعلام. لم يقع العطب بعد لسببٍ واحد:
                // صفر متاجر رفعت شعاراً — أي أن أوّل تاجرٍ يستجيب لخطوة
                // «بطاقة المتجر» على شبكةٍ متعثّرة كان سيكون أوّل ضحية.
                // الصواب: يبقى الشعار القديم، ويُقال السبب صراحةً.
                // v16.44 — كانت هذه النسخةُ الصحيحةَ الوحيدة، فصارت المصدرَ الواحد.
                const why = uploadFailureMessage(isRTL);
                customAlert(`⚠️ ${isRTL ? 'تعذّر رفع الشعار' : 'Could not upload the logo'} — ${why} ${isRTL ? 'شعارك الحالي لم يتغيّر.' : 'Your current logo is unchanged.'}`);
            }
        } finally {
            setIsUploading(false);
        }
    };

    // Mirror SellerDashboard's predicates so a deal is in EXACTLY one bucket.
    // The previous past-filter said "quantity <= 0 → past" without checking
    // whether the seller actually capped stock. A time-based deal (no
    // initialQuantity set) can sit at quantity=0 while still being active —
    // the countdown is what gates visibility, not the number. That made the
    // deal show up in both "Active" and "Past" tabs at the same time.
    const isTimedOut = (d: any) => {
        // v11.20 — scheduled deals don't start their lifespan clock until
        // startsAt. Without this guard a "2 hours validity" deal scheduled
        // a week out would be born already expired.
        const lifespanStart = (typeof d.startsAt === 'number') ? Math.max(d.startsAt, d.createdAt || 0) : (d.createdAt || 0);
        const lifespanMs = (d.expiresInMinutes || 120) * 60 * 1000;
        return Date.now() > (lifespanStart + lifespanMs);
    };

    // v11.20 — Coming Soon = scheduled deal whose startsAt is in the future.
    const isComingSoonLocal = (d: any) =>
        typeof d.startsAt === 'number' && d.startsAt > Date.now();

    // Sold-out requires a real stock cap. Without initialQuantity > 0 the
    // deal is time-based, so quantity=0 is meaningless — don't treat it
    // as sold-out.
    const isSoldOut = isDealSoldOut;   // v15.07 — تعريفٌ واحد في utils/dealAvailability

    const storeDeals = useMemo(() => {
        // v11.20 — Coming Soon deals stay in this tab. Buyers (and the
        // merchant themselves) need to see what's scheduled. The DealCard
        // already renders them locked + dimmed; the booking page itself
        // blocks the actual book click until startsAt passes.
        return deals.filter(d =>
            d.storeId === id &&
            d.status === 'active' &&
            !isSoldOut(d) &&
            !isTimedOut(d)
        );
    }, [deals, id]);

    // العرضُ الموقوف مؤقّتاً لصاحبه والمدير: نافذةُ الإيقاف تقول «ولن يراه المشترون».
    const seesPaused = isOwner || user?.userType === 'admin';
    const pastStoreDeals = useMemo(() => {
        return deals.filter(d =>
            d.storeId === id && (
                d.status === 'expired' ||
                (seesPaused && d.status === 'paused') ||
                (d.status === 'active' && (isSoldOut(d) || isTimedOut(d)))
            )
        );
    }, [deals, id, seesPaused]);

    const allStoreReviews = useMemo(() => {
        return deals
            .filter(d => d.storeId === id)
            .flatMap(d => (d.ratings || []).map(r => ({ ...r, itemName: d.itemName, dealId: d.id })))
            .sort((a, b) => new Date(b.date).getTime() - new Date(a.date).getTime());
    }, [deals, id]);

    /**
     * v16.30 — بحثٌ في صفحة المتجر: لكلّ تبويبٍ قائمتُه.
     * 🔴 ويصحّ الترشيحُ في المتصفّح لأن `getByStore(id)` تجلب **كلَّ** عروض
     *    المتجر بلا سقف (قِيس)، فلا عرضَ يُخفيه البحثُ وهو موجود.
     */
    const activeSearch = useListSearch(storeDeals, d => [d.itemName, d.description, d.category]);
    const pastSearch = useListSearch(pastStoreDeals, d => [d.itemName, d.description, d.category]);
    const reviewSearch = useListSearch(allStoreReviews, (r: any) => [r.comment, r.userName, r.itemName]);

    // Real average rating across all of this store's deals (active + expired
    // alike — historical reviews are still meaningful).
    // v13.29 — متوسط **موزون** من العدّادات المثبّتة على كل عرض
    // (`rating_avg` × `rating_count`) بدل تجميع صفوف التقييمات. صفوف التقييمات
    // صار لها سقف جلب (منتج رائج بعشرات الآلاف كان يُنزّلها كلها)، فحسابُ
    // المتوسط منها كان سيصير خاطئاً بصمت. العدّادات يحدّثها trigger في القاعدة
    // فتبقى دقيقة مهما بلغ العدد.
    const storeRating = useMemo(() => {
        const mine = deals.filter(d => d.storeId === id);
        let sum = 0, count = 0;
        for (const d of mine) {
            const n = d.ratingCount ?? 0;
            if (n > 0) { sum += (d.ratingAvg || 0) * n; count += n; }
        }
        if (count > 0) return { average: Math.round((sum / count) * 10) / 10, count };
        // مسار احتياطي للعروض التي لم تصلها العدّادات بعد (بيانات قديمة)
        return dealService.calculateRating(mine.flatMap(d => d.ratings || []));
    }, [deals, id]);

    /**
     * v16.93 — **عددُ عروضه المفضّلة، لا نسبةٌ للمتجر كلِّه.**
     * 🔴 كان هذا المكانُ يجمع أصواتَ كلّ عروضه ويعرض «🔵 ٨٣٪ مطابقة» أو
     *    «🟡 غير مطابقة» — وفيه خطآن معاً: حكمٌ على **المتجر** وقد يُنزل
     *    عرضين أحدهما جيّدٌ والآخر سيّئ (أمرُ ناصر: الحكمُ على المنتج)،
     *    و**نسبةٌ ظاهرة** تُلمّح بأن الباقي رفض.
     * ⇒ العدُّ موجبٌ دائماً ويُخفى عند الصفر: إمّا إشارةٌ تنفع، أو لا شيء.
     */
    const lovedCount = useMemo(
        () => deals.filter(d => d.storeId === id
            && getLovedBadge(d.authReal, d.authFake, isRTL).show).length,
        [deals, id, isRTL]);

    // «لا توجد عروض» جوابٌ من الخادم، لا صمتُه: قبله يُقال «يُحمَّل»، وعند تعذّره يُقال «تعذّر».
    const lost = page.failed
        ? (loaded.state === 'failed' ? { ar: 'بيانات المتجر وعروضه', en: 'the store and its deals' } : { ar: 'بيانات المتجر', en: 'the store details' })
        : loaded.state === 'failed' ? { ar: 'عروض المتجر', en: "this store's deals" } : null;
    const again = () => { if (page.failed) page.retry(); return loaded.state === 'failed' || loaded.unrated ? loaded.retry() : undefined; };
    /** في البطاقة عددٌ وما أمامه أقلّ: تقييماتُ بعض عروضه لم تصل. */
    const unrated = loaded.unrated && storeRating.count > allStoreReviews.length;
    const dealsGap = loaded.state === 'failed'
        ? <></>
        : loaded.state === 'loading'
            ? <>{[0, 1].map(i => <div key={i} aria-hidden="true" className="animate-pulse" style={{ height: 250, borderRadius: 24, background: 'var(--gray-100)' }} />)}</>
            : null;

    if (door === 'wait') {
        return (
            <div style={{ minHeight: '100vh', display: 'flex', alignItems: 'center', justifyContent: 'center', background: 'var(--body-bg)' }}>
                <div style={{ width: 40, height: 40, border: '4px solid var(--border-color)', borderTopColor: 'var(--accent)', borderRadius: '50%', animation: 'taki-spin 1s linear infinite' }} />
                <style>{`@keyframes taki-spin{to{transform:rotate(360deg)}}`}</style>
            </div>
        );
    }

    if (!store) {
        if (door === 'retry') return <div style={{ minHeight: '100vh', display: 'grid', alignContent: 'center', padding: 24 }}><LoadFailed isRTL={isRTL} what={{ ar: 'صفحة المتجر', en: 'this store' }} onRetry={() => { page.retry(); loaded.retry(); }} onHome={() => history.push('/')} /></div>;
        return (
            <div className="empty-state animate-fade-in" style={{ minHeight: '100vh', display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center' }}>
                <div style={{ fontSize: '4rem', marginBottom: 16 }}>🏪</div>
                <div style={{ fontWeight: 800, color: 'var(--text-muted)' }}>{isRTL ? 'المتجر غير موجود' : 'Store Not Found'}</div>
                <button onClick={() => history.push('/')} style={{ marginTop: 20, padding: '12px 28px', borderRadius: 14, background: 'var(--dark)', color: 'white', fontWeight: 800, border: 'none' }}>
                    {isRTL ? 'العودة' : 'Go Back'}
                </button>
            </div>
        );
    }

    return (
        <div className="page-content" style={{ background: 'var(--body-bg)', minHeight: '100vh', direction: isRTL ? 'rtl' : 'ltr' }}>
            {/* Header */}
            <div ref={bandRef} style={{
                position: 'relative',
                background: 'var(--header-gradient)',
                color: 'white',
                // Same safe-area pattern as Bookings.tsx (v10.22): the back
                // button used to land beside the camera cutout on iPhones
                // with a notch. env() resolves to 0 on devices without one.
                padding: 'calc(var(--taki-safe-top) + 6px) 20px 16px',
                borderRadius: '0 0 24px 24px',
                boxShadow: '0 8px 30px rgba(15,23,42,0.15)'
            }}>
                {/* v17.30 — الظهورُ التدريجيّ للمحتوى لا للخلفيّة: لوحُ شريط الحالة يرسم طلاءَ هذا
                    الرأس من أوّل إطار، ورأسٌ يتلاشى وينزلق تحته كان يُظهر حدّاً بينهما. */}
                <div className="animate-fade-in">
                {/* Back Button & Top Action */}
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 10 }}>
                    <button onClick={() => history.goBack()} style={{ background: 'rgba(80, 80, 90, 0.3)', border: 'none', color: 'white', padding: '8px 16px', borderRadius: 12, fontSize: '0.85rem', fontWeight: 800 }}>
                        {isRTL ? '→ رجوع' : '← Back'}
                    </button>
                    {isOwner && (
                        <button disabled={profileSaving} onClick={() => {
                            // v13.11 · v14.72 — الحقولُ تُزامَن عند الفتح لا عند أوّل رسم: الملفّ قد يصل بعد التركيب بلحظات.
                            // v17.32 (SCR-1) — ولا يُغلَق ولا يُفتح أثناء الحفظ.
                            if (isEditingStore) closeStoreEditor();
                            else openStoreEditor();
                        }} style={{ background: isEditingStore ? '#ef4444' : 'rgba(80, 80, 95, 0.2)', color: 'white', border: 'none', borderRadius: 12, padding: '8px 16px', fontSize: '0.85rem', fontWeight: 800, opacity: profileSaving ? 0.6 : 1 }}>
                            {isEditingStore ? (isRTL ? 'إلغاء' : 'Cancel') : (isRTL ? 'تعديل البروفايل' : 'Edit Profile')}
                        </button>
                    )}
                </div>

                {/* Main Profile Info (Centered) */}
                <div style={{ textAlign: 'center', marginBottom: 14 }}>
                    <div style={{ position: 'relative', width: 100, height: 100, margin: '0 auto 10px' }}>
                        <div style={{ width: '100%', height: '100%', borderRadius: 28, background: ((profile as any).avatar_url || (profile as any).avatar) ? 'transparent' : 'rgba(80, 80, 90, 0.3)', border: '3px solid rgba(80, 80, 95, 0.2)', display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: '3rem', overflow: 'hidden', textTransform: 'uppercase' }}>
                            {((profile as any).avatar_url || (profile as any).avatar) ? <img src={(profile as any).avatar_url || (profile as any).avatar} loading="lazy" alt="Avatar" style={{ width: '100%', height: '100%', objectFit: 'cover' }} /> : store.name.charAt(0)}
                        </div>
                        {isOwner && isEditingStore && (
                            <div
                                style={{ position: 'absolute', bottom: -5, right: -5, background: 'var(--primary)', borderRadius: '50%', width: 32, height: 32, display: 'flex', alignItems: 'center', justifyContent: 'center', cursor: 'pointer', border: '2px solid white', boxShadow: '0 4px 10px rgba(0,0,0,0.3)', WebkitTapHighlightColor: 'transparent', userSelect: 'none', overflow: 'hidden' }}
                            >
                                <span style={{ pointerEvents: 'none' }}>📸</span>
                                <input
                                    id="store-avatar-upload"
                                    ref={avatarInputRef}
                                    type="file"
                                    accept="image/*"
                                    onChange={handleAvatarUpload}
                                    onClick={(e) => { (e.target as HTMLInputElement).value = ''; }}
                                    aria-label={isRTL ? 'تغيير صورة المتجر' : 'Change store avatar'}
                                    style={{ position: 'absolute', inset: 0, width: '100%', height: '100%', opacity: 0, cursor: 'pointer', fontSize: 0, zIndex: 2 }}
                                />
                            </div>
                        )}
                    </div>
                    
                    <h1 style={{ fontSize: '1.6rem', fontWeight: 900, marginBottom: 4 }}>{store.name}</h1>
                    {/* v14.95 — «متجر موثّق»: الشيء الوحيد الذي يرى المشتري من نظام
                        التوثيق. لا تُرسم شيئاً إن لم يكن المتجر موثّقاً أو كانت الشارة
                        مُطفأة — والبوّابة داخل `store_is_verified` على الخادم وحدها. */}
                    <div style={{ display: 'flex', justifyContent: 'center', marginBottom: 6 }}>
                        <VerifiedBadge key={`v${page.failed}`} storeId={id} />{/* يُسأل من جديد حين يعود الإنترنت */}
                    </div>
                    {/* v13.11 (طلب ناصر): يعرض موقع المتجر المحفوظ — عنوان نصّي إن وُجد
                        مع رابط الخريطة. */}
                    {(() => {
                        const addr = (profile.address || store.address || '').trim();
                        if (!addr) {
                            // v13.66 — لا سطر «معلومات الموقع غير متوفرة» للزائر.
                            // v13.74 (أمر ناصر) — وحُذف كذلك زرّ «حدّد موقع متجرك على
                            // الخريطة» الذي كان يظهر لصاحب المتجر هنا: بطاقة «مواقع
                            // المتجر» أسفل الصفحة تعرض مواقعه فعلاً، وإضافة موقع
                            // جديد مكانها «لوحتي» لا واجهة متجره العامة.
                            return null;
                        }
                        // v13.66 — قاعدة الروابط موحّدة في `utils/mapLinks`.
                        const mapHref = placeLink({ lat: store.lat, lng: store.lng, googleMapsLink: store.googleMapsLink });
                        return (
                            <div style={{ fontSize: '1rem', opacity: 0.9, fontWeight: 700, marginBottom: 4, display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 8, flexWrap: 'wrap' }}>
                                <span>📍 {addr}</span>
                                {mapHref && (
                                    <a href={mapHref} target="_blank" rel="noopener noreferrer" style={{ color: '#fff', background: 'rgba(255,255,255,0.18)', borderRadius: 10, padding: '3px 10px', fontSize: '0.75rem', fontWeight: 800, textDecoration: 'none' }}>
                                        🗺 {isRTL ? 'الخريطة' : 'Map'}
                                    </a>
                                )}
                            </div>
                        );
                    })()}
                    <div style={{ fontSize: '0.85rem', opacity: 0.7, fontWeight: 600, marginBottom: 16 }}>{publicRow?.created_at && `📅 ${isRTL ? 'تاريخ الانضمام:' : 'Joined:'} ${String(publicRow.created_at).slice(0, 7).replace('-', '/')}`}</div>
                    
                    {/* Stats strip — three clean metric cells (rating · authenticity ·
                        followers) separated by hairline dividers, instead of the old
                        cramped pills-plus-icons row. v12.06 */}
                    {(() => {
                        const cell: React.CSSProperties = { flex: 1, display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', gap: 3, padding: '2px 4px', minWidth: 0 };
                        const value: React.CSSProperties = { fontSize: '1.1rem', fontWeight: 900, lineHeight: 1.1, whiteSpace: 'nowrap' };
                        const label: React.CSSProperties = { fontSize: '0.75rem', fontWeight: 700, opacity: 0.65, whiteSpace: 'nowrap' };
                        const divider = <div aria-hidden style={{ width: 1, alignSelf: 'stretch', background: 'rgba(255,255,255,0.12)', margin: '4px 0' }} />;
                        return (
                            <div style={{
                                display: 'flex', alignItems: 'stretch', justifyContent: 'center',
                                maxWidth: 380, margin: '0 auto',
                                background: 'rgba(0,0,0,0.22)', border: '1px solid rgba(255,255,255,0.08)',
                                borderRadius: 18, padding: '12px 6px',
                            }}>
                                {/* Rating */}
                                <div style={cell}>
                                    <div style={{ ...value, color: '#fbbf24' }}>★ {storeRating.count > 0 ? storeRating.average : loaded.state !== 'ready' ? '…' : (isRTL ? 'جديد' : 'New')}</div>
                                    <div style={label}>{storeRating.count > 0 ? (isRTL ? `${storeRating.count} تقييم` : `${storeRating.count} reviews`) : (isRTL ? 'التقييم' : 'Rating')}</div>
                                </div>

                                {/* Authenticity (only once buyers have voted) */}
                                {lovedCount > 0 && (
                                    <>
                                        {divider}
                                        <div style={cell}>
                                            <div style={{ ...value, color: '#6ee7b7' }}>💚 {lovedCount}</div>
                                            <div style={label}>{isRTL ? 'عروضٌ مفضّلة' : 'Buyer favourites'}</div>
                                        </div>
                                    </>
                                )}

                                {divider}

                                {/* Followers */}
                                <div style={cell}>
                                    <div style={{ ...value, color: '#fff' }}>👥 {followerCount === null ? '…' : followerCount.toLocaleString(isRTL ? 'ar-SA' : 'en-US')}</div>
                                    <div style={label}>{isRTL ? 'متابِع' : 'Followers'}</div>
                                </div>
                            </div>
                        );
                    })()}

                    {/* Action row — a prominent Follow button, with Block & Report as
                        quiet ghost icons beside it. Shown to everyone except the
                        owner viewing their own store. */}
                    {user?.id !== store.id && (
                        <div style={{ display: 'flex', gap: 10, justifyContent: 'center', alignItems: 'stretch', maxWidth: 380, margin: '12px auto 0' }}>
                            <button onClick={toggleFollow}
                                aria-label={isFollowed ? (isRTL ? 'إلغاء المتابعة' : 'Unfollow') : (isRTL ? 'متابعة' : 'Follow')}
                                style={{
                                    flex: 1, display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 8,
                                    background: isFollowed ? 'rgba(239,68,68,0.14)' : '#ffffff',
                                    color: isFollowed ? '#fecaca' : '#0f172a',
                                    border: isFollowed ? '1px solid rgba(239,68,68,0.45)' : 'none',
                                    borderRadius: 14, padding: '12px 14px', fontSize: '0.92rem', fontWeight: 900,
                                    cursor: 'pointer', boxShadow: isFollowed ? 'none' : '0 6px 18px rgba(0,0,0,0.18)',
                                    transition: 'all 0.2s ease', WebkitTapHighlightColor: 'transparent',
                                }}>
                                <span style={{ fontSize: '1.05rem' }}>{isFollowed ? '❤️' : '🤍'}</span>
                                {isFollowed ? (isRTL ? 'متابَع' : 'Following') : (isRTL ? 'متابعة' : 'Follow')}
                            </button>

                            {/* v15.80 — 🪤 أيقونةٌ بلا نصٍّ ظاهر لا يجدها أحد: كان هذا
                                زرَّ الحظر الوحيد في الموقع كلِّه، و`aria-label` لا يُقرأ
                                بالعين. وقاعدةُ آبل ١٫٢ تُقاس على ما يجده المستخدم. */}
                            <button onClick={toggleBlock}
                                aria-label={isBlocked ? (isRTL ? 'إلغاء حظر المتجر' : 'Unblock store') : (isRTL ? 'حظر المتجر' : 'Block store')}
                                title={isBlocked ? (isRTL ? 'إلغاء حظر المتجر' : 'Unblock store') : (isRTL ? 'حظر المتجر — إخفاء عروضه وتنبيهاته وإغلاق المحادثة' : 'Block store — hide its deals & alerts and close the chat')}
                                style={{
                                    flex: 1, display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 6,
                                    background: isBlocked ? 'rgba(239,68,68,0.28)' : 'rgba(255,255,255,0.1)',
                                    color: '#fff', border: '1px solid rgba(255,255,255,0.14)', borderRadius: 14,
                                    padding: '12px 10px', fontSize: '0.86rem', fontWeight: 900, whiteSpace: 'nowrap',
                                    cursor: 'pointer', transition: 'all 0.2s ease', WebkitTapHighlightColor: 'transparent',
                                }}>
                                <span style={{ fontSize: '1rem' }}>🚫</span>
                                {isBlocked ? (isRTL ? 'محظور' : 'Blocked') : (isRTL ? 'حظر' : 'Block')}
                            </button>

                            {effectiveUserType === 'buyer' && (
                                <button onClick={() => setShowReport(true)}
                                    aria-label={isRTL ? 'إبلاغ عن المتجر' : 'Report store'}
                                    title={isRTL ? 'إبلاغ عن المتجر للإدارة' : 'Report this store to admin'}
                                    style={{
                                        width: 48, minWidth: 48, display: 'flex', alignItems: 'center', justifyContent: 'center',
                                        background: 'rgba(255,255,255,0.1)', color: '#fff',
                                        border: '1px solid rgba(255,255,255,0.14)', borderRadius: 14,
                                        fontSize: '1.05rem', cursor: 'pointer', transition: 'all 0.2s ease', WebkitTapHighlightColor: 'transparent',
                                    }}>
                                    🚩
                                </button>
                            )}
                        </div>
                    )}
                </div>

                {/* About & Contact Section */}
                <div style={{ marginTop: 24, background: 'rgba(0,0,0,0.2)', padding: 20, borderRadius: 20, border: '1px solid rgba(80, 80, 90, 0.3)' }}>
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 12 }}>
                        <div style={{ fontSize: '0.9rem', fontWeight: 800, opacity: 0.6 }}>{isRTL ? 'نبذة عن المحل' : 'About Store'}</div>
                    </div>
                    
                    {isOwner && isEditingStore ? (
                        <div style={{ display: 'flex', flexDirection: 'column', gap: 15 }}>
                            <textarea maxLength={500} aria-label={isRTL ? 'نبذة المتجر' : 'Store bio'} value={editBio} onChange={e => setEditBio(e.target.value)} style={{ width: '100%', background: 'rgba(80, 80, 90, 0.2)', border: '1px solid rgba(80, 80, 90, 0.3)', color: 'white', padding: '12px', borderRadius: 14, fontSize: '0.95rem', minHeight: 80, outline: 'none' }} />
                            <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                                <label style={{ fontSize: '0.8rem', fontWeight: 800, opacity: 0.7 }}>{isRTL ? 'رقم التواصل:' : 'Contact Phone:'}</label>
                                <input type="tel" aria-label={isRTL ? 'جوال المتجر' : 'Store phone'} value={editPhone} onChange={e => setEditPhone(contactInput(e.target.value))} placeholder="05xxxxxxxx" style={{ background: 'rgba(80, 80, 90, 0.2)', border: '1px solid rgba(80, 80, 90, 0.3)', color: 'white', padding: '12px', borderRadius: 14, fontSize: '1rem', outline: 'none' }} />
                            </div>
                            {/* 🔴 v14.73b (بلاغ ناصر: «يظهر اختيار الموقع رغم أنها موجودة
                                بالأسفل») — الحقل لم يكن تكراراً لمواقع المتجر، بل شيئاً
                                آخر يحمل اسماً مضلّلاً. قِيس:
                                  • `users.address` ليس ضمن `PUBLIC_SELLER_COLUMNS`، فلا
                                    يصل المتصفّح ولا يراه مشترٍ **أبداً** — رغم أن تعليق
                                    v13.11 كان يَعِد بأنه «عنوان نصّي يظهر للمشترين».
                                  • وقارئه الحقيقي واحد: `invoice_customer_details`، أي
                                    عنوان المنشأة على **فاتورة اشتراكك** (مستند ضريبي).
                                  • ومواقع المتجر التي يراها المشتري مصدرها
                                    `store_branches` وحده — وv13.74 حسمت أن إضافتها
                                    مكانها لوحة التاجر لا واجهة المتجر.
                                فصار الاسم يقول ما هو، وزرّ الخريطة حُذف من هنا لأنه كان
                                يوحي بأن هذا هو موقع المحل. */}
                            <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                                <label style={{ fontSize: '0.8rem', fontWeight: 800, opacity: 0.7 }}>{isRTL ? 'عنوان المنشأة (يظهر على فاتورة اشتراكك — اختياري):' : 'Business address (appears on your subscription invoice — optional):'}</label>
                                {/* v17.32 (AUD-STORECARD-2) — لا يُفتح على بديلٍ فارغ: ما لم يُعرف المحفوظُ (قبل الحمولة، أو حين تتعذّر) فمقفلٌ
                                    يقول لماذا في سطرٍ تحته مربوطٍ به، ولا يُرسل. 🪤 وكان السببُ مثالَ الحقل نفسَه فيُقصّ في عرض الجوّال. */}
                                <input aria-label={isRTL ? 'عنوان المنشأة' : 'Business address'} value={card.address} onChange={e => card.setAddress(e.target.value)}
                                    disabled={!card.addressKnown} aria-busy={!page.ready}
                                    aria-describedby={card.addressKnown ? undefined : 'store-address-reason'}
                                    placeholder={card.addressKnown ? (isRTL ? 'مثال: الخبر — حي العليا' : 'e.g. Khobar — Olaya') : undefined}
                                    style={{ background: 'rgba(80, 80, 90, 0.2)', border: '1px solid rgba(80, 80, 90, 0.3)', color: 'white', padding: '12px', borderRadius: 14, fontSize: '1rem', outline: 'none', opacity: card.addressKnown ? 1 : 0.6 }} />
                                {!card.addressKnown && (
                                    <div id="store-address-reason" style={{ fontSize: '0.78rem', opacity: 0.75, lineHeight: 1.7 }}>
                                        {page.ready
                                            ? (isRTL ? 'تعذّر تحميل عنوانك المحفوظ — أعد فتح الصفحة لتغييره.' : 'Your saved address could not be loaded — reopen the page to change it.')
                                            : (isRTL ? 'جارٍ تحميل عنوانك المحفوظ…' : 'Loading your saved address…')}
                                    </div>
                                )}
                                <div style={{ fontSize: '0.78rem', opacity: 0.75, lineHeight: 1.7 }}>
                                    {isRTL
                                        ? '📍 مواقع متجرك التي يراها المشتري ليست هنا — هي في بطاقة «مواقع المتجر» أسفل هذه الصفحة، وتُضاف من لوحة التاجر ← «مواقعي».'
                                        : '📍 The store locations buyers see are not here — they are in the “Store locations” card below, and are added from the seller dashboard → “My locations”.'}
                                </div>
                            </div>
                            {/* v13.35 — الرقم الضريبي (توافق الهيئة): وجوده يجعل سند
                                طلباتك «فاتورة ضريبية مبسطة» بQR. اتركه فارغاً إن لم
                                تكن مسجّلاً في ضريبة القيمة المضافة. */}
                            <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                                <label style={{ fontSize: '0.8rem', fontWeight: 800, opacity: 0.7 }}>{isRTL ? 'الرقم الضريبي (اختياري — بعد التسجيل في الهيئة):' : 'VAT number (optional):'}</label>
                                <input value={tax.vat} onChange={e => tax.setVat(vatDigits(e.target.value))} inputMode="numeric"
                                    disabled={tax.state !== 'ready'} aria-busy={tax.state === 'loading'}
                                    placeholder={tax.state === 'loading' ? '…' : '3XXXXXXXXXXXXXX3'}
                                    style={{ background: 'rgba(80, 80, 90, 0.2)', border: '1px solid rgba(80, 80, 90, 0.3)', color: 'white', padding: '12px', borderRadius: 14, fontSize: '1rem', outline: 'none', direction: 'ltr', opacity: tax.state === 'ready' ? 1 : 0.6 }} />
                                {tax.state === 'failed' && (
                                    <span role="status" style={{ fontSize: '0.75rem', fontWeight: 800, color: '#fca5a5', lineHeight: 1.7 }}>⚠️ {isRTL
                                        ? 'تعذّر تحميل رقمك الضريبي، فلن يُغيَّر بهذا الحفظ. أغلق المحرّر وافتحه لإعادة المحاولة.'
                                        : 'Your VAT number could not be loaded, so this save will not change it. Close the editor and open it again to retry.'}</span>
                                )}
                                {tax.vat && !isValidSaudiVat(tax.vat) && (
                                    <span style={{ fontSize: '0.75rem', fontWeight: 800, color: '#fca5a5' }}>⚠️ {isRTL ? 'يجب أن يكون ١٥ رقماً يبدأ وينتهي بـ3' : 'Must be 15 digits starting and ending with 3'}</span>
                                )}
                            </div>
                            <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                                <span style={{ fontSize: '0.8rem', fontWeight: 800, opacity: 0.7 }}>{isRTL ? 'السجل التجاري / وثيقة العمل الحر:' : 'CR / freelance document:'}</span>
                                <div style={{ background: 'rgba(80, 80, 90, 0.12)', border: '1px dashed rgba(80, 80, 90, 0.35)', color: 'white', padding: '12px', borderRadius: 14, fontSize: '1rem', direction: 'ltr', textAlign: isRTL ? 'right' : 'left', opacity: 0.85 }}>
                                    {tax.state === 'ready' ? (tax.cr || '—') : '…'}
                                </div>
                                <div style={{ fontSize: '0.78rem', opacity: 0.75, lineHeight: 1.7, whiteSpace: 'pre-line' }}>{crByVerificationText(isRTL)}</div>
                                {/* v17.56 — بابٌ إلى بطاقة التوثيق ونموذجُها مفتوح: التحديثُ طلبٌ يُراجَع، لا حقلٌ يُكتب هنا */}
                                {tax.state === 'ready' && !!tax.cr && platformSettings?.verification?.mode !== 'off' && (
                                    <button type="button" onClick={() => { void toRegisterUpdate(); }} disabled={profileSaving} style={{ background: 'rgba(255,255,255,0.14)', color: 'white', border: '1px solid rgba(255,255,255,0.35)', borderRadius: 12, padding: '11px 14px', minHeight: 44, fontSize: '0.85rem', fontWeight: 900, fontFamily: 'inherit', cursor: 'pointer' }}>
                                        {isRTL ? 'تحديث السجل التجاري' : 'Update commercial registration'}
                                    </button>
                                )}
                            </div>
                            <button onClick={() => { void handleSaveProfile(); }} disabled={profileSaving} style={{ background: 'var(--primary)', color: 'white', border: 'none', borderRadius: 14, padding: '14px', fontSize: '1rem', fontWeight: 900, opacity: profileSaving ? 0.6 : 1 }}>
                                {profileSaving ? (isRTL ? 'جاري الحفظ…' : 'Saving…') : (isRTL ? 'حفظ البيانات' : 'Save Profile')}
                            </button>
                        </div>
                    ) : (
                        <>
                            <p style={{ fontSize: '0.95rem', lineHeight: 1.6, margin: '0 0 20px', fontWeight: 500, opacity: 0.9 }}>{defaultBio}</p>
                            {storeContactPhone && (
                                <div style={{ display: 'flex', gap: 10 }}>
                                    <a href={telHref(storeContactPhone)} style={{
                                        flex: 1,
                                        background: 'rgba(255,255,255,0.92)',
                                        color: '#0f172a',
                                        border: '1px solid rgba(80, 80, 95, 0.2)',
                                        borderRadius: 16,
                                        padding: '15px 14px',
                                        display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 8,
                                        textDecoration: 'none', fontWeight: 900, fontSize: '1rem',
                                        boxShadow: '0 8px 24px rgba(0,0,0,0.12)'
                                    }}>
                                        📞 {isRTL ? 'اتصال' : 'Call'}
                                    </a>
                                    {/* v14.77 — يظهر فقط حين يُشتقّ رقمٌ سليم: رابطٌ فارغ يُعيد
                                        تحميل الصفحة، ورابطٌ معطوب يفتح «الرقم غير صالح». */}
                                    {waLink(storeContactPhone) && (
                                    <a href={waLink(storeContactPhone)} target="_blank" rel="noopener noreferrer" style={{
                                        flex: 1,
                                        background: '#25d366',
                                        color: '#fff',
                                        border: 'none',
                                        borderRadius: 16,
                                        padding: '15px 14px',
                                        display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 8,
                                        textDecoration: 'none', fontWeight: 900, fontSize: '1rem',
                                        boxShadow: '0 8px 24px rgba(37,211,102,0.25)'
                                    }}>
                                        WhatsApp 💬
                                    </a>
                                    )}
                                </div>
                            )}
                        </>
                    )}

                </div>

                {/* v14.18 — سياسة المتجر المعلنة، يراها المشتري في صفحة المتجر
                    كما في صفحة العرض. */}
                <div style={{ padding: '0 16px' }}>
                    <StorePolicies key={`p${page.failed}`} storeId={id} />
                </div>

                {/* v13.74 (أمر ناصر: «أخرِج المحدَّد من صندوق الاتصال والواتساب
                    وضعه أسفله»): شريط تبويبات التاجر خرج من بطاقة «نبذة عن المحل»
                    وصار شريطاً مستقلاً **تحتها**. كان داخل البطاقة فيبدو جزءاً من
                    بيانات المتجر التي يراها الزبون، وهو أدوات إدارة لصاحب المتجر
                    وحده. (v13.72 أنزله تحت أزرار التواصل، وهذه الخطوة تُخرجه من
                    الصندوق أصلاً.) */}
                {isOwner && (
                    <div style={{ marginTop: 14 }}>
                        <SellerTopBar storeId={store.id} />
                    </div>
                )}

                {/* Upload Status Overlay */}
                {isUploading && (
                    <div className="taki-overlay" style={{ background: 'rgba(0,0,0,0.5)', zIndex: 9999 }}>
                        <div className="taki-overlay-card" style={{ background: 'var(--card-bg)', color: 'var(--text-primary)', padding: '24px 32px', borderRadius: 16, fontWeight: 800 }}>
                            {isRTL ? '⏳ جاري رفع الصورة...' : '⏳ Uploading Image...'}
                        </div>
                    </div>
                )}

                {/* v13.59 — انتقل هذا الشريط إلى أعلى الصفحة (تحت الصورة مباشرة). */}
                </div>
            </div>

            {/* v13.61 (طلب ناصر): مواقع المتجر على الصفحة. التاجر يختار أيّها يظهر —
                حتى عدة مواقع — بشرط ألّا يتجاوز حدّ باقته. الحدّ تفرضه القاعدة
                (tr_enforce_branch_display_cap) لا هذه الواجهة، فلا يُتجاوز بطلب مباشر. */}
            {(() => {
                // v13.74 (أمر ناصر) — القائمة المعروضة هي **مواقع الباقة** فقط،
                // لصاحب المتجر كما للزائر. المواقع المحفوظة خارج الباقة لا تُصفّ
                // تحتها بعلامة «مخفي»؛ تظهر فقط داخل وضع «تغيير المواقع الظاهرة».
                const extras = isOwner ? branches.length - displayedBranches.length : 0;
                const visible = (isOwner && managingBranches) ? branches : displayedBranches;
                if (visible.length === 0 && !isOwner) return null;
                if (branches.length === 0 && isOwner) return null;
                // v13.66 — الاتجاهات تمرّ بقاعدة `mapLinks` الموحّدة: الإحداثي
                // يفوز على أي رابط «بحث بالاسم» محفوظ (صفوف v12.04 القديمة).
                const linkOf = (b: StoreBranch) =>
                    directionsLink({ lat: b.mapLat, lng: b.mapLng, googleMapsLink: b.googleMapsLink });
                // v13.66 — «اعرض كل المواقع على الخريطة» كان يفتح **بحثاً في قوقل
                // باسم المتجر**، فلا يعرض فروع المتجر إطلاقاً (بلاغ ناصر: «لا
                // يعرضلي الثلاث الظاهرة بالأعلى»). صار يفتح خريطة داخل التطبيق
                // تُظهر الفروع نفسها المعروضة أعلاه بدبابيسها الحقيقية.
                const mapPins = displayedBranches
                    .map(b => ({ b, c: coordsOf({ lat: b.mapLat, lng: b.mapLng }) }))
                    .filter((x): x is { b: StoreBranch; c: { lat: number; lng: number } } => x.c !== null);
                return (
                    <div style={{ background: 'var(--card-bg)', border: '1px solid var(--border-color)', borderRadius: 20, padding: 16, margin: '16px 12px' }}>
                        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8, marginBottom: 10, flexWrap: 'wrap' }}>
                            <h3 style={{ fontSize: '1rem', fontWeight: 900, color: 'var(--text-primary)', margin: 0 }}>
                                📍 {isRTL ? 'مواقع المتجر' : 'Store locations'}
                            </h3>
                            {isOwner && (
                                <span style={{ fontSize: '0.75rem', fontWeight: 800, color: displayedBranches.length >= ownerMaxLocations ? '#f59e0b' : 'var(--text-secondary)' }}>
                                    {isRTL ? 'المعروضة' : 'Shown'}: {outOf(displayedBranches.length, ownerMaxLocations, isRTL)}
                                </span>
                            )}
                        </div>

                        {isOwner && managingBranches && (
                            <div style={{ fontSize: '0.75rem', color: 'var(--text-secondary)', marginBottom: 10, lineHeight: 1.7 }}>
                                {isRTL
                                    ? 'اختر المواقع التي تريد أن يراها الزبائن على صفحتك (إلى سقف متجرك)، واضغط «✏️ الاسم والعنوان» لتسمية كل موقع وكتابة عنوانه — فالمشتري يفرّق بين فرعين في نفس المدينة بالعنوان لا بالاسم وحده.'
                                    : 'Pick which locations customers see on your page (up to your store limit), and tap “✏️ Name & address” to name each one and write its address — two branches in the same city are told apart by the address, not the name alone.'}
                            </div>
                        )}
                        {branchMsg && (
                            <div style={{ background: 'rgba(245,158,11,0.12)', border: '1px solid rgba(245,158,11,0.45)', color: '#b45309', borderRadius: 12, padding: '8px 12px', fontSize: '0.78rem', fontWeight: 800, marginBottom: 10 }}>
                                ⚠️ {branchMsg}
                            </div>
                        )}

                        {visible.length === 0 && isOwner && !managingBranches && (
                            <div style={{ fontSize: '0.78rem', fontWeight: 700, color: 'var(--text-secondary)', lineHeight: 1.7 }}>
                                {isRTL
                                    ? 'لا يظهر أي موقع على صفحتك حالياً — اختر موقعاً من مواقعك المحفوظة.'
                                    : 'No location is shown on your page yet — pick one from your saved locations.'}
                            </div>
                        )}

                        <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                            {visible.map(b => (
                                <StoreBranchRow
                                    key={b.id} b={b} isRTL={isRTL} isOwner={isOwner}
                                    managingBranches={managingBranches} editingBranchId={editingBranchId}
                                    branchDraft={branchDraft} setBranchDraft={setBranchDraft}
                                    setEditingBranchId={setEditingBranchId} setBranchMsg={setBranchMsg}
                                    branchBusy={branchBusy} saveBranchCard={saveBranchCard}
                                    toggleBranchDisplay={toggleBranchDisplay} linkOf={linkOf}
                                    storeContactPhone={storeContactPhone}
                                />
                            ))}
                        </div>

                        <div style={{ display: 'flex', alignItems: 'center', gap: 14, flexWrap: 'wrap', marginTop: 10 }}>
                            {mapPins.length > 1 && !managingBranches && (
                                <button onClick={() => setShowBranchMap(true)}
                                   style={{ fontSize: '0.78rem', fontWeight: 800, color: 'var(--primary)', background: 'transparent', border: 'none', padding: 0, cursor: 'pointer' }}>
                                    🗺️ {isRTL ? `اعرض كل المواقع على الخريطة (${mapPins.length})` : `View all ${mapPins.length} locations on the map`}
                                </button>
                            )}
                            {/* v13.74 — لا يظهر إلا لصاحب المتجر، وفقط حين يملك
                                مواقع محفوظة خارج المعروض حالياً. */}
                            {isOwner && (extras > 0 || managingBranches) && (
                                <button onClick={() => { setManagingBranches(v => !v); setBranchMsg(''); }}
                                   style={{ fontSize: '0.78rem', fontWeight: 800, color: 'var(--text-secondary)', background: 'transparent', border: 'none', padding: 0, cursor: 'pointer' }}>
                                    {managingBranches
                                        ? (isRTL ? '✔️ تم — أخفِ الخيارات' : '✔️ Done — hide options')
                                        : (isRTL ? `⚙️ تغيير المواقع الظاهرة (${extras} محفوظ إضافي)` : `⚙️ Change shown locations (${extras} more saved)`)}
                                </button>
                            )}
                        </div>
                    </div>
                );
            })()}

            {/* ساعاتُ العمل — ومتجرٌ بلا ساعاتٍ يقول إنه متاحٌ دائماً (v11.98) بدل أن تغيب بطاقتُه */}
            {profile.id && <ShopHoursCard shopWH={(profile as any).workingHours} isRTL={isRTL} whenAlways style={{ margin: '12px 16px', padding: 18, border: '1px solid var(--border-color)' }} />}

            {/* ما تعذّر من المتجر يُقال مرّةً في موضعٍ واحد، ولو ظهر بعضُه من قبل (v17.54) */}
            {lost && <div style={{ margin: '12px 16px' }}><LoadFailed isRTL={isRTL} what={lost} onRetry={again} /></div>}

            {/* Tabs — v17.30: تلتصق تحت شريط الحالة لا تحته. الترويسةُ فوقها
                `relative` تمرّ مع الصفحة، فكانت الأزرارُ عند `top:0` تختفي
                خلف الشريط في الجوّال المثبَّت وأندرويد (قِيس: مغطّاةٌ في كلّ
                صدفةٍ لها حافّةٌ علويّة). */}
            <div style={{ display: 'flex', borderBottom: '1px solid var(--border-color)', background: 'var(--card-bg)', position: 'sticky', top: 'var(--taki-safe-top)', zIndex: 10 }}>
                <button onClick={() => setViewTab('active')}
                    style={{ flex: 1, padding: '16px', border: 'none', background: 'none', color: viewTab === 'active' ? 'var(--primary)' : 'var(--gray-400)', fontWeight: 900, borderBottom: viewTab === 'active' ? '3px solid var(--primary)' : 'none', transition: 'all 0.2s' }}>
                    {isRTL ? 'عروض نشطة' : 'Active'}
                </button>
                <button onClick={() => setViewTab('past')}
                    style={{ flex: 1, padding: '16px', border: 'none', background: 'none', color: viewTab === 'past' ? 'var(--primary)' : 'var(--gray-400)', fontWeight: 900, borderBottom: viewTab === 'past' ? '3px solid var(--primary)' : 'none', transition: 'all 0.2s' }}>
                    {isRTL ? 'عروض سابقة' : 'Past'}
                </button>
                <button onClick={() => setViewTab('reviews')}
                    style={{ flex: 1, padding: '16px', border: 'none', background: 'none', color: viewTab === 'reviews' ? 'var(--primary)' : 'var(--gray-400)', fontWeight: 900, borderBottom: viewTab === 'reviews' ? '3px solid var(--primary)' : 'none', transition: 'all 0.2s' }}>
                    {isRTL ? 'آراء المشترين' : 'Reviews'}
                </button>
            </div>

            {/* Content Sections */}
            <div style={{ padding: 16, paddingBottom: 100 }}>
                {/* v16.30 — حقلٌ واحدٌ يتبع التبويبَ المفتوح: ثلاثةُ حقولٍ فوق
                    ثلاث قوائمَ متبادلة تزحم الشاشة بلا فائدة. */}
                {(() => {
                    const cur = viewTab === 'active' ? activeSearch : viewTab === 'past' ? pastSearch : reviewSearch;
                    const ph = viewTab === 'reviews'
                        ? (isRTL ? 'ابحث في الآراء بالنصّ أو اسم المنتج…' : 'Search reviews by text or product…')
                        : (isRTL ? 'ابحث في عروض المتجر بالاسم أو الوصف…' : 'Search this store’s deals by name or description…');
                    return (
                        <div style={{ marginBottom: 14 }}>
                            <SearchField value={cur.q} onChange={cur.set} isRTL={isRTL} placeholder={ph} />
                            {cur.active && cur.rows.length === 0 && loaded.state === 'ready' && !(viewTab === 'reviews' && unrated) && (
                                <div style={{ textAlign: 'center', padding: '28px 12px', fontWeight: 800, color: 'var(--text-secondary)' }}>
                                    🔍 {isRTL ? 'لا نتيجة تطابق بحثك' : 'Nothing matches your search'}
                                </div>
                            )}
                        </div>
                    );
                })()}
                {viewTab === 'active' && (
                    <div className="animate-fade-in">
                        <div className="taki-deals-grid" style={{ display: 'grid', gap: 10 }}>
                            {activeSearch.rows.length > 0 ? activeSearch.rows.map(deal => (
                                <div key={deal.id} style={{ display: 'flex', flexDirection: 'column' }}>
                                    <DealCard deal={deal} onClick={(id) => history.push(`/deal/${id}`)} isSponsored={(storeProfiles[store?.id || ''] as any)?.is_pinned} />
                                    {user?.id === store?.id && (
                                        <div style={{ display: 'flex', gap: 6, marginTop: 8 }}>
                                            {/* v12.72 — minWidth: 0 يمنع الأزرار من تمديد عمود الشبكة
                                                خارج الشاشة (كانت الصفحة كلها تفيض أفقياً) */}
                                            <button onClick={() => history.push(`/seller?tab=form&edit=${deal.id}&origin=active&source=store`)} style={{ flex: 1, minWidth: 0, padding: '6px 2px', fontSize: '0.75rem', borderRadius: 8, border: '1px solid var(--border-color)', background: 'var(--gray-100)', color: 'var(--text-primary)', fontWeight: 800 }}>✏️ {isRTL ? 'تعديل' : 'Edit'}</button>
                                            <button onClick={() => togglePauseDeal(deal)} disabled={busyDealId === deal.id} style={{ flex: 1, minWidth: 0, padding: '6px 2px', fontSize: '0.75rem', borderRadius: 8, border: '1px solid rgba(245, 158, 11, 0.3)', background: 'rgba(245, 158, 11, 0.15)', color: 'var(--secondary)', fontWeight: 800, opacity: busyDealId === deal.id ? 0.6 : 1 }}>{busyDealId === deal.id ? '⏳' : <>⏸️ {isRTL ? 'إيقاف' : 'Pause'}</>}</button>
                                            <button onClick={() => handleDeleteDeal(deal.id)} style={{ flex: 1, minWidth: 0, padding: '6px 2px', fontSize: '0.75rem', borderRadius: 8, border: '1px solid rgba(239, 68, 68, 0.3)', background: 'rgba(239, 68, 68, 0.15)', color: 'var(--danger)', fontWeight: 800 }}>🗑️ {isRTL ? 'حذف' : 'Del'}</button>
                                        </div>
                                    )}
                                </div>
                            )) : dealsGap ?? (activeSearch.active ? null :
                                <div style={{ gridColumn: 'span 2', textAlign: 'center', padding: '60px 20px', color: 'var(--text-muted)' }}>
                                    <div style={{ fontSize: '2.5rem', marginBottom: 12 }}>📦</div>
                                    <div style={{ fontWeight: 800 }}>{isRTL ? 'لا توجد عروض حالياً' : 'No active deals'}</div>
                                </div>
                            )}
                        </div>
                    </div>
                )}

                {viewTab === 'past' && (
                    <div className="animate-fade-in">
                        <div className="taki-deals-grid" style={{ display: 'grid', gap: 10 }}>
                            {pastSearch.rows.length > 0 ? pastSearch.rows.map(deal => (
                                <div key={deal.id} style={{ display: 'flex', flexDirection: 'column', opacity: 0.85 }}>
                                    <DealCard deal={deal} onClick={(id) => history.push(`/deal/${id}`)} isSponsored={(storeProfiles[store?.id || ''] as any)?.is_pinned} />
                                    {user?.id === store?.id && (
                                        <div style={{ display: 'flex', gap: 6, marginTop: 8 }}>
                                            {/* v12.72 — نفس أبعاد أزرار النشطة + minWidth: 0 (منع فيض
                                                الشبكة) + ⏳ أثناء الحفظ؛ الاختلاف الوحيد لون التفعيل/التجديد */}
                                            <button
                                                onClick={() => {
                                                    if (deal.status === 'paused') togglePauseDeal(deal);
                                                    else reActivateDeal(deal);
                                                }}
                                                disabled={busyDealId === deal.id}
                                                title={deal.status === 'paused' ? (isRTL ? 'استئناف العرض' : 'Resume Deal') : (isRTL ? 'تجديد العرض' : 'Renew Deal')}
                                                style={{ flex: 1, minWidth: 0, padding: '6px 2px', fontSize: '0.75rem', borderRadius: 8, border: deal.status === 'paused' ? '1px solid rgba(16, 185, 129, 0.3)' : '1px solid rgba(2, 132, 199, 0.3)', background: deal.status === 'paused' ? 'rgba(16, 185, 129, 0.15)' : 'rgba(2, 132, 199, 0.15)', color: deal.status === 'paused' ? 'var(--primary)' : '#0284c7', fontWeight: 800, opacity: busyDealId === deal.id ? 0.6 : 1 }}>
                                                {busyDealId === deal.id ? '⏳' : (deal.status === 'paused' ? (isRTL ? '▶️ تفعيل' : '▶️ Resume') : (isRTL ? '🔄 تجديد' : '🔄 Renew'))}
                                            </button>
                                            <button
                                                onClick={() => history.push(`/seller?tab=form&edit=${deal.id}&origin=expired&source=store`)}
                                                title={isRTL ? 'تعديل العرض' : 'Edit Deal'}
                                                style={{ flex: 1, minWidth: 0, padding: '6px 2px', fontSize: '0.75rem', borderRadius: 8, border: '1px solid var(--border-color)', background: 'var(--gray-100)', color: 'var(--text-primary)', fontWeight: 800 }}>
                                                ✏️ {isRTL ? 'تعديل' : 'Edit'}
                                            </button>
                                            <button
                                                onClick={() => handleDeleteDeal(deal.id)}
                                                title={isRTL ? 'حذف العرض' : 'Delete Deal'}
                                                style={{ flex: 1, minWidth: 0, padding: '6px 2px', fontSize: '0.75rem', borderRadius: 8, border: '1px solid rgba(239, 68, 68, 0.3)', background: 'rgba(239, 68, 68, 0.15)', color: 'var(--danger)', fontWeight: 800 }}>
                                                🗑️ {isRTL ? 'حذف' : 'Del'}
                                            </button>
                                        </div>
                                    )}
                                </div>
                            )) : dealsGap ?? (pastSearch.active ? null :
                                <div style={{ gridColumn: 'span 2', textAlign: 'center', padding: '60px 20px', color: 'var(--text-muted)' }}>
                                    <div style={{ fontSize: '2.5rem', marginBottom: 12 }}>📜</div>
                                    <div style={{ fontWeight: 800 }}>{isRTL ? 'لا توجد عروض سابقة' : 'No past deals'}</div>
                                </div>
                            )}
                        </div>
                    </div>
                )}

                {viewTab === 'reviews' && (
                    <div className="animate-fade-in">
                        {/* v16.93 (أمرُ ناصر) — بابُ «تقييمه مرّةً أخرى أو تعديلُ تعليقه»:
                            كلُّ منتجٍ شراه المشتري من هذا المتجر له تقييمٌ مستقلّ. */}
                        <MyStoreRatings
                            storeId={id}
                            userId={user?.id}
                            names={Object.fromEntries(deals.filter(d => d.storeId === id).map(d => [d.id, d.itemName]))}
                            isRTL={isRTL}
                        />
                        <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
                            {reviewSearch.rows.length > 0 ? reviewSearch.rows.map((r: any) => {
                                // The merchant viewing their own store can reply/edit/remove
                                // every review here, just like in the SellerDashboard
                                // "التقييمات" tab — so they never need to leave this page.
                                const canManage = user?.id === store?.id && !!r.id;
                                const isEditing = canManage && activeReplyId === r.id;
                                return (
                                <div key={r.id || r.date} style={{ background: 'var(--card-bg)', padding: 16, borderRadius: 20, border: '1px solid var(--border-color)', boxShadow: 'var(--shadow-sm)' }}>
                                    <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: 8 }}>
                                        <div style={{ fontWeight: 800, fontSize: '0.9rem' }}>{shownName(r.userName, isRTL)}</div>
                                        <div style={{ color: '#f59e0b', fontSize: '0.8rem' }}>{'★'.repeat(r.score)}{'☆'.repeat(5 - r.score)}</div>
                                    </div>
                                    {/* v12.90 — توضيح أنه اسم المنتج المُقيَّم لا اسم شخص (لبس ناصر) */}
                                    {r.itemName && (
                                        <div style={{ fontSize: '0.75rem', color: 'var(--text-secondary)', fontWeight: 700, marginBottom: 8 }}>
                                            🏷️ {isRTL ? 'المنتج: ' : 'Product: '}<span style={{ color: 'var(--primary)', fontWeight: 800 }}>{r.itemName}</span>
                                        </div>
                                    )}
                                    <p style={{ margin: 0, fontSize: '0.85rem', lineHeight: 1.6, color: 'var(--text-primary)', fontWeight: 500 }}>{r.comment}</p>
                                    <div style={{ marginTop: 8, fontSize: '0.75rem', color: 'var(--text-muted)', fontWeight: 700 }}>{r.date}</div>

                                    {/* Existing reply (shown when not actively editing).
                                        Merchant gets Edit + Remove controls inline. */}
                                    {r.reply && !isEditing && (
                                        <div style={{ marginTop: 12, padding: 12, background: 'var(--body-bg)', borderRadius: 12, borderRight: isRTL ? '3px solid var(--primary)' : 'none', borderLeft: !isRTL ? '3px solid var(--primary)' : 'none' }}>
                                            <div style={{ fontSize: '0.75rem', fontWeight: 800, color: 'var(--primary)', marginBottom: 4, display: 'flex', justifyContent: 'space-between', gap: 8, alignItems: 'center', flexWrap: 'wrap' }}>
                                                <span>💬 {canManage ? (isRTL ? 'ردك:' : 'Your reply:') : (isRTL ? 'رد المتجر:' : 'Store Reply:')}</span>
                                                {canManage && (
                                                    <div style={{ display: 'flex', gap: 6 }}>
                                                        <button
                                                            type="button"
                                                            onClick={() => {
                                                                setReplyDrafts(prev => ({ ...prev, [r.id]: r.reply || '' }));
                                                                setActiveReplyId(r.id);
                                                            }}
                                                            style={{ background: 'none', border: 'none', color: 'var(--primary)', fontWeight: 800, fontSize: '0.75rem', cursor: 'pointer' }}
                                                            aria-label={isRTL ? 'تعديل الرد' : 'Edit reply'}
                                                        >
                                                            ✏️ {isRTL ? 'تعديل' : 'Edit'}
                                                        </button>
                                                        <button
                                                            type="button"
                                                            onClick={async () => {
                                                                const ok = await customConfirm(isRTL ? 'حذف هذا الردّ؟' : 'Remove this reply?');
                                                                if (ok) await addReply(r.dealId, r.id, '');
                                                            }}
                                                            style={{ background: 'none', border: 'none', color: 'var(--text-muted)', fontWeight: 700, fontSize: '0.75rem', cursor: 'pointer' }}
                                                            aria-label={isRTL ? 'حذف الرد' : 'Remove reply'}
                                                        >
                                                            ✕ {isRTL ? 'حذف' : 'Remove'}
                                                        </button>
                                                    </div>
                                                )}
                                            </div>
                                            <div style={{ fontSize: '0.8rem', color: 'var(--text-secondary)', fontWeight: 600 }}>{r.reply}</div>
                                        </div>
                                    )}

                                    {/* Compose UI — handles both first-reply and edit
                                        modes. When editing, the textarea is pre-filled
                                        with the existing reply so the merchant can tweak
                                        wording without retyping (true "high flexibility").
                                        Cancel just closes — it never deletes existing data. */}
                                    {canManage && isEditing && (
                                        <div style={{ marginTop: 12 }}>
                                            <textarea maxLength={4000}
                                                value={replyDrafts[r.id] || ''}
                                                onChange={e => setReplyDrafts({ ...replyDrafts, [r.id]: e.target.value })}
                                                placeholder={isRTL ? 'اكتب ردك على هذا التعليق...' : 'Write your reply...'}
                                                style={{ width: '100%', padding: 12, borderRadius: 12, border: '1.5px solid var(--gray-200)', minHeight: 70, outline: 'none', resize: 'vertical', fontSize: '0.9rem' }}
                                            />
                                            <div style={{ display: 'flex', gap: 8, marginTop: 8 }}>
                                                <button
                                                    type="button"
                                                    onClick={async () => {
                                                        const text = (replyDrafts[r.id] || '').trim();
                                                        if (!text) return;
                                                        if (!(await addReply(r.dealId, r.id, text))) return;
                                                        setReplyDrafts(prev => { const n = { ...prev }; delete n[r.id]; return n; });
                                                        setActiveReplyId(null);
                                                    }}
                                                    style={{ flex: 1, padding: '10px', borderRadius: 12, background: 'var(--primary)', color: 'white', fontWeight: 800, border: 'none', fontSize: '0.9rem', cursor: 'pointer' }}
                                                >
                                                    {r.reply ? (isRTL ? '💾 حفظ التعديل' : '💾 Save edit') : (isRTL ? '💬 إرسال الردّ' : '💬 Send reply')}
                                                </button>
                                                <button
                                                    type="button"
                                                    onClick={() => {
                                                        setActiveReplyId(null);
                                                        setReplyDrafts(prev => { const n = { ...prev }; delete n[r.id]; return n; });
                                                    }}
                                                    style={{ padding: '10px 14px', borderRadius: 12, background: 'var(--gray-100)', color: 'var(--text-secondary)', fontWeight: 800, border: 'none', fontSize: '0.9rem', cursor: 'pointer' }}
                                                >
                                                    {isRTL ? 'إلغاء' : 'Cancel'}
                                                </button>
                                            </div>
                                        </div>
                                    )}

                                    {/* "Reply" affordance when no reply exists yet. */}
                                    {canManage && !r.reply && !isEditing && (
                                        <button
                                            type="button"
                                            onClick={() => setActiveReplyId(r.id)}
                                            style={{ marginTop: 10, padding: '6px 14px', borderRadius: 10, background: 'var(--body-bg)', border: '1px solid var(--gray-200)', color: 'var(--primary)', fontSize: '0.8rem', fontWeight: 800, cursor: 'pointer' }}
                                        >
                                            💬 {isRTL ? 'الردّ على هذا التعليق' : 'Reply to this review'}
                                        </button>
                                    )}
                                </div>
                                );
                            }) : dealsGap ?? (unrated || reviewSearch.active ? null : (
                                <div style={{ textAlign: 'center', padding: '60px 20px', color: 'var(--text-muted)' }}>
                                    <div style={{ fontSize: '2.5rem', marginBottom: 12 }}>💬</div>
                                    <div style={{ fontWeight: 800 }}>{isRTL ? 'لا توجد تقييمات بعد' : 'No reviews yet'}</div>
                                </div>
                            ))}
                            {unrated && !lost && <LoadFailed isRTL={isRTL} what={{ ar: 'التقييمات', en: 'the reviews' }} onRetry={loaded.retry} />}
                        </div>
                    </div>
                )}
            </div>

            {showReport && (
                <ReportDialog
                    reportedId={id}
                    reportedRole="seller"
                    reportedName={store?.name}
                    isRTL={isRTL}
                    onClose={() => setShowReport(false)}
                />
            )}

            {/* v13.66 — «اعرض كل المواقع على الخريطة»: نفس الفروع المعروضة في
                البطاقة أعلاه، بدبابيسها الحقيقية داخل التطبيق. */}
            {showBranchMap && (
                <StoreBranchesMap
                    branches={mapBranches}
                    storeName={store?.name || ''}
                    isRTL={isRTL}
                    onClose={() => setShowBranchMap(false)}
                />
            )}

            <BottomNav />
        </div>
    );
};

export default StoreDetails;
