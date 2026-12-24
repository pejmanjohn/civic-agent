/* The sheet a slide is drawn on: 1080 by 1920, the shape of a phone screen. It refuses words that run off
   the sheet or into other words, so a slide that builds is a slide that reads. */
import { esc } from '../charts/base.ts';
import { balance, besley, franklin, shape, wide, wrap, type Font, type Style, type Word } from '../lib/lettering.ts';
import type { Ground } from './types.ts';

export const W = 1080, H = 1920, EDGE = 84, ROOM = W - EDGE * 2;
const BLEED = 600;
/** Zero, on every slide that has one at the bottom. The name and the source go under it. */
export const FLOOR = 1740;

export interface Inks { ground: string; text: string; soft: string; blue: string; mid: string; onMid: string; rest: string; line: string; onBlue: string }
export const INKS: Record<Ground, Inks> = {
  paper: { ground: '#dfe9da', text: '#10231a', soft: '#3d5347', blue: '#1f35d6', mid: '#5c7c67', onMid: '#ffffff', rest: '#c3d3c0', line: '#9db59e', onBlue: '#ffffff' },
  ink: { ground: '#10231a', text: '#e4eedf', soft: '#b1c7b7', blue: '#8092ff', mid: '#6c9d82', onMid: '#0b1610', rest: '#2e5141', line: '#48685a', onBlue: '#0b1610' },
  blue: { ground: '#1f35d6', text: '#ffffff', soft: '#dbe0ff', blue: '#ffffff', mid: '#ffffff', onMid: '#1f35d6', rest: '#4458e0', line: '#6d7dea', onBlue: '#1f35d6' },
};

const NAMES = new Map<Font, string>([[besley[400], 'b4'], [besley[800], 'b8'], [besley[900], 'b9'], [franklin[500], 'f5'], [franklin[700], 'f7']]);
export const quiet = (size: number, color: string): Style => ({ font: besley[400], size, color, tracking: -0.024 });
export const loud = (size: number, color: string): Style => ({ font: besley[800], size, color, tracking: -0.024 });
export const text = (size: number, color: string): Style => ({ font: franklin[500], size, color });
export const bold = (size: number, color: string): Style => ({ font: franklin[700], size, color });

/** What a slide is drawn for. `play` moves and has a working link. `still` is real text that does neither, for
    small copies on a page. `picture` turns letters into shapes, so the file needs no fonts. */
export type Use = 'play' | 'still' | 'picture';
interface Box { left: number; right: number; top: number; bottom: number; words: string }

/** How a piece arrives: words come up, blocks grow from an edge. `at` is when, in seconds. */
interface Move { at?: number; from?: 'bottom' | 'top' | 'left'; edge?: number; scale?: number; long?: number }

export class Board {
  inks: Inks; use: Use;
  private boxes: Box[] = [];
  private out: string[] = [];
  private name: string;
  constructor(inks: Inks, use: Use, name: string) { this.inks = inks; this.use = use; this.name = name; }

  add(svg: string) { this.out.push(svg); }

  /** A block across the whole sheet runs past its sides, so on a screen of another shape the color still reaches the edges. */
  band(y: number, h: number, fill: string, move?: Move, to = W) { this.rect(-BLEED, y, BLEED + to + (to === W ? BLEED : 0), h, fill, move && { ...move, edge: move.from === 'left' ? 0 : move.edge }); }

  rect(x: number, y: number, w: number, h: number, fill: string, move?: Move) {
    const n = (v: number) => +v.toFixed(1), box = `<rect x="${n(x)}" y="${n(y)}" width="${n(w)}" height="${n(h)}" fill="${fill}"`;
    if (this.use !== 'play' || !move) return this.add(`${box}/>`);
    const edge = move.edge ?? (move.from === 'top' ? y : move.from === 'left' ? x : y + h);
    this.add(`${box} class="${move.from === 'left' ? 'across' : 'grow'}" style="--at:${move.at ?? 0}s;--edge:${n(edge)}px${move.scale ? `;--was:${move.scale.toFixed(3)}` : ''}${move.long ? `;--long:${move.long}s` : ''}"/>`);
  }

  /** One line of words. Returns its width. */
  line(words: Word[], x: number, y: number, { at, end = false, count }: { at?: number; end?: boolean; count?: string } = {}): number {
    const width = words.reduce((n, w) => n + w.space + w.width, 0), left = end ? x - width : x;
    this.claim({ left, right: left + width, top: y - Math.max(...words.map((w) => w.style.size)) * 0.7, bottom: y, words: words.map((w) => (w.space ? ' ' : '') + w.text).join('') });
    if (this.use === 'picture') { let go = left; for (const w of words) { go += w.space; this.add(shape(w.text, go, y, w.style)); go += w.width; } return width; }
    const runs: { style: Style; text: string }[] = [];
    for (const w of words) { const last = runs.at(-1), t = (w.space ? ' ' : '') + w.text; if (last?.style === w.style) last.text += t; else runs.push({ style: w.style, text: t }); }
    const s = words[0].style, look = (r: Style) => `class="${NAMES.get(r.font)}${count ? ' count' : ''}" fill="${r.color}" font-size="${r.size}"${r.tracking ? ` letter-spacing="${(r.tracking * r.size).toFixed(2)}"` : ''}`;
    const body = runs.length === 1 ? esc(runs[0].text) : runs.map((r) => `<tspan ${look(r.style)}>${esc(r.text)}</tspan>`).join('');
    const svg = `<text x="${end ? x : left}" y="${+y.toFixed(1)}"${end ? ' text-anchor="end"' : ''} xml:space="preserve" ${look(s)}${count ? ` data-from="${esc(count)}"` : ''}>${body}</text>`;
    this.add(at === undefined || this.use !== 'play' ? svg : `<g class="up" style="--at:${at.toFixed(2)}s">${svg}</g>`);
    return width;
  }

  /** A state of the slide. Words in one state may stand where words of another do. */
  layer(name: string, draw: () => void) {
    const kept = this.boxes; this.boxes = [...kept];
    this.add(`<g class="${name}">`); draw(); this.add('</g>');
    this.boxes = kept;
  }

  /** Takes the room a line needs, from the height of its capitals to the line it stands on. */
  private claim(box: Box) {
    if (box.left < 8 || box.right > W - 8 || box.top < 90 || box.bottom > H - 40) throw new Error(`${this.name}: "${box.words}" runs off the slide.`);
    const hit = this.boxes.find((b) => box.left < b.right - 2 && b.left < box.right - 2 && box.top < b.bottom - 1 && b.top < box.bottom - 1);
    if (hit) throw new Error(`${this.name}: "${box.words}" runs into "${hit.words}".`);
    this.boxes.push(box);
  }

  /** Lines of words, from the top edge of the first. Returns the bottom of the last. */
  block(lines: Word[][], x: number, top: number, leading: number, { at, step = 0.07, end = false }: { at?: number; step?: number; end?: boolean } = {}): number {
    let y = top;
    lines.forEach((words, i) => { const size = Math.max(...words.map((w) => w.style.size)); this.line(words, x, y + size * 0.86, { at: at === undefined ? undefined : at + i * step, end }); y += size * leading; });
    return y;
  }

  /** Words set as large as they can be in this much room, on lines of about the same length. */
  fit(runs: { text: string; style: (size: number) => Style }[], { from, to, height, leading, width = ROOM }: { from: number; to: number; height: number; leading: number; width?: number }): { lines: Word[][]; size: number } {
    for (let size = from; size >= to; size -= 2) {
      const lines = runs.flatMap((r) => balance([{ text: r.text, style: r.style(size) }], width));
      const fits = lines.every((l) => l.reduce((n, w) => n + w.space + w.width, 0) <= width + 1);
      if (fits && lines.length * size * leading <= height) return { lines, size };
    }
    throw new Error(`${this.name}: "${runs.map((r) => r.text).join(' ')}" is too long for its slide. Use fewer words.`);
  }

  words(value: string, style: Style, width = ROOM): Word[][] { return wrap([[{ text: value, style }]], width); }
  wide = wide;

  svg(): string {
    const role = this.use === 'picture' ? ` width="${W}" height="${H}"` : ' aria-hidden="true"';
    return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${W} ${H}"${role}><rect width="${W}" height="${H}" fill="${this.inks.ground}"/>${this.out.join('')}</svg>`;
  }
}
