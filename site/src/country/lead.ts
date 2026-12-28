/* What our record of drinking water can't know. It has the rules that a water system broke. When more than one in ten of the taps tested have too much lead
   or copper, the system has to do more about it, but "an AL exceedance is not a violation" (EPA, Lead and Copper Rule: A Quick Reference Guide, 816-F-08-018).
   That holds for every community water system. A parent in Mendota, Illinois read "no broken health rule" while the city's own report had lead over the limit. So
   whoever says how many rules were broken, or that none was, says this with it. site/scripts/check-water.mjs looks for one that doesn't. No database and no Node
   here, because the Worker runs this too. */

/** The yearly report has it: 40 CFR 141.153(d)(4)(vi), the level of nine in ten taps and how many were over. */
export const LEAD = 'Too much lead or copper isn’t counted as a broken rule, so look for it in the water system’s yearly report.';
/** Once, and at the end. */
export const withLead = (say: string): string => (say.includes(LEAD) ? say : `${say} ${LEAD}`);

/** The EPA's search for these reports: one address for every state, territory and tribe. Of seven systems tried on December 27, 2026, it had the way to the report for New
    York City, Seattle and Dayton, Ohio, and only a telephone number for Boise, Stowe, Vermont, Mendota, Illinois and Marfa, Texas. So it is never promised as the way to the report. */
export interface Report { url: string; name: string; says: string }
export const REPORT: Report = {
  url: 'https://ordspub.epa.gov/ords/safewater/f?p=136:102',
  name: 'Look up your water system at the EPA',
  says: 'The yearly report comes by July 1. None came? Call the number on your water bill. The EPA has some of the reports, and many phone numbers.',
};

/** Does this say how many health rules were broken, or that none was? */
export const CLAIMS = /health violations?\b|violations? of (?:a )?health rules?\b|(?:broken?|broke|breaks?) (?:\*\*)?(?:a|an|no|one|its|\d[\d,]*)?(?:\*\*)? ?(?:\*\*)?(?:broken )?health rules?|broken health rules?\b|rules? broken/i;
/** How often a test wasn't done or reported as required, out of the answer about water: "The test for lead and copper wasn’t done or reported as required, once. …" The sign under the water tower has it. */
export function lateTimes(say: string): number {
  const times = / done or reported as required,? (once|twice|[\d,]+ times)\b/.exec(say)?.[1], more = times ? undefined : /(?:^|\. )([\d,]+) tests? (?:wasn|weren)’t done or reported as required\./.exec(say)?.[1];
  return times === 'once' ? 1 : times === 'twice' ? 2 : Number((times?.replace(' times', '') ?? more ?? '0').replace(/,/g, ''));
}
