/**
 * botWorld.js — البوتان الحقيقيّان فوق قاعدةٍ من طلباتٍ في الذاكرة (v17.59)
 * ═══════════════════════════════════════════════════════════════════════
 * يُضغط زرٌّ كما يضغطه الناس فيعود ما أُرسل. ملفّا البوتين كما هما، وما حولهما (مكتبةُ تيليجرام والشبكةُ والقاعدة) بديلٌ:
 *   telegram(o, who, db) · whatsapp(o, who, db)      ⇐ `who` = 'buyer' | 'seller' · `o.patched` كسرات
 *   w.tap(id)      ⇒ نصُّ ما أُرسل      w.sent      ⇒ الرسائلُ بأزرارها      w.asks ⇒ ما سُئلت عنه القاعدة      w.down ⇒ خادمٌ مقطوع
 * وتيليجرام يرفض رسالةً فيها رمزٌ محجوزٌ بلا هروب، كما يفعل الخادمُ الحقيقيّ: `w.refused`.
 */
'use strict';
const fs = require('fs'), path = require('path');
const { makeLoader, read } = require('./realModules');

const TG = 'server/bot.js', WA = 'server/flows/whatsapp.js', HOUR = 3600e3, DAY = 24 * HOUR;
const KEYS = ['server/flows/sellerDeals.js', 'server/lib/catalog.js', 'server/lib/httpDeadline.js'];      // ما يستدعي مكتبةَ تيليجرام أو الشبكة
const past = (b) => ['completed', 'cancelled', 'expired'].includes(b.status);
const SERVER = { fs, path, 'lib/geoNames.json': JSON.parse(read('server/lib/geoNames.json')) }, LIB = path.resolve(__dirname, '../../server/lib');      // ورقةُ الفاتورة تقرأ خطَّها من جوارها
let phones = 0;      // جلساتُ البوت في وحدةٍ مشتركة: لكلّ بوتٍ هنا رقمٌ لا يعرفه غيرُه

/** ما تردّه القاعدةُ للبوتين. القوائمُ أحدثُ ما حُجز أوّلاً، بسقفٍ كما على الخادم. */
const database = (w, who, db, limits = {}) => {
    const list = (a, n) => (w.down ? null : db.filter((b) => a.p_scope === 'all' || !a.p_scope || past(b) === (a.p_scope === 'previous')).map((b) => ({ ...b, booked_at_ms: b.sort_at, ack_at_ms: null, hold_running: !past(b) })).sort((x, y) => y.sort_at - x.sort_at).slice(0, n));
    const user = { id: 'u1', user_type: who, name: 'اسم', shop: 'متجر', is_suspended: false };
    return { bot_is_enabled: () => true, wa_bot_is_enabled: () => true, bot_get_user: () => user, bot_get_my_bookings: (a) => list(a, limits.buyer || 20), bot_get_seller_bookings: (a) => list(a, limits.seller || 30),
        bot_lookup_booking: (a) => (w.down ? null : { success: true, booking: { ...db.find((b) => b.barcode === a.p_code) } }), bot_verify_booking: (a) => { const { barcode, deal_name, user_name, user_phone, quantity, status } = db.find((b) => b.barcode === a.p_barcode) || {}; return { success: !!barcode, barcode, deal_name, user_name, user_phone, quantity, status }; } };
};
const answer = (w, rpcs) => async (fn, a) => { w.asks.push(fn); return rpcs[fn] ? rpcs[fn](a) : null; };
const flat = (t) => String(t || '').replace(/\s+/g, ' ');

const whatsapp = (o, who, db, limits) => {
    const from = String(966500000000 + ++phones), w = { down: false, asks: [], sent: [] }; Object.assign(process.env, { WHATSAPP_PHONE_NUMBER_ID: '1', WHATSAPP_ACCESS_TOKEN: 'x' });
    const load = makeLoader({ patched: { ...Object.fromEntries([WA, 'server/lib/catalog.js', 'server/lib/httpDeadline.js'].map((f) => [f, read(f)])), ...o.patched }, stubs: { telegraf: { Markup: {} }, ...SERVER },
        globals: { __dirname: LIB, fetch: async (_, x) => { w.sent.push(JSON.parse(x?.body || '{}')); return new globalThis.Response('{"ok":true}', { status: 200 }); } } });
    const bot = load(WA).create({ rpc: answer(w, database(w, who, db, limits)), APP_URL: 'https://x', botBookedBarcodes: new Set(), SEASON: { active: async () => null, current: () => null } });
    w.tap = async (id, text) => { w.sent.length = 0; w.asks.length = 0; await bot.handleMessage(from, text ? { type: 'text', text: { body: text } } : { type: 'interactive', interactive: { button_reply: { id } } }); return flat(w.sent.map((m) => m.interactive?.body?.text || m.text?.body || '').join(' ')); };
    /** صفوفُ القائمة وأزرارُ الرسالة: [المعرّف، العنوان، الوصف]. */
    w.rows = () => w.sent.flatMap((m) => [...(m.interactive?.action?.sections || []).flatMap((s) => s.rows).map((r) => [r.id, r.title, r.description || '']), ...(m.interactive?.action?.buttons || []).map((b) => [b.reply.id, b.reply.title, ''])]);
    return w;
};

/** رمزٌ محجوزٌ في MarkdownV2 بلا هروبٍ خارج الشيفرة (`…`): تيليجرام يردّ الرسالةَ كلَّها. */
const badMarkdown = (t) => (String(t).replace(/\\[\s\S]/g, '').replace(/`[^`]*`/g, '').replace(/\[[^\]]*\]\([^)]*\)/g, '').match(/[.!()\-=+|{}>#~[\]]/) || [null])[0];
const telegram = (o, who, db, limits) => {
    const id = 700000000 + ++phones, w = { down: false, asks: [], sent: [], refused: [] }, bots = [], nothing = () => {}, none = async () => ({});
    class Telegraf {
        constructor() { this.before = []; this.acts = []; this.telegram = new Proxy({}, { get: () => none }); bots.push(this); }
        use(...f) { this.before.push(...f); return this; }
        action(match, ...f) { this.acts.push([match, f[f.length - 1]]); return this; }
        launch() { return Promise.resolve(); }
    }
    for (const x of ['start', 'command', 'on', 'hears', 'help', 'catch', 'settings']) Telegraf.prototype[x] = function () { return this; };
    const button = { callback: (text, data) => ({ text, callback_data: data }), url: (text, url) => ({ text, url }), webApp: (text, url) => ({ text, url }), locationRequest: (text) => ({ text }) };
    const keys = (rows) => { const x = { reply_markup: { inline_keyboard: rows }, resize: () => x, oneTime: () => x }; return x; }, Markup = { button, inlineKeyboard: keys, keyboard: keys, removeKeyboard: () => keys([]) };
    const express = Object.assign(() => ({ use: nothing, get: nothing, post: nothing, listen: nothing }), { json: () => nothing, raw: () => nothing }), rpc = answer(w, database(w, who, db, limits)), still = () => ({ unref: nothing });
    const load = makeLoader({ patched: { ...Object.fromEntries([TG, WA, ...KEYS].map((f) => [f, read(f)])), ...o.patched },
        stubs: { telegraf: { Telegraf, Markup }, express, '@supabase/supabase-js': { createClient: () => ({ rpc: async (fn, a) => ({ data: await rpc(fn, a), error: null }) }) }, ...SERVER },
        globals: { __dirname: LIB, setTimeout: still, setInterval: still, fetch: none, console: { log: nothing, warn: nothing, error: nothing }, process: { env: { SUPABASE_URL: 'https://db.test', SUPABASE_ANON_KEY: 'x', TELEGRAM_BOT_TOKEN: 'x', BOT_MODE: 'off' }, on: nothing, once: nothing, uptime: () => 1 } } });
    load(TG); const bot = bots[0];
    w.tap = async (data) => {
        w.sent.length = 0; w.asks.length = 0; w.refused.length = 0;
        const send = async (text, extra = {}) => { const bad = extra.parse_mode === 'MarkdownV2' && badMarkdown(text); if (bad) { w.refused.push(`${bad} في: ${flat(text).slice(0, 80)}`); throw new Error("can't parse entities"); } w.sent.push({ text: String(text), keys: (extra.reply_markup?.inline_keyboard || []).flat() }); return {}; };
        const ctx = { updateType: 'callback_query', from: { id, language_code: 'ar' }, chat: { id }, callbackQuery: { data }, telegram: bot.telegram, answerCbQuery: none, reply: send, replyWithPhoto: (_, x) => send(x?.caption, x), editMessageReplyMarkup: none, deleteMessage: none };
        const act = bot.acts.map(([m, f]) => [typeof m === 'string' ? (m === data ? [data] : null) : data.match(m), f]).find(([m]) => m); if (!act) return `لا زرَّ لِـ${data}`;
        const step = async (i) => (i < bot.before.length ? bot.before[i](ctx, () => step(i + 1)) : (ctx.match = act[0], act[1](ctx)));
        await step(0); for (let i = 0; i < 40; i++) await new Promise(globalThis.setImmediate);      // المعالجُ لا ينتظر شاشتَه: يُترك ما بدأه حتى يتمّ
        return flat(w.sent.map((m) => m.text).join(' '));
    };
    w.rows = () => w.sent.flatMap((m) => m.keys.map((k) => [k.callback_data || k.url || '', k.text, '']));
    return w;
};

module.exports = { telegram, whatsapp, TG, WA, HOUR, DAY };
