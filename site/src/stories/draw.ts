/* Draws one slide. The page and the saved picture both come from here, so they cannot differ. */
import { site } from '../../site.config.ts';
import { drawn } from '../answers.ts';
import type { Point } from '../charts/index.ts';
import type { Answer, Figure } from '../data.ts';
import { short } from '../lib/format.ts';
import { besley, type Word } from '../lib/lettering.ts';
import { fill } from '../lib/text.ts';
import { Board, bold, EDGE, FLOOR, INKS, loud, quiet, ROOM, text, W, type Use } from './board.ts';
import { groundOf, type Slide, type Story } from './types.ts';

/** The height of the largest amount, on every slide where height is money. Two slides can be held side by side. */
const TALL = 1130;

/* A question is set light and its answer heavy, as on every page. */
const headRuns = (head: string) => (head.match(/[^?.!]+[?.!]+\s*/g) ?? [head]).map((t) => t.trim()).reduce<{ text: string; ask: boolean }[]>((runs, t) => {
  const ask = t.endsWith('?'), last = runs.at(-1);
  if (last && last.ask === ask) last.text += ` ${t}`; else runs.push({ text: t, ask });
  return runs;
}, []);

/** "$6.3 billion" as the part to set large and the word that follows it. */
const split = (display: string) => { const [big, ...rest] = display.split(' '); return { big, rest: rest.join(' ') }; };

const series = (a: Answer, id: string): Point[] => drawn(a, id).series[0].points;

/** The order a guess is offered in. It is mixed by the slide's own words, so the answer isn't always first. */
export const mixed = <T extends { words: string }>(rows: T[], seed: string): T[] => {
  const turn = [...seed].reduce((n, c) => (n * 31 + c.charCodeAt(0)) >>> 0, 7) % rows.length, all = [...rows.slice(turn), ...rows.slice(0, turn)];
  return all[0] === rows[0] ? [...all.slice(1), all[0]] : all;
};

/** The slide before the guess. scripts/story.ts moves what is drawn here, and finds the pieces by class. */
function ask(a: Answer, slide: Slide, b: Board, i: number) {
  const ink = b.inks, question = b.fit([{ text: fill(slide.ask!, a.figures), style: (n) => quiet(n, ink.text) }], { from: 112, to: 66, height: 300, leading: 1.04 });
  const under = b.block(question.lines, EDGE, 262, 1.04, { at: 0.05 });
  if (slide.show === 'level' && slide.from) {
    const line = FLOOR - TALL;
    b.add(`<rect class="fill" x="-600" y="${line}" width="${W + 1200}" height="${TALL}" fill="${ink.mid}"/><rect x="-600" y="${FLOOR - 3}" width="${W + 1200}" height="6" fill="${ink.text}"/>`);
    b.line(b.words(fill(slide.before!, a.figures), bold(40, ink.text))[0], EDGE, line + 56);
    b.add(`<text class="b8 number" x="${EDGE - 18}" y="${line + 96 + 620 * 0.76}" font-size="620" letter-spacing="-14.88" fill="${ink.text}">?</text>`);
    b.block(b.fit([{ text: fill(slide.label, a.figures), style: (n) => loud(n, ink.text) }], { from: 92, to: 58, height: 220, leading: 1.06, width: ROOM - 270 }).lines, EDGE, line + 96 + 620 * 0.76 + 44, 1.06);
    b.add(`<g class="grip" transform="translate(0 ${line})"><rect x="-600" y="-5" width="${W + 1200}" height="10" fill="${ink.text}"/><g class="hint"><rect x="${W - 424}" y="-56" width="340" height="112" fill="${ink.text}"/><text class="f7" x="${W - 304}" y="16" font-size="44" fill="${ink.ground}">Drag me</text></g><rect x="${W - 184 - 240}" y="-56" width="100" height="112" fill="${ink.text}" class="knob"/><path class="knob" d="M${W - 396} -12l22 -22 22 22M${W - 396} 12l22 22 22 -22" fill="none" stroke="${ink.ground}" stroke-width="8"/></g>`);
  }
  if (slide.show === 'dollar') {
    const rows = mixed(slide.rows.filter((r) => r.figure), slide.ask!), from = under + 70, each = (FLOOR - from) / rows.length;
    b.block(b.words('Tap your guess', bold(40, ink.soft)), EDGE, under + 8, 1.2, { at: 0.3 });
    rows.forEach((r, k) => {
      const y = from + k * each + 20, lines = b.fit([{ text: r.words, style: (n) => loud(n, ink.text) }], { from: 78, to: 50, height: each - 50, leading: 1.1 });
      b.add(`<g class="pick" data-row="${slide.rows.indexOf(r)}">`);
      b.band(y, each - 6, ink.rest, { at: 0.35 + k * 0.12, from: 'left' });
      b.block(lines.lines, EDGE, y + (each - 6 - lines.lines.length * lines.size * 1.1) / 2 + lines.size * 0.1, 1.1, { at: 0.5 + k * 0.12 });
      b.add('</g>');
    });
  }
  if (!['level', 'dollar'].includes(slide.show)) throw new Error(`${a.slug}, slide ${i + 1}: there is nothing here to guess.`);
}

/** What the page's script needs to know to play a guess. */
export function askData(a: Answer, story: Story, i: number): string | undefined {
  const s = story.slides[i];
  if (!s.ask) return undefined;
  if (s.show === 'level' && s.from) return JSON.stringify({ kind: 'level', most: a.figures[s.from].value, now: a.figures[s.figure].value, unit: a.figures[s.figure].unit, floor: FLOOR, tall: TALL, label: fill(s.label, a.figures) });
  if (s.show === 'dollar') return JSON.stringify({ kind: 'dollar', rows: s.rows.map((r) => r.words), order: mixed(s.rows.filter((r) => r.figure), s.ask).map((r) => s.rows.indexOf(r as typeof s.rows[number])) });
  return undefined;
}

export function drawSlide(a: Answer, story: Story, i: number, use: Use): string {
  const slide = story.slides[i], ink = INKS[groundOf(story.slides, i)], b = new Board(ink, use, `${a.slug}, slide ${i + 1}`);
  const say = (t: string) => fill(t, a.figures), f = (key: string): Figure => a.figures[key];
  const plain = slide.show === 'cover' || slide.show === 'answer';

  /* ---------- what every slide has ---------- */
  /* Returns where the next thing can start, with air under the last line. */
  const head = (height: number, from = 122, to = 74) => {
    const { lines, size } = b.fit(headRuns(say(slide.head)).map((r) => ({ text: r.text, style: (s: number) => (r.ask ? quiet : loud)(s, ink.text) })), { from, to, height, leading: 1.04 });
    return b.block(lines, EDGE, plain ? 236 : 262, 1.04, { at: 0.05 }) + size * 0.16;
  };
  const para = (t: string | undefined, top: number, { size = 47, color = ink.text, at = 0.9, bottom = FLOOR - 40, width = ROOM } = {}) => {
    if (!t) return top;
    const lines = b.words(say(t), text(size, color), width), end = top + lines.length * size * 1.36;
    if (end > bottom + size * 0.4) throw new Error(`${a.slug}, slide ${i + 1}: "${say(t)}" is too long for its slide. Use fewer words.`);
    return b.block(lines, EDGE, top, 1.36, { at, step: 0.05 });
  };
  const over = (value: string) => { const style = text(37, ink.soft), lines = b.words(value, style); b.block(lines.slice(0, 2), EDGE, 184 - (lines.length > 1 ? 44 : 0), 1.2); };
  const foot = (color = ink.text, soft = ink.soft, blue = ink.blue) => {
    const y = 1796, s = 54 / 22;
    b.add(`<g transform="translate(${EDGE - 3 * s} ${y - 5 * s})"><path fill="${blue}" d="M${3 * s} ${5 * s}h${11 * s}v${22 * s}h${-11 * s}z"/><path fill="${color}" d="M${15.5 * s} ${5 * s}h${5 * s}v${22 * s}h${-5 * s}zM${22 * s} ${5 * s}h${3 * s}v${22 * s}h${-3 * s}zM${26.5 * s} ${5 * s}h${1.5 * s}v${22 * s}h${-1.5 * s}z"/></g>`);
    b.line(b.words(site.name, { font: besley[900], size: 56, color, tracking: -0.035 })[0], EDGE + 78, y + 46);
    if (!plain) { const lines = b.words(`Source: ${story.source}`, text(34, soft), 560); if (lines.length > 2) throw new Error(`${a.slug}: the source line of the story is too long. Use fewer words.`); b.add('<g class="source">'); b.block(lines, W - EDGE, y + (lines.length > 1 ? -10 : 14), 1.2, { end: true }); b.add('</g>'); }
  };
  /** A number as tall as the space allows, and the words that finish it. */
  const giant = (display: string, label: string, top: number, { size = 400, color = ink.text, at = 0.35, from, soft = color, aside = false }: { size?: number; color?: string; at?: number; from?: string; soft?: string; aside?: boolean } = {}) => {
    const { big, rest } = split(display);
    let s = size; while (b.wide(big, loud(s, color)) > ROOM) s -= 4;
    b.line([{ text: big, style: loud(s, color), width: b.wide(big, loud(s, color)), space: 0 }], EDGE - s * 0.03, top + s * 0.76, { at, count: from ?? '0' });
    const { lines, size: small } = b.fit([{ text: [rest, label].filter(Boolean).join(' '), style: (n) => loud(n, soft) }], { from: 92, to: 58, height: 220, leading: 1.06, width: aside ? ROOM - 270 : ROOM });
    return b.block(lines, EDGE, top + s * 0.76 + 44, 1.06, { at: at + 0.25 }) + small * 0.1;
  };

  if (!plain) over(a.question);
  foot();
  const asks = use === 'play' && slide.ask;
  if (asks) b.layer('ask', () => ask(a, slide, b, i));
  if (asks) b.add('<g class="shown">');

  /* ---------- what each kind of slide shows ---------- */
  switch (slide.show) {
    case 'cover': {
      const points = series(a, slide.chart), top = Math.max(0, ...points.map((p) => p.value)), low = Math.min(0, ...points.map((p) => p.value));
      const later = drawn(a, slide.chart).forecast, first = later ? points.findIndex((p) => p.label === later.from) : -1;
      const from = 1010, unit = (FLOOR - 40 - from) / (top - low), zero = from + top * unit, wide = W / points.length, tag = bold(36, ink.soft);
      points.forEach((p, k) => {
        const h = Math.abs(p.value) * unit, last = k === points.length - 1, guess = first >= 0 && k >= first;
        b.rect(k * wide + (k ? 5 : 0), p.value < 0 ? zero : zero - h, wide - (k ? 5 : 0), h, last ? ink.blue : guess ? ink.line : ink.mid, { at: 0.5 + k * 0.09, from: p.value < 0 ? 'top' : 'bottom' });
      });
      b.band(zero - 3, 6, ink.text);
      if (low < 0) b.block(b.words(say(slide.label), tag, W - EDGE - wide - 60), EDGE, zero + 28, 1.2, { at: 1.5 });
      head(700, 190, 96);
      break;
    }
    case 'level': {
      const now = f(slide.figure), was = slide.from ? f(slide.from) : now, h = (now.value / was.value) * TALL, top = FLOOR - h, line = FLOOR - TALL;
      b.band(top, h, slide.from ? ink.blue : ink.mid, { at: slide.from ? 0.7 : 0.25, scale: slide.from ? was.value / now.value : undefined, long: slide.from ? 1.9 : 1.2 });
      b.band(FLOOR - 3, 6, ink.text);
      if (slide.from) {
        b.add(`<path d="M-600 ${line}H${W + 600}" stroke="${ink.soft}" stroke-width="4" stroke-dasharray="4 14" fill="none"/>`);
        b.line(b.words(say(slide.before!), bold(40, ink.soft))[0], W - EDGE, line + 56, { end: true });
        head(line - 262 - 50);
        para(slide.text, giant(now.display, say(slide.label), line + 96, { size: 620, at: 0.7, from: was.display, color: ink.blue, soft: ink.text, aside: !!slide.ask }) + 30, { at: 1.5, bottom: top - 30, width: slide.ask ? ROOM - 270 : ROOM });
      } else {
        head(line - 262 - 50);
        para(slide.text, giant(now.display, say(slide.label), line + 104, { color: ink.onMid, at: 0.5 }) + 34, { color: ink.onMid, at: 1.1 });
      }
      break;
    }
    case 'short': {
      const now = f(slide.figure), h = (now.value / f(slide.of).value) * TALL, zero = head(330) + 96;
      b.line(b.words('Zero', bold(40, ink.soft))[0], W - EDGE, zero - 26, { end: true });
      b.band(zero, h, ink.blue, { at: 0.5, from: 'top', long: 1.1 });
      b.band(zero - 3, 6, ink.text);
      para(slide.text, giant(now.display, say(slide.label), zero + h + 60, { size: 330, color: ink.blue, soft: ink.text, at: 0.7 }) + 26, { at: 1.4 });
      break;
    }
    case 'columns': {
      const chart = drawn(a, slide.chart), points = chart.series[0].points, after = para(slide.text, head(400) + 12, { at: 0.5 });
      const values = points.map((p) => p.value), top = Math.max(0, ...values), low = Math.min(0, ...values);
      b.block(b.words(say(slide.label), bold(38, ink.soft)), EDGE, after + 34, 1.2, { at: 0.6 });
      const y0 = after + 190, y1 = FLOOR - 78 - (low < 0 ? 84 : 0), unit = (y1 - y0) / (top - low), zero = y0 + top * unit, wide = W / points.length;
      if (y1 - y0 < 360) throw new Error(`${a.slug}, slide ${i + 1}: the words leave no room for the chart. Use fewer.`);
      points.forEach((p, k) => {
        const h = Math.abs(p.value) * unit, hot = slide.blue?.includes(p.label), at = 0.7 + k * 0.13, x = k * wide;
        b.rect(x + (k ? 4 : 0), p.value < 0 ? zero : zero - h, wide - (k ? 4 : 0) - (k < points.length - 1 ? 4 : 0), h, hot ? ink.blue : ink.mid, { at, from: p.value < 0 ? 'top' : 'bottom' });
        const size = Math.min(37, wide * 0.36), year = bold(size, hot ? ink.text : ink.soft);
        b.line(b.words(p.label, year)[0], x + wide / 2 + b.wide(p.label, year) / 2, FLOOR - 24, { end: true });
        if (p.value === Math.max(...values) || p.value === Math.min(...values)) {
          const label = short(p.value, chart.unit), style = loud(62, hot ? ink.blue : ink.text), w = b.wide(label, style), cx = Math.min(W - EDGE / 2 - w, Math.max(EDGE / 2, x + wide / 2 - w / 2));
          b.line([{ text: label, style, width: w, space: 0 }], cx, p.value < 0 ? zero + h + 62 : zero - h - 22, { at: at + 0.4 });
        }
      });
      b.band(zero - 3, 6, ink.text);
      break;
    }
    case 'bars': {
      const chart = drawn(a, slide.chart), points = chart.series[0].points, under = head(400), from = b.block(b.words(say(slide.label), bold(40, ink.soft)), EDGE, under + 8, 1.2, { at: 0.4 }) + 44;
      const each = (FLOOR - 50 - from) / points.length, most = Math.max(...points.map((p) => p.value)), thick = Math.min(190, each - 120);
      if (thick < 60) throw new Error(`${a.slug}, slide ${i + 1}: too many bars for one slide.`);
      points.forEach((p, k) => {
        const y = from + k * each, hot = slide.blue?.includes(p.label), w = (p.value / most) * (W - EDGE), label = short(p.value, chart.unit), style = loud(thick * 0.74, hot ? ink.onBlue : ink.onMid), at = 0.5 + k * 0.28;
        b.line(b.words(p.label, bold(45, ink.text))[0], EDGE, y + 48, { at });
        b.band(y + 76, thick, hot ? ink.blue : ink.mid, { at, from: 'left' }, w);
        b.line([{ text: label, style, width: b.wide(label, style), space: 0 }], EDGE, y + 76 + thick * 0.76, { at: at + 0.2, count: '0' });
      });
      break;
    }
    case 'dollar': {
      const under = head(300), from = para(slide.text, under + 6, { size: 40, color: ink.soft, at: 0.4 }) + 40, tall = FLOOR - from;
      const cents = slide.rows.map((r) => (r.figure ? f(r.figure).value : 0)), left = 100 - cents.reduce((n, c) => n + c, 0);
      const fills = [[ink.blue, ink.onBlue], [ink.mid, ink.onMid], [ink.line, ink.text], [ink.rest, ink.text], [ink.rest, ink.text]];
      let y = from;
      slide.rows.forEach((r, k) => {
        const value = r.figure ? cents[k] : left, h = (value / 100) * tall, [paint, on] = fills[r.figure ? k : fills.length - 1], at = 0.5 + k * 0.3;
        b.add(`<g class="part" data-row="${k}" data-y="${y.toFixed(1)}" data-h="${(h - 5).toFixed(1)}">`); b.band(y, h - 5, paint, { at, from: 'top' }); b.add('</g>');
        const number = `${Math.round(value)}\u00a2`, big = h > 300 ? 240 : Math.min(130, h * 0.72), style = loud(big, on), w = b.wide(number, style);
        if (h > 300) {
          b.line([{ text: number, style, width: w, space: 0 }], EDGE, y + 40 + big * 0.76, { at: at + 0.15, count: '0' });
          b.block(b.words(say(r.words), bold(47, on)), EDGE, y + 40 + big * 0.76 + 40, 1.24, { at: at + 0.25 });
        } else {
          b.line([{ text: number, style, width: w, space: 0 }], EDGE, y + (h - 5) / 2 + big * 0.35, { at: at + 0.15, count: '0' });
          const lines = b.words(say(r.words), bold(Math.min(47, h * 0.42), on), ROOM - 330), size = lines[0][0].style.size;
          b.block(lines, EDGE + 330, y + (h - 5) / 2 - (lines.length * size * 1.2) / 2 + size * 0.1, 1.2, { at: at + 0.25 });
        }
        y += h;
      });
      break;
    }
    case 'choices': {
      const top = head(330) + 60, each = (FLOOR - 40 - top) / slide.rows.length;
      slide.rows.forEach((r, k) => {
        const y = top + k * each, at = 0.5 + k * 0.45;
        b.rect(EDGE, y, ROOM, 6, ink.text, { at, from: 'left' });
        const { lines } = b.fit([{ text: say(r.name), style: (n) => quiet(n, ink.text) }, { text: say(r.words), style: (n) => loud(n, ink.text) }], { from: 72, to: 50, height: each - 80, leading: 1.1 });
        b.block(lines, EDGE, y + 38, 1.1, { at: at + 0.1 });
      });
      break;
    }
    case 'answer': {
      const ask = b.fit([{ text: a.question, style: (n) => quiet(n, ink.text) }], { from: 76, to: 54, height: 260, leading: 1.08 });
      const y = b.block(ask.lines, EDGE, 262, 1.08, { at: 0.05 }) + 40;
      const { lines } = b.fit([{ text: say(slide.head), style: (n) => loud(n, ink.text) }], { from: 168, to: 84, height: 1480 - y, leading: 1.02 });
      b.block(lines, EDGE, y, 1.02, { at: 0.35, step: 0.12 });
      const label: Word[] = b.words(`See the evidence at ${site.name}`, bold(48, ink.ground))[0], w = label.reduce((n, p) => n + p.space + p.width, 0);
      b.add(use === 'play' ? `<a tabindex="-1" href="/answers/${a.slug}" class="up" style="--at:1.3s">` : '<g>');
      b.rect(EDGE, 1540, w + 96, 118, ink.text);
      b.line(label, EDGE + 48, 1540 + 76);
      b.add(use === 'play' ? '</a>' : '</g>');
      break;
    }
  }
  if (asks) b.add('</g>');
  return b.svg();
}

/** Everything a slide says, in order, for people who listen to it. */
export function slideWords(a: Answer, story: Story, i: number): string {
  const s = story.slides[i], f = a.figures, out = [fill(s.head, f)];
  if (s.show === 'answer') out.unshift(a.question);
  if ('figure' in s) out.push(`${f[s.figure].display} ${fill(s.label, f)}.`);
  if (s.show === 'level' && s.before) out.push(`It was ${fill(s.before, f)}.`);
  if (s.show === 'columns' || s.show === 'bars') { const c = drawn(a, s.chart); out.push(`${c.title}: ${c.series[0].points.map((p) => `${p.label}, ${short(p.value, c.unit)}`).join('; ')}.`); }
  if (s.show === 'dollar') { const rest = 100 - s.rows.reduce((n, r) => n + (r.figure ? f[r.figure].value : 0), 0); out.push(s.rows.map((r) => `${Math.round(r.figure ? f[r.figure].value : rest)} cents: ${r.words}`).join('. ') + '.'); }
  if (s.show === 'choices') out.push(...s.rows.map((r) => `${r.name}: ${fill(r.words, f)}`));
  if (s.text) out.push(fill(s.text, f));
  return out.join(' ');
}
