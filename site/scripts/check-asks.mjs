/* Opens the address behind every number on a place's page with the Worker's own code, and stops when one has no answer:
   a row that promises a number may never lead to "We don't have it yet", or to another number. Needs the packages in mcp/,
   build/*.db and a built site.
   npm run check:asks [-- <how many places>], drawn evenly from every kind. About a minute for 2,500 */
import { mkdtempSync, readFileSync, existsSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { pathToFileURL } from 'node:url';
import { at, ready } from './answers.mjs';

if (!ready) { console.error('No packages in mcp/. Run npm ci there first.'); process.exit(1); }
const here = import.meta.dirname, many = Number(process.argv[2] ?? 2500), { rolldown } = await import('rolldown'), out = join(mkdtempSync(join(tmpdir(), 'civic-asks-')), 'asks.mjs');
const entry = `export { rows } from ${JSON.stringify(join(here, '../src/country/rows.ts'))}; export { view, NOWHERE } from ${JSON.stringify(join(here, '../src/country/view.ts'))};`;
await (await rolldown({ input: 'entry', plugins: [{ name: 'entry', resolveId: (id) => (id === 'entry' ? id : null), load: (id) => (id === 'entry' ? entry : null) }] })).write({ file: out, format: 'esm' });
const { rows, view, NOWHERE } = await import(pathToFileURL(out).href), db = new DatabaseSync(resolve(process.env.US_DB ?? join(here, '../../build/us.db')), { readOnly: true });
const sql = { all: async (text, ...values) => (/FROM counties c/.test(text) ? [] : db.prepare(text).all(...values)) }, KINDS = ['state', 'county', 'city', 'town', 'school', 'district', 'tribe'];
const places = KINDS.flatMap((kind) => db.prepare(`SELECT c.json FROM cards c JOIN places p ON p.id = c.id WHERE p.active = 1 AND p.kind = ? ORDER BY (p.pk * 7919) % 100003 LIMIT ?`).all(kind, Math.ceil(many / KINDS.length)).map((r) => JSON.parse(r.json)));
const bad = new Map(), apart = new Map(), started = performance.now(), note = (all, what, says) => { if (!all.has(what)) all.set(what, []); all.get(what).push(says); };
/* Washington's pages are built ahead with numbers of their own, so there the finished page is read. */
const plain = (html) => html.replace(/<span class="n">(.*?)<\/span>/g, '**$1**').replace(/<[^>]+>/g, '').replaceAll('&amp;', '&'), ROW = /<a href="([^"]+\/ask\/([a-z-]+))"><span class="q">.*?<\/span> <span class="a"[^>]*>(.*?)<\/span>(?: <small>|<\/a>)/g;
const built = (id) => { const file = resolve(here, '..', process.env.DIST ?? 'dist', `${id}.html`); return id.startsWith('wa/') && existsSync(file) ? [...readFileSync(file, 'utf8').matchAll(ROW)].map(([, href, name, answer]) => ({ id: name, href, answer: plain(answer) })) : undefined; };
let opened = 0;
for (const card of places) {
  const v = await view(sql, card.id, NOWHERE, card);
  for (const row of built(card.id) ?? rows(v)) {
    if (!row.href.includes('/ask/')) continue;
    opened++;
    const a = await at(row.href);
    if (a?.kind !== 'answer') note(bad, `${card.kind} ${row.id}`, `${row.href}: ${a ? `${a.kind}. ${a.say ?? ''}` : 'no page'}`);
    /* A list that says $483 may not lead to a page that says $732. */
    else {
      const [big] = /\$?\d[\d,.]*\d|\d/.exec(row.answer.split('**')[1] ?? '') ?? [], there = [a.word, a.say, a.line, ...(a.draw?.rows ?? []).map((r) => r.says)].join(' ');
      if (big && !there.includes(big)) note(apart, `${card.state === 'wa' ? 'Washington ' : ''}${card.kind} ${row.id}`, `${row.href}: "${row.answer}" and "${a.word ?? ''} ${a.say}"`);
    }
  }
}
for (const [what, all] of [...apart].sort((a, b) => b[1].length - a[1].length)) console.error(`${all.length} ${what}, two numbers: ${all.slice(0, 2).join(' | ').slice(0, 420)}`);
for (const [what, all] of [...bad].sort((a, b) => b[1].length - a[1].length)) console.error(`${all.length} ${what}: ${all.slice(0, 2).join(' | ').slice(0, 330)}`);
console.log(`${opened.toLocaleString('en-US')} numbers on ${places.length.toLocaleString('en-US')} places opened in ${Math.round((performance.now() - started) / 1000)} seconds. ${bad.size ? 'Some have no answer.' : 'Each has its answer.'} ${apart.size ? 'Some pages say another number.' : 'Each page says the same number.'}`);
process.exit(bad.size || apart.size ? 1 : 0);
