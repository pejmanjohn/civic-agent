/* Two measures for every place, with a few places named. `value` is the height and `x` is the
   distance from the left. Names are placed for each container width so they do not collide. */
import { tick, words } from '../lib/format.ts';
import { TIERS, cls, esc, full, label, pct, tip, ticks } from './base.ts';
import { measure } from './measure.ts';
import type { Chart, Point } from './types.ts';

const TALL = { s: 300, m: 340, w: 440 } as const;

/** One, two and five times each power of ten, or only the powers when there are many. */
function logTicks(min: number, max: number): number[] {
  const out: number[] = [];
  for (let power = Math.floor(Math.log10(min)); power <= Math.ceil(Math.log10(max)); power++) out.push(10 ** power);
  const inside = (list: number[]) => list.filter((v) => v >= min * 0.999 && v <= max * 1.001);
  return inside(out).length >= 3 ? inside(out) : inside(out.flatMap((v) => [v, 2 * v, 5 * v]));
}

export function scatter(chart: Chart): string {
  const axis = chart.x!;
  const points = chart.series[0].points.filter((p): p is Point & { x: number } => p.x !== undefined && (!axis.log || p.x > 0));
  const xsRaw = points.map((p) => p.x), ys = points.map((p) => p.value), f = axis.log ? Math.log10 : (v: number) => v;
  const lowX = Math.min(...xsRaw), highX = Math.max(...xsRaw), padX = (f(highX) - f(lowX)) * 0.03;
  const atX = (v: number) => (f(v) - f(lowX) + padX) / (f(highX) - f(lowX) + 2 * padX || 1);
  const lowY = Math.min(0, ...ys), marksY = ticks(lowY, Math.max(...ys), 4), topY = Math.max(...ys, marksY.at(-1)!) * 1.03, atY = (v: number) => (v - lowY) / (topY - lowY || 1);
  const names = marksY.map((v) => tick(v, chart.unit, chart.plus)), gutter = Math.max(...names.map((n) => measure(n, 13, false))) + 10;

  const flagged = points.filter((p) => p.highlight || p.second || p.named), sides = flagged.map(() => [] as string[]);
  for (const tier of TIERS) {
    const width = tier.width - gutter, height = TALL[tier.key], placed: [number, number, number, number][] = [];
    const spots = flagged.map((p) => ({ cx: atX(p.x) * width, cy: (1 - atY(p.value)) * height }));
    flagged.forEach((p, i) => {
      const { cx, cy } = spots[i], w = measure(p.label, 14), h = 16;
      const box = { r: [cx + 9, cy - h / 2], l: [cx - 9 - w, cy - h / 2], t: [cx - w / 2, cy - 10 - h], b: [cx - w / 2, cy + 10] } as const;
      const fit = (['r', 'l', 't', 'b'] as const).find((side) => {
        const [x0, y0] = box[side], x1 = x0 + w, y1 = y0 + h;
        if (x0 < -gutter + 4 || x1 > width + 4 || y0 < -8 || y1 > height + 4) return false;
        return !placed.some(([a, b, c, d]) => x0 < c + 4 && x1 > a - 4 && y0 < d + 2 && y1 > b - 2) && !spots.some((s, j) => j !== i && s.cx > x0 - 6 && s.cx < x1 + 6 && s.cy > y0 - 6 && s.cy < y1 + 6);
      });
      if (fit) placed.push([box[fit][0], box[fit][1], box[fit][0] + w, box[fit][1] + h]);
      sides[i].push(`${tier.key}-${fit ?? 'x'}`);
    });
  }
  const marksX = axis.log ? logTicks(lowX, highX) : ticks(lowX, highX, 5);
  const every = (tierWidth: number) => Math.ceil(((Math.max(...marksX.map((v) => measure(tick(v, axis.unit), 13, false))) + 14) * marksX.length) / (tierWidth - gutter));
  const vertical = marksX.map((v, i) => {
    const hidden = TIERS.filter((t) => i % every(t.width)).map((t) => `${t.key}-x`);
    return `<span class="${cls('gv', ...hidden)}" style="left:${pct(atX(v))}"><em>${esc(tick(v, axis.unit))}</em></span>`;
  });
  const circles = [...points].sort((a, b) => a.x - b.x).map((p) =>
    `<i class="${cls('d', p.highlight && 'hi', (p.second || p.named) && 'on2')}" style="left:${pct(atX(p.x))};top:${pct(1 - atY(p.value))}" data-k="${esc(p.label)}"${tip(full(chart, p.value), p.label, `${axis.label}: ${words(p.x, axis.unit)}`, ...(p.more ?? []))}${p.link ? ` data-href="${esc(p.link)}"` : ''}></i>`);
  const tags = flagged.map((p, i) => `<b class="${cls('tag', p.highlight && 'hi', ...sides[i])}" style="left:${pct(atX(p.x))};top:${pct(1 - atY(p.value))}">${esc(p.label)}</b>`);
  const ref = chart.ref ? `<span class="level" style="bottom:${pct(atY(chart.ref.value))}"><em>${esc(chart.ref.label)} ${esc(label(chart, chart.ref.value))}</em></span>` : '';
  return `<div class="scatter" aria-hidden="true" style="--gutter:${gutter}px"><p class="axis-y">${esc(chart.measure ?? chart.series[0].name)}</p><div class="area">` +
    marksY.map((v, i) => `<span class="${cls('gl', v === 0 && 'zero')}" style="bottom:${pct(atY(v))}"><em>${esc(names[i])}</em></span>`).join('') +
    `${vertical.join('')}${ref}${circles.join('')}${tags.join('')}</div><p class="axis-x">${esc(axis.label)}${axis.log ? ' (small places are spread out)' : ''}</p></div>`;
}
