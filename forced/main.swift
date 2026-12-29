import UIKit
import WebKit

/// يُجبر الحالَ التي يقع فيها عيبُ الشريط السفليّ على WebKit حقيقيّ وموقعٍ حيّ، ثمّ يقيس الشريطَ بالعلاج وبدونه.
let LOG = FileManager.default.urls(for: .documentDirectory, in: .userDomainMask)[0].appendingPathComponent("log.txt")
func say(_ s: String) {
    let line = Data("TAKI_FORCED \(s)\n".utf8)
    FileHandle.standardError.write(line)
    // يُقرأ السجلُّ من مجلّد التطبيق: وصلةُ الطرفيّة صمتت على iOS 27
    if !FileManager.default.fileExists(atPath: LOG.path) { FileManager.default.createFile(atPath: LOG.path, contents: nil) }
    if let h = try? FileHandle(forWritingTo: LOG) { h.seekToEndOfFile(); h.write(line); try? h.close() }
}
let SITE = URL(string: "https://www.takisa.net/")!

final class AppDelegate: UIResponder, UIApplicationDelegate {
    func application(_ a: UIApplication, configurationForConnecting s: UISceneSession, options: UIScene.ConnectionOptions) -> UISceneConfiguration {
        let c = UISceneConfiguration(name: nil, sessionRole: s.role); c.delegateClass = Scene.self; return c
    }
}
final class Scene: UIResponder, UIWindowSceneDelegate {
    var window: UIWindow?
    func scene(_ scene: UIScene, willConnectTo session: UISceneSession, options: UIScene.ConnectionOptions) {
        guard let ws = scene as? UIWindowScene else { return }
        let w = UIWindow(windowScene: ws); window = w
        w.rootViewController = Lab(); w.makeKeyAndVisible()
    }
}

@MainActor
final class Lab: UIViewController {
    private var started = false
    private var hold: NSKeyValueObservation?
    override var preferredStatusBarStyle: UIStatusBarStyle { .lightContent }
    override func viewDidAppear(_ animated: Bool) {
        super.viewDidAppear(animated)
        if started { return }; started = true; view.backgroundColor = .white
        say("START \(UIDevice.current.systemVersion)")
        Task { await run() }
    }
    private func nap(_ s: Double) async { try? await Task.sleep(nanoseconds: UInt64(s * 1_000_000_000)) }
    private func ask(_ v: WKWebView, _ js: String) async -> Any? { try? await v.evaluateJavaScript(js) }

    private func make(_ standalone: Bool, _ frame: CGRect) async -> WKWebView {
        let c = WKWebViewConfiguration(); c.websiteDataStore = .nonPersistent()
        let js = """
        try { localStorage.setItem('taki_initialized_v8', 'true'); localStorage.setItem('taki_live_loc_dismissed', '1');
              localStorage.setItem('taki_home_city', JSON.stringify({ cityId: 'riyadh', name: 'الرياض', nameEn: 'Riyadh' })); } catch (e) {}
        Object.defineProperty(navigator, 'standalone', { get: function () { return \(standalone); } });
        window.__calls = 0; (function () { var r = window.scrollTo.bind(window); window.scrollTo = function () { window.__calls++; return r.apply(null, arguments); }; })();
        """
        c.userContentController.addUserScript(WKUserScript(source: js, injectionTime: .atDocumentStart, forMainFrameOnly: true))
        let v = WKWebView(frame: frame, configuration: c)
        view.addSubview(v); v.load(URLRequest(url: SITE))
        for _ in 0..<120 { await nap(1); if await ask(v, "!!document.querySelector('.bottom-nav')") as? Bool == true { break } }
        await nap(6); return v
    }
    private let probe = """
    (function () {
      var r1 = function (x) { return Math.round(x * 10) / 10; };
      var box = function (e) { if (!e) return null; var b = e.getBoundingClientRect(); return [r1(b.top), r1(b.bottom)]; };
      var p = document.createElement('div'); p.style.cssText = 'position:fixed;visibility:hidden;padding-top:env(safe-area-inset-top);padding-bottom:env(safe-area-inset-bottom)';
      document.body.appendChild(p); var s = getComputedStyle(p), e = [parseFloat(s.paddingTop), parseFloat(s.paddingBottom)]; p.remove();
      var nav = document.querySelector('.bottom-nav'), low = 0;
      if (nav) nav.querySelectorAll('*').forEach(function (n) { if (!n.children.length && n.textContent.trim()) low = Math.max(low, n.getBoundingClientRect().bottom); });
      return JSON.stringify({ y: r1(window.scrollY), h: window.innerHeight, scr: window.screen.height, env: e, nav: box(nav), words: r1(low), hdr: box(document.querySelector('header')),
        lost: getComputedStyle(document.documentElement).getPropertyValue('--taki-lost').trim(), calls: window.__calls, v: (document.querySelector('meta[name="taki-version"]') || {}).content });
    })()
    """
    /// `words`: أسفلُ آخر كلمةٍ في الشريط بإحداثيّات الصفحة ⇒ بإحداثيّات الشاشة يُجمع عليها موضعُ أعلى المشهد.
    private func read(_ v: WKWebView, _ name: String) async {
        let s = await ask(v, probe) as? String ?? "-"
        say("READ \(name) screen=\(Int(view.bounds.height)) top=\(Int(v.frame.minY)) offset=\(v.scrollView.contentOffset.y) inset=\(v.scrollView.adjustedContentInset.top) \(s)")
        // الصورةُ تنتظر حتى تُلتقط: صورةٌ متأخّرةٌ تُري حالاً غيرَ التي قيست
        let ack = LOG.deletingLastPathComponent().appendingPathComponent("ack-\(name)")
        say("SHOT \(name)")
        for _ in 0..<160 { if FileManager.default.fileExists(atPath: ack.path) { break }; await nap(0.25) }
        let after = await ask(v, "Math.round(window.scrollY)") as? Int ?? 999
        say("KEPT \(name) shot=\(FileManager.default.fileExists(atPath: ack.path)) y=\(after) offset=\(v.scrollView.contentOffset.y)")
    }
    private func push(_ v: WKWebView) { v.scrollView.setContentOffset(CGPoint(x: 0, y: -47), animated: false) }

    private func run() async {
        await nap(2)
        let full = view.bounds
        for on in [false, true] {
            let tag = on ? "with" : "without"
            let v = await make(on, full); await read(v, "\(tag)-start")
            push(v); await nap(2.5); await read(v, "\(tag)-pushed")
            if on {
                push(v); await nap(2.5); await read(v, "with-pushed-again")
                // نظامٌ يردّ الصفحةَ كلَّما أُعيدت
                hold = v.scrollView.observe(\.contentOffset, options: [.new]) { sv, _ in
                    MainActor.assumeIsolated { if sv.contentOffset.y > -47 && sv.contentOffset.y <= 0 { sv.setContentOffset(CGPoint(x: 0, y: -47), animated: false) } }
                }
                push(v); await nap(5); await read(v, "with-refused"); hold = nil
            }
            v.removeFromSuperview()
        }
        // صورةُ ناصر: الصفحةُ تحت شريط الحالة وارتفاعُها ارتفاعُ الشاشة كاملاً، والحافّةُ العلويّةُ صفر والسفليّةُ ٣٤
        for on in [false, true] {
            let tag = on ? "with" : "without"
            let v = await make(on, CGRect(x: 0, y: 47, width: full.width, height: full.height))
            v.scrollView.contentInsetAdjustmentBehavior = .never
            v.setValue(NSValue(uiEdgeInsets: UIEdgeInsets(top: 0, left: 0, bottom: 34, right: 0)), forKey: "unobscuredSafeAreaInsets")
            await nap(3); await read(v, "\(tag)-below"); v.removeFromSuperview()
        }
        say("END"); await nap(1); exit(0)
    }
}
UIApplicationMain(CommandLine.argc, CommandLine.unsafeArgv, nil, NSStringFromClass(AppDelegate.self))
