import SwiftUI
import WidgetKit

// Home-screen shortcuts. Each one opens the app on a site through dfs://<site>.
// They show nothing live, so they never refresh and need no shared storage.

struct StaticEntry: TimelineEntry {
    let date = Date()
}

struct StaticProvider: TimelineProvider {
    func placeholder(in context: Context) -> StaticEntry { StaticEntry() }
    func getSnapshot(in context: Context, completion: @escaping (StaticEntry) -> Void) {
        completion(StaticEntry())
    }
    func getTimeline(in context: Context, completion: @escaping (Timeline<StaticEntry>) -> Void) {
        completion(Timeline(entries: [StaticEntry()], policy: .never))
    }
}

struct SiteLabel: View {
    let title: String
    let symbol: String
    var body: some View {
        VStack(spacing: 8) {
            Image(systemName: symbol).font(.system(size: 32, weight: .semibold))
            Text(title).font(.footnote.weight(.semibold))
        }
        .frame(maxWidth: .infinity, maxHeight: .infinity)
    }
}

let youtubeLink = URL(string: "dfs://youtube")!
let instagramLink = URL(string: "dfs://instagram")!

struct YouTubeWidget: Widget {
    var body: some WidgetConfiguration {
        StaticConfiguration(kind: "youtube", provider: StaticProvider()) { _ in
            SiteLabel(title: "YouTube", symbol: "play.rectangle.fill")
                .widgetURL(youtubeLink)
                .containerBackground(.background, for: .widget)
        }
        .configurationDisplayName("YouTube")
        .description("Open YouTube.")
        .supportedFamilies([.systemSmall])
    }
}

struct InstagramWidget: Widget {
    var body: some WidgetConfiguration {
        StaticConfiguration(kind: "instagram", provider: StaticProvider()) { _ in
            SiteLabel(title: "Instagram", symbol: "camera")
                .widgetURL(instagramLink)
                .containerBackground(.background, for: .widget)
        }
        .configurationDisplayName("Instagram")
        .description("Open Instagram.")
        .supportedFamilies([.systemSmall])
    }
}

struct BothWidget: Widget {
    var body: some WidgetConfiguration {
        StaticConfiguration(kind: "both", provider: StaticProvider()) { _ in
            HStack(spacing: 0) {
                Link(destination: youtubeLink) { SiteLabel(title: "YouTube", symbol: "play.rectangle.fill") }
                Divider()
                Link(destination: instagramLink) { SiteLabel(title: "Instagram", symbol: "camera") }
            }
            .containerBackground(.background, for: .widget)
        }
        .configurationDisplayName("YouTube and Instagram")
        .description("Open either site.")
        .supportedFamilies([.systemMedium])
    }
}

@main
struct SocialWidgets: WidgetBundle {
    var body: some Widget {
        YouTubeWidget()
        InstagramWidget()
        BothWidget()
    }
}
