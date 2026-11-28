// Runs at document start in the Instagram web view (www.instagram.com), and in
// Safari's Userscripts extension in "content" mode for testing.
//
// What Instagram actually does (checked on the live signed-in mobile site, Nov 2026):
// - The home feed arrives as JSON (data.xdt_api__v1__feed__timeline__connection).
//   Each item says what it is: node.media (a post), node.ad, node.explore_story,
//   node.suggested_users, ... A post's author has friendship_status.following.
// - The feed only keeps a few posts in the page and works out scroll space from
//   their heights. Hiding posts in the page breaks that (the feed turns into an
//   endless empty area), so unwanted posts are removed from the JSON instead,
//   before Instagram draws anything.
// - /reels/... is the endless swipe player. /reel/<id> is one ordinary post.
// - A reel someone sends you in a chat opens in a full-screen swipe viewer
//   without changing the address. The viewer is a vertical scroll-snap container,
//   so it's recognised by that and locked to the reel you opened.
(() => {
  if (window.__dfsInstagram) return;
  window.__dfsInstagram = true;

  // Flip these if you want a stricter or looser feed.
  const HIDE_SUGGESTED_POSTS = true; // home feed posts from accounts you don't follow
  const HIDE_ALL_VIDEO_POSTS = false; // true = no videos at all, even from people you follow

  // 1. Feed filter. Must run in the page's own JavaScript (it replaces the page's
  //    JSON.parse), so it is written as a self-contained function.
  const feedFilter = (hideSuggested, hideVideos) => {
    if (window.__dfsFeedFilter) return;
    window.__dfsFeedFilter = true;
    const followed = (m) => {
      const fs = (m.user || m.owner || {}).friendship_status;
      if (!fs || fs.following !== false) return true; // your own posts have no status: keep
      // Collab posts count if you follow any co-author.
      return (m.coauthor_producers || []).some((c) => c.friendship_status && c.friendship_status.following);
    };
    const keep = (edge) => {
      const n = edge && edge.node;
      if (!n) return true;
      if (n.ad || n.ad4ad_in_webfeed || n.explore_story || n.suggested_users || n.bloks_netego ||
          n.stories_netego || n.abra_icebreakers_in_feed_unit) return false;
      const m = n.media;
      if (!m) return true; // placeholders and the "You're all caught up" marker
      if (hideSuggested && !followed(m)) return false;
      if (hideVideos && m.media_type === 2) return false;
      return true;
    };
    const filter = (o) => {
      try {
        const feed = o && o.data && o.data.xdt_api__v1__feed__timeline__connection;
        if (feed && Array.isArray(feed.edges)) {
          const before = feed.edges.length;
          feed.edges = feed.edges.filter(keep);
          window.__dfsRemoved = (window.__dfsRemoved || 0) + before - feed.edges.length;
        }
      } catch (_) {}
      return o;
    };
    const parse = JSON.parse;
    JSON.parse = function () { return filter(parse.apply(this, arguments)); };
    try {
      const json = Response.prototype.json;
      Response.prototype.json = function () { return json.call(this).then(filter); };
    } catch (_) {}
  };
  // Inside the app this script already runs in the page, so this call is enough.
  feedFilter(HIDE_SUGGESTED_POSTS, HIDE_ALL_VIDEO_POSTS);
  // In Userscripts' content mode it runs in a separate space, so also add a copy
  // to the page. Instagram's security policy blocks inline scripts but allows
  // blob: scripts. (Inside the app the copy sees the flag above and does nothing.)
  try {
    const s = document.createElement('script');
    s.src = URL.createObjectURL(new Blob(
      [`(${feedFilter})(${HIDE_SUGGESTED_POSTS}, ${HIDE_ALL_VIDEO_POSTS});`], { type: 'text/javascript' }));
    s.onload = () => s.remove();
    (document.head || document.documentElement).appendChild(s);
  } catch (_) {}

  // 2. CSS for the parts that have stable links: the Reels button, profile
  //    Reels tabs, the "Original audio" link (/reels/audio/...) and the Explore grid.
  const css = `
    a[href^="/reels"],
    a[href$="/reels/"],
    html[data-dfs-page="explore"] main a[href^="/p/"],
    html[data-dfs-page="explore"] main a[href^="/reel/"]
    ${HIDE_ALL_VIDEO_POSTS ? ', a[href*="/reel/"]' : ''} { display: none !important; }
    [data-dfs-slot-hide] { display: none !important; }
  `;
  const addStyle = () => {
    const s = document.createElement('style');
    s.textContent = css;
    (document.head || document.documentElement).appendChild(s);
  };
  if (document.documentElement) addStyle();
  else document.addEventListener('DOMContentLoaded', addStyle);

  // 3. Keep you out of the Reels player. Uses only the address and the DOM, so
  //    it works the same in the app and in Userscripts' content mode.
  const isReels = (url) => {
    const p = new URL(url, location.href).pathname;
    if (/^\/reels(\/|$)/.test(p) || /^\/[^/]+\/reels\/?$/.test(p)) return true;
    return HIDE_ALL_VIDEO_POSTS && /^(\/[^/]+)?\/reel\//.test(p);
  };
  let lastPath = null;
  const checkRoute = () => {
    if (location.pathname === lastPath) return;
    lastPath = location.pathname;
    if (isReels(location.href)) { location.replace('/'); return; }
    document.documentElement.dataset.dfsPage = location.pathname.startsWith('/explore') ? 'explore' : '';
  };
  setInterval(checkRoute, 250);
  window.addEventListener('popstate', checkRoute);
  document.addEventListener('click', (e) => {
    const a = e.target.closest && e.target.closest('a[href]');
    if (a && isReels(a.getAttribute('href'))) { e.preventDefault(); e.stopImmediatePropagation(); }
  }, true);
  if (document.documentElement) checkRoute();

  // 4. Swipe viewers (a reel opened from a chat, and similar): lock the vertical
  //    scroll-snap container to the reel you opened, and undo any jump to the
  //    next one, whether it comes from a swipe or from Instagram itself.
  const lockSwipers = () => {
    for (const v of document.querySelectorAll('video:not([data-dfs-seen])')) {
      v.dataset.dfsSeen = '1';
      for (let p = v.parentElement, i = 0; p && p !== document.body && i < 30; p = p.parentElement, i++) {
        if (p.dataset.dfsLocked) break;
        // Vertical only ("y mandatory"). Photo carousels snap on x and stay free.
        if (!/^(y|block|both)\b/.test(getComputedStyle(p).scrollSnapType)) continue;
        const keepAt = p.scrollTop;
        p.dataset.dfsLocked = '1';
        p.style.setProperty('overflow-y', 'hidden', 'important');
        p.style.setProperty('touch-action', 'none', 'important');
        p.addEventListener('scroll', () => { if (p.scrollTop !== keepAt) p.scrollTop = keepAt; });
        break;
      }
    }
  };

  // 5. Story ads: if the open story is labelled Sponsored, tap Next.
  const AD_LABELS = new Set(['Sponsored', 'Ad']);
  const hasAdLabel = (root) =>
    [...root.querySelectorAll('span, a, div')].some((e) => e.childElementCount === 0 && AD_LABELS.has(e.textContent.trim()));
  setInterval(() => {
    if (!location.pathname.startsWith('/stories/') || !hasAdLabel(document.body)) return;
    const next = document.querySelector('[aria-label="Next"]');
    if (next) next.click();
  }, 400);

  // 6. The Reels button sits in one of six equal slots in the bottom bar. Hiding
  //    only the link leaves an empty slot (a gap between Messages and Search), so
  //    hide the whole slot and let the other icons space out evenly.
  const hideReelsSlot = () => {
    for (const a of document.querySelectorAll('a[href="/reels/"]')) {
      let slot = a;
      for (let i = 0; i < 5 && slot.parentElement; i++, slot = slot.parentElement) {
        if (slot.parentElement.childElementCount >= 4) { slot.dataset.dfsSlotHide = '1'; break; }
      }
    }
  };

  // Run the DOM checks on every page change. MutationObserver callbacks run
  // before the browser paints, so nothing flashes on screen first.
  const onChange = () => { checkRoute(); lockSwipers(); hideReelsSlot(); };
  const start = () => {
    new MutationObserver(onChange).observe(document.documentElement, { childList: true, subtree: true });
    onChange();
  };
  if (document.documentElement) start();
  else document.addEventListener('DOMContentLoaded', start);
})();
true;
