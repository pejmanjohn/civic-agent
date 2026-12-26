/* What ten people asked the box, and what has to be true of each reply. Needs real data: see d1.mjs. */
import assert from "node:assert/strict";
import { test } from "node:test";
import { answerAt, answerTo } from "../src/answer.ts";
import { databases } from "./d1.mjs";

// What the box hears, with the switch on free. What it does with a word that is left over is at the end.
const held = databases();
const env = { ...held, BOX: "free" };
const ask = (q, more = {}) => answerTo(env, { q, ...more }, async () => true);
/** What we don't have: a heading that is the thing itself, one plain sentence, and somebody to ask. */
function dark(a, { heading, who, near }) {
  assert.equal(a.kind, "missing", a.question);
  assert.match(a.question, heading);
  assert.match(a.say, /^We don’t have [^.]*\.$/);
  assert.match(a.missing.who, who);
  assert.ok(!/https?:|Its site is|Not yet/.test([a.question, a.say, a.line, a.missing.who].join(" ")));
  // A number that nobody asked for is worse than none.
  if (near) assert.match(a.near.question, near);
  else assert.equal(a.near, undefined);
}

test("will the schools close", async () => {
  dark(await ask("is mesa public schools closing any schools next year"), {
    heading: /School closings in Mesa/,
    who: /Mesa Unified/,
    near: /gaining or losing students/,
  });
  // Combine is a town in Texas, and Hickory's schools are a district inside its county's.
  dark(await ask("is hickory public schools going to close or combine any schools"), {
    heading: /School closings in Hickory/,
    who: /^Hickory/,
    near: /Hickory .* gaining or losing students/,
  });
});
test("what teachers make", async () => {
  const a = await ask("how much do erie teachers make compared to millcreek");
  dark(a, { heading: /^Teacher pay in Erie/, who: /^The Erie City/ });
  assert.deepEqual(a.more, []);
  // What a whole department is paid is here, and says that it isn't one person's pay.
  const cops = await ask("how much do cops make in eugene oregon");
  assert.equal(cops.question, "What does Eugene pay its police?");
  assert.match(cops.line, /can’t say what one job pays/);
});
test("a part that is inside a number gets the number, and hears that first", async () => {
  const roads = await ask("how much does winneshiek county spend on gravel roads and bridges");
  assert.equal(roads.link, "/ia/winneshiek-county/ask/roads");
  assert.match(roads.instead, /one number here/);
  const rent = await ask("is rent in fresno going up or down and how much for a 1 bedroom");
  assert.equal(rent.link, "/ca/fresno/ask/rent");
  assert.match(rent.instead, /can’t say if it went up or down.* homes of every size/);
  const home = await ask("why are my property taxes so high on my rental house in saginaw", { state: "mi" });
  assert.equal(home.link, "/mi/saginaw/ask/property-tax-why");
  assert.match(home.instead, /^This is for homes that their owners live in\./);
});
test("what a place's own file has is never denied, and a part never gets the number for all of it", async () => {
  // A budget that was approved for next year is known. What Chicago will spend isn't.
  const boise = await ask("boise police budget 2027");
  assert.deepEqual([boise.kind, boise.place.id], ["answer", "id/boise"]);
  assert.match(boise.say, /\*\*\$105 million\*\* in 2027/);
  assert.match((await ask("chicago police budget 2027")).say, /nobody can say yet/);
  assert.match((await ask("washington state revenue forecast")).question, /revenue forecast in Washington/);
  assert.match((await ask("assessed value in Seattle")).question, /^Assessed value/);
  for (const [q, near] of [
    ["Tacoma utility revenue", /Where does Tacoma get its money/],
    ["Seattle homeless spending", /How many people are homeless/],
    ["mosquito control spending Monroe County, Florida", /health and hospitals/],
  ]) {
    const a = await ask(q);
    assert.equal(a.kind, "missing", q);
    assert.match(a.say, /^We don’t have exactly that\.$/);
    assert.match(a.near.question, near);
  }
  // Hawaii's island is no hamlet in Virginia, and not the whole country either.
  const island = await ask("Big Island population");
  assert.deepEqual([island.kind, island.place], ["choose", undefined]);
  assert.match(island.say, /could not match the full name/);
});
test("raised or not, when there is one year", async () => {
  // Whether they raised it was decided by somebody, and no number says it.
  const did = await ask("did cookeville raise property taxes this year and what is the money going to");
  assert.deepEqual([did.kind, did.say, did.word], ["missing", "We don’t have what was decided.", undefined]);
  // Wisconsin counts this tax itself. In Kansas only the Census Bureau does, and that count is wrong too often to be the answer.
  for (const [q, kind] of [
    ["how much has Eau Claire Wisconsin raised property taxes in the last 5 years", "answer"],
    ["how much has the city of salina raised property taxes in the last 5 years", "missing"],
  ]) {
    const a = await ask(q);
    assert.equal(a.kind, kind, q);
    assert.match(a.link, /\/ask\/property-tax$/);
    assert.match(a.instead, /^We can’t say if it went up or down/);
  }
});
test("who has it when we don't", async () => {
  dark(await ask("why dont they plow the streets in utica"), {
    heading: /plowing/,
    who: /^The City of Utica$/,
  });
  // Somebody has read Florida's law since then.
  const break_ = await ask(
    "How much is my property tax in Polk County going to go down with the new homestead amendment?",
    { state: "fl" },
  );
  assert.deepEqual([break_.kind, break_.place.id], ["answer", "fl/polk-county"]);
  assert.equal((await ask("who is the mayor of alsip il")).missing.who, "The Village of Alsip");
  // In many towns a company picks it up, so nobody is named.
  assert.equal((await ask("trash day in cherry hill nj")).missing.who, "");
  // A page only when somebody opened it.
  const vote = await ask("did texas vote for trump");
  assert.match(vote.missing.url, /sos\.texas\.gov/);
  assert.match(vote.missing.page, /results/);
});
test("a place's own file wins over what the country doesn't have", async () => {
  const murders = await ask("murders in seattle");
  assert.deepEqual([murders.kind, murders.question], ["answer", "How many murders were there in Seattle?"]);
  const vote = await ask("how did amherst ma vote on data centers");
  assert.equal(vote.kind, "answer");
  assert.match(vote.say, /1 to 12/);
});
test("something near isn't the answer", async () => {
  for (const q of [
    "who is the governor of ohio",
    "cost of living in boise",
    "how many homeless people in portland oregon",
    "how much does the mayor of seattle make",
    "who is the police chief in spokane",
    "hotel tax in austin",
    "drug deaths in king county washington",
  ])
    assert.equal((await ask(q)).kind, "missing", q);
});
test("a place that nobody lists, and what tells places apart", async () => {
  assert.match((await ask("hell michigan")).say, /^We don’t find/);
  const old = await ask("how old are people in the villages florida");
  assert.equal(old.place.id, "fl/sumter-county");
  assert.equal(old.instead, "The Villages has no city government. Sumter County runs most of it.");
  const typing = await ask("toledo", { typing: true });
  assert.equal(typing.place.id, "oh/toledo");
  assert.deepEqual(
    typing.choose.slice(0, 2).map((c) => c.id),
    ["oh/schools/toledo-city", "oh/lucas-county"],
  );
  assert.ok(typing.choose.every((c) => c.say));
  assert.equal(new Set(typing.choose.map((c) => c.name + c.say)).size, typing.choose.length);
});
test("the state somebody is in decides, and the others stay in reach", async () => {
  for (const q of ["trash day in springfield", "is there a farmers market in springfield"]) {
    const a = await ask(q, { state: "il" });
    assert.deepEqual([a.kind, a.place.id], ["missing", "il/springfield"], q);
    assert.ok(
      a.choose.some((c) => c.id === "mo/springfield"),
      q,
    );
  }
  // Without the state, it asks.
  assert.equal((await ask("trash day in springfield")).kind, "choose");
});
test("the largest cities stand beside each other, and an unfair comparison isn't an answer", async () => {
  const houston = await ask("how does houston compare on police spending");
  assert.equal(houston.kind, "answer");
  assert.equal(houston.draw.what, "Police spending, for each resident");
  assert.ok(houston.draw.rows.length > 2);
  assert.equal((await ask("police spending toledo vs dayton")).kind, "missing");
});
test("a name without a government, and what looks like one", async () => {
  const reston = await ask("does reston have a mayor");
  assert.deepEqual(
    [reston.place.id, reston.instead],
    ["va/fairfax-county", "Reston has no city government. Fairfax County runs it."],
  );
  assert.equal((await ask("who is the mayor of the woodlands")).place.id, "tx/montgomery-county");
  assert.match((await ask("schools in bethesda")).instead, /runs the schools in Bethesda/);
  // A base in Texas isn't Lakeland, Florida, and the Hamptons aren't in Virginia.
  assert.equal((await ask("jbsa lackland")).kind, "choose");
  assert.notEqual((await ask("hamptons ny beach permit")).place?.id, "va/hampton");
  // Dayton is the one in Ohio, and the other stays in reach.
  const dayton = await ask("overdose deaths in dayton");
  assert.equal(dayton.place.id, "oh/dayton");
  assert.ok(dayton.choose.some((c) => c.name === "Dayton, Nevada"));
});
test("whoever picks one of the places gets their own question answered there", async () => {
  for (const [q, place] of [
    ["crime in springfield", "or/springfield"],
    ["crime in columbia", "md/howard-county"],
    ["Rutland vt population 1975", "vt/rutland-town"],
    ["who fixes sidewalks 98901", "wa/union-gap"],
    ["trash pickup in Ohio", "oh/toledo"],
    ["taxes in Kailua Hawaii", "hi/hawaii-county"],
  ]) {
    assert.equal((await ask(q)).kind, "choose", q);
    const a = await ask(q, { place });
    assert.notEqual(a.kind, "choose", q);
    assert.equal(a.place.id, place, q);
  }
});
test("a question about schools never gets a town's fire trucks, and its link opens the same answer", async () => {
  // Michigan's own files name every amount with the word spending.
  assert.notEqual(
    (await ask("how much do schools in ionia county michigan spend per student")).kind,
    "answer",
  );
  for (const q of [
    "how many students in Kings County (Brooklyn), New York schools",
    "how many students in hickory nc schools",
  ]) {
    const a = await ask(q);
    assert.equal(a.kind, "answer", q);
    if (!a.link) continue;
    const same = await answerAt(env, a.link, async () => true);
    assert.deepEqual([same.question, same.say], [a.question, a.say], q);
  }
});
test("with the switch on careful, a word left over gives no number, and the right question is one tap away", async () => {
  for (const [q, link, more] of [
    ["how much do cops make in eugene oregon", "/or/eugene/ask/police-pay"],
    ["how much does winneshiek county spend on gravel roads and bridges", "/ia/winneshiek-county/ask/roads"],
    [
      "why are my property taxes so high on my rental house in saginaw",
      "/mi/saginaw/ask/property-tax-why",
      { state: "mi" },
    ],
    ["Seattle homeless spending", "/wa/king-county/ask/homeless"],
    ["mosquito control spending Monroe County, Florida", "/fl/monroe-county/ask/health"],
  ]) {
    const a = await answerTo({ ...held, BOX: "careful" }, { q, ...more }, async () => true);
    assert.equal(a.kind, "unsure", q);
    assert.ok(
      a.offers.some((o) => o.link === link),
      `${q}: ${a.offers.map((o) => o.link).join(" ")}`,
    );
  }
});
