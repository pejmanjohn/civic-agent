/* The pictures people see when an address is pasted into a message: the country at night, a state, or a place. */
import sharp from 'sharp';
import { dots, rows, states } from '../country/db.ts';
import { cone } from '../country/geo.ts';
import { LIGHT, litHeadline } from '../country/lit.ts';
import { draw, FRAME, lights, nightFile, spot, statePath } from '../country/map.ts';
import { mapOf } from '../country/near.ts';
import { newsOf } from '../country/news.ts';
import { order, thing } from '../country/records.ts';
import type { Card } from '../country/types.ts';
import { inWords, lead, list, num, upper } from '../country/words.ts';
import { balance, besley, franklin, shape, wide as wideOf } from './lettering.ts';

const W = 1200, H = 630, EDGE = 56, NIGHT = '#10231a', INK = '#e4eedf', QUIET = '#aac0b0', LAMP = '#ffe29a';
const png = (svg: string) => sharp(Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink" width="${W}" height="${H}">${svg}</svg>`)).png({ palette: true, colours: 128, compressionLevel: 9 }).toBuffer();
const name = shape('civic.sh', EDGE, 74, { font: besley[900], size: 36, color: INK, tracking: -0.035 });

/** A light line and a heavy line, as large as fits, from `top` down. */
function lines(question: string, answer: string, top: number, width: number, height: number, most = 78): string {
  for (let size = most; ; size -= 2) {
    const q = { font: besley[400], size, color: INK, tracking: -0.026 }, set = [[{ text: question, style: q }], [{ text: answer, style: { ...q, font: besley[800] } }]].flatMap((b) => balance(b, width));
    if (set.length * size * 1.06 > height && size > 26) continue;
    return set.map((line, i) => { let x = EDGE; return line.map((w) => { x += w.space; const out = shape(w.text, x, top + size * 0.92 + i * size * 1.06, w.style); x += w.width; return out; }).join(''); }).join('');
  }
}

let map: Promise<string> | undefined;
/** The map as pixels, once, because every state's picture and the home page's use it. */
const country = () => (map ??= (async () => {
  const wide = 900, high = Math.round((wide * FRAME[3]) / FRAME[2]), [off, on] = await Promise.all([lights(dots(), false), lights(dots(), true)]);
  const shapes = states().map((s) => `<path d="${statePath(s.id)}" fill="${s.lit / s.all > 0.3 ? '#4d4c2b' : '#162d21'}" stroke="${s.lit / s.all >= 0.1 ? LAMP : '#3d5a49'}" stroke-width="${s.lit / s.all >= 0.1 ? 1.6 : 0.8}"/>`).join('');
  const base = await sharp(Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="${FRAME.join(' ')}" width="${wide * 2}" height="${high * 2}">${shapes}</svg>`)).toBuffer();
  const [a, b] = await Promise.all([off, on].map((p) => sharp(p).resize(wide * 2, high * 2).toBuffer()));
  /* Two passes, because sharp makes a picture smaller before it lays anything on top. */
  const whole = await sharp(await sharp(base).resize(wide * 2, high * 2).png().toBuffer()).composite([{ input: a }, { input: b }]).png().toBuffer();
  return (await sharp(whole).resize(wide, high).png().toBuffer()).toString('base64');
})());

export async function countryPicture(question = LIGHT, answer = litHeadline()): Promise<Buffer> {
  return png(`<rect width="${W}" height="${H}" fill="${NIGHT}"/><image x="450" y="104" width="746" height="440" href="data:image/png;base64,${await country()}"/>${name}${lines(question, answer, 158, 420, 400, 58)}`);
}

/** The map on paper, for the README. scripts/readme-map.mjs puts it in docs/. */
export async function paperPicture(): Promise<Buffer> {
  const w = 1600, wide = 1480, high = Math.round((wide * FRAME[3]) / FRAME[2]), top = 176, h = top + high + 40, dark = '#10231a';
  const [off, on] = await Promise.all([draw(dots(), false, [92, 124, 103]), draw(dots(), true, [16, 35, 26])]), order = states().toSorted((a, b) => a.lit / a.all - b.lit / b.all);
  const shapes = order.map((s) => `<path d="${statePath(s.id)}" fill="${LAMP}" fill-opacity="${(s.lit / s.all).toFixed(2)}" stroke="${s.lit / s.all >= 0.1 ? dark : '#a3b8a4'}" stroke-width="${s.lit / s.all >= 0.1 ? 1.6 : 0.8}"/>`).join('');
  const at = `x="${(w - wide) / 2}" y="${top}" width="${wide}" height="${high}"`, say = (text: string, x: number, weight: 400 | 800) => shape(text, x, 116, { font: besley[weight], size: 60, color: dark, tracking: -0.026 });
  const first = LIGHT, style = { font: besley[400], size: 60, color: dark, tracking: -0.026 };
  const picture = (p: Buffer) => `<image ${at} href="data:image/png;base64,${p.toString('base64')}"/>`, layers = await Promise.all([off, on].map((p) => sharp(p).png().toBuffer()));
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}"><rect width="${w}" height="${h}" fill="#dfe9da"/>${say(first, 60, 400)}${say(litHeadline(), 60 + wideOf(first, style) + 18, 800)}<svg ${at} viewBox="${FRAME.join(' ')}"><rect x="${FRAME[0]}" y="${FRAME[1]}" width="${FRAME[2]}" height="${FRAME[3]}" fill="none"/>${shapes}</svg>${layers.map(picture).join('')}</svg>`;
  return sharp(Buffer.from(svg)).png({ palette: true, colours: 96, compressionLevel: 9 }).toBuffer();
}

export async function statePicture(id: string): Promise<Buffer> {
  const s = states().find((x) => x.id === id)!, m = mapOf(id), high = 560, wide = Math.min(640, (high * m.width) / m.height), tall = (wide * m.height) / m.width;
  const inner = nightFile(m).replace(/^<svg [^>]*>/, `<svg x="${W - wide - 24}" y="${(H - tall) / 2}" width="${wide}" height="${tall}" viewBox="0 0 ${m.width} ${m.height}">`);
  const count = shape(s.lit ? `${num(s.lit)} of ${num(s.all)} places ${s.lit === 1 ? 'is' : 'are'} on` : `${num(s.all)} ${s.all === 1 ? 'place' : 'places'}, none on yet`, EDGE, H - 52, { font: franklin[500], size: 25, color: QUIET });
  return png(`<rect width="${W}" height="${H}" fill="${NIGHT}"/>${inner}${name}${lines(s.name + '.', s.lit * 4 >= s.all * 3 ? 'The lights are on.' : m.few.length && m.few.length < 4 ? `${upper(inWords(m.few.length))} ${m.few.length === 1 ? 'light is' : 'lights are'} on: ${list(m.few.map((f) => f.name))}.` : s.lit ? 'Some lights are on.' : 'Light up your town.', 150, W - wide - EDGE - 60, 330, 84)}${count}`);
}

/** A place with a record of its own: its news, and its light on the state's map. The neighbors can post it too. */
export async function placePicture(id: string): Promise<Buffer> {
  const d = dots().find((x) => x.id === id)!, s = states().find((x) => x.id === d.state)!, m = mapOf(d.state), high = 600, wide = Math.min(600, (high * m.width) / m.height), tall = (wide * m.height) / m.width, left = W - wide - 24, top = (H - tall) / 2, p = spot(d), k = wide / m.width;
  const inner = nightFile(m).replace(/^<svg [^>]*>/, `<svg x="${left}" y="${top}" width="${wide}" height="${tall}" viewBox="0 0 ${m.width} ${m.height}">`), [x, y] = p ? cone(m.cone)(...p) : [0, 0], cx = left + x * k, cy = top + y * k;
  const ring = p ? `<circle cx="${cx}" cy="${cy}" r="30" fill="${LAMP}" opacity=".22"/><circle cx="${cx}" cy="${cy}" r="9" fill="${LAMP}"/><circle cx="${cx}" cy="${cy}" r="21" fill="none" stroke="${LAMP}" stroke-width="2.5"/>` : '';
  const [n] = newsOf(id), [row] = rows<{ json: string }>('SELECT json FROM cards WHERE id = ?', id), card = JSON.parse(row.json) as Card, here = order.filter((r) => card.squares[r]?.own === 'loaded');
  const under = `${d.name}, ${s.name}. ${upper(list(here.map(thing)))} from the official record.`, says = n ? lines(n.question, lead(n.answer)[0].replaceAll('**', ''), 146, W - wide - EDGE - 70, 370, 66) : lines(`${d.name}, ${s.name}`, 'is on.', 146, W - wide - EDGE - 70, 370, 66);
  const small = balance([{ text: under, style: { font: franklin[500], size: 23, color: QUIET } }], W - wide - EDGE - 60).map((line, i) => { let at = EDGE; return line.map((w) => { at += w.space; const out = shape(w.text, at, H - 74 + i * 30, w.style); at += w.width; return out; }).join(''); }).join('');
  return png(`<rect width="${W}" height="${H}" fill="${NIGHT}"/>${inner}${ring}${name}${says}${small}`);
}
