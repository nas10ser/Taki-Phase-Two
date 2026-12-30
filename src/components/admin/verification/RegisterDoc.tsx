/**
 * صورةُ السجل داخل بطاقة الطلب (v17.54).
 *
 * كان «📄 صورة السجل» يفتح نافذةً خارج الموقع بعد نداءٍ للخادم، والجوّالُ يحجب نافذةً تُفتح بعد انتظار: «عند النقر على
 * صورة السجل المرفوع فانه لا يفتح شي» (ناصر). ⇒ يُجلب الملفُّ ويُرسم هنا، تحت ما كتبه التاجر، فتُقرأ الورقةُ والمكتوبُ معاً.
 *
 * 🪤 يُطلب عند الضغط لا عند الرسم (v17.18): الطابورُ قد يحمل عشراتِ الطلبات ولا يُفتح منه إلّا واحد.
 * 🪤 والملفُّ في الذاكرة وحدها: عنوانُه يموت بإغلاق البطاقة، ولا يخرج من الجهاز إلى أيّ طرف.
 * 🪤 ورابطُ الملفّ عمرُه على الخادم ساعة، والبطاقةُ قد تبقى مفتوحةً أطول: قبل أن يموت تُغلق المعاينةُ ويعود زرُّها، فيُطلب رابطٌ جديد.
 */
import React from 'react';
import ImageZoomViewer from '../../ImageZoomViewer';
import { verificationRepository } from '../../../repositories/verificationRepository';

type Loaded = { url: string; link: string; pdf: boolean; until: number };
const LINK_LIFE = 50 * 60_000;

const button: React.CSSProperties = {
    minHeight: 44, padding: '9px 16px', borderRadius: 'var(--adm-r-sm)', border: '1px solid var(--adm-border)',
    background: 'var(--adm-surface-2)', color: 'var(--adm-fg)', fontWeight: 800, fontSize: '.82rem', fontFamily: 'inherit', cursor: 'pointer',
};
const note: React.CSSProperties = { fontSize: '.76rem', lineHeight: 1.8, color: 'var(--adm-fg-2)', fontWeight: 600 };

export const RegisterDoc: React.FC<{ path: string }> = ({ path }) => {
    const [doc, setDoc] = React.useState<Loaded | null>(null);
    const [state, setState] = React.useState<'shut' | 'busy' | 'lost' | 'open'>('shut');
    const [unseen, setUnseen] = React.useState(false);
    const [zoom, setZoom] = React.useState(false);
    const alive = React.useRef(true), pressed = React.useRef(false), toggle = React.useRef<HTMLButtonElement>(null);
    const url = doc?.url, pdf = /\.pdf$/i.test(path);
    React.useEffect(() => { alive.current = true; return () => { alive.current = false; }; }, []);
    React.useEffect(() => () => { if (url) URL.revokeObjectURL(url); }, [url]);
    // الزرُّ الذي ضُغط يحلّ مكانَه غيرُه: يبقى التركيزُ في موضعه لمن يستعمل لوحةَ المفاتيح أو قارئَ الشاشة
    React.useEffect(() => { if (pressed.current && state !== 'busy') { pressed.current = false; toggle.current?.focus({ preventScroll: true }); } }, [state]);

    const linkUntil = state === 'open' && doc && (doc.pdf || unseen) ? doc.until : 0;
    React.useEffect(() => {
        if (!linkUntil) return;
        const t = setTimeout(() => setState('shut'), Math.max(0, linkUntil - Date.now()));
        return () => clearTimeout(t);
    }, [linkUntil]);

    const open = async () => {
        if (state === 'busy') return;   // الزرُّ لا يُعطَّل وهو يعمل: المعطَّلُ يفقد التركيز
        pressed.current = true;
        if (doc && Date.now() < doc.until) { setState('open'); return; }
        setState('busy');
        const file = await verificationRepository.docFile(path);
        if (!alive.current) return;
        if (!file) { setState('lost'); return; }
        setUnseen(false);
        setDoc({ url: URL.createObjectURL(file.blob), link: file.url, pdf: file.blob.type === 'application/pdf' || pdf, until: Date.now() + LINK_LIFE });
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
            {!doc.pdf && !unseen && (
                <button type="button" onClick={() => setZoom(true)} aria-label="تكبير صورة السجل" className="adm-focusable" style={{
                    padding: 0, border: '1px solid var(--adm-border)', borderRadius: 'var(--adm-r-sm)', background: 'var(--adm-surface-3)', cursor: 'zoom-in', overflow: 'hidden',
                }}>
                    <img src={doc.url} alt="صورة السجل كما رفعها التاجر" onError={() => setUnseen(true)} style={{ display: 'block', width: '100%', maxHeight: '62vh', objectFit: 'contain' }} />
                </button>
            )}
            {!doc.pdf && !unseen && <span style={{ ...note, textAlign: 'center' }}>🔍 اضغط الصورة لتكبيرها</span>}
            {(doc.pdf || unseen) && (
                // رابطُ الملفّ لا نسختُه في الذاكرة: التطبيقُ المثبَّت لا يفتح `blob:`، ووسمُ الرابط يفتح بالضغطة نفسِها فلا يُحجب
                <a href={doc.link} target="_blank" rel="noopener noreferrer" className="adm-focusable" style={{ ...button, textDecoration: 'none', textAlign: 'center' }}>
                    {doc.pdf ? '📄 افتح ملف السجل (PDF)' : '⬇️ نزّل الصورة'}
                </a>
            )}
            {unseen && <span style={note}>تعذّر عرض هذه الصورة، وقد يكون ملفها تالفا. نزّلها لتتأكد، أو اطلب من التاجر أن يرفعها من جديد.</span>}
            {zoom && <ImageZoomViewer images={[doc.url]} initialIndex={0} onClose={() => setZoom(false)} isRTL />}
        </div>
    );
};
