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

                    if activation.isSuspended {
                        suspendedCard
                    } else {
                        activationCards
                    }
                }
                .padding(20)
                .frame(maxWidth: 460)
                .frame(maxWidth: .infinity)
            }
        }
        .preferredColorScheme(.dark)
        // الشاشة كلها عربية: من اليمين لليسار
        .environment(\.layoutDirection, .rightToLeft)
        // وهو موقوف: نفحص كل ٢٠ ثانية، فيرجع لحاله أول ما يُعاد تفعيله
        .task(id: activation.isSuspended) {
            while activation.isSuspended && !Task.isCancelled {
                await activation.recheck()
                try? await Task.sleep(nanoseconds: 20_000_000_000)
            }
        }
    }

    private var suspendedCard: some View {
        card {
            Label("التفعيل موقوف", systemImage: "pause.circle.fill")
                .font(.subheadline.weight(.bold)).foregroundStyle(.orange)
            Text("أوقف صاحب التطبيق الوصول مؤقتًا. إذا أعاد تفعيلك بيرجع التطبيق يشتغل تلقائيًا بدون كود.")
                .font(.footnote).foregroundStyle(.secondary)
            Button {
                busy = true
                Task { await activation.recheck(); busy = false }
            } label: {
                HStack {
                    if busy { ProgressView().tint(.black) }
                    Text(busy ? "جاري التحقق…" : "تحقق الآن")
                }
                .frame(maxWidth: .infinity)
            }
            .buttonStyle(.borderedProminent).tint(teal)
            .foregroundStyle(.black)
            .disabled(busy)
            .padding(.top, 4)
        }
    }

    @ViewBuilder
    private var activationCards: some View {
                    // رقم الجهاز
                    card {
                        Text("1 · أرسل رقم جهازك")
                            .font(.subheadline.weight(.bold)).foregroundStyle(teal)
                        Text("انسخ الرقم وأرسله لصاحب التطبيق ليعطيك كود التفعيل.")
                            .font(.footnote).foregroundStyle(.secondary)
                        HStack(spacing: 10) {
                            // في اتجاه RTL: الرقم يمين والزر يسار
                            Text(deviceCode)
                                .font(.system(.body, design: .monospaced).weight(.semibold))
                                .lineLimit(1)
                                .minimumScaleFactor(0.6)
                                .environment(\.layoutDirection, .leftToRight)
                                .frame(maxWidth: .infinity, alignment: .leading)
                                .textSelection(.enabled)
                            Button {
                                // الرقم فقط، بدون أي نص إضافي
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
                            // خط عادي للعبارة العربية، وثابت العرض للكود نفسه
                            .font(pasted.isEmpty ? .footnote : .system(.footnote, design: .monospaced))
                            .multilineTextAlignment(.leading)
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
                            if let s = UIPasteboard.general.string { pasted = Activation.extractCode(s) }
                        }
                        .font(.footnote).tint(teal).frame(maxWidth: .infinity)
                    }

                    Text("التفعيل مرة واحدة فقط على هذا الجهاز.")
                        .font(.caption).foregroundStyle(.secondary)
    }

    private var header: some View {
        VStack(spacing: 10) {
            // نفس أيقونة التطبيق
            Image("BrandLogo")
                .resizable()
                .scaledToFill()
                .frame(width: 78, height: 78)
                .clipShape(RoundedRectangle(cornerRadius: 18, style: .continuous))
                .shadow(color: .black.opacity(0.35), radius: 10, y: 4)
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
