/* What ten people asked the box, and what has to be true of each reply. Needs real data: see d1.mjs. */
import assert from "node:assert/strict";
import { test } from "node:test";
import { answerTo } from "../src/answer.ts";
import { databases } from "./d1.mjs";

const env = databases();
const ask = (q, more = {}) => answerTo(env, { q, ...more }, async () => true);
/** What we don't have: a heading that is the thing itself, one plain sentence, and somebody to ask. */
function dark(a, { heading, who, near }) {
  assert.equal(a.kind, "missing", a.question);
  assert.match(a.question, heading);
  assert.match(a.say, /^We don’t have [^.]*\.$/);
  assert.match(a.missing.who, who);
  assert.ok(!/https?:|Its site is|Not yet/.test([a.question, a.say, a.line, a.missing.who].join(" ")));
  if (near) assert.match(a.near.question, near);
}

test("will the schools close", async () => {
  dark(await ask("is mesa public schools closing any schools next year"), {
    heading: /closing schools in Mesa/,
    who: /Mesa Unified/,
    near: /gaining or losing students/,
  });
  // Combine is a town in Texas, and Hickory's schools are a district inside its county's.
  dark(await ask("is hickory public schools going to close or combine any schools"), {
    heading: /closing schools in Hickory/,
    who: /^Hickory/,
    near: /Hickory .* gaining or losing students/,
  });
});
test("what teachers make", async () => {
  const a = await ask("how much do erie teachers make compared to millcreek");
  dark(a, { heading: /^Teacher pay in Erie/, who: /^The Erie City/, near: /spend on each student/ });
  assert.ok(
    a.more.slice(0, 4).every((m) => /student|school/i.test(m.question)),
    JSON.stringify(a.more),
  );
});
test("a part that is inside a number gets the number, and hears that first", async () => {
  const roads = await ask("how much does winneshiek county spend on gravel roads and bridges");
  assert.equal(roads.link, "/ia/winneshiek-county/ask/roads");
  assert.match(roads.instead, /one number here/);
  const rent = await ask("is rent in fresno going up or down and how much for a 1 bedroom");
  assert.equal(rent.link, "/ca/fresno/ask/rent");
  assert.match(rent.instead, /can’t say if it went up or down.* homes of every size/);
  const home = await ask("why are my property taxes so high on my rental house in saginaw");
  assert.equal(home.link, "/mi/saginaw/ask/property-tax-why");
  assert.match(home.instead, /^The records don’t say why\. This is for homes that their owners live in\./);
});
test("raised or not, when there is one year", async () => {
  for (const q of [
    "did cookeville raise property taxes this year and what is the money going to",
    "how much has the city of salina raised property taxes in the last 5 years",
  ]) {
    const a = await ask(q);
    assert.equal(a.kind, "answer", q);
    assert.match(a.link, /\/ask\/property-tax$/);
    assert.match(a.instead, /^We can’t say if it went up or down/);
  }
});
test("who has it when we don't", async () => {
  dark(await ask("why dont they plow the streets in utica"), {
    heading: /plowing/,
    who: /^The City of Utica$/,
    near: /spend on roads/,
  });
  dark(
    await ask(
      "How much is my property tax in Polk County going to go down with the new homestead amendment?",
    ),
    { heading: /^The rules for taxing homes in Polk County$/, who: /^Polk County$/, near: /homeowner/ },
  );
  assert.equal((await ask("who is the mayor of alsip il")).missing.who, "The Village of Alsip");
  assert.equal((await ask("trash day in cherry hill nj")).missing.who, "Cherry Hill Township");
  // A page only when somebody opened it.
  const vote = await ask("did texas vote for trump");
  assert.match(vote.missing.url, /sos\.texas\.gov/);
  assert.match(vote.missing.page, /results/);
});
test("a place's own file wins over what the country doesn't have", async () => {
  const murders = await ask("murders in seattle");
  assert.deepEqual([murders.kind, murders.question], ["answer", "Murder in Seattle"]);
  const vote = await ask("how did amherst ma vote on data centers");
  assert.equal(vote.kind, "answer");
  assert.match(vote.say, /1 to 12/);
});
test("something near isn't the answer", async () => {
  for (const q of [
    "who is the governor of ohio",
    "cost of living in boise",
    "how many homeless people in portland",
    "how much does the mayor of seattle make",
    "who is the police chief in spokane",
    "sales tax in austin",
    "drug deaths in king county washington",
  ])
    assert.equal((await ask(q)).kind, "missing", q);
});
test("a place that nobody lists, and what tells places apart", async () => {
  assert.match((await ask("hell michigan")).say, /^We don’t find/);
  const typing = await ask("toledo", { typing: true });
  assert.equal(typing.place.id, "oh/toledo");
  assert.deepEqual(
    typing.choose.slice(0, 2).map((c) => c.id),
    ["oh/schools/toledo-city", "oh/lucas-county"],
  );
  assert.ok(typing.choose.every((c) => c.say));
  assert.equal(new Set(typing.choose.map((c) => c.name + c.say)).size, typing.choose.length);
});
test("the largest cities stand beside each other, and an unfair comparison isn't an answer", async () => {
  const houston = await ask("how does houston compare on police spending");
  assert.equal(houston.kind, "answer");
  assert.equal(houston.draw.what, "Police spending, for each resident");
  assert.ok(houston.draw.rows.length > 2);
  assert.equal((await ask("police spending toledo vs dayton")).kind, "missing");
});
