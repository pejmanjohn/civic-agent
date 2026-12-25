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
// Which columns of the other tables hold which of those numbers. With a third name, only in that table.
export const pointing = [
  ["place", "places"],
  ["county", "places", "counties"],
  ["source", "sources"],
  ["measure", "measures"],
  ["category", "categories", "observations"],
  ["period", "periods", "observations"],
  ["edition", "editions", "observations"],
];
// Whole numbers that only count something. Every other whole number in a national table has to be in `pointing`,
// or the loader stops: a number it didn't know about would stay the build's where the site's belongs.
export const counts = { places: ["population", "active"], zips: ["n", "alone"] };

/** What is wrong with a table's whole-number columns, or nothing. `columns` are { name, type } as SQLite gives them. */
export function unknown(table, columns) {
  for (const { name, type } of columns) {
    const known =
      (name === "pk" && table in numbered) ||
      counts[table]?.includes(name) ||
      pointing.some(([column, , only]) => column === name && (!only || only === table));
    if (/^INT/i.test(type) && !known)
      return `Nothing was written, because the loader doesn't know what the whole number in ${table}.${name} is: add it to \`pointing\` in mcp/scripts/numbers.mjs when it is the number of a place, source, measure, category, period or edition, and to \`counts\` when it only counts something.`;
  }
}

/**
 * The numbers a database holds, as { table: { what it stands for: number } }, for each numbered table it has.
 * `all` runs one SELECT. A state's database has none: its sources and measures go by their ids.
 */
export async function numbersOf(all) {
  const tables = (await all("SELECT name FROM sqlite_schema WHERE type='table' AND sql LIKE '%pk INTEGER PRIMARY KEY%'")).map((row) => Object.values(row)[0]);
  const held = {};
  for (const [table, what] of Object.entries(numbered))
    if (tables.includes(table)) held[table] = Object.fromEntries((await all(`SELECT ${what},pk FROM ${table}`)).map(Object.values));
  return held;
}

/**
 * The number each row gets: the one the site's database has for the same thing, or the next after its highest.
 * `rows` are { pk, what } in the build's order. Without `held`, `fresh` says what the build alone would give.
 */
export function assign(rows, held, fresh = (row) => row.pk) {
  let next = held ? Object.values(held).reduce((a, b) => Math.max(a, b), 0) : 0;
  return new Map(rows.map((row, i) => [row.pk, held ? (Object.hasOwn(held, row.what) ? held[row.what] : ++next) : fresh(row, i)]));
}

/**
 * Why a file may not be written over a database that holds `held`, or nothing. A file made with the database's
 * numbers gives nothing the database knows another number. One that was numbered anew does, for about half of
 * everything, and each of those drags all its rows along. `file` is a node:sqlite database.
 */
export function anew(file, held) {
  const tables = file.prepare("SELECT name FROM sqlite_schema WHERE type='table' AND sql LIKE '%pk INTEGER PRIMARY KEY%'").all().map((row) => row.name);
  for (const [table, what] of Object.entries(numbered)) {
    if (!held[table] || !tables.includes(table)) continue;
    const moved = file.prepare(`SELECT pk,${what} AS what FROM ${table}`).all().filter((row) => Object.hasOwn(held[table], row.what) && held[table][row.what] !== row.pk).length;
    if (moved)
      return `Nothing was written, because ${moved.toLocaleString("en-US")} ${table} have another number in this file than in the database the site reads, and every row that carries one would be written again: publish with mcp/scripts/publish.mjs or load with \`load.mjs --local\`, which keep the site's numbers by themselves.`;
  }
}
