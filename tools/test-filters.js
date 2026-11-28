// Quick checks for the filter scripts and block rules. Runs on Windows:
//   npm install   (once)
//   npm test
// These test the logic against simulated pages. The real proof is the live
// site; see docs/PLAN.md, "Testing filters".
const { JSDOM } = require('jsdom');
const fs = require('fs');
const path = require('path');
const read = (f) => fs.readFileSync(path.join(__dirname, '..', 'App', 'Filters', f), 'utf8');
let failed = 0;
const check = (name, actual, expected) => {
  const ok = JSON.stringify(actual) === JSON.stringify(expected);
  if (!ok) failed++;
  console.log(`${ok ? 'ok  ' : 'FAIL'} ${name}${ok ? '' : `: got ${JSON.stringify(actual)}, want ${JSON.stringify(expected)}`}`);
};

// Block rules (Safari content-blocker regexes behave like JS regexes here).
const rules = JSON.parse(read('blocklist.json')).map((r) => new RegExp(r.trigger['url-filter']));
const blocked = (u) => rules.some((r) => r.test(u));
for (const u of ['https://ad.doubleclick.net/ddm/x', 'https://googleads.g.doubleclick.net/pagead/id',
  'https://pagead2.googlesyndication.com/x', 'https://m.youtube.com/api/stats/ads?ver=2',
  'https://www.youtube.com/pagead/x', 'https://m.youtube.com/get_midroll_info'])
  check(`blocks ${u}`, blocked(u), true);
for (const u of ['https://m.youtube.com/watch?v=x', 'https://rr1---sn-x.googlevideo.com/videoplayback',
  'https://i.ytimg.com/vi/x/hq.jpg', 'https://m.youtube.com/youtubei/v1/get_watch',
  'https://m.youtube.com/results?search_query=pagead', 'https://accounts.google.com/',
  'https://www.instagram.com/', 'https://scontent.cdninstagram.com/x.jpg'])
  check(`allows ${u}`, blocked(u), false);

// YouTube: run the script first, like WKUserScript at document start.
{
  const html = `<!doctype html><html><head><script>${read('youtube.js')}</script>
  <script>var ytInitialPlayerResponse = {"videoDetails":{},"adPlacements":[1],"playerAds":[2]};</script>
  <script>window.initial = Object.keys(ytInitialPlayerResponse);
  window.spa = Object.keys(JSON.parse('{"playerResponse":{"adPlacements":[1],"streamingData":{}}}').playerResponse);</script>
  </head><body></body></html>`;
  const w = new JSDOM(html, { url: 'https://m.youtube.com/', runScripts: 'dangerously' }).window;
  check('youtube: first-load ad data removed', w.initial, ['videoDetails']);
  check('youtube: in-app navigation ad data removed', w.spa, ['streamingData']);
  check('youtube: style added', !!w.document.getElementById('dfs-style'), true);
  for (const [to, want] of [['/shorts/abc', '/'], ['/@chan/shorts', '/'], ['/watch?v=y', '/watch'], ['/@chan/videos', '/@chan/videos']]) {
    w.history.pushState({}, '', to);
    check(`youtube: navigate ${to}`, w.location.pathname, want);
  }
  w.close();
}

// Instagram: simulated feed.
(async () => {
  // jsdom can't really navigate, so record each attempt (the script's
  // location.replace('/') when it lands on a Reels page) instead.
  let navAttempts = 0;
  const vc = new (require('jsdom').VirtualConsole)();
  vc.on('jsdomError', (e) => { if (/navigation/i.test(e.message)) navAttempts++; });
  const w = new JSDOM('<!doctype html><html><head></head><body><main id="feed"></main></body></html>',
    { url: 'https://www.instagram.com/', runScripts: 'outside-only', virtualConsole: vc }).window;
  w.eval(read('instagram.js'));
  // Feed filter: the feed arrives as JSON, shaped like the live site's
  // data.xdt_api__v1__feed__timeline__connection (checked Nov 2026).
  const media = (user, following, extra = {}) =>
    ({ node: { media: { user: { username: user, friendship_status: { following } }, media_type: 1, ...extra } } });
  const page = { data: { xdt_api__v1__feed__timeline__connection: { edges: [
    media('friend', true),
    media('stranger', false),
    media('collab', false, { coauthor_producers: [{ username: 'friend', friendship_status: { following: true } }] }),
    media('friendVideo', true, { media_type: 2 }),
    { node: { media: null, ad: { id: 1 } } },
    { node: { media: null, explore_story: { id: 2 } } },
    { node: { media: null, suggested_users: { id: 3 } } },
    { node: { media: null, ad4ad_in_webfeed: { id: 4 } } },
    { node: { media: null, end_of_feed_demarcator: { id: 5 } } },
    media('myOwnPost', undefined, { user: { username: 'me' } }),
  ], page_info: { has_next_page: true } } } };
  const out = w.JSON.parse(JSON.stringify(page)).data.xdt_api__v1__feed__timeline__connection.edges;
  const names = out.map((e) => (e.node.media ? e.node.media.user.username : Object.keys(e.node).find((k) => e.node[k] && k !== 'media')));
  check('instagram: feed keeps followed, collab, videos, own posts and end marker',
    names, ['friend', 'collab', 'friendVideo', 'end_of_feed_demarcator', 'me']);
  check('instagram: other JSON untouched', w.JSON.parse('{"a":[1,2]}'), { a: [1, 2] });
  check('instagram: no post is hidden in the page (that broke scrolling)',
    !/data-dfs-hide|display:\s*none[^}]*article/.test(read('instagram.js')), true);
  // Instagram navigates in-page (pushState). The script must notice from the
  // outside, without hooking Instagram's code, and send you home.
  for (const [to, blocked] of [['/natgeo/', false], ['/reels/abc/', true], ['/reels/audio/1/', true],
    ['/natgeo/reels/', true], ['/natgeo/reel/abc/', false], ['/reel/abc/', false], ['/explore/', false]]) {
    const before = navAttempts;
    w.history.pushState({}, '', to);
    await new Promise((r) => setTimeout(r, 300));
    check(`instagram: navigate ${to} ${blocked ? 'sent home' : 'allowed'}`, navAttempts > before, blocked);
  }
  check('instagram: explore grid flag', w.document.documentElement.dataset.dfsPage, 'explore');
  console.log(failed ? `\n${failed} failed` : '\nall passed');
  process.exit(failed ? 1 : 0);
})();
