/** In which school districts the people of a town live. registry/town_districts.py counts them from the blocks of the 2020 Census on the maps of 2026. This is the only place that
    knows whether a district is the only one of a town: people decide it, and not land. A town that isn't in the list has one district for everybody. */
import list from "../../registry/town-districts.json" with { type: "json" };

export type Teaches = {
  /** Our address, or nothing for a district without a page here, such as the one of a military base. */
  id: string;
  people: number;
  /** The name of the system where a county, a city or a town runs it, or of a district without a page. */
  name: string;
  grades: "lower" | "upper" | "all";
};
const held = list as unknown as Record<string, [id: string, people: number, name?: string, grades?: Teaches["grades"] | ""][]>;
/** The same, also for the towns of North Carolina with a single system, where the county has several and nothing else says which one it is. */
export const listed = (town: string): Teaches[] => (held[town] ?? []).map(([id, people, name = "", grades]) => ({ id, people, name, grades: grades || "all" }));
/** Every district in which somebody lives, the one with the most people first. Nothing when everybody lives in the same one. */
export const teaching = (town: string): Teaches[] => ((all) => (all.length > 1 ? all : []))(listed(town));
/** So many people live in the town. Where districts have only some of the grades, everybody has two. */
export const everybody = (all: Teaches[]) => Math.max(...(["lower", "upper"] as const).map((g) => all.reduce((n, d) => n + (d.grades === "all" || d.grades === g ? d.people : 0), 0)), 0);
