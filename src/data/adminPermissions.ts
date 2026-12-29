/**
 * adminPermissions — كتالوج صلاحيات الإدارة، **مصدرٌ واحد** (v14.38)
 * ═══════════════════════════════════════════════════════════════════════════
 * 🪤 كان هذا الكتالوج مكرَّراً في ثلاثة ملفات مستقلّة (`authService.ts` نوعاً،
 * و`AdminAdmins.tsx` و`PromoteToAdminDialog.tsx` قائمتين)، وقد **تفارقت**
 * فعلاً: شاشةُ المنح تعرض مفتاحاً وشاشةُ التعديل لا تعرضه، ووصفٌ واحد يَعِد
 * بقدرةٍ غير موجودة. إضافةُ صلاحية كانت تعني تعديل ثلاثة ملفات، ونسيانُ واحدٍ
 * يمرّ صامتاً.
 *
 * ⚠️ كل صلاحية هنا يجب أن يكون لها **قارئ فعليّ**: في الواجهة (إخفاء لا تعطيل)
 * وفي القاعدة (`admin_rpc_permissions` أو سياسة RLS عبر `taki_admin_perm`).
 * صلاحيةٌ بلا قارئ مربّعُ اختيارٍ يكذب على من يمنحه. عمود «يحرس» أدناه يقول
 * أين تُقرأ كلٌّ منها.
 */
import type { AdminPermission } from '../services/authService';

export interface PermDef {
    key: AdminPermission;
    label: string;
    description: string;
    group: 'tabs' | 'actions';
    onlySuper?: boolean;
    defaultOn?: boolean;
    /** أين تُفرض فعلاً — للتوثيق ولمراجعة أن لكل صلاحية قارئاً. */
    enforcedAt: string;
}

export const ADMIN_PERMS: PermDef[] = [
    // ── التبويبات ──────────────────────────────────────────────────────────
    { key: 'tab_overview',  label: '🏠 الرئيسية',          description: 'نظرة عامة على المنصة', group: 'tabs', defaultOn: true,
      enforcedAt: 'AdminDashboard.visibleTabs' },
    { key: 'tab_buyers',    label: '🛒 المشترون',          description: 'تبويب المشترين وقراءة بياناتهم', group: 'tabs',
      enforcedAt: 'AdminDashboard + RLS users(SELECT)' },
    { key: 'tab_sellers',   label: '🏪 التجّار',          description: 'تبويب البائعين والمتاجر والفروع والاشتراكات', group: 'tabs',
      enforcedAt: 'AdminDashboard + RLS store_profiles/branches/subscriptions' },
    { key: 'tab_reports',   label: '🚩 البلاغات والشكاوى', description: 'مراجعة البلاغات والشكاوى والإنذارات', group: 'tabs',
      enforcedAt: 'AdminDashboard + RLS reports/complaints/warnings' },
    { key: 'tab_verification', label: '🪪 توثيق التجّار',   description: 'مراجعة توثيق التجّار قبل السماح بالنشر', group: 'tabs',
      enforcedAt: 'AdminDashboard + RLS store_verifications + admin_rpc_permissions(admin_*_verification*)' },
    { key: 'tab_analytics', label: '📊 التحليلات',          description: 'المؤشرات والرسوم ومبيعات المتاجر والاشتراكات، ومعها أسماء المشترين وجوالاتهم', group: 'tabs',
      enforcedAt: 'AdminDashboard + admin_rpc_permissions' },
    // 🪤 ويحرس أيضاً شاشة «إدارة العمليات» (v14.99) — لا مفتاحَ جديد لها:
    //    سياسةُ القراءة على `activity_log` نفسها `taki_admin_perm('tab_tools')`،
    //    فمفتاحٌ ثانٍ كان بابين لبيانٍ واحد يفترقان (درس v14.71).
    { key: 'tab_tools',     label: '🛠️ البانرات والحملات',           description: 'الإعدادات والسجلّات وأدوات التشغيل وشاشة إدارة العمليات', group: 'tabs',
      enforcedAt: 'AdminDashboard + RLS activity_log/sessions/settings + admin_rpc_permissions(admin_operations_log)' },
    { key: 'tab_messages',  label: '💬 مراقبة المحادثات',    description: 'متابعة المحادثات (القراءة فقط)', group: 'tabs',
      enforcedAt: 'AdminDashboard + admin_rpc_permissions' },
    { key: 'tab_contests',  label: '🎁 المسابقات',          description: 'الاستبيانات والجوائز والسحب', group: 'tabs',
      enforcedAt: 'AdminDashboard + RLS contests/entries/draws' },
    { key: 'tab_launch',    label: '🚀 جاهزية الإطلاق',            description: 'الفحص الشامل وقائمة ما قبل الإطلاق', group: 'tabs',
      enforcedAt: 'AdminDashboard + admin_rpc_permissions' },
    { key: 'tab_delivery',  label: '🚚 التوصيل',            description: 'طلبات التوصيل والمتاجر المفعّلة ومفاتيح الإيقاف', group: 'tabs',
      enforcedAt: 'AdminDashboard + admin_rpc_permissions(admin_delivery_*)' },
    { key: 'tab_admins',    label: '👑 إدارة المسؤولين',     description: 'هذه الصفحة — للأدمن الأعلى وحده', group: 'tabs', onlySuper: true,
      enforcedAt: 'AdminDashboard (isSuperAdmin)' },

    // ── الأفعال ────────────────────────────────────────────────────────────
    { key: 'action_impersonate',       label: '🔓 دخول كحساب آخر',         description: 'فتح جلسة كاملة كأي مستخدم', group: 'actions',
      enforcedAt: 'AdminBuyers/AdminSellers + edge fn admin-impersonate + RLS impersonation_log' },
    { key: 'action_view_finance',      label: '💰 الأمور المالية',          description: 'GMV والإيرادات والفواتير والاشتراكات', group: 'actions',
      enforcedAt: 'AdminOverview/AdminSellers/AdminInvoices + RLS order_invoices/payments' },
    /**
     * 🔴 v16.54 — مفتاحٌ **مستقلٌّ** عن `action_view_finance` عمداً: تلك
     *    **قراءةُ** ماليّات (GMV والفواتير)، وهذا **فعلٌ يُخرج قيمةً** من
     *    المنصّة بضغطةٍ واحدةٍ ولكلّ التجّار. ودمجُهما كان يعني أن منحَ
     *    «اطّلِع على الأرقام» يمنح «عوِّض الجميع».
     */
    { key: 'action_grant_credit',      label: '🎁 تعويض الأعطال',          description: 'منح أيام اشتراك أو تسجيل مبلغ مستحقّ لتاجر أو لكل التجّار', group: 'actions',
      enforcedAt: 'AdminOutageCredits + admin_grant_outage_credit/admin_settle_outage_cash + RLS outage_credits' },
    { key: 'action_manage_users',      label: '✏️ تعديل حسابات المستخدمين', description: 'تعديل بيانات حساب أو إيقافه أو حذفه، ومعها صلاحية «التجّار»: منح الباقات والأيام المجانية وسقف المواقع', group: 'actions',
      enforcedAt: 'AdminBuyers/AdminSellers + RLS users(UPDATE) + admin_update_user + admin_apply_subscription' },
    { key: 'action_delete_deals',      label: '🗑️ إخفاء/حذف العروض',        description: 'إخفاء منشور تاجر أو حذفه', group: 'actions',
      enforcedAt: 'AdminModeration (canAct) + admin_hide_deal / admin_delete_rating' },
    { key: 'action_manage_seasonal',   label: '🌟 عروض الموسم',             description: 'تثبيت متجر أو عرض في الموسم', group: 'actions',
      enforcedAt: 'RLS pinned_stores فقط — لا واجهة له اليوم (لا شاشة تثبّت متجراً)' },
    { key: 'action_manage_campaigns',  label: '📣 الحملات الترويجية',       description: 'إنشاء الحملات وبثّها وإيقافها', group: 'actions',
      enforcedAt: 'AdminTools + admin_rpc_permissions(broadcast)' },
    { key: 'action_manage_banners',    label: '🎨 البنرات الإعلانية',       description: 'بنرات داخل التطبيق', group: 'actions',
      enforcedAt: 'AdminTools + RLS banners' },
    { key: 'action_manage_sponsors',   label: '🤝 الرعاة الرسميون',         description: 'منح صفة راعٍ وتحديد الاستهداف', group: 'actions',
      enforcedAt: 'AdminSellers + RLS sponsors/sponsorships' },
    { key: 'action_moderate_messages', label: '🚨 حذف/إنذار في الرسائل',    description: 'حذف رسالة أو إنذار مستخدم', group: 'actions',
      enforcedAt: 'AdminMessages + admin_rpc_permissions' },
];

/**
 * 🪤 v14.89 — **مفتاحٌ واحد يفتح أكثر من شاشة**، وهذا مقيسٌ لا مُقدَّر:
 *   • `tab_tools`  يفتح: البانرات والحملات · الإشعارات والبريد · المولات والأسواق.
 *   • `tab_launch` يفتح: جاهزية الإطلاق · **المدفوعات** · **الزكاة والضريبة**.
 * أي أن منحَ «الأدوات» يعطي ضبطَ نصّ كل رسالةٍ ترسلها المنصّة، ومنحَ «الإطلاق»
 * يعطي قراءةَ سجلّ الدفع والملفّ الضريبي.
 * لم يُفصَل اليوم عمداً: فصلُه يحتاج مفاتيح جديدة **وإعادةَ بناء سياسات RLS**
 * التي تستعمل `tab_launch`/`tab_tools` على قاعدةٍ حيّة — وذلك خطرٌ غير متناسب
 * ما دام عدد المسؤولين الفرعيّين **صفراً** (قِيس على جدّة). يُفصَل قبل منح
 * أوّل صلاحيةٍ جزئية لشخص.
 */
export const PERM_TABS    = ADMIN_PERMS.filter(p => p.group === 'tabs');
export const PERM_ACTIONS = ADMIN_PERMS.filter(p => p.group === 'actions');

/** اسمُ الصلاحية كما يراه من يمنحها — لجملة «يحتاج صلاحية …» في الشاشات. */
export const permLabel = (key: AdminPermission): string => ADMIN_PERMS.find(p => p.key === key)?.label ?? '';
export default ADMIN_PERMS;
