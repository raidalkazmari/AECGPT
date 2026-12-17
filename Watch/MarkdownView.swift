import SwiftUI

/// حجم الخط الأساسي للمحادثة (يتغير من زر Aa)
private struct ChatTextSizeKey: EnvironmentKey {
    static let defaultValue: CGFloat = 14
}

extension EnvironmentValues {
    var chatTextSize: CGFloat {
        get { self[ChatTextSizeKey.self] }
        set { self[ChatTextSizeKey.self] = newValue }
    }
}

/// يعرض نص ChatGPT المنسّق على الساعة:
/// عناوين، فقرات، قوائم (مرقمة ونقطية ومتداخلة)، كود، معادلات، اقتباس، جداول، فواصل.
/// كل كتلة تأخذ اتجاهها (عربي يمين، إنجليزي يسار) حسب نصها.
struct MarkdownView: View {
    let blocks: [MDBlock]

    init(_ text: String) {
        blocks = Markdown.parse(text)
    }

    init(blocks: [MDBlock]) {
        self.blocks = blocks
    }

    var body: some View {
        VStack(alignment: .leading, spacing: 8) {
            ForEach(Array(blocks.enumerated()), id: \.offset) { _, block in
                BlockView(block: block)
            }
        }
        .frame(maxWidth: .infinity, alignment: .leading)
    }
}

private struct BlockView: View {
    let block: MDBlock
    @Environment(\.chatTextSize) private var size
    @Environment(\.allowZoom) private var allowZoom
    /// كود أو معادلة مفتوحة بشاشة كاملة
    @State private var zoomed = false

    var body: some View {
        switch block {
        case .heading(let level, let text):
            Inline(text)
                .font(.system(size: level <= 2 ? size + 2 : size + 1, weight: level <= 2 ? .bold : .semibold))
                .padding(.top, level <= 2 ? 4 : 2)
                .directional(text)

        case .paragraph(let text):
            Inline(text)
                .font(.system(size: size))
                .directional(text)

        case .list(let items):
            VStack(alignment: .leading, spacing: 4) {
                ForEach(Array(items.enumerated()), id: \.offset) { _, item in
                    HStack(alignment: .firstTextBaseline, spacing: 4) {
                        Text(item.level == 0 ? item.marker : (item.marker == "•" ? "◦" : item.marker))
                            .font(.system(size: size))
                            .foregroundStyle(.secondary)
                            .monospacedDigit()
                        Inline(item.text)
                            .font(.system(size: size))
                            .frame(maxWidth: .infinity, alignment: .leading)
                    }
                    .padding(.leading, CGFloat(item.level) * 10)
                    .directional(item.text)
                }
            }

        case .code(let language, let text):
            VStack(alignment: .leading, spacing: 2) {
                if !language.isEmpty {
                    Text(language)
                        .font(.system(size: 11))
                        .foregroundStyle(.secondary)
                }
                FitText(text: text, size: size - 2)
            }
            .padding(6)
            .frame(maxWidth: .infinity, alignment: .leading)
            .background(RoundedRectangle(cornerRadius: 8).fill(Color.white.opacity(0.12)))
            .environment(\.layoutDirection, .leftToRight) // الكود دائمًا من اليسار
            .contentShape(Rectangle())
            .onTapGesture { if allowZoom { zoomed = true } }
            .fullScreenCover(isPresented: $zoomed) {
                NavigationStack {
                    ZoomViewer {
                        Text(text)
                            .font(.system(size: size - 2, design: .monospaced))
                            .fixedSize()
                            .padding(8)
                            .environment(\.layoutDirection, .leftToRight)
                    }
                }
            }

        case .math(let text):
            FitText(text: text, size: size - 2)
                .padding(6)
                .frame(maxWidth: .infinity, alignment: .center)
                .background(RoundedRectangle(cornerRadius: 8).fill(Color.white.opacity(0.08)))
                .environment(\.layoutDirection, .leftToRight)
                .contentShape(Rectangle())
                .onTapGesture { if allowZoom { zoomed = true } }
                .fullScreenCover(isPresented: $zoomed) {
                    NavigationStack {
                        ZoomViewer {
                            Text(text)
                                .font(.system(size: size - 2, design: .monospaced))
                                .fixedSize()
                                .padding(8)
                        }
                    }
                }

        case .quote(let text):
            HStack(spacing: 6) {
                RoundedRectangle(cornerRadius: 1)
                    .fill(Color.secondary)
                    .frame(width: 3)
                Inline(text)
                    .font(.system(size: size))
                    .foregroundStyle(.secondary)
                    .frame(maxWidth: .infinity, alignment: .leading)
            }
            .fixedSize(horizontal: false, vertical: true)
            .directional(text)

        case .table(let header, let rows):
            TableView(header: header, rows: rows)

        case .rule:
            Divider().padding(.vertical, 2)
        }
    }
}

/// جدول حقيقي مثل ChatGPT: صف العناوين فوق، خطوط بين الخانات، والنص يلتف داخل الخانة.
/// الأعمدة متساوية وتدخل في عرض الساعة، والضغطة تفتحه بشاشة كاملة مع تكبير.
private struct TableView: View {
    let header: [String]
    let rows: [[String]]
    @Environment(\.chatTextSize) private var size
    @Environment(\.allowZoom) private var allowZoom
    @State private var zoomed = false

    private var rtl: Bool { (header + rows.flatMap { $0 }).joined(separator: " ").prefersRightToLeft }

    var body: some View {
        TableGrid(header: header, rows: rows, size: size - 2)
            .environment(\.layoutDirection, rtl ? .rightToLeft : .leftToRight)
            .contentShape(Rectangle())
            .onTapGesture { if allowZoom { zoomed = true } }
            .fullScreenCover(isPresented: $zoomed) {
                NavigationStack {
                    ZoomViewer {
                        // بالشاشة الكاملة: كل عمود أعرض، فالكلام يطلع أوضح
                        TableGrid(header: header, rows: rows, size: size - 1)
                            .frame(width: CGFloat(max(header.count, rows.map(\.count).max() ?? 1)) * 110)
                            .padding(6)
                            .environment(\.layoutDirection, rtl ? .rightToLeft : .leftToRight)
                    }
                }
            }
    }
}

private struct TableGrid: View {
    let header: [String]
    let rows: [[String]]
    let size: CGFloat

    private var columns: Int { max(header.count, rows.map(\.count).max() ?? 0) }
    private let line = Color.white.opacity(0.16)

    var body: some View {
        VStack(spacing: 0) {
            if header.contains(where: { !$0.trimmingCharacters(in: .whitespaces).isEmpty }) {
                row(header, head: true)
            }
            ForEach(Array(rows.enumerated()), id: \.offset) { _, r in
                row(r, head: false)
            }
        }
        .clipShape(RoundedRectangle(cornerRadius: 8, style: .continuous))
        .overlay(RoundedRectangle(cornerRadius: 8, style: .continuous).stroke(line, lineWidth: 0.5))
    }

    private func row(_ cells: [String], head: Bool) -> some View {
        HStack(spacing: 0) {
            ForEach(0..<columns, id: \.self) { i in
                let text = i < cells.count ? cells[i] : ""
                Inline(text)
                    .font(.system(size: size, weight: head || i == 0 ? .bold : .regular))
                    .foregroundStyle(head || i == 0 ? Color.white : Color.white.opacity(0.82))
                    .padding(.horizontal, 4)
                    .padding(.vertical, 4)
                    .frame(maxWidth: .infinity, maxHeight: .infinity, alignment: .topLeading)
                    .background(head ? WatchTheme.tile : Color.clear)
                    .overlay(alignment: .leading) {
                        if i > 0 { Rectangle().fill(line).frame(width: 0.5) }
                    }
            }
        }
        // كل خانات الصف بنفس الارتفاع
        .fixedSize(horizontal: false, vertical: true)
        .overlay(alignment: .top) {
            if !head { Rectangle().fill(line).frame(height: 0.5) }
        }
    }
}

/// نص كود: يصغر الخط لحاله لين يدخل السطر كامل في عرض الساعة،
/// ولو ما دخل حتى بأصغر خط يلتف السطر (والضغطة تفتحه بشاشة كاملة)
private struct FitText: View {
    let text: String
    let size: CGFloat

    var body: some View {
        ViewThatFits(in: .horizontal) {
            line(size)
            line(size * 0.85)
            line(size * 0.72)
            line(max(7, size * 0.6))
            Text(text)
                .font(.system(size: max(7, size * 0.6), design: .monospaced))
                .fixedSize(horizontal: false, vertical: true)
        }
    }

    private func line(_ s: CGFloat) -> some View {
        Text(text)
            .font(.system(size: s, design: .monospaced))
            .fixedSize(horizontal: true, vertical: true)
    }
}

/// سطر بتنسيق داخلي: **عريض**، *مائل*، `كود`، روابط
private struct Inline: View {
    let text: String
    init(_ text: String) { self.text = text }

    var body: some View {
        Text(Self.attributed(text))
            .multilineTextAlignment(.leading)
            .fixedSize(horizontal: false, vertical: true)
    }

    static func attributed(_ text: String) -> AttributedString {
        let options = AttributedString.MarkdownParsingOptions(
            interpretedSyntax: .inlineOnlyPreservingWhitespace,
            failurePolicy: .returnPartiallyParsedIfPossible)
        return (try? AttributedString(markdown: text, options: options)) ?? AttributedString(text)
    }
}

private extension View {
    /// اتجاه الكتلة حسب لغة نصها
    func directional(_ text: String) -> some View {
        frame(maxWidth: .infinity, alignment: .leading)
            .environment(\.layoutDirection, text.prefersRightToLeft ? .rightToLeft : .leftToRight)
    }
}
