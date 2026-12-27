/* What the Census Bureau estimated itself, by more than half. docs/format.md says what the mark means, and `filledIn` is the one rule for it. `npm run
   check:estimates` in site/ asks about every place that has such a number. */
import assert from "node:assert/strict";
import { test } from "node:test";
import { isWhy, subjects } from "../src/subjects.ts";
import { filledIn, told } from "../src/unsure.ts";
import { settled } from "../../site/src/country/settled.ts";
import { topicOf } from "../src/asks.ts";
import { Book } from "../src/book.ts";

test("the mark says it for money, schools and workers, and means something else for people and surveys", () => {
  for (const measure of ["us/spending-schools/current", "spending-governments/spending", "us/services-government-jobs/employees"]) {
    assert.equal(filledIn({ measure, status: "estimated" }), true, measure);
    for (const status of ["final", "provisional", undefined]) assert.equal(filledIn({ measure, status }), false, measure);
  }
  for (const measure of ["us/about-population/population", "us/about-people-and-homes/property_tax", "wa/spending-cities-and-counties/sao_spending", "us/services-schools/students"])
    assert.equal(filledIn({ measure, status: "estimated" }), false, measure);
});

test("a program gets two digits and whose they are, and never the exact number", () => {
  const albany = { id: "ny/schools/albany-city", kind: "school", population: null }, at = { measure_id: "us/spending-schools/current", category: "", period: "2023-24" };
  const got = told({ value: 29416, status: "estimated" }, albany, at);
  assert.deepEqual([got.value, got.about], [undefined, 29000]);
  assert.match(got.careful, /estimated more than half of this number itself.*“about”.*don’t rank it or compare it/);
  assert.deepEqual(told({ value: 29416, status: "final" }, albany, at), { value: 29416, status: "final" });
  const workers = told({ value: 1234, status: "estimated" }, { id: "oh/x", kind: "city", population: 10_000 }, { measure_id: "us/services-government-jobs/full_time", category: "", period: "2025-03" }, 10_000);
  assert.deepEqual([workers.value, workers.about], [undefined, 0.12], "for each resident, too");
});

test("nobody is held against an estimate, and nobody with one is held against others", () => {
  const of = (id) => subjects.find((s) => s.id === id), who = { kind: "school", people: 9000, state: "ny", name: "Albany", year: "2023-24", does: "" }, row = (value, status = "final") => ({ value, status });
  const cases = [
    ["per-student", { each: row(29416, "estimated"), students: row(9000) }, { each: row(29416), students: row(9000) }, 29416],
    ["state-share", { state: row(51), local: row(40, "estimated"), federal: row(9) }, { state: row(51), local: row(40), federal: row(9) }, 51],
    ["staff", { jobs: row(72, "estimated"), people: row(9000) }, { jobs: row(72), people: row(9000) }, 8],
  ];
  for (const [id, guess, counted, value] of cases) {
    const why = of(id).value(guess, who);
    assert.ok(isWhy(why) && why.estimate, id);
    assert.equal(why.value, value, id);
    assert.match(why.few, /mostly filled in/, "and a list says how many it leaves out");
    assert.equal(of(id).value(counted, who), value, id);
  }
});

test("a fact that stands on an estimate is left out until the data is new, and nothing else is", () => {
  const through = "2024-06-30", spending = "us/spending-governments/spending", who = { id: "tn/henry-county", kind: "county", population: 33_000 };
  const fact = (id, short = "$96") => ({ id, short, through: id === "staff" ? "2025-03-31" : through, label: "for each resident, in the year ending June 2024", say: `In the year ending June 2024, Henry County spent $3.2 million, or ${short} for each resident.` });
  const line = (category, value) => ({ category, value, through, period: "FY2024" }), year = [line("", 173e6), line("Police", 3.2e6), line("Schools", 46e6), line("Health and hospitals", 99e6), line("Roads", 9e6)];
  const left = (...filled) => settled(["spending", "police", "biggest", "staff", "per-student"].map((id) => fact(id)), year, who, filled).map((f) => f.id);
  assert.deepEqual(left(), ["spending", "police", "biggest", "staff", "per-student"]);
  assert.deepEqual(left(`${spending}|Police|${through}`), ["spending", "biggest", "staff", "per-student"]);
  assert.deepEqual(left(`us/services-government-jobs/full_time||2025-03-31`, `us/spending-schools/current||${through}`), ["spending", "police", "biggest"]);
  assert.deepEqual(left(`${spending}|Health and hospitals|${through}`), ["spending", "police", "staff", "per-student"], "the largest part is an estimate");
  assert.deepEqual(left(`${spending}|Roads|${through}`), ["spending", "police", "biggest", "staff", "per-student"], "a small part changes nothing");
  assert.deepEqual(left(`${spending}|Police|2022-06-30`), ["spending", "police", "biggest", "staff", "per-student"], "nor does another year");
});

test("a year that somebody reported comes before a newer estimate for three years, and then it is too old", () => {
  const J = "services-government-jobs/", place = { id: "id/elmore-county", name: "Elmore County", kind: "county", state: "id", stateName: "Idaho", county: "", population: 30_000 };
  const book = (...years) => {
    const rows = (measure, values) => [`${measure}|Police`, values.map(([period, value, status]) => ({ measure, category: "Police", period, value, status, period_type: "month", through: `${period}-31` }))];
    const figures = new Map([rows(J + "payroll", years.map(([p, s]) => [p, 256_321, s])), rows(J + "employees", years.map(([p, s, jobs = s]) => [p, 49, jobs]))]), empty = { figures: new Map(), spent: new Map(), notes: [], facts: [], place: { ...place, id: "us", kind: "country" } };
    return new Book({ ...empty, place, figures }, undefined, empty, new Map());
  };
  const said = (b, id) => { const { say, line = "", soft } = topicOf.get(id).tell(b); return [`${say} ${line}`, !!soft]; };
  const near = book(["2022-03", "final"], ["2025-03", "estimated"]), far = book(["2017-03", "final"], ["2025-03", "estimated"]);
  assert.match(said(near, "police-pay")[0], /^\*\*\$256,000\*\* in one month, March 2022, for 49 jobs\./);
  assert.match(said(near, "police-staff")[0], /^\*\*49\*\* people worked in its police in March 2022\./);
  for (const [id, about] of [["police-pay", "$260,000 in one month"], ["police-staff", "49 people"]]) {
    const [text, soft] = said(far, id);
    assert.ok(text.startsWith("We don’t know. Nobody has reported it for Elmore County since March 2017, ") && text.includes(` own estimate in March 2025 is about ${about}`), `${id}: ${text}`);
    assert.equal(soft, true, id);
  }
  // A payroll that was reported, for a number of jobs that wasn't.
  assert.match(said(book(["2025-03", "final", "estimated"]), "police-pay")[0], /^\*\*\$256,000\*\* in one month, March 2025\. /);
});
