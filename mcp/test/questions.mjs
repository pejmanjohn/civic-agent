import assert from "node:assert/strict";
import { connect } from "./client.mjs";
const { call } = await connect();
const questions = [
  ["Is crime going up in Tacoma?", "wa/results-crime/crime_nibrs"],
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
