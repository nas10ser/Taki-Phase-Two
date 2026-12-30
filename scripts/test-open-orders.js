#!/usr/bin/env node
/**
 * test-open-orders.js — ما ينتظر التاجر: العلامةُ والقائمةُ والنغمةُ تتبع الطلبَ ولو فات البثّ (v17.56)
 * ═════════════════════════════════════════════════════════════════════════════
 * بلاغُ ناصر (٣٠ ديسمبر ٢٠٢٦): «عند النقر على تم اكتمال الطلب بدون كود من قبل المشتري يبقى عند زر لوحتي للتاجر علامة
 * كأن المنتج لم يُسلَّم، يعلق إلّا إذا أغلقت التطبيق وفتحته من جديد». وأُعيد في المتصفّح: التاجرُ خارج التطبيق لحظةَ
 * التأكيد، والبثُّ لا يُعيد ما فات. فهنا السياقُ الحقيقيُّ كلُّه (`lib/appWorld`) وبثٌّ يُقطع ويعود كما يفعل الخادم.
 */
'use strict';
const { openApp, person, row, NOW, APP } = require('./lib/appWorld');
const { suite } = require('./lib/dealFormKit');

const HOOK = 'src/context/useOpenOrdersBadge.ts', BROWSE = 'src/hooks/useBookingBrowse.ts', LIVE = 'src/services/realtimeService.ts', REPO = 'src/repositories/bookingRepository.ts', PAGE = 'src/pages/ZzOrders.tsx';
const THREAD = 'src/components/BookingThread.tsx';
const users = [{ id: 'S', name: 'ت', shop: 'متجر', user_type: 'seller' }, { id: 'S2', name: 'ث', shop: 'متجرٌ آخر', user_type: 'seller' }, { id: 'B', name: 'م', user_type: 'buyer' }];
const order = (barcode, o = {}) => ({ barcode, backup_code: barcode, deal_id: 'n1', store_id: 'S', user_id: 'B', booked_quantity: 1, status: 'acknowledged', booked_at: NOW, expiry_time: NOW + 864e5, created_at: new Date(NOW - (o.age || 0) * 1000).toISOString(), ...o });
const past = (b) => ['completed', 'cancelled'].includes(b.status);
const browse = (a, w, me) => {
    const all = w.tables.bookings.filter((b) => (a.p_scope === 'seller' ? b.store_id : b.user_id) === me && (a.p_state === 'all' || past(b) === (a.p_state === 'past'))).sort((x, y) => (x.created_at < y.created_at ? 1 : -1));
    const from = a.p_cursor_id ? all.slice(all.findIndex((b) => b.barcode === a.p_cursor_id) + 1) : all, rows = from.slice(0, a.p_limit), more = from.length > rows.length, end = rows[rows.length - 1];
    return { rows: rows.map((b) => ({ ...b, deal: w.tables.deals[0] })), total: all.length, has_more: more, next_ts: more ? end.created_at : null, next_id: more ? end.barcode : null };
};
/** الخادم: يُغلق الطلبَ ويعيد صفَّه، ويرفض ما أُغلق قبله. */
const shut = (w, code, status = 'completed') => {
    const b = w.tables.bookings.find((x) => x.barcode === code);
    if (past(b)) throw new Error('هذا الطلب أُغلق من قبل');
    Object.assign(b, { status }); return { ...b };
};
const rpc = { browse_bookings: browse, ...Object.fromEntries(['buyer_confirm_receipt', 'merchant_handover_booking', 'complete_booking', 'cancel_booking'].map((fn) => [fn, (a, w) => shut(w, a.p_barcode, fn === 'cancel_booking' ? 'cancelled' : 'completed')])) };
/** صفحةٌ تعرض قائمتَي التاجر كما تعرضهما لوحتُه. */
const LISTS = `import React from 'react'; import { useBookingBrowse } from '../hooks/useBookingBrowse';
export default function ZzOrders() { const a = useBookingBrowse({ scope: 'seller', state: 'active' }), p = useBookingBrowse({ scope: 'seller', state: 'past' }); (globalThis as any).zzLists = { a, p };
  return <b>{[a, p].map(l => (l.loading ? '…' : l.bookings.map(b => b.barcode).join('+') + '/' + l.total)).join(' | ')}</b>; }`;

const start = async (o, bookings, more = {}) => {
    const w = await openApp({ ...o, ...more, patched: { [PAGE]: LISTS, ...o.patched }, page: PAGE, session: person('S', 'seller'), rpc: { ...rpc, ...more.rpc }, tables: { users, ratings: [], deals: [row({ id: 'n1', store_id: 'S' }), row({ id: 'n2', store_id: 'S2' })], bookings, ...more.tables } });
    await more.early?.(w);
    await w.wait(6000);
    w.orders = () => (w.app.bookings || []).map((b) => `${b.barcode}:${b.status}`).sort().join('+');
    /** العلامةُ، ثم القائمتان، ثم ما تقرؤه النغمةُ واللافتة. */
    w.see = () => `${w.app.storeOpenOrders} · ${w.text().trim()} · ${w.orders()}`;
    w.count = (tag) => w.asks.filter((t) => t === tag).length;
    return w;
};
const same = (w, want) => { const got = w.see(); w.ui.close(); return got === want ? '' : got; };
const CLOSED = '0 · /0 | A/1 · A:completed';
/** طلباتٌ مضت، أحدثُها أوّلاً. */
const done = (n) => Array.from({ length: n }, (_, i) => order(`P${String(i).padStart(3, '0')}`, { status: 'completed', age: 10 + i }));
const first = (got, want) => (got === want ? '' : got);

const CASES = {
    live: ['المشتري يؤكّد بلا كود والبثُّ يعمل: تنزل العلامةُ في لحظتها، وينتقل الطلبُ إلى السجلّ', async (o) => {
        const w = await start(o, [order('A')]), before = w.see();
        await w.live('bookings', 'UPDATE', shut(w, 'A')); await w.wait(1500);
        const after = w.see(); w.ui.close();
        return first(`${before} ⇐ ${after}`, `1 · A/1 | /0 · A:acknowledged ⇐ ${CLOSED}`);
    }],
    thread: ['ومحادثةُ الطلب المفتوحة: قراءةٌ تعذّرت لا تُفرّغها، ورسالةُ الانقطاع تظهر حين يعود البثّ والصفحةُ أمامه', async (o) => {
        const msg = (id, body) => ({ id, barcode: 'A', sender_id: 'B', sender_role: 'buyer', body, created_at: `2026-12-30T10:0${id.slice(1)}:00Z`, read_at: null }), lost = [];
        const CHAT = "import React from 'react'; import BookingThread from '../components/BookingThread';\nexport default function ZzChat() { return <BookingThread barcode=\"A\" myRole=\"seller\" />; }";
        const w = await start({ ...o, patched: { ...o.patched, [PAGE]: CHAT } }, [order('A')], { lost, tables: { booking_messages: [msg('m1', 'السلام عليكم')], user_blocks: [] } }), says = () => ['السلام عليكم', 'أين الطلب'].filter((t) => w.text().includes(t)).length, out = [says()];
        lost.push('booking_messages/read'); await w.away(); await w.back(); await w.wait(3000); out.push(says()); lost.length = 0; await w.wait(20_000);
        w.sever(); w.tables.booking_messages.push(msg('m2', 'أين الطلب')); await w.wait(2000); const n = w.count('booking_messages/read'); await w.rejoin(); await w.wait(9000); out.push(says(), w.count('booking_messages/read') - n);
        await w.away(); w.sever(); await w.wait(2000); const m = w.count('booking_messages/read'); await w.rejoin(); await w.wait(9000); out.push(w.count('booking_messages/read') - m); w.ui.close();
        const z = await start({ ...o, patched: { ...o.patched, [PAGE]: CHAT } }, [order('A', { status: 'cancelled', booked_at: NOW - 12 * 864e5, expiry_time: NOW - 10 * 864e5 })], { tables: { booking_messages: [msg('m1', 'السلام عليكم')], user_blocks: [] } });
        z.sever(); await z.wait(2000); const k = z.count('booking_messages/read'); await z.rejoin(); await z.wait(9000); out.push(z.count('booking_messages/read') - k); z.ui.close(); return first(out.join(), '1,1,2,1,0,0');
    }],
    search: ['و«المزيد» الذي قُطع ببحثٍ جديد لا يُبقي زرَّه «جاري التحميل» في كلّ بحثٍ بعده، ولا يُدخل جوابُه المتأخّر شيئاً', async (o) => {
        const FIND = "import React, { useState } from 'react'; import { useBookingBrowse } from '../hooks/useBookingBrowse';\nexport default function ZzFind() { const [query, set] = useState(''); const p = useBookingBrowse({ scope: 'seller', state: 'past', query }); (globalThis as any).zzFind = { p, set }; return <b>{p.bookings.length + '/' + p.loadingMore + '/' + p.loading}</b>; }";
        const w = await start({ ...o, patched: { ...o.patched, [PAGE]: FIND } }, done(70)), Z = () => globalThis.zzFind, out = [w.text().trim()];
        const go = w.hold('rpc/browse_bookings'); void Z().p.loadMore(); await w.wait(300); out.push(w.text().trim()); Z().set('P01'); await w.wait(900); go(); await w.wait(9000); out.push(w.text().trim());
        w.ui.close(); return first(out.join(' '), '20/false/false 20/true/false 20/false/false');
    }],
    background: ['ولسانُ المتجر في الخلفية ينقطع بثُّه ويبقى فيها: طلبُ الانقطاع وما بعده يصلان بلا عودته إليه', async (o) => {
        const w = await start(o, []), fresh = (code) => { const b = order(code, { status: 'pending' }); w.tables.bookings.push(b); return b; };
        await w.away(); await w.wait(20_000); await w.cut(); w.net = 'down'; fresh('A'); await w.wait(20_000); w.net = 'up'; await w.wait(40_000); const gap = w.orders();
        await w.live('bookings', 'INSERT', fresh('B')); await w.wait(1500); const heard = w.orders(), all = w.count('deals/read'), badge = w.app.storeOpenOrders;
        await w.wait(120_000); const reads = w.count('deals/read') - all; w.ui.close();
        return first(`${gap} ⇐ ${heard} · ${badge} · ${reads}`, 'A:pending ⇐ A:pending+B:pending · 2 · 0');
    }],
    piled: ['وانقطاعُ الخادم ثلثَ ساعة: لا تتكدّس طلباتُ القنوات عند المكتبة، ظاهرةً كانت الصفحةُ أو مخفيّة', async (o) => {
        const got = [];
        for (const hidden of [false, true]) {
            const w = await start(o, []); if (hidden) await w.away(); await w.cut(); w.net = 'down'; await w.wait(1200_000);
            got.push(w.sends.length > 0 && w.sends.length <= 24 ? 'ok' : w.sends.length); w.ui.close();
        }
        return first(got.join(), 'ok,ok');
    }],
    ended: ['وموعدُ الطلب ولحظةُ اكتماله يصلان مع الخبر: ما بقي من المحادثة يُعدّ منهما لا من المهلة الطويلة', async (o) => {
        const long = NOW + 31 * 864e5, w = await start(o, [order('A', { status: 'pending', expiry_time: long }), order('B', { expiry_time: long })]), is = (code) => { const b = w.app.bookings.find((x) => x.barcode === code); return `${b.status}:${b.expiryTime - NOW}:${b.completedAt ? b.completedAt - NOW : '-'}`; };
        const was = is('A'); await w.live('bookings', 'UPDATE', { ...order('A'), status: 'cancelled', expiry_time: NOW + 5000 }); await w.live('bookings', 'UPDATE', { ...order('B'), status: 'completed', expiry_time: long, completed_at: new Date(NOW + 7000).toISOString() }); await w.wait(300);
        const got = `${was} ${is('A')} ${is('B')}`; w.ui.close(); return first(got, `pending:${31 * 864e5}:- cancelled:5000:- completed:${31 * 864e5}:7000`);
    }],
    renewed: ['ولسانُ المتجر المخفيّ يبقى يسمع بعد انتهاء رمز الدخول: يُجدَّد، ولا تُطلب قناةٌ برمزٍ منتهٍ', async (o) => {
        const w = await start(o, []), fresh = (code) => { const b = order(code, { status: 'pending' }); w.tables.bookings.push(b); return b; };
        await w.away(); await w.wait(60_000); const joins = w.joins; w.expired = true; await w.wait(40_000); const soon = `${w.renewed}·${w.joins - joins}`;       // أوشك أن ينتهي: يُجدَّد والقنواتُ كما هي
        await w.lapse(); await w.wait(90_000); await w.live('bookings', 'INSERT', fresh('A')); await w.wait(1500); const got = `${w.orders()} ${w.refused}`; w.ui.close();
        return first(`${soon} ${got}`, '1·0 A:pending 0');
    }],
    lapsed: ['وانقطاعٌ يمرّ به انتهاءُ الرمز: لا يُطلب شيءٌ برمزٍ منتهٍ، ومتى جُدّد عاد السمع', async (o) => {
        const w = await start(o, []), fresh = (code) => { const b = order(code, { status: 'pending' }); w.tables.bookings.push(b); return b; };
        await w.away(); await w.wait(20_000); await w.cut(); w.net = 'down'; w.expired = true; await w.wait(600_000); w.locked = true; w.net = 'up'; await w.wait(300_000); const shut = w.refused;
        w.locked = false; await w.wait(60_000); await w.live('bookings', 'INSERT', fresh('A')); await w.wait(1500); const got = `${shut} ${w.orders()} ${w.refused}`; w.ui.close();
        return first(got, '0 A:pending 0');
    }],
    refusing: ['وقناةٌ يرفضها الخادمُ عشرَ دقائق وأختُها مقبولة: يتباعد الطلبُ ولا يُعاد البناءُ كلَّ ثانية', async (o) => {
        const got = [];
        for (const hidden of [true, false]) {
            const w = await start(o, []); if (hidden) await w.away(); await w.wait(20_000); w.refuse = (name) => name === 'rt-global'; const g = w.chans.find((c) => c.topic.endsWith('rt-global')); g.state = 'errored'; g.say('CHANNEL_ERROR'); const from = w.joins; await w.wait(600_000); const n = w.joins - from;
            w.refuse = null; await w.wait(60_000); got.push(n > 8 && n <= 200 && w.chans.filter((c) => /rt-(user|global|msgs|fav)/.test(c.topic)).every((c) => c.state === 'joined') ? 'ok' : `${n}`); w.ui.close();
        }
        return first(got.join(), 'ok,ok');
    }],
    network: ['وعودةُ الشبكة والصفحةُ مخفيّة: من لا ينتظر طلباً لا يُوصل، ومن ينتظره يُوصل بلا قراءة الموقع كلّه', async (o) => {
        const got = [];
        for (const buyer of [true, false]) {
            const w = buyer ? await openApp({ ...o, session: person('B', 'buyer'), rpc, tables: { users: [{ id: 'B', user_type: 'buyer' }], deals: [], bookings: [], ratings: [] } }) : await start(o, []); await w.wait(3000); await w.away(); await w.wait(20_000); await w.cut(); const from = w.joins, reads = w.asks.filter((t) => t === 'deals/read').length; await w.fire('online'); await w.wait(8000);
            got.push(`${w.joins - from > 0 ? 'يُوصل' : 'ساكن'}:${w.asks.filter((t) => t === 'deals/read').length - reads}`); w.ui.close();
        }
        return first(got.join(), 'ساكن:0,يُوصل:0');
    }],
    reopened: ['ومحادثةٌ فُتحت ثانيةً بعد انقطاع: تُقرأ قبل أن تُعلَّم، وبلا خبرٍ بينهما لا تُقرأ من جديد', async (o) => {
        const msg = (id, body) => ({ id, barcode: 'A', sender_id: 'B', sender_role: 'buyer', body, created_at: `2026-12-30T10:0${id.slice(1)}:00Z`, read_at: null });
        const TABS = "import React from 'react'; import BookingThread from '../components/BookingThread';\nexport default function ZzTabs() { const [on, set] = React.useState(true); React.useEffect(() => { const f = () => set((x) => !x); window.addEventListener('zz-tab', f); return () => window.removeEventListener('zz-tab', f); }, []); return on ? <BookingThread barcode=\"A\" myRole=\"seller\" /> : <i>لسانٌ آخر</i>; }";
        const w = await start({ ...o, patched: { ...o.patched, [PAGE]: TABS } }, [order('A')], { tables: { booking_messages: [msg('m1', 'السلام عليكم')], user_blocks: [] } }), turn = async () => { await w.fire('zz-tab'); await w.wait(1500); }, reads = () => w.count('booking_messages/read');
        const n = reads(); await turn(); await turn(); const calm = reads() - n; await turn();
        w.sever(); w.tables.booking_messages.push(msg('m2', 'أين الطلب')); await w.wait(2000); await w.rejoin(); await w.wait(9000); const quiet = reads() - n - calm; await turn(); const got = `${calm} ${quiet} ${w.text().includes('أين الطلب')}`; w.ui.close();
        return first(got, '0 0 true');
    }],
    unseenChat: ['ورسالةٌ وصلت والصفحةُ مخفيّة، أو لم تصل، لا تُعلَّم مقروءة، ولا يُقال «لا توجد رسائل» لمن تعذّرت قراءتُه', async (o) => {
        const CHATS = "import React from 'react'; import { useApp } from '../context/AppContext'; import BookingThread from '../components/BookingThread';\nexport default function ZzChats() { const { bookings } = useApp(); return <>{bookings.map((b) => <BookingThread key={b.barcode} barcode={b.barcode} myRole=\"seller\" />)}</>; }";
        const msg = { id: 'm1', barcode: 'A', sender_id: 'B', sender_role: 'buyer', body: 'السلام عليكم', created_at: '2026-12-30T10:01:00Z', read_at: null }, lost = [], fresh = order('A', { status: 'pending' });
        const w = await start({ ...o, patched: { ...o.patched, [PAGE]: CHATS } }, [], { lost, tables: { booking_messages: [msg], user_blocks: [] } }), marks = () => w.asks.filter((t) => /messages_read|booking_messages\/update/.test(t)).length, has = (t) => (w.text().includes(t) ? 1 : 0);
        await w.away(); w.tables.bookings.push(fresh); await w.live('bookings', 'INSERT', fresh); await w.wait(3000); const hid = `${has('السلام عليكم')}${marks()}`; await w.back(); await w.wait(3000); const seen = marks() > 0 ? 'ثم تُعلَّم' : 'لا تُعلَّم'; w.ui.close();
        lost.push('booking_messages/read'); const z = await start({ ...o, patched: { ...o.patched, [PAGE]: CHATS } }, [fresh], { lost, tables: { booking_messages: [msg], user_blocks: [] } }), none = z.asks.filter((t) => /messages_read|booking_messages\/update/.test(t)).length;
        const says = [z.text().includes('تعذّر تحميل الرسائل'), z.text().includes('لا توجد رسائل')].map(Number).join(''); lost.length = 0; await z.ui.press('أعد المحاولة'); await z.wait(1500); const back = z.text().includes('السلام عليكم') ? 'وصلت' : 'لم تصل'; z.ui.close();
        return first(`${hid} ${seen} ${none} ${says} ${back}`, '10 ثم تُعلَّم 0 10 وصلت');
    }],
    unhurried: ['ومن لا ينتظر طلباً لا يُوصل مخفيّاً ولا يُعيد ما تعذّر: المشتري يقرأ حين يعود', async (o) => {
        const lost = [], w = await openApp({ ...o, lost, session: person('B', 'buyer'), rpc, tables: { users: [{ id: 'B', user_type: 'buyer' }], deals: [], bookings: [], ratings: [] } }); await w.wait(9000);
        await w.away(); await w.cut(); const old = [...w.chans], n = w.asks.length; await w.wait(90_000); const cut = w.asks.length - n, fresh = w.chans.filter((c) => !old.includes(c)).length;
        lost.push('bookings/read', 'rpc/browse_notifications'); await w.back(); await w.wait(5000); await w.away(); await w.wait(70_000); const m = w.asks.length; await w.wait(600_000); const again = w.asks.length - m, tried = m - n - cut;
        w.ui.close(); return cut || fresh || again || !tried ? JSON.stringify({ cut, fresh, again, tried }) : '';
    }],
    away: ['والتاجرُ خارج التطبيق لحظتَها: يعود فلا علامة (بلاغُ ناصر)، ولا يُغلق التطبيقَ ليفتحه', async (o) => {
        const w = await start(o, [order('A')]);
        await w.away(); w.sever(); await w.wait(40_000); shut(w, 'A'); await w.wait(40_000);
        await w.back(); await w.wait(3000);
        return same(w, CLOSED);
    }],
    gap: ['وانقطع البثُّ لحظةً والشاشةُ أمامه، فأعادت المكتبةُ وصلَه وحدها: يُقرأ ما فات', async (o) => {
        const w = await start(o, [order('A')]);
        w.sever(); shut(w, 'A'); await w.wait(3000); await w.rejoin(); await w.wait(4000);
        return same(w, CLOSED);
    }],
    silent: ['وخادمٌ لا يقول «أسمع الجداول» بعد العودة: يُقرأ بعد مهلةٍ قصيرة', async (o) => {
        const w = await start(o, [order('A')]);
        w.sever(); shut(w, 'A'); await w.wait(3000); await w.rejoin(null); await w.wait(8000);
        return same(w, CLOSED);
    }],
    slow: ['وما كُتب بين «انضممت» و«أسمع الجداول» يُقرأ أيضاً، ولو تأخّرت الثانية', async (o) => {
        const w = await start(o, [order('A')]);
        w.sever(); await w.wait(3000); const back = w.rejoin(9000); await w.wait(7000); shut(w, 'A'); await back; await w.wait(9000);
        return same(w, CLOSED);
    }],
    own: ['والتاجرُ يُغلقه بنفسه «بدون كود» والبثُّ مقطوع: تنزل العلامةُ مع «تم التسليم»', async (o) => {
        const got = [];
        for (const act of ['merchantHandover', 'code', 'cancel']) {
            const w = await start(o, [order('A')]); w.sever();
            if (act === 'merchantHandover') await w.clock.ask(w.load(REPO).bookingRepository.merchantHandover('A')); else await w.clock.ask(act === 'code' ? w.app.completeBooking('A') : w.app.cancelBooking('A'));
            await w.settle(); got.push(String(w.app.storeOpenOrders)); await w.wait(1500); got.push(w.see().replace('A:cancelled', 'A:completed')); w.ui.close();
        }
        return first([...new Set(got)].join(' ¦ '), `0 ¦ ${CLOSED}`);
    }],
    blind: ['وعدٌّ لم يصل ليس صفراً ولا يُثبّت ما مضى: ما رأيناه يُغلق يُطرح، وما لم نره يبقى', async (o) => {
        const w = await start(o, [order('A'), order('C', { age: 5 })]);
        w.tables.bookings.push(order('OLD', { age: 9e5 }));          // طلبٌ لم تحمله نافذةُ هذا الجهاز
        await w.live('bookings', 'UPDATE', { ...w.tables.bookings[1] }); await w.wait(500); const three = w.app.storeOpenOrders;
        for (let i = 0; i < 9; i++) w.hold('bookings/count');       // من الآن لا يصل عدّ
        await w.live('bookings', 'UPDATE', shut(w, 'A')); await w.wait(1500); const two = w.app.storeOpenOrders; w.ui.close();
        const x = await start(o, [order('A')], { lost: ['bookings/count'] }), floor = x.app.storeOpenOrders;
        await x.live('bookings', 'UPDATE', shut(x, 'A')); await x.wait(800); const none = x.app.storeOpenOrders; x.ui.close();
        const z = await start(o, [order('A')]); z.tables.bookings.push(order('OLD', { age: 9e5 })); await z.live('bookings', 'UPDATE', { ...z.tables.bookings[0] }); await z.wait(500); const had = z.app.storeOpenOrders;
        z.net = 'down'; await z.live('bookings', 'UPDATE', { ...z.tables.bookings[0] }); await z.wait(1500); const kept = z.app.storeOpenOrders; z.ui.close();
        return first([three, two, floor, none, had, kept].join(), '3,2,1,0,2,2');
    }],
    lost: ['ومن عاد والشبكةُ لم تستقرّ: طلباتُه لا تختفي ولا تنطفئ علامتُها، ثم يُقرأ ما فات', async (o) => {
        const w = await start(o, [order('A'), order('C', { age: 5 })]);
        await w.away(); w.sever(); shut(w, 'A'); await w.wait(30_000); w.net = 'down'; await w.back(); await w.wait(3000); const during = w.see();
        w.net = 'up'; await w.fire('online'); await w.wait(9000); const after = w.see(); w.ui.close();
        return first(`${during} ⇐ ${after}`, '2 · A+C/2 | /0 · A:acknowledged+C:acknowledged ⇐ 1 · C/1 | A/1 · A:completed+C:acknowledged');
    }],
    late: ['وجوابٌ سُئل قبل الإغلاق ووصل بعده: لا يُعيد الطلبَ ولا علامتَه، ولا يُسقط طلباً وصل أثناءه', async (o) => {
        const w = await start(o, [order('A')]), go = w.hold('bookings/read', true), list = w.hold('rpc/browse_bookings', true);
        await w.away(); await w.back(); await w.wait(700);
        await w.live('bookings', 'UPDATE', shut(w, 'A')); const fresh = order('N', { status: 'pending', age: -5 }); w.tables.bookings.push(fresh); await w.live('bookings', 'INSERT', { ...fresh });
        await w.wait(2000); await go(); await list(); await w.wait(3000);
        const got = w.see(); w.ui.close();
        const x = await start(o, [order('A'), order('C', { age: 5 })]), old = x.hold('bookings/read', true); void x.app.refreshBookings(); await x.wait(100);
        x.tables.bookings = x.tables.bookings.filter((b) => b.barcode !== 'C'); await x.live('bookings', 'DELETE', null, { barcode: 'C', store_id: 'S' }); await old(); await x.wait(500); const gone = x.see(); x.ui.close();
        // وقائمةٌ تُعاد قراءتُها فيُغلق الطلبُ أثناءها
        const y = await start(o, [order('A')]), slow = y.hold('rpc/browse_bookings', true); globalThis.zzLists.a.reload(); await y.wait(100); await y.live('bookings', 'UPDATE', shut(y, 'A')); await slow(); await y.wait(50); const list2 = y.text().trim().split(' | ')[0]; y.ui.close();
        return first(`${got} ⇐ ${gone} ⇐ ${list2}`, '1 · N/1 | A/1 · A:completed+N:pending ⇐ 1 · A/1 | /0 · A:acknowledged ⇐ /0');
    }],
    again: ['وعودتان متقاربتان: الثانيةُ تؤجَّل لحظاتٍ ولا تُنسى', async (o) => {
        const w = await start(o, [order('A')]); w.sever();
        await w.away(); await w.wait(2000); await w.back(); await w.wait(1000);
        await w.away(); shut(w, 'A'); await w.wait(1000); await w.back(); await w.wait(9000);
        return same(w, CLOSED);
    }],
    hidden: ['وحدثٌ وصل والتطبيقُ مخفيٌّ لا يُلغي قراءةَ العودة', async (o) => {
        const w = await start(o, [order('A')]);
        await w.away(); await w.wait(5000); await w.live('bookings', 'UPDATE', { ...w.tables.bookings[0], notes: 'x' }); w.sever(); await w.wait(5000); shut(w, 'A');
        await w.back(); await w.wait(3000);
        return same(w, CLOSED);
    }],
    refused: ['وسبقه المشتري فرفض الخادمُ ضغطتَه: يُقرأ الصحيح، ولا يبقى الطلبُ على حاله القديم', async (o) => {
        const w = await start(o, [order('A')]); w.sever(); shut(w, 'A');
        const said = w.clock.ask(w.load(REPO).bookingRepository.merchantHandover('A')); await w.settle(); const text = await said; await w.wait(4000);
        const got = w.see(); w.ui.close();
        return first(`${text} · ${got}`, `رمى: هذا الطلب أُغلق من قبل · ${CLOSED}`);
    }],
    swap: ['وعلامةُ من خرج لا تظهر لمن دخل، ولو لم يصل عدُّه', async (o) => {
        const w = await start(o, [order('A'), order('C', { age: 5 }), order('D', { age: 6 }), order('Z', { store_id: 'S2', deal_id: 'n2' })]), before = w.app.storeOpenOrders;
        for (let i = 0; i < 9; i++) w.hold('bookings/count');
        await w.auth('SIGNED_IN', person('S2', 'seller')); await w.wait(4000); const now = w.app.storeOpenOrders; w.ui.close();
        return first(`${before},${now}`, '3,1');
    }],
    burst: ['وحدثان في رسمةٍ واحدة لا يضيع أحدُهما من القائمة، وما حُمِّل من صفحاتٍ يبقى', async (o) => {
        const many = Array.from({ length: 45 }, (_, i) => order('O' + String(i).padStart(2, '0'), { age: i })), w = await start(o, many);
        await globalThis.zzLists.a.loadMore(); await w.wait(300); const had = globalThis.zzLists.a.bookings.length;
        const [x, y] = [shut(w, 'O01'), shut(w, 'O30')], send = (r) => { for (const c of w.chans) for (const [f, h, k] of c.hs) if (k === 'postgres_changes' && f.table === 'bookings' && f.filter === 'store_id=eq.S') h({ eventType: 'UPDATE', new: r, old: {} }); };
        send(x); send(y); await w.wait(3000);
        const l = globalThis.zzLists, got = `${had} ${l.a.bookings.length}/${l.a.total} ${l.a.bookings.some((b) => /O01|O30/.test(b.barcode))} ${l.p.bookings.map((b) => b.barcode).sort().join('+')} ${l.a.hasMore}`; w.ui.close();
        return first(got, '40 39/43 false O01+O30 true');
    }],
    empty: ['وقائمةٌ لم تصل ليست «لا طلبات»: تبقى «نقرأ» وتُعاد وحدها', async (o) => {
        const w = await start(o, [order('A')], { lost: ['rpc/browse_bookings'] }), during = w.text().trim(), asked = w.count('rpc/browse_bookings'); w.ui.close();
        const x = await start(o, [order('A')], { net: 'up', rpc: { browse_bookings: (a, v, me) => { if (v.clock.now() < 9000) throw new Error('مؤقّت'); return browse(a, v, me); } } }), before = x.text().trim();
        await x.wait(20_000); const after = x.text().trim(); x.ui.close();
        return first([during, asked > 2, before, after].join(' ¦ '), '… | … ¦ true ¦ … | … ¦ A/1 | /0');
    }],
    probe: ['والعائدُ من الخلفية يُسأل مقبسُه أحيٌّ هو: نبضةٌ واحدةٌ للحيّ، وثانيةٌ تُغلق الميّت، ولا شيء لمن لم يغب', async (o) => {
        const trip = async (dead) => {
            const w = await start(o, [order('A')]); await w.fire('focus'); await w.wait(9000); const idle = w.beats.length;
            await w.away(); if (dead) w.sever(); await w.wait(9000); const at = w.clock.now(); await w.back(); await w.wait(9000);
            const got = [idle, ...w.beats.map((t) => t - at), `أُغلق ${w.killed}`].join(); w.ui.close(); return got;
        };
        return first(`${await trip(false)} ⇐ ${await trip(true)}`, '0,300,أُغلق 0 ⇐ 0,300,5300,أُغلق 1');
    }],
    asleep: ['ومؤقّتُ المكتبة نام مع الصفحة فنبض لحظةَ العودة: لا نبضةَ فوق نبضته، فلا يُغلق مقبسٌ سليم', async (o) => {
        const got = [];
        for (const when of [0, 20, 250]) {
            const w = await start(o, [order('A')]); await w.away(); await w.wait(30_000); if (!when) w.beat(); await w.back(); if (when) { await w.wait(when); w.beat(); }
            await w.wait(9000); got.push(w.killed); w.ui.close();
        }
        return first(got.join(), '0,0,0');
    }],
    idle: ['وصفحةٌ ساكنةٌ يُجيب مقبسُها لا تقرأ كلَّ شيءٍ كلَّ دقيقة. ومقبسٌ لا يُجيب يُقرأ معه كما كان', async (o) => {
        const w = await start(o, [order('A')]), at = w.count('bookings/read'); w.pulse(); await w.wait(80_000); const soon = w.count('bookings/read') - at; await w.wait(3_520_000);
        const hour = w.count('bookings/read') - at, lists = w.count('bookings/count'); w.deaf = true; const from = w.count('bookings/read'); await w.wait(600_000); const mute = w.count('bookings/read') - from; w.ui.close();
        return soon === 1 && hour >= 10 && hour <= 14 && lists <= 17 && mute >= 6 ? '' : JSON.stringify({ soon, hour, lists, mute });
    }],
    calm: ['ولا يُثقل ذلك الخادم: قراءةٌ واحدةٌ بعد الفتح للتاجر ولا شيء للمشتري، ومقبسٌ يتقطّع يقرأ مرّةً كلَّ ثوانٍ لا مع كلّ وصلة', async (o) => {
        const b = await openApp({ ...o, session: person('B', 'buyer'), rpc, tables: { users, ratings: [], deals: [row({ id: 'n1', store_id: 'S' })], bookings: [order('A')] } }); await b.wait(9000);
        const buyer = b.asks.filter((t) => t === 'bookings/read').length; b.ui.close(); if (buyer !== 1) return `المشتري: ${buyer}`;
        const w = await start(o, [order('A')]), opening = [w.count('bookings/read'), w.count('bookings/count')];
        await w.wait(5000); const joined = w.count('bookings/read');
        for (let i = 0; i < 20; i++) { await w.rejoin(200); await w.wait(300); }
        await w.wait(8000); const shaky = w.count('bookings/read') - joined; w.ui.close();
        return String(opening) === '2,2' && joined === 2 && shaky >= 1 && shaky <= 4 ? '' : JSON.stringify({ opening, joined, shaky });
    }],
    slide: ['وطلبٌ قديمٌ مفتوحٌ خرج من نافذة آخر مئتين بطلبٍ جديد يبقى معدوداً', async (o) => {
        // v17.58 — وصار القائمُ الأقدمُ يُقرأ مع النافذة (خمسمئة)، فلا يغيب إلا ما وراءهما معاً
        const w = await start(o, [...Array.from({ length: 700 }, (_, i) => order(`Q${i}`, { age: 10 + i })), order('A', { age: 9000 })]), before = w.app.storeOpenOrders, N = order('N', { status: 'pending', age: -5 });
        w.tables.bookings.unshift(N); await w.live('bookings', 'INSERT', { ...N }); await w.wait(1000); const came = w.app.storeOpenOrders;
        await w.app.refreshBookings(); await w.wait(500); const got = [before, came, w.app.storeOpenOrders, w.app.bookings.some((b) => b.barcode === 'A')].join(); w.ui.close();
        return first(got, '701,702,702,false');
    }],
    both: ['وما أُغلق في الغيبة لا يُطرح من عدٍّ خلا منه أصلاً: طلبٌ آخرُ ينتظر يبقى معدوداً', async (o) => {
        // `Z` وراء ما يُحمَّل (الأحدثُ مئتين والقائمُ الأقدمُ خمسمئة — v17.58): يعرفه عدُّ الخادم وحده
        const w = await start(o, [order('A'), ...Array.from({ length: 700 }, (_, i) => order(`Q${i}`, { age: 10 + i })), order('Z', { age: 9000 })]), before = w.app.storeOpenOrders, seen = [];
        await w.away(); w.sever(); shut(w, 'A'); await w.wait(40_000); const late = w.hold('bookings/read'); await w.back(); await w.wait(1500); seen.push(w.app.storeOpenOrders); await late();
        for (let i = 0; i < 40; i++) { await w.wait(200); seen.push(w.app.storeOpenOrders); } w.ui.close();
        return first(`${before} ⇐ أقلُّها ${Math.min(...seen)} ⇐ ${seen.pop()}`, '702 ⇐ أقلُّها 701 ⇐ 701');
    }],
    strangers: ['وحذفُ طلبٍ ليس لي يصل كلَّ متّصل: لا يُسأل الخادمُ عنه. وحذفُ طلبي يُسمع', async (o) => {
        const w = await start(o, [order('A')]), n = w.asks.length; for (let i = 0; i < 5; i++) await w.live('bookings', 'DELETE', null, { barcode: `X${i}` }); await w.wait(3000);
        const asked = w.asks.length - n; w.tables.bookings = []; await w.live('bookings', 'DELETE', null, { barcode: 'A' }); await w.wait(1500);
        const got = `${asked} ⇐ ${w.see()}`; w.ui.close(); return first(got, '0 ⇐ 0 · /0 | /0 · ');
    }],
    overtaken: ['وقراءتان تتقاطعان: ما سُئل أوّلاً ووصل آخراً لا يُعيد طلباً أُغلق', async (o) => {
        const w = await start(o, [order('A')]), old = w.hold('bookings/read', true); void w.app.refreshBookings(); await w.wait(50);
        w.sever(); shut(w, 'A'); await w.app.refreshBookings(); await w.wait(50); const now = w.orders(); await old(); await w.wait(300); const got = `${now} ⇐ ${w.orders()}`; w.ui.close();
        return first(got, 'A:completed ⇐ A:completed');
    }],
    long: ['ومن حمّل أكثرَ من مئتين لا تقصر قائمتُه وهو يقرؤها، ويُكمل من حيث وقف بلا تكرار', async (o) => {
        const w = await start(o, done(330)), list = () => globalThis.zzLists.p; while (list().bookings.length < 300) { await list().loadMore(); await w.wait(20); }
        const gone = w.tables.bookings.splice(150, 1)[0], N = order('N', { status: 'completed', age: -5 }); w.tables.bookings.unshift(N); await w.live('bookings', 'INSERT', { ...N }); await w.wait(2000);
        const codes = () => list().bookings.map((b) => b.barcode), now = codes(); await list().loadMore(); await w.wait(20); const next = codes().length; while (list().hasMore) { await list().loadMore(); await w.wait(20); }
        const all = codes(), got = [now.length, now[0], now.includes(gone.barcode), next, all.length, new Set(all).size, all.join() === w.tables.bookings.map((b) => b.barcode).join()].join(); w.ui.close();
        return first(got, '300,N,false,320,330,330,true');
    }],
    refund: ['وطلبٌ ألغاه ردُّ مبلغه لا يبقى معدوداً والبثُّ مقطوع', async (o) => {
        const w = await start(o, [order('A')], { rpc: { resolve_booking_refund: (a, x) => { shut(x, a.p_barcode, 'cancelled'); return { ok: true, order_cancelled: true }; } } }); w.sever();
        await w.clock.ask(w.load('src/repositories/refundRepository.ts').refundRepository.resolve('A', 'refund')); await w.wait(4000);
        return same(w, '0 · /0 | A/1 · A:cancelled');
    }],
    opened: ['وطلبٌ وقع بين القراءة الأولى وأوّل ما تسمع القناةُ يراه التاجر', async (o) => {
        const w = await start(o, [order('A')], { early: async (x) => { await x.wait(150); x.tables.bookings.unshift(order('N', { status: 'pending', age: -5 })); } });
        return same(w, '2 · N+A/2 | /0 · A:acknowledged+N:pending');
    }],
    hiccup: ['وقراءةٌ تعذّرت عند العودة والمقبسُ حيٌّ تُعاد وحدها، أيّاً كانت', async (o) => {
        const out = [];
        for (const tag of ['bookings/read', 'bookings/count', 'rpc/browse_bookings', 'rpc/browse_notifications']) {
            const lost = [], w = await start(o, [order('A')], { lost }); w.pulse(); await w.away(); w.sever(); await w.wait(20_000); shut(w, 'A'); lost.push(tag); w.deaf = false; await w.back(); await w.wait(4000);
            lost.length = 0; const at = w.count(tag); await w.wait(30_000); if (w.count(tag) === at || w.see() !== CLOSED) out.push(`${tag} ${w.see()}`); w.ui.close();
        }
        return out.join(' ‖ ');
    }],
    chat: ['وقناةُ المحادثة مرشَّحةٌ دائماً: انقطاعٌ عابرٌ لا يجعل الجهازَ يسمع رسائلَ المنصّة كلِّها', async (o) => {
        const w = await start(o, [order('A')]), heard = () => w.chans.flatMap((c) => c.hs).filter(([f]) => f.table === 'booking_messages').map(([f]) => f.filter || 'بلا ترشيح').sort().join(), before = heard();
        for (const c of [...w.chans]) c.say?.('CHANNEL_ERROR'); await w.wait(8000); const got = `${before} ⇐ ${heard()}`; w.ui.close();
        return first(got, 'recipient_id=eq.S,sender_id=eq.S ⇐ recipient_id=eq.S,sender_id=eq.S');
    }],
    crowd: ['وخادمٌ أُعيد تشغيلُه لا يعود إليه الجميعُ في ثانيةٍ واحدة. ومن عاد بنفسه لا ينتظر', async (o) => {
        const luck = Math.random, got = []; Math.random = () => 0.999;
        try {
            for (const how of ['انقطع', 'عاد']) {
                const w = await start(o, [order('A')]); w.pulse(); await w.wait(200_000); const tag = 'deals/read', n = w.count(tag), at = w.clock.now();
                if (how === 'عاد') { await w.away(); await w.back(); } else for (const c of [...w.chans]) { c.state = 'errored'; c.say?.('CHANNEL_ERROR'); }
                while (w.count(tag) === n && w.clock.now() - at < 9000) await w.wait(100); got.push(Math.round((w.clock.now() - at) / 1000)); w.ui.close();
            }
        } finally { Math.random = luck; }
        return first(got.join(), '4,1');
    }],
    cached: ['وصفحةٌ أعادها المتصفّحُ من ذاكرته تُقرأ مرّة، ولا تُعاد مع أوّل لمسةٍ بعدها', async (o) => {
        const w = await start(o, [order('A')]); await w.fire('pagehide'); await w.wait(5000); const n = w.count('bookings/read'); (w.on.pageshow || []).forEach((f) => f({ persisted: true })); await w.wait(9000);
        const once = w.count('bookings/read') - n; await w.fire('focus'); await w.wait(9000); const got = `${once},${w.count('bookings/read') - n - once}`; w.ui.close(); return first(got, '1,0');
    }],
    sooner: ['وما تعذّر يتباعد طلبُه، وعودةُ البثّ لا تنتظر موعدَه البعيد', async (o) => {
        const lost = ['bookings/read'], w = await start(o, [order('A')], { lost }); await w.wait(160_000); for (let c = -1; c !== w.count('bookings/read');) { c = w.count('bookings/read'); await w.wait(7000); } const tries = w.count('bookings/read'); lost.length = 0; const n = tries, at = w.clock.now(); await w.rejoin();
        while (w.count('bookings/read') === n && w.clock.now() - at < 60_000) await w.wait(100); const ms = w.clock.now() - at; w.ui.close(); return ms <= 2500 && tries <= 12 ? '' : `${ms} بعد ${tries}`;
    }],
    icon: ['وتطبيقُ الشاشة الرئيسية قد لا يقول إلا «أُغلقت الصفحة» ثم «عاد التركيز»: يُقرأ ما فات', async (o) => {
        const w = await start(o, [order('A')]);
        await w.fire('pagehide'); w.sever(); await w.wait(20_000); shut(w, 'A'); await w.wait(20_000); await w.fire('focus'); await w.wait(6000);
        return same(w, CLOSED);
    }],
    writing: ['وقراءةٌ سُئلت قبل ضغطة التاجر ووصلت والضغطةُ في طريقها لا تُعيد الطلب', async (o) => {
        const w = await start(o, [order('A')]), write = w.hold('rpc/complete_booking'), old = w.hold('bookings/read', true);
        void w.app.refreshBookings(); await w.wait(50); void w.app.completeBooking('A'); await w.settle(); const pressed = w.orders();
        await old(); await w.wait(300); const during = `${w.app.storeOpenOrders} · ${w.orders()}`; await write(); await w.wait(500); w.ui.close();
        return first(`${pressed} ⇐ ${during}`, 'A:completed ⇐ 0 · A:completed');
    }],
    counting: ['وما أغلقه التاجرُ والعدُّ في طريقه يُطرح منه', async (o) => {
        const w = await start(o, [order('A'), order('C', { age: 5 })]), count = w.hold('bookings/count', true);
        await w.live('bookings', 'UPDATE', { ...w.tables.bookings[1], notes: 'x' }); await w.wait(50); w.sever();
        const write = w.hold('rpc/complete_booking'); void w.app.completeBooking('A'); await w.settle(); await count(); await w.wait(100);
        const got = w.app.storeOpenOrders; await write(); w.ui.close(); return first(String(got), '1');
    }],
    expired: ['وما انتهت مهلتُه يُطرح ولو لم تتغيّر القائمةُ ولم يصل عدّ', async (o) => {
        const w = await start(o, [order('A', { expiry_time: NOW + 60_000 }), order('C', { age: 5 })]), before = w.app.storeOpenOrders; await w.wait(20_000);
        for (let i = 0; i < 20; i++) { w.hold('bookings/count'); w.hold('bookings/read'); }
        await w.wait(60_000); const after = w.app.storeOpenOrders; w.ui.close(); return first(`${before} ⇐ ${after}`, '2 ⇐ 1');
    }],
    booking: ['وحجزٌ يُحفظ الآن لا تُسقطه قراءةٌ لم تره', async (o) => {
        const w = await openApp({ ...o, session: person('B', 'buyer'), rpc: { browse_bookings: browse }, tables: { users, ratings: [], deals: [row({ id: 'n1', store_id: 'S', quantity: 5 })], bookings: [] } });
        await w.wait(6000); const save = w.hold('bookings/upsert'), mine = () => (w.app.bookings || []).length;
        w.app.bookDeal(w.app.deals.find((d) => d.id === 'n1'), 1, 'B'); await w.wait(100); const booked = mine();
        void w.app.refreshBookings(); await w.wait(1500); const during = mine(); await save(); await w.wait(500); w.ui.close();
        return first(`${booked} ⇐ ${during}`, '1 ⇐ 1');
    }],
    more: ['وتعذّرُ «المزيد» لا يُنهي القائمة: تُكمل من حيث وقفت', async (o) => {
        const w = await start(o, Array.from({ length: 45 }, (_, i) => order(`O${String(i).padStart(2, '0')}`, { age: i }))), list = () => globalThis.zzLists.a;
        w.net = 'down'; await list().loadMore(); await w.wait(100); const still = list().hasMore; w.net = 'up'; await list().loadMore(); await w.wait(300);
        const got = `${still} ⇐ ${list().bookings.length}/${list().total}`; w.ui.close(); return first(got, 'true ⇐ 40/45');
    }],
    pressed: ['وتحديثٌ يطلبه التاجرُ بنفسه يقرأ القائمة ولو انقطع البثّ', async (o) => {
        const w = await start(o, [order('A')]); w.sever(); w.tables.bookings.push(order('N', { age: -3 })); globalThis.zzLists.a.reload(); await w.wait(1500);
        const got = w.text().trim(); w.ui.close(); return first(got, 'N+A/2 | /0');
    }],
    mute: ['وخادمٌ لا يعيد صفّاً لا يُقال معه «تمّ»', async (o) => {
        const w = await start(o, [order('A')], { rpc: { merchant_handover_booking: () => null } }), { bookingRepository } = w.load('src/repositories/bookingRepository.ts');
        const said = await w.clock.ask(bookingRepository.merchantHandover('A').then(() => 'تمّ', () => 'لم يتمّ')); w.ui.close(); return first(said, 'لم يتمّ');
    }],
    notices: ['والإشعاراتُ التي وصلت والبثُّ مقطوع تُقرأ مع عودته', async (o) => {
        let list = []; const w = await start(o, [order('A')], { rpc: { browse_notifications: () => ({ ok: true, rows: list, has_more: false, unread_total: list.length, total: list.length }) } }), n = () => (w.app.notifications || []).length, before = n();
        w.sever(); await w.wait(3000); list = [{ id: 'x1', user_id: 'S', type: 'booking', title_ar: 'ن', title_en: 'n', body_ar: 'ن', body_en: 'n', is_read: false, created_at: new Date(NOW).toISOString() }];
        await w.rejoin(); await w.wait(6000); const got = `${before} ⇐ ${n()}`; w.ui.close(); return first(got, '0 ⇐ 1');
    }],
    tail: ['وطلبٌ أُغلق في الغيبة لا يبقى «نشطاً» في ذيل القائمة، وما وصل فيها يُبلَغ كلُّه', async (o) => {
        const many = (n, x, age) => Array.from({ length: n }, (_, i) => order(`${x}${String(i).padStart(2, '0')}`, { age: age + i })), list = () => globalThis.zzLists.a;
        const w = await start(o, many(25, 'O', 100)); await w.away(); w.sever(); await w.wait(20_000); shut(w, 'O19'); w.tables.bookings.unshift(...many(2, 'N', 1)); await w.wait(9000); await w.back(); await w.wait(3000);
        const one = [list().bookings.length, list().bookings.some((b) => b.barcode === 'O19'), list().total, list().hasMore].join(); w.ui.close();
        const x = await start(o, many(3, 'O', 100)); await x.away(); x.sever(); await x.wait(20_000); x.tables.bookings.unshift(...many(40, 'N', 1)); await x.back(); await x.wait(3000);
        const seen = () => [list().bookings.length, list().total, list().hasMore].join(), back = seen(); while (list().hasMore) { await list().loadMore(); await x.wait(20); } const all = seen(); x.ui.close();
        return first([one, back, all].join(' ¦ '), '20,false,26,true ¦ 20,43,true ¦ 43,43,false');
    }],
    beyond: ['وطلبٌ لم تُحمَّل بطاقتُه بعدُ أُغلق: العددُ فوق القائمة ينقص ولا يبقى زائداً', async (o) => {
        const w = await start(o, Array.from({ length: 25 }, (_, i) => order(`O${String(i).padStart(2, '0')}`, { age: 10 + i }))), was = globalThis.zzLists.a.total;
        await w.live('bookings', 'UPDATE', shut(w, 'O23')); await w.wait(1500); const got = `${was} ⇐ ${globalThis.zzLists.a.total}`; w.ui.close(); return first(got, '25 ⇐ 24');
    }],
    stuck: ['ولم تصل القائمةُ أوّلَ مرّة: ما يدلّ على عودة الخادم يُعيد سؤالَها في لحظته، ولا ينتظر موعدَ الإعادة', async (o) => {
        const lost = ['rpc/browse_bookings'], w = await start(o, [order('A')], { lost }); await w.wait(30_000); const during = w.text().trim(); lost.length = 0;
        globalThis.zzLists.a.reload(); globalThis.zzLists.p.reload(); await w.wait(300); const after = w.text().trim(); w.ui.close(); return first(`${during} ⇐ ${after}`, '… | … ⇐ A/1 | /0');
    }],
    deafened: ['وسقط سمعُ الخادم والمقبسُ حيٌّ ينبض: يُقرأ حين يعود، وما دام لا يسمع يُقرأ على الموعد القديم', async (o) => {
        const lag = async (how) => {
            const w = await start(o, [], { wordless: how === 'لم يقل' }); w.pulse(); await w.wait(100_000); if (how === 'لم يقل' || how === 'تكرّر') w.mute = true; else await w.feed('error');
            w.tables.bookings.push(order('Z')); const at = w.clock.now(); if (how === 'عاد' || how === 'تكرّر') { await w.wait(10_000); await w.feed('ok'); }
            while (w.app.storeOpenOrders < 1 && w.clock.now() - at < 400_000) await w.wait(1000); const s = Math.round((w.clock.now() - at) / 1000); w.ui.close(); return s;
        };
        const s = { back: await lag('عاد'), again: await lag('تكرّر'), broken: await lag('سقط'), wordless: await lag('لم يقل') };
        return s.back <= 20 && s.again <= 20 && s.broken <= 90 && s.wordless <= 90 ? '' : JSON.stringify(s);
    }],
    views: ['وتحديثُ عدّادات عروضه كلَّ دقائقَ لا يؤجّل القراءةَ الهادئة إلى الأبد', async (o) => {
        const w = await start(o, [order('A')]); w.pulse(); const at = w.count('bookings/read');
        for (let i = 0; i < 12; i++) { await w.wait(290_000); await w.live('deals', 'UPDATE', { ...w.tables.deals[0] }); }
        const n = w.count('bookings/read') - at; w.ui.close(); return n >= 9 && n <= 14 ? '' : `${n} في الساعة`;
    }],
    partly: ['وتعذّر بعضُ قراءة العودة (العروضُ أو المفضّلة): يُعاد بعد دقيقةٍ لا بعد خمس', async (o) => {
        const out = [];
        for (const tag of ['deals/read', 'favorites/read']) {
            const lost = [], w = await start(o, [order('A')], { lost }); w.pulse(); await w.wait(90_000); await w.away(); await w.wait(20_000); lost.push(tag); await w.back(); await w.wait(3000);
            lost.length = 0; const n = w.count(tag), at = w.clock.now(); while (w.count(tag) === n && w.clock.now() - at < 400_000) await w.wait(1000); const s = Math.round((w.clock.now() - at) / 1000); w.ui.close(); if (s > 90) out.push(`${tag} بعد ${s}`);
        }
        return out.join(' · ');
    }],
    outage: ['وانقطاعٌ يطول لا يجعل الصفحةَ تطرق الخادمَ بلا توقّف: لا والبثُّ وحده ساقط، ولا وكلُّ قراءةٍ تفشل', async (o) => {
        const tags = ['deals/read', 'bookings/read', 'bookings/count', 'rpc/browse_bookings', 'rpc/browse_notifications', 'favorites/read', 'sellers_public/read'];
        const w = await start(o, [order('A')]); await w.wait(90_000); const n = w.count('deals/read'); for (let i = 0; i < 200; i++) { for (const c of [...w.chans]) { c.state = 'errored'; c.say?.('CHANNEL_ERROR'); } await w.wait(3000); }
        const feeds = w.count('deals/read') - n; w.ui.close();
        const lost = [], x = await start(o, [order('A')], { lost }); x.pulse(); await x.wait(90_000); lost.push(...tags); const m = x.asks.length; await x.wait(1_800_000); const asks = x.asks.length - m, news = x.app.lastBookingEvent.seq; x.ui.close();
        return feeds >= 5 && feeds <= 34 && asks / 30 <= 11 && news <= 6 ? '' : JSON.stringify({ feeds, perMinute: Math.round(asks / 30), news });
    }],
    unseen: ['وصفحةُ التاجر المخفيّة تُعيد من المتعذّر طلباتِه وحدها، مرّةً في الدقيقة على الأكثر، وعودتُه تقرأ البقيّة', async (o) => {
        const lost = [], w = await start(o, [order('A')], { lost }); w.pulse(); await w.wait(90_000); lost.push('bookings/read', 'bookings/count', 'rpc/browse_bookings', 'rpc/browse_notifications');
        await w.away(); await w.back(); await w.wait(5000); await w.away(); await w.wait(70_000); const n = w.asks.length; await w.wait(1_800_000); const hid = w.asks.slice(n), times = hid.filter((t) => t === 'bookings/read').length, other = hid.filter((t) => !['bookings/read', 'rpc/browse_notifications'].includes(t)).length; shut(w, 'A'); lost.length = 0; await w.back(); await w.wait(9000);
        const see = w.see(); w.ui.close(); return other === 0 && times > 20 && times < 32 && see === CLOSED ? '' : `${times} · ${other} · ${see}`;
    }],
    feedOnce: ['واستطلاعُ العروض لا يعيد ما قُرئ قبله بلحظات، ويقرؤها كلَّ خمس دقائق، وما تعذّر عند الفتح يُعاد بعد نصف دقيقة', async (o) => {
        const w = await start(o, [order('A')]); w.pulse(); const seen = w.count('deals/read'); await w.wait(100_000); const early = w.count('deals/read') - seen; await w.wait(330_000); const later = w.count('deals/read') - seen; w.ui.close();      // والأولى قراءةُ الاطمئنان بعد دقيقةٍ من الفتح
        const lost = ['deals/read'], x = await start(o, [order('A')], { lost }); const n = x.count('deals/read'); lost.length = 0; await x.wait(45_000); const again = x.count('deals/read') - n; x.ui.close();
        return first(`${early} ${later} ${again}`, '1 2 1');
    }],
    once: ['والعائدُ ومقبسُه مغلق يُقرأ له كلُّ شيءٍ مرّةً لا مرّتين: خبرُ سقوط القنوات القديمة لا يهدم الجديدة', async (o) => {
        const w = await start(o, [order('A')]); await w.wait(90_000); await w.away(); await w.wait(40_000); const old = [...w.chans], n = w.count('deals/read'); old.forEach((c) => { c.state = 'errored'; });
        await w.back(); const fresh = [...w.chans]; await w.wait(100); for (const c of old) c.say?.('CHANNEL_ERROR'); await w.wait(20_000); const kept = fresh.every((c) => w.chans.includes(c)) && fresh.length, all = w.count('deals/read') - n; w.ui.close();
        return kept && all === 1 ? '' : JSON.stringify({ kept, all });
    }],
    brief: ['وانقطاعُ لحظةٍ والتاجرُ ينظر لا يؤخّر طلباً وقع فيها: ثوانٍ لا دقيقة، قرُبت آخرُ قراءةٍ كاملةٍ أو بعدت', async (o) => {
        const got = [];
        for (const age of [5, 40]) {
            const w = await start(o, [order('A')]); await w.wait(90_000); await w.away(); await w.wait(40_000); await w.back(); const n = w.count('deals/read'); let g = 0; while (w.count('deals/read') === n && g++ < 90) await w.wait(100);
            await w.wait(age * 1000); for (const c of [...w.chans]) { c.state = 'errored'; c.say?.('CHANNEL_ERROR'); } w.tables.bookings.push(order('N', { status: 'pending', age: 1 })); await w.wait(9000);
            if (!/N:pending/.test(w.see()) || w.app.storeOpenOrders !== 2) got.push(`${age}: ${w.see()}`); w.ui.close();
        }
        return got.join(' ¦ ');
    }],
    healed: ['وقناةٌ سقطت وعادت وحدها لا تُهدم، ويُقرأ ما كُتب وهي ساقطة', async (o) => {
        const w = await start(o, []); await w.wait(90_000); const all = [...w.chans], c = all.find((x) => /rt-global/.test(x.topic)), told = () => JSON.stringify(w.app.deals).includes('قهوة الغد'), had = told();
        c.state = 'errored'; c.say('CHANNEL_ERROR'); c.state = 'joined'; w.tables.deals[0] = { ...w.tables.deals[0], item_name: 'قهوة الغد' }; await w.wait(9000);
        const now = told(), kept = all.every((x) => w.chans.includes(x)); w.ui.close(); return !had && now && kept ? '' : JSON.stringify({ had, now, kept });
    }],
    offer: ['وعرضٌ مفتوحٌ أمام المشتري: قناتُه لا تُهدم مع غيرها، وما نقص منه أثناء انقطاعها يُقرأ حين تعود', async (o) => {
        const w = await start(o, []), { realtimeService } = w.load('src/services/realtimeService.ts'), told = []; const off = realtimeService.watchDeal('n1', (p) => told.push(p.new.quantity), () => told.push('عادت')); await w.wait(1000);
        await w.fire('online'); await w.wait(3000); await w.live('deals', 'UPDATE', { ...w.tables.deals[0], quantity: 3 }); const mine = told.filter((x) => x === 3).length; w.sever(); await w.wait(2000); await w.rejoin(); await w.wait(1000);
        off(); const left = w.chans.filter((c) => /rt-deal/.test(c.topic)).length; w.ui.close(); return first([mine, told.join('+'), left].join(' ¦ '), '1 ¦ 3+عادت ¦ 0');
    }],
};

const BREAKS = [
    ['والاستطلاعُ لا يعلم أن العروض قُرئت الآن (كما كان)', APP, 'if (!page.ok) return false; feedAt.current = Date.now();', 'if (!page.ok) return false;', ['feedOnce', 'outage'], ['once']],
    ['ويقع مع قراءة النبض لا بعدها', APP, 'const HEALTHY_INTERVAL = 330_000;', 'const HEALTHY_INTERVAL = 300_000;', ['feedOnce'], ['once']],
    ['ومن تعذّر فتحُه ينتظر خمس دقائق', APP, 'if (!page.ok) return false; feedAt.current = Date.now();', 'feedAt.current = Date.now(); if (!page.ok) return false;', ['feedOnce'], ['once']],
    ['ومحادثةٌ فُتحت ثانيةً تكتفي بما عندها (كما كان)', THREAD, 'haveMessagesFetched && readAfter.get(barcode) === seq', 'haveMessagesFetched', ['reopened'], ['thread']],
    ['وتُقرأ مع كلّ فتح', THREAD, 'haveMessagesFetched && readAfter.get(barcode) === seq', 'false', ['reopened'], ['thread']],
    ['وتُعلَّم مقروءةً والصفحةُ مخفيّة', THREAD, "if (ok && document.visibilityState === 'visible') await", 'if (ok) await', ['unseenChat'], ['thread']],
    ['وما لم يصل يُعلَّم مقروءاً (كما كان)', THREAD, 'if (ok && document.visibilityState', 'if (document.visibilityState', ['unseenChat'], ['thread']],
    ['وتعذّرُ القراءة «لا توجد رسائل» (كما كان)', THREAD, '{!booking || haveMessagesFetched\n', '{!booking || true\n', ['unseenChat'], ['thread']],
    ['والرمزُ لا يُجدَّد والصفحةُ مخفيّة', LIVE, '            if (onDuty()) void stayAwake();\n', '', ['renewed'], ['background']],
    ['وما أُغلق لا يُطلب', LIVE, 'if (findUnhealthyChannel()) scheduleReconnect(); else reconnectAttempts = 0;', '', ['renewed'], ['background']],
    ['والقنواتُ تُبنى برمزٍ منتهٍ', LIVE, '    if (!live) return scheduleReconnect();\n', '', ['lapsed'], ['background']],
    ['والعدّادُ تصفّره قناةٌ واحدة (كما كان)', LIVE, 'isConnected = true;      // والعدّادُ', 'isConnected = true; reconnectAttempts = 0;      // والعدّادُ', ['refusing'], ['background']],
    ['والمشتري المخفيُّ يُوصل مع عودة الشبكة', LIVE, "            if (!currentConfig || !onDuty()) return;      // مخفيّةٌ", "            if (!currentConfig) return;      // مخفيّةٌ", ['network'], ['background']],
    ['ومع عودة الشبكة يُقرأ الموقعُ كلُّه والصفحةُ مخفيّة', LIVE, "            if (document.visibilityState !== 'visible') return void rejoinHidden(currentConfig);\n            teardown", '            teardown', ['network'], ['background']],
    ['وتتكدّس كلَّ نصف دقيقة', LIVE, 'if (waiting?.length > STALE_SENDS) waiting.length = 0;', '', ['piled'], ['background']],
    ['ويبقى موعدُ ما قبل الإلغاء', APP, ', expiryTime: updated.expiry_time ?? b.expiryTime,', ',', ['ended'], ['background']],
    ['ولا تُعرف لحظةُ الاكتمال', APP, 'completedAt: updated.completed_at ? Date.parse(updated.completed_at) : b.completedAt }', 'completedAt: b.completedAt }', ['ended'], ['background']],
    ['والقراءةُ المتعذّرة تُفرّغ المحادثة', REPO, "if (error) throw error;\n        return (data || []).map(mapMessage).reverse();", "if (error) return [];\n        return (data || []).map(mapMessage).reverse();", ['thread'], ['search']],
    ['ورسالةُ الانقطاع لا تُقرأ', THREAD, '        if (!missed) return;', '        return;', ['thread'], ['search']],
    ['والمخفيّةُ والمغلقةُ تُقرآن', THREAD, "if (!chatOpen || document.visibilityState !== 'visible') return;", 'if (!chatOpen) return;', ['thread'], ['search']],
    ['ومحادثةٌ أُغلقت تُقرأ مع كلّ عودة', THREAD, "if (!chatOpen || document.visibilityState !== 'visible') return;", "if (document.visibilityState !== 'visible') return;", ['thread'], ['search']],
    ['و«المزيد» يعلق بعد البحث', BROWSE, '        setLoadingMore(false);                          // 🪤', '        // 🪤', ['search'], ['thread']],
    ['والمخفيّةُ لا يُعاد وصلُها (كما كانت)', LIVE, "document.visibilityState === 'visible' || !!(currentConfig?.userId && currentConfig.awaitsOrders?.())", "document.visibilityState === 'visible'", ['background'], ['live', 'away']],
    ['والمقبسُ الساقط لا يُترك', LIVE, 'if (!supabase.realtime.isConnected()) await supabase.realtime.disconnect();', '', ['background'], ['live', 'away']],
    ['ويُوصل كلُّ مخفيّ', LIVE, 'currentConfig.awaitsOrders?.());', 'currentConfig.userId);', ['unhurried'], ['live', 'background']],
    ['العدُّ القديمُ يُثبّتها', HOOK, 'bookings.filter(b => answer.seen.has(b.barcode) && !still.has(b.barcode)).length : 0', '0 : 0', ['blind'], ['live']],
    ['وما غاب عن القائمة يُطرح', HOOK, 'bookings.filter(b => answer.seen.has(b.barcode) && !still.has(b.barcode)).length : 0', '[...answer.seen].filter(b => !still.has(b)).length : 0', ['slide'], ['live', 'blind']],
    ['وعدٌّ لم يصل يصير صفراً', HOOK, 'if (n === null) stop =', 'if (n === null) setAnswer({ who, n: 0, seen: new Set() }); else if (n < 0) stop =', ['blind'], ['live']],
    ['وعدٌّ تعذّر لا يُعاد', HOOK, 'if (n === null) stop = retryWhenSeen(() => { void ask(Math.min(RETRY_MAX, wait * 2)); }, wait);', 'if (n === null) return;', ['hiccup'], ['live']],
    ['ولا يُسأل الخادمُ بعد الحدث', HOOK, '}, [who, bookingEventSeq]);', '}, [who]);', ['blind'], ['live']],
    ['وعلامةُ من خرج تبقى', HOOK, 'answer?.who === who ? answer.n - closed : 0', 'answer ? answer.n - closed : 0', ['swap'], ['live']],
    ['ما فات لا يُقال للقوائم', APP, "if (news && still(uid)) tellBookings('SYNC');", '', ['away', 'gap'], ['live']],
    ['ويُقال قبل أن تصل الطلبات', APP, "        const read = await Promise.all([loadBookings(uid).then(() => say(true),", "        say(true); const read = await Promise.all([loadBookings(uid).then(() => true,", ['both'], ['away', 'live']],
    ['ولا تُقرأ الطلباتُ عند العودة', APP, 'await Promise.all([loadBookings(uid).then(', 'await Promise.all([Promise.resolve().then(', ['away', 'gap'], ['live', 'own']],
    ['وما تعذّر منها لا يُعاد', LIVE, "if (!ok && onDuty()) account.ask('account read failed'", "if (false) account.ask('account read failed'", ['hiccup'], ['live']],
    ['والقديمةُ تكتب فوق الحديثة', APP, 'if (mine < reads.shown) return; ', '', ['overtaken'], ['live', 'late']],
    ['وحذفُ غيري يُسأل عنه', APP, "payload.eventType === 'DELETE' ? bookingsNow.current.some(b => b.barcode === evRow.barcode)", "payload.eventType === 'DELETE' ? true", ['strangers'], ['live', 'late']],
    ['والتاجرُ لا يقرأ حين تبدأ القناةُ تسمع', APP, 'awaitsOrders: () => sellsRef.current || !bookingReads.current.shown,', '', ['opened'], ['away']],
    ['والمشتري يقرأ أيضاً', LIVE, '(!first || currentConfig?.awaitsOrders?.())', '(first || !first)', ['calm'], ['away']],
    ['وعودةُ القناة لا يسمعها أحد', APP, 'onAccountBack: () => { void catchUpAccount(); },', '', ['gap', 'silent', 'slow', 'refused'], ['away', 'live']],
    ['الجوابُ المتأخّر يُعيد الطلب', APP, '(bookingNews.current.get(code)?.seq ?? 0) > asked;', 'false;', ['late'], ['live', 'away']],
    ['والمحذوفُ يعود', APP, 'fresh.filter(b => !(newer(b.barcode) && bookingNews.current.get(b.barcode)?.gone))', 'fresh', ['late'], ['live']],
    ['وحذفُه لا يصل القوائم', APP, "(payload.eventType === 'DELETE' ? payload.old : payload.new) as any;", '(payload.new || payload.old) as any;', ['late'], ['live']],
    ['الطلبُ الثاني يُسقط بدل أن يؤجَّل', LIVE, 'if (!currentConfig) return;\n            const now', 'if (!currentConfig || Date.now() - last < REFRESH_MIN_INTERVAL) return;\n            const now', ['again'], ['away']],
    ['والعائدُ ينتظر ما أُجّل', LIVE, 'if (timer && due <= now + ms) return;', 'if (timer) return;', ['sooner'], ['away']],
    ['وحدثٌ في الخفاء يُلغي العودة', LIVE, 'const since = hiddenAt;', 'const since = lastActivityAt > hiddenAt ? 0 : hiddenAt;', ['hidden'], ['away']],
    ['«أسمع الجداول» لا يُسمع', LIVE, "if (m.status === 'ok') accountHears(true);", "if (m.status === 'ok') return;", ['slow'], ['silent']],
    ['ولا مهلةَ لمن لا يقولها', LIVE, 'hearTimer = setTimeout(() => accountHears(false), HEAR_PATIENCE);', '', ['silent'], ['gap']],
    ['ومن قرأ بالمهلة لا يقرأ حين تُقال', LIVE, 'unheard = !said;', 'unheard = false;', ['deafened'], ['gap', 'silent']],
    ['وأوّلُ انضمامٍ يقرأ مرّتين', LIVE, 'const first = openedAt > 0 && Date.now() - openedAt < FIRST_JOIN;', 'const first = false;', ['calm'], ['gap']],
    ['وكلُّ وصلةٍ تقرأ', LIVE, 'left = Math.min(REFRESH_MIN_INTERVAL, last + REFRESH_MIN_INTERVAL - now);', 'left = 0;', ['calm'], ['gap']],
    ['ولا يُسأل المقبسُ عند العودة', LIVE, '        probeSocket();\n', '', ['probe'], ['away']],
    ['ونبضةٌ واحدةٌ لا تكفي', LIVE, 'if (unanswered) beat(); }, PROBE_PATIENCE);', '}, PROBE_PATIENCE);', ['probe'], ['away']],
    ['ونبضتان دائماً (كما كُتبت أوّلاً)', LIVE, 'if (unanswered) beat(); }, PROBE_PATIENCE);', 'beat(); }, PROBE_PATIENCE);', ['probe'], ['away']],
    ['ونبضةٌ فوق نبضة المكتبة', LIVE, 'if (!unanswered) beat();', 'beat();', ['asleep'], ['probe']],
    ['ولا تُترك نبضتُها أوّلاً', LIVE, 'const OVERDUE_BEAT = 300;', 'const OVERDUE_BEAT = 0;', ['asleep'], ['away']],
    ['والساكنةُ تقرأ كلَّ دقيقة (كما كان)', LIVE, 'alive ? QUIET_REFRESH : STALE_THRESHOLD', 'STALE_THRESHOLD', ['idle'], ['away']],
    ['ولو صمت مقبسُها', LIVE, '!unheard && Date.now() - answeredAt < ANSWER_LIFE', '!unheard', ['idle'], ['away']],
    ['ولا تُقرأ بعد دقيقةٍ من الفتح', LIVE, '        whole = false;', '        whole = true;', ['idle'], ['away']],
    ['والجميعُ يعودون في ثانية', LIVE, 'Math.max(crowd(), since(STALE_THRESHOLD))', 'Math.max(0, since(STALE_THRESHOLD))', ['crowd'], ['gap']],
    ['والعائدُ من ذاكرة المتصفّح يُقرأ مرّتين', LIVE, "full reconnect + re-sync');\n        hiddenAt = 0;", "full reconnect + re-sync');", ['cached'], ['icon']],
    ['وتُسمع المحادثاتُ كلُّها', LIVE, "        filter: `recipient_id=eq.${userId}`,\n", '', ['chat'], ['live']],
    ['ما أغلقه التاجرُ لا يُعلن', REPO, '    realtimeService.bookingSettled(data);\n', '', ['own'], ['live', 'away']],
    ['وما رُفض لا يُقرأ بعده', REPO, "realtimeService.rereadAccount('booking refused'); ", '', ['refused'], ['own']],
    ['وإلغاءُ الردّ لا يُقال', 'src/repositories/refundRepository.ts', "if (d.order_cancelled) realtimeService.rereadAccount('refund cancelled the order');", '', ['refund'], ['own']],
    ['قراءةٌ فشلت تعود فارغة', REPO, "throw error ?? new Error('bookings: no answer');", 'return [];', ['lost'], ['away']],
    ['وعدٌّ فشل يعود صفراً', REPO, "logger.warn('countOpenForStore:', error.message); return null; }", "logger.warn('countOpenForStore:', error.message); return 0; }", ['blind'], ['live']],
    ['وصفحةٌ فشلت تعود «لا طلبات»', REPO, 'return { ...empty, failed: true };', 'return empty;', ['empty', 'lost'], ['live']],
    ['الحدثُ الأوّل من اثنين يضيع', BROWSE, 'const skipped = seq - seenSeqRef.current > 1;', 'const skipped = false;', ['burst'], ['live']],
    ['وتعود القائمةُ إلى صفحتها الأولى', BROWSE, 'Math.min(CATCH_UP_ROWS, Math.max(pageSize, had))', 'pageSize', ['burst'], ['live']],
    ['وقراءةٌ هادئةٌ فشلت تمسح ما على الشاشة', BROWSE, 'if (last.failed) { again(() => { void catchUp.current(); }); return; }', '', ['hiccup'], ['live']],
    ['ولا تُعاد', BROWSE, 'if (last.failed) { again(() => { void catchUp.current(); }); return; }', 'if (last.failed) return;', ['hiccup'], ['live']],
    ['والقائمةُ الطويلةُ تقصر', BROWSE, 'met < 0 ? [] : old.slice(met + 1)', '[]', ['long'], ['burst']],
    ['ومؤشّرُها يعود إلى المئتين', BROWSE, 'rest.length ? { ...last, hasMore: moreRef.current, cursor: cursorRef.current } : last', 'last', ['long'], ['burst']],
    ['وما سُئل عنه قبل الحدث يُكتب بعده', BROWSE, 'if (busyRef.current || heard !== seenSeqRef.current || listRef', 'if (busyRef.current || listRef', ['late'], ['live']],
    ['ولا يُسمع إغلاقُ الصفحة', LIVE, 'function handlePageHide() {\n    hiddenAt = Date.now();\n}', 'function handlePageHide() {\n}', ['icon'], ['away']],
    ['والضغطةُ في طريقها لا تُحمى', APP, 'bookingsInFlightRef.current.has(code) || (bookingNews', '(bookingNews', ['writing'], ['own']],
    ['والعدُّ لا يعرف ما كان مفتوحاً حين سُئل', HOOK, 'new Set([...asked, ...openNow.current])', 'new Set([...openNow.current])', ['counting'], ['blind']],
    ['وما انتهت مهلتُه يبقى معدوداً', HOOK, '[bookings, userId, ended]);', '[bookings, userId]);', ['expired'], ['live']],
    ['والحجزُ الجديدُ لا يُحمى', APP, 'bookingsInFlightRef.current.add(barcode);\n        setBookings(prev => [booking, ...prev]);', 'setBookings(prev => [booking, ...prev]);', ['booking'], ['live']],
    ['و«المزيد» المتعذّر يُنهي القائمة', BROWSE, 'if (gen !== genRef.current || res.failed) return;       //', 'if (gen !== genRef.current) return;       //', ['more'], ['live']],
    ['وطلبُ التحديث لا يفعل شيئاً', BROWSE, 'const reload = useCallback(() => later(0), []);', 'const reload = useCallback(() => {}, []);', ['pressed'], ['live']],
    ['وصفٌّ لم يعد يُقال معه «تمّ»', REPO, "    if (!data) throw new Error('RPC returned no row');\n", '', ['mute'], ['own']],
    ['والإشعاراتُ لا تُقرأ عند العودة', APP, ', notifList.load(uid).catch(() => false)]);', ']);', ['notices'], ['gap']],
    ['والأولى لا تُعاد', BROWSE, 'again(() => setReloadKey(k => k + 1));', '', ['empty'], ['live']],
    ['وذيلُ القائمة يبقى كما كان', BROWSE, 'last.cursor && had > want ? old', 'last.cursor ? old', ['tail'], ['long']],
    ['وما أُغلق قبل أن يُحمَّل لا يُنقص العدد', BROWSE, "else if (state === 'active' && moreRef.current) later();", '', ['beyond'], ['live']],
    ['والقائمةُ تنتظر موعدَها وقد عاد الخادم', BROWSE, 'if (loadingRef.current && retry.current.stop) { setReloadKey(k => k + 1); return; }', '', ['stuck'], ['empty']],
    ['و«أسمع» الثانيةُ لا تعني شيئاً', LIVE, 'function accountHears(said: boolean) {\n', 'function accountHears(said: boolean) {\n    if (!unheard) return;\n', ['deafened'], ['slow']],
    ['وسقوطُ سمعه لا يُلتفت إليه', LIVE, 'else unheard = true; } });', '} });', ['deafened'], ['slow']],
    ['والنبضُ يكفي وإن لم يسمع', LIVE, 'whole && !unheard && ', 'whole && ', ['deafened'], ['idle']],
    ['والموعدُ من آخر حدث (كما كان)', LIVE, 'if (Date.now() - readAt > (alive', 'if (Date.now() - lastActivityAt > (alive', ['views'], ['live']],
    ['وما نقص من قراءة العودة لا يُحسب', LIVE, 'whole = ok !== false;', 'whole = true;', ['partly'], ['idle']],
    ['والمفضّلةُ المتعذّرة تقول «وصلت»', 'src/hooks/useFavorites.ts', "put({ state: 'failed' }); return false; }", "put({ state: 'failed' }); return true; }", ['partly'], ['live']],
    ['والعروضُ المتعذّرة كذلك', APP, 'if (!page.ok) return false;', 'if (!page.ok) return true;', ['partly'], ['live']],
    ['وكلُّ محاولةِ وصلٍ تقرأ الموقعَ كلَّه', LIVE, 'const rebuilt = (reason: string) => requestRefresh(reason, Math.max(crowd(), since(STALE_THRESHOLD)));', 'const rebuilt = (reason: string) => requestRefresh(reason, crowd());', ['outage'], ['gap']],
    ['وكلُّ قراءةٍ فاشلةٍ تقول للقوائم «اقرئي»', APP, 'news = ok || !r.missed;', 'news = true;', ['outage'], ['hiccup']],
    ['والمخفيّةُ تُعيد قراءةَ حساب من لا ينتظر طلباً', LIVE, 'if (!ok && onDuty()) account', 'if (!ok) account', ['unhurried'], ['hiccup']],
    ['ولا تُعيدها لمن ينتظر', LIVE, 'if (!ok && onDuty()) account', "if (!ok && document.visibilityState !== 'hidden') account", ['unseen'], ['hiccup']],
    ['وتُعيد العدَّ والقوائم', 'src/utils/retryWhenSeen.ts', "if (document.visibilityState === 'hidden') document.addEventListener('visibilitychange', look); else run();", 'run();', ['unseen'], ['hiccup']],
    ['وخبرُ القديمة يهدم الجديدة', LIVE, 'if (findUnhealthyChannel()) {\n            teardownChannels();', 'if (true) {\n            teardownChannels();', ['once', 'healed'], ['crowd']],
    ['وما عاد وحده لا يُقرأ ما فاته', LIVE, "requestRefresh('reconnect-backoff', soon());", '', ['healed'], ['once', 'brief']],
    ['والمؤجَّلةُ تبقى مؤجَّلةً وقد عاد البثّ', LIVE, "if (late) requestRefresh('account channel back', wait);", '', ['brief'], ['once', 'gap']],
    ['ويُكتفى بانتظارها', LIVE, '(!late || wait > CROWD) && ', '!late && ', ['brief'], ['once', 'gap']],
    ['ولا فاصلَ لمن يسقط ويعود', LIVE, 'const BACK_SPACING = 20_000;', 'const BACK_SPACING = 0;', ['outage'], ['brief', 'healed']],
    ['وقناةُ العرض تُهدم معها', LIVE, "topic.includes('rt-global') ||", "topic.includes('rt-global') || topic.includes('rt-deal-') ||", ['offer'], ['gap']],
    ['ولا يُقرأ العرضُ حين تعود', LIVE, '            if (heard) onBack();\n', '', ['offer'], ['gap']],
    ['ويُقرأ مع كلّ فتح', LIVE, '            if (heard) onBack();\n', '            onBack();\n', ['offer'], ['gap']],
];

if (require.main === module) suite('الطلباتُ التي تنتظر التاجر: لا تعلق علامتُها ولا تضيع', CASES, BREAKS);
