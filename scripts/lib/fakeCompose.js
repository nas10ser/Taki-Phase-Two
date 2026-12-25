'use strict';
/**
 * fakeCompose — ما يكتبه `docker compose config` عن خدمةٍ واحدة، للاختبارات (v17.48).
 *
 * يقرأ ملفّاتِ التشغيل و`.env` من القرص كما يقرؤها compose، ويكتب بشكله نفسِه: قورن سطراً بسطرٍ بـ`docker compose` 5.8.1
 * على ملفّاتنا. وما ليس من الخدمة يُطبع بصمةً واحدة: تغيّر شيءٌ في غيرها ⇒ يظهر في المقارنة.
 *
 * 🪤 `.env`: ما بين علامتين مفردتين حرفيّ، وما سواه يُستبدل فيه `$اسم` — مفتاحٌ مثل `$2y$10$Abc…` بلا علامتين يصير
 *    `$2y$10…` بلا خطأ. و`$$` في ملفّ التشغيل تعني `$`، وفي ناتج `config` كذلك.
 */
const crypto = require('crypto');

const subst = (text, vars) => text.replace(/\$(?:(\$)|\{([A-Za-z_]\w*)(?::-([^}]*))?\}|([A-Za-z_]\w*))/g,
    (_, twice, braced, fallback, bare) => (twice ? '$' : vars[braced ?? bare] || fallback || ''));

function readEnv(text) {
    const vars = {};
    for (const line of text.split('\n')) {
        const m = /^\s*([A-Za-z_]\w*)\s*=\s*(.*?)\s*$/.exec(line);
        if (!m) continue;
        const [, name, raw] = m;
        if (/^'[^']*'$/.test(raw)) vars[name] = raw.slice(1, -1);
        else vars[name] = subst(/^"[^"]*"$/.test(raw) ? raw.slice(1, -1) : raw.replace(/\s+#.*$/, ''), vars);
    }
    return vars;
}

const scalar = (raw, vars) => {
    if (/^'.*'$/.test(raw)) return subst(raw.slice(1, -1).replace(/''/g, "'"), vars);
    return subst(/^".*"$/.test(raw) ? JSON.parse(raw) : raw.replace(/\s+#.*$/, ''), vars);
};

/** الخدمةُ من الملفّات بترتيبها (الأخيرُ يغلب): `{ image, environment, rest }`. */
function readService(name, files, vars) {
    const out = { image: '', environment: {} };
    let rest = '';
    for (const text of files) {
        let inServices = false, service = '', key = '';
        for (const line of text.split('\n')) {
            if (!line.trim() || line.trim().startsWith('#')) continue;
            const depth = line.search(/\S/), m = /^\s*([\w.-]+):(?:\s+(.*?))?\s*$/.exec(line);
            if (depth === 0) inServices = /^services:/.test(line);
            else if (inServices && depth === 2) { service = m[1]; key = ''; } else if (service === name && depth === 4) key = m[1];
            if (service === name && depth === 4 && key === 'image') out.image = scalar(m[2], vars);
            else if (service === name && depth === 6 && key === 'environment') out.environment[m[1]] = scalar(m[2] ?? '', vars);
            else rest += `${service}|${line}\n`;
        }
    }
    out.environment = Object.fromEntries(Object.entries(out.environment).sort(([a], [b]) => (a < b ? -1 : 1)));
    return { ...out, rest: crypto.createHash('md5').update(rest).digest('hex') };
}

const doubled = (v) => v.replace(/\$/g, '$$$$');
const yamlText = (v) => (/^$|^(?:true|false|null|yes|no|on|off|~|[-+.\d][\d.eE+-]*)$/i.test(v) ? JSON.stringify(v) : v);
const goJson = (o) => JSON.stringify(o, null, 2).replace(/&/g, '\\u0026').replace(/</g, '\\u003c').replace(/>/g, '\\u003e');

/** ناتجُ `config` (`yaml` أو `json`) لخدمةٍ واحدةٍ، وبصمةُ ما سواها. */
function config(name, service, format) {
    const env = Object.entries(service.environment).map(([k, v]) => [k, doubled(v)]);
    if (format === 'json') return `${goJson({ name: 'supabase', services: { [name]: { environment: Object.fromEntries(env), image: doubled(service.image) } }, 'x-rest': service.rest })}\n`;
    return `name: supabase\nservices:\n  ${name}:\n    environment:\n${env.map(([k, v]) => `      ${k}: ${yamlText(v)}\n`).join('')}    image: ${doubled(service.image)}\nx-rest: ${service.rest}\n`;
}

module.exports = { readEnv, readService, config };
