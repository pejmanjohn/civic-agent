import towns from "../../registry/town-systems.json" with { type: "json" };

/** A county in North Carolina can have two or three school systems: its own, and those of some cities. The national files count all of them under the county.
    registry/town-systems.json has the systems of every town in such a county, from the land that they share: the first one runs the schools there, and the others teach there, too. */
const listed: Record<string, Record<string, string[]>> = towns;

/** Whole words only: the town of Ruth isn't in the name of Rutherford County Schools. */
const words = (name: string) => ` ${name.toLowerCase().replace(/\bmt\b\.?/g, "mount").replace(/[^a-z0-9]+/g, " ").trim()} `;
/** "orange county", from nc/orange-county. */
const countyOf = (id: string) => id.slice(id.indexOf("/") + 1);
const its = (county: string, town: string) => Object.entries(listed[county] ?? {}).find(([name]) => words(name) === words(town))?.[1] ?? [];
/** The county's own system. */
const own = (systems: string[], county: string) => systems.find((s) => words(s).startsWith(words(countyOf(county).replace(/-(?:county|parish|borough)$/, ""))));

/** The one that runs the schools in a town, or the one of this name. `systems` begins with the largest, and that one stands for the whole county, which is what "*" asks for. A place
    without a government of its own is in no list: it has the system of its name, or else the county's own. */
export function systemOf(systems: string[], town: string, county: string): string | undefined {
  if (!town || town === "*") return systems[0];
  const [first = ""] = its(county, town);
  return systems.find((s) => s === first) ?? systems.find((s) => words(s).includes(words(town))) ?? own(systems, county) ?? systems[0];
}
export const spoken = (system: string) => system.replace(/ School$/, " Schools");
/** Who else teaches there. */
export const alsoThere = (town: string, county: string): string[] => its(county, town).slice(1).map(spoken);
/** Whether to say the system's name and not the county's: "The schools in Asheville are Asheville City Schools", and "Wake County runs the schools in Raleigh". */
export const hasOwnName = (system: string, systems: string[], town: string, county: string) =>
  its(county, town).length ? system !== own(systems, county) : words(system).includes(words(town)) && !words(system).startsWith(words(countyOf(county)));
