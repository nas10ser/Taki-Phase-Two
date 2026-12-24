import UIKit
import UserNotifications
import Capacitor

class SceneDelegate: UIResponder, UIWindowSceneDelegate {
    var window: UIWindow?

    func scene(_ scene: UIScene, willConnectTo session: UISceneSession, options connectionOptions: UIScene.ConnectionOptions) {
        guard let windowScene = scene as? UIWindowScene else { return }

        window = UIWindow(windowScene: windowScene)
        window?.rootViewController = TakiBridgeViewController()
        window?.makeKeyAndVisible()

        SceneDelegateProxy.shared.scene(scene, willConnectTo: session, options: connectionOptions)

        // v17.40 — the app was closed and this launch is a tap on a notification.
        // "When UIKit connects a scene in order to process a notification, it puts the
        // response object in this property" (Apple, UIScene.ConnectionOptions), and the
        // notification center only guarantees its own callback to a delegate assigned
        // before launch finishes. Capacitor assigns its delegate when the bridge is
        // built, which with scenes is here, after that. So the response is handed to
        // the push plugin, which keeps it until the page listens. If the system calls
        // the delegate as well, the page opens the destination once (`devicePush.ts`).
        if let response = connectionOptions.notificationResponse {
            (window?.rootViewController as? CAPBridgeViewController)?
                .bridge?.notificationRouter.pushNotificationHandler?.didReceive(response: response)
        }
    }

    func scene(_ scene: UIScene, openURLContexts URLContexts: Set<UIOpenURLContext>) {
        SceneDelegateProxy.shared.scene(scene, openURLContexts: URLContexts)
    }

    func scene(_ scene: UIScene, continue userActivity: NSUserActivity) {
        SceneDelegateProxy.shared.scene(scene, continue: userActivity)
    }
}

/// Capacitor's bridge view controller with three changes: it registers the App
/// Store subscription plugin, the web view runs under the status bar, and the
/// iOS 26 top scroll-edge effect is switched off.
///
/// v17.31 — `TakiIapPlugin` (StoreKit, `TakiIapPlugin.swift`) is registered
/// here. Capacitor registers the plugins that come from npm packages on its
/// own (the `packageClassList` that `cap sync` writes into
/// `capacitor.config.json`), but never a class that lives in the app target.
/// Without this line every call from `src/native/iap.ts` was rejected as not
/// implemented, the subscription screen said the App Store was unavailable,
/// and no merchant could subscribe from the iPhone app. Android registers its
/// twin in `MainActivity` (`registerPlugin(TakiIapPlugin.class)`).
/// `registerPluginInstance` is the documented call ("Custom Native iOS Code")
/// and the one that works here: `registerPluginType` returns at once while
/// `autoRegisterPlugins` is on, which is Capacitor's default. It runs before
/// the page loads, so the plugin's JavaScript header reaches the web view;
/// `scripts/check-iap-compliance.js` keeps it a plain top-level statement.
///
/// v17.30 — the web view runs under the status bar, as the home-screen app
/// does. `capacitor.config.ts` used `ios.contentInset: 'always'`: iOS pushed
/// the page down by the status bar's height and the page read
/// `env(safe-area-inset-top)` as 0. Nasser's TestFlight screenshots show the
/// result: behind the clock was the page's own background, never the header's
/// colour, and the status-bar colour from the config was not drawn at all.
/// Now `contentInset` is `'never'`, the page reads the real inset, and
/// `#taki-band` (`src/utils/statusBand.ts`) paints that strip in the colour of
/// each page's own header, the same geometry as the home-screen app.
///
/// For that the status-bar plugin must overlay the web view on iOS. With
/// `overlaysWebView: false` it is meant to move the web view below the status
/// bar and put one fixed colour behind the clock (that strip never showed in
/// Nasser's build, and one colour cannot follow each page's header anyway).
/// With `true` it moves nothing and draws nothing. The config file keeps `false`
/// for Android (Android 14 and older draw the configured colour, and their
/// WebView reports the inset as 0), so this override sets `true` for iOS
/// alone. `instanceDescriptor()` is Capacitor's hook for changing the
/// configuration in code. `InstanceConfiguration` normalises the descriptor
/// afterwards, which coerces a programmatically changed
/// `pluginConfigurations` back into Capacitor's own types (its comment says
/// so), and the plugin reads the value once, when it loads.
///
/// v17.30 — iOS 26 blurs and fades whatever scrolls under the top edge of a
/// scroll view (`UIScrollView.topEdgeEffect`): the top row of the admin panel
/// and the buttons of the invoice sheet looked faded (Nasser's screenshots,
/// TestFlight). Our pages draw their own opaque headers, and `#taki-band`
/// covers the status bar, so the effect has nothing to separate; hiding it is
/// Apple's documented switch (`UIScrollEdgeEffect.isHidden`), and WebKit
/// honours a client-set value over its own.
///
/// `capacitorDidLoad()` is Capacitor's hook for this: it runs inside
/// `loadView()` once the web view exists. The `#if` keeps the project building
/// with an Xcode older than 26 (Swift 6.2), where the API does not exist.
///
/// `Info.plist` names no scene storyboard (`UISceneStoryboardFile`), as
/// Capacitor 8.5's upgrade guide says: this delegate makes the window in code,
/// and with the key iOS also built an unused controller from `Main.storyboard`
/// at every launch. `Main.storyboard` still names this class, so anything that
/// ever loads it gets the same controller.
class TakiBridgeViewController: CAPBridgeViewController {
    override func instanceDescriptor() -> InstanceDescriptor {
        let descriptor = super.instanceDescriptor()
        var plugins = descriptor.pluginConfigurations
        // The whole block is copied, so `style` and `backgroundColor` stay as
        // the config file sets them: the parsed JSON has string keys, so the
        // cast to `[String: Any]` keeps every entry.
        var statusBar = (plugins["StatusBar"] as? [String: Any]) ?? [:]
        statusBar["overlaysWebView"] = true
        plugins["StatusBar"] = statusBar
        descriptor.pluginConfigurations = plugins
        return descriptor
    }

    override func capacitorDidLoad() {
        super.capacitorDidLoad()
        bridge?.registerPluginInstance(TakiIapPlugin())
        #if compiler(>=6.2)
        if #available(iOS 26.0, *) {
            webView?.scrollView.topEdgeEffect.isHidden = true
        }
        #endif
    }
}
