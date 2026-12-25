import { z } from "zod";
import { pages } from "./routes.ts";
import { UserError } from "./errors.ts";

export const adjustments = {
  inflation: z
    .union([z.boolean(), z.string().regex(/^(?:FY)?\d{4}(?:-\d{2})?$/)])
    .optional()
    .describe(
      "True for latest published dollars (ending period for compare/rank), or a matching target period such as FY2026.",
    ),
  keep_up: z
    .boolean()
    .optional()
    .describe(
      "Also show the total if only inflation and population growth had changed it. Use annual totals for the same place. For rank set since.",
    ),
};
type Options = { inflation?: boolean | string; keep_up?: boolean };
type Index = { period: string; cpi: number; status: string; note: string };
type Measure = { measure_id: string; unit: string; period_type: string };

export async function prices(db: D1Database, options: Options, f: Measure, periods: string[], end?: string) {
  if (!options.inflation && !options.keep_up) return;
  if (f.unit !== "usd" || /_per_1000_income$/.test(f.measure_id))
    throw new UserError("Inflation requires a dollar amount.");
  if (
    options.keep_up &&
    (/(_per_|wage|average_annual_pay|household_income)/.test(f.measure_id) || f.period_type === "biennium")
  )
    throw new UserError("Use keep_up on annual dollar totals with a matching population.");
  const kind = f.period_type === "tax_year" ? "calendar_year" : f.period_type;
  const target = typeof options.inflation === "string" ? options.inflation : end;
  const result = await db
    .prepare(
      `SELECT period,cpi,status,note FROM price_indexes WHERE kind=? AND
    (period IN (SELECT value FROM json_each(?)) OR period=coalesce(?,(SELECT max(period) FROM price_indexes WHERE kind=?)))
    ORDER BY period`,
    )
    .bind(kind, JSON.stringify(periods), target ?? null, kind)
    .all<Index>();
  const indexes = new Map(result.results.map((row) => [row.period, row]));
  const to = target ?? result.results.at(-1)?.period;
  if (!to || !indexes.has(to) || periods.some((period) => !indexes.has(period)))
    throw new UserError(
      "No published US CPI-U for this period. Use a matching year type and a published target.",
    );
  const note = result.results.find((i) => i.note)?.note;
  return {
    to,
    reads: result.meta.rows_read,
    method: {
      dollars_of: to,
      status: note ? "provisional" : "final",
      note,
      method:
        "National all-items CPI-U. Multiply by target index / original index for " +
        kind +
        (kind === "biennium" ? " (mean of both fiscal years)." : ".") +
        (options.keep_up
          ? " For keep_up multiply the adjusted total by target population / original population."
          : ""),
      source: pages.source("wa/about-income-and-inflation"),
    },
    adjust: (value: number, period: string) => value * (indexes.get(to)!.cpi / indexes.get(period)!.cpi),
  };
}
