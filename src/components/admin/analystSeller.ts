/**
 * analystSeller.ts — ما بقي من مدّة المتجر كما تقوله شاشتا المحلّل والتجّار (v17.45)
 *
 * الحكمُ لحالة الاشتراك من الخادم، والتاريخُ وحده لخادمٍ لم تبلغه هجرةُ v17.45. والأيّامُ بيوم الرياض
 * كما تعدّها القاعدةُ في رسائلها — وإلّا قالت الشاشةُ «يومان» والرسالةُ «غداً».
 */
import { admCount, DAYS } from './ui/adminForms';
import { daysUntil, stateLabel } from '../../utils/subscriptionGrant';

export interface AnalystSub { plan: string | null; expires_at: string | null }

export const daysLeft = (iso: string | null): number | null => daysUntil(iso);

/** انتهت مدّتُه؟ ومشترك التطبيق يبقى سارياً يوماً بعد موعد تجديده — فالحالةُ أوّلاً. */
export const isEnded = (s: AnalystSub): boolean =>
    stateLabel(s.plan) ? s.plan === 'ended' : !!s.expires_at && Date.parse(s.expires_at) < Date.now();

/** تنتهي مدّتُه خلال أسبوع. */
export const endsSoon = (s: AnalystSub): boolean => {
    const dl = daysLeft(s.expires_at);
    return !isEnded(s) && dl !== null && dl >= 0 && dl <= 7;
};

/** حالةُ المتجر في سطرٍ: ما بقي من مدّته، أو اسمُ حالته حين لا مدّةَ تجري. */
export const leftText = (s: AnalystSub): string => {
    const dl = daysLeft(s.expires_at);
    if (isEnded(s)) return dl !== null && dl < 0 ? `⛔ انتهت مدته منذ ${admCount(-dl, DAYS, true)}` : '⛔ انتهت مدته';
    if (dl === null || dl < 0) return stateLabel(s.plan)?.label ?? 'بلا اشتراك';
    return dl ? `⏳ يتبقّى ${admCount(dl, DAYS)}` : '⏳ تنتهي مدته اليوم';
};

/** ما يسبق تاريخَ النهاية في صفّ المتجر. */
export const endWord = (s: AnalystSub): string => {
    const dl = daysLeft(s.expires_at);
    if (isEnded(s)) return 'منتهي';
    if (dl === null || dl < 0) return '';
    return dl ? `ينتهي خلال ${admCount(dl, DAYS, true)}` : 'ينتهي اليوم';
};
