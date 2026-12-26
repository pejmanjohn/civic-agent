/* What the link to an answer looks like in a message: where it is, our question, and the answer as large as it fits. On
   lamp yellow, because an answer is a light that is on. Drawn when somebody asks for it. No Node, no Astro and no database
   here, because the Worker runs it. */
import { verdict, type Answer } from './answer.ts';
import { Canvas, wide, type Color, type Face } from './draw.ts';

const LAMP: Color = [255, 226, 154], NIGHT: Color = [16, 35, 26], PALE: Color = [232, 240, 224], BLUE: Color = [31, 53, 214], SOFT: Color = [65, 64, 31], DIM: Color = [157, 184, 167];
const W = 1200, H = 630, EDGE = 60, FULL = W - 2 * EDGE;
interface Word { text: string; hot: boolean }

/** Words, and which of them are the number. */
const words = (say: string): Word[] => say.split('**').flatMap((part, i) => part.split(' ').filter(Boolean).map((text) => ({ text, hot: i % 2 === 1 })));
const long = (line: Word[], face: Face, size: number) => wide(line.map((w) => w.text).join(' '), face, size);
function lines(all: Word[], face: Face, size: number, width: number): Word[][] {
  const out: Word[][] = [[]];
  for (const w of all) { const line = out.at(-1)!; if (line.length && long([...line, w], face, size) > width) out.push([w]); else line.push(w); }
  return out;
}
/** As few lines as it takes, and as even as they can be. */
function even(all: Word[], face: Face, size: number, width: number): Word[][] {
  const n = lines(all, face, size, width).length;
  let low = width / 2, high = width;
  while (n > 1 && high - low > 6) { const mid = (low + high) / 2; if (lines(all, face, size, mid).length <= n) high = mid; else low = mid; }
  return lines(all, face, size, high);
}
/** The largest size at which it fits a box. */
function fit(all: Word[], face: Face, width: number, height: number, most: number, least: number, lead: number): { size: number; set: Word[][] } {
  for (let size = most; ; size -= 2) { const set = even(all, face, size, width); if (size <= least || (set.length * size * lead <= height && set.every((l) => long(l, face, size) <= width))) return { size, set }; }
}

export function answerPicture(a: Answer, deflate: (data: Uint8Array) => Uint8Array): Uint8Array {
  const lit = a.kind === 'answer', ink = lit ? NIGHT : PALE, soft = lit ? SOFT : DIM, hot = lit ? BLUE : LAMP, c = new Canvas(W, H, lit ? LAMP : NIGHT);
  const write = (set: Word[][], y: number, face: Face, size: number, lead: number) => { set.forEach((line, i) => { let x = EDGE; line.forEach((w, k) => { x = c.text(`${w.text}${k < line.length - 1 ? ' ' : ''}`, x, y + size * 0.8 + i * size * lead, face, size, w.hot ? hot : ink); }); }); return y + set.length * size * lead; };
  const foot = H - 52, p = a.place, { big, rest } = a.unchecked ? { big: '', rest: 'There is one count, and nobody has checked it. The page says how sure it is.' } : verdict(a);
  let y = 50;
  if (p) { c.text(p.id.includes('/') ? `${p.name}, ${p.state}` : p.name, EDGE, y + 24, 'strong', 30, soft); y += 48; }
  const q = fit(words(a.question), 'light', FULL, 118, 56, 38, 1.1);
  y = write(q.set, y, 'light', q.size, 1.1) + 16;
  c.text('civic.sh', EDGE, foot, 'heavy', 38, ink);
  const from = a.source ? `${a.source.name}${a.as_of ? `, ${a.as_of}` : ''}` : '', small = from && wide(from, 'text', 25) > FULL - 220 ? a.source!.name : from;
  if (small) c.text(small, W - EDGE - wide(small, 'text', 25), foot, 'text', 25, soft);
  /* What it stands beside goes under it, because that is what people send it for. No amount that nobody has confirmed. */
  const beside = lit && !a.unchecked && a.line && a.line.length <= 150 && !/\babout \$/.test(a.line) ? fit(words(a.line.replaceAll('**', '')), 'text', FULL, 84, 32, 25, 1.3) : undefined, tall = beside ? beside.set.length * beside.size * 1.3 + 14 : 0, room = foot - 58 - tall - y;
  let end: number;
  if (big) {
    const b = fit(words(big), 'heavy', FULL, room * 0.54, 200, 84, 1), under = write(b.set, y, 'heavy', b.size, /[,$]/.test(big) ? 1.03 : 0.98), s = fit(words(rest), 'heavy', FULL, foot - 58 - tall - under, 72, 34, 1.06);
    end = write(s.set, under, 'heavy', s.size, 1.06);
  } else { const s = fit(words(rest), 'heavy', FULL, room, 112, 44, 1.04); end = write(s.set, y, 'heavy', s.size, 1.04); }
  if (beside) write(beside.set, end + 14, 'text', beside.size, 1.3);
  return c.png(deflate);
}
