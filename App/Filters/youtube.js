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

  // 6. Minimise button: a down-arrow at the top left of the player, like the
  //    YouTube app. It sends the video to iPhone's Picture-in-Picture window, which
  //    floats in a corner while you browse and keeps playing outside the app.
  //    It's attached to the player's control overlay itself (not to a button row,
  //    which differs when signed in) and fades in and out with YouTube's controls.
  // Only ever enters the floating window (iOS has its own button to bring it
  // back), and ignores repeat taps within a second.
  let lastPip = 0;
  const enterPip = () => {
    if (Date.now() - lastPip < 1000) return;
    lastPip = Date.now();
    const v = document.querySelector('.html5-video-player video');
    if (!v) return;
    if (v.webkitSupportsPresentationMode && v.webkitSupportsPresentationMode('picture-in-picture')) {
      if (v.webkitPresentationMode !== 'picture-in-picture') v.webkitSetPresentationMode('picture-in-picture');
    } else if (document.pictureInPictureEnabled && !document.pictureInPictureElement) {
      v.requestPictureInPicture().catch(() => {});
    }
  };
  const SVG = 'http://www.w3.org/2000/svg';
  const addPipButton = () => {
    const overlay = document.querySelector('#player-control-overlay');
    if (!overlay || overlay.querySelector('.dfs-pip')) return;
    const b = document.createElement('button');
    b.className = 'dfs-pip';
    b.setAttribute('aria-label', 'Minimise video');
    // Built with DOM calls, not innerHTML: YouTube enforces Trusted Types.
    const svg = document.createElementNS(SVG, 'svg');
    svg.setAttribute('viewBox', '0 0 24 24');
    svg.setAttribute('width', '28');
    svg.setAttribute('height', '28');
    const arrow = document.createElementNS(SVG, 'path');
    arrow.setAttribute('d', 'M7.41 8.59 12 13.17l4.59-4.58L18 10l-6 6-6-6z'); // chevron down
    svg.append(arrow);
    b.append(svg);
    // Capture phase on pointer and click so YouTube's overlay doesn't treat the
    // tap as "hide controls" first.
    const stop = (e) => { e.stopPropagation(); };
    b.addEventListener('touchstart', stop, { passive: true });
    b.addEventListener('pointerdown', stop);
    b.addEventListener('click', (e) => { e.stopPropagation(); e.preventDefault(); enterPip(); });
    overlay.appendChild(b);
  };
  const pipStyle = document.createElement('style');
  pipStyle.textContent = `
    .dfs-pip { position: absolute; top: 0; left: 0; z-index: 100; width: 48px; height: 48px;
      padding: 0; border: 0; background: transparent; display: flex; align-items: center;
      justify-content: center; fill: #fff; filter: drop-shadow(0 0 2px rgba(0,0,0,.6));
      transition: opacity .2s; }
    #player-control-overlay:not(.fadein) .dfs-pip { opacity: 0; pointer-events: none; }`;
  (document.head || document.documentElement).appendChild(pipStyle);
  new MutationObserver(addPipButton).observe(document.documentElement, { childList: true, subtree: true });
})();
true;
