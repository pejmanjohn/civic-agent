/* Which grades a school district has on its land, and who lives in which. Two districts can divide a town, and then a home has one of them. Or they lie on top of each other, one for
   the lower grades and one for the upper, and then every home has both and pays both. And some homes in the same town can be in a third one that has all grades. In December 2026 our
   pages said "One of 2" for all of that, and then "every home" where 1,405 people of Downers Grove live in other districts. So people decide here, and never land: see teach.ts.
   And the words say "people", because that is what was counted: a prison can be most of a township's people and none of its homes. */
import held from "../../registry/school-levels.json" with { type: "json" };
import type { Teaches } from "./teach.ts";

/** `does` is the Census Bureau's word for what it teaches. registry/school_levels.py has the ones where the Bureau's map says otherwise. */
export type District = { id: string; does?: string | null; /** For one that isn't in the registry. */ level?: "lower" | "upper" | "all" };
type Level = "lower" | "upper";
const SAYS: Record<string, Level> = { "Elementary Only": "lower", "Secondary Only": "upper" };
const OTHERWISE = new Map(Object.entries(held.levels).flatMap(([level, ids]) => ids.map((id) => [id, level] as const)));
/** Nothing for a district that has all grades on its land, also when it pays another one to teach some. */
const levelOf = ({ id, does, level: own }: District): Level | undefined => {
  const level = own ?? OTHERWISE.get(id) ?? SAYS[does ?? ""];
  return level === "lower" || level === "upper" ? level : undefined;
};
/** "for the lower grades", to stand beside its name. */
export const grades = (d: District) => {
  const level = levelOf(d);
  return level && `for the ${level} grades`;
};

/** How the districts of one town or county lie. `both`: every home has one of `lower` and one of `upper`. `mixed`: some homes have two, and others one of `whole`. */
export function lie<T extends District>(all: T[]) {
  const lower = all.filter((d) => levelOf(d) === "lower"),
    upper = all.filter((d) => levelOf(d) === "upper"),
    whole = all.filter((d) => !levelOf(d));
  return { lower, upper, whole, both: !whole.length && !!lower.length && !!upper.length, mixed: !!whole.length && !!(lower.length || upper.length) };
}
/** The name of one that has no page here, as somebody would say it. The Bureau has one for each stretch of a neighbor's district, "North Adams School District in Clarksburg (9-12)", and
    calls Bar Harbor's own only "Bar Harbor". */
export function unlisted(name: string): string {
  const plain = name.replace(/ in [^()]+(?: \([\dKG-]+\))?$/, "").replace(/ \([\dKG-]+\)$/, "");
  return /school|district|academy|educat|unified|union|regional/i.test(plain) ? plain : `${plain} School District`;
}
/** A district with the people of one town who live in it. */
export type Lived = District & { name: string; people: number };
/** The rows of teach.ts with their names. One office can teach the lower grades here and the upper ones there: whoever has both from Billings Public Schools is in one district for all
    grades, and whoever has the lower ones from a neighbor is in two. */
export function livedOf<T extends { id: string; name: string }>(town: string, rows: Teaches[], places: T[]): (T & Lived)[] | undefined {
  // One that the database doesn't have: then nobody can name them all.
  if (rows.some(({ id }) => id && !places.some((p) => p.id === id))) return;
  const all = new Map<string, Map<"lower" | "upper" | "all", number>>(), names = new Map<string, string>();
  for (const { id, name, people, grades } of rows) {
    const key = id || unlisted(name), of = all.get(key) ?? new Map();
    all.set(key, of.set(grades, (of.get(grades) ?? 0) + people));
    names.set(key, name);
  }
  return [...all].flatMap(([key, of]) => {
    const both = Math.min(of.get("lower") ?? 0, of.get("upper") ?? 0), row = places.find((p) => p.id === key);
    // Not every town is its own office: Clarksburg's older students go to North Adams, which runs its schools itself.
    const name = row ? names.get(key) || (key.includes("/schools/") ? row.name : key === town ? OWN : `${row.name}${/s$/.test(row.name) ? "’" : "’s"} school system`) : key;
    const base = { ...(row ?? ({ id: "" } as T)), name };
    return ([["all", (of.get("all") ?? 0) + both], ["lower", (of.get("lower") ?? 0) - both], ["upper", (of.get("upper") ?? 0) - both]] as const)
      .filter(([, people]) => people > 0)
      .map(([level, people]) => ({ ...base, people, level }));
  }).sort((a, b) => b.people - a.people);
}
/** Which of them a link that somebody passes on may name: 1,000 people of the town live there, or nine tenths of all. A link must not point at a few homes, so the share of a small
    town isn't enough. */
export function forLinks(rows: Teaches[]): string[] {
  const of = (grades: Teaches["grades"]) => rows.filter((r) => r.grades === grades).reduce((n, r) => n + r.people, 0), all = of("all") + Math.max(of("lower"), of("upper"));
  return [...new Set(rows.filter(({ id, people }) => id.includes("/schools/") && (people >= 1000 || people >= 0.9 * all)).map(({ id }) => id))];
}
/** A town that runs its schools itself. */
const OWN = "the town’s own school system";
export const upper1 = (s: string) => s[0]!.toUpperCase() + s.slice(1);
/** Whether these are for this file's words. Where a county runs the schools that most have, systems.ts has them. Geary County Schools in Kansas is a school district and no county, and
    the children of Monroe, Massachusetts, go to two other towns that run their schools themselves. */
export const ours = (rows: Teaches[]) => !!rows.length && (rows[0]!.id.includes("/schools/") || !/-(?:county|parish|borough)$/.test(rows[0]!.id)) && (rows.some(({ id }) => !id || id.includes("/schools/")) || rows.every(({ id }) => !/-(?:county|parish|borough)$/.test(id)));

/** The districts of a town by grades, the one with the most people first. `two`: how many live in two of them, one for the lower grades and one for the upper. `n`: all. */
function by(all: Lived[]) {
  const of = (level?: Level) => all.filter((d) => levelOf(d) === level).sort((a, b) => b.people - a.people);
  const [lower, upper, whole] = [of("lower"), of("upper"), of()], sum = (some: Lived[]) => some.reduce((n, d) => n + d.people, 0);
  const two = Math.max(sum(lower), sum(upper)), n = two + sum(whole);
  // Only where nobody lives in a third one, and where the map has both for everybody.
  const every = all.length === 2 && !whole.length && !!lower.length && sum(lower) === sum(upper);
  return { lower, upper, whole, two, n, every, most: (...some: Lived[]) => 2 * sum(some) > n };
}
/** Those a question about the schools of the town can mean: nine tenths of its people live there, or else 1,000 or more than half. The others are named beside them. In a small town that several divide, it
    can mean each. */
export function mainOnes<T extends Lived>(all: T[]): T[] {
  const { most, lower, upper, whole, n } = by(all), nearly = (some: Lived[]) => some.find((d) => d.people >= 0.9 * n);
  // Clover Park has 96 of 100 people in Lakewood, Washington. Whoever asks there means that one, or the two that nearly all have.
  const [one, a, b] = [whole, lower, upper].map(nearly), clear = one ? [one] : a && b ? [a, b] : [];
  if (clear.length) return all.filter((d) => clear.includes(d));
  const main = all.filter((d) => d.people >= 1000 || most(d));
  return main.length ? main : all;
}
/** Whether one without a page here has more of the town's people than this one, for the same grades. San Rafael's own two districts are on no list, and its answer was about Dixie's. */
export function behindUnlisted(all: Lived[], id: string): boolean {
  const { lower, upper, whole } = by(all), mine = [lower, upper, whole].find((some) => some.some((d) => d.id === id));
  return !!mine && !mine[0]!.id.includes("/schools/");
}
/** Whether everybody in the town lives in this one of its districts. */
export function everyHomes(all: Lived[], id: string): boolean {
  const { lower, upper, whole } = by(all), [mine] = all.filter((d) => d.id === id);
  if (!mine) return false;
  const level = levelOf(mine);
  return level ? !whole.length && (level === "lower" ? lower : upper).length === 1 : all.length === 1;
}

const list = (names: string[], last: string) => (names.length > 1 ? `${names.slice(0, -1).join(", ")} ${last} ${names.at(-1)}` : names[0]!);
const named = (some: Lived[], last = "or") => list(some.map((d) => d.name), last);
/** "A, B and C", for a sentence of one's own. */
export const toldNames = (some: Lived[], last = "and") => named(some, last);
const forThe = (level: Level) => `for the ${level} grades`;
/** "A for the lower grades and B for the upper". */
const inTwo = (lower: Lived[], upper: Lived[], comma = "") =>
  [lower.length && `${named(lower)} ${forThe("lower")}`, upper.length && `${named(upper)} ${forThe("upper")}`].filter(Boolean).join(`${comma} and `);

/** For an agent that asked about the schools of a town, and there are several: who lives where, with every name. */
export function toldAll(town: string, all: Lived[]): string {
  const { lower, upper, whole, two, most, every } = by(all);
  if (!two) return `More than one school district teaches in ${town}: ${named(all, "and")}.`;
  if (!lower.length || !upper.length) return `More than one school district teaches in ${town}: ${[lower.length || upper.length ? inTwo(lower, upper) : "", whole.length ? named(whole) : ""].filter(Boolean).join(", and ")}.`;
  const both = inTwo(lower, upper, ",");
  if (!whole.length) return `${every ? `Every home in ${town} is` : `Homes in ${town} are`} in two school districts: ${both}.`;
  return most(...whole)
    ? `Most people in ${town} belong to ${named(whole)}, for all grades. Some live in two school districts: ${both}.`
    : `Most people in ${town} live in two school districts: ${both}. Some belong to ${named(whole)}, for all grades.`;
}
/** The same in one line, over a list of their names. */
export function toldShort(all: Lived[]): string {
  const { lower, upper, whole, two, most, every } = by(all), PAIR = "one for the lower grades and one for the upper";
  if (!two || !lower.length || !upper.length) return "Each of these teaches in a part of it.";
  if (!whole.length) return `${every ? "Every home there is" : "Homes there are"} in two, ${PAIR}.`;
  return most(...whole) ? `Most people there live in one district for all grades. Some live in two, ${PAIR}.` : `Most people there live in two, ${PAIR}. Some live in one for all grades.`;
}

/** Somebody asked about the schools of a town and hears about one of its districts. This says who lives in it and names every other one: "Mendota Community Consolidated School District
    289 has only the lower grades. For the upper grades, homes in Mendota are in Mendota Township High School District 280." Nothing where everybody lives in this one. */
export function theOthers(town: string, all: Lived[], id: string): string | undefined {
  // Santa Rosa City Schools has all grades for 70,670 people of the town, and only the upper ones for the others.
  const { lower, upper, whole, two, most } = by(all), one = all.find((d) => d.id === id && !levelOf(d)) ?? all.find((d) => d.id === id);
  if (!one || all.length === 1) return;
  const level = levelOf(one), rest = (some: Lived[]) => some.filter((d) => d !== one);
  if (!level) {
    const others = rest(whole), pair = two ? inTwo(lower, upper) : "";
    return [
      `${most(one) ? "Most" : "Some"} people in ${town} belong to ${one.name}.`,
      others.length && `${most(others[0]!) ? "Most" : "Some"} belong to ${named(others)}.`,
      pair && `${2 * two > two + whole.reduce((n, d) => n + d.people, 0) ? "Most" : "Some"} ${lower.length && upper.length ? "live in two:" : "belong to"} ${pair}.`,
    ].filter(Boolean).join(" ");
  }
  const [theirs, other] = level === "lower" ? [upper, "upper" as const] : [lower, "lower" as const], same = rest(level === "lower" ? lower : upper), [first, ...more] = theirs;
  const say = [`${upper1(one.name)} has only the ${level} grades.`];
  if (first)
    say.push(
      !more.length
        ? `For the ${other} grades, ${whole.length ? `${most(first) ? "most" : "some"} people in ${town} belong to` : `homes in ${town} are in`} ${first.name}.`
        : most(first)
          ? `For the ${other} grades, most people in ${town} belong to ${first.name}, and some to ${named(more)}.`
          : `For the ${other} grades, homes in ${town} are in ${named(theirs)}, by address.`,
    );
  if (same.length) say.push(most(same[0]!) ? `For the ${level} grades, most people belong to ${same[0]!.name}${same.length > 1 ? `, and some to ${named(same.slice(1))}` : ""}.` : `For the ${level} grades, some people belong to ${named(same)}.`);
  if (whole.length) say.push(`${most(...whole) ? "Most" : "Some"} people belong to ${named(whole)}, for all grades.`);
  return say.join(" ");
}

const BY_ADDRESS = "Which one it is depends on the address.", TWO = "in two school districts, one for the lower grades and one for the upper.";
type Group<T> = { what: string; of: T[]; name?: string; lines: string[] };
/** The districts of a town as the list of who decides shows them: one line for each that most homes have, with every other one named under it. */
export function homesOf<T extends Lived>(all: T[]): Group<T>[] {
  const { lower, upper, whole, two, n, most, every } = by(all) as ReturnType<typeof by> & Record<"lower" | "upper" | "whole", T[]>;
  const levels = [["lower", lower], ["upper", upper]] as const, pair = !!lower.length && !!upper.length;
  // Most homes are in two, or all of them.
  if (2 * two > n || !whole.length) {
    const now: Group<T>[] = levels.flatMap(([level, of]) => {
      if (!of.length) return [];
      const what = `The school district, ${forThe(level)}`, [first, ...more] = of as [T, ...T[]];
      if (more.length && !most(first)) return [{ what, of, lines: [BY_ADDRESS] }];
      return [{ what, of: [first], lines: more.length ? [`For these grades, some people here belong to ${named(more)}.`] : [] }];
    });
    now[0]!.lines.unshift(
      ...(pair ? [whole.length ? `Most people here live ${TWO}` : every ? `Every home here is ${TWO}` : `Homes here are ${TWO}`] : whole.length ? ["Most people here belong to this one."] : []),
      ...(whole.length ? [`Some belong to ${named(whole)}, for all grades.`] : []),
    );
    return now;
  }
  const [first, ...more] = whole as [T, ...T[]];
  if (most(first))
    return [{
      what: "The school district",
      of: [first],
      lines: all.length === 1 ? [] : ["Most people here belong to this one.", ...(more.length ? [`Some belong to ${named(more)}.`] : []), ...(two ? [`Some ${pair ? "live in two:" : "belong to"} ${inTwo(lower, upper)}.`] : [])],
    }];
  return two
    ? [{ what: "The school district", name: `One or two of ${all.length.toLocaleString("en-US")}`, of: [...whole, ...lower, ...upper] as T[], lines: [MIXED] }]
    : [{ what: "The school district", of: whole, lines: [BY_ADDRESS] }];
}
const MIXED = "It depends on the address. Some homes are in one district for all grades. Others are in two, one for the lower grades and one for the upper.";
/** The districts of a county, or of a town where nobody has counted who lives in which. */
export function groups<T extends District>(all: T[]): Group<T>[] {
  const { lower, upper, whole, both, mixed } = lie(all);
  if (mixed) return [{ what: "The school district", name: `One or two of ${all.length.toLocaleString("en-US")}`, of: [...whole, ...lower, ...upper], lines: [MIXED] }];
  const said = [[lower, "The school district, for the lower grades"], [upper, "The school district, for the upper grades"], [whole, "The school district"]] as const;
  const now = said.flatMap(([of, what]) => (of.length ? [{ what, of: [...of], lines: of.length > 1 ? [BY_ADDRESS] : [] }] : []));
  if (both) now[0]!.lines.unshift(`Homes here are ${TWO}`);
  return now;
}
