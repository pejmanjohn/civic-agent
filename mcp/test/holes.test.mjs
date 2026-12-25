import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import { test } from "node:test";
import { isWhy, subjects } from "../src/subjects.ts";

/* A hole in our data says nothing about a place. Toledo has 671 people in its police, and one missing line in a file made
   us say that somebody else does the policing. So every number a subject reads is taken away here, one at a time and all
   together, and what is left may name the file and the place, and claim nothing else. */

const claims =
  /\breported (?:little|no|none|nothing)\b|\b(?:may|might) (?:do|run|keep|have)\b|\bno \w+ of (?:its|their) own\b|\b(?:doesn.t|does not|don.t) (?:have|run|keep|collect|owe|spend)\b|\bhas no (?!(?:[\w ]+ spending|debt|income|property tax|full year) (?:for|from|in the)\b)|\bspent nothing\b|\bowes nothing\b/i;
const file = /^The (?:Census Bureau|FBI)’s file has (?:no|only) .* for .*, and we don’t know why/;
const place = { kind: "city", people: 250_000, state: "oh", name: "Toledo", year: "2022" };

test("a missing number is only a missing number", () => {
  let holes = 0;
  for (const s of subjects)
    for (const kind of s.kinds)
      for (const year of s.years) {
        const all = Object.keys(s.series(year));
        const full = Object.fromEntries(
          all.map((k) => [k, { value: /filled|guessed/.test(k) ? 0 : 5_000_000, status: "final" }]),
        );
        const lacking = [all, ...all.map((k) => [k])];
        for (const beside of [undefined, { size: 200_000, state: "oh" }])
          for (const gone of lacking)
            for (const filled of [0, 100]) {
              const got = { ...full };
              for (const k of gone) delete got[k];
              for (const k of all)
                if (/filled|guessed/.test(k) && got[k]) got[k] = { value: filled, status: "estimated" };
              const value = s.value(got, { ...place, kind }, beside);
              if (!isWhy(value)) continue;
              const said = `${value.why} ${value.few ?? ""}`;
              assert.doesNotMatch(said, claims, `${s.id} without ${gone}: ${said}`);
              if (/we don’t know why/.test(value.why) && !/only/.test(value.why)) {
                assert.match(value.why, file);
                assert.match(value.why, /Toledo/);
                holes++;
              }
            }
      }
  assert.ok(holes > 100, String(holes));
});
test("a missing line is never a zero", () => {
  for (const id of [
    "police",
    "fire",
    "roads",
    "parks",
    "libraries",
    "jails",
    "water",
    "housing",
    "debt",
    "property-tax",
  ]) {
    const s = subjects.find((x) => x.id === id);
    const got = {
      people: { value: 270_000, status: "final" },
      income: { value: 9e8, status: "final" },
      filled: { value: 100, status: "estimated" },
      guessed: { value: 100, status: "estimated" },
      total: { value: 9e8, status: "estimated" },
    };
    const value = s.value(got, place);
    assert.ok(isWhy(value) && value.value === undefined, id);
    assert.match(
      value.why,
      id === "debt" || id === "property-tax" ? file : /filled in most of Toledo’s total itself/,
    );
    // The Census Bureau asks only some places in 2024. One that it didn't ask has no hole there.
    if (id !== "debt") assert.equal(s.value({ people: got.people }, place), undefined, id);
  }
});
test("no sentence in the code makes that leap", () => {
  const leap =
    /reported (?:little or )?no\b|[Aa]nother (?:place|body|district|government) may (?:do|run)|may do the policing|it has no police|doesn.t run (?:schools|its)|\bThe (?:city|town|county|district|state) does\b/;
  for (const file of readdirSync("src").filter((f) => f.endsWith(".ts"))) {
    const code = readFileSync("src/" + file, "utf8").replace(/\/\*[\s\S]*?\*\/|\/\/.*$/gm, "");
    assert.doesNotMatch(code, leap, file);
  }
  for (const file of ["facts.py", "opening.py"])
    assert.doesNotMatch(
      readFileSync("../engine/" + file, "utf8").replace(/""".*?"""|#.*$/gms, ""),
      leap,
      file,
    );
});
