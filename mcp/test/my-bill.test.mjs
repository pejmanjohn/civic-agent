// Two bills, split into the tax rate and the home's taxed value. Against examples that officials printed, and with what has to be refused.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { mine } from "../src/tax-up.ts";
import { amount, mineHtml, split, told } from "../../site/src/country/my-bill.ts";

const text = (html) =>
  html
    .replace(/<\/?(?:b|span)\b[^>]*>/g, "")
    .replace(/<[^>]+>/g, " ")
    .replace(/\s+/g, " ")
    .trim();
/* Each prints the value, the rate and the tax of the same home for two years. NJ Division of Taxation, revaluation.pdf, examples 1
   and 2. Southbridge, FY 2026 classification presentation, pages with the average home and with last year's rate. Westborough,
   Fiscal 2026 tax classification presentation: $15.93, down $0.36. Sudbury, Select Board papers of December 2, 2025. */
const PRINTED = [
  { who: "New Jersey", per: 100, was: [277760, 2.5, 6944], now: [396800, 1.25, 4960], says: -1984 },
  {
    who: "Southbridge",
    per: 1000,
    was: [329493, 14.66, 4830.37],
    now: [340488, 14.89, 5069.87],
    says: 239.5,
  },
  { who: "Westborough", per: 1000, was: [755913, 16.29, 12314], now: [809784, 15.93, 12900], says: 586 },
  { who: "Sudbury", per: 1000, was: [1122000, 14.64, 16426], now: [1168700, 14.22, 16619], says: 193 },
];
const typed = (was, now) => ({
  valueWas: was[0],
  rateWas: was[1],
  paidWas: was[2],
  valueNow: now[0],
  rateNow: now[1],
  paidNow: now[2],
});
const sum = (parts) => parts.reduce((a, p) => a + p.dollars, 0);
const parts = (s) => s.parts.map((p) => [p.what, p.dollars]);
test("four printed examples: rate and value make the whole change, and nothing is left over", () => {
  for (const { who, per, was, now, says } of PRINTED) {
    const s = split({ name: who }, typed(was, now));
    assert.ok(s.ok, who);
    assert.deepEqual(
      s.parts.map((p) => p.what),
      ["rate", "value"],
      who,
    );
    assert.ok(Math.abs(s.total - says) <= 0.5, who);
    assert.equal(sum(s.parts), s.total, who);
    // Last year's value at this year's rate is what the rate did. The added value at this year's rate is the rest.
    assert.ok(Math.abs(s.parts[0].dollars - (was[0] / per) * (now[1] - was[1])) <= 1, who);
    assert.ok(Math.abs(s.parts[1].dollars - ((now[0] - was[0]) / per) * now[1]) <= 2.5, who);
  }
});
/* Riverton prints 5.725 and then 6.002 for each $100. */
const nj = {
  name: "Riverton",
  was: "2025",
  now: "2026",
  printed: [5.725, 6.002],
  who: [
    ["Oak County", 0.99, 1.118],
    ["The schools", 3.139, 3.205],
    ["Riverton", 1.596, 1.679],
  ],
  town: 0.0089,
  also: "a fire district",
};
test("a fire district that our rate leaves out is never put on the home’s value", () => {
  // The value is the same in both years. The fire district went from 11 to 29 cents.
  const t = { valueWas: 178000, valueNow: 178000, paidWas: 10386.3, paidNow: 11199.76 };
  const s = split(nj, t);
  assert.deepEqual(parts(s), [
    ["rate", 493],
    ["value", 0],
    ["rest", 320],
  ]);
  assert.equal(s.total, 813);
  assert.deepEqual(s.who, [
    ["Oak County", 228],
    ["The schools", 117],
    ["Riverton", 148],
  ]);
  const said = text(told(nj, t));
  assert.match(
    said,
    /Your bill rose \$813\. \+\$493 the tax rate, up 4\.8% \$0 your home’s taxable value, the same \+\$320 something else on the bill: a fire district, a fee or a credit Who gets it: Oak County \+\$228, The schools \+\$117, Riverton \+\$148\./,
  );
  assert.match(
    said,
    /Your home’s value stayed the same\. Riverton as a whole stayed about the same, new homes included\.$/,
  );
});
test("who gets it is what stands on the two bills, also where every rate fell", () => {
  // Paterson, New Jersey, 2025 and 2026: all values were set anew. Once the city stood here with $2,723 less, and it gets $342 more.
  const paterson = {
    name: "Riverton",
    printed: [5.335, 2.35],
    who: [
      ["Riverton", 2.98, 1.299],
      ["The schools", 1.307, 0.585],
      ["Oak County", 1.048, 0.466],
    ],
  };
  const s = split(paterson, { valueWas: 162000, valueNow: 398000, paidWas: 8642.7, paidNow: 9353 });
  assert.deepEqual(parts(s), [
    ["rate", -4836],
    ["value", 5546],
  ]);
  assert.deepEqual(s.who, [
    ["Riverton", 342],
    ["The schools", 211],
    ["Oak County", 157],
  ]);
});
test("a flat charge, a credit or a second rate comes out as neither rate nor value", () => {
  const ask = { name: "Riverton" },
    t = { valueWas: 400000, rateWas: 1.2, valueNow: 408000, rateNow: 1.2 };
  // $900 for a sewer line.
  const fee = split(ask, { ...t, paidWas: 4800, paidNow: 5796 });
  assert.deepEqual(parts(fee), [
    ["rate", 0],
    ["value", 96],
    ["rest", 900],
  ]);
  // A credit of $250 that is new this year, and one that is the same in both.
  assert.equal(split(ask, { ...t, paidWas: 4800, paidNow: 4646 }).parts[2].dollars, -250);
  assert.equal(split(ask, { ...t, paidWas: 4550, paidNow: 4646 }).parts.length, 2);
  assert.match(
    text(told(ask, { ...t, paidWas: 4800, paidNow: 5796 })),
    /\$0 the tax rate, about the same \+\$96 your home’s taxable value, up 2% \+\$900 something else on the bill: another tax, a fee or a credit$/,
  );
});
test("the parts are whole dollars that add up, whatever is typed", () => {
  let n = 0;
  for (let i = 1; i <= 4000; i++) {
    const valueWas = 9000 + ((i * 7919) % 900000),
      valueNow = Math.round(valueWas * (0.6 + ((i * 104729) % 1000) / 1000)),
      rateWas = 0.5 + ((i * 1299709) % 1000) / 250,
      rateNow = rateWas * (0.6 + ((i * 15485863) % 1000) / 1000),
      extra = (i * 32452843) % 300;
    const t = { valueWas, valueNow, rateWas, rateNow };
    t.paidWas = Math.round(valueWas * rateWas) / 100 + 40;
    t.paidNow = Math.round(valueNow * rateNow) / 100 + extra;
    const s = split({ name: "x" }, t);
    if (!s.ok) continue;
    n++;
    assert.equal(sum(s.parts), Math.round(t.paidNow - t.paidWas) + 0);
    const exact = [
      (valueWas * (rateNow - rateWas)) / 100,
      ((valueNow - valueWas) * rateNow) / 100,
      extra - 40,
    ];
    for (const [k, part] of s.parts.entries()) assert.ok(Math.abs(part.dollars - exact[k]) <= 3.5, part.what);
    if (s.parts.length === 2) assert.ok(Math.abs(extra - 40) <= 3);
  }
  assert.ok(n > 3000, String(n));
});
test("Indiana: the credits are a part of their own, also where the cap takes off more than half", () => {
  const m = {
    name: "Riverton",
    was: "2025",
    now: "2026",
    lines: { value: "Line 3", tax: "Line 4", paid: "Line 5" },
  };
  const t = {
    valueWas: 200000,
    taxWas: 5800,
    paidWas: 5100,
    valueNow: 200000,
    taxNow: 5500,
    paidNow: 5400,
  };
  assert.deepEqual(parts(split(m, t)), [
    ["rate", -300],
    ["value", 0],
    ["rest", 600],
  ]);
  assert.match(
    text(told(m, t)),
    /Your bill rose \$300\..*\+\$600 less taken off by credits, lines 4a to 4g$/,
  );
  assert.match(text(told(m, { ...t, paidNow: 4700 })), /−\$100 more taken off by credits, lines 4a to 4g$/);
  assert.ok(split(m, { ...t, paidWas: 2100, paidNow: 2150 }).ok);
  assert.equal(split(m, { ...t, paidWas: 5900 }).why, "order");
  assert.equal(split(m, { ...t, taxNow: undefined }).why, "empty");
  const html = mineHtml(m);
  assert.match(html, /Have this year’s bill\?.*Pay 2025.*Pay 2026/);
  assert.equal([...html.matchAll(/<input/g)].length, 6);
});
test("what doesn’t fit is refused, and says what to look for", () => {
  const ask = { name: "Riverton" },
    t = { valueWas: 400000, rateWas: 1.2, paidWas: 4800, valueNow: 408000, rateNow: 1.2, paidNow: 4896 };
  const good = { valueWas: 178000, valueNow: 178000, paidWas: 10190.5, paidNow: 10683.56 };
  assert.ok(split(ask, t).ok);
  assert.ok(split(nj, good).ok);
  const no = [
    [ask, { ...t, rateNow: undefined }, "empty"],
    [ask, { ...t, paidWas: NaN }, "empty"],
    [ask, { ...t, valueWas: 0 }, "empty"],
    [ask, { ...t, valueWas: -5 }, "empty"],
    // One payment of two, or one of four, in one of the years or in both.
    [ask, { ...t, paidNow: 2448 }, "half"],
    [ask, { ...t, paidWas: 2400, paidNow: 2448 }, "half"],
    [ask, { ...t, paidWas: 1200 }, "half"],
    [nj, { ...good, paidNow: 5341.78 }, "half"],
    // The rate for each $100 in one box and for each $1,000 in the other.
    [ask, { ...t, rateNow: 12 }, "fit"],
    // The city's rate alone, or what the home would sell for in a state that taxes a third of it.
    [ask, { ...t, rateWas: 0.4, rateNow: 0.4 }, "fit"],
    [ask, { ...t, valueWas: 1200000, valueNow: 1224000 }, "fit"],
    [nj, { ...good, valueWas: 17800 }, "fit"],
  ];
  for (const [m, x, why] of no) {
    assert.equal(split(m, x).why, why, JSON.stringify(x));
    const said = text(told(m, x));
    assert.doesNotMatch(said, /Your bill|\d%|[+−]\$/, said);
    assert.ok(said.length > 20);
  }
});
test("beside the town: more, less, the same, or the other way", () => {
  const say = (town, valueNow) =>
    text(
      told(
        { name: "Riverton", printed: [2, 2], town },
        { valueWas: 100000, valueNow, paidWas: 2000, paidNow: valueNow / 50 },
      ),
    ).split("Your home’s value ")[1];
  assert.equal(say(0.05, 107000), "went up 7%. Riverton as a whole went up less: 5%, new homes included.");
  assert.equal(say(0.05, 102000), "went up 2%. Riverton as a whole went up more: 5%, new homes included.");
  assert.equal(
    say(0.05, 105200),
    "went up 5.2%. Riverton as a whole went up about as much, new homes included.",
  );
  assert.equal(say(0.05, 100000), "stayed the same. Riverton as a whole went up 5%, new homes included.");
  assert.equal(say(0.05, 95000), "went down 5%. Riverton as a whole went up 5%, new homes included.");
  assert.equal(
    say(-0.05, 97000),
    "went down 3%. Riverton as a whole went down more: 5%, new homes included.",
  );
  assert.equal(
    say(-0.05, 93000),
    "went down 7%. Riverton as a whole went down less: 5%, new homes included.",
  );
  assert.equal(
    say(0.004, 103000),
    "went up 3%. Riverton as a whole stayed about the same, new homes included.",
  );
});
test("a number is read only when it can’t be misread", () => {
  assert.deepEqual(
    ["6,929.40", "$6929", " 6929.4 ", "2.337", ".95", "1.2%"].map(amount),
    [6929.4, 6929, 6929.4, 2.337, 0.95, 1.2],
  );
  assert.deepEqual(
    ["", "abc", "6.929,40", "6,92", "1e5", "-20", "12 months", "6929.40.1"].map(amount),
    Array(8).fill(undefined),
  );
});
test("only what the page knows goes in", () => {
  const book = (id) => ({
    id,
    name: "Riverton",
    kind: "city",
    place: { stateName: "Zed" },
    laws: { all: [] },
  });
  const rates = {
    of: "rate",
    was: "2025",
    now: "2026",
    whole: 0.0796,
    printed: [2.1, 2.267],
    value: 0.018,
    rows: [
      { name: "Riverton", change: 0.1, rate: [1.1, 1.267] },
      { name: "Oak County", change: 0, rate: [1, 1] },
    ],
  };
  const known = {
    name: "Riverton",
    was: "2025",
    now: "2026",
    printed: [2.1, 2.267],
    town: 0.018,
    also: "a fire district",
  };
  assert.deepEqual(mine(book("nj/riverton"), rates), {
    ...known,
    who: [
      ["Riverton", 1.1, 1.267],
      ["Oak County", 1, 1],
    ],
  });
  // Whose rate it was is left out where one of them is missing.
  assert.deepEqual(mine(book("nj/riverton"), { ...rates, rows: rates.rows.slice(1) }), known);
  // Where the whole rate isn't printed, the boxes ask for it, and no year of ours stands over them.
  assert.deepEqual(mine(book("wa/riverton"), { ...rates, printed: undefined }), { name: "Riverton" });
  assert.deepEqual(mine(book("wa/riverton"), undefined), { name: "Riverton" });
  // One city in Indiana has many rates, so ours is never put on somebody's home.
  const indiana = mine(book("in/riverton"), rates);
  assert.ok(indiana.lines && !indiana.printed && !indiana.who);
});
test("nothing that is typed has a way out", () => {
  const files = ["country/my-bill.ts", "scripts/my-bill.ts"].map((f) =>
    readFileSync(new URL("../../site/src/" + f, import.meta.url), "utf8").replace(/\/\*[\s\S]*?\*\//g, ""),
  );
  for (const code of files)
    assert.doesNotMatch(
      code,
      /fetch|XMLHttp|sendBeacon|WebSocket|EventSource|Storage|indexedDB|cookie|history|location|caches|postMessage|BroadcastChannel|\bopen\(|import\(|\.src\b|\.href\b|<img|<a |console|title\s*=/,
    );
  // Everything they lean on is the words file, which has none of it either.
  assert.deepEqual([...files.join("\n").matchAll(/from '([^']+)'/g)].map((m) => m[1]).sort(), [
    "../country/my-bill.ts",
    "./words.ts",
  ]);
  const html = mineHtml({ name: "<b>x</b>" });
  assert.doesNotMatch(html, /<form|\sname=|<b>x/);
  for (const [box] of html.matchAll(/<input[^>]*>/g))
    for (const off of ['autocomplete="off"', 'spellcheck="false"']) assert.ok(box.includes(off), box);
  assert.match(html, /^<details class="bills" (?!open)/);
});
