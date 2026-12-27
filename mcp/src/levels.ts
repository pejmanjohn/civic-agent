/* Which grades a school district has on its land. Two districts can divide a town, and then a home has one of them. Or they lie on top of each other, one for the lower
   grades and one for the upper, and then every home has both and pays both. In December 2026 that was so in 942 towns, and our pages said "One of 2". */
import held from "../../registry/school-levels.json" with { type: "json" };

/** `does` is the Census Bureau's word for what it teaches. registry/school_levels.py has the ones where the Bureau's map says otherwise. */
export type District = { id: string; does?: string | null };
type Level = "lower" | "upper";
const SAYS: Record<string, Level> = { "Elementary Only": "lower", "Secondary Only": "upper" };
const OTHERWISE = new Map(Object.entries(held.levels).flatMap(([level, ids]) => ids.map((id) => [id, level] as const)));
const PARTLY = held.partly as Record<string, Level | "both" | "all" | undefined>;
/** Nothing for a district that has all grades on its land, also when it pays another one to teach some. */
const levelOf = ({ id, does }: District): Level | undefined => {
  const level = OTHERWISE.get(id) ?? SAYS[does ?? ""];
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
/** Whether some homes in this town have another district for the same grades, one with so little of the town that it isn't on its list. */
export const partly = (town: string, d: District) => {
  const some = PARTLY[town];
  return !!some && (some === "both" || some === "all" || some === levelOf(d));
};
/** Whether some homes in this town have one district for all grades, though its list has none. */
export const someWhole = (town: string) => PARTLY[town] === "all";
/** Whether some homes in this town have any district that isn't on its list. */
export const someOther = (town: string) => !!PARTLY[town];
/** Whether every home in the town has this one of its districts. */
export const everyHomes = <T extends District>(town: string, all: T[], d: T) => {
  const { lower, upper, both } = lie(all);
  return both && (levelOf(d) === "lower" ? lower : upper).length === 1 && !partly(town, d);
};

const BY_ADDRESS = "Which one it is depends on the address.";
/** The districts of a town or county as the list of who decides shows them: one line for each that every home has one of. */
export function groups<T extends District>(place: string, all: T[]): { what: string; of: T[]; name?: string; lines: string[] }[] {
  const { lower, upper, whole, both, mixed } = lie(all);
  if (mixed)
    return [
      {
        what: "The school district",
        name: `One or two of ${all.length.toLocaleString("en-US")}`,
        of: [...whole, ...lower, ...upper],
        lines: ["It depends on the address. Some homes are in one district for all grades. Others are in two, one for the lower grades and one for the upper."],
      },
    ];
  const said = [[lower, "The school district, for the lower grades"], [upper, "The school district, for the upper grades"], [whole, "The school district"]] as const;
  const now = said.flatMap(([of, what]) =>
    of.length ? [{ what, of: [...of], lines: of.length > 1 ? [BY_ADDRESS] : partly(place, of[0]) && !someWhole(place) ? ["For these grades, some homes here are in another one."] : [] }] : [],
  );
  if (both)
    now[0].lines.unshift(
      someWhole(place)
        ? "Homes here are in two school districts, one for the lower grades and one for the upper. Some are in one for all grades."
        : "Every home here is in two school districts, one for the lower grades and one for the upper.",
    );
  return now;
}

/** Somebody asked about the schools of a town and hears about one of its two districts. This names the other one: "Mendota Community Consolidated School District 289 has only the
    lower grades. For the upper grades, homes in Mendota are in Mendota Township High School District 280." Nothing where every home has one district. */
export function theOther<T extends District & { name: string }>(town: { id: string; name: string }, all: T[], one: T): string | undefined {
  const { lower, upper, both } = lie(all), level = levelOf(one);
  if (!both || !level) return;
  const [rest, theirs] = level === "lower" ? [upper, "upper"] : [lower, "lower"];
  const some = someWhole(town.id) || partly(town.id, rest[0]) ? "most homes" : "homes", names = rest.map((d) => d.name);
  const where = names.length > 3 ? `one of ${names.length} others, by address` : names.length > 1 ? `${names.slice(0, -1).join(", ")} or ${names.at(-1)}, by address` : names[0];
  return `${one.name} has only the ${level} grades. For the ${theirs} grades, ${some} in ${town.name} are in ${where}.`;
}
