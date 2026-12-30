/**
 * ملفّاتُ القراءة: تُنزَّل حين يفتح المراجعُ صورةَ سجلٍّ لا قبلها، وتبقى في متصفّحه سنة.
 * 🪤 المتصفّحُ لا يسأل عنها ثانيةً ⇒ اسمُ مجلّدها بصمةُ محتواها: ما تغيّر منها ملفٌّ تغيّر الاسم (`scripts/test-register-files.js`).
 */
export const READER_FILES = '/models/ocr/611c82840f';

/** لا انتظارَ بلا نهاية: ما لم يأتِ في مهلته تعذّر، ويُعرض للمراجع زرُّ الإعادة. */
export const within = <T>(work: Promise<T>, ms: number, why: string): Promise<T> => {
    let timer: ReturnType<typeof setTimeout> | undefined;
    const late = new Promise<never>((_, no) => { timer = setTimeout(() => no(new Error(why)), ms); });
    return Promise.race([work, late]).finally(() => clearTimeout(timer));
};
export const DOWNLOAD = 45000;
