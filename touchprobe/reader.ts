import { canRead, openPage, quickLook, readNames } from '../src/services/registerReader';

/**
 * 🔬 مسبارُ قراءة صورة السجل **داخل التطبيق** — يُحقن في نسخة المحاكي وحدها، ولا يدخل الإنتاجَ ولا حزمةَ المتجر.
 *
 * القارئُ المشحونُ نفسُه على ورقةٍ مصنوعةٍ تُرسم هنا (الاسمُ والرقمُ مصنوعان). والمتصفّحُ يعمل فيه من موقعنا بردٍّ يأذن لخيطه وحده بـWebAssembly؛
 * وفي التطبيق لا ردودَ لملفّاته، والصفحةُ نفسُها ممنوعةٌ منه — فلا يُعرف أيعمل هناك إلّا بتشغيله. والسجلُّ سطرٌ واحد: `TAKI_READER {json}`.
 */
const NUMBER = '7000001235', NAME = 'مؤسسة النور للتجارة', OWNER = 'سالم أحمد الفلاني';

const sheet = (): Promise<Blob> => {
    const c = document.createElement('canvas'); c.width = 1240; c.height = 1754;
    const g = c.getContext('2d')!;
    g.fillStyle = '#fff'; g.fillRect(0, 0, c.width, c.height);
    g.fillStyle = '#1c1c1c'; g.direction = 'rtl'; g.textAlign = 'right'; g.textBaseline = 'alphabetic';
    const put = (text: string, y: number, size = 34, x = 1120, bold = false) => { g.font = `${bold ? 700 : 400} ${size}px "Geeza Pro", "Noto Naskh Arabic", Arial, sans-serif`; g.fillText(text, x, y); };
    put('وزارة التجارة', 170, 40, 760, true);
    put('شهادة السجل التجاري', 250, 46, 820, true);
    const row = (label: string, value: string, y: number) => { put(label, y); put(value, y, 34, 760); };
    row('الرقم الوطني الموحد', NUMBER, 430);
    row('الاسم التجاري', NAME, 530);
    row('نوع المنشأة', 'مؤسسة فردية', 630);
    row('اسم المالك', OWNER, 730);
    row('حالة السجل', 'نشط', 830);
    put('هذه ورقةٌ تجريبية لقياس القراءة وليست وثيقة', 1500, 28, 960);
    return new Promise((ok, no) => c.toBlob((b) => (b ? ok(b) : no(new Error('NO_BLOB'))), 'image/png'));
};

const say = (m: object) => { console.log(`TAKI_READER ${JSON.stringify(m)}`); };
const start = async () => {
    const t0 = performance.now(), ms = () => Math.round(performance.now() - t0), out: Record<string, unknown> = { origin: location.origin, can: canRead() };
    try {
        const page = await openPage(await sheet());
        out.page = `${page.im.w}x${page.im.h}`; out.code = page.codeLost ? 'ملفُّ الرمز لم يصل' : 'وصل';
        const quick = await quickLook(page);
        out.quick = quick.map((n) => n.value).join('،'); out.quickMs = ms();
        const got = await readNames(page, { name: NAME, owner: OWNER });
        out.name = got.name?.value ?? null; out.owner = got.owner?.value ?? null; out.numbers = got.numbers?.map((n) => n.value).join('،') ?? null; out.allMs = ms();
        out.ok = out.name === NAME && out.owner === OWNER && String(out.numbers).includes(NUMBER) && String(out.quick).includes(NUMBER);
    } catch (e) { out.ok = false; out.error = String((e as Error)?.message || e).slice(0, 160); out.allMs = ms(); }
    say(out);
};
if (document.readyState === 'complete') setTimeout(start, 4000); else addEventListener('load', () => setTimeout(start, 4000));
