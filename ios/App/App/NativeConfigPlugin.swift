import Capacitor

@objc(AllMyDaysNativeConfigPlugin)
public class AllMyDaysNativeConfigPlugin: CAPPlugin, CAPBridgedPlugin {
    public let identifier = "AllMyDaysNativeConfigPlugin"
    public let jsName = "AllMyDaysNativeConfig"
    public let pluginMethods: [CAPPluginMethod] = [
        CAPPluginMethod(name: "getCapabilities", returnType: CAPPluginReturnPromise)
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
}

class AllMyDaysBridgeViewController: CAPBridgeViewController {
    override func capacitorDidLoad() {
        bridge?.registerPluginInstance(AllMyDaysNativeConfigPlugin())
        bridge?.registerPluginInstance(AllMyDaysAppleSignInPlugin())
    }
}
