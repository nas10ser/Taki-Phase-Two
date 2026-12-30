import React, { useState } from 'react';
import { useHistory } from 'react-router-dom';
import { useNotifBrowse } from '../hooks/useNotifBrowse';
import { useApp } from '../context/AppContext';
import Navbar from '../components/Navbar';
import LoadFailed from '../components/LoadFailed';
import BottomNav from '../components/BottomNav';
import SearchInput from '../components/SearchInput';
import PushOptIn from '../components/PushOptIn';
import { goRegister } from '../utils/returnTo';
import { notificationPath } from '../utils/notificationPath';
import { useOpenNotification } from '../hooks/useOpenNotification';
import { arCount, NOTICES } from '../utils/arPlural';

const Notifications: React.FC = () => {
    const history = useHistory();
    const {
        notifications,
        notifUnread,
        notifList,
        markNotifRead,
        markAllNotifsRead,
        language,
        user,
        loading,
        isAuthReady,
        customConfirm,
        customAlert,
    } = useApp();

    const isRTL = language === 'ar';
    // v14.26 — الصفحات من الخادم. الحالة العامة تبقى مصدر ما يصل لحظياً فقط.
    // v14.63 — البحث يُمرَّر إلى الخادم، فيبحث في الجدول كلّه لا في المعروض.
    // 🪤 كل الخطّافات قبل أي `return` مبكّر — أي خطّافٍ بعده يُسقط الصفحة عند
    //    أوّل تبديل بين فرعَي «جارٍ التحميل» و«الشاشة».
    const [q, setQ] = useState('');
    const [busyId, setBusyId] = useState<string | null>(null);
    const [wiping, setWiping] = useState(false);
    const feed = useNotifBrowse(user?.id, notifications, notifUnread, q, notifList);
    const opening = useOpenNotification(user?.id, markNotifRead);

    // Wait for the auth gate before deciding the visitor is a guest.
    // Without this check, a refresh on /notifications briefly shows the
    // "Please sign in" screen for ~1-2s while Supabase rehydrates the
    // session — even for fully-logged-in users.
    if (!isAuthReady || loading || (opening && user)) {
        return (
            <div style={{ padding: 'calc(var(--taki-safe-top) + 20px) 20px 20px', textAlign: 'center', direction: isRTL ? 'rtl' : 'ltr' }}>
                {isRTL ? 'جاري التحميل...' : 'Loading...'}
            </div>
        );
    }

    if (!user) {
        return (
            <div style={{ padding: 'calc(var(--taki-safe-top) + 40px) 40px 40px', textAlign: 'center', direction: isRTL ? 'rtl' : 'ltr' }}>
                <div style={{ fontSize: '3rem', marginBottom: 20 }}>🔒</div>
                <h2>{isRTL ? 'يرجى تسجيل الدخول' : 'Please Sign In'}</h2>
                <button 
                    onClick={() => goRegister(history)}
                    style={{
                        marginTop: 20, padding: '12px 24px', borderRadius: 12,
                        background: 'var(--primary)', color: 'white', border: 'none',
                        fontWeight: 900, cursor: 'pointer'
                    }}
                >
                    {isRTL ? 'تسجيل الدخول' : 'Sign In'}
                </button>
                <BottomNav />
            </div>
        );
    }

    const myNotifications = feed.rows, of = feed.searching ? feed.matched : feed.total;
    const unreadCount = feed.unread;

    // حذفٌ جملةً (v17.54): `null` من الخادم «تعذّر» لا «لا شيء ليُحذف».
    const wipe = async <T,>(work: () => Promise<T>): Promise<T> => { setWiping(true); try { return await work(); } finally { setWiping(false); } };
    const sayWiped = (n: number | null, none: string) => customAlert(
        n === null ? (isRTL ? '❌ تعذّر الحذف. تأكّد من الإنترنت ثم أعد المحاولة.' : '❌ Could not delete. Check your connection and try again.')
            : n === 0 ? none
                : isRTL ? `🗑 حُذف ${arCount(n, NOTICES)}.` : `🗑 Deleted ${n === 1 ? 'one notification' : `${n} notifications`}.`);
    const removeRead = async () => {
        const ok = await customConfirm(isRTL
            ? 'حذف كل الإشعارات المقروءة؟ لا يمكن التراجع.'
            : 'Delete every notification you have already read? This cannot be undone.');
        if (ok) await sayWiped(await wipe(() => feed.removeMany()), isRTL ? 'لا يوجد إشعارٌ مقروء ليُحذف.' : 'There is nothing read to delete.');
    };
    const removeAll = async () => {
        const none = isRTL ? 'لا توجد إشعارات لتُحذف.' : 'There is nothing to delete.';
        const now = await wipe(feed.latest);
        if (!now || !now.total) { await sayWiped(now ? 0 : null, none); return; }
        const ok = await customConfirm(isRTL
            ? `حذف كل إشعاراتك (${now.total})؟${now.unread ? ` منها ما لم تقرأه (${now.unread}).` : ''} لا يمكن التراجع. وطلباتك تبقى كما هي.`
            : `Delete all your notifications (${now.total})?${now.unread ? ` Unread ones too (${now.unread}).` : ''} This cannot be undone. Your orders stay as they are.`);
        if (ok) await sayWiped(await wipe(() => feed.removeMany(now.upTo)), none);
    };

    return (
        <div className="page-content" style={{ background: 'var(--body-bg)', minHeight: '100vh', paddingBottom: 100, direction: isRTL ? 'rtl' : 'ltr' }}>
            <Navbar />
            
            <div style={{ padding: '20px 16px' }}>
                {/* v17.39 — الطريقُ الدائم إلى إشعارات الجهاز لمن لم يأذن بعد (وتختفي بعد الإذن). */}
                <PushOptIn place="inbox" />
                <div style={{ background: 'var(--card-bg)', border: '1px solid var(--border-color)', borderRadius: 24, padding: 20, boxShadow: 'var(--shadow-sm)' }}>
                    <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 12, marginBottom: 20, flexWrap: 'wrap' }}>
                        <h1 style={{ fontSize: '1.5rem', fontWeight: 900, margin: 0, display: 'flex', alignItems: 'center', gap: 12 }}>
                            📬 {isRTL ? 'الإشعارات' : 'Notifications'}
                            {/* قبل أوّل جوابٍ (أو تعذّر): العددُ غيرُ معروف، وليس صفراً ولا ما على الجهاز. */}
                            {feed.known && <span style={{ fontSize: '0.9rem', fontWeight: 700, color: 'var(--text-secondary)', background: 'var(--gray-100)', padding: '4px 12px', borderRadius: 20 }}>
                                {feed.searching && feed.matched !== null
                                    ? (isRTL ? `${feed.matched} من ${feed.total}` : `${feed.matched} of ${feed.total}`)
                                    : feed.total}
                            </span>}
                        </h1>
                        {unreadCount > 0 && (
                            <button
                                onClick={() => { markAllNotifsRead(); feed.seen(); }}
                                style={{
                                    display: 'inline-flex', alignItems: 'center', gap: 6,
                                    background: 'var(--primary)', color: '#fff', border: 'none',
                                    padding: '8px 14px', borderRadius: 14, fontWeight: 800,
                                    fontSize: '0.85rem', cursor: 'pointer', boxShadow: 'var(--shadow-sm)'
                                }}
                            >
                                ✓✓ {isRTL ? `قراءة الكل (${unreadCount})` : `Mark all read (${unreadCount})`}
                            </button>
                        )}
                    </div>

                    {/* v14.63 — بحثٌ يمرّ بالخادم + حذفٌ لما قُرئ. كان لا بحث ولا حذف. */}
                    <div style={{ display: 'flex', gap: 8, marginBottom: 16, flexWrap: 'wrap' }}>
                        <SearchInput
                            value={q}
                            onChange={setQ}
                            aria-label={isRTL ? 'ابحث في إشعاراتك' : 'Search your notifications'}
                            placeholder={isRTL ? '🔍 ابحث في إشعاراتك…' : '🔍 Search your notifications…'}
                            style={{
                                flex: 1, minWidth: 180, padding: '11px 14px', borderRadius: 14,
                                border: '1.5px solid var(--border-color)', background: 'var(--body-bg)',
                                color: 'var(--text-primary)', fontWeight: 700, fontSize: '0.85rem',
                            }}
                        />
                        {feed.total > 0 && (
                            <div style={{ display: 'flex', gap: 8, flex: '1 1 auto' }}>
                                {[
                                    { label: isRTL ? 'حذف المقروء' : 'Delete read', go: removeRead, red: false },
                                    // أثناء البحث يحذف أكثرَ ممّا تعرضه الشاشة — فلا يُعرض.
                                    ...(feed.searching ? [] : [{ label: isRTL ? 'حذف الكل' : 'Delete all', go: removeAll, red: true }]),
                                ].map(b => (
                                    <button
                                        key={b.label}
                                        onClick={b.go}
                                        disabled={wiping}
                                        style={{
                                            flex: 1, padding: '11px 14px', borderRadius: 14, cursor: wiping ? 'default' : 'pointer', whiteSpace: 'nowrap',
                                            border: '1.5px solid var(--border-color)', background: 'var(--card-bg)',
                                            color: b.red ? 'var(--danger)' : 'var(--text-secondary)', fontWeight: 800, fontSize: '0.8rem', opacity: wiping ? 0.5 : 1,
                                        }}
                                    >🗑 {b.label}</button>
                                ))}
                            </div>
                        )}
                    </div>

                    {feed.failed && <LoadFailed isRTL={isRTL} what={{ ar: 'إشعاراتك', en: 'your notifications' }} busy={feed.busy} onRetry={feed.reload} />}

                    {myNotifications.length > 0 ? (
                        <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
                            {myNotifications.map(n => {
                                const dest = notificationPath(n, user.id);

                                const isHighPriority = !n.isRead && (
                                    n.type === 'follow' || 
                                    n.metadata?.followerId ||
                                    n.title.ar.includes('حجز جديد') || 
                                    n.title.en.includes('New Booking') || 
                                    n.title.ar.includes('تفاصيل') || 
                                    n.title.en.includes('Prep') ||
                                    n.title.ar.includes('متابع') ||
                                    n.title.en.includes('Follow')
                                );

                                return (
                                    <div key={n.id} style={{ display: 'flex', alignItems: 'stretch', gap: 8 }}>
                                    <button
                                        onClick={() => {
                                            if (!n.isRead) { markNotifRead(n.id); feed.seen(n.id); }
                                            if (dest) history.push(dest);
                                        }}
                                        style={{ flex: 1, minWidth: 0,
                                            textAlign: isRTL ? 'right' : 'left',
                                            background: n.isRead ? 'var(--card-bg)' : isHighPriority ? 'var(--danger-light)' : 'var(--notif-unread-bg)',
                                            border: n.isRead ? '1px solid var(--border-color)' : `1.5px solid ${isHighPriority ? 'var(--danger)' : 'var(--accent)'}`,
                                            padding: '16px 18px',
                                            borderRadius: 20,
                                            cursor: dest ? 'pointer' : 'default',
                                            display: 'flex', 
                                            flexDirection: 'column', 
                                            gap: 6,
                                            width: '100%',
                                            position: 'relative',
                                            transition: 'all 0.2s ease',
                                            boxShadow: !n.isRead ? '0 4px 12px var(--accent-glow)' : 'none',
                                            transform: !n.isRead ? 'scale(1.01)' : 'scale(1)'
                                        }}
                                    >
                                        <div style={{ display: 'flex', alignItems: 'center', gap: 10, fontWeight: 900, color: 'var(--text-primary)', fontSize: '1rem' }}>
                                            {!n.isRead && <span style={{ width: 10, height: 10, borderRadius: '50%', background: '#ef4444', display: 'inline-block', flexShrink: 0 }} />}
                                            {isRTL ? n.title.ar : n.title.en}
                                        </div>
                                        <div style={{ fontSize: '0.9rem', color: 'var(--text-secondary)', lineHeight: 1.5, fontWeight: 500 }}>
                                            {isRTL ? n.body.ar : n.body.en}
                                        </div>
                                        <div style={{ fontSize: '0.75rem', color: 'var(--text-muted)', fontWeight: 800, marginTop: 4, display: 'flex', justifyContent: 'flex-end' }}>
                                            {/* 🪤 `ar-SA` وحدها تُخرج التاريخ هجرياً — `-u-ca-gregory` إلزامية. */}
                                            {new Date(n.createdAt).toLocaleString(isRTL ? 'ar-SA-u-ca-gregory' : 'en-US', { dateStyle: 'short', timeStyle: 'short' })}
                                        </div>
                                    </button>
                                    <button
                                        onClick={async () => {
                                            setBusyId(n.id);
                                            const ok = await feed.remove(n);
                                            setBusyId(null);
                                            if (!ok) await customAlert(isRTL ? '❌ تعذّر حذف الإشعار. تأكّد من الإنترنت ثم أعد المحاولة.' : '❌ Could not delete that notification. Check your connection and try again.');
                                        }}
                                        disabled={busyId === n.id}
                                        aria-label={isRTL ? 'حذف هذا الإشعار' : 'Delete this notification'}
                                        style={{
                                            flexShrink: 0, width: 44, borderRadius: 16, cursor: 'pointer',
                                            border: '1px solid var(--border-color)', background: 'var(--card-bg)',
                                            color: 'var(--danger)', fontSize: '0.95rem', fontWeight: 900,
                                            opacity: busyId === n.id ? 0.5 : 1,
                                        }}
                                    >🗑</button>
                                    </div>
                                );
                            })}
                            {feed.hasMore && (
                                <button
                                    onClick={feed.loadMore}
                                    disabled={feed.busy}
                                    style={{
                                        marginTop: 6, padding: '13px 0', width: '100%',
                                        background: 'var(--card-bg)', color: 'var(--text-primary)',
                                        border: '1.5px solid var(--border-color)', borderRadius: 16,
                                        fontWeight: 900, fontSize: '0.85rem',
                                        cursor: feed.busy ? 'default' : 'pointer', opacity: feed.busy ? 0.6 : 1,
                                    }}
                                >
                                    {feed.busy
                                        ? (isRTL ? 'جارٍ التحميل…' : 'Loading…')
                                        : (isRTL
                                            ? `عرض المزيد — ظهر ${myNotifications.length}${of === null ? '' : ` من ${of}`}`
                                            : `Show more — ${myNotifications.length}${of === null ? '' : ` of ${of}`}`)}
                                </button>
                            )}
                            {feed.whole && !feed.searching && feed.total > 40 && (
                                <div style={{ textAlign: 'center', padding: '10px 0', fontSize: '0.75rem', fontWeight: 800, color: 'var(--text-muted)' }}>
                                    {isRTL ? `— هذه كل إشعاراتك (${feed.total}) —` : `— that is all (${feed.total}) —`}
                                </div>
                            )}
                        </div>
                    ) : feed.failed ? null : feed.busy ? (
                        <div style={{ textAlign: 'center', padding: '60px 20px', color: 'var(--text-muted)', fontWeight: 800 }}>
                            {isRTL ? 'جارٍ تحميل إشعاراتك…' : 'Loading your notifications…'}
                        </div>
                    ) : (
                        <div style={{ textAlign: 'center', padding: '60px 20px', color: 'var(--text-muted)' }}>
                            <div style={{ fontSize: '4rem', marginBottom: 20 }}>{feed.searching ? '🔍' : '📭'}</div>
                            {feed.searching ? (
                                <>
                                    <h3 style={{ fontWeight: 800 }}>{isRTL ? 'لا إشعار يطابق بحثك' : 'No notification matches your search'}</h3>
                                    <button
                                        onClick={() => setQ('')}
                                        style={{
                                            marginTop: 14, padding: '10px 18px', borderRadius: 14, cursor: 'pointer',
                                            border: 'none', background: 'var(--primary)', color: '#fff', fontWeight: 900, fontSize: '0.85rem',
                                        }}
                                    >{isRTL ? 'مسح البحث' : 'Clear search'}</button>
                                </>
                            ) : (
                                <>
                                    <h3 style={{ fontWeight: 800 }}>{isRTL ? 'لا توجد إشعارات حالياً' : 'No notifications yet'}</h3>
                                    <p style={{ fontSize: '0.9rem', marginTop: 10 }}>{isRTL ? 'سنقوم بتنبيهك عند توفر عروض جديدة تهمك' : 'We will notify you when relevant new deals arrive'}</p>
                                </>
                            )}
                        </div>
                    )}
                </div>
            </div>

            <BottomNav />
        </div>
    );
};

export default Notifications;
