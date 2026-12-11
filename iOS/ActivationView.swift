import SwiftUI

/// شاشة التفعيل — تظهر مرة واحدة قبل فتح التطبيق.
struct ActivationView: View {
    @ObservedObject var activation = Activation.shared
    @State private var deviceCode = Activation.deviceCode()
    @State private var pasted = ""
    @State private var error = ""
    @State private var busy = false
    @State private var copied = false
    @FocusState private var focused: Bool

    private let teal = Color(red: 0.18, green: 0.77, blue: 0.71)

    var body: some View {
        ZStack {
            Color(red: 0.043, green: 0.059, blue: 0.078).ignoresSafeArea()

            ScrollView {
                VStack(spacing: 22) {
                    header

                    // رقم الجهاز
                    card {
                        Text("1 · أرسل رقم جهازك")
                            .font(.subheadline.weight(.bold)).foregroundStyle(teal)
                        Text("انسخ الرقم وأرسله لصاحب التطبيق ليعطيك كود التفعيل.")
                            .font(.footnote).foregroundStyle(.secondary)
                        HStack(spacing: 10) {
                            Text(deviceCode)
                                .font(.system(.body, design: .monospaced).weight(.semibold))
                                .frame(maxWidth: .infinity, alignment: .leading)
                                .textSelection(.enabled)
                            Button {
                                UIPasteboard.general.string = deviceCode
                                copied = true
                                DispatchQueue.main.asyncAfter(deadline: .now() + 1.5) { copied = false }
                            } label: {
                                Label(copied ? "تم" : "نسخ", systemImage: copied ? "checkmark" : "doc.on.doc")
                                    .font(.footnote.weight(.semibold))
                            }
                            .buttonStyle(.borderedProminent).tint(teal)
                        }
                        .padding(12)
                        .background(RoundedRectangle(cornerRadius: 10).fill(Color.white.opacity(0.06)))
                    }

                    // إدخال الكود
                    card {
                        Text("2 · الصق كود التفعيل")
                            .font(.subheadline.weight(.bold)).foregroundStyle(teal)
                        TextField("الصق الكود هنا", text: $pasted, axis: .vertical)
                            .font(.system(.footnote, design: .monospaced))
                            .lineLimit(2...5)
                            .textInputAutocapitalization(.never)
                            .autocorrectionDisabled()
                            .focused($focused)
                            .padding(12)
                            .background(RoundedRectangle(cornerRadius: 10).fill(Color.white.opacity(0.06)))
                            .overlay(RoundedRectangle(cornerRadius: 10).stroke(focused ? teal : .clear, lineWidth: 1))

                        if !error.isEmpty {
                            Text(error).font(.footnote).foregroundStyle(.red)
                        }

                        Button(action: submit) {
                            HStack {
                                if busy { ProgressView().tint(.black) }
                                Text(busy ? "جاري التفعيل…" : "تفعيل")
                            }
                            .frame(maxWidth: .infinity)
                        }
                        .buttonStyle(.borderedProminent).tint(teal)
                        .foregroundStyle(.black)
                        .disabled(busy || pasted.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty)
                        .padding(.top, 4)

                        Button("لصق من الحافظة") {
                            if let s = UIPasteboard.general.string { pasted = s }
                        }
                        .font(.footnote).tint(teal).frame(maxWidth: .infinity)
                    }

                    Text("التفعيل مرة واحدة فقط على هذا الجهاز.")
                        .font(.caption).foregroundStyle(.secondary)
                }
                .padding(20)
                .frame(maxWidth: 460)
                .frame(maxWidth: .infinity)
            }
        }
        .preferredColorScheme(.dark)
    }

    private var header: some View {
        VStack(spacing: 10) {
            RoundedRectangle(cornerRadius: 18)
                .fill(LinearGradient(colors: [teal, Color(red: 0.05, green: 0.23, blue: 0.22)],
                                     startPoint: .topLeading, endPoint: .bottomTrailing))
                .frame(width: 70, height: 70)
                .overlay(Text("AEC").font(.title3.weight(.heavy)).foregroundStyle(.white))
            Text("تفعيل AECGPT").font(.title2.weight(.bold))
            Text("نسخة الأصدقاء").font(.subheadline).foregroundStyle(.secondary)
        }
        .padding(.top, 24)
    }

    @ViewBuilder
    private func card<Content: View>(@ViewBuilder _ content: () -> Content) -> some View {
        VStack(alignment: .leading, spacing: 12, content: content)
            .frame(maxWidth: .infinity, alignment: .leading)
            .padding(18)
            .background(RoundedRectangle(cornerRadius: 16).fill(Color.white.opacity(0.04)))
            .overlay(RoundedRectangle(cornerRadius: 16).stroke(Color.white.opacity(0.08)))
    }

    private func submit() {
        focused = false
        error = ""
        busy = true
        Task {
            do {
                try await activation.activate(code: pasted)
            } catch {
                self.error = error.localizedDescription
            }
            busy = false
        }
    }
}
