import names from "../../registry/system-names.json" with { type: "json" };
import { called } from "../../site/src/country/words.ts";
import { everybody, listed, type Teaches } from "./teach.ts";

/** The schools that a county runs. In North Carolina a county can have two or three systems: its own, and those of some cities. The national files count all of them under the
    county. And a town can lie in two counties, or have a district of its own in one, as in Tennessee. */

const said: Record<string, string> = names;
/** A system's name as people write it. The files have "Hickory Public Schools", "Catawba County School" and "Burke County Board of Education". */
export const spoken = (system: string) => ((name) => said[name] ?? name)(system.replace(/ School$/, " Schools"));

/** Whole words only: the town of Ruth isn't in the name of Rutherford County Schools. */
const words = (name: string) => ` ${name.toLowerCase().replace(/\bmt\b\.?/g, "mount").replace(/[^a-z0-9]+/g, " ").trim()} `;
/** "orange", from nc/orange-county. */
const base = (county: string) => words(county.slice(county.indexOf("/") + 1).replace(/-(?:county|parish|borough)$/, ""));
/** Whether it is the county's own system and not a city's. */
const isOwn = (system: string, county: string) => words(system).startsWith(base(county));

/** One of a county's systems: the one of this name, or the one of this town by its name, or else the county's own. `systems` begins with the largest, and that one stands for the whole
    county, which is what "*" asks for. */
export function systemOf(systems: string[], asked: string, county: string): string | undefined {
  if (!asked || asked === "*") return systems[0];
  return systems.find((s) => spoken(s) === asked) ?? systems.find((s) => words(s).includes(words(asked))) ?? systems.find((s) => isOwn(s, county)) ?? systems[0];
}

/** Whose schools a town has. `city` is the system's name, to open it under its county, and `say` names everybody who teaches there. */
export type Runs = { id: string; city?: string; say: string; /** Whether somebody else teaches there, too. */ shared?: true };
const RUN = new Set("ak md nc tn va".split(" "));
const inWords = (list: string[]) => (list.length > 1 ? `${list.slice(0, -1).join(", ")} and ${list.at(-1)}` : list[0]);
const NUMBER = ["", "one", "two", "three", "four", "five", "six", "seven", "eight", "nine"];

/** For the towns where a county runs the schools of most people. The town's own system comes first, by its name, as in Asheville, and else the one with the most people. Everybody
    else in whose schools somebody lives is named. Nothing where school districts do it, or where one county's only system does. */
export async function runByCounty(db: D1Database, town: { id: string; name: string }): Promise<Runs | undefined> {
  const all = listed(town.id), first = all.find((d) => d.id);
  if (!first || !RUN.has(town.id.slice(0, 2)) || first.id.includes("/schools/") || first.id === town.id) return;
  const here = called(town.name).replace(/^(?:Town|City|Village) of /, "");
  const { results } = await db
    .prepare("SELECT id,name FROM places WHERE id IN (SELECT value FROM json_each(?)) AND active=1")
    .bind(JSON.stringify(all.map((d) => d.id).filter(Boolean)))
    .all<{ id: string; name: string }>();
  const place = new Map(results.map((p) => [p.id, called(p.name)]));
  // "Marion County’s school system", where it has no name of its own. The same words as in levels.ts.
  const name = (d: Teaches) => d.name || (d.id.includes("/schools/") ? place.get(d.id)! : `${place.get(d.id)}’s school system`);
  const own = all.find((d) => d.id && d.id !== town.id && !isOwn(d.name || name(d), d.id) && words(name(d)).includes(words(here)));
  const mine = own ?? first;
  /* A county can have a town twice: once with all grades, and once with the upper ones, over a district that has only the lower. */
  const each = all
    .filter((d, i) => all.findIndex((o) => o.id === d.id && o.name === d.name) === i)
    .map((d) => ((same) => ({ d, name: name(d), people: everybody(same), part: same.length > 1 || d.grades === "all" ? "" : d.grades }))(all.filter((o) => o.id === d.id && o.name === d.name)));
  const main = each.find((e) => e.name === name(mine) && e.d.id === mine.id)!, others = each.filter((e) => e !== main);
  const city = main.d.id.includes("/schools/") ? undefined : main.d.name || undefined;
  if (!others.length)
    return {
      id: main.d.id,
      ...(city && { city }),
      say: city && (!isOwn(city, main.d.id) || (words(city).includes(words(here)) && !words(city).startsWith(words(place.get(main.d.id) ?? "")))) ? `The schools in ${here} are ${city}.` : `${place.get(main.d.id)} runs the schools in ${here}.`,
    };
  const full = (e: (typeof each)[number]) => (e.part ? `${e.name}, which has only the ${e.part} grades` : e.name), few = others.map(full);
  return {
    id: main.d.id,
    ...(city && { city }),
    shared: true,
    say:
      main.people * 2 > everybody(all) && !main.part
        ? `Most people in ${here} belong to ${main.name}. Some belong to ${inWords(few)}.`
        : `Homes in ${here} are in ${NUMBER[each.length]} school systems: ${inWords(each.map(full))}. This is about ${main.name}.`,
  };
}
