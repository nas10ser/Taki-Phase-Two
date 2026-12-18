import React, { useEffect, useRef } from 'react';
import { useApp } from '../context/AppContext';
import { RECOVERY_NOTICE, subscribeRecoveryNotice } from '../services/authRecoveryMark';

/**
 * AuthRecoveryNotice — **من أُخرج بلا أن يطلب يُقال له لماذا** (v17.28)
 * ═══════════════════════════════════════════════════════════════════════════
 * حين يرفض الخادمُ رمزَ الجلسة يمسحها مسارُ «التوكن مرفوض» ويُبطلها (`supabaseClient.ts`)، فيجد
 * المستخدمُ نفسَه خارجاً بلا تفسير — وداخل تيليجرام لا يُعاد إدخالُه تلقائياً بعدها (`telegramMiniApp.ts`).
 * فتُعرض رسالةٌ واحدةٌ بلغة الواجهة: عند الإقلاع الذي يلي استعادةً أعادت التحميل، ومع كلّ خروجٍ في
 * الصفحة نفسِها. والمنطقُ في `subscribeRecoveryNotice` (يُقاس بالتنفيذ)؛ هنا التوصيلُ بنافذة التطبيق وحده.
 * 🪤 **ليس كسولاً**: يجب أن يكون مركَّباً عند أوّل رسمٍ ليرى وسمَ الإقلاع — ووزنُه أسطر.
 */
const AuthRecoveryNotice: React.FC = () => {
    const { customAlert, language } = useApp();
    // الأحدثُ دائماً: الاشتراكُ مرّةً واحدة، واللغةُ قد تتبدّل بعده.
    const latest = useRef({ customAlert, language });
    useEffect(() => { latest.current = { customAlert, language }; }, [customAlert, language]);

    useEffect(() => subscribeRecoveryNotice(() => {
        const { customAlert: show, language: lang } = latest.current;
        void show(lang === 'en' ? RECOVERY_NOTICE.en : RECOVERY_NOTICE.ar);
    }), []);

    return null;
};

export default AuthRecoveryNotice;
