/* The sheet a slide is drawn on: 1080 by 1920, the shape of a phone screen. It refuses words that run off
   the sheet or into other words, so a slide that builds is a slide that reads. */
import { esc } from '../charts/base.ts';
import { balance, besley, franklin, wide, wrap, type Font, type Style, type Word } from '../lib/lettering.ts';
import type { Ground } from './types.ts';

export const W = 1080, H = 1920, EDGE = 84, ROOM = W - EDGE * 2;
/** Where words start, and zero on every slide that has it at the bottom. The name and the source go under it. */
export const TOP = 140, FLOOR = 1740;
/** Bands of color run this far past the sheet, to the edges of any screen. */
const BLEED = 2600;

export interface Inks { ground: string; text: string; soft: string; blue: string; onBlue: string; mid: string; onMid: string; low: string; onLow: string; rest: string }
export const INKS: Record<Ground | 'blue', Inks> = {
  paper: { ground: '#dfe9da', text: '#10231a', soft: '#3d5347', blue: '#1f35d6', onBlue: '#ffffff', mid: '#4f6f5a', onMid: '#ffffff', low: '#8fae97', onLow: '#10231a', rest: '#c3d3c0' },
  ink: { ground: '#10231a', text: '#e4eedf', soft: '#b1c7b7', blue: '#8092ff', onBlue: '#0b1610', mid: '#6c9d82', onMid: '#0b1610', low: '#48685a', onLow: '#ffffff', rest: '#254537' },
  blue: { ground: '#1f35d6', text: '#ffffff', soft: '#dbe0ff', blue: '#ffffff', onBlue: '#1f35d6', mid: '#ffffff', onMid: '#1f35d6', low: '#4458e0', onLow: '#ffffff', rest: '#4458e0' },
};

const NAMES = new Map<Font, string>([[besley[400], 'b4'], [besley[800], 'b8'], [besley[900], 'b9'], [franklin[500], 'f5'], [franklin[700], 'f7']]);
export const quiet = (size: number, color: string): Style => ({ font: besley[400], size, color, tracking: -0.024 });
export const loud = (size: number, color: string): Style => ({ font: besley[800], size, color, tracking: -0.024 });
export const text = (size: number, color: string): Style => ({ font: franklin[500], size, color });
export const bold = (size: number, color: string): Style => ({ font: franklin[700], size, color });

/** What a slide is drawn for. `play` moves. `still` and `question` are for the small copies on a page. A question is a
    slide before its answer shows. */
export type Use = 'play' | 'still' | 'question';
interface Box { left: number; right: number; top: number; bottom: number; words: string }

/** How a block arrives. `at` is when, in seconds. `key` names it, so the next slide can carry it on. `lands` marks the
    block that something from the slide before turns into. */
interface Move { at?: number; from?: 'bottom' | 'top' | 'left'; long?: number; key?: string; lands?: boolean; name?: string }

export class Board {
  inks: Inks; use: Use;
  private boxes: Box[] = [];
  private out: string[] = [];
  private name: string;
  constructor(inks: Inks, use: Use, name: string) { this.inks = inks; this.use = use; this.name = name; }

  add(svg: string) { this.out.push(svg); }
  fail(why: string): never { throw new Error(`${this.name}: ${why}`); }

  /** A block across the whole sheet runs past its sides, so the color reaches the edges of any screen. */
  band(y: number, h: number, fill: string, move: Move = {}, to = W) { this.rect(-BLEED, y, BLEED + to + (to === W ? BLEED : 0), h, fill, move, 0); }

  rect(x: number, y: number, w: number, h: number, fill: string, move: Move = {}, left = x) {
    const n = (v: number) => +v.toFixed(1), edge = move.from === 'top' ? y : move.from === 'left' ? left : y + h, still = this.use !== 'play';
    const moves = move.from && !still ? ` style="--at:${move.at ?? 0}s;--edge:${n(edge)}px${move.long ? `;--long:${move.long}s` : ''}"` : '';
    const names = [move.name, moves && (move.from === 'left' ? 'across' : 'grow'), move.lands && !still && 'lands'].filter(Boolean).join(' ');
    this.add(`<rect x="${n(x)}" y="${n(y)}" width="${n(w)}" height="${n(h)}" fill="${fill}"${names ? ` class="${names}"` : ''}${move.key && !still ? ` data-key="${esc(move.key)}"` : ''}${moves}/>`);
  }

  /** One line of words. Returns its width. */
  line(words: Word[], x: number, y: number, { at, end = false, name = '' }: { at?: number; end?: boolean; name?: string } = {}): number {
    const width = words.reduce((n, w) => n + w.space + w.width, 0), left = end ? x - width : x;
    this.claim({ left, right: left + width, top: y - Math.max(...words.map((w) => w.style.size)) * 0.7, bottom: y, words: words.map((w) => (w.space ? ' ' : '') + w.text).join('') });
    const runs: { style: Style; text: string }[] = [];
    for (const w of words) { const last = runs.at(-1), t = (w.space ? ' ' : '') + w.text; if (last?.style === w.style) last.text += t; else runs.push({ style: w.style, text: t }); }
    const look = (r: Style, more = '') => `class="${NAMES.get(r.font)}${more}" fill="${r.color}" font-size="${+r.size.toFixed(1)}"${r.tracking ? ` letter-spacing="${(r.tracking * r.size).toFixed(2)}"` : ''}`;
    const inside = runs.length === 1 ? esc(runs[0].text) : runs.map((r) => `<tspan ${look(r.style)}>${esc(r.text)}</tspan>`).join('');
    const svg = `<text x="${+(end ? x : left).toFixed(1)}" y="${+y.toFixed(1)}"${end ? ' text-anchor="end"' : ''} xml:space="preserve" ${look(words[0].style, name && ` ${name}`)}>${inside}</text>`;
    this.add(at === undefined || this.use !== 'play' ? svg : `<g class="up" style="--at:${at.toFixed(2)}s">${svg}</g>`);
    return width;
  }

  /** Lines of words, from the top edge of the first. Returns the bottom of the last. */
  block(lines: Word[][], x: number, top: number, leading: number, { at, step = 0.07, end = false }: { at?: number; step?: number; end?: boolean } = {}): number {
    let y = top;
    lines.forEach((words, i) => { const size = Math.max(...words.map((w) => w.style.size)); this.line(words, x, y + size * 0.86, { at: at === undefined ? undefined : at + i * step, end }); y += size * leading; });
    return y;
  }

  /** One word or number that must not break. */
  one(value: string, style: Style): Word[] { return [{ text: value, style, width: wide(value, style), space: 0 }]; }

  /** Words set as large as they can be in this much room, on lines of about the same length. */
  fit(runs: { text: string; style: (size: number) => Style }[], { from, to, height, leading, width = ROOM }: { from: number; to: number; height: number; leading: number; width?: number }): { lines: Word[][]; size: number } {
    for (let size = from; size >= to; size -= 2) {
      const lines = runs.flatMap((r) => balance([{ text: r.text, style: r.style(size) }], width));
      const fits = lines.every((l) => l.reduce((n, w) => n + w.space + w.width, 0) <= width + 1);
      if (fits && lines.length * size * leading <= height) return { lines, size };
    }
    return this.fail(`"${runs.map((r) => r.text).join(' ')}" is too long for its place. Use fewer words.`);
  }

  words(value: string, style: Style, width = ROOM): Word[][] { return wrap([[{ text: value, style }]], width); }
  wide = wide;

  /** A state of the slide, or a choice of words. What is in one may stand where another does. */
  layer(name: string, draw: () => void) {
    const kept = this.boxes; this.boxes = [...kept];
    this.add(`<g class="${name}">`); draw(); this.add('</g>');
    this.boxes = kept;
  }

  /** Takes the room a line needs, from the height of its capitals to the line it stands on. */
  private claim(box: Box) {
    if (box.left < 6 || box.right > W - 6 || box.top < 60 || box.bottom > H - 40) this.fail(`"${box.words}" runs off the slide.`);
    const hit = this.boxes.find((b) => box.left < b.right - 2 && b.left < box.right - 2 && box.top < b.bottom - 1 && b.top < box.bottom - 1);
    if (hit) this.fail(`"${box.words}" runs into "${hit.words}".`);
    this.boxes.push(box);
  }

  svg(ground = this.inks.ground): string {
    return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${W} ${H}" class="sheet" aria-hidden="true"><rect class="ground" x="${-BLEED}" y="${-BLEED}" width="${W + BLEED * 2}" height="${H + BLEED * 2}" fill="${ground}"/>${this.out.join('')}</svg>`;
  }
}
