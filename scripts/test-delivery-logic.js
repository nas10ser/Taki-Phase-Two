// اختبار قرار عرض التوصيل في البوتين (v14.06) — كل فرع بحالته وحالاته الحديّة.
// التشغيل:  node scripts/test-delivery-logic.js
// المعيار: ما يعرضه البوت = ما سيقبله حارس القاعدة. أي انحراف = وعدٌ يُخلَف.
process.exitCode = 1;
const { deliveryOffer, forcedPayment } = require('../server/lib/delivery.js');

let pass = 0, fail = 0;
const check = (name, got, want) => {
    const ok = Object.entries(want).every(([k, v]) => JSON.stringify(got[k]) === JSON.stringify(v));
    console.log(`${ok ? '✅' : '❌'} ${name}`);
    if (!ok) {
        for (const [k, v] of Object.entries(want)) {
            if (JSON.stringify(got[k]) !== JSON.stringify(v)) console.log(`     ${k}: توقّعنا ${JSON.stringify(v)} فجاء ${JSON.stringify(got[k])}`);
        }
    }
    ok ? pass++ : fail++;
};

// ── لا يُسأل المستخدم إطلاقاً (المسار القديم يبقى كما كان) ──────────────────
check('متجر لا يوصّل', deliveryOffer({ ok: true, enabled: false }, 100), { ask: false, canDeliver: false, reason: 'off' });
check('الدالة أعادت خطأ (not_linked)', deliveryOffer({ ok: false, error: 'not_linked' }, 100), { ask: false, canDeliver: false });
check('انقطاع الشبكة (null)', deliveryOffer(null, 100), { ask: false, canDeliver: false });
check('ناتج مشوّه (بلا ok)', deliveryOffer({ enabled: true, available: true }, 100), { ask: false });
// v14.50 — 🪤 كان هذا الفحص **أحمر على main** منذ ١٤ سبتمبر ولا أحد يعلم: عنوانه
// يقول `no_zones` وتوقّعه كان يقول `out_of_zone`. الكود صحيح — v14.35 أوقفت عمداً
// طيّ أربعة أسباب مختلفة في سببٍ واحد لأن المشتري كان يقرأ «عنوانك خارج النطاق»
// بينما التاجر لم يرسم نطاقاً بعد. فالاختبار هو الذي تخلّف عن الكود.
// والأسباب الأربعة تُفحص الآن كلها، لا واحدٌ منها.
check('متجر يوصّل بلا نطاقات ⇒ يمرّ السبب كما هو', deliveryOffer({ ok: true, enabled: true, available: false, has_address: true, reason: 'no_zones' }, 100), { ask: true, canDeliver: false, reason: 'no_zones' });
check('المتجر بلا موقع ⇒ يمرّ السبب كما هو', deliveryOffer({ ok: true, enabled: true, available: false, has_address: true, reason: 'no_location' }, 100), { ask: true, canDeliver: false, reason: 'no_location' });
check('التوصيل موقوف إدارياً ⇒ يمرّ السبب كما هو', deliveryOffer({ ok: true, enabled: true, available: false, has_address: true, reason: 'disabled' }, 100), { ask: true, canDeliver: false, reason: 'disabled' });
check('غير متاح بلا سبب ⇒ الارتداد out_of_zone', deliveryOffer({ ok: true, enabled: true, available: false, has_address: true }, 100), { ask: true, canDeliver: false, reason: 'out_of_zone' });

// ── يُسأل ولا يستطيع (السبب يُقال للمستخدم) ─────────────────────────────────
check('لا عنوان محفوظ', deliveryOffer({ ok: true, enabled: true, has_address: false, available: false, reason: 'no_location', min_order: 0 }, 100),
    { ask: true, canDeliver: false, reason: 'no_address' });
check('عنوان خارج النطاق', deliveryOffer({ ok: true, enabled: true, has_address: true, available: false, reason: 'out_of_zone' }, 100),
    { ask: true, canDeliver: false, reason: 'out_of_zone' });
check('تحت الحد الأدنى', deliveryOffer({ ok: true, enabled: true, has_address: true, available: true, min_order: 100, fee: 7.5 }, 22),
    { ask: true, canDeliver: false, reason: 'min_order', minOrder: 100 });
check('على الحد الأدنى بالضبط ⇒ مسموح', deliveryOffer({ ok: true, enabled: true, has_address: true, available: true, min_order: 100, fee: 7.5 }, 100),
    { ask: true, canDeliver: true, reason: null });

// ── متاح: الرسوم وطريقة الدفع والمدة ───────────────────────────────────────
check('متاح برسوم', deliveryOffer({ ok: true, enabled: true, has_address: true, available: true, fee: 7.5, min_order: 0, payment: 'cod', eta_min: 45, zone_name: 'حول المتجر', label: 'المنزل' }, 50),
    { ask: true, canDeliver: true, fee: 7.5, payment: 'cod', eta: 45, zoneName: 'حول المتجر', label: 'المنزل' });
check('متاح مجاناً (رسوم صفر)', deliveryOffer({ ok: true, enabled: true, has_address: true, available: true, fee: 0, min_order: 0, payment: 'both' }, 50),
    { canDeliver: true, fee: 0, payment: 'both' });
check('بطاقة فقط', deliveryOffer({ ok: true, enabled: true, has_address: true, available: true, payment: 'card', fee: 10 }, 50),
    { canDeliver: true, payment: 'card' });
check('طريقة دفع مجهولة ⇒ تُعامَل نقداً (فشل مغلق)', deliveryOffer({ ok: true, enabled: true, has_address: true, available: true, payment: 'bitcoin' }, 50),
    { canDeliver: true, payment: 'cod' });
check('رسوم نصّية من jsonb', deliveryOffer({ ok: true, enabled: true, has_address: true, available: true, fee: '12.50', min_order: '0' }, 50),
    { canDeliver: true, fee: 12.5 });
check('رسوم فاسدة ⇒ صفر لا NaN', deliveryOffer({ ok: true, enabled: true, has_address: true, available: true, fee: 'abc' }, 50),
    { canDeliver: true, fee: 0 });
check('eta غائب ⇒ null (لا يُطبع سطر مدة)', deliveryOffer({ ok: true, enabled: true, has_address: true, available: true }, 50),
    { canDeliver: true, eta: null });
check('zone_name غائب ⇒ نصّ فارغ لا undefined', deliveryOffer({ ok: true, enabled: true, has_address: true, available: true }, 50),
    { canDeliver: true, zoneName: '' });
check('goods غير رقمي ⇒ لا يتجاوز الحد الأدنى', deliveryOffer({ ok: true, enabled: true, has_address: true, available: true, min_order: 100 }, NaN),
    { canDeliver: false, reason: 'min_order' });

// ── اقتران الدفع ───────────────────────────────────────────────────────────
console.log(`${forcedPayment('card') === 'online' ? '✅' : '❌'} بطاقة فقط ⇒ الدفع إلكتروني إلزاماً`);
forcedPayment('card') === 'online' ? pass++ : fail++;
console.log(`${forcedPayment('cod') === 'cod' ? '✅' : '❌'} عند الاستلام فقط ⇒ نقداً`);
forcedPayment('cod') === 'cod' ? pass++ : fail++;
console.log(`${forcedPayment('both') === null ? '✅' : '❌'} الاثنان ⇒ الاختيار للمشتري`);
forcedPayment('both') === null ? pass++ : fail++;

// ── موقوفٌ على المنصّة أو على المتجر (v14.39) ⇒ لا يُسأل المشتري أصلاً ────────
for (const reason of ['platform_off', 'admin_blocked']) {
    check(`موقوف (${reason}) ⇒ لا سؤالَ ولا رسالة`, deliveryOffer({ ok: true, enabled: false, available: false, reason }, 100), { ask: false, canDeliver: false });
}

// ── قائمةُ التاجر: `platformOn()` (v17.38) ─────────────────────────────────
// وحدةٌ جديدةٌ لكلّ حالة (الذاكرةُ حالةُ وحدة)، وساعةٌ بيدنا، وعميلٌ يعدّ قراءاتِه.
const file = require.resolve('../server/lib/delivery.js');
const say = (name, ok, d) => { console.log(`${ok ? '✅' : '❌'} ${name}`); if (!ok && d) console.log('     ' + d); ok ? pass++ : fail++; };
const tick = () => new Promise((r) => setTimeout(r, 0));
const fresh = () => { delete require.cache[file]; return require('../server/lib/delivery.js'); };
const clientOf = (answers) => {
    const c = { reads: 0, from: (t) => { c.table = t; const q = { select: () => q, eq: (_k, v) => { c.key = v; return q; },
        maybeSingle: async () => { const a = answers[Math.min(c.reads++, answers.length - 1)]; if (a === 'throw') throw new Error('fetch failed'); return a; } }; return q; } };
    return c;
};
const row = (value) => ({ data: { value }, error: null });
const realNow = Date.now;
(async () => {
    let now = 1_000_000;
    Date.now = () => now;
    for (const [name, answer, want] of [
        ['مشغَّلٌ (منطقيّ)', row(true), true], ['مشغَّلٌ (نصّ)', row('true'), true],
        ['موقوفٌ (منطقيّ)', row(false), false], ['موقوفٌ (نصّ)', row('false'), false],
        ['لا صفَّ يُقرأ ⇒ موقوف', { data: null, error: null }, false],
    ]) {
        const D = fresh(); const c = clientOf([answer]);
        D.init(c);
        const before = D.platformOn();
        await tick();
        say(`القائمة: ${name}`, before === false && D.platformOn() === want && c.table === 'platform_settings' && c.key === 'delivery_enabled', `قبل القراءة ${before} · بعدها ${D.platformOn()} · ${c.table}/${c.key}`);
    }
    {
        const D = fresh(); const c = clientOf([row(true), row(false)]);
        D.init(c); await tick();
        now += 59_999; D.platformOn(); await tick();
        const early = [c.reads, D.platformOn()];
        now += 1; D.platformOn(); await tick();
        say('تُجدَّد كلَّ دقيقةٍ لا في كلّ قائمة، ومن أوقفها المديرُ تختفي بعدها', early[0] === 1 && early[1] === true && c.reads === 2 && D.platformOn() === false, `قراءات ${early[0]} ثمّ ${c.reads} · ${D.platformOn()}`);
    }
    for (const [name, broken] of [['خطأٌ يُعاد', { data: null, error: { message: 'x' } }], ['انقطاعٌ يُرمى', 'throw']]) {
        const D = fresh(); const c = clientOf([row(true), broken, row(false)]);
        D.init(c); await tick();
        now += 60_000; D.platformOn(); await tick();
        const kept = D.platformOn();   // وهذا النداءُ نفسُه يعيد المحاولة: التعذّرُ لا ينتظر دقيقة
        await tick();
        say(`وتعذّرُ القراءة (${name}) يُبقي ما عُرف ويُعيد المحاولة فوراً`, kept === true && c.reads === 3 && D.platformOn() === false, `بقي ${kept} · قراءات ${c.reads}`);
    }
    Date.now = realNow;
    console.log(`\nنتيجة: ${pass} ناجح · ${fail} فاشل`);
    process.exit(fail ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });
