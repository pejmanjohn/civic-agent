/* Amounts over time: columns() and lines(). Both start at zero. A year with no figure keeps its place on
   the axis and nothing is drawn across it. */
import { tick } from '../lib/format.ts';
import { TIERS, cls, esc, full, label, partialWords, pct, periodLabels, scaleSuffix, tip, ticks } from './base.ts';
import { KEYS, LEAST, LINE, SIZE, linesIn, told, type Key, type Room } from './callouts.ts';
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

/** Every value without its unit, for columns too narrow for "$6.3B". The unit goes above the chart once. */
function bare(chart: Chart, values: number[]): { unit: string; say: (v: number) => string } | undefined {
  const most = Math.max(...values.map(Math.abs)), minus = (v: number, text: string) => (v < 0 ? '\u2212' : chart.plus && v > 0 ? '+' : '') + text;
  if ((chart.unit === 'usd' || chart.unit === 'usd_price') && most >= 1e6) {
    const [size, unit] = most >= 999_500_000 ? [1e9, 'Billions of dollars'] : [1e6, 'Millions of dollars'], usual = most >= 1e8 && most < 999_500_000 ? 0 : 1;
    /* A small amount gets one more decimal before it would read as zero. */
    return { unit, say: (v) => minus(v, v && !Number((Math.abs(v) / size).toFixed(usual)) ? (Math.abs(v) / size).toFixed(usual + 1) : (Math.abs(v) / size).toFixed(usual)) };
  }
  const texts = values.map((v) => label(chart, v));
  if (texts.every((t) => t.endsWith('%'))) return { unit: 'Percent', say: (v) => label(chart, v).replace('%', '') };
  if (texts.every((t) => /^[\u2212+]?\$[\d,.]+$/.test(t))) return { unit: 'Dollars', say: (v) => label(chart, v).replace('$', '') };
  return undefined;
}

type Side = 'c' | 'r' | 'l' | 'x';
interface Caps { side: Side; bare: boolean; /** Set just above the line across the chart, which would cross it. */ lift: boolean }
interface Plot { width: number; height: number; gutter: number; /** How high that line is, as a part of the height. */ level?: number }

/** Where the printed values go at one width, and which way each leans to miss its neighbours. */
function fitCaps(slots: (Point | undefined)[], s: Scale, plot: Plot, order: number[], choices: (i: number) => { text: string; bare: boolean; sides: Side[] }[]): Map<number, Caps> {
  const room = plot.width - plot.gutter, slot = room / slots.length, bar = Math.min(slot * 0.68, 48), left = (i: number) => slot * i + (slot - bar) / 2;
  const real = slots.flatMap((p, i) => (p ? [i] : [])), value = (i: number) => slots[i]!.value, end = (i: number) => s.at(value(i)) * plot.height;
  const placed: { x0: number; x1: number; y: number }[] = [], out = new Map<number, Caps>();
  for (const i of order) {
    const over = (plot.level ?? 0) * plot.height, under = value(i) < 0, lift = !under && end(i) < over && end(i) > over - 24, base = under ? end(i) - 21 : lift ? over : end(i);
    for (const { text, bare, sides } of choices(i)) {
      const w = measure(text, bare ? 13 : 14), at = { c: left(i) + bar / 2 - w / 2, r: left(i) + bar - w, l: left(i), x: 0 };
      const side = sides.find((k) => {
        const x0 = at[k], x1 = x0 + w;
        /* Never over the numbers on the scale. */
        if (x0 < -2 || x1 > room + 2) return false;
        if (placed.some((p) => x0 < p.x1 + (bare ? 3 : 6) && x1 > p.x0 - (bare ? 3 : 6) && Math.abs(p.y - base) < 18)) return false;
        /* Clear of any neighbour that reaches as far as the words do. */
        const clear = bare ? 0 : 2;
        return real.every((j) => j === i || left(j) > x1 + clear || left(j) + bar < x0 - clear || (under ? value(j) >= 0 || end(j) > base + 18 : value(j) <= 0 || end(j) < base + 3));
      });
      if (side) { placed.push({ x0: at[side], x1: at[side] + w, y: base }); out.set(i, { side, bare, lift }); break; }
    }
  }
  return out;
}

/** When every column can carry its own value the scale and its lines say nothing new, so they go. Otherwise
    the scale stays and only the columns that matter are written out. */
function caps(chart: Chart, slots: (Point | undefined)[], ahead: boolean[], s: Scale, short: ReturnType<typeof bare>, level?: number): Record<Key, { clean: boolean; at: Map<number, Caps> }> {
  const real = slots.flatMap((p, i) => (p ? [i] : [])), value = (i: number) => slots[i]!.value, high = heights(chart), text = (i: number) => label(chart, value(i));
  const first = [...real.filter((i) => slots[i]!.highlight), ...real.filter((i) => !slots[i]!.highlight)];
  const whole = real.filter((i) => !slots[i]!.partial && !ahead[i]), known = whole.length ? whole : real;
  const top = known.reduce((a, b) => (value(b) > value(a) ? b : a)), bottom = known.reduce((a, b) => (value(b) < value(a) ? b : a));
  const few = [...new Set([...real.filter((i) => slots[i]!.highlight), ...real.filter((i) => slots[i]!.partial || ahead[i]), top, bottom, known.at(-1)!, known[0], ...(real.length <= 8 ? real : [])])];
  return Object.fromEntries(KEYS.map((key, t) => {
    const all = { width: LEAST[key], height: high[t], gutter: 0, level }, full = fitCaps(slots, s, all, first, (i) => [{ text: text(i), bare: false, sides: ['c'] }]);
    if (full.size === real.length) return [key, { clean: true, at: full }];
    const plain = short && fitCaps(slots, s, all, first, (i) => [...(slots[i]!.highlight ? [{ text: text(i), bare: false, sides: ['c', 'r', 'l'] as Side[] }] : []), { text: short.say(value(i)), bare: true, sides: ['c'] }]);
    if (plain?.size === real.length) return [key, { clean: true, at: plain }];
    return [key, { clean: false, at: fitCaps(slots, s, { width: TIERS[t].width, height: high[t], gutter: s.gutter, level }, few, (i) => [{ text: text(i), bare: false, sides: ['c', 'r', 'l'] }]) }];
  })) as Record<Key, { clean: boolean; at: Map<number, Caps> }>;
}

export function columns(chart: Chart): string {
  const points = chart.series[0].points, xs = periodsOf(points.map((p) => p.label)), slots = xs.map((x) => points.find((p) => p.label === x)), n = xs.length;
  const s = scale(chart, [...points.map((p) => p.value), ...(chart.ref ? [chart.ref.value] : [])]), zero = s.at(0), level = chart.ref && s.at(chart.ref.value), ahead = xs.map((x) => isAhead(chart, x, xs)), first = ahead.indexOf(true);
  const short = bare(chart, points.map((p) => p.value)), plan = caps(chart, slots, ahead, s, short, level), gutter = (key: Key) => (plan[key].clean ? 0 : s.gutter);
  const labels = periodLabels(xs, (w) => (w - s.gutter) / n);

  /* ---------- words over the years ---------- */
  const high = heights(chart), order = (l: string) => xs.indexOf(l);
  const rooms = Object.fromEntries(KEYS.map((key, t): [Key, Room] => {
    const width = LEAST[key] - gutter(key), slot = width / n, bar = Math.min(slot * 0.68, 48), left = (i: number) => slot * i + (slot - bar) / 2, low = (i: number) => (slots[i]?.value ?? 0) < 0;
    return [key, {
      width, height: high[t], zero: 1 - zero, stop: first >= 0 ? slot * first : undefined,
      span: (c) => [left(order(c.from)), left(order(c.to ?? c.from)) + bar],
      top: (from, to) => {
        /* A printed value can lean over its neighbours, so it counts wherever its words reach. */
        const reach = (i: number): [number, number] => {
          const cap = plan[key].at.get(i), bare = [slot * i, slot * (i + 1)] as [number, number];
          if (!cap) return bare;
          const w = measure(cap.bare ? short!.say(slots[i]!.value) : label(chart, slots[i]!.value), 14), x0 = cap.side === 'r' ? left(i) + bar - w : cap.side === 'l' ? left(i) : left(i) + bar / 2 - w / 2;
          return [Math.min(bare[0], x0 - 6), Math.max(bare[1], x0 + w + 6)];
        };
        const under = xs.flatMap((_, i) => { const [a, b] = slots[i] ? reach(i) : [0, 0]; return slots[i] && b > from && a < to ? [i] : []; }), part = Math.max(zero, level ?? 0, ...under.map((i) => s.at(slots[i]!.value)));
        return { part, extra: under.some((i) => plan[key].at.has(i) && (plan[key].at.get(i)!.lift ? level! : s.at(slots[i]!.value)) > part - 24 / high[t]) ? 22 : 0 };
      },
      below: (c) => {
        const i = order(c.from);
        if (!low(i) || c.to) return undefined;
        let a = i, b = i;
        while (a > 0 && !low(a - 1)) a--;
        while (b < n - 1 && !low(b + 1)) b++;
        const cap = plan[key].at.get(i), lean = cap?.side === 'r' ? measure(label(chart, slots[i]!.value), 14) - bar : 0, right = i - a >= b - i;
        return right ? { from: slot * a, to: left(i) - 10 - Math.max(0, lean), right } : { from: left(i) + bar + 10, to: slot * (b + 1), right };
      },
    }];
  })) as Record<Key, Room>, says = told(chart, rooms);

  /* ---------- an amount to hold the columns against ---------- */
  const held = chart.ref && (() => {
    const value = label(chart, chart.ref.value), runs = [{ text: value, bold: true }, { text: chart.ref.label, bold: false }];
    /* Its words go right under the line, over the columns that leave the most room. With none, they go under the chart. */
    const spots = KEYS.map((key, t) => {
      const width = LEAST[key] - gutter(key), slot = width / n, room = (i: number) => {
        const p = slots[i], cap = plan[key].at.get(i);
        return cap?.lift ? 0 : level! * high[t] - (p ? Math.max(zero, s.at(p.value)) * high[t] + (cap ? 24 : 4) : 0);
      };
      let best: { left: number; width: number; lines: number } | undefined;
      for (let a = 0; a < n; a++) for (let b = a; b < n; b++) {
        const wide = Math.min(slot * (b - a + 1) - 12, 260), lines = wide >= 60 ? linesIn(runs, wide, SIZE[key]) : 99;
        if (Math.min(...slots.slice(a, b + 1).map((_, k) => room(a + k))) < lines * LINE[key] + 8) continue;
        if (!best || lines < best.lines || (lines === best.lines && wide > best.width)) best = { left: slot * a + 6, width: wide, lines };
      }
      return { key, best, at: best && `--${key}l:${pct(best.left / width)};--${key}w:${pct(best.width / width)}` };
    });
    const line = `<span class="${cls('level', chart.ref.answer && 'answer')}" style="bottom:${pct(level!)}"></span>`;
    return {
      on: line + `<p class="${cls('held', ...spots.map((x) => !x.best && `${x.key}-off`))}" style="${[...spots.flatMap((x) => x.at ?? []), `top:calc(${pct(1 - level!)} + 5px)`].join(';')}"><b>${esc(value)}</b> ${esc(chart.ref.label)}</p>`,
      under: spots.every((x) => x.best) ? '' : `<p class="${cls('ref-note across', ...spots.map((x) => x.best && `${x.key}-x`))}"><i></i>${esc(value)} ${esc(chart.ref.label)}</p>`,
    };
  })();

  const body = slots.map((p, i) => {
    if (!p) return `<div class="col gone"${tip('No figure', xs[i])}>${labels.html[i]}</div>`;
    const height = Math.abs(s.at(p.value) - zero), bottom = Math.min(zero, s.at(p.value)), at = KEYS.map((key) => ({ key, cap: plan[key].at.get(i) })), brief = at.some(({ cap }) => cap?.bare);
    const places = at.flatMap(({ key, cap }) => [`${key}-${cap?.side ?? 'x'}`, cap?.bare && `${key}-bare`, cap?.lift && `${key}-lift`]), value = esc(label(chart, p.value));
    const cap = at.some(({ cap }) => cap) ? `<b class="${cls('cap', p.value < 0 && 'under', ...places)}" style="${p.value < 0 ? `top:${pct(1 - bottom)}` : `bottom:${pct(bottom + height)}`}">${brief ? `<span class="unit-in">${value}</span><span class="unit-out">${esc(short!.say(p.value))}</span>` : value}</b>` : '';
    return `<div class="${cls('col', p.highlight && 'hi', ahead[i] ? 'guess' : p.partial && 'part')}"${tip(full(chart, p.value), p.label, aheadTip(chart, ahead[i]) || partialWords(p), ...(p.more ?? []))}>` +
      `<i style="bottom:${pct(bottom)};height:${pct(height)}"></i>${cap}${labels.html[i]}</div>`;
  });
  const partial = points.find((p) => p.partial && !isAhead(chart, p.label, xs));
  const keys = [
    ...(partial ? [{ name: partial.note ? `${partial.label} is partial: ${partial.note}` : `${partial.label} is partial`, className: cls('hatch', partial.highlight && 'hi') }] : []),
    ...(aheadWords(chart) ? [{ name: aheadWords(chart), className: cls('box', slots[first]?.highlight && 'hi') }] : []),
  ];
  const units = KEYS.filter((key) => [...plan[key].at.values()].some((c) => c.bare)), clean = KEYS.filter((key) => plan[key].clean).map((key) => `${key}-clean`);
  return (keys.length ? key(keys) : '') + (units.length ? `<p class="${cls('unit', ...KEYS.filter((k) => !units.includes(k)).map((k) => `${k}-x`))}">${esc(short!.unit)}</p>` : '') +
    `<div class="${cls('cols', labels.className, ...clean, s.min < 0 && 'dips', first >= 0 && 'has-ahead', chart.compact && 'compact', says?.className)}" aria-hidden="true" style="${[`--n:${n}`, `--scale:${s.gutter}px`, held && `--level:${pct(level!)}`, says?.style].filter(Boolean).join(';')}"><div class="area">${first >= 0 ? aheadBand(first / n) : ''}${grid(s)}${body.join('')}${held?.on ?? ''}${says?.html ?? ''}</div></div>${held?.under ?? ''}${says?.list ?? ''}`;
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
  const named = many && ends.every((e) => e.edge && measure(name(e), 14, e.i === styles.indexOf('lead')) <= 78);
  const narrow = Math.max(0, ...stack.map((e) => Math.max(measure(e.text, 15), named ? measure(name(e), 14, e.i === styles.indexOf('lead')) : e.early ? measure(e.point.label, 13, false) : 0))) + 12;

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
  /* Words over the years, and the line that drops from one of them to its point. */
  const highest = (l: string) => Math.max(...chart.series.flatMap((r) => r.points.filter((p) => p.label === l).map((p) => s.at(p.value))), 0);
  const rooms = Object.fromEntries(KEYS.map((key, t): [Key, Room] => {
    const width = LEAST[key] - s.gutter - (t ? wide : narrow);
    return [key, {
      width, height: tall[t], zero: 1 - s.at(0), stop: undefined, below: () => undefined,
      span: (c) => [x(c.from) * width, x(c.to ?? c.from) * width],
      top: (from, to) => ({ part: Math.max(...xs.filter((l) => x(l) * width >= from - width / n && x(l) * width <= to + width / n).map(highest)), extra: chart.series.some((r) => r.points.some((p) => p.highlight && x(p.label) * width >= from - 40 && x(p.label) * width <= to + 40)) ? 26 : 6 }),
    }];
  })) as Record<Key, Room>, says = told(chart, rooms, (c) => highest(c.from));
  /* The words at the right edge are there already. */
  const taken = TIERS.map((tier, t) => { const width = tier.width - s.gutter - (t ? wide : narrow); return [...stack.map((e) => { const y = tall[t] - (1 - s.at(e.point.value)) * tall[t] - (e.moved - over - e.y); return { x0: width + 8, x1: width + 400, y0: y - (many ? 20 : 10), y1: y + (many ? 20 : 10) }; }), ...(t ? [] : says?.taken ?? [])]; });
  const spot = (p: Point, value: string, extra: string, className: string) => {
    const places = sides(p, (t) => measure(value, 14) + (extra ? measure(extra, 14, false) + 5 : 0) * (className.includes('stop') && !t ? 0 : 1), taken);
    return places.every((c) => c.endsWith('-x')) ? '' : `<span class="${cls('spot', className, ...places)}" style="left:${pct(x(p.label))};bottom:${pct(s.at(p.value))}"><b>${esc(value)}</b>${extra ? ` <small>${esc(extra)}</small>` : ''}</span>`;
  };
  const onPlot = [
    ...ends.filter((e) => !e.edge).map((e) => spot(e.point, e.text, many ? e.r.name : `in ${e.point.label}`, 'stop')),
    ...chart.series.flatMap((r, i) => r.points.filter((p) => p.highlight && p !== r.points.at(-1)).map((p) => spot(p, label(chart, p.value), `in ${p.label}`, cls('mark', styles[i])))),
    ...(many || chart.series[0].points[0].highlight || !chart.series[0].points[0].value ? [] : [spot(chart.series[0].points[0], label(chart, chart.series[0].points[0].value), '', 'first')]),
  ];
  /* On a narrow chart a name goes on its own line, where that line is far from the others. A key is for when that fails. */
  const direct = many && !named ? chart.series.map((r, i) => {
    const width = LEAST.s - s.gutter - narrow, w = measure(r.name, 14, styles[i] === 'lead'), mine = split[i].flat(), rest = sample(width, small).length ? split.flatMap((parts, j) => (j === i ? [] : parts.flatMap((run) => run.map((p) => ({ x: x(p.label) * width, y: s.at(p.value) * small }))))) : [];
    let best: { left: number; bottom: number; box: { x0: number; x1: number; y0: number; y1: number }; far: number } | undefined;
    for (const p of mine) for (const up of [true, false]) {
      const x0 = Math.max(0, Math.min(width - w, x(p.label) * width - w / 2)), x1 = x0 + w, across = sample(width, small).filter((o) => o.x > x0 - 4 && o.x < x1 + 4), own = mine.filter((q) => x(q.label) * width > x0 - 4 && x(q.label) * width < x1 + 4).map((q) => s.at(q.value) * small);
      if (!own.length) continue;
      const y0 = up ? Math.max(...own) + 6 : Math.min(...own) - 22, y1 = y0 + 16;
      if (y0 < 2 || y1 > small + 14 || across.some((o) => o.y > y0 - 3 && o.y < y1 + 3) || taken[0].some((b) => x0 < b.x1 + 6 && x1 > b.x0 - 6 && y0 < b.y1 + 2 && y1 > b.y0 - 2)) continue;
      const middle = y0 + 8, here = x(p.label) * width, near = (list: { x: number; y: number }[]) => Math.min(90, ...list.filter((o) => Math.abs(o.x - here) < Math.max(12, width / n)).map((o) => Math.abs(o.y - middle))), far = near(rest) - Math.abs(s.at(p.value) * small - middle);
      if (!best || far > best.far) best = { left: x0 / width, bottom: y0, box: { x0, x1, y0, y1 }, far };
    }
    if (best && best.far > 8) { taken[0].push(best.box); return { best, r, i }; }
    return undefined;
  }) : [], drawn = direct.length > 0 && direct.every(Boolean);
  const inline = drawn ? direct.map((d) => `<span class="${cls('on-line', styles[d!.i])}" style="left:${pct(d!.best.left)};bottom:${Math.round(d!.best.bottom)}px">${esc(d!.r.name)}</span>`).join('') : '';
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
  return (many ? key(chart.series.map((r, i) => ({ name: r.name, className: styles[i] })), cls('names', (named || drawn) && 'drawn')) : '') + (notes.length ? key(notes) : '') +
    `<div class="${cls('lines', labels.className, first >= 0 && 'has-ahead', chart.compact && 'compact', named && 'ends-named', says?.className)}" aria-hidden="true" style="${[`--scale:${s.gutter}px`, `--wide:${wide}px`, `--narrow:${narrow}px`, says?.style].filter(Boolean).join(';')}"><div class="area">${first > 0 ? aheadBand((first - 1) / (n - 1)) : ''}${grid(s)}` +
    `<svg viewBox="0 0 1000 1000" preserveAspectRatio="none" aria-hidden="true">${paths.join('')}</svg>${says?.html ?? ''}${dots.join('')}${hits.join('')}${endLabels.join('')}${inline}${onPlot.join('')}</div></div>${says?.list ?? ''}`;
}

/** The touch area around one period on a line, and the period's name under it. It reaches halfway to the
    next period on each side and never past the ends of the plot. */
export function hit(i: number, n: number, said: string[], note: string, name: string): string {
  const at = n > 1 ? i / (n - 1) : 0.5, half = n > 1 ? 0.5 / (n - 1) : 0.5, from = Math.max(0, at - half), to = Math.min(1, at + half);
  return `<div class="x" style="left:${pct(from)};width:${pct(to - from)};--at:${pct((at - from) / (to - from))}"${tip(...said, note)}><i></i>${name}</div>`;
}
