import Foundation

/// The site scripts (filters and page tweaks). A copy ships inside the app, and
/// newer copies are downloaded from GitHub, so a script fix only needs a push and
/// reopening the app, not a rebuild and reinstall.
///
/// Order of preference: the last good download, then the copy built into the app.
enum Scripts {
    static var files: [String] { [Site.current.rawValue + ".js", "blocklist.json"] }

    /// Where to download from (DFSScriptsURL in Info.plist, see project.yml).
    private static var baseURL: URL? {
        (Bundle.main.object(forInfoDictionaryKey: "DFSScriptsURL") as? String).flatMap(URL.init(string:))
    }

    private static var cacheDir: URL {
        let dir = FileManager.default.urls(for: .applicationSupportDirectory, in: .userDomainMask)[0]
            .appendingPathComponent("Scripts", isDirectory: true)
        try? FileManager.default.createDirectory(at: dir, withIntermediateDirectories: true)
        return dir
    }

    /// Downloads from an older install could be stale; start fresh on each new build.
    private static func clearCacheIfNewBuild() {
        let build = Bundle.main.object(forInfoDictionaryKey: "CFBundleVersion") as? String ?? ""
        if UserDefaults.standard.string(forKey: "scriptsBuild") != build {
            try? FileManager.default.removeItem(at: cacheDir)
            UserDefaults.standard.set(build, forKey: "scriptsBuild")
        }
    }

    /// The best copy available right now.
    static func text(_ file: String) -> String? {
        clearCacheIfNewBuild()
        if let downloaded = try? String(contentsOf: cacheDir.appendingPathComponent(file), encoding: .utf8) {
            return downloaded
        }
        let parts = file.split(separator: ".", maxSplits: 1).map(String.init)
        guard parts.count == 2,
              let url = Bundle.main.url(forResource: parts[0], withExtension: parts[1], subdirectory: "Filters")
        else { return nil }
        return try? String(contentsOf: url, encoding: .utf8)
    }

    /// Fetches the latest copies. Returns true if any of them changed.
    static func update(timeout: TimeInterval) async -> Bool {
        guard let baseURL else { return false }
        clearCacheIfNewBuild()
        async let a = fetch(files[0], from: baseURL, timeout: timeout)
        async let b = fetch(files[1], from: baseURL, timeout: timeout)
        let results = await [a, b]
        return results.contains(true)
    }

    private static func fetch(_ file: String, from baseURL: URL, timeout: TimeInterval) async -> Bool {
        // raw.githubusercontent.com caches files for a few minutes; a changing
        // query string gets the newest version.
        guard var parts = URLComponents(url: baseURL.appendingPathComponent(file), resolvingAgainstBaseURL: false)
        else { return false }
        parts.queryItems = [URLQueryItem(name: "t", value: String(Int(Date().timeIntervalSince1970)))]
        guard let url = parts.url else { return false }
        let request = URLRequest(url: url, cachePolicy: .reloadIgnoringLocalAndRemoteCacheData, timeoutInterval: timeout)
        guard let (data, response) = try? await URLSession.shared.data(for: request),
              (response as? HTTPURLResponse)?.statusCode == 200,
              let body = String(data: data, encoding: .utf8),
              isValid(file, body)
        else { return false } // offline, GitHub down, or a bad file: keep what we have
        let changed = body != text(file)
        // Always keep the latest good download (also proves downloading works).
        try? data.write(to: cacheDir.appendingPathComponent(file), options: .atomic)
        return changed
    }

    /// Never install something that isn't one of our files (an error page, say).
    private static func isValid(_ file: String, _ body: String) -> Bool {
        if file.hasSuffix(".json") {
            return (try? JSONSerialization.jsonObject(with: Data(body.utf8))) is [Any]
        }
        return body.contains("window.__dfs") // every site script sets its own __dfs… guard flag
    }
}
