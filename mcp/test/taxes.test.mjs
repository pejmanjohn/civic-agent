import assert from "node:assert/strict";
import { test } from "node:test";
import { connect, url } from "./client.mjs";
import { taxQuestion } from "../src/taxes.ts";

const { call } = await connect();
const ask = (query) => call("find_data", { query });

test("a question about a home's taxes is told from other questions about taxes", () => {
  for (const [query, about] of [
    ["I own a house in Firebaugh. how much can they raise my assessed value this year?", "yearly-rise"],
    ["what part of my homes value actually gets taxed in Society Hill SC", "value-taxed"],
    ["im 66 and own my home in Ravenswood WV. do I get a break on property tax", "over-65"],
    ["what is the sales tax in Pasadena TX", "sales-tax"],
    ["my mom is 70, does Denver freeze her property taxes", "over-65"],
    ["im 67, do i get money off my property tax in Tulsa", "over-65"],
    ["disabled veteran property tax exemption New Jersey", "veterans"],
    ["when is the deadline to appeal my property assessment in Cook County", "appeal"],
    ["does Texas have a state property tax", "state-part"],
    ["what is the homestead exemption in Florida", "own-home"],
    ["how do I protest my property valuation in Kearney Nebraska", "appeal"],
    ["is my home's full value taxed in Eau Claire Wisconsin", "value-taxed"],
  ])
    assert.ok(taxQuestion(query)?.about.includes(about), query);
  for (const query of [
    "when did Philadelphia get rid of the soda tax?",
    "how much is the Wantagh school tax levy going up this year",
    "How much property tax did Dallas collect",
    "how much money does Dallas raise with property tax",
    "whats a typical property tax bill for a house in Ingham County Michigan",
    "how much sales tax did Seattle collect",
    "did the property tax cap pass in the November election in Florida",
    "does Georgia tax retirement income",
  ])
    assert.equal(taxQuestion(query), undefined, query);
});
test("the state's rule answers for every town in it, with the law, the date and where to ask", async () => {
  const said = await ask("Do I get a break on property tax at 66 in Spokane, Washington?");
  assert.match(
    said.summary,
    /^.+[.!?] In Washington, and so in Spokane: We last read these for 2020\. At 61 with a low income/,
  );
  assert.match(said.summary, /At 60 you can put the tax off\. From 2099 the income limit is higher\./);
  assert.match(
    said.summary,
    /This isn't tax advice\. Your county assessor takes the forms\. Read on July 1, 2026\.$/,
  );
  const [first] = said.tax_rules.rules;
  assert.ok(said.summary.startsWith(first.title));
  assert.deepEqual([first.law, first.link], ["Section 1", "https://example.org/law"]);
  assert.equal(said.tax_rules.rules.at(-1).not_yet, true);
  assert.equal(said.tax_rules.page, "https://civic.sh/wa/taxes-rules");
  const house = await ask("how much can my assessed value go up in Spokane, Washington, I live in the house");
  assert.match(house.summary, /No limit protects one home\./);
  const nowhere = await ask("Do I get a break on property tax at 66 in Zzyxton, Washington?");
  assert.match(nowhere.summary, /^We don’t know a town by that name, so this is for all of Washington\./);
  const place = await call("place", { place: "wa/spokane", record: "taxes" });
  assert.equal(place.tax_rules.rates[0].percent, 9.1);
  assert.ok(place.tax_rules.rules.some((r) => r.title === "All of the value"));
  const { results } = await call("search", { query: "property tax break at 66 in Spokane, Washington" });
  assert.equal(results[0].id, "taxes:wa/spokane:over-65");
  const { text } = await call("fetch", { id: results[0].id });
  assert.equal(JSON.parse(text).say, said.summary);
});
test("a city's sales tax is its own, its county's, or one for each part of it", async () => {
  const city = await ask("what is the sales tax in Spokane, Washington");
  assert.match(
    city.summary,
    /^The sales tax in Spokane, Washington, state and local together, is 9\.1%\. It goes to 9\.3% on January 1, 2099\./,
  );
  assert.deepEqual(city.tax_rules.rates[0].next, { period: "2099-Q1", percent: 9.3 });
  const county = await ask("what is the sales tax in Seattle, Washington");
  assert.match(
    county.summary,
    /^The sales tax in King County, state and local together, is 10\.2%, the same in the whole county\./,
  );
  const split = await ask("what is the sales tax in Tacoma, Washington");
  assert.match(
    split.summary,
    /^The sales tax in Tacoma, Washington, state and local together, depends on the county: 10\.3% in Pierce County, 10\.1% in King County\./,
  );
  // Outside its cities a county can have two. We once told everybody in 12 counties the lower one.
  const outside = await ask("what is the sales tax in Spokane County, Washington");
  assert.match(
    outside.summary,
    /^Outside its cities, the sales tax in Spokane County, Washington, state and local together, depends on the transit area: 8\.9% in the transit area \(9% from January 1, 2099\), 8\.1% outside the transit area\. In a transit area, part of the tax pays for buses or trains\./,
  );
  // No rate of its own: the state's rule, and nothing made up.
  const none = await ask("what is the sales tax in Walla Walla, Washington");
  assert.match(none.summary, /The state charges 6\.5%, and cities add more\./);
  assert.deepEqual(none.tax_rules.rates, []);
});
const box = async (q, at = "/answer?q=" + encodeURIComponent(q)) => {
  const response = await fetch(new URL(at, url), { headers: { "CF-Connecting-IP": "10.41.0.7" } });
  assert.equal(response.status, 200, at);
  return response.json();
};
test("the question box, find_data, compare and the answer's own address say the same", async () => {
  for (const [q, link, about] of [
    ["what is the sales tax in Spokane, Washington", "/wa/spokane/ask/sales-tax", "sales-tax"],
    [
      "do seniors get a break on property tax in Spokane, Washington",
      "/wa/spokane/ask/home-tax-seniors",
      "home-tax-seniors",
    ],
    [
      "how much can my property tax go up in Spokane, Washington",
      "/wa/spokane/ask/home-tax-rise",
      "home-tax-rise",
    ],
  ]) {
    const [a, found] = [await box(q), await ask(q)];
    assert.deepEqual([a.kind, a.link, found.meaning.subject], ["answer", link, about], q);
    assert.equal(found.question, a.question);
    assert.ok(found.summary.startsWith(a.say.replaceAll("**", "")), found.summary);
    assert.deepEqual(await box("", link + ".json"), a);
    assert.ok(a.source.url && a.source.page.startsWith("https://civic.sh/wa/taxes-"));
    assert.ok(a.more.every((m) => m.link !== a.link));
  }
  const rate = await ask("what is the sales tax in Spokane, Washington");
  assert.deepEqual([rate.meaning.value, rate.meaning.covers], [9.1, "state and local together"]);
  assert.equal((await call("get_figures", rate.next.arguments)).value, 9.1);
  const beside = await call("compare", { place: "wa/spokane", question: "what is the sales tax here" });
  assert.equal(beside.meaning.value, 9.1);
  // "My mom" asks what the law says, and not about her. A question about a person still gets nothing.
  assert.equal((await box("my mom is 70, does she get a break on property tax in Spokane, Washington")).link, "/wa/spokane/ask/home-tax-seniors");
  assert.equal((await box("how much does my mom pay for her house in Spokane, Washington")).kind, "missing");
  // Nobody has read this state's law yet, so it is still a plain no, at the same address.
  const none = await box("", "/tx/marfa/ask/sales-tax.json");
  assert.deepEqual([none.kind, none.missing.record], ["missing", "taxes"]);
});
