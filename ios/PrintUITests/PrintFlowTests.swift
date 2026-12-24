import XCTest

/// الطباعةُ من داخل التطبيق كما يفعلها الإنسان: يضغط «🖨 اطبع الآن»، ينتظر ورقةَ النظام، يُغلقها،
/// ثمّ يُعيد — ثلاثَ مرّات. والتطبيقُ مبنيٌّ بالمسبار `printprobe/app.ts` الذي يفتح طبقةَ الفاتورة، ثمّ فاتورةَ
/// الاشتراك (ورقةٌ كاملة) حين تُغلق الأولى.
@MainActor
final class PrintFlowTests: XCTestCase {

    private let rounds = 3

    private func note(_ s: String) { print("TAKI_UI \(s)") }

    private func keep(_ app: XCUIApplication, _ name: String) {
        let shot = XCTAttachment(screenshot: XCUIScreen.main.screenshot())
        shot.name = name
        shot.lifetime = .keepAlways
        add(shot)
        let tree = XCTAttachment(string: app.debugDescription)
        tree.name = name + "-tree"
        tree.lifetime = .keepAlways
        add(tree)
    }

    private func pageLog(_ app: XCUIApplication) -> String {
        let el = app.webViews.staticTexts.containing(NSPredicate(format: "label CONTAINS 'TAKI_PRINT'")).firstMatch
        return el.exists ? el.label : "(لا سجلَّ في الصفحة)"
    }

    /// رقمُ آخر نداءِ طباعةٍ خرج من الصفحة (`#3 Printer.printWebView`) — فلا تُحسب ورقةٌ بقيت مفتوحةً من ضغطةٍ سابقة.
    private func lastCall(_ log: String) -> Int {
        log.split(separator: "#").dropFirst().compactMap { Int($0.prefix(while: { $0.isNumber })) }.max() ?? 0
    }

    /// التطبيقُ صفحةٌ واحدةٌ بلا شريط تنقّلٍ أصليّ — فأيُّ شريطِ تنقّلٍ هو ورقةُ الطباعة.
    private func sheetIsUp(_ app: XCUIApplication, within seconds: TimeInterval) -> Bool {
        app.navigationBars.firstMatch.waitForExistence(timeout: seconds)
    }

    private func sheetIsGone(_ app: XCUIApplication, within seconds: TimeInterval) -> Bool {
        let end = Date().addingTimeInterval(seconds)
        while Date() < end {
            if !app.navigationBars.firstMatch.exists { return true }
            usleep(300_000)
        }
        return false
    }

    private func closeSheet(_ app: XCUIApplication) -> String {
        for label in ["Cancel", "إلغاء", "Close", "إغلاق", "Done", "تم", "Dismiss"] {
            let b = app.navigationBars.buttons[label].firstMatch
            if b.exists && b.isHittable { b.tap(); return label }
        }
        let first = app.navigationBars.buttons.firstMatch
        if first.exists && first.isHittable { let l = first.label; first.tap(); return "الأوّل: \(l)" }
        app.coordinate(withNormalizedOffset: CGVector(dx: 0.5, dy: 0.02)).tap()
        return "نقرةٌ خارج الورقة"
    }

    /// ورقةٌ حقيقيّةٌ إلى الطابعة الوهميّة على المضيف (`ippeveprinter`). تُكتب نتيجتُها ولا تُسقط الاختبار: السؤالُ
    /// «أتفتح الورقةُ كلَّ مرّة؟» حُسم قبلها، ورؤيةُ المحاكي لطابعة المضيف ليست من كودنا.
    private func printToLabPrinter(_ app: XCUIApplication) {
        let any = app.descendants(matching: .any)
        let row = any.matching(NSPredicate(format: "(label CONTAINS[c] 'printer' OR label CONTAINS 'طابعة') AND NOT (label CONTAINS 'TAKI_PRINT')")).firstMatch
        guard row.waitForExistence(timeout: 5) else { note("job: لا سطرَ طابعةٍ في الورقة"); return }
        row.tap()
        let lab = any.matching(NSPredicate(format: "label CONTAINS 'TAKI Lab Printer'")).firstMatch
        let seen = lab.waitForExistence(timeout: 25)
        keep(app, "4-printers")
        note("job: ظهرت الطابعةُ الوهميّة=\(seen)")
        guard seen else { return }
        lab.tap()
        sleep(5)
        keep(app, "4-ready")
        for label in ["Print", "طباعة"] {
            let b = app.navigationBars.buttons[label].firstMatch
            if b.exists && b.isEnabled && b.isHittable { b.tap(); note("job: ضُغط «\(label)»"); break }
        }
        sleep(20)
        keep(app, "4-after")
        note("job: \(pageLog(app))")
    }

    func testPrintSheetOpensEveryTime() throws {
        continueAfterFailure = true
        let app = XCUIApplication(bundleIdentifier: "net.takisa.app")
        app.launch()

        let printNow = app.webViews.buttons.containing(NSPredicate(format: "label CONTAINS 'اطبع الآن'")).firstMatch
        guard printNow.waitForExistence(timeout: 120) else {
            keep(app, "0-no-button")
            XCTFail("زرُّ الطباعة لم يظهر")
            return
        }
        sleep(2)
        keep(app, "0-layer")

        var calls = lastCall(pageLog(app))
        for n in 1...rounds {
            printNow.tap()
            let up = sheetIsUp(app, within: 20)
            sleep(3)
            keep(app, "\(n)-open")
            note("round \(n) sheet=\(up) log=\(pageLog(app))")
            XCTAssertTrue(up, "الضغطةُ \(n): لم تظهر ورقةُ الطباعة")
            if up {
                let how = closeSheet(app)
                let gone = sheetIsGone(app, within: 10)
                sleep(2)
                note("round \(n) closed=\(gone) by=\(how) log=\(pageLog(app))")
                keep(app, "\(n)-closed")
                XCTAssertTrue(gone, "الضغطةُ \(n): لم تُغلق الورقة")
            }
            let now = lastCall(pageLog(app))
            XCTAssertGreaterThan(now, calls, "الضغطةُ \(n): لم يخرج نداءُ طباعةٍ جديد")
            calls = now
        }

        printNow.tap()
        if sheetIsUp(app, within: 20) { printToLabPrinter(app) }
        if app.navigationBars.firstMatch.exists { note("job: بقيت الورقةُ مفتوحةً، أُغلقت بـ\(closeSheet(app))"); _ = sheetIsGone(app, within: 10) }

        // المستندُ الثاني: «عودة للتطبيق» تُغلق طبقةَ الإيصال فيفتح المسبارُ فاتورةَ الاشتراك مكانها.
        let back = app.webViews.buttons.containing(NSPredicate(format: "label CONTAINS 'عودة للتطبيق'")).firstMatch
        XCTAssertTrue(back.waitForExistence(timeout: 10), "زرُّ «عودة للتطبيق» غيرُ ظاهر")
        back.tap()
        let second = app.webViews.staticTexts.containing(NSPredicate(format: "label CONTAINS 'المستندُ الثاني'")).firstMatch
        XCTAssertTrue(second.waitForExistence(timeout: 20), "المستندُ الثاني لم يُفتح")
        sleep(1)
        keep(app, "5-page-layer")
        let before = lastCall(pageLog(app))
        printNow.tap()
        let up = sheetIsUp(app, within: 20)
        sleep(3)
        keep(app, "5-page-open")
        note("page sheet=\(up) log=\(pageLog(app))")
        XCTAssertTrue(up, "فاتورةُ الاشتراك: لم تظهر ورقةُ الطباعة")
        XCTAssertGreaterThan(lastCall(pageLog(app)), before, "فاتورةُ الاشتراك: لم يخرج نداءُ طباعة")
        if up { _ = closeSheet(app) }
    }
}
