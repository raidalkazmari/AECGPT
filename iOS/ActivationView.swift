import SwiftUI

/// شاشات ما قبل الدخول — موحّدة الشكل: الشعار فوق، تحته اسم التطبيق،
/// ثم أيقونة، عنوان، محتوى، وزر — كلها على نفس المستوى في كل الشاشات.
struct ActivationView: View {
    @ObservedObject var activation = Activation.shared
    @State private var step: Step = .name
    @State private var name = ""
    @State private var error = ""
    @State private var busy = false
    @State private var notifDenied = false
    @FocusState private var focused: Bool

    enum Step { case name, notifications }

    private let teal = Color(red: 0.18, green: 0.77, blue: 0.71)
    private let bg = Color(red: 0.043, green: 0.059, blue: 0.078)

    var body: some View {
        ZStack {
            bg.ignoresSafeArea()
            content
                .padding(.horizontal, 26)
                .frame(maxWidth: 460)
                .frame(maxWidth: .infinity, maxHeight: .infinity)
        }
        .preferredColorScheme(.dark)
        .environment(\.layoutDirection, .rightToLeft)
        .onAppear { if activation.stage == .onboarding { step = .name } }
        // بانتظار الموافقة أو موقوف: نفحص كل فترة قصيرة ليتحدّث تلقائيًا
        .task(id: activation.stage) {
            while (activation.stage == .pending || activation.stage == .suspended) && !Task.isCancelled {
                await activation.recheck()
                try? await Task.sleep(nanoseconds: 5_000_000_000)
            }
        }
    }

    @ViewBuilder
    private var content: some View {
        switch activation.stage {
        case .onboarding: step == .name ? AnyView(nameScreen) : AnyView(notificationsScreen)
        case .pending:    receivedScreen
        case .suspended:  suspendedScreen
        case .deleted:    deletedScreen
        case .active:     EmptyView()
        }
    }

    // MARK: - الشاشات

    private var nameScreen: some View {
        scaffold(icon: "person.crop.circle.fill", iconColor: teal, title: "أدخل اسمك يا حلو") {
            VStack(spacing: 14) {
                TextField("اسمك", text: $name)
                    .multilineTextAlignment(.center)
                    .textInputAutocapitalization(.words)
                    .focused($focused)
                    .padding(14)
                    .background(RoundedRectangle(cornerRadius: 12).fill(Color.white.opacity(0.06)))
                    .overlay(RoundedRectangle(cornerRadius: 12).stroke(focused ? teal : .clear, lineWidth: 1))
                if !error.isEmpty { Text(error).font(.footnote).foregroundStyle(.red) }
            }
        } button: {
            primaryButton("إرسال الطلب", disabled: name.trimmingCharacters(in: .whitespaces).isEmpty) {
                focused = false
                error = ""
                step = .notifications
            }
        }
    }

    private var notificationsScreen: some View {
        scaffold(icon: "bell.badge.fill", iconColor: teal, title: "فعّل الإشعارات") {
            VStack(spacing: 10) {
                Text(notifDenied
                     ? "الإشعارات مرفوضة. افتح الإعدادات وفعّلها لتكمل."
                     : "لازم تفعّل الإشعارات عشان تستخدم التطبيق وتوصلك التنبيهات المهمة.")
                    .font(.callout)
                    .foregroundStyle(.secondary)
                    .multilineTextAlignment(.center)
                    .fixedSize(horizontal: false, vertical: true)
                if !error.isEmpty { Text(error).font(.footnote).foregroundStyle(.red) }
            }
        } button: {
            primaryButton(notifDenied ? "فتح الإعدادات" : "تفعيل الإشعارات", busy: busy) {
                if notifDenied {
                    if let u = URL(string: UIApplication.openSettingsURLString) { UIApplication.shared.open(u) }
                } else {
                    enableNotificationsThenSubmit()
                }
            }
        }
    }

    private var receivedScreen: some View {
        scaffold(icon: "paperplane.fill", iconColor: teal, title: "تم استلام طلبك", pulse: true) {
            Text("لحظات بيوصلك إشعار عند تفعيل حسابك.")
                .font(.callout).foregroundStyle(.secondary)
                .multilineTextAlignment(.center)
                .fixedSize(horizontal: false, vertical: true)
        } button: {
            primaryButton("إغلاق") { exit(0) }
        }
    }

    private var suspendedScreen: some View {
        scaffold(icon: "pause.circle.fill", iconColor: .orange, title: "حسابك موقوف مؤقتاً") {
            EmptyView()
        } button: {
            primaryButton(busy ? "جاري التحقق…" : "تحقق الآن", busy: busy) {
                busy = true
                Task { await activation.recheck(); busy = false }
            }
        }
    }

    private var deletedScreen: some View {
        scaffold(icon: "nosign", iconColor: .red, title: "تم إيقاف حسابك") {
            EmptyView()
        } button: {
            primaryButton("إرسال طلب جديد") {
                name = ""; error = ""; notifDenied = false
                step = .name
                activation.startNewRequest()
            }
        }
    }

    // MARK: - الهيكل الموحّد

    @ViewBuilder
    private func scaffold<C: View, B: View>(
        icon: String, iconColor: Color, title: String, pulse: Bool = false,
        @ViewBuilder content: () -> C, @ViewBuilder button: () -> B
    ) -> some View {
        VStack(spacing: 0) {
            // الشعار فوق أعلى شيء، وتحته اسم التطبيق
            VStack(spacing: 8) {
                Image("BrandLogo")
                    .resizable().scaledToFill()
                    .frame(width: 74, height: 74)
                    .clipShape(RoundedRectangle(cornerRadius: 17, style: .continuous))
                    .shadow(color: .black.opacity(0.35), radius: 10, y: 4)
                Text("AECGPT").font(.headline.weight(.bold)).foregroundStyle(.white)
            }
            .frame(height: 150)

            Spacer(minLength: 8)

            // الأيقونة — نفس المستوى في كل الشاشات
            PulsingIcon(name: icon, color: iconColor, pulse: pulse)
                .frame(height: 72)

            // العنوان — نفس المستوى
            Text(title)
                .font(.title2.weight(.bold))
                .multilineTextAlignment(.center)
                .frame(height: 40)
                .padding(.top, 10)

            // المحتوى — نفس المستوى
            content()
                .frame(maxWidth: .infinity)
                .frame(minHeight: 96, alignment: .top)
                .padding(.top, 10)

            // الزر — نفس المستوى
            button()
                .padding(.top, 6)

            Spacer(minLength: 20)
        }
    }

    private func primaryButton(_ label: String, disabled: Bool = false, busy: Bool = false,
                               action: @escaping () -> Void) -> some View {
        Button(action: action) {
            HStack(spacing: 8) {
                if busy { ProgressView().tint(.black) }
                Text(label).font(.body.weight(.semibold))
            }
            .frame(maxWidth: .infinity)
            .padding(.vertical, 14)
        }
        .background(RoundedRectangle(cornerRadius: 14).fill(teal))
        .foregroundStyle(.black)
        .opacity(disabled || busy ? 0.5 : 1)
        .disabled(disabled || busy)
    }

    // MARK: - منطق الإشعارات + إرسال الطلب

    private func enableNotificationsThenSubmit() {
        busy = true
        error = ""
        Task {
            let granted = await PushManager.shared.requestPermission()
            if !granted {
                // قد يكون رفض سابقًا: نتحقق من الحالة الفعلية
                let ok = await PushManager.shared.isAuthorized()
                if !ok { notifDenied = true; busy = false; return }
            }
            do {
                try await activation.submitRequest(name: name)
                // أعد تسجيل التوكن الآن بعد أن صار للطلب معرّف، فيُربط التوكن بالصديق
                _ = await PushManager.shared.isAuthorized()
            } catch {
                self.error = error.localizedDescription
            }
            busy = false
        }
    }
}

/// أيقونة دائرية مع نبض اختياري (لشاشة "تم استلام طلبك")
struct PulsingIcon: View {
    let name: String
    let color: Color
    var pulse: Bool = false
    @State private var animate = false

    var body: some View {
        Image(systemName: name)
            .font(.system(size: 54, weight: .regular))
            .foregroundStyle(color)
            .scaleEffect(pulse && animate ? 1.12 : 1.0)
            .opacity(pulse && animate ? 0.75 : 1.0)
            .animation(pulse ? .easeInOut(duration: 1.1).repeatForever(autoreverses: true) : .default,
                       value: animate)
            .onAppear { if pulse { animate = true } }
    }
}
