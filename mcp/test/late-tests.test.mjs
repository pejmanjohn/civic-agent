// "1 test was missed or late, so nobody can be sure" frightened four of four readers in Mendota, Illinois. The answer says which test it was, when, and how the EPA lists it, and that this
// is no result. registry/check_late_tests.py holds every sentence against the EPA's own rows.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { lateTimes } from "../../site/src/country/lead.ts";
import { lateAt, lateTests } from "../src/late-tests.ts";

const file = JSON.parse(readFileSync(new URL("../../registry/late-tests.json", import.meta.url), "utf8"));
const say = (place) => { const s = lateTests(place, file.period); return `${s.first} ${s.more}`; };
test("one late test has its name, its months and the EPA's own word, and no result", () => {
  assert.equal(say("il/mendota"), "The test for lead and copper wasn’t done or reported as required, once. The EPA lists it from July to December 2025. The samples for lead and copper can be from the months before the EPA’s dates. The EPA lists that test as “resolved”, which says that the case is closed. What the test found isn’t in its list.");
});
test("what stands under the rule for lead and copper isn't always the test for lead and copper", () => {
  const some = (letter) => { for (const [s, all] of Object.entries(file.places)) { const m = new RegExp(`;([^;:]+):${letter}1,`).exec(all); if (m) return say(`${s}/${m[1]}`); } };
  assert.match(some("P"), /^The test of the water’s effect on pipes wasn’t done or reported as required, once\. The EPA lists it /);
  assert.match(some("Q"), /^The test for lead and copper at the source wasn’t done or reported as required, once\. The EPA lists it /);
});
test("several have their kinds, how often, and the last time, and more than three aren't listed", () => {
  assert.match(say("oh/bellaire"), /^Tests for lead and copper and of the treatment weren’t done or reported as required, twice in all\. The EPA lists the last one from January 2026 on\. The EPA still lists one of those tests as open\. What the tests found isn’t in its list\.$/);
  assert.match(say("ok/newkirk"), /^Tests of six kinds, for lead and copper among them, weren’t done or reported as required, 12 times in all\. The EPA lists the last one (?:in|from) [A-Z][^.]+ 202\d\./);
});
test("the sign under the water tower reads the count out of any of the sentences", () => {
  assert.equal(lateTimes("**No broken health rule** in five years. 27 tests weren’t done or reported as required. The records can’t say"), 27);
  assert.equal(lateTimes("**No broken health rule** in five years. 1 test wasn’t done or reported as required."), 1);
  assert.equal(lateTimes("**No broken health rule** and no missed test in five years."), 0);
});
test("nothing is said of a place that isn't there, or of another period", () => {
  assert.equal(lateTests("oh/dayton", file.period), undefined);
  assert.equal(lateTests("il/mendota", "2026-12"), undefined);
});
test("every line can be read, says that it is no result, and never that nobody can be sure", () => {
  let n = 0;
  for (const [state, all] of Object.entries(file.places))
    for (const line of all.split(";").filter(Boolean)) {
      const place = `${state}/${line.split(":")[0]}`, t = lateAt(place, file.period), text = say(place);
      n++;
      assert.ok(t.times >= 1 && t.kinds.length >= 1 && t.kinds.length <= t.times && t.some <= t.times, line);
      assert.equal(lateTimes(`**No broken health rule** in five years. ${text}`), t.times, text);
      assert.doesNotMatch(text, /undefined|NaN| {2}|\b1 times\b|\bsafe\b|be sure/, line);
      assert.match(text, /^(?:The test|Tests) (?:for|of) .+\. The EPA lists (?:it|the last one) (?:in|from|since) .+\. The EPA .+\. What the tests? found isn’t in its list\.$/, line);
    }
  assert.equal(n, 7993);
});
