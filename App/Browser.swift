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

    override init() {
        webView = Browser.makeWebView(for: Site.current)
        super.init()
        webView.navigationDelegate = self
        webView.uiDelegate = self
        themeObservation = webView.observe(\.themeColor, options: [.initial, .new]) { [weak self] view, _ in
            let color = view.themeColor
            Task { @MainActor in self?.themeColor = color }
        }
        Task {
            await installBlocklist()
            if webView.url == nil { webView.load(URLRequest(url: site.home)) }
        }
    }

    /// The other app handed us a link (e.g. a YouTube link tapped in Instagram).
    func open(_ url: URL) {
        if let link = site.link(fromHandoff: url) {
            webView.load(URLRequest(url: link))
        }
    }

    /// Called when the app comes back to the foreground. If iOS killed the
    /// page's web process while we were away, reload instead of showing black.
    func checkAlive() {
        guard webView.url != nil else { return }
        webView.evaluateJavaScript("1") { [weak self] _, error in
            if error != nil { self?.webView.reload() }
        }
    }

    // MARK: Setup

    private static func makeWebView(for site: Site) -> WKWebView {
        let config = WKWebViewConfiguration()
        config.websiteDataStore = .default() // cookies and logins persist
        config.allowsInlineMediaPlayback = true
        config.allowsPictureInPictureMediaPlayback = true
        config.mediaTypesRequiringUserActionForPlayback = []
        // Present as iPhone Safari so sites (and Google sign-in) treat us like Safari.
        config.applicationNameForUserAgent = safariSuffix
        if let script = resource(site.rawValue, "js") {
            config.userContentController.addUserScript(
                WKUserScript(source: script, injectionTime: .atDocumentStart, forMainFrameOnly: true))
        }

        let view = WKWebView(frame: .zero, configuration: config)
        view.allowsBackForwardNavigationGestures = true // Safari-style edge swipe back
        view.isOpaque = false
        view.backgroundColor = .systemBackground
        return view
    }

    /// Network-level blocking of ad and tracker requests (Safari content-blocker format).
    private func installBlocklist() async {
        guard let json = Self.resource("blocklist", "json"),
              let store = WKContentRuleListStore.default(),
              let list = try? await store.compileContentRuleList(forIdentifier: "dfs-blocklist", encodedContentRuleList: json)
        else { return }
        webView.configuration.userContentController.add(list)
    }

    private static var safariSuffix: String {
        let parts = UIDevice.current.systemVersion.split(separator: ".")
        let version = parts.prefix(2).joined(separator: ".")
        return "Version/\(version) Mobile/15E148 Safari/604.1"
    }

    private static func resource(_ name: String, _ ext: String) -> String? {
        guard let url = Bundle.main.url(forResource: name, withExtension: ext, subdirectory: "Filters") else { return nil }
        return try? String(contentsOf: url, encoding: .utf8)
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
