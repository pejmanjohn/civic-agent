/* Checks that the site says every figure the way the engine does, and that no link inside an
   answer points at a place the search index does not know. Run after npm run build:fast.
   node scripts/check-data.mjs */
import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { asked, related } from '../src/answers.ts';
import { answer } from '../src/data.ts';
import { words } from '../src/lib/format.ts';

const root = process.env.SITE_DATA ?? '../build/site', read = (p) => JSON.parse(readFileSync(`${root}/${p}`, 'utf8'));
const paths = new Set(read('search.json').map((r) => r.path));
let figures = 0; const wrong = [];
/* Washington's answers, then the country's. check-text.mjs checks the links of the country's against the registry. */
const pages = ['answers', 'answers/us'].flatMap((folder) => (existsSync(`${root}/${folder}`) ? readdirSync(`${root}/${folder}`).filter((f) => f.endsWith('.json')).map((f) => `${folder}/${f}`) : [])).filter((f) => !/^answers\/us(-sources)?\.json$/.test(f));
for (const file of pages) {
  const a = read(file), national = a.slug.startsWith('us/');
  /* Under "Read next" stand other questions, and each of them once. */
  const next = related(answer(a.slug)).map(asked);
  if (next.length < 3 || new Set([a.question, asked(a), ...next]).size < (a.question === asked(a) ? 4 : 5)) wrong.push(`${a.slug} offers "${next.join('", "')}" next`);
  for (const [key, f] of Object.entries(a.figures)) {
    if (f.exact) continue;
    figures++;
    if (words(f.value, f.unit) !== f.display) wrong.push(`${a.slug} ${key}: data says ${f.display}, site says ${words(f.value, f.unit)}`);
  }
  for (const c of Object.values(a.charts)) for (const s of c.series) for (const p of s.points) if (!national && p.link && !paths.has(p.link)) wrong.push(`${a.slug}: no page for ${p.link}`);
}
/* The same check on every place, which covers small dollar amounts and counts. */
for (const file of readdirSync(`${root}/places`)) {
  for (const y of Object.values(read(`places/${file}`).years)) for (const [key, unit] of [['spending', 'usd'], ['per_resident', 'usd_per_person'], ['per_resident_without_utilities', 'usd_per_person'], ['population', 'count']]) {
    if (y[key] == null) continue;
    figures++;
    if (words(y[key], unit) !== y.display[key]) wrong.push(`${file} ${key}: data says ${y.display[key]}, site says ${words(y[key], unit)}`);
  }
}
if (wrong.length) { console.error(wrong.join('\n')); process.exit(1); }
console.log(`${figures.toLocaleString('en-US')} figures match the engine's words. Every link in the answers has a page to go to, and each story offers three others.`);
