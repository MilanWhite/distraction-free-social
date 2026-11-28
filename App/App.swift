import AVFoundation
import SwiftUI
import WebKit

@main
struct SiteApp: App {
    init() {
        // Video sound plays like a video app (also with the silent switch on), and
        // Picture-in-Picture keeps playing after you leave the app.
        try? AVAudioSession.sharedInstance().setCategory(.playback, mode: .moviePlayback)
    }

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
            // Down to the bottom edge: the sites draw their own bars around the
            // home indicator, so there is no empty strip at the bottom.
            .ignoresSafeArea(.container, edges: .bottom)
            // Behind the status bar, use the site's own colour, the way Safari does.
            .background(Color(browser.themeColor ?? .systemBackground).ignoresSafeArea())
            .ignoresSafeArea(.keyboard) // the web page handles the keyboard itself
            .onOpenURL { browser.open($0) }
            .onChange(of: scenePhase) { _, phase in
                if phase == .active { browser.didBecomeActive() }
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
