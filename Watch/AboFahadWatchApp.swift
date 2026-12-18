import SwiftUI

@main
struct AboFahadWatchApp: App {
    @StateObject private var store = WatchStore()

    var body: some Scene {
        WindowGroup {
            ChatView()
                .environmentObject(store)
        }
    }
}

// MARK: - المحادثة

struct ChatView: View {
    @EnvironmentObject private var store: WatchStore
    @Environment(\.scenePhase) private var scenePhase

    /// حجم الخط (يتغير من زر Aa ويبقى محفوظ)
    @AppStorage("chatTextSize") private var textSize: Double = 14
    private let sizes: [Double] = [12, 14, 16, 18]
    /// القراءة التلقائية (النزول التلقائي)
    @State private var autoReading = false

    /// تحديث تلقائي كل 20 ثانية والتطبيق ظاهر (لو تحدّثت من جهاز ثاني)
    private let refresh = Timer.publish(every: 20, on: .main, in: .common).autoconnect()

    private var messages: [ChatMessage] { store.snapshot.messages }

    /// حالة الاتصال: شارة في الوسط فوق (متصل / يكتب… / غير متصل)
    private var statusText: String {
        if !store.isConnected { return "غير متصل" }
        if store.typing { return "يكتب…" }
        return "متصل"
    }

    var body: some View {
        Group {
            if store.isLocked {
                LockedView(kind: store.lockKind)
            } else {
                NavigationStack {
                    Group {
                        if messages.isEmpty {
                            emptyState
                        } else {
                            conversation
                        }
                    }
                    .navigationTitle("")
                    .navigationBarTitleDisplayMode(.inline)
                }
            }
        }
        .environment(\.chatTextSize, CGFloat(textSize))
        .onChange(of: scenePhase) { phase in
            if phase == .active { store.requestLatest() }
        }
        .onReceive(refresh) { _ in
            if scenePhase == .active { store.requestLatest() }
        }
    }

    private var conversation: some View {
        ScrollViewReader { proxy in
            ScrollView {
                LazyVStack(alignment: .leading, spacing: 12) {
                    controls(proxy)
                        .id("top")

                    // كل الردود تطلع كاملة
                    ForEach(messages) { message in
                        MessageRow(message: message,
                                   imagesVersion: store.imagesVersion,
                                   failed: store.failedImages)
                            .id(message.id)
                    }

                    // آخر المحادثة: للأعلى يمين، وإغلاق التطبيق يسار — نفس أزرار التحكم ومحاذية لها
                    HStack(spacing: 4) {
                        Button {
                            withAnimation { proxy.scrollTo("top", anchor: .top) }
                        } label: {
                            Image(systemName: "arrow.up.to.line")
                        }
                        .buttonStyle(TileButtonStyle())
                        .accessibilityLabel("للأعلى")
                        ForEach(0..<4, id: \.self) { _ in
                            Color.clear.frame(maxWidth: .infinity, maxHeight: 1)
                        }
                        Button {
                            exit(0)
                        } label: {
                            Image(systemName: "xmark")
                        }
                        .buttonStyle(TileButtonStyle())
                        .accessibilityLabel("إغلاق التطبيق")
                    }
                    .font(.system(size: 13, weight: .semibold))
                    .padding(.top, 4)
                }
                .padding(.horizontal, 2)
            }
            // محادثة ثانية: نروح لآخر سؤال فيها
            .onChange(of: store.snapshot.conversationId) { _ in
                jumpToLastQuestion(proxy)
            }
            // رسالة جديدة في نفس المحادثة: نروح لبدايتها. غير كذا تتصفح براحتك
            .onChange(of: messages.last?.id) { id in
                guard let id else { return }
                withAnimation { proxy.scrollTo(id, anchor: .top) }
            }
            // سؤال من الفهرس
            .onChange(of: store.jumpTarget) { target in
                guard let target else { return }
                DispatchQueue.main.asyncAfter(deadline: .now() + 0.35) {
                    proxy.scrollTo(target, anchor: .top)
                    store.jumpTarget = nil
                }
            }
            .onAppear { jumpToLastQuestion(proxy) }
        }
        .fullScreenCover(isPresented: $autoReading) {
            NavigationStack {
                AutoReadView(messages: autoReadMessages,
                             imagesVersion: store.imagesVersion,
                             failed: store.failedImages)
            }
            .environment(\.chatTextSize, CGFloat(textSize))
        }
    }

    /// القراءة التلقائية تبدأ من أول المحادثة
    private var autoReadMessages: [ChatMessage] { messages }

    private func jumpToLastQuestion(_ proxy: ScrollViewProxy) {
        guard let target = messages.last(where: \.isUser)?.id ?? messages.last?.id else { return }
        DispatchQueue.main.async { proxy.scrollTo(target, anchor: .top) }
    }

    /// زر السهم لتحت: ينزل لآخر شيء في المحادثة (نهاية آخر رد)
    private func scrollToBottom(_ proxy: ScrollViewProxy) {
        guard let last = messages.last?.id else { return }
        withAnimation { proxy.scrollTo(last, anchor: .bottom) }
    }

    /// أعلى المحادثة: صف واحد — المحادثات، الأسئلة، تحديث، حجم الخط، القراءة التلقائية، لآخر الرد
    private func controls(_ proxy: ScrollViewProxy) -> some View {
        VStack(alignment: .leading, spacing: 8) {
            // الحالة داخل المحتوى: تنزل مع الصفحة، فما تركب على الأزرار وقت التمرير
            StatusPill(text: statusText, connected: store.isConnected)
                .frame(maxWidth: .infinity)
            HStack(spacing: 4) {
                NavigationLink {
                    ConversationList()
                } label: {
                    Image(systemName: "bubble.left.and.bubble.right")
                }
                .buttonStyle(TileButtonStyle(accent: true))
                .accessibilityLabel("المحادثات")
                NavigationLink {
                    QuestionsIndex()
                } label: {
                    Image(systemName: "list.number")
                }
                .buttonStyle(TileButtonStyle())
                .accessibilityLabel("الأسئلة")
                Button {
                    store.requestLatest()
                } label: {
                    Image(systemName: "arrow.clockwise")
                }
                .buttonStyle(TileButtonStyle())
                Button {
                    let index = sizes.firstIndex(of: textSize) ?? 1
                    textSize = sizes[(index + 1) % sizes.count]
                } label: {
                    Text("Aa").font(.system(size: 12, weight: .heavy))
                }
                .buttonStyle(TileButtonStyle())
                Button {
                    autoReading = true
                } label: {
                    Image(systemName: "play.fill")
                }
                .buttonStyle(TileButtonStyle())
                .accessibilityLabel("قراءة تلقائية")
                // مقفلة من اللوحة لمجموعتك
                .disabled(!store.autoReadAllowed)
                .opacity(store.autoReadAllowed ? 1 : 0.35)
                Button {
                    scrollToBottom(proxy)
                } label: {
                    Image(systemName: "arrow.down.to.line")
                }
                .buttonStyle(TileButtonStyle())
            }
            .font(.system(size: 13, weight: .semibold))

            if !store.snapshot.title.isEmpty {
                Text(store.snapshot.title)
                    .font(WatchTheme.display(12))
                    .foregroundStyle(WatchTheme.muted)
                    .lineLimit(2)
                    .frame(maxWidth: .infinity, alignment: .leading)
                    .environment(\.layoutDirection,
                                 store.snapshot.title.prefersRightToLeft ? .rightToLeft : .leftToRight)
            }
        }
    }

    private var emptyState: some View {
        VStack(spacing: 10) {
            StatusPill(text: statusText, connected: store.isConnected)
            Spacer(minLength: 0)
            if store.isConnected {
                WatchOrbit(size: 105) {
                    ProgressView().tint(WatchTheme.mint).scaleEffect(1.3)
                }
                Text("جاري جلب آخر محادثة…")
                    .font(WatchTheme.sansBold(13))
                    .multilineTextAlignment(.center)
            } else {
                WatchOrbit(size: 105, accent: WatchTheme.red) {
                    WatchIconTile(systemName: "iphone", accent: WatchTheme.red)
                }
                Text("افتح التطبيق في جوالك وسجّل الدخول إلى ChatGPT")
                    .font(WatchTheme.sansBold(12.5))
                    .multilineTextAlignment(.center)
            }
            Spacer(minLength: 0)
        }
        .frame(maxWidth: .infinity, maxHeight: .infinity)
        .onAppear { store.requestLatest() }
    }
}

// MARK: - شارة الحالة

struct StatusPill: View {
    let text: String
    let connected: Bool

    private var dot: Color { connected ? Color(hex: 0x35C48A) : Color(hex: 0xFF6B74) }
    private var label: Color { connected ? Color(hex: 0x7FE6B6) : Color(hex: 0xFF9AA1) }

    var body: some View {
        HStack(spacing: 5) {
            Circle().fill(dot).frame(width: 6, height: 6)
            Text(text)
                .font(WatchTheme.sansBold(11.5))
                .foregroundStyle(label)
        }
        .padding(.horizontal, 10)
        .frame(height: 21)
        .background(Capsule().fill(dot.opacity(0.16)))
        .accessibilityElement(children: .combine)
    }
}

// MARK: - شاشة القفل (بانتظار التفعيل أو موقوف)

struct LockedView: View {
    var kind: WatchStore.LockKind = .pending

    private var title: String {
        switch kind {
        case .suspended: return "موقوف مؤقتاً"
        case .deleted:   return "تم إيقاف حسابك"
        case .pending:   return "بانتظار التفعيل"
        }
    }
    private var color: Color {
        switch kind {
        case .deleted: return WatchTheme.red
        default:       return WatchTheme.amber
        }
    }

    var body: some View {
        VStack(spacing: 9) {
            WatchOrbit(size: 120, accent: color) {
                Image("BrandLogo")
                    .resizable()
                    .scaledToFill()
                    .frame(width: 59, height: 59)
                    .clipShape(RoundedRectangle(cornerRadius: 18, style: .continuous))
            }
            Text(title)
                .font(WatchTheme.display(17))
                .foregroundStyle(color)
                .multilineTextAlignment(.center)
        }
        .frame(maxWidth: .infinity, maxHeight: .infinity)
        .padding()
    }
}

// MARK: - رسالة

struct MessageRow: View {
    let message: ChatMessage
    /// يتغير عند وصول صورة جديدة، فيعاد رسم الرسالة
    let imagesVersion: Int
    let failed: [String: String]

    var body: some View {
        VStack(alignment: .leading, spacing: 6) {
            if !message.text.isEmpty {
                MarkdownView(message.text)
            }
            ForEach(message.imageKeys, id: \.self) { key in
                ChatImage(key: key, version: imagesVersion, failure: failed[key])
            }
        }
        .padding(message.isUser ? 9 : 2)
        .background(
            RoundedRectangle(cornerRadius: 14, style: .continuous)
                .fill(message.isUser
                      ? AnyShapeStyle(LinearGradient(colors: [Color(hex: 0x1F5A51), Color(hex: 0x17423C)],
                                                     startPoint: .topLeading, endPoint: .bottomTrailing))
                      : AnyShapeStyle(Color.clear))
        )
        .overlay(
            RoundedRectangle(cornerRadius: 14, style: .continuous)
                .stroke(message.isUser ? WatchTheme.mint.opacity(0.25) : .clear, lineWidth: 0.5)
        )
    }
}

/// صورة من المحادثة، أو مكان محجوز لها حتى تصل من الجوال (أو سبب فشلها)
struct ChatImage: View {
    let key: String
    let version: Int
    let failure: String?
    @Environment(\.allowZoom) private var allowZoom
    /// الصورة مفتوحة بشاشة كاملة
    @State private var zoomed = false

    var body: some View {
        if let image = WatchImages.image(key) {
            Image(uiImage: image)
                .resizable()
                .scaledToFit()
                .frame(maxWidth: .infinity)
                .clipShape(RoundedRectangle(cornerRadius: 10, style: .continuous))
                .contentShape(Rectangle())
                .onTapGesture { if allowZoom { zoomed = true } }
                .fullScreenCover(isPresented: $zoomed) {
                    NavigationStack {
                        GeometryReader { geo in
                            ZoomViewer {
                                Image(uiImage: image)
                                    .resizable()
                                    .scaledToFit()
                                    .frame(width: geo.size.width, height: geo.size.height)
                            }
                        }
                    }
                }
        } else if failure != nil {
            Label("تعذّر عرض الصورة", systemImage: "exclamationmark.triangle")
                .font(.system(size: 11))
                .foregroundStyle(.secondary)
                .frame(maxWidth: .infinity, alignment: .leading)
                .padding(6)
                .background(RoundedRectangle(cornerRadius: 8).fill(Color.gray.opacity(0.15)))
        } else {
            RoundedRectangle(cornerRadius: 10, style: .continuous)
                .fill(Color.gray.opacity(0.2))
                .frame(height: 70)
                .overlay(
                    HStack(spacing: 6) {
                        Image(systemName: "photo")
                        ProgressView()
                    }
                    .foregroundStyle(.secondary)
                )
        }
    }
}

// MARK: - فهرس الأسئلة

struct QuestionsIndex: View {
    @EnvironmentObject private var store: WatchStore
    @Environment(\.dismiss) private var dismiss

    private var questions: [ChatMessage] { store.snapshot.messages.filter(\.isUser) }

    var body: some View {
        List {
            ForEach(Array(questions.enumerated()), id: \.element.id) { index, question in
                Button {
                    store.jumpTarget = question.id
                    dismiss()
                } label: {
                    HStack(alignment: .top, spacing: 7) {
                        Text("\(index + 1)")
                            .font(WatchTheme.display(11))
                            .foregroundStyle(WatchTheme.mint)
                            .frame(width: 19, height: 19)
                            .background(RoundedRectangle(cornerRadius: 6.5, style: .continuous).fill(WatchTheme.mint.opacity(0.16)))
                        Text(Self.summary(question))
                            .font(WatchTheme.sansBold(12))
                            .lineLimit(3)
                            .frame(maxWidth: .infinity, alignment: .leading)
                    }
                    .environment(\.layoutDirection,
                                 question.text.prefersRightToLeft ? .rightToLeft : .leftToRight)
                }
                .listRowBackground(
                    RoundedRectangle(cornerRadius: 13, style: .continuous)
                        .fill(WatchTheme.row)
                        .overlay(RoundedRectangle(cornerRadius: 13, style: .continuous).stroke(WatchTheme.rowStroke, lineWidth: 0.5))
                )
            }
        }
        .navigationTitle("الأسئلة")
    }

    static func summary(_ message: ChatMessage) -> String {
        let flat = message.text.replacingOccurrences(of: "\n", with: " ")
        if flat.isEmpty { return message.imageKeys.isEmpty ? "…" : "🖼 صورة" }
        return String(flat.prefix(120))
    }
}

// MARK: - قائمة المحادثات

struct ConversationList: View {
    @EnvironmentObject private var store: WatchStore
    @Environment(\.dismiss) private var dismiss

    var body: some View {
        List {
            if store.conversations.isEmpty {
                HStack {
                    Spacer()
                    if store.listLoading || store.isConnected { ProgressView() } else {
                        Text("الجوال غير متصل").font(.footnote).foregroundStyle(.secondary)
                    }
                    Spacer()
                }
                .listRowBackground(Color.clear)
            }
            ForEach(store.conversations) { item in
                Button {
                    store.open(item.id)
                    dismiss()
                } label: {
                    VStack(alignment: .leading, spacing: 1) {
                        Text(item.title)
                            .font(WatchTheme.sansBold(12.5))
                            .lineLimit(2)
                        if item.updated > 0 {
                            Text(Date(timeIntervalSince1970: item.updated / 1000),
                                 format: .relative(presentation: .named))
                                .font(.system(size: 10, weight: .semibold))
                                .foregroundStyle(isCurrent(item) ? Color(hex: 0x9BE3D1) : WatchTheme.muted)
                        }
                    }
                    .frame(maxWidth: .infinity, alignment: .leading)
                    .environment(\.layoutDirection, item.title.prefersRightToLeft ? .rightToLeft : .leftToRight)
                }
                .listRowBackground(
                    RoundedRectangle(cornerRadius: 13, style: .continuous)
                        .fill(isCurrent(item)
                              ? AnyShapeStyle(LinearGradient(colors: [WatchTheme.mint.opacity(0.20), WatchTheme.mint.opacity(0.06)],
                                                             startPoint: .topLeading, endPoint: .bottomTrailing))
                              : AnyShapeStyle(WatchTheme.row))
                        .overlay(RoundedRectangle(cornerRadius: 13, style: .continuous)
                            .stroke(isCurrent(item) ? WatchTheme.mint.opacity(0.45) : WatchTheme.rowStroke, lineWidth: isCurrent(item) ? 0.75 : 0.5))
                )
            }
        }
        .navigationTitle("المحادثات")
        .onAppear { store.requestList() }
    }

    private func isCurrent(_ item: ConversationItem) -> Bool { item.id == store.snapshot.conversationId }
}
