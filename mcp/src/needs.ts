/**
 * What the national database has to hold for the rules in this folder to work: how many rows of what, at least.
 * The loader counts them in every national database it makes, before the first write, so a database that lost
 * most of a table is never loaded and never published. Without this the server would go on by a weaker rule,
 * or by none, and say nothing. When a rule here comes to depend on rows of a kind, add them.
 *
 * Each floor is half of what the joined build held on December 25, 2026, rounded down. Raise one when the
 * data has grown well past it. The made-up country of the tests says in its own data that it is one
 * (`test_country`, from test/fixture.py), and then one row of each is enough. The publisher refuses to
 * publish a build that says so.
 */
export const needs: [what: string, rows: string, atLeast: number][] = [
  // 314,401. Places are found by these.
  ["names to find places by", "name_index", 150_000],
  // 11,929. Bethesda and other names without a government.
  ["names of areas without a government", "areas", 5_000],
  // 29,183. Without them a question about a town's schools has no district to name.
  ["towns with their school districts", "town_schools", 14_000],
  // 2,011 and 74,655. Without either kind, compare and rank would use numbers that are known to be in doubt.
  ["notes on totals that jump from one year to the next", "notes WHERE kind='jumps'", 1_000],
  ["notes on figures that another official number contradicts", "notes WHERE kind='contradicts'", 37_000],
];
