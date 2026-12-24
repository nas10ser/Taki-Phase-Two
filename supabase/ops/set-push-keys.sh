#!/bin/bash
# ══════════════════════════════════════════════════════════════════════════════
# TAKI — مفتاحا إشعارات التطبيقين (أبل · جوجل): من ماك ناصر إلى خزنة خادم جدة
#
# متى: مرّةً بعد إنشاء المفتاح (خطواتُه في store/README.md § «إشعاراتُ التطبيقين») وبعد كلّ تبديلٍ له —
#      وبعد نشر v17.40 على جدة. والأمرُ (بصمةُ الكوميت لا اسمُ الفرع):
#   curl -fsSL https://raw.githubusercontent.com/nas10ser/Taki-Phase-Two/<البصمة>/supabase/ops/set-push-keys.sh -o ~/taki-set-push-keys.sh && bash ~/taki-set-push-keys.sh
#
# الماك  : يجد ملفَّ المفتاح ويسأل أبل عنه قبل أن يغادر الجهاز — فعند ناصر ملفٌّ آخر بالاسم نفسِه (AuthKey_*.p8)
#          لرفع التطبيق إلى المتجر، ولا يُرسل إلى الخادم.
# الخادم : يحفظ ما قُبل في الخزنة ويقرؤه بعدها، ثمّ يسأل أبل وجوجل من دالّة الإشعارات نفسِها (القاعدة ⇐ الدالّة ⇐
#          أبل)، ويشغّل في `platform_settings.native_push` ما أجابت عنه «ok» وحده. ولا يُطفئ منصّةً تعمل.
#
# 🔇 لا يُطبع مفتاحٌ ولا يمرّ في سطر أمر: الملفُّ يقرؤه openssl باسمه، وما يُرسل يعبر stdin، ولا يُكتب على قرص الخادم.
# 🔁 آمنٌ للتكرار. والخروجُ 0 إن لم يُرفض شيء.
# 🪤 جزءُ الماك يعمل بـbash 3.2 وLibreSSL (ما في macOS) وجُرّب بهما. والكلُّ بين قوسين: bash يقرأ الملفَّ وهو ينفّذه،
#    ولصقُ الأمر ثانيةً يكتب فوقه.
# ══════════════════════════════════════════════════════════════════════════════
{
set -u
export LC_ALL=C
umask 077

APP='net.takisa.app'
SSH_HOST='ubuntu@207.127.99.122'
SSH_KEY="$HOME/.ssh/taki_jeddah2"
KEYS_DIR="$HOME/Desktop/TAKI/محلّي/مفاتيح"

say() { printf '%s\n' "$*"; }
stop() { say "❌ $*"; say '══ ❌ لم يتغيّر شيءٌ على الخادم. أرسل هذا الناتجَ كما هو ══'; exit 1; }

# ما يطابق النمطَ في «التنزيلات» وسطح المكتب ومجلّد المفاتيح — الأحدثُ أوّلاً
newest() { ls -t "$HOME/Downloads"/$1 "$HOME/Desktop"/$1 "$KEYS_DIR"/$1 2>/dev/null; }

b64url() { openssl base64 -A | tr '+/' '-_' | tr -d '='; }

# توقيعُ ES256 يخرج من openssl بترميز DER، والمعيارُ (RFC 7518 § 3.4) رقمان متلاصقان كلٌّ منهما ٣٢ بايتاً
es256() {
  hex=$(openssl dgst -sha256 -binary -sign "$1" 2>/dev/null | openssl asn1parse -inform DER 2>/dev/null |
    sed -n 's/.*INTEGER *://p' | while read -r n; do printf '%64s' "$n"; done | tr ' ' 0)
  [ ${#hex} = 128 ] && printf "$(printf %s "$hex" | sed 's/../\\x&/g')"
}

# سببُ أبل كما تكتبه. الجهازُ وهميّ (٦٤ صفراً) فلا يصل أحداً شيء، و`BadDeviceToken` يعني أن المفتاحَ نفسَه قُبل
ask_apple() {
  jwt="$(printf '{"alg":"ES256","kid":"%s"}' "$2" | b64url).$(printf '{"iss":"%s","iat":%s}' "$3" "$(date +%s)" | b64url)"
  sig=$(printf %s "$jwt" | es256 "$1" | b64url)
  [ -n "$sig" ] || { say UNREADABLE; return; }
  printf 'header = "authorization: bearer %s.%s"\n' "$jwt" "$sig" |
    curl -sS --http2 -m 20 -K - -H "apns-topic: $APP" -H 'apns-push-type: alert' -d '{"aps":{"alert":"TAKI"}}' \
      "https://api.push.apple.com/3/device/$(printf '%064d' 0)" 2>/dev/null |
    sed -n 's/.*"reason" *: *"\([A-Za-z]*\)".*/\1/p'
}

# رقمُ الفريق ممّا على الجهاز: ملفُّ تزويد التطبيق، ثمّ اسمُ شهادة النشر «Apple Distribution: … (الرقم)»
team_ids() {
  {
    newest '*.mobileprovision' | while IFS= read -r p; do
      grep -a -A2 '<key>TeamIdentifier</key>' "$p" | sed -n 's/.*<string>\([A-Z0-9]\{10\}\)<.*/\1/p'
    done
    security find-certificate -a -c 'Apple Distribution' 2>/dev/null | sed -n 's/.*<blob>=.*(\([A-Z0-9]\{10\}\))".*/\1/p'
  } | sort -u
}

P8=''; KEY_ID=''; TEAM=''; WHY=''
# أوّلُ مفتاحٍ تقبله أبل مع أحد أرقام الفرق في $1
find_apple_key() {
  seen=' '
  while IFS= read -r f; do
    id=${f##*/AuthKey_}
    id=${id%%[!A-Z0-9]*}
    [ ${#id} = 10 ] || continue
    case "$seen" in *" $id "*) continue ;; esac
    seen="${seen}${id} "
    for t in $1; do
      why=$(ask_apple "$f" "$id" "$t")
      case "$why" in
        BadDeviceToken) P8=$f; KEY_ID=$id; TEAM=$t; return 0 ;;
        '') stop 'لم تُجب أبل — تحقّق من اتّصال الماك بالإنترنت ثمّ أعد الأمر نفسَه.' ;;
      esac
      say "   ملفُّ AuthKey_…${id#??????}.p8 ليس هو (قالت أبل: ${why})"
      # المفتاحُ الصحيحُ من بيئةٍ أخرى سببُه معروف؛ وغيرُه قد يكون ملفّاً لا يخصّ الإشعارات أصلاً
      [ "$why" = BadEnvironmentKeyIdInToken ] && WHY=SANDBOX
    done
  done <<EOF
$(newest 'AuthKey_*.p8')
EOF
  return 1
}

say '══ مفتاحا إشعارات التطبيقين ══'
if [ -n "$(newest 'AuthKey_*.p8')" ]; then
  find_apple_key "$(team_ids)" || {
    if [ -z "$WHY" ]; then
      say 'اكتب Team ID ثمّ اضغط Enter (عشرةُ حروفٍ وأرقام — في developer.apple.com/account اضغط Membership details):'
      t=''
      read -r t < /dev/tty 2>/dev/null
      t=$(printf %s "$t" | tr -cd 'A-Za-z0-9' | tr '[:lower:]' '[:upper:]')
      [ ${#t} = 10 ] || stop 'لم أفهم Team ID: عشرةُ حروفٍ وأرقامٍ لاتينيّة. أعد الأمر نفسَه واكتبه.'
      find_apple_key "$t"
    fi
  }
  [ -n "$P8" ] || {
    [ "$WHY" = SANDBOX ] && stop 'المفتاحُ للتجربة (Sandbox) والتطبيقُ يحتاج مفتاح الإنتاج: أنشئ مفتاحاً آخر واختر Production، نزّله، ثمّ أعد الأمر نفسَه.'
    stop 'لا مفتاحَ هنا تقبله أبل للإشعارات. تأكّد أنك نزّلت المفتاح الذي اخترت له Apple Push Notifications service، ثمّ أعد الأمر نفسَه.'
  }
  say "✅ مفتاحُ أبل: قبلته أبل (ملفُّ AuthKey_…${KEY_ID#??????}.p8)"
  # أبل لا تُنزّله إلّا مرّةً: نسخةٌ في مجلّد المفاتيح
  [ -d "$KEYS_DIR" ] && [ ! -e "$KEYS_DIR/${P8##*/}" ] && cp "$P8" "$KEYS_DIR/" && chmod 600 "$KEYS_DIR/${P8##*/}" &&
    say '✅ حُفظت نسخةٌ منه في مجلّد «مفاتيح» (أبل لا تُنزّله إلّا مرّةً واحدة)'
fi
FCM=$(newest '*firebase-adminsdk*.json' | while IFS= read -r f; do
  grep -q '"private_key": *"-----BEGIN' "$f" && { printf %s "$f"; break; }
done)
[ -n "$FCM" ] && say "✅ مفتاحُ جوجل (أندرويد): وُجد"
[ -n "$P8$FCM" ] || stop 'لم أجد ملفَّ المفتاح (AuthKey_….p8) في «التنزيلات» ولا سطح المكتب ولا مجلّد المفاتيح. وإن سألك الماك أن تسمح لـTerminal بقراءة مجلّدٍ فاضغط «السماح»، ثمّ أعد الأمر نفسَه.'

remote() {
  cat <<'REMOTE'
main() {
  set -u
  export LC_ALL=C.UTF-8
  # خطأُ psql قد يحمل قيمةَ السطر الذي أخطأ فيه ⇒ لا يُطبع
  sql() { sudo -n docker exec -i supabase-db psql -U supabase_admin -d postgres -X -q -At -v ON_ERROR_STOP=1 "$@" 2>/dev/null; }
  end() { echo "$1"; echo "══ ❌ $2 أرسل هذا الناتجَ كما هو ══"; exit 1; }

  case "$(sql -c "SELECT to_regprocedure('public.device_push_claim(text,text,text)') IS NOT NULL" < /dev/null)" in
    t) ;;
    f) end '❌ الخادم: تحديثُ v17.40 لم يصله بعد' 'لم يتغيّر شيء. شغّل أمرَ نشر v17.40 أوّلاً ثمّ أعد هذا.' ;;
    *) end '❌ الخادم: قاعدةُ البيانات لم تُجب' 'لم يتغيّر شيء.' ;;
  esac

  saved=$({
    cat <<'SQL'
\o /dev/null
SET log_statement = 'none'; SET log_min_duration_statement = -1; SET log_min_error_statement = 'panic'; SET log_min_messages = 'panic';
BEGIN;
CREATE TEMP TABLE k (name text PRIMARY KEY, value text NOT NULL) ON COMMIT DROP;
COPY k FROM STDIN;
SQL
    [ -z "$P8" ] || printf 'apns_key_p8\t%s\napns_key_id\t%s\napns_team_id\t%s\n' "$P8" "$KEY_ID" "$TEAM"
    [ -z "$FCM" ] || printf 'fcm_service_account\t%s\n' "$FCM"
    cat <<'SQL'
\.
UPDATE k SET value = convert_from(decode(value, 'base64'), 'UTF8') WHERE name IN ('apns_key_p8', 'fcm_service_account');
SELECT vault.update_secret(s.id, k.value) FROM k JOIN vault.secrets s ON s.name = 'app_secret:' || k.name;
SELECT vault.create_secret(k.value, 'app_secret:' || k.name) FROM k
 WHERE NOT EXISTS (SELECT 1 FROM vault.secrets s WHERE s.name = 'app_secret:' || k.name);
\o
SELECT bool_and(a.value IS NOT DISTINCT FROM k.value) FROM k LEFT JOIN public.app_secrets a ON a.key = k.name;
COMMIT;
SQL
  } | sql)
  [ "$saved" = t ] || end '❌ الخزنة: تعذّر حفظُ المفتاح' 'لم تُشغَّل الإشعارات.'
  echo '✅ الخزنة: حُفظ وقُرئ'

  # الطريقُ الذي تسلكه الإشعاراتُ نفسُها: القاعدة ⇐ الدالّة ⇐ أبل وجوجل
  id=$(sql -c "SELECT net.http_post(
      url := (SELECT value FROM public.app_secrets WHERE key = 'push_url'),
      headers := jsonb_build_object('Content-Type', 'application/json',
        'x-push-secret', (SELECT value FROM public.app_secrets WHERE key = 'push_shared_secret')),
      body := '{\"check\":true}'::jsonb, timeout_milliseconds := 15000)" < /dev/null)
  case "$id" in '' | *[!0-9]*) end '❌ دالّةُ الإشعارات: تعذّر سؤالُها' 'لم تُشغَّل الإشعارات.' ;; esac
  answer=''
  for _ in $(seq 1 25); do
    sleep 1
    answer=$(sql -c "SELECT coalesce(status_code::text, 'بلا ردّ') || ' ' || coalesce(content, error_msg, '') FROM net._http_response WHERE id = $id" < /dev/null)
    [ -z "$answer" ] || break
  done
  ios=$(printf %s "$answer" | sed -n 's/^200 .*"ios":"\([^"]*\)".*/\1/p')
  android=$(printf %s "$answer" | sed -n 's/^200 .*"android":"\([^"]*\)".*/\1/p')
  [ -n "$ios" ] && [ -n "$android" ] || end "❌ دالّةُ الإشعارات أجابت: ${answer:-لا شيء}" 'لم تُشغَّل الإشعارات.'

  on=''
  [ "$ios" = ok ] && on='"ios":true'
  [ "$android" = ok ] && on="${on:+${on},}\"android\":true"
  if [ -n "$on" ]; then
    now=$(sql -c "INSERT INTO public.platform_settings AS p (key, value, description)
      VALUES ('native_push', '{$on}'::jsonb, 'إشعاراتُ تطبيقَي المتجرين: منصّةٌ قبلت أبل أو جوجل مفتاحَها (supabase/ops/set-push-keys.sh)')
      ON CONFLICT (key) DO UPDATE SET value = p.value || excluded.value, updated_at = now()
      RETURNING value @> '{$on}'::jsonb" < /dev/null)
    [ "$now" = t ] || end '❌ التشغيل: تعذّرت كتابةُ الإعداد' 'المفتاحُ محفوظٌ ومقبول، والإشعاراتُ لم تُشغَّل.'
  fi

  bad=0
  tell() {
    case "$2" in
      ok) echo "✅ $1: المفتاحُ مقبولٌ من الخادم نفسِه، وشُغّلت إشعاراتُه" ;;
      NO_KEY) echo "➖ $1: لا مفتاحَ له بعد" ;;
      *) echo "❌ $1: لم يُقبل المفتاحُ من الخادم (${2})"; bad=1 ;;
    esac
  }
  tell 'تطبيقُ آيفون' "$ios"
  tell 'تطبيقُ أندرويد' "$android"
  [ "$bad" = 0 ] || end '' 'لم يكتمل.'
  echo '══ ✅ اكتمل: الخادمُ جاهزٌ لإشعارات التطبيق — تصل الجوّالَ من أوّل نسخةٍ للتطبيق تحمل v17.40 ══'
}
main
exit $?
REMOTE
}

{
  printf "P8='%s'\nKEY_ID='%s'\nTEAM='%s'\n" "$([ -z "$P8" ] || openssl base64 -A < "$P8")" "$KEY_ID" "$TEAM"
  printf "FCM='%s'\n" "$([ -z "$FCM" ] || openssl base64 -A < "$FCM")"
  remote
} | ssh -T -i "$SSH_KEY" -o BatchMode=yes -o ConnectTimeout=20 "$SSH_HOST" 'bash -s'
rc=$?
[ $rc = 255 ] && say '══ ❌ تعذّر الوصولُ إلى خادم جدة، أو انقطع الاتّصال. أعد الأمر نفسَه — تكرارُه آمن ══'
exit $rc
}
