import XCTest

@MainActor
final class PrintFlowTests: XCTestCase {
    private let app = XCUIApplication(bundleIdentifier: "net.takisa.app")

    private func note(_ s: String) { print("TAKI_UI \(s)") }
    private func any(_ p: String) -> XCUIElement {
        app.webViews.descendants(matching: .any).matching(NSPredicate(format: p)).firstMatch
    }
    private func f(_ e: XCUIElement) -> String {
        e.exists ? String(format: "%.1f..%.1f", e.frame.minY, e.frame.maxY) : "-"
    }
    private func state(_ name: String, wait: UInt32 = 2) {
        sleep(wait)
        let p = any("label BEGINSWITH 'NAVPROBE'")
        note("\(name) | screen \(app.frame.height) | web \(f(app.webViews.firstMatch)) | home \(f(any("label == 'الرئيسية'"))) | \(p.exists ? p.label : "(none)")")
        let shot = XCTAttachment(screenshot: XCUIScreen.main.screenshot())
        shot.name = name; shot.lifetime = .keepAlways; add(shot)
    }
    private func allow() {
        let sb = XCUIApplication(bundleIdentifier: "com.apple.springboard")
        for l in ["Allow", "Don’t Allow", "OK"] { let b = sb.buttons[l].firstMatch; if b.exists { b.tap(); note("نافذةُ نظام: \(l)") } }
    }
    private func field() -> XCUIElement {
        for q in [app.webViews.searchFields, app.webViews.textFields] { let e = q.firstMatch; if e.exists && e.isHittable { return e } }
        return app.webViews.textFields.firstMatch
    }
    private func openKeyboard() -> Bool {
        let e = field()
        guard e.waitForExistence(timeout: 10) else { note("لا حقل"); return false }
        e.tap()
        let up = app.keyboards.firstMatch.waitForExistence(timeout: 6)
        note("لوحة المفاتيح ظهرت=\(up)")
        return up
    }
    /// كما يفعل الإنسان: ينقر مكاناً فارغاً من الرأس.
    private func closeKeyboard() {
        for l in ["Done", "تم"] { let b = app.toolbars.buttons[l].firstMatch; if b.exists && b.isHittable { b.tap(); note("أُغلقت بـ\(l)"); return } }
        app.coordinate(withNormalizedOffset: CGVector(dx: 0.36, dy: 0.082)).tap()
        sleep(1)
        note("أُغلقت بنقرةٍ على الرأس · ما زالت=\(app.keyboards.firstMatch.exists)")
    }
    private func leaveAndReturn(_ s: UInt32) {
        XCUIDevice.shared.press(.home); sleep(s); app.activate(); _ = app.wait(for: .runningForeground, timeout: 10)
    }
    private func hold(_ name: String, from: CGVector, to: CGVector) {
        let a = app.coordinate(withNormalizedOffset: from), b = app.coordinate(withNormalizedOffset: to)
        note("HOLD \(name) \(Int(Date().timeIntervalSince1970 * 1000))")
        a.press(forDuration: 0.05, thenDragTo: b, withVelocity: .fast, thenHoldForDuration: 3)
        note("HELD \(name) \(Int(Date().timeIntervalSince1970 * 1000))")
    }

    func testNavStaysPut() throws {
        continueAfterFailure = true
        app.launch()
        guard any("label == 'الرئيسية'").waitForExistence(timeout: 150) else { state("0-none"); XCTFail("لا لوحةَ سفليّة"); return }
        sleep(6); allow()
        state("01-open")
        let later = any("label == 'لاحقاً'"); if later.exists && later.isHittable { later.tap(); sleep(2); note("أُغلقت نافذة المدينة") }
        if openKeyboard() { state("02-kbd"); app.typeText("a"); state("03-typed"); closeKeyboard() }
        state("04-kbd-closed")
        leaveAndReturn(3); state("05-back")
        if openKeyboard() { leaveAndReturn(4); state("06-back-with-kbd"); closeKeyboard() }
        state("07-back-kbd-closed")
        hold("top", from: CGVector(dx: 0.5, dy: 0.45), to: CGVector(dx: 0.5, dy: 0.9))
        state("08-after-pull", wait: 4)
        app.swipeUp(velocity: .fast); app.swipeUp(velocity: .fast); state("09-scrolled")
        for _ in 0..<6 { app.swipeUp(velocity: .fast) }
        hold("bottom", from: CGVector(dx: 0.5, dy: 0.75), to: CGVector(dx: 0.5, dy: 0.2))
        state("10-bottom")
        hold("onnav", from: CGVector(dx: 0.5, dy: 0.96), to: CGVector(dx: 0.5, dy: 0.5))
        state("11-dragged-on-nav")
        for _ in 0..<8 { app.swipeDown(velocity: .fast) }
        state("12-top", wait: 4)
        let pr = any("label == 'NAVPRINT'")
        if pr.exists {
            pr.tap()
            let up = app.navigationBars.firstMatch.waitForExistence(timeout: 15)
            note("ورقةُ الطباعة ظهرت=\(up)")
            if up {
                sleep(3)
                for l in ["Cancel", "إلغاء", "Close"] { let b = app.navigationBars.buttons[l].firstMatch; if b.exists && b.isHittable { b.tap(); break } }
                state("13-after-print", wait: 4)
            }
        }
        let me = any("label == 'حسابي'")
        if me.exists {
            me.tap(); sleep(4); state("14-account")
            if openKeyboard() { state("15-account-kbd"); closeKeyboard(); state("16-account-kbd-closed") }
            leaveAndReturn(3); state("17-account-back")
        }
        let home = any("label == 'الرئيسية'"); if home.exists { home.tap() }
        state("18-home", wait: 4)
    }
}
