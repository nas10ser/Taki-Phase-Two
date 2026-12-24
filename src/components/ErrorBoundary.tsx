import React, { Component, ErrorInfo, ReactNode } from "react";
import { captureError } from "../services/sentry";

interface Props {
  children: ReactNode;
}

interface State {
  hasError: boolean;
  error: Error | null;
  componentStack: string | null;
  reloading: boolean;
}

// A stale build trying to lazy-load a chunk that the new deploy renamed.
// «Importing a module script failed» + bare «Load failed» are iOS Safari's
// wording for the same failure — without them iPhones got the generic error
// screen instead of the silent auto-recovery (v12.36 fix, seen live by the
// owner right after the v12.35 deploy).
const isChunkError = (err?: Error | null): boolean =>
  err?.name === 'ChunkLoadError' ||
  /Loading chunk|Failed to fetch dynamically imported module|error loading dynamically imported module|Importing a module script failed|^Load failed$/i.test(err?.message ?? '');

// Guard so a genuinely broken build can't reload-loop forever. If we already
// auto-recovered within this window and STILL hit a chunk error, we stop and
// show the manual button instead of thrashing.
const RECOVER_KEY = 'TAKI_CHUNK_AUTO_RECOVER_AT';
const RECOVER_COOLDOWN_MS = 25_000;

/** سقفُ سؤال الخادم قبل إعادة التحميل: شبكةٌ معلَّقة لا تُبقي صاحبَها أمام دائرةٍ تدور. */
const ASK_MS = 4_000;

class ErrorBoundary extends Component<Props, State> {
  public state: State = {
    hasError: false,
    error: null,
    componentStack: null,
    reloading: false,
  };

  public static getDerivedStateFromError(error: Error): State {
    // For a chunk error we've almost certainly just deployed — recover
    // automatically instead of parking the user on a manual "reload" screen,
    // UNLESS we already tried very recently (loop protection).
    let recentlyRecovered = false;
    try {
      const last = Number(sessionStorage.getItem(RECOVER_KEY) || '0');
      recentlyRecovered = Date.now() - last < RECOVER_COOLDOWN_MS;
    } catch { /* private mode */ }
    return { hasError: true, error, componentStack: null, reloading: isChunkError(error) && !recentlyRecovered };
  }

  public componentDidCatch(error: Error, errorInfo: ErrorInfo) {
    console.error("Uncaught error:", error, errorInfo);
    // Chunk errors are an expected side effect of shipping a new build while
    // someone has the app open — not a real bug. Don't page Sentry for them.
    if (!isChunkError(error)) {
      captureError(error, { componentStack: errorInfo.componentStack });
    }
    this.setState({ componentStack: errorInfo.componentStack ?? null });

    if (this.state.reloading) {
      try { sessionStorage.setItem(RECOVER_KEY, String(Date.now())); } catch { /* ignore */ }
      void this.handleReload();
    }
  }

  private handleReset = () => {
    this.setState({ hasError: false, error: null, componentStack: null, reloading: false });
  };

  /**
   * شاشةٌ لم تُحمَّل: نشرةٌ جديدة بدّلت ملفّاتها، أو انقطعت الشبكة — والخطأُ واحد. فيُسأل الخادم: أجاب ⇒ يُمحى مخزونُ
   * الجهاز وتُقرأ النسخةُ الجديدة · لم يُجب ⇒ لا يُمسّ شيء، فيُقدّم العاملُ شاشةَ «لا يوجد اتصال» من مخزونه. وبلا عاملٍ
   * (متصفّحٌ داخل تطبيقٍ آخر) إعادةُ التحميل صفحةٌ بيضاء، فتبقى هذه الشاشةُ وزرُّها.
   *
   * 🪤 ولا يُلغى العاملُ أبداً (كان يُلغى حتى v17.36): بإلغائه تغيب شاشةُ الانقطاع، ويسقط معه اشتراكُ إشعارات الجهاز.
   */
  private handleReload = async () => {
    this.setState({ reloading: true });
    const answered = await Promise.race([
      fetch(`/sw.js?_v=${Date.now()}`, { cache: 'no-store' }).then((r) => r.ok, () => false),
      new Promise<boolean>((done) => { setTimeout(() => done(false), ASK_MS); }),
    ]);
    if (!answered && !navigator.serviceWorker?.controller) { this.setState({ reloading: false }); return; }
    try {
      if (answered && 'caches' in window) for (const key of await caches.keys()) await caches.delete(key);
    } catch { /* تخزينٌ ممنوع */ }
    window.location.reload();
  };

  public render() {
    if (this.state.hasError) {
      const err = this.state.error;
      const isChunkLoadError = isChunkError(err);

      // Reload in progress — a calm splash instead of the technical screen. v12.06
      // v14.63 — شاشة الخطأ كانت عربية بالكامل بلا وعيٍ باللغة، وهي **أسوأ
      // لحظة** لجدار نصٍّ لا يقرؤه المستخدم. ومكوّن الصنف لا يستطيع `useApp`،
      // لكنّ وسم `<html lang>` صار يتبع اللغة منذ هذا الإصدار — فهو المصدر.
      const isRTL = (() => {
        try { return (document.documentElement.lang || 'ar') !== 'en'; } catch { return true; }
      })();
      const t = (ar: string, en: string) => (isRTL ? ar : en);

      if (this.state.reloading) {
        return (
          <div style={{ padding: 20, background: 'var(--body-bg)', color: 'var(--text-primary)', minHeight: '100vh', display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', textAlign: 'center', direction: isRTL ? 'rtl' : 'ltr' }}>
            <div style={{ width: 46, height: 46, border: '4px solid var(--border-color)', borderTopColor: 'var(--primary)', borderRadius: '50%', animation: 'taki-eb-spin 0.9s linear infinite' }} />
            <style>{`@keyframes taki-eb-spin{to{transform:rotate(360deg)}}`}</style>
            <h1 style={{ fontSize: '1.25rem', marginTop: 22, fontWeight: 800 }}>{t('لحظات…', 'One moment…')}</h1>
            <p style={{ fontSize: '0.9rem', color: 'var(--text-secondary)', marginTop: 8, maxWidth: 360 }}>
              {t('نعيد تحميل هذه الشاشة.', 'Reloading this screen.')}
            </p>
          </div>
        );
      }

      return (
        <div style={{ padding: 20, background: 'var(--body-bg)', color: 'var(--text-primary)', minHeight: '100vh', display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', textAlign: 'center', direction: isRTL ? 'rtl' : 'ltr' }}>
          <div style={{ fontSize: '4rem', marginBottom: 12 }}>{isChunkLoadError ? '🔄' : '⚠️'}</div>
          <h1 style={{ fontSize: '1.5rem', marginBottom: 10, fontWeight: 800 }}>
            {isChunkLoadError
              ? t('لم تُفتح هذه الشاشة', 'This screen didn’t load')
              : t('حدث خطأ غير متوقع', 'Something went wrong')}
          </h1>
          <p style={{ fontSize: '0.9rem', color: 'var(--text-secondary)', marginBottom: 20, maxWidth: 480 }}>
            {isChunkLoadError
              ? t('انقطع الاتصال، أو صدرت نسخة أحدث من تاكي. تأكّد من الإنترنت ثمّ اضغط «إعادة التحميل».',
                  'The connection dropped, or a newer version of TAKI was released. Check your internet, then tap “Reload”.')
              : t('نأسف على ذلك. اضغط «متابعة» لتكمل من حيث توقفت، أو «إعادة التحميل».',
                  'Sorry about that. Tap “Continue” to pick up where you left off, or “Reload”.')}
          </p>
          <details style={{ background: 'var(--card-bg)', padding: 14, borderRadius: 12, width: '100%', maxWidth: 'min(600px, calc(100vw - 24px))', textAlign: isRTL ? 'right' : 'left', border: '1px solid var(--border-color)', marginBottom: 16 }}>
            <summary style={{ cursor: 'pointer', fontSize: '0.8rem', fontWeight: 700, color: 'var(--text-secondary)' }}>
              🔍 {t('تفاصيل تقنية (للنسخ)', 'Technical details (to copy)')}
            </summary>
            <pre style={{ marginTop: 10, fontSize: '0.75rem', whiteSpace: 'pre-wrap', wordBreak: 'break-word', color: 'var(--danger)' }}>
              {err?.toString() ?? '(no error)'}
            </pre>
            {this.state.componentStack && (
              <pre style={{ marginTop: 8, fontSize: '0.75rem', whiteSpace: 'pre-wrap', wordBreak: 'break-word', color: 'var(--text-secondary)', maxHeight: 200, overflow: 'auto' }}>
                {this.state.componentStack}
              </pre>
            )}
          </details>
          <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap', justifyContent: 'center' }}>
            {!isChunkLoadError && (
              <button
                onClick={this.handleReset}
                style={{ padding: '12px 24px', borderRadius: 12, border: '1.5px solid var(--border-color)', background: 'var(--card-bg)', color: 'var(--text-primary)', fontSize: '0.9rem', fontWeight: 700, cursor: 'pointer' }}
              >
                ↩️ {t('متابعة', 'Continue')}
              </button>
            )}
            <button
              onClick={this.handleReload}
              style={{ padding: '12px 24px', borderRadius: 12, border: 'none', background: 'var(--primary)', color: 'white', fontSize: '0.9rem', fontWeight: 800, cursor: 'pointer' }}
            >
              🔄 {t('إعادة التحميل', 'Reload')}
            </button>
          </div>
        </div>
      );
    }

    return this.props.children;
  }
}

export default ErrorBoundary;
