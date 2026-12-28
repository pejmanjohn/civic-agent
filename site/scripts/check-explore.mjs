/* One truth: a number in the explorer has to be the one that /ask says. For every place of every state that is here, not for some by lot: the same
   number and the same year, for each thing that both say. In every file each row has its office and its years, and each place its name, its county and its
   schools. The page of every place is written once, and every view of every place is said. Nothing may be missing in a sentence, and none may say more than
   was counted. The numbered ones are what a reviewer found on December 26, 2026, and each is looked for everywhere.
   Needs .astro/homes from homes.mjs and explore.mjs.   npm run check:explore      ONLY=wa,mo      SHOW=20 */
import { fork } from 'node:child_process';
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { LEAD } from '../src/country/lead.ts';
import { fixed } from '../src/country/amounts.ts';
import { address, dayOf, explorer, held, inOrder, linked, measures, middle, MOST, PAGES, sentence, source, ticks, under, view, wanted, when, wideFile } from '../src/country/explore.ts';
import { homeFile, homeIn } from '../src/country/home.ts';

const homes = resolve(process.env.HOMES ?? join(import.meta.dirname, '../.astro/homes')), build = resolve(process.env.HOMES_BUILD ?? join(import.meta.dirname, '../../build')), only = process.env.ONLY?.split(','), started = performance.now(), today = new Date().toISOString().slice(0, 10);
const states = (existsSync(join(homes, 'explore')) ? readdirSync(join(homes, 'explore')) : []).filter((f) => /^\w\w\.json$/.test(f)).map((f) => f.slice(0, 2)).filter((s) => !only || only.includes(s));
if (!states.length) { console.error('No numbers here. Run node scripts/homes.mjs and node scripts/explore.mjs first.'); process.exit(1); }
const kept_ = new Map(), read = (f) => kept_.get(f) ?? kept_.set(f, JSON.parse(readFileSync(join(homes, f), 'utf8'))).get(f), bad = new Map(), met = new Map(), alone = new Map(), wrong = (what, line) => (bad.get(what) ?? bad.set(what, []).get(what)).push(line);
const first = (say) => Number(/\*\*[^\d*]*?\$?([\d,]*\.?\d+)/.exec(say)?.[1].replaceAll(',', '')), yearIn = (text) => /\b(?:19|20)\d\d\b(?!.*\b(?:19|20)\d\d\b)/.exec(text)?.[0];
/** The answer's number as the explorer would have it, and its year, or nothing where the answer has another kind of number: a count where there is a rate. */
const SAYS = {
  tax: (say, when_, each) => ({ n: each || /or \$([\d,.]*\d) for each resident/.exec(say)?.[1], y: yearIn(when_) }), spend: (say, w, each) => ({ n: /^\*\*About|says \*\*about/.test(say) ? undefined : each || /^\*\*\$([\d,.]*\d)\*\* for each/.exec(say)?.[1], y: yearIn(w) }),
  owe: (say, w) => ({ n: /or \$([\d,.]*\d) for each resident/.exec(say)?.[1], y: yearIn(w) }), bill: (say) => ({ n: /\$([\d,]+)/.exec(say)?.[1], y: '2024' }), student: (say, w) => ({ n: String(first(say)), y: /(\d{4}-\d\d)/.exec(w)?.[1] }), pupils: (say, w) => ({ n: String(first(say)), y: yearIn(w) }), class: (say, w) => ({ n: String(first(say)), y: yearIn(w) }),
  grad: (say, w) => ({ n: String(first(say)), y: /class of (\d{4})/.exec(w) ? `${Number(/class of (\d{4})/.exec(w)[1]) - 1}` : /(\d{4})/.exec(w)?.[1] }), violent: (say, w) => ({ n: / for every 1,000/.test(say) ? String(first(say)) : undefined, y: yearIn(w) }), 'violent-few': (say, w) => ({ n: / for every 1,000/.test(say) ? undefined : String(first(say)), y: yearIn(w) }),
  water: (say) => ({ n: /^\*\*No broken|^Its (?:drinking )?water (?:system )?(?:hasn|didn)/.test(say) ? '0' : /^\*\*([\d,]+)\*\* violations? of (?:a )?health rules?\b/.exec(say)?.[1], y: undefined }), sales: (say) => ({ n: /, is \*\*([\d.]+)%/.exec(say)?.[1], y: undefined }),
};
/* These two are said as a count, which stands beside the rate. */
SAYS.police = SAYS.jobs = (say, w) => ({ n: /^\*\*([\d,]+)\*\*/.exec(say)?.[1], y: yearIn(w), counted: true });
SAYS.theft = SAYS.violent; SAYS['theft-few'] = SAYS['violent-few'];
const ASK = { violent: 'crime-rate', theft: 'property-crime-rate', 'violent-few': 'crime-rate', 'theft-few': 'property-crime-rate' }, POOL = (id, file) => (id.includes('/schools/') ? 'schools' : ['city', 'town', 'county'].find((p) => file.places[p].some((x) => x[0] === id.slice(3))));
/** Some districts have no pupils of their own, and nothing in the file. */
const kept_students = (id) => { const f = homeFile(id).replace('/homes/', ''), h = existsSync(join(homes, f)) && homeIn(read(f), id); return h && first(h.a.find((l) => l[0] === 'students')?.[1] ?? '') >= 50 && h.a.some((l) => l[0] === 'class-size' && !h.far?.includes(l[0])); };
const n = (text) => Number(String(text).replace(/[$,%]/g, '')), esc_ = (text) => text.replace(/[\\^$.*+?()[\]{}|/-]/g, '\\$&'), printed = new WeakMap(), print = (m, rows, i, k) => { let all = printed.get(rows); if (!all) printed.set(rows, (all = [])); const some = (all[k] ??= []); return (some[i] ??= m.f(rows.r[i][k])); }, patterns = new Map(), made = (text) => { let re = patterns.get(text); if (!re) { if (patterns.size > 5000) patterns.clear(); patterns.set(text, (re = new RegExp(`^(?:${text})`))); } return re; }, rows_worth = (rows, k) => rows.worth?.[k] ?? 1;
/** Its page calls it by its own name. In the lists, two of one name have their county behind it. */
const plain_ = (file, pool, i) => { const [, name, , c] = file.places[pool][i], county = pool === 'county' ? '' : c >= 0 ? file.places.county[c][1] : /, ([^,]+ County)$/.exec(name)?.[1]; return county && name.endsWith(`, ${county}`) ? name.slice(0, -county.length - 2) : name; };
/** What no reader may ever see: a value that isn't there, or a hole where a name, a number or an office belongs. */
const NOTHING = /undefined|\bNaN\b|\bnull\b|Infinity|\[object|<(b|strong|small|h2)(?: [^>]*)?><\/\1>|<p><\/p>/;
/* Four at once, the largest states first. Each tells what it found, and the first one adds it up. */
const RUN = 4;
if (!process.send && states.length > RUN) {
  const left = [...states].sort((a, b) => readFileSync(join(homes, 'explore', `${b}.json`)).length - readFileSync(join(homes, 'explore', `${a}.json`)).length), found = [];
  await Promise.all(Array.from({ length: RUN }, async () => { for (let next; (next = left.shift());) found.push(await new Promise((done, fail) => { let got; const c = fork(import.meta.filename, [], { env: { ...process.env, ONLY: next } }); c.on('message', (m) => { got = m; }); c.once('exit', () => (got ? done(got) : fail(new Error(`${next} could not be read`)))); })); }));
  const all = {}, sum = (k) => found.reduce((a, f) => a + f[k], 0);
  for (const f of found) for (const [what, list] of f.bad) (all[what] ??= []).push(...list);
  await finish(Object.entries(all), { compared: sum('compared'), said: sum('said'), pages: sum('pages'), files: sum('files'), heaviest: Math.max(...found.map((f) => f.heaviest)), longest: found.map((f) => f.longest).sort((a, b) => b[1] - a[1])[0], met: found.flatMap((f) => f.met).reduce((m, [k, n_]) => m.set(k, (m.get(k) ?? 0) + n_), new Map()) });
}
/** No line goes over a year in which the count changed, or another place joined this one. Read again here from the marks: the notes of the data, and registry/changes.csv. */
function crossed(add) {
  const root = join(import.meta.dirname, '../..'), us = new DatabaseSync(join(build, 'us.db'), { readOnly: true }), year = (p) => Number(p.replace('FY', '').slice(0, 4)), days = [];
  for (const [m, measure] of [['class', 'services-schools/students'], ['pupils', 'services-schools/students'], ['student', 'spending-schools/current'], ['bill', 'about-people-and-homes/property_tax']]) for (const n of us.prepare("SELECT p.id, n.period FROM notes n JOIN places p ON p.pk = n.place WHERE n.kind = 'series_break' AND n.category = '' AND n.measure = (SELECT pk FROM measures WHERE id = ?)").all(`us/${measure}`)) { days.push([n.id, m, year(n.period)]); /* California's spending is divided by a count that was the new one two years earlier. */ if (m === 'class' && n.id.startsWith('ca/')) days.push([n.id, 'student', 2018]); }
  for (const line of readFileSync(join(root, 'registry/changes.csv'), 'utf8').trim().split('\n').slice(1)) { const [day, what, , into] = line.trim().split(','); if (what === 'merge' && into) for (const m of ['pupils', 'class', 'student', 'grad', 'bill', 'tax', 'jobs', 'police']) days.push([into, m, year(day)]); }
  const both = (r, y, from) => r?.some((x, k) => x !== null && year(y[k]) < from) && r.some((x, k) => x !== null && year(y[k]) >= from), files = readdirSync(join(homes, 'explore')).filter((f) => /-\d+\.json$/.test(f)).map((f) => { const d = read(`explore/${f}`); return { f, d, at: new Map(d.places.map((o, i) => [o[0], i])) }; });
  for (const [id, m, from] of days) {
    const st = id.slice(0, 2); if (!states.includes(st)) continue;
    const d = read(`explore/${st}.json`);
    for (const [pool, list] of Object.entries(d.places)) { const rows = d.rows[`${m}.${pool}`], i = rows && list.findIndex((o) => o[0] === id.slice(3)); if (rows && both(rows.r[i], rows.y, from)) add('a line over a year in which the count changed', `${id} ${m} from ${from}: ${rows.y.map((y, k) => `${y} ${rows.r[i][k]}`).join(', ')}`); }
    for (const { f, d: w, at } of files) if (at.has(id) && w.rows[m] && both(w.rows[m].r[at.get(id)], w.rows[m].y, from)) add('a line over a year in which the count changed', `${f} ${id} ${m} from ${from}`);
  }
  return days.length;
}
/** No number that the Census Bureau estimated itself stands in any file, neither as the place's own nor as one of the others. */
function estimates(add) {
  /* In the line of places from the whole country, each one's own page has the number, too. */
  for (const f of readdirSync(join(homes, 'explore')).filter((x) => /-\d+\.json$/.test(x))) { const { places: p, rows } = read(`explore/${f}`), pool = f.split('-')[0]; for (const [m, r] of Object.entries(rows)) for (const i of Object.keys(r.r)) { const id = p[i][0], st = id.slice(0, 2); if (!states.includes(st)) continue; const own = read(`explore/${st}.json`), at = own.places[pool].findIndex((o) => o[0] === id.slice(3)); if (!own.rows[`${m}.${pool}`]?.r[at]) add('a place of the country whose own page has no such number', `${f} ${id} ${m}`); } }
  const us = new DatabaseSync(join(build, 'us.db'), { readOnly: true }), places = Object.fromEntries(states.map((s) => { const { places: p } = read(`explore/${s}.json`); return [s, Object.fromEntries(Object.entries(p).map(([pool, list]) => [pool, new Map(list.map((o, i) => [o[0], i]))]))]; })), wide = readdirSync(join(homes, 'explore')).filter((f) => /-\d+\.json$/.test(f)).map((f) => { const d = read(`explore/${f}`); return { f, rows: d.rows, at: new Map(d.places.map((o, i) => [o[0], i])) }; }), in_ = new Map();
  for (const w of wide) for (const id of w.at.keys()) (in_.get(id) ?? in_.set(id, []).get(id)).push(w);
  let seen = 0;
  for (const [m, measure, category] of [['student', 'spending-schools/current', ''], ['police', 'services-government-jobs/employees', 'Police'], ['jobs', 'services-government-jobs/full_time', '']]) for (const { id, period } of us.prepare("SELECT p.id, f.period FROM figures f JOIN places p ON p.pk = f.place WHERE f.measure = (SELECT pk FROM measures WHERE id = ?) AND f.category = ? AND f.status = 'estimated'").iterate(`us/${measure}`, category)) {
    const st = id.slice(0, 2), y = m === 'student' ? period : period.slice(0, 4); if (!places[st]) continue;
    seen++;
    const has = (rows, i) => rows && i !== undefined && rows.r[i]?.[rows.y.indexOf(y)] != null;
    for (const [pool, at] of Object.entries(places[st])) { const rows = read(`explore/${st}.json`).rows[`${m}.${pool}`]; if (rows?.us && has(rows, at.get(id.slice(3)))) add('an estimate of the Census Bureau', `${id} ${m} ${y}`); }
    for (const w of in_.get(id) ?? []) if (has(w.rows[m], w.at.get(id))) add('an estimate of the Census Bureau', `${w.f} ${id} ${m} ${y}`);
  }
  return seen;
}
/** The dollars of the first year, too. For the tax bill /ask has both years for every place, and for the others its line through the years, by lot, in the dollars of the last one. */
async function bothYears(add) {
  const us = new DatabaseSync(join(build, 'us.db'), { readOnly: true }), get = new Map(), of = (st) => get.get(st) ?? get.set(st, (() => { const f = read(`explore/${st}.json`); return { ...f, at: Object.fromEntries(Object.entries(f.places).map(([p, list]) => [p, new Map(list.map((x, i) => [x[0], i]))])) }; })()).get(st);
  let same = 0;
  for (const { id, was, now } of us.prepare("SELECT p.id, r.value ->> '$.rise.bill.was' AS was, r.value ->> '$.rise.bill.now' AS now FROM facts f JOIN places p ON p.pk = f.place, json_each(f.json) r WHERE r.value ->> '$.id' = 'tax-up' AND r.value ->> '$.rise.bill.was' IS NOT NULL AND coalesce(r.value ->> '$.rise.bill.of', p.name) = p.name").iterate()) {
    const st = id.slice(0, 2); if (!states.includes(st)) continue;
    const f = of(st), pool = ['city', 'town', 'county'].find((p) => f.at[p].has(id.slice(3))), rows = pool && f.rows[`bill.${pool}`], mine = rows?.r[f.at[pool].get(id.slice(3))];
    if (!mine || mine.includes(null)) continue;
    same++;
    if (mine[0] !== Number(was) || (mine[1] !== Number(now) && mine[1] < 10_000)) add('the tax bill of both years', `${id}: the explorer has ${mine.join(' and ')}, and /ask ${was} and ${now}`);
  }
  const { at, ready } = await import('./answers.mjs');
  if (!ready) return same;
  const people = states.includes('wa') && existsSync(join(build, 'wa.db')) ? new DatabaseSync(join(build, 'wa.db'), { readOnly: true }).prepare("SELECT value FROM figures WHERE government_id = ? AND measure_id = 'wa/about-income-and-inflation/population_april' AND category = '' AND period = ?") : undefined;
  for (const st of states) {
    const f = of(st);
    for (const [m, topic, pool] of [['student', 'per-student', 'schools'], ...(st === 'wa' ? [['tax', 'property-tax', 'city'], ['spend', 'spending', 'city']] : [])]) {
      const rows = f.rows[`${m}.${pool}`], ids = Object.keys(rows?.r ?? {}), step = Math.max(1, Math.floor(ids.length / (st === 'wa' ? 40 : 8)));
      for (const [n_, i] of ids.entries()) {
        if (n_ % step || (pool === 'schools' && !f.places.schools[i][0].startsWith('schools/'))) continue;
        const id = `${st}/${f.places[pool][i][0]}`, a = await at(`/${id}/ask/${topic}-over-time`), said = a?.draw?.rows ?? [];
        for (const { name, value: theirs } of [said[0], said.at(-1)].filter(Boolean)) {
          const k = rows.y.indexOf(name), mine = rows.r[i][k], each = pool === 'schools' ? 1 : people?.get(id, `FY${name}`)?.value;
          if (k < 0 || mine === null || !each) continue;
          same++;
          if (Math.abs(mine * rows.worth[k] * each - theirs) > Math.max(1.5 * each, theirs * 0.001)) add('the dollars of both years', `${id} ${m} ${name}: the explorer has ${mine}, which is ${Math.round(mine * rows.worth[k] * each)} in all today, and /ask has ${Math.round(theirs)}`);
        }
      }
    }
  }
  return same;
}
async function finish(bad_, { compared: c, said: s_, pages: p, files: f, heaviest: h, longest: l, met: m }) {
  const more = new Map(bad_), add = (what, line) => (more.get(what) ?? more.set(what, []).get(what)).push(line), guessed = estimates(add), marked = crossed(add), both = await bothYears(add);
  bad_ = [...more];
  for (const [what, list] of bad_) { console.error(`${what}: ${list.length.toLocaleString('en-US')}`); for (const line of list.slice(0, Number(process.env.SHOW ?? 5))) console.error(`   ${line}`); }
  const total = bad_.reduce((a, [, x]) => a + x.length, 0);
  console.log(`${states.length} states in ${Math.round((performance.now() - started) / 1000)} seconds: ${c.toLocaleString('en-US')} numbers of the last year and ${both.toLocaleString('en-US')} amounts of both years held against /ask, and ${guessed.toLocaleString('en-US')} estimates and ${marked.toLocaleString('en-US')} changes in counting looked for (${[...m].map(([k, n_]) => `${k} ${n_.toLocaleString('en-US')}`).join(', ')}), ${f} files read, the explorer of ${p.toLocaleString('en-US')} places written, the longest ${(h / 1e3).toFixed(1)} KB, and ${s_.toLocaleString('en-US')} views said. ${total ? `${total.toLocaleString('en-US')} are wrong.` : 'None is wrong.'} The longest sentence has ${l[1]} letters: ${l[0]}`);
  if (c < states.length * 100) { console.error('That is too few to say anything.'); process.exit(1); }
  process.exit(total ? 1 : 0);
}
let compared = 0, said = 0, pages = 0, heaviest = 0, longest = ['', 0];
const voters = new DatabaseSync(join(import.meta.dirname, '../../build/us.db'), { readOnly: true }).prepare("SELECT f.value FROM figures f WHERE f.measure = (SELECT pk FROM measures WHERE id = ?) AND f.place = (SELECT pk FROM places WHERE id = ?) AND f.period = ? AND f.category = ''");
/** Every file, also those of places of one size in the whole country. */
const files = readdirSync(join(homes, 'explore')).filter((f) => f.endsWith('.json') && (/^\w\w\.json$/.test(f) ? states.includes(f.slice(0, 2)) : !process.send || states[0] === 'ak'));
for (const f of files) {
  const { places, rows, state } = read(`explore/${f}`), lists = Array.isArray(places) ? { '': places } : places;
  if (!Array.isArray(places) && !state) wrong('a state without a name', f);
  for (const [pool, list] of Object.entries(lists)) for (const [i, p] of list.entries()) if (typeof p[0] !== 'string' || !p[0] || typeof p[1] !== 'string' || !p[1].trim() || !Number.isInteger(p[2]) || (p.length > 3 && (p[3] < -1 || p[3] >= places.county.length))) wrong('a place with a hole', `${f} ${pool} ${i}: ${JSON.stringify(p)}`);
  for (const [name, r] of Object.entries(rows)) {
    const list = lists[Array.isArray(places) ? '' : name.split('.')[1]];
    if (!r.by || !/[a-z]{3}/i.test(r.by)) wrong('a number without its office', `${f} ${name}`);
    if (!r.y.length || r.y.some((y) => !/^(?:19|20)\d\d(?:-\d\d|-Q[1-4])?$/.test(y))) wrong('a year that isn’t one', `${f} ${name}: ${r.y}`);
    if (!measures.has(name.split('.')[0])) continue;
    for (const [i, one] of Object.entries(r.r)) if (!list?.[i] || one.length !== r.y.length || !one.some((x) => x !== null) || one.some((x) => x !== null && !Number.isFinite(x))) wrong('a row with a hole', `${f} ${name} ${i}: ${JSON.stringify(one)}`);
    /* A share of voters is made of two counts, and there are two lists to choose from. The file says which one, and the share has to be of that one. */
    if (name.startsWith('vote.') && !Array.isArray(places)) for (const [i, one] of Object.entries(r.r)) for (const [k, x] of one.entries()) {
      if (x === null) continue;
      const id = `${f.slice(0, 2)}/${list[i][0]}`, [count, on] = ['voted', r.active ? 'registered_active' : 'registered'].map((m) => voters.get(`us/elections-run/${m}`, id, r.y[k])?.value);
      if (!count || !on || Math.abs(x - (100 * count) / on) > 0.06) wrong('a share of other voters than it says', `${id}, ${r.y[k]}: ${x}% of ${r.active ? 'the active ones' : 'everybody registered'}, and it is ${count} of ${on}`);
    }
  }
}
for (const state of states) {
  const file = read(`explore/${state}.json`), kept = new Map(), shows = new Map(), tails = Object.fromEntries(Object.entries(file.places).map(([p, list]) => [p, new Map(list.map((x, i) => [x[0], i]))]));
  for (const name of readdirSync(join(homes, state))) for (const id of Object.keys(kept.set(name, read(`${state}/${name}`)).get(name).places)) {
    const h = homeIn(kept.get(name), id);
    if (!h) continue;
    for (const [m, says] of Object.entries(SAYS)) {
      const line = h.a.find((l) => l[0] === (ASK[m] ?? measures.get(m).ask));
      if (!line || h.far?.includes(line[0])) continue;
      const taught = measures.get(m).room === 'schools', pool = Object.keys(file.places).find((p) => (p === 'schools') === taught && file.rows[`${m}.${p}`]?.r[tails[p].get(id.slice(3))]);
      if (!pool) { (alone.get(m) ?? alone.set(m, []).get(m)).push(id); continue; }
      const rows = file.rows[`${m}.${pool}`], mine = rows.r[tails[pool].get(id.slice(3))], { n: theirs, y, counted } = says(line[1], line[2], line[5]);
      if (theirs === undefined || theirs === 'NaN') continue;
      const now = m === 'sales' ? rows.y.findLastIndex((q, k) => mine[k] !== null && `${q.slice(0, 4)}-${String(Number(q.slice(6)) * 3 - 2).padStart(2, '0')}-01` <= today) : mine.findLastIndex((x) => x !== null), ours = (counted ? rows.c[tails[pool].get(id.slice(3))] : mine)[now], digits = /\.(\d+)/.exec(theirs)?.[1].length ?? 0;
      compared++; met.set(m, (met.get(m) ?? 0) + 1);
      if (Math.abs(ours - n(theirs)) > 0.5 * 10 ** -digits + 1e-9 && fixed(ours, digits) !== fixed(n(theirs), digits)) wrong(m, `${id}: the explorer has ${counted ? ours : measures.get(m).f(ours)} (${rows.y[now]}) and /ask says "${line[1].slice(0, 120)}" ${line[5]}`);
      else if (y && !rows.y[now].startsWith(y.slice(0, 4))) wrong(`${m}, the year`, `${id}: the explorer has ${rows.y[now]} and /ask ${line[2]}`);
    }
    /* The page finds its schools and its county among the places of the state. */
    for (const [of, pool] of [[h.s, 'schools'], [h.c, 'county']]) if (of && !tails[pool].has(of.slice(3)) && (pool === 'county' || kept_students(of))) wrong('who runs its schools or its county isn’t there', `${id}: ${of}`);
    /* The few schools that Harris County runs itself stand in no list of school systems. */
    if (/^\w\w\/[^/]+$/.test(id) && tails.county.has(id.slice(3)) && tails.schools.has(id.slice(3))) { const [pupils, people] = ['students', 'people'].map((ask) => first(h.a.find((l) => l[0] === ask)?.[1] ?? '')); if (pupils / people < 0.03) wrong('a county that runs only a few schools', id); }
    const pool = POOL(id, file);
    if (!pool) { if (!h.state || !id.includes('/')) continue; wrong('a place that isn’t there', id); continue; }
    if (!PAGES.includes(pool)) continue;
    const html = explorer(file, { id, pool, name: plain_(file, pool, tails[pool].get(id.slice(3))), s: h.s, c: h.c }, today, () => true, pool === 'schools' ? 'schools' : 'hall');
    pages++; heaviest = Math.max(heaviest, html.length); shows.set(`${pool} ${id.slice(3)}`, new Set([...html.matchAll(/ data-m="([\w-]+)"/g)].map(([, m]) => m)));
    /* A rate's tile has the same day as its sentence, also when it is the one that is open. */
    const sales = file.rows[`sales.${pool}`], quarters = sales?.r[tails[pool].get(id.slice(3))], tile = / data-m="sales".*?<strong>([^<]*)<\/strong> <small>([^<]*)<\/small><\/span><small class="ex-span">([^<]*)</.exec(html);
    if (quarters || tile) { const now = quarters.findLastIndex((x, k) => x !== null && `${sales.y[k].slice(0, 4)}-${String(Number(sales.y[k].slice(6)) * 3 - 2).padStart(2, '0')}-01` <= today), coming = /^from \w+ 1$/; if (now < 0 ? !coming.test(tile[2]) || !coming.test(tile[3]) : n(tile[1]) !== quarters[now] || coming.test(tile[2]) || coming.test(tile[3])) wrong('a tile without its day', `${id}: ${tile.slice(1).join(' | ')}`); }
    /* Where a link leads to somebody's view, their page has one. */
    if (!html && PAGES.includes(pool) && Object.entries(file.rows).some(([name, r]) => name.endsWith(`.${pool}`) && !name.includes('-few') && r.r[tails[pool].get(id.slice(3))])) wrong('a page without an explorer', id);
    const listed = /<b>(Active registered|Registered) voters<\/b>/.exec(html)?.[1], active = Object.entries(file.rows).some(([name, r]) => name.startsWith('vote.') && r.active);
    if (listed && (listed === 'Active registered') !== active) wrong('voters by another name than what was counted', `${id}: ${listed} voters`);
    if (NOTHING.test(html)) wrong('a page', `${id}: ${new RegExp(`.{0,40}(?:${NOTHING.source}).{0,40}`).exec(html)?.[0]}`);
  }
  /* A light has a link only when its own page shows the same number. */
  const tried = new Set();
  for (const [pool, list] of Object.entries(file.places)) for (const [i_, [tail]] of list.entries()) {
    const id = `${state}/${tail}`, who = { id, pool, name: plain_(file, pool, i_) };
    for (const m of held(file, who)) {
      const v = view(file, who, { m: m.id }, today), name_ = `${m.id}.${v.pool}`;
      if (tried.has(name_) || v.g.id === 'wide') continue;
      tried.add(name_);
      for (const i of Object.keys(v.rows.r).map(Number)) { const end = v.places[i][0], page = ['city', 'town', 'county', 'schools'].map((p) => shows.get(`${p} ${end}`)).find(Boolean); if (linked(file, v, i) !== (PAGES.includes(v.pool) && !!page?.has(m.id))) wrong('a link that leads to a page without this number, or none to one that has it', `${state}/${end} ${m.id}`); }
    }
  }
  /* Every number of every place, beside every group, in the line and through the years. */
  for (const [pool, list] of Object.entries(file.places)) for (const [i_, [tail, , size]] of list.entries()) {
    const id = `${state}/${tail}`; if (pool === 'schools' && !tail.startsWith('schools/')) continue;
    const h = homeIn(kept.get(homeFile(id).split('/').at(-1)), id), who = { id, pool, name: plain_(file, pool, i_), s: h?.s, c: h?.c };
    for (const m of held(file, who)) {
      const plain = view(file, who, { m: m.id }, today), { gs } = plain;
      for (const { id: g } of gs) {
        const wide = g === 'wide' ? read(wideFile(plain, file).replace('/homes/', '')) : undefined, open = (want) => view(file, who, { m: m.id, g, ...want }, today, wide);
        for (const mode of ['line', 'years']) { const v = open({ mode }); if (mode === v.mode) one(v, who, size, wide, file); }
        /* Once for each place every other year, too, also one that is still to come. */
        if (g !== gs[0].id) continue;
        for (const k of plain.ks) if (k !== plain.k) one(open({ mode: 'line', year: plain.rows.y[k] }), who, size, wide, file);
        const mid = plain.rows.y[plain.ks.at(plain.ks.length >> 1)], hash = `#${m.key}/since-${mid.toLowerCase()}/${gs[0].key}`;
        if (plain.ks.length > 2) { const v = view(file, who, wanted(hash), today, wide); if (`#${address(v)}` !== hash || !new RegExp(`^(?:Since ${mid}|From ${mid} to )| in ${mid} and `).test(sentence(v).join(''))) wrong('an address that opens something else', `${id}${hash} opens ${address(v)}: ${sentence(v).join('')}`); one(v, who, size, wide, file); }
        /* A number alone, as on its tile, and an address that somebody cut off in the middle of a sign. */
        for (const some of [`#${m.key}`, `#${m.key}/in-%`]) if (view(file, who, wanted(some), today).m !== m) wrong('an address that opens something else', `${id}${some}`);
      }
    }
  }
}
/** One view, held against the numbers themselves. What is true is worked out here from the file alone. Then the words are read from left to right, and each claim has to be one that
    is known here and one that is true. Words that are left over are a claim that nobody checks, and they are wrong, too. */
function one(v, who, size, wide, file) {
  const [a, n_, b] = sentence(v), text = a + n_ + b, below = under(v), { m, rows, k, from, mode, me, ks, g } = v, { y } = rows, at = `${who.id}#${address(v)}`, x = (i, q = k) => rows.r[i]?.[q] ?? null, mine = x(me), then = x(me, from);
  const paid = (q) => (m.id === 'bill' && q >= MOST ? '$10,000 or more' : m.f(q)), of = '§', no = (what, why = '') => wrong(what, `${at}: ${text} ${below}${why && ` (${why})`}`);
  said++;
  if (text.length > longest[1]) longest = [`${who.id}: ${text}`, text.length];
  if (/undefined|\bNaN\b|\bnull\b|Infinity| {2}|\*\*| ,|\.\.| \./.test([text, below, ...source(v)].filter(Boolean).join(' ')) || !/^[A-Z\d$].*\.$/.test(text)) no('a sentence');
  const back = view(file, who, wanted(`#${address(v)}`), today, wide);
  if (address(back) !== address(v) || back.from !== from) no('an address that opens something else', address(back));
  if (v.lo >= v.hi || !(mine >= v.lo) || !ticks(v, 4).length || when(y[k]) < 1980) no('the scale', `${v.lo} to ${v.hi}`);
  /* Whom it stands beside, and whose number it is. */
  if (g.id === 'wide' || g.id === 'size') { const far = g.idx.filter((i) => i !== me && (v.places[i][2] < v.places[me][2] / 2 || v.places[i][2] > v.places[me][2] * 2)); if (far.length) no('its size, and it isn’t', `${far.length} of ${g.idx.length}`); if (g.idx.length < 11) no('fewer than ten others of its size', `${g.idx.length - 1}`); }
  if (wide && g.id !== 'wide') no('a button that leads nowhere');
  if ((g.id === 'wide' || g.id === 'size') && !g.idx.some((i) => i !== me && x(i) !== null)) no('a year without anybody else of its size');
  const other = (wide ? v.places[me][0].slice(3) : v.places[me][0]) !== who.id.slice(3);
  if (other && !(v.whose && v.label === v.whose && text.toLowerCase().includes(v.whose.toLowerCase().replace(/, ([^,]+)$/, ' in $1')) && v.whose.toLowerCase() !== who.name.toLowerCase())) no('somebody else’s number under this name');
  if (m.id === 'bill') { const all = g.idx.map((i) => x(i)).filter((q) => q !== null).sort((p, q) => p - q), low = k === rows.y.length - 1 ? v.below : 0, pair = [all[((all.length + low - 1) >> 1) - low], all[((all.length + low) >> 1) - low]], mid = middle(v, k); if (mid !== null && (pair[0] >= MOST) !== (pair[1] >= MOST)) no('a middle that nobody counted', `${mid} between ${pair}`); }
  /* Everybody else with a number for this year: below, above, or the same. */
  let less = 0, more = 0, same = 0; const shown = paid(mine), off = (i) => (rows.m ? Math.hypot(rows.m[i]?.[k] ?? 0, rows.m[me]?.[k] ?? 0) : 0);
  for (const i of g.idx) { const q = x(i); if (i === me || q === null) continue; if (Math.abs(q - mine) <= off(i) || (Math.abs(q - mine) <= 1 && print(m, rows, i, k) === shown) || (q >= MOST && mine >= MOST && m.id === 'bill')) same++; else if (q < mine) less++; else more++; }
  const others = less + more + same, share = (part, tenths) => part * 10 >= Number(tenths) * others;
  /* The list has everybody from most to least, and a place only where there is one. */
  if (mode === 'line' && g === v.gs[0] && k === ks.at(-1)) { const list = inOrder(v), spot = list.find((o) => o.i === me); if (list.length !== others + 1 || list.some((o, j) => j && x(o.i) > x(list[j - 1].i))) no('the list'); if ((rows.m || m.crime) ? list.some((o) => o.place) : spot.place !== more + 1) no('a place in the list that nobody can know', `${spot.place}, and ${more} have more`); }
  /* Names are long and all different. What is compared with a number, whom it stands beside and so on are read as signs, and the patterns stay the same for everybody. */
  const OVER = m.id === 'sales' ? `the sales tax in ${v.name}` : m.over(v.name, rows), sign = (words) => words.replaceAll(g.of, '§').replace(OVER, '¤').replace(OVER[0].toUpperCase() + OVER.slice(1), '¤');
  let rest = sign(text); const eat = (source_) => { const got = made(source_).exec(rest); if (got) rest = rest.slice(got[0].length); return got; }, N = '(\\$?[\\d,.]*\\d%?(?: or more)?)';
  /* The place in the line. */
  const line = () => {
    let c;
    if ((c = eat(`\\. The survey can’t tell it from ([\\d,]+) of the other ([\\d,]+) ${of}\\.`))) { if (!rows.m || n(c[1]) !== same || n(c[2]) !== others || same * 2 <= others) no('the survey can tell', `${same} of ${others}`); }
    else if ((c = eat(`, as in ([\\d,]+) of the other ([\\d,]+) ${of}\\.`))) { if (rows.m || n(c[1]) !== same || n(c[2]) !== others) no('more than was counted', `${same} of ${others}`); }
    else if ((c = eat(`, the (second |third )?(highest|lowest) of ([\\d,]+) ${of}\\.`))) { if (m.crime || same || n(c[3]) !== others + 1 || (c[2] === 'highest' ? more : less) !== ['', 'second ', 'third '].indexOf(c[1] ?? '')) no('more than was counted', `${less} less, ${same} the same, ${more} more`); }
    else if ((c = eat(`, (more|less) than in (\\d) of 10 ${of}\\.`))) { if (others < 10 || !share(c[1] === 'more' ? less : more, c[2])) no('more than was counted', `${less} less, ${same} the same, ${more} more`); }
    else if ((c = eat(`, (more|less) than in (\\d+) of the other (\\d+) ${of}\\.`))) { if (Number(c[2]) !== (c[1] === 'more' ? less : more) || Number(c[3]) !== others) no('more than was counted', `${less} less, ${same} the same, ${more} more`); }
    else if ((c = eat(`, close to the middle of ([\\d,]+) ${of}\\.`))) { if (n(c[1]) !== others + 1 || share(less, 6) || share(more, 6)) no('the middle, and it isn’t', `${less} less, ${same} the same, ${more} more`); }
    /* Nobody is told that no broken rule is less than elsewhere. See src/country/lead.ts. */
    else if (!eat('\\.') || (others && !(m.id === 'water' && mine === 0))) no('words that nobody checks', rest);
  };
  if (m.id === 'sales') {
    const from_ = (q) => `${q.slice(0, 4)}-${String(Number(q.slice(6)) * 3 - 2).padStart(2, '0')}-01`, now = y.findLastIndex((q, j) => x(me, j) !== null && from_(q) <= today), coming = from_(y[k]) > today, day = dayOf(y, ks, k, today), jan = 'January 1|April 1|July 1|October 1', the = '¤';
    if ((day === '') !== (k === now) || (coming && !new RegExp(`^from (?:${jan})$`).test(day))) no('the picture has another day', day);
    if (mode === 'years') { const was = x(me, k - 1), both = g.idx.filter((i) => x(i) !== null && x(i, k - 1) !== null), still = both.filter((i) => x(i) === x(i, k - 1)).length, c = eat(`On (?:${jan}), ${the} (?:(stays|stayed) at|(goes|went) (up|down) from ${N} to) ${N}\\. It (stays|stayed|changes|changed) (?:the same in (?:([\\d,]+) of ([\\d,]+)|all ([\\d,]+))|in all ([\\d,]+)) ${of}\\.`); if (!c || c[5] !== paid(mine) || (c[1] ? was !== mine : c[4] !== paid(was) || (c[3] === 'up') !== (mine > was)) || /[sy]s$|goes/.test(c[1] ?? c[2]) !== coming || (c[7] ? n(c[7]) !== still || n(c[8]) !== both.length || still === both.length : c[9] ? n(c[9]) !== still || still !== both.length : still || n(c[10]) !== both.length)) no('a rate, before and after', rest); }
    else {
      const c = eat(`(?:On (?:${jan}), ${the} (?:goes from ${N} to|stays at)|From (?:${jan}), ${the} is|Until \\w+ 3[01], ${the} was|${the} is) ${N}`);
      if (!c || c[2] !== paid(mine) || coming !== /^(?:On|From) /.test(c[0]) || (!coming && k === now) !== /^¤/.test(c[0]) || (c[1] !== undefined && c[1] !== paid(x(me, k - 1)))) no('a rate without its day', rest);
      line(); const more_ = eat(` (?:On (?:${jan}) it goes to ${N}|It was ${N} until \\w+ 3[01])\\.`); if (more_ && (more_[1] ? more_[1] !== paid(x(me, k + 1)) : more_[2] !== paid(x(me, k - 1)))) no('a rate, before and after');
    }
    if (rest) no('words that nobody checks', rest);
    return;
  }
  if (mode === 'line' || k === from) {
    if (!text.includes(m.id === 'water' && !mine ? 'had no violations of health rules' : paid(mine)) || (k < y.length - 1 ? !text.includes(y[k]) : false)) no('another number, or no year');
    const end = m.now(v.name, paid(mine), y[k], rows)[2], then_ = [end, end.replace(/ goes to /, ' went to ').replace(/ finish /, ' finished ')].find((e) => b.startsWith(e)); rest = sign(then_ === undefined ? b : b.slice(then_.length));
    /* How many students there are stands beside how many there were five years before, and beside nobody else. */
    if (m.id === 'pupils') { const q = y.indexOf(String(Number(y[k]) - 5)), was = q < 0 ? null : x(me, q), c = eat(`, and ${N} in fall (\\d{4})`); if (was === null ? c : !c || c[1] !== paid(was) || c[2] !== y[q]) no('another count of five years before', `${was}`); if (!eat('\\.')) no('words that nobody checks', rest); }
    else line();
    if (rest) no('words that nobody checks', rest);
  } else {
    /* What became of it. Amounts are held against each other in the dollars of the last of the two years. */
    const worth = (q) => (m.money ? rows.worth[q] / rows.worth[k] : 1), before = then * worth(from), percent_ = Math.round((100 * (mine - before)) / before), limit = m.id === 'bill' && (mine >= MOST || then >= MOST), count = (q) => (m.few ? x(me, q) : rows.c?.[me]?.[q] ?? 0), [A, B] = [esc_(y[from]), esc_(y[k])];
    const over = '¤', each = esc_(m.crime && m.rate ? ' for every 1,000 people' : m.money && !rows.m ? m.each ?? '' : ''), head = k === y.length - 1 ? `Since ${A}, ${over}` : `From ${A} to ${B}, ${over}`, wide_ = rows.m && Math.hypot((rows.m[me][from] ?? 0) * worth(from), rows.m[me][k] ?? 0), apart = Math.abs(mine - before);
    const years = Array.from({ length: k - from + 1 }, (_, j) => from + j), whole_ = years.every((q) => x(me, q) !== null && (q === from || when(y[q]) - when(y[q - 1]) <= 1)), room = m.few ? 0 : m.near ? Math.min(1, 0.05 * mine) : 0.05 * mine, all_ = years.every((q) => x(me, q) !== null && paid(x(me, q)) === shown), near = years.every((q) => x(me, q) === null || paid(x(me, q)) === shown || Math.abs(x(me, q) - mine) <= room);
    /* Two counts of things that happen are both off by about their root. Three times that is hardly ever chance. */
    const roots = Math.abs(count(k) - count(from)) / Math.sqrt(count(k) + count(from) || 1), small = Math.abs(count(k) / count(from) - 1) < 0.05, chance = roots < 2.95 || small, never = roots > 3.05 && !small; let c, told = false;
    if ((c = eat(`${head} (?:has stayed|stayed) (at|close to) ${N}${each}\\.`))) { if (c[2] !== shown || paid(then) !== shown || !whole_ || !(c[1] === 'at' ? all_ : near && !all_)) no('it stayed, and between it didn’t, or nobody knows', years.map((q) => `${y[q]}: ${x(me, q)}`).join(', ')); }
    else if ((c = eat(`${over} was ${N} in ${A} and ${N} in ${B}${each}\\.`))) { if (c[1] !== paid(then) || c[2] !== shown) no('another number'); }
    else if ((c = eat(`${head} went from ${N} to ${N} in (\\d{4}(?:-\\d\\d)?), and (back|then) to ${N}${each}\\.`))) { const q = y.indexOf(c[3]); told = true; if (c[1] !== paid(then) || q <= from || q >= k || c[2] !== paid(x(me, q)) || c[5] !== shown || (c[4] === 'back') !== (paid(then) === shown) || (x(me, q) - then) * (x(me, q) - mine) <= 0) no('a way that it didn’t go', years.map((j) => x(me, j)).join(' ')); }
    else if ((c = eat(`${head} went from ${N} to ${N}${each}\\.`))) { if (c[1] !== paid(then) || c[2] !== shown || c[1] === c[2]) no('another number'); }
    else if ((c = eat(`${head} (has grown|has fallen|grew|fell) (\\d+)%${esc_(m.each ?? '')}\\.`))) { if (m.money || rows.m || n(c[2]) !== Math.abs(percent_) || /grown|grew/.test(c[1]) !== percent_ > 0) no('another change', `${percent_}%`); if (m.rate && count(from) < (m.crime ? 100 : 20)) no('a percentage of a few', `${count(from)} at first`); if (m.crime && chance) no('a change that chance makes', `${count(from)} and ${count(k)}`); }
    else if (eat(`${head}(?: has)? hardly changed${esc_(m.each ?? '')}\\.`)) { if (m.money || rows.m || Math.abs(percent_) >= 3 || !whole_ || !near) no('it hardly changed, and between it did, or nobody knows', years.map((q) => x(me, q)).join(' ')); }
    else if ((c = eat(`The survey has ${N} for ${A} and ${N} for ${B} as ${over}\\. It is too rough here to say if anything changed\\.`))) { told = true; if (!rows.m || c[1] !== paid(then) || c[2] !== shown || Math.abs(mine - then) > Math.hypot(rows.m[me][from] ?? 0, rows.m[me][k] ?? 0)) no('the survey can tell'); }
    else no('words that nobody checks', rest);
    if ((c = eat(` After inflation, that is (\\d+)% (more|less)(?: than in ${A})?\\.`))) { told = true; if (!m.money || limit || !n(c[1]) || n(c[1]) !== Math.abs(percent_) || (c[2] === 'more') !== percent_ > 0 || (rows.m && apart <= wide_)) no('another change after inflation', `${percent_}%, off by ${Math.round(wide_ ?? 0)}`); }
    else if ((c = eat(` After inflation, that is ([\\d.]+) times as much(?: as in ${A})?\\.`))) { told = true; if (!m.money || limit || Math.abs(Number(c[1]) - mine / before) > 0.5 || mine / before < 2.9 || (rows.m && apart <= wide_)) no('another change after inflation', `${mine / before} times`); }
    else if (eat(' After inflation, that is hardly a change\\.')) { told = true; if (!m.money || limit || (rows.m ? Math.max(apart, wide_) > 0.0501 * mine : Math.abs(percent_) >= 3 || years.some((q) => x(me, q) !== null && Math.abs((x(me, q) * worth(q)) / mine - 1) > 0.1001))) no('hardly a change, and it was one, or nobody knows', `${percent_}%, off by ${Math.round(wide_ ?? 0)}`); }
    else if (eat(` After inflation, that is about as much as in ${A}\\.`)) { told = true; if (!m.money || rows.m || Math.abs(percent_) >= 3) no('about as much, and it isn’t', `${percent_}%`); }
    else if (eat(' The survey can’t say if that is more or less than inflation\\.')) { told = true; if (!rows.m || apart > wide_) no('the survey can tell', `${Math.round(apart)}, off by ${Math.round(wide_)}`); }
    else if ((c = eat(' (With so few crimes, chance|Chance) alone can do that\\.'))) { told = true; if (!m.crime || never || /few/.test(c[1]) !== Math.max(count(from), count(k)) < 100) no('chance, and it isn’t', `${count(from)} and ${count(k)}`); }
    if (rest) no('words that nobody checks', rest);
    if (m.money && !told && then > 0 && !limit) no('an amount, and not a word about inflation');
    if (m.crime && !told && chance && paid(then) !== shown) no('a change that chance makes, and not a word about it', `${count(from)} and ${count(k)}`);
  }
  /* What stands under it. Who rose less has to have risen, and who fell less has to have fallen. */
  rest = below.replaceAll(g.of, '§'); let c;
  if (m.id === 'water') { if (!rest.startsWith(LEAD)) no('broken rules without a word about lead'); rest = rest.slice(LEAD.length).trimStart(); }
  if ((c = eat(`(After inflation, it|It) ((?:rose|fell)[a-z, ]*?|stayed the same[a-z, ]*?) in (?:all ([\\d,]+) other|(\\d) of 10|(\\d) of the other (\\d)) ${of}(?: that had 20 (?:workers|officers|police jobs) or more in ${esc_(y[from])})?\\.`)) || (c = eat(`That is an ordinary change among ([\\d,]+) ${of}(?: that had 20 (?:workers|officers|police jobs) or more in ${esc_(y[from])})?\\.`))) {
    const change = (i) => { const p = x(i, from), q = x(i); return p === null || q === null || (m.rate && (rows.c[i][from] ?? 0) < 20) || (m.how === '%' && p <= 0) ? undefined : !m.money && print(m, rows, i, from) === print(m, rows, i, k) ? 0 : m.how === 'to' ? q - p : (q * rows_worth(rows, k)) / (p * rows_worth(rows, from)) - 1; }, me_ = change(me), all = g.idx.filter((i) => i !== me).map(change).filter((q) => q !== undefined);
    /* Two changes that differ only in how a computer rounds are the same one. */ const over_ = (p, q) => p - q > 1e-9, IS = { 'rose more': (q) => me_ > 0 && over_(q, me_), 'rose less': (q) => over_(q, 0) && over_(me_, q), rose: (q) => over_(q, 0) && me_ <= 0, 'fell more': (q) => me_ < 0 && over_(me_, q), 'fell less': (q) => over_(0, q) && over_(q, me_), fell: (q) => over_(0, q) && me_ >= 0, 'stayed the same': (q) => Math.abs(q) < 1e-9 };
    if (me_ === undefined || rows.m || m.crime) no('a change that nobody can hold against others');
    else if (c.length < 3) { if (n(c[1]) !== all.length + 1 || all.filter((q) => q < me_ - 1e-9).length * 10 >= 6 * all.length || all.filter((q) => q > me_ + 1e-9).length * 10 >= 6 * all.length) no('an ordinary change, and it isn’t'); }
    else { if (/^(?:rose|fell|stayed the same)\b(?! less| more).* (?:less|more)$/.test(c[2])) no('words that can be read in two ways', c[2]); const words = c[2].split(/, | or /), so = all.filter((q) => words.some((w) => IS[w]?.(q))).length; if (words.some((w) => !IS[w] || !all.some(IS[w]))) no('a word that is true of nobody', c[2]); if ((c[1] === 'After inflation, it') !== !!m.money || (c[3] ? n(c[3]) !== all.length || so !== all.length : c[5] ? Number(c[5]) !== so || Number(c[6]) !== all.length || so === all.length : all.length < 10 || so * 10 < Number(c[4]) * all.length)) no('the others did something else', `${so} of ${all.length}`); }
    eat(' ');
  }
  if (eat('Only places with 2,500 people or more\\.')) { if (!m.rate || g.idx.some((i) => x(i) && rows.c[i][k] !== null && (1000 * rows.c[i][k]) / x(i) < 2400)) no('a rate of fewer than 2,500 people'); eat(' '); }
  if ((c = eat('([\\d,]+) of ([\\d,]+) have this number\\.'))) { if (n(c[1]) !== others + 1 || n(c[2]) !== (g.id === 'state' ? v.places.length : g.idx.length)) no('another number of places'); eat(' '); }
  { /* The newest number stands beside an older one only where fewer than half as many others have it as in the best year, and there it does. */
    const last = ks.at(-1), have = rows.y.map((_, q) => g.idx.filter((i) => x(i, q) !== null).length), few = have[last] * 2 < Math.max(...have), falls = mode === 'line' && m.id !== 'sales' && k < last && few && k === ks.findLast((q) => have[q] * 2 >= Math.max(...have));
    c = eat('In ([\\d-]+) it was (.+?), and too few others were counted\\.');
    if (!!c !== falls) no(c ? 'too few others, and there are enough' : 'an older year, and not a word about the newest', `${have[last]} of ${Math.max(...have)}`);
    else if (c && (rows.y[last] !== c[1] || paid(x(me, last)) !== c[2])) no('another newest number', c[0]);
    if (c) eat(' ');
  }
  if ((c = eat('(One has|[\\d,]+ have) more than the picture shows, up to '))) { const far = v.all.filter((i) => i !== me && x(i) > v.hi), top = Math.max(...far.map((i) => x(i))); if (mode !== 'line' || (c[1] === 'One has' ? 1 : n(c[1].slice(0, -4))) !== far.length || !rest.startsWith(paid(top)) || !(top >= MOST && m.id === 'bill' ? rest === '$10,000 or more.' : far.some((i) => x(i) === top && rest === `${paid(top)} in ${v.places[i][1]}.`))) no('who stands beyond the picture', rest); rest = ''; }
  if (rest) no('words that nobody checks', rest);
}
if (process.env.ALONE) for (const [m, list] of alone) console.log(`only /ask has ${m}: ${list.length}, such as ${list.slice(0, 5).join(', ')}`);
if (process.send) process.send({ bad: [...bad], compared, said, pages, files: files.length, heaviest, longest, met: [...met] }, () => process.exit(0));
else await finish([...bad], { compared, said, pages, files: files.length, heaviest, longest, met });
