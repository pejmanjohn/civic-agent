// "Why is my property tax going up?" where the tax rate went down. Six readers were told what it isn't, and asked "Okay, so why?"
// The answer says what each one on the bill charged, and every amount in it is one that the state printed for that one body. The first
// try worked amounts out: the average of four school districts as "what the school districts charged", and a rate times all homes of a
// county, which left its roads out.
import assert from "node:assert/strict";
import { DatabaseSync } from "node:sqlite";
import { test } from "node:test";
import { charges } from "../src/charged.ts";
import { taxWhy } from "../src/tax-up.ts";

const adapt = (db) => {
  const prepare = (sql, args = []) => {
    const all = async () => ({ results: db.prepare(sql).all(...args) });
    const first = async (column) => ((row) => (row && column ? row[column] : row))((await all()).results[0] ?? null);
    return { bind: (...a) => prepare(sql, a), all, first };
  };
  return { prepare };
};
const us = new DatabaseSync(":memory:");
us.exec(`CREATE TABLE places(id TEXT,name TEXT,kind TEXT,population INTEGER,county TEXT DEFAULT '',active INTEGER DEFAULT 1,function TEXT DEFAULT ''); CREATE TABLE town_schools(id TEXT,schools TEXT);
  INSERT INTO places(id,name,kind) VALUES('wa/mercer-island','Mercer Island','city'),('wa/schools/mercer-island','Mercer Island School District','school'),('wa/king-county','King County','county'),
    ('wa/pierce-county','Pierce County','county'),('wa/auburn','Auburn','city'),
    ('in/milan-township','Milan Township','town'),('in/schools/east-allen','East Allen County Schools','school'),('in/allen-county','Allen County','county'),
    ('il/cary','Cary','city'),('il/skokie','Skokie','city'),('il/mendota','Mendota','city'),('il/schools/mendota','Mendota District 289','school'),('il/schools/mendota-township','Mendota High School District 280','school'),('il/schools/cary','Cary District 26','school'),('il/schools/hs-155','High School District 155','school'),
    ('il/mchenry-county','McHenry County','county'),('il/cook-county','Cook County','county'),('il/schools/s1','S1','school'),('il/schools/s2','S2','school'),('il/schools/s3','S3','school'),('nj/maywood','Maywood','city');
  INSERT INTO town_schools VALUES('wa/mercer-island','mercer-island'),('in/milan-township','east-allen'),('il/cary','hs-155 cary'),('il/skokie','s1 s2 s3'),('il/mendota','mendota mendota-township'),('wa/auburn','');
  UPDATE places SET function='Elementary and Secondary' WHERE id='il/schools/cary'; UPDATE places SET function='Elementary Only' WHERE id='il/schools/mendota'; UPDATE places SET function='Secondary Only' WHERE id IN ('il/schools/hs-155','il/schools/mendota-township')`);
const state = (rows) => {
  const db = new DatabaseSync(":memory:");
  db.exec("CREATE TABLE figures(government_id TEXT,measure_id TEXT,category TEXT,period TEXT,value REAL)");
  for (const row of rows) db.prepare("INSERT INTO figures VALUES(?,?,?,?,?)").run(...row);
  return adapt(db);
};
const OWN = "wa/taxes-property/property_tax_own_levy", BILLED = "wa/taxes-property/property_tax_billed";
/** The first year, the one before the last, and the last. */
const three = (id, measure, [was, before, now], category = "", years = ["2020", "2024", "2025"]) =>
  years.map((y, i) => [id, measure, category, y, [was, before, now][i]]);
// The numbers of the Washington State Department of Revenue.
const washington = [
  ...three("wa/mercer-island", "wa/taxes-property/assessed_value", [15160398630, 20214000000, 21168519195]),
  ...three("wa/mercer-island", OWN, [13938000, 14800000, 15068000]),
  ...three("wa/schools/mercer-island", OWN, [25360000, 28900000, 29490000]),
  ...three("wa/king-county", OWN, [900000000, 1150000000, 1200000000]),
  ...three("wa/king-county", BILLED, [800000000, 1060000000, 1110000000], "County government"),
  ...three("wa/king-county", BILLED, [1990000000, 1990000000, 1998000000], "State schools"),
  ...three("wa/auburn", OWN, [22400000, 25000000, 25600000]),
  ["wa/schools/mercer-island", "wa/elections-schools/school_ballot_passed", "2022-02-08 Enrichment levy", "2022", 100],
  ["wa/schools/mercer-island", "wa/elections-schools/school_ballot_passed", "2025-04-22 Bond (20 years) $165,000,000", "2025", 0],
];
const indiana = (now) => [
  ...three("in/schools/east-allen", "in/taxes/levy", [28_600_000, 29_000_000, now], "", ["2024", "2025", "2026"]),
  ...three("in/allen-county", "in/taxes/levy", [100_000_000, 100_200_000, 100_400_000], "", ["2024", "2025", "2026"]),
];
// A year of the tax in Illinois, and its bill comes the year after.
const bills = (id, all) => three(id, "il/taxes/billed", all, "", ["2023", "2024", "2025"]);
const illinois = [
  ...bills("il/cary", [4191011, 4237607, 4472665]),
  ...bills("il/schools/cary", [30_100_000, 30_900_000, 31_340_000]),
  ...bills("il/schools/hs-155", [87_500_000, 91_000_000, 94_230_000]),
  ...bills("il/mendota", [2_300_000, 2_350_000, 2_400_000]),
  ...bills("il/schools/mendota", [4_000_000, 4_100_000, 4_300_000]),
  ...bills("il/schools/mendota-township", [3_000_000, 3_100_000, 3_200_000]),
  ...bills("il/mchenry-county", [73973158, 65208205, 67895631]),
  ...bills("il/skokie", [33_000_000, 34_000_000, 34_700_000]),
  ...bills("il/cook-county", [800_601_701, 808_000_000, 815_555_377]),
  ...["s1", "s2", "s3"].flatMap((s) => bills("il/schools/" + s, [50_000_000, 53_000_000, 56_000_000])),
];
const jersey = three("nj/maywood", "nj/taxes/levy", [42_000_000, 43_000_000, 44_700_000], "", ["2024", "2025", "2026"]);
const env = { DB_us: adapt(us), DB_wa: state(washington), DB_in: state(indiana(30_000_000)), DB_il: state(illinois), DB_nj: state(jersey), ASSETS: { fetch: async () => new Response("", { status: 404 }) } };

const lead =
  "It’s not the tax rates of Mercer Island, its schools, King County or the state. Together they went down 6.8% from 2024 to 2025.";
const after = "That leaves the home’s value, its discounts, and other districts on the bill.";
const then = "The typical bill in Mercer Island was $10,000 or more in 2024.";
const row = (name, change, more = {}) => ({ name, change, ...more });
const book = (id, name, county, say, rise, question = `Why is property tax going up in ${name}?`) => {
  const fact = { id: "tax-up", question, say, short: "", label: "", source: "wa/taxes-property", by: "Department of Revenue", url: "https://dor.wa.gov", through: "2025-12-31", rise };
  return {
    ...{ id, kind: "city", name, rows: { facts: [fact] }, place: { id, name, county, stateName: "Washington" } },
    fact: (x) => (x === "tax-up" ? fact : undefined),
    worth: (a, b) => (a === "2020" && b === "2025" ? 1.24 : undefined),
  };
};
const rates = (was, now, rows, more = {}) => ({ rates: { of: "rate", was, now, rows, by: "Department of Revenue", ...more } });
const mercer = () =>
  book("wa/mercer-island", "Mercer Island", "wa/king-county", `${lead} ${after} ${then}`, {
    lead: lead.length,
    note: lead.length + 1 + after.length,
    ...rates("2024", "2025", [row("The state", -0.1076), row("Mercer Island School District", -0.0292), row("King County", -0.0582), row("Mercer Island", -0.029)], { value: 0.0472 }),
  });
const ask = async (b, on = env) => ((b.charges = await charges(on, b)), taxWhy.tell(b));
const down = "It’s not the tax rate of X. That went down 5% from the 2025 to the 2026 bills.";
const bill = (id, name, county, rows) => book(id, name, county, down, { lead: down.length, note: down.length, ...rates("2025", "2026", rows, { later: true }) });

test("Mercer Island hears what each one charged, one by one, and never first what it isn't", async () => {
  const a = await ask(mercer());
  assert.equal(a.say, "King County charged **39% more** in 2025 than in 2020, Mercer Island School District 16% more and Mercer Island 8%.");
  assert.equal(
    a.rise.note,
    "That is from everybody each one serves, and new homes pay a part of it. Inflation was 24%. Voters approve what the schools charge, such as the enrichment levy in February 2022.",
  );
  assert.deepEqual([a.rise.of, a.rise.was, a.rise.now], ["levy", "2020", "2025"]);
  assert.deepEqual(
    a.rise.rows.map((r) => [r.name, Math.round(r.change * 100)]),
    [["King County", 39], ["Mercer Island School District", 16], ["Mercer Island", 8], ["The state", 0]],
  );
  // Homes in a city don't pay the county's road tax, so it isn't in the number, and the answer says so.
  assert.match(a.rise.how, /in all of King County\. For the county it is without the road tax/);
  // The rates are one tap away, as something to know.
  assert.match(a.rise.more.say, /^The tax rates of Mercer Island, its schools, King County and the state together went down 6\.8% from 2024 to 2025\. A rate goes down when values rise faster/);
  assert.match(a.rise.home[0].say, /^If your home’s value went up more than your neighbors’.*went up 40% from 2020 to 2025, new homes included\. Ask your county assessor\./);
  assert.doesNotMatch(JSON.stringify(a), /It’s not the tax rate|grew the most|part grew/);
});

test("every amount is one that the state printed for that body, and nobody is averaged or worked out", async () => {
  const printed = new Set([...washington, ...indiana(30_000_000), ...illinois, ...jersey].map((r) => r[4]));
  const books = [mercer(), bill("il/cary", "Cary", "il/mchenry-county", [row("The school districts", -0.02, { cents: 67 }), row("McHenry County", -0.05, { cents: 6 })]), bill("il/skokie", "Skokie", "il/cook-county", [row("The school districts", -0.02, { cents: 71, some: true }), row("Cook County", -0.01, { cents: 5 })])];
  for (const b of books) for (const p of (await charges(env, b)).parts) assert.ok(printed.has(p.was) && printed.has(p.now), `${b.id} ${p.name}`);
  // A county's own page has its whole levy, with the roads.
  const king = book("wa/king-county", "King County", "", lead, { lead: lead.length, note: lead.length, ...rates("2024", "2025", [row("King County", -0.05)]) });
  king.kind = "county";
  assert.equal((await ask(king)).say, "King County charged $1.2 billion in 2025, **33% more** than in 2020.");
});

test("two school districts are told one by one, and more of them are missing, in the answer itself", async () => {
  const cary = await ask(bill("il/cary", "Cary", "il/mchenry-county", [row("The school districts", -0.02, { cents: 67 }), row("McHenry County", -0.05, { cents: 6 })]));
  assert.equal(cary.say, "High School District 155 charged **8% more** on the 2026 bills than on the 2024 bills, Cary 7% more and Cary District 26 4%.");
  const skokie = await ask(bill("il/skokie", "Skokie", "il/cook-county", [row("The school districts", -0.02, { cents: 71, some: true }), row("Cook County", -0.01, { cents: 5 })]));
  assert.equal(skokie.say, "Skokie charged **5% more** on the 2026 bills than on the 2024 bills, and Cook County 2% more. We can’t say it for the schools, because three school districts share Skokie.");
  // They keep their row, with their cents, so that nobody takes the others for all of it.
  assert.deepEqual(skokie.rise.rows.at(-1), { name: "The school districts", change: undefined, cents: 71, some: undefined });
  assert.match(skokie.line, /The school districts: unknown, 71 cents of each dollar/);
});

test("a district that every home has isn't one for some, and two that divide a town are", async () => {
  const charged = async (id, name) => (await charges(env, bill(id, name, "il/mchenry-county", [row("McHenry County", -0.05, { cents: 6 })]))).parts.filter((p) => /District/.test(p.name)).map((p) => [p.name, p.some]).sort();
  assert.deepEqual(await charged("il/mendota", "Mendota"), [["Mendota District 289", undefined], ["Mendota High School District 280", undefined]]);
  // A part of Cary is in a third one, for all grades.
  assert.deepEqual(await charged("il/cary", "Cary"), [["Cary District 26", true], ["High School District 155", true]]);
});

test("a city in two counties, and one without schools in the table, says who is missing", async () => {
  const b = book("wa/auburn", "Auburn", "wa/king-county|wa/pierce-county", lead, { lead: lead.length, note: lead.length, ...rates("2024", "2025", [row("Auburn", -0.03)]) });
  assert.equal((await ask(b)).say, "Auburn charged $25.6 million in 2025, **14% more** than in 2020. We can’t say it for the schools and the county.");
});

test("New Jersey prints one amount for everybody on the bill, and that one is told", async () => {
  const say = "It’s not the tax rate. In Maywood that went down 1.3% from 2025 to 2026.";
  const b = book("nj/maywood", "Maywood", "nj/bergen-county", say, { lead: say.length, note: say.length, ...rates("2025", "2026", [row("Maywood Borough School District", -0.02), row("Maywood", -0.001)]) });
  const a = await ask(b);
  assert.equal(a.say, "The county, the schools and Maywood together charged $44.7 million in 2026, **6% more** than in 2024.");
  assert.match(a.rise.note, /^That is from all owners in Maywood.* A fire district’s tax isn’t in it\./);
  assert.equal(a.rise.of, "rate", "its table keeps the rates, because nobody prints the parts");
  assert.match(a.line, /Their tax rates: Maywood Borough School District: down 2%/);
});

test("where nothing that we know went up, the answer says first that we can't say why, and then who can", async () => {
  const less = washington.map(([id, m, c, y, v]) => [id, m, c, y, y === "2025" && m !== "wa/taxes-property/assessed_value" ? v * 0.7 : v]);
  const a = await ask(mercer(), { ...env, DB_wa: state(less) });
  assert.equal(a.say, "We can’t say why. None of the four we know on the bill here charged more in 2025 than in 2020.");
  assert.equal(a.rise.ask, "Your last two bills can say it. Look for:");
  // Mercer Island's schools charged a little more, under 1%. "Nobody charged more" would be wrong.
  const same = washington.map(([id, m, c, y, v]) => [id, m, c, y, y === "2025" && m !== "wa/taxes-property/assessed_value" ? washington.find((r) => r[0] === id && r[1] === m && r[2] === c && r[3] === "2020")?.[4] * (/schools/.test(id) ? 1.004 : 0.7) : v]);
  assert.equal((await ask(mercer(), { ...env, DB_wa: state(same) })).say, "We can’t say why. The four we know on the bill here charged about as much in 2025 as in 2020, or less.");
  // Without the state's table the rates are what we know, and they are no reason.
  const none = taxWhy.tell(mercer());
  assert.equal(
    none.say,
    "We can’t say why. The tax rates of Mercer Island, its schools, King County and the state together went down **6.8%** from 2024 to 2025.",
  );
  assert.match(none.rise.home[0].say, /Ask your county assessor\./);
});

test("the typical bill alone is no reason, so the answer says so before it", () => {
  const say = "The typical bill in Riverton went from $1,614 to $1,849 in the five years to 2024. That’s less than inflation.";
  const rise = { lead: say.indexOf(" That’s"), note: say.length, bill: { way: "less", was: 1614, now: 1849 } };
  assert.equal(
    taxWhy.tell(book("zz/riverton", "Riverton", "", say, rise)).say,
    "We can’t say why. The typical bill in Riverton went from $1,614 to **$1,849** in the five years to 2024.",
  );
  // Nobody asks why it went up where it didn't.
  assert.doesNotMatch(taxWhy.tell(book("zz/riverton", "Riverton", "", say, rise, "Is property tax going up in Riverton?")).say, /can’t/);
});

test("a township without a levy of its own hears the others, and a strange jump isn't told", async () => {
  const first = "It’s not the tax rates of East Allen County Schools or Allen County. Together they are about the same in 2026 as in 2025.";
  const milan = () => {
    const b = book("in/milan-township", "Milan Township", "in/allen-county", first, { lead: first.length, note: first.length, ...rates("2025", "2026", [row("East Allen County Schools", 0), row("Allen County", -0.004)]) });
    b.kind = "town";
    return b;
  };
  assert.equal((await ask(milan())).say, "East Allen County Schools charged **5% more** in 2026 than in 2024. We can’t say it for Milan Township.");
  // More than twice as much is another way of counting. Without the schools and the town, the county alone explains no bill.
  assert.equal(await charges({ ...env, DB_in: state(indiana(90_000_000)) }, milan()), undefined);
  // Nobody asks about a bill of ten years ago.
  const old = milan();
  old.fact("tax-up").rise.rates.now = "2016";
  assert.equal(await charges(env, old), undefined);
});
