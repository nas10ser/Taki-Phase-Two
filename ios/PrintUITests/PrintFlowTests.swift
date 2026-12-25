import XCTest

/// أيقونةُ الموقع على الشاشة الرئيسية: تُضاف من Safari كما يفعل الإنسان ثمّ تُفتح منها، والمسبارُ يرسل قياسَه إلى الخادم المحلّيّ.
@MainActor
final class PrintFlowTests: XCTestCase {
    private let safari = XCUIApplication(bundleIdentifier: "com.apple.mobilesafari")
    private let sb = XCUIApplication(bundleIdentifier: "com.apple.springboard")

    private func note(_ s: String) { print("TAKI_UI \(s)") }
    private func shot(_ name: String) {
        let a = XCTAttachment(screenshot: XCUIScreen.main.screenshot()); a.name = name; a.lifetime = .keepAlways; add(a)
        note("SHOT \(name) \(Int(Date().timeIntervalSince1970 * 1000))")
    }
    private func find(_ app: XCUIApplication, _ words: [String], _ wait: Double = 6) -> XCUIElement? {
        let p = NSPredicate(format: "label IN %@ OR identifier IN %@", words, words)
        let q = app.descendants(matching: .any).matching(p)
        guard q.firstMatch.waitForExistence(timeout: wait) else { return nil }
        for e in q.allElementsBoundByIndex where e.exists && e.isHittable { return e }
        return q.firstMatch
    }
    private func words(_ app: XCUIApplication, _ tag: String) {
        let t = app.buttons.allElementsBoundByIndex.prefix(45).map { "\($0.label)#\($0.identifier)" }.joined(separator: " | ")
        note("WORDS \(tag) \(t.prefix(1100))")
    }
    private func add(_ name: String, _ port: Int) -> Bool {
        XCUIDevice.shared.system.open(URL(string: "http://localhost:\(port)/")!)
        _ = safari.wait(for: .runningForeground, timeout: 25)
        for l in ["Continue", "Not Now", "Close"] { if let b = find(safari, [l], 1), b.isHittable { b.tap() } }
        sleep(12)
        shot("\(name)-safari")
        if let s = find(safari, ["ShareButton", "Share"], 3), s.isHittable { s.tap() } else {
            guard let m = find(safari, ["MoreMenuButton", "More", "PageFormatMenuButton", "Page Menu"], 4) else { words(safari, "bar"); return false }
            m.tap(); sleep(2)
            guard let s = find(safari, ["Share", "ShareButton", "Share…"], 5) else { words(safari, "menu"); shot("\(name)-menu"); return false }
            s.tap()
        }
        sleep(3)
        var item = find(safari, ["Add to Home Screen"], 4)
        if item == nil || !(item!.isHittable) {
            if let more = find(safari, ["View More", "More"], 2), more.isHittable { more.tap(); sleep(2) }
            for _ in 0..<4 { if let i = find(safari, ["Add to Home Screen"], 1), i.isHittable { item = i; break }; safari.swipeUp() }
            item = find(safari, ["Add to Home Screen"], 2)
        }
        guard let i = item, i.isHittable else { words(safari, "sheet"); shot("\(name)-sheet"); return false }
        i.tap(); sleep(3)
        guard let ok = find(safari, ["Add"], 6) else { words(safari, "add"); shot("\(name)-add"); return false }
        ok.tap(); sleep(4)
        return true
    }
    private func openIcon(_ name: String) -> Bool {
        XCUIDevice.shared.press(.home); sleep(2)
        let icon = sb.icons[name].firstMatch
        for _ in 0..<4 { if icon.exists && icon.isHittable { break }; sb.swipeLeft(); sleep(1) }
        guard icon.exists, icon.isHittable else { note("لا أيقونة \(name)"); shot("\(name)-noicon"); return false }
        icon.tap(); return true
    }
    private func at(_ x: Double, _ y: Double) -> XCUICoordinate { sb.coordinate(withNormalizedOffset: CGVector(dx: x, dy: y)) }

    func testNavStaysPut() throws {
        continueAfterFailure = true
        for (name, port) in [("W1", 8101), ("W2", 8102), ("W3", 8103)] {
            guard add(name, port) else { note("لم تُضف \(name)"); safari.terminate(); continue }
            guard openIcon(name) else { continue }
            sleep(14); shot("\(name)-open")
            XCUIDevice.shared.press(.home); sleep(3)
            _ = openIcon(name); sleep(4); shot("\(name)-back")
            at(0.6, 0.19).tap(); sleep(3); shot("\(name)-kbd")
            at(0.36, 0.09).tap(); sleep(3); shot("\(name)-kbd-closed")
            at(0.5, 0.75).press(forDuration: 0.05, thenDragTo: at(0.5, 0.25)); sleep(3); shot("\(name)-scrolled")
            at(0.5, 0.45).press(forDuration: 0.05, thenDragTo: at(0.5, 0.95)); sleep(3); shot("\(name)-pulled")
            XCUIDevice.shared.press(.home); sleep(2)
        }
    }
}
