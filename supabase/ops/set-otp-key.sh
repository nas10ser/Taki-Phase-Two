#!/bin/bash
# ══════════════════════════════════════════════════════════════════════════════
# TAKI — رمزُ التحقّق من جوّال التاجر: تركيبُه وتشغيلُه على خادم جدة بأمرٍ واحدٍ من ماك ناصر (v17.48)
#
#   curl -fsSL https://raw.githubusercontent.com/nas10ser/Taki-Phase-Two/<البصمة>/supabase/ops/set-otp-key.sh -o ~/taki-set-otp-key.sh && bash ~/taki-set-otp-key.sh <البصمة>
#   bash ~/taki-set-otp-key.sh --status     يقرأ ولا يغيّر: أيعمل؟ وكم الرصيد؟
#   bash ~/taki-set-otp-key.sh --off        يُطفئه: يعود التسجيلُ وتغييرُ الجوّال بلا رسالة
#
# الترتيب، ولا تبدأ خطوةٌ قبل أن تنجح التي قبلها:
#   ① الخادم : الموقعُ المنشور فيه شاشةُ الرمز (إصدارُه ليس أقدمَ من هذا الإيداع) ⇐ ملفّا `merchant-otp` من الإيداع نفسِه
#              (أوّلُ نشرٍ لها: أداةُ النشر المختومة ترفض دالّةً لم تُنشر) ⇐ الهجرةُ v17_48 إن لم تكن فيه ⇐ سؤالٌ يمرّ
#              بالدالّة والقاعدة معاً.
#   ② المفتاح: يُكتب مخفيّاً، ويُسأل عنه Authentica من الخادم قبل أن يُحفظ. ثمّ يُحفظ في `.env` وسطراه في
#              `docker-compose.taki.yml` (كمفاتيح v14.13)، وتُنشأ حاويةُ الدوالّ وحدها من جديد، وتقرأ الرصيدَ به.
#              ومفتاحٌ محفوظٌ يعمل لا يُسأل عنه: يُعرض تبديلُه.
#   ③ التجربة: رسالةٌ واحدةٌ حقيقيّةٌ إلى جوّال ناصر من طريق الدالّة نفسِه، ويكتب ما وصله.
#   ④ التشغيل: `platform_settings.merchant_phone_otp` — بعد رمزٍ صحيحٍ لا قبله.
#
# ما فشل يُعاد كما كان، والتحقّقُ يبقى مطفأً: التسجيلُ يعمل كما كان. والهجرةُ وحدها لا تُعاد، ولا أثرَ لها وهو مطفأ.
# 🔇 لا يُطبع مفتاحٌ ولا رقمٌ ولا رمز، ولا يمرّ واحدٌ منها في سطر أمر: كلُّها تعبر stdin.
# 🔁 آمنٌ للتكرار، ولو انقطع الاتّصال في أيّ موضع: الخادمُ يُتمّ خطوتَه أو يُعيدها، وسجلُّها عنده.
# 🪤 جزءُ الماك يعمل بـbash 3.2. والكلُّ بين قوسين: bash يقرأ الملفَّ وهو ينفّذه، ولصقُ الأمر ثانيةً يكتب فوقه.
# 🪤 المفتاحُ فيه `$`: بغير العلامة المفردة في `.env` يبتلع compose بعضَه بلا خطأ. و`docker compose config` تكتبه `$$`.
# 🪤 `docker restart` لا يُعيد قراءةَ البيئة: الحاويةُ تُنشأ من جديد. وقد تأخذ عنواناً آخر، والبوّابةُ تحفظ العنوانَ دقائق.
# ══════════════════════════════════════════════════════════════════════════════
{
set -u
export LC_ALL=C
umask 077

SSH_HOST='ubuntu@207.127.99.122'
SSH_KEY="$HOME/.ssh/taki_jeddah2"
MINE='bash ~/taki-set-otp-key.sh'

say() { printf '%s\n' "$*"; }
SHA=''; KEY=''; PHONE=''; CODE=''
case "${1:-}" in
  --status | --off) MODE=${1#--} ;;
  *)
    MODE=on
    SHA=${1:-}
    case "$SHA" in *[!0-9a-f]*) SHA='' ;; esac
    [ ${#SHA} = 40 ] || { say '❌ الأمرُ ناقص: انسخه كاملاً كما وصلك، ففي آخره بصمةُ الإصدار. لم يتغيّر شيء.'; exit 1; }
    ;;
esac
[ -r "$SSH_KEY" ] || { say '❌ مفتاحُ الدخول إلى الخادم ليس على هذا الجهاز. شغّل الأمرَ من جهاز الماك المعتاد. لم يتغيّر شيء.'; exit 1; }
RUN=$(date -u +%Y%m%dT%H%M%SZ)
T=$(mktemp -d "${TMPDIR:-/tmp}/taki-otp.XXXXXX") || { say '❌ تعذّر إنشاءُ مجلّدٍ مؤقّت على هذا الجهاز. لم يتغيّر شيء.'; exit 1; }
# ⌃C أثناء كتابة المفتاح يترك النافذةَ لا تُظهر ما يُكتب فيها بعدها: تُعاد كما كانت
TTY=''
trap '[ -z "$TTY" ] || stty "$TTY" <&4 2>/dev/null; rm -rf "$T"' EXIT
trap 'exit 130' INT TERM HUP

remote() {
  cat <<'REMOTE'
main() {
  set -u
  export LC_ALL=C.UTF-8
  umask 077
  DB_CT=supabase-db
  FN_CT=supabase-edge-functions
  GATE_CT=supabase-kong
  API=api.takisa.net
  RAW=https://raw.githubusercontent.com/nas10ser/Taki-Phase-Two
  MIG=v17_48_merchant_phone_otp.sql
  FILES='index.ts helpers.ts'

  say() { printf '%s\n' "$*"; }
  mark() { printf '@%s\n' "$*"; }   # سطرٌ يقرؤه جزءُ الماك ولا يعرضه

  # خطأُ psql قد يحمل قيمةَ السطر الذي أخطأ فيه ⇒ لا يُطبع
  one() { sudo -n docker exec -i "$DB_CT" psql -U supabase_admin -d postgres -X -q -At -v ON_ERROR_STOP=1 -c "$1" 2>/dev/null < /dev/null; }
  # on · off · وفارغٌ إن لم تُجب القاعدة
  state() { one "SELECT CASE WHEN EXISTS (SELECT 1 FROM public.platform_settings WHERE key = 'merchant_phone_otp' AND value -> 'enabled' = 'true'::jsonb) THEN 'on' ELSE 'off' END"; }
  switch() {
    [ "$(one "INSERT INTO public.platform_settings AS p (key, value, description)
      VALUES ('merchant_phone_otp', '{\"enabled\": $1}', 'التحقّقُ من جوّال التاجر برمزٍ في رسالة (supabase/ops/set-otp-key.sh)')
      ON CONFLICT (key) DO UPDATE SET value = CASE jsonb_typeof(p.value) WHEN 'object' THEN p.value ELSE '{}'::jsonb END || excluded.value, updated_at = now()
      RETURNING value -> 'enabled' = '$1'::jsonb")" = t ]
  }
  stop() { say "   ❌ $1"; mark state "$(state)"; exit 1; }

  about() { sudo -n docker inspect -f "$2" "$1" 2>/dev/null; }
  env_all() { about "$FN_CT" '{{range .Config.Env}}{{println .}}{{end}}'; }
  env_of() { env_all | sed -n "s/^$1=//p"; }
  label() { about "$FN_CT" "{{index .Config.Labels \"com.docker.compose.project$1\"}}"; }
  running() { [ "$(about "$1" '{{.State.Running}}')" = true ]; }

  # نداءُ الدالّة بمفتاح الخدمة على عنوان حاويتها: لا يمرّ بالبوّابة ولا بسجلّها، ولا يظهر في قائمة العمليّات.
  ANSWER=''
  ask() {
    ANSWER=$(printf 'header = "Authorization: Bearer %s"\nheader = "Content-Type: application/json"\ndata = "%s"\n' \
      "$(env_of SUPABASE_SERVICE_ROLE_KEY)" "$(printf %s "$1" | sed 's/"/\\"/g')" |
      curl -sS -m 45 -K - "http://$(about "$FN_CT" '{{range .NetworkSettings.Networks}}{{println .IPAddress}}{{end}}' | grep -m1 '[0-9]'):9000/merchant-otp" 2>/dev/null)
  }
  field() { printf %s "$ANSWER" | sed -n "s/.*\"$1\" *: *\"\{0,1\}\([A-Za-z0-9_.]*\).*/\1/p"; }
  ask_until() {   # ask_until <الجسم> <الرمزُ المنتظَر> — حاويةٌ أُعيد تشغيلُها تُنزّل مكتباتِها في أوّل نداء
    for _ in 1 2 3 4 5 6 7 8 9 10 11 12; do
      ask "$1"
      [ "$(field code)" = "$2" ] && return 0
      sleep 5
    done
    return 1
  }

  # كما يصلها الناس: الاسمُ يُحلّ إلى الخادم نفسِه، ثمّ الطريقُ العامّ. بلا مفتاحٍ ولا أثر.
  public() {
    a=$(curl -sS -m 20 --resolve "$API:443:127.0.0.1" -H 'Content-Type: application/json' -d "$2" "https://$API/functions/v1/$1" 2>/dev/null) ||
      a=$(curl -sS -m 20 -H 'Content-Type: application/json' -d "$2" "https://$API/functions/v1/$1" 2>/dev/null)
    printf %s "$a"
  }
  gate() {   # gate <كم مرّة> — دالّتُنا وجارتُها `phone-login` في الحاوية نفسِها
    for i in $(seq 1 "$1"); do
      [ "$i" = 1 ] || sleep 3
      case "$(public merchant-otp '{"op":"release-probe"}')$(public phone-login '{"action":"release-probe"}')" in
        *'"BAD_REQUEST"'*'"bad_action"'*) return 0 ;;
      esac
    done
    return 1
  }
  # الدالّةُ تجيب على عنوانها، ثمّ من البوّابة. وإن كانت البوّابةُ على العنوان القديم فالدوالُّ كلُّها محجوبة: تقرؤه من جديد
  # فوراً بلا قطع، وإلّا أُعيد تشغيلُها.
  serving() {
    ask_until '{"op":"release-probe"}' BAD_REQUEST || return 1
    gate 1 && return 0
    sudo -n docker exec "$GATE_CT" kong reload > /dev/null 2>&1 < /dev/null
    gate 5 && return 0
    sudo -n docker restart "$GATE_CT" > /dev/null 2>&1
    gate 20
  }

  # آخرُ جوابين: من عنوان الحاوية ومن البوّابة. فيهما سببُ العطل، ولا سرَّ في جواب سؤالٍ كهذا.
  said() { printf '%s\n' "$ANSWER" "$(public merchant-otp '{"op":"release-probe"}')" | cut -c1-200 | sed 's/^/      /'; }

  # ── ما يغيّر ──────────────────────────────────────────────────────────────────
  # تشغيلٌ واحدٌ في المرّة، ومع أداة النشر: قفلُها هي. والناتجُ في سجلٍّ على الخادم وناقلٌ ينسخه إلى الشاشة: انقطاعُ
  # الاتّصال يقتل الناقلَ وحده، والخطوةُ تُتمّ عملَها.
  begin() {
    sudo -n true 2> /dev/null || { say '   ❌ الخادمُ يطلب كلمةَ مرورٍ لا نعرفها.'; exit 1; }
    exec 9> "$HOME/.taki-release.lock"
    flock -w 10 9 || { say '   ❌ أمرٌ آخر يعمل على الخادم الآن. انتظر حتى ينتهي ثمّ أعد هذا.'; exit 1; }
    mkdir -p "$HOME/taki-release-logs"
    LOG="$HOME/taki-release-logs/otp-$RUN.log"
    : >> "$LOG" || { say '   ❌ تعذّرت كتابةُ سجلّ التشغيل على الخادم.'; exit 1; }
    from=$(($(wc -c < "$LOG") + 1))
    ( trap '' HUP INT TERM; exec tail -c "+$from" -s 0.1 -f --pid=$$ "$LOG" 9>&- 2>/dev/null < /dev/null ) &
    exec >> "$LOG" 2>&1
    trap '' HUP INT TERM
    T=$(mktemp -d /tmp/taki-otp.XXXXXX) || stop 'تعذّر إنشاءُ مجلّدٍ مؤقّت على الخادم.'
    trap 'rm -rf "$T"' EXIT
    case "$(one "SELECT coalesce(obj_description('public'::regnamespace, 'pg_namespace'), '-') || '|' || current_setting('server_version')")" in
      *TAKI_LAB_TOKYO_MARKER_v1382*) stop 'هذا خادمُ المختبر لا جدة.' ;;
      *'|'[0-9]*) ;;
      *) stop 'قاعدةُ البيانات لم تُجب.' ;;
    esac
  }

  # ما نعرفه عن الخادم يُقاس قبل أوّل تغيير: قياسٌ لا يصحّ على ما يعمل الآن لا يُصدَّق حكمُه على الجديد
  known() {
    running "$FN_CT" || stop 'الدوالُّ لا تعمل على الخادم الآن.'
    WD=$(label .working_dir)
    FN_DIR="$WD/volumes/functions"
    TAKI="$WD/docker-compose.taki.yml"
    case ",$(label .config_files)," in *",$TAKI,"*) ;; *) stop 'حاويةُ الدوالّ لم تُنشأ من ملفّات التشغيل التي نعرفها.' ;; esac
    sudo -n test -f "$FN_DIR/phone-login/index.ts" || stop 'مجلّدُ الدوالّ ليس حيث نعرفه.'
    case "$(public phone-login '{"action":"release-probe"}')" in *'"bad_action"'*) ;; *) stop 'الدوالُّ لا تجيب من بوّابة الخادم الآن.' ;; esac
  }

  prepare() {
    begin
    say "   سجلُّ هذا التشغيل على الخادم: $LOG"
    known
    for f in "sw.js" "supabase/migrations/$MIG" $(printf 'supabase/functions/merchant-otp/%s ' $FILES); do
      curl -fsSL --retry 2 -m 60 -o "$T/${f##*/}" "$RAW/$SHA/$f" && [ -s "$T/${f##*/}" ] || stop 'تعذّر تنزيلُ ملفّات الإصدار. أعد الأمر نفسَه.'
    done
    # موقعٌ بلا شاشة الرمز والتحقّقُ يعمل = لا متجرَ جديدٌ يستطيع التسجيل
    version() { sed -n "s/^const CACHE_NAME = 'taki-cache-\(v[0-9a-z.]*\)'.*/\1/p"; }
    want=$(version < "$T/sw.js"); live=$(curl -fsSL --retry 2 -m 30 https://www.takisa.net/sw.js 2>/dev/null | version)
    [ -n "$want" ] && [ -n "$live" ] || stop 'تعذّرت قراءةُ إصدار الموقع المنشور. أعد الأمر نفسَه بعد دقائق.'
    [ "$(printf '%s\n%s\n' "$want" "$live" | sort -V | head -n 1)" = "$want" ] || stop "الموقعُ المنشور ${live} ليس فيه شاشةُ الرمز بعد، وهي في ${want}. أعد الأمر نفسَه بعد نشره."
    grep -q '^Deno.serve(' "$T/index.ts" && [ "$(head -n 1 "$T/$MIG")" = '\set ON_ERROR_STOP on' ] && [ "$(tail -n 1 "$T/$MIG")" = 'COMMIT;' ] ||
      stop 'ملفّاتُ الإصدار لم تصل كاملة. أعد الأمر نفسَه.'

    # الدالّة: ما سبقها يُحفظ ويُعاد إن لم تُجب
    same=yes; had=no; undo_files() { :; }
    for f in $FILES; do sudo -n cmp -s "$T/$f" "$FN_DIR/merchant-otp/$f" || same=no; done
    if [ "$same" = no ]; then
      sudo -n test -d "$FN_DIR/merchant-otp" && had=yes
      [ "$had" = no ] || sudo -n cp -a "$FN_DIR/merchant-otp" "$T/before" || stop 'تعذّر حفظُ نسخةٍ من الدالّة المنشورة.'
      undo_files() {
        sudo -n rm -rf "$FN_DIR/merchant-otp"
        [ "$had" = no ] || { sudo -n cp -a "$T/before" "$FN_DIR/merchant-otp"; sudo -n docker restart "$FN_CT" > /dev/null; }
      }
      sudo -n mkdir -p "$FN_DIR/merchant-otp" && sudo -n chmod --reference="$FN_DIR/phone-login" "$FN_DIR/merchant-otp" && sudo -n chown --reference="$FN_DIR/phone-login" "$FN_DIR/merchant-otp"
      for f in $FILES; do
        sudo -n cp "$T/$f" "$FN_DIR/merchant-otp/$f" && sudo -n chmod --reference="$FN_DIR/phone-login/index.ts" "$FN_DIR/merchant-otp/$f" &&
          sudo -n chown --reference="$FN_DIR/phone-login/index.ts" "$FN_DIR/merchant-otp/$f" && sudo -n cmp -s "$T/$f" "$FN_DIR/merchant-otp/$f" ||
          { undo_files; stop 'تعذّر نسخُ الدالّة إلى مكانها، فأُعيد ما كان.'; }
      done
      # العاملُ القديم يبقى في الذاكرة حتى تُعاد الحاوية. والدالّةُ الجديدةُ لا عاملَ لها بعد: لا تُقطع جاراتُها.
      [ "$had" = no ] || sudo -n docker restart "$FN_CT" > /dev/null
    fi
    serving || { said; undo_files; [ "$same" = yes ] || say '   أُعيد ما كان.'; stop 'الدالّةُ لا تجيب. أرسل هذا الناتجَ كما هو.'; }
    if [ "$same" = yes ]; then say '   ✅ الدالّة: منشورةٌ من قبل وتجيب'; else say '   ✅ الدالّة: نُشرت وتجيب'; fi

    # الهجرة: كلُّ قِطعها موجودة ⇒ لا تُعاد. وقاعدةٌ مشغولةٌ تُنتظر: الهجرةُ تراجعت بلا أثر.
    if [ "$(one "SELECT to_regprocedure('public.merchant_otp_reserve(uuid,text,text,text,text,text,boolean)') IS NOT NULL
         AND to_regprocedure('public.merchant_otp_verify(uuid,text,text,text,boolean)') IS NOT NULL
         AND (SELECT count(*) FROM pg_trigger WHERE tgfoid = to_regproc('public.taki_guard_merchant_phone') AND tgenabled = 'O') = 3
         AND EXISTS (SELECT 1 FROM pg_policies WHERE schemaname = 'public' AND tablename = 'platform_settings' AND policyname = 'platform_settings_select' AND qual ~ 'merchant_phone_otp')
         AND EXISTS (SELECT 1 FROM cron.job WHERE command ~ 'taki_prune_merchant_otps')")" = t ]; then
      say '   ✅ قاعدةُ البيانات: جاهزةٌ من قبل'
    else
      for try in 1 2 3 4; do
        sudo -n docker exec -i "$DB_CT" psql -U supabase_admin -d postgres -X -q -At -v ON_ERROR_STOP=1 -f - < "$T/$MIG" > "$T/sql.out" 2>&1
        rc=$?
        [ $rc = 3 ] && [ $try != 4 ] && grep -qE 'canceling statement due to lock timeout|deadlock detected' "$T/sql.out" || break
        say '   ⏳ قاعدةُ البيانات مشغولة. أُعيد المحاولةَ وحدي…'
        sleep 20
      done
      grep -E '^[0-9]\||ERROR|HINT' "$T/sql.out" | sed 's/^/      /'
      case $rc in
        0) say '   ✅ قاعدةُ البيانات: جهّزتُها' ;;
        3) undo_files; stop 'رفضت قاعدةُ البيانات التحديث، ولم يُبقِ أثراً. أرسل هذا الناتجَ كما هو.' ;;
        *) undo_files; stop 'انقطع تحديثُ قاعدة البيانات. أعد الأمر نفسَه: تكرارُه آمن.' ;;
      esac
    fi

    # من الدالّة إلى القاعدة ذهاباً وعودة، بلا رسالةٍ ولا كتابة: رقمٌ لم يُطلب له رمز
    ask_until '{"op":"ops_verify","phone":"0500000000","code":"000000"}' NO_CODE || { said; undo_files; stop 'الدالّةُ لا تصل إلى قاعدة البيانات. أرسل هذا الناتجَ كما هو.'; }
    mark now "$(state)"
    key_state
  }

  key_state() {   # none · rejected · silent · works <الرصيد>
    for _ in 1 2 3; do
      ask '{"op":"ops_balance"}'
      case "$(field code)" in
        KEY_MISSING) mark key none; return ;;
        KEY_REJECTED) mark key rejected; return ;;
      esac
      [ -z "$(field balance)" ] || { mark key works; mark balance "$(field balance)"; return; }
      sleep 5
    done
    mark key silent
  }

  # المفتاحُ في KEY. لا يُمسّ ملفٌّ قبل أن يقبله Authentica، وقبل أن يقول compose إن ما سيتغيّر هو سطراه وحدهما.
  set_key() {
    begin
    known
    ANSWER=$(printf 'header = "X-Authorization: %s"\nheader = "Accept: application/json"\n' "$KEY" | curl -sS -m 20 -K - -w ' {"http":%{http_code}}' https://api.authentica.sa/api/v2/balance 2>/dev/null)
    case "$(field http)" in
      200) [ -n "$(field balance)" ] || { mark key silent; stop 'أجاب Authentica بما لا نفهمه. أرسل هذا الناتجَ كما هو.'; } ;;
      401 | 403) mark key rejected; stop 'المفتاح: رفضه Authentica، فلم أحفظه.' ;;
      *) mark key silent; stop 'لم يُجب Authentica. أعد الأمر نفسَه بعد دقائق.' ;;
    esac

    set -f; IFS=','; set -- $(label .config_files); unset IFS; set +f
    now=(); new=()
    BK=$(sudo -n mktemp -d "$WD/.otp.XXXXXX") || stop 'تعذّر حفظُ نسخةٍ من إعداد الخادم.'
    for f in "$@"; do
      now+=(-f "$f")
      if [ "$f" = "$TAKI" ]; then new+=(-f "$BK/taki.new"); else new+=(-f "$f"); fi
    done
    compose() { sudo -n docker compose -p "$(label '')" --project-directory "$WD" "$@"; }
    drop() { sudo -n rm -rf "$BK"; }

    # ما ستُنشأ به الحاويةُ من الملفّات كما هي الآن، سطراً لكلّ متغيّر — ويُقارَن بالعاملة: إعدادٌ عُدّل ولم يُشغَّل يسري معنا
    have=$'\n'$(env_all)$'\n'"image=$(about "$FN_CT" '{{.Config.Image}}')"$'\n'
    planned=$(compose "${now[@]}" config --format json 2>/dev/null | awk '
      /^    "/ { f = ($0 ~ /^    "functions": \{/) }
      f && /^      "/ { e = ($0 ~ /^      "environment": \{/) }
      f && /^      "image": "/ { sub(/^      "/, ""); sub(/": "/, "="); sub(/",?$/, ""); print }
      f && e && /^        "[^"]*": "/ { sub(/^        "/, ""); sub(/": "/, "="); sub(/",?$/, ""); print }' |
      sed 's/\\u0026/\&/g; s/\\u003c/</g; s/\\u003e/>/g; s/\\"/"/g; s/\\\\/\\/g; s/\$\$/$/g')
    case "$planned" in *image=*SUPABASE_URL=* | *SUPABASE_URL=*image=*) ;; *) drop; stop 'إعدادُ الخادم لا يُقرأ. أرسل هذا الناتجَ كما هو.' ;; esac
    drift=''
    while IFS= read -r line; do
      case "$line" in OTP_*) continue ;; esac
      case "$have" in *$'\n'"$line"$'\n'*) ;; *) drift="${drift} ${line%%=*}" ;; esac
    done <<EOF
$planned
EOF
    [ -z "$drift" ] || { drop; stop "إعدادُ الدوالّ على الخادم عُدّل من قبل ولم يُشغَّل (${drift# })، فتوقّفتُ قبل أن يسري مع المفتاح. أرسل هذا الناتجَ كما هو."; }

    # المرشّحان: بصلاحيّات الأصل، وفي مجلّده فيُنقلان دفعةً واحدة
    sudo -n cp -p "$WD/.env" "$BK/env" && sudo -n cp -p "$TAKI" "$BK/taki" && sudo -n cp -p "$WD/.env" "$BK/env.new" && sudo -n cp -p "$TAKI" "$BK/taki.new" || { drop; stop 'تعذّر حفظُ نسخةٍ من إعداد الخادم.'; }
    { sudo -n cat "$BK/env" | grep -v '^[[:space:]]*OTP_API_KEY[[:space:]]*='; printf "OTP_API_KEY='%s'\n" "$KEY"; } | sudo -n tee "$BK/env.new" > /dev/null
    if ! sudo -n grep -q '^      OTP_API_KEY: ' "$BK/taki"; then
      sudo -n cat "$BK/taki" | awk '
        /^[^ #]/ { f = 0 }
        /^  [^ #]/ { f = ($0 ~ /^  functions:[ \t]*$/) }
        { print }
        f && /^    environment:[ \t]*$/ {
          print "      # v17.48 — رمزُ التحقّق من جوّال التاجر (merchant-otp). القيمةُ في .env على الخادم وحده، ويكتبها set-otp-key.sh."
          print "      OTP_API_KEY: ${OTP_API_KEY:-}"
          print "      OTP_TEMPLATE_ID: ${OTP_TEMPLATE_ID:-}"
        }' | sudo -n tee "$BK/taki.new" > /dev/null
    fi
    d=$(diff <(compose "${now[@]}" config 2>/dev/null) <(compose --env-file "$BK/env.new" "${new[@]}" config 2>/dev/null) | grep '^[<>]')
    if [ -n "$d" ] && printf '%s\n' "$d" | grep -qv '^[<>]  *OTP_\(API_KEY\|TEMPLATE_ID\): '; then
      drop; stop 'إضافةُ المفتاح كانت ستغيّر غيرَه في إعداد الخادم، فلم أحفظها. أرسل هذا الناتجَ كما هو.'
    fi
    if [ -z "$d" ] && [ "$(env_of OTP_API_KEY)" != "$KEY" ] && ! sudo -n grep -q '^      OTP_API_KEY: ' "$BK/taki"; then
      drop; stop 'لم أجد موضعَ المفتاح في إعداد الخادم. أرسل هذا الناتجَ كما هو.'
    fi

    # لا يُسأل تاجرٌ رمزاً والمفتاحُ يُبدَّل: يُطفأ حتى تصل رسالةٌ بالجديد
    was=off
    if [ "$(state)" = on ]; then was=on; switch false || { drop; stop 'قاعدةُ البيانات لم تقبل الإطفاء، فلم أبدّل المفتاح.'; }; fi
    up() { compose "${now[@]}" up -d --no-deps functions > "$T/up.out" 2>&1 < /dev/null && serving; }
    if sudo -n mv "$BK/env.new" "$WD/.env" && sudo -n mv "$BK/taki.new" "$TAKI" && up && [ "$(env_of OTP_API_KEY)" = "$KEY" ]; then
      for _ in 1 2 3; do ask '{"op":"ops_balance"}'; [ -z "$(field balance)" ] || break; sleep 5; done
      if [ -n "$(field balance)" ]; then
        drop
        say '   ✅ المفتاح: قبله Authentica، وحُفظ، والدالّةُ تعمل به'
        mark key works; mark balance "$(field balance)"
        return
      fi
    fi
    said; tail -n 3 "$T/up.out" 2>/dev/null | cut -c1-200 | sed 's/^/      /'
    if sudo -n cp -p "$BK/env" "$WD/.env" && sudo -n cp -p "$BK/taki" "$TAKI" && up; then
      [ "$was" = off ] || switch true
      drop
      stop 'الدالّةُ لم تعمل بالمفتاح الجديد، فأُعيد الإعدادُ كما كان والدوالُّ تجيب. أرسل هذا الناتجَ كما هو.'
    fi
    stop "الدالّةُ لم تعمل بالمفتاح الجديد، وتعذّرت إعادةُ الإعداد السابق. نسختُه في ${BK} — أرسل هذا الناتجَ فوراً."
  }

  # رسالةُ التجربة: من طريق الدالّة نفسِه، بحدوده نفسِها
  send_code() {
    begin
    ask "{\"op\":\"ops_send\",\"phone\":\"$PHONE\"}"
    case "$ANSWER" in
      *'"ok":true'*'"uncertain":true'*) mark sent maybe ;;
      *'"ok":true'*) mark sent yes ;;
      *)
        mark sent no
        case "$(field code)" in
          WAIT | HOURLY_LIMIT | BUSY) mark wait "$(field retry_after)" ;;
          BAD_PHONE) mark phone bad ;;
          *)
            why=$(sudo -n docker logs --since 2m "$FN_CT" 2>&1 < /dev/null | sed -n "s/$(printf '\033')\[[0-9;]*m//g; s/.*merchant-otp: provider //p" | tail -n 1)
            stop "لم يقبل Authentica الرسالة${why:+ (${why})}. إن كان الرصيدُ قليلاً فاشحنه من portal.authentica.sa ثمّ أعد الأمر نفسَه."
            ;;
        esac
        ;;
    esac
  }

  verify_code() {
    begin
    ask "{\"op\":\"ops_verify\",\"phone\":\"$PHONE\",\"code\":\"$CODE\"}"
    case "$ANSWER" in *'"verified":true'*) mark code right; return ;; esac
    case "$(field code)" in
      WRONG_CODE) mark code wrong ;;
      EXPIRED | NO_CODE | TOO_MANY_ATTEMPTS) mark code dead ;;
      *) stop 'لم تُجب الدالّةُ عن الرمز. أعد الأمر نفسَه.' ;;
    esac
  }

  # يعمل ⇔ يقرؤه الزائرُ من المتصفّح، والدالّةُ تطلب «لست روبوتاً» قبل أن تُرسل
  turn_on() {
    begin
    switch true || stop 'لم تقبل قاعدةُ البيانات التشغيل. أعد الأمر نفسَه.'
    anon=$(env_of SUPABASE_ANON_KEY)
    for _ in 1 2 3 4 5 6; do
      seen=$(printf 'header = "apikey: %s"\n' "$anon" | curl -sS -m 20 -K - --resolve "$API:443:127.0.0.1" "https://$API/rest/v1/platform_settings?select=value&key=eq.merchant_phone_otp" 2>/dev/null | tr -d ' ')
      case "${seen}$(public merchant-otp '{"op":"send","purpose":"register","phone":"0500000000"}')" in
        *'"enabled":true'*'"CAPTCHA"'*) mark now on; return ;;
      esac
      sleep 5
    done
    switch false
    stop 'شُغّل ولم يره المتصفّح، فأُعيد مطفأً. أرسل هذا الناتجَ كما هو.'
  }

  turn_off() {
    begin
    if [ "$(state)" = off ]; then mark was off; return; fi
    switch false && [ "$(state)" = off ] || stop 'لم تقبل قاعدةُ البيانات الإطفاء. أعد الأمر نفسَه.'
  }

  status() {   # يقرأ وحده: بلا سجلٍّ ولا قفل
    now=$(state)
    case "$now" in
      on) say '   التحقّق: يعمل' ;;
      off) say '   التحقّق: مطفأ' ;;
      *) say '   ❌ قاعدةُ البيانات لم تُجب.'; exit 1 ;;
    esac
    mark state "$now"
    ask '{"op":"release-probe"}'
    [ "$(field code)" = BAD_REQUEST ] || { mark key none; say '   الدالّة: لا تجيب، أو لم تُنشر بعد'; return; }
    say '   الدالّة: تجيب'
    ask '{"op":"ops_balance"}'
    case "$(field code)$(field balance)" in
      KEY_MISSING) mark key none; say '   المفتاح: غيرُ محفوظ' ;;
      KEY_REJECTED) mark key rejected; say '   المفتاح: يرفضه Authentica' ;;
      NO_ANSWER | '') say '   المفتاح: لم يُجب Authentica الآن' ;;
      *[1-9]*) say "   المفتاح: مقبول · الرصيد $(field balance)" ;;
      *) mark key empty; say '   المفتاح: مقبول · الرصيد صفر' ;;
    esac
    n=$(one "SELECT 'أُرسلت ' || count(*) FILTER (WHERE delivery = 'sent') || ' · رُفضت ' || count(*) FILTER (WHERE delivery = 'failed') || ' · بلا جواب ' || count(*) FILTER (WHERE delivery IN ('unknown', 'pending')) FROM public.merchant_phone_otps WHERE created_at > now() - interval '1 day'")
    [ -z "$n" ] || say "   رسائلُ آخر يوم: ${n}"
  }

  case "$STEP" in
    prepare) prepare ;;
    key) set_key ;;
    send) send_code ;;
    verify) verify_code ;;
    on) turn_on ;;
    off) turn_off ;;
    status) status ;;
  esac
}
main
exit $?
REMOTE
}

# خطوةٌ على الخادم. ما يبدأ بـ@ يُقرأ هنا، وغيرُه يُعرض.
server() {
  : > "$T/marks"
  { printf "STEP='%s'\nRUN='%s'\nSHA='%s'\nKEY='%s'\nPHONE='%s'\nCODE='%s'\n" "$1" "$RUN" "$SHA" "$KEY" "$PHONE" "$CODE"; remote; } |
    ssh -T -i "$SSH_KEY" -o BatchMode=yes -o ConnectTimeout=20 -o ServerAliveInterval=15 -o ServerAliveCountMax=8 "$SSH_HOST" 'bash -s' |
    while IFS= read -r line; do
      case "$line" in @*) printf '%s\n' "${line#@}" >> "$T/marks" ;; *) say "$line" ;; esac
    done
  rc=${PIPESTATUS[1]}
  [ "$rc" != 255 ] || { say '══ ❌ تعذّر الوصولُ إلى خادم جدة، أو انقطع الاتّصال. أعد الأمر نفسَه: تكرارُه آمن ══'; exit 1; }
  return "$rc"
}
told() { sed -n "s/^$1 *//p" "$T/marks" | tail -n 1; }
NOW=''; SAVED=''   # أيعمل التحقّقُ الآن؟ وما حالُ المفتاح المحفوظ؟ كما قاله الخادم
stuck() {   # يعمل ولا رسالةَ تخرج = لا متجرَ جديدٌ يستطيع التسجيل: يُقال، ومعه مخرجُه
  case "$1.$2" in on.none | on.rejected | on.empty) say "   ⚠️ لا رسالةَ تصل الآن، فلا متجرَ جديدٌ يستطيع التسجيل. لإيقاف التحقّق حتى يُصلح: ${MINE} --off" ;; esac
}
fail() {
  [ -z "${1:-}" ] || say "   ❌ $1"
  s=$(told state); s=${s:-$NOW}
  stuck "$s" "$SAVED"
  case "$s" in
    on) say '══ ❌ لم يكتمل. التحقّقُ من جوّال التاجر يعمل كما كان قبل هذا الأمر ══' ;;
    off) say '══ ❌ لم يكتمل. التحقّقُ مطفأ، والتسجيلُ وتغييرُ الجوّال يعملان بلا رسالة ══' ;;
    *) say '══ ❌ لم يكتمل. أعد الأمر نفسَه: تكرارُه آمن ══' ;;
  esac
  exit 1
}
# رصيدٌ لم يصلنا رقمُه ليس صفراً: يمضي، والإرسالُ يقول ما عنده
funded() { case "$BALANCE" in '' | *[1-9]*) ;; *) SAVED=empty; fail 'الرصيدُ صفر. اشحنه من portal.authentica.sa ثمّ أعد الأمر نفسَه.' ;; esac; }
latin() { sed 's/٠/0/g; s/١/1/g; s/٢/2/g; s/٣/3/g; s/٤/4/g; s/٥/5/g; s/٦/6/g; s/٧/7/g; s/٨/8/g; s/٩/9/g' | tr -cd "$1"; }

if [ "$MODE" = status ]; then
  say '══ التحقّقُ من جوّال التاجر ══'
  server status || exit 1
  stuck "$(told state)" "$(told key)"
  exit 0
fi
if [ "$MODE" = off ]; then
  server off || fail
  if [ "$(told was)" = off ]; then say '══ ✅ كان مطفأً أصلاً. لم يتغيّر شيء ══'; else say '══ ✅ أُطفئ. التسجيلُ وتغييرُ الجوّال يعملان بلا رسالة، والمفتاحُ باقٍ على الخادم ══'; fi
  exit 0
fi

{ exec 4< "${TAKI_TTY:-/dev/tty}"; } 2>/dev/null || { say '❌ شغّل الأمرَ من نافذة Terminal: يحتاج أن يسألك. لم يتغيّر شيء.'; exit 1; }
TTY=$(stty -g <&4 2>/dev/null) || TTY=''
say '══ التحقّقُ من جوّال التاجر برسالةٍ نصّية ══'
say '① الخادم'
server prepare || fail

say '② مفتاحُ Authentica'
NOW=$(told now); SAVED=$(told key); STATE=$SAVED; BALANCE=$(told balance)
case "$STATE" in
  works)
    say "   ✅ محفوظٌ ويعمل${BALANCE:+ · الرصيد ${BALANCE}}"
    say '   لإبقائه اضغط Enter. ولتبديله اكتب 1 ثمّ اضغط Enter:'
    read -r a <&4 || a=''
    [ "$(printf %s "$a" | latin 0-9)" = 1 ] && STATE=ask
    ;;
  rejected) say '   ⚠️ المفتاحُ المحفوظ يرفضه Authentica الآن: نحتاج مفتاحاً جديداً.'; STATE=ask ;;
  none) STATE=ask ;;
  *) fail 'لم يُجب Authentica. أعد الأمر نفسَه بعد دقائق.' ;;
esac
if [ "$STATE" = works ] && [ "$NOW" = on ]; then
  funded
  say '══ ✅ يعمل من قبل، ولم يتغيّر شيء ══'
  exit 0
fi
tries=0
while [ "$STATE" != works ]; do
  tries=$((tries + 1))
  [ $tries -le 3 ] || fail 'لم يصلنا مفتاحٌ مقبول. أنشئ مفتاحاً في portal.authentica.sa/applications ثمّ أعد الأمر نفسَه.'
  say '   انسخ المفتاح (API key) من portal.authentica.sa/applications ثمّ الصقه هنا واضغط Enter. لن ترى ما تلصقه، وهذا طبيعيّ:'
  KEY=''
  read -rs KEY <&4 || fail 'أُغلقت النافذةُ قبل كتابة المفتاح. أعد الأمر نفسَه.'
  KEY=$(printf %s "$KEY" | tr -d '[:space:]')
  case "$KEY" in *[!A-Za-z0-9\$./_=+:@~-]*) KEY='' ;; esac
  [ ${#KEY} -ge 20 ] && [ ${#KEY} -le 300 ] || { say '   ⚠️ هذا ليس مفتاحاً كاملاً. انسخه من جديد.'; KEY=''; continue; }
  if server key; then
    STATE=works; SAVED=works; BALANCE=$(told balance); NOW=off
    [ -z "$BALANCE" ] || say "   الرصيد: ${BALANCE}"
  elif [ "$(told key)" != rejected ]; then
    fail
  fi
done
KEY=''
funded

say '③ رسالةُ تجربة'
tries=0
while :; do
  tries=$((tries + 1))
  [ $tries -le 4 ] || fail 'لم يصلنا رقمُ جوالٍ صحيح. أعد الأمر نفسَه واكتبه مثل 0512345678.'
  if [ -z "$PHONE" ]; then
    say '   اكتب رقم جوالك أنت (05…) ثمّ اضغط Enter. تصلك رسالةٌ واحدة:'
    read -r a <&4 || fail 'أُغلقت النافذةُ قبل كتابة الرقم. أعد الأمر نفسَه.'
    PHONE=$(printf %s "$a" | latin 0-9)
    case "$PHONE" in 05???????? | 5???????? | 9665???????? | 009665????????) ;; *) say '   ⚠️ هذا ليس جوالاً سعوديّاً.'; PHONE=''; continue ;; esac
  fi
  server send || fail
  [ "$(told sent)" = no ] || break
  [ "$(told phone)" != bad ] || { say '   ⚠️ هذا ليس جوالاً سعوديّاً.'; PHONE=''; continue; }
  w=$(told wait)
  case "$w" in '' | *[!0-9]*) w=60 ;; esac
  [ "$w" -le 60 ] || fail "بلغنا حدَّ الرسائل في الساعة. أعد الأمر نفسَه بعد قليل (الدقائقُ الباقية: $(((w + 59) / 60)))."
  say "   ⏳ أُرسل رمزٌ قبل قليل. لا تكتب شيئاً: يُرسل غيرُه وحده (الثواني الباقية: ${w})…"
  sleep "$w"
done
[ "$(told sent)" = yes ] && say '   ✅ قبلها Authentica' || say '   ⚠️ لم يُجب Authentica في الوقت. قد تصلك الرسالة.'

tries=0
while :; do
  tries=$((tries + 1))
  [ $tries -le 5 ] || fail 'لم يصحّ الرمز. أعد الأمر نفسَه: يصلك رمزٌ جديد.'
  say '   اكتب الرمز الذي وصلك ثمّ اضغط Enter. وإن انتظرتَ ولم يصل شيءٌ فاضغط Enter وحده:'
  read -r a <&4 || fail 'أُغلقت النافذةُ قبل كتابة الرمز. أعد الأمر نفسَه.'
  CODE=$(printf %s "$a" | latin 0-9)
  [ -n "$CODE" ] || fail 'لم تصل الرسالة. تأكّد من الرقم ومن الرسائل المحجوبة، ثمّ أعد الأمر نفسَه — وإن تكرّر فأرسل هذا الناتجَ كما هو.'
  [ ${#CODE} = 6 ] || { say '   ⚠️ الرمزُ ستّةُ أرقام.'; continue; }
  server verify || fail
  case "$(told code)" in
    right) break ;;
    wrong) say '   ⚠️ الرمزُ غير صحيح. راجع الرسالة.' ;;
    *) fail 'انتهى هذا الرمز. أعد الأمر نفسَه: يصلك رمزٌ جديد.' ;;
  esac
done
say '   ✅ الرمزُ صحيح'

say '④ التشغيل'
server on || fail
say '   ✅ يعمل الآن: كلُّ متجرٍ جديد، وكلُّ تاجرٍ يغيّر جوّاله، يصله رمز'
say "══ ✅ اكتمل. لمعرفة الرصيد: ${MINE} --status · وللإطفاء: ${MINE} --off ══"
exit 0
}
