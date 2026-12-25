import { populationSQL, checkResident } from "./national";
import { z } from "zod";
import { changeWarning } from "./place";
import { cityWarning, denominator, lookup, UserError } from "./figures";
import { pages } from "./routes";
import { nearest } from "./suggestions";
import { prices } from "./prices";
import { invalidPeriod, prohibitedBreak } from "./comparability";

export const ranking = lookup.omit({ government_id: true }).extend({
  kind: z.enum(["city", "county", "school", "special", "district", "state", "town", "tribe"]),
  district_type: z
    .string()
    .trim()
    .min(1)
    .max(120)
    .optional()
    .describe("For special districts only. Exact governments.detail, for example Port/Airport District."),
  county: z.string().trim().min(1).max(80).optional(),
  min_population: z
    .number()
    .nonnegative()
    .optional()
    .describe("Minimum in the ending year, cities and counties only."),
  min_enrollment: z.number().nonnegative().optional().describe("Minimum in the ending school year."),
  since: lookup.shape.period.optional().describe("Rank by ending value minus this earlier value."),
  change: z.enum(["absolute", "percent"]).default("absolute"),
  order: z.enum(["top", "bottom"]).default("top"),
  limit: z.number().int().min(1).max(50).default(10),
});
type Input = z.infer<typeof ranking>;
type Place = { id: string; name: string; county: string; detail: string };
type Source = {
  title: string;
  url: string;
  leaves_out: string;
  source_id: string;
  unit: string;
  basis: string;
  definition: string;
};
type Cell = {
  government_id: string;
  period: string;
  period_type: NonNullable<Input["period_type"]>;
  value: number;
  likely_error: number;
  status: string;
  data_through: string;
};
type Ranked = {
  government_id: string;
  name: string;
  value: number;
  change?: number;
  series_break?: string[];
};
type Break = { government_id: string; period: string; note: string };

const series = `SELECT government_id,period,period_type,value,likely_error,status,data_through
 FROM figures WHERE measure_id=? AND category=? AND period=?`;
const source = `SELECT m.unit,m.basis,m.definition,m.source_id,s.title,s.url,s.leaves_out
 FROM measures m JOIN sources s ON s.id=m.source_id WHERE m.id=?`;

function byPlace(cells: Cell[], type: string) {
  return new Map(cells.filter((c) => c.period_type === type).map((c) => [c.government_id, c]));
}

export async function rank(db: D1Database, input: Input, limit: RateLimit, client: string) {
  const { kind, period, category, measure_id, per, since, change, district_type } = input;
  if (
    input.keep_up &&
    (!since ||
      per ||
      !["city", "county"].includes(kind) ||
      (typeof input.inflation === "string" && input.inflation !== period))
  )
    throw new UserError("For keep_up use city or county totals, since and ending-period dollars. Omit per.");
  if ((kind === "special") !== Boolean(district_type))
    throw new UserError(
      "Set district_type only for special districts. Pick one governments.detail, such as Port/Airport District.",
    );
  if (since && (since >= period || since.replace(/\d/g, "0") !== period.replace(/\d/g, "0")))
    throw new UserError("Choose an earlier period of the same type for since.");
  if (!since && change === "percent") throw new UserError("Set since to rank by percent change.");
  if ((per === "student" || input.min_enrollment !== undefined) && kind !== "school")
    throw new UserError("Student counts require a school district.");
  if (
    (per === "resident" || input.min_population !== undefined) &&
    kind !== "city" &&
    kind !== "county" &&
    kind !== "state" &&
    kind !== "town"
  )
    throw new UserError("Population counts are available for cities and counties.");
  if (!(await limit.limit({ key: client })).success)
    throw new UserError("Analysis rate limit reached. Retry in one minute.");
  if (measure_id.startsWith("us/")) return nationalRank(db, input);
  const periods = since ? [period, since] : [period];
  const batch = await db.batch([
    db.prepare(source).bind(measure_id),
    db.prepare("SELECT id,name,county,detail FROM governments WHERE kind=?").bind(kind),
    ...periods.map((year) => db.prepare(series).bind(measure_id, category, year)),
  ]);
  let rows_read = batch.reduce((n, r) => n + r.meta.rows_read, 0);
  const info = batch[0].results[0] as Source | undefined;
  if (!info) {
    const available = await db.prepare("SELECT id FROM measures ORDER BY id LIMIT 100").all<{ id: string }>();
    throw new UserError(
      "Unknown measure. Try " +
        nearest(
          measure_id,
          available.results.map((m) => m.id),
        ).join(", ") +
        ".",
    );
  }
  const county = input.county?.replace(/ county$/i, "").toLowerCase();
  const candidates = batch[1].results as Place[];
  const selected = candidates.filter(
    (g) =>
      (!district_type || district_type.toLowerCase() === g.detail.toLowerCase()) &&
      (!county || county === (kind === "county" ? g.name.replace(/ County$/i, "") : g.county).toLowerCase()),
  );
  if (!selected.length) {
    const field =
      district_type && !candidates.some((g) => g.detail.toLowerCase() === district_type.toLowerCase())
        ? "detail"
        : "county";
    const names = candidates.map((g) => g[field]).filter(Boolean);
    throw new UserError(
      `No places match. For ${field} try ${nearest(field === "detail" ? district_type! : (county ?? ""), names).join(", ")}.`,
    );
  }
  const ids = new Set(selected.map((g) => g.id));
  const data = batch.slice(2).map((r) => (r.results as Cell[]).filter((c) => ids.has(c.government_id)));
  const types = new Set(data.flat().map((c) => c.period_type));
  if (!input.period_type && types.size > 1)
    throw new UserError("Specify period_type to separate year types.");
  const period_type = input.period_type ?? [...types][0];
  const price = await prices(
    db,
    input,
    { ...info, measure_id, period_type },
    periods,
    since ? period : undefined,
  );
  rows_read += price?.reads ?? 0;
  const amounts = data.map((rows) => byPlace(rows, period_type));
  const minimum = input.min_enrollment ?? input.min_population;
  const needsCount =
    per ??
    (input.keep_up
      ? "resident"
      : minimum !== undefined
        ? kind === "school"
          ? "student"
          : "resident"
        : undefined);
  const counts: Map<string, Cell>[] = [];
  let countSource: Source | undefined;
  let breaks: Break[] = [];
  if (needsCount && period_type) {
    let countId = measure_id.includes("/")
      ? ["fiscal_year", "school_year"].includes(period_type)
        ? "wa/about-income-and-inflation/population_april"
        : "wa/about-population/population"
      : "population";
    if (needsCount === "student") {
      const options = await db
        .prepare(
          "SELECT id FROM measures WHERE id IN ('wa/spending-schools/school_enrollment','students') AND basis='count' AND unit='students'",
        )
        .all<{ id: string }>();
      rows_read += options.meta.rows_read;
      if (options.results.length !== 1) throw new UserError("No single matching student count is available.");
      countId = options.results[0].id;
    }
    const requests = (per || input.keep_up ? periods : [period]).map((year) => {
      const [, , type, label] = denominator(
        {
          government_id: "",
          measure_id: per ? measure_id : "",
          period_type,
          period: year,
          unit: per ? info.unit : "usd",
        },
        needsCount,
      );
      return { type, statement: db.prepare(series + " AND period_type=?").bind(countId, "", label, type) };
    });
    const result = await db.batch([db.prepare(source).bind(countId), ...requests.map((r) => r.statement)]);
    rows_read += result.reduce((n, r) => n + r.meta.rows_read, 0);
    countSource = result[0].results[0] as Source;
    requests.forEach((r, i) => counts.push(byPlace(result[i + 1].results as Cell[], r.type)));
  }
  if (since) {
    const r = await db
      .prepare(
        `SELECT government_id,period,note FROM notes WHERE measure_id=? AND category=?
     AND kind='series_break' AND period>? AND period<=? ORDER BY period`,
      )
      .bind(measure_id, category, since, period)
      .all<Break>();
    rows_read += r.meta.rows_read;
    breaks = r.results;
  }
  const excluded = {
    no_figure: 0,
    likely_error: 0,
    missing_count: 0,
    below_minimum: 0,
    nonpositive_baseline: 0,
    incomparable: 0,
    estimated: 0,
  };
  const coverage = new Set<string>(),
    statuses = new Set<string>(),
    warnings: string[] = [];
  const ranked: Ranked[] = [];
  const ends = new Set<string>();
  const reasons = new Set<string>();
  for (const { id, name } of selected) {
    const cells = amounts.map((a) => a.get(id));
    if (!cells.every((c): c is Cell => !!c)) {
      excluded.no_figure++;
      continue;
    }
    const denominators = counts.map((c) => c.get(id));
    if ([...cells, ...denominators].some((c) => c?.status === "estimated")) {
      excluded.estimated++;
      continue;
    }
    const changes = breaks.filter((b) => b.government_id === id);
    const reason =
      cells
        .map((c) => invalidPeriod({ ...c, measure_id, category }, since ?? period, period))
        .find(Boolean) ?? changes.find((b) => prohibitedBreak(b.note))?.note;
    if (reason) {
      excluded.incomparable++;
      reasons.add(reason);
      continue;
    }
    if ([...cells, ...denominators].some((c) => c?.likely_error)) {
      excluded.likely_error++;
      continue;
    }
    if (denominators.some((c) => !c || c.value <= 0 || ["partial", "proposed"].includes(c.status))) {
      excluded.missing_count++;
      continue;
    }
    if (minimum !== undefined && denominators[0]!.value < minimum) {
      excluded.below_minimum++;
      continue;
    }
    const [value, previous] = cells.map((c, i) => {
      const n = per ? c.value / denominators[i]!.value : c.value;
      return price ? price.adjust(n, c.period) : n;
    });
    const baseline = input.keep_up ? previous * (denominators[0]!.value / denominators[1]!.value) : previous;
    if (change === "percent" && previous <= 0) {
      excluded.nonpositive_baseline++;
      continue;
    }
    const delta = since
      ? change === "percent"
        ? (100 * (value - baseline)) / baseline
        : value - baseline
      : undefined;
    for (const c of cells) {
      coverage.add(c.status === "partial" ? "partial " + c.data_through.slice(4) : "full");
      if (c.data_through) ends.add(c.data_through.slice(4));
      statuses.add(c.status);
    }
    ranked.push({
      government_id: id,
      name,
      value,
      ...(needsCount ? { count: denominators[0]?.value } : {}),
      ...(since
        ? {
            previous,
            change: delta,
            ...(per || input.keep_up ? { previous_count: denominators[1]?.value } : {}),
            ...(input.keep_up && { keep_up: baseline }),
          }
        : {}),
      ...(changes.length ? { series_break: changes.map((b) => b.period) } : {}),
    });
  }
  if (ends.size > 1) warnings.push("Reporting years end on different dates.");
  if (excluded.estimated) warnings.push("The ranking leaves out estimated figures.");
  if (coverage.size > 1)
    throw new UserError(
      "Cannot rank partial and full periods or partial periods ending at different points.",
    );
  const warning = kind === "city" && cityWarning(measure_id, category, info.unit);
  if (excluded.incomparable)
    warnings.push(
      `Excluded ${excluded.incomparable} incomparable returns. ${[...reasons].slice(0, 2).join(" ")}`,
    );
  if (warning) warnings.push(warning);
  if (excluded.likely_error)
    warnings.push(`Excluded ${excluded.likely_error} likely_error filings or counts from the ranking.`);
  if ([...statuses].some((s) => s !== "final"))
    warnings.push("Some periods are unfinished or proposed. Check status before comparing.");
  if (ranked.some((r) => r.series_break))
    warnings.push(
      "A series break may explain a change. Check the flagged periods in notes before drawing conclusions.",
    );
  if (!ranked.length) {
    warnings.push("No matching places remain. Check category, period, counts and filters with find_data.");
    if (!data[0].length) {
      const options = await db
        .prepare("SELECT category,period FROM category_sizes WHERE measure_id=? LIMIT 500")
        .bind(measure_id)
        .all<{ category: string; period: string }>();
      rows_read += options.meta.rows_read;
      const cats = options.results.map((o) => o.category);
      if (!cats.includes(category))
        warnings.push(
          "For category try " +
            nearest(category, cats)
              .map((c) => c || "'' (total)")
              .join(", ") +
            ".",
        );
      else
        warnings.push(
          "Reported periods for this category include " +
            nearest(
              period,
              options.results.filter((o) => o.category === category).map((o) => o.period),
            ).join(", ") +
            ".",
        );
    }
  }
  const metric = (r: (typeof ranked)[number]) => r.change ?? r.value;
  ranked.sort(
    (a, b) =>
      (input.order === "top" ? -1 : 1) * (metric(a) - metric(b)) ||
      a.government_id.localeCompare(b.government_id),
  );
  const rows = ranked.slice(0, input.limit);
  const cite = ({ source_id, title, url, leaves_out }: Source) => ({
    title,
    url,
    leaves_out,
    page: pages.source(source_id),
  });
  return {
    kind,
    district_type,
    measure_id,
    category,
    period_type,
    period,
    since,
    per,
    order: input.order,
    ranked_by: since ? change + (input.keep_up ? " change from keep_up" : " change") : "value",
    inflation: price?.method,
    basis: info.basis,
    unit: per ? "usd_per_" + per : info.unit,
    definition: info.definition,
    source: cite(info),
    ...(countSource ? { count_source: cite(countSource) } : {}),
    status: [...statuses],
    coverage: [...coverage],
    places: selected.length,
    eligible: ranked.length,
    excluded,
    warnings,
    rows,
    pages: rows.map((r) => pages.government(r.government_id)),
    rows_read,
  };
}

async function nationalRank(db: D1Database, input: Input) {
  const { measure_id, period, period_type, category, kind, order, limit, per } = input;
  if (
    per === "student" ||
    input.since ||
    input.inflation ||
    input.keep_up ||
    input.county ||
    input.district_type ||
    input.min_enrollment !== undefined ||
    input.min_population !== undefined
  )
    throw new UserError(
      "Choose one period and one kind of place. National rankings allow per: resident, without local filters.",
    );
  const source = await db
    .prepare(
      `SELECT m.pk,m.label,m.unit,m.basis,m.definition,s.id source_id,s.url,s.title,s.leaves_out
    FROM measures m JOIN sources s ON s.pk=m.source WHERE m.id=?`,
    )
    .bind(measure_id)
    .first<{ pk: number; unit: string; basis: string }>();
  if (!source) throw new UserError("Unknown national measure. Use find_data to check the measure_id.");
  if (per) checkResident(source.unit, measure_id);
  const population = per
    ? populationSQL("coalesce(nullif(e.through,''),replace(d.period,'FY','')||'-12-31')")
    : "NULL";
  const select = `WITH points AS MATERIALIZED (
    SELECT p.id government_id,p.name,o.value,e.through,d.period_type,p.pk,o.measure,
      CASE WHEN EXISTS (SELECT 1 FROM notes n WHERE n.place=o.place AND n.measure=o.measure AND n.period=d.period
        AND n.category IN ('',c.category) AND n.kind='likely_error') THEN 'likely_error' ELSE e.status END status,
      ${population} population
    FROM observations o INDEXED BY ranking JOIN places p ON p.pk=o.place JOIN categories c ON c.pk=o.category
    JOIN periods d ON d.pk=o.period JOIN editions e ON e.pk=o.edition
    WHERE o.measure=? AND o.period IN (SELECT pk FROM periods WHERE period=?) AND o.category=(SELECT pk FROM categories WHERE category=?) AND p.kind=? AND (? IS NULL OR d.period_type=?)
  ), scored AS (SELECT *, ${per ? "value/json_extract(population,'$.value')" : "value"} score FROM points)`;
  const args = [source.pk, period, category, kind, period_type ?? null, period_type ?? null];
  const keep = kind === "state" ? ["final", "estimated", "provisional"] : ["final"];
  const direction = order === "top" ? "DESC" : "ASC";
  const [summary, rows] = await db.batch<Record<string, unknown>>([
    db
      .prepare(
        select +
          ` SELECT status,period_type,count(*) n,count(score) counted,min(substr(through,5)) first,max(substr(through,5)) last FROM scored GROUP BY status,period_type`,
      )
      .bind(...args),
    db
      .prepare(
        select +
          `, top AS MATERIALIZED (SELECT * FROM scored WHERE status IN (SELECT value FROM json_each(?)) AND score IS NOT NULL
      ORDER BY score ${direction},government_id LIMIT ?)
      SELECT government_id,name,value,status,through,period_type,population,score,
        (SELECT x.value FROM figures x WHERE x.place=top.pk AND x.measure=top.measure AND x.category=?
          AND x.period_type=top.period_type AND x.period<? ORDER BY x.period DESC LIMIT 1) previous
        FROM top ORDER BY score ${direction},government_id`,
      )
      .bind(...args, JSON.stringify(keep), limit, category, period),
  ]);
  const counts = summary.results as {
    status: string;
    period_type: string;
    n: number;
    counted: number;
    first: string;
    last: string;
  }[];
  if (new Set(counts.map((r) => r.period_type)).size > 1)
    throw new UserError("Specify period_type to separate year types.");
  const included = counts.filter((c) => keep.includes(c.status));
  const warnings: string[] = [];
  const excluded = Object.fromEntries(
    counts.filter((c) => !keep.includes(c.status)).map((c) => [c.status, c.n]),
  );
  const missing = included.reduce((n, r) => n + r.n - r.counted, 0);
  if (missing) excluded.no_population = missing;
  if (included.some((r) => r.status !== "final"))
    warnings.push("State results include estimates or provisional figures. Check each row's status.");
  if (excluded.estimated) warnings.push("The ranking leaves out estimated figures.");
  if (excluded.likely_error)
    warnings.push(
      `The ranking leaves out ${excluded.likely_error} figures that are probably wrong. Their source notes say why.`,
    );
  if (new Set(included.flatMap((r) => [r.first, r.last])).size > 1)
    warnings.push("Reporting years end on different dates.");
  if (!included.length) warnings.push("No eligible figures for this period, category and kind of place.");
  const { pk, ...details } = source;
  return {
    measure_id,
    period,
    kind,
    category,
    order,
    per,
    source: details,
    eligible: included.reduce((n, r) => n + r.counted, 0),
    excluded,
    warnings,
    rows: rows.results.map(({ population, score, ...r }) => ({
      ...r,
      ...(per && { per_resident: score, count: JSON.parse(String(population)) }),
      warning: changeWarning(Number(r.value), r.previous as number | null),
    })),
    pages: rows.results.map((r) => pages.government(String(r.government_id))),
  };
}
