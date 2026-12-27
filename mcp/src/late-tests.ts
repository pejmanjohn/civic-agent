/** Which test of a town's drinking water wasn't done or reported as required, when, and how the EPA lists it now: registry/late-tests.json, which registry/late_tests.py makes from the EPA's file.
    "1 test was missed or late, so nobody can be sure" frightened every reader in Mendota, Illinois. A late test isn't a result, and what a test found isn't in that list. */
import file from "../../registry/late-tests.json" with { type: "json" };

/** The EPA's codes hold a test that was missed, one whose result came late or never, and one by a laboratory without a certificate. Its list doesn't always say which, so this says what is true of all. */
export const AS_REQUIRED = "done or reported as required";
/** "The test for bacteria", or "of the treatment". In the order in which they are read. */
const WHAT: Record<string, string> = {
  L: "for lead and copper", Q: "for lead and copper at the source", P: "of the water’s effect on pipes", B: "for bacteria", S: "for germs in the source water", T: "of the treatment", C: "for chlorine or another disinfectant",
  Y: "for byproducts of disinfecting", K: "for organic carbon", N: "for nitrate", I: "for nitrite", A: "for arsenic", M: "for metals and other substances", O: "for industrial and farm chemicals", R: "for radioactivity",
};
const MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
const NUMBERS = ["no", "one", "two", "three", "four", "five", "six", "seven", "eight", "nine", "ten"];
const inWords = (n: number) => NUMBERS[n] ?? n.toLocaleString("en-US");
const month = (yymm: string) => MONTHS[Number(yymm.slice(2)) - 1];
const year = (yymm: string) => `${Number(yymm.slice(0, 2)) > 60 ? 19 : 20}${yymm.slice(0, 2)}`;
const list = (all: string[]) => (all.length < 3 ? all.join(" and ") : `${all.slice(0, -1).join(", ")} and ${all.at(-1)}`);
const times = (n: number) => (n === 1 ? "once" : n === 2 ? "twice" : `${n.toLocaleString("en-US")} times`);

/** What the file has for a place, when its period is that of the count beside it. */
export function lateAt(place: string, period: string) {
  const [state, tail] = [place.slice(0, 2), place.slice(3)], all = (file.places as Record<string, string>)[state];
  if (period !== file.period || !all) return undefined;
  const at = all.indexOf(`;${tail}:`);
  const m = at < 0 ? null : /^([A-Z]+)(\d+),(\d{4})-(\d{4})?([ROA])(\d*)$/.exec(all.slice(at + tail.length + 2, all.indexOf(";", at + 1)));
  return m ? { kinds: Object.keys(WHAT).filter((k) => m[1].includes(k)), times: Number(m[2]), from: m[3], to: m[4], how: m[5] as "R" | "O" | "A", some: Number(m[6]) } : undefined;
}
/** "The test for lead and copper wasn’t done or reported as required, once. The EPA lists it from July to December 2025." and how it is listed.
    The months are those of the EPA's entry, and not always those of the test: Mendota's late samples were for January to June 2025, by the city's own notice, and the entry begins in July. */
export function lateTests(place: string, period: string): { first: string; more: string } | undefined {
  const t = lateAt(place, period);
  if (!t) return undefined;
  const one = t.times === 1, what = t.kinds.map((k) => WHAT[k]);
  const when = !t.to ? (one ? `since ${month(t.from)} ${year(t.from)}` : `from ${month(t.from)} ${year(t.from)} on`) : t.to === t.from ? `in ${month(t.from)} ${year(t.from)}` : `from ${month(t.from)}${year(t.from) === year(t.to) ? "" : ` ${year(t.from)}`} to ${month(t.to)} ${year(t.to)}`;
  const dated = `The EPA lists ${one ? "it" : "the last one"} ${when}.`;
  // More than three would be a wall of words. Then it says how many, and names lead and copper where it is one of them.
  const first =
    what.length === 1
      ? `The test ${what[0]} wasn’t ${AS_REQUIRED}, ${times(t.times)}. ${dated}`
      : `${what.length > 3 ? `Tests of ${inWords(what.length)} kinds, ${what[0]} among them,` : `Tests ${list(what)}`} weren’t ${AS_REQUIRED}, ${times(t.times)} in all. ${dated}`;
  return { first, more: `${t.kinds.join() === "L" ? "The samples for lead and copper can be from the months before the EPA’s dates. " : ""}${listed(t.how, t.how === "R" ? t.times : t.some, t.times)}` };
}
/** The EPA's own words, and what they mean by its own page (ECHO, SDWA download summary). "Resolved": the system is back in line, the rule no longer applied, or no more was needed.
    "Archived": not resolved, and off the EPA's books. By that page those are old, but its file has 11,058 from 2026 among them, so we only quote the word. Neither says what a test found. */
function listed(how: "R" | "O" | "A", some: number, all: number): string {
  // In the answer this comes after the sentences about lead, so "it" would be read as something else.
  const those = all === 1 ? "that test" : some < all ? `${inWords(some)} of those tests` : all === 2 ? "both tests" : "all of those tests";
  const says =
    how === "R"
      ? `The EPA lists ${those} as “resolved”, which says that the case${all === 1 ? " is" : "s are"} closed.`
      : how === "O"
        ? `The EPA still lists ${those} as open.`
        : `The EPA lists ${those} as “archived”, and not as “resolved”.`;
  return `${says} What the test${all === 1 ? "" : "s"} found isn’t in its list.`;
}
/** For a place that the file doesn't have. */
export const missing = "That doesn’t say what the tests found.";
