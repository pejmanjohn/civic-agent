/* Everything the page of one place needs, from the national tables and one small file for its state.
   The site runs this while it is built. The Worker runs the same code when somebody opens a place that has no page of its own. */
import { billsRight } from '../../../mcp/src/bills.ts';
import { heldBack } from '../../../mcp/src/corrected.ts';
import { order } from './records.ts';
import { labelled, retitled } from './titles.ts';
import { SPENT, settled } from './settled.ts';
import type { Card, Fact, Hands, Held, Kind, Named, News, Other, Sql, Square, View } from './types.ts';
import { blue, called, its, noun } from './words.ts';

/** How many places there are, the middle one, and how many fall in each of the steps from `low` to `high`. */
export interface Peers { n: number; middle: string; low: number; high: number; steps: number[] }

/** /near/<state>.json, made by near.ts. */
export interface Near {
  /** By the end of the address: for a place in several counties, the one its center is in. */
  homes: Record<string, string>;
  /** The school districts that serve a town, by the end of its address, or how many when a sentence can't name them. */
  schools?: Record<string, string[] | number>;
  /** By the question on a card and the kind of place: how every place in the state answers it, so one can be held against the rest. */
  peers?: Record<string, Partial<Record<Kind, Peers>>>;
  /** Who added each source in the state, and who read it again. */
  hands?: Record<string, Hands>;
}

/** `card` comes from /cards/<state>/<nn>.json, which a merge changes. The rest is national and changes rarely. */
export async function view(sql: Sql, id: string, near: Near, card: Card): Promise<View> {
  const tail = id.slice(id.indexOf('/') + 1), serve = near.schools?.[tail] ?? [], taught = typeof serve === 'number' ? [] : serve, name = called(card.name);
  const inCounty = card.county.split('|').filter(Boolean).sort((a, b) => Number(b === near.homes[tail]) - Number(a === near.homes[tail]));
  const jobs = Object.values(card.squares).flatMap((s) => s.elsewhere || []);
  const [[row], others, named, theirs] = await Promise.all([
    sql.all<{ facts: string | null; spent: string | null; filled: string | null; does: string }>(`SELECT f.json AS facts, ${SPENT}, p.function AS does FROM places p LEFT JOIN facts f ON f.place = p.pk WHERE p.id = ?`, id),
    sql.all<Other>(`SELECT p.id, p.name, p.kind, p.function FROM counties c JOIN places p ON p.pk = c.place
      WHERE c.county = (SELECT pk FROM places WHERE id = ?) AND p.active = 1 AND p.id != ? ORDER BY p.population IS NULL, p.population DESC, p.name`, card.kind === 'county' ? id : inCounty[0] ?? '', id),
    sql.all<Named>('SELECT id, name FROM places WHERE id IN (SELECT value FROM json_each(?))', JSON.stringify([card.state, ...taught, ...inCounty, ...jobs])),
    ['city', 'town', 'county'].includes(card.kind) ? sql.all<{ id: string; kind: Kind; fact: string }>("SELECT p.id, p.kind, j.value AS fact FROM places p JOIN facts f ON f.place = p.pk, json_each(f.json) j WHERE p.id IN (?, ?) AND json_extract(j.value, '$.id') IN ('receipt', 'who-spends')", card.kind === 'county' ? '' : inCounty[0] ?? '', card.state) : [],
  ]);
  const slips = theirs.flatMap((t) => (JSON.parse(billsRight(t.id, `[${t.fact}]`)) as Fact[]).map((fact) => ({ ...t, fact }))).filter((t) => !heldBack(t.id, t.fact));
  const nameOf = (place: string) => named.find((n) => n.id === place)?.name ?? '', held = holds(card);
  return {
    countySlips: slips.filter((t) => t.kind === 'county').map((t) => t.fact), stateSlip: slips.find((t) => t.kind === 'state')?.fact,
    card: { ...card, name }, held, hands: handsOn(card, near.hands ?? {}), elsewhere: Object.fromEntries(jobs.map((j) => [j, nameOf(j)])), news: opening(name, held).map((n) => ({ ...n, peers: near.peers?.[n.asked ?? '']?.[card.kind] })), does: row?.does ?? '', stateName: ['state', 'tribe', 'country'].includes(card.kind) ? '' : nameOf(card.state),
    counties: inCounty.map((c) => ({ id: c, name: nameOf(c) })),
    facts: [...(row?.facts ? settled(JSON.parse(local(billsRight(id, row.facts).replaceAll(card.name, name), noun(card, row.does), card.kind)) as Fact[], JSON.parse(row.spent ?? '[]'), card, JSON.parse(row.filled ?? '[]')) : []), ...(card.facts ?? [])], others: others.map((o) => ({ ...o, name: called(o.name) })),
    schools: taught.flatMap((t) => { const n = nameOf(t); return n ? [{ id: t, name: n }] : []; }), taught: typeof serve === 'number' ? serve : 0,
  };
}

/** The national sentences call every place with a mayor a city. A village is a village. */
const local = (json: string, what: string, kind: Kind) => (kind === 'city' || kind === 'town' ? json.replace(/\b(the|The) (?:city|town)\b(?! of)/g, `$1 ${what}`) : json);

/** For a tribe. Tribes are not in any state's file. */
export const NOWHERE: Near = { homes: {} };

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
    return [record, { ...(s.say ? { question: labelled(from, retitled(from, s.say.question), card.kind), answer: blue(s.say.answer) } : { question: PLAIN, answer: card.sources?.find((t) => t.id === from)?.title ?? 'Its own records' }), title: card.sources?.find((t) => t.id === from)?.title ?? '', href: `/${from}` }];
  }));
}

/** The newest number or entry of each record, as the opening of a page. A place with a folder of its own gets better words from news.ts. */
function opening(name: string, held: View['held']): News[] {
  /* A district that bills no tax is no news. */
  const best = order.flatMap((r) => (held[r] && held[r].question !== PLAIN && !/^\**\$?0\**\.?$/.test(held[r].answer) ? [held[r]] : []));
  return (best.length ? best : Object.values(held).filter((h) => h.question === PLAIN).slice(0, 1)).map((held): News => {
    const h = { ...held, asked: held.question };
    const [, rate, year] = /^((?:city |county )?property tax rate), (\d{4})$/i.exec(h.question) ?? [];
    if (rate) return { ...h, question: `What is ${its(name)} own property tax rate?`, answer: `${h.answer} in ${year}.` };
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
