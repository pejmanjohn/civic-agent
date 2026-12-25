import assert from "node:assert/strict";
import { test } from "node:test";
import { aboutLegislature } from "../src/legislature.ts";
import { connect } from "./client.mjs";

const { call } = await connect();
const find = (query) => call("find_data", { query });

test("which questions are about a state's legislature", () => {
  for (const yes of [
    "who is my state senator in Boise",
    "who represents Marfa in the Texas House",
    "Who is my state rep?",
    "state representatives for Peoria, IL",
    "Which party controls the Ohio Senate?",
    "who are the members of the Nebraska legislature",
    "Yonkers assemblymember",
    "how did my state senator vote on schools",
    "who is on the D.C. council",
  ])
    assert.ok(aboutLegislature(yes), yes);
  for (const no of [
    "who represents Medora in the U.S. House",
    "who are Ohio's senators",
    "who is my congressman in Peoria",
    "what did the legislature pass this year",
    "state house budget for schools",
    "who is running for state senate in Boise",
    "who is on the Boise city council",
    "How many people live in House, New Mexico?",
  ])
    assert.ok(!aboutLegislature(no), no);
});

test("one chamber, for a town that is split", async () => {
  const r = await find("who is my state senator in Spokane");
  assert.match(
    r.summary,
    /^Spokane is split between 2 districts of the Washington State Senate\. District 3, with 90% of its land: Ana Upper\. District 6, with 10%: Di Upper\./,
  );
  assert.match(r.summary, /Land isn’t people/);
  assert.equal(r.record, "officials");
  assert.equal(r.chambers.length, 1);
  assert.deepEqual(r.chambers[0].members[0], {
    name: "Ana Upper",
    seat: "District 3",
    party: "Democrat",
    share_of_land: "90%",
    term_ends: "2099-01-03",
    url: "https://example.org/member",
  });
});

test("both positions of a House district, and the empty one", async () => {
  const r = await find("Who represents Spokane in the Washington House?");
  assert.match(
    r.summary,
    /District 3, with 90% of its land: Bo Lower and Cy Lower\. District 6, with 10%: Ed Lower and an empty seat\./,
  );
  assert.doesNotMatch(r.summary, /Upper/);
});

test("a term that is over, and nobody here to follow", async () => {
  const r = await find("who is the state senator for Walla Walla");
  assert.match(
    r.summary,
    /^Walla Walla is in District 16 of the Washington State Senate\. New members started on December 1, 2026/,
  );
  assert.doesNotMatch(JSON.stringify(r), /Old Upper/);
});

test("a chamber that is only partly up to date doesn't count its parties", async () => {
  const r = await find("how many Republicans are in the Washington State Senate?");
  assert.match(
    r.summary,
    /^The Washington State Senate has 49 seats\. .*New members started on December 1, 2026, and the records here don’t have all of them yet\./,
  );
  assert.doesNotMatch(r.summary, /Republican/);
});

test("until the new members start, people sit for the older lines", async () => {
  const r = await find("state senator for Bellevue, WA");
  assert.match(
    r.summary,
    /^Ana Upper represents Bellevue in the Washington State Senate, for District 3\. Washington drew new districts\. They start on January 1, 2099/,
  );
});

test("a whole state, one district, and a member by name", async () => {
  const parties = await find("which party controls the Washington State House?");
  assert.match(
    parties.summary,
    /^The Washington House of Representatives has 98 seats: 3 Republicans, 1 Democrat and 1 empty\./,
  );
  const district = await find("who represents district 6 in the Washington state senate");
  assert.match(district.summary, /^District 6 of the Washington State Senate: Di Upper\./);
  const person = await find("Is Ed Lower a state representative in Washington?");
  assert.match(
    person.summary,
    /^Ed Lower sits in the Washington House of Representatives for District 6, Position 1\. Republican\./,
  );
});

test("a state whose roster isn't here gets the state's own finder, and no names", async () => {
  const r = await find("who is the state senator for Bend, Oregon");
  assert.equal(r.not_held, true);
  assert.match(r.summary, /^The records here don’t have the members of the Oregon legislature yet\./);
  assert.match(r.look_up.state_legislators, /^https:/);
  assert.match(r.help.paste, /^Show me what Oregon is missing on civic\.sh, starting with people in office\. Just look/);
});

test("no place, and a vote we don't hold", async () => {
  const r = await find("who is my state senator?");
  assert.ok(r.clarify);
  const vote = await find("how did Spokane's state senators vote on the budget");
  assert.match(
    vote.summary,
    /^The records here don’t have votes in the Washington legislature yet\. Don’t guess/,
  );
});

test("who represents a town: Congress first, then the state", async () => {
  const r = await find("who represents Spokane?");
  assert.match(r.summary, /In the state’s own legislature: Spokane is split/);
  assert.equal(r.state_legislature.chambers.length, 2);
  const place = await call("place", { place: "wa/spokane", record: "officials" });
  assert.match(place.summary, /In the state’s own legislature: Spokane is split/);
});
