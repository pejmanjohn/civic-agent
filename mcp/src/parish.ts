/* One office governs these cities and their whole parish. Its money is the parish's, and the Census Bureau counts only the city's
   people. Divided by those, Baton Rouge would spend twice as much on each resident as it does. So nobody divides, here or
   on the pages: WHOLE_PARISH in engine/facts.py is the same list, and test/meaning.test.mjs checks that. */
export const wholeParish: Record<string, string> = {
  "la/baton-rouge": "East Baton Rouge Parish",
  "la/lafayette": "Lafayette Parish",
};
const money = /^(?:us\/)?spending-governments\//;
/** The parish whose people a sum is spent on, when the city's own count isn't theirs. */
export const parishOf = (id: string, measure: string) => (money.test(measure) ? wholeParish[id] : undefined);

/** What a note says when a city's police serve other people than the city's. Vinita Park has 1,934, and its police serve 8,852.
    The rule of `_served` in engine/facts.py, which also reads these notes. */
export const policeCount = /^us\/results-crime\/police_(?:violent|property)$/;
const others = ["The FBI puts %", "% serves %", "%reports separately.%"];
export const servesOthers = (note: string) => `(${others.map((like) => `${note} LIKE '${like}'`).join(" OR ")})`;
export function served(note: string) {
  const counted = /^The FBI puts ([\d,]+) people in this department's area/.exec(note)?.[1];
  if (counted) return { people: +counted.replaceAll(",", ""), note };
  return / serves |reports separately\./.test(note) ? { people: undefined, note } : undefined;
}
export const whyNot = (name: string, parish: string) =>
  `${name}’s money is spent on all of ${parish}, and the count of residents is only the city’s, so we don’t divide one by the other.`;
