/**
 * flows/whatsapp.js — قناة واتساب الكاملة (WhatsApp Cloud API)  |  TAKI v11.93
 * ═══════════════════════════════════════════════════════════════════════════
 * تطابق تامّ مع بوت تيليجرام (مشتري + تاجر) مصمَّم على قيود واتساب — تعيد استخدام
 * نفس دوال Supabase (محايدة للهوية عبر `p_whatsapp_id`) ونفس محرّك i18n (tr + wa_*).
 *
 * قواعد تفادي أخطاء تيليجرام التاريخية (مطبّقة هنا):
 *   • نصّ عادي + *غامق بنجمة واحدة* — لا MarkdownV2 ولا هروب إطلاقاً.
 *   • كل حقل يُقتطع تلقائياً لحدود واتساب (trunc) فلا يُسقط نصٌّ طويل رسالةً كاملة
 *     (نظير فخّ «اختفاء التفاصيل/الفوتر» في تيليجرام).
 *   • كل شاشة فيها مخرج رجوع/قائمة (صفّ «🏠» في القوائم أو زر رجوع) — لا طريق مسدود.
 *   • الهوية عبر p_whatsapp_id في كل RPC — صفر تكرار لمنطق الأعمال.
 *   • مالك المتجر عبر ownsStore() (لا user_type==='seller') — تفادي فخّ الأدمن المالك.
 *   • try/catch حول كل تدفّق — لا تُسقط رسالةٌ بقيّةَ المعالجة.
 *   • كل نصّ ثنائي اللغة عبر tr() (ar/en) — لا مفاتيح يتيمة (مُتحقَّق آلياً).
 *
 * الجلسة بالرقم عبر مخزن lib/session المشترك بمفتاح 'wa:'+phone (نفس TTL/الاكتساح).
 */
const C      = require('../lib/catalog');
const G      = require('../lib/geo');
const F      = require('../lib/format');
const HRS    = require('../lib/hours');
const I18N   = require('../lib/i18n');
const CHATV = require('../lib/chatView'); const STK = require('../lib/stockView'); const GATE = require('../lib/publishGate');   // v14.94 — بوّابة التوثيق/الإقرار قبل النشر (مشتركة مع تيليجرام)
const GEO_EN = require('../lib/geoNames.json');
const { getSession } = require('../lib/session');
// v14.06 — قرار عرض التوصيل: نفس ملف تيليجرام حرفاً بحرف (البوتان توأمان)
const DLV    = require('../lib/delivery');
// v14.06 — فاتورة PDF: نفس مستند الموقع (باركود الطلب + رموز الكاشير).
const INV = require('../lib/invoicePdf');
// v14.12 — مهلة الحجز من لوحة المدير: نفس الوحدة التي يستعملها تيليجرام
// (نفس العملية ⇒ نفس التخزين المؤقت)، فلا تفترق قناةٌ عن أختها في الوعد.
const HOLDS = require('../lib/holds');

const { catLabel, CAT, genderLabel, GENDER } = C;
const { dirLink, fmtKm, remainingText, resolveGoogleLocation } = G;
const { sanitize, money, prepLabel, statusLabel, fmtDate, fmtDay, DIV,
        normalizeDigits, isPrice, isQty, parseFlexibleDate, priceBlock, authText } = F;
const tr = I18N.tr;
const numOf = txt => +normalizeDigits(txt);

// حدود حقول واتساب (نقتطع دفاعياً كي لا يُسقِط اسمٌ طويل رسالةً كاملة).
const LIM = { text: 4096, body: 1024, header: 60, footer: 60, btnTitle: 20, rowTitle: 24, rowDesc: 72, listBtn: 20, caption: 1024, rows: 10 };
const trunc = (s, n) => { s = String(s == null ? '' : s); return s.length <= n ? s : s.slice(0, n - 1) + '…'; };
const cur = () => (I18N.lang() === 'en' ? 'SAR' : 'ر.س');           // عملة حسب اللغة
const MAX_IMAGES = 4;
const YEAR_MIN = 525600, DAY_MS = 86400000, MIN_LEAD = 10 * 60_000;
// DD-MM-YYYY in Riyadh time (UTC+3) for dynamic, never-stale date examples. v12.09
const dmyWA = (ms) => { const d = new Date(ms + 3 * 3600_000); return `${String(d.getUTCDate()).padStart(2, '0')}-${String(d.getUTCMonth() + 1).padStart(2, '0')}-${d.getUTCFullYear()}`; };

/**
 * إنشاء قناة واتساب. deps: { rpc, APP_URL, botBookedBarcodes }.
 * بيانات الاعتماد تُقرأ من البيئة هنا — القناة خاملة تماماً حتى تُضبط.
 */
function create(deps) {
    const { rpc, APP_URL, SEASON } = deps;
    const botBookedBarcodes = deps.botBookedBarcodes || new Set();
    // كبح تتبع «فتح البوت» في الذاكرة (رقم الواتساب → آخر تسجيل). v12.50
    const openTrackAt = new Map();
    const PHONE_ID = process.env.WHATSAPP_PHONE_NUMBER_ID || '';
    const TOKEN    = process.env.WHATSAPP_ACCESS_TOKEN || '';
    const GATEWAY  = process.env.BOT_GATEWAY_SECRET || '';
    const SB_URL   = process.env.SUPABASE_URL || '';
    const SB_KEY   = process.env.SUPABASE_ANON_KEY || '';
    const enabled = () => !!(PHONE_ID && TOKEN);
    const W = path => APP_URL + path;

    // ── مفتاح إيقاف الأدمن (DB) — نظير bot_is_enabled لتيليجرام ────────────────
    // يُستفتى wa_bot_is_enabled() مع تخزين ~45s فهو شبه مجاني. عند الإيقاف يتوقّف
    // البوت عن الرد، وإعادة التفعيل من لوحة التحكم تُحييه ضمن نافذة التخزين بلا نشر.
    // الافتراضي خامل (false) لأن واتساب اختياري؛ نُبقي آخر قيمة معروفة عند فشل عابر. v11.97
    let _waEnabled = false, _waEnabledAt = 0;
    async function killSwitchOn() {
        const now = Date.now();
        if (now - _waEnabledAt < 45_000) return _waEnabled;
        _waEnabledAt = now;
        try { const v = await rpc('wa_bot_is_enabled', {}); if (typeof v === 'boolean') _waEnabled = v; }
        catch { /* keep last-known on a transient RPC failure */ }
        return _waEnabled;
    }

    // ── الإرسال منخفض المستوى (no-op حتى تُضبط البيانات) ──────────────────────
    // v12.77 — مهلة ١٥ ثانية على كل نداء خارجي: اتصال معلّق كان يجمّد
    // معالجة رسالة المستخدم بلا نهاية.
    // 🔴 v15.79 — وكان توأماً حرفياً لنسخة `bot.js`، وفيهما نفسُ العيب:
    //    `.finally(clearTimeout)` تُمسح المهلةَ عند الترويسات، فـ`r.json()`
    //    و`r.text()` بعدها بلا مهلةٍ إطلاقاً. صارت موضعاً واحداً — ونسختان
    //    تنحرفان (درسُ `chatView.js`). التفصيلُ في `lib/httpDeadline.js`.
    const { fetchWithDeadline: fetchWithTimeout } = require('../lib/httpDeadline');
    async function sendWA(to, payload) {
        if (!enabled()) return null;
        try {
            const r = await fetchWithTimeout(`https://graph.facebook.com/v22.0/${PHONE_ID}/messages`, {
                method: 'POST',
                headers: { Authorization: `Bearer ${TOKEN}`, 'Content-Type': 'application/json' },
                body: JSON.stringify({ messaging_product: 'whatsapp', recipient_type: 'individual', to, ...payload }),
            });
            if (!r.ok) { console.warn('WA send:', r.status, (await r.text().catch(() => '')).slice(0, 200)); return null; }
            return r.json();
        } catch (e) { console.error('WA error:', e.message); return null; }
    }

    // ── مُغلِّفات الرسائل (كلها تقتطع لحدود واتساب) ───────────────────────────
    const sendText = (to, body) => sendWA(to, { type: 'text', text: { body: trunc(body, LIM.text), preview_url: true } });

    function sendList(to, { header, body, footer, button, sections }) {
        // اقتطاع الصفوف إلى ١٠ كحدّ أقصى عبر كل الأقسام (حدّ واتساب الصارم).
        let left = LIM.rows;
        const secs = [];
        for (const sec of (sections || [])) {
            if (left <= 0) break;
            const rows = (sec.rows || []).slice(0, left);
            left -= rows.length;
            if (rows.length) secs.push({ title: sec.title ? trunc(sec.title, LIM.rowTitle) : undefined, rows });
        }
        const interactive = {
            type: 'list',
            body: { text: trunc(body, LIM.body) },
            action: { button: trunc(button || tr('wa_menu_btn'), LIM.listBtn), sections: secs.length ? secs : [{ rows: [row('wa:menu', tr('wa_row_menu'), '')] }] },
        };
        if (header) interactive.header = { type: 'text', text: trunc(header, LIM.header) };
        if (footer) interactive.footer = { text: trunc(footer, LIM.footer) };
        return sendWA(to, { type: 'interactive', interactive });
    }

    function sendButtons(to, { header, body, footer, buttons }) {
        const interactive = {
            type: 'button',
            body: { text: trunc(body, LIM.body) },
            action: { buttons: buttons.slice(0, 3).map(b => ({ type: 'reply', reply: { id: trunc(b.id, 200), title: trunc(b.title, LIM.btnTitle) } })) },
        };
        if (header) interactive.header = { type: 'text', text: trunc(header, LIM.header) };
        if (footer) interactive.footer = { text: trunc(footer, LIM.footer) };
        return sendWA(to, { type: 'interactive', interactive });
    }

    const sendImage = (to, link, caption) => sendWA(to, { type: 'image', image: { link, caption: trunc(caption, LIM.caption) } });

    /**
     * v14.06 — إرسال ملف PDF. واتساب لا يقبل الملف داخل رسالة: يُرفع أولاً إلى
     * وسائط الرقم (`/media`) فيعيد معرّفاً، ثم تُرسل الرسالة بذلك المعرّف.
     * يُرجع null عند أي فشل ليسقط المُستدعي للنصّ بدل أن يبقى المستخدم بلا فاتورة.
     */
    async function sendDocument(to, buffer, filename, caption) {
        if (!enabled() || !buffer) return null;
        try {
            const fd = new FormData();
            fd.append('messaging_product', 'whatsapp');
            fd.append('type', 'application/pdf');
            fd.append('file', new Blob([buffer], { type: 'application/pdf' }), filename);
            const up = await fetchWithTimeout(`https://graph.facebook.com/v22.0/${PHONE_ID}/media`, {
                method: 'POST', headers: { Authorization: `Bearer ${TOKEN}` }, body: fd,
            });
            if (!up.ok) { console.warn('WA media upload:', up.status, (await up.text().catch(() => '')).slice(0, 200)); return null; }
            const mj = await up.json().catch(() => ({}));
            if (!mj || !mj.id) return null;
            return await sendWA(to, { type: 'document', document: { id: mj.id, filename, caption: trunc(caption || '', LIM.caption) } });
        } catch (e) { console.warn('WA sendDocument:', e.message); return null; }
    }
    const askLocation = to => sendWA(to, {
        type: 'interactive',
        interactive: { type: 'location_request_message', body: { text: trunc(tr('wa_ask_location'), LIM.body) }, action: { name: 'send_location' } },
    });

    const row = (id, title, desc) => { const r = { id: trunc(id, 200), title: trunc(title, LIM.rowTitle) }; if (desc) r.description = trunc(desc, LIM.rowDesc); return r; };
    const menuRow = () => row('wa:menu', tr('wa_row_menu'), '');
    const menuBtn = () => ({ id: 'wa:menu', title: tr('wa_row_menu') });
    const backBtn = id => ({ id, title: tr('wa_back') });   const pubBlocked = from => GATE.blocked(rpc, aid(from), { tr, lang: I18N.lang(), notify: (b, l) => sendButtons(from, { body: `${b}\n\n${l}: ${W('/seller')}`, buttons: [backBtn('wa:s:deals'), menuBtn()] }) });   // v14.94 — بوّابة النشر؛ والرابط يُلحق بالمتن لأن واتساب بلا أزرار روابط (درس v14.71)

    // رفع صورة واتساب (وسيط media) → رابط عام عبر edge function (v3 يدعم مضيف واتساب + توكن).
    async function uploadWaPhoto(mediaId) {
        if (!GATEWAY || !SB_URL || !TOKEN) return null;
        try {
            const m = await fetchWithTimeout(`https://graph.facebook.com/v22.0/${mediaId}`, { headers: { Authorization: `Bearer ${TOKEN}` } });
            const mj = await m.json().catch(() => ({}));
            if (!mj || !mj.url) return null;
            const r = await fetchWithTimeout(`${SB_URL}/functions/v1/bot-upload-image`, {
                method: 'POST',
                headers: { 'Content-Type': 'application/json', 'x-bot-secret': GATEWAY, Authorization: `Bearer ${SB_KEY}`, apikey: SB_KEY },
                body: JSON.stringify({ file_url: mj.url, fetch_auth: `Bearer ${TOKEN}` }),
            });
            const j = await r.json().catch(() => ({}));
            return (j && j.url) || null;
        } catch (e) { console.warn('uploadWaPhoto:', e.message); return null; }
    }

    /**
     * مرفقات محادثة الطلب (v14.29) — مستودع `chat` خاصّ والبوت بمفتاح عامّ،
     * فالرفع والتوقيع كلاهما عبر `bot-chat-attachment` خلف السرّ المشترك.
     * وهي تتحقّق من عضوية الحجز في كل نداء، فالسرّ وحده لا يفتح محادثة غيرك.
     */
    async function chatAttach(action, payload) {
        if (!GATEWAY || !SB_URL) return null;
        try {
            const r = await fetchWithTimeout(`${SB_URL}/functions/v1/bot-chat-attachment`, {
                method: 'POST',
                headers: { 'Content-Type': 'application/json', 'x-bot-secret': GATEWAY, Authorization: `Bearer ${SB_KEY}`, apikey: SB_KEY },
                body: JSON.stringify({ action, ...payload }),
            });
            const j = await r.json().catch(() => ({}));
            return (j && j.success) ? j : null;
        } catch (e) { console.warn('chatAttach:', e.message); return null; }
    }

    // ── الجلسة + الهوية ────────────────────────────────────────────────────────
    const waSess   = phone => getSession('wa:' + phone);
    const ownsStore = s => s.userType === 'seller' || !!s.shop;
    const aid = (from, extra = {}) => ({ p_telegram_id: null, p_whatsapp_id: from, ...extra });
    const geoLabel = item => (I18N.lang() === 'en' && item && GEO_EN[item.id]) ? GEO_EN[item.id] : (item ? item.name : '');

    function applyProfile(s, u) {
        s.userId = u.id; s.userType = u.user_type; s.name = u.name; s.phone = u.phone || null;
        s.shop = u.shop || null; s.lang = u.bot_lang || s.lang || 'ar';
        s.isAdmin = !!(u.is_super_admin || u.user_type === 'admin' || (u.admin_permissions && u.admin_permissions.length > 0));
        if (!s.geo && u.lat != null && u.lng != null) s.geo = { lat: Number(u.lat), lng: Number(u.lng) };
    }
    async function waRefresh(from) {
        const s = waSess(from);
        const u = await rpc('bot_get_user', { p_whatsapp_id: from });
        if (u) {
            applyProfile(s, u);
            if (ownsStore(s)) { const st = await rpc('bot_get_seller_stats', aid(from)); if (st) { s.pendingBookings = st.pending_bookings || 0; s.activeDeals = st.active_deals || 0; } }
        } else { s.userId = null; s.userType = null; s.isAdmin = false; }
        return s;
    }

    // ════════════════════════════════════════════════════════════════════════
    //  القائمة الرئيسية (role-aware)
    // ════════════════════════════════════════════════════════════════════════
    async function mainMenu(from, s) {
        const linked = !!s.userId, seller = ownsStore(s);
        // v12.45 — «هوية المواسم»: سطر الموسم المفعّل يتصدّر نص القائمة (يُلحق
        // بالـbody أدناه). واتساب نص عادي — لا حاجة لأي escaping.
        // v12.46: عند «الدخول» فقط — مرة كل ٦ ساعات لكل مستخدم (نفس منطق تيليجرام).
        let seasonLine = SEASON ? await SEASON.line(I18N.lang()) : '';
        if (seasonLine) {
            if (s.seasonGreetAt && Date.now() - s.seasonGreetAt <= 6 * 3600_000) seasonLine = '';
            else s.seasonGreetAt = Date.now();
        }
        const langRow = row('wa:lang', tr('wa_row_lang'), tr('wa_row_lang_desc'));
        const browseSec = { title: trunc(tr('wa_sec_browse'), LIM.rowTitle), rows: [
            row('wa:browse', tr('menu_browse'), tr('wa_row_browse_desc')),
            row('wa:cats', tr('wa_row_cats'), tr('wa_row_cats_desc')),
            row('wa:near', tr('menu_nearby'), tr('wa_row_nearby_desc')),
            row('wa:search', tr('menu_search'), tr('wa_row_search_desc')),
        ] };
        const header = tr('wa_menu_title');
        let body, sections;
        // v12.51 — صف «عروض الموسم» في قائمة الزائر (٩/١٠ صفوف — سقف المشتري
        // الموصول ممتلئ، فيصله الصف من قائمة «تصفح العروض» بدلاً منها).
        const campMM = SEASON ? await SEASON.campaign().catch(() => null) : null;
        if (!linked && campMM && SEASON.publicLive(campMM)) {
            browseSec.rows.push(row('wa:season', trunc(SEASON.label(campMM, I18N.lang()), LIM.rowTitle), ''));
        }
        if (!linked) {
            body = tr('wa_menu_body_guest');
            sections = [browseSec, { title: trunc(tr('wa_sec_account'), LIM.rowTitle), rows: [
                row('wa:contests', tr('menu_contests'), tr('wa_row_contests_desc')),
                row('wa:link', tr('menu_login_link'), tr('wa_row_link_desc')),
                langRow,
                row('wa:help', tr('menu_help'), tr('wa_row_help_desc')),
            ] }];
        } else if (seller) {
            body = s.isAdmin ? tr('wa_menu_body_admin', s.name) : tr('wa_menu_body_seller', s.shop || s.name);
            const o = []; const p = s.pendingBookings > 0 ? ` (${s.pendingBookings})` : '';
            o.push(row('wa:s:stats', tr('menu_seller_stats'), tr('wa_row_stats_desc')));
            o.push(row('wa:s:orders', tr('menu_seller_bookings') + p, tr('wa_row_orders_desc')));
            o.push(row('wa:s:verify', tr('menu_verify_booking'), tr('wa_row_verify_desc')));
            o.push(row('wa:s:deals', tr('menu_seller_deals'), tr('wa_row_deals_desc')));
            o.push(row('wa:s:add', tr('menu_add_deal'), tr('wa_row_add_desc')));
            o.push(row('wa:s:branches', tr('menu_my_locations'), tr('wa_row_branches_desc')));
            o.push(row('wa:s:hours', tr('menu_working_hours'), tr('wa_row_hours_desc')));
            o.push(row('wa:s:sub', tr('menu_subscription'), tr('wa_row_sub_desc')));
            // سقف واتساب الصارم ١٠ صفوف للقائمة كلها: قسم المتجر ٨ (+١ للأدمن) + «حساب المتجر» = ٩/١٠.
            // اللغة وتسجيل الخروج داخل شاشة «حساب المتجر» — كانا صفّين إضافيين يُقتطعان بصمت. v12.14
            sections = [
                { title: trunc(tr('wa_sec_store'), LIM.rowTitle), rows: o },
                { title: trunc(tr('wa_sec_account'), LIM.rowTitle), rows: [
                    row('wa:s:profile', tr('menu_store_account'), tr('wa_row_account_desc')),
                ] },
            ];
        } else {
            body = tr('wa_menu_body_buyer', s.name);
            sections = [browseSec, { title: trunc(tr('wa_sec_account'), LIM.rowTitle), rows: [
                row('wa:bookings', tr('menu_bookings_buyer'), tr('wa_row_bookings_desc')),
                row('wa:alerts', tr('menu_smart_alerts'), tr('wa_row_alerts_desc')),
                row('wa:follows', tr('menu_follows'), tr('wa_row_follows_desc')),
                row('wa:contests', tr('menu_contests'), tr('wa_row_contests_desc')),
                // تسجيل الخروج داخل بطاقة «حسابي» — القائمة كانت ١١ صفاً فيُقتطع آخر صف بصمت (سقف ١٠). v12.14
                row('wa:account', tr('menu_account'), tr('wa_row_account_desc')),
                langRow,
            ] }];
        }
        // الأدمن المالك: أضف إحصائيات المنصّة كصفّ أول.
        if (linked && s.isAdmin && sections[0]) sections[0].rows.unshift(row('wa:a:stats', tr('menu_platform_stats'), tr('wa_row_pstats_desc')));
        if (seasonLine) body = `${seasonLine}\n\n${body}`;
        return sendList(from, { header, body, button: tr('wa_menu_btn'), sections });
    }

    // ── الربط / فكّ الربط / اللغة / الحساب / المساعدة ──────────────────────────
    async function doLink(from, s, token) {
        const r = await rpc('bot_consume_link_token', { p_token: token, p_whatsapp_id: from });
        if (r && r.success) {
            applyProfile(s, r); I18N.setLang(s.lang);
            if (ownsStore(s)) { const st = await rpc('bot_get_seller_stats', aid(from)); if (st) { s.pendingBookings = st.pending_bookings || 0; s.activeDeals = st.active_deals || 0; } }
            await sendText(from, tr('wa_link_success', s.name || ''));
            return mainMenu(from, s);
        }
        await sendText(from, tr('wa_link_invalid'));
        return mainMenu(from, s);
    }
    async function linkInstructions(from) { await sendText(from, tr('wa_not_linked_hint')); return sendText(from, tr('wa_open_site', APP_URL)); }
    async function logout(from, s) {
        await rpc('bot_unlink', { p_whatsapp_id: from });
        s.userId = null; s.userType = null; s.isAdmin = false; s.name = null; s.shop = null;
        s.phone = null; s.geo = null; s.temp = {}; s.step = 'idle'; s.pendingBookings = 0; s.activeDeals = 0;
        await sendText(from, tr('wa_logout_done'));
        return mainMenu(from, s);
    }
    async function toggleLang(from, s) {
        s.lang = (s.lang === 'en') ? 'ar' : 'en'; I18N.setLang(s.lang);
        if (s.userId) await rpc('bot_set_lang', { p_telegram_id: null, p_lang: s.lang, p_whatsapp_id: from });
        await sendText(from, tr('wa_lang_changed'));
        return mainMenu(from, s);
    }
    async function accountCard(from, s) {
        if (!s.userId) return linkInstructions(from);
        const role = s.isAdmin ? tr('wa_role_admin') : ownsStore(s) ? tr('wa_role_seller') : tr('wa_role_buyer');
        await sendButtons(from, { body: tr('wa_account_card', s.name || '—', s.phone || '—', role), buttons: [
            { id: 'wa:logout', title: tr('menu_logout') }, { id: 'wa:lang', title: tr('wa_row_lang') }, menuBtn(),
        ] });
    }
    async function help(from, s) { await sendButtons(from, { body: tr('wa_help_body'), buttons: [menuBtn()] }); }

    // ════════════════════════════════════════════════════════════════════════
    //  التصفّح / التصنيفات / تفاصيل العرض / حولي / المتجر
    // ════════════════════════════════════════════════════════════════════════
    // عدّاد تنازلي مختصر (يي سس / سس دد / دد) لبطاقة «قادم قريباً». v11.98
    function waCountdown(ms) {
        const mins = Math.max(0, Math.floor(ms / 60000));
        const dd = Math.floor(mins / 1440), hh = Math.floor((mins % 1440) / 60), mm = mins % 60;
        if (dd > 0) return `${tr('dur_d', dd)} ${tr('dur_h', hh)}`;
        if (hh > 0) return `${tr('dur_h', hh)} ${tr('dur_m', mm)}`;
        return tr('dur_m', mm);
    }
    // v12.28 — أربع درجات تميز بترتيب وتمييز الموقع نفسه:
    // 👑 راعٍ رسمي → 📣 معلن → ⭐ نجمة → 🥇 إطار ذهبي (bot_browse_deals يرتّبها بنفس السلّم)
    const spEmoji = d => d.sponsor_label === 'sponsor' ? '👑' : d.sponsor_label === 'star' ? '⭐' : d.sponsor_label === 'none' ? '🥇' : '📣';
    const spWordOf = d => tr(d.sponsor_label === 'sponsor' ? 'q472_official_sponsor' : d.sponsor_label === 'star' ? 'q472_star_badge' : d.sponsor_label === 'none' ? 'q472_gold_badge' : 'q472_featured_ad');
    function dealText(d, geo) {
        const L = [];
        // شارة التميز أعلى البطاقة — نظير sponsorTag في تيليجرام. v12.15/v12.28
        if (d.is_sponsored) { const e = spEmoji(d); L.push(`${e} ━━ *${spWordOf(d)}* ━━ ${e}`); }
        L.push(`🏷 *${d.item_name}*`);
        L.push(tr('q2523_wa_shop_city', d.shop_name, (geoLabel({ id: d.city, name: d.city }) || d.city || d.region || '—')));
        L.push(tr('q2524_wa_price', d.discounted_price, d.original_price, d.discount_percentage));
        if (d.expiry_type === 'stock') L.push(d.is_unlimited ? tr('q2525_wa_available') : tr('q2525_wa_remaining', (d.quantity ?? 0)));
        else if (d.expiry_type === 'date' && d.expiry_date) L.push(tr('q2526_wa_valid_until', d.expiry_date));
        else { const r = remainingText(d); if (r) L.push(tr('q2527_wa_ends_in', r)); }
        if (geo && d.distance_km != null) L.push(tr('q2528_wa_distance', d.distance_km));
        if (d.prep_time) L.push(tr('q2529_wa_prep', prepLabel(d.prep_time)));
        const os = d.open_status;
        if (os && os.configured) L.push(HRS.statusText(os));
        const at = authText(d.auth_real, d.auth_fake);   // مصداقية العرض (حقيقي/وهمي %)
        if (at) L.push(at);
        const startsMs = d.starts_at ? Number(d.starts_at) : 0;
        if (startsMs > Date.now()) L.push('⏳ ' + tr('soon_starts_in', waCountdown(startsMs - Date.now())));
        // v13.14 — عرض متعدد المواقع: «متوفر في N فروع» والاختيار عند الحجز
        if (Array.isArray(d.locations) && d.locations.length > 1) L.push(tr('bk_branches_line', d.locations.length).replace(/^\n/, ''));
        if (d.description) L.push(tr('q2530_wa_description', String(d.description).slice(0, 400)));
        return L.join('\n');
    }
    async function browse(from, s, sort, cat, offset) {
        offset = offset || 0;
        const geo = (sort === 'nearby') ? s.geo : (s.geo || null);
        if (sort === 'nearby' && !geo) return askLocation(from);
        const deals = await rpc('bot_browse_deals', {
            p_sort: sort, p_category: (cat && cat !== 'all') ? cat : null,
            p_lat: geo ? geo.lat : null, p_lng: geo ? geo.lng : null,
            // p_open_now=false: لا نُخفي المحلات المغلقة (كانت تُفرّغ القائمة خارج
            // الدوام). حالة كل محل تظهر داخل بطاقته على أي حال. v11.98
            p_radius_km: null, p_limit: 9, p_offset: offset, p_open_now: false,
        }) || [];
        if (!deals.length) { if (offset > 0) return browseMenu(from, s); return sendButtons(from, { body: tr('wa_no_deals'), buttons: [{ id: 'wa:cats', title: tr('wa_row_cats') }, menuBtn()] }); }
        // الرعاة/الإعلانات تتصدّر القائمة (ترتيب bot_browse_deals v12.15) بشكل ذهبي مميز:
        // 👑 راعٍ رسمي / ⭐ إعلان مميّز — نفس قانون الموقع بغضّ النظر عن المسافة.
        const rows = deals.slice(0, 9).map(d => {
            const spTag = d.is_sponsored ? `${spEmoji(d)} ` : '';
            const spWord = d.is_sponsored ? `${spWordOf(d)} • ` : '';
            return row(`wa:deal:${d.id}`, `${spTag}${d.item_name}`,
                `${spWord}${d.discounted_price} ${cur()} • ${d.discount_percentage}%${geo && d.distance_km != null ? ` • ${d.distance_km}كم` : ''}`);
        });
        if (deals.length >= 9) rows.push(row(`wa:more:${sort}:${cat || '-'}:${offset + 9}`, tr('wa_more_deals'), ''));
        rows.push(menuRow());
        const secTitle = (cat && cat !== 'all') ? catLabel(cat) : tr('sort_t_' + sort);
        return sendList(from, { header: tr('sort_t_' + sort), body: tr('wa_browse_body'), footer: 'TAKI', button: tr('wa_menu_btn'), sections: [{ title: trunc(secTitle, LIM.rowTitle), rows }] });
    }
    // Promo banner(s) on every «تصفّح العروض» entry — parity with Telegram. v12.02
    async function sendWaBanners(from) {
        try {
            const banners = await rpc('bot_active_banners', {}) || [];
            for (const b of banners.slice(0, 2)) {
                const cap = b.title || '';
                if (b.image_url) { try { await sendImage(from, b.image_url, cap); continue; } catch { /* fall through */ } }
                if (cap) await sendText(from, cap);
            }
        } catch { /* banners are best-effort */ }
    }
    async function browseMenu(from, s) {
        // v12.51 — صف «عروض الموسم» يظهر خلال النافذة العامة للحملة فقط (٩/١٠ صفوف)
        const camp = SEASON ? await SEASON.campaign().catch(() => null) : null;
        const seasonRows = (camp && SEASON.publicLive(camp)) ? [row('wa:season', trunc(SEASON.label(camp, I18N.lang()), LIM.rowTitle), '')] : [];
        await sendList(from, { header: tr('wa_menu_title'), body: tr('wa_browse_pick'), button: tr('wa_menu_btn'), sections: [{ rows: [
            row('wa:br:newest', tr('sort_t_newest'), ''),
            row('wa:br:popular', tr('sort_t_popular'), ''),
            row('wa:br:discount', tr('sort_t_discount'), ''),
            row('wa:br:real', tr('sort_t_real'), ''),
            row('wa:near', tr('sort_t_nearby'), ''),
            row('wa:soon', tr('menu_coming_soon'), ''),
            ...seasonRows,
            row('wa:cats', tr('wa_row_cats'), ''),
            menuRow(),
        ] }] });
    }
    // عروض الموسم — العروض الموسومة بحملة الموسم فقط (نفس صفحة /seasonal). v12.51
    async function browseSeason(from, s, offset) {
        offset = offset || 0;
        const camp = SEASON ? await SEASON.campaign().catch(() => null) : null;
        if (!camp || !SEASON.publicLive(camp)) return browseMenu(from, s);
        const deals = await rpc('bot_browse_deals', { p_sort: 'discount', p_limit: 9, p_offset: offset, p_season: camp.season_id }) || [];
        if (!deals.length) { if (offset > 0) return browseMenu(from, s); return sendButtons(from, { body: tr('season_none'), buttons: [{ id: 'wa:browse', title: tr('menu_browse') }, menuBtn()] }); }
        const rows = deals.slice(0, 9).map(d => row(`wa:deal:${d.id}`, String(d.item_name), `${d.discounted_price} ${cur()} · ${d.shop_name}`));
        if (deals.length >= 9) rows.push(row(`wa:seasonmore:${offset + 9}`, tr('wa_more_deals'), ''));
        rows.push(menuRow());
        return sendList(from, { header: SEASON.label(camp, I18N.lang()), body: tr('wa_browse_body'), footer: 'TAKI', button: tr('wa_menu_btn'), sections: [{ rows }] });
    }
    // العروض القادمة — عروض مجدولة تبدأ خلال ٧ أيام (p_upcoming). v11.98
    async function browseUpcoming(from, s, offset) {
        offset = offset || 0;
        const deals = await rpc('bot_browse_deals', { p_sort: 'newest', p_limit: 9, p_offset: offset, p_upcoming: true }) || [];
        if (!deals.length) { if (offset > 0) return browseMenu(from, s); return sendButtons(from, { body: tr('soon_none'), buttons: [{ id: 'wa:browse', title: tr('menu_browse') }, menuBtn()] }); }
        const rows = deals.slice(0, 9).map(d => {
            const startsMs = d.starts_at ? Number(d.starts_at) : 0;
            const sub = startsMs > Date.now() ? tr('soon_starts_in', waCountdown(startsMs - Date.now())) : `${d.discounted_price} ${cur()}`;
            return row(`wa:deal:${d.id}`, String(d.item_name), sub);
        });
        if (deals.length >= 9) rows.push(row(`wa:soonmore:${offset + 9}`, tr('wa_more_deals'), ''));
        rows.push(menuRow());
        return sendList(from, { header: tr('soon_title').replace(/\*/g, ''), body: tr('wa_browse_body'), footer: 'TAKI', button: tr('wa_menu_btn'), sections: [{ rows }] });
    }
    async function categories(from, s) {
        const geo = s.geo;
        const cats = await rpc('bot_get_categories', { p_lat: geo ? geo.lat : null, p_lng: geo ? geo.lng : null, p_radius_km: null }) || [];
        if (!cats.length) return sendButtons(from, { body: tr('wa_no_cats'), buttons: [menuBtn()] });
        const rows = cats.slice(0, 9).map(c => row(`wa:cat:${c.category}`, catLabel(c.category), tr('wa_deals_available', c.n)));
        rows.push(menuRow());
        return sendList(from, { header: tr('wa_cats_header'), body: tr('wa_cats_body'), button: tr('wa_menu_btn'), sections: [{ title: trunc(tr('wa_cats_section'), LIM.rowTitle), rows }] });
    }
    async function dealDetail(from, s, id) {
        const d = await rpc('bot_get_deal', { p_deal_id: id, p_telegram_id: null });
        if (!d) return sendButtons(from, { body: tr('wa_deal_gone'), buttons: [{ id: 'wa:browse', title: tr('menu_browse') }, menuBtn()] });
        s.temp.dealMaxPer = Number(d.max_per_booking) || 0;   // v12.28 — سقف التاجر للحجز الواحد
        s.temp.dealId = d.id; s.temp.dealName = d.item_name;
        // v14.06 — يلزمان خطوة «طريقة الاستلام»: معرّف المتجر لسؤال نطاقه، وسعره
        // لحساب الحدّ الأدنى قبل أن يرفض الحارس الحجز.
        s.temp.dealStoreId = d.store_id || null; s.temp.dealPrice = Number(d.discounted_price) || 0;
        s.temp.fulfillment = null; s.temp.dlvFee = 0; s.temp.dlvLabel = null; s.temp.dlvPay = null; s.temp.dlvEta = null;
        s.temp.locId = null;                                  // v13.14 — عرض جديد = بلا فرع محفوظ
        const geo = s.geo;
        const img = (Array.isArray(d.images) && d.images.filter(Boolean)[0]) || d.image;
        if (img) await sendImage(from, img, dealText(d, geo));
        else await sendText(from, dealText(d, geo));
        // «قادم قريباً» — لا يمكن الحجز قبل بدء العرض (يطابق الموقع). v11.98
        const comingSoon = d.starts_at && Number(d.starts_at) > Date.now();
        const btns = [];
        if (!comingSoon) btns.push({ id: `wa:book:${d.id}`, title: tr('wa_book_now') });
        if (d.store_id) btns.push({ id: `wa:store:${d.store_id}`, title: tr('wa_store_btn') });
        btns.push(menuBtn());
        await sendButtons(from, { body: comingSoon ? tr('soon_locked') : `*${d.item_name}*`, buttons: btns });
        const dl = dirLink(d, geo);
        if (dl) await sendText(from, tr('wa_directions', dl));
    }
    async function storePage(from, s, storeId) {
        const st = await rpc('bot_get_store', aid(from, { p_store_id: storeId }));
        if (!st) return sendButtons(from, { body: tr('wa_store_not_found'), buttons: [menuBtn()] });
        const place = [st.city, st.region].filter(Boolean).join(' • ') || '—';
        let body = tr('wa_store_head', st.name, place, st.rating_avg || 0, st.rating_count || 0, st.active_deals || 0);
        if (st.bio) body += tr('wa_store_bio', String(st.bio).slice(0, 200));
        // نسبة مصداقية عروض المتجر (إجمالي تصويت المشترين). v11.98
        const stAuth = authText(st.auth_real, st.auth_fake);
        if (stAuth) body += `\n${stAuth}`;
        // ساعات العمل — مع صيغة احترافية لـ«٢٤ ساعة/لم تُحدَّد». v11.98
        const sos = st.open_status;
        body += `\n\n${tr('store_hours_label')}`;
        if (sos && sos.configured) {
            body += `\n🕐 ${HRS.statusText(sos)}`;
            const today = HRS.todayLine(st.working_hours);
            if (today) body += `\n${today}`;
        } else {
            body += `\n${tr('hrs_always_open')}\n${tr('hrs_not_set')}`;
        }
        // v14.21 — السياسة رسالةٌ مستقلّة بعد البطاقة: جسم البطاقة سقفه ١٠٢٤
        // حرفاً، والسياسة وحدها قد تبلغ ١٥٠٠ — فكانت تُبتر ويسقط معها السطر
        // الثابت «تاكي وسيط لا يبتّ»، وهو آخر ما يجوز أن يُبتر.
        const polMsg = await policyBlock(storeId, 0);
        body = trunc(body, LIM.body);
        const btns = [];
        if (s.userId) btns.push({ id: `wa:fol:${storeId}`, title: st.following ? tr('wa_unfollow') : tr('wa_follow') });
        btns.push(menuBtn());
        // v14.72d — شعار المتجر: كان واتساب **لا يعرضه إطلاقاً** رغم أن
        // `sendImage` قائمة وتُستعمل لصور العروض والمرفقات. ومسار الإعداد صار
        // يطلب من التاجر شعاراً — فوعدٌ بأنه «وجه متجرك» يجب أن يصدق هنا أيضاً.
        // 🪤 يُرسل قبل البطاقة لا بدلها: فشلُ الصورة (رابطٌ يرفضه واتساب) لا
        //    يجوز أن يمنع البطاقة نفسها، ولذلك بلا `await` حاجب وبـcatch صامت.
        if (st.avatar) {
            try { await sendImage(from, String(st.avatar), st.name || ''); }
            catch (e) { console.warn('WA store logo:', e.message); }
        }
        await sendButtons(from, { body, buttons: btns });
        if (polMsg) await sendText(from, trunc(polMsg.trim(), LIM.text));
        const deals = Array.isArray(st.deals) ? st.deals : [];
        if (deals.length) {
            const rows = deals.slice(0, 9).map(d => row(`wa:deal:${d.id}`, d.item_name, `${money(d.discounted_price)} ${cur()} • -${d.discount_percentage}%`));
            rows.push(menuRow());
            await sendList(from, { header: tr('wa_store_deals'), body: tr('wa_pick_deal'), button: tr('wa_menu_btn'), sections: [{ rows }] });
        }
    }
    async function toggleFollow(from, s, storeId) {
        if (!s.userId) return linkInstructions(from);
        const r = await rpc('bot_toggle_follow', aid(from, { p_store_id: storeId }));
        await sendText(from, (r && r.following) ? tr('wa_followed') : tr('wa_unfollowed'));
        return storePage(from, s, storeId);
    }
    function nearbyEntry(from, s) { return s.geo ? browse(from, s, 'nearby', null) : askLocation(from); }

    // ════════════════════════════════════════════════════════════════════════
    //  الحجز: عرض → كمية → استلام → ملاحظة → تأكيد → باركود
    // ════════════════════════════════════════════════════════════════════════
    async function startBook(from, s, id) {
        if (!s.userId) return sendButtons(from, { body: tr('wa_login_first'), buttons: [{ id: 'wa:link', title: tr('menu_login_link') }, menuBtn()] });
        if (id) {
            s.temp.dealId = id; s.temp.locId = null;
            const d = await rpc('bot_get_deal', { p_deal_id: id, p_telegram_id: null });
            s.temp.dealName = d ? d.item_name : '';
            s.temp.dealMaxPer = Number(d && d.max_per_booking) || 0;
            // v14.06 — نفس بيانات التوصيل (البوتان توأمان — قاعدة المشروع)
            s.temp.dealStoreId = (d && d.store_id) || null;
            s.temp.dealPrice = Number(d && d.discounted_price) || 0;
            s.temp.fulfillment = null; s.temp.dlvFee = 0; s.temp.dlvLabel = null; s.temp.dlvPay = null; s.temp.dlvEta = null;
        }
        if (!s.temp.dealId) return sendText(from, tr('wa_session_ended'));
        s.step = 'idle';
        // v12.28 — سقف التاجر للحجز الواحد: نخفي الكميات الأعلى منه ونظهر السقف
        const cap = Number(s.temp.dealMaxPer) || 0;
        const qtyRows = [1, 2, 3, 5, 10].filter(q => !cap || q <= cap).map(q => row(`wa:bq:${q}`, String(q), ''));
        if (!cap || cap > 1) qtyRows.push(row('wa:bqc', tr('wa_qty_other'), ''));
        qtyRows.push(row(`wa:deal:${s.temp.dealId}`, tr('wa_back'), ''), menuRow());
        await sendList(from, { header: tr('wa_book_title'), body: tr('wa_ask_qty', s.temp.dealName || '') + (cap ? `\n${tr('bk_max_hint', cap)}` : ''), button: tr('wa_menu_btn'), sections: [{ rows: qtyRows }] });
    }
    async function setQty(from, s, q) {
        const cap = Number(s.temp.dealMaxPer) || 0;
        if (cap && q > cap) { await sendText(from, tr('bk_err_max_qty', cap)); return startBook(from, s, null); }
        s.temp.dealQty = q; s.step = 'idle'; return askPrep(from, s);
    }
    async function askPrep(from, s) {
        s.step = 'idle';
        await sendList(from, { header: tr('wa_book_title'), body: tr('wa_ask_prep', s.temp.dealQty || 1), button: tr('wa_menu_btn'), sections: [{ rows: [
            row('wa:prep:arrival', tr('b1069_on_arrival'), ''),
            row('wa:prep:15', tr('wa_prep_min', 15), ''),
            row('wa:prep:30', tr('wa_prep_min', 30), ''),
            row('wa:prep:45', tr('wa_prep_min', 45), ''),
            row('wa:prep:60', tr('wa_prep_min', 60), ''),
            row('wa:prepc', tr('wa_prep_other'), ''),
            row('wa:bback:qty', tr('wa_back'), ''), menuRow(),
        ] }] });
    }
    async function setPrep(from, s, p) { s.temp.prepTime = p; return askNote(from, s); }
    async function askNote(from, s) {
        s.step = 'idle';
        await sendButtons(from, { body: tr('wa_ask_note'), buttons: [
            { id: 'wa:note:add', title: tr('wa_note_add') },
            { id: 'wa:note:skip', title: tr('wa_note_skip') },
            { id: 'wa:bback:prep', title: tr('wa_back') },
        ] });
    }
    /**
     * v14.06 — «طريقة الاستلام» في واتساب. توأم `askFulfillment` في تيليجرام حرفاً
     * بحرف في المنطق، ويختلف في الغلاف وحده: واتساب يسمح **بثلاثة أزرار** في
     * الصف **ويبتر الزائد بصمت**، فالأزرار محسوبة بدقّة (توصيل · استلام · رجوع).
     */
    async function askFulfillment(from, s) {
        s.step = 'idle';
        s.temp.fulfillment = 'pickup';
        s.temp.dlvFee = 0; s.temp.dlvLabel = null; s.temp.dlvPay = null; s.temp.dlvEta = null;
        let q = null;
        if (s.temp.dealStoreId) {
            // v14.35 — بالفرع لا بالمحل الرئيس (نفس إصلاح تيليجرام).
            try {
                q = await rpc('bot_delivery_quote_at', aid(from, {
                    p_store_id: s.temp.dealStoreId,
                    p_location_id: s.temp.locationId || s.temp.branchId || null,
                    p_address_id: s.temp.addressId || null,
                }));
            } catch { q = null; }
        }
        const goods = (Number(s.temp.dealPrice) || 0) * (s.temp.dealQty || 1);
        const off = DLV.deliveryOffer(q, goods);
        if (!off.ask) return bookConfirm(from, s);

        let body = `${tr('dlv_ask_title')}\n${DIV}\n${tr('dlv_ask_body', s.temp.dealName || '')}`;
        const btns = [];

        if (off.reason === 'no_address') {
            body += `\n\n${tr('dlv_no_address')}`;
        } else if (off.reason === 'out_of_zone') {
            body += `\n\n${tr(off.reason === 'platform_off' ? 'dlv_platform_off'
                               : off.reason === 'admin_blocked' ? 'dlv_admin_blocked'
                               : off.reason === 'no_zones' ? 'dlv_no_zones'
                               : off.reason === 'no_location' ? 'dlv_no_store_location'
                               : 'dlv_out_of_zone')}`;
        } else if (off.reason === 'min_order') {
            body += `\n\n${tr('dlv_min_order', money(off.minOrder), cur())}`;
        } else {
            s.temp.dlvFee = off.fee;
            s.temp.dlvLabel = off.label;
            s.temp.dlvPay = off.payment;
            s.temp.dlvEta = off.eta;
            body += `\n\n${off.fee > 0 ? tr('dlv_available', off.zoneName, money(off.fee), cur()) : tr('dlv_free', off.zoneName)}`;
            if (off.eta != null) body += `\n${tr('dlv_eta', String(off.eta))}`;
            body += `\n${tr(off.payment === 'card' ? 'dlv_card_only' : 'dlv_cod')}`;
            btns.push({ id: 'wa:ful:delivery', title: tr('dlv_delivery_btn') });
        }
        btns.push({ id: 'wa:ful:pickup', title: tr('dlv_pickup_btn') });
        btns.push({ id: 'wa:bback:note', title: tr('wa_back') });
        return sendButtons(from, { body, buttons: btns.slice(0, 3) });
    }

    async function bookConfirm(from, s) {
        s.step = 'idle';
        const d = await rpc('bot_get_deal', { p_deal_id: s.temp.dealId, p_telegram_id: null });
        if (!d) return sendButtons(from, { body: tr('wa_book_err_notfound'), buttons: [{ id: 'wa:browse', title: tr('menu_browse') }, menuBtn()] });
        const os = d.open_status;
        if (os && os.configured && !os.open) {
            const opens = os.opens_in_min != null ? tr('wa_book_err_opensin', HRS.fmtMins(os.opens_in_min)) : '';
            return sendButtons(from, { body: tr('wa_book_err_closed', opens), buttons: [{ id: 'wa:browse', title: tr('menu_browse') }, menuBtn()] });
        }
        // v14.06 — الإجمالي شامل رسوم التوصيل (ما يدفعه المشتري فعلاً)
        const isDlv = s.temp.fulfillment === 'delivery';
        const dlvFee = isDlv ? (Number(s.temp.dlvFee) || 0) : 0;
        const total = d.discounted_price * (s.temp.dealQty || 1) + dlvFee;
        let m = tr('wa_confirm_head', DIV, d.item_name, d.shop_name, s.temp.dealQty || 1, prepLabel(s.temp.prepTime));
        if (s.temp.notes) m += tr('wa_confirm_note', trunc(s.temp.notes, 140));
        if (isDlv) {
            m += tr('dlv_confirm_line', s.temp.dlvLabel || tr('inv_delivery'));
            if (dlvFee > 0) m += tr('dlv_fee_confirm', money(dlvFee), cur());
            if (s.temp.dlvPay === 'card') m += `\n${tr('dlv_card_only')}`;
        } else {
            m += `\n${tr('dlv_pickup_line')}`;
        }
        m += tr('wa_confirm_total', money(total), cur(), DIV);
        if (os && os.configured && os.open && os.closes_in_min != null && os.closes_in_min <= HRS.CLOSING_SOON_MIN) m += tr('wa_confirm_closing', HRS.fmtMins(os.closes_in_min));
        // v14.12 — المهلة الحقيقية بالأرقام (كانت القناة تكتفي بإقرار عامّ بلا
        // رقم، فلا يعرف مشتري واتساب كم أمامه). الرقم من صفّ الإعدادات نفسه.
        const HH = await HOLDS.forStore(d.store_id);   // v15.43 — مهلةُ هذا المتجر
        const hLang = I18N.lang();
        m += isDlv ? tr('wa_hold_delivery', HOLDS.label(HH.delivery, hLang))
                   : tr('wa_hold_pickup', HOLDS.label(HH.pickup, hLang));
        // v14.21 — الإقرار الثابت **قبل** السياسة: جسم الرسالة سقفه ١٠٢٤ حرفاً،
        // فكان ملاحظةُ مشترٍ طويلة تدفع الإقرار خارج الحدّ فيُبتر بصمت.
        m += tr('wa_confirm_disclaimer');
        m += await policyBlock(d.store_id, 200);
        await sendButtons(from, { body: m, buttons: [
            { id: 'wa:bookok', title: tr('wa_confirm_btn') },
            { id: 'wa:bback:note', title: tr('wa_back') },
            { id: 'wa:menu', title: tr('wa_cancel') },
        ] });
    }
    async function doBook(from, s) {
        if (!s.temp.dealId) return sendText(from, tr('wa_session_ended'));
        const r = await rpc('bot_book_deal', aid(from, { p_deal_id: s.temp.dealId, p_quantity: s.temp.dealQty || 1, p_notes: s.temp.notes || null, p_prep_time: s.temp.prepTime || 'arrival', p_location_id: s.temp.locId || null, p_fulfillment: s.temp.fulfillment || 'pickup' }));
        const bc = r && r.barcode; const dealName = s.temp.dealName;
        const bookedDealId = s.temp.dealId; // v12.53 — لرابط «أكمل من الموقع» عند needs_options
        // v13.14 — يحتاج اختيار فرع: لا نمسح الجلسة — قائمة فروع (سقف واتساب ١٠ صفوف)
        // والاختيار يعيد doBook من نفس الجلسة بالفرع المحدد.
        if (r && !r.success && r.error === 'needs_location') {
            const locs = Array.isArray(r.locations) ? r.locations.slice(0, 9) : [];
            return sendList(from, { header: tr('wa_pick_branch'), body: tr('bk_needs_location'), button: tr('wa_pick_branch'), sections: [{ rows: [
                ...locs.map(l => row(`wa:bkloc:${l.id}`, `📍 ${String(l.name || '').slice(0, 20)}`, l.quantity != null ? tr('bk_loc_left', l.quantity) : '')),
                menuRow(),
            ] }] });
        }
        s.temp.dealId = null; s.temp.dealQty = 1; s.temp.prepTime = null; s.temp.notes = null; s.temp.locId = null;
        // v14.06 — حالة التوصيل تُمسح كي لا يورث الحجز التالي عنوان السابق
        s.temp.fulfillment = null; s.temp.dlvFee = 0; s.temp.dlvLabel = null; s.temp.dlvPay = null; s.temp.dlvEta = null;
        s.temp.dealStoreId = null; s.temp.dealPrice = 0;
        if (!r || !r.success) {
            const e = r && r.error;
            // v12.53 — عرض له اختيارات مطلوبة (مقاسات/تفضيلات): أكمل الحجز من الموقع
            if (e === 'needs_options') {
                await sendText(from, tr('bk_needs_options'));
                return sendText(from, `${tr('bk_needs_options_btn')}: ${APP_URL}/deal/${bookedDealId || ''}`);
            }
            const m = e === 'deal_inactive' ? tr('wa_book_err_inactive')
                : e === 'deal_not_found' ? tr('wa_book_err_notfound')
                : e === 'shop_closed' ? tr('wa_book_err_closed', r.opens_in_min != null ? tr('wa_book_err_opensin', HRS.fmtMins(r.opens_in_min)) : '')
                : e === 'no_quantity' ? tr('wa_book_err_noqty', r.available ?? 0)
                : e === 'rate_limited' ? tr('bk_rate_limited')
                : e === 'max_qty' ? tr('bk_err_max_qty', r.limit ?? 1)
                : e === 'rebook_limit' ? tr('bk_err_rebook_limit', r.limit ?? 1)
                : e === 'rebook_wait' ? tr('bk_err_rebook_wait', HRS.fmtMins(r.wait_minutes ?? 1))
                : e === 'not_linked' ? tr('wa_login_first')
                : e === 'delivery_no_address' ? tr('dlv_no_address')
                : e === 'delivery_min_order' ? tr('dlv_min_order', money(r.min_order || 0), cur())
                : e === 'delivery_unavailable' ? (r.reason === 'out_of_zone' ? tr('dlv_out_of_zone')
                                                : r.reason === 'no_zones'    ? tr('dlv_no_zones')
                                                : r.reason === 'no_location' ? tr('dlv_no_store_location')
                                                : tr('dlv_unavailable'))
                : e === 'store_no_payment' ? tr('bk_err_store_no_payment')
                : e === 'suspended' ? tr('wa_book_err_suspended')
                : tr('wa_book_err_fail');
            return sendButtons(from, { body: m, buttons: [{ id: 'wa:browse', title: tr('menu_browse') }, menuBtn()] });
        }
        // v12.77 — نفس سقف تيليجرام (٤٠٠٠) ضد التسريب البطيء
        if (bc) {
            botBookedBarcodes.add(bc);
            if (botBookedBarcodes.size > 4000) botBookedBarcodes.delete(botBookedBarcodes.values().next().value);
        }
        const expiry = r.expiry_at ? fmtDate(new Date(r.expiry_at)) : '—';
        // v13.14 — سطر الفرع المختار (عرض متعدد المواقع)
        await sendText(from, tr('wa_book_ok', DIV, r.deal_name || dealName, r.shop_name, r.quantity, prepLabel(r.prep_time), bc, expiry)
            + (r.location_name ? tr('wa_book_ok_loc', r.location_name) : '')
            // v14.06 — التوصيل: يعرف المشتري فوراً أنه ينتظر المندوب لا يذهب للمتجر
            + (r.fulfillment === 'delivery' ? tr('dlv_booked_line', r.delivery_label || tr('inv_delivery')) : ''));
        await sendButtons(from, { body: tr('wa_pick'), buttons: [
            { id: `wa:chat:${bc}`, title: tr('wa_chat_btn') },
            { id: 'wa:bookings', title: tr('menu_bookings_buyer') },
            menuBtn(),
        ] });
    }

    // ════════════════════════════════════════════════════════════════════════
    //  حجوزاتي (مشتري)
    // ════════════════════════════════════════════════════════════════════════
    async function buyerBookingsMenu(from, s) {
        if (!s.userId) return sendButtons(from, { body: tr('wa_login_first'), buttons: [{ id: 'wa:link', title: tr('menu_login_link') }, menuBtn()] });
        // مالك المتجر يحتاج «طلبات متجري» هنا أيضاً — أزرار واتساب سقفها ٣، فنستخدم
        // قائمة (list) بأربعة صفوف بدل إسقاط الدور (تداخل الأدوار). v12.22
        if (ownsStore(s)) {
            return sendList(from, { header: tr('menu_bookings_buyer'), body: tr('wa_bookings_title'), button: tr('wa_menu_btn'), sections: [{ rows: [
                row('wa:bk:cur', tr('wa_bk_current')),
                row('wa:bk:prev', tr('wa_bk_previous')),
                row('wa:s:orders', tr('menu_store_orders')),
                menuRow(),
            ] }] });
        }
        await sendButtons(from, { body: tr('wa_bookings_title'), buttons: [
            { id: 'wa:bk:cur', title: tr('wa_bk_current') },
            { id: 'wa:bk:prev', title: tr('wa_bk_previous') },
            menuBtn(),
        ] });
    }
    async function showBuyerBookings(from, s, scope) {
        const list0 = await rpc('bot_get_my_bookings', aid(from, { p_scope: scope })) || [];
        if (!list0.length) return sendButtons(from, { body: tr(scope === 'previous' ? 'wa_bk_none_prev' : 'wa_bk_none_cur'), buttons: [{ id: 'wa:bookings', title: tr('menu_bookings_buyer') }, menuBtn()] });
        s.temp.bkCache = {}; list0.forEach(b => { s.temp.bkCache[b.barcode] = b; });
        const rows = list0.slice(0, 9).map(b => row(`wa:bk1:${b.barcode}`, b.deal_name || b.barcode, tr('wa_bk_row', statusLabel(b.status), b.quantity, b.unread ? tr('wa_bk_unread', b.unread) : (b.shop_name || ''))));
        rows.push(menuRow());
        await sendList(from, { header: tr(scope === 'previous' ? 'wa_bk_previous' : 'wa_bk_current'), body: tr('wa_bk_pick'), button: tr('wa_menu_btn'), sections: [{ rows }] });
    }
    function bkVal(s, bc) { return (s.temp.bkCache || {})[bc] || null; }
    // عدّاد نصي (س:د:ث) — واتساب بلا أزرار حية، فيُعاد حسابه عند كل فتح للبطاقة. v12.22
    function fmtLeft(ms) {
        let d = ms - Date.now(); if (d <= 0) return null;
        const h = Math.floor(d / 3600000); d -= h * 3600000;
        const m = Math.floor(d / 60000); const sec = Math.floor((d - m * 60000) / 1000);
        const p = n => String(n).padStart(2, '0');
        return `${p(h)}:${p(m)}:${p(sec)}`;
    }
    // سطر الحالة/العدّاد على بطاقة الحجز: نشط → «صالح حتى» + المتبقّي؛ منتهٍ →
    // سبب واضح بدل «صالح حتى» مضلِّل على حجز مكتمل/ملغي. v12.22
    // v14.10 — توأم `holdRunning` في bot.js، ومرآةٌ لقاعدة `expire_due_bookings`:
    // المدفوع إلكترونياً لا يُلغى تلقائياً أبداً، وطلبُ توصيلٍ انطلق مندوبه
    // توقّف عدّاده. عدّادٌ يتناقص عليهما يكذب على المشتري.
    // v15.49 — حقيقتان تقولهما القاعدة لا حالتان تُطابَقان بقائمة: المنظّفُ يكتب
    // `cancelled` بعد ساعةٍ من صمت الهاتف. والقوائمُ ارتدادٌ لخادمٍ لم تصله الهجرة.
    const waDispatched = (b) => typeof b?.dlv_dispatched === 'boolean' ? b.dlv_dispatched : ['on_the_way', 'arrived', 'delivered'].includes(String(b?.dlv_status || ''));
    function waHoldRunning(b) {
        if (!b) return false;
        if (typeof b.hold_running === 'boolean') return b.hold_running;
        if (b.status !== 'pending' && b.status !== 'acknowledged') return false;
        return !b.paid && !['preparing', 'on_the_way', 'arrived', 'delivered'].includes(String(b.dlv_status || ''));
    }
    function bkStatusLines(b) {
        let extra = '';
        const active = b.status === 'pending' || b.status === 'acknowledged';
        const ms = Number(b.expiry_time) || 0;
        if (active && !waHoldRunning(b)) {
            extra += '\n' + (b.paid ? tr('hold_paid_no_deadline') : tr('hold_paused_preparing'));
        } else if (active && ms && ms > Date.now()) {
            extra += tr('wa_bk_valid', fmtDate(new Date(ms)));
            const left = fmtLeft(ms);
            if (left) extra += tr('wa_bk_left', left);
        } else if (b.status === 'completed') extra += tr('wa_bk_done_completed');
        else if (b.status === 'cancelled') extra += tr('wa_bk_done_cancelled');
        else if (b.status === 'expired' || (active && ms)) extra += tr('wa_bk_done_expired');
        return extra;
    }
    async function bookingDetail(from, s, bc) {
        // v12.22: تحديث إجباري من القاعدة — البطاقة المخبّأة كانت تعرض حالة قديمة
        // (مثلاً التاجر أتمّ الحجز للتو) وعدّاداً لحجز منتهٍ.
        const all = await rpc('bot_get_my_bookings', aid(from, { p_scope: 'all' })) || [];
        s.temp.bkCache = s.temp.bkCache || {};
        all.forEach(x => { s.temp.bkCache[x.barcode] = x; });
        let b = bkVal(s, bc);
        // v14.31 — القائمة مسقوفة بـ٢٠ صفّاً، فطلبٌ أقدم لم يكن يُوجَد أبداً.
        // نسأل القاعدة عن هذا الباركود وحده قبل أن ننفي وجوده.
        if (!b) {
            const one = await rpc('bot_lookup_booking', aid(from, { p_code: bc }));
            if (one && one.success && one.booking) { b = one.booking; s.temp.bkCache[b.barcode] = b; }
        }
        if (!b) return sendButtons(from, { body: tr('wa_session_ended'), buttons: [{ id: 'wa:bookings', title: tr('menu_bookings_buyer') }] });
        // v12.81 — الدفع المباشر لحساب التاجر: فحص خفيف (خلف بوابة السر) هل
        // الحجز قابل للدفع الإلكتروني أو مدفوع أصلاً. لا منطق دفع في البوت.
        let payInfo = null;
        if (s.userId && (b.status === 'pending' || b.status === 'acknowledged')) {
            try { payInfo = await rpc('bot_get_pay_info', { p_uid: s.userId, p_barcode: bc }); } catch { /* يبقى الزر مخفياً */ }
        }
        let extra = '';
        if (b.notes) extra += tr('wa_bk_note', b.notes);
        // v14.06 — توصيل أم استلام؟ توأم سطر تيليجرام (بلا MarkdownV2 هنا).
        if (b.fulfillment === 'delivery') {
            extra += `\n${tr('dlv_booked_line', [b.delivery_label, b.delivery_details].filter(x => x && String(x).trim()).join(' — ') || tr('inv_delivery'))}`;
            if (Number(b.delivery_fee) > 0) extra += `\n🚚 ${tr('inv_delivery_fee')}: ${money(b.delivery_fee)} ${cur()}`;
        } else if (b.fulfillment === 'pickup') {
            extra += `\n${tr('dlv_pickup_line')}`;
        }
        extra += bkStatusLines(b);
        if (payInfo && payInfo.paid) extra += `\n${tr('pay_paid_line')}`;
        const body = tr('wa_bk_detail', bc, DIV, b.deal_name, b.shop_name, b.quantity, prepLabel(b.prep_time), statusLabel(b.status), extra);
        const btns = [{ id: `wa:chat:${bc}`, title: tr('wa_chat_btn') }];
        if (b.status === 'pending') btns.push({ id: `wa:edit:${bc}`, title: tr('wa_bk_edit') });
        else if (b.status === 'completed') btns.push({ id: `wa:rate:${bc}`, title: tr('wa_bk_rate') });
        else btns.push({ id: 'wa:bookings', title: tr('wa_back') });
        // أزرار الرد سقفها ٣ — «ادفع الآن» ثالثاً في صف البطاقة (٢ موجودة + ١)
        if (payInfo && payInfo.payable) btns.push({ id: `wa:pay:${bc}`, title: trunc(tr('wa_pay_btn'), LIM.btnTitle) });
        await sendButtons(from, { body, buttons: btns.slice(0, 3) });
        // v14.21 — حالة الاسترداد على البطاقة نفسها (توأم تيليجرام).
        if (b.refund_status) {
            const lbl = { requested: 'rf_st_requested', declined: 'rf_st_declined', approved: 'rf_st_approved',
                          refunded: 'rf_st_refunded', withdrawn: 'rf_st_withdrawn' }[String(b.refund_status)] || 'rf_st_requested';
            let line = `↩️ ${tr(lbl)}`;
            if (b.credit_note_no) line += `\n🧾 ${b.credit_note_no}`;
            await sendText(from, line.trim());
        }
        const row2 = [];
        // v14.18 — الطلب المدفوع: الزرّ يطلب استرداداً ولا يُلغي. القاعدة ترفض
        // الإلغاء أصلاً، فزرٌّ يعد بما يرفضه الخادم أسوأ من غيابه.
        if (b.status === 'pending' || b.status === 'acknowledged') {
            row2.push(b.paid
                ? { id: `wa:rfq:${bc}`, title: trunc(tr('wa_rf_request_btn'), LIM.btnTitle) }
                : { id: `wa:cancel:${bc}`, title: tr('wa_bk_cancel') });
        }
        row2.push({ id: `wa:call:${bc}`, title: tr('wa_bk_call') });
        row2.push({ id: 'wa:bookings', title: tr('menu_bookings_buyer') });
        await sendButtons(from, { body: '—', buttons: row2.slice(0, 3) });
        // v13.95 — «الفاتورة» في صفّ ثالث لا رابع زرّ: واتساب يسمح بثلاثة
        // أزرار للصف **ويبتر الزائد بصمت**، وصفّ row2 ممتلئ أصلاً.
        // v14.07 — «أين طلبي؟» ثالثاً في هذا الصفّ (٢ + ١ = ٣ تماماً)، ولطلب
        // توصيل نشط فقط: لا تتبّع لطلبٍ يُستلم من المتجر ولا لطلب انتهى.
        const row3 = [{ id: `wa:inv:${bc}`, title: trunc(tr('inv_btn'), LIM.btnTitle) }];
        if (b.fulfillment === 'delivery' && (b.status === 'pending' || b.status === 'acknowledged'))
            row3.push({ id: `wa:dwhr:${bc}`, title: trunc(tr('dlv_where_btn'), LIM.btnTitle) });
        row3.push({ id: `wa:bk1:${bc}`, title: tr('wa_back') });
        await sendButtons(from, { body: '—', buttons: row3.slice(0, 3) });
        // v14.10 — «استلمت طلبي» في صفٍّ مستقلّ: الصفّ أعلاه ممتلئ بثلاثة أزرار
        // وواتساب يبتر الرابع **بصمت**، فوضعه هناك يعني ميزةً لا تظهر أبداً.
        // v15.41 — لكلّ طلبٍ حيّ؛ وانطلاقُ المندوب شرطٌ للتوصيل وحده (والقاعدة تفرضه).
        // v15.42 — ولا قبل مضيّ مهلة الختم: سطرٌ يقول متى، بدل زرٍّ يرفضه الخادم.
        const rcvW = (b.status === 'pending' || b.status === 'acknowledged') ? await HOLDS.selfCloseState(b, I18N.lang()) : null;
        if (rcvW) await sendText(from, tr(rcvW.acknowledged ? 'b_confirm_receipt_soon' : 'b_confirm_receipt_before_ack', rcvW.label).replace(/\\/g, ''));
        else if ((b.status === 'pending' || b.status === 'acknowledged') && (b.fulfillment !== 'delivery' || waDispatched(b))) {
            await sendButtons(from, {
                body: tr('b_confirm_receipt_ask', bc).replace(/\\/g, ''),
                buttons: [{ id: `wa:rcv:${bc}`, title: trunc(tr('b_confirm_receipt'), LIM.btnTitle) },
                          { id: `wa:bk1:${bc}`, title: tr('wa_back') }],
            });
        }
    }

    // ── v13.95: فاتورة الحجز — نصّ عادي (واتساب لا يستعمل MarkdownV2) ────────
    // نفس بيانات بوت تيليجرام من نفس الدالة على جدة، والتحقّق من الملكية داخلها.
    function invoiceTextWA(v) {
        const cur = tr('inv_sar');
        const L = [];
        L.push(`🧾 *${tr(v.paid ? 'inv_title_paid' : 'inv_title_hold')}* ${v.barcode}`);
        L.push(DIV);
        L.push(`🏪 ${tr('inv_store')}: ${v.shop_name || ''}`);
        if (v.buyer_name) L.push(`👤 ${tr('inv_buyer')}: ${v.buyer_name}${v.buyer_phone ? `  •  ${v.buyer_phone}` : ''}`);
        L.push(`📅 ${tr('inv_date')}: ${fmtDate(v.booked_at)}`);
        L.push(statusLabel(v.status));
        L.push(DIV);
        L.push(`🛍 ${tr('inv_item')}: ${v.item_name || ''}`);
        L.push(`📦 ${tr('inv_qty')}: ${v.quantity}`);
        if (v.location_name) L.push(`📍 ${tr('inv_branch')}: ${v.location_name}`);
        L.push(`${v.fulfillment === 'delivery' ? '🚚' : '🏪'} ${tr('inv_fulfillment')}: ${tr(v.fulfillment === 'delivery' ? 'inv_delivery' : 'inv_pickup')}`);
        if (v.fulfillment === 'delivery' && v.delivery) {
            const a = v.delivery;
            const parts = [a.label, a.details, a.city].filter(x => x && String(x).trim());
            L.push(`📍 ${tr('inv_delivery_to')}: ${parts.join(' — ') || '—'}`);
            if (a.phone) L.push(`📞 ${a.phone}`);
        }
        if (v.unit_price != null) L.push(`💵 ${tr('inv_unit')}: ${v.unit_price} ${cur}`);
        if (Array.isArray(v.items) && v.items.length) {
            L.push(`\n🔖 ${tr('inv_options')}:`);
            for (const it of v.items) L.push(`  ↳ ${it.label}${it.qty > 1 ? ` ×${it.qty}` : ''}`);
        }
        if (Number(v.delivery_fee) > 0) L.push(`🚚 ${tr('inv_delivery_fee')}: ${v.delivery_fee} ${cur}`);
        L.push(DIV);
        if (v.total != null) {
            if (v.vat_amount != null) {
                L.push(`${tr('inv_vat_base')}: ${v.vat_base} ${cur}`);
                L.push(`${tr('inv_vat')} (${v.vat_rate}%): ${v.vat_amount} ${cur}`);
            }
            L.push(`💰 *${tr('inv_total')}: ${v.total} ${cur}*`);
            if (v.total_source === 'estimate') L.push(tr('inv_estimate'));
        }
        // 🪤 v14.66 — نفس تصحيح تيليجرام: «مدفوع أو نقداً» ثنائيةٌ تكذب على
        // طلبٍ إلكترونيٍّ لم يُسدَّد بعد، فتقول للتاجر «استلم المبلغ».
        const payKey = v.paid ? 'inv_pay_online'
            : v.payment_method === 'online' ? 'inv_pay_pending'
            : (v.fulfillment === 'delivery' || v.delivery_fee > 0) ? 'inv_pay_delivery'
            : 'inv_pay_cod';
        L.push(`💳 ${tr('inv_payment')}: ${tr(payKey)}`);
        if (v.vat_number) L.push(`🧾 ${tr('inv_vat_no')}: ${v.vat_number}`);
        if (v.cr_number)  L.push(`📇 ${tr('inv_cr')}: ${v.cr_number}`);
        if (v.merchant_note) L.push(`\n📌 ${tr('inv_merchant_note')}: ${v.merchant_note}`);
        L.push(DIV);
        L.push(tr('inv_legal'));
        return L.join('\n');
    }

    async function sendInvoice(from, s, bc) {
        if (!s.userId) return linkInstructions(from);
        let v = null;
        try { v = await rpc('bot_get_booking_invoice', { p_uid: s.userId, p_barcode: bc }); } catch { /* تُعالَج أدناه */ }
        const backRow = () => sendButtons(from, { body: '—', buttons: [{ id: `wa:bk1:${bc}`, title: tr('wa_back') }, menuBtn()] });
        if (!v || v.ok !== true) { await sendText(from, tr('inv_fail')); return backRow(); }
        // v14.06 (طلب ناصر): ملف PDF لا نصّ — النصّ بلا باركود فلا يُمسح رقم
        // الطلب ولا رموز الكاشير. المستند نسخة من فاتورة الموقع حرفياً.
        if (INV.fontsAvailable()) {
            try {
                const buf = await INV.buildInvoicePdf(v, I18N.lang());
                const sent = await sendDocument(from, buf, INV.invoiceFileName(v), tr('inv_pdf_caption', v.barcode || bc));
                if (sent) return backRow();
                await sendText(from, tr('inv_pdf_fallback'));
            } catch (e) {
                console.warn('WA invoice pdf failed:', e && e.message);
                await sendText(from, tr('inv_pdf_fallback'));
            }
        }
        await sendText(from, invoiceTextWA(v));
        return backRow();
    }
    async function askCancel(from, s, bc) {
        await sendButtons(from, { body: tr('wa_cancel_confirm', bc), buttons: [
            { id: `wa:dcancel:${bc}`, title: tr('wa_cancel_yes') }, { id: `wa:bk1:${bc}`, title: tr('wa_back') },
        ] });
    }
    // v12.81 — «ادفع الآن»: نطلب رابط الدفع من Edge Function «merchant-pay»
    // (خلف بوابة x-bot-secret) ونرسله كنص — واتساب يحوّله رابطاً قابلاً للنقر.
    async function sendPayLink(from, s, bc) {
        if (!s.userId) return linkInstructions(from);
        try {
            const r = await fetch(`${SB_URL}/functions/v1/merchant-pay`, {
                method: 'POST',
                headers: { 'Content-Type': 'application/json', 'x-bot-secret': GATEWAY, 'Authorization': `Bearer ${SB_KEY}`, 'apikey': SB_KEY },
                body: JSON.stringify({ op: 'create', barcode: bc, uid: s.userId, src: 'whatsapp' }),
            });
            const j = await r.json().catch(() => ({}));
            if (j && j.url) {
                await sendText(from, tr('wa_pay_link', bc, j.url));
            } else {
                await sendText(from, tr(j && j.error === 'ALREADY_PAID' ? 'pay_already' : 'pay_fail'));
            }
        } catch {
            await sendText(from, tr('pay_fail'));
        }
        return sendButtons(from, { body: '—', buttons: [{ id: `wa:bk1:${bc}`, title: tr('wa_back') }, menuBtn()] });
    }
    // v14.10 — توأم `doRcv` في تيليجرام.
    async function doConfirmReceipt(from, s, bc) {
        const r = await rpc('bot_buyer_confirm_receipt', aid(from, { p_barcode: bc }));
        if (r && r.success) {
            await sendText(from, tr('b_confirm_receipt_done').replace(/\\/g, '').replace(/\*/g, ''));
        } else {
            // v15.42 — المفرداتُ في `lib/holds` وحده (توأمُ تيليجرام يقرأ نفسَها).
            const e = r && r.error;
            await sendText(from, tr(HOLDS.receiptErrKey(e), e === 'too_soon' ? HOLDS.waitLabel(r.wait_seconds, I18N.lang()) : undefined).replace(/\\/g, ''));
        }
        return buyerBookingsMenu(from, s);
    }

    // ── v14.18 — طلب إلغاء واسترداد (طلبٌ مدفوع) ──────────────────────────
    // تاكي وسيط: تُسجّل وتُبلّغ وتُثبت، ولا تحتفظ بالمال ولا تبتّ.
    async function askRefund(from, s, bc) {
        // 🪤 `aid()` يمرّر p_telegram_id/p_whatsapp_id، وهذه الدالّة توقيعها
        // (p_uid, p_barcode) — فلا يجدها PostgREST ويعود null، فيُعرض «المبلغ
        // المدفوع: 0 ر.س» في شاشة طلب الاسترداد دائماً.
        const inv = s.userId ? await rpc('bot_get_booking_invoice', { p_uid: s.userId, p_barcode: bc }) : null;
        const amt = Number(inv && inv.paid_amount) > 0 ? Number(inv.paid_amount) : Number((inv && inv.total) || 0);
        return sendButtons(from, { body: trunc(tr('wa_rf_confirm_ask', money(amt), cur()), LIM.body), buttons: [
            { id: `wa:rfgo:${bc}`, title: tr('wa_rf_request_btn') },
            { id: `wa:bk1:${bc}`, title: tr('wa_back') },
        ] });
    }
    async function doRefundRequest(from, s, bc) {
        const r = await rpc('bot_request_booking_refund', aid(from, { p_barcode: bc, p_reason: null }));
        // توأم تيليجرام: طلبٌ قائم أصلاً يُعرض بحالته لا بـ«وصل طلبك» من جديد.
        if (r && r.success && r.already) {
            const lbl = { requested: 'rf_st_requested', declined: 'rf_st_declined', approved: 'rf_st_approved',
                          refunded: 'rf_st_refunded', withdrawn: 'rf_st_withdrawn' }[String(r.status)] || 'rf_st_requested';
            await sendText(from, `↩️ ${tr(lbl)}`);
            return buyerBookingsMenu(from, s);
        }
        await sendText(from, (r && r.success) ? tr('wa_rf_sent') : tr('wa_rf_failed'));
        return buyerBookingsMenu(from, s);
    }
    // السياسة المعلنة كما يقرؤها المشتري قبل الحجز. السطر الأخير ثابت.
    async function policyBlock(storeId, max) {
        if (!storeId) return '';
        let p;
        try { p = await rpc('store_policies', { p_store_id: storeId }); } catch { p = undefined; }
        // 🪤 فشل النداء ليس «لا سياسة»: مهلة أو خطأ عابر كان يجعل البوت يقول
        // للمشتري إن المتجر لم يُعلن سياسة — وهو أعلنها. الصمت أصدق من نفيٍ كاذب.
        if (p === null || p === undefined) return tr('wa_pol_intermediary');
        const cut = (t) => { const x = String(t || '').trim(); return max && x.length > max ? x.slice(0, max - 1) + '…' : x; };
        const pol = cut(p.refund_policy);
        const ter = max ? '' : cut(p.store_terms);
        let out = pol ? tr('wa_pol_title', pol) : tr('wa_pol_none');
        if (ter) out += tr('wa_pol_terms', ter);
        return out + tr('wa_pol_intermediary');
    }

    async function doCancel(from, s, bc) {
        const r = await rpc('bot_cancel_booking', aid(from, { p_barcode: bc }));
        // v14.18 — توأم تيليجرام حرفياً: طلبٌ مدفوع لا يُلغى بضغطة، والبوت يدلّ
        // على المسار الصحيح بدل رسالة فشل عمياء.
        if (r && r.error === 'paid_needs_refund') {
            return sendButtons(from, { body: tr('wa_rf_paid_cannot_cancel'), buttons: [
                { id: `wa:rfq:${bc}`, title: tr('wa_rf_request_btn') },
                { id: `wa:bk1:${bc}`, title: tr('wa_back') },
            ] });
        }
        await sendText(from, (r && r.success) ? tr('wa_cancel_ok') : tr('wa_cancel_fail'));
        return buyerBookingsMenu(from, s);
    }

    // ── محادثة الحجز — مشترك مشتري/تاجر. الحدّ من القاعدة (v14.93). ──
    async function showChat(from, s, bc) {
        const r = await rpc('bot_booking_chat', aid(from, { p_barcode: bc }));
        if (!r || !r.success) return sendButtons(from, { body: tr('wa_session_ended'), buttons: [{ id: ownsStore(s) ? 'wa:s:orders' : 'wa:bookings', title: tr('wa_row_menu') }] });
        const cap = Number(r.cap) || 0;   // v14.93 — من القاعدة؛ 0 = بلا حدّ
        s.temp.chatCap = cap;             // كي تعرفه خطوةُ الكتابة بلا نداءٍ ثانٍ
        const body = CHATV.waBody(r, cap, bc, tr, { head: 'wa_chat_head', headNoCap: 'wa_chat_head_nocap',
            me: 'wa_chat_me', them: 'wa_chat_them', empty: 'wa_chat_empty', finished: 'wa_chat_finished' });
        const btns = [];
        if (CHATV.canSend(r.status, r.my_count, cap)) btns.push({ id: `wa:cmsg:${bc}`, title: tr('wa_chat_send') });
        btns.push({ id: ownsStore(s) ? `wa:so1:${bc}` : `wa:bk1:${bc}`, title: tr('wa_back') }, menuBtn());
        await sendButtons(from, { body, buttons: btns.slice(0, 3) });
        await CHATV.sendAttachments(r.messages, r, { limit: 3,
            sign: path => chatAttach('sign', { uid: r.uid, barcode: r.barcode, path }),
            send: (url, cap2) => sendImage(from, url, cap2),
            caption: m => '📎 ' + (m.mine ? tr('wa_chat_me', '') : r.other_name) });
    }
    async function promptChat(from, s, bc, cap = 0) {
        s.temp.chatBarcode = bc; s.step = 'await_chat_msg';
        const [pk, pa] = CHATV.promptArgs(cap, I18N.lang(), { prompt: 'wa_chat_prompt', promptNoCap: 'wa_chat_prompt_nocap' });
        await sendText(from, tr(pk, ...pa) + '\n' + tr('wa_chat_or_photo'));
    }
    async function sendChat(from, s, body) {
        const bc = s.temp.chatBarcode; s.step = 'idle';
        const r = await rpc('bot_send_booking_message', aid(from, { p_barcode: bc, p_body: body }));
        if (r && r.success) {
            const [sk, sa] = CHATV.sentArgs(r, { sent: 'wa_chat_sent', sentNoCap: 'wa_chat_sent_nocap' });
            await sendText(from, tr(sk, ...sa)); return showChat(from, s, bc);
        }
        const e = r && r.error;
        const [k, args] = CHATV.errorKey(e, r?.cap, I18N.lang(), {
            cap: 'wa_chat_cap', finished: 'wa_chat_finished',
            badBody: 'wa_chat_bad_body', failed: 'wa_chat_fail' });
        await sendText(from, tr(k, ...args));
        return showChat(from, s, bc);
    }

    // ── تعديل الحجز ──
    async function editBooking(from, s, bc) {
        await sendButtons(from, { body: tr('wa_edit_pick'), buttons: [
            { id: `wa:eqty:${bc}`, title: tr('wa_edit_qty') }, { id: `wa:enote:${bc}`, title: tr('wa_edit_note') }, { id: `wa:bk1:${bc}`, title: tr('wa_back') },
        ] });
    }
    async function promptEditQty(from, s, bc) { const v = bkVal(s, bc); s.temp.editBarcode = bc; s.step = 'await_edit_qty'; await sendText(from, tr('wa_edit_qty_prompt', v ? v.quantity : '—')); }
    async function promptEditNote(from, s, bc) { const v = bkVal(s, bc); s.temp.editBarcode = bc; s.step = 'await_edit_note'; await sendText(from, tr('wa_edit_note_prompt', (v && v.notes) ? v.notes : '—')); }
    async function afterEdit(from, s, r) {
        if (r && r.success) { await sendText(from, tr('wa_edit_ok')); s.temp.bkCache = {}; return bookingDetail(from, s, s.temp.editBarcode); }
        await sendText(from, (r && r.error === 'max_qty') ? tr('bk_err_max_qty', r.limit ?? 1) : tr('wa_edit_fail'));
    }

    // ── تقييم ──
    // Step 1 — authenticity «هل العرض حقيقي؟» (every purchase), then the stars. v11.98
    async function startRate(from, s, bc) {
        s.temp.rateBarcode = bc;
        let st = null;
        try { st = await rpc('bot_rating_status', aid(from, { p_barcode: bc })); } catch { st = null; }
        s.temp.rateStatus = (st && st.ok) ? st : null;
        // v12.30 — the vote is EDITABLE: show the current vote and offer to
        // change or keep it (3 buttons = WA cap; ✅ marks the current vote).
        if (st && st.ok && st.voted_auth) {
            const curLbl = st.my_vote === true ? tr('av_real_btn') : tr('av_fake_btn');
            return sendButtons(from, { body: tr('av_change_q', curLbl), buttons: [
                { id: `wa:av:${bc}:1`, title: (st.my_vote === true ? '✅ ' : '') + tr('av_real_btn') },
                { id: `wa:av:${bc}:0`, title: (st.my_vote === false ? '✅ ' : '') + tr('av_fake_btn') },
                { id: `wa:avskip:${bc}`, title: tr('av_keep_btn') },
            ] });
        }
        await sendButtons(from, { body: tr('av_question'), buttons: [
            { id: `wa:av:${bc}:1`, title: tr('av_real_btn') }, { id: `wa:av:${bc}:0`, title: tr('av_fake_btn') }, { id: `wa:bk1:${bc}`, title: tr('wa_back') },
        ] });
    }
    // Record (or CHANGE) the real/fake vote (barcode proves the completed purchase).
    async function castWaAuthVote(from, s, bc, isReal) {
        s.temp.rateBarcode = bc;
        const r = await rpc('bot_cast_authenticity_vote', aid(from, { p_deal_id: null, p_is_real: isReal, p_barcode: bc }));
        await sendText(from, (r && r.success) ? (r.changed ? tr('av_changed') : tr('av_thanks')) : tr('av_error'));
        return proceedWaStoreRating(from, s, bc);
    }
    // Already rated this STORE → show the previous stars+comment WITH an edit
    // button (v12.30 — bot_rate_store updates the old rating in place).
    async function proceedWaStoreRating(from, s, bc) {
        const st = s.temp.rateStatus;
        if (st && st.prev_score) {
            const stars = '⭐'.repeat(st.prev_score);
            const cmt = st.prev_comment ? `\n💬 ${st.prev_comment}` : '';
            return sendButtons(from, { body: tr('b_already_rated_store', st.shop_name || '', stars, cmt), buttons: [
                { id: `wa:redit:${bc}`, title: tr('rate_edit_btn') },
                { id: 'wa:bookings', title: tr('menu_bookings_buyer') },
                menuBtn(),
            ] });
        }
        return showRateStars(from, s, bc);
    }
    async function showRateStars(from, s, bc) {
        await sendButtons(from, { body: tr('wa_rate_prompt'), buttons: [
            { id: `wa:rst:${bc}:5`, title: '⭐⭐⭐⭐⭐' }, { id: `wa:rst:${bc}:4`, title: '⭐⭐⭐⭐' }, { id: `wa:rst:${bc}:3`, title: '⭐⭐⭐' },
        ] });
        await sendButtons(from, { body: '—', buttons: [
            { id: `wa:rst:${bc}:2`, title: '⭐⭐' }, { id: `wa:rst:${bc}:1`, title: '⭐' }, { id: `wa:bk1:${bc}`, title: tr('wa_back') },
        ] });
    }
    async function setRate(from, s, bc, score) {
        s.temp.rateBarcode = bc; s.temp.rateScore = score; s.step = 'await_rate_comment';
        await sendButtons(from, { body: tr('wa_rate_comment_q'), buttons: [{ id: 'wa:rskip', title: tr('wa_rate_skip') }] });
    }
    async function submitRate(from, s, comment) {
        s.step = 'idle';
        const r = await rpc('bot_rate_store', aid(from, { p_barcode: s.temp.rateBarcode, p_score: s.temp.rateScore, p_comment: comment || null }));
        if (r && r.success) return sendButtons(from, { body: tr('wa_rate_ok', '⭐'.repeat(r.score || 0)), buttons: [{ id: 'wa:bookings', title: tr('menu_bookings_buyer') }, menuBtn()] });
        await sendText(from, tr('wa_rate_fail'));
    }
    async function bookingContact(from, s, bc) {
        const r = await rpc('bot_booking_contact', aid(from, { p_barcode: bc }));
        if (r && r.success && r.phone) return sendButtons(from, { body: tr('wa_contact_phone', r.name || '', r.phone), buttons: [{ id: `wa:bk1:${bc}`, title: tr('wa_back') }] });
        await sendButtons(from, { body: tr('wa_contact_none'), buttons: [{ id: `wa:bk1:${bc}`, title: tr('wa_back') }] });
    }

    // ════════════════════════════════════════════════════════════════════════
    //  بحث / متابَعات
    // ════════════════════════════════════════════════════════════════════════
    async function startSearch(from, s) { s.step = 'await_search'; await sendText(from, tr('wa_search_prompt')); }
    async function runSearch(from, s, q) {
        s.step = 'idle';
        // bot_search يُرجع كائناً { deals, stores } لا مصفوفة — نقرأ الحقلين. v11.95
        const r = await rpc('bot_search', { p_query: q, p_limit: 9 }) || {};
        const deals = Array.isArray(r.deals) ? r.deals : [];
        const stores = Array.isArray(r.stores) ? r.stores : [];
        if (!deals.length && !stores.length) return sendButtons(from, { body: tr('wa_search_none', q), buttons: [{ id: 'wa:search', title: tr('menu_search') }, menuBtn()] });
        const rows = [];
        stores.slice(0, 3).forEach(st => rows.push(row(`wa:store:${st.store_id}`, `🏬 ${st.shop_name || ''}`, [st.city, st.region].filter(Boolean).join(' • '))));
        deals.slice(0, Math.max(0, 9 - rows.length)).forEach(d => rows.push(row(`wa:deal:${d.id}`, d.item_name || '', `${money(d.discounted_price)} ${cur()} • -${d.discount_percentage || 0}%`)));
        rows.push(menuRow());
        await sendList(from, { header: '🔎', body: tr('wa_search_results', q), button: tr('wa_menu_btn'), sections: [{ rows }] });
    }
    async function showFollowing(from, s) {
        if (!s.userId) return linkInstructions(from);
        const r = await rpc('bot_list_followed', aid(from));
        const merchants = (r && r.merchants) || [];
        if (!merchants.length) return sendButtons(from, { body: tr('wa_follows_none'), buttons: [{ id: 'wa:browse', title: tr('menu_browse') }, menuBtn()] });
        const rows = merchants.slice(0, 9).map(m => row(`wa:store:${m.store_id}`, m.name, tr('wa_follow_row', m.rating_avg || 0, m.rating_count || 0, m.active_deals || 0)));
        rows.push(menuRow());
        await sendList(from, { header: tr('menu_follows'), body: tr('wa_follows_title'), button: tr('wa_menu_btn'), sections: [{ rows }] });
    }

    // ════════════════════════════════════════════════════════════════════════
    //  تنبيهات (كلمات + ذكية)
    // ════════════════════════════════════════════════════════════════════════
    async function showAlerts(from, s) {
        if (!s.userId) return linkInstructions(from);
        const r = await rpc('bot_get_alerts', aid(from));
        if (!r || !r.success) return sendButtons(from, { body: tr('wa_err'), buttons: [menuBtn()] });
        const on = !!r.notify_via_whatsapp;
        const kwc = Array.isArray(r.keywords) ? r.keywords.length : 0;
        await sendButtons(from, { body: tr('wa_alerts_title', on ? tr('wa_alerts_on') : tr('wa_alerts_off'), kwc, r.smart_count || 0), buttons: [
            { id: 'wa:alkw', title: tr('wa_alerts_kw') }, { id: 'wa:alsmart', title: tr('wa_alerts_smart') },
            { id: on ? 'wa:altog:0' : 'wa:altog:1', title: on ? tr('wa_alerts_off_btn') : tr('wa_alerts_on_btn') },
        ] });
        await sendButtons(from, { body: '—', buttons: [menuBtn()] });
    }
    async function toggleAlerts(from, s, on) { await rpc('bot_set_telegram_notif', aid(from, { p_enabled: on })); return showAlerts(from, s); }
    async function showKeywords(from, s) {
        const r = await rpc('bot_get_alerts', aid(from));
        const kws = (r && Array.isArray(r.keywords)) ? r.keywords : [];
        let body = tr('wa_kw_title'); if (!kws.length) body += tr('wa_kw_none');
        const rows = [row('wa:kwadd', tr('wa_kw_add'), '')];
        kws.slice(0, 7).forEach((k, i) => rows.push(row(`wa:kwrm:${i}`, tr('wa_kw_rm', k), '')));
        rows.push(row('wa:alerts', tr('wa_back'), ''), menuRow());
        await sendList(from, { header: tr('wa_alerts_kw'), body, button: tr('wa_menu_btn'), sections: [{ rows }] });
    }
    async function promptKeyword(from, s) { s.step = 'await_kw'; await sendText(from, tr('wa_kw_add_prompt')); }
    async function addKeyword(from, s, kw) {
        s.step = 'idle';
        const r = await rpc('bot_add_notif_keyword', aid(from, { p_keyword: kw }));
        const e = r && r.error;
        await sendText(from, (r && r.success) ? tr('wa_kw_added') : e === 'exists' ? tr('wa_kw_exists') : e === 'too_many' ? tr('wa_kw_toomany') : tr('wa_kw_badlen'));
        return showKeywords(from, s);
    }
    async function removeKeyword(from, s, idx) { await rpc('bot_remove_notif_keyword', aid(from, { p_index: idx })); await sendText(from, tr('wa_kw_removed')); return showKeywords(from, s); }

    function smartDraft(s) { return s.temp.smart || (s.temp.smart = { categories: [], regions: [], cities: [], malls: [], keywords: [], labels: [] }); }
    function smartSummary(s) { const d = smartDraft(s); const p = [...d.labels]; if (d.keywords.length) p.push('🔤 ' + d.keywords.join(', ')); return p.length ? p.join('\n') : tr('wa_smart_none_crit'); }
    async function showSmartAlerts(from, s) {
        const r = await rpc('bot_get_smart_alerts', aid(from));
        const alerts = (r && Array.isArray(r.alerts)) ? r.alerts : [];
        let body = tr('wa_smart_title'); if (!alerts.length) body += tr('wa_smart_none');
        const rows = [row('wa:smnew', tr('wa_smart_new'), '')];
        alerts.slice(0, 6).forEach((a, i) => rows.push(row(`wa:smrm:${i}`, tr('wa_smart_rm', i + 1), '')));
        rows.push(row('wa:alerts', tr('wa_back'), ''), menuRow());
        await sendList(from, { header: tr('wa_alerts_smart'), body, button: tr('wa_menu_btn'), sections: [{ rows }] });
    }
    async function smartNew(from, s) { s.temp.smart = null; smartDraft(s); return smartBuilder(from, s); }
    async function smartBuilder(from, s) {
        s.step = 'idle';
        await sendButtons(from, { body: tr('wa_smart_build', smartSummary(s)), buttons: [
            { id: 'wa:smcat', title: tr('wa_smart_add_cat') }, { id: 'wa:smrg', title: tr('wa_smart_add_rg') }, { id: 'wa:smkw', title: tr('wa_smart_add_kw') },
        ] });
        await sendButtons(from, { body: '—', buttons: [
            { id: 'wa:smsave', title: tr('wa_smart_save') }, { id: 'wa:smclear', title: tr('wa_smart_clear') }, { id: 'wa:alerts', title: tr('wa_back') },
        ] });
    }
    async function smartAddCat(from, s) {
        const rows = Object.keys(CAT).filter(k => k !== 'all').slice(0, 9).map(k => row(`wa:smpc:${k}`, catLabel(k), ''));
        rows.push(row('wa:smbuild', tr('wa_back'), ''));
        await sendList(from, { header: tr('wa_smart_add_cat'), body: tr('wa_pick_category'), button: tr('wa_menu_btn'), sections: [{ rows }] });
    }
    async function smartPickCat(from, s, cat) { const d = smartDraft(s); if (!d.categories.includes(cat)) { d.categories.push(cat); d.labels.push('🗂 ' + catLabel(cat)); } return smartBuilder(from, s); }
    async function smartAddRegion(from, s) {
        const regions = await rpc('bot_geo_regions', {}) || []; s.temp.smRegions = regions;
        const rows = regions.slice(0, 9).map(r => row(`wa:smpr:${r.id}`, geoLabel(r), ''));
        rows.push(row('wa:smbuild', tr('wa_back'), ''));
        await sendList(from, { header: tr('wa_smart_add_rg'), body: tr('wa_pick_region'), button: tr('wa_menu_btn'), sections: [{ rows }] });
    }
    async function smartPickRegion(from, s, id) { const d = smartDraft(s); const r = (s.temp.smRegions || []).find(x => x.id === id); if (!d.regions.includes(id)) { d.regions.push(id); d.labels.push('🗺 ' + (r ? geoLabel(r) : id)); } return smartBuilder(from, s); }
    async function smartPromptKw(from, s) { s.step = 'await_smart_kw'; await sendText(from, tr('wa_smart_kw_prompt')); }
    async function smartAddKw(from, s, kw) { s.step = 'idle'; const d = smartDraft(s); const k = String(kw).trim().slice(0, 40); if (k && !d.keywords.includes(k)) d.keywords.push(k); return smartBuilder(from, s); }
    async function smartSave(from, s) {
        const d = smartDraft(s);
        const has = d.categories.length || d.regions.length || d.cities.length || d.malls.length || d.keywords.length;
        if (!has) { await sendText(from, tr('wa_smart_empty')); return smartBuilder(from, s); }
        const r = await rpc('bot_add_smart_alert', aid(from, { p_rule: { categories: d.categories, regions: d.regions, cities: d.cities, malls: d.malls, keywords: d.keywords } }));
        s.temp.smart = null;
        if (r && r.success) { await sendText(from, tr('wa_smart_saved')); return showSmartAlerts(from, s); }
        await sendText(from, (r && r.error === 'too_many') ? tr('wa_smart_toomany') : tr('wa_smart_empty'));
        return showSmartAlerts(from, s);
    }
    async function smartClear(from, s) { s.temp.smart = null; smartDraft(s); return smartBuilder(from, s); }
    async function smartRemove(from, s, idx) { await rpc('bot_remove_smart_alert', aid(from, { p_index: idx })); await sendText(from, tr('wa_smart_removed')); return showSmartAlerts(from, s); }

    // ════════════════════════════════════════════════════════════════════════
    //  مسابقات
    // ════════════════════════════════════════════════════════════════════════
    async function showContests(from, s) {
        const list0 = await rpc('bot_list_contests', aid(from)) || [];
        if (!list0.length) return sendButtons(from, { body: tr('wa_contests_none'), buttons: [menuBtn()] });
        s.temp.contests = list0;
        const rows = list0.slice(0, 9).map(c => row(`wa:ct:${c.id}`, c.title, c.entered ? tr('wa_contest_entered') : (c.prize || '')));
        rows.push(menuRow());
        await sendList(from, { header: tr('menu_contests'), body: tr('wa_contests_title'), button: tr('wa_menu_btn'), sections: [{ rows }] });
    }
    async function openContest(from, s, id) {
        const c = await rpc('bot_get_contest', aid(from, { p_contest_id: id }));
        if (!c) return sendButtons(from, { body: tr('wa_contests_none'), buttons: [{ id: 'wa:contests', title: tr('menu_contests') }] });
        s.temp.contest = c;
        let body = `🎁 *${c.title}*\n${c.description || ''}`;
        if (c.prize) body += tr('wa_contest_prize', c.prize);
        if (c.entered) return sendButtons(from, { body: body + '\n\n' + tr('wa_contest_done'), buttons: [{ id: 'wa:contests', title: tr('menu_contests') }] });
        if (!c.has_phone) return sendButtons(from, { body: body + '\n\n' + tr('wa_contest_need_link'), buttons: [{ id: 'wa:link', title: tr('menu_login_link') }, { id: 'wa:contests', title: tr('menu_contests') }] });
        const btns = [];
        if (c.live) btns.push({ id: `wa:ctgo:${id}`, title: tr('wa_contest_enter') });
        btns.push({ id: 'wa:contests', title: tr('menu_contests') });
        await sendButtons(from, { body, buttons: btns });
    }
    async function startQuiz(from, s, id) {
        const c = (s.temp.contest && s.temp.contest.id === id) ? s.temp.contest : await rpc('bot_get_contest', aid(from, { p_contest_id: id }));
        if (!c) return showContests(from, s);
        s.temp.contest = c; s.temp.quizIdx = 0; s.temp.quizAns = {};
        return askQuiz(from, s);
    }
    async function askQuiz(from, s) {
        const c = s.temp.contest; const qs = Array.isArray(c.questions) ? c.questions : [];
        if (s.temp.quizIdx >= qs.length) return submitContest(from, s);
        const q = qs[s.temp.quizIdx]; const opts = Array.isArray(q.options) ? q.options : [];
        if (!opts.length) { s.temp.quizIdx++; return askQuiz(from, s); }
        s.temp.quizOpts = opts;
        const rows = opts.slice(0, 9).map((o, i) => row(`wa:cq:${i}`, String(o), ''));
        rows.push(row('wa:contests', tr('wa_cancel'), ''));
        await sendList(from, { header: '🎁', body: tr('wa_contest_q', s.temp.quizIdx + 1, qs.length, q.text || q.question || ''), button: tr('wa_menu_btn'), sections: [{ rows }] });
    }
    async function answerQuiz(from, s, optIdx) {
        const c = s.temp.contest; const qs = c.questions || []; const q = qs[s.temp.quizIdx]; const opt = (s.temp.quizOpts || [])[optIdx];
        if (q && opt != null) s.temp.quizAns[q.id] = opt;
        s.temp.quizIdx++; return askQuiz(from, s);
    }
    async function submitContest(from, s) {
        const c = s.temp.contest;
        const r = await rpc('bot_submit_contest_entry', aid(from, { p_contest_id: c.id, p_answers: s.temp.quizAns || {}, p_social: {} }));
        s.temp.contest = null;
        if (r && r.success) return sendButtons(from, { body: tr(r.qualified ? 'wa_contest_win' : 'wa_contest_lose', r.score, r.max_score), buttons: [{ id: 'wa:contests', title: tr('menu_contests') }, menuBtn()] });
        await sendButtons(from, { body: tr('wa_contest_fail'), buttons: [{ id: 'wa:contests', title: tr('menu_contests') }] });
    }

    // ════════════════════════════════════════════════════════════════════════
    //  التاجر — إحصائيات / طلبات / تحقّق
    // ════════════════════════════════════════════════════════════════════════
    function sellerGate(from, s) { if (!ownsStore(s)) { sendButtons(from, { body: tr('wa_sellers_only'), buttons: [menuBtn()] }); return false; } return true; }
    async function sellerStats(from, s) {
        if (!sellerGate(from, s)) return;
        const st = await rpc('bot_get_seller_stats', aid(from));
        if (!st) return sendButtons(from, { body: tr('wa_err'), buttons: [menuBtn()] });
        await sendButtons(from, { body: tr('wa_s_stats', st.shop || s.shop || '', DIV, st.total_bookings || 0, st.today_bookings || 0, st.pending_bookings || 0, st.active_deals || 0, money(st.total_revenue || 0), cur()), buttons: [
            { id: 'wa:s:orders', title: tr('menu_seller_bookings') }, menuBtn(),
        ] });
    }
    async function adminStats(from, s) {
        if (!s.isAdmin) return mainMenu(from, s);
        const st = await rpc('bot_get_admin_stats', aid(from));
        if (!st || !st.success) return sendButtons(from, { body: tr('wa_err'), buttons: [menuBtn()] });
        await sendButtons(from, { body: tr('wa_a_stats', DIV, st.total_users || 0, st.merchants || 0, st.buyers || 0, st.active_deals || 0, st.total_bookings || 0, st.today_bookings || 0, st.pending_reports || 0), buttons: [menuBtn()] });
    }
    async function sellerOrdersMenu(from, s) {
        if (!sellerGate(from, s)) return;
        await sendButtons(from, { body: tr('wa_s_orders_title'), buttons: [
            { id: 'wa:so:cur', title: tr('wa_bk_current') }, { id: 'wa:so:prev', title: tr('wa_bk_previous') }, menuBtn(),
        ] });
    }
    async function showSellerOrders(from, s, scope) {
        if (!sellerGate(from, s)) return;
        const list0 = await rpc('bot_get_seller_bookings', aid(from, { p_scope: scope })) || [];
        if (!list0.length) return sendButtons(from, { body: tr(scope === 'previous' ? 'wa_so_none_prev' : 'wa_so_none_cur'), buttons: [{ id: 'wa:s:orders', title: tr('menu_seller_bookings') }, menuBtn()] });
        s.temp.soCache = {}; list0.forEach(b => { s.temp.soCache[b.barcode] = b; });
        const rows = list0.slice(0, 9).map(b => row(`wa:so1:${b.barcode}`, b.deal_name || b.barcode, tr('wa_so_row', statusLabel(b.status), b.user_name || '—', b.quantity)));
        rows.push(menuRow());
        await sendList(from, { header: tr(scope === 'previous' ? 'wa_bk_previous' : 'wa_bk_current'), body: tr('wa_so_pick'), button: tr('wa_menu_btn'), sections: [{ rows }] });
    }
    function soVal(s, bc) { return (s.temp.soCache || {})[bc] || null; }
    async function sellerOrderDetail(from, s, bc) {
        // v12.22: تحديث إجباري من القاعدة — نفس علاج بطاقة المشتري (حالة قديمة/عدّاد ميت).
        const all = await rpc('bot_get_seller_bookings', aid(from, { p_scope: 'all' })) || [];
        s.temp.soCache = s.temp.soCache || {};
        all.forEach(x => { s.temp.soCache[x.barcode] = x; });
        let b = soVal(s, bc);
        // v14.31 — سقف القائمة ٣٠ صفّاً. طلبُ التاجر الحادي والثلاثون كان يُقابَل
        // بـ«انتهت الجلسة» وهو قائمٌ في القاعدة. نسأل عنه وحده قبل النفي.
        if (!b) {
            const one = await rpc('bot_lookup_booking', aid(from, { p_code: bc }));
            if (one && one.success && one.booking) { b = one.booking; s.temp.soCache[b.barcode] = b; }
        }
        if (!b) return sendButtons(from, { body: tr('wa_session_ended'), buttons: [{ id: 'wa:s:orders', title: tr('menu_seller_bookings') }] });
        // v14.35 — طريقة الدفع وحالة السداد (طلب ناصر ٧). الدالة تُرجعهما منذ
        // v13.11 ولم تكن البطاقة تعرض أيّاً منهما، فالتاجر قد يسلّم طلباً اختار
        // صاحبه البطاقة ولم يدفع بعد.
        const online = String(b.payment_method || '') === 'online';
        let dlv = '\n' + (!online ? '💵 ' + tr('pay_cod_line')
                          : b.paid ? '💳 ' + tr('pay_online_paid')
                                   : '⏳ ' + tr('pay_online_unpaid'));
        if (b.merchant_note) dlv += `\n🏪 ${b.merchant_note}`;
        if (b.fulfillment === 'delivery') {
            dlv += `\n${tr('dlv_seller_line', [b.delivery_label, b.delivery_details].filter(x => x && String(x).trim()).join(' — ') || tr('inv_delivery'))}`;
            if (Number(b.delivery_fee) > 0) dlv += `\n🚚 ${tr('inv_delivery_fee')}: ${money(b.delivery_fee)} ${cur()}`;
            if (b.delivery_phone) dlv += `\n📞 ${b.delivery_phone}`;
            // رابط الملاحة نصّاً: واتساب يجعله قابلاً للنقر، وزرّ URL غير متاح
            // في الردود السريعة. الإحداثي يُفحص أولاً — رابطٌ إلى NaN أسوأ من لا رابط.
            const dlat = Number(b.delivery_lat), dlng = Number(b.delivery_lng);
            if (Number.isFinite(dlat) && Number.isFinite(dlng)) {
                const url = dirLink({ map_lat: dlat, map_lng: dlng });
                if (url) dlv += `\n${tr('dlv_seller_map')}: ${url}`;
            }
        } else if (b.fulfillment === 'pickup') {
            dlv += `\n${tr('dlv_pickup_line')}`;
        }
        const extra = (b.notes ? tr('wa_bk_note', b.notes) : '') + dlv + bkStatusLines(b);
        const body = tr('wa_so_detail', bc, b.deal_name, b.user_name || '—', b.user_phone || '—', b.quantity, prepLabel(b.prep_time), statusLabel(b.status), extra);
        const btns = [];
        if (b.status === 'pending') btns.push({ id: `wa:ack:${bc}`, title: tr('wa_ack') });
        if (b.status === 'pending' || b.status === 'acknowledged') btns.push({ id: `wa:done:${bc}`, title: tr('wa_complete') });
        btns.push({ id: `wa:chat:${bc}`, title: tr('wa_chat_btn') });
        await sendButtons(from, { body, buttons: btns.slice(0, 3) });
        // التاجر يقدر يلغي حجز المشتري (كان ناقصاً). v12.07
        const row2 = [{ id: `wa:call:${bc}`, title: tr('wa_bk_call') }];
        if (b.status === 'pending' || b.status === 'acknowledged') row2.push({ id: `wa:scancel:${bc}`, title: tr('wa_bk_cancel') });
        row2.push({ id: 'wa:s:orders', title: tr('menu_seller_bookings') });
        await sendButtons(from, { body: '—', buttons: row2.slice(0, 3) });
        // v14.07 — التتبّع في صفّ ثالث: واتساب يبتر ما زاد على ٣ أزرار **بصمت**،
        // وصفّا البطاقة أعلاه ممتلئان أصلاً. يظهر لطلب توصيل نشط وحده، وزرّ
        // الإيقاف يحلّ محلّ زرّ البدء ما دام البثّ مُفعَّلاً فلا يبحث عنه أحد.
        if (b.fulfillment === 'delivery' && (b.status === 'pending' || b.status === 'acknowledged')) {
            // v14.42 — الحالة من القاعدة لا من الذاكرة (تُمسح مع كل إعادة تشغيل).
            const trkNow = b.dlv_status || (s.temp.trackBarcode === bc ? 'on_the_way' : null);
            const on = trkNow === 'on_the_way' || trkNow === 'arrived';
            // 🪤 واتساب يبتر الزرّ الرابع في الصفّ **بصمت**، فلا نتجاوز ثلاثة.
            // «وصلت» تُعرض في صفّها حين يكون البثّ جارياً ولم يصل بعد.
            const row = [
                on ? { id: `wa:dtrkoff:${bc}`, title: trunc(tr('dlv_trk_wa_stop'), LIM.btnTitle) }
                   : { id: `wa:dtrk:${bc}`,    title: trunc(tr('dlv_trk_wa_btn'),  LIM.btnTitle) },
            ];
            if (trkNow === 'on_the_way') row.push({ id: `wa:dtrkar:${bc}`, title: trunc(tr('dlv_trk_arrived_btn'), LIM.btnTitle) });
            if (on) row.push({ id: `wa:dtrkdl:${bc}`, title: trunc(tr('dlv_trk_delivered_btn'), LIM.btnTitle) });
            if (row.length < 3) row.push({ id: `wa:so1:${bc}`, title: tr('wa_back') });
            await sendButtons(from, { body: on ? tr('dlv_trk_on_line') : '—', buttons: row.slice(0, 3) });
        }
    }

    // ══ v14.07: تتبّع التوصيل ═════════════════════════════════════════════════
    // واتساب Cloud API **لا يوصّل «الموقع الحيّ»** إطلاقاً (لا نوع رسالة له ولا
    // تحديثات)، فالبديل الصادق: التاجر يرسل موقعه رسالةً كلما تحرّك — ونقول له
    // ذلك صراحةً بدل إيهامه ببثّ تلقائي لا وجود له.
    // الخصوصية كما في تيليجرام: لا تسجيل بلا ضغطة بدء، ولا يرى الموقعَ إلا مشتري
    // ذلك الطلب، والإيقاف بضغطة واحدة حاضرة في كل رسالة.
    const TRK_STATUSES = ['preparing', 'on_the_way', 'arrived', 'delivered', 'cancelled'];
    const trkStatusLabel = st => tr(TRK_STATUSES.includes(st) ? `dlv_st_${st}` : 'dlv_st_preparing');
    const trkAgeText = sec => { const m = Math.max(1, Math.round(Number(sec || 0) / 60)); return m < 60 ? tr('dur_min', m) : tr('dur_hour', Math.round(m / 60)); };
    const trkNums = r => [
        r.remaining_km == null ? '—' : fmtKm(Number(r.remaining_km)),
        r.eta_min == null ? '—' : Math.max(1, Math.round(Number(r.eta_min))),
    ];
    const trkStopBtns = bc => [
        { id: `wa:dtrkoff:${bc}`, title: trunc(tr('dlv_trk_wa_stop'), LIM.btnTitle) },
        { id: `wa:so1:${bc}`, title: tr('wa_back') },
    ];

    async function startTrack(from, s, bc) {
        if (!sellerGate(from, s)) return;
        s.temp.trackBarcode = bc; s.temp.trackOn = false;
        await sendButtons(from, { body: trunc(tr('dlv_trk_wa_how', bc), LIM.body), buttons: trkStopBtns(bc) });
    }
    async function stopTrack(from, s, bc) {
        s.temp.trackBarcode = null; s.temp.trackOn = false;
        // v14.42 — 🪤 كان الإيقاف يمسح حقلاً في الذاكرة ولا يكتب شيئاً في
        // القاعدة، والصفّ يبقى `on_the_way` فيظلّ المشتري يرى دبّوساً حيّاً.
        await rpc('bot_delivery_track_status', aid(from, { p_barcode: bc, p_status: 'cancelled' })).catch(() => {});
        await sendButtons(from, { body: tr('dlv_trk_wa_stopped'), buttons: [{ id: `wa:so1:${bc}`, title: tr('wa_back') }] });
    }

    // v14.42 — «وصلت» و«تم التسليم»: لم تكونا موجودتين في واتساب إطلاقاً.
    async function setTrackState(from, s, st, bc) {
        if (!sellerGate(from, s)) return;
        const r = await rpc('bot_delivery_track_status', aid(from, { p_barcode: bc, p_status: st }));
        if (!r || !r.ok) {
            const e = r && r.error;
            return sendButtons(from, {
                body: tr(e === 'not_acknowledged' ? 'dlv_trk_ack_first' : 'dlv_trk_state_failed'),
                buttons: [{ id: `wa:so1:${bc}`, title: tr('wa_back') }] });
        }
        if (st === 'delivered') { s.temp.trackBarcode = null; s.temp.trackOn = false; }
        await sendButtons(from, {
            body: tr(st === 'arrived' ? 'dlv_trk_arrived_ok' : 'dlv_trk_delivered_ok'),
            buttons: [{ id: `wa:so1:${bc}`, title: tr('wa_back') }] });
    }
    // نبضة واحدة → القاعدة. true = الموقع استُهلك للتتبّع (فيتوقّف onLocation عندها).
    async function trackPing(from, s, loc) {
        const bc = s.temp.trackBarcode; if (!bc) return false;
        // واتساب لا يرسل اتجاهاً ولا سرعة مع رسالة الموقع — نمرّرهما null بدل تخمين.
        const r = await rpc('bot_delivery_track_ping', aid(from, {
            p_barcode: bc, p_lat: loc.latitude, p_lng: loc.longitude, p_heading: null, p_speed_kmh: null }));
        if (!r) return true;                      // عطل شبكة عابر — لا نُنهي بثّاً قائماً
        if (r.ok === false) {
            if (r.error === 'bad_point') { if (!s.temp.trackOn) await sendText(from, tr('dlv_trk_err_point')); return true; }
            s.temp.trackBarcode = null; s.temp.trackOn = false;
            await sendText(from,
                r.error === 'closed'       ? tr('dlv_trk_err_closed')
              : r.error === 'forbidden'    ? tr('dlv_trk_err_forbidden')
              : r.error === 'not_delivery' ? tr('dlv_trk_err_notdlv')
              : r.error === 'not_linked'   ? tr('dlv_trk_err_link')
              :                              tr('dlv_where_err'));
            return true;
        }
        if (r.throttled) return true;             // حدّ الأربع ثوانٍ في القاعدة — يُتجاهل بصمت
        s.temp.trackOn = true;
        const [km, min] = trkNums(r);
        await sendButtons(from, { body: tr('dlv_trk_wa_ok', km, min), buttons: trkStopBtns(bc) });
        return true;
    }
    // المشتري: لقطة واحدة عند الطلب — لا بثّ مستمرّ إليه.
    async function whereIsOrder(from, s, bc) {
        if (!s.userId) return sendButtons(from, { body: tr('wa_login_first'), buttons: [{ id: 'wa:link', title: tr('menu_login_link') }, menuBtn()] });
        const r = await rpc('bot_delivery_track_get', aid(from, { p_barcode: bc }));
        const back = [{ id: `wa:bk1:${bc}`, title: tr('wa_back') }, { id: 'wa:bookings', title: tr('menu_bookings_buyer') }];
        if (!r || r.ok === false)
            return sendButtons(from, { body: r && r.error === 'not_delivery' ? tr('dlv_where_not_dlv') : tr('dlv_where_err'), buttons: back });
        const L = [`${tr('dlv_where_title')} ${bc}`, DIV, trkStatusLabel(r.status)];
        if (r.label) L.push(tr('dlv_booked_line', r.label).replace(/^\n/, ''));
        if (r.remaining_km != null || r.eta_min != null) { const [km, min] = trkNums(r); L.push(tr('dlv_where_dist', km, min)); }
        // ⚠️ العقد: live=false ⇒ lat/lng تعودان null — فلا ندّعي «مباشر» بلا إحداثي.
        const lat = Number(r.lat), lng = Number(r.lng);
        const livePoint = !!r.live && Number.isFinite(lat) && Number.isFinite(lng);
        if (livePoint) {
            L.push(tr('dlv_where_live_note'));
            // ⚠️ dirLink يقرأ map_lat/map_lng لا lat/lng — تمرير الاسمين الخطأ
            // يُعيد null فيغيب الرابط **بصمت** بلا أي خطأ ظاهر.
            const url = dirLink({ map_lat: lat, map_lng: lng });
            if (url) L.push(`${tr('dlv_where_map')}: ${url}`);
        }
        else if (r.status === 'delivered' || r.status === 'cancelled') L.push(tr('dlv_where_done'));
        else if (r.age_sec != null)                                    L.push(tr('dlv_where_stale', trkAgeText(r.age_sec)));
        else                                                           L.push(tr('dlv_where_no_loc'));
        await sendButtons(from, { body: trunc(L.join('\n'), LIM.body), buttons: back });
    }

    async function askSellerCancel(from, s, bc) {
        await sendButtons(from, { body: tr('wa_cancel_confirm', bc), buttons: [
            { id: `wa:sdcancel:${bc}`, title: tr('wa_cancel_yes') }, { id: `wa:so1:${bc}`, title: tr('wa_back') },
        ] });
    }
    async function doSellerCancel(from, s, bc) {
        const r = await rpc('bot_cancel_booking', aid(from, { p_barcode: bc }));
        // v14.21 — توأم تيليجرام: التاجر يصطدم بحارس الدفع أيضاً، وكان يُردّ
        // عليه «تعذّر الإلغاء» بلا سبب ولا مخرج ومحاولته لن تنجح أبداً.
        if (r && r.error === 'paid_needs_refund') {
            await sendText(from, tr('wa_rf_seller_paid_cannot_cancel'));
            s.temp.soCache = {};
            return showSellerOrders(from, s, 'current');
        }
        await sendText(from, (r && r.success) ? tr('wa_cancel_ok') : tr('wa_cancel_fail'));
        s.temp.soCache = {};
        return showSellerOrders(from, s, 'current');
    }
    async function ackOrder(from, s, bc) {
        const r = await rpc('bot_acknowledge_booking', aid(from, { p_barcode: bc }));
        if (r && r.success) { await sendText(from, tr('wa_ack_ok', r.user_name || '—')); s.temp.soCache = {}; if (s.pendingBookings > 0) s.pendingBookings--; }
        else await sendText(from, tr('wa_ack_fail'));
        return sellerOrderDetail(from, s, bc);
    }
    async function completeOrder(from, s, bc, msg) {
        const r = await rpc('bot_complete_booking', aid(from, { p_barcode: bc, p_message: msg || null }));
        if (r && r.success) { await sendButtons(from, { body: tr('wa_complete_ok', r.user_name || '—', r.quantity), buttons: [{ id: 'wa:s:orders', title: tr('menu_seller_bookings') }, menuBtn()] }); s.temp.soCache = {}; }
        else await sendText(from, tr('wa_complete_fail'));
    }
    async function startVerify(from, s) { if (!sellerGate(from, s)) return; s.step = 'await_barcode'; await sendText(from, tr('wa_verify_title')); }
    async function doVerify(from, s, code) {
        s.step = 'idle';
        const r = await rpc('bot_verify_booking', aid(from, { p_barcode: String(code).toUpperCase() }));
        if (!r || !r.success) return sendButtons(from, { body: tr('wa_verify_notfound'), buttons: [{ id: 'wa:s:verify', title: tr('menu_verify_booking') }, menuBtn()] });
        s.temp.soCache = s.temp.soCache || {}; s.temp.soCache[r.barcode] = { barcode: r.barcode, deal_name: r.deal_name, user_name: r.user_name, user_phone: r.user_phone, quantity: r.quantity, status: r.status, notes: r.notes, prep_time: '' };
        await sendButtons(from, { body: tr('wa_verify_res', r.barcode, r.deal_name, r.user_name || '—', r.user_phone || '—', r.quantity, statusLabel(r.status)), buttons: [
            ...(r.status === 'pending' || r.status === 'acknowledged' ? [{ id: `wa:done:${r.barcode}`, title: tr('wa_complete') }] : []),
            { id: `wa:so1:${r.barcode}`, title: tr('wa_order_details') }, menuBtn(),
        ].slice(0, 3) });
    }

    // ════════════════════════════════════════════════════════════════════════
    //  التاجر — عروضي (قائمة + بطاقة + إيقاف/تفعيل/حذف)
    // ════════════════════════════════════════════════════════════════════════
    async function sellerDealsMenu(from, s) {
        if (!sellerGate(from, s)) return;
        await sendButtons(from, { body: tr('wa_s_deals_title'), buttons: [
            { id: 'wa:sd:active', title: tr('wa_s_deals_active') }, { id: 'wa:sd:ended', title: tr('wa_s_deals_ended') }, { id: 'wa:s:add', title: tr('menu_add_deal') },
        ] });
        await sendButtons(from, { body: '—', buttons: [menuBtn()] });
    }
    async function showSellerDeals(from, s, scope) {
        if (!sellerGate(from, s)) return;
        const all = await rpc('bot_get_seller_deals', aid(from)) || [];
        const list0 = all.filter(d => scope === 'ended' ? d.status !== 'active' : d.status === 'active');
        if (!list0.length) return sendButtons(from, { body: tr('wa_s_deals_none'), buttons: [{ id: 'wa:s:add', title: tr('menu_add_deal') }, { id: 'wa:s:deals', title: tr('wa_back') }, menuBtn()] });
        s.temp.sdCache = {}; list0.forEach(d => { s.temp.sdCache[d.id] = d; });
        const rows = list0.slice(0, 9).map(d => row(`wa:sd1:${d.id}`, d.item_name, tr('wa_s_deal_row', statusLabel(d.status), money(d.discounted_price), cur(), STK.sellerQtyShort(d))));
        rows.push(menuRow());
        await sendList(from, { header: scope === 'ended' ? tr('wa_s_deals_ended') : tr('wa_s_deals_active'), body: tr('wa_s_deals_pick'), button: tr('wa_menu_btn'), sections: [{ rows }] });
    }
    function sdVal(s, id) { return (s.temp.sdCache || {})[id] || null; }
    async function sellerDealDetail(from, s, id) {
        let d = sdVal(s, id);
        if (!d) d = await rpc('bot_get_seller_deal', aid(from, { p_deal_id: id }));
        if (!d) return sendButtons(from, { body: tr('wa_session_ended'), buttons: [{ id: 'wa:s:deals', title: tr('menu_seller_deals') }] });
        s.temp.sdCache = s.temp.sdCache || {}; s.temp.sdCache[id] = d;
        const qty = STK.sellerQty(d); // v15.05 — مخزونه الكامل لا المتاح
        const desc = d.description ? tr('wa_desc_line', String(d.description).slice(0, 200)) : '';
        const body = tr('wa_s_deal_detail', d.item_name, statusLabel(d.status), priceBlock(d.original_price, d.discounted_price, d.discount_percentage), qty, catLabel(d.category), desc);
        const isActive = d.status === 'active';
        await sendButtons(from, { body, buttons: [
            { id: `wa:ded:menu:${id}`, title: tr('wa_s_deal_edit') },
            { id: isActive ? `wa:tgl:${id}:paused` : `wa:tgl:${id}:active`, title: isActive ? tr('wa_s_deal_pause') : tr('wa_s_deal_activate') },
            { id: `wa:del:${id}`, title: tr('wa_s_deal_delete') },
        ] });
        await sendButtons(from, { body: '—', buttons: [{ id: 'wa:s:deals', title: tr('menu_seller_deals') }, menuBtn()] });
    }
    async function toggleDeal(from, s, id, status) { if (status === 'active' && await pubBlocked(from)) return sellerDealDetail(from, s, id);   // v14.94 — الإظهار وحده يمرّ بالبوّابة، لا الإيقاف
        const r = await rpc('bot_toggle_deal', aid(from, { p_deal_id: id, p_status: status }));
        if (r && r.error === 'no_subscription') return sendButtons(from, { body: tr('wa_publish_no_sub'), buttons: [{ id: 'wa:s:sub', title: tr('menu_subscription') }, { id: 'wa:s:deals', title: tr('wa_back') }] });
        await sendText(from, (r && r.success) ? (status === 'active' ? tr('wa_s_deal_activated') : tr('wa_s_deal_paused')) : tr('wa_edit_fail'));
        s.temp.sdCache = {};
        return sellerDealDetail(from, s, id);
    }
    async function askDeleteDeal(from, s, id) {
        await sendButtons(from, { body: tr('wa_s_deal_del_confirm'), buttons: [{ id: `wa:delok:${id}`, title: tr('wa_s_deal_del_yes') }, { id: `wa:sd1:${id}`, title: tr('wa_back') }] });
    }
    async function doDeleteDeal(from, s, id) {
        const r = await rpc('bot_delete_deal', aid(from, { p_deal_id: id }));
        if (r && r.success) await sendButtons(from, { body: tr('wa_s_deal_deleted'), buttons: [{ id: 'wa:s:deals', title: tr('menu_seller_deals') }, menuBtn()] });
        else await sendText(from, r && r.error === 'has_bookings' ? tr('wa_s_deal_del_hasbk', r.count) : tr('wa_edit_fail'));
    }

    // ── تعديل عرض ──
    async function editDealMenu(from, s, id) {
        const d = sdVal(s, id) || await rpc('bot_get_seller_deal', aid(from, { p_deal_id: id }));
        if (!d) return sendButtons(from, { body: tr('wa_session_ended'), buttons: [{ id: 'wa:s:deals', title: tr('menu_seller_deals') }] });
        s.temp.sdCache = s.temp.sdCache || {}; s.temp.sdCache[id] = d; s.temp.editDealId = id;
        // v12.18: صفّا «طريقة الانتهاء» و«الموقع» جديدان — المجموع ١٠ صفوف بالضبط (سقف واتساب).
        await sendList(from, { header: tr('wa_ed_title', d.item_name), body: tr('wa_ed_pick'), button: tr('wa_menu_btn'), sections: [{ rows: [
            row(`wa:ded:name:${id}`, tr('wa_ed_name'), ''),
            row(`wa:ded:price:${id}`, tr('wa_ed_price'), ''),
            row(`wa:ded:qty:${id}`, tr('wa_ed_qty_limits'), ''),
            row(`wa:ded:desc:${id}`, tr('wa_ed_desc'), ''),
            row(`wa:ded:cat:${id}`, tr('wa_ed_cat'), ''),
            row(`wa:ded:expiry:${id}`, tr('wa_ed_expiry'), ''),
            row(`wa:ded:photos:${id}`, tr('wa_ed_photos'), ''),
            row(`wa:ded:loc:${id}`, tr('wa_ed_loc'), ''),
            row(`wa:sd1:${id}`, tr('wa_back'), ''), menuRow(),
        ] }] });
    }
    async function editDealField(from, s, field, id) {
        s.temp.editDealId = id; s.temp.flow = 'edit';
        const d = sdVal(s, id) || await rpc('bot_get_seller_deal', aid(from, { p_deal_id: id }));
        if (!d) return sendButtons(from, { body: tr('wa_session_ended'), buttons: [{ id: 'wa:s:deals', title: tr('menu_seller_deals') }] });
        s.temp.sdCache = s.temp.sdCache || {}; s.temp.sdCache[id] = d;
        if (field === 'name')  { s.step = 'ed_name'; return sendText(from, tr('wa_ed_name_prompt', d.item_name || '—')); }
        if (field === 'price') { s.step = 'ed_orig'; return sendText(from, tr('wa_ed_orig_prompt', money(d.original_price), money(d.discounted_price))); }
        if (field === 'desc')  { s.step = 'ed_desc'; return sendText(from, tr('wa_ed_desc_prompt2', String(d.description || '—').slice(0, 300))); }
        // v12.29 — صف «الكمية وحدود الحجز» يتفرّع لخيارين (قائمة التعديل ممتلئة — سقف ١٠ صفوف)
        if (field === 'qty') {   // v15.07 — الأزرارُ الثلاثة صارت قائمةً لتتّسع للدرجة ٠ (السقف ١٠ صفوف)
            return sendList(from, { header: tr('wa_ed_qty'), body: tr('wa_ed_qty_or_limits'), button: tr('wa_menu_btn'), sections: [{ rows: [
                row(`wa:ded:qonly:${id}`, tr('wa_ed_qty'), ''), row(`wa:ded:stock:${id}`, tr('sd_stock_btn'), ''),
                row(`wa:so:${id}:${d.sold_out ? 0 : 1}`, d.sold_out ? tr('sd_soldout_off') : tr('sd_soldout_on'), ''),
                row(`wa:ded:limits:${id}`, tr('sd_edit_limits'), ''), row(`wa:ded:menu:${id}`, tr('wa_back'), ''),
            ] }] });
        }
        if (field === 'qonly')  { s.temp.flow = 'edit'; s.temp.edraft = { expiryType: d.expiry_type }; return askQtyStep(from, s); } if (field === 'stock')  { const rs = STK.cells(d).slice(0, 9).map(c => row(`wa:stk:${id}:${c.kind}:${c.ix}`, `${c.label}`.slice(0, 24), `${c.full}${c.off ? ' · ' + tr('stk_off') : ''}`)); if (!rs.length) return sendText(from, tr('sd_stock_none')); rs.push(row(`wa:ded:menu:${id}`, tr('wa_back'), '')); return sendList(from, { header: tr('sd_stock_btn'), body: tr('sd_stock_head', STK.sellerQty(d)), button: tr('wa_menu_btn'), sections: [{ rows: rs }] }); }
        if (field === 'limits') { s.temp.flow = 'edit'; s.temp.edraft = {}; return askMaxPerStep(from, s); }
        if (field === 'cat')   { const rows = Object.keys(CAT).filter(k => k !== 'all').slice(0, 9).map(k => row(`wa:edcat:${k}`, catLabel(k), '')); rows.push(row(`wa:sd1:${id}`, tr('wa_back'), '')); return sendList(from, { header: tr('wa_ed_cat'), body: tr('wa_ed_cat_cur', catLabel(d.category)), button: tr('wa_menu_btn'), sections: [{ rows }] }); }
        if (field === 'expiry') { s.temp.edraft = {}; return askExpiryEdit(from, s, d); }
        if (field === 'loc')    { return askLocEdit(from, s, d); }
        if (field === 'photos') { return waPhotoManager(from, s, d); }
    }
    // v12.18 — تعديل طريقة الانتهاء من واتساب مع عرض الطريقة الحالية أولاً.
    // v12.20: نعرض الطريقة *المختارة* وقيمتها (كمية/ساعات/أيام/تاريخ) لا الوقت
    // المتبقي — فالمتبقي يصير «—» بعد انتهاء العرض (ملاحظة ناصر).
    function waCurrentExpiry(d) {
        if (d.expiry_type === 'stock') return tr('wa_exp_cur_stock');
        if (d.expiry_type === 'date' && d.expiry_date) return tr('wa_exp_cur_date', fmtDay(d.expiry_date));
        const mins = Number(d.expires_in_minutes) || 0;
        if (d.expiry_type === 'hours' && mins)    return tr('wa_exp_cur_hours', Math.max(1, Math.round(mins / 60)));
        if (d.expiry_type === 'duration' && mins) return tr('wa_exp_cur_days', Math.max(1, Math.round(mins / 1440)));
        return remainingText(d) || tr('wa_exp_cur_unknown');
    }
    async function askExpiryEdit(from, s, d) {
        s.step = 'idle';
        const qty = d.is_unlimited ? tr('wa_unlimited') : String(d.quantity ?? '—');
        await sendButtons(from, { body: tr('wa_ed_expiry_cur', waCurrentExpiry(d), qty), buttons: [{ id: 'wa:adexp:stock', title: tr('wa_exp_stock') }, { id: 'wa:adexp:hours', title: tr('wa_exp_hours') }, { id: 'wa:adexp:duration', title: tr('wa_exp_days') }] });
        await sendButtons(from, { body: '—', buttons: [{ id: 'wa:adexp:date', title: tr('wa_exp_date') }, { id: `wa:ded:menu:${s.temp.editDealId}`, title: tr('wa_back') }] });
    }
    // v12.18 — تغيير موقع العرض من واتساب مع عرض الموقع الحالي المستخدم أولاً.
    async function askLocEdit(from, s, d) {
        const place = [d.city, d.region].filter(Boolean).join(' • ');
        const nm = d.custom_location_name || place || tr('wa_custom_location');
        // v13.66 — قاعدة الروابط الموحّدة (lib/geo.placeLink): الإحداثي يفوز على
        // أي «بحث بالاسم» محفوظ، فلا يفتح التاجر صفحة نتائج بدل موقعه.
        const link = G.placeLink(d) || '';
        return askLocationStep(from, s, tr('wa_ed_loc_cur', nm, place && place !== nm ? ` — ${place}` : '', link ? `\n🗺 ${link}` : ''));
    }
    async function editCat(from, s, cat) { const r = await rpc('bot_update_deal', aid(from, { p_deal_id: s.temp.editDealId, p_category: cat })); return afterDealEdit(from, s, r); }
    async function afterDealEdit(from, s, r) {
        const id = s.temp.editDealId;
        if (!r || !r.success) { await sendText(from, r && r.error === 'invalid_price' ? tr('wa_invalid_price') : tr('wa_edit_fail')); return editDealMenu(from, s, id); }
        s.temp.sdCache = {}; await sendText(from, tr('wa_ed_saved')); return editDealMenu(from, s, id);
    }

    // ════════════════════════════════════════════════════════════════════════
    //  التاجر — إضافة عرض (معالج كامل)
    // ════════════════════════════════════════════════════════════════════════
    function addVal(s) { return s.temp.add || (s.temp.add = { images: [] }); }
    async function startAdd(from, s) {
        if (!sellerGate(from, s)) return;
        s.temp = {}; s.temp.flow = 'add'; s.temp.add = { images: [] };
        await sendText(from, tr('wa_add_start'));
        s.step = 'ad_name';
        await sendText(from, tr('wa_add_name'));
    }
    async function askCategory(from, s) {
        s.step = 'idle';
        const rows = Object.keys(CAT).filter(k => k !== 'all').slice(0, 9).map(k => row(`wa:adcat:${k}`, catLabel(k), ''));
        rows.push(row('wa:adcancel', tr('wa_cancel'), ''));
        await sendList(from, { header: '2/12', body: tr('wa_add_category'), button: tr('wa_menu_btn'), sections: [{ rows }] });
    }
    async function askGender(from, s) {
        s.step = 'idle';
        await sendButtons(from, { header: '3/12', body: tr('wa_add_gender'), buttons: [{ id: 'wa:adgen:all', title: genderLabel('all') }, { id: 'wa:adgen:men', title: genderLabel('men') }, { id: 'wa:adgen:women', title: genderLabel('women') }] });
        await sendButtons(from, { body: '—', buttons: [{ id: 'wa:adgen:kids', title: genderLabel('kids') }, { id: 'wa:adcancel', title: tr('wa_cancel') }] });
    }
    async function askSize(from, s) {
        s.step = 'idle';
        await sendButtons(from, { header: '4/12', body: tr('wa_add_size'), buttons: [{ id: 'wa:adsz:S', title: 'S' }, { id: 'wa:adsz:M', title: 'M' }, { id: 'wa:adsz:L', title: 'L' }] });
        await sendButtons(from, { body: '—', buttons: [{ id: 'wa:adszo', title: tr('wa_add_size_other') }, { id: 'wa:adszn', title: tr('wa_add_size_none') }] });
    }
    async function askDesc(from, s) {
        s.step = 'ad_desc';
        await sendButtons(from, { header: '5/12', body: tr('wa_add_desc'), buttons: [{ id: 'wa:adskipdesc', title: tr('wa_add_desc_skip') }, { id: 'wa:adcancel', title: tr('wa_cancel') }] });
    }
    async function askPrice(from, s) { s.step = 'ad_orig'; await sendText(from, tr('wa_add_orig')); }
    async function askExpiry(from, s) {
        s.step = 'idle';
        await sendButtons(from, { header: '8/12', body: tr('wa_add_expiry'), buttons: [{ id: 'wa:adexp:stock', title: tr('wa_exp_stock') }, { id: 'wa:adexp:hours', title: tr('wa_exp_hours') }, { id: 'wa:adexp:duration', title: tr('wa_exp_days') }] });
        await sendButtons(from, { body: '—', buttons: [{ id: 'wa:adexp:date', title: tr('wa_exp_date') }, { id: 'wa:adcancel', title: tr('wa_cancel') }] });
    }
    function expTarget(s) { return s.temp.flow === 'edit' ? (s.temp.edraft || (s.temp.edraft = {})) : addVal(s); }
    async function pickExpiry(from, s, type) {
        const t0 = expTarget(s); t0.expiryType = type;
        if (type === 'stock') { t0.expiryHours = null; t0.expiryDays = null; t0.expiryEndMs = null; t0.expiryDateIso = null; return onExpiryChosen(from, s); }
        if (type === 'hours') { s.step = 'ad_hours'; return sendText(from, tr('wa_exp_hours_prompt')); }
        if (type === 'duration') { s.step = 'ad_days'; return sendText(from, tr('wa_exp_days_prompt')); }
        s.step = 'ad_date'; return sendText(from, tr('wa_exp_date_prompt', dmyWA(Date.now() + 14 * DAY_MS)));
    }
    async function onExpiryChosen(from, s) { if (s.temp.flow === 'edit') return saveEditExpiry(from, s); return askQtyStep(from, s); }
    async function askQtyStep(from, s) {
        s.step = 'idle';
        const t0 = expTarget(s); const stock = t0 && t0.expiryType === 'stock';
        const rows = [row('wa:adqty:5', '5', ''), row('wa:adqty:10', '10', ''), row('wa:adqty:20', '20', ''), row('wa:adqty:50', '50', ''), row('wa:adqty:custom', tr('wa_add_qty_custom'), '')];
        if (!stock) rows.unshift(row('wa:adqty:unlimited', tr('wa_add_qty_unlimited'), ''));
        // v12.18: في التعديل نعرض الكمية الحالية + زرّ رجوع لقائمة التعديل.
        const isEdit = s.temp.flow === 'edit';
        if (isEdit) rows.push(row(`wa:ded:menu:${s.temp.editDealId}`, tr('wa_back'), ''));
        rows.push(row('wa:adcancel', tr('wa_cancel'), ''));
        const d = isEdit ? (sdVal(s, s.temp.editDealId) || {}) : null;
        const body = isEdit ? tr('wa_ed_qty_cur', d.is_unlimited ? tr('wa_unlimited') : String(d.quantity ?? '—')) : tr('wa_add_qty');
        await sendList(from, { header: isEdit ? tr('wa_ed_qty') : '9/12', body, button: tr('wa_menu_btn'), sections: [{ rows }] });
    }
    async function pickQty(from, s, key) {
        const t0 = expTarget(s);
        if (key === 'custom') { s.step = 'ad_qty'; return sendText(from, tr('wa_add_qty_prompt')); }
        if (key === 'unlimited') { t0.unlimited = true; t0.qty = null; } else { t0.unlimited = false; t0.qty = +key; }
        return onQtyChosen(from, s);
    }
    // v12.18: كان يستدعي askLocation (طلب مشاركة GPS) بدل قائمة المواقع، فيضيع
    // اختيار الموقع في تدفّق الإضافة — الصحيح منتقي المواقع الكامل askLocationStep.
    async function onQtyChosen(from, s) { if (s.temp.flow === 'edit') return saveEditQty(from, s); return askMaxPerStep(from, s); }
    // ── v12.28/29 — حدود الحجز للمشتري (منع السوق السوداء): خطوتان بعد الكمية،
    //    مشتركتان مع تدفّق التعديل (wa:ded:limits) — التعديل يستبدل الحدود كاملة ──
    function limVal(s) { return s.temp.flow === 'edit' ? (s.temp.edraft || (s.temp.edraft = {})) : addVal(s); }
    async function askMaxPerStep(from, s) {
        s.step = 'idle';
        const isEdit = s.temp.flow === 'edit';
        const rows = [row('wa:admax:0', tr('sd901_no_limit'), ''),
            row('wa:admax:1', '1', ''), row('wa:admax:2', '2', ''), row('wa:admax:3', '3', ''),
            row('wa:admax:5', '5', ''), row('wa:admax:10', '10', ''),
            row('wa:admaxc', tr('wa_add_qty_custom'), '')];
        if (isEdit) rows.push(row(`wa:ded:menu:${s.temp.editDealId}`, tr('wa_back'), ''));
        rows.push(row('wa:adcancel', tr('wa_cancel'), ''));
        await sendList(from, { header: isEdit ? tr('sd_edit_limits') : '10/12', body: tr('wa_add_maxper'), button: tr('wa_menu_btn'), sections: [{ rows }] });
    }
    async function pickMaxPer(from, s, key) {
        limVal(s).maxPer = +key || 0;
        return askRebookStep(from, s);
    }
    async function askRebookStep(from, s) {
        s.step = 'idle';
        const isEdit = s.temp.flow === 'edit';
        const rows = [row('wa:adrb:open', tr('sd906_rb_open'), ''),
            row('wa:adrb:c1', tr('sd906_rb_once'), ''), row('wa:adrb:c2', tr('sd906_rb_twice'), ''), row('wa:adrb:c3', tr('sd906_rb_3'), ''),
            row('wa:adrb:m1440', tr('sd906_rb_24h'), ''), row('wa:adrb:m4320', tr('sd906_rb_3d'), ''), row('wa:adrb:m10080', tr('sd906_rb_1w'), ''), row('wa:adrb:m43200', tr('sd906_rb_1mo'), '')]; // v16.60 «شهر» 🪤 على حدّ واتساب (٨+رجوع+إلغاء=١٠) و`sendList` يقتطع بصمت ⇒ لا تاسعَ
        if (isEdit) rows.push(row(`wa:ded:limits:${s.temp.editDealId}`, tr('wa_back'), ''));
        rows.push(row('wa:adcancel', tr('wa_cancel'), ''));
        await sendList(from, { header: isEdit ? tr('sd_edit_limits') : '11/12', body: tr('wa_add_rebook'), button: tr('wa_menu_btn'), sections: [{ rows }] });
    }
    async function pickRebook(from, s, key) {
        const a = limVal(s); a.rebookMax = 0; a.rebookCooldown = 0;
        if (key[0] === 'c') a.rebookMax = +key.slice(1) || 0;
        else if (key[0] === 'm') a.rebookCooldown = +key.slice(1) || 0;
        // v12.29 — في التعديل: احفظ الحدود الثلاثة فوراً (0 = إزالة) وعُد لقائمة التعديل.
        if (s.temp.flow === 'edit') {
            const r = await rpc('bot_update_deal', aid(from, {
                p_deal_id: s.temp.editDealId,
                p_max_per_booking: a.maxPer ?? 0,
                p_max_bookings_per_buyer: a.rebookMax ?? 0,
                p_rebook_cooldown_minutes: a.rebookCooldown ?? 0,
            }));
            return afterDealEdit(from, s, r);
        }
        return askLocationStep(from, s);
    }
    async function saveEditExpiry(from, s) {
        const t0 = s.temp.edraft || {}; const id = s.temp.editDealId; const d = sdVal(s, id) || {};
        const anchor = (d.starts_at && Number(d.starts_at) > Date.now()) ? Number(d.starts_at) : Date.now();
        const ex = computeExpiry(t0.expiryType, t0, anchor);
        const r = await rpc('bot_update_deal', aid(from, { p_deal_id: id, p_expiry_type: t0.expiryType, p_expiry_date: ex.expiry_date, p_expires_in_minutes: ex.minutes }));
        return afterDealEdit(from, s, r);
    }
    async function saveEditQty(from, s) {
        const t0 = s.temp.edraft || {};
        const r = await rpc('bot_update_deal', aid(from, { p_deal_id: s.temp.editDealId, p_quantity: t0.unlimited ? 0 : (t0.qty || 0), p_is_unlimited: !!t0.unlimited }));
        return afterDealEdit(from, s, r);
    }
    function computeExpiry(type, a, anchorMs) {
        if (type === 'hours') return { minutes: Math.max(1, (a.expiryHours || 0) * 60), expiry_date: null };
        if (type === 'duration') return { minutes: Math.max(1, (a.expiryDays || 0) * 1440), expiry_date: null };
        if (type === 'date') return { minutes: Math.max(1, Math.floor(((a.expiryEndMs || 0) - anchorMs) / 60000)), expiry_date: a.expiryDateIso || null };
        return { minutes: YEAR_MIN, expiry_date: null };
    }

    // ── موقع العرض (مشترك add/edit/branch) ──
    function locReq(s) { return s; }
    async function askLocationStep(from, s, intro) {
        s.step = 'idle';
        const r = await rpc('bot_list_branches', aid(from));
        const chips = (r && r.branches) || []; s.temp.locChips = chips;
        const full = r && r.used >= r.max;
        const gateNew = full && s.temp.flow !== 'branch';
        const pickable = chips.map((b, i) => ({ b, i })).filter(x => !gateNew || x.b.locked);
        const rows = [];
        pickable.slice(0, 6).forEach(({ b, i }) => rows.push(row(`wa:lsaved:${i}`, `📍 ${b.name || tr('cm_location')}${b.locked ? ' 🔒' : ''}`, b.address || [b.city, b.region].filter(Boolean).join(' • '))));
        if (!gateNew) {
            rows.push(row('wa:lregion', tr('wa_loc_region'), ''));
            rows.push(row('wa:llink', tr('wa_loc_link'), ''));
            rows.push(row('wa:lshare', tr('wa_loc_share'), ''));
        } else {
            rows.push(row('wa:s:sub', tr('wa_loc_upgrade'), ''));
        }
        const back = s.temp.flow === 'branch' ? 'wa:s:branches' : s.temp.flow === 'edit' ? `wa:sd1:${s.temp.editDealId}` : 'wa:adcancel';
        rows.push(row(back, tr('wa_back'), ''));
        const head = intro || (gateNew ? tr('wa_loc_full') : tr('wa_add_loc'));
        const header = s.temp.flow === 'branch' ? tr('menu_my_locations') : s.temp.flow === 'edit' ? tr('wa_ed_loc') : '🔟';
        await sendList(from, { header, body: head, button: tr('wa_menu_btn'), sections: [{ rows }] });
    }
    async function pickSavedLoc(from, s, i) {
        const b = (s.temp.locChips || [])[i];
        if (!b) return askLocationStep(from, s);
        return onLocationChosen(from, s, { location_id: b.location_id || null, custom_location_name: b.name || null, map_lat: b.map_lat ?? null, map_lng: b.map_lng ?? null, region: b.region || null, city: b.city || null, google: b.google_maps_link || null, name: b.name }, false);
    }
    async function pickRegion(from, s) {
        const regions = await rpc('bot_geo_regions', {}) || []; s.temp.lRegions = regions;
        const rows = regions.slice(0, 9).map(r => row(`wa:lrg:${r.id}`, geoLabel(r), '')); rows.push(row('wa:lmenu', tr('wa_back'), ''));
        await sendList(from, { header: tr('wa_loc_region'), body: tr('wa_pick_region'), button: tr('wa_menu_btn'), sections: [{ rows }] });
    }
    async function pickCity(from, s, regionId) {
        s.temp.lRegion = regionId;
        const cities = await rpc('bot_geo_cities', { p_region: regionId }) || []; s.temp.lCities = cities;
        if (!cities.length) return sendButtons(from, { body: tr('wa_no_locations_here'), buttons: [{ id: 'wa:lregion', title: tr('wa_back') }] });
        const rows = cities.slice(0, 9).map(c => row(`wa:lct:${c.id}`, geoLabel(c), '')); rows.push(row('wa:lregion', tr('wa_back'), ''));
        await sendList(from, { header: tr('wa_pick_city'), body: tr('wa_pick_city'), button: tr('wa_menu_btn'), sections: [{ rows }] });
    }
    async function pickType(from, s, cityId) {
        s.temp.lCity = cityId; s.temp.lCityObj = (s.temp.lCities || []).find(x => x.id === cityId) || null;
        await sendButtons(from, { body: tr('wa_pick_loctype'), buttons: [{ id: 'wa:ltp:mall', title: tr('wa_loc_mall') }, { id: 'wa:ltp:market', title: tr('wa_loc_market') }, { id: `wa:lrg:${s.temp.lRegion}`, title: tr('wa_back') }] });
    }
    async function pickLocList(from, s, type) {
        const locs = await rpc('bot_geo_locations', { p_city: s.temp.lCity, p_type: type }) || [];
        if (!locs.length) return sendButtons(from, { body: tr('wa_no_locations_here'), buttons: [{ id: 'wa:llink', title: tr('wa_loc_link') }, { id: 'wa:lshare', title: tr('wa_loc_share') }, { id: `wa:lct:${s.temp.lCity}`, title: tr('wa_back') }] });
        s.temp.lLocs = locs;
        const rows = locs.slice(0, 9).map((l, i) => row(`wa:llc:${i}`, `📍 ${l.name}`, '')); rows.push(row(`wa:lct:${s.temp.lCity}`, tr('wa_back'), ''));
        await sendList(from, { header: type === 'mall' ? tr('wa_loc_mall') : tr('wa_loc_market'), body: tr('wa_pick_mall'), button: tr('wa_menu_btn'), sections: [{ rows }] });
    }
    async function pickMapLoc(from, s, i) {
        const l = (s.temp.lLocs || [])[i]; if (!l) return askLocationStep(from, s);
        const c = s.temp.lCityObj;
        return onLocationChosen(from, s, { location_id: l.id, custom_location_name: l.name, map_lat: l.lat, map_lng: l.lng, region: s.temp.lRegion || (c && c.regionId) || null, city: s.temp.lCity || null, google: null, name: l.name }, true);
    }
    async function askLink(from, s) { s.step = 'loc_link'; await sendText(from, tr('wa_loc_link_prompt')); }
    async function onLocationChosen(from, s, loc, isNew) {
        if (s.temp.flow === 'branch') {
            const name = s.temp.branchMove ? null : (s.temp.branchName || loc.name || loc.custom_location_name || tr('cm_location'));
            const r = await rpc('bot_save_branch', aid(from, { p_branch_id: s.temp.branchId || null, p_name: name, p_region: loc.region || null, p_city: loc.city || null, p_location_id: loc.location_id || null, p_map_lat: loc.map_lat ?? null, p_map_lng: loc.map_lng ?? null, p_google_maps_link: loc.google || null }));
            await sendText(from, (r && r.success) ? tr('wa_branch_saved') : tr('wa_edit_fail'));
            return showBranches(from, s);
        }
        if (s.temp.flow === 'edit') {
            const id = s.temp.editDealId;
            const r = await rpc('bot_set_deal_location', aid(from, { p_deal_id: id, p_location_id: loc.location_id || null, p_custom_location_name: loc.custom_location_name || loc.name || null, p_map_lat: loc.map_lat ?? null, p_map_lng: loc.map_lng ?? null, p_region: loc.region || null, p_city: loc.city || null, p_google_maps_link: loc.google || null }));
            await sendText(from, (r && r.success) ? tr('wa_loc_set') : tr('wa_edit_fail'));
            return editDealMenu(from, s, id);
        }
        addVal(s).loc = loc;
        await sendText(from, tr('wa_loc_set'));
        return askPhotos(from, s);
    }

    // ── الصور ──
    async function askPhotos(from, s) {
        s.temp.photos = s.temp.photos || [];
        s.step = s.temp.flow === 'edit' ? 'ed_photo' : 'ad_photo';
        await sendButtons(from, { body: s.temp.flow === 'edit' ? tr('wa_ed_photos_replace') : tr('wa_add_photos'), buttons: [{ id: 'wa:adcancel', title: tr('wa_cancel') }] });
    }
    // ── مدير صور التعديل (v12.18): يعرض الصور الحالية مرقّمة، حذف صورة محددة،
    //    إضافة للصور الحالية، أو استبدال الكل — ثم حفظ. ──
    async function waPhotoManager(from, s, d) {
        s.temp.phEdit = (Array.isArray(d && d.images) ? d.images.filter(Boolean) : []).slice(0, MAX_IMAGES);
        s.temp.phDirty = false;
        return waRenderPhotos(from, s, true);
    }
    async function waRenderPhotos(from, s, sendPics) {
        const id = s.temp.editDealId; const imgs = s.temp.phEdit || [];
        s.step = 'idle';
        if (sendPics) for (let i = 0; i < imgs.length; i++) { try { await sendImage(from, imgs[i], tr('wa_phm_caption', i + 1, imgs.length)); } catch { /* ignore */ } }
        const rows = imgs.map((_, i) => row(`wa:phm:del:${i}`, tr('wa_phm_del_row', i + 1), ''));
        if (imgs.length < MAX_IMAGES) rows.push(row('wa:phm:add', tr('wa_phm_add_row'), ''));
        rows.push(row('wa:phm:replace', tr('wa_phm_replace_row'), ''));
        if (s.temp.phDirty) rows.push(row('wa:phm:save', tr('wa_phm_save_row'), ''));
        rows.push(row(`wa:ded:menu:${id}`, tr('wa_back'), ''));
        await sendList(from, { header: tr('wa_phm_header'), body: tr('wa_phm_body', imgs.length, MAX_IMAGES) + (s.temp.phDirty ? tr('wa_phm_unsaved') : ''), button: tr('wa_menu_btn'), sections: [{ rows }] });
    }
    async function waPhmDelete(from, s, i) {
        const imgs = s.temp.phEdit || [];
        if (i < 0 || i >= imgs.length) return waRenderPhotos(from, s, false);
        if (imgs.length <= 1) { await sendText(from, tr('wa_phm_need_one')); return waRenderPhotos(from, s, false); }
        imgs.splice(i, 1); s.temp.phDirty = true;
        return waRenderPhotos(from, s, true);   // نعيد إرسال الصور كي يطابق الترقيم ما تبقّى
    }
    async function waPhmAdd(from, s) {
        const imgs = s.temp.phEdit || (s.temp.phEdit = []);
        if (imgs.length >= MAX_IMAGES) { await sendText(from, tr('wa_photo_max', MAX_IMAGES)); return waRenderPhotos(from, s, false); }
        s.step = 'ed_phadd';
        await sendButtons(from, { body: tr('wa_phm_add_prompt', MAX_IMAGES - imgs.length), buttons: [{ id: 'wa:phm:menu', title: tr('wa_phm_done_btn') }] });
    }
    async function waPhmSave(from, s) {
        const imgs = s.temp.phEdit || [];
        if (!imgs.length) { await sendText(from, tr('wa_photo_need_one')); return waRenderPhotos(from, s, false); }
        const r = await rpc('bot_update_deal', aid(from, { p_deal_id: s.temp.editDealId, p_images: imgs }));
        s.temp.phEdit = null; s.temp.phDirty = false;
        return afterDealEdit(from, s, r);
    }
    async function onPhoto(from, s, imageMsg) {
        // v14.29 — صورة أثناء انتظار رسالة المحادثة ⇒ مرفق في الطلب.
        // **قبل** مسارات صور العروض: التاجر قد يكون داخل محادثة طلب، ولو سبقه
        // مسار «إضافة صورة للعرض» لابتلع الصورة ووضعها في المكان الخطأ.
        if (s.step === 'await_chat_msg' && s.temp.chatBarcode) {
            const bc = s.temp.chatBarcode; s.step = 'idle';
            const mid = imageMsg && imageMsg.id;
            if (!mid) { await sendText(from, tr('wa_photo_fail')); await showChat(from, s, bc); return true; }
            const chat = await rpc('bot_booking_chat', aid(from, { p_barcode: bc }));
            if (!chat || !chat.success) { await sendText(from, tr('wa_chat_fail')); await showChat(from, s, bc); return true; }
            await sendText(from, tr('wa_photo_uploading'));
            let mj = {};
            try {
                const m = await fetchWithTimeout(`https://graph.facebook.com/v22.0/${mid}`, { headers: { Authorization: `Bearer ${TOKEN}` } });
                mj = await m.json().catch(() => ({}));
            } catch (e) { console.warn('wa media:', e.message); }
            const up = mj && mj.url
                ? await chatAttach('upload', { uid: chat.uid, barcode: chat.barcode, file_url: mj.url, fetch_auth: `Bearer ${TOKEN}` })
                : null;
            if (!up || !up.path) { await sendText(from, tr('wa_photo_fail')); await showChat(from, s, bc); return true; }
            const caption = String((imageMsg && imageMsg.caption) || '').slice(0, 500);
            const r = await rpc('bot_send_booking_message', aid(from, { p_barcode: bc, p_body: caption, p_attachment_path: up.path }));
            if (!r || !r.success) await sendText(from, tr('wa_chat_fail'));
            await showChat(from, s, bc);
            return true;
        }

        // إضافة صور للصور الحالية من مدير الصور (v12.18) — تُلحق بدل أن تستبدل.
        if (s.step === 'ed_phadd') {
            const imgs = s.temp.phEdit || (s.temp.phEdit = []);
            if (imgs.length >= MAX_IMAGES) { await sendButtons(from, { body: tr('wa_photo_max', MAX_IMAGES), buttons: [{ id: 'wa:phm:menu', title: tr('wa_phm_done_btn') }] }); return true; }
            const mid = imageMsg && imageMsg.id;
            if (!mid) { await sendText(from, tr('wa_photo_fail')); return true; }
            await sendText(from, tr('wa_photo_uploading'));
            const u = await uploadWaPhoto(mid);
            if (u) { imgs.push(u); s.temp.phDirty = true; await sendButtons(from, { body: tr('wa_photo_added', imgs.length, MAX_IMAGES), buttons: [{ id: 'wa:phm:menu', title: tr('wa_phm_done_btn') }] }); }
            else await sendText(from, tr('wa_photo_fail'));
            return true;
        }
        if (s.step !== 'ad_photo' && s.step !== 'ed_photo') return false;
        s.temp.photos = s.temp.photos || [];
        if (s.temp.photos.length >= MAX_IMAGES) { await sendButtons(from, { body: tr('wa_photo_max', MAX_IMAGES), buttons: [{ id: 'wa:adphdone', title: tr('wa_photos_done', s.temp.photos.length) }] }); return true; }
        const mediaId = imageMsg && imageMsg.id;
        if (!mediaId) { await sendText(from, tr('wa_photo_fail')); return true; }
        await sendText(from, tr('wa_photo_uploading'));
        const url = await uploadWaPhoto(mediaId);
        if (url) { s.temp.photos.push(url); await sendButtons(from, { body: tr('wa_photo_added', s.temp.photos.length, MAX_IMAGES), buttons: [{ id: 'wa:adphdone', title: tr('wa_photos_done', s.temp.photos.length) }] }); }
        else await sendButtons(from, { body: tr('wa_photo_fail'), buttons: [{ id: 'wa:adphdone', title: tr('wa_photos_done', s.temp.photos.length) }, { id: 'wa:adcancel', title: tr('wa_cancel') }] });
        return true;
    }
    async function onPhotosDone(from, s) {
        const imgs = s.temp.photos || [];
        if (!imgs.length) { await sendText(from, tr('wa_photo_need_one')); return askPhotos(from, s); }
        if (s.temp.flow === 'edit') {
            const id = s.temp.editDealId;
            const r = await rpc('bot_update_deal', aid(from, { p_deal_id: id, p_images: imgs }));
            return afterDealEdit(from, s, r);
        }
        addVal(s).images = imgs;
        return goReview(from, s);
    }
    function expirySummary(s, a) {
        if (a.expiryType === 'stock') return tr('wa_exp_sum_stock');
        if (a.expiryType === 'hours') return tr('wa_exp_sum_hours', a.expiryHours);
        if (a.expiryType === 'duration') return tr('wa_exp_sum_days', a.expiryDays);
        if (a.expiryType === 'date') return tr('wa_exp_sum_date', fmtDay(a.expiryEndMs));
        return '—';
    }
    async function goReview(from, s) {
        const a = s.temp.add; if (!a) return;
        s.step = 'idle';
        const pct = Math.round(((a.orig - a.disc) / a.orig) * 100);
        const qty = a.unlimited ? tr('wa_unlimited') : String(a.qty);
        const loc = a.loc ? (a.loc.name || a.loc.custom_location_name || a.loc.city || tr('wa_custom_location')) : tr('wa_none');
        const size = a.size ? tr('wa_review_size', a.size) : '';
        const desc = a.desc ? tr('wa_review_desc', a.desc) : '';
        // v12.28 — سطر حدود الحجز في المراجعة (يظهر فقط عند تفعيل أي حد)
        const limitBits = [];
        if (a.maxPer) limitBits.push(tr('sd908_review_per', a.maxPer));
        if (a.rebookMax) limitBits.push(tr('sd908_review_count', a.rebookMax));
        if (a.rebookCooldown) limitBits.push(a.rebookCooldown === 1440 ? tr('sd906_rb_24h') : a.rebookCooldown === 4320 ? tr('sd906_rb_3d') : a.rebookCooldown === 10080 ? tr('sd906_rb_1w') : a.rebookCooldown === 43200 ? tr('sd906_rb_1mo') : tr('sd908_review_wait_min', a.rebookCooldown));
        const limits = limitBits.length ? `\n🛡 ${limitBits.join(' • ')}` : '';
        await sendButtons(from, { body: tr('wa_review_title', DIV, a.name, catLabel(a.category), genderLabel(a.gender), size, priceBlock(a.orig, a.disc, pct), expirySummary(s, a), qty, loc, a.images.length, desc) + limits, buttons: [
            { id: 'wa:adpub', title: tr('wa_publish') }, { id: 'wa:adcancel', title: tr('wa_cancel') },
        ] });
    }
    async function doPublish(from, s) {
        const a = s.temp.add;
        if (!a || !a.name) { await sendText(from, tr('wa_session_ended')); return sellerDealsMenu(from, s); }
        if (!a.images || !a.images.length) { return askPhotos(from, s); }
        const anchor = a.startsAt || Date.now();
        if (a.expiryType === 'date' && a.expiryEndMs && a.expiryEndMs <= anchor) { await sendText(from, tr('wa_exp_bad_date')); return askExpiry(from, s); } if (await pubBlocked(from)) return;   // v14.94 — البوّابة قبل الإرسال؛ والمسوّدة تبقى في الجلسة فيوثّق ثم ينشر بضغطة
        const ex = computeExpiry(a.expiryType, a, anchor);
        const r = await rpc('bot_add_deal', aid(from, {
            p_item_name: a.name, p_original_price: a.orig, p_discounted_price: a.disc,
            p_quantity: a.unlimited ? 0 : (a.qty || 0), p_description: a.desc || '', p_category: a.category || 'other',
            p_images: a.images || [], p_location_id: a.loc && a.loc.location_id || null, p_custom_location_name: a.loc && (a.loc.custom_location_name || a.loc.name) || null,
            p_map_lat: a.loc && a.loc.map_lat != null ? a.loc.map_lat : null, p_map_lng: a.loc && a.loc.map_lng != null ? a.loc.map_lng : null,
            p_region: a.loc && a.loc.region || null, p_city: a.loc && a.loc.city || null, p_google_maps_link: a.loc && a.loc.google || null,
            p_size: a.size || null, p_gender: a.gender || 'all', p_expiry_type: a.expiryType, p_expiry_date: ex.expiry_date,
            p_expires_in_minutes: ex.minutes, p_starts_at: a.startsAt || null, p_is_unlimited: !!a.unlimited,
            // v12.28 — حدود الحجز (null = بلا حد)
            p_max_per_booking: a.maxPer || null,
            p_max_bookings_per_buyer: a.rebookMax || null,
            p_rebook_cooldown_minutes: a.rebookCooldown || null,
        }));
        s.step = 'idle'; const ok = r && r.success; s.temp = {};
        if (!ok) {
            const overCap = (r && r.error === 'location_limit') || (r && r.error === 'blocked' && /LOCATION_LIMIT/i.test(String(r.detail || '')));
            const m = r && r.error === 'invalid_price' ? tr('wa_publish_invalid_price')
                : r && r.error === 'no_subscription' ? tr('wa_publish_no_sub')
                : overCap ? tr('wa_publish_overcap') : tr('wa_publish_fail');
            return sendButtons(from, { body: m, buttons: [{ id: 'wa:s:sub', title: tr('menu_subscription') }, { id: 'wa:s:branches', title: tr('menu_my_locations') }, menuBtn()] });
        }
        await sendButtons(from, { body: tr('wa_publish_ok', r.discount), buttons: [{ id: 'wa:s:deals', title: tr('menu_seller_deals') }, { id: 'wa:s:add', title: tr('wa_add_another') }, menuBtn()] });
        // v12.51 — «حملة الموسم»: داخل نافذة التجار، دعوة ضم العرض الجديد للموسم
        try {
            const camp = SEASON ? await SEASON.campaign().catch(() => null) : null;
            if (camp && SEASON.sellerOpen(camp) && r.deal_id) {
                const nm = SEASON.NAMES[camp.season_id] || {};
                const seasonName = (I18N.lang() === 'en' ? nm.en : nm.ar) || '';
                await sendButtons(from, { body: tr('season_prompt', seasonName), buttons: [{ id: `wa:sseason:${r.deal_id}`, title: trunc(tr('season_add_btn'), 20) }, menuBtn()] });
            }
        } catch (e) { /* دعوة اختيارية — لا تكسر النشر */ }
        // اقترح ساعات العمل أول مرة فقط
        try { const hr = await rpc('bot_get_store_hours', aid(from)); const wh = hr && hr.working_hours; if (!(wh && wh.enabled && wh.days)) await sendButtons(from, { body: tr('wa_add_hours_prompt'), buttons: [{ id: 'wa:s:hours', title: tr('menu_working_hours') }, menuBtn()] }); } catch (e) { /* ignore */ }
    }

    // ════════════════════════════════════════════════════════════════════════
    //  التاجر — مواقعي (الفروع)
    // ════════════════════════════════════════════════════════════════════════
    async function showBranches(from, s) {
        if (!sellerGate(from, s)) return;
        s.temp.flow = 'branch';
        const r = await rpc('bot_list_branches', aid(from));
        if (!r || !r.success) return sendButtons(from, { body: tr('wa_err'), buttons: [menuBtn()] });
        const branches = r.branches || []; s.temp.locChips = branches;
        let body = tr('wa_branches_title', r.max, r.used);
        if (!branches.length) body += tr('wa_branches_none');
        const rows = [row('wa:bradd', tr('wa_branch_add'), '')];
        branches.slice(0, 7).forEach((b, i) => {
            // v14.75d — العنوان أولاً إن وُجد: هو ما يفرّق فرعين في نفس المدينة
            // (الاسم مُولَّد من اسم المدينة/المول، ولذلك خرج فرعان باسم «الدمام»).
            const where = b.address || [b.city, b.region].filter(Boolean).join(' • ') || tr('wa_custom_location');
            const tag = b.locked ? ' 🔒' : '';
            if (b.kind === 'deal') rows.push(row(`wa:brsave:${i}`, `📍 ${b.name || tr('cm_location')}${tag}`, where));
            else rows.push(row(`wa:brdel:${b.id}`, `🗑 ${b.name || tr('cm_location')}${tag}`, where));
        });
        rows.push(menuRow());
        await sendList(from, { header: tr('menu_my_locations'), body, button: tr('wa_menu_btn'), sections: [{ rows }] });
    }
    async function branchAdd(from, s) { s.temp = {}; s.temp.flow = 'branch'; s.temp.branchId = null; s.step = 'br_name'; await sendText(from, tr('wa_branch_name_prompt')); }
    async function branchDelAsk(from, s, id) { await sendButtons(from, { body: tr('wa_branch_del_confirm'), buttons: [{ id: `wa:brdelok:${id}`, title: tr('wa_s_deal_del_yes') }, { id: 'wa:s:branches', title: tr('wa_back') }] }); }
    async function branchDel(from, s, id) {
        const r = await rpc('bot_remove_branch', aid(from, { p_branch_id: id }));
        await sendText(from, (r && r.success) ? tr('wa_branch_deleted') : (r && r.error === 'locked') ? tr('wa_branch_locked') : tr('wa_edit_fail'));
        return showBranches(from, s);
    }
    async function branchSaveDeal(from, s, i) {
        const chip = (s.temp.locChips || [])[i];
        if (!chip) return showBranches(from, s);
        const r = await rpc('bot_save_branch', aid(from, { p_name: chip.name || tr('cm_location'), p_region: chip.region || null, p_city: chip.city || null, p_location_id: chip.location_id || null, p_map_lat: chip.map_lat ?? null, p_map_lng: chip.map_lng ?? null, p_google_maps_link: chip.google_maps_link || null }));
        await sendText(from, (r && r.success) ? tr('wa_branch_saved') : (r && r.error === 'location_limit') ? tr('wa_publish_overcap') : tr('wa_edit_fail'));
        return showBranches(from, s);
    }

    // ════════════════════════════════════════════════════════════════════════
    //  التاجر — ساعات العمل / الاشتراك / نبذة المتجر
    // ════════════════════════════════════════════════════════════════════════
    async function showHours(from, s) {
        if (!sellerGate(from, s)) return;
        const r = await rpc('bot_get_store_hours', aid(from));
        const wh = r && r.working_hours;
        const hasDays = !!(wh && wh.days && Object.keys(wh.days).length);
        const enabled = !!(wh && wh.enabled);
        const summary = (enabled && hasDays) ? HRS.weekLines(wh).join('\n') : (!enabled && hasDays) ? tr('wa_hours_off_24_7') : tr('wa_hours_none');
        const btns = [{ id: 'wa:hall', title: tr('wa_hours_set_all') }];
        if (enabled) btns.push({ id: 'wa:hoff', title: tr('wa_hours_off') });
        else if (hasDays) btns.push({ id: 'wa:hrestore', title: tr('wa_hours_restore') });
        btns.push(menuBtn());
        await sendButtons(from, { body: tr('wa_hours_title', summary), buttons: btns.slice(0, 3) });
    }
    async function confirmDisableHours(from, s) {
        await sendButtons(from, { body: tr('wa_hours_disable_confirm'), buttons: [{ id: 'wa:hoffyes', title: tr('wa_hours_disable_yes') }, { id: 'wa:s:hours', title: tr('wa_back') }] });
    }
    async function restoreHours(from, s) {
        const r0 = await rpc('bot_get_store_hours', aid(from));
        const wh = (r0 && r0.working_hours) || {};
        if (!(wh.days && Object.keys(wh.days).length)) return showHours(from, s);
        await rpc('bot_set_store_hours', aid(from, { p_hours: { enabled: true, days: wh.days } }));
        await sendText(from, tr('wa_hours_restored'));
        return showHours(from, s);
    }
    async function promptHoursAll(from, s) { s.step = 'await_hours_all'; await sendText(from, tr('wa_hours_all_prompt')); }
    const _toMin = hhmm => { const [h, m] = String(hhmm).split(':'); return (parseInt(h, 10) || 0) * 60 + (parseInt(m, 10) || 0); };
    function parseHours(text) {
        // يقبل "09:00-23:00" أو فترتين "09:00-12:00,16:00-23:00" — مع تحقّق:
        // البداية قبل النهاية داخل الفترة، والفترة الثانية تبدأ بعد نهاية الأولى. v11.95
        const shifts = []; let prevEnd = -1;
        const parts = String(normalizeDigits(text)).split(/[,،]/).map(p => p.trim()).filter(Boolean);
        if (!parts.length || parts.length > 2) return { error: 'format' };
        for (const part of parts) {
            const m = part.match(/^(\d{1,2}):(\d{2})\s*[-–]\s*(\d{1,2}):(\d{2})$/);
            if (!m) return { error: 'format' };
            const h1 = +m[1], m1 = +m[2], h2 = +m[3], m2 = +m[4];
            if (h1 > 23 || h2 > 23 || m1 > 59 || m2 > 59) return { error: 'format' };
            const a = h1 * 60 + m1, b = h2 * 60 + m2;
            if (a >= b) return { error: 'shift_range' };          // البداية قبل النهاية
            if (a < prevEnd) return { error: 'sequence' };        // الثانية بعد نهاية الأولى (بلا تداخل)
            prevEnd = b;
            shifts.push([`${String(h1).padStart(2, '0')}:${m[2]}`, `${String(h2).padStart(2, '0')}:${m[4]}`]);
        }
        return { shifts };
    }
    async function saveHoursAll(from, s, text) {
        const pr = parseHours(text);
        if (pr.error) { await sendText(from, tr(pr.error === 'sequence' ? 'wa_hours_not_seq' : pr.error === 'shift_range' ? 'wa_hours_shift_range' : 'wa_hours_bad')); return; }
        const shifts = pr.shifts;
        s.step = 'idle';
        const days = {}; for (let d = 0; d < 7; d++) days[String(d)] = shifts;
        const r = await rpc('bot_set_store_hours', aid(from, { p_hours: { enabled: true, days } }));
        await sendText(from, (r && r.success) ? tr('wa_hours_saved') : tr('wa_edit_fail'));
        return showHours(from, s);
    }
    async function disableHours(from, s) {
        // نُطفئ التفعيل مع *حفظ* الأيام لتُستعاد لاحقاً (لا نمسحها). v11.95
        const r0 = await rpc('bot_get_store_hours', aid(from));
        const wh = (r0 && r0.working_hours) || {};
        const days = (wh.days && Object.keys(wh.days).length) ? wh.days : {};
        await rpc('bot_set_store_hours', aid(from, { p_hours: { enabled: false, days } }));
        await sendText(from, tr('wa_hours_disabled'));
        return showHours(from, s);
    }
    async function showSubscription(from, s) {
        if (!sellerGate(from, s)) return;
        // v12.50 — الوضع المجاني للجميع: لا اشتراك ولا باقات حتى يقرر المالك التسعير.
        if ((await rpc('bot_payments_enabled', {})) === false) {
            return sendButtons(from, { body: tr('wa_sub_free_mode'), buttons: [menuBtn()] });
        }
        const sub = await rpc('bot_get_subscription', aid(from));
        if (!sub || !sub.success) return sendButtons(from, { body: tr('wa_err'), buttons: [menuBtn()] });
        const exp = sub.expires_at ? tr('wa_sub_expires', fmtDay(sub.expires_at)) : '';
        await sendButtons(from, { body: tr('wa_sub_title', sub.plan || 'free', sub.max_branches || 1, sub.active ? tr('wa_sub_active') : tr('wa_sub_inactive'), exp), buttons: [{ id: 'wa:subpk', title: tr('wa_sub_packages') }, menuBtn()] });
    }
    async function showPackages(from, s) {
        // v12.50 — الوضع المجاني يخفي الباقات (القاعدة تعيد [] أيضاً كحزام أمان).
        if ((await rpc('bot_payments_enabled', {})) === false) {
            return sendButtons(from, { body: tr('wa_sub_free_mode'), buttons: [menuBtn()] });
        }
        const list0 = await rpc('bot_list_packages', {}) || [];
        if (!list0.length) return sendButtons(from, { body: tr('wa_sub_no_packages'), buttons: [{ id: 'wa:s:sub', title: tr('menu_subscription') }, menuBtn()] });
        s.temp.pkgs = list0;
        const en = I18N.lang() === 'en';
        const rows = list0.slice(0, 9).map(p => {
            const price = Math.round((p.price || 0) * (1 - (p.discount || 0) / 100) * 100) / 100;   // خانتان عشريتان. v12.15
            return row(`wa:subgo:${p.id}`, (en ? (p.en || p.ar) : p.ar) || `#${p.id}`, tr('wa_sub_pkg_row', p.max, price, cur()));
        });
        rows.push(row('wa:s:sub', tr('wa_back'), ''), menuRow());
        await sendList(from, { header: tr('wa_sub_packages'), body: tr('wa_sub_pick'), button: tr('wa_menu_btn'), sections: [{ rows }] });
    }
    async function subscribe(from, s, pkgId) {
        const r = await rpc('bot_subscribe_plan', aid(from, { p_package_id: +pkgId }));
        // v13.36 — الضريبة تُضاف فوق سعر الباقة عند تفعيلها (قرار ناصر):
        // الـRPC يعيد vat/total، ونعرض الإجمالي المدفوع بشفافية.
        if (r && r.success) {
            const body = Number(r.vat) > 0
                ? tr('wa_sub_ok_vat', r.max_branches, Number(r.total).toFixed(2), Number(r.vat).toFixed(2))
                : tr('wa_sub_ok', r.max_branches);
            return sendButtons(from, { body, buttons: [{ id: 'wa:s:sub', title: tr('menu_subscription') }, menuBtn()] });
        }
        // v12.50 — رفض القاعدة في الوضع المجاني.
        if (r && r.error === 'free_mode') return sendButtons(from, { body: tr('wa_sub_free_mode'), buttons: [menuBtn()] });
        if (r && r.error === 'payment_not_confirmed') return sendButtons(from, { body: tr('wa_sub_unpaid'), buttons: [menuBtn()] }); // v15.40
        await sendButtons(from, { body: tr('wa_sub_fail'), buttons: [{ id: 'wa:s:sub', title: tr('menu_subscription') }] });
    }
    async function showStoreProfile(from, s) {
        if (!sellerGate(from, s)) return;
        const st = await rpc('bot_get_store', aid(from, { p_store_id: s.userId }));
        const bio = (st && st.bio) ? String(st.bio).slice(0, 300) : tr('wa_none');
        await sendButtons(from, { body: tr('wa_profile_title', (st && st.name) || s.shop || s.name || '', (st && st.rating_avg) || 0, (st && st.rating_count) || 0, bio), buttons: [{ id: 'wa:bio', title: tr('wa_profile_edit_bio') }, { id: `wa:store:${s.userId}`, title: tr('wa_store_btn') }, menuBtn()] });
        // اللغة + تسجيل الخروج للتاجر يعيشان هنا (القائمة الرئيسية بلغت سقف الـ١٠ صفوف). v12.14
        // v14.70 — «التوصيل» يعيش هنا: القائمة الرئيسية بلغت سقف الـ١٠ صفوف،
        // فصفٌّ جديد هناك يُقتطع بصمت للأدمن المالك. وهذا الصفّ كان زرّين من ثلاثة.
        await sendButtons(from, { body: '—', buttons: [{ id: 'wa:s:dlv', title: trunc(plain(tr('wa_dlv_btn')), LIM.btnTitle) }, { id: 'wa:lang', title: tr('wa_row_lang') }, { id: 'wa:logout', title: tr('menu_logout') }] });
    }
    async function promptBio(from, s) { s.step = 'await_bio'; await sendText(from, tr('wa_bio_prompt')); }
    async function saveBio(from, s, text) {
        s.step = 'idle';
        const r = await rpc('bot_update_store_bio', aid(from, { p_bio: text.slice(0, 500) }));
        await sendText(from, (r && r.success) ? tr('wa_bio_saved') : tr('wa_edit_fail'));
        return showStoreProfile(from, s);
    }

    // ════════════════════════════════════════════════════════════════════════
    //  إعدادات التوصيل — v14.70 (نفس شاشة تيليجرام ونفس الدالّتين في القاعدة)
    // ════════════════════════════════════════════════════════════════════════
    // 🪤 القائمة الرئيسية بلغت سقف واتساب الصارم (١٠ صفوف: ٨ للمتجر +١ للحساب،
    //    و+١ للأدمن المالك) — فصفٌّ جديد هناك كان **يُقتطع بصمت** للأدمن. لذلك
    //    المدخل من «حساب المتجر» ومن كلمة «توصيل» نصّاً، لا من صفٍّ جديد.
    // 🪤 ونصوص البطاقة هي نصوص تيليجرام نفسها — تُنزع منها هروب MarkdownV2 فقط،
    //    فلا تنشأ نسخةٌ ثانية من الصياغة تفترق عن الأولى بعد أول تعديل.
    const plain = t => String(t == null ? '' : t).replace(/\\(.)/g, '$1');
    const dlvPay = m => tr(m === 'both' ? 'dlv_pay_both' : m === 'card' ? 'dlv_pay_card' : 'dlv_pay_cod');

    async function showDeliveryWA(from, s) {
        if (!sellerGate(from, s)) return;
        const d = await rpc('bot_get_delivery', aid(from));
        if (!d || !d.ok) return sendButtons(from, { body: plain(tr('dlv_err_seller')), buttons: [menuBtn()] });

        const zones = Number(d.zones || 0), priced = Number(d.zones_priced || 0);
        const lines = [
            tr('dlv_l_state', tr(d.enabled ? 'dlv_state_on' : 'dlv_state_off')),
            tr('dlv_l_fee',  Number(d.fee || 0).toFixed(2)),
            tr('dlv_l_min',  Number(d.min_order || 0).toFixed(2)),
            tr('dlv_l_eta',  d.eta_min != null ? tr('dlv_eta_min', d.eta_min) : tr('dlv_none')),
            tr('dlv_l_pay',  dlvPay(d.payment)),
            tr('dlv_l_note', d.note || tr('dlv_none')),
            tr('dlv_l_zones', zones, priced > 0 ? tr('dlv_zones_priced', priced) : ''),
        ];
        const warns = [];
        if (d.admin_blocked) warns.push(tr('dlv_warn_blocked', d.block_reason || ''));
        if (d.platform_on === false) warns.push(tr('dlv_warn_platform'));
        if (d.enabled && zones === 0) warns.push(tr('dlv_warn_nozone'));

        const body = plain(tr('wa_dlv_title', lines.join('\n') + (warns.length ? '\n\n' + warns.join('\n') : '')));
        // قائمةٌ لا أزرار: الأزرار ثلاثةٌ فقط في الرسالة، والقائمة تسع عشرة صفاً.
        const rows = [
            row(d.enabled ? 'wa:dlv:off' : 'wa:dlv:on', plain(tr(d.enabled ? 'dlv_btn_disable' : 'dlv_btn_enable')), ''),
            row('wa:dlv:fee',  plain(tr('dlv_btn_fee')),  ''),
            row('wa:dlv:min',  plain(tr('dlv_btn_min')),  ''),
            row('wa:dlv:eta',  plain(tr('dlv_btn_eta')),  ''),
            row('wa:dlv:note', plain(tr('dlv_btn_note')), ''),
            row('wa:dlv:pay',  plain(tr('dlv_btn_pay')),  ''),
            row('wa:menu', tr('wa_row_menu'), ''),
        ];
        return sendList(from, { header: trunc(plain(tr('menu_delivery')), LIM.header), body,
                                button: tr('wa_menu_btn'), sections: [{ rows }] });
    }

    /** كتابةٌ جزئية — ورسالةُ خطأٍ تقول السبب لا «فشل». */
    async function dlvSaveWA(from, patch) {
        const r = await rpc('bot_set_delivery', aid(from, patch));
        if (!r || !r.ok) {
            const key = (r && r.reason === 'GATEWAY_REQUIRED') ? 'dlv_err_gateway'
                      : (r && (r.reason === 'not_seller' || r.reason === 'not_linked')) ? 'dlv_err_seller'
                      : 'dlv_err_save';
            await sendText(from, plain(tr(key)));
            return false;
        }
        return true;
    }

    async function dlvAskWA(from, s, field) {
        s.step = 'await_dlv_' + field;
        const key = field === 'fee' ? 'dlv_ask_fee' : field === 'min' ? 'dlv_ask_min'
                  : field === 'eta' ? 'dlv_ask_eta' : 'dlv_ask_note';
        await sendText(from, plain(tr(key)));
    }

    async function dlvPickPayWA(from, s) {
        await sendButtons(from, { body: plain(tr('dlv_pay_pick')), buttons: [
            { id: 'wa:dlv:pay:cod',  title: trunc(plain(tr('dlv_pay_cod')),  LIM.btnTitle) },
            { id: 'wa:dlv:pay:card', title: trunc(plain(tr('dlv_pay_card')), LIM.btnTitle) },
            { id: 'wa:dlv:pay:both', title: trunc(plain(tr('dlv_pay_both')), LIM.btnTitle) },
        ] });
    }

    /** خطوةٌ نصّية واحدة لكل حقل — نفس حدود الموقع تفرضها القاعدة. */
    async function dlvSaveTextWA(from, s, text) {
        const field = s.step.slice('await_dlv_'.length);
        if (field === 'note') {
            s.step = 'idle';
            const note = text.trim() === '-' ? '' : text.slice(0, 300);
            if (await dlvSaveWA(from, { p_note: note })) await sendText(from, plain(tr('dlv_saved')));
            return showDeliveryWA(from, s);
        }
        // 🪤 `normalizeDigits` أولاً: «١٥» بأرقام عربية تُعطي NaN بلا تحويل.
        const raw = normalizeDigits(String(text)).trim();
        const okNum = field === 'eta' ? /^\d{1,5}$/.test(raw) : /^\d+(\.\d{1,2})?$/.test(raw);
        if (!okNum) { await sendText(from, plain(tr('dlv_bad_num'))); return; }
        const n = Number(raw);
        const patch = field === 'fee' ? { p_fee: n } : field === 'min' ? { p_min_order: n } : { p_eta_min: n };
        s.step = 'idle';
        if (await dlvSaveWA(from, patch)) await sendText(from, plain(tr('dlv_saved')));
        return showDeliveryWA(from, s);
    }

    // ════════════════════════════════════════════════════════════════════════
    //  معالج النصّ (آلة الحالة)
    // ════════════════════════════════════════════════════════════════════════
    async function onText(from, s, raw) {
        const text = sanitize(raw, 500);
        const low = text.toLowerCase();
        // إلغاء عام
        if (low === 'cancel' || text === 'إلغاء' || text === 'الغاء') { s.step = 'idle'; s.temp = {}; await sendText(from, tr('wa_cancelled')); return mainMenu(from, s); }
        // ربط
        const linkMatch = text.match(/link_([A-Za-z0-9]+)/i);
        if (linkMatch) return doLink(from, s, linkMatch[1]);
        // قائمة
        if (/^(menu|قائمة|القائمة|البداية|ابدأ|ابدا|start|hi|hello|مرحبا|السلام|اهلا|أهلا)/.test(low)) return mainMenu(from, s);
        // v14.70 — مدخلٌ بالكتابة لإعدادات التوصيل: القائمة بلغت سقف الـ١٠ صفوف،
        // والزرّ تحت «حساب المتجر» وحده يصعب إيجاده على من يكتب لا يضغط.
        if (ownsStore(s) && /^(توصيل|التوصيل|delivery)$/.test(text.trim().toLowerCase())) return showDeliveryWA(from, s);

        // خطوات نصّية حسب الحالة
        switch (s.step) {
            // مشتري
            case 'await_book_qty': { if (!isQty(text) || numOf(text) < 1) { await sendText(from, tr('wa_qty_bad')); return; } return setQty(from, s, numOf(text)); }
            case 'await_prep': { if (!isQty(text) || numOf(text) < 0) { await sendText(from, tr('wa_prep_bad')); return; } return setPrep(from, s, `${numOf(text)}min`); }
            case 'await_note': { s.temp.notes = text.slice(0, 300); return askFulfillment(from, s); }
            case 'await_search': return runSearch(from, s, text.slice(0, 60));
            case 'await_chat_msg': return sendChat(from, s, text.slice(0, 500)); case 'wa_stock': { const pk = s.temp.stockPick; if (!pk) { s.step = null; return; } if (!isQty(text)) { await sendText(from, tr('wa_qty_bad')); return; } const dd = await rpc('bot_get_seller_deal', aid(from, { p_deal_id: pk.id })); const c = STK.cellOf(dd, pk.kind, pk.ix); if (!c) { s.step = null; return sendText(from, tr('wa_session_ended')); } const pay = STK.cellPayload(c, numOf(text)); const r = await rpc('bot_set_stock', aid(from, { p_deal_id: pk.id, p_on_hand: null, p_variants: pay.variants, p_locations: pay.locations })); s.step = null; s.temp.stockPick = null; s.temp.sdCache = {}; const fresh = await rpc('bot_get_seller_deal', aid(from, { p_deal_id: pk.id })); return sendText(from, (r && r.success) ? tr('sd_stock_saved', STK.sellerQty(fresh)) : tr('wa_err')); }
            case 'await_edit_qty': { if (!isQty(text)) { await sendText(from, tr('wa_qty_bad')); return; } const r = await rpc('bot_update_booking', aid(from, { p_barcode: s.temp.editBarcode, p_quantity: numOf(text) })); return afterEdit(from, s, r); }
            case 'await_edit_note': { const r = await rpc('bot_update_booking', aid(from, { p_barcode: s.temp.editBarcode, p_notes: text.slice(0, 300) })); return afterEdit(from, s, r); }
            case 'await_rate_comment': return submitRate(from, s, text.slice(0, 400));
            case 'await_kw': return addKeyword(from, s, text.slice(0, 40));
            case 'await_smart_kw': return smartAddKw(from, s, text);
            // تاجر — إعدادات التوصيل (v14.70): حقلٌ واحد في كل خطوة
            case 'await_dlv_fee':
            case 'await_dlv_min':
            case 'await_dlv_eta':
            case 'await_dlv_note': return dlvSaveTextWA(from, s, text);
            // تاجر — تحقّق/إتمام
            case 'await_barcode': return doVerify(from, s, text.trim());
            case 'await_complete_msg': { const bc = s.temp.completeBarcode; s.step = 'idle'; return completeOrder(from, s, bc, text.slice(0, 300)); }
            case 'await_bio': return saveBio(from, s, text);
            case 'await_hours_all': return saveHoursAll(from, s, text);
            // تاجر — إضافة عرض
            case 'ad_name': { if (text.length < 3) { await sendText(from, tr('wa_add_name_short')); return; } addVal(s).name = text.slice(0, 120); return askCategory(from, s); }
            case 'ad_desc': { addVal(s).desc = text.slice(0, 500); return askPrice(from, s); }
            case 'ad_orig': { if (!isPrice(text)) { await sendText(from, tr('wa_add_price_bad')); return; } addVal(s).orig = numOf(text); s.step = 'ad_disc'; return sendText(from, tr('wa_add_disc')); }
            case 'ad_disc': { if (!isPrice(text) || numOf(text) >= addVal(s).orig) { await sendText(from, tr('wa_add_disc_bad', addVal(s).orig)); return; } addVal(s).disc = numOf(text); return askExpiry(from, s); }
            case 'ad_hours': { const n = numOf(text); if (!isQty(text) || n < 1 || n > 8760) { await sendText(from, tr('wa_exp_bad_hours')); return; } expTarget(s).expiryHours = n; return onExpiryChosen(from, s); }
            case 'ad_days': { const n = numOf(text); if (!isQty(text) || n < 1 || n > 365) { await sendText(from, tr('wa_exp_bad_days')); return; } expTarget(s).expiryDays = n; return onExpiryChosen(from, s); }
            case 'ad_date': { const dt = parseFlexibleDate(text); const tt = expTarget(s); const anchor = tt.startsAt && tt.startsAt > Date.now() ? tt.startsAt : Date.now(); if (!dt || dt.ms <= anchor) { await sendText(from, tr('wa_exp_bad_date')); return; } tt.expiryEndMs = dt.ms; tt.expiryDateIso = dt.iso; return onExpiryChosen(from, s); }
            case 'ad_qty': { if (!isQty(text)) { await sendText(from, tr('wa_add_qty_bad')); return; } const tq = expTarget(s); tq.qty = numOf(text); tq.unlimited = false; return onQtyChosen(from, s); }
            case 'ad_maxper': { if (!isQty(text)) { await sendText(from, tr('wa_add_qty_bad')); return; } limVal(s).maxPer = numOf(text) || 0; return askRebookStep(from, s); }
            case 'loc_link': { const g = await resolveGoogleLocation(text); if (!g) { await sendText(from, tr('wa_loc_bad')); return; } return onLocationChosen(from, s, { location_id: null, custom_location_name: null, map_lat: g.lat, map_lng: g.lng, region: null, city: null, google: /^https?:\/\//i.test(text.trim()) ? text.trim() : null, name: tr('wa_custom_location') }, true); }
            // تاجر — فروع
            case 'br_name': { if (text.length < 2) { await sendText(from, tr('wa_branch_name_prompt')); return; } s.temp.branchName = text.slice(0, 60); return askLocationStep(from, s, tr('wa_branch_loc_for', text.slice(0, 60))); }
            // تاجر — تعديل عرض
            case 'ed_name': { if (text.length < 3) { await sendText(from, tr('wa_add_name_short')); return; } const r = await rpc('bot_update_deal', aid(from, { p_deal_id: s.temp.editDealId, p_item_name: text.slice(0, 120) })); return afterDealEdit(from, s, r); }
            case 'ed_orig': { if (!isPrice(text)) { await sendText(from, tr('wa_add_price_bad')); return; } s.temp.edOrig = numOf(text); s.step = 'ed_disc'; return sendText(from, tr('wa_ed_disc_prompt')); }
            case 'ed_disc': { if (!isPrice(text) || numOf(text) >= s.temp.edOrig) { await sendText(from, tr('wa_add_disc_bad', s.temp.edOrig)); return; } const r = await rpc('bot_update_deal', aid(from, { p_deal_id: s.temp.editDealId, p_original_price: s.temp.edOrig, p_discounted_price: numOf(text) })); return afterDealEdit(from, s, r); }
            case 'ed_desc': { const r = await rpc('bot_update_deal', aid(from, { p_deal_id: s.temp.editDealId, p_description: text.slice(0, 500) })); return afterDealEdit(from, s, r); }
            default: break;
        }

        // كلمات سريعة / افتراضي
        if (['deal', 'عرض', 'عروض', 'تخفيض', 'خصم'].some(k => low.includes(k))) return browse(from, s, 'newest', null);
        if (['تصنيف', 'صنف', 'فئة', 'category', 'categories'].some(k => low.includes(k))) return categories(from, s);
        if (['حول', 'قرب', 'أقرب', 'اقرب', 'near', 'location'].some(k => low.includes(k))) return nearbyEntry(from, s);
        if (['بحث', 'search'].some(k => low.includes(k))) return startSearch(from, s);
        if (['help', 'مساعد', 'مساعدة', '؟', '?'].some(k => low.includes(k))) return help(from, s);
        return mainMenu(from, s);
    }

    // ════════════════════════════════════════════════════════════════════════
    //  معالج الأزرار/القوائم
    // ════════════════════════════════════════════════════════════════════════
    async function onInteractive(from, s, ir) {
        const id = (ir.button_reply && ir.button_reply.id) || (ir.list_reply && ir.list_reply.id) || '';
        if (!id) return mainMenu(from, s);
        const p = id.split(':');   // p[0]==='wa'
        const k = p[1];
        // قائمة / تنقّل عام
        if (id === 'wa:menu' || id === 'm') return mainMenu(from, s);
        if (id === 'wa:browse') { await sendWaBanners(from); return browse(from, s, 'newest', null); }
        if (id === 'wa:cats') return categories(from, s);
        if (id === 'wa:near') return nearbyEntry(from, s);
        if (id === 'wa:soon') return browseUpcoming(from, s, 0);
        if (id.startsWith('wa:soonmore:')) return browseUpcoming(from, s, +p[2] || 0);
        if (id === 'wa:season') return browseSeason(from, s, 0);
        if (id.startsWith('wa:seasonmore:')) return browseSeason(from, s, +p[2] || 0);
        // v12.51 — زر «أضفه لعروض الموسم» بعد نشر عرض جديد (نافذة التجار)
        if (id.startsWith('wa:sseason:')) {
            const r2 = await rpc('bot_set_deal_season', aid(from, { p_deal_id: id.slice('wa:sseason:'.length), p_on: true }));
            await sendText(from, (r2 && r2.success) ? tr('season_added') : tr('season_add_fail'));
            return;
        }
        if (id === 'wa:search') return startSearch(from, s);
        if (id === 'wa:link') return linkInstructions(from);
        if (id === 'wa:lang') return toggleLang(from, s);
        if (id === 'wa:help') return help(from, s);
        if (id === 'wa:account') return accountCard(from, s);
        if (id === 'wa:logout') return logout(from, s);
        if (id === 'wa:bookings') return buyerBookingsMenu(from, s);
        if (id === 'wa:alerts') return showAlerts(from, s);
        if (id === 'wa:follows') return showFollowing(from, s);
        if (id === 'wa:contests') return showContests(from, s);
        if (id === 'wa:a:stats') return adminStats(from, s);
        if (k === 'br') return browse(from, s, p[2], null);
        if (id.startsWith('wa:more:')) return browse(from, s, p[2], p[3] === '-' ? null : p[3], +p[4] || 0);
        if (id.startsWith('wa:deal:')) return dealDetail(from, s, id.slice(8));
        if (id.startsWith('wa:cat:')) return browse(from, s, 'newest', id.slice(7));
        if (id.startsWith('wa:store:')) return storePage(from, s, id.slice(9));
        if (id.startsWith('wa:fol:')) return toggleFollow(from, s, id.slice(7));
        // حجز
        if (id.startsWith('wa:book:')) return startBook(from, s, id.slice(8));
        if (id === 'wa:bback:qty') return startBook(from, s, null);
        if (id === 'wa:bback:prep') return askPrep(from, s);
        if (id === 'wa:bback:note') return askNote(from, s);
        if (id === 'wa:bookok') return doBook(from, s);
        // v13.14 — اختيار الفرع (عرض متعدد المواقع) ثم إتمام الحجز نفسه.
        // ids الفروع تحوي نقطة (br_epoch.hex) — slice وليس regex (درس v12.08).
        if (id.startsWith('wa:bkloc:')) { s.temp.locId = id.slice('wa:bkloc:'.length); return doBook(from, s); }
        if (id === 'wa:bqc') { s.step = 'await_book_qty'; return sendText(from, tr('wa_ask_qty_custom')); }
        if (k === 'bq') return setQty(from, s, +p[2] || 1);
        if (id === 'wa:prepc') { s.step = 'await_prep'; return sendText(from, tr('wa_ask_prep_custom')); }
        if (k === 'prep') return setPrep(from, s, p[2] === 'arrival' ? 'arrival' : `${p[2]}min`);
        if (id === 'wa:note:add') { s.step = 'await_note'; return sendText(from, tr('wa_ask_note_text')); }
        if (id === 'wa:note:skip') { s.temp.notes = null; return askFulfillment(from, s); }
        // v14.06 — طريقة الاستلام (توأم ful:* في تيليجرام)
        if (id === 'wa:ful:pickup') { s.temp.fulfillment = 'pickup'; s.temp.dlvFee = 0; return bookConfirm(from, s); }
        if (id === 'wa:ful:delivery') { s.temp.fulfillment = 'delivery'; return bookConfirm(from, s); }
        // حجوزاتي
        if (id === 'wa:bk:cur') return showBuyerBookings(from, s, 'current');
        if (id === 'wa:bk:prev') return showBuyerBookings(from, s, 'previous');
        if (id.startsWith('wa:bk1:')) return bookingDetail(from, s, id.slice(7));
        if (id.startsWith('wa:pay:')) return sendPayLink(from, s, id.slice(7));
        if (id.startsWith('wa:inv:')) return sendInvoice(from, s, id.slice(7));
        if (id.startsWith('wa:rcv:')) return doConfirmReceipt(from, s, id.slice(7));
        if (id.startsWith('wa:cancel:')) return askCancel(from, s, id.slice(10));
        if (id.startsWith('wa:dcancel:')) return doCancel(from, s, id.slice(11));
        if (id.startsWith('wa:rfq:')) return askRefund(from, s, id.slice(7));
        if (id.startsWith('wa:rfgo:')) return doRefundRequest(from, s, id.slice(8));
        if (id.startsWith('wa:chat:')) return showChat(from, s, id.slice(8));
        if (id.startsWith('wa:cmsg:')) return promptChat(from, s, id.slice(8), Number(s.temp?.chatCap) || 0);
        if (id.startsWith('wa:edit:')) return editBooking(from, s, id.slice(8));
        if (id.startsWith('wa:eqty:')) return promptEditQty(from, s, id.slice(8));
        if (id.startsWith('wa:enote:')) return promptEditNote(from, s, id.slice(9));
        if (id === 'wa:rskip') return submitRate(from, s, null);
        if (id.startsWith('wa:rate:')) return startRate(from, s, id.slice(8));
        if (k === 'av') return castWaAuthVote(from, s, p[2], p[3] === '1');
        // v12.30 — إبقاء التصويت الحالي / تعديل التقييم السابق
        if (id.startsWith('wa:avskip:')) return proceedWaStoreRating(from, s, id.slice(10));
        if (id.startsWith('wa:redit:')) return showRateStars(from, s, id.slice(9));
        if (k === 'rst') return setRate(from, s, p[2], +p[3] || 5);
        if (id.startsWith('wa:call:')) return bookingContact(from, s, id.slice(8));
        // تنبيهات
        if (id === 'wa:alkw') return showKeywords(from, s);
        if (id === 'wa:alsmart') return showSmartAlerts(from, s);
        if (k === 'altog') return toggleAlerts(from, s, p[2] === '1');
        if (id === 'wa:kwadd') return promptKeyword(from, s);
        if (k === 'kwrm') return removeKeyword(from, s, +p[2] || 0);
        if (id === 'wa:smnew') return smartNew(from, s);
        if (id === 'wa:smbuild') return smartBuilder(from, s);
        if (id === 'wa:smcat') return smartAddCat(from, s);
        if (id === 'wa:smrg') return smartAddRegion(from, s);
        if (id === 'wa:smkw') return smartPromptKw(from, s);
        if (id === 'wa:smsave') return smartSave(from, s);
        if (id === 'wa:smclear') return smartClear(from, s);
        if (k === 'smrm') return smartRemove(from, s, +p[2] || 0);
        if (k === 'smpc') return smartPickCat(from, s, p[2]);
        if (k === 'smpr') return smartPickRegion(from, s, p.slice(2).join(':'));
        // مسابقات
        if (k === 'ctgo') return startQuiz(from, s, p.slice(2).join(':'));
        if (k === 'ct') return openContest(from, s, p.slice(2).join(':'));
        if (k === 'cq') return answerQuiz(from, s, +p[2] || 0);
        // ── التاجر ──
        if (id === 'wa:s:stats') return sellerStats(from, s);
        if (id === 'wa:s:orders') return sellerOrdersMenu(from, s);
        if (id === 'wa:so:cur') return showSellerOrders(from, s, 'current');
        if (id === 'wa:so:prev') return showSellerOrders(from, s, 'previous');
        if (id.startsWith('wa:so1:')) return sellerOrderDetail(from, s, id.slice(7));
        if (id.startsWith('wa:scancel:')) return askSellerCancel(from, s, id.slice(11));
        if (id.startsWith('wa:sdcancel:')) return doSellerCancel(from, s, id.slice(12));
        if (id.startsWith('wa:ack:')) return ackOrder(from, s, id.slice(7));
        // v14.07 — تتبّع التوصيل (الإيقاف أولاً كي لا يلتبس البادئتان مستقبلاً)
        if (id.startsWith('wa:dtrkoff:')) return stopTrack(from, s, id.slice(11));
        if (id.startsWith('wa:dtrkar:'))  return setTrackState(from, s, 'arrived',   id.slice(10));
        if (id.startsWith('wa:dtrkdl:'))  return setTrackState(from, s, 'delivered', id.slice(10));
        if (id.startsWith('wa:dtrk:')) return startTrack(from, s, id.slice(8));
        if (id.startsWith('wa:dwhr:')) return whereIsOrder(from, s, id.slice(8));
        if (id.startsWith('wa:done:')) { const bc = id.slice(8); return completeOrder(from, s, bc, null); }
        if (id === 'wa:s:verify') return startVerify(from, s);
        if (id === 'wa:s:deals') return sellerDealsMenu(from, s);
        if (id === 'wa:sd:active') return showSellerDeals(from, s, 'active');
        if (id === 'wa:sd:ended') return showSellerDeals(from, s, 'ended');
        if (id.startsWith('wa:sd1:')) return sellerDealDetail(from, s, id.slice(7));
        if (k === 'tgl') return toggleDeal(from, s, p[2], p[3]);
        if (id.startsWith('wa:delok:')) return doDeleteDeal(from, s, id.slice(9));
        if (id.startsWith('wa:del:')) return askDeleteDeal(from, s, id.slice(7)); if (id.startsWith('wa:so:')) { const [, , di, on] = id.split(':'); const r = await rpc('bot_set_sold_out', aid(from, { p_deal_id: di, p_on: on === '1' })); await sendText(from, (r && r.success) ? (on === '1' ? tr('sd_soldout_done') : tr('sd_restore_done')) : tr('wa_err')); s.temp.sdCache = {}; return sellerDealDetail(from, s, di); } if (id.startsWith('wa:stk:')) { const [, , di, kind, ix] = id.split(':'); const dd = sdVal(s, di) || await rpc('bot_get_seller_deal', aid(from, { p_deal_id: di })); const c = STK.cellOf(dd, kind, ix); if (!c) return sendText(from, tr('wa_session_ended')); s.temp.stockPick = { id: di, kind, ix }; s.step = 'wa_stock'; return sendText(from, tr('sd_stock_ask', c.label, String(c.full))); }
        if (k === 'ded') { if (p[2] === 'menu') return editDealMenu(from, s, p.slice(3).join(':')); return editDealField(from, s, p[2], p.slice(3).join(':')); }
        // مدير صور التعديل (v12.18)
        if (k === 'phm') {
            if (p[2] === 'del') return waPhmDelete(from, s, +p[3] || 0);
            if (p[2] === 'add') return waPhmAdd(from, s);
            if (p[2] === 'replace') { s.temp.flow = 'edit'; s.temp.photos = []; return askPhotos(from, s); }
            if (p[2] === 'save') return waPhmSave(from, s);
            return waRenderPhotos(from, s, true);   // wa:phm:menu
        }
        if (k === 'edcat') return editCat(from, s, p[2]);
        if (id === 'wa:s:add') return startAdd(from, s);
        if (id === 'wa:adcancel') { s.step = 'idle'; s.temp = {}; await sendText(from, tr('wa_cancelled')); return mainMenu(from, s); }
        if (k === 'adcat') return (function () { addVal(s).category = p[2]; return askGender(from, s); })();
        if (k === 'adgen') return (function () { addVal(s).gender = p[2]; return askSize(from, s); })();
        if (k === 'adsz') return (function () { addVal(s).size = p[2]; return askDesc(from, s); })();
        if (id === 'wa:adszn') return (function () { addVal(s).size = null; return askDesc(from, s); })();
        if (id === 'wa:adszo') { s.step = 'ad_size'; return sendText(from, tr('wa_add_size_prompt')); }
        if (id === 'wa:adskipdesc') return (function () { addVal(s).desc = ''; return askPrice(from, s); })();
        if (k === 'adexp') return pickExpiry(from, s, p[2]);
        if (k === 'adqty') return pickQty(from, s, p[2]);
        if (k === 'admax') return pickMaxPer(from, s, p[2]);
        if (id === 'wa:admaxc') { s.step = 'ad_maxper'; return sendText(from, tr('sd903_maxper_prompt')); }
        if (k === 'adrb') return pickRebook(from, s, p[2]);
        if (id === 'wa:adpub') return doPublish(from, s);
        if (id === 'wa:adphdone') return onPhotosDone(from, s);
        // موقع (مشترك)
        if (id === 'wa:lregion') return pickRegion(from, s);
        if (id === 'wa:lmenu') return askLocationStep(from, s);
        if (k === 'lsaved') return pickSavedLoc(from, s, +p[2] || 0);
        if (k === 'lrg') return pickCity(from, s, p.slice(2).join(':'));
        if (k === 'lct') return pickType(from, s, p.slice(2).join(':'));
        if (k === 'ltp') return pickLocList(from, s, p[2]);
        if (k === 'llc') return pickMapLoc(from, s, +p[2] || 0);
        if (id === 'wa:llink') return askLink(from, s);
        if (id === 'wa:lshare') { s.temp.locShareCtx = true; return askLocation(from); }   // مشاركة الموقع لتعيين موقع العرض/الفرع
        // فروع
        if (id === 'wa:s:branches') return showBranches(from, s);
        if (id === 'wa:bradd') return branchAdd(from, s);
        if (id.startsWith('wa:brdelok:')) return branchDel(from, s, id.slice(11));
        if (id.startsWith('wa:brdel:')) return branchDelAsk(from, s, id.slice(9));
        if (k === 'brsave') return branchSaveDeal(from, s, +p[2] || 0);
        // ساعات / اشتراك / نبذة
        if (id === 'wa:s:dlv') return showDeliveryWA(from, s);
        if (id === 'wa:dlv:on')  { if (await dlvSaveWA(from, { p_enabled: true }))  await sendText(from, plain(tr('dlv_saved'))); return showDeliveryWA(from, s); }
        if (id === 'wa:dlv:off') { if (await dlvSaveWA(from, { p_enabled: false })) await sendText(from, plain(tr('dlv_saved'))); return showDeliveryWA(from, s); }
        if (id === 'wa:dlv:fee')  return dlvAskWA(from, s, 'fee');
        if (id === 'wa:dlv:min')  return dlvAskWA(from, s, 'min');
        if (id === 'wa:dlv:eta')  return dlvAskWA(from, s, 'eta');
        if (id === 'wa:dlv:note') return dlvAskWA(from, s, 'note');
        if (id === 'wa:dlv:pay')  return dlvPickPayWA(from, s);
        if (id.startsWith('wa:dlv:pay:')) {
            if (await dlvSaveWA(from, { p_payment: id.slice('wa:dlv:pay:'.length) })) await sendText(from, plain(tr('dlv_saved')));
            return showDeliveryWA(from, s);
        }
        if (id === 'wa:s:hours') return showHours(from, s);
        if (id === 'wa:hall') return promptHoursAll(from, s);
        if (id === 'wa:hoff') return confirmDisableHours(from, s);
        if (id === 'wa:hoffyes') return disableHours(from, s);
        if (id === 'wa:hrestore') return restoreHours(from, s);
        if (id === 'wa:s:sub') return showSubscription(from, s);
        if (id === 'wa:subpk') return showPackages(from, s);
        if (k === 'subgo') return subscribe(from, s, p[2]);
        if (id === 'wa:s:profile') return showStoreProfile(from, s);
        if (id === 'wa:bio') return promptBio(from, s);
        return mainMenu(from, s);
    }

    async function onLocation(from, s, loc) {
        // v14.07 — نبضة تتبّع التوصيل تُفحص **أولاً**: التاجر الذي ضغط «بثّ موقعي»
        // يرسل موقعه كلما تحرّك، ولولا هذا الفحص لعوملت مواقعه كـ«موقع متسوّق»
        // فيُقذف إلى تصفّح «القريب مني» بدل تسجيل نبضة — والمشتري ينتظر تتبّعاً
        // لا يصل. تُستهلك النبضة وينتهي المسار (`return`) فلا يكمل إلى ما بعده.
        // (لا يُفحص إلا حين يكون هناك بثّ مُفعَّل، فالسلوك القديم يبقى كما هو حرفياً.)
        if (s.temp.trackBarcode && await trackPing(from, s, loc)) return;
        // مشاركة موقع لتعيين موقع العرض/الفرع — فقط حين طُلبت صراحةً عبر «مشاركة موقعي».
        if (s.temp.locShareCtx) {
            s.temp.locShareCtx = false;
            return onLocationChosen(from, s, { location_id: null, custom_location_name: null, map_lat: loc.latitude, map_lng: loc.longitude, region: null, city: null, google: null, name: tr('wa_my_shared_loc') }, true);
        }
        // وإلا: موقع المتسوّق للتصفّح القريب
        s.geo = { lat: loc.latitude, lng: loc.longitude, t: Date.now() };
        if (s.userId) rpc('bot_set_location', aid(from, { p_lat: loc.latitude, p_lng: loc.longitude }));
        await sendText(from, tr('wa_loc_set_nearby'));
        return browse(from, s, 'nearby', null);
    }

    // ── نقطة الدخول من webhook: رسالة واحدة ──
    async function handleMessage(from, msg) {
        // Admin kill-switch: when WhatsApp is disabled platform-wide, stay silent.
        if (!(await killSwitchOn())) return;
        const s = waSess(from);
        if (!s.userId) await waRefresh(from);
        // v12.50 — «جمهور المدن»: جلسة «فتح» كل ٣٠ دقيقة كحد أقصى لكل رقم —
        // تُغذي تحليلات الأدمن (كم شخصاً دخل من واتساب يومياً). كبح محلي + قاعدة.
        try {
            const last = openTrackAt.get(from) || 0;
            if (Date.now() - last > 30 * 60 * 1000) {
                openTrackAt.set(from, Date.now());
                rpc('bot_track_open', { p_whatsapp_id: from }).catch(() => {});
            }
        } catch { /* never block the message */ }
        const lang = s.lang || 'ar';
        return I18N.withLang(lang, async () => {
            try {
                // «مشاركة موقعي» داخل تدفّق التاجر: نضبط علماً قبل وصول الموقع.
                if (msg.type === 'text') return await onText(from, s, (msg.text && msg.text.body) || '');
                if (msg.type === 'interactive') return await onInteractive(from, s, msg.interactive || {});
                if (msg.type === 'image') { const handled = await onPhoto(from, s, msg.image || {}); if (!handled) return mainMenu(from, s); return; }
                if (msg.type === 'location' && msg.location) return await onLocation(from, s, msg.location);
                return await mainMenu(from, s);
            } catch (e) { console.error('WA handleMessage:', e && e.message); try { await sendText(from, tr('wa_err')); } catch { /* ignore */ } }
        });
    }

    // ════════════════════════════════════════════════════════════════════════
    //  إشعارات واتساب (المرحلة ٤) — نصّ + أزرار إجراء داخل نافذة ٢٤ ساعة.
    //  خارجها يلزم قالب معتمد من Meta (نصوص القوالب في progress.md للمالك).
    // ════════════════════════════════════════════════════════════════════════
    const NOTIF_ICON = { booking: '📦', deal: '🆕', marketing: '📣', system: '🔔', follow: '➕', rating: '⭐', review: '⭐', contest: '🎁', survey: '📝', subscription: '💳', report: '🚩', sponsor: '⭐', campaign: '📣', analytics: '📊' };
    async function deliverNotification(n) {
        const to = n.whatsapp_chat_id; if (!to || !enabled() || !(await killSwitchOn())) return;
        const en = (n.preferred_lang || '').startsWith('en');
        return I18N.withLang(en ? 'en' : 'ar', async () => {
            const icon = NOTIF_ICON[n.type] || '🔔';
            const title = (en ? (n.title_en || n.title_ar) : (n.title_ar || n.title_en)) || '';
            const body = (en ? (n.body_en || n.body_ar) : (n.body_ar || n.body_en)) || '';
            const custom = en ? (n.meta_data && n.meta_data.bot_message_en) : (n.meta_data && n.meta_data.bot_message_ar);
            const aud = n.meta_data && n.meta_data.audience; const ev = n.meta_data && n.meta_data.event; const bc = n.meta_data && n.meta_data.barcode;
            const isMsg = !!(n.meta_data && n.meta_data.isMessage);
            // v14.72c — وجهةُ الإشعار في واتساب: أزرار واتساب التفاعلية لا تحمل
            // روابط، فالرابط يُلحق بالنصّ (وهو قابلٌ للنقر في واتساب). وقبل
            // اليوم كان `action_url` يُتجاهَل في هذا الملفّ **إطلاقاً**، فتاجرٌ
            // على واتساب يصله إرشادٌ بلا طريق.
            const rawUrl = n.meta_data && (n.meta_data.action_url || n.meta_data.actionUrl);
            const absUrl = rawUrl
                ? (/^https?:\/\//i.test(String(rawUrl)) ? String(rawUrl)
                   : `${APP_URL}${String(rawUrl).startsWith('/') ? '' : '/'}${rawUrl}`)
                : null;
            const base = custom ? `${icon} ${custom}` : `${icon} *${title}*\n${body}`;
            const text = absUrl ? `${base}\n\n${absUrl}` : base;
            const btns = [];
            if (n.type === 'booking' && bc) {
                if (isMsg) btns.push({ id: `wa:chat:${bc}`, title: tr('wa_chat_btn') });
                else if (aud === 'seller' && ev === 'new') { btns.push({ id: `wa:ack:${bc}`, title: tr('wa_ack') }, { id: `wa:chat:${bc}`, title: tr('wa_chat_btn') }); }
                else if (aud === 'buyer' && ev === 'completed') btns.push({ id: `wa:rate:${bc}`, title: tr('wa_bk_rate') });
                else btns.push({ id: aud === 'seller' ? 'wa:s:orders' : 'wa:bookings', title: tr('wa_bk_current') });
            }
            btns.push(menuBtn());
            try { if (btns.length >= 1 && btns.length <= 3) await sendButtons(to, { body: text, buttons: btns }); else await sendText(to, text); }
            catch (e) { console.warn('WA notif:', e.message); }
        });
    }

    return { sendWA, sendText, handleMessage, enabled, deliverNotification };
}

module.exports = { create };
