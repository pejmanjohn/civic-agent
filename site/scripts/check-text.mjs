/* Reads every built page and stops on words that should never reach a reader: "undefined", an unfilled
   {figure}, a long dash, data a script cannot read, a link to a page or a heading that is not there, a page with no h1 or with two,
   and a page heavier than the limit. Run after a build. DIST reads another folder.
   node scripts/check-text.mjs */
import { existsSync, readFileSync, readdirSync, statSync } from 'node:fs';
import { join, relative, resolve } from 'node:path';
import { gzipSync } from 'node:zlib';

const root = resolve(import.meta.dirname, '..', process.env.DIST ?? 'dist'), LIMIT = 150 * 1024;
const files = readdirSync(root, { recursive: true }).filter((f) => f.endsWith('.html')).map((f) => join(root, f));
const moved = new Set(readFileSync(join(root, '_redirects'), 'utf8').split('\n').filter((l) => l.startsWith('/')).map((l) => l.split(' ')[0]));
const BAD = [
  [/\bundefined\b|\bNaN\b|\[object |\bInfinity\b/, 'a value that is not there'], [/\{[a-z0-9_]+\}/, 'an unfilled figure'], [/\u2014/, 'a long dash'],
  [/\b(with|beat|behind|beyond|than|against|for) prices\b|\bprices (and (population|enrollment)|together|alone|explain|rose|grew|fell)\b/i, 'prices where the site says inflation'],
  [/\*\*|\]\(/, 'raw markup'], [/(?<![\d.,+\u2212])1 (cities|counties|years|districts|students|residents|days|months|sources)\b/, 'one of many'], [/\$-|--\d|\+\$0\b(?!\.\d)/, 'a badly signed amount'], [/[a-z] {2,}[a-z]|[a-z\d] +[.,;](?=\s)/, 'a stray space'],
];
const problems = [], ids = new Map(), sizes = new Map(), links = [];
const read = (html) => html.replace(/<(script|style)\b[\s\S]*?<\/\1>/g, ' ');
const plain = (html) => html.replace(/<[^>"']*(?:"[^"]*"[^>"']*|'[^']*'[^>"']*)*>/g, (tag) => (/^<\/?(span|a|b|i|em|small|sup)\b/.test(tag) ? '' : '\n')).replaceAll('&amp;', '&').replaceAll('&lt;', '<').replaceAll('&gt;', '>').replaceAll('&quot;', '"').replace(/&#(\d+);/g, (_, n) => String.fromCodePoint(Number(n)));
const weigh = (path) => { if (!sizes.has(path)) sizes.set(path, existsSync(path) ? gzipSync(readFileSync(path)).length : 0); return sizes.get(path); };
let heaviest = [0, ''];

for (const file of files) {
  const html = readFileSync(file, 'utf8'), page = '/' + relative(root, file).replace(/(^|\/)index\.html$|\.html$/, ''), body = read(html), text = plain(body.slice(body.indexOf('<body')));
  const say = (what) => problems.push(`${page}: ${what}`);
  for (const [test, name] of BAD) { const m = text.match(test); if (m) say(`${name}: "${text.slice(Math.max(0, m.index - 40), m.index + 40).replace(/\s+/g, ' ').trim()}"`); }
  /* Data for the scripts on a page. One bad character stops every chart on it from working. */
  for (const [, json] of html.matchAll(/<script type="application\/json"[^>]*>([\s\S]*?)<\/script>/g)) { try { JSON.parse(json); } catch (error) { say(`data a script cannot read: ${error.message}`); } }
  const h1 = (body.match(/<h1\b/g) ?? []).length;
  if (h1 !== 1) say(`${h1} h1 headings`);
  const here = [...body.matchAll(/\sid="([^"]+)"/g)].map((m) => m[1]), twice = here.find((id, i) => here.indexOf(id) !== i);
  if (twice) say(`two things have the id ${twice}`);
  ids.set(page, new Set(here));
  for (const [, href] of body.matchAll(/\s(?:href|data-href)="(\/[^"]*|#[^"]*)"/g)) links.push([page, href.startsWith('#') ? page + href : href]);
  /* The page, its styles and its scripts, compressed, without fonts. */
  const assets = new Set([...html.matchAll(/(?:href|src)="(\/_a\/[^"]+\.(?:css|js))"/g)].map((m) => m[1]));
  for (const a of [...assets]) if (a.endsWith('.js')) for (const [, more] of readFileSync(join(root, a), 'utf8').matchAll(/from"\.\/([^"]+\.js)"/g)) assets.add(`/_a/${more}`);
  const size = gzipSync(html).length + [...assets].reduce((n, a) => n + weigh(join(root, a)), 0);
  if (size > heaviest[0]) heaviest = [size, page];
  if (size > LIMIT) say(`${Math.round(size / 1024)} KB compressed`);
}
for (const [page, href] of links) {
  const [path, hash] = href.replaceAll('&amp;', '&').split('?')[0].split('#'), at = path === '/' ? '/' : path.replace(/\/$/, '');
  if (moved.has(at)) problems.push(`${page}: links to ${at}, which has moved`);
  else if (!ids.has(at)) { if (!existsSync(join(root, at)) || !statSync(join(root, at)).isFile()) problems.push(`${page}: no page at ${at}`); }
  else if (hash && !ids.get(at).has(hash)) problems.push(`${page}: nothing called #${hash} on ${at}`);
}
const each = [...new Set(problems)];
if (each.length) { console.error(each.slice(0, 80).join('\n')); if (each.length > 80) console.error(`and ${each.length - 80} more`); process.exit(1); }
console.log(`${files.length.toLocaleString('en-US')} pages and ${links.length.toLocaleString('en-US')} links are clean. The heaviest page is ${heaviest[1]} at ${Math.round(heaviest[0] / 1024)} KB.`);
