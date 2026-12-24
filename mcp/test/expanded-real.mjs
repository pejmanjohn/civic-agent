import assert from "node:assert/strict";
import { test } from "node:test";
import { execFileSync } from "node:child_process";
import { DatabaseSync } from "node:sqlite";
import { connect } from "./client.mjs";

const { call } = await connect();
const source = new DatabaseSync("../build/public-money.db", { readOnly: true });
const key = (measure_id, period, category = "", government_id = "wa") => ({
  measure_id,
  period,
  category,
  government_id,
});
const value = (k) =>
  source
    .prepare("SELECT value FROM figures WHERE government_id=? AND measure_id=? AND category=? AND period=?")
    .get(k.government_id, k.measure_id, k.category, k.period).value;
const c = "Violent crime";
const grade = "Grade 4 math";
const crime = [
  key("crime_srs_early", "1983", c),
  key("crime_srs", "2011", c),
  key("crime_nibrs", "2024", c),
  key("fbi_wa_violent_crime", "2024"),
];
for (const [a, b] of [
  ...crime.flatMap((a, i) => crime.slice(i + 1).map((b) => [a, b])),
  [key("homeless_person_exits", "FY2025"), key("homeless_household_exits", "FY2025")],
  [key("median_household_income", "2024"), key("acs_median_household_income", "2024")],
  [key("tax_us_per_person", "FY2022"), key("tax_wa_per_person", "FY2022")],
  [key("fbi_us_homicide", "2024"), key("fbi_wa_violent_crime", "2024")],
  [key("naep_score", "2024", grade), key("naep_score_us", "2024", "Grade 8 math")],
])
  test("incompatible " + a.measure_id + " and " + b.measure_id, async () => {
    value(a);
    value(b);
    await call("compare", { items: [a, b] }, /differs/);
  });
for (const [a, b] of [
  ["fbi_wa_violent_crime", "fbi_us_violent_crime"],
  ["naep_score", "naep_score_us"],
  ["naep_proficient", "naep_proficient_us"],
])
  test("matching national pair " + a, async () => {
    const items = [a, b].map((id) => key(id, "2024", id.startsWith("naep") ? grade : ""));
    assert.deepEqual(
      (await call("compare", { items })).figures.map((f) => f.value),
      items.map(value),
    );
  });
for (const [id, from, to, category, message, gov] of [
  ["fbi_us_homicide", "2021", "2022", "", /2021/],
  ["fbi_wa_violent_crime", "2011", "2015", "", /2013/],
  ["ncvs_us_person_rate", "2006", "2007", c, /2006/],
  ["student_math", "2020-21", "2022-23", "", /fall/],
  ["median_household_income", "2010", "2011", "", /model/],
  ["homeless_pit", "2020", "2024", "", /2022/],
  ["crime_nibrs", "2020", "2021", "Aggravated assault", /partial/, "city:airway-heights"],
  ["city_median_household_income", "2021", "2024", "", /five-year/, "city:seattle"],
])
  test("incompatible years " + id, async () => {
    const items = [from, to].map((p) => key(id, p, category, gov));
    items.forEach(value);
    await call("compare", { items }, message);
  });
test("rank excludes partial reports and incompatible test years", async () => {
  const a = await call("rank", { kind: "city", measure_id: "crime_nibrs", period: "2020", category: c });
  assert.ok(a.eligible > 0 && a.excluded.incomparable > 0);
  const b = await call("rank", {
    kind: "school",
    measure_id: "student_math",
    period: "2022-23",
    since: "2020-21",
  });
  assert.ok(!b.rows.length && b.excluded.incomparable > 0);
});
const py = (v, a, b, t, n, m) =>
  JSON.parse(
    execFileSync(
      "python3",
      [
        "-B",
        "-c",
        `
import json,sys
sys.path.insert(0,"../pipeline")
from prices import adjust,keep_up,price_note
v,a,b,t,n,m=json.load(sys.stdin)
print(json.dumps([adjust(v,a,b,t),keep_up(v,a,b,n,m) if n else None,price_note(a,b)]))`,
      ],
      { input: JSON.stringify([v, a, b, t, n, m]) },
    ),
  );
for (const [measure, from, to, type, gov] of [
  ["sao_spending", "2015", "2024", "calendar_year", "city:spokane"],
  ["property_tax_billed", "2015", "2025", "tax_year"],
  ["governmental_spending", "FY2014", "FY2026", "fiscal_year"],
  ["school_spending", "2014-15", "2025-26", "school_year"],
  ["operating_total_revised", "2015-17", "2021-23", "biennium"],
])
  test("matches prices.py " + type, async () => {
    const item = key(measure, from, "", gov),
      total = value(item);
    const population = (p) =>
      type === "biennium"
        ? null
        : value(
            key(
              ["school_year", "fiscal_year"].includes(type) ? "population_april" : "population",
              type === "tax_year" ? p.replace("FY", "") : p,
              "",
              gov,
            ),
          );
    const n = population(from),
      m = population(to);
    const [adjusted, baseline, note] = py(total, from, to, type, n, m);
    const result = await call("get_figures", { ...item, inflation: to, keep_up: !!n });
    assert.equal(result.value, total);
    assert.equal(result.adjusted_value, adjusted);
    assert.equal(result.keep_up ?? null, baseline);
    assert.equal(result.inflation.note ?? null, note);
    assert.equal(result.inflation.status, note ? "provisional" : "final");
    const r = await call("compare", {
      items: [item, { ...item, period: to }],
      inflation: true,
      ...(n ? { per: "resident", keep_up: true } : {}),
    });
    assert.equal(r.figures[0].adjusted_value, adjusted);
    if (n) {
      assert.equal(r.figures[0].adjusted_usd_per, py(total / n, from, to, type)[0]);
      assert.equal(r.figures[0].keep_up, baseline);
    }
  });
test("rank uses each city's own population and exact CPI", async () => {
  const r = await call("rank", {
    kind: "city",
    measure_id: "sao_spending",
    since: "2015",
    period: "2024",
    keep_up: true,
    inflation: true,
    limit: 5,
  });
  assert.equal(r.rows.length, 5);
  assert.ok(r.rows_read < 25000);
  for (const row of r.rows) {
    const k = key("sao_spending", "2015", "", row.government_id);
    const [adjusted, baseline] = py(value(k), "2015", "2024", "calendar_year", row.previous_count, row.count);
    assert.equal(row.previous, adjusted);
    assert.equal(row.keep_up, baseline);
    assert.equal(row.change, row.value - baseline);
  }
});
test("no missing index or inflation for a non-money series", async () => {
  await call("get_figures", { ...key("governmental_spending", "FY2014"), inflation: "FY2090" }, /published/);
  await call("get_figures", { ...key("student_math", "2022-23"), inflation: true }, /dollar/);
});
for (const [a, b, pattern] of [
  ["crime_srs", "crime_nibrs", /one crime/],
  ["homeless_household_exits", "homeless_person_exits", /household/],
  ["median_household_income", "acs_median_household_income", /OFM/],
  ["tax_wa_per_person", "tax_us_per_person", /matching/],
])
  test("SQL cannot rank across " + a + " and " + b, async () => {
    const sql = `SELECT measure_id,value FROM figures WHERE government_id='wa' AND measure_id IN ('${a}','${b}') ORDER BY value DESC LIMIT 5`;
    await call("query", { sql }, pattern);
  });
test("SQL cannot compare a disallowed FBI year", async () => {
  await call(
    "query",
    { sql: "SELECT period,value FROM figures WHERE measure_id='fbi_us_homicide' ORDER BY value" },
    /cannot be compared/,
  );
});
