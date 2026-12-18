import UIKit
import SwiftUI
import UniformTypeIdentifiers

/// «مشاركة إلى AboFahad»: أي نص أو رابط من أي تطبيق يتحول سؤال لـ ChatGPT،
/// والرد يوصل للساعة مثل أي محادثة. نحفظه في مجموعة التطبيق، ويرسله AboFahad أول ما ينفتح.
final class ShareViewController: UIViewController {
    static let group = "group.com.abofahad.friends"

    override func viewDidLoad() {
        super.viewDidLoad()
        view.backgroundColor = .clear
        Task { await collect() }
    }

    private func collect() async {
        var parts: [String] = []
        let items = (extensionContext?.inputItems as? [NSExtensionItem]) ?? []
        for item in items {
            if let t = item.attributedContentText?.string, !t.isEmpty { parts.append(t) }
            for p in item.attachments ?? [] {
                if p.hasItemConformingToTypeIdentifier(UTType.url.identifier),
                   let url = try? await p.loadItem(forTypeIdentifier: UTType.url.identifier) as? URL {
                    parts.append(url.absoluteString)
                } else if p.hasItemConformingToTypeIdentifier(UTType.plainText.identifier),
                          let t = try? await p.loadItem(forTypeIdentifier: UTType.plainText.identifier) as? String {
                    parts.append(t)
                }
            }
        }
        var seen = Set<String>()
        let text = parts.filter { seen.insert($0).inserted }.joined(separator: "\n")
        await MainActor.run { show(text) }
    }

    @MainActor private func show(_ text: String) {
        let host = UIHostingController(rootView: ShareCard(text: text, send: { [weak self] prompt in
            UserDefaults(suiteName: Self.group)?.set(prompt, forKey: "pendingShare")
            UserDefaults(suiteName: Self.group)?.set(Date().timeIntervalSince1970, forKey: "pendingShareAt")
            self?.extensionContext?.completeRequest(returningItems: nil)
        }, cancel: { [weak self] in
            self?.extensionContext?.cancelRequest(withError: NSError(domain: "AboFahad", code: 0))
        }))
        host.view.backgroundColor = .clear
        addChild(host)
        host.view.frame = view.bounds
        host.view.autoresizingMask = [.flexibleWidth, .flexibleHeight]
        view.addSubview(host.view)
        host.didMove(toParent: self)
    }
}

private struct ShareCard: View {
    @State var text: String
    @State private var sent = false
    let send: (String) -> Void
    let cancel: () -> Void

    private let bg = Color(red: 7 / 255, green: 16 / 255, blue: 15 / 255)
    private let mint = Color(red: 95 / 255, green: 224 / 255, blue: 192 / 255)

    var body: some View {
        VStack(spacing: 0) {
            Spacer()
            VStack(alignment: .leading, spacing: 14) {
                HStack {
                    Text("اسأل ChatGPT").font(.system(size: 22, weight: .heavy)).foregroundStyle(.white)
                    Spacer()
                    Button("إلغاء", action: cancel).foregroundStyle(.white.opacity(0.7))
                }
                TextEditor(text: $text)
                    .scrollContentBackground(.hidden)
                    .foregroundStyle(.white)
                    .font(.system(size: 16))
                    .frame(minHeight: 110, maxHeight: 220)
                    .padding(10)
                    .background(RoundedRectangle(cornerRadius: 16).fill(Color.white.opacity(0.06)))
                Text(sent ? "تم ✓ افتح AboFahad ويوصلك الرد على الساعة" : "الرد يوصلك على الساعة")
                    .font(.system(size: 13, weight: .semibold)).foregroundStyle(sent ? mint : .white.opacity(0.6))
                Button {
                    sent = true
                    DispatchQueue.main.asyncAfter(deadline: .now() + 0.9) { send(text) }
                } label: {
                    Text("إرسال").font(.system(size: 18, weight: .bold))
                        .foregroundStyle(Color(red: 4 / 255, green: 38 / 255, blue: 31 / 255))
                        .frame(maxWidth: .infinity).frame(height: 54)
                        .background(RoundedRectangle(cornerRadius: 18).fill(mint))
                }
                .disabled(text.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty || sent)
            }
            .padding(22)
            .background(RoundedRectangle(cornerRadius: 30, style: .continuous).fill(bg))
            .padding(10)
        }
        .environment(\.layoutDirection, .rightToLeft)
    }
}
