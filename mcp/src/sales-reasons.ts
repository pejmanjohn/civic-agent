/** What a sales tax is for that changes on January 1, 2027, by the notices of Washington and Missouri: registry/sales-reasons.json, which registry/sales_reasons.py makes. In every
    place there, the parts add up to the change in the state's own list. For any other place nothing is said. */
import file from "../../registry/sales-reasons.json" with { type: "json" };

type Part = { points: string; for: string };
type Notice = { who: string; kind: string; parts: Part[]; url: string; places: string[] };
/** "2027-Q1", as the rates have it. */
const QUARTER = `${file.day.slice(0, 4)}-Q${Math.ceil(Number(file.day.slice(5, 7)) / 3)}`;
const CHILDREN = "services for children and their families";
const named = (n: Notice) => (n.kind === "district" ? `the ${n.who}` : n.who);
const upper = (t: string) => t[0].toUpperCase() + t.slice(1);
const and = (all: string[]) => (all.length < 3 ? all.join(" and ") : `${all.slice(0, -1).join(", ")} and ${all.at(-1)}`);
/** What it is on a purchase of $100: "37.5 cents". */
const cents = (p: Part) => {
  const n = Math.round(Math.abs(Number(p.points)) * 1000) / 10;
  return n === 100 ? "$1" : `${n} cent${n === 1 ? "" : "s"}`;
};
/** "10 cents on $100 for transportation and 1 cent for …", the largest first. Only the first one says of how much. */
const told = (parts: Part[], first = true) =>
  and(
    parts
      .toSorted((a, b) => Number(b.points) - Number(a.points))
      .map((p, i) => cents(p) + (first && !i ? " on $100" : "") + (p.for ? ` for ${p.for}` : " as a general tax")),
  );

/** The notices that a place is in, its own first and its county's behind it. A city's own cent for children comes off its county's: both have a notice, and people pay it once. */
export function noticesOf(place: string, period = QUARTER): Notice[] {
  if (period !== QUARTER) return [];
  const all = (file.notices as Notice[]).filter((n) => n.places.includes(place)).sort((a, b) => Number(a.kind === "county") - Number(b.kind === "county"));
  const own = all.some((n) => n.kind === "city" && n.parts.some((p) => p.for === CHILDREN));
  return all.map((n) => (own && n.kind === "county" ? { ...n, parts: n.parts.filter((p) => p.for !== CHILDREN) } : n));
}
const ending = (all: Notice[]) => all.some((n) => n.parts.some((p) => p.points.startsWith("-")));
/** "King County added this tax." It is said before the day and after it, and by name: on the page "it" would be the light over it. */
export function whoAdded(place: string, period?: string): string | undefined {
  const all = noticesOf(place, period);
  if (!all.length) return;
  return ending(all) ? endsAt(all) : `${upper(and(all.map(named)))} added this tax.`;
}
const endsAt = (all: Notice[], much = "", past = false) => {
  const [{ parts }] = all;
  if (all.length === 1 && parts.length === 1 && parts[0].for) return `${upper(named(all[0]))}’s tax${much} for ${parts[0].for} ${past ? "ended" : "ends"}.`;
};
/** "Kelso and Cowlitz County each add 10 cents on $100 for local law enforcement." With `past`, it is said after the day. */
export function whatFor(place: string, period?: string, past = false): string | undefined {
  const [is, adds, add] = past ? ["was", "added", "added"] : ["is", "adds", "add"];
  const all = noticesOf(place, period);
  if (!all.length) return;
  if (ending(all)) return endsAt(all, ` of ${cents(all[0].parts[0])} on $100`, past);
  const one = all[0];
  if (all.length === 1 && one.kind === "district") return `That ${is} ${cents(one.parts[0])} more on $100, for ${named(one)}.`;
  if (all.length === 1) return `${upper(named(one))} ${adds} ${told(one.parts)}.`;
  if (new Set(all.map((n) => told(n.parts))).size === 1) return `${upper(and(all.map(named)))} each ${add} ${told(one.parts)}.`;
  return `${all.map((n, i) => `${i ? named(n) : upper(named(n))} ${adds} ${told(n.parts, !i)}`).join(", and ")}.`;
}
