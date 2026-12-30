import { READER_FILES, within } from './files';
import { rowOf } from './cells';
import type { Row, Word } from './certificate';
import { boxOf } from './picture';
import type { Box, Grey } from './picture';

/**
 * محرّكُ قراءة النصّ (Tesseract) في خيط عملٍ على جهاز المراجع (v17.55): ملفّاتُه من موقعنا، والصورةُ لا تخرج من الجهاز.
 *
 * 🪤 خيطٌ من عنوانٍ (لا `blob:`) شرط: يأخذ سياسةَ الأمان من ردّه هو (`vercel.json`)، فيُؤذَن له وحده بـWebAssembly ولا يُؤذَن لصفحةٍ من الموقع.
 * 🪤 ونخاطب خيطَ المكتبة مباشرةً برسائله (نسختُها مثبَّتةٌ وبصمةُ ملفّها محروسة) لا بواجهتها: الواجهةُ لا تُسلّم الخيطَ قبل أن يجهز، فما
 *    تعثّر تحميلُه بقي حيّاً بعد إغلاق البطاقة، وزاد واحدٌ مع كلّ إعادة (قِيس: ستّةٌ بعد ستّ). ومساراتُها الغائبةُ تطلبها من مستودعٍ عامّ.
 * 🪤 ولا يجيب إن مُنع — لا خطأَ ولا ردّ (قِيس) ⇒ لكلّ انتظارٍ مهلة، تُجدَّد ما دام يُخبر بتقدّمه.
 */
export interface Engine {
    /** `block`: قطعةٌ واحدةٌ من نصٍّ بدل صفحة. */
    read: (im: Grey, block?: boolean) => Promise<Row[]>;
    close: () => void;
}

/** صمتُه قبل أن يُعدّ متعثّراً، وأطولُ قراءةٍ ولو بقي يخبر بتقدّمه: صفحةٌ مرصوصةٌ بالكلام ليست شهادةَ سجلّ. */
const PATIENCE = 45000, LONGEST = 60000;
/** برنامجٌ من سطرٍ يجمع ستّةَ عشر بايتاً معاً: ما لا يقبله لا يشغّل المحرّك (آيفون قبل iOS 16.4). */
const SIMD = new Uint8Array([0, 97, 115, 109, 1, 0, 0, 0, 1, 5, 1, 96, 0, 1, 123, 3, 2, 1, 0, 10, 10, 1, 8, 0, 65, 0, 253, 15, 253, 98, 11]);
export const canRead = (): boolean => { try { return WebAssembly.validate(SIMD); } catch { return typeof WebAssembly === 'object'; } };   // سؤالٌ مُنع ⇒ يُجرَّب

/** المحرّكُ يقرأ «لا» الملتصقةَ علامةَ ضربٍ أحياناً («ا×ختبار»): لا علامةَ ضربٍ في وسط كلمةٍ عربيّة. */
const lamAlef = (word: string) => (/[\u0621-\u064A]/.test(word) ? word.replace(/×/g, 'لا') : word);
const middle = (a: number[]) => a.slice().sort((x, y) => x - y)[a.length >> 1];

/** يجمع ما وقف على ارتفاعٍ واحد (العنوانُ وقيمتُه) في صفّ، اليمينُ أوّلاً. 🪤 وكلماتُ السطر تبقى بترتيب المحرّك: مواضعُها في السطر العربيّ لا يُعتمد عليها (قِيس). */
export const rowsOf = (lines: Word[][]): Row[] => {
    const parts = lines.map((words) => ({
        words, box: boxOf(words), mid: middle(words.map((w) => (w.y0 + w.y1) / 2)), tall: middle(words.map((w) => w.y1 - w.y0)),
    })).filter((p) => p.tall > 5).sort((a, b) => a.mid - b.mid);
    const out: { mid: number; tall: number; cells: typeof parts }[] = [];
    for (const p of parts) {
        const beside = (c: (typeof parts)[number]) => Math.min(c.box.x1, p.box.x1) - Math.max(c.box.x0, p.box.x0) < Math.min(c.box.x1 - c.box.x0, p.box.x1 - p.box.x0) * 0.3;
        const row = out.find((q) => Math.abs(q.mid - p.mid) < Math.min(q.tall, p.tall) * 0.6 && q.cells.every(beside));
        if (row) row.cells.push(p); else out.push({ mid: p.mid, tall: p.tall, cells: [p] });
    }
    return out.map(({ cells }) => rowOf(cells.sort((a, b) => b.box.x0 + b.box.x1 - a.box.x0 - a.box.x1).flatMap((c) => c.words))).sort((a, b) => a.box.y0 + a.box.y1 - b.box.y0 - b.box.y1);
};

/** ما يردّ به المحرّكُ من صفحةٍ قرأها. */
interface Seen { blocks: { paragraphs: { lines: { words: { text: string; confidence: number; bbox: Box }[] }[] }[] }[] | null }
interface Reply { jobId: string; status: 'resolve' | 'reject' | 'progress'; data: unknown }
const MODEL = 'arabic_lite', PAGE = '4', BLOCK = '6';

/** يجهّز المحرّك. وكلُّ نهايةٍ — إغلاقٌ أو تعثّرٌ أو صمتٌ أو إلغاءُ `signal` — تُنهي الخيطَ وتردّ على من ينتظره. */
export const openEngine = async (signal?: AbortSignal): Promise<Engine> => {
    if (!canRead()) throw new Error('NO_WASM');
    if (signal?.aborted) throw new Error('OCR_CLOSED');
    const thread = new Worker(`${READER_FILES}/worker.min.js`), asked = new Map<string, { ok: (data: unknown) => void; no: (e: Error) => void }>();
    let over: Error | null = null, count = 0, timer: ReturnType<typeof setTimeout> | undefined;
    const end = (why: Error) => {
        if (over) return;
        over = why;
        clearTimeout(timer);
        signal?.removeEventListener('abort', close);
        thread.terminate();
        asked.forEach((one) => one.no(why));
        asked.clear();
    };
    const close = () => end(new Error('OCR_CLOSED'));
    const alive = () => { clearTimeout(timer); if (asked.size) timer = setTimeout(() => end(new Error('OCR_TIMEOUT')), PATIENCE); };
    const ask = (action: string, payload: object) => new Promise<unknown>((ok, no) => {
        if (over) { no(over); return; }
        const jobId = String(++count);
        asked.set(jobId, { ok, no });
        alive();
        thread.postMessage({ workerId: 'reader', jobId, action, payload });
    });
    thread.onmessage = ({ data }: MessageEvent<Reply>) => {
        const one = asked.get(data.jobId);
        if (one && data.status !== 'progress') {
            asked.delete(data.jobId);
            if (data.status === 'resolve') one.ok(data.data); else one.no(new Error(`OCR ${String(data.data)}`));
        }
        alive();
    };
    thread.onerror = () => end(new Error('OCR_WORKER'));
    signal?.addEventListener('abort', close);
    try {
        await ask('load', { options: { lstmOnly: true, corePath: `${READER_FILES}/tesseract-core-simd-lstm.js`, logging: false } });
        await ask('loadLanguage', { langs: [MODEL], options: { langPath: READER_FILES, cacheMethod: 'none', gzip: true, lstmOnly: true } });
        await ask('initialize', { langs: [MODEL], oem: 1, config: {} });
    } catch (e) { end(e as Error); throw e; }
    return {
        close,
        read: async (im, block = false) => {
            await ask('setParameters', { params: { tessedit_pageseg_mode: block ? BLOCK : PAGE, user_defined_dpi: '300' } });
            const head = new TextEncoder().encode(`P5\n${im.w} ${im.h}\n255\n`), image = new Uint8Array(head.length + im.g.length);
            image.set(head);
            image.set(im.g, head.length);
            const { blocks } = await within(ask('recognize', { image, options: {}, output: { text: false, blocks: true } }), LONGEST, 'OCR_TIMEOUT').catch((e) => { end(e); throw e; }) as Seen;
            const lines = (blocks || []).flatMap((b) => b.paragraphs).flatMap((p) => p.lines);
            return rowsOf(lines.map((l) => l.words.filter((w) => w.text.trim()).map((w) => ({ text: lamAlef(w.text), conf: w.confidence, ...w.bbox }))).filter((l) => l.length));
        },
    };
};
