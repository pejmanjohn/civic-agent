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
/** Things that are counted and are street names as well: "911 calls", "40 schools" and 88 School St. They only count when no
    kind of street comes after them, so they stay out of the list above. */
const COUNTED = /^(?:calls?|shootings?|murders?|homes?|houses?|schools?|kids?|cops?|times?|hours?|minutes?|miles?|dollars|bucks)$/iu;
/** A number with a kind of street a few words after it, or with an ordinal such as 5th. */
const STREETY = new RegExp(String.raw`^${NUMBER}[,\s]+(?:(?:${WORD}[,\s]+){0,4}?(?:${SURE}|${MAYBE})\b|[nsew]?\.?\s*\d{1,3}(?:st|nd|rd|th)\b)`, 'iu');
const BOX = /\bp\.?\s*o\.?\s*box\b|^\s*box\s+\d/iu;

/** The address in what somebody typed, from its number on, or nothing: "who represents 129 N 2nd St, Yakima WA?" */
export function streetAddress(text: string): string | undefined {
  for (const { index } of text.matchAll(/(?<![\p{L}\d$.,/-])[nsew]?\d{1,6}[a-z]?(?:-\d{1,5})?\s/giu)) {
    const from = text.slice(index).replace(/[?!.\s]+$/, ''), hit = PLACES.map((p) => p.exec(from)?.[0]).find(Boolean);
    if (hit && !ASKS.test(hit)) return from;
  }
  return undefined;
}
/** Words that ask who has the say at an address. The page of an address answers that. */
const WHO = /\b(?:represent\w*|decides?|districts?|congress\w*|in charge|elected|precinct|wards?)\b/iu;
/** Takes out every number that could be a house number: one with a name after it. A street without its number is nobody's home,
    and no question needs one. Years and ZIP codes stay where they can only be that, and so does "4 days". */
export function withoutNumbers(text: string): string {
  return text.replace(/(?<![\p{L}\d$.,/-])[nsew]?\d{1,6}[a-z]?(?:-\d{1,5})?(?: 1\/2)?[,\s]+(?=(\p{L}[\p{L}'’.-]*|\d{1,3}(?:st|nd|rd|th)\b))/giu, (all, next: string, at: number) => {
    /* First of all, whatever could be a street. */
    if (STREETY.test(text.slice(at))) return '';
    const number = all.replace(/[,\s]+$/, ''), before = text.slice(0, at), counts = ASKS.test(next) || COUNTED.test(next) || /^(?:is|are|and|or|to|in|of|at)$/i.test(next);
    /* "School district 60" is a name. */
    if (/\b(?:districts?|no\.?|number|unit|isd|usd|route|highway|interstate|ward|precinct|measure|prop(?:osition)?|title|top)\s*$/i.test(before)) return all;
    if (/^(?:19|20)\d\d$/.test(number)) return ASKS.test(next) || /\b(?:in|since|from|of|by|than|before|after|until|to|and)\s*$/i.test(before) ? all : '';
    if (/^\d{5}$/.test(number)) return (!before.trim() || /,?\s[a-z]{2}\s*$/i.test(before)) && counts ? all : '';
    return counts && number.length < 4 ? all : '';
  });
}
/** The only thing kept from an address: a town, a state and a ZIP code, and nothing with another number in it. */
const TOWN = /^[\p{L}][\p{L}.'’ -]*(?:,\s*[\p{L}][\p{L}. ]*)?(?:,?\s+\d{5}(?:-\d{4})?)?$/u;
/** What to do with words that have an address in them, or that could be the start of one. They go to the page of the address
    when it is all there is, or when they ask who decides there. Otherwise the question goes on without the street, which is
    somebody's home, and keeps the town. When any street is left after that, it isn't sent as a question at all. The box
    asks this one function for what it promises and for what it does. */
export function withoutStreet(text: string): { address: string } | { words: string } {
  const address = streetAddress(text);
  if (!address) return startsLikeAddress(text) ? { address: text.trim() } : { words: withoutNumbers(text) };
  const before = text.slice(0, text.indexOf(address)).trim(), asks = before.replace(/\b(?:at|in|for|near|on|of|my|home|house|address|is|i|live|we)\b|[^\p{L}]/giu, '');
  if (!asks || WHO.test(before)) return { address };
  /* Everything up to the first comma after the number is the street. */
  const rest = address.includes(',') ? address.slice(address.indexOf(',') + 1).replace(/^[\s,]+|[\s,]+$/g, '') : '';
  const words = withoutNumbers(`${before.replace(/[\s,]*\b(?:at|in|for|near|on|of|by|outside|around)\s*$/iu, '')}${TOWN.test(rest) ? ` in ${rest}` : ''}`).trim();
  return streetAddress(words) || startsLikeAddress(words) ? { address } : { words };
}
/** Whether it could become an address while somebody types. Until it is clear, a box sends nothing anywhere. */
export const startsLikeAddress = (text: string) => /^\s*[nsew]?\d{1,6}[a-z]?(?:-\d{1,5})?\s+\S/iu.test(text) && !ASKS.test(text) && !(COUNTED.test(/^\s*\d+\s+([\p{L}]+)\s+(?:in|near|a|per|of|for|on)\b/iu.exec(text)?.[1] ?? '') && !STREETY.test(text.trim()));
export const postBox = (text: string) => BOX.test(text);
