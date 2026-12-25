/* Draws the dots of a dotmap while the site is built, and works out where a place sits on it. Never sent to a browser.
   35,000 dots as shapes would stop a phone, so they are one picture for each theme and size, and a page loads one of them.
   (Two stencils with the page's own colors behind them would be fewer files. Preview on a Mac prints those wrong.) */
import sharp from 'sharp';
import { cone, type Cone } from '../country/geo.ts';
import { onMap, statePath, STATES } from '../country/map.ts';
import type { Dot } from '../country/db.ts';
import { BOX, PAINT, type Ground, type Theme } from './dotmap.ts';

/** By state: latitude, longitude, and 0 for the blue side or 1 for the other. */
export type Dots = Record<string, [number, number, 0 | 1][]>;

/** Two sizes. A phone's dots are larger beside the country, or the lone towns of the West would vanish. */
export const INKS = { s: { wide: 1080, dot: 2.9 }, w: { wide: 2600, dot: 1.9 } } as const;
export type Ink = keyof typeof INKS;

const spot = (state: string, lat: number, lon: number) => onMap({ id: '', state, lat, lon, county: '' } as Dot);

/** The same shuffle every time, so a build can be compared with the last one. */
function shuffled<T>(list: T[]): T[] {
  const out = [...list];
  let h = 2166136261;
  for (let i = out.length - 1; i > 0; i--) { h = Math.imul(h ^ (h >>> 15) ^ i, 2246822519) >>> 0; const j = h % (i + 1); [out[i], out[j]] = [out[j], out[i]]; }
  return out;
}

/** Dots that touch are drawn in a shuffled order, so where they crowd neither color hides the other more than its share. */
export function stencils(dots: Dots, { wide, dot }: { wide: number; dot: number }): { wide: number; high: number; sides: [Float32Array, Float32Array] } {
  const k = wide / BOX[2], high = Math.round(BOX[3] * k), r = (dot / 2) * k, sides: [Float32Array, Float32Array] = [new Float32Array(wide * high), new Float32Array(wide * high)];
  for (const [state, [lat, lon, side]] of shuffled(Object.entries(dots).flatMap(([s, list]) => list.map((d) => [s, d] as const)))) {
    const at = spot(state, lat, lon);
    if (!at) continue;
    const x = (at[0] - BOX[0]) * k, y = (at[1] - BOX[1]) * k;
    for (let row = Math.floor(y - r - 1); row <= y + r + 1; row++) for (let col = Math.floor(x - r - 1); col <= x + r + 1; col++) {
      if (col < 0 || row < 0 || col >= wide || row >= high) continue;
      const cover = Math.min(1, Math.max(0, r + 0.5 - Math.hypot(col + 0.5 - x, row + 0.5 - y))), i = row * wide + col;
      if (cover) { sides[0][i] *= 1 - cover; sides[1][i] *= 1 - cover; sides[side][i] += cover; }
    }
  }
  return { wide, high, sides };
}

export async function picture(dots: Dots, ink: Ink, theme: Theme): Promise<Buffer> {
  const { wide, high, sides: [blue, other] } = stencils(dots, INKS[ink]), pixels = Buffer.alloc(wide * high * 4), paint = PAINT[theme].map((hex) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16)));
  /* Sixteen steps of cover look the same as 256 and take half the room. */
  blue.forEach((v, i) => { const cover = Math.round((v + other[i]) * 15) * 17; if (cover) pixels.set([...paint[v >= other[i] ? 0 : 1], Math.min(255, cover)], i * 4); });
  return sharp(pixels, { raw: { width: wide, height: high, channels: 4 } }).webp({ lossless: true, effort: 6 }).toBuffer();
}

/* The national map puts Alaska and Hawaii in a corner. These are its own cones, and the last two numbers of each are
   read off it here, so this file can't drift from it. The third number of a cone is the longitude that points up. */
const FLAT: Record<string, { cone: [number, number, number, number, number]; from: [number, number] }> = {
  '': { cone: [29.5, 45.5, -96.6, 38.7, 1300], from: [39, -98] }, ak: { cone: [55, 65, -154, 58.5, 455], from: [64, -150] }, hi: { cone: [8, 18, -157, 19.9, 1300], from: [20, -156] },
};
export const cones = (): Record<string, Cone> => Object.fromEntries(Object.entries(FLAT).map(([state, { cone: c, from }]) => {
  const there = spot(state || 'ks', ...from)!, here = cone([...c, 0, 0])(from[1], from[0]);
  return [state, [...c, +(there[0] - here[0]).toFixed(2), +(there[1] - here[1]).toFixed(2)] as unknown as Cone];
}));

/** The states as shapes. Territories are left off a map whose dots don't include them. */
export const ground = (dots: Dots, ink: Ground['ink']): Ground => ({ ink, cones: cones(), states: STATES.filter((s) => dots[s]).map((id) => ({ id, d: statePath(id) })) });
