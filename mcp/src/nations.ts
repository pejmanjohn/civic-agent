import { isWord } from "./evidence.ts";
import { people } from "./everyday.ts";
import { keeping } from "./kept.ts";
import { normalize, weak, type Place, type Resolution } from "./lookup.ts";

/* A tribal nation has a long name of its own, "The Osage Nation" or "Confederated Tribes and Bands of the Yakama Nation", and people
   write the one word that matters: "osage nation", "yakama tribe", "acoma pueblo". The index of names has only the long ones, so
   the short ones are looked for here. A town of that name is never taken in its place: Cherokee, North Carolina, isn't the nation. */

/** These say that somebody means a nation, and tell none of them apart. */
const KIND = /^(?:nations?|tribes?|tribal|rancheria|pueblo|reservation|indians?)$/;
/** A pueblo is also a city in Colorado, a reservation is also a table for two, and a band also plays music. */
const SURE = /^(?:nations?|tribes?|rancheria)$/;
export const small = new Set("the of and a an in on for at to from is are was does do did how much many what who where when about with its our my this that all whole other".split(" "));

/** What a nation or its land is called, too, and its name in the list doesn't say. */
const ALSO: Record<string, string> = { "tribes/the-muscogee": "creek", "tribes/oglala-sioux-tribe": "pine ridge" };

/** What stands in many names of nations and is nobody's own. */
const COMMON = /\b(?:the|of|and|in|on|indians?|nations?|tribes?|tribal|bands?|reservations?|rancheria|community|village|native|traditional|council|confederated|association|pueblo|organized|inc)\b/g;
type Nation = { place: Place; words: Set<string>; name: string; /** Without all of that: "eastern cherokee". */ own: string };
const kept = keeping<Nation[]>();
const plain = (name: string) => normalize(name).replace(/\bindians? /g, "");
const nations = (db: D1Database) =>
  kept("all", async () => {
    const [{ results }, { results: states }] = await Promise.all([
      db.prepare("SELECT id,name,kind,county FROM places WHERE state='tribes' AND kind='tribe' AND active=1").all<Place>(),
      db.prepare("SELECT name FROM places WHERE kind='state'").all<{ name: string }>(),
    ]);
    const where = new RegExp(` of (?:the )?(?:state of )?(?:${states.map((s) => normalize(s.name)).join("|")})(?= )`, "g");
    return results.map((place) => ({
      place,
      own: ` ${normalize(place.name)} `.replace(where, " ").replace(COMMON, " ").replace(/\s+/g, " ").trim(),
      name: ` ${plain(place.name)} ${ALSO[place.id] ? `${ALSO[place.id]} nation ` : ""}`,
      words: new Set(`${normalize(place.name)} ${ALSO[place.id] ?? ""}`.trim().split(" ")),
    }));
  });

/** "Sa juan" is a town with a letter too few. The San Juan Southern Paiute Tribe is called by all of its name, or by Paiute. */
const SAINT = /^(?:san|santa|santo|saint)$/;
/** The nations that people call by a name which is also a town's: Cherokee in Iowa, and three nations. Those whose whole name it is come
    first. "Lake" ends the name of some, and it is only a word. */
export async function nationsCalled(db: D1Database, name: string): Promise<Place[]> {
  const list = await nations(db), whole = list.filter((n) => n.own === name || ALSO[n.place.id] === name);
  const part = list.filter((n) => !whole.includes(n) && (name.includes(" ") ? n.own.startsWith(`${name} `) : !isWord(name) && !SAINT.test(name) && ` ${n.own} `.includes(` ${name} `) && !new RegExp(` (?:san|santa|santo|saint) ${name} `).test(` ${n.own} `)));
  return [...whole, ...part.sort((a, b) => a.own.length - b.own.length)].slice(0, 3).map((n) => n.place);
}

const one = (w: string) => w.replace(/(?<=[a-z]{4})s$/, "");
/** The nations that some words mean, the likeliest first. `missing` when they plainly mean one and none here has that name. Nothing when
    the words are about something else. */
export async function nationIn(db: D1Database, query: string): Promise<Resolution | undefined> {
  const all = normalize(query).split(" ");
  const at = all.findIndex((w, i) => KIND.test(w) || (/^bands?$/.test(w) && all[i + 1] === "of"));
  if (at < 0 || / (?:the|our|this|whole|united|one) nations? /.test(` ${all.join(" ")} `)) return;
  const list = await nations(db);
  // "Absentee Shawnee tribe" and "pueblo of acoma": the words right before the kind, or right after "of".
  const before: string[] = [];
  for (let i = at - 1; i >= 0 && before.length < 4 && !small.has(all[i]) && !weak.has(all[i]); i--) before.unshift(all[i]);
  const after = all[at + 1] === "of" ? all.slice(at + 2, at + 6).filter((w) => !small.has(w)) : [];
  // "An old couch near Indian Head Park" isn't about Old Harbor: a word further away is a name only when it is no other word.
  const names = [...before.map((_, i) => before.slice(i)), ...before.filter((w, i) => i === before.length - 1 || !isWord(w)).map((w) => [w]), ...after.map((_, i) => after.slice(0, after.length - i))]
    .map((words) => words.filter((w) => !KIND.test(w)))
    .filter((words) => words.length);
  const has = (n: Nation, w: string) => n.words.has(w) || n.words.has(one(w));
  const found = names
    .map((words) => ({ words, fits: list.filter((n) => words.every((w) => has(n, w))) }))
    .filter(({ fits }) => fits.length)
    // The most words, and then the word that fewer have: "muscogee creek nation" isn't one of the many creeks.
    .sort((a, b) => b.words.length - a.words.length || a.fits.length - b.fits.length);
  // Bad Nation is a township in South Dakota, and Indian Head Park a village in Illinois.
  // Menominee Indian School District is in Wisconsin, and no part of the nation.
  const schools = /^(?:schools?|isd|public)$/.test(all[at + 1] ?? "");
  const around = [`${before.at(-1)} ${all[at]}`, `${all[at]} ${all[at + 1]}`, `${all[at]} ${all[at + 1]} ${all[at + 2]}`];
  const town = found.length
    ? await db.prepare("SELECT 1 FROM name_index n JOIN places p ON p.id=n.id JOIN json_each(?) k ON n.term IN (k.value,k.value||' township') WHERE p.kind IN ('city','town') OR (p.kind='school' AND ?)").bind(JSON.stringify(around), Number(schools)).first()
    : undefined;
  if (town) return;
  for (const { words, fits: some } of found.slice(0, 1)) {
    let fits = some;
    // "Choctaw tribe Mississippi", "eastern band of cherokee": whatever else is in a name tells them apart.
    const more = (n: Nation) => all.filter((w) => !small.has(w) && !KIND.test(w) && !words.includes(w) && has(n, w)).length;
    const said = ` ${words.join(" ")} ${all[at]} `;
    const exact = (n: Nation) => Number(n.name.includes(said.replace(/ (?:tribe|nation)s $/, (s) => s.slice(0, -2) + " ")));
    const rank = (n: Nation) => 2 * more(n) + exact(n);
    const best = Math.max(...fits.map(rank));
    fits = fits.filter((n) => !best || rank(n) === best).sort((a, b) => a.name.length - b.name.length);
    return {
      places: fits.slice(0, 7).map((n) => n.place),
      terms: [[...words, ...all.filter((w) => KIND.test(w)), ...all.filter((w) => fits.length === 1 && has(fits[0], w))].join(" ")],
      said: query,
      ...(fits.length === 1 ? { sure: true } : {}),
    };
  }
  const near = before.at(-1);
  // "Dayton nation" names one that we don't know. "Bedbug nation" and "tribal casinos" name none.
  if (SURE.test(all[at]) && near && (!isWord(near) || people.has(near)) && !KIND.test(near))
    return { places: [], missing: "We don’t find a tribal nation by that name. Type its full name, such as Navajo Nation." };
}
