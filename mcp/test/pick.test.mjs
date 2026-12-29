import assert from "node:assert/strict";
import { test } from "node:test";
import { back, world } from "./world.mjs";
import { selection } from "../src/pick.ts";
import { spot } from "../src/next.ts";
import { cardFile } from "../src/cards.ts";
import { FORMAT, GAPS, compose, filled, gapLine, homeFile, questions } from "../../site/src/country/home.ts";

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
    const loaded = { ...home, none: filled(none, g.record, g.id) };
    const after = compose(card, loaded, loaded, undefined, "2026-12-28").gaps;
    assert.deepEqual(all.filter((x) => !after.includes(x)), [g]);
    assert.deepEqual(filled(none, "another", g.id), none);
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
