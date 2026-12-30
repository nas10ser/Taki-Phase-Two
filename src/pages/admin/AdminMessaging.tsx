/**
 * AdminMessaging — تبويب «الإشعارات والبريد» (v12.27)
 *
 * مركز تحكم المالك في رسائل دورة حياة الاشتراك والحجز: لكل حدثٍ تفعيلٌ وإيقاف، ونصٌّ بالعربية
 * والإنجليزية، وقناةٌ (إشعار/بريد)، وتوقيتٌ حيث يلزم. و«أرسل لي تجربة» يرسل الرسالة الحقيقية
 * للمدير نفسه للتأكد قبل التعميم.
 *
 * التخزين: platform_settings.message_settings — ما غيّره المدير وحده فوق الأصل
 * (`src/data/messageTemplates.ts` ⇐ `taki_msg_defaults` في القاعدة)، وتقرؤه القاعدة لحظة الإرسال.
 *
 * الإيميل: يُصفّ في email_outbox ويرسله سيرفر البوت (Render) عبر SMTP.
 */
import React, { useCallback, useEffect, useState } from 'react';
import { adminService } from '../../services/adminService';
import { subscriptionAdminRepository } from '../../repositories/subscriptionAdminRepository';
import { supabase } from '../../services/supabaseClient';
import { useApp } from '../../context/AppContext';
import { ADM_FIELD, AdmError, AdmNumber, AdmSwitch } from '../../components/admin/ui';
import {
    MESSAGE_DEFAULTS, changedOnly, mergeTemplates, originalTexts, textsChanged, unknownTokens,
    type MessageEvent, type MessageOverrides, type MessageSettings, type MessageTemplate,
} from '../../data/messageTemplates';

interface OutboxRow {
    id: string; to_email: string; subject: string; event: string | null;
    status: string; last_error: string | null; created_at: string; sent_at: string | null;
}

// ─── تعريف بطاقات الأحداث ────────────────────────────────────────────────────
const EVENT_META: {
    key: MessageEvent; icon: string; name: string; desc: string;
    placeholders: string[]; numberField?: { field: 'days_before' | 'minutes_before'; label: string; min: number; max: number };
}[] = [
    {
        key: 'sub_started', icon: '🎁', name: 'بداية الفترة المجانية',
        desc: 'تصل للتاجر حين تبدأ أيامه المجانية، وحين تمنحه أياماً مجانية من شاشة التجار.',
        placeholders: ['{store}', '{expires}', '{when}', '{days}', '{next}'],
    },
    {
        key: 'sub_warning', icon: '⏳', name: 'تنبيه قبل الانتهاء',
        desc: 'تصل مرة واحدة قبل نهاية الفترة المجانية أو الاشتراك بالمدة التي تحددها هنا، وكل تاجر بحسب تاريخه هو. ولا تصل لمن يتجدد اشتراكه تلقائياً.',
        placeholders: ['{what}', '{expires}', '{when}', '{days}', '{next}', '{store}'],
        numberField: { field: 'days_before', label: 'كم يوماً قبل النهاية؟', min: 1, max: 60 },
    },
    {
        key: 'sub_renewal', icon: '🔁', name: 'تذكير قبل التجديد',
        desc: 'تصل مرة واحدة قبل كل تجديد لمن يتجدد اشتراكه من متجر التطبيقات، وبالمدة نفسها المحددة في «تنبيه قبل الانتهاء».',
        placeholders: ['{expires}', '{when}', '{days}', '{next}', '{plan}', '{store}'],
    },
    {
        key: 'sub_expired', icon: '🔴', name: 'انتهاء الفترة أو الاشتراك',
        desc: 'تصل للتاجر حين تنتهي فترته المجانية أو اشتراكه وتتوقف عروضه عن الظهور.',
        placeholders: ['{what}', '{next}', '{store}'],
    },
    {
        key: 'sub_new', icon: '🎉', name: 'دفعة اشتراك ناجحة',
        desc: 'تصل للتاجر بعد نجاح دفعته. وعند تفعيل البريد يمكن إرفاق الفاتورة فيه.',
        placeholders: ['{store}', '{plan}', '{price}', '{expires}', '{next}'],
    },
    {
        key: 'sub_granted', icon: '✅', name: 'باقة منحتها الإدارة',
        desc: 'تصل للتاجر حين تمنحه باقة من شاشة التجار وتختار إبلاغه.',
        placeholders: ['{store}', '{plan}', '{expires}', '{next}'],
    },
    {
        key: 'sub_renewed', icon: '🔄', name: 'تجدّد الاشتراك تلقائياً',
        desc: 'تصل للتاجر عند تجدّد اشتراكه. وإيقافها لا يوقف التجديد نفسه.',
        placeholders: ['{store}', '{plan}', '{expires}', '{next}'],
    },
    {
        key: 'sub_payment', icon: '⚠️', name: 'تعذّر تجديد الدفع',
        desc: 'تصل للتاجر المشترك من التطبيق حين لا يستطيع متجر التطبيقات تحصيل قيمة التجديد.',
        placeholders: ['{store}', '{plan}', '{expires}'],
    },
    {
        key: 'sub_cancelled', icon: '👋', name: 'إلغاء التجديد التلقائي',
        desc: 'تصل للتاجر عند إيقاف التجديد. ويبقى اشتراكه فعالاً حتى نهايته.',
        placeholders: ['{store}', '{plan}', '{expires}'],
    },
    {
        key: 'sub_cap', icon: '📍', name: 'تغيّر سقف المواقع',
        desc: 'تصل للتاجر حين ينقص سقف مواقعه فيتوقف شيء من عروضه، أو تنتهي باقته فينقص السقف. ولا تصل حين يزيد.',
        placeholders: ['{next}', '{store}'],
    },
    {
        key: 'sub_free', icon: '🎉', name: 'لا يلزمه اشتراك',
        desc: 'تصل للتاجر حين تجعل تاكي مجانية للجميع.',
        placeholders: ['{store}', '{next}'],
    },
    {
        key: 'booking_reminder', icon: '⏰', name: 'تذكير قبل انتهاء الحجز',
        desc: 'تصل للمشتري قبل انتهاء حجزه بالمدة التي تحددها هنا. ومن طالت مهلة طلبه تصله تذكيرات أبكر كلما اقترب الموعد، ويصل المتجر ملخص بطلباته المفتوحة. وإيقافها هنا يوقفها كلها.',
        placeholders: ['{item}', '{minutes_text}', '{minutes}', '{next}'],
        numberField: { field: 'minutes_before', label: 'كم دقيقة قبل الانتهاء؟', min: 5, max: 240 },
    },
];

const PLACEHOLDER_HELP: Record<string, string> = {
    '{store}': 'اسم المتجر', '{plan}': 'اسم الباقة', '{price}': 'المبلغ', '{expires}': 'تاريخ النهاية',
    '{days}': 'عدد الأيام رقماً', '{when}': 'المدة الباقية بالكلمات', '{what}': 'فترتك المجانية أو اشتراكك',
    '{next}': 'ما يفعله التاجر أو المشتري الآن (يكتبه الموقع حسب حاله)', '{item}': 'اسم المنتج',
    '{minutes}': 'عدد الدقائق رقماً', '{minutes_text}': 'المدة الباقية بالكلمات',
};

const STATUS_CHIP: Record<string, { label: string; cls: string }> = {
    sent:    { label: '✅ أُرسل',        cls: 'bg-emerald-50 text-emerald-700 border-emerald-200' },
    pending: { label: '⏳ بالانتظار',    cls: 'bg-amber-50 text-amber-700 border-amber-200' },
    sending: { label: '📤 يُرسل الآن',   cls: 'bg-blue-50 text-blue-700 border-blue-200' },
    failed:  { label: '❌ فشل',          cls: 'bg-red-50 text-red-700 border-red-200' },
    expired: { label: '🕓 انتهت صلاحيته', cls: 'adm-chip-neutral' },
};

// ─── المكوّن ─────────────────────────────────────────────────────────────────
const AdminMessaging: React.FC = () => {
    const { customAlert } = useApp();
    const [settings, setSettings] = useState<MessageSettings>(MESSAGE_DEFAULTS);
    const [saved, setSaved] = useState<MessageOverrides | null>(null);
    const [emailStatus, setEmailStatus] = useState<{ configured: boolean; from: string } | null>(null);
    /** `null` = لم يُقرأ. */
    const [outbox, setOutbox] = useState<OutboxRow[] | null>([]);
    const [failed, setFailed] = useState(false);
    /** قاعدةٌ لم تبلغها هجرةُ v17.45: لا تعرف رموزَ هذه النصوص، فما يُحفظ منها يصل الناسَ برموزه. */
    const [locked, setLocked] = useState(false);
    const [loading, setLoading] = useState(true);
    const [saving, setSaving] = useState(false);
    const [dirty, setDirty] = useState(false);
    const [testing, setTesting] = useState<MessageEvent | null>(null);

    const load = useCallback(async () => {
        setLoading(true);
        const [stored, status, { data: rows, error: mailErr }, mode] = await Promise.all([
            adminService.getPlatformSetting<MessageOverrides>('message_settings'),
            adminService.getPlatformSetting<{ configured: boolean; from: string }>('email_sender_status'),
            supabase.from('email_outbox')
                .select('id, to_email, subject, event, status, last_error, created_at, sent_at')
                .order('created_at', { ascending: false })
                .limit(15),
            subscriptionAdminRepository.mode(),
        ]);
        setLoading(false);
        // ما لم يُقرأ لا يُعرض أصلاً فوقه: الحفظُ يكتب ما غُيّر كلَّه، فيمحو ما لم نره.
        if (!stored.ok) { setFailed(true); return; }
        setFailed(false);
        setLocked(mode.kind === 'old');
        setSaved(stored.value);
        setSettings(mergeTemplates(stored.value));
        setEmailStatus(status.ok ? status.value ?? { configured: false, from: '' } : null);
        setOutbox(mailErr ? null : (rows as OutboxRow[]) ?? []);
        setDirty(false);
    }, []);

    useEffect(() => { load(); }, [load]);

    const patch = (key: MessageEvent, p: Partial<MessageTemplate>) => {
        setSettings((prev) => ({ ...prev, [key]: { ...prev[key], ...p } }));
        setDirty(true);
    };
    const patchChannel = (key: MessageEvent, ch: 'inapp' | 'email', on: boolean) => {
        setSettings((prev) => ({
            ...prev,
            [key]: { ...prev[key], channels: { ...prev[key].channels, [ch]: on } },
        }));
        setDirty(true);
    };

    const handleSave = async () => {
        if (saving || locked) return;
        const wrong = EVENT_META.map((m) => ({ m, tokens: unknownTokens(settings[m.key], m.placeholders) })).find((x) => x.tokens.length);
        if (wrong) {
            await customAlert(`⚠️ في رسالة «${wrong.m.name}» رمز لا يُستبدل فيها: ${wrong.tokens.join(' ')}\n\nاستعمل الرموز المكتوبة تحت النص، أو احذفه.`);
            return;
        }
        const next = changedOnly(settings, saved);
        setSaving(true);
        const res = await adminService.setPlatformSetting(
            'message_settings', next,
            'رسائل الاشتراك والحجز — ما غيّره المدير عن النص الأصلي (v17.45)'
        );
        setSaving(false);
        if (res.success) {
            setSaved(next);
            setSettings(mergeTemplates(next));
            setDirty(false);
            await customAlert('✅ تم حفظ الإعدادات — الرسائل القادمة ستستخدمها فوراً (بدون أي نشر).');
        } else {
            await customAlert(res.error ?? 'لم يُحفظ التغيير. أعد المحاولة بعد قليل.');
        }
    };

    const handleTest = async (key: MessageEvent) => {
        if (testing) return;
        if (dirty) { await customAlert('⚠️ احفظ الإعدادات أولاً — التجربة ترسل النسخة المحفوظة.'); return; }
        setTesting(key);
        const { data, error } = await supabase.rpc('admin_test_message_event', { p_event: key });
        setTesting(null);
        if (error) {
            await customAlert(/unknown event/i.test(error.message)
                ? 'هذه الرسالة تبدأ بعد تحديث قاعدة البيانات، ولم يصلها التحديث بعد.'
                : 'لم تُرسل التجربة. أعد المحاولة بعد قليل.');
            return;
        }
        const emailed = (data as any)?.queued_email;
        await customAlert(
            '🧪 وصلك الآن إشعار تجريبي في جرس الإشعارات' +
            (emailed ? '، وأُدرج إيميل تجريبي في صندوق الصادر (يصل خلال دقيقة تقريباً إذا كان المرسل مفعّلاً).' : '.')
        );
        load();
    };

    if (failed && !loading) return <AdmError message="تعذّر تحميل نصوص الرسائل المحفوظة." onRetry={load} />;

    if (loading) {
        return (
            <div className="space-y-4 animate-pulse">
                <div className="h-28 bg-[var(--gray-100)] rounded-2xl" />
                <div className="h-64 bg-[var(--gray-100)] rounded-2xl" />
                <div className="h-64 bg-[var(--gray-100)] rounded-2xl" />
            </div>
        );
    }

    return (
        <div className="space-y-5 pb-28" dir="rtl">
            {/* Header */}
            {/* 🪤 v14.89 — حُذفت اللافتة المتدرّجة والعنوان المحلّي: القشرة تطبع
                اسم الشاشة ووصفها، واللون في اللوحة للدلالة لا للزينة. */}
            <p className="text-sm leading-relaxed" style={{ color: 'var(--adm-fg-2)', maxWidth: '68ch' }}>
                نصّ كل رسالةٍ ترسلها المنصّة وتوقيتها وقناتها (إشعارٌ في الموقع أو بريد أو الاثنان).
                التعديلات تسري فوراً على الموقع والتطبيق والبوتين.
                ولقراءة <strong>محادثات</strong> الطلبات نفسها، افتح «مراقبة المحادثات».
            </p>

            {/* حالة مرسل الإيميل */}
            {emailStatus && (
                <section className={`rounded-2xl border p-4 ${emailStatus.configured ? 'bg-emerald-50 border-emerald-200' : 'bg-amber-50 border-amber-200'}`}>
                    <div className="flex items-start gap-3">
                        <div className="text-3xl">{emailStatus.configured ? '📧' : '⚙️'}</div>
                        <div className="flex-1 min-w-0">
                            <div className={`font-extrabold text-sm ${emailStatus.configured ? 'text-emerald-900' : 'text-amber-900'}`}>
                                {emailStatus.configured ? 'مرسل الإيميل مفعّل ✅' : 'مرسل الإيميل غير مهيأ بعد'}
                            </div>
                            {emailStatus.configured ? (
                                <div className="text-xs text-emerald-800 mt-1">
                                    يُرسل من: <b dir="ltr">{emailStatus.from || '—'}</b> — كل رسالة تفعّل لها قناة «إيميل» ستصل لبريد المستخدم خلال دقيقة تقريباً.
                                </div>
                            ) : (
                                <div className="text-xs text-amber-800 mt-1 leading-relaxed">
                                    الإشعارات تعمل. وما يُرسل بالإيميل يبقى في «صندوق الإيميل الصادر» أدناه بحالة «بالانتظار» حتى يُهيّأ المرسل على خادم البوت.
                                </div>
                            )}
                        </div>
                    </div>
                </section>
            )}

            {/* بطاقات الأحداث */}
            {locked && (
                <p role="status" className="rounded-2xl p-4 text-sm leading-relaxed" style={{ background: 'var(--adm-warn-bg)', color: 'var(--adm-warn-fg)' }}>
                    تُعدَّل هذه الرسائل بعد تشغيل أمر تحديث خادم جدة. وحتى ذلك الوقت تصل الرسائل بنصوصها السابقة.
                </p>
            )}

            <fieldset disabled={locked} className="space-y-5" style={{ border: 0, padding: 0, margin: 0, minWidth: 0, opacity: locked ? 0.6 : 1 }}>
            {EVENT_META.map((meta) => {
                const cfg = settings[meta.key];
                return (
                    <section key={meta.key} className="bg-[var(--card-bg)] rounded-2xl border border-[var(--border-color)] overflow-hidden">
                        {/* رأس البطاقة */}
                        <div className="p-4 flex items-start gap-3 border-b border-[var(--border-color)]">
                            <div className="text-3xl flex-shrink-0">{meta.icon}</div>
                            <div className="flex-1 min-w-0">
                                <div className="font-extrabold text-sm text-[var(--text-primary)]">{meta.name}</div>
                                <div className="text-xs text-[var(--text-secondary)] mt-0.5 leading-relaxed">{meta.desc}</div>
                            </div>
                            <AdmSwitch on={cfg.enabled} onToggle={() => patch(meta.key, { enabled: !cfg.enabled })} label={meta.name} />
                        </div>

                        {cfg.enabled && (
                            <div className="p-4 space-y-4">
                                {/* التوقيت */}
                                {meta.numberField && (
                                    <div className="flex items-center gap-3 bg-[var(--body-bg)] rounded-xl p-3 border border-[var(--border-color)]">
                                        <div className="flex-1 text-xs font-bold text-[var(--text-primary)]">⏱ {meta.numberField.label}</div>
                                        <AdmNumber
                                            value={cfg[meta.numberField.field] ?? meta.numberField.min}
                                            onChange={(n) => { if (n !== cfg[meta.numberField!.field]) patch(meta.key, { [meta.numberField!.field]: n }); }}
                                            min={meta.numberField.min}
                                            max={meta.numberField.max}
                                            aria-label={meta.numberField.label}
                                            style={{ ...ADM_FIELD, width: 88 }}
                                        />
                                    </div>
                                )}

                                {/* القنوات */}
                                <div>
                                    <div className="text-xs font-bold text-[var(--text-secondary)] mb-2">📡 أين تصل الرسالة؟</div>
                                    <div className="grid grid-cols-2 gap-2">
                                        <button
                                            type="button"
                                            onClick={() => patchChannel(meta.key, 'inapp', !cfg.channels.inapp)}
                                            className={`p-3 rounded-xl border-2 text-xs font-bold transition-all ${cfg.channels.inapp ? 'bg-emerald-50 border-emerald-500 text-emerald-700' : 'bg-[var(--card-bg)] border-[var(--border-color)] text-[var(--text-secondary)]'}`}
                                        >
                                            🔔 إشعار في الموقع والتطبيق والبوتات
                                        </button>
                                        <button
                                            type="button"
                                            onClick={() => patchChannel(meta.key, 'email', !cfg.channels.email)}
                                            className={`p-3 rounded-xl border-2 text-xs font-bold transition-all ${cfg.channels.email ? 'bg-emerald-50 border-emerald-500 text-emerald-700' : 'bg-[var(--card-bg)] border-[var(--border-color)] text-[var(--text-secondary)]'}`}
                                        >
                                            📧 إيميل لبريد المستخدم
                                        </button>
                                    </div>
                                    {meta.key === 'sub_new' && cfg.channels.email && (
                                        <div className="mt-2 flex items-center justify-between bg-teal-50 border border-teal-100 rounded-xl p-3">
                                            <div className="text-xs font-bold text-teal-800">🧾 إرفاق الفاتورة داخل الإيميل (المبلغ + الضريبة + الفترة)</div>
                                            <AdmSwitch label="إرفاق الفاتورة داخل الإيميل" on={cfg.email_invoice !== false} onToggle={() => patch(meta.key, { email_invoice: cfg.email_invoice === false })} />
                                        </div>
                                    )}
                                </div>

                                {/* النص العربي */}
                                <div className="space-y-2">
                                    <div className="text-xs font-bold text-[var(--text-secondary)]">✍️ نص الرسالة (عربي)</div>
                                    <input
                                        value={cfg.title_ar}
                                        onChange={(e) => patch(meta.key, { title_ar: e.target.value })}
                                        placeholder="العنوان"
                                        className="w-full px-3 py-2.5 bg-[var(--body-bg)] border border-[var(--border-color)] rounded-xl text-sm font-bold outline-none focus:border-indigo-500"
                                    />
                                    <textarea
                                        rows={3}
                                        value={cfg.body_ar}
                                        onChange={(e) => patch(meta.key, { body_ar: e.target.value })}
                                        placeholder="نص الرسالة"
                                        className="w-full px-3 py-2.5 bg-[var(--body-bg)] border border-[var(--border-color)] rounded-xl text-sm outline-none focus:border-indigo-500 leading-relaxed"
                                    />
                                    <div className="flex flex-wrap gap-1.5">
                                        {meta.placeholders.map((ph) => (
                                            <span key={ph} className="text-[10px] font-bold bg-indigo-50 text-indigo-700 border border-indigo-100 rounded-full px-2 py-0.5" dir="ltr">
                                                {ph} = {PLACEHOLDER_HELP[ph]}
                                            </span>
                                        ))}
                                        <span className="text-[10px] text-[var(--gray-400)]">انسخ الرمز داخل النص وسيُستبدل تلقائياً بقيمة كل مستخدم</span>
                                    </div>
                                </div>

                                {/* English (collapsible) */}
                                <details className="rounded-xl border border-[var(--border-color)] bg-[var(--body-bg)]">
                                    <summary className="cursor-pointer px-3 py-2 text-xs font-bold text-[var(--text-secondary)]">🌐 النسخة الإنجليزية (لمستخدمي English)</summary>
                                    <div className="p-3 space-y-2">
                                        <input
                                            value={cfg.title_en}
                                            onChange={(e) => patch(meta.key, { title_en: e.target.value })}
                                            placeholder="Title"
                                            dir="ltr"
                                            className="w-full px-3 py-2.5 bg-[var(--card-bg)] border border-[var(--border-color)] rounded-xl text-sm outline-none"
                                        />
                                        <textarea
                                            rows={2}
                                            value={cfg.body_en}
                                            onChange={(e) => patch(meta.key, { body_en: e.target.value })}
                                            placeholder="Body"
                                            dir="ltr"
                                            className="w-full px-3 py-2.5 bg-[var(--card-bg)] border border-[var(--border-color)] rounded-xl text-sm outline-none"
                                        />
                                    </div>
                                </details>

                                {textsChanged(meta.key, cfg) && (
                                    <button
                                        type="button"
                                        onClick={() => patch(meta.key, originalTexts(meta.key))}
                                        className="w-full py-2.5 rounded-xl bg-[var(--gray-100)] border border-[var(--border-color)] text-[var(--text-secondary)] text-xs font-extrabold"
                                    >
                                        ↩️ رجوع إلى النص الأصلي
                                    </button>
                                )}

                                {/* تجربة */}
                                <button
                                    type="button"
                                    onClick={() => handleTest(meta.key)}
                                    disabled={testing !== null}
                                    className="w-full py-2.5 rounded-xl bg-indigo-50 hover:bg-indigo-100 border border-indigo-200 text-indigo-700 text-xs font-extrabold transition-all disabled:opacity-50"
                                >
                                    {testing === meta.key ? 'جاري الإرسال...' : '🧪 أرسل لي تجربة (تصلني أنا فقط)'}
                                </button>
                            </div>
                        )}
                    </section>
                );
            })}
            </fieldset>

            {/* صندوق الصادر */}
            <section className="bg-[var(--card-bg)] rounded-2xl border border-[var(--border-color)] p-4">
                <div className="flex items-center justify-between mb-3">
                    <div>
                        <div className="font-extrabold text-sm text-[var(--text-primary)]">📮 صندوق الإيميل الصادر (آخر 15)</div>
                        <div className="text-[11px] text-[var(--text-secondary)] mt-0.5">كل إيميل يمر من هنا — تتأكد بنفسك أنه أُرسل فعلاً.</div>
                    </div>
                    <button
                        type="button"
                        onClick={load}
                        className="px-3 py-1.5 rounded-lg bg-[var(--gray-100)] hover:bg-[var(--gray-200)] text-xs font-bold text-[var(--text-secondary)]"
                    >
                        🔄 تحديث
                    </button>
                </div>
                {outbox === null ? (
                    <AdmError message="تعذّر تحميل صندوق الإيميل الصادر." onRetry={load} />
                ) : outbox.length === 0 ? (
                    <div className="text-center text-xs text-[var(--text-secondary)] py-6 border border-dashed border-[var(--border-color)] rounded-xl">
                        لا رسائل بريدٍ بعد — تظهر هنا عند أول رسالة تفعّل لها قناة «إيميل».
                    </div>
                ) : (
                    <div className="space-y-1.5">
                        {outbox.map((m) => {
                            const chip = STATUS_CHIP[m.status] ?? { label: m.status, cls: 'adm-chip-neutral' };
                            return (
                                <div key={m.id} className="flex items-center gap-2 border border-[var(--border-color)] rounded-xl px-3 py-2">
                                    <div className="flex-1 min-w-0">
                                        <div className="text-xs font-bold text-[var(--text-primary)] truncate">{m.subject}</div>
                                        <div className="text-[10px] text-[var(--gray-400)] truncate" dir="ltr">
                                            {m.to_email} — {new Date(m.created_at).toLocaleString('ar-SA-u-ca-gregory')}
                                        </div>
                                        {m.status === 'failed' && m.last_error && (
                                            <div className="text-[10px] text-red-600 truncate mt-0.5" dir="ltr">{m.last_error}</div>
                                        )}
                                    </div>
                                    <span className={`flex-shrink-0 text-[10px] font-extrabold border rounded-full px-2 py-1 ${chip.cls}`}>{chip.label}</span>
                                </div>
                            );
                        })}
                    </div>
                )}
            </section>

            {/* شريط الحفظ الثابت */}
            {dirty && (
                <div className="fixed bottom-20 inset-x-0 z-40 px-4 pointer-events-none">
                    <div className="max-w-2xl mx-auto pointer-events-auto bg-[var(--card-bg)] border border-indigo-200 shadow-2xl rounded-2xl p-3 flex items-center gap-3">
                        <div className="flex-1 text-xs font-bold text-[var(--text-primary)]">لديك تعديلات غير محفوظة</div>
                        <button
                            type="button"
                            onClick={load}
                            className="px-4 py-2.5 rounded-xl bg-[var(--gray-100)] text-xs font-bold text-[var(--text-secondary)]"
                        >
                            تراجع
                        </button>
                        <button
                            type="button"
                            onClick={handleSave}
                            disabled={saving}
                            className="adm-focusable px-6 py-2.5 text-xs font-extrabold disabled:opacity-50" style={{ background: 'var(--adm-accent)', color: '#ffffff', border: 'none', borderRadius: 'var(--adm-r-sm)' }}
                        >
                            {saving ? 'جاري الحفظ...' : '💾 حفظ الإعدادات'}
                        </button>
                    </div>
                </div>
            )}
        </div>
    );
};

export default AdminMessaging;
