/**
 * ReviewFilters — المرشِّحاتُ الثلاثة على التعليقات (v16.94)
 * ═══════════════════════════════════════════════════════════════════════════
 * أمرُ ناصر: «أريد فلتر تحديد في الكومنت ليفلتر الناس التعليقات» ثمّ «سوِّ
 * الفلتر الثلاثة كلها»:
 *   ① الترتيب — الأحدث · الأعلى تقييماً · الأكثر إفادة (إعجابُ الناس بالتعليق)
 *   ② النجوم  — الكلّ · ٥ · ٤ وأعلى · ٣ وأقلّ
 *   ③ البحث   — في نصّ التعليق واسمِ المنتج، بتطبيعٍ عربيّ
 *
 * 🪤 والترشيحُ **على الخادم** لا في المتصفّح: القائمةُ مُرقَّمةٌ بمؤشّر
 *    (`browse_store_ratings`)، فترشيحُ المحمَّل وحده يقول «لا نتيجة» عن
 *    تعليقٍ موجودٍ في صفحةٍ لم تُحمَّل بعد (درسُ v16.31).
 * 🪤 والعدّادُ في الترويسة يقرأ `totalAll` لا `total` — وإلّا تبدّل العددُ
 *    أمام القارئ لمجرّد أنه كتب حرفاً.
 */
import React from 'react';
import type { ReviewFilter } from '../hooks/useStoreReviews';

const SORTS: { key: ReviewFilter['sort']; ar: string; en: string }[] = [
    { key: 'new',     ar: '✨ الأحدث',        en: '✨ Newest' },
    { key: 'highest', ar: '⭐ الأعلى تقييماً', en: '⭐ Highest rated' },
    { key: 'helpful', ar: '👍 الأكثر إفادة',  en: '👍 Most helpful' },
];

const BANDS: { key: string; min: number | null; max: number | null; ar: string; en: string }[] = [
    { key: 'all',    min: null, max: null, ar: 'الكلّ',       en: 'All' },
    { key: '5',      min: 5,    max: 5,    ar: '٥ ★',        en: '5 ★' },
    { key: '4plus',  min: 4,    max: null, ar: '٤ ★ وأعلى',  en: '4 ★ & up' },
    { key: '3minus', min: null, max: 3,    ar: '٣ ★ وأقلّ',   en: '3 ★ & under' },
];

const bandKey = (f: ReviewFilter): string =>
    BANDS.find(b => b.min === f.minScore && b.max === f.maxScore)?.key || 'all';

const chip = (on: boolean): React.CSSProperties => ({
    flex: '0 0 auto', padding: '6px 11px', borderRadius: 999, cursor: 'pointer',
    fontSize: '0.78rem', fontWeight: 800, whiteSpace: 'nowrap',
    border: on ? '1.5px solid var(--accent)' : '1.5px solid var(--border-color)',
    background: on ? 'var(--accent)' : 'var(--card-bg)',
    color: on ? '#fff' : 'var(--text-secondary)',
});

export interface ReviewFiltersProps {
    value: ReviewFilter;
    onChange: (next: ReviewFilter) => void;
    isRTL: boolean;
    /** عددُ النتائج بعد الترشيح — يُعرض وحده حين يكون المرشِّحُ عاملاً. `null`: لم يُجب الخادمُ عن هذا الترشيح. */
    matched: number | null;
    active: boolean;
}

export const ReviewFilters: React.FC<ReviewFiltersProps> = ({ value, onChange, isRTL, matched, active }) => {
    const band = bandKey(value);
    return (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 8, marginBottom: 12 }}>
            <input
                type="search"
                value={value.query}
                onChange={e => onChange({ ...value, query: e.target.value })}
                placeholder={isRTL ? '🔍 ابحث في التعليقات أو باسم المنتج…' : '🔍 Search comments or product name…'}
                style={{
                    width: '100%', padding: '10px 13px', borderRadius: 12,
                    border: '1.5px solid var(--border-color)', background: 'var(--body-bg)',
                    color: 'var(--text-primary)',
                    // 🪤 ١rem بالضبط: أصغرُ منه يُكبّر آيفون الصفحةَ تلقائياً عند اللمس.
                    fontSize: '1rem', fontWeight: 600,
                    direction: isRTL ? 'rtl' : 'ltr',
                }}
            />
            <div style={{ display: 'flex', gap: 6, overflowX: 'auto', paddingBottom: 2 }}>
                {SORTS.map(s => (
                    <button key={s.key} type="button" style={chip(value.sort === s.key)}
                        onClick={() => onChange({ ...value, sort: s.key })}>
                        {isRTL ? s.ar : s.en}
                    </button>
                ))}
            </div>
            <div style={{ display: 'flex', gap: 6, overflowX: 'auto', paddingBottom: 2 }}>
                {BANDS.map(b => (
                    <button key={b.key} type="button" style={chip(band === b.key)}
                        onClick={() => onChange({ ...value, minScore: b.min, maxScore: b.max })}>
                        {isRTL ? b.ar : b.en}
                    </button>
                ))}
            </div>
            {active && (
                <div style={{ fontSize: '0.78rem', fontWeight: 800, color: 'var(--text-secondary)' }}>
                    {matched !== null && (isRTL ? `النتائج: ${matched} · ` : `Results: ${matched} · `)}
                    <button type="button" onClick={() => onChange({ sort: 'new', minScore: null, maxScore: null, query: '' })}
                        style={{ background: 'none', border: 'none', color: 'var(--accent)', fontWeight: 800, cursor: 'pointer', textDecoration: 'underline', fontSize: '0.78rem', padding: 0 }}>
                        {isRTL ? 'إلغاء الترشيح' : 'Clear filters'}
                    </button>
                </div>
            )}
        </div>
    );
};
