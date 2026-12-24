/* Setting type at build time, with the same faces the pages use. Letters can become shapes, so a picture does
   not depend on fonts installed on the build machine. Share images and story slides are both set here. */
import { createRequire } from 'node:module';
import * as fontkit from 'fontkit';

const files = createRequire(import.meta.url);
/* One file per weight. The variable fonts the pages use cannot be read at a set weight here. */
const face = (family: string, weight: number) => fontkit.openSync(files.resolve(`@fontsource/${family}/files/${family}-latin-${weight}-normal.woff`));
export const besley = { 400: face('besley', 400), 800: face('besley', 800), 900: face('besley', 900) };
export const franklin = { 500: face('libre-franklin', 500), 700: face('libre-franklin', 700) };

export type Font = ReturnType<typeof fontkit.openSync>;

export interface Style { font: Font; size: number; color: string; tracking?: number }

export const wide = (text: string, s: Style) => {
  const run = s.font.layout(text);
  return (run.positions.reduce((n, p) => n + p.xAdvance, 0) / s.font.unitsPerEm) * s.size + (s.tracking ?? 0) * s.size * text.length;
};

export function shape(text: string, x: number, y: number, s: Style): string {
  const run = s.font.layout(text), scale = s.size / s.font.unitsPerEm;
  let at = x, out = '';
  run.glyphs.forEach((g, i) => {
    const d = g.path.toSVG();
    if (d) out += `<path transform="translate(${at.toFixed(2)} ${y.toFixed(2)}) scale(${scale.toFixed(5)} ${(-scale).toFixed(5)})" d="${d}"/>`;
    at += run.positions[i].xAdvance * scale + (s.tracking ?? 0) * s.size;
  });
  return `<g fill="${s.color}">${out}</g>`;
}

export interface Word { text: string; style: Style; width: number; space: number }

/** The same number of lines, as even as they can be. */
export function balance(block: { text: string; style: Style }[], width: number): Word[][] {
  const lines = wrap([block], width).length;
  let low = width * 0.4, high = width;
  while (high - low > 8) { const mid = (low + high) / 2; if (wrap([block], mid).length <= lines) high = mid; else low = mid; }
  return wrap([block], high);
}

/** Break styled runs into lines. A forced break comes between the question and the answer. */
export function wrap(blocks: { text: string; style: Style }[][], width: number): Word[][] {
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
