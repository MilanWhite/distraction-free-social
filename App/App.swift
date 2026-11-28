import SwiftUI
import WebKit

@main
struct SocialApp: App {
    var body: some Scene {
        WindowGroup { RootView() }
    }
}

/// The whole UI: the current site, and a two-button bar under it. No gestures,
/// no animations.
struct RootView: View {
    @StateObject private var browser = Browser()
    @Environment(\.scenePhase) private var scenePhase

    var body: some View {
        VStack(spacing: 0) {
            ZStack {
                ForEach(Site.allCases) { site in
                    WebViewHost(view: browser.webView(for: site))
                        .opacity(browser.selected == site ? 1 : 0)
                        .allowsHitTesting(browser.selected == site)
                }
            }
            Divider()
            HStack(spacing: 0) {
                ForEach(Site.allCases) { site in
                    Button { browser.tap(site) } label: {
                        Text(site.title)
                            .font(.subheadline.weight(browser.selected == site ? .semibold : .regular))
                            .foregroundStyle(browser.selected == site ? Color.primary : Color.secondary)
                            .frame(maxWidth: .infinity, minHeight: 40)
                            .contentShape(Rectangle())
                    }
                    .buttonStyle(.plain)
                }
            }
        }
        .background(Color(.systemBackground))
        .ignoresSafeArea(.keyboard) // the web page handles the keyboard itself
        .onOpenURL { browser.open($0) }
        .onChange(of: scenePhase) { _, phase in
            if phase == .active { browser.checkAlive() }
        }
    }
}

/// Puts an existing WKWebView on screen. The view is created once by Browser
/// and reused, so SwiftUI never rebuilds the page.
struct WebViewHost: UIViewRepresentable {
    let view: WKWebView
    func makeUIView(context: Context) -> WKWebView { view }
    func updateUIView(_ uiView: WKWebView, context: Context) {}
}
