/* Share images, drawn at build time from the same type, colors and bar as the page.
   The type is set in lettering.ts. */
import sharp from 'sharp';
import type { MoneyBar } from '../charts/index.ts';
import { balance, besley, franklin, shape, wide, type Word } from './lettering.ts';
import type { Part } from './text.ts';

const INK = '#10231a', INK2 = '#3d5347', PAPER = '#dfe9da', BLUE = '#1f35d6', MID = '#5c7c67', REST = '#c3d3c0';
const W = 1200, H = 630, EDGE = 56, BAR = 104;

export async function shareImage({ name, question, answer, bar }: { name: string; question: string; answer: Part[]; bar?: MoneyBar }): Promise<Buffer> {
  const room = H - BAR - 118 - 62;
  let lines: Word[][] = [], size = 76;
  for (; size > 26; size -= 2) {
    const q = { font: besley[400], size, color: INK, tracking: -0.024 }, a = { ...q, font: besley[800] };
    lines = [[{ text: question, style: q }], answer.map((p) => ({ text: p.text, style: { ...a, color: p.n ? BLUE : INK } }))].flatMap((b) => balance(b, W - EDGE * 2));
    if (lines.length * size * 1.08 <= room) break;
  }
  const text = lines.map((line, i) => {
    let x = EDGE;
    return line.map((w) => { x += w.space; const out = shape(w.text, x, 118 + size * 0.95 + i * size * 1.08, w.style); x += w.width; return out; }).join('');
  }).join('');

  let at = 0, slices = '', caption = '';
  if (bar) {
    for (const s of bar.slices) {
      const x = (at / bar.total) * W, w = Math.min(W - x, (s.value / bar.total) * W);
      at += s.value;
      slices += `<rect x="${x.toFixed(2)}" y="${H - BAR}" width="${Math.max(0, w - (w > 3 ? 1.5 : 0)).toFixed(2)}" height="${BAR}" fill="${s.answer ? BLUE : MID}"/>`;
    }
    const words = bar.caption.replaceAll('**', '').replace('this page', 'this picture');
    const style = { font: franklin[500], size: 21, color: INK2 };
    while (wide(words, style) > W - EDGE * 2 && style.size > 14) style.size -= 0.5;
    caption = shape(words, EDGE, H - BAR - 20, style);
  }
  const mark = shape(name, EDGE, 72, { font: besley[900], size: 36, color: INK, tracking: -0.035 });
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}"><rect width="${W}" height="${H}" fill="${PAPER}"/><rect y="${H - BAR}" width="${W}" height="${BAR}" fill="${bar ? REST : INK}"/>${slices}${mark}${text}${caption}</svg>`;
  return sharp(Buffer.from(svg)).png({ palette: true, colours: 64, compressionLevel: 9 }).toBuffer();
}

/** The mark on its own, for a phone's home screen. */
export const icon = () => sharp(Buffer.from(
  `<svg xmlns="http://www.w3.org/2000/svg" width="180" height="180" viewBox="0 0 32 32"><path fill="${PAPER}" d="M0 0h32v32H0z"/><path fill="${BLUE}" d="M3 5h11v22H3z"/><path fill="${INK}" d="M15.500 5h5v22h-5zM22 5h3v22h-3zM26.500 5h1.500v22h-1.500z"/></svg>`,
)).png({ palette: true }).toBuffer();
