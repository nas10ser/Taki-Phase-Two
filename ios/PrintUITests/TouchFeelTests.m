#import <XCTest/XCTest.h>

/// لمسُ الصفحة الرئيسية بإصبعٍ كإصبع الإنسان في سفاري المحاكي (v17.57): الشريطُ يتحرّك بحركةٍ مائلة، ولمسةٌ إلى أسفل
/// لا تُحدّث الصفحة، وسحبةٌ طويلةٌ مقصودةٌ تُحدّثها. الصفحةُ يخدمها `touchprobe/serve.js` ومعها مسبارٌ يكتب ما جرى.
///
/// لماذا بهذه الواجهة؟ سحبةُ XCUITest المعلنة خطٌّ مستقيم، والإصبعُ ينزل قليلاً ثمّ يميل — وهناك كان العيب.
/// هي ما يستعمله WebDriverAgent لإرسال اللمس، وفي أداة الاختبار وحدها لا في التطبيق.
@interface XCPointerEventPath : NSObject
- (instancetype)initForTouchAtPoint:(CGPoint)point offset:(double)offset;
- (void)moveToPoint:(CGPoint)point atOffset:(double)offset;
- (void)liftUpAtOffset:(double)offset;
@end
@interface XCSynthesizedEventRecord : NSObject
- (instancetype)initWithName:(NSString *)name interfaceOrientation:(UIInterfaceOrientation)orientation;
- (void)addPointerEventPath:(XCPointerEventPath *)path;
@end
@protocol TakiSynthesizer <NSObject>
- (void)synthesizeEvent:(XCSynthesizedEventRecord *)event completion:(void (^)(BOOL ok, NSError *error))done;
@end

/// ساقٌ من حركة الإصبع: إزاحةٌ أفقيّةٌ ورأسيّةٌ في مدّةٍ بالمللي ثانية.
typedef struct { double dx, dy, ms; } Leg;
typedef struct { NSInteger n, ended, moved, circle, refresh, y; BOOL ok; } Seen;

@interface TouchFeelTests : XCTestCase
@property (nonatomic) XCUIApplication *safari;
@end

@implementation TouchFeelTests

static void note(NSString *s) { printf("TAKI_UI %s\n", s.UTF8String); fflush(stdout); }

- (void)keep:(NSString *)name {
    XCTAttachment *shot = [XCTAttachment attachmentWithScreenshot:XCUIScreen.mainScreen.screenshot];
    shot.name = name; shot.lifetime = XCTAttachmentLifetimeKeepAlways; [self addAttachment:shot];
}

- (XCUIElement *)labelled:(NSString *)text {
    return [[self.safari.webViews.firstMatch descendantsMatchingType:XCUIElementTypeAny] matchingPredicate:[NSPredicate predicateWithFormat:@"label CONTAINS %@", text]].firstMatch;
}

/// سفاري في محاكٍ جديد يفتح شاشاتِ ترحيبٍ فوق الصفحة: تُتجاوز بأزرارها هي.
- (void)passFirstScreens {
    for (NSString *t in @[@"Continue", @"Get Started", @"Not Now", @"Skip", @"Done", @"dismiss popup"]) {
        XCUIElement *b = [self.safari descendantsMatchingType:XCUIElementTypeAny][t].firstMatch;
        if (b.exists && b.hittable) { note([NSString stringWithFormat:@"شاشةُ ترحيب: «%@»", t]); [b tap]; [NSThread sleepForTimeInterval:1]; }
    }
}

static void gather(id<XCUIElementSnapshot> node, NSMutableArray<NSString *> *seen) {
    if (seen.count >= 40) return;
    NSString *t = node.label.length ? node.label : ([node.value isKindOfClass:NSString.class] ? node.value : @"");
    if (t.length > 60) t = [t substringToIndex:60];
    if (t.length && ![seen containsObject:t]) [seen addObject:t];
    for (id<XCUIElementSnapshot> child in node.children) gather(child, seen);
}

/// ما على الشاشة حين لا يظهر الشريط: الصورةُ في الحزمة، وهذا في السجلّ.
/// لقطةٌ واحدةٌ ثابتة: السؤالُ عن كلّ عنصرٍ برقمه يُسقط الاختبارَ إن تغيّرت الشاشةُ بين سؤالين.
- (void)tellScreen {
    NSError *e = nil; id<XCUIElementSnapshot> root = [self.safari snapshotWithError:&e];
    NSMutableArray<NSString *> *seen = [NSMutableArray array];
    if (root) gather(root, seen);
    note([NSString stringWithFormat:@"على الشاشة: %@", root ? [seen componentsJoinedByString:@" | "] : e.localizedDescription]);
}

/// الاختبارُ يفتح الصفحةَ بنفسه، ويعيد إن لم تظهر: `simctl openurl` انتهت مهلتُه على جهازٍ مشغولٍ فلم تُفتح أصلاً.
/// والمهلةُ طويلة: إعادةُ الفتح تبدأ التحميلَ من أوّله، فمهلةٌ أقصرُ من إقلاع الصفحة على محاكٍ بطيءٍ لا تراها أبداً.
- (BOOL)open:(NSString *)address until:(XCUIElement *)strip {
    for (NSInteger k = 1; k <= 3; k++) {
        if (@available(iOS 16.4, *)) [self.safari openURL:[NSURL URLWithString:address]]; else [self.safari activate];
        if ([strip waitForExistenceWithTimeout:45]) return YES;
        [self passFirstScreens];
        if ([strip waitForExistenceWithTimeout:90]) return YES;
        note([NSString stringWithFormat:@"المحاولة %ld: لم يظهر الشريطُ بعد", (long)k]);
        [self tellScreen];
    }
    return NO;
}

- (Seen)read {
    Seen s = { 0 };
    XCUIElement *e = [self labelled:@"TAKI_TOUCH"];
    if (!e.exists) return s;
    NSRegularExpression *re = [NSRegularExpression regularExpressionWithPattern:@"n=(\\d+) e=(\\d+) moved=(\\d+) circle=(\\d+) refresh=(\\d+) y=(-?\\d+)" options:0 error:nil];
    NSString *t = e.label; NSTextCheckingResult *m = [re firstMatchInString:t options:0 range:NSMakeRange(0, t.length)];
    if (!m) return s;
    NSInteger v[6]; for (NSUInteger i = 0; i < 6; i++) v[i] = [t substringWithRange:[m rangeAtIndex:i + 1]].integerValue;
    return (Seen){ v[0], v[1], v[2], v[3], v[4], v[5], YES };
}

- (void)finger:(CGPoint)p legs:(const Leg *)legs count:(NSInteger)count {
    XCPointerEventPath *path = [[NSClassFromString(@"XCPointerEventPath") alloc] initForTouchAtPoint:p offset:0];
    XCTAssertNotNil(path, @"تغيّرت أداةُ اللمس في هذا الإصدار من Xcode");
    double at = 0, x = p.x, y = p.y;
    for (NSInteger k = 0; k < count; k++) {
        double fx = x, fy = y; NSInteger n = MAX(1, (NSInteger)round(legs[k].ms / 8.0));
        for (NSInteger i = 1; i <= n; i++) {
            at += legs[k].ms / n / 1000.0; x = fx + legs[k].dx * i / n; y = fy + legs[k].dy * i / n;
            [path moveToPoint:CGPointMake(x, y) atOffset:at];
        }
    }
    [path liftUpAtOffset:at + 0.008];
    XCSynthesizedEventRecord *event = [[NSClassFromString(@"XCSynthesizedEventRecord") alloc] initWithName:@"finger" interfaceOrientation:UIInterfaceOrientationPortrait];
    [event addPointerEventPath:path];
    id<TakiSynthesizer> tool = [XCUIDevice.sharedDevice valueForKey:@"eventSynthesizer"];
    XCTestExpectation *done = [self expectationWithDescription:@"finger"];
    [tool synthesizeEvent:event completion:^(BOOL ok, NSError *error) {
        if (!ok) note([NSString stringWithFormat:@"✗ لم تُرسل اللمسة: %@", error.localizedDescription]);
        [done fulfill];
    }];
    [self waitForExpectations:@[done] timeout:20];
}

- (void)testStripAndPull {
    self.continueAfterFailure = YES;
    BOOL old = [NSProcessInfo.processInfo.environment[@"TAKI_OLD"] isEqualToString:@"1"];
    self.safari = [[XCUIApplication alloc] initWithBundleIdentifier:@"com.apple.mobilesafari"];
    XCUIElement *strip = [self labelled:@"TAKI_STRIP"];
    BOOL there = [self open:NSProcessInfo.processInfo.environment[@"TAKI_URL"] ?: @"http://127.0.0.1:8080/" until:strip];
    [NSThread sleepForTimeInterval:4];
    [self keep:old ? @"old-0-open" : @"new-0-open"];
    XCTAssertTrue(there, @"لم يظهر شريطُ التصنيفات");
    if (!there) return;
    CGRect f = strip.frame; double x = CGRectGetMidX(f), y = CGRectGetMidY(f), w = CGRectGetWidth(f);
    note([NSString stringWithFormat:@"%@ · الشريط في %.0f,%.0f بعرض %.0f", old ? @"القديمة" : @"الجديدة", x, y, w]);

    // الصفحةُ من اليمين إلى اليسار: إصبعٌ إلى اليمين يكشف ما على يسار الشريط، ثمّ يعود به
    struct { NSString *name; double x, y; Leg legs[3]; NSInteger count; NSInteger strip, refresh; } all[] = {
        // الضبط: مستقيمتان لا عيبَ فيهما في أيّ نسخة. سقوطُهما يقول إن أداةَ القياس لا تحرّك الشريط، لا الصفحة
        { @"ضبطٌ: مستقيمةٌ سريعة", x - 90, y, { { 200, 0, 260 } }, 1, 80, 0 },
        { @"ضبطٌ: مستقيمةٌ بطيئة", x + 90, y, { { -200, 0, 900 } }, 1, 80, 0 },
        { @"ينزل ١٢ ثمّ يميل", x - 90, y, { { 1, 12, 50 }, { 200, 20, 260 } }, 2, 80, 0 },
        { @"يعود ونزولُه أربعون", x + 90, y, { { -200, 40, 260 } }, 1, 80, 0 },
        { @"بطيئةٌ مائلة", x - 80, y, { { 160, 26, 720 } }, 1, 80, 0 },
        { @"قوسٌ إلى أسفل", x + 90, y, { { -30, 14, 60 }, { -160, 34, 240 } }, 2, 80, 0 },
        { @"لمسةٌ قصيرةٌ إلى أسفل على الشريط", x, y, { { 2, 34, 130 } }, 1, -1, 0 },
        { @"لمسةٌ قصيرةٌ إلى أسفل فوق الصفحة", x, y + 190, { { 2, 34, 130 } }, 1, -1, 0 },
        { @"نقرةٌ سريعةٌ إلى أسفل", x, y + 120, { { 4, 180, 110 } }, 1, -1, 0 },
        { @"سحبةٌ طويلةٌ مقصودة", x, y + 90, { { 4, 260, 900 }, { 0, 2, 300 } }, 2, -1, 1 },
    };
    NSInteger bad = 0, tool = 0;
    for (NSUInteger k = 0; k < sizeof(all) / sizeof(all[0]); k++) {
        Seen a = [self read];
        [self finger:CGPointMake(all[k].x, all[k].y) legs:all[k].legs count:all[k].count];
        // محاكٍ بطيءٌ يوصل اللمسةَ إلى الصفحة متأخّرة: يُنتظر رفعُ الإصبع فيها، ثمّ ما يليه
        Seen b = { 0 }; for (NSInteger t = 0; t < 24; t++) { [NSThread sleepForTimeInterval:0.5]; b = [self read]; if (b.ok && b.ended > a.ended) break; }
        [NSThread sleepForTimeInterval:2]; b = [self read]; NSInteger again = b.refresh - a.refresh;
        BOOL ok = a.ok && b.ok && b.n > a.n && (all[k].strip < 0 || b.moved >= all[k].strip) && again == all[k].refresh;
        note([NSString stringWithFormat:@"%@ %@ %@: الشريط=%ld · الدائرة=%ld · تحديث=%ld · الصفحة=%ld%@", ok ? @"✓" : @"✗", old ? @"القديمة" : @"الجديدة", all[k].name,
              (long)b.moved, (long)b.circle, (long)again, (long)b.y, b.n > a.n ? @"" : @" · اللمسةُ لم تصل"]);
        [self keep:[NSString stringWithFormat:@"%@-%lu", old ? @"old" : @"new", (unsigned long)k + 1]];
        if (!ok) { bad++; if (k < 2) tool++; }
        if (all[k].refresh) [NSThread sleepForTimeInterval:4];
    }
    // القديمةُ يجب أن تسقط: قياسٌ لا يكشف العيبَ المعروف لا يشهد للجديدة
    XCTAssertEqual(tool, 0, @"أداةُ القياس نفسُها لم تحرّك الشريط بحركةٍ مستقيمة");
    if (old) XCTAssertGreaterThan(bad, 0, @"القياسُ لا يكشف عيبَ النسخة القديمة");
    else XCTAssertEqual(bad, 0, @"لمساتٌ سقطت: %ld", (long)bad);
}

@end
