import UIKit
import CryptoKit

extension Notification.Name {
    static let aecgptActivated = Notification.Name("aecgptActivated")
    static let aecgptDeactivated = Notification.Name("aecgptDeactivated")
}

/// تفعيل نسخة الأصدقاء:
/// - رقم جهاز ثابت يُعرض للصديق.
/// - كود موقّع (Ed25519) يتحقق منه التطبيق بالمفتاح العام (لا يمكن تزويره).
/// - مربوط بالجهاز، محفوظ في الـ Keychain.
/// - فحص دوري مع الخادم لإيقاف الوصول عن بُعد (مفتاح الإيقاف).
@MainActor
final class Activation: ObservableObject {
    static let shared = Activation()

    @Published private(set) var isActivated = false
    @Published private(set) var watermark = 0
    /// موقوف من صاحب التطبيق: الكود محفوظ، ويرجع يشتغل لحاله إذا أُعيد التفعيل
    @Published private(set) var isSuspended = false
    /// إشعار عام من صاحب التطبيق (يظهر مرة واحدة لكل رسالة جديدة)
    @Published var announcement: String? = nil

    private let tokenKey = "aecgpt.license.token"
    private let pubkeyKey = "aecgpt.license.pubkey"
    private let lastCheckKey = "aecgpt.license.lastcheck"
    private let suspendedKey = "aecgpt.license.suspended"
    private let announceSeenKey = "aecgpt.announce.seen"
    private var lastCheck = Date.distantPast

    struct Payload {
        let id: String
        let device: String
        let name: String
        let watermark: Int
        let issuedAt: Double
    }

    private init() {
        // لا تفعيل مطلوب (نسخة مفتوحة): نعتبره مفعّلًا
        if !FriendsConfig.activationRequired { isActivated = true; return }
        // تحقّق من الترخيص المحفوظ
        if let token = Keychain.get(tokenKey), let p = verifyStored(token) {
            watermark = p.watermark
            if UserDefaults.standard.bool(forKey: suspendedKey) {
                isSuspended = true
            } else {
                isActivated = true
            }
        }
    }

    // MARK: - رقم الجهاز

    /// AEC-XXXX-XXXX-XXXX-XXXX ثابت لكل جهاز
    static func deviceCode() -> String {
        let raw = UIDevice.current.identifierForVendor?.uuidString ?? "aecgpt-unknown-device"
        let digest = SHA256.hash(data: Data(("AECGPT-DEVICE|" + raw).utf8))
        let alphabet = Array("ABCDEFGHJKLMNPQRSTUVWXYZ23456789")
        var bits = 0, value = 0, out = ""
        for byte in digest {
            value = (value << 8) | Int(byte); bits += 8
            while bits >= 5 && out.count < 16 {
                out.append(alphabet[(value >> (bits - 5)) & 31]); bits -= 5
            }
        }
        let g = Array(out)
        return "AEC-\(String(g[0..<4]))-\(String(g[4..<8]))-\(String(g[8..<12]))-\(String(g[12..<16]))"
    }

    // MARK: - التفعيل

    enum ActivateError: LocalizedError {
        case badFormat, badSignature, wrongDevice, noKey
        var errorDescription: String? {
            switch self {
            case .badFormat: return "الكود غير صحيح. تأكد من نسخه كاملًا."
            case .badSignature: return "الكود غير صالح لهذه النسخة."
            case .wrongDevice: return "هذا الكود لجهاز آخر. أرسل رقم جهازك من جديد."
            case .noKey: return "تعذّر التحقق — تأكد من الاتصال بالإنترنت وحاول مجددًا."
            }
        }
    }

    /// يستخرج الكود الموقّع لو لُصق مع نص زائد (مثل رسالة واتساب كاملة)
    static func extractCode(_ raw: String) -> String {
        let trimmed = raw.trimmingCharacters(in: .whitespacesAndNewlines)
        let pattern = "[A-Za-z0-9_-]{20,}\\.[A-Za-z0-9_-]{20,}"
        if let r = trimmed.range(of: pattern, options: .regularExpression) {
            return String(trimmed[r])
        }
        return trimmed
    }

    func activate(code raw: String) async throws {
        let code = Self.extractCode(raw)
        guard let pubkey = try await publicKey() else { throw ActivateError.noKey }
        guard let p = Self.verify(code, publicKeyB64url: pubkey) else {
            // نميّز صيغة غلط عن توقيع غلط لرسالة أوضح
            throw code.contains(".") ? ActivateError.badSignature : ActivateError.badFormat
        }
        guard p.device == Self.deviceCode() else { throw ActivateError.wrongDevice }

        Keychain.set(tokenKey, code)
        Keychain.set(pubkeyKey, pubkey)
        UserDefaults.standard.set(false, forKey: suspendedKey)
        isSuspended = false
        isActivated = true
        watermark = p.watermark
        lastCheck = .distantPast
        NotificationCenter.default.post(name: .aecgptActivated, object: nil)
        Task { await checkIn(force: true) }
    }

    /// حذف الترخيص نهائيًا (حُذف من اللوحة): يحتاج كود جديد
    func deactivate() {
        Keychain.delete(tokenKey)
        UserDefaults.standard.set(false, forKey: suspendedKey)
        let wasActive = isActivated
        isActivated = false
        isSuspended = false
        watermark = 0
        if wasActive { NotificationCenter.default.post(name: .aecgptDeactivated, object: nil) }
    }

    /// إيقاف مؤقت (ضغطت "إيقاف" في اللوحة): الكود يبقى محفوظ
    private func suspend() {
        UserDefaults.standard.set(true, forKey: suspendedKey)
        let wasActive = isActivated
        isSuspended = true
        isActivated = false
        if wasActive { NotificationCenter.default.post(name: .aecgptDeactivated, object: nil) }
    }

    /// رجوع التفعيل (ضغطت "تفعيل" في اللوحة) بدون إدخال الكود
    private func resume() {
        UserDefaults.standard.set(false, forKey: suspendedKey)
        isSuspended = false
        isActivated = true
        NotificationCenter.default.post(name: .aecgptActivated, object: nil)
    }

    /// فحص فوري (زر "تحقق الآن" وشاشة الإيقاف)
    func recheck() async {
        await checkIn(force: true)
    }

    // MARK: - مفتاح الإيقاف (فحص دوري)

    func checkInIfDue() {
        guard FriendsConfig.activationRequired, isActivated || isSuspended else { return }
        // الموقوف يُفحص كل ما فتح التطبيق، عشان يرجع أول ما تعيد تفعيله.
        // المفعّل يُفحص كل 5 دقائق (مفتاح الإيقاف + الإشعارات تظهر بسرعة)
        let interval: TimeInterval = isSuspended ? 5 : 300
        guard Date().timeIntervalSince(lastCheck) > interval else { return }
        Task { await checkIn(force: false) }
    }

    private func checkIn(force: Bool) async {
        guard FriendsConfig.activationRequired, isActivated || isSuspended,
              let token = Keychain.get(tokenKey),
              let p = verifyStored(token),
              let url = URL(string: FriendsConfig.serverBase + "/api/check") else { return }
        lastCheck = Date()
        var req = URLRequest(url: url)
        req.httpMethod = "POST"
        req.setValue("application/json", forHTTPHeaderField: "content-type")
        req.httpBody = try? JSONSerialization.data(withJSONObject: ["id": p.id, "device": p.device])
        req.timeoutInterval = 15
        // أوفلاين: نبقى مفعّلين (نتجاهل الخطأ). فقط رد صريح بالإلغاء يوقف.
        guard let (data, _) = try? await URLSession.shared.data(for: req),
              let j = try? JSONSerialization.jsonObject(with: data) as? [String: Any] else { return }
        let valid = (j["valid"] as? Bool) == true
        let revoked = (j["revoked"] as? Bool) == true
        // إشعار عام: يظهر مرة واحدة لكل رسالة جديدة
        if let ann = j["announce"] as? [String: Any],
           let aid = ann["id"] as? String, !aid.isEmpty,
           let text = (ann["text"] as? String)?.trimmingCharacters(in: .whitespacesAndNewlines), !text.isEmpty,
           UserDefaults.standard.string(forKey: announceSeenKey) != aid {
            UserDefaults.standard.set(aid, forKey: announceSeenKey)
            announcement = text
        }
        if valid {
            if isSuspended { resume() }
        } else if revoked {
            if !isSuspended { suspend() }
        } else {
            // الترخيص محذوف من اللوحة أو لجهاز آخر
            deactivate()
        }
    }

    // MARK: - المفتاح العام

    private func publicKey() async throws -> String? {
        if !FriendsConfig.pinnedPublicKey.isEmpty { return FriendsConfig.pinnedPublicKey }
        if let cached = Keychain.get(pubkeyKey), !cached.isEmpty { return cached }
        // جلبه من الخادم وتثبيته (أول مرة فقط)
        guard let url = URL(string: FriendsConfig.serverBase + "/api/pubkey"),
              let (data, _) = try? await URLSession.shared.data(from: url),
              let j = try? JSONSerialization.jsonObject(with: data) as? [String: Any],
              let key = j["publicKey"] as? String, !key.isEmpty else { return nil }
        Keychain.set(pubkeyKey, key)
        return key
    }

    private func verifyStored(_ token: String) -> Payload? {
        let pub = !FriendsConfig.pinnedPublicKey.isEmpty ? FriendsConfig.pinnedPublicKey : Keychain.get(pubkeyKey)
        guard let pub, !pub.isEmpty, let p = Self.verify(token, publicKeyB64url: pub) else { return nil }
        guard p.device == Self.deviceCode() else { return nil }
        return p
    }

    // MARK: - التحقق من التوقيع

    static func verify(_ code: String, publicKeyB64url: String) -> Payload? {
        guard let dot = code.firstIndex(of: ".") else { return nil }
        let payloadB64 = String(code[code.startIndex..<dot])
        let sigB64 = String(code[code.index(after: dot)...])
        guard let payloadData = b64urlDecode(payloadB64),
              let sig = b64urlDecode(sigB64),
              let pubRaw = b64urlDecode(publicKeyB64url),
              let pub = try? Curve25519.Signing.PublicKey(rawRepresentation: pubRaw),
              let obj = try? JSONSerialization.jsonObject(with: payloadData),
              let json = obj as? [String: Any] else { return nil }

        // الصيغة القانونية نفسها التي يوقّع عليها الخادم
        let canonical = [numStr(json["v"]),
                         json["id"] as? String ?? "",
                         json["device"] as? String ?? "",
                         json["name"] as? String ?? "",
                         numStr(json["wm"]),
                         numStr(json["iat"])].joined(separator: "\n")
        guard pub.isValidSignature(sig, for: Data(canonical.utf8)) else { return nil }
        return Payload(id: json["id"] as? String ?? "",
                       device: json["device"] as? String ?? "",
                       name: json["name"] as? String ?? "",
                       watermark: Int(numStr(json["wm"])) ?? 0,
                       issuedAt: Double(numStr(json["iat"])) ?? 0)
    }

    /// رقم كما يكتبه JSON في JS (عدد صحيح بلا كسور)
    private static func numStr(_ any: Any?) -> String {
        if let n = any as? NSNumber {
            let d = n.doubleValue
            if d == d.rounded() && abs(d) < 9_007_199_254_740_992 { return String(Int64(d)) }
            return String(d)
        }
        if let s = any as? String { return s }
        return ""
    }

    static func b64urlDecode(_ s: String) -> Data? {
        var str = s.replacingOccurrences(of: "-", with: "+").replacingOccurrences(of: "_", with: "/")
        while str.count % 4 != 0 { str.append("=") }
        return Data(base64Encoded: str)
    }
}

// MARK: - Keychain مبسّط

enum Keychain {
    private static func query(_ key: String) -> [String: Any] {
        [kSecClass as String: kSecClassGenericPassword,
         kSecAttrService as String: "com.aecgpt.license",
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
