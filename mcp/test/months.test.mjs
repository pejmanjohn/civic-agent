/* Fairfax County, Virginia has no December 2025 in the FBI's file, and its count stood on its page as the whole year. */
import assert from "node:assert/strict";
import { DatabaseSync } from "node:sqlite";
import { test } from "node:test";
import { cutFact, cutLine, cutsSay, cutSays, cutSQL, cutWhy, cutYear, mayBeCut } from "../src/months.ts";
import { topicOf } from "../src/asks.ts";
import { Book } from "../src/book.ts";
import { inPart } from "../src/homes.ts";
import { settled } from "../../site/src/country/settled.ts";
import { lineOf } from "../../site/src/country/unsettled.ts";
import file from "../../registry/crime-months.json" with { type: "json" };

const VIOLENT = "us/results-crime/police_violent", THEFT = "us/results-crime/police_property";
const [, tucson, theft] = file["az/tucson"]["2022"];

test("a year hangs on the exact count that was published, and a new file ends it", () => {
  assert.deepEqual(cutYear("az/tucson", VIOLENT, "2022", tucson), { year: "2022", months: 8, none: true });
  assert.deepEqual(cutYear("az/tucson", "results-crime/police_property", "2022", theft), { year: "2022", months: 8, none: true });
  for (const [id, measure, year, total] of [
    ["az/tucson", VIOLENT, "2022", tucson + 1],
    ["az/tucson", VIOLENT, "2022", undefined],
    ["az/tucson", VIOLENT, "2025", tucson],
    ["az/tucson", "us/results-crime/estimated_violent", "2022", tucson],
    ["az/tucson", "us/spending-governments/spending", "2022", tucson],
    ["az/mesa", VIOLENT, "2022", tucson],
  ])
    assert.equal(cutYear(id, measure, year, total), undefined, `${id} ${measure} ${year} ${total}`);
  const [months, violent] = file["va/fairfax-county"]["2025"];
  assert.deepEqual(cutYear("va/fairfax-county", "us/results-crime/county_police_violent", "2025", violent), { year: "2025", months });
  assert.ok(mayBeCut("va/fairfax-county", "us/results-crime/county_police_violent", "2025"));
  assert.ok(!mayBeCut("va/fairfax-county", "us/results-crime/county_police_violent", "2024"));
});

test("each reason has its own true sentence", () => {
  assert.equal(cutSays({ year: "2025", months: 11 }, "Fairfax County"), "The FBI’s file has only 11 months of 2025 for Fairfax County.");
  assert.equal(cutSays({ year: "2025", months: 1 }, "X"), "The FBI’s file has only 1 month of 2025 for X.");
  // The four other months are in the file, and it says that there was no crime in them.
  assert.equal(cutSays({ year: "2022", months: 8, none: true }, "Tucson"), "The FBI’s file has crimes in only 8 months of 2022 for Tucson.");
  assert.equal(cutSays({ year: "2025", months: 0 }, "Lakeview"), "The FBI’s file has no month of 2025 for Lakeview.");
  assert.equal(cutsSay([{ year: "2022", months: 8, none: true }, { year: "2023", months: 9, none: true }], "Tucson"), "The FBI’s file has crimes in only 8 months of 2022 and 9 months of 2023 for Tucson, so those years aren’t in it.");
  assert.equal(cutsSay([{ year: "2025", months: 11 }], "X"), "The FBI’s file has only 11 months of 2025 for X, so that year isn’t in it.");
  assert.equal(cutsSay([], "X"), "");
});

test("Jackson keeps its own count, beside nobody, and nobody is told what the television counted", () => {
  const cut = cutYear("ms/jackson", VIOLENT, "2025", file["ms/jackson"]["2025"][1]);
  assert.deepEqual(cut, { year: "2025" });
  assert.equal(cutWhy(cut, "Jackson"), "Crimes of 2025 are missing from the FBI’s file for Jackson, so we don’t compare it.");
  assert.deepEqual(file["ms/jackson"], { 2025: [null, 555, 2080] });
});

test("a list leaves such a year out, also where a change begins with it", () => {
  const db = new DatabaseSync(":memory:");
  db.exec(`CREATE TABLE p (id TEXT); CREATE TABLE o (place TEXT, year TEXT, value REAL);
    INSERT INTO p VALUES ('az/tucson'),('az/mesa'); INSERT INTO o VALUES ('az/tucson','2022',${tucson}),('az/tucson','2025',1976),('az/mesa','2022',${tucson}),('az/mesa','2025',2000)`);
  const left = (years, period) => db.prepare(`SELECT p.id FROM p JOIN o d ON d.place=p.id WHERE d.year=? AND ${cutSQL(VIOLENT, years, (y) => `(SELECT value FROM o WHERE o.place=p.id AND o.year=${y})`)}`).all(period).map((r) => r.id);
  assert.deepEqual(left(["d.year"], "2022"), ["az/tucson"]);
  assert.deepEqual(left(["d.year"], "2025"), []);
  assert.deepEqual(left(["d.year", "'2022'"], "2025"), ["az/tucson"]);
  assert.equal(cutSQL("us/spending-governments/spending", ["d.year"], String), "");
});

test("the ready fact says the months, gives no rate, and holds no other year against one", () => {
  const who = { id: "va/fairfax-county", kind: "county", population: 1_160_925 }, [, violent, property] = file["va/fairfax-county"]["2025"], n = (x) => x.toLocaleString("en-US");
  const fact = { id: "crime", through: "2025", short: "15,374", label: "crimes reported by the county police, 2025", say: `Fairfax County's police department reported ${n(violent)} violent crimes and ${n(property)} property crimes in 2025. Cities with their own police aren't in it. Police counted 9 murders (15 in 2024).` };
  const [told] = settled([fact], [], who);
  assert.equal(told.say, `The FBI’s file has only 11 months of 2025 for Fairfax County. Fairfax County's police department reported ${n(violent)} violent crimes and ${n(property)} property crimes in those months. Cities with their own police aren't in it. So there is no rate for the year.`);
  assert.deepEqual([told.short, told.label], ["11 of 12", "months of 2025 are in the FBI’s file"]);
  const none = settled([{ id: "crime", through: "2025", say: "Police in Lakeview reported no violent crimes and no property crimes in 2025. In 2022 there was 1 violent crime." }], [], { id: "ar/lakeview", kind: "city", population: 780 })[0];
  assert.equal(none.say, "The FBI’s file has no month of 2025 for Lakeview. So we can’t say how many there were.");
  assert.equal(none.short, "0 of 12");
  const other = { ...fact, say: fact.say.replace(n(violent), n(violent + 90)) };
  assert.deepEqual(settled([other], [], who), [other], "another file, another count");
  assert.deepEqual(cutFact("va/arlington-county", fact), fact);
  const city = { id: "crime", through: "2025", say: "Police in Tucson reported 1,976 violent crimes and 11,319 property crimes in 2025. That is 3.6 violent crimes for every 1,000 residents. The number of violent crimes was the lowest in four years: 2,675 in 2022, 2,597 in 2023, 3,231 in 2024 and 1,976 in 2025. Police counted 38 murders (37 in 2024)." };
  assert.equal(cutFact("az/tucson", city).say, "Police in Tucson reported 1,976 violent crimes and 11,319 property crimes in 2025. That is 3.6 violent crimes for every 1,000 residents. Police counted 38 murders (37 in 2024).");
});

test("a line of the national story says nothing about a change that begins or ends there", () => {
  const row = { id: "az/tucson", name: "Tucson", say: "No. Police counted **26% fewer** violent crimes in 2025 than in 2022." };
  assert.equal(lineOf("us/is-crime-going-up", row).say, "We can’t say. The FBI’s file has crimes in only 8 months of 2022 for Tucson.");
  assert.deepEqual(cutLine({ ...row, id: "az/mesa" }), { ...row, id: "az/mesa" });
  assert.deepEqual(cutLine({ ...row, say: "Police counted 5% fewer in 2025 than in 2024." }).say, "Police counted 5% fewer in 2025 than in 2024.");
});

/** A city with its counts of violent crimes and thefts by year. */
const city = (id, name, years, asked) => {
  const rows = (measure, at) => [`${measure}|`, Object.entries(years).map(([period, v]) => ({ measure: `us/${measure}`, category: "", period, value: v[at], status: "final", period_type: "calendar_year", through: period, unit: "offenses" }))];
  const empty = { figures: new Map(), spent: new Map(), notes: [], facts: [] }, people = ["about-population/population|", Object.keys(years).map((period) => ({ measure: "us/about-population/population", category: "", period, value: 100_000, status: "final", period_type: "calendar_year", through: `${period}-07-01`, unit: "people" }))];
  const book = new Book({ ...empty, place: { id, name, kind: "city", state: id.slice(0, 2), stateName: "", county: "", population: 100_000 }, figures: new Map([rows("results-crime/police_violent", 0), rows("results-crime/police_property", 1), people]) }, undefined, empty, new Map());
  if (asked) book.asked = { year: asked };
  return book;
};
const crime = topicOf.get("crime");

test("the answer says how many months there are, gives no rate, and then the last whole year", () => {
  const [, violent, thefts] = file["oh/strongsville"]["2025"], told = crime.tell(city("oh/strongsville", "Strongsville", { 2024: [300, 900], 2025: [violent, thefts] }));
  assert.equal(told.say, "The FBI’s file has crimes in only **11 months** of 2025 for Strongsville.");
  assert.match(told.line, new RegExp(`^In those months, police counted ${violent} violent crimes\\. That isn’t the whole year, so we give no rate for it, and don’t compare it\\. The last whole year is 2024, with 3 for every 1,000 people\\.`));
  assert.equal(told.per, undefined);
  assert.equal(told.big, "11 of 12");
  assert.match(crime.tell(city("oh/strongsville", "Strongsville", { 2024: [300, 900], 2025: [violent + 1, thefts + 1] })).say, /for every 1,000 people|reported in 2025/, "with a new file it is the year again");
});

test("a change neither begins nor ends with such a year, and says so", () => {
  const book = city("az/tucson", "Tucson", { 2022: [tucson, theft], 2023: [file["az/tucson"]["2023"][1], file["az/tucson"]["2023"][2]], 2024: [3231, 18182], 2025: [1976, 11319] }), told = crime.over(book);
  assert.match(told.say, /in 2025, and 3,231 in 2024\./);
  assert.match(told.line, /The FBI’s file has crimes in only 8 months of 2022 and 9 months of 2023 for Tucson, so those years aren’t in it\./);
  assert.doesNotMatch(told.say, /2022/);
  assert.equal(crime.tell(book).say, "**19.8** violent crimes for every 1,000 people, reported in 2025.", "its newest year is whole");
});

test("who asks for that year gets the months of that year", () => {
  assert.equal(crime.tell(city("az/tucson", "Tucson", { 2022: [tucson, theft], 2024: [3231, 18182], 2025: [1976, 11319] }, "2022")).say, "The FBI’s file has crimes in only **8 months** of 2022 for Tucson.");
});

test("a row on a town's page has the count of those months, or says what is missing from it", () => {
  const row = (b) => { const { say, line } = crime.tell(b); return inPart(say, line); };
  const [, violent, thefts] = file["oh/strongsville"]["2025"], [, killed, stolen] = file["ms/jackson"]["2025"], [, none, nothing] = file["ca/dorris"]["2025"];
  assert.equal(row(city("oh/strongsville", "Strongsville", { 2024: [300, 900], 2025: [violent, thefts] })), `The FBI’s file has crimes in only **11 months** of 2025 for Strongsville. In those months, police counted ${violent} violent crimes.`);
  assert.equal(row(city("ms/jackson", "Jackson", { 2025: [killed, stolen] })), `**${killed} violent crimes** reported in 2025. Crimes of 2025 are missing from the FBI’s file for Jackson.`);
  assert.equal(row(city("ca/dorris", "Dorris", { 2025: [none, nothing] })), "The FBI’s file has **no month** of 2025 for Dorris. So we can’t say how many there were.");
  assert.equal(row(city("oh/strongsville", "Strongsville", { 2025: [violent + 1, thefts + 1] })), crime.tell(city("oh/strongsville", "Strongsville", { 2025: [violent + 1, thefts + 1] })).say, "a whole year stays as it is");
});
