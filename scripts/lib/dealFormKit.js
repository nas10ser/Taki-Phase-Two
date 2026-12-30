/**
 * dealFormKit.js — ما تشترك فيه اختباراتُ نموذج العرض فوق `dealFormWorld`: فروعٌ وأنواعٌ جاهزة، وضغطاتٌ بنصِّ الزرّ (v17.54)
 *
 *   const w = await after(o, تغييراتُ الصفّ, async (x) => { await tap(x, 'فرع b2'); });   // «تعديل»، فما يفعله التاجر، فالحفظ
 *   return done(w, ['الاسم', ما وُجد, ما يُنتظر]);                                          // نصٌّ فارغٌ = صحيح
 *   suite('عنوان', CASES, (on) => [['اسمُ الكسرة', الملفّ, من, إلى, [ما يسقط], [ما يبقى]], …]);
 */
'use strict';
const { open, row, store, STORE, NOW } = require('./dealFormWorld');
const { read } = require('./realModules');
const { makeBreakOf } = require('./breakOf');

const DAY = 864e5, SAVED = 'تم الحفظ بنجاح', OWN = 'https://maps.app.goo.gl/OWN', LINKS = { [OWN]: [24.7743, 46.7386] };
const branch = (id, over = {}) => ({ id, merchantId: 'S1', isActive: true, nameAr: `فرع ${id}`, locationId: null, regionId: 'riyadh', cityId: 'riyadh_city', mapLat: STORE.lat, mapLng: STORE.lng, googleMapsLink: null, ...over });
const HOME = branch('b1', { isPrimary: true }), B2 = branch('b2', { mapLat: 24.9, mapLng: 46.6 }), B3 = branch('b3', { mapLat: 24.6, mapLng: 46.8 });
const spot = (id, b, over = {}) => ({ id, locationId: null, name: b.nameAr, lat: b.mapLat, lng: b.mapLng, region: 'riyadh', city: 'riyadh_city', ...over });
const TYPES = [{ id: 'v1', label: 'صغير', price: 10, originalPrice: 10, qty: 4, onHand: 4 }, { id: 'v2', label: 'كبير', price: 15, originalPrice: 15, qty: 5, onHand: 5 }];
const TYPED = { variants: TYPES, original_price: 10, discounted_price: 10, quantity: 9, on_hand: 9, initial_quantity: 9, is_unlimited: false };
const A = () => row(), B = () => row({ id: 'D2', item_name: 'عرضٌ آخر', description: 'وصفُ الآخر', created_at: NOW - DAY });

const wrong = (...list) => list.filter(([, got, want = true]) => JSON.stringify(got) !== JSON.stringify(want)).map(([name, got]) => `${name}: ${JSON.stringify(got)}`).join(' · ');
const words = (w, n) => w.ui.words(n).replace(/\s+/g, ' ').trim();
const tap = async (w, label, nth = 0) => {
    const found = w.ui.all((n) => n.type === 'button' && !n.props.disabled && words(w, n).replace(/^[^\u0600-\u06FFA-Za-z]+/, '') === label);
    if (!found.length) throw new Error(`لا زرَّ «${label}»`);
    w.ui.tap(found.at(nth)); await w.go(60);
};
const type = async (w, field, value) => { w.ui.type(field, String(value)); await w.go(60); };
const hints = (w, hint) => w.ui.all((n) => n.type === 'input' && (n.props.placeholder || '').startsWith(hint));
/** خانةُ كمّية النوع رقم `i`، وخاناتُ الكمّيات في المواقع. */
const typeQty = (w, i) => hints(w, 'مثال: 15')[i * 2 + 1], placeQty = (w) => w.ui.inputs('الكمية').map((n) => String(n.props.value));
const start = async (o, rows = [row()], over = {}) => { const w = open({ user: store(), links: LINKS, branches: [HOME, B2], cap: 3, rows, ...over, ...o }); await w.go(2500); return w; };
/** «تعديل» من «عروضي»، ثمّ ما يفعله التاجر، ثمّ الحفظ. */
const after = async (o, over, act, more = {}) => {
    const w = await start(o, [row(over)], more);
    await w.edit('D1'); await w.go(1500); await act(w); await w.press(w.PUBLISH, 1000);
    w.saved = w.ui.has(SAVED); w.now = w.rows.get('D1');
    return w;
};
const done = (w, ...list) => { const text = wrong(...list); w.ui.close(); return text; };
const columns = (w, id = 'D1') => w.log.writes.filter((x) => x.id === id).map((x) => Object.keys(x.value).sort().join()).join(' | ');
/** نموذجُ عرضٍ جديد: «➕ إضافة»، ثمّ اسمُه وقسمُه. */
const blankForm = async (w) => { const add = w.ui.buttons('إضافة').find((b) => words(w, b).startsWith('➕')); if (add) { w.ui.tap(add); await w.go(300); } };
const titled = async (w, title) => { await type(w, w.ui.inputs(undefined).filter((n) => !['file', 'checkbox'].includes(n.props.type))[0], title); await w.pick('Cafe', 'Cafe'); };
const mapLink = async (w) => { const box = () => w.ui.all((n) => n.type === 'input' && (n.props.placeholder || '').includes('رابط قوقل'))[0]; if (!box()) await tap(w, 'تغيير الموقع'); return box(); };

const suite = async (title, CASES, breaks) => {
    process.exitCode = 1;
    let pass = 0, fail = 0;
    const check = (name, ok, more = '') => { if (ok) { pass++; console.log(`  ✓ ${name}`); } else { fail++; console.log(`  ✗ ${name}${more ? ` — ${more}` : ''}`); } };
    const verdicts = async (o = {}, names = Object.keys(CASES)) => {
        const out = {};
        for (const n of names) { try { const text = await CASES[n][1](o); out[n] = !text; out[`${n}·`] = text; } catch (e) { out[n] = false; out[`${n}·`] = e.message.split('\n')[0]; } }
        return out;
    };
    try {
        console.log(`\n✂️ ${title}\n`);
        const got = await verdicts(), brk = makeBreakOf(check);
        for (const [n, [name]] of Object.entries(CASES)) check(name, got[n], got[`${n}·`]);
        console.log('\n🔨 كسراتٌ متعمَّدة');
        for (const [name, file, from, to, mustFail, mustPass] of breaks)
            await brk(name, read(file), from, to, (src) => verdicts({ patched: { [file]: src } }, [...mustFail, ...mustPass]), mustFail, mustPass)();
        console.log(`\n${fail ? '❌' : '✅'} ${title}: ${pass} نجح · ${fail} فشل\n`);
        process.exitCode = fail ? 1 : 0;
    } catch (e) { console.error('❌ ' + (e.stack || e)); }
};

module.exports = { open, row, store, STORE, NOW, DAY, SAVED, OWN, LINKS, branch, HOME, B2, B3, spot, TYPES, TYPED, A, B, wrong, words, tap, type, hints, typeQty, placeQty, start, after, done, columns, blankForm, titled, mapLink, suite };
