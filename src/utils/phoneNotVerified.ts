/**
 * v17.47 — رفضُ القاعدة `PHONE_NOT_VERIFIED` (`P0043`): جوّالُ تاجرٍ وصلها بلا إثباتٍ يصلح. يقع حين تكون الصفحةُ أقدمَ
 * من تشغيل التحقّق فلا يظهر زرُّه، وحين يقدُم إثباتٌ أو يُستعمل. مصدرٌ واحدٌ لكاتب الملفّ الشخصيّ (`profileWrite.ts`)
 * وللتسجيل (`accountErrorText`). واسمُ الزرّ كما ترسمه `MerchantPhoneStep.tsx`.
 *
 * 🪤 v17.54 — ووحدَها في ملفّها: كاتبُ الملفّ الشخصيّ في حزمة الدخول، وكان يجرّ معها نصوصَ صفحات الحساب كلَّها
 *    (`accountEdit.ts`) إلى كلّ زائر. ويحرسه `check-bundle-budget.js`.
 */
export const PHONE_NOT_VERIFIED_TEXT: readonly [ar: string, en: string] = [
    'لم يُحفظ رقم الجوال لأنه لم يُتحقّق منه. اضغط «إرسال رمز التحقق» بجانب الرقم ثمّ أعد المحاولة، وإن لم يظهر لك الزرّ فحدّث الصفحة.',
    'The mobile number was not saved because it is not verified. Tap “Send verification code” next to the number, then try again. If you do not see that button, refresh the page.',
];
