import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import { test } from "node:test";
import { url } from "./client.mjs";
import { grades, groups, lie, theOther } from "../src/levels.ts";

/* Two school districts can divide a town, or every home there has both. These go through all towns that we list districts for, with the real registry. */

const registry = new URL("../../registry/", import.meta.url), read = (file) => readFileSync(new URL(file, registry), "utf8");
/** One line of a CSV file, with commas inside quotes. */
const cells = (line) => [...line.matchAll(/("(?:[^"]|"")*"|[^,]*)(?:,|$)/g)].map((m) => m[1].replace(/^"|"$/g, ""));
const places = new Map(
  readdirSync(registry).filter((f) => /^[a-z]{2}\.csv$/.test(f)).flatMap((file) => {
    const [head, ...lines] = read(file).trimEnd().split("\n"), names = head.split(",");
    return lines.map(cells).map((c) => Object.fromEntries(names.map((n, i) => [n, c[i]])));
  }).map((p) => [p.id, { ...p, does: p.function }]),
);
const towns = new Map(
  read("evidence/town-schools.tsv").trimEnd().split("\n").slice(1).map((l) => l.split("\t")).map(([town, all]) => [town, all.split(" ").map((s) => places.get(`${town.slice(0, 2)}/schools/${s}`)).filter((p) => p && p.active !== "N")]),
);
const told = (town) => groups(town, towns.get(town)).map((g) => [g.what.replace(/^The school district,? ?/, ""), g.of.length > 1 ? (g.name ?? `One of ${g.of.length}`) : g.of[0].name, ...g.lines]);
const BOTH = "Every home here is in two school districts, one for the lower grades and one for the upper.", ADDRESS = "Which one it is depends on the address.";

test("a grade school district and a high school district over the same homes are never one of two", () => {
  assert.deepEqual(told("il/mendota"), [
    ["for the lower grades", "Mendota Community Consolidated School District 289", BOTH],
    ["for the upper grades", "Mendota Township High School District 280"],
  ]);
  // The other districts for the lower grades have half of Ottawa's land, and too few people to be on its list.
  assert.deepEqual(told("il/ottawa")[0], ["for the lower grades", "Ottawa Elementary School District 141", BOTH, "For these grades, some homes here are in another one."]);
  assert.deepEqual(told("il/ottawa")[1], ["for the upper grades", "Ottawa Township High School District 140"]);
  // One of these, and the same one above it for everybody.
  assert.deepEqual(told("il/deerfield"), [["for the lower grades", "Deerfield School District 109", BOTH, "For these grades, some homes here are in another one."], ["for the upper grades", "One of 2", ADDRESS]]);
  // Three that divide the city between them.
  assert.deepEqual(told("mi/lansing"), [["", "One of 3", ADDRESS]]);
  // Mesa and Scottsdale have all grades, and the others are for some. The Bureau's list of governments says that Tempe's teaches all of them, and its map doesn't.
  assert.equal(grades(places.get("az/schools/tempe")), "for the lower grades");
  assert.match(told("az/tempe")[0].join(" "), /^ One or two of 5 It depends on the address\. Some homes are in one district for all grades\. Others are in two,/);
});

test("whoever hears about one of a town's two districts hears the name of the other", () => {
  const other = (town, id) => theOther(places.get(town), towns.get(town), places.get(id));
  assert.equal(other("il/mendota", "il/schools/mendota"), "Mendota Community Consolidated School District 289 has only the lower grades. For the upper grades, homes in Mendota are in Mendota Township High School District 280.");
  // Some homes have another one for the lower grades, and too few people live in them for the list.
  assert.match(other("il/ottawa", "il/schools/ottawa-township"), /has only the upper grades\. For the lower grades, most homes in Ottawa are in Ottawa Elementary School District 141\.$/);
  assert.match(other("il/deerfield", "il/schools/deerfield"), /^Deerfield School District 109 has only the lower grades\. For the upper grades, homes in Deerfield are in .+ or .+, by address\.$/);
  // One district for everybody, and a town that several divide.
  assert.equal(other("mi/lansing", "mi/schools/lansing"), undefined);
  assert.equal(other("az/tempe", "az/schools/tempe"), undefined);
});

test("the land says the same: every town that lies in two districts is told both, and no other", () => {
  // registry/main_schools.py knows it another way, for the receipts: by who has nine tenths of the town's land in each layer, or by Illinois's own tax rates.
  let both = 0, divided = 0;
  const odd = [];
  for (const line of read("main-schools.tsv").trimEnd().split("\n").slice(1)) {
    const [town, schools, mark] = line.split("\t"), pair = schools.split("|").map((id) => places.get(id));
    if (pair.length !== 2) continue;
    const is = lie(pair);
    if (is.both && is.lower.length === 1) both++;
    // Two for all grades, and a home has one of them: half of Excelsior Township in Michigan is in each. A receipt says "or" there. Illinois's own table has two such numbers in one
    // row for a few cities, and those go without a name.
    else if (is.whole.length === 2 && ["or", "stranger"].includes(mark)) divided++;
    else odd.push(town);
  }
  assert.deepEqual(odd, []);
  assert.ok(both > 500 && divided > 400, `${both} towns with both, and ${divided} that two districts divide`);
  // The number 203 was Naperville's for this list, and Elwood is forty miles away.
  assert.match(read("main-schools.tsv"), /^il\/elwood\til\/schools\/elwood\b/m);
});

test("how many towns it is, by state", () => {
  const by = {};
  let several = 0;
  for (const [town, all] of towns) {
    if (all.length < 2) continue;
    several++;
    const { lower, upper } = lie(all);
    if (lower.length && upper.length) by[town.slice(0, 2)] = (by[town.slice(0, 2)] ?? 0) + 1;
    // Nobody hears "one of" about districts that lie on top of each other.
    for (const g of groups(town, all)) if (/^One of/.test(g.name ?? `One of ${g.of.length}`) && g.of.length > 1) assert.equal(new Set(g.of.map(grades)).size, 1, town);
  }
  const sum = Object.values(by).reduce((a, b) => a + b, 0);
  console.log(`${sum} of ${several} towns with several districts have homes in two:`, JSON.stringify(by));
  assert.ok(sum > 900 && by.il > 450 && by.nj > 150 && by.ca > 140, JSON.stringify(by));
});
