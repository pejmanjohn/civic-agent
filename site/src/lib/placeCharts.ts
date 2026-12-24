/* The charts and their sentences on place and school pages. From data to a Chart, no markup. */
import type { Chart, MoneyBar, Point } from '../charts/index.ts';
import { pace } from '../charts/pace-math.ts';
import { exact, list, per, words, type Unit } from './format.ts';
import { gaps, inDollarsOf, priceIndex, priceNote, prices, type Row } from './placeData.ts';
import type { Part } from './text.ts';

export interface Told { answer: Part[]; chart: Chart; notes: string[] }
interface Kind { school: boolean; unit: Unit; one: string; sources: string[] }
export const LOCAL: Kind = { school: false, unit: 'usd_per_person', one: 'resident', sources: ['wa/spending-cities-and-counties', 'wa/about-population'] };
export const SCHOOL: Kind = { school: true, unit: 'usd_per_student', one: 'student', sources: ['wa/spending-schools'] };

const each = (r: Row, utilities: boolean) => (utilities ? r.all : r.core);
const EARLY = 'an early report that may change';

/** Rows that can be drawn: a real figure and a price index. The rest are named in the notes. */
export const usable = (all: Row[]) => all.filter((r) => !r.wrong && priceIndex()[r.year] && r.core > 0);

/** What a chart over time leaves out, in sentences. */
export function yearNotes(all: Row[], name: string, last: string, kind: Kind): string[] {
  const missing = gaps(all.map((r) => r.year)), wrong = all.filter((r) => r.wrong).map((r) => r.year), report = kind.school ? 'figures' : 'filing';
  const finals = all.filter((r) => !r.provisional), end = finals.at(-1)?.year;
  return [
    wrong.length ? `We leave out ${list(wrong)}, because the filing for that year looks like a mistake.` : '',
    missing.length ? `There ${kind.school ? 'are' : 'is'} no ${report} for ${list(missing)}, so the chart has a gap there.` : '',
    end && Number(end.slice(0, 4)) < Number(last.slice(0, 4)) ? `${name} has no complete ${report} after ${end}.` : '',
  ].filter(Boolean);
}

/** Money against prices and people. Undefined with fewer than two full years. */
export function paceChart(amounts: { year: string; amount: number; provisional: boolean }[], people: Record<string, number>, title: string, name: string, kind: Kind, extra: { note?: string; sources?: string[] } = {}): Chart | undefined {
  const drawn = amounts.filter((a) => a.amount > 0 && people[a.year] && priceIndex()[a.year]), full = drawn.filter((a) => !a.provisional), years = drawn.map((a) => a.year);
  if (full.length < 2) return undefined;
  return {
    kind: 'pace', title, unit: 'usd', noun: kind.school ? 'School year' : 'Year', look: drawn.length < 5 || drawn.some((a) => a.provisional) ? 'columns' : undefined,
    series: [{ name, points: drawn.map((a): Point => ({ label: a.year, value: Math.round(a.amount), ...(a.provisional ? { partial: true, note: EARLY } : {}) })) }],
    prices: prices(years), people: { name: 'People', points: years.map((label) => ({ label, value: people[label] })) },
    ...(kind.school ? { people_words: { one: 'student', many: 'enrollment' } } : {}),
    source_ids: extra.sources ?? [...kind.sources, 'wa/about-income-and-inflation'], note: extra.note,
  };
}

/** "Yes. After inflation it spent $31 more per resident in 2024 than in 2015." */
export function moreThanBefore(chart: Chart, kind: Kind): Part[] {
  const p = pace(chart, 'person'), change = p.to.actual! - p.from.actual!, years = `in ${p.to.period} than in ${p.from.period}`;
  if (Math.abs(change) < p.from.actual! * 0.01) return [{ text: 'No. After inflation it spent ' }, { text: 'about the same', n: true }, { text: ` per ${kind.one} in ${p.to.period} as in ${p.from.period}.` }];
  return [{ text: change > 0 ? 'Yes. After inflation it spent ' : 'No. After inflation it spent ' }, { text: `${words(Math.abs(change), kind.unit)} ${change > 0 ? 'more' : 'less'}`, n: true }, { text: ` per ${kind.one} ${years}.` }];
}

/* Filers move costs in and out of these lines, so a change here is often bookkeeping. They are drawn,
   but never named as the answer. */
const LOOSE = new Set(['General government', 'Shared public works', 'Other business fund expenses', 'Technology, printing, debt and other']);

/** From one year's spending per person to another's, one service at a time, in the later year's dollars. */
export function whatChanged(all: Row[], utilities: boolean, name: string, kind: Kind): Told | undefined {
  const full = usable(all).filter((r) => !r.provisional), from = full[0], to = full.at(-1);
  if (!from || !to || from === to || to.services.length < 3) return undefined;
  const turn = inDollarsOf(to.year, from.year), names = [...new Set([...from.services, ...to.services].filter((s) => utilities || !s.utility).map((s) => s.name))];
  const parts = names.map((service) => {
    const a = from.services.find((s) => s.name === service), b = to.services.find((s) => s.name === service);
    const jumped = full.filter((r) => r !== from && r.services.some((s) => s.name === service && s.flagged)).map((r) => r.year);
    return { service, loose: LOOSE.has(service) || jumped.length > 0 || !a || !b, change: (b?.each ?? 0) - (a?.each ?? 0) * turn, sub: jumped.length ? `Jumped or dropped fourfold in ${list(jumped)}` : LOOSE.has(service) && !kind.school ? 'Costs often move in or out of this line' : !a ? `No figure for ${from.year}` : !b ? `No figure for ${to.year}` : undefined };
  }).filter((p) => p.service !== 'Not assigned to a service').sort((a, b) => Math.abs(b.change) - Math.abs(a.change));
  const start = each(from, utilities) * turn, end = each(to, utilities), shown = parts.filter((p) => Math.abs(p.change) >= Math.max(1, Math.abs(parts[0].change) * 0.04)).slice(0, 7);
  const best = [...parts].filter((p) => !p.loose).sort((a, b) => b.change - a.change);
  if (!best.length) return undefined;
  const rose = best[0].change >= 1, top = rose ? best[0] : best.at(-1)!, bigger = shown.filter((p) => p.loose && (rose ? p.change > top.change : p.change < top.change)).map((p) => p.service.charAt(0).toLowerCase() + p.service.slice(1));
  if (!shown.includes(top)) shown.push(top);
  const rest = end - start - shown.reduce((n, p) => n + p.change, 0), ordered = [...shown].sort((a, b) => b.change - a.change), money = words(Math.abs(top.change), kind.unit);
  return {
    answer: rose
      ? [{ text: `${top.service}, up ` }, { text: money, n: true }, { text: ` per ${kind.one} from ${from.year} to ${to.year} after inflation.` }]
      : [{ text: `No single service did. ${top.service} fell the most, by ` }, { text: money, n: true }, { text: ` per ${kind.one} from ${from.year} to ${to.year} after inflation.` }],
    chart: {
      kind: 'steps', title: `Change in spending per ${kind.one}, ${from.year} to ${to.year}, in ${to.year} dollars${kind.school || !all.some((r) => r.services.some((s) => s.utility)) ? '' : utilities ? ', with utilities' : ', without utilities'}`, unit: kind.unit, noun: 'Service', source_ids: [...kind.sources, 'wa/about-income-and-inflation'],
      series: [{ name: `Per ${kind.one}`, points: [
        { label: from.year, value: start }, ...ordered.map((p) => ({ label: p.service, value: p.change, sub: p.sub, highlight: p === top })),
        ...(Math.abs(rest) >= 0.5 ? [{ label: 'Everything else', value: rest }] : []), { label: to.year, value: end },
      ] }],
      note: priceNote(to.year) || undefined,
    },
    notes: [
      bigger.length ? `The ${bigger.length > 1 ? 'lines' : 'line'} for ${list(bigger)} moved more, but that may be bookkeeping. ${name} may have moved costs from one line to another, so we do not call it growth in a service.` : shown.some((p) => p.sub?.startsWith('Jumped')) ? `${name} may have moved costs from one line to another in the marked years.` : '',
      shown.some((p) => p.sub?.startsWith('No figure')) ? 'A service with no figure in one of the years may have been under another line then, or paid for by another government.' : '',
      Math.min(from.people, to.people) < 1000 && !kind.school ? 'In a place this small, one project in either year can change the picture.' : '',
    ].filter(Boolean),
  };
}

/** The five places closest in size, and this one. */
export function nextTo(own: { name: string; row: Row }, others: { name: string; href: string; row: Row }[], utilities: boolean, plural: string, kind: Kind): Told | undefined {
  if (others.length < 3) return undefined;
  const value = each(own.row, utilities), lower = others.filter((o) => each(o.row, utilities) < value).length, top = Math.max(lower, others.length - lower), n = others.length;
  const point = (o: { name: string; row: Row; href?: string }): Point => ({
    label: o.name, value: each(o.row, utilities), link: o.href, highlight: !o.href, more: [`${words(o.row.people, 'count')} ${kind.one}s`],
    sub: utilities && o.row.services.some((s) => s.name === 'Electric or gas utility' && s.each > 100) ? 'Sells power' : undefined,
  });
  const far = Math.max(own.row.people, others[0].row.people) / Math.min(own.row.people, others[0].row.people) > 1.8;
  return {
    answer: [{ text: `It spends ${lower >= n - lower ? 'more' : 'less'} per ${kind.one} than ` }, { text: top === n ? `all ${n}` : `${top} of the ${n}`, n: true }, { text: far ? ` ${plural} that come nearest.` : ` ${plural} closest in ${kind.school ? 'enrollment' : 'population'}.` }],
    chart: {
      kind: 'bars', title: `Spending per ${kind.one}, ${own.row.year}${kind.school ? '' : utilities ? ', with utilities' : ', without utilities'}`, unit: kind.unit, noun: 'Place', source_ids: kind.sources,
      series: [{ name: `Per ${kind.one}`, points: [own, ...others].map(point).sort((a, b) => b.value - a.value) }],
    },
    notes: far ? [`None of them is close to its size. The nearest, ${others[0].name}, has ${words(others[0].row.people, 'count')} ${kind.one}s.`] : [],
  };
}

/** Bars for the largest parts and one for the rest. */
export function topParts(parts: { name: string; each: number; sub?: string; more?: string[] }[], count: number, blue: (name: string) => boolean): Point[] {
  const all = parts.filter((p) => p.each >= 0.5).sort((a, b) => b.each - a.each), shown = all.length <= count + 1 ? all : all.slice(0, count), rest = all.slice(shown.length);
  return [
    ...shown.map((p) => ({ label: p.name, value: p.each, sub: p.sub, more: p.more, highlight: blue(p.name) })),
    ...(rest.length ? [{ label: `${rest.length} smaller lines`, value: rest.reduce((n, p) => n + p.each, 0) }] : []),
  ];
}

/** The bar as wide as the page. Everything spent, with the part the answer counts in blue. */
export function spendingBar(row: Row, name: string, kind: Kind): MoneyBar | undefined {
  const parts = row.services.filter((s) => s.each > 0).sort((a, b) => Number(a.utility) - Number(b.utility) || b.each - a.each), total = parts.reduce((n, s) => n + s.each, 0);
  if (!parts.length) return undefined;
  const utilities = parts.filter((s) => s.utility).reduce((n, s) => n + s.each, 0) >= total * 0.005, top = kind.school ? parts.find((s) => s.name === 'Teaching') ?? parts[0] : parts[0];
  return {
    total, slices: parts.map((s) => ({ value: s.each, label: s.name, answer: utilities ? !s.utility : s === top, tip: [exact(s.each, kind.unit) + per[kind.unit], s.name] })),
    caption: `The width of this page is **${words(kind.school ? row.all : row.all * row.people, kind.school ? kind.unit : 'usd')}**, ${kind.school ? `what ${name} spent per student` : `everything ${name} spent`} in ${row.year}. ` +
      (utilities ? 'Everything except utilities, such as water and power, is blue.' : `${top.name} is blue.`),
  };
}
