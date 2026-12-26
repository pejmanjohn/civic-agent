import { topicOf, type Topic } from "./asks.ts";
import { normalize } from "./lookup.ts";
import { subjects } from "./subjects.ts";
import { stateNamed } from "./evidence.ts";

/* Our own questions stand on our pages, and people type them as they read them there. The patterns hear most of them. These they don't,
   so they are known word for word: the lists, whose words are made here for the page as well, and a few that say their subject in other words
   than people do. */

type Order = "most" | "least";
export const superl = (word: string) =>
  ({
    more: "most",
    less: "least",
    fewer: "fewest",
    higher: "highest",
    lower: "lowest",
    longer: "longest",
    shorter: "shortest",
    "a higher share": "highest share of",
    "a lower share": "lowest share of",
  })[word] ?? word;
/** "Spend the most on roads for each resident", after "Which cities in Ohio". */
export function listWords(topic: Topic, order: Order): string {
  const subject = subjects.find((s) => s.id === topic.subject), at = order === "most" ? 0 : 1;
  return topic.which?.[at + 1] ?? (subject ? `have the ${superl(subject.more[at])} ${subject.name}` : "");
}
const lists = [...topicOf.values()].filter((t) => t.subject).flatMap((topic) => (["most", "least"] as const).map((order) => ({ topic, order, words: normalize(listWords(topic, order)) })));
const KINDS: Record<string, string> = { states: "states", counties: "counties", cities: "cities", towns: "towns", "school districts": "districts" };
const HEAD = /^which (big )?(states|counties|cities|towns|school districts)(?: in ([a-z ]+?))?(?: with at least ([\d ]+) (?:people|students))?$/;
/** These name no list. What stands for the place is found as in any other question. */
const FORMS: [RegExp, string, "level" | "change" | "compared"][] = [
  [/^what does .+ pay the people who work for it$/, "pay", "level"],
  [/^how has the number of people in .+ changed beside others like it$/, "people", "compared"],
  [/^how has the number of students in .+ changed beside others like it$/, "students", "compared"],
  [/^who decides what a home is worth in .+ and how do you appeal$/, "home-tax-appeal", "level"],
  [/^how fast can the tax on a home go up in .+$/, "home-tax-rise", "level"],
  [/^which taxes does .+ state government live on$/, "taxes", "level"],
  [/^how does .+ compare on taxes$/, "taxes", "compared"],
];
export type Ours = { topic: Topic; /** Of one place. */ aspect?: "level" | "change" | "compared"; /** The end of a list's address, and whose it is. */ tail?: string; place?: string };
/** Which of our own questions these words are, when they are one of them word for word. */
export function oursIn(query: string): Ours | undefined {
  const text = normalize(query);
  const [, id, aspect] = FORMS.find(([form]) => form.test(text)) ?? [];
  if (id) return { topic: topicOf.get(id)!, aspect };
  if (!text.startsWith("which ")) return;
  for (const { topic, order, words } of lists) {
    if (!words || !text.endsWith(` ${words}`)) continue;
    const [, big, kind, where, least] = HEAD.exec(text.slice(0, -words.length - 1)) ?? [];
    const state = where && stateNamed(where);
    // "Which cities have the highest rent" lacks its state, and the box asks for it.
    if (!kind || (kind === "states") === !!where || (where && !state)) continue;
    return { topic, tail: `${order}-${big ? "big-" : ""}${KINDS[kind]}${least ? `-over-${least.replaceAll(" ", "")}` : ""}`, ...(state && { place: state }) };
  }
}
