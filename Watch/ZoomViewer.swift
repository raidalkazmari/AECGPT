import SwiftUI

/// هل الضغط على صورة أو كود يفتح العارض؟ (نطفيه في القراءة التلقائية: الضغطة هناك توقف وتكمل)
private struct AllowZoomKey: EnvironmentKey {
    static let defaultValue = true
}

extension EnvironmentValues {
    var allowZoom: Bool {
        get { self[AllowZoomKey.self] }
        set { self[AllowZoomKey.self] = newValue }
    }
}

/// عارض بشاشة كاملة: يبدأ على قد عرض الشاشة، التاج يكبّر ويصغّر، السحب يتنقل،
/// ضغطتين ترجع للحجم الأصلي، و"إغلاق" يرجع للمحادثة.
struct ZoomViewer<Content: View>: View {
    @Environment(\.dismiss) private var dismiss
    @State private var zoom: Double = 1
    @State private var offset: CGSize = .zero
    @State private var dragStart: CGSize = .zero
    @State private var contentSize: CGSize = .zero
    private let content: Content

    init(@ViewBuilder content: () -> Content) {
        self.content = content()
    }

    var body: some View {
        GeometryReader { geo in
            // يبدأ على قد عرض الشاشة لو كان المحتوى أعرض منها
            let fit = contentSize.width > 0 ? min(1, geo.size.width / contentSize.width) : 1
            content
                .background(GeometryReader { inner in
                    Color.clear.preference(key: ZoomContentSizeKey.self, value: inner.size)
                })
                .scaleEffect(fit * zoom)
                .offset(offset)
                .frame(width: geo.size.width, height: geo.size.height)
                .clipped()
                .contentShape(Rectangle())
                .gesture(
                    DragGesture()
                        .onChanged { value in
                            offset = CGSize(width: dragStart.width + value.translation.width,
                                            height: dragStart.height + value.translation.height)
                        }
                        .onEnded { _ in dragStart = offset }
                )
                .onTapGesture(count: 2) { reset() }
        }
        .onPreferenceChange(ZoomContentSizeKey.self) { contentSize = $0 }
        .focusable(true)
        .digitalCrownRotation($zoom, from: 1, through: 5, by: 0.1,
                              sensitivity: .medium, isContinuous: false, isHapticFeedbackEnabled: false)
        .onChange(of: zoom) { value in
            if value <= 1.01 { offset = .zero; dragStart = .zero }
        }
        .toolbar {
            ToolbarItem(placement: .cancellationAction) {
                Button("إغلاق") { dismiss() }
            }
        }
    }

    private func reset() {
        withAnimation(.easeOut(duration: 0.2)) {
            zoom = 1
            offset = .zero
            dragStart = .zero
        }
    }
}

private struct ZoomContentSizeKey: PreferenceKey {
    static var defaultValue: CGSize = .zero
    static func reduce(value: inout CGSize, nextValue: () -> CGSize) {
        let next = nextValue()
        value = CGSize(width: max(value.width, next.width), height: max(value.height, next.height))
    }
}
