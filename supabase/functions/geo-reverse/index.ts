/**
 * geo-reverse — إحداثيّاتُ المستخدم لا تصل طرفاً ثالثاً من جهازه (v16.65)
 * ═══════════════════════════════════════════════════════════════════════════
 * 🔴 **لماذا وُجدت:** `BuyerAddressCard` و`DealDetails` كانتا تناديان
 *    `nominatim.openstreetmap.org` **من جهاز المشتري** بإحداثيّاتٍ كاملة
 *    (ستُّ خانات)، وأحدُ مسارَيها **تلقائيٌّ** (فتحُ محرّر عنوانٍ جديد على
 *    تثبيتٍ حيّ). وذلك يفرض «نعم، يُشارَك الموقعُ الدقيقُ مع أطرافٍ ثالثة»
 *    في استمارة Google Play.
 *
 * 🔒 **وهي مكسبُ امتثالٍ أيضاً لا خصوصيّةٍ وحدها.** سياسةُ Nominatim تشترط:
 *    ① «valid HTTP Referer or User-Agent identifying the application (stock
 *       User-Agents … will not do)» — وتطبيقَا المتجرين أصلُهما
 *       `https://localhost` و`capacitor://localhost` ووكيلُهما وكيلُ WebView
 *       قياسيّ، فلا هذا ولا ذاك يُعرّف تاكي. **هنا نرسل وكيلاً حقيقياً.**
 *    ② «switching should be possible without requiring a software update» —
 *       والعنوانُ كان حرفياً في الحزمة، فتبديلُه يحتاج مراجعةَ متجرَين.
 *       **صار في `platform_settings.geo_reverse_provider`.**
 *    ③ «absolute maximum of 1 request per second» و«the sum of traffic by
 *       all your users» — **سقفٌ للمنصّة كلّها** في `taki_rate_check`، وهو
 *       ما لا يستطيعه متصفّحٌ أبداً.
 *    ④ «Results must be cached on your side» — `geo_reverse_cache`.
 *
 * 🔴 **`VERIFY_JWT=false` على خادم الدوال — مقيسٌ لا مفترض** (عامٌّ لا لكلّ
 *    دالّة: `# TODO: Allow configuring VERIFY_JWT per function`). فالتحقّقُ
 *    **هنا** لا هناك. وكلا المنادِيَين وراء تسجيلِ دخولٍ أصلاً (قِيس:
 *    `setShowBookingModal(true)` الوحيدُ محروسٌ بـ`if (!user) goRegister`)
 *    فالاشتراطُ لا يكلّف ميزةً واحدة.
 *
 * 🪤 **والخليّةُ أربعُ خاناتٍ (~١١ متراً) هي ما يخرج** — لا الإحداثيُّ الخامّ.
 *    وهي نفسُها مفتاحُ المخزون، فالتقريبُ خصوصيّةٌ وإصابةُ مخزونٍ معاً.
 *    وليست «استعلامَ شبكةٍ منهجيّاً» الذي تمنعه السياسة: ذاك تعدادُ شبكةٍ
 *    كاملة، وهذا تدويرُ نقطةٍ طلبها إنسان.
 */

// deno-lint-ignore-file no-explicit-any
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";

const CORS: Record<string, string> = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
  "Content-Type": "application/json",
};
const json = (b: unknown, s: number) => new Response(JSON.stringify(b), { status: s, headers: CORS });

/** وكيلٌ يُعرّف التطبيق — الشرطُ الثاني في سياسة Nominatim. */
const UA = "TAKI/1.0 (+https://www.takisa.net)";

/**
 * المحلّلُ **مكانٌ واحد**. كان في `BuyerAddressCard.deriveAddress` ونسخةٌ
 * أفقرُ منه مضمَّنةٌ في `DealDetails` (تقرأ أربعةَ حقولٍ لا أربعةَ عشر، وبلا
 * ارتدادٍ إلى `display_name`) — فكان نفسُ الدبّوس يُوصَف وصفين مختلفين.
 */
function deriveAddress(j: any, ar: boolean): { details: string; city: string } {
  const a = (j && j.address) || {};
  const first = (...keys: string[]): string => {
    for (const k of keys) { const v = String(a[k] ?? "").trim(); if (v) return v; }
    return "";
  };
  const district = first("neighbourhood", "suburb", "quarter", "city_district", "residential", "hamlet");
  const road = first("road", "pedestrian", "footway", "street");
  const house = first("house_number");
  const city = first("city", "town", "village", "municipality", "county");

  const parts: string[] = [];
  if (district) parts.push(district);
  if (road && road !== district) parts.push(road);
  if (house) parts.push(ar ? `مبنى ${house}` : `Bldg ${house}`);

  if (parts.length === 0) {
    const drop = new Set(
      [city, a.state, a.province, a.region, a.country, a.postcode, a.country_code]
        .map((v: any) => String(v ?? "").trim()).filter(Boolean),
    );
    String(j?.display_name || "").split(",").map((s: string) => s.trim())
      .filter((s: string) => s && !drop.has(s) && !/^\d{4,6}$/.test(s))
      .slice(0, 2).forEach((s: string) => parts.push(s));
  }
  return { details: parts.join(ar ? "، " : ", ").slice(0, 300), city: city.slice(0, 60) };
}

Deno.serve(async (req: Request) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: CORS });
  if (req.method !== "POST") return json({ ok: false, error: "method_not_allowed" }, 405);

  const SUPABASE_URL = Deno.env.get("SUPABASE_URL")!;
  const SERVICE_ROLE = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
  const ANON = Deno.env.get("SUPABASE_ANON_KEY")!;
  if (!SUPABASE_URL || !SERVICE_ROLE || !ANON) return json({ ok: false, error: "not_configured" }, 503);

  // ── التحقّق هنا، لأن الخادمَ لا يتحقّق (VERIFY_JWT=false، مقيس) ──────────
  const authz = req.headers.get("authorization") || "";
  const token = /^bearer\s+/i.test(authz) ? authz.replace(/^bearer\s+/i, "").trim() : "";
  // 🪤 ومفتاحُ `anon` نفسُه يأتي في هذه الترويسة حين لا جلسةَ — فهو ليس توكناً.
  if (!token || token === ANON) return json({ ok: false, error: "unauthorized" }, 401);
  const asUser = createClient(SUPABASE_URL, ANON, {
    auth: { persistSession: false, autoRefreshToken: false },
    global: { headers: { Authorization: `Bearer ${token}` } },
  });
  const { data: who, error: whoErr } = await asUser.auth.getUser();
  if (whoErr || !who?.user?.id) return json({ ok: false, error: "unauthorized" }, 401);

  let lat = NaN, lng = NaN, lang = "ar";
  try {
    const b = await req.json();
    lat = Number(b?.lat); lng = Number(b?.lng);
    lang = b?.lang === "en" ? "en" : "ar";
  } catch { return json({ ok: false, error: "bad_body" }, 400); }
  if (!Number.isFinite(lat) || !Number.isFinite(lng) || Math.abs(lat) > 90 || Math.abs(lng) > 180) {
    return json({ ok: false, error: "bad_point" }, 400);
  }

  // ★ ما يخرج من شبكتنا: الخليّةُ المقرَّبة وحدها.
  const qLat = Math.round(lat * 1e4) / 1e4;
  const qLng = Math.round(lng * 1e4) / 1e4;
  const cell = `${qLat.toFixed(4)},${qLng.toFixed(4)}|${lang}`;

  const admin = createClient(SUPABASE_URL, SERVICE_ROLE, {
    auth: { persistSession: false, autoRefreshToken: false },
  });

  /**
   * 🔴 **المزاحمةُ تُنتظَر مرّةً، ولا تُترجَم صمتاً.** السقفُ **عالميّ**
   *    (طلبٌ واحدٌ في الثانية للمنصّة كلّها — شرطُ المزوّد، لا اختيارُنا)،
   *    فمشتريان في نفس الثانية كان أحدُهما يخسر وصفَ عنوانه بلا سبب يراه.
   *    ⇒ محاولةٌ ثانيةٌ بعد انقضاء نافذةِ الثانية (نافذةٌ متقطّعة:
   *      `floor(epoch/1)*1`)، فلا يزيد ما يصل المزوّدَ عن واحدٍ في الثانية
   *      ويُمتصّ التزاحمُ العابر. وما زاد على ذلك يُردّ ٤٢٩ صراحةً.
   * 🪤 ولا تُكرَّر أكثرَ من مرّة: طابورٌ أطولُ يجعل المستخدمَ ينتظر دقائقَ
   *    على حقلٍ **يستطيع كتابتَه بيده** — وذاك أسوأ من لا وصف.
   */
  const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));
  const beginOnce = () => admin.rpc("taki_geo_reverse_begin", { p_cell: cell });
  const isBusy = (e: unknown) => String((e as any)?.message || "").includes("geo_busy");

  let { data: began, error: beginErr } = await beginOnce();
  if (beginErr && isBusy(beginErr)) {
    // إلى حافّةِ الثانيةِ التالية + فسحةٌ صغيرة.
    await wait(1000 - (Date.now() % 1000) + 60);
    ({ data: began, error: beginErr } = await beginOnce());
  }
  if (beginErr) {
    // `geo_busy` = سقفُ المزوّد. الواجهةُ تنزل بهدوءٍ إلى الكتابة اليدويّة.
    const busy = isBusy(beginErr);
    return json({ ok: false, error: busy ? "busy" : "unavailable" }, busy ? 429 : 503);
  }
  const row: any = Array.isArray(began) ? began[0] : began;
  if (row?.hit === true) {
    return json({ ok: true, cached: true, details: row.details || "", city: row.city || "" }, 200);
  }

  const base = String(row?.provider || "https://nominatim.openstreetmap.org/reverse");
  const url = `${base}?format=jsonv2&lat=${qLat}&lon=${qLng}`
            + `&zoom=18&addressdetails=1&accept-language=${lang}`;

  let parsed = { details: "", city: "" };
  try {
    const ctrl = new AbortController();
    const bail = setTimeout(() => ctrl.abort(), 9000);
    const res = await fetch(url, {
      signal: ctrl.signal,
      headers: { "User-Agent": UA, "Referer": "https://www.takisa.net/", Accept: "application/json" },
    });
    clearTimeout(bail);
    if (!res.ok) return json({ ok: false, error: "upstream" }, 502);
    parsed = deriveAddress(await res.json(), lang === "ar");
  } catch {
    return json({ ok: false, error: "upstream" }, 502);
  }

  // 🪤 ويُخزَّن **حتى الفراغ**: نقطةٌ في البرّ لا وصفَ لها، وإعادةُ السؤال
  //    عنها لا تغيّر الجواب وإنما تستهلك حصّةَ المزوّد — وتلك سياستُهم نصّاً:
  //    «Clients sending repeatedly the same query may be … blocked».
  await admin.rpc("taki_geo_reverse_store", {
    p_cell: cell, p_details: parsed.details, p_city: parsed.city,
  });

  return json({ ok: true, cached: false, details: parsed.details, city: parsed.city }, 200);
});
