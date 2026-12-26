import XCTest

/// أيقونةُ الموقع على الشاشة الرئيسية: تُضاف من Safari كما يفعل الإنسان ثمّ تُفتح منها، والمسبارُ يرسل قياسَه إلى الخادم المحلّيّ.
@MainActor
final class PrintFlowTests: XCTestCase {
    private let safari = XCUIApplication(bundleIdentifier: "com.apple.mobilesafari")
    private let web = XCUIApplication(bundleIdentifier: "com.apple.webapp")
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
    /// الصفحةُ رُسمت: اسمُ أوّل تبويبٍ في الشريط السفليّ ظاهرٌ فيها.
    private func drawn(_ app: XCUIApplication, _ wait: Double) -> Bool {
        app.descendants(matching: .any).matching(NSPredicate(format: "label CONTAINS 'الرئيسية'")).firstMatch.waitForExistence(timeout: wait)
    }
    private func tapIf(_ app: XCUIApplication, _ words: [String], _ wait: Double) -> Bool {
        guard let e = find(app, words, wait), e.exists, e.isHittable else { return false }
        e.tap(); return true
    }
    private func add(_ name: String, _ port: Int) -> Bool {
        XCUIDevice.shared.system.open(URL(string: "http://localhost:\(port)/")!)
        _ = safari.wait(for: .runningForeground, timeout: 40)
        if !drawn(safari, 75) { note("لم تُرسم \(name) في Safari") }
        for l in ["Continue", "Not Now"] { _ = tapIf(safari, [l], 0.6) }
        shot("\(name)-safari")
        if !tapIf(safari, ["ShareButton", "Share"], 1.5) {
            guard tapIf(safari, ["MoreMenuButton", "More"], 4) else { words(safari, "bar"); shot("\(name)-bar"); return false }
            sleep(2)
            guard tapIf(safari, ["ShareButton", "Share", "Share…"], 6) else { words(safari, "menu"); shot("\(name)-menu"); return false }
        }
        sleep(3)
        var done = tapIf(safari, ["Add to Home Screen"], 3)
        if !done { _ = tapIf(safari, ["View More", "More", "Show More"], 1.5); sleep(2); done = tapIf(safari, ["Add to Home Screen"], 2) }
        for _ in 0..<5 where !done { safari.swipeUp(); sleep(1); done = tapIf(safari, ["Add to Home Screen"], 1) }
        guard done else { words(safari, "sheet"); shot("\(name)-sheet"); return false }
        sleep(3); shot("\(name)-dialog")
        // الورقةُ تصل فارغةً وزرُّها مطفأ، ونقرُه حينئذٍ لا يضيف شيئاً.
        let go = safari.buttons["Add"].firstMatch
        for _ in 0..<150 { if go.exists && go.isEnabled { break }; sleep(1) }
        guard go.exists, go.isEnabled else { words(safari, "add"); shot("\(name)-add"); return false }
        go.tap()
        for _ in 0..<30 { if !go.exists { break }; sleep(1) }
        note("أُضيفت \(name) \(!go.exists)"); sleep(3); return true
    }
    private func openIcon(_ name: String) -> Bool {
        XCUIDevice.shared.press(.home); sleep(2)
        let icon = sb.icons[name].firstMatch
        _ = icon.waitForExistence(timeout: 120)
        for _ in 0..<4 { if icon.exists && icon.isHittable { break }; sb.swipeLeft(); sleep(1) }
        guard icon.exists, icon.isHittable else { note("لا أيقونة \(name)"); shot("\(name)-noicon"); return false }
        icon.tap(); return true
    }
    private func at(_ x: Double, _ y: Double) -> XCUICoordinate { sb.coordinate(withNormalizedOffset: CGVector(dx: x, dy: y)) }

    private func act(_ what: String) {
        let ok = (try? Data(contentsOf: URL(string: "http://localhost:8101/__do?what=\(what)")!)) != nil
        note("DO \(what) \(ok)"); sleep(3)
    }
    private func drag(_ from: Double, _ to: Double) { at(0.5, from).press(forDuration: 0.05, thenDragTo: at(0.5, to)) }

    private func ask(_ path: String) -> String { (try? String(contentsOf: URL(string: "http://localhost:8101/\(path)")!, encoding: .utf8)) ?? "" }

    /// إقلاعاتٌ باردةٌ كثيرة بأيقونةٍ واحدة: العيبُ يقع عند الإقلاع ولا يقع كلَّ مرّة.
    func testNavStaysPut() throws {
        continueAfterFailure = true
        let name = "W1"
        var added = add(name, 8101)
        for n in 0..<4 where !added { note("محاولةٌ أخرى \(n)"); safari.terminate(); sleep(4); added = add(name, 8101) }
        guard added else { note("لم تُضف \(name)"); return }
        let modes = ["slow=1&load=0", "slow=1&load=8", "slow=0&load=8"]
        let kinds = ProcessInfo.processInfo.environment["PLAN"] == "fix" ? ["real", "realfix"] : ["real", "realfix", "light"]
        note("MODE \(ask("__mode?slow=0&load=0"))")
        let end = Date().addingTimeInterval(26 * 60)
        for n in 0..<40 {
            for (k, mode) in modes.enumerated() {
                for v in kinds {
                    if Date() > end { _ = ask("__mode?slow=0&load=0"); return }
                    XCUIDevice.shared.press(.home); sleep(1); web.terminate(); sleep(1)
                    let icon = sb.icons[name].firstMatch
                    _ = icon.waitForExistence(timeout: 60)
                    for _ in 0..<4 { if icon.exists && icon.isHittable { break }; sb.swipeLeft(); sleep(1) }
                    guard icon.exists, icon.isHittable else { note("لا أيقونة"); shot("\(name)-lost\(n)"); continue }
                    _ = ask("__as?v=\(v)"); _ = ask("__mode?\(mode)")
                    icon.tap()
                    var s = "-"
                    for _ in 0..<60 { sleep(1); s = ask("__last"); if s.hasPrefix("{") && s.contains("\"nav\":[") { break } }
                    sleep(8); _ = ask("__mode?slow=0&load=0"); sleep(3); s = ask("__last")
                    note("LAUNCH \(v)\(k) \(n) \(s)")
                    if s.contains("\"sy\":-") {
                        shot("\(name)-\(v)\(k)\(n)")
                        if !v.hasSuffix("fix") { act("scroll0"); note("ZERO \(v)\(k) \(n) \(ask("__last"))"); shot("\(name)-\(v)\(k)\(n)z") }
                    }
                }
            }
        }
    }
}
