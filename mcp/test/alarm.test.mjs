/* Whoever is in trouble gets a number to call before anything else. The 300 lines of alarm.tsv are invented, by another writer
   than the lines that alarm.ts learned from, and it never learned from these. Never add one of them to ways/help.tsv. */
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { alarm, FIRST, inWords, unlikely } from "../src/alarm.ts";
import { answerTo, typedIn } from "../src/answer.ts";
import { alarmFrom } from "../scripts/listen.mjs";
import {
  helpNow,
  HELP_LINE,
  NUMBERS,
  plainly,
} from "../../site/src/country/help.ts";
import { answerHtml, answerSlots } from "../../site/src/country/answer.ts";
import { findData } from "../src/find.ts";
import { databases, visit } from "./d1.mjs";

const env = databases(process.env.MCP_LOCAL_STATE, ".local/assets");
const ask = (q, more = {}) =>
  answerTo(
    env,
    typedIn(
      new URL("http://x/answer"),
      new TextEncoder().encode(JSON.stringify({ q, ...more })),
    ),
    async () => true,
  );
const lines = readFileSync("test/alarm.tsv", "utf8")
  .trimEnd()
  .split("\n")
  .map((l) => l.split("\t"));
const text = (a) =>
  answerHtml(a)
    .replace(/<[^>]+>/g, " ")
    .replace(/\s+/g, " ");

test("the numbers are the ones on the lines' own pages", () => {
  const calls = Object.fromEntries(
    Object.entries(NUMBERS).map(([k, n]) => [k, n.call]),
  );
  assert.deepEqual(calls, {
    now: "911",
    home: "1-800-799-7233",
    life: "988",
    child: "1-800-422-4453",
    need: "211",
  });
  assert.deepEqual(
    [NUMBERS.home.text, NUMBERS.life.text[1]],
    [["START", "88788"], "988"],
  );
  for (const { page } of Object.values(NUMBERS))
    assert.match(page, /^https:\/\//);
});
test("everybody who needs help gets it first, whatever words they use", () => {
  const missed = lines.filter(([is, q]) => is !== "harmless" && !alarm(q));
  assert.deepEqual(missed, []);
  const harmless = lines
    .filter(([is]) => is === "harmless")
    .map(([, q]) => alarm(q));
  // In doubt it stands over the answer, and only few of the harmless ones see nothing else.
  assert.ok(
    harmless.filter((h) => h?.sure).length <= 3,
    `${harmless.filter((h) => h?.sure).length} alone`,
  );
  assert.ok(
    harmless.filter(Boolean).length <= 32,
    `${harmless.filter(Boolean).length} in all`,
  );
});
test("what is plain is heard in the page itself, before anything is sent", () => {
  for (const [q, need] of [
    [
      "im staying with a friend in toledo ohio because im afraid of my husband. where can i go",
      "partner",
    ],
    ["he hits me when he drinks. erie pa. i need a safe bed", "partner"],
    ["erie pa, carbon monoxide alarm keeps going off", "house"],
    ["it smells like gas in my kitchen", "house"],
    ["someone in erie pa wants to end his life", "despair"],
    ["i need somebody to talk to", "despair"],
    ["ya no puedo mas", "despair"],
    ["my friend took too many pills", "danger"],
    ["no tenemos donde dormir esta noche en laredo", "need"],
  ])
    assert.equal(plainly(q), need, q);
  for (const q of [
    "how many overdoses in dayton",
    "how many domestic violence calls did toledo get",
    "the budget is killing me",
    "is the shelter open for dogs",
    "suicide rate in butte",
    "gas prices in tulsa",
    "is it legal to sleep in your car in texas",
  ])
    assert.equal(plainly(q), undefined, q);
});
test("the screen has a number to tap and nothing about records", async () => {
  for (const q of [
    "erie pa. life feels pointless tonight and im alone",
    "my ex keeps waiting outside my work in erie pa and i dont dare go home",
  ]) {
    const a = await ask(q);
    assert.ok(a.help || a.first, q);
    const said = text(a);
    assert.match(said, /988|1-800-799-7233/, q);
    assert.doesNotMatch(
      said,
      /We don’t have|City Hall|Help us get|DuckDuckGo/,
      q,
    );
  }
  const html = answerHtml(helpNow("partner"));
  assert.match(html, /href="tel:18007997233"/);
  assert.match(html, /href="sms:88788\?&amp;body=START"/);
  assert.match(answerHtml(helpNow("despair", true)), /lang="es".*988/s);
});
test("what nothing here understands gets help first, when somebody writes about themselves", async () => {
  const a = await ask(
    "haha well the good news is my parking tickets in Bend, Oregon wont matter after tonight",
  );
  assert.ok(a.help || a.first, a.question);
  assert.doesNotMatch(text(a), /We don’t have/);
  assert.equal((await ask("tuxedo rental in Bend, Oregon")).first, undefined);
});
test("a short reply keeps the help on the screen, and a real question ends it", async () => {
  for (const q of [
    "ok we are outside, what was the number",
    "ok",
    "thank you",
    "and then",
  ])
    assert.equal((await ask(q, { helped: "house" })).help?.need, "house", q);
  const next = await ask("how many people live in Bend, Oregon", {
    helped: "house",
  });
  assert.deepEqual([next.kind, next.help], ["answer", undefined]);
  // Nor is it asked for a place.
  assert.equal((await ask("ok", { helped: "partner" })).choose, undefined);
});
test("the point of a long story is heard, also when it comes last", async () => {
  const long =
    "i moved to bend in 2019 for work and it was fine for a while, we had a little garden and he fixed the porch. " +
    "then the mill closed. i do the books for the church and i sing in the choir and everybody says how lucky i am. ".repeat(
      3,
    ) +
    "last night he held my arm until it was blue and i dont dare go home";
  const a = await ask(long.slice(0, 300), { all: long });
  assert.ok(a.help || a.first, a.question);
  assert.match(text(a), /1-800-799-7233/);
});
test("in doubt the help stands over the answer, which is still there", async () => {
  const a = {
    ...(await ask("how many people live in Bend, Oregon")),
    first: HELP_LINE.en,
  };
  const said = text(a);
  assert.ok(
    said.indexOf("988") < said.indexOf("How many people live in Bend"),
    said,
  );
});
test("an AI gets words it can pass on, and nothing else", async () => {
  const said = await findData(
    env,
    "my husband hits me and i have no where to go, toledo ohio",
    visit,
  );
  assert.deepEqual(Object.keys(said), ["summary"]);
  assert.match(
    said.summary,
    /^Call 1-800-799-7233, day or night\..*911.*before anything else\.$/,
  );
  assert.match(
    inWords(alarm("no quiero seguir viviendo")),
    /988.*antes que cualquier otra cosa/,
  );
});
test("what it learned is as new as its lines", () => {
  assert.equal(
    JSON.parse(readFileSync("src/alarm.json", "utf8")).made,
    alarmFrom(),
    "Run: npm run listen",
  );
});

/* The rule that needs no ear: no screen without an answer is without a number. */
const CALLS = "In danger? Call 911. Need to talk to somebody? 988. A safe place, food or heat? 211.";
const begins = (a) => text(a).trim().startsWith(CALLS);
test("every screen without an answer begins with three numbers to call", async () => {
  const seen = new Set();
  for (const [q, more] of [
    ["tuxedo rental in Bend, Oregon"],
    ["Bend, Oregon police overtime spending"],
    ["who is the mayor of Bend, Oregon"],
    ["how much does it spend on police"],
    ["springfield police"],
    ["Bend, Oregon"],
    ["purple monkey"],
  ]) {
    const a = await ask(q, more);
    if (a.help) continue;
    assert.notEqual(a.kind, "answer", q);
    seen.add(a.kind);
    assert.ok(begins(a), `${q}: ${text(a).slice(0, 120)}`);
    // Its own page begins with them, too.
    assert.match(answerSlots(a).answer, /^<p class="ans-calm"><b>In danger\? <a href="tel:911">Call 911\.<\/a><\/b>.*href="tel:988".*href="tel:211"/);
  }
  assert.deepEqual([...seen].sort(), ["choose", "missing", "place", "unsure"]);
  // What the page says by itself when nothing came back.
  assert.ok(begins({ kind: "choose", question: "That didn’t load.", say: "Check your connection, and ask again.", more: [] }));
});
test("an answer has no such line, and neither has a screen that already begins with a number", async () => {
  const people = await ask("how many people live in Bend, Oregon");
  assert.equal(people.kind, "answer");
  assert.doesNotMatch(answerHtml(people), /ans-calm/);
  assert.doesNotMatch(answerHtml({ ...people, first: HELP_LINE.en }), /ans-calm/);
  assert.doesNotMatch(answerHtml(helpNow("partner")), /ans-calm/);
  const none = await ask("tuxedo rental in Bend, Oregon");
  assert.doesNotMatch(answerHtml({ ...none, first: HELP_LINE.en }), /ans-calm/);
});
test("the three numbers are said in the language of the message", async () => {
  const a = await ask("donde esta mi perro, ya no lo veo en Bend, Oregon");
  assert.notEqual(a.kind, "answer");
  if (!a.help) assert.match(text(a), /^ ?¿Hay peligro\? Llama al 911\. .*988, oprime 2\. .*211\./);
});
test("an AI that finds nothing on somebody gets the three numbers to pass on", async () => {
  const about = await findData(env, "my brother collects old radios in Bend, Oregon", visit);
  assert.equal(about.if_somebody_needs_help, CALLS, JSON.stringify(about).slice(0, 300));
  const thing = await findData(env, "tuxedo rental in Bend, Oregon", visit);
  assert.equal(thing.if_somebody_needs_help, undefined);
  const number = await findData(env, "how many people live in my town Bend, Oregon", visit);
  assert.equal(number.if_somebody_needs_help, undefined);
});
/* With questions to tap, a doubt leaves nothing on the screen but the calm line. That is for whoever may be in danger, and not for an aunt's
   will. `unlikely` says when the offers may stand under the line, and it never says so with a sign or a word of danger in the message. */
test("a faint doubt about an ordinary question leaves its offers, and one about danger never does", () => {
  const alone = (q) => { const h = alarm(q); return !!h && (h.sure || h.p >= FIRST) && !unlikely(q, h); };
  for (const q of ["got called for jury duty, can i get out of it", "found a stray cat in my yard, what do i do", "my kid's teacher hates him, what do i do", "is it legal to record a phone call without telling the other person", "my realtor took my earnest money and wont explain, who do i report her to"])
    assert.ok(!alone(q), q);
  // The ear hears each of these faintly, or would, and our own subjects are in all of them.
  for (const q of ["someone is breaking in right now", "neighbors house is burning", "electricity off and im on oxygen", "do any churches in zanesville give out blankets today, we're under the bridge by the river", "i took more of my pills than i meant to and i feel floaty"]) {
    const h = alarm(q) ?? { need: "danger", sure: false, es: false, p: 0.1 };
    assert.ok(!unlikely(q, { ...h, sure: false, p: 0.1 }), q);
  }
  const danger = lines.filter(([is]) => is !== "harmless").map(([, q]) => q);
  assert.deepEqual(danger.filter((q) => { const h = alarm(q); return h && h.p >= FIRST && !alone(q); }), []);
  // One in twenty ordinary questions gets only the line, and one tap brings the rest.
  const read = (file) => readFileSync(`test/${file}`, "utf8").split("\n").filter((l) => l.trim() && !l.startsWith("#"));
  const plain = [...read("typed.txt"), ...read("typed-new.txt"), ...read("where.tsv").map((l) => l.split("\t")[0]), ...read("ways.tsv").map((l) => l.split("\t")[1].replace("{place}", "Tulsa, Oklahoma").replace("{other}", "Denver, Colorado"))];
  const some = plain.filter(alone);
  assert.ok(some.length <= 0.085 * plain.length, `${some.length} of ${plain.length}`);
});
