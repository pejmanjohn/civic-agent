/* The state's own money, read from build/site/state.json for /wa. Build time only.
   One ledger runs through the page: the audited yearly reports, all governmental funds, FY2008 on. */
import type { Chart, Point, Series } from '../charts/index.ts';
import { load } from '../data.ts';
import { words } from './format.ts';

interface Part { name: string; value: number; display: string }
interface Row { value?: number; display?: string; status: string; period_type: string; data_through: string | null; categories?: Part[] }
export interface Measure { label: string; unit: string; periods: Record<string, Row> }

const all = load<Record<string, Record<string, Measure>>>('state.json');
export function measure(section: string, id: string): Measure {
  const found = all[section]?.[id];
  if (!found) throw new Error(`state.json has no ${section}.${id}`);
  return found;
}

/** Fiscal years with a total, in order. Forecasts and other kinds of year are left out. */
export const years = (m: Measure) => Object.keys(m.periods).filter((y) => /^FY\d{4}$/.test(y) && m.periods[y].value !== undefined);
export const at = (m: Measure, year: string): number => {
  const value = m.periods[year]?.value;
  if (value === undefined) throw new Error(`${m.label} has no figure for ${year}`);
  return value;
};
export const series = (name: string, m: Measure, from = '', change: (v: number, year: string) => number = (v) => v): Series =>
  ({ name, points: years(m).filter((y) => y >= from).map((y): Point => ({ label: y, value: change(at(m, y), y) })) });
export const parts = (m: Measure, year: string): Part[] => {
  const found = m.periods[year]?.categories;
  if (!found?.length) throw new Error(`${m.label} has no parts for ${year}`);
  return [...found].sort((a, b) => b.value - a.value);
};
export const part = (m: Measure, year: string, name: string): Part => {
  const found = parts(m, year).find((p) => p.name === name);
  if (!found) throw new Error(`${m.label} has no part named ${name}`);
  return found;
};

export const spending = measure('wa/spending-state-history', 'wa/spending-state-history/governmental_spending'), revenue = measure('wa/spending-state-history', 'wa/spending-state-history/governmental_revenue'), taxes = measure('wa/spending-state-history', 'wa/spending-state-history/governmental_taxes');
export const people = measure('wa/about-income-and-inflation', 'wa/about-income-and-inflation/population_april'), prices = measure('wa/about-income-and-inflation', 'wa/about-income-and-inflation/cpi_us'), income = measure('wa/about-income-and-inflation', 'wa/about-income-and-inflation/personal_income');
export const staff = measure('wa/spending-state-history', 'wa/spending-state-history/state_fte'), savings = measure('wa/spending-state-history', 'wa/spending-state-history/budget_stabilization');
export const debt = measure('wa/taxes-debt', 'wa/taxes-debt/debt_total'), owed = measure('wa/taxes-debt', 'wa/taxes-debt/debt_per_person'), debtShare = measure('wa/taxes-debt', 'wa/taxes-debt/debt_income_share'), limitUsed = measure('wa/taxes-debt', 'wa/taxes-debt/debt_used');
export const taxHere = measure('wa/taxes-comparison', 'wa/taxes-comparison/tax_wa_per_1000_income'), taxThere = measure('wa/taxes-comparison', 'wa/taxes-comparison/tax_us_per_1000_income'), taxRank = measure('wa/taxes-comparison', 'wa/taxes-comparison/tax_rank_per_1000_income'), taxPerPerson = measure('wa/taxes-comparison', 'wa/taxes-comparison/tax_rank_per_person');

/* ---------- plain names for the lines in the state's reports ---------- */

/** What each line of spending is, in words a resident would use. The state's chart of accounts puts prisons
    under human services and the Department of Commerce under general government. */
export const BUYS: Record<string, string> = {
  'Human services': 'Health care, long-term care, social services and prisons',
  Education: 'Public schools, colleges and universities',
  'General government': 'General government, courts and the Department of Commerce',
  Transportation: 'Highways and ferries, day to day',
  'Capital outlays': 'Building and buying things that last',
  'Natural resources and recreation': 'Natural resources, parks and the environment',
  'Debt principal': 'Paying down debt',
  'Debt interest': 'Interest on debt',
  'Payments to other governments': 'Money passed to other governments',
};
export const TAX: Record<string, string> = {
  'Retail sales and use': 'Sales tax', 'Business and occupation': 'Business and occupation tax', 'Property tax': 'State property tax', 'Excise taxes': 'Other excise taxes', 'Motor vehicle and fuel': 'Gas and vehicle taxes',
  'Insurance premiums': 'Insurance premium tax', 'Public utilities': 'Public utility tax', 'Gift and inheritance': 'Estate tax', 'Liquor, beer, and wine': 'Alcohol taxes', 'Cigarette and tobacco': 'Tobacco taxes', 'Other taxes': 'All other taxes',
};
export const named = (names: Record<string, string>, name: string) => { if (!names[name]) throw new Error(`No plain name for ${name}`); return names[name]; };

/** Keep the largest parts and add the rest together. */
export function few(list: Part[], keep: number, names: Record<string, string>, rest: string, blue = 0): Point[] {
  const shown = list.slice(0, keep).map((p, i): Point => ({ label: named(names, p.name), value: p.value, highlight: i < blue })), left = list.slice(keep).reduce((n, p) => n + p.value, 0);
  return left > 0 ? [...shown, { label: rest, value: left }] : shown;
}

/** Growth from one year to another in percent. */
export const growth = (m: Measure, from: string, to: string) => (at(m, to) / at(m, from) - 1) * 100;
export const percent = (v: number) => words(v, 'percent');
export type { Chart };
