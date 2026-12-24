/* Share images, drawn at build time from the same type, colors and bar as the page.
   Letters become shapes here, so the image does not depend on fonts installed on the build machine. */
import { createRequire } from 'node:module';
import * as fontkit from 'fontkit';
import sharp from 'sharp';
import type { MoneyBar } from '../charts/index.ts';
import type { Part } from './text.ts';

const files = createRequire(import.meta.url);
/* One file per weight. The variable fonts the pages use cannot be read at a set weight here. */
const face = (family: string, weight: number) => fontkit.openSync(files.resolve(`@fontsource/${family}/files/${family}-latin-${weight}-normal.woff`));
const regular = face('besley', 400), heavy = face('besley', 800), black = face('besley', 900), franklin = face('libre-franklin', 500);

const INK = '#10231a', INK2 = '#3d5347', PAPER = '#dfe9da', BLUE = '#1f35d6', MID = '#5c7c67', REST = '#c3d3c0';
const W = 1200, H = 630, EDGE = 56, BAR = 104;

type Font = ReturnType<typeof fontkit.openSync>;

interface Style { font: Font; size: number; color: string; tracking?: number }

const wide = (text: string, s: Style) => {
  const run = s.font.layout(text);
  return (run.positions.reduce((n, p) => n + p.xAdvance, 0) / s.font.unitsPerEm) * s.size + (s.tracking ?? 0) * s.size * text.length;
};

function shape(text: string, x: number, y: number, s: Style): string {
  const run = s.font.layout(text), scale = s.size / s.font.unitsPerEm;
  let at = x, out = '';
  run.glyphs.forEach((g, i) => {
    const d = g.path.toSVG();
    if (d) out += `<path transform="translate(${at.toFixed(2)} ${y.toFixed(2)}) scale(${scale.toFixed(5)} ${(-scale).toFixed(5)})" d="${d}"/>`;
    at += run.positions[i].xAdvance * scale + (s.tracking ?? 0) * s.size;
  });
  return `<g fill="${s.color}">${out}</g>`;
}

interface Word { text: string; style: Style; width: number; space: number }

/** The same number of lines, as even as they can be. */
function balance(block: { text: string; style: Style }[], width: number): Word[][] {
  const lines = wrap([block], width).length;
  let low = width * 0.4, high = width;
  while (high - low > 8) { const mid = (low + high) / 2; if (wrap([block], mid).length <= lines) high = mid; else low = mid; }
  return wrap([block], high);
}

/** Break styled runs into lines. A forced break comes between the question and the answer. */
function wrap(blocks: { text: string; style: Style }[][], width: number): Word[][] {
  const lines: Word[][] = [];
  for (const block of blocks) {
    let line: Word[] = [], used = 0;
    /* Runs meet without a space when punctuation follows a number, so split on spaces only. */
    const words: Word[][] = [];
    let open = false;
    for (const run of block) run.text.replace(/(\$[\d.,]+) (billion|million)/g, '$1\u00a0$2').split(/( )/).forEach((piece) => {
      if (piece === ' ') { open = false; return; }
      if (!piece) return;
      const word = { text: piece, style: run.style, width: wide(piece, run.style), space: wide(' ', run.style) };
      if (open) words.at(-1)!.push(word); else words.push([word]);
      open = true;
    });
    for (const word of words) {
      const w = word.reduce((n, p) => n + p.width, 0);
      if (line.length && used + word[0].space + w > width) { lines.push(line); line = []; used = 0; }
      word.forEach((p, i) => { const space = i === 0 && line.length ? p.space : 0; line.push({ ...p, space }); used += space + p.width; });
    }
    if (line.length) lines.push(line);
  }
  return lines;
}

export async function shareImage({ name, question, answer, bar }: { name: string; question: string; answer: Part[]; bar?: MoneyBar }): Promise<Buffer> {
  const room = H - BAR - 118 - 62;
  let lines: Word[][] = [], size = 76;
  for (; size > 26; size -= 2) {
    const q = { font: regular, size, color: INK, tracking: -0.024 }, a = { ...q, font: heavy };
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
    const style = { font: franklin, size: 21, color: INK2 };
    while (wide(words, style) > W - EDGE * 2 && style.size > 14) style.size -= 0.5;
    caption = shape(words, EDGE, H - BAR - 20, style);
  }
  const mark = shape(name, EDGE, 72, { font: black, size: 36, color: INK, tracking: -0.035 });
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}"><rect width="${W}" height="${H}" fill="${PAPER}"/><rect y="${H - BAR}" width="${W}" height="${BAR}" fill="${bar ? REST : INK}"/>${slices}${mark}${text}${caption}</svg>`;
  return sharp(Buffer.from(svg)).png({ palette: true, colours: 64, compressionLevel: 9 }).toBuffer();
}

/** The mark on its own, for a phone's home screen. */
export const icon = () => sharp(Buffer.from(
  `<svg xmlns="http://www.w3.org/2000/svg" width="180" height="180" viewBox="0 0 32 32"><path fill="${PAPER}" d="M0 0h32v32H0z"/><path fill="${BLUE}" d="M3 5h11v22H3z"/><path fill="${INK}" d="M15.500 5h5v22h-5zM22 5h3v22h-3zM26.500 5h1.500v22h-1.500z"/></svg>`,
)).png({ palette: true }).toBuffer();
