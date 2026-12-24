/* Rows of horizontal bars. bars() ranks amounts from a shared zero. steps() uses the
   same rows to walk from one number to another, each piece starting where the last ended. */
import { exact, words } from '../lib/format.ts';
import { cls, digits, esc, full, label, partialWords, tip } from './base.ts';
import { measure } from './measure.ts';
import type { Chart, Point } from './types.ts';

interface Row {
  point: Point;
  /** Where the bar starts and how long it is, as fractions of the scale. */
  start: number;
  length: number;
  text: string;
  sub?: string;
  tip: string[];
  className?: string;
}

function rows(list: Row[], { zero, ref, className = '' }: { zero: number; ref?: number; className?: string }): string {
  const room = (left: boolean) => Math.max(0, ...list.filter((r) => (r.point.value < 0) === left).map((r) => measure(r.text, 16) + 14));
  const negative = list.some((r) => r.point.value < 0) && !className.includes('walk');
  const names = Math.max(...list.map((r) => measure(r.point.label, 16, Boolean(r.point.highlight)))) + 6;
  const style = [
    `--nm:${names}px`, `--pr:${className.includes('walk') ? Math.max(room(false), room(true)) : room(false)}px`,
    `--pl:${negative ? room(true) : 0}px`, `--z:${zero.toFixed(4)}`, ref !== undefined && `--ref:${ref.toFixed(4)}`,
  ].filter(Boolean).join(';');
  const items = list.map((r) => {
    const p = r.point, name = p.link ? `<a href="${esc(p.link)}">${esc(p.label)}</a>` : esc(p.label);
    const sub = r.sub ?? p.sub;
    const classes = cls(p.highlight && 'hi', p.second && 'on2', p.partial && 'part', sub && 'two', negative && p.value < 0 && 'neg', r.className);
    return `<li${classes && ` class="${classes}"`}${tip(...r.tip)} style="--a:${r.start.toFixed(4)};--w:${r.length.toFixed(4)}">` +
      `<span class="nm">${name}${sub ? ` <small>${esc(sub)}</small>` : ''}</span>` +
      `<span class="tr"><i></i><b>${esc(r.text)}</b></span></li>`;
  });
  return `<ol class="${cls('bars', className, negative && 'has-neg', ref !== undefined && 'has-ref')}" style="${style}">${items.join('')}</ol>`;
}

export function bars(chart: Chart): string {
  const points = chart.series[0].points, places = digits(chart);
  const values = [...points.map((p) => p.value), chart.ref?.value ?? 0];
  const min = Math.min(0, ...values), max = Math.max(0, ...values), span = max - min || 1;
  const at = (v: number) => (v - min) / span;
  return rows(
    points.map((p) => ({
      point: p, start: at(Math.min(0, p.value)), length: Math.abs(p.value) / span, text: label(chart, p.value, places),
      tip: [full(chart, p.value), p.label, partialWords(p), ...(p.more ?? [])],
    })),
    { zero: at(0), ref: chart.ref && at(chart.ref.value) },
  ) + (chart.ref ? `<p class="ref-note"><i></i>${esc(chart.ref.label)}</p>` : '');
}

/* A walk whose first point is a total and whose last point is the total after every piece.
   When the starting total is most of the scale, the pieces would be slivers beside it. Then the
   scale is the change alone, and the totals are written out instead of drawn. */
export function stepsPlan(points: Point[]): { first: boolean; last: boolean; base: number } {
  const body = points.slice(0, -1).reduce((sum, p) => sum + p.value, 0), end = points.at(-1)!.value;
  const last = Math.abs(body - end) < Math.abs(end) * 0.005;
  /* A walk between two periods starts from a total. A walk that builds a sum starts with a part. */
  const period = (p: Point) => /^(?:FY|[A-Z][a-z]+ )?\d{4}(?:-\d{2})?$/.test(p.label);
  const isTotal = last && (points[0].note === 'Total' || (period(points[0]) && period(points.at(-1)!)));
  return { first: isTotal, last, base: isTotal && points[0].value > end * 0.5 ? points[0].value : 0 };
}

export function steps(chart: Chart): string {
  const points = chart.series[0].points, plan = stepsPlan(points), change = plan.base > 0;
  const signed: Chart = { ...chart, plus: true };
  let at = 0, low = 0, high = 0;
  const pieces = points.map((point, i) => {
    const total = (i === 0 && plan.first) || (i === points.length - 1 && plan.last);
    const from = total ? 0 : at;
    if (!total || i === 0) at = i === 0 && total && change ? 0 : from + point.value;
    const to = total ? (change ? (i ? at : 0) : point.value) : at;
    low = Math.min(low, from, to); high = Math.max(high, from, to);
    return { point, total, from, to, first: i === 0 };
  });
  const span = high - low || 1;
  return rows(
    pieces.map(({ point, total, from, to, first }) => ({
      point,
      start: (Math.min(from, to) - low) / span, length: Math.abs(to - from) / span,
      text: total && change ? (first ? '' : label(signed, to)) : label(total || (first && !plan.first) ? chart : signed, point.value),
      sub: total && change ? `${words(point.value, chart.unit)} in all` : undefined,
      tip: [total || (first && !plan.first) ? full(chart, point.value) : exact(point.value, chart.unit, true), point.label, total && change && !first ? `${label(signed, to)} since ${points[0].label}` : ''],
      className: cls(total && 'total', !total && point.value < 0 && 'down'),
    })),
    { zero: (0 - low) / span, className: 'walk' },
  ) + (change ? `<p class="ref-note plain">Bars show the change from ${esc(points[0].label)}, not the total.</p>` : '');
}
