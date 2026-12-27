/* One part of a dollar among the same part elsewhere, for whoever pressed it. Each light is a place now, the middle one stands in the middle of the picture, and all others have one
   color, so that neither end looks better than the other. */
import { together, type ExploreFile, type Pool } from './explore.ts';
import { band, BOXES, keyOf, middle, poolOf, printed, usualOf, type Box, type Light, type Set3, type Spot } from './lights.ts';
import { fixed } from './amounts.ts';
import { esc, num } from './words.ts';

type As = 'phone' | 'wide';
const VILLAGES = new Set(['Ohio', 'Missouri', 'Illinois', 'New York', 'Nebraska', 'Wisconsin', 'Michigan', 'Vermont', 'Louisiana', 'Mississippi', 'New Mexico']);
/** "cities and villages", for these places of this state. */
export function things(pool: Pool | undefined, all: Light[], state: string): string {
  return !pool ? 'votes on borrowing for schools' : pool === 'schools' ? (all.some((l) => !l.tail.startsWith('schools/')) ? 'school systems' : 'school districts') : pool === 'county' ? (state === 'Louisiana' ? 'parishes' : 'counties') : pool === 'town' ? (all.some((l) => /-township(?:-|$)/.test(l.tail)) ? 'townships' : 'towns') : VILLAGES.has(state) ? 'cities and villages' : 'cities';
}

/** A number has one yardstick on the whole site, the one of the page it leads to. A receipt holds a town against those on its own side of 2,500 people (engine/receipts.py), and so does
    this. Who pays for the schools is held against all districts of the state, as in the answer and on the doors. */
const SMALL = 2500, TOWNS = 20;
export function alike(all: Light[], me: number, pool: Pool | undefined): { some: Light[]; size: string } {
  const mine = all.find((l) => l.i === me);
  if (!mine) return { some: [], size: '' };
  const small = mine.size < SMALL, some = pool === 'schools' ? [] : all.filter((l) => l.size < SMALL === small);
  return some.length < TOWNS ? { some: all, size: '' } : { some, size: small ? ' with fewer than 2,500 people' : ' with 2,500 people or more' };
}
/** "Each light here is one of 394 cities and villages in Illinois with 2,500 people or more. In the typical one it was 12 cents." */
export function beside(some: Light[], me: number, size: string, set: Set3, base: ExploreFile): string {
  const { state } = base, pool = poolOf(set), many = pool && base.kinds?.[pool] ? together(base, pool, some.map((l) => l.i), me) : things(pool, some, state);
  return `Each light here is one of ${num(some.length)} ${many} in ${state}${size}. In the typical one it was ${printed(keyOf(set), usualOf(some)!)}.`;
}

const FAINT = [0.62, 0.74, 0.88, 1, 1], f = (n: number) => String(Math.round(n * 10) / 10), pct = (x: number, of: number) => `${Math.round((1000 * x) / of) / 10}%`;
const dots = (all: Spot[]) => all.map((s) => `M${Math.round(s.x)} ${Math.round(s.y)}h0`).join('');
/** A label at its light, and never over the edge: half of it is about `half` pixels wide. */
const at = (x: number, w: number, html: string, half: number) => `<span style="left:clamp(${Math.round(half)}px,${pct(x, w)},100% - ${Math.round(half)}px)">${html}</span>`;
export function among(all: Light[], me: number, set: Set3, as: As): string {
  const mine = all.find((l) => l.i === me);
  if (!mine) return '';
  const phone = as === 'phone', box: Box = { ...BOXES[as], height: phone ? 116 : 96 }, w = box.width, y = box.height / 2, x = middle(all, mine.v, box), spots = band(all, me, box, poolOf(set), x), says = printed(keyOf(set), mine.v), mid = `typical ${printed(keyOf(set), usualOf(all)!)}`;
  const area = `filterUnits="userSpaceOnUse" x="-20" y="-20" width="${w + 40}" height="${box.height + 40}"`, sorts = FAINT.map((a, rank) => ({ a, some: spots.filter((s) => s.i !== me && s.rank === rank) })).filter((s) => s.some.length);
  const lay = (much: number, thick: number) => sorts.map(({ a, some }) => `<path d="${dots(some)}" stroke-width="${f(some[0]!.r * thick)}" opacity="${fixed(a * much, 2)}"/>`).join('');
  return `<p class="own3">${at(x(mine.v), w, `<b>${esc(says)}</b>`, (says.length * (phone ? 11.4 : 15)) / 2 + 8)}</p><svg viewBox="0 0 ${w} ${box.height}" aria-hidden="true"><defs><filter id="a3-g" ${area}><feGaussianBlur stdDeviation="${phone ? 5.5 : 4.5}"/></filter><filter id="a3-e" ${area}><feGaussianBlur stdDeviation="${phone ? 0.6 : 0.45}"/></filter><radialGradient id="a3-h"><stop stop-color="#fff"/><stop offset=".17" stop-color="#fff6d8"/><stop offset=".3" stop-color="#ffdf8e" stop-opacity=".9"/><stop offset=".55" stop-color="#ffc95f" stop-opacity=".25"/><stop offset="1" stop-color="#ffc95f" stop-opacity="0"/></radialGradient></defs><path class="mid3" d="M${w / 2} 0V${box.height}"/><g class="same3"><g filter="url(#a3-g)">${lay(0.42, 3.1)}</g><g filter="url(#a3-e)">${lay(0.92, 1.9)}</g></g><circle cx="${f(x(mine.v))}" cy="${y}" r="${f(box.own * (phone ? 3.1 : 4))}" fill="url(#a3-h)"/><circle cx="${f(x(mine.v))}" cy="${y}" r="${f(box.own * 0.55)}" fill="#fffaf0"/></svg><p class="ends3">${at(w / 2, w, esc(mid), 56)}${at(0, w, 'less', 22)}${at(w, w, 'more', 24)}</p>`;
}
