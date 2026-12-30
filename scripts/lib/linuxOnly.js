'use strict';
/**
 * linuxOnly.js — فحصٌ يُشغّل سكربتَ خادمٍ بأدوات لينكس (`flock` · `chmod --reference` · `sha256sum`…) (v17.59b).
 *
 * على جهاز أبل لا توجد هذه الأدوات، فيُقال إنه لم يُشغَّل ولا يُسقط ما بعده. وعلى لينكس، حيث بوّابةُ الجودة وVercel، يُشغَّل كاملاً ونقصُ أداةٍ سقوط.
 */
module.exports = (what, platform = process.platform) => {
    if (platform === 'linux') return;
    console.log(`⏭ ${what}: لم يُشغَّل، فهو يحتاج أدوات لينكس. تشغّله بوّابةُ الجودة.`);
    process.exit(0);
};
