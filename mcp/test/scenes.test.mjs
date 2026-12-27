// What a place's page opens with, at the edges where a true sentence turns into a wrong one. Made-up facts, no server and no database.
import assert from "node:assert/strict";
import { test } from "node:test";
import { whoDecides } from "../../site/src/country/deciders.ts";
import { dated, headOf, inPicture, KINDS, lines, part, scenesIn, times } from "../../site/src/country/scenes.ts";

const fact = (kind, more = {}) => ({
  kind, v: 200, mid: 100, own: "$200", middle: "$100", less: 90, same: 0, more: 9, n: 99, of: "cities in Somewhere", many: "cities", state: "Somewhere",
  name: "Riverton", hall: "City hall", what: "city", year: "2024", from: "Census Bureau", ...more, x: { w: "", ...more.x },
});
/** Every headline a kind has for these facts, and the line under it. */
const all = (kind, more) => { const f = fact(kind, more); return KINDS[kind].heads.map((h) => h(f)).filter(Boolean); };
const line = (kind, more) => KINDS[kind].line(fact(kind, more));

test("9 of 10 is never said for less, and the first is said only without a tie", () => {
  assert.ok(all("bill.high").some((h) => h.includes("**9 of 10**")));
  assert.ok(all("bill.high", { less: 88, more: 11 }).some((h) => h.includes("**8 of 10**")), "88 of 99 are 8 of 10");
  assert.ok(!all("bill.high", { less: 99, more: 0 }).some((h) => h.includes("10 of 10")));
});

test("twice, half and what lies between", () => {
  for (const [r, said] of [[1.8, undefined], [2, "twice"], [2.1, "about twice"], [2.5, "more than twice"], [2.8, "nearly three times"], [3, "three times"], [9.98, "ten times"], [47, "more than 40 times"]]) assert.equal(times(r), said, String(r));
  for (const [r, said] of [[0.6, undefined], [0.54, undefined], [0.5, "half"], [0.45, "less than half"], [0.333, "a third"], [0.3, "less than a third"], [0.25, "a quarter"], [0.1, "a tenth"], [0.02, "less than a tenth"]]) assert.equal(part(r), said, String(r));
});

test("a county's number names the county, in the headline or not at all", () => {
  for (const kind of ["bill.high", "bill.low", "bill.mid", "polls.high", "early.high", "mail.high", "turnout.high", "bodies.high", "bodies.mid", "ways.mid"])
    for (const h of all(kind, { county: "Moniteau County", v: 70, own: "70%", x: { way: "by mail", near: 1, seat: "county" } })) assert.match(h, /Moniteau County| in the county /, `${kind}: ${h}`);
  assert.match(line("ways.mid", { county: "Moniteau County", v: 70, own: "70%", x: { head: "**70 of 100 votes** in the county came by mail." } }), /^That was Moniteau County in 2024\./);
});

test("what stands in the headline isn't said again under it, and what doesn't is", () => {
  assert.doesNotMatch(line("bill.high", { x: { told: 1 } }), /\$200/);
  assert.match(line("bill.high", { x: { told: "" } }), /^A year’s property tax was \*\*\$200\*\*, for schools and everybody else\./);
});

test("the end of the survey's scale is a limit and no number", () => {
  const f = { v: 10_000, own: "$10,000 or more", x: { tops: 9 } };
  assert.match(line("bill.top", f), /^The Census Bureau stops counting a year’s property tax there\. Nine of the other 99 cities in Somewhere had as much\./);
  for (const h of all("bill.topmid", f)) assert.match(h, /or more/);
});

test("one is one, and nobody is nobody", () => {
  const none = (x) => line("staff.none", { v: 0, year: "2022", x });
  assert.match(none({ part: 0 }), /^Nobody worked part time in 2022, either\./);
  assert.match(none({ part: 1 }), /^One person worked part time in 2022\./);
  assert.ok(all("staff.none", { x: { part: 1 } }).includes("This city ran on **one part-time worker.**"));
  assert.ok(all("cents.low", { v: 1, own: "1 cent" }).includes("Of each property tax dollar, **1 cent** went to city hall."));
  assert.match(line("mail.high", { county: "Clay County", v: 99.7, own: "100%", x: { seat: "county", head: "**Nearly every vote** in the county came by mail." } }), /^It was \*\*100%\*\* in Clay County in 2024\./);
  assert.ok(all("mail.high", { v: 99.7, own: "100%" }).every((h) => h.startsWith("**Nearly every vote**")));
});

test("a tax dollar says whose it is, for which year, and when that is due", () => {
  const say = (more) => { const f = fact("cents.high", { v: 54, own: "54 cents", middle: "35.5 cents", ...more, x: { rest: "schools got 29, and Day County got 17", ...more.x } }), [head] = headOf(KINDS["cents.high"], f, 0); return [head, KINDS["cents.high"].line({ ...f, x: { ...f.x, head } })]; };
  assert.deepEqual(say({}), ["For 2024, city hall got **54 cents** of each property tax dollar.", "Schools got 29, and Day County got 17. In the middle of Somewhere’s cities it was 35.5 cents."]);
  assert.match(say({ x: { rates: 1 } })[0], /of a home’s property tax dollar\.$/, "where rates are printed, the split is that of a home");
  const [head, under] = say({ own: "54%", middle: "35.5%", year: "2023", x: { rates: 1, owned: 1, due: 2024 } });
  assert.equal(head, "City hall got **54%** of a homeowner’s property tax.");
  assert.equal(under, "It was for 2023, and due in 2024. Schools got 29%, and Day County got 17%. In the middle of Somewhere’s cities it was 35.5%.");
  assert.match(say({ own: "about 54 cents", x: { rates: 1, owned: 1 } })[1], /^For 2024, if the owner lived there, schools got 29\./, "nobody can take it for a rented home");
  assert.match(say({ hall: "The township", own: "about 54 cents", x: { rates: 1, owned: 1 } })[1], /^Of property tax for 2024, if the owner lived there, /, "a shorter headline leaves the line to say which tax");
});

test("a mail ballot isn't said to have come by mail", () => {
  for (const h of [...all("mail.high", { county: "Clay County", v: 71, own: "71%", x: { seat: "county" } }), ...all("ways.mid", { county: "Clay County", v: 71, own: "71%", x: { way: "by mail", seat: "county" } })]) assert.match(h, /^\*\*71 of 100 votes\*\* in (?:the county|Clay County) were on mail ballots\.$/);
  assert.ok(all("mail.high", { v: 99.7, own: "100%" }).every((h) => h === "**Nearly every vote** here was on a mail ballot."));
  assert.match(all("ways.mid", { v: 71, own: "71%", x: { way: "early, in person" } })[0], / came early, in person\.$/);
});

test("a township's share says that it holds outside its villages", () => {
  const f = fact("cents.high", { hall: "The township", what: "township", v: 29, own: "about 29 cents", x: { rest: "schools got 25", rates: 1, owned: 1, out: "its village", head: "The township got **about 29 cents** of a home’s tax dollar." } });
  assert.match(KINDS["cents.high"].line(f), /^Of property tax for 2024, outside its village, if the owner lived there, schools got 25\./);
});

test("no sentence says usual, how many percent higher, or that the record doesn't say", () => {
  // "Usual for whom?" asked half of the readers. In "316% higher than usual" all six in Dayton heard that crime had just gone up by that. "The record doesn't say what for" made people laugh, or fear that something is hidden.
  const x = { count: "5,407", trend: "8% fewer than in 2022", asked: "$165 million", when: "April 2025", need: 60, odd: 201, all: 480, since: "2010", now: "$417,000", was: "$337,000", prev: "2025", range: "went up by 3% or less", owed: "net debt", change: 36, others: "1% more", brief: "net debt", head: "", before: 300, years: 5, near: 1, clear: 1 };
  for (const kind of Object.keys(KINDS)) for (const v of [416, 100, 40]) for (const s of [...all(kind, { v, x }), line(kind, { v, x })]) assert.doesNotMatch(s ?? "", /\busual\b|% (?:higher|lower)|record doesn’t say|its size/, `${kind}: ${s}`);
});

test("crime says what changed here first, and has both numbers for 1,000 people beside each other", () => {
  const f = { v: 39.6, own: "39.6", mid: 9.5, middle: "9.5", x: { count: "5,407", trend: "8% fewer than in 2022", lowest: 1, head: "Property crime was the lowest in four years." } };
  assert.ok(all("theft.high", f).includes("Property crime was **the lowest in four years.**"));
  assert.match(line("theft.high", f), /^Police counted \*\*5,407\*\* thefts and break-ins in 2024, 8% fewer than in 2022\. That was 39\.6 for every 1,000 people\. In the middle of Somewhere’s cities it was 9\.5\./);
  assert.ok(all("theft.high", { ...f, x: { ...f.x, lowest: "" } }).some((h) => /\*\*39\.6\*\* thefts and break-ins for every 1,000 people\.$/.test(h)));
});

test("a rate of zero is no tax, and less than a cent is a small one", () => {
  const say = (x) => { const f = fact("cents.low", { v: 0, own: "under 1 cent", hall: "Village hall", x: { rest: "schools got 74, and special districts got 10", rates: 1, ...x } }), [head] = headOf(KINDS["cents.low"], f, 0); return [head, KINDS["cents.low"].line({ ...f, x: { ...f.x, head } })]; };
  assert.equal(say({ zero: 1 })[0], "For 2024, village hall charged **no property tax.**");
  assert.match(say({ zero: 1 })[1], /^On a home, schools got 74 cents of each dollar, and special districts got 10\./);
  assert.match(say({ zero: 1, owned: 1 })[1], /^On a homeowner’s bill, /);
  assert.match(say({})[0], /got \*\*less than a cent\*\* of/);
});

test("crime falls by what the police counted, with the rate beside it", () => {
  const x = { change: -30, since: "2022", before: 253, count: 176 };
  assert.match(all("theft.down", { v: 10.7, own: "10.7", x })[0], /fell \*\*30%\*\* from 2022 to 2025\.$/);
  assert.match(line("theft.down", { v: 10.7, own: "10.7", x }), /^Police counted 253 thefts and break-ins in 2022 and \*\*176\*\* in 2025\. That was 10\.7 for every 1,000 people\./);
  assert.match(line("violent.down", { v: 1.7, own: "1.7", x }), /^Police counted 253 violent crimes in 2022/);
});

test("nothing that only shows a place worse than others can come first", () => {
  for (const [name, kind] of Object.entries(KINDS)) if (/^(?:theft|violent|cars|burglary)\.(?:high|up)$/.test(name)) assert.ok(kind.later && kind.hard, name);
});

test("a headline has three lines on a phone, or it isn't told", () => {
  assert.equal(lines("The typical tax bill was **close to it all.**"), 3);
  assert.equal(lines("Nobody works."), 1);
  const at = (county) => headOf(KINDS["bill.high"], fact("bill.high", { county, own: "$2,345", v: 2345, mid: 1700, middle: "$1,700" }), 0)?.[0];
  assert.ok(lines(at("Cole County"), 34) <= 3);
  assert.equal(at("Lake of the Northumberland and Westmoreland Woods County"), undefined, "a kind whose words don't fit isn't told");
});

test("every kind says whole sentences with the part to light up", () => {
  for (const [name, kind] of Object.entries(KINDS)) {
    const x = { near: 1, clear: 1, w: 1, seat: "county", years: 5, since: "2019", was: "$150", change: 33, others: "4% more", before: 300, count: 9, part: 3, day: "January 1, 2027", rate: "6.975%", cents: "$7.48", more: "50 cents", ups: 6, downs: 6, now: "$1 million", prev: "2025", at: "At the end of 2026", owed: "debt", nothing: "debt", known: 1, resolved: 190, archived: 8, rates: 1, without: "fire districts", range: "went up by 1% to 4%", schools: 60, rest: "schools got 60", bill: "$900", below: "8 of 10", open: 2, none: 80, also: "12", thefts: "no theft and no break-in either", way: "by mail", when: "April 2025", asked: "$165 million", need: 60, odd: 201, all: 480, trend: "about as many as in 2022", tops: 9, head: "", ratio: 0.5 };
    for (const v of [-5, 0.4, 200]) for (const h of [...all(name, { v, x }), ...(kind.then ? kind.then[0].map((w) => w(fact(name, { v, x }))) : [])]) { assert.match(h, /^~?[A-Z*$\d].*\.(?:\*\*)?$/, `${name}: ${h}`); assert.equal(h.split("**").length, 3, `${name}: ${h}`); assert.doesNotMatch(h, /undefined|NaN| {2}/, `${name}: ${h}`); }
    assert.doesNotMatch(line(name, { x }), /undefined|NaN| {2}|\.\./, name);
  }
});

const LEANS = /\b(?:only|just|still|even|anyway|ordinary)\b/i;
const CHANGE = { was: "$1,012", before: 1012, since: "2019", years: 5, others: "2% more", w: "" };

test("nothing leans", () => {
  const x = { near: 1, clear: 1, w: 1, seat: "county", most: 1, years: 5, since: "2019", was: "$150", before: 300, change: -33, others: "4% less", count: 9, part: 3, day: "January 1, 2027", rate: "6.975%", cents: "$7.48", more: "50 cents", ups: 6, downs: 6, now: "$1 million", prev: "2025", at: "At the end of 2026", owed: "debt", nothing: "debt", known: 1, resolved: 190, archived: 8, rates: 1, without: "fire districts", range: "went up by 1% to 4%", rest: "schools got 60", bill: "$900", below: "8 of 10", open: 2, none: 80, also: "12", thefts: "no theft", way: "by mail", when: "April 2025", asked: "$165 million", need: 60, odd: 201, all: 480, trend: "about as many as in 2022", tops: 9, head: "" };
  for (const name of Object.keys(KINDS)) for (const v of [0, 1, 200]) for (const t of [...all(name, { v, x }), line(name, { v, x })]) assert.doesNotMatch(t, LEANS, `${name}: ${t}`);
});

test("a change names the dollars of both years, and says after inflation beside the percent", () => {
  for (const [kind, v, own, change] of [["bill.up", 1631, "$1,631", 31], ["bill.down", 800, "$800", -36], ["tax.up", 1631, "$1,631", 31], ["student.up", 1631, "$1,631", 31], ["owe.down", 800, "$800", -36]]) {
    const f = { v, own, year: "2024", x: { ...CHANGE, change, owed: "net debt" } };
    for (const h of all(kind, f)) assert.ok(h.includes("$1,012") && h.includes(own), h);
    assert.match(line(kind, f), new RegExp(`\\*\\*${Math.abs(change)}% ${change > 0 ? "more" : "less"}\\*\\*.* than (?:five years before|in 2019)`)); assert.match(line(kind, f), /after inflation/i); assert.match(line(kind, f), /In the middle of Somewhere’s (?:cities|districts) it was 2% more\.$/);
  }
});

test("more dollars that buy less never read as a fall", () => {
  const f = { v: 1100, own: "$1,100", year: "2024", x: { ...CHANGE, change: -11, owed: "net debt" } };
  for (const kind of ["bill.down", "tax.down", "student.down", "owe.down"]) assert.match(line(kind, f), /went from \$1,012 to \*\*\$1,100\*\*\. After inflation, that was \*\*11% less\*\* than (?:in 2019|five years before)\./, kind);
  for (const kind of ["bill.down", "tax.down", "student.down", "owe.down"]) { assert.ok(all(kind, f).length, kind); for (const h of all(kind, f)) { assert.match(h, /less than inflation/); assert.doesNotMatch(h, /fell|down/); } }
});

test("who decides is said for each kind, by the rules of the state", () => {
  const who = (kind, state, pool, what, more = {}) => whoDecides({ kind, state, pool, what, ...more });
  for (const kind of Object.keys(KINDS)) assert.match(who(kind, "oh", "city", "city") ?? "", /^[A-Z].*\.$/, kind);
  assert.match(who("tax.high", "mn", "town", "township"), /^Voters decide on this tax at a town meeting/);
  assert.equal(who("tax.high", "wi", "town", "town"), "Voters decide at a town meeting, or leave it to the town board.");
  assert.equal(who("cents.high", "ct", "town", "town"), undefined, "each town in Connecticut has its own way");
  assert.equal(who("levy.mid", "in", "county", "county"), "The county council decides on it.");
  assert.equal(who("jobs.high", "oh", "city", "city"), "The people elected to run the city decide on its budget.");
  assert.equal(who("jobs.high", "oh", "city", "city", { council: "Dayton’s council" }), "Dayton’s council decides on its budget.");
  assert.equal(who("bill.mid", "oh", "city", "city", { levies: true }), "It goes to schools, the county and the city.");
  assert.equal(who("bill.mid", "oh", "city", "city"), "It goes to schools, the county and others.");
  assert.equal(who("sales.up", "mo", "city", "city", { part: "unsaid" }), undefined, "an ambulance district can cover a whole county, and nobody has read the notice");
  assert.equal(who("sales.up", "mo", "city", "city", { part: "unsaid", added: "The Mid-MO Ambulance District added this tax." }), "The Mid-MO Ambulance District added this tax.");
  assert.equal(who("sales.up", "fl", "city", "city", { part: "county" }), "The whole county pays the change.", "Florida prints one rate for a county");
  assert.doesNotMatch(who("sales.down", "mo", "city", "city", { part: "county" }), /vote/, "a tax can end by itself");
  assert.equal(who("bill.mid", "va", "county", "county", { runs: "itself" }), "The county’s part pays for the schools, too.");
  assert.equal(who("bill.mid", "va", "city", "town", { runs: "county", levies: true }), "It goes to the county, the town and the schools.");
  assert.equal(who("jobs.high", "nh", "county", "county"), undefined, "we can't stand behind one");
});

test("what many places share stands once in the file", () => {
  const file = { v: "s2", said: ["a year", "Census Bureau", "The voters decided it."], places: { "oh/a": [{ kind: "bill.high", unit: 0, from: 1, who: { say: 2, next: "Then.", until: "2027-01-04" } }] } };
  assert.deepEqual(scenesIn(file, "oh/a"), [{ kind: "bill.high", unit: "a year", from: "Census Bureau", who: { say: "The voters decided it.", next: "Then.", until: "2027-01-04" } }]);
  assert.deepEqual(scenesIn(file, "oh/b"), []);
});

test("a city that lies in no county has none beside it", () => {
  for (const state of ["va", "oh", "la", "co"]) for (const runs of ["", "itself"]) assert.doesNotMatch(whoDecides({ kind: "bill.high", state, pool: "city", what: "city", alone: true, levies: true, runs }) ?? "", /county|parish/, state);
  assert.equal(whoDecides({ kind: "bill.high", state: "va", pool: "city", what: "city", alone: true, levies: true, runs: "itself" }), "It goes to the city, and pays for the schools, too.");
});

test("the budget of a school district: New York's voters decide on most, and New England has no one rule", () => {
  const who = (state, more) => whoDecides({ kind: "student.mid", state, pool: "city", what: "city", ...more });
  assert.match(who("ny"), /^In New York, voters decide on most school budgets\./); assert.equal(who("oh"), "The school board decides on this budget.");
  for (const state of ["ct", "me", "nh", "ri", "vt", "ma"]) assert.equal(who(state), undefined, state);
});

test("every number is told as of its time, and a headline without a verb has its year", () => {
  const f = fact("staff.none", { year: "2022", what: "village", x: { part: 0 } }), [head] = headOf(KINDS["staff.none"], f, 0);
  assert.equal(head, "In 2022, **nobody worked full time** for this village.");
  assert.equal(dated("Paoli schools had **12 students** for each teacher.", "2025-26", ["Paoli schools"]), "In 2025-26, Paoli schools had **12 students** for each teacher.", "a name keeps its capital");
  const NOW = /\b(?:is|are|has|have|gets?|pays?|charges|owes|spends|goes|it’s|that’s)\b/i, FIXED = /Some [^.]* also run [^.]*\.|The Census Bureau stops counting [^.]*\.|The EPA(?:’s list)? (?:lists|doesn’t say) [^.]*\.|This can’t say if the water is safe\.|A crime that nobody reported isn’t in it\.|Construction isn’t in it\./g;
  const x = { near: 1, w: 1, years: 5, since: "2012", was: "$150", before: 100, change: 33, others: "4% more", part: 3, rest: "schools got 60", rates: "", without: "fire districts", schools: 60, tops: 9, bill: "$900", below: "8 of 10", way: "by mail", at: "At the end of 2026", cents: "$7.25", owed: "debt", nothing: "debt", prev: "2021", now: "$1 million", range: "went up by 1% to 4%", known: 1, open: 2, resolved: 10, archived: 8, none: 4, count: 30, also: "12", thefts: "no theft and no break-in either", trend: "That was 7% fewer than in 2022.", when: "April 2025", asked: "$165 million", need: 60, odd: 201, all: 480 };
  for (const kind of Object.keys(KINDS).filter((k) => !/^(?:bodies|sales\.(?:up|down))/.test(k))) {
    const g = fact(kind, { year: "2022", v: 20, x }), got = headOf(KINDS[kind], g, 0);
    if (got) { assert.doesNotMatch(got[0], NOW, `${kind}: ${got[0]}`); assert.doesNotMatch(got[0], /^~/, kind); }
    assert.doesNotMatch(KINDS[kind].line(g).replace(FIXED, ""), NOW, kind);
    for (const h of KINDS[kind].heads.map((w) => w(g)).filter((h) => h?.startsWith("~"))) assert.ok(!KINDS[kind].dated, `${kind}: ${h}`);
  }
});

test("a district is named where several serve a place, and is \"schools\" where it is the only one", () => {
  const at = (x) => headOf(KINDS["student.mid"], fact("student.mid", { year: "2023-24", own: "$15,227", v: 15227, mid: 13317, x }), 2)?.[0];
  assert.match(at({ sub: "Paoli schools", several: 1 }), /Paoli schools spent/);
  assert.equal(at({ sub: "Northwestern Consolidated School District of Shelby County", several: 1 }), undefined);
  assert.match(at({ sub: "Northwestern Consolidated School District of Shelby County", several: "" }), /schools spent \*\*\$15,227\*\*/);
});

test("a water system's violations are counted, and only a resolved one is called so", () => {
  const f = { v: 26, x: { none: 40, known: 1, open: 0, resolved: 3, archived: 23 } }, more = (x, v = 26) => line("water.broken", { ...f, v, x: { ...f.x, ...x } });
  for (const h of all("water.broken", f)) assert.match(h, /26 health violations.*five years|five years.*26 health violations/i);
  assert.equal(more({}), "One problem can count many times. The EPA lists three as resolved, 23 as archived. Too much lead or copper isn’t counted as a broken rule, so look for it in the water system’s yearly report. 40 of the other 99 cities in Somewhere had none.");
  assert.match(more({ resolved: 26, archived: 0 }), /The EPA lists all as resolved\./); assert.match(more({ resolved: 0, archived: 26 }), /The EPA’s list doesn’t say if they were fixed\./);
  assert.match(more({ resolved: 1, archived: 0 }, 1), /^The EPA lists it as resolved\. Too much lead or copper isn’t counted/); assert.doesNotMatch(more({ known: "" }), /resolved|fixed/);
  assert.match(line("water.open", { v: 26, x: { none: 40, open: 2 } }), /^The EPA lists \*\*26 health violations\*\* in five years\./); assert.match(line("water.open", { v: 2, x: { none: 40, open: 2 } }), /^Those were all of its health violations in five years\./);
});

test("a share of voters says which voters", () => {
  const f = { v: 77, own: "77%", year: "2024", x: { head: "In 2024, **77 of 100** active voters came out." } };
  for (const kind of ["vote.high", "vote.mid"]) { for (const h of all(kind, { ...f, x: { ...f.x, active: 1 } })) assert.match(h, /\*\* active voters came out/); for (const h of all(kind, f)) assert.match(h, /\*\* registered voters came out/); }
  assert.match(line("vote.mid", { ...f, x: { ...f.x, active: 1 } }), /Registered voters listed as inactive aren’t counted\./); assert.doesNotMatch(line("vote.mid", f), /inactive/);
});

test("a vote says what it was about, and what it needed", () => {
  const x = { sub: "", several: "", need: 60, when: "April 2025", asked: "$165 million", odd: 201, all: 480, since: "2010" }, at = (more) => { const f = fact("votes.lost", { v: 56.6, name: "Mercer Island School District", x: { ...x, ...more } }), [head] = headOf(KINDS["votes.lost"], f, 0); return `${head} ${KINDS["votes.lost"].line({ ...f, x: { ...f.x, head } })}`; };
  assert.match(at({}), /^\*\*57 of 100\*\* voted to borrow for schools\. It needed 60\. In April 2025, Mercer Island School District asked to borrow \*\*\$165 million\*\*\./);
  assert.match(at({ sub: "Deer Park schools", several: 1 }), /^\*\*57 of 100\*\* voted to borrow for Deer Park schools\. It needed 60\. In April 2025/);
});

test("nobody is named alone who pays for a school system, or enforces the water rules, with somebody else", () => {
  const who = (kind, state, more) => whoDecides({ kind, state, pool: "city", what: "city", ...more });
  assert.equal(who("student.mid", "va", { runs: "county", runner: "county" }), "The county decides how much of its own money the schools get.");
  assert.equal(who("student.mid", "va", { runs: "county", runner: "county", joint: true }), undefined); assert.equal(who("student.mid", "nj", { runs: "itself", runner: "city" }), undefined);
  for (const [state, epa] of [["wy"], ["dc"], ["mt", true]]) assert.equal(who("water.clean", state, { epa }), "The EPA sets and enforces these rules.", state);
  assert.equal(who("water.clean", "mt"), "The state enforces the EPA’s rules.");
});

test("a phone leaves out what the picture shows, and never how the others changed", () => {
  for (const t of ["In the middle of Wisconsin’s towns it was 12 cents.", "In the middle of 35 counties counted in Georgia it was 66%.", "In {W} it was {V}.", "40 of the other 99 cities in Somewhere had none.", "Two of the other 99 cities in Somewhere had nobody full time, either.", "None of the other 99 cities in Somewhere had as much.", "More than half of Indiana’s cities went up by 3% to 5%.", "In Washington, 201 of 480 such votes since 2010 got more than half and less than 60 of 100."]) assert.ok(inPicture(t), t);
  for (const t of ["In the middle of Ohio’s cities it was 11% more.", "In the middle of New York’s towns it was about the same.", "After inflation, property tax was **25% less** than five years before.", "It goes up in 67 of 871 cities and villages in Missouri.", "Schools and others charged their own.", "Too much lead or copper isn’t counted as a broken rule, so look for it in the water system’s yearly report."]) assert.ok(!inPicture(t), t);
});

test("turnout says the year of its election", () => {
  for (const kind of ["vote.high", "vote.mid", "polls.high", "turnout.high"]) for (const t of [...all(kind, { year: "2020", v: 80 }), line(kind, { year: "2020", v: 80 })]) { assert.doesNotMatch(t, /2024/, `${kind}: ${t}`); assert.doesNotMatch(t.replace(/\{[WV]\}/g, ""), /[{}`]|\$(?!\d)/, `${kind}: ${t}`); }
});
