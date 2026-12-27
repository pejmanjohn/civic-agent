/* The explorer on the page of a place: a few numbers that somebody in office decides, pays for or answers for, beside other places and over the years.
   Here is everything that has no picture: which numbers there are, who stands beside whom, the sentence that says a view, and its address. The build
   (scripts/explore.mjs) writes one file for each state, the Worker puts the tiles and the first sentence into the page, and the browser draws
   (scripts/explore.ts). All three run this. No Node, no Astro and no database. */
import { fixed, percent, usd } from './amounts.ts';
import type { Room } from './home.ts';
import { LEAD } from './lead.ts';
import { linkTo } from './send.ts';
import { beyond, ENOUGH as HUNDRED } from './sure.ts';
import { esc, its, num, upper } from './words.ts';

/* ---------- the files ---------- */

/** Places that can stand in one line. A county or a town that runs schools stands among the school districts, too. */
export type Pool = 'city' | 'town' | 'county' | 'schools';
/** The end of its address, its name, how many live or go to school there, and its county's place in the list of counties. Two of one name in a state have their county behind it.
    A school system of a county can have a name of its own, and the second one in a county has no page: "orange-county/orange-county-schools". */
export type One = [tail: string, name: string, size: number, county: number];
export interface Rows {
  /** "2025", "2025-26", or "2027-Q1" for a rate that begins with a quarter. */ y: string[];
  /** Who counted. */ by: string;
  /** For each place, by its number in the list, what it was in each of these years. Money is what was really paid then. */ r: Record<string, (number | null)[]>;
  /** How far a number of a survey can be off, either way. */ m?: Record<string, (number | null)[]>;
  /** What a dollar of each year is worth in the last one. */ worth?: number[];
  /** Beside a rate, how many there were. */ c?: Record<string, (number | null)[]>;
  /** One office counts it the same way in every state. */ us?: 1;
  /** Washington counts officers, and the Census Bureau everybody who works for the police. */ officers?: 1;
  /** What it builds isn't in it, and stands in no other number here. */ bare?: 1;
  /** The counties of this state keep their lists of active voters alike. Elsewhere everybody registered is the fair base. */ active?: 1;
  /** In a file of the whole country, the states whose pages have this number from their own office: "wa". A link to one of them would lead to another number. */ own?: string;
  /** Graduating classes of fewer students aren't in it, or the state hides small ones itself. */ least?: number; hides?: 1;
}
/** /homes/explore/<state>.json */
export interface ExploreFile {
  v: string; state: string;
  places: Record<Pool, One[]>; /** What each of them is, one letter for each. See KINDS. */ kinds?: Partial<Record<Pool, string>>; rows: Record<string, Rows>;
  /** How many more have a number below all of these, by row: the Census Bureau says of them only that the typical bill is below $200. Whoever says what is usual counts them in. */ below?: Record<string, number>;
  /** Whose number says nothing about anybody else, by row. The openings count without them. */ apart?: Record<string, number[]>;
  /** Who has too few of its size in this state: the file that has them from the whole country, and the numbers for which there are enough. */ wide: Partial<Record<Pool, Record<string, [file: number, numbers: string]>>>;
}
/** /homes/explore/city-12.json: places of nearly the same size, with their whole address. */
export interface WideFile { v: string; places: [id: string, name: string, size: number][]; kinds?: string; rows: Record<string, Rows> }
/** The place whose page it is, with the district that runs its schools and its county, as its answers have them. */
export interface Who { id: string; pool: Pool; name: string; s?: string; c?: string }

/* ---------- the numbers ---------- */

export interface Measure {
  id: string; /** Its name in an address. */ key: string;
  name: string; /** The years that one number covers, where it is more than its own. */ span?: (year: string) => string; /** Under the number on its tile. */ unit: (year: string) => string;
  /** The building of the street that opens it. */ room: Room;
  /** The answer that says the same. */ ask?: string;
  /** Whose it is where the place has none of its own. */ from?: 's' | 'c';
  f: (n: number) => string;
  /** A change is said in percent, or as from what to what. */ how: '%' | 'to';
  money?: true; /** For every 1,000 people. Nobody under 2,500 is in it. */ rate?: true;
  /** A plain count of a small place. It stands only beside those of its size. */ few?: true;
  crime?: true; /** Its scale doesn't begin at zero, so it has no bars. */ near?: true;
  now: (name: string, n: string, year: string, r: Rows) => [string, string, string];
  over: (name: string, r: Rows) => string; each?: string;
  /** The sentence names the year already. */ dated?: true;
  note: (r: Rows) => string;
}
const one = (n: number) => fixed(n, n && n < 0.095 ? 2 : 1), whole = (n: number) => fixed(n), rate = (n: number) => `${+n.toFixed(4)}%`, share = (n: number) => `${fixed(n)}%`;
const listed = (r: Rows) => (r.active ? 'active registered' : 'registered');
/** What the number is called where only its name stands. A share of the active voters is no share of everybody registered: 93% and 90% in Moniteau County, Missouri. */
export const nameFor = (m: Measure, r: Rows | undefined) => (m.id === 'police' && r?.officers ? 'Officers' : m.id === 'vote' && r?.active ? 'Active registered voters' : m.name);
const people = () => 'for 1,000 people', year = () => 'a year', person = () => 'a person', thousand = 'for every 1,000 people';
const RATES = 'As the police reported them.';
/** Fewer students than this and one more or less changes a number a lot: in a district, and in a class that graduates. */
export const PUPILS = 50, CLASS = 10;
const LARGE = `Districts with fewer than ${PUPILS} students aren’t in it.`;
/** In the order of the page. Money comes first, so money opens it, and crime never does. */
export const MEASURES: Measure[] = [
  { id: 'tax', key: 'property-tax', name: 'Own property tax', unit: person, room: 'taxes', ask: 'property-tax', f: usd, how: '%', money: true, now: (n, v) => [`${its(n)} own property tax is `, v, ' for each resident'], over: (n) => `${its(n)} own property tax`, each: ' for each resident', note: () => 'Only its own part of the bill. Schools, the county and others add theirs, and in some places fire or the library is a district with its own tax.' },
  { id: 'sales', key: 'sales-tax', name: 'Sales tax', unit: () => 'in a shop', room: 'taxes', ask: 'sales-tax', f: rate, how: 'to', near: true, now: (n, v) => [`The sales tax in ${n} is `, v, ''], over: (n) => `the sales tax in ${n}`, note: () => 'State, county, city and special districts added up, on most things you buy in a shop.' },
  { id: 'bill', key: 'tax-bill', name: 'Tax on a home', unit: year, room: 'taxes', ask: 'tax-bill', from: 'c', f: usd, how: '%', money: true, now: (n, v) => [`The typical property tax bill in ${n} is `, v, ' a year'], over: (n) => `the typical property tax bill in ${n}`, note: () => 'The whole bill of the middle homeowner, from surveys of 2015 to 2019 and 2020 to 2024. Where the survey can’t tell two places apart, they count as the same.' },
  { id: 'spend', key: 'city-spending', name: 'Spending', unit: person, room: 'hall', ask: 'spending', f: usd, how: '%', money: true, now: (n, v, _, { bare }) => [`${bare ? 'Without construction, ' : ''}${n} spends `, v, ' a year for each resident'], over: (n, { bare }) => `what ${n} spends${bare ? ', not counting construction,' : ''}`, each: ' for each resident', note: ({ bare }) => `${bare ? 'What it builds and what repays its debts aren’t in it, so in years with a lot of building it spends more than this.' : 'Only totals that another list confirms.'} Some places run their own water, power or fire service, and others don’t.` },
  { id: 'plan', key: 'yearly-budget', name: 'The budget', unit: person, room: 'hall', f: usd, how: '%', money: true, now: (n, v) => [`${n} plans to spend `, v, ' for each resident'], over: (n) => `what ${n} plans to spend`, each: ' for each resident', note: () => 'A plan, and not what was spent.' },
  { id: 'owe', key: 'debt', name: 'Debt', unit: person, room: 'hall', ask: 'debt', f: usd, how: '%', money: true, now: (n, v) => [`${n} owes `, v, ' for each resident'], over: (n) => `what ${n} owes`, each: ' for each resident', note: () => 'Bonds and similar debt, without future interest.' },
  { id: 'debt', key: 'debt-payments', name: 'Debt payments', unit: () => 'of every $100', room: 'hall', f: (n) => `$${fixed(n, 2)}`, how: 'to', now: (n, v) => [`Of every $100 ${n} takes in, `, v, ' goes to paying its debts'], over: (n) => `the part of every $100 that goes to paying debts in ${n}`, note: () => 'Without the debts of utilities that pay for themselves.' },
  { id: 'pupils', key: 'students', name: 'Students', unit: () => 'students', room: 'schools', ask: 'students', from: 's', f: whole, how: '%', dated: true, now: (n, v, y) => [`${n} had `, v, ` ${v === '1' ? 'student' : 'students'} in fall ${y}`], over: (n) => `the number of students in ${n}`, note: () => 'Everybody enrolled in the fall, from the first to the last grade that is taught there.' },
  { id: 'student', key: 'school-spending', name: 'School money', unit: () => 'a student', room: 'schools', ask: 'per-student', from: 's', f: usd, how: '%', money: true, now: (n, v) => [`${n} spends `, v, ' a year on each student'], over: (n) => `what ${n} spends on each student`, note: () => `Day-to-day costs, without construction. ${LARGE}` },
  { id: 'class', key: 'students-per-teacher', name: 'Teachers', unit: () => 'students for each', room: 'schools', ask: 'class-size', from: 's', f: one, how: 'to', now: (n, v) => [`${n} has `, v, ' students for every teacher'], over: (n) => `the number of students for every teacher in ${n}`, note: () => `Classes can be larger or smaller than that. ${LARGE}` },
  { id: 'grad', key: 'graduation', name: 'Graduation', unit: () => 'in four years', room: 'schools', ask: 'graduation', from: 's', f: percent, how: 'to', near: true, now: (n, v) => ['', v, ` of students in ${n} finish high school in four years`], over: (n) => `the share of students who finish high school in four years in ${n}`, note: ({ least, hides }) => `Each state sets its own rules for a diploma.${least ? ` Classes of fewer than ${least} students aren’t in it.` : hides ? ' The state hides the rate of small classes.' : ''}` },
  { id: 'police', key: 'police', name: 'Police jobs', unit: people, room: 'police', ask: 'police-staff', f: one, how: '%', rate: true, now: (n, v, _, { officers }) => [`${n} has `, v, ` police ${officers ? 'officers' : 'jobs'} ${thousand}`], over: (n, { officers }) => `the number of police ${officers ? 'officers' : 'jobs'} ${thousand} in ${n}`, note: ({ officers }) => (officers ? 'Full-time officers who can arrest somebody. Cities that hire the sheriff often count none of their own.' : 'Office staff counts, too.') },
  { id: 'violent', key: 'violent-crime', name: 'Violent crime', unit: people, room: 'police', ask: 'crime', f: one, how: '%', rate: true, crime: true, dated: true, now: (n, v, y) => [`Police in ${n} counted `, v, ` violent crimes ${thousand} in ${y}`], over: (n) => `violent crime in ${n}`, each: ' for each resident', note: () => `Murder, rape, robbery and serious assault. ${RATES}` },
  { id: 'theft', key: 'property-crime', name: 'Property crime', unit: people, room: 'police', ask: 'property-crime', f: one, how: '%', rate: true, crime: true, dated: true, now: (n, v, y) => [`Police in ${n} counted `, v, ` thefts and break-ins ${thousand} in ${y}`], over: (n) => `property crime in ${n}`, each: ' for each resident', note: () => `Break-ins, thefts and stolen cars. ${RATES}` },
  { id: 'violent-few', key: 'violent-crimes', name: 'Violent crime', unit: (y) => `crimes in ${y}`, room: 'police', ask: 'crime', f: whole, how: 'to', few: true, crime: true, dated: true, now: (n, v, y) => [`Police in ${n} counted `, v, ` violent ${v === '1' ? 'crime' : 'crimes'} in ${y}`], over: (n) => `the number of violent crimes in ${n}`, note: () => 'A plain count, because in a place this small one crime changes a rate a lot.' },
  { id: 'theft-few', key: 'property-crimes', name: 'Property crime', unit: (y) => `crimes in ${y}`, room: 'police', ask: 'property-crime', f: whole, how: 'to', few: true, crime: true, dated: true, now: (n, v, y) => [`Police in ${n} counted `, v, ` ${v === '1' ? 'theft or break-in' : 'thefts and break-ins'} in ${y}`], over: (n) => `the number of thefts and break-ins in ${n}`, note: () => 'A plain count, because in a place this small one crime changes a rate a lot.' },
  { id: 'jobs', key: 'public-jobs', name: 'Public jobs', unit: people, room: 'hall', ask: 'staff', f: one, how: '%', rate: true, now: (n, v) => [`${n} has `, v, ` full-time workers ${thousand}`], over: (n) => `the number of full-time workers ${thousand} in ${n}`, note: () => 'Everybody who works full time for it, counted in March.' },
  { id: 'water', key: 'water', name: 'Drinking water', span: (y) => `${Number(y) - 5} to ${y}`, unit: () => 'violations', room: 'water', ask: 'water', f: whole, how: 'to', now: (n, v) => [`The water system of ${n} had `, v === '0' ? 'no' : v, ` ${v === '1' ? 'violation of a health rule' : 'violations of health rules'} in five years`], over: (n) => `the number of violations of health rules in ${n}`, note: () => 'Limits and treatment rules, October 2021 to September 2026. Missed tests aren’t in this number.' },
  { id: 'vote', key: 'voters', name: 'Registered voters', unit: (y) => `voted in ${y}`, room: 'hall', ask: 'voted', from: 'c', f: share, how: 'to', near: true, dated: true, now: (n, v, y, r) => ['', v, ` of ${listed(r)} voters in ${n} voted in ${y}`], over: (n, r) => `the share of ${listed(r)} voters who voted in ${n}`, note: ({ active }) => `The elections for president, in November. ${active ? 'Voters whose address the election office still has to check aren’t counted.' : 'Everybody on the list counts, also people who moved away and are still on it.'}` },
];
const byId = new Map(MEASURES.map((m) => [m.id, m]));
/** The survey prints no bill above this. */
export const MOST = 10_000;
export const FORMAT = 'e3';

/* ---------- days ---------- */

const QUARTER = /^(\d{4})-Q([1-4])$/, MONTHS = ['January', 'April', 'July', 'October'], ENDS = ['March 31', 'June 30', 'September 30', 'December 31'];
const starts = (y: string) => { const [, a, q] = QUARTER.exec(y) ?? []; return q ? `${a}-${String(Number(q) * 3 - 2).padStart(2, '0')}-01` : ''; };
const first = (y: string) => `${MONTHS[Number(QUARTER.exec(y)?.[2] ?? 1) - 1]} 1`;
/** Where a year stands on the line of years. */
export const when = (y: string): number => { const q = QUARTER.exec(y); return q ? Number(q[1]) + (Number(q[2]) - 1) / 4 : Number(y.slice(0, 4)); };
/** What stands under it. */
export const called = (v: Pick<View, 'rows'>, k: number): string => { const y = v.rows.y[k]!; return !QUARTER.test(y) ? y : k === v.rows.y.length - 1 ? `from ${first(y)}` : `until ${ENDS[Number(QUARTER.exec(y)![2]) - 1]}`; };

/* ---------- one view ---------- */

export type Mode = 'line' | 'years';
export type GroupId = 'state' | 'county' | 'size' | 'wide';
export interface Group { id: GroupId; key: string; name: string; /** "cities in Washington" */ of: string; /** One of them, whatever it is: "city", "city or village". */ one: string; idx: number[] }
/** What somebody wants to see. Whatever isn't there is left out, and the view takes the nearest that is. */
export interface Want { m?: string; mode?: Mode; g?: GroupId | string; /** The year, and the one that a change is counted from. */ year?: string; from?: string; pick?: string }
export interface View {
  m: Measure; rows: Rows; places: One[]; pool: Pool; /** Its number in the list. */ me: number;
  /** Whose number it is, as a sentence says it and as the picture does. `whose` is empty when it is the place's own. */ name: string; label: string; whose: string;
  gs: Group[]; g: Group; /** Everybody in the line, and one more that somebody chose from outside. */ all: number[];
  mode: Mode; /** The year. */ k: number; /** The years it has a number for, and the one that a change is counted from. */ ks: number[]; from: number; /** Two years are the line twice. */ two: boolean;
  pick: number; lo: number; hi: number; today: string;
  /** Of a whole state: how many more have less than all of these, and who says nothing about the others. What is usual counts them in and out, as over the street (usualOf in lights.ts). */ below: number; apart: Set<number>;
  /** What the middle one is called, on a door and in the picture: "typical Ohio town". */ usual: string;
}

const pools = new WeakMap<One[], Map<string, number>>();
const at = (list: One[], tail: string) => { let m = pools.get(list); if (!m) pools.set(list, (m = new Map(list.map((p, i) => [p[0], i])))); return m.get(tail) ?? -1; };
const tail = (id = '') => id.slice(id.indexOf('/') + 1);
const has = (r: Rows | undefined, i: number) => !!r?.r[i]?.some((x) => x !== null);

/** Whose number a page shows: the place's own, or the one of its schools or its county. */
function body(file: ExploreFile, who: Who, m: Measure): { pool: Pool; me: number; rows: Rows } | undefined {
  const taught = m.room === 'schools', tries: [Pool, string | undefined][] = taught ? [['schools', who.id], ['schools', who.s]] : [[who.pool, who.id], ...(m.from === 'c' ? [['county', who.c] as [Pool, string | undefined]] : [])];
  for (const [pool, id] of tries) { const rows = file.rows[`${m.id}.${pool}`], me = id ? at(file.places[pool], tail(id)) : -1; if (me >= 0 && has(rows, me)) return { pool, me, rows: rows! }; }
  return undefined;
}
/** Its name, and the county behind it where another one in the state has the same name. */
function parts(file: ExploreFile, pool: Pool, i: number): [name: string, county: string] {
  const [, name, , c] = file.places[pool][i]!, county = pool === 'county' ? '' : file.places.county[c]?.[1] ?? /, ([^,]+ County)$/.exec(name)?.[1] ?? '';
  return county && name.endsWith(`, ${county}`) ? [name.slice(0, -county.length - 2), county] : [name, ''];
}
/** What to call the body that a number belongs to, when it isn't the place itself. Two can have one name: the City of Groton lies in the Town of Groton, which runs its schools. And the
    schools of a county can be a system with a name of its own, or be only some of the schools in it. */
function named(file: ExploreFile, who: Who, pool: Pool, me: number): Pick<View, 'name' | 'label' | 'whose'> {
  const [end] = file.places[pool][me]!, [name, county] = parts(file, pool, me), kind = (['town', 'city', 'county'] as const).find((p) => at(file.places[p], end) >= 0);
  const say = (n: string) => `${/^(?:Town|City|Village) of |school system$/.test(n) ? 'the ' : ''}${n}${county && ` in ${county}`}`, full = (n: string) => `${n}${county && `, ${county}`}`;
  const system = pool === 'schools' && !!kind && parts(file, kind, at(file.places[kind], end))[0] !== name;
  if (end === tail(who.id) && !system) return { name: say(name), label: full(name), whose: '' };
  const label = system || name.toLowerCase() !== who.name.toLowerCase() ? name : kind === 'county' ? `${name} County` : kind ? `${upper(kind)} of ${name}` : `${name} schools`;
  return { name: say(label), label: full(label), whose: full(label) };
}
/** The numbers that this place has, in the order of the page. */
export const held = (file: ExploreFile, who: Who): Measure[] => MEASURES.filter((m) => { const own = body(file, who, m); return own && (!m.few || groups(file, m, own).length); });
/** Who has an explorer on its page, so that a link to somebody's view can lead there. */
export const PAGES: Pool[] = ['city', 'town'];

/** Whether the page of somebody in the line has the same number, so that a link can lead there. The second school system of a county has no page, and a state's own office can count
    in another way than the one that counted here. For a plain count of a place in another state nobody knows that here. */
export function linked(file: ExploreFile, v: View, i: number): boolean {
  const far = v.places !== file.places[v.pool], id = v.places[i]![0];
  if (!PAGES.includes(v.pool) || /^(?!schools\/)[^/]+\//.test(far ? tail(id) : id)) return false;
  if (far) return !v.m.few && !v.rows.own?.split(' ').includes(id.slice(0, 2));
  const [end, name] = v.places[i]!, pool = (['city', 'town', 'county'] as const).find((p) => at(file.places[p], end) >= 0) ?? 'schools';
  return PAGES.includes(pool) && held(file, { id: `x/${end}`, pool, name }).includes(v.m);
}

const SLUG = (s: string) => s.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
/** What a place is, in one letter. Among the cities of a state are also its villages, its boroughs and its incorporated towns. */
export const KINDS: Record<string, [one: string, many: string]> = { c: ['city', 'cities'], t: ['town', 'towns'], v: ['village', 'villages'], b: ['borough', 'boroughs'], s: ['township', 'townships'], l: ['plantation', 'plantations'], n: ['county', 'counties'], p: ['parish', 'parishes'] };
const ORDERED: Record<Exclude<Pool, 'schools'>, string> = { city: 'ctvb', town: 'tsl', county: 'npb' };
/** The word for a group comes from who is in it: whatever one in twenty of them is, and what this place is itself. Louisiana's parishes stand among the counties of the country. */
function words(pool: Pool, list: One[], kinds: string | undefined, idx: number[], me: number): { one: string; many: string } {
  if (pool === 'schools') return { one: 'district', many: idx.some((i) => !/(?:^|^\w\w\/)schools\//.test(list[i]![0])) ? 'school systems' : 'school districts' };
  const usual = ORDERED[pool][0]!, of = (i: number) => kinds?.[i] ?? usual, count = new Map<string, number>();
  for (const i of idx) count.set(of(i), (count.get(of(i)) ?? 0) + 1);
  const some = [...ORDERED[pool]].filter((k) => (count.get(k) ?? 0) * 20 >= idx.length || k === of(me)), all = some.map((k) => KINDS[k]![1]);
  return { one: listOr(some.map((k) => KINDS[k]![0])), many: all.length > 1 ? `${all.slice(0, -1).join(', ')} and ${all.at(-1)}` : all[0]! };
}
const listOr = (all: string[]) => (all.length > 1 ? `${all.slice(0, -1).join(', ')} or ${all.at(-1)}` : all[0]!);
/** The middle one of a group, in a reader's own words. "Middle town $2,442" was read as the name of a place by nine of nine, and near Dayton there is a Middletown (December 27, 2026). "Typical"
    is always the middle one of all that the sentence beside it names: half have more, and half have less. Where a state has towns that are something else than its cities, as New York has,
    each is called what it is. Nobody else tells a town from a village or a borough. */
function typical(file: ExploreFile, pool: Pool, g: Group): string {
  const towns = file.places.town.some((_, i) => (file.kinds?.town?.[i] ?? 't') === 't'), one = pool === 'schools' ? 'district' : pool === 'city' && !towns ? 'town' : pool === 'town' && / or /.test(g.one) ? 'town' : pool === 'county' && / or /.test(g.one) ? 'county' : g.one;
  return g.id === 'state' ? `typical ${file.state} ${one}` : g.id === 'county' ? `typical ${one} in ${g.name}` : 'typical for its size';
}
/** "cities and towns": what these places of one kind are called together. */
export const together = (file: ExploreFile, pool: Pool, idx: number[], me: number): string => words(pool, file.places[pool], file.kinds?.[pool], idx, me).many;
/** So many of its size have to be there, itself among them. */
const ENOUGH = 11, NEAR = 5;

/** Everybody who has a number. The same for every place of the state, so it is worked out once. So is what they are called together, by what this place is itself. */
const alls = new WeakMap<Rows, { idx: number[]; what: Map<string, ReturnType<typeof words>> }>();
function everybody(rows: Rows) {
  let all = alls.get(rows);
  if (!all) alls.set(rows, (all = { idx: Object.keys(rows.r).map(Number).filter((i) => has(rows, i)), what: new Map() }));
  return all;
}
/** Whether so many of them have a number in one of the years that this one has, itself among them. */
const sameYear = ({ r }: Rows, me: number, idx: number[], n: number) => r[me]!.some((x, k) => { let c = 0; return x !== null && idx.some((i) => r[i]?.[k] != null && ++c >= n); });
/** From half as many people to twice as many. */
const like = (a: number, b: number) => a >= b / 2 && a <= b * 2;
/** The groups of the last place, because somebody who looks at it asks for them again and again. */
let last: { rows: Rows; me: number; gs: Group[] } | undefined;
function groups(file: ExploreFile, m: Measure, own: { pool: Pool; me: number; rows: Rows }): Group[] {
  if (last?.rows !== own.rows || last.me !== own.me) last = { rows: own.rows, me: own.me, gs: grouped(file, m, own) };
  return [...last.gs];
}
function grouped(file: ExploreFile, m: Measure, { pool, me, rows }: { pool: Pool; me: number; rows: Rows }): Group[] {
  const list = file.places[pool], kinds = file.kinds?.[pool], mine = list[me]!, { idx, what } = everybody(rows), out: Group[] = [], own = kinds?.[me] ?? '', all = what.get(own) ?? what.set(own, words(pool, list, kinds, idx, me)).get(own)!, group = (where: string, some: number[], { one, many } = words(pool, list, kinds, some, me)) => ({ of: `${many} ${where}`, one, idx: some });
  const size = idx.filter((i) => like(list[i]![2], mine[2])), county = pool === 'county' ? undefined : file.places.county[mine[3]], near = county ? idx.filter((i) => list[i]![3] === mine[3]) : [], wide = file.wide[pool]?.[me];
  if (!m.few) out.push({ id: 'state', key: SLUG(file.state), name: file.state, ...group(`in ${file.state}`, idx, all) });
  if (!m.few && sameYear(rows, me, near, NEAR)) out.push({ id: 'county', key: SLUG(county![1]), name: county![1], ...group(`in ${county![1]}`, near) });
  /* Districts with as many students have as many students. */
  if (m.id === 'pupils') return out;
  /* A plain count stands only beside places of its size. Where the state has too few of them, they come from the whole country. */
  if (sameYear(rows, me, size, ENOUGH)) out.push({ id: 'size', key: 'its-size', name: 'Its size', ...group(`of its size in ${file.state}`, size) });
  else if (rows.us && wide?.[1].split(' ').includes(m.id)) out.push({ id: 'wide', key: 'its-size-in-the-country', name: 'Its size', ...group('of its size in the country', [me]), idx: [] });
  return out;
}
/** The file that a view of "Its size" needs, when this state has too few of them. */
export const wideFile = (v: View, file: ExploreFile): string => `/homes/explore/${v.pool}-${file.wide[v.pool]![v.me]![0]}.json`;
/** So many of the nearest in size stand beside a place in the whole country. */
const THIRTY = 30;
function fromWide(wide: WideFile, who: string, pool: Pool, m: Measure): ({ list: One[]; rows: Rows; me: number } & Pick<Group, 'of' | 'one' | 'idx'>) | undefined {
  const rows = wide.rows[m.id], list = wide.places.map(([id, name, size]): One => [id, name, size, -1]), me = at(list, who);
  if (!rows || me < 0 || !has(rows, me)) return undefined;
  /* The newest of its years that ten others of its size have, too, decides who stands there. */
  const size = list[me]![2], alike = Object.keys(rows.r).map(Number).filter((i) => i !== me && has(rows, i) && like(list[i]![2], size)), k = rows.r[me]!.findLastIndex((x, y) => x !== null && alike.filter((i) => rows.r[i]![y] != null).length >= ENOUGH - 1);
  const near = alike.filter((i) => rows.r[i]![k] != null).toSorted((a, b) => Math.abs(Math.log(list[a]![2] / size)) - Math.abs(Math.log(list[b]![2] / size))).slice(0, THIRTY);
  if (near.length < ENOUGH - 1) return undefined;
  const idx = [me, ...near], { one, many } = words(pool, list, wide.kinds, idx, me);
  return { list, rows, me, idx, one, of: `${many} of its size in the country` };
}

/** The last year that at least half as many have as the best year. */
const counts = new WeakMap<number[], number[]>();
function fullest(idx: number[], rows: Rows, ks: number[]): number | undefined {
  let all = counts.get(idx);
  if (!all) counts.set(idx, (all = rows.y.map((_, k) => idx.reduce((n, i) => n + +(rows.r[i]![k] != null), 0))));
  const half = Math.max(...all) / 2;
  return ks.findLast((k) => all[k]! >= half);
}
/** What `want` asks for, or the nearest to it that is there. `wide` is the file of its size, when it has come. */
export function view(file: ExploreFile, who: Who, want: Want, today: string, wide?: WideFile): View | undefined {
  const all = held(file, who), m = all.find((x) => x.id === want.m) ?? all[0];
  if (!m) return undefined;
  const own = body(file, who, m)!, gs = groups(file, m, own), state = file.places[own.pool];
  let g = gs.find((x) => x.id === want.g || x.key === want.g) ?? gs[0]!, { rows, me } = own, places = state;
  if (g.id === 'wide') {
    const far = wide && fromWide(wide, `${who.id.split('/')[0]}/${state[me]![0]}`, own.pool, m);
    if (far) { ({ rows, me } = far); places = far.list; g = { ...g, of: far.of, one: far.one, idx: far.idx }; gs[gs.findIndex((x) => x.id === 'wide')] = g; }
    /* Without its file it stands beside its state, and a plain count alone. */
    else g = gs[0]!.id === 'wide' ? { ...gs[0]!, idx: [me] } : gs[0]!;
  }
  /* A year in which nobody else of its size has a number has nobody to stand beside. */
  const mine = rows.r[me]!, own_ = rows.y.map((_, k) => k).filter((k) => mine[k] !== null), shared = g.idx.length > 1 ? own_.filter((k) => g.idx.some((i) => i !== me && rows.r[i]![k] != null)) : own_, ks = shared.length ? shared : own_;
  const mode: Mode = ks.length > 1 && want.mode === 'years' ? 'years' : 'line', asked = want.year ? rows.y.indexOf(want.year) : -1;
  /* The newest count can be a sample of a few places. The line opens on the last year that at least half as many have as the best year. Of a rate with its day it is the
     one that holds today. */
  const full = m.id === 'sales' ? holds(rows.y, ks, today) ?? ks[0]! : fullest(g.idx, rows, ks) ?? ks.at(-1)!, k = ks.includes(asked) ? asked : mode === 'line' ? full : ks.at(-1)!;
  const since = want.from ? rows.y.indexOf(want.from) : -1, from = since < k && ks.includes(since) ? since : ks[0]!;
  const chosen = want.pick ? at(places, want.pick) : -1, pick = chosen >= 0 && chosen !== me && has(rows, chosen) ? chosen : -1;
  const v: View = { m, rows, places, pool: own.pool, me, ...named(file, who, own.pool, own.me), gs, g, all: pick >= 0 && !g.idx.includes(pick) ? [...g.idx, pick] : g.idx, mode, k, ks, from, two: rows.y.length === 2, pick, lo: 0, hi: 1, today, below: (g.id === 'state' && file.below?.[`${m.id}.${own.pool}`]) || 0, apart: new Set(g.id === 'state' ? file.apart?.[`${m.id}.${own.pool}`] : []), usual: typical(file, own.pool, g) };
  return Object.assign(v, scale(v));
}
const read = (v: View, i: number, k: number): number | null => v.rows.r[i]?.[k] ?? null;
export { read as value };

/** Every number of a group, in order, for as long as somebody looks at it. */
const sorted = new WeakMap<number[], number[]>();
function flatOf(v: View): number[] {
  let all = sorted.get(v.g.idx);
  if (!all) { const some: number[] = []; for (const i of v.g.idx) for (const x of v.rows.r[i]!) if (x !== null) some.push(x); sorted.set(v.g.idx, (all = [...Float64Array.from(some).sort()])); }
  return all;
}
/** Both ways to look have one scale, so a light keeps its height when it leaves its place in the line and becomes its line through the years. One that is far out
    doesn't press all others down: it stands at the edge, and the page says so. */
function scale(v: View): { lo: number; hi: number } {
  const { m, rows } = v, own = rows.r[v.me]!.filter((x) => x !== null), pick = v.pick >= 0 ? rows.r[v.pick]!.filter((x) => x !== null) : [], flat = flatOf(v), q = (p: number) => flat[Math.min(flat.length - 1, Math.floor(p * flat.length))]!;
  let lo = 0, hi = Math.max(...own.map((x) => x * 1.06), ...pick, kept(v, rows.y.length - 1) ?? 0, Math.min(q(0.975), q(0.95) * 1.2));
  if (flat.at(-1)! <= hi * 1.3 || hi <= 0) hi = flat.at(-1)!;
  if (m.f === whole) hi = Math.max(1, hi);
  if (m.near) { lo = Math.min(...own, ...pick, q(0.02)); lo = Math.max(0, lo - ((hi - lo) * 0.12 || 1)); }
  return { lo, hi: lo + (hi - lo) * 1.16 || 1 };
}
/** Round numbers for the lines behind the picture. */
export function ticks(v: View, about: number): number[] {
  const raw = Math.max(v.m.f === whole ? 1 : 0, (v.hi - v.lo) / about), p = 10 ** Math.floor(Math.log10(raw)), step = [1, 2, 2.5, 5, 10].map((x) => x * p).find((x) => x >= raw) ?? raw, out: number[] = [];
  for (let n = Math.ceil(v.lo / step) * step; n <= v.hi - (v.hi - v.lo) * 0.015; n += step) if (n > v.lo || v.m.near) out.push(+n.toFixed(6));
  return out;
}

/** "$10,000 or more" is a limit and no number. */
export const most = (v: View, n: number) => v.m.id === 'bill' && n >= MOST;
export const says = (v: View, n: number) => (most(v, n) ? '$10,000 or more' : v.m.f(n));
/** What an amount of one year is in the dollars of another. */
const moved = (v: View, n: number, from: number, to: number) => (n * (v.rows.worth?.[from] ?? 1)) / (v.rows.worth?.[to] ?? 1);
/** Where the first amount would stand in each year if it had only kept up with inflation. Nothing for a number that is no money, or a limit. */
export function kept(v: View, k: number): number | null { const { from } = v, n = read(v, v.me, from)!; return v.m.money && v.rows.worth && v.ks.length > 1 && !most(v, n) ? moved(v, n, from, k) : null; }

/* ---------- beside others ---------- */

export interface Rank { less: number; same: number; more: number; n: number }
/** What is printed for everybody in one year. Each is written once, because a line of a thousand places asks for all of them with every step of its years. */
const prints = new WeakMap<Rows, string[][]>();
function printed(v: View, i: number, k: number): string {
  let all = prints.get(v.rows);
  if (!all) prints.set(v.rows, (all = []));
  const some = (all[k] ??= []);
  return (some[i] ??= says(v, read(v, i, k)!));
}
/** Below, above, or too close to tell. A survey is off by its margin, and what looks the same when it is printed is the same. */
function against(v: View, i: number, k: number): -1 | 0 | 1 | undefined {
  const x = read(v, i, k), mine = read(v, v.me, k)!;
  if (x === null) return undefined;
  const off = v.rows.m ? Math.hypot(v.rows.m[i]?.[k] ?? 0, v.rows.m[v.me]?.[k] ?? 0) : 0;
  return printed(v, i, k) === printed(v, v.me, k) || Math.abs(x - mine) <= off ? 0 : x < mine ? -1 : 1;
}
export function rank(v: View, k = v.k): Rank {
  let less = 0, same = 0, more = 0;
  for (const i of v.g.idx) { if (i === v.me) continue; const at = against(v, i, k); if (at === 0) same++; else if (at === -1) less++; else if (at === 1) more++; }
  return { less, same, more, n: less + same + more };
}
const ORDER = ['', 'second ', 'third '], tenths = (part: number, all: number) => Math.min(9, Math.floor((10 * part) / all));
/** ", more than in 8 of 10 cities in Washington". It never says more than it counted: 87% are 8 of 10. */
function place(v: View): string {
  const r = rank(v), { of } = v.g, n = r.n + 1;
  if (!r.n) return '';
  if (r.same > r.n / 2) return v.rows.m ? `. The survey can’t tell it from ${num(r.same)} of the other ${num(r.n)} ${of}` : `, as in ${num(r.same)} of the other ${num(r.n)} ${of}`;
  /* "No broken rule, less than in 7 of 10 cities" sounds like better water, and nobody can say that. */
  if (v.m.id === 'water' && !read(v, v.me, v.k)) return '';
  const a = tenths(r.less, r.n), b = tenths(r.more, r.n), nth = !r.same && !v.m.crime;
  if (nth && (r.more < 3 && n > 6 || !r.more)) return `, the ${ORDER[r.more]}highest of ${num(n)} ${of}`;
  if (nth && (r.less < 3 && n > 6 || !r.less)) return `, the ${ORDER[r.less]}lowest of ${num(n)} ${of}`;
  if (n < ENOUGH) return r.less >= r.more ? `, more than in ${r.less} of the other ${r.n} ${of}` : `, less than in ${r.more} of the other ${r.n} ${of}`;
  return a >= 6 ? `, more than in ${a} of 10 ${of}` : b >= 6 ? `, less than in ${b} of 10 ${of}` : `, close to the middle of ${num(n)} ${of}`;
}
/** So many officers or workers have to be there at the beginning, or one more of them is a trend. */
const LEAST = 20;
/** What became of a number from one year to another: in percent after inflation, or in points. Nothing where it can't be said: both ends of a survey are off, crimes come and
    go by chance, and a few officers more or less are no trend. */
function change(v: View, i: number): number | undefined {
  const { m, rows: r, from, k } = v, a = read(v, i, from), b = read(v, i, k);
  if (r.m || m.crime || a === null || b === null || (m.rate && (r.c?.[i]?.[from] ?? 0) < LEAST)) return undefined;
  /* What looks the same when it is printed stayed the same. */
  if (!m.money && printed(v, i, from) === printed(v, i, k)) return 0;
  return m.how === 'to' ? b - a : a > 0 ? b / moved(v, a, from, k) - 1 : undefined;
}
/** What the others did in the same years, unless the way of this one went up and down again, and when at least six of ten did the same: "After inflation, it rose less or fell in 8 of 10 cities in Ohio." Everybody who has both
    years counts, those with the same change, too. Each word stands for the sign of what it says: whoever fell is never said to have risen less. */
function meanwhile(v: View): string {
  const { m, rows: r, from } = v, mine = v.mode === 'years' && v.k !== from && !/^sales$/.test(m.id) ? change(v, v.me) : undefined, same = (x: number, y: number) => Math.abs(x - y) < 1e-9;
  if (mine === undefined || between(v) !== undefined) return '';
  const below = new Map<string, number>(), above = new Map<string, number>(), count = (all: Map<string, number>, did: string) => all.set(did, (all.get(did) ?? 0) + 1);
  let n = 0;
  for (const i of v.g.idx) {
    const x = i === v.me ? undefined : change(v, i);
    if (x === undefined) continue;
    n++;
    if (same(x, mine)) continue;
    if (x < mine) count(below, same(x, 0) ? 'stayed the same' : x > 0 ? 'rose less' : mine < 0 ? 'fell more' : 'fell');
    else count(above, same(x, 0) ? 'stayed the same' : x < 0 ? 'fell less' : mine > 0 ? 'rose more' : 'rose');
  }
  if (n < NEAR) return '';
  const of = `${v.g.of}${m.rate ? ` that had ${LEAST} ${m.id !== 'police' ? 'workers' : r.officers ? 'officers' : 'police jobs'} or more in ${r.y[from]}` : ''}`, sum = (all: Map<string, number>) => [...all.values()].reduce((a, b) => a + b, 0);
  const most_ = sum(below) >= sum(above) ? below : above, part = Math.floor((10 * sum(most_)) / n);
  if (part < 6) return same(mine, 0) ? '' : `That is an ordinary change among ${num(n + 1)} ${of}.`;
  /* "Fell less or rose" says one thing, and "rose or fell less" could be read as two. */
  const did = [...most_.keys()].sort((a, b) => Number(/ (?:less|more)$/.test(b)) - Number(/ (?:less|more)$/.test(a)) || Number(b.startsWith('stayed')) - Number(a.startsWith('stayed'))), words = did.length > 1 ? `${did.slice(0, -1).join(', ')} or ${did.at(-1)}` : did[0]!;
  /* With fewer than ten others the count itself is said, because "8 of 10" would be more than there are. */
  return `${m.money ? 'After inflation, it' : 'It'} ${words} in ${part === 10 ? `all ${num(n)} other` : n < 10 ? `${sum(most_)} of the other ${n}` : `${part} of 10`} ${of}.`;
}
/** A year between that says more than both ends do: 1, 5, 10 and 1 again is not "it stayed at 1". It has to lie beyond both, and by more than the ends lie apart. Money is held against
    each other in the dollars of one year, and has to have gone that way in the dollars that people paid, too, and not by a few of them. */
function between(v: View): number | undefined {
  const { m, ks, from, k } = v, now = read(v, v.me, k)!, then = read(v, v.me, from)!, real = (n: number, j: number) => moved(v, n, j, k), past = (x: number, a: number, b: number) => Math.max(x - Math.max(a, b), Math.min(a, b) - x), a = real(then, from);
  const top = Math.max(a, now), same = m.f(now) === m.f(then) || (m.how === '%' && Math.abs(now - a) < top * STILL / 100), room = m.few ? 0 : m.near ? (same ? 1 : 3) : top * (same ? 0.05 : 0.15);
  let best: number | undefined, far = same ? room : Math.max(room, Math.abs(now - a));
  for (const j of ks) { if (j <= from || j >= k) continue; const x = read(v, v.me, j)!, off = past(real(x, j), a, now); if (off > far && past(x, then, now) > (m.money ? room / 3 : 0) && m.f(x) !== m.f(now)) { best = j; far = off; } }
  return best;
}
/** Something stayed "at" a number when every year between is there and prints the same one, and "close to" it when each is within a twentieth of it, or within a point. A year
    that is missing between can have been anything. */
function steady(v: View): 'at' | 'close to' | undefined {
  const { m, rows: { y }, from, k } = v, now = read(v, v.me, k)!, room = m.few ? 0 : Math.min(Math.abs(now) * 0.05, m.near ? 1 : Infinity); let how: 'at' | 'close to' = 'at';
  for (let j = from; j <= k; j++) {
    const x = read(v, v.me, j);
    if (x === null || (j > from && when(y[j]!) - when(y[j - 1]!) > 1)) return undefined;
    if (m.f(x) === m.f(now)) continue;
    if (Math.abs(x - now) > room) return undefined;
    how = 'close to';
  }
  return how;
}
/** From least to most in one year. Where many have the same, the place stands in their middle. */
export function order(v: View, k = v.k): number[] {
  const mine = read(v, v.me, k), line = v.all.filter((i) => read(v, i, k) !== null).sort((a, b) => read(v, a, k)! - read(v, b, k)! || a - b), same = line.filter((i) => read(v, i, k) === mine);
  if (same.length > 1) { const start = line.indexOf(same[0]!); line.splice(line.indexOf(v.me), 1); line.splice(start + ((same.length - 1) >> 1), 0, v.me); }
  return line;
}
/** What the middle one has, where enough have a number for that year. Between a number and "$10,000 or more" there is none. */
export function middle(v: View, k: number): number | null {
  /* The count of those below is of the newest year. */
  const all = v.g.idx.filter((i) => !v.apart.has(i)).map((i) => read(v, i, k)).filter((x) => x !== null).sort((a, b) => a - b), below = k === v.rows.y.length - 1 ? v.below : 0, n = all.length + below, low = all[((n - 1) >> 1) - below], high = all[(n >> 1) - below];
  if (all.length < Math.max(NEAR, v.g.idx.length / 2) || low === undefined || high === undefined) return null;
  return most(v, high) ? (most(v, low) ? MOST : null) : v.m.f === whole ? low : (low + high) / 2;
}

/** Everybody in the line from most to least, with the place that each one has. Those with the same number share one. A survey can't tell neighbors apart, and nobody is the first
    in crime, so there the list has no places. */
export function inOrder(v: View): { i: number; place?: number }[] {
  const none = !!v.rows.m || v.m.crime; let place = 0, was = '';
  return order(v).toReversed().map((i, n) => { const t = printed(v, i, v.k); if (t !== was) { place = n + 1; was = t; } return none ? { i } : { i, place }; });
}

/* ---------- the sentence ---------- */

export type Said = [before: string, number: string, after: string];
/** What hardly moved, in percent. */
const STILL = 3;
/** As a part of the number: how far a year between may be from an amount that hardly changed, and how small a change and the margins of a survey have to be for that word. */
const CLOSE = 0.1, NEARLY = 0.05;
const past = (t: string) => t.replace(/ is $/, ' was ').replace(/ has $/, ' had ').replace(/ spends $/, ' spent ').replace(/ owes $/, ' owed ').replace(/ plans to spend $/, ' planned to spend ').replace(/ goes to /, ' went to ').replace(/ finish /, ' finished ');
/** The view in one sentence, or in two where the second belongs to the first. */
export function sentence(v: View): Said {
  const { m, name, rows: r, k, from } = v, y = r.y[k]!, last = k === r.y.length - 1, now = read(v, v.me, k)!, then = read(v, v.me, from)!;
  if (m.id === 'sales') return rateOf(v);
  if (m.id === 'pupils' && (v.mode === 'line' || k === from)) return enrolled(v);
  if (v.mode === 'line' || k === from) {
    const [a, n, b] = m.now(name, says(v, now), y, r), old = !last && !m.dated;
    return [old ? `In ${y}, ${/^(?:The|Of|Without) /.test(a) ? a[0]!.toLowerCase() + past(a).slice(1) : past(a)}` : upper(a), n, `${old ? past(b) : b}${place(v)}.`];
  }
  const since = last ? `Since ${r.y[from]}` : `From ${r.y[from]} to ${y}`, over = m.over(name, r), j = between(v), each = m.crime && m.rate ? ` ${thousand}` : '', alike = m.f(now) === m.f(then), stood = steady(v);
  if (r.m) return surveyed(v, since, over);
  if (m.money) return paid(v, since, over, j);
  if (j !== undefined) return [`${since}, ${over} went from ${m.f(then)} to ${m.f(read(v, v.me, j)!)} in ${r.y[j]}, and ${alike ? 'back' : 'then'} to `, m.f(now), `${each}.`];
  if (alike) return same(v, since, over, each);
  const path: Said = [`${since}, ${over} went from ${m.f(then)} to `, m.f(now), `${each}.`];
  if (m.crime) {
    /* Crimes come and go by chance. A percentage needs a hundred of them at the beginning, and a change that chance doesn't make. */
    const [a, b] = m.few ? [then, now] : [r.c?.[v.me]?.[from] ?? 0, r.c?.[v.me]?.[k] ?? 0], sure = beyond(a, b);
    if (!sure) return [path[0], path[1], `${path[2]} ${Math.max(a, b) < HUNDRED ? 'With so few crimes, chance alone can do that.' : 'Chance alone can do that.'}`];
    if (a < HUNDRED) return path;
  }
  if (m.how === 'to' || then <= 0 || (m.rate && (r.c?.[v.me]?.[from] ?? 0) < LEAST)) return path;
  const more_ = Math.round((100 * (now - then)) / then), little = Math.abs(more_) < STILL;
  if (more_ >= TIMES || (little && !stood)) return path;
  if (little) return [`${since}, ${over}${last ? ' has' : ''} `, 'hardly changed', `${m.each ?? ''}.`];
  return [`${since}, ${over} ${last ? (more_ > 0 ? 'has grown' : 'has fallen') : more_ > 0 ? 'grew' : 'fell'} `, `${Math.abs(more_)}%`, `${m.each ?? ''}.`];
}
/** How many students, and how many five years before: "Dayton City School District had 12,050 students in fall 2025, and 12,873 in fall 2020." Nobody is compared here, because a large district is
    not more of anything. */
function enrolled(v: View): Said {
  const { m, name, rows: { y }, k } = v, [a, n, b] = m.now(name, says(v, read(v, v.me, k)!), y[k]!, v.rows), before = y.indexOf(String(Number(y[k]) - 5)), was = before < 0 ? null : read(v, v.me, before);
  return [upper(a), n, `${b}${was === null ? '' : `, and ${says(v, was)} in fall ${y[before]}`}.`];
}
/** Both years have the same number. It stayed there, or close to it, only when every year between did. Otherwise the two years are named, and nothing is said about the others. */
const same = (v: View, since: string, over: string, each: string, more = ''): Said => (steady(v) ? [`${since}, ${over} ${v.k === v.rows.y.length - 1 ? 'has stayed' : 'stayed'} ${steady(v)} `, says(v, read(v, v.me, v.k)!), `${each}.${more}`] : [`${upper(over)} was ${says(v, read(v, v.me, v.from)!)} in ${v.rows.y[v.from]} and `, says(v, read(v, v.me, v.k)!), ` in ${v.rows.y[v.k]}${each}.${more}`]);
/** From here on "times as much" says it better than a percentage. */
const TIMES = 200;
const more = (change: number, than = '') => (change >= TIMES ? ` After inflation, that is ${fixed(change / 100 + 1)} times as much${than && than.replace(' than', ' as')}.` : ` After inflation, that is ${Math.abs(change)}% ${change > 0 ? 'more' : 'less'}${than}.`);
/** An amount through the years, first in the dollars that people really paid, because those stood on their bills. What inflation makes of it is said in the same breath, and
    "less" never stands without it. */
function paid(v: View, since: string, over: string, j: number | undefined): Said {
  const { m, rows: r, k, from } = v, now = read(v, v.me, k)!, then = read(v, v.me, from)!, each = m.each ?? '', before = moved(v, then, from, k), change = Math.round((100 * (now - before)) / before), little = Math.abs(change) < STILL;
  if (j !== undefined) return [`${since}, ${over} went from ${m.f(then)} to ${m.f(read(v, v.me, j)!)} in ${r.y[j]}, and ${m.f(now) === m.f(then) ? 'back' : 'then'} to `, m.f(now), `${each}.${then <= 0 ? '' : little ? ` After inflation, that is about as much as in ${r.y[from]}.` : more(change, ` than in ${r.y[from]}`)}`];
  /* The years between went another way after inflation, though not in the dollars that people paid: then only the two ends are alike. */
  const calm = v.ks.every((q) => q <= from || q >= k || Math.abs(moved(v, read(v, v.me, q)!, q, k) / now - 1) <= CLOSE);
  const after = then <= 0 ? '' : little ? (calm ? ' After inflation, that is hardly a change.' : ` After inflation, that is about as much as in ${r.y[from]}.`) : more(change);
  return m.f(now) === m.f(then) ? same(v, since, over, each, after) : [`${since}, ${over} went from ${m.f(then)} to `, m.f(now), `${each}.${after}`];
}
/** The same from a survey, whose two numbers can both be off. Nobody knows how far a limit is from anything. */
function surveyed(v: View, since: string, over: string): Said {
  const { rows: r, k, from } = v, now = read(v, v.me, k)!, then = read(v, v.me, from)!, off = [from, k].map((j) => r.m![v.me]?.[j] ?? 0) as [number, number], top = [then, now].filter((n) => most(v, n)).length;
  if (top === 2) return same(v, since, over, '');
  if (top) return [`${since}, ${over} went from ${says(v, then)} to `, says(v, now), '.'];
  const before = moved(v, then, from, k), more_ = now - before, percent_ = Math.round((100 * more_) / before), wide = Math.hypot((off[0] * before) / then, off[1]);
  const went = (after: string): Said => (says(v, now) === says(v, then) ? same(v, since, over, '', after) : [`${since}, ${over} went from ${says(v, then)} to `, says(v, now), `.${after}`]);
  if (Math.abs(more_) > wide && percent_) return went(more(percent_));
  if (Math.max(Math.abs(more_), wide) < now * NEARLY) return went(' After inflation, that is hardly a change.');
  return Math.abs(now - then) > Math.hypot(...off) ? went(' The survey can’t say if that is more or less than inflation.') : [`The survey has ${says(v, then)} for ${r.y[from]} and `, says(v, now), ` for ${r.y[k]} as ${over}. It is too rough here to say if anything changed.`];
}
/** The rate that holds today, of a number that changes on its day. */
const holds = (y: string[], ks: number[], today: string) => ks.filter((k) => !(starts(y[k]!) > today)).at(-1);
/** The day of a rate, wherever its number stands: nothing when it holds today, "from January 1" when it is on its way, and "until December 31" when it is over. */
export function dayOf(y: string[], ks: number[], k: number, today: string): string { return !QUARTER.test(y[k]!) || k === holds(y, ks, today) ? '' : starts(y[k]!) > today ? `from ${first(y[k]!)}` : `until ${ENDS[Number(QUARTER.exec(y[k]!)![2]) - 1]}`; }
/** A rate has its day. Today's is the number, and the coming one stands beside it with its day, as in the answer. Both turn on that day by themselves. */
function rateOf(v: View): Said {
  const { name, k, today, m, rows: { y } } = v, now = read(v, v.me, k)!, was = k ? read(v, v.me, k - 1) : null, next = read(v, v.me, k + 1), day = first(y[k]!), coming = dayOf(y, v.ks, k, today).startsWith('from'), the = `the sales tax in ${name}`;
  if (v.mode === 'years' && was !== null) {
    const both = v.g.idx.filter((i) => read(v, i, k) !== null && read(v, i, k - 1) !== null), still = both.filter((i) => read(v, i, k) === read(v, i, k - 1)).length;
    const others = still ? `. It ${coming ? 'stays' : 'stayed'} the same in ${still === both.length ? 'all' : `${num(still)} of`} ${num(both.length)} ${v.g.of}.` : `. It ${coming ? 'changes' : 'changed'} in all ${num(both.length)} ${v.g.of}.`;
    return was === now ? [`On ${day}, ${the} ${coming ? 'stays' : 'stayed'} at `, m.f(now), others] : [`On ${day}, ${the} ${coming ? 'goes' : 'went'} ${now > was ? 'up' : 'down'} from ${m.f(was)} to `, m.f(now), others];
  }
  if (coming) return was === null ? [`From ${day}, ${the} is `, m.f(now), `${place(v)}.`] : was === now ? [`On ${day}, ${the} stays at `, m.f(now), `${place(v)}.`] : [`On ${day}, ${the} goes from ${m.f(was)} to `, m.f(now), `${place(v)}.`];
  if (dayOf(y, v.ks, k, today)) return [`${upper(dayOf(y, v.ks, k, today))}, ${the} was `, m.f(now), `${place(v)}.`];
  return [`${upper(the)} is `, m.f(now), `${place(v)}.${next !== null && next !== now ? ` On ${first(y[k + 1]!)} it goes to ${m.f(next)}.` : was !== null && was !== now ? ` It was ${m.f(was)} ${called(v, k - 1)}.` : ''}`];
}
/** What belongs under the sentence, in a line: how its change stands beside others, who isn't in it when that is more than a tenth of them, and who stands beyond the
    picture. */
export function under(v: View): string {
  const { m, g, k } = v, n = rank(v).n + 1, all = g.id === 'state' ? v.places.length : g.idx.length, out: string[] = [], far = v.mode === 'line' ? v.all.filter((i) => i !== v.me && (read(v, i, k) ?? 0) > v.hi) : [];
  if (m.id === 'water') out.push(LEAD);
  if (meanwhile(v)) out.push(meanwhile(v));
  if (m.rate) out.push('Only places with 2,500 people or more.'); else if (n < all * 0.9) out.push(`${num(n)} of ${num(all)} have this number.`);
  /* It opens at an older year than its newest where too few others have that one. Then the newest is said, too, because the answers below have it. Whoever chooses an older year by
     themselves reads nothing of the kind: the others have the newest one. */
  const last = v.ks.at(-1)!;
  if (v.mode === 'line' && k < last && m.id !== 'sales' && k === fullest(g.idx, v.rows, v.ks)) out.push(`In ${v.rows.y[last]} it was ${says(v, read(v, v.me, last)!)}, and too few others were counted.`);
  if (far.length) { const top = far.reduce((a, i) => (read(v, i, k)! > read(v, a, k)! ? i : a)), x = read(v, top, k)!; out.push(`${far.length === 1 ? 'One has' : `${num(far.length)} have`} more than the picture shows, up to ${says(v, x)}${most(v, x) ? '' : ` in ${v.places[top]![1]}`}.`); }
  return out.join(' ');
}
/** Who counted it, and what is in it. */
export const source = (v: View): [by: string, holds: string] => [v.rows.by, v.m.note(v.rows)];

/* ---------- its address ---------- */

/** "property-tax/since-2002/king-county/bellevue", for what follows the # of a page. */
export function address(v: View): string {
  const y = v.rows.y[v.k]!.toLowerCase(), last = v.k === v.ks.at(-1);
  return [v.m.key, v.mode === 'years' ? `since-${v.rows.y[v.from]!.toLowerCase()}${last ? '' : `-to-${y}`}` : `in-${y}`, v.g.key, ...(v.pick >= 0 ? [v.places[v.pick]![0].replaceAll('/', '~')] : [])].join('/');
}
/** What an address asks for, or nothing when it is about something else on the page. */
export function wanted(hash: string): Want | undefined {
  let text = hash.replace(/^#/, '');
  /* Somebody can cut an address off in the middle of a sign. */
  try { text = decodeURIComponent(text); } catch { /* Then it is read as it is. */ }
  const [key, span = '', g, pick] = text.split('/'), m = MEASURES.find((x) => x.key === key);
  if (!m) return undefined;
  const [, a, b] = /^(?:since-(.+?)(?:-to-(.+))?)$/.exec(span) ?? [], year = (a ? b : /^in-(.+)$/.exec(span)?.[1])?.toUpperCase();
  return { m: m.id, mode: a ? 'years' : 'line', ...(a && { from: a.toUpperCase() }), ...(year && { year }), ...(g && { g }), ...(pick && { pick: pick.replaceAll('~', '/') }) };
}

/* ---------- what stands in the page before its program comes ---------- */

const W = 86, H = 22;
/** A number through the years in the size of a word. Two years are two bars from zero, and one year is where it stands in the line. */
function spark(rows: Rows, me: number, how: Measure): string {
  const mine = rows.r[me]!, own = mine.flatMap((x, k) => (x === null ? [] : [[when(rows.y[k]!), x] as const])), n = (x: number) => +x.toFixed(1);
  if (own.length === 2) { const top = Math.max(own[0]![1], own[1]![1]) || 1, bar = (i: 0 | 1) => Math.max(2, (own[i]![1] / top) * 18); return `<rect x="1" y="${n(H - bar(0))}" width="12" height="${n(bar(0))}" opacity=".5"/><rect x="17" y="${n(H - bar(1))}" width="12" height="${n(bar(1))}"/>`; }
  if (own.length > 2) {
    const all = own.map(([, x]) => x), lo = Math.min(...all), hi = Math.max(...all), a = own[0]![0], b = own.at(-1)![0], points = own.map(([x, y]) => [n(3 + ((x - a) / (b - a)) * (W - 6)), hi === lo ? H / 2 : n(H - 4 - ((y - lo) / (hi - lo)) * (H - 8))] as const), end = points.at(-1)!;
    return `<polyline points="${points.map((p) => p.join()).join(' ')}" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round" stroke-linecap="round"/><circle cx="${end[0]}" cy="${end[1]}" r="3.2"/>`;
  }
  let less = 0, same = 0, all = 0;
  const k = mine.findIndex((x) => x !== null), here = how.f(mine[k]!);
  for (const r of Object.values(rows.r)) { const x = r[k] ?? null; if (x === null) continue; all++; if (how.f(x) === here) same++; else if (x < mine[k]!) less++; }
  return `<path d="M0 ${H - 6}h${W}" stroke="currentColor" stroke-width="1.6" opacity=".6"/><circle cx="${n(4 + ((less + same / 2) / (all || 1)) * (W - 8))}" cy="${H - 6}" r="4"/>`;
}
/** What a tile says is what the answer says today. A rate that is on its way stands beside it with its day. */
function tile(file: ExploreFile, who: Who, m: Measure, today: string): { n: string; unit: string; day: string; rows: Rows; me: number; tail: string; whose: string } {
  const { rows, me, pool } = body(file, who, m)!, { y } = rows, mine = rows.r[me]!, ks = mine.flatMap((x, i) => (x === null ? [] : [i])), here = m.id === 'sales' ? holds(y, ks, today) : undefined, k = here ?? view(file, who, { m: m.id }, today)!.k, x = mine[k]!, next = here === undefined ? null : mine[here + 1] ?? null, jan = (q: string) => first(q).replace('January', 'Jan'), day = dayOf(y, ks, k, today).replace('January', 'Jan');
  /* Where the line stands at an older year than the newest, its number says so. */
  const unit = m.id !== 'sales' ? `${m.unit(y[k]!)}${k < ks.at(-1)! && !m.unit(y[k]!).includes(y[k]!) ? ` in ${y[k]}` : ''}` : day || (next !== null && next !== x ? `${m.f(next)} on ${jan(y[k + 1]!)}` : m.unit(y[k]!));
  return { rows, me, day, tail: file.places[pool][me]![0], whose: named(file, who, pool, me).whose, n: m.id === 'bill' && x >= MOST ? '$10,000+' : m.f(x), unit: x === 1 ? unit.replace(/^(crime|violation)s/, '$1') : unit };
}
/** Whether /ask has this answer for that place itself. */
export type Answered = (ask: string, id: string) => boolean;
/** The numbers that its page shows. Where a town has an answer of its own, such as "less than $200", its county's number would only contradict it. */
const here = (file: ExploreFile, who: Who, answered: Answered): Measure[] => held(file, who).filter((m) => !(m.ask && who.pool !== 'county' && body(file, who, m)!.pool === 'county' && answered(m.ask, who.id)));
/** What stands on a building: the number that its press opens, as the explorer prints it, and from which row and year. Nothing where the explorer has none for this answer. */
export function stands(file: ExploreFile, who: Who, room: string, ask: string, today: string, answered: Answered): { n: string; row: string; year: string; county: boolean; rows: Rows; /** There is a newer one. */ older: boolean; /** "typical Ohio town $1,652": the middle one of the group that the sentence under the building names. Nothing where it compares with nobody. */ typical?: string } | undefined {
  const m = here(file, who, answered).find((x) => x.room === room && (x.rate && !COUNTED.has(x.id) ? `${x.ask}-rate` : x.ask) === ask);
  if (!m) return undefined;
  const t = tile(file, who, m, today), v = view(file, who, { m: m.id }, today)!, mid = (v.mode === 'line' || v.k === v.from) && place(v) ? middle(v, v.k) : null;
  return { n: t.n, ...(mid !== null && { typical: `${v.usual} ${says(v, mid)}` }), row: `${m.id}.${v.pool}`, year: t.rows.y[v.k]!, county: v.pool === 'county' && who.pool !== 'county', rows: t.rows, older: t.rows.r[t.me]!.findLastIndex((x) => x !== null) > v.k };
}
/** The year on which it opens one of its numbers. */
export function opensIn(file: ExploreFile, who: Who, id: string, today: string): string | undefined { const v = view(file, who, { m: id }, today); return v?.m.id === id ? v.rows.y[v.k] : undefined; }
/** The answers that the explorer has on this page. The rest of the page doesn't say them again in another way: one number for one thing. */
export const shows = (file: ExploreFile, who: Who, answered: Answered): Set<string> => new Set(here(file, who, answered).flatMap((m) => (m.ask && !COUNTED.has(m.id) ? [m.ask] : [])));
/** The years behind a number, for the tile of the one that is open: its number stands in the sentence right under it. */
function span({ y, r }: Rows, me: number, day: string): string {
  const all = y.filter((_, k) => r[me]![k] !== null), a = all[0]!, b = all.at(-1)!;
  return QUARTER.test(b) ? (all.length > 1 ? `before and after ${first(b).replace('January', 'Jan')}` : day || 'now') : all.length === 1 ? `in ${a}` : `${a} ${all.length === 2 ? 'and' : 'to'} ${b}`;
}
/** Who works there is a count in the answers and a rate here, so the answers say it, too. */
const COUNTED = new Set(['jobs', 'police']);
/** What a building opens: the number that stands on it, or else its first one. */
export const behind = <T extends Pick<Measure, 'id' | 'room' | 'ask'>>(all: T[], room: string, sign = ''): T | undefined => { const here = all.filter((m) => m.room === room); return here.find((m) => m.ask === sign.replace(/-rate$/, '')) ?? here[0]; };
/** The explorer, as finished HTML: for each building of the street its numbers, each with the way to its answer, the first sentence, and the room for the picture.
    `open` is the building that is open, and `sign` the answer on it. Its numbers are the ones in sight, and styles/explore.css goes on from there without a program. A building with one number has
    nothing to choose from. Where the open one has none, all of them are in sight. Nothing when there is no number at all.
    `answered` says if an answer of that name is there, for the place itself, its schools or its county. */
export function explorer(file: ExploreFile, who: Who, today: string, answered: Answered, open = '', sign: (room: string) => string | undefined = () => undefined): string {
  const all = here(file, who, answered), first_ = (room: string) => view(file, who, { m: behind(all, room, sign(room))?.id }, today), v = first_(open), state = who.id.split('/')[0]!;
  if (!v) return '';
  const tiles = (m: Measure, once: string) => {
    const t = tile(file, who, m, today), to = m.ask && answered(m.ask, `${state}/${t.tail}`) ? linkTo(`${state}/${t.tail}`, m.ask) : `#${m.key}`, years = esc(m.span?.(t.rows.y.at(-1)!) ?? span(t.rows, t.me, t.day));
    /* "0 violations" reads as good water, and too much lead isn't counted as a broken rule (lead.ts). There is no room here to say so, so the tile says the years, and its press the rest. */
    const says_ = m.id === 'water' && t.n === '0' ? `<small>${years}</small>` : `<span class="ex-what1"><strong>${esc(t.n)}</strong> <small>${esc(t.unit)}</small></span><small class="ex-span">${years}</small>`;
    return `<a class="ex-tile"${to.startsWith('#') ? ` id="${m.key}"` : ''} href="${esc(to)}" data-m="${m.id}" data-key="${m.key}" data-room="${m.room}"${m === v.m ? ' aria-current="true"' : ''}><b>${esc(nameFor(m, t.rows))}</b> ${says_}${t.whose && t.whose !== once ? ` <small class="ex-whose">${esc(t.whose)}</small>` : ''}<svg viewBox="0 0 ${W} ${H}" fill="currentColor" aria-hidden="true">${spark(t.rows, t.me, m)}</svg></a>`;
  };
  /* Whose numbers they are stands over all of them, or under the one that isn't the place's own. */
  const whose = (m: Measure) => { const own = body(file, who, m)!; return named(file, who, own.pool, own.me).whose; };
  const rows = [...new Set(all.map((m) => m.room))].map((room) => { const some = all.filter((m) => m.room === room), once = some.every((m) => whose(m) === whose(some[0]!)) ? whose(some[0]!) : ''; return `<div class="ex-what${some.length === 1 ? ' solo' : ''}" data-of="${room}">${once ? `<p class="ex-whose">${esc(once)}</p>` : ''}<div class="ex-line">${some.map((m) => tiles(m, once)).join('')}</div></div>`; }).join(''), [by, holds_] = source(v);
  /* Under each building stands its sentence at once, before the program and its numbers are there. The first one is the one that the program goes on with. */
  const top = (w: View, of = '') => { const [a, n, b] = sentence(w); return `<div class="wrap ex-top${of && ' ex-first'}"${of && ` data-of="${of}"`}><p class="ex-say">${esc(a)}<span class="n">${esc(n)}</span>${esc(b)}</p><p class="ex-sub">${esc(under(w))}</p></div>`; }, tops = top(v) + [...new Set(all.map((m) => m.room))].filter((room) => room !== v.m.room).map((room) => top(first_(room)!, room)).join('');
  const mine = all.filter((m) => m.room === open), row = v.m.room !== open || mine.length > 1, tall = mine.some((m) => whose(m));
  return `<section class="ex${row ? ' tabbed' : ''}${tall ? ' tall' : ''}${v.ks.length < 3 ? ` y${v.ks.length}` : ''}${v.m.room === open ? '' : ' all'}" id="numbers" aria-label="Key numbers" data-ex="${esc(who.id)}" data-pool="${who.pool}" data-name="${esc(who.name)}" data-open="${v.m.room}"${who.s ? ` data-s="${esc(who.s)}"` : ''}${who.c ? ` data-c="${esc(who.c)}"` : ''}>${tops}<div class="ex-rows" data-drawn data-one>${rows}</div><p class="wrap ex-late" role="status">The picture didn’t load. Each number leads to its answer.</p><div class="ex-room" data-drawn data-one></div><div class="wrap ex-from"><p>${esc(by)}</p><details class="fold"><summary>What is in it, and all of them</summary><p>${esc(holds_)} “Typical” is the middle one: half have more, and half have less.</p></details></div></section>`;
}
export { byId as measures };
