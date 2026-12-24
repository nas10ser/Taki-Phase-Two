#!/bin/bash
# ═══════════════════════════════════════════════════════════════════════════
# TAKI — تبديلُ مفتاح تشفير النسخ الاحتياطية الخارجيّة (خادم جدة + ملفّ ماك ناصر)
#
# 🔴 لماذا: ورقةُ المفتاح (PDF) بقيت في المستودع العامّ خمسةَ أسابيع. حذفُها لا يمحو
#   تاريخاً عامّاً، فالمفتاحُ القديم منشورٌ إلى الأبد — والعلاجُ الوحيد تبديلُه.
#
# ما يفعله (وكلُّ كتابةٍ تُثبَت بقراءةٍ بعدها · ولا يُحذف أيُّ كائنٍ من مستودع النسخ):
#   الماك  : يفحص مفتاحَ الدخول وملفَّ المفاتيح (600) ورابطَ القراءة، ويجرّب تبديلَ سطر
#            المفتاح على نسخةٍ مؤقّتة بمفتاحٍ وهميّ **قبل** أن يمسّ الخادم.
#   الخادم : يكتشف سكربتَي النسخ من مؤقّتَي systemd ويرفض إن لم يذكرا ملفَّ المفتاح ·
#            يفكّ بالمفتاح الحاليّ أحدثَ نسخةٍ رُفعت به ويتأكّد أن مفتاحاً خاطئاً يُرفَض · يولّد
#            مفتاحاً جديداً في ملفٍّ 600 · يحفظ القديمَ بملفٍّ مؤرَّخ · يبدّل ذرّياً · يشغّل
#            نسخةَ الساعة · يُثبت أن الكائنَ المرفوع يُفكّ بالجديد **ولا** يُفكّ بالقديم ·
#            وعند **أيّ** فشلٍ يُعيد القديم ويُثبت الإعادة.
#   الماك  : ينقل المفتاحَ الجديد إلى ملفّ المفاتيح **بلا طباعة**، ويُبقي نسخةً مؤرَّخةً
#            منه، ويُثبت بقارئ KEYREAD نفسِه أن الملفَّ يطابق الخادم.
#
# 🔇 لا يُطبع سرٌّ: المفتاحُ يُولَّد داخل ملفٍّ على الخادم ويعبر إلى الماك في متغيّر.
#   رابطُ القراءة يعبر عبر stdin (لا في سطر أمر) ولا يُكتب على قرص الخادم.
# 🔁 آمنٌ للتكرار: الحالةُ تُقرأ من الخادم في كلّ تشغيل (سجلٌّ بلا أسرار بجوار المفتاح)؛
#   تشغيلٌ ثانٍ بعد النجاح لا يبدّل شيئاً، وتشغيلٌ بعد انقطاعٍ يُكمل من حيث توقّف.
#
# الاستعمال (على ماك ناصر) — الخروجُ 0 إن كان كلُّ صفٍّ ✅، وغيرُ صفرٍ إن ظهر ❌:
#   bash rotate-backup-key.sh --check   ← فحصٌ كامل بلا أيّ تغيير (يُشغَّل أوّلاً)
#   bash rotate-backup-key.sh           ← التبديل
#   bash rotate-backup-key.sh --again   ← تبديلٌ جديد بعد تبديلٍ ناجح (طلبٌ صريح)
#   bash rotate-backup-key.sh --print-remote  ← يطبع الجزءَ الخادميَّ (للاختبار)
#
# 🪤 الجزءُ الأوّل يعمل بـbash 3.2 على macOS فكُتب بصيغةٍ يفهمها كلُّ صدَف (لا مصفوفات ·
#   لا `[[` · لا `${x:0:8}`) واختُبر بـbash وdash وbusybox ash. والجزءُ الخادميّ نصٌّ
#   داخل heredoc مقتبَس يُرسل كما هو إلى `sudo -n bash -s`.
# الاختبار: bash scripts/test-rotate-backup-key.sh   (و --mutations للكسرات المتعمَّدة)
# ═══════════════════════════════════════════════════════════════════════════
set -u
export LC_ALL=C
umask 077

SERVER_NAME='جدة'
SSH_HOST='ubuntu@207.127.99.122'
SSH_KEY="$HOME/.ssh/taki_jeddah2"
KEYS_FILE="$HOME/Desktop/TAKI/محلّي/مفاتيح/TAKI-مفتاح-النسخ-الاحتياطي.txt"
PAR_FILE="$HOME/.taki_backup_list_par"
# سجلٌّ محلّيٌّ بلا أسرار (بصمتان وتاريخ): يقول متى بُدّل المفتاح وبأيّ بصمة. لا يقرؤه
# verify-backup-key.sh ولا escrow-backup-key.sh: كلاهما يقارن بالبصمة المثبّتة فيه (SERVER_FP)،
# فيرفضان المفتاحَ الجديد إلى أن تُحدَّث تلك البصمةُ في المستودع — وآخرُ الجدول يقول ذلك.
NOTE_FILE="$HOME/.taki_backup_key_rotation"

NL='
'
MODE_CHECK=0
FORCE=0
BAD=0
ROWS=''
TAIL=''
TITLE='النتيجة'
SRV_ID=''
TMPD=''
KTMP=''
NEWKEY=''
PAR=''
MAC_FP=''
PROBE=''
WHY=''
MAC_WHY=''
ROT_WHY=''
ROT_RC=0
BACKUP_COPY=''
P_HOST=''; P_NOW=''; P_KEY_OK=''; P_LIVE=''; P_J=''; P_J_STAMP=''; P_J_OLD=''; P_J_NEW=''
P_J_OLD_FILE=''; P_J_OLD_OK=''; P_J_COUNT=''; P_J_COUNT_H=''; P_J_OBJ=''; P_J_AT=''

say() { printf '%s\n' "$*"; }
row() { ROWS="${ROWS}$1${NL}"; }
row_ok() { row "✅ $1"; }
row_bad() { row "❌ $1"; BAD=$((BAD + 1)); }
row_info() { row "ℹ️  $1"; }
short() { printf '%.8s' "$1"; }

is_fp() {
  case "$1" in '' | *[!0-9a-f]*) return 1 ;; esac
  [ "${#1}" -eq 64 ]
}

sha256_stdin() {
  if command -v shasum >/dev/null 2>&1; then shasum -a 256; else sha256sum; fi | cut -d' ' -f1
}

# صلاحيّاتُ الملفّ كما يطبعها `ls` (مثل -rw-------): محمولةٌ بين BSD وGNU، و`stat` ليس كذلك.
mode_str() { ls -ld "$1" 2>/dev/null | cut -c1-10; }

# ٦٤ محرفاً ستّ‑عشريّاً عشوائيّاً — لمفاتيح التجربة الوهميّة وحدها (المفتاحُ الحقيقيُّ يُولَّد على الخادم).
rand_hex64() { head -c 32 /dev/urandom | od -An -v -tx1 | tr -cd '0-9a-f'; }

# 🪤 القارئُ هو **سطرُ awk نفسُه** الذي في كتلة KEYREAD بـescrow-backup-key.sh
#   وverify-backup-key.sh (والاختبارُ يقارن الثلاثةَ حرفياً). ومخرَجُه لا يذهب
#   إلّا إلى أنبوب: الدالّتان التاليتان تُخرجان بصمةً وطولاً، لا المفتاح.
read_key() { awk '/^المفتاح:/{getline; gsub(/[[:space:]]/,""); print; exit}' "$1"; }
key_fp_file() { read_key "$1" | tr -d '\n' | sha256_stdin; }
key_len_file() { read_key "$1" | tr -d '\n' | wc -c | tr -d ' '; }

kv() { printf '%s\n' "$PROBE" | awk -v k="TAKI:$1=" 'index($0, k) == 1 { print substr($0, length(k) + 1); exit }'; }

# ── الجدولُ الأخير: أوّلُ سطرٍ فيه اسمُ الخادم، والخروجُ غيرُ صفرٍ إن ظهر ❌ ──
finish() {
  say ""
  say "══════════════════════════════════════════════════════════════════"
  say "الخادم: ${SERVER_NAME} · ${SSH_HOST}${SRV_ID}"
  say "تبديلُ مفتاح النسخ الاحتياطية — ${TITLE}"
  say "──────────────────────────────────────────────────────────────────"
  printf '%s' "$ROWS"
  say "──────────────────────────────────────────────────────────────────"
  printf '%s' "$TAIL"
  if [ "$BAD" -eq 0 ]; then
    say "الخلاصة: ✅ كلُّ البنود خضراء."
    exit 0
  fi
  say "الخلاصة: ❌ لم يكتمل (بنودٌ حمراء: ${BAD}) — انسخ هذا الناتجَ كلَّه وأرسله."
  exit 1
}

# ── الإرسالُ إلى الخادم: الجزءُ الخادميُّ ومعاملاتُه كلُّها عبر stdin ──
remote() {
  {
    printf 'TAKI_MODE=%s\n' "$1"
    printf "TAKI_EXPECT_FP='%s'\n" "$MAC_FP"
    printf "TAKI_FORCE='%s'\n" "$FORCE"
    case "$1" in check | rotate) printf "TAKI_PAR='%s'\n" "$PAR" ;; esac
    emit_remote
  } | ssh -o ConnectTimeout=25 -o ServerAliveInterval=15 -o ServerAliveCountMax=8 \
    -i "$SSH_KEY" "$SSH_HOST" 'sudo -n bash -s'
}

probe() {
  local prc
  PROBE=$(remote probe)
  prc=$?
  if [ "$prc" -ne 0 ] || [ "$(kv end)" != 1 ]; then
    if [ "$prc" -eq 255 ]; then WHY="تعذّر الاتصالُ بالخادم (ssh أعاد 255) — شبكةٌ مقطوعة أو الخادمُ لا يُجيب"
    else WHY="الخادمُ لم يُجب كما يُنتظر (الرمز ${prc}) — قد يكون sudo يطلب كلمةَ مرور"; fi
    return 1
  fi
  P_HOST=$(kv host); P_NOW=$(kv now); P_KEY_OK=$(kv key_ok); P_LIVE=$(kv live_fp); P_J=$(kv journal)
  P_J_STAMP=$(kv j_stamp); P_J_OLD=$(kv j_old_fp); P_J_NEW=$(kv j_new_fp)
  P_J_OLD_FILE=$(kv j_old_file); P_J_OLD_OK=$(kv j_old_file_ok)
  P_J_COUNT=$(kv j_count_before); P_J_COUNT_H=$(kv j_count_hourly); P_J_OBJ=$(kv j_object); P_J_AT=$(kv j_proved_at)
  WHY="ردُّ الخادم غيرُ مفهوم"
  case "$P_HOST" in *[!A-Za-z0-9._-]*) return 1 ;; esac
  case "$P_NOW" in *[!0-9T:+-]*) return 1 ;; esac
  case "$P_KEY_OK" in
    yes) is_fp "$P_LIVE" || return 1 ;;
    no) ;;
    *) return 1 ;;
  esac
  case "$P_J" in
    none | invalid) ;;
    started | proved)
      is_fp "$P_J_OLD" && is_fp "$P_J_NEW" || return 1
      case "$P_J_STAMP" in '' | *[!0-9-]*) return 1 ;; esac
      case "$P_J_OLD_FILE" in '' | *[!A-Za-z0-9._/-]*) return 1 ;; esac
      case "$P_J_COUNT" in *[!0-9]*) return 1 ;; esac
      case "$P_J_COUNT_H" in *[!0-9]*) return 1 ;; esac
      case "$P_J_OBJ" in *[!A-Za-z0-9._/-]*) return 1 ;; esac
      case "$P_J_AT" in *[!0-9T:+-]*) return 1 ;; esac
      ;;
    *) return 1 ;;
  esac
  SRV_ID=" · اسمُه عند نفسه: ${P_HOST} · ساعتُه: ${P_NOW}"
  WHY=''
  return 0
}

# يطبع محتوى الملفّ $1 وقد حلّ $NEWKEY محلَّ السطر الذي يلي «المفتاح:».
# المفتاحُ يدخل awk عبر stdin (السجلُّ الأوّل) — لا في سطر أمرٍ ولا في البيئة.
subst_key() {
  printf '%s\n' "$NEWKEY" | awk '
    NR == 1 { k = $0; next }
    hit != 1 && /^المفتاح:/ { print; if ((getline) > 0) { print k; hit = 1 }; next }
    { print }
    END { exit (hit == 1 ? 0 : 3) }' - "$1"
}

# ── يضع $NEWKEY في الملفّ $1 ويُثبت أن بصمتَه $2 ──
# ذرّياً: ملفٌّ مؤقّت في المجلّد نفسِه ثمّ mv. ولا يتغيّر في الملفّ إلّا سطرٌ واحدٌ بالضبط — يُعدّ.
write_key() {
  local f want tmp changed got
  f="$1"; want="$2"
  KTMP=$(mktemp "$f.tmp.XXXXXX") || { KTMP=''; WHY="تعذّر إنشاءُ ملفٍّ في مجلّد ملفّ المفاتيح (المجلّدُ لا يقبل الكتابة)"; return 1; }
  tmp=$KTMP
  subst_key "$f" > "$tmp" || { rm -f "$tmp"; WHY="لم أجد سطر «المفتاح:» وتحته سطرٌ أبدّله"; return 1; }
  got=$(key_fp_file "$tmp")
  [ "$got" = "$want" ] || { rm -f "$tmp"; WHY="الملفُّ المؤقّت لا يحمل المفتاحَ المطلوب (بصمتُه لا تطابق)"; return 1; }
  changed=$(awk 'NR == FNR { a[FNR] = $0; n = FNR; next }
    { if (($0 "") != (a[FNR] "")) d++ }
    END { if (FNR != n) d = -1; print d + 0 }' "$f" "$tmp")
  [ "$changed" = 1 ] || { rm -f "$tmp"; WHY="تغيّر في الملفّ غيرُ سطر المفتاح (عددُ الأسطر المختلفة: ${changed})"; return 1; }
  chmod 600 "$tmp" || { rm -f "$tmp"; WHY="تعذّر ضبطُ صلاحيّات الملفّ المؤقّت"; return 1; }
  mv -f "$tmp" "$f" || { rm -f "$tmp"; WHY="تعذّر استبدالُ ملفّ المفاتيح (الملفُّ أو مجلّدُه لا يقبل الكتابة)"; return 1; }
  got=$(key_fp_file "$f")
  [ "$got" = "$want" ] || { WHY="قرأتُ الملفَّ بعد الكتابة فلم يطابق المفتاحَ المطلوب"; return 1; }
  [ "$(mode_str "$f")" = "-rw-------" ] || { WHY="صلاحيّاتُ الملفّ بعد الكتابة ليست 600"; return 1; }
  return 0
}

preflight_mac() {
  local t m n
  for t in ssh awk cut tr wc ls cat mv cmp mktemp head od rm chmod; do
    command -v "$t" >/dev/null 2>&1 || { row_bad "أداةٌ لازمةٌ غيرُ موجودةٍ على هذا الجهاز: ${t}"; return 1; }
  done
  command -v shasum >/dev/null 2>&1 || command -v sha256sum >/dev/null 2>&1 || {
    row_bad "لا shasum ولا sha256sum على هذا الجهاز — لا أستطيع حسابَ بصمة"; return 1; }
  [ -f "$SSH_KEY" ] || { row_bad "مفتاحُ الدخول للخادم غيرُ موجود: ${SSH_KEY}"; return 1; }
  [ -f "$KEYS_FILE" ] || { row_bad "ملفُّ المفاتيح غيرُ موجود: ${KEYS_FILE}"; return 1; }
  m=$(mode_str "$KEYS_FILE")
  [ "$m" = "-rw-------" ] || {
    row_bad "صلاحيّاتُ ملفّ المفاتيح ${m} وليست 600 (-rw-------) — لا أعمل على ملفٍّ يقرؤه غيرُ صاحبه"; return 1; }
  n=$(key_len_file "$KEYS_FILE")
  [ "$n" != 0 ] || { row_bad "لم أجد سطر «المفتاح:» في ملفّ المفاتيح، أو لا شيءَ تحته"; return 1; }
  [ "$n" = 64 ] || { row_bad "المفتاحُ في ملفّ الماك ليس ٦٤ محرفاً (طولُه ${n})"; return 1; }
  MAC_FP=$(key_fp_file "$KEYS_FILE")
  is_fp "$MAC_FP" || { row_bad "تعذّر حسابُ بصمة المفتاح الذي في ملفّ الماك"; return 1; }
  [ -f "$PAR_FILE" ] || { row_bad "رابطُ قراءة مستودع النسخ مفقود: ${PAR_FILE}"; return 1; }
  PAR=$(tr -d '[:space:]' < "$PAR_FILE")
  case "$PAR" in
    https://*/p/*/n/*/b/*/o/) ;;
    *) row_bad "رابطُ القراءة ليس بالشكل المتوقَّع https://…/p/…/n/…/b/…/o/ (طولُه ${#PAR}) — لا أرسله"; return 1 ;;
  esac
  case "$PAR" in *[!A-Za-z0-9._~:/%=+,@-]*) row_bad "رابطُ القراءة يحمل محرفاً غيرَ متوقَّع — لا أرسله"; return 1 ;; esac
  row_ok "الماك: ملفُّ المفاتيح 600 · المفتاحُ ٦٤ محرفاً (بصمتُه $(short "$MAC_FP")…) · رابطُ القراءة حاضر (طولُه ${#PAR})"
  return 0
}

# تجربةٌ قبل أن يُمسّ الخادم: الدالّةُ نفسُها التي ستكتب الملفَّ الحقيقيّ، على هذا الجهاز
# وبصيغة ملفّه الفعليّة — لكنْ على نسخةٍ مؤقّتةٍ **حلّ فيها مفتاحٌ وهميٌّ محلَّ الحقيقيّ**
# (فلا يُكتب المفتاحُ الحقيقيُّ في أيّ ملفٍّ مؤقّت)، ثمّ يُبدَّل الوهميُّ بوهميٍّ ثانٍ.
rehearse() {
  local d fp
  d=$(mktemp -d "$TMPD/rehearse.XXXXXX") || { row_bad "تعذّر إنشاءُ مجلّدٍ مؤقّت للتجربة"; return 1; }
  NEWKEY=$(rand_hex64)
  fp=$(printf '%s' "$NEWKEY" | sha256_stdin)
  if [ "${#NEWKEY}" -ne 64 ] || ! is_fp "$fp"; then
    NEWKEY=''; row_bad "تعذّر توليدُ مفتاح التجربة الوهميّ على هذا الجهاز"; return 1
  fi
  if ! subst_key "$KEYS_FILE" > "$d/keys.txt" || [ "$(key_fp_file "$d/keys.txt")" != "$fp" ]; then
    NEWKEY=''; row_bad "تجربةُ التبديل: تعذّر تجهيزُ نسخةٍ مؤقّتة بمفتاحٍ وهميّ — لم يُمسَّ الخادمُ ولا الملفُّ الحقيقيّ"; return 1
  fi
  NEWKEY=$(rand_hex64)
  fp=$(printf '%s' "$NEWKEY" | sha256_stdin)
  if [ "${#NEWKEY}" -ne 64 ] || ! write_key "$d/keys.txt" "$fp"; then
    NEWKEY=''
    row_bad "تجربةُ تبديل سطر المفتاح على نسخةٍ مؤقّتة فشلت: ${WHY} — لم يُمسَّ الخادمُ ولا الملفُّ الحقيقيّ"
    return 1
  fi
  NEWKEY=''
  rm -rf "$d"
  row_ok "الماك: تجربةُ تبديل سطر المفتاح على نسخةٍ مؤقّتة (بمفتاحٍ وهميّ) نجحت: سطرٌ واحدٌ تغيّر والقارئُ قرأه"
  return 0
}

# هل يقبل مكانُ ملفّ المفاتيح الكتابة؟ يُسأل **قبل** أن يُبدَّل شيءٌ على الخادم.
#   light: إنشاءُ ملفٍّ مؤقّت بجواره ثمّ حذفُه (وضعُ الفحص: لا يُمسّ الملفُّ نفسُه).
#   full : وفوقه استبدالُ الملفّ بنسخةٍ **مطابقةٍ له حرفاً بحرف** — العمليّةُ نفسُها
#          (mv فوق الملفّ) التي ستكتب المفتاحَ الجديد، فملفٌّ مقفلٌ يُكشف هنا لا بعد التبديل.
writable_precheck() {
  local t
  KTMP=$(mktemp "$KEYS_FILE.tmp.XXXXXX") || {
    KTMP=''
    row_bad "مجلّدُ ملفّ المفاتيح لا يقبل الكتابة — فلن أبدّل المفتاحَ على الخادم ثمّ أعجز عن حفظه هنا. لم يُغيَّر شيء"
    return 1; }
  t=$KTMP
  if [ "$1" != full ]; then rm -f "$t"; return 0; fi
  if cat "$KEYS_FILE" > "$t" && cmp -s "$KEYS_FILE" "$t" && chmod 600 "$t" && mv -f "$t" "$KEYS_FILE"; then return 0; fi
  rm -f "$t"
  row_bad "ملفُّ المفاتيح لا يقبل الاستبدال (مقفلٌ أو بلا صلاحيّة كتابة) — فلن أبدّل المفتاحَ على الخادم ثمّ أعجز عن حفظه هنا. لم يُغيَّر شيء"
  return 1
}

note_write() {
  local t
  KTMP=$(mktemp "$NOTE_FILE.tmp.XXXXXX") || { KTMP=''; return 1; }
  t=$KTMP
  {
    printf '# TAKI: backup-key rotation record. No secret here: fingerprints and a date only.\n'
    printf 'rotated_at=%s\n' "$P_J_AT"
    printf 'old_fp=%s\n' "$P_J_OLD"
    printf 'new_fp=%s\n' "$P_J_NEW"
    printf 'mac_file=%s\n' "$1"
  } > "$t" || { rm -f "$t"; return 1; }
  mv -f "$t" "$NOTE_FILE" || { rm -f "$t"; return 1; }
  [ "$(awk -F= '$1 == "mac_file" { print $2; exit }' "$NOTE_FILE")" = "$1" ]
}

# نسخةٌ مؤقّتة تركها تشغيلٌ سابقٌ قُتل قبل أن ينظّف (kill -9 · انقطاعُ كهرباء): تحمل نسخةً من ملفّ
# المفاتيح ولا يمحوها خروجُ ذلك التشغيل لأنه لم يخرج. تُمحى هنا — في الفحص أيضاً: هي بقايا الأداة لا الملفّ.
sweep_stale() {
  local f
  for f in "$KEYS_FILE".tmp.?????? "$NOTE_FILE".tmp.??????; do
    if [ -f "$f" ]; then
      rm -f "$f" && say "   🧹 مُحيت نسخةٌ مؤقّتة تركها تشغيلٌ سابقٌ لم يكتمل: ${f}"
    fi
  done
}

# ينقل المفتاحَ المُثبَت من الخادم إلى ملفّ المفاتيح. لا يُطبع، ولا يُكتب إن لم تطابق بصمتُه.
mac_update() {
  local frc got
  MAC_WHY=''
  note_write pending || say "   ⚠️  تعذّرت كتابةُ سجلّ التبديل المحلّيّ (${NOTE_FILE}) — أُكمل."
  NEWKEY=$(remote fetch)
  frc=$?
  if [ "$frc" -ne 0 ]; then
    NEWKEY=''; MAC_WHY="تعذّر جلبُ المفتاح الجديد من الخادم (الرمز ${frc})"; return 1
  fi
  got=$(printf '%s' "$NEWKEY" | sha256_stdin)
  if [ "${#NEWKEY}" -ne 64 ] || [ "$got" != "$P_J_NEW" ]; then
    MAC_WHY="ما وصل من الخادم ليس المفتاحَ المُثبَت (طولُه ${#NEWKEY}، وبصمتُه لا تطابق) — لم أكتب شيئاً"
    NEWKEY=''; return 1
  fi
  BACKUP_COPY="$KEYS_FILE.before-rotation-$P_J_STAMP"
  if [ -e "$BACKUP_COPY" ]; then
    if [ "$(key_fp_file "$BACKUP_COPY")" != "$P_J_OLD" ]; then
      MAC_WHY="نسخةٌ سابقةٌ باسم النسخة المؤرَّخة موجودةٌ ولا تحمل المفتاحَ القديم: ${BACKUP_COPY}"
      NEWKEY=''; return 1
    fi
  else
    if ! cat "$KEYS_FILE" > "$BACKUP_COPY" || ! chmod 600 "$BACKUP_COPY" || ! cmp -s "$KEYS_FILE" "$BACKUP_COPY"; then
      rm -f "$BACKUP_COPY"
      MAC_WHY="تعذّر حفظُ نسخةٍ مؤرَّخة من ملفّ المفاتيح قبل تعديله (المجلّدُ لا يقبل الكتابة)"
      NEWKEY=''; return 1
    fi
  fi
  if ! write_key "$KEYS_FILE" "$P_J_NEW"; then
    MAC_WHY="$WHY"; NEWKEY=''; return 1
  fi
  NEWKEY=''
  note_write updated || say "   ⚠️  تعذّر تحديثُ سجلّ التبديل المحلّيّ (${NOTE_FILE})."
  return 0
}

# ── الصفوفُ الأخيرة: من قياسٍ جديدٍ للخادم وللملفّ، لا ممّا يُفترض أنه جرى ──
final_rows() {
  local m keypath
  if ! probe; then
    row_bad "تعذّر قياسُ الحالة النهائيّة للخادم: ${WHY}. أعِد لصقَ الأمر نفسِه — يقرأ الحالةَ ويُكمل"
    return
  fi
  m=$(key_fp_file "$KEYS_FILE")
  # طُلب تبديلٌ في هذا التشغيل ولم يقع، والطرفان على ما كانا عليه (ولو كان ذلك مفتاحَ تبديلٍ سابقٍ ناجح).
  if [ -n "$ROT_WHY" ] && [ "$P_KEY_OK" = yes ] && [ "$P_LIVE" = "$m" ] && [ "$m" = "$MAC_FP" ] &&
    { [ "$P_J" = none ] || { [ "$P_J" = proved ] && [ "$P_LIVE" = "$P_J_NEW" ]; }; }; then
    row_bad "لم يُبدَّل المفتاح: ${ROT_WHY}"
    row_ok "الخادمُ والماك على المفتاح نفسِه كما كانا قبل هذا التشغيل (البصمة $(short "$P_LIVE")…) — مَقيسٌ الآن"
    return
  fi
  if [ "$P_KEY_OK" = yes ] && [ "$P_J" = proved ] && [ "$P_LIVE" = "$P_J_NEW" ]; then
    keypath="${P_J_OLD_FILE%.old-*}"
    row_ok "سكربتا النسخ (الساعيّ والليليّ) يذكران ملفَّ المفتاح ${keypath} ويناديان gpg — فُحصا قبل التبديل"
    row_ok "مفتاحٌ جديد (٦٤ محرفاً) وُلِّد على الخادم وحلّ محلَّ القديم ذرّياً · بصمتُه $(short "$P_J_NEW")… · 600 root"
    row_ok "نسخةُ الساعة شُغّلت بعد التبديل وانتهت بنجاح"
    row_ok "الكائنُ المرفوعُ بعد التبديل يُفكّ بالمفتاح الجديد وناتجُه نسخةُ PostgreSQL: ${P_J_OBJ}"
    row_ok "والمفتاحُ القديم لا يفكّه (gpg: DECRYPTION_FAILED)"
    if [ "$P_J_OLD_OK" = yes ]; then
      row_ok "المفتاحُ القديم محفوظٌ على الخادم (600 root) للنسخ السابقة: ${P_J_OLD_FILE}"
    else
      row_bad "ملفُّ المفتاح القديم على الخادم مفقودٌ أو تغيّر: ${P_J_OLD_FILE} — النسخُ السابقة تحتاجه"
    fi
    if [ "$m" = "$P_LIVE" ]; then
      if [ -n "$BACKUP_COPY" ]; then
        row_ok "ملفُّ المفاتيح على الماك حُدِّث ويطابق مفتاحَ الخادم · نسختُه قبل التبديل (فيها المفتاحُ القديم): ${BACKUP_COPY}"
      else
        row_ok "ملفُّ المفاتيح على الماك يطابق مفتاحَ الخادم الجديد"
      fi
      TAIL="تاريخُ التبديل على الخادم: ${P_J_AT}${NL}البصمةُ القديمة: ${P_J_OLD}${NL}البصمةُ الجديدة (ليست سرّاً): ${P_J_NEW}${NL}انسخ السطرَ التالي وأرسله لأحدّث البصمةَ المثبّتة في المستودع:${NL}SERVER_FP=${P_J_NEW}${NL}──────────────────────────────────────────────────────────────────${NL}"
    else
      row_bad "ملفُّ المفاتيح على الماك ما زال على المفتاح القديم: ${MAC_WHY:-لم يُنقل المفتاحُ الجديد بعد}"
      row_info "لم يضِع شيء: المفتاحُ الجديد محفوظٌ على الخادم، والقديمُ في ملفّك. أصلِح سببَ الفشل أعلاه ثمّ أعِد لصقَ الأمر نفسِه — لن يبدّل مرّةً ثانية، سينقل المفتاحَ إلى ملفّك فقط. وإن تكرّر الفشل فأرسل هذا الناتج"
    fi
    row_info "النسخةُ الليليّة أُثبتت من نصّ سكربتها وحده؛ إثباتُها بالفكّ يكون بعد أوّل تشغيلٍ لها"
    if [ "$m" = "$P_LIVE" ]; then
      row_info "إلى أن تُحدَّث البصمةُ المثبّتة في المستودع يرفض verify-backup-key.sh وescrow-backup-key.sh المفتاحَ الجديد — متوقَّعٌ لا عطل"
    fi
    row_info "كائناتٌ مشفّرة رُفعت قبل التبديل (بالمفتاح القديم) وما زالت في المستودع: ${P_J_COUNT:-?} (منها ساعيّة: ${P_J_COUNT_H:-?}) — لم يُحذف شيء"
    return
  fi
  if [ "$P_KEY_OK" = yes ] && [ "$P_J" = started ]; then
    row_bad "التبديلُ على الخادم لم يكتمل: ${ROT_WHY:-بدأ ولم يُثبَت بعد}"
    if [ "$ROT_RC" = 30 ]; then
      row_info "🔴 لا تُعد المحاولة ولا تفعل شيئاً آخر — أرسل هذا الناتجَ كلَّه الآن"
    else
      row_info "قد يكون الخادمُ ما زال يُكمل العملَ (انقطاعُ الاتصال لا يوقفه). انتظر دقيقتين ثمّ أعِد لصقَ الأمر نفسِه: يقرأ الحالةَ ويُكمل من حيث توقّف، ولا يبدّل مرّتين"
    fi
    return
  fi
  row_bad "حالةٌ غيرُ متوقَّعة: ${ROT_WHY:-انظر السطورَ أعلاه}"
  row_info "مَقيسٌ الآن — مفتاحُ الخادم سليم: ${P_KEY_OK} · بصمتُه: $(short "$P_LIVE")… · سجلُّ التبديل: ${P_J} · بصمةُ ملفّ الماك: $(short "$m")…"
  row_info "لا تفعل شيئاً آخر — أرسل هذا الناتجَ كلَّه"
}

main() {
  local a action rrc crc plan

  for a in "$@"; do
    case "$a" in
      --check) MODE_CHECK=1 ;;
      --again) FORCE=1 ;;
      --print-remote) emit_remote; exit 0 ;;
      *) say "استعمال: bash rotate-backup-key.sh [--check | --again]"; exit 2 ;;
    esac
  done
  if [ "$MODE_CHECK" = 1 ] && [ "$FORCE" = 1 ]; then
    say "استعمال: --check و--again لا يجتمعان."; exit 2
  fi

  say "TAKI · تبديلُ مفتاح النسخ الاحتياطية — الخادم: ${SERVER_NAME} (${SSH_HOST})"
  if [ "$MODE_CHECK" = 1 ]; then
    TITLE='فحصٌ بلا تغيير (--check)'
    say "وضعُ الفحص: لا يُغيَّر شيءٌ على الخادم ولا في ملفّ المفاتيح."
  fi

  TMPD=$(mktemp -d "${TMPDIR:-/tmp}/taki-rot.XXXXXX") || { row_bad "تعذّر إنشاءُ مجلّدٍ مؤقّت على هذا الجهاز"; finish; }
  # 🪤 الملفُّ المؤقّت بجوار ملفّ المفاتيح (KTMP) خارج TMPD — يلزمه الـmv الذرّيّ — وقد يحمل المفتاحَ
  #    الجديد: إشارةٌ بين إنشائه واستبداله كانت تتركه نسخةً منسيّة لا يمحوها تشغيلٌ لاحق.
  trap 'rm -rf "$TMPD"; if [ -n "$KTMP" ]; then rm -f "$KTMP"; fi' EXIT
  trap 'exit 130' INT TERM HUP

  say "▸ فحصُ هذا الجهاز…"
  preflight_mac || finish
  sweep_stale
  say "▸ تجربةُ تبديل سطر المفتاح على نسخةٍ مؤقّتة…"
  rehearse || finish

  say "▸ قياسُ حالة الخادم…"
  if ! probe; then row_bad "$WHY — لم يُغيَّر شيء"; finish; fi
  if [ "$P_KEY_OK" != yes ]; then
    row_bad "ملفُّ المفتاح على الخادم ليس سليماً: $(kv key_why) — لم يُغيَّر شيء"; finish
  fi

  action=''
  case "$P_J" in
    none)
      if [ "$P_LIVE" = "$MAC_FP" ]; then
        action=rotate; plan='تبديلٌ جديد'
        row_ok "مفتاحُ ملفّ الماك هو مفتاحُ الخادم الحاليّ — مَقيسٌ على الخادم (البصمة $(short "$P_LIVE")…)"
      else
        row_bad "مفتاحُ ملفّ الماك ($(short "$MAC_FP")…) لا يطابق مفتاحَ الخادم ($(short "$P_LIVE")…)، ولا سجلَّ تبديلٍ على الخادم يفسّر ذلك — لم يُغيَّر شيء"
        finish
      fi ;;
    started)
      action=rotate; plan='إكمالُ تبديلٍ سابقٍ لم يكتمل'
      say "   ↪ على الخادم تبديلٌ سابقٌ لم يكتمل — سيُكمَل أو يُنظَّف." ;;
    proved)
      if [ "$P_LIVE" != "$P_J_NEW" ]; then
        row_bad "مفتاحُ الخادم الحاليّ ($(short "$P_LIVE")…) ليس ما سجّله آخرُ تبديل ($(short "$P_J_NEW")…) — لم يُغيَّر شيء"
        finish
      elif [ "$MAC_FP" = "$P_LIVE" ]; then
        if [ "$FORCE" = 1 ]; then action=rotate; plan='تبديلٌ جديدٌ بطلبٍ صريح (--again)'
        else action=noop; plan='لا شيء: التبديلُ مُنجَز'; fi
      elif [ "$MAC_FP" = "$P_J_OLD" ]; then
        action=macupdate; plan='نقلُ المفتاح الجديد إلى ملفّ الماك فقط (الخادمُ بُدِّل وأُثبت)'
        if [ "$FORCE" = 1 ]; then say "   ↪ --again أُهملت: تبديلٌ سابقٌ لم يصل ملفَّك بعد، فيُكمَل هو أوّلاً."; fi
      else
        row_bad "مفتاحُ ملفّ الماك ($(short "$MAC_FP")…) ليس قديمَ آخر تبديلٍ ولا جديدَه — لم يُغيَّر شيء"
        finish
      fi ;;
    *)
      row_bad "سجلُّ التبديل على الخادم تالف — لا أبني عليه. لم يُغيَّر شيء"; finish ;;
  esac

  if [ "$MODE_CHECK" = 1 ]; then
    say "▸ فحصُ الخادم (قراءةٌ فقط)…"
    remote check
    crc=$?
    if [ "$crc" -eq 0 ]; then
      row_ok "الخادم: كلُّ شروط التبديل متحقّقة (التفصيلُ في السطور أعلاه) — لم يُغيَّر شيء"
    else
      row_bad "الخادم: شرطٌ من شروط التبديل غيرُ متحقّق (الرمز ${crc}؛ السببُ في السطور أعلاه) — لم يُغيَّر شيء"
    fi
    if writable_precheck light; then row_ok "الماك: مجلّدُ ملفّ المفاتيح يقبل الكتابة"; fi
    row_info "ما سيفعله أمرُ التبديل الحقيقيّ الآن: ${plan}"
    finish
  fi

  if [ "$action" = rotate ] || [ "$action" = macupdate ]; then
    writable_precheck full || finish
  fi

  if [ "$action" = rotate ]; then
    say "▸ التبديلُ على الخادم — قد يستغرق دقيقةً إلى ثلاث. لا تُغلق النافذة…"
    remote rotate
    rrc=$?
    ROT_RC=$rrc
    case "$rrc" in
      0) ROT_WHY='' ;;
      10) ROT_WHY='رفض الخادمُ التبديلَ قبل أيّ تغيير (السببُ في السطور أعلاه)' ;;
      20) ROT_WHY='فشل الإثباتُ بعد التبديل فأُعيد المفتاحُ القديم تلقائياً (السببُ في السطور أعلاه)' ;;
      30) ROT_WHY='🔴 فشل التبديلُ وتعذّرت إعادةُ المفتاح القديم (السببُ في السطور أعلاه)' ;;
      255) ROT_WHY='انقطع الاتصالُ بالخادم أثناء التبديل' ;;
      *) ROT_WHY="أعاد الخادمُ رمزاً غيرَ متوقَّع (${rrc})" ;;
    esac
    say "▸ قياسُ حالة الخادم بعد التبديل…"
    if ! probe; then
      row_bad "${ROT_WHY:-انتهى أمرُ التبديل} — ثمّ تعذّر قياسُ حالة الخادم: ${WHY}"
      row_info "أعِد لصقَ الأمر نفسِه: يقرأ حالةَ الخادم ويُكمل من حيث توقّف، ولا يبدّل مرّتين"
      finish
    fi
    if [ "$P_KEY_OK" = yes ] && [ "$P_J" = proved ] && [ "$P_LIVE" = "$P_J_NEW" ] && [ "$MAC_FP" = "$P_J_OLD" ]; then
      action=macupdate
    fi
  fi

  if [ "$action" = macupdate ]; then
    say "▸ نقلُ المفتاح الجديد إلى ملفّ المفاتيح (لا يُطبع)…"
    mac_update || say "   ✗ ${MAC_WHY}"
  fi

  if [ "$action" = noop ]; then
    say "▸ التبديلُ مُنجَزٌ من قبل (${P_J_AT}) — لا تبديلَ ثانياً بلا --again."
    note_write updated || say "   ⚠️  تعذّر تحديثُ سجلّ التبديل المحلّيّ (${NOTE_FILE})."
  fi

  say "▸ القياسُ النهائيّ…"
  final_rows
  finish
}

# ═══════════════════════════════════════════════════════════════════════════
# الجزءُ الخادميّ — يُنفَّذ على جدة بـ`sudo -n bash -s`، ويصله كلُّه عبر stdin
# مسبوقاً بأسطر المعاملات (TAKI_MODE · TAKI_EXPECT_FP · TAKI_FORCE · TAKI_PAR).
# لا يُنسخ إلى الخادم ولا يُكتب فيه شيءٌ منه. وآخرُ سطرٍ فيه هو النداءُ الوحيد:
# نصٌّ مبتورٌ في الطريق لا يُنفَّذ منه شيء.
# ═══════════════════════════════════════════════════════════════════════════
emit_remote() {
  cat <<'TAKI_REMOTE_PART_END'
set -u
export LC_ALL=C
umask 077

MODE="${TAKI_MODE:-}"
EXPECT_FP="${TAKI_EXPECT_FP:-}"
FORCE="${TAKI_FORCE:-0}"
PAR="${TAKI_PAR:-}"

# قيمُ الإنتاج هي الافتراض. متغيّراتُ البيئة التالية لا تصل من ssh ولا عبر sudo
# (بيئتُه تُصفَّر)، ويضبطها الاختبارُ وحده ليشغّل **هذا الكودَ نفسَه** على جذرٍ وهميّ.
KEYFILE="${TAKI_KEYFILE:-/root/.taki_backup_key}"
HOURLY_TIMER="${TAKI_HOURLY_TIMER:-taki-backup-hourly.timer}"
NIGHTLY_TIMER="${TAKI_NIGHTLY_TIMER:-taki-backup.timer}"
RANDOM_SOURCE="${TAKI_RANDOM_SOURCE:-/dev/urandom}"
WORK_PARENT="${TAKI_WORK_PARENT:-/tmp}"
UNIT_TIMEOUT="${TAKI_UNIT_TIMEOUT:-900}"
BUSY_WAIT="${TAKI_BUSY_WAIT:-600}"
POLL="${TAKI_POLL:-3}"
LIST_TRIES="${TAKI_LIST_TRIES:-6}"
JOURNAL="${KEYFILE}.rotation"
LOCK="${KEYFILE}.rotation.lock"
# عقدُ المنتِج نفسِه: taki-backup-hourly.sh يرفض أيَّ نسخةٍ أصغر من هذا.
MIN_DUMP_BYTES=100000

RC_REFUSED=10
RC_RESTORED=20
RC_CRITICAL=30

TXN=none
W=''
BASE=''
LIVE=''
STAMP=''
OLD_FP=''
NEW_FP=''
OLD_FILE=''
CAND=''
COUNT_BEFORE=''
COUNT_HOURLY=''
PROVED_OBJECT=''
PROVED_AT=''
PRE_NAME=''
HOURLY_SERVICE=''
NIGHTLY_SERVICE=''
ABANDONED=''
RESTORE_WHY=''
RUN_WHY=''
LIST_WHY=''
FETCH_WHY=''
GEN_WHY=''
DEC_RC=0
DEC_ST=other
UNIT_TIMED_OUT=0

say() { printf '%s\n' "$*"; }

is_fp() {
  case "$1" in '' | *[!0-9a-f]*) return 1 ;; esac
  [ "${#1}" -eq 64 ]
}
# بصمةُ ملفّ مفتاح: sha256 لمحتواه بعد نزع الفراغ — ولا متغيّرَ يحمل المفتاحَ نفسَه أبداً.
fp_of() { [ -f "$1" ] || return 1; tr -d '[:space:]' < "$1" | sha256sum | cut -d' ' -f1; }
len_of() { [ -f "$1" ] || { printf 0; return 0; }; tr -d '[:space:]' < "$1" | wc -c | tr -d ' '; }
mode_of() { stat -c '%a' "$1" 2> /dev/null; }
owner_of() { stat -c '%u:%g' "$1" 2> /dev/null; }

# يطبع سببَ عدم صلاح ملفّ المفتاح، ولا يطبع شيئاً إن كان سليماً.
key_why() {
  if [ -L "$1" ]; then printf 'رابطٌ رمزيّ لا ملفّ'
  elif [ ! -f "$1" ]; then printf 'غيرُ موجود'
  elif [ "$(owner_of "$1")" != "0:0" ]; then printf 'مالكُه %s لا root:root' "$(owner_of "$1")"
  elif [ "$(mode_of "$1")" != "600" ]; then printf 'صلاحيّاتُه %s لا 600' "$(mode_of "$1")"
  elif [ "$(len_of "$1")" != "64" ]; then printf 'طولُه %s محرفاً لا 64' "$(len_of "$1")"
  fi
}

# يولّد مفتاحاً في الملفّ $1: ٣٢ بايتاً من مولّد النظام ⇒ ٦٤ محرفاً ستّ‑عشريّاً،
# إلى الملفّ مباشرةً — لا متغيّر ولا سطر. ويرفض ما ليس كذلك أو ما يبدو بلا عشوائيّة.
gen_key() {
  GEN_WHY=''
  head -c 32 "$RANDOM_SOURCE" | od -An -v -tx1 | tr -cd '0-9a-f' > "$1"
  [ "$(wc -c < "$1" | tr -d ' ')" = 64 ] || { GEN_WHY="المفتاحُ المولَّد ليس ٦٤ محرفاً"; return 1; }
  grep -Eqx '[0-9a-f]{64}' "$1" || { GEN_WHY="المفتاحُ المولَّد ليس ستّ‑عشريّاً"; return 1; }
  [ "$(fold -w1 "$1" | sort -u | wc -l | tr -d ' ')" -ge 8 ] || {
    GEN_WHY="المفتاحُ المولَّد ضعيفُ العشوائيّة (محارفُه المختلفة أقلّ من ثمانية) — مصدرُ العشوائيّة معطوب"; return 1; }
  return 0
}

# ── سجلُّ التبديل: أسطرُ اسم=قيمة بلا أسرار. يُقرأ بـawk ولا يُنفَّذ أبداً. ──
jget() {
  [ -f "$JOURNAL" ] || return 0
  awk -v k="$1=" 'index($0, k) == 1 { print substr($0, length(k) + 1); exit }' "$JOURNAL"
}
jwrite() {
  local tmp
  tmp=$(mktemp "${JOURNAL}.tmp.XXXXXX") || return 1
  {
    printf 'state=%s\n' "$1"
    printf 'stamp=%s\n' "$STAMP"
    printf 'old_fp=%s\n' "$OLD_FP"
    printf 'new_fp=%s\n' "$NEW_FP"
    printf 'old_file=%s\n' "$OLD_FILE"
    printf 'count_before=%s\n' "$COUNT_BEFORE"
    printf 'count_hourly=%s\n' "$COUNT_HOURLY"
    printf 'object=%s\n' "$PROVED_OBJECT"
    printf 'proved_at=%s\n' "$PROVED_AT"
  } > "$tmp" || { rm -f "$tmp"; return 1; }
  mv -f "$tmp" "$JOURNAL" || { rm -f "$tmp"; return 1; }
  [ "$(jget state)" = "$1" ] && [ "$(jget new_fp)" = "$NEW_FP" ]
}
jload() {
  STAMP=$(jget stamp); OLD_FP=$(jget old_fp); NEW_FP=$(jget new_fp); OLD_FILE=$(jget old_file)
  COUNT_BEFORE=$(jget count_before); COUNT_HOURLY=$(jget count_hourly)
  PROVED_OBJECT=$(jget object); PROVED_AT=$(jget proved_at)
  is_fp "$OLD_FP" && is_fp "$NEW_FP" && [ "$OLD_FP" != "$NEW_FP" ] || return 1
  case "$STAMP" in '' | *[!0-9-]*) return 1 ;; esac
  [ "$OLD_FILE" = "${KEYFILE}.old-${STAMP}" ]
}
jstate() {
  local s
  [ -f "$JOURNAL" ] || { printf none; return 0; }
  s=$(jget state)
  case "$s" in started | proved) ;; *) printf invalid; return 0 ;; esac
  (jload) || { printf invalid; return 0; }
  printf '%s' "$s"
}
# يعيد السجلَّ إلى ما كان قبل هذه المحاولة: سجلُّ تبديلٍ سابقٍ ناجح يرجع، وإلّا فلا سجلّ.
journal_back() {
  if [ -f "${JOURNAL}.prev" ]; then mv -f "${JOURNAL}.prev" "$JOURNAL"; else rm -f "$JOURNAL"; fi
}

finish() { TXN=closed; exit "$1"; }

# يمحو ما أُعِدّ قبل التبديل: المرشَّحُ لم يصر مفتاحاً قطّ، ونسخةُ القديم مطابقةٌ للحيّ.
undo_prepare() {
  if [ -n "$CAND" ]; then rm -f "$CAND"; fi
  if [ -n "$OLD_FILE" ] && [ -f "$OLD_FILE" ] && [ "$(fp_of "$OLD_FILE")" = "$(fp_of "$KEYFILE")" ]; then
    rm -f "$OLD_FILE"
  fi
  journal_back
  TXN=none
}

# بقايا محاولةٍ ماتت قبل أن تبدّل: مرشَّحٌ لم يصر مفتاحاً، ونسخةٌ من القديم مطابقةٌ للحيّ.
clean_dead_attempt() {
  local f
  for f in "${KEYFILE}".new.* "${KEYFILE}".restore.* "${JOURNAL}".tmp.*; do
    if [ -f "$f" ]; then rm -f "$f"; fi
  done
  if [ -f "$OLD_FILE" ] && [ "$(fp_of "$OLD_FILE")" = "$LIVE" ]; then rm -f "$OLD_FILE"; fi
  journal_back
}

# يعيد المفتاحَ القديم ويُثبت. 0 = الحيُّ هو القديم بالقياس (البصمة · 600 · root · 64).
# ABANDONED بعدها: none = لم يكن هناك ما يُترك · فارغ = تعذّر حفظُ المتروك · وإلّا مسارُه.
restore_old() {
  local live tmp
  RESTORE_WHY=''
  if [ -n "$CAND" ]; then rm -f "$CAND"; fi
  live=$(fp_of "$KEYFILE")
  if [ "$live" != "$OLD_FP" ]; then
    if [ -n "$(key_why "$OLD_FILE")" ] || [ "$(fp_of "$OLD_FILE")" != "$OLD_FP" ]; then
      RESTORE_WHY="نسخةُ المفتاح القديم (${OLD_FILE}) مفقودةٌ أو لا تطابق بصمتَه"; return 1
    fi
    # المفتاحُ المتروك يُحفظ ولا يُمحى: قد يكون شفّر كائناً رُفع أثناء المحاولة.
    # وإن تعذّر حفظُه فالإعادةُ تمضي: خسارةُ نسخةِ ساعةٍ أهونُ من خادمٍ على مفتاحٍ لم يُثبَت.
    ABANDONED="${KEYFILE}.abandoned-${STAMP}"
    cp -p "$KEYFILE" "$ABANDONED" 2> /dev/null
    if [ -z "$live" ] || [ "$(fp_of "$ABANDONED")" != "$live" ]; then ABANDONED=''; fi
    tmp=$(mktemp "${KEYFILE}.restore.XXXXXX") || { RESTORE_WHY="تعذّر إنشاءُ ملفٍّ مؤقّت للإعادة"; return 1; }
    if ! cp -p "$OLD_FILE" "$tmp" || ! mv -f "$tmp" "$KEYFILE"; then
      rm -f "$tmp"; RESTORE_WHY="تعذّر وضعُ المفتاح القديم في مكانه"; return 1
    fi
    sync
  else
    ABANDONED=none
  fi
  if [ -n "$(key_why "$KEYFILE")" ] || [ "$(fp_of "$KEYFILE")" != "$OLD_FP" ]; then
    RESTORE_WHY="المفتاحُ الحيُّ بعد الإعادة ليس القديم"; return 1
  fi
  if [ -f "$OLD_FILE" ] && [ "$(fp_of "$OLD_FILE")" = "$OLD_FP" ]; then rm -f "$OLD_FILE"; fi
  journal_back
  TXN=closed
  return 0
}

# بعد إعادةٍ ناجحة: أين المفتاحُ الذي تُرك؟ يُقال في الخروجين (الفشلُ المعلَن والخروجُ غيرُ المتوقَّع).
say_abandoned() {
  case "$ABANDONED" in
    none) ;;
    '') say "   ⚠️  تعذّر حفظُ المفتاح المتروك: إن كانت نسخةُ ساعةٍ رُفعت به أثناء المحاولة فلن تُفكّ (والتي بعدها سليمة)." ;;
    *) say "   والمفتاحُ المتروك محفوظٌ (600 root) لأنه قد يكون شفّر كائناً رُفع أثناء المحاولة: ${ABANDONED}" ;;
  esac
  if [ "$UNIT_TIMED_OUT" = 1 ]; then
    say "   ⚠️  وحدةُ النسخ قد تكون ما زالت تعمل بالمفتاح المتروك: ما ترفعه الآن لا يفكّه المفتاحُ القديم، والنسخةُ الساعيّة التي بعدها تعود إليه."
  fi
}

# الخروجُ الفاشل الوحيد. قبل التبديل: لا يُمسّ المفتاح. بعده: يُعاد القديم ويُثبت.
stop() {
  say "❌ $1"
  case "$TXN" in
    swapped)
      say "↩️  أُعيد المفتاحَ القديم…"
      if restore_old; then
        say "✅ عاد المفتاحُ القديم وأُثبت بالقياس: البصمة ${OLD_FP:0:8}… · 600 root:root · 64 محرفاً."
        say_abandoned
        finish "$RC_RESTORED"
      fi
      say "🔴🔴 تعذّرت إعادةُ المفتاح القديم: ${RESTORE_WHY}"
      say "   الخادمُ الآن على مفتاحٍ جديدٍ لم يُثبَت. لا تفعل شيئاً — انسخ هذا الناتجَ كلَّه وأرسله."
      finish "$RC_CRITICAL"
      ;;
    prepared) undo_prepare ;;
  esac
  if [ -n "$LIVE" ] && [ "$(fp_of "$KEYFILE")" = "$LIVE" ]; then
    say "   لم يُغيَّر شيءٌ على الخادم: المفتاحُ الحيُّ كما كان (البصمة ${LIVE:0:8}… — مَقيسةٌ الآن)."
  else
    say "   لم يُغيِّر هذا التشغيلُ شيئاً على الخادم."
  fi
  finish "$RC_REFUSED"
}

on_exit() {
  local rc=$?
  trap - EXIT
  case "$TXN" in
    prepared) undo_prepare; rc=$RC_REFUSED ;;
    swapped)
      say "↩️  خروجٌ غيرُ متوقَّع والمفتاحُ الجديد لم يُثبَت — أُعيد القديم…"
      if restore_old; then
        say "✅ عاد المفتاحُ القديم (البصمة ${OLD_FP:0:8}…)."
        say_abandoned
        rc=$RC_RESTORED
      else
        say "🔴🔴 تعذّرت الإعادة: ${RESTORE_WHY}"; rc=$RC_CRITICAL
      fi
      ;;
  esac
  if [ -n "$W" ]; then rm -rf "$W"; fi
  exit "$rc"
}
trap on_exit EXIT
trap 'exit 143' INT TERM
# انقطاعُ ssh لا يقتل العملَ في منتصفه: يُكمل حتى الإثبات أو الإعادة، والتشغيلُ التالي يقرأ السجلّ.
trap '' HUP PIPE

# ── اكتشافُ سكربتَي النسخ من مؤقّتَي systemd ──
unit_scripts() {
  systemctl --no-pager cat "$1" 2> /dev/null | awk '
    /^[ \t]*ExecStart[ \t]*=/ {
      sub(/^[^=]*=/, "")
      n = split($0, a, /[ \t]+/)
      for (i = 1; i <= n; i++) {
        p = a[i]; gsub(/["\047]/, "", p); sub(/^[-@:+!|]+/, "", p)
        if (p ~ /^\//) print p
      }
    }' | while IFS= read -r p; do
    [ -f "$p" ] || continue
    [ "$(head -c 2 "$p" | tr -d '\0')" = "#!" ] || continue
    printf '%s\n' "$p"
  done
}
# أرقامُ الأسطر **غير التعليقيّة** في $1 التي تذكر النصَّ $2 بعينه (لا يتبعه محرفُ اسم: `…key.old-…` لا يُحسب).
key_lines() {
  awk -v k="$2" '
    /^[ \t]*#/ { next }
    {
      s = $0
      while ((i = index(s, k)) > 0) {
        c = substr(s, i + length(k), 1)
        if (c !~ /[A-Za-z0-9._-]/) { printf "%s%d", (out++ ? "," : ""), NR; break }
        s = substr(s, i + length(k))
      }
    }' "$1"
}
gpg_lines() {
  awk '/^[ \t]*#/ { next }
    /(^|[^A-Za-z0-9_.-])gpg2?([^A-Za-z0-9_.-]|$)/ { printf "%s%d", (out++ ? "," : ""), NR }' "$1"
}
discover() {
  local t svc st files f kl gl found others nh
  for t in "$HOURLY_TIMER" "$NIGHTLY_TIMER"; do
    systemctl --no-pager cat "$t" > "$W/unit.txt" 2> /dev/null
    [ -s "$W/unit.txt" ] || stop "المؤقّتُ ${t} غيرُ موجودٍ على الخادم — ليس هذا ما أتوقّعه."
    st=$(systemctl is-active "$t" 2> /dev/null)
    [ "$st" = "active" ] || stop "المؤقّتُ ${t} ليس نشطاً (حالتُه: ${st:-مجهولة}) — النسخُ متوقّفٌ أصلاً، ويُصلَح هذا قبل أيّ تبديل."
    svc=$(awk -F= '/^[ \t]*Unit[ \t]*=/ { gsub(/[ \t]/, "", $2); print $2; exit }' "$W/unit.txt")
    [ -n "$svc" ] || svc="${t%.timer}.service"
    case "$svc" in *[!A-Za-z0-9@._-]*) stop "اسمُ وحدةٍ غيرُ متوقَّع في ${t}." ;; esac
    files=$(unit_scripts "$svc")
    [ -n "$files" ] || stop "لم أجد سكربتاً نصّيّاً في ExecStart للوحدة ${svc} — لا أستطيع إثباتَ أنها تقرأ ملفَّ المفتاح."
    found=0
    while IFS= read -r f; do
      kl=$(key_lines "$f" "$KEYFILE"); gl=$(gpg_lines "$f")
      if [ -n "$kl" ] && [ -n "$gl" ]; then
        found=1
        say "   ✓ ${svc} ← ${f}: يذكر ${KEYFILE} في السطر ${kl} وينادي gpg في السطر ${gl}"
      else
        others=$(grep -lF -- "$KEYFILE" "$(dirname "$f")"/* 2> /dev/null | tr '\n' ' ')
        say "   ✗ ${svc} ← ${f}: ذِكرُ ${KEYFILE} في سطرٍ غير تعليقيّ: ${kl:-لا} · أسطرٌ تذكر اسمَ الملفّ بأيّ مسار: $(key_lines "$f" "/${KEYFILE##*/}") · نداءُ gpg: ${gl:-لا} · ملفّاتٌ بجواره تذكر المسار: ${others:-لا شيء}"
      fi
    done <<< "$files"
    [ "$found" = 1 ] || stop "سكربتُ الوحدة ${svc} لا يقرأ ${KEYFILE} كما أتوقّع — فتبديلُ الملفّ قد لا يبدّل ما يُشفَّر به."
    if [ "$t" = "$HOURLY_TIMER" ]; then HOURLY_SERVICE="$svc"; else NIGHTLY_SERVICE="$svc"; fi
  done
  # لا تبديلَ في ساعة النسخة الليليّة: لو فشل الإثباتُ وأُعيد القديم لشُفِّرت نسخةُ ليلةٍ كاملة بمفتاحٍ متروك.
  nh=$(systemctl --no-pager cat "$NIGHTLY_TIMER" 2> /dev/null | awk -F= '
    /^[ \t]*OnCalendar[ \t]*=/ { if (match($2, /[0-9][0-9]:[0-9][0-9]/)) print substr($2, RSTART, 2); exit }')
  if [ -n "$nh" ]; then
    [ "$(date +%H)" != "$nh" ] || stop "الآن ساعةُ النسخة الليليّة على الخادم (الساعة ${nh} بتوقيته) — أعِد الأمر بعد انتهائها."
  else
    say "   · لم أقرأ موعدَ النسخة الليليّة من ${NIGHTLY_TIMER} — فلا حارسَ وقتٍ هنا."
  fi
}

svc_state() { systemctl is-active "$1" 2> /dev/null || true; }
is_busy() { case "$1" in active | activating | deactivating | reloading) return 0 ;; *) return 1 ;; esac; }

# ينتظر حتى لا تعمل أيُّ وحدة نسخ: نسخةٌ بدأت قبل التبديل تُشفَّر بالمفتاح الذي قرأته عند بدئها.
wait_idle() {
  local t0=$SECONDS told=0
  while is_busy "$(svc_state "$HOURLY_SERVICE")" || is_busy "$(svc_state "$NIGHTLY_SERVICE")"; do
    [ $((SECONDS - t0)) -lt "$BUSY_WAIT" ] || return 1
    if [ "$told" = 0 ]; then say "   ⏳ نسخةٌ احتياطيّة تعمل الآن على الخادم — أنتظر انتهاءها…"; told=1; fi
    sleep "$POLL"
  done
  return 0
}

# ── المستودع: العنوانُ يمرّ إلى curl عبر stdin (-K -) فلا يظهر في قائمة العمليّات ──
# وعطلٌ عابر (بتعريف curl: مهلة · 408 · 429 · 500 · 502 · 503 · 504) يُعاد مرّتين على الأكثر، ولا تبدأ إعادةٌ
# بعد انقضاء مهلة الطلب: تعثّرُ سردٍ واحدٌ بعد الرفع كان يُعيد المفتاحَ القديم بلا داعٍ.
http_get() {
  printf 'url = "%s"\n' "$1" | curl -fsS -g --retry 2 --retry-delay "$POLL" --retry-max-time "$3" --max-time "$3" -o "$2" -K - 2> /dev/null
}

# يكتب سطراً لكلّ كائن: timeCreated<TAB>size<TAB>name — ويتبع الصفحات إن وُجدت.
list_bucket() {
  local out="$1" start='' page=0 nx rc
  : > "$out"
  while :; do
    page=$((page + 1))
    [ "$page" -le 50 ] || { LIST_WHY="صفحاتُ السرد لا تنتهي"; return 1; }
    http_get "${PAR}?fields=name,size,timeCreated${start:+&start=${start}}" "$W/page.json" 90
    rc=$?
    [ "$rc" -eq 0 ] || { LIST_WHY="curl أعاد ${rc}: شبكةٌ مقطوعة أو انتهى رابطُ القراءة"; return 1; }
    nx=$(python3 - "$W/page.json" "$out" 2> /dev/null <<'PY'
import json, sys, urllib.parse
d = json.load(open(sys.argv[1]))
if not isinstance(d, dict) or not isinstance(d.get('objects'), list):
    sys.exit(3)
with open(sys.argv[2], 'a') as out:
    for o in d['objects']:
        n = str(o.get('name', '')); t = str(o.get('timeCreated', '')); s = str(o.get('size', ''))
        if not n or not t or any(c in (n + t + s) for c in '\t\r\n'):
            sys.exit(4)
        out.write(t + '\t' + s + '\t' + n + '\n')
nx = d.get('nextStartWith')
print(urllib.parse.quote(nx, safe='') if nx else '')
PY
    )
    rc=$?
    [ "$rc" -eq 0 ] || { LIST_WHY="ردُّ السرد ليس قائمةَ كائناتٍ مفهومة (python أعاد ${rc})"; return 1; }
    [ -n "$nx" ] || break
    start="$nx"
  done
  return 0
}
# نسخُ الساعة في القائمة، الأحدثُ أوّلاً (timeCreated بصيغة ISO فترتيبُه النصّيُّ زمنيّ).
hourly_newest_first() {
  awk -F'\t' '$3 ~ /^hourly\/[A-Za-z0-9._-]+\.tar\.gpg$/' "$1" | sort -r
}
# أحدثُ كائنِ ساعةٍ في القائمة الثانية لم يكن (باسمه ووقته) في الأولى.
new_hourly() {
  awk -F'\t' 'NR == FNR { seen[$1 FS $3] = 1; next }
    ($3 ~ /^hourly\/[A-Za-z0-9._-]+\.tar\.gpg$/) && !(($1 FS $3) in seen)' "$1" "$2" | sort | tail -n 1
}
count_enc() { awk -F'\t' '$3 ~ /\.tar\.gpg$/ { n++ } END { print n + 0 }' "$1"; }
count_hourly() { awk -F'\t' '$3 ~ /^hourly\/.*\.tar\.gpg$/ { n++ } END { print n + 0 }' "$1"; }

# ينزّل كائناً وملفَّ بصمته المجاور ويطابقهما.
# 🪤 اللاحقةُ `%.tar.gpg` لا `%.gpg`: ملفُّ البصمة اسمُه <الاسم>.sha256.
fetch_object() {
  local name="$1" out="$2" sib a e rc
  # 🪤 curl لا يكتب شيئاً عند ردٍّ فاشل، فيبقى في $out ما نزّله نداءٌ سابق ويُحسب لهذا الكائن.
  rm -f "$out"
  sib="${name%.tar.gpg}.sha256"
  http_get "${BASE}${name}" "$out" 900
  rc=$?
  [ "$rc" -eq 0 ] || { FETCH_WHY="تعذّر تنزيلُ ${name} (curl أعاد ${rc})"; return 1; }
  http_get "${BASE}${sib}" "$out.sha256" 60
  rc=$?
  [ "$rc" -eq 0 ] || { FETCH_WHY="تعذّر تنزيلُ ملفّ البصمة المجاور ${sib} (curl أعاد ${rc}) — فلا أفرّق بين تنزيلٍ تالفٍ ومفتاحٍ خاطئ"; return 1; }
  a=$(sha256sum "$out" | cut -d' ' -f1)
  e=$(tr -d '[:space:]' < "$out.sha256" | cut -c1-64)
  [ "$a" = "$e" ] || { FETCH_WHY="بصمةُ ${name} المنزَّل لا تطابق ملفَّ بصمته المرفوع — تنزيلٌ تالفٌ أو بصمةٌ لا تخصّه، والمفتاحُ بريء"; return 1; }
  return 0
}

# يفكّ $2 بملفّ المفتاح $1 إلى $3. الحكمُ من قناة حالة gpg لا من نصّ رسائله:
# okay = فُكّ فعلاً · failed = المفتاحُ لا يفتحه · other = عطلٌ آخر (ملفٌّ غائب، ليس gpg…).
try_decrypt() {
  rm -f "$3" "$W/gpg.st"
  gpg --batch --quiet --yes --status-fd 3 --decrypt --passphrase-file "$1" --output "$3" "$2" \
    3> "$W/gpg.st" 2> /dev/null
  DEC_RC=$?
  if [ "$DEC_RC" -eq 0 ] && grep -q '^\[GNUPG:\] DECRYPTION_OKAY' "$W/gpg.st"; then DEC_ST=okay
  elif [ "$DEC_RC" -ne 0 ] && grep -q '^\[GNUPG:\] DECRYPTION_FAILED' "$W/gpg.st"; then DEC_ST=failed
  else DEC_ST=other; fi
}

# يطبع سببَ رفض الناتج المفكوك، ولا يطبع شيئاً إن كان نسخةَ PostgreSQL بحجمٍ فوق عقد المنتِج.
dump_why() {
  local sz
  if ! printf 'PGDMP' | cmp -s -n 5 - "$1"; then printf 'ليس نسخةَ PostgreSQL (لا يبدأ بـPGDMP)'; return 0; fi
  sz=$(wc -c < "$1" | tr -d ' ')
  [ "$sz" -ge "$MIN_DUMP_BYTES" ] || printf 'أصغرُ من عقد المنتِج (%s بايت، والحدُّ %s)' "$sz" "$MIN_DUMP_BYTES"
}

# يشغّل وحدةَ النسخ الساعيّ وينتظر انتهاءها. 0 = انتهت بنجاح.
run_hourly() {
  local rc st res t0=$SECONDS
  UNIT_TIMED_OUT=0
  timeout "$UNIT_TIMEOUT" systemctl start "$HOURLY_SERVICE" > /dev/null 2>&1 9>&-
  rc=$?
  if [ "$rc" -eq 124 ]; then UNIT_TIMED_OUT=1; RUN_WHY="لم تنتهِ خلال ${UNIT_TIMEOUT} ثانية"; return 1; fi
  while :; do
    st=$(svc_state "$HOURLY_SERVICE")
    is_busy "$st" || break
    if [ $((SECONDS - t0)) -ge "$UNIT_TIMEOUT" ]; then
      UNIT_TIMED_OUT=1; RUN_WHY="ما زالت تعمل بعد ${UNIT_TIMEOUT} ثانية"; return 1
    fi
    sleep "$POLL"
  done
  res=$(systemctl show "$HOURLY_SERVICE" -p Result --value 2> /dev/null)
  if [ "$rc" -ne 0 ] || [ "$st" = failed ] || [ "$res" != success ]; then
    RUN_WHY="systemctl start أعاد ${rc} · الحالة: ${st:-؟} · النتيجة: ${res:-؟}"; return 1
  fi
  return 0
}

# المفتاحُ المتروكُ المحفوظ (من محاولةِ تبديلٍ أُعيد بعدها القديم) الذي يفكّ الملفَّ $1: يطبع مسارَه، أو لا شيء.
# يُنادى داخل $( ) فلا يمسّ DEC_RC وDEC_ST عند مناديه.
abandoned_key_for() {
  local f
  for f in "${KEYFILE}".abandoned-*; do
    if [ -f "$f" ]; then
      try_decrypt "$f" "$1" "$W/ab.plain"
      rm -f "$W/ab.plain"
      if [ "$DEC_ST" = okay ]; then printf '%s' "$f"; return 0; fi
    fi
  done
  return 0
}

# ── قبل أيّ تغيير: أدواتُ الإثبات نفسُها تُختبَر في الاتّجاهين على نسخةٍ قائمة ──
#   موجب: المفتاحُ الحاليّ يفكّ أحدثَ نسخةٍ رُفعت به وناتجُها PGDMP.
#   سالب: مفتاحٌ عشوائيٌّ لا علاقة له بشيء يُرفَض بـDECRYPTION_FAILED.
# 🪤 محاولةُ تبديلٍ سابقةٌ أُعيد بعدها القديمُ قد تكون رفعت كائناً بمفتاحها المتروك، فيكون هو الأحدث ولا
#    يفتحه الحيّ (أو بلا ملفّ بصمة). ما يفكّه مفتاحٌ متروكٌ محفوظ ليس عطباً قائماً: يُقال ويُتجاوز إلى الذي
#    قبله — وإلّا رُفض كلُّ تشغيلٍ (والفحصُ معه) حتى النسخة الساعيّة التالية، برسالةٍ تتّهم ما لم يقع.
preproof() {
  local line why ab n=0
  list_bucket "$W/l0.tsv" || stop "تعذّر سردُ مستودع النسخ (${LIST_WHY})."
  hourly_newest_first "$W/l0.tsv" > "$W/h0.tsv"
  [ -s "$W/h0.tsv" ] || stop "لا توجد أيُّ نسخةِ ساعةٍ في المستودع — وهذا عطلٌ قائمٌ قبل أيّ تبديل."
  while :; do
    n=$((n + 1))
    line=$(sed -n "${n}p" "$W/h0.tsv")
    [ -n "$line" ] || stop "لا نسخةَ ساعةٍ في المستودع يفكّها المفتاحُ الحاليّ: كلُّ ما فيه ($((n - 1))) رفعته محاولاتُ تبديلٍ تُركت — انتظر النسخةَ الساعيّة التالية ثمّ أعِد الأمر."
    PRE_NAME=$(printf '%s\n' "$line" | cut -f3)
    if fetch_object "$PRE_NAME" "$W/pre.gpg"; then
      try_decrypt "$KEYFILE" "$W/pre.gpg" "$W/pre.plain"
      [ "$DEC_ST" != okay ] || break
      rm -f "$W/pre.plain"
      why="المفتاحُ الحاليّ نفسُه لا يفكّ نسخةَ الساعة ${PRE_NAME} (gpg أعاد ${DEC_RC}: ${DEC_ST}) ولا يفكّها مفتاحٌ متروكٌ محفوظ — الحالُ معطوبةٌ قبل التبديل"
    else
      why="$FETCH_WHY"
    fi
    ab=$(abandoned_key_for "$W/pre.gpg")
    [ -n "$ab" ] || { rm -f "$W/pre.gpg"; stop "${why}."; }
    say "④ ℹ️  ${PRE_NAME} رفعتها محاولةُ تبديلٍ سابقةٌ تُركت وأُعيد بعدها المفتاحُ القديم: يفكّها المفتاحُ المتروكُ المحفوظ (${ab}) لا الحاليّ — أتجاوزها إلى التي قبلها."
  done
  why=$(dump_why "$W/pre.plain")
  rm -f "$W/pre.plain"
  [ -z "$why" ] || stop "نسخةُ الساعة ${PRE_NAME} فُكّت بالمفتاح الحاليّ لكنّ ناتجَها ${why} — الحالُ معطوبةٌ قبل التبديل."
  gen_key "$W/decoy.key" || stop "تعذّر توليدُ مفتاح الضابط السالب: ${GEN_WHY}."
  try_decrypt "$W/decoy.key" "$W/pre.gpg" "$W/x.plain"
  rm -f "$W/x.plain" "$W/decoy.key"
  [ "$DEC_ST" = failed ] || stop "gpg على هذا الخادم لم يرفض مفتاحاً خاطئاً بالصيغة المتوقَّعة (gpg: ${DEC_ST}) — لا أعتمد على إثباتٍ لا يفرّق."
  say "④ ✅ قبل أيّ تغيير: المفتاحُ الحاليّ يفكّ أحدثَ نسخةٍ رُفعت به (${PRE_NAME}) وناتجُها PGDMP، ومفتاحٌ خاطئٌ يُرفَض — فأدواتُ الإثبات تفرّق."
}

prepare() {
  local why
  STAMP=$(date +%Y%m%d-%H%M%S)
  OLD_FP="$LIVE"; OLD_FILE="${KEYFILE}.old-${STAMP}"; NEW_FP=''; PROVED_OBJECT=''; PROVED_AT=''
  COUNT_BEFORE=''; COUNT_HOURLY=''
  [ ! -e "$OLD_FILE" ] || stop "ملفٌّ باسم نسخة المفتاح القديم موجودٌ مسبقاً: ${OLD_FILE}."
  if [ -f "$JOURNAL" ]; then cp -p "$JOURNAL" "${JOURNAL}.prev" || stop "تعذّر حفظُ سجلّ التبديل السابق."; fi
  TXN=prepared
  CAND=$(mktemp "${KEYFILE}.new.XXXXXX") || stop "تعذّر إنشاءُ ملفّ المفتاح الجديد."
  gen_key "$CAND" || stop "${GEN_WHY}."
  why=$(key_why "$CAND"); [ -z "$why" ] || stop "ملفُّ المفتاح الجديد ${why}."
  NEW_FP=$(fp_of "$CAND")
  is_fp "$NEW_FP" && [ "$NEW_FP" != "$OLD_FP" ] || stop "المفتاحُ المولَّد يساوي القديم أو لم تُحسب بصمتُه."
  cp -p "$KEYFILE" "$OLD_FILE" || stop "تعذّر حفظُ نسخة المفتاح القديم."
  if [ -n "$(key_why "$OLD_FILE")" ] || [ "$(fp_of "$OLD_FILE")" != "$OLD_FP" ]; then
    stop "نسخةُ المفتاح القديم لم تُثبَت بالقراءة (${OLD_FILE})."
  fi
  jwrite started || stop "تعذّرت كتابةُ سجلّ التبديل (${JOURNAL})."
  say "⑤ ✅ وُلِّد مفتاحٌ جديد على الخادم (٦٤ محرفاً ستّ‑عشريّاً · بصمتُه ${NEW_FP:0:8}… · ملفٌّ 600 لـroot) وحُفظ القديمُ في ${OLD_FILE}"
  sync
}

swap() {
  # من هذا السطر أيُّ خروجٍ — ولو بإشارة — يُعيد القديم.
  TXN=swapped
  mv -f "$CAND" "$KEYFILE" || stop "تعذّر وضعُ المفتاح الجديد مكانَ القديم."
  CAND=''
  sync
  if [ "$(fp_of "$KEYFILE")" != "$NEW_FP" ] || [ -n "$(key_why "$KEYFILE")" ]; then
    stop "المفتاحُ الجديد لم يُثبَت في مكانه بالقراءة."
  fi
  say "⑥ 🔁 بُدِّل المفتاحُ ذرّياً (mv): الحيُّ الآن ${NEW_FP:0:8}… · 600 root:root · 64 محرفاً"
}

prove() {
  local try=0 line name why
  while :; do
    try=$((try + 1))
    list_bucket "$W/after.tsv" || stop "تعذّر سردُ المستودع بعد الرفع (${LIST_WHY})."
    line=$(new_hourly "$W/before.tsv" "$W/after.tsv")
    [ -n "$line" ] && break
    [ "$try" -lt "$LIST_TRIES" ] || stop "انتهت الوحدةُ «بنجاح» ولا كائنَ ساعةٍ جديداً في المستودع — لم يُرفع شيءٌ يُثبَت به المفتاح."
    sleep "$POLL"
  done
  name=$(printf '%s\n' "$line" | cut -f3)
  say "⑧ الكائنُ المرفوعُ بعد التبديل: ${name}"
  fetch_object "$name" "$W/new.gpg" || stop "${FETCH_WHY}."
  try_decrypt "$KEYFILE" "$W/new.gpg" "$W/new.plain"
  if [ "$DEC_ST" != okay ]; then
    rm -f "$W/new.plain"
    try_decrypt "$OLD_FILE" "$W/new.gpg" "$W/new.plain"
    rm -f "$W/new.plain"
    if [ "$DEC_ST" = okay ]; then
      stop "الكائنُ الجديد لا يُفكّ بالمفتاح الجديد ويُفكّ بالقديم: النسخُ ما زال يُشفَّر بالمفتاح القديم (السكربتُ لا يقرأ ${KEYFILE} عند كلّ تشغيل، أو نسخةٌ كانت بدأت قبل التبديل بلحظة)."
    fi
    stop "الكائنُ الجديد لا يُفكّ بالمفتاح الجديد ولا بالقديم (gpg: ${DEC_ST})."
  fi
  why=$(dump_why "$W/new.plain")
  rm -f "$W/new.plain"
  [ -z "$why" ] || stop "فُكّ الكائنُ الجديد بالمفتاح الجديد لكنّ ناتجَه ${why}."
  say "   ✅ يُفكّ بالمفتاح الجديد فعلاً (gpg: DECRYPTION_OKAY)، وناتجُه نسخةُ PostgreSQL (PGDMP) بحجمٍ فوق عقد المنتِج."
  try_decrypt "$OLD_FILE" "$W/new.gpg" "$W/x.plain"
  rm -f "$W/x.plain"
  [ "$DEC_ST" = failed ] || stop "المفتاحُ القديم لم يُرفَض على الكائن الجديد كما يجب (gpg: ${DEC_ST}) — فلا أعدّ التبديلَ مُثبَتاً."
  say "   ✅ والمفتاحُ القديم لا يفكّه (gpg: DECRYPTION_FAILED)."
  if [ -f "$W/pre.gpg" ]; then
    try_decrypt "$OLD_FILE" "$W/pre.gpg" "$W/y.plain"
    why=$(if [ "$DEC_ST" = okay ]; then dump_why "$W/y.plain"; else printf 'لم تُفكّ (gpg: %s)' "$DEC_ST"; fi)
    rm -f "$W/y.plain"
    [ -z "$why" ] || stop "نسخةُ المفتاح القديم المحفوظة لا تفتح نسخةً سابقة (${PRE_NAME}): ${why} — ولا أترك النسخَ السابقة بلا مفتاح."
    say "   ✅ ونسخةُ المفتاح القديم المحفوظة تفتح النسخَ السابقة (جُرّبت على ${PRE_NAME})."
  fi
  PROVED_OBJECT="$name"
}

mode_probe() {
  local js why
  say "TAKI:host=$(hostname 2> /dev/null | tr -cd 'A-Za-z0-9._-')"
  say "TAKI:now=$(date '+%Y-%m-%dT%H:%M:%S%z')"
  why=$(key_why "$KEYFILE")
  if [ -z "$why" ]; then
    say "TAKI:key_ok=yes"
    say "TAKI:live_fp=$(fp_of "$KEYFILE")"
  else
    say "TAKI:key_ok=no"
    say "TAKI:key_why=${why}"
  fi
  js=$(jstate)
  say "TAKI:journal=${js}"
  if [ "$js" = started ] || [ "$js" = proved ]; then
    jload
    say "TAKI:j_stamp=${STAMP}"
    say "TAKI:j_old_fp=${OLD_FP}"
    say "TAKI:j_new_fp=${NEW_FP}"
    say "TAKI:j_old_file=${OLD_FILE}"
    if [ -z "$(key_why "$OLD_FILE")" ] && [ "$(fp_of "$OLD_FILE")" = "$OLD_FP" ]; then
      say "TAKI:j_old_file_ok=yes"
    else
      say "TAKI:j_old_file_ok=no"
    fi
    say "TAKI:j_count_before=${COUNT_BEFORE}"
    say "TAKI:j_count_hourly=${COUNT_HOURLY}"
    say "TAKI:j_object=${PROVED_OBJECT}"
    say "TAKI:j_proved_at=${PROVED_AT}"
  fi
  say "TAKI:end=1"
}

# يُخرج المفتاحَ الحيَّ على stdout — إلى متغيّرٍ عند الطالب، لا إلى شاشة — وفقط
# إن كان هو المفتاحَ الذي أثبته آخرُ تبديل.
mode_fetch() {
  if [ -t 1 ]; then say "❌ لا يُطبع المفتاحُ على شاشة." >&2; return "$RC_REFUSED"; fi
  if [ -n "$(key_why "$KEYFILE")" ] || [ "$(jstate)" != proved ] || [ "$(fp_of "$KEYFILE")" != "$(jget new_fp)" ]; then
    say "❌ لا مفتاحَ مُثبَتاً يُسلَّم: المفتاحُ الحيُّ ليس ما أثبته آخرُ تبديل." >&2
    return "$RC_REFUSED"
  fi
  tr -d '[:space:]' < "$KEYFILE"
}

main() {
  local t why js resume=0
  case "$MODE" in probe | fetch | check | rotate) ;; *) say "❌ وضعٌ غيرُ معروف."; exit 2 ;; esac
  [ "$(id -u)" = 0 ] || { say "❌ هذا الجزءُ لا يعمل إلّا بصلاحيّة root (sudo)."; exit "$RC_REFUSED"; }
  if [ "$MODE" = fetch ]; then mode_fetch; exit $?; fi
  if [ "$MODE" = probe ]; then mode_probe; exit 0; fi

  for t in gpg curl python3 sha256sum systemctl flock stat od head tr cut awk mktemp cmp sort fold timeout date grep; do
    command -v "$t" > /dev/null 2>&1 || stop "أداةٌ لازمةٌ غيرُ موجودةٍ على الخادم: ${t}."
  done
  [ -n "$PAR" ] || stop "رابطُ قراءة المستودع لم يصل الخادم."
  is_fp "$EXPECT_FP" || stop "بصمةُ مفتاح ملفّ الماك لم تصل الخادمَ سليمةً."
  BASE="${PAR%%\?*}"
  # تشغيلٌ واحدٌ في المرّة: تشغيلٌ ثانٍ (بعد انقطاع اتصالٍ مثلاً) لا يدخل على عملٍ ما زال جارياً.
  exec 9> "$LOCK"
  flock -n 9 || stop "تبديلٌ آخر يعمل الآن على هذا الخادم — انتظر دقيقتين ثمّ أعِد لصقَ الأمر نفسِه."
  # مجلّدُ عملِ تشغيلٍ سابقٍ قُتل قبل أن ينظّف (قد يحمل نسخةً مفكوكة) يُمحى هنا — والقفلُ في يدنا،
  # في الفحص كما في التبديل: هو ملفّاتُ الأداة المؤقّتة لا حالةُ الخادم، ونسخةٌ مفكوكةٌ لا تنتظر.
  for t in "${WORK_PARENT}"/taki-rotate.*; do
    if [ -d "$t" ] && [ ! -L "$t" ]; then rm -rf "$t"; fi
  done
  W=$(mktemp -d "${WORK_PARENT}/taki-rotate.XXXXXX") || { W=''; stop "تعذّر إنشاءُ مجلّد عملٍ مؤقّت على الخادم."; }

  why=$(key_why "$KEYFILE")
  [ -z "$why" ] || stop "ملفُّ المفتاح ${KEYFILE} ${why}."
  LIVE=$(fp_of "$KEYFILE")
  js=$(jstate)
  say "① الخادم: ملفُّ المفتاح ${KEYFILE} · 600 root:root · 64 محرفاً · بصمتُه ${LIVE:0:8}… · سجلُّ التبديل: ${js}"

  if [ "$js" = started ]; then
    jload
    [ "$EXPECT_FP" = "$OLD_FP" ] || stop "تبديلٌ سابقٌ لم يكتمل، ومفتاحُ ملفّ الماك (${EXPECT_FP:0:8}…) ليس قديمَه (${OLD_FP:0:8}…)."
    if [ "$LIVE" = "$NEW_FP" ]; then
      resume=1
      if [ -n "$(key_why "$OLD_FILE")" ] || [ "$(fp_of "$OLD_FILE")" != "$OLD_FP" ]; then
        say "🔴🔴 تبديلٌ سابقٌ لم يكتمل: الحيُّ هو الجديد غيرُ المثبَت، ونسخةُ المفتاح القديم (${OLD_FILE}) مفقودةٌ أو تغيّرت."
        say "   لا أغيّر شيئاً. انسخ هذا الناتجَ كلَّه وأرسله."
        finish "$RC_CRITICAL"
      fi
      say "   ↪ تبديلٌ سابقٌ (${STAMP}) بدّل المفتاحَ ولم يُثبته — يُكمَل الإثباتُ من هنا، وإن فشل أُعيد القديم."
      if [ "$MODE" = rotate ]; then TXN=swapped; fi
    elif [ "$LIVE" = "$OLD_FP" ]; then
      if [ "$MODE" = rotate ]; then
        clean_dead_attempt
        js=$(jstate)
        say "   ↪ تبديلٌ سابقٌ (${STAMP}) مات قبل أن يبدّل — نظّفتُ بقاياه (سجلُّ التبديل الآن: ${js})."
      else
        resume=2
        say "   ↪ تبديلٌ سابقٌ (${STAMP}) مات قبل أن يبدّل — أمرُ التبديل ينظّف بقاياه أوّلاً."
      fi
    else
      stop "تبديلٌ سابقٌ لم يكتمل، والمفتاحُ الحيّ (${LIVE:0:8}…) ليس قديمَه ولا جديدَه."
    fi
  fi

  case "$js" in
    invalid) stop "على الخادم سجلُّ تبديلٍ تالف (${JOURNAL}) — لا أبني عليه." ;;
    none)
      [ "$LIVE" = "$EXPECT_FP" ] || stop "مفتاحُ الخادم (${LIVE:0:8}…) لا يطابق مفتاحَ ملفّ الماك (${EXPECT_FP:0:8}…)، ولا سجلَّ تبديلٍ يفسّر ذلك."
      ;;
    proved)
      jload
      [ "$LIVE" = "$NEW_FP" ] || stop "المفتاحُ الحيّ (${LIVE:0:8}…) ليس ما سجّله آخرُ تبديل (${NEW_FP:0:8}…)."
      if [ "$MODE" = rotate ]; then
        if [ "$FORCE" != 1 ] || [ "$EXPECT_FP" != "$LIVE" ]; then
          say "✅ التبديلُ مُنجَزٌ ومُثبَتٌ على الخادم منذ ${PROVED_AT} — ولا تبديلَ ثانياً بلا طلبٍ صريح والماكُ على المفتاح نفسِه."
          finish 0
        fi
        say "   ↪ تبديلٌ جديدٌ بطلبٍ صريح، فوق تبديلٍ ناجحٍ سابق (${PROVED_AT})."
      else
        [ "$EXPECT_FP" = "$LIVE" ] || [ "$EXPECT_FP" = "$OLD_FP" ] || stop "مفتاحُ ملفّ الماك (${EXPECT_FP:0:8}…) ليس قديمَ آخر تبديلٍ ولا جديدَه."
      fi
      ;;
  esac

  say "② اكتشافُ سكربتَي النسخ من مؤقّتَي systemd:"
  discover
  wait_idle || stop "نسخةٌ احتياطيّة ما زالت تعمل بعد ${BUSY_WAIT} ثانية — أعِد الأمر بعد انتهائها."
  say "③ لا وحدةَ نسخٍ تعمل الآن (${HOURLY_SERVICE} · ${NIGHTLY_SERVICE})."
  if [ "$resume" != 1 ]; then preproof; fi

  if [ "$MODE" = check ]; then
    if [ "$resume" = 1 ]; then
      say "✅ الخادمُ قابلٌ للإكمال: تبديلٌ سابقٌ بدّل ولم يُثبت، وأمرُ التبديل يُكمله. لم يُغيَّر شيء."
    else
      say "✅ الخادمُ جاهز: السكربتان يذكران ملفَّ المفتاح ويناديان gpg، والمفتاحُ الحاليّ يفكّ أحدثَ نسخةٍ رُفعت به. لم يُغيَّر شيء."
    fi
    finish 0
  fi

  if [ "$resume" != 1 ]; then prepare; fi
  list_bucket "$W/before.tsv" || stop "تعذّر سردُ مستودع النسخ (${LIST_WHY})."
  if [ "$resume" != 1 ]; then
    COUNT_BEFORE=$(count_enc "$W/before.tsv"); COUNT_HOURLY=$(count_hourly "$W/before.tsv")
    jwrite started || stop "تعذّرت كتابةُ سجلّ التبديل (${JOURNAL})."
    # آخرُ ما قبل التبديل: نسخةٌ بدأت للتوّ (المؤقّتُ دقّ أثناء الفحص) تُنتظَر، فلا تُشفَّر بالقديم بعد التبديل.
    wait_idle || stop "نسخةٌ احتياطيّة بدأت للتوّ وما زالت تعمل بعد ${BUSY_WAIT} ثانية — أعِد الأمر بعد انتهائها."
    swap
  fi

  say "⑦ ▶︎ أشغّل نسخةَ الساعة الآن (${HOURLY_SERVICE}) وأنتظر انتهاءها…"
  run_hourly || stop "وحدةُ النسخ الساعيّ لم تنجح: ${RUN_WHY}. (التفصيلُ على الخادم: journalctl -u ${HOURLY_SERVICE})"
  say "   ✅ انتهت الوحدةُ بنجاح."
  prove

  PROVED_AT=$(date '+%Y-%m-%dT%H:%M:%S%z')
  jwrite proved || stop "تعذّرت كتابةُ سجلّ الإثبات (${JOURNAL})."
  TXN=closed
  rm -f "${JOURNAL}.prev"
  sync
  say "⑨ ✅ أُثبت التبديلُ وسُجّل (${JOURNAL}) · كائناتٌ مشفّرة رُفعت قبله بالمفتاح القديم: ${COUNT_BEFORE} — لم يُحذف شيء."
  exit 0
}

main < /dev/null
TAKI_REMOTE_PART_END
}

main "$@"
