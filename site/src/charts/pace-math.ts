/* Money over time against what it would take to keep up with prices and population.
   Arithmetic and sentences only. pace.ts draws it. scripts/check-pace.mjs tests it. */
import { list, words } from '../lib/format.ts';
import { isAhead, periodsOf } from './timeline.ts';
import type { Chart, Series } from './types.ts';

export type Mode = 'spent' | 'real' | 'person';
const MODES: { id: Mode; label: string }[] = [
  { id: 'spent', label: 'As spent' }, { id: 'real', label: 'After inflation' }, { id: 'person', label: 'Per person' },
];
/** "spent", unless the chart is about money that was billed, collected or paid. */
export const verb = (chart: Chart) => chart.verb ?? 'spent';

export interface Year {
  period: string;
  /** The amount in this view. Missing in a year with no figure, which still keeps its place. */
  actual?: number;
  /** The amount if it had only kept up. Missing when a price or population figure is missing. */
  keep?: number;
  partial: boolean;
  /** A year that has not happened yet. Like a partial one, it is never the end point. */
  ahead: boolean;
}

export interface Pace {
  mode: Mode;
  years: Year[];
  /** The first and last full years that can be compared. */
  from: Year;
  to: Year;
  /** actual minus keep in the last full year. */
  gap: number;
  /** Growth from the first year to the last, in percent. */
  rose: number;
  needed: number;
  /** "inflation and population growth" */
  against: string;
  /** "2025 dollars per person", or "2025-26 dollars" for a school year. */
  basis: string;
}

const at = (s: Series | undefined, period: string) => s?.points.find((p) => p.label === period)?.value;
const GROWTH = { prices: 'inflation', incomes: 'incomes' } as const;

/** The views this chart can offer. One view needs prices and the other needs people too. */
export const modes = (chart: Chart) => MODES.filter((m) => m.id === 'spent' || (chart.prices && (m.id === 'real' || chart.people)))
  .map((m) => (m.id === 'spent' ? { ...m, label: `As ${verb(chart)}` } : m.id === 'person' && chart.people_words ? { ...m, label: `Per ${chart.people_words.one}` } : m));

export function pace(chart: Chart, mode: Mode = 'spent'): Pace {
  const amount = chart.series[0], factors = chart.keep_up ?? (['prices', 'people'] as const).filter((k) => chart[k]);
  if (!factors.length || factors.some((f) => !chart[f])) throw new Error(`"${chart.title}" has nothing to keep up with. Give it prices, people or incomes.`);
  const periods = periodsOf(amount.points.map((p) => p.label)), ahead = (label: string) => isAhead(chart, label, periods);
  const full = amount.points.filter((p) => !p.partial && !ahead(p.label) && factors.every((f) => at(chart[f], p.label)) && (mode === 'spent' || at(chart.prices, p.label)));
  if (full.length < 2) throw new Error(`"${chart.title}" needs at least two full years with every figure`);
  const first = full[0], last = full.at(-1)!;
  /* Dollars as spent, times this, are dollars in the chosen view. */
  const turn = (period: string): number | undefined => {
    if (mode === 'spent') return 1;
    const prices = at(chart.prices, period), people = mode === 'person' ? at(chart.people, period) : 1;
    return prices && people ? at(chart.prices, last.label)! / prices / people : undefined;
  };
  const years = periods.map((period): Year => {
    const p = amount.points.find((q) => q.label === period);
    if (!p) return { period, partial: false, ahead: false };
    const growth = factors.reduce<number | undefined>((sum, f) => { const now = at(chart[f], p.label); return sum && now ? (sum * now) / at(chart[f], first.label)! : undefined; }, 1);
    const t = turn(p.label);
    return { period, partial: Boolean(p.partial), ahead: ahead(period), actual: t && p.value * t, keep: t && growth && !p.partial && !ahead(period) ? first.value * growth * t : undefined };
  });
  const from = years.find((y) => y.period === first.label)!, to = years.find((y) => y.period === last.label)!;
  const one = chart.people_words?.one ?? 'person', shrank = (at(chart.people, last.label) ?? 0) < (at(chart.people, first.label) ?? 0);
  const crowd = `${chart.people_words?.many ?? 'population'} ${shrank ? 'change' : 'growth'}`;
  /* In the later views prices, and then people, are already taken out of the amounts. */
  const left = factors.filter((f) => !(f === 'prices' && mode !== 'spent') && !(f === 'people' && mode === 'person'));
  return {
    mode, years, from, to, gap: to.actual! - to.keep!, rose: (to.actual! / from.actual! - 1) * 100, needed: (to.keep! / from.keep! - 1) * 100,
    against: list((left.length ? left : factors.filter((f) => f !== 'people')).map((f) => (f === 'people' ? crowd : GROWTH[f]))),
    basis: mode === 'spent' ? `Dollars as ${verb(chart)}` : `${last.label.replace(/^FY/, '')} dollars${mode === 'person' ? ` per ${one}` : ''}`,
  };
}

/** "inflation and population growth explain", but "inflation explains". */
const explain = (against: string) => (/s$|\band\b/.test(against) ? 'explain' : 'explains');
const upper = (text: string) => text[0].toUpperCase() + text.slice(1);
const lower = (text: string) => (/^[A-Z][a-z]/.test(text) && !/^(Washington|Seattle|King|Medicaid|Apple)/.test(text) ? text[0].toLowerCase() + text.slice(1) : text);
const percent = (v: number) => words(Math.abs(v), 'percent');

/** The gap in words. The number comes first so it can be drawn in blue. */
export function gapWords(p: Pace, chart: Chart): { amount: string; rest: string } {
  const one = chart.people_words?.one ?? 'person', unit = p.mode === 'person' ? 'usd_per_person' : 'usd', each = p.mode === 'person' ? ` per ${one}` : '';
  const { against } = p, verb = explain(against);
  if (Math.abs(p.gap) < Math.abs(p.to.keep!) * 0.01) return { amount: 'About the same', rest: ` as ${against} ${verb}` };
  return p.gap > 0
    ? { amount: words(p.gap, unit), rest: ` more${each} than ${against} ${verb}` }
    : { amount: words(-p.gap, unit), rest: ` less${each} than it takes to keep up with ${against}` };
}

/** One or two sentences that answer "is that a lot?" */
export function paceWords(p: Pace, chart: Chart): string {
  const name = chart.series[0].name, years = `from ${p.from.period} to ${p.to.period}`, moved = (v: number) => (Math.abs(v) < 0.5 ? 'stayed about the same' : `${v > 0 ? 'rose' : 'fell'} ${percent(v)}`);
  const verb = explain(p.against), together = upper(p.against) + (p.against.includes(' and ') ? ' together' : '');
  if (p.mode === 'person') return `After inflation, ${lower(name)} per ${chart.people_words?.one ?? 'person'} ${moved(p.rose)} ${years}.`;
  const start = p.mode === 'real' ? `After inflation, ${lower(name)} ${moved(p.rose)} ${years}.` : `${name} ${moved(p.rose)} ${years}.`;
  if (Math.abs(p.needed) < 0.5) return start;
  if (p.rose > 0 && p.needed > 0 && p.rose >= p.needed) return `${start} ${together} ${verb} ${Math.round(p.needed)} points of that.`;
  if (p.against === 'incomes') return `${start} Incomes ${p.needed > 0 ? 'rose' : 'fell'} ${percent(p.needed)}.`;
  return `${start} ${together} would have ${p.needed > 0 ? 'raised' : 'lowered'} it ${percent(p.needed)}.`;
}
