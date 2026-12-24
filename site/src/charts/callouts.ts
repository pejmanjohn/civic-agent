/* Words on a chart, over the years they are about. The first sentence of each is the headline. Where the
   whole text fits it all goes on the chart. On a narrow chart only the headline does, and the rest sits in
   a list right under it. A headline that cannot fit goes to the list too. Placed for the narrowest box of
   each width, so nothing meets at any other. */
import { sentences, TOGETHER } from '../lib/format.ts';
import { cls, esc, pct } from './base.ts';
import { measure } from './measure.ts';
import type { Callout, Chart } from './types.ts';

/** The narrowest box each set of positions has to work in. The first is a chart on a small phone. */
export const LEAST = { s: 288, m: 520, w: 860 } as const;
export type Key = keyof typeof LEAST;
export const KEYS = ['s', 'm', 'w'] as const;
export const SIZE = { s: 14, m: 14, w: 15 } as const;
export const LINE = { s: 18, m: 18, w: 19 } as const;
const WIDEST = 380;
/** The most lines the whole text may take. None on a phone, where the list says the rest. A headline may take four. */
const MOST = { s: 0, m: 5, w: 6 } as const, HEAD = 4;

export const headline = (text: string) => { const [head, ...more] = sentences(text); return { head, more: more.join(' ') }; };

/** How many lines words take in a box. */
export function linesIn(runs: { text: string; bold: boolean }[], width: number, size: number): number {
  let lines = 1, at = 0;
  for (const { text, bold } of runs) for (const word of text.replace(TOGETHER, (t) => t.replace(' ', '\u00a0')).split(' ')) {
    const w = measure(word, size, bold);
    if (at && at + 4 + w > width) { lines++; at = w; } else at += (at ? 4 : 0) + w;
    if (w > width) return 99;
  }
  return lines;
}
const need = (text: string, full: boolean, width: number, key: Key) => { const { head, more } = headline(text); return linesIn([{ text: head, bold: true }, ...(full && more ? [{ text: more, bold: false }] : [])], width, SIZE[key]); };
/** The narrowest box that takes no more lines, so that short words sit by their years and not beside them. */
function snug(text: string, full: boolean, width: number, key: Key): number {
  const lines = need(text, full, width, key);
  let low = 30, high = width;
  while (high - low > 2) { const middle = (low + high) / 2; if (need(text, full, middle, key) <= lines) high = middle; else low = middle; }
  return Math.min(width, high + 4);
}

export interface Room {
  /** Pixels across the plot at its narrowest, and its height. */
  width: number; height: number;
  /** Where a callout's years start and end. */
  span(c: Callout): [number, number];
  /** The tallest thing between two places, as a part of the height, and the pixels its own words need above it. */
  top(from: number, to: number): { part: number; extra: number };
  /** Where the forecast starts. Words about the past never cross into it. */
  stop?: number;
  /** For a value below zero: the room under the zero line, beside it. */
  below(c: Callout): { from: number; to: number; right: boolean } | undefined;
  /** How far down zero is, as a part of the height. */
  zero: number;
}
interface Box { left: number; width: number; lines: number; part: number; extra: number; align: 'left' | 'right' }

/** Boxes over the plot, side by side, each over its own years. */
function row(list: Callout[], room: Room, from: number, to: number, full: boolean, key: Key): Box[] {
  const spans = list.map(room.span), edges = [from, ...spans.slice(1).map(([start], i) => {
    /* Two neighbours share the space between their years so that the longer one gets more. */
    const least = spans[i][1], tries = Array.from({ length: 9 }, (_, k) => least + ((start - least) * k) / 8);
    const worst = (edge: number) => Math.max(need(list[i].text, full, Math.min(WIDEST, edge - (i ? spans[i][0] : from) - 14), key), need(list[i + 1].text, full, Math.min(WIDEST, (spans[i + 2]?.[0] ?? to) - edge), key));
    return tries.reduce((a, b) => (worst(b) < worst(a) ? b : a));
  }), to];
  return list.map((c, i) => {
    const [a, b] = [edges[i], edges[i + 1] - (i < list.length - 1 ? 14 : 0)], width = snug(c.text, full, Math.min(WIDEST, b - a), key), left = Math.max(a, Math.min(spans[i][0], b - width));
    const { part, extra } = room.top(Math.min(left, spans[i][0]), Math.max(left + width, spans[i][1]));
    return { left, width, lines: need(c.text, full, width, key), part, extra, align: need(c.text, full, width, key) < 5 && left < spans[i][0] - 12 && left + width > spans[i][1] - 12 && !(full && headline(c.text).more) ? 'right' : 'left' };
  });
}

export interface Told {
  /** What goes inside the plot. */
  html: string;
  /** The same words as a list. Under a narrow chart it is seen. Under a wide one only screen readers get it. */
  list: string;
  className: string;
  style: string;
  /** Where the words are on the narrowest chart, in pixels from the bottom left of the plot, for anything placed after them. */
  taken: { x0: number; x1: number; y0: number; y1: number }[];
}

const years = (c: Callout) => { const say = (l: string) => l.replace(/^FY/, ''); return c.to ? `${say(c.from)} to ${say(c.to)}` : say(c.from); };

/** Lay the words out for the three widths. `drop` draws a line from the words down to the point they are about. */
export function told(chart: Chart, rooms: Record<Key, Room>, drop?: (c: Callout) => number): Told | undefined {
  const list = chart.callouts ?? [];
  if (!list.length || chart.compact) return undefined;
  const over = list.filter((c) => !rooms.w.below(c)), under = list.filter((c) => rooms.w.below(c)), vars = new Map(list.map((c) => [c, [] as string[]])), whole = [] as string[], names: string[] = [], hidden = new Map(list.map((c) => [c, [] as string[]])), taken: Told['taken'] = [];
  for (const key of KEYS) {
    const room = rooms[key], stop = room.stop ?? room.width, past = over.filter((c) => room.span(c)[0] < stop), ahead = over.filter((c) => !past.includes(c));
    /* Words about the forecast may start to the left of it when it is narrow. They still end over it. */
    const lay = (full: boolean, off: Callout[] = []) => {
      const [one, two] = [past, ahead].map((list) => list.filter((c) => !off.includes(c))), before = row(one, room, 0, stop - (room.stop ? 10 : 0), full, key), edge = Math.max(0, ...before.map((b) => b.left + b.width + 14));
      return new Map([...before.map((b, i) => [one[i], b] as const), ...row(two, room, Math.min(edge, stop + 6), room.width, full, key).map((b, i) => [two[i], b] as const)]);
    };
    const below = (full: boolean) => under.map((c) => { const at = room.below(c)!, width = snug(c.text, full, Math.min(WIDEST, at.to - at.from), key); return { c, at, width, lines: need(c.text, full, width, key) }; });
    /* The one with the least room gives way first. Then the others are laid out again without it. */
    const settle = (full: boolean, most: number) => {
      const off: Callout[] = [];
      for (;;) {
        const boxes = lay(full, off), low = below(full).filter((b) => !off.includes(b.c)), all = [...[...boxes].map(([c, b]) => ({ c, lines: b.lines })), ...low];
        const worst = all.sort((a, b) => b.lines - a.lines || (room.span(a.c)[1] - room.span(a.c)[0]) - (room.span(b.c)[1] - room.span(b.c)[0]))[0];
        if (!worst || worst.lines <= most) return { boxes, low, off };
        off.push(worst.c);
      }
    };
    /* Whole texts are worth moving one of them to the list. Otherwise headlines only. */
    const entire = MOST[key] ? settle(true, MOST[key]) : undefined, full = Boolean(entire && (!entire.off.length || (entire.off.length === 1 && list.length > 2)));
    const { boxes, low, off } = full ? entire! : settle(false, HEAD);
    if (!full) names.push(`${key}-brief`); else if (off.length) names.push(`${key}-some`);
    for (const c of off) hidden.get(c)!.push(`${key}-off`);
    /* The words sit just above whatever is under them, so the plot only grows by what sticks out. */
    const out = Math.max(26, ...[...boxes.values()].map((b) => b.part * room.height + b.extra + 14 + b.lines * LINE[key] - room.height + (ahead.length ? 20 : 4)), room.stop === undefined ? 0 : 34);
    const deep = Math.max(0, ...low.map((b) => b.lines * LINE[key] + 12 - (1 - room.zero) * room.height));
    whole.push(`--${key}-up:${Math.ceil(out)}px;--${key}-low:${Math.ceil(deep)}px`);
    for (const [c, b] of boxes) {
      vars.get(c)!.push(`--${key}l:${pct(b.left / room.width)};--${key}w:${pct(b.width / room.width)};--${key}b:calc(${pct(b.part)} + ${b.extra + 6}px)${b.align === 'right' ? `;--${key}a:right` : ''}`);
      if (key === 's') taken.push({ x0: b.left, x1: b.left + b.width, y0: b.part * room.height + b.extra, y1: b.part * room.height + b.extra + 16 + b.lines * LINE.s });
    }
    for (const { c, at, width } of low) vars.get(c)!.push(`--${key}l:${pct((at.right ? at.to - width : at.from) / room.width)};--${key}w:${pct(width / room.width)}`);
  }
  const words = (c: Callout) => { const { head, more } = headline(c.text); return `<b>${esc(head)}</b>${more ? `<span class="rest"> ${esc(more)}</span>` : ''}`; };
  const html = list.map((c) => {
    if (under.includes(c)) return `<p class="${cls('told low', rooms.w.below(c)!.right && 'right', ...hidden.get(c)!)}" style="${vars.get(c)!.join(';')};top:calc(${pct(rooms.w.zero)} + 8px)">${words(c)}</p>`;
    const [a, b] = rooms.w.span(c), at = pct(a / rooms.w.width), point = drop?.(c);
    return `<p class="${cls('told', ...hidden.get(c)!)}" style="${vars.get(c)!.join(';')}">${words(c)}</p>` + (point === undefined || c.to
      ? `<i class="${cls('reach', ...hidden.get(c)!)}" style="${vars.get(c)!.join(';')};--from:${at};--wide:${pct((b - a) / rooms.w.width)}"></i>`
      : `<i class="${cls('fall', ...hidden.get(c)!)}" style="${vars.get(c)!.join(';')};--from:${at};--point:${pct(point)}"></i>`);
  }).join('');
  return {
    html, taken, className: cls('has-told', ...names), style: whole.join(';'),
    list: `<ol class="${cls('told-list', ...names)}">${list.map((c) => { const { head, more } = headline(c.text); return `<li class="${cls(!more && 'said', ...hidden.get(c)!)}"><b>${esc(years(c))}</b> <span class="head">${esc(head)}</span>${more ? ` ${esc(more)}` : ''}</li>`; }).join('')}</ol>`,
  };
}
