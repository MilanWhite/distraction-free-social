# YouTube and Instagram, without Shorts, Reels or ads

Two personal iPhone apps, **YouTube** and **Instagram**. Each shows its mobile website full screen with **no Shorts, no Reels and no ads**, and nothing else. Both are built from the same small codebase. It's built for free on GitHub Actions and installed with SideStore using a free Apple account.

**Setup, start to finish:** [docs/SETUP.md](docs/SETUP.md). Research and design notes: [docs/PLAN.md](docs/PLAN.md).

## Everyday use

- **Edit filters:** `App/Filters/youtube.js`, `App/Filters/instagram.js`, `App/Filters/blocklist.json`
- **Check filters on Windows:** `npm install` once, then `npm test`
- **Try filters in Safari on the phone:** `npm run userscripts`, then copy `userscripts/*.user.js` into the Userscripts extension
- **Build:** any push that changes the app makes GitHub Actions build `Social.ipa`. Push a tag (`v1.0.1`) to also publish it as a Release.
- **Install or update:** open each `.ipa` with SideStore on the phone.
- **Icons:** `node tools/make-icons.js` redraws `Targets/*/Assets.xcassets`.

## In the apps

- Each app opens straight onto its site. There are no extra bars or gestures, apart from Safari's own swipe from the left edge to go back.
- A YouTube link tapped in Instagram opens in the YouTube app, and the other way round (`dfs-youtube://open?u=…`, `dfs-instagram://open?u=…`).
