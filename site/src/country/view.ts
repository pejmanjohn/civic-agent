/* Everything the page of one place needs, from the national tables and one small file for its state.
   The site runs this while it is built. The Worker runs the same code when somebody opens a place that has no page of its own. */
import { cone, type Cone } from './geo.ts';
import type { Card, Fact, Held, Named, Other, Said, Sql, Square, View } from './types.ts';

/** /near/<state>.json, made by near.ts. */
export interface Near {
  map: { width: number; height: number; cone: Cone };
  /** By the end of the address: the nearest place with records, how many miles away it is, and 1 when the lights
      stop at the state line between them. */
  places: Record<string, [neighbor: string, miles: number, edge?: 1]>;
  /** For a place in several counties, the one its center is in. */
  homes: Record<string, string>;
  /** What each of those neighbors can say. */
  said: Record<string, Named & { said: Said[]; lat: number; lon: number }>;
}

/** Counties where the state line runs down a river, so "the lights stop at the river" is true. */
const RIVER = new Set(['clatsop', 'columbia', 'multnomah', 'hood-river', 'wasco', 'sherman', 'gilliam', 'morrow'].map((c) => `or/${c}-county`));

/** `card` comes from /cards/<state>/<nn>.json, which a merge changes. The rest is national and changes rarely. */
export async function view(sql: Sql, id: string, near: Near, card: Card): Promise<View> {
  const tail = id.slice(id.indexOf('/') + 1), [neighborId, miles, stops] = near.places[tail] ?? ['', 0], from = near.said[neighborId], away = neighborId.split('/')[0];
  const inCounty = card.county.split('|').filter(Boolean).sort((a, b) => Number(b === near.homes[tail]) - Number(a === near.homes[tail]));
  const [[row], others, named] = await Promise.all([
    sql.all<{ facts: string | null; does: string; lat: number | null; lon: number | null }>('SELECT f.json AS facts, p.function AS does, p.lat, p.lon FROM places p LEFT JOIN facts f ON f.place = p.pk WHERE p.id = ?', id),
    sql.all<Other>(`SELECT p.id, p.name, p.kind, p.function FROM counties c JOIN places p ON p.pk = c.place
      WHERE c.county = (SELECT pk FROM places WHERE id = ?) AND p.active = 1 AND p.id != ? ORDER BY p.population IS NULL, p.population DESC, p.name`, card.kind === 'county' ? id : inCounty[0] ?? '', id),
    sql.all<Named>('SELECT id, name FROM places WHERE id IN (SELECT value FROM json_each(?))', JSON.stringify([card.state, away, ...inCounty])),
  ]);
  const spot = row?.lat == null || row.lon === null || !near.map.width ? undefined : { lat: row.lat, lon: row.lon };
  const name = (place: string) => named.find((n) => n.id === place)?.name ?? '';
  const across = from && stops;
  return {
    card, held: holds(card), does: row?.does ?? '', stateName: ['state', 'tribe', 'country'].includes(card.kind) ? '' : name(card.state),
    counties: inCounty.map((c) => ({ id: c, name: name(c) })),
    facts: row?.facts ? (JSON.parse(row.facts) as Fact[]) : [], others,
    neighbor: from && { id: neighborId, name: from.name, state: away, stateName: name(away), miles, said: from.said },
    edge: across ? (inCounty.some((c) => RIVER.has(c)) ? 'the river' : `the ${name(away)} line`) : undefined,
    crop: spot && crop(near.map, spot, across ? from : undefined), spot,
  };
}

/** For a tribe. Tribes are not in any state's file, so there is no map and no neighbor to show. */
export const NOWHERE: Near = { map: { width: 0, height: 0, cone: [0, 0, 0, 0, 1, 0, 0] }, places: {}, homes: {}, said: {} };

/** The start of an answer that is a number. It is drawn in blue. */
const NUMBER = /^-?\$?\d[\d,.]*%?(?: (?:thousand|million|billion|trillion))?/;
const blue = ({ question, answer }: Said): Said => ({ question, answer: answer.replace(NUMBER, '**$&**') });

/** The source to open for a square. Several can fill one. The one nearest to the place and named after the record comes first. */
function leading(card: Card, record: string, { sources = [] }: Square): string {
  const rank = (id: string) => Number(id.startsWith(`${card.id}/`)) * 2 + Number(id.slice(id.lastIndexOf('/') + 1).startsWith(record));
  return sources.filter((id) => !id.startsWith('us/')).toSorted((a, b) => rank(b) - rank(a) || a.length - b.length)[0];
}
/** What is in each lit square, and the page of the source it came from. A square with no number that sums it up names its source. */
export function holds(card: Card): View['held'] {
  return Object.fromEntries(Object.entries(card.squares).filter(([, s]) => s.own === 'loaded').map(([record, s]): [string, Held] => {
    const from = leading(card, record, s);
    return [record, { ...(s.say ? blue(s.say) : { question: 'What is here:', answer: card.sources?.find((t) => t.id === from)?.title ?? 'Its own records' }), href: `/${from}` }];
  }));
}

/** The part of the state's map around a place. It holds the neighbor too, when that one is just across the line. */
function crop(map: Near['map'], here: { lat: number; lon: number }, there?: { lat: number; lon: number }): View['crop'] {
  const at = cone(map.cone), [x, y] = at(here.lon, here.lat), [u, v] = there ? at(there.lon, there.lat) : [x, y];
  const w = Math.max(260, Math.abs(x - u) * 4, Math.abs(y - v) * 4), h = w * 0.86, clamp = (n: number, most: number) => Math.round(Math.max(0, Math.min(n, most)) * 10) / 10;
  return [clamp((x + u) / 2 - w * 0.42, map.width - w), clamp((y + v) / 2 - h / 2, Math.max(0, map.height - h)), Math.round(w), Math.round(h)];
}

/** Where a spot on the state's map lands inside the crop, in percent. */
export function within([left, top, w, h]: NonNullable<View['crop']>, map: Near['map'], lon: number, lat: number): [number, number] {
  const [x, y] = cone(map.cone)(lon, lat);
  return [Math.round(((x - left) / w) * 1000) / 10, Math.round(((y - top) / h) * 1000) / 10];
}
