import Capacitor
import UIKit

@objc(AllMyDaysNativeConfigPlugin)
public class AllMyDaysNativeConfigPlugin: CAPPlugin, CAPBridgedPlugin {
    public let identifier = "AllMyDaysNativeConfigPlugin"
    public let jsName = "AllMyDaysNativeConfig"
    public let pluginMethods: [CAPPluginMethod] = [
        CAPPluginMethod(name: "getCapabilities", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "getTextScale", returnType: CAPPluginReturnPromise)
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

    // Dynamic Type relative to the default size (body 17pt at "Large"); the web layer applies it to text only.
    @objc func getTextScale(_ call: CAPPluginCall) {
        // Plugin calls arrive off the main thread; trait reads belong on it.
        DispatchQueue.main.async {
            call.resolve(["dynamicType": UIFontMetrics(forTextStyle: .body).scaledValue(for: 17) / 17])
        }
    }
}

// The whole UI at 110% (text, icons and spacing alike), like a larger display-size setting: iPhone renders the
// same CSS px slightly smaller to the eye than Android (owner-calibrated, iPhone 12 vs Pixel 9a). See docs/DESIGN.md "Type scale".
private let pageZoom: CGFloat = 1.10

class AllMyDaysBridgeViewController: CAPBridgeViewController {
    override func capacitorDidLoad() {
        webView?.pageZoom = pageZoom
        bridge?.registerPluginInstance(AllMyDaysNativeConfigPlugin())
        bridge?.registerPluginInstance(AllMyDaysAppleSignInPlugin())
    }
}
