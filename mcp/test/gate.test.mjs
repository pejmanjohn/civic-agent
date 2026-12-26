// What a built page goes through before it leaves. No server and no database.
import assert from "node:assert/strict";
import { test } from "node:test";
import { asBuilt, inTime, onDay, sitesIn, sitesLine, withoutSites } from "../../site/src/country/gate.ts";

test("a line goes when its last day is over, with everything in it, and nothing else does", () => {
  const html = `<ul><li data-until="2026-12-31">one <ul><li>inside</li></ul></li><li data-until="2027-01-02"><a>two</a></li><li>three</li></ul>`;
  assert.equal(onDay(html, "2026-12-31"), html);
  assert.equal(onDay(html, "2027-01-01"), `<ul><li data-until="2027-01-02"><a>two</a></li><li>three</li></ul>`);
  assert.equal(onDay(html, "2027-01-03"), "<ul><li>three</li></ul>");
  assert.equal(onDay('<p data-until="2026-12-31">never closed', "2027-01-05"), '<p data-until="2026-12-31">never closed', "half a page is worse than an old line");
});

test("an element says its later words from their day on, and a term ends at noon", () => {
  const html = `<p>A</p><span class="a" data-from="2027-01-03" data-then="Nobody &amp; no one"><b>Adam</b> Smith</span><span>B</span>`;
  assert.equal(onDay(html, "2027-01-02"), html);
  assert.equal(onDay(html, "2027-01-03", "2027-01-02"), html, "in the morning the old term still runs");
  const council = html.replace("data-from", "data-here");
  assert.match(onDay(council, "2027-01-03", "2027-01-02"), />Nobody &amp; no one</, "a council's term ends at midnight where the place is");
  assert.equal(asBuilt(html), html);
  assert.equal(onDay(html, "2027-01-03", "2027-01-03"), `<p>A</p><span class="a" data-from="2027-01-03" data-then="Nobody &amp; no one">Nobody &amp; no one</span><span>B</span>`);
});

test("only the version for the day leaves, and versions that say the same are one", () => {
  const draw = (day) => `<div><div>${day < "2027-01-01" ? "old" : day < "2027-01-03" ? "new" : "newest"}</div></div>`;
  const html = `a${inTime("2026-12-26", ["2026-12-31", "2026-12-28", "2020-01-01", "2027-01-02"], draw)}z`;
  assert.equal(html.match(/data-days=/g).length, 3);
  for (const day of ["2026-12-01", "2026-12-26", "2026-12-31", "2027-01-01", "2027-01-02", "2027-01-03", "2030-01-01"]) assert.equal(onDay(html, day), `a${draw(day)}z`, day);
  assert.equal(inTime("2027-02-01", ["2027-01-02", "2027-12-31"], draw), draw("2027-02-01"), "nothing changes, so there is one");
});

test("no link, search or address of a lost website stays, and no other one goes", () => {
  const site = [{ id: "or/town", website: "http://www.town.example/", lost: true }];
  const html = [
    `<a data-website="known" data-search="https://duckduckgo.com/?q=Town%20official%20website" href="http://www.town.example/" rel="nofollow">Town’s own website</a>`,
    `<a data-look="budget" data-search="https://duckduckgo.com/?q=Town%20budget" href="https://duckduckgo.com/?q=site%3Atown.example%20budget">Look on town.example</a>`,
    `<a href="https://docs.town.example/2027.pdf?a=1&amp;b=2"><b>The budget</b></a>`,
    `<a href="https://nottown.example/">Another</a>`,
    `<a href="/wa/town/ask/rent">Rent</a>`,
    `<a data-look="votes" data-search="https://duckduckgo.com/?q=x" href="https://duckduckgo.com/?q=site%3Aother.example%20votes">Look on other.example</a>`,
  ];
  const out = withoutSites(html.join("\n"), site).split("\n");
  assert.equal(out[0], `<a data-website href="https://duckduckgo.com/?q=Town%20official%20website" rel="nofollow">Search the web for Town’s own website</a>`);
  assert.equal(out[1], `<a data-look="budget" data-search="https://duckduckgo.com/?q=Town%20budget" href="https://duckduckgo.com/?q=Town%20budget">Search the web</a>`);
  assert.equal(out[2], "<b>The budget</b>");
  assert.deepEqual(out.slice(3), html.slice(3));
  assert.deepEqual(withoutSites(html.join("\n"), [{ ...site[0], lost: undefined }]).split("\n"), out, "nobody can say");
  assert.equal(withoutSites(html.join("\n"), [{ ...site[0], lost: false }]), html.join("\n"));
});

test("a page says itself whose websites it can lead to, letter for letter, and one without that line still knows its own", () => {
  const sites = [{ id: "or/town", website: "http://www.town.example/?a=1&b=2" }, { id: "or/some-county", website: "http://www.some.example/it's a \"page\" <1>#&x" }, { id: "or", website: "https://www.oregon.gov/" }];
  const line = sitesLine([...sites, { id: "or/none", website: "" }]);
  assert.doesNotMatch(line, /[&"<>]/, "nothing in it needs an escape, so no template can change it");
  // However the ampersand of a link is written.
  for (const and of ["&amp;", "&#38;", "&#x26;", "&"]) {
    const own = `<a data-website="known" data-search="https://duckduckgo.com/?q=x" href="http://www.town.example/?a=1${and}b=2">Town’s own website</a>`;
    assert.deepEqual(sitesIn(`<head><meta name="websites" content="${line}"></head>${own}`, "or/town"), sites, and);
    assert.deepEqual(sitesIn(own, "or/town"), [sites[0]], and);
    assert.doesNotMatch(withoutSites(own, [{ ...sites[0], lost: true }]), /town\.example/, and);
  }
  const odd = `<a data-website="known" data-search="https://duckduckgo.com/?q=x" href="http://not a host/">Town’s own website</a>`;
  assert.doesNotMatch(withoutSites(odd, sitesIn(odd, "or/town").map((s) => ({ ...s, lost: true }))), /not a host/);
  assert.deepEqual(sitesIn(`<a data-website href="https://duckduckgo.com/?q=x">Search the web</a>`, "or/town"), []);
});
