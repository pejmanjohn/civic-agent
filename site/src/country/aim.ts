/* What a press on a state means. Plain arithmetic, so scripts/check-aim.mjs can press beside every town in the country. */
import { back, fit, type Camera, type Placed } from './camera.ts';
import type { Town } from './closeup.ts';

/** What lies around a press: the middle, and how far it goes, in the drawing's own units. */
export interface Around { x: number; y: number; reach: number; /** The address of the place it is named after. */ of?: string }
/** What is on the screen. `near` is false while the whole state shows. */
export interface Sight { towns: Town[]; placed: (Placed & Town)[]; cam: Camera; wide: number; high: number; near: boolean }
/** Pixels around a press that a finger can mean, and within which it touches a point. A wider reach brings the towns less
    close: at 34 one press in nine opened another town, at 22 one in forty. scripts/check-aim.mjs counts that. */
export const REACH = 22;
const TOUCH = 22;

/** The town under a finger or a pointer, and whether it is sure. A finger covers a crowd: on a phone the word "Houston" lies
    on Pasadena. So over the whole state it opens only a place that stands alone. */
export function under({ towns, placed, cam, near }: Sight, x: number, y: number, finger: boolean): { town?: Town; sure: boolean } {
  const [u, v] = back(cam, [x, y]), by = towns.map((t) => ({ t, d: Math.hypot(t.x - u, t.y - v) * cam[0] })).sort((a, b) => a.d - b.d), first = by[0], off = (p: Placed) => Math.abs(p.top + 10 - y);
  if (!first) return { sure: false };
  /* A word is as high as a thumb where it opens a town. Over the whole state it is as high as its letters, or "Toledo" would
     reach down to Sandusky. */
  const said = placed.filter((p) => x > p.left - 6 && x < p.left + p.wide + 6 && off(p) < (finger && near ? TOUCH : 12)).sort((a, b) => off(a) - off(b))[0], word = said && towns.find((t) => t.id === said.id);
  if (!finger) return { town: first.d < 5 ? first.t : word ?? (first.d < 11 ? first.t : undefined), sure: true };
  const town = word ?? (first.d < TOUCH ? first.t : undefined);
  if (!town) return { sure: false };
  /* Right on the point of a named place, that is what they mean. Readers who meant Houston's neighbor pressed at least 4
     pixels beside its point, and those who meant the named place at most 2. */
  if (!near) return { town, sure: placed.some((p) => p.id === town.id) && town.id === first.t.id && first.d < 3 || by.every(({ t, d }) => t.id === town.id || d > 26) };
  /* One step in, somebody presses the name they read, or the point beside it. When the nearest point has no name yet, it
     could be theirs. */
  return { town, sure: placed.some((p) => p.id === town.id) && (town.id === first.t.id || (!!said && off(said) < 12 && x > said.left && x < said.left + said.wide)) };
}

/** What a finger gets: a town, or what lies around the press. */
export function aim(sight: Sight, x: number, y: number): { open: string } | { around: Around } {
  const { towns, placed, cam, wide, high, near } = sight, { town, sure } = under(sight, x, y, true);
  if (town && sure) return { open: town.id };
  const spot = back(cam, [x, y]), far = (t: Town) => Math.hypot(t.x - spot[0], t.y - spot[1]) * cam[0], hidden = towns.some((t) => far(t) < REACH && !placed.some((p) => p.id === t.id));
  /* The best known place right at the finger. Somebody who presses at Homer isn't "around Anchorage". */
  const of = (town && far(town) >= TOUCH ? town : towns.find((t) => far(t) < 7) ?? town)?.id;
  /* Everything here has its name already. So they mean the nearest, or want to look further that way. */
  if (near && !hidden) { const next = towns.toSorted((a, b) => far(a) - far(b))[0]; if (next && far(next) < 44) return { open: next.id }; }
  /* A word can reach far from its city. Somebody who presses it means the city or what lies under the word, so both show. */
  if (!near && town) return { around: { x: (spot[0] + town.x) / 2, y: (spot[1] + town.y) / 2, reach: Math.max(REACH, far(town) / 2 + 10) / cam[0], of } };
  return { around: { x: spot[0], y: spot[1], reach: (near && !hidden ? Math.min(wide, high) / 2 : REACH) / cam[0], of } };
}

/** Where few towns are, it goes far enough to hold three. */
export function widen(towns: Town[], a: Around): Around {
  const far = towns.map((t) => away(t, a)).sort((p, q) => p - q);
  return { ...a, reach: Math.max(a.reach, (far[Math.min(2, far.length - 1)] ?? 0) * 1.1) };
}
export const away = (t: Town, a: Around) => Math.max(Math.abs(t.x - a.x), Math.abs(t.y - a.y));
export const sightOf = ({ x, y, reach }: Around, wide: number, high: number) => fit([x - reach, y - reach, x + reach, y + reach], wide, high, [44, 20, 16, 20], 60);
