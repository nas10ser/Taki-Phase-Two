/**
 * CommandPalette — Cmd/Ctrl+K admin spotlight
 *
 * Type anything: a page name, a buyer's name/phone, a seller's shop,
 * or an action like "إضافة بانر" — and jump straight to it. This is
 * the discoverability layer for a non-technical admin who otherwise
 * has to remember which tab holds which feature.
 *
 * Keyboard: ArrowUp/Down to move, Enter to open, Esc to dismiss.
 * Mouse: hover to highlight, click to open.
 */

import React, { useState, useEffect, useRef, useMemo } from 'react';
import { useApp } from '../../context/AppContext';
import type { AdminPermission } from '../../services/authService';
import { useHistory } from 'react-router-dom';
import { adminService, AdminUserRow } from '../../services/adminService';
import { useAdminRecents, RecentEntity } from '../../hooks/useAdminRecents';
import { ADMIN_TABS, ADMIN_GROUP_BY_ID, AdminTabId } from '../../data/adminNav';

/**
 * 🪤 v14.89 — كان هذا النوع يُعدّد التبويبات يدوياً، وكانت القائمة أدناه
 * تكتب أسماءها مرّةً ثانية بعد `AdminDashboard` — فانحرفا فعلاً («المشترون»
 * هناك / «إدارة المشترين» هنا). المصدر الآن `src/data/adminNav.ts` وحده.
 */
export type AdminTab = AdminTabId;

interface CommandPaletteProps {
    open: boolean;
    onClose: () => void;
    onNavigate: (tab: AdminTab) => void;
    onQuickAction?: (id: string) => void;
}

type NavCommand = {
    kind: 'nav';
    id: string;
    label: string;
    icon: string;
    keywords: string;
    tab: AdminTab;
    /** سطر الفائدة من الكتالوج — يُعرض تحت الاسم فيعرف القارئ ما يفتحه. */
    subtitle?: string;
    /** v14.38 — الصلاحية اللازمة لرؤية هذه الوجهة. */
    perm?: AdminPermission;
};
type ActionCommand = {
    kind: 'action';
    id: string;
    label: string;
    icon: string;
    keywords: string;
    subtitle?: string;
    run: () => void;
    /** تلزم كلُّها: الشاشةُ التي يفتحها الإجراء، ثمّ الإجراءُ نفسُه. */
    perm?: AdminPermission[];
};
type UserCommand = {
    kind: 'user';
    id: string;
    user: AdminUserRow;
};
type RecentCommand = {
    kind: 'recent';
    id: string;
    recent: RecentEntity;
};
type Item = NavCommand | ActionCommand | UserCommand | RecentCommand;


/**
 * جسرُ النيّة إلى الشاشة الوجهة.
 * 🪤 كان هذا يمرّ عبر خاصّية `onQuickAction` — و`AdminDashboard` لا يمرّرها
 *    إطلاقاً. فالوعد المكتوب في اللوحة («يفتح البانرات ← بانر جديد») كان
 *    ينقل إلى الشاشة ولا يفتح النموذج: وعدٌ في الواجهة بلا كودٍ ينفّذه.
 *    والشاشة الوجهة تقرأ المفتاح نفسه من `sessionStorage` وتمسحه بعد قراءته
 *    (نيّةٌ لمرّةٍ واحدة)، فالكتابة هنا مباشرةً تُغلق الحلقة بلا وسيط.
 */
function setQuickIntent(id: string): void {
    try { sessionStorage.setItem('taki:admin:quick_action', id); } catch { /* تخزينٌ محجوب */ }
}

export const CommandPalette: React.FC<CommandPaletteProps> = ({
    open,
    onClose,
    onNavigate,
    onQuickAction,
}) => {
    const [query, setQuery] = useState('');
    const [userMatches, setUserMatches] = useState<AdminUserRow[]>([]);
    const [selectedIdx, setSelectedIdx] = useState(0);
    const [searching, setSearching] = useState(false);
    const [searchFailed, setSearchFailed] = useState(false);
    const history = useHistory();
    const inputRef = useRef<HTMLInputElement>(null);
    const listRef = useRef<HTMLDivElement>(null);
    const { recents } = useAdminRecents();
    const { hasPermission } = useApp();
    // المشتري يُفتح في شاشة «المشترون»، والتاجرُ في صفحة متجره.
    const mayBuyers = hasPermission('tab_buyers');
    const maySellers = mayBuyers || hasPermission('tab_sellers');

    // Static nav + action commands. Memoized so identity is stable for
    // dependency arrays.
    // v14.89 — الوجهات تُبنى من كتالوج التنقّل: اسمٌ واحد وسطرُ فائدةٍ واحد
    // وصلاحيةٌ واحدة لكل شاشة، يقرؤها الشريط وهذه اللوحة معاً.
    const navCommands: NavCommand[] = useMemo(
        () => ADMIN_TABS.map((t) => ({
            kind: 'nav' as const,
            id: `nav-${t.id}`,
            perm: t.permission as AdminPermission,
            label: t.label,
            icon: t.icon,
            // مجموعةُ الشاشة وسطرُ فائدتها يدخلان البحث: من يكتب «فاتورة»
            // أو «مال» يجد «المدفوعات» ولو لم يتذكّر اسمها.
            keywords: `${t.keywords} ${ADMIN_GROUP_BY_ID[t.group]?.label ?? ''} ${t.hint}`,
            tab: t.id,
            subtitle: t.hint,
        })),
        []
    );

    const actionCommands: ActionCommand[] = useMemo(() => [
        {
            kind: 'action', id: 'act-new-banner', icon: '🖼️',
            label: 'إضافة بانر إعلاني',
            perm: ['tab_tools', 'action_manage_banners'],
            subtitle: 'يفتح أدوات الإدارة → بانر جديد',
            keywords: 'banner add new بانر اضافة جديد اعلان',
            run: () => { setQuickIntent('new-banner'); onQuickAction?.('new-banner'); onNavigate('tools'); onClose(); },
        },
        {
            kind: 'action', id: 'act-new-campaign', icon: '📢',
            label: 'إنشاء حملة ترويجية',
            perm: ['tab_tools', 'action_manage_campaigns'],
            subtitle: 'يفتح أدوات الإدارة → حملة جديدة',
            keywords: 'campaign promotion new حملة ترويج جديد اعلان',
            run: () => { setQuickIntent('new-campaign'); onQuickAction?.('new-campaign'); onNavigate('tools'); onClose(); },
        },
        {
            kind: 'action', id: 'act-view-reports', icon: '🚩',
            label: 'البلاغات المفتوحة',
            perm: ['tab_reports'],
            subtitle: 'انتقل لتاب البلاغات لمراجعتها',
            keywords: 'open reports complaints بلاغ مفتوح شكوى',
            run: () => { onNavigate('reports'); onClose(); },
        },
        {
            kind: 'action', id: 'act-live-stats', icon: '⚡',
            label: 'الإحصائيات اللحظية',
            perm: ['tab_analytics'],
            subtitle: 'انتقل لتاب التحليلات',
            keywords: 'live stats real-time إحصائيات لحظية حية',
            run: () => { onNavigate('analytics'); onClose(); },
        },
        {
            kind: 'action', id: 'act-home', icon: '🏠',
            label: 'الخروج من لوحة الأدمن',
            subtitle: 'العودة للصفحة الرئيسية للتطبيق',
            keywords: 'exit home back خروج رجوع',
            run: () => { history.push('/'); onClose(); },
        },
    ], [onNavigate, onQuickAction, onClose, history]);

    // Reset state every time the palette opens.
    useEffect(() => {
        if (open) {
            setQuery('');
            setSelectedIdx(0);
            setUserMatches([]);
            window.setTimeout(() => inputRef.current?.focus(), 50);
        }
    }, [open]);

    // Debounced user search (buyers + sellers). Triggers at 2+ chars to
    // avoid hammering the RPC on every keystroke.
    useEffect(() => {
        setSearchFailed(false);
        if (!open || query.trim().length < 2 || !maySellers) {
            setUserMatches([]);
            return;
        }
        let alive = true;
        setSearching(true);
        const t = window.setTimeout(async () => {
            try {
                const [buyers, sellers] = await Promise.all([
                    mayBuyers ? adminService.searchUsers(query, 'buyer', 4, 0) : [],
                    adminService.searchUsers(query, 'seller', 4, 0),
                ]);
                if (!alive) return;
                setUserMatches([...(sellers ?? []), ...(buyers ?? [])]);
                setSearchFailed(!sellers || !buyers);
            } finally {
                if (alive) setSearching(false);
            }
        }, 250);
        return () => { alive = false; window.clearTimeout(t); };
    }, [query, open, mayBuyers, maySellers]);

    // Filtered nav/action by query.
    const q = query.trim().toLowerCase();
    const matchesQ = (c: NavCommand | ActionCommand) =>
        !q || c.label.toLowerCase().includes(q) || c.keywords.toLowerCase().includes(q);
    // v14.38 — 🪤 كانت لوحة الأوامر تعرض **كل** الوجهات الثلاث عشرة لأي أدمن
    // مهما كانت صلاحياته: أدمن بصلاحية «الرئيسية» وحدها يضغط ⌘K فيرى «الزكاة
    // والضريبة» و«فواتير الموقع» و«إدارة البائعين» — عكس ما تَعِد به لوحة
    // الصلاحيات تماماً («كل مسؤول يرى فقط التبويبات والأزرار المسموح بها له»).
    // الإخفاء هنا لا التعطيل، مطابقةً لنهج التبويبات.
    const allowed = (c: { perm?: AdminPermission | AdminPermission[] }) => !c.perm || [c.perm].flat().every((p) => hasPermission(p));
    const filteredNav = navCommands.filter(c => allowed(c) && matchesQ(c));
    const filteredActions = actionCommands.filter(c => allowed(c) && matchesQ(c));

    // Recents only show when the input is empty — once typing starts,
    // the search results take over so the list isn't cluttered.
    const showRecents = !q && recents.length > 0;

    // Flat ordered list (used for keyboard nav).
    const items: Item[] = useMemo(() => {
        const out: Item[] = [];
        if (showRecents) {
            recents.forEach((r) => out.push({ kind: 'recent', id: r.id, recent: r }));
        }
        filteredNav.forEach((c) => out.push(c));
        filteredActions.forEach((c) => out.push(c));
        userMatches.forEach((u) => out.push({ kind: 'user', id: u.id, user: u }));
        return out;
    }, [filteredNav, filteredActions, userMatches, showRecents, recents]);

    // Reset highlight when results change.
    useEffect(() => {
        setSelectedIdx(0);
    }, [query, userMatches.length]);

    const runItem = (it: Item) => {
        if (it.kind === 'nav') {
            onNavigate(it.tab);
            onClose();
        } else if (it.kind === 'action') {
            it.run();
        } else if (it.kind === 'user') {
            const u = it.user;
            if (u.user_type === 'seller') {
                history.push(`/store/${u.id}`);
            } else {
                history.push(`/admin?tab=buyers&q=${encodeURIComponent(u.name ?? u.id)}`);
            }
            onClose();
        } else if (it.kind === 'recent') {
            const r = it.recent;
            if (r.type === 'seller') {
                history.push(`/store/${r.id}`);
            } else {
                history.push(`/admin?tab=buyers&q=${encodeURIComponent(r.name)}`);
            }
            onClose();
        }
    };

    // Global keyboard handler (only mounted while palette is open).
    useEffect(() => {
        if (!open) return;
        const handler = (e: KeyboardEvent) => {
            if (e.key === 'Escape') {
                e.preventDefault();
                onClose();
                return;
            }
            if (e.key === 'ArrowDown') {
                e.preventDefault();
                setSelectedIdx((i) => Math.min(i + 1, Math.max(items.length - 1, 0)));
            } else if (e.key === 'ArrowUp') {
                e.preventDefault();
                setSelectedIdx((i) => Math.max(i - 1, 0));
            } else if (e.key === 'Enter') {
                e.preventDefault();
                const it = items[selectedIdx];
                if (it) runItem(it);
            }
        };
        window.addEventListener('keydown', handler);
        return () => window.removeEventListener('keydown', handler);
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [open, items, selectedIdx]);

    // Scroll the highlighted row into view.
    useEffect(() => {
        if (!open || !listRef.current) return;
        const el = listRef.current.querySelector<HTMLElement>(`[data-cmd-idx="${selectedIdx}"]`);
        if (el) el.scrollIntoView({ block: 'nearest' });
    }, [selectedIdx, open]);

    if (!open) return null;

    let runningIdx = -1;
    const recentStart = runningIdx + 1;
    if (showRecents) runningIdx += recents.length;
    const navStart = runningIdx + 1;
    runningIdx += filteredNav.length;
    const actionStart = runningIdx + 1;
    runningIdx += filteredActions.length;
    const userStart = runningIdx + 1;

    return (
        <div
            className="fixed inset-0 bg-black/50 backdrop-blur-md z-[5000] flex items-start justify-center px-4 animate-fade-in"
            // v17.30 — عُشرُ الشاشة كما كان، ولا أقلَّ من الحافّة الآمنة وفجوةٍ تحتها.
            style={{ paddingTop: 'max(10vh, calc(var(--taki-safe-top) + 12px))' }}
            onClick={onClose}
        >
            <div
                className="bg-[var(--card-bg)] rounded-3xl shadow-2xl w-full max-w-2xl overflow-hidden border border-[var(--border-color)]"
                onClick={(e) => e.stopPropagation()}
                dir="rtl"
                role="dialog"
                aria-label="بحث سريع"
            >
                {/* Search input */}
                <div className="p-4 border-b border-[var(--border-color)] flex items-center gap-3">
                    <span className="text-2xl" aria-hidden>🔎</span>
                    <input
                        ref={inputRef}
                        type="text"
                        placeholder={mayBuyers ? 'اكتب أي شيء... صفحة، تاجر، مشتري، إجراء' : maySellers ? 'اكتب أي شيء... صفحة، تاجر، إجراء' : 'اكتب أي شيء... صفحة، إجراء'}
                        value={query}
                        onChange={(e) => setQuery(e.target.value)}
                        className="flex-1 bg-transparent outline-none text-base font-bold text-[var(--text-primary)] placeholder:text-[var(--gray-400)]"
                        autoComplete="off"
                        spellCheck={false}
                    />
                    {searching && (
                        <span className="text-xs text-[var(--text-secondary)] font-bold">يبحث...</span>
                    )}
                    <kbd className="text-[10px] font-bold text-[var(--gray-400)] bg-[var(--gray-100)] px-2 py-1 rounded-md">
                        Esc
                    </kbd>
                </div>

                {/* Results */}
                <div
                    ref={listRef}
                    className="max-h-[60vh] overflow-y-auto p-2 space-y-1"
                >
                    {q && searchFailed && items.length > 0 && (
                        <div role="status" className="px-3 py-2 text-[11px] text-[var(--gray-500)] font-bold">
                            تعذّر البحث في بعض الحسابات، فقد تنقص النتائج. أعد المحاولة بعد قليل.
                        </div>
                    )}
                    {items.length === 0 ? (
                        <div className="text-center py-14 text-sm text-[var(--gray-400)] font-bold">
                            {q && searchFailed ? 'تعذّر البحث في الحسابات. أعد المحاولة بعد قليل.' : q ? `لا نتائج لـ "${query}"` : 'ابدأ بالكتابة للبحث...'}
                        </div>
                    ) : (
                        <>
                            {showRecents && (
                                <>
                                    <CategoryHeader label="آخر ما فتحت" />
                                    {recents.map((r, i) => {
                                        const idx = recentStart + i;
                                        const active = idx === selectedIdx;
                                        const isSeller = r.type === 'seller';
                                        return (
                                            <CommandRow
                                                key={`recent-${r.id}`}
                                                idx={idx}
                                                active={active}
                                                icon="🕒"
                                                title={r.shop ?? r.name}
                                                subtitle={r.phone ?? (isSeller ? 'تاجر' : 'مشتري')}
                                                subtitleLtr={!!r.phone}
                                                badge={isSeller ? 'تاجر' : 'مشتري'}
                                                onHover={() => setSelectedIdx(idx)}
                                                onSelect={() => runItem({ kind: 'recent', id: r.id, recent: r })}
                                            />
                                        );
                                    })}
                                </>
                            )}

                            {filteredNav.length > 0 && (
                                <CategoryHeader label="الشاشات" />
                            )}
                            {filteredNav.map((c, i) => {
                                const idx = navStart + i;
                                const active = idx === selectedIdx;
                                return (
                                    <CommandRow
                                        key={c.id}
                                        idx={idx}
                                        active={active}
                                        icon={c.icon}
                                        title={c.label}
                                        subtitle={c.subtitle}
                                        onHover={() => setSelectedIdx(idx)}
                                        onSelect={() => runItem(c)}
                                    />
                                );
                            })}

                            {filteredActions.length > 0 && (
                                <CategoryHeader label="إجراءات سريعة" />
                            )}
                            {filteredActions.map((c, i) => {
                                const idx = actionStart + i;
                                const active = idx === selectedIdx;
                                return (
                                    <CommandRow
                                        key={c.id}
                                        idx={idx}
                                        active={active}
                                        icon={c.icon}
                                        title={c.label}
                                        subtitle={c.subtitle}
                                        onHover={() => setSelectedIdx(idx)}
                                        onSelect={() => runItem(c)}
                                    />
                                );
                            })}

                            {userMatches.length > 0 && (
                                <CategoryHeader label="المستخدمون" />
                            )}
                            {userMatches.map((u, i) => {
                                const idx = userStart + i;
                                const active = idx === selectedIdx;
                                const isSeller = u.user_type === 'seller';
                                return (
                                    <CommandRow
                                        key={u.id}
                                        idx={idx}
                                        active={active}
                                        icon={isSeller ? '🏪' : '🛒'}
                                        title={u.shop ?? u.name ?? '—'}
                                        subtitle={u.phone ?? u.email ?? '—'}
                                        subtitleLtr
                                        badge={isSeller ? 'تاجر' : 'مشتري'}
                                        onHover={() => setSelectedIdx(idx)}
                                        onSelect={() => runItem({ kind: 'user', id: u.id, user: u })}
                                    />
                                );
                            })}
                        </>
                    )}
                </div>

                {/* Footer hints */}
                <div className="px-4 py-2.5 border-t border-[var(--border-color)] flex items-center justify-between gap-3 text-[10px] text-[var(--text-secondary)] font-bold bg-[var(--body-bg)]">
                    <div className="flex items-center gap-3">
                        <span className="flex items-center gap-1">
                            <kbd className="bg-[var(--card-bg)] border border-[var(--border-color)] rounded px-1.5 py-0.5">↑</kbd>
                            <kbd className="bg-[var(--card-bg)] border border-[var(--border-color)] rounded px-1.5 py-0.5">↓</kbd>
                            تنقل
                        </span>
                        <span className="flex items-center gap-1">
                            <kbd className="bg-[var(--card-bg)] border border-[var(--border-color)] rounded px-1.5 py-0.5">↵</kbd>
                            فتح
                        </span>
                        <span className="flex items-center gap-1">
                            <kbd className="bg-[var(--card-bg)] border border-[var(--border-color)] rounded px-1.5 py-0.5">Esc</kbd>
                            خروج
                        </span>
                    </div>
                    <span className="opacity-70">⌘K للفتح في أي وقت</span>
                </div>
            </div>
        </div>
    );
};

// ============================================================
// Subcomponents
// ============================================================

const CategoryHeader: React.FC<{ label: string }> = ({ label }) => (
    <div
        className="px-3 pt-3 pb-1 font-bold tracking-wide"
        style={{ fontSize: '.64rem', color: 'var(--adm-fg-3)', letterSpacing: '.08em' }}
    >
        {label}
    </div>
);

/**
 * 🪤 v14.89 — كانت هنا أربعةُ ألوانٍ **فاتحةٍ ثابتة** (`bg-emerald-50` …)
 * لتمييز نوع الصفّ داخل قائمةٍ واحدة: لا تتبع الوضع الداكن إطلاقاً (نصٌّ
 * فاتحٌ على خلفيةٍ فاتحة ليلاً)، وأربعةُ ألوانٍ في قائمةٍ واحدة تمييزٌ لا
 * يقرؤه أحد. الصفُّ المحدَّد الآن **واحدٌ** بلون الهوية، والنوع يقوله
 * عنوانُ فئته فوقه.
 */
const ROW_ACTIVE: React.CSSProperties = {
    background: 'var(--adm-accent-weak)',
    color: 'var(--adm-fg)',
};
const ROW_IDLE: React.CSSProperties = {
    background: 'transparent',
    color: 'var(--adm-fg)',
};

interface CommandRowProps {
    idx: number;
    active: boolean;
    icon: string;
    title: string;
    subtitle?: string;
    subtitleLtr?: boolean;
    badge?: string;
    onHover: () => void;
    onSelect: () => void;
}

const CommandRow: React.FC<CommandRowProps> = ({
    idx,
    active,
    icon,
    title,
    subtitle,
    subtitleLtr,
    badge,
    onHover,
    onSelect,
}) => (
    <button
        type="button"
        data-cmd-idx={idx}
        onClick={onSelect}
        onMouseEnter={onHover}
        className="w-full text-right px-3 py-2.5 flex items-center gap-3 transition-colors adm-focusable"
        style={{ ...(active ? ROW_ACTIVE : ROW_IDLE), borderRadius: 'var(--adm-r-sm)' }}
    >
        <span className="text-xl flex-shrink-0">{icon}</span>
        <div className="flex-1 min-w-0 text-right">
            <div className="font-bold text-sm truncate">{title}</div>
            {subtitle && (
                <div
                    className={`text-xs ${
                        active ? 'opacity-80' : 'text-[var(--text-secondary)]'
                    } truncate`}
                    dir={subtitleLtr ? 'ltr' : 'rtl'}
                >
                    {subtitle}
                </div>
            )}
        </div>
        {badge && (
            <span className="text-[10px] font-bold uppercase tracking-wide text-[var(--gray-400)] flex-shrink-0">
                {badge}
            </span>
        )}
        {active && (
            <span className="text-[10px] font-bold opacity-80 flex-shrink-0">↵</span>
        )}
    </button>
);

export default CommandPalette;
