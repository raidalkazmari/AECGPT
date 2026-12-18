import SwiftUI
import WebKit
import UserNotifications

extension Notification.Name {
    /// أمر من اللوحة: أعد تحميل صفحة ChatGPT (بعد مسح الذاكرة أو تسجيل الخروج)
    static let abofahadReloadPage = Notification.Name("abofahadReloadPage")
    /// سؤال وصل من «مشاركة إلى AboFahad»
    static let abofahadAsk = Notification.Name("abofahadAsk")
}

/// أوامر وإعدادات من لوحة التحكم تصل مع كل فحص للحساب:
/// إجبار التحديث، «ما الجديد»، مزايا المجموعة، أوامر الدعم عن بعد، ومعلومات الجهاز للّوحة.
/// ما نرسل للّوحة أي شي من محادثاتك.
@MainActor
final class RemoteControl: ObservableObject {
    static let shared = RemoteControl()

    /// إصدارك أقل من المسموح: التطبيق يتقفل لين تحدّث
    @Published private(set) var needsUpdate = false
    /// ما الجديد (يظهر مرة وحدة لكل إصدار)
    @Published var whatsNew: WhatsNew?

    struct WhatsNew: Identifiable { let version: String; let text: String; var id: String { version } }

    private let seenKey = "abofahad.whatsnew.seen"
    private let acksKey = "abofahad.support.acks"
    private var acks: [String] {
        get { UserDefaults.standard.stringArray(forKey: acksKey) ?? [] }
        set { UserDefaults.standard.set(Array(newValue.suffix(20)), forKey: acksKey) }
    }
    private var running: Set<String> = []
    private var lastReport: [String: Date] = [:]

    // MARK: - يُرسل مع الفحص

    /// معلومات الجهاز (بدون أي بيانات شخصية): الموديل، إصدار iOS، الساعة
    func deviceInfo() -> [String: Any] {
        var info: [String: Any] = [
            "model": Self.modelName(),
            "ios": UIDevice.current.systemVersion,
            "app": FriendsConfig.appVersion,
        ]
        if let w = WatchLink.shared.watchState, w.paired { info["watch"] = "Apple Watch" }
        return info
    }

    /// حالة التطبيق: هل كل شي شغّال؟
    func health() async -> [String: Any] {
        var h: [String: Any] = ["chatgpt": await AboFahadApp.chatGPTLoggedIn()]
        if let w = WatchLink.shared.watchState {
            h["watchPaired"] = w.paired
            h["watchApp"] = w.paired && w.installed
        }
        let s = await UNUserNotificationCenter.current().notificationSettings()
        h["push"] = s.authorizationStatus == .authorized || s.authorizationStatus == .provisional
        return h
    }

    /// أوامر الدعم اللي تنفذت (نبلغ اللوحة في الفحص الجاي)
    func pendingAcks() -> [String] { acks }

    // MARK: - يصل مع رد الفحص

    func handle(_ j: [String: Any]) {
        // تأكيداتنا وصلت: نمسحها
        acks = []
        // إجبار التحديث
        if let min = j["minVersion"] as? String, !min.isEmpty {
            needsUpdate = Self.compare(FriendsConfig.appVersion, min) < 0
        } else {
            needsUpdate = false
        }
        // ما الجديد: يظهر مرة وحدة، وفقط إذا إصدارك هو نفسه أو أحدث
        if let wn = j["whatsNew"] as? [String: Any],
           let v = wn["version"] as? String, let t = wn["text"] as? String, !v.isEmpty, !t.isEmpty,
           UserDefaults.standard.string(forKey: seenKey) != v,
           Self.compare(FriendsConfig.appVersion, v) >= 0, !needsUpdate {
            whatsNew = WhatsNew(version: v, text: t)
        }
        // مزايا المجموعة للساعة
        if let f = j["features"] as? [String: Any] { WatchLink.shared.sendFeatures(f) }
        // أوامر الدعم
        for c in (j["commands"] as? [[String: Any]]) ?? [] {
            guard let id = c["id"] as? String, let cmd = c["cmd"] as? String, !running.contains(id) else { continue }
            running.insert(id)
            Task { await run(cmd); acks.append(id); running.remove(id) }
        }
    }

    func markWhatsNewSeen() {
        if let v = whatsNew?.version { UserDefaults.standard.set(v, forKey: seenKey) }
        whatsNew = nil
    }

    private func run(_ cmd: String) async {
        switch cmd {
        case "resync":
            WatchLink.shared.resend()
            ConversationService.shared.showLatest()
            ConversationService.shared.sendRecentList()
        case "clear_cache":
            let types: Set<String> = [WKWebsiteDataTypeDiskCache, WKWebsiteDataTypeMemoryCache,
                                      WKWebsiteDataTypeFetchCache, WKWebsiteDataTypeOfflineWebApplicationCache]
            await WKWebsiteDataStore.default().removeData(ofTypes: types, modifiedSince: .distantPast)
            NotificationCenter.default.post(name: .abofahadReloadPage, object: nil)
        case "logout_chatgpt":
            let store = WKWebsiteDataStore.default()
            let records = await store.dataRecords(ofTypes: WKWebsiteDataStore.allWebsiteDataTypes())
            let chat = records.filter { $0.displayName.contains("chatgpt") || $0.displayName.contains("openai") }
            await store.removeData(ofTypes: WKWebsiteDataStore.allWebsiteDataTypes(), for: chat)
            for cookie in await store.httpCookieStore.allCookies()
            where cookie.domain.hasSuffix("chatgpt.com") || cookie.domain.hasSuffix("openai.com") {
                await store.httpCookieStore.deleteCookie(cookie)
            }
            await ChatGPTAccount.shared.refreshCookies()
            NotificationCenter.default.post(name: .abofahadReloadPage, object: nil)
        default: break
        }
    }

    // MARK: - «مشاركة إلى AboFahad»

    /// سؤال من إضافة المشاركة (آخر ١٠ دقايق فقط): نفتحه في ChatGPT والرد يروح للساعة
    func takeSharedPrompt() {
        guard let d = UserDefaults(suiteName: "group.com.abofahad.friends"),
              let text = d.string(forKey: "pendingShare"), !text.isEmpty else { return }
        let at = d.double(forKey: "pendingShareAt")
        d.removeObject(forKey: "pendingShare")
        guard Date().timeIntervalSince1970 - at < 600 else { return }
        NotificationCenter.default.post(name: .abofahadAsk, object: nil, userInfo: ["text": text])
    }

    // MARK: - مركز الأعطال

    /// يبلّغ اللوحة بعطل (نوعه ورسالة قصيرة فقط). نفس العطل مرة كل ساعة كحد أقصى.
    func report(_ kind: String, _ message: String) {
        guard FriendsConfig.activationRequired, Activation.shared.isActivated else { return }
        if let last = lastReport[kind], Date().timeIntervalSince(last) < 3600 { return }
        lastReport[kind] = Date()
        guard let url = URL(string: FriendsConfig.serverBase + "/api/report") else { return }
        var req = URLRequest(url: url)
        req.httpMethod = "POST"
        req.setValue("application/json", forHTTPHeaderField: "content-type")
        req.httpBody = try? JSONSerialization.data(withJSONObject: [
            "device": Activation.deviceCode(), "kind": kind, "message": String(message.prefix(200)),
        ])
        req.timeoutInterval = 15
        Task { _ = try? await URLSession.shared.data(for: req) }
    }

    // MARK: - أدوات

    /// 1.2.10 مقابل 1.2.9
    static func compare(_ a: String, _ b: String) -> Int {
        let pa = a.split(separator: ".").map { Int($0) ?? 0 }
        let pb = b.split(separator: ".").map { Int($0) ?? 0 }
        for i in 0..<max(pa.count, pb.count) {
            let x = i < pa.count ? pa[i] : 0, y = i < pb.count ? pb[i] : 0
            if x != y { return x < y ? -1 : 1 }
        }
        return 0
    }

    static func modelName() -> String {
        var sys = utsname()
        uname(&sys)
        let id = withUnsafePointer(to: &sys.machine) {
            $0.withMemoryRebound(to: CChar.self, capacity: 1) { String(cString: $0) }
        }
        let names: [String: String] = [
            "iPhone12,1": "iPhone 11", "iPhone12,3": "iPhone 11 Pro", "iPhone12,5": "iPhone 11 Pro Max", "iPhone12,8": "iPhone SE",
            "iPhone13,1": "iPhone 12 mini", "iPhone13,2": "iPhone 12", "iPhone13,3": "iPhone 12 Pro", "iPhone13,4": "iPhone 12 Pro Max",
            "iPhone14,4": "iPhone 13 mini", "iPhone14,5": "iPhone 13", "iPhone14,2": "iPhone 13 Pro", "iPhone14,3": "iPhone 13 Pro Max",
            "iPhone14,6": "iPhone SE", "iPhone14,7": "iPhone 14", "iPhone14,8": "iPhone 14 Plus",
            "iPhone15,2": "iPhone 14 Pro", "iPhone15,3": "iPhone 14 Pro Max", "iPhone15,4": "iPhone 15", "iPhone15,5": "iPhone 15 Plus",
            "iPhone16,1": "iPhone 15 Pro", "iPhone16,2": "iPhone 15 Pro Max",
            "iPhone17,3": "iPhone 16", "iPhone17,4": "iPhone 16 Plus", "iPhone17,1": "iPhone 16 Pro", "iPhone17,2": "iPhone 16 Pro Max",
            "iPhone17,5": "iPhone 16e",
            "iPhone18,1": "iPhone 17 Pro", "iPhone18,2": "iPhone 17 Pro Max", "iPhone18,3": "iPhone 17", "iPhone18,4": "iPhone Air",
        ]
        return names[id] ?? (id.hasPrefix("iPhone") ? id : "iPhone")
    }
}

// MARK: - شاشة «يرجى تحديث التطبيق»

struct ForceUpdateView: View {
    var body: some View {
        ZStack {
            Theme.bg.ignoresSafeArea()
            ContourBackground().ignoresSafeArea()
            VStack(spacing: 18) {
                Spacer()
                OrbitView(size: 230, accent: Theme.gold) {
                    Image("BrandLogo")
                        .resizable().scaledToFill()
                        .frame(width: 104, height: 104)
                        .clipShape(RoundedRectangle(cornerRadius: 30, style: .continuous))
                }
                Text("يرجى تحديث التطبيق من TestFlight")
                    .font(Theme.display(26))
                    .foregroundStyle(Theme.text)
                    .multilineTextAlignment(.center)
                    .padding(.horizontal, 28)
                Spacer()
                Button {
                    if let url = URL(string: "itms-beta://") { UIApplication.shared.open(url) }
                } label: {
                    Text("فتح TestFlight")
                }
                .buttonStyle(PrimaryButtonStyle())
                .padding(.horizontal, 24)
                .padding(.bottom, 30)
            }
        }
        .environment(\.layoutDirection, .rightToLeft)
    }
}

// MARK: - «ما الجديد»

struct WhatsNewView: View {
    let item: RemoteControl.WhatsNew
    let done: () -> Void

    private var lines: [String] {
        item.text.split(whereSeparator: \.isNewline)
            .map { $0.trimmingCharacters(in: .whitespaces) }
            .filter { !$0.isEmpty }
    }

    var body: some View {
        ZStack {
            Theme.bg.ignoresSafeArea()
            VStack(alignment: .leading, spacing: 20) {
                HStack {
                    BrandHeader()
                    Spacer()
                    Text("v" + item.version)
                        .font(Theme.sans(13, .bold))
                        .foregroundStyle(Theme.mint)
                        .padding(.horizontal, 10).padding(.vertical, 4)
                        .background(Capsule().fill(Theme.mint.opacity(0.14)))
                        .environment(\.layoutDirection, .leftToRight)
                }
                Text("ما الجديد")
                    .font(Theme.display(34))
                    .foregroundStyle(Theme.text)
                VStack(alignment: .leading, spacing: 14) {
                    ForEach(Array(lines.enumerated()), id: \.offset) { _, line in
                        HStack(alignment: .top, spacing: 12) {
                            Circle().fill(Theme.mint).frame(width: 8, height: 8).padding(.top, 8)
                            Text(line)
                                .font(Theme.sans(17))
                                .foregroundStyle(Theme.text.opacity(0.92))
                                .fixedSize(horizontal: false, vertical: true)
                        }
                    }
                }
                Spacer()
                Button(action: done) {
                    Text("تمام")
                }
                .buttonStyle(PrimaryButtonStyle())
            }
            .padding(24)
        }
        .environment(\.layoutDirection, .rightToLeft)
    }
}
