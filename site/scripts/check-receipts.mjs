/* "Who gets the property tax in Ludlow?" and "How much property tax does Pennsauken collect?", asked the three ways there are: in
   the box, on the answer's own page and by an agent with find_data. All three have to say what the place's receipt or its state's
   own file says. Once an agent and the box said that we don't have what the page of the town printed.
   Ten towns from every state, spread over all it has. Needs build/*.db and the packages in mcp/.
   npm run check:receipts [-- <how many from each state>] */
import { existsSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { at, find, ready, to } from './answers.mjs';

if (!ready) { console.error('No packages in mcp/. Run npm ci there first.'); process.exit(1); }
const MANY = Number(process.argv[2] ?? 10), build = resolve(process.env.MCP_BUILD ?? join(import.meta.dirname, '../../build')), started = performance.now();
const us = new DatabaseSync(join(build, 'us.db'), { readOnly: true });
/* A name that two places in a state share gets a question back, and rightly so. Those stay out. */
const bare = (name) => name.toLowerCase().replace(/^(?:the )?(?:town|city|village|borough|township) of /, '').replace(/ (?:charter township|township|town|city|village|borough|county)$/, '');
const all = us.prepare("SELECT p.id, p.name, p.kind, p.county, f.json FROM places p LEFT JOIN facts f ON f.place = p.pk WHERE p.active = 1 AND p.kind IN ('state', 'county', 'city', 'town') ORDER BY p.id").all();
const facts = new Map(all.map((p) => [p.id, new Map(JSON.parse(p.json ?? '[]').map((f) => [f.id, f]))])), title = new Map(all.map((p) => [p.id, p.name])), states = Map.groupBy(all, (p) => p.id.slice(0, 2));
const spread = (list) => (list.length <= MANY ? list : Array.from({ length: MANY }, (_, i) => list[Math.floor((i + 0.5) * list.length / MANY)]));
const first = (f) => f.say.slice(0, f.lead ?? f.say.length).trim(), plain = (text) => (text ?? '').replaceAll('**', '').trim();

const wrong = [], asked = { receipt: 0, tax: 0 }, from = { receipt: new Set(), tax: new Set() };
/** Asks in the box, opens the page it leads to by its address, and lets an agent ask. `right` says what is wrong with one of them. */
async function three(p, q, topic, right) {
  asked[topic === 'receipt' ? 'receipt' : 'tax']++;
  // The box gives no number from typed words where it is online. Asked to, it has to say the same one as the page.
  const [box, page, agent] = [await to(JSON.stringify({ q }), 'careful'), await at(`/${p.id}/ask/${topic}`), await find(q)];
  const ways = { 'the box': box && { no: box.kind !== 'answer', says: [box.instead, box.say].join(' ') }, 'the page': page && { no: page.kind !== 'answer', says: [page.instead, page.say].join(' ') }, find_data: { no: !agent.meaning, says: agent.summary } };
  for (const [way, said] of Object.entries(ways)) { const problem = !said ? 'nothing' : right(said); if (problem) wrong.push(`${q}\n    ${way}: ${problem === true ? '' : `${problem}, `}"${plain(said?.says).slice(0, 170)}"`); }
}
for (const [state, places] of states) {
  const shared = new Map(); for (const p of places) if (p.kind !== 'state') shared.set(bare(p.name), (shared.get(bare(p.name)) ?? 0) + 1);
  const towns = places.filter((p) => ['city', 'town'].includes(p.kind) && shared.get(bare(p.name)) === 1), words = `, ${title.get(state)}`;
  /* A town's own receipt, or its county's, or its state's, as the page of the town says it. Towns with their own come first. */
  const receipt = (p) => [p.id, ...(p.county ?? '').split('|'), state].map((id) => facts.get(id)?.get('receipt')).filter(Boolean);
  const own = towns.filter((p) => facts.get(p.id).has('receipt')), others = towns.filter((p) => !facts.get(p.id).has('receipt') && receipt(p).length);
  for (const p of [...spread(own), ...spread(others)].slice(0, Math.max(MANY, Math.min(own.length, MANY) + 2))) {
    const may = receipt(p).map((f) => plain(first(f))), it = facts.get(p.id).has('receipt') ? may.slice(0, 1) : may;
    from.receipt.add(state);
    await three(p, `Who gets the property tax in ${p.name}${words}?`, 'receipt', ({ no, says }) => (no ? 'it has none' : it.some((say) => plain(says).includes(say)) ? '' : `it should say "${it[0]}"`));
  }
  /* What a town charges, where only the state's own file has it. */
  const file = join(build, `${state}.db`);
  if (!existsSync(file)) continue;
  const db = new DatabaseSync(file, { readOnly: true }), known = new Set(db.prepare("SELECT DISTINCT government_id id FROM figures WHERE category = '' AND value > 0 AND status <> 'partial' AND measure_id IN (?, ?, ?)").all(...(state === 'nj' ? ['nj/budget/levy', '', ''] : [`${state}/taxes/levy`, `${state}/taxes/billed`, ''])).map((r) => r.id));
  for (const p of spread(towns.filter((p) => known.has(p.id) && !facts.get(p.id).has('property-tax')))) {
    from.tax.add(state);
    await three(p, `How much property tax does ${p.name}${words} collect?`, 'property-tax', ({ no, says }) => (no || !/\$\d/.test(says) || /Nobody reported|We don’t (?:know|have)/.test(says) ? 'the state has it' : ''));
  }
}
if (wrong.length) console.error(`${wrong.slice(0, 40).join('\n')}\n${wrong.length} answers are wrong.`);
console.log(`${asked.receipt} towns in ${from.receipt.size} states asked who gets the property tax, and ${asked.tax} in ${from.tax.size} how much they collect, three ways each, in ${Math.round((performance.now() - started) / 1000)} seconds.`);
process.exit(wrong.length || !asked.receipt || !asked.tax ? 1 : 0);
