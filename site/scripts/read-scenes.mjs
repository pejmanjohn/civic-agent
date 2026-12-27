/* Reads openings aloud. A hundred by lot: twenty from places under 500 people, ten where nothing is unusual, the rest from anywhere, with what each says first.
   node scripts/read-scenes.mjs [how many]      SEED=2   ALL=1 with every scene   POOL=county or schools   KIND=cents.low only these   IDS=oh/dayton,mo/lupus
   node scripts/read-scenes.mjs --forms         how often each first sentence appears, its names and numbers taken out */
import { readdirSync, readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { scenesIn } from '../src/country/scenes.ts';

const homes = resolve(process.env.HOMES ?? join(import.meta.dirname, '../.astro/homes')), read = (f) => JSON.parse(readFileSync(join(homes, f), 'utf8')), args = process.argv.slice(2), only = process.env.ONLY?.split(',');
const states = readdirSync(join(homes, 'scenes')).filter((s) => /^\w\w$/.test(s) && (!only || only.includes(s))), all = [], explore = new Map();
for (const s of states) {
  explore.set(s, read(`explore/${s}.json`)); 
  const size = new Map(Object.entries(explore.get(s).places).flatMap(([pool, list]) => list.filter((p) => (pool === 'schools') === p[0].startsWith('schools/')).map((p) => [`${s}/${p[0]}`, [p[2], p[1], pool]])));
  for (const f of readdirSync(join(homes, 'scenes', s))) {
    const file = read(`scenes/${s}/${f}`);
    for (const id of Object.keys(file.places)) { const list = scenesIn(file, id), [people, name, pool] = size.get(id) ?? [0, id, '']; all.push({ id, list, people, name, pool, plain: !!list[0].plain }); }
  }
}
const poolOf = (c) => c.set[1].split('.')[1], other = (id, c) => (c.w === undefined ? '' : explore.get(id.slice(0, 2)).places[poolOf(c)][c.w][1]);
const said = (id, c, text = c.line) => text.replace('{W}', `[${other(id, c)}]`).replace('{V}', '[…]');
export const form = (head) => head.replace(/\$?\d[\d,.]*%?/g, '#').replace(/\b(?:one|two|three|four|five|six|seven|eight|nine|ten|twice|half|a third|a quarter|a fifth|a tenth)\b/gi, '#').replace(/(?:about|nearly|more than|less than) #/g, '#').replace(/(?:# (?:times|or) )+#?/g, '# ').replace(/\b(?:City|Town|Village|Borough) hall|The (?:township|county|parish|plantation)|(?:city|town|village|borough) hall|the (?:township|county|parish|plantation)/g, 'HALL').replace(/\b(?:city|town|village|borough|township|county|parish|plantation)\b/g, 'PLACE').replace(/\bin [A-Z][\w. ’-]* (?:County|Parish)/g, 'here').replace(/\s+/g, ' ');
const lot = (n, list, seed) => { let x = seed * 7919 + 17; const next = () => (x = (x * 48271) % 2147483647) / 2147483647, pool = [...list], out = []; while (out.length < n && pool.length) out.push(...pool.splice(Math.floor(next() * pool.length), 1)); return out; };
if (process.env.IDS || process.env.KIND) {
  const ids = process.env.IDS?.split(','), chosen = ids ? all.filter((p) => ids.includes(p.id)) : lot(Number(args[0] ?? 12), all.filter((p) => p.list.some((c) => c.kind === process.env.KIND)), Number(process.env.SEED ?? 1));
  for (const p of chosen) { console.log(`\n${p.name} (${p.id}, ${p.people})`); for (const c of p.list) if (ids || c.kind === process.env.KIND) console.log(`  [${c.kind}] ${c.head}\n      ${said(p.id, c)}${c.then ? `\n      then: ${c.then[0]} ${said(p.id, c, c.then[1])}` : ''}\n      ${c.set.join(' ')} · own ${c.own} ${c.unit} · ${c.from}, ${c.when} · ${c.more ?? 'no address'}${c.who ? `\n      who: ${c.who.say}${c.who.next ? ` ${c.who.next}` : ''}` : ''}`); }
} else if (args[0] === '--forms') {
  const towns = all.filter((p) => p.pool !== 'schools'), n = towns.length, seen = new Map(), kinds = new Map();
  for (const p of towns) { const k = form(p.list[0].head); seen.set(k, (seen.get(k) ?? 0) + 1); kinds.set(p.list[0].kind, (kinds.get(p.list[0].kind) ?? 0) + 1); }
  const top = (m) => [...m].sort((a, b) => b[1] - a[1]);
  for (const [k, v] of top(seen).slice(0, 25)) console.log(`${((100 * v) / n).toFixed(1)}%  ${v}  ${k}`);
  console.log(`\n${seen.size} forms for ${n} cities, towns and counties. ${towns.filter((p) => p.plain).length} open on something ordinary.\n${top(kinds).map(([k, v]) => `${k} ${v}`).join(', ')}\nscenes: ${[1, 2, 3, 4].map((k) => `${k}: ${towns.filter((p) => p.list.length === k).length}`).join(', ')}`);
} else {
  const n = Number(args[0] ?? 100), seed = Number(process.env.SEED ?? 1), towns = all.filter((p) => (process.env.POOL ? p.pool === process.env.POOL : p.pool !== 'schools')), small = lot(Math.round(n * 0.2), towns.filter((p) => p.people < 500 && !p.plain), seed), plain = lot(Math.round(n * 0.1), towns.filter((p) => p.plain), seed + 1), rest = lot(n - small.length - plain.length, towns.filter((p) => !small.includes(p) && !plain.includes(p)), seed + 2);
  [...small, ...plain, ...rest].forEach((p, i) => { for (const c of process.env.ALL ? p.list : p.list.slice(0, 1)) console.log(`${i + 1}. ${p.name}, ${p.id.slice(0, 2).toUpperCase()} (${p.pool} ${p.people.toLocaleString('en-US')}) [${c.kind}]\n   ${c.head}\n   ${said(p.id, c)}${c.who ? `\n   ${c.who.say}${c.who.next ? ` ${c.who.next}` : ''}` : ''}`); });
}
