import SwiftUI
import WebKit

@main
struct AECGPTApp: App {
    @StateObject private var activation = Activation.shared
    // يُنشأ بعد أن يجهز iOS التطبيق، وليس في أول لحظة من التشغيل
    @StateObject private var bridge = PhoneBridge()
    @Environment(\.scenePhase) private var scenePhase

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
                } else {
                    ActivationView()
                }
            }
            .onChange(of: scenePhase) { phase in
                if phase == .active { Activation.shared.checkInIfDue() }
            }
            .alert("إشعار من AECGPT", isPresented: Binding(
                get: { activation.announcement != nil },
                set: { if !$0 { activation.announcement = nil } }
            )) {
                Button("حسناً", role: .cancel) { activation.announcement = nil }
            } message: {
                Text(activation.announcement ?? "")
            }
        }
    }
}

struct WebView: UIViewRepresentable {
    let webView: WKWebView

    func makeUIView(context: Context) -> WKWebView { webView }
    func updateUIView(_ uiView: WKWebView, context: Context) {}
}
