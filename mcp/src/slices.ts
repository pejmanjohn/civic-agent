import { UserError } from "./figures.ts";
import type { Read, Filter, plan } from "./plan.ts";
import { vendorSuggestions } from "./suggestions.ts";

const paymentHelp =
  "Filter payments by vendor (=, IN or selective LIKE), or by agency_code and fiscal_year (16,000 rows maximum). Use payments_by_agency or payments_by_category for broader queries. For both together try SELECT period,category,value FROM figures WHERE measure_id='state_payments_agency_category' AND period IN ('FY2020','FY2026').";
const figureHelp =
  "Filter figures by exact government_id or by measure_id and period (= or IN). Use AND, category='' for totals and at most 7,000 input rows. Try find_data for exact keys. For state projections try measure_id IN ('staff_ending','ofm_shortfall') AND period='FY2028'.";
const quote = (v: string) => "'" + v.replaceAll("'", "''") + "'";
export const unquote = (s: string) => (s.startsWith("'") ? s.slice(1, -1).replaceAll("''", "'") : s);
export function exact(read: Read, column: string) {
  const f = read.filters.get(column);
  if (f?.op === "=") return f.values[0];
}
function condition(column: string, { op, values }: Filter) {
  return column + " " + op + " " + (op === "in" ? "(" + values.join(",") + ")" : values[0]);
}
function bound(read: Read, column: string, field = column) {
  const filter = read.filters.get(column);
  return filter && ["in", "="].includes(filter.op) ? condition(field, filter) : undefined;
}
function conditions(read: Read) {
  return [...read.filters].map(([column, f]) => condition(column, f)).join(" AND ");
}

export class Budget {
  reads = 0;
  figures = 0;
  payments = 0;
  candidates = 0;
  hints: string[] = [];
  metadata: D1PreparedStatement[] = [];
  constructor(readonly db: D1Database) {}
  async rows<T>(sql: string, ...args: (string | number)[]) {
    const result = await this.db
      .prepare(sql)
      .bind(...args)
      .all<T>();
    this.reads += result.meta.rows_read;
    return result.results;
  }
  async count(sql: string) {
    const [cell] = await this.rows<{ n: number }>(sql);
    return cell?.n ?? 0;
  }
  async figure(read: Read, sample: boolean) {
    const id = bound(read, "government_id", "value"),
      measure = bound(read, "measure_id", "measure"),
      category = exact(read, "category");
    const years = bound(read, "period");
    const byMeasure = measure ?? "measure=''";
    let n: number;
    if (sample) n = 101;
    else if (id)
      n = await this.count(
        `SELECT sum(n) n FROM figure_sizes WHERE field='government_id' AND ${id} AND ${byMeasure}`,
      );
    else if (measure && category)
      n = await this.count(
        `SELECT sum(n) n FROM category_sizes WHERE ${bound(read, "measure_id")} AND category=${category}${years ? " AND " + years : ""}`,
      );
    else if (years)
      n = await this.count(
        `SELECT sum(n) n FROM figure_sizes WHERE field='period' AND ${bound(read, "period", "value")} AND ${byMeasure}`,
      );
    else if (measure)
      n = await this.count(
        `SELECT sum(n) n FROM figure_sizes WHERE field='measure_id' AND ${bound(read, "measure_id", "value")} AND measure=''`,
      );
    else throw new UserError(figureHelp);
    if (id && years && n > 7000 - this.figures)
      n = await this.count(
        `SELECT sum(n) n FROM figure_sizes WHERE field='period' AND ${bound(read, "period", "value")} AND ${byMeasure}`,
      );
    if (years && n > 7000 - this.figures && category && read.filters.get("measure_id")?.op === "like")
      n = await this.count(
        `SELECT sum(n) n FROM category_sizes WHERE ${condition("measure_id", read.filters.get("measure_id")!)} AND category=${category} AND ${years}`,
      );
    this.figures += n;
    if (this.figures > 7000) throw new UserError(figureHelp);
    const source = sample
      ? "SELECT * FROM figures LIMIT 101"
      : `SELECT * FROM figures WHERE ${conditions(read)}`;
    // Keep exact series flattenable so SQLite can seek by the joined government.
    read.replace(source + (sample ? " OFFSET 0" : measure && category && years ? "" : " LIMIT -1 OFFSET 0"));
    this.metadata.push(
      this.db.prepare(`SELECT m.basis,f.status,max(f.category='') totals,max(f.category<>'') parts,
      max(f.likely_error) flagged,min(f.government_id) first_id,max(f.government_id) last_id,
      min(f.measure_id) first_measure,max(f.measure_id) last_measure,
      group_concat(DISTINCT f.measure_id) measures,
      min(f.period) first_period,max(f.period) last_period,
      max((f.measure_id GLOB '*/fbi_us_*' AND f.period='2021')
       OR (f.measure_id GLOB '*/ncvs_us_*' AND f.period='2006')
       OR (f.measure_id GLOB '*/crime_*' AND f.status='partial')) invalid,
      max(f.measure_id IN ('wa/results-schools/student_math','wa/results-schools/student_ela') AND f.period='2020-21') fall_test
      FROM (${source}) f JOIN measures m ON m.id=f.measure_id GROUP BY m.basis,f.status`),
    );
  }

  async vendorNames(pattern: string) {
    const grams = [...new Set([...pattern.toLowerCase().matchAll(/(?=([a-z0-9]{3}))/g)].map((m) => m[1]))];
    if (!grams.length)
      throw new UserError(
        "Use a longer vendor LIKE pattern with at least three consecutive letters or digits.",
      );
    const [choice] = await this.rows<{ gram: string; n: number }>(
      `SELECT gram,n FROM vendor_grams WHERE gram IN (${grams.map(() => "?")}) ORDER BY n LIMIT 1`,
      ...grams,
    );
    if (!choice)
      throw new UserError("No selective vendor name fragment. Try a longer spelling or use find_data.");
    this.candidates += choice.n;
    if (this.candidates > 2000) throw new UserError(paymentHelp);
    const names = await this.rows<{ vendor: string; row_count: number }>(
      `SELECT DISTINCT t.vendor,t.row_count
      FROM vendor_grams i CROSS JOIN json_each(i.ids) k JOIN vendors v ON v.id=k.value
      JOIN vendor_totals t ON t.vendor=v.vendor WHERE i.gram=? AND t.vendor LIKE ? LIMIT 65`,
      choice.gram,
      pattern,
    );
    if (names.length > 64)
      throw new UserError("More than 64 vendors match. Add another word to vendor LIKE.");
    return names;
  }

  async payment(read: Read, root: string) {
    const { table } = read;
    const vendor = bound(read, "vendor"),
      agency = exact(read, "agency"),
      year = exact(read, "fiscal_year");
    let code = bound(read, "agency_code");
    const like = read.filters.get("vendor");
    if (table !== "payments" && !vendor && like?.op !== "like") {
      if (
        !/^select (?:\*|(?:vendor|amount|payments|row_count|fiscal_year)(?: as \w+)?(?: , (?:vendor|amount|payments|row_count|fiscal_year)(?: as \w+)?)*) from (?:vendor_totals|payments_by_vendor where fiscal_year = \d{4}) order by amount desc(?: limit \d+)?$/.test(
          root,
        )
      )
        throw new UserError(paymentHelp);
      // The internal sort uses the indexed input column, regardless of output aliases.
      const where = year ? "WHERE fiscal_year=" + year : "";
      read.replace(`SELECT * FROM ${table} ${where} ORDER BY amount DESC LIMIT 101`);
      return;
    }
    let where: string;
    if (vendor || like?.op === "like") {
      const matches = vendor
        ? await this.rows<{ vendor: string; row_count: number }>(
            `SELECT vendor,row_count FROM vendor_totals WHERE ${vendor}`,
          )
        : await this.vendorNames(unquote(like!.values[0]));
      where = matches.length ? `vendor IN (${matches.map((m) => quote(m.vendor))})` : "0";
      if (table === "payments") this.payments += matches.reduce((n, m) => n + m.row_count, 0);
      else this.candidates += matches.length * (table === "vendor_totals" ? 1 : 20);
      if (!matches.length && exact(read, "vendor")) {
        const q = unquote(exact(read, "vendor")!);
        const names = await vendorSuggestions(this, q);
        this.hints.push(
          `No exact vendor matches ${q}. ` +
            (names.length ? "Try " + names.join(", ") : "Use find_data to check the spelling."),
        );
      }
    } else {
      if (agency && !code) {
        const codes = await this.rows<{ code: string }>(
          "SELECT code FROM agencies WHERE name=?",
          unquote(agency),
        );
        if (codes.length > 1) throw new UserError("Ambiguous agency name. Specify agency_code.");
        code = "agency_code=" + quote(codes[0]?.code ?? "");
      }
      if (!code) throw new UserError(paymentHelp);
      const years = bound(read, "fiscal_year");
      this.payments += await this.count(
        years
          ? `SELECT sum(row_count) n FROM payments_by_agency WHERE ${code} AND ${years}`
          : `SELECT sum(n) n FROM payment_sizes WHERE ${code}`,
      );
      where = code + (years ? " AND " + years : "");
    }
    if (this.payments > 16000) throw new UserError(paymentHelp);
    read.replace(`SELECT * FROM ${table} WHERE ${where} LIMIT -1 OFFSET 0`);
  }
  async prepare(p: ReturnType<typeof plan>, large: RateLimit, key: string) {
    const root = p.root ? p.render() : "";
    for (const read of p.reads) {
      if (read.table === "figures")
        await this.figure(read, /^select (?:\*|value) from figures(?: limit \d+)?$/.test(root));
      if (["payments", "payments_by_vendor", "vendor_totals"].includes(read.table))
        await this.payment(read, root);
    }
    if (this.figures / 7000 + this.payments / 16000 > 1)
      throw new UserError("Reduce the combined size of the figure and payment filters.");
    // Windows may each sort and re-read their input. Reserve headroom for
    // additional relations on the largest payment slices as well.
    if (this.payments * (p.windows + 0.5 * (p.reads.length - 1)) > 32000)
      throw new UserError("Reduce the payment slice or use fewer windows or joins.");
    if (
      (this.figures / 300 + this.payments / 600 + this.candidates / 500 > 1 || p.reads.length > 3) &&
      !(await large.limit({ key })).success
    )
      throw new UserError("Large query rate limit reached. Retry in one minute or use a smaller slice.");
  }
}
