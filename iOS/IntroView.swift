import SwiftUI

/// شاشة البداية/التنبيه (مقترح ٢): الشعار داخل المدارات وتحته AboFahad،
/// وبطاقة التنبيه الذهبية في النص بين الاسم وزر الإغلاق.
struct IntroView: View {
    var onClose: () -> Void

    var body: some View {
        ZStack {
            Theme.bg.ignoresSafeArea()
            ContourBackground().ignoresSafeArea()

            VStack(spacing: 0) {
                VStack(spacing: 6) {
                    OrbitView(size: 250, accent: Theme.mint) {
                        Image("BrandLogo")
                            .resizable().scaledToFill()
                            .frame(width: 116, height: 116)
                            .clipShape(RoundedRectangle(cornerRadius: 34, style: .continuous))
                            .overlay(RoundedRectangle(cornerRadius: 34, style: .continuous).stroke(.white.opacity(0.12), lineWidth: 1))
                            .shadow(color: .black.opacity(0.55), radius: 25, y: 24)
                    }
                    Image("Wordmark")
                        .resizable().scaledToFit()
                        .frame(height: 30)
                        .accessibilityLabel("AboFahad")
                        .padding(.top, 8)
                }
                .padding(.top, 16)

                Spacer(minLength: 16)

                alertCard
                    .padding(.horizontal, 16)

                Spacer(minLength: 16)

                Button("إغلاق", action: onClose)
                    .buttonStyle(PrimaryButtonStyle())
                    .padding(.horizontal, 22)
                    .padding(.bottom, 6)
            }
        }
        .environment(\.layoutDirection, .rightToLeft)
        .preferredColorScheme(.dark)
    }

    private var alertCard: some View {
        VStack(spacing: 0) {
            VStack(spacing: 8) {
                RoundedRectangle(cornerRadius: 14, style: .continuous)
                    .fill(Theme.gold.opacity(0.14))
                    .frame(width: 44, height: 44)
                    .overlay(Image(systemName: "exclamationmark.triangle")
                        .font(.system(size: 22, weight: .semibold))
                        .foregroundStyle(Theme.gold))
                Text("تنبيه")
                    .font(Theme.display(24))
                    .foregroundStyle(Theme.gold)
            }

            Text("سجّل دخولك إلى ChatGPT هنا أولاً ليعمل التطبيق على الساعة")
                .font(Theme.sans(15.5, .bold))
                .foregroundStyle(Theme.text)
                .multilineTextAlignment(.center)
                .lineSpacing(3)
                .fixedSize(horizontal: false, vertical: true)
                .padding(.top, 12)
            Text("بعد ذلك يمكنك الاستمرار في استخدام تطبيق ChatGPT الأصلي")
                .font(Theme.sans(15.5, .bold))
                .foregroundStyle(Theme.text)
                .multilineTextAlignment(.center)
                .lineSpacing(3)
                .fixedSize(horizontal: false, vertical: true)
                .padding(.top, 6)

            Rectangle()
                .fill(Theme.gold.opacity(0.18))
                .frame(height: 1)
                .padding(.top, 12)

            // سطر واحد: يصغر الخط شوي لو ضاق العرض
            Text("لا تحذف تطبيق AboFahad فهو الذي ينقل المحادثات إلى الساعة")
                .font(Theme.sans(13.5, .bold))
                .foregroundStyle(Color(hex: 0xC7AE83))
                .lineLimit(1)
                .minimumScaleFactor(0.7)
                .padding(.top, 12)
        }
        .padding(.horizontal, 12)
        .padding(.top, 18)
        .padding(.bottom, 16)
        .frame(maxWidth: .infinity)
        .background(
            RoundedRectangle(cornerRadius: 26, style: .continuous)
                .fill(LinearGradient(colors: [Theme.gold.opacity(0.12), Theme.gold.opacity(0.04)],
                                     startPoint: .top, endPoint: .bottom))
        )
        .overlay(RoundedRectangle(cornerRadius: 26, style: .continuous).stroke(Theme.gold.opacity(0.28), lineWidth: 1))
    }
}
