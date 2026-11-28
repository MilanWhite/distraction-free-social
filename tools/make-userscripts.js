// Writes Safari "Userscripts" versions of the filters to userscripts/, with the
// header already added. Copy those two files to the Userscripts folder on your phone.
//   npm run userscripts
const fs = require('fs');
const path = require('path');
const root = path.join(__dirname, '..');
const out = path.join(root, 'userscripts');
fs.mkdirSync(out, { recursive: true });
// inject-into: YouTube needs "page" (it rewrites YouTube's own JSON.parse to
// strip ad data). Instagram must use "content": its security policy blocks
// page-injected scripts, so with "page" the script silently never runs.
for (const [file, name, match, injectInto] of [
  ['youtube.js', 'Social: YouTube (no Shorts, no ads)', '*://m.youtube.com/*', 'page'],
  ['instagram.js', 'Social: Instagram (no Reels, no ads)', '*://www.instagram.com/*', 'content'],
]) {
  const header = [
    '// ==UserScript==',
    `// @name        ${name}`,
    `// @match       ${match}`,
    '// @run-at      document-start',
    `// @inject-into ${injectInto}`,
    '// ==/UserScript==',
    '',
  ].join('\n');
  const body = fs.readFileSync(path.join(root, 'App', 'Filters', file), 'utf8');
  const dest = path.join(out, file.replace('.js', '.user.js'));
  fs.writeFileSync(dest, header + body);
  console.log('wrote', path.relative(root, dest));
}
