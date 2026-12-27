// "$4,000 off county taxes" was $4,000 of the assessed value. "Appeal within 30 days" cut a month off in eight counties. And a limit
// of last year stood there as if it were today's. The few words that stand for a rule say what an amount comes off, whose day it is,
// and from when to when it holds, in what the state's own record says.
import assert from "node:assert/strict";
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { test } from "node:test";
import { OWN_HOME } from "../src/own-home.ts";
import { DAYS, inOne, LINES, pageOf, shortOf, textOf, thenOf, WASHINGTON } from "../src/short-rules.ts";
import { RETITLED, retitled } from "../../site/src/country/titles.ts";
import { onDay, OWN, TURNED } from "../src/rule-years.ts";
import { rulesOn } from "../src/taxes.ts";

/** The rules of every state as the records have them. */
function read(state) {
  const file = `../places/${state}/taxes-rules/entries.csv`;
  if (!existsSync(file)) return [];
  const [head, ...rows] = [...readFileSync(file, "utf8").matchAll(/(?:"((?:[^"]|"")*)"|([^,\r\n]*))(,|\r?\n|$)/g)].reduce(
    (all, [, quoted, plain, end]) => {
      all.at(-1).push(quoted?.replaceAll('""', '"') ?? plain);
      if (end !== ",") all.push([]);
      return all;
    },
    [[]],
  ).filter((r) => r.length > 1);
  return rows.map((r) => Object.fromEntries(head.map((h, i) => [h, r[i]])));
}
const states = Object.fromEntries(readdirSync("../places").filter((s) => /^[a-z]{2}$/.test(s)).map((s) => [s, read(s)]));
const TODAY = "2026-12-26";
const say = (id, rule, county = "", kind = "city", today = TODAY) => {
  const all = states[id.slice(0, 2)];
  return shortOf(all.find((r) => r.id === rule), { id, kind, county }, all, today);
};
const flat = (text) => text.replaceAll(" percent", "%");

test("every line says what its amount comes off, in words that the state's own record has", () => {
  // What has to stand in the sentence, so that nobody takes one for the other.
  const names = {
    bill: /\bbill\b|\btax(?:es)?\b/,
    value: /\bvalue\b/,
    "assessed value": /\bassessed value\b/,
    "taxed value": /\btax(?:ed|able) value\b/,
    "one tax": /\bschool tax\b|\bstate’s part of the tax\b/,
    "paid back": /\bback\b|\bpays you\b/,
    "income tax": /\bincome tax\b/,
    "put off": /\bloan\b/,
    frozen: /\bfrozen\b/,
    "a rate or a limit": /\brates?\b|\bcan’t rise\b|\bcredit\b/,
    "a day": /./,
    nothing: /found no|only|has a home exemption|some cities/i,
  };
  const who = { king: "wa/king-county", honolulu: "hi/honolulu-county" };
  for (const [key, line] of Object.entries(LINES)) {
    const [state, id] = key.split(" ");
    const rule = states[state].find((r) => r.id === id);
    assert.ok(rule, `${key} has no rule in the record`);
    // The words for it are in the rule itself, or in one that goes with it.
    const near = states[state].filter((r) => r.id.startsWith(id.split("-").slice(0, 2).join("-")) || r.id === "value-taxed");
    assert.ok(near.some((r) => flat(`${r.title} ${r.text}`).includes(flat(line.from))), `${key}: “${line.from}” isn’t in the record`);
    for (const county of ["", state === "wa" ? who.king : state === "hi" ? who.honolulu : ""])
      for (const version of [line, ...(line.next ?? [])]) {
        const words = typeof version.say === "string" ? version.say : version.say({ id: `${state}/x`, kind: "city", county });
        assert.match(words, names[line.off], `${key}: ${words}`);
      }
  }
});

/** What an amount can come off, and a sentence that names an amount and nothing it comes off. */
const BASE = /\bbills?\b|\bvalue\b|\btax(?:es)? on\b|\bof the tax\b|\b(?:income|property|school) tax\b|\buntaxed for a house\b/;
const LOOSE = (sentence, s = sentence.replace(/(?:rated|rating of) \d+(?:%| percent)|before any other breaks/g, "")) => /\$\d|\d%| percent/.test(s) && /\b(?:off|free|untaxed|isn’t taxed|aren’t taxed|breaks?|cuts?|exemptions?|deductions?)\b/.test(s) && !BASE.test(s);

test("no short sentence in the whole country names an amount off or free without saying of what", () => {
  const loose = [];
  for (const [state, all] of Object.entries(states))
    for (const today of [TODAY, "2027-01-05", "2028-02-01", "2029-02-01"])
      for (const rule of onDay(all, state, today)) {
        if (/sales-tax|state-part/.test(rule.id)) continue;
        const words = shortOf(rule, { id: state, kind: "state", county: "" }, all, today);
        for (const s of words.split(/(?<=[a-z.])\. /))
          if (LOOSE(s)) loose.push(`${state} ${rule.id}: ${s}`);
      }
  assert.deepEqual([...new Set(loose)], []);
});

// "40% of the first $95,000 of your home's value isn't taxed if you live there." The rule goes on: it shrinks above that, and is gone at
// $517,200. Whoever reads only the headline has to hear who gets less, or nothing.
test("a headline with an amount has the main limit of its rule, or the first sentence under it does", () => {
  const LIMITS = {
    income: [/\bincomes?\b|household resources|\bearned?\b/i, /income|household resources|you made|had less than|the income it sets/i],
    shrinks: [/gets smaller|\bshrinks?\b|\bgone at\b|counts? only for the first/i, /gets smaller|less above that|of the first \$|the value above/i],
    worth: [/\bworth (?:more than|at most|up to|far more)|be worth|home’s value and your income|income and home value/i, /\bworth\b|home’s value ha(?:s|ve)/i],
    years: [/\b(?:owned|lived|years as|paid)\b[^.]{0,60}\b(?:\d+|two|three|five|ten|twelve|a) (?:months|years?)\b|\bfive years as\b|\bmonths a year\b/i, /\bmonths\b|\byears?\b/i],
    age: [/\bare under \d\d\b/i, /\bunder \d\d\b|On Oahu/i],
    savings: [/\bsavings\b/i, /\bsavings\b/i],
    place: [/\bmost city taxes\b|\bone or two units\b|\bwhere the town\b/i, /most city taxes|one or two units|where the town/i],
    after: [/changed owners|move to \w+ after/i, /sale|by the end of/i],
  };
  // What the headline leaves out on purpose, and why.
  const LEFT = {
    "hi over-65": ["age"], "hi own-home": ["age"], // At 65 one gets more, and the headline of 65 says so.
    "wa over-65": ["years"], // More than six months a year is what "the home you live in" means.
    "md own-home": ["after"], // One year after a sale the limit starts, and nothing is taken away before.
    "md disability": ["income"], // That is another credit.
  };
  const lost = [];
  for (const [state, all] of Object.entries(states))
    for (const today of [TODAY, "2027-01-05"])
      for (const rule of onDay(all, state, today)) {
        const key = `${state} ${rule.id}`;
        if (!LINES[key] || /-appeal|^\w\w (?:appeal|coming)/.test(key)) continue;
        const words = shortOf(rule, { id: state, kind: "state", county: "" }, all, today);
        if (!/\$\d|\d%| percent|\bhalf\b/.test(words)) continue;
        const text = rule.text.replace(/[^.]*\b(?:no income limit|whatever your income|income doesn’t matter|income don’t matter|no .{0,20}income limitations?)\b[^.]*\./gi, "");
        const first = text.split(/(?<=[a-z%)]|\d)\. /)[0];
        for (const [name, [rules, says]] of Object.entries(LIMITS))
          if (rules.test(text) && !says.test(words) && !(rules.test(first) && says.test(first)) && !LEFT[key]?.includes(name)) lost.push(`${key}, ${name}: ${words} | ${rule.text}`);
      }
  assert.deepEqual([...new Set(lost)], []);
});

test("a line never falls back to the title of the record, which is what it was written against", () => {
  const back = [];
  for (const key of Object.keys(LINES)) {
    const [state, id] = key.split(" ");
    for (const today of [TODAY, "2027-01-05", "2028-02-01"]) {
      const rule = onDay(states[state], state, today).find((r) => r.id === id);
      if (rule && shortOf(rule, { id: state, kind: "state", county: "" }, states[state], today) === rule.title && !/^(?:We found no|No general)\b/.test(rule.title)) back.push(`${today} ${key}: ${rule.title}`);
    }
  }
  assert.deepEqual(back, []);
});

// /oh said "The cut for your own home grows to 15.38%", and nothing about the part of the bill it comes off.
test("the rule that stands by itself on the page of a state says off what, too", () => {
  for (const [key, { was }] of Object.entries(RETITLED)) {
    const [state, id] = key.split(" ");
    assert.equal(states[state].find((r) => r.id === id)?.title, was, `${key} has a new title, so nothing is replaced`);
  }
  const loose = [];
  for (const [state, all] of Object.entries(states))
    for (const r of all.filter((r) => r.status === "planned" && !/sales-tax/.test(r.id))) {
      const title = retitled(`${state}/taxes-rules`, r.title);
      if (LOOSE(title) && !BASE.test(r.text.split(/(?<=[a-z.])\. /)[0])) loose.push(`${state} ${r.id}: ${title}`);
      if (/^The (?:exemption|cut)\b/.test(title)) loose.push(`${state} ${r.id}: ${title}`);
    }
  assert.deepEqual(loose, []);
  assert.equal(retitled("ga/taxes-rules", "The exemption rises to $52,500"), "The exemption rises to $52,500", "another state's title stays");
});

test("Georgia's $4,000 comes off the assessed value, with what that is for one home", () => {
  assert.equal(
    say("ga/atlanta", "over-65", "ga/fulton-county"),
    "At 65, $4,000 of your home’s assessed value is free of county taxes, with an income of $10,000 or less. A $200,000 home is assessed at $80,000, so before any other breaks the county taxes $76,000 of it",
  );
  assert.match(say("ga/atlanta", "over-65-school"), /up to \$10,000 of your home’s assessed value is free of school taxes/);
  // What is worked out here comes from two amounts of the record.
  assert.deepEqual(
    Object.entries(LINES).filter(([, l]) => l.made).map(([k, l]) => [k, l.made]),
    [["mn own-home", ["$300,000", "$19,550"]], ["ga over-65", ["$76,000"]], ["ga over-65-school", ["$70,000"]], ["tx over-65", ["$100,000"]], ["wv over-65", ["$100,000"]]],
  );
  assert.equal(38000 - 0.09 * (300000 - 95000), 19550, "§273.13: $38,000 minus nine percent of the valuation over $95,000");
  assert.deepEqual([80000 - 4000, 80000 - 10000, 300000 - 140000 - 60000, 120000 - 20000], [76000, 70000, 100000, 100000]);
});

test("a home in Illinois hears the amount of its own county, and all three where it has no one county", () => {
  const own = (id, county, kind = "city") => say(id, "own-home", county, kind);
  assert.equal(own("il/belleville", "il/st-clair-county"), "If you live there, up to $6,000 comes off your home’s assessed value");
  assert.match(own("il/chicago", "il/cook-county"), /up to \$10,000 comes off/);
  assert.match(own("il/waukegan", "il/lake-county"), /up to \$8,000 comes off/);
  assert.match(own("il/will-county", "", "county"), /up to \$8,000 comes off/);
  for (const [id, county, kind] of [["il/barrington", "il/cook-county|il/lake-county", "city"], ["il", "", "state"], ["il/schools/cary", "il/mchenry-county", "school"]])
    assert.match(own(id, county, kind), /\$10,000 .* in Cook County, \$8,000 in counties that touch it, and \$6,000 elsewhere$/);
});

test("Washington's limit has its county, its year and its name, and the day decides which one stands there", () => {
  const king = (day) => say("wa/mercer-island", "over-65", "wa/king-county", "city", day);
  assert.equal(
    king("2026-12-31"),
    "At 61, a lower tax if your “combined disposable income” is $84,000 or less. That is King County’s limit for taxes in 2026. For taxes in 2027 to 2029 it is $101,000",
  );
  assert.equal(king("2027-01-01"), "At 61, a lower tax if your “combined disposable income” is $101,000 or less. That is King County’s limit for taxes in 2027 to 2029");
  assert.match(king("2030-01-01"), /Those numbers are for 2029|We don’t have the numbers for 2030 yet$/);
  assert.match(say("wa/tacoma", "over-65", "wa/pierce-county", "city", "2027-01-01"), /\$85,000 or less\. That is Pierce County’s/);
  assert.match(say("wa/walla-walla", "over-65", "wa/walla-walla-county"), /\$47,000 or less\. That is Walla Walla County’s limit/);
  // A town in two counties has two limits, so it hears where they stand.
  for (const [id, county] of [["wa/bothell", "wa/king-county|wa/snohomish-county"], ["wa", ""]])
    assert.match(say(id, "over-65", county, id === "wa" ? "state" : "city"), /your county’s limit, from \$40,400 to \$84,000 for taxes in 2026/);
  for (const { of } of WASHINGTON) assert.equal(Object.keys(of).length, 39);
  assert.match(say("wa/seattle", "veterans", "wa/king-county", "city", "2027-02-01"), /^For veterans rated 40% or more/);
});

test("a number of days stands there only where the county's own page says it, and that page is the source", () => {
  const sixty = Object.keys(DAYS).filter((c) => DAYS[c][0] === 60);
  assert.deepEqual(sixty.sort(), ["clark", "king", "kitsap", "pierce", "snohomish", "thurston", "wahkiakum", "yakima"]);
  assert.equal(Object.keys(DAYS).length, 32);
  assert.match(say("wa/lynnwood", "appeal", "wa/snohomish-county"), /by July 1, or within 60 days of your value notice, whichever is later\. That is Snohomish County’s own rule/);
  assert.match(say("wa/everson", "appeal", "wa/whatcom-county"), /within 30 days of your value notice, whichever is later\. That is Whatcom County’s own rule/);
  const [rule] = states.wa.filter((r) => r.id === "appeal");
  assert.deepEqual(pageOf(rule, { id: "wa/lynnwood", kind: "city", county: "wa/snohomish-county" }), { url: "https://snohomishcountywa.gov/134/Board-of-Equalization", by: "Snohomish County" });
  assert.match(textOf(rule, { id: "wa/seattle", kind: "city", county: "wa/king-county" }), /within 60 days .* Most counties give 30\.$/);
  // Spokane's website lets no program read its page, so it hears what the state says, and whom to ask.
  const spokane = { id: "wa/spokane", kind: "city", county: "wa/spokane-county" };
  assert.match(say(spokane.id, "appeal", spokane.county), /within 30 days of your value notice, or up to 60 in some counties\. Your notice says which/);
  assert.equal(pageOf(rule, spokane), undefined);
  assert.match(textOf(rule, spokane), /Ask Spokane County’s assessor: www\.spokanecounty\.org/);
});

test("where a county or a town decides about the day, the sentence says so", () => {
  assert.match(say("nj/red-bank", "appeal", "nj/monmouth-county"), /by January 15\. That is the day in Monmouth County/);
  assert.match(say("nj/trenton", "appeal", "nj/mercer-county"), /by April 1, or by May 1 if/);
  assert.match(say("pa/erie", "appeal", "pa/erie-county"), /^Each county sets its last day to appeal, between August 1 and September 1\. Ask your county/);
  assert.match(say("ct/hartford", "appeal"), /ask yours which day counts/);
  assert.match(say("hi/hilo", "appeal", "hi/hawaii-county"), /^Your county has its own dates/);
  assert.match(say("tx/houston", "appeal", "tx/harris-county"), /by May 15, or within 30 days/);
  assert.equal(say("co/denver", "appeal", "co/denver-county", "city", "2027-01-01"), "Protest to your county assessor by June 1");
});

test("the day after, nothing stands there as if it were today's", () => {
  assert.match(say("la/new-orleans", "over-65"), /up to \$102,700 for 2026\. From January 1, 2027, your income can be up to \$150,000$/);
  assert.match(say("la/new-orleans", "over-65", "", "city", "2027-01-01"), /up to \$150,000 in 2027$/);
  assert.match(say("ny/buffalo", "over-65"), /2026-27, if the owners who live there made \$110,750 or less$/);
  assert.match(say("ny/buffalo", "over-65", "", "city", "2027-07-01"), /2027-28, if the owners who live there made \$113,550 or less$/);
  // A year has run out in the record, and a sentence still names its amount: then it says whose year it is.
  for (const day of ["2027-01-01", "2027-04-01", "2028-01-01", "2030-01-01"])
    for (const [state, all] of Object.entries(states))
      for (const rule of all) {
        if (rule.id.startsWith("sales-tax") || rule.id.startsWith("coming")) continue;
        const line = LINES[`${state} ${rule.id}`];
        if (!rule.until || rule.until >= day || line?.next?.some((v) => v.day <= day && (!v.until || v.until >= day))) continue;
        const words = shortOf(rule, { id: state, kind: "state", county: "" }, all, day);
        if (/\$\d|\d%/.test(words) && !line?.until) assert.match(words, /We don’t have the numbers for 20|Those numbers are for 20|We don’t know yet/, `${day} ${state} ${rule.id}: ${words}`);
      }
});

/** The whole answer about one of the rules, for a place, on a day. */
const answer = (id, about, today, county = "", kind = "city") => {
  const all = states[id.slice(0, 2)].map((r) => ({ ...r, location: "", publisher: "the state", page: "", retrieved: TODAY, leaves_out: "" }));
  return rulesOn({ place: { id, name: "X", kind, county }, stateName: "the state", all, sales: [], today }, { about: [about] });
};
const FACTS = /\$\d[\d,.]*\d|\b\d[\d.]*%|\b\d+ days\b|\b(?:January|February|March|April|May|June|July|August|September|October|November|December) \d+\b|\b20\d\d(?:-\d\d)?\b/g;
const factsOf = (text) => flat(text).match(FACTS) ?? [];

test("a change that was decided is announced before its day, and is the rule itself from then on", () => {
  const before = answer("nc/durham", "yearly-rise", TODAY), after = answer("nc/durham", "over-65", "2027-01-02");
  assert.equal(before.rules.find((r) => /\$39,900/.test(r.title)).not_yet, true);
  assert.match(after.line, /your income in 2026 was \$39,900 or less, half of your home’s value isn’t taxed for 2027/);
  assert.deepEqual(after.rules.filter((r) => r.not_yet), []);
  // Texas doesn't say a limit that has ended beside the sentence that it has ended.
  assert.match(answer("tx/dallas", "yearly-rise", TODAY).rules.map((r) => r.title).join(), /20 percent a year/);
  assert.doesNotMatch(JSON.stringify(answer("tx/dallas", "yearly-rise", "2027-01-02")), /20 percent a year/);
});

test("headline, text and example of a rule come from one year", () => {
  for (const [id, about, old, now, county] of [
    ["wa/mercer-island", "over-65", /\$60,000|60 percent|\$84,000|part of the state school tax/, /whole state school levy.*\$80,000 or 80%/, "wa/king-county"],
    ["nc/raleigh", "over-65", /\$38,800|last year/, /\$39,900/, "nc/wake-county"],
    ["ky/louisville", "over-65", /\$49,100|\$150,900/, /\$52,500.*\$147,500/, "ky/jefferson-county"],
    ["fl/miami", "own-home", /\$26,411/, /\$150,000/, "fl/miami-dade-county"],
    ["ms/jackson", "veterans", /\b90\b/, /85 or older/, "ms/hinds-county"],
  ]) {
    const said = answer(id, about, "2027-01-02", county);
    assert.doesNotMatch(`${said.short} ${said.line} ${said.say} ${JSON.stringify(said.rules)}`, old, id);
    assert.match(`${said.short} ${said.line}`, now, id);
  }
  // Indiana's cap is about the bill of 2027, so its numbers are the ones of that year.
  const cap = answer("in/indianapolis", "over-65", "2027-01-02").rules.find((r) => /2% a year/.test(r.title));
  assert.doesNotMatch(cap.title, /We don’t have/);
  // Whatever amount a changed headline names, its text names too.
  for (const today of ["2027-01-02", "2027-04-02", "2027-07-02", "2028-01-02"])
    for (const [key, line] of Object.entries(LINES)) {
      const [state, id] = key.split(" ");
      if (state === "wa" || state === "hi" || !line.next?.some((v) => v.day <= today)) continue;
      const [rule] = onDay(states[state].filter((r) => r.id === id), state, today), short = shortOf(rule, { id: state, kind: "state", county: "" }, states[state], today);
      if (/We don’t have|Those numbers are/.test(short)) continue;
      // Arizona keeps its limits in a rule of their own, beside this one.
      const family = onDay(states[state], state, today).filter((r) => r.id.startsWith(id)).map((r) => r.text).join(" ");
      const missing = factsOf(short.split(/\. (?=For |From )/)[0]).filter((x) => !flat(family).includes(x));
      assert.deepEqual(missing, [], `${today} ${key}: ${short} | ${family}`);
    }
});

test("what a rule says from a day on is made of the state's own words, and gives way to new data", () => {
  for (const [key, turns] of Object.entries(TURNED)) {
    const [state, id] = key.split(" "), rule = states[state].find((r) => r.id === id), all = flat(states[state].map((r) => `${r.title} ${r.text}`).join(" "));
    for (const t of turns) {
      assert.ok(rule.text.includes(t.was), `${key}: “${t.was}” isn’t in the record any more, so this line can go`);
      // North Carolina's 15 days are in the law, and its upper limit for 2027 is in the form. Its record leaves both out.
      if (key === "nc appeal") continue;
      if (key === "nc over-65-delay") assert.equal(59850, 1.5 * 39900, "the law's 150%");
      assert.deepEqual(factsOf(`${t.title ?? ""} ${t.text ?? ""}`).filter((x) => !all.includes(x) && !(key === "nc over-65-delay" && x === "$59,850")), [], key);
    }
  }
  const fresh = states.ky.map((r) => ({ ...r, text: r.text.replaceAll("$49,100", "$52,500") }));
  assert.deepEqual(onDay(fresh, "ky", "2027-02-01").find((r) => r.id === "over-65").text, fresh.find((r) => r.id === "over-65").text);
});

test("a day to appeal is said only where it holds, and else the place's own or none", () => {
  const appeal = (id, county = "", kind = "city") => {
    const said = answer(id, "appeal", "2027-01-02", county, kind);
    return { all: `${said.short} ${said.line} ${said.say}`, by: said.rules[0].by, link: said.rules[0].link, short: said.short };
  };
  const nyc = appeal("ny/new-york");
  assert.match(nyc.short, /by March 15 for class 1, .* by March 1 for every other class/);
  assert.doesNotMatch(nyc.all, /Grievance Day|May/);
  assert.match(nyc.link, /nyc\.gov/);
  for (const county of ["kings", "queens", "bronx", "richmond", "new-york"]) assert.equal(appeal(`ny/${county}-county`, "", "county").short, nyc.short);
  assert.match(appeal("ny/hempstead-town", "ny/nassau-county", "town").short, /by March 1\.$/);
  assert.match(appeal("ny/huntington-town", "ny/suffolk-county", "town").short, /third Tuesday in May/);
  assert.match(appeal("ny/greenburgh-town", "ny/westchester-county", "town").short, /third Tuesday in June/);
  assert.match(appeal("ny/colonie-town", "ny/albany-county", "town").short, /In most towns that is the fourth Tuesday in May/);
  // Cities and villages have days of their own, and many of them are over by May.
  assert.doesNotMatch(appeal("ny/buffalo", "ny/erie-county").all, /Tuesday|May/);
  const phila = appeal("pa/philadelphia"), pitt = appeal("pa/pittsburgh", "pa/allegheny-county");
  assert.match(phila.short, /first Monday of October/);
  assert.match(pitt.short, /^Allegheny County has its own last day/);
  for (const said of [phila, pitt]) assert.doesNotMatch(said.all, /September 1|August 1/);
  assert.match(appeal("wi/milwaukee", "wi/milwaukee-county").short, /third Monday in May/);
  assert.match(appeal("la/new-orleans").short, /July 15 to August 15/);
  assert.match(appeal("tx/dallas", "tx/collin-county|tx/dallas-county").short, /by May 17 in 2027, or within 30 days/);
  assert.match(appeal("tx/houston", "tx/harris-county").short, /by May 15, or within 30 days/);
  assert.match(nyc.all, /raises the value, or lowers or takes away an exemption, you have 20 days/);
  assert.match(appeal("de/wilmington", "de/new-castle-county").short, /before March 15/);
  // A shorter time than the law gives costs somebody the appeal, too.
  assert.match(appeal("nc/raleigh", "nc/wake-county").all, /you have 15 days from the mailing/);
  assert.match(appeal("oh/columbus", "oh/franklin-county").short, /by March 31, or by the day the first half of the tax is due, if that is later/);
  assert.deepEqual(Object.keys(OWN), ["ny appeal", "ny over-65-local", "hi over-65", "hi disability", "hi veterans", "pa appeal", "tx appeal", "wi appeal"]);
});

/* The home somebody lives in: own-home.ts */

const proofOf = (state) => JSON.parse(readFileSync(`../places/${state}/taxes-rules/proof.json`, "utf8"));
test("every state has a line for the home somebody lives in, with the law beside it, as its record has it", () => {
  const taxed = Object.keys(states).filter((s) => states[s].some((r) => r.id === "own-home"));
  assert.deepEqual(Object.keys(OWN_HOME).sort(), taxed.sort());
  assert.equal(taxed.length, 52);
  for (const [state, { law, at, read, more = [] }] of Object.entries(OWN_HOME)) {
    assert.ok(law.length && /^https:/.test(at), state);
    const { documents, words } = proofOf(state);
    if (!read) {
      assert.ok(documents.some((d) => d.url === at), `${state}: ${at}`);
      for (const quote of law) assert.ok(words.some((w) => w.as_printed.includes(quote)), `${state}: “${quote}” isn't in the record`);
    }
    for (const l of more) assert.ok(l.law.length && l.read && /^https:/.test(l.at), `${state}: ${l.of}`);
  }
  // Whoever adds one that nobody can look up in a record says when it was read.
  assert.deepEqual(Object.entries(OWN_HOME).filter(([, h]) => h.read).map(([s]) => s), ["ny"]);
});

test("under the headline stands who gets it and what to do, in few words, and every amount and day is in the record or the law", () => {
  const long = [], odd = [];
  for (const [state, home] of Object.entries(OWN_HOME))
    for (const today of [TODAY, "2027-01-05", "2027-04-02", "2027-07-02", "2028-02-01", "2029-02-01"])
      for (const county of state === "hi" ? ["", "hi/honolulu-county", "hi/maui-county", "hi/kauai-county", "hi/hawaii-county"] : state === "pa" ? ["", "pa/philadelphia-county"] : [""]) {
        const who = { id: `${state}/x`, kind: "city", county }, [rule] = onDay(states[state], state, today).filter((r) => r.id === "own-home");
        const say = shortOf(rule, who, states[state], today), under = thenOf(rule, who, states[state], today);
        assert.ok(under, `${state} ${today}: the table's own words don't fit the record: ${say}`);
        const then = inOne(under);
        const known = flat([...states[state].map((r) => r.text), ...home.law, ...(home.more ?? []).flatMap((l) => l.law), ...(home.made ?? [])].join(" "));
        for (const x of factsOf(then)) if (!known.includes(x)) odd.push(`${state} ${today}: ${x} in “${then}”`);
        if (`${say} ${then}`.split(" ").length > 130) long.push(`${state} ${today}`);
        // "A $240,000 home is taxed on $108,000" stood there twice.
        const example = /A \$[\d,]+ home[^.]*/.exec(say)?.[0];
        if (example) assert.ok(!then.includes(example), state);
        assert.ok(!then.startsWith(say.slice(0, 40)), `${state} says its headline again`);
      }
  assert.deepEqual([long, odd], [[], []]);
});

// Whoever moved in on January 2, filed on April 2, or didn't know that it is every year, gets less, or nothing.
test("whoever can get it reads on which day to live there, until when to apply, and if once or every year", () => {
  const DAY = /\b(?:January|February|March|April|May|June|July|August|September|October|November|December) \d+\b|\b\d+ days\b|last business day|before the first late penalty/i;
  const WHO = /\b(?:county|city|borough|town|parish|collector|assessors?|they|it) (?:names?|says?)\b|You don’t have to apply|names no last day|As soon as you live there|\bAsk your county assessor\b/i;
  for (const [state, home] of Object.entries(OWN_HOME)) {
    const none = /^We found no(?!thing)/.test(typeof home.say === "string" ? home.say : home.say({ id: state, kind: "state", county: "" }));
    // Missouri found no break that everybody gets, and in some counties there is one.
    if (none && state !== "mo") { assert.equal(home.steps, undefined, state); continue; }
    for (const today of [TODAY, "2027-01-05", "2027-04-02", "2028-02-01"])
      for (const county of state === "hi" ? ["", "hi/honolulu-county", "hi/maui-county", "hi/kauai-county"] : state === "pa" ? ["", "pa/philadelphia-county"] : [""]) {
        const [rule] = onDay(states[state], state, today).filter((r) => r.id === "own-home");
        const { steps } = thenOf(rule, { id: `${state}/x`, kind: "city", county }, states[state], today);
        assert.deepEqual(steps.map((s) => s.what), ["Own it and live there", "Apply", "How often"], state);
        const [lives, apply, again] = steps.map((s) => s.say);
        assert.ok(lives.length > 5 && lives.endsWith("."), `${state}: ${lives}`);
        // "When you apply" is a claim like any day. In Ohio it was wrong: there it is January 1 of the tax year.
        if (/^(?:When|On the day) you\b/.test(lives)) assert.ok(home.more?.some((m) => m.of.startsWith("the day")), `${state} has nothing that shows it: ${lives}`);
        assert.ok(DAY.test(apply) || WHO.test(apply), `${state}: until when? ${apply}`);
        assert.match(again, /^(?:Once\b|Every year\b|Ask\b|It (?:comes off|is on) the bill by itself|The appraisal district says)/, state);
        for (const line of [lives, apply, again]) assert.ok(line.split(" ").length <= 32, `${state}: one short line: ${line}`);
      }
  }
  // The days that came first, in the last week of 2026.
  const of = (id, county, kind) => answer(id, "own-home", TODAY, county, kind).steps.rows.map((r) => r.say);
  assert.match(of("al/mobile", "al/mobile-county")[1], /^Between October 1 and December 31 for the tax of that year/);
  assert.match(of("hi/kihei", "hi/maui-county")[1], /^By December 31,/);
  assert.match(of("in/gary", "in/lake-county")[1], /January 15, 2027\.$/);
  assert.match(of("ar/conway", "ar/faulkner-county")[0], /before January 1, 2027\.$/);
  assert.equal(of("oh/dayton", "oh/montgomery-county")[0], "On January 1 of that tax year.");
  assert.match(of("wy/casper", "wy/natrona-county")[2], /^Every year/);
  assert.match(answer("ny/hempstead-town", "veterans", TODAY, "ny/nassau-county", "town").line, /by January 2, 2027/);
});

test("a place with a rule of its own hears that one, and nowhere the state's", () => {
  const all = (said) => `${said.short} ${said.line} ${said.say} ${JSON.stringify(said.rules[0])}`;
  const phila = answer("pa/philadelphia", "own-home", TODAY, "pa/philadelphia-county");
  assert.match(phila.short, /^In Philadelphia, \$100,000 of your home’s taxable value isn’t taxed/);
  assert.match(phila.line, /^Own it and live there: As your main home\. Apply: By December 1\. Do it by October 1 to have it on your first bill\./);
  assert.doesNotMatch(all(phila), /March 1|school district/, "whoever waits for March 1 has lost a year");
  assert.match(phila.rules[0].link, /phila\.gov/);
  assert.equal(phila.advice, "This isn’t tax advice.", "the state's page names an office that doesn't take this form");
  assert.match(answer("pa/erie", "own-home", TODAY, "pa/erie-county").line, /By March 1/);
  const maui = answer("hi/kihei", "own-home", TODAY, "hi/maui-county");
  assert.match(maui.short, /^In Maui County, \$300,000 of your home’s value isn’t taxed/);
  assert.ok(`${maui.short} ${maui.line}`.split(" ").length < 125);
  for (const [id, county] of [["hi/kihei", "hi/maui-county"], ["hi/hilo", "hi/hawaii-county"], ["hi/lihue", "hi/kauai-county"]])
    for (const about of ["own-home", "over-65", "disability", "veterans"]) assert.doesNotMatch(all(answer(id, about, TODAY, county)), /Oahu|Honolulu|\$1[246]0,000|\$25,000|September 30/, `${id} ${about}`);
  assert.match(answer("hi/honolulu", "over-65", TODAY, "hi/honolulu-county").short, /\$160,000/);
  assert.match(answer("la/new-orleans", "own-home", TODAY, "la/orleans-parish").short, /isn’t taxed\.$/);
  assert.match(answer("la/shreveport", "own-home", TODAY, "la/caddo-parish").short, /Most city taxes still count all of it/);
  // "In most places by March 1" is right for the towns, and most people in New York don't live in one of them.
  const at65 = (id, county, kind = "city") => { const { rules } = answer(id, "over-65", TODAY, county, kind); return rules.find((r) => /up to 50% off/.test(r.title)); };
  assert.match(at65("ny/new-york", "ny/new-york-county").text, /by March 15 for the tax year that starts July 1/);
  assert.match(at65("ny/hempstead-town", "ny/nassau-county", "town").text, /has to be there by January 4, 2027/);
  assert.match(at65("ny/greenburgh-town", "ny/westchester-county", "town").text, /May 1 or June 1/);
  assert.match(at65("ny/colonie-town", "ny/albany-county", "town").text, /in most places by March 1/);
  for (const r of [at65("ny/new-york", "ny/new-york-county"), at65("ny/hempstead-town", "ny/nassau-county", "town"), at65("ny/greenburgh-town", "ny/westchester-county", "town")]) assert.doesNotMatch(r.text, /March 1\b/);
});

test("a changed rule keeps every condition that the state hasn't dropped", () => {
  const nc = answer("nc/raleigh", "over-65", "2027-01-02", "nc/wake-county").say;
  assert.match(nc, /at most 4% of your income, or 5% if you made between \$39,900 and \$59,850/);
  assert.doesNotMatch(nc, /\$58,200|don’t have that limit/);
  const maine = (about) => answer("me/portland", about, "2027-04-02", "me/cumberland-county");
  assert.match(maine("own-home").short, /if you live there and have owned it for 12 months/);
  assert.match(maine("own-home").line, /Apply: By April 1, with your town’s assessor\. How often: Once\./);
  assert.match(maine("veterans").line, /With a federal grant for a specially adapted home, it is \$50,000/);
  assert.match(maine("disability").line, /A doctor has to confirm it/);
  assert.match(answer("ca/fresno", "veterans", "2027-01-02", "ca/fresno-county").line, /\$271,009 with household income of \$81,131 or less/);
  // Each condition of the old text is in the new one: who it is for, what they have to do, and by when. Amounts and years may change,
  // and so may what stands here with the reason why it is gone.
  const DROPPED = {
    "az veterans": /For 2026 both have an income limit/, // The limit ends with 2027 taxes.
    "ga yearly-rise": /so ask yours/, // Nobody can stay out any more.
    "me veterans": /in a war period|Any age counts|New rules start/, // The rating decides now, and war service isn't needed.
  };
  const COND = /\b(?:only|once|every year|unless|own(?:ed)?|months?|days?|apply|file|register|form|proof|doctor|spouse|widow|grant|disabled|blind|discharged|household|together|second home|rentals?|sell|die|(?:January|March|April|May|June|July|August|September|December) \d{1,2})\b/g;
  const lost = [];
  for (const [key, turns] of Object.entries(TURNED)) {
    const [state, id] = key.split(" "), rule = states[state].find((r) => r.id === id);
    for (const t of turns) {
      if (!t.text) continue;
      for (const s of rule.text.split(/(?<=[.!?]) /)) {
        if (DROPPED[key]?.test(s) || /^(?:From|For|Until) 202[67]\b.*(?:the last day was|you had to ask|it is June 1)/.test(s)) continue;
        const gone = (s.match(COND) ?? []).filter((w) => !t.text.toLowerCase().includes(w.toLowerCase().replace(/^owned$/, "own")));
        if (gone.length) lost.push(`${key}: ${gone.join(", ")} | ${s}`);
      }
    }
  }
  assert.deepEqual(lost, []);
});

test("no state's few words about older owners hide a limit that its record knows", () => {
  for (const [state, all] of Object.entries(states)) {
    const rule = all.find((r) => r.id === "over-65");
    if (!rule) continue;
    const short = shortOf(rule, { id: state, kind: "state", county: "" }, all, TODAY);
    // Maryland's, Vermont's and Maine's limits are for breaks of any age.
    if (/income (?:of|must|in 20\d\d|can be|was|is|last year|had)[^.]*\$\d/.test(rule.text) && state !== "vt")
      assert.match(short, /income|resources|made|Social Security/, `${state}: ${short}`);
    assert.doesNotMatch(short, /under a limit$|with an income limit$|if your income is low$/, state);
  }
});

test("when the law's own text changes, its title is said again, and never an old amount", () => {
  const all = states.id.map((r) => ({ ...r, title: r.title.replaceAll("$39,130", "$41,000"), text: r.text.replaceAll("$39,130", "$41,000") }));
  const rule = all.find((r) => r.id === "over-65");
  assert.equal(shortOf(rule, { id: "id/boise", kind: "city", county: "id/ada-county" }, all, TODAY), rule.title);
});

test("a list of sales tax rates that ends before this quarter says what a rate was", () => {
  const all = states.tx.map((r) => ({ ...r, location: "", publisher: "the state", page: "", retrieved: TODAY, leaves_out: "" }));
  const rate = (old) => ({ id: "tx/dallas", name: "Dallas", measure: "tx/taxes-sales-rates/total", part: "", kind: "total", period: "2026-Q4", value: 8.25, url: "u", publisher: "p", retrieved: TODAY, old });
  const on = (old) => rulesOn({ place: { id: "tx/dallas", name: "Dallas", kind: "city", county: "tx/dallas-county" }, stateName: "Texas", all, sales: [rate(old)], today: old ? "2027-01-02" : TODAY }, { about: ["sales-tax"], sales: true });
  assert.match(on(false).say, /^The sales tax in Dallas, Texas, state and local together, is 8\.25%\./);
  assert.match(on(true).say, /^From October to December 2026, the sales tax in Dallas, Texas, state and local together, was 8\.25%\. We don’t have the list of the new rates yet\./);
  assert.equal(on(true).rates[0].old, true);
});
