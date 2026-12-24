/* One bar that stands for a whole. shares() splits it into named parts with a list below.
   moneyBar() is the site's signature: the same bar as wide as the page. */
import { cls, digits, esc, full, label, pct, tip, TIERS } from './base.ts';
import { measure } from './measure.ts';
import type { Chart } from './types.ts';

export function shares(chart: Chart): string {
  const points = chart.series[0].points, places = digits(chart), total = points.reduce((sum, p) => sum + p.value, 0);
  let at = 0;
  const parts = points.map((p, i) => {
    const start = at, width = p.value / total, text = label(chart, p.value, places);
    at += width;
    const hidden = TIERS.filter((t) => width * t.width < measure(text, 15) + 18).map((t) => `${t.key}-x`);
    const inside = hidden.length < TIERS.length ? `<b class="${cls(...hidden)}">${esc(text)}</b>` : '';
    const share = chart.unit === 'percent' ? '' : `${label({ ...chart, unit: 'percent', suffix: '' }, width * 100, 0)} of the whole`;
    return `<i class="${cls(p.highlight && 'hi')}" data-m="${i}" style="left:${pct(start)};width:${pct(width)}"${tip(full(chart, p.value), p.label, share)}>${inside}</i>`;
  });
  const told = (p: (typeof points)[number]) => chart.callouts?.find((c) => c.from === p.label)?.text;
  const names = points.map((p, i) => `<li class="${cls(p.highlight && 'hi')}" data-m="${i}"><b>${esc(label(chart, p.value, places))}</b><span>${p.link ? `<a href="${esc(p.link)}">${esc(p.label)}</a>` : esc(p.label)}${told(p) ? `<small>${esc(told(p))}</small>` : ''}</span></li>`);
  /* Amounts to hold the whole against, drawn over it to the same scale. The longest is on top. */
  const marks = [...(chart.marks ?? [])].sort((a, b) => b.value - a.value), mark = marks.map((m, i) => `<p class="${cls('needed', m.value < total / 2 && 'early', m.answer && 'answer')}" style="--at:${pct(m.value / total)};--under:${marks.length - 1 - i}"><b>${esc(label(chart, m.value, places))}</b> ${esc(m.label)}</p>`).join('');
  const pad = Math.max(...points.map((p) => measure(label(chart, p.value, places), 17))) + 14;
  return `<div class="${cls('shares', chart.callouts?.length ? 'worded' : '')}">${mark}<div class="whole">${parts.join('')}</div><ol class="parts" style="--num:${pad}px;--rows:${Math.ceil(points.length / 2)}">${names.join('')}</ol></div>`;
}

export interface Slice {
  value: number;
  label: string;
  /** Blue: this slice is the answer. */
  answer?: boolean;
  tip?: string[];
  link?: string;
}

export interface MoneyBar {
  /** What the full width stands for, in the same unit as the slices. */
  total: number;
  slices: Slice[];
  /** Said aloud and in the tooltip for whatever the slices do not cover. */
  rest?: string[];
  /** One sentence: what the width is, and what is blue. **Bold** marks the amount. */
  caption: string;
}

export function moneyBar(bar: MoneyBar, tall = false): string {
  let at = 0;
  const pieces = bar.slices.map((s) => {
    const start = at / bar.total, width = Math.min(1 - start, s.value / bar.total);
    at += s.value;
    /* Hairline gaps only where a slice is wide enough to keep one. */
    return `<i class="${cls(s.answer && 'hi', width < 0.0022 && 'solid', width < 0.007 && 's-solid')}" style="left:${pct(start)};width:${pct(Math.max(0, width))}"${tip(...(s.tip ?? [s.label]))}${s.link ? ` data-href="${esc(s.link)}"` : ''}></i>`;
  });
  const left = 1 - at / bar.total;
  if (bar.rest && left > 0.001) pieces.push(`<i class="rest" style="left:${pct(1 - left)};width:${pct(left)}"${tip(...bar.rest)}></i>`);
  return `<div class="${cls('scale', !tall && 'thin')}">${pieces.join('')}</div>`;
}
