/* The reader's own state on a chart: the list to pick from, and the lines packed small enough to send to a browser. */
import { share, stateOf } from './dotmap.ts';
import { moved } from './strands.ts';
import type { Chart } from './types.ts';

/** Every state on this chart, by name, and what the chart says about it. Undefined for a chart that has no states to pick. */
export function statesOn(chart: Chart): { id: string; name: string; says: string }[] | undefined {
  const list = chart.kind === 'strands' ? chart.series.filter((s) => s.place).map((s) => ({ id: s.place!, name: s.name, says: moved(chart, s) }))
    : chart.kind === 'dotmap' ? chart.series[0].points.map((p) => ({ id: stateOf(p), name: p.label, says: share(chart, p) })) : undefined;
  return list?.sort((a, b) => a.name.localeCompare(b.name));
}

type Rest = Omit<Chart, 'series' | 'own'>;
export interface Packed { chart: Rest; periods: string[]; /** What to know about a state's change, by id. */ notes: Record<string, string>; rows: [place: string, name: string, ...values: number[]][] }

export function pack({ series, own: _, ...chart }: Chart): Packed {
  return { chart, notes: Object.fromEntries(series.flatMap((s) => (s.points.at(-1)!.note ? [[s.place, s.points.at(-1)!.note]] : []))), periods: series[0].points.map((p) => p.label), rows: series.map((s) => [s.place ?? '', s.name, ...s.points.map((p) => +p.value.toFixed(3))]) };
}
export const unpack = ({ chart, periods, notes, rows }: Packed): Chart => ({
  ...chart, series: rows.map(([place, name, ...values]) => ({ place, name, points: periods.map((label, i) => ({ label, value: values[i], note: i === periods.length - 1 ? notes[place] : undefined })) })),
});
