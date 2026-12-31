/**
 * HoldNotice — كم يبقى الطلبُ محجوزاً، في ورقة الحجز قبل التأكيد (v17.57)
 *
 * خرج من `DealDetails` حين صار للمهلة ثلاثُ صور: ساعاتٌ، وأيّامٌ، وموعدٌ بتاريخٍ ووقت. وما يُقال هنا وعدٌ يكتبه
 * مشغّلُ القاعدة على الطلب بعد لحظة (`useStoreHold` يقرؤه من الدالّة نفسها).
 * 🪤 «خلال» تجرّ: كانت «خلال ساعتان» في الجملة الثانية.
 * v17.61 (أمرُ ناصر) — وعرضُ الموسم الذي يبقى حجزُه إلى آخر يومٍ فيه يُنبَّه مشتريه إلى التاريخ بالميلاديّ والهجريّ. ومن قرأ
 *    «شهراً» وحدَه كان يأتي بعد الموسم فيجد طلبَه أُلغي.
 * v17.62 (أمرُه) — ولا يُقال للمشتري إنه آخرُ يومٍ في موسم كذا: آخرُ موعدٍ لاستلام طلبه وحده، في كلّ المواسم.
 */
import React from 'react';
import type { StoreHold } from '../hooks/useStoreHold';
import { getSeasonById } from '../data/seasons';
import { hijriLabel, momentLabel, windowLabel } from '../utils/pickupWindow';

const B: React.FC<{ children: React.ReactNode }> = ({ children }) => <span style={{ fontWeight: 900 }}>{children}</span>;

export const HoldNotice: React.FC<{ hold: StoreHold; delivery: boolean; isRTL: boolean; seasonId?: string }> = ({ hold, delivery, isRTL, seasonId }) => {
    const until = hold.pickupUntil;
    const season = hold.seasonLastDay && !delivery ? getSeasonById(seasonId) : undefined;
    return (
        <div style={{
            display: 'flex', gap: 10, alignItems: 'flex-start',
            background: 'rgba(245, 158, 11, 0.12)',
            border: season ? '2px solid rgba(245, 158, 11, 0.85)' : '1px solid rgba(245, 158, 11, 0.35)',
            borderRadius: 16, padding: '14px 16px', marginBottom: 18,
        }}>
            <span style={{ fontSize: '1.2rem', lineHeight: 1.2 }}>{season ? season.emoji : '⏳'}</span>
            <div style={{ fontSize: '0.82rem', fontWeight: 700, color: 'var(--text-primary)', lineHeight: 1.7 }}>
                {delivery ? (isRTL ? (
                    <>
                        <B>طلب توصيل — {hold.known ? `مهلته ${windowLabel(hold.delivery, true)}` : 'مهلته يحددها المتجر، وتظهر على طلبك فور تأكيده'}.</B>{' '}
                        يجهّز المتجر طلبك ويرسله إلى عنوانك المحفوظ. تابع حالته من «حجوزاتي»،
                        وتأكّد أن جوالك متاح ليصل إليك المندوب.{' '}
                        <B>وتتوقّف المهلة تماماً بمجرّد أن ينطلق المندوب</B>،
                        والطلب المدفوع بالبطاقة لا يُلغى تلقائياً أبداً.
                    </>
                ) : (
                    <>
                        <B>Delivery order — {hold.known ? `held for ${windowLabel(hold.delivery, false)}` : 'the store sets how long it is held, and the time shows on your order once you confirm'}.</B>{' '}
                        The store prepares it and sends it to your saved address. Track it in “My bookings”,
                        and keep your phone reachable for the courier.{' '}
                        <B>The clock stops the moment the courier departs</B>,
                        and a card-paid order is never auto-cancelled.
                    </>
                )) : !hold.known ? (isRTL ? (
                    // لم تصل مهلةُ هذا المتجر بعد، أو تعذّرت: لا يُوعد المشتري بمهلة المنصّة وقد اختار المتجرُ غيرَها
                    <>
                        <B>المتجر يحدد مدة حجز طلبك.</B>{' '}
                        ويظهر موعدها على طلبك فور تأكيده. وعند مروره دون استلام، يُلغى حجزك تلقائياً
                        ويعود المنتج للبيع — دون أي التزام عليك.
                    </>
                ) : (
                    <>
                        <B>The store sets how long your order is held.</B>{' '}
                        The exact time shows on your order as soon as you confirm. If it passes without pickup, the booking
                        is cancelled automatically and the item is released back for sale — at no obligation to you.
                    </>
                )) : until && season ? (isRTL ? (
                    <>
                        <span style={{ display: 'block', fontSize: '0.92rem', fontWeight: 900 }}>
                            آخر موعد لاستلام طلبك {momentLabel(until, true)} ({hijriLabel(until, true)}).
                        </span>
                        يُرجى استلامه من المتجر قبل هذا الموعد. وعند مروره دون استلام، يُلغى حجزك تلقائياً
                        ويعود المنتج للبيع — دون أي التزام عليك.
                    </>
                ) : (
                    <>
                        <span style={{ display: 'block', fontSize: '0.92rem', fontWeight: 900 }}>
                            Collect your order by {momentLabel(until, false)} ({hijriLabel(until, false)}).
                        </span>
                        If that time passes without pickup, the booking is cancelled automatically and the item is
                        released back for sale — at no obligation to you.
                    </>
                )) : until ? (isRTL ? (
                    <>
                        <B>يبقى طلبك محجوزاً حتى {momentLabel(until, true)}.</B>{' '}
                        يُرجى استلامه من المتجر قبل هذا الموعد. وعند مروره دون استلام، يُلغى حجزك تلقائياً
                        ويعود المنتج للبيع — دون أي التزام عليك.
                    </>
                ) : (
                    <>
                        <B>Your order stays held until {momentLabel(until, false)}.</B>{' '}
                        Please collect it from the store before then. If that time passes without pickup, the booking is
                        cancelled automatically and the item is released back for sale — at no obligation to you.
                    </>
                )) : isRTL ? (
                    <>
                        <B>مدة الحجز {windowLabel(hold.pickup, true)}.</B>{' '}
                        يُرجى استلام طلبك من المتجر خلال <B>{windowLabel(hold.pickup, true, true)}</B> من تأكيد الحجز.
                        وعند انتهاء المهلة دون استلام، يُلغى حجزك تلقائياً ويعود المنتج للبيع — دون أي التزام عليك.
                    </>
                ) : (
                    <>
                        <B>Your booking is valid for {windowLabel(hold.pickup, false)}.</B>{' '}
                        Please collect your order from the store within <B>{windowLabel(hold.pickup, false)}</B> of
                        confirming. If the window passes without pickup, the booking is cancelled automatically and the
                        item is released back for sale — at no obligation to you.
                    </>
                )}
            </div>
        </div>
    );
};

export default HoldNotice;
