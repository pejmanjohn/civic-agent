/* One state up close, for the browser: its counties, its cities and towns, and where it all lies on the map of the
   country, so that one picture can turn into the other. Written to /map/<state>.json. */
import { dots, rows } from './db.ts';
import { bounds, path, type Point } from './geo.ts';
import type { Close } from './closeup.ts';
import { tail } from './closeup.ts';
import { countyAt, ground, place, spot } from './map.ts';

const whole = (b: number[]) => b.map(Math.round);
/** A city this large is a landmark for the state next door, and so is Washington, D.C. */
const LANDMARK = 250_000, LANDMARKS = 4;
const NEW_ENGLAND = new Set(['ct', 'ma', 'me', 'nh', 'ri', 'vt']);
/** Off the drawing. The box still finds a town that has no spot. */
const NOWHERE: Point = [-9999, -9999];

/** The turn, scale and move that lay one set of points on another, as close as they get. */
function lay(from: Point[], onto: Point[]): [number, number, number, number] {
  const mean = (all: Point[]): Point => [all.reduce((s, p) => s + p[0], 0) / all.length, all.reduce((s, p) => s + p[1], 0) / all.length], [a, b] = mean(from), [c, d] = mean(onto);
  let re = 0, im = 0, all = 0;
  from.forEach(([x, y], i) => { const [u, v] = onto[i], [p, q, r, s] = [x - a, y - b, u - c, v - d]; re += p * r + q * s; im += p * s - q * r; all += p * p + q * q; });
  re /= all; im /= all;
  return [re, im, c - (re * a - im * b), d - (re * b + im * a)];
}

/** Where an upright state lies on the map of the country, and its box. The page has this for every state, so that a flight
    can begin before anything is loaded. */
export function lies(state: string): number[] {
  const g = ground(state), edge = g.outline.flat();
  return [...lay(edge.map(g.to), edge.map((p) => place(state, p))).map((v, i) => Number(v.toFixed(i < 2 ? 6 : 2))), ...whole(bounds(g.own))];
}
const made = new Map<string, Close>();
export const closer = (state: string) => made.get(state) ?? made.set(state, make(state)).get(state)!;
function make(state: string): Close {
  /* Around Boston a town is what people call their town. In Indiana it is a township around cities that everybody knows,
     so there a town of 150,000 comes after a city of 15,001. */
  const weight = (d: { kind: string; population: number | null }) => (d.population ?? 0) / (d.kind === 'city' || NEW_ENGLAND.has(state) ? 1 : 10);
  const g = ground(state), towns = dots().filter((d) => d.state === state && (d.kind === 'city' || d.kind === 'town')).map((d) => { const at = spot(d); return { ...d, at, on: at ? g.to(at) : NOWHERE }; }).sort((a, b) => weight(b) - weight(a));
  /* In Vermont a city or a village lies inside the town of the same name. People there say Rutland, and Rutland Town. */
  const seen = new Set(towns.filter((t) => t.kind === 'city').map((t) => t.name));
  for (const t of towns) if (t.kind === 'town' && seen.has(t.name) && t.id.endsWith('-town')) t.name = `${t.name} Town`;
  const pages = new Map(rows<{ id: string; geoid: string }>("SELECT id, geoid FROM places WHERE state = ? AND kind = 'county' AND active = 1", state).map((c) => [c.geoid, c.id.slice(3)])), order = new Map(g.counties.map((c, i) => [c.geoid, i]));
  const names = new Map(rows<{ geoid: string; name: string }>("SELECT geoid, name FROM places WHERE state = ? AND kind = 'county' AND active = 1", state).map((c) => [c.geoid, c.name]));
  /* Rhode Island's counties have no government, so the registry doesn't list them. "Washington" alone would mislead there.
     Numbers from 510 on are cities that belong to no county, and Alaska and the islands have other words. */
  const called = (geoid: string, name: string) => names.get(geoid) ?? (/^(02|11|60|66|69|72|78)/.test(geoid) || Number(geoid.slice(2)) >= 510 ? name : `${name} ${state === 'la' ? 'Parish' : 'County'}`);
  const beside = dots().filter((d) => d.state !== state && (d.kind === 'city' || d.id === 'dc') && (d.population ?? 0) >= LANDMARK).flatMap((d) => { const at = spot(d), on = at && g.to(at); return on && on[0] > 0 && on[0] < 1000 && on[1] > 0 && on[1] < g.height ? [{ ...d, on }] : []; }).sort((a, b) => b.population! - a.population!).slice(0, LANDMARKS);
  return {
    height: g.height, beside: beside.map((d) => [d.id, d.id === 'dc' ? 'Washington, D.C.' : d.name, Math.round(d.on[0]), Math.round(d.on[1])]),
    near: g.others.map((r) => path(r, 3)).join(''), edge: path(g.own, 1.5), box: whole(bounds(g.own)),
    counties: g.counties.map((c) => [called(c.geoid, c.name), path(c.rings, 1.5), whole(bounds(c.rings)), ...(pages.has(c.geoid) ? [pages.get(c.geoid)!] : [])] as Close['counties'][number]),
    towns: {
      names: towns.map((t) => t.name).join('|'), ids: Object.fromEntries(towns.flatMap((t, i) => (tail(t.name) === t.id.slice(3) ? [] : [[i, t.id.slice(3)]]))),
      x: towns.map((t) => Math.round(t.on[0] * 10)), y: towns.map((t) => Math.round(t.on[1] * 10)), small: towns.map((t) => (t.kind === 'town' && !NEW_ENGLAND.has(state) && (t.population ?? 0) < 25_000 ? 1 : 0)).join(''), county: towns.map((t) => order.get((t.at && countyAt(state, t.at)) ?? t.county) ?? -1),
    },
  };
}
