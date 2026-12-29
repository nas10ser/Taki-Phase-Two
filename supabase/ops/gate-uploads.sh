#!/usr/bin/env bash
# ══════════════════════════════════════════════════════════════════════════════
# TAKI · بوّابةُ خادم جدة: طريقٌ واحدٌ لرفع الملفّات، وحجمٌ للطلب الواحد (v17.52)
#
# يُشغَّل على الخادم نفسِه بعد أداة النشر، في الأمر نفسِه، ويُجلب ببصمة الإيداع. يضيف إلى إعداد البوّابة (Caddy) كتلةً
# واحدة، هي نفسُها التي في `supabase/ops/caddy/Caddyfile`، ولا يمسّ سطراً غيرَها.
#
# كلُّ ما قد يختلف على الخادم يُقاس قبل التغيير، والإعدادُ الجديد يُفحص داخل الحاوية قبل أن يُكتب فوق المنشور، وما
# يستعمله الموقعُ يُقاس قبل التغيير وبعده: إن اختلف منه شيءٌ عاد الإعدادُ السابق. وإعادةُ الأمر آمنة.
#
# أيُّ تعديلٍ هنا يُشغَّل معه: node scripts/test-gate-uploads.js
#
# 🪤 الكتابةُ بـ`cp` فوق الملفّ نفسِه لا بـ`mv`: الملفُّ مربوطٌ بالحاوية بعينه، وملفٌّ آخر في مكانه لا تراه.
# 🪤 والجسمُ مجموعةٌ واحدة: يقرؤها bash كاملةً قبل أن ينفّذ منها سطراً، ولو نُزّل الملفُّ فوق نفسِه وهو يعمل.
# ══════════════════════════════════════════════════════════════════════════════
set -u

{
CT=supabase-caddy
DB_CT=supabase-db
FILE=/opt/taki/supabase/volumes/proxy/caddy/Caddyfile
INSIDE=/etc/caddy/Caddyfile
API_HOST=api.takisa.net
ANCHOR='    handle @supabase_api {'
MARK='@upload_unused'
BLOCK=$(cat <<'CADDY'
    # v17.52 — رفعُ الملفّات من طريقٍ واحد: `/storage/v1/object/<المستودع>/…`، وهو طريقُ الموقع والتطبيق والبوت.
    # وما سواه لا يستعمله شيءٌ عندنا، فيُغلق هنا.
    # 🪤 هذه الكتلةُ قبل `@supabase_api`: تلك تأخذ كلَّ `/storage/v1/*`.
    # 🪤 ولوحةُ Studio ترفع من طريقٍ مغلق: الملفُّ يُرفع من الموقع.
    @upload_unused path /storage/v1/upload /storage/v1/upload/* /storage/v1/s3 /storage/v1/s3/* /storage/v1/object/upload/*
    handle @upload_unused {
        respond 404
    }

    # وللطلب الواحد حجم: أكبرُ ملفٍّ مسموحٍ خمسةُ ميجابايت، ويصير مرمَّزاً نحو سبعة.
    # 🪤 وبلا `/realtime/v1/*`: اتصالٌ يبقى مفتوحاً، فلا حجمَ له.
    @sized not path /realtime/v1/*
    request_body @sized {
        max_size 10MB
    }
CADDY
)

say() { printf '%s\n' "$*"; }
die() { say "❌ $* لم يتغيّر شيء."; exit 1; }

say ""
say "══ بوّابةُ الخادم: رفعُ الملفّات وحجمُ الطلب ══"
for tool in curl docker sudo awk grep head tail mktemp sha256sum flock; do
    command -v "$tool" >/dev/null 2>&1 || die "الأداة «${tool}» غيرُ موجودةٍ على الخادم."
done
sudo -n true 2>/dev/null || die "sudo يطلب كلمةَ مرور، وهذا الأمرُ لا يُدخل كلمات."
[ "$(sudo -n docker inspect -f '{{.State.Running}}' "$CT" 2>/dev/null)" = "true" ] || die "حاويةُ البوّابة «${CT}» لا تعمل."
# تشغيلٌ واحدٌ في المرّة: اثنان معاً يحفظ ثانيهما ما كتبه الأوّلُ على أنه «السابق».
exec 9>"$HOME/.taki-gate.lock" || die "تعذّر فتحُ ملفّ القفل في $HOME."
flock -n 9 || die "تشغيلٌ آخر لهذا الأمر ما زال يعمل على الخادم. انتظر حتى ينتهي ثمّ أعِده."

umask 077
T=$(mktemp -d) || die "لا مكانَ مؤقّتٌ على الخادم."
trap 'rm -rf "$T"' EXIT
sudo -n cat "$FILE" > "$T/old" && [ -s "$T/old" ] || die "تعذّرت قراءةُ إعداد البوّابة من مكانه المعروف."
sudo -n docker exec "$CT" cat "$INSIDE" > "$T/inside" || die "تعذّرت قراءةُ الإعداد من داخل الحاوية."
[ "$(sha256sum < "$T/old")" = "$(sha256sum < "$T/inside")" ] || die "الإعدادُ داخل الحاوية غيرُ الملفّ الذي على الخادم."

ask() {
    local r
    r=$(curl -sS -m 20 -o /dev/null -w '%{http_code} %{size_download}' -X "${1%% *}" -H 'Content-Length: 0' --resolve "$API_HOST:443:127.0.0.1" "https://$API_HOST${1#* }" 2>/dev/null)
    printf '%s' "${r:-000 0}"
}
# ما يستعمله الموقعُ (بلا أثر: لا مفتاحَ في الطلب ولا جسم)، وما لا يستعمله.
OPEN=("GET /auth/v1/health" "GET /rest/v1/" "POST /storage/v1/object/deals/gate-check" "POST /storage/v1/object/sign/deals/gate-check" "GET /storage/v1/object/authenticated/deals/gate-check")
SHUT=("POST /storage/v1/upload/resumable" "POST /storage/v1/upload/resumable/sign" "PATCH /storage/v1/upload/resumable/sign/gate-check" "PUT /storage/v1/object/upload/sign/deals/gate-check" "GET /storage/v1/s3/deals")
# وصورةُ عرضٍ تجيب الآن: صورةٌ ضاع ملفُّها تردّ خطأَ خادم، فلا يُقاس عليها.
for name in $(sudo -n docker exec "$DB_CT" psql -U supabase_admin -d postgres -At -c \
    "SELECT name FROM storage.objects WHERE bucket_id = 'deals' AND name ~ '^[A-Za-z0-9/_.-]+\$' ORDER BY created_at DESC LIMIT 5" 2>/dev/null); do
    case "$(ask "GET /storage/v1/object/public/deals/$name")" in
        "200 "*) OPEN+=("GET /storage/v1/object/public/deals/$name"); break ;;
    esac
done
# طلبٌ أكبرُ من الحدّ المكتوب في الكتلة، إلى طريق الرفع نفسِه وبلا مفتاح.
heavy() {
    local r
    r=$(head -c 10500000 /dev/zero | curl -sS -m 30 -o /dev/null -w '%{http_code}' -X POST -H 'Expect:' --data-binary @- --resolve "$API_HOST:443:127.0.0.1" "https://$API_HOST/storage/v1/object/deals/gate-check" 2>/dev/null)
    printf '%s' "${r:-000}"
}
BEFORE=()
for q in "${OPEN[@]}"; do
    a=$(ask "$q")
    case "$a" in 000*|5*) die "الخادمُ لا يجيب الآن عن «${q}» (${a%% *})، فلا يُقاس عليه تغيير." ;; esac
    BEFORE+=("$a")
done

# بعد التغيير: المغلقُ يردّ ٤٠٤ بلا جسم (ردُّ البوّابة نفسِها)، والطلبُ الكبير يُردّ ٤١٣، والمفتوحُ كما كان. ويكتب أوّلَ ما اختلف.
measure() {
    local i q a
    for q in "${SHUT[@]}"; do
        a=$(ask "$q")
        [ "$a" = "404 0" ] || { WRONG="«${q}» ما زال مفتوحاً (${a})"; return 1; }
    done
    a=$(heavy)
    [ "$a" = "413" ] || { WRONG="الطلبُ الكبير لم يُردّ (${a})"; return 1; }
    for i in "${!OPEN[@]}"; do
        a=$(ask "${OPEN[$i]}")
        [ "$a" = "${BEFORE[$i]}" ] || { WRONG="«${OPEN[$i]}» كان يردّ (${BEFORE[$i]}) وصار (${a})"; return 1; }
    done
}
settled() {
    local n
    for n in 1 2 3 4 5; do
        if measure; then return 0; fi
        sleep 1
    done
    return 1
}
done_() {
    say "   ✅ الطرقُ غيرُ المستعملة مغلقة (${#SHUT[@]} من ${#SHUT[@]})، والطلبُ الكبير يُردّ"
    say "   ✅ وما يستعمله الموقعُ يجيب كما كان (${#OPEN[@]} من ${#OPEN[@]})"
    say "══ ✅ اكتمل ضبطُ البوّابة ══"
    exit 0
}
WRONG=""
# يُفحص داخل الحاوية ببرنامجها هي، و`-i` تُوصل إليها الملفّ.
valid() {
    OUT=$(sudo -n docker exec -i "$CT" sh -c 'f=/tmp/taki-gate.$$; cat > "$f" && caddy validate --config "$f" --adapter caddyfile; r=$?; rm -f "$f"; exit $r' < "$1" 2>&1) && return 0
    say "$OUT" | tail -n 2
    return 1
}

# بمَ تعمل البوّابةُ الآن؟ يكتب `t` إن كان هو ما في الملفّ $1، و`f` إن كان غيرَه، وغيرُهما: تعذّرت المقارنة.
# يقارنهما محرّكُ القاعدة (jsonb): ترتيبُ المفاتيح عند البوّابة غيرُه عند محوِّلها.
# 🪤 والبوّابةُ تكتب مسارَ ملفّها داخل إعدادها (لتُخفيه عن خادم الملفّات)، فيُردّ مسارُ المؤقّت إلى مساره المعروف.
runs() {
    local now text
    now=$(sudo -n docker exec "$CT" sh -c 'wget -qO- http://127.0.0.1:2019/config/ || cat /config/caddy/autosave.json' 2>/dev/null) || return 1
    text=$(sudo -n docker exec -i "$CT" sh -c 'f=/tmp/taki-gate.$$; cat > "$f" && caddy adapt --config "$f" --adapter caddyfile | sed "s#$f#$0#g"; rm -f "$f"' "$INSIDE" < "$1" 2>/dev/null) || return 1
    printf 'SELECT $taki_a$%s$taki_a$::jsonb = $taki_b$%s$taki_b$::jsonb;\n' "$now" "$text" | sudo -n docker exec -i "$DB_CT" psql -U supabase_admin -d postgres -At 2>/dev/null
}
load() {
    OUT=$(sudo -n docker exec "$CT" caddy reload --config "$INSIDE" --adapter caddyfile 2>&1) && return 0
    say "$OUT" | tail -n 2
    return 1
}

# `new` ما يُكتب، و`was` ما تعمل به البوّابةُ قبله.
if grep -qF -- "$MARK" "$T/old"; then
    old=$(cat "$T/old"); gap=$'\n\n'
    [[ "$old" == *"$BLOCK"* ]] || die "الكتلةُ المكتوبةُ على الخادم غيرُ التي في هذا الأمر."
    say "   ℹ️  الإعدادُ مضافٌ من قبل."
    if settled; then done_; fi
    [ "$(runs "$T/old")" != "t" ] || die "الإعدادُ مكتوبٌ ومحمَّلٌ والقياسُ يخالفه: ${WRONG}."
    # مكتوبٌ ولم يُحمَّل: تشغيلٌ سابقٌ انقطع بين الخطوتين، فيُكمَل من حيث وقف.
    cp "$T/old" "$T/new"
    printf '%s\n' "${old/"$BLOCK$gap"/}" > "$T/was"
else
    [ "$(grep -cxF -- "$ANCHOR" "$T/old")" = "1" ] || die "إعدادُ البوّابة على الخادم مختلفٌ عن المعروف، فلا أعرف أين تُضاف الكتلة."
    BLOCK="$BLOCK" ANCHOR="$ANCHOR" awk '$0 == ENVIRON["ANCHOR"] { print ENVIRON["BLOCK"]; print "" } { print }' "$T/old" > "$T/new"
    [ "$(grep -cF -- "$MARK" "$T/new")" = "2" ] || die "تعذّر تجهيزُ الإعداد الجديد."
    cp "$T/old" "$T/was"
fi
# تعديلٌ كُتب في الملفّ من قبلُ ولم يُحمَّل كان سيُحمَّل مع كتلتنا، ولا نعرف ما فيه.
case "$(runs "$T/was")" in
    t) ;;
    f) die "البوّابةُ تعمل بإعدادٍ غيرِ المكتوب في ملفّها، فلا يُضاف فوقه شيء." ;;
    *) die "تعذّرت مقارنةُ ما تعمل به البوّابةُ بالمكتوب في ملفّها." ;;
esac
valid "$T/new" || die "البوّابةُ لا تقبل الإعدادَ الجديد."
say "   ✅ الإعدادُ الجديد سليم"

# من هنا يتغيّر المنشور: انقطاعُ الاتّصال لا يوقفه في منتصفه.
trap '' HUP INT TERM PIPE
BAK="$FILE.bak-$(date -u +%Y%m%dT%H%M%SZ)"
sudo -n cp -p "$FILE" "$BAK" && sudo -n cp "$T/was" "$BAK" || die "تعذّر حفظُ نسخةٍ من الإعداد المنشور."
back() {
    # الحكمُ لما تعمل به البوّابةُ بعد الإعادة: تحميلٌ رُفض مرّتين أبقاها على السابق أصلاً.
    if sudo -n cp "$BAK" "$FILE" && { load; [ "$(runs "$T/was")" = "t" ]; }; then say "❌ $* فأعدتُ الإعدادَ السابق، والخادمُ كما كان."
    else say "🔴 $* وتعذّرت إعادةُ الإعداد السابق — نسختُه: $BAK"; fi
    exit 1
}
sudo -n cp "$T/new" "$FILE" || back "تعذّرت كتابةُ الإعداد الجديد،"
load || back "لم تُحمّل البوّابةُ الإعدادَ الجديد،"
settled || back "القياسُ بعد التغيير: ${WRONG}،"
done_
}
