import SwiftUI
import UIKit
import WebKit

/// Owns the app's one long-lived web view. It is created once and kept for the
/// app's whole life, so the page is never torn down and rebuilt.
@MainActor
final class Browser: NSObject, ObservableObject, WKNavigationDelegate, WKUIDelegate {
    let site = Site.current
    let webView: WKWebView
    /// The site's own top-bar colour, used behind the status bar like Safari does.
    @Published private(set) var themeColor: UIColor?
    private var themeObservation: NSKeyValueObservation?
    /// The small player (YouTube only): a second web view that keeps a video
    /// playing in the corner while you browse. nil when there isn't one.
    @Published private(set) var mini: WKWebView?
    private var miniVideoID: String?

    override init() {
        webView = Browser.makeWebView()
        super.init()
        webView.navigationDelegate = self
        webView.uiDelegate = self
        themeObservation = webView.observe(\.themeColor, options: [.initial, .new]) { [weak self] view, _ in
            let color = view.themeColor
            Task { @MainActor in self?.themeColor = color }
        }
        // Pull down at the top of the page to reload, like Safari.
        let refresh = UIRefreshControl()
        refresh.addTarget(self, action: #selector(pullToRefresh), for: .valueChanged)
        webView.scrollView.refreshControl = refresh
        // Messages from the page script (window.webkit.messageHandlers.dfs).
        webView.configuration.userContentController.add(MessageProxy(self), name: "dfs")
        Task {
            // Get the newest scripts first (up to 3 s; otherwise use what we have).
            _ = await Scripts.update(timeout: 3)
            await applyScripts()
            if webView.url == nil { webView.load(URLRequest(url: startURL)) }
            // Simulator check in CI: `-DFSTestMinimise YES` minimises the start video.
            if UserDefaults.standard.bool(forKey: "DFSTestMinimise"),
               let id = URLComponents(url: startURL, resolvingAgainstBaseURL: false)?
                .queryItems?.first(where: { $0.name == "v" })?.value {
                try? await Task.sleep(nanoseconds: 12_000_000_000)
                minimise(videoID: id, at: 0)
            }
        }
    }

    // MARK: Small player (YouTube)

    fileprivate func handle(_ body: Any) {
        guard let message = body as? [String: Any], let type = message["type"] as? String else { return }
        switch type {
        case "minimise":
            guard site == .youtube, let id = message["id"] as? String, !id.isEmpty else { return }
            minimise(videoID: id, at: (message["t"] as? NSNumber)?.intValue ?? 0)
        case "watching":
            closeMini() // a video page opened in the main view: one video at a time
        default:
            break
        }
    }

    /// Down-arrow on the player: keep the video playing in the small player and
    /// go back to the page it was opened from.
    func minimise(videoID: String, at seconds: Int) {
        openMini(videoID: videoID, at: seconds)
        webView.pauseAllMediaPlayback(completionHandler: nil)
        if webView.canGoBack { webView.goBack() } else { webView.load(URLRequest(url: site.home)) }
    }

    private func openMini(videoID: String, at seconds: Int) {
        closeMini()
        let view = Browser.makeWebView()
        view.scrollView.isScrollEnabled = false
        view.allowsBackForwardNavigationGestures = false
        view.backgroundColor = .black
        miniVideoID = videoID
        mini = view
        Task {
            await Browser.installScripts(on: view, mini: true)
            if let url = Browser.watchURL(videoID, at: seconds) { view.load(URLRequest(url: url)) }
        }
    }

    /// Tap on the small player: open the video full size again, where it got to.
    func expandMini() {
        guard let mini, let id = miniVideoID else { return }
        mini.evaluateJavaScript("Math.floor((document.querySelector('video') || {}).currentTime || 0)") { [weak self] result, _ in
            guard let self else { return }
            let seconds = (result as? NSNumber)?.intValue ?? 0
            self.closeMini()
            if let url = Browser.watchURL(id, at: seconds) { self.webView.load(URLRequest(url: url)) }
        }
    }

    func closeMini() {
        mini?.pauseAllMediaPlayback(completionHandler: nil)
        mini?.stopLoading()
        mini = nil
        miniVideoID = nil
    }

    private static func watchURL(_ id: String, at seconds: Int) -> URL? {
        var c = URLComponents(string: "https://m.youtube.com/watch")
        c?.queryItems = [URLQueryItem(name: "v", value: id), URLQueryItem(name: "t", value: "\(seconds)s")]
        return c?.url
    }

    /// The home page, or a page given at launch with `-DFSStartURL <url>`
    /// (used by the simulator check in CI; normal launches never set it).
    private var startURL: URL {
        if let value = UserDefaults.standard.string(forKey: "DFSStartURL"),
           let url = URL(string: value), site.owns(url) {
            return url
        }
        return site.home
    }

    /// The other app handed us a link (e.g. a YouTube link tapped in Instagram).
    func open(_ url: URL) {
        if let link = site.link(fromHandoff: url) {
            webView.load(URLRequest(url: link))
        }
    }

    /// Called when the app comes back to the foreground.
    func didBecomeActive() {
        // If iOS killed the page's web process while we were away, reload
        // instead of showing a black page.
        if webView.url != nil {
            webView.evaluateJavaScript("1") { [weak self] _, error in
                if error != nil { self?.webView.reload() }
            }
        }
        // Pick up script fixes pushed since the app was last opened. Only reloads
        // the page if a script actually changed.
        Task {
            if await Scripts.update(timeout: 10) {
                await applyScripts()
                webView.reload()
            }
        }
    }

    @objc private func pullToRefresh() {
        webView.reload()
    }

    private func endRefreshing() {
        webView.scrollView.refreshControl?.endRefreshing()
    }

    func webView(_ webView: WKWebView, didFinish navigation: WKNavigation!) { endRefreshing() }
    func webView(_ webView: WKWebView, didFail navigation: WKNavigation!, withError error: Error) { endRefreshing() }
    func webView(_ webView: WKWebView, didFailProvisionalNavigation navigation: WKNavigation!, withError error: Error) {
        endRefreshing()
    }

    // MARK: Setup

    private static func makeWebView() -> WKWebView {
        let config = WKWebViewConfiguration()
        config.websiteDataStore = .default() // cookies and logins persist
        config.allowsInlineMediaPlayback = true
        config.allowsPictureInPictureMediaPlayback = true
        config.mediaTypesRequiringUserActionForPlayback = []
        // Present as iPhone Safari so sites (and Google sign-in) treat us like Safari.
        config.applicationNameForUserAgent = safariSuffix

        let view = WKWebView(frame: .zero, configuration: config)
        view.allowsBackForwardNavigationGestures = true // Safari-style edge swipe back
        view.isOpaque = false
        view.backgroundColor = .systemBackground
        // The sites place their own bars around the home indicator (CSS
        // safe-area insets), so don't add extra space underneath them.
        view.scrollView.contentInsetAdjustmentBehavior = .never
        return view
    }

    /// Installs the current site script and network block list.
    private func applyScripts() async {
        await Browser.installScripts(on: webView, mini: false)
    }

    private static func installScripts(on view: WKWebView, mini: Bool) async {
        let content = view.configuration.userContentController
        content.removeAllUserScripts()
        if mini {
            // Tells youtube.js to show only the video (see "The small player" there).
            content.addUserScript(WKUserScript(source: "window.__dfsMini = true;", injectionTime: .atDocumentStart, forMainFrameOnly: true))
        }
        if let script = Scripts.text(Scripts.files[0]) {
            content.addUserScript(WKUserScript(source: script, injectionTime: .atDocumentStart, forMainFrameOnly: true))
        }
        content.removeAllContentRuleLists()
        if let json = Scripts.text(Scripts.files[1]),
           let store = WKContentRuleListStore.default(),
           let list = try? await store.compileContentRuleList(forIdentifier: "dfs-blocklist", encodedContentRuleList: json) {
            content.add(list)
        }
    }

    private static var safariSuffix: String {
        let parts = UIDevice.current.systemVersion.split(separator: ".")
        let version = parts.prefix(2).joined(separator: ".")
        return "Version/\(version) Mobile/15E148 Safari/604.1"
    }

    // MARK: Navigation rules

    /// Where a page load should go: stay here, hand it to the other app, open in Safari, or nowhere.
    private func route(_ url: URL) -> WKNavigationActionPolicy {
        let scheme = url.scheme?.lowercased() ?? ""

        if scheme == "about" || scheme == "blob" || scheme == "data" { return .allow }
        guard scheme == "http" || scheme == "https" else {
            // App links like youtube:// or instagram:// would open the official apps. Drop them.
            if scheme == "mailto" || scheme == "tel" { UIApplication.shared.open(url) }
            return .cancel
        }

        if site.owns(url) {
            if site.isBlocked(url) {
                if webView.url == nil { webView.load(URLRequest(url: site.home)) }
                return .cancel
            }
            return .allow
        }

        // A link to the other site opens in our other app (falls back to Safari if
        // that app isn't installed).
        if let other = Site.allCases.first(where: { $0 != site && $0.owns(url) }) {
            if !other.isBlocked(url), let handoff = other.handoffURL(for: url) {
                UIApplication.shared.open(handoff, options: [:]) { opened in
                    if !opened { UIApplication.shared.open(url) }
                }
            }
            return .cancel
        }

        UIApplication.shared.open(url) // everything else goes to Safari
        return .cancel
    }

    func webView(_ webView: WKWebView, decidePolicyFor navigationAction: WKNavigationAction) async -> WKNavigationActionPolicy {
        // Only whole-page loads are checked. A nil target frame means "new window",
        // which createWebViewWith below handles.
        guard let url = navigationAction.request.url,
              let frame = navigationAction.targetFrame, frame.isMainFrame
        else { return .allow }
        return route(url)
    }

    /// Links that try to open a new window load in the same view (or elsewhere).
    func webView(_ webView: WKWebView, createWebViewWith configuration: WKWebViewConfiguration,
                 for navigationAction: WKNavigationAction, windowFeatures: WKWindowFeatures) -> WKWebView? {
        if let url = navigationAction.request.url, route(url) == .allow {
            webView.load(URLRequest(url: url))
        }
        return nil
    }

    /// iOS can kill a background page to save memory. Reload instead of leaving it black.
    func webViewWebContentProcessDidTerminate(_ webView: WKWebView) {
        if webView.url != nil {
            webView.reload()
        } else {
            webView.load(URLRequest(url: site.home))
        }
    }
}

/// Forwards page messages to Browser without the web view keeping it alive.
@MainActor
private final class MessageProxy: NSObject, WKScriptMessageHandler {
    weak var browser: Browser?
    init(_ browser: Browser) { self.browser = browser }
    func userContentController(_ userContentController: WKUserContentController, didReceive message: WKScriptMessage) {
        browser?.handle(message.body)
    }
}
