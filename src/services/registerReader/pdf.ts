import { DOWNLOAD, READER_FILES, within } from './files';

/**
 * أوّلُ صفحةٍ من ملفّ السجل صورةً (v17.55): يراها المراجعُ في مكانها وتُقرأ كغيرها. المكتبةُ (pdf.js) من موقعنا وتُنزَّل عند أوّل ملفٍّ منها.
 *
 * 🪤 نصُّ الملفّ لا يُعتمد عليه: أرقامُه صحيحةٌ وعربيّتُه مكسورة (قِيس) ⇒ تُرسم الصفحةُ وتُقرأ صورةً.
 * 🪤 ملفٌّ من تاجرٍ لا نعرفه: بلا نماذجَ ولا روابطَ ولا تنفيذ. والعنوانُ مسارٌ يُحسب وقت التشغيل عمداً، فلا يدخل الملفّان حزمةَ الموقع ويبقيان نسختين متطابقتين.
 */
interface Orders { fnArray: number[]; argsArray: unknown[] }
type Stored = Iterable<[string, unknown]>;
interface PdfPage {
    getOperatorList: (o: { annotationMode: number }) => Promise<Orders>;
    objs: Stored; commonObjs: Stored;
    getViewport: (o: { scale: number }) => { width: number; height: number };
    render: (o: { canvas: HTMLCanvasElement; viewport: unknown; background: string; annotationMode: number }) => {
        promise: Promise<void>; isWorkerRendering: boolean; onContinue: ((go: () => void) => void) | null; cancel: () => void;
    };
}
interface PdfTask { promise: Promise<{ numPages: number; getPage: (n: number) => Promise<PdfPage> }>; destroy: () => Promise<void> }
interface PdfLibrary {
    GlobalWorkerOptions: { rendererPorts: Worker[] };
    PDFWorker: { create: (o: { port: Worker }) => unknown };
    OPS: { beginGroup: number; endGroup: number };
    getDocument: (o: Record<string, unknown>) => PdfTask;
}

const LONG = 2200, PATIENCE = 20000;
/** ما كُتب في خانات نموذجٍ أو خُتم فوق الصفحة يُرسم معها. 🪤 بغيره يرى المراجعُ «اسم المنشأة:» وبعدها فراغٌ، وفي الملفّ اسم. */
const ALL = 1;
const file = (name: string) => `${READER_FILES}/${name}`;

let again = 0;
/** 🪤 ملفٌّ تعذّر تنزيلُه قد يحفظه المتصفّحُ متعذّراً بعنوانه ⇒ يُسأل بعده بعنوانٍ آخر. */
const library = async (): Promise<PdfLibrary> => {
    const from = file('pdf.min.js') + (again ? `?again=${again}` : '');
    return within<PdfLibrary>(import(/* webpackIgnore: true */ from), DOWNLOAD, 'PDF_LIBRARY').catch((e) => { again++; throw e; });
};

/**
 * ملفٌّ صُنع ليملأ الذاكرة: طبقاتٌ شفّافةٌ بعضُها في بعض، ولكلٍّ منها لوحةٌ بمقاس الصفحة. تُقرأ أوامرُ الصفحة قبل رسمها.
 * 🪤 والنقوشُ قد يذكر بعضُها بعضاً عشراتِ المرّات ⇒ كلُّ قائمةٍ تُحسب مرّةً واحدة: كان هذا الفحصُ نفسُه يجمّد اللوحةَ من ملفٍّ بأربعة كيلوبايتات.
 */
const trap = async ({ OPS }: PdfLibrary, page: PdfPage): Promise<boolean> => {
    const known = new Map<Orders, number>();
    /** أعمقُ طبقةٍ في طبقة، ومنها ما خُبّئ في نقشٍ يُكرَّر. */
    const layers = (list: Orders): number => {
        const had = known.get(list);
        if (had !== undefined) return had;
        let deep = 0, most = 0;
        list.fnArray.forEach((fn, i) => {
            if (fn === OPS.beginGroup) deep++; else if (fn === OPS.endGroup) deep--;
            const args = list.argsArray[i], inside = Array.isArray(args) && args[0] === 'TilingPattern' ? 1 + layers(args[2] as Orders) : 0;
            most = Math.max(most, deep + inside);
        });
        known.set(list, most);
        return most;
    };
    let most = layers(await page.getOperatorList({ annotationMode: ALL }));
    for (const store of [page.objs, page.commonObjs]) for (const [, thing] of store) {
        const glyphs = (thing as { charProcOperatorList?: Map<string, Orders> } | null)?.charProcOperatorList;   // حروفٌ تُرسم أوامرَ لا خطّاً
        if (glyphs) for (const one of glyphs.values()) most = Math.max(most, layers(one));
    }
    return most > 12;
};

/** لا شيء على الصفحة: ورقةٌ فارغة، أو صورةٌ أكبرُ من الحدّ أُسقطت منها ⇒ لا تُعرض بيضاءَ كأنها السجل. */
const blank = (canvas: HTMLCanvasElement): boolean => {
    const ink = canvas.getContext('2d')!.getImageData(0, 0, canvas.width, canvas.height).data;
    for (let i = 0; i < ink.length; i += 4) if (ink[i] < 240 || ink[i + 1] < 240 || ink[i + 2] < 240) return false;
    return true;
};

/**
 * 🔴 الملفُّ يُقرأ ويُرسم في خيطين من عندنا لا في خيط الصفحة، ويُنهيان مع كلّ نهاية: أمرُ رسمٍ واحدٌ طويلٌ كان يجمّد اللوحةَ ولا توقفه مهلة.
 * 🪤 والمكتبةُ إن تعذّر خيطُها عادت إلى خيط الصفحة من تلقائها ⇒ يُسأل قبل أوّل أمر (`isWorkerRendering`)، وإلّا لم يُرسم.
 */
export const pdfPicture = async (pdf: Blob, signal?: AbortSignal): Promise<{ picture: Blob; pages: number }> => {
    const threads: Worker[] = [], fonts = new Set(document.fonts);
    let task: PdfTask | undefined, stop: (why: Error) => void = () => {};
    const stopped = new Promise<never>((_, no) => { stop = no; }), leave = () => stop(new Error('PDF_LEFT'));
    /** 🪤 يُعطى الخيطُ للمكتبة بعد أن يُجيب: صبرُها عليه خمسُ ثوانٍ، والشبكةُ البطيئةُ تحتاج أكثر. */
    const start = (name: string) => new Promise<void>((ok) => {
        const thread = new Worker(file(name), { type: 'module' });
        threads.push(thread);
        thread.addEventListener('error', () => stop(new Error('PDF_THREAD')));
        thread.addEventListener('message', () => ok(), { once: true });
    });
    const draw = async (lib: PdfLibrary) => {
        lib.GlobalWorkerOptions.rendererPorts = [threads[1]];
        task = lib.getDocument({
            data: new Uint8Array(await pdf.arrayBuffer()), worker: lib.PDFWorker.create({ port: threads[0] }), wasmUrl: file(''),
            enableXfa: false, isEvalSupported: false, disableAutoFetch: true, stopAtErrors: false,
            maxImageSize: 5e7,   // صورةٌ أكبرُ منه لا تُرسم
            canvasMaxAreaInBytes: 48e6,   // وما فوق هذا يُصغَّر في خيطه قبل أن يُسلَّم: صورةٌ تكذب في مقاسها بلغت أربعةَ غيغابايت فصارت ٠٫٦، والمسحُ الضوئيُّ السليمُ أسرع
        });
        const doc = await task.promise, page = await doc.getPage(1), size = page.getViewport({ scale: 1 });
        if (await trap(lib, page)) throw new Error('PDF_TRAP');
        const viewport = page.getViewport({ scale: LONG / Math.max(size.width, size.height) });
        const canvas = document.createElement('canvas');
        canvas.width = Math.round(viewport.width); canvas.height = Math.round(viewport.height);
        try {
            const drawing = page.render({ canvas, viewport, background: '#fff', annotationMode: ALL });
            drawing.onContinue = (go) => { if (drawing.isWorkerRendering) go(); else drawing.cancel(); };
            await drawing.promise;
            if (blank(canvas)) throw new Error('PDF_BLANK');
            const picture = await new Promise<Blob | null>((ok) => { canvas.toBlob(ok, 'image/png'); });
            if (!picture) throw new Error('PDF_DRAW');
            return { picture, pages: doc.numPages };
        } finally { canvas.width = 0; canvas.height = 0; }
    };
    if (signal?.aborted) throw new Error('PDF_LEFT');
    signal?.addEventListener('abort', leave);
    try {
        const lib = await Promise.race([library(), stopped]);
        await within(Promise.race([Promise.all([start('pdf.worker.min.js'), start('pdf.renderer.min.js')]), stopped]), DOWNLOAD, 'PDF_THREAD');
        return await within(Promise.race([draw(lib), stopped]), PATIENCE, 'PDF_TIMEOUT');
    } finally {
        signal?.removeEventListener('abort', leave);
        void task?.destroy().catch(() => {});
        for (const thread of threads) thread.terminate();
        // 🪤 `destroy` يحذف خطوطَ الملفّ بعد ردّ خيطٍ أُنهي قبل أن يردّ: تبقى في الصفحة ما عاشت
        for (const face of [...document.fonts]) if (!fonts.has(face)) document.fonts.delete(face);
    }
};
