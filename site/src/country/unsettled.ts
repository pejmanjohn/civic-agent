/* Three stories were made before the numbers of what single places spent were held against anything. Their lines about one place print
   exact dollars from the national file and set them beside "a typical city its size" or beside other districts. By the rules of
   checked.ts neither may stand there. Until the stories are made again with new data, their lines are cut when they are drawn, and mcp/src/country.ts doesn't
   hand them out. What the stories say about the whole country and about each state stays. No Node here. */

/** Everything about spending in a line of the story about special districts: "Together they spent $1.4 million in one budget year." */
const DISTRICTS = / ?(?:For [^$.]{1,40} we have spending on file|Together they spent|It spent|Only one has spending on file)[^$]*\$[\d,.]*\d(?: (?:million|billion))?(?: in one budget year)?\./g;

/** "But it paid **$8,000** in interest that year": that it paid some is why it probably owed something, and the amount is spending. */
const INTEREST = /( paid) \*{0,2}\$[\d,.]*\d(?: (?:million|billion))?\*{0,2} in (interest)/g;

type Row = { name: string; say: string; bars?: unknown; beside?: unknown };
const LINES: Record<string, <R extends Row>(row: R) => R> = {
  'us/what-cities-spend-most-on': (row) => ({ ...row, say: `The page of ${row.name} says it, and how sure that is.`, bars: undefined, beside: undefined }),
  'us/special-districts-where-i-live': (row) => ({ ...row, say: row.say.replace(DISTRICTS, ''), bars: undefined, beside: undefined }),
  'us/what-my-city-owes': (row) => ({ ...row, say: row.say.replace(INTEREST, '$1 $2') }),
};
/** The lines of a story about single places, as they may be drawn. */
export const lineOf = <R extends Row>(slug: string, row: R): R => LINES[slug]?.(row) ?? row;

type Block = { rows: Row[]; chart: object };
/** A story with its places. Without bars there is no chart under a place. */
export function unsettled<A extends { slug: string; places?: Record<string, Block> }>(a: A): A {
  if (!LINES[a.slug] || !a.places) return a;
  const places = Object.fromEntries(Object.entries(a.places).map(([id, b]) => {
    const rows = b.rows.map((r) => lineOf(a.slug, r));
    return [id, { ...b, rows, ...(rows.some((r) => r.bars) ? {} : { chart: { ...b.chart, kind: undefined } }) }];
  }));
  return { ...a, places };
}
