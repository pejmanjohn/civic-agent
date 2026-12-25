/* What every place's page says first, its title, its description and its share picture, with the code the Worker runs.
   node scripts/openings.mjs            print them all, one place in a line, tabs between
   node scripts/openings.mjs --check    look for each kind of mistake that has been on a page before. About ten seconds */
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { pathToFileURL } from 'node:url';
import { isMainThread, parentPort, Worker, workerData } from 'node:worker_threads';

const here = import.meta.dirname, PARTS = 4;
const plain = (html) => html.replace(/<[^>]+>/g, ' ').replace(/&quot;/g, '"').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&amp;/g, '&').replace(/\s+/g, ' ').replace(/ ([.,:;?!])/g, '$1').trim();

async function bundled() {
  const { rolldown } = await import('rolldown');
  const out = join(mkdtempSync(join(tmpdir(), 'civic-openings-')), 'openings.mjs');
  const entry = `export { view, NOWHERE } from ${JSON.stringify(join(here, '../src/country/view.ts'))}; export { slots, pictured } from ${JSON.stringify(join(here, '../src/country/slots.ts'))};`;
  const bundle = await rolldown({ input: 'entry', plugins: [{ name: 'entry', resolveId: (id) => (id === 'entry' ? id : null), load: (id) => (id === 'entry' ? entry : null) }] });
  await bundle.write({ file: out, format: 'esm' });
  return pathToFileURL(out).href;
}

/** One row for each active place: id, kind, people, title, description, headline, lede, the numbers under it, picture. */
export async function openings(where = '1') {
  const code = await bundled();
  const parts = await Promise.all(Array.from({ length: PARTS }, (_, part) => new Promise((done, fail) => {
    const w = new Worker(new URL(import.meta.url), { workerData: { code, part, where } });
    w.once('message', done); w.once('error', fail);
  })));
  return parts.flat();
}

if (!isMainThread && workerData?.code) {
  const { code, part, where } = workerData, { view, slots, pictured, NOWHERE } = await import(code);
  const db = new DatabaseSync(resolve(process.env.US_DB ?? join(here, '../../build/us.db')), { readOnly: true });
  /* Who else is in the county isn't in any opening, and it is the slow part. */
  const held = new Map(), sql = { all: async (text, ...values) => (/FROM counties c/.test(text) ? [] : (held.get(text) ?? held.set(text, db.prepare(text)).get(text)).all(...values)) };
  const rows = [];
  for (const { json } of db.prepare(`SELECT c.json FROM cards c JOIN places p ON p.id = c.id WHERE p.active = 1 AND p.pk % ${PARTS} = ${part} AND (${where})`).iterate()) {
    const card = JSON.parse(json), v = await view(sql, card.id, NOWHERE, card), s = slots(v, NOWHERE), p = pictured(v);
    rows.push({ id: card.id, kind: card.kind, people: card.population ?? 0, title: s.title, description: s.description, headline: plain(s.headline), lede: plain(s.lede), cards: plain(s.around.replace(/<img[^>]*>/g, '') + s.numbers), picture: [p.big ?? p.question, p.tells, p.other && `${p.other.name} ${p.other.says}`, p.more, p.source].filter(Boolean).join(' | ') });
  }
  parentPort.postMessage(rows);
} else if (process.argv[1] === import.meta.filename) {
  const all = await openings();
  if (process.argv[2] !== '--check') for (const r of all) process.stdout.write(`${Object.values(r).join('\t')}\n`);
  else check(all);
}

/** Each mistake that somebody once read on a page, and where it can't be. */
function check(all) {
  const LAST = /(?:^|\s)(?:St|Ste|Mt|Ft|Dr|No|U\.S)\.$/, every = (r) => [r.title, r.description, r.headline, r.lede, r.cards, r.picture].join(' ');
  const RULES = [
    ['a description that isn’t whole sentences', (r) => !/[.?!]$/.test(r.description) || /\d (?:See|Nobody|From) /.test(r.description)],
    ['a description cut in the middle of a name', (r) => LAST.test(r.description) || LAST.test(r.headline)],
    ['a description longer than a search engine shows', (r) => r.description.length > 200],
    ['money without its year', (r) => r.description.includes('$') && !/\b20\d\d\b/.test(r.description)],
    ['a number for each person that reads like the whole', (r) => /\bspent \$[\d.,]+ in \d{4}/.test(r.description)],
    ['a state in the middle of a possessive', (r) => /, [A-Z][a-z]+(?: [A-Z][a-z]+)?[’']s? (?!Office)/.test(r.description) && !/^[^,]+, [^.]+\. /.test(r.description)],
    ['an answer that starts with a small letter', (r) => /\? [a-z]/.test(r.headline)],
    ['“In the end of June”', (r) => /\bIn the end of\b/.test(every(r))],
    ['“less than 9 in 10”', (r) => /\b(?:more|less|fewer) than 9 in 10\b/i.test(every(r))],
    ['a change in students too big to be children', (r) => Number(/([\d.]+)% (?:more|fewer) students/.exec(every(r))?.[1] ?? 0) > 50],
    ['nothing, as news', (r) => /: \$?0\.?$/.test(r.headline)],
    ['records said to be public that nobody has looked for', (r) => /\b[Ii]ts (?:own )?(?:budget|records?) (?:is|are) public, and/.test(every(r))],
    ['a place that “runs” what it may only pay for', (r) => /\bruns its own\b/.test(every(r))],
    ['two sentences run into one', (r) => /(?:million|billion|\d)[A-Z][a-z]+ (?!\d)/.test(`${r.lede} ${r.cards}`) || /[a-z][.?!][A-Z][a-z]/.test(`${r.lede} ${r.cards}`)],
    ['a count said to be a share', (r) => /(?<!%) of adult citizens/.test(r.cards)],
    ['a word that isn’t there', (r) => /\bundefined\b|\bNaN\b|\*\*/.test(every(r))],
    ['a word twice', (r) => /\b(the|a|an|in|of|is) \1\b/i.test(every(r))],
    ['places compared with others at under 1,000 people', (r) => ['city', 'town', 'county'].includes(r.kind) && r.people < 1000 && /for each resident\. .*(?:its size) spend/.test(r.headline)],
  ];
  const found = RULES.map(([name, bad]) => ({ name, bad: all.filter(bad) })).filter((f) => f.bad.length);
  const same = [...Map.groupBy(all, (r) => r.title).values()].filter((rs) => rs.length > 1).flat().length;
  /* The Census Bureau lists a few districts twice under one name. */
  if (same > 60) found.push({ name: `a title that another place has too: ${same}`, bad: [] });
  for (const { name, bad } of found) console.error(`${bad.length.toLocaleString('en-US')} with ${name}${bad.slice(0, 3).map((r) => `\n  ${r.id}: ${r.headline} | ${r.description}`).join('')}`);
  console.log(`${all.length.toLocaleString('en-US')} openings read. ${found.length ? 'Not all of them are right.' : 'None has a mistake we know.'}`);
  if (found.length) process.exitCode = 1;
}
