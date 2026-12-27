/* The page of a Washington city or county says what it spends for each resident without utilities, and the answer about spending says it
   with them. A reader found $1,753 on one and $2,509 on the other, and trusted neither. So the answer has to have both, and the second has
   to be the page's own. Stops when the two differ, or when an answer doesn't say what its total leaves out.
   npm run check:totals. A few seconds. Needs build/us.db, build/wa.db and build/site/compare. */
import { mkdtempSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { pathToFileURL } from 'node:url';
import { rolldown } from 'rolldown';

const here = import.meta.dirname, build = resolve(process.env.CIVIC_BUILD ?? join(here, '../../build')), out = join(mkdtempSync(join(tmpdir(), 'civic-totals-')), 'totals.mjs');
const code = (file) => JSON.stringify(join(here, '../../mcp/src', file)), entry = `export { open } from ${code('book.ts')}; export { topicOf } from ${code('asks.ts')};`;
await (await rolldown({ input: 'entry', platform: 'node', plugins: [{ name: 'entry', resolveId: (id) => (id === 'entry' ? id : null), load: (id) => (id === 'entry' ? entry : null) }] })).write({ file: out, format: 'esm', codeSplitting: false });
const { open, topicOf } = await import(pathToFileURL(out).href);

/** A built file, asked the way the Worker asks its database. */
function held(file) {
  const db = new DatabaseSync(file, { readOnly: true }), kept = new Map();
  const statement = (sql) => kept.get(sql) ?? kept.set(sql, db.prepare(sql)).get(sql);
  const prepare = (sql, args = []) => {
    const all = async () => ({ results: statement(sql).all(...args) });
    return { bind: (...a) => prepare(sql, a), all, first: async () => (await all()).results[0] ?? null };
  };
  return { prepare, batch: (list) => Promise.all(list.map((s) => s.all())) };
}
const env = { DB_us: held(join(build, 'us.db')), DB_wa: held(join(build, 'wa.db')), lost: async () => new Set() };
const usd = (n) => `$${n >= 10 ? Math.round(n).toLocaleString('en-US') : n.toFixed(2)}`;
const FORM = /^That is (\$[\d,.]*\d) for each resident(?:, and (\$[\d,.]*\d) without [a-z, ]+)?\./, wrong = [], count = { both: 0, none: 0, other: 0 };

for (const name of ['cities', 'counties']) {
  const table = JSON.parse(readFileSync(join(build, 'site/compare', `${name}.json`), 'utf8')), at = (column) => table.columns.indexOf(column);
  for (const row of table.rows) {
    const id = `wa/${row.slug}`, b = await open(env, id), told = b && topicOf.get('spending').tell(b);
    if (!told) { wrong.push(`${id} has no answer`); continue; }
    const line = told.line ?? '', mine = row.years[told.f.period], [, all, core] = FORM.exec(line) ?? [];
    if (!line.includes('Construction and debt payments aren’t in it.')) wrong.push(`${id} doesn’t say what isn’t in it: ${line}`);
    if (!all || !mine) { count.other++; continue; }
    const each = usd(mine[at('per_resident')]), without = usd(mine[at('per_resident_without_utilities')]);
    if (all !== each || (core ?? all) !== without) wrong.push(`${id}, ${told.f.period}: the page has ${each} and ${without}, the answer ${all} and ${core ?? 'no other'}`);
    count[core ? 'both' : 'none']++;
  }
}
for (const w of wrong.slice(0, 12)) console.error(w);
console.log(`${count.both} places in Washington with both amounts, each the page’s own. ${count.none} without a utility to name, ${count.other} with no amount for each resident. ${wrong.length || 'None'} wrong.`);
if (wrong.length || !count.both) process.exit(1);
