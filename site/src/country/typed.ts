/* Is this somebody's street address? The question boxes ask before they send anything, because an address is a home. It
   goes to POST /address, after they saw it and tapped, and nowhere else. No Node, no page and no database here: the browser and
   the Worker both run it. */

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
  /* "School District 1 changed, beside others like it" ends in no state. */
  new RegExp(String.raw`^${NUMBER}\s+(?:${WORD}\s+){0,5}${WORD},\s*[\p{L}.' -]+,?\s+(?!it\b)[a-z]{2}\s*$`, 'iu'),
];
/** Words that a question has and a street doesn't: "2024 spending on road repairs", "3 people a day". */
const ASKS = /\b(?:whats?|who|whos|hows?|wheres?|why|when|which|does|did|are|is|was|were|has|have|per|for|on|than|more|less|spen[dt]\w*|budget|tax(?:es)?|crimes?|people|residents|students|teachers|cities|towns|counties|states|years?|days?|months?|degrees|percent|million|billion|dollars|votes?|killed|largest|biggest|most|least)\b/iu;
/** Words of somebody who tells something: "im 16 and my mom changed the locks, laredo tx". No street has them, so there is no
    address there, and what they say is heard. Each needs a space after it, because "12 And" can become Andover Street. */
const TELLS = /\b(?:and|but|im|i['’]m|ive|my|she|hes|shes|he|they|we|you|your|his|her|him|them|was|been|got|dont|cant|wont|didnt|had|having|with|without|after|before|because|since|yrs?|y\/?o|years?|months?|weeks?|days|hours?|hrs?|kids?|says?|said|keeps?|to|its|just|if|i (?!st\b|street\b|ave?\b|avenue\b|rd\b|road\b))[\s,]/iu;
/** "Im 16", "she is 82" */
const AGE = /\b(?:i['’]?m|i am|(?:she|he|who|son|daughter|kid|child|mom|dad|sister|brother) is|s?he['’]?s|aged?|turned|turning)\s*$/iu;
/** Things that are counted and are street names as well: "911 calls", "40 schools" and 88 School St. They only count when no
    kind of street comes after them, so they stay out of the list above. */
const COUNTED = /^(?:calls?|shootings?|murders?|homes?|houses?|schools?|kids?|cops?|times?|hours?|minutes?|miles?|dollars|bucks)$/iu;
/** A number with a kind of street a few words after it, or with an ordinal such as 5th. */
const STREETY = new RegExp(String.raw`^${NUMBER}[,\s]+(?:(?:${WORD}[,\s]+){0,4}?(?:${SURE}|${MAYBE})\b|[nsew]?\.?\s*\d{1,3}(?:st|nd|rd|th)\b)`, 'iu');
const BOX = /\bp\.?\s*o\.?\s*box\b|^\s*box\s+\d/iu;

/** "60614 library late fees" begins with a ZIP code and "2027 property tax rate" with a year. The number stays only when what
    comes right after it can't be a street. Park, School and Library are streets too, so 2027 Park permits is about a home, and
    only the hours of a library are nobody's. */
const PUBLIC = '(?:(?:property|sales|trash|garbage|recycling|bulk|median|household)\\s+){0,2}(?:crimes?|weather|pick ?up|permits?|tax(?:es)?|outages?|enrollment|population|unemployment|income|budget|elections?|voting|polling|schedule)';
const NUMBERED = [
  new RegExp(String.raw`^\s*(?:\d{5}(?:-\d{4})?|(?:199|20[0-4])\d)[\s,]+${PUBLIC}\b`, 'iu'),
  new RegExp(String.raw`^\s*\d{5}(?:-\d{4})?[\s,]+(?:public )?(?:library|libraries|dog park|parks?|pools?|playground)\s+(?:hours|late|overdue)\b`, 'iu'),
];
const noHome = (text: string) => NUMBERED.some((n) => n.test(text)) && !STREETY.test(text.trim());
/** The address in what somebody typed, from its number on, or nothing: "who represents 129 N 2nd St, Yakima WA?" */
export function streetAddress(text: string): string | undefined {
  for (const { index } of text.matchAll(/(?<![\p{L}\d$.,/-])[nsew]?\d{1,6}[a-z]?(?:-\d{1,5})?\s/giu)) {
    if (AGE.test(text.slice(0, index)) && /^\d{1,2}\s/.test(text.slice(index))) continue;
    const from = text.slice(index).replace(/[?!.\s]+$/, ''), hit = PLACES.map((p) => p.exec(from)?.[0]).find(Boolean);
    if (hit && !ASKS.test(hit) && !TELLS.test(hit)) return from;
  }
  return undefined;
}
/** What an address is asked about, and nothing that somebody would have to hear: "who represents 12 Oak St". */
export const LEAD = new Set('who what which where find look up lookup show tell me my our the a an home house address addresses is are i im we live lives living at in for on of to and do does decides decide decision makers represents represent representative representatives rep reps district districts congress congressman congresswoman senator senators council ward wards precinct county city town state school schools zoned assigned elected officials office offices government governments please pls thanks thank you hi hello hey usa us united states america'.split(' '));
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
    if (/\b(?:districts?|no\.?|number|unit|isd|usd|route|highway|interstate|ward|precinct|measure|prop(?:osition)?|title|top|class|tier|zone|grade|level|phase|type|part|section|stage)\s*$/i.test(before)) return all;
    /* "In her 80s" is an age. */
    if (/^[1-9]0s$/i.test(number)) return all;
    if (!before.trim() && noHome(text)) return all;
    if (/^(?:19|20)\d\d$/.test(number)) return ASKS.test(next) || /\b(?:in|since|from|of|by|than|before|after|until|to|and)\s*$/i.test(before) ? all : '';
    if (/^\d{5}$/.test(number)) return (!before.trim() || /,?\s[a-z]{2}\s*$/i.test(before)) && counts && !/^(?:school|home|house)$/i.test(next) ? all : '';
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
  /* "455 N Main St Wichita KS is there parking nearby?" asks something after the address. Everything up to the end of the street
     goes, and the rest is the question. */
  if (!asks && !WHO.test(address)) {
    const street = PLACES[0].exec(address)?.[0] ?? '', after = address.slice(street.length).replace(/^[\s,]*(?:(?:apt|apartment|unit|suite|ste|floor|fl|#)\.?\s*[\w-]+[\s,]*)*/iu, '');
    if (street && (/\b(?:is|are|can|do|does|did|when|how|what|where|why|will|should|has|have)\b/iu.test(after) || TELLS.test(after))) {
      const words = withoutNumbers(after).trim();
      if (!streetAddress(words) && !startsLikeAddress(words)) return { words };
    }
  }
  if (!asks || WHO.test(before)) return { address };
  /* Everything up to the first comma after the number is the street. */
  const rest = address.includes(',') ? address.slice(address.indexOf(',') + 1).replace(/^[\s,]+|[\s,]+$/g, '') : '';
  const words = withoutNumbers(`${before.replace(/[\s,]*\b(?:at|in|for|near|on|of|by|outside|around)\s*$/iu, '')}${TOWN.test(rest) ? ` in ${rest}` : ''}`).trim();
  return streetAddress(words) || startsLikeAddress(words) ? { address } : { words };
}
/** The town and the state after a street. What comes then is a sentence of its own: "12 Oak St Toledo OH he took my keys". */
const STATE = 'a[klrz]|c[aot]|d[ce]|fl|g[au]|hi|i[adln]|k[sy]|la|m[adeinost]|n[cdehjmvy]|o[hkr]|p[ar]|ri|s[cd]|t[nx]|ut|v[ait]|w[aivy]';
const CITY = new RegExp(String.raw`^[\s,]*(?:\p{L}[\p{L}.'’-]*[\s,]+){1,3}?(?:${STATE})\b(?:[\s,]+\d{5}(?:-\d{4})?\b)?(?=[\s,]+\p{L})`, 'iu');
/** "Toledo OH" and "Boise ID 83702", and nothing else. */
export const isTownAlone = (text: string) => new RegExp(String.raw`^[\s,]*(?:\p{L}[\p{L}.'’-]*[\s,]+){1,3}?(?:${STATE})\b[\s,]*(?:\d{5}(?:-\d{4})?)?[\s.]*$`, 'iu').test(text) && !TELLS.test(`${text} `) && !/\b(?:help|let|get|follow\w*|hurt\w*|hit\w*|is|are|will|can|please|love\w*|hate\w*|talks?|me(?=\s+\S)|a(?= mi$))\b/iu.test(text);
/** What stands around a street, without it and without any number, for the one question whether somebody needs help: "he took my
    keys im at 12 Oak St please". Nothing when a part of a street could be left. */
export function besideStreet(text: string): string {
  const address = streetAddress(text);
  if (!address) return startsLikeAddress(text) ? '' : withoutNumbers(text);
  const street = PLACES.map((p) => p.exec(address)?.[0]).find(Boolean) ?? address, around = `${text.slice(0, text.indexOf(address))} . ${address.slice(street.length).replace(CITY, '$& . ')}`;
  /* No number stays but the two that somebody calls. */
  const words = around.replace(/\d+/g, (n, at: number) => (/^(?:911|988)$/.test(n) && around[at - 1] !== '-' && around[at + 3] !== '-' ? n : ' ')).replace(/\s+/g, ' ').trim();
  return hasStreet(words) ? '' : words;
}
/** Whether it could become an address while somebody types. Until it is clear, a box sends nothing anywhere. */
export const startsLikeAddress = (text: string) => !noHome(text) && /^\s*[nsew]?\d{1,6}[a-z]?(?:-\d{1,5})?\s+\S/iu.test(text) && !ASKS.test(text) && !TELLS.test(text) && !(COUNTED.test(/^\s*\d+\s+([\p{L}]+)\s+(?:in|near|a|per|of|for|on)\b/iu.exec(text)?.[1] ?? '') && !STREETY.test(text.trim()));
export const postBox = (text: string) => BOX.test(text);
/** Whether a street stands in it, or could while somebody types on. Then nothing is sent before Enter. */
export const hasStreet = (text: string) => startsLikeAddress(text) || !!streetAddress(text);
/** The letters as the Census Bureau gets them. The page and the Worker both use this, so what somebody sees is what is sent. */
export const asSent = (text: string) => text.normalize('NFC').replace(/[\p{C}\p{Z}\s]+/gu, ' ').trim();
/** No address is this long, so it is a message. */
export const LONGEST = 200;
/** Whether words can only be a name: short, and nothing that a question begins with or ends in. "Canóvanas" doesn't begin with "can". */
export const isName = (typed: string) => typed.length <= 40 && !/[?!]|\d{3}|^(?:who|what|when|where|why|how|is|are|was|were|do|does|did|can|could|has|have|will|should|my|i|we)(?![\p{L}\p{M}\d])/iu.test(typed);
