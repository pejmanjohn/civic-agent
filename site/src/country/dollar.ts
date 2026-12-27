/* A whole dollar in the sky over the town's own street: a hundred lights, one for each cent, in one cluster for each part. The light of a part falls on the building
   that gets it, or all of it falls on one, as the money of the schools does. Every part has its name and its number, and none is brighter than another, because nobody
   is compared with anybody here. It stands in the columns of the street, so a cluster hangs over its building on any screen. No Node, no Astro and no database. */
import type { Room } from './home.ts';
import type { Set3 } from './lights.ts';
import { esc } from './words.ts';

export interface Part { /** "schools", under its number. */ name: string; cents: number; /** What stands over it where a light isn't a cent, such as "$2.75". */ label?: string; /** What is new: brighter than the rest. */ fresh?: true; /** The building that gets it, where the street has one. */ room?: Room;
  /** Whose it is, for whoever touches it, and where it stands among the others: the rows, and its number in them (parts.mjs). */ says?: string; set?: Set3; me?: number }
export interface Dollar { parts: Part[]; /** The building that gets all of it. */ into?: Room; /** What one light is. */ light?: string }

/** Drawn in the units of the street (street.ts). `gap` is how far one light is from the next, `letter` how wide a letter of a name is, `low` how far the light falls under its own picture. The picture shrinks with the
    screen, by `least` on the narrowest one, and the letters over it don't. */
const SIZES = { phone: { width: 402, gap: 6.6, dot: 2.5, edge: 5, letter: 7.4, figure: 12.4, glow: 3, low: 60, beam: 5, least: 0.79 }, wide: { width: 1280, gap: 12, dot: 4.2, edge: 12, letter: 8.4, figure: 17, glow: 5.4, low: 74, beam: 9, least: 0.55 } };
type Size = (typeof SIZES)['phone'];
/** "59¢": without the sign, people took the numbers for percent, and the lights for stars. */
export const signed = (p: Part): string => p.label ?? `${p.cents}¢`;
/** What one light is: a cent, and of which dollar where the headline doesn't say it. */
export const lightOf = (d: Dollar): string => d.light ?? (d.into === 'schools' ? 'one cent of a school dollar' : 'one cent');
const f = (n: number) => String(Math.round(n * 10) / 10), round = (cents: number, s: Size) => s.gap * Math.sqrt(cents);
/** As the seeds stand in a sunflower: every light has as much room as the next one, and the cluster is as large as its part. */
const seeds = (n: number, s: Size, x: number, y: number) => Array.from({ length: n }, (_, k): [number, number] => { const r = s.gap * Math.sqrt(k + 0.5), t = k * 2.399963; return [x + r * Math.cos(t), y + r * Math.sin(t)]; });

/** A long name takes two lines: "library / district". */
const rowsOf = (name: string): string[] => { if (name.length < 10 || !name.includes(' ')) return [name]; const cuts = [...name].flatMap((c, i) => (c === ' ' ? [i] : [])), at = cuts.reduce((a, b) => (Math.abs(b - name.length / 2) < Math.abs(a - name.length / 2) ? b : a)); return [name.slice(0, at), name.slice(at + 1)]; };
/** Half of what the lights of a part take, and half of what its name and its number do, on the narrowest screen. */
const lightsOf = (p: Part, s: Size) => round(p.cents, s) + s.dot, wordsOf = (p: Part, s: Size) => Math.max(...rowsOf(p.name).map((t) => t.length * s.letter), signed(p).length * s.figure) / 2 / s.least;
/** Where the names don't fit beside each other, every second one stands a step higher. */
const steps = (parts: Part[], s: Size) => parts.reduce((n, p) => n + 2 * Math.max(wordsOf(p, s), lightsOf(p, s)), 0) > s.width;
/** Where the middle of each cluster stands: side by side in their order, where all go to one building or none goes to any. Else one with a building stands over it, or as near as the others let it. One without takes the widest place that is left. */
export function places({ parts, into }: Dollar, doors: Room[], s: Size): number[] {
  const high = steps(parts, s), own = parts.map((p) => Math.max(wordsOf(p, s), lightsOf(p, s))), near = parts.map((p, i) => (high ? lightsOf(p, s) : own[i]!)), free = Math.max(0, s.width - 2 * near.reduce((n, h) => n + h, 0)), air = Math.min(s.edge, free / parts.length / 2);
  const at = parts.map((p) => { const i = p.room ? doors.indexOf(p.room) : -1; return into || i < 0 ? undefined : (s.width * (i + 0.5)) / doors.length; }), x: number[] = [];
  if (at.every((p) => p === undefined)) { let left = free / (parts.length + 1); parts.forEach((_, i) => { x[i] = left + near[i]!; left += 2 * near[i]! + free / (parts.length + 1); }); }
  else {
    const taken: [number, number][] = [], put = (i: number, p: number) => { x[i] = Math.min(s.width - own[i]!, Math.max(own[i]!, p)); taken.push([x[i]! - near[i]!, x[i]! + near[i]!]); };
    at.forEach((p, i) => { if (p !== undefined) put(i, p); });
    parts.forEach((_, i) => { if (at[i] !== undefined) return; let from = 0, best = [0, 0]; for (const [a, b] of [...taken.toSorted((a, b) => a[0] - b[0]), [s.width, s.width]]) { if (a! - from > best[1]! - best[0]!) best = [from, a!]; from = Math.max(from, b!); } put(i, (best[0]! + best[1]!) / 2); });
  }
  /* What touches moves apart, and what has no building gives way first. Then whatever touches even now is moved for good: from the left to the right, and back from the edge. */
  const order = parts.map((_, i) => i).toSorted((a, b) => x[a]! - x[b]!), apart = (a: number, b: number, more = 0) => near[a]! + near[b]! + more, two = (a: number, b: number) => (high ? wordsOf(parts[a]!, s) + wordsOf(parts[b]!, s) : 0);
  for (let n = 0; n < 80; n++) for (const [k, a] of order.entries()) { const b = order[k + 1]; if (b === undefined) continue; const over = apart(a, b, 2 * air) - (x[b]! - x[a]!); if (over <= 0.05) continue; const give = at[a] === undefined ? 0.8 : 0.2, take = at[b] === undefined ? 0.8 : 0.2; x[a] = x[a]! - (over * give) / (give + take); x[b] = x[b]! + (over * take) / (give + take); }
  const gap = Math.min(5, free / parts.length);
  order.forEach((i, k) => { const a = order[k - 1], b = order[k - 2]; x[i] = Math.max(x[i]!, own[i]!, a === undefined ? 0 : x[a]! + apart(a, i, gap), b === undefined ? 0 : x[b]! + two(b, i)); });
  order.toReversed().forEach((i, k, all) => { const a = all[k - 1], b = all[k - 2]; x[i] = Math.min(x[i]!, s.width - own[i]!, a === undefined ? Infinity : x[a]! - apart(i, a, gap), b === undefined ? Infinity : x[b]! - two(i, b)); });
  return x;
}

function picture(d: Dollar, doors: Room[], as: keyof typeof SIZES, name: string = as): string {
  const s = SIZES[as], x = places(d, doors, s), high = steps(d.parts, s), rank = d.parts.map((_, i) => i).toSorted((a, b) => x[a]! - x[b]!), top = Math.max(...d.parts.map((p) => round(p.cents, s))), y = top + s.dot * 2, height = Math.round(2 * y), low = height + s.low, id = `d3-${name}`, home = (room?: Room) => { const i = room ? doors.indexOf(room) : -1; return i < 0 ? undefined : (s.width * (i + 0.5)) / doors.length; };
  const line = (some: [number, number][]) => some.map(([a, b]) => `M${f(a)} ${f(b)}h0`).join(''), all = d.parts.map((p, i) => ({ fresh: p.fresh, at: seeds(p.cents, s, x[i]!, y) })), dots = line(all.flatMap((p) => p.at)), fresh = line(all.filter((p) => p.fresh).flatMap((p) => p.at));
  const beams = d.parts.map((p, i) => { const to = home(d.into ?? p.room), r = round(p.cents, s), a = Math.max(s.dot, Math.min(r * 0.5, s.beam * (d.into ? 2.6 : 1.4))), b = d.into ? s.beam * 2.4 : s.beam * 3; if (to === undefined) return ''; const from = [x[i]!, y] as const, dx = to - from[0], dy = low - from[1], l = Math.hypot(dx, dy), [nx, ny] = [dy / l, -dx / l], point = (px: number, py: number, w: number) => `${f(px + nx * w)} ${f(py + ny * w)}`; return `M${point(...from, -a)}L${point(...from, a)}L${point(to, low, b)}L${point(to, low, -b)}z`; });
  /* The button of a part has its number, its name and all of its lights. */
  const label = (p: Part, i: number) => { const wide = 2 * Math.max(lightsOf(p, s), wordsOf(p, s) * s.least), tap = p.says ? 'button' : 'span'; return `<${tap}${p.says ? ` type="button" data-says="${esc(p.says)}"${p.set ? ` data-set="${esc(p.set.join(' '))}" data-me="${p.me}"` : ''} aria-expanded="false"` : ''}${high && rank.indexOf(i) % 2 ? ' class="low3"' : ''} style="left:${f((100 * (x[i]! - wide / 2)) / s.width)}%;width:${f((100 * wide) / s.width)}%"><b>${esc(signed(p))}</b> <small>${rowsOf(p.name).map(esc).join('<br>')}</small></${tap}>`; };
  const area = `filterUnits="userSpaceOnUse" x="-20" y="-20" width="${s.width + 40}" height="${height + 40}"`;
  return `<div class="cents3 is-${as}${d.parts.some((p) => rowsOf(p.name).length > 1) ? ' tall3' : ''}${high ? ' steps3' : ''}" data-drawn data-one><div class="names3">${d.parts.map(label).join(' ')}</div><svg viewBox="0 0 ${s.width} ${height}" aria-hidden="true"><defs><linearGradient id="${id}-f" gradientUnits="userSpaceOnUse" x1="0" y1="${f(y)}" x2="0" y2="${low}"><stop stop-color="#ffd884" stop-opacity="0"/><stop offset="${f(Math.min(0.9, top / (low - y)))}" stop-color="#ffd884" stop-opacity=".36"/><stop offset="1" stop-color="#ffd884" stop-opacity=".02"/></linearGradient><filter id="${id}-g" ${area}><feGaussianBlur stdDeviation="${s.glow}"/></filter></defs>${beams.filter(Boolean).map((b) => `<path class="fall3" d="${b}" fill="url(#${id}-f)"/>`).join('')}<path id="${id}-d" class="glow3" d="${dots}" stroke-width="${f(s.dot * 3.4)}" filter="url(#${id}-g)"/><path class="cent3" d="${dots}" stroke-width="${f(s.dot * 2)}"/><path class="heart3" d="${dots}" stroke-width="${f(s.dot * 0.9)}"/>${fresh && `<path class="new3" d="${fresh}" stroke-width="${f(s.dot * 2.6)}"/>`}</svg></div>`;
}
/** The clusters alone, in the building of their subject, where no street stands under them. */
export const clusters = (d: Dollar): string => `<div class="alone3">${picture({ parts: d.parts.map(({ room: _, ...p }) => p) }, [], 'phone', 'also')}</div>`;
/** Both pictures, for a phone and for a wide screen. `doors` are the buildings of the street, from the left. */
export const dollar = (d: Dollar, doors: Room[]): string => (['phone', 'wide'] as const).map((as) => picture(d, doors, as)).join('');
