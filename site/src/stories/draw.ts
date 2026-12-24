/* Draws one slide at rest. scripts/story.ts moves the pieces, and finds them by class and by key. */
import { site } from '../../site.config.ts';
import { drawn } from '../answers.ts';
import type { Point } from '../charts/index.ts';
import type { Answer, Figure } from '../data.ts';
import { short } from '../lib/format.ts';
import { besley } from '../lib/lettering.ts';
import { fill } from '../lib/text.ts';
import { Board, bold, EDGE, FLOOR, H, INKS, loud, quiet, ROOM, text, TOP, W, type Use } from './board.ts';
import type { Row, Slide, SlideOf, Story } from './types.ts';

/** The height of the scale's largest amount. A level and a shortfall in one story share it. */
export const TALL = 1130;
/** Zero on the last slide, near the top. Everything under it is the gap. */
const HIGH = 150;

/* A question is set light and its answer heavy, as on every page. */
const headRuns = (head: string) => (head.match(/[^?.!]+(?:[?.!]+(?=\s|$)|[?.!]+(?=\S)[^?.!]*)*\s*/g) ?? [head]).map((t) => t.trim()).reduce<{ text: string; ask: boolean }[]>((runs, t) => {
  const ask = t.endsWith('?'), last = runs.at(-1);
  if (last && last.ask === ask) last.text += ` ${t}`; else runs.push({ text: t, ask });
  return runs;
}, []);
/** "$6.3 billion" as the part to set large and the word that follows it. */
const split = (display: string) => { const [big, ...rest] = display.split(' '); return { big, rest: rest.join(' ') }; };
const values = (a: Answer, id: string): Point[] => drawn(a, id).series[0].points;
/** Billions to one decimal, so that amounts a reader adds up are all rounded alike. */
const tenths = (v: number) => Math.round(v / 1e8);

/** The bars a slide compares, from the shortest. */
export const compared = (s: SlideOf<'bars'>, points: Point[]) => points.filter((p) => p.label === s.against || s.mark.includes(p.label)).sort((p, q) => p.value - q.value);

/** The order guesses are offered in. It turns on the question's own words, so the answer isn't always first. */
export const mixed = <T>(items: T[], seed: string, right: number): T[] => {
  const turn = [...seed].reduce((n, c) => (n * 31 + c.charCodeAt(0)) >>> 0, 7) % items.length, all = [...items.slice(turn), ...items.slice(0, turn)];
  return all[0] === items[right] ? [...all.slice(1), all[0]] : all;
};

class Drawing {
  a: Answer; story: Story; i: number; b: Board;
  constructor(a: Answer, story: Story, i: number, use: Use) {
    const slide = story.slides[i];
    this.a = a; this.story = story; this.i = i;
    this.b = new Board(INKS[slide.show === 'answer' ? 'blue' : slide.ground], use, `${a.slug}, slide ${i + 1}`);
  }
  get ink() { return this.b.inks; }
  say(t: string) { return fill(t, this.a.figures); }
  f(key: string): Figure { return this.a.figures[key]; }

  /** Returns where the next thing can start, with air under the last line. */
  head(words: string, height: number, { from = 122, to = 72, top = TOP } = {}) {
    const { lines, size } = this.b.fit(headRuns(this.say(words)).map((r) => ({ text: r.text, style: (s: number) => (r.ask ? quiet : loud)(s, this.ink.text) })), { from, to, height, leading: 1.04 });
    return this.b.block(lines, EDGE, top, 1.04, { at: 0.05 }) + size * 0.2;
  }
  para(t: string | undefined, top: number, { size = 49, color = this.ink.text, at = 0.9, bottom = FLOOR - 34, width = ROOM } = {}) {
    if (!t) return top;
    const lines = this.b.words(this.say(t), text(size, color), width), end = top + lines.length * size * 1.34;
    if (end > bottom + size * 0.35) this.b.fail(`"${this.say(t)}" is too long for its place. Use fewer words.`);
    return this.b.block(lines, EDGE, top, 1.34, { at, step: 0.05 });
  }
  small(t: string, top: number, { at = 0.4, color = this.ink.soft, width = ROOM, x = EDGE, size = 42 } = {}) { return this.b.block(this.b.words(this.say(t), bold(size, color), width), x, top, 1.22, { at }); }
  /** A number as tall as the space allows, and the words that finish it. */
  giant(display: string, label: string, top: number, { size = 400, color = this.ink.text, soft = color, at = 0.35 }: { size?: number; color?: string; soft?: string; at?: number } = {}) {
    const { big, rest } = split(display), b = this.b;
    let s = size; while (b.wide(big, loud(s, color)) > ROOM) s -= 4;
    b.line(b.one(big, loud(s, color)), EDGE - s * 0.03, top + s * 0.76, { at });
    const { lines, size: under } = b.fit([{ text: [rest, this.say(label)].filter(Boolean).join(' '), style: (n) => loud(n, soft) }], { from: 92, to: 56, height: 250, leading: 1.06 });
    return b.block(lines, EDGE, top + s * 0.76 + 44, 1.06, { at: at + 0.15 }) + under * 0.2;
  }
  foot() {
    const { b, ink } = this, y = 1796, s = 54 / 22;
    b.add(`<g transform="translate(${(EDGE - 3 * s).toFixed(2)} ${(y - 5 * s).toFixed(2)}) scale(${s.toFixed(4)})"><path fill="${ink.blue}" d="M3 5h11v22H3z"/><path fill="${ink.text}" d="M15.5 5h5v22h-5zM22 5h3v22h-3zM26.5 5h1.5v22h-1.5z"/></g>`);
    b.line(b.words(site.name, { font: besley[900], size: 56, color: ink.text, tracking: -0.035 })[0], EDGE + 78, y + 46);
    const lines = b.words(`Source: ${this.story.source}`, text(36, ink.soft), 560);
    if (lines.length > 2) b.fail('the source line of the story is too long. Use fewer words.');
    b.add('<g class="source">'); b.block(lines, W - EDGE, y + (lines.length > 1 ? -16 : 12), 1.2, { end: true }); b.add('</g>');
  }

  draw(use: Use): string {
    const { b, a } = this, slide = this.story.slides[this.i], asks = use === 'play' && !!slide.ask;
    if (slide.show === 'answer') return this.answer(slide);
    if (slide.show !== 'cover') { const lines = b.words(a.question, text(40, this.ink.soft)); if (lines.length > 2) b.fail('the question is too long for the top of a slide.'); b.block(lines, EDGE, lines.length > 1 ? 88 : 124, 1.16); }
    this.foot();
    if (asks) { b.layer('ask', () => this.ask(slide)); b.add('<g class="shown">'); }
    switch (slide.show) {
      case 'cover': this.cover(slide); break;
      case 'level': this.level(slide); break;
      case 'columns': this.columns(slide); break;
      case 'steps': this.steps(slide); break;
      case 'bars': this.bars(slide); break;
      case 'dollar': this.dollar(slide); break;
      case 'count': this.count(slide); break;
      case 'short': this.short(slide); break;
    }
    if (asks) b.add('</g>');
    return b.svg();
  }

  cover(slide: SlideOf<'cover'>) {
    const { b, ink } = this, chart = drawn(this.a, slide.chart), points = chart.series[0].points, all = points.map((p) => p.value), high = Math.max(...all), low = Math.min(0, ...all);
    const first = chart.forecast ? points.findIndex((p) => p.label === chart.forecast!.from) : points.length, last = points.length - 1, wide = W / points.length;
    this.head(slide.head, 720, { from: 188, to: 96, top: 132 });
    const from = 1010, to = FLOOR - 60 - (low < 0 ? 0 : 60), unit = (to - from) / (high - low), zero = from + high * unit;
    points.forEach((p, k) => {
      const h = Math.abs(p.value) * unit, at = 0.4 + k * 0.09, x = k * wide + (k ? 4 : 0), end = k === last;
      b.rect(x, p.value < 0 ? zero : zero - h, wide - (k ? 4 : 0) - (end ? 0 : 4), h, end ? ink.blue : k >= first ? ink.low : ink.mid, { at, from: p.value < 0 ? 'top' : 'bottom', key: p.label });
      if (p.value === high || (end && k !== all.indexOf(high))) {
        const value = short(p.value, chart.unit), size = end ? 100 : 76, look = loud(size, end ? ink.blue : ink.text), w = b.wide(value, look);
        if (end && p.value < 0) b.line(b.one(value, look), x - 24, zero + 24 + size * 0.76, { at: at + 0.4, end: true });
        else b.line(b.one(value, look), Math.max(20, Math.min(W - 20 - w, x + wide / 2 - w / 2)), zero - h - 22, { at: at + 0.4 });
      }
      if (k === 0 || p.value === high || end) { const w = b.wide(p.label, bold(34, ink.text)); b.line(b.one(p.label, bold(34, k === last && p.value < 0 ? ink.text : ink.onMid)), Math.max(8, Math.min(W - 8 - w, x + (wide - 8) / 2 - w / 2)), k === last && p.value < 0 ? zero - 18 : zero - 18, { at: at + 0.3 }); }
    });
    b.band(zero - 3, 6, ink.text);
    this.small(slide.label, zero + 26, { at: 1.4, width: low < 0 ? W - EDGE - wide - 400 : ROOM, size: 36 });
  }

  level(slide: SlideOf<'level'>) {
    const { b, ink } = this, now = this.f(slide.figure), top = FLOOR - TALL;
    this.head(slide.head, top - TOP - 30);
    b.band(top, TALL, ink.mid, { at: 0.2, from: 'bottom', long: 1, key: 'level', lands: true });
    b.band(FLOOR - 3, 6, ink.text);
    let under = this.giant(now.display, slide.label, top + 80, { color: ink.onMid, at: 0.6, size: slide.line ? 340 : 400 }) + 26, bottom = FLOOR - 34;
    if (slide.line) {
      const was = this.f(slide.line.match(/\{(\w+)\}/)![1]), y = FLOOR - (was.value / now.value) * TALL;
      b.add(`<path class="up" style="--at:.9s" d="M-2600 ${y.toFixed(1)}H3700" stroke="${ink.onMid}" stroke-width="5" stroke-dasharray="4 14" fill="none"/>`);
      if (under > y - 6) b.fail('the number and its label reach down to the line. Use fewer words.');
      this.small(slide.line, y + 18, { color: ink.onMid, at: 1.1 }); under = y + 96;
    }
    this.para(slide.text, under, { color: ink.onMid, at: 1.2, bottom, size: 45 });
  }

  columns(slide: SlideOf<'columns'>) {
    const { b, ink } = this, chart = drawn(this.a, slide.chart), points = chart.series[0].points, all = points.map((p) => p.value), high = Math.max(0, ...all), low = Math.min(0, ...all), wide = W / points.length;
    const from = this.small(slide.label, this.para(slide.text, this.head(slide.head, 400), { at: 0.4 }) + 6) + 130, to = FLOOR - 84 - (low < 0 ? 92 : 0), unit = (to - from) / (high - low), zero = from + high * unit;
    if (to - from < 420) b.fail('the words leave no room for the chart. Use fewer.');
    points.forEach((p, k) => {
      const h = Math.abs(p.value) * unit, hot = slide.mark.includes(p.label), at = 0.6 + k * 0.13, x = k * wide, value = short(p.value, chart.unit);
      b.rect(x + (k ? 4 : 0), p.value < 0 ? zero : zero - h, wide - (k ? 4 : 0) - (k < points.length - 1 ? 4 : 0), h, hot ? ink.blue : ink.mid, { at, from: p.value < 0 ? 'top' : 'bottom', key: p.label });
      const year = bold(Math.min(40, wide * 0.36), hot ? ink.text : ink.soft);
      b.line(b.one(p.label, year), x + wide / 2 - b.wide(p.label, year) / 2, FLOOR - 26);
      if (p.value === Math.max(...all) || p.value === Math.min(...all)) {
        const look = loud(70, hot ? ink.blue : ink.text), w = b.wide(value, look);
        b.line(b.one(value, look), Math.min(W - 30 - w, Math.max(30, x + wide / 2 - w / 2)), p.value < 0 ? zero + h + 70 : zero - h - 22, { at: at + 0.35 });
      }
    });
    b.band(zero - 3, 6, ink.text);
    if (slide.note) {
      /* Beside the last run of marked columns, on the empty side of zero. */
      let start = points.length; while (start && slide.mark.includes(points[start - 1].label)) start--;
      const below = points[Math.min(start, points.length - 1)].value < 0, x = start * wide + 12, room = W - x - 30, lines = b.words(this.say(slide.note), bold(44, ink.blue), room), tall = lines.length * 44 * 1.18;
      if (start === points.length || tall > (below ? zero - from : to - zero) - 40) b.fail('there is no room for the Note beside the marked columns.');
      b.block(lines, x, below ? zero - tall - 22 : zero + 26, 1.18, { at: 0.6 + points.length * 0.13 + 0.2 });
    }
  }

  steps(slide: SlideOf<'steps'>) {
    const { b, ink } = this, rows = slide.rows.map((r) => ({ ...r, value: this.f(r.figure!).value })), under = this.head(slide.head, 420), say = (t: string, name: string) => b.layer(name, () => { this.para(t, under, { at: 0.5 }); });
    const lines = Math.max(...[slide.text ?? '', ...(slide.guesses ?? []).map((g) => g.reply)].map((t) => b.words(this.say(t), text(49, ink.text)).length));
    say(slide.text ?? '', 'said');
    if (b.use === 'play') slide.guesses?.forEach((g, k) => say(g.reply, `reply reply-${k}`));
    const from = under + lines * 66 + 116, to = FLOOR - 190, high = Math.max(...rows.map((r) => r.value)), unit = (to - from) / high, wide = W / rows.length;
    const large = high >= 1e9, told = (v: number) => (large ? `$${(tenths(v) / 10).toFixed(1)}B` : short(v, this.f(rows[0].figure!).unit));
    /* A reader who adds up rounded steps and misses by a little should hear why from us. */
    if (large && tenths(rows.at(-1)!.value) !== rows.slice(0, -1).reduce((n, r) => n + (r.sign === 'less' ? -1 : 1) * tenths(r.value), 0)) {
      const lines = b.words('Rounded, so adding them up is a little off', text(36, ink.soft), wide * 2 - 50);
      if (from + lines.length * 43 > to - rows.at(-1)!.value * unit - 100) b.fail('there is no room to say that the steps are rounded.');
      b.block(lines, W - wide * 2 + 18, from - 60, 1.18, { at: 0.5 + rows.length * 0.5 });
    }
    let level = 0;
    rows.forEach((r, k) => {
      const last = k === rows.length - 1, whole = !r.sign, at = 0.5 + k * 0.5, x = k * wide, down = r.sign === 'less', top = whole ? r.value : down ? level : level + r.value, h = r.value * unit, y = to - top * unit;
      b.rect(x + (k ? 5 : 0), y, wide - (k ? 5 : 0) - (last ? 0 : 5), h, last ? ink.mid : down ? ink.blue : whole ? ink.mid : ink.low, { at, from: down ? 'top' : 'bottom', long: 0.6, lands: down, key: r.words });
      level = whole ? r.value : level + (down ? -r.value : r.value);
      const value = (down ? '\u2212' : r.sign === 'plus' ? '+' : '') + told(r.value), look = loud(Math.min(70, (wide - 34) / (b.wide(value, loud(100, ink.text)) / 100)), down ? ink.blue : ink.text), w = b.wide(value, look);
      b.line(b.one(value, look), x + wide / 2 - w / 2, down ? y + h + 66 : y - 20, { at: at + 0.4 });
      b.block(b.words(r.words, bold(36, last || k === 0 ? ink.text : ink.soft), wide - 30), x + 18, to + 22, 1.16, { at: at + 0.2 });
    });
    b.band(to - 3, 6, ink.text);
  }

  bars(slide: SlideOf<'bars'>) {
    const { b, ink } = this, chart = drawn(this.a, slide.chart), against = chart.series[0].points.find((p) => p.label === slide.against)!, points = compared(slide, chart.series[0].points), most = points.at(-1)!.value;
    /* Two or three bars, each as thick as it can be. The words under them say what the bars leave out. */
    const lines = slide.text ? b.words(this.say(slide.text), text(49, ink.text)).length : 0, to = FLOOR - 40 - (lines ? lines * 66 + 30 : 0);
    const from = this.small(slide.label, this.head(slide.head, 420) + 4) + 50, each = (to - from) / points.length, thick = Math.min(270, each - 104), wide = (v: number) => (v / most) * (W - EDGE / 2), mark = wide(against.value);
    if (thick < 80) b.fail('too many bars for one slide.');
    points.forEach((p, k) => {
      const y = from + k * each + 72, hot = slide.mark.includes(p.label), at = 0.4 + k * 0.7, value = short(p.value, chart.unit), look = loud(thick * 0.72, ink.onMid);
      b.line(b.words(p.label, bold(46, ink.text))[0], EDGE, y - 22, { at });
      if (hot && p.value > against.value) {
        b.band(y, thick, ink.text, { at, from: 'left', long: 0.9, key: p.label }, wide(p.value));
        b.band(y, thick, ink.mid, { at, from: 'left', long: 0.55 }, mark);
        const lines = b.words(this.say(slide.rest), bold(42, ink.ground), wide(p.value) - mark - 56);
        b.block(lines, mark + 32, y + (thick - lines.length * 50) / 2, 1.19, { at: at + 1 });
      } else b.band(y, thick, p === against ? ink.mid : ink.low, { at, from: 'left', long: 0.6 }, wide(p.value));
      b.line(b.one(value, p === against || hot ? look : { ...look, color: ink.onLow }), EDGE, y + thick * 0.75, { at: at + 0.35 });
    });
    this.para(slide.text, to + 24, { at: 0.4 + points.length * 0.7 + 0.5 });
  }

  dollar(slide: SlideOf<'dollar'>) {
    const { b, ink } = this, from = this.small(slide.text ?? '', this.head(slide.head, 420) + 4) + 40, tall = FLOOR - from;
    const cents = slide.rows.map((r) => (r.figure ? this.f(r.figure).value : 0)), left = 100 - cents.reduce((n, c) => n + c, 0);
    const paints = [[ink.text, ink.ground], [ink.mid, ink.onMid], [ink.low, ink.onLow], [ink.low, ink.onLow]], last = [ink.rest, ink.text];
    let y = from;
    slide.rows.forEach((r, k) => {
      const value = r.figure ? cents[k] : left, h = (value / 100) * tall, [paint, on] = r.figure ? paints[k] : last, at = 0.5 + k * 0.2, number = `${Math.round(value)}\u00a2`, roomy = h > 330, big = roomy ? 230 : Math.min(130, h * 0.74), look = loud(big, on);
      b.add(`<g class="part" data-row="${k}">`); b.band(y, h - 6, paint, { at, from: 'top', lands: true }); b.add('</g>');
      if (roomy) {
        b.line(b.one(number, look), EDGE, y + 34 + big * 0.76, { at: at + 0.3 });
        b.block(b.words(this.say(r.words), bold(50, on), ROOM), EDGE, y + 34 + big * 0.76 + 34, 1.2, { at: at + 0.4 });
      } else {
        const lines = b.words(this.say(r.words), bold(Math.min(50, h * 0.44), on), ROOM - 330), size = lines[0][0].style.size;
        if (lines.length * size * 1.2 > h) b.fail(`"${r.words}" does not fit in its part of the dollar. Use fewer words.`);
        b.line(b.one(number, look), EDGE, y + (h - 6) / 2 + big * 0.35, { at: at + 0.3 });
        b.block(lines, EDGE + 330, y + (h - 6) / 2 - (lines.length * size * 1.2) / 2 + size * 0.1, 1.2, { at: at + 0.4 });
      }
      y += h;
    });
  }

  /** Where each square of a count goes: ten to a row, the short row on top, the last ones at the bottom left. */
  squares(total: number) {
    const rows = Math.ceil(total / 10), pitch = W / 10, top = 545;
    return Array.from({ length: total }, (_, n) => ({ x: (n % 10) * pitch + 4, y: top + (rows - 1 - Math.floor(n / 10)) * pitch, size: pitch - 8, bottom: top + rows * pitch }));
  }
  count(slide: SlideOf<'count'>) {
    const { b, ink } = this, left = Math.round(this.f(slide.figure).value), all = this.squares(Math.round(this.f(slide.of).value)), [lit, gone] = slide.key.split(' / ');
    this.head(slide.head, 320, { from: 150 });
    b.add('<g class="squares">');
    all.forEach((s, n) => b.add(`<rect x="${s.x}" y="${s.y}" width="${s.size}" height="${s.size}" fill="${n < left ? ink.blue : ink.rest}"${n < left ? ' data-key="left"' : ''}/>`));
    b.add('</g>');
    const y = all[0].bottom + 30, item = (color: string, words: string, x: number, at: number) => { b.add(`<g class="up" style="--at:${at}s"><rect x="${x}" y="${y}" width="40" height="40" fill="${color}"/></g>`); const lines = b.words(this.say(words), bold(38, ink.text), 460); if (lines.length > 1) b.fail(`"${words}" is too long for the key. Use fewer words.`); return b.line(lines[0], x + 56, y + 34, { at }); };
    item(ink.rest, gone, EDGE + 56 + item(ink.blue, lit, EDGE, 0.4) + 40, 0.4);
    this.para(slide.text, y + 72, { at: 0.6, size: 45 });
  }

  short(slide: SlideOf<'short'>) {
    const { b, ink } = this, now = this.f(slide.figure), unit = TALL / this.f(slide.of).value, h = now.value * unit, was = slide.line && this.f(slide.line.match(/\{(\w+)\}/)![1]), over = was ? was.value * unit : 0;
    const zero = this.head(slide.head, 330) + 100 + over;
    if (slide.line) {
      b.add(`<path class="up" style="--at:.6s" d="M-2600 ${(zero - over).toFixed(1)}H3700" stroke="${ink.soft}" stroke-width="4" stroke-dasharray="4 14" fill="none"/>`);
      b.rect(-2600, zero - over, 6280, over, ink.rest, { lands: true });
      this.small(slide.line, zero - over / 2 - 26);
    }
    b.line(b.one('Zero', bold(42, ink.text)), W - EDGE, zero - 22, { end: true });
    const big = loud(h * 0.98, ink.onBlue), { big: number, rest } = split(now.display);
    b.band(zero, h, ink.blue, { at: 0.9, from: 'top', long: 0.7, key: 'short' });
    b.band(zero - 3, 6, ink.text);
    b.line(b.one(number, big), EDGE - 8, zero + h / 2 + h * 0.35, { at: 1.4 });
    const label = b.fit([{ text: `${rest} ${this.say(slide.label)}`, style: (n) => loud(n, ink.text) }], { from: 130, to: 80, height: 160, leading: 1.06 });
    this.para(slide.text, b.block(label.lines, EDGE, zero + h + 44, 1.06, { at: 1.5 }) + 34, { at: 1.7 });
  }

  answer(slide: SlideOf<'answer'>): string {
    const { b, ink } = this;
    b.rect(-2600, HIGH, 6280, H - HIGH + 2600, ink.ground, { lands: true });
    b.rect(-2600, HIGH - 3, 6280, 6, INKS.ink.text);
    b.line(b.one('Zero', bold(42, INKS.ink.text)), W - EDGE, HIGH - 24, { end: true });
    const ask = b.fit([{ text: this.a.question, style: (n) => quiet(n, ink.text) }], { from: 80, to: 54, height: 260, leading: 1.08 });
    const y = b.block(ask.lines, EDGE, HIGH + 70, 1.08, { at: 0.5 }) + 46;
    const sentences = headRuns(this.say(slide.head)).flatMap((r) => r.text.split(/(?<=\.) /)), { lines } = b.fit(sentences.map((t) => ({ text: t, style: (n: number) => loud(n, ink.text) })), { from: 150, to: 84, height: 1390 - y, leading: 1.03 });
    b.block(lines, EDGE, y, 1.03, { at: 0.6, step: 0.09 });
    this.small(slide.label, 1410, { color: ink.soft, size: 46, at: 1.3 });
    this.foot();
    return b.svg(INKS.ink.ground);
  }

  /* ---------- before the answer shows ---------- */
  ask(slide: Slide) {
    /* What the reader needs to know comes first and small. The question is what stands out. */
    const { b, ink } = this, runs = headRuns(slide.ask!), question = runs.at(-1)!.text, given = runs.slice(0, -1).map((t) => t.text).join(' ');
    const start = given ? this.para(given, TOP - 4, { at: 0.05, size: 47 }) + 14 : TOP, under = this.head(question, (slide.show === 'count' ? 520 : 640) - start, { from: 116, to: 68, top: start });
    if (slide.show === 'count') {
      const all = this.squares(Math.round(this.f(slide.of).value));
      b.add('<g class="squares">'); all.forEach((s) => b.add(`<rect x="${s.x}" y="${s.y}" width="${s.size}" height="${s.size}" fill="${ink.mid}"/>`)); b.add('</g>');
      if (under > all.at(-1)!.y) b.fail('the question reaches the squares. Use fewer words.');
      b.block(b.words(this.say(slide.label), bold(42, ink.soft)), EDGE, all[0].bottom + 30, 1.2);
      b.line(b.one('Slide down to your guess', loud(70, ink.text)), EDGE, all[0].bottom + 165, { name: 'number' });
      return;
    }
    const rows = slide.show === 'steps' ? slide.guesses!.map((g) => g.words) : (slide as SlideOf<'dollar'>).rows.filter((r) => r.figure).map((r) => r.words);
    const order = this.order(slide), top = this.small('Tap your guess', under + 4, { at: 0.3 }) + 30, each = (FLOOR - top) / rows.length;
    order.forEach((row, k) => {
      const y = top + k * each, { lines, size } = b.fit([{ text: rows[row], style: (n) => loud(n, ink.text) }], { from: 88, to: 50, height: each - 60, leading: 1.08 });
      b.add(`<g class="pick" data-row="${row}">`);
      b.band(y, each - 8, ink.rest, { at: 0.3 + k * 0.1, from: 'left', long: 0.5, lands: slide.show === 'dollar' });
      b.block(lines, EDGE, y + (each - 8 - lines.length * size * 1.08) / 2, 1.08, { at: 0.45 + k * 0.1 });
      b.add('</g>');
    });
  }
  order(slide: Slide): number[] {
    const n = slide.show === 'steps' ? slide.guesses!.length : (slide as SlideOf<'dollar'>).rows.filter((r) => r.figure).length, right = slide.show === 'steps' ? slide.guesses!.findIndex((g) => g.right) : 0;
    return mixed([...Array(n).keys()], slide.ask!, right);
  }
}

export const drawSlide = (a: Answer, story: Story, i: number, use: Use): string => new Drawing(a, story, i, use).draw(use);

/** What the page's script needs to know to play a guess. */
export function askData(a: Answer, story: Story, i: number): string | undefined {
  const s = story.slides[i], order = () => new Drawing(a, story, i, 'still').order(s), say = (t: string) => fill(t, a.figures);
  if (s.show === 'count') return JSON.stringify({ kind: 'count', all: Math.round(a.figures[s.of].value), now: Math.round(a.figures[s.figure].value), unit: s.unit });
  if (s.show === 'steps' && s.guesses) return JSON.stringify({ kind: 'pick', order: order(), words: s.guesses.map((g) => say(g.words)), right: s.guesses.findIndex((g) => g.right), replies: s.guesses.map((g) => say(g.reply)) });
  if (s.show === 'dollar' && s.ask) return JSON.stringify({ kind: 'pick', order: order(), words: s.rows.filter((r) => r.figure).map((r) => say(r.words)), right: 0 });
  return undefined;
}

/** Everything a slide says, in order, for people who listen to it. */
export function slideWords(a: Answer, story: Story, i: number): string {
  const s = story.slides[i], f = a.figures, say = (t: string) => fill(t, f), out = [say(s.head)], row = (r: Row, words: string) => `${words}: ${say(r.words)}`;
  if (s.show === 'answer') out.unshift(a.question);
  if (s.show === 'level' || s.show === 'short') out.push(`${f[s.figure].display} ${say(s.label)}.`, ...(s.line ? [`It was ${say(s.line)}.`] : []));
  if (s.show === 'cover' || s.show === 'columns' || s.show === 'bars') { const c = drawn(a, s.chart); out.push(`${say(s.label)}${/[.:]$/.test(s.label) ? '' : ':'} ${(s.show === 'bars' ? compared(s, values(a, s.chart)) : values(a, s.chart)).map((p) => `${p.label}, ${short(p.value, c.unit)}`).join('; ')}.`); }
  if (s.show === 'columns' && s.note) out.push(`${say(s.note)}: ${s.mark.join(', ')}.`);
  if (s.show === 'steps') out.push(s.rows.map((r) => row(r, `${r.sign === 'less' ? 'minus ' : r.sign === 'plus' ? 'plus ' : ''}${f[r.figure!].display}`)).join('. ') + '.');
  if (s.show === 'dollar') { const rest = 100 - s.rows.reduce((n, r) => n + (r.figure ? f[r.figure].value : 0), 0); out.push(s.rows.map((r) => row(r, `${Math.round(r.figure ? f[r.figure].value : rest)} cents`)).join('. ') + '.'); }
  if (s.show === 'count') { const [lit, gone] = s.key.split(' / '); out.push(`${say(s.label)}. ${Math.round(f[s.figure].value)} ${say(lit)}, and ${Math.round(f[s.of].value) - Math.round(f[s.figure].value)} ${say(gone)}.`); }
  if (s.text) out.push(say(s.text));
  if (s.show === 'answer') out.push(`${say(s.label)}.`);
  return [...out, `Source: ${story.source}.`].join(' ');
}
