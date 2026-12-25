/* Every state over time on one scale. Most lines are quiet. The ones the page is about are blue, the reader's
   own is in ink, and both carry their name and how far they moved where they end.
   The scale doesn't start at zero, because these are scores and not amounts, so its numbers are always shown. */
import { tick } from '../lib/format.ts';
import { cls, esc, full, label, pct, tip, ticks } from './base.ts';
import { measure } from './measure.ts';
import type { Chart, Series } from './types.ts';

/** Heights are fixed for each width, so names can be kept apart before any browser draws them. */
export const STRAND_TIERS = [
  { key: 's', width: 326, height: 340, line: 17, size: 14 },
  { key: 'm', width: 540, height: 400, line: 19, size: 15 },
  { key: 'w', width: 860, height: 500, line: 21, size: 17 },
] as const;
/** From the end of a line to its name. */
export const LEAD = 26;

export interface Strand { series: Series; look: 'quiet' | 'pick' | 'own'; /** The reader's own. It keeps its blue when the page is about it too. */ mine: boolean; first: number; last: number; moved: string; /** Something to know before believing the change, such as "could be chance". From the last point. */ note: string }

/** "up 4 points" says more than two scores do. A change that rounds to nothing says so. */
export function moved(chart: Chart, series: Series): string {
  const change = series.points.at(-1)!.value - series.points[0].value, size = Math.round(Math.abs(change)), word = chart.suffix?.trim() || (chart.unit === 'index' ? 'points' : '');
  if (chart.unit === 'index' || chart.unit === 'count') return size ? `${change < 0 ? 'down' : 'up'} ${size}${word && ` ${size === 1 ? word.replace(/s$/, '') : word}`}` : 'about the same';
  return `${change < 0 ? 'down' : 'up'} ${label({ ...chart, plus: false }, Math.abs(change))}`;
}

/** The quiet lines come first and the reader's own comes last, so the ones that matter are on top. */
export function strands(chart: Chart): Strand[] {
  const rank = { quiet: 0, pick: 1, own: 2 };
  return chart.series.map((series): Strand => ({
    series, mine: Boolean(series.place) && series.place === chart.own,
    look: chart.picked?.includes(series.name) ? 'pick' : series.place && series.place === chart.own ? 'own' : 'quiet',
    first: series.points[0].value, last: series.points.at(-1)!.value, moved: moved(chart, series), note: series.points.at(-1)!.note ?? '',
  })).sort((a, b) => rank[a.look] - rank[b.look] || Number(a.mine) - Number(b.mine) || b.last - a.last);
}

/** A scale just wide enough for every line, on round numbers. */
export function reach(chart: Chart): { min: number; max: number; marks: number[]; at(v: number): number } {
  const all = chart.series.flatMap((s) => s.points.map((p) => p.value)), low = Math.min(...all), high = Math.max(...all), pad = (high - low) * 0.035, min = low - pad, max = high + pad;
  return { min, max, marks: ticks(min, max, 4).filter((m) => m >= min && m <= max), at: (v) => (v - min) / (max - min || 1) };
}

/** Tests come at uneven times, so five years are drawn longer than two. */
export function across(chart: Chart): (label: string) => number {
  const labels = chart.series[0].points.map((p) => p.label), years = labels.map((l) => Number(/\d{4}/.exec(l)?.[0])), timed = years.every((y, i) => y > (years[i - 1] ?? 0));
  const from = timed ? years[0] : 0, to = timed ? years.at(-1)! : labels.length - 1;
  return (l) => { const i = labels.indexOf(l); return ((timed ? years[i] : i) - from) / (to - from || 1); };
}

/** Move names apart until none touch, as little as possible, and keep them on the chart. `y` is a name's middle. */
export function apart(items: { y: number; high: number }[], height: number, gap = 5): number[] {
  const order = items.map((it, i) => ({ ...it, i, at: it.y })).sort((a, b) => a.y - b.y);
  for (let pass = 0; pass < 80; pass++) {
    order.forEach((o) => { o.at = Math.min(height - o.high / 2, Math.max(o.high / 2, o.at)); });
    for (let k = 1; k < order.length; k++) {
      const short = (order[k].high + order[k - 1].high) / 2 + gap - (order[k].at - order[k - 1].at);
      if (short > 0) { order[k].at += short / 2; order[k - 1].at -= short / 2; }
    }
  }
  const out: number[] = [];
  order.forEach((o) => { out[o.i] = o.at; });
  return out;
}

/** A name on one line or two, whichever keeps the column narrow. */
function split(name: string, size: number, room: number): string[] {
  if (measure(name, size) <= room || !name.includes(' ')) return [name];
  const words = name.split(' '), cut = words.length - 1;
  return [words.slice(0, cut).join(' '), words[cut]];
}

export function strandChart(chart: Chart): string {
  const all = strands(chart), scale = reach(chart), x = across(chart), labels = chart.series[0].points.map((p) => p.label), named = all.filter((s) => s.look !== 'quiet');
  const names = scale.marks.map((m) => (chart.unit === 'index' ? String(m) : tick(m, chart.unit))), gutter = Math.max(...names.map((n) => measure(n, 13, false))) + 10;
  /* Room for the longest name anybody can pick, so the lines hold still when the reader changes state. */
  const rooms = STRAND_TIERS.map((t) => {
    const cap = t.key === 's' ? 92 : 170;
    return Math.max(...all.flatMap((s) => [...split(s.series.name, t.size, cap), s.moved, s.note].map((w, i, l) => (i > l.length - 3 ? measure(w, t.size - 1, false) : measure(w, t.size)))));
  });
  const xy = (s: Strand) => s.series.points.map((p) => `${(x(p.label) * 1000).toFixed(1)},${((1 - scale.at(p.value)) * 1000).toFixed(1)}`).join('L');
  const paths = all.map((s, i) => `<g class="${cls(s.look, s.mine && 'mine')}" data-m="${i}">${s.look === 'quiet' ? '' : `<path class="halo" d="M${xy(s)}"/>`}<path class="ln" d="M${xy(s)}"/><path class="hit" d="M${xy(s)}"/></g>`);
  /* The end of every line answers to a finger or an arrow key. wire.ts lights up its line with it. */
  const ends = all.map((s, i) => ({ s, i })).sort((a, b) => b.s.last - a.s.last).map(({ s, i }) => {
    const [from, to] = [s.series.points[0], s.series.points.at(-1)!];
    return `<i class="${cls('d', s.look, s.mine && 'mine')}" data-m="${i}"${s.series.place ? ` data-place="${esc(s.series.place)}"` : ''} style="left:100%;top:${pct(1 - scale.at(s.last))}"${tip(s.series.name, `${full(chart, to.value)} in ${to.label}`, `${full(chart, from.value)} in ${from.label}`, s.moved[0].toUpperCase() + s.moved.slice(1) + (s.note && `, ${s.note}`))}></i>`;
  });
  const layers = STRAND_TIERS.map((t, k) => {
    const words = named.map((s) => split(s.series.name, t.size, t.key === 's' ? 92 : 170)), dot = named.map((s) => (1 - scale.at(s.last)) * t.height), tall = named.map((s, i) => words[i].length + 1 + (s.note ? 1 : 0));
    const at = apart(named.map((_, i) => ({ y: dot[i], high: tall[i] * t.line })), t.height);
    const leads = named.map((s, i) => { const from = dot[i], to = at[i] - ((tall[i] - 1) * t.line) / 2; return `<path class="${s.look}" d="M7 ${from.toFixed(1)}L${LEAD - 6} ${to.toFixed(1)}"/>`; });
    return `<div class="ends t-${t.key}" style="--room:${rooms[k]}px"><svg width="${LEAD}" height="${t.height}" viewBox="0 0 ${LEAD} ${t.height}">${leads.join('')}</svg>${named.map((s, i) => `<p class="${cls(s.look, s.mine && 'mine')}" style="top:${(at[i] - (tall[i] * t.line) / 2).toFixed(1)}px"><b>${words[i].map(esc).join('<br>')}</b><br>${esc(s.moved)}${s.note && `<br><small>${esc(s.note)}</small>`}</p>`).join('')}</div>`;
  });
  /* The first and last years always show. One between them goes where it would touch a neighbor. */
  const lost = STRAND_TIERS.map((t, k) => {
    const room = t.width - gutter - rooms[k] - LEAD, at = (l: string) => x(l) * room, wide = (l: string) => measure(l, 13, false) + 12, end = at(labels.at(-1)!) - wide(labels.at(-1)!), out = new Set<string>();
    let from = wide(labels[0]);
    for (const l of labels.slice(1, -1)) if (at(l) - wide(l) / 2 < from || at(l) + wide(l) / 2 > end) out.add(l); else from = at(l) + wide(l) / 2;
    return out;
  });
  const grid = scale.marks.map((m, i) => `<span class="gl" style="bottom:${pct(scale.at(m))}"><em>${esc(names[i])}</em></span>`), years = labels.map((l, i) => `<span class="${cls('yr', i === 0 && 'first', i === labels.length - 1 && 'last', ...lost.map((list, k) => list.has(l) && `${STRAND_TIERS[k].key}-x`))}" style="left:${pct(x(l))}"><em>${esc(l)}</em></span>`);
  return `<div class="strands" aria-hidden="true" style="--gutter:${gutter}px;${STRAND_TIERS.map((t, k) => `--r${t.key}:${rooms[k]}px;--h${t.key}:${t.height}px`).join(';')}"><div class="area">${grid.join('')}${years.join('')}<svg class="all" viewBox="0 0 1000 1000" preserveAspectRatio="none">${paths.join('')}</svg>${ends.join('')}${layers.join('')}</div></div>`;
}
