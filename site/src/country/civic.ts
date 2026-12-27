/* civic.sh is about what somebody in office decides, pays for or answers for. These subjects describe the people and the homes of a place.
   They may stand beside a civic number, and they never lead. No Node, no Astro and no database here, because the Worker runs this too. */
const BACKGROUND = new Set(['people', 'is-my-town-shrinking', 'income', 'are-paychecks-keeping-up', 'poverty', 'child-poverty', 'unemployment', 'weekly-pay', 'rent', 'home-value', 'own-home', 'internet', 'health-insurance', 'college', 'commute', 'age', 'born-abroad']);
export const background = (id: string): boolean => BACKGROUND.has(id);
/** What is civic first, then the rest. Nothing is left out, and each half keeps its order. */
export const civicFirst = <T>(all: T[], id: (x: T) => string): T[] => all.toSorted((a, b) => Number(background(id(a))) - Number(background(id(b))));
/** The subject of a fact. What opens a page can be how many people there are, or how much that changed (engine/opening.py). */
export const factId = ({ id, rule }: { id: string; rule?: string }): string => (id === 'opening' && /^(?:people|count)$/.test(rule ?? '') ? 'people' : id);
