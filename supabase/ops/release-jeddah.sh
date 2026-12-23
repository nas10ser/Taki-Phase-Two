#!/usr/bin/env bash
# ══════════════════════════════════════════════════════════════════
# TAKI · نشرُ إصدارٍ على خادم جدة بأمرٍ واحد (v17.33)
#
# يُشغَّل على الخادم نفسِه، ويُجلب ببصمة الإيداع (لا باسم الفرع: raw.githubusercontent يخزّن الفرعَ مؤقّتاً):
#
#   ssh -i ~/.ssh/taki_jeddah2 ubuntu@207.127.99.122 'curl -fsSL -o /tmp/taki-release.sh https://raw.githubusercontent.com/nas10ser/Taki-Phase-Two/<البصمة>/supabase/ops/release-jeddah.sh && bash /tmp/taki-release.sh <البصمة> <الإصدار>' 2>&1 | tee ~/Desktop/result.txt
#
# ويقرأ `supabase/ops/releases/<الإصدار>.release` من الإيداع نفسِه، سطراً لكلّ بند:
#   fn|<الدالّة>/<الملفّ>.ts                 دالّةُ حافةٍ تُنسخ إلى الخادم (والدالّةُ منشورةٌ من قبل)
#   probe|<الدالّة>|<الحالة>|<نصٌّ في الردّ>|<جسم JSON>   نداءٌ بلا أثرٍ يُثبت أن الدالّة تُقلع وتجيب
#   sql|<ملفّ الهجرة>.sql                     هجرةٌ من supabase/migrations، بترتيب ورودها
#
# الترتيبُ ثابت، وكلُّ ما قد يختلف على الخادم يُقاس قبل أوّل تغيير:
#   ① فحصٌ بلا تغيير: الأدوات · الحاويتان · القاعدةُ ليست المختبر · الدوالُّ المنشورةُ تجيب الآن كما يُنتظر
#      (فإن لم يستطع هذا القياسُ أن يقيس المنشورَ اليوم، فلن يُصدَّق حكمُه على الجديد — ويتوقّف بلا تغيير).
#   ② تنزيلُ كلّ الملفّات والتحقّقُ منها — قبل أن يُمسّ شيء.
#   ③ دوالُّ الحافة: نسخةٌ من المنشور ← نسخُ الجديد ← إعادةُ تشغيل الحاوية ← القياسُ نفسُه.
#      وإن لم تُجب الجديدةُ كما يُنتظر: تُعاد النسخةُ السابقة ويتوقّف — ولا تُشغَّل هجرة.
#   ④ الهجراتُ بترتيبها، ويتوقّف عند أوّل فشل (وكلُّ هجرةٍ معاملةٌ واحدة: الفاشلةُ لا تُبقي أثراً).
#
# وإعادةُ الأمر آمنة: دالّةٌ منشورةٌ بالبصمة نفسِها تُتخطّى، والهجراتُ خاملةُ التكرار (شرطٌ على كلّ هجرة).
# وتشغيلٌ واحدٌ في المرّة (قفلٌ على ملفّ): أمرٌ يُعاد لصقُه والأوّلُ ما زال يعمل يُرفض بلا تغيير.
#
# حدودُه اليوم (يرفضها قبل أيّ تغيير ويقول السبب): دالّةٌ لم تُنشر من قبل · وملفّاتُ `_shared`.
#
# أيُّ تعديلٍ هنا يُشغَّل معه: node scripts/test-release-jeddah.js (مشاهدُه وكسراتُه على خادمٍ وهميّ).
#
# 🪤 الدوالُّ قبل الهجرات: دالّةٌ جديدةٌ على قاعدةٍ قديمة حالةٌ مجرَّبة؛ والعكسُ قد لا يكون.
# 🪤 وحالةُ خروج `psql` تُقرأ من `PIPESTATUS[0]` بعينها: بعد `| tee` حالةُ الأنبوب هي حالةُ `tee` (صفرٌ دائماً).
#    (وبلا `pipefail` عمداً: القراءةُ الصريحةُ حارسٌ واحدٌ يُكسر فيُرى، وحارسان متراكبان لا يُرى سقوطُ أحدهما.)
# ══════════════════════════════════════════════════════════════════
set -u

REPO_RAW="https://raw.githubusercontent.com/nas10ser/Taki-Phase-Two"
FN_DIR=/opt/taki/supabase/volumes/functions
DB_CT=supabase-db
FN_CT=supabase-edge-functions
AUTH_CT=supabase-auth
API_HOST=api.takisa.net
LAB_MARKER=TAKI_LAB_TOKYO_MARKER_v1382
PROBE_TRIES=12
PROBE_WAIT=5

SHA="${1:-}"
REL="${2:-}"

say() { printf '%s\n' "$*"; }
die() { say ""; say "❌ $*"; exit 1; }

[[ "$SHA" =~ ^[0-9a-f]{40}$ ]] || die "بصمةُ الإيداع يجب أن تكون ٤٠ محرفاً ست عشرياً. لم يتغيّر شيء."
[[ "$REL" =~ ^v[0-9]+\.[0-9]+[a-z]?$ ]] || die "اسمُ الإصدار يجب أن يكون مثل v17.33. لم يتغيّر شيء."

say "══ TAKI · نشرُ $REL على خادم جدة · الإيداع ${SHA:0:12} ══"

# ── ① فحصٌ بلا تغيير ────────────────────────────────────────────────────────
say ""
say "① فحصٌ بلا تغيير"
for tool in curl sha256sum docker sudo mktemp flock; do
    command -v "$tool" >/dev/null 2>&1 || die "الأداة «${tool}» غيرُ موجودةٍ على الخادم. لم يتغيّر شيء."
done
sudo -n true 2>/dev/null || die "sudo يطلب كلمةَ مرور، وهذا الأمرُ لا يُدخل كلمات. لم يتغيّر شيء."

# تشغيلٌ واحدٌ في المرّة. القفلُ على واصف ملفٍّ مفتوح: يزول وحده حين تنتهي العمليّة (ولو قُطع الاتّصال)، فلا قفلَ يعلق.
exec 9>"$HOME/.taki-release.lock" || die "تعذّر فتحُ ملفّ القفل في $HOME. لم يتغيّر شيء."
flock -n 9 || die "تشغيلٌ آخر لهذا الأمر ما زال يعمل على الخادم — انتظر حتى ينتهي ثمّ أعِده. لم يتغيّر شيء."

running() { [ "$(sudo docker inspect -f '{{.State.Running}}' "$1" 2>/dev/null)" = "true" ]; }
wait_running() {
    local i
    for i in $(seq 1 30); do
        if running "$1"; then return 0; fi
        sleep 1
    done
    return 1
}
running "$DB_CT" || die "حاويةُ القاعدة «${DB_CT}» لا تعمل. لم يتغيّر شيء."
running "$FN_CT" || die "حاويةُ الدوالّ «${FN_CT}» لا تعمل. لم يتغيّر شيء."
say "   ✅ الحاويتان تعملان ($DB_CT · $FN_CT)"

DB_INFO=$(sudo docker exec -i "$DB_CT" psql -U supabase_admin -d postgres -At -v ON_ERROR_STOP=1 \
    -c "SELECT coalesce(obj_description('public'::regnamespace, 'pg_namespace'), '-') || '|' || current_setting('server_version')" 2>&1) \
    || die "تعذّر الاتصالُ بالقاعدة: $DB_INFO — لم يتغيّر شيء."
[ "${DB_INFO%%|*}" != "$LAB_MARKER" ] || die "هذه القاعدةُ تحمل وسمَ المختبر — ليست جدة. لم يتغيّر شيء."
say "   ✅ القاعدة: PostgreSQL ${DB_INFO#*|} · ليست المختبر"
image_of() { sudo docker inspect -f '{{.Config.Image}}' "$1" 2>/dev/null || echo 'غيرُ معروفة'; }
say "   ℹ️  الصور: الدوالّ $(image_of "$FN_CT") · المصادقة $(image_of "$AUTH_CT")"

# ── ② التنزيل والتحقّق ──────────────────────────────────────────────────────
say ""
say "② تنزيلُ ملفّات الإصدار"
T=$(mktemp -d /tmp/taki-release.XXXXXX) || die "تعذّر إنشاءُ مجلّدٍ مؤقّت. لم يتغيّر شيء."
mkdir -p "$T/fn" "$T/sql" || die "تعذّر إنشاءُ مجلّدات التنزيل في $T. لم يتغيّر شيء."

fetch() {
    curl -fsSL --retry 2 -m 60 -o "$2" "$REPO_RAW/$SHA/$1" || die "تعذّر تنزيلُ $1 من الإيداع ${SHA:0:12}. لم يتغيّر شيء."
    [ -s "$2" ] || die "الملفّ $1 وصل فارغاً. لم يتغيّر شيء."
}

fetch "supabase/ops/releases/$REL.release" "$T/manifest"

FNS=()
PROBES=()
SQLS=()
while IFS= read -r line || [ -n "$line" ]; do
    line="${line%$'\r'}"
    case "$line" in ''|'#'*) continue ;; esac
    IFS='|' read -r kind a b c d <<<"$line"
    case "$kind" in
        fn)
            [[ "$a" =~ ^[a-z0-9-]+/[A-Za-z0-9_-]+\.ts$ ]] || die "سطرُ دالّةٍ غيرُ صالحٍ في ملفّ الإصدار: «${line}». لم يتغيّر شيء."
            FNS+=("$a") ;;
        probe)
            [[ "$a" =~ ^[a-z0-9-]+$ && "$b" =~ ^[0-9]{3}$ && -n "$c" && -n "$d" ]] || die "سطرُ قياسٍ غيرُ صالحٍ في ملفّ الإصدار: «${line}». لم يتغيّر شيء."
            PROBES+=("$a|$b|$c|$d") ;;
        sql)
            [[ "$a" =~ ^[A-Za-z0-9_]+\.sql$ ]] || die "سطرُ هجرةٍ غيرُ صالحٍ في ملفّ الإصدار: «${line}». لم يتغيّر شيء."
            SQLS+=("$a") ;;
        *) die "سطرٌ غيرُ معروفٍ في ملفّ الإصدار: «${line}». لم يتغيّر شيء." ;;
    esac
done < "$T/manifest"
[ $(( ${#FNS[@]} + ${#SQLS[@]} )) -gt 0 ] || die "ملفُّ الإصدار لا يحمل دالّةً ولا هجرة. لم يتغيّر شيء."

# كلُّ دالّةٍ تُنشر لها قياسٌ يُثبت أنها تُقلع — وإلّا نُشرت بلا دليل
for f in ${FNS[@]+"${FNS[@]}"}; do
    has=no
    for p in ${PROBES[@]+"${PROBES[@]}"}; do
        if [ "${p%%|*}" = "${f%%/*}" ]; then has=yes; fi
    done
    [ "$has" = yes ] || die "الدالّةُ ${f%%/*} بلا سطر قياسٍ (probe) في ملفّ الإصدار. لم يتغيّر شيء."
    sudo test -f "$FN_DIR/$f" || die "الدالّةُ $f غيرُ منشورةٍ على الخادم من قبل — أوّلُ نشرٍ لدالّةٍ جديدةٍ يدويّ. لم يتغيّر شيء."
    mkdir -p "$T/fn/${f%%/*}" || die "تعذّر إنشاءُ مجلّد $f في $T. لم يتغيّر شيء."
    fetch "supabase/functions/$f" "$T/fn/$f"
done
for m in ${SQLS[@]+"${SQLS[@]}"}; do
    fetch "supabase/migrations/$m" "$T/sql/$m"
    [ "$(head -n 1 "$T/sql/$m")" = '\set ON_ERROR_STOP on' ] || die "الهجرةُ $m لا تبدأ بـ«\\set ON_ERROR_STOP on». لم يتغيّر شيء."
done
say "   ✅ نُزّلت: ${#FNS[@]} دالّة · ${#SQLS[@]} هجرة · ${#PROBES[@]} قياس"

# ── القياس: نداءٌ إلى الدالّة كما يصلها الناس (عبر البوّابة) ─────────────────
# يُعيد: 0 أجابت كما يُنتظر · 1 أجابت بغيره · 2 لم يبلغها النداءُ أصلاً
# 🪤 بعد إعادة تشغيل حاويةٍ تردّ البوّابةُ ٥٠٢/٥٠٣ لثوانٍ (وقع في tune-server.sh فأعطى ❌ كاذباً على ضبطٍ ناجح)
#    ⇒ يُنتظر بسقف. وجوابٌ واحدٌ بغير المنتظَر لا يكفي للحكم ولا لإعادة نسخةٍ سليمة: يُعاد ثلاثاً ثمّ يُحكم به.
PROBE_CODE=""
probe_one() {
    local fn="$1" want="$2" needle="$3" body="$4" tries="$5" code="000" other=0 i
    for i in $(seq 1 "$tries"); do
        # من داخل الخادم: الاسمُ يُحلّ إلى الخادم نفسِه (فلا يعتمد على رجوع الطلب من الإنترنت)، ثمّ الطريقُ العامّ
        code=$(curl -sS -m 20 -o "$T/probe.body" -w '%{http_code}' --resolve "$API_HOST:443:127.0.0.1" \
            -X POST -H 'Content-Type: application/json' -d "$body" "https://$API_HOST/functions/v1/$fn" 2>"$T/probe.err")
        if [ "$code" = "000" ]; then
            code=$(curl -sS -m 20 -o "$T/probe.body" -w '%{http_code}' \
                -X POST -H 'Content-Type: application/json' -d "$body" "https://$API_HOST/functions/v1/$fn" 2>"$T/probe.err")
        fi
        if [ "$code" = "$want" ] && grep -qF -- "$needle" "$T/probe.body" 2>/dev/null; then PROBE_CODE="$code"; return 0; fi
        case "$code" in
            000|502|503|504) ;;
            *) other=$((other + 1)); if [ "$other" -ge 3 ]; then break; fi ;;
        esac
        if [ "$i" -lt "$tries" ]; then sleep "$PROBE_WAIT"; fi
    done
    PROBE_CODE="$code"
    if [ "$code" = "000" ]; then return 2; fi
    return 1
}
# probe_all <عددُ المحاولات> — يُعيد: 0 كلُّها كما يُنتظر · 1 غيرُ ذلك (ويطبع سطراً لكلّ قياس)
probe_all() {
    local tries="$1" p fn want needle body rc bad=0
    for p in ${PROBES[@]+"${PROBES[@]}"}; do
        IFS='|' read -r fn want needle body <<<"$p"
        probe_one "$fn" "$want" "$needle" "$body" "$tries"; rc=$?
        case "$rc" in
            0) say "   ✅ $fn تجيب ($PROBE_CODE)" ;;
            2) say "   ❌ $fn — لم يبلغها النداءُ من داخل الخادم"; bad=1 ;;
            *) say "   ❌ $fn — أجابت $PROBE_CODE والمنتظَر $want وفي الردّ «${needle}»"; bad=1 ;;
        esac
    done
    return $bad
}

if [ ${#PROBES[@]} -gt 0 ]; then
    say ""
    say "   القياسُ على المنشور الآن (قبل أيّ تغيير):"
    probe_all 3 || die "الدوالُّ المنشورةُ الآن لا تجيب هذا القياسَ كما يُنتظر — فلن يُصدَّق حكمُه على الجديد. لم يتغيّر شيء."
fi

# ── ③ دوالُّ الحافة ─────────────────────────────────────────────────────────
sha_of() { sudo sha256sum "$1" 2>/dev/null | cut -d' ' -f1; }
CHANGED=()
NEWSHA=()
BK=""
restore_fns() {
    local f bad=0
    for f in ${CHANGED[@]+"${CHANGED[@]}"}; do
        sudo cp "$BK/$f" "$FN_DIR/$f" || bad=1
    done
    sudo docker restart "$FN_CT" >/dev/null || bad=1
    wait_running "$FN_CT" || bad=1
    return $bad
}
# تُعاد النسخةُ السابقة ثمّ تُقاس — ويقول بصراحةٍ أيَّ حالٍ ترك الخادمَ عليها
restore_and_die() {
    say ""
    say "   ↩️  أُعيد النسخةَ السابقة من الدوالّ…"
    if restore_fns && probe_all 6; then
        die "$1 — أُعيدت الدوالُّ كما كانت وهي تجيب. لم تُشغَّل أيُّ هجرة. أرسل هذا الناتج."
    fi
    die "$1 — وتعذّرت إعادةُ النسخة السابقة أو لم تُجب بعدها. النسخةُ المحفوظة في: $BK — أرسل هذا الناتج فوراً."
}

if [ ${#FNS[@]} -gt 0 ]; then
    say ""
    say "③ دوالُّ الحافة"
    for f in "${FNS[@]}"; do
        new=$(sha256sum < "$T/fn/$f" | cut -d' ' -f1)
        cur=$(sha_of "$FN_DIR/$f")
        # بصمةٌ ليست ٦٤ محرفاً = تعذّر حسابُها، لا «تطابق»: فراغان متساويان كانا سيُعلنان الدالّةَ «منشورةً أصلاً»
        [ ${#new} -eq 64 ] && [ ${#cur} -eq 64 ] || die "تعذّر حسابُ بصمة $f. لم يتغيّر شيء."
        if [ "$new" = "$cur" ]; then
            say "   ⏭  $f — منشورةٌ بهذه البصمة أصلاً (${new:0:12})"
        else
            CHANGED+=("$f")
            NEWSHA+=("$new")
            say "   •  $f — ${cur:0:12} ⇐ ${new:0:12}"
        fi
    done
    if [ ${#CHANGED[@]} -gt 0 ]; then
        BK="$HOME/taki-release-backups/$REL-$(date -u +%Y%m%dT%H%M%SZ)"
        # النسخُ الاحتياطيّةُ كلُّها أوّلاً — فلا يُستبدل ملفٌّ قبل أن تُحفظ نسخةُ كلّ ما سيُستبدل
        for f in "${CHANGED[@]}"; do
            mkdir -p "$BK/${f%%/*}" || die "تعذّر إنشاءُ مجلّد النسخة الاحتياطيّة. لم يتغيّر شيء."
            sudo cp "$FN_DIR/$f" "$BK/$f" || die "تعذّر حفظُ نسخةٍ من $f. لم يتغيّر شيء."
            b=$(sha_of "$BK/$f")
            [ ${#b} -eq 64 ] && [ "$b" = "$(sha_of "$FN_DIR/$f")" ] || die "نسخةُ $f الاحتياطيّةُ لا تطابق المنشور. لم يتغيّر شيء."
        done
        say "   ✅ نسخةٌ من المنشور في: $BK"
        for i in "${!CHANGED[@]}"; do
            f="${CHANGED[$i]}"
            sudo cp "$T/fn/$f" "$FN_DIR/$f" || restore_and_die "تعذّر نسخُ $f إلى مجلّد الدوالّ"
            [ "$(sha_of "$FN_DIR/$f")" = "${NEWSHA[$i]}" ] || restore_and_die "الملفُّ $f بعد النسخ لا يطابق المنزَّل"
        done
        sudo docker restart "$FN_CT" >/dev/null || restore_and_die "تعذّرت إعادةُ تشغيل حاوية الدوالّ"
        wait_running "$FN_CT" || restore_and_die "حاويةُ الدوالّ لم تعد إلى العمل بعد إعادة تشغيلها"
        say "   ✅ نُسخت ${#CHANGED[@]} وأُعيد تشغيلُ الحاوية"
        say "   القياسُ على الجديد:"
        probe_all "$PROBE_TRIES" || restore_and_die "الدوالُّ الجديدةُ لا تجيب كما يُنتظر"
    fi
fi

# ── ④ الهجرات ───────────────────────────────────────────────────────────────
n=0
for m in ${SQLS[@]+"${SQLS[@]}"}; do
    n=$((n + 1))
    say ""
    say "④ الهجرة $n من ${#SQLS[@]}: $m"
    sudo docker exec -i "$DB_CT" psql -U supabase_admin -d postgres -v ON_ERROR_STOP=1 -f - < "$T/sql/$m" 2>&1 | tee "$T/sql.$n.out"
    rc=${PIPESTATUS[0]}
    if [ "$rc" -ne 0 ]; then
        say ""
        if grep -q 'canceling statement due to lock timeout' "$T/sql.$n.out"; then
            say "⏳ الهجرةُ $m لم تجد القاعدةَ فارغةً لحظتَها (انتظرت قفلاً ثمّ تراجعت بلا أثر)."
            say "   العلاج: أعِد الأمرَ نفسَه كما هو — ما نجح قبلها يُتخطّى أو يُعاد بلا ضرر."
        else
            say "❌ الهجرةُ $m رُفضت (حالةُ الخروج $rc) ولم تُبقِ أثراً — السببُ في السطور فوق هذه."
            say "   ما قبلها ($((n - 1)) من ${#SQLS[@]}) ثبت، وما بعدها لم يُشغَّل. أرسل هذا الناتج."
        fi
        exit 1
    fi
done

say ""
say "══ ✅ اكتمل نشرُ $REL: ${#FNS[@]} دالّة (${#CHANGED[@]} استُبدلت) · ${#SQLS[@]} هجرة ══"
if [ -n "$BK" ]; then say "   النسخةُ السابقة من الدوالّ: $BK"; fi
say "   ملفّاتُ هذا التشغيل: $T"
exit 0
