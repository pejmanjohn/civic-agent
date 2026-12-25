// The national build gives each place, source, measure, category, period and edition a number, in the order it
// meets them. Millions of figures carry those numbers. This says what each number stands for, so that a number
// the site's database has given can stay when the next build would hand out another.
export const numbered = {
  places: "id",
  sources: "id",
  measures: "id",
  categories: "category",
  periods: "period_type||char(31)||period",
  editions: "coalesce(status,'')||char(31)||coalesce(through,'')||char(31)||coalesce(doc,'')",
};
// Which columns of the other tables hold which of those numbers.
export const pointing = [
  ["place", "places"],
  ["county", "places", "counties"],
  ["source", "sources"],
  ["measure", "measures"],
  ["category", "categories", "observations"],
  ["period", "periods", "observations"],
  ["edition", "editions", "observations"],
];

/** The numbers a database or a file holds, as { table: { what it stands for: number } }. `all` runs one SELECT. */
export async function numbersOf(all, where = {}) {
  const held = {};
  for (const [table, what] of Object.entries(numbered))
    held[table] = Object.fromEntries((await all(`SELECT ${what},pk FROM ${table}${where[table] ?? ""}`)).map(Object.values));
  return held;
}

/**
 * The number each row gets: the one the site's database has for the same thing, or the next after its highest.
 * `rows` are { pk, what } in the build's order. Without `held`, `fresh` says what the build alone would give.
 */
export function assign(rows, held, fresh = (row) => row.pk) {
  let next = held ? Object.values(held).reduce((a, b) => Math.max(a, b), 0) : 0;
  return new Map(rows.map((row, i) => [row.pk, held ? (held[row.what] ?? ++next) : fresh(row, i)]));
}
