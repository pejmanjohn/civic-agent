/* Opens every kind of page on a phone in a real Chrome and stops when too much is going on in one. The limits are in
   calm.json. A page that is over a limit today stands there under "still" with what it has now, and may never have more.
   "why" says what a reader comes for there. Without it the page still has to get shorter.
   Needs a build. npm run check:calm
     -- /oh /tx/marfa    only these pages, whether they are on the list or not
     -- --lower          write down what got better. Nothing here ever raises a number
   BASE=https://civic.sh measures a site that is up already. SHOTS=<folder> keeps a picture of every first screen. */
import { spawn } from 'node:child_process';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:net';
import { join } from 'node:path';
import { chrome } from './chrome.mjs';

const here = import.meta.dirname, file = join(here, 'calm.json'), book = JSON.parse(readFileSync(file, 'utf8')), measure = readFileSync(join(here, 'calm-page.js'), 'utf8');
const args = process.argv.slice(2), lower = args.includes('--lower'), asked = args.filter((a) => a.startsWith('/')), TABS = 6, shots = process.env.SHOTS;
/* A figure on a page can grow by a digit. A page that is over its limit may not grow by more than that. */
const SLACK = 1.03;
const COLUMNS = ['screens', 'words', 'heads', 'taps', 'first', 'first_heads', 'first_taps', 'header', 'number_at', 'answer_at', 'big_words', 'sizes', 'colors', 'bands', 'twice', 'lines', 'copies', 'folds', 'before', 'after'];
const SAYS = { first: '1st words', first_heads: '1st heads', first_taps: '1st taps', header: 'header %', number_at: 'number at', answer_at: 'answer at', big_words: 'big words', twice: 'said twice', lines: 'to paste' };
/** A place that isn't on the list is a place, and so on. A page for what we don't have ("missing") has one job, the line to
    paste, so that stands on its first screen. */
const kindOf = (path) => Object.keys(book.pages).find((k) => book.pages[k].includes(path)) ?? (/\/ask\/property-tax-why$/.test(path) ? 'bill' : /\/ask\/./.test(path) ? 'answer' : /\/answers\/.|\/stories\/./.test(path) ? 'story' : /^\/(?:[a-z]{2}|tribes)(?:\/(?:schools|districts)\/[^/]+|\/[^/]+)?$/.test(path) ? 'place' : 'other');
const pages = asked.length ? asked.map((path) => ({ kind: kindOf(path), path })) : Object.entries(book.pages).flatMap(([kind, all]) => all.map((path) => ({ kind, path })));

const free = () => new Promise((done) => { const s = createServer().listen(0, '127.0.0.1', () => { const { port } = s.address(); s.close(() => done(port)); }); });
let base = process.env.BASE, server;
if (!base) {
  const port = await free();
  base = `http://127.0.0.1:${port}`;
  server = spawn(process.execPath, [join(here, 'serve.mjs'), String(port)], { stdio: 'ignore', env: { ...process.env, LIVE: '' } });
  for (let i = 0; !(await fetch(`${base}/_place`).then((r) => r.ok, () => false)); i++) { if (i > 100) { server.kill(); console.error('No pages. Build the site first: npm run build:fast'); process.exit(1); } await new Promise((done) => setTimeout(done, 100)); }
}
const browser = await chrome(), started = performance.now(), found = new Map(), broken = [];
try {
  if (shots) mkdirSync(shots, { recursive: true });
  const line = [...pages];
  await Promise.all(Array.from({ length: Math.min(TABS, line.length) }, async () => {
    const tab = await browser.tab();
    for (let next; (next = line.shift());) try {
      await tab.open(base + next.path);
      found.set(next.path, await tab.run(measure));
      if (shots) writeFileSync(join(shots, `${next.path.slice(1).replaceAll('/', '_') || 'home'}.png`), await tab.picture());
    } catch (error) { broken.push(`${next.path}: ${error.message}`); }
  }));
} finally { await browser.close(); server?.kill(); }

const over = [], still = { ...book.still }, better = [];
const rows = pages.filter((p) => found.has(p.path)).map(({ kind, path }) => {
  /* A place with nothing of its own has less to say. One with a map on its page also has to show the way into it. A town, a county, a school
     district and a tribe have the page that is drawn as a street, and most towns have a row of numbers under it, with a picture. */
  const now = found.get(path), limits = { ...book.limits[kind !== 'place' ? kind : now.numbers ? 'numbers' : now.town ? 'town' : now.night && !now.map ? 'nothing' : kind], ...(now.sky && book.limits.sky) }, was = book.still[path] ?? {}, left = {};
  if (kind === 'story' && now.after === undefined) over.push(`${path}: nothing says where its telling begins and ends. Put data-telling on it`);
  const cells = COLUMNS.map((c) => {
    if (now[c] === undefined) return '';
    const limit = limits[c];
    if (limit === undefined || now[c] <= limit) { if (was[c] !== undefined) better.push(`${path} ${c}`); return String(now[c]); }
    if (was[c] === undefined || now[c] > was[c] * SLACK) over.push(`${path}: ${c} is ${now[c]}. ${was[c] === undefined ? `The limit is ${limit}` : `It was ${was[c]}, and may only go down to ${limit}`}`);
    else if (now[c] < was[c]) better.push(`${path} ${c}`);
    /* What is over a limit for the first time isn't written down here. Somebody has to, with the reason. */
    if (was[c] !== undefined) left[c] = Math.min(now[c], was[c]);
    return `${now[c]}*`;
  });
  if (kind === 'place' && now.largest.length > 1) { const n = new Set(now.largest).size; if (n > 1) cells.push(`${n} numbers are the largest: ${[...new Set(now.largest)].slice(0, 3).join(' | ')}`); }
  if (Object.keys(left).length) still[path] = { ...left, ...(was.why && { why: was.why }) }; else delete still[path];
  return [kind, path, ...cells];
});
const head = ['', '', ...COLUMNS.map((c) => SAYS[c] ?? c)], wide = head.map((h, i) => Math.max(h.length, ...rows.map((r) => (r[i] ?? '').length)));
for (const r of [head, ...rows]) console.log(r.map((c, i) => (i < 2 ? c.padEnd(wide[i]) : i < head.length ? c.padStart(wide[i]) : c)).join('  ').trimEnd());
console.log(`\n${found.size} pages in ${Math.round((performance.now() - started) / 1000)} seconds. A star is over the limit for its kind.`);
if (lower) {
  const part = (name, all) => ` "${name}": {\n${Object.entries(all).map(([k, v]) => `  ${JSON.stringify(k)}: ${JSON.stringify(v, null, 1).replace(/\n\s*/g, ' ').replace(/([[{]) | ([\]}])/g, '$1$2')}`).join(',\n')}\n }`;
  writeFileSync(file, `{\n${part('limits', book.limits)},\n${part('why', book.why)},\n${part('pages', book.pages)},\n${part('still', still)}\n}\n`);
  console.log(`Wrote what is left to do for ${Object.keys(still).length} pages`);
  if (broken.length || over.length) { console.error([...broken, ...over].join('\n')); process.exit(1); }
  process.exit(0);
}
if (better.length) console.log(`${better.length} got better. npm run check:calm -- --lower writes that down.`);
if (broken.length || over.length) { console.error([...broken, ...over].join('\n')); process.exit(1); }
