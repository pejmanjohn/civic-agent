/* Everything the payment pages work out from build/site/payments. Build time only. */
import { readdirSync } from 'node:fs';
import { resolve } from 'node:path';
import { type Chart, type Point, type Series } from '../charts/index.ts';
import { load, payments } from '../data.ts';
import { words } from './format.ts';
import { agencyWords, purpose, tidy, upper } from './payee-names.ts';

export interface Amount { name: string; amount: number; display: string }
export interface PayeeYear { status: 'final' | 'partial'; data_through: string | null; amount: number | null; display: string | null; top_agencies: Amount[]; top_kinds: Amount[] }
export interface Payee {
  name: string; slug: string; total: number; latest_full_year_amount: number | null; reviewed: boolean; raw_names: string[];
  notes: { period: string; kind: string; note: string }[]; full_years: string[]; years: Record<string, PayeeYear>;
  kind: string | null; description: string | null; flag: string | null; evidence_url: string | null;
  display: { total: string; latest_full_year_amount: string | null }; top_agencies: Amount[]; top_kinds: Amount[];
  /** The name with ordinary capital letters. */
  title: string;
}

const FOLDER = resolve(process.env.SITE_DATA ?? '../build/site', 'payments');
let cache: Payee[] | undefined;
/** The 2,000 largest, most money first. */
export const payees = (): Payee[] => (cache ??= readdirSync(FOLDER).filter((f) => f.endsWith('.json'))
  .map((f) => { const p = load<Payee>(`payments/${f}`); return { ...p, title: tidy(p.name) }; }).sort((a, b) => b.total - a.total));
export const payee = (name: string): Payee => {
  const found = payees().find((p) => p.name === name);
  if (!found) throw new Error(`${name} is not among the largest recipients any more`);
  return found;
};

interface Shard { rows: [name: string, total: number, latest: number | null, slug: string | null][] }
let names: Shard['rows'] | undefined;
/** Every organization on the list, down to $25,000 in all. */
export const listed = () => (names ??= load<{ shards: string[] }>('payments/search/index.json').shards.flatMap((s) => load<Shard>(`payments/search/${s}.json`).rows));

export const FULL = () => payees()[0].full_years;
export const LAST = () => FULL().at(-1)!;
export const BEFORE = () => FULL().at(-2)!;
export const amount = (p: Payee, year: string) => p.years[year]?.amount ?? 0;

/** "FY2026" becomes "the year ending June 2026". The state's year runs July through June. */
export const yearWords = (fy: string) => `the year ending June ${fy.slice(2)}`;
/** "July 2025 to June 2026" */
export const span = (fy: string) => `July ${Number(fy.slice(2)) - 1} to June ${fy.slice(2)}`;
const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
/** The partial year, in words: "July through November 2026". */
export function soFar(): { year: string; words: string } | undefined {
  const last = Object.entries(payments()).at(-1)!;
  if (last[1].status !== 'partial') return undefined;
  const [y, m] = last[1].data_through!.split('-').map(Number), from = Number(last[0].slice(2)) - 1;
  return { year: last[0], words: from === y ? `July through ${MONTHS[m - 1]} ${y}` : `July ${from} through ${MONTHS[m - 1]} ${y}` };
}

let order: number[] | undefined;
/** Place among everyone listed, by the last full year. 1 is the most. */
export function rank(value: number): number {
  order ??= listed().flatMap((r) => (r[2] ? [r[2]] : [])).sort((a, b) => b - a);
  return order.findIndex((v) => v <= value + 0.005) + 1;
}
const SMALL = ['no', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine', 'ten'];
/** "six", "Six others", "307". */
export const few = (n: number, start = false) => { const t = SMALL[n] ?? words(n, 'count'); return start ? upper(t) : t; };
export const ordinal = (n: number) => { const t = n % 100, s = t > 10 && t < 14 ? 'th' : ['th', 'st', 'nd', 'rd'][n % 10] ?? 'th'; return `${n.toLocaleString('en-US')}${s}`; };

/* ---------- what it is ---------- */

const KINDS: Record<string, { what: string; many: string }> = {
  'health insurer': { what: 'A health insurer', many: 'Health insurers' },
  'home care': { what: 'A home care company', many: 'Home care companies' },
  'state agency or internal fund': { what: 'Part of state government', many: 'State agencies and accounts' },
  'local government': { what: 'A local government', many: 'Local governments' },
  'tribal government': { what: 'A tribal government', many: 'Tribal governments' },
  'school or college': { what: 'Public education', many: 'Schools and colleges' },
  'hospital or clinic': { what: 'A hospital, clinic or health system', many: 'Hospitals and clinics' },
  construction: { what: 'A construction or engineering company', many: 'Construction and engineering companies' },
  technology: { what: 'A technology company', many: 'Technology companies' },
  nonprofit: { what: 'A nonprofit', many: 'Nonprofits' },
};
/** A few words for lists. "Other company" says nothing, so it says nothing. */
export const kindWords = (p: Payee) => (p.kind && KINDS[p.kind] ? KINDS[p.kind].what : undefined);
export const kindMany = (p: Payee) => (p.kind && KINDS[p.kind] ? KINDS[p.kind].many : undefined);
export const isState = (p: Payee) => p.kind === 'state agency or internal fund';

/** The reviewed description with the state's double wording taken out. */
export const description = (p: Payee) => p.description
  ?.replace('records payments for direct payments for services to clients', 'pays it directly for services to clients')
  .replace('records payments for grants, benefits or other client services', 'pays it grants, benefits or other client services')
  .replace(/\bunder the BH\/CH label\b/, 'under a health benefits label');

/** Facts about a recipient from an official page, where the reviewed description says too little. */
const MORE: Record<string, { text: string; href: string; label: string }> = {
  'Public Consulting Group': {
    text: 'The Health Care Authority hired this company to hand out Medicaid incentive money to health organizations. So these amounts include money meant for others.',
    href: 'https://www.hca.wa.gov/assets/financial-executor-faq.pdf', label: 'What the agency says it does',
  },
};
export const more = (p: Payee) => MORE[p.name];

/** Each different note once. The same note is filed for every year. */
export const notes = (p: Payee) => [...new Set(p.notes.map((n) => n.note))];

/* ---------- charts ---------- */

const index = load<{ 'wa/about-income-and-inflation': Record<string, { periods: Record<string, { value?: number }> }> }>('state.json')['wa/about-income-and-inflation']['wa/about-income-and-inflation/cpi_us'].periods;
export const prices = (years: string[]): Series => ({ name: 'Prices', points: years.flatMap((y) => (index[y]?.value ? [{ label: y, value: index[y].value! }] : [])) });

/** Paid in every full year, with no year more than two and a half times its neighbor. Only then does a
    line for keeping up with prices say something. */
export function steady(p: Payee): boolean {
  const all = p.full_years.map((y) => amount(p, y)), now = soFar();
  return !(now && amount(p, now.year) > all.at(-1)!) && all.every((v) => v > 0) && all.every((v, i) => !i || Math.max(v / all[i - 1], all[i - 1] / v) < 2.5);
}

const active = (p: Payee) => p.full_years.filter((y) => amount(p, y) > 0);
/** The last full year with a payment. */
export const lastYear = (p: Payee) => active(p).at(-1)!;
export const firstYear = (p: Payee) => active(p)[0];

export function yearsChart(p: Payee): Chart {
  const now = soFar(), last = lastYear(p), at = p.full_years.indexOf(firstYear(p));
  const from = Math.min(at, Math.max(0, p.full_years.length - 5)), shown = p.full_years.slice(from);
  const partial = now && p.years[now.year]?.amount ? [{ label: now.year, value: p.years[now.year].amount!, partial: true, note: `${now.words} only` }] : [];
  const points: Point[] = [...shown.map((y) => ({ label: y, value: amount(p, y), highlight: y === last, more: p.years[y]?.amount == null ? ['No payment in the checkbook'] : [] })), ...partial];
  const base = { unit: 'usd' as const, source_ids: ['wa/payments'], title: `Paid to ${p.title} each fiscal year` };
  if (steady(p)) return { ...base, kind: 'pace', look: 'columns', verb: 'paid', series: [{ name: 'Payments', points: points.map(({ highlight, more, ...q }) => q) }], prices: prices(p.full_years), source_ids: ['wa/payments', 'wa/about-income-and-inflation'] };
  return { ...base, kind: 'columns', noun: 'Fiscal year', series: [{ name: 'Paid', points }] };
}

/** One year's parts as bars, with whatever the largest ten leave out. */
export function partsChart(p: Payee, year: string, field: 'top_agencies' | 'top_kinds', title: string): Chart {
  const all = p.years[year][field].filter((a) => a.amount > 0), say = field === 'top_agencies' ? (n: string) => upper(agencyWords(n).replace(/^the /, '')) : purpose;
  const rows = new Map<string, number>();
  for (const a of all) rows.set(say(a.name), (rows.get(say(a.name)) ?? 0) + a.amount);
  const sorted = [...rows].sort((a, b) => b[1] - a[1]), total = p.years[year].amount!, shown = sorted.slice(0, 6), rest = total - shown.reduce((n, r) => n + r[1], 0);
  const points = shown.map(([label, value], i) => ({ label, value, highlight: i === 0, more: [`${words((value / total) * 100, 'percent')} of its payments`] }));
  if (rest > total * 0.0005 && sorted.length > 6) points.push({ label: 'Everything else', value: rest, highlight: false, more: [`${words((rest / total) * 100, 'percent')} of its payments`] });
  return { kind: 'bars', unit: 'usd', title, noun: field === 'top_agencies' ? 'Agency' : 'Purpose', measure: `${year}`, source_ids: ['wa/payments'], series: [{ name: 'Paid', points }] };
}

/** "Mostly X, which paid 84%." Shares are of the year's payments. */
export function mostly(p: Payee, year: string, field: 'top_agencies' | 'top_kinds'): { name: string; share: number; count: number } {
  const chart = partsChart(p, year, field, ''), points = chart.series[0].points, total = p.years[year].amount!;
  return { name: p.years[year][field][0].name, share: (points[0].value / total) * 100, count: points.length };
}

/* ---------- others like it ---------- */

/** The agency and the purpose behind more than half of the year's payments, when there is one of each. */
const mainly = (p: Payee) => { const y = p.years[LAST()], half = (y?.amount ?? 0) / 2; return half && y.top_agencies[0]?.amount > half && y.top_kinds[0]?.amount > half ? `${y.top_agencies[0].name}|${y.top_kinds[0].name}` : ''; };
/** Others the state pays in the same way, by the last full year, with this one among them. */
export function peers(p: Payee): { title: string; note?: string; chart: Chart; place: number; of: number } | undefined {
  if (!amount(p, LAST())) return undefined;
  const useKind = p.kind && KINDS[p.kind], [who, what] = mainly(p).split('|');
  if (!useKind && !who) return undefined;
  const same = payees().filter((o) => amount(o, LAST()) > 0 && (useKind ? o.kind === p.kind : mainly(o) === mainly(p))).sort((a, b) => amount(b, LAST()) - amount(a, LAST()));
  const at = same.indexOf(p);
  if (same.length < 3) return undefined;
  const shown = at < 7 ? same.slice(0, 7) : [...same.slice(0, 4), ...same.slice(at - 1, at + 2)];
  const purposeWords = purpose(what ?? 'x'), title = useKind ? `${KINDS[p.kind!].many} the state paid in ${LAST()}` : `Paid mostly by ${agencyWords(who)}, mostly for ${purposeWords[0].toLowerCase()}${purposeWords.slice(1)}, in ${LAST()}`;
  return {
    title, place: at + 1, of: same.length, note: useKind ? 'Only recipients whose names we have reviewed.' : undefined,
    chart: { kind: 'bars', unit: 'usd', title, noun: 'Recipient', measure: LAST(), source_ids: ['wa/payments'], note: at < 7 ? undefined : `The four largest, and ${p.title} with its neighbors in size.`,
      series: [{ name: 'Paid', points: shown.map((o) => ({ label: o.title, value: amount(o, LAST()), highlight: o === p, link: o === p ? undefined : `/wa/payments/${o.slug}` })) }] },
  };
}

/* ---------- names that look alike ---------- */

const LONG: Record<string, string> = { co: 'county', cnty: 'county', wash: 'washington', wa: 'washington', dept: 'department', svcs: 'services', svc: 'services', ctr: 'center', dist: 'district', assoc: 'association', assn: 'association', univ: 'university', hosp: 'hospital', comm: 'community', st: 'state', sch: 'school' };
const EMPTY = new Set(['the', 'of', 'and', 'inc', 'llc', 'llp', 'lp', 'corp', 'corporation', 'company', 'for', 'in']);
const COMMON = new Set(['washington', 'community', 'public', 'city', 'town', 'port', 'university', 'north', 'south', 'east', 'west', 'northwest', 'southwest', 'pacific', 'american', 'united', 'national', 'department', 'state', 'housing', 'educational', 'confederated', 'first', 'family', 'new', 'good', 'home', 'life', 'health', 'care', 'columbia', 'evergreen', 'cascade', 'mount', 'mt', 'lake', 'puget', 'central', 'valley', 'enterprise', 'office', 'clark', 'grand', 'green']);
const keyWords = (name: string) => name.toLowerCase().replace(/['’.]/g, '').replace(/[^a-z0-9]+/g, ' ').trim().split(' ').map((w) => LONG[w] ?? w).filter((w) => !EMPTY.has(w));
const placeName = (name: string) => { const m = tidy(name).match(/^(?:City|Town|Port) of (.+)$/); return m ? m[1].toLowerCase() : undefined; };
let keyed: { p: Payee; words: string[] }[] | undefined;
export function alike(p: Payee): Payee[] {
  keyed ??= payees().map((q) => ({ p: q, words: keyWords(q.name) }));
  const mine = keyWords(p.name), place = placeName(p.name), need = COMMON.has(mine[0]) ? 3 : 2;
  if (!place && mine.length < 2) return [];
  return keyed.filter(({ p: q, words: w }) => {
    if (q === p) return false;
    if (place) return placeName(q.name) === place;
    if (w.length < Math.min(need, mine.length)) return false;
    for (let i = 0; i < Math.min(need, mine.length); i++) if (w[i] !== mine[i]) return false;
    return mine.length >= need || w.length === mine.length;
  }).map((k) => k.p).slice(0, 8);
}

/** True when a change since the year before may only be a change of name: the notes say so, a look-alike
    moved the other way, or it is a public body with a big jump, because many were renamed in these years. */
export function maybeRenamed(p: Payee): boolean {
  const [b, c] = FULL().slice(-2), change = amount(p, c) - amount(p, b);
  return p.notes.some((n) => n.kind === 'series_break' && (n.period === b || n.period === c)) || ((p.kind === 'local government' || p.kind === 'state agency or internal fund') && Math.abs(change) > amount(p, b) * 0.4) ||
    alike(p).some((o) => { const other = amount(o, c) - amount(o, b); return Math.sign(other) !== Math.sign(change) && Math.abs(other) > Math.abs(change) * 0.2; });
}

/* ---------- its own page on this site ---------- */

interface Entry { name: string; kind: string; path: string }
let local: { cities: Map<string, string>; counties: Map<string, string>; schools: Map<string, string[]> } | undefined;
/** A city, county or school district that has a page of its own here. */
export function ownPage(p: Payee): { href: string; name: string } | undefined {
  if (!local) {
    const all = load<Entry[]>('search.json'), schools = new Map<string, string[]>();
    for (const e of all.filter((x) => x.kind === 'school')) { const k = e.name.replace(/ (Public Schools|School District).*$/, '').toLowerCase(); schools.set(k, [...(schools.get(k) ?? []), e.path]); }
    const map = (kind: string) => new Map(all.filter((e) => e.kind === kind).map((e) => [e.name.toLowerCase(), e.path]));
    local = { cities: map('city'), counties: map('county'), schools };
  }
  const city = p.title.match(/^(?:City|Town) of ([A-Za-z' .-]+)$/)?.[1], school = p.title.match(/^(.+?)(?: Public)? (?:School Dist(?:rict)?|Schools)(?: No\.?)? ?\d*$/)?.[1];
  const found = city ? local.cities.get(city.toLowerCase()) : / County$/.test(p.title) ? local.counties.get(p.title.toLowerCase()) : school ? (local.schools.get(school.toLowerCase())?.length === 1 ? local.schools.get(school.toLowerCase())![0] : undefined) : undefined;
  return found ? { href: found, name: city ?? (school ? `${school} schools` : p.title) } : undefined;
}

/* ---------- who rose and who fell ---------- */

/* State accounts, cities and counties that nobody has reviewed yet still say so in their names. */
const PUBLIC_BODY = /^(wa|wash|washington) st(ate)?\b|^(ofm|dshs|des|doc|doh|hca|dot|dnr|ecy)\b|^(city|town|port|county) of\b|\b(county|co) (dept|public|health|treasur|engineer|finance|metro)/i;
export interface Move { p: Payee; change: number }
/** The largest changes between the last two full years that are not a change of name. It leaves out state
    accounts and local governments, because both were renamed in these years. It also leaves out any name
    without a payment in each of the last three years, and any with a look-alike that moved the other way. */
export function moves(size = 6): { rose: Move[]; fell: Move[]; left: number } {
  const [a, b, c] = FULL().slice(-3), skip = new Set(['state agency or internal fund', 'local government']);
  const all = payees().map((p) => ({ p, change: amount(p, c) - amount(p, b) })).filter((m) => m.change).sort((x, y) => Math.abs(y.change) - Math.abs(x.change));
  const fair = all.filter(({ p, change }) => !skip.has(p.kind ?? '') && !(p.kind === null && PUBLIC_BODY.test(p.title)) && [a, b, c].every((y) => amount(p, y) > 0) &&
    !alike(p).some((o) => { const other = amount(o, c) - amount(o, b); return Math.sign(other) !== Math.sign(change) && Math.abs(other) > Math.abs(change) * 0.2; }));
  const rose = fair.filter((m) => m.change > 0).slice(0, size), fell = fair.filter((m) => m.change < 0).slice(0, size);
  const least = Math.min(...[...rose, ...fell].map((m) => Math.abs(m.change)));
  return { rose, fell, left: all.filter((m) => Math.abs(m.change) >= least && !fair.includes(m)).length };
}

/** King County's own departments, each with its own name in the checkbook until FY2025. */
export function kingCounty(): { names: Payee[]; chart: Chart; one: Payee } {
  const names = payees().filter((p) => /^king co(unty)?\b/i.test(p.name) && !/homeless|hosp|housing auth|sexual|bar assoc|fire|library/i.test(p.name)), one = payee('King County'), years = FULL().slice(-6);
  return {
    names, one, chart: {
      kind: 'lines', unit: 'usd', title: "The state's payments to King County, by name", noun: 'Fiscal year', lead: 'Every department name together', source_ids: ['wa/payments'],
      series: [
        { name: 'Every department name together', points: years.map((y) => ({ label: y, value: names.reduce((n, p) => n + amount(p, y), 0) })) },
        { name: 'The name “King County” alone', points: years.map((y) => ({ label: y, value: amount(one, y) })) },
      ],
    },
  };
}
