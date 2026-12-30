/**
 * ReviewList — قائمةُ تعليقات المتجر (v16.94)
 * ═══════════════════════════════════════════════════════════════════════════
 * 🪤 خرجت من `DealDetails` **نصّاً حرفيّاً** لا إعادةَ كتابة: السقّافة رفضت
 *    نموَّ الملفّ (قاعدةُ v14.92 — قلّص لا ترفع السقف)، والاستبدالَ اليدويَّ
 *    هو ما أسقط `onClick` من زرٍّ في v16.63 فصار الإشعارُ لا يُفتح.
 *    والتغييرُ الوحيد المقصود: فراغُ الترشيح صار نصّاً مختلفاً عن فراغ المتجر.
 */
import React from 'react';
import type { ReviewActs, ReviewsState } from '../hooks/useStoreReviews';
import LoadFailed from './LoadFailed';
import { shownName } from '../utils/pageLang';

export interface ReviewListProps {
    rows: any[];
    user: any;
    isRTL: boolean;
    isOwner: boolean;
    /** أأجاب الخادم؟ وما وصل يُعرض على كلّ حال. */
    state: ReviewsState;
    onRetry: () => void;
    /** هل يوجد ترشيحٌ عاملٌ الآن؟ يُغيّر نصَّ الفراغ وحده. */
    filterActive: boolean;
    activeReplyId: string | null;
    setActiveReplyId: (id: string | null) => void;
    replyDrafts: Record<string, string>;
    setReplyDrafts: React.Dispatch<React.SetStateAction<Record<string, string>>>;
    toggleRatingLike: ReviewActs['toggleRatingLike'];
    removeRating: ReviewActs['removeRating'];
    addReply: ReviewActs['addReply'];
    customConfirm: (msg: string) => Promise<boolean>;
}

export const ReviewList: React.FC<ReviewListProps> = ({
    rows, state, onRetry, user, isRTL, isOwner, filterActive,
    activeReplyId, setActiveReplyId, replyDrafts, setReplyDrafts,
    toggleRatingLike, removeRating, addReply, customConfirm,
}) => (
    <>
        {rows.length > 0 ? rows.map((r: any, i: number) => {
            const ratingKey = r.id || `${r.userId}-${i}`;
            const liked = !!(user && (r.likedByMe === true || (Array.isArray(r.likedBy) && r.likedBy.includes(user.id))));   // v15.79: الشكلان — محسوبٌ من القاعدة، أو مصفوفةٌ من الجدول
            const canDelete = !!user && (r.isMine === true || user.id === r.userId || user.userType === 'admin');
            const canReply = isOwner && !!r.id;
            return (
            <div key={ratingKey} style={{ padding: '16px 0', borderBottom: i < rows.length - 1 ? '1px solid var(--gray-100)' : 'none' }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: 6 }}>
                    <span style={{ fontWeight: 800, fontSize: '0.85rem' }}>{shownName(r.userName, isRTL)}</span>
                    <span style={{ color: '#f59e0b', fontSize: '0.8rem' }}>{'★'.repeat(r.score)}{'☆'.repeat(5 - r.score)}</span>
                </div>
                <div style={{ fontSize: '0.75rem', color: 'var(--primary)', fontWeight: 800, marginBottom: 6 }}>🏷️ {r.itemName}</div>
                <p style={{ color: 'var(--text-primary)', fontSize: '0.85rem', lineHeight: 1.6, fontWeight: 500 }}>{r.comment}</p>
                <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 10, marginTop: 8 }}>
                    <div style={{ fontSize: '0.75rem', color: 'var(--text-muted)', fontWeight: 600 }}>{r.date}</div>
                    <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                        {user && r.id && (
                            <button
                                type="button"
                                onClick={() => toggleRatingLike(r.dealId, r.id!)}
                                aria-pressed={liked}
                                aria-label={liked ? (isRTL ? 'إلغاء الإعجاب' : 'Unlike') : (isRTL ? 'إعجاب' : 'Like')}
                                style={{
                                    display: 'inline-flex', alignItems: 'center', gap: 4,
                                    padding: '4px 10px', borderRadius: 999,
                                    border: 'none',
                                    background: liked ? 'rgba(239,68,68,0.12)' : 'var(--body-bg)',
                                    color: liked ? '#ef4444' : 'var(--text-secondary)',
                                    fontSize: '0.78rem', fontWeight: 800, cursor: 'pointer',
                                    transition: 'transform 0.12s ease, background 0.2s'
                                }}
                                onPointerDown={(e) => { (e.currentTarget as HTMLElement).style.transform = 'scale(0.92)'; }}
                                onPointerUp={(e) => { (e.currentTarget as HTMLElement).style.transform = 'scale(1)'; }}
                                onPointerLeave={(e) => { (e.currentTarget as HTMLElement).style.transform = 'scale(1)'; }}
                                onPointerCancel={(e) => { (e.currentTarget as HTMLElement).style.transform = 'scale(1)'; }}
                            >
                                <span style={{ fontSize: '0.95rem' }}>{liked ? '❤️' : '🤍'}</span>
                                <span>{r.likeCount ?? 0}</span>
                            </button>
                        )}
                        {canDelete && (
                            <button
                                type="button"
                                onClick={async () => {
                                    if (!r.id) return;
                                    const ok = await customConfirm(isRTL ? 'حذف هذا التعليق نهائياً؟' : 'Delete this review permanently?');
                                    if (ok) await removeRating(r.dealId, r.id);
                                }}
                                style={{
                                    padding: '4px 10px', borderRadius: 999, border: 'none',
                                    background: 'rgba(239,68,68,0.08)', color: '#ef4444',
                                    fontSize: '0.78rem', fontWeight: 800, cursor: 'pointer',
                                    transition: 'transform 0.12s ease'
                                }}
                                onPointerDown={(e) => { (e.currentTarget as HTMLElement).style.transform = 'scale(0.92)'; }}
                                onPointerUp={(e) => { (e.currentTarget as HTMLElement).style.transform = 'scale(1)'; }}
                                onPointerLeave={(e) => { (e.currentTarget as HTMLElement).style.transform = 'scale(1)'; }}
                                onPointerCancel={(e) => { (e.currentTarget as HTMLElement).style.transform = 'scale(1)'; }}
                                aria-label={isRTL ? 'حذف التعليق' : 'Delete review'}
                            >
                                🗑 {isRTL ? 'حذف' : 'Delete'}
                            </button>
                        )}
                    </div>
                </div>

                {(() => {
                    const isEditing = canReply && activeReplyId === r.id;
                    return (
                    <>
                        {r.reply && !isEditing && (
                            <div style={{ marginTop: 12, padding: '12px', background: 'var(--body-bg)', borderRadius: 14, borderRight: isRTL ? '3px solid var(--primary)' : 'none', borderLeft: !isRTL ? '3px solid var(--primary)' : 'none' }}>
                                <div style={{ fontSize: '0.75rem', fontWeight: 800, color: 'var(--primary)', marginBottom: 4, display: 'flex', justifyContent: 'space-between', gap: 8, alignItems: 'center', flexWrap: 'wrap' }}>
                                    <span>💬 {isOwner ? (isRTL ? 'ردك:' : 'Your reply:') : (isRTL ? 'رد المتجر:' : 'Store Reply:')}</span>
                                    {isOwner && r.id && (
                                        <div style={{ display: 'flex', gap: 8 }}>
                                            <button
                                                type="button"
                                                onClick={() => {
                                                    setReplyDrafts(prev => ({ ...prev, [r.id!]: r.reply || '' }));
                                                    setActiveReplyId(r.id!);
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
                                                    if (ok) await addReply(r.dealId, r.id!, '');
                                                }}
                                                style={{ background: 'none', border: 'none', color: 'var(--text-muted)', fontWeight: 700, fontSize: '0.75rem', cursor: 'pointer' }}
                                                aria-label={isRTL ? 'حذف الرد' : 'Remove reply'}
                                            >
                                                ✕ {isRTL ? 'حذف الرد' : 'Remove'}
                                            </button>
                                        </div>
                                    )}
                                </div>
                                <p style={{ fontSize: '0.8rem', color: 'var(--text-secondary)', margin: 0, fontWeight: 600 }}>{r.reply}</p>
                            </div>
                        )}

                        {isEditing && (
                            <div style={{ marginTop: 12 }}>
                                <textarea maxLength={4000}
                                    value={replyDrafts[r.id!] || ''}
                                    onChange={e => setReplyDrafts({ ...replyDrafts, [r.id!]: e.target.value })}
                                    placeholder={isRTL ? 'اكتب ردك على هذا التعليق...' : 'Write your reply...'}
                                    style={{ width: '100%', padding: 12, borderRadius: 12, border: '1.5px solid var(--gray-200)', minHeight: 60, outline: 'none', resize: 'vertical', fontSize: '0.85rem' }}
                                />
                                <div style={{ display: 'flex', gap: 8, marginTop: 8 }}>
                                    <button onClick={async () => {
                                        const text = (replyDrafts[r.id!] || '').trim();
                                        if (!text || !r.id) return;
                                        if (!(await addReply(r.dealId, r.id, text))) return;
                                        setReplyDrafts(prev => { const n = { ...prev }; delete n[r.id!]; return n; });
                                        setActiveReplyId(null);
                                    }}
                                        style={{ flex: 1, padding: '10px', borderRadius: 12, background: 'var(--primary)', color: 'white', fontWeight: 800, border: 'none', fontSize: '0.85rem', cursor: 'pointer' }}>
                                        {r.reply ? (isRTL ? '💾 حفظ التعديل' : '💾 Save edit') : (isRTL ? '💬 إرسال الرد' : '💬 Send Reply')}
                                    </button>
                                    <button onClick={() => { setActiveReplyId(null); setReplyDrafts(prev => { const n = { ...prev }; delete n[r.id!]; return n; }); }}
                                        style={{ padding: '10px 14px', borderRadius: 12, background: 'var(--gray-100)', color: 'var(--text-secondary)', fontWeight: 800, border: 'none', fontSize: '0.85rem', cursor: 'pointer' }}>
                                        {isRTL ? 'إلغاء' : 'Cancel'}
                                    </button>
                                </div>
                            </div>
                        )}

                        {canReply && !r.reply && !isEditing && (
                            <button onClick={() => setActiveReplyId(r.id!)}
                                style={{ marginTop: 8, padding: '6px 14px', borderRadius: 10, background: 'var(--body-bg)', border: '1px solid var(--gray-200)', color: 'var(--primary)', fontSize: '0.8rem', fontWeight: 800, cursor: 'pointer' }}>
                                💬 {isRTL ? 'الرد على هذا التعليق' : 'Reply to this review'}
                            </button>
                        )}
                    </>
                    );
                })()}
            </div>
            );
        }) : state === 'failed' ? null : state === 'loading' ? (
            <div aria-hidden="true" className="animate-pulse" style={{ height: 84, borderRadius: 16, background: 'var(--gray-100)' }} />
        ) : (
            /* 🔴 v16.94 — وفراغُ البحث ليس فراغَ المتجر (درسُ v16.31):
               «لا توجد تقييمات بعد» أثناء ترشيحٍ لم يطابق تكذب على
               قارئٍ أمامه عشراتُ التعليقات، وتُقنعه أن لا أحدَ قيَّم. */
            <div style={{ textAlign: 'center', padding: '20px', color: 'var(--text-muted)', fontWeight: 700, fontSize: '0.85rem' }}>
                {filterActive
                    ? (isRTL ? '🔍 لا تعليق يطابق ترشيحك — جرّب تعديله.' : '🔍 No review matches your filters — try changing them.')
                    : (isRTL ? 'لا توجد تقييمات بعد - كن أول من يقيّم!' : 'No reviews yet - be the first!')}
            </div>
        )}
        {/* وتقييماتُ هذا العرض قد تكون في الذاكرة وبقيّةُ المتجر لم تصل: يُقال ذلك تحتها. */}
        {state === 'failed' && <LoadFailed isRTL={isRTL} what={{ ar: 'التقييمات', en: 'the reviews' }} onRetry={onRetry} />}
    </>
);
