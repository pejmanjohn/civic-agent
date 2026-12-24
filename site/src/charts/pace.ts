/* The house chart: money over time, and what it would have been if it had only kept up.
   Quiet green is what prices and population explain. Blue is what they do not. When the amount
   falls short, the missing part is striped. Works as a line or as columns, alone or above a
   panel that shows a result on the same years. A year with no figure is a gap that nothing crosses. */
import { exact, short, tick, words } from '../lib/format.ts';
import { cls, esc, inThousands, label, partialWords, pct, periodLabels, scaleSuffix, tip, ticks } from './base.ts';
import { measure } from './measure.ts';
import { gapWords, modes, pace, paceWords, verb, type Mode, type Pace, type Year } from './pace-math.ts';
import { aheadBand, aheadWords, hit, pieces } from './time.ts';
import { runs } from './timeline.ts';
import type { Chart, Point } from './types.ts';

interface XY { x: number; y: number }
/* The shortest the plot is drawn. Labels moved apart at this height stay apart at any other. */
const SHORT = 230, COMPACT = 170, WORDS = 172;

const line = (parts: XY[][]) => parts.map(stroke).join('');
const stroke = (points: XY[]) => `M${points.map((p) => `${(p.x * 1000).toFixed(1)},${((1 - p.y) * 1000).toFixed(1)}`).join('L')}`;
const clip = (points: XY[]) => `clip-path:polygon(${points.map((p) => `${(p.x * 100).toFixed(2)}% ${((1 - p.y) * 100).toFixed(2)}%`).join(',')})`;

/** The space between two lines, split where they cross. */
function between(top: XY[], base: XY[]): { more: boolean; shape: XY[] }[] {
  const runs: { more: boolean; up: XY[]; down: XY[] }[] = [];
  top.forEach((a, i) => {
    const b = base[i], more = a.y >= b.y, run = runs.at(-1);
    if (!run) runs.push({ more, up: [a], down: [b] });
    else if (run.more === more || a.y === b.y) { run.up.push(a); run.down.push(b); }
    else {
      const a0 = top[i - 1], b0 = base[i - 1], d0 = a0.y - b0.y, t = d0 / (d0 - (a.y - b.y)), meet = { x: a0.x + (a.x - a0.x) * t, y: a0.y + (a.y - a0.y) * t };
      run.up.push(meet); run.down.push(meet);
      runs.push({ more, up: [meet, a], down: [meet, b] });
    }
  });
  return runs.map((r) => ({ more: r.more, shape: [...r.up, ...r.down.reverse()] }));
}

/** Move labels apart, keeping their order, inside the plot. */
function settle(items: { y: number; h: number }[], height: number): number[] {
  const y = items.map((i) => i.y);
  for (let pass = 0; pass < 80; pass++) for (let i = 1; i < items.length; i++) {
    const over = (items[i].h + items[i - 1].h) / 2 + 4 - (y[i] - y[i - 1]);
    if (over > 0) { y[i] += over / 2; y[i - 1] -= over / 2; }
  }
  const spill = Math.max(0, y.at(-1)! + items.at(-1)!.h / 2 - height - 14);
  return y.map((v) => v - spill);
}

const keepWords = (p: Pace) => `if it had kept up with ${p.mode === 'person' && p.against.includes('population') ? 'prices' : p.against}`;

function plot(chart: Chart, p: Pace) {
  /* Years with a figure run from the first to the last. The ones missing between them keep their place. */
  const has = p.years.map((y) => y.actual !== undefined), shown = p.years.slice(has.indexOf(true), has.lastIndexOf(true) + 1), n = shown.length, unit = p.mode === 'person' ? 'usd_per_person' : 'usd';
  const values = shown.flatMap((y) => [y.actual ?? 0, y.keep ?? 0]), marks = ticks(0, Math.max(...values), 4), max = Math.max(...values, marks.at(-1)!) * 1.02;
  const columns = chart.look === 'columns', x = (i: number) => (columns ? (i + 0.5) / n : n > 1 ? i / (n - 1) : 0), at = (v: number) => v / max;
  const names = marks.map((v) => tick(v, unit));
  return { unit, shown, n, marks, names, columns, x, at } as const;
}

export function paceChart(chart: Chart, mode: Mode = 'spent'): string {
  const p = pace(chart, mode), { unit, shown, n, marks, names, columns, x, at } = plot(chart, p), gap = gapWords(p, chart), more = p.gap >= 0, did = verb(chart);
  const one = chart.people_words?.one ?? 'person', last = shown.findIndex((y) => y === p.to), periods = shown.map((y) => y.period), first = shown.findIndex((y) => y.ahead);
  const result = chart.result, pair = result && resultScale(chart, periods);
  const gutter = Math.max(...names.map((t) => measure(t, 13, false)), ...(pair?.names.map((t) => measure(t, 13, false)) ?? [])) + 10;

  /* ---------- the amount ---------- */
  const xy = (y: Year, v: number): XY => ({ x: x(shown.indexOf(y)), y: at(v) });
  const year = (y: Year) => ({ label: y.period, value: y.actual!, partial: y.partial, y });
  /* Joined years, and joined years that also have a line to be held against. */
  const drawn = runs(shown.filter((y) => y.actual !== undefined).map(year), periods), held = runs(shown.filter((y) => y.keep !== undefined).map(year), periods);
  const strokes = drawn.flatMap((run) => pieces(run, (l) => shown[periods.indexOf(l)].ahead)), look = (name: string) => strokes.filter((q) => q.look === name).map((q) => q.points.map((r) => xy((r as Point & { y: Year }).y, r.value)));
  const tail = shown.at(-1)!;
  const body = columns
    ? shown.map((y, i) => {
        if (y.actual === undefined) return '';
        const base = Math.min(y.actual, y.keep ?? y.actual), over = Math.max(0, y.actual - (y.keep ?? y.actual)), lost = Math.max(0, (y.keep ?? 0) - y.actual);
        return `<div class="${cls('pc', y.ahead ? 'guess' : y.partial && 'part')}" style="left:${pct(i / n)};width:${pct(1 / n)}"><i class="under" data-g="u${i}" style="height:${pct(at(base))}"></i>` +
          (y.keep === undefined ? '' : `<i class="${over ? 'over' : 'lost'}" data-g="o${i}" style="bottom:${pct(at(base))};height:${pct(at(over || lost))}"></i><u data-g="k${i}" style="bottom:${pct(at(y.keep))}"></u>`) + `</div>`;
      }).join('')
    : held.map((run, r) => {
        const top = run.map(({ y }) => xy(y, y.actual!)), keep = run.map(({ y }) => xy(y, y.keep!)), floor = run.map(({ y }) => xy(y, Math.min(y.actual!, y.keep!)));
        if (run.length < 2) return '';
        return `<div class="ground" data-g="ground${r}" style="${clip([...floor, { x: floor.at(-1)!.x, y: 0 }, { x: floor[0].x, y: 0 }])}"></div>` +
          between(top, keep).map((b, i) => `<div class="gap ${b.more ? 'more' : 'less'}" data-g="gap${r}-${i}" style="${clip(b.shape)}"></div>`).join('');
      }).join('') +
      `<svg viewBox="0 0 1000 1000" preserveAspectRatio="none"><path class="keep" data-g="keep" d="${line(held.map((run) => run.map(({ y }) => xy(y, y.keep!))))}"/>` +
      (['', 'dash', 'guess'] as const).filter((l) => look(l).length).map((l) => `<path class="${cls('own', l)}" data-g="own${l}" d="${line(look(l))}"/>`).join('') + `</svg>` +
      drawn.filter((run) => run.length === 1 && run[0].y !== p.to && run[0].y !== tail).map((run) => `<i class="end-dot lone" data-g="lone${run[0].label}" style="left:${pct(xy(run[0].y, run[0].value).x)};top:${pct(1 - at(run[0].value))}"></i>`).join('') +
      `<i class="end-dot" data-g="dot" style="left:${pct(x(last))};top:${pct(1 - at(p.to.actual!))}"></i>` + (tail !== p.to ? `<i class="end-dot open" data-g="dot2" style="left:${pct(x(n - 1))};top:${pct(1 - at(tail.actual!))}"></i>` : '');

  /* ---------- words at the right edge ---------- */
  const thousands = inThousands([p.to.actual!, p.to.keep!]), brief = (v: number) => short(v, unit, { thousands });
  const tall = chart.compact ? COMPACT : SHORT, yA = (1 - at(p.to.actual!)) * tall, yK = (1 - at(p.to.keep!)) * tall, when = p.to.period.replace(/^FY/, 'fiscal ');
  const lines = Math.ceil(measure(gap.amount + gap.rest, 15) / (WORDS * 0.86)), keepText = keepWords(p);
  const wide = [
    { id: 'own', y: yA, h: 38, html: `<b>${esc(brief(p.to.actual!))}</b> <small>${p.mode === 'person' ? `per ${esc(one)}` : did} in ${esc(when)}</small>` },
    { id: 'gap', y: (yA + yK) / 2, h: lines * 19 + 6, html: `<b class="n">${esc(gap.amount)}</b>${esc(gap.rest)}` },
    { id: 'keep', y: yK, h: 19 * (1 + Math.ceil(measure(keepText, 14, false) / (WORDS * 0.9))), html: `<b>${esc(brief(p.to.keep!))}</b> <small>${esc(keepText)}</small>` },
  ].sort((a, b) => a.y - b.y || (a.id === 'gap' ? 0 : a.id === (more ? 'own' : 'keep') ? -1 : 1));
  const wideY = settle(wide, tall);
  const narrow = wide.filter((w) => w.id !== 'gap').map((w) => ({ ...w, h: 18 })), narrowY = settle(narrow, tall);
  const spot = (w: { id: string; y: number }, moved: number) => `top:calc(${pct(w.id === 'gap' ? 1 - (at(p.to.actual!) + at(p.to.keep!)) / 2 : 1 - at(w.id === 'own' ? p.to.actual! : p.to.keep!))} + ${(moved - w.y).toFixed(1)}px)`;
  const right = Math.max(measure(brief(p.to.actual!), 15), measure(brief(p.to.keep!), 15)) + 24;
  /* A partial year or a forecast runs on past the last full year, so the words start after it. */
  const edge = columns || tail !== p.to ? 1 : x(last);
  /* What the green stands for is written on it, where the first part of it is tall and wide enough. */
  const means = columns ? '' : more ? `What ${gap.rest.replace(/^.* than /, '')}` : `What was ${did}`, floor = Math.min(...shown.filter((y) => y.keep !== undefined).map((y) => Math.min(y.actual!, y.keep!)));
  const onGreen = means && !gap.amount.startsWith('About') && at(floor) * tall > 62 ? `<p class="means">${esc(means)}</p>` : '';
  const words2 = `<div class="edge" style="left:${pct(edge)}"><s data-g="bracket" style="top:${pct(1 - Math.max(at(p.to.actual!), at(p.to.keep!)))};bottom:${pct(Math.min(at(p.to.actual!), at(p.to.keep!)))}"></s>` +
    wide.map((w, i) => `<p class="far ${w.id}" style="${spot(w, wideY[i])}">${w.html}</p>`).join('') +
    narrow.map((w, i) => `<p class="near ${w.id}" style="${spot(w, narrowY[i])}"><b>${esc(brief(w.id === 'own' ? p.to.actual! : p.to.keep!))}</b></p>`).join('') + `</div>`;

  /* ---------- years, values and the second panel ---------- */
  const labels = periodLabels(periods, (w) => (w - gutter - (w > 620 ? WORDS + 40 : right)) / Math.max(1, columns ? n : n - 1));
  const said = (y: Year, i: number) => {
    if (y.actual === undefined) return [y.period, `${chart.series[0].name}: no figure`, pair?.said(y.period)];
    const g = y.keep === undefined ? 0 : y.actual - y.keep, note = chart.series[0].points.find((q) => q.label === y.period)?.note;
    return [y.period, `${chart.series[0].name}: ${exact(y.actual, unit)}${p.mode === 'person' ? ` per ${one}` : ''}`, y.keep !== undefined && `Keeping up: ${exact(y.keep, unit)}`,
      y.keep !== undefined && i > 0 && `${g >= 0 ? 'More' : 'Less'} by ${exact(Math.abs(g), unit)}`, pair?.said(y.period), y.ahead ? `Forecast${chart.forecast!.note ? `: ${chart.forecast!.note}` : ''}` : y.partial && partialWords({ label: y.period, value: 0, partial: true, note })];
  };
  const hits = shown.map((y, i) => (columns
    ? `<div class="x" style="left:${pct(i / n)};width:${pct(1 / n)};--at:50%"${tip(...said(y, i))}><i></i>${labels.html[i]}</div>`
    : hit(i, n, said(y, i).filter((t) => typeof t === 'string'), '', labels.html[i]))).join('');
  const grid = marks.map((v, i) => `<span class="${cls('gl', v === 0 && 'zero')}" style="bottom:${pct(at(v))}"><em>${esc(names[i])}</em></span>`).join('');
  /* Words wrap differently in each view. Every view is there, one on top of the other, and only this one shows, so the chart keeps its height. */
  const stack = (html: (q: Pace) => string) => `<div class="views">${modes(chart).map((m) => `<div${m.id === mode ? '' : ' class="spare" aria-hidden="true"'}>${html(pace(chart, m.id))}</div>`).join('')}</div>`;
  const above = (q: Pace) => {
    const { amount, rest } = gapWords(q, chart), keep = keepWords(q);
    /* A key only for what the words on the green do not already say. */
    const keys = [
      ...(onGreen ? [] : [`<span><i class="${columns ? 'sq-blue' : 'lead'}"></i>${esc(chart.series[0].name)}</span><span><i class="two"></i>${esc(keep[0].toUpperCase() + keep.slice(1))}</span>`]),
      ...(aheadWords(chart) ? [`<span><i class="guess"></i>${esc(aheadWords(chart))}</span>`] : []),
    ];
    return `<p class="pace-gap"><b class="n">${esc(amount)}</b>${esc(rest)}</p>` + (keys.length ? `<p class="key pace-key">${keys.join('')}</p>` : '');
  };

  return stack(above) +
    `<div class="${cls('pace', labels.className, columns && 'as-columns', pair && 'paired', !more && 'behind', chart.compact && 'compact')}" aria-hidden="true" style="--gutter:${gutter}px;--right:${right}px;--words:${WORDS}px">` +
    `<p class="basis">${esc(p.basis)}</p><div class="area">${first > 0 ? aheadBand(columns ? first / n : x(first - 1)) : ''}${grid}${body}${onGreen}${words2}</div>${pair ? pair.html(x) : ''}<div class="hits">${hits}</div></div>` +
    stack((q) => `<p class="pace-say">${esc(paceWords(q, chart))}${pair ? ' One does not prove the other.' : ''}</p>`);
}

/** The lower panel: a result people care about, with a scale of its own. */
function resultScale(chart: Chart, periods: string[]) {
  const result = chart.result!, series = result.series[0], view: Chart = { kind: 'lines', title: result.title, unit: result.unit, series: result.series, suffix: result.suffix };
  const points = series.points.filter((q) => periods.includes(q.label));
  if (points.length < 2) throw new Error(`"${result.title}" shares fewer than two years with the spending above it`);
  const values = points.map((q) => q.value), marks = ticks(Math.min(0, ...values), Math.max(...values), 2), min = marks[0], max = Math.max(...values, marks.at(-1)!) * 1.03;
  const at = (v: number) => (v - min) / (max - min || 1), names = marks.map((v) => tick(v, result.unit) + scaleSuffix(view)), end = points.at(-1)!, start = points[0];
  return {
    names,
    said: (period: string) => { const q = series.points.find((r) => r.label === period); return q ? `${series.name}: ${label(view, q.value)}` : `${series.name}: no figure`; },
    html: (place: (i: number) => number) => {
      const x = (q: Point) => place(periods.indexOf(q.label)), split = runs(points, periods), parts = split.map((run) => run.map((q) => ({ x: x(q), y: at(q.value) })));
      return `<p class="result-title">${esc(result.title)}</p><div class="area low">${marks.map((v, i) => `<span class="${cls('gl', v === 0 && 'zero')}" style="bottom:${pct(at(v))}"><em>${esc(names[i])}</em></span>`).join('')}` +
        parts.filter((q) => q.length > 1).map((q) => `<div class="ground" style="${clip([...q, { x: q.at(-1)!.x, y: 0 }, { x: q[0].x, y: 0 }])}"></div>`).join('') + `<svg viewBox="0 0 1000 1000" preserveAspectRatio="none"><path class="keep" d="${line(parts)}"/></svg>` +
        split.filter((run) => run.length === 1 && run[0] !== end).map(([q]) => `<i class="end-dot ink lone" style="left:${pct(x(q))};top:${pct(1 - at(q.value))}"></i>`).join('') +
        `<i class="${cls('end-dot ink', end.partial && 'open')}" style="left:${pct(x(end))};top:${pct(1 - at(end.value))}"></i>` +
        `<div class="edge" style="left:${pct(x(end))}"><p class="both" style="top:${pct(1 - at(end.value))}"><b>${esc(label(view, end.value))}</b><small>, from ${esc(label(view, start.value))} in ${esc(start.label)}</small></p></div></div>`;
    },
  };
}

/** Every view as columns of one table. */
export function paceTable(chart: Chart, available: Mode[]): { head: string[]; rows: string[][] } {
  const views = available.map((m) => pace(chart, m)), one = chart.people_words?.one ?? 'person';
  const money = (v: number | undefined, m: Mode) => (v === undefined ? 'No figure' : exact(v, m === 'person' ? 'usd_per_person' : 'usd'));
  const head = views.flatMap((v) => (v.mode === 'spent' ? [`As ${verb(chart)}`, `Keeping up with ${v.against}`] : [v.mode === 'real' ? `In ${v.basis}` : `Per ${one}, ${v.basis.split(' per ')[0]}`]));
  const result = chart.result, view = result && ({ kind: 'lines', title: '', unit: result.unit, series: result.series, suffix: result.suffix } satisfies Chart);
  return {
    head: ['Year', ...head, ...(result ? [result.series[0].name] : [])],
    rows: views[0].years.map((y, i) => [y.period + (y.ahead ? ' (forecast)' : y.partial ? ' (partial)' : ''),
      ...views.flatMap((v) => (v.mode === 'spent' ? [money(v.years[i].actual, 'spent'), money(v.years[i].keep, 'spent')] : [money(v.years[i].actual, v.mode)])),
      ...(view ? [(() => { const q = result!.series[0].points.find((r) => r.label === y.period); return q ? label(view, q.value) : 'No figure'; })()] : [])]),
  };
}

/* ---------- what grew ---------- */

export interface Part { name: string; link?: string; then: number; now: number; grew: number }

/** Two series with the same parts: the amounts then, and the amounts now. Biggest growth first. */
export function parts(chart: Chart): Part[] {
  const [then, now] = chart.series;
  return now.points.flatMap((p) => { const q = then.points.find((r) => r.label === p.label); return q && q.value > 0 ? [{ name: p.label, link: p.link, then: q.value, now: p.value, grew: (p.value / q.value - 1) * 100 }] : []; }).sort((a, b) => b.grew - a.grew);
}

/** A ranked list of parts. Each bar is growth: green up to what prices explain, blue past it. */
export function grew(chart: Chart): string {
  const list = parts(chart), prices = chart.ref!.value, [then, now] = chart.series;
  const max = Math.max(prices, ...list.map((p) => p.grew)), min = Math.min(0, ...list.map((p) => p.grew)), span = max - min || 1, at = (v: number) => (v - min) / span;
  const pr = Math.max(...list.map((p) => measure(words(p.grew, 'percent', true), 17))) + 14, pl = min < 0 ? pr : 0;
  const rows = list.map((p) => {
    const beat = p.grew - prices, close = Math.abs(beat) < 1, verdict = close ? 'About the same as prices' : p.grew < 0 ? 'Shrank' : beat > 0 ? `Beat prices by ${Math.round(beat)} points` : `Behind prices by ${Math.round(-beat)} points`;
    const base = Math.min(p.grew, prices), name = p.link ? `<a href="${esc(p.link)}">${esc(p.name)}</a>` : esc(p.name);
    return `<li class="${cls(beat >= 1 && 'beat', p.grew < 0 && 'neg')}"${tip(words(p.grew, 'percent', true), p.name, `${short(p.then)} in ${then.name}, ${short(p.now)} in ${now.name}`, verdict)}>` +
      `<span class="nm">${name}<small>${esc(short(p.then))} to ${esc(short(p.now))}</small></span><span class="tr">` +
      `<i class="under" style="--a:${at(Math.min(0, base)).toFixed(4)};--w:${(Math.abs(base) / span).toFixed(4)}"></i>${beat > 0 ? `<i class="over" style="--a:${at(prices).toFixed(4)};--w:${(beat / span).toFixed(4)}"></i>` : ''}` +
      `<b style="--a:${at(Math.min(0, p.grew)).toFixed(4)};--w:${(Math.abs(p.grew) / span).toFixed(4)}">${esc(words(p.grew, 'percent', true))}</b></span><span class="verdict">${esc(verdict)}</span></li>`;
  });
  return `<p class="key"><span><i class="sq-mid"></i>What prices explain</span><span><i class="sq-blue"></i>Growth beyond prices</span></p>` +
    `<ol class="${cls('grew', min < 0 && 'has-neg')}" style="--pr:${pr}px;--pl:${pl}px;--z:${at(0).toFixed(4)};--ref:${at(prices).toFixed(4)}"><li class="line" aria-hidden="true"><span class="nm"></span><span class="tr"><em>${esc(chart.ref!.label)}</em></span></li>${rows.join('')}</ol>`;
}
