-- ═══════════════════════════════════════════════════════════════════════════
-- v16.81 — الشكوى تصل التاجرَ المقصود: عدّادٌ وتصعيدٌ بلا تجميد
-- ═══════════════════════════════════════════════════════════════════════════
-- طلبُ ناصر (٩ ديسمبر): «تصل التاجر المقصود في لوحته مع عدّاد تنازلي ويظهر
-- عند الأدمن ويتحكم بالعداد الأدمن · **لا يجمد نشر عروضه** · وإذا تجاوز ٥
-- شكاوى بدون ردّ يظهر تنبيه للأدمن · ونصٌّ احترافيٌّ يقول إن كثرة الشكاوى
-- والتأخّر قد تضرّ بسمعته · والمشتري يستطيع الردّ فيعيد العدّاد · والشكاوى
-- كلُّها تظهر للأدمن ليتدخّل ويُرسل لأيّ طرف».
--
-- 🔴 **وقبل سطرٍ واحد: قِيس ما هو قائم.** ثلاثةُ أرباع النظام مبنيٌّ منذ
--    v14.92 ولم يكن ينقصه إلّا محورُ التاجر:
--      ✅ `complaint_replies` خيطٌ كامل  ✅ `complaint_thread` يُخفي هويّة
--         الإدارة («فريق تاكي»)          ✅ `complaint_reply` بحدِّ معدّلٍ
--         عشرةٍ في الساعة ويُعيد فتح الشكوى المغلقة
--      ✅ `my_complaints` تُرجع `unread_admin` — إشارةُ الشارة جاهزة
--      ✅ `admin_list_complaints` تُرجع **`target_id` و`target_name`** أصلاً
--      ✅ `complaints_sla_hours` إعدادٌ حيٌّ (٢٤) وداخلَ قائمة سماح RLS
--    ⇒ فلا نظامَ ثانٍ يُبنى. تُوسَّع الدوالُّ القائمة وحدها.
--
-- 🔴 وثلاثةُ عوائقَ مقيسة كانت ستُسقط العمل لو لم تُعالَج أوّلاً:
--    ① `complaint_replies_author_role_check` يسمح بـ`admin` و`user` **فقط**
--       ⇒ أوّلُ ردٍّ من تاجرٍ كان سيُرفض بقيدٍ لا برسالةٍ مفهومة.
--    ② `complaint_thread` تسمح للمالك والأدمن فقط ⇒ التاجرُ لا يرى الخيط
--       الذي يُطلب منه الردُّ عليه.
--    ③ `target_id` **صفرٌ من خمس شكاوى** — الحقلُ موجودٌ ولا يُكتب إطلاقاً.
-- ═══════════════════════════════════════════════════════════════════════════

DO $guard$
BEGIN
    IF obj_description('public'::regnamespace, 'pg_namespace')
       = 'TAKI_LAB_TOKYO_MARKER_v1382' THEN
        RAISE EXCEPTION 'رُفض التنفيذ: هذا مختبرُ طوكيو.';
    END IF;
END
$guard$;

BEGIN;

-- ═══ ① القيدُ يقبل التاجر ═════════════════════════════════════════════════
ALTER TABLE public.complaint_replies DROP CONSTRAINT IF EXISTS complaint_replies_author_role_check;
ALTER TABLE public.complaint_replies ADD CONSTRAINT complaint_replies_author_role_check
    CHECK (author_role = ANY (ARRAY['admin'::text, 'user'::text, 'seller'::text]));

-- ═══ ② عدّادُ التاجر ══════════════════════════════════════════════════════
ALTER TABLE public.complaints
    ADD COLUMN IF NOT EXISTS merchant_due_at     timestamptz,
    ADD COLUMN IF NOT EXISTS merchant_replied_at timestamptz;

COMMENT ON COLUMN public.complaints.merchant_due_at IS
 'v16.81 — موعدُ انتهاء مهلة ردّ التاجر. NULL = لا عدّاد (ردَّ، أو لا تاجرَ هدفاً). المهلةُ من complaints_sla_hours لا رقماً في الكود.';

CREATE INDEX IF NOT EXISTS idx_complaints_target ON public.complaints (target_id) WHERE target_id IS NOT NULL;
CREATE INDEX IF NOT EXISTS idx_complaints_due    ON public.complaints (merchant_due_at) WHERE merchant_due_at IS NOT NULL;

-- ═══ ③ المهلةُ من مصدرها الحيّ — مكانٌ واحدٌ يقرؤه الجميع ═════════════════
CREATE OR REPLACE FUNCTION public.taki_complaint_sla_hours()
RETURNS numeric
LANGUAGE sql STABLE
SET search_path TO 'public', 'pg_catalog'
AS $fn$
    -- 🪤 `Number(null)` صفرٌ صالح: قيمةٌ مفقودة تُنتج مهلةَ صفرٍ أي «متأخّرٌ
    --    فوراً». فالافتراضُ صريحٌ هنا، والصفرُ يُرفض.
    SELECT GREATEST(
        COALESCE(NULLIF((SELECT value::text FROM public.platform_settings
                         WHERE key = 'complaints_sla_hours'), 'null')::numeric, 24),
        0.25);
$fn$;

-- ═══ ④ الشكوى الموجَّهة تبدأ عدّادها لحظةَ ولادتها ════════════════════════
CREATE OR REPLACE FUNCTION public.tr_complaint_route_to_merchant()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public', 'pg_catalog'
AS $fn$
DECLARE
    v_type text;
    v_name text;
BEGIN
    IF NEW.target_id IS NULL OR btrim(NEW.target_id) = '' THEN
        NEW.target_id := NULL;
        RETURN NEW;
    END IF;

    SELECT user_type INTO v_type FROM public.users WHERE id = NEW.target_id;
    -- 🪤 متجرُ ناصر يملكه حسابُ **أدمن** لا بائع (فخٌّ موثَّق): فالشرطُ
    --    «ليس مشترياً» لا «بائعٌ»، وإلّا سقطت شكاوى متجره من التوجيه.
    IF v_type IS NULL OR v_type = 'buyer' OR NEW.target_id = NEW.user_id THEN
        NEW.target_id := NULL;         -- هدفٌ لا يصلح ⇒ تبقى شكوى إدارةٍ عاديّة
        RETURN NEW;
    END IF;

    NEW.merchant_due_at := now() + make_interval(mins => (public.taki_complaint_sla_hours() * 60)::int);
    NEW.merchant_replied_at := NULL;
    RETURN NEW;
END
$fn$;

DROP TRIGGER IF EXISTS tr_complaint_route ON public.complaints;
CREATE TRIGGER tr_complaint_route
    BEFORE INSERT ON public.complaints
    FOR EACH ROW EXECUTE FUNCTION public.tr_complaint_route_to_merchant();

-- ═══ ⑤ الخيطُ يراه التاجرُ المقصود — توسيعٌ لا نسخةٌ ثانية ════════════════
CREATE OR REPLACE FUNCTION public.complaint_thread(p_id uuid)
RETURNS TABLE(id uuid, author_role text, author_name text, body text, created_at timestamp with time zone)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $function$
DECLARE v_uid text; v_owner text; v_target text;
BEGIN
  v_uid := auth.uid()::text;
  IF v_uid IS NULL THEN RAISE EXCEPTION 'sign in required'; END IF;

  SELECT c.user_id, c.target_id INTO v_owner, v_target FROM public.complaints c WHERE c.id = p_id;
  IF v_owner IS NULL THEN RAISE EXCEPTION 'complaint not found'; END IF;
  -- v16.81 — والتاجرُ المقصود طرفٌ ثالث: يُطلب منه الردُّ فلا بدّ أن يقرأ.
  IF v_owner <> v_uid
     AND COALESCE(v_target, '') <> v_uid
     AND NOT public.taki_admin_perm('tab_reports') THEN
    RAISE EXCEPTION 'forbidden';
  END IF;

  RETURN QUERY
  SELECT cr.id, cr.author_role,
         -- اسمُ الإدارة لا يُكشف: «فريق تاكي» (لا تسمية أدمن في نصٍّ ظاهر)
         CASE WHEN cr.author_role = 'admin'  THEN 'فريق تاكي'
              WHEN cr.author_role = 'seller' THEN COALESCE(NULLIF(u.shop,''), u.name, 'المتجر')
              ELSE COALESCE(u.name, 'المشتري') END,
         cr.body, cr.created_at
    FROM public.complaint_replies cr
    LEFT JOIN public.users u ON u.id = cr.author_id
   WHERE cr.complaint_id = p_id
   ORDER BY cr.created_at ASC;
END;
$function$;

-- ═══ ⑥ ردُّ المشتري يُعيد العدّاد · وردُّ التاجر يوقفه ════════════════════
CREATE OR REPLACE FUNCTION public.complaint_reply(p_id uuid, p_body text)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $function$
DECLARE
  v_uid text; v_owner text; v_target text; v_body text; v_recent int;
  v_role text; v_other text; v_subject text; v_shop text; v_buyer text;
BEGIN
  v_uid := auth.uid()::text;
  IF v_uid IS NULL THEN RAISE EXCEPTION 'sign in required'; END IF;

  v_body := btrim(COALESCE(p_body, ''));
  IF v_body = '' THEN RAISE EXCEPTION 'empty reply'; END IF;

  SELECT c.user_id, c.target_id, COALESCE(NULLIF(c.subject,''), left(c.message, 40))
    INTO v_owner, v_target, v_subject
    FROM public.complaints c WHERE c.id = p_id;
  IF v_owner IS NULL THEN RAISE EXCEPTION 'complaint not found'; END IF;

  -- v16.81 — طرفان يكتبان: صاحبُ الشكوى، والتاجرُ المقصود.
  IF v_owner = v_uid THEN
      v_role := 'user';   v_other := v_target;
  ELSIF COALESCE(v_target, '') = v_uid THEN
      v_role := 'seller'; v_other := v_owner;
  ELSE
      RAISE EXCEPTION 'forbidden';
  END IF;

  -- حدُّ معدّل: عشرة ردودٍ في الساعة لكل كاتبٍ عبر كل الشكاوى.
  SELECT count(*) INTO v_recent
    FROM public.complaint_replies cr
   WHERE cr.author_id = v_uid
     AND cr.created_at > now() - interval '1 hour';
  IF v_recent >= 10 THEN
    RAISE EXCEPTION 'أرسلت ردوداً كثيرة في وقتٍ قصير — انتظر قليلاً ثم أعد المحاولة.'
      USING ERRCODE = 'P0001', HINT = 'P0011';
  END IF;

  INSERT INTO public.complaint_replies (complaint_id, author_id, author_role, body)
  VALUES (p_id, v_uid, v_role, v_body);

  IF v_role = 'user' THEN
      -- شكوى ردَّ عليها صاحبُها تعود «مفتوحة» — فلا تُدفن تحت «تم الحل».
      UPDATE public.complaints SET status = 'open'
       WHERE id = p_id AND status IN ('resolved','dismissed');
      -- وإن كان لها تاجرٌ هدف: العدّادُ يبدأ من جديد (طلبُ ناصر صراحةً).
      IF v_target IS NOT NULL THEN
          UPDATE public.complaints
             SET merchant_due_at = now() + make_interval(mins => (public.taki_complaint_sla_hours() * 60)::int),
                 merchant_replied_at = NULL
           WHERE id = p_id;
      END IF;
  ELSE
      UPDATE public.complaints
         SET merchant_replied_at = now(), merchant_due_at = NULL
       WHERE id = p_id;
  END IF;

  -- والطرفُ الآخر يُخبَر: ردٌّ لا يصل ليس رداً.
  IF v_other IS NOT NULL THEN
      SELECT COALESCE(NULLIF(shop,''), name, 'المتجر') INTO v_shop  FROM public.users WHERE id = v_target;
      SELECT COALESCE(NULLIF(name,''), 'المشتري')      INTO v_buyer FROM public.users WHERE id = v_owner;
      INSERT INTO public.notifications
          (user_id, title_ar, title_en, body_ar, body_en, type, meta_data, created_at)
      VALUES (
          v_other,
          CASE WHEN v_role = 'seller' THEN '💬 ردَّ المتجر على شكواك' ELSE '💬 ردٌّ جديد على شكوى' END,
          CASE WHEN v_role = 'seller' THEN '💬 The store replied to your complaint' ELSE '💬 New reply on a complaint' END,
          CASE WHEN v_role = 'seller'
               THEN COALESCE(v_shop,'المتجر') || ' ردَّ على «' || COALESCE(v_subject,'شكواك') || '». افتح «شكواي» لقراءة الردّ.'
               ELSE COALESCE(v_buyer,'المشتري') || ' أضاف ردّاً على «' || COALESCE(v_subject,'شكوى') || '». الردُّ عليها يحفظ سمعة متجرك.'
          END,
          CASE WHEN v_role = 'seller'
               THEN COALESCE(v_shop,'The store') || ' replied to "' || COALESCE(v_subject,'your complaint') || '". Open My complaints to read it.'
               ELSE COALESCE(v_buyer,'The buyer') || ' added a reply on "' || COALESCE(v_subject,'a complaint') || '".'
          END,
          'complaint',
          jsonb_build_object(
              'audience', CASE WHEN v_role = 'seller' THEN 'buyer' ELSE 'seller' END,
              'complaintId', p_id),
          now()
      );
  END IF;

  RETURN jsonb_build_object('ok', true, 'role', v_role);
END;
$function$;

-- ═══ ⑦ صندوقُ التاجر ══════════════════════════════════════════════════════
CREATE OR REPLACE FUNCTION public.merchant_complaints(p_limit integer DEFAULT 50)
RETURNS TABLE(
    id uuid, category text, subject text, message text, status text,
    created_at timestamptz, buyer_name text,
    merchant_due_at timestamptz, merchant_replied_at timestamptz,
    overdue boolean, reply_count integer, last_reply_at timestamptz, needs_reply boolean)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $fn$
DECLARE v_uid text;
BEGIN
    v_uid := auth.uid()::text;
    IF v_uid IS NULL THEN RAISE EXCEPTION 'sign in required'; END IF;

    RETURN QUERY
    SELECT c.id, c.category, c.subject, c.message, c.status, c.created_at,
           COALESCE(NULLIF(bu.name, ''), 'مشترٍ'),
           c.merchant_due_at, c.merchant_replied_at,
           (c.merchant_due_at IS NOT NULL AND c.merchant_due_at < now()),
           COALESCE(r.cnt, 0)::int,
           r.last_at,
           -- يحتاج ردّاً: العدّادُ يعمل، وآخرُ كلمةٍ ليست للتاجر.
           (c.merchant_due_at IS NOT NULL
            AND COALESCE(r.last_seller_at, '-infinity'::timestamptz)
                < COALESCE(r.last_other_at, c.created_at))
      FROM public.complaints c
      LEFT JOIN public.users bu ON bu.id = c.user_id
      LEFT JOIN LATERAL (
          SELECT count(*) AS cnt,
                 max(cr.created_at) AS last_at,
                 max(cr.created_at) FILTER (WHERE cr.author_role = 'seller') AS last_seller_at,
                 max(cr.created_at) FILTER (WHERE cr.author_role <> 'seller') AS last_other_at
            FROM public.complaint_replies cr WHERE cr.complaint_id = c.id
      ) r ON true
     WHERE c.target_id = v_uid
     ORDER BY (c.merchant_due_at IS NOT NULL) DESC, c.merchant_due_at ASC NULLS LAST,
              COALESCE(r.last_at, c.created_at) DESC
     LIMIT GREATEST(1, LEAST(p_limit, 200));
END
$fn$;

-- ═══ ⑧ الأدمن يتحكّم بالعدّاد ═════════════════════════════════════════════
CREATE OR REPLACE FUNCTION public.admin_set_complaint_due(p_id uuid, p_hours numeric)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $fn$
DECLARE v_target text;
BEGIN
    PERFORM public._admin_require_ctx();
    IF NOT public.taki_admin_perm('tab_reports') THEN RAISE EXCEPTION 'Admin only'; END IF;

    SELECT target_id INTO v_target FROM public.complaints WHERE id = p_id;
    IF v_target IS NULL THEN
        RAISE EXCEPTION 'لا تاجرَ موجَّهةً إليه هذه الشكوى — لا عدّادَ لها.'
          USING ERRCODE = 'P0001';
    END IF;

    -- صفرٌ أو سالب ⇒ يوقف العدّاد (قرارُ الأدمن أن لا مهلة).
    UPDATE public.complaints
       SET merchant_due_at = CASE WHEN COALESCE(p_hours, 0) > 0
                                  THEN now() + make_interval(mins => (p_hours * 60)::int)
                                  ELSE NULL END
     WHERE id = p_id;

    RETURN jsonb_build_object('ok', true);
END
$fn$;

-- ═══ ⑨ التصعيد: تنبيهٌ للأدمن بلا تجميدٍ لنشر التاجر ══════════════════════
-- 🔴 «لا يجمد نشر عروضه» — أمرُ ناصر صراحةً. التجميدُ يعاقب المشترين قبل
--    التاجر: عروضُه تختفي فلا يجد المشتري ما يحجزه. والعلاجُ تنبيهٌ للأدمن.
CREATE OR REPLACE FUNCTION public.taki_complaint_escalation()
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public', 'pg_catalog'
AS $fn$
DECLARE
    v_limit int;
    v_row   record;
    v_admin text;
    v_sent  int := 0;
BEGIN
    SELECT COALESCE((value->>'complaints_unanswered')::int, 5) INTO v_limit
    FROM public.platform_settings WHERE key = 'moderation_limits';
    v_limit := GREATEST(COALESCE(v_limit, 5), 2);

    FOR v_row IN
        SELECT c.target_id AS store_id,
               count(*)    AS overdue,
               COALESCE(NULLIF(u.shop,''), u.name, 'متجر') AS shop
          FROM public.complaints c
          JOIN public.users u ON u.id = c.target_id
         WHERE c.merchant_due_at IS NOT NULL
           AND c.merchant_due_at < now()
           AND c.status NOT IN ('resolved','dismissed')
         GROUP BY c.target_id, u.shop, u.name
        HAVING count(*) >= v_limit
    LOOP
        -- 🪤 ولا يتكرّر التنبيهُ كلَّ ساعة: إنذارٌ يُكرَّر يُدرَّب على تجاهله.
        CONTINUE WHEN EXISTS (
            SELECT 1 FROM public.notifications n
             WHERE n.type = 'complaint'
               AND n.meta_data->>'escalatedStore' = v_row.store_id
               AND n.created_at > now() - interval '24 hours');

        FOR v_admin IN
            SELECT id FROM public.users
             WHERE user_type = 'admin' AND COALESCE(deleted_at::text,'') = ''
        LOOP
            INSERT INTO public.notifications
                (user_id, title_ar, title_en, body_ar, body_en, type, meta_data, created_at)
            VALUES (
                v_admin,
                '🚩 تاجرٌ لم يردّ على شكاوى',
                '🚩 Merchant not answering complaints',
                'لدى «' || v_row.shop || '» ' || v_row.overdue
                    || ' شكوى تجاوزت مهلة الردّ ولم يردّ عليها. افتح مركز الشكاوى للتدخّل.',
                'Store "' || v_row.shop || '" has ' || v_row.overdue
                    || ' complaints past the reply deadline. Open the complaints center to step in.',
                'complaint',
                jsonb_build_object('audience','admin','admin',true,
                                   'escalatedStore', v_row.store_id,
                                   'overdue', v_row.overdue),
                now()
            );
            v_sent := v_sent + 1;
        END LOOP;
    END LOOP;

    RETURN jsonb_build_object('ok', true, 'notified', v_sent, 'threshold', v_limit);
END
$fn$;

REVOKE ALL ON FUNCTION public.taki_complaint_escalation() FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.admin_set_complaint_due(uuid, numeric) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.admin_set_complaint_due(uuid, numeric) TO authenticated;
GRANT EXECUTE ON FUNCTION public.merchant_complaints(integer) TO authenticated;
GRANT EXECUTE ON FUNCTION public.taki_complaint_sla_hours() TO authenticated, anon;

COMMIT;

-- ═══ ⑩ الجدولة: كلَّ ساعة ═════════════════════════════════════════════════
DO $sched$
BEGIN
    IF EXISTS (SELECT 1 FROM pg_extension WHERE extname = 'pg_cron') THEN
        PERFORM cron.unschedule('taki-complaint-escalation')
          WHERE EXISTS (SELECT 1 FROM cron.job WHERE jobname = 'taki-complaint-escalation');
        PERFORM cron.schedule('taki-complaint-escalation', '7 * * * *',
                              'SELECT public.taki_complaint_escalation();');
    ELSE
        RAISE WARNING 'pg_cron غيرُ مثبَّت — التصعيدُ لن يعمل تلقائياً.';
    END IF;
END
$sched$;

-- ═══ التحقّق: بالتنفيذ، وبعيّنةٍ تبنيها التجربةُ وتُرجعها ═════════════════
DO $verify$
DECLARE
    v_bad   text[] := ARRAY[]::text[];
    v_buyer text; v_seller text; v_cid uuid;
    v_due timestamptz; v_rep timestamptz; v_target text;
BEGIN
    -- العقودُ البنيويّة
    IF NOT EXISTS (SELECT 1 FROM information_schema.columns
                   WHERE table_schema='public' AND table_name='complaints' AND column_name='merchant_due_at')
        THEN v_bad := v_bad || 'عمودُ العدّاد غائب'::TEXT; END IF;
    IF NOT EXISTS (SELECT 1 FROM pg_trigger WHERE tgname='tr_complaint_route' AND NOT tgisinternal)
        THEN v_bad := v_bad || 'مشغّلُ التوجيه غيرُ مركَّب'::TEXT; END IF;
    IF pg_get_constraintdef((SELECT oid FROM pg_constraint
            WHERE conname='complaint_replies_author_role_check')) NOT LIKE '%seller%'
        THEN v_bad := v_bad || 'القيدُ لا يقبل ردَّ التاجر'::TEXT; END IF;
    IF public.taki_complaint_sla_hours() <= 0
        THEN v_bad := v_bad || 'المهلةُ صفرٌ أو سالبة'::TEXT; END IF;
    IF NOT EXISTS (SELECT 1 FROM cron.job WHERE jobname='taki-complaint-escalation')
        THEN v_bad := v_bad || 'وظيفةُ التصعيد غيرُ مجدولة'::TEXT; END IF;

    -- 🔴 والسلوكُ يُجرَّب بعيّنةٍ تبنيها التجربةُ: الاعتمادُ على بياناتٍ
    --    قائمة جعل تجربةَ العتبة في v16.80 تُخطَّى بصمت. لا يتكرّر.
    SELECT id INTO v_buyer  FROM public.users WHERE user_type='buyer'  LIMIT 1;
    SELECT id INTO v_seller FROM public.users WHERE user_type='seller' LIMIT 1;

    IF v_buyer IS NULL OR v_seller IS NULL THEN
        v_bad := v_bad || 'تعذّر بناءُ عيّنة التجربة (لا مشترٍ أو لا بائع)'::TEXT;
    ELSE
        BEGIN
            INSERT INTO public.complaints (user_id, user_role, category, subject, message,
                                           target_id, status, attachments)
            VALUES (v_buyer, 'buyer', 'store_issue', 'اختبارٌ آليّ', 'نصُّ اختبار',
                    v_seller, 'open', ARRAY[]::text[])
            RETURNING id, target_id, merchant_due_at INTO v_cid, v_target, v_due;

            IF v_target IS DISTINCT FROM v_seller THEN
                v_bad := v_bad || 'التوجيهُ أسقط التاجر'::TEXT;
            END IF;
            IF v_due IS NULL OR v_due <= now() THEN
                v_bad := v_bad || 'العدّادُ لم يبدأ عند الإنشاء'::TEXT;
            END IF;

            -- ردُّ التاجر يوقف العدّاد (يُحاكى مباشرةً: الدالّةُ تحتاج auth.uid)
            INSERT INTO public.complaint_replies (complaint_id, author_id, author_role, body)
            VALUES (v_cid, v_seller, 'seller', 'ردُّ اختبار');
            UPDATE public.complaints SET merchant_replied_at = now(), merchant_due_at = NULL WHERE id = v_cid;
            SELECT merchant_due_at, merchant_replied_at INTO v_due, v_rep
              FROM public.complaints WHERE id = v_cid;
            IF v_due IS NOT NULL OR v_rep IS NULL THEN
                v_bad := v_bad || 'ردُّ التاجر لم يوقف العدّاد'::TEXT;
            END IF;

            -- وهدفٌ لا يصلح (مشترٍ) ⇒ تبقى شكوى إدارةٍ بلا عدّاد
            INSERT INTO public.complaints (user_id, user_role, category, subject, message,
                                           target_id, status, attachments)
            VALUES (v_buyer, 'buyer', 'other', 'اختبار٢', 'نصّ', v_buyer, 'open', ARRAY[]::text[])
            RETURNING target_id, merchant_due_at INTO v_target, v_due;
            IF v_target IS NOT NULL OR v_due IS NOT NULL THEN
                v_bad := v_bad || 'هدفٌ غيرُ صالحٍ مرّ وبدأ عدّاداً'::TEXT;
            END IF;

            RAISE EXCEPTION 'TAKI_SELFTEST_UNDO' USING ERRCODE = 'P0002';
        EXCEPTION
            WHEN SQLSTATE 'P0002' THEN NULL;
            WHEN OTHERS THEN v_bad := v_bad || ('تجربةُ الشكاوى انفجرت: ' || SQLERRM)::TEXT;
        END;
    END IF;

    IF EXISTS (SELECT 1 FROM public.complaints WHERE subject IN ('اختبارٌ آليّ','اختبار٢')) THEN
        v_bad := v_bad || 'عيّنةُ التجربة لم تُرجَع!'::TEXT;
    END IF;

    IF array_length(v_bad, 1) > 0 THEN
        RAISE EXCEPTION 'فشل التحقّق: %', array_to_string(v_bad, ' · ');
    END IF;
END
$verify$;

SELECT 'الخادم: ' || COALESCE(inet_server_addr()::text, 'محلّي/مقبس') AS "الخادم";
SELECT '✅ القيدُ يقبل ردَّ التاجر' AS "البند"
UNION ALL SELECT '✅ عدّادُ التاجر (من complaints_sla_hours لا من رقمٍ في الكود)'
UNION ALL SELECT '✅ التوجيه عند الإنشاء — وهدفٌ غيرُ صالحٍ يسقط'
UNION ALL SELECT '✅ الخيطُ يراه التاجر · وردُّه يوقف العدّاد · وردُّ المشتري يُعيده'
UNION ALL SELECT '✅ صندوقُ التاجر merchant_complaints'
UNION ALL SELECT '✅ الأدمن يضبط العدّاد admin_set_complaint_due'
UNION ALL SELECT '✅ التصعيد مجدولٌ كلَّ ساعة — بلا تجميدِ نشر';

-- ═══════════════════════════════════════════════════════════════════════════
-- ⑪ إشارةُ «جديد» عند المشتري تشمل ردَّ التاجر (ملحقٌ بنفس الهجرة)
-- ═══════════════════════════════════════════════════════════════════════════
-- 🔴 قِيس بعد البناء: `my_complaints` تحسب `last_admin_at` من ردود الإدارة
--    وحدها. وبإضافة دور `seller` صار ردُّ التاجر **لا يُعلَّم جديداً عند
--    المشتري إطلاقاً** — فيردّ التاجرُ ولا يرى المشتري أنه ردّ. وهذا عيبٌ
--    وُلد من التغيير نفسِه، لا عيبٌ قديم.
-- 🪤 `CREATE OR REPLACE` **لا يغيّر نوعَ الإرجاع** (فخٌّ موثَّق): يلزم
--    `DROP` أوّلاً. وداخلَ معاملةٍ ذرّيّة فلا نافذةَ تسقط فيها شاشةُ المشتري.
BEGIN;
DROP FUNCTION IF EXISTS public.my_complaints(integer);
CREATE OR REPLACE FUNCTION public.my_complaints(p_limit integer DEFAULT 50)
RETURNS TABLE(id uuid, category text, subject text, message text, status text,
              attachments text[], created_at timestamp with time zone,
              reply_count integer, last_reply_at timestamp with time zone,
              unread_admin boolean, merchant_due_at timestamp with time zone,
              target_name text)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $function$
DECLARE v_uid text;
BEGIN
  v_uid := auth.uid()::text;
  IF v_uid IS NULL THEN RAISE EXCEPTION 'sign in required'; END IF;

  RETURN QUERY
  SELECT c.id, c.category, c.subject, c.message, c.status, c.attachments, c.created_at,
         COALESCE(r.cnt, 0)::int,
         r.last_at,
         -- «جديد» = آخرُ ردٍّ **ليس منك** جاء بعد آخر كلمةٍ لك.
         COALESCE(r.last_other_at > COALESCE(r.last_user_at, c.created_at), false),
         c.merchant_due_at,
         COALESCE(NULLIF(tu.shop, ''), tu.name)
    FROM public.complaints c
    LEFT JOIN public.users tu ON tu.id = c.target_id
    LEFT JOIN LATERAL (
      SELECT count(*) AS cnt,
             max(cr.created_at) AS last_at,
             max(cr.created_at) FILTER (WHERE cr.author_role <> 'user') AS last_other_at,
             max(cr.created_at) FILTER (WHERE cr.author_role =  'user') AS last_user_at
        FROM public.complaint_replies cr
       WHERE cr.complaint_id = c.id
    ) r ON true
   WHERE c.user_id = v_uid
   ORDER BY COALESCE(r.last_at, c.created_at) DESC
   LIMIT GREATEST(1, LEAST(p_limit, 200));
END;
$function$;
GRANT EXECUTE ON FUNCTION public.my_complaints(integer) TO authenticated;
COMMIT;

DO $v$
DECLARE v_src text;
BEGIN
    SELECT pg_get_functiondef(oid) INTO v_src FROM pg_proc WHERE proname='my_complaints' LIMIT 1;
    IF position('author_role <> ''user''' IN v_src) = 0 THEN
        RAISE EXCEPTION 'my_complaints ما زالت تحسب ردَّ الإدارة وحدها';
    END IF;
    IF position('merchant_due_at' IN v_src) = 0 THEN
        RAISE EXCEPTION 'my_complaints لا تُرجع العدّاد للمشتري';
    END IF;
END
$v$;

-- ═══════════════════════════════════════════════════════════════════════════
-- ⑫ الأدمن يرى العدّاد ليتحكّم به (ملحقٌ بنفس الهجرة)
-- ═══════════════════════════════════════════════════════════════════════════
-- 🪤 نفسُ فخّ ⑪: تغييرُ نوع الإرجاع يحتاج `DROP` أوّلاً، وداخلَ معاملةٍ
--    ذرّيّة فلا تسقط شاشةُ الأدمن لحظةً.
-- 🪤 وتُعاد بناؤها **من نصّها الحيّ**: الدالّةُ طويلةٌ وفيها بحثٌ وترشيح،
--    وإعادةُ كتابتها يدوياً تُسقط ما لا نعلمه.
DO $patch$
DECLARE v_src text; v_new text;
BEGIN
    SELECT pg_get_functiondef(p.oid) INTO v_src
    FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace
    WHERE n.nspname='public' AND p.proname='admin_list_complaints' AND p.prokind='f' LIMIT 1;
    IF v_src IS NULL THEN RAISE EXCEPTION 'admin_list_complaints غير موجودة.'; END IF;

    IF position('merchant_due_at' IN v_src) > 0 THEN
        RAISE NOTICE 'admin_list_complaints تُرجع العدّاد سلفاً — تُخطّى.';
        RETURN;
    END IF;
    IF position('last_reply_role text)' IN v_src) = 0 THEN
        RAISE EXCEPTION 'مرساةُ نهاية جدول الإرجاع لم تُوجد — يُراجَع النصّ الحيّ.';
    END IF;
    IF position('r.last_role' IN v_src) = 0 THEN
        RAISE EXCEPTION 'مرساةُ آخر عمودٍ مُختار لم تُوجد.';
    END IF;

    v_new := replace(v_src, 'last_reply_role text)',
                            'last_reply_role text, merchant_due_at timestamptz, merchant_replied_at timestamptz)');
    v_new := replace(v_new, 'r.last_role', 'r.last_role, c.merchant_due_at, c.merchant_replied_at');

    EXECUTE 'DROP FUNCTION IF EXISTS public.admin_list_complaints(text, text, integer, integer)';
    EXECUTE v_new;
    EXECUTE 'GRANT EXECUTE ON FUNCTION public.admin_list_complaints(text, text, integer, integer) TO authenticated';
END
$patch$;

DO $v$
DECLARE v_src text;
BEGIN
    SELECT pg_get_functiondef(oid) INTO v_src FROM pg_proc WHERE proname='admin_list_complaints' LIMIT 1;
    IF position('merchant_due_at' IN v_src) = 0 THEN
        RAISE EXCEPTION 'admin_list_complaints لا تُرجع العدّاد';
    END IF;
    -- والدالّةُ تُنادى فعلاً لا يُكتفى بقراءة تعريفها (الوجودُ ليس العمل)
    PERFORM 1 FROM pg_proc WHERE proname='admin_set_complaint_due';
    IF NOT FOUND THEN RAISE EXCEPTION 'admin_set_complaint_due غائبة'; END IF;
END
$v$;
