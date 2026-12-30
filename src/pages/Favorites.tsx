import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { useHistory } from 'react-router-dom';
import { useApp } from '../context/AppContext';
import SearchField from '../components/SearchField';
import useListSearch from '../hooks/useListSearch';
import { createT, isDealExpiredByTime } from '../utils/helpers';
import { Deal } from '../data/mock';
import DealCard from '../components/DealCard';
import LoadFailed from '../components/LoadFailed';
import { dealRepository } from '../repositories/dealRepository';
import { userRepository } from '../repositories/userRepository';
import { hasStoredSession } from '../services/supabaseClient';
import BottomNav from '../components/BottomNav';
import { useBandSurface } from '../utils/statusBand';

/**
 * Favorites — «المفضلة» (v14.63)
 * ═══════════════════════════════════════════════════════════════════════════
 * قبلها: عنصر «❤️ المفضلة» في القائمة الجانبية كان يفتح **صفحة الحساب**
 * (إعدادات التنبيهات)، والخاصّية كلها ميتة: جدولٌ في القاعدة، ودالةٌ في
 * السياق، ومفتاحٌ في الإعدادات — بلا زرٍّ واحد في المنصّة يضيف عرضاً.
 *
 * 🪤 و`deals` في السياق **نافذةٌ مرقّمة** لا كل العروض: ترشيحُ المصفوفة وحده
 * يُخفي أي مفضلةٍ خارج النافذة. فنجلب المعرّفات صراحةً ونُدخلها في السياق —
 * نفس نمط صفحة المتجر والروابط المباشرة.
 */
const Favorites: React.FC = () => {
    const history = useHistory();
    const bandRef = useBandSurface();   // v17.30 — لوحُ شريط الحالة يرسم طلاءَ الرأس
    const { favorites, favoritesState, retryFavorites, deals, language, takeDeals, user, isAuthReady } = useApp();
    const isRTL = language === 'ar';
    const t = createT(isRTL);

    // ⚠️ كل الخطّافات قبل أي `return` مبكّر — فخٌّ موثَّق أسقط الشجرة من قبل.
    // ما سُئل الخادمُ عنه: قبله لا يُقال عن محفوظٍ «حذفه أصحابه»، ولا في رسمةٍ واحدة.
    const [asked, setAsked] = useState<{ ids: string[]; failed: boolean }>({ ids: [], failed: false });
    const [again, setAgain] = useState(0);
    useEffect(() => {
        if (!favorites.length) return;
        let alive = true;
        void dealRepository.getByIds(favorites).then(answer => {
            if (!alive) return;
            if (answer.ok || answer.deals.length) takeDeals(answer, d => favorites.includes(d.id));   // ما وصل يُعرض، ولو تعذّر بعضُه
            setAsked({ ids: favorites, failed: !answer.ok });
        });
        return () => { alive = false; };
    }, [favorites, takeDeals, again]);
    const failed = asked.failed && favorites.length > 0;

    /**
     * جلستُه محفوظةٌ ولم تتجدّد بعد (غاب أكثر من ساعةٍ والشبكةُ بطيئةٌ أو منقطعة): مسجّلٌ ولا يُعرف من هو. فلا يُقال له
     * «لم تحفظ أي عرض» ولا «سجّل دخولك»؛ يُنتظر، وما طال أو كان بلا إنترنت «تعذّر».
     */
    const entering = !user && hasStoredSession();
    const [late, setLate] = useState(false);
    useEffect(() => {
        if (!entering) return;
        setLate(false);
        const timer = setTimeout(() => setLate(true), navigator.onLine === false ? 2_500 : 15_000);
        return () => clearTimeout(timer);
    }, [entering, again]);
    /** يُعيد المحاولة، وسؤالُ الجلسة يُجدّدها إن انتهت. */
    const enter = useCallback(() => { setAgain(n => n + 1); void userRepository.getCurrentUser(); }, []);
    useEffect(() => {
        if (!entering) return;
        window.addEventListener('online', enter);
        return () => window.removeEventListener('online', enter);
    }, [entering, enter]);

    // المحفوظاتُ الموجودة فعلاً، بترتيب الحفظ — قبل القسمة إلى حيّةٍ ومنتهية.
    const items = useMemo(() => {
        const byId = new Map(deals.map(d => [d.id, d]));
        const out: Deal[] = [];
        for (const id of favorites) {
            const d = byId.get(id);
            if (!d || d.status === 'deleted') continue;   // حذفه متجرُه، أو لم يصل بعد
            out.push(d);
        }
        return out;
    }, [favorites, deals]);

    // v16.30 — بحثٌ في المحفوظات. 🔴 ويصحّ هنا لأن القائمة **كاملةٌ** في
    //    الذاكرة (`getByIds(favorites)` أعلاه)، فلا يُخفي الترشيحُ محفوظاً.
    const search = useListSearch(items, d => [d.itemName, d.shopName, d.category, d.description]);

    const { live, gone } = useMemo(() => {
        const live: Deal[] = [];
        const gone: Deal[] = [];
        for (const d of search.rows) {
            (isDealExpiredByTime(d) || d.status !== 'active' ? gone : live).push(d);      // وما أوقفه متجرُه لا يُحجز الآن (v17.54)
        }
        return { live, gone };
    }, [search.rows]);

    /**
     * 🪤 مفضلة المستخدم المسجَّل تصل **بعد** أول رسم: قبل جواب الخادم لا يُقال «لم تحفظ أي عرض»، وعند تعذّره يُقال «تعذّر»
     *    (v17.54؛ كانت مهلةً بعدها يُنفى، ولو كان الإنترنتُ منقطعاً).
     */
    const waiting = !favorites.length && (entering ? !late : !isAuthReady) || favoritesState === 'loading'
        || favorites.some(id => !asked.ids.includes(id) && !deals.some(d => d.id === id));
    const unread = favoritesState === 'failed' || entering && late;     // وقد يكون أمامه ما حفظه قبل قليل: بعضُ قائمته لا كلُّها
    // ما يُعرض فعلاً: محفوظٌ حذفه متجرُه لا بطاقةَ له، فلا يُنقصه صاحبُه من العدد. وما تعذّر تحميلُه لا يُعدّ.
    const shownCount = failed || unread || waiting ? 0 : items.length;
    const empty = !waiting && !unread && !failed && items.length === 0;
    /** لا محفوظَ يطابق البحث — وهي **غير** «لم تحفظ شيئاً» (درس v16.28). */
    const noMatch = !empty && search.active && search.rows.length === 0;

    return (
        <div className="page-content" style={{ background: 'var(--body-bg)', minHeight: '100vh', direction: isRTL ? 'rtl' : 'ltr' }}>
            <div className="premium-bar" ref={bandRef} style={{ paddingBottom: 16 }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
                    <button
                        onClick={() => history.push('/')}
                        aria-label={t('الرئيسية', 'Home')}
                        style={{
                            background: 'rgba(80, 80, 95, 0.2)', border: 'none', color: 'white',
                            width: 40, height: 40, borderRadius: 12, cursor: 'pointer',
                            display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: '1rem',
                        }}
                    >{isRTL ? '➡️' : '⬅️'}</button>
                    <div style={{ flex: 1, fontWeight: 900, fontSize: '1.05rem', color: 'white' }}>
                        🔖 {t('المفضلة', 'Favorites')}
                        {shownCount > 0 && (
                            <span style={{ fontSize: '0.8rem', fontWeight: 800, opacity: 0.85, marginInlineStart: 8 }}>
                                ({shownCount})
                            </span>
                        )}
                    </div>
                </div>
            </div>

            <div style={{ padding: '18px 16px 120px' }}>
                {waiting ? (
                    <div className="taki-deals-grid" style={{ display: 'grid', gap: 10 }}>
                        {[0, 1, 2, 3].map(i => (
                            <div key={i} style={{ height: 250, borderRadius: 24, background: 'var(--gray-100)' }} className="animate-pulse" />
                        ))}
                    </div>
                ) : empty ? (
                    <div style={{
                        textAlign: 'center', padding: '70px 20px',
                        background: 'var(--card-bg)', borderRadius: 24, border: '1px dashed var(--border-color)',
                    }}>
                        <div style={{ fontSize: '3.4rem', marginBottom: 16 }}>🔖</div>
                        <h2 style={{ fontSize: '1.05rem', fontWeight: 900, color: 'var(--text-primary)', marginBottom: 8 }}>
                            {favorites.length
                                ? t('ما حفظته لم يعد معروضاً: حذفه أصحابه', 'What you saved is gone: its stores removed it')
                                : t('لم تحفظ أي عرض بعد', 'You have not saved any deal yet')}
                        </h2>
                        <p style={{ fontSize: '0.9rem', color: 'var(--text-secondary)', fontWeight: 600, lineHeight: 1.8, marginBottom: 18 }}>
                            {t(
                                'اضغط على علامة الحفظ 🔖 في زاوية أي عرض ليظهر هنا — حتى لو لم تسجّل دخولك.',
                                'Tap the bookmark 🔖 in the corner of any deal and it lands here — even before you sign in.',
                            )}
                        </p>
                        <button
                            onClick={() => history.push('/deals')}
                            style={{
                                padding: '12px 22px', borderRadius: 16, border: 'none', cursor: 'pointer',
                                background: 'var(--primary)', color: '#fff', fontWeight: 900, fontSize: '0.9rem',
                            }}
                        >{t('تصفّح العروض', 'Browse deals')}</button>
                    </div>
                ) : (
                    <>
                        {(failed || unread) && <LoadFailed isRTL={isRTL} what={{ ar: 'ما حفظته من عروض', en: 'your saved deals' }} onRetry={() => { if (entering) enter(); else if (unread) retryFavorites(); setAsked({ ids: [], failed: false }); setAgain(n => n + 1); }} />}
                        {items.length > 0 && (
                            <div style={{ marginBottom: 14 }}>
                                <SearchField
                                    value={search.q}
                                    onChange={search.set}
                                    isRTL={isRTL}
                                    placeholder={t('ابحث في محفوظاتك بالاسم أو المتجر…', 'Search your saved deals by name or store…')}
                                />
                            </div>
                        )}
                        {noMatch && (
                            <div style={{
                                textAlign: 'center', padding: '44px 20px', background: 'var(--card-bg)',
                                borderRadius: 24, border: '1px dashed var(--border-color)',
                                fontWeight: 800, color: 'var(--text-secondary)',
                            }}>
                                🔍 {t('لا محفوظَ يطابق بحثك', 'No saved deal matches your search')}
                            </div>
                        )}
                        {!user && !entering && (
                            <div style={{
                                background: 'var(--card-bg)', border: '1px dashed var(--border-color)',
                                borderRadius: 16, padding: '12px 14px', marginBottom: 14,
                                fontSize: '0.8rem', fontWeight: 700, color: 'var(--text-secondary)', lineHeight: 1.7,
                            }}>
                                💡 {t(
                                    'مفضلتك محفوظة على هذا الجهاز فقط. سجّل دخولك لتنتقل معك إلى أي جهاز.',
                                    'These are saved on this device only. Sign in and they follow you to any device.',
                                )}
                            </div>
                        )}

                        {live.length > 0 && (
                            <div className="taki-deals-grid" style={{ display: 'grid', gap: 10 }}>
                                {live.map(d => (
                                    <DealCard key={d.id} deal={d} onClick={(id) => history.push(`/deal/${id}`)} />
                                ))}
                            </div>
                        )}

                        {gone.length > 0 && (
                            <>
                                <h3 style={{
                                    fontSize: '0.9rem', fontWeight: 900, color: 'var(--text-secondary)',
                                    margin: '22px 0 10px',
                                }}>
                                    {t(`غير متاحة الآن (${gone.length})`, `Not available now (${gone.length})`)}
                                </h3>
                                <div className="taki-deals-grid" style={{ display: 'grid', gap: 10, opacity: 0.6 }}>
                                    {gone.map(d => (
                                        <DealCard key={d.id} deal={d} onClick={(id) => history.push(`/deal/${id}`)} />
                                    ))}
                                </div>
                            </>
                        )}
                    </>
                )}
            </div>

            <BottomNav />
        </div>
    );
};

export default Favorites;
