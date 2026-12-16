import { prepareCrDoc, isValidSaudiNid, CR_DOC_MAX_BYTES } from '../src/utils/crDoc';

/**
 * 🔬 مسبارُ تنفيذٍ حقيقيّ — يُشغّل `prepareCrDoc` نفسَها في متصفّحٍ حقيقيّ
 *    على صورةٍ بمقاس كاميرا هاتف، ويطبع **الأرقامَ المقيسة** لا الظنون.
 *    يُقرأ مخرجُه بـ`--dump-dom`.
 */
const lines: string[] = [];
const say = (s: string) => { lines.push(s); (document.getElementById('out') as HTMLElement).textContent = lines.join('\n'); };

/** صورةٌ بمقاس كاميرا هاتف وفيها نصٌّ دقيق — لنقيس هل بقي مقروءاً. */
async function photo(w: number, h: number): Promise<File> {
    const c = document.createElement('canvas'); c.width = w; c.height = h;
    const x = c.getContext('2d')!;
    // ضجيجٌ غيرُ قابلٍ للضغط، فالحجمُ الخامُ واقعيٌّ لا صفحةٌ بيضاء
    const img = x.createImageData(w, h);
    let seed = 7;
    for (let i = 0; i < img.data.length; i += 4) {
        seed = (seed * 1103515245 + 12345) & 0x7fffffff;
        const v = 140 + (seed % 90);
        img.data[i] = v; img.data[i + 1] = v; img.data[i + 2] = v; img.data[i + 3] = 255;
    }
    x.putImageData(img, 0, 0);
    x.fillStyle = '#000'; x.font = `${Math.round(h / 40)}px serif`;
    x.fillText('سجل تجاري ١٠١٠١٢٣٤٥٦', 40, Math.round(h / 3));
    const blob: Blob = await new Promise((r) => c.toBlob((b) => r(b!), 'image/jpeg', 0.95));
    return new File([blob], 'cr.jpg', { type: 'image/jpeg' });
}

async function dims(f: File): Promise<string> {
    const b = await createImageBitmap(f);
    const d = `${b.width}×${b.height}`; b.close(); return d;
}

(async () => {
    try {
        // ① صورةُ هاتفٍ كبيرة ⇒ يجب أن تُقبل وتَصغُر
        const big = await photo(4032, 3024);
        const r1 = await prepareCrDoc(big, true);
        say(`① الخام: ${(big.size / 1048576).toFixed(2)} م.ب · ${await dims(big)}`);
        if (r1.ok) {
            say(`   ⇒ بعد الضغط: ${(r1.file.size / 1024).toFixed(0)} ك.ب · ${await dims(r1.file)} · ${r1.file.type}`);
            say(`   نسبةُ التوفير: ${(100 - (r1.file.size / big.size) * 100).toFixed(1)}٪`);
            say(`   والسقفُ ${(CR_DOC_MAX_BYTES / 1048576)} م.ب ⇒ ${r1.file.size <= CR_DOC_MAX_BYTES ? 'مقبول' : '✗ تجاوز'}`);
            say(`   والخامُ وحده كان ${big.size > CR_DOC_MAX_BYTES ? 'يتجاوز السقف ⇒ قياسُ الخام كان سيرفض صورةً سليمة' : 'تحت السقف'}`);
        } else say(`   ✗ رُفضت: ${r1.error}`);

        // ② PDF يمرّ كما هو
        const pdf = new File([new Uint8Array(120 * 1024)], 'cr.pdf', { type: 'application/pdf' });
        const r2 = await prepareCrDoc(pdf, true);
        say(`② PDF ١٢٠ ك.ب ⇒ ${r2.ok ? 'مقبول · ' + (r2.file.size / 1024).toFixed(0) + ' ك.ب (بلا ضغط)' : '✗ ' + r2.error}`);

        // ③ PDF ضخمٌ يُرفض برسالةٍ مفهومة
        const huge = new File([new Uint8Array(3 * 1024 * 1024)], 'big.pdf', { type: 'application/pdf' });
        const r3 = await prepareCrDoc(huge, true);
        say(`③ PDF ٣ م.ب ⇒ ${r3.ok ? '✗ قُبل وكان يجب رفضُه' : 'رُفض: ' + r3.error}`);

        // ④ الهويّة
        const nid = [['1012345678', true], ['2098765432', true], ['3012345678', false],
            ['101234567', false], ['10123456789', false], ['', false]] as const;
        const bad = nid.filter(([v, want]) => isValidSaudiNid(v) !== want);
        say(`④ الهويّة: ${nid.length - bad.length}/${nid.length} صحيحة${bad.length ? ' ✗ ' + bad.map((b) => b[0]).join(',') : ''}`);


        // ⑤ **ويُقرأ**: نقصُّ قطعةً من الصورة المضغوطة بمقاسها الأصليّ ونعرضها
        //    — فالصغرُ وحده ليس نجاحاً إن صار نصُّ السجل غيرَ مقروء للأدمن.
        if (r1.ok) {
            const bm = await createImageBitmap(r1.file);
            const cv = document.createElement('canvas');
            cv.width = 760; cv.height = 150;
            cv.getContext('2d')!.drawImage(bm, 20, Math.round(bm.height / 3) - 60, 760, 150, 0, 0, 760, 150);
            cv.id = 'crop'; cv.style.cssText = 'border:3px solid #10b981;border-radius:8px;display:block;margin-top:16px';
            document.body.appendChild(cv);
            say(`⑤ قُصَّت قطعةٌ ٧٦٠×١٥٠ من المضغوطة (${bm.width}×${bm.height}) للنظر`);
            bm.close();
        }

        say('DONE');
    } catch (e) { say('CRASH ' + (e as Error).message); }
})();
