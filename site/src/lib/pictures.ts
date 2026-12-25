/* The pictures people see when an address is pasted into a message: the country at night, a state, or a place. */
import sharp from 'sharp';
import { dots, states } from '../country/db.ts';
import { cone } from '../country/geo.ts';
import { LIGHT, litHeadline } from '../country/lit.ts';
import { draw, FRAME, lights, nightFile, spot, statePath } from '../country/map.ts';
import { mapOf } from '../country/near.ts';
import { short } from '../lib/format.ts';
import type { Chart } from '../charts/types.ts';
import { chartOf, headlineOf, newsOf } from '../country/news.ts';
import { docName, find, github } from '../country/sources.ts';
import { sides } from '../country/votes.ts';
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

/* ---------- a place, by day: the one thing worth knowing ---------- */

const PAPER = '#dfe9da', DARK = '#10231a', SOFT = '#3d5347', BLUE = '#1f35d6', BAR = '#5c7c67';
/** Text from `top` down, as large as fits, with the number of the answer in another color. */
function news(question: string, answer: string, { top, width, height, most = 62, ink = DARK, hot = BLUE }: { top: number; width: number; height: number; most?: number; ink?: string; hot?: string }): string {
  const runs = answer.split('**').map((text, i) => ({ text, n: i % 2 === 1 })).filter((r) => r.text);
  for (let size = most; ; size -= 2) {
    const q = { font: besley[400], size, color: ink, tracking: -0.026 }, a = { ...q, font: besley[800] }, set = [...balance([{ text: question, style: q }], width), ...balance(runs.map((r) => ({ text: r.text, style: r.n ? { ...a, color: hot } : a })), width)];
    if (set.length * size * 1.08 > height && size > 28) continue;
    return set.map((line, i) => { let x = EDGE; return line.map((w) => { x += w.space; const out = shape(w.text, x, top + size * 0.9 + i * size * 1.08, w.style); x += w.width; return out; }).join(''); }).join('');
  }
}
const small = (text: string, x: number, y: number, width: number, style = { font: franklin[500], size: 22, color: SOFT }) => balance([{ text, style }], width).map((line, i) => { let at = x; return line.map((w) => { at += w.space; const out = shape(w.text, at, y + i * style.size * 1.3, w.style); at += w.width; return out; }).join(''); }).join('');

/** The chart behind the news, drawn large and plain for a picture the size of a thumb. */
function drawing(c: Chart, x: number, top: number, w: number, h: number): string {
  const points = c.series[0].points, value = { font: besley[800], size: 27, color: DARK }, under = { font: franklin[500], size: 21, color: SOFT }, says = (v: number) => short(v, c.unit), most = Math.max(...points.map((p) => p.value));
  const mid = (text: string, at: number, y: number, s: typeof value) => shape(text, at - wideOf(text, s) / 2, y, s);
  if (c.kind === 'columns') {
    const shown = points.slice(points[0].label.length > 5 ? -5 : -6), step = w / shown.length, bar = step * 0.84, high = h - 70;
    return shown.map((p, i) => { const tall = (p.value / most) * high, left = x + i * step + (step - bar) / 2, y = top + 34 + high - tall; return `<rect x="${left}" y="${y}" width="${bar}" height="${tall}" fill="${p.highlight ? BLUE : BAR}"/>${mid(says(p.value), left + bar / 2, y - 12, shown.length > 4 ? { ...value, size: 23 } : value)}${mid(p.label, left + bar / 2, top + h - 4, under)}`; }).join('');
  }
  const shown = points.slice(0, 4), step = h / shown.length;
  return shown.map((p, i) => { const y = top + i * step, long = (p.value / most) * (w - 130); return `${shape(clip(p.sub && p.label.length + p.sub.length < 36 ? `${p.label}, ${p.sub}` : p.label, 44), x, y + 24, { ...under, font: franklin[700], color: DARK })}<rect x="${x}" y="${y + 38}" width="${long}" height="${Math.min(38, step - 58)}" fill="${p.highlight ? BLUE : BAR}"/>${shape(says(p.value), x + long + 12, y + 38 + Math.min(38, step - 58) / 2 + 9, value)}`; }).join('');
}
const clip = (t: string, most: number) => (t.length > most ? `${t.slice(0, most - 1).trimEnd()}…` : t);
/** Everyone's vote, as a circle that says it. */
function votes(all: Map<string, string>, x: number, top: number, w: number): string {
  const said = [...all.values()].filter((s) => s === 'yes' || s === 'no'), fewer = said.filter((s) => s === 'yes').length * 2 < said.length ? 'yes' : 'no', order = said.toSorted((a, b) => Number(b === fewer) - Number(a === fewer)), per = Math.ceil(Math.sqrt(order.length * 1.5)), step = Math.min(w / per, 104), r = step * 0.42;
  return order.map((s, i) => { const cx = x + (i % per) * step + r, cy = top + Math.floor(i / per) * step + r, word = s === 'yes' ? 'Yes' : 'No', st = { font: franklin[700], size: r * 0.62, color: '#fff' }; return `<circle cx="${cx}" cy="${cy}" r="${r}" fill="${s === fewer ? BLUE : BAR}"/>${shape(word, cx - wideOf(word, st) / 2, cy + st.size * 0.35, st)}`; }).join('');
}

/** What the link to a place, or a state with a record of its own, looks like in a message. */
export async function newsPicture(id: string): Promise<Buffer | undefined> {
  const [n] = newsOf(id), s = n && find(n.href.slice(1)), h = s && headlineOf(s);
  if (!n || !s || !h) return undefined;
  const entry = h.entry ? s.entries.find((e) => e.id === h.entry) : undefined, c = chartOf(s), who = entry && sides(entry.text), left = 520, x = 640, w = W - EDGE - x;
  const picture = who ? votes(who, x, 96, w) : c ? drawing(c, x, 74, w, 420) : '';
  if (!picture) return undefined;
  const d = dots().find((p) => p.id === id)!, st = states().find((p) => p.id === d.state)!, by = github(s.meta.added_by), where = id.includes('/') ? `${d.name}, ${st.name}` : d.name;
  const note = who ? `${docName(s, entry!.doc)}.` : [c!.title.endsWith('.') ? c!.title : `${c!.title}.`, c!.note?.replace('The 8 largest', 'The 4 largest')].filter(Boolean).join(' '), mark = { font: besley[900], size: 32, color: DARK, tracking: -0.035 };
  return png(`<rect width="${W}" height="${H}" fill="${PAPER}"/>${news(n.question, lead(n.answer)[0], { top: 62, width: left, height: 400 })}${picture}${shape('civic.sh', EDGE, by ? 548 : 574, mark)}${small(where, EDGE + wideOf('civic.sh', mark) + 18, by ? 546 : 572, left - 130)}${by ? shape(`Lit up by @${by}`, EDGE, 584, { font: franklin[700], size: 23, color: DARK }) : ''}${small(note, x, 546, w)}`);
}

/* ---------- a place, by night: for the person who lit it ---------- */

/** "Boise is lit up. Meridian and Nampa aren't yet." The names are the largest cities close by that are still dark. */
export async function litPicture(id: string): Promise<Buffer> {
  const d = dots().find((x) => x.id === id)!, m = mapOf(d.state), p = spot(d), at = cone(m.cone), [sx, sy] = p ? at(...p) : [m.width / 2, m.height / 2], by = newsOf(id).map((n) => github(find(n.href.slice(1))?.meta.added_by)).find(Boolean);
  const close = dots().filter((x) => x.state === d.state && x.id !== id && (x.kind === 'city' || x.kind === 'town') && x.lat !== null && x.population).map((x) => { const [u, v] = at(x.lon!, x.lat!); return { d: x, u, v, far: Math.hypot(u - sx, v - sy) }; });
  /* Zoomed until a few of the neighbors are in the picture. */
  const large = close.toSorted((a, b) => b.d.population! - a.d.population!), reach = Math.max(34, Math.min(120, close.map((c) => c.far).sort((a, b) => a - b)[11] ?? 80)), k = 300 / reach, inside = large.filter((c) => c.far < reach * 1.05 && c.far > reach * 0.12), dark = inside.filter((c) => !c.d.lit).slice(0, 2).map((c) => c.d.name);
  const cx = 860, cy = 300, view = `<svg x="0" y="0" width="${W}" height="${H}" viewBox="${sx - cx / k} ${sy - cy / k} ${W / k} ${H / k}" preserveAspectRatio="none">${nightFile(m).replace(/^<svg [^>]*>/, '').replace(/<\/svg>$/, '').replaceAll(/stroke-width="([\d.]+)" stroke-linecap/g, (_, v: string) => `stroke-width="${(Number(v) * 4) / k}" stroke-linecap`).replace(/<circle [^>]*\/>/g, '')}</svg>`;
  const own = { font: besley[800], size: 30, color: LAMP }, taken: [number, number, number][] = [[cx, cy + 116, wideOf(d.name, own) / 2 + 6], [cx, cy, 60]], label = { font: franklin[700], size: 23, color: '#cfdfd3' };
  const names = inside.flatMap((c) => { const x = cx + (c.u - sx) * k, y = cy + (c.v - sy) * k, half = wideOf(c.d.name, label) / 2; if (x - half < 560 || x + half > W - 10 || y < 30 || y > H - 20 || taken.some(([a, b, h]) => Math.abs(b - y) < 42 && Math.abs(a - x) < h + half + 8) || taken.length > 7) return []; taken.push([x, y, half]); return [shape(c.d.name, x - half, y - 12, label)]; }).join('');
  const glow = `<circle cx="${cx}" cy="${cy}" r="86" fill="${LAMP}" opacity=".12"/><circle cx="${cx}" cy="${cy}" r="62" fill="${LAMP}" opacity=".16"/><circle cx="${cx}" cy="${cy}" r="44" fill="none" stroke="${LAMP}" stroke-width="3.5"/><circle cx="${cx}" cy="${cy}" r="24" fill="${LAMP}"/>`;
  const says = [[{ text: d.name, style: 400 }, { text: ' is lit up.', style: 800 }], [{ text: dark.length ? `${list(dark)} ${dark.length > 1 ? 'aren’t' : 'isn’t'} yet.` : 'Is your town?', style: 400 }]] as const;
  let words = '';
  for (let size = 68; ; size -= 2) {
    const set = says.flatMap((run) => balance(run.map((r) => ({ text: r.text, style: { font: besley[r.style], size, color: r.style === 800 ? LAMP : INK, tracking: -0.026 } })), 500));
    if (set.length * size * 1.08 > 330 && size > 30) continue;
    words = set.map((line, i) => { let x = EDGE; return line.map((w) => { x += w.space; const out = shape(w.text, x, 150 + size * 0.9 + i * size * 1.08, w.style); x += w.width; return out; }).join(''); }).join('');
    break;
  }
  return png(`<defs><linearGradient id="f"><stop offset=".4" stop-color="${NIGHT}"/><stop offset=".58" stop-color="${NIGHT}" stop-opacity="0"/></linearGradient></defs><rect width="${W}" height="${H}" fill="${NIGHT}"/>${view}<rect width="${W}" height="${H}" fill="url(#f)"/>${names}${glow}${shape(d.name, cx - wideOf(d.name, own) / 2, cy + 118, own)}${name}${words}${by ? shape(`Lit up by @${by}.`, EDGE, 546, { font: franklin[700], size: 24, color: LAMP }) : ''}${shape('Light up yours at civic.sh.', EDGE, 582, { font: franklin[500], size: 24, color: QUIET })}`);
}
