import { execFileSync } from "node:child_process";
import { inTime, onDay } from "../../site/src/country/gate.ts";
import { ends, townPage, townSlots } from "../../site/src/country/town.ts";
import { answerAt, answerTo } from "../src/answer.ts";
import { findData } from "../src/find.ts";
import { place } from "../src/place.ts";
import { databases, visit } from "./d1.mjs";
import assert from "node:assert/strict";
import { test } from "node:test";
import { back, world } from "./world.mjs";
import { selection } from "../src/pick.ts";
import { spot } from "../src/next.ts";
import { cardFile } from "../src/cards.ts";
import { FORMAT, GAPS, compose, picked, gapLine, homeFile, questions } from "../../site/src/country/home.ts";

const none = GAPS.flatMap(questions);
const home = { a: [], names: [], state: "Texas", none };
const page = { ...home, a: [["students", "100", "", "State"]], n: 1, none: none.join(" ") };
function local(t) {
  const w = world(), read = w.file;
  t.after(back);
  w.file = (path) => path === homeFile("tx/marfa") ? { v: FORMAT, by: [], places: { "tx/marfa": page } } : read(path);
  return w;
}
test("each selected question gets one hold and only the matching loaded record takes it off the page", async (t) => {
  const w = local(t);
  const card = w.file(cardFile("tx/marfa"))["tx/marfa"];
  const all = compose(card, home, home, undefined, "2026-12-28").gaps;
  const whole = await w.next("whole=1&for=tx/marfa");
  const buttons = whole.records.filter((i) => i.gap);
  assert.deepEqual(buttons.map((i) => i.gap), all.filter((g) => g.add).map((g) => g.id));
  assert.equal(new Set(whole.records.map((i) => i.id)).size, whole.records.length);
  assert.equal((await w.next("stop=1&token=" + whole.token)).stopped, whole.records.length);
  for (const g of GAPS) {
    if (g.counted) {
      assert.equal(g.add, undefined);
      assert.equal(g.pick, undefined);
      continue;
    }
    assert.ok(g.pick && g.add, g.id);
    const text = gapLine(g, "Marfa, Texas");
    const pick = /^Help build civic\.sh\. Add (.*) for Marfa, Texas\. Start here: https:\/\/civic\.sh\/start$/.exec(text)[1];
    const { records, token, say } = await w.next(new URLSearchParams({ whole: "1", for: "tx/marfa", pick }));
    assert.deepEqual(records?.map((r) => [r.id, r.gap]), [[buttons.find((i) => i.gap === g.id).id, g.id]], text + " " + say);
    assert.equal(records[0].button, g.pick);
    assert.equal(records[0].why, g.q("city"));
    assert.ok(records[0].notes.includes(g.find));
    assert.equal((await w.next("stop=1&token=" + token)).stopped, 1);
    const meta = { gap: g.id, headline: { asks: g.q("city"), answers: "A new answer." } };
    const loaded = { ...home, picks: picked(g.record, records[0].id, meta) };
    const after = compose(card, loaded, loaded, undefined, "2026-12-28").gaps;
    assert.deepEqual(all.filter((x) => !after.includes(x)), [g]);
    assert.deepEqual(picked("another", records[0].id, meta), []);
  }
});
test("a busy pick stays that pick, including after a crash, and unknown words never reserve a substitute", async (t) => {
  const w = local(t), q = "whole=1&for=tx/marfa&pick=police+response+times";
  const unknown = await w.next("whole=1&for=tx/marfa&pick=elephants");
  assert.deepEqual(unknown.records, []);
  assert.match(unknown.say, /Budget.*Police response times/);
  assert.equal(w.live.prepare("SELECT count(*) n FROM holds").get().n, 0);
  const first = await w.next(q);
  assert.deepEqual((await w.next(q)).busy, ["tx/marfa/results-police-conduct"]);
  assert.equal((await w.next(q + "&token=" + first.token)).token, first.token);
  const other = await w.next(q + "&also=1");
  assert.equal(other.records[0].gap, "police-conduct");
  assert.notEqual(other.token, first.token);
  assert.equal((await w.next("stop=1&token=" + first.token)).stopped, 1);
  assert.equal((await w.next("stop=1&token=" + other.token)).stopped, 1);
  assert.equal((await w.next("for=police+response+times+in+Marfa,+Texas")).take.gap, "police-conduct");
  assert.equal((await w.openAt("tx/marfa/results-police-conduct")).take, null);
});

test("a pasted Add sentence and a single question both stay on that question", async (t) => {
  const w = local(t);
  for (const suffix of ["", ". Start here: https://civic.sh/start"]) {
    const sentence = "Help build civic.sh. Add the budget for Marfa, Texas" + suffix;
    const answer = await w.next(new URLSearchParams({ for: sentence, look: "1" }));
    assert.equal(answer.take.gap, "budget");
  }
  const police = await w.next("look=1&for=police+response+times+in+Marfa,+Texas");
  assert.equal(police.take.gap, "police-conduct");
  assert.doesNotMatch(police.say ?? "", /1 record is missing/);
});

test("the permit page follows its question even when another service gets the base address", async (t) => {
  const w = local(t), place = await spot(w.env.DB_us, "tx/marfa");
  const page = "https://example.gov/permits";
  const known = async (id) => ["services", "results"].map((record) => ({
    id: id + "/" + record, place: id, record, kind: "load", where: record === "services" ? page : "https://example.gov/response", known: "opened", notes: "Previous lead.",
  }));
  const { items } = await selection(w.env, place, "", "2026-12-28", known);
  const permits = items.find((i) => i.gap === "permits");
  assert.equal(permits.where, page);
  assert.equal(permits.known, "opened");
  assert.match(permits.notes, /Previous lead/);
  const response = items.find((i) => i.gap === "police-conduct");
  assert.equal(response.where, "https://example.gov/response");
  for (const item of items.filter((i) => ["services", "results"].includes(i.record) && i !== permits && i !== response)) {
    assert.notEqual(item.where, page);
    assert.equal(item.known, "none");
    assert.doesNotMatch(item.notes, /Previous lead/);
  }
});

test("a category, an entry and a total each carry their own answer past a state's line, in the right room", () => {
  const cases = JSON.parse(execFileSync("python3", ["-B", "test/picked.py"], {
    input: JSON.stringify(GAPS.map((g) => [g.id, g.record])),
  }));
  assert.equal(cases.length, 2 * 3 * GAPS.length);
  for (const { card, source, record, gap, shape } of cases) {
    const g = GAPS.find((g) => g.id === gap);
    const name = [card.id, gap, shape].join(" ");
    assert.equal(card.squares[record].say.source, shape === "categories" ? card.state + "/" + record : source, name);
    const render = (headline) => townSlots({
      card, today: "2026-12-28", own: { ...home, a: page.a, picks: picked(record, source, { gap, headline }, shape) },
    }).town;
    const button = 'id="no-' + gap + '"';
    assert.ok(render().includes(button), name);
    const html = render({ asks: "What changed?", answers: "The price is $10 & tax." });
    assert.ok(!html.includes(button), name);
    if (gap === "school-closings") assert.ok(html.includes('id="no-decisions"'), name);
    const room = html.split('<section class="room1" data-room="' + g.room + '"')[1].split("</section>")[0];
    if (gap === "budget" && shape === "total") {
      assert.ok(room.includes('href="/' + source + '"><span class="q">Charge, 2026</span>'), name);
      assert.ok(!html.includes("What changed?"), name);
      continue;
    }
    assert.ok(room.includes('href="/' + source + '"><span class="q">What changed?</span> <span class="a">The price is $10 &amp; tax.</span>'), name);
    assert.equal(html.split("What changed?").length, 2, name);
  }
});

test("the question box, answer addresses and both MCP tools give the same linked headline", async () => {
  const env = databases(process.env.MCP_LOCAL_STATE, ".local/assets");
  const id = "wa/mercer-island", school = "wa/schools/mercer-island";
  const source = id + "/taxes", link = "https://civic.sh/" + source;
  const question = GAPS.find((g) => g.id === "utility-bill").q("city");
  const headline = { asks: "What does trash pickup cost?", answers: "A weekly cart costs $39.97 a month." };
  const own = { ...page, state: "Washington", s: school, picks: picked("taxes", source, { gap: "utility-bill", headline }) };
  const taught = { ...page, picks: picked("spending", school + "/spending", { gap: "teacher-pay", headline: { asks: "Starting pay?", answers: "$50,000." } }) };
  const fetch = env.ASSETS.fetch;
  env.ASSETS.fetch = async (url) => new URL(url).pathname.startsWith("/homes/") ?
    Response.json({ v: FORMAT, by: [], places: { [id]: own, [school]: taught } }) : fetch(url);
  const q = question + " in Mercer Island, Washington";
  for (const answer of [await answerAt(env, "/" + id + "/ask/utility-bill"),
    await answerTo(env, { q: question, place: id, here: true }, visit.analysis), await answerTo(env, { q }, visit.analysis)]) {
    assert.equal(answer.say, headline.answers);
    assert.equal(answer.source.page, link);
  }
  assert.equal((await findData(env, "wa/mercer-island water and trash rates", visit)).answer_page, link);
  const found = await findData(env, q, visit);
  assert.equal(found.summary, headline.answers);
  assert.equal(found.answer_page, link);
  const here = await place(env, { place: id, record: "taxes" }, visit);
  assert.deepEqual(here.headlines.map((p) => [p.answer, p.link]), [[headline.answers, link]]);
  const all = await place(env, { place: id }, visit);
  assert.equal(all.headlines[1].link, "https://civic.sh/" + school + "/spending");
  assert.equal((await answerAt(env, "/" + id + "/ask/teacher-pay")).say, "$50,000.");
  assert.notEqual((await answerAt(env, "/" + id + "/ask/water"))?.say, headline.answers);
  assert.notEqual((await answerTo(env, { q: "Water and trash rates for businesses in Mercer Island, Washington" }, visit.analysis)).say, headline.answers);

  // Questions about permits, elections and police can sound like somebody needs help.
  // The exact wording still gets its line. A call for help must keep priority.
  for (const g of GAPS) {
    own.picks = picked(g.record, id + "/" + g.record, { gap: g.id, headline: { asks: g.q("city"), answers: "Answer for " + g.id } });
    const q = g.q("city").replace("?", " in Mercer Island, Washington?");
    assert.equal((await answerTo(env, { q }, visit.analysis)).say, "Answer for " + g.id, q);
    assert.equal((await answerTo(env, { q: g.q("city"), here: true, place: id }, visit.analysis)).say, "Answer for " + g.id, g.id);
    assert.equal((await findData(env, q, visit)).summary, "Answer for " + g.id, q);
    if (g.id === "police-conduct") {
      const urgent = await answerTo(env, { q: "How fast do the police come? Someone is shooting at me", place: id }, visit.analysis);
      assert.equal(urgent.kind, "urgent");
    }
  }
});

test("the words a resident uses and the record's own question lead to the first offer", async () => {
  const env = { ...databases(process.env.MCP_LOCAL_STATE, ".local/assets"), BOX: "tap" };
  const id = "wa/mercer-island", school = "wa/schools/mercer-island";
  const cases = [
    [id, "taxes", "utility-bill", "What does trash pickup cost on Mercer Island?", "A weekly cart costs $39.97 a month.",
      ["water bill mercer island", "How much is garbage pickup in Mercer Island, WA?", "What does Mercer Island charge for trash?", "water rates"]],
    [school, "spending", "teacher-pay", "How much do Mercer Island's teachers earn?", "Teachers averaged $101,562.",
      ["teacher salaries in Mercer Island WA", "What do Mercer Island’s teachers make?", "How much does a teacher earn?"]],
    [id, "services", "permits", "How many homes got the go-ahead in Mercer Island?", "Ten.", ["building permits in Mercer Island"]],
  ];
  const places = { [id]: { ...page, s: school, picks: [] }, [school]: { ...page, picks: [] } };
  const fetch = env.ASSETS.fetch;
  env.ASSETS.fetch = async (url) => new URL(url).pathname.startsWith("/homes/") ?
    Response.json({ v: FORMAT, by: [], places }) : fetch(url);
  for (const [where, record, gap, asks, answers, others] of cases) {
    const source = where + "/" + record;
    places[where].picks.push(...picked(record, source, { gap, headline: { asks, answers } }));
    for (const q of [asks, ...others]) {
      const found = await findData(env, /mercer/i.test(q) ? q : id + " " + q, visit);
      assert.equal(found.summary, answers, q);
      assert.equal(found.answer_page, "https://civic.sh/" + source, q);
      for (const typing of [false, true]) {
        const box = await answerTo(env, { q, typing, here: true, place: id }, visit.analysis);
        assert.equal(box.offers?.[0]?.question, asks, q);
        assert.equal(box.offers[0].link, "/" + source, q);
        assert.equal(box.offers[0].answer.say, answers, q);
      }
    }
  }
  for (const q of ["water bill Seattle", "water bill in Mercer Island Texas", "2024 teacher salaries in Mercer Island",
    "Which day is trash pickup on Mercer Island?", "When is my water bill due in Mercer Island?",
    "Water and trash rates for businesses in Mercer Island", "teacher pay in Bellevue and Mercer Island"]) {
    const found = await findData(env, q, visit);
    const box = await answerTo(env, { q, here: true, place: id }, visit.analysis);
    for (const [, , , asks, answers] of cases) {
      assert.notEqual(found.summary, answers, q);
      assert.notEqual(box.offers?.[0]?.question, asks, q);
    }
  }
  places[school].picks = [];
  assert.notEqual((await findData(env, cases[1][3], visit)).summary, cases[1][4]);
});

test("a local headline stays in its room through the meeting day, then the original row returns", (t) => {
  const w = local(t), id = "tx/marfa", card = w.file(cardFile(id))[id];
  const paper = (record) => ({ id: record, record, href: "/" + id + "/" + record, when: "", question: "Old " + record, answer: "Original.", brought: true });
  const papers = ["officials", "meetings", "laws", "services"].map(paper);
  const today = "2026-12-28";
  const show = (record, asks, answers, gap) => picked(record, id + "/" + record, { retrieved: today, headline: { asks, answers }, gap }, "entry");
  const picks = [
    ...show("officials", "Who leads?", "Mayor <R> & deputy."),
    ...show("meetings", "Is the meeting on January 27, 2027?", "Canceled."),
    ...show("laws", "What passed?", "The budget passed on December 3, 2024."),
    ...picked("services", id + "/services", {}),
  ];
  const v = { card, today, own: { ...home, picks }, papers };
  const html = inTime(today, ends(v), (today) => townPage({ ...v, today }));
  for (const day of [today, "2027-01-27", "2027-01-28"]) {
    const page = onDay(html, day), past = day > "2027-01-27";
    assert.ok(page.includes('href="/tx/marfa/officials"><span class="q">Who leads?</span> <span class="a">Mayor &lt;R&gt; &amp; deputy.</span>'));
    assert.ok(page.includes("Old services"));
    assert.ok(page.includes("The budget passed on December 3, 2024."));
    assert.equal(page.includes("Canceled."), !past);
    assert.equal(page.includes("Old meetings"), past);
    assert.equal(page.split('href="/tx/marfa/meetings"><span class="q">').length, 2);
  }
  for (const gap of [undefined, "minutes"]) {
    v.own.picks = show("meetings", "When do they meet?", "Tuesday, January 12 at 2 pm.", gap);
    assert.ok(townPage({ ...v, today: "2027-01-12" }).includes("Tuesday, January 12"));
    assert.ok(townPage({ ...v, today: "2027-01-13" }).includes("Old meetings"));
    v.own.picks = show("meetings", "When did they last meet?", "Monday, December 21.", gap);
    assert.ok(townPage(v).includes("Old meetings"));
  }
});

test("only a person's dated entry gets a new opening without a gap", () => {
  const source = "tx/marfa/taxes", meta = { headline: { asks: "What changed?", answers: "A new answer." } };
  assert.deepEqual(picked("taxes", source, meta, "total"), []);
  assert.deepEqual(picked("taxes", source, meta), []);
  assert.deepEqual(picked("officials", "wa/seattle/officials", { ...meta, adapter: "legistar" }, "entry"), []);
  const picks = picked("taxes", source, meta, "entry");
  const card = { kind: "city", squares: {} };
  const rooms = (papers) => compose(card, { ...home, picks }, undefined, undefined, "2026-12-28", papers).rooms;
  const paper = { href: "/" + source, record: "taxes", brought: true, question: "One entry", answer: "A detail." };
  assert.equal(rooms([paper]).find((r) => r.b.id === "taxes").papers[0].answer, meta.headline.answers);
  assert.equal(rooms([]).flatMap((r) => r.papers).length, 0);
});
