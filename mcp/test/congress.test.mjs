import assert from "node:assert/strict";
import { test } from "node:test";
import { DatabaseSync } from "node:sqlite";
import { aboutCongress, congress } from "../src/congress.ts";
import { names } from "../src/lookup.ts";
import { connect } from "./client.mjs";

const raw = new DatabaseSync(":memory:");
raw.exec(`CREATE TABLE places(pk INTEGER PRIMARY KEY,id TEXT,name TEXT,kind TEXT,state TEXT,county TEXT,population INTEGER,active INTEGER);
CREATE TABLE name_index(term TEXT,id TEXT);CREATE TABLE sources(pk INTEGER PRIMARY KEY,id TEXT,retrieved TEXT);
CREATE TABLE measures(pk INTEGER PRIMARY KEY,id TEXT);
CREATE TABLE figures(place INTEGER,measure INTEGER,category TEXT,period TEXT,value REAL,through TEXT,doc TEXT);
CREATE TABLE entries(source INTEGER,id TEXT,place INTEGER,date TEXT,until TEXT,title TEXT,text TEXT,url TEXT,location TEXT);
CREATE TABLE votes(source INTEGER,entry TEXT,place INTEGER,seat TEXT,member TEXT,name TEXT,vote TEXT);
INSERT INTO sources VALUES(1,'us/officials-congress','2026-12-24'),(2,'us/laws-congress','2026-12-24');
INSERT INTO measures VALUES(1,'us/officials-house-districts/land')`);
const insert = (table, rows) => {
  for (const r of rows) raw.prepare(`INSERT INTO ${table} VALUES(${r.map(() => "?").join(",")})`).run(...r);
};
const places = [
  [1, "il", "Illinois", "state"],
  [2, "il/medora", "Medora", "city"],
  [3, "ut", "Utah", "state"],
  [4, "ut/salt-lake-city", "Salt Lake City", "city"],
  [5, "ok", "Oklahoma", "state"],
  [6, "ok/tulsa", "Tulsa", "city"],
  [7, "pr", "Puerto Rico", "state"],
  [8, "pr/ponce", "Ponce", "city"],
  [9, "in/medora", "Medora", "city"],
  [10, "in", "Indiana", "state"],
  [11, "ut/newtown", "Newtown", "city"],
  [12, "ut/salt-lake-county", "Salt Lake County", "county"],
];
insert(
  "places",
  places.map(([pk, id, name, kind]) => [
    pk,
    id,
    name,
    kind,
    id.slice(0, 2),
    id === "ut/newtown" ? "ut/salt-lake-county" : "",
    1000,
    1,
  ]),
);
insert(
  "name_index",
  places.flatMap(([, id, name, kind]) => [...names(id, name, kind)].map((term) => [term, id])),
);
const D = (n) => "Congressional District " + n;
const land = (place, now, later = now, redrawn = false) => [
  ...now.map(([d, v]) => [place, 1, D(d), "2025-27", v, "2027-01-03", "places-119"]),
  ...later.map(([d, v]) => [
    place,
    1,
    D(d),
    "2027-29",
    v,
    "2029-01-03",
    redrawn ? "blocks-120" : "places-119",
  ]),
];
insert("figures", [
  ...land(2, [
    [15, 3953],
    [13, 980516],
  ]),
  ...land(
    4,
    [
      [1, 33],
      [2, 67],
    ],
    [[3, 100]],
    true,
  ),
  ...land(6, [[1, 100]]),
  ...land(8, [[0, 9]]).map((r) => r.with(2, "Congressional District (at Large)")),
  ...land(12, [[1, 100]], [[1, 100]], true),
]);
const seats = [
  ["house-il-13", 1, "Nikki Budzinski", "B001315"],
  ["house-il-15", 1, "Mary E. Miller", "M001211"],
  ["senate-il-class-iii", 1, "Tammy Duckworth", "S386 D000622", "2023-01-03", "2029-01-03"],
  ["house-ut-01", 3, "Blake D. Moore", "M001213"],
  ["house-ut-02", 3, "Vacant", "Utah 2nd District", "2026-04-14"],
  ["house-ok-01", 5, "Mark Tedford", "T000493", "2026-11-30"],
  ["senate-ok-class-ii", 5, "Kevin Hern", "S442 H001082", "2026-11-30"],
  ["senate-ok-class-iii", 5, "James Lankford", "S378 L000575", "2023-01-03", "2029-01-03"],
  ["house-pr-00", 7, "Pablo Hernández", "H001103"],
  ["house-in-09", 10, "Max L. Miller", "M001222"],
];
insert(
  "entries",
  seats.map(([id, place, name, numbers, since = "2025-01-03", until = "2027-01-03"]) => [
    1,
    id,
    place,
    since,
    until,
    "A seat.",
    name,
    "https://clerk.house.gov/members/x",
    numbers,
  ]),
);
insert("entries", [
  [
    2,
    "119-21",
    99,
    "2025-07-04",
    "",
    "Became law: H.R. 1, One Big Beautiful Bill Act, a bill to provide for reconciliation",
    "Signed by the President on July 4, 2025.",
    "https://www.congress.gov/1",
    "",
  ],
  [
    2,
    "house-2025-190",
    99,
    "2025-07-03",
    "",
    "House: Accept the Senate's changes to H.R. 1, One Big Beautiful Bill Act, a bill to provide for reconciliation",
    "Passed, 218 yes to 214 no.",
    "https://clerk.house.gov/Votes/2025190",
    "",
  ],
  [
    2,
    "senate-2025-372",
    99,
    "2025-07-01",
    "",
    "Senate: Pass H.R. 1, One Big Beautiful Bill Act, a bill to provide for reconciliation",
    "Passed, 50 yes to 50 no.",
    "https://www.senate.gov/372",
    "",
  ],
  [
    2,
    "119-134",
    99,
    "2026-10-20",
    "",
    "Became law: H.R. 7831, License to Drill Act",
    "House: no recorded vote (voice vote, June 2, 2026). Senate: no recorded vote (unanimous consent, September 30, 2026). Nobody's vote is on record.",
    "https://www.congress.gov/2",
    "",
  ],
]);
insert("votes", [
  [2, "house-2025-190", 1, D(13), "B001315", "Nikki Budzinski", "no"],
  [2, "house-2025-190", 1, D(15), "M001211", "Mary E. Miller", "yes"],
  [2, "house-2025-190", 10, D(9), "M001222", "Max L. Miller", "present"],
  [2, "house-2025-190", 3, D(1), "M001213", "Blake D. Moore", "yes"],
  [2, "house-2025-190", 3, D(2), "X000001", "A. Former", "absent"],
  [2, "house-2025-190", 5, D(1), "H001082", "Kevin Hern", "yes"],
  [2, "senate-2025-372", 5, "Senate", "S378", "James Lankford", "no"],
  [2, "senate-2025-372", 5, "Senate", "S419", "Markwayne Mullin", "yes"],
]);
const db = {
  prepare: (sql) => ({
    bind: (...values) => ({
      all: async () => ({ results: raw.prepare(sql).all(...values) }),
      first: async () => raw.prepare(sql).get(...values) ?? null,
    }),
  }),
  batch: (all) => Promise.all(all.map((s) => s.all())),
};
const ask = (query, today = "2026-12-24") => congress(db, query, today);

test("a split town gives every district with its member, the largest part of its land first", async () => {
  const said = await ask("who represents Medora, Illinois in the U.S. House");
  assert.deepEqual(
    said.house.map((h) => [h.district, h.share_of_land, h.name]),
    [
      ["13th District", "99.6%", "Nikki Budzinski"],
      ["15th District", "0.4%", "Mary E. Miller"],
    ],
  );
  assert.match(said.summary, /Land isn't people/);
  assert.doesNotMatch(said.summary, /new districts/);
});
test("each member of a split town keeps their own vote, with the official link", async () => {
  const said = await ask("did Medora, Illinois's representative vote for the big beautiful bill");
  assert.match(
    said.summary,
    /Nikki Budzinski \(13th District, 99.6% of Medora's land\) voted no\. Mary E\. Miller \(15th District, 0.4%\) voted yes/,
  );
  assert.equal(said.votes.length, 1);
  assert.equal(said.votes[0].url, "https://clerk.house.gov/Votes/2025190");
});
test("a town whose district changes hears both, and the answer switches by itself on January 3", async () => {
  const query = "who represents Salt Lake City in Congress";
  const before = await ask(query, "2027-01-02");
  assert.deepEqual(
    before.house.map((h) => h.district),
    ["2nd District", "1st District"],
  );
  assert.match(
    before.summary,
    /Utah drew new districts\. From January 3, 2027, Salt Lake City is in the 3rd District/,
  );
  assert.equal(before.next_congress.from, "2027-01-03");
  const after = await ask(query, "2027-01-03");
  assert.deepEqual(after.house, [{ district: "3rd District" }]);
  assert.match(after.summary, /don't have its members yet/);
  assert.doesNotMatch(after.summary, /Moore|2nd District/);
});
test("a vote stays with the district the town was in that day", async () => {
  const said = await ask("how did Salt Lake City's representatives vote on H.R. 1", "2027-02-01");
  assert.deepEqual(
    said.votes[0].members.map((m) => [m.name, m.seat, m.vote]),
    [
      ["A. Former", "2nd District", "absent"],
      ["Blake D. Moore", "1st District", "yes"],
    ],
  );
});
test("a law without a recorded vote says so and puts no vote on anybody", async () => {
  const said = await ask("did the congressman for Tulsa, Oklahoma vote for the License to Drill Act");
  assert.match(said.summary, /House took no recorded vote on the License to Drill Act/);
  assert.match(said.summary, /Nobody's vote is on record/);
  assert.deepEqual(said.votes, []);
  assert.doesNotMatch(said.summary, /Tedford|voted (?:yes|no)\b/);
});
test("somebody who took office later isn't given the vote of the person before", async () => {
  const said = await ask("did Tulsa, Oklahoma's representative vote for the One Big Beautiful Bill Act");
  assert.deepEqual(said.votes[0].members, [
    {
      name: "Kevin Hern",
      seat: "1st District",
      vote: "yes",
      note: "Held the seat then. Mark Tedford took office on November 30, 2026.",
    },
  ]);
  const senate = await ask("how did Oklahoma's senators vote on the big beautiful bill");
  assert.deepEqual(
    senate.votes[0].members.map((m) => [m.name, m.vote]),
    [
      ["Markwayne Mullin", "yes"],
      ["James Lankford", "no"],
    ],
  );
});
test("a person is found by official number, in the chamber they sat in, and namesakes stay apart", async () => {
  const hern = await ask("how did Senator Hern vote on the big beautiful bill");
  assert.match(
    hern.summary,
    /Kevin Hern voted yes on the One Big Beautiful Bill Act \(H\.R\. 1\) in the House/,
  );
  const millers = await ask("how did Rep. Miller vote on the big beautiful bill");
  assert.deepEqual(
    millers.answers.map((a) => [a.member.name, a.votes[0].vote]).sort(),
    [
      ["Mary E. Miller", "yes"],
      ["Max L. Miller", "present"],
    ].sort(),
  );
});
test("an empty seat, a delegate and a new city get plain answers", async () => {
  assert.match(
    (await ask("who represents Salt Lake City in Congress")).summary,
    /2nd District, with 67% of its land: nobody \(the seat has been empty since April 14, 2026\)/,
  );
  assert.match(
    (await ask("did Ponce, Puerto Rico's representative vote for H.R. 1")).summary,
    /^Puerto Rico has no vote when the House passes a bill, and it has no senators\. /,
  );
  const city = await ask("who represents Newtown, Utah in Congress");
  assert.equal(city.house[0].name, "Blake D. Moore");
  assert.match(city.summary, /goes by its county/);
  // One word in common isn't the same bill, and a vote before these records isn't answered with newer ones.
  const save = await ask("how did Tulsa, Oklahoma's representative vote on the SAVE Act");
  assert.doesNotMatch(save.summary, /Save Our Seas/i);
  const old = await ask("how did Tulsa, Oklahoma's representative vote on the 2023 debt ceiling");
  assert.match(old.summary, /start in January 2025, so they don't have a vote from 2023/);
  assert.equal(old.votes.length, 0);
});
test("a bill we don't hold is never guessed, and two towns with one name are not mixed up", async () => {
  const said = await ask("did Tulsa, Oklahoma's congressman vote for the Clean Rivers Act");
  assert.equal(said.not_held, true);
  assert.deepEqual(said.votes, []);
  const which = await ask("who represents Medora in Congress");
  assert.deepEqual(which.alternatives.map((p) => p.id).sort(), ["il/medora", "in/medora"]);
  assert.equal(which.house, undefined);
});
test("other questions are left alone", async () => {
  for (const query of [
    "who is the mayor of Tulsa",
    "average house price in Tulsa",
    "who is the state senator for Tulsa",
    "how did the Tulsa city council vote on the budget",
    "how many people voted in the election for Congress in Tulsa",
  ]) {
    assert.equal(aboutCongress(query), false, query);
    assert.equal(await ask(query), undefined, query);
  }
});

const { call } = await connect();
test("the server answers both questions in one call each, and search and fetch agree", async () => {
  const who = await call("find_data", { query: "who represents Medora, Illinois in the U.S. House" });
  assert.deepEqual(
    who.house.map((h) => h.name),
    ["Nikki Budzinski", "Mary E. Miller"],
  );
  const query = "did Medora, Illinois's representative vote for the One Big Beautiful Bill Act";
  const vote = await call("find_data", { query });
  assert.deepEqual(
    vote.votes[0].members.map((m) => m.vote),
    ["no", "yes"],
  );
  const { results } = await call("search", { query });
  assert.equal(results[0].url, "https://clerk.house.gov/Votes/2025190");
  assert.equal(JSON.parse((await call("fetch", { id: results[0].id })).text).summary, vote.summary);
  const place = await call("place", { place: "il/medora", record: "officials" });
  assert.equal(place.congress.house[0].name, "Nikki Budzinski");
  const mayor = await call("find_data", { query: "who is the mayor of Medora, Illinois" });
  assert.equal(mayor.votes, undefined);
  assert.doesNotMatch(JSON.stringify(mayor.facts) + mayor.summary, /Budzinski/);
});
