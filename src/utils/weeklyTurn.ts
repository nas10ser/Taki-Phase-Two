/**
 * يومٌ واحدٌ في الأسبوع لكلّ حساب (v17.54) — لرسالةٍ ثابتةِ النصّ يكتبها المتصفّح.
 * كانت تُكتب كلَّ يومٍ يُفتح فيه الموقع: من حذفها وصله مثلُها غداً، وصفٌّ لكلّ حسابٍ كلَّ يوم.
 * واليومُ من معرّف الحساب نفسِه: لا عمودَ يُكتب، ولا يختلف جهازان.
 */
const DAY = 86_400_000;
export const weeklyTurn = (id: string, now = Date.now()): boolean => {
    let sum = 0;
    for (const c of id) sum += c.charCodeAt(0);
    return Math.floor(now / DAY) % 7 === sum % 7;
};
