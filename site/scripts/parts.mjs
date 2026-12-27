/* Each part of a dollar in every place of a state, so that whoever touches one in the sky sees it among the others: what a town's schools, its county and its city hall get of a
   property tax dollar, by its own receipt, and what the state, local taxes and fees, and the federal government pay of a dollar for the schools. It comes after explore.mjs and
   scenes.mjs and writes scenes/numbers/<state>-parts.json, for the same places as explore/<state>.json. The cents are those of the receipts and of /ask. */
import { existsSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { gunzipSync } from 'node:zlib';
import { homeIn } from '../src/country/home.ts';
import { schoolCents } from '../../mcp/src/cents.ts';

const homes = resolve(process.argv[2] ?? join(import.meta.dirname, '../.astro/homes')), root = resolve(import.meta.dirname, '../..'), only = process.env.ONLY?.split(','), YEAR = '2023-24', MANY = 30;
if (!existsSync(join(homes, 'explore')) || !existsSync(join(homes, 'scenes/numbers'))) { console.log('No numbers here, so no dollar has parts.'); process.exit(0); }
const read = (f) => JSON.parse(readFileSync(join(homes, f), 'utf8'));
const which = (l) => (l.hall ? 'tohall' : l.name === 'Schools' ? 'toschools' : / (?:County|Parish)$|^The county$/.test(l.name) ? 'tocounty' : undefined);
let made = 0;
for (const f of readdirSync(join(homes, 'explore')).filter((x) => /^[a-z]{2}\.json$/.test(x))) {
  const state = f.slice(0, 2); if (only && !only.includes(state)) continue;
  const { places, rows: shown } = read(`explore/${f}`), /* Career centers and other bodies without schools of their own stand beside no district there, and beside none here. */ fair = shown['student.schools']?.r, rows = {}, at = Object.fromEntries(['city', 'town', 'schools', 'county'].map((p) => [p, new Map((places[p] ?? []).map((q, i) => [`${state}/${q[0]}`, i]))]));
  const put = (key, year, i, v) => { const r = (rows[key] ??= { y: [year], r: {} }); if (r.y[0] < year) r.y[0] = year; r.r[i] = [v]; };
  for (const g of readdirSync(join(homes, state)).filter((x) => /^[0-9a-z]{2,3}\.json$/.test(x))) { const file = read(`${state}/${g}`);
    for (const id of Object.keys(file.places)) for (const pool of ['city', 'town']) { const i = at[pool].get(id), slip = i === undefined ? undefined : homeIn(file, id)?.money?.find((m) => m.id === 'receipt')?.receipt; if (slip?.of !== 'town') continue; for (const l of slip.lines) { const key = which(l); if (key) put(`${key}.${pool}`, slip.year, i, l.cents); } } }
  const table = join(root, `places/us/spending-schools/figures/${state}.csv.gz`), paid = new Map();
  if (existsSync(table)) { const [head, ...lines] = gunzipSync(readFileSync(table)).toString().split('\n'), names = head.split(','), col = (n) => names.indexOf(n), [p, m, c, y, v, s] = ['place', 'measure', 'category', 'period', 'value', 'status'].map(col);
    for (const l of lines) { const q = l.split(','); if (q[y] === YEAR && !q[c] && ['state', 'local', 'federal'].includes(q[m])) (paid.get(q[p]) ?? paid.set(q[p], {}).get(q[p]))[q[m]] = q[s] === 'estimated' ? NaN : Number(q[v]); } }
  for (const [id, d] of paid) { const i = at.schools.get(id); if (i === undefined || (fair && !fair[i]) || !(d.state + d.local + d.federal > 0)) continue; const c = schoolCents(d); for (const k of ['state', 'local', 'federal']) put(`from${k}.schools`, YEAR, i, c[k]); }
  for (const key of Object.keys(rows)) if (Object.keys(rows[key].r).length < MANY) delete rows[key];
  writeFileSync(join(homes, 'scenes/numbers', `${state}-parts.json`), JSON.stringify({ v: 'p1', rows })); made++;
  if (only) console.log(state, Object.entries(rows).map(([k, r]) => `${k} ${r.y[0]} ${Object.keys(r.r).length}`).join(', '));
}
console.log(`The parts of a dollar in ${made} states.`);
