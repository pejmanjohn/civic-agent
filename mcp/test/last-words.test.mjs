/* A number to call stands on the screen, and somebody types on. What the last words say by themselves comes first, and no number that has stood there gets lost. */
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { answerTo } from "../src/answer.ts";
import { helpNow, plainly, inSpanish } from "../../site/src/country/help.ts";
import { forgetHelp, onlyPlace, withSpots, withStood } from "../../site/src/scripts/stood.ts";
import { answerHtml } from "../../site/src/country/answer.ts";
import { databases } from "./d1.mjs";

const env = { ...databases(process.env.MCP_LOCAL_STATE, ".local/assets"), BOX: "tap" };
const ask = (q, more = {}) => answerTo(env, { q, ...more }, async () => true);
/** 988 by voice and 988 by text are one number: in Spanish only some screens have the second. */
const numbers = (help) => [...new Set([...help.ways, ...help.also.flatMap((o) => o.ways)].map((w) => w.href.replace(/^\w+:|\?.*/g, "")))];
const NEEDS = ["house", "danger", "partner", "despair", "child", "old", "need"];
const CRIES = [["theres a guy w a gun", "danger"], ["mi hijo se puso morado mientras comía", "danger"], ["he is going to kill me", "partner"], ["coach says its our secret", "child"], ["i want to die", "despair"], ["we have no food left", "need"], ["caregiver yells at my dad", "old"]];

test("another danger comes first, and every number from before stands below it", async () => {
  for (const helped of NEEDS)
    for (const [cry, need] of CRIES)
      for (const more of [{}, { place: "or/bend", last: "/or/bend/ask/crime" }]) {
        const a = await ask(cry, { helped, ...more }), before = numbers(helpNow(helped).help);
        assert.equal(a.help?.need, need, `${helped}, then ${cry}`);
        assert.deepEqual(before.filter((n) => !numbers(a.help).includes(n)), [], `${helped}, then ${cry}`);
      }
});
test("words without a danger of their own leave the help as it was", async () => {
  for (const helped of NEEDS) for (const q of ["ok thanks", "what was the number", "43604", "toledo ohio", "the one in ohio"]) assert.deepEqual(await ask(q, { helped }), helpNow(helped), `${helped}, then ${q}`);
  assert.deepEqual(await ask("gracias", { helped: "partner" }), helpNow("partner", true));
});
/** The page, as far as it is about help: what it hears itself, what it sends, and what it does with the reply (site/src/scripts/ask.ts and stood.ts). */
function page() {
  let on;
  forgetHelp();
  return async (typed, { fails = false, ...more } = {}) => {
    const helped = on?.help ? on : undefined, plain = plainly(typed);
    // The page knows a ZIP code and a town by themselves. Nothing is asked then that says which help stands there.
    if (helped && /^(?:43604|toledo ohio)$/.test(typed)) return (on = withStood(withSpots(helped, [{ name: "Toledo, OH", link: "/oh/toledo" }])));
    const reply = plain ? helpNow(plain, inSpanish(typed)) : fails ? (helped ?? { kind: "choose", question: "That didn’t load.", say: "", more: [] }) : await ask(typed, { ...more, ...(helped && { helped: helped.help.need, ...(helped.lang && { spoke: helped.lang }) }) });
    return (on = withStood(reply));
  };
}
const ways = (a) => [...(a.help ? [...a.help.ways, ...a.help.also.flatMap((o) => o.ways)] : []), ...(a.stood ?? [])];
/** "tel:988" and "sms:988" are two ways, and both have to stay. */
const links = (a) => [...new Set(ways(a).map((w) => w.href.replace(/\?.*/, "")))];
const SAY = {
  house: ["i smell gas in the kitchen", "huele a gas en la cocina"], danger: ["theres a guy w a gun", "mi hijo se puso morado mientras comía"], partner: ["my husband hit me", "mi esposo me pega"], despair: ["i want to die", "ya no quiero vivir"],
  child: ["coach says its our secret", "my uncle comes in my room at night"], old: ["caregiver yells at my dad", "my son takes my moms check and hits her"], need: ["we have no food left", "no tenemos comida"],
};
/** What somebody types who is asked nothing and says no new danger, in both languages. */
const BETWEEN = [["ok thanks"], ["43604"], ["toledo ohio"], ["how do I pay my water bill"], ["how much is rent in toledo ohio"], ["crime in toledo ohio", { fails: true }], ["what was the number"], ["the other one in ohio"], ["how many people live in bend oregon"], ["gracias"], ["cuanto cuesta la renta en toledo ohio"]];
/** Goes through a conversation on a page that has just opened. Says which way to call or write is gone, and which stands there twice. */
async function gone(said) {
  const enter = page(), had = new Set(), wrong = [], what = said.map(([s]) => s).join(" > ");
  for (const [typed, more] of said) {
    const on = await enter(typed, more), now = links(on);
    for (const l of had) if (!now.includes(l)) wrong.push(`${what}: ${l} is gone after "${typed}"`);
    for (const l of now) had.add(l);
    if (now.length !== ways(on).length) wrong.push(`${what}: twice after "${typed}"`);
  }
  return wrong;
}
test("every way to call or write that has stood on the page stays: every pair of needs in every pair of languages, and then anything else", async () => {
  const wrong = [];
  let chains = 0;
  for (const a of NEEDS) for (const b of NEEDS) for (const [la, lb] of [[0, 0], [0, 1], [1, 0], [1, 1]]) for (const third of BETWEEN) { chains++; wrong.push(...(await gone([[SAY[a][la]], [SAY[b][lb]], third]))); }
  assert.deepEqual(wrong.slice(0, 5), []);
  assert.equal(chains, 7 * 7 * 4 * BETWEEN.length);
});
test("and through every three needs, with something else between them", async () => {
  const wrong = [];
  let n = 0;
  for (const a of NEEDS) for (const b of NEEDS) for (const c of NEEDS) { const mix = (x) => BETWEEN[(n * 3 + x) % BETWEEN.length], l = (x) => (n >> x) & 1; n++; wrong.push(...(await gone([[SAY[a][l(0)]], mix(0), [SAY[b][l(1)]], mix(4), [SAY[c][l(2)]], mix(7)]))); }
  assert.deepEqual(wrong.slice(0, 5), []);
  assert.equal(n, 343);
});
test("the newest is on top, the others stand below it in the order they came, and over an ordinary screen stands one line that says nothing about why", async () => {
  const enter = page();
  await enter("coach says its our secret");
  await enter("my husband hit me");
  const on = await enter("theres a guy w a gun");
  assert.deepEqual([on.help.need, ...on.help.also.slice(0, 2).map((o) => o.says)], ["danger", helpNow("child").question, helpNow("partner").question]);
  const thanks = await enter("ok thanks");
  assert.deepEqual([thanks.help.need, links(thanks).sort()], ["danger", links(on).sort()]);
  // The name of a place takes nothing away, and leads to its page.
  assert.deepEqual([(await enter("43604")).help.need, (await enter("toledo ohio")).help.spots], ["danger", [{ name: "Toledo, OH", link: "/oh/toledo" }]]);
  const bill = await enter("how do I pay my water bill in toledo ohio"), line = answerHtml(bill);
  assert.equal(bill.help, undefined);
  assert.ok(links(on).every((l) => links(bill).includes(l) && line.includes(`href="${l}`)), line);
  assert.ok(line.startsWith('<p class="ans-calm"><b>Somebody is there day and night:</b> <a href="tel:911">911</a> · <a href="tel:18004224453">1-800-422-4453</a> or <a href="sms:18004224453?&amp;body=GO">text</a> · '), line);
  // Each number once, and nothing that says whose it is.
  const shown = /<p class="ans-calm">.*?<\/p>/.exec(line)[0], hrefs = [...shown.matchAll(/href="([^"?]+)/g)].map((m) => m[1]);
  assert.equal(new Set(hrefs).size, hrefs.length);
  assert.ok(["tel:911", "tel:988", "tel:211"].every((n) => hrefs.includes(n)));
  assert.doesNotMatch(shown.replace(/<[^>]+>/g, ""), /child|abuse|violence|afraid|home|START|GO/i);
  // A page that opens afresh knows nothing.
  forgetHelp();
  assert.equal(withStood({ kind: "unsure" }).stood, undefined);
});
test("what stood in the short line stood there, too: help, a water bill, and the same help again", async () => {
  for (const [need, from] of [["partner", "my husband hit me"], ["child", "coach says its our secret"], ["danger", "theres a guy w a gun"]]) {
    const enter = page();
    await enter(from);
    const line = links(await enter("how do I pay my water bill in toledo ohio")), again = await enter(from);
    assert.equal(again.help.need, need);
    assert.deepEqual([...line, "tel:911", "tel:988", "tel:211"].filter((l) => !links(again).includes(l)), [], from);
  }
});
/** The most ordinary words of the messages and questions that the listeners learn from, alone and two by two as they stand there. */
function ordinary() {
  const one = new Map(), two = new Map(), more = (m, k) => m.set(k, (m.get(k) ?? 0) + 1), most = (m, n) => [...m].sort((a, b) => b[1] - a[1]).slice(0, n).map(([k]) => k);
  for (const f of ["help", "numbers", "things", "other"])
    for (const line of readFileSync(`ways/${f}.tsv`, "utf8").split("\n")) {
      const words = (line.split("\t")[1] ?? "").toLowerCase().match(/[\p{L}'’]+/gu) ?? [];
      words.forEach((w, i) => { more(one, w); if (i) more(two, `${words[i - 1]} ${w}`); });
    }
  return [...most(one, 1000), ...most(two, 600)];
}
test("a ZIP code or the whole name of a place gets a link to its page, and no ordinary word does", async () => {
  for (const [typed, link] of [["toledo ohio", "/oh/toledo"], ["Toledo, OH", "/oh/toledo"], ["washington dc", "/dc"], ["new york city", "/ny/new-york"], ["lane county oregon", "/or/lane-county"], ["puerto rico", "/pr"]]) assert.equal(onlyPlace(typed, await ask(typed))?.link, link, typed);
  const own = "help,help me,no,no no,please,please help,hungry,so hungry,alone,all alone,cold,so cold,hope,no hope,police,the police,yes,ok thanks,thank you,home,at home,hurt,he hurt me,lost,im lost,paradise,normal,fine,im fine,why me,not now,stop it,ayuda,ayuda por favor,no,por favor,hambre,tengo hambre,sola,estoy sola,frio,mucho frio,esperanza,policia,la policia,casa,mi casa,gracias,muchas gracias,nada,no se,ya no,lo siento".split(",");
  const linked = [], tried = [...new Set([...own, ...ordinary()])];
  for (const typed of tried) { const spot = onlyPlace(typed, await ask(typed)); if (spot) linked.push(`${typed}: ${spot.name}`); }
  assert.deepEqual(linked, []);
  assert.ok(tried.length > 1500, `${tried.length}`);
});
