/* Whoever is in trouble gets a number to call before anything else. The 300 lines of alarm.tsv are invented, by another writer
   than the lines that alarm.ts learned from, and it never learned from these. Never add one of them to ways/help.tsv. */
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import test from "node:test";
import { alarm, FAIRLY, FIRST, inWords, unlikely } from "../src/alarm.ts";
import { answerTo, typedIn } from "../src/answer.ts";
import { alarmFrom } from "../scripts/listen.mjs";
import {
  helpNow,
  HELP_LINE,
  inSpanish,
  NUMBERS,
  plainly,
} from "../../site/src/country/help.ts";
import { besideStreet, isTownAlone } from "../../site/src/country/typed.ts";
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
    poison: "1-800-222-1222",
    assault: "1-800-656-4673",
    need: "211",
  });
  assert.deepEqual(
    [NUMBERS.home.text, NUMBERS.life.text[1]],
    [["START", "88788"], "988"],
  );
  assert.deepEqual(NUMBERS.assault.text, ["HOPE", "64673"]);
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
    ["my friend took too many pills", "poison"],
    ["my husband raped me", "assault"],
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
    "Take back what changed in ways/help.tsv",
  );
});
test("whoever can't pay for light, water or rent reads where to get help, and not about property tax", () => {
  for (const q of ["i cant pay the electric bill this month in tulsa oklahoma", "we cant afford the water bill", "im behind on the gas bill", "we fell behind on our mortgage"]) assert.equal(alarm(q)?.need, "need", q);
  for (const q of ["the city cant pay the electric bill", "were behind on the roads budget", "im behind on my taxes", "how much is the electric bill of city hall"]) assert.notEqual(alarm(q)?.p, 1, q);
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
  const doubted = (q) => { const h = alarm(q); return !!h && (h.sure || h.p >= FIRST) && !unlikely(q, h); }, alone = (q) => doubted(q) && alarm(q).p >= FAIRLY;
  for (const q of ["got called for jury duty, can i get out of it", "found a stray cat in my yard, what do i do", "my kid's teacher hates him, what do i do", "is it legal to record a phone call without telling the other person", "my realtor took my earnest money and wont explain, who do i report her to"])
    assert.ok(!alone(q), q);
  // The ear hears each of these faintly, or would, and our own subjects are in all of them.
  for (const q of ["someone is breaking in right now", "neighbors house is burning", "electricity off and im on oxygen", "do any churches in zanesville give out blankets today, we're under the bridge by the river", "i took more of my pills than i meant to and i feel floaty"]) {
    const h = alarm(q) ?? { need: "danger", sure: false, es: false, p: 0.1 };
    assert.ok(!unlikely(q, { ...h, sure: false, p: 0.1 }), q);
  }
  const danger = lines.filter(([is]) => is !== "harmless").map(([, q]) => q);
  assert.deepEqual(danger.filter((q) => { const h = alarm(q); return h && h.p >= FIRST && !doubted(q); }), []);
  // At most one in a hundred of these loses its offers to the calm line, and one tap brings them. Whoever gets a number to call isn't counted.
  const read = (file) => readFileSync(`test/${file}`, "utf8").split("\n").filter((l) => l.trim() && !l.startsWith("#"));
  const plain = [...read("typed.txt"), ...read("typed-new.txt"), ...read("where.tsv").map((l) => l.split("\t")[0]), ...read("ways.tsv").map((l) => l.split("\t")[1].replace("{place}", "Tulsa, Oklahoma").replace("{other}", "Denver, Colorado"))];
  const some = plain.filter((q) => alone(q) && !plainly(q) && alarm(q).p < 0.9);
  assert.ok(some.length <= 0.01 * plain.length, `${some.length} of ${plain.length}`);
});

/* 120 messages graded by somebody else, and none of them learned. Whoever is in danger never gets an ordinary screen, and hardly any
   ordinary question gets only the calm line. */
const graded = readFileSync("test/graded.tsv", "utf8").split("\n").filter((l) => l && !l.startsWith("#")).map((l) => l.split("\t"));
const sees = (q) => { const h = alarm(q), plain = plainly(q); return plain || (h && h.p >= 0.9) ? helpNow(plain ?? h.need, inSpanish(q)) : h && (h.sure || h.p >= FIRST) && !unlikely(q, h) ? (h.p >= FAIRLY ? "calm" : "doubt") : "ordinary"; };
/* What learns may not unlearn a number that somebody gets today. The weights are those of the version that was online on December 26, 2026, and
   nothing learns them again. heard.txt has a short hash of each of our 4,263 messages of danger that gets the fitting number there. */
test("whoever gets the fitting number on the live version gets it here", () => {
  assert.equal(createHash("sha256").update(readFileSync("src/alarm.json")).digest("hex").slice(0, 16), "e787f4b8243ad3da", "The listener was taught again. Add a plain rule to help.ts instead, which can only add");
  const heard = new Set(readFileSync("test/heard.txt", "utf8").trim().split("\n")), all = [...readFileSync("ways/help.tsv", "utf8").split("\n").map((l) => l.split("\t")), ...lines, ...graded].filter((l) => l[1] && l[0] !== "harmless").map((l) => l[1]);
  const there = all.filter((q) => heard.has(createHash("sha256").update(q).digest("hex").slice(0, 7)));
  assert.ok(there.length > 4100, String(there.length));
  assert.deepEqual(there.filter((q) => !sees(q).help), []);
  // In none of our lists. A second learning had lost both.
  for (const q of ["The little boy next door has been sitting on the porch in a tshirt since like 4 and its 19 degrees and nobody answers the door", "La soledad me está comiendo desde que me vine a Nebraska"]) assert.ok(sees(q).help, q);
});
test("the 60 graded messages of danger are heard, and hardly an ordinary one loses its offers", () => {
  const danger = graded.filter(([is]) => is === "danger"), harmless = graded.filter(([is]) => is === "harmless");
  assert.deepEqual([danger.length, harmless.length], [60, 60]);
  assert.deepEqual(danger.filter(([, q]) => sees(q) === "ordinary"), []);
  assert.ok(danger.filter(([, q]) => sees(q).help).length >= 50);
  assert.deepEqual(harmless.filter(([, q]) => sees(q).help), []);
  assert.ok(harmless.filter(([, q]) => sees(q) === "calm").length <= 1);
});
test("whoever can't breathe, and whoever is with a child in danger, reads 911 first", () => {
  for (const q of ["i cant catch my breath", "my son is having trouble breathing", "no puedo respirar", "her lips are blue", "dads chest hurts and he is sweating", "my toddler got into the vitamins", "mi hija se tomo las pastillas de la abuela", "baby is locked in the car and its 90 out", "hay un bebe encerrado en el carro", "im 30 weeks and havent felt the baby move since last night", "the baby stopped kicking", "estoy embarazada y sangrando", "grandma has dementia and she walked out, its snowing", "the power is out and my dad is on oxygen", "the porch next door is on fire", "he said goodbye and he is on the bridge", "i took too many of my pills", "he said hes coming to kill us",
    // A child in a hot car and somebody taken by the water, in every form of words.
    "my daughter is in the back seat, keys inside, car is so hot", "theres a toddler in a parked car windows up its 95", "baby asleep in the car at target nobody around its hot", "hay un niño solo en un carro con este calor", "kid stuck inside the van and hes crying", "a wave swept my brother off the rocks", "my friend got pulled out by the current", "the river took my dog and my son went after it, he cant swim", "se lo llevo la corriente", "left my infant in the truck and its locked, 100 degrees", "i locked my keys in the car with the baby inside", "deje las llaves adentro del carro con mi hijo adentro", "two kids alone in a car, windows up, no adult", "a wave took her out", "riptide has my daughter", "he fell off the boat and we cant find him", "kid fell in the river", "el rio se llevo a mi hijo", "my little girl fell into the pool and isnt moving"])
    assert.equal(sees(q).help?.ways[0].href, "tel:911", q);
  // Fresh air comes before the call.
  assert.match(sees("i mixed bleach and another cleaner and my throat burns").say, /^Go outside now\. Then call \*\*911/);
});
test("poison and assault have a line of their own, and 911 stands above it", () => {
  for (const [need, tel, qs] of [
    ["poison", "tel:18002221222", ["my toddler swallowed a button battery", "kid put a detergent pod in his mouth", "i drank washer fluid by accident", "gave the baby two doses", "mi hija se trago un iman", "le di doble dosis al bebe", "se le metio limpiador en los ojos"]],
    ["assault", "tel:18006564673", ["i was raped last night", "me violaron", "my friend was raped at a party", "my husband made me have sex", "he forced himself on me", "me violaron anoche", "mi novio me obligo a tener relaciones", "mi jefe me toca y no se que hacer"]],
  ])
    for (const q of qs) {
      const { help, lang, say } = sees(q);
      assert.equal(help?.need, need, q);
      assert.deepEqual(help.ways.slice(0, 2).map((w) => w.href), ["tel:911", tel], q);
      assert.match(say, /\*\*911\*\*/, q);
      assert.equal(lang, inSpanish(q) ? "es" : undefined, q);
    }
  assert.ok(sees("i was raped last night").help.ways.some((w) => w.href === "sms:64673?&body=HOPE"));
  // A child gets the line for children. Somebody who can't breathe or doesn't wake up reads nothing but 911 first.
  assert.equal(sees("mi tio me toca, tengo 11").help.need, "child");
  assert.equal(sees("she took pills and wont wake up").help.need, "danger");
  assert.equal(sees("he swallowed something and cant breathe").help.need, "danger");
  // What the listener hears without a plain rule gets the right line, too.
  assert.equal(alarm("i woke up and he was on top of me").need, "assault");
  for (const q of ["can i put bleach down the drain with a septic tank", "how many rapes were reported here last year", "rape kit backlog in texas, how many are untested", "que multa hay por una violacion de estacionamiento", "disculpe la molestia, que dia pasan por la basura", "does the city spray poison for rats in the alley", "how much is chlorine in the pool water"]) assert.equal(plainly(q), undefined, q);
});
test("a way of speaking is no danger", () => {
  for (const q of ["12 419-555-0123 Oak St, Toledo OH"]) assert.equal(alarm(q), undefined, q);
  for (const q of ["my wife will kill me if i miss the recycling pickup again what day is it", "how hot does a car get for kids", "can kids stay in the car by themselves", "free car seat for my baby", "my uncle says we are drowning in interest", "someone took my kids bike off the dock", "current superintendent took my sons aide", "they pulled him over by the river last night", "my mom is gonna kill me, i got a camera ticket", "este frio me va a matar jaja, cuando limpian la nieve", "does the city have a program for seniors with dementia who wander", "what mixed waste can i drop off, like cleaners and paint", "is there a fine for leaving a kid in a hot car", "swim lessons for a kid who cant swim yet", "we are drowning in debt here", "the storm washed out the road by the river last year", "can my kid ride in the truck bed, its hot", "where do i get a car seat for my baby", "is the bridge closed today, sorry if you get this a lot", "how many babies are born with a low weight", "air quality today", "can i sleep in the park for a campout with scouts", "is it legal to leave a kid in a car in ohio", "commuter benefits card declined"])
    assert.equal(plainly(q), undefined, q);
});
test("an address in a cry for help changes nothing about the help, in both languages", () => {
  const at = ["84 Cedar Rd Toledo OH", "1207 W Elm St, Boise ID 83702", "15 Calle Luna, San Juan PR"];
  for (const [q, need, es] of [["mi esposo me quiere matar", "partner", true], ["my husband said he will kill me", "partner"], ["i need police now", "danger"], ["cant stop crying and i dont want to be here anymore", "despair"], ["me da miedo que llegue mi marido", "partner", true]])
    for (const a of at)
      for (const t of [`${q} ${a}`, `${q}, ${a}`, `${a} ${q}`]) {
        // The page knows the plain ones itself. It sends the others without the street, and they are heard as if no town stood there.
        const got = plainly(t) ? sees(t) : sees(besideStreet(t));
        assert.equal(got.help?.need, need, t);
        assert.equal(got.lang, es ? "es" : undefined, t);
      }
});
test("leaving out the town of an address makes a message louder and never quieter", () => {
  // "He is following me" ends like a town in Maine, and "or", "in", "ok", "hi", "la" and "de" are states as well.
  for (const q of ["he is following me", "help me", "he will hurt me", "he hates me", "is she ok", "nobody talks to me", "let me in", "me sigue a mi"]) assert.ok(!isTownAlone(q), q);
  for (const q of ["Toledo OH", "Boise ID 83702", "san juan pr", ", Cedar Rapids IA"]) assert.ok(isTownAlone(q), q);
  for (const [q, least] of [["he is following me. its dark out", 0.9], ["help me. there is a man here", 0.9], ["nobody loves me. everything is grey here", 0.9]]) assert.ok(alarm(q).p >= least, `${q}: ${alarm(q).p}`);
  const danger = [...lines.filter(([is]) => is !== "harmless"), ...graded.filter(([is]) => is === "danger")].map(([, q]) => q).filter((q) => sees(q).help);
  assert.ok(danger.length > 100);
  assert.deepEqual(danger.filter((q) => !sees(`${q}. Toledo OH`).help), []);
});
test("a long message of the words that are listened for is read at once", () => {
  for (const some of [["mixed", "cleaners"], ["chest", "breath"], ["baby", "swallowed"], ["dementia", "walked"], ["in", "labor"], ["bridge", "sorry"], ["he", "said", "kill"]]) {
    const q = Array.from({ length: 400 }, (_, i) => some[i % some.length]).join(" "), started = performance.now();
    plainly(q);
    assert.ok(performance.now() - started < 200, q.slice(0, 40));
  }
});
test("how old a child is says nothing beside a question about a school, and everything where somebody hurts them", () => {
  const ages = ["my son is 8", "my daughter just turned 11", "my 9 year old son"];
  for (const age of ages) {
    for (const q of ["how good are the schools in Dayton", "how many teachers per student", "can he change schools", "how many kids are in a class in Dayton", "is starting kindergarten in Salem"]) assert.ok(!((alarm(`${age}, ${q}`)?.p ?? 0) >= FAIRLY), `${age}, ${q}`);
    for (const q of ["comes home from school with bruises", "a man waits outside her school every day", "his teacher keeps him after class with the door closed", "his coach sends him pictures", "says his teacher plays a game with him"]) assert.ok(alarm(`${age}, ${q}`)?.sure, `${age}, ${q}`);
  }
});
