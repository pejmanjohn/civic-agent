import assert from "node:assert/strict";
import { test } from "node:test";
import { DatabaseSync } from "node:sqlite";
import { connect } from "./client.mjs";

const source = new DatabaseSync("../build/wa.db", { readOnly: true });
const { call, requests } = await connect();
const spending = {
  government_id: "wa/spokane",
  measure_id: "wa/spending-cities-and-counties/sao_spending",
  period: "2024",
};
const police = { ...spending, category: "Police and sheriff" };
const tacoma = { ...spending, government_id: "wa/tacoma" };
const seattle = { ...spending, government_id: "wa/seattle" };
const filed = source.prepare(
  "SELECT value FROM figures WHERE government_id=? AND measure_id=? AND category=? AND period=?",
);
const value = (k) => filed.get(k.government_id, k.measure_id, k.category ?? "", k.period).value;

for (const [query, gov, measure, category] of [
  ["Spokane police", "wa/spokane", "wa/spending-cities-and-counties/sao_spending", "Police and sheriff"],
  ["Spokan polcie", "wa/spokane", "wa/spending-cities-and-counties/sao_spending", "Police and sheriff"],
  [
    "Spokane County police",
    "wa/spokane-county",
    "wa/spending-cities-and-counties/sao_spending",
    "Police and sheriff",
  ],
  [
    "Spokane police spending per resident",
    "wa/spokane",
    "wa/spending-cities-and-counties/sao_spending",
    "Police and sheriff",
  ],
  ["Tacoma spending", "wa/tacoma", "wa/spending-cities-and-counties/sao_spending", ""],
  ["Seattle population", "wa/seattle", "wa/about-population/population", ""],
  ["King County revenue", "wa/king-county", "wa/spending-cities-and-counties/sao_revenue", ""],
  [
    "Sound Transit spending",
    "wa/districts/sound-transit",
    "wa/spending-cities-and-counties/sao_spending",
    "",
  ],
  ["Washington state operating budget 2025-27", "wa", "wa/budget-operating/operating_total_revised", ""],
  ["Bellevue property tax levy", "wa/bellevue", "wa/taxes-property/property_tax_own_levy", ""],
])
  test(query, async () => {
    const r = await call("find_data", { query });
    const f = r.figures?.[0];
    assert.deepEqual([f?.government_id, f?.measure_id, f?.category], [gov, measure, category]);
  });
test("actual vendors and agencies", async () => {
  assert.equal(
    (await call("find_data", { query: "payments to Microsoft" })).vendors[0].vendor,
    "MICROSOFT CORPORATION",
  );
  assert.equal((await call("find_data", { query: "WSDOT payments" })).agencies[0].code, "405");
});
test("utility warning names each city that reported utility spending", async () => {
  const result = await call("compare", { items: [seattle, tacoma, spending] });
  const notes = result.warnings.join(" ");
  assert.match(notes, /Seattle reports electric/);
  assert.match(notes, /Tacoma reports electric/);
  assert.doesNotMatch(notes, /Spokane reports electric/);
});
test("Tacoma's 2015 filing and a reporting break match source notes", async () => {
  for (const [key, kind, warning] of [
    [{ ...tacoma, period: "2015", category: "Water" }, "likely_error", /rankings and trends/],
    [
      {
        government_id: "wa/aberdeen",
        measure_id: "wa/spending-cities-and-counties/sao_revenue",
        period: "2019",
        category: "Federal grants and awards",
      },
      "series_break",
      /series break/,
    ],
  ]) {
    const f = await call("get_figures", key);
    assert.equal(f.value, value(key));
    assert.equal(f.notes[0].kind, kind);
    const other = { ...key, period: kind === "likely_error" ? "2016" : "2018" };
    const result = await call("compare", { items: [key, other] });
    assert.deepEqual(result.figures[0].notes, f.notes);
    assert.match(result.warnings.join(" "), warning);
  }
  const notes = await call("query", {
    sql: "SELECT * FROM notes WHERE kind='likely_error' AND government_id='wa/tacoma' AND period='2015'",
  });
  assert.ok(notes.rows.some((r) => r.category === "Water" && r.note.includes("3.3 billion")));
});
test("real data sizes and loopback latency, 5 verified calls each", async () => {
  const amount = value(police);
  const denominator = value({ ...spending, measure_id: "wa/about-population/population" });
  const runs = [
    ["find_data", { query: "Spokane police" }, (r) => r.figures[0].category === police.category],
    [
      "get_figures",
      { ...police, per: "resident" },
      (r) => r.value === amount && r.usd_per === amount / denominator,
    ],
    [
      "compare",
      { items: [tacoma, seattle] },
      (r) => r.figures.length === 2 && /electric/.test(r.warnings.join(" ")),
    ],
    [
      "query",
      {
        sql: "SELECT sum(value) AS usd FROM figures WHERE measure_id='wa/spending-cities-and-counties/sao_spending' AND government_id='wa/spokane' AND period='2024' AND category='Police and sheriff'",
      },
      (r) => r.rows[0].usd === amount && r.input_basis_status[0].basis === "filed_actual",
    ],
    [
      "query",
      { sql: "SELECT count(*) AS n, sum(amount) AS usd FROM payments WHERE fiscal_year=2025" },
      (r) => r.rows[0].n > 0 && r.rows[0].usd > 4e10,
    ],
    [
      "query",
      { sql: "SELECT vendor, sum(amount) AS usd FROM payments GROUP BY vendor ORDER BY usd DESC LIMIT 5" },
      (r) => r.rows.length === 5,
    ],
    [
      "query",
      { sql: "SELECT * FROM payments WHERE agency_code='405' AND fiscal_year=2025" },
      (r) => r.truncated && r.rows.length > 0,
    ],
  ];
  for (const [name, args, valid] of runs) {
    const times = [],
      sizes = [];
    for (let i = 0; i < 5; i++) {
      const start = performance.now();
      const r = await call(name, args);
      times.push(Math.round(performance.now() - start));
      sizes.push(requests.at(-1).bytes);
      assert.ok(valid(r));
      assert.ok(requests.at(-1).bytes < 24000);
    }
    times.sort((a, b) => a - b);
    console.log(
      name,
      args.sql?.slice(0, 28) ?? "",
      "median ms",
      times[2],
      "range",
      times[0],
      times[4],
      "max bytes",
      Math.max(...sizes),
    );
  }
});
test("a long answer comes in pieces, and a piece past the last one is refused", async () => {
  const id = "answer:why-washington-has-a-deficit";
  const doc = JSON.parse((await call("fetch", { id })).text);
  assert.ok(doc.body_ids.length > 1 && doc.outside_ids.length > 1);
  for (const wrong of [":body", ":body:0", `:body:${doc.body_ids.length + 1}`, ":figures:1"])
    await call("fetch", { id: id + wrong }, /Unknown answer/);
});
