import { test } from "node:test";
import { DatabaseSync } from "node:sqlite";
import assert from "node:assert/strict";
import { listLater } from "../src/straight.ts";
import { topicOf } from "../src/asks.ts";
import { connect, url } from "./client.mjs";
const { call } = await connect();
const db = new DatabaseSync("../build/wa.db", { readOnly: true });
const base = { kind: "city", measure_id: "wa/spending-cities-and-counties/sao_spending", period: "2024" };
const cases = [
  [
    { ...base, category: "Libraries", per: "resident", min_population: 10000 },
    `SELECT f.government_id,f.value/p.value score FROM figures f JOIN figures p ON f.government_id=p.government_id AND p.period=f.period
 WHERE f.government_id IN (SELECT id FROM governments WHERE kind='city') AND f.measure_id='wa/spending-cities-and-counties/sao_spending' AND f.period='2024' AND f.category='Libraries' AND p.measure_id='wa/about-population/population' AND p.category='' AND p.value>=10000`,
  ],
  [
    {
      ...base,
      kind: "county",
      category: "Streets and roads",
      since: "2020",
      change: "percent",
      order: "bottom",
    },
    `SELECT a.government_id,100*(a.value-b.value)/b.value score FROM figures a JOIN figures b ON a.government_id=b.government_id AND a.measure_id=b.measure_id AND a.category=b.category
 WHERE a.government_id IN (SELECT id FROM governments WHERE kind='county') AND a.period='2024' AND b.period='2020' AND a.measure_id='wa/spending-cities-and-counties/sao_spending' AND a.category='Streets and roads' AND b.value>0`,
  ],
  [
    {
      ...base,
      kind: "school",
      measure_id: "wa/spending-schools/school_spending",
      period: "2023-24",
      min_enrollment: 1000,
      per: "student",
      county: "King County",
    },
    `SELECT f.government_id,f.value/e.value score FROM figures f JOIN figures e ON f.government_id=e.government_id AND f.period=e.period JOIN governments g ON g.id=f.government_id
 WHERE g.county='King' AND f.measure_id='wa/spending-schools/school_spending' AND f.period='2023-24' AND f.category='' AND e.measure_id='wa/spending-schools/school_enrollment' AND e.category='' AND e.value>=1000`,
  ],
  [
    { ...base, kind: "special", district_type: "Port/Airport District" },
    `SELECT f.government_id,f.value score FROM figures f JOIN governments g ON f.government_id=g.id WHERE g.kind='special' AND g.detail='Port/Airport District' AND f.measure_id='wa/spending-cities-and-counties/sao_spending' AND f.period='2024' AND f.category=''`,
  ],
  [
    { ...base, measure_id: "wa/taxes-property/property_tax_own_rate", period: "2025", min_population: 5000 },
    `SELECT f.government_id,f.value score FROM figures f JOIN figures p ON f.government_id=p.government_id AND p.period=f.period WHERE f.government_id IN (SELECT id FROM governments WHERE kind='city') AND f.measure_id='wa/taxes-property/property_tax_own_rate' AND f.period='2025' AND f.category='' AND p.measure_id='wa/about-population/population' AND p.category='' AND p.value>=5000`,
  ],
];
for (const [input, sql] of cases)
  test(JSON.stringify(input), async () => {
    const r = await call("rank", input);
    const expected = db
      .prepare(sql + " ORDER BY score " + (input.order === "bottom" ? "ASC" : "DESC") + ",1 LIMIT 10")
      .all();
    assert.ok(expected.length);
    assert.deepEqual(
      r.rows.map((x) => x.government_id),
      expected.map((x) => x.government_id),
    );
    r.rows.forEach((row, i) => assert.ok(Math.abs((row.change ?? row.value) - expected[i].score) < 0.00001));
    assert.equal(r.pages.length, r.rows.length);
    assert.ok(r.rows_read > 0 && r.rows_read < 25000);
    console.log(r.rows_read, "rows read", r.eligible, "eligible", r.excluded.no_figure, "missing");
  });
test("an intervening break stays visible and a likely error is left out", async () => {
  const r = await call("rank", {
    ...base,
    county: "Grays Harbor",
    measure_id: "wa/spending-cities-and-counties/sao_revenue",
    category: "Federal grants and awards",
    period: "2020",
    since: "2018",
    limit: 50,
  });
  assert.ok(r.rows.find((x) => x.government_id === "wa/aberdeen").series_break.includes("2019"));
  assert.match(r.warnings.join(" "), /series break/);
  const w = await call("rank", { ...base, period: "2015", category: "Water" });
  assert.ok(w.excluded.likely_error >= 1);
  assert.ok(!w.rows.some((x) => x.government_id === "wa/tacoma"));
  assert.match(w.warnings.join(" "), /likely_error/);
});
test("tip for an empty exact vendor filter", async () => {
  const r = await call("query", {
    sql: "SELECT vendor,sum(amount) t FROM payments WHERE vendor='U.S. Bank Purchasing Card Program' GROUP BY 1",
  });
  assert.deepEqual(r.rows, []);
  assert.match(r.warnings.join(" "), /U.S. Bank purchasing card program/);
});
test("a year that only the states have gives the latest one of the counties", async () => {
  const r = await call("rank", {
    measure_id: "us/about-population/population",
    period: "2026",
    since: "2020",
    change: "percent",
    kind: "county",
    state: "mt",
  });
  assert.ok(r.rows.length && r.period < "2026");
  assert.match(r.warnings[0], /^No county here has a figure for 2026\. This ranks 20\d\d/);
});
// Each request is from somebody else, because one visitor can open only so many lists in a minute.
let visitors = 0;
const page = async (path) => { const r = await fetch(new URL(`${path}.json`, url), { headers: { "CF-Connecting-IP": `10.7.${++visitors >> 8}.${visitors & 255}` } }); return r.ok ? r.json() : undefined; };
test("every list of the states that the box offers unread is there after the tap", async () => {
  const lists = [...topicOf.values()].flatMap((t) => ["most", "least"].map((order) => listLater(t, `${order}-states`))).filter(Boolean);
  assert.ok(lists.length > 50, String(lists.length));
  for (const { link, question } of lists) {
    const a = await page(link);
    assert.deepEqual([a?.kind, a?.question, a?.link], ["answer", question, link], link);
  }
});
test("an address with a year opens a question with that year, whatever it is about", async () => {
  let years = 0;
  for (const id of topicOf.keys()) for (const [place, year] of [["or/portland", "2023"], ["ok/tulsa-county", "2020"], ["oh", "2021"], ["oh/schools/akron-city", "2021"]]) {
    const a = await page(`/${place}/ask/${id}/${year}`);
    if (a?.kind !== "answer" || !a.link) continue;
    assert.equal(/\/\d{4}(?:-\d\d)?$/.test(a.link), / in (?:fall |the )?(?:19|20)\d\d\b.*\?$/.test(a.question), `${a.link}: ${a.question}`);
    if (/\/\d{4}$/.test(a.link)) years++;
  }
  assert.ok(years > 30, String(years));
});
