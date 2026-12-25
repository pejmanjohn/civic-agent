/* Where a drawing stands on the screen, as arithmetic. A camera turns, scales and moves: a point z goes to p·z + q, with
   both as complex numbers. No DOM, so the build can place names with it too. */
export type Camera = [re: number, im: number, x: number, y: number];
type Two = [number, number];
const times = ([a, b]: Two, [c, d]: Two): Two => [a * c - b * d, a * d + b * c], over = ([a, b]: Two, [c, d]: Two): Two => { const n = c * c + d * d; return [(a * c + b * d) / n, (b * c - a * d) / n]; };

export const see = ([a, b, x, y]: Camera, [u, v]: readonly [number, number]): Two => [a * u - b * v + x, a * v + b * u + y];
/** Back from the screen to the drawing. */
export const back = ([a, b, x, y]: Camera, [u, v]: readonly [number, number]): Two => over([u - x, v - y], [a, b]);
export const css = ([a, b, x, y]: Camera) => `matrix(${a},${b},${-b},${a},${x},${y})`;
/** One after the other: first `inner`, then `outer`. */
export const onto = (inner: Camera, outer: Camera): Camera => { const [p, q] = times([outer[0], outer[1]], [inner[0], inner[1]]), [x, y] = see(outer, [inner[2], inner[3]]); return [p, q, x, y]; };
export const undo = ([a, b, x, y]: Camera): Camera => { const [p, q] = over([1, 0], [a, b]), [u, v] = times([p, q], [-x, -y]); return [p, q, u, v]; };

/** Upright, with a box of the drawing as large as it fits between the margins: top, right, bottom, left. */
export function fit([l, t, r, b]: readonly number[], wide: number, high: number, [mt, mr, mb, ml]: readonly number[], most = Infinity): Camera {
  const k = Math.min((wide - ml - mr) / (r - l), (high - mt - mb) / (b - t), most);
  return [k, 0, ml + (wide - ml - mr) / 2 - (k * (l + r)) / 2, mt + (high - mt - mb) / 2 - (k * (t + b)) / 2];
}
/** The way from one camera to another, `e` from 0 to 1. Each moment grows by the same share, around the one spot that stays
    where it is, so a flight into Rhode Island is as even as one into Texas. */
export function between(from: Camera, to: Camera, e: number): Camera {
  if (e >= 1) return to;
  const [r, i] = over([to[0], to[1]], [from[0], from[1]]), much = Math.hypot(r, i), turn = Math.atan2(i, r);
  if (Math.abs(Math.log(much)) < 0.35) return from.map((v, n) => v + (to[n] - v) * e) as unknown as Camera;
  const still = over([to[2] - from[2], to[3] - from[3]], [from[0] - to[0], from[1] - to[1]]), [x, y] = see(from, still), size = much ** e;
  const p = times([from[0], from[1]], [size * Math.cos(turn * e), size * Math.sin(turn * e)]), [u, v] = times(p, still);
  return [p[0], p[1], x - u, y - v];
}

/* ---------- names beside their points ---------- */
export interface Spot { x: number; y: number; name: string }
export interface Placed extends Spot { left: number; top: number; wide: number; at: number }
type Edges = { l: number; r: number; t: number; b: number };
const touch = (a: Edges, b: Edges) => a.l < b.r && b.l < a.r && a.t < b.b && b.t < a.b;
/** Names, the first ones first, each on a side where it touches no other name and covers none of the points that come
    first, or else, for the first `bold` ones, on any side where it touches no name. A place whose own point lies under a name goes without, so Detroit
    has its name and a suburb gives way. Only the first `sure` ones never do. Two
    points on top of each other count as one, or tiny Kachemak would leave Homer without a name. */
export function names(all: Spot[], { most, high, gap, width, inside, sure = 0, bold = Infinity, taken = [] }: { most: number; high: number; gap: number; width: (name: string) => number; inside: Edges; sure?: number; bold?: number; taken?: Edges[] }): Placed[] {
  const out: Placed[] = [], full = [...taken], mine: Edges[] = [], dot = (d: Spot) => ({ l: d.x - gap + 2, r: d.x + gap - 2, t: d.y - gap + 2, b: d.y + gap - 2 }), dots = all.slice(0, most).map(dot), every = all.map(dot);
  for (const [at, s] of all.entries()) {
    if (out.length >= most) break;
    const w = width(s.name), sides = [[s.x + gap, s.y - high / 2], [s.x - gap - w, s.y - high / 2], [s.x - w / 2, s.y - gap - high], [s.x - w / 2, s.y + gap], [s.x + gap - 4, s.y - high - 2], [s.x + gap - 4, s.y + 2], [s.x - gap + 4 - w, s.y - high - 2], [s.x - gap + 4 - w, s.y + 2]];
    const free = (points: Edges[], here = points.filter((d) => Math.hypot((d.l + d.r) / 2 - s.x, (d.t + d.b) / 2 - s.y) > gap - 1)) => sides.find(([left, top]) => { const e = { l: left, r: left + w, t: top, b: top + high }; return e.l >= inside.l && e.r <= inside.r && e.t >= inside.t && e.b <= inside.b && !full.some((f) => touch(f, e)) && !here.some((d) => touch(d, e)); });
    /* Its own point must not stand on a name either. */
    const side = at >= sure && mine.some((f) => touch(f, dot(s))) ? undefined : free(every) ?? (at < bold ? free(dots) ?? free([]) : undefined);
    if (!side) continue;
    const [left, top] = side;
    const placed = [{ l: left, r: left + w, t: top, b: top + high }, dot(s)];
    full.push(...placed); mine.push(...placed);
    out.push({ ...s, left, top, wide: w, at });
  }
  return out;
}
