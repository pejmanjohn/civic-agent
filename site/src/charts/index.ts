/* Draw any chart, describe it aloud, and lay out its numbers as a table. */
import { exact } from '../lib/format.ts';
import { esc, label } from './base.ts';
import { bars, steps, withTotals } from './bars.ts';
import { dotmap, type Ground } from './dotmap.ts';
import { dots } from './dots.ts';
import { mapChart, type Shapes } from './map.ts';
import { multiples } from './multiples.ts';
import { grew, paceChart, paceTable, parts } from './pace.ts';
import { modes, pace, paceWords } from './pace-math.ts';
import { scatter } from './scatter.ts';
import { slipChart } from './slip.ts';
import { strandChart, strands } from './strands.ts';
import { columns, lines, periods } from './time.ts';
import { tally } from './tally.ts';
import { isAhead } from './timeline.ts';
import type { Chart, Kind, Point } from './types.ts';
import { versus } from './versus.ts';
import { shares } from './whole.ts';

const draw: Record<Exclude<Kind, 'map' | 'dotmap'>, (chart: Chart) => string> = { bars, columns, lines, dots, steps, shares, multiples, scatter, versus, grew, slip: slipChart, pace: (chart) => paceChart(chart), strands: strandChart, tally };

/** A map also needs its shapes: the counties from build/site/map.json, or the states from dotmap-ink.ts. Chart.astro passes them. */
export function chartHtml(chart: Chart, shapes?: Shapes | Ground): string {
  if (chart.kind === 'dotmap') {
    if (!shapes || !('cones' in shapes)) throw new Error('A map of dots needs the states');
    return dotmap(chart, shapes);
  }
  if (chart.kind !== 'map') return draw[chart.kind](chart);
  if (!shapes || !('counties' in shapes)) throw new Error('A map needs the county shapes');
  return mapChart(chart, shapes);
}

const NAMES: Record<Kind, string> = {
  bars: 'Bar chart', columns: 'Column chart', lines: 'Line chart', dots: 'Dot chart', steps: 'Step chart', shares: 'Shares of a whole',
  multiples: 'Small charts', scatter: 'Scatter chart', map: 'Map of counties', versus: 'Comparison',
  pace: 'Money over time', grew: 'What grew', strands: 'Lines over time, one for each state', dotmap: 'Map of dots', tally: 'Two counts in dots', slip: 'Receipt',
};

/** One sentence for a screen reader, before the reader steps through the values. */
export function describe(chart: Chart): string {
  if (chart.kind === 'multiples') return `${NAMES.multiples}, one for each of ${chart.series.length}. ${chart.title}.`;
  if (chart.kind === 'versus') return `${NAMES.versus} of ${chart.series.map((s) => s.name).join(' and ')}. ${chart.title}.`;
  if (chart.kind === 'scatter') return `${NAMES.scatter} of ${chart.series[0].points.length} places. ${chart.title}. ${chart.measure ?? chart.series[0].name} against ${chart.x!.label}.`;
  if (chart.kind === 'pace') return `${NAMES.pace}. ${chart.title}. ${paceWords(pace(chart), chart)}`;
  if (chart.kind === 'grew') { const list = parts(chart), beat = list.filter((p) => p.grew > chart.ref!.value).length; return `${NAMES.grew}. ${chart.title}. ${chart.ref!.label}. ${beat} of ${list.length} parts grew faster than that.`; }
  if (chart.kind === 'strands') {
    const all = strands(chart), named = all.filter((s) => s.look !== 'quiet'), fell = all.filter((s) => s.last < s.first).length;
    return `${NAMES.strands}. ${chart.title}. ${fell} of ${all.length} ended lower than they started. ${named.map((s) => `${s.series.name}: ${s.moved}`).join('. ')}.`;
  }
  if (chart.kind === 'dotmap') return `${NAMES.dotmap}, one for each place. ${chart.title}. The arrow keys go through the states, and the table under the map has them all.`;
  if (chart.kind === 'tally') return `${NAMES.tally}. ${chart.title}. ${chart.series.map((s) => `${s.name} has ${label(chart, s.points.reduce((n, p) => n + p.value, 0))}`).join('. ')}.`;
  const say = (p: Point) => `${p.label} at ${label(chart, p.value)}`, later = chart.forecast ? ` Figures from ${chart.forecast.from} on are a forecast.` : '';
  const said = chart.series.map((s) => {
    const sorted = [...s.points].sort((a, b) => a.value - b.value), name = chart.series.length > 1 ? `${s.name}: ` : '';
    if (chart.kind === 'lines' || chart.kind === 'columns') return `${name}from ${say(s.points[0])} to ${say(s.points.at(-1)!)}`;
    if (chart.kind === 'steps') return `from ${say(s.points[0])} to ${say(s.points.at(-1)!)}`;
    return `${name}${s.points.length} values, from ${say(sorted.at(-1)!)} to ${say(sorted[0])}`;
  });
  return `${NAMES[chart.kind]}. ${chart.title}. ${said.join('. ')}.${later}`;
}

export interface Table { head: string[]; rows: string[][] }

const NOUNS: Record<Kind, string> = { bars: 'Name', columns: 'Period', lines: 'Period', dots: 'Name', steps: 'Part', shares: 'Part', multiples: 'Period', scatter: 'Name', map: 'County', versus: 'Measure', pace: 'Year', grew: 'Part', strands: 'State', dotmap: 'State', tally: 'Part', slip: 'Line' };

export function chartTable(chart: Chart): Table {
  const say = (v: number) => exact(v, chart.unit, chart.plus) + (chart.suffix ?? ''), noun = chart.noun ?? NOUNS[chart.kind];
  if (chart.kind === 'pace') return paceTable(chart, modes(chart).map((m) => m.id));
  if (chart.kind === 'grew') return { head: [noun, chart.series[0].name, chart.series[1].name, 'Growth'], rows: parts(chart).map((p) => [p.name, exact(p.then, chart.unit), exact(p.now, chart.unit), exact(p.grew, 'percent', true)]) };
  if (chart.kind === 'versus') {
    const [a, b] = chart.series;
    return { head: [noun, a.name, b.name], rows: a.points.map((p, i) => [p.label, ...[p, b.points[i]].map((q) => exact(q.value, q.unit ?? chart.unit, chart.plus))]) };
  }
  if (chart.kind === 'strands') {
    const labels = chart.series[0].points.map((p) => p.label), sorted = [...chart.series].sort((a, b) => a.name.localeCompare(b.name));
    return { head: [noun, ...labels, 'Change'], rows: sorted.map((s) => [s.name, ...s.points.map((p) => say(p.value)), exact(s.points.at(-1)!.value - s.points[0].value, chart.unit, true) + (chart.suffix ?? '')]) };
  }
  if (chart.kind === 'dotmap') return { head: [noun, chart.sides![0], 'How many'], rows: chart.series[0].points.map((p) => [p.label, say(p.value), p.more?.[0] ?? '']) };
  if (chart.kind === 'tally') {
    const [a, b] = chart.series, sum = (s: typeof a) => say(s.points.reduce((n, p) => n + p.value, 0));
    return { head: [noun, a.name, b.name], rows: [...a.points.map((p, i) => [p.label, say(p.value), say(b.points[i].value)]), ['All together', sum(a), sum(b)]] };
  }
  if (chart.kind === 'scatter') {
    const x = chart.x!;
    return { head: [noun, chart.measure ?? chart.series[0].name, x.label], rows: [...chart.series[0].points].sort((a, b) => b.value - a.value).map((p) => [p.label, say(p.value), p.x === undefined ? 'No figure' : exact(p.x, x.unit)]) };
  }
  if (chart.kind === 'lines' || chart.kind === 'multiples' || chart.kind === 'columns') {
    const all = chart.compare ? [...chart.series, chart.compare] : chart.series, xs = periods(all);
    return {
      head: [noun, ...(chart.kind === 'columns' ? [chart.measure ?? all[0].name] : all.map((s) => s.name))],
      rows: xs.map((period) => {
        const here = all.map((s) => s.points.find((p) => p.label === period));
        return [period + (isAhead(chart, period, xs) ? ' (forecast)' : here.some((p) => p?.partial) ? ' (partial)' : ''), ...here.map((p) => (p ? say(p.value) : 'No figure'))];
      }),
    };
  }
  const points = chart.kind === 'dots' || chart.kind === 'map' ? [...chart.series[0].points].sort((a, b) => b.value - a.value) : chart.series[0].points;
  const rows = chart.kind === 'bars' ? withTotals(points) : points.map((point) => ({ point, role: undefined }));
  return { head: [noun, chart.measure ?? chart.series[0].name], rows: rows.map(({ point: p, role }) => [p.label + (role === 'sum' ? ', all together' : p.partial ? ' (partial)' : ''), say(p.value)]) };
}

export const tableHtml = (table: Table) =>
  `<table><thead><tr>${table.head.map((h) => `<th scope="col">${esc(h)}</th>`).join('')}</tr></thead><tbody>${table.rows
    .map((row) => `<tr>${row.map((c, i) => (i ? `<td>${esc(c)}</td>` : `<th scope="row">${esc(c)}</th>`)).join('')}</tr>`).join('')}</tbody></table>`;

export { moneyBar, type MoneyBar, type Slice } from './whole.ts';
export { countyMap, type CountyMap, type Shapes } from './map.ts';
export { label } from './base.ts';
export type { Chart, Kind, Mark, Point, Series } from './types.ts';
