// The explorer on the page of a place, from a made-up state. No server and no database.
import assert from "node:assert/strict";
import { test } from "node:test";
import { address, dayOf, explorer, FORMAT, held, inOrder, kept, linked, MEASURES, middle, PAGES, rank, says, sentence, source, stands, under, view, wanted, wideFile } from "../../site/src/country/explore.ts";
import { begins, comparable } from "../../site/scripts/since.mjs";
import { numbersFile } from "../../site/src/country/home.ts";
import { townSlots } from "../../site/src/country/town.ts";

/** Twenty cities, C0 to C19, each with 1,000 more people than the one before, in two counties. */
const N = 20;
const row = (of) => Object.fromEntries(Array.from({ length: N }, (_, i) => [i, of(i)]));
const file = (rows) => ({
  v: FORMAT,
  state: "Somewhere",
  places: {
    city: Array.from({ length: N }, (_, i) => [`c${i}`, `C${i}`, 5000 + 1000 * i, i % 2]),
    town: [],
    county: [["north-county", "North County", 90_000, -1], ["south-county", "South County", 80_000, -1]],
    schools: [["schools/c10", "C10 School District", 900, 0]],
  },
  rows,
  wide: {},
});
const who = (i) => ({ id: `wa/c${i}`, pool: "city", name: `C${i}`, c: `wa/${i % 2 ? "south" : "north"}-county` });
const by = "Office of Counting";
const say = (f, i, want = {}, today = "2026-12-26") => sentence(view(f, who(i), want, today)).join("");
const tax = file({ "tax.city": { y: ["2023", "2024", "2025"], by, r: row((i) => [100, 100 + i, 100 + 10 * i]) } });

test("a sentence never says more than was counted", () => {
  assert.equal(say(tax, 19), "C19’s own property tax is $290 for each resident, the highest of 20 cities in Somewhere.");
  assert.equal(say(tax, 17), "C17’s own property tax is $270 for each resident, the third highest of 20 cities in Somewhere.");
  // 16 of the 19 others have less: 84%.
  assert.match(say(tax, 16), /, more than in 8 of 10 cities in Somewhere\.$/);
  assert.match(say(tax, 10), /, close to the middle of 20 cities in Somewhere\.$/);
  assert.match(say(tax, 4), /, less than in 7 of 10 cities in Somewhere\.$/);
  assert.equal(say(tax, 0), "C0’s own property tax is $100 for each resident, the lowest of 20 cities in Somewhere.");
  assert.match(say(tax, 9, { g: "south-county" }), /^C9’s own property tax is \$190 .* of the other 9 cities in South County\.$/);
});

test("what looks the same when it is printed is the same", () => {
  const f = file({ "water.city": { y: ["2026"], by, r: row((i) => [i < 18 ? 0 : i]) } });
  assert.equal(say(f, 3), "The water system of C3 had no violations of health rules in five years, as in 17 of the other 19 cities in Somewhere.");
  const near = file({ "class.city": { y: ["2025-26"], by, r: {} }, "tax.city": { y: ["2025"], by, r: row((i) => [i === 5 ? 200.4 : 199.6 + (i % 2)]) } });
  assert.equal(rank(view(near, who(5), {}, "2026-12-26")).same, 10, "every second one is $199.60, which is printed as $200");
});

test("a survey can't tell two places apart that are closer than its margin", () => {
  const f = file({ "bill.city": { y: ["2019", "2024"], by, r: row((i) => [2000, 2000 + 20 * i]), m: row(() => [150, 150]) } });
  assert.equal(say(f, 10), "The typical property tax bill in C10 is $2,200 a year. The survey can’t tell it from 19 of the other 19 cities in Somewhere.");
  const top = file({ "bill.city": { y: ["2019", "2024"], by, r: row((i) => [9000, i > 16 ? 10_000 : 3000]), m: row(() => [50, null]) } });
  assert.match(say(top, 18), /^The typical property tax bill in C18 is \$10,000 or more a year, more than in 8 of 10 /, "a limit is no number, so nobody is the highest");
  assert.equal(say(top, 18, { mode: "years" }), "Since 2019, the typical property tax bill in C18 went from $9,000 to $10,000 or more.", "nobody knows how far a limit is from anything");
});

test("a survey says more or less only beyond its margins, and hardly a change only when they are small", () => {
  const f = (now, margin, then = 2000) => file({ "bill.city": { y: ["2019", "2024"], by, worth: [1.25, 1], r: row(() => [then, now]), m: row(() => [margin, margin]) } });
  assert.equal(say(f(4000, 50), 5, { mode: "years" }), "Since 2019, the typical property tax bill in C5 went from $2,000 to $4,000. After inflation, that is 60% more.");
  assert.equal(say(f(2100, 50), 5, { mode: "years" }), "Since 2019, the typical property tax bill in C5 went from $2,000 to $2,100. After inflation, that is 16% less.");
  assert.equal(say(f(2550, 60), 5, { mode: "years" }), "Since 2019, the typical property tax bill in C5 went from $2,000 to $2,550. After inflation, that is hardly a change.");
  assert.equal(say(f(2700, 250), 5, { mode: "years" }), "Since 2019, the typical property tax bill in C5 went from $2,000 to $2,700. The survey can’t say if that is more or less than inflation.", "8% more, and off by more than that");
  assert.equal(say(f(2900, 400), 5, { mode: "years" }), "Since 2019, the typical property tax bill in C5 went from $2,000 to $2,900. The survey can’t say if that is more or less than inflation.");
  assert.equal(say(f(1793, 900, 881), 5, { mode: "years" }), "The survey has $881 for 2019 and $1,793 for 2024 as the typical property tax bill in C5. It is too rough here to say if anything changed.");
});

test("between a number and \"$10,000 or more\" there is no middle", () => {
  const f = (high) => view(file({ "bill.city": { y: ["2024"], by, r: row((i) => [i < 10 ? 8423 : high]), m: row(() => [50]) } }), who(5), {}, "2026-12-26");
  assert.equal(middle(f(10_000), 0), null);
  assert.equal(middle(f(9000), 0), 8711.5);
  const all = view(file({ "bill.city": { y: ["2024"], by, r: row(() => [10_000]), m: row(() => [50]) } }), who(5), {}, "2026-12-26");
  assert.equal(says(all, middle(all, 0)), "$10,000 or more");
});

test("a door holds its number against the middle one of the group that the sentence under it names", () => {
  const door = (f, i = 5) => stands(f, who(i), "taxes", "tax-bill", "2026-12-26", () => true)?.typical, bills = (r) => file({ "bill.city": { y: ["2024"], by, r: row(r), m: row(() => [10]) } });
  const f = bills((i) => [1000 + 100 * i]), v = view(f, who(5), {}, "2026-12-26");
  assert.equal(door(f), `typical ${f.state} town ${says(v, middle(v, 0))}`);
  assert.match(say(f, 5), /cities in Somewhere\.$/, "the sentence names that group");
  assert.equal(door(bills((i) => [i < 10 ? 8423 : 10_000])), undefined, "between a number and a limit there is no middle");
  assert.equal(door(bills((i) => [i === 5 ? 1500 : null])), undefined, "its sentence compares with nobody");
});

test("the middle counts those below $200 in, and those who say nothing about the others out, as over the street", () => {
  const f = (more) => view({ ...file({ "bill.city": { y: ["2019", "2024"], by, r: row((i) => [1000 + 100 * i, 1000 + 100 * i]), m: row(() => [50, 50]) } }), ...more }, who(5), { g: "state" }, "2026-12-26"), usual = middle(f(), 1);
  assert.equal(middle(f({ below: { "bill.city": 4 } }), 1), usual - 200, "four more below move it down by two");
  assert.equal(middle(f({ below: { "bill.city": 4 } }), 0), usual, "their count is of the newest year");
  assert.equal(middle(f({ below: { "bill.city": 100 } }), 1), null, "it can be one of those that have no number");
  assert.equal(middle(f({ apart: { "bill.city": [0, 1] } }), 1), usual + 100);
});

test("a rate turns on its day, without anybody building the page again", () => {
  const f = file({ "sales.city": { y: ["2026-Q4", "2027-Q1"], by, r: row((i) => [i === 6 ? null : 8, i === 4 ? 8.5 : 8]) } });
  assert.equal(say(f, 4), "The sales tax in C4 is 8%, as in 18 of the other 18 cities in Somewhere. On January 1 it goes to 8.5%.");
  assert.equal(say(f, 4, {}, "2027-01-01"), "The sales tax in C4 is 8.5%, the highest of 20 cities in Somewhere. It was 8% until December 31.");
  assert.equal(say(f, 4, { year: "2027-Q1" }), "On January 1, the sales tax in C4 goes from 8% to 8.5%, the highest of 20 cities in Somewhere.");
  assert.equal(say(f, 4, { mode: "years" }), "On January 1, the sales tax in C4 goes up from 8% to 8.5%. It stays the same in 18 of 19 cities in Somewhere.");
  assert.equal(say(f, 4, { mode: "years" }, "2027-02-10"), "On January 1, the sales tax in C4 went up from 8% to 8.5%. It stayed the same in 18 of 19 cities in Somewhere.");
  assert.equal(say(f, 5), "The sales tax in C5 is 8%, as in 18 of the other 18 cities in Somewhere.");
  assert.match(say(f, 6), /^From January 1, the sales tax in C6 is 8%, /, "it has none of its own today");
  const tile = (i, day) => /<strong>([^<]*)<\/strong> <small>([^<]*)</.exec(explorer(f, who(i), day, () => false)).slice(1);
  assert.deepEqual(tile(4, "2026-12-31"), ["8%", "8.5% on Jan 1"], "the tile says what holds today");
  assert.deepEqual(tile(4, "2027-01-01"), ["8.5%", "in a shop"]);
  assert.deepEqual(tile(6, "2026-12-31"), ["8%", "from Jan 1"]);
  const open = (i, day) => /class="ex-span">([^<]*)</.exec(explorer(f, who(i), day, () => false))[1];
  assert.deepEqual([open(6, "2026-12-31"), open(6, "2027-01-01"), open(4, "2026-12-31")], ["from Jan 1", "now", "before and after Jan 1"], "and the tile that is open has the same day as its sentence");
  const day = (i, today) => { const v = view(f, who(i), {}, today); return dayOf(v.rows.y, v.ks, v.k, today); };
  assert.deepEqual([day(6, "2026-12-31"), day(6, "2027-01-01"), day(4, "2026-12-31")], ["from January 1", "", ""], "and so has the picture");
});

test("crime is never the highest or the lowest, a few crimes have no percent, and its changes have no order", () => {
  const f = file({ "violent.city": { y: ["2022", "2025"], by, r: row((i) => [1, 1 + i]), c: row((i) => [5 + i, (5 + i) * (1 + i)]) }, "theft.city": { y: ["2022", "2025"], by, r: row((i) => [20, 10 + i]), c: row((i) => [100 + 20 * i, 50 + 15 * i]) } });
  assert.match(say(f, 19, { m: "violent" }), /, more than in 9 of 10 cities in Somewhere\.$/);
  assert.match(say(f, 0, { m: "violent" }), /, less than in 9 of 10 cities in Somewhere\.$/);
  assert.equal(say(f, 1, { m: "violent", mode: "years" }), "Since 2022, violent crime in C1 went from 1.0 to 2.0 for every 1,000 people. With so few crimes, chance alone can do that.", "6, and then 12");
  assert.equal(say(f, 19, { m: "violent", mode: "years" }), "Since 2022, violent crime in C19 went from 1.0 to 20.0 for every 1,000 people.", "24, and then 480: no chance, and no 1900% either");
  assert.equal(say(f, 2, { m: "theft", mode: "years" }), "Since 2022, property crime in C2 has fallen 40% for each resident.");
});

test("a few officers more or less are no trend, and those with too few stand in no line of changes", () => {
  const f = file({ "police.city": { y: ["2015", "2025"], by, officers: 1, r: row((i) => [2, 2 + (i % 5) / 10]), c: row((i) => [10 + i, 12 + i]) } });
  assert.equal(say(f, 4, { mode: "years" }), "Since 2015, the number of police officers for every 1,000 people in C4 went from 2.0 to 2.4.");
  assert.equal(say(f, 19, { mode: "years" }), "Since 2015, the number of police officers for every 1,000 people in C19 has grown 20%.");
  assert.match(under(view(f, who(19), { mode: "years" }, "2026-12-26")), /^It rose less or stayed the same in 8 of the other 9 cities in Somewhere that had 20 officers or more in 2015\. /);
});

test("what the others did is said by its sign, for each pair of signs", () => {
  /* C0 has the first change, and ten others have the second. In dollars and in points. */
  const said = (mine, theirs, money) => under(view(file({ [money ? "tax.city" : "debt.city"]: { y: ["2015", "2025"], by, ...(money && { worth: [1.25, 1] }), r: row((i) => (i > 10 ? [null, 9] : [80, (i ? theirs : mine) * (money ? 1 : 0.8)])) } }), who(0), { mode: "years" }, "2026-12-26")).replace(/ 11 of 20 have.*/, "");
  /* 80 dollars of 2015 are 100 of 2025, so 100 is no change, and in points 80 is none. */
  for (const [mine, theirs, words] of [[130, 160, "rose more"], [130, 110, "rose less"], [130, 100, "stayed the same"], [130, 70, "fell"], [70, 60, "fell more"], [70, 90, "fell less"], [70, 100, "stayed the same"], [70, 130, "rose"], [100, 130, "rose"], [100, 70, "fell"]])
    for (const money of [true, false]) assert.equal(said(mine, theirs, money), `${money ? "After inflation, it" : "It"} ${words} in all 10 other cities in Somewhere.`, `${mine} beside ${theirs}`);
  assert.equal(said(130, 130, true), "That is an ordinary change among 11 cities in Somewhere.");
  assert.equal(said(100, 100, true), "", "nothing changed anywhere");
});

test("a change is held against everybody who has both years, those with the same change, too", () => {
  /* C0 fell by two, C6 to C9 by one, C1 to C5 not at all, and the others have only one year. */
  const f = file({ "debt.city": { y: ["2015", "2025"], by, r: row((i) => (i > 9 ? [null, 15] : [15, i ? 15 - (i > 5) : 13])) } }), below = (i) => under(view(f, who(i), { mode: "years" }, "2026-12-26"));
  assert.equal(below(0), "It fell less or stayed the same in all 9 other cities in Somewhere.");
  assert.equal(below(6), "That is an ordinary change among 10 cities in Somewhere.", "five stayed the same, three fell as much and one fell more");
});

test("something stayed only when every year between is there and near", () => {
  const debt = (r, y = ["2022", "2023", "2024"]) => say(file({ "debt.city": { y, by, r: row(() => r) } }), 3, { mode: "years" }), over = "the part of every $100 that goes to paying debts in C3";
  assert.equal(debt([5, 5, 5]), `Since 2022, ${over} has stayed at $5.00.`);
  assert.equal(debt([5, 5.1, 5]), `Since 2022, ${over} has stayed close to $5.00.`);
  assert.equal(debt([5, 5.26, 5]), `Since 2022, ${over} went from $5.00 to $5.26 in 2023, and back to $5.00.`);
  assert.equal(debt([5, null, 5]), `T${over.slice(1)} was $5.00 in 2022 and $5.00 in 2024.`, "nobody knows what was between");
  assert.equal(debt([5, 5], ["2019", "2024"]), `T${over.slice(1)} was $5.00 in 2019 and $5.00 in 2024.`, "nor here");
  assert.equal(debt([5, 9, 5]), `Since 2022, ${over} went from $5.00 to $9.00 in 2023, and back to $5.00.`);
  const jobs = (r) => say(file({ "jobs.city": { y: ["2022", "2023", "2024"], by, r: row(() => r), c: row(() => [50, 50, 50]) } }), 3, { mode: "years" });
  assert.equal(jobs([10, 10.05, 10.1]), "Since 2022, the number of full-time workers for every 1,000 people in C3 has hardly changed.");
  assert.equal(jobs([10, null, 10.1]), "Since 2022, the number of full-time workers for every 1,000 people in C3 went from 10.0 to 10.1.");
  const tax_ = say(file({ "tax.city": { y: ["2005", "2010", "2015"], by, worth: [1.2, 1.1, 1], r: row(() => [782, 860, 782]) } }), 3, { mode: "years" });
  assert.equal(tax_, "C3’s own property tax was $782 in 2005 and $782 in 2015 for each resident. After inflation, that is 17% less.");
});

test("four of five are said as four of five", () => {
  const f = file({ "tax.city": { y: ["2021", "2025"], by, worth: [1, 1], r: { 0: [100, 90], 1: [100, 95], 2: [100, 96], 3: [100, 97], 4: [100, 98], 5: [100, 80] } } });
  assert.match(under(view(f, who(0), { mode: "years" }, "2026-12-26")), /^After inflation, it fell less in 4 of the other 5 cities in Somewhere\./);
});

test("where a survey can't tell, or for crimes, nobody has a place in the list", () => {
  const list = (id, more) => inOrder(view(file({ [`${id}.city`]: { y: ["2024"], by, r: row((i) => [100 + (i >> 1)]), ...more } }), who(4), { m: id }, "2026-12-26")).map((o) => o.place);
  assert.deepEqual(list("tax").slice(0, 5), [1, 1, 3, 3, 5], "those with the same number share one");
  assert.ok(list("bill", { m: row(() => [5]) }).every((p) => p === undefined));
  assert.ok(list("violent", { c: row(() => [500]) }).every((p) => p === undefined));
});

test("what came back to where it began didn't stay there", () => {
  const few = { ...file({}), places: { ...file({}).places, city: row((i) => [`c${i}`, `C${i}`, 900 + i, i % 2]) } };
  few.places.city = Object.values(few.places.city);
  few.rows = { "theft-few.city": { y: ["2022", "2023", "2024", "2025"], by, r: row((i) => (i ? [1, 1, 1, 1] : [1, 5, 10, 1])) } };
  assert.equal(say(few, 0, { mode: "years" }), "Since 2022, the number of thefts and break-ins in C0 went from 1 to 10 in 2024, and back to 1.");
  assert.equal(say(few, 1, { mode: "years" }), "Since 2022, the number of thefts and break-ins in C1 has stayed at 1.");
  const f = file({ "debt.city": { y: ["2015", "2019", "2024"], by, r: row((i) => (i ? [1.6, 1.62, 1.6] : [1.6, 15.9, 1.6])) }, "tax.city": { y: ["2015", "2019", "2024"], by, worth: [1.3, 1.2, 1], r: row(() => [100, 250, 130]) } });
  assert.match(say(f, 0, { m: "debt", mode: "years" }), / went from \$1\.60 to \$15\.90 in 2019, and back to \$1\.60\.$/);
  assert.equal(say(f, 3, { m: "tax", mode: "years" }), "Since 2015, C3’s own property tax went from $100 to $250 in 2019, and then to $130 for each resident. After inflation, that is about as much as in 2015.");
});

test("an amount through the years is in the dollars that people paid, and less only after inflation", () => {
  const f = file({ "tax.city": { y: ["2002", "2012", "2025"], by, worth: [1.8, 1.4, 1], r: row((i) => [423, 600, 700 + 20 * i]) } }), years = { mode: "years" };
  assert.equal(say(f, 14, years), "Since 2002, C14’s own property tax went from $423 to $980 for each resident. After inflation, that is 29% more.");
  assert.equal(say(f, 0, years), "Since 2002, C0’s own property tax went from $423 to $700 for each resident. After inflation, that is 8% less.");
  assert.equal(say(f, 3, years), "Since 2002, C3’s own property tax went from $423 to $760 for each resident. After inflation, that is about as much as in 2002.", "the year between was a tenth higher");
  assert.match(say(f, 14, { year: "2002" }), /^In 2002, C14’s own property tax was \$423 for each resident/, "a past year has what was really paid");
  assert.equal(under(view(f, who(14), years, "2026-12-26")), "After inflation, it rose less or fell in 7 of 10 cities in Somewhere.");
  assert.equal(under(view(f, who(0), years, "2026-12-26")), "After inflation, it fell less or rose in all 19 other cities in Somewhere.");
  assert.deepEqual([0, 2].map((k) => Math.round(kept(view(f, who(14), years, "2026-12-26"), k))), [423, 761], "and the picture has what inflation alone would have made of it");
  const big = file({ "spend.city": { y: ["2010", "2024"], by, worth: [1.5, 1], r: row(() => [100, 900]) } });
  assert.match(say(big, 5, years), /went from \$100 to \$900 for each resident\. After inflation, that is 6 times as much\.$/);
});

test("a county with \"more\" in its name turns no comparison around", () => {
  const f = file({ "tax.city": { y: ["2024", "2025"], by, worth: [1, 1], r: row((i) => [100, 110 + 2 * i]) } });
  f.places.county = [["westmoreland-county", "Westmoreland County", 9e4, -1], ["lessing-county", "Lessing County", 8e4, -1]];
  const of = (i, g) => under(view(f, { ...who(i), c: `wa/${g}` }, { mode: "years", g }, "2026-12-26"));
  assert.match(of(2, "westmoreland-county"), /^After inflation, it rose more in 8 of the other 9 cities in Westmoreland County\./);
  assert.match(of(17, "lessing-county"), /^After inflation, it rose less in 8 of the other 9 cities in Lessing County\./);
});

test("spending says in the sentence that construction isn't in it", () => {
  const f = file({ "spend.city": { y: ["2023", "2024"], by, bare: 1, worth: [1, 1], r: row((i) => [2000, 1000 + 100 * i]) } });
  assert.match(say(f, 5), /^Without construction, C5 spends \$1,500 a year for each resident/);
  assert.equal(say(f, 5, { mode: "years" }), "Since 2023, what C5 spends, not counting construction, went from $2,000 to $1,500 for each resident. After inflation, that is 25% less.");
  assert.match(say(f, 5, { year: "2023" }), /^In 2023, without construction, C5 spent \$2,000 a year/);
  assert.deepEqual(source(view(f, who(5), {}, "2026-12-26")).map((s) => s.slice(0, 18)), ["Office of Counting", "What it builds and"]);
});

test("its size is from half as many people to twice as many, and where they are too few there is no such button", () => {
  /* 5,000 to 24,000 people. C10 has 15,000, so everybody from C3 on is of its size, and C0 has only C0 to C5. */
  assert.deepEqual(view(tax, who(10), { g: "its-size" }, "2026-12-26").g.idx, Array.from({ length: 17 }, (_, i) => i + 3));
  assert.deepEqual(view(tax, who(0), {}, "2026-12-26").gs.map((g) => g.id), ["state", "county"], "five others are too few");
  const far = { ...tax, rows: { "bill.city": { ...tax.rows["tax.city"], us: 1 }, "spend.city": { ...tax.rows["tax.city"], us: 1 } }, wide: { city: { 0: [97, "bill"] } } }, buttons = (m) => view(far, who(0), { m }, "2026-12-26").gs.map((g) => g.id);
  assert.deepEqual(buttons("bill"), ["state", "county", "wide"]);
  assert.deepEqual(buttons("spend"), ["state", "county"], "the file of its size has no spending, so no button leads there");
  assert.equal(wideFile(view(far, who(0), { m: "bill" }, "2026-12-26"), far), "/homes/explore/city-97.json");
  /* A plain count of a small place has no other group. Where the country has too few, too, the number isn't offered. */
  const few = { y: ["2025"], by, us: 1, r: row((i) => (i < 6 ? [i] : [null])) }, small = { ...tax, rows: { "tax.city": tax.rows["tax.city"], "theft-few.city": few }, wide: { city: { 0: [97, "theft-few"] } } };
  assert.deepEqual(held(small, who(0)).map((m) => m.id), ["tax", "theft-few"]);
  assert.deepEqual(held(small, who(1)).map((m) => m.id), ["tax"]);
  assert.equal(sentence(view(small, who(0), { m: "theft-few" }, "2026-12-26")).join(""), "Police in C0 counted 0 thefts and break-ins in 2025.", "until the file is there it stands alone");
  const wide = { v: FORMAT, places: Array.from({ length: 12 }, (_, i) => [i ? `or/o${i}` : "wa/c0", `O${i}`, 5000]), rows: { "theft-few": { ...few, r: Object.fromEntries(Array.from({ length: 12 }, (_, i) => [i, [i]])) } } };
  assert.match(sentence(view(small, who(0), { m: "theft-few" }, "2026-12-26", wide)).join(""), /^Police in C0 counted 0 thefts and break-ins in 2025, less than in 9 of 10 cities of its size in the country\.$/);
});

test("a light has a link only when its own page has that number, too", () => {
  /* C0 has only five others of its size, so a plain count of it is offered nowhere, and C10 has enough. */
  const few = { y: ["2025"], by, r: row((i) => [i]) }, f = file({ "tax.city": { ...tax.rows["tax.city"], r: row((i) => (i === 7 ? [null, null, null] : [1, 2, 3])) }, "theft-few.city": few });
  const counts = view(f, who(10), { m: "theft-few" }, "2026-12-26"), taxes = view(f, who(10), { m: "tax" }, "2026-12-26");
  assert.deepEqual([linked(f, counts, 12), linked(f, counts, 0)], [true, false]);
  assert.deepEqual([linked(f, taxes, 0), linked(f, taxes, 7)], [true, false]);
});

test("its size needs ten others with a number for the same year", () => {
  /* C10 has only 2024, and everybody else only 2025. */
  const f = file({ "spend.city": { y: ["2024", "2025"], by, us: 1, worth: [1, 1], r: row((i) => (i === 10 ? [500, null] : [null, 400 + i])) } });
  assert.deepEqual(view(f, who(10), {}, "2026-12-26").gs.map((g) => g.id), ["state"], "no button leads to a line of one");
  assert.ok(view(f, who(11), {}, "2026-12-26").gs.some((g) => g.id === "size"));
  /* A year that nobody of its size shares isn't offered beside them. */
  const g = file({ "spend.city": { y: ["2023", "2024", "2025"], by, worth: [1, 1, 1], r: row((i) => (i === 10 ? [450, 500, 550] : [null, 400 + i, 410 + i])) } });
  assert.deepEqual(view(g, who(10), { g: "its-size", mode: "years" }, "2026-12-26").ks, [1, 2]);
});

test("only the pages that are said to have an explorer have one, and no link leads to any other", () => {
  const f = file({ "tax.city": tax.rows["tax.city"], "tax.county": { y: ["2025"], by, r: { 0: [477] } }, "student.schools": { y: ["2023-24"], by, r: { 0: [9000] } } });
  const has = (id, kind) => /id="numbers"/.test(townSlots({ card: { id, name: "X", kind, state: "wa", county: "", population: 90_000, website: "", squares: { officials: {}, budget: {}, laws: {}, meetings: {}, spending: {}, audits: {}, elections: {} }, leads: [], lit: 0 }, own: { a: [["people", "**900**.", "July 2025", "Census Bureau", "", "", "", ""]], none: [], names: [], state: "Washington" }, today: "2026-12-26", numbers: f }).town);
  assert.deepEqual([has("wa/c3", "city"), has("wa/north-county", "county"), has("wa/schools/c10", "school")], ["city", "county", "schools"].map((pool) => PAGES.includes(pool)));
});

test("a number of another body says whose it is, also when both have one name", () => {
  const f = file({ "tax.city": tax.rows["tax.city"], "student.schools": { y: ["2023-24"], by, r: { 0: [24_901], 1: [9000] } } });
  f.places.schools = [["c10-town", "C10", 900, 0], ["schools/c11", "C11 School District", 900, 0]]; f.places.town = [["c10-town", "C10", 9000, 0]];
  const at = (i, s) => view(f, { ...who(i), s }, { m: "student" }, "2026-12-26"), page = (i, s) => explorer(f, { ...who(i), s }, "2026-12-26", () => false, "schools");
  assert.match(sentence(at(10, "wa/c10-town")).join(""), /^The Town of C10 spends \$24,901 a year on each student/);
  assert.equal(at(10, "wa/c10-town").label, "Town of C10");
  assert.match(page(10, "wa/c10-town"), /<p class="ex-whose">Town of C10<\/p>/);
  assert.match(page(11, "wa/schools/c11"), /<p class="ex-whose">C11 School District<\/p>/);
  assert.doesNotMatch(explorer(tax, who(3), "2026-12-26", () => false), /ex-whose/, "its own numbers need no name");
});

test("a line opens on the last year that most places have, and a gap stays a gap", () => {
  const f = file({ "jobs.city": { y: ["2022", "2025"], by, r: row((i) => [5 + i, i < 6 ? 9 + i : null]) } });
  assert.match(say(f, 3), /^In 2022, C3 had 8\.0 full-time workers/);
  assert.equal(address(view(f, who(3), { mode: "years" }, "2026-12-26")), "public-jobs/since-2022/somewhere");
  assert.equal(view(f, who(9), { mode: "years" }, "2026-12-26").mode, "line", "one year has no line through the years");
});

test("the address of a view opens the same view, and any other address nothing", () => {
  for (const want of [{}, { mode: "years" }, { g: "its-size" }, { mode: "years", year: "2024", g: "north-county", pick: "c4" }]) {
    const v = view(tax, who(10), want, "2026-12-26");
    assert.equal(address(view(tax, who(10), wanted("#" + address(v)), "2026-12-26")), address(v));
  }
  assert.equal(address(view(tax, who(10), { mode: "years", year: "2024", g: "north-county", pick: "c4" }, "2026-12-26")), "property-tax/since-2023-to-2024/north-county/c4");
  for (const other of ["", "#add", "#budget", "#no-crime", "#receipt", "#ask"]) assert.equal(wanted(other), undefined, other);
  // It can count from a later year, and somebody can cut it off in the middle of a sign.
  assert.match(sentence(view(tax, who(10), wanted("#property-tax/since-2024/somewhere"), "2026-12-26")).join(""), /^Since 2024, C10’s own property tax went from \$110 to \$200/);
  assert.equal(address(view(tax, who(10), wanted("#property-tax/since-2024/somewhere"), "2026-12-26")), "property-tax/since-2024/somewhere");
  assert.equal(wanted("#property-tax/in-2025/%").m, "tax");
  // An old address with something that is gone still opens the number.
  assert.equal(address(view(tax, who(10), wanted("#property-tax/in-1999/nowhere/nobody"), "2026-12-26")), "property-tax/in-2025/somewhere");
});

test("a number that a place doesn't have is its county's or its schools', by their name", () => {
  const f = file({ "vote.county": { y: ["2020", "2024"], by, r: { 0: [80, 70], 1: [60, 65] } }, "student.schools": { y: ["2023-24"], by, r: { 0: [15_000] } } });
  const w = { ...who(10), s: "wa/schools/c10" };
  assert.deepEqual(held(f, w).map((m) => m.id), ["student", "vote"]);
  assert.match(sentence(view(f, w, { m: "vote" }, "2026-12-26")).join(""), /^70% of registered voters in North County voted in 2024/);
  assert.match(sentence(view(f, w, { m: "student" }, "2026-12-26")).join(""), /^C10 School District spends \$15,000 a year on each student/);
  assert.deepEqual(held(f, { id: "wa/nowhere", pool: "city", name: "Nowhere" }), []);
  assert.equal(explorer(f, { id: "wa/nowhere", pool: "city", name: "Nowhere" }, "2026-12-26", () => true), "", "nothing to show is no explorer");
});

test("a tile leads to its answer where there is one, and to its view where there is none", () => {
  const link = (there) => /<a class="ex-tile"[^>]* href="([^"]*)"/.exec(explorer(tax, who(3), "2026-12-26", there))[1];
  assert.equal(link((ask, id) => ask === "property-tax" && id === "wa/c3"), "/wa/c3/ask/property-tax");
  assert.equal(link(() => false), "#property-tax");
});

test("the page of a town is as before without its file, or with one of another format", () => {
  assert.equal(numbersFile("wa/c3"), "/homes/explore/wa.json");
  const card = { id: "wa/c3", name: "C3", kind: "city", state: "wa", county: "wa/south-county", population: 8000, website: "", squares: { officials: {}, budget: {}, laws: {}, meetings: {}, spending: {}, audits: {}, elections: {} }, leads: [], lit: 0 };
  const own = { a: [["people", "**8,000** in July 2025.", "July 2025", "Census Bureau", "", "", "", ""]], none: [], names: [{ id: "wa/south-county", name: "South County" }], state: "Washington", does: "City" };
  const page = (numbers, more = {}) => townSlots({ card: { ...card, ...more }, own, today: "2026-12-26", numbers }).town;
  const plain = page(undefined);
  assert.doesNotMatch(plain, /id="numbers"/);
  assert.equal(page({ ...tax, v: "another" }), plain);
  assert.match(page(tax), /<\/section><section class="ex[^"]*" id="numbers"/, "right under the town at night");
  assert.match(page(tax), /<p class="ex-say">C3’s own property tax is <span class="n">\$130<\/span>/);
});

test("what stands right under an opening starts with something else, by the kind of opening and never by how a number looks", () => {
  const card = { id: "wa/c3", name: "C3", kind: "city", state: "wa", county: "wa/south-county", population: 8000, website: "", squares: { officials: {}, budget: {}, laws: {}, meetings: {}, spending: {}, audits: {}, elections: {} }, leads: [], lit: 3 };
  const line = (ask, say, all = "") => [ask, say, "2024", by, all, "", "", ""], names = [{ id: "wa/schools/c10", name: "C10 School District" }, { id: "wa/south-county", name: "South County" }];
  const lines = { card, today: "2026-12-26", own: { a: [line("tax-bill", "**$3,000** a year.", "$2,000"), line("sales-tax", "The sales tax is **8.8%**.")], none: [], names, s: "wa/schools/c10", c: "wa/south-county", state: "Somewhere", does: "City" }, schools: { a: [line("students", "**900** students in fall 2025."), line("per-student", "**$20,963** a year.", "$15,000")], none: [], names: [], state: "Somewhere", does: "School" } };
  const f = file({ "sales.city": { y: ["2026-Q4", "2027-Q1"], by, r: row(() => [8.8, 8.9]) }, "bill.city": { y: ["2024"], by, r: row((i) => [i === 4 ? 10_000 : 1000 * i]), m: row(() => [50]) }, "student.schools": { y: ["2023-24"], by, r: { 0: [20_963] } }, "pupils.schools": { y: ["2015", "2020", "2025"], by, r: { 0: [1000, 850, 900] } } });
  const first = (scene, more = {}) => { const html = townSlots({ ...lines, numbers: f, scenes: [{ head: "", line: "", set: ["explore/wa", "bill.city", "2024"], me: 3, own: "", unit: "", from: by, when: "", ...scene }], ...more }).town, text = (h) => h.replace(/<[^>]+>/g, "").trim(); return [text(/ex-top"><p class="ex-say">(.*?)<\/p>/.exec(html)[1]), /name="room" value="(\w+)" data-ask="([\w-]+)"[^>]* checked/.exec(html)?.slice(1).join(" ")]; };
  const parts = [{ name: "state", cents: 60 }, { name: "local", cents: 40 }];
  assert.deepEqual(first({ kind: "sales.up", day: "2027-01-01", ask: "sales-tax" }), ["The typical property tax bill in C3 is $3,000 a year, less than in 8 of 10 cities in Somewhere.", "taxes tax-bill"]);
  assert.deepEqual(first({ kind: "dollar.schools", dollar: { into: "schools", parts } }), ["C10 School District had 900 students in fall 2025, and 850 in fall 2020.", "schools students"]);
  assert.deepEqual(first({ kind: "dollar.tax", dollar: { parts } }), ["The typical property tax bill in C3 is $3,000 a year, less than in 8 of 10 cities in Somewhere.", "taxes tax-bill"]);
  // The survey prints no bill above $10,000, and the door says it as well as the sentence.
  const rich = { card: { ...card, id: "wa/c4", name: "C4" }, own: { ...lines.own, a: [line("tax-bill", "**$10,000 or more** a year.", "$2,000"), lines.own.a[1]] } };
  assert.match(first({ kind: "sales.up", day: "2027-01-01", ask: "sales-tax" }, rich).join(" | "), /^The typical property tax bill in C4 is \$10,000 or more a year.* \| taxes tax-bill$/);
  const street = townSlots({ ...lines, ...rich, numbers: f, scenes: [{ kind: "sales.up", day: "2027-01-01", ask: "sales-tax", head: "", line: "", set: ["explore/wa", "bill.city", "2024"], me: 4, own: "", unit: "", from: by, when: "" }] }).town;
  assert.match(street, /<span class="lap">\$10,000\+<\/span><span class="pho">\$10K\+<\/span>/, "six buildings have to stand beside each other on a phone");
});

test("the students of a district are counted in two years, and nobody is compared", () => {
  const f = (r) => file({ "pupils.schools": { y: ["2015", "2020", "2025"], by, r: { 0: r } } }), w = { ...who(10), s: "wa/schools/c10" }, told = (r, want = {}) => sentence(view(f(r), w, { m: "pupils", ...want }, "2026-12-26")).join("");
  assert.equal(told([13_000, 11_721, 12_815]), "C10 School District had 12,815 students in fall 2025, and 11,721 in fall 2020.");
  assert.equal(told([13_000, null, 12_815]), "C10 School District had 12,815 students in fall 2025.");
  assert.equal(told([null, null, 1]), "C10 School District had 1 student in fall 2025.");
  assert.equal(told([13_000, 11_721, 12_815], { year: "2020" }), "C10 School District had 11,721 students in fall 2020, and 13,000 in fall 2015.");
  assert.deepEqual(view(f([1, 2, 3]), w, { m: "pupils" }, "2026-12-26").gs.map((g) => g.id), ["state"], "districts with as many students have as many students");
});

test("the buildings are the tabs: each has its own numbers, and opens the one that stands on it", () => {
  const rows = (id, n) => ({ [`${id}.city`]: { y: ["2023", "2024", "2025"], by, r: row((i) => [n, n, n + i]) } });
  const f = file({ ...rows("tax", 500), ...rows("bill", 3000), ...rows("spend", 2000), ...rows("jobs", 9), ...rows("theft", 20) });
  const html = (open, sign) => explorer(f, who(4), "2026-12-26", () => false, open, (room) => (room === open ? sign : undefined));
  const groups = (h) => Object.fromEntries([...h.matchAll(/<div class="ex-what( solo)?" data-of="(\w+)">(.*?)<\/div>/g)].map(([, solo, of, tiles]) => [of, [!!solo, ...[...tiles.matchAll(/data-m="([\w-]+)"/g)].map(([, m]) => m)]]));
  const now = (h) => /data-m="([\w-]+)"[^>]* aria-current="true"/.exec(h)[1];
  assert.deepEqual(groups(html("hall")), { taxes: [false, "tax", "bill"], hall: [false, "spend", "jobs"], police: [true, "theft"] });
  assert.equal(now(html("hall", "spending")), "spend");
  assert.equal(now(html("taxes", "tax-bill")), "bill", "the building says the bill, so it opens the bill");
  assert.equal(now(html("taxes", "sales-tax")), "tax", "it has no sales tax, so its first number opens");
  assert.equal(now(html("police", "property-crime-rate")), "theft");
  assert.equal(now(html("hall", "staff")), "jobs", "the building has the rate, too, as the explorer prints it");
  assert.match(html("hall", "spending"), /^<section class="ex tabbed" /);
  assert.match(html("police"), /^<section class="ex" /, "one number has nothing to choose from");
  // Each of the others has its sentence ready, for a press before the program is there.
  const ready = [...explorer(f, who(4), "2026-12-26", () => false, "hall", (room) => ({ taxes: "tax-bill" })[room]).matchAll(/ex-top ex-first" data-of="(\w+)"><p class="ex-say">([^<]*)/g)].map(([, room, says]) => `${room}: ${says}`);
  assert.deepEqual(ready, ["taxes: The typical property tax bill in C4 is ", "police: Police in C4 counted "]);
  // City hall is open and has none, so every number is in sight.
  assert.match(html("water"), /^<section class="ex tabbed all" /);
});

test("years from before a changed count don't stand beside the newest one", () => {
  assert.deepEqual(["2020-21", "FY2026", "2024", "2025-07-01", "1999-00"].map(begins), ["2020-07-01", "2026-01-01", "2024-01-01", "2025-07-01", "1999-07-01"]);
  const years = ["2015-16", "2018-19", "2020-21", "2024-25"];
  assert.deepEqual(comparable(years, []), years);
  assert.deepEqual(comparable(years, ["2020-07-01"]), ["2020-21", "2024-25"], "the marked year is the first of the new ones");
  assert.deepEqual(comparable(years, ["2020-07-01", "2022-07-01"]), ["2024-25"]);
  assert.deepEqual(comparable(years, ["2025-07-01"]), years, "a district that joined after the newest number is in none of them");
});

test("the word for a group comes from who is in it", () => {
  const kinds = (letters, i = 3, g = "") => { const v = view({ ...structuredClone(tax), kinds: { city: letters } }, who(i), { g }, "2026-12-26"); return [v.g.of, v.usual]; };
  // The middle one is a town in a reader's words, whatever the state calls it.
  assert.deepEqual(kinds("c".repeat(20)), ["cities in Somewhere", "typical Somewhere town"]);
  assert.deepEqual(kinds("v".repeat(20)), ["villages in Somewhere", "typical Somewhere town"]);
  assert.deepEqual(kinds("cv".repeat(10)), ["cities and villages in Somewhere", "typical Somewhere town"]);
  assert.deepEqual(kinds("cv".repeat(10), 3, "south-county"), ["villages in South County", "typical town in South County"], "every second one is in the south, and those are the villages");
  assert.deepEqual(kinds("cttvb".repeat(4)), ["cities, towns, villages and boroughs in Somewhere", "typical Somewhere town"]);
  // New York has towns that are something else than its cities and villages, and "typical New York city" would be New York City. Ohio's townships are no towns.
  const beside = (letter, pool = "city") => { const f = { ...structuredClone(tax), kinds: { city: "cv".repeat(10), town: letter.repeat(20) } }; f.places.town = Array.from({ length: 20 }, (_, i) => [`t${i}`, `T${i}`, 5000 + i, 0]); f.rows["tax.town"] = f.rows["tax.city"]; return view(f, { ...who(3), id: pool === "town" ? "wa/t3" : "wa/c3", pool }, {}, "2026-12-26").usual; };
  assert.deepEqual([beside("t"), beside("t", "town"), beside("s"), beside("s", "town")], ["typical Somewhere city or village", "typical Somewhere town", "typical Somewhere town", "typical Somewhere township"]);
  // One in forty says nothing about a group, except on its own page.
  const many = { ...file({ "tax.city": { ...tax.rows["tax.city"], r: Object.fromEntries(Array.from({ length: 40 }, (_, i) => [i, [1, 2, i]])) } }), kinds: { city: "c".repeat(39) + "v" } };
  many.places.city = Array.from({ length: 40 }, (_, i) => [`c${i}`, `C${i}`, 5000, 0]);
  assert.deepEqual([3, 39].map((i) => view(many, who(i), {}, "2026-12-26").g.of), ["cities in Somewhere", "cities and villages in Somewhere"]);
  // Tensas Parish stands among the counties of the country.
  const parish = { ...file({ "bill.county": { y: ["2024"], by, us: 1, r: { 0: [221] } } }), kinds: { county: "pp" }, wide: { county: { 0: [1, "bill"] } } }, one = { id: "la/north-county", pool: "county", name: "North County" };
  const country = { v: FORMAT, places: [["la/north-county", "North County, LA", 4000], ...Array.from({ length: 30 }, (_, i) => [`tx/k${i}`, `K${i} County, TX`, 4000 + i])], kinds: `p${"n".repeat(30)}`, rows: { bill: { y: ["2024"], by, us: 1, r: Object.fromEntries(Array.from({ length: 31 }, (_, i) => [i, [221 + 10 * i]])) } } };
  assert.equal(sentence(view(parish, one, { g: "wide" }, "2026-12-26", country)).join(""), "The typical property tax bill in North County is $221 a year, the lowest of 31 counties and parishes of its size in the country.");
});

test("one school system of several never speaks for its county, and two of one name have their county behind it", () => {
  const f = file({ "student.schools": { y: ["2023-24"], by, r: { 0: [12_000], 1: [17_880], 2: [14_829], 3: [18_267], 4: [22_282], 5: [12_927] } } });
  f.places.schools.push(["north-county", "Chapel Hill City Schools", 9000, -1], ["north-county/north-county-schools", "North County Schools", 6000, 0], ["schools/w-north-county", "Washington School District, North County", 700, 0], ["schools/w-south-county", "Washington School District, South County", 800, 1], ["south-county", "South County school system", 9000, -1]);
  const at = (w) => view(f, w, { m: "student" }, "2026-12-26"), north = at({ id: "nc/north-county", pool: "county", name: "North County" }), twin = at({ id: "nc/schools/w-north-county", pool: "schools", name: "Washington School District" });
  assert.match(sentence(north).join(""), /^Chapel Hill City Schools spends \$17,880 a year on each student/);
  assert.deepEqual([north.whose, north.label], ["Chapel Hill City Schools", "Chapel Hill City Schools"], "its name stands over the number and at the light, too");
  assert.match(sentence(at({ id: "nc/south-county", pool: "county", name: "South County" })).join(""), /^The South County school system spends \$12,927 /);
  assert.match(sentence(twin).join(""), /^Washington School District in North County spends \$18,267 /);
  assert.deepEqual([twin.whose, twin.label], ["", "Washington School District, North County"]);
  assert.match(sentence(at({ id: "nc/c4", pool: "city", name: "C4", s: "nc/schools/w-south-county" })).join(""), /^Washington School District in South County spends/);
});

test("a link leads to the same number, and never to the one of another office", () => {
  const wide = (own, m = { id: "police" }) => ({ places: [["wa/a", "A, WA", 3000], ["or/b", "B, OR", 3000]], pool: "city", m, rows: { by, y: [], r: {}, ...own } }), f = file({}), to = (v) => [0, 1].map((i) => linked(f, v, i));
  assert.deepEqual(to(wide({ own: "wa" })), [false, true], "Washington counts officers, and the Census Bureau everybody who works for the police");
  assert.deepEqual(to(wide({})), [true, true]);
  assert.deepEqual(to(wide({}, { id: "theft-few", few: true })), [false, false], "nobody knows here whether a page of another state has a plain count");
});

test("the page says which limit it uses", () => {
  const note = (id, rows) => source({ m: MEASURES.find((m) => m.id === id), rows: { by, ...rows }, pool: "schools" })[1];
  assert.match(note("grad", { least: 10 }), /Classes of fewer than 10 students aren’t in it\.$/);
  assert.match(note("grad", { hides: 1 }), /The state hides the rate of small classes\.$/);
  assert.equal(note("grad", {}), "Each state sets its own rules for a diploma.", "no limit is known, and none is said");
  for (const id of ["student", "class"]) assert.match(note(id, {}), /Districts with fewer than 50 students aren’t in it\.$/);
});

test("the newest number is said beside an older one only where too few others have it, and never to somebody who chose the older year", () => {
  const says = (n, want = {}) => under(view(file({ "jobs.city": { y: ["2022", "2025"], by, r: row((i) => [4 + i / 10, i < n || i === 5 ? 5 + i / 10 : null]), c: row(() => [50, 50]) } }), who(5), { m: "jobs", ...want }, "2026-12-27"));
  assert.match(says(3), /In 2025 it was 5\.5, and too few others were counted\./, "four of nineteen have the newest one");
  assert.doesNotMatch(says(19), /too few/);
  assert.doesNotMatch(says(19, { year: "2022" }), /too few/, "somebody chose 2022, and everybody has 2025");
});
