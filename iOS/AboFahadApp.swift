import SwiftUI
import WebKit

@main
struct AboFahadApp: App {
    @UIApplicationDelegateAdaptor(AppDelegate.self) private var appDelegate
    @StateObject private var activation = Activation.shared
    @StateObject private var control = RemoteControl.shared
    @StateObject private var accounts = ChatGPTAccounts.shared
    // يُنشأ بعد أن يجهز iOS التطبيق، وليس في أول لحظة من التشغيل
    @StateObject private var bridge = PhoneBridge()
    @Environment(\.scenePhase) private var scenePhase
    // شاشة البداية/التنبيه: تظهر عند كل فتح للتطبيق لين يسجّل دخوله في ChatGPT
    @State private var showIntro = false
    @State private var wentToBackground = false
    /// فحص حالة الحساب كل دقيقة والتطبيق مفتوح (إيقاف/حذف من اللوحة يوصل بسرعة)
    private let statusTimer = Timer.publish(every: 60, on: .main, in: .common).autoconnect()

    init() {
        // الاتصال بالساعة يبدأ فورًا، حتى لو شغّلت الساعة التطبيق في الخلفية
        WatchLink.shared.start()
    }

    var body: some Scene {
        WindowGroup {
            Group {
                if activation.isActivated && control.needsUpdate {
                    // إصدارك أقل من المسموح في اللوحة
                    ForceUpdateView()
                } else if activation.isActivated {
                    WebView(webView: bridge.webView)
                        // الصفحة تتعامل مع الكيبورد بنفسها، فلا نصغّرها مرة ثانية
                        .ignoresSafeArea(.keyboard)
                        .overlay {
                            if showIntro {
                                IntroView { withAnimation(.easeOut(duration: 0.25)) { showIntro = false } }
                                    .transition(.opacity)
                            }
                        }
                } else {
                    ActivationView()
                }
            }
            .fullScreenCover(item: $control.whatsNew) { item in
                WhatsNewView(item: item) { control.markWhatsNewSeen() }
            }
            .sheet(isPresented: $accounts.showSheet) { AccountsSheet() }
            .onReceive(NotificationCenter.default.publisher(for: .abofahadShowAccounts)) { _ in
                if activation.isActivated { accounts.showSheet = true }
            }
            .task {
                if accounts.pendingShow && activation.isActivated { accounts.pendingShow = false; accounts.showSheet = true }
            }
            .task { await evaluateIntro() }
            .onReceive(statusTimer) { _ in
                if scenePhase == .active { Activation.shared.checkInIfDue() }
            }
            .onChange(of: scenePhase) { phase in
                // رجع التطبيق من الخلفية = فتحة جديدة، فتظهر شاشة البداية إذا ما سجّل دخوله
                if phase == .background { wentToBackground = true }
                if phase == .active && wentToBackground {
                    wentToBackground = false
                    Task { await evaluateIntro() }
                }
                if phase == .active {
                    if accounts.pendingShow && activation.isActivated { accounts.pendingShow = false; accounts.showSheet = true }
                    Activation.shared.checkInIfDue()
                    PushManager.shared.enableIfActivated()
                    bridge.ensureLoadedIfActive()
                    if activation.isActivated { control.takeSharedPrompt() }
                }
            }
        }
    }
}

extension AboFahadApp {
    /// تظهر شاشة البداية فقط إذا ما فيه تسجيل دخول في ChatGPT داخل التطبيق
    @MainActor
    func evaluateIntro() async {
        let loggedIn = await Self.chatGPTLoggedIn()
        withAnimation(.easeOut(duration: 0.25)) { showIntro = !loggedIn }
    }

    /// كوكي جلسة ChatGPT موجودة = مسجّل دخول
    @MainActor
    static func chatGPTLoggedIn() async -> Bool {
        let cookies = await WKWebsiteDataStore.default().httpCookieStore.allCookies()
        return cookies.contains {
            $0.domain.hasSuffix("chatgpt.com")
                && $0.name.hasPrefix("__Secure-next-auth.session-token")
                && ($0.expiresDate ?? .distantFuture) > Date()
        }
    }
}

struct WebView: UIViewRepresentable {
    let webView: WKWebView

    func makeUIView(context: Context) -> WKWebView { webView }
    func updateUIView(_ uiView: WKWebView, context: Context) {}
}
