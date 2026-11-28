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
        ZStack(alignment: .bottomTrailing) {
            WebViewHost(view: browser.webView)
                // Down to the bottom edge: the sites draw their own bars around the
                // home indicator, so there is no empty strip at the bottom.
                .ignoresSafeArea(.container, edges: .bottom)
            // YouTube's small player, bottom right, just above YouTube's own bar.
            if let mini = browser.mini {
                MiniPlayer(view: mini, onExpand: { browser.expandMini() }, onClose: { browser.closeMini() })
                    .id(ObjectIdentifier(mini)) // a new video gets a new player view
                    .padding(.trailing, 10)
                    .padding(.bottom, 62)
            }
        }
            // Behind the status bar, use the site's own colour, the way Safari does.
            .background(Color(browser.themeColor ?? .systemBackground).ignoresSafeArea())
            .ignoresSafeArea(.keyboard) // the web page handles the keyboard itself
            .onOpenURL { browser.open($0) }
            .onChange(of: scenePhase) { _, phase in
                if phase == .active { browser.didBecomeActive() }
            }
    }
}

/// The small video player: tap it to open the video full size again, ✕ to close.
struct MiniPlayer: View {
    let view: WKWebView
    let onExpand: @MainActor () -> Void
    let onClose: @MainActor () -> Void

    var body: some View {
        ZStack(alignment: .topTrailing) {
            WebViewHost(view: view)
                .allowsHitTesting(false) // taps go to the player, not the page inside
            Color.clear
                .contentShape(Rectangle())
                .onTapGesture { onExpand() }
            Button { onClose() } label: {
                Image(systemName: "xmark")
                    .font(.system(size: 12, weight: .bold))
                    .foregroundStyle(.white)
                    .frame(width: 26, height: 26)
                    .background(Color.black.opacity(0.55), in: Circle())
            }
            .padding(5)
            .accessibilityLabel("Close player")
        }
        .frame(width: 208, height: 117)
        .background(Color.black)
        .clipShape(RoundedRectangle(cornerRadius: 10, style: .continuous))
        .shadow(color: .black.opacity(0.35), radius: 8, y: 3)
    }
}

/// Puts the existing WKWebView on screen. The view is created once by Browser
/// and reused, so SwiftUI never rebuilds the page.
struct WebViewHost: UIViewRepresentable {
    let view: WKWebView
    func makeUIView(context: Context) -> WKWebView { view }
    func updateUIView(_ uiView: WKWebView, context: Context) {}
}
