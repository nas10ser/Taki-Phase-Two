#!/usr/bin/env node
/**
 * حقلُ سعر العرض — اختبارٌ **تنفيذيّ**: يُترجَم المكوّنُ الحقيقيُّ ويُشغَّل.
 * ═══════════════════════════════════════════════════════════════════════════
 * 🔴 v16.79 — غيّر هذا الحارسُ وجهتَه ولم يُحذف. كان يحرس «نسبةَ الخصم تُكتب
 *    فيُحسب السعر» (v16.33)، وقد **سقطت النسبةُ والسعرُ الأصليُّ معاً** حين
 *    صارت تاكي سعراً واحداً. وحارسٌ يحرس ميزةً مُزالة يسقط كلَّ بناء؛ وحذفُه
 *    بلا بديلٍ يترك العقدَ الجديد بلا حارس. فصار يحرس العقدَ الجديد:
 *
 *   ① **حقلٌ واحدٌ لا ثلاثة**: يُصيَّر حقلُ السعر النهائيّ، و**لا يُصيَّر**
 *      حقلُ النسبة (`id="deal-pct"`) ولا حقلُ السعر الأصليّ.
 *   ② **السعرُ الأصليُّ يتبع النهائيّ**: الكتابةُ في الحقل تنادي
 *      `setOriginalPrice` بنفس القيمة — فعمودُ القاعدة لا يبقى صفراً،
 *      والفواتيرُ المجمّدة تبقى مقروءة.
 *   ③ **الحقلُ ليس ميّتاً**: يُعطَّل حين تُدار الأسعار من «أنواع المنتج».
 *
 * 🪤 والقياسُ بالتصيير لا بـ`grep`: أسماءُ الدوالّ تذوب بالتصغير، وحقلٌ مكتوبٌ
 *    في المصدر قد لا يُصيَّر إطلاقاً لفرعٍ شرطيّ.
 */
const cp = require('child_process');
const fs = require('fs'); const path = require('path');
const root = path.join(__dirname, '..');

let pass = 0, fail = 0;
const check = (n, ok, d) => {
    console.log(`${ok ? '  ✓' : '  ✗'} ${n}`);
    if (!ok && d) console.log('      ' + d);
    ok ? pass++ : fail++;
};

console.log('\nحقلُ سعر العرض — سعرٌ واحدٌ لا ثلاثة');

// 🪤 المخرَجُ **داخل المشروع**: المكوّن ينادي `require('react')`، وحلُّ
//    الوحدات يصعد من موضع الملفّ — فمجلّدٌ في /tmp لا يرى `node_modules`.
const out = path.join(root, 'node_modules', '.cache-deal-pct');
fs.rmSync(out, { recursive: true, force: true });

const tsc = cp.spawnSync('npx', ['tsc',
    path.join(root, 'src/components/seller/DealPriceFields.tsx'),
    '--outDir', out, '--module', 'commonjs', '--target', 'es2020',
    '--jsx', 'react-jsx', '--esModuleInterop', '--skipLibCheck',
    '--moduleResolution', 'node'],
{ cwd: root, encoding: 'utf8' });

// 🪤 ولا يُشترط `status === 0`: المكوّنُ يستورد `../../utils/*` فيجرّ أنواعاً
//    قد تُنتج تحذيراتٍ هنا، والمهمّ أن يُكتب الملفُّ ويُشغَّل.
const mod = path.join(out, 'components/seller/DealPriceFields.js');
const built = fs.existsSync(mod) ? mod : path.join(out, 'DealPriceFields.js');
if (!fs.existsSync(built)) {
    check('ترجمةُ المكوّن', false, String(tsc.stdout || tsc.stderr).slice(0, 500));
    console.log(`\n❌ نسبةُ الخصم: ${pass} ناجحاً · ${fail} فاشلاً`);
    process.exit(1);
}
// 🪤 `utils/helpers.ts` يُعيد تصديرَ `waLink` من `../../shared/phone` — وهو
//    خارج `src/`، فبنيةُ المخرَج تجعل ذلك المسار يُحلّ إلى `node_modules/shared`
//    فيسقط الاستيرادُ كلُّه بـMODULE_NOT_FOUND. يُعاد توجيهُه إلى الملفّ
//    الحقيقيّ بدل نسخِ مجلّداتٍ داخل `node_modules`.
const Module = require('module');
const origResolve = Module._resolveFilename;
Module._resolveFilename = function (req, ...rest) {
    const m = /[\\/]shared[\\/]([\w-]+)$/.exec(req);
    if (m) return path.join(root, 'shared', `${m[1]}.js`);
    return origResolve.call(this, req, ...rest);
};

const C = require(built);

// ── ② الحقلُ يُصيَّر فعلاً، ويُعطَّل مع السعرين ──────────────────────────
let React, renderToStaticMarkup;
try {
    React = require(path.join(root, 'node_modules/react'));
    ({ renderToStaticMarkup } = require(path.join(root, 'node_modules/react-dom/server')));
} catch (e) { check('تحميلُ React', false, e.message); }

if (renderToStaticMarkup) {
    const props = (over) => ({
        isRTL: true, discountedPrice: '75',
        setOriginalPrice: () => {}, setDiscountedPrice: () => {},
        variantsDriving: false, priceInvalid: false,
        vatRegistered: false, vatRate: 15,
        inputGroupStyle: {}, labelStyle: {}, fieldInputStyle: {},
        ...over,
    });
    const Cmp = C.DealPriceFields || C.default;
    const live = renderToStaticMarkup(React.createElement(Cmp, props()));

    const inputs = live.match(/<input[^>]*>/g) || [];
    check('حقلُ السعر مُصيَّرٌ فعلاً وقيمتُه تظهر', live.includes('value="75"'), live.slice(0, 200));
    check('حقلٌ واحدٌ لا أكثر', inputs.length === 1, `عددُ الحقول ${inputs.length}`);
    check('ولا حقلَ نسبةٍ مئويّة', !live.includes('id="deal-pct"'));
    check('ولا نصَّ «السعر الأصلي» ولا «بعد الخصم»',
        !live.includes('السعر الأصلي') && !live.includes('بعد الخصم'), live.slice(0, 200));

    // ② السعرُ الأصليُّ يتبع النهائيَّ — يُقاس بالنداء لا بقراءة الكود
    let orig = null, disc = null;
    const Cmp2 = React.createElement(Cmp, props({
        setOriginalPrice: (v) => { orig = v; },
        setDiscountedPrice: (v) => { disc = v; },
    }));
    const el = Cmp2.type(Cmp2.props);
    const findInput = (node) => {
        if (!node || typeof node !== 'object') return null;
        if (node.type === 'input') return node;
        const kids = node.props && node.props.children;
        for (const c of (Array.isArray(kids) ? kids : [kids])) {
            const hit = findInput(c);
            if (hit) return hit;
        }
        return null;
    };
    const input = findInput(el);
    if (input && input.props.onChange) {
        input.props.onChange({ target: { value: '42' } });
        check('الكتابةُ تضبط السعرين معاً (الأصليُّ يتبع النهائيّ)',
            orig === '42' && disc === '42', `أصليّ=${orig} · نهائيّ=${disc}`);
    } else {
        check('العثورُ على حقل الإدخال لتجربة الكتابة', false);
    }

    const driven = renderToStaticMarkup(React.createElement(Cmp, props({ variantsDriving: true })));
    const tag = (driven.match(/<input[^>]*>/) || [''])[0];
    check('ويُعطَّل حين تُدار الأسعار من «أنواع المنتج» — فلا يكون حقلاً ميّتاً',
        tag.includes('disabled'), tag.slice(0, 200));
}

fs.rmSync(out, { recursive: true, force: true });
console.log(`\n${fail ? '❌' : '✅'} حقلُ السعر: ${pass} ناجحاً · ${fail} فاشلاً`);
process.exit(fail ? 1 : 0);
