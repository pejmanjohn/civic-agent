/* The town at night. Each window is one question: lit when there is an answer, dark when nobody has brought the record. Nothing else in the
   picture has a window, so it can be counted. The rest is what we know of the place: more houses and towers where more people live, and
   water only where the Census Bureau's map has a lot of it. No Node, no Astro and no database, because the Worker draws it too. */
import type { Room } from './home.ts';

export interface House { id: Room; lit: number; /** The address of each thing that is missing. */ dark: string[] }
export interface Scene { houses: House[]; people: number; water: boolean; /** Off where the lights of the other towns are its stars. */ stars?: boolean; /** Any text. The same one always gives the same picture. */ seed: string }
/** `whole` is how many buildings the street has, when this is only a piece of it. On a phone a street of more than three comes in two pieces: beside each other they are
    one street, and on a very narrow phone the second stands under the first. */
const WIDE = { narrow: { width: 402, height: 142, k: 1 }, broad: { width: 1280, height: 236, k: 1.72 } };
export const pieces = <T>(all: T[]): T[][] => (all.length > 3 ? [all.slice(0, Math.ceil(all.length / 2)), all.slice(Math.ceil(all.length / 2))] : [all]);

const f = (n: number) => String(Math.round(n * 10) / 10);
/** Many shapes of one kind are one path. As an element each, the stars alone made the page of a small town twice as long. */
const r = Math.round, rough = (x: number, y: number, w: number, h: number) => `M${r(x)} ${r(y)}h${r(w)}v${r(h)}h${-r(w)}z`, peak = (x: number, y: number, w: number, h: number) => `M${r(x)} ${r(y)}l${r(w)} ${r(h)}h${-2 * r(w)}z`;
const flat = (x: number, y: number, w: number, h: number) => `M${f(x)} ${f(y)}h${f(w)}v${f(h)}h${f(-w)}z`, sharp = (points: [number, number][]) => `M${points.map(([x, y]) => `${f(x)} ${f(y)}`).join('L')}z`;
const box = (x: number, y: number, w: number, h: number, c: string) => `<path class="${c}" d="${flat(x, y, w, h)}"/>`;
const shape = (points: [number, number][], c: string) => `<path class="${c}" d="${sharp(points)}"/>`;
const line = (d: string) => `<path class="st-line" d="${d}"/>`;
const chance = (seed: string) => { let s = 7; for (const c of seed) s = (s * 31 + c.charCodeAt(0)) >>> 0; return () => (s = (s * 1664525 + 1013904223) >>> 0) / 2 ** 32; };
/** From a handful of people to a big city. */
const size = (people: number) => [150, 1500, 12_000, 60_000, 300_000].filter((n) => people >= n).length;

export function street({ houses, people, water, seed, stars: own = true }: Scene, as: keyof typeof WIDE, whole = houses.length): string {
  const { height, k } = WIDE[as], width = as === 'narrow' ? Math.round((WIDE.narrow.width / whole) * houses.length) : WIDE[as].width, any = chance(seed), many = size(people), wide = width / k / 402, ground = height - (water ? 25 : 9) * k, slot = width / houses.length;
  const W = 5.4 * k, H = 7 * k, X = 8.3 * k, Y = 10.2 * k, far: string[] = [], near: string[] = [], trees: string[] = [], main: string[] = [], links: string[] = [], below: string[] = [];
  const all = houses.reduce((n, h) => n + h.lit + h.dark.length, 0), dark = houses.reduce((n, h) => n + h.dark.length, 0) / Math.max(1, all);
  /* The darker the town, the more stars. A star is a line without a length, with a round end: bright ones and faint ones. */
  const glow = `st-${as}-${houses[0]?.id}`, top = as === 'broad' ? 34 : 4, sky: [string, string] = ['', ''];
  for (let i = 0, n = Math.round((22 + 150 * dark) * wide); i < n; i++) sky[any() > 0.4 ? 1 : 0] += `M${Math.round(any() * width)} ${Math.round(top + any() ** 1.4 * (ground - 34 * k - top))}h0`;
  const stars = `<path stroke-width="${f(1.7 * Math.min(k, 1.4))}" opacity=".85" d="${sky[0]}"/><path stroke-width="${f(1.2 * Math.min(k, 1.4))}" opacity=".5" d="${sky[1]}"/>`;
  for (let i = 0, n = Math.round([0, 0, 0, 0, 9, 22][many]! * wide); i < n; i++) { const w = (9 + any() * 11) * k, h = ((many === 5 ? 34 : 26) + any() * (many === 5 ? 74 : 40)) * k, x = ((i + any()) / n) * width - w / 2; far.push(rough(x, ground - h, w, h + k)); if (any() > 0.6) far.push(rough(x + w * 0.42, ground - h - 7 * k, 1.4 * k, 7 * k + 1)); }
  for (let i = 0, n = Math.round([0, 3, 7, 12, 13, 10][many]! * wide); i < n; i++) { const w = (11 + any() * 6) * k, h = (9 + any() * 6) * k, x = ((i + any() * 0.9) / n) * width - w / 2; near.push(rough(x, ground - h, w, h + k), peak(x + w / 2, ground - h - 7 * k, w / 2 + 1.5 * k, 7 * k + 1)); }
  for (let i = 0, n = Math.round([13, 11, 9, 7, 3, 1][many]! * wide); i < n; i++) { const x = ((i + any()) / n) * width, h = (15 + any() * 11) * k; trees.push(peak(x, ground - h, h * 0.27, h + k)); }
  houses.forEach(({ id, lit, dark: gone }, i) => {
    const windows: (string | null)[] = [...Array<null>(lit).fill(null), ...gone];
    for (let j = windows.length - 1; j > 0; j--) { const m = Math.floor(any() * (j + 1)); [windows[j], windows[m]] = [windows[m]!, windows[j]!]; }
    const n = windows.length, cols = Math.max(id === 'water' ? 2 : 3, Math.min(id === 'people' ? 5 : 7, Math.ceil(Math.sqrt(n * (id === 'people' ? 1.1 : 2.2))))), rows = Math.max(1, Math.ceil(n / cols)), foot = id === 'water' ? 0 : 10 * k;
    const w = cols * X - (X - W) + 9 * k, h = rows * Y - (Y - H) + 7 * k + foot, cx = slot * (i + 0.5), x = cx - w / 2, legs = id === 'water' ? 30 * k : 0, y = ground - h - legs, g: string[] = [box(x, y, w, h, 'st-wall')];
    const roof = (over: number, tall: number) => shape([[x - over * k, y + 0.4], [cx, y - tall * k], [x + w + over * k, y + 0.4]], 'st-roof'), flat = box(x - 2 * k, y - 2.6 * k, w + 4 * k, 3 * k, 'st-roof'), door = (dx: number, dw: number) => box(cx + dx * k - (dw * k) / 2, ground - 8.5 * k, dw * k, 8.5 * k, 'st-door');
    if (id === 'taxes') g.push(box(x + w * 0.72, y - 15 * k, 4 * k, 14 * k, 'st-roof'), roof(3, 16), door(0, 6));
    if (id === 'hall') g.push(box(cx - 5.5 * k, y - 20 * k, 11 * k, 12 * k, 'st-wall'), `<path class="st-roof" d="M${f(cx - 7 * k)} ${f(y - 19.6 * k)}a${f(7 * k)} ${f(7.4 * k)} 0 0 1 ${f(14 * k)} 0z"/>`, line(`M${f(cx)} ${f(y - 27 * k)}v${f(-9 * k)}`), `<path class="st-flag" d="M${f(cx)} ${f(y - 36 * k)}l${f(7 * k)} ${f(2 * k)}l${f(-7 * k)} ${f(2.2 * k)}z"/>`, roof(3, 10), ...Array.from({ length: 6 }, (_, c) => box(x + 3 * k + (c * (w - 8 * k)) / 5, ground - 8.5 * k, 2 * k, 8.5 * k, 'st-roof')));
    if (id === 'police') g.push(box(x + w * 0.62, y - 13 * k, 7.5 * k, 12 * k, 'st-wall'), box(x + w * 0.62 - k, y - 14.5 * k, 9.5 * k, 2 * k, 'st-roof'), flat, door(-w / k / 4, (w / k) * 0.36), door(w / k / 4, (w / k) * 0.36));
    if (id === 'schools') g.push(box(cx - 4.5 * k, y - 13 * k, 9 * k, 13 * k, 'st-wall'), shape([[cx - 6.5 * k, y - 12.6 * k], [cx, y - 21 * k], [cx + 6.5 * k, y - 12.6 * k]], 'st-roof'), `<path class="st-flag" d="M${f(cx - 2.4 * k)} ${f(y - 4.4 * k)}q${f(0.8 * k)} ${f(-1.2 * k)} ${f(0.8 * k)} ${f(-3 * k)}a${f(1.6 * k)} ${f(1.7 * k)} 0 0 1 ${f(3.2 * k)} 0q0 ${f(1.8 * k)} ${f(0.8 * k)} ${f(3 * k)}z"/>`, flat, door(0, 8));
    if (id === 'people') g.push(box(x + 3 * k, y - 7 * k, 7 * k, 5 * k, 'st-roof'), line(`M${f(x + w - 5 * k)} ${f(y - 2 * k)}v${f(-10 * k)}m${f(-2.6 * k)} ${f(2 * k)}h${f(5.2 * k)}`), flat, door(0, 6));
    if (id === 'water') { const b = y + h, far = w * 0.42; g.unshift(line(`M${f(cx - far * 0.8)} ${f(b)}L${f(cx - far)} ${f(ground)}M${f(cx + far * 0.8)} ${f(b)}L${f(cx + far)} ${f(ground)}M${f(cx)} ${f(b)}V${f(ground)}M${f(cx - far * 0.9)} ${f(b + legs / 2)}h${f(far * 1.8)}`)); g.push(roof(2, 9)); }
    const at = (j: number): [number, number] => { const row = Math.floor(j / cols), left = Math.min(cols, n - row * cols); return [cx - (left * X - (X - W)) / 2 + (j % cols) * X, y + 4 * k + row * Y]; };
    const on: string[] = [], off: string[] = [];
    windows.forEach((gap, j) => { const [a, b] = at(j), pane = `M${f(a)} ${f(b)}h${f(W)}v${f(H)}h${f(-W)}z`; if (gap === null) on.push(pane); else { off.push(pane); links.push(`<a href="#no-${gap}" tabindex="-1"><path d="M${f(a - 1.4 * k)} ${f(b - 1.6 * k)}h${f(X)}v${f(Y)}h${f(-X)}z"/></a>`); } });
    if (on.length) g.push(`<path class="st-lit" d="${on.join('')}"/>`); if (off.length) g.push(`<path class="st-dim" d="${off.join('')}"/>`);
    if (lit) main.push(`<ellipse cx="${f(cx)}" cy="${f(y + h * 0.55)}" rx="${f(w * 0.95)}" ry="${f(h * 0.8 + 8 * k)}" fill="url(#${glow})" opacity="${f(Math.min(1, 0.4 + lit / 20))}"/>`);
    main.push(`<g data-house="${id}">${g.join('')}</g>`);
    if (lit && water) for (let s = 0; s < 4; s++) { const l = w * (0.74 - s * 0.15) * (0.7 + any() * 0.5); below.push(`<path class="st-glint" opacity="${f(0.55 - s * 0.12)}" d="M${f(cx - l / 2 + (any() - 0.5) * 5 * k)} ${f(ground + (5 + s * 4.6) * k)}h${f(l)}"/>`); }
    else if (lit) below.push(`<ellipse class="st-pool" cx="${f(cx)}" cy="${f(ground + 2.4 * k)}" rx="${f(w * 0.62)}" ry="${f(2.4 * k)}"/>`);
  });
  return `<svg class="street st-${as}" viewBox="0 0 ${width} ${height}" aria-hidden="true"><defs><radialGradient id="${glow}"><stop offset="0" stop-color="#ffe29a" stop-opacity=".36"/><stop offset=".55" stop-color="#ffe29a" stop-opacity=".1"/><stop offset="1" stop-color="#ffe29a" stop-opacity="0"/></radialGradient></defs>${own ? `<g class="st-stars">${stars}</g>` : ''}<path class="st-far" d="${far.join('')}"/><path class="st-near" d="${near.join('')}"/><path class="st-tree" d="${trees.join('')}"/>${main.join('')}<path class="${water ? 'st-sea' : 'st-road'}" d="M0 ${f(ground)}h${width}V${height}H0z"/>${below.join('')}<g class="st-gone">${links.join('')}</g></svg>`;
}
