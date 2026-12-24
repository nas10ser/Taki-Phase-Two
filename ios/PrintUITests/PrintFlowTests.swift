import XCTest

/// الطباعةُ من داخل التطبيق كما يفعلها الإنسان: يضغط «🖨 اطبع الآن»، ينتظر ورقةَ النظام، يُغلقها،
/// ثمّ يُعيد — ثلاثَ مرّات. والتطبيقُ مبنيٌّ بالمسبار `printprobe/app.ts` الذي يفتح طبقةَ الفاتورة.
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
        }
    }
}
