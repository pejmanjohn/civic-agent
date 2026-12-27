/* Holds every sentence about what somebody charged in property tax against the state's own file: "Mendota Community Consolidated School District 289 charged $10.3 million for 2025, after
   $8.1 million for 2023. That is 26% more." It reads the finished words on the pages back and works out again who is meant, both amounts, the percentages, and the inflation of the same
   years from the Bureau of Labor Statistics. It uses nothing of the program that made them (mcp/src/charged.ts). Everybody else on the bill has a row in what an
   agent gets, and those are held against the file as well. "Charged 26% more" may stand nowhere without the dollars of both years, the
   inflation, and that the record doesn't say why.    npm run check:charged      ONLY=wa,il      SHOW=9 */
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { homeIn } from '../src/country/home.ts';

const root = resolve(import.meta.dirname, '../..'), homes = resolve(process.env.HOMES ?? join(import.meta.dirname, '../.astro/homes')), build = resolve(process.env.HOMES_BUILD ?? join(root, 'build')), only = process.env.ONLY?.split(','), SHOW = Number(process.env.SHOW ?? 5);
const { at: at_ } = await import('./answers.mjs');
const db = (name) => new DatabaseSync(join(build, `${name}.db`), { readOnly: true }), us = db('us'), found = new Map(), met = new Map(), wrong = (what, tell) => { (found.get(what) ?? found.set(what, []).get(what)).push(tell); }, ok = (what) => met.set(what, (met.get(what) ?? 0) + 1);
/** The files with what each one charged, by state. In Washington a town's page has the parts of its county's bill. */
const FILES = { wa: ['wa/taxes-property/property_tax_own_levy'], in: ['in/taxes/levy'], il: ['il/taxes/billed'], nj: ['nj/taxes/levy'], ny: ['ny/taxes/levy', 'ny/taxes-schools/levy'] }, IN_COUNTY = 'wa/taxes-property/property_tax_billed';
const places = new Map(us.prepare("SELECT id, name, kind, county, nces_id nces FROM places WHERE active = 1 AND kind IN ('city','town','county','school')").all().map((p) => [p.id, p]));
const taught = new Map(readFileSync(join(root, 'registry/evidence/town-schools.tsv'), 'utf8').trimEnd().split('\n').slice(1).map((l) => l.split('\t')).map(([id, some = '']) => [id, some.split(' ').filter(Boolean).map((s) => (s.includes('/') ? s : `${id.slice(0, 2)}/schools/${s}`))]));
/* Who lives in which district, by the federal map (registry/evidence/town-districts.tsv). */
{ const by = new Map([...places.values()].filter((p) => p.nces).map((p) => [p.nces, p.id])); for (const [id, , all = ''] of readFileSync(join(root, 'registry/evidence/town-districts.tsv'), 'utf8').trimEnd().split('\n').slice(1).map((l) => l.split('\t'))) taught.set(id, [...new Set([...(taught.get(id) ?? []), ...all.split(' ').map((q) => by.get(q.split(':')[0])).filter(Boolean)])]); }
const cpi = new Map(us.prepare("SELECT f.period, f.value FROM figures f JOIN measures m ON m.pk = f.measure WHERE m.id = 'us/about-inflation/cpi_us' AND f.category = ''").all().map((f) => [f.period, f.value]));
const UNIT = { million: 1e6, billion: 1e9 }, AMOUNT = '\\$[\\d,.]*\\d(?: (?:million|billion))?', YEAR = '\\d{4}(?:-\\d\\d)?';
/** Whether a printed amount is this one, to its last digit. Thousands are printed whole. */
const is = (said, value) => { const [, n, word] = /^\$([\d,.]+)(?: (\w+))?$/.exec(said), v = Number(n.replaceAll(',', '')) * (UNIT[word] ?? 1), step = word ? UNIT[word] * 10 ** -(/\.(\d+)/.exec(n)?.[1].length ?? 0) : v >= 10000 ? 1000 : 1; return Math.abs(v - value) <= step * 0.5001; };
const pct = (a, b) => Math.round(Math.abs(b / a - 1) * 100), LAST = 'The state’s record doesn’t say why.';

for (const state of Object.keys(FILES).filter((s) => existsSync(join(homes, s)) && (!only || only.includes(s)))) {
  const get = db(state).prepare('SELECT value FROM figures WHERE government_id = ? AND measure_id = ? AND category = ? AND period = ?'), at = (id, measure, category, y) => get.get(id, measure, category, y)?.value;
  for (const f of readdirSync(join(homes, state))) {
    const file = JSON.parse(readFileSync(join(homes, state, f), 'utf8'));
    for (const id of Object.keys(file.places)) {
      const say = homeIn(file, id)?.a.find((l) => l[0] === 'property-tax-why')?.[1], p = places.get(id); if (!say || !/ charged /.test(say) || !p) continue;
      const tell = `${id}: ${say}`, no = (what) => wrong(what, tell);
      if (!say.endsWith(LAST)) { /\d% (?:more|less)|\d%\*\* (?:more|less)/.test(say) ? (/^We can’t say why\. .+ less /.test(say) ? ok('only less, and we can’t say why') : /The school districts charged/.test(say) ? ok('as before, because nobody prints what several districts charge together') : / less for .+ the year before|less in the .+ the year before/.test(say) && !/% more|%\*\* more/.test(say) ? ok('less than the year before, in the old words') : no('a percentage without its dollars, its inflation or that nobody says why')) : ok('about the same, or nobody charged more'); continue; }
      ok('sentences');
      const [, who, now_, of = '', to, was_, from, rest] = new RegExp(`^(.+?) charged \\*\\*(${AMOUNT})\\*\\*(, not counting its road tax,| in [A-Z].+?)? for (${YEAR}), after (${AMOUNT}) for (${YEAR})\\. (.+)$`).exec(say) ?? [];
      if (!who) { no('words that nobody can read back'); continue; }
      const town = p.kind === 'city' || p.kind === 'town', counties = town ? p.county.split('|').map((c) => places.get(c)).filter(Boolean) : [], near = [p, ...(town ? [...(taught.get(id) ?? []).map((s) => places.get(s)).filter(Boolean), ...counties] : [])];
      /** Both amounts of somebody by name, for two years. Two can have one name, and then one of them has to fit. */
      const amounts = (name, a, z) => {
        const plain = name.replace(/^the state$/, 'The state').replace(/^the county, /, 'The county, ');
        const some = plain === 'The state' ? counties.map((c) => [c.id, IN_COUNTY, 'State schools'])
          : plain.startsWith('The county, the schools and ') ? [[id, FILES[state][0], '']]
          : near.filter((q) => q.name === plain || (q === p && plain.replace(/^(?:Town|City|Village) of /, '') === q.name.replace(/ \((?:town|city|village)\)$/, '')) || plain === q.name.replace(/, .+ County$/, '')).flatMap((q) => (state === 'wa' && town && q.kind === 'county' ? [[q.id, IN_COUNTY, 'County government']] : FILES[state].map((m) => [q.id, m, ''])));
        return some.map(([i, m, c]) => [at(i, m, c, a), at(i, m, c, z)]).filter(([x, y]) => x && y);
      };
      const first = amounts(who, from, to).find(([a, z]) => is(was_, a) && is(now_, z));
      if (!first) { no('an amount that the state’s file doesn’t have'); continue; }
      if (first[1] / first[0] - 1 < 0.01) no('the one that is named first didn’t charge more');
      if (was_ === now_) no('two years with one amount');
      if (state === 'wa' && town && (who === 'The state') !== / in [A-Z]/.test(of)) no('all that the state charges, and not only here'); if (state === 'wa' && town && counties.some((c) => c.name === who) !== /road tax/.test(of)) no('a county without its road tax, and it isn’t said');
      ok('amounts of both years');
      /* The rest, sentence by sentence. */
      let left = rest.slice(0, -LAST.length).trim(); const lost = cpi.has(from) && cpi.has(to) ? cpi.get(to) / cpi.get(from) : undefined, percent = /^That is (\d+)% more, and inflation was (\d+)%\./.exec(left);
      if (percent) { left = left.slice(percent[0].length).trim(); if (Number(percent[1]) !== pct(...first)) no('another percentage'); if (lost === undefined) no('a percentage, and nobody knows the inflation'); else if (Number(percent[2]) !== pct(1, lost)) no('another inflation'); ok('percentages with the inflation of the same years'); }
      else { ok('dollars alone, because the inflation isn’t known yet'); if (lost !== undefined) no('the inflation is known, and it isn’t said'); }
      if (/%/.test(left)) no('a percentage without the inflation');
      left = left.replace(/(?:^| )We can’t say it for .+$/, '').trim();
      /* Everybody else has a row in what an agent gets, with both amounts, and the sentence says how many of them charged more. Each row is held against the file, too. */
      const line = (await at_(`/${id}/ask/property-tax-why`))?.line ?? '', esc = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), known = [...new Set([...near.map((q) => q.name.replace(/, .+ County$/, '')), ...near.map((q) => q.name), 'The state', 'The school districts', 'The schools', 'The county'])].sort((a, b) => b.length - a.length);
      const read = [...line.matchAll(new RegExp(`(?:^|\\. |\\) )((?:(?:Town|City|Village) of )?(?:${known.map(esc).join('|')})): (?:(up|down) ([\\d.]+)%|(the same)|unknown)(?:, (${AMOUNT}) and then (${AMOUNT}))?`, 'g'))], all_ = (line.match(/: (?:(?:up|down) [\d.]+%|the same|unknown)/g) ?? []).length;
      if (state !== 'nj' && read.length !== all_) no(`a row that nobody can read back (${read.length} of ${all_})`);
      const rows = read.filter((m) => m[2] || m[4]).map(([, name, way, n, same, a, z]) => ({ name, v: same ? 0 : (way === 'up' ? 1 : -1) * Number(n), a, z })), others = rows.filter((r) => r.name !== who);
      if (state !== 'nj') for (const r of rows) {
        /* New York's schools count from summer to summer, so on one bill can be two pairs of years. */
        const pairs = [[from, to], ...(state === 'ny' ? [['2024-25', '2025-26'], ['2025', '2026'], ['2024', '2025']] : [])], fits = pairs.flatMap(([a, z]) => amounts(r.name, a, z)).find(([x, y]) => Math.abs((y / x - 1) * 100 - r.v) <= 0.0501 && (!r.a || (is(r.a, x) && is(r.z, y))));
        if (!fits) { wrong('somebody else on the bill with another number', `${r.name} ${r.v}% ${r.a ?? ''} ${r.z ?? ''}: ${tell}`); continue; }
        ok('rows of everybody on the same bill'); r.v = 100 * (fits[1] / fits[0] - 1);
        if (Math.abs(r.v) >= 1 && !r.a) wrong('a row without its two amounts', `${r.name}: ${tell}`);
      }
      const up = others.filter((r) => r.v >= 1).length, COUNT = ['None', 'One', 'Two', 'Three', 'Four', 'Five', 'Six'], many = /^(Both|All (\w+)|(Neither|None|One|Two|Three|Four) of the (\w+)) others we know charged more(, too)?\.$/.exec(left), alone = /^(.+) charged (more, too|about the same|less)\.$/.exec(left), word = (w) => (w === 'Neither' ? 0 : COUNT.findIndex((c) => c.toLowerCase() === w?.toLowerCase()));
      if (many) { const [n, of_] = many[1] === 'Both' ? [2, 2] : many[2] ? [word(many[2]), word(many[2])] : [word(many[3]), word(many[4])]; if (state !== 'nj' && (n !== up || of_ !== others.length)) no(`another number of others who charged more (${up} of ${others.length})`); else ok('how many of the others charged more'); }
      else if (alone) { const [o] = others; if (others.length !== 1 || o.name !== alone[1] || (alone[2] === 'more, too' ? o.v < 1 : alone[2] === 'less' ? o.v > -1 : Math.abs(o.v) > 1.0001)) no('another thing that somebody else did'); else ok('how many of the others charged more'); }
      else if (left) no('words that nobody can read back'); else if (others.length && state !== 'nj') no('others on the bill, and not a word about them');
    }
  }
}
for (const [what, list] of found) { console.error(`${what}: ${list.length.toLocaleString('en-US')}`); for (const l of list.slice(0, SHOW)) console.error(`   ${l.slice(0, 420)}`); }
console.log(`${[...met].map(([k, n]) => `${n.toLocaleString('en-US')} ${k}`).join(', ')}. ${found.size ? '' : 'None is wrong.'}`);
if (!(met.get('sentences') > 100)) { console.error('That is too few to say anything.'); process.exit(1); }
process.exit(found.size ? 1 : 0);
