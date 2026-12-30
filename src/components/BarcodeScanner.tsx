import React, { useState, useRef, useEffect, useCallback } from 'react';
import { timeLeftLabel } from './HoldCountdown';
import jsQR from 'jsqr';
import { useApp } from '../context/AppContext';
import { useBooking, Booking } from '../hooks/useBooking';
import { thumbUrl, imgFallback } from '../utils/thumb';
import { normalizeArabicNumerals } from '../utils/helpers';
import { momentLabel, HOUR_MS } from '../utils/pickupWindow';
import { bookingRepository } from '../repositories/bookingRepository';
import { supabase } from '../services/supabaseClient';
import { logger } from '../utils/logger';
import { cancelOrderLabels } from '../utils/confirmLabels';

interface Props {
    isOpen: boolean;
    onClose: () => void;
}

const BarcodeScanner: React.FC<Props> = ({ isOpen, onClose }) => {
    const { language, customAlert, customConfirm } = useApp();
    const { bookings, completeBooking, cancelBooking } = useBooking();
    const [manualCode, setManualCode] = useState('');
    const [scanResult, setScanResult] = useState<Booking | null>(null);
    const [scanError, setScanError] = useState('');
    const [verified, setVerified] = useState(false);
    const [cameraActive, setCameraActive] = useState(false);
    const videoRef = useRef<HTMLVideoElement>(null);
    const canvasRef = useRef<HTMLCanvasElement>(null);
    const streamRef = useRef<MediaStream | null>(null);
    const rafRef = useRef<number | null>(null);
    const lastScanRef = useRef(0);

    const isRTL = language === 'ar';

    /** بحثٌ في الذاكرة: فوريّ، ويُصيب في الحالة الشائعة (طلبٌ حديث). */
    const lookupBooking = useCallback((code: string): Booking | undefined => {
        const c = code.trim();
        const upper = c.toUpperCase();
        return bookings.find(b =>
            b.barcode === upper ||
            b.backupCode === upper ||
            b.barcode === c ||
            b.backupCode === c
        );
    }, [bookings]);

    /**
     * v14.31 — ارتداد إلى القاعدة حين تفشل الذاكرة (طلب ناصر: «لا تحذف اي شيء»).
     *
     * 🪤 ما كان قبله: البحث في مصفوفة الحالة العامة وحدها، وهي **أحدث ٢٠٠ حجز**.
     * فحجزُ التاجر الحادي بعد المئتين لم يكن يُمسَح أبداً — والشاشة تقول «لم يتم
     * العثور على حجز بهذا الرمز» عن حجزٍ قائمٍ في القاعدة. (والبوت أسوأ: سقفه ٣٠.)
     * قِيس على الإنتاج: حجزٌ ترتيبه ٥٤ من الأحدث صار يُوجَد الآن.
     *
     * النداء **لا يقع إلا بعد فشل الذاكرة**، فالمسار الشائع بلا جولة شبكة.
     */
    const lookupRemote = useCallback(async (code: string): Promise<Booking | undefined> => {
        const c = code.trim();
        if (!c) return undefined;
        try {
            const { data, error } = await supabase.rpc('lookup_booking_by_code', { p_code: c });
            if (error) { logger.warn('lookup_booking_by_code:', error.message); return undefined; }
            const d: any = data || {};
            if (!d.found || !d.booking) return undefined;
            const b: any = d.booking;
            // 🔴 v17.58 — الطلبُ كاملاً: الجوابُ المصغّرُ بلا صورٍ ولا موعد، فكانت الشاشةُ تنهار عند رمز طلبٍ قديم أمام صاحبه.
            const whole = await bookingRepository.getByBarcode(b.barcode);
            if (whole) return whole as unknown as Booking;
            return {
                barcode: b.barcode,
                backupCode: b.backup_code,
                userId: '',
                storeId: '',
                dealId: b.deal_id,
                userName: b.user_name,
                userPhone: b.user_phone,
                bookedQuantity: Number(b.quantity) || 1,
                status: b.status,
                notes: b.notes || '',
                deal: { itemName: b.deal_name, images: [] } as any,
            } as unknown as Booking;
        } catch { return undefined; }
    }, []);

    const stopCamera = useCallback(() => {
        if (rafRef.current !== null) {
            cancelAnimationFrame(rafRef.current);
            rafRef.current = null;
        }
        if (streamRef.current) {
            streamRef.current.getTracks().forEach(track => track.stop());
            streamRef.current = null;
        }
        if (videoRef.current) {
            videoRef.current.srcObject = null;
        }
        setCameraActive(false);
    }, []);

    // Reset everything when the sheet is closed.
    useEffect(() => {
        if (!isOpen) {
            stopCamera();
            setScanResult(null);
            setScanError('');
            setManualCode('');
            setVerified(false);
        }
    }, [isOpen, stopCamera]);

    // Hard stop on unmount so the camera light never stays on.
    useEffect(() => () => stopCamera(), [stopCamera]);

    // الماسح الحيّ يقرأ عشرات الإطارات في الثانية. بلا هذا الحارس يُطلق كل
    // إطارٍ فاشل نداءً للقاعدة على نفس الرمز — عشرات النداءات لرمزٍ واحد.
    const remoteTriedRef = useRef<Set<string>>(new Set());

    const handleDetected = useCallback((raw: string) => {
        const code = (raw || '').trim();
        if (!code) return;
        const booking = lookupBooking(code);
        if (booking) {
            setScanResult(booking);
            setScanError('');
            stopCamera();
            return;
        }
        // غير موجود في الذاكرة: نسأل القاعدة مرّة واحدة لكل رمز.
        const key = code.toUpperCase();
        if (remoteTriedRef.current.has(key)) return;
        remoteTriedRef.current.add(key);
        lookupRemote(code).then(found => {
            if (!found) return;
            setScanResult(found);
            setScanError('');
            stopCamera();
        });
        // أثناء المسح الحيّ لا نُظهر خطأً: يبقى التاجر يوجّه الكاميرا بلا إزعاج.
    }, [lookupBooking, lookupRemote, stopCamera]);

    // Per-frame QR decode. Throttled to ~180ms so we don't burn battery
    // running jsQR on every animation frame; downscaled to 640px max side
    // which is plenty for QR while keeping decode fast on phones.
    const tick = useCallback(() => {
        const video = videoRef.current;
        const canvas = canvasRef.current;
        if (!video || !canvas || video.readyState < 2) {
            rafRef.current = requestAnimationFrame(tick);
            return;
        }
        const now = Date.now();
        if (now - lastScanRef.current >= 180) {
            lastScanRef.current = now;
            const vw = video.videoWidth;
            const vh = video.videoHeight;
            if (vw && vh) {
                const maxSide = 640;
                const scale = Math.min(1, maxSide / Math.max(vw, vh));
                const w = Math.round(vw * scale);
                const h = Math.round(vh * scale);
                canvas.width = w;
                canvas.height = h;
                const ctx = canvas.getContext('2d', { willReadFrequently: true });
                if (ctx) {
                    ctx.drawImage(video, 0, 0, w, h);
                    try {
                        const img = ctx.getImageData(0, 0, w, h);
                        const result = jsQR(img.data, w, h, { inversionAttempts: 'dontInvert' });
                        if (result && result.data) {
                            handleDetected(result.data);
                            return; // handleDetected stops the loop on a hit
                        }
                    } catch {
                        /* getImageData can throw mid-teardown — ignore and retry */
                    }
                }
            }
        }
        rafRef.current = requestAnimationFrame(tick);
    }, [handleDetected]);

    const startCamera = useCallback(async () => {
        try {
            // ═══════════════════════════════════════════════════════════════
            // v15.58 — داخل تطبيق المتجر: الماسحُ **الأصليّ** (ML Kit) أوّلاً.
            // 🔴 وهذا فرقٌ حقيقيّ لا تجميل: ماسحُ الويب أدناه يفكّ كلَّ إطارٍ
            //    برمجياً بـ`jsQR` على خيط الواجهة — بطيءٌ في ضوء المتجر
            //    الخافت، ويعجز عن الباركود الخطّيّ (Code128) تماماً.
            //    والأصليُّ مُسرَّعٌ بالعتاد ويقرأ QR و‍Code128 و‍EAN-13.
            // 🪤 و`undefined` تعني «تعذّر الأصليّ» فنكمل إلى ماسح الويب —
            //    ولا يُترك التاجرُ بلا وسيلة. و`null` تعني «ألغى المستخدم»
            //    فنتوقّف بهدوء. والفرقُ بينهما مقصود.
            // ═══════════════════════════════════════════════════════════════
            const { isNative, scanBarcodeNative } = await import('../native/capacitor');
            if (isNative()) {
                const code = await scanBarcodeNative();
                if (code === null) return;                 // ألغى
                if (typeof code === 'string' && code.trim()) {
                    setScanError('');
                    handleDetected(code.trim());
                    return;
                }
                // undefined ⇒ تعذّر الماسحُ الأصليّ، نُكمل إلى ماسح الويب
            }

            // On iOS/iPhone, getUserMedia ONLY works over HTTPS.
            if (window.location.protocol !== 'https:' && window.location.hostname !== 'localhost' && window.location.hostname !== '127.0.0.1') {
                setScanError(isRTL
                    ? '⚠️ الكاميرا تتطلب اتصالاً آمناً (HTTPS) لتعمل على الايفون. يرجى استخدام رابط يبدأ بـ https://'
                    : '⚠️ Camera access requires a secure connection (HTTPS) on iPhone. Please use a link starting with https://');
                return;
            }
            if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
                throw new Error('MediaDevices API not supported');
            }
            const stream = await navigator.mediaDevices.getUserMedia({
                video: {
                    facingMode: 'environment',
                    width: { ideal: 1280 },
                    height: { ideal: 720 }
                }
            });
            streamRef.current = stream;
            setScanError('');
            // The <video> is always mounted, but flipping this flag is what
            // triggers the bind+play+scan effect below. We intentionally do
            // NOT touch videoRef here — that was the original bug (ref was
            // null because the element only rendered after this state set).
            setCameraActive(true);
        } catch (err: any) {
            console.error('❌ Camera access error:', err);
            const msg = err.name === 'NotAllowedError'
                ? (isRTL ? 'يرجى السماح بالوصول للكاميرا من إعدادات المتصفح' : 'Please allow camera access in browser settings')
                : (isRTL ? 'تعذّر فتح الكاميرا. أغلق أيّ تطبيقٍ آخر يستعملها ثمّ أعد المحاولة، أو اكتب رمز الطلب بيدك.'
                    : 'Could not open the camera. Close any other app using it and try again, or type the order code.');
            setScanError(msg);
        }
    // 🪤 و`handleDetected` في الاعتماديّات لزوماً لا تجميلاً: صارت الدالّةُ
    //    تناديها في المسار الأصليّ، وإغفالُها يُجمّد نسخةً قديمةً من الحجوزات
    //    فيقول الماسحُ «رمزٌ غير معروف» عن حجزٍ ظهر للتوّ.
    }, [isRTL, handleDetected]);

    // Bind the live stream to the always-mounted <video> and kick off the
    // decode loop. Running this in an effect (after render) guarantees the
    // video element exists — the core fix for the blank viewfinder.
    useEffect(() => {
        if (!cameraActive) return;
        const video = videoRef.current;
        const stream = streamRef.current;
        if (!video || !stream) return;
        video.srcObject = stream;
        const p = video.play();
        if (p && typeof p.catch === 'function') p.catch(() => { /* iOS autoplay race — harmless */ });
        lastScanRef.current = 0;
        rafRef.current = requestAnimationFrame(tick);
        return () => {
            if (rafRef.current !== null) {
                cancelAnimationFrame(rafRef.current);
                rafRef.current = null;
            }
        };
    }, [cameraActive, tick]);

    const [searching, setSearching] = useState(false);
    const handleManualSearch = async () => {
        // 🔴 v14.98 — رقم الطلب صار أرقاماً، ولوحةُ المفاتيح العربية على آيفون
        //    تكتب «٤٨٢٧» لا «4827». والبحث في القاعدة
        //    (`lookup_booking_by_code`) يقارن بـ`upper()` لا بـ`taki_norm`،
        //    فرقمٌ عربيّ لا يطابق شيئاً ويردّ «لم يتم العثور على حجز» عن طلبٍ
        //    قائم — والتاجر يقف أمام العميل. ما كان هذا ممكناً حين كان الرمز
        //    حروفاً لاتينية؛ صار ممكناً اليوم، فيُوحَّد قبل السؤال.
        const code = normalizeArabicNumerals(manualCode).trim();
        if (!code || searching) return;
        const local = lookupBooking(code);
        if (local) {
            setScanResult(local); setScanError(''); stopCamera();
            return;
        }
        // الذاكرة لا تعرفه ⇒ نسأل القاعدة قبل أن ننفي وجوده.
        setSearching(true);
        const remote = await lookupRemote(code);
        setSearching(false);
        if (remote) {
            setScanResult(remote); setScanError(''); stopCamera();
        } else {
            setScanResult(null);
            setScanError(isRTL ? 'لم يتم العثور على حجز بهذا الرمز' : 'No booking found with this code');
        }
    };

    const handleVerify = async () => {
        if (!scanResult) return;
        // 🔴 v14.79 — كان النداء بلا `await` وشاشةُ «تم التحقّق» تظهر فوراً:
        //    القاعدة قد ترفض (حارس حالة · RLS · شبكة) فيرى التاجر نجاحاً
        //    ثم تحذيرَ فشلٍ خلفه، وقد سلّم البضاعة على الأوّل.
        const ok = await completeBooking(scanResult.barcode);
        if (!ok) return;   // الدالّة نفسها أبلغت بالسبب
        setVerified(true);
        setTimeout(() => {
            setVerified(false);
            setScanResult(null);
            setManualCode('');
        }, 3000);
    };

    const handleCancel = async () => {
        if (!scanResult) return;
        // This cancels the WHOLE order, not the scanner — confirm first so a
        // merchant who only wanted to close the scanner can't wipe the order
        // by accident.
        const ok = await customConfirm(isRTL
            ? '⚠️ سيتم إلغاء الطلب نهائياً وإعادة الكمية للمخزون، وسيُبلَّغ المشتري. هل أنت متأكد؟'
            : '⚠️ This will permanently cancel the order, restore the stock and notify the buyer. Are you sure?', cancelOrderLabels(isRTL));
        if (!ok) return;
        // cancelBooking centrally handles status sync, quantity restore, and notifying the buyer.
        // 🔴 v14.79 — «تم الإلغاء بنجاح» كانت تُقال **قبل** أن تردّ القاعدة،
        //    فيظهر تأكيدُ نجاحٍ ثم تحذيرُ فشلٍ يناقضه.
        const done = await cancelBooking(scanResult.barcode);
        if (!done) return;   // الدالّة نفسها أبلغت بالسبب
        customAlert(isRTL ? 'تم إلغاء الطلب بنجاح' : 'Order Cancelled Successfully');
        setScanResult(null);
        setManualCode('');
    };

    if (!isOpen) return null;

    const remaining = scanResult ? Math.max(0, scanResult.expiryTime - Date.now()) : 0;
    // v14.10 — ومهلة الطلب المدفوع أو المنطلق متوقّفة أصلاً فلا معنى لعدّها.
    const remainingLabel = timeLeftLabel(remaining, isRTL);
    const holdStopped = !!(scanResult && ((scanResult as any).paidAt || (scanResult as any).paid_at));
    /** ما أُغلق لا يُقال عنه «حجز صالح»، ولا يُعرض له زرٌّ يرفضه الخادم. */
    const closed = scanResult?.status === 'completed' ? 'done' : scanResult?.status === 'cancelled' ? 'off' : null;
    const picture = scanResult?.deal?.images?.[0];

    return (
        <div className="taki-overlay" style={{
            zIndex: 2000,
            background: 'rgba(0,0,0,0.7)', backdropFilter: 'blur(8px)',
        }}>
            <div className="taki-overlay-card" style={{
                background: 'var(--card-bg)', borderRadius: 28,
                width: '100%', maxWidth: 420, maxHeight: 'min(90vh, 100%)', overflow: 'auto',
                boxShadow: '0 20px 60px rgba(0,0,0,0.3)'
            }}>
                {/* Header */}
                <div style={{
                    background: 'linear-gradient(135deg, #0f172a, #334155)',
                    color: 'white', padding: '20px 24px',
                    borderRadius: '28px 28px 0 0',
                    display: 'flex', justifyContent: 'space-between', alignItems: 'center'
                }}>
                    <h2 style={{ fontSize: '1.1rem', fontWeight: 900 }}>
                        {isRTL ? '📷 سكانر الحجز' : '📷 Booking Scanner'}
                    </h2>
                    <button onClick={onClose} aria-label={isRTL ? 'إغلاق الماسح' : 'Close scanner'} style={{
                        background: 'rgba(100, 100, 100, 0.15)', border: 'none', color: 'white',
                        width: 36, height: 36, borderRadius: 12, fontSize: '1rem'
                    }}>✕</button>
                </div>

                <div style={{ padding: 24 }}>
                    {verified ? (
                        /* Success animation */
                        <div style={{ textAlign: 'center', padding: '40px 0' }}>
                            <div style={{ fontSize: '4rem', marginBottom: 16 }}>✅</div>
                            <div style={{ fontSize: '1.3rem', fontWeight: 900, color: 'var(--primary)', marginBottom: 8 }}>
                                {isRTL ? 'تم التحقق بنجاح!' : 'Verified Successfully!'}
                            </div>
                            <div style={{ color: 'var(--text-secondary)', fontWeight: 600 }}>
                                {isRTL ? 'تم تأكيد وصول المشتري' : 'Buyer arrival confirmed'}
                            </div>
                        </div>
                    ) : scanResult ? (
                        /* Booking Details */
                        <div>
                            <div style={{
                                background: 'var(--gray-50)', borderRadius: 16, padding: 16, marginBottom: 20,
                                border: `1.5px solid ${closed ? 'var(--danger)' : 'var(--primary)'}`, textAlign: 'center'
                            }}>
                                <div style={{ fontSize: '0.8rem', color: closed ? 'var(--danger)' : 'var(--primary)', fontWeight: 800 }}>
                                    {closed === 'done' ? (isRTL ? '☑️ سُلّم هذا الطلب من قبل' : '☑️ This order was already handed over')
                                        : closed ? (isRTL ? '⛔ هذا الطلب ملغى' : '⛔ This order is cancelled')
                                            : (isRTL ? '✅ حجز صالح' : '✅ Valid Booking')}
                                </div>
                            </div>

                            <div style={{ display: 'flex', gap: 15, marginBottom: 20, background: 'var(--gray-100)', borderRadius: 16, padding: 16 }}>
                                {picture && <img src={thumbUrl(picture)} onError={imgFallback(picture)} loading="lazy" alt=""
                                    style={{ width: 70, height: 70, borderRadius: 14, objectFit: 'cover' }} />}
                                <div>
                                    <div style={{ fontWeight: 900, color: 'var(--dark)', marginBottom: 4 }}>{scanResult.deal.itemName}</div>
                                    <div style={{ fontSize: '0.8rem', color: 'var(--text-secondary)', fontWeight: 700 }}>{scanResult.deal.shopName}</div>
                                    <div style={{ color: 'var(--primary)', fontWeight: 900, marginTop: 4 }}>{isRTL ? 'الكمية:' : 'Qty:'} {scanResult.bookedQuantity || 1}</div>
                                    {(scanResult.totalAmount ?? scanResult.deal.discountedPrice) != null && <div style={{ color: 'var(--danger)', fontWeight: 900, marginTop: 4 }}>{scanResult.totalAmount != null && (isRTL ? 'الإجمالي: ' : 'Total: ')}{scanResult.totalAmount ?? scanResult.deal.discountedPrice} {isRTL ? 'ر.س' : 'SAR'}</div>}
                                </div>
                            </div>

                            <div style={{ display: 'flex', gap: 12, marginBottom: 20 }}>
                                <div style={{ flex: 1, background: 'var(--gray-100)', borderRadius: 12, padding: 12, textAlign: 'center' }}>
                                    <div style={{ fontSize: '0.75rem', color: 'var(--text-secondary)', fontWeight: 700 }}>{isRTL ? 'الرمز' : 'Code'}</div>
                                    <div style={{ fontWeight: 900, fontFamily: 'monospace' }}>{scanResult.barcode}</div>
                                </div>
                                {/* وموعدٌ لم يصل لا يُقال عنه «منتهي» */}
                                {!closed && (holdStopped || Number.isFinite(scanResult.expiryTime)) && <div style={{ flex: 1, background: holdStopped ? '#dcfce7' : (remaining > 0 ? '#fef3c7' : '#fee2e2'), borderRadius: 12, padding: 12, textAlign: 'center' }}>
                                    <div style={{ fontSize: '0.75rem', color: 'var(--text-secondary)', fontWeight: 700 }}>
                                        {holdStopped ? (isRTL ? 'الحالة' : 'Status') : (isRTL ? 'الوقت المتبقي' : 'Time Left')}
                                    </div>
                                    <div style={{ fontWeight: 900, color: holdStopped ? '#166534' : (remaining > 0 ? '#92400e' : '#b91c1c') }}>
                                        {holdStopped
                                            ? (isRTL ? '🔒 مدفوع' : '🔒 Paid')
                                            : (remaining > 0 ? remainingLabel : (isRTL ? 'منتهي' : 'Expired'))}
                                    </div>
                                    {!holdStopped && remaining >= 24 * HOUR_MS && <div style={{ fontSize: '0.7rem', color: '#92400e', fontWeight: 700, marginTop: 4 }}>
                                        {isRTL ? 'حتى ' : 'until '}{momentLabel(scanResult.expiryTime, isRTL)}
                                    </div>}
                                </div>}
                            </div>

                            {closed ? (
                                <button onClick={() => { setScanResult(null); setManualCode(''); }} style={{
                                    width: '100%', padding: 16, borderRadius: 16, background: 'var(--primary)',
                                    color: 'white', fontWeight: 900, fontSize: '1rem', border: 'none'
                                }}>
                                    {isRTL ? 'مسح رمز آخر' : 'Scan another code'}
                                </button>
                            ) : <div style={{ display: 'flex', gap: 10 }}>
                                <button onClick={handleVerify} style={{
                                    flex: 2, padding: 16, borderRadius: 16,
                                    background: 'var(--primary)',
                                    color: 'white', fontWeight: 900, fontSize: '1.05rem', border: 'none'
                                }}>
                                    {isRTL ? '✅ تأكيد الوصول' : '✅ Confirm'}
                                </button>
                                <button onClick={handleCancel} style={{
                                    flex: 1, padding: 16, borderRadius: 16,
                                    background: 'rgba(239, 68, 68, 0.15)', color: 'var(--danger)',
                                    fontWeight: 900, fontSize: '0.9rem', border: 'none'
                                }}>
                                    {isRTL ? '❌ إلغاء الطلب' : '❌ Cancel Order'}
                                </button>
                            </div>}
                        </div>
                    ) : (
                        /* Scanner / Manual Input */
                        <div>
                            {/* Camera Section — the <video> is ALWAYS mounted so
                                its ref is available the instant the stream is
                                ready; the "open camera" button just overlays it
                                until the camera is live. */}
                            <div style={{
                                background: '#0f172a', borderRadius: 16, height: 220,
                                display: 'flex', alignItems: 'center', justifyContent: 'center',
                                marginBottom: 20, overflow: 'hidden', position: 'relative'
                            }}>
                                <video
                                    ref={videoRef}
                                    autoPlay
                                    playsInline
                                    muted
                                    style={{
                                        width: '100%', height: '100%', objectFit: 'cover',
                                        display: cameraActive ? 'block' : 'none'
                                    }}
                                />
                                <canvas ref={canvasRef} style={{ display: 'none' }} />

                                {!cameraActive && (
                                    <button onClick={startCamera} style={{
                                        position: 'absolute', inset: 0,
                                        background: 'rgba(80, 80, 90, 0.3)', border: '2px dashed rgba(80, 80, 95, 0.2)',
                                        color: 'white', borderRadius: 16,
                                        fontSize: '0.9rem', fontWeight: 800, display: 'flex', flexDirection: 'column',
                                        alignItems: 'center', justifyContent: 'center', gap: 8, cursor: 'pointer'
                                    }}>
                                        <span style={{ fontSize: '2rem' }}>📷</span>
                                        {isRTL ? 'فتح الكاميرا للمسح' : 'Open Camera to Scan'}
                                    </button>
                                )}

                                {/* Scan overlay frame + helper text */}
                                {cameraActive && (
                                    <>
                                        <div style={{
                                            position: 'absolute', top: '50%', left: '50%',
                                            transform: 'translate(-50%, -50%)',
                                            width: 170, height: 170,
                                            border: '3px solid var(--primary)',
                                            borderRadius: 20,
                                            boxShadow: '0 0 0 9999px rgba(0,0,0,0.35)'
                                        }} />
                                        <div style={{
                                            position: 'absolute', bottom: 10, left: 0, right: 0,
                                            textAlign: 'center', color: 'white', fontSize: '0.78rem',
                                            fontWeight: 700, textShadow: '0 1px 3px rgba(0,0,0,0.7)'
                                        }}>
                                            {isRTL ? 'وجّه الكاميرا نحو رمز QR الخاص بالحجز' : 'Point the camera at the booking QR code'}
                                        </div>
                                    </>
                                )}
                            </div>

                            {/* Divider */}
                            <div style={{ display: 'flex', alignItems: 'center', gap: 12, marginBottom: 20 }}>
                                <div style={{ flex: 1, height: 1, background: 'var(--gray-200)' }} />
                                <span style={{ color: 'var(--text-muted)', fontSize: '0.8rem', fontWeight: 700 }}>{isRTL ? 'أو أدخل الرمز يدوياً' : 'Or enter code manually'}</span>
                                <div style={{ flex: 1, height: 1, background: 'var(--gray-200)' }} />
                            </div>

                            {/* Manual Input */}
                            <div style={{ display: 'flex', gap: 10, marginBottom: 12 }}>
                                <input
                                    value={manualCode}
                                    onChange={e => setManualCode(e.target.value)}
                                    // v14.98 — «رقم الطلب» لا «الباركود»: الرمز صار أرقاماً فقط.
                                    // 🪤 ويبقى الحقل نصّاً حرّاً بلا inputMode="numeric" ولا فلترة:
                                    //    الطلبات السابقة رموزُها حروفٌ وأرقام وتبقى صالحة إلى الأبد،
                                    //    فحقلٌ رقميّ وحده يجعل التاجر عاجزاً عن تسليم طلبٍ قديم.
                                    placeholder={isRTL ? 'أدخل رقم الطلب أو الرمز الاحتياطي' : 'Enter order number or backup code'}
                                    style={{
                                        flex: 1, padding: '14px 16px', borderRadius: 14,
                                        border: '1.5px solid #334155',
                                        // Explicit dark field + WHITE text. With no
                                        // background set, an iPhone whose SYSTEM is in
                                        // dark mode painted this input black via the
                                        // native control while the app's manual
                                        // light-mode text stayed dark navy → the typed
                                        // code was invisible. Forcing our own colors
                                        // (and colorScheme:dark for caret/placeholder)
                                        // makes it readable in BOTH app modes.
                                        background: '#0f172a',
                                        color: '#ffffff',
                                        WebkitTextFillColor: '#ffffff',
                                        colorScheme: 'dark',
                                        caretColor: '#ffffff',
                                        fontSize: '0.95rem', fontWeight: 700, fontFamily: 'monospace',
                                        textAlign: 'center', letterSpacing: 2, outline: 'none'
                                    }}
                                    onKeyPress={e => e.key === 'Enter' && handleManualSearch()}
                                />
                            </div>
                            <button onClick={handleManualSearch} disabled={searching} style={{
                                width: '100%', padding: 14, borderRadius: 14,
                                background: searching ? 'var(--gray-400)' : 'var(--dark)', color: 'white',
                                fontWeight: 800, border: 'none', fontSize: '0.95rem',
                                cursor: searching ? 'default' : 'pointer',
                            }}>
                                {searching
                                    ? (isRTL ? '⏳ جارٍ البحث في السجلّ…' : '⏳ Searching the records…')
                                    : (isRTL ? '🔍 بحث عن الحجز' : '🔍 Search Booking')}
                            </button>

                            {scanError && (
                                <div style={{
                                    marginTop: 12, padding: 12, borderRadius: 12,
                                    background: 'rgba(239, 68, 68, 0.15)', color: 'var(--danger)', fontWeight: 700,
                                    fontSize: '0.85rem', textAlign: 'center'
                                }}>
                                    {scanError}
                                </div>
                            )}
                        </div>
                    )}
                </div>
            </div>
        </div>
    );
};

export default BarcodeScanner;
