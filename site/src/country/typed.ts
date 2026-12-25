/* Is this somebody's street address? The question boxes ask before they send anything, because an address is a home. It
   goes to POST /address and nowhere else. No Node, no page and no database here: the browser and the Worker both run it. */

const SURE = 'st|street|ave?|avenue|rd|road|blvd|boulevard|dr|drive|ln|lane|pl|ter|terrace|cir|circle|hwy|highway|pkwy|parkway|sq|trl|trail|plz|plaza|broadway|route|rte|pike|turnpike|tpke|alley|aly|xing|expy|fwy|cove|calle|cll|avenida|carr|carretera|camino|paseo';
/** Also everyday words, so what comes after has to look like the rest of an address. */
const MAYBE = 'ct|court|place|way|square|loop|row|run|path|walk|point|pt|bypass|cv';
const NUMBER = String.raw`[nsew]?\d{1,6}[a-z]?(?:-\d{1,5})?(?: 1/2)?`;
const WORD = String.raw`[\p{L}\d][\p{L}\d.'’/-]*`;
const REST = String.raw`(?=\s*$|\s*[,#]|\s+(?:[ns]?[ew]|[ns])\b|\s+(?:apt|unit|suite|ste|fl)\b|\s+\d{5}\b|\s+[\p{L}.' ]+(?:,|\s)\s*[a-z]{2}\b)`;
const PLACES = [
  new RegExp(String.raw`^${NUMBER}\s+(?:${WORD}\s+){0,5}?(?:${SURE})\b\.?`, 'iu'),
  new RegExp(String.raw`^${NUMBER}\s+(?:${WORD}\s+){1,5}?(?:${MAYBE})\b\.?${REST}`, 'iu'),
  /* No kind of street, but a ZIP code or a city and a state at the end: 200 The Embarcadero, San Francisco, CA */
  new RegExp(String.raw`^${NUMBER}\s+(?:${WORD},?\s+){1,9}\d{5}(?:-\d{4})?\s*$`, 'iu'),
  new RegExp(String.raw`^${NUMBER}\s+(?:${WORD}\s+){0,5}${WORD},\s*[\p{L}.' -]+,?\s+[a-z]{2}\s*$`, 'iu'),
];
/** Words that a question has and a street doesn't: "2024 spending on road repairs", "3 people a day". */
const ASKS = /\b(?:what|who|how|why|when|which|does|did|are|is|was|were|has|have|per|for|on|than|more|less|spen[dt]\w*|budget|tax(?:es)?|crimes?|people|residents|students|teachers|cities|towns|counties|states|years?|days?|months?|percent|million|billion|dollars|votes?|killed|largest|biggest|most|least)\b/iu;
const BOX = /\bp\.?\s*o\.?\s*box\b|^\s*box\s+\d/iu;

/** The address in what somebody typed, from its number on, or nothing: "who represents 129 N 2nd St, Yakima WA?" */
export function streetAddress(text: string): string | undefined {
  for (const { index } of text.matchAll(/(?<![\p{L}\d$.,/-])[nsew]?\d{1,6}[a-z]?(?:-\d{1,5})?\s/giu)) {
    const from = text.slice(index).replace(/[?!.\s]+$/, ''), hit = PLACES.map((p) => p.exec(from)?.[0]).find(Boolean);
    if (hit && !ASKS.test(hit)) return from;
  }
  return undefined;
}
/** Whether it could become an address while somebody types. Until it is clear, a box sends nothing anywhere. */
export const startsLikeAddress = (text: string) => /^\s*[nsew]?\d{1,6}[a-z]?(?:-\d{1,5})?\s+\S/iu.test(text) && !ASKS.test(text);
export const postBox = (text: string) => BOX.test(text);
