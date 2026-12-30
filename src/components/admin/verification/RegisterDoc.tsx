/**
 * صورةُ السجل داخل بطاقة الطلب (v17.54).
 *
 * كان «📄 صورة السجل» يفتح نافذةً خارج الموقع بعد نداءٍ للخادم، والجوّالُ يحجب نافذةً تُفتح بعد انتظار: «عند النقر على
 * صورة السجل المرفوع فانه لا يفتح شي» (ناصر). ⇒ يُجلب الملفُّ ويُرسم هنا، تحت ما كتبه التاجر، فتُقرأ الورقةُ والمكتوبُ معاً.
 *
 * 🪤 يُطلب عند الضغط لا عند الرسم (v17.18): الطابورُ قد يحمل عشراتِ الطلبات ولا يُفتح منه إلّا واحد.
 * 🪤 والملفُّ في الذاكرة وحدها: عنوانُه يموت بإغلاق البطاقة، ولا يخرج من الجهاز إلى أيّ طرف.
 * 🪤 ورابطُ الملفّ عمرُه على الخادم ساعة، والبطاقةُ قد تبقى مفتوحةً أطول: قبل أن يموت تُغلق المعاينةُ ويعود زرُّها، فيُطلب رابطٌ جديد.
 *
 * v17.55 — وملفُّ PDF تُرسم صفحتُه الأولى هنا كالصورة، وما يُرسم يُسلَّم لمن تحته (`children`) ليقرأه.
 */
import React from 'react';
import ImageZoomViewer from '../../ImageZoomViewer';
import { verificationRepository } from '../../../repositories/verificationRepository';
import { pdfPicture } from '../../../services/registerReader/pdf';
import { pictureFacts } from '../../../utils/fileKind';

/** `picture`: ما يُرسم ويُقرأ، و`null` لملفٍّ لم تُرسم صفحتُه. */
type Loaded = { url: string; picture: Blob | null; link: string; pdf: boolean; pages: number; until: number; hidden: '' | 'vast' | 'strange'; moving: boolean };
const LINK_LIFE = 50 * 60_000;
/** ما لا يُرسم يُنزَّل: المتصفّحُ يفتح رابطَه صفحةَ صورةٍ مكسورة لأن نوعَه المكتوب صورة. */
const asDownload = (link: string): string => `${link}${link.includes('?') ? '&' : '?'}download=`;
/** ما فوقه لا يُفكّ في الصفحة: الموقعُ يصغّر ما يُرفع منه إلى ١٦٠٠ بكسل، فهذه رُفعت من خارجه. */
const VAST = 50e6;

const button: React.CSSProperties = {
    minHeight: 44, padding: '9px 16px', borderRadius: 'var(--adm-r-sm)', border: '1px solid var(--adm-border)',
    background: 'var(--adm-surface-2)', color: 'var(--adm-fg)', fontWeight: 800, fontSize: '.82rem', fontFamily: 'inherit', cursor: 'pointer',
};
const note: React.CSSProperties = { fontSize: '.76rem', lineHeight: 1.8, color: 'var(--adm-fg-2)', fontWeight: 600 };
/** v17.56 (أمرُ ناصر) — التاجرُ لا يُخبَر بأن ملفَّه لا يُقرأ: يُقال هنا، ومعه ما يفعله المراجع والطلبُ أمامه لم يُبتّ. */
const ASK_AGAIN = '، أو ارفض الطلب بسبب «أخرى» واكتب للتاجر أن يرفع صورة واضحة للسجل.';

export const RegisterDoc: React.FC<{ path: string; waiting: boolean; children?: (picture: Blob) => React.ReactNode }> = ({ path, waiting, children }) => {
    const ask = waiting ? ASK_AGAIN : '.';
    const [doc, setDoc] = React.useState<Loaded | null>(null);
    const [state, setState] = React.useState<'shut' | 'busy' | 'lost' | 'open'>('shut');
    const [unseen, setUnseen] = React.useState(false);
    const [zoom, setZoom] = React.useState(false);
    const closed = React.useRef(new AbortController()), pressed = React.useRef(false), toggle = React.useRef<HTMLButtonElement>(null);
    const url = doc?.url, pdf = /\.pdf$/i.test(path);
    React.useEffect(() => { const here = closed.current = new AbortController(); return () => here.abort(); }, []);
    React.useEffect(() => () => { if (url) URL.revokeObjectURL(url); }, [url]);
    // الزرُّ الذي ضُغط يحلّ مكانَه غيرُه: يبقى التركيزُ في موضعه لمن يستعمل لوحةَ المفاتيح أو قارئَ الشاشة
    // 🪤 ومن انتقل والملفُّ في طريقه يُترك حيث هو: كان المؤشّرُ يُنتزع من حقل الاسم، فتضيع الحروفُ وتُخفي المسافةُ الصورة
    React.useEffect(() => {
        if (!pressed.current || state === 'busy') return;
        pressed.current = false;
        if (!document.activeElement || document.activeElement === document.body) toggle.current?.focus({ preventScroll: true });
    }, [state]);

    const linkUntil = state === 'open' && doc && (doc.pdf || unseen) ? doc.until : 0;
    React.useEffect(() => {
        if (!linkUntil) return;
        const t = setTimeout(() => { setZoom(false); setState('shut'); }, Math.max(0, linkUntil - Date.now()));
        return () => clearTimeout(t);
    }, [linkUntil]);

    const open = async () => {
        if (state === 'busy') return;   // الزرُّ لا يُعطَّل وهو يعمل: المعطَّلُ يفقد التركيز
        pressed.current = true;
        const { signal } = closed.current;
        if (doc && (doc.picture || !doc.pdf) && Date.now() < doc.until) { setState('open'); return; }   // ملفٌّ لم يُرسم يُعاد رسمُه
        setState('busy');
        const file = await verificationRepository.docFile(path);
        if (signal.aborted) return;
        if (!file) { setState('lost'); return; }
        const isPdf = file.blob.type === 'application/pdf' || pdf;
        // 🪤 ورأسٌ لا نعرفه (صيغةٌ أخرى رُفعت باسم JPEG من خارج شاشتنا) لا مقاسَ له ولا يُعرف أيتحرّك: يُفتح من الزرّ وحده
        const facts = isPdf ? null : await pictureFacts(file.blob).catch(() => null), hidden = isPdf ? '' : !facts ? 'strange' : facts.w * facts.h > VAST ? 'vast' : '';
        const drawn = isPdf ? await pdfPicture(file.blob, signal).catch(() => null) : hidden ? null : { picture: file.blob, pages: 1 };
        if (signal.aborted) return;
        setUnseen(!!hidden);
        const shown = drawn ? URL.createObjectURL(drawn.picture) : '';
        // 🪤 أُغلقت البطاقةُ والصورةُ في طريقها إلى الشاشة: لا أثرَ يُنظَّف، فتبقى في الذاكرة
        if (shown) signal.addEventListener('abort', () => URL.revokeObjectURL(shown), { once: true });
        setDoc({ url: shown, picture: drawn?.picture ?? null, link: file.url, pdf: isPdf, pages: drawn?.pages ?? 0, until: Date.now() + LINK_LIFE, hidden, moving: !!facts?.moving });
        setState('open');
    };

    if (state !== 'open' || !doc) {
        return (
            <div style={{ display: 'grid', gap: 6 }}>
                <button ref={toggle} type="button" onClick={open} aria-disabled={state === 'busy'} aria-busy={state === 'busy'} className="adm-focusable" style={{ ...button, cursor: state === 'busy' ? 'progress' : 'pointer' }}>
                    {state === 'busy' ? (pdf ? '⏳ نفتح الملف…' : '⏳ نفتح الصورة…') : state === 'lost' ? '🔄 إعادة المحاولة' : pdf ? '📄 اعرض ملف السجل' : '📄 اعرض صورة السجل'}
                </button>
                {state === 'lost' && (
                    <span role="alert" style={{ ...note, color: 'var(--adm-bad-fg)', fontWeight: 800 }}>
                        {pdf ? 'تعذّر فتح الملف.' : 'تعذّر فتح الصورة.'} تأكّد من الإنترنت ثم أعد المحاولة.
                    </span>
                )}
            </div>
        );
    }

    return (
        <div style={{ display: 'grid', gap: 10 }}>
            <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between', gap: 8 }}>
                <span style={{ fontSize: '.82rem', fontWeight: 900, color: 'var(--adm-fg)' }}>{doc.pdf ? '📄 الملف الذي رفعه التاجر' : '📄 الصورة التي رفعها التاجر'}</span>
                <button ref={toggle} type="button" onClick={() => { pressed.current = true; setState('shut'); }} className="adm-focusable" style={{ ...button, padding: '6px 12px' }}>إخفاء</button>
            </div>
            {doc.picture && !unseen && (
                <button type="button" onClick={() => setZoom(true)} aria-label="تكبير صورة السجل" className="adm-focusable" style={{
                    padding: 0, border: '1px solid var(--adm-border)', borderRadius: 'var(--adm-r-sm)', background: 'var(--adm-surface-3)', cursor: 'zoom-in', overflow: 'hidden',
                }}>
                    <img src={doc.url} alt="صورة السجل كما رفعها التاجر" onError={() => setUnseen(true)} style={{ display: 'block', width: '100%', maxHeight: '62vh', objectFit: 'contain' }} />
                </button>
            )}
            {doc.picture && !unseen && <span style={{ ...note, textAlign: 'center' }}>🔍 اضغط الصورة لتكبيرها{doc.pages > 1 ? '. هذه الصفحة الأولى، وبقيةُ الصفحات في الملف.' : ''}</span>}
            {doc.pdf && !doc.picture && <span style={note}>تعذّر عرض الملف هنا. افتحه من الزرّ وقارنه بما كتبه التاجر.</span>}
            {(doc.pdf || unseen) && (
                // رابطُ الملفّ لا نسختُه في الذاكرة: التطبيقُ المثبَّت لا يفتح `blob:`، ووسمُ الرابط يفتح بالضغطة نفسِها فلا يُحجب
                <a href={doc.pdf ? doc.link : asDownload(doc.link)} target="_blank" rel="noopener noreferrer" className="adm-focusable" style={{ ...button, textDecoration: 'none', textAlign: 'center' }}>
                    {doc.pdf ? '📄 افتح ملف السجل (PDF)' : '⬇️ نزّل الصورة'}
                </a>
            )}
            {doc.hidden === 'strange' && <span style={note}>⚠️ تعذّرت قراءة هذا الملف: ليس صورة نعرفها ولا ملف PDF. نزّله لتتأكد{ask}</span>}
            {doc.hidden === 'vast' && <span style={note}>⚠️ مقاس هذه الصورة كبير جدا فلم نعرضها. نزّلها لتراها{ask}</span>}
            {unseen && !doc.hidden && <span style={note}>⚠️ تعذّرت قراءة هذه الصورة، وقد يكون ملفها تالفا. نزّلها لتتأكد{ask}</span>}
            {doc.picture && !unseen && doc.moving && <span style={note}>⚠️ هذه صورة متحرّكة: قد يظهر فيها غير ما تراه الآن، فلم نقرأها. اطلب من التاجر صورة ثابتة.</span>}
            {doc.picture && !unseen && !doc.moving && children?.(doc.picture)}
            {zoom && <ImageZoomViewer images={[doc.url]} initialIndex={0} onClose={() => setZoom(false)} isRTL />}
        </div>
    );
};
