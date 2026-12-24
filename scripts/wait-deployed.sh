#!/usr/bin/env bash
# ينتظر حتى يخدم الموقعُ نسخةَ هذا المستودع — قبل الفحص الأمنيّ على GitHub (v17.41).
#
# الدفعُ إلى main يُطلق الفحصَ بعد ثوانٍ، والنشرُ يأخذ دقائق. فكان الفحصُ يقارن
# الموقعَ بالمستودع قبل أن يصل، ويُعلن فشلاً (بريدٌ من GitHub) بلا عيبٍ أمنيّ:
# وقع في v17.34 وv17.40. إن تطابقا مضى فوراً؛ وإن لم يصل خلال المهلة مضى أيضاً —
# والفحصُ نفسُه يقول «نشرٌ ناقص»، وحينها هو صحيح.
#
#   SITE=… WAIT_DEPLOY=1800 WAIT_DEPLOY_STEP=30 bash scripts/wait-deployed.sh
set -uo pipefail

SITE="${SITE:-https://www.takisa.net}"
REPO="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
LIMIT="${WAIT_DEPLOY:-1800}"
STEP="${WAIT_DEPLOY_STEP:-30}"

version_in() { grep -oE 'taki-cache-v[0-9]+(\.[0-9]+)*' | sed -n 1p; }

want=$(version_in < "${REPO}/sw.js")
[ -n "${want}" ] || { echo "تعذّرت قراءةُ إصدار المستودع من sw.js"; exit 1; }

end=$(( $(date +%s) + LIMIT ))
while :; do
    got=$(curl -fsS --max-time 20 "${SITE}/sw.js" 2>/dev/null | version_in)
    if [ "${got}" = "${want}" ]; then echo "الموقعُ على ${got} — يطابق المستودع"; exit 0; fi
    if [ "$(date +%s)" -ge "${end}" ]; then
        echo "::warning::مضت المهلةُ والموقعُ على «${got:-بلا جواب}» والمستودعُ على «${want}»"; exit 0
    fi
    sleep "${STEP}"
done
