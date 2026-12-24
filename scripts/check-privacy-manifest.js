#!/usr/bin/env node
/**
 * check-privacy-manifest.js — بيانُ الخصوصية في تطبيق آيفون يطابق ما نُعلنه في المتجر (v17.40)
 *
 * رأسُ `PrivacyInfo.xcprivacy` يقول إن الاثنين يتطابقان وإن تضاربَهما سببُ رفضٍ عند أبل — ولم يكن شيءٌ يفحصه:
 * كان البيانُ بلا معرّف الحساب والموقع التقريبيّ، وكلاهما بلا كلمات البحث (وهي تُحفظ في `track_search`).
 * فالجدولُ في `store/APP-PRIVACY.md` يحمل اسمَ كلّ صنفٍ كما تكتبه أبل، ويُقارَن هنا: الصنفُ والربطُ بالهويّة والغرض.
 *
 * وأسماءُ الأصناف من قائمة سماح: اسمٌ لا تعرفه أبل يُسقط رفعَ التطبيق كلَّه، ولا يظهر ذلك قبل الرفع.
 */
const fs = require('fs');
const path = require('path');

const ROOT = path.resolve(__dirname, '..');
const read = (f) => fs.readFileSync(path.join(ROOT, f), 'utf8');
const P = 'NSPrivacyCollectedDataType';

/** ما نعلنه — كلُّه مقروءٌ في بيان تطبيقٍ أو حزمةٍ منشورة، أو رُفع به تطبيقُنا وقبلته أبل. */
const KNOWN = ['Name', 'EmailAddress', 'PhoneNumber', 'PhysicalAddress', 'PreciseLocation', 'CoarseLocation', 'PhotosorVideos',
    'EmailsOrTextMessages', 'OtherUserContent', 'CustomerSupport', 'SearchHistory', 'UserID', 'DeviceID', 'PurchaseHistory',
    'ProductInteraction', 'CrashData'];
const PURPOSES = { 'App Functionality': 'AppFunctionality', Analytics: 'Analytics' };

const line = (type, linked, purposes) => `${type} · ${linked ? 'مرتبط' : 'غيرُ مرتبط'} · ${[...purposes].sort().join('+')}`;

function manifest(xml) {
    const list = xml.replace(/<!--[\s\S]*?-->/g, '').match(new RegExp(`<key>${P}s</key>\\s*<array>([\\s\\S]*?)\\n    </array>`));
    if (!list) throw new Error('لا قائمةَ أصنافٍ في البيان');
    return list[1].split('<dict>').slice(1).map((d) => {
        const type = d.match(new RegExp(`<key>${P}</key>\\s*<string>${P}(\\w+)</string>`));
        const linked = d.match(new RegExp(`<key>${P}Linked</key>\\s*<(true|false)/>`));
        const tracking = d.match(new RegExp(`<key>${P}Tracking</key>\\s*<(true|false)/>`));
        const purposes = [...d.matchAll(new RegExp(`<string>${P}Purpose(\\w+)</string>`, 'g'))].map((m) => m[1]);
        if (!type || !linked || !tracking || !purposes.length) throw new Error(`صنفٌ ناقص: ${d.replace(/\s+/g, ' ').slice(0, 120)}`);
        return { type: type[1], linked: linked[1] === 'true', tracking: tracking[1] === 'true', purposes };
    });
}

function declared(md) {
    const apple = md.split(/^## /m).find((s) => s.startsWith('🍎'));
    return apple.split('\n').filter((l) => /^\| \*\*/.test(l)).flatMap((row) => {
        const cells = row.split('|').map((c) => c.replace(/\*/g, '').trim());
        const types = [...cells[1].matchAll(/`(\w+)`/g)].map((m) => m[1]);
        const purposes = cells[5].split('·').map((p) => PURPOSES[p.trim()] || `؟${p.trim()}`);
        if (!types.length) throw new Error(`سطرٌ بلا اسم صنف: ${cells[1]}`);
        return types.map((type) => ({ type, linked: cells[3] === 'نعم', tracking: cells[4] === 'نعم', purposes }));
    });
}

function problems(xml, md) {
    const has = manifest(xml), says = declared(md), out = [];
    const lines = (list) => list.map((e) => line(e.type, e.linked, e.purposes));
    lines(says).filter((l) => !lines(has).includes(l)).forEach((l) => out.push(`في الجدول لا في البيان: ${l}`));
    lines(has).filter((l) => !lines(says).includes(l)).forEach((l) => out.push(`في البيان لا في الجدول: ${l}`));
    has.filter((e) => !KNOWN.includes(e.type)).forEach((e) => out.push(`اسمٌ لا نعرف أن أبل تقبله: ${e.type}`));
    [...has, ...says].filter((e) => e.tracking).forEach((e) => out.push(`تتبُّعٌ معلَن: ${e.type} (لا نتتبّع أحداً خارج تاكي)`));
    if (new Set(has.map((e) => e.type)).size !== has.length) out.push('صنفٌ مكرَّرٌ في البيان');
    if (has.length < 10) out.push(`البيانُ فيه ${has.length} أصناف — القارئُ لم يقرأه`);
    return out;
}

const XML = read('ios/App/App/PrivacyInfo.xcprivacy'), MD = read('store/APP-PRIVACY.md');

/** كلُّ كسرةٍ تغيّر موضعاً واحداً، ويُطلب أن تُمسك بسببها هو. */
const swap = (text, from, to) => { if (text.split(from).length !== 2) throw new Error(`مرساةٌ غيرُ فريدة: ${from}`); return text.replace(from, () => to); };
const entryOf = (type) => XML.split('        <dict>\n').find((d) => d.includes(`<string>${P}${type}</string>`));
const BREAKS = [
    ['صنفٌ يسقط من البيان', () => [swap(XML, `        <dict>\n${entryOf('SearchHistory')}`, ''), MD], 'في الجدول لا في البيان: SearchHistory'],
    ['صنفٌ يسقط من الجدول', () => [XML, swap(MD, ' · الشكاوى `CustomerSupport`', '')], 'في البيان لا في الجدول: CustomerSupport'],
    ['الربطُ بالهويّة يختلف', () => [XML, swap(MD, 'تقاريرُ الأعطال | نعم | **لا** |', 'تقاريرُ الأعطال | نعم | نعم |')], 'في البيان لا في الجدول: CrashData · غيرُ مرتبط'],
    ['الغرضُ يختلف', () => [XML, swap(MD, 'مقرَّباً | نعم | نعم | لا | Analytics |', 'مقرَّباً | نعم | نعم | لا | App Functionality |')], 'في الجدول لا في البيان: CoarseLocation · مرتبط · AppFunctionality'],
    ['اسمٌ مخترَع في الاثنين', () => [swap(XML, `${P}SearchHistory<`, `${P}SearchWords<`), swap(MD, '`SearchHistory`', '`SearchWords`')], 'اسمٌ لا نعرف أن أبل تقبله: SearchWords'],
    ['تتبُّعٌ في البيان', () => [swap(XML, entryOf('DeviceID'), entryOf('DeviceID').replace(`${P}Tracking</key><false/>`, `${P}Tracking</key><true/>`)), MD], 'تتبُّعٌ معلَن: DeviceID'],
];

const found = problems(XML, MD);
const missed = BREAKS.filter(([, make, why]) => !problems(...make()).some((p) => p.startsWith(why))).map(([name]) => `كسرةٌ لم تُمسك: ${name}`);
const all = [...found, ...missed];
if (all.length) {
    console.error('❌ بيانُ الخصوصية (ios/App/App/PrivacyInfo.xcprivacy) وجدولُ المتجر (store/APP-PRIVACY.md):');
    all.forEach((p) => console.error(`   • ${p}`));
    process.exit(1);
}
console.log(`✅ بيانُ الخصوصية يطابق جدولَ المتجر: ${manifest(XML).length} صنفاً، و${BREAKS.length} كسراتٍ كلُّها تُمسك`);
