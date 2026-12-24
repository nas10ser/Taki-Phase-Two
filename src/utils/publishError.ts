/**
 * publishError — سببُ رفض النشر، بعبارةٍ يفهمها التاجر (v14.95)
 * ═══════════════════════════════════════════════════════════════════════════
 * حارسا `deals` الجديدان يرفعان استثناءً **بالعربي** من القاعدة، ولو وصل خاماً
 * إلى التاجر لصار «تعذّر حفظ العرض في قاعدة البيانات.» متبوعاً بنصٍّ لا يقول
 * له ماذا يفعل. فهذه الدالّة تحوّل الرمز/النصّ إلى عبارةٍ فيها **الخطوة
 * التالية**، وتُرجع `null` لأي شيءٍ لا تعرفه — فيبقى بديلُ المنادي كما هو.
 *
 * 🪤 لماذا تُطابَق الرموز **والنصّ** معاً: PostgREST يسلّم `code` و`message` في
 *    حقلين، و`dealRepository.save` ترمي الكائن كما هو، فالمنادي قد يمرّر
 *    `error.message` وحده. فمرِّر ما شئت — `msg` أو `` `${code} ${msg}` `` —
 *    والدالّة تلتقط الاثنين. (أرخصُ من فرض شكلٍ على كل منادٍ ثم نسيانه.)
 *
 * 🪤 والتطبيع ليس تجميلاً: نصّ القاعدة يحمل الشدّة («موثّق» · «يُحدَّد»)، وأي
 *    مطابقةٍ حرفيّةٍ تنكسر بحركةٍ واحدة تُضاف أو تُحذف في هجرةٍ لاحقة.
 */

/**
 * أهي جملةٌ كتبها حرّاسُنا للناس؟
 * 🔴 و«فيها حرفٌ عربيّ» **ليست** القاعدة (صُحّح في نفس اليوم بعد قياس): رسالةُ بوستجرس الإنجليزيّة قد
 *    تضمّ قيمةَ المستخدم كما كتبها، فـ`invalid input syntax for type numeric: "٥٠"` كانت تُعرض وكأنها
 *    نصيحتُنا. والأسوأ أن كتلة `\u0600-\u06FF` **تشمل الأرقام العربيّة** (٠-٩ عند U+0660)، فرقمٌ واحدٌ
 *    كان يكفي لتمريرها. ⇒ المعيار: حروفٌ عربيّةٌ **صِرفة** (بلا أرقام)، و**أكثر** من اللاتينيّة.
 */
export const isOurArabic = (x: string): boolean => {
    const ar = (x.match(/[\u0621-\u064A]/g) || []).length;
    const la = (x.match(/[A-Za-z]/g) || []).length;
    return ar >= 8 && ar > la;
};

/** ردٌّ عربيٌّ لا ترجمةَ له عندنا، أمام قارئٍ إنجليزيّ: يُعرض كما كُتب **موسوماً بلغته**، ولا يُخفى (v17.41). */
export const arabicReply = (text: string): string => `TAKI’s reply (in Arabic):\n${text}`;

/** يُسقط الحركات والتطويل، ويوحّد الهمزات — مطابقةٌ لا تنكسر بشدّة. */
const norm = (s: string): string =>
    s.replace(/[ً-ْٰـ]/g, '')
     .replace(/[أإآ]/g, 'ا')
     .replace(/\s+/g, ' ')
     .trim();

/**
 * جملةُ القاعدة: التكرارُ اليوميّ مع «بالأيام» و«بالتاريخ» وحدهما (v17.25).
 * مصدرٌ واحدٌ لموضعين: رسالةُ رفض الحفظ أدناه، وما يظهر مكانَ حقل التكرار في
 * نموذج المنتج (`DailyWindowsField`) حين يختار التاجر نظاماً آخر.
 * 🪤 هنا لا في `dealWindow.ts`: هذا الملفّ في حزمة الدخول (يستورده AppContext)،
 *    واستيرادُ `dealWindow` منه يجرّه مع `workingHours` إلى حمل كلّ زائر.
 */
export const windowsRuleLabel = (isRTL: boolean): string => isRTL
    ? '🔁 التكرار اليوميّ يعمل مع الانتهاء «بالأيام» أو «بالتاريخ» فقط.'
    : '🔁 Daily repeat works only with “By Days” or “By Date” expiry.';

/**
 * رقمُ السجلّ يُعتمد من طلب التوثيق وحده (`taki_guard_store_cr`، HINT `P0023`). مصدرٌ واحدٌ لموضعين:
 * رسالةُ الرفض أدناه، وما يظهر مكانَ حقل السجلّ في محرّر صفحة المتجر (v17.32 — كان حقلاً يُكتب فيه
 * ويُرسَل فترفضه القاعدة، والمحرّرُ يبتلع الرفض ويقول «تم الحفظ»).
 */
export const crByVerificationText = (isRTL: boolean): string => isRTL
    ? '🪪 رقم السجل لا يُكتب يدوياً — يُعتمد من طلب التوثيق وحده، لأنه يُطبع على فواتير عملائك.\n\nأرسله من بطاقة التوثيق أعلى «لوحتي».'
    : '🪪 The registration number cannot be typed in by hand — it is set only by an approved verification request, because it is printed on your customers’ invoices.\n\nSend it from the verification card at the top of your “Dashboard”.';

/**
 * رفضُ تعديل عرضٍ أو تفعيله لحدّ المواقع في الباقة (v12.32 · v13.16).
 * القاعدةُ تقول العددين: `Plan allows N distinct locations; this deal needs M.` — وعرضٌ منشورٌ
 * في مواقعَ أكثرَ من الباقة (خُفّضت باقتُه) يُصلَح من العرض نفسِه، لا باختيار موقعٍ آخر.
 * 🔴 كانت العربيّةُ ثلاثَ رسائلَ دقيقة والإنجليزيّةُ جملةً عامّة لا تقول العدد ولا الخطوة (v17.41).
 */
export function locationLimitText(raw: string, isRTL: boolean): string {
    const cap = Number(raw.match(/allows\s+(\d+)\s+distinct/i)?.[1] ?? 0);
    const need = Number(raw.match(/needs\s+(\d+)/i)?.[1] ?? 0);
    const one = cap === 1;

    if (need > 1 && cap > 0 && need > cap) {
        return isRTL
            ? `⚠️ هذا العرض منشور في ${need} مواقع، وباقتك الحالية تسمح بـ${one ? 'موقع واحد فقط' : `${cap} مواقع`}.\n\nافتح «تعديل» على العرض وأزل المواقع الزائدة من قسم «انشر نفس العرض في عدة مواقع» حتى يصبح العدد ${one ? 'موقعاً واحداً' : `${cap} أو أقل`}، ثم احفظ. وللمزيد من المواقع رقِّ باقتك من «الاشتراك».`
            : `⚠️ This deal is published at ${need} locations, and your current plan allows ${one ? 'one location only' : `${cap} locations`}.\n\nOpen “Edit” on the deal and remove the extra locations from “Publish this deal at multiple locations” until ${one ? 'only one is left' : `${cap} or fewer are left`}, then save. For more locations, upgrade your plan from “Subscription”.`;
    }
    if (one) {
        return isRTL
            ? '⚠️ اشتراكك بموقع واحد فقط.\n\nهذا العرض في موقع مختلف عن منتجاتك النشطة — استخدم نفس موقع المنتج الأول، أو أوقف/احذف منتجات الموقع الحالي أولاً لتتمكن من اختيار موقع آخر. وللمزيد من المواقع رقِّ باقتك من «الاشتراك».'
            : '⚠️ Your plan covers one location only.\n\nThis deal is at a different location from your active products — use the same location as your first product, or pause or delete the products at the current location before choosing another. For more locations, upgrade your plan from “Subscription”.';
    }
    return isRTL
        ? `⚠️ وصلت لحد المواقع المسموح في باقتك${cap > 1 ? ` (${cap} مواقع)` : ''}.\n\nاختر موقعاً من مواقعك الحالية، أو أوقف/احذف كل منتجات أحد المواقع لتفريغ خانة قبل تفعيل عرض في موقع جديد. وللمزيد من المواقع رقِّ باقتك من «الاشتراك».`
        : `⚠️ You have reached your plan’s location limit${cap > 1 ? ` (${cap} locations)` : ''}.\n\nPick one of your current locations, or pause or delete all products at one of them to free a slot before activating a deal at a new location. For more locations, upgrade your plan from “Subscription”.`;
}

export function publishErrorMessage(msg: string, isRTL: boolean): string | null {
    const raw = String(msg || '');
    if (!raw) return null;
    const n = norm(raw);

    // ── حدّ المواقع (قائم منذ v12.32) — نفسُ نصّ AppContext حرفاً بحرف ──────
    if (/LOCATION_LIMIT_EXCEEDED/i.test(raw)) {
        return isRTL
            ? '⚠️ وصلت لحد المواقع المسموح في باقتك.\n\nاختر موقعاً من مواقعك الحالية، أو احذف كل منتجات أحد المواقع الشاغرة لتفريغ خانة قبل إضافة موقع جديد. للترقية لباقة أكبر تواصل مع إدارة تاكي.'
            : '⚠️ You\'ve reached your package\'s location limit.\n\nPick one of your existing locations, or free a vacant slot first. Contact TAKI admin to upgrade.';
    }

    // ── P0022 — الحساب ليس حساب تاجر أصلاً ────────────────────────────────
    if (/\bP0022\b/.test(raw) || /ليس حساب تاجر/.test(n)) {
        return isRTL
            ? '⚠️ هذا الحساب ليس حساب تاجر، فلا يُنشر منه عرض.\n\nإن كنت تاجراً فتواصل مع إدارة تاكي لتحويل حسابك إلى حساب متجر.'
            : '⚠️ This is not a merchant account, so it cannot publish a deal.\n\nIf you are a merchant, contact TAKI support to switch your account to a store account.';
    }

    // ── P0035 — حسابُ الإدارة لا ينشر (v17.33 · `taki_guard_admin_not_merchant`) ─
    // 🪤 بالرمز أو بجملة الحارس بعينها: رسالتُه عربيّةٌ فكانت تُعرض كما هي للواجهة الإنجليزيّة.
    if (/\bP0035\b/.test(raw) || /حساب الاداره لا ينشر/.test(n.replace(/ة/g, 'ه'))) {
        return isRTL
            ? '⚠️ حساب الإدارة لا ينشر عروضاً.\n\nادخل بحساب تاجر وانشر العرض منه.'
            : '⚠️ The admin account does not publish deals.\n\nSign in with a merchant account and publish the deal from it.';
    }

    // ── P0024 — متجرٌ غير موثّق (يُفحص قبل P0023: نصّه يذكر «التوثيق» أيضاً) ─
    if (/\bP0024\b/.test(raw) || /غير موثق/.test(n)) {
        return isRTL
            ? '🪪 لم يُنشر عرضك: متجرك غير موثّق بعد.\n\nافتح «لوحتي»، وأرسل رقم سجلك والاسم المسجَّل من بطاقة «وثّق متجرك» أعلى الصفحة. تصلك النتيجة إشعاراً، وتُنشر عروضك بضغطة بعدها.\n\n(عروضك المنشورة سابقاً تبقى تعمل كما هي.)'
            : '🪪 Your deal was not published: your store is not verified yet.\n\nOpen your “Dashboard” and send your registration number and registered name from the “Verify your store” card at the top. You will get the result as a notification, and can publish right after.\n\n(Deals already published keep working.)';
    }

    // ── P0023 — رقم السجل لا يُكتب يدوياً ─────────────────────────────────
    if (/\bP0023\b/.test(raw) || /رقم السجل/.test(n)) return crByVerificationText(isRTL);

    // ── SUBSCRIPTION_REQUIRED — دائمٌ لا عابر، و«حاول بعد قليل» نصيحةٌ لا تنجح ─
    if (/SUBSCRIPTION_REQUIRED/i.test(raw)) {
        return isRTL
            ? '🔒 اشتراكك منتهي — لا يمكن نشر عرضٍ أو تعديله قبل تجديده.\n\nجدّده من بطاقة الاشتراك أعلى «لوحتي»، ثم احفظ مرّةً أخرى.'
            : '🔒 Your subscription has expired — deals cannot be published or edited until it is renewed.\n\nRenew it from the subscription card at the top of your “Dashboard”, then save again.';
    }

    // ── P0018 — حسابٌ موقوف. ⛔ لا ⚠️: وقفٌ تامٌّ لا عطلٌ يُعاد معه ───────────
    if (/\bP0018\b/.test(raw) || /حسابك موقوف/.test(n)) {
        return isRTL
            ? '⛔ حسابك موقوف، فلا يمكن نشر العروض ولا تعديلها.\n\nراسل إدارة تاكي من «أرسل شكوى للإدارة» أسفل صفحة «حسابي» لمعرفة السبب وطلب المراجعة.'
            : '⛔ Your account is suspended, so deals cannot be published or edited.\n\nWrite to TAKI from “Send a complaint” at the bottom of “Profile” to ask why and request a review.';
    }

    // ── التكرارُ اليوميّ مع «بالأيام» و«بالتاريخ» وحدهما (v17.25 · أمرُ ناصر) ──
    // 🪤 يُطابَق بالرمز أو بجملةِ هذا الحارس بعينها — لا بـ«التكرار اليومي»
    //    وحدها: رسائلُ `bad_daily_windows` تحملها أيضاً، ولكلٍّ منها نصُّه الصحيح.
    //    و`windows_vs_hours` رمزُ v16.85 للحالة نفسِها مع «بالساعات».
    if (/windows_need_days_or_date|windows_vs_hours/.test(raw) || /يعمل مع الانتهاء/.test(n)) {
        return isRTL
            ? `${windowsRuleLabel(true)}\n\nاختر أحدهما من «نظام انتهاء العرض»، أو أطفئ التكرار اليوميّ ثمّ احفظ.`
            : `${windowsRuleLabel(false)}\n\nPick one of them under “Offer Expiry System”, or switch daily repeat off, then save.`;
    }

    // ── أوقاتٌ يوميّةٌ لا تصحّ: للعربيّ جملةُ القاعدة نفسُها (عشرٌ في `taki_valid_daily_windows`)، ولغيره شروطُها ──
    if (!isRTL && /bad_daily_windows/.test(raw)) {
        return '⏰ The daily times were not accepted.\n\nEach period needs a start and an end, the end must be after the start, and a second period must start after the first one ends — two periods a day at most.';
    }

    // ── الموسم: مشاركتُه مغلقة، أو تاريخُ اليوم خارج نافذتها (`tr_validate_deal_season`) ──
    if (/العروض لهذا الموسم غير متاحة/.test(n)) {
        return isRTL
            ? '🗓️ إضافة العروض لهذا الموسم غير متاحة الآن — انتظر إعلان فتح باب المشاركة.'
            : '🗓️ Adding deals to this season is not open yet — wait until TAKI announces that joining is open.';
    }
    const season = n.match(/نافذة اضافة عروض الموسم من (\S+) الى (\S+)/);
    if (season) {
        return isRTL
            ? `🗓️ إضافة عروض هذا الموسم من ${season[1]} إلى ${season[2]}، وتاريخُ اليوم خارج هذه المدّة.`
            : `🗓️ Deals can be added to this season from ${season[1]} to ${season[2]}, and today is outside those dates.`;
    }

    // ── v17.42 — ما يفحصه الخادمُ قبل الحفظ: طولُ النصّ (P0039) · صورةٌ لم تُرفع (P0040) · خياراتٌ ناقصة (P0041) · العدد (P0011) ──
    if (/\bP0039\b/.test(raw)) {
        const most = Number(raw.match(/\((\d+) حرف/)?.[1] ?? 0);
        if (most) {
            return isRTL
                ? `✂️ لم يُحفظ: نصٌّ أطولُ من المسموح (${most} حرف كحدٍّ أقصى).\n\nاختصره ثم احفظ مرّةً أخرى.`
                : `✂️ Not saved: one of the texts is too long (${most} characters at most).\n\nShorten it, then save again.`;
        }
        return isRTL
            ? '✂️ لم يُحفظ: البياناتُ أكبرُ من المسموح.\n\nقلّل النصوص أو الخيارات ثم احفظ مرّةً أخرى.'
            : '✂️ Not saved: this is more than can be saved at once.\n\nShorten the texts or remove some options, then save again.';
    }
    if (/\bP0040\b/.test(raw)) {
        return isRTL
            ? '🖼️ لم يُحفظ: صورةٌ من صور العرض لم يكتمل رفعُها.\n\nاحذفها ثم أضفها من جديد، واحفظ.'
            : '🖼️ Not saved: one of the deal’s photos did not finish uploading.\n\nRemove it, add it again, then save.';
    }
    if (/\bP0041\b/.test(raw)) {
        return isRTL
            ? '⚠️ لم يُحفظ: خياراتُ العرض أو فروعُه لم تصل كاملة.\n\nحدّث الصفحة، وراجع الخيارات والفروع، ثم احفظ.'
            : '⚠️ Not saved: the deal’s options or branches did not arrive complete.\n\nRefresh the page, check the options and branches, then save.';
    }
    if (/\bP0011\b/.test(raw)) {
        return isRTL
            ? '⏳ محاولات كثيرة خلال وقت قصير — انتظر قليلاً ثم أعد المحاولة.'
            : '⏳ Too many attempts in a short time — wait a little, then try again.';
    }

    // ── 42501 — رفضُ صلاحيّة. دائمٌ كذلك: الجلسةُ لم تعد تخصّ هذا المتجر ────
    if (/\b42501\b/.test(raw) || /row-level security/i.test(raw)) {
        return isRTL
            ? '⚠️ لم يُحفظ — الجلسة لم تَعُد صالحة لهذا المتجر.\n\nاخرج من حسابك ثم ادخل مرّةً أخرى، وأعِد الحفظ.'
            : '⚠️ Not saved — this session is no longer valid for this store.\n\nSign out, sign back in, and save again.';
    }

    return null;
}

/**
 * saveErrorMessage — ما يُعرض للتاجر حين يرفض الخادمُ حفظاً (v15.84)
 * ═══════════════════════════════════════════════════════════════════════════
 * 🔴 **أمرُ ناصر (٩ نوفمبر ٢٠٢٦): «قاعدة البيانات» تُحذف من كلّ ما يراه
 *    المستخدم.** كان التاجر يرى: «⚠️ تعذّر حفظ التغيير في قاعدة البيانات.»
 *    ثمّ بين قوسين الجملةَ الوحيدة المفيدة. والجملةُ الأولى لا تقول له شيئاً
 *    يفعله، و«قاعدة البيانات» ليست من شأنه أصلاً.
 *
 * 🔴 **ولا يكفي حذفُ السطر**: لو حُذف وحده لصار التنبيهُ فارغاً حين لا يحمل
 *    الخطأُ نصّاً (شبكةٌ مقطوعة · رفضٌ بلا رسالة)، و«زرٌّ صامت» أسوأ من
 *    مصطلحٍ ثقيل. فالترتيبُ ثلاثُ درجات:
 *      ١) سببٌ معروف  ⇒ `publishErrorMessage` (فيه **الخطوة التالية**).
 *      ٢) رسالةٌ عربيّة من حرّاسنا ⇒ تُعرض كما هي، فهي مكتوبةٌ للتاجر أصلاً —
 *         ولمن واجهتُه إنجليزيّة: ما لم يتمّ بلغته، ثمّ الردُّ موسوماً بلغته (v17.41).
 *      ٣) غيرُ ذلك (إنجليزيٌّ تقنيّ أو فارغ) ⇒ جملةٌ بشريّةٌ بلا مصطلحات.
 *
 * 🪤 و`hint` تُقرأ مع `message`: PostgREST **لا يُمرّر إلا `P0001`**، وكلُّ
 *    رمزٍ آخر عندنا يسافر داخل `HINT`. فقراءةُ الرسالة وحدها تُضيّع السبب.
 */
export function saveErrorMessage(err: any, isRTL: boolean): string {
    const code = String((err && err.code) || '');
    const msg  = String((err && err.message) || '');
    const hint = String((err && err.hint) || '');

    const known = publishErrorMessage(`${code} ${msg} ${hint}`, isRTL);
    if (known) return known;

    // رسائلُ حرّاسنا مكتوبةٌ بالعربيّة للتاجر — تُعرض وحدها بلا إطارٍ تقنيّ.
    const human = [msg, hint].map((x) => x.trim()).find(isOurArabic);
    if (human) {
        if (!isRTL) return `⚠️ The change was not saved.\n\n${arabicReply(human)}`;
        // 🪤 ولا تُضاعَف العلامة: نصُّ القاعدة قد يبدأ برمزٍ أصلاً («🪪» · «⚠️»).
        return /^[A-Za-z\u0600-\u06FF0-9(]/.test(human) ? `⚠️ ${human}` : human;
    }

    return isRTL
        ? '⚠️ لم يُحفظ التغيير — حاول مرّةً أخرى بعد قليل.'
        : '⚠️ The change was not saved — please try again shortly.';
}

export default publishErrorMessage;
