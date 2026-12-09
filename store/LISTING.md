# نصوصُ المتجرين — جاهزةٌ للنسخ واللصق

> **كُتبت ١٣ نوفمبر ٢٠٢٦.** كلُّ نصٍّ هنا **مقيسُ الطول** بـ
> `node scripts/check-store-listing.js` — وهو يُفشل البناءَ إن تجاوز حقلٌ حدَّه.
>
> 🔴 **ولا وعدَ في هذه النصوص لا ينفّذه الكود**: لا مُدَدَ بالأرقام (المهلةُ
> إعدادٌ حيّ) · لا ادّعاءَ «مرحلةٍ ثانية» ضريبيّاً · لا ذكرَ لحسابات الإدارة.

---

## 🍎 أبل · App Store Connect

### العربية (اللغةُ الأساسيّة)

**الاسم** — `App Name` · حدُّه ٣٠ حرفاً
```
تاكي — عروض اليوم
```

**العنوانُ الفرعيّ** — `Subtitle` · حدُّه ٣٠ حرفاً
```
احجز خصومات المحلات القريبة
```

**الكلماتُ المفتاحيّة** — `Keywords` · حدُّه **١٠٠ محرفاً** لا بايتاً
🔴 **تصحيحٌ مقيس (٨ ديسمبر ٢٠٢٦)**: كان مكتوباً هنا «١٠٠ بايت، والحرفُ العربيُّ
بايتان، فالمتاح نحو ٥٠ حرفاً» — **وهذا خطأٌ أهدر نصفَ الحقل**. قِيس على الواجهة
البرمجيّة: قيمةٌ بـ**١٨٤ بايتاً** (١٠٠ محرف) قُبلت بـ200، و١٢٢ محرفاً رُدّت بـ409
بنصّ أبل حرفياً: «Keywords for Arabic cannot be longer than **100 characters**».
ولا تُكرَّر كلماتُ الاسم والعنوان الفرعيّ (مفهرسةٌ أصلاً)، ولا مسافاتٌ بعد الفواصل
(تُحسب محارف). والمنشورُ الآن ١٠٠/١٠٠ محرفاً · ١٧ كلمة:
```
تخفيضات,تخفيض,خصم,خصومات,كوبون,اوفر,تنزيلات,مطاعم,مقاهي,قهوة,حلويات,تسوق,عطور,ملابس,مولات,توصيل,قهوه
```
🪤 و«تخفيضات/تخفيض» تبقى هنا **عمداً** (أمرُ ناصر ٨ ديسمبر): مُسحت من كلّ نصٍّ
ظاهرٍ في التطبيق والمتجر، وبقيت في الكلمات المفتاحيّة وحدها ليظهر التطبيقُ لمن
يبحث بها.

🔴 **للإصدار القادم — لا يُطبَّق الآن** (v16.73، أمرُ ناصر «زد الكلمات»):
```
خصم,اوفر,قهوة,عطور,تسوق,حلويات,كوبون,مطاعم,ملابس,مولات
```
**عشرةُ مصطلحاتٍ في ٩٩ بايتاً** بدل تسعةٍ في ٩٨ — وكلُّها خارج الاسم والعنوان
الفرعيّ (المفهرسَين أصلاً): أُسقطت `توصيل` و`صفقات` و`كافيهات` و`توفير`
لصالح `خصم` و`اوفر` و`قهوة` و`حلويات` و`مولات` (أعلى بحثاً في السوق السعوديّ).

⛔ **ولماذا لم تُطبَّق فوراً:** الإصدارُ ١٫٠ في `WAITING_FOR_REVIEW` منذ
٢ ديسمبر، و**أبل تُقفل الاسمَ والعنوانَ الفرعيَّ والكلماتِ في هذه الحالة**.
وتغييرُها يستلزم «Remove from Review» ⇒ `Developer Rejected` ⇒ إعادةُ إرسالٍ
من آخر الطابور — أي **خسارةُ خمسة أيّام انتظارٍ مقابل تحسينٍ تدريجيّ**.
تُطبَّق مع أوّل تحديثٍ بعد القبول.

**الإنجليزية — للإصدار القادم أيضاً** (٩٦ بايتاً · ١٤ مصطلحاً):
```
coupon,deal,sale,promo,discount,restaurant,cafe,coffee,perfume,mall,shopping,saudi,riyadh,jeddah
```
🪤 ولا لغةَ إنجليزيّةً على المتجر اليوم: قِيس أن الإصدار يحمل `ar-SA` **وحدها**.
فهذه تُستعمل يومَ تُضاف اللغة، لا قبله.

**النصُّ الترويجيّ** — `Promotional Text` · حدُّه ١٧٠ حرفاً (يُعدَّل بلا مراجعة)
```
عروضُ اليوم تتجدّد كلَّ يوم من محلاتٍ حولك: مطاعم ومقاهي وملابس وعطور وإلكترونيات. احجز بضغطة، ثمّ استلم وادفع في المحل — بلا أيّ سحبٍ من بطاقتك وبلا عمولة.
```

**الوصف** — `Description` · حدُّه ٤٠٠٠ حرف
```
تاكي منصّةٌ سعوديّة لحجز عروض اليوم من المحلات القريبة منك.
تتصفّح الخصومات، تحجز ما يعجبك بضغطةٍ واحدة، ثمّ تستلم من المحل وتدفع هناك.
بلا حجزٍ لمبلغٍ على بطاقتك، وبلا رسومٍ عليك — التصفّح والحجز مجّانيّان.

• كيف يعمل تاكي
١) تصفّح العروض حسب القسم والمدينة، أو على خريطة «حولي».
٢) اختر العرض — والمقاس أو الإضافات إن وُجدت — واحجز.
٣) يصلك رمزُ طلبٍ، ويصل المحل إشعارٌ به. أرِه عند الاستلام وادفع.

• ادفع في المحل عند الاستلام
الأصل أن تستلم من المحل وتدفع هناك بعد أن ترى البضاعة بنفسك. وبعض التجار يتيح الدفع الإلكتروني أو التوصيل — وتظهر لك رسومه قبل أن تؤكّد. ولا تأخذ تاكي عمولةً من قيمة طلبك.

• عروضٌ حولك
شاهد المحلات القريبة على الخريطة، أو تصفّح حسب المدينة والحيّ والقسم. ويظهر لك إن كان المحل مفتوحاً الآن، وفروعُه وأرقامُها، وساعاتُ عمله.

• «عرضٌ حقيقي» أم «عرضٌ شكلي»؟
بعد استلام طلبك تصوّت على مصداقية الخصم، ويظهر مجموعُ الأصوات لبقيّة المشترين على صفحة العرض. والتصويت متاحٌ لمن أتمّ حجزاً فعلياً وحده — فلا يُتلاعب به.

• قيّم تجربتك
نجومٌ وتعليقٌ لكلّ محل، وللتاجر حقُّ الردّ. تقييمٌ واحدٌ لكلّ محل، ويمكنك تعديله أو حذفه. وتظهر خانةُ توثيقٍ على صفحة المتجر للتجّار الذين وثّقوا سجلّهم التجاري.

• احفظ ما يعجبك
زرُّ حفظٍ على كلّ عرض، وصفحةٌ تجمع مفضّلاتك. وما تحفظه قبل التسجيل ينتقل إلى حسابك عند الدخول.

• تنبيهاتٌ تهمّك
اختر كلماتٍ تهمّك أو محلاتٍ تتابعها، فيصلك إشعارٌ حين ينزل عرضٌ يطابقها.

• محادثةٌ لكلّ طلب
اسأل المحل عن مقاسٍ أو موعدٍ أو عنوان داخل الطلب نفسه، وأرسل صورةً إن لزم. وإن اخترت التوصيل تتابع موقع المندوب على الخريطة أثناء الطريق.

• فاتورةٌ وسجلٌّ واضح
لكلّ طلبٍ فاتورةٌ ضريبيّةٌ برقم التاجر الضريبي ورمزٍ مقروء، وسجلُّ طلباتك كلُّه في «حجوزاتي» — تبحث فيه برقم الطلب أو الفاتورة أو اسم المنتج. وإن اختلف شيءٌ عمّا وُعدت به، تفتح شكوى أو تطلب استرداداً من داخل الطلب.

• الكمّيةُ أمامك والحجزُ لحظيّ
كلُّ عرضٍ يُظهر نسبةَ خصمه، وسعرَه قبل الخصم وبعده، والكمّيةَ المتاحة — وهي تتناقص أمامك لحظةً بلحظة. فإن نفدت لم يُقبل حجزٌ بعدها، ولا تُحجَز القطعةُ مرّتين. وللعرض مهلةُ استلامٍ معروضةٌ أمامك قبل أن تؤكّد.

• رتّب وفلتر كما يناسبك
رتّب العروض بأعلى خصمٍ، أو بأقلّ سعر، أو بالأحدث، أو بالأكثر موثوقيّة. وفلتر بالقسم والمدينة والفئة، وابحث باسم المنتج أو المحل. وللعرض الواحد قد تكون مقاساتٌ وإضافاتٌ وفروعٌ مختلفة — تختار منها قبل الحجز.

• مسابقاتٌ وسحوبات
مشاركةٌ مجّانية، والنتائج تُعرض بهويّةٍ مموّهة حفاظاً على خصوصية الفائزين. وفي المواسم تُفتح صفحةٌ خاصّة بعروض الموسم.

• إشعاراتٌ على جوّالك
فعّل الإشعارات فيصلك تأكيدُ الحجز، وتغيُّرُ حالة طلبك، وردُّ المحل عليك، والعروضُ التي تطابق كلماتك. والإذنُ لا يُطلب منك عند الفتح — تفعّله بزرٍّ صريح حين تريد.

• الأقسام
مطاعم · مقاهي · سوبرماركت · ملحمة · فساتين ونساء · ملابس رجالية · ملابس أطفال · رضع وملابس حمل · عطور وتجميل · إلكترونيات · نظارات · صالون رجالي · صالون نسائي · خياطة رجالية · مشغل نسائي · رياضة · نادٍ رياضي · منزل وديكور · أدوات صحية · مغسلة ملابس · مغسلة سيارات · مستلزمات وورش السيارات · تأجير سيارات · فنادق · ملاهي ألعاب · مكتبة · مشاتل زراعية · صيدلية · عيادات · أونلاين

• للتجار
انشر عروضك بأقسامها ومقاساتها وإضافاتها، وأدِر فروعك ومخزونك وساعات عملك، وتابع حجوزاتك ومحادثات عملائك وتحليلات متجرك من لوحة التاجر. وتُصدَر فاتورةٌ ضريبيّة لكلّ طلبٍ برقمك الضريبي. والدفع الإلكتروني — إن فعّلته — ينتقل من عميلك إلى حساب بوابتك مباشرةً بلا عمولةٍ من تاكي.

• لماذا تاكي
لأنّ الخصمَ عندنا يُقاس لا يُقال: السعرُ قبله وبعده مكتوبان، والكمّيةُ ظاهرة، والمشترون الذين استلموا فعلاً هم مَن يشهد على مصداقيّته. ولأنّ مالك يبقى معك حتى تستلم.

• الخصوصية والأمان
تاكي وسيطٌ بين المشتري والتاجر ولا تبيع بنفسها. لا نحفظ بيانات بطاقتك إطلاقاً: الدفع الإلكتروني — إن اخترته — يتمّ على صفحة بوابة الدفع المرخّصة الخاصّة بالتاجر. وتتبُّعُ التوصيل يُحذف بعد إغلاق الطلب. ويمكنك حذف حسابك وبياناتك من داخل التطبيق في أي وقت.

التطبيق بالعربيّة والإنجليزيّة، وفيه وضعٌ ليليّ.
التصفّح والحجز مجّانيّان.
www.takisa.net
```

---

### English

**App Name** · 30 max
```
TAKI — Daily Deals & Offers
```

**Subtitle** · 30 max
```
Book discounts at nearby shops
```

**Keywords** · 100 chars (measured 8 Dec 2026 — characters, not bytes) · no spaces after commas
```
coupon,sale,promo,save,restaurant,cafe,food,delivery,pickup,shopping,store,saudi,riyadh,jeddah,mall
```

**Promotional Text** · 170 max
```
New deals and discounts every day from shops around you: restaurants, cafes, fashion, beauty, electronics. Book in a tap, collect and pay at the shop. No card charge.
```

**Description** · 4000 max
```
TAKI is a Saudi platform for booking deals and discounts at shops near you.
Browse the discounts, book what you like in one tap, then collect at the shop and pay there.
Nothing is held on your card and you pay no platform fee — browsing and booking are free.

• How TAKI works
1) Browse offers by category and city, or on the "Nearby" map.
2) Pick an offer — with a size or add-ons if any — and book it.
3) You get an order code and the shop is notified. Show it on pickup and pay.

• Pay at the shop on pickup
By default you collect at the shop and pay once you have seen the goods. Some merchants also offer online payment or delivery — any fee is shown before you confirm. TAKI takes no commission out of your order.

• Deals around you
See nearby shops on the map, or browse by city, district and category. You can tell whether a shop is open right now, and see its branches, their phone numbers and working hours.

• A real deal, or just for show?
After you collect your order you vote on whether the discount was genuine, and the tally is shown to other buyers on the offer page. Only buyers who completed a real booking can vote, so it cannot be gamed.

• Rate your experience
Stars and a comment per shop, with the merchant's right of reply. One rating per shop, editable or removable any time. A verification mark appears on the store page once a merchant verifies their commercial registration.

• Save what you like
A save button on every offer, and a page that gathers your favourites. Anything you save before signing up moves into your account when you sign in.

• Alerts that matter
Choose keywords you care about or shops you follow, and get notified when a matching offer appears.

• A chat for every order
Ask the shop about a size, a time or an address inside the order itself, and send a photo if needed. If you chose delivery, follow the courier on the map on the way.

• Clear invoices and history
Every order gets a tax invoice under the merchant's own VAT number with a scannable code, and your history lives in "My Bookings", searchable by order, invoice or product name. If something differs from what you were promised, open a complaint or request a refund inside the order.

• Live stock and an instant hold
Every offer shows its discount, the price before and after, and how many are left, counting down as you watch. Once they run out, no booking is taken. Sort by biggest discount, lowest price, newest or most reliable, and filter by category and city.

• Contests and draws
Free to enter, and results are shown with masked identities to protect the winners' privacy. During seasons, a dedicated page for that season's offers opens up.

• Categories
Restaurants · Cafes · Supermarket · Butcher · Women & Dresses · Men Fashion · Kids · Infants & Maternity · Beauty & Perfume · Electronics · Eyewear · Barbershop · Women's Salon · Men's Tailor · Women's Tailor · Sports · Gym · Home & Decor · Sanitary · Laundromats · Car Wash · Car Parts & Workshops · Car Rentals · Hotels · Amusements · Library · Nurseries · Pharmacy · Clinics · Online

• For merchants
Publish offers with categories, sizes and add-ons; manage branches, stock and working hours; follow your bookings, customer chats and store analytics from the merchant dashboard. A tax invoice is issued for every order under your own VAT number. Online payment — if you enable it — moves from your customer straight into your own gateway account, with no TAKI commission.

• Privacy and security
TAKI is an intermediary between buyer and merchant and sells nothing itself. We never store your card details: online payment — if you choose it — happens on the merchant's own licensed payment gateway page. Delivery tracking is erased once the order is closed. You can delete your account and your data from inside the app at any time.

The app is in Arabic and English, with a dark mode.
Browsing and booking are free.
www.takisa.net
```

---

## 🤖 قوقل · Play Console

🪤 **ولا حقلَ كلماتٍ مفتاحيّة عند قوقل إطلاقاً** — الفهرسةُ من **الوصف**
نفسِه. ولذلك الكلماتُ مبثوثةٌ في النصّ أدناه طبيعيّاً، لا مرصوفةً.

### العربية

**العنوان** — `App name` · حدُّه ٣٠ حرفاً
```
تاكي — عروض اليوم
```

**الوصفُ المختصر** — `Short description` · حدُّه ٨٠ حرفاً (يظهر تحت الاسم)
```
عروض اليوم وخصومات محلات حيّك — احجز، واستلم وادفع في المحل بلا رسوم.
```

**الوصفُ الكامل** — `Full description` · حدُّه ٤٠٠٠ حرف
```
تاكي منصّةٌ سعوديّة لحجز عروض اليوم وخصومات المحلات القريبة منك.
تتصفّح عروض اليوم، تحجز ما يعجبك بضغطةٍ واحدة، ثمّ تستلم من المحل وتدفع هناك.
بلا حجزٍ لمبلغٍ على بطاقتك، وبلا رسومٍ عليك — التصفّح والحجز مجّانيّان. عروضُ مطاعم ومقاهي وملابس وعطور وإلكترونيات وخدمات، في مدينتك وحيّك.

★ كيف يعمل تاكي
١) تصفّح العروض حسب القسم والمدينة، أو على خريطة «حولي».
٢) اختر العرض — والمقاس أو الإضافات إن وُجدت — واحجز.
٣) يصلك رمزُ طلبٍ، ويصل المحل إشعارٌ به. أرِه عند الاستلام وادفع.

★ ادفع في المحل عند الاستلام
الأصل أن تستلم من المحل وتدفع هناك بعد أن ترى البضاعة بنفسك. وبعض التجار يتيح الدفع الإلكتروني أو التوصيل — وتظهر لك رسومه قبل أن تؤكّد. ولا تأخذ تاكي عمولةً من قيمة طلبك.

★ عروضُ اليوم حولك
شاهد المحلات القريبة على الخريطة، أو تصفّح حسب المدينة والحيّ والقسم. ويظهر لك إن كان المحل مفتوحاً الآن، وفروعُه وأرقامُها، وساعاتُ عمله.

★ «عرضٌ حقيقي» أم «عرضٌ شكلي»؟
بعد استلام طلبك تصوّت على مصداقية الخصم، ويظهر مجموعُ الأصوات لبقيّة المشترين على صفحة العرض. والتصويت متاحٌ لمن أتمّ حجزاً فعلياً وحده — فلا يُتلاعب به.

★ قيّم تجربتك
نجومٌ وتعليقٌ لكلّ محل، وللتاجر حقُّ الردّ. تقييمٌ واحدٌ لكلّ محل، ويمكنك تعديله أو حذفه. وتظهر خانةُ توثيقٍ على صفحة المتجر للتجّار الذين وثّقوا سجلّهم التجاري.

★ احفظ ما يعجبك
زرُّ حفظٍ على كلّ عرض، وصفحةٌ تجمع مفضّلاتك. وما تحفظه قبل التسجيل ينتقل إلى حسابك عند الدخول.

★ تنبيهاتٌ تهمّك
اختر كلماتٍ تهمّك أو محلاتٍ تتابعها، فيصلك إشعارٌ حين ينزل عرضٌ يطابقها.

★ محادثةٌ لكلّ طلب
اسأل المحل عن مقاسٍ أو موعدٍ أو عنوان داخل الطلب نفسه، وأرسل صورةً إن لزم. وإن اخترت التوصيل تتابع موقع المندوب على الخريطة أثناء الطريق.

★ فاتورةٌ وسجلٌّ واضح
لكلّ طلبٍ فاتورةٌ ضريبيّةٌ برقم التاجر الضريبي ورمزٍ مقروء، وسجلُّ طلباتك كلُّه في «حجوزاتي» — تبحث فيه برقم الطلب أو الفاتورة أو اسم المنتج. وإن اختلف شيءٌ عمّا وُعدت به، تفتح شكوى أو تطلب استرداداً من داخل الطلب.

★ الكمّيةُ أمامك والحجزُ لحظيّ
كلُّ عرضٍ يُظهر نسبةَ خصمه، وسعرَه قبل الخصم وبعده، والكمّيةَ المتاحة — وهي تتناقص أمامك لحظةً بلحظة. فإن نفدت لم يُقبل حجزٌ بعدها، ولا تُحجَز القطعةُ مرّتين. وللعرض مهلةُ استلامٍ معروضةٌ أمامك قبل أن تؤكّد.

★ رتّب وفلتر كما يناسبك
رتّب العروض بأعلى خصمٍ، أو بأقلّ سعر، أو بالأحدث، أو بالأكثر موثوقيّة. وفلتر بالقسم والمدينة والفئة، وابحث باسم المنتج أو المحل. وللعرض الواحد قد تكون مقاساتٌ وإضافاتٌ وفروعٌ مختلفة — تختار منها قبل الحجز.

★ مسابقاتٌ وسحوبات
مشاركةٌ مجّانية، والنتائج تُعرض بهويّةٍ مموّهة حفاظاً على خصوصية الفائزين. وفي المواسم تُفتح صفحةٌ خاصّة بعروض الموسم.

★ إشعاراتٌ على جوّالك
فعّل الإشعارات فيصلك تأكيدُ الحجز، وتغيُّرُ حالة طلبك، وردُّ المحل عليك، والعروضُ التي تطابق كلماتك. والإذنُ لا يُطلب منك عند الفتح — تفعّله بزرٍّ صريح حين تريد.

★ الأقسام
مطاعم · مقاهي · سوبرماركت · ملحمة · فساتين ونساء · ملابس رجالية · ملابس أطفال · رضع وملابس حمل · عطور وتجميل · إلكترونيات · نظارات · صالون رجالي · صالون نسائي · خياطة رجالية · مشغل نسائي · رياضة · نادٍ رياضي · منزل وديكور · أدوات صحية · مغسلة ملابس · مغسلة سيارات · مستلزمات وورش السيارات · تأجير سيارات · فنادق · ملاهي ألعاب · مكتبة · مشاتل زراعية · صيدلية · عيادات · أونلاين

★ للتجار
انشر عروضك بأقسامها ومقاساتها وإضافاتها، وأدِر فروعك ومخزونك وساعات عملك، وتابع حجوزاتك ومحادثات عملائك وتحليلات متجرك من لوحة التاجر. وتُصدَر فاتورةٌ ضريبيّة لكلّ طلبٍ برقمك الضريبي. والدفع الإلكتروني — إن فعّلته — ينتقل من عميلك إلى حساب بوابتك مباشرةً بلا عمولةٍ من تاكي.

★ لماذا تاكي لتوفير مصاريفك
لأنّ الخصمَ عندنا يُقاس لا يُقال: السعرُ قبله وبعده مكتوبان، والكمّيةُ ظاهرة، والمشترون الذين استلموا فعلاً هم مَن يشهد على مصداقيّته. ولأنّ مالك يبقى معك حتى تستلم.

★ الخصوصية والأمان
تاكي وسيطٌ بين المشتري والتاجر ولا تبيع بنفسها. لا نحفظ بيانات بطاقتك إطلاقاً: الدفع الإلكتروني — إن اخترته — يتمّ على صفحة بوابة الدفع المرخّصة الخاصّة بالتاجر. وتتبُّعُ التوصيل يُحذف بعد إغلاق الطلب. ويمكنك حذف حسابك وبياناتك من داخل التطبيق في أي وقت.

التطبيق بالعربيّة والإنجليزيّة، وفيه وضعٌ ليليّ.
التصفّح والحجز مجّانيّان.
www.takisa.net
```

### English

**App name** · 30 max
```
TAKI — Daily Deals & Offers
```

**Short description** · 80 max
```
Book deals and discounts at nearby shops — collect and pay in store, no fees.
```

**Full description** · 4000 max
```
TAKI is a Saudi platform for booking deals, discounts and sales at shops near you.
Browse today's offers, book what you like in one tap, then collect at the shop and pay there.
Nothing is held on your card and you pay no platform fee — browsing and booking are free. Discounts on restaurants, cafes, fashion, beauty and electronics in your city.

★ How TAKI works
1) Browse offers by category and city, or on the "Nearby" map.
2) Pick an offer — with a size or add-ons if any — and book it.
3) You get an order code and the shop is notified. Show it on pickup and pay.

★ Pay at the shop on pickup
By default you collect at the shop and pay once you have seen the goods. Some merchants also offer online payment or delivery — any fee is shown before you confirm. TAKI takes no commission out of your order.

★ Deals and discounts around you
See nearby shops on the map, or browse by city, district and category. You can tell whether a shop is open right now, and see its branches, phone numbers and working hours.

★ A real deal, or just for show?
After you collect your order you vote on whether the discount was genuine, and the tally is shown to other buyers on the offer page. Only buyers who completed a real booking can vote, so it cannot be gamed.

★ Rate your experience
Stars and a comment per shop, with the merchant's right of reply. One rating per shop, editable or removable any time. A verification mark appears on the store page once a merchant verifies their commercial registration.

★ Save what you like
A save button on every offer, and a page that gathers your favourites. Whatever you save before signing up moves into your account when you sign in.

★ Alerts that matter
Choose keywords you care about or shops you follow, and get notified when a matching offer appears.

★ A chat for every order
Ask the shop about a size, a time or an address inside the order itself, and send a photo if needed. If you chose delivery, follow the courier on the map on the way.

★ Clear invoices and history
Every order gets a tax invoice under the merchant's own VAT number with a scannable code, and your history lives in "My Bookings", searchable by order, invoice or product name. If something differs from what you were promised, open a complaint or request a refund inside the order.

★ Live stock and an instant hold
Every offer shows its discount, the price before and after, and how many are left, counting down as you watch. Once they run out, no booking is taken. Sort by biggest discount, lowest price, newest or most reliable, and filter by category and city.

★ Contests and draws
Free to enter, with results shown under masked identities to protect winners' privacy. In seasons, a page dedicated to that season's offers opens.

★ Categories
Restaurants · Cafes · Supermarket · Butcher · Women & Dresses · Men Fashion · Kids · Infants & Maternity · Beauty & Perfume · Electronics · Eyewear · Barbershop · Women's Salon · Men's Tailor · Women's Tailor · Sports · Gym · Home & Decor · Sanitary · Laundromats · Car Wash · Car Parts & Workshops · Car Rentals · Hotels · Amusements · Library · Nurseries · Pharmacy · Clinics · Online

★ For merchants
Publish offers with categories, sizes and add-ons; manage branches, stock and working hours; follow bookings, customer chats and store analytics from the merchant dashboard. A tax invoice is issued for every order under your own VAT number. Online payment — if you enable it — moves from your customer straight into your own gateway account, with no TAKI commission.

★ Privacy and security
TAKI is an intermediary between buyer and merchant and sells nothing. We never store your card details: online payment — if you choose it — happens on the merchant's own licensed payment gateway page. Delivery tracking is erased once the order is closed. You can delete your account and your data from inside the app at any time.

In Arabic and English, with a dark mode.
Browsing and booking are free.
www.takisa.net
```

---

## روابطُ تُلصق في الحقول الأخرى

| الحقل | القيمة |
|---|---|
| Privacy Policy URL | `https://www.takisa.net/privacy` |
| Support URL (أبل) | `https://www.takisa.net/contact` |
| Marketing URL (اختياريّ) | `https://www.takisa.net` |
| **Account deletion URL** (قوقل · إلزاميّ) | `https://www.takisa.net/delete-account` |
| Terms of Use | `https://www.takisa.net/terms` |
| **بريدُ التواصل الظاهر** | `info@takisa.net` |

---

## 🪤 فخاخٌ تُرفض بسببها النشرة

- **الكلماتُ المفتاحيّة عند أبل بالمحارف لا بالبايتات** (قِيس ٨ ديسمبر ٢٠٢٦
  بالقبول والرفض): ١٠٠ محرفٍ هو السقف، و١٨٤ بايتاً تمرّ. وكان مكتوباً هنا عكسُه.
- **لا تكرّر اسمَ التطبيق في الكلمات المفتاحية** — مفهرسٌ أصلاً، وتكرارُه
  يُهدر البايتات.
- **لا أسماءَ منافسين ولا علاماتٍ تجاريّةٍ لغيرك** في الكلمات — سببُ رفضٍ معلن.
- **لا «الأفضل» ولا «الأول في السعودية»** — ادّعاءاتٌ لا يمكن إثباتُها.
- **لا ذكرَ لأسعارٍ أو عروضٍ محدّدة** في الوصف — تتغيّر فيصير النصُّ كذباً.
- **لا تذكر منصّةً أخرى** («متوفّر أيضاً على…») — سببُ رفضٍ عند أبل.

---

## 🚀 أُرسل للمراجعة — ٢ ديسمبر ٢٠٢٦

| البند | القيمة |
|---|---|
| الإصدار | `1.0` · الحالة **WAITING_FOR_REVIEW** |
| النسخة | `16.70.0 (167000)` |
| أُرسل | 2026-12-02 18:55 UTC |
| اللقطات | ٧ (آيفون ٦٫٩″) · ٧ (٦٫٥″) · ٣ (آيباد ١٣″) — كلُّها `COMPLETE` |

🔴 **ثلاثةُ موانعَ ردَّتها أبل قبل القبول، وكلُّها مقيسةٌ من ردِّها هي:**
① `BINARY_INDICATES_APP_TRACKS_USERS` — وجودُ
   `NSUserTrackingUsageDescription` وحدَه إعلانُ نيّةِ تتبّع، ولو كان نصُّه
   ينفيه. أُزيل (وصفرُ موضعٍ ينادي `ATTrackingManager`).
② `ITMS-90683` — نقصُ `NSLocationAlwaysAndWhenInUseUsageDescription`:
   مكتبةُ الموقع في Capacitor **تشير** إلى الواجهة وإن لم تُدعَ.
   🪤 وهذا لم يظهر في ردّ الواجهة البرمجيّة إطلاقاً — **وجده ناصر في بريد
      أبل**. فبريدُ «Delivery» ليس إشعارَ نجاحٍ يُهمَل: فيه ما لا تقوله الـAPI.
③ لقطاتٌ ناقصة — ومكتبةُ الأصول (Asset Library) **لا تُغني** عن تثبيتها
   على `appStoreVersionLocalization`؛ رُفعت بالواجهة البرمجيّة مباشرةً.

🪤 **ورقمُ البناء لا يُعاد عند أبل**: ١٦٦٥٠٠ استُهلك في أوّل رفعة، فكلُّ
   إصلاحٍ بعده يحتاج رقماً جديداً — وهو مشتقٌّ من `package.json`.

## 🍎 مُعرِّفاتُ أبل — أُنشئت ٢ ديسمبر ٢٠٢٦

| البند | القيمة |
|---|---|
| Team ID | `5Y9ZHFL2D3` |
| Bundle ID | `net.takisa.app` (Explicit · صلاحيّاتُه: Push Notifications + Associated Domains) |
| **App Store ID** | `6842038424` |
| SKU | `TAKI-IOS-001` |
| اللغةُ الأساسيّة | العربية (`ar-SA`) |

🪤 **ولا سرَّ في هذا الجدول**: هذه مُعرِّفاتٌ عامّةٌ تظهر في روابط المتجر
   وفي ملفّ `apple-app-site-association` المنشور. والمفاتيحُ الخاصّة
   (`APPLE_*`) تبقى في أسرار GitHub وحدها.

## 🖼 اللقطاتُ المرفوعةُ فعلاً — ٢ ديسمبر ٢٠٢٦

🔴 **المرفوعُ لأبل هو طقمُ ناصر** (`store/submitted/apple/`)، لا مُخرَجُ
   `build-store-screenshots.js`. قِيس أنه أفضل: سبعُ شاشاتٍ بدل ثلاث، وعنوانٌ
   تسويقيٌّ على كلٍّ منها، وإطارُ جهاز، ووضعٌ فاتحٌ أوضحُ في المتجر.

| المقاس | العدد | حالةُ أبل |
|---|---|---|
| iPhone 6.9″ · 1320×2868 | ٧ | Ready for Review |
| iPhone 6.5″ · 1284×2778 | ٧ | Ready for Review |
| iPad 13″ · 2064×2752 | ٣ (من مولّدنا) | Ready for Review |

🪤 **وفُحص المحتوى قبل الرفع، لا المقاسُ وحده** — لأن أبل ترفض لقطةً تُظهر
   ما لا يفعله التطبيق. وكلُّ ما تَعِد به الشاشاتُ موجودٌ في الكود: إحصاءُ
   «توفيرك» و«حجز مكتمل» (`Profile.tsx` · `buyerStats`) · التنبيهاتُ الذكيّة
   (`SmartAlertsCard`) · البحثُ في الطلبات برقم الطلب والفاتورة · «عرضٌ
   حقيقيّ» وأصواتُه · خريطةُ «حولي».

🪤 **وثلاثُ لقطاتٍ قديمةٍ من مولّدنا ما زالت مرفقةً بمقاس ٦٫٩** (`ios-6.9-*`)
   — زائدةٌ لا ضارّة (أبل تقبل حتى عشر). تُحذف من Asset Library عند الحاجة.

🪤 **والأيقونةُ لم تُبدَّل عمداً.** أيقونةُ `App_icon/` نفسُ الرسمة لكن أصغرَ
   داخل المربّع وبإطارٍ مرسوم؛ وiOS يقصّ المربّعَ بقناعه هو، فيظهر الإطارُ
   المرسومُ مقصوصاً وهالةً مزدوجة. والمشحونةُ في `Assets.xcassets` تملأ
   ٠٫٩٢ من الضلع بلا إطار — وهي الأصحُّ تقنياً. (ولا ألفا في أيٍّ منهما،
   وهو شرطُ أبل الصارم — قِيس: نوعُ PNG ٢ = RGB.)

### حسابُ مراجعةِ أبل (Sign-In Information)

| الحقل | القيمة |
|---|---|
| User name | `appreview@takisa.net` |
| Password | في `محلّي/مفاتيح/TAKI-مفاتيح-الخدمات.txt` تحت `APPLE_REVIEW_PASSWORD` |

🔴 **ولا تُكتب الكلمةُ هنا ولا في أيّ ملفٍّ داخل المستودع** — المستودعُ عام.
🪤 والحسابُ **مشترٍ عاديٌّ تماماً** بلا أيّ امتياز (قِيس: `user_type=buyer`).
🪤 وقِيس أن تجزئتَه `$2a$` تطابق الكلمة، وأن البريدَ مؤكَّدٌ والحسابَ غيرُ
   محظور — أي أن ما يفحصه GoTrue يمرّ. **ولا يصحّ اختبارُه بـ`curl`**:
   كابتشا GoTrue تحرس `/token` فيردّ `captcha protection: request disallowed`
   لأيّ طلبٍ بلا رمزِ Turnstile — والتطبيقُ يُرسله، فالدخولُ منه يعمل.

🔴 **وملفّا الروابط العميقة ما زالا غائبين عمداً**: `apple-app-site-association`
   يحتاج Team ID (صار معنا) و`assetlinks.json` يحتاج بصمةَ توقيع قوقل (لا
   تُولَد قبل حساب Play). و`scripts/check-applinks.js` يرفض **نصفَ ربط**،
   وهو محقّ — فيُكتبان معاً حين يُفتح حسابُ قوقل. وغيابُهما **ليس مانعَ رفع**:
   الروابطُ تفتح المتصفّحَ بدل التطبيق، لا أكثر.
