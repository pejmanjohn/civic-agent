import { noteOn } from "./corrected.ts";
import { fileOf } from "./files.ts";
import { nearest } from "./suggestions.ts";
import { z } from "zod";
import { figurePages, pages } from "./routes.ts";

import { UserError } from "./errors.ts";
import { adjustments, prices } from "./prices.ts";
import { invalidPeriod, series, prohibitedBreak } from "./comparability.ts";
export { UserError };

export const key = z.strictObject({
  government_id: z.string().min(1).max(240),
  measure_id: z.string().min(1).max(240),
  category: z.string().max(300).default("").describe("Exact label. Empty means total."),
  period_type: z
    .enum(["calendar_year", "fiscal_year", "school_year", "biennium", "tax_year", "quarter", "month"])
    .optional(),
  period: z.string().regex(/^(?:FY)?\d{4}(?:-(?:\d\d|Q[1-4]))?$/),
});
const per = z.enum(["resident", "student"]).optional();
export const lookup = key.extend({ per, ...adjustments });
export const comparison = z.strictObject({ items: z.array(key).min(2).max(8), per, ...adjustments });
type Key = z.infer<typeof key>;
type Per = z.infer<typeof per>;
type Note = { kind: "context" | "series_break" | "likely_error"; note: string };
type Figure = Required<Key> & {
  name: string;
  kind: string;
  detail: string;
  value: number;
  status: string;
  data_through: string;
  basis: string;
  unit: string;
  definition: string;
  source_id: string;
  raw_names: string;
  title: string;
  url: string;
  leaves_out: string;
  notes: Note[];
};

type Stored<T> = Omit<T, "notes"> & { notes: string };
type Count = Pick<
  Figure,
  | "measure_id"
  | "period_type"
  | "period"
  | "value"
  | "status"
  | "definition"
  | "title"
  | "url"
  | "leaves_out"
  | "notes"
>;
const notes = `(SELECT json_group_array(json_object('kind',n.kind,'note',n.note)) FROM notes n
  WHERE n.government_id=f.government_id AND n.measure_id=f.measure_id
  AND n.category=f.category AND n.period=f.period) AS notes`;
const selectFigure = `SELECT f.*, g.name,g.kind,g.detail,m.basis,m.unit,m.definition,m.source_id,s.title,s.url,s.leaves_out,${notes},
  (SELECT json_group_array(raw_vendor ORDER BY raw_vendor) FROM vendor_aliases
     WHERE f.measure_id='wa/payments/state_payments_vendor' AND vendor=f.category) AS raw_names
  FROM figures f JOIN governments g ON f.government_id=g.id JOIN measures m ON f.measure_id=m.id
  JOIN sources s ON m.source_id=s.id WHERE f.government_id=? AND f.measure_id=? AND f.category=?
  AND f.period=? AND (? IS NULL OR f.period_type=?) LIMIT 2`;

function exact(row: Key) {
  const { government_id, measure_id, category, period, period_type } = row;
  return { government_id, measure_id, category, period_type, period };
}

async function read(db: D1Database, keys: Key[]) {
  const batch = await db.batch<Stored<Figure>>(
    keys.map((k) =>
      db
        .prepare(selectFigure)
        .bind(
          k.government_id,
          k.measure_id,
          k.category,
          k.period,
          k.period_type ?? null,
          k.period_type ?? null,
        ),
    ),
  );
  const missing = batch.findIndex(({ results }) => results.length !== 1);
  if (missing >= 0) {
    const k = keys[missing];
    const alternatives = await db
      .prepare(
        `SELECT period_type,period,category FROM figures
      WHERE government_id=? AND measure_id=? ORDER BY category,period_type,period DESC LIMIT 12`,
      )
      .bind(k.government_id, k.measure_id)
      .all();
    let hint = "The closest: " + JSON.stringify(alternatives.results.slice(0, 5));
    if (!alternatives.results.length) {
      const related = await db
        .prepare("SELECT measure_id FROM catalogue WHERE government_id=? ORDER BY measure_id LIMIT 400")
        .bind(k.government_id)
        .all<{ measure_id: string }>();
      hint =
        "The closest measures: " +
        nearest(
          k.measure_id,
          related.results.map((r) => r.measure_id),
          5,
        ).join(", ");
    }
    throw new UserError(
      (batch[missing].results.length ? "Specify period_type" : "No exact figure") +
        `. Use find_data to select a reported period and category. ${hint}`,
    );
  }
  return batch.map(({ results }) => {
    const [f] = results;
    const known: Note[] = [...JSON.parse(f.notes), ...noteOn(f.government_id, f.measure_id, f.period, f.value)];
    return { ...f, url: fileOf(f.measure_id, f.period, f.url), notes: known };
  });
}

export function denominator(
  f: Pick<Figure, "unit" | "measure_id" | "period_type" | "period" | "government_id">,
  per: NonNullable<Per>,
) {
  if (f.unit !== "usd")
    throw new UserError("Only dollar amounts can be divided. Try a usd measure or omit per.");
  if (f.measure_id.endsWith("_per_student"))
    throw new UserError("This amount is already per student. Omit per.");
  if (/_per_(person|capita|1000_income)$/.test(f.measure_id))
    throw new UserError("This amount already has a denominator. Omit per.");
  if (f.period_type === "biennium")
    throw new UserError(
      "This period has no single matching year for that count. Omit per or choose annual figures.",
    );
  if (per === "student") return [f.government_id, "students", f.period_type, f.period];
  if (["school_year", "fiscal_year"].includes(f.period_type))
    return [f.government_id, "people", f.period_type, f.period];
  return [f.government_id, "people", "calendar_year", f.period.replace(/^FY/, "")];
}

export function cityWarning(measure: string, category: string, unit: string) {
  if (category && /spend|expense|expend/.test(measure))
    return "A separate fire, library, park or hospital district may provide this service. A city's own filing can leave out those costs.";
  if (!category && unit === "usd" && /spend|expend|expense|revenue|^income/i.test(measure))
    return "City totals can include electric utilities and other services that other cities buy separately.";
}

async function present(
  db: D1Database,
  rows: Figure[],
  options: Pick<z.infer<typeof lookup>, "per" | "inflation" | "keep_up">,
) {
  const periods = rows.map((f) => f.period).sort();
  const price = await prices(db, options, rows[0], periods, rows.length > 1 ? periods.at(-1) : undefined);
  const per = options.per;
  const links = await figurePages(db, rows);
  const countRows = async (keys: Figure[], unit: NonNullable<Per>) =>
    (
      await db.batch<Stored<Count>>(
        keys.map((f) =>
          db
            .prepare(
              `SELECT f.measure_id,f.period_type,
    f.period,f.value,f.status,m.definition,s.title,s.url,s.leaves_out,${notes} FROM figures f
    JOIN measures m ON f.measure_id=m.id JOIN sources s ON s.id=m.source_id
    WHERE government_id=? AND m.unit=? AND period_type=? AND period=? AND category=''
    AND f.likely_error=0 AND m.basis='count' AND m.id IN ('wa/spending-schools/school_enrollment','students','population','wa/about-population/population','wa/about-income-and-inflation/population_april') LIMIT 2`,
            )
            .bind(...denominator(f, unit)),
        ),
      )
    ).map(({ results: [count, extra] }, i) => {
      const f = keys[i];
      if (!count || extra || count.value <= 0 || ["partial", "proposed"].includes(count.status))
        throw new UserError(
          `No single positive matching ${unit} count for ${f.name} in ${f.period}. Omit per or keep_up, or choose periods with counts. Never reuse another year.`,
        );
      return { ...count, page: pages.government(f.government_id), notes: JSON.parse(count.notes) as Note[] };
    });
  const counts = per && (await countRows(rows, per));
  const population =
    options.keep_up && price
      ? await countRows([...rows, ...rows.map((f) => ({ ...f, period: price.to }))], "resident")
      : undefined;
  return rows.map(({ detail, kind, raw_names, ...figure }, i) => {
    const page = links[i];
    const adjusted = price?.adjust(figure.value, figure.period);
    const before = population?.[i],
      after = population?.[i + rows.length];
    const result = {
      ...figure,
      answers: [
        figure.category ? `only ${figure.category}` : "in all",
        options.per
          ? `for each ${options.per}`
          : figure.measure_id.endsWith("_per_student")
            ? "for each student"
            : "",
      ]
        .filter(Boolean)
        .join(", "),
      page,
      source_page: figure.source_id.startsWith("us/") ? figure.url : pages.source(figure.source_id),
      ...(price && { inflation: price.method, adjusted_value: adjusted }),
      ...(before &&
        after && {
          keep_up: adjusted! * (after.value / before.value),
          population: { from: before.value, to: after.value, measure_id: before.measure_id },
        }),
      ...(raw_names !== "[]" ? { raw_names: JSON.parse(raw_names) } : {}),
    };
    if (!counts) return result;
    const count = counts[i];
    return {
      ...result,
      per,
      usd_per: figure.value / count.value,
      ...(price && { adjusted_usd_per: price.adjust(figure.value / count.value, figure.period) }),
      count,
    };
  });
}

export async function getFigures(db: D1Database, input: z.infer<typeof lookup>) {
  const rows = await read(db, [input]);
  return (await present(db, rows, input))[0];
}

export async function compare(db: D1Database, input: z.infer<typeof comparison>) {
  const rows = await read(db, input.items);
  const first = rows[0];
  const mismatch = (["basis", "measure_id", "unit", "period_type", "category"] as const).find((field) =>
    rows.some((f) =>
      field === "measure_id" ? series(f[field]) !== series(first[field]) : f[field] !== first[field],
    ),
  );
  const coverage = (f: Figure) => (f.status === "partial" ? "partial" : "full");
  const reason = mismatch
    ? `${mismatch} differs (${[...new Set(rows.map((f) => f[mismatch] || "total"))].join(", ")})`
    : rows.some((f) => coverage(f) !== coverage(first))
      ? "Cannot compare partial and full periods"
      : rows.some((f) => f.status === "partial" && f.data_through.slice(4) !== first.data_through.slice(4))
        ? "Partial periods end at different points"
        : "";
  if (reason) {
    const other = await db
      .prepare(
        `SELECT government_id,measure_id,category,period_type,period FROM figures
      WHERE measure_id=? AND period_type=? AND category=? AND government_id=? AND period<>?
      AND (status='partial')=? AND substr(data_through,5)=?
      ORDER BY period DESC LIMIT 1`,
      )
      .bind(
        first.measure_id,
        first.period_type,
        first.category,
        first.government_id,
        first.period,
        Number(first.status === "partial"),
        first.data_through.slice(4),
      )
      .first();
    throw new UserError(
      reason +
        ". " +
        (other
          ? "Try these reported figures without per " + JSON.stringify([exact(first), other])
          : `Choose another ${coverage(first)} ${first.period_type} for ${first.measure_id}, category "${first.category}". Use find_data to check availability.`),
    );
  }
  const warnings = new Set<string>();
  const span = rows.map((f) => f.period).sort();
  for (const f of rows) {
    const problem = invalidPeriod(f, span[0], span.at(-1)!);
    if (problem) throw new UserError(problem);
    if (
      f.source_id !== "wa/spending-cities-and-counties" &&
      f.basis === "context" &&
      f.notes.some((n) => n.kind === "likely_error")
    )
      throw new UserError("A likely_error note excludes this figure from comparisons.");
  }
  if (new Set(rows.map((f) => f.data_through?.slice(4)).filter(Boolean)).size > 1)
    warnings.add("These reporting years end on different dates. Check data_through.");
  if (rows.some((f) => f.status !== "final"))
    warnings.add("Check status and data_through. These figures include unfinished or proposed data.");
  if (rows.some((f) => f.kind !== first.kind)) warnings.add("Different kinds of places do different jobs.");
  const districts = new Set(rows.filter((f) => f.kind === "special").map((f) => f.detail));
  if (districts.size > 1)
    warnings.add(
      "These districts provide different services (" +
        [...districts].join(", ") +
        "). Compare districts of the same type.",
    );
  const city =
    rows.some((f) => f.kind === "city") && cityWarning(first.measure_id, first.category, first.unit);
  if (city) warnings.add(city);
  if (
    input.per === "resident" &&
    /police|sheriff/i.test(first.category) &&
    rows.some((f) => f.kind === "city")
  ) {
    for (const f of rows.filter((f) => f.kind === "county")) {
      const count = await db
        .prepare(
          `SELECT value FROM figures WHERE government_id=? AND measure_id='wa/about-population/population_unincorporated'
        AND category='' AND period_type='calendar_year' AND period=?`,
        )
        .bind(f.government_id, f.period)
        .first<number>("value");
      warnings.add(
        `${f.name} ${f.period} includes city residents in the county denominator. The sheriff may serve a smaller area. ` +
          (count === null
            ? "No matching unincorporated count is available."
            : `Unincorporated population was ${count.toLocaleString("en-US")} (${pages.government(f.government_id)}). This is context, not a service-area count.`),
      );
    }
  }
  for (const id of new Set(rows.map((f) => f.government_id))) {
    if (span[0] === span.at(-1)) continue;
    const breaks = await db
      .prepare(
        `SELECT period,note FROM notes WHERE government_id=? AND measure_id=? AND category=?
      AND period>? AND period<=? AND kind='series_break'`,
      )
      .bind(id, first.measure_id, first.category, span[0], span.at(-1))
      .all<{ period: string; note: string }>();
    for (const b of breaks.results) {
      if (prohibitedBreak(b.note)) throw new UserError(b.note);
      warnings.add(`${id} ${b.period} series break. ${b.note}`);
    }
  }
  if (city && !first.category) {
    const utilities = await db.batch(
      rows.map((f) =>
        db
          .prepare(
            `SELECT 1 FROM figures
      WHERE government_id=? AND measure_id=? AND category IN ('Electric or gas utility','Utility charges')
      AND period_type=? AND period=? AND value<>0`,
          )
          .bind(f.government_id, f.measure_id, f.period_type, f.period),
      ),
    );
    for (const [i, f] of rows.entries()) {
      if (utilities[i].results.length)
        warnings.add(
          `${f.name} reports ${first.measure_id === "wa/spending-cities-and-counties/sao_revenue" ? "utility charges" : "electric or gas utility spending"} in ${f.period}.`,
        );
      if (f.detail) warnings.add(f.name + " " + f.detail);
    }
  }
  const figures = await present(db, rows, input);
  for (const f of figures) {
    const attached = [...f.notes, ...("count" in f ? f.count.notes : [])];
    for (const { kind } of attached) {
      if (kind === "likely_error")
        warnings.add(
          `${f.name} ${f.period} has a likely filing error. The filed value is shown unchanged. Exclude it from rankings and trends.`,
        );
      if (kind === "series_break")
        warnings.add(
          `${f.name} ${f.period} has a series break. A reporting change may explain the difference.`,
        );
    }
  }
  return { figures, warnings: [...warnings] };
}
