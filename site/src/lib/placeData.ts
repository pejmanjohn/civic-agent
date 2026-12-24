/* What the place, school and district pages read from build/site, and how they choose a year.
   Build time only. */
import type { Chart, Point, Series } from '../charts/types.ts';
import { load } from '../data.ts';
import { UTILITIES } from './compareTable.ts';
import type { Unit } from './format.ts';
import type { Measure, Result } from './results.ts';

export interface Note { measure_id: string; category: string; period: string; kind: 'series_break' | 'likely_error' | 'context'; note: string }
export interface Ref { name: string; slug: string }
type Flags = Record<string, string[]>;

export interface TaxYear {
  levy: number | null; rate: number | null; display: Record<string, string | null>;
  billed?: number | null; billed_by_district?: { name: string; amount: number }[];
}
export interface Finding {
  type: string; topic: string; headline: string; context: string;
  chart: Chart | null;
  figures: {
    local?: Compared; comparison?: number; unit: string; periods: string[]; status: string;
    inputs: { measure_id: string; category: string }[];
    growth_percent?: number; keep_up_percent?: number; size?: number[]; difference?: number;
  };
  comparison: { name: string; count: number; members: (Compared | { id: string; name: string; period: string })[]; size_period?: string };
}
interface Compared { id: string; name: string; size: number; current: number; before: number | null; value: number }

interface PlaceYearFile {
  status: string; spending: number | null; revenue: number | null; population: number | null; capital: number | null; debt_payments: number | null;
  general_fund_days: number | null; display: Record<string, string | null>; flags?: Flags;
  revenue_by_type?: { name: string; amount: number; per_resident: number | null; flags?: Flags }[];
  districts_in_this_county?: { service: string; county: string; type: string; districts: { name: string; mcag: string }[] }[];
}
export interface PlaceFile {
  id: string; name: string; kind: 'city' | 'county'; county: string; slug: string;
  latest_complete_year: string; provisional_year: string;
  notes: Note[]; property_tax: Record<string, TaxYear>; population: Record<string, number | null>;
  years: Record<string, PlaceYearFile>; counties?: Ref[]; cities?: Ref[]; schools?: Ref[]; standouts: Finding[];
  state_capital_budget?: Record<string, { amount: number | null; display: string | null }>; capital_note?: string;
}

export interface SchoolYearFile {
  status: string; enrollment: number | null; spending: number | null; revenue: number | null; spending_per_student: number | null; revenue_per_student: number | null;
  fund_balance: number | null; staff: number | null; months_covered: number | null; display: Record<string, string | null>; flags?: Flags;
  spending_by_activity?: { name: string; amount: number; per_student: number | null }[];
  staff_by_role?: { name: string; fte: number; display: string }[];
  revenue_by_source?: { name: string; amount: number; per_student: number | null }[];
}
export interface SchoolFile {
  id: string; name: string; county: string; code: string; type: string; county_slug: string; latest_complete_year: string;
  notes: Note[]; property_tax: Record<string, TaxYear>; statewide: Record<string, SchoolYearFile>; years: Record<string, SchoolYearFile>;
  k12_enrollment: Record<string, { enrollment: number; status: string }>; standouts: Finding[];
  /** By school year. A measure is missing when the state hides it, as it does for small groups. */
  results?: Record<string, Partial<Record<Measure, Result>>>;
  /** Tests before this year followed other rules and cannot join the same line. */
  results_same_rules_since?: string;
}

export interface DistrictFile {
  name: string; county: string; type: string; mcag: string; county_slug: string; notes: Note[];
  years: Record<string, { status: string; spending: number | null; revenue: number | null; display: Record<string, string | null> }>;
  same_type: { name: string; mcag: string; county: string }[];
}

/* ---------- every city, county or school in one table ---------- */

export interface CompareTable {
  columns: string[]; periods: Record<string, { status: string }>;
  rows: { name: string; slug: string; county: string; years: Record<string, (number | null)[]>; flags: Record<string, Record<string, string[]>> }[];
}
export type TableName = 'cities' | 'counties' | 'schools';
export const table = (name: TableName) => load<CompareTable>(`compare/${name}.json`);

/* The filing's own total is a little higher than its parts in a few cities. This is that gap. */
const GAP = 'Difference between FIT headline and service accounts';
/* Cities have police and counties have a sheriff. The filing puts both under one name. */
const serviceName = (name: string, city: boolean) => (name === GAP ? 'Not assigned to a service' : name === 'Police and sheriff' ? (city ? 'Police' : 'Sheriff') : name);
/** Short names for the utilities, for lists in a sentence. */
export const PIPES: Record<string, string> = { 'Sewer and reclaimed water': 'sewer', 'Garbage and recycling': 'garbage', 'Electric or gas utility': 'power', 'Storm drainage': 'storm drains', 'Irrigation and reclamation': 'irrigation', 'Cable and internet': 'cable and internet', 'Combined utilities': 'combined utilities', Water: 'water' };

export interface Service { name: string; each: number; utility: boolean; flagged: boolean }
export interface Row {
  year: string; provisional: boolean;
  /** Residents, or students. */
  people: number;
  /** Spending for each resident or student, with utilities and without. Schools have one figure. */
  all: number; core: number;
  services: Service[];
  /** A figure the pipeline marked as a likely mistake. Never drawn or compared. */
  wrong: boolean;
  /** Utility lines that jumped, so the total without utilities may have moved because of bookkeeping. */
  shaky: boolean;
}

const rowCache = new Map<string, Row[]>();
/** Every year with a filing, oldest first. */
export function rows(name: TableName, slug: string): Row[] {
  const key = `${name}/${slug}`;
  if (!rowCache.has(key)) {
    const t = table(name), entry = t.rows.find((r) => r.slug === slug);
    if (!entry) throw new Error(`compare/${name}.json has no ${slug}`);
    rowCache.set(key, readRow(t, entry));
  }
  return rowCache.get(key)!;
}
function readRow(t: CompareTable, entry: CompareTable['rows'][number]): Row[] {
  const at = (c: string) => t.columns.indexOf(c), school = at('spending_per_student') >= 0;
  const [people, all, core] = school ? [at('enrollment'), at('spending_per_student'), at('spending_per_student')] : [at('population'), at('per_resident'), at('per_resident_without_utilities')];
  const first = Math.max(people, all, core) + 1;
  return Object.entries(t.periods).flatMap(([year, period]) => {
    const values = entry.years[year], flags = entry.flags[year] ?? {};
    /* A filing that lists no spending at all is a blank form, not a year when nothing was spent. */
    if (!values || !values[all] || values[core] == null || !values[people]) return [];
    return [{
      year, provisional: period.status === 'provisional', people: values[people]!, all: values[all]!, core: values[core]!,
      wrong: [all, core].some((c) => flags[c]?.includes('likely_error')), shaky: !school && Boolean(flags[core]?.includes('series_break')),
      services: t.columns.slice(first).flatMap((name, i): Service[] => {
        const v = values[first + i];
        return v == null ? [] : [{ name: serviceName(name, t === table('cities')), each: v, utility: !school && UTILITIES.has(name), flagged: Boolean(flags[first + i]?.includes('series_break')) }];
      }),
    }];
  });
}

/** The year the page opens on: the last complete one with a filing, or else the latest there is. */
export function pageYear(list: Row[], complete: string): Row | undefined {
  const good = list.filter((r) => !r.wrong);
  return good.find((r) => r.year === complete) ?? good.at(-1);
}

/** The same year in every other place of the same kind. */
export function others(name: TableName, year: string): { name: string; slug: string; county: string; row: Row }[] {
  return table(name).rows.flatMap((r) => { const row = rows(name, r.slug).find((x) => x.year === year && !x.wrong); return row ? [{ name: r.name, slug: r.slug, county: r.county, row }] : []; });
}

/* ---------- prices ---------- */

interface Period { value: number; status: string }
export const priceIndex = (): Record<string, Period> => load<{ 'wa/about-income-and-inflation': { 'wa/about-income-and-inflation/cpi_us': { periods: Record<string, Period> } } }>('state.json')['wa/about-income-and-inflation']['wa/about-income-and-inflation/cpi_us'].periods;
export const prices = (periods: string[]): Series => ({ name: 'Prices', points: periods.flatMap((label) => (priceIndex()[label] ? [{ label, value: priceIndex()[label].value }] : [])) });
/** Turns dollars of one period into dollars of another. */
export const inDollarsOf = (to: string, from: string) => priceIndex()[to].value / priceIndex()[from].value;
/** The state's index for the last school year skips a month that was never published. */
export const priceNote = (last: string) => (priceIndex()[last]?.status === 'provisional' ? `Inflation for ${last} is provisional, because no index was published for October 2025.` : '');

/* ---------- small helpers ---------- */

/** Charts from the pipeline carry empty text, nulls and false for every field they do not use. */
export function tidy<T>(value: T): T {
  if (Array.isArray(value)) return value.map(tidy) as T;
  if (value === null || typeof value !== 'object') return value;
  return Object.fromEntries(Object.entries(value).filter(([, v]) => v !== null && v !== '' && v !== false && !(Array.isArray(v) && !v.length)).map(([k, v]) => [k, tidy(v)])) as T;
}

export const countyWords = (county: string) => { const all = county.split(', '); return all.length > 1 ? `${all.slice(0, -1).join(', ')} and ${all.at(-1)} counties` : `${county} County`; };
/** "Seattle School District" becomes "Seattle" where space is short. */
export const shortSchool = (name: string) => name.replace(/ School District(?= \(|$)/, '');

/** The places closest in size, nearest first. */
export function closest<T extends { slug: string; row: Row }>(list: T[], slug: string, people: number, count = 5): T[] {
  return list.filter((o) => o.slug !== slug).sort((a, b) => Math.abs(a.row.people - people) - Math.abs(b.row.people - people) || a.slug.localeCompare(b.slug)).slice(0, count);
}

/** Years missing between the first and the last. School years and calendar years. */
export function gaps(years: string[]): string[] {
  const starts = years.map((y) => Number(y.match(/\d{4}/)![0])), out: string[] = [];
  for (let y = starts[0]; y < starts.at(-1)!; y++) if (!starts.includes(y)) out.push(years[0].includes('-') ? `${y}-${String((y + 1) % 100).padStart(2, '0')}` : String(y));
  return out;
}

export const points = (list: [string, number][], more: (label: string) => Partial<Point> = () => ({})): Point[] => list.map(([label, value]) => ({ label, value, ...more(label) }));
export type { Chart, Unit };
