/**
 * MerchantPhoneStep — خطوةُ إثبات جوّال التاجر كما تُرى: زرُّ الإرسال بجانب الحقل، وخانةُ الرمز، والعدّ (v17.47).
 * ═══════════════════════════════════════════════════════════════════════════
 * واحدةٌ لثلاث شاشات: التسجيل · «أكمل بياناتك» · تغييرُ الجوّال في «بيانات الحساب». حالُها في `hooks/useMerchantOtp.ts`،
 * والحقلُ (`field`) يبقى للشاشة: قواعدُه ورسائلُه (`children`) كما هي.
 *
 * 🪤 لا تُرسَم إلّا حين يلزم التحقّق — فالمشتري، ومن يدخل، ومنصّةٌ مفتاحُها مطفأ يرون الشاشةَ كما كانت عنصراً بعنصر.
 * 🪤 `data-keep-page` ما دام رمزٌ منتظَراً: صاحبُه يفتح الرسائلَ ويعود، فلا تُبدَّل النسخةُ تحته (`sw-cleanup.ts`).
 * 🪤 والعدُّ خارج منطقة قارئ الشاشة: لو كان فيها لقُرئ كلَّ ثانية.
 */
import React, { useEffect, useRef } from 'react';
import { OTP_LENGTH, otpNotNeeded } from '../hooks/useMerchantOtp';
import type { MerchantOtpApi, OtpPassed } from '../hooks/useMerchantOtp';
import { otpWaitText } from '../services/merchantOtp';
import { useCountdownTick } from '../utils/useCountdownTick';

/** أسماءُ الأزرار كما تُرسم — والشاشاتُ تذكرها من هنا. */
export const OTP_LABELS = {
    send: ['إرسال رمز التحقق', 'Send verification code'],
    resend: ['إعادة إرسال الرمز', 'Resend code'],
    confirm: ['تأكيد الرمز', 'Confirm code'],
} as const;

/** كحليُّ التسجيل ثابتٌ في الوضعين، والبطاقةُ تتبع الفاتحَ والداكن. */
type Surface = 'navy' | 'card';
const LOOK: Record<Surface, { action: React.CSSProperties; good: string; bad: string; dim: string }> = {
    navy: {
        action: { background: 'rgba(56, 189, 248, 0.14)', border: '1.5px solid rgba(56, 189, 248, 0.5)', color: '#7dd3fc' },
        good: '#6ee7b7', bad: '#fca5a5', dim: 'rgba(203, 213, 225, 0.85)',
    },
    card: {
        action: { background: 'var(--primary)', border: '1.5px solid var(--primary)', color: 'white' },
        good: 'var(--text-primary)', bad: 'var(--text-primary)', dim: 'var(--text-secondary)',
    },
};

/** كم ثانيةً بقيت. 🪤 في أصغر ما ينبض: زرُّ الإرسال وسطرُ العدّ — لا الشاشةُ كلُّها كلَّ ثانية. */
const useSecondsLeft = (at: number): number => {
    useCountdownTick();
    return Math.max(0, Math.ceil((at - Date.now()) / 1000));
};

type Say = (pair: readonly [string, string]) => string;

const SendButton: React.FC<{ otp: MerchantOtpApi; say: Say; ready: boolean; style: React.CSSProperties; onPress: () => void }> = ({ otp, say, ready, style, onPress }) => {
    const blocked = useSecondsLeft(otp.resendAt) > 0 || !ready || otp.busy !== '';
    return (
        <button type="button" onClick={onPress} disabled={blocked} style={{ ...style, opacity: blocked ? 0.6 : 1, cursor: blocked ? 'not-allowed' : 'pointer' }}>
            {otp.busy === 'send' ? say(['جارٍ الإرسال…', 'Sending…']) : say(otp.stage === 'sent' ? OTP_LABELS.resend : OTP_LABELS.send)}
        </button>
    );
};

const WaitLine: React.FC<{ otp: MerchantOtpApi; say: Say; style: React.CSSProperties }> = ({ otp, say, style }) => {
    const left = useSecondsLeft(otp.resendAt);
    // سطرٌ يبقى حين ينتهي العدّ: لو اختفى لتحرّك ما تحته من تحت الإصبع.
    return (
        <div style={style}>
            {left > 0 ? `⏳ ${say(otpWaitText(left))}`
                : otp.stage === 'sent' ? say([`لم يصلك الرمز؟ اضغط «${OTP_LABELS.resend[0]}».`, `Did not get the code? Tap “${OTP_LABELS.resend[1]}”.`])
                    : say(['يمكنك طلب رمزٍ جديد الآن.', 'You can request a new code now.'])}
        </div>
    );
};

interface Props {
    otp: MerchantOtpApi;
    isRTL: boolean;
    surface: Surface;
    /** حقلُ الجوّال كما ترسمه الشاشة. */
    field: React.ReactNode;
    /** الرقمُ المكتوبُ يصلح للإرسال إليه. */
    ready: boolean;
    /** هذا الرقمُ لا يلزمه تحقّق (رقمُ الحساب كما هو). 🪤 تُرسَم الخطوةُ بلا زرّها، ولا تُنزع: نزعُها يُعيد تركيبَ الحقل فيضيع
     *  تركيزُه مع أوّل خانةٍ تُكتب. */
    skip?: boolean;
    inputStyle: React.CSSProperties;
    labelStyle?: React.CSSProperties;
    /** بعد أن يجتاز الخطوةَ من هنا (رمزٌ صحّ، أو قال الخادمُ إنها لا تلزم). */
    onPassed?: (how: OtpPassed) => void;
    /** أسطرُ الشاشة تحت الحقل. */
    children?: React.ReactNode;
}

const MerchantPhoneStep: React.FC<Props> = ({ otp, isRTL, surface, field, ready, skip, inputStyle, labelStyle, onPassed, children }) => {
    const say: Say = pair => pair[isRTL ? 0 : 1];
    const look = LOOK[surface];
    const codeRef = useRef<HTMLInputElement>(null);
    const noteRef = useRef<HTMLDivElement>(null);

    const rootRef = useRef<HTMLDivElement>(null);
    /** أما زال صاحبُها فيها؟ من ضغط الإرسالَ وراح يُكمل كلمةَ المرور والرسالةُ في الطريق لا يُنزع منه المؤشّرُ وهو يكتب. */
    const isHere = () => {
        const at = document.activeElement;
        return !at || at === document.body || !!rootRef.current?.contains(at);
    };

    // المؤشّرُ إلى الخانة حين تظهر ومع كلّ جواب؛ وإلى الجملة حين تحلّ محلّ خانةٍ أُزيلت أو تُفتح بها الخطوة — فلا يضيع
    // موضعُ لوحة المفاتيح وقارئِ الشاشة على ما اختفى. 🪤 وبلا جملةٍ لا يتحرّك: صاحبُه يُصحّح رقمَه في الحقل، فلا يُنزع منه.
    const stageWas = useRef<MerchantOtpApi['stage'] | null>(null);
    useEffect(() => {
        const before = stageWas.current;
        stageWas.current = otp.stage;
        if (!isHere()) return;
        if (otp.stage === 'sent') codeRef.current?.focus();
        else if (otp.note && (before === 'sent' || before === null)) noteRef.current?.focus();
    }, [otp.stage, otp.note]);

    const send = async () => {
        if (otpNotNeeded(await otp.send())) onPassed?.('not_needed');
    };
    const confirm = async (code?: string) => {
        const how = await otp.verify(code);
        if (how) onPassed?.(how);
    };
    const type = (raw: string) => {
        const code = otp.setCode(raw);
        // آخرُ خانةٍ تكفي: لا يُترك صاحبُ الرمز يبحث لماذا ما زال زرُّ الإكمال معطَّلاً.
        if (code.length === OTP_LENGTH && code !== otp.code) void confirm(code);
    };

    const action: React.CSSProperties = {
        ...look.action, flex: '1 0 auto', padding: '0 14px', minHeight: 44, borderRadius: inputStyle.borderRadius,
        fontWeight: 800, fontSize: '0.82rem', fontFamily: 'inherit', letterSpacing: 0,
    };
    const row: React.CSSProperties = { display: 'flex', flexWrap: 'wrap', gap: 8, alignItems: 'stretch' };
    const wide: React.CSSProperties = { flex: '999 1 150px', minWidth: 0 };
    const line: React.CSSProperties = { marginTop: 8, fontSize: '0.8rem', lineHeight: 1.7, fontWeight: 700, letterSpacing: 0 };
    const checking = otp.busy === 'verify';
    const canConfirm = otp.code.length === OTP_LENGTH && !otp.busy;

    return (
        <div ref={rootRef} data-keep-page={otp.stage === 'sent' || otp.busy === 'send' ? '' : undefined}>
            <div style={row}>
                <div style={wide}>{field}</div>
                {!skip && otp.stage !== 'verified' && <SendButton otp={otp} say={say} ready={ready} style={action} onPress={() => { void send(); }} />}
            </div>
            {children}
            {otp.stage === 'sent' && (
                <div style={{ marginTop: 14 }}>
                    <label htmlFor="merchant-phone-code" style={labelStyle}>{say(['رمز التحقق', 'Verification code'])}</label>
                    <div style={row}>
                        <div style={wide}>
                            <input
                                id="merchant-phone-code"
                                ref={codeRef}
                                type="text"
                                inputMode="numeric"
                                autoComplete="one-time-code"
                                dir="ltr"
                                value={otp.code}
                                onChange={e => type(e.target.value)}
                                onKeyDown={e => { if (e.key === 'Enter') { e.preventDefault(); void confirm(); } }}
                                readOnly={checking}
                                aria-describedby="merchant-phone-note"
                                placeholder="— — — — — —"
                                style={{ ...inputStyle, textAlign: 'center', fontSize: '1.15rem', fontWeight: 800, letterSpacing: otp.code ? 6 : 1 }}
                            />
                        </div>
                        <button type="button" onClick={() => { void confirm(); }} disabled={!canConfirm}
                            style={{ ...action, opacity: canConfirm ? 1 : 0.6, cursor: canConfirm ? 'pointer' : 'not-allowed' }}>
                            {checking ? say(['جارٍ التحقق…', 'Checking…']) : say(OTP_LABELS.confirm)}
                        </button>
                    </div>
                </div>
            )}
            <div id="merchant-phone-note" ref={noteRef} role="status" tabIndex={-1} style={{ outline: 'none' }}>
                {/* `key`: جملةٌ تتكرّر بلفظها يقرؤها قارئُ الشاشة ثانيةً — عنصرٌ جديدٌ لا نصٌّ لم يتغيّر */}
                {otp.note && <div key={otp.run} style={{ ...line, color: otp.note.good ? look.good : look.bad }}>{otp.note.good ? '' : '⚠️ '}{say(otp.note.text)}</div>}
            </div>
            {(otp.stage === 'sent' || (otp.stage === 'idle' && otp.resendAt > 0)) && (
                <WaitLine otp={otp} say={say} style={{ ...line, marginTop: 4, color: look.dim, fontWeight: 600 }} />
            )}
        </div>
    );
};

export default MerchantPhoneStep;
