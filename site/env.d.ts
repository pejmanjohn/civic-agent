/// <reference types="astro/client" />

declare module 'fontkit' {
  interface Glyph { advanceWidth: number; path: { toSVG(): string; scale(x: number, y?: number): Glyph['path']; translate(x: number, y: number): Glyph['path'] } }
  interface Run { glyphs: Glyph[]; positions: { xAdvance: number; xOffset: number; yOffset: number }[]; advanceWidth: number }
  interface Font { unitsPerEm: number; layout(text: string): Run; }
  export function openSync(path: string): Font;
}
