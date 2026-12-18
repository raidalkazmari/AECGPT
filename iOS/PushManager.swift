import UIKit
import UserNotifications

/// إشعارات APNs (خارج التطبيق): يطلب الإذن، يسجّل التوكن مع الخادم.
/// الإرسال يتم من لوحة التحكم عبر خادم التراخيص.
@MainActor
final class PushManager: NSObject {
    static let shared = PushManager()

    /// يطلب الإذن ويسجّل للإشعارات — فقط بعد التفعيل.
    func enableIfActivated() {
        guard !FriendsConfig.activationRequired || Activation.shared.isActivated else { return }
        UNUserNotificationCenter.current().requestAuthorization(options: [.alert, .sound, .badge]) { granted, _ in
            guard granted else { return }
            Task { @MainActor in UIApplication.shared.registerForRemoteNotifications() }
        }
    }

    /// شاشة التهيئة: يطلب إذن الإشعارات ويسجّل التوكن. يرجّع هل سُمح.
    func requestPermission() async -> Bool {
        let center = UNUserNotificationCenter.current()
        let granted = (try? await center.requestAuthorization(options: [.alert, .sound, .badge])) ?? false
        if granted { UIApplication.shared.registerForRemoteNotifications() }
        return granted
    }

    /// هل الإشعارات مسموحة حاليًا؟ (للتحقق بعد رجوع المستخدم من الإعدادات)
    func isAuthorized() async -> Bool {
        let settings = await UNUserNotificationCenter.current().notificationSettings()
        let ok = settings.authorizationStatus == .authorized || settings.authorizationStatus == .provisional
        if ok { UIApplication.shared.registerForRemoteNotifications() }
        return ok
    }

    /// وصل توكن الجهاز من النظام: نحوّله hex ونرسله للخادم.
    func received(deviceToken: Data) {
        let hex = deviceToken.map { String(format: "%02x", $0) }.joined()
        upload(token: hex)
    }

    private func upload(token: String) {
        guard let url = URL(string: FriendsConfig.serverBase + "/api/push/register") else { return }
        let payload: [String: Any] = [
            "token": token,
            "id": Activation.shared.licenseId,
            "device": Activation.deviceCode(),
        ]
        var req = URLRequest(url: url)
        req.httpMethod = "POST"
        req.setValue("application/json", forHTTPHeaderField: "content-type")
        req.httpBody = try? JSONSerialization.data(withJSONObject: payload)
        req.timeoutInterval = 15
        URLSession.shared.dataTask(with: req).resume()
    }
}

/// مندوب التطبيق — لاستقبال توكن الإشعارات من النظام.
final class AppDelegate: NSObject, UIApplicationDelegate {
    func application(_ application: UIApplication,
                     didFinishLaunchingWithOptions launchOptions: [UIApplication.LaunchOptionsKey: Any]? = nil) -> Bool {
        UNUserNotificationCenter.current().delegate = self
        return true
    }

    /// مندوب المشهد: لاختصار «حسابات ChatGPT» على أيقونة التطبيق
    func application(_ application: UIApplication, configurationForConnecting connectingSceneSession: UISceneSession,
                     options: UIScene.ConnectionOptions) -> UISceneConfiguration {
        let config = UISceneConfiguration(name: nil, sessionRole: connectingSceneSession.role)
        config.delegateClass = SceneDelegate.self
        return config
    }

    func application(_ application: UIApplication,
                     didRegisterForRemoteNotificationsWithDeviceToken deviceToken: Data) {
        Task { @MainActor in PushManager.shared.received(deviceToken: deviceToken) }
    }

    func application(_ application: UIApplication,
                     didFailToRegisterForRemoteNotificationsWithError error: Error) {}

    /// إشعار صامت من اللوحة: تغيّرت حالة الحساب (إيقاف/حذف/تفعيل)، نفحص الحالة الآن
    func application(_ application: UIApplication,
                     didReceiveRemoteNotification userInfo: [AnyHashable: Any],
                     fetchCompletionHandler completionHandler: @escaping (UIBackgroundFetchResult) -> Void) {
        guard userInfo["abofahad"] as? String == "recheck" else {
            completionHandler(.noData)
            return
        }
        Task { @MainActor in
            await Activation.shared.recheck()
            completionHandler(.newData)
        }
    }
}

/// نعرض الإشعار حتى والتطبيق مفتوح.
extension AppDelegate: UNUserNotificationCenterDelegate {
    func userNotificationCenter(_ center: UNUserNotificationCenter,
                                willPresent notification: UNNotification,
                                withCompletionHandler completionHandler: @escaping (UNNotificationPresentationOptions) -> Void) {
        completionHandler([.banner, .sound])
    }
}
