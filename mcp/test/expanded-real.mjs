import assert from "node:assert/strict";
import { test } from "node:test";
import { execFileSync } from "node:child_process";
import { DatabaseSync } from "node:sqlite";
import { connect } from "./client.mjs";

const { call } = await connect();
const source = new DatabaseSync("../build/wa.db", { readOnly: true });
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
test("shared household income measures compare across state and national records", async () => {
  const items = [
    key("wa/about-income-and-inflation/city_median_household_income", "2024", "", "wa/seattle"),
    key("us/about-people-and-homes/median_income", "2024", "", "or/portland"),
  ];
  const { figures } = await call("compare", { items });
  const us = new DatabaseSync("../build/us.db", { readOnly: true });
  const portland = us
    .prepare(
      `SELECT f.value FROM figures f JOIN measures m ON m.pk=f.measure
    JOIN places p ON p.pk=f.place WHERE p.id=? AND m.id=? AND f.period=? AND f.category=''`,
    )
    .get(items[1].government_id, items[1].measure_id, items[1].period);
  assert.deepEqual(
    figures.map((f) => f.value),
    [value(items[0]), portland.value],
  );
  us.close();
  await call(
    "compare",
    { items: [items[0], { ...items[1], measure_id: "us/about-people-and-homes/median_rent" }] },
    /no shared measure/,
  );
});
const grade = "Grade 4 math";
const crime = [
  key("wa/results-crime/crime_srs_early", "1983", c),
  key("wa/results-crime/crime_srs", "2011", c),
  key("wa/results-crime/crime_nibrs", "2024", c),
  key("wa/results-federal-crime-counts/fbi_wa_violent_crime", "2024"),
];
for (const [a, b] of [
  ...crime.flatMap((a, i) => crime.slice(i + 1).map((b) => [a, b])),
  [
    key("wa/spending-homelessness/homeless_person_exits", "FY2025"),
    key("wa/spending-homelessness/homeless_household_exits", "FY2025"),
  ],
  [
    key("wa/about-income-and-inflation/median_household_income", "2024"),
    key("wa/about-income-and-inflation/acs_median_household_income", "2024"),
  ],
  [
    key("wa/taxes-comparison/tax_us_per_person", "FY2022"),
    key("wa/taxes-comparison/tax_wa_per_person", "FY2022"),
  ],
  [
    key("wa/results-federal-crime-counts/fbi_us_homicide", "2024"),
    key("wa/results-federal-crime-counts/fbi_wa_violent_crime", "2024"),
  ],
  [
    key("wa/results-national-tests/naep_score", "2024", grade),
    key("wa/results-national-tests/naep_score_us", "2024", "Grade 8 math"),
  ],
])
  test("incompatible " + a.measure_id + " and " + b.measure_id, async () => {
    value(a);
    value(b);
    await call("compare", { items: [a, b] }, /differs/);
  });
for (const [a, b] of [
  [
    "wa/results-federal-crime-counts/fbi_wa_violent_crime",
    "wa/results-federal-crime-counts/fbi_us_violent_crime",
  ],
  ["wa/results-national-tests/naep_score", "wa/results-national-tests/naep_score_us"],
  ["wa/results-national-tests/naep_proficient", "wa/results-national-tests/naep_proficient_us"],
])
  test("matching national pair " + a, async () => {
    const items = [a, b].map((id) => key(id, "2024", id.includes("/naep") ? grade : ""));
    assert.deepEqual(
      (await call("compare", { items })).figures.map((f) => f.value),
      items.map(value),
    );
  });
for (const [id, from, to, category, message, gov] of [
  ["wa/results-federal-crime-counts/fbi_us_homicide", "2021", "2022", "", /2021/],
  ["wa/results-federal-crime-counts/fbi_wa_violent_crime", "2011", "2015", "", /2013/],
  ["wa/results-crime-survey/ncvs_us_person_rate", "2006", "2007", c, /2006/],
  ["wa/results-schools/student_math", "2020-21", "2022-23", "", /fall/],
  ["wa/about-income-and-inflation/median_household_income", "2010", "2011", "", /model/],
  ["wa/results-homelessness/homeless_pit", "2020", "2024", "", /2022/],
  ["wa/results-crime/crime_nibrs", "2020", "2021", "Aggravated assault", /partial/, "wa/airway-heights"],
  [
    "wa/about-income-and-inflation/city_median_household_income",
    "2021",
    "2024",
    "",
    /five-year/,
    "wa/seattle",
  ],
])
  test("incompatible years " + id, async () => {
    const items = [from, to].map((p) => key(id, p, category, gov));
    items.forEach(value);
    await call("compare", { items }, message);
  });
test("rank excludes partial reports and incompatible test years", async () => {
  const a = await call("rank", {
    kind: "city",
    measure_id: "wa/results-crime/crime_nibrs",
    period: "2020",
    category: c,
  });
  assert.ok(a.eligible > 0 && a.excluded.incomparable > 0);
  const b = await call("rank", {
    kind: "school",
    measure_id: "wa/results-schools/student_math",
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
sys.path.insert(0,"..")
from engine.prices import adjust,keep_up,price_note
v,a,b,t,n,m=json.load(sys.stdin)
print(json.dumps([adjust(v,a,b,t),keep_up(v,a,b,n,m) if n else None,price_note(a,b)]))`,
      ],
      { input: JSON.stringify([v, a, b, t, n, m]) },
    ),
  );
for (const [measure, from, to, type, gov] of [
  ["wa/spending-cities-and-counties/sao_spending", "2015", "2024", "calendar_year", "wa/spokane"],
  ["wa/taxes-property/property_tax_billed", "2015", "2025", "tax_year"],
  ["wa/spending-state-history/governmental_spending", "FY2014", "FY2026", "fiscal_year"],
  ["wa/spending-schools/school_spending", "2014-15", "2025-26", "school_year"],
  ["wa/budget-operating/operating_total_revised", "2015-17", "2021-23", "biennium"],
])
  test("matches prices.py " + type, async () => {
    const item = key(measure, from, "", gov),
      total = value(item);
    const population = (p) =>
      type === "biennium"
        ? null
        : value(
            key(
              ["school_year", "fiscal_year"].includes(type)
                ? "wa/about-income-and-inflation/population_april"
                : "wa/about-population/population",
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
    measure_id: "wa/spending-cities-and-counties/sao_spending",
    since: "2015",
    period: "2024",
    keep_up: true,
    inflation: true,
    limit: 5,
  });
  assert.equal(r.rows.length, 5);
  assert.ok(r.rows_read < 25000);
  for (const row of r.rows) {
    const k = key("wa/spending-cities-and-counties/sao_spending", "2015", "", row.government_id);
    const [adjusted, baseline] = py(value(k), "2015", "2024", "calendar_year", row.previous_count, row.count);
    assert.equal(row.previous, adjusted);
    assert.equal(row.keep_up, baseline);
    assert.equal(row.change, row.value - baseline);
  }
});
test("no missing index or inflation for a non-money series", async () => {
  await call(
    "get_figures",
    { ...key("wa/spending-state-history/governmental_spending", "FY2014"), inflation: "FY2090" },
    /published/,
  );
  await call(
    "get_figures",
    { ...key("wa/results-schools/student_math", "2022-23"), inflation: true },
    /dollar/,
  );
});
for (const [a, b, pattern] of [
  ["wa/results-crime/crime_srs", "wa/results-crime/crime_nibrs", /one crime/],
  [
    "wa/spending-homelessness/homeless_household_exits",
    "wa/spending-homelessness/homeless_person_exits",
    /household/,
  ],
  [
    "wa/about-income-and-inflation/median_household_income",
    "wa/about-income-and-inflation/acs_median_household_income",
    /OFM/,
  ],
  ["wa/taxes-comparison/tax_wa_per_person", "wa/taxes-comparison/tax_us_per_person", /matching/],
])
  test("SQL cannot rank across " + a + " and " + b, async () => {
    const sql = `SELECT measure_id,value FROM figures WHERE government_id='wa' AND measure_id IN ('${a}','${b}') ORDER BY value DESC LIMIT 5`;
    await call("query", { sql }, pattern);
  });
test("SQL cannot compare a disallowed FBI year", async () => {
  await call(
    "query",
    {
      sql: "SELECT period,value FROM figures WHERE measure_id='wa/results-federal-crime-counts/fbi_us_homicide' ORDER BY value",
    },
    /cannot be compared/,
  );
});
