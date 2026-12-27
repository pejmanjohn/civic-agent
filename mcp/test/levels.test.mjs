import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import { test } from "node:test";
import { url } from "./client.mjs";
import { everyHomes, forLinks, grades, groups, homesOf, lie, livedOf, mainOnes, ours, theOthers, toldAll, toldShort } from "../src/levels.ts";
import { teaching } from "../src/teach.ts";
import { sentences } from "../../site/src/country/words.ts";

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
/** Who lives where in a town, with the names, as the Worker reads it. */
const lived = (town) => {
  const rows = teaching(town);
  return ours(rows) ? livedOf(town, rows, rows.map((r) => places.get(r.id)).filter(Boolean)) : undefined;
};
const told = (town) => homesOf(lived(town)).map((g) => [g.what.replace(/^The school district,? ?/, ""), g.of.length > 1 ? (g.name ?? `One of ${g.of.length}`) : g.of[0].name, ...g.lines]);
const TWO = "in two school districts, one for the lower grades and one for the upper.", NAME = { d99: "Community High School District 99", d58: "Downers Grove Grade School District 58" };

test("a grade school district and a high school district over the same homes are never one of two", () => {
  assert.deepEqual(told("il/mendota"), [
    ["for the lower grades", "Mendota Community Consolidated School District 289", `Every home here is ${TWO}`],
    ["for the upper grades", "Mendota Township High School District 280"],
  ]);
  assert.equal(toldAll("Mendota", lived("il/mendota")), "Every home in Mendota is in two school districts: Mendota Community Consolidated School District 289 for the lower grades, and Mendota Township High School District 280 for the upper grades.");
  assert.equal(theOthers("Mendota", lived("il/mendota"), "il/schools/mendota"), "Mendota Community Consolidated School District 289 has only the lower grades. For the upper grades, homes in Mendota are in Mendota Township High School District 280.");
  // The Bureau's list of governments says that Tempe's teaches all grades, and its map doesn't.
  assert.equal(grades(places.get("az/schools/tempe")), "for the lower grades");
});

test("where most people live comes first, and everybody else's district has its name", () => {
  // Parker's page named the two districts of six people, and not the one of 3,414.
  assert.deepEqual(told("az/parker"), [["", "Parker Unified School District", "Most people here belong to this one.", "Some live in two: Bouse Elementary District for the lower grades and Bicentennial Union High School District for the upper grades."]]);
  assert.deepEqual(mainOnes(lived("az/parker")).map((d) => d.id), ["az/schools/parker"]);
  // 1,405 people of Downers Grove live in two districts for all grades that have a twentieth of its land.
  const [lower, upper] = told("il/downers-grove");
  assert.deepEqual(lower.slice(0, 4), ["for the lower grades", NAME.d58, `Most people here live ${TWO}`, "Some belong to Lisle Community Unit School District 202 or Westmont Community Unit School District 201, for all grades."]);
  assert.match(lower[4], /^For these grades, some people here belong to Darien School District 61, Woodridge School District 68, .+ or Lombard School District 44\.$/);
  assert.deepEqual(upper, ["for the upper grades", NAME.d99, "For these grades, some people here belong to Glenbard Township High School District 87."]);
  assert.match(theOthers("Downers Grove", lived("il/downers-grove"), "il/schools/downers-grove-grade"), new RegExp(`^${NAME.d58} has only the lower grades\\. For the upper grades, most people in Downers Grove belong to ${NAME.d99}, and some to Glenbard.* Some people belong to Lisle .+ or Westmont .+, for all grades\\.$`));
  assert.equal(everyHomes(lived("il/downers-grove"), "il/schools/community-high-school-district-99"), false);
  assert.equal(toldShort(lived("il/downers-grove")), "Most people there live in two, one for the lower grades and one for the upper. Some live in one for all grades.");
});

test("one office with both kinds of grades is one district for whoever has both from it", () => {
  // Santa Cruz's two are one office on the map of 2026. Billings teaches the upper grades of homes whose lower ones are Elysian's.
  assert.equal(lived("ca/santa-cruz").length, 1);
  const [billings] = told("mt/billings");
  assert.deepEqual(billings.slice(0, 3), ["", "Billings Public Schools", "Most people here belong to this one."]);
  assert.match(billings[3], /^Some live in two: Elysian Elementary School District, .+ for the lower grades and Billings Public Schools for the upper grades\.$/);
  // Halifax in Massachusetts runs its own up to the 6th grade.
  assert.equal(theOthers("Halifax", lived("ma/halifax-town"), "ma/halifax-town"), "The town’s own school system has only the lower grades. For the upper grades, homes in Halifax are in Silver Lake School District.");
});

test("in every town each district is named, and \"every home\" stands only where there is no third one", () => {
  // The federal numbers, from the longer list that the short one is made of.
  const numbers = new Map(read("evidence/town-districts.tsv").trimEnd().split("\n").slice(1).map((l) => l.split("\t")).map(([town, ...all]) => [town, all.join(" ").match(/\b\d{7}(?=:)/g) ?? []]));
  let every = 0, most = 0, looked = 0;
  for (const [town, all] of Object.entries(JSON.parse(read("town-districts.json")))) {
    for (const [id] of all) assert.ok(!id || places.get(id)?.active === "Y", `${town}: ${id}`);
    const here = lived(town);
    if (!here || here.length < 2) continue;
    looked++;
    const groups_ = homesOf(here), page = groups_.flatMap((g) => [...g.of.map((d) => d.name), ...g.lines]).join(" "), agent = toldAll("X", here), one = mainOnes(here)[0], ask = theOthers("X", here, one.id) ?? "";
    for (const { name } of here) {
      assert.ok(page.includes(name), `${town}: who decides doesn’t name ${name}`);
      assert.ok(agent.includes(name), `${town}: an agent isn’t told of ${name}`);
      assert.ok(ask.toLowerCase().includes(name.toLowerCase()), `${town}: the answer doesn’t name ${name}`);
    }
    if (/Every home/.test(page + agent + toldShort(here))) {
      every++;
      assert.equal(numbers.get(town).length, 2, `${town}: every home, and people live in ${numbers.get(town)}`);
    }
    // "Most" is more than half.
    const top = groups_[0];
    if (/^Most people here belong to this one/.test(top.lines[0] ?? "")) {
      most++;
      const people = (ds) => ds.reduce((n, d) => n + d.people, 0), of = (level) => people(here.filter((d) => d.level === level));
      assert.ok(2 * top.of[0].people > of("all") + Math.max(of("lower"), of("upper")), town);
    }
  }
  console.log(`${looked} towns with people in several districts: every home is in the same two in ${every}, and most are in one for all grades in ${most}`);
  assert.ok(looked > 9000 && every > 500 && most > 5000);
});

test("a district whose number ends in a letter ends its sentence", () => {
  // Crete's page said "Several school districts teach here" over the numbers of one, because the first sentence never ended.
  const [first, second] = sentences(toldAll("Crete", lived("il/crete")));
  assert.equal(first, "Most people in Crete belong to Crete-Monee Community Unit School District 201-U, for all grades.");
  assert.match(second, /^Some live in two school districts: /);
  assert.deepEqual(sentences("Homes are in District 201-U. Some are in St. Paul. John F. Kennedy lived in the U.S. Senate."), ["Homes are in District 201-U.", "Some are in St. Paul.", "John F. Kennedy lived in the U.S. Senate."]);
});

test("no link that somebody passes on names a district with only a few homes of the town", () => {
  let named = 0;
  for (const [town, all] of Object.entries(JSON.parse(read("town-districts.json")))) {
    const rows = teaching(town), of = (level) => rows.filter((r) => r.grades === level).reduce((n, r) => n + r.people, 0), people = of("all") + Math.max(of("lower"), of("upper"));
    for (const id of forLinks(rows)) {
      const most = Math.max(...rows.filter((r) => r.id === id).map((r) => r.people));
      assert.ok(most >= 1000 || most >= 0.9 * people, `${town}: ${id} has ${most} of ${people}`);
      named++;
    }
    assert.ok(all.length);
  }
  assert.ok(named > 5000);
  // 60 of 100 people are a few homes.
  assert.deepEqual(forLinks([{ id: "oh/schools/a", people: 60, name: "", grades: "all" }, { id: "oh/schools/b", people: 40, name: "", grades: "all" }]), []);
  assert.deepEqual(forLinks(teaching("az/parker")), ["az/schools/parker"]);
});

test("the receipts say the same: every town that lies in two districts is told both, and no other", () => {
  // registry/main_schools.py knows it another way, for the receipts: by where more than half of the people live in each layer, or by Illinois's own tax rates.
  let both = 0, divided = 0;
  const odd = [];
  for (const line of read("main-schools.tsv").trimEnd().split("\n").slice(1)) {
    const [town, schools, mark] = line.split("\t"), pair = schools.split("|").map((id) => places.get(id));
    if (pair.length !== 2) continue;
    const is = lie(pair);
    // Santa Cruz City's district has all grades at home, and only the upper ones for Capitola.
    const roles = schools.split("|").map((id) => teaching(town).filter((r) => r.id === id).map((r) => r.grades)), layers = (a, b) => roles[a].includes("lower") && roles[b].includes("upper");
    if ((is.both && is.lower.length === 1) || layers(0, 1) || layers(1, 0)) both++;
    // Two for all grades, and a home has one of them: half of Excelsior Township in Michigan is in each. A receipt says "or" there. Illinois's own table has two such numbers in one
    // row for a few cities, and those go without a name.
    else if (is.whole.length === 2 && ["or", "stranger"].includes(mark)) divided++;
    else odd.push(town);
  }
  assert.deepEqual(odd, []);
  assert.ok(both > 900 && divided > 300, `${both} towns with both, and ${divided} that two districts divide`);
  // The number 203 was Naperville's for this list, and Elwood is forty miles away.
  assert.match(read("main-schools.tsv"), /^il\/elwood\til\/schools\/elwood\b/m);
});

test("nobody hears \"one of\" about districts that lie on top of each other, also in a county or where nobody counted", () => {
  const list = read("evidence/town-schools.tsv").trimEnd().split("\n").slice(1).map((l) => l.split("\t")).map(([town, all]) => [town, all.split(" ").map((s) => places.get(`${town.slice(0, 2)}/schools/${s}`)).filter((p) => p && p.active !== "N")]);
  for (const [town, all] of list) for (const g of groups(all)) {
    if (g.of.length > 1 && !g.name) assert.equal(new Set(g.of.map(grades)).size, 1, town);
    assert.doesNotMatch(g.lines.join(" "), /[Ee]very home/, town);
  }
});

test("a school district that is named after a county is no county", () => {
  // Midway's address ends in mclennan-county. For a day Hewitt had only one district, and nine of its people live in another.
  assert.equal(teaching("tx/hewitt")[0].id, "tx/schools/midway-independent-school-district-mclennan-county");
  assert.deepEqual(["tx/hewitt", "nc/long-view", "tn/south-pittsburg"].map((town) => ours(teaching(town))), [true, false, false]);
});

test("a district that has all grades for some homes is never said to have only the upper ones", () => {
  const all = livedOf("ca/santa-rosa", [{ id: "ca/schools/a", name: "", people: 178, grades: "upper" }, { id: "ca/schools/a", name: "", people: 70, grades: "lower" }, { id: "ca/schools/b", name: "", people: 108, grades: "lower" }], [{ id: "ca/schools/a", name: "Santa Rosa City Schools" }, { id: "ca/schools/b", name: "Rincon Valley School District" }]);
  assert.equal(theOthers("Santa Rosa", all, "ca/schools/a"), "Some people in Santa Rosa belong to Santa Rosa City Schools. Most live in two: Rincon Valley School District for the lower grades and Santa Rosa City Schools for the upper grades.");
});

test("a town whose children go to two other towns names both", () => {
  // Monroe, Massachusetts, has 118 people and no school. Nobody was named there.
  const all = lived("ma/monroe-town");
  assert.deepEqual(all.map((d) => [d.id, d.level]).sort(), [["ma/florida-town", "lower"], ["ma/north-adams", "upper"]]);
  assert.match(toldAll("Monroe", all), /^Every home in Monroe is in two school districts: Florida’s school system for the lower grades, and North Adams’ school system for the upper grades\.$/);
});
