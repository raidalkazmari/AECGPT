import SwiftUI

/// القراءة التلقائية: النص ينزل لحاله بسرعة ثابتة.
/// - السرعة بالتاج (تنحفظ آخر سرعة)، وتطلع لحظة على الشاشة مثل ×1.5
/// - ضغطة على الشاشة توقف، وضغطة ثانية تكمل
/// - تنزل يدك (الشاشة تتعتّم): يكمل ينزل
/// - تطفى الشاشة: يوقف، ولما ترفع يدك يكمل من نفس المكان بالضبط
/// - يوقف لحاله في آخر الرد
/// - بدون أي هزة
struct AutoReadView: View {
    let messages: [ChatMessage]
    let imagesVersion: Int
    let failed: [String: String]

    @Environment(\.dismiss) private var dismiss
    @Environment(\.scenePhase) private var scenePhase
    @Environment(\.chatTextSize) private var textSize
    @AppStorage("autoReadSpeed") private var speed: Double = 1.0

    @State private var offset: CGFloat = 0
    @State private var contentHeight: CGFloat = 0
    @State private var viewport: CGFloat = 0
    @State private var running = true
    @State private var finished = false
    @State private var showSpeed = false
    /// وقت آخر خطوة: الحركة تنحسب من الوقت الفعلي، فتكمل حتى لو الساعة بطّأت التحديث والشاشة خافتة
    @State private var lastTick: Date?
    @State private var speedTask: Task<Void, Never>?

    private static let fps: Double = 30
    private let tick = Timer.publish(every: 1.0 / AutoReadView.fps, on: .main, in: .common).autoconnect()

    /// الشاشة طافية (التطبيق في الخلفية)
    private var asleep: Bool { scenePhase == .background }
    private var maxOffset: CGFloat { max(0, contentHeight - viewport) }

    var body: some View {
        GeometryReader { geo in
            ZStack(alignment: .top) {
                VStack(alignment: .leading, spacing: 12) {
                    ForEach(messages) { message in
                        MessageRow(message: message, imagesVersion: imagesVersion, failed: failed)
                    }
                }
                // الضغطة هنا توقف وتكمل، فما تفتح الصور والكود
                .environment(\.allowZoom, false)
                .padding(.horizontal, 2)
                // مسافة بعد آخر الرد، عشان آخر سطر يوصل لنص الشاشة قبل ما يوقف
                .padding(.bottom, geo.size.height * 0.4)
                .fixedSize(horizontal: false, vertical: true)
                .background(GeometryReader { inner in
                    Color.clear.preference(key: AutoReadHeightKey.self, value: inner.size.height)
                })
                .offset(y: -offset)
                .frame(width: geo.size.width, height: geo.size.height, alignment: .top)
                .clipped()

                overlays
                    .frame(width: geo.size.width, height: geo.size.height)
            }
            .onAppear { viewport = geo.size.height }
            .onChange(of: geo.size.height) { viewport = $0 }
        }
        .onPreferenceChange(AutoReadHeightKey.self) { contentHeight = $0 }
        .contentShape(Rectangle())
        .onTapGesture { tapped() }
        .focusable(true)
        .digitalCrownRotation($speed, from: 0.5, through: 3.0, by: 0.25,
                              sensitivity: .low, isContinuous: false, isHapticFeedbackEnabled: false)
        .onChange(of: speed) { _ in flashSpeed() }
        .onReceive(tick) { _ in step() }
        .onChange(of: asleep) { _ in lastTick = nil }
        .onDisappear { speedTask?.cancel() }
        .toolbar {
            ToolbarItem(placement: .cancellationAction) {
                Button("إغلاق") { dismiss() }
            }
        }
    }

    // MARK: - الطبقات فوق النص

    @ViewBuilder
    private var overlays: some View {
        ZStack {
            if !running && !finished {
                Image(systemName: "pause.fill")
                    .font(.system(size: 18, weight: .bold))
                    .foregroundStyle(.white)
                    .frame(width: 50, height: 50)
                    .background(Circle().fill(Color.black.opacity(0.65)))
                    .overlay(Circle().stroke(WatchTheme.tileStroke, lineWidth: 1))
                    .accessibilityLabel("موقوف")
            }

            if showSpeed {
                Text("×" + speedText)
                    .font(WatchTheme.sansBold(14))
                    .foregroundStyle(WatchTheme.mint)
                    .padding(.horizontal, 12)
                    .frame(height: 26)
                    .background(Capsule().fill(WatchTheme.tile))
                    .overlay(Capsule().stroke(WatchTheme.mint.opacity(0.4), lineWidth: 0.5))
                    .frame(maxHeight: .infinity, alignment: .top)
                    .transition(.opacity)
            }

            if finished {
                Button {
                    restart()
                } label: {
                    Label("للأعلى", systemImage: "arrow.up.to.line")
                        .font(WatchTheme.sansBold(12))
                }
                .buttonStyle(TileButtonStyle())
                .frame(maxHeight: .infinity, alignment: .bottom)
            }
        }
    }

    // MARK: - المنطق

    private var speedText: String {
        speed == speed.rounded() ? String(Int(speed)) : String(format: "%g", speed)
    }

    private func step() {
        let now = Date()
        defer { lastTick = now }
        guard running, !finished, !asleep, contentHeight > 0, let last = lastTick else { return }
        // أقصى خطوة ١.٥ ثانية: بعد ما تطفى الشاشة يكمل من نفس المكان بدون قفزة
        let elapsed = min(1.5, now.timeIntervalSince(last))
        let pointsPerSecond = 16 * CGFloat(speed) * (textSize / 14)
        offset = min(maxOffset, offset + pointsPerSecond * CGFloat(elapsed))
        if offset >= maxOffset {
            finished = true
            running = false
        }
    }

    private func tapped() {
        guard !finished else { return }
        running.toggle()
    }

    private func restart() {
        offset = 0
        finished = false
        running = true
    }

    private func flashSpeed() {
        withAnimation(.easeOut(duration: 0.15)) { showSpeed = true }
        speedTask?.cancel()
        speedTask = Task { @MainActor in
            try? await Task.sleep(nanoseconds: 1_200_000_000)
            if Task.isCancelled { return }
            withAnimation(.easeIn(duration: 0.3)) { showSpeed = false }
        }
    }
}

private struct AutoReadHeightKey: PreferenceKey {
    static var defaultValue: CGFloat = 0
    static func reduce(value: inout CGFloat, nextValue: () -> CGFloat) { value = max(value, nextValue()) }
}
