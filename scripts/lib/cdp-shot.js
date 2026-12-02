/**
 * cdp-shot.js — تصويرٌ بتحكّمٍ كامل عبر بروتوكول أدوات كروم (CDP).
 * ═══════════════════════════════════════════════════════════════════════════
 * أربعةُ دروسٍ دُفع ثمنُها هنا، وكلُّها تفشل **بصمت** أو بتجمّدٍ بلا رسالة:
 *
 * ١) 🔴 **`--screenshot` في سطر الأوامر لا يكفي.** جُرّب فالتقط نافذةَ
 *    «وين مدينتك؟» تغطّي الشاشة — وهي أوّلُ ما يراه زائرٌ جديد. ولقطةٌ
 *    معظمُها نافذةُ إذنٍ يرفضها المتجران (تُظهر حاجزاً لا منتجاً). وتخطّيها
 *    يحتاج كتابةً في التخزين المحلّيّ **لأصل الموقع** قبل التصيير.
 *
 * ٢) 🔴 **`clip.scale` يُضرب في `deviceScaleFactor` ولا يحلّ محلّه.**
 *    قِيس بالعزل: dsf=2 مع scale=2 أخرجت **١٧٦٠×٣٨٢٤** لا ٨٨٠×١٩١٢.
 *    وبـ٣ و٣ تُطلب لقطةٌ بتسعة أضعاف (٣٤ ميجابكسل) فيتجمّد المحرّكُ بلا
 *    خطأ — ثمّ تتعطّل كلُّ أوامر المحاكاة بعده. ⇒ الكثافةُ في المحاكاة
 *    وحدها، والقصُّ ١:١ دائماً.
 *
 * ٣) 🔴 **التصويرُ ينتظر إطاراً مستقرّاً لا يأتي**: في صفحة تاكي حلقاتُ
 *    `requestAnimationFrame` دائمة (شريطُ البانرات · مؤقّتُ كلّ بطاقة ·
 *    بلاطاتُ الخريطة). وإيقافُ الحركة بـCSS لا يمسّها — هي جافاسكربت.
 *
 * ٤) 🪤 **ولا باكتيك داخل القوالب النصّية أدناه** — ولو في تعليقٍ عربيّ:
 *    أوّلُ واحدٍ يُغلق القالب فينفجر الملفُّ عند التحميل. (وقع مرّتين،
 *    ولذلك صار نصُّ الحقن مصفوفةَ أسطرٍ تُوصَل، لا قالباً نصّياً.)
 */
const { spawn } = require('child_process');
const fs = require('fs');
const os = require('os');
const path = require('path');

const CHROME = '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const dbg = (...a) => { if (process.env.TAKI_SHOT_DEBUG) console.log('      ·', ...a); };

/** يُجمّد كلَّ ما يمنع استقرارَ الإطار. */
const FREEZE_JS = [
    '(() => {',
    '  const st = document.createElement("style");',
    '  st.textContent = "*,*::before,*::after{animation:none!important;' +
        'transition:none!important;scroll-behavior:auto!important}";',
    '  document.head.appendChild(st);',
    '  document.querySelectorAll("video").forEach(v => { try { v.pause(); } catch (e) {} });',
    '  window.requestAnimationFrame = () => 0;',
    '  try { window.stop(); } catch (e) {}',
    '  document.querySelectorAll("img").forEach(im => {',
    '    if (!im.complete) { try { im.removeAttribute("src"); } catch (e) {} }',
    '  });',
    '  const top = setTimeout(() => {}, 0);',
    '  for (let i = 1; i <= top; i++) { clearTimeout(i); clearInterval(i); }',
    '  return "frozen:" + top;',
    '})()',
].join('\n');

/** يُغلق أيَّ نافذةٍ بقيت فوق المحتوى. */
const DISMISS_JS = [
    '(() => { let n = 0;',
    '  document.querySelectorAll("button, a").forEach(b => {',
    '    const t = (b.textContent || "").trim();',
    '    if (/^(لاحقاً|Later|إغلاق|Close|تخطّي|Skip|✕|×)$/.test(t)) { b.click(); n++; }',
    '  });',
    '  return n; })()',
].join('\n');

class Cdp {
    constructor(ws) {
        this.ws = ws; this.id = 0; this.waiting = new Map(); this.sessionId = null;
        this.on = new Map();                 // method ⇒ fn(params, sessionId)
        ws.addEventListener('message', (ev) => {
            const m = JSON.parse(ev.data);
            if (m.id && this.waiting.has(m.id)) {
                const { ok, fail } = this.waiting.get(m.id); this.waiting.delete(m.id);
                if (m.error) fail(new Error(m.error.message)); else ok(m.result);
                return;
            }
            // 🪤 الأحداثُ بلا `id`. وتحمل `sessionId` حين تكون الجلسةُ مُسطَّحة
            //    (`flatten: true`) — فالردُّ عليها يجب أن يذهب إلى **جلستها هي**،
            //    لا إلى `this.sessionId` الذي قد يكون انتقل إلى لقطةٍ أخرى.
            const h = m.method && this.on.get(m.method);
            if (h) { try { h(m.params || {}, m.sessionId || null); } catch { /* حدثٌ لا يُسقط اللقطة */ } }
        });
    }
    /** `sid === undefined` ⇒ الجلسةُ الحاليّة؛ و`null` ⇒ المتصفّحُ نفسُه. */
    send(method, params = {}, ms = 45000, sid) {
        const id = ++this.id;
        const sessionId = sid === undefined ? this.sessionId : sid;
        return new Promise((ok, fail) => {
            this.waiting.set(id, { ok, fail });
            this.ws.send(JSON.stringify({ id, method, params, ...(sessionId ? { sessionId } : {}) }));
            setTimeout(() => { if (this.waiting.delete(id)) fail(new Error('مهلةُ ' + method)); }, ms);
        });
    }
}

async function capture(cfg) {
    if (!fs.existsSync(CHROME)) throw new Error('لا يوجد Google Chrome');
    const port = 9400 + Math.floor(Math.abs(Date.now() / 1000) % 500);
    const profile = fs.mkdtempSync(path.join(os.tmpdir(), 'taki-shot-'));
    const chrome = spawn(CHROME, [
        '--headless=new', '--disable-gpu', '--hide-scrollbars', '--no-first-run',
        '--remote-debugging-port=' + port, '--user-data-dir=' + profile,
        '--window-size=600,1000', 'about:blank',
    ], { stdio: 'ignore' });

    let sock = null;
    const cleanup = () => {
        try { if (sock) sock.close(); } catch { /* ignore */ }
        try { chrome.kill(); } catch { /* ignore */ }
        try { fs.rmSync(profile, { recursive: true, force: true }); } catch { /* ignore */ }
    };

    let wsUrl = null;
    for (let i = 0; i < 60 && !wsUrl; i++) {
        await sleep(400);
        try {
            const r = await fetch('http://127.0.0.1:' + port + '/json/version');
            wsUrl = (await r.json()).webSocketDebuggerUrl;
        } catch { /* لم يُقلع بعد */ }
    }
    if (!wsUrl) { cleanup(); throw new Error('تعذّر الاتصالُ بكروم'); }

    sock = new WebSocket(wsUrl);
    await new Promise((ok, fail) => { sock.addEventListener('open', ok); sock.addEventListener('error', fail); });
    const page = new Cdp(sock);

    // 🔴 **صفحةٌ جديدةٌ لكلّ لقطة** — وهذا ما حسم الأمر بعد أربع محاولات:
    //    حين يتجمّد المحرّكُ على لقطةٍ واحدة لا يتعافى أبداً، وتتعطّل بعدها
    //    حتى `Emulation.setDeviceMetricsOverride` — فتسقط اللقطاتُ الباقية
    //    كلُّها بسبب واحدةٍ. وهدفُ الصفحةِ المستقلّة أن يكون العطلُ **محصوراً**:
    //    تُغلق الصفحةُ المتعثّرة ويبدأ التالي على محرّكٍ نظيف.
    //    والكلفةُ تحميلٌ إضافيّ لكلّ لقطة — مقبولةٌ تماماً لاثنتي عشرة لقطة.

/**
 * يُحقن في الصفحة قبل سكربتاتها: يغلّف `fetch` فيُعيد كتابةَ العروض.
 * 🪤 ويُكتب نصّاً لا دالّةً مُصدَّرة: ما يُرسَل إلى المتصفّح نصٌّ، وأيُّ
 *    إغلاقٍ على متغيّرٍ خارجيّ هنا يصل الصفحةَ `undefined`.
 */
/* global window, Response */
// 🪤 الجسمُ أدناه **كودُ متصفّحٍ** يُرسَل نصّاً، والمدقّقُ يقرأ الملفَّ كـNode
//    فيصرخ «window is not defined». التصريحُ أعلاه يُسكته بلا تعطيلِ قاعدة.
const DEMO_JS = function (deals, banners) {
    if ((!deals || !deals.length) && (!banners || !banners.length)) return;
    let i = 0;
    let bi = 0;
    /**
     * 🔴 البنرُ شكلٌ آخرُ تماماً، ولذلك مرّ بلا مساس في أوّل نسخة: لا
     *    `item_name` فيه بل `image_url` + `title_ar` (نوعُ `Banner` في
     *    `src/repositories/bannerRepository.ts`). فبقيت صورةُ تجربةٍ حقيقيّة
     *    في أبرزِ موضعٍ على الشاشة — وهو ما رآه ناصر: «لم تُغيّر صورةَ البنر».
     * 🪤 ويُعرَف بنيويّاً بحقلين معاً لا بواحد: `image_url` وحده يرد في أشكالٍ
     *    أخرى، و`title_ar` وحده في المسابقات والإشعارات.
     */
    const paintBanner = (o) => {
        if (!banners || !banners.length) return;
        const b = banners[bi % banners.length]; bi++;
        o.image_url = b.img;
        o.title_ar = b.title_ar;
        o.title_en = b.title_en;
    };
    const paint = (o) => {
        const d = deals[i % deals.length]; i++;
        o.item_name = d.name;
        o.name = d.name;
        // 🪤 والوصفُ معه: صفحةُ العرض تقرأ `description`، وكان الوصفُ الحيُّ
        //    يصل مراجعَ أبل نصّاً لا يخصّ المنتج — قِيس على الآيباد: «تخفيضٌ
        //    ٥٠٪ … على منتجات القهاوي» مكتوبةً تحت **نظّارةٍ شمسيّة**.
        if (d.desc) o.description = d.desc;
        o.category = d.cat;
        o.original_price = d.was;
        o.discounted_price = d.now;
        o.discount_percentage = Math.round((1 - d.now / d.was) * 100);
        if (d.img) { o.images = [d.img]; o.image = d.img; }
        if (typeof o.quantity === 'number') o.quantity = d.qty;
        if (typeof o.initial_quantity === 'number') o.initial_quantity = d.qty;
        // 🪤 والأنواعُ تُزاح معه: البطاقةُ تعرض «يبدأ من أقلِّ سعرِ نوع»
        //    (`DealCard` v12.61)، فتركُها يُظهر «يبدأ من ١٣» تحت شارةِ خصمٍ
        //    محسوبةٍ على ١٢ — رقمان متناقضان في بطاقةٍ واحدة. تُزاح الأسعارُ
        //    إزاحةً واحدةً فيبقى الفارقُ بين الأنواع كما هو ويصير أدناها
        //    هو السعرَ المعروض.
        if (Array.isArray(o.variants) && o.variants.length) {
            const ps = o.variants.map((v) => Number(v && v.price)).filter((x) => x > 0);
            if (ps.length) {
                const lo = Math.min.apply(null, ps);
                o.variants.forEach((v) => {
                    if (v && Number(v.price) > 0) v.price = Number(v.price) - lo + d.now;
                });
            }
        }
    };
    const walk = (v, depth) => {
        if (!v || depth > 8) return;
        if (Array.isArray(v)) { v.forEach((x) => walk(x, depth + 1)); return; }
        if (typeof v !== 'object') return;
        if (Object.prototype.hasOwnProperty.call(v, 'item_name')) paint(v);
        else if (Object.prototype.hasOwnProperty.call(v, 'image_url')
              && Object.prototype.hasOwnProperty.call(v, 'title_ar')) paintBanner(v);
        for (const k in v) walk(v[k], depth + 1);
    };
    const orig = window.fetch;
    window.fetch = async function (...a) {
        const res = await orig.apply(this, a);
        const ct = res.headers.get('content-type') || '';
        if (ct.indexOf('json') < 0) return res;
        let body;
        try { body = await res.clone().json(); } catch { return res; }
        try { i = 0; bi = 0; walk(body, 0); } catch { return res; }
        return new Response(JSON.stringify(body), {
            status: res.status, statusText: res.statusText, headers: res.headers,
        });
    };
}.toString();

    const results = [];
    fs.mkdirSync(cfg.outDir, { recursive: true });

    /**
     * 🔴 **بايتاتُ صور العرض تُقدَّم بالاعتراض لا بـ`data:`.**
     *    قِيس بمتغيّرٍ واحد: `data:` يعمل في `/deals` و**ينكسر في شريط «الأكثر
     *    تداولاً»** على الرئيسيّة، ورابطٌ حقيقيٌّ يعمل في الاثنين. فيُعطى رابطٌ
     *    تحت مضيفٍ يسمح به `img-src`، ويُردّ **هنا** بلا أن يخرج الطلبُ إلى
     *    الشبكة — فلا يُكتب شيءٌ على الإنتاج ولا يُطلب منه شيء.
     * 🪤 ويُسجَّل المعالجُ **مرّةً واحدة** لا داخل كلّ لقطة: معالجٌ لكلّ لقطةٍ
     *    يتراكم اثنتي عشرة مرّةً فيردّ أحدُهم على طلبٍ ليس لجلسته.
     * 🪤 و`Fetch.fulfillRequest` تُرسل إلى **جلسةِ الحدث** لا إلى الجلسة
     *    الحاليّة: اللقطاتُ متتابعة، و`page.sessionId` قد انتقل أصلاً.
     */
    // 🪤 والمفتاحُ **اسمُ الملفّ وحده** لا العنوانُ الكامل: الواجهةُ تُعيد
    //    كتابةَ المسار — `…/object/public/deals/demo-3.png` تصير
    //    `…/render/image/public/deals/demo-3.png?width=600&quality=70` في
    //    `srcset` و`…/demo-3_t.jpg` في التوأم المصغَّر. فمطابقةُ البادئة
    //    تُسقط ثلثَ الصور بصمت (قِيس: ثلاثٌ من ثمانٍ بقيت مكسورة).
    const demoBytes = new Map([...(cfg.demo || []), ...(cfg.banners || [])]
        .filter((d) => d.bytes && d.img)
        .map((d) => [(d.img.split('?')[0].split('/').pop() || '').replace(/\.png$/, ''), d.bytes]));
    if (demoBytes.size) {
        page.on.set('Fetch.requestPaused', (ev, sid) => {
            const url = (ev.request && ev.request.url) || '';
            const hit = [...demoBytes.entries()].find(([k]) => url.includes('/' + k + '.')
                || url.includes('/' + k + '_t.'));
            if (hit) {
                page.send('Fetch.fulfillRequest', {
                    requestId: ev.requestId, responseCode: 200,
                    responseHeaders: [{ name: 'content-type', value: 'image/png' }],
                    body: hit[1],
                }, 15000, sid).catch(() => { /* أُغلقت الصفحة */ });
            } else {
                page.send('Fetch.continueRequest', { requestId: ev.requestId }, 15000, sid)
                    .catch(() => { /* أُغلقت الصفحة */ });
            }
        });
    }

    const shoot = async (size, p) => {
        const { targetId } = await page.send('Target.createTarget', { url: 'about:blank' }, 20000);
        const { sessionId } = await page.send('Target.attachToTarget', { targetId, flatten: true }, 20000);
        const prev = page.sessionId;
        page.sessionId = sessionId;
        try {
            await page.send('Page.enable', {}, 15000);
            await page.send('Runtime.enable', {}, 15000);
            await page.send('Emulation.setDeviceMetricsOverride', {
                width: size.w, height: size.h, deviceScaleFactor: size.dpr,
                mobile: size.mobile !== false,
            }, 20000);

            // v16.65 — حَقنُ محتوىً تمثيليٍّ **للقطة وحدها**، بلا أيّ كتابةٍ على
            // الإنتاج. يُغلَّف `fetch` قبل أيّ سكربتٍ للصفحة، ويُعاد كتابةُ أيّ
            // كائنٍ يحمل `item_name` في الجسم المُعاد.
            // 🪤 والبحثُ **بنيويٌّ لا بالمسار**: شكلُ ردّ PostgREST يختلف بين
            //    `taki_home_payload` و`browse_deals` و`deals?select=…`، ومسارٌ
            //    مكتوبٌ بيدٍ ينكسر عند أوّل تعديل. أمّا «كلُّ كائنٍ فيه
            //    `item_name`» فيصيب الثلاثةَ ولا يعرف شيئاً عن أشكالها.
            if ((cfg.demo && cfg.demo.length) || (cfg.banners && cfg.banners.length)) {
                const strip0 = (a) => (a || []).map((d) => ({ ...d, bytes: undefined }));
                await page.send('Page.addScriptToEvaluateOnNewDocument', {
                    source: '(' + DEMO_JS + ')('
                        + JSON.stringify(strip0(cfg.demo)) + ','
                        + JSON.stringify(strip0(cfg.banners)) + ');',
                }, 20000);

                // النمطُ ضيّقٌ عمداً: كلُّ طلبٍ آخرَ يمرّ بلا اعتراضٍ ولا كلفة.
                if (demoBytes.size) {
                    await page.send('Fetch.enable', {
                        // 🪤 `*demo-*` لا `*demo-*.png*`: الواجهةُ قد تطلب التوأمَ المصغَّر
                    //    (`_t.jpg`) فلا يطابق نمطاً مقيّداً بالامتداد — وهو ما
                    //    وقع فعلاً وأنتج أيقوناتِ صورٍ مكسورة.
                    patterns: [{ urlPattern: '*demo-*', requestStage: 'Request' },
                               { urlPattern: '*banner-*', requestStage: 'Request' }],
                    }, 20000);
                }
            }

            if (cfg.seed) {
                // الكتابةُ في التخزين المحلّيّ تلزمها زيارةُ **نفس الأصل** أوّلاً.
                await page.send('Page.navigate', { url: cfg.site + '/robots.txt' }, 25000);
                await sleep(1200);
                const js = Object.entries(cfg.seed)
                    .map(([k, v]) => 'localStorage.setItem(' + JSON.stringify(k) + ',' + JSON.stringify(v) + ');')
                    .join('');
                await page.send('Runtime.evaluate',
                    { expression: '(()=>{try{' + js + 'return "ok"}catch(e){return ""+e}})()' }, 20000);
            }

            await page.send('Page.navigate', { url: cfg.site + p.url }, 30000);
            await sleep(p.wait || 6000);
            await page.send('Runtime.evaluate', { expression: DISMISS_JS }, 20000);
            await sleep(800);
            const f = await page.send('Runtime.evaluate', { expression: FREEZE_JS }, 20000);
            dbg('تجميد:', f && f.result && f.result.value);
            await sleep(1200);

            /**
             * 🔴 **الإطارُ يُوضع على المحتوى لا على أعلى المستند** (بلاغُ ناصر،
             *    ٢ ديسمبر ٢٠٢٦: «الصورُ جدّاً سيّئة»). وكان محقّاً: اللقطةُ
             *    تبدأ من `y=0` دائماً، وأعلى كلِّ شاشةٍ في تاكي ترويسةٌ وبحثٌ
             *    و**أربعةُ صفوفِ مرشِّحات** — فيُستهلك ثلثا الإطار في ضجيجِ
             *    تصفية، وتُقصّ بطاقاتُ المنتجات في الأسفل من منتصفها. وهذا
             *    **تأطيرٌ لا تصميم**: ولا بكسلَ واحدٌ من الواجهة تغيّر.
             * 🪤 والمرساةُ عنصرٌ حقيقيٌّ يُسأل عن موضعه، لا رقمٌ مكتوبٌ بيد:
             *    رقمٌ ثابتٌ ينزلق مع أوّل تعديلِ تخطيط. وإن لم يوجد العنصرُ
             *    يبقى الإطارُ من الأعلى — فلا تسقط لقطةٌ بسبب مرساة.
             * 🪤 ويُقصّ الإزاحةُ عند نهاية المستند: إطارٌ يتجاوزها يُخرج شريطاً
             *    أبيضَ في الأسفل (أو شفافاً) — وأبل ترفض اللقطةَ الناقصة.
             */
            let clipY = 0;
            if (p.anchor) {
                // 🪤 ويُلَفُّ المستندُ فعلاً لا يُقصّ وحسب: ترويسةُ التطبيق
                //    `.premium-bar` لاصقةٌ (`position: sticky; top: 0`)، فاللفُّ
                //    يُبقيها أعلى الإطار — فتظهر اللقطةُ كما يراها المستخدم
                //    **بهويّة التطبيق وفوقها المحتوى**، لا قصاصةً بلا رأس.
                void 0;
            }
            if (p.anchor) {
                const probe = await page.send('Runtime.evaluate', {
                    returnByValue: true,
                    expression: '(()=>{try{'
                        + 'const el=document.querySelector(' + JSON.stringify(p.anchor) + ');'
                        + 'if(!el)return {found:false};'
                        + 'const top=el.getBoundingClientRect().top+window.scrollY;'
                        + 'const doc=Math.max(document.body.scrollHeight,document.documentElement.scrollHeight);'
                        + 'return {found:true,top:Math.round(top),doc:Math.round(doc)};'
                        + '}catch(e){return {found:false,err:String(e)}}})()',
                }, 20000);
                const v = (probe && probe.result && probe.result.value) || {};
                if (v.found) {
                    const pad = Math.round((p.anchorPad === undefined ? 0.06 : p.anchorPad) * size.h);
                    clipY = Math.max(0, Math.min(v.top - pad, Math.max(0, v.doc - size.h)));
                    await page.send('Runtime.evaluate', {
                        expression: 'window.scrollTo(0,' + clipY + ');',
                    }, 15000);
                    await sleep(900);   // الصورُ الكسولةُ والترويسةُ اللاصقة تستقرّ
                }
                dbg('مرساة', p.anchor, JSON.stringify(v), '⇒ y =', clipY);
            }

            /**
             * 🔴 **وقِيس أن القصَّ من أعلى المستند لا يصلح للتأطير.** جُرّبت
             *    `clip.y = 248` فخرجت اللقطةُ بلا ترويسةِ تطبيقٍ إطلاقاً،
             *    و**شريطُ التنقّل السفليُّ مرسومٌ في منتصفها** — لأن اللاصقَ
             *    (`.premium-bar`) والثابتَ (شريطُ الأسفل) يُرسمان بالنسبة إلى
             *    منفذِ العرض لا إلى القَصّة. فالصحيحُ لفُّ المستند ثمّ التقاطُ
             *    **منفذِ العرض نفسِه** — فتُثبَّت الترويسةُ أعلاه والشريطُ
             *    أسفلَه، تماماً كما يرى المستخدم.
             * 🪤 والمقاسُ يُقاس بعدها من ترويسة PNG لا يُفترض (الطبقةُ أعلى).
             */
            const r = await page.send('Page.captureScreenshot', clipY > 0
                ? { format: 'png', captureBeyondViewport: false }
                : {
                    format: 'png', captureBeyondViewport: true,
                    clip: { x: 0, y: 0, width: size.w, height: size.h, scale: 1 },
                }, 40000);
            return r.data;
        } finally {
            page.sessionId = prev;
            try { await page.send('Target.closeTarget', { targetId }, 10000); } catch { /* ignore */ }
        }
    };

    try {
        for (const size of cfg.sizes) {
            dbg('مقاس', size.name);
            for (const p of cfg.pages) {
                dbg('صفحة', p.slug);
                let data = null;
                for (let attempt = 1; attempt <= 2 && data === null; attempt++) {
                    try { data = await shoot(size, p); }
                    catch (e) { dbg('تعثّرت (' + attempt + '/٢):', e.message); await sleep(1500); }
                }
                const name = size.name + '/' + p.slug;
                if (data === null) { results.push({ name, w: 0, h: 0, want: size.px, bytes: 0 }); continue; }
                const out = path.join(cfg.outDir, size.name + '-' + p.slug + '.png');
                fs.writeFileSync(out, Buffer.from(data, 'base64'));
                const b = fs.readFileSync(out).subarray(0, 24);
                results.push({ file: out, name, w: b.readUInt32BE(16), h: b.readUInt32BE(20),
                               want: size.px, bytes: fs.statSync(out).size });
            }
        }
        cleanup();
        return results;
    } catch (e) {
        cleanup();
        throw e;
    }
}

module.exports = { capture };
