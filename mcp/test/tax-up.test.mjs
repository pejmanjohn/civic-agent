// "Why is my property tax going up?" without a database: what somebody reads for each thing we can know.
import assert from "node:assert/strict";
import { readdirSync, readFileSync, existsSync } from "node:fs";
import { test } from "node:test";
import { OFFICE, taxWhy } from "../src/tax-up.ts";
import { receiptTopic } from "../src/receipt-answer.ts";
import { moved, riseHtml } from "../../site/src/country/rise.ts";

const lead = "The property tax rate in Riverton went up 14% from 2025 to 2026.";
const then =
  "The typical bill in Riverton went from $2,000 to $3,000 in the five years to 2024. That’s more than inflation.";
const rows = [
  { name: "Riverton Schools", change: 0.2, cents: 60 },
  { name: "Riverton", change: 0.004, cents: 30 },
];
const book = (
  rise,
  {
    id = "zz/riverton",
    kind = "city",
    rules = [],
    say = `${lead} ${then}`,
    source = "zz/taxes",
    receipt,
  } = {},
) => {
  const fact = {
    id: "tax-up",
    question: "Why is property tax going up in Riverton?",
    say,
    short: "14%",
    label: "higher property tax rate",
    source,
    by: "Zed Department of Revenue",
    url: "https://zed.gov/rates",
    through: "2026-12-31",
    rise: { lead: lead.length, note: lead.length, ...rise },
  };
  return {
    id,
    kind,
    name: "Riverton",
    place: { stateName: "Zed", county: "" },
    laws: {
      all: rules.map(([rule, title]) => ({
        id: rule,
        title,
        text: "",
        status: "done",
        date: "2020-01-01",
        retrieved: "2026-12-25",
        leaves_out: "",
      })),
      sales: [],
      place: { id, kind },
      today: "2026-12-25",
    },
    fact: (x) => (x === fact.id ? fact : x === "receipt" ? receipt : undefined),
  };
};
const rates = (whole, more = {}) => ({
  rates: { of: "rate", was: "2025", now: "2026", whole, rows, ...more },
});

test("only a rate that went up, and is known whole, sets a limit for a higher bill", () => {
  const ask = (rise) => taxWhy.tell(book(rise)).rise.ask;
  assert.match(ask(rates(0.14)), /by more than 14%/);
  for (const rise of [rates(0.004), rates(-0.08), rates(undefined), {}])
    assert.doesNotMatch(ask(rise), /more than/);
});
test("a rate that fell leaves room for the value to rise, and the page says how much", () => {
  const say = (whole, value) => taxWhy.tell(book(rates(whole, { value }))).rise.home[0].say;
  assert.match(
    say(-0.56, 1.38),
    /only where the home’s taxed value rose by more than 127%\. All taxed values in Riverton went up 138%, new homes included\./,
  );
  assert.match(
    say(0.004, 0.027),
    /^If it went up, your bill goes up with it\. All taxed values in Riverton went up 3%/,
  );
  assert.match(say(0.14, -0.005), /stayed about the same, new homes included/);
});
test("the first sentence is the answer, and its number is marked", () => {
  const t = taxWhy.tell(book(rates(0.14)));
  assert.equal(t.say, lead.replace("14%", "**14%**"));
  assert.deepEqual(t.rise.more, { what: "Over five years", say: then });
  assert.match(t.line, /Riverton Schools: up 20%, 60 cents of each dollar\. Riverton: up 0\.4%, 30 cents/);
});
test("under How we know stands who counted each part", () => {
  const t = taxWhy.tell(
    book({
      ...rates(0.14, { by: "Zed Department of Revenue", value: 0.02 }),
      bill: { way: "more", was: 1, now: 2 },
    }),
  );
  assert.match(
    t.rise.how,
    /^The tax rates from 2025 to 2026 come from the Zed Department of Revenue\..*divided by the rate\..*Census Bureau.*in the state’s law\./,
  );
  assert.equal(t.as_of, "2025 to 2026");
});
test("every year and every number has its source there, also when the bill comes first", () => {
  const bill = { way: "more", was: 1, now: 2 };
  const receipt = { by: "Zed Board of Taxes", receipt: { year: "2024" } };
  const by = { by: "Zed Department of Revenue" };
  const tell = (rise, more) => taxWhy.tell(book({ ...rise, bill }, more));
  // The typical bill is five years apart. Once the line under it said 2024, with rates of 2025 and 2026 below it.
  const first = tell(rates(undefined, by), { source: "us/about-people-and-homes" });
  assert.equal(first.as_of, "2019 to 2024");
  assert.match(first.rise.how, /tax rates from 2025 to 2026 come from the Zed Department/);
  assert.equal(first.rise.more.what, "The tax rates");
  // Bills that come a year after the tax, and cents of an older receipt.
  const later = tell(rates(0.14, { ...by, later: true, dollar: "2024" }), { receipt });
  assert.equal(later.as_of, "2025 and 2026 bills");
  assert.match(
    later.rise.how,
    /^The tax rates on the 2025 and 2026 bills come .* The cents of each dollar come from the Zed Board of Taxes, for the 2024 bills\./,
  );
  assert.match(tell(rates(0.14, { ...by, dollar: "2024" }), { receipt }).rise.how, /Taxes, for 2024\./);
  assert.match(
    tell(rates(0.14, { ...by, printed: [1, 2] })).rise.how,
    /cents are each one’s part of the whole/,
  );
  // New York's schools charge from summer to summer.
  const rows = [{ name: "Riverton Schools", change: 0.2, year: "2026-27" }];
  const levy = tell(rates(undefined, { ...by, of: "levy", rows }));
  assert.equal(levy.as_of, "2025 to 2026-27");
  assert.match(levy.rise.how, /^What each one charged from 2025 to 2026-27 comes from the Zed Department/);
  // California's law is as old as today, and not as old as the bills.
  const law = tell({}, { source: "zz/taxes-rules", rules: [["yearly-rise", "Two percent a year at most"]] });
  assert.equal(law.as_of, "2026");
  const school = { name: "Riverton Schools", change: 0.5, was: "2017", now: "2024", beside: "more than" };
  assert.match(tell({ school }).rise.how, /schools took in comes from .*, for 2017 and 2024\./);
});
test("what is missing stands as the third part of a bill, and the schools never alone", () => {
  const school = { name: "Riverton Schools", change: 0.5, was: "2017", now: "2024", beside: "more than" };
  const last = (rise, more) => taxWhy.tell(book(rise, more)).rise.home.at(-1);
  const t = taxWhy.tell(book({ school }, { say: lead }));
  const rate = t.rise.home.at(-1);
  assert.deepEqual(rate, {
    what: "The tax rate.",
    say: "A higher rate raises every bill. Most bills print it. We don’t have it for Riverton yet.",
    help: "/zz/riverton/ask/tax-rate",
  });
  assert.match(
    t.rise.more.say,
    /took in 50% more .* than in 2017, more than inflation\. We don’t have the others on the bill, and they may have gone up, too\.$/,
  );
  assert.notEqual(last(rates(0.14)).what, "The tax rate.");
  // What everybody together is charged is no rate.
  assert.equal(last(rates(undefined, { of: "levy" })).what, "The tax rate.");
  assert.equal(last({}, { id: "zz", kind: "state" }).help, undefined);
});
test("the one file that is missing is called by its years and its publisher", () => {
  const say = (file) => taxWhy.tell({ ...book({}), file }).rise.home.at(-1).say;
  const file = { id: "zz/taxes", publisher: "Zed Department of Revenue", years: [2025, 2026], add: false };
  assert.equal(
    say(file),
    "A higher rate raises every bill. Most bills print it. For Riverton one file is missing: the tax rates of 2025 and 2026, from the Zed Department of Revenue.",
  );
  assert.match(
    say({ ...file, years: [2024], add: true }),
    /we have one year\. The tax rates of 2024 are missing, from the Zed/,
  );
  assert.match(say(undefined), /We don’t have it for Riverton yet\.$/);
  assert.match(say({ ...file, publisher: "" }), /the tax rates of 2025 and 2026\.$/);
});
test("the law speaks where it has a limit or a discount, and nobody is asked for one that few people get", () => {
  const home = (rise, own) =>
    taxWhy
      .tell(
        book(
          {},
          {
            id: "id/riverton",
            rules: [
              ["yearly-rise", rise],
              ["own-home", own],
            ],
          },
        ),
      )
      .rise.home.slice(0, 2)
      .map((h) => h.say);
  assert.deepEqual(home("The taxed value can rise 3% a year at most", "Half your home’s value isn’t taxed"), [
    "The taxed value can rise 3% a year at most. Ask your county assessor.",
    "Half your home’s value isn’t taxed. Make sure you get it.",
  ]);
  const [value, off] = home(
    "We found no limit for one home",
    "We found no break just for living in your own home",
  );
  assert.match(value, /^If your home’s value went up more than your neighbors’/);
  assert.equal(off, "We found no break just for living in your own home.");
  assert.match(
    home("We found no limit", "$6,000 to $10,000 off the assessed value of the home you live in")[1],
    /That isn’t money off the bill\. Make sure/,
  );
  // With the rate known, a higher value is a higher bill, whatever the neighbors’ homes did.
  assert.match(
    taxWhy.tell(book(rates(0.004))).rise.home[0].say,
    /^If it went up, your bill goes up with it\./,
  );
});
const places = new URL("../../places/", import.meta.url);
test("whoever sets the value of a home is named as the state's own record names them", () => {
  const states = readdirSync(places).filter((s) =>
    existsSync(new URL(`${s}/taxes-rules/entries.csv`, places)),
  );
  assert.ok(states.length >= 51);
  for (const s of states) {
    assert.ok(OFFICE[s], s);
    const text = readFileSync(new URL(`${s}/taxes-rules/entries.csv`, places), "utf8");
    const row = text.split("\n").find((l) => l.startsWith("appeal,"));
    // The office itself, without whose it is: "assessor", "appraisal district", "listers".
    const office = OFFICE[s]
      .replace(/^.*(?:’s|your|the) (?=[A-Za-z])/, "")
      .replace(/ of .*$/, "")
      .split(" ")
      .at(-1);
    assert.match(
      row.toLowerCase().replaceAll("'", "’"),
      new RegExp(office.toLowerCase().replace(/s$/, "")),
      `${s}: ${OFFICE[s]}`,
    );
  }
});
test("the drawing adds up to a dollar, says small changes as they are, and trusts no name", () => {
  const html = riseHtml({
    of: "rate",
    was: "2025",
    now: "2026",
    rows: [
      { name: "<b>Oak</b>", change: 0.14, cents: 60 },
      { name: "County", change: 0.004, cents: 30 },
    ],
    ask: "?",
    home: [],
    help: "//evil.example",
  });
  assert.match(html, /&lt;b&gt;Oak/);
  assert.match(html, /Others<\/th><td>10¢/);
  assert.deepEqual([moved(0.14), moved(-0.08), moved(0.004)], ["up 14%", "down 8%", "about the same"]);
  assert.doesNotMatch(html, /evil/);
});
test("a town without a receipt gets its state's, and hears so first", () => {
  const receipt = {
    of: "state",
    year: "2022",
    small: "All property tax in the state.",
    lines: [],
    total: 100,
    foot: "City halls got 28 cents of every dollar.",
  };
  const fact = {
    id: "receipt",
    say: "City halls got 28 cents of the property tax in Zed in 2022. Schools got 60.",
    lead: 59,
    receipt,
    source: "us/x",
    by: "x",
    url: "x",
  };
  const b = { ...book({}), home: { facts: [fact] }, fact: () => undefined };
  const t = receiptTopic.tell(b);
  assert.equal(t.instead, "We don’t have Riverton by itself.");
  assert.equal(t.say, "City halls got **28 cents** of the property tax in Zed in 2022.");
  assert.deepEqual([t.slip.name, t.slip.asked], ["Zed", "Riverton"]);
  // Its county has one: then this place has no answer of its own, and the county is asked.
  assert.equal(receiptTopic.tell({ ...b, county: true }), undefined);
});
