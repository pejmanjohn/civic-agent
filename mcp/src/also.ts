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
/** School districts that ended: the district that has their land now, their name, its name, and when. The rest of registry/changes.csv. */
const joinedDistricts: [string, string, string, string][] = [
  ["ct/schools/regional-school-district-20", "Regional School District 6", "Regional School District 20", "July 2024"],
  ["ks/schools/scott-county", "Healy Unified School District 468", "Scott County Unified School District 466", "July 2025"],
  ["me/schools/regional-school-unit-48", "Great Salt Bay Community School District 14 (914)", "Regional School Unit 48", "July 2025"],
  ["ne/schools/exeter-milligan-friend", "Exeter-Milligan School District", "Exeter-Milligan-Friend Public Schools", "July 2025"],
  ["ne/schools/exeter-milligan-friend", "Friend City School District 68", "Exeter-Milligan-Friend Public Schools", "July 2025"],
  ["nj/schools/greenwich-stow-creek", "Greenwich Township School District", "Greenwich Stow Creek Regional School District", "July 2025"],
  ["nj/schools/greenwich-stow-creek", "Stow Creek Township School District", "Greenwich Stow Creek Regional School District", "July 2025"],
  ["nj/schools/henry-hudson", "Atlantic Highlands School District", "Henry Hudson Regional School District", "July 2024"],
  ["nj/schools/henry-hudson", "Highlands Borough School District", "Henry Hudson Regional School District", "July 2024"],
  ["ny/schools/rockland-central", "Livingston Manor Central School District", "Rockland Central School District", "July 2025"],
  ["ny/schools/rockland-central", "Roscoe Central School District", "Rockland Central School District", "July 2025"],
  ["ok/schools/clayton", "Albion School District 2", "Clayton Public Schools", "July 2025"],
  ["sd/schools/milbank", "Big Stone City School District 25-1", "Milbank School District 25-4", "July 2025"],
  ["tx/schools/borger", "Spring Creek Ind School District 907", "Borger Independent School District", "July 2024"],
];
for (const [id, name, into, when] of joinedDistricts)
  (partOf[id] ??= []).push({ name, say: `${name} became part of ${into} in ${when}. This is for ${into}.` });
/** Every district that took in another one. */
export const mergers = [...new Set(joinedDistricts.map(([into]) => into))];
/** The school year in which a district first had another one in it, and whose it was. */
export function joined(id: string): { year: string; say: string } | undefined {
  const of = joinedDistricts.filter(([into]) => into === id);
  const last = of.map(([, , , when]) => Number(when.slice(-4))).sort().at(-1);
  return last ? { year: `${last}-${String(last + 1).slice(2)}`, say: `${of.map(([, name]) => name).join(" and ")} became part of ${of[0][2]} in ${of.at(-1)![3]}. Compare the years since then.` } : undefined;
}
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
