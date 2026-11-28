# Social: a free, minimal SociaLite replacement

> **Update (v2):** the single app with a bottom bar and widgets became two separate apps, **YouTube** and **Instagram**. They're built from the same code and have icons matching the official ones. Widgets were dropped because iPhone widgets can't be icon-sized. Where this report mentions the bottom bar or widgets, that describes v1. Setup is in [SETUP.md](SETUP.md).

Research report and build plan. Written 2026-11-27.

## The short version

**Build it as a small native iPhone app (Swift), not React Native/Expo.** The app is two web views and two buttons. Everything that needs ongoing care (hiding Shorts and Reels, blocking ads) lives in two plain JavaScript files that you can edit and test on Windows. GitHub's Mac machines build the app for free. SideStore installs it with your free Apple account and re-signs it every week.

What already exists in this repo (all written and checked during this research):

| Piece | File(s) | Status |
|---|---|---|
| YouTube filter (Shorts + ads) | `App/Filters/youtube.js` | **Tested on the live mobile YouTube site** |
| Instagram filter (Reels + ads + suggested) | `App/Filters/instagram.js` | Reels blocking tested on the live signed-in site; feed ad hiding tested only on a simulated feed (the test account had no ads) |
| Network ad/tracker blocking rules | `App/Filters/blocklist.json` | Tested against real ad URLs seen on YouTube |
| The app (2 web views + bottom bar) | `App/*.swift` | Written, **not compiled yet** (needs a Mac or CI) |
| Home-screen widgets | `Widget/Widgets.swift` | Written, not compiled yet |
| Xcode project definition | `project.yml` | Valid YAML; turned into an Xcode project on CI |
| Cloud build to `.ipa` | `.github/workflows/build.yml` | Written, not run yet |
| Filter checks you can run on Windows | `tools/test-filters.js` | `npm test`: 32/32 pass |

Total recurring cost: **$0**.

---

## 1. What I tested and what happened

All tests below ran against the real mobile YouTube site (m.youtube.com) in a phone-sized browser.

| Test | Result |
|---|---|
| Find how Shorts appear on mobile YouTube | Shorts are list items linking to `/shorts/…`, a **Shorts** button in the bottom bar, and a **Shorts** tab on channel pages. |
| Hide Shorts with CSS | On a search for "cooking": all Shorts hidden, every normal video still visible, bottom bar shows only **Home** and **You**. Channel pages lose their Shorts tab. Screenshot looked like normal YouTube. |
| Block navigation to Shorts | Tapping a Short does nothing. Any jump to `/shorts/…` or `/@channel/shorts` goes to the home page instead. |
| Find where ads come from | The video page carries ad instructions inside the player data (`adPlacements`, `playerAds`, `adBreakHeartbeatParams`). On first load they arrive in a page variable. When you tap another video they arrive in a `/youtubei/v1/get_watch` request. |
| Strip ad data before the player reads it | Tried on 4 different videos in a row. Each time 3 ad fields were removed, **no ad played**, and the video was already 6–7 s in after 7 s (no pre-roll). |
| Fallback ad skipper | While testing, a real 15 s pre-roll ad started. The fallback (mute, jump to end, press Skip) removed it in under a second and the real video played. |
| Network blocking rules | Rules block the ad/tracker URLs YouTube actually requested (doubleclick, googlesyndication, `/api/stats/ads`, `/pagead/`) and leave video, images, search and sign-in alone. |
| Instagram | Signed-out Instagram shows almost nothing, and I don't sign in to accounts. So the Instagram script was tested on a simulated feed (sponsored, "Ad", suggested, late-loading and normal posts, Reels navigation). It needs a check on your signed-in phone (step 6). |

---

## 2. How it works

```
┌────────────────────────────── iPhone ──────────────────────────────┐
│  Social app                                                         │
│  ┌───────────────────────────────────────────────────────────────┐ │
│  │ YouTube web view (m.youtube.com)   Instagram web view         │ │
│  │   + youtube.js at page start         + instagram.js           │ │
│  │   + blocklist.json (network)         + blocklist.json         │ │
│  │ Both stay alive. Switching only changes which one is visible.  │ │
│  └───────────────────────────────────────────────────────────────┘ │
│  [   YouTube   |   Instagram   ]   ← the only app UI               │
│                                                                     │
│  Widgets: "YouTube", "Instagram", "Both" → dfs://youtube etc.       │
│  SideStore + LocalDevVPN: signs the app, re-signs it every week     │
└─────────────────────────────────────────────────────────────────────┘
        ▲ install .ipa
┌───────┴────────── GitHub (free) ──────────┐      ┌──── Your PC ────┐
│ push → Mac runner → XcodeGen → xcodebuild │ ◄─── │ VS Code, git,   │
│ → unsigned Social.ipa (artifact/release)  │      │ npm test        │
└───────────────────────────────────────────┘      └─────────────────┘
```

### How each requirement is met

**YouTube and Instagram inside one app, looking like the browser versions.** Each site loads its real mobile website. The app presents itself as iPhone Safari, so you get exactly the layout you'd see in Safari. Nothing is restyled; things are only hidden.

**No Shorts.** Three layers: CSS hides Shorts items, shelves, the bottom-bar button and channel tabs before they draw. The script stops in-page navigation to Shorts pages. The app itself refuses to load any `/shorts` URL (for example from a shared link).

**No Reels.** Same three layers on Instagram. Checked on the live signed-in site:
- The endless swipe player (`/reels/…`) is always blocked.
- The ways into it are hidden: the Reels button in the bottom bar, each profile's Reels tab, and the "Original audio" link (it opens `/reels/audio/…`, a list of Reels).
- The Explore grid is hidden, but Explore's search still works.
- Posts from accounts you don't follow are removed from the home feed. That's "Suggested for you", where most feed Reels come from.
- A single video (`/reel/<id>`) opens as one ordinary post with no swiping onward, so it is allowed, like a friend's video in your feed.
- A reel a friend sends you in a chat opens in a full-screen swipe viewer without changing the address. That viewer is locked to the reel you opened. Swiping does nothing, and Instagram can't move on to the next reel when this one ends.

Two switches at the top of `instagram.js` control this:
- `HIDE_SUGGESTED_POSTS = true`
- `HIDE_ALL_VIDEO_POSTS = false` (set `true` for no videos at all, including single ones)

**No ads on YouTube.** Three layers:
1. Ad data is stripped from the player's data before the player reads it. This is the same method uBlock Origin uses, and it was tested above.
2. A fallback watches for an ad that slipped through, then mutes it, jumps to its end and presses Skip.
3. Ad and tracking requests are blocked at the network level with Apple's built-in content-blocker engine (the same one Safari ad blockers use).

**No ads on Instagram.** The home feed arrives as JSON where every item says what it is: a post (`media`), an ad (`ad`), a suggested post, a "suggested accounts" box, and so on. The script removes ads and suggested items from that data before Instagram draws anything, the same idea as on YouTube. SociaLite's ads flashed by; these never reach the screen. Sponsored stories are skipped automatically.

Removing items from the data, rather than hiding them on the page, is deliberate. Instagram's feed only keeps a few posts in the page and works out the scroll space from their heights. Hiding posts in the page broke that: after a while the feed turned into an endless black area. This was tested on a real feed: 90 posts over 125 scroll steps, never a blank screen, and no suggested posts or ads shown.

**Widgets.** One widget extension contains three widgets: a small "YouTube" one, a small "Instagram" one, and a medium one with both. Tapping opens the app straight to that site. They are static, so they never refresh, use no battery and need no shared storage. (Shared storage, called App Groups, is the part free signing handles worst.)

**Minimal, no gestures.** The entire app UI is a thin bar with two words. Tapping the other site switches to it and pauses whatever was playing. Tapping the site you're already on reloads it. There are no custom swipes, no animations, no onboarding, no settings screen, no screen-time features. The only gesture is Safari's own swipe from the left edge to go back. It's one line in `Browser.swift` if you want it off.

**The black-video bug.** This kind of bug usually has one of two causes, and both are handled:
1. *The app rebuilds the page when you switch.* Here, both web views are created once and kept for the app's whole life; switching only toggles visibility.
2. *iOS kills the page's web process while the app is in the background.* The app reloads when iOS reports this. It also checks both pages each time the app comes back to the foreground. If it ever still happens, tapping the YouTube button once reloads.

**Logins persist.** Cookies are stored in the app's permanent web storage, so you sign in once. Weekly re-signing by SideStore keeps the app's data.

**$0, local, no servers.** There's no backend, database or hosting. Builds run on GitHub's free runners. Signing uses a free Apple account.

### Why native Swift instead of React Native/Expo

I started from your Expo plan and switched for these reasons:

- **Less to go wrong.** The app is under 400 lines of Swift (comments included) with zero dependencies. Expo would add a JavaScript runtime, a bundler, CocoaPods and dozens of packages to show two web pages.
- **Ad blocking needs native APIs anyway.** `react-native-webview` doesn't expose Apple's content-blocker rules, so you'd have to patch it in native code.
- **Widgets need native code anyway.** A widget is always a separate Swift extension. Expo's widget package also sets up App Groups, which free signing handles badly.
- **No Windows advantage.** Neither option can build or run an iPhone app on Windows. Both need the cloud Mac.
- **Your edits are still JavaScript.** All the ongoing work (the filters) is plain JavaScript and CSS, edited in VS Code and tested on Windows.
- **Direct control over the black-screen bug.** Its fixes live in WebKit settings that Swift reaches directly.

If you'd rather use Expo anyway, the same filter files work unchanged with `injectedJavaScriptBeforeContentLoaded`, and `onContentProcessDidTerminate` covers the process-killed case. The rest of this plan stays the same apart from the build step.

---

## 3. Step-by-step implementation

The complete, current setup steps are in **[SETUP.md](SETUP.md)**:
- building
- installing SideStore from Windows
- installing Social
- automatic re-signing
- updating
- troubleshooting

---

## 4. Concerns and risks (most important first)

1. **Google sign-in inside the app.** Google officially discourages signing in from embedded web views and detects them mainly by the browser's user-agent string. The app identifies itself exactly like iPhone Safari (same engine, same string), which is the standard workaround. SociaLite is built the same way and supported YouTube sign-in. **This is the first thing to test after installing.** If Google still refuses, tell me the exact message; there are further options to try.
2. **YouTube will change things.** The ad fields being stripped have kept the same names for years, and uBlock Origin relies on them too. But YouTube also experiments with *server-side ad insertion*, where the ad is stitched into the video stream itself. Nothing on any platform blocks that cleanly. The fallback skipper still catches it whenever the player marks the ad. Expect to adjust a selector a few times a year. Each fix is a one-line CSS or JavaScript change.
3. **The Instagram filter is unverified on a real feed** (see step 6). Matching by visible text ("Sponsored", "Follow") is fairly robust, but it's English-only. If your Instagram is in another language, add those words.
4. **The Swift code has never been compiled.** There's no Swift toolchain for iOS on Windows. I kept the code small and conventional, but the first CI run is the real check.
5. **Free signing is fragile by nature.** It depends on Apple keeping free provisioning, SideStore keeping up with iOS updates, and LocalDevVPN working. A major iOS update can break the pairing file; you'd redo step 2 with iloader in about 10 minutes, and nothing about Social changes. A paid developer account ($99/yr) removes the weekly refresh entirely. It's not needed, just the escape hatch.
6. **Widgets under free signing.** Some guides say widgets "may not work correctly" when free-signed. That's mostly about widgets that need App Groups, which these don't. The Shortcuts fallback in step 5 covers it either way.
7. **Terms of service.** Blocking ads breaks YouTube's terms, as does any ad blocker. For personal viewing the practical risk is an anti-adblock warning, not an account ban. It hasn't been seen on mobile web so far.

### Deliberately left out (to stay minimal)

Settings screen, screen-time or usage tracking, custom swipes or animations, onboarding, background audio, an Instagram "Following-only" mode, a self-hosted SideStore update feed, over-the-air updates, analytics, and any server.

Each is easy to add later if you find you actually miss it. For example, background audio is one Info.plist key, and a SideStore source feed is one JSON file if the repo goes public.

---

## 5. File map

```
App/
  App.swift          app entry, the two web views, the bottom bar
  Browser.swift      creates/keeps the web views, link rules, crash recovery
  Site.swift         per-site URLs, allowed domains, blocked paths
  Filters/
    youtube.js       Shorts + ads (runs at page start)
    instagram.js     Reels + ads + suggested posts
    blocklist.json   network ad/tracker rules
  Assets.xcassets/   app icon (regenerate: node tools/make-icon.js, or drop in your own 1024px PNG)
Widget/
  Widgets.swift      three static widgets → dfs://youtube, dfs://instagram
project.yml          Xcode project definition (XcodeGen)
.github/workflows/build.yml   cloud build → Social.ipa
tools/test-filters.js         npm test
```

Link behaviour:
- YouTube links tapped in Instagram (and vice versa) open in the other tab.
- Every other website opens in Safari.
- App-store banners and `instagram://`/`youtube://` app links are ignored, so nothing tries to bounce you into the official apps.

---

## Sources

- SideStore: [github.com/SideStore/SideStore](https://github.com/SideStore/SideStore), [docs.sidestore.io](https://docs.sidestore.io/)
- iloader (installs SideStore + pairing file from Windows): [github.com/nab138/iloader](https://github.com/nab138/iloader)
- Shortcut refresh flow and the `sidestore://` fix: [fanonym/sidestore-auto-refresh release notes](https://github.com/fanonym/sidestore-auto-refresh/releases/tag/v3.0.2.1), [iFixZone guide](https://ifixzone.net/fix-sidestore-auto-refresh-shortcut-sidestore-url/)
- Free-account App ID limits and extensions: [AltStore FAQ: App IDs](https://faq.altstore.io/altstore-classic/app-ids)
- Apple content blocking in web views: [WKContentRuleList](https://developer.apple.com/documentation/webkit/wkcontentrulelist), [WKContentRuleListStore](https://developer.apple.com/documentation/webkit/wkcontentruleliststore)
- Google's embedded web view policy: [Google Developers Blog (2021)](https://developers.googleblog.com/en/upcoming-security-changes-to-googles-oauth-20-authorization-endpoint-in-embedded-webviews/)
- YouTube server-side ad insertion tests: [AlternativeTo news](https://alternativeto.net/news/2024/6/youtube-is-testing-server-side-ad-injection-to-counteract-ad-blockers)
- Expo widgets (considered, not used): [Expo blog](https://expo.dev/blog/ios-widgets-and-live-activities-in-expo), [expo-apple-targets](https://github.com/EvanBacon/expo-apple-targets)
- XcodeGen: [github.com/yonaskolb/XcodeGen](https://github.com/yonaskolb/XcodeGen)
