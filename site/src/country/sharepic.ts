/* What the link to a place looks like in a message: its name, large, and one number worth knowing, beside places like
   it. A place with no number asks its question. Drawn when somebody asks for it, at /card/<id>.png, so that 90,000
   places can each have one. No Node, no Astro and no database here, because the Worker runs it. */
import { Canvas, wide, type Color, type Face } from './draw.ts';
import { esc, upper } from './words.ts';

export interface Pictured {
  /** "Clermont", and "Indiana" after it. */
  name: string; state: string;
  /** "$109", and "spent on police for each resident". Without them it asks `question`. */
  big?: string; tells?: string;
  /** Two bars, or a sentence under the number. */
  other?: { name: string; says: string }; more?: string;
  question?: string;
  /** "2021. Census Bureau." */
  source?: string;
}

const PAPER: Color = [223, 233, 218], INK: Color = [16, 35, 26], SOFT: Color = [61, 83, 71], BLUE: Color = [31, 53, 214], GREEN: Color = [92, 124, 103];
const W = 1200, H = 630, EDGE = 60, FULL = W - 2 * EDGE;

/** Words in lines no wider than `width`. A word that is too long by itself keeps its line. */
function lines(text: string, face: Face, size: number, width: number): string[] {
  const out: string[] = [];
  let line = '';
  for (const word of text.split(' ')) { const next = line ? `${line} ${word}` : word; if (line && wide(next, face, size) > width) { out.push(line); line = word; } else line = next; }
  return line ? [...out, line] : out;
}
/** The same number of lines, as even as they can be, so no line is a single word. */
function even(text: string, face: Face, size: number, width: number): string[] {
  const n = lines(text, face, size, width).length;
  let low = width / 2, high = width;
  while (n > 1 && high - low > 6) { const mid = (low + high) / 2; if (lines(text, face, size, mid).length <= n) high = mid; else low = mid; }
  return lines(text, face, size, high);
}
/** The largest size at which the text fits in so many lines. */
function fit(text: string, face: Face, width: number, most: number, least: number, rows: number): { size: number; set: string[] } {
  for (let size = most; ; size -= 2) { const set = even(text, face, size, width); if (size <= least || (set.length <= rows && set.every((l) => wide(l, face, size) <= width))) return { size, set }; }
}
const value = (s: string) => Number(/[\d,.]*\d/.exec(s)?.[0].replaceAll(',', '') ?? NaN) * (/billion/.test(s) ? 1e9 : /million/.test(s) ? 1e6 : 1);

export function sharePicture(p: Pictured, deflate: (data: Uint8Array) => Uint8Array): Uint8Array {
  const c = new Canvas(W, H, PAPER), say = (set: string[], x: number, top: number, face: Face, size: number, color: Color, lead = 1.08) => { set.forEach((l, i) => c.text(l, x, top + size * 0.82 + i * size * lead, face, size, color)); return top + set.length * size * lead; };
  /* The name takes the room it needs. A long one gets two lines, and a few tribes three. */
  const name = fit(p.name, 'heavy', FULL, 92, 44, p.name.length > 60 ? 3 : 2);
  let y = say(name.set, EDGE, 52, 'heavy', name.size, INK, 1.04);
  if (p.state) y = say([p.state], EDGE, y + 2, 'light', 40, SOFT);
  const foot = H - 58;
  c.text('civic.sh', EDGE, foot, 'heavy', 36, INK);
  if (p.source) { const s = fit(p.source, 'text', FULL - 190, 24, 18, 1); c.text(s.set[0], W - EDGE - wide(s.set[0], 'text', s.size), foot, 'text', s.size, SOFT); }
  const top = y + 26, room = foot - 50 - top;
  if (!p.big) {
    const q = fit(p.question ?? '', 'light', FULL, 72, 40, 3);
    const at = say(q.set, EDGE, top + 6, 'light', q.size, INK);
    if (p.more) { const m = fit(p.more, 'text', FULL, 32, 24, 2); say(m.set, EDGE, at + 14, 'text', m.size, SOFT, 1.3); }
    return c.png(deflate);
  }
  const half = p.other ? 560 : FULL, big = fit(p.big, 'heavy', half, Math.min(176, room * 0.62), 60, 1), one = fit(p.tells ?? '', 'strong', half, 38, 29, 1), tells = one.set.length === 1 ? one : fit(p.tells ?? '', 'strong', half, name.set.length > 1 ? 28 : 34, 24, 2);
  const at = say(big.set, EDGE, top, 'heavy', big.size, BLUE, 1.02), under = say(tells.set, EDGE, at + (/[gjpqy,$]/.test(p.big) ? big.size * 0.09 : 4), 'strong', tells.size, INK, 1.22);
  if (p.more && under + 34 < foot - 44) { const m = fit(p.more, 'text', half, 27, 20, 2); say(m.set, EDGE, under + 8, 'text', m.size, SOFT, 1.28); }
  if (p.other) {
    const x = 690, w = W - EDGE - x, a = value(p.big), b = value(p.other.says), most = Math.max(a, b), h = Math.min(58, room * 0.2), gap = Math.min(30, room * 0.1);
    [{ who: p.name, says: p.big, v: a, color: BLUE }, { who: p.other.name, says: p.other.says, v: b, color: GREEN }].reduce((yy, r) => {
      const says = wide(r.says, 'heavy', 36), who = fit(r.who, 'strong', w, 26, 18, 1), long = Math.max(4, (r.v / most) * (w - says - 14));
      c.text(who.set.length > 1 ? `${who.set[0]}…` : who.set[0], x, yy + 22, 'strong', who.size, INK);
      c.rect(x, yy + 34, long, h, r.color);
      c.text(r.says, x + long + 14, yy + 34 + h / 2 + 13, 'heavy', 36, INK);
      return yy + 34 + h + gap;
    }, top + 14);
  }
  return c.png(deflate);
}
/** The same in words, for people who can't see it. */
export const pictureWords = (p: Pictured) => esc(upper([`${p.name}${p.state && `, ${p.state}`}.`, p.big ? `${p.big} ${p.tells}.${p.other ? ` ${p.other.name}: ${p.other.says}.` : ''}` : p.question].filter(Boolean).join(' ')));
