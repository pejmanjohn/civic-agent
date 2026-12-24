/* Washington's counties, shaded light to dark in one hue. */
import { tick } from '../lib/format.ts';
import { cls, esc, full, label, tip } from './base.ts';
import type { Chart } from './types.ts';

export interface CountyShape { name: string; slug: string; d: string; cx: number; cy: number }

export interface CountyMap {
  viewBox: string;
  counties: CountyShape[];
  /** The value for each county slug. A missing county is striped. */
  values: Record<string, number | undefined>;
  /** Where one shade ends and the next begins. Up to four. */
  breaks: number[];
  /** Name for each shade, lightest first. One more than breaks. */
  names: string[];
  tip(slug: string, name: string): string[];
  link?(slug: string): string;
  /** The county that is the answer, in blue. */
  answer?: string;
  /** County slugs named on the map itself, with their value. */
  named?: { slug: string; text: string }[];
}

let count = 0;

export function countyMap(map: CountyMap): string {
  const id = `stripe-${++count}`, [, , width, height] = map.viewBox.split(' ').map(Number);
  const shapes = map.counties.map((c) => {
    const value = map.values[c.slug];
    const shade = value === undefined ? 'none' : `r${map.breaks.filter((b) => value >= b).length + 1}`;
    return `<path class="${cls('co', shade, c.slug === map.answer && 'hi')}" d="${esc(c.d)}" data-k="${esc(c.name)}"${shade === 'none' ? ` fill="url(#${id})"` : ''}${tip(...map.tip(c.slug, c.name))}${map.link ? ` data-href="${esc(map.link(c.slug))}"` : ''}/>`;
  });
  const names = (map.named ?? []).flatMap((n) => {
    const c = map.counties.find((x) => x.slug === n.slug);
    if (!c) return [];
    const value = map.values[n.slug], shade = n.slug === map.answer ? 'hi' : value === undefined ? '' : `r${map.breaks.filter((b) => value >= b).length + 1}`;
    return [`<span class="${cls('co-name', shade)}" style="left:${((c.cx / width) * 100).toFixed(2)}%;top:${((c.cy / height) * 100).toFixed(2)}%">${esc(c.name)} <b>${esc(n.text)}</b></span>`];
  });
  const missing = map.counties.some((c) => map.values[c.slug] === undefined);
  const key = [...map.names.map((n, i) => `<span><i class="r${i + 1}"></i>${esc(n)}</span>`), ...(missing ? ['<span><i class="hatch"></i>No figure</span>'] : [])];
  return `<div class="map"><svg viewBox="${map.viewBox}" aria-hidden="true"><defs><pattern id="${id}" width="8" height="8" patternUnits="userSpaceOnUse" patternTransform="rotate(45)"><line x1="2" y1="0" x2="2" y2="8" class="stripe"/></pattern></defs>${shapes.join('')}</svg>${names.join('')}</div><p class="key classes">${key.join('')}</p>`;
}

export interface Shapes { viewBox: string; counties: CountyShape[] }

/** Four round numbers that split the counties into five shades of about the same size. */
export function shades(values: number[]): number[] {
  const sorted = [...values].sort((a, b) => a - b), at = (q: number) => sorted[Math.floor(q * (sorted.length - 1))];
  /* The middle of the pack sets how round the numbers can be. One far-off county does not. */
  const spread = (at(0.8) - at(0.2)) / 4 || 1, power = 10 ** Math.floor(Math.log10(spread)), step = [5, 2, 1].map((m) => m * power).find((v) => v <= spread)!;
  const cuts = [0.2, 0.4, 0.6, 0.8].map((q) => +(Math.round(at(q) / step) * step).toPrecision(12));
  return [...new Set(cuts)].filter((c) => c > sorted[0] && c <= sorted.at(-1)!);
}

/** A chart whose points are counties, as a map. A highlighted county is blue and named ones are written on. */
export function mapChart(chart: Chart, shapes: Shapes): string {
  const points = chart.series[0].points, slug = (name: string) => shapes.counties.find((c) => c.name === name.replace(/ County$/, ''))?.slug;
  const lost = points.find((p) => !slug(p.label));
  if (lost) throw new Error(`"${chart.title}" has no county named ${lost.label}`);
  const breaks = chart.breaks ?? shades(points.map((p) => p.value)), whole = breaks.every(Number.isInteger), say = (v: number) => tick(v, chart.unit, chart.plus) + (chart.suffix ?? '');
  const bySlug = new Map(points.map((p) => [slug(p.label)!, p]));
  return countyMap({
    ...shapes, breaks, values: Object.fromEntries(points.map((p) => [slug(p.label)!, p.value])),
    names: [`Under ${say(breaks[0])}`, ...breaks.slice(0, -1).map((b, i) => `${say(b)} to ${say(whole ? breaks[i + 1] - 1 : breaks[i + 1])}`), `${say(breaks.at(-1)!)} or more`],
    tip: (s, name) => { const p = bySlug.get(s); return p ? [full(chart, p.value), `${name} County`, ...(p.more ?? [])] : ['No figure', `${name} County`]; },
    link: (s) => bySlug.get(s)?.link || `/places/${s}`,
    answer: slug(points.find((p) => p.highlight)?.label ?? ''),
    named: points.filter((p) => p.highlight || p.named).map((p) => ({ slug: slug(p.label)!, text: label(chart, p.value) })),
  });
}
