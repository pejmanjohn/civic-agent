/* What opens each page: a tax that changes on a day, where the place's own property tax dollar goes, who pays for its schools, or where the dollar of its county goes. Where there is none
   of them, what was there stays. It comes after homes.mjs, explore.mjs, scenes.mjs and parts.mjs, and puts one or two openings in front of the scenes of a place. It writes the numbers
   alone: src/country/whole.ts makes the words of them.
   node scripts/dollars.mjs [folder]      ONLY=wa,mo node scripts/dollars.mjs   only these states      TODAY=2027-02-01   as of that day */
import { existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { gunzipSync } from 'node:zlib';
import { schoolCents, mostlyPropertyTax } from '../../mcp/src/cents.ts';
import { whatFor, whoAdded } from '../../mcp/src/sales-reasons.ts';
import { whoDecides } from '../src/country/deciders.ts';
import { homeFile, homeIn } from '../src/country/home.ts';
import { SCENES } from '../src/country/scenes.ts';
import { num } from '../src/country/words.ts';
import { shortNames } from './school-names.mjs';
import table from '../../registry/deciders.json' with { type: 'json' };

const root = resolve(import.meta.dirname, '../..'), homes = resolve(process.argv[2] ?? join(import.meta.dirname, '../.astro/homes')), build = resolve(process.env.HOMES_BUILD ?? join(root, 'build')), only = process.env.ONLY?.split(','), today = process.env.TODAY ?? new Date().toISOString().slice(0, 10);
if (!existsSync(join(homes, 'scenes'))) { console.log('No scenes here, so nothing opens with a dollar.'); process.exit(0); }
const read = (f) => JSON.parse(readFileSync(join(homes, f), 'utf8')), listed = (n) => readFileSync(join(root, 'registry/evidence', n), 'utf8').trimEnd().split('\n').slice(1).map((l) => l.split('\t'));
const us = new DatabaseSync(join(build, 'us.db'), { readOnly: true });

/** The year of the count of the schools' money, and the years a receipt can be old. */
const YEAR = '2023-24', OLD = 3, SOON = 90, AFTER = 30, SCHOOLS = 'Census Bureau and U.S. Department of Education';
/** Three of four people of a town have to live in the one school system. In Colorado Springs fewer than half live in the one of its name. */
const MOST = 0.75;
/** In these states a town's cents come from rates. Where homes, stores and farms have their own, they hold for a home, and in `OWNED` for a home that its owner lives in. */
const BY_RATES = new Set(['az', 'il', 'in', 'md', 'mi', 'mo', 'nc', 'nm', 'sd', 'tn', 'vt']), OWNED = new Set(['az', 'mi', 'sd', 'vt']);
/** Where the law, a formula or one body sets what the others get, "each decides on its own part" isn't so. */
const NOT_EACH = new Set(['ca', 'ct', 'or', 'vt']);
/** The county pays for the schools out of its own tax, and they have none. */
const COUNTY_SCHOOLS = new Set(['md', 'nc', 'tn', 'va']);
const OFF = new Set(Object.keys(JSON.parse(readFileSync(join(root, 'registry/receipts-off.json'), 'utf8')))), PARTLY = new Set(listed('sales-parts.tsv').map(([id]) => id));
const INSIDE = new Map(listed('places-inside-towns.tsv').map(([id, all]) => { const kinds = all.split(' '), names = [...new Set(kinds)].map((k) => (kinds.filter((q) => q === k).length > 1 ? { city: 'cities', town: 'towns', village: 'villages' }[k] : k)); return [id, `its ${names.join(' and ')}`]; }));
const places = new Map(us.prepare("SELECT id, kind, county, nces_id nces FROM places WHERE active = 1 AND kind IN ('city','town','county','school')").all().map((p) => [p.id, p])), systems = listed('school-systems.tsv');
const NCES = new Map([...[...places.values()].filter((p) => p.nces).map((p) => [p.nces, p.id]), ...systems]), SEVERAL = new Set(systems.map((l) => l[1]).filter((id, i, all) => all.indexOf(id) !== i)), SHARED = new Set(systems.filter((l) => l[2]).map((l) => l[1]));
const PEOPLE = new Map(listed('town-districts.tsv').map(([id, , all]) => [id, all.split(' ').map((q) => q.split(':')).map(([n, v]) => [NCES.get(n), Number(v)])]));
/** Counties that run only a few schools themselves, such as Harris County, never speak for the schools in them. The rule of `runsFew` in mcp/src/book.ts. */
const FEW = (() => { const by = new Map(); for (const r of us.prepare("SELECT p.id, p.population people, c.category cat, o.value v FROM observations o JOIN places p ON p.pk = o.place JOIN categories c ON c.pk = o.category JOIN periods d ON d.pk = o.period WHERE p.kind = 'county' AND p.active = 1 AND p.population > 0 AND o.measure = (SELECT pk FROM measures WHERE id = 'us/services-schools/students') ORDER BY d.period").all()) (by.get(r.id) ?? by.set(r.id, { people: r.people, all: new Map() }).get(r.id)).all.set(r.cat, r.v); return new Set([...by].filter(([, e]) => [...e.all.values()].reduce((a, b) => a + b, 0) / e.people < 0.03).map(([id]) => id)); })();
const TAXED = new Map(us.prepare("SELECT p.id, f.value v, f.status s FROM figures f JOIN measures m ON m.pk = f.measure JOIN places p ON p.pk = f.place WHERE m.id = 'us/spending-governments/revenue' AND f.category = 'Property tax' AND f.period = ?").all(`FY20${YEAR.slice(5)}`).filter((r) => r.s !== 'estimated').map((r) => [r.id, r.v]));

const WITHOUT = [[/The state’s own tax is left off/, 'the state’s own tax, which homes don’t pay'], [/Fire districts aren’t on it/, 'fire districts'], [/Flood and conservancy districts aren’t on it/, 'flood districts'], [/Taxes that only parts of a county pay aren’t/, 'the taxes that some parts of the county pay'], [/the village’s tax comes on top/, 'a village’s own tax, which comes on top there']];
/** States whose list of sales taxes prints one rate for a whole county. */
const WHOLE = new Set(['fl', 'ga', 'nc', 'oh']);
/** "Dayton’s", "St. Louis’", and "St. Mary’s", which has its own already. */
const its = (n) => (/['’]s$/.test(n) ? n : `${n}${/s$/.test(n) ? '’' : '’s'}`), points = (v) => `${+v.toFixed(3)}%`, MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];

/** The state's own rate, from the rules of its law: "4.225%, and local taxes come on top". */
const RATE = new Map(); function stateRate(state) { if (!RATE.has(state)) { const file = join(root, `places/${state}/taxes-rules/entries.csv`), title = existsSync(file) ? /^sales-tax,(?:[^,"\n]*,){4}("?)(.*?)\1(?:,|$)/m.exec(readFileSync(file, 'utf8'))?.[2] : undefined, n = Number(/(\d+(?:\.\d+)?)(?:%| percent)/.exec(title ?? '')?.[1]); RATE.set(state, n > 0 ? n : undefined); } return RATE.get(state); }
/** The tax on $100, one light for ten cents: the state's part, the local one, and what is new. A tax that goes down has nothing new. Nothing where the state's rate isn't known. */
export function hundred(state, was, now) {
  const own = stateRate(state), more = +(now - was).toFixed(4), local = +((more > 0 ? was : now) - own).toFixed(4); if (!own || local < 0) return undefined;
  const all = Math.round(now * 10), fresh = more > 0 ? Math.max(1, Math.round(more * 10)) : 0, first = local ? Math.round(own * 10) : all - fresh, rest = all - first - fresh; if (rest < 0) return undefined;
  /* In California 7.25% hold everywhere, and a part of them is local by law. */
  const parts = [{ name: state === 'ca' ? 'statewide' : 'state', cents: first, label: points(own) }];
  if (rest) parts.push({ name: 'local', cents: rest, label: points(local) });
  if (fresh) parts.push({ name: 'new', cents: fresh, label: points(more), fresh: true });
  return { light: 'ten cents of the tax on $100', parts };
}
/** A receipt as the numbers of its sentence. Nothing where it has one line, is old, or is one that we have taken back. */
export function taxOf(id, name, fact, state, pool, set, itself) {
  const r = fact?.receipt; if (!r || OFF.has(id) || Number(today.slice(0, 4)) - Number((r.due ?? r.year).slice(0, 4)) > OLD) return undefined;
  const county = r.of === 'county', kind = (l) => (l.name === 'Schools' ? 'schools' : county ? (l.hall ? 'county' : /^(?:City halls|Cities and towns)$/.test(l.name) ? 'halls' : '') : l.hall ? 'hall' : / (?:County|Parish)$|^The county$/.test(l.name) ? 'county' : '');
  const lines = r.lines.map((l) => [l.name, l.cents, kind(l), ...(l.name === 'Special districts' ? [l.who] : [])]); if (lines.filter((l) => l[1] > 0).length < 2) return undefined;
  const say = /, by the rates of /.test(fact.say) ? 'rates' : /, going by what was charged in /.test(fact.say) ? 'divided' : r.estimate ? (/rates charged here/.test(r.how) ? 'rates' : 'divided') : 'charged';
  const hall = lines.find((l) => l[2] === 'hall'), own = r.lines.find((l) => l.hall), runs = /It runs the schools too/.test(own?.who ?? ''), schools = lines.some((l) => l[2] === 'schools'), owned = !county && OWNED.has(state);
  /* A village lies in a town, and not in a city. */
  const without = WITHOUT.filter(([re, t]) => re.test(r.how ?? '') && !(pool === 'city' && /village/.test(t))).map(([, t]) => t).join(' and ');
  return { in: name.replace(/^(?=(?:Town|City|Village|Township|Borough) of )/, 'the '), lines, year: r.year, ...(r.due && { due: r.due }), by: say, ...(!county && BY_RATES.has(state) && { of: owned ? 'owner' : 'home' }), ...(county && { all: 1 }), ...(without && { without }), ...(!county && pool === 'town' && BY_RATES.has(state) && INSIDE.has(id) && { outside: INSIDE.get(id) }),
    ...(hall && !hall[1] && { hall: /charges no property tax/.test(own.who) || /The table itself has a zero for/.test(r.how ?? '') || !own.amount ? 'none' : 'little' }), ...(!schools && { schools: runs || !lines.some((l) => l[2] === 'county') ? 'hall' : COUNTY_SCHOOLS.has(state) ? 'county' : undefined }), ...(/pay a smaller school tax by income/.test(r.how ?? '') ? { note: 'income' } : /Community colleges are with the schools/.test(r.how ?? '') ? { note: 'college' } : /^Fire and water districts are in this line/.test(r.lines.find((l) => / County$/.test(l.name))?.who ?? '') ? { note: 'fire' } : {}), from: r.by, ...(set && !county && { set }), ...(!NOT_EACH.has(state) && !(schools && itself) && { each: 1 }) };
}

/** Vermont is a village in Illinois, too, and Brazil a city in Indiana. In a link that somebody passes on, nobody could tell. */
const ELSE = new Set('Alabama Alaska Arizona Arkansas California Colorado Connecticut Delaware Florida Georgia Hawaii Idaho Illinois Indiana Iowa Kansas Kentucky Louisiana Maine Maryland Massachusetts Michigan Minnesota Mississippi Missouri Montana Nebraska Nevada Ohio Oklahoma Oregon Pennsylvania Tennessee Texas Utah Vermont Virginia Washington Wisconsin Wyoming Mexico Peru Lebanon Cuba Brazil Poland Norway Denmark Jordan China India Jamaica Panama Holland Ireland Scotland England Egypt Cambodia Palestine Israel Belgium Netherlands Wales Canada Paris London Rome Moscow Cairo Athens Berlin Dublin Vienna Madrid Milan Geneva Warsaw Lisbon Havana Delhi Florence Naples Venice'.split(' ').concat(['New York', 'New Jersey', 'New Mexico', 'New Hampshire', 'North Carolina', 'South Carolina', 'North Dakota', 'South Dakota', 'Rhode Island', 'West Virginia']));

let n = { pages: 0, day: 0, tax: 0, paid: 0, county: 0, stays: 0, none: 0 }; const per = {};
for (const f of readdirSync(join(homes, 'explore')).filter((q) => /^[a-z]{2}\.json$/.test(q)).toSorted()) {
  const state = f.slice(0, 2); if (only && !only.includes(state)) continue;
  const x = read(`explore/${f}`), partsFile = `scenes/numbers/${state}-parts`, parts = existsSync(join(homes, `${partsFile}.json`)) ? read(`${partsFile}.json`).rows : {}, seat = Object.fromEntries(['city', 'town', 'county', 'schools'].map((p) => [p, new Map((x.places[p] ?? []).map((q, i) => [`${state}/${q[0]}`, i]))])), shorts = shortNames(x.places.schools);
  const home = new Map(), money = new Map(), table_ = join(root, `places/us/spending-schools/figures/${state}.csv.gz`);
  for (const g of readdirSync(join(homes, state))) { const file = read(`${state}/${g}`); for (const id of Object.keys(file.places)) home.set(id, homeIn(file, id)); }
  /* A city that runs its schools stands there with the name of the system behind it: New York with its City School District. */
  if (existsSync(table_)) { const kinds = new Map(); for (const l of gunzipSync(readFileSync(table_)).toString().split('\n').slice(1)) { const [place, m, c, , y, v, s] = l.split(','); if (y !== YEAR || !['state', 'local', 'federal'].includes(m)) continue; (kinds.get(place) ?? kinds.set(place, new Set()).get(place)).add(c); (money.get(place) ?? money.set(place, {}).get(place))[m] = s === 'estimated' ? NaN : Number(v); } for (const [place, all] of kinds) if (all.size > 1) money.delete(place); }
  const receipt = (id) => home.get(id)?.money?.find((m) => m.id === 'receipt');

  function paidOf(id, pool) {
    const h = home.get(id), system = pool === 'schools' ? id : pool === 'county' ? (money.has(id) && !SEVERAL.has(id) && !FEW.has(id) ? id : undefined) : h.s ?? (money.has(id) ? id : undefined), d = system && money.get(system);
    if (!d || SEVERAL.has(system) || FEW.has(system) || !(d.state + d.local + d.federal > 0) || Math.min(d.state, d.local, d.federal) < 0) return undefined;
    if ((pool === 'city' || pool === 'town') && system !== id) { const all = PEOPLE.get(id) ?? [], sum = all.reduce((q, [, v]) => q + v, 0); if (!sum || all.reduce((q, [s, v]) => q + (s === system ? v : 0), 0) < MOST * sum) return undefined; }
    const i = seat.schools.get(system); if (i === undefined) return undefined;
    const full = x.places.schools[i][1], own = !system.includes('/schools/'), short = shorts[i], town = pool === 'schools' ? '' : x.places[pool][seat[pool].get(id)][1], base = short.replace(/ schools$/, '');
    const named = /school|district|academy|education|union|unit\b|charter|college|system|institute|center|cooperative|technolog/i.test(full), theirs = town && (own ? system === id : base === town || base === `${town} City` || base === `City of ${town}`), far = ELSE.has(town);
    const schools = theirs ? (far ? `the schools in ${town}, ${x.state}` : `${its(town)} schools`) : own ? `${short}` : short === full || ELSE.has(base) ? (named ? full : `the ${full} schools`) : `the ${short}`, note = state === 'vt' ? 'vt' : state === 'tx' && d.local > d.state + d.federal ? 'tx' : undefined;
    const c = schoolCents(d), kind = places.get(system)?.kind, mine = places.get(id), joint = SHARED.has(system) || system in table.school_joint || (state === 'tn' && own && kind !== 'county' && !!mine?.county);
    const runs = own ? (system === id ? 'itself' : kind === 'county' ? 'county' : 'other') : '', who = whoDecides({ kind: 'student.mid', state, pool, what: h.does?.toLowerCase() ?? '', runs, joint, runner: own ? (kind === 'county' ? ({ la: 'parish', ak: 'borough' }[state] ?? 'county') : (home.get(system)?.does ?? 'city').toLowerCase().replace(/^(?:charter|civil) /, '')) : '' });
    const p = parts['fromstate.schools'];
    if (['state', 'local', 'federal'].filter((k) => d[k] > 0).length < 2) return undefined;
    return { schools, name: own && !named ? `the ${full} school system` : named ? full : `the ${full} schools`, ...(pool !== 'schools' && { here: 1 }), ...(note && { note }), ...c, ...(['state', 'local', 'federal'].some((k) => d[k] === 0) && { none: ['state', 'local', 'federal'].filter((k) => d[k] === 0) }), year: YEAR, ...(!own && mostlyPropertyTax(TAXED.get(system), d.local) && { mostly: 1 }), from: SCHOOLS, ...(p?.r[i] && p.y[0] === YEAR && { set: [partsFile, i] }), ...(who && { who }) };
  }
  /** The general sales tax changes on a day: 90 days before it until 30 days after it. */
  function dayOf(id, pool) {
    const key = `sales.${pool}`, r = x.rows[key], i = seat[pool]?.get(id), row = i === undefined ? undefined : r?.r[i], k = (r?.y.length ?? 0) - 1; if (!row || k < 1 || row[k] == null || row[k - 1] == null || row[k] === row[k - 1] || PARTLY.has(id)) return undefined;
    const q = r.y[k], day = `${q.slice(0, 4)}-${String(Number(q.slice(6)) * 3 - 2).padStart(2, '0')}-01`, away = (Date.parse(day) - Date.parse(today)) / 864e5; if (away > SOON || away < -AFTER) return undefined;
    const said = `${MONTHS[Number(day.slice(5, 7)) - 1]} 1`, [was, now] = [row[k - 1], row[k]], on = Math.round(Math.abs(now - was) * 1000) / 10, much = on % 100 === 0 ? `$${on / 100}` : on > 100 ? `$${(on / 100).toFixed(2)}` : `${on} cent${on === 1 ? '' : 's'}`, plain = `That is ${much} ${now > was ? 'more' : 'less'} on $100.`, at = pool === 'county' ? 'outside its cities ' : '', by = whoAdded(id, q) ?? (WHOLE.has(state) ? 'The whole county pays the change.' : undefined);
    const before = whatFor(id, q) ?? plain, after = whatFor(id, q, true) ?? plain.replace('That is', 'That was'), then = [`Since ${said} the sales tax ${at}is **${points(now)}**. It was **${points(was)}**.`, after];
    return { kind: now > was ? 'sales.up' : 'sales.down', head: away > 0 ? `On ${said} the sales tax ${at}goes from **${points(was)}** to **${points(now)}**.` : then[0], line: away > 0 ? before : after, set: [`explore/${state}`, key, q], me: i, own: points(now), unit: 'general rate', from: r.by, when: q, ask: 'sales-tax', ...(by && by !== before && !/ ends\.$/.test(by) && { who: { say: by, link: `/${id}/ask/sales-tax` } }), ...((d) => d && { dollar: d })(hundred(state, was, now)), ...(away > 0 && { day, then }), until: new Date(Date.parse(day) + AFTER * 864e5).toISOString().slice(0, 10) };
  }

  mkdirSync(join(homes, 'scenes', state), { recursive: true });
  for (const [g, ids] of Map.groupBy(home.keys(), (id) => homeFile(id).split('/').at(-1))) {
    const name = `scenes/${state}/${g}`, file = existsSync(join(homes, name)) ? read(name) : { v: SCENES, said: [], places: {} }, one = (t) => { const at = file.said.indexOf(t); return at < 0 ? file.said.push(t) - 1 : at; };
    for (const id of ids) {
      const pool = ['city', 'town', 'county'].find((p) => seat[p].has(id)) ?? 'schools', i = seat[pool].get(id); if (i === undefined) continue;
      const place = `${x.places[pool][i][1]}${ELSE.has(x.places[pool][i][1]) ? `, ${x.state}` : ''}`, h = home.get(id), years = Object.fromEntries([['hall', 'tohall'], ['schools', 'toschools'], ['county', 'tocounty']].flatMap(([k, key]) => { const r = parts[`${key}.${pool}`]; return r?.r[i] && r.y[0] === receipt(id)?.receipt.year ? [[k, r.y[0]]] : []; }));
      const day = pool === 'schools' ? undefined : dayOf(id, pool), own = pool === 'schools' ? undefined : taxOf(id, place, receipt(id), state, pool, [partsFile, pool, i, years], /* Buffalo charges what its schools get. */ money.has(id) || !!(h.s && !h.s.includes('/schools/'))), pays = own ? undefined : paidOf(id, pool), county = own || pays || pool === 'county' || pool === 'schools' || !h.c || !seat.county.has(h.c) ? undefined : taxOf(h.c, x.places.county[seat.county.get(h.c)][1], receipt(h.c), state, 'county');
      const whole = own ? { tax: own } : pays ? { paid: pays } : county ? { tax: county } : undefined;
      const was = (file.places[id] ?? []).filter((s) => !s.whole && !/^(?:sales\.(?:up|down)|build\..*)$/.test(s.kind)), rest = was.filter((s) => !(day && /^sales\./.test(s.kind)) && !(whole?.tax && !whole.tax.all && /^cents\./.test(s.kind)) && !(whole?.paid && /^fed\./.test(s.kind))), first = [...(day ? [{ ...day, unit: one(day.unit), from: one(day.from), ...(day.who && { who: { ...day.who, say: one(day.who.say) } }) }] : []), ...(whole ? [{ kind: whole.tax ? 'dollar.tax' : 'dollar.schools', whole }] : [])];
      n.pages++; const got = day ? 'day' : own ? 'tax' : pays ? 'paid' : county ? 'county' : 'stays'; n[got]++; ((per[pool] ??= {})[got] ??= 0); per[pool][got]++;
      file.places[id] = first.length ? [...first, ...rest].slice(0, 4) : was; if (!file.places[id].length) { n.none++; delete file.places[id]; }
    }
    writeFileSync(join(homes, name), JSON.stringify(file));
  }
}
console.log(`Of ${num(n.pages)} pages, ${num(n.day)} open with a tax that changes, ${num(n.tax)} with their own property tax dollar, ${num(n.paid)} with who pays for the schools, ${num(n.county)} with the dollar of their county, and ${num(n.stays)} as before, ${num(n.none)} of them with nothing to say.`);
if (process.env.SHOW || only) console.log(per);
