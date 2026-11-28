import SwiftUI
import WebKit

@main
struct SiteApp: App {
    var body: some Scene {
        WindowGroup { RootView() }
    }
}

/// The whole UI: the site, full screen. No bars, no gestures, no animations.
struct RootView: View {
    @StateObject private var browser = Browser()
    @Environment(\.scenePhase) private var scenePhase

    var body: some View {
        WebViewHost(view: browser.webView)
            // Fill the status-bar and home-indicator strips with the site's own
            // colour, the way Safari does.
            .background(Color(browser.themeColor ?? .systemBackground).ignoresSafeArea())
            .ignoresSafeArea(.keyboard) // the web page handles the keyboard itself
            .onOpenURL { browser.open($0) }
            .onChange(of: scenePhase) { _, phase in
                if phase == .active { browser.checkAlive() }
            }
    }
}

/// Puts the existing WKWebView on screen. The view is created once by Browser
/// and reused, so SwiftUI never rebuilds the page.
struct WebViewHost: UIViewRepresentable {
    let view: WKWebView
    func makeUIView(context: Context) -> WKWebView { view }
    func updateUIView(_ uiView: WKWebView, context: Context) {}
}
