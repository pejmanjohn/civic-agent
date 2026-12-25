/* The two small drawings of the comparisons, as text. The build and the browser use the same ones. */
import { sayParts } from '../../lib/place.ts';
import type { Part } from '../../lib/text.ts';

/** [id without the state, name, county, students now, change in percent over ten years or null when nobody can say, the sentence] */
export type District = [id: string, name: string, county: string, now: number, change: number | null, say: string];
/** [id without the state, name, how many, how many a typical county its size has or 0, the sentence] */
export type County = [id: string, name: string, n: number, typical: number, say: string];
export interface Near { districts: District[]; counties: County[] }

export const changes = (all: District[]) => all.flatMap((d) => d[4] ?? []);
const LOW = -50, HIGH = 50, STEP = 2.5, W = 600, H = 190, BASE = 150, x = (v: number) => ((Math.min(HIGH, Math.max(LOW, v)) - LOW) / (HIGH - LOW)) * W;
export const middle = (v: number[]) => v.toSorted((a, b) => a - b)[v.length >> 1];
const says = (v: number) => (Math.abs(v) < 0.5 ? 'the same' : `${Math.round(Math.abs(v))}% ${v < 0 ? 'fewer' : 'more'}`);
const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/"/g, '&quot;');

/** Every district by how much it changed. The reader's own is marked, and so is the one in the middle. */
export function crowd(changes: number[], mine?: { name: string; change: number }): string {
  const bins = new Array<number>((HIGH - LOW) / STEP).fill(0);
  for (const c of changes) bins[Math.min(bins.length - 1, Math.floor((Math.min(HIGH, Math.max(LOW, c)) - LOW) / STEP))]++;
  const most = Math.max(...bins), wide = W / bins.length, mid = middle(changes), at = mine && x(mine.change), side = (v: number) => (v > W * 0.72 ? 'end' : v < W * 0.28 ? 'start' : 'middle');
  return `<svg viewBox="0 -34 ${W} ${H + 34}" role="img" aria-label="${esc(`${changes.length.toLocaleString('en-US')} school districts by how their number of students changed in ten years. The middle one has ${says(mid)}.${mine ? ` ${mine.name} has ${says(mine.change)}.` : ''}`)}">`
    + bins.map((n, i) => (n ? `<rect x="${(i * wide + 1).toFixed(1)}" y="${(BASE - (n / most) * 138).toFixed(1)}" width="${(wide - 2).toFixed(1)}" height="${((n / most) * 138).toFixed(1)}" class="${i < bins.length / 2 ? 'fewer' : 'more1'}"/>` : '')).join('')
    + `<path d="M0 ${BASE}H${W}" class="floor"/><path d="M${W / 2} ${BASE}v9" class="floor"/><text x="0" y="174">Half as many</text><text x="${W / 2}" y="174" text-anchor="middle">No change</text><text x="${W}" y="174" text-anchor="end">Half again as many</text>`
    + `<path d="M${x(mid).toFixed(1)} ${BASE}V-6" class="mid1"/>${mine ? '' : `<text x="${(x(mid) + 9).toFixed(1)}" y="0">The middle one: ${says(mid)}</text>`}`
    + (mine ? `<path d="M${at!.toFixed(1)} ${BASE}V-10" class="own1"/><circle cx="${at!.toFixed(1)}" cy="${BASE}" r="7" class="own2"/><text x="${at!.toFixed(1)}" y="-18" text-anchor="${side(at!)}" class="own3">${esc(mine.name)}: ${says(mine.change)}</text>` : '') + '</svg>';
}

/** One dot for each, in rows of the same length, so the two can be compared by eye. */
export function dots(n: number, across: number, own: boolean): string {
  const rows = Math.ceil(n / across), id = own ? 'o' : 'k';
  return `<svg class="${own ? 'own4' : 'like4'}" viewBox="0 0 ${across * 10} ${rows * 10}" style="--across:${across}" aria-hidden="true"><defs><pattern id="dot-${id}" width="10" height="10" patternUnits="userSpaceOnUse"><circle cx="4.4" cy="4.4" r="3.9"/></pattern></defs>${n > across ? `<rect width="${across * 10}" height="${Math.floor(n / across) * 10}" fill="url(#dot-${id})"/>` : ''}${n % across ? `<rect y="${Math.floor(n / across) * 10}" width="${(n % across) * 10}" height="10" fill="url(#dot-${id})"/>` : ''}</svg>`;
}
export function pair(a: { n: number; name: string }, b?: { n: number; name: string }): string {
  const across = Math.min(25, Math.max(7, Math.ceil(Math.sqrt(Math.max(a.n, b?.n ?? 0) * 1.15))));
  return [a, b].flatMap((c, i) => (c ? [`<div>${dots(c.n, across, i === 0)}<p><b>${c.n.toLocaleString('en-US')}</b>${esc(c.name)}</p></div>`] : [])).join('');
}
/** "**51** in Franklin County." and the rest, from the sentence the answer page has. */
export function counted(name: string, say: string, n: number): { heavy: Part[]; rest: string } {
  const only = /list: (.+?)\.(?: |$)/.exec(say.replaceAll('**', ''))?.[1];
  return { heavy: [{ text: n.toLocaleString('en-US'), n: true }, { text: ` in ${name}.` }], rest: `${only ? `${only}. ` : ''}${sayParts(say).more}`.trim() };
}
