/* Amounts over time: columns() and lines(). Both start at zero. A year with no figure keeps its place on
   the axis and nothing is drawn across it. */
import { tick } from '../lib/format.ts';
import { TIERS, cls, esc, full, label, partialWords, pct, periodLabels, scaleSuffix, tip, ticks } from './base.ts';
import { measure } from './measure.ts';
import { isAhead, periodsOf, runs } from './timeline.ts';
import type { Chart, Point, Series } from './types.ts';

interface Scale { min: number; max: number; marks: number[]; at(v: number): number; gutter: number; names: string[] }

/** A scale from zero to just past the data, with room to read. */
function scale(chart: Chart, values: number[]): Scale {
  const low = Math.min(0, ...values), high = Math.max(0, ...values);
  const marks = ticks(low, high, 4), pad = (high - low) * 0.02;
  const min = low < 0 ? Math.min(low - pad, marks[0]) : 0, max = high > 0 ? Math.max(high + pad, marks.at(-1)!) : 0;
  const names = marks.map((v) => tick(v, chart.unit, chart.plus) + scaleSuffix(chart));
  return { min, max, marks, names, at: (v) => (v - min) / (max - min || 1), gutter: Math.max(...names.map((n) => measure(n, 13, false))) + 10 };
}

const grid = (s: Scale) =>
  s.marks.map((v, i) => `<span class="${cls('gl', v === 0 && 'zero')}" style="bottom:${pct(s.at(v))}"><em>${esc(s.names[i])}</em></span>`).join('');

/** Heights the words are placed for, one for each width. */
const heights = (chart: Chart) => TIERS.map((t) => (chart.compact ? 150 : t.height));

const key = (items: { name: string; className: string }[], className = '') =>
  `<p class="${cls('key', className)}">${items.map((k) => `<span><i class="${k.className}"></i>${esc(k.name)}</span>`).join('')}</p>`;

/** The lighter band behind the years that have not happened yet. */
export const aheadBand = (from: number) => `<span class="ahead" style="left:${pct(from)}"><em>Forecast</em></span>`;
export const aheadWords = (chart: Chart) => (chart.forecast?.note ? `${chart.forecast.from} and later: ${chart.forecast.note}` : '');
const aheadTip = (chart: Chart, ahead: boolean) => ahead && `Forecast${chart.forecast!.note ? `: ${chart.forecast!.note}` : ''}`;

/* ---------- columns ---------- */

/** Which columns get a printed value at each width, and which way the words lean to miss their neighbours. */
function caps(chart: Chart, slots: (Point | undefined)[], ahead: boolean[], s: Scale): string[][] {
  const n = slots.length, real = slots.flatMap((p, i) => (p ? [i] : [])), value = (i: number) => slots[i]!.value;
  const texts = slots.map((p) => (p ? label(chart, p.value) : '')), whole = real.filter((i) => !slots[i]!.partial && !ahead[i]), known = whole.length ? whole : real;
  const top = known.reduce((a, b) => (value(b) > value(a) ? b : a)), bottom = known.reduce((a, b) => (value(b) < value(a) ? b : a));
  const order = [...new Set([
    ...real.filter((i) => slots[i]!.highlight), ...real.filter((i) => slots[i]!.partial || ahead[i]), top, bottom, known.at(-1)!, known[0], ...(real.length <= 8 ? real : []),
  ])];
  const out = slots.map(() => [] as string[]), high = heights(chart);
  TIERS.forEach((tier, t) => {
    const slot = (tier.width - s.gutter) / n, bar = Math.min(slot * 0.68, 48), left = (i: number) => slot * i + (slot - bar) / 2;
    const end = (i: number) => s.at(value(i)) * high[t];
    const placed: { x0: number; x1: number; y: number }[] = [];
    for (const i of order) {
      const w = measure(texts[i], 14), under = value(i) < 0, base = under ? end(i) - 21 : end(i);
      const options = [['c', left(i) + bar / 2 - w / 2], ['r', left(i) + bar - w], ['l', left(i)]] as const;
      const fit = options.find(([, x0]) => {
        const x1 = x0 + w;
        /* Never over the numbers on the scale. */
        if (x0 < -2 || x1 > tier.width - s.gutter + 2) return false;
        if (placed.some((p) => x0 < p.x1 + 6 && x1 > p.x0 - 6 && Math.abs(p.y - base) < 18)) return false;
        /* Clear of any neighbour that reaches as far as the words do. */
        return real.every((j) => j === i || left(j) > x1 + 2 || left(j) + bar < x0 - 2 || (under ? value(j) >= 0 || end(j) > base + 18 : value(j) <= 0 || end(j) < base + 3));
      });
      if (fit) placed.push({ x0: fit[1], x1: fit[1] + w, y: base });
      out[i].push(`${tier.key}-${fit ? fit[0] : 'x'}`);
    }
    slots.forEach((_, i) => { if (!order.includes(i)) out[i].push(`${tier.key}-x`); });
  });
  return out;
}

export function columns(chart: Chart): string {
  const points = chart.series[0].points, xs = periodsOf(points.map((p) => p.label)), slots = xs.map((x) => points.find((p) => p.label === x));
  const s = scale(chart, points.map((p) => p.value)), zero = s.at(0), ahead = xs.map((x) => isAhead(chart, x, xs));
  const labels = periodLabels(xs, (w) => (w - s.gutter) / xs.length), places = caps(chart, slots, ahead, s);
  const body = slots.map((p, i) => {
    if (!p) return `<div class="col gone"${tip('No figure', xs[i])}>${labels.html[i]}</div>`;
    const height = Math.abs(s.at(p.value) - zero), bottom = Math.min(zero, s.at(p.value));
    const shown = places[i].some((c) => !c.endsWith('x'));
    const cap = shown ? `<b class="${cls('cap', p.value < 0 && 'under', ...places[i])}" style="${p.value < 0 ? `top:${pct(1 - bottom)}` : `bottom:${pct(bottom + height)}`}">${esc(label(chart, p.value))}</b>` : '';
    return `<div class="${cls('col', p.highlight && 'hi', ahead[i] ? 'guess' : p.partial && 'part')}"${tip(full(chart, p.value), p.label, aheadTip(chart, ahead[i]) || partialWords(p), ...(p.more ?? []))}>` +
      `<i style="bottom:${pct(bottom)};height:${pct(height)}"></i>${cap}${labels.html[i]}</div>`;
  });
  const partial = points.find((p) => p.partial && !isAhead(chart, p.label, xs)), first = ahead.indexOf(true);
  const keys = [
    ...(partial ? [{ name: partial.note ? `${partial.label} is partial: ${partial.note}` : `${partial.label} is partial`, className: cls('hatch', partial.highlight && 'hi') }] : []),
    ...(aheadWords(chart) ? [{ name: aheadWords(chart), className: cls('box', slots[first]?.highlight && 'hi') }] : []),
  ];
  return (keys.length ? key(keys) : '') +
    `<div class="${cls('cols', labels.className, s.min < 0 && 'dips', first >= 0 && 'has-ahead', chart.compact && 'compact')}" aria-hidden="true" style="--n:${xs.length};--gutter:${s.gutter}px"><div class="area">${first >= 0 ? aheadBand(first / xs.length) : ''}${grid(s)}${body.join('')}</div></div>`;
}

/* ---------- lines ---------- */

/** Every period in any series, in order, with the missing ones. */
export const periods = (series: Series[]): string[] => periodsOf(series.flatMap((s) => s.points.map((p) => p.label)));

/** The answer's line is blue and drawn last. The next is ink, then the quiet green. */
export function lineStyles(chart: Chart): string[] {
  const lead = Math.max(0, chart.series.findIndex((s) => s.name === chart.lead)), rest = ['two', 'three', 'four'];
  return chart.series.map((_, i) => (i === lead ? 'lead' : rest.shift()!));
}

/** The pieces of one line: solid for full years, dashed for partial ones and dotted for a forecast. */
export function pieces(points: Point[], ahead: (label: string) => boolean): { look: '' | 'dash' | 'guess'; points: Point[] }[] {
  const out: { look: '' | 'dash' | 'guess'; points: Point[] }[] = [];
  points.slice(1).forEach((p, i) => {
    const look = ahead(p.label) ? 'guess' : p.partial || points[i].partial ? 'dash' : '', last = out.at(-1);
    if (last?.look === look) last.points.push(p); else out.push({ look, points: [points[i], p] });
  });
  return out;
}

export function lines(chart: Chart): string {
  const xs = periods(chart.series), s = scale(chart, chart.series.flatMap((r) => r.points.map((p) => p.value))), styles = lineStyles(chart), n = xs.length;
  const x = (l: string) => (n > 1 ? xs.indexOf(l) / (n - 1) : 0), many = chart.series.length > 1, tall = heights(chart), small = tall[0], ahead = (l: string) => isAhead(chart, l, xs);
  const split = chart.series.map((r) => runs(r.points, xs));

  /* A value and a name for the last figure of each line. A line that stops a year or two early still gets
     its words at the right edge, with the year. One that stops long before gets them where it stops. */
  const ends = chart.series.map((r, i) => {
    const point = r.points.at(-1)!, early = n - 1 - xs.indexOf(point.label);
    return { r, i, point, early, edge: early <= Math.max(1, Math.round(n * 0.12)), y: (1 - s.at(point.value)) * small, text: label(chart, point.value) };
  });
  const line = many ? 34 : 20;
  const stack = ends.filter((e) => e.edge).sort((a, b) => a.y - b.y).map((e) => ({ ...e, moved: e.y }));
  for (let pass = 0; pass < 60; pass++) for (let j = 1; j < stack.length; j++) {
    const gap = stack[j].moved - stack[j - 1].moved;
    if (gap < line) { stack[j].moved += (line - gap) / 2; stack[j - 1].moved -= (line - gap) / 2; }
  }
  const over = Math.max(0, ...stack.map((e) => e.moved + (many ? 13 : 6) - small));
  const name = (e: (typeof ends)[number]) => `${many ? e.r.name : ''}${e.early ? `${many ? ', ' : 'in '}${e.point.label}` : ''}`;
  const wide = Math.max(0, ...stack.map((e) => Math.max(measure(e.text, 15), measure(name(e), 14, e.i === styles.indexOf('lead'))))) + 16;
  const narrow = Math.max(0, ...stack.map((e) => Math.max(measure(e.text, 15), e.early ? measure(e.point.label, 13, false) : 0))) + 12;

  /* Words on the plot itself go where no line crosses them, or nowhere. */
  const sample = (width: number, height: number) => split.flatMap((parts) => parts.flatMap((run) => (run.length < 2 ? run.map((p) => ({ x: x(p.label) * width, y: s.at(p.value) * height })) : run.slice(1).flatMap((q, i) => {
    const a = run[i], steps = Math.max(4, Math.ceil(((x(q.label) - x(a.label)) * width) / 6));
    return Array.from({ length: steps + 1 }, (_, k) => ({ x: (x(a.label) + ((x(q.label) - x(a.label)) * k) / steps) * width, y: (s.at(a.value) + ((s.at(q.value) - s.at(a.value)) * k) / steps) * height }));
  }))));
  type Side = 'c' | 'b' | 'a' | 'uc' | 'ub' | 'ua';
  /** For each width, the side of a point where its words fit: above or under it, centred, ending at it or starting at it. */
  const sides = (p: Point, text: (tier: number) => number, taken: { x0: number; x1: number; y0: number; y1: number }[][]) => TIERS.map((tier, t) => {
    const width = tier.width - s.gutter - (t ? wide : narrow), px = x(p.label) * width, py = s.at(p.value) * tall[t], w = text(t), all = sample(width, tall[t]);
    const at: Record<Side, [number, number]> = { c: [px - w / 2, py + 9], b: [px - w + 5, py + 9], a: [px - 5, py + 9], uc: [px - w / 2, py - 25], ub: [px - w + 5, py - 25], ua: [px - 5, py - 25] };
    const fit = (Object.keys(at) as Side[]).find((side) => {
      const [x0, y0] = at[side], x1 = x0 + w, y1 = y0 + 15;
      return x0 >= -2 && x1 <= width + (t ? wide : narrow) && y0 >= 2 && !all.some((o) => o.x > x0 - 3 && o.x < x1 + 3 && o.y > y0 - 2 && o.y < y1 + 1) && !taken[t].some((b) => x0 < b.x1 + 8 && x1 > b.x0 - 8 && y0 < b.y1 + 2 && y1 > b.y0 - 2);
    });
    if (fit) taken[t].push({ x0: at[fit][0], x1: at[fit][0] + w, y0: at[fit][1], y1: at[fit][1] + 15 });
    return `${tier.key}-${fit ?? 'x'}`;
  });
  /* The words at the right edge are there already. */
  const taken = TIERS.map((tier, t) => { const width = tier.width - s.gutter - (t ? wide : narrow); return stack.map((e) => { const y = tall[t] - (1 - s.at(e.point.value)) * tall[t] - (e.moved - over - e.y); return { x0: width + 8, x1: width + 400, y0: y - (many ? 20 : 10), y1: y + (many ? 20 : 10) }; }); });
  const spot = (p: Point, value: string, extra: string, className: string) => {
    const places = sides(p, (t) => measure(value, 14) + (extra ? measure(extra, 14, false) + 5 : 0) * (className.includes('stop') && !t ? 0 : 1), taken);
    return places.every((c) => c.endsWith('-x')) ? '' : `<span class="${cls('spot', className, ...places)}" style="left:${pct(x(p.label))};bottom:${pct(s.at(p.value))}"><b>${esc(value)}</b>${extra ? ` <small>${esc(extra)}</small>` : ''}</span>`;
  };
  const onPlot = [
    ...ends.filter((e) => !e.edge).map((e) => spot(e.point, e.text, many ? e.r.name : `in ${e.point.label}`, 'stop')),
    ...chart.series.flatMap((r, i) => r.points.filter((p) => p.highlight && p !== r.points.at(-1)).map((p) => spot(p, label(chart, p.value), `in ${p.label}`, cls('mark', styles[i])))),
    ...(many || chart.series[0].points[0].highlight || !chart.series[0].points[0].value ? [] : [spot(chart.series[0].points[0], label(chart, chart.series[0].points[0].value), '', 'first')]),
  ];
  const endLabels = stack.map((e) => `<span class="${cls('end', styles[e.i])}" style="top:calc(${pct(1 - s.at(e.point.value))} + ${(e.moved - over - e.y).toFixed(1)}px)"><b>${esc(e.text)}</b>${name(e) ? `<small>${esc(name(e))}</small>` : ''}${e.early ? `<em>${esc(e.point.label)}</em>` : ''}</span>`);

  const xy = (p: Point) => `${(x(p.label) * 1000).toFixed(1)},${((1 - s.at(p.value)) * 1000).toFixed(1)}`;
  const paths = chart.series.map((r, i) => ({ r, i })).sort((a, b) => Number(styles[a.i] === 'lead') - Number(styles[b.i] === 'lead')).map(({ i }) => split[i].map((run) =>
    (many ? '' : `<path class="wash" d="M${xy({ ...run[0], value: 0 })}L${run.map(xy).join('L')}L${xy({ ...run.at(-1)!, value: 0 })}Z"/>`) +
    pieces(run, ahead).map((q) => `<path class="${cls('ln', styles[i], q.look)}" d="M${q.points.map(xy).join('L')}"/>`).join('')).join(''));
  const dot = (p: Point, i: number, className = '') => `<i class="${cls('dot', styles[i], (p.partial || ahead(p.label)) && 'open', className)}" style="left:${pct(x(p.label))};top:${pct(1 - s.at(p.value))}"></i>`;
  /* A figure with no neighbours has no line, so it gets a dot of its own. */
  const dots = chart.series.flatMap((r, i) => [
    ...split[i].filter((run) => run.length === 1 && run[0] !== r.points.at(-1)).map((run) => dot(run[0], i, 'lone')),
    ...r.points.filter((p) => p.highlight && p !== r.points.at(-1)).map((p) => dot(p, i)), dot(r.points.at(-1)!, i),
  ]);

  const labels = periodLabels(xs, (w) => (w - s.gutter - (w > 520 ? wide : narrow)) / Math.max(1, n - 1));
  const hits = xs.map((period, i) => {
    /* A line that had not started yet, or has stopped, is not missing a figure. */
    const here = chart.series.map((r) => ({ name: r.name, p: r.points.find((p) => p.label === period), on: i >= xs.indexOf(r.points[0].label) && i <= xs.indexOf(r.points.at(-1)!.label) })).filter((h) => h.on), some = here.filter((h) => h.p), partial = some.find((h) => h.p!.partial)?.p;
    const said = !some.length ? ['No figure', period] : many ? [period, ...here.map((h) => `${h.name}: ${h.p ? full(chart, h.p.value) : 'no figure'}`)] : [full(chart, some[0].p!.value), period];
    return hit(i, n, said, (ahead(period) ? aheadTip(chart, true) : partial && partialWords(partial)) || '', labels.html[i]);
  });
  const partial = chart.series.flatMap((r) => r.points).find((p) => p.partial && !ahead(p.label)), first = xs.findIndex(ahead);
  const notes = [
    ...(partial ? [{ name: `${partial.label} is partial${partial.note ? `: ${partial.note}` : ''}`, className: 'dash' }] : []),
    ...(aheadWords(chart) ? [{ name: aheadWords(chart), className: 'guess' }] : []),
  ];
  return (many ? key(chart.series.map((r, i) => ({ name: r.name, className: styles[i] })), 'names') : '') + (notes.length ? key(notes) : '') +
    `<div class="${cls('lines', labels.className, first >= 0 && 'has-ahead', chart.compact && 'compact')}" aria-hidden="true" style="--gutter:${s.gutter}px;--wide:${wide}px;--narrow:${narrow}px"><div class="area">${first > 0 ? aheadBand((first - 1) / (n - 1)) : ''}${grid(s)}` +
    `<svg viewBox="0 0 1000 1000" preserveAspectRatio="none" aria-hidden="true">${paths.join('')}</svg>${dots.join('')}${hits.join('')}${endLabels.join('')}${onPlot.join('')}</div></div>`;
}

/** The touch area around one period on a line, and the period's name under it. It reaches halfway to the
    next period on each side and never past the ends of the plot. */
export function hit(i: number, n: number, said: string[], note: string, name: string): string {
  const at = n > 1 ? i / (n - 1) : 0.5, half = n > 1 ? 0.5 / (n - 1) : 0.5, from = Math.max(0, at - half), to = Math.min(1, at + half);
  return `<div class="x" style="left:${pct(from)};width:${pct(to - from)};--at:${pct((at - from) / (to - from))}"${tip(...said, note)}><i></i>${name}</div>`;
}
