/* One dot for each thing counted. Two counts side by side, with dots of one size, so the larger one is larger by
   exactly as much as it should be. Each part has its own shape as well as its own color, and is named beside its dots. */
import { cls, esc, tip } from './base.ts';
import { exact } from '../lib/format.ts';
import type { Chart, Series } from './types.ts';

export type Mark = 'disc' | 'block' | 'ring' | 'gem';
/** The part that makes the difference is blue. The others are told apart by shape. */
export const MARKS: Mark[] = ['disc', 'block', 'gem', 'ring'];
/** Dots are 10 apart in these units, whatever the width of the page. */
export const STEP = 10;

export interface Part { label: string; sub?: string; value: number; mark: Mark; from: number }
export interface Count { name: string; total: number; across: number; down: number; parts: Part[] }

/** Both counts as squares, or as near as they come. A part that isn't there is left out. */
export function counts(chart: Chart): Count[] {
  return chart.series.map((s: Series) => {
    const total = s.points.reduce((n, p) => n + p.value, 0), across = Math.max(1, Math.ceil(Math.sqrt(total) - 1e-9));
    let from = 0;
    const parts = s.points.map((p, i): Part => { const part = { label: p.label, sub: p.sub, value: p.value, mark: MARKS[i % MARKS.length], from }; from += p.value; return part; }).filter((p) => p.value);
    return { name: s.name, total, across, down: Math.ceil(total / across), parts };
  });
}

/** One mark in the middle of its cell. */
export function mark(kind: Mark, i: number, across: number): string {
  const x = (i % across) * STEP + STEP / 2, y = Math.floor(i / across) * STEP + STEP / 2;
  if (kind === 'disc') return `M${x - 3.7} ${y}a3.7 3.7 0 1 0 7.4 0a3.7 3.7 0 1 0-7.4 0z`;
  if (kind === 'block') return `M${x - 3.3} ${y - 3.3}h6.6v6.6h-6.6z`;
  if (kind === 'gem') return `M${x} ${y - 4.4}l4.4 4.4l-4.4 4.4l-4.4-4.4z`;
  return `M${x - 3} ${y}a3 3 0 1 0 6 0a3 3 0 1 0-6 0z`;
}
export const marksOf = (count: Count, part: Part) => Array.from({ length: part.value }, (_, k) => mark(part.mark, part.from + k, count.across)).join('');

const small = (kind: Mark) => `<svg class="${kind}" viewBox="0 0 10 10" width="14" height="14"><path d="${mark(kind, 0, 1)}"/></svg>`;

export function tally(chart: Chart): string {
  const all = counts(chart), most = Math.max(...all.map((c) => c.across));
  return `<div class="tally" aria-hidden="true" style="--most:${most}">${all.map((c) => {
    const wide = c.across * STEP, high = c.down * STEP;
    return `<div class="count"><p class="sum">${esc(exact(c.total, chart.unit))}</p><p class="who">${esc(c.name)}</p>` +
      `<svg class="field-of" viewBox="0 0 ${wide} ${high}" style="--across:${c.across}">${c.parts.map((p, i) => `<g class="${p.mark}" data-m="${esc(c.name)}-${i}"${tip(`${exact(p.value, chart.unit)} ${p.label.toLowerCase()}`, c.name, p.sub)}><path d="${marksOf(c, p)}"/></g>`).join('')}</svg>` +
      `<ul>${c.parts.map((p, i) => `<li data-m="${esc(c.name)}-${i}">${small(p.mark)}<span><b class="${cls(p.mark === 'disc' && 'n')}">${esc(exact(p.value, chart.unit))}</b> ${esc(p.label.toLowerCase())}</span></li>`).join('')}</ul></div>`;
  }).join('')}</div>`;
}
