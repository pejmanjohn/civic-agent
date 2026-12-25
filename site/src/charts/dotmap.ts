/* One dot for each place in the country, in one of two colors. The dots are a picture made by dotmap-ink.ts. What is
   drawn here is everything a reader reads or touches: the states, their names, and the town somebody picked. */
import { cone, type Cone } from '../country/geo.ts';
import { cls, esc, label, tip } from './base.ts';
import type { Chart, Point } from './types.ts';

/** Left, top, width and height of the picture, in the units of the borders file. */
export const BOX = [-20, 8, 990, 598] as const;

/** The two colors in each theme, the answer first. national.css has the same ones for the key. */
export type Theme = 'light' | 'dark';
export const PAINT: Record<Theme, [string, string]> = { light: ['#1f35d6', '#8fb09a'], dark: ['#8092ff', '#3c6552'] };

export interface Ground {
  states: { id: string; d: string }[];
  /** Addresses of the pictures of the dots: for a phone and for a wide screen, each in light and dark. */
  ink: Record<'s' | 'w', Record<Theme, string>>;
  /** How to put a latitude and longitude on this map: one cone for each corner of it, '' for the lower 48. */
  cones: Record<string, Cone>;
}

/** Where a place is on the picture, as parts of its width and height. Runs in the browser too. */
export function pin(cones: Ground['cones'], state: string, lat: number, lon: number): { left: number; top: number } {
  const [x, y] = cone(cones[state] ?? cones[''])(lon, lat);
  return { left: (x - BOX[0]) / BOX[2], top: (y - BOX[1]) / BOX[3] };
}
export const stateOf = (p: Point) => (p.link ?? '').replace('/', '');

/** "54% got smaller", for the reader's own state. */
export const share = (chart: Chart, p: Point) => `${label(chart, p.value)} ${chart.sides![0].toLowerCase()}`;

export function dotmap(chart: Chart, g: Ground): string {
  const points = chart.series[0].points, by = new Map(points.map((p) => [stateOf(p), p])), [blue, other] = chart.sides!;
  const shapes = g.states.map((s) => {
    const p = by.get(s.id)!;
    return `<path id="dm-${s.id}" class="${cls('st', chart.own === s.id && 'own')}" data-place="${s.id}" d="${s.d}"${tip(share(chart, p), p.label, ...(p.more ?? []))}/>`;
  });
  const ink = `<i class="ink" style="--sl:url(${g.ink.s.light});--sd:url(${g.ink.s.dark});--wl:url(${g.ink.w.light});--wd:url(${g.ink.w.dark})"></i>`;
  return `<p class="key sides"><span><i class="one"></i>${esc(blue)}</span><span><i class="two"></i>${esc(other)}</span></p>` +
    `<div class="dotmap" aria-hidden="true" data-cones="${esc(JSON.stringify(g.cones))}" style="aspect-ratio:${BOX[2]}/${BOX[3]}"><svg class="land" viewBox="${BOX.join(' ')}">${g.states.map((s) => `<use href="#dm-${s.id}"/>`).join('')}</svg>${ink}` +
    `<svg class="lines" viewBox="${BOX.join(' ')}">${shapes.join('')}</svg></div>`;
}
