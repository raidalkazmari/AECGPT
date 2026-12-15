import SwiftUI

/// شاشة البداية/التنبيه — تظهر أول ما يُفتح التطبيق: الشعار فوق، الاسم تحته،
/// وتنبيه موسّط، وزر إغلاق.
struct IntroView: View {
    var onClose: () -> Void

    private let teal = Color(red: 0.18, green: 0.77, blue: 0.71)
    private let gold = Color(red: 0.80, green: 0.65, blue: 0.31)
    private let bg = Color(red: 0.027, green: 0.055, blue: 0.078)

    var body: some View {
        ZStack {
            LinearGradient(colors: [Color(red: 0.02, green: 0.035, blue: 0.051), bg],
                           startPoint: .top, endPoint: .bottom)
                .ignoresSafeArea()
            RadialGradient(colors: [teal.opacity(0.16), .clear], center: .init(x: 0.5, y: 0.3),
                           startRadius: 2, endRadius: 520)
                .ignoresSafeArea()

            VStack(spacing: 0) {
                Spacer()
                Image("BrandLogo")
                    .resizable().scaledToFill()
                    .frame(width: 128, height: 128)
                    .clipShape(RoundedRectangle(cornerRadius: 30, style: .continuous))
                    .shadow(color: .black.opacity(0.45), radius: 16, y: 8)
                Text("AECGPT")
                    .font(.system(size: 46, weight: .heavy))
                    .foregroundStyle(.white)
                    .padding(.top, 18)

                Spacer()

                VStack(spacing: 12) {
                    Image(systemName: "exclamationmark.triangle.fill")
                        .font(.system(size: 30))
                        .foregroundStyle(gold)
                    Text("تنبيه")
                        .font(.system(size: 22, weight: .heavy))
                        .foregroundStyle(gold)
                    VStack(spacing: 8) {
                        Text("سجّل دخولك هنا أول شيء عشان يشتغل التطبيق بالساعة")
                        Text("بعدها تقدر تستخدم ChatGPT الأصلي")
                        Text("بس لا تحذف AECGPT هو اللي يوصّل المحادثات للساعة")
                            .foregroundStyle(.secondary)
                    }
                    .font(.system(size: 17, weight: .semibold))
                    .foregroundStyle(Color(white: 0.92))
                    .multilineTextAlignment(.center)
                    .minimumScaleFactor(0.7)
                    .lineLimit(1)
                }
                .padding(.horizontal, 28)

                Button(action: onClose) {
                    Text("إغلاق")
                        .font(.system(size: 20, weight: .bold))
                        .foregroundStyle(Color(red: 0.016, green: 0.133, blue: 0.122))
                        .frame(maxWidth: .infinity)
                        .padding(.vertical, 16)
                        .background(
                            RoundedRectangle(cornerRadius: 16)
                                .fill(LinearGradient(colors: [teal, Color(red: 0.14, green: 0.66, blue: 0.61)],
                                                     startPoint: .topLeading, endPoint: .bottomTrailing))
                        )
                }
                .padding(.horizontal, 40)
                .padding(.top, 34)

                Spacer().frame(height: 40)
            }
        }
        .environment(\.layoutDirection, .rightToLeft)
        .preferredColorScheme(.dark)
    }
}
