/* Takes the outlines of the letters the share pictures need out of the fonts, into src/country/letters.json, so that a
   picture can be drawn where there are no fonts: in the Worker. Run it again when a font changes: node scripts/letters.mjs */
import { writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import * as fontkit from 'fontkit';

const files = createRequire(import.meta.url), face = (family, weight) => fontkit.openSync(files.resolve(`@fontsource/${family}/files/${family}-latin-${weight}-normal.woff`));
const LETTERS = [...Array(95).keys()].map((i) => String.fromCharCode(32 + i)).join('') + 'áéíñóúüÁÉÍÑÓÚÜ’“”·', UNITS = 1000;
const FACES = { light: face('besley', 400), heavy: face('besley', 800), text: face('libre-franklin', 500), strong: face('libre-franklin', 700) };
const out = {};
for (const [name, font] of Object.entries(FACES)) {
  const k = UNITS / font.unitsPerEm, n = (v) => Math.round(v * k);
  out[name] = Object.fromEntries([...LETTERS].flatMap((c) => {
    if (!font.hasGlyphForCodePoint(c.codePointAt(0))) return [];
    const g = font.glyphForCodePoint(c.codePointAt(0));
    /* M x y, L x y, Q x1 y1 x y, C x1 y1 x2 y2 x y, Z. Whole units, up is up. */
    return [[c, [n(g.advanceWidth), g.path.commands.map(({ command, args }) => ({ moveTo: 'M', lineTo: 'L', quadraticCurveTo: 'Q', bezierCurveTo: 'C', closePath: 'Z' })[command] + args.map(n).join(' ')).join('')]]];
  }));
}
const file = new URL('../src/country/letters.json', import.meta.url);
writeFileSync(file, JSON.stringify(out));
console.log(Object.entries(out).map(([k, v]) => `${k} ${Object.keys(v).length}`).join(', '), `${Math.round(JSON.stringify(out).length / 1024)} KB`);
