import assert from "node:assert/strict";
import { test } from "node:test";
import { DatabaseSync } from "node:sqlite";
import { askCouncil, council, councilPlace, councilRecord, dayIn, placeInCouncil } from "../src/council.ts";
import { councilsOf, forPeople, voted } from "../src/council-answer.ts";
import { names } from "../src/lookup.ts";

process.env.TEST_ADDRESS = "10.8.0.1";
const { connect, url } = await import("./client.mjs");

const TODAY = "2026-12-24"; // A Thursday.
const wrap = (raw) => ({
  prepare: (sql) => {
    const bound = (args) => ({
      bind: (...more) => bound(more),
      all: async () => ({ results: raw.prepare(sql).all(...args) }),
      first: async (column) => {
        const row = raw.prepare(sql).get(...args);
        return row ? (column ? row[column] : row) : null;
      },
    });
    return bound([]);
  },
  batch: (all) => Promise.all(all.map((s) => s.all())),
});
const insert = (db, table, rows) => {
  for (const r of rows) db.prepare(`INSERT INTO ${table} VALUES(${r.map(() => "?").join(",")})`).run(...r);
};

const country = new DatabaseSync(":memory:");
country.exec(`CREATE TABLE places(pk INTEGER PRIMARY KEY,id TEXT,name TEXT,kind TEXT,state TEXT,county TEXT,population INTEGER,active INTEGER);
CREATE TABLE name_index(term TEXT,id TEXT);CREATE TABLE areas(term TEXT,id TEXT,name TEXT,people INTEGER,whole INTEGER);CREATE TABLE measures(pk INTEGER,id TEXT);
CREATE TABLE figures(place INTEGER,measure INTEGER,category TEXT)`);
const places = [
  ["wi", "Wisconsin", "state", 5900000],
  ["tn", "Tennessee", "state", 7000000],
  ["mo", "Missouri", "state", 6200000],
  ["il", "Illinois", "state", 12500000],
  ["wi/fairview", "Fairview", "city", 90000],
  ["tn/fairview", "Fairview", "city", 9500],
  ["wi/dane-county", "Dane County", "county", 570000],
  ["wi/springfield", "Springfield", "city", 3000],
  ["mo/springfield", "Springfield", "city", 169000],
  ["co", "Colorado", "state", 5900000],
  ["tx", "Texas", "state", 31000000],
  ["ks", "Kansas", "state", 2900000],
  ["co/denver", "Denver", "city", 716000],
  ["tx/denver-city", "Denver City", "city", 4500],
  ["mo/kansas-city", "Kansas City", "city", 508000],
  ["il/washington-park", "Washington Park", "city", 2500],
];
insert(
  country,
  "places",
  places.map(([id, name, kind, people], i) => [i + 1, id, name, kind, id.slice(0, 2), "", people, 1]),
);
insert(
  country,
  "name_index",
  places.flatMap(([id, name, kind]) => [...names(id, name, kind)].map((term) => [term, id])),
);

function state({ votes = true } = {}) {
  const db = new DatabaseSync(":memory:");
  db.exec(`CREATE TABLE sources(id TEXT,title TEXT,publisher TEXT,url TEXT,retrieved_at TEXT,covers TEXT);
  CREATE TABLE entries(source_id TEXT,id TEXT,government_id TEXT,record TEXT,date TEXT,until TEXT,title TEXT,text TEXT,status TEXT,url TEXT,doc TEXT,location TEXT)`);
  if (votes)
    db.exec(
      "CREATE TABLE votes(source_id TEXT,entry TEXT,government_id TEXT,seat TEXT,member TEXT,name TEXT,vote TEXT)",
    );
  return db;
}
const members = [
  [1, "Cora Ellis", "Council President", "2024-04-16", "2028-04-17"],
  [2, "Robert J. Bauman", "Alder, 4th District", "2024-04-16", "2028-04-17"],
  [3, "Dana Smith", "Alder, 2nd District", "2024-04-16", "2028-04-17"],
  [4, "Lee Smith", "Alder, 7th District", "2024-04-16", "2028-04-17"],
  [5, "Gary St. Vil", "Alder, 5th District", "2024-04-16", "2028-04-17"],
  [6, "Ana King", "Alder, 6th District", "2026-11-01", "2028-04-17"],
];
const meeting = (id, date, body, text, status) => [
  "wi/fairview/meetings",
  "meeting-" + id,
  "wi/fairview",
  "meetings",
  date,
  "",
  body,
  text,
  status,
  "https://fairview.example/meeting/" + id,
  "meetings",
  "meeting " + id,
];
const item = (id, on, date, title, text, status = "done", matter = id) => [
  "wi/fairview/laws",
  "item-" + id,
  "wi/fairview",
  "laws",
  date,
  "",
  title,
  text,
  status,
  "https://fairview.example/matter/" + matter,
  "items",
  `meeting ${on}, item ${id}`,
];
const arena = [
  [1, "Cora Ellis", "yes"],
  [2, "Robert J. Bauman", "no"],
  [3, "Dana Smith", "yes"],
  [4, "Lee Smith", "no"],
  [5, "Gary St. Vil", "absent"],
  [9, "Pat Former", "yes"],
];
function fairview(options) {
  const db = state(options);
  insert(
    db,
    "sources",
    ["officials", "meetings", "laws"].map((r) => [
      "wi/fairview/" + r,
      r,
      "City of Fairview",
      "https://fairview.example/calendar",
      TODAY,
      r === "officials" ? (options?.covers ?? "") : "",
    ]),
  );
  insert(
    db,
    "entries",
    members.map(([n, name, seat, since, until]) => [
      "wi/fairview/officials",
      "member-" + n,
      "wi/fairview",
      "officials",
      since,
      until,
      seat,
      name,
      "done",
      "https://fairview.example/calendar",
      "members",
      "person " + n,
    ]),
  );
  insert(db, "entries", [
    meeting(
      30,
      "2027-01-05",
      "Common Council",
      "9 am, Room 200. The agenda is out, with 14 items.",
      "planned",
    ),
    meeting(31, "2026-12-29", "Plan Commission", "1:30 pm, Room 301. The agenda is out.", "planned"),
    meeting(
      32,
      "2026-12-28",
      "Common Council",
      "9 am. The city says this meeting won't take place as planned.",
      "cancelled",
    ),
    // The copy is a day old: this one was still to come when it was made.
    meeting(
      33,
      "2026-12-23",
      "Common Council",
      "9 am, Room 200. The agenda is out, with 3 items.",
      "planned",
    ),
    meeting(
      29,
      "2026-12-15",
      "Common Council",
      "9 am, Room 200. The council voted 22 times. 3 votes were split.",
      "done",
    ),
    meeting(
      28,
      "2026-11-24",
      "Common Council",
      "9 am, Room 200. The council voted 9 times. One vote was split.",
      "done",
    ),
  ]);
  insert(db, "entries", [
    item(
      501,
      30,
      "2027-01-05",
      "Lease the old library to a museum",
      "On the agenda of the Common Council. Nothing is decided yet.",
      "planned",
    ),
    item(
      401,
      29,
      "2026-12-15",
      "Approve a term sheet for the lakefront arena",
      "Passed, 3 to 2. No: Robert J. Bauman, Lee Smith. Absent: Gary St. Vil.",
    ),
    item(
      402,
      29,
      "2026-12-15",
      "Rezone land on King Street for apartments",
      "Turned down, 4 to 1. No: Cora Ellis. Absent: Gary St. Vil.",
    ),
    item(
      403,
      29,
      "2026-12-15",
      "Charge for overnight parking",
      "Failed, 3 to 3. No: Cora Ellis, Dana Smith, Ana King.",
    ),
    item(404, 29, "2026-12-15", "Buy 12 electric buses", "Passed, 5 to 0. Absent: Gary St. Vil."),
    item(
      405,
      29,
      "2026-12-15",
      "Name a park after the river",
      "Passed. It was a voice vote, so nobody's vote was written down.",
    ),
    item(
      406,
      29,
      "2026-12-15",
      "Limit short-term rentals",
      "Passed a first vote, 4 to 2. It needs another one. No: Lee Smith, Ana King.",
    ),
    item(
      301,
      28,
      "2026-11-24",
      "Raise the wheel tax",
      "The council overrode the veto, 4 to 2. No: Cora Ellis, Dana Smith.",
    ),
    item(302, 28, "2026-11-24", "Repair Mill Bridge", "Passed, 6 to 0."),
    item(201, 20, "2026-10-13", "Repair Dale Bridge", "Passed, 6 to 0."),
  ]);
  if (options?.votes !== false)
    insert(
      db,
      "votes",
      arena.map(([n, name, vote]) => [
        "wi/fairview/laws",
        "item-401",
        "wi/fairview",
        "Alder",
        String(n),
        name,
        vote,
      ]),
    );
  return db;
}
const env = { DB_us: wrap(country), DB_wi: wrap(fairview()), DB_mo: wrap(state()), DB_tn: wrap(state()) };
const ask = async (query, today = TODAY) => {
  const said = await askCouncil(env, query, today);
  // Nothing half filled in, and no long dashes.
  assert.doesNotMatch(JSON.stringify(said ?? ""), /\$\{|undefined|NaN|\[object|[–—]/, query);
  return said;
};
const say = async (query, today) => (await ask(query, today))?.summary;

test("who sits on it comes with seats and terms, and the leader first", async () => {
  const said = await ask("Who is on the Fairview, Wisconsin city council?");
  assert.match(
    said.summary,
    /^The list of Fairview's council has 6 people: Cora Ellis \(Council President\), Dana Smith \(2nd District\), Robert J\. Bauman \(4th District\)/,
  );
  assert.match(said.summary, /All of their terms end on April 17, 2028\./);
  assert.match(said.summary, /https:\/\/fairview\.example\/calendar$/);
  assert.equal(said.members.length, 6);
  // It is known who the council's mayor is, or that the list has none. Never a member in the mayor's place.
  assert.match(await say("who is fairviews mayor, wisconsin"), /^We don't have the mayor of Fairview\./);
  // After the term on the list has ended, nobody is said to be in office.
  assert.match(
    await say("Who is on the Fairview, Wisconsin city council?", "2028-05-01"),
    /^All the terms on the list of Fairview's council ended by April 17, 2028, and we don't know yet who came after\.\nThe city's page/,
  );
});
test("absent isn't no, and yes, no and gone are told apart", async () => {
  const arena = "in Fairview, WI on the lakefront arena";
  assert.match(
    await say(`How did Alder Bauman vote ${arena}?`),
    /^December 15: .*arena\. Robert J\. Bauman voted no\. Passed, 3 to 2\./,
  );
  assert.match(await say(`how did cora ellis vote ${arena}`), /Cora Ellis voted yes\./);
  const absent = await say(`How did Alder St. Vil vote ${arena}?`);
  assert.match(absent, /Gary St\. Vil was absent and didn't vote\./);
  assert.doesNotMatch(absent, /St\. Vil voted/);
  // Somebody who has left, by their number in the votes.
  assert.match(await say(`How did Pat Former vote ${arena}?`), /Pat Former voted yes\./);
  // The term on the list is newer than the vote. A new term can also be a second one.
  assert.match(
    await say("How did Alder King vote on the Dale Bridge in Fairview, WI?"),
    /We can't say if Ana King was there\. Their term on the list started on November 1, 2026, after this vote\./,
  );
});
test("a vote with nobody against says the count, not a yes for each member", async () => {
  const buses = await say("How did Alder Bauman vote on the electric buses in Fairview, Wisconsin?");
  assert.match(
    buses,
    /The vote was 5 to 0, and Robert J\. Bauman isn't listed as absent, abstaining or stepping aside\./,
  );
  assert.doesNotMatch(buses, /Bauman voted yes/);
  assert.match(
    await say("Did Gary St. Vil vote for the electric buses in Fairview, Wisconsin?"),
    /Gary St\. Vil was absent and didn't vote\./,
  );
  assert.match(
    await say("How did Alder Bauman vote on naming the park in Fairview, Wisconsin?"),
    /voice vote, so nobody's vote was written down/,
  );
});
test("a yes to turn something down isn't a yes to it", async () => {
  const said = await say("Who voted against the King Street apartments in Fairview, Wisconsin?");
  assert.match(said, /The vote was on whether to turn it down\. Turned down, 4 to 1\./);
  // King Street isn't about Alder King.
  assert.doesNotMatch(said, /Ana King/);
});
test("ties, vetoes and first votes are told in the record's own words", async () => {
  assert.match(await say("Did the Fairview, WI council pass overnight parking?"), /Failed, 3 to 3\./);
  assert.match(
    await say("Did the Fairview, WI council pass the wheel tax?"),
    /The council overrode the veto, 4 to 2\./,
  );
  assert.match(
    await say("Did the Fairview, WI council approve short-term rentals?"),
    /Passed a first vote, 4 to 2\. It needs another one\./,
  );
  const ties = await say("What tie votes did the Fairview, WI council have?");
  assert.match(ties, /^We have one tie /);
  assert.doesNotMatch(ties, /arena/);
});
test("a question about the last meeting isn't answered with the next one", async () => {
  for (const query of [
    "what happened at the last Fairview, WI council meeting",
    "Fairview, WI council minutes December 15",
  ])
    assert.match(await say(query), /^Fairview's council voted 22 times on Tuesday, December 15\./, query);
  const down = await say("What did the Fairview, WI council turn down?");
  assert.match(down, /^We have two votes of Fairview's council that failed or turned something down/);
  assert.match(down, /King Street/);
  assert.doesNotMatch(down, /arena/);
});
test("two members with one last name are both named, never guessed", async () => {
  const both = await say("How did Alder Smith vote on the lakefront arena in Fairview, WI?");
  assert.match(both, /Dana Smith voted yes\./);
  assert.match(both, /Lee Smith voted no\./);
  const which = await ask("How does Alder Smith vote in Fairview, WI?");
  assert.match(
    which.clarify,
    /Dana Smith \(2nd District\) and Lee Smith \(7th District\)\. Which one do you mean\?/,
  );
  assert.match(
    await say("How did Lee Smith vote on the lakefront arena in Fairview, WI?"),
    /^December 15: .* Lee Smith voted no/,
  );
});
test("names and words that only look alike are kept apart", async () => {
  const db = fairview();
  insert(db, "entries", [
    item(601, 29, "2026-12-15", "Lower the streetcar fare", "Passed, 6 to 0."),
    item(602, 29, "2026-12-15", "Adopt the 2027 budget", "Passed, 6 to 0.", "done", 77),
    item(
      603,
      29,
      "2026-12-15",
      "Adopt the 2027 budget",
      "A motion to change it failed, 2 to 4. No: Cora Ellis, Dana Smith, Lee Smith, Ana King.",
      "done",
      77,
    ),
    item(
      604,
      29,
      "2026-12-15",
      "Sell the old depot",
      "Passed, 4 to 2. No: Vice Mayor Rowe-Diaz, Commissioner Hale.",
    ),
  ]);
  insert(db, "votes", [
    ["wi/fairview/laws", "item-604", "wi/fairview", "Member", "71", "Vice Mayor Rowe-Diaz", "no"],
    ["wi/fairview/laws", "item-604", "wi/fairview", "Member", "72", "Mayor Rowe", "yes"],
  ]);
  const said = async (query) =>
    (await council(wrap(db), { id: "wi/fairview", name: "Fairview", kind: "city" }, query, TODAY)).summary;
  // King Street isn't about the streetcar.
  assert.doesNotMatch(await said("How did Alder Bauman vote on the streetcar?"), /King Street/);
  // The budget itself, before what somebody wanted to change in it.
  assert.match(
    await said("Did the council pass the 2027 budget?"),
    /^December 15: Adopt the 2027 budget\. Passed, 6 to 0\./,
  );
  // Some cities write the office into the name.
  assert.match(
    await said("How did Commissioner Rowe-Diaz vote on the depot?"),
    /Vice Mayor Rowe-Diaz voted no\./,
  );
  assert.match(await said("How did Mayor Rowe vote on the depot?"), /Mayor Rowe voted yes\./);
  // A council can vote on an election or on somebody's salary.
  assert.match(await said("How did Alder Bauman vote on the special election?"), /^We don't have a vote/);
});
test("what is planned isn't decided, and a day that has passed isn't next", async () => {
  const library = await ask("Did the Fairview, Wisconsin council approve the old library lease?");
  assert.match(library.summary, /on the agenda for Tuesday, January 5\. Nothing is decided yet\./);
  assert.equal(library.decisions[0].status, "on an agenda, nothing decided");
  const next = await say("When is the next Fairview, Wisconsin council meeting?");
  assert.match(next, /^Fairview's council meets Tuesday, January 5, at 9 am\./);
  assert.match(next, /The city says the meeting on Monday, December 28 won't take place as planned\./);
  assert.doesNotMatch(next, /December 23/);
  assert.match(next, /Three votes were split at its last meeting, on December 15\./);
  assert.match(
    await say("What is on the agenda of the Fairview, Wisconsin council?"),
    /The agenda is out, with 14 items\.\nOn it, with nothing decided yet:\nLease the old library to a museum\.\nAnd 13 more/,
  );
  assert.match(
    await say("When does the Fairview, WI council meet next?", "2027-01-05"),
    /meets today, Tuesday, January 5, at 9 am/,
  );
  assert.match(
    await say("When does the Fairview, WI council meet next?", "2027-01-06"),
    /^No coming meeting of Fairview's council is on the city's calendar/,
  );
});
test("the days in a question are counted from today", async () => {
  const last = await ask("What did the Fairview, WI council vote on last week?");
  assert.match(
    last.summary,
    /^Fairview's council voted 22 times on Tuesday, December 15\. Three votes were split\./,
  );
  assert.ok(last.decisions.every((d) => d.date === "2026-12-15"));
  // Split votes come first, and everybody who said no is there.
  const [, first, second] = last.summary.split("\n");
  assert.match(first + second, /3 to 3/);
  assert.match(last.summary, /arena\. Passed, 3 to 2\. No: Robert J\. Bauman, Lee Smith\./);
  assert.ok(last.summary.indexOf("electric buses") > last.summary.indexOf("arena"));
  assert.match(
    await say("What did the Fairview, WI council vote on in November?"),
    /^Fairview's council voted 9 times on Tuesday, November 24\./,
  );
  assert.match(
    await say("Is there a council meeting tonight in Fairview, Wisconsin?"),
    /^Fairview's council has no meeting on the city's calendar today, Thursday, December 24\./,
  );
  assert.match(
    await say("What is happening at the Fairview, WI council next Tuesday?"),
    /no meeting on the city's calendar on Tuesday, December 29/,
  );
  const empty = await say("What did the Fairview, WI council vote on yesterday?");
  assert.doesNotMatch(empty, /^Fairview's council voted/);
  assert.match(
    empty,
    /The newest votes we have are from before that\. It voted 22 times on Tuesday, December 15\./,
  );
  // At eight in the evening in Wisconsin it is already tomorrow in London.
  assert.equal(dayIn("wi/fairview", new Date("2027-01-06T02:00:00Z")), "2027-01-05");
  assert.equal(dayIn("hi/honolulu", new Date("2027-01-06T09:00:00Z")), "2027-01-05");
});
test("another body's meeting is found by its name, and isn't the council's", async () => {
  assert.match(
    await say("When does the plan commission meet in Fairview, Wisconsin?"),
    /^Fairview's Plan Commission meets Tuesday, December 29, at 1:30 pm\./,
  );
  assert.match(
    await say("When does the library board meet in Fairview, Wisconsin?"),
    /^No coming meeting of that body/,
  );
});
test("what isn't in the copy is said, with the days it covers, and no name from the question", async () => {
  const none = await say("How did Alder Bauman vote on the zoo in Fairview, Wisconsin?");
  assert.match(
    none,
    /^We don't have a vote of Fairview's council on that\.\nWe have its votes from October 13 to December 15, 2026/,
  );
  const said = JSON.stringify(
    await ask("How did Alder Quentin Zebrowski vote on the lakefront arena in Fairview, Wisconsin?"),
  );
  assert.match(said, /Nobody by that name is on Fairview's council/);
  assert.doesNotMatch(said, /Zebrowski|Quentin/i);
  assert.doesNotMatch(
    JSON.stringify(await ask("What did Quentin Zebrowski ask the Fairview, Wisconsin council for?")),
    /Zebrowski/i,
  );
});
test("the place is the one that was meant", async () => {
  // The biggest Fairview is the only one with a council here, so the answer starts with which one it is.
  const assumed = await ask("Who is on the Fairview city council?");
  assert.match(assumed.summary, /^This is Fairview, Wisconsin\. Say if you mean another Fairview\./);
  assert.equal(assumed.assumed, "wi/fairview");
  // The other Fairview, and places with no council record, are for somebody else to answer.
  for (const query of [
    "Who is on the Fairview, Tennessee city council?",
    "Who is on the Springfield, Missouri city council?",
    "How did Alder Bauman vote on the arena in Springfield, Missouri?",
    "Who sits on the Dane County board?",
  ])
    assert.equal(await ask(query), undefined, query);
  // A place in the subject isn't the place whose council it is.
  assert.equal(
    (await ask("How did Alder Bauman vote on the Washington Park plan in Fairview, Wisconsin?")).place.id,
    "wi/fairview",
  );
});
test('the state in front of "city council" isn\'t a city', () => {
  assert.equal(
    placeInCouncil("Who is on the Tulsa, Oklahoma city council?"),
    "Who is on the Tulsa, Oklahoma council?",
  );
  assert.equal(
    placeInCouncil("who is on the wichita kansas city council"),
    "who is on the wichita kansas council",
  );
  for (const query of [
    "Who is on the Kansas City council?",
    "did Oklahoma City council meet",
    "New York City council votes",
  ])
    assert.equal(placeInCouncil(query), query);
});
test("questions about something else are left alone", async () => {
  for (const query of [
    "who won the Fairview, Wisconsin city council election",
    "how did Fairview, Wisconsin vote in 2024",
    "how much does Fairview, Wisconsin spend on its council",
    "when is the next school board meeting in Fairview, Wisconsin",
    "how many people live in Fairview, Wisconsin",
    "did Fairview, Wisconsin pass a school levy",
    "who is the state senator for Fairview, Wisconsin",
  ])
    assert.equal(await ask(query), undefined, query);
  assert.equal(councilRecord("How did Alder Hart vote on the arena in Tulsa?"), "laws");
  assert.equal(councilRecord("Who is on the Tulsa city council?"), "officials");
  assert.equal(councilRecord("What is on the city council agenda in Tulsa next week?"), "meetings");
  assert.equal(councilRecord("Who represents me on the Dane County commission?"), "officials");
  assert.equal(councilRecord("Las Vegas, NM council meetings"), "meetings");
  assert.equal(councilRecord("How did the Tulsa council vote on the special election?"), "laws");
  for (const query of [
    "Can the mayor change zoning alone?",
    "Council Bluffs police spending",
    "Who represents Council Bluffs in Congress?",
  ])
    assert.equal(councilRecord(query), undefined, query);
});
test("a state's database without the table of votes still answers, from the text", async () => {
  const old = { ...env, DB_wi: wrap(fairview({ votes: false })) };
  const said = (query) => askCouncil(old, query, TODAY).then((r) => r.summary);
  assert.match(
    await said("How did Alder Bauman vote on the lakefront arena in Fairview, WI?"),
    /Bauman voted no\./,
  );
  assert.match(
    await said("How did Alder St. Vil vote on the lakefront arena in Fairview, WI?"),
    /was absent/,
  );
  assert.doesNotMatch(
    await said("How did Cora Ellis vote on the lakefront arena in Fairview, WI?"),
    /Ellis voted/,
  );
});
test("a big council with long titles still fits on a screen", async () => {
  const db = fairview();
  insert(
    db,
    "entries",
    Array.from({ length: 60 }, (_, i) =>
      item(
        900 + i,
        29,
        "2026-12-15",
        `Amend chapter ${i} of the code about ${"many different things ".repeat(9)}`,
        `Passed, 40 to 9. No: ${"Somebody Longname, ".repeat(9).slice(0, -2)}.`,
      ),
    ),
  );
  insert(
    db,
    "entries",
    Array.from({ length: 44 }, (_, i) => [
      "wi/fairview/officials",
      "member-" + (100 + i),
      "wi/fairview",
      "officials",
      "2024-04-16",
      `202${7 + (i % 3)}-04-17`,
      `Alder, ${i + 8}th District`,
      `Firstname Lastname${i}`,
      "done",
      "",
      "members",
      "",
    ]),
  );
  const place = { id: "wi/fairview", name: "Fairview", kind: "city" };
  for (const query of [
    "What did the council vote on last week?",
    "What did the council split on?",
    "Who is on the council?",
    "Did the council amend the code?",
    "How does Alder Bauman vote?",
  ]) {
    const said = await council(wrap(db), place, query, TODAY);
    assert.ok(said.summary.length <= 1200, `${query} ${said.summary.length}`);
    assert.ok(JSON.stringify(said).length < 16000, query);
  }
});

test("terms printed as months last through the month without naming a day", async () => {
  const place = { id: "wi/fairview", name: "Fairview", kind: "city" }, db = fairview();
  db.exec("UPDATE entries SET until='2028-02' WHERE text='Dana Smith'");
  db.exec("UPDATE entries SET until='2028-02-12' WHERE text='Cora Ellis'");
  const who = (q, date) => council(wrap(db), place, q, date);
  const list = await who("Who is on the council?", TODAY);
  assert.match(list.summary, /February 12, 2028.*February 2028/s);
  const one = await who("Is Dana Smith on the council?", "2028-02-29");
  assert.match(one.summary, /until February 2028/);
  assert.equal(one.members[0].term_ends, "2028-02");
  assert.match(forPeople(one).line, /February 2028/);
  const past = await who("Is Dana Smith on the council?", "2028-03-01");
  assert.match(forPeople(past).say, /ended in February 2028/);
  assert.doesNotMatch(JSON.stringify(past), /February (?:0|1|29), 2028|2028-02-29/);
  assert.equal((await who("Who is on the council?", "2028-03-01")).ended.last, "2028-02");
});

test("when some terms on the list have ended, the ones that are left aren't called the council", async () => {
  const place = { id: "wi/fairview", name: "Fairview", kind: "city" }, db = fairview(), env = { DB_wi: wrap(db) };
  db.exec("UPDATE entries SET until='2026-12-31' WHERE text IN ('Dana Smith','Cora Ellis')");
  const who = (query, day) => council(wrap(db), place, query, day);
  const [before, after] = [await who("Who is on the council?", "2026-12-31"), await who("Who is on the council?", "2027-01-01")];
  assert.equal(before.ended, undefined);
  assert.match(forPeople(before).say, /^Fairview’s council has \*\*6 people\*\* on its list/);
  assert.deepEqual(after.ended, { terms: 2, last: "2026-12-31" });
  assert.match(after.summary, /^The records here know 4 of the 6 people on Fairview's council/);
  assert.match(after.summary, /Two more terms on it ended since, and we don't know yet who came after\./);
  const said = forPeople(after);
  assert.match(said.say, /^We know \*\*4 of the 6 people\*\* on Fairview’s council now/);
  assert.equal(said.cannot, "Two terms on its list ended by December 31, 2026. We don’t know yet who came after.");
  assert.doesNotMatch(JSON.stringify([said, after]), /Dana Smith|Cora Ellis/);
  // Somebody who is asked about by name hears that the term is over, and never that they sit there.
  const one = forPeople(await who("Is Dana Smith on the council?", "2027-01-01"));
  assert.equal(one.say, "Dana Smith’s term ended on December 31, 2026. We don’t know yet who came after.");
  assert.equal(one.word, undefined);
  const near = (await councilsOf(env, [place], "2027-01-01")).get(place.id);
  assert.deepEqual([near.names.length, near.ended], [4, 2]);
  assert.equal((await councilsOf(env, [place], "2026-12-31")).get(place.id).ended, undefined);
});

test("a list that names fewer people than there are seats is never called the council", async () => {
  const covers = "Everyone the City Council lists as a member today. It has 8 seats, and the list names 6 people.";
  const place = { id: "wi/fairview", name: "Fairview", kind: "city" };
  const said = await council(wrap(fairview({ covers })), place, "Who is on the council?", TODAY);
  assert.match(
    said.summary,
    /^The city's own list names 6 of the 8 members of Fairview's council: .*The other seats may be empty, or the list is behind\./s,
  );
  assert.equal(said.seats, 8);
  assert.equal((await council(wrap(fairview()), place, "Who is on the council?", TODAY)).seats, undefined);
});

test("a town that only puts out agendas has its board's own name", async () => {
  const db = fairview();
  db.exec("DELETE FROM entries WHERE record != 'meetings'; DELETE FROM entries WHERE status != 'planned'; UPDATE entries SET title='Select Board'");
  db.prepare("UPDATE sources SET covers=? WHERE id='wi/fairview/meetings'").run(
    "Every board's meetings for the next 60 days with an agenda on the town's own site, and the Select Board's last ones with their minutes.",
  );
  const place = { id: "wi/fairview", name: "Fairview", kind: "town" };
  const said = await council(wrap(db), place, "When does the board meet next?", TODAY);
  assert.equal(said.group, "Fairview's Select Board");
  assert.doesNotMatch(said.summary, /council/i);
});

test("where only agendas are read, nobody says which meeting is next or what is on a calendar", async () => {
  const db = fairview();
  db.exec("DELETE FROM sources WHERE id NOT LIKE '%/meetings'; DELETE FROM entries WHERE record != 'meetings'; DELETE FROM entries WHERE id NOT IN (SELECT id FROM entries WHERE status='planned' ORDER BY id LIMIT 2)");
  const [work, regular] = db.prepare("SELECT id FROM entries ORDER BY id").all().map((r) => r.id);
  const put = db.prepare("UPDATE entries SET date='2027-01-05',title='Board of Aldermen',text=?,url=? WHERE id=?");
  put.run("A work session. The agenda is out.", "https://x.gov/work", work);
  put.run("The agenda is out.", "https://x.gov/regular", regular);
  db.prepare("UPDATE sources SET covers=? WHERE id='wi/fairview/meetings'").run(
    "Every board's meetings for the next 60 days with an agenda on the city's own site, and the Board of Aldermen's last ones with their minutes.",
  );
  const place = { id: "wi/fairview", name: "Fairview", kind: "city" };
  const at = (today, q = "When does the board meet next?") => council(wrap(db), place, q, today);
  const coming = await at(TODAY);
  assert.match(coming.summary, /^Fairview's Board of Aldermen meets Tuesday, January 5\.\nThe agenda is out\. A sooner meeting may not have one yet\./);
  assert.equal(coming.link, "https://x.gov/regular", "of two on one day the regular meeting comes first");
  assert.equal(coming.meetings.length, 2);
  assert.ok(coming.meetings.every((m) => !m.room), "a work session isn't a room");
  const none = await at("2027-01-06");
  assert.match(none.summary, /^No agenda for a coming meeting of Fairview's Board of Aldermen is out as of /);
  for (const said of [coming, none, await at(TODAY, "Is there a board of aldermen meeting tonight?")]) assert.doesNotMatch(said.summary, /'s calendar/);
  db.exec("UPDATE entries SET date='2026-12-15',status='done',text=replace(text,'is out.','is out, with minutes beside it.')");
  const over = await at("2026-12-15", "Is there a board of aldermen meeting today?");
  assert.match(over.summary, /^An agenda of Fairview's Board of Aldermen is out for Tuesday, December 15\./);
  assert.doesNotMatch(over.summary, / met on|'s calendar/);
  db.exec("UPDATE entries SET date='2027-01-05',status='planned',text=replace(text,', with minutes beside it.','.')");
  db.prepare("DELETE FROM entries WHERE id=?").run(regular);
  assert.match((await at(TODAY)).summary, /January 5\.\nA work session\.\nThe agenda is out\./);
});

test("a vote on a motion never becomes the result of the thing itself", async () => {
  const db = fairview();
  const place = { id: "wi/fairview", name: "Fairview", kind: "city" };
  for (const [says, box] of [
    ["Passed, 4 to 3.", "**4 to 3**"],
    ["Put off to January 11, 4 to 3.", "**4 to 3** on whether to put it off"],
    [
      "A try to put it off failed, 3 to 4. It passed later in the meeting.",
      "**3 to 4** on whether to put it off. It passed later in the meeting.",
    ],
    ["Put on file without passing it, 4 to 3.", "**4 to 3** on whether to put it on file without passing it"],
    [
      'A motion "to delete Item 9 from the agenda" passed, 4 to 3.',
      "**4 to 3** on whether to delete Item 9 from the agenda",
    ],
    ["One appointment passed, 4 to 3.", "**4 to 3** on one of several things under that title"],
    [
      'The city wrote "approve", 4 to 3.',
      "**4 to 3** on a motion about it. We can’t say that the thing itself passed or failed",
    ],
    [
      "A motion about it passed, 4 to 3. The city's page has its words.",
      "**4 to 3** on a motion about it. We can’t say that the thing itself passed or failed",
    ],
  ]) {
    db.prepare("UPDATE entries SET text=? WHERE id='item-401'").run(says + " No: Ana King.");
    const { decisions, summary } = await council(wrap(db), place, "How did the council vote on the arena?", TODAY);
    assert.equal(voted(decisions.find((d) => d.id === "item-401")), box);
    if (!says.startsWith("Passed")) assert.match(summary, /The vote was on|a vote on a motion/);
  }
});

test("district 4 of a city is a seat on its council, when somebody there has it", async () => {
  const env = { DB_us: wrap(country), DB_wi: wrap(fairview()) };
  const seat = await askCouncil(env, "Who represents district 4 in Fairview, Wisconsin?", TODAY);
  assert.deepEqual(
    seat.members.map((m) => m.name),
    ["Robert J. Bauman"],
  );
  // Nobody has 99, so the question can be about Congress.
  assert.equal(await askCouncil(env, "Who represents district 99 in Fairview, Wisconsin?", TODAY), undefined);
  assert.equal(await askCouncil(env, "Who represents district 4 in Wisconsin?", TODAY), undefined);
});
test("Denver City Council is Denver's, and Kansas City Council is Kansas City's", async () => {
  const env = { DB_us: wrap(country) };
  for (const [query, id] of [
    ["When does the Denver City Council meet?", "co/denver"],
    ["who is on the kansas city council", "mo/kansas-city"],
    ["Denver City, Texas council meeting", "tx/denver-city"],
    ["When does the council meet?", undefined],
    ["Dane County board meeting", "wi/dane-county"],
  ])
    assert.equal(await councilPlace(env, query), id, query);
});

const { call } = await connect();

test("place preserves a month in the official entry and says it in words", async () => {
  const result = await call("place", { place: "wa/walla-walla", record: "officials", text: "Mara Quill" });
  const [row] = result.entries;
  assert.match(row.until, /^\d{4}-\d{2}$/);
  assert.match(row.term, /^until [A-Z][a-z]+ \d{4}$/);
  assert.equal(row.ended, undefined);
});
test("the server answers in one call, and says so when a council isn't here", async () => {
  const next = await call("find_data", { query: "When does the Walla Walla city council meet next?" });
  assert.match(
    next.summary,
    /^Walla Walla's council meets \w+day, .*, at 6:30 pm\. One vote was split at its last meeting/,
  );
  assert.equal(next.record, "meetings");
  const vote = await call("find_data", { query: "How did Mara Quill vote on the pool in Walla Walla?" });
  assert.match(vote.summary, /Mara Quill voted no\./);
  assert.match(vote.link, /^https:\/\/example\.org\//);
  for (const [query, record, say] of [
    [
      "Who is on the Tulsa, Oklahoma city council?",
      "officials",
      /^We don’t have the names of the people who hold office in Tulsa, Oklahoma\./,
    ],
    [
      "How did Councilor Hart vote on the arena in Tulsa, Oklahoma?",
      "laws",
      /^We don’t have votes in public meetings in Tulsa, Oklahoma\./,
    ],
    [
      "What is on the city council agenda in Tulsa, Oklahoma next week?",
      "meetings",
      /^We don’t have anything on public meetings in Tulsa, Oklahoma\./,
    ],
  ]) {
    const none = await call("find_data", { query });
    assert.equal(none.not_here, record, query);
    assert.match(none.summary, say);
    assert.doesNotMatch(none.summary, /Hart/);
  }
  const congress = await call("find_data", { query: "who represents Medora, Illinois in the U.S. House" });
  assert.equal(congress.house[0].name, "Nikki Budzinski");
});

test("the box gives the same answers with a picture to draw, each at an address of its own", async () => {
  let n = 0;
  const from = () => ({ "CF-Connecting-IP": "10.8.1." + ++n });
  const ask = async (q) =>
    (
      await fetch(new URL("/answer", url), {
        method: "POST",
        headers: { "Content-Type": "application/json", ...from() },
        body: JSON.stringify({ q }),
      })
    ).json();
  const next = await ask("When does the Walla Walla city council meet next?");
  assert.equal(next.kind, "answer");
  assert.match(next.word, /^[A-Z][a-z]+ \d+\.$/);
  assert.match(next.say, /^Walla Walla’s council meets at \*\*6:30 pm\*\*, City Hall\.$/);
  assert.equal(next.link, "/wa/walla-walla/ask/minutes");
  assert.deepEqual(
    [next.council.as, next.council.agenda, next.council.time, next.council.url],
    ["meeting", "not yet", "6:30 pm", "https://example.org/council/2"],
  );
  const vote = await ask("How did the Walla Walla city council vote on the pool?");
  assert.deepEqual(
    [vote.word, vote.say, vote.council.as, vote.council.yes, vote.council.no, vote.council.sides.no],
    ["Passed.", "Walla Walla’s council voted **6 to 1**.", "vote", 6, 1, ["Mara Quill"]],
  );
  // Nobody said which vote, so the answer begins with what it was on, and says who was against it once.
  const split = await ask("What did the Walla Walla city council split on?");
  assert.match(split.say, /^[A-Z][^*]+\. Passed, \*\*6 to 1\*\*\.$/);
  assert.equal(split.word, undefined);
  assert.match(
    split.line,
    /No: Mara Quill\. From the clerk.s notes\. The city.s own list says it failed, 3 to 4\.$/,
    "the link leads to a list that says the opposite",
  );
  assert.equal(split.council.named, true);
  const people = await ask("Who is on the Walla Walla city council?");
  assert.deepEqual([people.word, people.council.rows.length], ["Ona Reyes.", 2]);
  for (const a of [next, vote, people]) {
    assert.ok((a.line ?? "").length <= 150);
    const same = await fetch(new URL(a.link + ".json", url), { headers: from() }).then((r) => r.json());
    assert.deepEqual([same.say, same.council], [a.say, a.council], a.link);
  }
  const none = await ask("When does the Tulsa, Oklahoma city council meet?");
  assert.deepEqual([none.kind, none.missing.record, none.place.id], ["missing", "meetings", "ok/tulsa"]);
  assert.match(none.missing.ask, /^Help build civic\.sh\. Add meetings for Tulsa, Oklahoma\. Start here: https:/);
});
test("search and fetch know the council, and so does the page of the town", async () => {
  const { results } = await call("search", {
    query: "How did the Walla Walla city council vote on the pool?",
  });
  assert.equal(results[0].id, "council:/wa/walla-walla/ask/decisions/item-1");
  assert.match(results[0].answer, /^Passed\. Walla Walla’s council voted 6 to 1\./);
  const whole = await call("fetch", { id: results[0].id });
  assert.equal(whole.url, "https://civic.sh/wa/walla-walla/ask/decisions/item-1");
  assert.match(whole.text, /Mara Quill/);
  await call("fetch", { id: "council:/wa/walla-walla/ask/decisions/item-999" }, /Unknown answer/);
  await call("fetch", { id: "council:/../../etc/passwd" }, /Unknown answer/);
  const page = await fetch(new URL("/who/wa/walla-walla", url), {
    headers: { "CF-Connecting-IP": "10.8.2.1" },
  }).then((r) => r.text());
  assert.match(page, /Walla Walla’s council meets next on <b>\w+day, \w+ \d+<\/b>, at 6:30 pm\./);
  assert.match(page, /On it: Ona Reyes and Mara Quill\./);
});
