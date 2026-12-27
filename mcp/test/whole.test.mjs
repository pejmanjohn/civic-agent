// A page opens with a whole dollar, because one number alone sounds like a complaint, even when it is true. Every part has to stand there, and nobody may be hidden behind "others".
import assert from "node:assert/strict";
import { test } from "node:test";
import { paid, split, tax } from "../../site/src/country/whole.ts";

const mendota = { in: "Mendota", year: "2025", by: "charged", of: "home", each: 1, from: "Illinois Department of Revenue", lines: [["Schools", 59, "schools"], ["City hall", 22, "hall"], ["LaSalle County", 10, "county"], ["Community college", 4, ""], ["The township", 3, ""], ["Special districts", 2, "", "Fire"]] };
const dayton = { schools: "Dayton’s schools", name: "Dayton City School District", state: 42, local: 29, federal: 29, year: "2023-24", mostly: 1, from: "Census Bureau", who: "The school board decides on this budget." };

test("a property tax dollar is one sentence with all of its parts", () => {
  const s = tax(mendota);
  assert.equal(s.head, "Where a property tax dollar goes in Mendota");
  assert.equal(s.how, "Of a home’s dollar in 2025, schools got **59¢**, city hall **22¢**, LaSalle County **10¢** and three others **9¢**.");
  assert.equal(s.who.say, "Schools, city hall and the county each decide on their own part.");
  assert.deepEqual(s.dollar.parts.map((p) => [p.name, p.cents]), [["schools", 59], ["city hall", 22], ["county", 10], ["others", 9]]);
  assert.equal(s.dollar.parts.at(-1).says, "The community college got **4¢**, the township **3¢** and the fire district **2¢**.");
});
test("whatever gets more than one with a name has a name, too", () => {
  const { shown, others } = split([["Schools", 51, "schools"], ["Maricopa County", 17, "county"], ["Community college", 14, ""], ["City hall", 13, "hall"], ["Special districts", 5, ""]]);
  assert.deepEqual([shown.length, others.length], [5, 0], "one alone is never called others");
  assert.equal(split(mendota.lines).others.length, 3);
});
test("an estimate says about, a village hall that charges nothing is named, and so is who pays for the schools", () => {
  assert.match(tax({ ...mendota, by: "rates", year: "2024" }).how, /^By the rates of 2024, schools get about \*\*59¢\*\* of a home’s dollar, city hall \*\*22¢\*\*/);
  assert.equal(tax({ ...mendota, hall: "none", lines: [["Schools", 90, "schools"], ["Village hall", 0, "hall"], ["DuPage County", 10, "county"]] }).line, "Village hall charged no property tax.");
  assert.equal(tax({ in: "Askewville", year: "2026", by: "rates", schools: "county", from: "x", lines: [["Bertie County", 72, "county"], ["Town hall", 28, "hall"]] }).line, "The county’s part pays for the schools, too.");
  assert.match(tax({ ...mendota, year: "2023", due: "2024", of: "owner" }).how, /^Of a homeowner’s dollar for 2023, due in 2024, /);
});
test("a school dollar says who paid, the largest first, and which district it is", () => {
  const s = paid(dayton);
  assert.equal(s.head, "Who pays for Dayton’s schools");
  assert.equal(s.how, "Of each dollar that Dayton City School District got in 2023-24, the state paid **42¢**, local taxes and fees **29¢** and the federal government **29¢**. The local part was mostly property tax.");
  assert.match(paid({ ...dayton, state: 37, local: 53, federal: 10 }).how, /, local taxes and fees paid \*\*53¢\*\*, the state \*\*37¢\*\* and the federal government \*\*10¢\*\*\./);
  assert.match(paid({ ...dayton, state: 95, local: 5, federal: 0 }).how, /the federal government \*\*less than 1¢\*\*\./);
  assert.equal(paid({ ...dayton, schools: "the Pima County Joint Technological Education District Number 11 schools", here: 1 }).head, "Who pays for the schools here", "a name that takes five lines on a phone");
});
