import assert from "node:assert/strict";
import { connect } from "./client.mjs";
const { call } = await connect();
const questions = [
  ["Is crime going up in Tacoma?", "us/results-crime/police_violent"],
  [
    "How much more does the state spend per person than in 2014, after inflation?",
    "wa/spending-state-history/governmental_spending",
  ],
  ["Which school districts lost a levy and what happened next?", "wa/elections-schools/school_ballot_passed"],
  ["What does the state owe?", "wa/taxes-debt/debt_total"],
  ["What did Washington spend on lawsuits?", "wa/lawsuits-payouts/lawsuit_payouts"],
  ["What are average wages in Washington?", "wa/about-pay/average_annual_pay"],
  ["What are the latest school test scores?", "wa/results-schools/student_math"],
  ["How much would the Interstate Bridge cost?", "wa/budget-road-projects/ibr_cost"],
  ["How many people were counted as homeless in King County?", "wa/results-homelessness/homeless_pit"],
  ["How many traffic deaths were there in Washington?", "wa/results-traffic/traffic_deaths"],
];
let errors = 0;
for (const [query, target] of questions) {
  const calls = [];
  async function ask(tool, args) {
    calls.push(tool);
    return call(tool, args);
  }
  try {
    const result = await ask("find_data", { query });
    if (result.answer) {
      const doc = JSON.parse((await ask("fetch", { id: result.answer.id })).text);
      assert.equal(doc.answer, result.answer.answer);
      for (const id of doc.body_ids ?? []) assert.ok(JSON.parse((await ask("fetch", { id })).text).length);
    }
    const { name, arguments: args } = result.next;
    let outcome;
    if (name === "query") {
      assert.ok(args.sql.includes(target));
      const r = await ask(name, args);
      assert.ok(r.rows.length && r.rows.some((row) => row.next_levy));
      outcome = r.rows.length + " levy attempts";
    } else {
      assert.equal(args.measure_id, target);
      if (target === "wa/results-crime/crime_nibrs") {
        outcome = {};
        for (const category of ["Violent crime", "Property crime"]) {
          const r = await ask("compare", {
            items: ["2019", "2024", "2025"].map((period) => ({ ...args, category, period })),
          });
          outcome[category] = r.figures.map((f) => f.value);
        }
      } else if (target === "wa/spending-state-history/governmental_spending") {
        const { per, inflation, ...key } = args;
        assert.equal(per, "resident");
        assert.equal(inflation, true);
        const r = await ask("compare", {
          per,
          inflation,
          items: ["FY2014", "FY2026"].map((period) => ({ ...key, period })),
        });
        outcome = r.figures.map((f) => f.adjusted_usd_per);
        assert.ok(outcome.every(Number.isFinite));
      } else {
        const f = await ask(name, args);
        assert.ok(Number.isFinite(f.value));
        outcome = [f.period, f.value];
      }
    }
    console.log(JSON.stringify({ query, calls, outcome, errors: 0 }));
  } catch (e) {
    errors++;
    console.log(JSON.stringify({ query, calls, error: e.message.slice(0, 160) }));
  }
}
assert.equal(errors, 0);

const find = (query) => call("find_data", { query });
for (const query of ["why", "how much does the city spend here", "Nowhereville Nevada mayor"]) {
  const r = await find(query);
  assert.ok(r.clarify && !r.place && !r.next && !r.vendors && !r.figures, query);
}
for (const [query, place] of [
  ["the Bronx population", "ny/bronx-county"],
  ["Prince George's County, Maryland", "md/prince-georges-county"],
  ["Philadelphia PA police spending", "pa/philadelphia"],
  ["Los Angeles Unified School District CA budget deficit", "ca/schools/los-angeles"],
  ["Cincinatti Ohio police", "oh/cincinnati"],
  ["the whole country", "us"],
])
  assert.equal((await find(query)).place.id, place, query);

const la = await find("LA unemployment");
assert.ok(la.clarify);
assert.deepEqual(
  new Set([la.place.id, ...la.alternatives.map((p) => p.id)]),
  new Set(["la", "ca/los-angeles"]),
);
// Its police sent the FBI no full year.
const crime = await find("Las Vegas Nevada crime");
assert.equal(crime.place.id, "nv/las-vegas");
assert.equal(crime.broader_area.government_id, "nv");
assert.equal((await find("cook county jail cost")).national[0].category, "Jails and courts");
for (const [query, place, measure] of [
  ["Lynwood WA red light camera tickets", "wa/lynnwood", "camera_tickets"],
  ["why r yakima kids so bad at math", "wa/schools/yakima", "student_math"],
  ["did the Vancouver school levy pass", "wa/schools/vancouver", "school_ballot_passed"],
]) {
  const r = await find(query);
  assert.equal(r.place.id, place);
  const first = r.reported[0];
  assert.ok(first.measure_id.endsWith("/" + measure) && first.publisher && first.period && first.url);
  assert.equal(first.value, (await call("get_figures", r.next.arguments)).value);
  if (measure === "school_ballot_passed") {
    assert.ok(r.reported.every((f) => f.category === first.category && f.period === first.period));
    assert.deepEqual(r.reported.map((f) => f.measure_id.split("/").pop()).sort(), [
      "school_ballot_passed",
      "school_ballot_threshold",
      "school_ballot_yes",
    ]);
  }
}
for (const [query, status, per] of [
  ["what state has the worst unemployment", "provisional"],
  ["violent crime by state", "estimated", "resident"],
]) {
  const { next } = await find(query);
  assert.equal(next.name, "rank");
  const rank = await call("rank", { ...next.arguments, ...(per && { per }) });
  assert.ok(rank.eligible >= 50 && rank.rows.length);
  assert.ok(rank.warnings.some((w) => w.includes("provisional")));
  for (const row of rank.rows) {
    assert.equal(row.status, status);
    if (per) assert.equal(row.per_resident, row.value / row.count.value);
  }
}
console.log("Place corrections, missing records, sources, local results and state rankings passed.");
