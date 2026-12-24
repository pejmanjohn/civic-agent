/* Every place on one scale. Circles sit side by side where values are close, and a few are named.
   Circles never overlap at any width: the packing is worked out for five container widths and
   CSS picks one. Set point.size to scale the circles, by residents for example. */
import { tick } from '../lib/format.ts';
import { cls, esc, full, label, pct, tip, ticks } from './base.ts';
import { measure } from './measure.ts';
import type { Chart, Point } from './types.ts';

const TIERS = [
  { key: 'a', width: 326, least: 2.4, grow: 0.028, plain: 4, ticks: 3 },
  { key: 'b', width: 450, least: 2.6, grow: 0.032, plain: 4.6, ticks: 4 },
  { key: 'c', width: 600, least: 2.9, grow: 0.037, plain: 5.2, ticks: 5 },
  { key: 'd', width: 860, least: 3.3, grow: 0.045, plain: 6.4, ticks: 7 },
  { key: 'e', width: 1230, least: 3.6, grow: 0.052, plain: 7.6, ticks: 9 },
] as const;
/* Space kept clear at each end so circles and end labels stay inside. */
const INSET = { left: 8, right: 26 };
const ROW = 21;

interface Placed { x: number; r: number; y: number }

/** Put each circle as close to the middle line as it can go. Biggest first. */
export function pack(circles: { x: number; r: number }[]): Placed[] {
  const placed: Placed[] = [], order = circles.map((c, i) => ({ ...c, i })).sort((a, b) => b.r - a.r || a.x - b.x), out: Placed[] = [];
  for (const c of order) {
    const near = placed.filter((d) => Math.abs(d.x - c.x) < d.r + c.r + 1), options = [0];
    for (const d of near) {
      const reach = d.r + c.r + 1, h = Math.sqrt(Math.max(0, reach * reach - (d.x - c.x) ** 2));
      options.push(d.y + h, d.y - h);
    }
    const y = options.sort((a, b) => Math.abs(a) - Math.abs(b)).find((v) => near.every((d) => Math.hypot(d.x - c.x, d.y - v) >= d.r + c.r + 0.98))!;
    const spot = { x: c.x, r: c.r, y };
    placed.push(spot); out[c.i] = spot;
  }
  return out;
}

interface Flag { x: number; width: number; /** Width without the value. */ bare: number; /** Try hard to keep the value. */ keep?: boolean }
interface Spot { side: 1 | -1; row: number; bare: boolean }

/** Rows and sides for the names above the circles, so no name covers another name or its line.
    A name gives up its value when there is no room for both. Undefined when nothing fits. */
export function flags(items: Flag[], width: number): Spot[] | undefined {
  const n = items.length;
  let best: Spot[] | undefined, cost = Infinity;
  const span = (f: Flag, s: { side: number; bare: boolean }): [number, number] => {
    const w = s.bare ? f.bare : f.width;
    return s.side > 0 ? [f.x + 6, f.x + 6 + w] : [f.x - 6 - w, f.x - 6];
  };
  const order = items.map((_, i) => i).sort((a, b) => items[a].x - items[b].x), current: Spot[] = [];
  const walk = (k: number, sum: number) => {
    if (sum >= cost) return;
    if (k === n) { cost = sum; best = items.map((_, i) => current[i]); return; }
    const i = order[k];
    for (const bare of [false, true]) for (let row = 0; row < n; row++) for (const side of [1, -1] as const) {
      const spot = { side, row, bare }, [a, b] = span(items[i], spot);
      if (a < -INSET.left || b > width + INSET.right) continue;
      const clash = order.slice(0, k).some((j) => {
        const other = current[j], [c, d] = span(items[j], other);
        if (other.row === row) return a < d + 10 && b > c - 10;
        return other.row > row ? items[j].x > a - 5 && items[j].x < b + 5 : items[i].x > c - 5 && items[i].x < d + 5;
      });
      if (clash) continue;
      current[i] = spot;
      walk(k + 1, sum + row * row + row + (side < 0 ? 0.1 : 0) + (bare ? (items[i].keep ? 400 : 40) : 0));
    }
  };
  walk(0, 0);
  return best;
}

export function dots(chart: Chart): string {
  const points = [...chart.series[0].points].sort((a, b) => a.value - b.value), sized = points.some((p) => p.size !== undefined);
  const values = points.map((p) => p.value), low = chart.zero ? 0 : Math.min(...values), high = Math.max(...values);
  const pad = (high - low) * 0.015, min = chart.zero ? 0 : low - pad, max = high + pad, at = (v: number) => (v - min) / (max - min || 1);
  const roomy = Math.min(1.45, Math.max(0.85, Math.sqrt(146 / points.length)));
  const named = points.map((p, i) => ({ p, i })).filter(({ p }) => p.highlight || p.second || p.named);
  const answer = chart.ref?.answer ? chart.ref : undefined;

  const layers: string[] = [], offsets = points.map(() => [] as number[]), radii = points.map(() => [] as number[]), sizes: string[] = [];
  for (const tier of TIERS) {
    const width = tier.width - INSET.left - INSET.right;
    const placed = pack(points.map((p) => ({ x: at(p.value) * width, r: sized ? Math.max(tier.least, tier.grow * Math.sqrt(p.size ?? 0)) : tier.plain * roomy })));
    /* Names are placed for the narrowest screen in the tier. Gaps only grow from there. */
    const tight = (tier.key === 'a' ? 288 : tier.width) - INSET.left - INSET.right;
    const flagged = [
      ...named.map(({ p, i }) => ({ x: at(p.value) * tight, name: p.label, value: label(chart, p.value), i, className: p.highlight ? 'hi' : '' })),
      ...(answer ? [{ x: at(answer.value) * tight, name: answer.label, value: label(chart, answer.value), i: -1, className: 'answer' }] : []),
    ];
    let plan: Spot[] | undefined;
    const wide = (f: (typeof flagged)[number]) => measure(f.name, 15);
    /* When a narrow chart cannot hold every name, the longest goes. The table still has it. */
    while (!(plan = flags(flagged.map((f) => ({ x: f.x, width: measure(`${f.name} ${f.value}`, 15), bare: wide(f), keep: Boolean(f.className) })), tight))) {
      const longest = flagged.filter((f) => !f.className).sort((a, b) => wide(b) - wide(a))[0] ?? flagged.at(-1)!;
      flagged.splice(flagged.indexOf(longest), 1);
    }
    const rowsHigh = flagged.length ? Math.max(...plan.map((p) => p.row)) + 1 : 0, head = rowsHigh * ROW + (rowsHigh ? 12 : 4);
    const middle = head + Math.max(...placed.map((d) => d.r - d.y)), height = Math.ceil(middle + Math.max(...placed.map((d) => d.y + d.r)) + 8);
    placed.forEach((d, i) => { offsets[i].push(Math.round((middle + d.y) * 10) / 10); radii[i].push(Math.round(d.r * 10) / 10); });
    sizes.push(`--h${tier.key}:${height}px`);

    const marks = ticks(chart.zero ? 0 : low, high, tier.ticks), names = marks.map((v) => tick(v, chart.unit, chart.plus) + (chart.suffix ?? ''));
    const axis = marks.map((v, i) => `<span class="gl" style="left:${pct(at(v))}"><em>${esc(names[i])}</em></span>`);
    const tags = flagged.map((f, j) => {
      const top = (rowsHigh - 1 - plan[j].row) * ROW, end = f.i < 0 ? height : middle + placed[f.i].y - placed[f.i].r;
      return `<span class="${cls('flag', f.className, plan[j].side < 0 && 'left')}" style="left:${pct(f.x / tight)};top:${top}px;height:${(end - top).toFixed(1)}px"><b>${esc(f.name)}${plan[j].bare ? '' : ` <em>${esc(f.value)}</em>`}</b></span>`;
    });
    let ref = '';
    if (chart.ref && !answer) {
      const x = at(chart.ref.value) * tight, w = measure(chart.ref.label, 13, false) + 44;
      const shift = Math.min(0, tight + INSET.right - w - x);
      ref = `<span class="ref" style="left:${pct(x / tight)}"><em${shift ? ` style="left:${Math.round(shift)}px"` : ''}>${esc(chart.ref.label)}</em></span>`;
    }
    layers.push(`<div class="layer t-${tier.key}">${axis.join('')}${ref}${tags.join('')}</div>`);
  }

  const circles = points.map((p: Point, i) => {
    const place = TIERS.map((t, k) => `--${t.key}:${offsets[i][k]}`).join(';');
    const size = sized ? ';' + TIERS.map((t, k) => `--r${t.key}:${radii[i][k]}`).join(';') : '';
    return `<i class="${cls('d', p.highlight && 'hi', (p.second || (p.named && !sized)) && 'on2')}" style="left:${pct(at(p.value))};${place}${size}" data-k="${esc(p.label)}"${tip(full(chart, p.value), p.label, ...(p.more ?? []))}${p.link ? ` data-href="${esc(p.link)}"` : ''}></i>`;
  });
  const plain = sized ? [] : TIERS.map((t) => `--r${t.key}:${(t.plain * roomy).toFixed(1)}`);
  return `<div class="${cls('dots', chart.ref && !answer && 'has-foot')}" aria-hidden="true" style="${[...sizes, ...plain].join(';')}"><div class="area">${layers.join('')}${circles.join('')}</div></div>`;
}
