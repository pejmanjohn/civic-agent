/* Draws the maps while the site is built, from the registry and the national database. A point is one
   government that is active today. It sits at its own spot when the registry has one. A district without one
   is put near one of its county's towns, always the same place, and the page says so. */
import sharp from 'sharp';
import countiesFile from 'us-atlas/counties-10m.json';
import statesFile from 'us-atlas/states-albers-10m.json';
import { cone, decode, inside, path, rings, bounds, thin, type Cone, type Point, type Project, type Ring, type Topology } from './geo.ts';
import { dots, type Dot } from './db.ts';

const flat = statesFile as unknown as Topology, round = countiesFile as unknown as Topology;
const FIPS: Record<string, string> = { al: '01', ak: '02', az: '04', ar: '05', ca: '06', co: '08', ct: '09', de: '10', dc: '11', fl: '12', ga: '13', hi: '15', id: '16', il: '17', in: '18', ia: '19', ks: '20', ky: '21', la: '22', me: '23', md: '24', ma: '25', mi: '26', mn: '27', ms: '28', mo: '29', mt: '30', ne: '31', nv: '32', nh: '33', nj: '34', nm: '35', ny: '36', nc: '37', nd: '38', oh: '39', ok: '40', or: '41', pa: '42', ri: '44', sc: '45', sd: '46', tn: '47', tx: '48', ut: '49', vt: '50', va: '51', wa: '53', wv: '54', wi: '55', wy: '56', as: '60', gu: '66', mp: '69', pr: '72', vi: '78' };
export const STATES = Object.keys(FIPS);
const POSTAL = Object.fromEntries(Object.entries(FIPS).map(([s, f]) => [f, s]));

const land = decode(round), outline = Object.fromEntries(round.objects.states.geometries.map((g) => [POSTAL[g.id], rings(g, land)]));
const county = Object.fromEntries(round.objects.counties.geometries.map((g) => [g.id, rings(g, land)]));

/* ---------- where each point goes, as longitude and latitude ---------- */

/** The same number for the same name every time, from 0 to 1. */
function chance(id: string) {
  let h = 2166136261;
  for (let i = 0; i < id.length; i++) h = Math.imul(h ^ id.charCodeAt(i), 16777619);
  return () => { h = Math.imul(h ^ (h >>> 15), 2246822519); h = Math.imul(h ^ (h >>> 13), 3266489917); return ((h ^= h >>> 16) >>> 0) / 4294967296; };
}
const boxes = new Map<Ring[], [number, number, number, number]>();
function somewhere(id: string, area: Ring[], near?: Point[]): Point | undefined {
  /* The Aleutians cross the date line, so a box around them would circle the world. */
  const box = boxes.get(area) ?? bounds(area.map((r) => r.map(([x, y]): Point => [x > 170 ? x - 360 : x, y]))), next = chance(id);
  boxes.set(area, box);
  /* Around a town of the county, thinner further out, the way the people it serves live. */
  if (near?.length) for (let i = 0; i < 40; i++) {
    const [x, y] = near[Math.floor(next() * near.length)], far = next() ** 1.6 * 0.2, turn = next() * 2 * Math.PI, p: Point = [x + (far * Math.cos(turn)) / Math.cos((y * Math.PI) / 180), y + far * Math.sin(turn)];
    if (inside(area, p)) return p;
  }
  for (let i = 0; i < 200; i++) {
    /* The middle of two chances, so a crowded county fades out and doesn't fill to a hard edge. */
    const p: Point = [box[0] + ((next() + next()) / 2) * (box[2] - box[0]), box[1] + ((next() + next()) / 2) * (box[3] - box[1])]; 
    if (inside(area, p)) return p;
  }
  return undefined;
}
/** Which of a place's counties its own point is in. The registry lists them by name. */
export const home = <C extends { geoid: string }>(counties: C[], lat: number | null, lon: number | null): C | undefined =>
  (lat === null || lon === null ? undefined : counties.find((c) => county[c.geoid] && inside(county[c.geoid], [lon, lat]))) ?? counties[0];

/* The Census Bureau's middle of San Francisco counts the Farallon Islands, 19 miles out, and falls in the sea. This is its City Hall. */
const ASHORE: Record<string, Point> = { 'ca/san-francisco': [-122.4193, 37.7793] };
/* Cities that are one with their county. The registry has no spot for them, so they stand in the middle of it. */
const COUNTY_WIDE: Record<string, string> = { 'in/indianapolis': '18097', 'ky/louisville': '21111', 'tn/nashville': '47037', 'ga/augusta': '13245', 'ga/athens': '13059', 'mt/butte-silver-bow': '30093', 'la/terrebonne': '22109', 'ks/greeley-county': '20071' };
/** The middle of the largest piece of a shape. */
function heart(area: Ring[]): Point { const [a, b, c, d] = bounds([area.reduce((x, y) => (y.length > x.length ? y : x))]); return [(a + c) / 2, (b + d) / 2]; }
let towns: Map<string, Dot[]> | undefined;
/** Nothing for a city or town that nobody knows a spot or a county for. A guess would put Milford anywhere in Connecticut. */
export function spot(d: Dot): Point | undefined {
  if (ASHORE[d.id]) return ASHORE[d.id];
  if (COUNTY_WIDE[d.id]) return heart(county[COUNTY_WIDE[d.id]]);
  if (d.lat !== null && d.lon !== null) return [d.lon, d.lat];
  towns ??= Map.groupBy(dots().filter((t) => (t.kind === 'city' || t.kind === 'town') && t.lat !== null && t.lon !== null), (t) => t.county);
  if (!d.county && (d.kind === 'city' || d.kind === 'town')) return undefined;
  const area = (d.county && county[d.county]) || outline[d.state];
  return area && somewhere(d.id, area, d.county ? towns.get(d.county)?.map((t): Point => [t.lon!, t.lat!]) : undefined);
}

/* ---------- the country ---------- */

/** Left, top, width and height of the picture. It takes in the whole Aleutian chain. */
export const FRAME = [-60, 6, 1025, 604] as const;
const K = 1300, X = 487.5, Y = 305;
const lower = cone([29.5, 45.5, -96.6, 38.7, K, X, Y]);
/* The same insets as the borders file, then the five territories in the open water. */
const INSET: Record<string, Project> = {
  ak: cone([55, 65, -154, 58.5, K * 0.35, X - 0.307 * K, Y + 0.201 * K]),
  hi: cone([8, 18, -157, 19.9, K, X - 0.205 * K, Y + 0.212 * K]),
  pr: cone([8, 28, -65.9, 18.2, K, 905, 560]),
  gu: cone([8, 18, 145.3, 17, K * 0.35, 655, 566]),
  as: cone([-18, -8, -169.6, -13, K * 0.5, 712, 570]),
};
INSET.vi = INSET.pr; INSET.mp = INSET.gu;
const TERRITORY = new Set(['pr', 'vi', 'gu', 'mp', 'as']);
/* Two centers in the borders file are given after turning the globe, so shift to match it exactly. */
const nudge: Record<string, Point> = {};
export const place = (state: string, [lon, lat]: Point): Point => { const [x, y] = (INSET[state] ?? lower)(lon, lat), [a, b] = nudge[state] ?? [0, 0]; return [x + a, y + b]; };

const middle = (r: Ring[]): Point => { const [a, b, c, d] = bounds(r); return [(a + c) / 2, (b + d) / 2]; };
const drawn = decode(flat), slim = drawn.map((a) => thin(a, 0.4));
const exact: Record<string, Ring[]> = {}, light: Record<string, Ring[]> = {};
for (const g of flat.objects.states.geometries) { const s = POSTAL[g.id]; exact[s] = rings(g, drawn); light[s] = rings(g, slim); }
for (const s of ['ak', 'hi', 'or']) {
  const mine = middle(outline[s].map((r) => r.map((p) => place(s, p)))), theirs = middle(exact[s]);
  nudge[s] = [theirs[0] - mine[0], theirs[1] - mine[1]];
}
for (const s of STATES) if (!INSET[s]) nudge[s] = nudge.or;
for (const s of TERRITORY) light[s] = exact[s] = outline[s].map((r) => r.map((p) => place(s, p)));

export const statePath = (state: string) => path(light[state], TERRITORY.has(state) ? 0.05 : 1.2);
export const stateBox = (state: string) => bounds(light[state]);

/** Where a place is on the picture, in the units of FRAME. */
export const onMap = (d: Dot): Point | undefined => { const at = d.state === 'tribes' ? undefined : spot(d); return at && place(d.state, at); };

const steps = (lit: number) => (lit >= 6 ? 3 : lit >= 3 ? 2 : lit ? 1 : 0);
const LAMP = [255, 226, 154], DIM = [127, 163, 141], WIDE = 2400;

/** One picture of the points that are off, or of those that are on. Two of them always add up to the whole country. */
const pictures = new Map<boolean, Promise<Buffer>>();
export const lights = (dots: Dot[], on: boolean) => pictures.get(on) ?? pictures.set(on, draw(dots, on)).get(on)!;
async function draw(dots: Dot[], on: boolean): Promise<Buffer> {
  const tint = on ? LAMP : DIM, h = Math.round((WIDE * FRAME[3]) / FRAME[2]), k = WIDE / FRAME[2], glow = new Uint8Array(WIDE * h);
  /* One light is one place, and every light is the same size. A place with more records is only brighter. */
  for (const d of dots) {
    const step = steps(d.lit), at = !!step === on && (exact[d.state] || d.state === 'tribes') ? spot(d) : undefined;
    if (!at) continue;
    const [x, y] = place(d.state === 'tribes' ? (at[0] < -130 ? 'ak' : 'or') : d.state, at), wide = on ? 4 : 2, first = on ? [0, 190, 225, 255][step] : 145;
    const left = Math.round((x - FRAME[0]) * k - wide / 2), top = Math.round((y - FRAME[1]) * k - wide / 2);
    for (let i = 0; i < wide; i++) for (let j = 0; j < wide; j++) {
      const c = left + i, r = top + j;
      if (c >= 0 && c < WIDE && r >= 0 && r < h) glow[r * WIDE + c] = Math.min(255, Math.max(first, glow[r * WIDE + c] + (on ? 40 : 95)));
    }
  }
  const pixels = Buffer.alloc(WIDE * h * 4);
  glow.forEach((v, i) => { if (v) { pixels.set(tint, i * 4); pixels[i * 4 + 3] = v; } });
  return sharp(pixels, { raw: { width: WIDE, height: h, channels: 4 } }).webp({ lossless: true, effort: 6 }).toBuffer();
}

/* ---------- one state, turned upright, with some of its neighbors ---------- */

/** `few` holds the lights of a state with fewer than ten, which are drawn large and named. */
export interface StateMap { width: number; height: number; cone: Cone; few: { id: string; name: string; x: number; y: number }[]; near: string; counties: { geoid: string; name: string; d: string }[]; edge: string; off: string; on: string[] }
/** Points as one path, each a step from the last, in whole units. Sorting them in narrow bands keeps the steps short. */
function spots(points: Point[]): string {
  const band = 12, all = points.map(([x, y]): Point => [Math.round(x), Math.round(y)]).sort((a, b) => Math.floor(a[1] / band) - Math.floor(b[1] / band) || a[0] - b[0]);
  let [px, py] = [0, 0], out = '';
  for (const [x, y] of all) { const dx = x - px, dy = y - py; out += `m${dx}${dy < 0 ? '' : ' '}${dy}h0`; [px, py] = [x, y]; }
  return out && `M0 0${out}`;
}
const WIDTH = 1000;

/** The state standing upright, with its counties and the edge of its neighbors. */
export function ground(state: string) {
  const turn = (p: Point): Point => (state === 'ak' && p[0] > 0 ? [p[0] - 360, p[1]] : p), mine = outline[state].map((r) => r.map(turn)), [w, s, e, n] = bounds(mine), mid = (s + n) / 2, lon = (w + e) / 2;
  const bare: Cone = [s + (n - s) / 6, n - (n - s) / 6, lon, mid, 1000, 0, 0], [a, b, c, d] = bounds(mine.map((r) => r.map((p) => cone(bare)(...p))));
  /* Room around the state, so its neighbors' lights show across the line. */
  const pad = Math.max(c - a, d - b) * 0.09, k = (1000 * WIDTH) / (c - a + pad * 2) / 1000, height = Math.round((d - b + pad * 2) * k);
  const shape: Cone = [...bare.slice(0, 4), 1000 * k, (pad - a) * k, (pad - b) * k] as unknown as Cone, at = cone(shape), to = (p: Point): Point => at(...turn(p));
  const arcs = land.map((r) => r.map(to)), seen = ([x, y]: Point) => x > -30 && x < WIDTH + 30 && y > -30 && y < height + 30;
  const inState = round.objects.counties.geometries.filter((g) => g.id.startsWith(FIPS[state])), close = arcs.map((r) => (r.some(seen) ? thin(r, inState.length > 90 ? 1.4 : 0.7) : r)), shows = (r: Ring[]) => r.some((x) => x.some(seen));
  const others = round.objects.states.geometries.filter((g) => POSTAL[g.id] !== state && POSTAL[g.id] !== 'ak').map((g) => rings(g, close).filter((r) => r.some(seen))).filter((r) => r.length && shows(r));
  return { height, cone: shape.map((v) => Math.round(v * 1e4) / 1e4) as unknown as Cone, to, seen, mid, tall: n - s, others, own: rings(round.objects.states.geometries.find((g) => g.id === FIPS[state])!, close), counties: inState.map((g) => ({ geoid: g.id, name: g.properties.name, rings: rings(g, close) })), outline: mine };
}
/** Which of a state's county shapes a spot is in, by the Census Bureau's number. */
export const countyAt = (state: string, p: Point): string | undefined => Object.keys(county).find((g) => g.startsWith(FIPS[state]) && inside(county[g], p));

export function stateMap(state: string, dots: Dot[]): StateMap {
  const { height, cone: shape, to, seen, mid, tall, others, own, counties } = ground(state);
  const points = dots.flatMap((x) => { const p = Math.abs((x.lat ?? mid) - mid) < tall + 2 ? spot(x) : undefined, q = p && to(p); return q && seen(q) ? [{ at: q, step: steps(x.lit) }] : []; });
  const ours = dots.filter((x) => x.state === state && x.lit);
  return {
    few: ours.length < 10 ? ours.flatMap((x) => { const p = spot(x); if (!p) return []; const [left, top] = to(p); return [{ id: x.id, name: x.name, x: left, y: top }]; }) : [],
    width: WIDTH, height, cone: shape,
    near: others.map((r) => path(r, 3)).join(''),
    counties: counties.map((g) => ({ geoid: g.geoid, name: g.name, d: path(g.rings, 1.5) })),
    edge: path(own, 1.5),
    off: spots(points.filter((p) => !p.step).map((p) => p.at)), on: [1, 2, 3].map((i) => spots(points.filter((p) => p.step === i).map((p) => p.at))),
  };
}

/** The same map as a file, always on the night ground, for the page of a place that has nothing yet. */
export function nightFile(m: StateMap): string {
  const dot = (d: string, color: string, wide: number) => (d ? `<path d="${d}" fill="none" stroke="${color}" stroke-width="${wide}" stroke-linecap="round"/>` : '');
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${m.width} ${m.height}" preserveAspectRatio="xMidYMid slice"><path fill="#1b2f22" stroke="#3d5a49" stroke-width=".6" d="${m.near}"/><path fill="#172f23" stroke="#33513f" stroke-width=".5" d="${m.counties.map((c) => c.d).join('')}"/><path fill="none" stroke="#86a593" stroke-width=".9" d="${m.edge}"/>${dot(m.off, '#6f9180', 1.9)}${m.on.map((d, i) => dot(d, '#ffe29a', [2.2, 3.2, 4.2][i])).join('')}${m.few.map((p) => `<circle cx="${p.x.toFixed(1)}" cy="${p.y.toFixed(1)}" r="16" fill="#ffe29a" opacity=".2"/><circle cx="${p.x.toFixed(1)}" cy="${p.y.toFixed(1)}" r="7" fill="#ffe29a"/>`).join('')}</svg>`;
}
