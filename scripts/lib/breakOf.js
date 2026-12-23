'use strict';
/**
 * breakOf.js — كسرةٌ متعمَّدة لاختبارٍ يقرأ نصّاً (v17.33).
 *
 * يُبدَّل موضعٌ واحدٌ في نسخةٍ بالذاكرة ثمّ تُعاد الفحوصُ عليها. والكسرةُ تُحسب صحيحةً بثلاثة شروطٍ معاً:
 *   · المرساةُ موجودة — فالحقنُ وقع فعلاً (`replace` على نصٍّ غائبٍ لا يُخطئ، فيبدو الحارسُ عاجزاً وهو سليم).
 *   · كلُّ فحصٍ مسمّىً في `mustFail` سقط.
 *   · وكلُّ فحصٍ مسمّىً في `mustPass` بقي — فالسقوطُ للسبب المقصود لا لأن النصَّ فسد كلُّه.
 *
 * `cases` قد تكون متزامنةً أو وعداً. والبديلُ يُمرَّر بدالّة: «$» في نصّ البديل له معنىً عند `replace`.
 */
function makeBreakOf(check) {
    return (name, src, from, to, cases, mustFail, mustPass = []) => async () => {
        if (!src.includes(from)) { check(`🔨 ${name}`, false, 'مرساةُ الكسرة غيرُ موجودة'); return; }
        const broken = src.replace(from, () => to);
        let got;
        try { got = await cases(broken); } catch (e) { check(`🔨 ${name}`, false, 'الكسرةُ ترمي بدل أن تُسقط فحصاً: ' + (e.message || e)); return; }
        const fell = mustFail.every((k) => got[k] === false);
        const kept = mustPass.every((k) => got[k] === true);
        check(`🔨 ${name}`, fell && kept, `سقط: ${mustFail.map((k) => `${k}=${got[k]}`).join(' ')} · بقي: ${mustPass.map((k) => `${k}=${got[k]}`).join(' ')}`);
    };
}

module.exports = { makeBreakOf };
