/* Works out, once per build, which place is nearest to each place. The result is one small file per state,
   so that neither the Worker nor the database has to measure any distance. */
import { quickParts } from '../answers.ts';
import { answer, answers } from '../data.ts';
import { dots, rows, type Dot } from './db.ts';
import { miles } from './geo.ts';
import { home, stateMap, type StateMap } from './map.ts';
import type { Card, Said } from './types.ts';
import { holds, type Near } from './view.ts';

const KINDS = new Set(['state', 'county', 'city', 'town', 'school']);
const maps = new Map<string, StateMap>();
export const mapOf = (state: string) => maps.get(state) ?? maps.set(state, stateMap(state, dots())).get(state)!;

/* ---------- what a place with records can say ---------- */

/** Which square each answer belongs to, best first. A choice made here, for the places inside an answer. */
export const SQUARE: Record<string, string> = {
  'city-spending-per-resident': 'spending', 'school-spending-per-student': 'spending', 'what-cities-and-counties-spend-more-on': 'spending', 'police-spending': 'spending', 'school-reserves': 'spending',
  'where-property-tax-goes': 'taxes', 'taxes-and-paychecks': 'taxes', 'who-raised-my-property-tax': 'taxes', 'why-school-bonds-fail': 'elections',
  'is-crime-going-up': 'results', 'are-students-doing-better': 'results', 'homelessness-spending': 'results', 'are-police-writing-fewer-tickets': 'services', 'are-traffic-cameras-about-safety-or-money': 'services',
};
/** A question that says more than the one in the answer, because it stands alone here. */
const ASK: Record<string, string> = { 'city-spending-per-resident': 'What does {place} spend, not counting utilities?' };
export interface Told extends Said { record: string; href: string }

/** For a state that has nothing yet. These questions take nothing for granted about another state. */
const STATEWIDE = ['is-crime-going-up', 'taxes-and-paychecks', 'police-spending'];

/** A place whose records are only numbers and votes so far says what is in its squares. */
function fromSquares(id: string): Told[] {
  const [row] = rows<{ json: string }>('SELECT json FROM cards WHERE id = ?', id);
  return row ? Object.entries(holds(JSON.parse(row.json) as Card)).filter(([, h]) => h!.question !== 'What is here:').map(([record, h]) => ({ ...h!, record })) : [];
}

let told: Map<string, Told[]> | undefined;
/** The finished sentences about one place, from every answer that lets a reader pick a place. */
export function tells(id: string): Told[] {
  if (!told) {
    told = new Map();
    const order = Object.keys(SQUARE);
    for (const a of answers().slice().sort((x, y) => order.indexOf(x.slug) - order.indexOf(y.slug))) {
      for (const block of Object.values(a.places ?? {})) for (const row of block.rows) {
        const place = row.link?.slice(1);
        if (!place || !row.say || !block.question?.includes('{place}') || !SQUARE[a.slug] || /^And in/.test(block.question)) continue;
        const question = (ASK[a.slug] ?? block.question).replace('Where does it go in', 'Where does property tax go in').replace('What changed in {place}', 'Who raised the property tax in {place}').replaceAll('{place}', row.name);
        told.set(place, [...(told.get(place) ?? []), { question, answer: row.say, record: SQUARE[a.slug], href: `/wa/answers/${a.slug}` }]);
      }
    }
  }
  if (!told.has(id) && id !== 'wa') told.set(id, fromSquares(id));
  return id === 'wa' ? STATEWIDE.map((slug) => { const a = answer(slug); return { question: a.question, answer: quickParts(a).map((p) => (p.n ? `**${p.text}**` : p.text)).join(''), record: SQUARE[slug], href: `/wa/answers/${slug}` }; }) : told.get(id) ?? [];
}

/** The first sentences that fit in a few lines. */
export function brief(text: string, most = 130): string {
  const parts = text.match(/[^.!?]+(?:[.!?](?!\s|$)[^.!?]*)*[.!?]+(?:\s|$)/g) ?? [text];
  let out = parts[0].trim();
  for (const p of parts.slice(1)) { if (out.length + p.length > most) break; out += ` ${p.trim()}`; }
  return out;
}

/* ---------- distances ---------- */

type Spot = Dot & { lat: number; lon: number };
/** Places of one kind from south to north, so a search can stop early. */
const byKind = new Map<string, Spot[]>([...KINDS].map((k) => [k, []]));
for (const d of dots()) if (d.lat !== null && d.lon !== null) byKind.get(d.kind)?.push(d as Spot);
for (const l of byKind.values()) l.sort((a, b) => a.lat - b.lat);

function closest(from: Spot, all: Spot[]): { d: Spot; far: number } | undefined {
  let low = 0, high = all.length, best: { d: Spot; far: number } | undefined;
  while (low < high) { const m = (low + high) >> 1; if (all[m].lat < from.lat) low = m + 1; else high = m; }
  for (let up = low, down = low - 1; up < all.length || down >= 0;) {
    const north = up < all.length ? (all[up].lat - from.lat) * 69 : Infinity, south = down >= 0 ? (from.lat - all[down].lat) * 69 : Infinity;
    if (best && Math.min(north, south) > best.far) break;
    const d = north <= south ? all[up++] : all[down--], far = miles(from.lat, from.lon, d.lat, d.lon);
    if (!best || far < best.far) best = { d, far };
  }
  return best;
}

const NEAR = 150, NEXT_DOOR = 25, OWN_SIDE = 60;
const geoid = new Map(rows<{ id: string; geoid: string }>(`SELECT id, geoid FROM places WHERE kind = 'county'`).map((c) => [c.id, c.geoid]));

const made = new Map<string, Near>();
export const near = (state: string) => made.get(state) ?? made.set(state, make(state)).get(state)!;
function make(state: string): Near {
  const map = mapOf(state), places: Near['places'] = {}, said: Near['said'] = {}, homes: Near['homes'] = {};
  const on = dots().filter((d): d is Spot => d.lit > 0 && d.lat !== null && d.lon !== null).sort((a, b) => a.lat - b.lat), ours = on.filter((d) => d.state === state);
  for (const [kind, all] of byKind) {
    /* A town is compared with a city when no town has records. */
    const lit = (kind === 'town' ? [...all, ...byKind.get('city')!].sort((a, b) => a.lat - b.lat) : all).filter((d) => d.lit && tells(d.id).length);
    for (const d of all) {
      if (d.state !== state) continue;
      const tail = d.id.slice(d.id.indexOf('/') + 1), split = d.counties.includes('|') ? d.counties.split('|').map((c) => ({ id: c, geoid: geoid.get(c) ?? '' })) : [];
      if (split.length) homes[tail] = home(split, d.lat, d.lon)!.id;
      if (d.lit) continue;
      const size = (x: Spot) => (d.population && x.population ? x.population / d.population : 0);
      let first = closest(d, lit);
      /* Nothing close by: show one of about the same size that has a few things to say. */
      if (first && first.far > NEAR && kind !== 'state') {
        let alike = first.d, off = Infinity;
        for (const x of lit) { if (tells(x.id).length < 2) continue; const s = size(x), o = s ? Math.abs(Math.log(s)) : Infinity; if (o < off) { off = o; alike = x; } }
        first = { d: alike, far: miles(d.lat, d.lon, alike.lat, alike.lon) };
      }
      if (!first) continue;
      const n = first.d;
      said[n.id] ??= { id: n.id, name: n.name, lat: n.lat, lon: n.lon, said: tells(n.id).filter((t, i, all) => all.findIndex((x) => x.record === t.record) === i || kind === 'state').slice(0, 3).map(({ question, answer }) => ({ question, answer: brief(answer) })) };
      const far = Math.round(first.far), lights = far <= NEXT_DOOR && n.state !== state ? closest(d, on) : undefined, mine = lights && closest(d, ours);
      /* "The lights stop at the river" is only said when they do: some just across the line, and none on this side for a while. */
      places[tail] = lights && lights.d.state === n.state && (!mine || mine.far > OWN_SIDE) ? [n.id, far, 1] : [n.id, far];
    }
  }
  return { map: { width: map.width, height: map.height, cone: map.cone }, places, homes, said };
}
