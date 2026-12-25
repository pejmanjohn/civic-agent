/* One state up close, as a drawing. The build draws it on a state's page, and the browser draws the same thing when
   somebody presses a state on the home page or a county's page opens. No Node and no database here. */
import { names, see, type Camera, type Placed } from './camera.ts';
import { esc } from './words.ts';

/** What /map/<state>.json holds. closer.ts writes it. */
export interface Close {
  /** The size of the drawing. Its width is 1000. */
  height: number;
  near: string; edge: string;
  /** The state's left, top, right and bottom, without the room around it. */
  box: number[];
  /** Name, shape, box, and the end of its page's address. A few shapes have no county government and so no page. */
  counties: [name: string, d: string, box: number[], page?: string][];
  /** The best known first. In tenths of a unit. One without a spot lies far off the drawing. */
  towns: { names: string; ids: Record<number, string>; x: number[]; y: number[]; county: number[]; /** "1" for each township that only shows one step closer. */ small: string };
  /** Large cities across the state line, to find your way by: address, name, x and y. */
  beside: [id: string, name: string, x: number, y: number][];
}
export interface Town { id: string; name: string; x: number; y: number; county: number; small: boolean }

/** The county of a place that is in another state. */
export const ACROSS = -2;
export const besideOf = (c: Close): Town[] => c.beside.map(([id, name, x, y]) => ({ id, name, x, y, county: ACROSS, small: false }));
/** Who gets a name first. Over the whole state a landmark comes after the five best known places, and one step in before all. */
export const ranked = (own: Town[], beside: Town[], near: boolean) => (near ? [...beside, ...own] : [...own.slice(0, 5), ...beside, ...own.slice(5)]);
export const tail = (name: string) => name.normalize('NFKD').replace(/[\u0300-\u036f'’.]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
export const townsOf = (c: Close, state: string): Town[] => (c.towns.names ? c.towns.names.split('|') : []).map((name, i) => ({ id: `${state}/${c.towns.ids[i] ?? tail(name)}`, name, x: c.towns.x[i] / 10, y: c.towns.y[i] / 10, county: c.towns.county[i], small: c.towns.small[i] === '1' }));

const spots = (all: Town[]) => all.filter((t) => t.x > -999).map((t) => `M${t.x} ${t.y}h0`).join('');
/** Its neighbors, its counties and a point for each city and town. All points are alike: how much we know about a place is
    said on the map of the country, and here somebody looks for their town. A county is a link, for when there is no script. The
    keyboard goes to the names and the box, not through 254 shapes. */
export function drawing(c: Close, state: string, all: Town[]): string {
  return `<path class="near" d="${c.near}"/>${c.counties.map(([name, d, , page], i) => `<a class="co" data-i="${i}"${page ? ` href="/${state}/${page}"` : ''} tabindex="-1" aria-label="${esc(name)}"><path d="${d}"/></a>`).join('')}<path class="edge" d="${c.edge}"/><path class="dots small" d="${spots(all.filter((t) => t.small))}"/><path class="dots" d="${spots(all.filter((t) => !t.small))}"/>`;
}

/** The room around a state in its frame, wider at the sides, because names hang over the edge there. */
export const roomAt = (wide: number) => (wide < 560 ? [44, 40, 12, 40] : [34, 100, 34, 60]);
/** A state with the room around it, for a drawing that stands by itself. */
export const frameOf = (c: Close) => { const [l, t, r, b] = c.box, side = Math.max((r - l) * 0.09, 50), end = Math.max((b - t) * 0.045, 24); return [l - side, t - end, r + side, b + end]; };
/** One step in, how many places get a name, and how many of them may lie over another point. */
export const SOME = 24, BOLD = 1;
export const LETTERS = { small: { size: 14, high: 19, gap: 10 }, large: { size: 16, high: 22, gap: 12 } };

/** The names that fit, best first, as links beside their points. `quiet` when a list beside the map has the same places. */
export function named(all: Town[], cam: Camera, wide: number, high: number, { most, sure, bold, aside = Infinity, width, quiet, corner = [] }: { most: number; /** How many of the first get a name even where their point lies under another. */ sure?: number; /** How many of the first may lie over another point. */ bold?: number; /** From this one on they belong to the county next door, and stand back. */ aside?: number; width: (name: string) => number; quiet: boolean; corner?: { l: number; r: number; t: number; b: number }[] }): { html: string; placed: (Placed & Town)[] } {
  const { high: line, gap } = wide < 560 ? LETTERS.small : LETTERS.large, at = all.map((t, i) => { const [x, y] = see(cam, [t.x, t.y]); return { ...t, x, y, next: i >= aside || t.county === ACROSS }; }).filter((t) => t.x > 0 && t.x < wide && t.y > 0 && t.y < high);
  const placed = names(at, { most, sure, bold, high: line, gap, width, inside: { l: 4, r: wide - 4, t: 2, b: high - 2 }, taken: corner }) as (Placed & Town & { next: boolean })[], part = (v: number, of: number) => `${((v / of) * 100).toFixed(2)}%`;
  return { placed, html: placed.map((p) => {
    const across = p.left > p.x ? 'r' : p.left + p.wide < p.x ? 'l' : '', level = Math.abs(p.top + line / 2 - p.y) < 1, side = `${across}${level ? '' : p.top < p.y ? 'a' : 'b'}`;
    /* A landmark is there to be read. As a link it caught a press that was meant for Maryland. */
    if (p.county === ACROSS) return `<i class="nm at-${side} next-door mark" style="left:${part(p.x, wide)};top:${part(p.y, high)}"><span>${esc(p.name)}</span></i>`;
    return `<a class="nm at-${side}${p.next ? ' next-door' : ''}" href="/${p.id}"${quiet ? ' tabindex="-1" aria-hidden="true"' : ''} style="left:${part(p.x, wide)};top:${part(p.y, high)}"><span>${esc(p.name)}</span></a>`;
  }).join('') };
}
