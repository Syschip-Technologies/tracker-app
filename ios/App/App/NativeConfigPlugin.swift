import Capacitor
import UIKit

@objc(AllMyDaysNativeConfigPlugin)
public class AllMyDaysNativeConfigPlugin: CAPPlugin, CAPBridgedPlugin {
    public let identifier = "AllMyDaysNativeConfigPlugin"
    public let jsName = "AllMyDaysNativeConfig"
    public let pluginMethods: [CAPPluginMethod] = [
        CAPPluginMethod(name: "getCapabilities", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "getTextScale", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "setPageScrollIndicator", returnType: CAPPluginReturnPromise)
    ]

    @objc func getCapabilities(_ call: CAPPluginCall) {
        let qualified = Bundle.main.object(forInfoDictionaryKey: "ReminderMediaVersion") as? String == "1"
        let origin = Bundle.main.object(forInfoDictionaryKey: "ReminderPreviewOrigin") as? String ?? ""
        let embedded = Bundle.main.builtInPlugInsURL.map {
            FileManager.default.fileExists(atPath: $0.appendingPathComponent("NotificationService.appex").path)
        } ?? false
        call.resolve([
            "pushNotificationsConfigured": true,
            "notificationMediaVersion": qualified && embedded && origin.hasPrefix("https://") ? 1 : 0
        ])
    }

    // Dynamic Type relative to the default size (body 17pt at "Large") in the web view's own traits; the web layer
    // applies it to text only (useNativeCapabilities applyTextScale).
    @objc func getTextScale(_ call: CAPPluginCall) {
        DispatchQueue.main.async { [weak self] in
            let traits = self?.bridge?.webView?.traitCollection
            call.resolve(["dynamicType": UIFont.preferredFont(forTextStyle: .body, compatibleWith: traits).pointSize / 17])
        }
    }

    // The page's native scroll indicator; CSS scrollbar rules do not reach it in WKWebView. My Story hides it
    // while its own year scroller is the only one (Android hides the CSS scrollbar instead).
    @objc func setPageScrollIndicator(_ call: CAPPluginCall) {
        let visible = call.getBool("visible") ?? true
        DispatchQueue.main.async { [weak self] in
            self?.bridge?.webView?.scrollView.showsVerticalScrollIndicator = visible
            call.resolve()
        }
    }
}

class AllMyDaysBridgeViewController: CAPBridgeViewController {
    override func capacitorDidLoad() {
        bridge?.registerPluginInstance(AllMyDaysNativeConfigPlugin())
        bridge?.registerPluginInstance(AllMyDaysAppleSignInPlugin())
    }
}
