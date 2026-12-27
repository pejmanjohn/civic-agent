// A dollar in parts always makes a dollar. One school dollar in four didn't, while each part was rounded by itself.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { cents, mostlyPropertyTax, schoolCents } from "../src/cents.ts";

const cases = JSON.parse(readFileSync(new URL("cents.json", import.meta.url), "utf8"));
test("the receipt's own program and this one give the same cents, and they make a dollar", () => {
  for (const c of cases) {
    const got = cents(c.amounts, c.first ?? undefined);
    assert.deepEqual(got, c.cents, c.name);
    assert.equal(got.reduce((a, b) => a + b), 100, c.name);
    assert.ok(got.every((n) => n >= 0), c.name);
  }
});
test("the part that is told alone elsewhere is rounded by itself", () => {
  for (const c of cases) if (c.first !== null) assert.equal(cents(c.amounts, c.first)[c.first], Math.floor((100 * c.amounts[c.first]) / c.amounts.reduce((a, b) => a + b) + 0.5), c.name);
  assert.deepEqual(schoolCents({ state: 53736000, local: 36111000, federal: 1492000 }), { state: 59, local: 39, federal: 2 });
});
test("local money is mostly property tax only where the count shows it", () => {
  assert.equal(mostlyPropertyTax(86325000, 101993000), true, "Dayton, Ohio");
  assert.equal(mostlyPropertyTax(819000, 1989000), false, "Cross County, Arkansas");
  assert.equal(mostlyPropertyTax(undefined, 1000), false);
  assert.equal(mostlyPropertyTax(5000, 1000), false, "the tax of a whole town");
});
