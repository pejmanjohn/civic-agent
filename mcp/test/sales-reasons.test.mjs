// "Who put it on, the county or who?" A reader in Lupus, Missouri asked that of a new sales tax, and the state says it in its notice.
import assert from "node:assert/strict";
import { test } from "node:test";
import { noticesOf, whatFor, whoAdded } from "../src/sales-reasons.ts";

test("a new sales tax says what it is for", () => {
  assert.equal(whatFor("mo/lupus"), "That is 50 cents more on $100, for the Mid-MO Ambulance District.");
  assert.equal(whatFor("wa/seattle"), "King County adds 10 cents on $100 for transportation and 1 cent for services for children and their families.");
  assert.equal(whatFor("wa/kelso"), "Kelso and Cowlitz County each add 10 cents on $100 for local law enforcement.");
  assert.equal(whatFor("mo/columbia"), "Columbia adds $1 on $100 as a general tax.");
  assert.equal(whatFor("mo/grant-city"), "Worth County’s tax of 37.5 cents on $100 for building projects ends.");
  assert.equal(whoAdded("mo/lupus"), "The Mid-MO Ambulance District added this tax.");
  assert.equal(whatFor("mo/lupus", undefined, true), "That was 50 cents more on $100, for the Mid-MO Ambulance District.");
  assert.match(noticesOf("mo/lupus")[0].url, /^https:\/\/dor\.mo\.gov\//);
});
test("a cent that the city and its county both have a notice for is told once", () => {
  assert.equal(whatFor("wa/bellevue"), "Bellevue adds 1 cent on $100 for services for children and their families, and King County adds 10 cents for transportation.");
});
test("nothing is said where the notices don't explain the whole change, for another quarter, or in another state", () => {
  for (const [place, period] of [["mo/aurora"], ["wa/auburn"], ["mo/lupus", "2027-Q2"], ["ks/wichita"], ["wa/tacoma"]]) {
    assert.equal(whatFor(place, period), undefined, place);
    assert.equal(whoAdded(place, period), undefined, place);
  }
});
