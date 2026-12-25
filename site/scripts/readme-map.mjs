/* The two pictures of the repository, drawn from a finished build, so they show the map of the home page as it is that day:
     ../docs/map.png     at the top of the README
     ../docs/social.png  what a link to the repository looks like in a message. GitHub only takes it by hand, in the
                         repository's settings under "Social preview"
     npm run build:fast && npm run readme-map
   DIST names another build, and OUT another folder. */
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import sharp from 'sharp';
import { balance, besley, shape, wide as wideOf } from '../src/lib/lettering.ts';

const site = resolve(import.meta.dirname, '..'), dist = resolve(site, process.env.DIST ?? 'dist'), out = resolve(site, process.env.OUT ?? '../docs');
const need = ['index.html', 'map/lights-off.webp', 'map/lights-on.webp'].map((f) => join(dist, f)), gone = need.find((f) => !existsSync(f));
if (gone) { console.error(`There is no ${gone}. Build the site first: npm run build:fast`); process.exit(1); }

const NIGHT = '#10231a', INK = '#e4eedf', LAMP = '#ffe29a';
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

/* The words are the ones under the map on the home page. Without them most readers took it for a picture of where people live. */
{
  const W = 1600, m = await map(1540), top = 128, H = top + m.height + 26, light = { font: besley[400], size: 56, color: INK, tracking: -0.024 }, heavy = { ...light, font: besley[800], color: LAMP }, first = 'Each light is a place.', x = 58;
  const words = shape(first, x, 98, light) + shape('Bright ones have more to read.', x + wideOf(first, light) + 16, 98, heavy);
  await save('map.png', `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}"><rect width="${W}" height="${H}" rx="22" fill="${NIGHT}"/>${words}</svg>`, [{ input: m.picture, left: Math.round((W - m.width) / 2), top }]);
}
/* GitHub shows it at 1280 by 640 and other sites cut a little off its sides, so nothing that matters stands near an edge. */
{
  const W = 1280, H = 640, EDGE = 64, m = await map(780), light = { font: besley[400], size: 52, color: INK, tracking: -0.026 }, heavy = { ...light, font: besley[800], color: LAMP };
  const lines = [...balance([{ text: 'Ask anything about your city, county, schools or state.', style: light }], 420), ...balance([{ text: 'Answers from official records.', style: heavy }], 470)];
  const said = lines.map((line, i) => { let x = EDGE; return line.map((w) => { x += w.space; const s = shape(w.text, x, 220 + i * 58, w.style); x += w.width; return s; }).join(''); }).join('');
  await save('social.png', `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}"><rect width="${W}" height="${H}" fill="${NIGHT}"/>${shape('civic.sh', EDGE, 104, { font: besley[900], size: 44, color: INK, tracking: -0.035 })}</svg>`, [{ input: m.picture, left: W - m.width - 42, top: Math.round((H - m.height) / 2) + 6 }, { input: Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}">${said}</svg>`), left: 0, top: 0 }]);
}
