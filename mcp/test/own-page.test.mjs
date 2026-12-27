// The page about who decides has the numbers of each place's own page. No server and no database.
import assert from "node:assert/strict";
import { test } from "node:test";
import { asOnItsPage } from "../src/own-page.ts";

const home = (...a) => ({ a, none: [], names: [], state: "Washington" });
const spending = ["spending", "**$64.8 million** in 2024.", "2024", "Washington State Auditor's Office", "", "$2,509", "", ""];
const city = { kind: "city", id: "wa/x", name: "X", what: "The city", big: "About $2,090", says: "spent for each resident, in 2021.", lines: ["The largest share, about 30%, probably went to water and sewers."] };

test("a newer total from the state's auditor stands in both places, and says whose it is", () => {
  const is = asOnItsPage(city, home(spending));
  assert.equal(is.big, "$2,509");
  assert.equal(is.says, "spent for each resident, in 2024, by the Washington State Auditor's Office.");
  assert.deepEqual(is.each, { usd: 2509, through: "2024-12-31" });
  assert.match(is.lines[0], /water and sewers, by the Census Bureau’s older count\.$/, "the share is of another total");
  const school = { kind: "school", id: "wa/schools/x", name: "X", what: "The school district", big: "$19,351", says: "spent for each student, 2023-24.", lines: [] };
  const taught = asOnItsPage(school, home(["per-student", "**$20,378** in the 2025-26 school year.", "2025-26", "", "$19,000", "", "", ""]));
  assert.deepEqual([taught.big, taught.says], ["$20,378", "spent for each student, in the 2025-26 school year."]);
});

test("a year that ends in June has its last day, and one that nobody can read has none", () => {
  const ends = (when) => asOnItsPage(city, home(spending.with(2, when))).each?.through;
  assert.equal(ends("the year ending June 2024"), "2024-06-28");
  assert.equal(ends("some years"), undefined);
});

test("without a line of its own, or with the same number, everything stays", () => {
  for (const h of [undefined, home(), home(spending.with(5, "")), home(spending.with(5, "About $2,090")), { ...home(spending), far: ["spending"] }]) assert.equal(asOnItsPage(city, h), city);
  const several = { ...city, one_of: [{ id: "wa/a", name: "A" }, { id: "wa/b", name: "B" }] };
  assert.equal(asOnItsPage(several, home(spending)), several, "one of several has no page");
});
