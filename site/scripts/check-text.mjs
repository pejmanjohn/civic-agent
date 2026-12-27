/* Reads every built page and stops on words that should never reach a reader, or a search engine: "undefined", an unfilled
   {figure}, a description that is cut or doesn't say what its money is for, a long dash, data a script cannot read, a link to a page or a heading that is not there, a page with no h1 or with two,
   and a page heavier than the limit. A link to a place with no page of its own is fine when the registry has that
   place, because the Worker draws it. Run after a build. DIST reads another folder, and US_DB another database.
   node scripts/check-text.mjs */
import { existsSync, readFileSync, readdirSync, statSync } from 'node:fs';
import { join, relative, resolve } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { MEASURES } from '../src/country/explore.ts';
import { gzipSync } from 'node:zlib';
import { onDay, sitesIn, withoutSites } from '../src/country/gate.ts';
import { termDay } from '../src/country/seats.ts';

const root = resolve(import.meta.dirname, '..', process.env.DIST ?? 'dist'), LIMIT = 150 * 1024, WHOLE = 1024 * 1024;
/* The old home page draws every bright county into itself, and there are more with each state. The new one weighs 54 KB. Take this out with it. */
const files = (existsSync(root) ? readdirSync(root, { recursive: true }) : []).filter((f) => f.endsWith('.html')).map((f) => join(root, f));
if (!files.length) { console.error(`There are no pages in ${root}. Build the site first: npm run build`); process.exit(1); }
const moved = new Set(readFileSync(join(root, '_redirects'), 'utf8').split('\n').filter((l) => l.startsWith('/') && !/ 200$/.test(l)).map((l) => l.split(' ')[0]));
const BAD = [
  [/\bundefined\b|\bNaN\b|\[object |\bInfinity\b(?! [A-Z(])/, 'a value that is not there'], [/\{[a-z0-9_]+\}/, 'an unfilled figure'], [/\u2014/, 'a long dash'],
  [/(?<![\w/.])(?:wa|us)\/[a-z-]+\/[a-z_]+/, 'a name from our own files'],
  [/(?<![\w/@.:?=&-])[a-z]+_[a-z_]+\b(?![\w/=.])/, 'a word only a programmer uses'],
  [/\b(with|beat|behind|beyond|than|against|for) prices\b|\bprices (and (population|enrollment)|together|alone|explain|rose|grew|fell)\b/i, 'prices where the site says inflation'],
  [/\*\*|\]\(/, 'raw markup'], [/(?<![\d.,+\u2212])1 (cities|counties|places|years|districts|students|residents|days|months|sources)\b/, 'one of many'], [/\$-|--\d|\+\$0\b(?!\.\d)/, 'a badly signed amount'], [/[a-z] {2,}[a-z]|[a-z\d] +[.,;](?=\s)/, 'a stray space'],
];
const drawn = new Set(new DatabaseSync(resolve(import.meta.dirname, '..', process.env.US_DB ?? '../build/us.db'), { readOnly: true }).prepare('SELECT id FROM places WHERE active = 1').all().map((p) => `/${p.id}`));
/** The numbers of the explorer on each page. "#tax-bill/in-2024/ohio" is a view of one of them, and not a heading. */
const views = new Map(), KEYS = new Map(MEASURES.map((m) => [m.id, m.key]));
const problems = [], ids = new Map(), sizes = new Map(), links = [];
/* Code keeps its own spacing. */
const read = (html) => html.replace(/<(script|style|pre)\b[\s\S]*?<\/\1>/g, ' ');
const plain = (html) => html.replace(/<[^>"']*(?:"[^"]*"[^>"']*|'[^']*'[^>"']*)*>/g, (tag) => (/^<\/?(span|a|b|i|em|small|sup)\b/.test(tag) ? '' : '\n')).replaceAll('&amp;', '&').replaceAll('&lt;', '<').replaceAll('&gt;', '>').replaceAll('&quot;', '"').replace(/&#(\d+);/g, (_, n) => String.fromCodePoint(Number(n)));
const weigh = (path) => { if (!sizes.has(path)) sizes.set(path, existsSync(path) ? gzipSync(readFileSync(path)).length : 0); return sizes.get(path); };
let heaviest = [0, ''];
const hostOf = (url) => (URL.canParse(url) ? new URL(url).hostname.toLowerCase().replace(/^www\./, '') : ''), registry = new DatabaseSync(resolve(process.env.US_DB ?? join(root, '../../build/us.db')), { readOnly: true }), placed = registry.prepare('SELECT website, county FROM places WHERE id = ? AND active = 1');
/** The websites of the place that a page is about, of its county and of its state. */
function websitesOf(page) {
  const parts = /^\/(?:[a-z]{2}|tribes)(?:\/|$)/.test(page) ? page.slice(1).split('/') : [], id = parts.map((_, i) => parts.slice(0, parts.length - i).join('/')).find((x) => placed.get(x));
  return id ? [...new Set([id, id.split('/')[0], ...placed.get(id).county.split('|')])].flatMap((x) => { const website = x && placed.get(x)?.website; return website ? [{ id: x, website }] : []; }) : [];
}

for (const file of files) {
  /* As the Worker sends it today. */
  const made = onDay(readFileSync(file, 'utf8'), new Date().toISOString().slice(0, 10), termDay()), html = withoutSites(made, []), page = '/' + relative(root, file).replace(/^index\.html$|\.html$/, ''), body = read(html), text = plain(body.slice(body.indexOf('<body')));
  const say = (what) => problems.push(`${page}: ${what}`);
  /* When everybody around it has lost their website, no link leads there any more. The registry says whose it is, and not the page. */
  const lost = withoutSites(made, sitesIn(made, page.slice(1)).map((s) => ({ ...s, lost: true })));
  const theirs = websitesOf(page), named = sitesIn(made, page.slice(1));
  for (const { id, website } of theirs) if (!named.some((s) => s.id === id && s.website === website)) say(`its head doesn't name ${website.slice(0, 60)} of ${id}, letter for letter`);
  for (const website of theirs.map((s) => hostOf(s.website)).filter(Boolean)) for (const [link, to] of lost.matchAll(/<a\b[^<>]*\shref="(https?:[^"]*)"/g)) if (hostOf(to) === website || hostOf(to).endsWith(`.${website}`)) { if (/\sdata-(?:website="[^"]|look=)/.test(link) || !website.endsWith('.gov')) say(`a link to ${to.slice(0, 60)} stays when that website is lost`); }
  const about = /<meta name="description" content="([^"]*)"/.exec(html)?.[1].replaceAll('&#39;', "'").replaceAll('&#38;', '&').replaceAll('&amp;', '&') ?? '';
  if (page !== '/_place') {
    if (!/[.?!…]$/.test(about) || /\b(?:St|Mt|Ft|U\.S)\.$/.test(about)) say(`a description that is cut: "${about.slice(-60)}"`);
    if (about.length > 200) say(`a description of ${about.length} characters`);
    if (/^\/wa\/(?:schools\/)?[a-z0-9-]+$/.test(page) && /\bspent \$[\d.,]+ in \d{4}/.test(about)) say(`money for each person that reads like the whole: "${about.slice(0, 80)}"`);
    for (const [test, name] of BAD) if (test.test(about)) say(`${name}, in the description: "${about.slice(0, 100)}"`);
  }
  for (const [test, name] of BAD) { const m = text.match(test); if (m) say(`${name}: "${text.slice(Math.max(0, m.index - 40), m.index + 40).replace(/\s+/g, ' ').trim()}"`); }
  /* Data for the scripts on a page. One bad character stops every chart on it from working. */
  for (const [, json] of html.matchAll(/<script type="application\/json"[^>]*>([\s\S]*?)<\/script>/g)) { try { JSON.parse(json); } catch (error) { say(`data a script cannot read: ${error.message}`); } }
  const h1 = (body.match(/<h1\b/g) ?? []).length;
  /* The Worker writes the headings of /_who and /_answer. */
  if (h1 !== 1 && !['/_who', '/_answer'].includes(page)) say(`${h1} h1 headings`);
  /* Only the template may be blank. A page that lost its words still has its headings, so look inside them. */
  if (page !== '/_place') for (const [, level, words] of body.matchAll(/<(h[1-3])\b[^>]*>([\s\S]*?)<\/\1>/g)) if (!plain(words).trim()) say(`an ${level} with nothing in it`);
  const here = [...body.matchAll(/\sid="([^"]+)"/g)].map((m) => m[1]), twice = here.find((id, i) => here.indexOf(id) !== i);
  if (twice) say(`two things have the id ${twice}`);
  ids.set(page, new Set(here));
  views.set(page, new Set([...html.matchAll(/class="ex-tile"[^>]*data-m="([a-z-]+)"/g)].map(([, m]) => KEYS.get(m))));
  for (const [, href] of body.matchAll(/\s(?:href|data-href)="(\/[^"]*|#[^"]*)"/g)) links.push([page, href.startsWith('#') ? page + href : href]);
  /* The page, its styles and its scripts, compressed, without fonts. */
  const assets = new Set([...html.matchAll(/(?:href|src)="(\/_a\/[^"]+\.(?:css|js))"/g)].map((m) => m[1]));
  for (const a of [...assets]) if (a.endsWith('.js')) for (const [, more] of readFileSync(join(root, a), 'utf8').matchAll(/from"\.\/([^"]+\.js)"/g)) assets.add(`/_a/${more}`);
  /* The fonts have never counted here. They were two files of 66 KB, and now they are a script of 49 KB (scripts/fonts.py). */
  for (const a of assets) if (/\/letters\.[^/]*js$/.test(a)) assets.delete(a);
  const size = gzipSync(html).length + [...assets].reduce((n, a) => n + weigh(join(root, a)), 0);
  if (size > heaviest[0]) heaviest = [size, page];
  if (size > LIMIT) say(`${Math.round(size / 1024)} KB compressed`);
  /* Many lines that say the same thing hardly weigh anything compressed, and a phone still has to lay out every one. */
  if (html.length > WHOLE) say(`${Math.round(html.length / 1024)} KB of page before it is compressed`);
}
for (const [page, href] of links) {
  const [path, hash] = href.replaceAll('&amp;', '&').split('?')[0].split('#'), at = path === '/' ? '/' : path.replace(/\/$/, '');
  if (moved.has(at)) problems.push(`${page}: links to ${at}, which has moved`);
  /* A place without a page of its own, or an answer about any place: the Worker makes both. */
  else if (!ids.has(at) && drawn.has(at.replace(/\/ask\/[a-z-]+$/, ''))) continue;
  /* One vote of a council has an answer of its own when it stands on the page of its votes. */
  else if (/\/ask\/decisions\/[\w-]+$/.test(at)) { const [place, item] = at.split('/ask/decisions/'); if (!ids.get(`${place}/laws`)?.has(item)) problems.push(`${page}: no vote ${item} on ${place}/laws`); }
  /* The Worker draws who decides things in a town. */
  else if (at.startsWith('/who/')) { if (!drawn.has(at.slice(4))) problems.push(`${page}: no place at ${at}`); }
  else if (!ids.has(at)) { if (!existsSync(join(root, at)) || !statSync(join(root, at)).isFile()) problems.push(`${page}: no page at ${at}`); }
  else if (hash && !ids.get(at).has(hash) && !(hash.includes('/') && views.get(at)?.has(hash.split('/')[0]))) problems.push(`${page}: nothing called #${hash} on ${at}`);
}
const each = [...new Set(problems)];
if (each.length) { console.error(each.slice(0, 80).join('\n')); if (each.length > 80) console.error(`and ${each.length - 80} more`); process.exit(1); }
console.log(`${files.length.toLocaleString('en-US')} pages and ${links.length.toLocaleString('en-US')} links are clean. The heaviest page is ${heaviest[1]} at ${Math.round(heaviest[0] / 1024)} KB.`);
