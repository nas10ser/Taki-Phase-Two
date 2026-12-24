#!/usr/bin/env node
/**
 * check-promo-push-consent.js — بندُ أبل ٤.٥.٤ (v16.65)
 *
 * المعيار: لا يُدفع ترويجٌ إلى الجوّال بلا موافقةٍ مستقلّة، **والنصُّ الظاهر
 * يقول ذلك باللغتين**. وهذا فحصٌ بنيويّ: الأثرُ السلوكيّ يُقاس على القاعدة
 * (انظر خطّةَ الاختبار)، وما يُقاس هنا أن الحارسَ والنصّ لم يسقطا.
 *
 * 🪤 ولا git: بناءُ Vercel أرشيفٌ بلا مستودع (درس v14.80b).
 *
 * 🔴 **وأوّلُ صياغةٍ لهذا الفحص مرّت على الكسرة التي كُتبت لإثباته.** كان
 *    `strip()` يُجرّد تعليقَ **جافاسكربت** وحده والملفُّ SQL بتعليقِ `--`،
 *    فبقيت الترويسةُ تحمل الكلماتِ الثلاث: `handle_notification_push` و
 *    `device_push_tokens` — فرست المؤشّراتُ في التعليق ولم تتحرّك حين
 *    تحرّك الكودُ نفسُه (قِيس: نُقل الحارسُ فوق فحصِ الجهاز فبقي الفحصُ
 *    أخضرَ، `dev=525` ثابتةً). وهو فخُّ «حارسٌ يقرأ تعليقَه هو» للمرّة
 *    الرابعة في هذا المشروع (v14.97 · v15.22 · v16.00).
 *    ⇒ يُجرَّد تعليقُ SQL أيضاً، **وتُرسى الشريحةُ على جملةِ التعريف**
 *      (`CREATE OR REPLACE FUNCTION public.handle_notification_push`) لا
 *      على اسمٍ عابر.
 */
const fs = require('fs');
const path = require('path');
const root = path.resolve(__dirname, '..');
const read = (p) => fs.readFileSync(path.join(root, p), 'utf8');
/** 🪤 التعليقُ يُجرَّد قبل الفحص — وبنمطٍ لا يبتلع `image/*` (درس v16.30). */
const strip = (s) => s.replace(/(^[ \t]*|\{)\/\*[\s\S]*?\*\//gm, '$1').replace(/^[ \t]*\/\/[^\n]*$/gm, '');
/** ومثلُه لـSQL: `--` حتى آخر السطر. */
const stripSql = (s) => s.replace(/--[^\n]*/g, '');

let pass = 0, fail = 0;
const check = (name, ok, detail) => {
    console.log(`${ok ? '✅' : '❌'} ${name}`);
    if (!ok && detail) console.log(`     ${detail}`);
    ok ? pass++ : fail++;
};

const MIG = 'supabase/JEDDAH_v16_65_promo_push_consent.sql';
const mig = stripSql(read(MIG));

// ① الحارسُ في جسم المشغّل، بين فحصِ الجهاز وقراءةِ الخزنة
const iFn = mig.indexOf('CREATE OR REPLACE FUNCTION public.handle_notification_push');
const body = iFn > -1 ? mig.slice(iFn) : '';
const iDev = body.indexOf('device_push_tokens');
const iGate = body.indexOf('taki_push_is_promotional(NEW.type');
const iUrl = body.indexOf("key = 'push_url'");
check('شريحةُ المشغّل مرساةٌ على جملةِ التعريف لا على تعليق', iFn > -1, 'لم يُعثر على CREATE OR REPLACE FUNCTION public.handle_notification_push');
check('الحارسُ بين فحصِ الجهاز وقراءةِ الخزنة',
    iDev > -1 && iGate > iDev && iUrl > iGate,
    `dev=${iDev} gate=${iGate} url=${iUrl}`);

// ② يفشل مغلقاً: COALESCE حول قراءةِ العلم
check('يفشل مغلقاً (COALESCE على قراءةِ العلم)',
    /COALESCE\(v_promo_ok,\s*false\)/.test(body),
    'صفرُ صفوفٍ يعود NULL بلا خطأ — بلا COALESCE يصير NOT NULL غيرَ محدَّد ويمرّ الترويج');

// ③ الافتراضُ مطفأ في القاعدة
check('العمودُ مطفأٌ افتراضاً',
    /promo_push_opt_in boolean NOT NULL DEFAULT false/.test(mig));

// ④ استثناءُ تنبيهِ المستخدم الذكيّ موجود (وإلّا كُسرت ميزةٌ طلبها المستخدم)
check('تنبيهُ المستخدم الذكيّ مُستثنى',
    /IS DISTINCT FROM 'alert'/.test(mig));

// ⑤ السطحان الترويجيّان يُعلنان نفسَهما
check('دعوةُ الموسم تُعلن أنها ترويج',
    /p_type: 'system',\s*\n\s*p_meta: \{ promo: true \}/.test(strip(read('src/pages/admin/AdminTools.tsx'))));
check('إعلانُ المسابقة يُعلن أنه ترويج',
    /promo: true/.test(strip(read('src/repositories/contestRepository.ts'))));

// ⑥ v17.39 (أمرُ ناصر) — لا بطاقةَ في «حسابي»: مفتاحُ السحب في سياسة الخصوصية، والسؤالُ مرّةً عند التسجيل
//    وفي بوّابة الموافقة. وسلوكُهما (غيرُ مؤشَّرٍ عليه · لا يُكتب ما لم يُلمس · لا يمنع الدخول) يُشغَّل في
//    `test-consent-choices.js`.
const prof = strip(read('src/pages/Profile.tsx'));
const privCode = strip(read('src/pages/legal/Privacy.tsx'));
const reg = strip(read('src/pages/Register.tsx'));
const gate = strip(read('src/components/ConsentGate.tsx'));
check('لا بطاقةَ عروضٍ في «حسابي»', !/PromoPushToggleRow/.test(prof));
check('ومفتاحُ السحب مُصيَّرٌ في سياسة الخصوصية', /<PromoPushToggleRow \/>/.test(privCode));
check('والسؤالُ مُصيَّرٌ عند التسجيل وفي بوّابة الموافقة، وجوابُ من لم يُجب «لا»',
    /<PromoConsentCheck checked=\{promoPush\}/.test(reg) && /const \[promoPush, setPromoPush\] = useState\(false\);/.test(reg)
    && /\{savedPromo !== null && \(/.test(gate) && /<PromoConsentCheck checked=\{promo \?\? savedPromo\}/.test(gate));

// ⑦ 🔴 المكوّنُ يُفرّق بين «موقوف» و«تعذّرت القراءة»
//    كانت هذه النقطةُ تشترط `useState(false)` — أي **تُثبّت العيب**: حسابٌ
//    موافقتُه `true` تعذّرت قراءتُها كان يُعرض له «موقوف» والحملاتُ تصله،
//    ثمّ `!on` تحسب `true` فلا يستطيع إيقافَها من تلك الحالة أبداً. وضابطُ
//    سحبٍ يُعلن سحباً لم يقع أسوأُ من غيابه.
const comp = strip(read('src/components/PromoPushToggleRow.tsx'));
check('المكوّنُ لا يَدّعي حالةً لم تُقرأ (ثلاثُ حالاتٍ لا حالتان)',
    /useState<boolean \| null>\(null\)/.test(comp)
    && /const unknown = on === null;/.test(comp)
    && !/setOn\(v === true\);/.test(comp),
    'عاد المكوّنُ يعرض «موقوف» عند تعذّرِ القراءة — وهو ادّعاءُ سحبٍ لم يقع');
check('وللحالةِ المجهولةِ مخرجٌ بضغطة (إعادةُ المحاولة)',
    /إعادة المحاولة/.test(comp) && /Retry/.test(comp));

// ⑧ النصُّ الظاهر يقول الحقيقةَ باللغتين — بالجملةِ الكاملة لا بكلمةٍ قصيرة
const push = read('src/components/PushOptIn.tsx');
check('نصُّ الموافقة يَنفي الإعلانات بالعربية', push.includes('ولا تصلك بهذا الإذن وحده إعلاناتٌ ولا عروضٌ ترويجيّة: لها موافقةٌ مستقلّة.'));
check('نصُّ الموافقة يَنفي الإعلانات بالإنجليزية', push.includes('This permission alone brings no ads or promotional offers: those need a separate consent.'));
const priv = read('src/pages/legal/Privacy.tsx');
check('الخصوصيّةُ تقول إنها بموافقةٍ صريحةٍ مستقلّة (عربي)', priv.includes('لا تُرسَل إلّا إن وافقت عليها صراحةً') && priv.includes('موافقةٌ مستقلّةٌ عن إذن الإشعارات وعن قبول الشروط'));
check('الخصوصيّةُ تقول إنها بموافقةٍ صريحةٍ مستقلّة (إنجليزي)', priv.includes('are sent only if you expressly agree') && priv.includes('separate from the notification permission and from accepting the Terms'));
const faq = read('src/pages/legal/FAQ.tsx');
check('الأسئلةُ الشائعة تُجيب بالعربية', faq.includes('هل تُرسلون لي إعلاناتٍ على جوّالي؟'));
check('الأسئلةُ الشائعة تُجيب بالإنجليزية', faq.includes('Do you send ads to my phone?'));

console.log(`\n${fail === 0 ? '✅' : '❌'} ${pass} ناجحاً · ${fail} فاشلاً`);
process.exit(fail === 0 ? 0 : 1);
