import assert from "node:assert/strict";
import { test } from "node:test";
import { DatabaseSync } from "node:sqlite";
import { aboutCongress, congress } from "../src/congress.ts";
import { names } from "../src/lookup.ts";
import { connect } from "./client.mjs";

const raw = new DatabaseSync(":memory:");
raw.exec(`CREATE TABLE places(pk INTEGER PRIMARY KEY,id TEXT,name TEXT,kind TEXT,state TEXT,county TEXT,population INTEGER,active INTEGER);
CREATE TABLE name_index(term TEXT,id TEXT);CREATE TABLE areas(term TEXT,id TEXT,name TEXT,people INTEGER,whole INTEGER);CREATE TABLE sources(pk INTEGER PRIMARY KEY,id TEXT,retrieved TEXT,leaves_out TEXT);
CREATE TABLE measures(pk INTEGER PRIMARY KEY,id TEXT);
CREATE TABLE figures(place INTEGER,measure INTEGER,category TEXT,period TEXT,value REAL,through TEXT,doc TEXT);
CREATE TABLE entries(source INTEGER,id TEXT,place INTEGER,date TEXT,until TEXT,title TEXT,text TEXT,url TEXT,location TEXT);
CREATE TABLE votes(source INTEGER,entry TEXT,vote TEXT,members TEXT);
CREATE TABLE members(source INTEGER,member TEXT,period TEXT,name TEXT,place INTEGER,seat TEXT);
CREATE TABLE words(source INTEGER,bill TEXT,period TEXT,parts TEXT,words TEXT);
INSERT INTO sources VALUES(1,'us/officials-congress','2026-12-24',''),(2,'us/laws-congress','2026-12-24','Votes in committee.'),(3,'us/laws-congress-before','2026-12-24','');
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
  [13, "ut/tooele", "Tooele", "city"],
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
  ...land(13, [[2, 100]]),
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
const entry = (id, date, title, text, source = 2) => [
  source,
  id,
  99,
  date,
  "",
  title,
  text,
  "https://example.org/" + id,
  "",
];
insert("entries", [
  entry(
    "house-2025-102",
    "2025-04-10",
    "House: Pass H.R. 22, SAVE Act, the Safeguard American Voter Eligibility Act",
    "Passed, 220 yes to 208 no.",
  ),
  entry(
    "house-2026-30",
    "2026-02-02",
    "House: Pass H.R. 886, Save Our Seas 2.0 Amendments Act",
    "Passed, 326 yes to 73 no.",
  ),
  entry(
    "house-2025-175",
    "2025-06-24",
    "House: Set aside H.Res. 537, without a vote on it, impeaching Donald J. Trump, President of the United States",
    "Agreed to, 344 yes to 79 no. A yes vote was to end it there.",
  ),
  entry(
    "senate-2025-15",
    "2025-01-24",
    "Senate: Confirm Peter Hegseth, of Tennessee, to be Secretary of Defense",
    "Confirmed, 50 yes to 50 no. The Vice President broke the tie.",
  ),
  entry(
    "house-2025-281",
    "2025-09-19",
    "House: Pass H.R. 5371, Continuing Appropriations and Extensions Act, 2026",
    "Passed, 217 yes to 212 no.",
  ),
  entry(
    "house-2026-200",
    "2026-07-22",
    "House: Adopt the Issa amendment to H.R. 8800, to limit spending on tariffs",
    "Failed, 1 yes to 2 no.",
  ),
  entry(
    "house-2023-243",
    "2023-05-31",
    "House: Pass H.R. 3746, Fiscal Responsibility Act of 2023, to provide for a responsible increase to the debt ceiling",
    "Passed, 314 yes to 117 no.",
    3,
  ),
]);
insert("votes", [
  [2, "house-2025-190", "yes", "H001082 M001211 M001213"],
  [2, "house-2025-190", "no", "B001315"],
  [2, "house-2025-190", "present", "M001222"],
  [2, "house-2025-190", "absent", "X000001"],
  [2, "senate-2025-372", "yes", "S419"],
  [2, "senate-2025-372", "no", "S378"],
  [2, "house-2025-102", "yes", "H001082 M001211 M001213 M001222"],
  [2, "house-2025-102", "no", "B001315"],
  [2, "house-2026-30", "yes", "B001315 M001211"],
  [2, "house-2025-175", "yes", "M001211 M001213"],
  [2, "house-2025-175", "no", "B001315"],
  [2, "senate-2025-15", "yes", "S378 S419"],
  [2, "senate-2025-15", "no", "S386"],
  [2, "house-2025-281", "yes", "M001211"],
  [2, "house-2025-281", "absent", "B001315"],
  [2, "house-2026-200", "yes", "M001211"],
  [2, "house-2026-200", "no", "B001315 H001103"],
  [3, "house-2023-243", "yes", "M001213"],
  [3, "house-2023-243", "no", "M001211"],
]);
insert("members", [
  [2, "B001315", "2025-27", "Nikki Budzinski", 1, D(13)],
  [2, "M001211", "2025-27", "Mary E. Miller", 1, D(15)],
  [2, "M001222", "2025-27", "Max L. Miller", 10, D(9)],
  [2, "M001213", "2025-27", "Blake D. Moore", 3, D(1)],
  [2, "X000001", "2025-27", "A. Former", 3, D(2)],
  [2, "H001082", "2025-27", "Kevin Hern", 5, D(1)],
  [2, "H001103", "2025-27", "Pablo Hernández", 7, "Congressional District (at Large)"],
  [2, "S378", "2025-27", "James Lankford", 5, "Senate"],
  [2, "S419", "2025-27", "Markwayne Mullin", 5, "Senate"],
  [2, "S386", "2025-27", "Tammy Duckworth", 1, "Senate"],
  [3, "M001213", "2023-25", "Blake Moore", 3, D(1)],
  [3, "M001211", "2023-25", "Mary Miller", 1, D(15)],
]);
insert("words", [
  [
    2,
    "H.R. 5371",
    "2025-27",
    "Legislative Branch Appropriations Act, 2026; Hemp Fairness Act",
    "hemp continuing prevents shutdown",
  ],
  [2, "H.R. 22", "2025-27", "", "documentary proof citizenship"],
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
test("from January 3 on, a vote belongs to the people of the last Congress, and nobody is said to hold a seat now", async () => {
  const query = "how did Salt Lake City's representatives vote on H.R. 1";
  const [before, after] = [await ask(query, "2027-01-02"), await ask(query, "2027-01-03")];
  assert.equal(before.last_congress, undefined);
  assert.equal(after.last_congress, true);
  const cast = (x) => x.votes.map((v) => v.members.map((m) => [m.name, m.vote]));
  assert.deepEqual(cast(after), cast(before));
  assert.deepEqual(after.house, [{ district: "3rd District" }], "the seats of the new Congress, without names");
  assert.match(after.summary, /A new Congress began on January 3, 2027, and the records here don't have its members or votes yet\.$/);
  const lately = await ask("how did Tulsa, Oklahoma's representative vote lately", "2027-01-04");
  assert.match(lately.summary, /the people who represented Tulsa in the last Congress/);
  assert.doesNotMatch(lately.summary, /who represent /);
});
test("a seat that was empty in the last Congress isn't said to be empty now", async () => {
  const query = "how did Tooele, Utah's representative vote lately";
  assert.match((await ask(query)).summary, /^Nobody represents Tooele in the U\.S\. House now.* has been empty since April 14, 2026\./);
  const { summary } = await ask(query, "2027-01-04");
  assert.match(summary, /was empty from April 14, 2026 until the last Congress ended/);
  assert.doesNotMatch(summary, /Nobody represents|has been empty/);
  const vote = await ask("how did Salt Lake City's representatives vote on H.R. 1", "2027-01-04");
  assert.doesNotMatch(JSON.stringify(vote), /has been empty|Empty since/);
});
test("somebody's votes are still found after their term, with the day it ended", async () => {
  const query = "how did Nikki Budzinski vote on H.R. 1";
  const [before, after] = [await ask(query, "2027-01-02"), await ask(query, "2027-01-03")];
  assert.deepEqual(after.answers[0].votes, before.answers[0].votes);
  assert.equal(before.answers[0].term_ended, undefined);
  assert.equal(after.answers[0].term_ended, "2027-01-03");
  assert.match(after.answers[0].member.about, /^Until January 3, 2027: /);
  assert.doesNotMatch(before.answers[0].member.about, /^Until/);
  assert.match(after.summary, /That term ended on January 3, 2027\. The records here don't say who holds the seat now\.$/);
  // The other senator's term goes on, and nothing is said about it.
  assert.equal((await ask("how did James Lankford vote on H.R. 1", "2027-01-03")).answers[0].term_ended, undefined);
});
test("one senator stays, and the other seat is said to be new", async () => {
  const after = await ask("who represents Tulsa, Oklahoma in Congress", "2027-01-03");
  assert.match(after.summary, /James Lankford is one of Oklahoma's senators\. The other seat began a new term on January 3, 2027/);
  assert.doesNotMatch(JSON.stringify(after), /Hern|Tedford/);
});
test("a law without a recorded vote says so and puts no vote on anybody", async () => {
  const said = await ask("did the congressman for Tulsa, Oklahoma vote for the License to Drill Act");
  assert.match(said.summary, /House took no recorded vote that decided the License to Drill Act/);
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
      ["James Lankford", "no"],
      ["Markwayne Mullin", "yes"],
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
    /^Puerto Rico has no vote when the House passes a bill, only on amendments, and it has no senators\. Pablo Hernández speaks for it/,
  );
  const city = await ask("who represents Newtown, Utah in Congress");
  assert.equal(city.house[0].name, "Blake D. Moore");
  assert.match(city.summary, /goes by its county/);
});
test("a bill we don't hold is never guessed, and two towns with one name are not mixed up", async () => {
  const said = await ask("did Tulsa, Oklahoma's congressman vote for the Clean Rivers Act");
  assert.equal(said.not_held, true);
  assert.deepEqual(said.votes, []);
  const which = await ask("who represents Medora in Congress");
  assert.deepEqual(which.alternatives.map((p) => p.id).sort(), ["il/medora", "in/medora"]);
  assert.equal(which.house, undefined);
});
test("the SAVE Act isn't the Save Our Seas Act, whichever of them we hold", async () => {
  const said = await ask("did my congressman in Tulsa, Oklahoma vote for the SAVE Act");
  assert.equal(said.bill.bill, "H.R. 22");
  assert.equal(said.votes.length, 1);
  assert.match(said.summary, /the SAVE Act \(H\.R\. 22\), April 10, 2025: Kevin Hern/);
  raw.exec(
    "UPDATE entries SET title=replace(title,'H.R. 22, SAVE Act','H.R. 22, Other Act') WHERE id='house-2025-102'",
  );
  const without = await ask("did my congressman in Tulsa, Oklahoma vote for the SAVE Act");
  raw.exec("UPDATE entries SET title=replace(title,'Other Act','SAVE Act') WHERE id='house-2025-102'");
  assert.equal(without.not_held, true);
  assert.doesNotMatch(JSON.stringify(without), /Seas/);
  // A question that names no office asks about the people who represent the place.
  assert.equal((await ask("how did Tulsa vote on the SAVE Act")).votes[0].members[0].name, "Kevin Hern");
});
test("a yes to set aside an impeachment never reads as a yes to impeach", async () => {
  const said = await ask("how did Medora, Illinois's representatives vote on impeaching Trump");
  assert.match(
    said.summary,
    /House vote on setting aside, and so ending, the resolution impeaching Donald J\. Trump/,
  );
  assert.match(said.summary, /A yes vote was to end it there/);
});
test("a nominee is found by last name, with the senators of the day", async () => {
  const said = await ask("how did Oklahomas senators vote on confirming Pete Hegseth");
  assert.match(said.summary, /confirming Peter Hegseth, of Tennessee, to be Secretary of Defense/);
  assert.deepEqual(
    said.votes[0].members.map((m) => [m.name, m.vote]),
    [
      ["James Lankford", "yes"],
      ["Markwayne Mullin", "yes"],
    ],
  );
});
test("words from the official summary find a bill whose title doesn't have them", async () => {
  const said = await ask("how did Medora, Illinois's representative vote on the shutdown");
  assert.equal(said.bill.bill, "H.R. 5371");
  assert.match(said.summary, /Nikki Budzinski .* didn't vote\. Mary E\. Miller .* voted yes/);
});
test("an act inside a bigger bill is found by its own name, and the answer says it is only a part", async () => {
  const said = await ask("did Medora, Illinois's representative vote for the Hemp Fairness Act");
  assert.equal(said.bill.bill, "H.R. 5371");
  assert.match(
    said.summary,
    /^The Hemp Fairness Act is a part of the Continuing Appropriations and Extensions Act, 2026 \(H\.R\. 5371\), and nobody voted on it by itself/,
  );
});
test("lately gives the newest votes that decided something, and how many each person missed", async () => {
  const said = await ask("How has my representative voted lately? I live in Medora, Illinois");
  assert.deepEqual(
    said.votes.map((v) => v.date),
    ["2026-02-02", "2025-09-19", "2025-07-03", "2025-06-24", "2025-04-10", "2023-05-31"],
  );
  assert.deepEqual(said.missed, [
    { name: "Nikki Budzinski", missed: 1, of: 6 },
    { name: "Mary E. Miller", missed: 0, of: 6 },
  ]);
  assert.match(said.summary, /Nikki Budzinski missed 1 of the 6 votes here/);
  assert.doesNotMatch(said.summary, /Issa/);
});
test("a delegate's votes on amendments are shown, and only those", async () => {
  const said = await ask("how has Ponce, Puerto Rico's representative voted lately");
  assert.match(said.summary, /has no vote when the House passes a bill, only on amendments/);
  assert.deepEqual(
    said.votes.map((v) => [v.date, v.members[0].vote]),
    [["2026-07-22", "no"]],
  );
});
test("an older vote goes to the person, and says when we don't know the district of the day", async () => {
  const said = await ask("how did Salt Lake City's representative vote on the debt ceiling in 2023");
  assert.deepEqual(
    said.votes[0].members.map((m) => [m.name, m.vote]),
    [["Blake D. Moore", "yes"]],
  );
  assert.match(said.summary, /don't say which district this place was in before 2025, so this/);
});
test("a year before the first vote here gets no newer vote", async () => {
  raw.exec("UPDATE entries SET source=9 WHERE source=3; UPDATE sources SET id='gone' WHERE pk=3");
  for (const query of [
    "how did Salt Lake City's representative vote on the big beautiful bill in 2023",
    "how did Senator Lankford vote on the big beautiful bill in 2023",
    "how did Tulsa, Oklahoma's representative vote in 2023",
  ]) {
    const said = await ask(query);
    assert.match(said.summary, /start in January 2025, so they don't have a vote from 2023/, query);
    assert.equal(said.not_held, true, query);
    assert.deepEqual(said.votes, [], query);
  }
  // A bill's number isn't a year, and a bill we don't hold never brings back the newest votes.
  const numbered = await ask("how did Tulsa, Oklahoma's rep vote on H.R. 1944");
  assert.match(numbered.summary, /No vote here is on something called “H\.R\. 1944”/);
  assert.equal(numbered.not_held, true);
  assert.deepEqual(numbered.votes, []);
  raw.exec(
    "UPDATE entries SET source=3 WHERE source=9; UPDATE sources SET id='us/laws-congress-before' WHERE pk=3",
  );
});
test("a Senate vote that may only be missing is never called a vote that didn't happen", async () => {
  const query = "how did Oklahoma's senators vote on the SAVE Act";
  assert.match((await ask(query)).summary, /The Senate took no recorded vote that decided the SAVE Act/);
  raw.exec(
    "UPDATE sources SET leaves_out='Senate votes after number 248 of 2026, on September 28, except on laws. Votes in committee.' WHERE pk=2",
  );
  const gap = /Not here yet: Senate votes after number 248 of 2026, on September 28, except on laws\./;
  for (const [q, says] of [
    [query, /have no Senate vote that decided the SAVE Act/],
    ["did the Senate vote on the SAVE Act", /have no Senate vote that decided the SAVE Act/],
    ["how have Oklahoma's senators voted lately", /The newest votes here/],
    ["how has Senator Lankford voted lately", /missed 0 of the/],
    ["how did Oklahoma's senators vote on the Clean Rivers Act", /No vote here is on/],
  ]) {
    const said = (await ask(q)).summary;
    assert.match(said, says, q);
    assert.match(said, gap, q);
    assert.doesNotMatch(said, /Senate took no recorded vote/, q);
  }
  // The House's votes are all here, and a law's own text says how the Senate passed it.
  assert.doesNotMatch((await ask("how has Tulsa, Oklahoma's representative voted lately")).summary, gap);
  assert.match(
    (await ask("did Oklahoma's senators vote for the License to Drill Act")).summary,
    /The Senate took no recorded vote that decided the License to Drill Act/,
  );
  raw.exec("UPDATE sources SET leaves_out='Votes in committee.' WHERE pk=2");
});
test("who voted against names a short side, and a local question isn't about Congress", async () => {
  const said = await ask("who voted against the debt ceiling");
  assert.deepEqual(said.votes[0].voted_no, ["Mary Miller (IL)"]);
  assert.equal(await ask("who voted against the levy in Tulsa"), undefined);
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
  const doc = await call("fetch", { id: results[0].id });
  assert.equal(doc.url, results[0].url);
  assert.equal(JSON.parse(doc.text).summary, vote.summary);
  const place = await call("place", { place: "il/medora", record: "officials" });
  assert.equal(place.congress.house[0].name, "Nikki Budzinski");
  const mayor = await call("find_data", { query: "who is the mayor of Medora, Illinois" });
  assert.equal(mayor.votes, undefined);
  assert.doesNotMatch(JSON.stringify(mayor.facts) + mayor.summary, /Budzinski/);
});
