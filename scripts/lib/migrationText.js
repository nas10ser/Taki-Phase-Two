'use strict';
/**
 * migrationText.js — قراءةُ نصّ هجرةٍ في اختبارات المستودع (v17.33).
 *
 * الهجرةُ نفسُها تُثبَت بتشغيلها على PostgreSQL حقيقيّ قبل أن تصل الخادم؛ وهذه الأدواتُ لما بعد ذلك:
 * حارسٌ نصّيٌّ يمنع أن ينحرف الملفُّ في المستودع عمّا جُرِّب.
 */

/** نصُّ الهجرة بلا تعليقاته. التعليقُ سطرٌ كاملٌ يبدأ بـ«--»؛ و«--» داخل سلسلةٍ نصّيّةٍ تبقى كما هي. */
const sqlCode = (sql) => sql.replace(/^[ \t]*--.*$/gm, '');

/**
 * ثلاثةُ شروطٍ لكلّ هجرة إنتاج:
 *   · `\set ON_ERROR_STOP on` أوّلُ سطر — بدونه يطبع psql خطأَ الحارس ثمّ يُكمل ويُثبّت (v17.25).
 *   · حارسٌ يرفض التنفيذ على وسم المختبر.
 *   · معاملةٌ واحدةٌ تنتهي بـ`COMMIT;` — فما يسقط في منتصفها لا يُبقي نصفَ تغيير.
 */
function migrationBasics(sql) {
    return {
        stopFirst: sql.startsWith('\\set ON_ERROR_STOP on\n'),
        labGuard: /obj_description\('public'::regnamespace, 'pg_namespace'\) = 'TAKI_LAB_TOKYO_MARKER_v1382' THEN\s+RAISE EXCEPTION/.test(sql),
        oneTransaction: (sql.match(/^BEGIN;$/gm) || []).length === 1 && (sql.match(/^COMMIT;$/gm) || []).length === 1
            && sql.trimEnd().endsWith('COMMIT;'),
    };
}

module.exports = { sqlCode, migrationBasics };
