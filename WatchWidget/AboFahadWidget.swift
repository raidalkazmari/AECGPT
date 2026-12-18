import SwiftUI
import WidgetKit

/// اختصار على وجه الساعة: لمسة وحدة تفتح تطبيق AboFahad
struct LogoEntry: TimelineEntry {
    let date: Date
}

struct LogoProvider: TimelineProvider {
    func placeholder(in context: Context) -> LogoEntry { LogoEntry(date: Date()) }
    func getSnapshot(in context: Context, completion: @escaping (LogoEntry) -> Void) {
        completion(LogoEntry(date: Date()))
    }
    func getTimeline(in context: Context, completion: @escaping (Timeline<LogoEntry>) -> Void) {
        // محتوى ثابت: ما يحتاج تحديث
        completion(Timeline(entries: [LogoEntry(date: Date())], policy: .never))
    }
}

struct LogoComplicationView: View {
    @Environment(\.widgetFamily) private var family
    let entry: LogoEntry

    var body: some View {
        switch family {
        case .accessoryRectangular:
            HStack(spacing: 8) {
                logo.frame(width: 34, height: 34)
                VStack(alignment: .leading, spacing: 1) {
                    Text("AboFahad").font(.system(size: 15, weight: .bold))
                    Text("سؤالك وجوابك").font(.system(size: 12)).foregroundStyle(.secondary)
                }
                Spacer(minLength: 0)
            }
        case .accessoryInline:
            Text("AboFahad")
        case .accessoryCorner:
            logo.padding(4)
        default:
            logo.padding(2)
        }
    }

    private var logo: some View {
        Image("BrandLogo")
            .resizable()
            .scaledToFit()
            .clipShape(Circle())
            .widgetAccentable()
    }
}

@main
struct AboFahadWidget: Widget {
    var body: some WidgetConfiguration {
        StaticConfiguration(kind: "AboFahadLogo", provider: LogoProvider()) { entry in
            if #available(watchOS 10.0, *) {
                LogoComplicationView(entry: entry).containerBackground(.clear, for: .widget)
            } else {
                LogoComplicationView(entry: entry)
            }
        }
        .configurationDisplayName("AboFahad")
        .description("افتح AboFahad بلمسة")
        .supportedFamilies([.accessoryCircular, .accessoryCorner, .accessoryRectangular, .accessoryInline])
    }
}
