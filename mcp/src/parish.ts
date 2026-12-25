/* One office governs these cities and their whole parish. Its money is the parish's, and the Census Bureau counts only the city's
   people. Divided by those, Baton Rouge would spend twice as much on each resident as it does. So nobody divides, here or
   on the pages: WHOLE_PARISH in engine/facts.py is the same list, and test/meaning.test.mjs checks that. */
export const wholeParish: Record<string, string> = {
  "la/baton-rouge": "East Baton Rouge Parish",
  "la/lafayette": "Lafayette Parish",
  "la/terrebonne": "Terrebonne Parish",
};
const money = /^(?:us\/)?spending-governments\//;
/** The parish whose people a sum is spent on, when the city's own count isn't theirs. */
export const parishOf = (id: string, measure: string) => (money.test(measure) ? wholeParish[id] : undefined);
export const whyNot = (name: string, parish: string) =>
  `${name}’s money is spent on all of ${parish}, and the count of residents is only the city’s, so we don’t divide one by the other.`;
