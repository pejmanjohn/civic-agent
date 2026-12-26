/* Every page that says how far its spending is from the middle, held against the amounts that stand on the pages themselves. It works
   the middle ones out again from those, so it asks nothing of the code that says them. Stops when a sentence says "twice" or "10 times"
   and it isn't, when one that should say it doesn't, and when an amount that isn't there is compared.
   npm run check:far. A few seconds. Needs build/us.db. After new data: python3 -m registry.spending_checked far */
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { pathToFileURL } from 'node:url';
import { rolldown } from 'rolldown';

const here = import.meta.dirname, out = join(mkdtempSync(join(tmpdir(), 'civic-far-')), 'far.mjs');
const entry = `export { settled, SPENT } from ${JSON.stringify(join(here, '../src/country/settled.ts'))};`;
await (await rolldown({ input: 'entry', plugins: [{ name: 'entry', resolveId: (id) => (id === 'entry' ? id : null), load: (id) => (id === 'entry' ? entry : null) }] })).write({ file: out, format: 'esm' });
const { settled, SPENT } = await import(pathToFileURL(out).href), db = new DatabaseSync(resolve(process.env.US_DB ?? join(here, '../../build/us.db')), { readOnly: true });

const SIZES = [500, 1000, 2500, 10000, 50000], TOP = SIZES.length, size = (people) => SIZES.filter((s) => people >= s).length;
const pages = db.prepare(`SELECT p.id,p.name,p.state,p.kind,p.population,f.json facts,${SPENT} FROM facts f JOIN places p ON p.pk=f.place WHERE p.active=1 AND p.kind IN ('city','town','county')`).all()
  .flatMap((p) => JSON.parse(p.facts).filter((f) => f.id === 'spending').map((f) => ({ ...p, f, group: `${p.state} ${p.kind} ${size(p.population)}`, each: /^for each resident/.test(f.label) && !f.apart ? Number(f.short.replace(/[$,]/g, '')) : 0 })));
const middles = new Map([...Map.groupBy(pages.filter((p) => p.each && p.population), (p) => p.group)].filter(([, all]) => all.length >= 10).map(([k, all]) => {
  const n = all.map((p) => p.each).sort((a, b) => a - b), half = n.length >> 1;
  return [k, n.length % 2 ? n[half] : (n[half - 1] + n[half]) / 2];
}));
const wrong = [], count = { twice: 0, '10 times': 0, part: 0 };
for (const p of pages) {
  const [told] = settled([p.f], JSON.parse(p.spent ?? '[]'), p), times = p.each && p.population && middles.has(p.group) ? p.each / middles.get(p.group) : 0, bad = (what) => wrong.push(`${what}: /${p.id}, ${times.toFixed(3)} times. ${told.say}`);
  for (const text of [told.say, told.careful ?? '']) {
    const said = /at least (twice|10 times) as much as in the middle (one of )?/.exec(text), least = said ? (said[1] === 'twice' ? 2 : 10) : 0;
    if (said && times < least) bad(`says ${said[1]} and isn’t`);
    if (said && !text.includes(`For each resident that is ${said[0]}`)) bad('doesn’t say for whom');
    if (said && !!said[2] !== (size(p.population) === TOP)) bad('names the wrong group');
    if (told.trust === 'unchecked' && least !== (times >= 10 ? 10 : times >= 2 ? 2 : 0)) bad('should say how far it is');
  }
  const [, far] = /at least (twice|10 times) as much/.exec(told.say) ?? [], part = /file puts (?:about )?([\d.]+)% of its spending under/.exec(told.say);
  if (far) count[far]++;
  if (part) { count.part++; if (times < 10 || Number(part[1]) < 50) bad('names a part that isn’t the reason'); }
}
for (const w of wrong.slice(0, 12)) console.error(w.slice(0, 420));
console.log(`${pages.length.toLocaleString('en-US')} pages with a total, ${middles.size} middle ones. ${count.twice.toLocaleString('en-US')} say “twice”, ${count['10 times']} say “10 times”, ${count.part} name a part. ${wrong.length || 'None'} wrong.`);
if (wrong.length || !count.twice) process.exit(1);
