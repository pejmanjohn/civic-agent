/* What the map on the home page shows: states, counties and points, each lit only when it has a record of its own. */
import countiesFile from 'us-atlas/counties-albers-10m.json';
import { dots, states } from '../../country/db.ts';
import { cone, decode, path, rings, thin, type Cone, type Point, type Topology } from '../../country/geo.ts';
import { FRAME, onMap, stateBox } from '../../country/map.ts';

const flat = countiesFile as unknown as Topology, [left, top, wide, high] = FRAME;

/** The counties that have a record of their own, as one shape. */
export function litCounties(): string {
  const lit = new Set(dots().filter((d) => d.kind === 'county' && d.lit).map((d) => d.geoid)), mine = flat.objects.counties.geometries.filter((g) => lit.has(g.id));
  if (!mine.length) return '';
  const arcs = decode(flat).map((a) => thin(a, 1.2));
  return mine.map((g) => path(rings(g, arcs), 1)).join('');
}

/* ---------- a few names ---------- */

export interface Name { text: string; left: string; top: string; flip: boolean; /** The state this names, when it names one. */ state?: string }
interface Box { x0: number; x1: number; y0: number; y1: number }
const MOST = 7;
const touch = (a: Box, b: Box) => a.x0 < b.x1 && b.x0 < a.x1 && a.y0 < b.y1 && b.y0 < a.y1;

/** States with records of their own, and the places that are lit alone in theirs. Each name takes the side with the
    fewest lights and points under it, and a name that would touch another is left out. `px` is the narrowest the
    map is ever drawn with these names, and `letter` how wide a letter is. */
export function names(px: number, letter: number, gap: number): Name[] {
  const one = wide / px, LETTER = letter * one, GAP = gap * one, TALL = 19 * one;
  const some = states().filter((s) => s.lit), whole = some.filter((s) => s.card.lit), alone = some.filter((s) => s.lit <= 3 && !s.card.lit);
  const points = dots().flatMap((d) => { const p = onMap(d); return p ? [{ x: p[0], y: p[1], lit: d.lit > 0 }] : []; }), taken: Box[] = [], out: Name[] = [];
  const put = (text: string, spots: { x: number; y: number; flip: boolean }[], state?: string) => {
    const best = spots.map((s) => {
      const long = text.length * LETTER + GAP, box: Box = { x0: s.flip ? s.x - long : s.x + GAP / 2, x1: s.flip ? s.x - GAP / 2 : s.x + long, y0: s.y - TALL / 2, y1: s.y + TALL / 2 };
      const off = box.x0 < left + GAP / 2 || box.x1 > left + wide - GAP / 2 || taken.some((t) => touch(t, box));
      return { ...s, box, cost: off ? Infinity : points.reduce((n, p) => n + (p.x > box.x0 && p.x < box.x1 && p.y > box.y0 && p.y < box.y1 ? (p.lit ? 40 : 1) : 0), 0) };
    }).toSorted((a, b) => a.cost - b.cost)[0];
    if (!best || best.cost === Infinity) return;
    taken.push(best.box);
    out.push({ text, left: (((best.x - left) / wide) * 100).toFixed(2), top: (((best.y - top) / high) * 100).toFixed(2), flip: best.flip, state });
  };
  for (const s of whole) { const [a, b, c, d] = stateBox(s.id), h = d - b; put(s.name, [0.06, 0.5, 0.88].flatMap((f) => [{ x: c, y: b + h * f, flip: false }, { x: a, y: b + h * f, flip: true }]), s.id); }
  for (const d of dots().filter((p) => p.lit && alone.some((s) => s.id === p.state) && p.name.length <= 18).slice(0, MOST)) { const p = onMap(d); if (p) put(d.name, [{ x: p[0], y: p[1], flip: false }, { x: p[0], y: p[1], flip: true }]); }
  return out;
}
/** Lights too few in their state to be seen from across the country, drawn larger. */
export const alone = (): Point[] => states().filter((s) => s.lit && s.lit / s.all < 0.1).flatMap((s) => dots().filter((d) => d.state === s.id && d.lit)).slice(0, 60).map(onMap).filter((p) => p !== undefined);

/* ---------- a place that isn't on the picture yet ---------- */

/* The same cones as country/map.ts draws with. The browser needs them for what /live.json says is being added now. */
const K = 1300, X = 487.5, Y = 305;
const CONES: Record<string, Cone> = {
  '': [29.5, 45.5, -96.6, 38.7, K, X, Y], ak: [55, 65, -154, 58.5, K * 0.35, X - 0.307 * K, Y + 0.201 * K], hi: [8, 18, -157, 19.9, K, X - 0.205 * K, Y + 0.212 * K],
  pr: [8, 28, -65.9, 18.2, K, 905, 560], gu: [8, 18, 145.3, 17, K * 0.35, 655, 566], as: [-18, -8, -169.6, -13, K * 0.5, 712, 570],
};
/** Each cone, moved to where the map really draws that part of the country. The build stops if the two ever differ. */
export function cones(): Record<string, Cone> {
  return Object.fromEntries(Object.entries(CONES).map(([part, c]) => {
    const here = dots().filter((d) => d.lat !== null && d.lon !== null && (part ? d.state === part : !/^(ak|hi|pr|vi|gu|mp|as|tribes)$/.test(d.state))), to = cone(c), far = (d: (typeof here)[number]) => { const [x, y] = to(d.lon!, d.lat!), [a, b] = onMap(d)!; return [a - x, b - y]; };
    const [dx, dy] = far(here[0]), last = far(here.at(-1)!);
    if (Math.hypot(last[0] - dx, last[1] - dy) > 0.5) throw new Error(`The map's cone for "${part || 'the lower 48'}" has changed in src/country/map.ts. Change it in src/components/home/map.ts too.`);
    return [part, [...c.slice(0, 5), c[5] + dx, c[6] + dy].map((v) => Math.round(v * 1e3) / 1e3) as unknown as Cone];
  }));
}
