# Social

A personal iPhone app that shows mobile YouTube and Instagram with **no Shorts, no Reels and no ads**, and nothing else. Two web views, a two-button bar and home-screen widgets. It's built for free on GitHub Actions and installed with SideStore using a free Apple account.

**Setup, start to finish:** [docs/SETUP.md](docs/SETUP.md). Research and design notes: [docs/PLAN.md](docs/PLAN.md).

## Everyday use

- **Edit filters:** `App/Filters/youtube.js`, `App/Filters/instagram.js`, `App/Filters/blocklist.json`
- **Check filters on Windows:** `npm install` once, then `npm test`
- **Try filters in Safari on the phone:** `npm run userscripts`, then copy `userscripts/*.user.js` into the Userscripts extension
- **Build:** any push that changes the app makes GitHub Actions build `Social.ipa`. Push a tag (`v1.0.1`) to also publish it as a Release.
- **Install or update:** open the `.ipa` with SideStore on the phone.

## In the app

- Tap **YouTube** / **Instagram** to switch. Tap the one you're on to reload it.
- Widgets: "YouTube", "Instagram", "YouTube and Instagram".
- Deep links: `dfs://youtube`, `dfs://instagram`.
