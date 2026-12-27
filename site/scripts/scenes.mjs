/* What is different in each place, or ordinary, as up to four scenes for the top of its page: .astro/homes/scenes/<state>/<nn>.json, in the same sixty-four
   groups as its answers. The words are in src/country/scenes.ts, and here are the numbers, who stands beside whom, and the rule that picks. Runs after
   explore.mjs and reads its files, so the lights and the explorer have one number. What the explorer doesn't have goes into .astro/homes/scenes/numbers/<state>.json,
   in the same shape and with the same places. docs/openings.md says the rule in words.
   node scripts/scenes.mjs [folder]      ONLY=wa,mo node scripts/scenes.mjs   only these states */
import { fork } from 'node:child_process';
import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, readdirSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { availableParallelism } from 'node:os';
import { join, resolve } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { fixed, money, percent, usd } from '../src/country/amounts.ts';
import { homeFile } from '../src/country/home.ts';
import { APART, whoDecides } from '../src/country/deciders.ts';
import { FORMAT, held as heldBy } from '../src/country/explore.ts';
import { headOf, inPicture, KINDS, SCENES } from '../src/country/scenes.ts';
import { num, upper } from '../src/country/words.ts';
import { ownName, shortNames } from './school-names.mjs';
import { changes, comparable } from './since.mjs';
import { whoAdded } from '../../mcp/src/sales-reasons.ts';
import table from '../../registry/deciders.json' with { type: 'json' };

const here = import.meta.dirname, root = resolve(here, '../..'), build = resolve(process.env.HOMES_BUILD ?? join(root, 'build')), homes = resolve(process.argv[2] ?? join(here, '../.astro/homes')), from = join(homes, 'explore'), out = join(homes, 'scenes'), more = join(out, 'numbers'), only = process.env.ONLY?.split(',');
process.env.US_DB ??= join(build, 'us.db');
const { councilOf } = await import('../src/country/council.ts'), file = (name) => join(build, `${name}.db`), open = (name) => new DatabaseSync(file(name), { readOnly: true });
if (!existsSync(file('us')) || !existsSync(join(from, 'made'))) { rmSync(join(homes, 'scenes'), { recursive: true, force: true }); console.log('No numbers here, so the pages of places open as before.'); process.exit(0); }
/* The day is in it, because a tax that changes and the next meeting depend on it. */
const today = process.env.TODAY ?? new Date().toISOString().slice(0, 10), mark = createHash('sha256').update(`${readFileSync(join(from, 'made'))} ${only ?? ''} ${today}`).update(['site/scripts/scenes.mjs', 'site/src/country/scenes.ts', 'site/src/country/deciders.ts', 'registry/deciders.json', 'registry/sales-reasons.json', 'mcp/src/sales-reasons.ts', 'site/src/country/amounts.ts', 'registry/evidence/teachers-doubted.tsv', 'registry/evidence/school-areas.tsv', 'registry/evidence/school-systems.tsv', 'registry/evidence/sales-parts.tsv', 'registry/evidence/bills-below-200.tsv', 'registry/evidence/places-inside-towns.tsv', 'site/scripts/since.mjs', 'registry/changes.csv'].map((f) => readFileSync(join(root, f))).join()).digest('hex');
if (!process.send && existsSync(join(out, 'made')) && readFileSync(join(out, 'made'), 'utf8') === mark) { console.log('The openings are here already.'); process.exit(0); }

const started = performance.now(), quarter = `${today.slice(0, 4)}-Q${Math.ceil(Number(today.slice(5, 7)) / 3)}`, us = open('us'), KIND = { city: 'city', town: 'town', county: 'county', school: 'schools' };
const places = new Map(us.prepare("SELECT id, kind, state, county, nces_id AS nces, lat, lon, population FROM places WHERE active = 1 AND kind IN ('city','town','county','school')").all().map((p) => [p.id, p]));
const idOf = new Map(us.prepare('SELECT pk, id FROM places').all().map((p) => [p.pk, p.id])), periods = new Map(us.prepare('SELECT pk, period FROM periods').all().map((p) => [p.pk, p.period]));
/** id -> year -> value, of one number of the country. */
function national(measure, category = '') {
  const got = new Map(), pk = us.prepare('SELECT pk FROM measures WHERE id = ?').get(`us/${measure}`)?.pk;
  if (!pk) throw new Error(`There is no number called us/${measure}.`);
  const of = us.prepare('SELECT pk FROM categories WHERE category = ?').get(category)?.pk;
  for (const { place, period, value } of us.prepare('SELECT place, period, value FROM observations WHERE measure = ? AND category = ?').iterate(pk, of)) { const id = idOf.get(place); if (places.has(id)) (got.get(id) ?? got.set(id, new Map()).get(id)).set(periods.get(period), value); }
  return got;
}
const PEOPLE = 2500, HOMES = 'about-people-and-homes/', JOBS = 'services-government-jobs/', CRIME = 'results-crime/', VOTES = 'elections-run/', SCHOOL = 'spending-schools/';
const N = {
  people: national('about-population/population'), home: national(`${HOMES}home_value`), homeOff: national(`${HOMES}margin_usd`, 'Median value of owner-occupied homes'), bill: national(`${HOMES}property_tax`), billOff: national(`${HOMES}margin_usd`, 'Typical yearly property tax bill'),
  full: national(`${JOBS}full_time`), part: national(`${JOBS}part_time`), guessed: national(`${JOBS}estimated_share`, 'Employees'), cars: national(`${CRIME}police_property`, 'Vehicle theft'), burglary: national(`${CRIME}police_property`, 'Burglary'), theft: national(`${CRIME}police_property`), violent: national(`${CRIME}police_violent`),
  missed: national('results-drinking-water/missed_tests'), open: national('results-drinking-water/still_open'), pupils: national('services-schools/students'), federal: national(`${SCHOOL}federal`), state: national(`${SCHOOL}state`), local: national(`${SCHOOL}local`),
  turnout: national(`${VOTES}turnout`), turnoutOff: national(`${VOTES}turnout_margin`), polls: national(`${VOTES}voted_by_share`, 'In person on election day'), early: national(`${VOTES}voted_by_share`, 'In person before election day'), mail: national(`${VOTES}voted_by_share`, 'By mail'), bodies: national('about-governments/in_county'),
};
/** What things cost in a year, by the Bureau of Labor Statistics. */
const costs = new Map(us.prepare("SELECT f.period, f.value FROM figures f JOIN measures m ON m.pk = f.measure WHERE m.id = 'us/about-inflation/cpi_us'").all().map((f) => [f.period, f.value])), cpi = (y) => costs.get(y) ?? costs.get(`FY${y}`);
const last = (m) => m && [...m].sort(([a], [b]) => (a < b ? -1 : 1)).at(-1);
const count = (k, id, y) => N[k].get(id)?.get(y);
/* What the Census Bureau filled in itself, all of it or most: "oh/dayton|2022-03". Such a number says nothing about a place, and nothing about the ones it would stand beside. */
function filled(measure, category, share, of) {
  const all = new Set(), add = (sql, ...values) => { for (const { id, period } of us.prepare(sql).iterate(...values)) all.add(`${id}|${period}`); }, from = 'FROM figures f JOIN measures m ON m.pk = f.measure JOIN places p ON p.pk = f.place WHERE m.id = ? AND f.category = ?';
  add(`SELECT p.id, f.period ${from} AND f.status = 'estimated'`, `us/${measure}`, category); if (share) add(`SELECT p.id, f.period ${from} AND f.value > 50`, `us/${share}`, of);
  return all;
}
const SHARE = { jobs: [`${JOBS}estimated_share`, 'Employees'], school: `${SCHOOL}estimated_share` };
const FILLED = {
  student: filled(`${SCHOOL}current`, '', SHARE.school, 'Day-to-day spending per student'), federal: filled(`${SCHOOL}federal`, '', SHARE.school, 'Federal school revenue'), state: filled(`${SCHOOL}state`, '', SHARE.school, 'State school revenue'), local: filled(`${SCHOOL}local`, '', SHARE.school, 'Local school revenue'),
  jobs: filled(`${JOBS}full_time`, '', ...SHARE.jobs), part: filled(`${JOBS}part_time`, ''), police: filled(`${JOBS}employees`, 'Police'), spend: filled('spending-governments/spending', '', 'spending-governments/estimated_share', 'Spending'),
};
const noted = (measure, kind) => us.prepare('SELECT p.id, n.period FROM notes n JOIN measures m ON m.pk = n.measure JOIN places p ON p.pk = n.place WHERE m.id = ? AND n.kind = ? AND n.category = ?').all(`us/${measure}`, kind, '');
/** Counts of workers that don't fit what the place spends. We don't know which of the two is off. */
const DOUBTED = new Set(noted(`${JOBS}full_time`, 'contradicts').map((n) => `${n.id}|${n.period}`));
/** From when on the numbers of a place can stand beside its newest one: the same rule as the explorer's. */
const SINCE = changes(us, root);
/** How the EPA lists the health violations of a place's water system: how many aren't resolved, are resolved, or are archived. The records say it in words. */
const LISTED = new Map(), NUMBER = (t) => (/^(?:One|1)\b/.test(t) ? 1 : Number(/^\d+/.exec(t)?.[0] ?? NaN));
for (const { id, text } of us.prepare("SELECT p.id, e.text FROM entries e JOIN sources s ON s.pk = e.source JOIN places p ON p.pk = e.place WHERE s.id = 'us/results-drinking-water'").all()) {
  const all = NUMBER(text), at = LISTED.get(id) ?? LISTED.set(id, { open: 0, resolved: 0, archived: 0, all: 0 }).get(id), some = (re) => Number(re.exec(text)?.[1] ?? 0);
  at.all += all;
  if (/EPA marks (?:it|all of them) resolved/.test(text)) at.resolved += all; else if (/EPA has archived/.test(text)) at.archived += all; else if (/EPA still lists/.test(text)) at.open += all;
  else { at.open += some(/(\d+) (?:is|are) still open/); at.resolved += some(/(\d+) (?:is|are) resolved/); at.archived += some(/(\d+) (?:is|are) archived/); }
}
const listed_ = (name) => readFileSync(join(root, 'registry/evidence', name), 'utf8').trimEnd().split('\n').slice(1).map((l) => l.split('\t'));
/** The place that runs the schools behind a federal number: a district of its own, or a county or a town. registry/school_areas.py */
const SYSTEM = new Map([...[...places.values()].filter((p) => p.kind === 'school' && p.nces).map((p) => [p.nces, p.id]), ...listed_('school-systems.tsv').map(([nces, id]) => [nces, id])]);
/** Counties that run several systems, such as Halifax County's own, Weldon's and Roanoke Rapids'. Nobody can say "the county's schools" of one of them. */
const SEVERAL = new Set(listed_('school-systems.tsv').map((l) => l[1]).filter((id, i, all) => all.indexOf(id) !== i));
/** Systems that lie in two counties, or in a county and a city that belongs to none. Both pay. */
const SHARED = new Set(listed_('school-systems.tsv').filter((l) => l[2]).map((l) => l[1]));
/** Which districts have land in a place, by the federal map. "Schools" stands alone only where there is one. */
const AREAS = new Map(listed_('school-areas.tsv').map(([id, all]) => [id, all.split(' ').map((n) => SYSTEM.get(n) ?? n)]));
/** Systems with far more teachers than all of their schools together, or with many students who learn online. registry/doubted_teachers.py */
const TEACHERS = new Set(listed_('teachers-doubted.tsv').map((l) => l.at(-1)).filter(Boolean));
/** Cities where one part pays a new sales tax and another doesn't. registry/sales_parts.py */
const PARTLY = new Set(listed_('sales-parts.tsv').map(([id]) => id));
/** Water systems that an office of the EPA looks after itself, on tribal land: their number begins with that office's, and not with a state's letters. */
const EPA = new Set(Object.entries(JSON.parse(readFileSync(join(root, 'places/us/results-drinking-water/proof.json'), 'utf8')).replay.places).filter(([number]) => /^\d/.test(number)).map(([, id]) => id));
/** The explorer's rows without what was filled in. A place whose newest number was has none, because an older one would contradict its answer. The explorer has the same rule. */
function clean(state, x) {
  for (const i of Object.keys(x.rows['class.schools']?.r ?? {})) if (TEACHERS.has(`${state}/${x.places.schools[i][0]}`)) delete x.rows['class.schools'].r[i];
  for (const [key, rows] of Object.entries(x.rows)) {
    const [k, pool] = key.split('.'), out = FILLED[k === 'jobs' ? 'jobs' : k];
    if (!out || !['student', 'police', 'jobs', 'spend'].includes(k) || !/Census/.test(rows.by)) continue;
    const gone = (i, y) => { const id = `${state}/${x.places[pool][i][0]}`; return [y, `${y}-03`, `FY${y}`].some((p) => out.has(`${id}|${p}`)); };
    for (const [i, r] of Object.entries(rows.r)) { const kept = r.map((v, n) => (v !== null && gone(Number(i), rows.y[n]) ? null : v)); if (kept[r.findLastIndex((v) => v !== null)] === null || (k === 'student' && kept.at(-1) === null)) delete rows.r[i]; else rows.r[i] = kept; }
    if (!Object.keys(rows.r).length) delete x.rows[key];
  }
}

/* ---------- the numbers that the explorer doesn't have ---------- */

const FBI = 'FBI', CENSUS = 'Census Bureau', EAC = 'Election Assistance Commission', ED = 'U.S. Department of Education', YEARS = ['2022', '2023', '2024', '2025'];
const third = (n) => Number(n.toFixed(3));
function extras(state, x, lines) {
  const rows = {}, pools = Object.fromEntries(Object.entries(x.places).map(([pool, list]) => [pool, list.map((p) => `${state}/${p[0]}`)]));
  const put = (id, pool, y, by, of, off) => { const r = {}, m = {}; pools[pool].forEach((place, i) => { const v = y.map((t) => { const n = of(place, t); return n === undefined || !Number.isFinite(n) ? null : n; }); if (v.some((n) => n !== null)) { r[i] = v; if (off) m[i] = y.map((t) => off(place, t) ?? null); } }); if (Object.keys(r).length) rows[`${id}.${pool}`] = { y, by, r, ...(off && { m }) }; };
  const far = (place, ask) => lines.get(place)?.far?.includes(ask);
  for (const pool of ['city', 'town', 'county']) {
    /* What the bill comes to for each $100,000 that a home is worth. Both come from the same survey, and so do their margins. */
    const rate = (id) => { const b = count('bill', id, '2024'), h = count('home', id, '2024'); return b && h && !far(id, 'tax-bill') && !far(id, 'home-value') ? (1e5 * b) / h : undefined; };
    put('homerate', pool, ['2024'], CENSUS, (id) => { const v = rate(id); return v && Math.round(v); }, (id) => { const v = rate(id), a = count('billOff', id, '2024'), h = count('homeOff', id, '2024'); return v && a !== undefined && h !== undefined ? Math.round(v * Math.hypot(a / count('bill', id, '2024'), h / count('home', id, '2024'))) : undefined; });
    /* How many cents of a dollar of property tax its own hall gets, as its receipt says it. */
    const slip = (id) => { const h = lines.get(id), r = h?.money?.find((f) => f.id === 'receipt')?.receipt; return r && !far(id, 'receipt') ? r : undefined; }, slips = pools[pool].map(slip).filter(Boolean), year = slips.map((r) => r.year).sort().at(-1);
    if (slips.length) put('cents', pool, [year], slips[0].by, (id) => { const r = slip(id), own = r?.lines.find((l) => l.hall ?? (pool === 'county' && l.who === 'The county itself')); return own && Number(year) - Number(r.year) <= 1 ? own.cents : undefined; });
  }
  for (const pool of ['city', 'town']) for (const k of ['cars', 'burglary']) put(k, pool, YEARS, FBI, (id, y) => { const v = count(k, id, y), n = count('people', id, y), shown = x.rows[`theft.${pool}`]?.r[pools[pool].indexOf(id)]?.[x.rows[`theft.${pool}`].y.indexOf(y)]; return v !== undefined && n >= PEOPLE && shown != null && !far(id, k === 'cars' ? 'vehicle-theft' : 'burglary') ? third((1000 * v) / n) : undefined; });
  for (const pool of ['city', 'town']) put('staff', pool, ['2017', '2022', '2025'], CENSUS, (id, y) => (FILLED.jobs.has(`${id}|${y}-03`) || DOUBTED.has(`${id}|${y}-03`) ? undefined : count('full', id, `${y}-03`)));
  const own = (id) => places.get(id)?.kind === 'school' ? id : undefined;
  const fall = (y) => `${y}-${Number(y.slice(2)) + 1}`, alike = new Map(), counted = (id) => alike.get(id) ?? alike.set(id, comparable(['2015', '2020', '2025'].map(fall), SINCE('services-schools/students', id))).get(id);
  put('pupils', 'schools', ['2015', '2020', '2025'], ED, (id, y) => { const v = own(id) && counted(id).includes(fall(y)) && !far(id, 'students') && count('pupils', id, fall(y)); return v >= 50 ? v : undefined; });
  put('fed', 'schools', ['2013-14', '2018-19', '2023-24'], CENSUS, (id, y) => { if (['federal', 'state', 'local'].some((k) => FILLED[k].has(`${id}|2023-24`))) return undefined; const a = ['federal', 'state', 'local'].map((k) => (FILLED[k].has(`${id}|${y}`) ? undefined : count(k, id, y))); return a.every((n) => n >= 0) && (count('pupils', id, '2025-26') ?? 0) >= 50 ? third((100 * a[0]) / (a[0] + a[1] + a[2])) : undefined; });
  put('turnout', 'county', ['2024'], EAC, (id, y) => count('turnout', id, y), (id, y) => count('turnoutOff', id, y));
  for (const k of ['polls', 'early', 'mail']) put(k, 'county', ['2020', '2024'], EAC, (id, y) => count(k, id, y));
  put('bodies', 'county', ['2026'], CENSUS, (id, y) => count('bodies', id, y));
  special(state, put);
  return rows;
}
/** What a few states' own files have. */
const TAX = { ny: ['taxes/levy'], in: ['taxes/levy'], il: ['taxes/billed'], wa: ['taxes-property/property_tax_own_levy'], ri: ['spending/received', 'Property tax'], nj: ['budget/levy'], wi: ['spending/took_in', 'Property taxes'] }, levies = new Map(), builds = new Map(), votes = new Map();
function figures(db, measure, category = '') { const got = new Map(); for (const f of db.prepare('SELECT government_id AS id, period, value, status FROM figures WHERE measure_id = ? AND category = ?').all(measure, category)) (got.get(f.id) ?? got.set(f.id, new Map()).get(f.id)).set(f.period.replace('FY', ''), f.value); return got; }
function special(state, put) {
  if (!existsSync(file(state))) return;
  const db = open(state), office = (name) => db.prepare('SELECT publisher FROM sources WHERE id = ?').get(`${state}/${name.split('/')[0]}`)?.publisher ?? '';
  if (TAX[state]) {
    const [name, category = ''] = TAX[state], all = figures(db, `${state}/${name}`, category), last_ = [...new Set([...all.values()].flatMap((m) => [...m.keys()]))].filter((y) => /^\d{4}$/.test(y)).sort().at(-1), before = String(Number(last_) - 1);
    for (const pool of ['city', 'town', 'county']) put('levy', pool, [last_], office(name), (id) => { const a = all.get(id)?.get(before), v = all.get(id)?.get(last_); if (!(a >= 5000) || !(v > 0) || comparable([before, last_], SINCE('-', id)).length < 2) return undefined; if (v / a < 0.6 || v / a > 1.8) return undefined; levies.set(id, [a, v, last_]); return third(100 * (v / a - 1)); });
  }
  if (state === 'wa') {
    const all = figures(db, 'wa/spending-cities-and-counties/sao_capital'), streets = figures(db, 'wa/spending-cities-and-counties/sao_capital', 'Street and road improvements'), sum = (id, ys, of) => { const v = ys.map((y) => all.get(id)?.get(y) * (of ? cpi(of) / cpi(y) : 1)); return v.every((n) => Number.isFinite(n)) ? v.reduce((a, b) => a + b, 0) : undefined; };
    const kept = new Map(); for (const f of db.prepare("SELECT government_id AS id, measure_id AS m, category AS c, value FROM figures WHERE measure_id LIKE 'wa/elections-schools/school_ballot_%'").all()) { const k = `${f.id}|${f.c}`, v = kept.get(k) ?? { id: f.id, day: f.c.slice(0, 10), what: f.c }; v[f.m.split('school_ballot_')[1]] = f.value; kept.set(k, v); }
    votes.set('wa', [...kept.values()].filter((v) => v.threshold === 60 && v.yes !== undefined && /\bBond\b/.test(v.what)).sort((a, b) => (a.day + a.id < b.day + b.id ? -1 : 1)));
  }
  if (state === 'oh') { const all = figures(db, 'oh/services-schools/riders'), them = figures(db, 'oh/services-schools/riders', 'Private school students'); put('bus', 'schools', ['2024-25', '2025-26'], office('services-schools/x'), (id, y) => { const a = all.get(id)?.get(y), v = them.get(id)?.get(y); return a >= 1000 && v !== undefined ? third((100 * v) / a) : undefined; }); }
  db.close();
}

/* ---------- who stands beside whom ---------- */

const VILLAGES = new Set(['oh', 'mo', 'il', 'ny', 'ne', 'wi', 'mi', 'vt', 'la', 'ms', 'nm']);
const one = (n) => fixed(n, n && n < 0.095 ? 2 : 1), whole = (n) => fixed(n), share = (n) => `${fixed(n)}%`, rate = (n) => `${+n.toFixed(4)}%`, about = (n) => usd(Math.round(n / 10) * 10), cents = (n) => (n ? `${n} ${n === 1 ? 'cent' : 'cents'}` : 'under 1 cent'), of100 = (t) => t.replace(/ cents?$/, '%');
/** How each number is printed, the name of its answer, and its place in the explorer. A name after ~ is only a relative of it. */
const M = {
  bill: { f: usd, ask: 'tax-bill', key: 'tax-bill', unit: 'a year' }, homerate: { f: about, key: '~tax-bill', unit: 'a year for $100,000 of home value' }, cents: { f: cents, ask: 'receipt', key: '~property-tax', unit: 'of a property tax dollar' }, tax: { f: usd, ask: 'property-tax', key: 'property-tax', unit: 'a person' }, levy: { f: (n) => `${fixed(n)}%`, key: '~property-tax', unit: 'more than a year before' }, sales: { f: rate, ask: 'sales-tax', key: 'sales-tax', unit: 'general rate' },
  student: { f: usd, ask: 'per-student', key: 'school-spending', unit: 'a student' }, class: { f: one, ask: 'class-size', key: 'students-per-teacher', unit: 'students for each teacher' }, pupils: { f: whole, ask: 'students', key: '~students-per-teacher', unit: 'students' }, fed: { f: (n) => (n > 0 && fixed(n) === '0' ? 'less than $1' : `$${fixed(n)}`), key: '~school-spending', unit: 'of every $100 for schools' }, grad: { f: percent, ask: 'graduation', key: 'graduation', unit: 'finish in four years' }, bus: { f: share, key: '~school-spending', unit: 'of riders' },
  police: { f: one, key: 'police', unit: 'for 1,000 people' }, jobs: { f: one, key: 'public-jobs', unit: 'for 1,000 people' }, staff: { f: whole, ask: 'staff', key: '~public-jobs', unit: 'full-time workers' }, theft: { f: one, ask: 'property-crime-rate', key: 'property-crime', unit: 'for 1,000 people' }, violent: { f: one, ask: 'crime-rate', key: 'violent-crime', unit: 'for 1,000 people' }, cars: { f: one, key: '~property-crime', unit: 'for 1,000 people' }, burglary: { f: one, key: '~property-crime', unit: 'for 1,000 people' }, 'theft-few': { f: whole, ask: 'property-crime-rate', key: 'property-crimes', unit: 'thefts and break-ins' }, 'violent-few': { f: whole, ask: 'crime-rate', key: 'violent-crimes', unit: 'violent crimes' },
  owe: { f: usd, ask: 'debt', key: 'debt', unit: 'a person' }, plan: { f: usd, key: 'yearly-budget', unit: 'a person' }, spend: { f: usd, ask: 'spending', key: 'city-spending', unit: 'a person' }, build: { f: (n) => `${fixed(n, 1)} times`, key: '~city-spending', unit: 'as much as before' }, water: { f: whole, ask: 'water', key: 'water', unit: 'health violations' },
  vote: { f: share, key: 'voters', unit: 'of registered voters' }, turnout: { f: share, ask: 'voted', key: '~voters', unit: 'of adult citizens' }, polls: { f: share, ask: 'how-people-vote', key: '~voters', unit: 'on election day' }, early: { f: share, ask: 'how-people-vote', key: '~voters', unit: 'early, in person' }, mail: { f: share, ask: 'how-people-vote', key: '~voters', unit: 'on mail ballots' }, bodies: { f: whole, ask: 'governments', key: '~property-tax', unit: 'public bodies' },
};
/** $128,500 is $128,000, as the answers print it: a half goes to the even side. Small amounts stand in full, or "5% more" wouldn't fit "$29,000 after $27,000". */
const whole_k = (n) => (n < 1e5 ? usd(n) : n >= 999_500 ? `$${(n / 1e6).toFixed(n < 1e8 ? 2 : 1)} million` : money(n % 1000 === 500 && n % 2000 === 500 ? n - 1 : n));
/** The most words on a phone's first screen. */
const SCREEN = 80;
/** How many names a wide picture has room for. */
const NAMED = 8;
/** A state where cities have no sales tax of their own, but for a few that are their county, too. */
const FEW = 20;
const median = (list) => (list.length ? (list[(list.length - 1) >> 1] + list[list.length >> 1]) / 2 : undefined), LEAST = 10, MOST = 10_000;
const hash = (text) => { let h = 0x811c9dc5; for (const c of text) h = Math.imul(h ^ c.charCodeAt(0), 0x01000193); return h >>> 0; }, lot = (text) => hash(text) / 2 ** 32;

/** "The usual" says that something is common. Where hardly anybody is within a fifth of the middle one, there is no usual: ten cities in Nevada had from 37 to
    2,797 workers, and none had near 375. It takes three, and three of a hundred. Shares of all have six points, changes at least two, and what is counted whole at least one. */
const loose = (all, mid, id) => { const near = SHARES.has(id) || id === 'levy' ? 6 : Math.max(id === 'moved' ? 2 : id === 'bodies' || id === 'staff' ? 1 : 0, 0.2 * Math.abs(mid)); return all.filter((v) => Math.abs(v - mid) <= near).length < Math.max(3, 0.03 * all.length); };
/** Everybody of one kind in a state who has a number for a year, from least to most. `below` is how many more lie under the lowest number: they count, and nobody knows theirs. */
class Line {
  constructor(id, rows, k, below = 0) { this.id = id; this.rows = rows; this.k = k; this.below = below; this.all = Object.entries(rows.r).map(([i, r]) => [Number(i), r[k]]).filter(([, v]) => v !== null && v !== undefined).sort((a, b) => a[1] - b[1]); const v_ = this.all.map(([, v]) => v), n_ = v_.length + below; this.mid = below ? (((n_ - 1) >> 1) < below ? undefined : (v_[((n_ - 1) >> 1) - below] + v_[(n_ >> 1) - below]) / 2) : median(v_); this.loose = this.mid === undefined || loose(v_, this.mid, id); this.torn = id === 'bill' && this.all.length > 1 && this.all[this.all.length >> 1][1] >= MOST && this.all[(this.all.length - 1) >> 1][1] < MOST; this.said = this.all.map(([, v]) => this.say(v)); this.far = new Map(); }
  has(i) { return this.rows.r[i]?.[this.k] ?? undefined; }
  say(v) { return this.id === 'bill' && v >= MOST ? '$10,000 or more' : M[this.id].f(v); }
  /** Below, above, or too close to tell: inside both margins of a survey, or the same when it is printed. */
  beside(i) { return this.far.get(i) ?? this.far.set(i, this.count(i)).get(i); }
  count(i) {
    const v = this.has(i), own = this.say(v), off = this.rows.m?.[i]?.[this.k] ?? 0; let less = this.below, same = 0, more = 0;
    for (const [n, [j, w]] of this.all.entries()) { if (j === i) continue; if (Math.abs(w - v) <= (this.rows.m ? Math.hypot(off, this.rows.m[j]?.[this.k] ?? 0) : 0) || this.said[n] === own) same++; else if (w < v) less++; else more++; }
    return { v, own, less, same, more, n: less + same + more, mid: this.mid, middle: this.mid === undefined ? '' : this.say(this.mid) };
  }
}
const bits = (r, side) => { const at = (side === 'high' ? r.more : r.less) + r.same + 1; return Math.max(0, Math.min(7, Math.log2((r.n + 1) / (2 * at)))); };
/** What lies inside of a town, where its rate is the one outside of them: "its village", "its cities and towns". */
const INSIDE = new Map(listed_('places-inside-towns.tsv').map(([id, all]) => { const kinds = all.split(' '), names = [...new Set(kinds)].map((k) => (kinds.filter((q) => q === k).length > 1 ? { city: 'cities', town: 'towns', village: 'villages' }[k] : k)); return [id, `its ${names.join(' and ')}`]; }));
const BY_RATES = new Set(['az', 'il', 'in', 'md', 'mi', 'mo', 'nc', 'nm', 'sd', 'tn', 'vt']), OWNED = new Set(['az', 'mi', 'sd', 'vt']);
/** A thing is told as unusual from 8 of 10 on, and as ordinary when it isn't beyond 7 of 10. */
const FAR = 0.8, NEAR = 0.7, SHARES = new Set(['polls', 'early', 'mail', 'turnout', 'vote', 'grad']);
/** More than twice as much as before, or less than half, is mostly a survey of a few homes, or a district with hardly any students left. */
const TWICE = 100;
/** A change of a survey has to be this many times its margin. Among thousands of small places some are off by chance. */
const SURE = 1.5;
/** Nobody can say "about the usual" of a number that could be off by more than this part of it, or that could lie further than this from the middle one. */
const UNSURE = 0.25;
/** And a difference has to be large, not only rare: that part of the middle number, or so many points. */
const LARGE = { tax: 0.4, student: 0.2, class: 0.2, fed: 0.45, police: 0.35, jobs: 0.35, owe: 0.5, spend: 0.4, theft: 0.4, bodies: 0.4, cents: 0.3 }, POINTS = { sales: 0.5, grad: 4, bus: 8, levy: 5, polls: 8, early: 8, mail: 8, vote: 5, turnout: 5 };

/* ---------- one state ---------- */

/** The offices as everybody calls them. */
const SHORT = { 'New Mexico Department of Finance and Administration': 'New Mexico’s finance department', 'New York State Office of the State Comptroller': 'State comptroller', 'New York State Comptroller': 'State comptroller', 'New Jersey Department of Community Affairs, Division of Local Government Services': 'New Jersey’s Community Affairs office', 'U.S. Election Assistance Commission': EAC, 'U.S. Census Bureau': CENSUS, 'Federal Bureau of Investigation': FBI, 'U.S. Environmental Protection Agency': 'EPA' };
/** Which of its things a page opens with: what is decided there comes before how many work there, and that before what is true of the whole county. */
const OPENS = { sales: 1.25, levy: 1.25, cents: 1.25, tax: 1.25, owe: 1.25, plan: 1.25, spend: 1.25, build: 1.25, votes: 1.25, staff: 0.5 }, PLAIN = { levy: 1.5, cents: 1.4, tax: 1.2, owe: 1.2, plan: 1.2, spend: 1.2, vote: 1, bill: 0.9, sales: 0.6, water: 0.5, police: 0.5, jobs: 0.4 };
/** The schools of a county can be a system with a name of its own: "Wake County Schools", and "the Blount County school system" where cities in the county run others. */
const NAMES = { city: 'cities', town: 'towns', county: 'counties', schools: 'school districts' };
const HALL = { City: 'City hall', Village: 'Village hall', Borough: 'Borough hall', Town: 'Town hall', Township: 'The township', 'Charter Township': 'The township', 'Civil Township': 'The township', County: 'The county', Parish: 'The parish', Plantation: 'The plantation' };
const WHAT = { Village: 'village', Borough: 'borough', Town: 'town', Township: 'township', 'Charter Township': 'township', 'Civil Township': 'township', County: 'county', Parish: 'parish', Plantation: 'plantation' };

function read(state) {
  const all = new Map(), dir = join(homes, state);
  if (existsSync(dir)) for (const name of readdirSync(dir)) { const { by, places } = JSON.parse(readFileSync(join(dir, name), 'utf8')); for (const [id, h] of Object.entries(places)) all.set(id, { ...h, none: (typeof h.none === 'number' ? by[h.none] : h.none).split(' ') }); }
  return all;
}
function scenesOf(state, x, extra, lines) {
  const rows = { ...x.rows, ...extra }, kept = new Map(), line = (key, k) => { const name = `${key}|${k}`; return kept.get(name) ?? kept.set(name, new Line(key.split('.')[0], rows[key], k, k === rows[key].y.length - 1 ? x.below?.[key] : 0)).get(name); };
  const ids = Object.fromEntries(Object.entries(x.places).map(([pool, list]) => [pool, list.map((p) => `${state}/${p[0]}`)])), seat = Object.fromEntries(Object.entries(ids).map(([pool, list]) => [pool, new Map(list.map((id, i) => [id, i]))]));
  const townships = x.places.town.some((p) => /-township(?:-|$)/.test(p[0])), noun = { ...NAMES, ...(VILLAGES.has(state) && { city: 'cities and villages' }), ...(townships && { town: 'townships' }), ...(state === 'la' && { county: 'parishes' }), ...(state === 'ak' && { county: 'boroughs' }) }, seatOf = { la: 'parish', ak: 'borough' }[state] ?? 'county';
  /** What a dollar of that year is worth in the last one. Everything that isn't money stays as it is. */
  const worth = (key, k) => rows[key].worth?.[k] ?? 1;
  /* The changes of everybody between two years, to stand one beside. Of money, what inflation leaves. */
  const moved = (key, a, b) => { const name = `${key}|${a}|${b}|moved`; if (kept.has(name)) return kept.get(name); const all = Object.entries(rows[key].r).map(([i, r]) => [Number(i), r[a], r[b]]).filter(([, p, q]) => p > 0 && q !== null && q !== undefined && !(key.startsWith('bill.') && (q >= MOST || p >= MOST))).map(([i, p, q]) => [i, 100 * ((q * worth(key, b)) / (p * worth(key, a)) - 1)]).sort((p, q) => p[1] - q[1]); return kept.set(name, { all, at: new Map(all), mid: median(all.map(([, v]) => v)), loose: loose(all.map(([, v]) => v), median(all.map(([, v]) => v)), 'moved') || (x.below?.[key] ?? 0) > 0.1 * all.length }).get(name); };
  /** The same line for a sentence that counts who has both years. Nobody else can stand beside it. */
  const both = (l, all) => Object.create(l, { has: { value: (i) => (all.at.has(i) ? l.has(i) : undefined) } });
  /** A rate that changes soon can't stand there as what it is today. */
  const steady = (l, j) => l.id !== 'sales' || l.rows.r[j].slice(l.k).every((v) => v === null || v === l.has(j));
  /** Who stands beside a place, best first: of about its size, and near. Twice as large counts like being almost twice as far away. Never the state's largest, which
      makes any other look small or strange, unless the place itself has half as many people. Never one with our own name. */
  const neighbors = (pool, i) => {
    const name = `near|${pool}|${i}`; if (kept.has(name)) return kept.get(name);
    const all = x.places[pool], a = places.get(ids[pool][i]), size = all[i][2], top = all.reduce((m, p, j) => (p[2] > all[m][2] ? j : m), 0), far = (q) => (q?.lat && a?.lat ? Math.hypot((q.lon - a.lon) * 69 * Math.cos((a.lat * Math.PI) / 180), (q.lat - a.lat) * 69) : 300);
    return kept.set(name, all.map((p, j) => [j, (far(places.get(ids[pool][j])) + 10) * (1 + Math.abs(Math.log2((p[2] + 20) / (size + 20)))) ** 1.5]).filter(([j]) => j !== i && all[j][1] !== all[i][1] && (j !== top || size * 2 >= all[top][2])).sort((p, q) => p[1] - q[1]).slice(0, 60).map(([j]) => j)).get(name);
  };
  /** The place whose number {W} shows first, and those that the picture names. */
  const beside = (pool, i, l) => neighbors(pool, i).find((j) => l.has(j) !== undefined && steady(l, j)), named = (pool, i, l) => neighbors(pool, i).filter((j) => l.has(j) !== undefined).slice(0, NAMED);
  const newest = (key, i) => { const r = rows[key]?.r[i]; return r ? r.findLastIndex((v) => v !== null && v !== undefined) : -1; };

  /** "Paoli schools" for the Paoli Community School Corporation, where no other district of the state would be called so. */
  const shorts = shortNames(x.places.schools);
  /** Whether another school district has land here, too, or nobody can say. A district that has none here says nothing about the place. */
  const severalFor = (id, school) => { const all = AREAS.get(id); return !all || all.length > 1 || all[0] !== school; }, serves = (id, school) => !SEVERAL.has(school) && (AREAS.get(id)?.includes(school) ?? true);
  const halves = new Map();
  /** "Went up by 3% to 5%": the narrowest whole percents with more than half of them between, counted. */
  const halfOf = (all) => { const key = all.length + all.join().slice(0, 200); if (halves.has(key)) return halves.get(key); const inside = (a, b) => all.filter((v) => v >= a && v <= b).length, mid = median(all); let got; for (let wide = 1; !got && wide < 60; wide++) for (let a = Math.ceil(mid) - wide; a <= Math.floor(mid); a++) if (inside(a, a + wide) > all.length / 2 && (!got || inside(a, a + wide) > inside(...got))) got = [a, a + wide]; const [a, b] = got; halves.set(key, a > 0 ? `went up by ${a}% to ${b}%` : a === 0 ? `went up by ${b}% or less, or stayed the same` : b <= 0 ? `went down by ${-b}% to ${-a}%` : `moved between ${-a}% less and ${b}% more`); return halves.get(key); };
  function candidates(id, home) {
    const kind = places.get(id).kind, pool = KIND[kind], me = seat[pool].get(id), got = [], school = pool === 'schools' ? id : home.s ?? (seat.schools.has(id) ? id : undefined), county = home.c ?? home.names?.find((n) => !n.id.includes('/schools/'))?.id, does = home.does ?? '', several = !!school && pool !== 'schools' && severalFor(id, school);
    const what = WHAT[does] ?? (pool === 'county' ? 'county' : pool === 'town' ? 'town' : 'city'), hall = HALL[does] ?? (pool === 'county' ? 'The county' : pool === 'town' ? 'Town hall' : 'City hall');
    /** Its property tax pays for its schools, too: they have none of their own. */
    const paid = state === 'ct' || state === 'ri' || (school === id && pool !== 'schools');
    /** A district that is only called Halifax is the Halifax school district, and the Town of Groton runs the schools of the City of Groton. */
    const bare = (t) => t.replace(/^(?:City|Town|Village|Township) of /i, ''), nameOf = (p, i) => { const [seat_, name] = x.places[p][i]; if (p !== 'schools') return name; if (seat_.startsWith('schools/')) return /school|district|academy|education|union|unified/i.test(name) ? name : `The ${name} school district`; if (ownName(name)) return upper(ownName(name)); const its = (n) => `${n}${/s$/.test(n) ? '’' : '’s'} schools`; return its(`${state}/${seat_}` !== id && bare(name) === bare(x.places[pool][me][1]) ? `The ${WHAT[lines.get(`${state}/${seat_}`)?.does] === 'town' ? 'Town' : 'City'} of ${bare(name)}` : name); };
    /** One candidate: a kind, how unusual it is, and what the words need. */
    const add = (name, score, l, i, p, more_ = {}, r = l.beside(i)) => {
      if (more_.loose || (l.loose && !more_.since) || (more_.since && l.loose && /^(?:theft|violent|cars|burglary)/.test(name))) return;
      const w = beside(p, i, l), theirs = p === 'county' && pool !== 'county', y = l.rows.y[l.k];
      got.push({ name, score: score * KINDS[name].weight * (theirs ? 0.65 : p === 'schools' && pool !== 'schools' ? 0.85 : 1), theirs, l, i, p, w, y, f: { kind: name, ...r, ...(more_.owned && !more_.about && hall !== 'The township' && { own: of100(r.own), middle: of100(r.middle) }), ...(more_.zero && { own: '0 cents' }), of: `${noun[p]}${l.all.length + l.below < x.places[p].length ? ' counted' : ''} in ${x.state}`, many: noun[p], state: x.state, name: nameOf(p, i), ...(theirs && { county: nameOf(p, i) }), hall, what, year: y, from: SHORT[l.rows.by] ?? l.rows.by, x: { w: w === undefined ? '' : 1, ...(p === 'county' && { seat: seatOf }), some: l.all.length + l.below < 0.6 * x.places[p].length ? 1 : '', ...(paid && (l.id === 'tax' || l.id === 'levy') && { paid: 1 }), ...(p === 'schools' && pool !== 'schools' && { sub: /^The (?:City|Town) of /.test(nameOf(p, i)) ? lower(nameOf(p, i)) : shorts[i], several: several ? 1 : '' }), ...more_ } } });
    };
    /** High, low or ordinary, by rank. */
    const ranks = (m, p, i, want = 'high low mid', more_ = {}, at_) => {
      const key = `${m}.${p}`, k = i === undefined || i < 0 ? -1 : at_ ?? newest(key, i);
      if (k < 0) return undefined;
      const l = line(key, k), r = l.beside(i);
      if (l.all.length < LEAST || l.torn || l.loose || r.v === undefined) return undefined;
      const far_ = SHARES.has(m) ? 0.9 : FAR, large = (POINTS[m] ? Math.abs(r.v - r.mid) >= POINTS[m] : Math.abs(r.v / r.mid - 1) >= (LARGE[m] ?? 0.25)), side = large && r.less >= far_ * r.n ? 'high' : large && r.more >= far_ * r.n ? 'low' : 'mid', off_ = Math.abs(r.v / r.mid - 1), wide = l.rows.m?.[i]?.[k] ?? 0, told = !(wide > UNSURE * r.v) && !(l.rows.m && Math.abs(r.v - r.mid) + wide > UNSURE * r.mid), near = (told && (SHARES.has(m) || m === 'levy' ? Math.abs(r.v - r.mid) <= 6 : off_ <= 0.1 || (off_ <= 0.15 && r.less <= NEAR * r.n && r.more <= NEAR * r.n))) ? 1 : '';
      if (want.includes(side) && KINDS[`${m}.${side}`] && (side !== 'mid' || m !== 'levy' || near)) add(`${m}.${side}`, side === 'mid' ? 0.35 + 0.6 * lot(`${id} ${m}`) : bits(r, side), l, i, p, { ...more_, near, common: near && l.all.filter(([j, w]) => j !== i && Math.abs(w / r.v - 1) <= 0.15).length > 0.5 * r.n ? 1 : '', off: wide > UNSURE * r.v ? l.say(wide) : '', clear: Math.abs(r.v / r.mid - 1) >= 0.15 && Math.abs(r.v - r.mid) > (l.rows.m?.[i]?.[k] ?? 0) ? 1 : '' }, r);
      return { l, r, side, k, near };
    };
    /** More or less than years ago, beside how it moved elsewhere. */
    const changes = (m, p, i, { least = 15, beyond = 15, most = Infinity, off, words = 'up down', more_ = {} } = {}) => {
      const key = `${m}.${p}`, r = i === undefined || i < 0 ? undefined : rows[key]?.r[i];
      if (!r) return;
      if (r.at(-1) === null || r.at(-1) === undefined) return;
      const b = newest(key, i), a = r.findIndex((v) => v !== null && v !== undefined), l = line(key, b), all = moved(key, a, b), mine = all.at.get(i), n = all.all.length - 1, years = Number(rows[key].y[b].slice(0, 4)) - Number(rows[key].y[a].slice(0, 4));
      if (mine === undefined || years < 3 || n < LEAST || Math.abs(mine) < least || Math.abs(mine - all.mid) < beyond || mine > most || mine < -most / 2 || (off && Math.abs(r[b] * worth(key, b) - r[a] * worth(key, a)) <= off(i, a, b))) return;
      /* A bill at the top of the survey's scale has no change that anybody knows. */
      if (key.startsWith('bill.') && r[a] >= MOST) return;
      const below = all.all.filter(([, v]) => v < mine).length, side = mine > 0 ? 'up' : 'down', apart = side === 'up' ? n - below : below;
      if ((side === 'up' ? below : n - below) < FAR * n || !words.includes(side) || !KINDS[`${m}.${side}`]) return;
      const mid = Math.round(all.mid);
      add(`${m}.${side}`, Math.min(7, Math.log2((n + 1) / (2 * (apart + 1)))), both(l, all), i, p, { change: Math.round(mine), years, since: rows[key].y[a], loose: all.loose, both: rows[key].y[a], was: l.say(r[a]), before: r[a], others: mid === 0 ? 'about the same' : `${Math.abs(mid)}% ${mid > 0 ? 'more' : 'less'}`, ...more_ }, { ...l.beside(i), n });
    };

    /* ----- schools ----- */
    /* One of a county's districts, or the few schools of the county itself, says nothing about the schools there. */
    if (school && seat.schools.has(school) && !(pool === 'county' && (several || state === 'ca')) && (pool === 'schools' || serves(id, school))) {
      const i = seat.schools.get(school);
      const spent = rows['student.schools'] && line('student.schools', rows['student.schools'].y.length - 1), rate_ = spent?.has(i) / spent?.mid;
      if (rate_ >= 0.55 && rate_ <= 3) { ranks('student', 'schools', i); changes('student', 'schools', i, { least: 25, most: 75 }); }
      /* Three or six times as many students for each teacher are taught by mail, or a slip in the file. */
      const taught = rows['class.schools'] && rows['class.schools'].r[i]?.at(-1) / line('class.schools', rows['class.schools'].y.length - 1).mid; if (taught >= 0.35 && taught <= 1.9) ranks('class', 'schools', i);
      ranks('grad', 'schools', i, 'high'); /* Vermont's supervisory unions get this money, and most of its districts none. */
      if (rows['fed.schools'] && line('fed.schools', rows['fed.schools'].y.length - 1).mid >= 1) ranks('fed', 'schools', i, 'high low'); ranks('bus', 'schools', i, 'high');
      /* A sudden jump is most often a merger, or a school on the internet for the whole state. */
      const heads = (rows['pupils.schools']?.r[i] ?? []).filter((v) => v), jumps = heads.slice(1).map((v, k) => v / heads[k] - 1);
      if (jumps.every((j) => j <= 0.25 && j >= -0.25)) changes('pupils', 'schools', i, { least: 12, beyond: 10 });
      const r = rows['pupils.schools']?.r[i]; if (r && r[0] && r[2] && Math.abs(r[2] / r[0] - 1) < 0.03 && (!r[1] || Math.abs(r[1] / r[0] - 1) < 0.1)) { const all = moved('pupils.schools', 0, 2), mid = Math.round(all.mid); if (all.all.length > LEAST) add('pupils.mid', 0.35 + 0.6 * lot(`${id} pupils`), both(line('pupils.schools', 2), all), i, 'schools', { since: '2015', loose: all.loose, both: rows['pupils.schools'].y[0], before: r[0], years: 10, others: mid === 0 ? 'about the same' : `${Math.abs(mid)}% ${mid > 0 ? 'more' : 'less'}` }, { ...line('pupils.schools', 2).beside(i), n: all.all.length - 1 }); }
      const all = votes.get(state), mine = all?.filter((v) => v.id === school) ?? [], lost = mine.at(-1);
      if (lost && lost.yes > 50 && lost.yes < 60 && lost.day >= '2024') got.push({ name: 'votes.lost', score: 4 * KINDS['votes.lost'].weight, vote: all.indexOf(lost), i, p: 'schools', y: 'yes', f: { kind: 'votes.lost', v: lost.yes, own: `${fixed(lost.yes)} of 100`, mid: 60, middle: '60', less: 0, same: 0, more: 0, n: all.length, of: 'votes', many: '', state: x.state, name: nameOf('schools', i), hall, what, year: lost.day.slice(0, 4), from: 'Washington’s school office and Secretary of State', x: { when: month(lost.day), asked: money(lost.request), need: 60, odd: all.filter((v) => v.yes > 50 && v.yes < 60).length, all: all.length, since: all[0].day.slice(0, 4), ...(pool !== 'schools' && { sub: shorts[i], several: several ? 1 : '' }) } } });
    }
    if (pool === 'schools') return got;

    /* ----- the property tax ----- */
    const own = rows[`bill.${pool}`]?.r[me]?.at(-1) != null, billPool = own ? pool : 'county', billAt = own ? me : seat.county.get(county), top = rows[`bill.${billPool}`]?.r[billAt]?.at(-1) >= MOST;
    if (top) { const l = line(`bill.${billPool}`, rows[`bill.${billPool}`].y.length - 1), r = l.beside(billAt); const tops = l.all.filter(([, v]) => v >= MOST).length - 1, rare = Math.log2((r.n + 1) / (tops + 1)); if (l.all.length >= LEAST && own) add(rare >= 1.3 ? 'bill.top' : 'bill.topmid', rare >= 1.3 ? Math.min(7, rare) : 0.35 + 0.6 * lot(`${id} bill`), l, billAt, billPool, { tops }, r); }
    else {
      const bill = ranks('bill', billPool, billAt), off = (i, a, b) => Math.hypot((rows[`bill.${billPool}`].m?.[i]?.[a] ?? 1e9) * worth(`bill.${billPool}`, a), rows[`bill.${billPool}`].m?.[i]?.[b] ?? 1e9);
      if (own) { changes('bill', pool, me, { least: 20, most: TWICE, off: (i, a, b) => SURE * off(i, a, b) }); const r = (x.below?.[`bill.${pool}`] ?? 0) <= 0.02 * Object.keys(rows[`bill.${pool}`].r).length ? ranks('homerate', pool, me, 'high low') : undefined; if (bill && r) for (const [name, a, b] of [['smallbill', 'more', 'less'], ['bigbill', 'less', 'more']]) if (bill.r[a] >= 0.7 * bill.r.n && r.r[b] >= 0.7 * r.r.n && Math.abs(bill.r.v / bill.r.mid - 1) >= 0.2 && Math.abs(r.r.v / r.r.mid - 1) >= 0.2) add(`homerate.${name}`, 1.6 + bits(bill.r, a === 'more' ? 'low' : 'high') / 2, r.l, me, pool, { bill: bill.r.own, below: bill.r[a] === bill.r.n ? `all ${num(bill.r.n)} other` : `${Math.floor((10 * bill.r[a]) / bill.r.n)} of 10` }); }
    }
    /* Minnesota has one column for what its cities and its towns charge.
       In BY_RATES the split of a town comes from rates. Where homes, farms and shops have their own, it holds for homes alone, and in OWNED for homes that their owners live in.
       Vermont has another school rate for a rented home, and lowers the school tax by income for two thirds of the owners. In Arizona the state pays a part of the school tax of an owner.
       South Dakota names a tax by the year in which it is charged, and it is due in the next one. */
    const slip = home.money?.find((f) => f.id === 'receipt')?.receipt;
    if (slip) { const others = slip.lines.filter((l) => !(l.hall ?? (pool === 'county' && l.who === 'The county itself')) && l.cents > 0).slice(0, 2), says = others.map((l) => `${lower({ 'Community college': 'the community college', 'State school tax': 'the state school tax', ...(state === 'mn' && pool === 'county' && { 'City halls': 'cities and towns' }) }[l.name] ?? l.name)} got ${l.cents}`).join(', and '), without = [[/The state’s own tax is left off/, 'the state’s tax'], [/Fire districts aren’t on it/, 'fire districts'], [/Flood and conservancy districts aren’t on it/, 'flood districts'], [/Taxes that only parts of a county pay aren’t/, 'special districts'], [/the village’s tax comes on top/, 'a village’s tax']].filter(([re]) => re.test(slip.how ?? '')).map(([, t]) => t), rates = slip.of === 'town' && BY_RATES.has(state) ? 1 : '', owned = rates && OWNED.has(state) ? 1 : '', zero = /The table itself has a zero for/.test(slip.how ?? '') ? 1 : '', mine = slip.lines.find((l) => l.hall)?.name; /* Nashville charges all of it, with the schools, and that isn't a part. */ if (others.length) ranks('cents', pool, me, 'high low mid', { rest: says, rates, owned, out: rates && pool === 'town' ? INSIDE.get(id) ?? '' : '', income: /pay a smaller school tax by income/.test(slip.how ?? '') ? 1 : '', zero, due: state === 'sd' ? Number(slip.year) + 1 : '', without: without.join(' and '), schools: slip.estimate ? 0 : slip.lines.find((l) => l.name === 'Schools')?.cents ?? 0, about: slip.estimate ? 'about ' : '', hall: mine ?? '' }); }
    /* A tenth of the usual, or ten times as much, is a slip in a file more often than a tax. And where ten times as much is owed or spent for each
       resident, most who pay don't live there. */
    const within = (m, least = 0.1) => { const key = `${m}.${pool}`, k = newest(key, me), v = rows[key]?.r[me]?.[k], usual = v != null && line(key, k).mid; return v != null && v <= usual * 10 && v >= usual * least; };
    if (within('tax')) { ranks('tax', pool, me); changes('tax', pool, me, { least: 15, most: TWICE }); }
    const levy = levies.get(id), lv = levy && rows[`levy.${pool}`]?.r[me];
    if (lv) ranks('levy', pool, me, 'high low mid', { now: whole_k(levy[1]), was: whole_k(levy[0]), prev: String(Number(levy[2]) - 1), range: halfOf(line(`levy.${pool}`, 0).all.map(([, v]) => v)) });

    /* ----- the sales tax ----- */
    const sales = rows[`sales.${pool}`]?.r[me];
    if (sales) {
      const ys = rows[`sales.${pool}`].y, end = ys.length - 1, now = ys.findLastIndex((y, k) => y <= quarter && sales[k] != null), starts = `${ys[end].slice(0, 4)}-${String(Number(ys[end].slice(6)) * 3 - 2).padStart(2, '0')}-01`, coming = end > 0 && sales[end] != null && sales[end - 1] != null && sales[end] !== sales[end - 1] && (Date.parse(today) - Date.parse(starts)) / 864e5 <= 30, tax = (v) => `$${(Math.round(v * 100 + 1e-6) / 100).toFixed(2)}`;
      /* A rate that changes soon opens the page by itself (dollars.mjs), and nobody can call the one of today "the sales tax here". */
      if (!coming && now >= 0) {
        /* Not every state has printed the rates of the next quarter, so a rate is told for the time it was read. */
        if (line(`sales.${pool}`, now).all.length >= FEW) ranks('sales', pool, me, 'high low mid', { out: pool === 'county' ? 1 : '', cents: tax(sales[now]), at: `${['At the start of', 'In spring', 'In summer', 'At the end of'][Number(ys[now].slice(6)) - 1]} ${ys[now].slice(0, 4)}` }, now);
      }
    }

    /* ----- what the place spends, owes and pays people for ----- */
    const debt = { tx: ['bonds and similar debt', 'bonds or similar debt', 'bond debt'], mn: ['bonds and other long-term debt', 'bonds or other long-term debt', 'long-term debt'], nj: ['net debt', 'net debt', 'net debt'] }[state] ?? ['debt', 'debt', 'debt'], owes = { owed: debt[0], nothing: debt[1], brief: debt[2] };
    const small = within('owe', 0); ranks('owe', pool, me, !small || rows[`owe.${pool}`]?.r[me]?.at(-1) === 0 ? '' : 'high low mid', owes); if (rows[`owe.${pool}`]?.r[me]?.at(-1) === 0) { const l = line(`owe.${pool}`, rows[`owe.${pool}`].y.length - 1); if (l.all.length >= LEAST) add('owe.none', Math.max(1.4, Math.log2((l.all.length) / (l.beside(me).same + 1))), l, me, pool, owes); } else if (small) changes('owe', pool, me, { least: 25, most: TWICE, more_: owes });
    if (within('plan')) ranks('plan', pool, me); if (within('spend')) ranks('spend', pool, me, 'high low mid', { bare: rows[`spend.${pool}`]?.bare ? 1 : '' }); ranks('police', pool, me, 'high low mid', { officers: rows[`police.${pool}`]?.officers ? 1 : '' }); if (!DOUBTED.has(`${id}|${rows[`jobs.${pool}`]?.y[newest(`jobs.${pool}`, me)]}-03`)) ranks('jobs', pool, me);
    const staff = last(N.full.get(id)), at_ = staff ? rows[`staff.${pool}`]?.y.indexOf(staff[0].slice(0, 4)) ?? -1 : -1, some = staff && !FILLED.part.has(`${id}|${staff[0]}`), sure = at_ >= 0 && rows[`staff.${pool}`].r[me]?.[at_] != null && (some || staff[1] > 0);
    if (sure && staff[1] <= 1) { const l = line(`staff.${pool}`, at_), r = l.beside(me), part = some ? N.part.get(id)?.get(staff[0]) ?? 0 : 0, rare = Math.log2((r.n + 1) / (r.same + 1)); if (l.all.length >= LEAST && rare >= (staff[1] ? 2 : 0.9) && l.mid !== staff[1]) { add(staff[1] ? 'staff.one' : 'staff.none', Math.min(4, rare + 0.4), l, me, pool, { part }, r); } }
    else if (sure) { const l = line(`staff.${pool}`, at_); if (l.all.length >= LEAST) { add('staff.some', 0.35 + 0.6 * lot(`${id} staff`), l, me, pool, { part: some ? N.part.get(id)?.get(staff[0]) ?? 0 : 0 }); } }

    /* ----- what the police count ----- */
    /* A kind of crime that nearly vanishes is most often counted in another way than before.
       When everything falls by more than this, or by a little less and far below everybody else, the police have probably stopped reporting some of it. */
    const thefts = rows[`theft.${pool}`]?.r[me], tys = rows[`theft.${pool}`]?.y, left_ = thefts?.[tys.indexOf('2022')] > 0 ? thefts[tys.indexOf('2025')] / thefts[tys.indexOf('2022')] : 0, whole_ = left_ >= 0.3 && !(left_ < 0.45 && thefts[tys.indexOf('2025')] < 0.45 * line(`theft.${pool}`, tys.indexOf('2025')).mid);
    for (const m of ['theft', 'violent', 'cars', 'burglary']) {
      const r = rows[`${m}.${pool}`]?.r[me], ys = rows[`${m}.${pool}`]?.y, a = ys?.indexOf('2022'), b = ys?.indexOf('2025');
      if (!r || r[a] == null || r[b] == null) continue;
      const was = count(m, id, '2022'), now = count(m, id, '2025'), l = line(`${m}.${pool}`, b), change = Math.round(100 * (now / was - 1)), sure = Math.abs(now - was) > 2.5 * Math.sqrt(now + was);
      if (l.all.length < LEAST) continue;
      if (sure && change <= -20 && was >= 20 && whole_ && !(change <= -85 && was >= 30)) { const all = moved(`${m}.${pool}`, a, b), n = all.all.length - 1, more_ = all.all.filter(([, v]) => v > all.at.get(me)).length; add(`${m}.down`, Math.min(5, 1.6 * Math.log2(Math.min(8, r[a] / Math.max(r[b], r[a] / 8)))) * (more_ >= 0.5 * n ? 1 : 0.6), l, me, pool, { change, years: 3, since: '2022', was: l.say(r[a]), count: now, before: was, ratio: r[b] / r[a] }); }
      if (m === 'theft') { const trend = !sure ? 'about as many as in 2022' : now < was ? `${Math.round(100 * (1 - now / was))}% fewer than in 2022` : `${Math.round(100 * (now / was - 1))}% more than in 2022`, /* The words of /ask, which knows all four years. */ lowest = sure && now < was && /^The lowest in four years\./.test(home.a?.find((l) => l[0] === 'property-crime')?.[1] ?? '') ? 1 : ''; if (r[b] >= 0.15 * l.mid) ranks('theft', pool, me, 'high low', { count: num(now), trend, lowest }); }
    }
    for (const m of ['violent-few', 'theft-few']) {
      const r = rows[`${m}.${pool}`]?.r[me], b = rows[`${m}.${pool}`]?.y.indexOf('2025');
      if (r?.[b] !== 0) continue;
      const l = line(`${m}.${pool}`, b), at = l.beside(me), t = rows[`theft-few.${pool}`]?.r[me]?.[rows[`theft-few.${pool}`].y.indexOf('2025')];
      if (l.all.length >= LEAST) add(`${m}.none`, Math.max(1.35, Math.log2((at.n + 1) / (at.same + 1))), l, me, pool, { also: at.same, thefts: !t ? 'no theft or break-in' : t === 1 ? 'one theft or break-in' : `${num(t)} thefts and break-ins` }, at);
    }

    /* ----- water ----- */
    /** Only when the dated records add up to the count. */
    const listed = (place, all, open_) => { const at = LISTED.get(place); return at?.all === all && at.open === open_ && at.open + at.resolved + at.archived === all ? { known: 1, resolved: at.resolved, archived: at.archived } : { known: '', resolved: 0, archived: 0 }; };
    const w = rows[`water.${pool}`]?.r[me]?.at(-1);
    if (w != null) { const l = line(`water.${pool}`, rows[`water.${pool}`].y.length - 1), r = l.beside(me), is = last(N.open.get(id))?.[1] ?? 0, none = l.all.filter(([, v]) => v === 0).length; if (l.all.length >= LEAST) { if (w > 0) (is > 0 || r.less >= 0.65 * r.n) && add(is > 0 ? 'water.open' : 'water.broken', Math.max(1.4, bits(r, 'high')), l, me, pool, { open: is, none, ...listed(id, w, is) }, r); else if (last(N.missed.get(id))?.[1] === 0) add('water.clean', 0.35 + 0.6 * lot(`${id} water`), l, me, pool, {}, r); } }

    /* ----- voting ----- */
    { const r = ranks('vote', pool, me, 'high', { active: rows[`vote.${pool}`]?.active ? 1 : '' }); if (r && r.side === 'mid' && r.r.less >= 0.3 * r.r.n && r.l.rows.y[r.k] === '2024') add('vote.mid', 0.35 + 0.6 * lot(`${id} vote`), r.l, me, pool, { active: rows[`vote.${pool}`]?.active ? 1 : '', near: r.near }, r.r); }
    const at = pool === 'county' ? me : seat.county.get(county);
    if (at !== undefined) {
      ranks('turnout', 'county', at, 'high'); ranks('bodies', 'county', at, 'high mid');
      const ways = ['polls', 'early', 'mail'].map((m) => [m, rows[`${m}.county`]?.r[at]?.at(-1) ?? 0]).sort((a, b) => b[1] - a[1]), [way, v] = ways[0];
      if (v >= 50) { const r = ranks(way, 'county', at, 'high'); if (r?.side !== 'high' && r?.l.all.length >= LEAST) add('ways.mid', 0.3 + 0.5 * lot(`${id} way`), r.l, at, 'county', { way: { polls: 'on election day', early: 'early, in person', mail: 'by mail' }[way] }, r.r); }
    }
    return got;
  }

  /** Who decides this, and when they meet next, where we keep their calendar. Where we read only their agendas, a sooner meeting may have none yet, so none is called the next one. */
  function whoIs(c, id) {
    const m = c.name.split('.')[0], { kind, county } = places.get(id), pool = KIND[kind], home = lines.get(id), me = seat[pool].get(id), topic = KINDS[c.name].topic;
    if (APART.has(id) && topic === 'safety') return undefined;
    /* The registry leaves the county empty for a city that lies in none, and for one that is its county, too. */
    const alone = pool === 'county' ? false : !county, levies = ['tax', 'cents', 'levy'].some((k) => rows[`${k}.${pool}`]?.r[me]?.some((v) => v !== null && (k === 'levy' || v > 0)));
    const school = pool === 'schools' ? id : home.s ?? (seat.schools.has(id) ? id : undefined), system = school && !school.includes('/schools/') ? school : undefined;
    const runs = system ? (system === id ? 'itself' : places.get(system).kind === 'county' ? 'county' : 'other') : !school && state in table.schools ? (alone ? 'itself' : ['nc', 'md', 'va', 'tn'].includes(state) ? 'county' : 'other') : '';
    const meets = OWN.has(m) && !c.theirs && councilOf(id)?.facts;
    const joint = !!system && (SHARED.has(system) || system in table.school_joint || (state === 'tn' && places.get(system).kind !== 'county' && !!places.get(system).county));
    const say = whoDecides({ kind: c.name, state, joint, epa: EPA.has(id), pool, what: c.f.what, county: c.theirs, alone, levies, runs, runner: system ? WHAT[lines.get(system)?.does] ?? places.get(system).kind : 'county', part: /^sales\.(?:up|down)$/.test(c.name) ? WHOLE.has(state) ? 'county' : TOTALS.has(state) ? 'unsaid' : undefined : undefined, ...(/^sales\.(?:up|down)$/.test(c.name) && !c.theirs && { added: whoAdded(id, c.y) }), ...(meets && { council: meets.who }) });
    if (!say) return undefined;
    const next = meets?.next?.map((n) => ({ ...n, begins: begins(n.date, n.at, meets.zone) })).find((n) => Date.parse(n.begins) > (process.env.TODAY ? Date.parse(`${today}T12:00:00Z`) : Date.now()));
    return { say, ...(next && { next: `${say.startsWith(upper(meets.who)) ? 'It' : upper(meets.who)} meets ${meets.agendas ? '' : 'next '}on ${new Date(`${next.date}T12:00:00Z`).toLocaleDateString('en-US', { weekday: 'long', month: 'long', day: 'numeric', year: 'numeric', timeZone: 'UTC' })}${next.at ? `, at ${next.at}` : ''}.`, until: next.begins }) };
  }

  /** The rule: the furthest out first, one of each subject, and never first what only shows a place worse than others. Ordinary things fill up to three. */
  function pick(id, home) {
    const opens = (c) => { const m = c.name.split('.')[0]; return KINDS[c.name].later ? -1 : c.f.year < '2020' ? 0.01 : KINDS[c.name].plain ? (c.theirs || c.p === 'schools' && pool !== 'schools' ? 0.2 : c.f.x.off ? 0.3 : PLAIN[m] ?? 0.3) + c.score / 1000 : c.score * (OPENS[m] ?? 1) * (c.theirs ? 0.5 : 1); }, pool = KIND[places.get(id).kind];
    const all = candidates(id, home).sort((a, b) => b.score - a.score), list = [], used = new Set(), free = (c) => !used.has(KINDS[c.name].topic) && !(KINDS[c.name].hard && list.some((o) => KINDS[o.name].hard)), take = (c) => { list.push(c); used.add(KINDS[c.name].topic); };
    /* What takes more than a phone's first screen stands further down. A district's page has another top. */
    const first = all.filter((c) => opens(c) >= 0).sort((a, b) => opens(b) - opens(a)).find((c) => say(c, id) && (pool === 'schools' || fits(c, id)));
    if (!first) return [];
    take(first);
    for (const c of all) if (!KINDS[c.name].plain && list.length < 4 && free(c) && say(c, id)) take(c);
    const plain = all.filter((c) => KINDS[c.name].plain);
    for (const c of plain) if (list.length < 3 && free(c) && say(c, id)) take(c);
    /* The first has the picture, and that names a few neighbors. */
    if (first.vote === undefined) first.scene.near = named(first.p, first.i, first.l).filter((j) => j !== first.w);
    return list.map((c) => c.scene);
  }
  /** How many words a phone shows before somebody moves the page, if it opens with this: the name and where it lies, the sentences, who decides, what the lights are, and 14 of the page's own. */
  const words_ = (t) => t.replaceAll('**', '').trim().split(/\s+/).filter(Boolean).length;
  function fits(c, id) {
    const pool = KIND[places.get(id).kind], [, name, , at] = x.places[pool][seat[pool].get(id)], { head, line, then, who, from, when, more } = c.scene, group = c.p ? noun[c.p] : '', around = 14 + words_(name) + (at >= 0 ? 1 + words_(x.places.county[at][1]) : 0) + (c.name.startsWith('water') ? 0 : words_(`${who?.say ?? ''} ${who?.next ?? ''}`)) + words_(`Each light is one of 1 ${c.vote === undefined ? `${group} counted` : 'votes on borrowing for schools'} in ${x.state}. ${from}, ${when}. Send this${more?.includes('/') ? ' Explore' : ''}`);
    return [[head, line], ...(then ? [then] : [])].every(([h, l]) => around + words_(h) + words_(l.split(/(?<=\.) (?=[A-Z{*$\d])/).filter((t, i) => !i || !inPicture(t)).join(' ')) <= SCREEN);
  }
  /** Its words. A kind that has none that fit isn't told, and is counted. */
  function say(c, id) {
    const kind = KINDS[c.name];
    const about = c.f.x.about ?? '', f = about ? { ...c.f, own: `${about}${c.f.own}` } : c.f, head = headOf(kind, f, hash(`${id} ${c.name}`)); f.x.told = head?.[0].replaceAll('**', '').split(/[^\d.,%$]+/).map((t) => t.replace(/[.,]+$/, '')).includes(f.own.replace(/^about /, '')) || (/[a-z]/.test(f.own) && head?.[0].includes(f.own)) ? 1 : ''; f.x.runs = /ran on/.test(head?.[0]) ? 1 : ''; f.x.head = head?.[0] ?? '';
    if (!head) { unsaid.set(c.name, (unsaid.get(c.name) ?? 0) + 1); return false; }
    const who = whoIs(c, id), gone = lines.get(id).none.filter((x) => HERE[c.name.split('.')[0]]?.includes(x));
    const m = M[c.name.startsWith('ways') ? c.l.id : c.name.split('.')[0]], id_ = c.vote === undefined ? c.l.id : 'yes', key = m?.key ?? '~school-spending', few = m?.key.endsWith('crimes'), held = few ? heldBy(x, { id, name: '', pool: KIND[places.get(id).kind], s: lines.get(id).s, c: lines.get(id).c }).some((q) => q.id === KEYS[key]) : key && x.rows[`${KEYS[key.replace('~', '')]}.${key.includes('school') || key.includes('teacher') || key.includes('grad') ? 'schools' : c.p}`]?.r[c.i];
    const { date } = f.x, then = kind.then && date && [headOf(kind, f, head[1], kind.then[0])[0], kind.then[1](f)], gone_ = then && date <= today, line_ = (gone_ ? then[1] : kind.line(f)).trim();
    c.scene = { kind: c.name, ...(kind.plain && f.x.near && { plain: 1 }), head: gone_ ? then[0] : head[0], line: line_, set: c.vote === undefined ? [extra[`${id_}.${c.p}`] ? `scenes/numbers/${state}` : `explore/${state}`, `${id_}.${c.p}`, c.y] : [`scenes/numbers/${state}-votes`, 'yes', 'yes'], ...(f.x.both && { since: f.x.both }), me: c.vote ?? c.i, ...(c.w !== undefined && line_.includes('{W}') && { w: c.w }), own: c.f.v < 0 && c.l?.id === 'levy' ? `${fixed(-c.f.v)}%` : c.f.v === 0 ? c.f.own.replace('.00', '') : c.f.own, unit: c.f.v < 0 && c.l?.id === 'levy' ? 'less than a year before' : c.f.x.active ? 'of active registered voters' : m?.unit ?? 'said yes', ...source(id_, c.f.from, c.y), ...(held && { more: key.startsWith('~') ? key.slice(1) : `${key}/${/\.(?:up|down)$/.test(c.name) && f.x.since && !c.name.startsWith('sales') ? `since-${String(f.x.since).toLowerCase()}` : `in-${c.y.toLowerCase()}`}/${few ? 'its-size' : slug(x.state)}` }), ...(m?.ask && (lines.get(id).a?.some((a) => a[0] === m.ask) || c.p !== KIND[places.get(id).kind] ? { ask: m.ask } : {})), ...(gone.length && { fills: gone }), ...(who && { who }), ...(then && !gone_ && { day: date, then }) };
    c.form = head[1];
    return true;
  }
  const made = new Map(), unsaid = new Map();
  for (const [id, home] of lines) if (places.has(id)) { const list = pick(id, home); if (list.length) made.set(id, list); }
  return { made, unsaid };
}
/** What an answer could be missing, and a scene has. */
const HERE = { plan: ['budget'], owe: ['debt'], spend: ['spending'], build: ['building'], cents: ['property-tax', 'receipt'], tax: ['property-tax'], levy: ['property-tax'], votes: ['results'], staff: ['staff'], jobs: ['staff'], theft: ['property-crime'], violent: ['crime'], 'theft-few': ['property-crime'], 'violent-few': ['crime'], cars: ['vehicle-theft'], water: ['water'] };
/** The moment a meeting begins, on the clock of its place: "2027-01-04T19:00:00-05:00". Without an hour, the day begins it. */
function begins(date, at, zone) {
  const [, h, min = '00', half] = /^(\d+)(?::(\d\d))? (am|pm)$/.exec(at ?? '') ?? [, '12', '00', 'am'], clock = `${String((Number(h) % 12) + (half === 'pm' ? 12 : 0)).padStart(2, '0')}:${min}:00`;
  const off = new Intl.DateTimeFormat('en-US', { timeZone: zone, timeZoneName: 'longOffset' }).formatToParts(new Date(`${date}T12:00:00Z`)).find((p) => p.type === 'timeZoneName').value.replace('GMT', '');
  return `${date}T${clock}${off || 'Z'}`;
}
/** What stands under a sentence: who counted, and for when. A bill comes from a survey of five years, and the EPA's list has five. */
function source(id, from, y) {
  const month = { staff: 'March', jobs: 'March', police: 'March', water: 'September', bodies: 'June', vote: 'November', turnout: 'November', polls: 'November', early: 'November', mail: 'November' }[id];
  return id === 'bill' || id === 'homerate' ? { from: 'Census Bureau survey', when: `${Number(y) - 4} to ${y}` } : { from, when: month && /^\d{4}$/.test(y) && !(id === 'police' && from !== CENSUS) ? `${month} ${y}` : y };
}
/** States whose list of sales taxes prints one rate for a whole county, and those that print only what all parts come to. Nebraska's list has the city's own part. */
const WHOLE = new Set(['fl', 'ga', 'nc', 'oh']), TOTALS = new Set(['ca', 'il', 'ks', 'mn', 'mo', 'sc', 'tx', 'ut', 'wa']);
/** What the council of the place itself decides. */
const OWN = new Set(['bill', 'homerate', 'cents', 'tax', 'levy', 'police', 'theft', 'violent', 'cars', 'burglary', 'theft-few', 'violent-few', 'staff', 'jobs', 'owe', 'plan', 'spend', 'build']);
const KEYS = { 'tax-bill': 'bill', 'property-tax': 'tax', 'sales-tax': 'sales', 'school-spending': 'student', 'students-per-teacher': 'class', graduation: 'grad', police: 'police', 'public-jobs': 'jobs', 'property-crime': 'theft', 'violent-crime': 'violent', 'property-crimes': 'theft-few', 'violent-crimes': 'violent-few', debt: 'owe', 'yearly-budget': 'plan', 'city-spending': 'spend', water: 'water', voters: 'vote' };
const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'], month = (day) => `${MONTHS[Number(day.slice(5, 7)) - 1]} ${day.slice(0, 4)}`;
const lower = (t) => (/County|Parish/.test(t) ? t : t[0].toLowerCase() + t.slice(1)), slug = (t) => t.toLowerCase().replace(/[^a-z0-9]+/g, '-');

/** What one place may take. The fourth thing goes when it takes more. */
const MOST_BYTES = 2048;
if (process.send) { process.on('message', (state) => process.send(one_(state))); process.send(null); await new Promise((done) => process.once('disconnect', done)); process.exit(0); }
for (const dir of [out, more]) { mkdirSync(dir, { recursive: true }); for (const old of readdirSync(dir)) rmSync(join(dir, old), { recursive: true }); }
const states = readdirSync(from).filter((f) => /^\w\w\.json$/.test(f)).map((f) => f.slice(0, 2)).filter((s) => !only || only.includes(s)).sort();
const left = states.toSorted((a, b) => statSync(join(from, `${b}.json`)).size - statSync(join(from, `${a}.json`)).size), made = [];
await Promise.all(Array.from({ length: Math.min(4, availableParallelism(), states.length) }, () => new Promise((done, fail) => { const child = fork(import.meta.filename, process.argv.slice(2), { stdio: 'inherit' }); child.on('message', (m) => { if (m) made.push(m); const next = left.shift(); if (next) child.send(next); else child.disconnect(); }); child.once('exit', (code) => (code ? fail(new Error('Some openings could not be worked out.')) : done())); })));
function one_(state) {
  let total = 0, shown = 0; const sizes = [], extraSizes = [];
  const x = JSON.parse(readFileSync(join(from, `${state}.json`), 'utf8'));
  if (x.v !== FORMAT) throw new Error(`The explorer's numbers for ${state} are in another shape. Run explore.mjs first.`);
  clean(state, x);
  const lines = read(state), extra = extras(state, x, lines), { made, unsaid } = scenesOf(state, x, extra, lines);
  const write = (name, data) => { const text = JSON.stringify(data); writeFileSync(join(more, name), text); extraSizes.push(text.length); };
  write(`${state}.json`, { v: SCENES, rows: extra });
  if (votes.has(state)) write(`${state}-votes.json`, { v: SCENES, places: votes.get(state).map((v) => [v.id.slice(3), x.places.schools.find((p) => `${state}/${p[0]}` === v.id)?.[1] ?? v.id.split('/').at(-1), v.day, v.request]), rows: { yes: { y: ['yes'], by: 'Washington’s school office and Secretary of State', r: Object.fromEntries(votes.get(state).map((v, i) => [i, [Math.round(v.yes * 10) / 10]])) } } });
  const files = new Map();
  for (const [id, list] of made) {
    const name = homeFile(id).split('/').at(-1), { said, places } = files.get(name) ?? files.set(name, { said: [], places: {} }).get(name), one = (text) => { const at = said.indexOf(text); return at < 0 ? said.push(text) - 1 : at; };
    const packed = list.map((c) => ({ ...c, unit: one(c.unit), from: one(c.from), ...(c.who && { who: { ...c.who, say: one(c.who.say) } }) }));
    if (packed.length > 3 && Buffer.byteLength(JSON.stringify(packed)) > MOST_BYTES) packed.pop();
    places[id] = packed; total++; shown += packed.length; sizes.push(Buffer.byteLength(JSON.stringify(packed)));
  }
  mkdirSync(join(out, state), { recursive: true });
  for (const [name, file] of files) writeFileSync(join(out, state, name), JSON.stringify({ v: SCENES, ...file }));
  return { total, shown, sizes, extraSizes, unsaid: [...unsaid] };
}
const total = made.reduce((a, m) => a + m.total, 0), shown = made.reduce((a, m) => a + m.shown, 0), unsaid = made.flatMap((m) => m.unsaid).reduce((all, [k, n]) => all.set(k, (all.get(k) ?? 0) + n), new Map()), sizes = made.flatMap((m) => m.sizes), extraSizes = made.flatMap((m) => m.extraSizes);
writeFileSync(join(out, 'made'), mark);
sizes.sort((a, b) => a - b); const sum = (a) => a.reduce((p, q) => p + q, 0), files = readdirSync(out, { recursive: true }).filter((f) => /^\w\w\//.test(f));
console.log(`Wrote the openings of ${num(total)} places, ${num(shown)} scenes: ${num(files.length)} files, ${(sum(sizes) / 1e6).toFixed(1)} MB. A place takes ${(sizes[sizes.length >> 1] / 1e3).toFixed(1)} KB, the largest ${(sizes.at(-1) / 1e3).toFixed(1)} KB. The numbers that the explorer doesn't have take ${(sum(extraSizes) / 1e6).toFixed(1)} MB, the largest file ${(Math.max(...extraSizes) / 1e3).toFixed(0)} KB. ${((performance.now() - started) / 1000).toFixed(0)} seconds.`);
if (unsaid.size) console.log(`No sentence that fits on a phone, so something else is told: ${[...unsaid].sort((a, b) => b[1] - a[1]).map(([k, n]) => `${k} ${num(n)}`).join(', ')}.`);
