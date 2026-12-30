\set ON_ERROR_STOP on
-- ═══════════════════════════════════════════════════════════════════════════
-- v17.59 — الطلبُ يحتفظ بما حُجز كما كان يومَ الحجز، ولو عدّل التاجرُ عرضَه بعده
-- ═══════════════════════════════════════════════════════════════════════════
-- صار الحجزُ يبقى شهراً وسنة، والعرضُ يُعدَّل في أيّ يوم. وكان الطلبُ لا يحمل إلا رقمَ العرض ورموزَ ما اختير منه،
-- فمن عُدّل عرضُه بعد الحجز رأى مشتريه وتاجرُه اسماً آخر وصورةً أخرى وسعراً آخر، وضاع النوعُ والفرع، وفُرّغت الفاتورة.
--   ① `bookings.booked_item`: صفٌّ جزئيٌّ من العرض نفسِه (المفاتيحُ والأشكالُ ذاتُها)، فيه ما حُجز وحده: الاسمُ وسعرُ
--      ما اختير والصورةُ الأولى والأنواعُ والإضافاتُ المختارة ومكانُ الاستلام. ويكتبه الخادمُ في الجملة التي تحسب المبلغ.
--   ② وكلُّ من يصف طلباً قائماً يقرؤه قبل العرض: القائمتان والإيصالُ والماسحُ والبوتان والإشعاراتُ وقوائمُ المدير.
--   ③ والمبيعاتُ من المبلغ المكتوب على الطلب، لا من سعر العرض اليوم. ويومُ الرياض يبدأ من منتصف ليله.
--   ④ وتعديلُ الكمّية من البوت يصحّح المبلغَ والفاتورة، ولا يفتح ما دُفع أو له أنواع.
--   ⑤ وإلغاءُ المتجر لا يُنسب إلى المشتري، وانتهاءُ مهلة التوصيل لا يقال له «دون استلام».
-- 🪤 النسخةُ والمبلغُ من جملةٍ واحدة: جملتان تقرآن نسختين من العرض إن عُدّل بينهما (قيس: مبلغ 80 ونسخة 90).
-- 🪤 والهاتفُ ليس في النسخة: يُقرأ حيّاً من الفرع (قرار v16.52)، والعنوانُ والموقعُ يخرجان منها حين يحذف التاجرُ حسابه.
-- 🪤 `late_at` = نسخةٌ أُخذت اليومَ لطلبٍ أقدم من هذه الهجرة: ما كان في عرضه قبلها غيرُ معروف.
-- ═══════════════════════════════════════════════════════════════════════════

-- ⓪ حارسُ المختبر — هجرةُ إنتاج. ثمّ: أمرُ v17.58 قبل هذا الأمر
DO $guard$
BEGIN
  IF obj_description('public'::regnamespace, 'pg_namespace') = 'TAKI_LAB_TOKYO_MARKER_v1382' THEN
    RAISE EXCEPTION '🔴 هذه هجرةُ إنتاج — مُنع التنفيذُ على مختبر طوكيو.';
  END IF;
  IF to_regprocedure('public.taki_hold_limit()') IS NULL THEN
    RAISE EXCEPTION '🔴 v17.59: شغّل أمرَ v17.58 أوّلاً ثم أعد هذا الأمر — لم يُغيَّر شيء.';
  END IF;
END
$guard$;

BEGIN;
SET LOCAL lock_timeout = '5s';
SET LOCAL client_min_messages = warning;

-- النصوصُ كما كتبتها v17.58 وما قبلها، أو كما تكتبها هذه. ونصٌّ ثالثٌ على الخادم يوقفها بلا تغيير.
CREATE TEMP TABLE v1759_text (sig text PRIMARY KEY, was text, becomes text NOT NULL, acl text) ON COMMIT DROP;
INSERT INTO v1759_text (sig, was, becomes) VALUES
  ('public.tr_ae_set_booking_total()', '06a4c79714499e90a78423668f22e8ac', 'ef0da3440a805081d58dd2ca571a279c'),
  ('public.bot_update_booking(bigint,text,integer,text,text,text)', '08912a41491aa0067e1022085c80e565', '281aea43cd8ee7117b5f3b21fcec66e1'),
  ('public.tr_client_write_bookings()', '3dfe3dcb644c15d35b759264c912bce5', '47ae4b5fb6cbe256c76767d90a266063'),
  ('public.browse_bookings(text,text,text,text,text,integer)', '6e4f33eb92f64104709965daf0c2d376', '2feda9ea14756946ace97174a8c355ae'),
  ('public.get_booking_card(text)', 'c9ea32b7b878386a3a5bd0e29fbb6c80', '3c9d41b8969d9a87fc9c8dbee590e65b'),
  ('public._booking_card(text,text)', '2ea40c5fa6896514740dd491ce7a86f6', '16967605de2861dd698ffa2ba8341948'),
  ('public.bot_get_booking_invoice(text,text)', '812830dfa175f5b762b9230a64d707bc', '815af6b2da7425bf0ee44fd3eb5ec3e3'),
  ('public.bot_get_my_bookings(bigint,text,text)', 'df7014010655a5d072a108dfdc26dbde', 'c570a4a2504c8eef5e2ba291923d5c14'),
  ('public.bot_get_seller_bookings(bigint,text,text)', '6bbe65ecd621587358757bbfe1b6d044', '62a57dcbff510b96989896b16c7f1d7e'),
  ('public.bot_verify_booking(bigint,text,text)', '054f882c697f1fa52b3f8a1e67fcb449', 'd1f128d84a1029de9e2cd341c9c6adef'),
  ('public.bot_booking_chat(bigint,text,text)', 'cd94019c625114ad7c37ce209a7f569b', 'f053dcde07340b531df9ce9c54ef8821'),
  ('public.bot_booking_countdown(bigint,text,text)', 'c07ea07d9723c64ec970623b138dae6e', '0411050cee673493169c175916a402d3'),
  ('public.handle_booking_message_notification()', '45ab20d13ed0790d70a94d351c3e5f2c', '98e4224bcf47c12f364524f9bb7dae2a'),
  ('public.tr_closed_account_holds()', '678aa45def212b3cc56d702e74a3ad3d', '448483a382b5949cec6310d72c85cfda'),
  ('public.tr_notify_delivery_started()', '2f885937072233b89b7dd20058228a1a', 'acbcd319fe80da9efddfe7cb85ecbccc'),
  ('public.handle_booking_notification()', '6e0cb7ecdea7d6dbbb02ed03835b0c2e', '83d856472dbb08e7adf2255edf1e2b89'),
  ('public.admin_stuck_refunds(integer)', '0e9fa3d787544c6440424b69779d3082', '5d9238da6a88fab268c8368f12abc74c'),
  ('public.admin_delivery_orders(text,integer,integer,text)', 'eb600376b01469b9e949b4a0617d77e0', '0cd34112ac2203d1d77736fcd8b14959'),
  ('taki_internal.erase_account_rest(text,jsonb,boolean)', '110762965ccee10a702a9c2ead2dbc7b', '0456aba5ded3a918a53ca3514b3a6652'),
  ('taki_internal.erased_account_files(text,text[])', 'f5a583fffd835357ec52669b71388815', '35ff73cd1f62d8619ec7de53245a7a38'),
  ('public.taki_erased_accounts_night()', '3cf8e1343fb2b65fc4f61ecde35a26db', '40422d57f378890cdc818025a3b93d7a'),
  ('public.seller_order_stats(integer)', '79b128441f8b8dea7c4a3dcc0482986c', '5e9be2c885df162a03ae143734633417'),
  ('public.bot_get_seller_stats(bigint,text)', '74c47de33608f93a555fad1c3fd3a7b6', 'de82b31ef4082a877441352edac9b015'),
  ('public.bot_get_admin_stats(bigint,text)', '1db826b83dfa9101632eadef6ec9333d', '58e17aa9b0bd3503cae9290584db38f0'),
  ('public.admin_range_summary(timestamptz,timestamptz)', '4d9f8d7f5aac534daf39159035abf413', '1ba9b42f03be1f808efafba07e96f9b1'),
  ('public.admin_top_activity(text,timestamptz,timestamptz,integer)', '1e15494ab20417197236e1166733a132', '8ebfb76f02a4cc631dacfe8a9d889c3b'),
  ('public.admin_gmv_monthly(integer)', 'a343ecb9f803784f037246815341d669', '213bb647c6012105688df5a7bb901ba0'),
  ('public.admin_investor_kpis(integer)', 'c57dd9bee3190543d17d6e2de3d74d55', '86ec5d5b62d1d57c021fd81afa423cd8'),
  ('public.admin_geographic_breakdown(integer,integer)', '37461705c9ab4011ff7c04c8a29fbc59', '759faa87e5d4475acce5d74d6d4d3d2a'),
  ('public.admin_lookup_by_date(date)', '52f83b8b995a25b12c6e3ea497c801f0', '738364d49a185c827961c6a61e8f4ddd'),
  ('public.admin_lookup_by_month(integer,integer)', '2ab682b9b985044466a48769a8e67c15', '7028d7f7adad181bef7c79c81ddacf08'),
  ('public.admin_lookup_by_year(integer)', 'e1f7673b969e92b0baddffe1f5e2ab09', '7524a827efbec2b62a104e026af3e923'),
  ('taki_internal.booked_item(text,jsonb,text)', NULL, '231002b63204211f4022714a472442c5');
DO $known$
DECLARE r record; v text;
BEGIN
  FOR r IN SELECT * FROM v1759_text LOOP
    SELECT md5(prosrc) INTO v FROM pg_proc WHERE oid = to_regprocedure(r.sig);
    IF v IS DISTINCT FROM r.was AND v IS DISTINCT FROM r.becomes THEN
      RAISE EXCEPTION '🔴 v17.59: نصُّ % غيرُ المعروف (%) — لم يُغيَّر شيء', r.sig, COALESCE(v, 'غيرُ موجود');
    END IF;
    UPDATE v1759_text t SET acl = (SELECT p.proacl::text FROM pg_proc p WHERE p.oid = to_regprocedure(r.sig)) WHERE t.sig = r.sig AND r.was IS NOT NULL;
  END LOOP;
END
$known$;

-- ① العمودُ (بلا قيمةٍ افتراضيّة: لا يُعاد كتابُ الجدول)، ومن يملؤه
ALTER TABLE public.bookings ADD COLUMN IF NOT EXISTS booked_item jsonb;
COMMENT ON COLUMN public.bookings.booked_item IS
  'ما حُجز كما قاله العرضُ يومَ الحجز: صفٌّ جزئيٌّ من public.deals (المفاتيحُ والأشكالُ ذاتُها) فيه المختارُ وحده ومكانُ الاستلام، ومعه shop (اسمُ المتجر يومها) وname_norm (الاسمُ كما يقرؤه البحث) وlate_at (نسخةٌ أُخذت لاحقاً لطلبٍ قديم). يكتبه الخادمُ وحده.';

-- كلُّ حارسٍ هنا كي لا يمنع عرضٌ مشوّهُ البيانات حجزاً
CREATE OR REPLACE FUNCTION taki_internal.booked_item(p_deal_id text, p_selected jsonb, p_location_id text)
 RETURNS jsonb
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
  WITH picked AS MATERIALIZED (
    SELECT DISTINCT s->>'g' AS gid, s->>'c' AS cid
      FROM jsonb_array_elements(CASE WHEN jsonb_typeof(p_selected) = 'array' THEN p_selected ELSE '[]' END) s)
  SELECT jsonb_build_object(
    'item_name',        d.item_name,
    'name_norm',        d.name_norm,
    'shop',             NULLIF(btrim(d.shop_name), ''),
    -- سعرُ النوع المختار (وأقلُّها إن اختير أكثرُ من نوع): ما حُسب للقطعة الواحدة فعلاً
    'discounted_price', COALESCE(t.price, d.discounted_price),
    'pos_sku',          NULLIF(btrim(d.pos_sku), ''),
    'variants',         t.list,
    'options', (
      SELECT jsonb_agg(jsonb_build_object('id', o->'id', 'title', o->'title', 'choices', k.list) ORDER BY n)
        FROM jsonb_array_elements(CASE WHEN jsonb_typeof(d.options) = 'array' THEN d.options ELSE '[]' END) WITH ORDINALITY t(o, n)
       CROSS JOIN LATERAL (
         SELECT jsonb_agg(jsonb_strip_nulls(jsonb_build_object('id', c->'id', 'label', c->'label', 'price', c->'price', 'posSku', NULLIF(c->>'posSku', ''))) ORDER BY m) AS list
           FROM jsonb_array_elements(CASE WHEN jsonb_typeof(o->'choices') = 'array' THEN o->'choices' ELSE '[]' END) WITH ORDINALITY x(c, m)
          WHERE EXISTS (SELECT 1 FROM picked p WHERE p.gid = o->>'id' AND p.cid = c->>'id')) k
       WHERE k.list IS NOT NULL),
    -- مكانُ الاستلام وحده، على شكل عنصرٍ من deals.locations. وفرعٌ لا يُعرف يُكتب فارغاً لا الفرعُ الأساسيّ
    'locations', CASE WHEN w.place IS NOT NULL THEN jsonb_build_array(w.place) END,
    'city',             COALESCE(w.place->>'city', d.city),
    'region',           COALESCE(w.place->>'region', d.region))
    -- عنوانُ الصورة الأولى. وصورةٌ محفوظةٌ نصّاً (عروضٌ قديمة) لا تُنسخ: بلا مفتاحٍ تُقرأ الحيّة
    || CASE WHEN d.images[1] ~ '^https?://' THEN jsonb_build_object('images', jsonb_build_array(d.images[1])) ELSE '{}' END
    FROM public.deals d
    CROSS JOIN LATERAL (
      SELECT jsonb_agg(jsonb_strip_nulls(jsonb_build_object('id', v->'id', 'label', v->'label', 'price', v->'price', 'posSku', NULLIF(v->>'posSku', ''))) ORDER BY n) AS list,
             min(CASE WHEN v->>'price' ~ '^[0-9]+(\.[0-9]+)?$' THEN (v->>'price')::numeric END) AS price
        FROM jsonb_array_elements(CASE WHEN jsonb_typeof(d.variants) = 'array' THEN d.variants ELSE '[]' END) WITH ORDINALITY x(v, n)
       WHERE EXISTS (SELECT 1 FROM picked p WHERE p.gid = '__variant__' AND p.cid = v->>'id')) t
    LEFT JOIN LATERAL (SELECT e FROM jsonb_array_elements(CASE WHEN jsonb_typeof(d.locations) = 'array' THEN d.locations ELSE '[]' END) e
                        WHERE e->>'id' = p_location_id LIMIT 1) l ON true
    LEFT JOIN public.store_branches b ON b.id = p_location_id AND b.merchant_id = d.store_id
    LEFT JOIN public.locations m ON m.id = CASE WHEN l.e IS NOT NULL THEN l.e->>'locationId' WHEN b.id IS NOT NULL THEN b.location_id ELSE d.location_id END
    CROSS JOIN LATERAL (SELECT NULLIF(jsonb_strip_nulls(CASE
      WHEN l.e IS NOT NULL OR b.id IS NOT NULL THEN jsonb_build_object(
        'id',     p_location_id,
        'name',   COALESCE(NULLIF(l.e->>'name', ''), b.name_ar, m.name),
        'nameEn', COALESCE(NULLIF(l.e->>'nameEn', ''), NULLIF(b.name_en, ''), m.name_en),
        'address', NULLIF(b.address, ''),
        'lat',    COALESCE(to_jsonb(m.lat), NULLIF(l.e->'lat', 'null'), to_jsonb(b.map_lat)),
        'lng',    COALESCE(to_jsonb(m.lng), NULLIF(l.e->'lng', 'null'), to_jsonb(b.map_lng)),
        'city',   COALESCE(NULLIF(l.e->>'city', ''), m.city_id, b.city_id),
        'region', COALESCE(NULLIF(l.e->>'region', ''), b.region_id),
        'locationId', m.id,
        'googleMapsLink', COALESCE(NULLIF(l.e->>'googleMapsLink', ''), NULLIF(b.google_maps_link, ''), m.google_maps_link))
      WHEN p_location_id IS NULL OR p_location_id = 'primary' THEN jsonb_build_object(
        'id', 'primary',
        'name',   COALESCE(m.name, NULLIF(d.custom_location_name, '')),
        'nameEn', m.name_en,
        'lat',    COALESCE(m.lat, d.map_lat),
        'lng',    COALESCE(m.lng, d.map_lng),
        'city',   COALESCE(m.city_id, NULLIF(d.city, '')),
        'region', NULLIF(d.region, ''),
        'locationId', m.id,
        'googleMapsLink', COALESCE(NULLIF(d.google_maps_link, ''), m.google_maps_link))
      END), '{"id": "primary"}') AS place) w
   WHERE d.id = p_deal_id
$function$;
REVOKE ALL ON FUNCTION taki_internal.booked_item(text, jsonb, text) FROM PUBLIC, anon, authenticated;

-- المبلغُ والنسخةُ من جملةٍ واحدة، ودالّتاهما STABLE ⇒ نسخةٌ واحدة من العرض لهما
CREATE OR REPLACE FUNCTION public.tr_ae_set_booking_total()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
BEGIN
  SELECT (public.taki_booking_amount(NEW.deal_id, NEW.booked_quantity, NEW.selected_options, NEW.delivery_fee)->>'total')::numeric,
         taki_internal.booked_item(NEW.deal_id, NEW.selected_options, NEW.location_id)
    INTO NEW.total_amount, NEW.booked_item;
  RETURN NEW;
END
$function$;

-- ④ تعديلُ الكمّية من البوت
CREATE OR REPLACE FUNCTION public.bot_update_booking(p_telegram_id bigint, p_barcode text, p_quantity integer DEFAULT NULL::integer, p_prep_time text DEFAULT NULL::text, p_notes text DEFAULT NULL::text, p_whatsapp_id text DEFAULT NULL::text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE v_uid text; v_b bookings%ROWTYPE; v_deal deals%ROWTYPE; v_newqty int; v_delta int; v_fee numeric; v_price numeric; v_total numeric; v_capped boolean; v_ok boolean;
BEGIN
  SELECT id INTO v_uid FROM users WHERE id = public._bot_uid(p_telegram_id, p_whatsapp_id) AND deleted_at IS NULL LIMIT 1;
  IF v_uid IS NULL THEN RETURN jsonb_build_object('success', false, 'error', 'not_linked'); END IF;
  -- v17.59 — والصفُّ مقفولٌ حتى ينتهي التعديل: ضغطتان معاً كانتا تخصمان الفرقَ مرّتين
  SELECT * INTO v_b FROM bookings WHERE barcode = UPPER(p_barcode) AND user_id = v_uid LIMIT 1 FOR UPDATE;
  IF NOT FOUND THEN RETURN jsonb_build_object('success', false, 'error', 'not_found'); END IF;
  IF v_b.status <> 'pending' THEN RETURN jsonb_build_object('success', false, 'error', 'not_editable', 'status', v_b.status); END IF;
  SELECT * INTO v_deal FROM deals WHERE id = v_b.deal_id LIMIT 1;

  v_newqty := COALESCE(p_quantity, v_b.booked_quantity);
  IF v_newqty < 1 THEN v_newqty := 1; END IF;
  v_delta := v_newqty - v_b.booked_quantity;
  IF v_delta <> 0 THEN
    -- v17.59 — ما دُفع أو بدأ دفعُه ثبت مبلغُه. وطلبٌ بأنواعٍ مختارة أو من فرعٍ له كمّيتُه: عددُه موزَّعٌ على الأنواع والفروع، ولا يعرف البوتُ من أيّها يزيد.
    IF v_b.paid_at IS NOT NULL OR v_b.payment_expected IS NOT NULL
       OR jsonb_array_length(CASE WHEN jsonb_typeof(v_b.selected_options) = 'array' THEN v_b.selected_options ELSE '[]' END) > 0
       OR (v_b.location_id IS NOT NULL AND v_deal.loc_qty_mode = 'per_location') THEN
      RETURN jsonb_build_object('success', false, 'error', 'not_editable', 'status', v_b.status);
    END IF;
    -- v12.28: respect the merchant's per-booking cap on edits as well
    IF COALESCE(v_deal.max_per_booking, 0) > 0 AND v_newqty > v_deal.max_per_booking THEN
      RETURN jsonb_build_object('success', false, 'error', 'max_qty', 'limit', v_deal.max_per_booking);
    END IF;
    v_capped := NOT COALESCE(v_deal.is_unlimited,false) AND COALESCE(v_deal.initial_quantity,0) > 0;      -- كشرط الحجز نفسِه
    IF v_capped AND v_delta > 0 AND COALESCE(v_deal.quantity,0) < v_delta THEN
      RETURN jsonb_build_object('success', false, 'error', 'no_quantity', 'available', v_b.booked_quantity + COALESCE(v_deal.quantity,0));
    END IF;
    -- v17.59 — سعرُ القطعة ما حُجزت به. والزيادةُ بيعٌ جديد: لا تكون بسعرٍ مضى ولا من عرضٍ انتهى أو أُوقف
    v_fee   := COALESCE(v_b.delivery_fee, 0);
    v_price := COALESCE((v_b.total_amount - v_fee) / GREATEST(v_b.booked_quantity, 1), v_deal.discounted_price, 0);
    IF v_delta > 0 AND (v_deal.status IS DISTINCT FROM 'active' OR COALESCE(v_deal.sold_out, false)
       OR round(COALESCE(v_deal.discounted_price, 0), 2) <> round(v_price, 2)
       OR (EXTRACT(epoch FROM now()) * 1000)::bigint > public.taki_deal_expiry_ms(v_deal.starts_at, v_deal.created_at, v_deal.expires_in_minutes)) THEN
      RETURN jsonb_build_object('success', false, 'error', 'no_quantity', 'available', v_b.booked_quantity);
    END IF;
    IF NOT COALESCE(v_deal.is_unlimited,false) THEN
      -- v17.59 — خصمٌ من المتبقّي لا إعلانُ مخزونٍ جديد: بلا هذا الوسم كان المشغّلُ يخصم كلَّ المحجوز مرّةً أخرى مع كلّ تعديل
      PERFORM set_config('taki.stock_derived', '1', true);
      UPDATE deals SET quantity = GREATEST(0, COALESCE(quantity,0) - v_delta) WHERE id = v_b.deal_id AND (v_delta < 0 OR NOT v_capped OR quantity >= v_delta);
      v_ok := FOUND;
      PERFORM set_config('taki.stock_derived', '0', true);
      IF NOT v_ok THEN RETURN jsonb_build_object('success', false, 'error', 'no_quantity', 'available', v_b.booked_quantity); END IF;
    END IF;
    v_total := round(v_price * v_newqty + v_fee, 2);
  END IF;

  UPDATE bookings SET
    booked_quantity = v_newqty,
    total_amount = COALESCE(v_total, total_amount),
    prep_time = COALESCE(NULLIF(btrim(COALESCE(p_prep_time,'')),''), prep_time),
    notes = CASE WHEN p_notes IS NULL THEN notes ELSE NULLIF(btrim(p_notes),'') END
  WHERE barcode = v_b.barcode AND user_id = v_uid;
  IF v_total IS NOT NULL THEN
    UPDATE order_invoices i
       SET total = v_total,
           vat_base   = CASE WHEN i.vat_rate IS NOT NULL THEN round(v_total / (1 + i.vat_rate / 100), 2) END,
           vat_amount = CASE WHEN i.vat_rate IS NOT NULL THEN v_total - round(v_total / (1 + i.vat_rate / 100), 2) END
     WHERE i.barcode = v_b.barcode AND i.issued_at IS NULL;
  END IF;

  RETURN jsonb_build_object('success', true, 'quantity', v_newqty);
END;
$function$;

-- ② و③ و⑤ وما يمسّ محوَ الحساب: قطعةٌ محلَّ قطعةٍ في الدالّة القائمة، وكلُّ قطعةٍ تُوجد بعددها أو تتوقّف الهجرة
CREATE TEMP TABLE v1759_cut (n serial, sig text NOT NULL, times int NOT NULL DEFAULT 1, cut text NOT NULL, put text NOT NULL) ON COMMIT DROP;
INSERT INTO v1759_cut (sig, times, cut, put) VALUES
-- العميلُ لا يكتب النسخة: ما في الصفّ يبقى
('public.tr_client_write_bookings()', 1, $a$        NEW.acknowledged_at := OLD.acknowledged_at;$a$,
 $b$        NEW.booked_item := OLD.booked_item;
        NEW.acknowledged_at := OLD.acknowledged_at;$b$),
-- قائمةُ الموقع والتطبيق (بكلّ نسخه)
('public.browse_bookings(text,text,text,text,text,integer)', 1,
 $a$(SELECT to_jsonb(d) - 'search_vec' - 'name_norm' - 'loc_keys'$a$,
 $b$(SELECT (to_jsonb(d) || COALESCE(r.booked_item || jsonb_build_object('original_price', r.booked_item->'discounted_price', 'discount_percentage', 0), '{}')) - 'search_vec' - 'name_norm' - 'loc_keys'$b$),
('public.browse_bookings(text,text,text,text,text,integer)', 1,
 $a$      '                 AND dd.store_id = b.store_id AND dd.name_norm LIKE %1$L)'$a$,
 $b$      '                 AND dd.store_id = b.store_id AND dd.name_norm LIKE %1$L)'
      '      OR b.booked_item->>''name_norm'' LIKE %1$L'$b$),
-- الإيصال
('public.get_booking_card(text)', 1, $a$  v_deal_found := FOUND;$a$, $b$  v_deal_found := FOUND;
  v_d := jsonb_populate_record(v_d, v_b.booked_item);$b$),
('public.get_booking_card(text)', 1, $a$    'original_price',      v_d.original_price,$a$,
 $b$    'original_price',      CASE WHEN v_b.booked_item IS NULL THEN v_d.original_price ELSE v_d.discounted_price END,$b$),
('public.get_booking_card(text)', 1, $a$    'discount_percentage', v_d.discount_percentage,$a$,
 $b$    'discount_percentage', CASE WHEN v_b.booked_item IS NULL THEN v_d.discount_percentage ELSE 0 END,
    'total_amount',        v_b.total_amount,
    'selected_options',    v_b.selected_options,
    'location_id',         v_b.location_id,
    'booked_item',         v_b.booked_item,$b$),
-- الماسحُ والبوتان
('public._booking_card(text,text)', 1, $a$COALESCE(d.item_name,'العرض')$a$, $b$COALESCE(b.booked_item->>'item_name', d.item_name, 'العرض'), 'location_name', b.booked_item#>>'{locations,0,name}'$b$),
('public.bot_get_booking_invoice(text,text)', 1, $a$  SELECT * INTO v_d FROM public.deals WHERE id = v_b.deal_id;$a$,
 $b$  SELECT * INTO v_d FROM public.deals WHERE id = v_b.deal_id;
  v_d := jsonb_populate_record(v_d, v_b.booked_item);$b$),
('public.bot_get_booking_invoice(text,text)', 1, $a$    'booked_at',     v_b.booked_at,$a$,
 $b$    'booked_at',     v_b.booked_at,
    'expiry_time',   v_b.expiry_time,$b$),
('public.bot_get_my_bookings(bigint,text,text)', 1, $a$'deal_name', d.item_name,$a$, $b$'deal_name', COALESCE(b.booked_item->>'item_name', d.item_name),$b$),
('public.bot_get_my_bookings(bigint,text,text)', 1, $a$'image', (d.images)[1],$a$,
 $b$'image', COALESCE(b.booked_item#>>'{images,0}', (d.images)[1]), 'location_name', b.booked_item#>>'{locations,0,name}',$b$),
('public.bot_get_my_bookings(bigint,text,text)', 1, $a$ORDER BY b.booked_at DESC LIMIT 20$a$, $b$ORDER BY b.booked_at DESC LIMIT CASE WHEN p_scope = 'current' THEN 200 ELSE 20 END$b$),
('public.bot_get_seller_bookings(bigint,text,text)', 1, $a$'deal_name', d.item_name,$a$, $b$'deal_name', COALESCE(b.booked_item->>'item_name', d.item_name),$b$),
('public.bot_get_seller_bookings(bigint,text,text)', 1, $a$ORDER BY b.booked_at DESC LIMIT 30$a$, $b$ORDER BY b.booked_at DESC LIMIT CASE WHEN p_scope = 'current' THEN 200 ELSE 30 END$b$),
('public.bot_verify_booking(bigint,text,text)', 1, $a$'deal_name', v_d.item_name,$a$, $b$'deal_name', COALESCE(v_b.booked_item->>'item_name', v_d.item_name),$b$),
('public.bot_booking_chat(bigint,text,text)', 1, $a$'deal_name', COALESCE(v_deal_name,'العرض'),$a$, $b$'deal_name', COALESCE(v_b.booked_item->>'item_name', v_deal_name, 'العرض'),$b$),
('public.bot_booking_countdown(bigint,text,text)', 1, $a$'deal_name', COALESCE(v_deal, ''),$a$, $b$'deal_name', COALESCE(v_b.booked_item->>'item_name', v_deal, ''),$b$),
-- الإشعارات
('public.handle_booking_message_notification()', 1, $a$item_name := COALESCE(item_name, 'العرض');$a$, $b$item_name := COALESCE(booking_row.booked_item->>'item_name', item_name, 'العرض');$b$),
('public.tr_closed_account_holds()', 1, $a$RETURNING b.barcode, b.user_id, b.store_id, b.deal_id)$a$, $b$RETURNING b.barcode, b.user_id, b.store_id, b.deal_id, b.booked_item)$b$),
('public.tr_closed_account_holds()', 1, $a$b.expiry_time, b.paid_at, h.told)$a$, $b$b.expiry_time, b.paid_at, h.told, b.booked_item)$b$),
('public.tr_closed_account_holds()', 1, $a$RETURNING b.barcode, b.user_id, b.deal_id)$a$, $b$RETURNING b.barcode, b.user_id, b.deal_id, b.booked_item)$b$),
('public.tr_closed_account_holds()', 2, $a$(SELECT NULLIF(btrim(d.item_name), '') AS name FROM public.deals d WHERE d.id = c.deal_id)$a$,
 $b$(SELECT NULLIF(btrim(COALESCE(c.booked_item->>'item_name', d.item_name)), '') AS name FROM public.deals d WHERE d.id = c.deal_id)$b$),
('public.tr_closed_account_holds()', 1, $a$(SELECT NULLIF(btrim(d.item_name), '') AS name FROM public.deals d WHERE d.id = b.deal_id)$a$,
 $b$(SELECT NULLIF(btrim(COALESCE(b.booked_item->>'item_name', d.item_name)), '') AS name FROM public.deals d WHERE d.id = b.deal_id)$b$),
('public.tr_notify_delivery_started()', 1, $a$coalesce(d.item_name, 'طلبك')$a$, $b$coalesce(b.booked_item->>'item_name', d.item_name, 'طلبك')$b$),
('public.handle_booking_notification()', 1, $a$item_name := COALESCE(item_name, 'العرض');$a$, $b$item_name := COALESCE(NEW.booked_item->>'item_name', item_name, 'العرض');$b$),
-- من ألغى؟ المهلةُ حين يلغي الخادمُ وحده، لا كلُّ إلغاءٍ بعد الموعد (طلبٌ في الطريق ألغاه صاحبُه ليس منتهياً)
('public.handle_booking_notification()', 1, $a$v_expired := (NEW.expiry_time IS NOT NULL AND NEW.expiry_time < v_now);$a$,
 $b$v_expired := CASE WHEN NEW.cancelled_by IS NULL THEN COALESCE(NEW.expiry_time < v_now, false) ELSE NEW.cancelled_by = 'system' END;$b$),
('public.handle_booking_notification()', 1, $a$CASE WHEN v_expired THEN 'انتهت مدة حجز ' || item_name || ' فأُلغي تلقائياً وأُتيح العرض للآخرين.'
                     ELSE 'تم إلغاء حجز ' || item_name || '.' END,$a$,
 $b$CASE WHEN v_expired AND NEW.fulfillment = 'delivery' THEN 'لم يُرسل المتجر طلب ' || item_name || ' قبل انتهاء مهلته، فأُلغي تلقائياً.'
                     WHEN v_expired THEN 'انتهت مدة حجز ' || item_name || ' فأُلغي تلقائياً.'
                     WHEN NEW.cancelled_by = 'seller' THEN 'ألغى ' || seller_name || ' حجزك لـ ' || item_name || '.'
                     ELSE 'تم إلغاء حجز ' || item_name || '.' END,$b$),
('public.handle_booking_notification()', 1, $a$CASE WHEN v_expired THEN 'Your booking for ' || item_name || ' expired and was auto-cancelled.'
                     ELSE 'Booking for ' || item_name || ' has been cancelled.' END,$a$,
 $b$CASE WHEN v_expired AND NEW.fulfillment = 'delivery' THEN 'The store did not send your order for ' || item_name || ' in time, so it was cancelled automatically.'
                     WHEN v_expired THEN 'Your booking for ' || item_name || ' expired and was auto-cancelled.'
                     WHEN NEW.cancelled_by = 'seller' THEN seller_name || ' cancelled your booking for ' || item_name || '.'
                     ELSE 'Booking for ' || item_name || ' has been cancelled.' END,$b$),
('public.handle_booking_notification()', 1, $a$CASE WHEN v_expired THEN '⏰ انتهى حجز دون استلام' ELSE$a$,
 $b$CASE WHEN v_expired AND NEW.fulfillment = 'delivery' THEN '⏰ انتهت مهلة طلب توصيل' WHEN v_expired THEN '⏰ انتهى حجز دون استلام' ELSE$b$),
('public.handle_booking_notification()', 1, $a$CASE WHEN v_expired THEN 'انتهت مدة حجز ' || item_name || ' من ' || buyer_name || ' دون استلام، وأُلغي تلقائياً.'
                     ELSE$a$,
 $b$CASE WHEN v_expired AND NEW.fulfillment = 'delivery' THEN 'انتهت مهلة طلب ' || item_name || ' من ' || buyer_name || ' قبل إرساله، وأُلغي تلقائياً.'
                     WHEN v_expired THEN 'انتهت مدة حجز ' || item_name || ' من ' || buyer_name || ' دون استلام، وأُلغي تلقائياً.'
                     WHEN NEW.cancelled_by = 'seller' THEN 'ألغى متجرك حجز ' || item_name || ' الذي طلبه ' || buyer_name || '.'
                     ELSE$b$),
('public.handle_booking_notification()', 1, $a$CASE WHEN v_expired THEN 'Booking for ' || item_name || ' by ' || buyer_name || ' expired without pickup and was auto-cancelled.'
                     ELSE$a$,
 $b$CASE WHEN v_expired AND NEW.fulfillment = 'delivery' THEN 'The delivery order for ' || item_name || ' by ' || buyer_name || ' was not sent in time and was cancelled automatically.'
                     WHEN v_expired THEN 'Booking for ' || item_name || ' by ' || buyer_name || ' expired without pickup and was auto-cancelled.'
                     WHEN NEW.cancelled_by = 'seller' THEN 'Your store cancelled the booking for ' || item_name || ' made by ' || buyer_name || '.'
                     ELSE$b$),
-- قوائمُ المدير
('public.admin_stuck_refunds(integer)', 1, $a$COALESCE(d.item_name, '—')$a$, $b$COALESCE(b.booked_item->>'item_name', d.item_name, '—')$b$),
('public.admin_delivery_orders(text,integer,integer,text)', 1, $a$           d.item_name, b.payment_method,$a$, $b$           COALESCE(b.booked_item->>'item_name', d.item_name) AS item_name, b.payment_method,$b$),
('public.admin_delivery_orders(text,integer,integer,text)', 1, $a$public.taki_norm(COALESCE(d.item_name,''))$a$, $b$public.taki_norm(COALESCE(b.booked_item->>'item_name', d.item_name, ''))$b$),
-- محوُ الحساب: مكانُ المتجر واسمُه يخرجان من النسخ أيضاً، وصورةٌ لا تذكرها إلا نسخةٌ لا تُحذف
('taki_internal.erase_account_rest(text,jsonb,boolean)', 1,
 $a$     SET locations = NULL, custom_location_name = NULL, google_maps_link = NULL, map_lat = NULL, map_lng = NULL
   WHERE store_id = p_user;$a$,
 $b$     SET locations = NULL, custom_location_name = NULL, google_maps_link = NULL, map_lat = NULL, map_lng = NULL
   WHERE store_id = p_user;
  UPDATE public.bookings SET booked_item = booked_item - ARRAY['locations', 'shop'] WHERE store_id = p_user AND booked_item ?| ARRAY['locations', 'shop'];$b$),
('taki_internal.erased_account_files(text,text[])', 1,
 $a$FROM public.deals d WHERE d.store_id = p_user
$a$,
 $b$FROM public.deals d WHERE d.store_id = p_user
            UNION ALL SELECT b.booked_item->>'images' FROM public.bookings b WHERE b.store_id = p_user
$b$),
('public.taki_erased_accounts_night()', 1,
 $a$FROM (SELECT concat(d.images, d.variants, d.options) FROM public.deals d
$a$,
 $b$FROM (SELECT concat(d.images, d.variants, d.options) FROM public.deals d
              UNION ALL SELECT b.booked_item->>'images' FROM public.bookings b WHERE b.store_id IN (SELECT unnest(v_ids))
$b$),
-- يومُ الرياض من منتصف ليله، لا من الثالثة فجراً
('public.seller_order_stats(integer)', 1, $a$((now() AT TIME ZONE 'Asia/Riyadh')::date - (v_days - 1))::timestamptz$a$, $b$((now() AT TIME ZONE 'Asia/Riyadh')::date - (v_days - 1))::timestamp AT TIME ZONE 'Asia/Riyadh'$b$),
('public.bot_get_seller_stats(bigint,text)', 1, $a$date_trunc('day', NOW() AT TIME ZONE 'Asia/Riyadh'))$a$, $b$date_trunc('day', NOW() AT TIME ZONE 'Asia/Riyadh') AT TIME ZONE 'Asia/Riyadh')$b$),
('public.bot_get_admin_stats(bigint,text)', 1, $a$date_trunc('day', NOW() AT TIME ZONE 'Asia/Riyadh'))$a$, $b$date_trunc('day', NOW() AT TIME ZONE 'Asia/Riyadh') AT TIME ZONE 'Asia/Riyadh')$b$);

-- المبيعاتُ من المبلغ المكتوب على الطلب (بلا رسوم التوصيل). وطلبٌ بلا مبلغٍ مكتوب يُحسب كما كان
INSERT INTO v1759_cut (sig, times, cut, put)
SELECT s.sig, s.times, p.cut, p.put
  FROM (VALUES
    ('public.seller_order_stats(integer)', 5, 1), ('public.bot_get_seller_stats(bigint,text)', 1, 3), ('public.admin_range_summary(timestamptz,timestamptz)', 1, 3),
    ('public.admin_top_activity(text,timestamptz,timestamptz,integer)', 2, 3), ('public.admin_gmv_monthly(integer)', 2, 2), ('public.admin_investor_kpis(integer)', 3, 2),
    ('public.admin_geographic_breakdown(integer,integer)', 1, 2), ('public.admin_lookup_by_date(date)', 1, 5), ('public.admin_lookup_by_month(integer,integer)', 1, 5),
    ('public.admin_lookup_by_year(integer)', 1, 4), ('public.admin_lookup_by_year(integer)', 1, 5)) s(sig, times, kind)
  JOIN (VALUES
    (1, 'COALESCE(d.discounted_price,0) * COALESCE(b.booked_quantity,1)', 'COALESCE(b.total_amount - COALESCE(b.delivery_fee,0), COALESCE(d.discounted_price,0) * COALESCE(b.booked_quantity,1))'),
    (2, 'b.booked_quantity * COALESCE(d.discounted_price, 0)', 'COALESCE(b.total_amount - COALESCE(b.delivery_fee, 0), b.booked_quantity * COALESCE(d.discounted_price, 0))'),
    (3, 'd.discounted_price * b.booked_quantity', 'COALESCE(b.total_amount - COALESCE(b.delivery_fee, 0), d.discounted_price * b.booked_quantity)'),
    (4, 'bk.booked_quantity * COALESCE(bk.discounted_price, 0)', 'COALESCE(bk.total_amount - COALESCE(bk.delivery_fee, 0), bk.booked_quantity * COALESCE(bk.discounted_price, 0))'),
    (5, '(SUM(booked_quantity * COALESCE(discounted_price, 0))', '(SUM(COALESCE(total_amount - COALESCE(delivery_fee, 0), booked_quantity * COALESCE(discounted_price, 0)))')) p(kind, cut, put)
    ON p.kind = s.kind;

DO $cut$
DECLARE r record; c record; v_def text; v_found int;
BEGIN
  FOR r IN SELECT t.sig, t.was FROM v1759_text t WHERE EXISTS (SELECT 1 FROM v1759_cut k WHERE k.sig = t.sig) ORDER BY t.sig LOOP
    IF (SELECT md5(prosrc) FROM pg_proc WHERE oid = to_regprocedure(r.sig)) <> r.was THEN CONTINUE; END IF;      -- كُتبت في تشغيلٍ سابق
    v_def := pg_get_functiondef(to_regprocedure(r.sig));
    FOR c IN SELECT * FROM v1759_cut x WHERE x.sig = r.sig ORDER BY x.n LOOP
      v_found := (length(v_def) - length(replace(v_def, c.cut, ''))) / length(c.cut);
      IF v_found <> c.times THEN RAISE EXCEPTION '🔴 v17.59: القطعةُ % في % وُجدت % مرّة والمنتظر %', c.n, r.sig, v_found, c.times; END IF;
      v_def := replace(v_def, c.cut, c.put);
    END LOOP;
    EXECUTE v_def;
  END LOOP;
  IF EXISTS (SELECT 1 FROM v1759_cut k WHERE NOT EXISTS (SELECT 1 FROM v1759_text t WHERE t.sig = k.sig)) THEN RAISE EXCEPTION '🔴 v17.59: قطعةٌ لدالّةٍ بلا بصمة'; END IF;
END
$cut$;

-- ⑥ وما حُجز قبل هذه الهجرة يأخذ نسختَه من عرض اليوم: لا يتغيّر بعدها. وحين لا يجمع سعرُ اليوم المبلغَ المكتوب (أو لا يُحسب: سعرٌ مكتوبٌ بحروف) فالمبلغُ يقول سعرَ القطعة.
--    بلا مشغّلات: لا إشعارَ ولا سجلَّ ولا كمّية ولا فاتورة تتحرّك، ولا يُمسّ عمودٌ آخر.
CREATE TEMP TABLE v1759_was ON COMMIT DROP AS
  SELECT md5(COALESCE(string_agg(md5((to_jsonb(b) - 'booked_item')::text), '' ORDER BY b.barcode), '')) AS rest, count(*) AS n FROM public.bookings b;
CREATE OR REPLACE FUNCTION pg_temp.v1759_today(o public.bookings) RETURNS numeric LANGUAGE plpgsql STABLE AS $today$
BEGIN
  RETURN (public.taki_booking_amount(o.deal_id, o.booked_quantity, o.selected_options, o.delivery_fee)->>'total')::numeric;
EXCEPTION WHEN data_exception THEN RETURN NULL;      -- عرضٌ واحدٌ مشوّهٌ لا يوقف الهجرة
END $today$;
SET LOCAL session_replication_role = replica;
UPDATE public.bookings b
   SET booked_item = x.item || jsonb_strip_nulls(jsonb_build_object('late_at', (extract(epoch FROM now()) * 1000)::bigint, 'discounted_price', x.price))
  FROM (SELECT o.barcode, taki_internal.booked_item(o.deal_id, o.selected_options, o.location_id) AS item,
               CASE WHEN o.booked_quantity > 0 AND o.total_amount IS DISTINCT FROM pg_temp.v1759_today(o)      -- وبلا مبلغٍ مكتوبٍ: فراغٌ، فسعرُ العرض
                    THEN round((o.total_amount - COALESCE(o.delivery_fee, 0)) / o.booked_quantity, 2) END AS price
          FROM public.bookings o WHERE o.booked_item IS NULL) x
 WHERE b.barcode = x.barcode AND b.booked_item IS NULL AND x.item IS NOT NULL;
-- ومتجرٌ مُحي حسابُه قبل هذه الهجرة: لا يعود اسمُه ولا مكانُه إلى نسخ طلباته (كما يفعل المحوُ بعدها)
UPDATE public.bookings b SET booked_item = b.booked_item - ARRAY['locations', 'shop'] FROM public.users u
 WHERE u.id = b.store_id AND COALESCE(u.is_anonymized, false) AND b.booked_item ?| ARRAY['locations', 'shop'];
SET LOCAL session_replication_role = origin;

-- تحقّقٌ قبل الاعتماد: كلُّ نصٍّ كما جُرِّب، ومن ينادي ماذا كما كان، ولا عمودَ آخرُ تغيّر في الطلبات، ولا طلبَ له عرضٌ بلا نسخة
DO $verify$
DECLARE r record; v text;
BEGIN
  FOR r IN SELECT * FROM v1759_text LOOP
    SELECT md5(prosrc) INTO v FROM pg_proc WHERE oid = to_regprocedure(r.sig);
    IF v IS DISTINCT FROM r.becomes THEN RAISE EXCEPTION '🔴 v17.59: لم يُكتب نصُّ % كما جُرِّب (%)', r.sig, v; END IF;
    IF r.was IS NOT NULL AND (SELECT p.proacl::text FROM pg_proc p WHERE p.oid = to_regprocedure(r.sig)) IS DISTINCT FROM r.acl THEN
      RAISE EXCEPTION '🔴 v17.59: صلاحيّاتُ % ليست كما كانت', r.sig;
    END IF;
  END LOOP;
  IF has_function_privilege('authenticated', 'taki_internal.booked_item(text,jsonb,text)', 'EXECUTE') OR has_function_privilege('anon', 'taki_internal.booked_item(text,jsonb,text)', 'EXECUTE') THEN
    RAISE EXCEPTION '🔴 v17.59: دالّةُ النسخة مفتوحةٌ للعميل';
  END IF;
  IF (SELECT md5(COALESCE(string_agg(md5((to_jsonb(b) - 'booked_item')::text), '' ORDER BY b.barcode), '')) FROM public.bookings b) IS DISTINCT FROM (SELECT rest FROM v1759_was) THEN
    RAISE EXCEPTION '🔴 v17.59: تغيّر في الطلبات غيرُ عمود النسخة';
  END IF;
  IF EXISTS (SELECT 1 FROM public.bookings b JOIN public.deals d ON d.id = b.deal_id WHERE b.booked_item IS NULL) THEN
    RAISE EXCEPTION '🔴 v17.59: بقي طلبٌ له عرضٌ بلا نسخة';
  END IF;
  IF EXISTS (SELECT 1 FROM public.bookings b JOIN public.users u ON u.id = b.store_id WHERE COALESCE(u.is_anonymized, false) AND b.booked_item ?| ARRAY['locations', 'shop']) THEN
    RAISE EXCEPTION '🔴 v17.59: مكانُ متجرٍ مُحي حسابُه بقي في نسخ طلباته'; END IF;
  IF current_setting('session_replication_role') <> 'origin' THEN RAISE EXCEPTION '🔴 v17.59: المشغّلاتُ ما زالت متوقّفة'; END IF;
END
$verify$;

NOTIFY pgrst, 'reload schema';

SELECT * FROM (VALUES
  (0, 'الخادم', current_setting('server_version') || ' · ' || current_database()),
  (1, 'النصوص المكتوبة', (SELECT count(*)::text FROM v1759_text t JOIN pg_proc p ON p.oid = to_regprocedure(t.sig) AND md5(p.prosrc) = t.becomes) || ' من ' || (SELECT count(*) FROM v1759_text)),
  (2, 'طلبات لها نسختها', (SELECT count(*)::text FROM public.bookings WHERE booked_item IS NOT NULL) || ' من ' || (SELECT count(*) FROM public.bookings)),
  (3, 'أعمدة الطلبات الأخرى', 'كما كانت')
) r(n, "البند", "القيمة") ORDER BY n;

COMMIT;
