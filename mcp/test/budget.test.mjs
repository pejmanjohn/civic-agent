/* "Budget" is what a place plans to spend, and "spent" is what it spent. The budgets here are made up, in the shapes of the real ones: a
   state's list of its towns, a city's own file, and a city that only has one fund. */
import assert from "node:assert/strict";
import { test } from "node:test";
import { answerAt, answerTo } from "../src/answer.ts";
import { asksBudget } from "../src/own-file.ts";
import { findData } from "../src/find.ts";
import { answerHtml } from "../../site/src/country/answer.ts";
import { databases, visit } from "./d1.mjs";
import { file } from "./state-file.mjs";

const list = "nj/budget/approved", own = "id/boise/budget/approved", fund = "id/boise/budget/general_fund", main = "or/bend/budget/general_fund";
const env = {
  ...databases(process.env.MCP_LOCAL_STATE, ".local/assets"),
  DB_nj: file(
    "nj/budget",
    [[list, "Budgeted spending", "usd", "Planned, not spent."]],
    [
      ["nj/hoboken", list, "", "FY2025", 195e6],
      ["nj/hoboken", list, "", "FY2026", 210e6],
      ["nj/hoboken", list, "Public safety (Police and fire)", "FY2026", 45e6],
      ["nj/hoboken", list, "Public works", "FY2026", 12e6],
    ],
  ),
  DB_id: file(
    "id/boise/budget",
    [
      [own, "Approved spending, all city funds", "usd", "All funds together."],
      [fund, "Approved General Fund spending, by department", "usd", "The main fund."],
    ],
    [
      ["id/boise", own, "", "FY2026", 949e6],
      ["id/boise", own, "", "FY2049", 12e8],
      ["id/boise", fund, "", "FY2049", 3e8],
      ["id/boise", fund, "Police", "FY2026", 101e6],
      ["id/boise", fund, "Police", "FY2049", 105e6],
    ],
  ),
  DB_or: file("or/bend/budget", [[main, "General Fund budget", "usd", "The main fund."]], [["or/bend", main, "", "FY2024", 2e8], ["or/bend", main, "", "FY2049", 3e8]]),
};
const ask = (q, box = "tap", more = {}) => answerTo({ ...env, BOX: box }, { q, ...more }, async () => true);
const first = async (q) => (await ask(q)).offers[0];

test("whoever says budget gets the place's own newest budget first, and its address opens exactly that", async () => {
  for (const q of ["Hoboken NJ budget", "how big is hoboken nj's budget", "whats in the hoboken nj budget", "hoboken nj approved budget", "budjet hoboken nj"]) {
    const o = await first(q);
    assert.deepEqual([o.question, o.link], ["How much does Hoboken plan to spend in 2026?", "/nj/hoboken/ask/budget"], q);
  }
  const a = await answerAt(env, "/nj/hoboken/ask/budget");
  assert.deepEqual([a.kind, a.question, a.say], ["answer", "How much does Hoboken plan to spend in 2026?", "**$210 million** in 2026, and $195 million in 2025."]);
  assert.equal(a.line, "The largest part is “Public safety”, with $45 million. Planned, not spent.");
  // A city's own file has the whole and one fund of it. The whole is what people mean.
  assert.deepEqual(await first("boise idaho budget"), { question: "How much does Boise plan to spend in 2049?", link: "/id/boise/ask/budget" });
  // With one fund alone, the question says so.
  assert.equal((await first("bend oregon budget")).question, "How much is Bend’s General Fund budget for 2049?");
});
test("the budget of one service is its own line, and the answers that go straight say the same", async () => {
  assert.deepEqual(await first("boise idaho police budget"), {
    question: "How much does Boise plan to spend on police in 2049?",
    link: "/id/boise/ask/budget-police",
  });
  // A year that they name brings its own number along.
  const dated = await first("boise idaho police budget 2026");
  assert.deepEqual([dated.question, dated.answer.say], ["How much does Boise plan to spend on police in 2026?", "**$101 million** in 2026."]);
  assert.equal((await first("boise idaho police budget next year")).link, "/id/boise/ask/budget-police");
  for (const box of ["careful", "free"]) {
    const a = await ask("boise idaho police budget", box);
    assert.deepEqual([a.kind, a.say, a.link], ["answer", "**$105 million** in 2049, and $101 million in 2026.", "/id/boise/ask/budget-police"]);
    assert.equal((await ask("hoboken nj budget", box)).link, "/nj/hoboken/ask/budget");
  }
});
test("whoever says spent gets what was spent, and never a plan", async () => {
  for (const q of ["how much did bend oregon spend", "bend oregon spending", "what did bend oregon spend in 2024"]) {
    // Its own file has a plan for 2024, and nobody has counted yet what was spent.
    const a = await ask(q);
    assert.equal(a.offers[0].question, "How much does Bend spend?", q);
    assert.ok(a.offers.every((o) => !/plan|budget/i.test(o.question)), q);
  }
  // Nobody has spent anything in a year that hasn't come.
  assert.match((await first("how much will boise idaho spend on police in 2049")).question, /plan to spend on police in 2049/);
});
test("without a budget of its own the spending comes, and the words say what it is and from when", async () => {
  const a = await ask("eugene oregon budget");
  assert.equal(a.instead, "We don’t have Eugene’s budget. We have what was spent in the year ending June 2022.");
  assert.equal(a.offers[0].question, "How much does Eugene spend?");
  assert.match(answerHtml(a), /We don’t have Eugene’s budget\./);
  const police = await ask("eugene oregon police budget");
  assert.match(police.instead, /^We don’t have what Eugene plans to spend on that\. We have what was spent in /);
  assert.equal(police.offers[0].link, "/or/eugene/ask/police");
  // Nothing about a budget is said to somebody who asks what was spent.
  assert.equal((await ask("eugene oregon spending")).instead, undefined);
  const page = await answerAt(env, "/or/eugene/ask/budget");
  assert.deepEqual([page.kind, page.say], ["missing", "We don’t have the approved budget of Eugene."]);
});
test("an agent gets the same budget, with the key that finds it again", async () => {
  const said = await findData(env, "hoboken nj budget", visit);
  assert.match(said.summary, /^\$210 million in 2026/);
  assert.equal(said.answer_page, "https://civic.sh/nj/hoboken/ask/budget");
  assert.equal(said.next.arguments.period, "FY2026");
});
test("a budget hotel and somebody's own budget are none of a town's", () => {
  for (const q of ["bend budget", "what does bend plan to spend", "bend spending plan", "bugdet for bend", "budgets"]) assert.ok(asksBudget(q), q);
  for (const q of ["budget hotels in bend", "bend on a budget", "my family budget in bend", "bend spending", "will they plan a spring party", "gadget store"]) assert.ok(!asksBudget(q), q);
});

/* An address for every answer. It holds a place and a subject, and never what somebody typed. */
const ADDRESS = /^\/[a-z]{2}(?:\/[a-z-]+)?(?:\/[a-z-]+)?\/ask\/[a-z-]+$/;
test("every answer has an address that gives back exactly the same", async () => {
  for (const q of [
    "hoboken nj budget", "boise idaho budget", "boise idaho police budget", "bend oregon budget", "how many people live in bend oregon", "bend oregon police spending", "eugene oregon budget",
  ]) {
    const a = await ask(q, "careful");
    assert.equal(a.kind, "answer", q);
    assert.match(a.link, ADDRESS, q);
    const again = await answerAt(env, a.link);
    assert.deepEqual([again?.question, again?.say, again?.as_of, again?.link], [a.question, a.say, a.as_of, a.link], q);
    // What gets passed on is this address, and not the page of the town.
    assert.match(answerHtml(a), new RegExp(`data-share="${a.link}"`), q);
  }
});
test("an address that we don't have opens nothing", async () => {
  assert.deepEqual([(await ask("hoboken nj budget 1987", "careful")).link, (await ask("bend oregon population 1987 zebra", "tap")).offers[0].link], ["/nj/hoboken/ask/budget", "/or/bend/ask/people"]);
  for (const path of ["/or/bend/ask/budget-zebra", "/or/bend/ask/budget-constructor", "/or/bend/ask/people/zebra", "/nj/hoboken/ask/budget/zebra"]) assert.equal(await answerAt(env, path), undefined, path);
});
test("after a budget a short question is about what the place spends", async () => {
  const a = await ask("is that a lot?", "careful", { last: "/or/eugene/ask/budget", place: "or/eugene" });
  assert.match(a.link, /^\/or\/eugene\/ask\/spending/);
});
test("how much a place spends in all is among the first two where its budget isn't here", async () => {
  for (const q of ["eugene oregon metro budget for this year", "eugene oregon budget", "budget for eugene oregon"]) {
    const { offers } = await ask(q);
    assert.ok(offers.slice(0, 2).some((o) => o.link === "/or/eugene/ask/spending"), `${q}: ${offers.map((o) => o.link)}`);
    // "Please" has the letters of the police, and changes nothing.
    for (const polite of [`${q} please`, `please ${q}, thanks`]) assert.deepEqual((await ask(polite)).offers, offers, polite);
  }
});
