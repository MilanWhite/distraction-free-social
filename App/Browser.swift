import SwiftUI
import UIKit
import WebKit

/// Owns one long-lived web view per site. Switching tabs only changes which
/// one is visible, so pages are never torn down and rebuilt.
@MainActor
final class Browser: NSObject, ObservableObject, WKNavigationDelegate, WKUIDelegate {
    @Published private(set) var selected: Site
    private var views: [Site: WKWebView] = [:]

    override init() {
        selected = Site(rawValue: UserDefaults.standard.string(forKey: "selected") ?? "") ?? .youtube
        super.init()
        for site in Site.allCases {
            views[site] = makeWebView(for: site)
        }
        Task {
            await installBlocklist()
            loadIfNeeded(selected)
        }
    }

    func webView(for site: Site) -> WKWebView { views[site]! }

    // MARK: Tabs

    /// Bottom bar tap. Tapping the tab you are already on reloads it, which is
    /// also the fix if a video ever shows a black screen.
    func tap(_ site: Site) {
        if site == selected {
            webView(for: site).reload()
        } else {
            show(site)
        }
    }

    /// Widget or deep link: switch without reloading.
    func open(_ url: URL) {
        if let site = Site(deepLink: url) { show(site) }
    }

    private func show(_ site: Site) {
        guard site != selected else { return }
        webView(for: selected).pauseAllMediaPlayback(completionHandler: nil)
        selected = site
        UserDefaults.standard.set(site.rawValue, forKey: "selected")
        loadIfNeeded(site)
    }

    private func loadIfNeeded(_ site: Site) {
        let view = webView(for: site)
        if view.url == nil { view.load(URLRequest(url: site.home)) }
    }

    /// Called when the app comes back to the foreground. If iOS killed the
    /// page's web process while we were away, reload instead of showing black.
    func checkAlive() {
        for site in Site.allCases {
            let view = webView(for: site)
            guard view.url != nil else { continue }
            view.evaluateJavaScript("1") { _, error in
                if error != nil { view.reload() }
            }
        }
    }

    // MARK: Setup

    private func makeWebView(for site: Site) -> WKWebView {
        let config = WKWebViewConfiguration()
        config.websiteDataStore = .default() // cookies and logins persist
        config.allowsInlineMediaPlayback = true
        config.allowsPictureInPictureMediaPlayback = true
        config.mediaTypesRequiringUserActionForPlayback = []
        // Present as iPhone Safari so sites (and Google sign-in) treat us like Safari.
        config.applicationNameForUserAgent = Self.safariSuffix
        if let script = Self.resource(site.rawValue, "js") {
            config.userContentController.addUserScript(
                WKUserScript(source: script, injectionTime: .atDocumentStart, forMainFrameOnly: true))
        }

        let view = WKWebView(frame: .zero, configuration: config)
        view.navigationDelegate = self
        view.uiDelegate = self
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
        for view in views.values {
            view.configuration.userContentController.add(list)
        }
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

    private func site(of view: WKWebView) -> Site? {
        views.first { $0.value === view }?.key
    }

    // MARK: Navigation rules

    /// Where a page load should go: stay here, move to the other tab, open in Safari, or nowhere.
    private func route(_ url: URL, from view: WKWebView) -> WKNavigationActionPolicy {
        guard let current = site(of: view) else { return .allow }
        let scheme = url.scheme?.lowercased() ?? ""

        if scheme == "about" || scheme == "blob" || scheme == "data" { return .allow }
        guard scheme == "http" || scheme == "https" else {
            // App links like youtube:// or instagram:// would leave the app. Drop them.
            if scheme == "mailto" || scheme == "tel" { UIApplication.shared.open(url) }
            return .cancel
        }

        if current.owns(url) {
            if current.isBlocked(url) {
                if view.url == nil { view.load(URLRequest(url: current.home)) }
                return .cancel
            }
            return .allow
        }

        if let other = Site.allCases.first(where: { $0 != current && $0.owns(url) }) {
            if !other.isBlocked(url) {
                show(other)
                webView(for: other).load(URLRequest(url: url))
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
        return route(url, from: webView)
    }

    /// Links that try to open a new window load in the same tab (or Safari).
    func webView(_ webView: WKWebView, createWebViewWith configuration: WKWebViewConfiguration,
                 for navigationAction: WKNavigationAction, windowFeatures: WKWindowFeatures) -> WKWebView? {
        if let url = navigationAction.request.url, route(url, from: webView) == .allow {
            webView.load(URLRequest(url: url))
        }
        return nil
    }

    /// iOS can kill a background page to save memory. Reload instead of leaving it black.
    func webViewWebContentProcessDidTerminate(_ webView: WKWebView) {
        if webView.url != nil {
            webView.reload()
        } else if let site = site(of: webView) {
            webView.load(URLRequest(url: site.home))
        }
    }
}
