import type { Topic } from "./asks.ts";
import { wholeParish } from "./parish.ts";

/* Names that people use for a government that has another one. The county that a city runs has no office of its own and so no page:
   registry/evidence/joined-counties.tsv is the same list, and test/meaning.test.mjs checks that. */
export const joinedCounties: Record<string, string> = {
  "ca/san-francisco": "San Francisco County",
  "co/broomfield": "Broomfield County",
  "co/denver": "Denver County",
  "fl/jacksonville": "Duval County",
  "ga/macon-bibb": "Bibb County",
  "ga/cusseta-chattahoochee-county": "Chattahoochee County",
  "ga/athens": "Clarke County",
  "ga/columbus": "Muscogee County",
  "ga/georgetown-and-quitman-county": "Quitman County",
  "ga/augusta": "Richmond County",
  "hi/honolulu": "Honolulu County",
  "in/indianapolis": "Marion County",
  "ks/kansas-city": "Wyandotte County",
  "ky/lexington": "Fayette County",
  "ky/louisville": "Jefferson County",
  "la/baton-rouge": "East Baton Rouge Parish",
  "la/lafayette": "Lafayette Parish",
  "la/new-orleans": "Orleans Parish",
  "la/terrebonne": "Terrebonne Parish",
  "mt/anaconda-deer-lodge": "Deer Lodge County",
  "mt/butte-silver-bow": "Silver Bow County",
  "pa/philadelphia": "Philadelphia County",
  "tn/nashville": "Davidson County",
  "tn/lynchburg": "Moore County",
  "tn/hartsville": "Trousdale County",
};
/** What a city is part of now, or a town that ended. See registry/changes.csv. */
const partOf: Record<string, { name: string; say: string }[]> = {
  "la/terrebonne": [
    { name: "Houma", say: "The government of Terrebonne Parish runs Houma too, so this is for all of the parish." },
  ],
  "pa/larimer-township": [
    { name: "Callimont", say: "Callimont became part of Larimer Township in January 2026. This is the township’s." },
  ],
  "pa/shenango-township-lawrence-county": [
    { name: "South New Castle", say: "South New Castle became part of Shenango Township in January 2026. This is the township’s." },
  ],
};
export const alsoCalled = (id: string) => [
  ...(joinedCounties[id] ? [joinedCounties[id]] : []),
  ...(partOf[id] ?? []).map((n) => n.name),
];
/** Whose number it is, for somebody who used another name than the place's. */
export function whose({ id, name }: { id: string; name: string }, query: string, topic: Topic) {
  // A crime count says itself whose police it is, and the money of a whole parish says that.
  if (/crime|murder/.test(topic.subject ?? topic.id) || (wholeParish[id] && topic.record === "spending")) return;
  const asked = (n: string) => query.toLowerCase().includes(n.toLowerCase());
  // Nobody needs to hear that Denver runs Denver County. Terrebonne's numbers are the parish's already.
  const county = joinedCounties[id];
  const same = county && !wholeParish[id] && name.includes(county.replace(/ (?:County|Parish)$/, ""));
  if (county && !same && asked(county)) return `${name} runs ${county}. This is the number for ${name}.`;
  return partOf[id]?.find((n) => asked(n.name))?.say;
}
