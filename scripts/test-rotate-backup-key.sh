#!/bin/bash
# ═══════════════════════════════════════════════════════════════════════════
# اختبارٌ محكمٌ لـsupabase/ops/rotate-backup-key.sh — بلا شبكةٍ خارجيّة ولا خادمٍ
# حقيقيّ ولا مفتاحٍ حقيقيّ. الملفُّ المختبَر يعمل **كما هو بلا تعديل**: مساراتُ الخادم
# تُحوَّل بمتغيّرات TAKI_* يضبطها sudo الوهميّ، كما لو كانت بيئةَ root على جدة.
#
# الحقيقيّ هنا: gpg (تشفيرٌ وفكٌّ فعليّان) · curl على خادم HTTPS محلّيّ يقلّد مستودع
#   Oracle (رابطُ قراءةٍ ورابطُ رفعٍ منفصلان · سردٌ بصفحات) · flock · chattr · awk.
# الوهميّ — وكلُّه صارم، ما لا يعرفه يفشل: ssh · sudo · systemctl · سكربتا النسخ.
# والحالةُ تُقاس بأدوات الاختبار نفسِه (بصمات · فكٌّ مستقلّ · كتلةُ KEYREAD الحقيقيّة
# من escrow-backup-key.sh) لا بما يقوله السكربت عن نفسه. وكلُّ ناتجٍ يُفحص: لا مفتاحَ
# ولا رابطَ فيه، وكلُّ سلسلةٍ ستّ‑عشريّة (٦٤) فيه بصمةُ مفتاحٍ معروف.
#
# الاستعمال:
#   bash scripts/test-rotate-backup-key.sh              ← كلُّ السيناريوهات (متوازيةً بعدد الأنوية)
#   bash scripts/test-rotate-backup-key.sh --mutations  ← الكسراتُ المتعمَّدة: كلُّ كسرةٍ
#        تُحقَن في نسخةٍ من السكربت، ويجب أن يفشل سيناريو بعينه **بالسبب المقصود**
#   bash scripts/test-rotate-backup-key.sh --seal       ← السيناريوهاتُ كلُّها والكسراتُ كلُّها،
#        وعند نجاحهما معاً بلا تخطٍّ يُكتب الختم (scripts/test-rotate-backup-key.seal.json: بصمتا
#        السكربت وهذا الملفّ). و`npm test` يرفض بايتاً تغيّر في أحدهما بعد الختم
#        (scripts/check-rotate-backup-key.js) — فالختمُ لا يُحرَّر باليد.
#   --only=اسم (سيناريو واحد، ومع --mutations كسرةٌ واحدة) · --keep (يُبقي المجلّدَ التجريبيّ)
# كلُّ سيناريو وكلُّ كسرةٍ عمليّةٌ مستقلّةٌ لها مجلّدُها ومستودعُها وgpg‑ها — فلا يرث مشهدٌ حالَ غيره.
# يبدأ فاشلاً (VERDICT=1) ولا يصير 0 إلّا عند آخر حكمٍ في المسار المختار. لا يعتمد على git.
# 🪤 الناتجُ المفكوك في الاختبار ملفٌّ مصطنع (PGDMP + بايتاتٌ عشوائيّة)، لا نسخةُ
#   pg_dump حقيقيّة: السكربتُ يفحص الوسمَ والحجمَ فقط، وهذا ما يُختبَر.
# ═══════════════════════════════════════════════════════════════════════════
set -u
export LC_ALL=C
umask 077
VERDICT=1

HERE=$(cd "$(dirname "$0")" && pwd)
OPS="$HERE/../supabase/ops"
SCRIPT="$OPS/rotate-backup-key.sh"
SELF="$HERE/$(basename "$0")"
SEALFILE="$HERE/test-rotate-backup-key.seal.json"
MUT=0; KEEP=0; ONLY=''; SEAL=0; LISTING=0
for a in "$@"; do
  case "$a" in
    --mutations) MUT=1 ;;
    --seal) SEAL=1 ;;
    --keep) KEEP=1 ;;
    --only=*) ONLY="${a#--only=}" ;;
    *) echo "الاستعمال: bash scripts/test-rotate-backup-key.sh [--mutations | --seal] [--only=اسم] [--keep]"; exit 2 ;;
  esac
done
if [ "$SEAL" = 1 ] && { [ "$MUT" = 1 ] || [ -n "$ONLY" ]; }; then
  echo "الاستعمال: --seal يشغّل كلَّ شيء، فلا يجتمع مع --mutations ولا --only."; exit 2
fi
# البصمتان تُؤخذان عند البدء وتُطابَقان عند الانتهاء: ملفٌّ يُعدَّل أثناء التشغيل لا يُختم.
seal_fp() { sha256sum "$1" | cut -d' ' -f1; }
SEAL_SCRIPT_FP=''; SEAL_SELF_FP=''
if [ "$SEAL" = 1 ]; then SEAL_SCRIPT_FP=$(seal_fp "$SCRIPT"); SEAL_SELF_FP=$(seal_fp "$SELF"); fi

[ "$(id -u)" = 0 ] || { echo "❌ يحتاج root (الجزءُ الخادميّ يرفض غيرَه) — يُشغَّل في حاوية اختبار."; exit 1; }
[ ! -e /root/.taki_backup_key ] || { echo "❌ على هذا الجهاز مفتاحُ نسخٍ حقيقيّ — هذا الاختبارُ لا يُشغَّل على خادمٍ حيّ."; exit 1; }
for t in gpg curl python3 openssl flock setsid sha256sum shasum script chattr ps runuser diff; do
  command -v "$t" > /dev/null 2>&1 || { echo "❌ أداةٌ لازمةٌ للاختبار غيرُ موجودة: ${t} (بلا gpg الحقيقيّ لا يُختبَر الفكّ، ولا أزيّفه)"; exit 1; }
done

SB=$(mktemp -d "${TMPDIR:-/tmp}/taki-rot-test.XXXXXX") || exit 1
W="$SB/w"
SKEY="$W/srv/root/.taki_backup_key"
MHOME="$W/mac/home"
# مسارُ ملفّ مفاتيح الماك يؤخذ من escrow-backup-key.sh نفسِه: لو اختلف مسارُ سكربت التبديل عنه لفشل كلُّ شيء.
MKF=$(HOME="$MHOME"; eval "$(grep -m1 '^KEYS_FILE=' "$OPS/escrow-backup-key.sh")"; printf '%s' "$KEYS_FILE")
KEYREAD=$(sed -n '/^# >>> KEYREAD/,/^# <<< KEYREAD/p' "$OPS/escrow-backup-key.sh")
READER='/^المفتاح:/{getline; gsub(/[[:space:]]/,""); print; exit}'
ONE_CHECK='{ curl -fsSL https://raw.githubusercontent.com/nas10ser/Taki-Phase-Two/<COMMIT>/supabase/ops/rotate-backup-key.sh -o ~/taki-rotate-backup-key.sh && bash ~/taki-rotate-backup-key.sh --check; } 2>&1 | tee ~/Desktop/result.txt'
ONE_ROTATE='{ curl -fsSL https://raw.githubusercontent.com/nas10ser/Taki-Phase-Two/<COMMIT>/supabase/ops/rotate-backup-key.sh -o ~/taki-rotate-backup-key.sh && bash ~/taki-rotate-backup-key.sh; } 2>&1 | tee ~/Desktop/result.txt'

# ما يقوله الجزءُ الخادميّ حين يتجاوز نسخةً رفعتها محاولةٌ تُركت.
SKIP='رفعتها محاولةُ تبديلٍ سابقةٌ تُركت وأُعيد بعدها المفتاحُ القديم'

CHECKS=0; FAILS=0; SKIPS=0; NSCN=0; NRUN=0; RC=0; SCN='-'; OUT=/dev/null
BPID=''; PORT=''; NEWFP=''; KEYREF=''; MAC_AWK=''; SRV_AWK=''; DRV='bash'

stop_strays() {  # يوقف ما شغّله هذا الاختبارُ وحده: رقمُ العمليّة مسجَّل **و**بيئتُها تحمل وسمَ هذا المجلّد
  local p
  [ -f "$SB/pids" ] || return 0
  for p in $(cat "$SB/pids"); do
    if grep -qzF "TAKI_TEST_SB=$SB" "/proc/$p/environ" 2> /dev/null; then pkill -P "$p" 2> /dev/null; kill "$p" 2> /dev/null; fi
  done
  : > "$SB/pids"
}
cleanup() {
  [ -z "$BPID" ] || kill "$BPID" 2> /dev/null
  stop_strays
  gpgconf --homedir "$SB/gnupg" --kill gpg-agent 2> /dev/null
  chattr -R -i "$SB" 2> /dev/null
  if [ "$KEEP" = 1 ]; then echo "(المجلّدُ التجريبيُّ باقٍ: $SB)"; else rm -rf "$SB"; fi
}
trap 'cleanup; exit "$VERDICT"' EXIT
trap 'exit' INT TERM

die() { echo "❌ $*"; exit 1; }
hex() { head -c "$1" /dev/urandom | od -An -v -tx1 | tr -cd '0-9a-f'; }
fpf() { tr -d '[:space:]' < "$1" | sha256sum | cut -d' ' -f1; }
enc() { gpg --homedir "$SB/gnupg" --batch --yes --quiet --symmetric --cipher-algo AES256 --passphrase-file "$1" -o "$3" "$2"; }
dec() { rm -f "$SB/out/plain"; gpg --homedir "$SB/gnupg" --batch --yes --quiet --decrypt --passphrase-file "$1" -o "$SB/out/plain" "$2" 2> /dev/null; }
pgd() { [ "$(head -c 5 "$SB/out/plain" 2> /dev/null)" = PGDMP ]; }
newest() { ls -t "$W"/bucket/hourly/*.tar.gpg | head -n 1; }
mackey() { awk "$READER" "$1"; }  # إلى ملفٍّ أو أنبوبٍ فقط
jst() { if [ -f "$SKEY.rotation" ]; then sed -n 's/^state=//p' "$SKEY.rotation"; else echo none; fi; }
nobj() { find "$W/bucket" -name '*.tar.gpg' | wc -l | tr -d ' '; }
cnt() { ls -d $1 2> /dev/null | wc -l | tr -d ' '; }
left() { cnt "$SKEY.new.* $SKEY.restore.* $SKEY.rotation.tmp.* $SKEY.rotation.prev $W/srv/tmp/taki-rotate.* $W/mac/tmp/taki-rot.* $MKF.tmp.* $MHOME/.taki_backup_key_rotation.tmp.*"; }
knob() { printf '%s\n' "${2-1}" > "$W/knob/$1"; }
wait_remote() { flock -w 90 "$SKEY.rotation.lock" true; }
wait_unit() { flock -w 90 "$W/srv/state/taki-backup-hourly.service.lock" true; }
# كتلةُ KEYREAD الحقيقيّة (من escrow) تحكم: هل ملفُّ الماك $2 يحمل المفتاحَ ذا البصمة $1؟
keyread() { ( HOME="$MHOME"; SERVER_FP="$1"; KEYS_FILE="${2:-$MKF}"; set +u; eval "$KEYREAD" ) > "$SB/out/keyread.txt" 2>&1; }

# ── التأكيدات ──
ok() { CHECKS=$((CHECKS + 1)); }
bad() { CHECKS=$((CHECKS + 1)); FAILS=$((FAILS + 1)); printf '   ✗ [%s] %s\n' "$SCN" "$*"; printf '[%s] %s\n' "$SCN" "$*" >> "$SB/failures"; }
skip() { SKIPS=$((SKIPS + 1)); printf '   ⚠︎ تخطّي [%s]: %s\n' "$SCN" "$*"; }
eq() { if [ "$1" = "$2" ]; then ok; else bad "$3 — المتوقَّع «$2» والمَقيس «$1»"; fi; }
ne() { if [ "$1" != "$2" ]; then ok; else bad "$3 — يجب ألّا يساوي «$2»"; fi; }
rc() { eq "$RC" "$1" "رمزُ الخروج"; }
has() { if grep -qF -- "$1" "$OUT"; then ok; else bad "الناتجُ يخلو من: $1"; fi; }
hasnt() { if grep -qF -- "$1" "$OUT"; then bad "في الناتج ما يجب ألّا يكون: $1"; else ok; fi; }
modes() { eq "$(tr '\n' ' ' < "$W/ssh.log" | sed 's/ $//')" "$1" "تسلسلُ نداءات الخادم"; }
firstline() {
  case "$(grep -A1 '^══════' "$OUT" | sed -n 2p)" in
    "الخادم: جدة · ubuntu@207.127.99.122"*) ok ;;
    *) bad "أوّلُ سطرٍ في الجدول لا يسمّي الخادم" ;;
  esac
}

# ── كشفُ التسرّب: كلُّ مفتاحٍ عرفه الاختبارُ في أيّ وقت + رمزا الرابطين ──
learn() {
  local f k
  {
    for f in "$SB/rtok" "$SB/wtok" "$SB/init.key" "$SB/other.key" "$SKEY" "$SKEY".old-* "$SKEY".abandoned-* "$SKEY".new.*; do
      if [ -f "$f" ]; then tr -d '[:space:]' < "$f"; echo; fi
    done
    for f in "$MKF" "$MKF".before-rotation-*; do
      if [ -f "$f" ]; then mackey "$f"; fi
    done
    cat "$SB/secrets" 2> /dev/null
  } | grep -E '^.{16,}$' | sort -u > "$SB/secrets.n"
  mv "$SB/secrets.n" "$SB/secrets"
  while IFS= read -r k; do printf '%s' "$k" | sha256sum | cut -d' ' -f1; done < "$SB/secrets" | sort -u > "$SB/fps"
}
leaks() { grep -qF -f "$SB/secrets" "$1"; }
noleak() {
  local h
  learn
  if leaks "$1"; then bad "تسرّب: سرٌّ معروفٌ (مفتاحٌ أو رابط) ظهر في الناتج ${1##*/}"; else ok; fi
  for h in $(grep -oE '[0-9a-f]{64}' "$1" | sort -u); do
    if grep -qxF -- "$h" "$SB/fps"; then ok; else bad "تسرّبٌ محتمل: في الناتج سلسلةٌ ستّ‑عشريّة (٦٤) ليست بصمةَ مفتاحٍ معروف"; fi
  done
}

# ── تشغيلُ السكربت كما يشغّله ناصر: بيئةٌ نظيفة، HOME وهميّ، وssh الوهميُّ أوّلُ المسار ──
drv() {
  NRUN=$((NRUN + 1)); OUT="$SB/out/$NRUN.txt"; : > "$W/ssh.log"
  (cd "$W/mac" && exec env -i HOME="$MHOME" PATH="$W/mac/bin:$SB/fake/mac:/usr/bin:/bin" TMPDIR="$W/mac/tmp" $DRV "$SCRIPT" "$@") > "$OUT" 2>&1 < /dev/null
  RC=$?
  noleak "$OUT"
}

# ── قياسُ الحالة كلِّها: state بصمةُ-الخادم بصمةُ-الماك السجلّ عددُ-الكائنات ──
state() {
  eq "$(fpf "$SKEY")" "$1" "بصمةُ مفتاح الخادم"
  eq "$(stat -c '%a %u:%g' "$SKEY")" "600 0:0" "صلاحيّاتُ ملفّ مفتاح الخادم"
  if keyread "$2"; then ok; else bad "كتلةُ KEYREAD لا تقبل ملفَّ الماك على البصمة المتوقَّعة"; fi
  eq "$(ls -ld "$MKF" | cut -c1-10)" "-rw-------" "صلاحيّاتُ ملفّ مفاتيح الماك"
  eq "$(jst)" "$3" "سجلُّ التبديل على الخادم"
  eq "$(nobj)" "$4" "عددُ الكائنات المشفّرة في المستودع"
  eq "$(left)" 0 "بقايا ملفّاتٍ مؤقّتة"
  eq "$(cd "$W/bucket" && sha256sum $SEEDS 2>&1 | sha256sum | cut -c1-64)" "$SEED_SUM" "كائناتُ ما قبل التبديل (يجب ألّا تُمسّ)"
  eq "$(grep -cvE '^(GET read |PUT write )' "$W/access.log")" 0 "طلباتٌ على المستودع غيرُ القراءة والرفع"
}
lite() {  # قياسٌ أخفّ لعوالمَ أُفسد فيها شيءٌ عمداً: الخادمُ لم يتغيّر
  eq "$(fpf "$SKEY" 2> /dev/null)" "$INIT_FP" "بصمةُ مفتاح الخادم"
  eq "$(jst)" none "سجلُّ التبديل على الخادم"
  eq "$(nobj)" "${1:-4}" "عددُ الكائنات المشفّرة في المستودع"
  eq "$(left)" 0 "بقايا ملفّاتٍ مؤقّتة"
}
refused() {  # رفضٌ قبل أيّ تغيير: refused رسالة
  rc 1; has "$1"; has "الخلاصة: ❌ لم يكتمل"; hasnt "SERVER_FP="; state "$INIT_FP" "$INIT_FP" none 4
}
restored() {  # فشلٌ بعد التبديل ثمّ إعادة: restored رسالة عددُ-الكائنات [abandoned|old]
  local a
  rc 1; has "$1"; has "عاد المفتاحُ القديم وأُثبت بالقياس"
  has "لم يُبدَّل المفتاح: فشل الإثباتُ بعد التبديل فأُعيد المفتاحُ القديم تلقائياً"; has "كما كانا قبل هذا التشغيل"; hasnt "SERVER_FP="
  state "$INIT_FP" "$INIT_FP" none "$2"
  eq "$(cnt "$SKEY.old-*")" 0 "نسخةُ المفتاح القديم بعد الإعادة (تُزال: الحيُّ هو القديم)"
  a=$(ls "$SKEY".abandoned-* 2> /dev/null | head -n 1)
  if [ -n "$a" ] && [ "$(stat -c %a "$a")" = 600 ] && [ "$(fpf "$a")" != "$INIT_FP" ]; then ok; else bad "المفتاحُ المتروك لم يُحفظ في ملفٍّ 600"; fi
  case "${3-}" in
    abandoned) if dec "$a" "$(newest)"; then ok; else bad "الكائنُ المرفوعُ أثناء المحاولة لا يُفكّ بالمفتاح المتروك المحفوظ"; fi ;;
    old) if dec "$SKEY" "$(newest)" && pgd; then ok; else bad "الكائنُ المرفوعُ أثناء المحاولة لا يُفكّ بالمفتاح القديم"; fi ;;
  esac
}

# ── العالَم: خادمٌ وهميّ + ماك وهميّ + مستودعٌ فيه ٣ نسخٍ ساعيّة ونسخةٌ ليليّة بالمفتاح الأوّل ──
mkkeys() {  # ملفُّ مفاتيح الماك بالصيغة التي تقرؤها KEYREAD: سطرٌ يبدأ بـ«المفتاح:» والمفتاحُ في السطر التالي
  {
    printf 'TAKI — مفتاحُ تشفير النسخ الاحتياطية (لا يُرسل ولا يُصوَّر)\n\nالمفتاح: (٦٤ محرفاً — سطرٌ واحد)\n  '
    tr -d '[:space:]' < "$1"
    printf '  \n\nملاحظة: يُفكّ به كلُّ ما في مستودع النسخ.\nالمفتاح: هذا السطرُ ليس مفتاحاً ويجب ألّا يُمسّ\nآخرُ سطر\n'
  } > "$MKF"
  chmod 600 "$MKF"
}
world() {
  stop_strays; chattr -R -i "$W" 2> /dev/null; rm -rf "$W"
  mkdir -p "$W/srv/root" "$W/srv/sbin" "$W/srv/units" "$W/srv/state" "$W/srv/tmp" "$W/srv/bin" "$W/mac/bin" "$W/mac/tmp" \
    "$W/knob" "$W/bucket" "$MHOME/.ssh" "${MKF%/*}"
  cat "$SB/init.key" > "$SKEY"; cat "$SB/init.key" > "$W/srv/state/boot.key"
  printf 'https://127.0.0.1:%s/p/%s/n/ns/b/taki-backups/o/\n' "$PORT" "$(cat "$SB/wtok")" > "$W/srv/root/.taki_backup_par"
  printf 'https://127.0.0.1:%s/p/%s/n/ns/b/taki-backups/o/\n' "$PORT" "$(cat "$SB/rtok")" > "$MHOME/.taki_backup_list_par"
  echo dummy > "$MHOME/.ssh/taki_jeddah2"
  mkkeys "$SB/init.key"
  cp -a "$SB/seed/." "$W/bucket/"
  sed "s|@KEYREF@|${KEYREF:-$SKEY}|" "$SB/fake/hourly.tpl" > "$W/srv/sbin/taki-backup-hourly.sh"
  cp "$SB/fake/nightly.tpl" "$W/srv/sbin/taki-backup.sh"; chmod 755 "$W"/srv/sbin/*
  printf '[Unit]\nDescription=TAKI hourly backup\n\n[Timer]\nOnCalendar=*-*-* *:47:00\nPersistent=true\n\n[Install]\nWantedBy=timers.target\n' > "$W/srv/units/taki-backup-hourly.timer"
  printf '[Unit]\nDescription=TAKI hourly backup\n\n[Service]\nType=oneshot\nExecStart=/bin/bash %s/srv/sbin/taki-backup-hourly.sh\n' "$W" > "$W/srv/units/taki-backup-hourly.service"
  printf '[Unit]\nDescription=TAKI nightly backup\n\n[Timer]\nOnCalendar=*-*-* %02d:18:00\nPersistent=true\n\n[Install]\nWantedBy=timers.target\n' $(((10#$(date +%H) + 12) % 24)) > "$W/srv/units/taki-backup.timer"
  printf '[Unit]\nDescription=TAKI nightly backup\n\n[Service]\nType=oneshot\nExecStart=%s/srv/sbin/taki-backup.sh\n' "$W" > "$W/srv/units/taki-backup.service"
  echo active > "$W/srv/state/taki-backup-hourly.timer.state"; echo active > "$W/srv/state/taki-backup.timer.state"
  [ -z "$MAC_AWK" ] || ln -s "$MAC_AWK" "$W/mac/bin/awk"
  [ -z "$SRV_AWK" ] || ln -s "$SRV_AWK" "$W/srv/bin/awk"
  : > "$W/ssh.log"; : > "$W/access.log"
}
mk_rotated() {  # عالَمٌ جرى فيه تبديلٌ ناجح
  world; drv; NEWFP=$(fpf "$SKEY")
  if [ "$RC" = 0 ] && [ "$NEWFP" != "$INIT_FP" ] && [ "$(jst)" = proved ]; then ok; else bad "تعذّر تجهيزُ عالَمٍ مُبدَّل"; fi
}
bg_unit() {  # يشغّل وحدةَ النسخ الساعيّ في الخلفيّة كما لو دقّ مؤقّتُها
  (env -i PATH="$SB/fake/srv:/usr/sbin:/usr/bin:/sbin:/bin" TAKI_TEST_SB="$SB" CURL_CA_BUNDLE="$SB/tls/cert.pem" GNUPGHOME="$SB/gnupg" \
    "$SB/fake/srv/systemctl" start taki-backup-hourly.service > /dev/null 2>&1 &)
  sleep 0.6
}

# ═════════════ التجهيزُ مرّةً واحدة ═════════════
mkdir -p "$SB/tls" "$SB/gnupg" "$SB/fx" "$SB/out" "$SB/seed/hourly" "$SB/fake/mac" "$SB/fake/srv" "$SB/mut"
: > "$SB/pids"; : > "$SB/failures"
openssl req -x509 -newkey rsa:2048 -nodes -keyout "$SB/tls/k.pem" -out "$SB/tls/cert.pem" -days 2 -subj "/CN=127.0.0.1" \
  -addext "subjectAltName=IP:127.0.0.1" > /dev/null 2>&1 || die "تعذّر توليدُ شهادة الخادم المحلّيّ"
hex 16 > "$SB/rtok"; hex 16 > "$SB/wtok"; hex 32 > "$SB/init.key"; hex 32 > "$SB/other.key"
{ printf 'PGDMP'; head -c 120000 /dev/urandom; } > "$SB/fx/dump.bin"
{ printf 'PGDMP'; head -c 500 /dev/urandom; } > "$SB/fx/small.bin"
{ printf 'XXXXX'; head -c 120000 /dev/urandom; } > "$SB/fx/notpg.bin"
INIT_FP=$(fpf "$SB/init.key")
for i in 1 2 3; do
  enc "$SB/init.key" "$SB/fx/dump.bin" "$SB/seed/hourly/taki-hourly-2026122$i-0047.tar.gpg" || die "gpg لا يشفّر"
  sha256sum "$SB/seed/hourly/taki-hourly-2026122$i-0047.tar.gpg" | cut -d' ' -f1 > "$SB/seed/hourly/taki-hourly-2026122$i-0047.sha256"
  touch -d "$((4 - i)) hours ago" "$SB/seed/hourly/taki-hourly-2026122$i-0047.tar.gpg" "$SB/seed/hourly/taki-hourly-2026122$i-0047.sha256"
done
enc "$SB/init.key" "$SB/fx/small.bin" "$SB/seed/taki-20261222.tar.gpg"; touch -d "9 hours ago" "$SB/seed/taki-20261222.tar.gpg"
enc "$SB/other.key" "$SB/fx/dump.bin" "$SB/fx/foreign.tar.gpg"
SEEDS=$(cd "$SB/seed" && find . -type f | sort | tr '\n' ' ')
SEED_SUM=$(cd "$SB/seed" && sha256sum $SEEDS | sha256sum | cut -c1-64)

cat > "$SB/bucket.py" << 'PY'
import datetime, http.server, json, os, re, ssl, sys, time, urllib.parse
W, portf, cert, key, rf, wf = sys.argv[1:7]
RT = open(rf).read().strip(); WT = open(wf).read().strip()
B = os.path.join(W, 'bucket'); K = os.path.join(W, 'knob')
SAFE = re.compile(r'^[A-Za-z0-9._/-]+$')
def knob(n):
    try:
        return open(os.path.join(K, n)).read().strip()
    except OSError:
        return None
def names():
    out = []
    for d, _, fs in os.walk(B):
        out += [os.path.relpath(os.path.join(d, f), B) for f in fs]
    return sorted(out)
def uploaded():
    with open(os.path.join(W, 'access.log')) as f:
        return any(l.startswith('PUT write ') for l in f)
def tc(n):
    t = os.stat(os.path.join(B, n)).st_mtime
    return datetime.datetime.fromtimestamp(t, datetime.timezone.utc).strftime('%Y-%m-%dT%H:%M:%S.') + '%03dZ' % int(t * 1000 % 1000)
class H(http.server.BaseHTTPRequestHandler):
    protocol_version = 'HTTP/1.1'
    def log_message(self, *a):
        pass
    def reply(self, code, body=b''):
        self.send_response(code)
        self.send_header('Content-Length', str(len(body)))
        self.end_headers()
        self.wfile.write(body)
    def who(self):
        u = urllib.parse.urlsplit(self.path)
        m = re.match(r'^/p/([^/]+)/n/ns/b/taki-backups/o/(.*)$', u.path)
        if not m:
            return 'bad', None, ''
        w = 'read' if m.group(1) == RT else 'write' if m.group(1) == WT else 'bad'
        name = urllib.parse.unquote(m.group(2))
        with open(os.path.join(W, 'access.log'), 'a') as f:
            f.write('%s %s %s\n' % (self.command, w, name or '(list)'))
        return w, name, u.query
    def do_GET(self):
        w, name, q = self.who()
        if knob('delay'):
            time.sleep(float(knob('delay')))
        if w != 'read':
            return self.reply(404)
        if name == '':
            if knob('list-fail'):
                return self.reply(503)
            if knob('list-503-once') and uploaded():
                os.remove(os.path.join(K, 'list-503-once'))
                return self.reply(503)
            qs = urllib.parse.parse_qs(q, keep_blank_values=True)
            if qs.get('fields') != ['name,size,timeCreated'] or set(qs) - {'fields', 'start'}:
                return self.reply(400)
            ns = [n for n in names() if n >= qs.get('start', [''])[0]]
            page = int(knob('page') or 1000)
            d = {'objects': [{'name': n, 'size': os.path.getsize(os.path.join(B, n)), 'timeCreated': tc(n)} for n in ns[:page]]}
            if len(ns) > page:
                d['nextStartWith'] = ns[page]
            return self.reply(200, json.dumps(d).encode())
        p = os.path.join(B, name)
        if not SAFE.match(name) or '..' in name or not os.path.isfile(p):
            return self.reply(404)
        if knob('get-fail') and knob('get-fail') in name:
            return self.reply(404)
        return self.reply(200, open(p, 'rb').read())
    def do_PUT(self):
        w, name, q = self.who()
        data = self.rfile.read(int(self.headers.get('Content-Length') or 0))
        if w != 'write' or not name or not SAFE.match(name) or '..' in name:
            return self.reply(403)
        p = os.path.join(B, name)
        os.makedirs(os.path.dirname(p), exist_ok=True)
        with open(p, 'wb') as f:
            f.write(data)
        return self.reply(200)
    def do_DELETE(self):
        self.who()
        return self.reply(405)
srv = http.server.ThreadingHTTPServer(('127.0.0.1', 0), H)
ctx = ssl.SSLContext(ssl.PROTOCOL_TLS_SERVER)
ctx.load_cert_chain(cert, key)
srv.socket = ctx.wrap_socket(srv.socket, server_side=True)
open(portf, 'w').write(str(srv.server_address[1]))
srv.serve_forever()
PY
python3 "$SB/bucket.py" "$W" "$SB/port" "$SB/tls/cert.pem" "$SB/tls/k.pem" "$SB/rtok" "$SB/wtok" > "$SB/bucket.log" 2>&1 &
BPID=$!
i=0; while [ ! -s "$SB/port" ] && [ "$i" -lt 100 ]; do sleep 0.1; i=$((i + 1)); done
PORT=$(cat "$SB/port" 2> /dev/null); [ -n "$PORT" ] || die "تعذّر تشغيلُ خادم المستودع المحلّيّ"

cat > "$SB/fake/mac/ssh" << 'EOF'
#!/bin/bash
# ssh وهميٌّ صارم: يقبل النداءَ الذي يصدره السكربت بحذافيره، وما عداه 255.
W=@SB@/w; K=$W/knob
printf 'ssh %s\n' "$*" >> "$W/ssh.argv"
[ "$#" = 10 ] && [ "$1 $2 $3 $4 $5 $6 $7" = "-o ConnectTimeout=25 -o ServerAliveInterval=15 -o ServerAliveCountMax=8 -i" ] &&
  [ -r "$8" ] && [ "$(stat -c %a "$8")" = 600 ] && [ "$9" = "ubuntu@207.127.99.122" ] && [ "${10}" = "sudo -n bash -s" ] ||
  { echo "fake ssh: unexpected usage" >&2; exit 255; }
[ ! -f "$K/ssh-down" ] || { echo "ssh: connect to host 207.127.99.122 port 22: Operation timed out" >&2; exit 255; }
in=$(mktemp "$W/ssh.in.XXXXXX"); cat > "$in"
mode=$(sed -n '1s/^TAKI_MODE=//p' "$in"); echo "$mode" >> "$W/ssh.log"
[ ! -f "$K/down-$mode" ] || { echo "ssh: connect to host 207.127.99.122 port 22: Operation timed out" >&2; exit 255; }
[ ! -f "$K/noise-$mode" ] || echo "Welcome to Ubuntu 24.04 LTS"
export PATH="$W/srv/bin:@SB@/fake/srv:/usr/sbin:/usr/bin:/sbin:/bin"
if [ -f "$K/drop-$mode" ]; then
  pat=$(cat "$K/drop-$mode"); rm -f "$K/drop-$mode"; mkfifo "$in.fifo"
  (setsid /bin/sh -c "${10}" < "$in" > "$in.fifo" 2>&1 &)
  while IFS= read -r l; do printf '%s\n' "$l"; case "$l" in *"$pat"*) exit 255 ;; esac; done < "$in.fifo"
  exit 255
fi
/bin/sh -c "${10}" < "$in"; rc=$?
rm -f "$in"
[ "$rc" -lt 128 ] || rc=255
exit "$rc"
EOF
cat > "$SB/fake/srv/sudo" << 'EOF'
#!/bin/bash
# sudo وهميّ: يقبل `-n bash -s` وحده، ويصفّر البيئة (كما يفعل sudo) ثمّ يضبط متغيّرات الاختبار.
W=@SB@/w
[ "$*" = "-n bash -s" ] || { echo "fake sudo: unsupported usage: $*" >&2; exit 64; }
[ ! -f "$W/knob/sudo-password" ] || { echo "sudo: a password is required" >&2; exit 1; }
echo $$ > "$W/srv/state/remote.pid"; echo $$ >> @SB@/pids
set -- "PATH=$PATH" "HOME=$W/srv/root" "TAKI_TEST_SB=@SB@" "TAKI_KEYFILE=$W/srv/root/.taki_backup_key" "TAKI_WORK_PARENT=$W/srv/tmp" \
  TAKI_POLL=1 TAKI_LIST_TRIES=2 "CURL_CA_BUNDLE=@SB@/tls/cert.pem" "GNUPGHOME=@SB@/gnupg"
if [ -f "$W/knob/env" ]; then while IFS= read -r l; do set -- "$@" "$l"; done < "$W/knob/env"; fi
if [ -f "$W/knob/not-root" ]; then exec runuser -u nobody -- env -i "$@" bash -s; fi
exec env -i "$@" bash -s
EOF
cat > "$SB/fake/srv/systemctl" << 'EOF'
#!/bin/bash
# systemctl وهميٌّ صارم: الأفعالُ التي يستعملها السكربت فقط، وكلُّ ما عداها يفشل (64).
W=@SB@/w; S=$W/srv/state; U=$W/srv/units; K=$W/knob
# 🪤 نزعُ بادئةٍ من «$*» مباشرةً يُطبَّق على كلّ معاملٍ وحده لا على الجملة ⇒ تُجمع الجملةُ في متغيّرٍ أوّلاً.
A="$*"
st() { cat "$S/$1.state" 2> /dev/null || echo inactive; }
record() {
  if [ "$2" = 0 ]; then echo inactive > "$S/$1.state"; echo success > "$S/$1.result"
  else echo failed > "$S/$1.state"; echo exit-code > "$S/$1.result"; fi
}
case "$*" in
  "--no-pager cat "*)
    u="${A#--no-pager cat }"
    [ -f "$U/$u" ] || { echo "No files found for $u." >&2; exit 1; }
    echo "# /etc/systemd/system/$u"; cat "$U/$u" ;;
  "is-active "*)
    u="${A#is-active }"
    n=$(($(cat "$S/isactive.n" 2> /dev/null || echo 0) + 1)); echo "$n" > "$S/isactive.n"
    if [ "$(cat "$K/kill-at-isactive" 2> /dev/null)" = "$n" ]; then kill -9 "$(cat "$S/remote.pid")"; fi
    s=$(st "$u"); echo "$s"; [ "$s" = active ] ;;
  "start "*)
    u="${A#start }"
    [ -f "$U/$u" ] || { echo "Failed to start $u: Unit $u not found." >&2; exit 5; }
    exec 8>> "$S/$u.lock"
    # وحدةٌ تعمل أصلاً: systemctl start ينضمّ إلى عملها الجاري وينتظره، ولا يبدأ عملاً ثانياً.
    if ! flock -n 8; then flock 8; [ "$(cat "$S/$u.result" 2> /dev/null)" = success ]; exit; fi
    echo $$ >> @SB@/pids
    [ ! -f "$K/lock-mac-keys" ] || chattr +i "$(cat "$K/lock-mac-keys")"
    if [ -f "$K/clobber-old" ]; then for f in "$W"/srv/root/.taki_backup_key.old-*; do cat "$W/srv/root/.taki_backup_key" > "$f"; done; fi
    # مجلّدٌ باسم الملفّ الذي سيُحفظ فيه المفتاحُ المتروك ⇒ حفظُه يتعذّر والإعادةُ تمضي.
    if [ -f "$K/block-abandoned" ]; then for f in "$W"/srv/root/.taki_backup_key.old-*; do mkdir "${f%.old-*}.abandoned-${f##*.old-}"; done; fi
    if [ -f "$K/kill-remote" ]; then kill "-$(cat "$K/kill-remote")" "$(cat "$S/remote.pid")"; rm -f "$K/kill-remote"; fi
    x=$(sed -n 's/^ExecStart=//p' "$U/$u" | head -n 1)
    if grep -q '^Type=simple' "$U/$u"; then
      echo active > "$S/$u.state"; ($x > /dev/null 2>&1; record "$u" $?) &
      exit 0
    fi
    echo activating > "$S/$u.state"
    # 🪤 كما في systemd: العملُ عمليّةُ المدير لا العميل — فمهلةٌ تقتل العميلَ (timeout يقتل مجموعتَه كلَّها) لا توقفه.
    setsid "$0" run-unit "$u" < /dev/null > /dev/null 2>&1 &
    wait "$!"
    [ "$(cat "$S/$u.result")" = success ] || { echo "Job for $u failed because the control process exited with error code." >&2; exit 1; }
    exit 0 ;;
  "run-unit "*)
    u="${A#run-unit }"; echo $$ >> @SB@/pids
    $(sed -n 's/^ExecStart=//p' "$U/$u" | head -n 1); record "$u" "$?" ;;
  "show "*" -p Result --value")
    u="${A#show }"; u="${u% -p Result --value}"; cat "$S/$u.result" 2> /dev/null || echo success ;;
  *) echo "fake systemctl: unsupported: $*" >&2; exit 64 ;;
esac
EOF
cat > "$SB/fake/hourly.tpl" << 'EOF'
#!/bin/bash
# سكربتُ نسخٍ ساعيٍّ وهميّ: يشفّر ملفّاً بـgpg الحقيقيّ ويرفعه بـcurl الحقيقيّ.
# المفتاحُ في @SB@/w/srv/root/.taki_backup_key ← سطرُ تعليقٍ يجب ألّا يحسبه الاكتشاف
set -euo pipefail
KEY_FILE=@KEYREF@
W=@SB@/w; K=$W/knob; S=$W/srv/state
echo $$ >> @SB@/pids
[ ! -f "$K/unit-fail" ] || { echo "fake producer: forced failure" >&2; exit 1; }
t=$(mktemp -d "$S/prod.XXXXXX")
cat "$KEY_FILE" > "$t/k"
[ ! -f "$K/stale-key" ] || cat "$S/boot.key" > "$t/k"
[ ! -f "$K/slow" ] || sleep "$(cat "$K/slow")"
src=@SB@/fx/dump.bin
[ ! -f "$K/small-dump" ] || src=@SB@/fx/small.bin
[ ! -f "$K/not-pgdump" ] || src=@SB@/fx/notpg.bin
[ ! -f "$K/no-upload" ] || { rm -rf "$t"; exit 0; }
n="hourly/taki-hourly-$(date +%Y%m%d-%H%M%S)-$$"
gpg --batch --yes --quiet --symmetric --cipher-algo AES256 --passphrase-file "$t/k" -o "$t/o" "$src"
sha256sum "$t/o" | cut -d' ' -f1 > "$t/h"
[ ! -f "$K/bad-sibling" ] || sha256sum "$src" | cut -d' ' -f1 > "$t/h"
PAR=$(cat "$W/srv/root/.taki_backup_par")
curl -fsS -o /dev/null -T "$t/o" "${PAR}${n}.tar.gpg"
[ -f "$K/no-sibling" ] || curl -fsS -o /dev/null -T "$t/h" "${PAR}${n}.sha256"
rm -rf "$t"
EOF
cat > "$SB/fake/nightly.tpl" << 'EOF'
#!/bin/bash
# سكربتُ النسخ الليليّ الوهميّ: لا يُشغَّل في الاختبار، يُفحص نصُّه فقط.
set -euo pipefail
tar -C / -cf - etc | gpg --batch --yes --symmetric --cipher-algo AES256 --passphrase-file @SB@/w/srv/root/.taki_backup_key -o /dev/null
EOF
cat > "$SB/fake/chmod.signal" << 'EOF'
#!/bin/bash
# chmod وهميٌّ على الماك: يفعل ما يفعله الحقيقيّ، ومتى كان الملفُّ مؤقّتاً بجوار ملفّ المفاتيح **ويخالفه**
# (أي يحمل المفتاحَ الجديد) أرسل إلى السكربت نفسِه الإشارةَ التي في المفتاح mac-signal.
K=@SB@/w/knob; real=/usr/bin/chmod
for f; do :; done
"$real" "$@" || exit
case "$f" in
  "@MKF@".tmp.??????) if ! cmp -s "$f" "@MKF@"; then s=$(cat "$K/mac-signal") && rm "$K/mac-signal" && kill "-$s" "$PPID"; fi ;;
esac
exit 0
EOF
sed -i "s|@SB@|$SB|g; s|@MKF@|$MKF|g" "$SB/fake/mac/ssh" "$SB/fake/srv/sudo" "$SB/fake/srv/systemctl" "$SB/fake/hourly.tpl" "$SB/fake/nightly.tpl" "$SB/fake/chmod.signal"
chmod 755 "$SB/fake/mac/ssh" "$SB/fake/srv/sudo" "$SB/fake/srv/systemctl" "$SB/fake/chmod.signal"

# ═════════════ السيناريوهات ═════════════
t_selftest() {  # أدواتُ الاختبار نفسُها تُكسَر أوّلاً: كاشفُ التسرّب يرى سرّاً، وKEYREAD ترفض بصمةً خاطئة
  world; learn
  { echo "سطرٌ بريء"; cat "$SB/init.key"; echo; } > "$SB/out/leak.txt"
  if leaks "$SB/out/leak.txt"; then ok; else bad "كاشفُ التسرّب لم يرَ مفتاحاً وُضع عمداً"; fi
  echo "سطرٌ بريء $INIT_FP" > "$SB/out/leak.txt"
  if leaks "$SB/out/leak.txt"; then bad "كاشفُ التسرّب يعدّ البصمةَ سرّاً"; else ok; fi
  if keyread "$INIT_FP"; then ok; else bad "KEYREAD لا تقبل ملفَّ الماك الأوّل"; fi
  if keyread "$(fpf "$SB/other.key")"; then bad "KEYREAD قبلت بصمةً خاطئة"; else
    if grep -qF "لا يطابق مفتاح الخادم" "$SB/out/keyread.txt"; then ok; else bad "KEYREAD رفضت لسببٍ غير المقصود"; fi
  fi
  if dec "$SB/other.key" "$W/bucket/hourly/taki-hourly-20261223-0047.tar.gpg"; then bad "gpg الاختبار فكّ بمفتاحٍ خاطئ"; else ok; fi
  if dec "$SKEY" "$W/bucket/hourly/taki-hourly-20261223-0047.tar.gpg" && pgd; then ok; else bad "gpg الاختبار لا يفكّ بذرةً بمفتاحها"; fi
}
t_static() {
  local f n p
  for f in rotate-backup-key.sh escrow-backup-key.sh verify-backup-key.sh; do
    if grep -qF -- "awk '$READER'" "$OPS/$f"; then ok; else bad "سطرُ قارئ المفتاح غيرُ مطابقٍ في ${f}"; fi
    eq "$(grep -m1 '^KEYS_FILE=' "$OPS/$f")" "$(grep -m1 '^KEYS_FILE=' "$OPS/escrow-backup-key.sh")" "سطرُ KEYS_FILE في ${f}"
  done
  eq "$(grep -m1 '^PAR_FILE=' "$SCRIPT")" "$(grep -m1 '^PAR_FILE=' "$OPS/verify-backup-key.sh")" "سطرُ PAR_FILE"
  for f in 'ubuntu@207.127.99.122' '.ssh/taki_jeddah2'; do
    if grep -qF -- "$f" "$OPS/verify-backup-key.sh" && grep -qF -- "$f" "$SCRIPT"; then ok; else bad "ثابتُ الخادم ${f} ليس في السكربتين"; fi
  done
  if bash -n "$SCRIPT" && dash -n "$SCRIPT"; then ok; else bad "صياغةُ السكربت"; fi
  bash "$SCRIPT" --print-remote > "$SB/out/remote.sh"
  if bash -n "$SB/out/remote.sh"; then ok; else bad "صياغةُ الجزء الخادميّ"; fi
  eq "$(tail -n 1 "$SB/out/remote.sh")" 'main < /dev/null' "آخرُ سطرٍ في الجزء الخادميّ"
  eq "$(tail -n 1 "$SCRIPT")" 'main "$@"' "آخرُ سطرٍ في الملفّ هو النداءُ الوحيد"
  eq "$(grep -vE '^[[:space:]]*#' "$SCRIPT" | grep -cP '\$[A-Za-z_][A-Za-z_0-9]*[^\x00-\x7F]')" 0 "متغيّرٌ ملتصقٌ بمحرفٍ غير ASCII"
  eq "$(grep -cE '^[^#]*set -[a-z]*x' "$SCRIPT")" 0 "set -x في السكربت"
  # تنزيلٌ مبتور: لا يُنفَّذ منه شيء (لا نداءَ للخادم ولا جدول)
  world; n=$(wc -c < "$SCRIPT")
  for p in 20 50 80 99; do
    head -c $((n * p / 100)) "$SCRIPT" > "$SB/out/cut.sh"
    (cd "$W/mac" && env -i HOME="$MHOME" PATH="$W/mac/bin:$SB/fake/mac:/usr/bin:/bin" TMPDIR="$W/mac/tmp" bash "$SB/out/cut.sh") > "$SB/out/cut.txt" 2>&1 < /dev/null
    eq "$(wc -l < "$W/ssh.log" | tr -d ' ')-$(grep -c 'الخلاصة' "$SB/out/cut.txt")" "0-0" "ملفٌّ مبتورٌ عند ${p}٪ نُفِّذ منه شيء"
  done
  drv --bogus; rc 2; has "استعمال"; modes ""
  drv --check --again; rc 2; has "لا يجتمعان"; modes ""
}
t_check() {
  world; drv --check; rc 0; firstline
  has "فحصٌ بلا تغيير (--check)"; has "④ ✅ قبل أيّ تغيير"; has "الخادم: كلُّ شروط التبديل متحقّقة"
  has "ما سيفعله أمرُ التبديل الحقيقيّ الآن: تبديلٌ جديد"; has "الخلاصة: ✅ كلُّ البنود خضراء."; hasnt "❌"
  modes "probe check"; state "$INIT_FP" "$INIT_FP" none 4
  eq "$(cnt "$SKEY.*")" 1 "ملفّاتٌ بجوار مفتاح الخادم بعد الفحص (ملفُّ القفل الفارغ وحده)"
  eq "$(cnt "$MKF.*") $(cnt "$MHOME/.taki_backup_key_rotation")" "0 0" "ملفّاتٌ جديدة على الماك بعد الفحص"
}
t_success() {
  local o a b
  world; drv; rc 0; firstline
  NEWFP=$(fpf "$SKEY"); ne "$NEWFP" "$INIT_FP" "بصمةُ المفتاح بعد التبديل"
  has "SERVER_FP=$NEWFP"; has "البصمةُ القديمة: $INIT_FP"; has "البصمةُ الجديدة (ليست سرّاً): $NEWFP"
  has "⑥ 🔁 بُدِّل المفتاحُ ذرّياً"; has "⑨ ✅ أُثبت التبديلُ وسُجّل"; has "الخلاصة: ✅ كلُّ البنود خضراء."; hasnt "❌"
  has "وما زالت في المستودع: 4 (منها ساعيّة: 3) — لم يُحذف شيء"
  modes "probe rotate probe fetch probe"; state "$NEWFP" "$NEWFP" proved 5
  o=$(newest); a=$(ls "$SKEY".old-*)
  if dec "$SKEY" "$o" && pgd; then ok; else bad "الكائنُ الجديد لا يُفكّ بمفتاح الخادم الحيّ"; fi
  mackey "$MKF" > "$SB/out/mk"
  if dec "$SB/out/mk" "$o" && pgd; then ok; else bad "الكائنُ الجديد لا يُفكّ بالمفتاح الذي في ملفّ الماك"; fi
  if dec "$a" "$o"; then bad "المفتاحُ القديم يفكّ الكائنَ الجديد"; else ok; fi
  if dec "$a" "$W/bucket/hourly/taki-hourly-20261223-0047.tar.gpg" && pgd; then ok; else bad "نسخةُ المفتاح القديم لا تفتح نسخةً سابقة"; fi
  eq "$(stat -c '%a %u:%g' "$a") $(fpf "$a")" "600 0:0 $INIT_FP" "نسخةُ المفتاح القديم على الخادم"
  b=$(ls "$MKF".before-rotation-*)
  eq "$(ls -l "$b" | cut -c1-10)" "-rw-------" "صلاحيّاتُ النسخة المؤرَّخة من ملفّ المفاتيح"
  if keyread "$INIT_FP" "$b"; then ok; else bad "النسخةُ المؤرَّخة لا تحمل المفتاحَ القديم"; fi
  eq "$(diff "$b" "$MKF" | grep -c '^[<>]')" 2 "ما تغيّر في ملفّ المفاتيح (سطرٌ واحد = سطران في diff)"
  if keyread "$INIT_FP"; then bad "KEYREAD ما زالت تقبل البصمةَ القديمة"; else ok; fi
  eq "$(grep -c -e "^new_fp=$NEWFP\$" -e '^mac_file=updated$' "$MHOME/.taki_backup_key_rotation")" 2 "السجلُّ المحلّيّ على الماك"
  eq "$(grep -cF -f "$SB/rtok" "$W/ssh.argv")" 0 "رابطُ القراءة في سطر أمر ssh"
}
t_rerun() {
  mk_rotated; drv; rc 0; has "التبديلُ مُنجَزٌ من قبل"; has "SERVER_FP=$NEWFP"; has "الخلاصة: ✅ كلُّ البنود خضراء."
  modes "probe probe"; state "$NEWFP" "$NEWFP" proved 5; eq "$(cnt "$SKEY.old-*")" 1 "نسخُ المفتاح القديم (لا تبديلَ ثانياً)"
  drv --check; rc 0; has "ما سيفعله أمرُ التبديل الحقيقيّ الآن: لا شيء: التبديلُ مُنجَز"; modes "probe check"
  state "$NEWFP" "$NEWFP" proved 5
}
t_again() {
  local f1
  mk_rotated; f1=$NEWFP; drv --again; rc 0; NEWFP=$(fpf "$SKEY"); ne "$NEWFP" "$f1" "بصمةُ التبديل الثاني"
  has "SERVER_FP=$NEWFP"; has "البصمةُ القديمة: $f1"; has "تبديلٌ جديدٌ بطلبٍ صريح"; modes "probe rotate probe fetch probe"
  has "وما زالت في المستودع: 5 (منها ساعيّة: 4)"
  state "$NEWFP" "$NEWFP" proved 6; eq "$(cnt "$SKEY.old-*") $(cnt "$MKF.before-rotation-*")" "2 2" "نسخُ المفاتيح القديمة (خادم · ماك)"
  # تبديلٌ ثالثٌ يفشل: يعود مفتاحُ التبديل الثاني وسجلُّه المُثبَت
  knob unit-fail; drv --again; rc 1; has "عاد المفتاحُ القديم وأُثبت بالقياس"; has "لم يُبدَّل المفتاح: فشل الإثباتُ"
  state "$NEWFP" "$NEWFP" proved 6
}
t_unit_fail() {
  world; knob unit-fail; drv; restored "وحدةُ النسخ الساعيّ لم تنجح" 4; modes "probe rotate probe probe"
  rm -f "$W/knob/unit-fail"; drv; rc 0; NEWFP=$(fpf "$SKEY"); state "$NEWFP" "$NEWFP" proved 5; has "SERVER_FP=$NEWFP"
}
t_stale() { world; knob stale-key; drv; restored "النسخُ ما زال يُشفَّر بالمفتاح القديم" 5 old; }
t_noupload() { world; knob no-upload; drv; restored "ولا كائنَ ساعةٍ جديداً في المستودع" 4; }
t_nosibling() { world; knob no-sibling; drv; restored "تعذّر تنزيلُ ملفّ البصمة المجاور" 5 abandoned; }
t_badsibling() { world; knob bad-sibling; drv; restored "لا تطابق ملفَّ بصمته المرفوع" 5 abandoned; }
t_notpg() { world; knob not-pgdump; drv; restored "ليس نسخةَ PostgreSQL" 5 abandoned; }
t_small() { world; knob small-dump; drv; restored "أصغرُ من عقد المنتِج" 5 abandoned; }
t_timeout() {
  world; knob slow 30; echo "TAKI_UNIT_TIMEOUT=2" > "$W/knob/env"; drv
  restored "لم تنتهِ خلال 2 ثانية" 4; has "قد تكون ما زالت تعمل بالمفتاح المتروك"
}
t_simple() {  # وحدةٌ من نوع simple: `systemctl start` يعود فوراً والعملُ جارٍ ← السكربتُ ينتظر انتهاءه
  world; sed -i 's/^Type=oneshot/Type=simple/' "$W/srv/units/taki-backup-hourly.service"; knob slow 2
  drv; rc 0; NEWFP=$(fpf "$SKEY"); state "$NEWFP" "$NEWFP" proved 5
}
disc() {  # رفضُ الاكتشاف: disc حالة
  local msg
  KEYREF=''
  case "$1" in
    comment) KEYREF="\"$W/srv/root/.taki_backup\"\"_key\"" ;;
    longer) KEYREF="$SKEY.cache" ;;
  esac
  world; KEYREF=''
  msg="لا يقرأ"
  case "$1" in
    inactive) echo inactive > "$W/srv/state/taki-backup-hourly.timer.state"; msg="ليس نشطاً" ;;
    missing) rm "$W/srv/units/taki-backup.timer"; msg="غيرُ موجودٍ على الخادم" ;;
    nogpg) sed -i 's/gpg/gzip/' "$W/srv/sbin/taki-backup.sh" ;;
    binary) sed -i 's|^ExecStart=.*|ExecStart=/usr/bin/true|' "$W/srv/units/taki-backup-hourly.service"; msg="لم أجد سكربتاً نصّيّاً في ExecStart" ;;
    night) sed -i "s|^OnCalendar=.*|OnCalendar=*-*-* $(date +%H):18:00|" "$W/srv/units/taki-backup.timer"; msg="الآن ساعةُ النسخة الليليّة" ;;
  esac
  drv; refused "$msg"; has "لم يُبدَّل المفتاح: رفض الخادمُ التبديلَ قبل أيّ تغيير"; has "لم يُغيَّر شيءٌ على الخادم"
  modes "probe rotate probe probe"
}
t_discovery() { local c; for c in comment longer inactive missing nogpg binary night; do disc "$c"; done; }
pre() {  # الحالُ معطوبةٌ قبل التبديل: pre حالة
  local msg n=4
  world
  case "$1" in
    foreign)
      cp "$SB/fx/foreign.tar.gpg" "$W/bucket/hourly/taki-hourly-29991231-0047.tar.gpg"
      sha256sum "$W/bucket/hourly/taki-hourly-29991231-0047.tar.gpg" | cut -d' ' -f1 > "$W/bucket/hourly/taki-hourly-29991231-0047.sha256"
      msg="المفتاحُ الحاليّ نفسُه لا يفكّ نسخةَ الساعة hourly/taki-hourly-29991231-0047.tar.gpg"; n=5 ;;
    empty) rm -f "$W"/bucket/hourly/*; msg="لا توجد أيُّ نسخةِ ساعةٍ في المستودع"; n=1 ;;
    list503) knob list-fail; msg="تعذّر سردُ مستودع النسخ (curl أعاد 22" ;;
    token) sed -i 's|/p/[^/]*/|/p/0123456789abcdef0123456789abcdef/|' "$MHOME/.taki_backup_list_par"; msg="تعذّر سردُ مستودع النسخ (curl أعاد 22" ;;
    rng) echo "TAKI_RANDOM_SOURCE=/dev/zero" > "$W/knob/env"; msg="ضعيفُ العشوائيّة" ;;
    sibling) rm "$W/bucket/hourly/taki-hourly-20261223-0047.sha256"; msg="تعذّر تنزيلُ ملفّ البصمة المجاور" ;;
  esac
  drv; rc 1; has "$msg"; has "لم يُغيَّر شيءٌ على الخادم"; has "لم يُبدَّل المفتاح: رفض الخادمُ التبديلَ قبل أيّ تغيير"; lite "$n"
  if keyread "$INIT_FP"; then ok; else bad "ملفُّ الماك تغيّر"; fi
}
t_preproof() { local c; for c in foreign empty list503 token rng sibling; do pre "$c"; done; }
t_busy() {
  world; knob slow 3; bg_unit; rm -f "$W/knob/slow"
  drv; rc 0; has "نسخةٌ احتياطيّة تعمل الآن على الخادم — أنتظر انتهاءها"; NEWFP=$(fpf "$SKEY"); state "$NEWFP" "$NEWFP" proved 6
  world; knob slow 30; bg_unit; echo "TAKI_BUSY_WAIT=2" > "$W/knob/env"
  drv; refused "ما زالت تعمل بعد 2 ثانية"
}
macpre() {  # رفضٌ على الماك قبل أيّ اتصال: macpre حالة
  local msg
  world
  case "$1" in
    nokey) rm "$MHOME/.ssh/taki_jeddah2"; msg="مفتاحُ الدخول للخادم غيرُ موجود" ;;
    nofile) rm "$MKF"; msg="ملفُّ المفاتيح غيرُ موجود" ;;
    mode) chmod 644 "$MKF"; msg="وليست 600" ;;
    nolabel) sed -i 's/^المفتاح:/المفتاح :/' "$MKF"; msg="لم أجد سطر «المفتاح:» في ملفّ المفاتيح" ;;
    short) sed -i "4s/.*/$(printf 'a%.0s' $(seq 63))/" "$MKF"; msg="ليس ٦٤ محرفاً (طولُه 63)" ;;
    nopar) rm "$MHOME/.taki_backup_list_par"; msg="رابطُ قراءة مستودع النسخ مفقود" ;;
    parshape) echo "http://127.0.0.1:1/p/x/n/ns/b/taki-backups/o/" > "$MHOME/.taki_backup_list_par"; msg="ليس بالشكل المتوقَّع" ;;
    parchar) echo "https://127.0.0.1:1/p/x'y/n/ns/b/taki-backups/o/" > "$MHOME/.taki_backup_list_par"; msg="يحمل محرفاً غيرَ متوقَّع" ;;
  esac
  drv; rc 1; has "$msg"; has "الخلاصة: ❌ لم يكتمل"; modes ""; lite 4
}
t_macpre() { local c; for c in nokey nofile mode nolabel short nopar parshape parchar; do macpre "$c"; done; }
t_mismatch() {
  world; mkkeys "$SB/other.key"; drv; rc 1; has "لا يطابق مفتاحَ الخادم"; has "ولا سجلَّ تبديلٍ على الخادم يفسّر ذلك"; modes "probe"; lite 4
}
t_locked() {  # مكانُ ملفّ المفاتيح لا يقبل الكتابة: يُكشف **قبل** أن يُبدَّل شيءٌ على الخادم
  world; chattr +i "${MKF%/*}"; drv; chattr -i "${MKF%/*}"
  refused "مجلّدُ ملفّ المفاتيح لا يقبل الكتابة"; modes "probe"
  world; chattr +i "$MKF"; drv; chattr -i "$MKF"
  refused "ملفُّ المفاتيح لا يقبل الاستبدال"; modes "probe"
}
t_late() {  # الملفُّ يُقفل **بعد** الفحص وأثناء التبديل: الخادمُ بُدِّل والماك لم يُحدَّث ← حالةٌ متّسقة ورسالةٌ دقيقة ثمّ إكمال
  local b
  world; knob lock-mac-keys "$MKF"; drv; chattr -i "$MKF"; rm -f "$W/knob/lock-mac-keys"
  rc 1; NEWFP=$(fpf "$SKEY"); ne "$NEWFP" "$INIT_FP" "بصمةُ الخادم بعد التبديل"
  has "ملفُّ المفاتيح على الماك ما زال على المفتاح القديم: تعذّر استبدالُ ملفّ المفاتيح"
  has "أعِد لصقَ الأمر نفسِه — لن يبدّل مرّةً ثانية"; hasnt "SERVER_FP="; has "الخلاصة: ❌ لم يكتمل"
  state "$NEWFP" "$INIT_FP" proved 5
  eq "$(grep -c '^mac_file=pending$' "$MHOME/.taki_backup_key_rotation")" 1 "السجلُّ المحلّيّ: لم يصل الملفَّ بعد"
  # نسخةٌ مؤرَّخة باسمٍ مطابق لا تحمل القديم ← يرفض ولا يكتب فوقها
  b=$(ls "$MKF".before-rotation-*); cp "$b" "$SB/out/b.keep"; sed -i "4s/.*/$(printf 'b%.0s' $(seq 64))/" "$b"
  drv; rc 1; has "موجودةٌ ولا تحمل المفتاحَ القديم"; state "$NEWFP" "$INIT_FP" proved 5
  cat "$SB/out/b.keep" > "$b"; rm -f "$SB/out/b.keep"
  drv; rc 0; has "نقلُ المفتاح الجديد إلى ملفّ المفاتيح"; has "SERVER_FP=$NEWFP"; modes "probe fetch probe"
  state "$NEWFP" "$NEWFP" proved 5; eq "$(cnt "$SKEY.old-*")" 1 "نسخُ المفتاح القديم (تبديلٌ واحد)"
  eq "$(grep -c '^mac_file=updated$' "$MHOME/.taki_backup_key_rotation")" 1 "السجلُّ المحلّيّ بعد الإكمال"
}
t_drop() {  # انقطاعُ ssh بعد التبديل: الخادمُ يُكمل وحده، وتشغيلٌ ثانٍ أثناء عمله يُرفَض بالقفل، ثمّ إكمال
  world; knob slow 6; knob drop-rotate "⑥"
  drv; rc 1; has "انقطع الاتصالُ بالخادم أثناء التبديل"; has "انتظر دقيقتين ثمّ أعِد لصقَ الأمر نفسِه"; hasnt "SERVER_FP="
  drv; rc 1; has "تبديلٌ آخر يعمل الآن على هذا الخادم"
  wait_remote; rm -f "$W/knob/slow"
  eq "$(jst)" proved "سجلُّ التبديل بعد أن أكمل الخادمُ وحده"
  drv; rc 0; modes "probe fetch probe"; NEWFP=$(fpf "$SKEY"); state "$NEWFP" "$NEWFP" proved 5; has "SERVER_FP=$NEWFP"
  eq "$(cnt "$SKEY.old-*")" 1 "نسخُ المفتاح القديم (تبديلٌ واحد)"
}
t_kill_after() {  # الخادمُ قُتل (SIGKILL) بعد التبديل وقبل الإثبات ← التشغيلُ التالي يُكمل الإثبات
  world; knob kill-remote KILL; drv; wait_unit
  rc 1; has "التبديلُ على الخادم لم يكتمل"; eq "$(jst)" started "سجلُّ التبديل بعد القتل"
  ne "$(fpf "$SKEY")" "$INIT_FP" "المفتاحُ الحيّ بعد القتل (الجديدُ غيرُ المثبَت)"
  if keyread "$INIT_FP"; then ok; else bad "ملفُّ الماك تغيّر قبل الإثبات"; fi
  drv --check; rc 0; has "قابلٌ للإكمال"; eq "$(jst)" started "الفحصُ لا يغيّر السجلّ"
  drv; rc 0; has "يُكمَل الإثباتُ من هنا"; NEWFP=$(fpf "$SKEY"); state "$NEWFP" "$NEWFP" proved 6
  has "وما زالت في المستودع: 4 (منها ساعيّة: 3)"; eq "$(cnt "$SKEY.old-*")" 1 "نسخُ المفتاح القديم (تبديلٌ واحد)"
  # والإكمالُ الذي يفشل يُعيد القديم
  world; knob kill-remote KILL; drv; wait_unit; knob unit-fail; drv
  rc 1; has "عاد المفتاحُ القديم وأُثبت بالقياس"; state "$INIT_FP" "$INIT_FP" none 5
}
t_kill_before() {  # الخادمُ قُتل بعد التجهيز وقبل التبديل ← بقاياه تُنظَّف ثمّ تبديلٌ جديد
  world; knob kill-at-isactive 5; drv; rm -f "$W/knob/kill-at-isactive"
  rc 1; eq "$(jst) $(fpf "$SKEY")" "started $INIT_FP" "بعد القتل: السجلُّ بدأ والحيُّ هو القديم"
  eq "$(cnt "$SKEY.new.*")" 1 "مرشَّحٌ لم يصر مفتاحاً (بقيّةُ المحاولة الميّتة)"
  drv --check; rc 0; has "مات قبل أن يبدّل — أمرُ التبديل ينظّف بقاياه أوّلاً"; eq "$(cnt "$SKEY.new.*")" 1 "الفحصُ لا ينظّف"
  drv; rc 0; has "نظّفتُ بقاياه"; NEWFP=$(fpf "$SKEY"); state "$NEWFP" "$NEWFP" proved 5
  eq "$(cnt "$SKEY.old-*")" 1 "نسخُ المفتاح القديم"
}
t_term() {  # إشارةُ إنهاءٍ (TERM) والمفتاحُ الجديد لم يُثبَت ← يُعاد القديم عند الخروج ويُقال أين المتروك، والأمرُ نفسُه يُعاد فوراً
  local a o
  world; knob kill-remote TERM; drv
  rc 1; has "خروجٌ غيرُ متوقَّع والمفتاحُ الجديد لم يُثبَت — أُعيد القديم"; has "لم يُبدَّل المفتاح: فشل الإثباتُ"
  state "$INIT_FP" "$INIT_FP" none 5
  a=$(ls "$SKEY".abandoned-* 2> /dev/null | head -n 1); o=$(newest)
  if [ -n "$a" ] && dec "$a" "$o" && pgd; then ok; else bad "الكائنُ المرفوعُ قبل الإشارة لا يُفكّ بالمفتاح المتروك المحفوظ"; fi
  has "والمفتاحُ المتروك محفوظٌ (600 root) لأنه قد يكون شفّر كائناً رُفع أثناء المحاولة: $a"
  # الكائنُ المتروك سليمٌ ومعه ملفُّ بصمته: يسقط على الفكّ لا على التنزيل ← يُتجاوز بدليل المفتاح المتروك
  drv --check; rc 0; has "④ ℹ️  ${o#"$W/bucket/"} $SKIP"; state "$INIT_FP" "$INIT_FP" none 5
  drv; rc 0; NEWFP=$(fpf "$SKEY"); state "$NEWFP" "$NEWFP" proved 6; has "SERVER_FP=$NEWFP"
}
t_walkback() {  # محاولاتٌ رفعت نسخاً بمفاتيحها ثمّ أُعيد القديم: الأمرُ نفسُه يتجاوز نسخَها بدليل ولا ينتظر ساعةً كاملة
  world; knob no-sibling; drv; restored "تعذّر تنزيلُ ملفّ البصمة المجاور" 5 abandoned
  drv; rc 1; has "$SKIP"; has "عاد المفتاحُ القديم وأُثبت بالقياس"; state "$INIT_FP" "$INIT_FP" none 6
  eq "$(cnt "$SKEY.abandoned-*")" 2 "المفاتيحُ المتروكة المحفوظة (محاولتان)"
  rm -f "$W/knob/no-sibling"
  drv --check; rc 0; eq "$(grep -cF -- "$SKIP" "$OUT")" 2 "ما يُتجاوز من نسخ المحاولتين (لكلٍّ مفتاحُها)"
  has "الخلاصة: ✅ كلُّ البنود خضراء."; state "$INIT_FP" "$INIT_FP" none 6
  drv; rc 0; NEWFP=$(fpf "$SKEY"); state "$NEWFP" "$NEWFP" proved 7; has "SERVER_FP=$NEWFP"
  has "تفتح النسخَ السابقة (جُرّبت على hourly/taki-hourly-20261223-0047.tar.gpg)"
  # مهلةٌ قتلت العميلَ لا الوحدة: ترفع بعد إعادة القديم نسخةً بالمفتاح المتروك
  world; knob slow 5; echo "TAKI_UNIT_TIMEOUT=2" > "$W/knob/env"; drv; restored "لم تنتهِ خلال 2 ثانية" 4
  wait_unit; rm -f "$W/knob/slow" "$W/knob/env"; eq "$(nobj)" 5 "الوحدةُ التي تجاوزت المهلةَ أكملت ورفعت"
  if dec "$SKEY" "$(newest)"; then bad "المشهدُ لم يقع: ما رُفع بعد المهلة يفكّه القديم"; else ok; fi
  drv; rc 0; has "$SKIP"; NEWFP=$(fpf "$SKEY"); state "$NEWFP" "$NEWFP" proved 6
}
t_walkstop() {  # التجاوزُ لا يمرّ بلا دليل: نسخةٌ لم تُنزَّل · ولا نسخةَ قبلها · ومفتاحٌ متروكٌ لم يُحفظ
  world; knob no-sibling; drv; restored "تعذّر تنزيلُ ملفّ البصمة المجاور" 5 abandoned; rm -f "$W/knob/no-sibling"
  knob get-fail 20261223; drv --check; rc 1; has "تعذّر تنزيلُ hourly/taki-hourly-20261223-0047.tar.gpg (curl أعاد 22)"
  eq "$(grep -cF -- "$SKIP" "$OUT")" 1 "ما يُتجاوز (نسخةُ المحاولة وحدها، لا التي لم تُنزَّل)"; state "$INIT_FP" "$INIT_FP" none 5
  rm -f "$W/knob/get-fail" "$W"/bucket/hourly/taki-hourly-2026122?-0047.*
  drv; rc 1; has "لا نسخةَ ساعةٍ في المستودع يفكّها المفتاحُ الحاليّ: كلُّ ما فيه (1) رفعته محاولاتُ تبديلٍ تُركت"; has "لم يُغيَّر شيءٌ على الخادم"; lite 2
  world; knob block-abandoned; knob not-pgdump; drv; rc 1; has "ليس نسخةَ PostgreSQL"; has "عاد المفتاحُ القديم وأُثبت بالقياس"
  has "تعذّر حفظُ المفتاح المتروك"; hasnt "والمفتاحُ المتروك محفوظٌ"; state "$INIT_FP" "$INIT_FP" none 5
  rm -f "$W/knob/block-abandoned" "$W/knob/not-pgdump"
  drv --check; rc 1; has "المفتاحُ الحاليّ نفسُه لا يفكّ نسخةَ الساعة"; hasnt "$SKIP"; state "$INIT_FP" "$INIT_FP" none 5
}
t_flaky() {  # تعثّرٌ عابرٌ واحد (503) في السرد بعد الرفع: يُعاد الطلبُ، ولا يُعاد المفتاحُ القديم
  world; knob list-503-once; drv; hasnt "تعذّر سردُ المستودع بعد الرفع"; rc 0
  eq "$(cnt "$W/knob/list-503-once")" 0 "التعثّرُ حُقن فعلاً (مفتاحُه يُمحى عند وقوعه)"
  NEWFP=$(fpf "$SKEY"); state "$NEWFP" "$NEWFP" proved 5; has "SERVER_FP=$NEWFP"
}
t_macsignal() {  # إشارةٌ والملفُّ المؤقّت بجوار ملفّ المفاتيح يحمل المفتاحَ الجديد: لا يبقى منه شيء، والأمرُ نفسُه يُكمل
  local s
  for s in INT TERM HUP; do
    world; cp "$SB/fake/chmod.signal" "$W/mac/bin/chmod"; knob mac-signal "$s"; drv
    rc 130; eq "$(cnt "$W/knob/mac-signal")" 0 "الإشارةُ أُرسلت فعلاً ($s)"; hasnt "الخلاصة"
    NEWFP=$(fpf "$SKEY"); ne "$NEWFP" "$INIT_FP" "بصمةُ الخادم بعد التبديل"; state "$NEWFP" "$INIT_FP" proved 5
    drv; rc 0; modes "probe fetch probe"; has "SERVER_FP=$NEWFP"; state "$NEWFP" "$NEWFP" proved 5
  done
}
t_leftovers() {  # بقايا تشغيلٍ قُتل بلا تنظيف (kill -9 · كهرباء): نسخةُ ملفّ المفاتيح على الماك ومجلّدُ العمل على الخادم — الفحصُ يمحوها
  world; cp "$MKF" "$MKF.tmp.Ab12Cd"; echo x > "$MHOME/.taki_backup_key_rotation.tmp.Ef34Gh"; echo keep > "$MKF.tmp.mine"
  mkdir "$W/srv/tmp/taki-rotate.dead01"; cat "$SB/fx/dump.bin" > "$W/srv/tmp/taki-rotate.dead01/pre.plain"
  drv --check; rc 0
  eq "$(cnt "$MKF.tmp.Ab12Cd $MHOME/.taki_backup_key_rotation.tmp.Ef34Gh")" 0 "نسخُ الماك المؤقّتة المنسيّة"
  eq "$(cnt "$W/srv/tmp/taki-rotate.*")" 0 "مجلّدُ عملِ تشغيلٍ قُتل على الخادم"
  eq "$(cat "$MKF.tmp.mine" 2> /dev/null)" keep "ملفٌّ ليس من ملفّات الأداة لا يُمسّ"; rm -f "$MKF.tmp.mine"
  has "🧹 مُحيت نسخةٌ مؤقّتة"; state "$INIT_FP" "$INIT_FP" none 4
}
t_critical() {  # نسخةُ المفتاح القديم تفسد أثناء المحاولة ← لا إعادةَ ممكنة: رمزٌ 30 ورسالةٌ حمراء لا تطلب إعادةَ المحاولة
  world; knob clobber-old; drv
  rc 1; has "المفتاحُ القديم لم يُرفَض على الكائن الجديد كما يجب (gpg: okay)"; has "🔴🔴 تعذّرت إعادةُ المفتاح القديم"
  has "لا تُعد المحاولة ولا تفعل شيئاً آخر"; hasnt "SERVER_FP="; eq "$(jst)" started "سجلُّ التبديل"
  if keyread "$INIT_FP"; then ok; else bad "ملفُّ الماك تغيّر والتبديلُ لم يُثبَت"; fi
  rm -f "$W/knob/clobber-old"; drv; rc 1; has "مفقودةٌ أو تغيّرت"; has "لا تُعد المحاولة"; eq "$(nobj)" 5 "لا رفعَ جديداً في الحالة الحرجة"
}
t_noise() {  # ما يصل من الخادم عند الجلب ليس المفتاحَ وحده ← لا يُكتب شيء
  world; knob noise-fetch; drv; rc 1; has "ما وصل من الخادم ليس المفتاحَ المُثبَت"; has "لم أكتب شيئاً"
  NEWFP=$(fpf "$SKEY"); state "$NEWFP" "$INIT_FP" proved 5
  rm -f "$W/knob/noise-fetch"; knob down-fetch; drv; rc 1; has "تعذّر جلبُ المفتاح الجديد من الخادم (الرمز 255)"; state "$NEWFP" "$INIT_FP" proved 5
  rm -f "$W/knob/down-fetch"; drv; rc 0; state "$NEWFP" "$NEWFP" proved 5; has "SERVER_FP=$NEWFP"
}
t_pages() { world; knob page 2; drv; rc 0; NEWFP=$(fpf "$SKEY"); state "$NEWFP" "$NEWFP" proved 5; has "وما زالت في المستودع: 4 (منها ساعيّة: 3)"; }
t_argv() {  # رابطُ القراءة لا يظهر في سطر أيّ عمليّة: مراقِبٌ يأخذ عيّناتٍ من `ps` طوال التبديل
  local sp
  world; knob delay 0.2; touch "$SB/sampling"
  (while [ -f "$SB/sampling" ]; do ps -eo args= | grep -cF -f "$SB/rtok"; sleep 0.05; done > "$SB/samples") &
  sp=$!
  drv; rm -f "$SB/sampling"; wait "$sp"
  rc 0
  if [ "$(wc -l < "$SB/samples")" -ge 20 ]; then ok; else bad "المراقِبُ لم يأخذ عيّناتٍ كافية"; fi
  eq "$(grep -cv '^0$' "$SB/samples")" 0 "رابطُ القراءة ظهر في قائمة العمليّات (عيّناتٌ فيها الرمز)"
  bash -c 'sleep 0.8; :' "$(cat "$SB/rtok")" &
  sp=$!
  # 🪤 `wait` بلا رقمٍ ينتظر كلَّ أبناء هذه الصدَفة — ومنهم خادمُ المستودع الذي لا ينتهي — فيتعلّق الاختبارُ هنا إلى الأبد.
  sleep 0.3; eq "$(ps -eo args= | grep -cF -f "$SB/rtok")" 1 "الضابطُ الموجب: المراقِبُ يرى رمزاً وُضع عمداً في سطر أمر"; wait "$sp"
}
t_tty() {
  local e
  mk_rotated
  { echo "TAKI_MODE=fetch"; bash "$SCRIPT" --print-remote; } > "$W/r.sh"
  e="env -i PATH=$SB/fake/srv:/usr/sbin:/usr/bin:/sbin:/bin TAKI_KEYFILE=$SKEY bash $W/r.sh"
  NRUN=$((NRUN + 1)); OUT="$SB/out/$NRUN.txt"
  script -qec "$e" /dev/null > "$OUT" 2>&1 < /dev/null; RC=$?
  noleak "$OUT"; rc 10; has "لا يُطبع المفتاحُ على شاشة"
  $e > "$SB/out/fetched" 2> "$OUT"; RC=$?; rc 0
  eq "$(wc -c < "$SB/out/fetched" | tr -d ' ') $(fpf "$SB/out/fetched")" "64 $NEWFP" "المفتاحُ المسلَّم بلا شاشة (طولُه وبصمتُه)"
  rm -f "$SB/out/fetched"
  world; { echo "TAKI_MODE=fetch"; bash "$SCRIPT" --print-remote; } > "$W/r.sh"
  $e > "$SB/out/fetched" 2> "$OUT"; RC=$?; rc 10; has "لا مفتاحَ مُثبَتاً يُسلَّم"
  eq "$(wc -c < "$SB/out/fetched" | tr -d ' ')" 0 "ما سُلِّم بلا إثبات"
}
t_access() {
  world; knob ssh-down; drv; rc 1; has "تعذّر الاتصالُ بالخادم (ssh أعاد 255)"; has "لم يُغيَّر شيء"; lite 4
  world; knob sudo-password; drv; rc 1; has "قد يكون sudo يطلب كلمةَ مرور"; lite 4
  world; knob not-root; drv; rc 1; has "الخادمُ لم يُجب كما يُنتظر (الرمز 10)"; lite 4
}
t_srvkey() {
  world; chmod 644 "$SKEY"; drv; rc 1; has "ملفُّ المفتاح على الخادم ليس سليماً: صلاحيّاتُه 644 لا 600"; modes "probe"
  world; mv "$SKEY" "$SKEY.real"; ln -s "$SKEY.real" "$SKEY"; drv; rc 1; has "رابطٌ رمزيّ"; modes "probe"
  world; head -c 63 "$SB/init.key" > "$SKEY"; drv; rc 1; has "طولُه 63 محرفاً لا 64"; modes "probe"; eq "$(nobj)" 4 "لا رفع"
}
t_journal() {
  world; echo garbage > "$SKEY.rotation"; drv; rc 1; has "سجلُّ التبديل على الخادم تالف"; modes "probe"; eq "$(fpf "$SKEY")" "$INIT_FP" "بصمةُ الخادم"
  mk_rotated; cat "$SB/other.key" > "$SKEY"; drv; rc 1; has "ليس ما سجّله آخرُ تبديل"; modes "probe"; eq "$(nobj)" 5 "لا رفع"
  mk_rotated; mkkeys "$SB/other.key"; drv; rc 1; has "ليس قديمَ آخر تبديلٍ ولا جديدَه"; modes "probe"; eq "$(fpf "$SKEY")" "$NEWFP" "بصمةُ الخادم"
}
t_rehearse() {  # عطبٌ محقونٌ في كاتب ملفّ المفاتيح: «التجربة» توقفه قبل أن يُمسّ الخادم
  local m="$SB/out/broken-writer.sh" keep="$SCRIPT"
  sed 's|^    { print }$|    { print; if (NR == 3) print "x" }|' "$keep" > "$m"
  if cmp -s "$keep" "$m"; then bad "لم يُحقَن العطب"; return; fi
  world; SCRIPT="$m"; drv; SCRIPT="$keep"
  rc 1; has "تجربةُ تبديل سطر المفتاح على نسخةٍ مؤقّتة فشلت: تغيّر في الملفّ غيرُ سطر المفتاح"; has "لم يُمسَّ الخادمُ ولا الملفُّ الحقيقيّ"
  modes ""; state "$INIT_FP" "$INIT_FP" none 4
}
t_crlf() {  # ملفُّ مفاتيحٍ بنهايات أسطر ويندوز: يُقرأ ويُبدَّل فيه سطرٌ واحد والباقي كما هو
  local n
  world; sed -i 's/$/\r/' "$MKF"; n=$(grep -c "$(printf '\r')\$" "$MKF")
  drv; rc 0; NEWFP=$(fpf "$SKEY"); state "$NEWFP" "$NEWFP" proved 5
  eq "$(grep -c "$(printf '\r')\$" "$MKF")" "$((n - 1))" "أسطرٌ بقيت بنهاية ويندوز"
}
variant() {  # variant صدَفة awk-الماك awk-الخادم
  local s="${1%% *}"
  if ! command -v "$s" > /dev/null 2>&1 || { [ -n "$2" ] && [ ! -x "$2" ]; } || { [ -n "$3" ] && [ ! -x "$3" ]; }; then skip "غيرُ موجود: $1 / $2 / $3"; return; fi
  DRV="$1"; MAC_AWK="$2"; SRV_AWK="$3"; world; drv; DRV='bash'; MAC_AWK=''; SRV_AWK=''
  rc 0; NEWFP=$(fpf "$SKEY"); state "$NEWFP" "$NEWFP" proved 5; has "SERVER_FP=$NEWFP"
}
t_shells() {  # الجزءُ الأوّل بصدَفاتٍ وawk مختلفة (أقربُها لـmacOS: awk الأصليّ BWK)
  variant "bash --posix" /usr/bin/original-awk ''
  variant dash /usr/bin/gawk /usr/bin/gawk
  variant "busybox ash" /usr/bin/busybox ''
  variant bash /usr/bin/mawk /usr/bin/mawk
}
t_oneliner() {  # الأمرُ الملصوق نفسُه تحت zsh (صدَفة ناصر)، وcurl وهميٌّ ينسخ الملفَّ المحلّيّ
  local cmd
  command -v zsh > /dev/null 2>&1 || { skip "zsh غيرُ موجود"; return; }
  for cmd in "$ONE_CHECK" "$ONE_ROTATE"; do
    if grep -qF -- "$cmd" "$OPS/RECOVERY.md"; then ok; else bad "الأمرُ الملصوق ليس في RECOVERY.md حرفياً"; fi
  done
  world
  {
    echo '#!/bin/bash'
    echo '[ "$#" = 4 ] && [ "$1" = -fsSL ] && [ "$3" = -o ] || { echo "fake curl: unexpected usage" >&2; exit 2; }'
    echo 'case "$2" in https://raw.githubusercontent.com/nas10ser/Taki-Phase-Two/????????????????????????????????????????/supabase/ops/rotate-backup-key.sh) ;; *) echo "fake curl: unexpected url" >&2; exit 22 ;; esac'
    echo "cp '$SCRIPT' \"\$4\""
  } > "$W/mac/bin/curl"; chmod 755 "$W/mac/bin/curl"
  cmd=$(printf '%s' "$ONE_CHECK" | sed 's/<COMMIT>/0123456789abcdef0123456789abcdef01234567/')
  NRUN=$((NRUN + 1)); OUT="$SB/out/$NRUN.txt"; : > "$W/ssh.log"
  (cd "$W/mac" && env -i HOME="$MHOME" PATH="$W/mac/bin:$SB/fake/mac:/usr/bin:/bin" TMPDIR="$W/mac/tmp" zsh -f -c "$cmd") > "$OUT" 2>&1 < /dev/null
  noleak "$OUT"; has "الخلاصة: ✅ كلُّ البنود خضراء."; modes "probe check"
  if cmp -s "$OUT" "$MHOME/Desktop/result.txt"; then ok; else bad "ما على الشاشة ليس ما في ~/Desktop/result.txt"; fi
}

run() {
  local f0=$FAILS c0=$CHECKS
  [ -z "$ONLY" ] || [ "$ONLY" = "$1" ] || return 0
  SCN="$1"; "t_$1"
  if [ "$FAILS" = "$f0" ]; then printf ' ✓ %-13s %3d تأكيداً\n' "$1" $((CHECKS - c0)); else printf ' ✗ %-13s فشل %d من %d\n' "$1" $((FAILS - f0)) $((CHECKS - c0)); fi
  NSCN=$((NSCN + 1))
}
ALL="selftest static check success rerun again unit_fail stale noupload nosibling badsibling notpg small timeout simple discovery preproof busy macpre mismatch locked late drop kill_after kill_before term walkback walkstop flaky macsignal leftovers critical noise pages argv tty access srvkey journal rehearse crlf shells oneliner"

# ═════════════ الكسراتُ المتعمَّدة ═════════════
MUTN=0; MUTBAD=0
mutate() {  # mutate اسم 'تعبيرُ sed' 'سيناريو [معامل]' 'نصٌّ يجب أن يرد في سطر الفشل'
  local m="$SB/mut/$1.sh" f0=$FAILS real="$SCRIPT" hit
  if [ "$LISTING" = 1 ]; then echo "$1"; return 0; fi
  [ "$ONLY" = "$1" ] || return 0
  MUTN=$((MUTN + 1))
  sed -e "$2" "$real" > "$m"
  if cmp -s "$real" "$m"; then echo " ✗ كسرة $1: لم تُحقَن (sed لم يغيّر شيئاً)"; MUTBAD=$((MUTBAD + 1)); return; fi
  if ! bash -n "$m" 2> /dev/null; then echo " ✗ كسرة $1: أفسدت صياغةَ الملفّ"; MUTBAD=$((MUTBAD + 1)); return; fi
  : > "$SB/failures"; SCRIPT="$m"; SCN="${3%% *}"
  eval "$3" > "$SB/out/mut-$1.log" 2>&1
  SCRIPT="$real"
  hit=$(grep -F -- "$4" "$SB/failures" | head -n 1)
  if [ "$FAILS" -gt "$f0" ] && [ -n "$hit" ]; then echo " ✓ كسرة $1 ← كشفها: $hit"
  else echo " ✗ كسرة $1 لم يكشفها «$3» بالسبب المقصود ($4)"; MUTBAD=$((MUTBAD + 1)); fi
  FAILS=$f0
}

MUT_EXPECTED=26
mutations() {  # كلُّ كسرةٍ تُحقَن في نسخةٍ من السكربت ويجب أن يفشل سيناريو بعينه بالسبب المقصود
  mutate restore-noop 's|^restore_old() {$|restore_old() { TXN=closed; return 0|' t_unit_fail 'بصمةُ مفتاح الخادم'
  mutate exit-zero 's|^  exit 1$|  exit 0|' t_unit_fail 'رمزُ الخروج'
  mutate no-discovery 's/\[ "\$found" = 1 \] || stop/true || stop/' 'disc comment' 'لا يقرأ'
  mutate no-night-guard 's/\[ "\$(date +%H)" != "\$nh" \] || stop/true || stop/' 'disc night' 'ساعةُ النسخة الليليّة'
  mutate no-preproof 's/^      \[ "\$DEC_ST" != okay \] || break$/      break/' 'pre foreign' 'المفتاحُ الحاليّ نفسُه لا يفكّ'
  mutate no-newkey-proof 's/^  if \[ "\$DEC_ST" != okay \]; then$/  if false; then/' t_stale 'ما زال يُشفَّر بالمفتاح القديم'
  mutate no-sibling 's/\[ "\$a" = "\$e" \] || {/true || {/' t_badsibling 'لا تطابق ملفَّ بصمته'
  mutate no-pgdmp "s/if ! printf 'PGDMP' | cmp -s -n 5 - \"\\\$1\"; then/if false; then/" t_notpg 'ليس نسخةَ PostgreSQL'
  mutate no-size 's/\[ "\$sz" -ge "\$MIN_DUMP_BYTES" \] || printf/true || printf/' t_small 'أصغرُ من عقد المنتِج'
  mutate no-idle-wait 's|^wait_idle() {$|wait_idle() { return 0|' t_busy 'رمزُ الخروج'
  mutate no-precheck 's/^    writable_precheck full || finish$/    true || finish/' t_locked 'بصمةُ مفتاح الخادم'
  mutate no-lock 's/^  flock -n 9 || stop/  true || stop/' t_drop 'تبديلٌ آخر يعمل الآن'
  mutate no-tty-guard 's/^  if \[ -t 1 \]; then .*$/  if false; then :; fi/' t_tty 'تسرّب: سرٌّ معروفٌ'
  mutate par-in-argv 's/printf .url = "%s"\\n. "\$1" | curl -fsS -g --retry 2 --retry-delay "\$POLL" --retry-max-time "\$3" --max-time "\$3" -o "\$2" -K - 2> \/dev\/null/curl -fsS -g --max-time "$3" -o "$2" "$1" 2> \/dev\/null/' t_argv 'ظهر في قائمة العمليّات'
  mutate no-pagination 's/\${start:+&start=\${start}}//' t_pages 'رمزُ الخروج'
  mutate no-fetch-verify 's/^  if \[ "\${#NEWKEY}" -ne 64 \] || \[ "\$got" != "\$P_J_NEW" \]; then$/  if false; then/' t_noise 'ما وصل من الخادم ليس المفتاحَ المُثبَت'
  mutate second-rotation 's/else action=noop; plan=/else action=rotate; plan=/;s/if \[ "\$FORCE" != 1 \] || \[ "\$EXPECT_FP" != "\$LIVE" \]; then/if false; then/' t_rerun 'بصمةُ مفتاح الخادم'
  mutate no-walkback "s/^    ab=.*\$/    ab=''/" t_walkback "يخلو من: $SKIP"
  mutate walkback-unproven 's/^    \[ -n "\$ab" \] || .*$/    :/' 'pre foreign' 'يخلو من: المفتاحُ الحاليّ نفسُه لا يفكّ'
  mutate walkback-endless 's/^    \[ -n "\$line" \] || stop .*$/    [ -n "$line" ] || break/' t_walkstop 'يخلو من: لا نسخةَ ساعةٍ في المستودع يفكّها'
  mutate stale-download '/^  rm -f "\$out"$/d' t_walkstop 'ما يُتجاوز (نسخةُ المحاولة وحدها'
  mutate silent-abandoned '/^        say "✅ عاد المفتاحُ القديم (البصمة /,/^        say_abandoned$/{/say_abandoned/d}' t_term 'يخلو من: والمفتاحُ المتروك محفوظٌ'
  mutate no-retry 's/ --retry 2 --retry-delay "\$POLL" --retry-max-time "\$3"//' t_flaky 'يجب ألّا يكون: تعذّر سردُ المستودع بعد الرفع'
  mutate mac-temp-left 's/; if \[ -n "\$KTMP" \]; then rm -f "\$KTMP"; fi//' t_macsignal 'بقايا ملفّاتٍ مؤقّتة'
  mutate no-sweep '/^  sweep_stale$/d' t_leftovers 'نسخُ الماك المؤقّتة المنسيّة'
  mutate check-keeps-workdir 's/^  for t in "\${WORK_PARENT}"\/taki-rotate\.\*; do$/  [ "$MODE" = check ] ||&/' t_leftovers 'مجلّدُ عملِ تشغيلٍ قُتل على الخادم'
}

# ═════════════ تشغيلٌ واحد: --only=اسم ═════════════
if [ -n "$ONLY" ]; then
  if [ "$MUT" = 1 ]; then
    mutations
    if [ "$MUTN" = 1 ] && [ "$MUTBAD" = 0 ]; then VERDICT=0; fi
    [ "$MUTN" = 1 ] || echo "❌ لا كسرةَ بهذا الاسم: ${ONLY}"
    exit
  fi
  case " $ALL " in *" $ONLY "*) run "$ONLY" ;; *) echo "❌ لا سيناريو بهذا الاسم: ${ONLY}"; exit ;; esac
  echo "النتيجة: ${CHECKS} تأكيداً · فشل: ${FAILS} · تخطّي: ${SKIPS}"
  if [ "$FAILS" = 0 ] && [ "$CHECKS" -gt 0 ]; then VERDICT=0; fi
  exit
fi

# ═════════════ الكلّ: كلُّ مشهدٍ عمليّةٌ مستقلّة، متوازيةً بعدد الأنوية ═════════════
# سيناريو كُتب ولم يُدرج في القائمة لا يُشغَّل أبداً — فيُرفض هنا قبل أيّ شيء.
[ "$(printf '%s\n' $ALL | sort)" = "$(sed -nE 's/^t_([a-z_]+)\(\).*/\1/p' "$SELF" | sort)" ] || die "قائمةُ السيناريوهات (ALL) لا تطابق ما عُرِّف منها في الملفّ"
[ "$(LISTING=1; mutations | sort -u | wc -l | tr -d ' ')" = "$MUT_EXPECTED" ] || die "عددُ الكسرات (بلا مكرَّر) ليس ${MUT_EXPECTED}"
: > "$SB/jobs"
if [ "$MUT" = 0 ]; then printf -- '--only=%s\n' $ALL >> "$SB/jobs"; fi
if [ "$MUT" = 1 ] || [ "$SEAL" = 1 ]; then (LISTING=1; mutations) | sed 's/^/--mutations --only=/' >> "$SB/jobs"; fi
echo "اختبارُ $(basename "$SCRIPT") — gpg $(gpg --version | sed -n '1s/.* //p') · curl $(curl --version | sed -n '1s/^curl \([^ ]*\).*/\1/p') · bash ${BASH_VERSION%%(*} · $(wc -l < "$SB/jobs" | tr -d ' ') مشهداً في $(nproc) مسالك"
xargs -P "$(nproc)" -I{} bash -c 'f="$1/job$(printf %s "$2" | tr -c a-z0-9_ -)"
  timeout 300 bash "$0" $2 > "$f.txt" 2>&1; echo "$?" > "$f.rc"
  grep -E "^ (✓|✗) |^   (✗|⚠)|^❌" "$f.txt" || echo " ✗ بلا حكم: $2 (الرمز $(cat "$f.rc"))"' "$SELF" "$SB/out" {} < "$SB/jobs"

NSCN=0; CHECKS=0; SKIPS=0; MUTN=0; FAILS=0
while IFS= read -r j; do
  f="$SB/out/job$(printf %s "$j" | tr -c a-z0-9_ -)"
  if [ "$(cat "$f.rc" 2> /dev/null)" != 0 ]; then FAILS=$((FAILS + 1)); echo "❌ ${j#*--only=} (الرمز $(cat "$f.rc" 2> /dev/null))"; continue; fi
  case "$j" in
    --mutations*) MUTN=$((MUTN + 1)) ;;
    *) NSCN=$((NSCN + 1)); CHECKS=$((CHECKS + $(awk '/^النتيجة: /{print $2}' "$f.txt"))); SKIPS=$((SKIPS + $(awk '/^النتيجة: /{print $NF}' "$f.txt"))) ;;
  esac
done < "$SB/jobs"
echo "──────────────────────────────────────────────────────────────────"
echo "النتيجة: ${NSCN} سيناريو · ${CHECKS} تأكيداً · ${MUTN} كسرةً كُشفت بالسبب المقصود · فشل: ${FAILS} · تخطّي: ${SKIPS}"
if [ "$FAILS" != 0 ] || [ $((NSCN + MUTN)) != "$(wc -l < "$SB/jobs" | tr -d ' ')" ] || [ $((NSCN + MUTN)) = 0 ]; then echo "❌ الاختبارُ لم ينجح."; exit; fi
echo "✅ كلُّ ما شُغِّل نجح."
if [ "$SEAL" != 1 ]; then VERDICT=0; exit; fi

# ── الختم: كلُّ السيناريوهات وكلُّ الكسرات نجحت بلا تخطٍّ ⇒ البصمتان لم تتغيّرا ⇒ يُكتب ──
[ "$SKIPS" = 0 ] || { echo "❌ لا ختم: مشهدٌ تُخطّي (أداةٌ غائبة) — لا يُختم ما لم يُقَس."; exit; }
if [ "$(seal_fp "$SCRIPT")" != "$SEAL_SCRIPT_FP" ] || [ "$(seal_fp "$SELF")" != "$SEAL_SELF_FP" ]; then
  echo "❌ لا ختم: السكربتُ أو اختبارُه تغيّر أثناء التشغيل — ما قيس ليس ما على القرص الآن."; exit
fi
SEALTMP=$(mktemp "$SEALFILE.tmp.XXXXXX") || { echo "❌ لا ختم: تعذّر إنشاءُ ملفٍّ مؤقّت بجوار الختم."; exit; }
{
  printf '{\n'
  printf '  "note": "يكتبه bash scripts/test-rotate-backup-key.sh --seal وحده عند نجاحٍ كامل (السيناريوهاتُ والكسرات) — لا يُحرَّر باليد",\n'
  printf '  "inputs": {\n'
  printf '    "supabase/ops/rotate-backup-key.sh": "%s",\n' "$SEAL_SCRIPT_FP"
  printf '    "scripts/test-rotate-backup-key.sh": "%s"\n' "$SEAL_SELF_FP"
  printf '  },\n'
  printf '  "scenarios": %s,\n' "$NSCN"
  printf '  "assertions": %s,\n' "$CHECKS"
  printf '  "mutations": %s,\n' "$MUTN"
  printf '  "complete": true\n'
  printf '}\n'
} > "$SEALTMP" && chmod 644 "$SEALTMP" && mv -f "$SEALTMP" "$SEALFILE" || { rm -f "$SEALTMP"; echo "❌ لا ختم: تعذّرت كتابةُ ${SEALFILE}."; exit; }
grep -qF "\"$SEAL_SCRIPT_FP\"" "$SEALFILE" && grep -qF "\"$SEAL_SELF_FP\"" "$SEALFILE" || { echo "❌ لا ختم: ما كُتب لا يحمل البصمتين."; exit; }
VERDICT=0
echo "🔏 خُتم: ${NSCN} سيناريو · ${CHECKS} تأكيداً · ${MUTN} كسرة ← $(basename "$SEALFILE")"
exit
