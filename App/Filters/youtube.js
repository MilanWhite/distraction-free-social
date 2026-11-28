// Runs at document start in the YouTube web view (m.youtube.com).
// Three jobs: hide Shorts, keep you off /shorts/ pages, remove ads.
(() => {
  if (window.__dfsYouTube) return;
  window.__dfsYouTube = true;

  // 1. Hide Shorts and ad slots with CSS. Hidden before they paint.
  const css = `
    ytm-pivot-bar-item-renderer:has(.pivot-shorts),
    yt-tab-shape[tab-title="Shorts"],
    ytm-reel-shelf-renderer,
    ytm-shorts-lockup-view-model,
    ytm-shorts-lockup-view-model-v2,
    ytm-video-with-context-renderer:has(a[href^="/shorts/"]),
    ytm-rich-item-renderer:has(a[href^="/shorts/"]),
    ytm-compact-video-renderer:has(a[href^="/shorts/"]),
    ytm-rich-section-renderer:has(ytm-reel-shelf-renderer, ytm-shorts-lockup-view-model, ytm-shorts-lockup-view-model-v2),
    ytm-item-section-renderer:has(> lazy-list > ytm-reel-shelf-renderer),
    grid-shelf-view-model:has(a[href^="/shorts/"]),
    ytm-chip-cloud-chip-renderer:has(a[href*="shorts"]),
    ad-slot-renderer,
    ytm-ad-slot-renderer,
    ytm-rich-item-renderer:has(ad-slot-renderer),
    ytm-promoted-sparkles-web-renderer,
    ytm-promoted-video-renderer,
    ytm-companion-ad-renderer,
    ytm-companion-slot,
    ytm-paid-content-overlay-renderer,
    ytm-mealbar-promo-renderer,
    ytm-statement-banner-renderer,
    .ytp-ad-overlay-container,
    .ytp-ad-module ~ .ytp-ad-text { display: none !important; }
  `;
  const addStyle = () => {
    const s = document.createElement('style');
    s.id = 'dfs-style';
    s.textContent = css;
    (document.head || document.documentElement).appendChild(s);
  };
  if (document.documentElement) addStyle();
  else document.addEventListener('DOMContentLoaded', addStyle);

  // 2. Never land on a Shorts page. YouTube is a single-page app, so watch
  //    link taps and history changes as well as the initial URL.
  // /shorts/<id>, plus a channel's Shorts tab like /@name/shorts
  const isShorts = (url) => /^\/shorts(\/|$)|^\/[^/]+(\/[^/]+)?\/shorts\/?$/.test(new URL(url, location.href).pathname);
  const leaveShorts = () => { if (isShorts(location.href)) location.replace('/'); };
  leaveShorts();
  for (const fn of ['pushState', 'replaceState']) {
    const orig = history[fn];
    history[fn] = function (state, title, url) {
      if (url && isShorts(url)) return orig.call(this, state, title, '/');
      return orig.apply(this, arguments);
    };
  }
  window.addEventListener('popstate', leaveShorts);
  document.addEventListener('click', (e) => {
    const a = e.target.closest && e.target.closest('a[href]');
    if (a && isShorts(a.getAttribute('href'))) { e.preventDefault(); e.stopImmediatePropagation(); }
  }, true);

  // 3a. Strip ad data out of YouTube's JSON before the player sees it.
  //     This is the same idea as uBlock Origin's json-prune rules.
  const AD_KEYS = ['adPlacements', 'adSlots', 'playerAds', 'adBreakHeartbeatParams'];
  const prune = (obj) => {
    if (!obj || typeof obj !== 'object') return obj;
    for (const k of AD_KEYS) if (k in obj) delete obj[k];
    if (obj.playerResponse) prune(obj.playerResponse);
    if (Array.isArray(obj)) obj.forEach(prune); // some endpoints return arrays
    return obj;
  };
  // Each hook is independent, so one failing can't switch off the others.
  try {
    const origParse = JSON.parse;
    JSON.parse = function () { return prune(origParse.apply(this, arguments)); };
  } catch (_) {}
  try {
    const origJson = Response.prototype.json;
    Response.prototype.json = function () { return origJson.call(this).then(prune); };
  } catch (_) {}
  // The first page load hands the player its data through a global variable
  // (`var ytInitialPlayerResponse = {...}`, checked on the live site).
  for (const name of ['ytInitialPlayerResponse', 'playerResponse']) {
    let value;
    try {
      Object.defineProperty(window, name, {
        configurable: true,
        get: () => value,
        set: (v) => { value = prune(v); },
      });
    } catch (_) {}
  }

  // 3b. Fallback: if an ad still starts (YouTube changes things often),
  //     mute it, jump to its end and press Skip. Tested on a live ad:
  //     a 15 s pre-roll was gone in under a second.
  let mutedByUs = false;
  setInterval(() => {
    const player = document.querySelector('.html5-video-player');
    const v = player && player.querySelector('video');
    if (!v) return;
    if (!player.classList.contains('ad-showing')) {
      if (mutedByUs) { v.muted = false; mutedByUs = false; }
      return;
    }
    if (!v.muted) { v.muted = true; mutedByUs = true; }
    if (isFinite(v.duration) && v.duration > 0) v.currentTime = v.duration;
    const skip = player.querySelector('.ytp-ad-skip-button, .ytp-ad-skip-button-modern, .ytp-skip-ad-button, [class*="skip-button"]');
    if (skip) skip.click();
  }, 300);

  // 4. Use the whole screen. YouTube's page already pads its bottom bar for the
  //    iPhone home indicator (env(safe-area-inset-bottom)), but that only takes
  //    effect with viewport-fit=cover, which YouTube leaves out.
  const coverViewport = () => {
    const m = document.querySelector('meta[name="viewport"]');
    if (m && !/viewport-fit/.test(m.content)) m.content = m.content.replace(/,?\s*$/, '') + ', viewport-fit=cover';
    return !!m;
  };
  if (!coverViewport()) {
    const mo = new MutationObserver(() => { if (coverViewport()) mo.disconnect(); });
    mo.observe(document.documentElement, { childList: true, subtree: true });
  }

  // 5. Tapping the YouTube logo or Home while already on Home: scroll to the top,
  //    or refresh if you're already at the top (like the YouTube app).
  document.addEventListener('click', (e) => {
    const t = e.target.closest && e.target.closest('ytm-home-logo, ytm-pivot-bar-item-renderer');
    if (!t || location.pathname !== '/') return;
    if (t.tagName !== 'YTM-HOME-LOGO' && !t.querySelector('.pivot-w2w')) return; // only the Home tab
    e.preventDefault();
    e.stopImmediatePropagation();
    if (window.scrollY > 0) window.scrollTo({ top: 0, behavior: 'smooth' });
    else location.reload();
  }, true);

  // 6. Two buttons at the top left of the player, fading in and out with
  //    YouTube's own controls (attached to the control overlay itself, since the
  //    button rows differ when signed in):
  //    - Down-arrow: shrink the video into the app's small player (bottom right)
  //      and go back to the page you came from. YouTube's site destroys the video
  //      when you leave its page, so the app plays it in a second, small page;
  //      this button asks the app to do that. Without the app (e.g. in Safari) it
  //      just goes back.
  //    - Picture-in-Picture: iPhone's floating window, which keeps playing even
  //      outside the app.
  const native = () => window.webkit && window.webkit.messageHandlers && window.webkit.messageHandlers.dfs;
  const tell = (msg) => { try { native().postMessage(msg); return true; } catch (_) { return false; } };
  const video = () => document.querySelector('.html5-video-player video');
  let lastTap = 0;
  const once = (fn) => () => { if (Date.now() - lastTap < 1000) return; lastTap = Date.now(); fn(); };

  const minimise = once(() => {
    const id = new URLSearchParams(location.search).get('v');
    const v = video();
    const t = v ? Math.floor(v.currentTime) : 0;
    if (id && native() && tell({ type: 'minimise', id, t })) {
      if (v) v.pause(); // the app takes over playback (and goes back)
    } else {
      history.back();
    }
  });
  // Only ever enters the floating window (iOS has its own button to bring it back).
  const enterPip = once(() => {
    const v = video();
    if (!v) return;
    if (v.webkitSupportsPresentationMode && v.webkitSupportsPresentationMode('picture-in-picture')) {
      if (v.webkitPresentationMode !== 'picture-in-picture') v.webkitSetPresentationMode('picture-in-picture');
    } else if (document.pictureInPictureEnabled && !document.pictureInPictureElement) {
      v.requestPictureInPicture().catch(() => {});
    }
  });

  const SVG = 'http://www.w3.org/2000/svg';
  // Built with DOM calls, not innerHTML: YouTube enforces Trusted Types.
  const iconButton = (cls, label, paths, onTap) => {
    const b = document.createElement('button');
    b.className = 'dfs-btn ' + cls;
    b.setAttribute('aria-label', label);
    const svg = document.createElementNS(SVG, 'svg');
    svg.setAttribute('viewBox', '0 0 24 24');
    svg.setAttribute('width', '26');
    svg.setAttribute('height', '26');
    for (const d of paths) {
      const p = document.createElementNS(SVG, 'path');
      p.setAttribute('d', d);
      svg.append(p);
    }
    b.append(svg);
    // Keep YouTube's overlay from treating the tap as "hide the controls" first.
    const stop = (e) => e.stopPropagation();
    b.addEventListener('touchstart', stop, { passive: true });
    b.addEventListener('pointerdown', stop);
    b.addEventListener('click', (e) => { e.stopPropagation(); e.preventDefault(); onTap(); });
    return b;
  };
  const addButtons = () => {
    if (window.__dfsMini) return;
    const overlay = document.querySelector('#player-control-overlay');
    if (!overlay || overlay.querySelector('.dfs-btn')) return;
    overlay.append(
      iconButton('dfs-min', 'Minimise video', ['M7.41 8.59 12 13.17l4.59-4.58L18 10l-6 6-6-6z'], minimise),
      iconButton('dfs-pip', 'Picture in picture', [
        'M21 3H3a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h18a2 2 0 0 0 2-2V5a2 2 0 0 0-2-2zm0 16H3V5h18v14z',
        'M19 11h-8v6h8v-6z'], enterPip));
  };
  const btnStyle = document.createElement('style');
  btnStyle.textContent = `
    .dfs-btn { position: absolute; top: 0; z-index: 100; width: 48px; height: 48px; padding: 0;
      border: 0; background: transparent; display: flex; align-items: center; justify-content: center;
      fill: #fff; filter: drop-shadow(0 0 2px rgba(0,0,0,.6)); transition: opacity .2s; }
    .dfs-min { left: 0; }
    .dfs-pip { left: 44px; }
    #player-control-overlay:not(.fadein) .dfs-btn { opacity: 0; pointer-events: none; }`;
  (document.head || document.documentElement).appendChild(btnStyle);
  new MutationObserver(addButtons).observe(document.documentElement, { childList: true, subtree: true });

  // 7. Tell the app when a video page opens here, so it can close the small
  //    player (one video at a time, like the YouTube app).
  if (!window.__dfsMini) {
    let lastPath = '';
    setInterval(() => {
      if (location.pathname === lastPath) return;
      lastPath = location.pathname;
      if (lastPath === '/watch') tell({ type: 'watching' });
    }, 300);
  }

  // 8. Remember how far down each list you were, and put you back there when you
  //    return (YouTube's site always returns to the top).
  if (!window.__dfsMini) {
    const key = () => 'dfsScroll:' + location.pathname + location.search;
    let frozenUntil = 0;
    let saveTimer;
    window.addEventListener('scroll', () => {
      if (location.pathname === '/watch' || Date.now() < frozenUntil) return;
      clearTimeout(saveTimer);
      saveTimer = setTimeout(() => sessionStorage.setItem(key(), String(Math.round(window.scrollY))), 150);
    }, { passive: true });
    // Opening a video: save now, and ignore the jump to the top that follows.
    document.addEventListener('click', (e) => {
      const a = e.target.closest && e.target.closest('a[href*="/watch"]');
      if (!a || location.pathname === '/watch') return;
      sessionStorage.setItem(key(), String(Math.round(window.scrollY)));
      frozenUntil = Date.now() + 1500;
    }, true);
    const restore = () => {
      if (location.pathname === '/watch') return;
      const y = Number(sessionStorage.getItem(key())) || 0;
      if (!y) return;
      frozenUntil = Date.now() + 1500;
      const start = Date.now();
      const tick = () => {
        if (document.documentElement.scrollHeight >= y + window.innerHeight || Date.now() - start > 4000) {
          window.scrollTo(0, y);
          setTimeout(() => { if (Math.abs(window.scrollY - y) > 50) window.scrollTo(0, y); }, 600);
          return;
        }
        setTimeout(tick, 100);
      };
      tick();
    };
    window.addEventListener('popstate', () => setTimeout(restore, 50));
  }

  // 9. The small player: the app loads the video page in a little web view with
  //    window.__dfsMini set. Show only the video, filling it, with sound on.
  if (window.__dfsMini) {
    const mini = document.createElement('style');
    mini.textContent = `
      html, body { background: #000 !important; overflow: hidden !important; }
      ytm-mobile-topbar-renderer, header, ytm-pivot-bar-renderer, #player-control-container,
      ytm-single-column-watch-next-results-renderer, .watch-below-the-player,
      ytm-engagement-panel, c3-toast, ytm-consent-bump-v2-renderer { visibility: hidden !important; }
      #player-container-id, #player, #movie_player, .html5-video-player {
        position: fixed !important; inset: 0 !important; width: 100vw !important; height: 100vh !important;
        margin: 0 !important; padding: 0 !important; z-index: 2147483000 !important; visibility: visible !important; }
      .html5-video-container { position: absolute !important; inset: 0 !important; width: 100% !important; height: 100% !important; }
      .ytp-unmute, [class*="unmute"] { display: none !important; }
      .html5-video-player video, .html5-main-video { position: absolute !important; inset: 0 !important;
        width: 100% !important; height: 100% !important; object-fit: contain !important; }`;
    (document.head || document.documentElement).appendChild(mini);
    // Keep it playing with sound (YouTube may start muted when nobody tapped).
    setInterval(() => {
      const v = video();
      if (!v) return;
      if (v.muted && !document.querySelector('.html5-video-player.ad-showing')) v.muted = false;
      if (v.paused && v.readyState > 1 && !v.ended) v.play().catch(() => {});
    }, 500);
  }
})();
true;
