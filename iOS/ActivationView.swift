import SwiftUI

/// شاشات ما قبل الدخول (مقترح ٢): الشعار واسم التطبيق صغار فوق، المدارات حول أيقونة الحالة،
/// والعنوان والوصف في النص بين الأيقونة والزر بمسافتين متساويتين.
struct ActivationView: View {
    @ObservedObject var activation = Activation.shared
    @State private var step: Step = .name
    @State private var name = ""
    @State private var error = ""
    @State private var busy = false
    @State private var notifDenied = false
    @FocusState private var focused: Bool

    enum Step { case name, notifications }

    /// قطر المدارات، والمسافة من أعلى المدارات لأسفل مربع الأيقونة
    private let orbitSize: CGFloat = 320
    private let tileSize: CGFloat = 96
    private var orbitVisibleHeight: CGFloat { orbitSize / 2 + tileSize / 2 }

    var body: some View {
        ZStack {
            Theme.bg.ignoresSafeArea()
            ContourBackground().ignoresSafeArea()
            content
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
        VStack(spacing: 0) {
            top(icon: "person", accent: Theme.mint)
            // العنوان بنفس ارتفاع عناوين الشاشات الثانية، والحقل في النص بينه وبين الزر
            GeometryReader { geo in
                VStack(spacing: 0) {
                    Spacer().frame(height: max(12, (geo.size.height - 119) / 2))
                    Text("أدخل بريدك الإلكتروني لحساب Apple")
                        .font(Theme.display(27))
                        .foregroundStyle(Theme.text)
                        .lineLimit(1)
                        .minimumScaleFactor(0.6)
                        .frame(maxWidth: .infinity)
                    Spacer(minLength: 12)
                    VStack(spacing: 10) {
                        nameField
                        errorText
                    }
                    Spacer(minLength: 12)
                }
                .padding(.horizontal, 24)
            }
            bottomButton("إرسال الطلب", disabled: name.trimmingCharacters(in: .whitespaces).isEmpty) {
                focused = false
                // نفس البريد اللي كتبه في الموقع
                let e = name.trimmingCharacters(in: .whitespacesAndNewlines)
                guard e.range(of: #"^[^@\s]+@[^@\s]+\.[^@\s]+$"#, options: .regularExpression) != nil else {
                    error = "يرجى كتابة بريد إلكتروني صحيح"
                    return
                }
                error = ""
                step = .notifications
            }
        }
    }

    private var nameField: some View {
        TextField("name@icloud.com", text: $name)
            .accessibilityLabel("البريد الإلكتروني لحساب Apple")
            .multilineTextAlignment(.center)
            .keyboardType(.emailAddress)
            .textContentType(.emailAddress)
            .textInputAutocapitalization(.never)
            .autocorrectionDisabled()
            .environment(\.layoutDirection, .leftToRight)
            .focused($focused)
            .font(Theme.sans(19, .bold))
            .foregroundStyle(Theme.text)
            .tint(Theme.mint)
            .frame(height: 60)
            .background(RoundedRectangle(cornerRadius: 20, style: .continuous).fill(Theme.fieldBg))
            .overlay(RoundedRectangle(cornerRadius: 20, style: .continuous)
                .stroke(focused ? Theme.mint : Theme.fieldStroke, lineWidth: focused ? 1.5 : 1))
            .background(RoundedRectangle(cornerRadius: 26, style: .continuous)
                .fill(Theme.mint.opacity(focused ? 0.10 : 0))
                .padding(-6))
    }

    private var notificationsScreen: some View {
        statusScreen(icon: notifDenied ? "bell.slash" : "bell",
                     accent: notifDenied ? Theme.amber : Theme.mint,
                     title: "فعّل الإشعارات",
                     message: notifDenied
                        ? "لازم تفعل الإشعارات عشان يوصلك التحديث."
                        : "لازم تفعّل الإشعارات عشان تستخدم التطبيق وتوصلك التنبيهات المهمة.",
                     button: notifDenied ? "فتح الإعدادات" : "تفعيل الإشعارات") {
            if notifDenied {
                if let u = URL(string: UIApplication.openSettingsURLString) { UIApplication.shared.open(u) }
            } else {
                enableNotificationsThenSubmit()
            }
        }
    }

    private var receivedScreen: some View {
        statusScreen(icon: "paperplane", accent: Theme.mint, title: "تم استلام طلبك",
                     message: "لحظات بيوصلك إشعار عند تفعيل حسابك.", button: "إغلاق") { exit(0) }
    }

    private var suspendedScreen: some View {
        statusScreen(icon: "pause.circle", accent: Theme.amber, title: "حسابك موقوف مؤقتاً",
                     message: nil, button: busy ? "جاري التحقق…" : "تحقق الآن") {
            busy = true
            Task { await activation.recheck(); busy = false }
        }
    }

    private var deletedScreen: some View {
        statusScreen(icon: "nosign", accent: Theme.red, title: "تم إيقاف حسابك",
                     message: nil, button: "إرسال طلب جديد") {
            name = ""; error = ""; notifDenied = false
            step = .name
            activation.startNewRequest()
        }
    }

    // MARK: - الهيكل الموحّد

    /// الشعار واسم التطبيق، ثم المدارات حول أيقونة الحالة
    private func top(icon: String, accent: Color) -> some View {
        VStack(spacing: 0) {
            BrandHeader().padding(.top, 8)
            OrbitView(size: orbitSize, accent: accent) {
                IconTile(systemName: icon, accent: accent, size: tileSize)
            }
            // نحسب الطول لحد أسفل مربع الأيقونة بس، والحلقات تكمل تحته
            .frame(height: orbitVisibleHeight, alignment: .top)
            .padding(.top, 44)
        }
        .zIndex(-1)
    }

    /// شاشة حالة: العنوان والوصف في النص بين الأيقونة والزر
    private func statusScreen(icon: String, accent: Color, title: String, message: String?,
                              button: String, action: @escaping () -> Void) -> some View {
        VStack(spacing: 0) {
            top(icon: icon, accent: accent)
            Spacer(minLength: 16)
            VStack(spacing: 12) {
                Text(title)
                    .font(Theme.display(38))
                    .foregroundStyle(Theme.text)
                    .multilineTextAlignment(.center)
                    .lineLimit(2)
                    .minimumScaleFactor(0.7)
                if let message {
                    Text(message)
                        .font(Theme.sans(16.5))
                        .foregroundStyle(Theme.muted)
                        .multilineTextAlignment(.center)
                        .lineSpacing(4)
                        .frame(maxWidth: 310)
                        .fixedSize(horizontal: false, vertical: true)
                }
                errorText
                // رقمك (ABF001): يطابقه صاحب التطبيق مع طلبك في اللوحة
                if activation.stage != .onboarding, !activation.userCode.isEmpty {
                    userCodeBadge
                }
            }
            .padding(.horizontal, 24)
            Spacer(minLength: 16)
            bottomButton(button, busy: busy, action: action)
        }
    }

    private var userCodeBadge: some View {
        VStack(spacing: 4) {
            Text("رقمك")
                .font(Theme.sans(13, .bold))
                .foregroundStyle(Theme.muted)
            Text(activation.userCode)
                .font(Theme.display(34))
                .foregroundStyle(Theme.mint)
                .environment(\.layoutDirection, .leftToRight)
        }
        .padding(.horizontal, 26).padding(.vertical, 10)
        .background(RoundedRectangle(cornerRadius: 22, style: .continuous).fill(Theme.mint.opacity(0.10)))
        .overlay(RoundedRectangle(cornerRadius: 22, style: .continuous).stroke(Theme.mint.opacity(0.35), lineWidth: 1))
        .padding(.top, 6)
        .accessibilityElement(children: .combine)
    }

    @ViewBuilder
    private var errorText: some View {
        if !error.isEmpty {
            Text(error)
                .font(Theme.sans(14))
                .foregroundStyle(Theme.red)
                .multilineTextAlignment(.center)
        }
    }

    private func bottomButton(_ label: String, disabled: Bool = false, busy: Bool = false,
                              action: @escaping () -> Void) -> some View {
        Button(action: action) {
            HStack(spacing: 8) {
                if busy { ProgressView().tint(Theme.buttonText) }
                Text(label)
            }
        }
        .buttonStyle(PrimaryButtonStyle())
        .opacity(disabled || busy ? 0.5 : 1)
        .disabled(disabled || busy)
        .padding(.horizontal, 24)
        .padding(.bottom, 6)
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
                try await activation.submitRequest(email: name)
                // أعد تسجيل التوكن الآن بعد أن صار للطلب معرّف، فيُربط التوكن بالصديق
                _ = await PushManager.shared.isAuthorized()
            } catch {
                self.error = error.localizedDescription
            }
            busy = false
        }
    }
}
