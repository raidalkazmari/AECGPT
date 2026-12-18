import SwiftUI

/// هوية مقترح ٢ على الساعة
enum WatchTheme {
    static let mint = Color(hex: 0x5FE0C0)
    static let amber = Color(hex: 0xF4B860)
    static let red = Color(hex: 0xFF8A8F)
    static let gold = Color(hex: 0xE2B76E)
    static let tile = Color(hex: 0x15201E)
    static let tileStroke = Color(hex: 0x22302D)
    static let row = Color(hex: 0x111A19)
    static let rowStroke = Color(hex: 0x1E2B29)
    static let muted = Color(hex: 0xA9BDB8)

    static func display(_ size: CGFloat) -> Font { .custom("thmanyahserifdisplay-Black", fixedSize: size) }
    static func sansBold(_ size: CGFloat) -> Font { .custom("thmanyahsans-Bold", fixedSize: size) }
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

/// زر مربع بحواف دائرية — نفس الشكل لكل أزرار المحادثة (التحكم، للأعلى)
struct TileButtonStyle: ButtonStyle {
    var accent = false
    var height: CGFloat = 31

    func makeBody(configuration: Configuration) -> some View {
        configuration.label
            .foregroundStyle(accent ? WatchTheme.mint : .white)
            .frame(maxWidth: .infinity)
            .frame(height: height)
            .background(
                RoundedRectangle(cornerRadius: 11, style: .continuous)
                    .fill(accent
                          ? AnyShapeStyle(LinearGradient(colors: [WatchTheme.mint.opacity(0.24), WatchTheme.mint.opacity(0.08)],
                                                         startPoint: .topLeading, endPoint: .bottomTrailing))
                          : AnyShapeStyle(WatchTheme.tile))
            )
            .overlay(RoundedRectangle(cornerRadius: 11, style: .continuous)
                .stroke(accent ? WatchTheme.mint.opacity(0.4) : WatchTheme.tileStroke, lineWidth: 0.5))
            .opacity(configuration.isPressed ? 0.7 : 1)
            .contentShape(RoundedRectangle(cornerRadius: 11, style: .continuous))
    }
}

/// المدارات حول المحتوى (القفل، الانتظار، غير متصل)
struct WatchOrbit<Center: View>: View {
    var size: CGFloat = 105
    var accent: Color = WatchTheme.mint
    @ViewBuilder var center: () -> Center

    var body: some View {
        let c = size / 2
        ZStack {
            Circle()
                .fill(RadialGradient(colors: [accent.opacity(0.16), accent.opacity(0)],
                                     center: .center, startRadius: 0, endRadius: c + 15))
                .frame(width: size + 30, height: size + 30)
            Circle()
                .stroke(accent.opacity(0.12), style: StrokeStyle(lineWidth: 0.75, dash: [1, 3.5]))
                .frame(width: size - 2, height: size - 2)
            Circle()
                .stroke(accent.opacity(0.2), lineWidth: 0.75)
                .frame(width: size * 0.72, height: size * 0.72)
            Circle().fill(accent)
                .frame(width: 6, height: 6)
                .offset(x: c * 0.72 * 0.71, y: -c * 0.72 * 0.71)
            Circle().fill(WatchTheme.gold)
                .frame(width: 3.5, height: 3.5)
                .offset(x: -c * 0.6, y: c * 0.55)
            center()
        }
        .frame(width: size, height: size)
    }
}

/// مربع الأيقونة داخل المدارات
struct WatchIconTile: View {
    let systemName: String
    var accent: Color = WatchTheme.mint
    var size: CGFloat = 46

    var body: some View {
        RoundedRectangle(cornerRadius: size * 0.32, style: .continuous)
            .fill(LinearGradient(colors: [accent.opacity(0.24), accent.opacity(0.07)],
                                 startPoint: .topLeading, endPoint: .bottomTrailing))
            .overlay(RoundedRectangle(cornerRadius: size * 0.32, style: .continuous).stroke(accent.opacity(0.42), lineWidth: 0.5))
            .frame(width: size, height: size)
            .overlay(Image(systemName: systemName)
                .font(.system(size: size * 0.46))
                .foregroundStyle(accent))
    }
}
