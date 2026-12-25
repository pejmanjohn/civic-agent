/* Everything the page of one place needs, from the national tables and one small file for its state.
   The site runs this while it is built. The Worker runs the same code when somebody opens a place that has no page of its own. */
import { cone, type Cone } from './geo.ts';
import { order } from './records.ts';
import type { Card, Fact, Hands, Held, Kind, Named, News, Other, RecordId, Sql, Square, View } from './types.ts';
import type { StateFile } from './twelve.ts';
import { blue, called, its, noun } from './words.ts';

/** How many places there are, the middle one, and how many fall in each of the steps from `low` to `high`. */
export interface Peers { n: number; middle: string; low: number; high: number; steps: number[] }

/** /near/<state>.json, made by near.ts. */
export interface Near {
  map: { width: number; height: number; cone: Cone };
  /** By the end of the address: the place with records just across the state line, where the lights stop at that line. */
  places: Record<string, string>;
  /** For a place in several counties, the one its center is in. */
  homes: Record<string, string>;
  /** Those places across the line. */
  said: Record<string, Named & { lat: number; lon: number; spends?: boolean }>;
  /** By the question on a card and the kind of place: how every place in the state answers it, so one can be held against the rest. */
  peers?: Record<string, Partial<Record<Kind, Peers>>>;
  /** Who added each source in the state, and who read it again. */
  hands?: Record<string, Hands>;
  /** Files from the state that hold one record for many places at once. */
  files?: Partial<Record<RecordId, StateFile>>;
  /** One thing people of a small town, and of a larger place, can already look up, as finished HTML. */
  examples?: { small: string; large: string };
}

/** Counties where the state line runs down a river, so "the lights stop at the river" is true. */
const RIVER = new Set(['clatsop', 'columbia', 'multnomah', 'hood-river', 'wasco', 'sherman', 'gilliam', 'morrow'].map((c) => `or/${c}-county`));

/** `card` comes from /cards/<state>/<nn>.json, which a merge changes. The rest is national and changes rarely. */
export async function view(sql: Sql, id: string, near: Near, card: Card): Promise<View> {
  const tail = id.slice(id.indexOf('/') + 1), from = near.said[near.places[tail] ?? ''], away = from?.id.split('/')[0] ?? '', name = called(card.name);
  const inCounty = card.county.split('|').filter(Boolean).sort((a, b) => Number(b === near.homes[tail]) - Number(a === near.homes[tail]));
  const jobs = Object.values(card.squares).flatMap((s) => s.elsewhere || []);
  const [[row], others, named] = await Promise.all([
    sql.all<{ facts: string | null; does: string; lat: number | null; lon: number | null }>('SELECT f.json AS facts, p.function AS does, p.lat, p.lon FROM places p LEFT JOIN facts f ON f.place = p.pk WHERE p.id = ?', id),
    sql.all<Other>(`SELECT p.id, p.name, p.kind, p.function FROM counties c JOIN places p ON p.pk = c.place
      WHERE c.county = (SELECT pk FROM places WHERE id = ?) AND p.active = 1 AND p.id != ? ORDER BY p.population IS NULL, p.population DESC, p.name`, card.kind === 'county' ? id : inCounty[0] ?? '', id),
    sql.all<Named>('SELECT id, name FROM places WHERE id IN (SELECT value FROM json_each(?))', JSON.stringify([card.state, away, ...inCounty, ...jobs])),
  ]);
  const spot = row?.lat == null || row.lon === null || !near.map.width ? undefined : { lat: row.lat, lon: row.lon };
  const nameOf = (place: string) => named.find((n) => n.id === place)?.name ?? '', held = holds(card);
  return {
    card: { ...card, name }, held, hands: handsOn(card, near.hands ?? {}), elsewhere: Object.fromEntries(jobs.map((j) => [j, nameOf(j)])), news: opening(name, held).map((n) => ({ ...n, peers: near.peers?.[n.asked ?? '']?.[card.kind] })), does: row?.does ?? '', stateName: ['state', 'tribe', 'country'].includes(card.kind) ? '' : nameOf(card.state),
    counties: inCounty.map((c) => ({ id: c, name: nameOf(c) })),
    facts: [...(row?.facts ? (JSON.parse(local(row.facts.replaceAll(card.name, name), noun(card, row.does), card.kind)) as Fact[]) : []), ...(card.facts ?? [])], others: others.map((o) => ({ ...o, name: called(o.name) })),
    neighbor: from && { id: from.id, name: called(from.name), stateName: nameOf(away), spends: from.spends },
    edge: from && (inCounty.some((c) => RIVER.has(c)) ? 'the river' : `the ${nameOf(away)} line`),
    crop: spot && crop(near.map, spot, from), spot,
  };
}

/** The national sentences call every place with a mayor a city. A village is a village. */
const local = (json: string, what: string, kind: Kind) => (kind === 'city' || kind === 'town' ? json.replace(/\b(the|The) (?:city|town)\b(?! of)/g, `$1 ${what}`) : json);

/** For a tribe. Tribes are not in any state's file, so there is no map to show. */
export const NOWHERE: Near = { map: { width: 0, height: 0, cone: [0, 0, 0, 0, 1, 0, 0] }, places: {}, homes: {}, said: {} };

/** The source to open for a record. Several can fill one. The one nearest to the place and named after the record comes first. */
function leading(card: Card, record: string, { sources = [] }: Square): string {
  const rank = (id: string) => Number(id.startsWith(`${card.id}/`)) * 2 + Number(id.slice(id.lastIndexOf('/') + 1).startsWith(record));
  return sources.filter((id) => !id.startsWith('us/')).toSorted((a, b) => rank(b) - rank(a) || a.length - b.length)[0];
}
/** What is in each record that is here, and the page of the source it came from. One with no number that sums it up names its source. */
export const PLAIN = 'What is here:';
export function holds(card: Card): View['held'] {
  return Object.fromEntries(Object.entries(card.squares).filter(([, s]) => s.own === 'loaded').map(([record, s]): [string, Held] => {
    /* The source of the number that is shown. For one that shows none, the nearest. */
    const from = s.say?.source ?? leading(card, record, s);
    return [record, { ...(s.say ? { question: s.say.question, answer: blue(s.say.answer) } : { question: PLAIN, answer: card.sources?.find((t) => t.id === from)?.title ?? 'Its own records' }), title: card.sources?.find((t) => t.id === from)?.title ?? '', href: `/${from}` }];
  }));
}

/** The newest number or entry of each record, as the opening of a page. A place with a folder of its own gets better words from news.ts. */
function opening(name: string, held: View['held']): News[] {
  /* A district that bills no tax is no news. */
  const best = order.flatMap((r) => (held[r] && held[r].question !== PLAIN && !/^\**\$?0\**\.?$/.test(held[r].answer) ? [held[r]] : []));
  return (best.length ? best : Object.values(held).filter((h) => h.question === PLAIN).slice(0, 1)).map((held): News => {
    const h = { ...held, asked: held.question };
    const [, rate, year] = /^((?:city |county )?property tax rate), (\d{4})$/i.exec(h.question) ?? [];
    if (rate) return { ...h, question: `What is ${its(name)} property tax rate?`, answer: `${h.answer} in ${year}.` };
    return { ...h, question: h.question === PLAIN ? `What is here about ${name}?` : `${name}. ${h.question}:` };
  });
}

/** The people behind each record that is here. Several sources can fill one. */
function handsOn(card: Card, known: Record<string, Hands>): View['hands'] {
  return order.flatMap((record) => {
    const s = card.squares[record], mine = s?.own === 'loaded' ? (s.sources ?? []).flatMap((id) => known[id] ?? []) : [];
    const added = [...new Set(mine.flatMap((h) => h.added ?? []))], read = [...new Set(mine.flatMap((h) => h.read ?? []))].filter((n) => !added.includes(n));
    return added.length || read.length ? [{ record, added, read }] : [];
  });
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
