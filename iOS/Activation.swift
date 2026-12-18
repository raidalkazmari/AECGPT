import UIKit
import CryptoKit

extension Notification.Name {
    static let abofahadActivated = Notification.Name("abofahadActivated")
    static let abofahadDeactivated = Notification.Name("abofahadDeactivated")
}

/// تفعيل نسخة الأصدقاء — بنظام الموافقة (بدون أكواد):
/// - الصديق يكتب اسمه ← يفعّل الإشعارات ← يُرسل طلب تفعيل.
/// - صاحب التطبيق يوافق من اللوحة، فيتفعّل الحساب تلقائيًا ويصله إشعار.
/// - الهوية الثابتة هي رقم الجهاز. القرار يأتي من الخادم (مفتاح الإيقاف).
@MainActor
final class Activation: ObservableObject {
    static let shared = Activation()

    /// مراحل الحساب كما يراها التطبيق
    enum Stage: String {
        case onboarding   // لم يُرسل طلب بعد (يكتب اسمه)
        case pending      // أُرسل الطلب، بانتظار موافقة صاحب التطبيق
        case active       // مفعّل
        case suspended    // موقوف مؤقتًا من اللوحة
        case deleted      // محذوف/مرفوض — يحتاج طلب جديد
    }

    @Published private(set) var stage: Stage = .onboarding
    /// اسم الصديق كما كتبه
    @Published private(set) var friendName = ""
    /// معرّف الطلب/الترخيص (يُستخدم مع تسجيل الإشعارات)
    private(set) var licenseId = ""
    /// رقم المستخدم التسلسلي من الخادم (ABF001)
    @Published private(set) var userCode = UserDefaults.standard.string(forKey: "abofahad.user.code") ?? ""

    /// التطبيق مفتوح فقط عند التفعيل
    var isActivated: Bool { stage == .active }

    private let stageKey = "abofahad.stage"
    private let idKey = "abofahad.license.id"
    private let nameKey = "abofahad.friend.name"
    private var lastCheck = Date.distantPast

    private init() {
        // نسخة مفتوحة (بدون خادم): مفعّلة دائمًا
        if !FriendsConfig.activationRequired { stage = .active; return }
        friendName = UserDefaults.standard.string(forKey: nameKey) ?? ""
        licenseId = Keychain.get(idKey) ?? ""
        if let raw = UserDefaults.standard.string(forKey: stageKey), let s = Stage(rawValue: raw) {
            stage = s
        } else {
            stage = .onboarding
        }
    }

    // MARK: - رقم الجهاز (هوية ثابتة لكل جهاز)

    private static let rawDeviceKey = "abofahad.device.raw"

    private func setUserCode(_ j: [String: Any]) {
        guard let c = j["code"] as? String, !c.isEmpty, c != userCode else { return }
        userCode = c
        UserDefaults.standard.set(c, forKey: "abofahad.user.code")
    }

    /// ABF-XXXX-XXXX-XXXX-XXXX ثابت لكل جهاز
    static func deviceCode() -> String {
        // نحفظ البصمة في Keychain: تبقى نفسها حتى لو انحذف التطبيق وانثبّت من جديد
        let raw: String
        if let saved = Keychain.get(rawDeviceKey) {
            raw = saved
        } else {
            raw = UIDevice.current.identifierForVendor?.uuidString ?? UUID().uuidString
            Keychain.set(rawDeviceKey, raw)
        }
        let digest = SHA256.hash(data: Data(("ABOFAHAD-DEVICE|" + raw).utf8))
        let alphabet = Array("ABCDEFGHJKLMNPQRSTUVWXYZ23456789")
        var bits = 0, value = 0, out = ""
        for byte in digest {
            value = (value << 8) | Int(byte); bits += 8
            while bits >= 5 && out.count < 16 {
                out.append(alphabet[(value >> (bits - 5)) & 31]); bits -= 5
            }
        }
        let g = Array(out)
        return "ABF-\(String(g[0..<4]))-\(String(g[4..<8]))-\(String(g[8..<12]))-\(String(g[12..<16]))"
    }

    // MARK: - إرسال طلب التفعيل

    enum RequestError: LocalizedError {
        case network, server
        var errorDescription: String? {
            switch self {
            case .network: return "تعذّر الاتصال بالإنترنت"
            case .server: return "تعذّر إرسال الطلب"
            }
        }
    }

    /// يُرسل الطلب بعد تفعيل الإشعارات، بدون أي إدخال من المستخدم
    /// الخادم يربط الجوال بالدعوة اللي وافق عليها صاحب التطبيق، ويفعّله تلقائياً إذا كان التفعيل التلقائي شغّال
    func submitRequest(email: String = "") async throws {
        let trimmed = email.trimmingCharacters(in: .whitespacesAndNewlines).lowercased()
        guard let url = URL(string: FriendsConfig.serverBase + "/api/request") else { throw RequestError.server }
        var req = URLRequest(url: url)
        req.httpMethod = "POST"
        req.setValue("application/json", forHTTPHeaderField: "content-type")
        req.httpBody = try? JSONSerialization.data(withJSONObject: [
            "device": Self.deviceCode(),
            "email": trimmed,
            "version": FriendsConfig.appVersion,
            // بالمتابعة من شاشة الإشعارات يوافق على الخصوصية والشروط
            "consent": true,
        ])
        req.timeoutInterval = 15
        guard let (data, resp) = try? await URLSession.shared.data(for: req) else { throw RequestError.network }
        guard let http = resp as? HTTPURLResponse, http.statusCode < 400,
              let j = try? JSONSerialization.jsonObject(with: data) as? [String: Any] else { throw RequestError.server }
        let name = (j["name"] as? String) ?? ""
        friendName = name
        UserDefaults.standard.set(name, forKey: nameKey)
        if let id = j["id"] as? String { licenseId = id; Keychain.set(idKey, id) }
        setUserCode(j)
        let status = (j["status"] as? String) ?? "pending"
        apply(status: status == "active" ? .active : .pending)
        lastCheck = .distantPast
    }

    /// من شاشة "تم إيقاف حسابك": يبدأ طلبًا جديدًا
    func startNewRequest() {
        licenseId = ""
        Keychain.delete(idKey)
        apply(status: .onboarding)
    }

    /// فحص فوري (أزرار "تحقق الآن" وشاشة الانتظار)
    func recheck() async { await checkIn(force: true) }

    // MARK: - مفتاح الإيقاف (فحص دوري)

    func checkInIfDue() {
        guard FriendsConfig.activationRequired, stage != .onboarding else { return }
        // غير المفعّل (انتظار/موقوف) يُفحص بسرعة ليتحدّث أول ما يوافق صاحب التطبيق
        // المفعّل يُفحص كل دقيقة (والإشعار الصامت يحدّثه فورًا)
        let interval: TimeInterval = stage == .active ? 55 : 5
        guard Date().timeIntervalSince(lastCheck) > interval else { return }
        Task { await checkIn(force: false) }
    }

    private func checkIn(force: Bool) async {
        guard FriendsConfig.activationRequired, stage != .onboarding,
              let url = URL(string: FriendsConfig.serverBase + "/api/check") else { return }
        lastCheck = Date()
        var req = URLRequest(url: url)
        req.httpMethod = "POST"
        req.setValue("application/json", forHTTPHeaderField: "content-type")
        // معلومات الجهاز وحالة التطبيق للّوحة (بدون أي شي من محادثاتك)
        let control = RemoteControl.shared
        let health = await control.health()
        req.httpBody = try? JSONSerialization.data(withJSONObject: [
            "device": Self.deviceCode(),
            "id": licenseId,
            "version": FriendsConfig.appVersion,
            "info": control.deviceInfo(),
            "health": health,
            "ack": control.pendingAcks(),
        ])
        req.timeoutInterval = 15
        // أوفلاين: نبقى على الحالة الحالية (نتجاهل الخطأ)
        guard let (data, _) = try? await URLSession.shared.data(for: req),
              let j = try? JSONSerialization.jsonObject(with: data) as? [String: Any] else { return }
        if let id = j["id"] as? String, !id.isEmpty, id != licenseId {
            licenseId = id; Keychain.set(idKey, id)
        }
        RemoteControl.shared.handle(j)
        setUserCode(j)
        // الاسم يجي من التحقق بعد التفعيل فقط
        if let name = j["name"] as? String, !name.isEmpty, name != friendName {
            friendName = name
            UserDefaults.standard.set(name, forKey: nameKey)
        }
        switch (j["status"] as? String) ?? "" {
        case "active":  apply(status: .active)
        case "pending": apply(status: .pending)
        case "revoked": apply(status: .suspended)
        case "none":    apply(status: .deleted)
        default: break
        }
    }

    // MARK: - تغيير الحالة + إشعار الجسر/الساعة

    private func apply(status new: Stage) {
        guard new != stage else { return }
        let was = stage
        stage = new
        UserDefaults.standard.set(new.rawValue, forKey: stageKey)
        if new == .active {
            NotificationCenter.default.post(name: .abofahadActivated, object: nil)
        } else if was == .active || was == .onboarding || new == .suspended || new == .deleted {
            // أبلغ الجسر بنوع القفل ليعرضه على الساعة بشكل صحيح
            NotificationCenter.default.post(name: .abofahadDeactivated, object: nil,
                                            userInfo: ["kind": new.rawValue])
        }
    }
}

// MARK: - Keychain مبسّط

enum Keychain {
    private static func query(_ key: String) -> [String: Any] {
        [kSecClass as String: kSecClassGenericPassword,
         kSecAttrService as String: "com.abofahad.license",
         kSecAttrAccount as String: key]
    }
    static func set(_ key: String, _ value: String) {
        var q = query(key)
        SecItemDelete(q as CFDictionary)
        q[kSecValueData as String] = Data(value.utf8)
        q[kSecAttrAccessible as String] = kSecAttrAccessibleAfterFirstUnlock
        SecItemAdd(q as CFDictionary, nil)
    }
    static func get(_ key: String) -> String? {
        var q = query(key)
        q[kSecReturnData as String] = true
        q[kSecMatchLimit as String] = kSecMatchLimitOne
        var out: AnyObject?
        guard SecItemCopyMatching(q as CFDictionary, &out) == errSecSuccess,
              let data = out as? Data else { return nil }
        return String(data: data, encoding: .utf8)
    }
    static func delete(_ key: String) { SecItemDelete(query(key) as CFDictionary) }
}
