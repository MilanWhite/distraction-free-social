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
})();
true;
