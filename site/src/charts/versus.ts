/* Two places side by side. Two series, one for each place, with the same measures in the same order.
   Each row has its own unit and its own scale, so a bar compares the two places and nothing else. */
import { exact, per, words } from '../lib/format.ts';
import { cls, esc, pct, tip } from './base.ts';
import type { Chart, Point } from './types.ts';

export function versus(chart: Chart): string {
  const [a, b] = chart.series;
  if (!b || a.points.length !== b.points.length || a.points.some((p, i) => p.label !== b.points[i].label)) throw new Error(`"${chart.title}" needs two places with the same measures`);
  const head = (s: typeof a, c: string) => `<div class="who ${c}" role="columnheader">${s.link ? `<a href="${esc(s.link)}">${esc(s.name)}</a>` : esc(s.name)}</div>`;
  const rows = a.points.map((p, i) => {
    const q = b.points[i], unit = p.unit ?? chart.unit, most = Math.max(Math.abs(p.value), Math.abs(q.value)) || 1;
    const cell = (v: Point, name: string, c: string) =>
      `<div class="cell ${c}" role="cell"${tip(exact(v.value, unit, chart.plus) + per[unit], name, v.label, v.note)}><b>${esc(words(v.value, unit, chart.plus))}</b><i style="width:${pct(Math.abs(v.value) / most)}"></i></div>`;
    return `<div class="${cls('vs-row')}" role="row"><div class="what" role="rowheader">${esc(p.label)}${p.sub ? ` <small>${esc(p.sub)}</small>` : ''}</div>${cell(p, a.name, 'one')}${cell(q, b.name, 'two')}</div>`;
  });
  return `<div class="versus" role="table" aria-label="${esc(chart.title)}"><div class="vs-row vs-head" role="row"><div class="what" role="columnheader"><span class="sr">Measure</span></div>${head(a, 'one')}${head(b, 'two')}</div>${rows.join('')}</div>`;
}
