import Foundation

/// The two sites the app shows. Everything site-specific lives here.
enum Site: String, CaseIterable, Identifiable {
    case youtube
    case instagram

    var id: String { rawValue }

    var title: String {
        switch self {
        case .youtube: return "YouTube"
        case .instagram: return "Instagram"
        }
    }

    var home: URL {
        switch self {
        case .youtube: return URL(string: "https://m.youtube.com/")!
        case .instagram: return URL(string: "https://www.instagram.com/")!
        }
    }

    /// Hosts this tab may load as a page. Other web links open in Safari.
    /// Google and Facebook are here so signing in works.
    private var hosts: [String] {
        switch self {
        case .youtube: return ["youtube.com", "youtu.be", "google.com", "youtube-nocookie.com"]
        case .instagram: return ["instagram.com", "facebook.com", "meta.com"]
        }
    }

    func owns(_ url: URL) -> Bool {
        guard let host = url.host?.lowercased() else { return false }
        return hosts.contains { host == $0 || host.hasSuffix("." + $0) }
    }

    /// Pages that are never allowed: the Shorts and Reels players.
    func isBlocked(_ url: URL) -> Bool {
        let path = url.path.lowercased()
        switch self {
        case .youtube:
            return path == "/shorts" || path.hasPrefix("/shorts/")
                || path.hasSuffix("/shorts") || path.hasSuffix("/shorts/") // a channel's Shorts tab
        case .instagram:
            // The swipe player and Reels tabs. A single /reel/<id> is an ordinary
            // post (see instagram.js for the stricter switch).
            return path == "/reels" || path.hasPrefix("/reels/")
                || path.hasSuffix("/reels") || path.hasSuffix("/reels/")
        }
    }

    /// The deep link the widgets use, e.g. dfs://youtube
    init?(deepLink url: URL) {
        guard url.scheme == "dfs", let host = url.host, let site = Site(rawValue: host) else { return nil }
        self = site
    }
}
