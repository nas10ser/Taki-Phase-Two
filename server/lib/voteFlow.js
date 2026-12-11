/**
 * تدفّقُ «هل أعجبك العرض؟» — بنّاؤو الأزرار للقناتين (v16.96)
 * ═══════════════════════════════════════════════════════════════════════════
 * 🪤 موضعُه ملفٌّ مستقلّ لأن السقّافة ترفض نموَّ `bot.js` و`whatsapp.js`
 *    (قاعدةُ v14.92: «أضف الجديدَ في ملفٍّ منفصل، أو قلّص»). والفصلُ هو
 *    الصحيح أصلاً: شكلُ الأزرار واحدٌ في القناتين، والمنطقُ يبقى في كلٍّ منهما.
 * 🔴 ورموزُ الأسباب تطابق أربعةَ مواضعَ حرفياً — قيدَ `deal_vote_reason_check`
 *    في القاعدة، و`DISLIKE_REASONS` في `src/utils/helpers.ts`، ومفاتيحَ
 *    `av_reason_*` في `i18n-data.json`، وهذا الملفّ. و`check-vote-reasons.js`
 *    يقيس الأربعةَ ويرفض الانحراف.
 */
const VOTE_REASONS = ['qty', 'quality', 'wait', 'photos', 'other'];
/** رمزُ «بلا سبب» في معرّفات الأزرار — شرطةٌ لأنها لا تلتبس برمزٍ حقيقيّ. */
const REASON_SKIP = '-';

const reasonKey = (c) => (c === REASON_SKIP ? 'av_reason_skip' : `av_reason_${c}`);
const withSkip = () => [...VOTE_REASONS, REASON_SKIP];

/** تيليجرام: صفوفُ «أعجبني / لم يعجبني» (+ «إبقاء رأيي» لمن سبق أن أجاب). */
function tgVoteRows(Markup, tr, bc, voted, myVote) {
    const mark = (v) => (voted && myVote === v ? '✅ ' : '');
    const pair = [Markup.button.callback(mark(true) + tr('av_real_btn'), `av:${bc}:1`),
                  Markup.button.callback(mark(false) + tr('av_fake_btn'), `av:${bc}:0`)];
    const back = [Markup.button.callback(tr('b1003_back'), 'buyer:bookings')];
    return voted ? [pair, [Markup.button.callback(tr('av_keep_btn'), `avskip:${bc}`)], back]
                 : [pair, back];
}

/** تيليجرام: صفُّ سببٍ لكلّ خيار — نقرةٌ واحدة تُسجّل الرأيَ والسببَ معاً. */
function tgReasonRows(Markup, tr, bc) {
    return withSkip().map((c) => [Markup.button.callback(tr(reasonKey(c)), `avr:${bc}:${c}`)]);
}

/** واتساب: أزرارُ الرأي الثلاثة (سقفُ القناة ثلاثة)، و✅ على الرأي الحاليّ. */
function waVoteButtons(tr, bc, voted, myVote) {
    const mark = (v) => (voted && myVote === v ? '✅ ' : '');
    return [
        { id: `wa:av:${bc}:1`, title: mark(true) + tr('av_real_btn') },
        { id: `wa:av:${bc}:0`, title: mark(false) + tr('av_fake_btn') },
        voted ? { id: `wa:avskip:${bc}`, title: tr('av_keep_btn') }
              : { id: `wa:bk1:${bc}`, title: tr('wa_back') },
    ];
}

/** واتساب: صفوفُ قائمةٍ لا أزرار — أزرارُه ثلاثةٌ بحدٍّ أقصى والأسبابُ ستّة. */
function waReasonRows(row, tr, bc) {
    return withSkip().map((c) => row(`wa:avr:${bc}:${c}`, tr(reasonKey(c)), ''));
}

module.exports = { VOTE_REASONS, REASON_SKIP, tgVoteRows, tgReasonRows, waVoteButtons, waReasonRows };
