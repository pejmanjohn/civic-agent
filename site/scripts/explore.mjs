/* Writes the numbers behind the explorer on every place's page: one file for each state with all of its places, .astro/homes/explore/<state>.json, and
   files of about 200 places of nearly the same size from the whole country, for places that have too few like them at home. The same numbers as /ask
   has, from the same offices and divided by the same residents, and scripts/check-explore.mjs holds each of them against it. Runs after homes.mjs, whose
   answers say which district and which county belong to a place, and which numbers are too far from the usual to stand on a page.
   node scripts/explore.mjs [folder]      ONLY=wa,mo node scripts/explore.mjs   only these states */
import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, readdirSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { fixed } from '../src/country/amounts.ts';
import { trust } from '../src/country/checked.ts';
import { CLASS, FORMAT, MEASURES, MOST, PUPILS, when } from '../src/country/explore.ts';
import { called, plainName } from '../src/country/words.ts';
import { cutSays, cutYear } from '../../mcp/src/months.ts';
import { policeCount, served } from '../../mcp/src/parish.ts';
import { runsFew } from '../../mcp/src/book.ts';
import { sharesStudents } from '../../mcp/src/subjects.ts';
import { spoken } from '../../mcp/src/systems.ts';
import { begins, changes, comparable } from './since.mjs';

const here = import.meta.dirname, root = resolve(here, '../..'), build = resolve(process.env.HOMES_BUILD ?? join(root, 'build')), homes = resolve(process.argv[2] ?? join(here, '../.astro/homes')), out = join(homes, 'explore'), only = process.env.ONLY?.split(',');
const file = (name) => join(build, `${name}.db`), open = (name) => new DatabaseSync(file(name), { readOnly: true });
if (!existsSync(file('us')) || !existsSync(join(homes, 'made'))) { console.log('No numbers here, so the pages of towns have no explorer.'); process.exit(0); }
const code = ['site/scripts/explore.mjs', 'site/scripts/since.mjs', 'mcp/src/counted.ts', 'mcp/src/also.ts', 'mcp/src/months.ts', 'registry/crime-months.json', 'registry/changes.csv', 'site/src/country/explore.ts', 'site/src/country/amounts.ts', 'site/src/country/checked.ts', 'mcp/src/book.ts', 'mcp/src/subjects.ts', 'mcp/src/systems.ts', 'registry/system-names.json', 'registry/spending-checked.json', 'registry/rulers.json', 'registry/evidence/teachers-doubted.tsv', 'registry/evidence/bills-below-200.tsv', 'registry/evidence/crime-months.tsv'];
const mark = createHash('sha256').update(`${readFileSync(join(homes, 'made'))} ${only ?? ''}`).update(code.map((f) => readFileSync(join(root, f))).join()).digest('hex');
if (existsSync(join(out, 'made')) && readFileSync(join(out, 'made'), 'utf8') === mark) { console.log('The numbers of the explorer are here already.'); process.exit(0); }

const from = performance.now(), us = open('us'), KINDS = "('city','town','county','school')";
/** Rates are only for places where one more or less doesn't change them a lot. */
const PEOPLE = 2500;
const places = new Map(us.prepare(`SELECT pk, id, name, kind, state, county, population, function AS does FROM places WHERE active = 1 AND kind IN ${KINDS}`).all().map((p) => [p.pk, p])), pkOf = new Map([...places.values()].map((p) => [p.id, p.pk]));
/** School systems with far more teachers than their schools together, or with many students who learn online. The openings count without them (scenes.mjs), so the lights beside a sentence do, too. */
const LOW = readFileSync(join(root, 'registry/evidence/bills-below-200.tsv'), 'utf8').trim().split('\n').slice(1), KIND_OF = new Map([...places.values()].map((p) => [p.id, p.kind]));
/** The FBI's count of a year lacks a month, or somebody else counted far more (registry/crime_months.py). */
const SHORT = new Set(readFileSync(join(root, 'registry/evidence/crime-months.tsv'), 'utf8').trim().split('\n').slice(1).map((l) => l.split('\t').slice(0, 2).join('|')));
const DOUBTED = new Set(readFileSync(join(root, 'registry/evidence/teachers-doubted.tsv'), 'utf8').trim().split('\n').slice(1).map((l) => l.split('\t').at(-1)).filter(Boolean));
const publisher = (db, id) => plainName(db.prepare('SELECT publisher FROM sources WHERE id = ?').get(id)?.publisher ?? '').replace(/^National Center for Education Statistics$/, 'U.S. Department of Education');

/** pk -> period -> [value, status, the day it goes to], of one number of the country. */
function national(measure, category = '') {
  const got = new Map(), pk = us.prepare('SELECT pk FROM measures WHERE id = ?').get(`us/${measure}`)?.pk;
  if (!pk) throw new Error(`There is no number called us/${measure}.`);
  for (const { place, period, value, status, through } of us.prepare('SELECT f.place, f.period, f.value, f.status, f.through FROM figures f WHERE f.measure = ? AND f.category = ?').iterate(pk, category)) if (places.has(place)) (got.get(place) ?? got.set(place, new Map()).get(place)).set(period, [value, status, through]);
  return got;
}
const cpi = new Map(us.prepare("SELECT f.period, f.value FROM figures f JOIN measures m ON m.pk = f.measure WHERE m.id = 'us/about-inflation/cpi_us'").all().map((f) => [f.period, f.value])), dollar = (y) => cpi.get(y) ?? cpi.get(`FY${y}`) ?? cpi.get(`FY${y.slice(0, 4)}`);
const N = {
  people: national('about-population/population'), students: national('services-schools/students'), bill: national('about-people-and-homes/property_tax'), top: national('about-people-and-homes/property_tax_limit', 'At least'), margin: national('about-people-and-homes/margin_usd', 'Typical yearly property tax bill'),
  violent: national('results-crime/police_violent'), theft: national('results-crime/police_property'), jobs: national('services-government-jobs/full_time'), police: national('services-government-jobs/employees', 'Police'), guessed: national('services-government-jobs/estimated_share', 'Employees'),
  water: national('results-drinking-water/health_violations'), voted: national('elections-run/voted'), active: national('elections-run/registered_active'), listed: national('elections-run/registered'), class: national('services-schools/students_per_teacher'), student: national('spending-schools/current'), spend: national('spending-governments/spending'),
};
/** A county or a city can have its schools under a name of their own, and some counties have two or three systems. The largest has the place's page, as in its answers, and is called by
    its name. The others stand in the line like everybody else, and have no page. */
const system = new Map(), SLUG = (s) => s.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
{
  const under = (measure) => { const got = new Map(); for (const { place, category, period, value, status, through } of us.prepare("SELECT f.place, f.category, f.period, f.value, f.status, f.through FROM figures f WHERE f.measure = (SELECT pk FROM measures WHERE id = ?) AND f.category != '' ORDER BY f.period").iterate(`us/${measure}`)) { const all = got.get(place) ?? got.set(place, new Map()).get(place); (all.get(category) ?? all.set(category, new Map()).get(category)).set(period, [value, status, through]); } return got; };
  const all = { students: under('services-schools/students'), class: under('services-schools/students_per_teacher'), student: under('spending-schools/current') };
  for (const [pk, systems] of all.students) {
    const p = places.get(pk);
    if (!p || N.students.has(pk)) continue;
    const list = [...systems].map(([name, rows]) => [name, [...rows.values()].at(-1)[0]]).sort(([, a], [, b]) => b - a);
    if (runsFew(p.kind, list.reduce((n, [, x]) => n + x, 0), p.population)) continue;
    for (const [n, [name]] of list.entries()) {
      const here = pk + n * 1e9, called_ = spoken(name);
      if (n) places.set(here, { pk: here, id: `${p.id}/${SLUG(called_)}`, name: called_, kind: 'school', state: p.state, county: p.id, population: 0, does: '' }); else system.set(pk, called_);
      for (const k of Object.keys(all)) { const rows = all[k].get(pk)?.get(name); if (rows) N[k].set(here, rows); }
    }
  }
}
/** What a note says against a number, by place, measure, category and year. */
const against = new Map();
for (const n of us.prepare("SELECT n.place, m.id, n.category, n.period, n.kind, n.note FROM notes n JOIN measures m ON m.pk = n.measure WHERE n.kind IN ('likely_error', 'contradicts') OR (n.kind = 'context' AND m.id LIKE 'us/results-crime/police_%') OR (n.kind = 'restated' AND m.id = 'us/about-population/population')").iterate()) against.set([n.place, n.id, n.category, n.period, n.kind].join('|'), n.note);
/* A year of crimes that the FBI's file has only in part stands beside nobody (mcp/src/months.ts). */
for (const [k, measure] of [['violent', 'results-crime/police_violent'], ['theft', 'results-crime/police_property']]) for (const [pk, years] of N[k]) for (const [y, [v]] of years) { const cut = cutYear(places.get(pk).id, measure, y, v); if (cut) against.set([pk, `us/${measure}`, '', y, 'likely_error'].join('|'), cutSays(cut, places.get(pk).name)); }
const noted = (pk, measure, period, kind, category = '') => against.get([pk, `us/${measure}`, category, period, kind].join('|'));

/** The year whose residents a number is divided by: the one it ends in, or the one before when it ends in the first months. */
const yearOf = (period, through) => { const end = /^\d{4}-\d\d/.test(through ?? '') ? through : `${period.replace('FY', '').slice(0, 4)}-12-31`; return Number(end.slice(0, 4)) - Number(Number(end.slice(5, 7)) < 6); };
/** Residents of that same year. Only for a year after the newest count that count stands in, for two years at most, and nothing is ever read off between two counts. */
function residents(counts, year, pk) {
  const all = counts?.get(pk), v = all?.get(String(year))?.[0], last = all && Math.max(...[...all.keys()].map(Number)), used = v !== undefined ? year : last < year && year - last <= 2 ? last : undefined, n = used && all.get(String(used))[0];
  return n >= 50 && !noted(pk, 'about-population/population', String(used), 'restated') ? n : undefined;
}
const money = (n) => (n >= 10 ? Number(fixed(n).replaceAll(',', '')) : Number(n.toFixed(2))), rate = (n) => Number(n.toFixed(3));

/** The rows of one state, by the name of the number: pk -> year -> value. */
class Table {
  rows = new Map(); by = new Map(); counts = new Map();
  /** A rate, with how many there were. */
  rate(id, by, pk, year, count, people) { if (!(people >= PEOPLE)) return; this.put(id, by, pk, year, rate((1000 * count) / people)); const m = this.counts.get(id) ?? this.counts.set(id, new Map()).get(id); (m.get(pk) ?? m.set(pk, new Map()).get(pk)).set(year, count); }
  put(id, by, pk, year, value) { if (value === undefined || value === null || !Number.isFinite(value) || value < 0) return; const m = this.rows.get(id) ?? this.rows.set(id, new Map()).get(id), r = m.get(pk) ?? m.set(pk, new Map()).get(pk); r.set(year, value); this.by.set(id, by); }
  drop(id, pk) { this.rows.get(id)?.delete(pk); }
}
const BY = Object.fromEntries(Object.entries({ census: 'us/about-people-and-homes', fbi: 'us/results-crime', epa: 'us/results-drinking-water', votes: 'us/elections-run', schools: 'us/services-schools' }).map(([k, id]) => [k, publisher(us, id)]));
/** Washington's sheriffs, cities and schools have their own files, which stand in for the country's in every answer. */
const OWN = { student: { wa: ['spending-schools/school_spending_per_student'] }, grad: { wa: ['results-schools/student_graduation'], tx: ['results/graduation'], ca: ['results-schools/graduation_no_charters'], ia: ['results-schools/graduation'], la: ['results-schools/graduation'], nm: ['results-schools/graduation'], ok: ['results-schools/graduation'], pa: ['results-schools/graduation'] }, tax: { ny: ['taxes/levy'], in: ['taxes/levy'], il: ['taxes/billed'], wa: ['taxes-property/property_tax_own_levy'], wi: ['spending/took_in', 'Property taxes'], ri: ['spending/received', 'Property tax'], nj: ['budget/levy'], ct: ['taxes-who-gets-it/levied', 'City or town, which runs the schools'] }, spend: { wa: ['spending-cities-and-counties/sao_spending'] }, plan: { nj: ['budget/approved'] }, owe: { tx: ['taxes-debt/owed'], nj: ['budget/debt'], mn: ['spending-cities/bonds', '', 'spending-cities/other_debt'] }, debt: { wa: ['spending-cities-and-counties/sao_debt_load'] }, police: { wa: ['results-crime/police_officers'] } };
const SELF = new Set(['city', 'town', 'county']);
/** How many were in the class that graduated, where the state says it, and the states that hide the rate of a small class themselves. */
const SIZE = { tx: 'results/class', ia: 'results-schools/class', nm: 'results-schools/class', pa: 'results-schools/class' }, HIDDEN = new Set(['ca', 'wa']);

/** Whether everybody registered is the base for a state's votes: its counties keep their lists of active voters in different ways. */
function uneven(pks) {
  const parts = pks.map((pk) => [N.active.get(pk)?.get('2024')?.[0], N.listed.get(pk)?.get('2024')?.[0]]).filter(([a, b]) => a && b).map(([a, b]) => a / b), mean = parts.reduce((a, b) => a + b, 0) / parts.length;
  return parts.length < 4 || Math.sqrt(parts.reduce((s, x) => s + (x - mean) ** 2, 0) / parts.length) > 0.05;
}
/** What somebody counted. The Census Bureau fills in the rest itself, and an estimate stands beside nobody. `ask` says which years /ask can have. When the newest of
    those is an estimate, /ask tells it as one, and an older number here would only contradict it. */
function counted(rows, pk, ask = () => true) {
  const all = [...(rows.get(pk) ?? [])].filter(([y, [, status]]) => ask(y, status)).sort(([a], [b]) => (a < b ? -1 : 1));
  return all.at(-1)?.[1][1] === 'estimated' ? [] : all.filter(([, [, status]]) => status !== 'estimated');
}
/** Which count of the country a number is, for the days on which that count changed. */
const COUNT = { pupils: 'services-schools/students', class: 'services-schools/students_per_teacher', student: 'spending-schools/current', bill: 'about-people-and-homes/property_tax' }, SINCE = changes(us, root);
/** Leaves out the years that can't stand beside the newest one, because the count changed or another place joined this one. `own_` has the days that a state's own file marks. The students of fall
    2025 are those of a school year that began in July, as the districts do that joined another one. */
function settle(t, own_ = new Map()) {
  for (const [id, rows] of t.rows) for (const [pk, r] of rows) { const { id: place } = places.get(pk), days = [...SINCE(COUNT[id] ?? '-', place), ...(own_.get(`${id}|${place}`) ?? [])]; if (!days.length) continue; const school = (y) => (id === 'pupils' ? `${y}-${String((Number(y) + 1) % 100).padStart(2, '0')}` : y), kept = new Set(comparable([...r.keys()].map(school), days)); for (const y of [...r.keys()]) if (!kept.has(school(y))) r.delete(y); }
}
/** What is counted the same way in the whole country. */
function common(t, pks, all) {
  for (const pk of pks) {
    const { kind, population: size } = places.get(pk), few = (size ?? 0) < PEOPLE;
    if (SELF.has(kind)) {
      for (const [y, [v]] of N.bill.get(pk) ?? []) t.put('bill', BY.census, pk, y, money(v));
      for (const y of N.top.get(pk)?.keys() ?? []) t.put('bill', BY.census, pk, y, MOST);
      for (const [y, [v]] of N.voted.get(pk) ?? []) { const n = (all ? N.listed : N.active).get(pk)?.get(y)?.[0]; if (n && v / n <= 0.97) t.put('vote', BY.votes, pk, y, rate((100 * v) / n)); }
      for (const [y, [v, , end]] of counted(N.jobs, pk, (y) => !((N.guessed.get(pk)?.get(y)?.[0] ?? 0) > 50))) if (v && !few && !noted(pk, 'services-government-jobs/full_time', y, 'likely_error')) t.rate('jobs', BY.census, pk, y.slice(0, 4), v, at(pk, y, end));
    }
    if (kind === 'city' || kind === 'town') {
      for (const [id, measure] of [['violent', 'results-crime/police_violent'], ['theft', 'results-crime/police_property']]) {
        const counts = N[id].get(pk);
        /* What the FBI leaves out of its yearly tables isn't in a line, and a year in which one of the two counts can't be right says nothing about the other either. */
        const good = [...counts ?? []].filter(([, [, status]]) => status !== 'partial').sort(([a], [b]) => (a < b ? -1 : 1)).map(([y, [v, status, end]]) => {
          if (y < '2022' || status === 'provisional' || SHORT.has(`${places.get(pk).id}|${y}`) || noted(pk, 'results-crime/police_violent', y, 'likely_error') || noted(pk, 'results-crime/police_property', y, 'likely_error')) return undefined;
          const theirs = policeCount.test(`us/${measure}`) && served(noted(pk, measure, y, 'context') ?? '');
          const people = theirs ? theirs.people : at(pk, y, end);
          return few ? size && (() => t.put(`${id}-few`, BY.fbi, pk, y, v)) : people >= PEOPLE && (() => t.rate(id, BY.fbi, pk, y, v, people));
        });
        /* Where the newest one falls out, /ask tells it with a caution. An older one here would only contradict it. */
        if (good.at(-1)) for (const put of good) if (put) put();
      }
      for (const [y, [v, , end]] of counted(N.police, pk, (_, status) => status !== 'estimated')) if (v && !few && !noted(pk, 'services-government-jobs/employees', y, 'contradicts', 'Police')) t.rate('police', BY.census, pk, y.slice(0, 4), v, at(pk, y, end));
      for (const [y, [v]] of N.water.get(pk) ?? []) t.put('water', BY.epa, pk, y.slice(0, 4), v);
    }
    /* A county or a town that runs schools has these, too. */
    for (const [y, [v]] of N.students.get(pk) ?? []) if (v) t.put('pupils', BY.schools, pk, y.slice(0, 4), v);
    for (const [y, [v]] of N.class.get(pk) ?? []) if (v >= 2 && v <= 60) t.put('class', BY.schools, pk, y, rate(v));
    for (const [y, [v]] of counted(N.student, pk)) t.put('student', BY.census, pk, y, money(v));
  }
}
/** Which schools stand beside each other. A county that runs only a few of the schools in it, such as Harris County, Texas, never speaks for all of them, and what /ask doesn't compare
    isn't compared here: the rules are its own. */
function fair(t) {
  for (const id of ['pupils', 'class', 'student']) for (const pk of [...t.rows.get(id)?.keys() ?? []]) { const p = places.get(pk), pupils = newest(N.students, pk)?.[1] ?? 0; if ((id !== 'pupils' && pupils < PUPILS) || runsFew(p.kind, pupils, p.population) || (id === 'student' && sharesStudents(p.does))) t.drop(id, pk); }
}
const newest = (rows, pk) => { const all = [...(rows.get(pk) ?? [])].sort(([a], [b]) => (a < b ? -1 : 1)).at(-1); return all && [all[0], all[1][0]]; };
const at = (pk, period, end) => residents(N.people, yearOf(period, end), pk);

/** What a state's own files have. */
function own(t, state) {
  const marked = new Map();
  if (!existsSync(file(state))) return marked;
  const db = open(state), all = db.prepare('SELECT government_id AS id, period, value, status, data_through AS through FROM figures WHERE measure_id = ? AND category = ?');
  /* Where a state counts its residents itself, its own money is for each of those. */
  const counted = state === 'wa' ? new Map() : N.people;
  if (state === 'wa') for (const { id, period, value } of all.all('wa/about-income-and-inflation/population_april', '')) if (period.startsWith('FY') && pkOf.has(id)) (counted.get(pkOf.get(id)) ?? counted.set(pkOf.get(id), new Map()).get(pkOf.get(id))).set(period.slice(2), [value]);
  const as_filed = new Set(db.prepare("SELECT government_id || '|' || measure_id || '|' || period AS k FROM notes WHERE category = '' AND note LIKE '%publishes the total as filed%'").all().map((n) => n.k)), one = (id, name) => publisher(db, `${state}/${name.split('/')[0]}`);
  for (const [id, states] of Object.entries(OWN)) {
    const [name, category = '', also] = states[state] ?? [];
    if (!name) continue;
    /* Its own file stands in for the country's. Both are never in one line. */
    t.rows.delete(id);
    const by = one(id, name), kinds = id === 'student' || id === 'grad' ? new Set(['school', 'town', 'county']) : id === 'police' ? new Set(['city', 'town']) : SELF, more = also && new Map(all.all(`${state}/${also}`, '').map((f) => [`${f.id}|${f.period}`, f.value]));
    for (const n of db.prepare("SELECT government_id AS id, period FROM notes WHERE measure_id = ? AND category = ? AND kind = 'series_break'").all(`${state}/${name}`, category)) (marked.get(`${id}|${n.id}`) ?? marked.set(`${id}|${n.id}`, []).get(`${id}|${n.id}`)).push(begins(n.period));
    const slips = new Set(db.prepare("SELECT government_id || '|' || period AS k FROM notes WHERE measure_id = ? AND category = ? AND kind = 'likely_error'").all(`${state}/${name}`, category).map((n) => n.k)), rows = all.all(`${state}/${name}`, category).filter((f) => pkOf.has(f.id) && !slips.has(`${f.id}|${f.period}`) && kinds.has(places.get(pkOf.get(f.id)).kind) && /^(?:FY)?\d{4}(?:-\d\d)?$/.test(f.period) && !(state === 'wa' && f.status === 'provisional') && !as_filed.has(`${f.id}|${state}/${name}|${f.period}`)), last = rows.map((f) => f.period.replace('FY', '')).sort().at(-1);
    /* A district whose newest rate is marked as a slip has none here: an older one would stand beside the newest of all others. Neither has one whose newest class is a handful. */
    const slipped = id === 'grad' && state !== 'tx' ? new Set([...slips].filter((k) => k.endsWith(`|${last}`)).map((k) => k.split('|')[0])) : new Set();
    const handful = id === 'grad' && SIZE[state] ? new Set(all.all(`${state}/${SIZE[state]}`, '').filter((f) => f.value < CLASS).map((f) => `${f.id}|${f.period}`)) : new Set(), newest_ = new Map(rows.map((f) => [f.id, f.period]).sort(([, a], [, b]) => (a < b ? -1 : 1)));
    for (const [place, period] of newest_) if (handful.has(`${place}|${period}`)) slipped.add(place);
    for (const f of rows) {
      if (slipped.has(f.id) || handful.has(`${f.id}|${f.period}`)) continue;
      const pk = pkOf.get(f.id), y = f.period.replace('FY', ''), { population: size } = places.get(pk), n = residents(counted, yearOf(f.period, f.through), pk);
      if (id === 'grad') t.put(id, by, pk, y, rate(f.value));
      else if (id === 'debt') t.put(id, by, pk, y, rate(f.value));
      else if (id === 'student') t.put(id, by, pk, y, money(f.value));
      else if (id === 'police') { if ((size ?? 0) >= PEOPLE && f.value) t.rate(id, by, pk, y, f.value, n); }
      else { const v = f.value + (more?.get(`${f.id}|${f.period}`) ?? 0); if (n && (v || id === 'owe')) t.put(id, by, pk, y, money(v / n)); }
    }
  }
  for (const f of all.all(`${state}/taxes-sales-rates/total`, '')) { const pk = pkOf.get(f.id); if (pk && places.get(pk).kind !== 'school' && /^\d{4}-Q[1-4]$/.test(f.period) && f.value) t.put('sales', one('sales', 'taxes-sales-rates/total'), pk, f.period, f.value); }
  db.close();
  return marked;
}
/** The Census Bureau's totals of what a place spends, where another list confirms them. */
function confirmed(t, pks) {
  for (const pk of pks) { const p = places.get(pk), got = SELF.has(p.kind) && newest(N.spend, pk); if (!got || N.spend.get(pk).get(got[0])[1] === 'estimated' || trust(p, 'spending', got[0]) !== 'confirmed') continue; const [v, , end] = N.spend.get(pk).get(got[0]), n = residents(N.people, yearOf(got[0], end), pk); if (n) t.put('spend', BY.census, pk, end.slice(0, 4), money(v / n)); }
}

/** The answers of a state's places: their schools, their county, and the numbers that are far from the usual. */
function lines(state) {
  const all = new Map();
  for (const name of existsSync(join(homes, state)) ? readdirSync(join(homes, state)) : []) for (const [id, h] of Object.entries(JSON.parse(readFileSync(join(homes, state, name), 'utf8')).places)) all.set(id, h);
  return all;
}
const POOL = { city: 'city', town: 'town', county: 'county', school: 'schools' }, TAUGHT = new Set(MEASURES.filter((m) => m.room === 'schools').map((m) => m.id)), ASKS = new Map(MEASURES.map((m) => [m.id, m.ask]));
/** One of several years is gone for a place whose newest number is older than this. */
const OLD = 3;
/** Where few are, the ones of its size come from the whole country. */
const ENOUGH = 11, BAND = 200, EDGE = 16;
const sizeOf = (pool, pk) => (pool === 'schools' ? newest(N.students, pk)?.[1] : places.get(pk).population) ?? 0, nameOf = (pk) => plainName(called(places.get(pk).name));
/** The counties in which somebody else runs ordinary schools, too, such as Maryville and Alcoa in Blount County, Tennessee. */
const NONE = new Set(['Special Or Vocational Education', 'Post-Secondary', 'Non-Operating', 'Charter school', 'Tribal compact school']), shared = new Set([...places.values()].filter((p) => p.kind !== 'county' && !NONE.has(p.does) && newest(N.students, p.pk)?.[1] > 0).flatMap((p) => p.county.split('|')));
/** What it is called in a list. The schools of a county are its own system's, so they have the name of that. */
const titled = (pool, pk) => (pool !== 'schools' ? nameOf(pk) : system.get(pk) ?? (places.get(pk).kind === 'county' && shared.has(places.get(pk).id) ? `${nameOf(pk)} school system` : nameOf(pk)));
/** The county that tells it from another one of its name. Marion County, Indiana has no government of its own beside Indianapolis, and only the address has it. */
const countyIn = (pk, name, county) => (county ? nameOf(county) : places.get(pk).id.split('/').at(-1).slice(SLUG(name).length + 1).replace(/^(.+)-county$|.*/, (_, c) => (c ? `${c.replace(/(?:^|-)\w/g, (x) => x.toUpperCase().replace('-', ' '))} County` : '')));
/** One letter for what it is. See KINDS in explore.ts. A few cities are one with their county, and are cities all the same. */
const LETTER = { city: { Town: 't', Village: 'v', Borough: 'b' }, town: { Township: 's', 'Charter Township': 's', 'Civil Township': 's', Plantation: 'l' }, county: { Parish: 'p', Borough: 'b' } }, USUAL = { city: 'c', town: 't', county: 'n' };
const letters = (pool, list) => (pool === 'schools' ? {} : { [pool]: list.map((pk) => LETTER[pool][places.get(pk).does] ?? USUAL[pool]).join('') });
/** What a place is called in the list of its state, for the lists of the whole country. */
const names = new Map();
/** Amounts are what was really paid in each year. Next to them stands what a dollar of that year is worth in the last one. */
const DOLLARS = new Set(['tax', 'bill', 'spend', 'plan', 'owe', 'student']), CURRENT = [...DOLLARS].filter((id) => id !== 'bill');
const seats = new WeakMap(), pkIn = (at, i) => (seats.get(at) ?? seats.set(at, [...at.keys()]).get(at))[i];
/** Rows as they are written: the years, and for each place its numbers in that order. */
function written(id, by, rows, at, counts, more = {}) {
  const years = [...new Set([...rows.values()].flatMap((r) => [...r.keys()]))].sort(), last = when(years.at(-1));
  const r = Object.fromEntries([...rows].filter(([, one]) => last - Math.max(...[...one.keys()].map(when)) <= OLD).map(([pk, one]) => [at.get(pk), years.map((y) => one.get(y) ?? null)]).sort(([a], [b]) => a - b));
  const m = id === 'bill' && Object.fromEntries([...rows.keys()].map((pk) => [at.get(pk), years.map((y) => { const off = N.margin.get(pk)?.get(y)?.[0]; return off === undefined ? null : Math.round(off); })]).sort(([a], [b]) => a - b));
  const worth = DOLLARS.has(id) && years.length > 1 && years.map((y) => Number((dollar(years.at(-1)) / dollar(y)).toFixed(4)));
  return { y: years, by, r, ...(m && { m }), ...(worth && { worth }), ...(counts && { c: Object.fromEntries(Object.keys(r).map((i) => [i, years.map((y) => counts.get(pkIn(at, Number(i)))?.get(y) ?? null)])) }), ...more };
}
/** Keeps only who has a number for the newest year. */
function current(t, id) { const rows = t.rows.get(id), last = [...(rows?.values() ?? [])].flatMap((r) => [...r.keys()]).sort().at(-1); for (const [pk, r] of rows ?? []) if (!r.has(last)) rows.delete(pk); }
const NATIONWIDE = new Set(['bill', 'violent', 'theft', 'violent-few', 'theft-few', 'jobs', 'police', 'water', 'class', 'student']);

mkdirSync(out, { recursive: true });
for (const old of readdirSync(out)) rmSync(join(out, old));
const states = [...new Set([...places.values()].map((p) => p.state))].filter((s) => !only || only.includes(s)).sort(), short = new Map(), sizes = [];
const write = (name, data) => { const text = JSON.stringify(data); writeFileSync(join(out, name), text); sizes.push(text.length); };
/* Everybody of a kind in the country, by size, for the files of places of the same size. */
const ranked = Object.fromEntries(Object.entries(POOL).map(([kind, pool]) => { const all = [...places.values()].filter((p) => p.kind === kind && sizeOf(pool, p.pk) > 0).sort((a, b) => sizeOf(pool, a.pk) - sizeOf(pool, b.pk) || a.pk - b.pk).map((p) => p.pk); return [pool, { all, at: new Map(all.map((pk, i) => [pk, i])) }]; }));
/** Whether so many of them have a number in one of the years that place `i` has. */
const enough = (r, i, like, n) => r[i].some((x, y) => { let c = 0; if (x !== null) for (const k of like) if (r[k]?.[y] != null && ++c >= n) return true; return false; });
const alone = [], files_ = [], bandRows = new Map();
let rowsMade = 0, numbers = 0;
for (const state of states) {
  const pks = [...places.values()].filter((p) => p.state === state).map((p) => p.pk), t = new Table(), said = lines(state), counties = pks.filter((pk) => places.get(pk).kind === 'county'), all = uneven(counties.length > 3 ? counties : pks);
  common(t, pks, all); confirmed(t, pks); settle(t, own(t, state)); fair(t);
  /* Where the FBI has nothing for the newest year, /ask has what Washington's police chiefs counted. Those two are never in one line. */
  if (state === 'wa') for (const id of ['violent', 'theft', 'violent-few', 'theft-few']) current(t, id);
  for (const id of CURRENT) if (OWN[id]?.[state] || id === 'student') current(t, id);
  for (const [id, h] of said) for (const [m, ask] of ASKS) if (h.far?.some((x) => x === ask || (m === 'violent' && x === 'crime-rate') || (m === 'theft' && x === 'property-crime-rate'))) t.drop(m, pkOf.get(id));
  const lists = { city: [], town: [], county: [], schools: [] };
  for (const pk of pks) { const { kind } = places.get(pk); lists[POOL[kind]].push(pk); if (kind !== 'school' && [...TAUGHT].some((m) => t.rows.get(m)?.has(pk))) lists.schools.push(pk); }
  for (const [pool, list] of Object.entries(lists)) list.sort((a, b) => sizeOf(pool, b) - sizeOf(pool, a) || a - b);
  const at = Object.fromEntries(Object.entries(lists).map(([pool, list]) => [pool, new Map(list.map((pk, i) => [pk, i]))]));
  const countyOf = (pk) => at.county.get(pkOf.get(said.get(places.get(pk).id)?.names.find((n) => !n.id.includes('/schools/'))?.id ?? places.get(pk).county.split('|')[0])) ?? -1;
  const file_ = { v: FORMAT, state: us.prepare("SELECT name FROM places WHERE id = ?").get(state).name, places: {}, kinds: Object.assign({}, ...Object.entries(lists).map(([pool, list]) => letters(pool, list))), rows: {}, wide: {} };
  for (const [pool, list] of Object.entries(lists)) {
    /* Forty townships of Ohio are called Washington. Two of one name have their county behind it, wherever they are named, and the City and the Village of Superior what they are. */
    const plain = list.map((pk) => titled(pool, pk)), key = (i) => plain[i].toLowerCase(), alike = Map.groupBy(plain.keys(), key), home = list.map(countyOf);
    file_.places[pool] = list.map((pk, i) => { const c = home[i], twins = alike.get(key(i)).filter((k) => k !== i), n = twins.some((k) => home[k] === c) ? `${places.get(pk).does} of ${plain[i]}` : twins.length && pool !== 'county' && countyIn(pk, plain[i], lists.county[c]) ? `${plain[i]}, ${countyIn(pk, plain[i], lists.county[c])}` : plain[i]; names.set(`${pool} ${pk}`, n); return [places.get(pk).id.slice(state.length + 1), n, Math.round(sizeOf(pool, pk)), c]; });
  }
  for (const { id } of MEASURES) {
    const rows = t.rows.get(id);
    if (!rows?.size) continue;
    for (const [pool, seat] of Object.entries(at)) {
      if (TAUGHT.has(id) !== (pool === 'schools')) continue;
      const mine = new Map([...rows].filter(([pk]) => seat.has(pk)));
      if (!mine.size) continue;
      const alone = OWN[id]?.[state], made = written(id, t.by.get(id), mine, seat, t.counts.get(id), { ...(NATIONWIDE.has(id) && !alone && { us: 1 }), ...(id === 'spend' && (alone ? { bare: 1 } : { us: 1 })), ...(id === 'police' && alone && { officers: 1 }), ...(id === 'vote' && !all && { active: 1 }), ...(id === 'grad' && (SIZE[state] ? { least: CLASS } : HIDDEN.has(state) && { hides: 1 })) });
      if (!Object.keys(made.r).length) continue;
      file_.rows[`${id}.${pool}`] = made;
      rowsMade += Object.keys(made.r).length; numbers += Object.values(made.r).flat().filter((x) => x !== null).length;
    }
  }
  const apart = lists.schools.flatMap((pk, i) => (DOUBTED.has(places.get(pk).id) && file_.rows['class.schools']?.r[i] ? [i] : []));
  if (apart.length) file_.apart = { 'class.schools': apart };
  const below = Object.fromEntries(['city', 'town', 'county'].flatMap((pool) => { const n = LOW.filter((id) => id.startsWith(`${state}/`) && KIND_OF.get(id) === pool).length; return n && file_.rows[`bill.${pool}`] ? [[`bill.${pool}`, n]] : []; }));
  if (Object.keys(below).length) file_.below = below;
  /* Who has too few of its size here. */
  for (const [pool, list] of Object.entries(lists)) for (const [i, pk] of list.entries()) {
    const n = sizeOf(pool, pk), like = n ? list.flatMap((o, k) => (sizeOf(pool, o) >= n / 2 && sizeOf(pool, o) <= n * 2 ? [k] : [])) : [], seat = ranked[pool].at.get(pk);
    if (seat === undefined || !Object.entries(file_.rows).some(([name, { r }]) => name.endsWith(`.${pool}`) && NATIONWIDE.has(name.split('.')[0]) && r[i] && !enough(r, i, like, ENOUGH))) continue;
    const band = Math.floor(seat / BAND);
    alone.push([file_, pool, i, pk, band]); (short.get(pool) ?? short.set(pool, new Set()).get(pool)).add(band);
  }
  files_.push([state, file_]);
}
for (const [pool, bands] of short) for (const band of bands) {
  const pks = ranked[pool].all.slice(Math.max(0, band * BAND - EDGE), (band + 1) * BAND + EDGE), t = new Table(), at = new Map(pks.map((pk, i) => [pk, i]));
  common(t, pks, true); settle(t); fair(t);
  for (const pk of pks) for (const far of lines_(places.get(pk).state).get(places.get(pk).id)?.far ?? []) for (const [m, ask] of ASKS) if (ask === far) t.drop(m, pk);
  /* Whose own page doesn't have a number stands in no line of it either, so that every light leads to a page that says the same. */
  for (const [id, r] of t.rows) for (const pk of [...r.keys()]) { const p = places.get(pk), theirs = files_.find(([s]) => s === p.state)?.[1], i = theirs?.places[pool].findIndex(([tail]) => tail === p.id.slice(p.state.length + 1)); if (theirs && !theirs.rows[`${id}.${pool}`]?.r[i]) r.delete(pk); }
  const rows = Object.fromEntries([...t.rows].filter(([id, r]) => NATIONWIDE.has(id) && r.size && TAUGHT.has(id) === (pool === 'schools')).map(([id, r]) => [id, written(id, t.by.get(id), r, at, t.counts.get(id), { us: 1, ...(OWN[id] && { own: Object.keys(OWN[id]).join(' ') }) })]));
  bandRows.set(`${pool}-${band}`, { pks, rows });
  write(`${pool}-${band}.json`, { v: FORMAT, places: pks.map((pk) => [places.get(pk).id, `${names.get(`${pool} ${pk}`) ?? titled(pool, pk)}, ${places.get(pk).state.toUpperCase()}`, Math.round(sizeOf(pool, pk))]), ...(pool !== 'schools' && { kinds: letters(pool, pks)[pool] }), rows });
}
/* "Its size" is from half as many people to twice as many, and at least ten places. New York City has none. Each place knows for which numbers there are so many, so that
   nobody is offered a view that isn't there. */
for (const [file_, pool, i, pk, band] of alone) {
  const { pks, rows } = bandRows.get(`${pool}-${band}`), me = pks.indexOf(pk), n = sizeOf(pool, pk), like = new Set(pks.flatMap((o, k) => (o !== pk && sizeOf(pool, o) >= n / 2 && sizeOf(pool, o) <= n * 2 ? [String(k)] : [])));
  const there = Object.entries(rows).filter(([, r]) => r.r[me] && enough(r.r, me, like, ENOUGH - 1)).map(([id]) => id);
  if (there.length) (file_.wide[pool] ??= {})[i] = [band, there.join(' ')];
}
for (const [state, file_] of files_) write(`${state}.json`, file_);
/** The same lines again, for places of other states. */
function lines_(state) { const kept = (lines_.kept ??= new Map()); return kept.get(state) ?? kept.set(state, lines(state)).get(state); }
writeFileSync(join(out, 'made'), mark);
console.log(`Wrote the explorer's numbers: ${states.length} states and ${sizes.length - states.length} files of places of one size, ${(sizes.reduce((a, b) => a + b, 0) / 1e6).toFixed(1)} MB, the largest ${(Math.max(...sizes) / 1e3).toFixed(0)} KB, with ${numbers.toLocaleString('en-US')} numbers in ${rowsMade.toLocaleString('en-US')} rows, in ${((performance.now() - from) / 1000).toFixed(0)} seconds.`);
