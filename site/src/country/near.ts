/* What the pages of a state's places need beside the database, worked out once per build: which county each place is in,
   the schools that serve a town, how places compare, and who added what. One small file per state, so that neither the
   Worker nor the database has to measure anything. */
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { rated } from '../lib/format.ts';
import { handsOf } from './credits.ts';
import { dots, rows } from './db.ts';
import { home, stateMap, type StateMap } from './map.ts';
import { elsewhere, source } from './sources.ts';
import { NOWHERE, type Near } from './view.ts';
import { num } from './words.ts';

const maps = new Map<string, StateMap>();
export const mapOf = (state: string) => maps.get(state) ?? maps.set(state, stateMap(state, dots())).get(state)!;

const geoid = new Map(rows<{ id: string; geoid: string }>(`SELECT id, geoid FROM places WHERE kind = 'county'`).map((c) => [c.id, c.geoid]));

/* ---------- places held against each other ---------- */

/* `spoken` and `printed` in engine/build.py say it the same way: "January to March 2027", "52 cents", "$3.78", "7.75%". */
const QUARTERS = ['January to March', 'April to June', 'July to September', 'October to December'];
const spoken = (period: string) => period.replace(/^(\d{4})-Q([1-4])$/, (_, y: string, q: string) => `${QUARTERS[Number(q) - 1]} ${y}`);
const STEPS = 24, shown = (v: number, m: { label: string; unit: string }) => (m.unit !== 'percent' ? num(v) : /property tax rate/i.test(m.label) ? rated(v) : `${Number(v.toFixed(/sales tax/i.test(m.label) ? 4 : 1))}%`);
/** From the files that hold one number for many places of a state. The question is written the way the engine writes it on a card. */
function peersOf(state: string): Near['peers'] {
  const out: NonNullable<Near['peers']> = {}, kinds = new Map(dots().filter((d) => d.state === state).map((d) => [d.id, d.kind]));
  for (const id of elsewhere().filter((s) => s.slice(0, s.lastIndexOf('/')) === state)) {
    const s = source(id);
    for (const [key, m] of Object.entries(s.meta.measures ?? {})) {
      const mine = s.figures.filter((f) => f.measure === key && !f.category), last = mine.map((f) => f.period).sort().at(-1);
      /* Special districts do too many different things for one to say anything about another. */
      for (const [kind, all] of Map.groupBy(mine.filter((f) => f.period === last), (f) => kinds.get(f.place))) {
        if (!kind || kind === 'district' || kind === 'state' || all.length < 30 || m.unit !== 'percent') continue;
        const v = all.map((f) => Number(f.value)).sort((a, b) => a - b), at = (q: number) => v[Math.round(q * (v.length - 1))], low = at(0.01), high = at(0.99), steps = Array<number>(STEPS).fill(0);
        for (const x of v) steps[Math.min(STEPS - 1, Math.max(0, Math.floor(((x - low) / (high - low || 1)) * STEPS)))]++;
        (out[`${m.label}, ${spoken(last!)}`] ??= {})[kind] = { n: v.length, middle: shown(at(0.5), m), low, high, steps };
      }
    }
  }
  return out;
}

/* ---------- schools ---------- */

/** A sentence can name this many. */
const NAMED = 2;
/** The districts whose land covers a town, from registry/town_schools.py. */
const serve = new Map(readFileSync(resolve('../registry/evidence/town-schools.tsv'), 'utf8').trim().split('\n').slice(1).map((l) => l.split('\t')).map(([town, all]) => [town, all.split(' ').map((d) => `${town.slice(0, 2)}/schools/${d}`)]));

const made = new Map<string, Near>();
export const near = (state: string) => made.get(state) ?? made.set(state, state === 'tribes' ? NOWHERE : make(state)).get(state)!;
function make(state: string): Near {
  const homes: Near['homes'] = {}, schools: Near['schools'] = {};
  for (const d of dots()) {
    if (d.state !== state) continue;
    const tail = d.id.slice(d.id.indexOf('/') + 1), all = serve.get(d.id) ?? [];
    if (all.length) schools[tail] = all.length <= NAMED ? all : all.length;
    if (d.counties.includes('|') && d.lat !== null && d.lon !== null) homes[tail] = home(d.counties.split('|').map((c) => ({ id: c, geoid: geoid.get(c) ?? '' })), d.lat, d.lon)!.id;
  }
  return { homes, schools, peers: peersOf(state), hands: handsOf(state) };
}
