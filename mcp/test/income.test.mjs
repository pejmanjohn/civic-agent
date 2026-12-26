/* What a town took in. The numbers are real, as published in December 2026, so each case is one that somebody can meet. */
import assert from "node:assert/strict";
import { DatabaseSync } from "node:sqlite";
import { test } from "node:test";
import { topics } from "../src/asks.ts";
import { open } from "../src/book.ts";

const towns = [
  ["us", "United States", "country", 0],
  ...["il", "in", "ma", "nc", "nh", "nj", "ok", "wa"].map((id) => [id, id.toUpperCase(), "state", 0]),
  ["wa/spokane", "Spokane", "city", 232966],
  ["wa/redmond", "Redmond", "city", 80042],
  ["il/chicago", "Chicago", "city", 2698590],
  ["nj/old-bridge-township", "Old Bridge Township", "town", 70506],
  ["in/peru", "Peru", "city", 11003],
  ["ma/boston", "Boston", "city", 673458],
  ["nc/raleigh", "Raleigh", "city", 499825],
  ["ok/edmond", "Edmond", "city", 99040],
];
const kinds = ["", "Property tax", "Sales tax", "Income tax", "Fees and charges"];
kinds.push("From the state", "From the federal government");
// The Census Bureau's count in thousands: its year, the end of the town's own year, whether that year is whole, what it spent, the
// total it took in, and the parts in the order of `kinds`.
const census = `
wa/spokane              2024 2023-12-31 final            0   710821   99174   164601       0  290253   74689   10131
wa/redmond              2022 2021-12-31 final            0   255088   28946    62125       0   90948    9750     364
wa/redmond              2024 2023-12-31 estimated        0   287382   30171    64753       0  101418   11567     344
il/chicago              2024 2023-12-31 final     15522760 14391477 3959511  2395021       0 3624069 1676791 1057915
nj/old-bridge-township  2024 2023-12-31 final        86667   302646  203142      645       0   42788    8793       0
in/peru                 2024 2023-12-31 final        60526   175085  108382    22125       0   39413     442     158
ma/boston               2024 2024-06-30 final      6590236  6203408 3224090   241314       0  563791 1441414   25882
nc/raleigh              2024 2024-06-30 final      1288678  1318501  359521   154315       0  466333   62227   86800
ok/edmond               2024 2024-06-30 final       421634   374251       0   108388       0  204278   10819   20983
nh                      2024 2024-06-30 final     10706467 10132363  410549  1020509 1401979  912665       0 3253344`;
const auditor = `
wa/spokane 2023 713909072 final
wa/spokane 2024 729876646 final
wa/spokane 2025 752751789.99 provisional
wa/redmond 2023 267701566 final
wa/redmond 2024 291247889.67 final
wa/redmond 2025 317172398.44 provisional`;
const table = (text) =>
  text
    .trim()
    .split("\n")
    .map((line) => line.split(/ +/));

// The marks that engine/contradict.py makes from registry/pairs.json.
const community = "New Jersey Department of Community Affairs, Division of Local Government Services";
const indiana = "Indiana Department of Local Government Finance";
const property = (who, has) =>
  `Another official count doesn't fit this. The ${who} has ${has}. The two may not count the same taxes, or one of them is off. We don't know which.`;
const marks = [
  ["il/chicago", "Property tax", property("Illinois Department of Revenue", "$1.9 billion in 2023")],
  ["nj/old-bridge-township", "Property tax", property(community, "$37.2 million in 2024")],
  [
    "nj/old-bridge-township",
    "",
    `In the Census Bureau's count, the property tax for the county and the schools is in it, too. Without theirs, the property tax was $37.2 million in 2024, by the count of the ${community}.`,
  ],
  ["in/peru", "Property tax", property(indiana, "$9.1 million in 2024")],
  [
    "in/peru",
    "",
    `The Census Bureau's count doesn't fit another official count. It has $108 million in property tax, and the ${indiana} has $9.1 million in 2024. This total has the Bureau's number in it.`,
  ],
];
// What the town's page says, as engine/facts.py writes it. Peru's says nothing of its spending here.
const fact = (id, source, short, say) => ({
  ...{ id, record: "taxes", question: "", say, short, source, by: "", url: "", through: "2026-12-31" },
});
const pages = {
  "wa/spokane": [
    fact(
      "property-tax",
      "wa/taxes-property",
      "$88.7 million",
      "Spokane billed $88.7 million in property tax for 2025, or $381 for each resident.",
    ),
  ],
  "nj/old-bridge-township": [
    fact(
      "spending",
      "us/spending-governments",
      "$1,257",
      "In 2023, Old Bridge Township spent $86.7 million, or $1,257 for each resident.",
    ),
    fact(
      "property-tax",
      "nj/budget",
      "$39.6 million",
      "Old Bridge Township budgeted $39.6 million in property tax for 2026, or $562 for each resident. The schools, the county and the library have their own.",
    ),
  ],
  "in/peru": [
    fact(
      "property-tax",
      "in/taxes",
      "$10 million",
      "Indiana lets Peru raise up to $10 million in property tax for 2026. Caps on tax bills can make it much less.",
    ),
  ],
};

const adapt = (db) => {
  const prepare = (sql, args = []) => {
    const all = async () => ({ results: db.prepare(sql).all(...args) });
    return { bind: (...a) => prepare(sql, a), all, first: async () => (await all()).results[0] ?? null };
  };
  return { prepare, batch: (list) => Promise.all(list.map((s) => s.all())) };
};
function databases() {
  const us = new DatabaseSync(":memory:");
  us.exec(`CREATE TABLE places(pk INTEGER PRIMARY KEY,id TEXT,name TEXT,kind TEXT,state TEXT,county TEXT DEFAULT '',website TEXT DEFAULT '',function TEXT DEFAULT '',population INTEGER,active INTEGER DEFAULT 1);
    CREATE TABLE measures(pk INTEGER PRIMARY KEY,id TEXT,unit TEXT); CREATE TABLE categories(pk INTEGER PRIMARY KEY,category TEXT);
    CREATE TABLE periods(pk INTEGER PRIMARY KEY,period TEXT,period_type TEXT); CREATE TABLE editions(pk INTEGER PRIMARY KEY,status TEXT,through TEXT);
    CREATE TABLE observations(place INTEGER,measure INTEGER,category INTEGER,period INTEGER,edition INTEGER,value REAL);
    CREATE TABLE notes(place INTEGER,measure INTEGER,category TEXT,period TEXT,kind TEXT,note TEXT);
    CREATE TABLE facts(place INTEGER,json TEXT); CREATE TABLE sources(id TEXT,publisher TEXT,title TEXT,url TEXT);
    INSERT INTO sources VALUES('us/spending-governments','U.S. Census Bureau','Finances','https://www.census.gov');
    INSERT INTO measures VALUES(1,'us/spending-governments/revenue','usd'),(2,'us/spending-governments/spending','usd');
    INSERT INTO periods VALUES(2022,'FY2022','fiscal_year'),(2024,'FY2024','fiscal_year')`);
  const into = (table, ...row) =>
    us.prepare(`INSERT INTO ${table} VALUES(${row.map(() => "?").join()})`).run(...row);
  kinds.forEach((kind, i) => into("categories", i, kind));
  for (const [id, name, kind, people] of towns)
    us.prepare("INSERT INTO places(id,name,kind,state,population) VALUES(?,?,?,?,?)").run(
      ...[id, name, kind, id.slice(0, 2), people],
    );
  const pk = (id) => us.prepare("SELECT pk FROM places WHERE id=?").get(id).pk;
  table(census).forEach(([id, year, through, status, spent, ...took], n) => {
    into("editions", n, status, through);
    const put = (measure, category, value) =>
      +value && into("observations", pk(id), measure, category, +year, n, value * 1000);
    put(2, 0, spent);
    took.forEach((value, i) => put(1, i, value));
  });
  for (const [id, category, note] of marks) into("notes", pk(id), 1, category, "FY2024", "contradicts", note);
  for (const [id, facts] of Object.entries(pages)) into("facts", pk(id), JSON.stringify(facts));

  const wa = new DatabaseSync(":memory:");
  const theirs = "wa/spending-cities-and-counties/sao_revenue";
  wa.exec(`CREATE TABLE sources(id TEXT,publisher TEXT,title TEXT,url TEXT); CREATE TABLE measures(id TEXT,unit TEXT);
    CREATE TABLE figures(government_id TEXT,measure_id TEXT,category TEXT,period_type TEXT,period TEXT,value REAL,status TEXT,data_through TEXT);
    CREATE TABLE notes(government_id TEXT,measure_id TEXT,category TEXT,period TEXT,kind TEXT,note TEXT);
    INSERT INTO sources VALUES('wa/spending-cities-and-counties','Washington State Auditor''s Office','Reports','https://sao.wa.gov');
    INSERT INTO measures VALUES('${theirs}','usd')`);
  for (const [id, year, value, status] of table(auditor))
    wa.prepare("INSERT INTO figures VALUES(?,?,'','calendar_year',?,?,?,?)").run(
      ...[id, theirs, year, +value, status, year + "-12-31"],
    );
  return { DB_us: adapt(us), DB_wa: adapt(wa), lost: async () => new Set() };
}
const income = topics.find((t) => t.id === "money-in");
const env = databases();
const tell = async (id) => income.tell(await open(env, id));

test("the newest total wins, whoever counted it, and the answer says who and for which year", async () => {
  const a = await tell("wa/spokane");
  assert.equal(
    a.say,
    "It took in **$730 million** in 2024, by the count of the Washington State Auditor's Office.",
  );
  assert.match(
    a.line,
    /In 2023, 41% came from fees and charges and 23% from sales taxes, by the Census Bureau’s count\./,
  );
  // The state counts this tax itself, so its number stands in for the Census Bureau's.
  assert.match(a.line, /Spokane billed \$88\.7 million in property tax for 2025/);
  assert.doesNotMatch(a.line, /often wrong|\$99/);
});

test("the parts are from the newest year that is whole, and the answer names that year", async () => {
  // The Census Bureau filled in Redmond's 2023 itself, so its parts are no report of the city's.
  const a = await tell("wa/redmond");
  assert.equal(
    a.say,
    "It took in **$291 million** in 2024, by the count of the Washington State Auditor's Office.",
  );
  assert.match(
    a.line,
    /In 2021, 36% came from fees and charges and 24% from sales taxes, by the Census Bureau’s count\./,
  );
  assert.doesNotMatch(a.say + a.line, /2023/);
});

test("a property tax that another count contradicts takes the parts with it, and the total is only one count's", async () => {
  const a = await tell("il/chicago");
  assert.equal(a.say, "The Census Bureau’s count says it took in **$14.4 billion** in 2023.");
  assert.ok(a.line.startsWith("Another official count doesn’t fit the property tax in it."), a.line);
  assert.ok(a.line.includes("The Illinois Department of Revenue has $1.9 billion in 2023."), a.line);
  assert.doesNotMatch(a.line, /%/);
  assert.equal(a.draw, undefined);
});

test("a total that can't hold isn't told, and the answer says what we do know", async () => {
  const bridge = await tell("nj/old-bridge-township");
  assert.equal(bridge.say, "We can’t say what Old Bridge Township took in.");
  assert.equal(
    bridge.line,
    "In the Census Bureau’s count, the property tax for the county and the schools is in it, too. It spent about $87 million in 2023. Old Bridge Township budgeted $39.6 million in property tax for 2026, or $562 for each resident.",
  );
  const peru = await tell("in/peru");
  assert.equal(peru.say, "We can’t say what Peru took in.");
  assert.equal(
    peru.line,
    "The Census Bureau’s count doesn’t fit another official count. Indiana lets Peru raise up to $10 million in property tax for 2026.",
  );
  for (const a of [bridge, peru]) {
    assert.equal(a.draw, undefined);
    assert.doesNotMatch(JSON.stringify(a), /302646000|175085000|\$303 million|\$175 million/);
  }
});

test("where the only count of the property tax is wrong too often, the other parts stay and the answer says why it isn't there", async () => {
  // Property tax is the largest part in Boston's file, and the second in Raleigh's.
  const boston = await tell("ma/boston");
  assert.equal(
    boston.say,
    "It took in **$6.2 billion** in the year ending June 2024, by the Census Bureau’s count. Of that, 23% came from the state.",
  );
  const raleigh = await tell("nc/raleigh");
  assert.equal(
    raleigh.say,
    "It took in **$1.3 billion** in the year ending June 2024, by the Census Bureau’s count. Of that, 35% came from fees and charges and 12% from sales taxes.",
  );
  for (const [a, theirs] of [
    [boston, /52%|\$3\.2 billion/],
    [raleigh, /27%|\$360 million/],
  ]) {
    assert.ok(
      a.line.includes(
        "How much of it is property tax we can’t say, because the only count of that is often wrong.",
      ),
      a.line,
    );
    assert.doesNotMatch(a.say + a.line, theirs);
    assert.doesNotMatch(a.say + a.line, /\b(?:most|largest|biggest|mainly)\b/);
    assert.equal(a.draw, undefined, "bars without the property tax would look like the whole");
  }
});

test("a city whose file has no property tax hears nothing of one", async () => {
  const a = await tell("ok/edmond");
  assert.equal(
    a.say,
    "It took in **$374 million** in the year ending June 2024, by the Census Bureau’s count. Of that, 55% came from fees and charges and 29% from sales taxes.",
  );
  assert.doesNotMatch(a.line, /property tax/);
  assert.equal(a.draw, undefined);
});

test("a state's own count holds, so its property tax and its bars stay", async () => {
  const a = await tell("nh");
  assert.equal(
    a.say,
    "It took in **$10.1 billion** in the year ending June 2024, by the Census Bureau’s count. Of that, 32% came from the federal government and 14% from income tax.",
  );
  assert.ok(a.draw.rows.some((r) => r.name === "Property tax" && r.value === 410549000));
  assert.doesNotMatch(a.line ?? "", /often wrong/);
});
