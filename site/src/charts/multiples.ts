/* The same small chart for many places, all on one scale, so the shapes can be compared.
   Set `lead` to put one place in blue, and `compare` to draw a shared line in every panel. */
import { tick } from '../lib/format.ts';
import { cls, esc, full, label, partialWords, pct, ticks } from './base.ts';
import { hit, periods, pieces } from './time.ts';
import { isAhead, runs } from './timeline.ts';
import type { Chart, Point } from './types.ts';

export function multiples(chart: Chart): string {
  const all = chart.compare ? [...chart.series, chart.compare] : chart.series, xs = periods(all);
  const values = all.flatMap((s) => s.points.map((p) => p.value)), low = Math.min(0, ...values), high = Math.max(0, ...values);
  const marks = ticks(low, high, 2), min = Math.min(low, marks[0]), max = Math.max(high, marks.at(-1)!), at = (v: number) => (v - min) / (max - min || 1);
  const x = (l: string) => (xs.length > 1 ? xs.indexOf(l) / (xs.length - 1) : 0.5);
  const xy = (p: Point) => `${(x(p.label) * 1000).toFixed(1)},${((1 - at(p.value)) * 1000).toFixed(1)}`;
  const path = (points: Point[], name: string) => runs(points, xs).map((run) => pieces(run, (l) => isAhead(chart, l, xs)).map((q) => `<path class="${cls('ln', name, q.look)}" d="M${q.points.map(xy).join('L')}"/>`).join('')).join('');
  const short = (text: string) => text.replace(/^FY/, '');
  const panels = chart.series.map((s) => {
    const last = s.points.at(-1)!, lead = s.name === chart.lead, zero = at(0);
    const wash = runs(s.points, xs).map((run) => `M${x(run[0].label) * 1000},${(1 - zero) * 1000}L${run.map(xy).join('L')}L${x(run.at(-1)!.label) * 1000},${(1 - zero) * 1000}Z`).join('');
    const hits = xs.map((period, i) => {
      const p = s.points.find((q) => q.label === period), other = chart.compare?.points.find((q) => q.label === period);
      return hit(i, xs.length, [p ? full(chart, p.value) : 'No figure', s.name, period, ...(other ? [`${chart.compare!.name}: ${full(chart, other.value)}`] : [])], p ? partialWords(p) : '', '');
    });
    return `<li class="${cls('panel', lead && 'hi')}"><b class="panel-name">${s.link ? `<a href="${esc(s.link)}">${esc(s.name)}</a>` : esc(s.name)}</b><p>${esc(label(chart, last.value))} <span>in ${esc(last.label)}</span></p>` +
      `<div class="mini" aria-hidden="true">${marks.map((m) => `<span class="${cls('gl', m === 0 && 'zero')}" style="bottom:${pct(at(m))}"></span>`).join('')}` +
      `<svg viewBox="0 0 1000 1000" preserveAspectRatio="none"><path class="wash" d="${wash}"/>${chart.compare ? path(chart.compare.points, 'other') : ''}${path(s.points, 'own')}</svg>` +
      `<i class="${cls('dot', last.partial && 'open')}" style="left:${pct(x(last.label))};top:${pct(1 - at(last.value))}"></i>${hits.join('')}</div>` +
      `<div class="ends" aria-hidden="true"><span>${esc(short(xs[0]))}</span><span>${esc(short(xs.at(-1)!))}</span></div></li>`;
  });
  /* Full rows where the count allows, and the fullest last row where it does not. */
  const across = (choices: number[]) => chart.series.length < choices[0] ? chart.series.length : [...choices].sort((a, b) => (chart.series.length % a || a) / a - (chart.series.length % b || b) / b || a - b).at(-1)!;
  const key = chart.compare ? `<p class="key"><span><i class="other"></i>${esc(chart.compare.name)}</span></p>` : '';
  const top = tick(marks.at(-1)!, chart.unit, chart.plus), bottom = tick(marks[0], chart.unit, chart.plus);
  return `${key}<ul class="multiples" style="--cols-m:${across([3, 4])};--cols-w:${across([4, 5, 6])}">${panels.join('')}</ul><p class="ref-note">Every panel has the same scale. The lines across mark ${esc(marks.length > 2 ? `${bottom}, ${marks.slice(1, -1).map((m) => tick(m, chart.unit, chart.plus)).join(', ')} and ${top}` : `${bottom} and ${top}`)}.</p>`;
}
