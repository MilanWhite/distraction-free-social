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

    /// Which site this app is. The YouTube and Instagram apps are built from the
    /// same code; each sets DFSSite in its Info.plist (see project.yml).
    static let current: Site =
        Site(rawValue: Bundle.main.object(forInfoDictionaryKey: "DFSSite") as? String ?? "") ?? .youtube

    /// URL scheme each app registers, so one can hand a link to the other:
    /// dfs-youtube://open?u=<link>, dfs-instagram://open?u=<link>
    var appScheme: String { "dfs-" + rawValue }

    func handoffURL(for link: URL) -> URL? {
        var c = URLComponents()
        c.scheme = appScheme
        c.host = "open"
        c.queryItems = [URLQueryItem(name: "u", value: link.absoluteString)]
        return c.url
    }

    /// The link inside a handoff URL from the other app, if it belongs to this site.
    func link(fromHandoff url: URL) -> URL? {
        guard url.scheme == appScheme,
              let value = URLComponents(url: url, resolvingAgainstBaseURL: false)?
                .queryItems?.first(where: { $0.name == "u" })?.value,
              let link = URL(string: value), owns(link)
        else { return nil }
        return link
    }
}
