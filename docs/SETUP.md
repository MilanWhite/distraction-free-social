# Setup guide: from this repo to the app on your iPhone

Everything here is free. You need:
- a Windows PC
- a USB cable for the iPhone
- a GitHub account (you have one)
- a free Apple Account

The PC is only needed once, at the start. After that, everything happens on the phone.

How the pieces fit:

```
GitHub (free Mac in the cloud) ──builds──► Social.ipa ──download on phone──► SideStore installs it
                                                                       SideStore re-signs it every few days
                                                                       (a daily Shortcuts automation does this)
```

---

## Part A: Build the app (on the PC, about 15 min)

### A1. Get the first build

The build runs by itself every time code that affects the app is pushed.

1. Open the repo on github.com → **Actions** tab → **Build IPA**.
2. Wait for the run to go green (about 5–10 min).
3. If it goes red, open the failed step and send me the red error lines. This was the first time the Swift code compiled on a real Mac, so a small fix is possible.

You can also start a build any time: **Actions** → **Build IPA** → **Run workflow**.

### A2. Publish a build you can download on the phone

A green run's `.ipa` is attached to the run as a zip. Downloading that on a phone is clumsy, so publish it as a Release instead.

1. In a terminal in this folder, run:
   ```powershell
   git tag v1.0.0
   ```
   ```powershell
   git push origin v1.0.0
   ```
2. GitHub builds again and attaches `Social.ipa` to a Release named `v1.0.0`. It appears on the repo's **Releases** page.

### A3. Private or public repo (your choice; both are free)

- **Private (now):** the free plan gives 2,000 build minutes a month, and Mac minutes count 10×. That's about 200 Mac minutes, or roughly 20 builds a month. Plenty, since you only build when you change something. To download on the phone, you sign in to github.com in Safari once.
- **Public:** unlimited free minutes, and the download link works without signing in. Nothing secret is in this repo.

---

## Part B: Install SideStore (PC + iPhone, one time, about 20 min)

SideStore is the app that installs Social with your free Apple Account and re-signs it before Apple's 7-day limit runs out.

### B1. Choose the Apple Account

Use your normal one, or (recommended) make a free second one at account.apple.com just for this. It's typed into a third-party tool (iloader), so a separate account keeps your main password out of it. It needs two-factor authentication, which uses your phone number.

### B2. On the iPhone: install LocalDevVPN

1. Install **LocalDevVPN** from the App Store (free).
2. Open it, tap **Connect**, and allow it to add a VPN configuration.

It's not a real VPN: nothing leaves your phone. It lets SideStore talk to the phone's own install service without a computer.

### B3. On the PC: install the USB driver and iloader

1. Install **iTunes for Windows** from apple.com. iloader needs Apple's USB driver, which comes with it. You never have to open iTunes.
2. Download **iloader** for Windows (the `.msi`) from its official page, [github.com/nab138/iloader](https://github.com/nab138/iloader) → Releases, and install it.
   - Only use that page or iloader.app; copies elsewhere aren't official.
   - It needs 64-bit Windows (not Windows on ARM).

### B4. Install SideStore with iloader

1. Plug the iPhone into the PC and unlock it. Tap **Trust** and enter your passcode.
2. Open iloader and sign in with the Apple Account from B1.
3. Choose **Install SideStore (Stable)**. Keep the phone plugged in and unlocked until it says it's done.
   - iloader also creates and copies the **pairing file**. That file is what lets SideStore work later without the PC.

### B5. On the iPhone: allow it to run

1. Settings → Privacy & Security → **Developer Mode** → On → **Restart**. After the restart, tap **Turn On** and enter your passcode.
2. Settings → General → **VPN & Device Management** → under *Developer App*, tap your Apple Account → **Trust**.
3. Open **LocalDevVPN** and make sure it says connected.
4. Open **SideStore** and sign in with the same Apple Account.
5. In SideStore → **My Apps**, tap the **7 DAYS** button next to SideStore. If it refreshes without an error, SideStore is fully working.

You can unplug from the PC now. You only need it again in the cases listed in Part G.

---

## Part C: Install Social (iPhone, about 5 min)

1. In Safari, open the repo's **Releases** page. Sign in to GitHub first if the repo is private.
2. Tap `v1.0.0` → `Social.ipa`, then download it. It goes to Files → Downloads.
3. Make sure LocalDevVPN is connected.
4. Open SideStore → **My Apps** → **+** (top left) → Files → Downloads → `Social.ipa`.
5. If SideStore asks about app extensions, **keep** them. The home-screen widgets are an extension.
6. Open **Social** and sign in:
   - **YouTube:** tap the profile icon → Sign in. Do this first. Google is the sign-in most likely to object to an app. If it shows "This browser or app may not be secure", send me a screenshot.
   - **Instagram:** sign in normally.
   - Both logins are remembered from then on.

**Free account limits that apply:**
- **3 sideloaded apps at once:** SideStore + Social = 2, so you have one spare.
- **10 App IDs per 7 days:** Social uses 2 (the app + its widgets). Updating Social reuses them. Only an app with a new bundle ID uses more.

### Widgets

Long-press the home screen → **Edit** → **Add Widget** → search **Social** → choose one:
- **YouTube** (small)
- **Instagram** (small)
- **YouTube and Instagram** (medium)

Tapping a widget opens Social on that site.

If widgets ever don't appear, use this fallback instead, which costs no App IDs:
1. In **Shortcuts**, make a new shortcut with one action: **Open URLs** → `dfs://youtube`.
2. Tap the share icon → **Add to Home Screen**, and choose any name and icon.
3. Do the same for `dfs://instagram`.

---

## Part D: Automatic re-signing

Apple's free signing lasts 7 days. SideStore can renew it on the phone by itself, but it needs three things at that moment:
- LocalDevVPN connected
- SideStore running
- your phone online

Set it up once and it runs daily. That leaves six days of slack if some runs fail (for example, because the phone was off).

### D1. Turn on background refresh

Settings → General → **Background App Refresh** → On, and make sure **SideStore** is switched on in that list. SideStore will then also try to refresh by itself in the background. That's a bonus, not something to rely on.

### D2. Build the refresh shortcut

Open **Shortcuts** → **+** → name it `Refresh SideStore`, then add these actions in order. Type each name into the action search box.

1. **LocalDevVPN → Connect** (search "LocalDevVPN"; it may be called *Start* or *Connect* depending on the version)
2. **Wait** → 5 seconds
3. **Open URLs** → `sidestore://`

   This one matters. On current iOS versions, **Refresh All Apps** fails with "not signed in" unless SideStore is open. Opening it first is the known fix.
4. **Wait** → 10 seconds
5. **SideStore → Refresh All Apps**
6. **Wait** → 30 seconds
7. **Go to Home Screen** (optional, so SideStore doesn't stay on screen)

Leave LocalDevVPN connected afterwards. It only carries traffic between the phone and itself, so it costs nothing. The one exception: if you use another VPN, add **LocalDevVPN → Disconnect** as the last action.

Run the shortcut once by hand. In SideStore → My Apps, the counters should be back to about **7 DAYS**.

### D3. Make it run every day

1. In Shortcuts → **Automation** → **+** → **Time of Day**.
2. Pick a time when your phone is usually **unlocked and in use**, for example 8 pm. Opening SideStore can fail while the phone is locked.
3. Set **Daily** and **Run Immediately**, and turn **Notify When Run** off.
4. Choose the `Refresh SideStore` shortcut.

It needs no other upkeep. Refresh All Apps renews **SideStore itself as well as Social**, so neither expires.

**If you ever see an app expire:** open LocalDevVPN (Connect), open SideStore, and tap **Refresh All**. Nothing is lost; your logins stay.

---

## Part E: Updating Social later (only when you want to)

1. Edit the code (filters live in `App/Filters/`).
2. Run `npm test`, then push.
3. Tag a release so it's downloadable:
   ```powershell
   git tag v1.0.1
   ```
   ```powershell
   git push origin v1.0.1
   ```
4. On the phone, download the new `Social.ipa` and open it with SideStore (**+** → Files). It installs over the old one and keeps your logins.

To try filter changes in Safari before building:
1. On the PC, run `npm run userscripts`.
2. Copy the two files from `userscripts/` into the **Userscripts** Safari extension's folder on your phone.

---

## Part F: What it costs

| Item | Cost |
|---|---|
| GitHub (repo + Mac builds) | $0 (within the free plan) |
| Apple Account (free signing) | $0 |
| SideStore, LocalDevVPN, iloader, iTunes | $0 |
| Servers, hosting, subscriptions | none exist |

---

## Part G: The only things that can need you

Being honest about "no upkeep": with free signing, these are the cases where you'd have to act.

| What happens | What to do |
|---|---|
| A daily refresh keeps failing and an app expires | Connect LocalDevVPN → open SideStore → **Refresh All** |
| A big iOS update or a phone reset breaks the pairing file (SideStore errors when refreshing) | Plug into the PC → iloader → sign in → replace the pairing file (or reinstall SideStore), about 5 min. Social and its logins stay. |
| You change your Apple Account password | Sign in to SideStore again |
| SideStore itself expires (only if refreshes failed for a full 7 days) | Redo Part B4–B5 with the PC, then re-add Social (Part C) |
| Instagram or YouTube change their sites and something slips through | Tell me what you see; it's usually a one-line filter change, then Part E |

Removing the weekly limit entirely would take a paid Apple developer account ($99/year). That isn't needed for any of this.

---

## Part H: Troubleshooting

- **SideStore says it can't connect / "invalid pairing"**: is LocalDevVPN connected? Are you on Wi-Fi or mobile data? If both are fine, replace the pairing file with iloader (Part G).
- **"Refresh All Apps" says not signed in**: open SideStore first (that's why the shortcut opens `sidestore://`), then retry.
- **"Maximum app ID limit reached"**: you installed or tried too many different apps this week. Wait for the 7-day window to pass. Don't change the bundle IDs in `project.yml`.
- **A video shows a black screen**: tap **YouTube** in the bottom bar once. Tapping the tab you're already on reloads it.
- **Google sign-in refused**: send me the exact message.
- **The build on GitHub fails**: send me the red lines from the failed step.

Sources for the SideStore steps:
- [SideStore install docs](https://docs.sidestore.io/docs/installation/install)
- [iloader](https://github.com/nab138/iloader)
- [SideStore issue #1584](https://github.com/SideStore/SideStore/issues/1584): Refresh All Apps needs SideStore running on current iOS
- [`sidestore://` shortcut fix](https://ifixzone.net/fix-sidestore-auto-refresh-shortcut-sidestore-url/)
