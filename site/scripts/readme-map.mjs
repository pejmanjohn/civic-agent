/* The two pictures of the repository and the first line of its README, in the words of site.config.ts. The pictures are drawn from a finished
   build, so they show the map of the home page as it is that day:
     ../docs/map.png     at the top of the README
     ../docs/social.png  what a link to the repository looks like in a message. GitHub only takes it by hand, in the
                         repository's settings under "Social preview"
     npm run build:fast && npm run readme-map
   DIST names another build. OUT names another folder, and leaves the README alone. */
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import sharp from 'sharp';
import { site } from '../site.config.ts';
import { balance, besley, franklin, shape, wide as wideOf } from '../src/lib/lettering.ts';

const folder = resolve(import.meta.dirname, '..'), dist = resolve(folder, process.env.DIST ?? 'dist'), out = resolve(folder, process.env.OUT ?? '../docs');
const need = ['index.html', 'map/lights-off.webp', 'map/lights-on.webp'].map((f) => join(dist, f)), gone = need.find((f) => !existsSync(f));
if (gone) { console.error(`There is no ${gone}. Build the site first: npm run build:fast`); process.exit(1); }

const NIGHT = '#10231a', INK = '#e4eedf', QUIET = '#aac0b0';
const html = readFileSync(need[0], 'utf8'), frame = /<svg[^>]*viewBox="([^"]+)"[^>]*aria-label="Map of the United States/.exec(html)?.[1], states = [...html.matchAll(/<path id="m-[a-z]{2}" d="([^"]+)"/g)].map((m) => m[1]);
if (!frame || states.length !== 56) { console.error(`The home page has ${states.length} of 56 states, so its map has changed. Change scripts/readme-map.mjs to fit.`); process.exit(1); }
const [, , across, down] = frame.split(' ').map(Number);

/** The home page's map without its page, this many pixels wide. */
async function map(width) {
  const height = Math.round((width * down) / across), land = Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="${frame}" width="${width}" height="${height}"><g fill="#14291f" stroke="#35523f" stroke-width=".8">${states.map((d) => `<path d="${d}"/>`).join('')}</g></svg>`);
  const lights = await Promise.all(need.slice(1).map((f) => sharp(f).resize(width, height).png().toBuffer()));
  return { width, height, picture: await sharp(land).composite(lights.map((input) => ({ input }))).png().toBuffer() };
}
const save = async (name, svg, layers) => {
  const file = join(out, name), png = await sharp(await sharp(Buffer.from(svg)).composite(layers).png().toBuffer()).png({ palette: true, colours: 128, compressionLevel: 9 }).toBuffer();
  mkdirSync(out, { recursive: true });
  writeFileSync(file, png);
  console.log(`Wrote ${file}, ${Math.round(png.length / 1024)} KB`);
};

/** Letters of the size that fills this width. */
const fit = (text, style, width) => ({ ...style, size: (style.size * width) / wideOf(text, style) });
const big = { font: besley[800], size: 100, color: INK, tracking: -0.04 }, line = { font: franklin[500], size: 34, color: INK };

/* The words of the first screen, and the ones under the map there. Without those most readers took it for a picture of where people live. */
{
  const W = 1600, EDGE = 58, m = await map(1540), top = 262, H = top + m.height + 84, under = { ...line, color: QUIET }, says = 'Each light is a place. Bright ones have more to read.';
  const words = shape(site.mission, EDGE, 136, fit(site.mission, big, W - 2 * EDGE)) + shape(site.tagline, EDGE, 218, fit(site.tagline, line, W - 2 * EDGE)) + shape(says, (W - wideOf(says, under)) / 2, H - 38, under);
  await save('map.png', `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}"><rect width="${W}" height="${H}" rx="22" fill="${NIGHT}"/>${words}</svg>`, [{ input: m.picture, left: Math.round((W - m.width) / 2), top }]);
}
/* GitHub shows it at 1280 by 640 and other sites cut a little off its sides, so nothing that matters stands near an edge. */
{
  const W = 1280, H = 640, EDGE = 64, m = await map(676);
  const said = balance([{ text: site.tagline, style: line }], 470).map((words, i) => { let x = EDGE; return words.map((w) => { x += w.space; const s = shape(w.text, x, 352 + i * 46, w.style); x += w.width; return s; }).join(''); }).join('');
  await save('social.png', `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}"><rect width="${W}" height="${H}" fill="${NIGHT}"/>${shape(site.name, EDGE, 92, { font: besley[900], size: 40, color: INK, tracking: -0.035 })}${shape(site.mission, EDGE, 204, fit(site.mission, big, W - 2 * EDGE))}</svg>`, [{ input: m.picture, left: W - m.width - 30, top: 220 }, { input: Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}">${said}</svg>`), left: 0, top: 0 }]);
}
/* The first line of the README says the same. */
if (!process.env.OUT) { const file = resolve(folder, '../README.md'), text = readFileSync(file, 'utf8'); writeFileSync(file, text.replace(/^\*\*.+\*\*$/m, () => `**${site.mission} ${site.tagline.replaceAll('’', "'")}**`)); }
