/**
 * ما قُرئ من صورة السجل بجوار ما كتبه التاجر (v17.55).
 *
 * «يقرا صورة السجل اللي رفعها التاجر … من رقم واسم التاجر واسم المؤسسة … وقارن بينها» (ناصر).
 *
 * 🪤 تلميحٌ لا حُكم: لا يملأ «الاسم النظاميّ» ولا يعتمد ولا يرفض. والقصاصةُ مكبّرةٌ بجوار الرقم ليحكم النظر، فلا تضرّ قراءةٌ أخطأت.
 * 🪤 ولا يُقال «غيره» إلّا عمّا قُرئ بوضوحٍ في خانته: ما لم يُقرأ لا يُثبت شيئاً، وما قُرئ نصفُه ليس الاسمَ كلَّه.
 * 🪤 والرقمُ ورمزُ الورقة يظهران أوّلاً بلا محرّك القراءة، فإن تعذّر المحرّكُ على جهازٍ قديمٍ بقيا.
 */
import React from 'react';
import { CopyButton } from '../CopyButton';
import { toneBg, toneFg } from '../ui';
import type { Tone } from '../ui';
import { canRead, cropUrl, nameShot, openPage, quickLook, readNames } from '../../../services/registerReader';
import type { Page, Reading } from '../../../services/registerReader';
import { compareNumber, inOtherCell, joinNumbers, nearestFirst } from '../../../services/registerReader/numbers';
import type { NumberVerdict, ReadNumber } from '../../../services/registerReader/numbers';
import { compareName, comparePerson, digitsOf } from '../../../services/registerReader/certificate';
import type { CodeTarget, Field, NameVerdict } from '../../../services/registerReader/certificate';

const NUMBER: Record<NumberVerdict, { tone: Tone; say: string }> = {
    same: { tone: 'ok', say: '✅ الرقم نفسه في الصورة' },
    likely: { tone: 'info', say: '🔎 يبدو الرقم نفسه — تأكّد من القصاصة' },
    loose: { tone: 'warn', say: '🔎 الرقم مكتوبٌ في الصورة ولم نعرف خانته — تأكّد أنه رقم السجل، لا رقم هويةٍ أو هاتف' },
    different: { tone: 'bad', say: '⛔ في الصورة رقمٌ آخر' },
    'other-sort': { tone: 'warn', say: '⚠️ في الصورة رقمٌ من نوعٍ آخر' },
    unclear: { tone: 'neutral', say: 'لم يُقرأ الرقم بوضوح — قارن بعينك' },
};
type Pill = { tone: Tone; say: string };
/** كيف يُقال ما خلصت إليه مقارنةُ اسم. */
interface Talk {
    title: string;
    /** لمن الاسمُ المقابَل: عنوانُ سطره، وكيف تبدأ الجملةُ عنه. */
    from: string; wrote: string;
    says: Record<NameVerdict['is'], Pill>;
    /** ما زاد في الصورة · وُجد في غير موضعه · ولم تُعرف خانتُه. */
    beyond: string; elsewhere: Pill; also: string; somewhere: Pill;
}
const SHOP: Talk = {
    title: 'اسم المنشأة', from: 'كتبه التاجر', wrote: 'كتب التاجر', beyond: 'وفي الصورة كلمات لم يكتبها التاجر',
    says: {
        same: { tone: 'ok', say: '✅ الاسم نفسه في الصورة' },
        near: { tone: 'warn', say: '🔎 اسمٌ قريب — دقّق في الفرق' },
        other: { tone: 'bad', say: '⚠️ الاسم في الصورة غير الذي كتبه التاجر' },
        unclear: { tone: 'neutral', say: 'لم يُقرأ الاسم بوضوح — قارن بعينك' },
    },
    elsewhere: { tone: 'warn', say: '🔎 ما كتبه التاجر ليس في موضع الاسم — دقّق بعينك' }, also: 'وما كتبه التاجر مقروء في موضع آخر من الصورة',
    somewhere: { tone: 'warn', say: '🔎 الاسم مكتوبٌ في الصورة ولم نعرف خانته — تأكّد أنه اسم المنشأة، لا اسم صاحبها' },
};
/** صاحبُ السجل قد يكون غيرَ من فتح الحساب، وذلك جائز: يُقال ولا يُنذَر به. */
const HOLDER: Talk = {
    title: 'صاحب السجل', from: 'صاحب الحساب', wrote: 'في الحساب', beyond: 'وفي الصورة أيضا',
    says: {
        same: { tone: 'ok', say: '✅ هو اسم صاحب الحساب' },
        near: { tone: 'info', say: '🔎 قريبٌ من اسم صاحب الحساب' },
        other: { tone: 'warn', say: 'غير اسم صاحب الحساب — تأكّد من صلته بالمنشأة' },
        unclear: { tone: 'neutral', say: 'لم يُقرأ الاسم بوضوح — قارن بعينك' },
    },
    elsewhere: { tone: 'info', say: '🔎 اسم صاحب الحساب في موضعٍ آخر من الصورة' }, also: 'واسم صاحب الحساب مقروء في هذا الموضع',
    somewhere: { tone: 'info', say: '🔎 اسم صاحب الحساب مكتوبٌ في الصورة ولم نعرف خانته' },
};
const MANAGER: Talk = { ...HOLDER, title: 'المدير في السجل', says: { ...HOLDER.says, other: { tone: 'neutral', say: 'غير اسم صاحب الحساب، والمدير قد يكون غير المالك' } } };
const PART: Pill = { tone: 'warn', say: '🔎 ما قُرئ من الاسم هو نفسه، وقد تكون له بقيّةٌ في الصورة — انظر القصاصة' };
const OTHER_SCRIPT: Pill = { tone: 'neutral', say: 'كُتب الاسمان بلغتين مختلفتين — قارن بعينك' };
const CODE: Record<CodeTarget['kind'], { tone: Tone; say: string }> = {
    official: { tone: 'ok', say: 'رمز الصورة يقود إلى الموقع الرسمي للسجل التجاري. افتحه وقارن الاسم والرقم اللذين فيه بما كتبه التاجر.' },
    gov: { tone: 'info', say: 'رمز الصورة يقود إلى موقعٍ حكومي، وليس موقع السجل التجاري المعروف.' },
    other: { tone: 'bad', say: '⚠️ رمز الصورة يقود إلى موقعٍ غير حكومي. لا تعتمد عليه.' },
    text: { tone: 'warn', say: 'رمز الصورة لا يحمل رابطاً يُفتح.' },
};

const box: React.CSSProperties = { display: 'grid', gap: 7, padding: '10px 12px', background: 'var(--adm-surface-2)', border: '1px solid var(--adm-border)', borderRadius: 'var(--adm-r-sm)' };
const meta: React.CSSProperties = { fontSize: '.7rem', fontWeight: 800, color: 'var(--adm-fg-3)' };
const value: React.CSSProperties = { fontSize: '.88rem', fontWeight: 800, color: 'var(--adm-fg)', wordBreak: 'break-word' };
const note: React.CSSProperties = { fontSize: '.76rem', lineHeight: 1.8, color: 'var(--adm-fg-2)', fontWeight: 600 };
const strip: React.CSSProperties = { flexBasis: '100%', maxWidth: '100%', objectFit: 'contain', objectPosition: 'right', background: '#ffffff', borderRadius: 6 };
/** قصاصةُ الاسم بحجم كلام البطاقة. 🪤 وكانت تُحشر في عرضها: اسمٌ من ثمانين حرفاً صار خيطاً لا يُقرأ على الجوّال، والبطاقةُ تقول «انظر القصاصة». */
const NameShot: React.FC<{ src: string; tall: number }> = ({ src, tall }) => {
    const [cut, setCut] = React.useState(false), frame = React.useRef<HTMLElement | null>(null);
    const measure = React.useCallback(() => { const f = frame.current; setCut(!!f && f.scrollWidth > f.clientWidth + 2); }, []);
    // ويُدار الجوّالُ فيضيق ما كان يتّسع
    React.useEffect(() => { window.addEventListener('resize', measure); return () => window.removeEventListener('resize', measure); }, [measure]);
    return (
        <>
            <div tabIndex={0} role="group" aria-label="قصاصةُ الاسم مكبّرةً من الصورة" className="adm-focusable" style={{ overflowX: 'auto', background: '#ffffff', borderRadius: 6 }}>
                <img src={src} alt="" onLoad={(e) => { frame.current = e.currentTarget.parentElement; measure(); }} style={{ display: 'block', height: Math.round(15 * tall), maxWidth: 'none' }} />
            </div>
            {cut && <span style={note}>↔️ اسحب القصاصة لترى بقيتها.</span>}
        </>
    );
};
const digits: React.CSSProperties = { ...value, fontVariantNumeric: 'tabular-nums', letterSpacing: '.03em' };

/** ما خلصت إليه المقارنة. جملةٌ تلتفّ في الشاشة الضيّقة، و`AdmPill` لا تلتفّ. */
const Verdict: React.FC<{ tone: Tone; say: string }> = ({ tone, say }) => (
    <span style={{ justifySelf: 'start', padding: '5px 12px', borderRadius: 12, fontSize: '.78rem', fontWeight: 800, lineHeight: 1.7, color: toneFg(tone), background: toneBg(tone) }}>{say}</span>
);

/** سطرٌ من المقارنة: من أين، وما هو. */
const Side: React.FC<{ from: string; children: React.ReactNode }> = ({ from, children }) => (
    <div style={{ display: 'grid', gridTemplateColumns: '84px 1fr', gap: 8, alignItems: 'center' }}>
        <span style={meta}>{from}</span>
        <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 7 }}>{children}</div>
    </div>
);
const Title: React.FC<{ children: React.ReactNode }> = ({ children }) => <span style={{ fontSize: '.78rem', fontWeight: 900, color: 'var(--adm-fg)' }}>{children}</span>;

const NumberPart: React.FC<{ typed: string; page: Page; read: ReadNumber[]; busy: boolean }> = ({ typed, page, read, busy }) => {
    const near = React.useMemo(() => nearestFirst(typed, read).slice(0, 2).map((n) => ({ ...n, crop: cropUrl(page, n.box) })), [typed, page, read]);
    const verdict = compareNumber(typed, read), unified = digitsOf(typed).trim()[0] === '7', elsewhere = inOtherCell(typed, read);
    // المحرّكُ لم يفرغ وقد يجد ما فات النظرةَ الأولى: لا يُقال «لم يُقرأ» قبله
    const wait = busy && (verdict === 'unclear' || verdict === 'other-sort');
    return (
        <div style={box}>
            <Title>رقم السجل</Title>
            <Side from="كتبه التاجر"><span dir="ltr" style={digits}>{typed}</span><CopyButton value={typed} label="الرقم الذي كتبه التاجر" size="xs" /></Side>
            {near.map((n) => (
                <Side key={`${n.value}·${n.box.y0}`} from="في الصورة">
                    {n.value ? <><span dir="ltr" style={digits}>{n.value}</span><CopyButton value={n.value} label="الرقم الذي في الصورة" size="xs" /></> : <span style={note}>لم يُقرأ</span>}
                    {n.value && !n.sure && <span style={note}>(غير مؤكّد)</span>}
                    {n.crop && <img src={n.crop} alt="قصاصةُ الرقم مكبّرةً من الصورة" style={{ ...strip, maxHeight: 64 }} />}
                </Side>
            ))}
            {wait ? <span role="status" style={note}>⏳ نتحقّق من الرقم…</span> : <Verdict {...NUMBER[verdict]} />}
            {elsewhere && <span style={note}>الرقم الذي كتبه التاجر موجود في الصورة في خانة غير خانة السجل، كالهوية أو الهاتف.</span>}
            {!wait && !elsewhere && verdict === 'other-sort' && (
                <span style={note}>
                    {unified
                        ? 'قُرئ في الصورة رقمُ سجلٍّ قديم، ولم يُقرأ فيها الرقمُ الوطني الموحد الذي كتبه التاجر. تأكّد من صفحة السجل أنهما لمنشأةٍ واحدة.'
                        : 'قُرئ في الصورة الرقمُ الوطني الموحد، ولم يُقرأ فيها الرقمُ الذي كتبه التاجر. تأكّد من صفحة السجل أنهما لمنشأةٍ واحدة.'}
                </span>
            )}
        </div>
    );
};

const NamePart: React.FC<{ talk: Talk; typed: string | null; verdict: NameVerdict; shot?: { src: string; tall: number } | null; children?: React.ReactNode }> = ({ talk, typed, verdict, shot, children }) => {
    const { is, look, more, moved, also, read, torn } = verdict, near = is === 'near', same = is === 'same';
    const pill = also ? talk.elsewhere : verdict.script ? OTHER_SCRIPT : same && verdict.loose ? talk.somewhere : same && torn ? PART : talk.says[is];
    return (
        <div style={box}>
            <Title>{talk.title}</Title>
            <Side from={talk.from}><span style={value}>{typed || '—'}</span></Side>
            <Side from="في الصورة"><span style={value}>{read || 'لم يُقرأ'}</span></Side>
            {shot && <NameShot {...shot} />}
            {typed && <Verdict {...pill} />}
            {(near || (is === 'other' && look.length === 1)) && look.map((w, i) => <span key={`${i}·${w.word}`} style={note}>{w.near ? `${talk.wrote} «${w.word}» وفي الصورة «${w.near}»` : `${talk.wrote} «${w.word}»، ولم تُقرأ هذه الكلمة في الصورة`}</span>)}
            {near && more.length > 0 && <span style={note}>{talk.beyond}: {more.join('، ')}</span>}
            {near && moved.length > 0 && <span style={note}>كلمات في الاسمين بترتيب مختلف: {moved.join('، ')}</span>}
            {also && <span style={note}>{talk.also}: «{also}»</span>}
            {torn && <span style={note}>بجوار الاسم في الصورة كتابةٌ قد تكون بقيّتَه: انظر القصاصة.</span>}
            {children}
        </div>
    );
};

export const RegisterReading: React.FC<{ picture: Blob; number: string; name: string | null; owner: string | null }> = ({ picture, number, name, owner }) => {
    const [seen, setSeen] = React.useState<{ page: Page; numbers: ReadNumber[] } | null>(null);
    const [full, setFull] = React.useState<Reading | null>(null);
    const [lost, setLost] = React.useState<'' | 'all' | 'names' | 'digits'>('');
    const [turn, setTurn] = React.useState(0);

    React.useEffect(() => {
        const off = new AbortController(), gone = () => off.signal.aborted;
        setSeen(null); setFull(null); setLost('');
        (async () => {
            const page = await openPage(picture), numbers = gone() ? null : await quickLook(page, off.signal).catch(() => null);
            if (gone()) return;
            setSeen({ page, numbers: numbers || [] });   // ورمزُ الورقة يبقى ولو تعذّرت الأرقام
            const read = await readNames(page, { name, owner }, off.signal).catch(() => null);
            if (gone()) return;
            setFull(read);
            setLost(!read ? 'names' : numbers || read.numbers ? '' : 'digits');
        })().catch(() => { if (!gone()) setLost('all'); });
        return () => off.abort();
    }, [picture, name, owner, turn]);

    const numbers = React.useMemo(() => (seen && full ? joinNumbers(seen.numbers, full.numbers || []) : seen?.numbers || []), [seen, full]);
    const code = seen?.page.code, holder = full && comparePerson(owner, full.person, full);
    const named = full && compareName(name, full.claim, full.name);
    const shots = React.useMemo(() => { const of = (field?: Field | null) => (seen && field ? nameShot(seen.page, field) : null); return { name: of(full?.name), owner: of(full?.owner), manager: of(full?.manager) }; }, [seen, full]);
    const again = <button type="button" onClick={() => setTurn(turn + 1)} className="adm-focusable" style={{ minHeight: 44, padding: '9px 16px', borderRadius: 'var(--adm-r-sm)', border: '1px solid var(--adm-border)', background: 'var(--adm-surface-2)', color: 'var(--adm-fg)', fontWeight: 800, fontSize: '.82rem', fontFamily: 'inherit', cursor: 'pointer' }}>🔄 إعادة القراءة</button>;

    return (
        <section aria-label="قراءة صورة السجل" aria-busy={!lost && !full} style={{ display: 'grid', gap: 10 }}>
            <span style={{ fontSize: '.82rem', fontWeight: 900, color: 'var(--adm-fg)' }}>🔎 ما قُرئ من الصورة</span>
            {lost === 'all' && <><span role="alert" style={note}>تعذّرت قراءة الصورة على هذا الجهاز. قارنها بعينك بما كتبه التاجر، أو أعد القراءة.</span>{again}</>}
            {!lost && !seen && <span role="status" style={note}>⏳ نقرأ الصورة على جهازك…</span>}
            {seen && (
                <>
                    {full && !full.isRegister && <Verdict tone="warn" say="⚠️ لم نقرأ في الصورة عبارات السجل التجاري — تأكّد بعينك أنها صورة سجل" />}
                    <NumberPart typed={number} page={seen.page} read={numbers} busy={!full && !lost} />
                    {full && named && <NamePart talk={SHOP} typed={name} verdict={named} shot={shots.name} />}
                    {full && holder && (holder.role || holder.is !== 'unclear') && (
                        <NamePart talk={holder.role === 'manager' ? MANAGER : HOLDER} typed={owner} verdict={holder} shot={holder.role && shots[holder.role]}>
                            {holder.role === 'manager' && <span style={note}>{full.owner ? `والمالك في الصورة: «${full.owner.value}»` : 'ولم يُقرأ في الصورة اسمُ المالك.'}</span>}
                        </NamePart>
                    )}
                    {full && holder && !holder.role && holder.is === 'unclear' && <span style={note}>لم يُقرأ في الصورة اسمُ صاحب السجل.</span>}
                    {!full && !lost && <span role="status" style={note}>⏳ نقرأ الاسم…</span>}
                    {lost === 'digits' && <><span role="alert" style={note}>تعذّرت قراءة الرقم. قارنه بعينك، أو تأكّد من الإنترنت ثم أعد القراءة.</span>{again}</>}
                    {lost === 'names' && <><span role="alert" style={note}>{canRead() ? 'تعذّرت قراءة الاسم. قارنه بعينك، أو تأكّد من الإنترنت ثم أعد القراءة.' : 'قراءة الاسم لا تعمل على هذا الجهاز لأن نظامه قديم. قارنه بعينك.'}</span>{canRead() && again}</>}
                    {seen.page.codeLost && <span role="alert" style={note}>لم يكتمل تنزيل قارئ الرمز، فقد تنقص القراءة. تأكّد من الإنترنت وحدّث الصفحة.</span>}
                    {!seen.page.codeLost && <div style={box}>
                        <Title>رمز الصورة (QR)</Title>
                        {code ? <span style={{ ...note, color: `var(--adm-${CODE[code.kind].tone}-fg)`, fontWeight: 800 }}>{CODE[code.kind].say}</span> : <span style={note}>لم يُقرأ في الصورة رمز.</span>}
                        {code?.host && <span dir="ltr" style={{ ...note, textAlign: 'right', wordBreak: 'break-all' }}>{code.host}</span>}
                        {code?.url && (
                            <a href={code.url} target="_blank" rel="noopener noreferrer" className="adm-focusable" style={{ display: 'block', textAlign: 'center', padding: '12px 16px', textDecoration: 'none', borderRadius: 'var(--adm-r-sm)', background: 'var(--adm-accent)', color: '#ffffff', fontSize: '.86rem', fontWeight: 900 }}>
                                افتح رمز الصورة ↗
                            </a>
                        )}
                    </div>}
                    <span style={note}>القراءة آليّةٌ وقد تخطئ، والصورةُ المزوّرة تُقرأ كالصحيحة: الحكمُ لعينك وللموقع الرسمي.</span>
                </>
            )}
        </section>
    );
};

export default RegisterReading;
