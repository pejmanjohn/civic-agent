/* The lights that prove a sentence: every place of one kind that has the number, from the least to the most. Left and right is the number and never
   anything else. Up and down is only room, so that they stand like a cloud of stars. The same places always give the same cloud, so the browser finds
   the light that somebody touched without any help from the page. No Node, no Astro and no database. */
import { fixed, usd } from './amounts.ts';
import { measures, MOST, type ExploreFile, type One, type Pool, type Rows } from './explore.ts';
import type { Room } from './home.ts';

/** scenes/numbers/<state>.json: more rows for the same places. The file of votes has places of its own. */
export interface MoreFile { v: string; places?: Record<string, One[]> | One[]; rows: Record<string, Rows> }
export type Set3 = [file: string, rows: string, year: string];
export interface Light { i: number; name: string; tail: string; v: number; size: number }

const one = (n: number) => fixed(n, n && n < 0.095 ? 2 : 1), share = (n: number) => `${fixed(n)}%`, whole = (n: number) => fixed(n);
/** How the numbers that only the scenes have are printed, and in which building they belong. */
const MORE: Record<string, [(n: number) => string, Room]> = {
  homerate: [(n) => usd(Math.round(n / 10) * 10), 'taxes'], /* A slip rounds to a whole cent. */ cents: [(n) => (n ? `${n} ${n === 1 ? 'cent' : 'cents'}` : 'under 1 cent'), 'taxes'], levy: [(n) => `${fixed(Math.abs(n))}%${n < 0 ? ' less' : ' more'}`, 'taxes'], pupils: [whole, 'schools'], fed: [(n) => (n > 0 && fixed(n) === '0' ? 'less than $1' : `$${fixed(n)}`), 'schools'], bus: [share, 'schools'], yes: [(n) => `${fixed(n)} of 100`, 'schools'],
  /* The parts of a dollar (parts.mjs): what a town's own receipt says, and who paid for the schools. */
  ...Object.fromEntries((['tohall', 'toschools', 'tocounty', 'fromstate', 'fromlocal', 'fromfederal'] as const).map((k): [string, [(n: number) => string, Room]] => [k, [(n) => (n ? `${fixed(n)}¢` : 'less than 1¢'), k.startsWith('from') ? 'schools' : 'taxes']])),
  staff: [whole, 'hall'], build: [(n) => `${fixed(n, 1)} times`, 'hall'], turnout: [share, 'hall'], polls: [share, 'hall'], early: [share, 'hall'], mail: [share, 'hall'], bodies: [whole, 'hall'], cars: [one, 'police'], burglary: [one, 'police'],
};
export const keyOf = (set: Set3) => set[1].split('.')[0]!, poolOf = (set: Set3) => set[1].split('.')[1] as Pool | undefined;
export const roomOf = (set: Set3): Room => MORE[keyOf(set)]?.[1] ?? measures.get(keyOf(set))?.room ?? 'hall';
/** The numbers beside ours are printed like ours: where that is "54%" of a homeowner's tax, none is "34 cents". */
export const beside = (key: string, own: string) => (v: number): string => (key === 'cents' && own.endsWith('%') ? (v ? `${v}%` : 'under 1%') : printed(key, v));
export const printed = (key: string, v: number): string => (key === 'bill' && v >= MOST ? '$10,000 or more' : (MORE[key]?.[0] ?? measures.get(key)?.f ?? whole)(v));

/** Whether a light belongs to somebody with a page. The second school system of a county, "blount-county/alcoa-city-schools", has none (explore.mjs). */
export const paged = (tail: string): boolean => !/^(?!schools\/)[^/]+\//.test(tail);
/** Everybody with a number for that year. With `since` only who has one for that earlier year, too, as the sentence about a change counts them (scenes.mjs). */
export function lightsOf(set: Set3, base: ExploreFile, more?: MoreFile, since?: string): Light[] {
  const rows = (set[0].startsWith('explore/') ? base : more)?.rows[set[1]], pool = poolOf(set), list = pool ? base.places[pool] : Array.isArray(more?.places) ? more.places : Object.values(more?.places ?? {})[0], apart = new Set(set[0].startsWith('explore/') ? base.apart?.[set[1]] : undefined);
  if (!rows || !list) return [];
  const k = rows.y.indexOf(set[2]), a = since ? rows.y.indexOf(since) : -1, bill = keyOf(set) === 'bill', then = (r: (number | null)[], v: number) => { const was = r[a]; return !since || (was !== null && was !== undefined && was > 0 && !(bill && (was >= MOST || v >= MOST))); };
  /* Another year would prove something that the sentence doesn't say. */
  return k < 0 ? [] : Object.entries(rows.r).flatMap(([i, r]) => { const v = r[k], p = list[Number(i)]; return v === null || v === undefined || !p || apart.has(Number(i)) || !then(r, v) ? [] : [{ i: Number(i), name: p[1], tail: p[0], v, size: p[2] }]; });
}

export interface Box { width: number; height: number; /** The radius of a common light, at the most and at the least. */ most: number; least: number; own: number }
/** Drawn at twice the size of a phone and at half the size of the widest screen, so that whole numbers are fine enough. */
export const BOXES: Record<'phone' | 'wide', Box> = { phone: { width: 804, height: 208, most: 6.5, least: 2.1, own: 17 }, wide: { width: 1720, height: 164, most: 4.6, least: 1.5, own: 11 } };
export interface Spot extends Light { x: number; y: number; r: number; /** 0 to 4: how many live there. */ rank: number }

/** Four steps in people, or in students, and five sizes of light. */
const STEPS: Record<Pool, number[]> = { city: [1000, 5000, 25_000, 100_000], town: [1000, 5000, 25_000, 100_000], schools: [300, 1000, 4000, 15_000], county: [10_000, 40_000, 150_000, 500_000] }, SIZES = [0.62, 0.86, 1.2, 1.7, 2.4];
const at = (sorted: number[], q: number) => sorted[Math.round(q * (sorted.length - 1))]!;

/** From where to where the line goes. One far away doesn't press all others together: it stands past the end. */
export function ends(all: Light[], mine: number): [lo: number, mid: number, hi: number] {
  const v = all.map((l) => l.v).toSorted((a, b) => a - b), mid = (v[(v.length - 1) >> 1]! + v[v.length >> 1]!) / 2, few = v.length < 150;
  const lo = Math.max(at(v, few ? 0 : 0.004), mid - 3.6 * (mid - at(v, 0.1)) || -Infinity), hi = Math.min(at(v, few ? 1 : 0.992), mid + 3.6 * (at(v, 0.9) - mid) || Infinity);
  return [Math.min(lo, mine), mid, Math.max(hi > lo ? hi : v.at(-1)!, mine)];
}
/** The usual one: the middle of all, those below the lowest number among them, who have no light. Nothing where it is one of them. */
export function usualOf(all: Light[], below = 0): number | undefined {
  const v = all.map((l) => l.v).toSorted((a, b) => a - b), at = (i: number) => (i < below ? undefined : v[i - below]), n = v.length + below, [a, b] = [at((n - 1) >> 1), at(n >> 1)];
  return a === undefined || b === undefined ? undefined : (a + b) / 2;
}
/** Where a number stands. */
export function scale([lo, , hi]: [number, number, number], box: Box): (v: number) => number {
  /* A place at the end of the line still has room for its glow. */
  const pad = box.own * 3.3, wide = box.width - 2 * pad, far = (t: number) => pad * 0.85 * (1 - Math.exp(-t * 1.6));
  return (v) => { const t = (v - lo) / (hi - lo || 1); return t < 0 ? pad - far(-t) : t > 1 ? pad + wide + far(t - 1) : pad + t * wide; };
}
/** The same with the usual one in the middle of the picture, whoever it is about: less is on the left and more on the right, each half on its own scale. */
export function middle(all: Light[], mine: number, box: Box): (v: number) => number {
  const [lo, half_, hi] = ends(all, mine), mid = usualOf(all) ?? half_, pad = box.own * 3.3, half = box.width / 2 - pad, far = (t: number) => pad * 0.85 * (1 - Math.exp(-t * 1.6));
  return (v) => { const t = v < mid ? (mid - v) / (mid - lo || 1) : (v - mid) / (hi - mid || 1), d = t > 1 ? half + far(t - 1) : t * half; return box.width / 2 + (v < mid ? -d : d); };
}
/** The same for the same place, between 0 and 1. */
const lot = (i: number, n: number) => { let h = Math.imul(i + 1, 0x9e3779b1) ^ Math.imul(n + 7, 0x85ebca6b); h = Math.imul(h ^ (h >>> 15), 0x2c1b3c6d); return ((h ^ (h >>> 13)) >>> 0) / 2 ** 32; };
/** Most near the middle, and few far out. Never beyond 1. */
const bell = (a: number, b: number): number => { const g = Math.sqrt(-2 * Math.log(a + 1e-9)) * Math.cos(2 * Math.PI * b); return Math.abs(g) < 2.4 ? g / 2.4 : bell((a * 7.13) % 1, (b * 3.77 + 0.31) % 1); };
const TRIES = 9, SLICES = 160;

/** Ours stands in the middle. The large ones come next and stay near the heart of the cloud, and the small ones are its dust. It is as high at each number as many places
    have it. Each takes, out of a few spots, the one with the most room around it. */
export function band(all: Light[], me: number, box: Box, pool?: Pool, by?: (v: number) => number): Spot[] {
  const own = all.find((l) => l.i === me), x = by ?? scale(ends(all, own?.v ?? all[0]!.v), box), half = box.height / 2, rank = (l: Light) => (pool ? STEPS[pool].filter((n) => l.size >= n).length : 2);
  /* Many have the same whole number, or the same tax rate. They spread by less than half the way to the next one, and at least by a hair, which is less than a
     hundredth of the line. */
  const steps = [...new Set(all.map((l) => x(l.v)))].toSorted((a, b) => a - b), near = new Map(steps.map((p, i) => [p, Math.min(p - (steps[i - 1] ?? -1e9), (steps[i + 1] ?? 1e9) - p)]));
  const spots = all.map((l) => { const p = x(l.v); return { ...l, rank: rank(l), r: 0, y: half, x: l.i === me ? p : p + (lot(l.i, 1) - 0.5) * Math.max(0.94 * Math.min(near.get(p)!, box.width * 0.03), box.width * 0.009) }; });
  const slice = box.width / SLICES, count = Array<number>(SLICES).fill(0), thick = (p: number) => { const i = Math.min(SLICES - 1, Math.max(0, p / slice - 0.5)), a = Math.floor(i); return high[a]! + (high[Math.min(SLICES - 1, a + 1)]! - high[a]!) * (i - a); };
  for (const s of spots) count[Math.min(SLICES - 1, Math.max(0, Math.floor(s.x / slice)))]! += 1;
  const soft = count.map((_, i) => { let n = 0; for (let d = -6; d <= 6; d++) n += (count[i + d] ?? 0) * Math.exp(-(d * d) / 9); return n; }), top = Math.max(...soft), high = soft.map((n) => half * 0.97 * (n / top) ** 0.5);
  /* The lights cover about a fifth of the cloud, however many they are. */
  const room = high.reduce((n, h) => n + h * 1.3 * slice, 0), ink = spots.reduce((n, s) => n + Math.PI * SIZES[s.rank]! ** 2, 0), base = Math.min(box.most, Math.max(box.least, Math.sqrt((0.21 * room) / ink)));
  const cell = base * 7, cols = Math.ceil(box.width / cell) + 3, grid: Spot[][] = [], key = (a: number, b: number) => (Math.floor(b / cell) + 1) * cols + Math.floor(a / cell) + 1, out: Spot[] = [], mine = spots.find((s) => s.i === me);
  for (const s of spots.toSorted((a, b) => Number(b.i === me) - Number(a.i === me) || b.rank - a.rank || a.i - b.i)) {
    s.r = s.i === me ? box.own : base * SIZES[s.rank]!;
    s.x = Math.min(box.width - s.r, Math.max(s.r, s.x));
    if (s.i !== me) {
      const h = Math.max(s.r, thick(s.x) - s.r), tight = 1 - s.rank * 0.14;
      let best = -Infinity;
      for (let n = 0; n < TRIES; n++) {
        const y = half + h * tight * bell(lot(s.i, 2 * n + 3), lot(s.i, 2 * n + 4));
        const k = key(s.x, y);
        let gap = Math.min(cell, mine ? Math.hypot(mine.x - s.x, half - y) - box.own * 1.7 - s.r : cell);
        for (const d of [-cols - 1, -cols, 1 - cols, -1, 0, 1, cols - 1, cols, cols + 1]) for (const o of grid[k + d] ?? []) { const a = o.x - s.x, b = o.y - y; gap = Math.min(gap, Math.sqrt(a * a + b * b) - o.r - s.r); }
        if (gap > best) { best = gap; s.y = y; }
        if (gap > base * 1.6) break;
      }
    }
    out.push(s);
    if (s.i !== me) (grid[key(s.x, s.y)] ??= []).push(s);
  }
  return out;
}
