import SwiftUI

/// هوية مقترح ٢: خلفية داكنة، نعناعي، عناوين بخط ثمانية Serif، ورسمة المدارات.
enum Theme {
    static let bg = Color(hex: 0x07100F)
    static let text = Color(hex: 0xEEF5F2)
    static let muted = Color(hex: 0x93A8A3)
    static let mint = Color(hex: 0x5FE0C0)
    static let amber = Color(hex: 0xF4B860)
    static let red = Color(hex: 0xFF8A8F)
    static let gold = Color(hex: 0xE2B76E)
    static let fieldBg = Color(hex: 0x0E1B19)
    static let fieldStroke = Color(hex: 0x22403A)
    static let buttonText = Color(hex: 0x04261F)

    /// العناوين: ثمانية Serif Display (حجم ثابت عشان ما يخرب التصميم)
    static func display(_ size: CGFloat) -> Font {
        .custom("thmanyahserifdisplay-Black", fixedSize: size)
    }

    /// النصوص: ثمانية Sans
    static func sans(_ size: CGFloat, _ weight: SansWeight = .regular) -> Font {
        .custom(weight.rawValue, fixedSize: size)
    }

    enum SansWeight: String {
        case regular = "thmanyahsans-Regular"
        case bold = "thmanyahsans-Bold"
        case black = "thmanyahsans-Black"
    }
}

extension Color {
    init(hex: UInt32, opacity: Double = 1) {
        self.init(.sRGB,
                  red: Double((hex >> 16) & 0xFF) / 255,
                  green: Double((hex >> 8) & 0xFF) / 255,
                  blue: Double(hex & 0xFF) / 255,
                  opacity: opacity)
    }
}

/// خطوط كنتور زخرفية خفيفة أعلى الشاشة
struct ContourBackground: View {
    var body: some View {
        Canvas { context, size in
            let sx = size.width / 390
            for i in 0..<14 {
                let f = CGFloat(i)
                var path = Path()
                path.move(to: CGPoint(x: (-40 + f * 14) * sx, y: -10))
                path.addCurve(to: CGPoint(x: 430 * sx, y: 150 + f * 13),
                              control1: CGPoint(x: (60 + f * 10) * sx, y: 80 + f * 9),
                              control2: CGPoint(x: (180 + f * 6) * sx, y: 40 + f * 12))
                context.stroke(path, with: .color(Theme.mint.opacity(0.05 + 0.012 * Double(i % 4))), lineWidth: 1)
            }
        }
        .frame(height: 300)
        .frame(maxHeight: .infinity, alignment: .top)
        .opacity(0.55)
        .allowsHitTesting(false)
    }
}

/// المدارات: ثلاث حلقات حول المحتوى، وتوهّج خفيف، ونقاط تدور حولها
struct OrbitView<Center: View>: View {
    var size: CGFloat = 320
    var accent: Color
    @ViewBuilder var center: () -> Center

    var body: some View {
        let c = size / 2
        ZStack {
            Circle()
                .fill(RadialGradient(colors: [accent.opacity(0.16), accent.opacity(0)],
                                     center: .center, startRadius: 0, endRadius: c + 40))
                .frame(width: size + 80, height: size + 80)
            Circle()
                .stroke(accent.opacity(0.10), style: StrokeStyle(lineWidth: 1, dash: [2, 6]))
                .frame(width: size - 4, height: size - 4)
            Circle()
                .stroke(accent.opacity(0.16), lineWidth: 1)
                .frame(width: size * 0.74, height: size * 0.74)
            Circle()
                .fill(accent.opacity(0.05))
                .overlay(Circle().stroke(accent.opacity(0.24), lineWidth: 1))
                .frame(width: size * 0.5, height: size * 0.5)
            Circle().fill(accent)
                .frame(width: 10, height: 10)
                .offset(x: c * 0.74 * 0.71, y: -c * 0.74 * 0.71)
            Circle().fill(accent.opacity(0.6))
                .frame(width: 6, height: 6)
                .offset(x: -(c - 6), y: 18)
            Circle().fill(Theme.gold)
                .frame(width: 5, height: 5)
                .offset(x: -c * 0.5 * 0.6, y: c * 0.5 * 0.8)
            center()
        }
        .frame(width: size, height: size)
        .accessibilityHidden(true)
    }
}

/// مربع الأيقونة في نص المدارات
struct IconTile: View {
    let systemName: String
    var accent: Color = Theme.mint
    var size: CGFloat = 96

    var body: some View {
        RoundedRectangle(cornerRadius: size * 0.31, style: .continuous)
            .fill(LinearGradient(colors: [accent.opacity(0.22), accent.opacity(0.06)],
                                 startPoint: .topLeading, endPoint: .bottomTrailing))
            .overlay(RoundedRectangle(cornerRadius: size * 0.31, style: .continuous)
                .stroke(accent.opacity(0.42), lineWidth: 1))
            .frame(width: size, height: size)
            .shadow(color: .black.opacity(0.45), radius: 20, y: 20)
            .overlay(Image(systemName: systemName)
                .font(.system(size: size * 0.42, weight: .regular))
                .foregroundStyle(accent))
    }
}

/// الشعار الصغير واسم التطبيق أعلى الشاشة
struct BrandHeader: View {
    var body: some View {
        HStack(spacing: 10) {
            Image("BrandLogo")
                .resizable().scaledToFill()
                .frame(width: 34, height: 34)
                .clipShape(RoundedRectangle(cornerRadius: 10, style: .continuous))
                .overlay(RoundedRectangle(cornerRadius: 10, style: .continuous).stroke(.white.opacity(0.10), lineWidth: 1))
            Image("Wordmark")
                .resizable().scaledToFit()
                .frame(height: 13)
                .opacity(0.9)
                .accessibilityLabel("AboFahad")
        }
    }
}

/// الزر الأساسي: نعناعي متدرج بحواف دائرية
struct PrimaryButtonStyle: ButtonStyle {
    func makeBody(configuration: Configuration) -> some View {
        configuration.label
            .font(Theme.sans(18, .bold))
            .foregroundStyle(Theme.buttonText)
            .frame(maxWidth: .infinity)
            .frame(height: 58)
            .background(
                RoundedRectangle(cornerRadius: 20, style: .continuous)
                    .fill(LinearGradient(colors: [Color(hex: 0x74E8CB), Color(hex: 0x4FD3B2)],
                                         startPoint: .top, endPoint: .bottom))
            )
            .overlay(
                RoundedRectangle(cornerRadius: 20, style: .continuous)
                    .stroke(.white.opacity(0.25), lineWidth: 1)
                    .mask(LinearGradient(colors: [.white, .clear], startPoint: .top, endPoint: .center))
            )
            .shadow(color: Color(hex: 0x4FD3B2).opacity(0.28), radius: 17, y: 14)
            .opacity(configuration.isPressed ? 0.85 : 1)
            .contentShape(RoundedRectangle(cornerRadius: 20, style: .continuous))
    }
}
