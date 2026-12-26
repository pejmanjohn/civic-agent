import { z } from "zod";
import { UserError } from "./figures.ts";
import { pages, vendorPaths } from "./routes.ts";
import { dictionary, plan, tokenize } from "./plan.ts";
import { Budget, exact, unquote } from "./slices.ts";
import { suggestions } from "./suggestions.ts";
import { invalidPeriod, sqlConflict } from "./comparability.ts";
import { notInRows } from "./unsure.ts";
export { dictionary } from "./plan.ts";
export const queryInput = z.strictObject({
  state: z
    .string()
    .regex(/^[a-z]{2}$/)
    .optional()
    .describe("State database, such as wa. Defaults to wa."),
  sql: z.string().trim().min(1).max(2400),
});
const rules =
  "Match measure, basis, category and period type. Separate partial periods. Empty category is the total. Check notes by government_id, measure_id, category and period. Exclude likely_error from rankings and trends. Check series_break before inferring change. Use compare for checks and matching counts.";
// Replace only whole, equivalent query shapes. Summing a stored row count works for
// count(*), but arbitrary expressions over payment details cannot use a rollup.
function summary(tokens: string[]) {
  const text = tokens
    .join(" ")
    .replace(
      /^(select (?:vendor|agency|agency_code|category|fiscal_year) , sum \( amount \)) (\w+) from /,
      "$1 as $2 from ",
    )
    .replace(
      /^(select (vendor|agency|agency_code|category|fiscal_year) , sum \( amount \).*?) group by 1\b/,
      "$1 group by $2",
    )
    .replace(
      /^(select (?:vendor|agency|agency_code|category|fiscal_year) , sum \( amount \) as (\w+).*?) order by 2\b/,
      "$1 order by $2",
    );
  const ranking =
    /^select vendor , sum \( amount \)(?: as ([a-z][a-z0-9_]*))? from payments(?: where fiscal_year = (\d{4}))? group by vendor(?: order by (sum \( amount \)|[a-z][a-z0-9_]*) desc)?(?: limit (\d+))?$/.exec(
      text,
    );
  if (ranking && (!ranking[3] || ranking[3] === ranking[1] || ranking[3] === "sum ( amount )")) {
    const [, alias, year, order, limit] = ranking;
    if (!order && limit) return tokens;
    return tokenize(
      `SELECT vendor,amount${alias ? " AS " + alias : ""} FROM ${year ? "payments_by_vendor WHERE fiscal_year=" + year : "vendor_totals"} ORDER BY amount DESC${limit ? " LIMIT " + limit : ""}`,
    );
  }
  if (
    /^select (?:count \( \* \)(?: as \w+)? , )?sum \( amount \)(?: as \w+)? from payments(?: where fiscal_year = \d{4})?$/.test(
      text,
    )
  )
    return tokenize(
      text
        .replace("count ( * )", "coalesce(sum(row_count),0)")
        .replace("from payments", "from payments_by_year"),
    );
  // Scaling and rounding after a SUM preserve the grouping grain. Keep the
  // original expression and alias so positional ORDER BY still works.
  const group =
    /^select (agency_code|agency|category|fiscal_year) , (.+?) from payments(?: where fiscal_year = \d{4})? group by (?:\1|1)(?: order by (?:sum \( amount \)|\w+)(?: asc| desc)?)?(?: limit \d+)?$/.exec(
      text,
    );
  if (
    group &&
    /^(?:round \( )?sum \( amount \)(?: [*/] \d+(?:\.\d+)?(?:e[+-]?\d+)?)?(?: (?:, \d+ )?\))?(?: (?:as )?\w+)?$/.test(
      group[2],
    )
  )
    return tokenize(
      text.replace(
        "from payments",
        "from payments_by_" +
          (group[1] === "category" ? "category" : group[1] === "fiscal_year" ? "year" : "agency"),
      ),
    );
  return tokens;
}

export async function query(
  db: D1Database,
  sql: string,
  limit: RateLimit,
  large: RateLimit,
  key: string,
  state = "wa",
) {
  if (state === "us") throw new UserError("Use get_figures or rank for national measures.");
  const tokens = tokenize(sql);
  // Only flatten the exact vendor ranking form. An arbitrary outer filter could
  // force a scan of every annual vendor, even with an indexed inner ORDER BY.
  const ranking =
    /^with (\w+) as \( (select vendor , sum \( amount \) as (\w+) from payments(?: where fiscal_year = \d{4})? group by vendor) \) select \* from \1 order by \3 desc( limit \d+)?$/.exec(
      tokens.join(" "),
    );
  const p = plan(
    summary(
      ranking ? tokenize(ranking[2] + " order by " + ranking[3] + " desc" + (ranking[4] ?? "")) : tokens,
    ),
  );
  const { tables } = p;
  if (!(await limit.limit({ key })).success)
    throw new UserError(
      "SQL rate limit reached. Wait one minute before retrying SQL. Use find_data and fetch for checked answers, or get_figures for exact keys.",
    );
  const f = tables.has("figures");
  const payments = [...tables].some((t) => t.startsWith("payments") || t.startsWith("vendor_"));
  if (
    tokens.length > 240 ||
    tokens.filter((t) => t === "(").length > 24 ||
    tokens.filter((t) => t === ",").length > 30
  )
    throw new UserError("Simplify the SELECT expressions and grouping.");
  const input = new Budget(db);
  await input.prepare(p, large, key);
  const statements = [db.prepare(`SELECT * FROM (${p.render()}) LIMIT 101`), ...input.metadata];
  if (payments)
    statements.push(
      db.prepare(
        "SELECT fiscal_year,data_through FROM payment_periods WHERE status='partial' ORDER BY fiscal_year DESC LIMIT 10",
      ),
    );
  let result;
  try {
    result = await db.batch<Record<string, unknown>>(statements);
  } catch {
    throw new UserError(
      "Check SQL, column names, aliases and query cost. " +
        [...tables].map((t) => t + " has " + dictionary[t]).join(". "),
    );
  }
  const warnings: string[] = input.hints;
  const read = result.slice(1, 1 + input.metadata.length).flatMap((r) => r.results);
  const no = notInRows(read.flatMap((m) => String(m.measures).split(",")));
  if (no) throw new UserError(no);
  if (
    !warnings.length &&
    (!result[0].results.length ||
      result[0].results.every((row) => Object.values(row).every((v) => v === null)))
  )
    warnings.push(...(await suggestions(input, p.reads)));
  const meta = result.slice(1, 1 + input.metadata.length).flatMap((r) => r.results);
  if (
    f &&
    meta.length &&
    tokens.some((t) =>
      ["order", "join", "group", "over", "sum", "avg", "min", "max", "+", "-", "/", "*"].includes(t),
    )
  ) {
    const ids = [...new Set(meta.flatMap((m) => String(m.measures).split(",")))];
    const conflict = sqlConflict(ids);
    if (conflict) throw new UserError(conflict);
    const periods = meta.flatMap((m) => [String(m.first_period), String(m.last_period)]).sort();
    const start = periods[0],
      end = periods.at(-1)!;
    if (meta.some((m) => m.invalid || (m.fall_test && start !== end)))
      throw new UserError("These input years cannot be compared. Use get_figures to read the notes.");
    for (const measure_id of ids) {
      if (!/^(fbi_|(city_)?median_household_income)/.test(measure_id.split("/").at(-1)!)) continue;
      const reason = invalidPeriod(
        { measure_id, period: start, government_id: "wa", category: "", status: "final" },
        start,
        end,
      );
      if (reason) throw new UserError(reason);
    }
  }
  if (f && meta.some((r) => r.totals) && meta.some((r) => r.parts))
    warnings.push(
      "Inputs include both totals and categories. Summing them together can double-count dollars. Use category='' for totals or category<>'' for the breakdown.",
    );
  if (f && meta.some((r) => r.flagged))
    warnings.push(
      "Inputs include a likely_error filing. Exclude it from rankings and trends with likely_error=0 and check notes for the explanation.",
    );
  const rows: Record<string, unknown>[] = [];
  const links: string[] = [];
  let bytes = 0;
  const first = meta[0];
  const gov =
    f && first && meta.every((r) => r.first_id === first.first_id && r.last_id === first.first_id)
      ? first.first_id
      : null;
  const measure =
    f &&
    first &&
    meta.every((r) => r.first_measure === first.first_measure && r.last_measure === first.first_measure)
      ? first.first_measure
      : null;
  const source =
    typeof measure === "string"
      ? await db
          .prepare("SELECT source_id FROM measures WHERE id=?")
          .bind(measure)
          .all<{ source_id: string }>()
      : null;
  const sourceId = source?.results[0]?.source_id;
  const filter = p.reads.length === 1 ? exact(p.reads[0], "vendor") : undefined;
  const fixedVendor = filter ? unquote(filter) : undefined;
  const names = new Set<string>();
  const recipient = (row: Record<string, unknown>) =>
    (row.measure_id ?? measure) === "wa/payments/state_payments_vendor"
      ? row.category
      : (row.vendor ?? fixedVendor ?? row.raw_vendor);
  const recipients = result[0].results
    .slice(0, 100)
    .map(recipient)
    .filter((v): v is string => typeof v === "string");
  const { paths, reads } = await vendorPaths(db, recipients);
  for (const row of result[0].results) {
    const id = row.government_id ?? gov;
    const vendor = recipient(row);
    const source = row.source_id ?? sourceId;
    let page = payments ? pages.source(state + "/payments") : pages.government(state);
    if (typeof source === "string") page = pages.source(source);
    if (typeof id === "string") page = pages.government(id);
    if (typeof vendor === "string") page = pages.vendor(vendor, paths.get(vendor));
    bytes += new TextEncoder().encode(JSON.stringify(row) + page).length + 5;
    if (bytes > 12000 || rows.length === 100) break;
    rows.push(row);
    links.push(page);
    if (typeof vendor === "string") names.add(vendor);
  }
  if (result[0].results.length && !rows.length)
    throw new UserError("A row exceeds the response limit. Select fewer columns.");
  const vendor_groups: Record<string, string[]> = Object.create(null);
  let rows_read =
    reads + input.reads + (source?.meta.rows_read ?? 0) + result.reduce((n, r) => n + r.meta.rows_read, 0);
  if (names.size) {
    const groups = await db
      .prepare(
        `SELECT vendor,raw_vendor FROM vendor_aliases WHERE vendor IN (${[...names].map(() => "?")}) ORDER BY raw_vendor`,
      )
      .bind(...names)
      .all<{ vendor: string; raw_vendor: string }>();
    rows_read += groups.meta.rows_read;
    for (const r of groups.results) (vendor_groups[r.vendor] ??= []).push(r.raw_vendor);
  }
  return {
    rows,
    pages: links,
    truncated: rows.length < result[0].results.length,
    warnings,
    rows_read,
    ...(names.size ? { vendor_groups } : {}),
    ...(f ? { input_basis_status: meta.map(({ basis, status }) => ({ basis, status })) } : {}),
    ...(payments
      ? {
          basis: "payment",
          partial_years_in_source: result.at(-1)!.results,
          grouping:
            "Name withheld (may be a person) combines many recipients. Never rank it as one vendor. Only published organizations have filed spellings in raw_vendor.",
        }
      : {}),
    rules,
  };
}
