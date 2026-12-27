/* Three stories were made before the numbers of what single places spent were held against anything. Their lines about one place print
   exact dollars from the national file and set them beside "a typical city its size" or beside other districts. By the rules of
   checked.ts neither may stand there. Until the stories are made again with new data, their lines are cut when they are drawn, and mcp/src/country.ts doesn't
   hand them out. What the stories say about the whole country and about each state stays. No Node here. */

/** Everything about spending in a line of the story about special districts: "Together they spent $1.4 million in one budget year." */
const DISTRICTS = / ?(?:For [^$.]{1,40} we have spending on file|Together they spent|It spent|Only one has spending on file)[^$]*\$[\d,.]*\d(?: (?:million|billion))?(?: in one budget year)?\./g;

/** "But it paid **$8,000** in interest that year": that it paid some is why it probably owed something, and the amount is spending. */
const INTEREST = /( paid) \*{0,2}\$[\d,.]*\d(?: (?:million|billion))?\*{0,2} in (interest)/g;

import { cutLine } from '../../../mcp/src/months.ts';
import { LEAD, withLead } from './lead.ts';

type Row = { id?: string; name: string; say: string; bars?: unknown; beside?: unknown };
const LINES: Record<string, <R extends Row>(row: R) => R> = {
  'us/what-cities-spend-most-on': (row) => ({ ...row, say: `The page of ${row.name} says it, and how sure that is.`, bars: undefined, beside: undefined }),
  'us/special-districts-where-i-live': (row) => ({ ...row, say: row.say.replace(DISTRICTS, ''), bars: undefined, beside: undefined }),
  'us/is-my-water-safe': (row) => ({ ...row, say: withLead(row.say) }),
  'us/is-crime-going-up': cutLine,
  'us/what-my-city-owes': (row) => ({ ...row, say: row.say.replace(INTEREST, '$1 $2') }),
};
/** The lines of a story about single places, as they may be drawn. */
export const lineOf = <R extends Row>(slug: string, row: R): R => LINES[slug]?.(row) ?? row;

/** The story about the water says how many systems broke no rule, for the country and for each state. That sounds like safe water, and it can't know about lead. */
const WATER = 'us/is-my-water-safe', WHOLE = / But (\S+) of water systems have no broken health rule on record in five years\.$/;
export const stateSays = (slug: string, say: string): string => (slug === WATER ? withLead(say) : say);
export const storySays = (slug: string, answer: string): string => (slug === WATER ? answer.replace(WHOLE, ' But $1 of water systems broke no health rule in five years, and too much lead isn’t counted as one.') : answer);
/** The first paragraph under it: "Even a clean record isn't proof." */
const begins = (text: string) => (text.includes(LEAD) ? text : text.replace(/^[^.]+\./, withLead));
export function opening<P>(slug: string, body: P[]): P[] {
  const [first, ...rest] = body, { text } = (first ?? {}) as { text?: string };
  if (slug !== WATER || !first) return body;
  return [(typeof first === 'string' ? begins(first) : text ? { ...first, text: begins(text) } : first) as P, ...rest];
}

type Block = { rows: Row[]; chart: object; states?: Record<string, { say: string }> };
/** A story with its places. Without bars there is no chart under a place. */
export function unsettled<A extends { slug: string; answer?: string; body?: unknown[]; places?: Record<string, Block> }>(told: A): A {
  const a: A = told.slug === WATER ? { ...told, answer: told.answer && storySays(WATER, told.answer), body: told.body && opening(WATER, told.body) } : told;
  if (!LINES[a.slug] || !a.places) return a;
  const places = Object.fromEntries(Object.entries(a.places).map(([id, b]) => {
    const rows = b.rows.map((r) => lineOf(a.slug, r));
    const states = b.states && Object.fromEntries(Object.entries(b.states).map(([state, s]) => [state, { ...s, say: stateSays(a.slug, s.say) }]));
    /* Without its number a place is no example. Then the box begins empty. */
    return [id, { ...b, rows, ...(states && { states }), ...(rows.some((r) => r.bars) ? {} : { chart: { ...b.chart, kind: undefined }, ...(a.slug === 'us/what-cities-spend-most-on' && { examples: undefined }) }) }];
  }));
  return { ...a, places };
}
