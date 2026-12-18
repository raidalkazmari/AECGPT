import SwiftUI
import WebKit

extension Notification.Name {
    /// اختصار «الحسابات» من أيقونة التطبيق (ضغطة مطوّلة)
    static let abofahadShowAccounts = Notification.Name("abofahadShowAccounts")
}

/// أكثر من حساب ChatGPT في نفس التطبيق.
/// كل حساب تنحفظ كوكيز دخوله في الـ Keychain، والتبديل يرجّع كوكيز الحساب المختار ويعيد فتح الصفحة.
/// الساعة تعرض محادثات الحساب الحالي.
@MainActor
final class ChatGPTAccounts: ObservableObject {
    static let shared = ChatGPTAccounts()

    struct Account: Codable, Identifiable, Equatable {
        let id: String
        var name: String
    }

    @Published private(set) var accounts: [Account] = []
    @Published private(set) var currentId: String = ""
    @Published var showSheet = false
    @Published private(set) var busy = false

    private let listKey = "abofahad.accounts"
    private let currentKey = "abofahad.accounts.current"
    /// فُتح التطبيق من الاختصار قبل ما تجهز الواجهة
    var pendingShow = false

    private init() {
        if let data = UserDefaults.standard.data(forKey: listKey),
           let list = try? JSONDecoder().decode([Account].self, from: data) { accounts = list }
        currentId = UserDefaults.standard.string(forKey: currentKey) ?? ""
        updateShortcut()
    }

    var current: Account? { accounts.first { $0.id == currentId } }

    // MARK: - العمليات

    /// يحفظ الحساب الحالي (أول مرة: يسمّيه بإيميله) — يُنادى عند فتح القائمة
    func captureCurrent() async {
        guard await AboFahadApp.chatGPTLoggedIn() else { return }
        let email = await Self.currentEmail() ?? "حساب \(accounts.count + 1)"
        if let i = accounts.firstIndex(where: { $0.id == currentId }) {
            accounts[i].name = email
        } else if let i = accounts.firstIndex(where: { $0.name == email }) {
            currentId = accounts[i].id
        } else {
            let acc = Account(id: UUID().uuidString, name: email)
            accounts.append(acc)
            currentId = acc.id
        }
        await saveCookies(for: currentId)
        persist()
    }

    func switchTo(_ id: String) async {
        guard id != currentId, accounts.contains(where: { $0.id == id }) else { return }
        busy = true
        defer { busy = false }
        await captureCurrent()
        await clearChatGPT()
        await restoreCookies(for: id)
        currentId = id
        persist()
        await afterChange()
    }

    /// إضافة حساب: نحفظ الحالي ونفتح صفحة دخول جديدة
    func addAccount() async {
        busy = true
        defer { busy = false }
        await captureCurrent()
        await clearChatGPT()
        currentId = ""
        persist()
        await afterChange()
        showSheet = false
    }

    func remove(_ id: String) async {
        Keychain.delete("cookies." + id)
        accounts.removeAll { $0.id == id }
        if id == currentId {
            await clearChatGPT()
            currentId = ""
            if let next = accounts.first { await restoreCookies(for: next.id); currentId = next.id }
            await afterChange()
        }
        persist()
    }

    // MARK: - الكوكيز

    private static func isChatGPT(_ c: HTTPCookie) -> Bool {
        c.domain.hasSuffix("chatgpt.com") || c.domain.hasSuffix("openai.com")
    }

    private func saveCookies(for id: String) async {
        guard !id.isEmpty else { return }
        let cookies = await WKWebsiteDataStore.default().httpCookieStore.allCookies().filter(Self.isChatGPT)
        let list: [[String: Any]] = cookies.compactMap { c in
            guard let p = c.properties else { return nil }
            return Dictionary(uniqueKeysWithValues: p.map { ($0.key.rawValue, $0.value) })
        }
        if let data = try? PropertyListSerialization.data(fromPropertyList: list, format: .binary, options: 0) {
            Keychain.set("cookies." + id, data.base64EncodedString())
        }
    }

    private func restoreCookies(for id: String) async {
        guard let b64 = Keychain.get("cookies." + id), let data = Data(base64Encoded: b64),
              let list = try? PropertyListSerialization.propertyList(from: data, format: nil) as? [[String: Any]] else { return }
        let store = WKWebsiteDataStore.default().httpCookieStore
        for p in list {
            let props = Dictionary(uniqueKeysWithValues: p.map { (HTTPCookiePropertyKey($0.key), $0.value) })
            if let cookie = HTTPCookie(properties: props) { await store.setCookie(cookie) }
        }
    }

    private func clearChatGPT() async {
        let store = WKWebsiteDataStore.default()
        for c in await store.httpCookieStore.allCookies() where Self.isChatGPT(c) {
            await store.httpCookieStore.deleteCookie(c)
        }
        let records = await store.dataRecords(ofTypes: WKWebsiteDataStore.allWebsiteDataTypes())
        let chat = records.filter { $0.displayName.contains("chatgpt") || $0.displayName.contains("openai") }
        await store.removeData(ofTypes: WKWebsiteDataStore.allWebsiteDataTypes(), for: chat)
    }

    private func afterChange() async {
        ChatGPTAccount.shared.reset()
        await ChatGPTAccount.shared.refreshCookies()
        NotificationCenter.default.post(name: .abofahadReloadPage, object: nil)
        // الساعة تاخذ آخر محادثة من الحساب الجديد
        ConversationService.shared.showLatest()
        ConversationService.shared.sendRecentList()
    }

    private func persist() {
        if let data = try? JSONEncoder().encode(accounts) { UserDefaults.standard.set(data, forKey: listKey) }
        UserDefaults.standard.set(currentId, forKey: currentKey)
        updateShortcut()
    }

    /// اختصار «الحسابات» على أيقونة التطبيق
    private func updateShortcut() {
        UIApplication.shared.shortcutItems = [
            UIApplicationShortcutItem(type: "accounts", localizedTitle: "حسابات ChatGPT",
                                      localizedSubtitle: current?.name,
                                      icon: UIApplicationShortcutIcon(systemImageName: "person.2"), userInfo: nil),
        ]
    }

    /// إيميل الحساب الحالي من جلسة ChatGPT
    static func currentEmail() async -> String? {
        let cookies = await WKWebsiteDataStore.default().httpCookieStore.allCookies()
            .filter { $0.domain.hasSuffix("chatgpt.com") }
        guard let url = URL(string: "https://chatgpt.com/api/auth/session") else { return nil }
        var req = URLRequest(url: url)
        req.setValue(cookies.map { "\($0.name)=\($0.value)" }.joined(separator: "; "), forHTTPHeaderField: "Cookie")
        if let ua = ChatGPTAccount.shared.userAgent { req.setValue(ua, forHTTPHeaderField: "User-Agent") }
        req.timeoutInterval = 10
        let config = URLSessionConfiguration.ephemeral
        config.httpShouldSetCookies = false
        guard let (data, _) = try? await URLSession(configuration: config).data(for: req),
              let j = try? JSONSerialization.jsonObject(with: data) as? [String: Any],
              let user = j["user"] as? [String: Any] else { return nil }
        return (user["email"] as? String) ?? (user["name"] as? String)
    }
}

// MARK: - مندوب المشهد: يستقبل اختصار الأيقونة

final class SceneDelegate: NSObject, UIWindowSceneDelegate {
    func scene(_ scene: UIScene, willConnectTo session: UISceneSession, options connectionOptions: UIScene.ConnectionOptions) {
        if connectionOptions.shortcutItem?.type == "accounts" {
            Task { @MainActor in ChatGPTAccounts.shared.pendingShow = true }
        }
    }

    func windowScene(_ windowScene: UIWindowScene, performActionFor shortcutItem: UIApplicationShortcutItem,
                     completionHandler: @escaping (Bool) -> Void) {
        Task { @MainActor in
            NotificationCenter.default.post(name: .abofahadShowAccounts, object: nil)
            completionHandler(true)
        }
    }
}

// MARK: - قائمة الحسابات

struct AccountsSheet: View {
    @ObservedObject var model = ChatGPTAccounts.shared
    @Environment(\.dismiss) private var dismiss

    var body: some View {
        ZStack {
            Theme.bg.ignoresSafeArea()
            VStack(alignment: .leading, spacing: 18) {
                HStack {
                    Text("حسابات ChatGPT").font(Theme.display(28)).foregroundStyle(Theme.text)
                    Spacer()
                    if model.busy { ProgressView().tint(Theme.mint) }
                }
                Text("بدّل بين حساباتك، والساعة تعرض محادثات الحساب المختار.")
                    .font(Theme.sans(15)).foregroundStyle(Theme.muted)

                VStack(spacing: 10) {
                    ForEach(model.accounts) { acc in
                        HStack(spacing: 12) {
                            ZStack {
                                RoundedRectangle(cornerRadius: 14, style: .continuous)
                                    .fill(Theme.mint.opacity(acc.id == model.currentId ? 0.18 : 0.06))
                                Text(String(acc.name.prefix(1)).uppercased())
                                    .font(Theme.display(20)).foregroundStyle(Theme.mint)
                            }
                            .frame(width: 44, height: 44)
                            Text(acc.name)
                                .font(Theme.sans(16, .bold)).foregroundStyle(Theme.text)
                                .lineLimit(1).truncationMode(.middle)
                                .environment(\.layoutDirection, .leftToRight)
                            Spacer()
                            if acc.id == model.currentId {
                                Image(systemName: "checkmark.circle.fill").foregroundStyle(Theme.mint).font(.system(size: 22))
                            }
                        }
                        .padding(12)
                        .background(RoundedRectangle(cornerRadius: 20, style: .continuous).fill(Theme.fieldBg))
                        .overlay(RoundedRectangle(cornerRadius: 20, style: .continuous)
                            .stroke(acc.id == model.currentId ? Theme.mint.opacity(0.5) : Theme.fieldStroke, lineWidth: 1))
                        .contentShape(Rectangle())
                        .onTapGesture {
                            Task { await model.switchTo(acc.id); dismiss() }
                        }
                        .contextMenu {
                            Button(role: .destructive) { Task { await model.remove(acc.id) } } label: {
                                Label("إزالة من التطبيق", systemImage: "trash")
                            }
                        }
                    }
                    if model.accounts.isEmpty {
                        Text("سجّل دخولك في ChatGPT أولاً")
                            .font(Theme.sans(15)).foregroundStyle(Theme.muted)
                            .frame(maxWidth: .infinity).padding(.vertical, 20)
                    }
                }
                Spacer()
                Button { Task { await model.addAccount(); dismiss() } } label: {
                    HStack(spacing: 8) { Image(systemName: "plus"); Text("إضافة حساب") }
                }
                .buttonStyle(PrimaryButtonStyle())
                .disabled(model.busy)
            }
            .padding(24)
        }
        .environment(\.layoutDirection, .rightToLeft)
        .task { await model.captureCurrent() }
        .presentationDetents([.medium, .large])
    }
}
