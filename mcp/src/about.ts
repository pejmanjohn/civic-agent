import type { Item } from "./wanted.ts";

/* What somebody cares about, in the words people use. */

const inTown = (i: Item) => i.place.includes("/");
const has =
  (...records: string[]) =>
  (i: Item) =>
    records.includes(i.record);
/** The words that mean it, and the items that are about it. Topics are those of records/topics.json. */
const subjects = {
  schools: {
    says: /\b(?:schools?|class(?:es)?|classrooms?|teachers?|students?|kids|children|graduat\w+|education|test scores)\b/i,
    is: (i: Item) => i.topic === "schools" || i.place.split("/")[1] === "schools",
  },
  police: {
    says: /\b(?:police|crimes?|safety|sheriffs?|jails?|shootings?)\b/i,
    is: (i: Item) => i.topic === "safety" || /\b(?:police|crimes?)\b/i.test(i.title + " " + i.why),
  },
  council: {
    says: /\b(?:council|councils|mayors?|city hall|meetings?|agendas?|ordinances?|zoning)\b/i,
    is: (i: Item) => i.kind === "confirm" || (inTown(i) && has("laws", "meetings", "officials")(i)),
  },
  elections: {
    says: /\b(?:elections?|voting|voters?|ballots?|turnout|polls?)\b/i,
    is: has("elections"),
  },
  taxes: { says: /\b(?:tax|taxes|levy|levies)\b/i, is: has("taxes") },
  money: {
    says: /\b(?:money|budgets?|spending|spends?|debts?|audits?)\b/i,
    is: has("budget", "spending", "audits"),
  },
};
export type Subject = keyof typeof subjects;
const names = Object.keys(subjects) as Subject[];

export const subjectOf = (said: string | null | undefined) => names.find((n) => n === said);
const inWords = (said: string) => names.find((n) => subjects[n].says.test(said));
export const isAbout = (subject: Subject) => subjects[subject].is;

/** "schools in oregon" is a subject and a place. "schools" is a subject alone. "Council, Idaho" is a city, so words that
    aren't one of these two shapes are left to whoever looks for places. */
export function parted(said: string): { about: Subject; place: string } | undefined {
  const words = said.replace(/[-+_]/g, " ").replace(/\s+/g, " ").trim();
  const [, what, where] = words.match(/^(.{3,60}?) (?:in|near|around|for) (.{2,})$/i) ?? [];
  const about = inWords(what ?? "");
  if (about) return { about, place: where.replace(/^(?:the )?(?:state|city|town|county) of /i, "") };
  const alone = words
    .toLowerCase()
    .replace(/^(?:(?:my|our|the|local|city) )+| (?:records?|money|spending)$/g, "")
    .trim();
  const one = /^[a-z]+(?: [a-z]+)?$/.test(alone) ? inWords(alone) : undefined;
  // One word that is all about it, such as schools, taxes or crime.
  return one && subjects[one].says.exec(alone)?.[0] === alone ? { about: one, place: "" } : undefined;
}
