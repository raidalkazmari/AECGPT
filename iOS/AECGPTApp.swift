import SwiftUI
import WebKit

@main
struct AECGPTApp: App {
    @UIApplicationDelegateAdaptor(AppDelegate.self) private var appDelegate
    @StateObject private var activation = Activation.shared
    // يُنشأ بعد أن يجهز iOS التطبيق، وليس في أول لحظة من التشغيل
    @StateObject private var bridge = PhoneBridge()
    @Environment(\.scenePhase) private var scenePhase
    // شاشة البداية/التنبيه تظهر أول ما يُفتح التطبيق
    @State private var showIntro = true
    @State private var wentToBackground = false

    init() {
        // الاتصال بالساعة يبدأ فورًا، حتى لو شغّلت الساعة التطبيق في الخلفية
        WatchLink.shared.start()
    }

    var body: some Scene {
        WindowGroup {
            Group {
                if activation.isActivated {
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
            .onChange(of: scenePhase) { phase in
                // رجع التطبيق من الخلفية = فتحة جديدة، فتظهر شاشة البداية مرة ثانية
                if phase == .background { wentToBackground = true }
                if phase == .active && wentToBackground {
                    wentToBackground = false
                    showIntro = true
                }
                if phase == .active {
                    Activation.shared.checkInIfDue()
                    PushManager.shared.enableIfActivated()
                    bridge.ensureLoadedIfActive()
                }
            }
        }
    }
}

struct WebView: UIViewRepresentable {
    let webView: WKWebView

    func makeUIView(context: Context) -> WKWebView { webView }
    func updateUIView(_ uiView: WKWebView, context: Context) {}
}
