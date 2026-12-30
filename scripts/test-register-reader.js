#!/usr/bin/env node
/**
 * test-register-reader.js — ما يُقال للمراجع عن صورة السجل (v17.55)
 *
 * «يقرا صورة السجل اللي رفعها التاجر … وقارن بينها خصوصا رقم السجل التجاري واسم المؤسسة» (ناصر).
 *
 * الخطأُ هنا أغلى من السكوت: «الرقم نفسه» لصورةٍ فيها غيرُه يمرّر مزوّراً، و«رقمٌ آخر» لصورةٍ لم تُقرأ يردّ تاجراً صادقاً.
 * 🪤 والوثائقُ في هذا الملفّ كلُّها مصنوعة: لا رقمَ ولا اسمَ ولا صورةَ من سجلٍّ حقيقيّ.
 */
process.exitCode = 1;
const fs = require('fs'), path = require('path');
const { read, makeLoader } = require('./lib/realModules');
const { makeBreakOf } = require('./lib/breakOf');

let pass = 0, fail = 0;
const check = (name, ok, why = '') => { if (ok) pass += 1; else fail += 1; console.log(`  ${ok ? '✓' : '✗'} ${name}${ok ? '' : ` ${why}`}`); };
const OWN = path.join(__dirname, '..', require('./copy-static').READER_DIR), DIR = 'src/services/registerReader/', at = (f) => `${DIR}${f}.ts`;
const eq = (a, b) => JSON.stringify(a) === JSON.stringify(b);

/** رقمٌ موحّدٌ مصنوعٌ تصحّ خانةُ تحقّقه، وآخرُ لا تصحّ. */
const withCheck = (nine) => { for (let d = 0; d < 10; d++) { let s = 0; [...`${nine}${d}`].reverse().forEach((c, i) => { let v = +c; if (i % 2) { v *= 2; if (v > 9) v -= 9; } s += v; }); if (s % 10 === 0) return `${nine}${d}`; } return ''; };
const U = withCheck('700000123'), OTHER_U = withCheck('700000987'), CR = '1010000123', ID = '1088888888';
const box = { x0: 0, y0: 0, x1: 100, y1: 20 };
const seen = (value, over = {}) => ({ value, sure: true, candidate: true, reads: value ? [value] : [], box, ...over });
const rows = (...lines) => lines.map((text, i) => ({ text, conf: 90, box: { x0: 0, y0: i * 30, x1: 400, y1: i * 30 + 20 }, words: text.split(' ').map((w, j) => ({ text: w, conf: 90, x0: 380 - j * 40, x1: 400 - j * 40, y0: i * 30, y1: i * 30 + 20 })) }));

/** صفٌّ في موضعٍ بعينه: `y` أعلاه، و`h` ارتفاعُ حروفه، و`x1` حافّتُه اليمنى. */
const row = (text, y, { conf = 90, h = 20, x1 = 400 } = {}) => { const words = text.split(' ').map((w, j) => ({ text: w, conf, x0: x1 - 20 - j * 40, x1: x1 - j * 40, y0: y, y1: y + h })); return { text, conf, words, box: { x0: words[words.length - 1].x0, x1, y0: y, y1: y + h } }; };

// ─── ① الرقم ────────────────────────────────────────────────────────
const numberCases = (patched) => {
    const { compareNumber: is, inOtherCell, joinNumbers, nearestFirst } = makeLoader({ patched })(at('numbers'));
    return {
        same: is(U, [seen(U)]) === 'same' && is(CR, [seen(CR), seen(U)]) === 'same',
        typed: is('٧' + [...U.slice(1)].map((c) => '٠١٢٣٤٥٦٧٨٩'[+c]).join(''), [seen(U)]) === 'same' && is(` ${U.slice(0, 4)} ${U.slice(4)} `, [seen(U)]) === 'same',
        likely: is(U, [seen(U, { sure: false })]) === 'likely',
        different: is(U, [seen(OTHER_U)]) === 'different',
        // قُرئ في الموضع نفسِه مرّةً كما كتبه التاجر ⇒ لا يُقال إنه رقمٌ آخر
        doubt: is(U, [seen(OTHER_U, { reads: [OTHER_U, U] })]) === 'unclear' && is(U, [seen(OTHER_U, { sure: false })]) === 'unclear',
        sort: is(CR, [seen(U)]) === 'other-sort' && is(U, [seen(CR)]) === 'other-sort' && is(CR, [seen(U, { sure: false })]) === 'unclear',
        // هاتفٌ أو تاريخٌ في الورقة ليس «رقماً آخر»
        phone: is(U, [seen('0500000000', { candidate: false })]) === 'unclear',
        none: is(U, []) === 'unclear' && is('', [seen(U)]) === 'unclear' && is('12345', [seen(U)]) === 'unclear' && is(U, [seen(null, { reads: [] })]) === 'unclear',
        join: (() => { const j = joinNumbers([seen(U)], [seen(U, { box: { ...box, x0: 2 } })]); return j.filter((n) => n.value === U).length === 1; })(),
        near: nearestFirst(U, [seen(OTHER_U), seen(U), seen('0500000000', { candidate: false })]).map((n) => n.value).join() === `${U},${OTHER_U}`,
        // هويّةُ التاجر في خانتها ليست رقمَ سجلّه ولو كتبها هو
        cell: is(ID, [seen(ID, { candidate: false, other: true }), seen(U)]) === 'other-sort' && inOtherCell(ID, [seen(ID, { candidate: false, other: true })])
            && is(CR, [seen(CR), seen(CR, { candidate: false, other: true })]) === 'same' && !inOtherCell(CR, [seen(CR), seen(CR, { candidate: false, other: true })]),
        // لم يُقرأ عنوانُه: يُعرض وتحكم العين
        bare: is(CR, [seen(CR, { candidate: false }), seen(U)]) === 'loose' && is(ID, [seen(ID, { candidate: false })]) === 'loose' && nearestFirst(CR, [seen(U), seen(CR, { candidate: false })])[0].value === CR,
        // قُرئت تسميةُ الهويّة ولم تُقرأ أرقامُها، والنظرةُ الأولى قرأتها: خانتُها تبقى معروفة
        faint: (() => { const j = joinNumbers([seen(ID, { candidate: false }), seen(U, { box: { ...box, y0: 60, y1: 80 } })], [seen(null, { candidate: false, other: true })]); return j[0].value === ID && j[0].other === true && !j[0].candidate && is(ID, j) === 'other-sort' && inOtherCell(ID, j); })(),
        noise: nearestFirst(U, [seen(U), seen('1920110000', { sure: false })]).length === 1 && nearestFirst(U, [seen(OTHER_U), seen(`${U.slice(0, 9)}${(+U[9] + 1) % 10}`, { sure: false })]).length === 2,
    };
};

// ─── ② الاسم ────────────────────────────────────────────────────────
const nameCases = (patched) => {
    const c = makeLoader({ patched })(at('certificate'));
    // الورقةُ: عنوانُها، ثمّ الاسمُ في موضعه، ثمّ ما بعده. و`read` ما قُرئ في موضع الاسم إن خالف سطرَ الورقة
    const say = (typed, line, { conf = 90, read = line, below = [] } = {}) => { const page = rows('شهادة السجل التجاري', line, ...below); return c.compareName(typed, c.findClaim(page, typed), { value: read, conf, high: 20, box: page[1].box }); };
    const line = (value, over = {}) => ({ value, conf: 90, high: 20, box, ...over });
    const person = (account, holder) => c.comparePerson(account, null, { owner: line(holder), manager: null });
    // الورقةُ كما تُقرأ: صفوفٌ في مواضعها، والاسمُ يُستخرج منها
    const read = (typed, ...page) => { const all = [row('شهادة السجل التجاري', 0), ...page]; return c.compareName(typed, c.findClaim(all, typed), c.fieldsOf(all).name); };
    const number = row(`الرقم الوطني الموحد ${U}`, 200), LONG = 'شركة واحة الاختبار لبيع القهوة';
    return {
        same: say('مؤسسة النور للتجارة', 'مؤسسة النور للتجارة').is === 'same',
        letters: say('مؤسسة الأمل للتجارة', 'مؤسسه الامل للتجاره').is === 'same',
        glued: say('مخبز سنابل الخير', 'مخبزسنابل الخير').is === 'same',
        split: (() => { const v = say('مؤسسة بستان الاختبار للزهور', 'مؤسسة بستان الاختبار للزهور', { read: 'مؤسسة بستان ال ختبار للزهور', conf: 80 }); return v.is === 'same' && !v.more.length; })(),
        near: (() => { const v = say('مؤسسة سنابل للتجارة', 'مؤسسة سنابك للتجارة'); return v.is === 'near' && eq(v.look, [{ word: 'سنابل', near: 'سنابك' }]) && !v.more.length; })(),
        // كلمةٌ واحدةٌ أخرى تماماً، ومجموعُ الاسم متقارب
        swapped: (() => { const v = say('مؤسسة النور للتجارة', 'مؤسسة البدر للتجارة'); return v.is === 'other' && eq(v.look, [{ word: 'النور', near: 'البدر' }]); })(),
        other: say('مؤسسة النور للتجارة', 'مخابز الواحة الحديثة').is === 'other',
        blurred: say('مؤسسة النور للتجارة', 'مخابز الواحة الحديثة', { conf: 40 }).is === 'unclear',
        half: (() => { const v = say('مؤسسة النور', 'مؤسسة النور للمقاولات العامة'); return v.is === 'near' && v.more.join(' ') === 'للمقاولات العامة'; })(),
        lost: (() => { const v = say('مؤسسة النور للتجارة العامة', 'مؤسسة النور للتجارة'); return v.is === 'near' && eq(v.look, [{ word: 'العامة', near: '' }]); })(),
        // منشأةٌ أخرى يحوي اسمُها كلَّ ما كتبه (كانت تُقال «الاسم نفسه»)
        middle: [['مؤسسة النور للتجارة', 'مؤسسة سما النور للتجارة', 'سما'], ['مؤسسة النور للتجارة', 'مؤسسة النور 2 للتجارة', '2'], ['مؤسسة النور', 'مؤسسة ام النور', 'ام']].every(([a, b, extra]) => { const v = say(a, b); return v.is === 'near' && v.more.join(' ') === extra; }),
        order: (() => { const v = person('أحمد محمد الغامدي', 'محمد أحمد الغامدي'); return v.is === 'near' && v.moved.join(' ') === 'أحمد محمد' && !v.look.length && !v.more.length; })(),
        family: (() => { const v = person('سالم الفلاني', 'سالم أحمد محمد الفلاني'); return v.is === 'near' && v.more.join(' ') === 'أحمد محمد' && !v.look.length; })(),
        stranger: person('سالم الفلاني', 'خالد سعيد الفرضي').is === 'other' && person('سالم أحمد الفلاني', 'سالم أحمد الفلاني').is === 'same',
        place: (() => { const v = say('مؤسسة النور للتجارة', 'مخابز الواحة الحديثة', { below: ['المدينة الخبر', 'فرع مؤسسة النور للتجارة'] }); return v.is === 'near' && /النور/.test(v.also) && v.read === 'مخابز الواحة الحديثة'; })(),
        silent: c.compareName('مؤسسة النور', null, null).is === 'unclear' && c.compareName('', null, line('مؤسسة النور')).is === 'unclear',
        // الاسمُ على سطرين، وآخرُه كلمةٌ قصيرة: من كتب أوّلَه وحده لم يكتب الاسم
        wrap: (() => { const page = [row(LONG, 60), row('فرع 2', 90), number], v = read(LONG, ...page); return v.is === 'near' && v.more.join(' ') === 'فرع 2' && read(`${LONG} فرع 2`, ...page).is === 'same' && read(`${LONG} فرع 2`, ...page).read === `${LONG} فرع 2`; })(),
        lines: (() => { const page = [row('مجموعة أركان الافتراض للتجارة', 60), row('والصناعة والمقاولات والتشغيل', 90), row('والصيانة المحدودة', 120), number], all = page.slice(0, 3).map((r) => r.text).join(' '); return read(all, ...page).is === 'same' && read(page.slice(0, 2).map((r) => r.text).join(' '), ...page).is === 'near'; })(),
        // وفي الجدول: تتمّتُه تحته لا تحت التسمية، ويُحتمل بُعدُها. وصفٌّ يمتدّ تحت التسمية حقلٌ آخرُ لم تُقرأ تسميتُه
        table: (() => { const head = row('الاسم التجاري: مؤسسة نسيج التجربة للخياطة', 60), rest = row('والتطريز', 104, { x1: 300 }), other = row('دوا شركة مسوولية', 104); return read('مؤسسة نسيج التجربة للخياطة والتطريز', number, head, rest).is === 'same' && read('مؤسسة نسيج التجربة للخياطة', number, head, rest).is === 'near' && read('مؤسسة نسيج التجربة للخياطة', number, head, other).is === 'same'; })(),
        // ومكانُه مكانُ كلماته، لا التسميةِ قبلها: به تُقصّ صورتُه
        spot: (() => { const f = c.fieldsOf([row('الاسم التجاري: مؤسسة نسيج التجربة للخياطة', 60), row('والتطريز', 104, { x1: 300 })]).name; return f.box.x1 === 320 && f.box.x0 === 180 && f.box.y0 === 60 && f.box.y1 === 124 && c.fieldsOf([row('شهادة السجل التجاري', 0), row(LONG, 60), number]).name.box.x1 === 400; })(),
        // وما تحته ليس منه: شارةُ الحالة، وخربشةٌ لم تُقرأ، وسطرٌ بلغةٍ أخرى، ورقمٌ طويل
        below: ['نشط', 'Taki Trading', '7000 0012'].every((text) => read(LONG, row(LONG, 60), row(text, 90), number).is === 'same') && read(LONG, row(LONG, 60), row('رسم', 90, { conf: 12 }), number).is === 'same',
        // «آل» كلمةٌ قائمةٌ بنفسها
        clan: say('مؤسسة السالم للتجارة', 'مؤسسة آل سالم للتجارة').is === 'near' && say('مؤسسة ال سالم للتجارة', 'مؤسسة آل سالم للتجارة').is === 'same' && person('محمد السعود', 'محمد آل سعود').is === 'near',
        // لم يُعرف موضعُ الاسم، وما كتبه مقروء: قد يكون اسمَ المالك
        loose: (() => { const page = [row('سالم أحمد الفلاني', 60)], v = c.compareName('سالم أحمد الفلاني', c.findClaim(page, 'سالم أحمد الفلاني'), null); return v.is === 'same' && v.loose === true && v.read === 'سالم أحمد الفلاني'; })(),
        script: (() => { const v = say('Alnoor Trading Est', 'مؤسسة النور للتجارة'); return v.is === 'unclear' && v.script === true && !v.look.length && !say('مؤسسة النور', 'مؤسسة النور').script; })(),
        titles: ['سالم بن أحمد الفلاني', 'د. سالم أحمد الفلاني', 'المهندس سالم أحمد الفلاني', 'الشيخ سالم بن أحمد الفلاني'].every((name) => person(name, 'سالم أحمد الفلاني').is === 'same' && person(name, 'سالم أحمد محمد الفلاني').is === 'near')
            && person('سالم أحمد الفلاني القحطاني', 'سالم أحمد محمد الفلاني').is === 'near' && person('سالم أحمد الفلاني', 'سالم خالد الفلاني').is === 'other',
        role: (() => { const ask = (owner, manager, account = 'سالم أحمد الفلاني', claim = null) => { const v = c.comparePerson(account, claim, { owner: owner && line(owner), manager: manager && line(manager) }); return `${v.role} ${v.is}`; };
            return ask('سالم أحمد الفلاني', 'هند ماجد الفرضي') === 'owner same' && ask(null, 'هند ماجد الفرضي') === 'manager other' && ask('خالد سعيد الفرضي', 'سالم أحمد الفلاني') === 'manager same' && ask('خالد سعيد الفرضي', 'هند ماجد الفرضي') === 'owner other' && ask(null, null) === 'null unclear'; })(),
        // المالكُ لم تُقرأ تسميتُه، واسمُه مقروءٌ في غير موضع المدير
        aside: (() => { const page = [row('قائمة المديرين هند ماجد الفرضي', 0), row('سالم أحمد الفلاني', 200)], v = c.comparePerson('سالم أحمد الفلاني', c.findClaim(page, 'سالم أحمد الفلاني'), { owner: null, manager: line('هند ماجد الفرضي', { box: page[0].box }) }); return v.also === 'سالم أحمد الفلاني' && v.is === 'near'; })(),
        torn: c.compareName('مؤسسة النور', null, line('مؤسسة النور', { torn: true })).torn === true && c.compareName('مؤسسة النور للتجارة', null, line('للتجارة والمقاولات', { torn: true })).is === 'unclear',
        // قراءتان للسطر نفسِه اختلفتا: «قريبٌ» ومعه الفرق، لا «دقّق في الفرق» ولا فرقَ يُذكر
        said: (() => { const v = say('مؤسسة النور للتجارة', 'مؤسسة النور للتجارة', { read: 'مؤسسة سما البدر للتجارة' }); return v.is === 'near' && v.look.length + v.more.length > 0; })(),
        // السطرُ الذي سقط من إحدى القراءتين مكتوب، وحرفٌ في الطرف زخرفة
        // ما رأته إحدى القراءتين تحت الاسم لا يُنسى إن اختيرت الأخرى، والأطولُ الذي لم يُقرأ بوضوحٍ يُقال إنه بقيّة
        tailed: (([kept, vague, noise]) => kept.value === LONG && kept.torn === true && kept.tail === 'فرع 2' && vague.value === LONG && vague.torn === true && noise.value === LONG && !noise.torn)([
            c.betterName(line(LONG, { conf: 60, torn: true, tail: 'فرع 2' }), line(LONG, { conf: 95 })), c.betterName(line(`${LONG} فرع 2`, { conf: 45 }), line(LONG, { conf: 95 })), c.betterName(line(`${LONG} فرع 2`, { conf: 30 }), line(LONG, { conf: 95 })),
        ]),
        best: c.betterName(line(LONG, { conf: 95 }), line(`${LONG} فرع 2`, { conf: 60 })).value.endsWith('فرع 2') && c.betterName(line(LONG, { conf: 80 }), line(`8 ${LONG} E`, { conf: 60 })).value === LONG && c.betterName(line(`${LONG} فرع 2`, { conf: 60 }), line(LONG, { conf: 95 })).value.endsWith('فرع 2'),
    };
};

// ─── ③ أين يقف الرقمُ والاسمُ في الورقة، وإلى أين يقود رمزُها ──────────
const pageCases = (patched) => {
    const c = makeLoader({ patched })(at('certificate'));
    const cert = c.fieldsOf(rows('شهادة السجل التجاري', 'الاسم التجاري: مؤسسة النور للتجارة', `الرقم الوطني الموحد ${U}`, 'اسم المالك: فلان بن فلان الفلاني', 'المدينة الخبر'));
    const go = (t) => { const r = c.codeTarget(t); return `${r.kind} ${r.url === null ? '' : 'يُفتح'}`.trim(); };
    return {
        fields: cert.isRegister && c.nameKey(cert.name?.value) === c.nameKey('مؤسسة النور للتجارة') && c.nameKey(cert.owner?.value) === c.nameKey('فلان بن فلان الفلاني'),
        plain: !c.fieldsOf(rows('حجوزاتي', 'جارٍ التحميل')).isRegister,
        // فاتورةٌ فيها رقمُ السجل والاسم ليست سجلاً
        paper: !c.fieldsOf(rows('فاتورة ضريبية', `رقم السجل التجاري ${CR}`, 'الاسم التجاري مؤسسة النور', 'الرقم الضريبي 310123456700003')).isRegister && !c.fieldsOf(rows('مؤسسة النور', `رقم السجل التجاري ${CR}`)).isRegister && c.fieldsOf(rows(`رقم السجل التجاري ${CR}`, 'نوع المنشأة مؤسسة')).isRegister,
        english: c.fieldsOf(rows('شهادة السجل التجاري', 'Commercial Registration Certificate', 'مؤسسة النور للتجارة', `الرقم الوطني الموحد ${U}`)).name?.value === 'مؤسسة النور للتجارة' && c.fieldsOf(rows('شهادة السجل التجاري', 'Al Noor Trading Est', 'مؤسسة النور للتجارة', `الرقم الوطني الموحد ${U}`)).name?.value === 'مؤسسة النور للتجارة',
        labels: c.numberLabel(['رقم', 'السجل', 'التجاري', CR])?.kind === 'cr' && c.numberLabel(['الرقم', 'الوطني', 'الموحد', U])?.kind === 'unified' && c.numberLabel(['هاتف', '0500000000'])?.kind === 'other' && c.numberLabel(['رقم', 'السجل', 'المدني', ID])?.kind === 'other' && c.numberLabel(['شهادة', 'السجل', 'التجاري']) === null,
        ten: eq(c.tenDigits(`الرقم ${U} هاتف 12345`), [U]) && eq(c.tenDigits('1010 000 123'), ['1010000123']) && eq(c.tenDigits('١٠١٠٠٠٠١٢٣'), ['1010000123']) && eq(c.tenDigits('12345678901'), []),
        official: go('https://qr.saudibusiness.gov.sa/viewcr?x=1') === 'official يُفتح',
        plainHttp: c.codeTarget('http://qr.saudibusiness.gov.sa/viewcr?x=1').url?.startsWith('https://') === true,
        // الورقةُ المزوّرةُ تحمل عنواناً يشبه الرسميّ
        fake: ['https://qr.saudibusiness.gov.sa.example.com/viewcr', 'https://qr-saudibusiness.gov.sa.co/', 'https://qr.saudibusiness.gov.sa@example.com/', 'https://qr.saudibusiness.gov.sa:8443/', 'https://xgov.sa/'].every((t) => go(t) === 'other'),
        script: ['javascript:alert(1)', 'data:text/html,x', 'نصٌّ لا رابط', ''].every((t) => go(t) === 'text'),
    };
};

// ─── ④ الشبكةُ التي تُشحن تقرأ رقماً مرسوماً ───────────────────────────
const drawn = JSON.parse(fs.readFileSync(path.join(__dirname, 'fixtures/register-number.json'), 'utf8'));
const netCases = async (patched, globals = {}, bytes = fs.readFileSync(path.join(OWN, 'digits.bin'))) => {
    const load = makeLoader({ patched, globals: { performance: globalThis.performance, setTimeout, ...globals } }), { parseNet } = load(at('digits')), { findNumbers, recheck } = load(at('numbers'));
    let net = null;
    try { net = parseNet(bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.length)); } catch { return { read: false, sure: false, empty: false, crowd: false, id: false, pair: false, tail: false, above: false, shut: false, brief: false }; }
    const im = { w: drawn.w, h: drawn.h, g: Uint8Array.from(require('zlib').inflateSync(Buffer.from(drawn.g, 'base64'))) };
    const found = await findNumbers(im, net), blank = await findNumbers({ ...im, g: new Uint8Array(im.g.length).fill(255) }, net);
    const white = { w: 400, h: 400, g: new Uint8Array(160000).fill(255) }, many = Array.from({ length: 7 }, (_, i) => `فاتورة ${1920110000 + i}`);
    const crowd = recheck(white, rows(...many, `رقم السجل التجاري ${CR}`), net), id = recheck(white, rows(`رقم الهوية ${ID}`, `رقم السجل التجاري ${CR}`), net);
    const cells = (...lines) => { const got = recheck(white, rows(...lines), net); return (v) => got.find((n) => n.value === v); }, pair = cells(`الرقم الموحد للمنشأة ${U} رقم الهوية: ${ID}`), phone = cells(`رقم السجل التجاري ${CR} هاتف 0500000000`), both = cells(`رقم السجل التجاري ${CR} الرقم الموحد ${U}`), before = cells(`رقم الهوية ${ID} رقم السجل التجاري ${CR}`), tail = cells(`رقم السجل التجاري ${CR} الرقم الموحد`, '0500000000'), above = cells('رقم الهوية', ID, 'رقم السجل التجاري', CR);
    const off = new AbortController(); off.abort();
    return {
        read: found[0]?.value === drawn.value, sure: found[0]?.sure === true, empty: blank.length === 0,
        crowd: crowd.length === 5 && crowd.some((n) => n.value === CR && n.candidate), id: id.find((n) => n.value === ID)?.other === true && id.find((n) => n.value === CR)?.other === false,
        // رقمان في صفٍّ واحد: لكلٍّ خانتُه
        pair: pair(U)?.candidate === true && !pair(U).other && pair(ID)?.other === true && !pair(ID).candidate && phone(CR)?.candidate === true && phone('0500000000')?.other === true && both(CR)?.candidate === true && both(U)?.candidate === true && before(ID)?.other === true && before(CR)?.candidate === true,
        tail: tail(CR)?.candidate === true && !tail('0500000000')?.candidate,
        // والتسميةُ فوق رقمها كما في صفحة الجوّال، أو قُرئت وحدها
        above: above(ID)?.other === true && !above(ID).candidate && above(CR)?.candidate === true && recheck(white, rows('رقم هوية المالك 10sesss888', `رقم السجل التجاري ${CR}`), net).some((n) => n.value === null && n.other),
        shut: (await findNumbers(im, net, off.signal)).length === 0,
        // ساعةٌ تقفز عشرين ثانيةً كلّما سُئلت: ورقةٌ مليئةٌ بالنقاط لا تحبس الشاشة
        brief: await (async () => { let now = 0; const slow = makeLoader({ patched, globals: { performance: { now: () => (now += 20000) }, setTimeout } })(at('numbers')); return (await slow.findNumbers(im, net)).length === 0; })(),
    };
};


// ─── ⑤ كتابةٌ بجوار الاسم لم يقرأها المحرّك ─────────────────────────────
/** خاناتُ الورقة بمواضعها: `line(أعلاه, [نصٌّ، حافّتُه اليمنى، وصفُه]…)` سطرٌ كما يقرؤه المحرّك، وفيه قطعٌ متباعدة. */
const cellCases = (patched) => {
    const load = makeLoader({ patched, globals: { performance: globalThis.performance, setTimeout } }), c = load(at('certificate')), { cellsOf } = load(at('cells')), { recheck } = load(at('numbers'));
    const bytes = fs.readFileSync(path.join(OWN, 'digits.bin')), net = load(at('digits')).parseNet(bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.length)), white = { w: 900, h: 400, g: new Uint8Array(360000).fill(255) };
    const line = (y, ...parts) => { const words = parts.flatMap(([text, x1, o]) => row(text, y, { x1, ...o }).words); return { text: words.map((w) => w.text).join(' '), conf: words.reduce((n, w) => n + w.conf, 0) / words.length, words, box: { x0: Math.min(...words.map((w) => w.x0)), x1: Math.max(...words.map((w) => w.x1)), y0: y, y1: Math.max(...words.map((w) => w.y1)) } }; };
    const sort = (...page) => { const got = recheck(white, cellsOf(page), net); return (v) => { const n = got.find((x) => x.value === v); return !n ? 'غائب' : n.other ? 'خانةٌ أخرى' : n.candidate ? 'السجل' : 'بلا خانة'; }; };
    const page = (...lines) => c.fieldsOf(cellsOf(lines)), says = (typed, field) => { const v = c.compareName(typed, null, field); return `${v.is}${v.torn ? '؟' : ''}`; };
    const beside = sort(line(0, ['الرقم الوطني الموحد', 800], ['رقم الهوية', 400]), line(30, [U, 780], [ID, 380])), blurred = sort(line(0, ['الرقع آلوطتي آلموحر', 800], ['رقم السجل التجاري', 400]), line(30, [ID, 780], [CR, 380]));
    const names = page(line(0, ['الاسم التجاري', 800], ['اسم المالك', 400]), line(30, ['مؤسسة النور للتجارة', 800], ['سالم أحمد الفلاني', 400]));
    const civil = sort(line(0, [`رقم السجل المدني ${ID}`, 800])), unread = sort(line(0, ['رقم السجل التجاري', 800]), line(30, [`رقم الهوية ${ID}`, 800])), far = sort(line(0, [`رقم السجل التجاري ${CR}`, 800], ['الرقم الموحد', 400]), line(30, ['0500000000', 800]));
    const glued = page(line(0, ['الاسم التجاري:مؤسسة النور للتجارة', 800])).name, glue = sort(line(0, [`رقم السجل التجاري:${CR}`, 800])), first = sort(line(0, ['1۰1EO', 400], ['رقم السجل التجاري', 800]), line(30, [ID, 800]));
    const city = page(line(0, ['الاسم التجاري: مطعم مذاق', 800]), line(30, ['المدينة المنورة', 680])).name, town = page(line(0, ['الاسم التجاري: مطعم مذاق', 800]), line(30, ['المدينة: جدة', 800])).name, small = page(line(0, ['الاسم التجاري: مؤسسة سالم', 800]), line(34, ['محمد', 680, { h: 8 }])).name;
    const holder = page(line(0, ['اسم المالك: سالم أحمد عبدالرحمن', 800]), line(30, ['الفلاني القحطاني', 680])).owner, apart = page(line(0, ['اسم المالك: سالم أحمد', 800]), line(42, ['عبدالرحمن الفلاني', 680])).owner;
    const kin = page(line(0, ['اسم المالك: سالم أحمد', 800]), line(30, ['المالك', 680])).owner, lives = page(line(0, ['اسم المالك: سالم أحمد', 800]), line(30, ['المدينة: جدة', 800])).owner;
    const word = (conf) => page(line(0, ['الاسم التجاري: شركة واحة', 800], ['اللحبر', 600, { conf }], ['الحدودة', 560, { conf }])).name, latin = page(line(0, ['الاسم التجاري: شركة 078 للتجارة', 800])).name;
    return {
        columns: beside(U) === 'السجل' && beside(ID) === 'خانةٌ أخرى' && names.name?.value === 'مؤسسة النور للتجارة' && names.owner?.value === 'سالم أحمد الفلاني',
        blurred: blurred(CR) === 'السجل' && blurred(ID) !== 'السجل',
        civil: civil(ID) === 'خانةٌ أخرى', unread: unread(ID) === 'خانةٌ أخرى', far: far(CR) === 'السجل' && far('0500000000') !== 'السجل',
        glued: glued?.value === 'مؤسسة النور للتجارة' && glue(CR) === 'السجل', first: first(ID) !== 'السجل',
        weak: city?.value === 'مطعم مذاق المدينة المنورة' && town?.value === 'مطعم مذاق' && !town.torn, low: small?.value === 'مؤسسة سالم محمد',
        holder: holder?.value === 'سالم أحمد عبدالرحمن الفلاني القحطاني',
        apart: apart?.value === 'سالم أحمد' && says('سالم أحمد', apart) === 'same؟' && says('سالم أحمد عبدالرحمن الفلاني', apart) === 'same',
        mate: (() => {
            const lines = cellsOf([line(0, ['اسم المالك', 800], ['اسم المدير', 400]), line(30, ['سالم أحمد الفلاني', 800], ['هند ماجد التجريبية', 400])]), who = c.comparePerson('هند ماجد التجريبية', c.findClaim(lines, 'هند ماجد التجريبية'), c.fieldsOf(lines));
            const shop = cellsOf([line(0, ['الاسم التجاري', 800], ['اسم المالك', 400]), line(30, ['مؤسسة النور للتجارة', 800], ['سالم أحمد الفلاني', 400])]), told = c.compareName('سالم أحمد الفلاني', c.findClaim(shop, 'سالم أحمد الفلاني'), c.fieldsOf(shop).name);
            return who.role === 'manager' && who.is === 'same' && told.is === 'near' && told.also === 'سالم أحمد الفلاني';
        })(),
        both: (() => {
            const at = (...parts) => page(line(0, ...parts)), a = at(['الاسم التجاري', 800], ['مؤسسة النور للتجارة', 500], ['Trade Name', 100]), b = at(['الاسم التجاري Trade Name: مؤسسة النور للتجارة', 800]), o = at(['اسم المالك', 800], ['سالم أحمد الفلاني', 500], ['Owner', 100]);
            return [a, b].every((f) => f.name?.value === 'مؤسسة النور للتجارة' && says('مؤسسة النور للتجارة', f.name) === 'same') && a.name.box.x0 > 200 && o.owner?.value === 'سالم أحمد الفلاني' && at(['الاسم التجاري مطعم Nova', 800]).name?.value === 'مطعم Nova';
        })(),
        event: ['Event Manager', 'Smart Owner', 'بالعربي للنشر'].every((name) => [page(line(0, ['الاسم التجاري', 800], [name, 500])), page(line(0, [`الاسم التجاري: ${name}`, 800])), page(line(0, [`الاسم التجاري ${name}`, 800])), page(line(0, ['الاسم التجاري', 800]), line(30, [name, 800]))].every((f) => f.name?.value === name)) && page(line(0, ['الاسم التجاري', 800], ['العربية', 500]), line(26, ['للسفر والسياحة', 500])).name?.value === 'العربية للسفر والسياحة',
        marked: ['الاسم التجاري (عربي)', 'الاسم التجاري بالعربي', 'اسم المنشأة التجاري', 'الاسم التجاري باللغة العربية'].every((label) => [page(line(0, [label, 800], ['مؤسسة النور للتجارة', 400])), page(line(0, [`${label}: مؤسسة النور للتجارة`, 800])), page(line(0, [label, 800]), line(30, ['مؤسسة النور للتجارة', 800]))].every((f) => f.name?.value === 'مؤسسة النور للتجارة')),
        stuck: (() => { const f = page(line(0, ['الاسم التجاري الحالي', 800]), line(40, ['متجر نوفا', 800])).name; return f?.torn === true && f.tail === 'متجر نوفا' && says('متجر نوفا', f) !== 'other' && ['الاسم التجاري الحالي', 'اسم المتجر أو الفرع'].every((label) => says('متجر نوفا', page(line(0, [label, 800])).name) === 'unclear') && says('النور للتجارة', page(line(0, ['الاسم التجاري النور للتجارة', 800])).name) === 'same' && says('متجر نوفا', page(line(0, ['الاسم التجاري', 800], ['الحالي', 500]), line(40, ['متجر نوفا', 800])).name) === 'other'; })(),
        many: (() => {
            const two = (label) => page(line(0, [label, 800], ['هند ماجد التجريبية', 500]), line(26, ['فهد خالد العينة', 500])).manager, list = two('قائمة المديرين'), one = two('اسم المدير');
            return list?.value === 'هند ماجد التجريبية' && list.torn === true && says('هند ماجد التجريبية', list) === 'same؟' && says('هند ماجد التجريبية فهد خالد العينة', list) === 'same' && one?.value === 'هند ماجد التجريبية فهد خالد العينة';
        })(),
        short: ['نوفا', 'سما', 'زاد'].every((name) => page(line(0, [`الاسم التجاري: ${name}`, 800])).name?.value === name && page(line(0, ['الاسم التجاري', 800]), line(30, [name, 800, { conf: 50 }])).name?.value === name) && page(line(0, ['الاسم التجاري', 800]), line(200, ['كا', 800])).name === null,
        strip: (() => { const label = line(100, ['الاسم التجاري', 800]), a = c.nameBand(cellsOf([line(0, ['السجل التجاري', 800]), label, line(180, ['الرقم الوطني الموحد 7001234567', 800])])), b = c.nameBand(cellsOf([label])); return a.y0 < 100 && a.y0 > 60 && a.y1 > 160 && a.y1 < 180 && b.y1 > 180 && b.y1 < 260 && c.nameBand(cellsOf([line(0, ['السجل التجاري', 800])])) === null; })(),
        section: (() => { const top = [line(0, ['السجل التجاري', 800]), line(60, ['بيانات المنشأة', 800])], end = line(160, ['الرقم الوطني الموحد 7001234567', 800]); return page(...top, line(100, ['الاسم التجاري نوفا', 800]), end).name?.value === 'نوفا' && page(...top, line(100, ['مؤسسة النور للتجارة', 800]), end).name?.value === 'مؤسسة النور للتجارة'; })(),
        lost: (() => { const r = page(line(0, ['السجل التجاري', 800]), line(60, ['لوحة المنشآت العامة', 800]), line(100, ['الاسم التجاري', 800]), line(160, ['الرقم الوطني الموحد 7001234567', 800])); return r.name === null && r.named === true && page(line(0, ['السجل التجاري', 800])).named === false; })(),
        brief: (() => { const at = (...mid) => page(line(0, ['شهادة السجل التجاري', 800]), ...mid, line(160, ['الرقم الوطني الموحد 7001234567', 800])).name?.value; return at(line(60, ['نوفا', 800]), line(100, ['مشطوب', 800])) === 'نوفا' && at(line(60, ['كا', 800, { conf: 40 }])) === undefined && at(line(30, ['زاد', 800]), line(60, ['مؤسسة النور للتجارة', 800])) === 'مؤسسة النور للتجارة'; })(),
        noise: (() => { const f = page(line(0, ['_ الاسم التجاري مؤسسة النور للتجارة', 800])).name; return f?.value === 'مؤسسة النور للتجارة' && f.box.x1 === 680; })(),
        grid: (() => { const f = page(line(0, ['الاسم التجاري: مؤسسة النور', 800]), line(40, ['كلامٌ غيرُ مفهوم', 800])).name; return f?.value === 'مؤسسة النور' && !f.torn; })(),
        kin: kin?.value === 'سالم أحمد' && kin.torn === true && lives?.value === 'سالم أحمد' && !lives.torn, capital: page(line(0, ['الاسم التجاري: شركة رأس المال للاستثمار', 800])).name?.value === 'شركة رأس المال للاستثمار',
        clear: says('شركة واحة الخبر المحدودة', word(62)) === 'unclear' && says('شركة NOVA للتجارة', latin) !== 'other', real: says('شركة واحة الخبر المحدودة', word(95)) === 'other',
    };
};
const inkCases = (patched) => {
    const { unreadBeside, roundName } = makeLoader({ patched })(at('ink')), W = 600, H = 400;
    // ورقةٌ وفيها مستطيلات: `hollow` كلمةٌ من خطوط، وغيرُه شارةٌ ممتلئة
    const paper = (marks, base = 250) => { const g = new Uint8Array(W * H).fill(base); for (const { x, y, w, h, hollow, v } of marks) for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) if (!hollow || j < 3 || i < 3) g[(y + j) * W + x + i] = v ?? base * 0.15; return { g, w: W, h: H }; };
    const name = { value: 'مؤسسة النور', conf: 90, high: 20, box: { x0: 200, x1: 400, y0: 100, y1: 120 } }, own = row('مؤسسة النور', 100), WORD = { x: 300, w: 50, h: 16, hollow: true }, see = (marks, more = [], base) => unreadBeside(paper(marks, base), [own, ...more], name);
    return {
        under: see([{ ...WORD, y: 130 }]), over: see([{ ...WORD, y: 76 }]),
        read: !see([{ ...WORD, y: 130 }], [row('فرع 2', 128)]), blank: !see([]), chip: !see([{ x: 300, y: 128, w: 46, h: 24 }]), dust: !see([{ x: 300, y: 130, w: 4, h: 4 }, { x: 320, y: 130, w: 60, h: 3 }]), far: !see([{ ...WORD, y: 155 }]) && !see([{ ...WORD, y: 170 }]) && !see([{ ...WORD, y: 54, h: 12 }]), deep: see([{ ...WORD, y: 136, h: 24 }]) && see([{ ...WORD, y: 60, h: 24 }]),
        dim: see([{ ...WORD, y: 130 }], [], 110), bar: [126, 142].every((y) => !see([{ x: 0, y, w: W, h: 60 }, { ...WORD, y: y + 4, v: 250 }])), round: (() => { const b = roundName(name, W, 130); return b.y0 === 52 && b.y1 === 130 && b.x0 === 160 && b.x1 === 420; })(),
    };
};

(async () => {
    console.log('\n🔎 قراءةُ صورة السجل\n');
    const SAYS = {
        same: 'الرقمُ نفسه مؤكّداً ⇒ «الرقم نفسه»', typed: 'وكتابتُه بأرقامٍ عربيّةٍ أو بفراغٍ لا تغيّره', likely: 'وقراءةٌ بلا تأكيدٍ ⇒ «يبدو الرقم نفسه»', different: 'ورقمٌ آخرُ من نوعه قُرئ مؤكّداً ⇒ «رقمٌ آخر»',
        doubt: 'وقراءةٌ مشكوكٌ فيها لا يُقال معها «رقمٌ آخر»', sort: 'ونوعان مختلفان (سجلٌّ قديمٌ ورقمٌ موحّد) يُقالان كما هما', phone: 'والهاتفُ ليس رقمَ سجل', none: 'وما لم يُقرأ لا يُحكم به',
        join: 'والقراءتان للموضع نفسِه تصيران واحدة', near: 'والأقربُ إلى المكتوب يُعرض أوّلاً', cell: 'وهويّةُ التاجر في خانتها ليست رقمَ سجلّه ولو كتبها', bare: 'ورقمٌ لم يُقرأ عنوانُه يُعرض وتحكم العين', noise: 'وتاريخٌ قُرئ رقماً لا يُعرض بجانب المؤكَّد', faint: 'وخانةٌ قُرئت تسميتُها دون أرقامها تبقى معروفة',
    };
    const NAMES = {
        same: 'الاسمُ نفسه', letters: 'والهمزةُ والتاءُ المربوطة لا تغيّرانه', glued: 'وكلمتان التصقتا في القراءة', split: 'وكلمةٌ شقّتها القراءةُ ليست زائدة', near: 'وحرفٌ واحدٌ مختلفٌ يُسمّى', swapped: 'وكلمةٌ أخرى في اسمٍ متشابهٍ ليست «نفسه» ولا «قريباً»', other: 'واسمٌ آخرُ قُرئ بوضوح',
        blurred: 'وما لم يُقرأ بوضوحٍ لا يُقال إنه مختلف', half: 'ونصفُ الاسم تُذكر بقيّتُه', lost: 'وكلمةٌ لم تُقرأ من اسمٍ طويلٍ تُسمّى', middle: 'وكلمةٌ زائدةٌ في وسطه (ولو حرفين أو رقماً) تُسمّى', order: 'وكلماتُه نفسُها بترتيبٍ آخر ليست هو', family: 'واسمُ الحساب المختصر لا يُقال إنه غيرُ صاحب السجل', stranger: 'والغريبُ غريب', place: 'وما كتبه في غير موضع الاسم يُقال أين هو', silent: 'وبلا قراءةٍ لا حكم',
    };
    Object.assign(NAMES, {
        wrap: 'والاسمُ على سطرين، وآخرُه كلمةٌ قصيرة: من كتب أوّلَه لم يكتبه', lines: 'وثلاثةُ أسطر', table: 'وفي الجدول تتمّتُه تحته لا تحت التسمية', spot: 'وقصاصتُه تبدأ عنده لا عند تسميته', below: 'وشارةُ الحالة وسطرٌ بلغةٍ أخرى ليسا منه', clan: '«آل سالم» غيرُ «السالم»',
        loose: 'وما لم يُعرف موضعُه يُقال: قد يكون اسمَ المالك', script: 'واسمٌ لاتينيٌّ لا يُقال عنه «غير الاسم»', titles: 'ووصلةُ النسب واللقبُ لا يجعلانه غيرَ صاحب السجل', role: 'والمديرُ لا يُسمَّى مالكاً', aside: 'ومالكٌ لم تُقرأ تسميتُه يُقال أين اسمُه',
        torn: 'واسمٌ لم يُقرأ كلُّه لا «نفسه» ولا «غيره»', tailed: 'وما رأته إحدى القراءتين تحته لا يُنسى', said: 'ولا «قريبٌ» بلا فرقٍ يُسمّى', best: 'والسطرُ الساقطُ من إحدى القراءتين لا يضيع',
    });
    const INK = { under: 'وكتابةٌ تحت الاسم لم تُقرأ تُكشف', over: 'وفوقه', read: 'وما قُرئ لا يُنذر به', blank: 'ولا الفراغ', chip: 'ولا شارةٌ ملوّنة', dust: 'ولا نقاطٌ وخطوطُ جدول', far: 'ولا البعيد', deep: 'وسطرٌ يبعد عنه قليلاً يُكشف كلُّه', dim: 'وفي صورةٍ معتمةٍ تُكشف كذلك', bar: 'ولا عنوانٌ أبيضُ على شريطٍ داكن', round: 'وقصاصتُه تحيط به ولا تخرج من الصورة' };
    const PAGE = {
        fields: 'اسمُ المنشأة وصاحبُها من صفّيهما', plain: 'وصورةٌ لا عباراتِ سجلٍّ فيها تُعرف', labels: 'وعنوانُ الرقم يُعرف بنوعيه', ten: 'وعشرُ خاناتٍ لا أكثرَ ولا أقلّ', official: 'ورمزُ الموقع الرسميّ يُفتح',
        plainHttp: 'وبـhttps دائماً', fake: 'وما يشبه الرسميَّ لا يُفتح', script: 'وما ليس رابطاً لا يُفتح',
    };
    Object.assign(PAGE, { paper: 'وفاتورةٌ فيها رقمُ السجل ليست سجلاً', english: 'وسطرٌ بالإنجليزيّة لا يسبق الاسمَ العربيّ' });
    const NET = { pair: 'ورقمان في صفٍّ واحد: لكلٍّ خانتُه', above: 'وتسميةٌ فوق رقمها، أو قُرئت وحدها', tail: 'وتسميةٌ في آخر صفٍّ لا تأخذ رقماً تحته', read: 'الشبكةُ المشحونةُ تقرأ رقماً مرسوماً', sure: 'وتؤكّده', empty: 'ولا ترى رقماً في ورقةٍ بيضاء', crowd: 'وورقةٌ كثيرةُ الأرقام لا تُسقط ما له عنوانُ السجل', id: 'وخانةُ الهويّة تُعرف', shut: 'وإغلاقُ البطاقة يوقفها', brief: 'ولها سقفُ وقت' };
    const CELLS = {
        columns: 'وتسميتان في سطرٍ وقيمتاهما تحتهما: لكلٍّ ما تحته', blurred: 'ولو لم تُقرأ إحداهما: رقمُ الهويّة لا يصير رقمَ السجل', civil: '«رقم السجل المدني» رقمُ هويّة', unread: 'ورقمُ الهويّة ليس قيمةَ سجلٍّ لم تُقرأ أرقامُه',
        far: 'ولا رقمٌ في الطرف الآخر من السطر التالي', glued: 'وقيمةٌ التصقت بتسميتها', first: 'وأرقامٌ قدّمها المحرّكُ على تسميتها قيمتُها', weak: '«المدينة المنوّرة» في أوّل السطر الثاني من الاسم، و«المدينة: جدة» خانة', low: 'وسطرٌ ثانٍ من حروفٍ قصيرة',
        holder: 'واسمُ المالك على سطرين', apart: 'وسطرٌ أبعدُ لا يُجمع إليه ولا يُسكت عنه', mate: 'واسمُ المدير بجوار اسم المالك ليس المالك، واسمُ المالك ليس اسمَ المنشأة', kin: 'و«المالك» اسمُ عائلةٍ أيضا: لا يُسكت عنها', capital: 'و«رأس المال» في اسم شركةٍ منه', both: 'وورقةٌ بلغتين: تسميتُها الإنجليزيّة ليست من الاسم', stuck: 'وكلمةٌ لاصقت التسميةَ وتحتها كلامٌ آخر: قد تكون منها، فلا يُتّهم بها تاجر', event: 'و«Event Manager» و«بالعربي للنشر» اسمان لا يُقصّان', marked: 'و«الاسم التجاري (عربي)» تسميةٌ كلُّها', many: 'وقائمةُ المديرين: ما تحت الأوّل قد يكون غيرَه، فلا يُضمّ إليه ولا يُسكت عنه', short: 'و«نوفا» و«سما» في خانة الاسم اسمان، لا حرفان بعيدان عنها', strip: 'وخانةٌ سقطت قيمتُها تُعاد وحدها: من تسميتها إلى الحقل التالي', section: 'وعنوانُ القسم في صفحة الجوّال ليس اسماً', lost: 'وخانةٌ لم تُقرأ قيمتُها لا يُؤخذ عنوانٌ مكانَها', brief: 'واسمٌ قصيرٌ بلا تسميةٍ يُعرف، ولا يُؤخذ مكانَه «مشطوب» ولا حرفان من شعار', noise: 'وشائبةٌ قبل التسمية لا تُبقي منها كلمةً في الاسم', grid: 'وحقلٌ بعيدٌ تحت التسمية لا يُقال إنه بقيّةُ الاسم', clear: '«غيره» لكلمةٍ قُرئت بوضوح وحدها', real: 'واسمٌ آخرُ واضحٌ «غيره»',
    };
    for (const [got, says] of [[numberCases(), SAYS], [cellCases(), CELLS], [nameCases(), NAMES], [pageCases(), PAGE], [inkCases(), INK], [await netCases(), NET]]) for (const [k, name] of Object.entries(says)) check(name, got[k] === true);

    console.log('\n🔨 كسراتٌ متعمَّدة');
    const brk = makeBreakOf(check), N = read(at('numbers')), C = read(at('certificate')), L = read(at('cells')), cell = (file) => (b) => cellCases({ [at(file)]: b });
    const num = (b) => numberCases({ [at('numbers')]: b }), name = (b) => nameCases({ [at('certificate')]: b }), page = (b) => pageCases({ [at('certificate')]: b }), ink = (b) => inkCases({ [at('ink')]: b });
    for (const run of [
        brk('قراءةٌ بلا تأكيدٍ تُقال مؤكّدة', N, "return !hit.candidate ? 'loose' : hit.sure ? 'same' : 'likely';", "return 'same';", num, ['likely', 'bare'], ['same', 'different']),
        brk('وما لم يُقرأ عنوانُه يُقال إنه رقمُ السجل', N, "!hit.candidate ? 'loose' : ", '', num, ['bare'], ['same', 'likely']),
        brk('ورقمُ الهويّة يُقال إنه رقمُ السجل (كما كان)', N, 'read.find((x) => x.value === t && !x.other)', 'read.find((x) => x.value === t)', num, ['cell'], ['same', 'different']),
        brk('وكلُّ ما شابه رقماً يُعرض', N, 'x.sure || !sure || near(x) > 7', 'true', num, ['noise'], ['near', 'same']),
        brk('الشكُّ يُقال «رقمٌ آخر»', N, "return sort.every((x) => x.sure) ? 'different' : 'unclear';", "return 'different';", num, ['doubt'], ['same', 'different']),
        brk('ما قُرئ في موضعه كما كُتب يُهمَل', N, "if (read.some((x) => !x.other && x.reads.includes(t))) return 'unclear';", '', num, ['doubt'], ['same', 'different']),
        brk('رقمُ السجل القديم يُقال إنه خطأ', N, 'sort = real.filter((x) => isUnified(x.value!) === isUnified(t));', 'sort = real;', num, ['sort'], ['same', 'different']),
        brk('الهاتفُ يُعدّ رقمَ سجل', N, 'read.filter((x) => x.value && x.candidate), sort', 'read.filter((x) => x.value), sort', num, ['phone'], ['same', 'different']),
        brk('كلمةٌ أخرى تماماً تمرّ «قريباً»', C, 'lost.every((p) => !p.read.length) && ', '', name, ['swapped'], ['same', 'near', 'other']),
        brk('ما لم يُقرأ بوضوحٍ يُقال «غيره»', C, 'field.conf >= CLEAR && !field.glued, person)', 'true, person)', name, ['blurred'], ['same', 'other']),
        brk('والزائدُ في الصورة لا يُذكر (كما كان)', C, 'more: more.map((p) => spelt(p.read))', 'more: []', name, ['middle', 'half', 'family'], ['same', 'near']),
        brk('والزائدُ يجعله اسماً آخر', C, '(!lost.length || (lost.every', '((person || !more.length) && (lost.every', name, ['middle', 'half'], ['same', 'near', 'lost']),
        brk('والترتيبُ لا يُنظر إليه', C, 'if (solid(mine) === solid(read)) return', "if (mine.map((w) => w.key).sort().join() === read.map((w) => w.key).sort().join()) return", name, ['order'], ['same', 'near', 'middle']),
        brk('وما وُجد في موضعٍ آخر لا يُقال', C, "if (!twice) return whole(own.is === 'near' ? own : {", 'if (!twice) return whole(own); if (false) return whole({', name, ['place', 'aside'], ['same', 'other']),
        brk('والكلمةُ المشقوقةُ تُعدّ زائدة', C, '[[1, 1], [1, 2], [2, 1], [1, 3], [3, 1]]', '[[1, 1]]', name, ['split'], ['same', 'half']),
        brk('الكلمةُ التي لم تُقرأ لا تُسمّى', C, 'look: look.map((p) =>', 'look: look.filter((p) => p.read.length).map((p) =>', name, ['lost'], ['same', 'near', 'other']),
        brk('عنوانٌ يبدأ بالرسميّ يُفتح', C, "host === 'qr.saudibusiness.gov.sa'", "host.startsWith('qr.saudibusiness.gov.sa')", page, ['fake'], ['official', 'script']),
        brk('واسمُ مستخدمٍ في الرابط لا يُنتبه له', C, 'const kind = !clean ? \'other\' : ', 'const kind = ', page, ['fake'], ['official', 'script']),
        brk('ورابطٌ غيرُ آمنٍ يُفتح كما هو', C, "u.protocol = 'https:';", '', page, ['plainHttp'], ['official', 'fake']),
        brk('ورقمُ السجل يسقط من ورقةٍ كثيرةِ الأرقام', N, 'cells.sort((a, b) => rank(b) - rank(a)).slice(0, 5)', 'cells.slice(0, 5)', (b) => netCases({ [at('numbers')]: b }), ['crowd'], ['read', 'id']),
        brk('وخانةُ الهويّة لا تُعرف', N, "other = label?.kind === 'other', own", 'other = false, own', (b) => netCases({ [at('numbers')]: b }), ['id', 'above'], ['read', 'crowd']),
        brk('والتسميةُ فوق الرقم لا تُنسب إليه', N, ') ? nearest : null;', ') && null;', (b) => netCases({ [at('numbers')]: b }), ['above'], ['read', 'id', 'pair']),
        brk('ورقمٌ بجوار رقم السجل يحلّ محلَّه (كما كان)', N, 'if ((read && spoken(w.text)) || (count >= 10 && own)) {', 'if (false) {', (b) => netCases({ [at('numbers')]: b }), ['pair'], ['read', 'id']),
        brk('وتسميةٌ بلا رقمٍ في آخر صفّها تأخذ ما تحته', N, '(away(nearest) < 0 && y < at.y1 + high * 2)', 'true', (b) => netCases({ [at('numbers')]: b }), ['tail'], ['read', 'above', 'pair']),
        brk('والسطرُ خانةٌ واحدة (كما كان)', L, 'const lines = page.map(partsOf), out', 'const lines = page.map((r) => [{ words: r.words, label: 0, named: false }]), out', cell('cells'), ['columns', 'glued'], ['holder', 'real', 'civil']),
        brk('وتسميتان في سطرٍ لا يُنظر تحتهما', L, 'heads.length > 1 && heads.every(bare)', 'false', cell('cells'), ['columns'], ['blurred', 'civil', 'glued']),
        brk('وأوّلُ رقمٍ في السطر التالي قيمةُ التسمية (كما كان)', N, '(a && away(a) <= away(b) ? a : b)', '(a ?? b)', cell('numbers'), ['blurred'], ['columns', 'civil', 'unread']),
        brk('ورقمٌ في طرف السطر الآخر كذلك', N, '(away(nearest) < 0 && y < at.y1 + high * 2)', 'true', cell('numbers'), ['far'], ['columns', 'civil', 'unread']),
        brk('ورقمُ الهويّة قيمةُ ما فوقه (كما كان)', N, '|| labelOf(next) ?', '?', cell('numbers'), ['unread'], ['columns', 'civil', 'far']),
        brk('و«السجل المدني» سجلٌّ تجاريّ (كما كان)', C, "'رقم الإقامة', 'السجل المدني', 'رقم السجل المدني',", "'رقم الإقامة',", cell('certificate'), ['civil'], ['columns', 'unread']),
        brk('وما التصق بتسميته لا يُفصل (كما كان)', L, 'const words = row.words.flatMap(unglue)', 'const words = row.words', cell('cells'), ['glued'], ['columns', 'civil']),
        brk('وما قدّمه المحرّكُ على تسميته لا يُردّ إليها', L, 'if (title && !value.label', 'if (false && !value.label', cell('cells'), ['first'], ['columns', 'civil', 'glued']),
        brk('و«المدينة المنوّرة» خانةٌ أينما كُتبت (كما كانت)', C, 'if (isField(r) || STATUS', 'if (isLabel(r.keys) || STATUS', cell('certificate'), ['weak', 'kin'], ['low', 'holder', 'columns']),
        brk('والسطرُ القصيرُ الحروف شائبة (كما كان)', C, '(low ? 0.3 : 0.55)', '0.55', cell('certificate'), ['low'], ['weak', 'holder', 'columns']),
        brk('واسمُ المالك سطرٌ واحد (كما كان)', C, '= under(rows, n, cell ? side : 0, person, many), all', '= person ? { own: [], tail: null } : under(rows, n, cell ? side : 0, person, many), all', cell('certificate'), ['holder', 'apart'], ['weak', 'low', 'columns']),
        brk('وما بَعُد عنه يُسكت عنه (كما كان)', C, 'return { own, tail: r };', 'break;', cell('certificate'), ['apart'], ['weak', 'low', 'holder']),
        brk('و«غيره» بثقة السطر كلِّه (كما كان)', C, 'clear = sure && (', 'clear = sure || (', cell('certificate'), ['clear'], ['real', 'apart', 'columns']),
        brk('وخانةٌ لم تُقرأ أرقامُها تصير رقمَ سجل', N, '(q.candidate && !place.other)', 'true', num, ['faint'], ['same', 'join']),
        brk('الاسمُ الملتفُّ يُقطع عند سطره الأوّل (كما كان)', C, 'all = [rows[n], ...more], own', 'all = [rows[n]], own', name, ['wrap', 'lines', 'table'], ['same', 'half', 'below']),
        brk('ويُجمع إليه ما ليس منه', C, "if (isField(r) || STATUS.includes(r.keys.join(' '))) break;", '', name, ['below'], ['wrap', 'same']),
        brk('ولو كان بلغةٍ أخرى أو رقماً', C, 'if ((digitsOf(r.text).match', 'if (false && (digitsOf(r.text).match', name, ['below'], ['wrap', 'same']),
        brk('ولو لم يُقرأ', C, ' || r.conf < 35) break;', ') break;', name, ['below'], ['wrap', 'same']),
        brk('وتتمّةُ الجدول البعيدةُ تضيع', C, 'near = inside && !person ? 1.5 : 0.75', 'near = 0.75', name, ['table'], ['wrap', 'same']),
        brk('وقصاصتُه تبدأ بالتسمية (كما كانت)', C, 'own.length && !i ? { ...r.box, x0: Math.min(...own.map((w) => w.x0)), x1: Math.max(...own.map((w) => w.x1)) } : r.box', 'r.box', name, ['spot'], ['same', 'table', 'wrap']),
        brk('أو يدخل الاسمَ حقلٌ تحت التسمية', C, 'near = inside && !person ? 1.5 : 0.75;\n        // وفي الجدول: ما امتدّ إلى تحت التسمية وبَعُد حقلٌ آخر لم تُقرأ تسميتُه\n        if (gap > high * (side && !inside ? 0.75 : 1.5)', 'near = 1.5;\n        if (gap > high * 1.5', name, ['table'], ['wrap', 'same']),
        brk('«آل سالم» هي «السالم» (كما كان)', C, "(w.key === 'ال' ? 'ال·' : w.key)", 'w.key', name, ['clan'], ['same', 'split']),
        brk('واسمُ المالك يُقال إنه اسمُ المنشأة (كما كان)', C, '{ ...seen, loose: true }', 'seen', name, ['loose'], ['same', 'place']),
        brk('واللاتينيُّ يُقال إنه اسمٌ آخر (كما كان)', C, 'const apart = !!scripts[0]', 'const apart = false && !!scripts[0]', name, ['script'], ['same', 'other']),
        brk('و«بن» تجعله غيرَ صاحب السجل (كما كان)', C, '.filter((w) => !LINKS.includes(w.key))', '', name, ['titles'], ['same', 'family']),
        brk('واللقبُ كذلك', C, 'words.findIndex((w) => !TITLES.includes(w.key))', '0', name, ['titles'], ['same', 'family']),
        brk('واسمُ قبيلةٍ في الحساب وحده', C, '(person || !more.length)', '!more.length', name, ['titles'], ['same', 'swapped']),
        brk('والمديرُ يُسمّى مالكاً (كما كان)', C, "{ ...manager, role: 'manager' }", "{ ...manager, role: 'owner' }", name, ['role'], ['same', 'stranger']),
        brk('ومن كان هو المديرَ يُقال إنه غيرُ صاحب السجل', C, '!(manager && known(manager) && !known(owner))', 'true', name, ['role'], ['same', 'stranger']),
        brk('ونصفُ اسمٍ مقروءٌ يُقال «نفسه»', C, 'const whole = (v: NameVerdict): NameVerdict => (!field.torn ? v', 'const whole = (v: NameVerdict): NameVerdict => (v ? v', name, ['torn'], ['same', 'other']),
        brk('و«قريبٌ» بلا فرق (كما كان)', C, "seen.is === 'same' ? { ...own, is: 'near' } : seen);", "{ ...seen, is: 'near' });", name, ['said'], ['same', 'split']),
        brk('وأقصرُ القراءتين تغلب', C, 'holdsMore(page, again) ? page : holdsMore(again, page) || worth', 'worth', name, ['best'], ['same', 'wrap']),
        brk('وما رأته الأخرى تحت الاسم يُنسى (كما كان)', C, 'return best.torn || !other.tail || ', 'return best || ', name, ['tailed'], ['best', 'same']),
        brk('والأطولُ غيرُ الواضح يسقط بلا كلمة (كما كان)', C, '{ ...other, torn: true }', 'other', name, ['tailed'], ['best', 'same']),
        brk('والتسميةُ الإنجليزيّةُ من الاسم (كما كان)', C, 'bare = valueOf(r.words, title.length, tall(r))', 'bare = r.words.slice(title.length)', cell('certificate'), ['both', 'marked'], ['many', 'short', 'noise', 'event']),
        brk('أو في آخر الصفّ وحده', C, 'return last ? own.slice(0, -last) : own;', 'return own;', cell('certificate'), ['both'], ['many', 'short', 'event', 'marked']),
        brk('ومتجرُ «Event Manager» يُقصّ اسمُه', C, 'translated(own.slice(-n)) && apart(own.slice(0, -n), own.slice(-n), high)', 'translated(own.slice(-n))', cell('certificate'), ['event'], ['both', 'marked', 'short']),
        brk('وأوّلُ سطرٍ من الاسم وصفٌ للتسمية', C, '!apart(words.slice(0, from), mark, high) && ', '', cell('certificate'), ['event'], ['both', 'marked', 'short']),
        brk('و«الحالي» اسمُ المتجر (كما كان)', C, 'under(rows, n, cell ? side : 0, person, many)', 'under(rows, n, side, person, many)', cell('certificate'), ['stuck'], ['both', 'marked', 'grid']),
        brk('أو سقط ما تحتها فقيل «غيره»', C, 'field.conf >= CLEAR && !field.glued', 'field.conf >= CLEAR', cell('certificate'), ['stuck'], ['both', 'marked', 'grid']),
        brk('ووصفُ التسمية من الاسم (كما كان)', C, 'if (mark.length && !apart(', 'if (false && !apart(', cell('certificate'), ['marked'], ['both', 'event', 'short']),
        brk('أو يُقصّ «بالعربي للنشر»', C, "!rest.length || apart(mark, rest, high))) start = to;", 'true)) start = to;', cell('certificate'), ['event'], ['both', 'marked', 'short']),
        brk('ومديران اسمٌ واحد (كما كان)', C, 'if (many || gap > high * near)', 'if (gap > high * near)', cell('certificate'), ['many'], ['both', 'holder', 'apart']),
        brk('و«نوفا» في خانة الاسم تُتخطّى (كما كان)', C, 'looksName(rest, 2)', 'looksName(rest)', cell('certificate'), ['short', 'section'], ['noise', 'lost', 'brief']),
        brk('وتحت تسميتها كذلك', C, 'close ? 2 : 5', '5', cell('certificate'), ['short'], ['section', 'lost', 'brief']),
        brk('أو يُؤخذ حرفان بعيدان عنها', C, 'close ? 2 : 5', '2', cell('certificate'), ['short'], ['section', 'lost', 'brief']),
        brk('والخانةُ تُعاد بلا تسميتها', C, 'y0: Math.max(0, r.box.y0 - high * 0.4)', 'y0: r.box.y1', cell('certificate'), ['strip'], ['short', 'lost']),
        brk('أو تُعاد ومعها ما بعدها', C, 'Math.min(next ? next.box.y0 - high * 0.1 : Infinity, r.box.y1 + high * 4)', 'r.box.y1 + high * 40', cell('certificate'), ['strip'], ['short', 'lost']),
        brk('وعنوانُ القسم اسمُ المنشأة (كما كان)', C, "'بيانات المنشأة', 'معلومات المنشأة',", "'معلومات المنشأة',", cell('certificate'), ['section'], ['short', 'brief']),
        brk('وعنوانٌ فوق الخانة يحلّ محلَّ قيمتها (كما كان)', C, 'if (!named) {', 'if (!name) {', cell('certificate'), ['lost'], ['short', 'section', 'brief']),
        brk('و«مشطوب» اسمُ المنشأة', C, "!STATUS.includes(r.keys.join(' ')) && r.conf >= sure", 'r.conf >= sure', cell('certificate'), ['brief'], ['short', 'section']),
        brk('أو حرفان من شعار', C, 'able(2, CLEAR)', 'able(2, 0)', cell('certificate'), ['brief'], ['short', 'section']),
        brk('وآخرُ كلمةٍ من التسمية تبقى في الاسم (كما كان)', C, 'const title = r.words.slice(0, r.words.findIndex((_, i) => tokensOf(r.words.slice(0, i + 1).map((w) => w.text).join(\' \')).length >= taken) + 1)', 'const title = r.words.slice(0, taken)', cell('certificate'), ['noise'], ['columns', 'glued', 'holder']),
        brk('وحقلٌ لم تُقرأ تسميتُه يُقال إنه بقيّتُه', C, 'high * (side && !inside ? 0.75 : 1.5)', 'high * 1.5', cell('certificate'), ['grid'], ['apart', 'holder', 'weak']),
        brk('ومن كتب اسمَ المدير يُقال إنه المالك (كما كان)', C, ' && Math.min(a.x1, b.x1) - Math.max(a.x0, b.x0) > Math.min(a.x1 - a.x0, b.x1 - b.x0) / 2', '', cell('certificate'), ['mate'], ['columns', 'holder', 'clear']),
        brk('و«المالك» في آخر اسمه يسقط بلا كلمة (كما كان)', C, 'return { own, tail: side || gap <= high * near ? r : null };', 'break;', cell('certificate'), ['kin'], ['holder', 'apart', 'weak']),
        brk('واسمُ الشركة يُقصّ عند «رأس المال»', L, " && (count < 2 || !words.slice(from + label, first).some((w) => /\\d/.test(digitsOf(w.text))))", ' && count < 2', cell('cells'), ['capital'], ['columns', 'glued', 'weak']),
        brk('وسطرٌ يبعد عنه قليلاً لا يُكشف (كما كان)', read(at('ink')), 'box.y1 + 2.4 * high', 'box.y1 + 1.8 * high', ink, ['deep'], ['under', 'over', 'far']),
        brk('ويُنذر بالبعيد', read(at('ink')), '> high * 1.5) return false;', '> high * 9) return false;', ink, ['far'], ['under', 'deep', 'read']),
        brk('وزخرفةٌ في الطرف تصير من الاسم', C, '/\\p{L}{3,}/u.test(part)', 'part.length > 0', name, ['best'], ['same', 'wrap']),
        brk('والفاتورةُ تمرّ سجلاً (كما كان)', C, ' && !rows.some((r) => holds(r.keys, NOT_CERTIFICATE))', '', page, ['paper'], ['fields', 'plain']),
        brk('وسطرٌ بالإنجليزيّة يصير الاسم', C, 'fit.find(arabic) ?? fit[0]', 'fit[0]', page, ['english'], ['fields', 'plain']),
        brk('وكتابةٌ لم تُقرأ لا يُنتبه لها', read(at('ink')), '>= high * 1.1', '>= high * 99', ink, ['under', 'over'], ['read', 'blank', 'chip']),
        brk('وشارةُ «نشط» يُنذر بها', read(at('ink')), 'w < high * 1.2 || s.n < w * h * 0.7', 'true', ink, ['chip'], ['under', 'over', 'read']),
        brk('وما قُرئ يُنذر به', read(at('ink')), 'const below = Math.min(area.y1, ', 'const below = Math.min(area.y1, ...[] as number[]); void Math.min(area.y1, ', ink, ['read'], ['under', 'blank']),
        brk('والصورةُ المعتمةُ لا يُنظر فيها', read(at('ink')), 'const letters = shapesOf', 'if (paper < 150) return false; const letters = shapesOf', ink, ['dim'], ['under', 'over']),
        brk('وكلُّ شكلٍ يُعدّ حرفاً', read(at('ink')), 'const w = s.x1 - s.x0, h = s.y1 - s.y0;', 'if (s) return true; const w = s.x1 - s.x0, h = s.y1 - s.y0;', ink, ['bar', 'chip', 'dust'], ['under', 'over', 'read']),
        brk('وبلا سقفٍ ولا إيقاف', N, 'signal?.aborted || performance.now() - began > ENOUGH', 'false', (b) => netCases({ [at('numbers')]: b }), ['shut', 'brief'], ['read', 'empty']),
    ]) await run();
    // الملفُّ نفسُه: قُطع آخرُه، أو أُزيحت أوزانُه خطوةً ⇒ لا تُقرأ
    const file = fs.readFileSync(path.join(OWN, 'digits.bin')), cut = await netCases({}, {}, file.subarray(0, file.length - 8));
    check('كسرة: ملفُّ الشبكة مقطوعٌ ⇒ يُعرف', cut.read === false);
    const slid = Buffer.concat([file.subarray(0, 12), file.subarray(13), file.subarray(12, 13)]), off = await netCases({}, {}, slid);
    check('كسرة: أوزانٌ أُزيحت خطوةً ⇒ لا يُقرأ الرقم', off.read === false);
    console.log(`\n${fail ? '❌' : '✅'} قراءةُ صورة السجل: ${pass} نجح · ${fail} فشل\n`);
    process.exitCode = fail ? 1 : 0;
})().catch((e) => { console.error('❌ ' + (e.stack || e)); process.exitCode = 1; });
