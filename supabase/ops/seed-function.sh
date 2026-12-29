#!/usr/bin/env bash
# ══════════════════════════════════════════════════════════════════
# TAKI · أوّلُ مكانٍ لدالّة حافةٍ لم تُنشر من قبل (v17.51)
#
# `release-jeddah.sh` تقيس الدالّةَ المنشورةَ قبل أن تبدّلها، وترفض دالّةً لا وجودَ لها على الخادم. فهذه تضع مكانَها دالّةً
# لا تعمل شيئاً وتجيب عن كلّ نداءٍ كما تجيب الدالّةُ عن عمليّةٍ لا تعرفها، ثمّ تنشر الأداةُ الدالّةَ نفسَها بقياسها ونسختها.
#
# تُشغَّل على الخادم، وقبل الأداة في الأمر نفسِه:
#   curl -fsSL -o /tmp/taki-seed.sh https://raw.githubusercontent.com/nas10ser/Taki-Phase-Two/<البصمة>/supabase/ops/seed-function.sh && bash /tmp/taki-seed.sh <الدالّة>
#
# لا تلمس دالّةً قائمة، ولا تُعيد تشغيلَ شيء: مشغّلُ الحافة يقرأ مجلّدَ الدالّة عند أوّل نداء. وإعادتُها آمنة.
# ══════════════════════════════════════════════════════════════════
set -u

# الجسمُ مجموعةٌ واحدة تُقرأ كاملةً قبل أن يُنفَّذ منها سطر: لصقُ الأمر ثانيةً يُفرغ هذا الملفَّ وهو يعمل.
{
FN_DIR=/opt/taki/supabase/volumes/functions
stop() { printf '❌ %s لم يتغيّر شيء.\n' "$1"; exit 1; }

NAME="${1:-}"
[[ "$NAME" =~ ^[a-z][a-z0-9-]{2,40}$ ]] || stop 'اسمُ الدالّة ناقصٌ أو بغير صيغته.'
sudo -n test -f "$FN_DIR/main/index.ts" || stop 'مجلّدُ الدوالّ ليس حيث نعرفه.'
if sudo -n test -e "$FN_DIR/$NAME"; then printf 'ℹ️  %s منشورةٌ من قبل.\n' "$NAME"; exit 0; fi

T=$(mktemp -d) || stop 'لا مكانَ مؤقّتٌ على الخادم.'
trap 'rm -rf "$T"' EXIT
mkdir "$T/$NAME" && cat > "$T/$NAME/index.ts" <<'TS' || stop 'تعذّرت الكتابة.'
// مكانُ الدالّة حتى تُنشر: لا تقرأ شيئاً ولا تكتب شيئاً.
Deno.serve(() => new Response('{"error":"UNKNOWN_OP"}', { status: 404, headers: { 'Content-Type': 'application/json' } }));
TS
# بصلاحيّات الدوالّ القائمة ومالكها، ثمّ نقلةٌ واحدة: لا يُرى مجلّدٌ نصفُه مكتوب.
sudo -n cp -r "$T/$NAME" "$FN_DIR/.$NAME.new" &&
  sudo -n chmod --reference="$FN_DIR/main" "$FN_DIR/.$NAME.new" && sudo -n chown --reference="$FN_DIR/main" "$FN_DIR/.$NAME.new" &&
  sudo -n chmod --reference="$FN_DIR/main/index.ts" "$FN_DIR/.$NAME.new/index.ts" && sudo -n chown --reference="$FN_DIR/main/index.ts" "$FN_DIR/.$NAME.new/index.ts" &&
  sudo -n mv -T "$FN_DIR/.$NAME.new" "$FN_DIR/$NAME" || { sudo -n rm -rf "$FN_DIR/.$NAME.new"; stop 'تعذّر وضعُ الدالّة.'; }
printf '✅ وُضع مكانُ %s — تنشرها الأداةُ الآن.\n' "$NAME"
exit 0
}
