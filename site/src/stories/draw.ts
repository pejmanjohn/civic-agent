/* Draws one slide at rest. scripts/story.ts moves the pieces, and finds them by class and by key. */
import { site } from '../../site.config.ts';
import { drawn } from '../answers.ts';
import type { Chart, Point } from '../charts/index.ts';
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
/** The top of the two buttons on the last slide. The page puts them there. */
const SEND = 1545;

/* A question is set light and its answer heavy, as on every page. */
const headRuns = (head: string) => (head.match(/[^?.!]+(?:[?.!]+(?=\s|$)|[?.!]+(?=\S)[^?.!]*)*\s*/g) ?? [head]).map((t) => t.trim()).reduce<{ text: string; ask: boolean }[]>((runs, t) => {
  const ask = t.endsWith('?'), last = runs.at(-1);
  if (last && last.ask === ask) last.text += ` ${t}`; else runs.push({ text: t, ask });
  return runs;
}, []);
/** "$6.3 billion" as the part to set large and the word that follows it. */
const split = (display: string) => { const [big, ...rest] = display.split(' '); return { big, rest: rest.join(' ') }; };
/** A chart of the page, or one that only its story has. */
export const chartOf = (a: Answer, id: string): Chart => a.story?.charts?.[id] ?? drawn(a, id);
const values = (a: Answer, id: string): Point[] => chartOf(a, id).series[0].points;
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
    const { b } = this, slide = this.story.slides[this.i], asks = use !== 'still' && !!slide.ask;
    if (slide.show === 'answer') return this.answer(slide);
    this.foot();
    if (asks) b.layer('ask', () => this.ask(slide));
    if (use === 'question') return b.svg();
    if (asks) b.add('<g class="shown">');
    switch (slide.show) {
      case 'cover': this.cover(slide); break;
      case 'level': this.level(slide); break;
      case 'columns': this.columns(slide); break;
      case 'gap': this.gap(slide); break;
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
    const { b, ink } = this, chart = chartOf(this.a, slide.chart), points = chart.series[0].points, all = points.map((p) => p.value), high = Math.max(...all), low = Math.min(0, ...all);
    const first = chart.forecast ? points.findIndex((p) => p.label === chart.forecast!.from) : points.length, last = points.length - 1, wide = W / points.length;
    this.head(slide.head, 720, { from: 188, to: 96, top: 132 });
    const from = 1000, to = FLOOR - (low < 0 ? 136 : 150), unit = (to - from) / (high - low), zero = from + high * unit;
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
    b.band(zero - 3, 6, ink.text, { name: 'zero' });
    this.small(slide.label, FLOOR - 106, { at: 1.4, size: 42 });
  }

  level(slide: SlideOf<'level'>) {
    const { b, ink } = this, now = this.f(slide.figure), top = FLOOR - TALL;
    this.head(slide.head, top - TOP - 30);
    b.band(top, TALL, ink.mid, { at: 0.1, from: 'bottom', long: 0.8, key: 'level', lands: true });
    b.band(FLOOR - 3, 6, ink.text, { name: 'zero' });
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
    const { b, ink } = this, chart = chartOf(this.a, slide.chart), points = chart.series[0].points, all = points.map((p) => p.value), high = Math.max(0, ...all), low = Math.min(0, ...all), wide = W / points.length;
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

  /** What the state took in as columns, what it spent as a line, and blue where the line is above. Both start at zero. */
  gap(slide: SlideOf<'gap'>) {
    const { b, ink } = this, chart = chartOf(this.a, slide.chart), [line, columns] = chart.series, count = columns.points.length, wide = W / count;
    const top = this.small(slide.label, this.head(slide.head, 400) + 4) + 100, zero = FLOOR - 84, unit = (zero - top) / Math.max(...line.points.map((p) => p.value), ...columns.points.map((p) => p.value)), y = (v: number) => zero - v * unit;
    if (zero - top < 700) b.fail('the words leave no room for the chart. Use fewer.');
    const each = 0.09, path: string[] = [];
    columns.points.forEach((p, k) => {
      const spent = line.points[k].value, x = k * wide, at = 0.05 + k * each, marked = slide.mark.includes(p.label), over = spent > p.value, year = bold(Math.min(40, wide * 0.36), over ? ink.text : ink.soft);
      b.rect(x, y(p.value), wide + (k < count - 1 ? 0.5 : 0), zero - y(p.value), ink.mid, { at, from: 'bottom', long: 0.45, name: 'column' });
      if (over) b.rect(x, y(spent), wide + (k < count - 1 ? 0.5 : 0), y(p.value) - y(spent), ink.blue, { at: at + 0.4, from: 'bottom', long: 0.3, key: p.label, name: 'over' });
      if (marked) { const value = short(Math.abs(p.value - spent), chart.unit), look = loud(Math.min(44, (wide - 16) / (b.wide(value, loud(100, ink.text)) / 100)), ink.onBlue); b.line(b.one(value, look), x + wide / 2 - b.wide(value, look) / 2, (y(spent) + y(p.value)) / 2 + look.size * 0.35, { at: at + 0.7 }); }
      b.line(b.one(p.label, year), x + wide / 2 - b.wide(p.label, year) / 2, FLOOR - 26);
      path.push(`${k ? 'V' : `M${-2600} `}${y(spent).toFixed(1)}H${k === count - 1 ? 3700 : (x + wide).toFixed(1)}`);
    });
    b.add(`<path${b.use === 'play' ? ' class="trace"' : ''} d="M0 ${y(line.points[0].value).toFixed(1)}${path.join('').replace(/^M-2600 [\d.]+/, '').replace('H3700', `H${W}`)}" stroke="${ink.text}" stroke-width="10" fill="none" pathLength="1"/>`);
    b.band(zero - 3, 6, ink.text, { name: 'zero' });
    /* Each amount is named where it is: the line above it, the columns inside them. */
    const high = Math.min(...line.points.slice(0, 3).map((p, k) => y(Math.max(p.value, columns.points[k].value))));
    b.line(b.one(line.name, loud(64, ink.text)), EDGE, high - 34, { at: 0.5 });
    b.line(b.one(columns.name, loud(64, ink.onMid)), EDGE, Math.max(...columns.points.slice(0, 3).map((p) => y(p.value))) + 88, { at: 0.5 });
    b.block(b.words(this.say(slide.note), bold(46, ink.onMid), ROOM), EDGE, zero - 46 * 1.22 * b.words(this.say(slide.note), bold(46, ink.onMid), ROOM).length - 36, 1.22, { at: count * each + 0.6 });
  }

  /** What the reader needs to know, in a line or two, and the question. */
  asked(slide: Slide, color = this.ink.text) {
    const height = 330;
    const runs = headRuns(slide.ask!), given = runs.slice(0, -1).map((t) => t.text).join(' '), { b, ink } = this;
    if (given) b.block(b.words(this.say(given), bold(47, color)), EDGE, TOP + 6, 1.26);
    const start = TOP + (given ? b.words(this.say(given), bold(47, color)).length * 47 * 1.26 + 44 : 0), { lines, size } = b.fit([{ text: this.say(runs.at(-1)!.text), style: (n) => quiet(n, ink.text) }], { from: 116, to: 62, height, leading: 1.04 });
    return b.block(lines, EDGE, start, 1.04) + size * 0.06;
  }
  steps(slide: SlideOf<'steps'>) {
    const { b, ink } = this, rows = slide.rows.map((r) => ({ ...r, value: this.f(r.figure!).value })), under = this.head(slide.head, 330) + 4, say = (t: string, name: string) => b.layer(name, () => { this.para(t, under, { at: 0.25 }); });
    const lines = Math.max(...[slide.text ?? '', ...(slide.guesses ?? []).map((g) => g.reply)].map((t) => b.words(this.say(t), text(49, ink.text)).length));
    say(slide.text ?? '', 'said');
    if (b.use === 'play') slide.guesses?.forEach((g, k) => say(g.reply, `reply reply-${k}`));
    const from = under + lines * 66 + 110, to = FLOOR - 170, high = Math.max(...rows.map((r) => r.value)), unit = (to - from) / high, wide = W / rows.length;
    if (to - from < 420) b.fail('the words leave no room for the steps. Use fewer.');
    const large = high >= 1e9, told = (v: number) => (large ? `$${(tenths(v) / 10).toFixed(1)}B` : short(v, this.f(rows[0].figure!).unit));
    /* A reader who adds up rounded steps and misses by a little should hear why from us. */
    if (large && tenths(rows.at(-1)!.value) !== rows.slice(0, -1).reduce((n, r) => n + (r.sign === 'less' ? -1 : 1) * tenths(r.value), 0)) {
      const lines = b.words('Rounded, so adding them up is a little off', text(36, ink.soft), wide * 2 - 50);
      if (from + lines.length * 43 > to - rows.at(-1)!.value * unit - 90) b.fail('there is no room to say that the steps are rounded.');
      b.block(lines, W - wide * 2 + 18, from - 50, 1.18, { at: 1.3 });
    }
    let level = 0;
    rows.forEach((r, k) => {
      const last = k === rows.length - 1, whole = !r.sign, at = 0.3 + k * 0.28, x = k * wide, down = r.sign === 'less', top = whole ? r.value : down ? level : level + r.value, h = r.value * unit, y = to - top * unit;
      b.rect(x + (k ? 5 : 0), y, wide - (k ? 5 : 0) - (last ? 0 : 5), h, last ? ink.mid : down ? ink.blue : whole ? ink.mid : ink.low, { at, from: down ? 'top' : 'bottom', long: 0.45, lands: down && !slide.ask, key: r.words, name: down ? 'drop' : undefined });
      level = whole ? r.value : level + (down ? -r.value : r.value);
      const value = (down ? '\u2212' : r.sign === 'plus' ? '+' : '') + told(r.value), look = loud(Math.min(last ? 78 : 66, (wide - 34) / (b.wide(value, loud(100, ink.text)) / 100)), down ? ink.blue : ink.text), w = b.wide(value, look);
      b.line(b.one(value, look), x + wide / 2 - w / 2, down ? y + h + 62 : y - 20, { at: at + 0.3 });
      b.block(b.words(r.words, bold(36, last || k === 0 ? ink.text : ink.soft), wide - 30), x + 18, to + 20, 1.16, { at: at + 0.15 });
    });
    b.band(to - 3, 6, ink.text);
  }

  bars(slide: SlideOf<'bars'>) {
    const { b, ink } = this, chart = chartOf(this.a, slide.chart), against = chart.series[0].points.find((p) => p.label === slide.against)!, points = compared(slide, chart.series[0].points), most = points.at(-1)!.value;
    /* Two or three bars, each as thick as it can be. The words under them say what the bars leave out. */
    const lines = slide.text ? b.words(this.say(slide.text), text(49, ink.text)).length : 0, to = FLOOR - 40 - (lines ? lines * 66 + 30 : 0);
    const from = this.small(slide.label, this.head(slide.head, 420) + 4) + 50, each = (to - from) / points.length, thick = Math.min(270, each - 104), wide = (v: number) => (v / most) * (W - EDGE / 2), mark = wide(against.value);
    if (thick < 80) b.fail('too many bars for one slide.');
    points.forEach((p, k) => {
      const y = from + k * each + 72, hot = slide.mark.includes(p.label), at = 0.1 + k * 0.35, value = short(p.value, chart.unit), look = loud(thick * 0.72, ink.onMid);
      b.line(b.words(p.label, bold(46, ink.text))[0], EDGE, y - 22, { at });
      if (hot && p.value > against.value) {
        b.rect(0, y, wide(p.value), thick, ink.text, { at, from: 'left', long: 0.7, key: p.label });
        b.rect(0, y, mark, thick, ink.mid, { at, from: 'left', long: 0.42 });
        const lines = b.words(this.say(slide.rest), bold(42, ink.ground), wide(p.value) - mark - 56);
        b.block(lines, mark + 32, y + (thick - lines.length * 50) / 2, 1.19, { at: at + 0.7 });
      } else b.rect(0, y, wide(p.value), thick, p === against ? ink.mid : ink.low, { at, from: 'left', long: 0.5 });
      b.line(b.one(value, p === against || hot ? look : { ...look, color: ink.onLow }), EDGE, y + thick * 0.75, { at: at + 0.35 });
    });
    this.para(slide.text, to + 24, { at: points.length * 0.35 + 0.6 });
  }

  dollar(slide: SlideOf<'dollar'>) {
    const { b, ink } = this, from = this.small(slide.text ?? '', this.head(slide.head, 420) + 4) + 40, tall = FLOOR - from;
    const cents = slide.rows.map((r) => (r.figure ? this.f(r.figure).value : 0)), left = 100 - cents.reduce((n, c) => n + c, 0);
    const paints = [[ink.text, ink.ground], [ink.mid, ink.onMid], [ink.low, ink.onLow], [ink.low, ink.onLow]], last = [ink.rest, ink.text];
    let y = from;
    slide.rows.forEach((r, k) => {
      const value = r.figure ? cents[k] : left, h = (value / 100) * tall, [paint, on] = r.figure ? paints[k] : last, at = 0.45 + k * 0.1, number = `${Math.round(value)}\u00a2`, roomy = h > 330, big = roomy ? 230 : Math.min(130, h * 0.74), look = loud(big, on);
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
    const rows = Math.ceil(total / 10), pitch = 100, left = (W - pitch * 10) / 2, top = 540;
    return Array.from({ length: total }, (_, n) => ({ x: left + (n % 10) * pitch + 4, y: top + (rows - 1 - Math.floor(n / 10)) * pitch, size: pitch - 8, bottom: top + rows * pitch }));
  }
  count(slide: SlideOf<'count'>) {
    const { b, ink } = this, left = Math.round(this.f(slide.figure).value), all = this.squares(Math.round(this.f(slide.of).value)), [lit, gone] = slide.key.split(' / ');
    if (this.head(slide.head, 360, { from: 150 }) > all.at(-1)!.y + 20) b.fail('the headline reaches the squares. Use fewer words.');
    b.add('<g class="squares">');
    all.forEach((s, n) => b.add(`<rect x="${s.x}" y="${s.y}" width="${s.size}" height="${s.size}" fill="${n < left ? ink.blue : ink.rest}"${n < left ? ' data-key="left"' : ''}/>`));
    b.add('</g>');
    const y = all[0].bottom + 22, item = (color: string, words: string, x: number, at: number) => { b.add(`<g class="up" style="--at:${at}s"><rect x="${x}" y="${y}" width="40" height="40" fill="${color}"/></g>`); const lines = b.words(this.say(words), bold(38, ink.text), 460); if (lines.length > 1) b.fail(`"${words}" is too long for the key. Use fewer words.`); return b.line(lines[0], x + 56, y + 34, { at }); };
    item(ink.rest, gone, EDGE + 56 + item(ink.blue, lit, EDGE, 0.2) + 40, 0.2);
    this.para(slide.text, y + 68, { at: 0.4, size: 45 });
  }

  short(slide: SlideOf<'short'>) {
    const { b, ink } = this, now = this.f(slide.figure), unit = TALL / this.f(slide.of).value, h = now.value * unit, was = slide.line && this.f(slide.line.match(/\{(\w+)\}/)![1]), over = was ? was.value * unit : 0;
    const zero = Math.max(this.head(slide.head, 330) + 90 + over, 700);
    if (slide.line) {
      b.add(`<path class="up" style="--at:.8s" d="M-2600 ${(zero - over).toFixed(1)}H3700" stroke="${ink.soft}" stroke-width="4" stroke-dasharray="4 14" fill="none"/>`);
      /* The last of the money. It is there only while the slide arrives, and runs out before the block below zero grows. */
      if (b.use === 'play') b.rect(-2600, zero - over, 6280, over, ink.blue, { name: 'last', lands: true });
      this.small(slide.line, zero - over / 2 - 26, { at: 0.95 });
    }
    b.line(b.one('Zero', bold(42, ink.text)), W - EDGE, zero - 22, { end: true });
    const big = loud(h * 0.98, ink.onBlue), { big: number, rest } = split(now.display);
    b.band(zero, h, ink.blue, { at: slide.line ? 0.95 : 0.2, from: 'top', long: 0.45, key: 'short' });
    b.band(zero - 3, 6, ink.text, { name: 'zero' });
    b.line(b.one(number, big), EDGE - 8, zero + h / 2 + h * 0.35, { at: slide.line ? 1.3 : 0.6 });
    const label = b.fit([{ text: `${rest} ${this.say(slide.label)}`, style: (n) => loud(n, ink.text) }], { from: 130, to: 80, height: 160, leading: 1.06 });
    this.para(slide.text, b.block(label.lines, EDGE, zero + h + 44, 1.06, { at: slide.line ? 1.4 : 0.7 }) + 34, { at: slide.line ? 1.55 : 0.9 });
  }

  answer(slide: SlideOf<'answer'>): string {
    /* After a shortfall the blue is the gap, under a line at zero. Otherwise the whole slide is the answer. */
    const { b, ink } = this, gap = slide.from === 'short', top = gap ? HIGH : 0;
    b.rect(-2600, gap ? HIGH : -2600, 6280, gap ? H - HIGH + 2600 : H + 5200, ink.ground, { lands: true });
    if (gap) { b.rect(-2600, HIGH - 3, 6280, 6, INKS.ink.text, { name: 'zero' }); b.line(b.one('Zero', bold(42, INKS.ink.text)), W - EDGE, HIGH - 24, { end: true, at: 0.3 }); }
    const ask = b.fit([{ text: this.a.question, style: (n) => quiet(n, ink.text) }], { from: 80, to: 54, height: 260, leading: 1.08 });
    const y = b.block(ask.lines, EDGE, Math.max(top + 70, TOP - 20), 1.08, { at: 0.25 }) + 34, next = b.words(this.say(slide.text), bold(47, ink.text)), foot = SEND - 40 - next.length * 47 * 1.3;
    const sentences = headRuns(this.say(slide.head)).flatMap((r) => r.text.split(/(?<=\.) /)), { lines } = b.fit(sentences.map((t) => ({ text: t, style: (n: number) => loud(n, ink.text) })), { from: 150, to: 84, height: foot - 40 - y, leading: 1.03 });
    b.block(lines, EDGE, y, 1.03, { at: 0.35, step: 0.06 });
    b.block(next, EDGE, foot, 1.3, { at: 0.9 });
    this.foot();
    return b.svg(gap ? INKS.ink.ground : ink.ground);
  }

  /* ---------- before the answer shows ---------- */
  ask(slide: Slide) {
    const { b, ink } = this;
    if (slide.show === 'count') {
      const all = this.squares(Math.round(this.f(slide.of).value)), top = all.at(-1)!.y - 4;
      if (this.asked(slide) > top - 20) b.fail('the question reaches the squares. Use fewer words.');
      b.add('<g class="squares">'); all.forEach((s) => b.add(`<rect x="${s.x}" y="${s.y}" width="${s.size}" height="${s.size}" fill="${ink.mid}"/>`)); b.add('</g>');
      b.add(`<g class="grip" transform="translate(0 ${top})"><rect x="-2600" y="-4" width="6280" height="8" fill="${ink.text}"/><rect x="${W - 132}" y="-66" width="132" height="132" fill="${ink.text}"/><path d="M${W - 92} -12l26 -28 26 28zM${W - 92} 12l26 28 26 -28z" fill="${ink.ground}"/></g>`);
      b.block(b.words(this.say(slide.label), bold(42, ink.soft)), EDGE, all[0].bottom + 26, 1.2);
      b.line(b.one('Drag down to your guess', loud(70, ink.text)), EDGE, all[0].bottom + 168, { name: 'number' });
      return;
    }
    /* A block carried over from the slide before stands behind the words that name it. */
    if (slide.from) { const given = b.words(this.say(headRuns(slide.ask!).slice(0, -1).map((t) => t.text).join(' ')), bold(47, ink.onBlue)).length; b.band(TOP - 16, given * 47 * 1.26 + 32, ink.blue, { name: 'known', lands: true }); }
    const rows = slide.show === 'steps' ? slide.guesses!.map((g) => g.words) : (slide as SlideOf<'dollar'>).rows.filter((r) => r.figure).map((r) => r.words);
    const order = this.order(slide), top = this.asked(slide, slide.from ? ink.onBlue : ink.text) + 70, each = (FLOOR - top) / rows.length;
    order.forEach((row, k) => {
      const y = top + k * each, { lines, size } = b.fit([{ text: rows[row], style: (n) => loud(n, ink.text) }], { from: 96, to: 50, height: each - 60, leading: 1.08 });
      b.add(`<g class="pick" data-row="${row}">`);
      b.band(y, each - 8, ink.rest);
      /* The words are there from the start, so nobody taps a band they can't read yet. */
      b.block(lines, EDGE, y + (each - 8 - lines.length * size * 1.08) / 2, 1.08);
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
  if (s.show === 'steps' && s.guesses) return JSON.stringify({ kind: 'pick', order: order(), words: s.guesses.map((g) => say(g.words)), right: s.guesses.findIndex((g) => g.right), replies: s.guesses.map((g) => say(g.reply)), answer: `${say(s.rows.at(-1)!.words)}: ${a.figures[s.rows.at(-1)!.figure!].display}` });
  if (s.show === 'dollar' && s.ask) return JSON.stringify({ kind: 'pick', order: order(), words: s.rows.filter((r) => r.figure).map((r) => say(r.words)), right: 0 });
  return undefined;
}

/** Everything a slide says, in order, for people who listen to it. */
export function slideWords(a: Answer, story: Story, i: number): string {
  const s = story.slides[i], f = a.figures, say = (t: string) => fill(t, f), out = s.ask ? [say(s.ask), say(s.head)] : [say(s.head)], row = (r: Row, words: string) => `${words}: ${say(r.words)}`;
  if (s.show === 'answer') out.unshift(a.question);
  if (s.show === 'level' || s.show === 'short') out.push(`${f[s.figure].display} ${say(s.label)}.`, ...(s.line ? [`It was ${say(s.line)}.`] : []));
  if (s.show === 'cover' || s.show === 'columns' || s.show === 'bars') { const c = chartOf(a, s.chart); out.push(`${say(s.label)}${/[.:]$/.test(s.label) ? '' : ':'} ${(s.show === 'bars' ? compared(s, values(a, s.chart)) : values(a, s.chart)).map((p) => `${p.label}, ${short(p.value, c.unit)}`).join('; ')}.`); }
  if (s.show === 'gap') { const [line, columns] = chartOf(a, s.chart).series; out.push(`${say(s.label)}. ${columns.points.map((p, k) => `${p.label}: ${columns.name.toLowerCase()} ${short(p.value, 'usd')}, ${line.name.toLowerCase()} ${short(line.points[k].value, 'usd')}`).join('; ')}. ${say(s.note)}`); }
  if (s.show === 'columns' && s.note) out.push(`${say(s.note)}: ${s.mark.join(', ')}.`);
  if (s.show === 'steps') out.push(s.rows.map((r) => row(r, `${r.sign === 'less' ? 'minus ' : r.sign === 'plus' ? 'plus ' : ''}${f[r.figure!].display}`)).join('. ') + '.');
  if (s.show === 'dollar') { const rest = 100 - s.rows.reduce((n, r) => n + (r.figure ? f[r.figure].value : 0), 0); out.push(s.rows.map((r) => row(r, `${Math.round(r.figure ? f[r.figure].value : rest)} cents`)).join('. ') + '.'); }
  if (s.show === 'count') { const [lit, gone] = s.key.split(' / '); out.push(`${say(s.label)}. ${Math.round(f[s.figure].value)} ${say(lit)}, and ${Math.round(f[s.of].value) - Math.round(f[s.figure].value)} ${say(gone)}.`); }
  if (s.text) out.push(say(s.text));
  return [...out, `Source: ${story.source}.`].join(' ');
}
