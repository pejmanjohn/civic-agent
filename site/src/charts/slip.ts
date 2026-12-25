/* A property tax receipt as a chart, for the "your place" block of a page. The slip itself is in country/receipt.ts, and a
   place's own page opens with the same one. The title is the place, and each point is a line: its
   `size` is the cents, `sub` says who gets it, and the highlighted one is city hall. */
import { slip, type Receipt } from '../country/receipt.ts';
import type { Chart } from './types.ts';

export function slipChart(chart: Chart): string {
  const points = chart.series[0].points, total = Math.round(points.reduce((n, p) => n + p.value, 0) * 100) / 100, own = points.find((p) => p.highlight) ?? points[0];
  const cents = own.size ?? 0, much = cents === 100 ? 'every cent.' : !own.value ? 'nothing.' : `${cents === 0 ? 'less than a cent' : cents === 1 ? '1 cent' : `${cents} cents`} of every dollar.`;
  const receipt: Receipt = {
    of: total === 100 ? 'county' : 'town', total, each: points[0].note ?? 'of property tax', foot: `${own.label} ${/typical/.test(points[0].note ?? '') ? `gets ${/^\d/.test(much) ? 'about ' : ''}` : 'got '}${much}`, small: chart.note ?? '', by: '', year: '', url: '',
    lines: points.map((p) => ({ name: p.label, who: p.sub ?? '', amount: p.value, cents: p.size ?? 0, ...(p.highlight && { hall: true as const }) })),
  };
  return slip({ name: chart.title, state: '', question: 'Where does property tax go here?', receipt });
}
