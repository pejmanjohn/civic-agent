/* What the Census Bureau's file of local money gets wrong too often to compare or rank. engine/ruler.py holds that file against the
   lists that some states keep of the same money, and prints these shares. Run it after each new file, and copy them again. */

type Off = Partial<Record<string, string>>;
const debt = (where: string, share: string) =>
  `In ${where}, where the state counts the same debt, the Census Bureau’s number was off by two times or more for ${share}.`;
const counted = (what: string, share: string) =>
  `Where a state counts the same ${what}, the Census Bureau’s number was off by a quarter or more for ${share}.`;
const shares: Record<string, Off> = {
  debt: {
    city: debt("Texas and Minnesota", "1 city in 6"),
    town: debt("Texas and Minnesota", "1 city in 6"),
    county: debt("Texas", "1 county in 9"),
    district: debt("Texas", "1 special district in 10"),
    school: debt("Texas", "1 school district in 40"),
  },
  "property-tax": {
    city: counted("tax", "1 city in 3"),
    town: counted("tax", "1 town in 5"),
    county: counted("tax", "1 county in 7"),
    district: counted("tax", "1 special district in 6"),
  },
  fire: {
    city: counted("spending on fire protection", "1 city in 10"),
    town: counted("spending on fire protection", "1 town in 4"),
    county: counted("spending on fire protection", "1 county in 10"),
  },
  roads: { county: counted("spending on roads", "1 county in 10") },
};

/** Why a number of the Bureau's isn't compared for this kind of place, by the name of the subject. Nothing when it can be. */
export const unsure = (id: string, kind: string) => shares[id]?.[kind];
/** The subject that one line of the file belongs to. */
const subjectOf = (measure: string, category: string) =>
  !/^(?:us\/)?spending-governments\//.test(measure)
    ? ""
    : /\/(?:debt|borrowed)$/.test(measure)
      ? "debt"
      : measure.endsWith("/revenue") && category === "Property tax"
        ? "property-tax"
        : measure.endsWith("/spending") && category === "Fire"
          ? "fire"
          : "";
export const unsureLine = (measure: string, category: string, kind: string) =>
  unsure(subjectOf(measure, category), kind);
/** The list a state keeps itself, for an agent that wants to rank its places. */
export const ownList: Record<string, Record<string, string>> = {
  debt: { tx: "tx/taxes-debt/owed", mn: "mn/spending-cities/bonds" },
};
