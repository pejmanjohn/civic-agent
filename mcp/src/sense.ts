import { topicOf, type Topic } from "./asks.ts";
import { counted, learnedIds, listen, type Heard } from "./listen.ts";
import { taxQuestion } from "./taxes.ts";
import { unheld, type Unheld } from "./unheld.ts";
import type { Plain } from "./wording.ts";

/* Two of them read a question. The patterns know exact words, and the listener has learned how people talk. Each corrects the
   other: a number is given when one of them is sure and the other doesn't object, and an office is named only when both hear the
   same thing. The limits below were measured on written lines that the listener had not learned: lower ones hear a little more
   and are wrong more often. test/ears.test.mjs holds what they do. */

/** What the patterns make of a question. */
export type Read = {
  topic?: Topic;
  no?: Unheld;
  text: string;
  /** Words that neither the subject nor small talk explains. They ask for something narrower. */
  leftover: string[];
  guess?: boolean;
  law?: Plain["law"];
  /** What we have is near enough to stand beside the no. */
  near?: true;
};

export const LIMITS = {
  /** From here on, what the listener hears is the answer. */
  sure: 0.45,
  /** It says the same as the patterns, and words are left over. */
  agrees: 0.35,
  /** Near it, and not it. */
  near: 0.3,
  /** The patterns heard something else, so it takes more: beside no words left over, and against a thing we don't have. */
  instead: 0.7,
  despite: 0.9,
  /** Below this it doesn't believe in what the patterns heard. */
  hardly: 0.1,
  /** An office is named when the listener gives the same thing at least this, or this alone when the patterns are silent. */
  same: 0.3,
  alone: 0.95,
};

/** One number under two names. */
const alike: Record<string, string[]> = {
  "tax-bill": ["property-tax", "receipt", "property-tax-why"],
  "tax-rate": ["property-tax", "property-tax-why"],
  "money-in": ["taxes", "property-tax"],
  crime: ["property-crime"],
  voted: ["registered", "how-people-vote"],
  "sales-tax": ["taxes"],
};
/** Things of one kind, with one door or none: whoever hears a permit in a question about a town's law heard right enough. */
const kin: Record<string, string[]> = {
  laws: ["permits", "animals", "park-hours", "trash"],
  permits: ["laws", "projects"],
  animals: ["laws"],
  "rent-rules": ["laws", "tenant"],
  tenant: ["rent-rules", "eviction"],
  eviction: ["tenant"],
  "school-desk": ["one-school", "school-bus", "school-days"],
  "one-school": ["school-desk", "school-score"],
  "school-bus": ["school-desk"],
  "police-report": ["one-crime"],
  court: ["arrests", "traffic"],
  results: ["decisions", "bond-vote", "president"],
  decisions: ["results", "minutes", "budget", "council"],
  minutes: ["decisions", "council"],
  council: ["minutes", "governor", "results"],
  "bond-vote": ["results", "decisions"],
  budget: ["decisions"],
};
/** A state sets no rate for a home, and what a homeowner pays there is known. */
const inState: Record<string, string> = { "tax-rate": "tax-bill" };
/** The words for these mean nothing else: a green card, a fishing license, a birth certificate. On the written lines each of these
    patterns was right four times in five or more, so the listener has to be sure of something else before it is heard over them. */
const exact = new Set(
  "wildlife veterans unpaid-wages phone-company plane-noise river-level beach recalls state-refund food-help child-support elder-abuse state-parks state-law register minimum-wage city-income-tax school-bus teacher-pay official-pay pfas tax-dates housing-help benefits crimes-solved drugs flood-zone animals school-desk power-bill vital-records medicaid safest immigration rent-rules school-closings passports work-safety marriage arrests one-school trade-license governor".split(
    " ",
  ),
);
/** A part of the police's money, of a town's income or of its people is no number here, however well the rest is heard. */
const narrows =
  /^(?:overtime|pensions?|retire\w*|training|uniforms?|vehicles?|cars?|trucks?|equipment|helicopters?|tasers?|cameras?|dogs?|stations?|union|contracts?|books|salt|stadium|race|gender|women|men|girls|boys|black|white|hispanics?|latinos?|asians?|veterans|kindergarten\w*|freshm[ae]n|avenue|block|neighborhoods?|precincts?|wards?)$/;
/** One source of money or one small service. None of our numbers has it by itself, whichever of them is heard. */
const small =
  /^(?:utility|utilities|parking|mosquito\w*|casinos?|gambling|cannabis|marijuana|weed|hotels?|lodging|tolls?|fines|tickets|encampments?)$/;
/** What a council or an official did has records of its own, which know their words better. */
const theirs = new Set(["council", "minutes", "decisions", "governor", "results", "bond-vote", "budget"]);

const salesTax = taxQuestion("sales tax")!;

/** People tell why they ask: "whats the crime like, moving there for a nursing job". When the whole is unclear and one part of it
    is clearly about a number, that part is the question. */
function hear(words: string[], parts: string[][]) {
  const whole = listen(words);
  if (parts.length < 2 || whole[0].sure >= LIMITS.sure) return whole;
  const [best] = parts
    .filter((part) => part.length > 2)
    .map((part) => listen(part))
    .sort((a, b) => b[0].sure - a[0].sure);
  return best && counted.has(best[0].id) && best[0].sure >= LIMITS.instead ? best : whole;
}

export function agree(
  read: Read,
  /** The whole question, and then its parts. */
  [words, ...parts]: string[][],
  kind: string,
  /** It asks about a coming year or about a decision, and then the number is only said beside the no. */
  later = false,
): Read {
  // What the law says about a home is asked in few words, and the patterns know them all.
  if (read.law || !words.length) return read;
  // "Property tax" and "police" are what people type most, and nobody has to guess at two words.
  if ((read.topic || read.no) && !read.leftover.length && words.length < 4) return read;
  return join(read, hear(words, parts), words, kind, later);
}
/** What the two make of it together. */
export function join(
  read: Read,
  heard: Heard[],
  words: string[],
  kind: string,
  later: boolean,
  is = LIMITS,
): Read {
  const [{ id, sure }] = heard;
  const number = counted.has(id);
  const believes = (subject: string) =>
    heard
      .filter((h) => h.id === subject || alike[h.id]?.includes(subject) || kin[subject]?.includes(h.id))
      .reduce((all, h) => all + h.sure, 0);
  const { text } = read;
  const answer = (): Read =>
    id === "sales-tax"
      ? { text, leftover: [], law: salesTax }
      : { text, leftover: [], topic: topicOf.get((kind === "state" && inState[id]) || id) };
  // Nobody is told whose job it is, and no number stands beside it.
  const nothing: Read = { text, leftover: read.leftover.length ? read.leftover : words.slice(0, 1) };
  const near = (topic?: Topic): Read => (topic ? { ...nothing, topic, near: true } : nothing);
  const thing = (): Read => {
    const no = number || theirs.has(id) || sure < is.alone ? undefined : unheld.find((u) => u.id === id);
    return no ? { text, leftover: [], no } : nothing;
  };

  // It never learned some of them, such as the size of a fire department or why a tax went up, and can't object to those.
  const seen = read.no?.id ?? read.topic?.id;
  const cousin = !!seen && Object.values(alike).some((ids) => ids.includes(seen));
  if (seen && seen !== "everyday" && !learnedIds.has(seen) && !(cousin && read.leftover.length)) return read;
  if (read.no) {
    if (number && sure >= (seen === "everyday" ? is.sure : is.despite)) return answer();
    if (seen === "everyday" || believes(read.no.id) >= is.same) return read;
    if (exact.has(read.no.id) && (sure < is.instead || believes(read.no.id) >= is.hardly)) return read;
    if (read.no.id === "laws" && id === "state-law") return thing();
    return number && sure >= is.instead ? near(answer().topic) : nothing;
  }
  const { topic } = read;
  if (topic && later) return believes(topic.id) >= is.hardly / 2 ? read : nothing;
  const same = !!topic && number && (id === topic.id || !!alike[id]?.includes(topic.id));
  // "Tacoma utility revenue" and "mosquito control spending".
  if (number && read.leftover.some((w) => small.test(w)))
    return sure >= is.near ? near(answer().topic) : near(topic);
  if (topic && !read.leftover.length) {
    // "Did they raise the budget?" is about the number and a decision, and somebody after this hears both.
    if (same || theirs.has(id)) return read;
    // "I'm 60 and still renting, is that bad" has the word in it and asks for something else.
    if (sure < is.instead) return !learnedIds.has(topic.id) || believes(topic.id) >= is.hardly / 2 ? read : near(topic);
    return number ? answer() : thing();
  }
  if (topic) {
    if (same)
      return sure >= is.agrees && !read.leftover.some((w) => narrows.test(w))
        ? { ...read, leftover: [] }
        : near(topic);
    // "Homeless spending" asks for money, and a count of people is only near it.
    if (number && ["spending", "biggest"].includes(topic.id) && topicOf.get(id)?.record === "results")
      return near(answer().topic);
    if (number) return sure >= is.sure ? answer() : believes(topic.id) >= is.hardly ? near(topic) : nothing;
    return sure >= is.alone ? thing() : sure < is.instead && believes(topic.id) >= is.hardly ? near(topic) : nothing;
  }
  // "Tell me about Macon" has only small words, and it asks for the place.
  // And one strange word beside a state can be the name of a town: "hell michigan".
  if (words.length < 2) return read;
  if (number)
    return sure >= is.sure ? answer() : read.leftover.length && sure >= is.near ? near(answer().topic) : read;
  if (read.leftover.length) return thing();
  // "Are Vincennes schools any good" has only small words, too, and asks for the ratings.
  const no = kind === "school" ? thing() : read;
  return no.no ? no : read;
}
