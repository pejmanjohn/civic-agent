import { unsaid } from "./alone.ts";
import { inYear, type Book, type Dated, type Figure, type Spent } from "./book.ts";
import { publicBase } from "./config.ts";
import { instead, nobodyCompared } from "./corrected.ts";
import { mostlyPropertyTax, schoolCents } from "./cents.ts";
import type { Databases } from "./data.ts";
import { fixed, money, percent, usd } from "../../site/src/country/amounts.ts";
import {
  Amount,
  audited,
  caution,
  DISAGREE,
  itemOf,
  rough,
  trust,
  twoDigits,
  type Item,
} from "../../site/src/country/checked.ts";
import { INSIDE, most, OTHER } from "../../site/src/country/most.ts";
import { NEW } from "../../site/src/country/seats.ts";
import type { Near } from "../../site/src/country/view.ts";
import { keeping } from "./kept.ts";
import { AS_REQUIRED, lateTests, missing } from "./late-tests.ts";
import { doubted as tooWrong, partOfIt, TOP } from "../../site/src/country/settled.ts";
import type { Kind } from "../../site/src/country/types.ts";
import { rated } from "../../site/src/lib/format.ts";
import type { Slip } from "../../site/src/country/receipt.ts";
import { LEAD, REPORT, type Report } from "../../site/src/country/lead.ts";
import type { Rise } from "../../site/src/country/rise.ts";
import { ENOUGH, jumpIn, recordOf, wayOfCounts, wayOfPeople, type Way } from "../../site/src/country/sure.ts";
import { extras, noState } from "./subjects.ts";
import { taxTopics } from "./taxes.ts";
import { taxWhy as taxUp } from "./tax-up.ts";
import { receiptTopic } from "./receipt-answer.ts";
import { EARLY, NOT_IN, ownCount, UTILITIES, utilities } from "./own-spending.ts";
import { cutSays, cutsSay } from "./months.ts";
import { filledIn, wrongTooOften as tooOften } from "./unsure.ts";
import { sentences } from "../../site/src/country/words.ts";

/* What somebody can ask about a place, as a short list of questions in our words. Each has an address of its own, such as
   /ok/tulsa/ask/crime. `tell` answers from one Book. Nothing a person typed is ever in here. */

export type Draw = {
  as: "years" | "places" | "parts";
  what: string;
  rows: { id?: string; name: string; value: number; says: string; here?: true; middle?: true }[];
};
export type Said = {
  question: string;
  /** "Down.", "More than most." or "Durham.", only when the numbers have earned it. Never in `say`. */
  word?: string;
  /** Said first, when this isn't quite what was asked: "The records don’t say why." */
  instead?: string;
  /** The answer by itself. ** stands around the number that matters. */
  say: string;
  line?: string;
  cannot?: string;
  /** Nobody counted it. The Census Bureau filled it in. */
  soft?: true;
  draw?: Draw;
  as_of?: string;
  /** The number this answer stands on, as it is kept. */
  f?: Figure | Spent;
  /** What it was divided by, when the number shown is one for each. */
  per?: "resident" | "student" | "1,000 people";
  /** The number shown, when it isn't the one that is kept. */
  shown?: number | Amount;
  /** What the number covers, when that isn't exactly what was asked: "jails and courts together". */
  covers?: string;
  /** How it comes from more than one line of the file: "The state’s file has $5,053,461 in all. The answer leaves out $620,000 of …" */
  worked_out?: string;
  /** What the picture shows large, and what that is. */
  big?: string;
  tells?: string;
  /** There is a number, and it is wrong too often to be the answer. See unsure.ts. */
  wrong?: true;
  /** Nobody has held the number against another count. It is told with how often that count is off, and no picture has it.
      See site/src/country/checked.ts. */
  unchecked?: true;
  /** There is a number, and it can't fairly stand beside others. */
  unfair?: true;
  /** A record that would say it better, when this one can't. */
  lacks?: string;
  /** The place the number is kept for, when it isn't this one: the county that a town's sales tax comes from. */
  at?: string;
  /** Where the answer is that these records can't give. See site/src/country/lead.ts. */
  report?: Report;
  /** Where it was read, when that isn't the file of its number. */
  source?: { name: string; url: string; page: string };
  /** What decides if somebody gets a break, one short line each. The page draws them in the place of `line`, which has them, too. */
  steps?: { rows: { what: string; say: string }[]; rest: string };
  /** Why a bill goes up: the rows and what to look for at home. The page draws it in the place of `line`. */
  rise?: Rise;
  /** Where property tax goes, as the receipt that opens the page of a place. */
  slip?: Slip;
};
type Tell = (b: Book) => Said | undefined;
export type Topic = {
  id: string;
  record: string;
  /** How people ask for it, in the one set of words of wording.ts. The first topic that fits is taken, so a narrow one
      stands before a wide one. */
  words: RegExp;
  not?: RegExp;
  /** More words that a question about it can hold without asking for something narrower. */
  with?: string;
  /** Pages that answer it at length. */
  read?: { us?: string; wa?: string };
  tell: Tell;
  /** Is it going up or down? */
  over?: Tell;
  /** What stands beside other places, in subjects.ts. */
  subject?: string;
  /** Who has the number when this place has none: its county, or the district that runs its schools. */
  up?: "county" | "schools";
  /** Words for a part that is inside the number and can't be taken out of it, and what to say first then. */
  parts?: [RegExp, string][];
  /** With these words the question is clear, and whatever else somebody adds is their own guess: "is it the new event center?"
      The answer says first that we can't say. */
  surely?: RegExp;
  next?: string[];
  /** The plain question is about up or down, and the size of it is asked for with "how much". */
  overFirst?: true;
  /** "Which city spends more on roads", "... spend the most on roads" and "... the least". */
  which?: [string, string, string];
  /** A question that the state's own file can answer in its own words, when no table here can. */
  fromState?: string;
  /** The rules of the state's law that answer it, by the start of their ids in <state>/taxes-rules. */
  law?: string[];
  /** Reads what only this subject needs, before `tell`. */
  load?: (env: Databases, b: Book) => Promise<void>;
};

/* Words for numbers */

export { fixed, money, percent, usd };
export const count = (n: number) => fixed(n);
export const number = (n: number, digits = 1) => fixed(n, digits).replace(/\.0+$/, "");
/** Unemployment moves by tenths, so it keeps them. */
const tenth = (n: number) => fixed(n, 1) + "%";
const many = (n: number, one: string, more = one + "s") => `${count(n)} ${n === 1 ? one : more}`;
const months = "January February March April May June July August September October November December".split(
  " ",
);
export const whose = (name: string) => name + (name.endsWith("s") ? "’" : "’s");
/** "in 2023", "in the year ending June 2024", "in March 2025", "in the 2023-24 school year" */
export function when({ period, through }: Pick<Figure, "period" | "through">) {
  // A year ends in the year it is named for, or one beside it. Any other date belongs to the file.
  if (period.startsWith("FY") && Math.abs(+through.slice(0, 4) - +period.slice(2)) > 1)
    return "in " + period.slice(2);
  if (period.startsWith("FY"))
    return /-12-31$/.test(through)
      ? "in " + through.slice(0, 4)
      : /^\d{4}-\d\d/.test(through)
        ? `in the year ending ${months[+through.slice(5, 7) - 1]} ${through.slice(0, 4)}`
        : "in " + period.slice(2);
  if (/^\d{4}-\d\d$/.test(period))
    return +period.slice(5) === (+period.slice(2, 4) + 1) % 100
      ? isMonth(period, through)
        ? `in ${months[+period.slice(5) - 1]} ${period.slice(0, 4)}`
        : `in the ${period} school year`
      : `in ${months[+period.slice(5) - 1] ?? ""} ${period.slice(0, 4)}`;
  return "in " + period;
}
/** 2011-12 can be a school year or a December. A month's number says so with the day it ends. */
const isMonth = (period: string, through: string) => through.startsWith(period);
export const plainYear = (f: Pick<Figure, "period" | "through">) =>
  f.period.startsWith("FY") ? f.through.slice(0, 4) || f.period.slice(2) : f.period;
const bare = (text: string) => text.replace(/^in /, "");
const noun = (b: Book) =>
  ({ city: "city", town: "town", county: "county", school: "district", state: "state" })[b.kind as string] ??
  "place";
const survey = "a survey from 2020 to 2024";

/* Reading a number the fair way */

const money_ = "spending-governments/";
type Got = ReturnType<Book["took"]> | ReturnType<Book["spends"]>;
/** A line that isn't in the file. It says nothing about the place. */
const hole = (b: Book, question: string, what: string, period: string, record: string): Said => ({
  question,
  say: `We don’t know. The Census Bureau’s file has no ${what} for ${b.name} in ${period.replace("FY", "")}.`,
  line: `We don’t know why.${b.guessed(period, "Spending") ? ` The Bureau filled in most of ${b.name}’s total itself.` : ""}`,
  as_of: period.replace("FY", ""),
  covers: what === "total spending" ? "in all" : `only ${what}`,
  lacks: record,
});
/** An amount below zero: Warden, Washington, has -$3,000 for jails and courts. It says nothing about what the place spends. */
const below = (question: string, f: Dated): Said => ({
  question,
  say: `We can’t say. The count ${when(f)} is below zero.`,
  line: "That happens when more money came back than was paid out, or when an older year was corrected.",
  as_of: bare(when(f)),
  covers: "nothing, because the number is below zero",
  lacks: "budget",
});
/** The Census Bureau's own guess. It describes places like this one, so it is only context. */
const unsure = (b: Book, question: string, what: string | undefined, f: Figure | Spent, record = "spending", old?: Figure): Said => ({
  question,
  say: old
    ? `We don’t know. Nobody has reported it for ${b.name} since ${month(old.period)}, as far as the file shows.`
    : `We don’t know. Nobody reported it for ${b.name}, as far as the file shows.`,
  line: what && `The Census Bureau’s own estimate ${when(f)} is ${what}. It describes places like ${b.name}, not ${b.name}.`,
  soft: true,
  as_of: bare(when(f)),
  f,
  lacks: record,
});
/** The same where the place keeps no record that would say it better, as with its schools: the estimate is the answer, and the first words say whose it is. */
const estimate = (b: Book, question: string, what: string, f: Figure): Said => ({
  question,
  say: `The Census Bureau’s own estimate is **${what}** ${when(f)}.`,
  line: `Most of that number wasn’t reported, as far as the file shows. It describes places like ${b.name}, not ${b.name}.`,
  soft: true,
  as_of: bare(when(f)),
  f,
});
/** An estimate has no change that would say something about the place. */
const noChange = (question: string, f: Figure): Said => ({
  question,
  say: `We can’t say. The newest number, ${when(f)}, is mostly the Census Bureau’s own estimate.`,
  unfair: true,
  as_of: bare(when(f)),
  f,
});
/** What somebody counted, and not what the Census Bureau estimated. */
const reported = (list: Figure[]) => list.filter((f) => !filledIn(f));
/** A year that was really reported comes before a newer estimate, when it is at most so many years older. What a place paid in 2017 helps nobody. */
const OLD = 3;
const calendarYear = (f: Figure) => Number(f.period.slice(0, 4));
/** The newest year that somebody counted, or the one that was asked for. `old` is one that is too long ago, and `guess` the estimate that is told instead. */
function counted(b: Book, every: Figure[], list = reported(every)): { f?: Figure; old?: Figure; guess?: Figure } {
  const f = b.pick(list);
  const guess = every.at(-1);
  if (!f || b.asked || !guess || calendarYear(guess) - calendarYear(f) <= OLD) return f ? { f } : { guess };
  return { old: f, guess };
}
/** Why there is no newer year: what the file has for it doesn't look like all that the place spent. See `not_whole` in engine/facts.py. */
const notWhole = (b: Book, since = "", spent = true) => {
  const at = (category: string) => b.all(money_ + "not_whole", category, b.rows).at(-1);
  const [part, off, came] = [
    at("Spent, probably only a part"),
    at("Spent, far from what came in"),
    at("Taken in"),
  ];
  const newer = (f?: Figure): f is Figure => !!f && f.period > since;
  const year = (f: Figure) => f.period.replace("FY", "");
  if (newer(part))
    return `The Census Bureau’s file for ${year(part)} seems to have only part of ${spent ? `what ${b.name} spent` : `the money of ${b.name}`}.`;
  const less = (a: number, b: number) => (a <= 0 ? "nothing" : (a < b ? "only " : "") + money(a));
  if (newer(off) && came?.period === off.period)
    return `The Census Bureau’s file for ${year(off)} has ${less(off.value, came.value)} going out for ${b.name} and ${less(came.value, off.value)} coming in, so we don’t use it.`;
};
/** No year of the file is whole. */
const noYear = (b: Book, question: string, record: string): Said | undefined => {
  const why = notWhole(b);
  return why
    ? {
        question,
        say: `We can’t say. ${why}`,
        covers: "nothing, because the file isn’t whole",
        lacks: record,
      }
    : undefined;
};
const stateFact = (b: Book, id: string) => {
  const fact = b.fact(id);
  return fact?.short && !fact.source.startsWith("us/spending-governments")
    ? { ...fact, short: fact.short }
    : undefined;
};
/** The number of the state's own office, in the words of the place's page. engine/facts.py takes it from registry/rulers.json. */
function byState(b: Book, id: string, question: string): Said | undefined {
  const fact = stateFact(b, id);
  if (!fact) return;
  if (b.asked && !fact.through.startsWith(b.asked.year)) b.missed = true;
  const [first, ...rest] = sentences(fact.say);
  return {
    question,
    say: first.replace(fact.short, `**${fact.short}**`),
    line: rest.join(" ") || undefined,
    as_of: fact.through.slice(0, 4),
    covers: `only the ${noun(b)}’s own part`,
    big: fact.short,
    tells: fact.label,
    source: { name: fact.by, url: fact.url, page: publicBase + "/" + fact.source },
  };
}
/** A number of the Bureau's that is wrong too often to be the answer. It is told with how often. */
const often = (b: Book, question: string, f: Figure, why: string, record: string): Said => ({
  question,
  say: "We can’t say. The only count we have is wrong too often.",
  // Who pays it back is what a number of debt can't show.
  line: join(`The Census Bureau’s file has ${money(f.value)} ${when(f)}.`, b.beside(f), why),
  wrong: true,
  as_of: bare(when(f)),
  f,
  lacks: record,
});
/** The last count that has it is from before 2022. A page can show that with its year, and it doesn't say what is spent now. */
const tooOld = (b: Book, f: Dated) =>
  !b.asked && f.measure.startsWith("us/") && f.period.startsWith("FY") && f.period < "FY2022";
const dated = (b: Book, question: string, what: string, f: Figure | Spent, record: string): Said => {
  const year = f.period.replace("FY", "");
  const spent = "amount" in f;
  const amount = spent ? f.amount : new Amount(f.value, "confirmed");
  // Bloomington has numbers for 2022 and 2024. They jump so much that one of them has to be wrong.
  const newer = b.years(f).findLast((x) => x.period > f.period);
  const part = f.category ? undefined : notWhole(b, f.period, spent);
  // An old estimate is an estimate first.
  if (filledIn(f)) {
    const said = unsure(b, question, spent ? f.amount.says : `about ${rough(f.value)}`, f, record);
    return { ...said, line: join(part, said.line) };
  }
  // The last whole year is an answer, and the page of the place gives the same one.
  if (part)
    return {
      question,
      say:
        amount.tell((says) => `${part} ${cap(when(f))} it was **${says}**${amount.digits ? "" : `, ${COUNT}`}.`) ??
        `${part} For ${year}, the Census Bureau’s count and the state’s own list don’t agree.`,
      line: `That is too old to say what ${what} now.`,
      as_of: bare(when(f)),
      f,
      covers: "an older year, because the newer one isn’t whole",
      ...(amount.exact === undefined
        ? { unchecked: true as const }
        : { big: amount.says, tells: `${spent ? "spent" : "came in"} ${when(f)}` }),
    };
  return {
    question,
    say: newer
      ? "We can’t say. The newest numbers in the Census Bureau’s file jump too much to trust."
      : `We have nothing newer than ${year}.`,
    line: amount.says && `In ${year} it was ${amount.says}, and that is too old to say what ${what} now.`,
    as_of: bare(when(f)),
    lacks: record,
    covers: newer ? "nothing, because the newest numbers jump too much" : "nothing newer than " + year,
  };
};
/** Is it a school district, or schools that a city or a county keeps under a name of their own? */
const isDistrict = (b: Book) => b.kind === "school" || !!b.system;
const governs = ({ id, name }: { id: string; name: string }) => (noState.has(id) ? name : whose(name) + " state government");
const spends = (b: Book) => (b.kind === "state" ? governs(b) : b.name);

/* Spending that nobody reviews, by the three rules of site/src/country/checked.ts */

const COUNT = "by the Census Bureau’s count";
const nobody = "by a count that nobody has checked here";
/** Another count says something else, so ours isn't told: the state's own number or the audit is, where we hold it. */
function disagree(b: Book, question: string, item: Item | undefined, what = ""): Said {
  const paper = audited(b.id, item);
  if (paper)
    return {
      question,
      say: `**${usd(paper.each)}** for each resident, or ${money(paper.value)}, ${paper.when}, by ${paper.by}.`,
      line: "The Census Bureau’s count says something else, so this is the audit’s.",
      as_of: bare(paper.when),
      covers: "by its own audit",
      big: usd(paper.each),
      tells: `spent${what && ` on ${what}`} for each resident`,
      source: { name: "Its own audit", url: paper.url, page: paper.url },
    };
  const theirs = ownCount(b, item);
  if (!theirs)
    return { question, say: DISAGREE, covers: "nothing, because two counts don’t agree", lacks: "budget" };
  const { f, by, holds, worked_out } = theirs;
  const people = b.residents(f);
  const each = people ? f.value / people : undefined;
  return {
    question,
    say: `${each ? `**${usd(each)}** for each resident, or ${money(f.value)}` : `**${money(f.value)}**`}, ${when(f)}, by the state’s own count.`,
    line: join(holds, `The Census Bureau’s count says something else, so this is the one of the ${by.replace(/^The /, "")}.`),
    as_of: bare(when(f)),
    f,
    covers: what ? `only ${what}, by the state’s own count` : "in all, by the state’s own count",
    worked_out,
    ...(each && { per: "resident" as const, shown: each }),
    big: each ? usd(each) : money(f.value),
    tells: `spent${what && ` on ${what}`}${each ? " for each resident" : ""}, by the state’s own count`,
  };
}

type Track = {
  list: Figure[];
  /** "violent crimes reported to police" */
  what: string;
  says: (v: number) => string;
  /** Dollars, set in the last year's dollars before anybody calls it more. */
  usd?: boolean;
};
/** The first and the last year that can stand beside each other. */
function trend(b: Book, t: Track) {
  if (t.list.length < 2) return;
  const [first, last] = [t.list[0], t.list.at(-1)!];
  if (!first.value) return;
  // One file has a debt below zero. No change can start or end there.
  if (t.usd && (first.value <= 0 || last.value <= 0)) return;
  const change = (100 * (last.value - first.value)) / Math.abs(first.value);
  const worth = t.usd ? b.worth(first.period, last.period) : undefined;
  const real = worth ? (100 * (last.value - first.value * worth)) / Math.abs(first.value * worth) : undefined;
  // Every amount in the last year's dollars, in the sentence and in the bars. "3% less, $184 million and $173 million before"
  // makes people think that somebody fools them.
  const same =
    real === undefined
      ? t.list
      : t.list.map((f) => ({ ...f, value: f.value * (b.worth(f.period, last.period) ?? 1) }));
  const what = real === undefined ? t.what : `${t.what}, in ${plainYear(last)} dollars`;
  return { list: t.list, same, first, last, change, real, draw: years(what, same, t.says) };
}
const years = (what: string, list: Figure[], says: (v: number) => string): Draw => ({
  as: "years",
  what: what[0].toUpperCase() + what.slice(1),
  rows: list.slice(-12).map((f) => ({ name: plainYear(f), value: f.value, says: says(f.value) })),
});
/** "police, roads and housing" */
const inWords = (names: string[]) =>
  names.length > 1 ? names.slice(0, -1).join(", ") + " and " + names.at(-1) : names[0];
/** Whether the debt that a note holds against the interest is mostly an estimate. */
const owed = (b: Book, period: string) => b.rows.figures.get("spending-governments/debt|")?.some((f) => f.period === period && filledIn(f));
/** Spending that the Bureau's count of jobs contradicts. Nobody says which of the two is off, so it isn't divided or compared.
    The note comes from registry/pairs.json. Whoever asks has looked first whether the state's own list has another number. */
const against = (b: Book, question: string, f: Spent, note: string, what = ""): Said => ({
  question,
  say: `The Census Bureau’s count of spending says **${f.amount.says}**${what && ` on ${what}`}, ${when(f)}.`,
  line: join(
    note.replace("The Census Bureau’s other count", "Its count of jobs"),
    / the debt at the end of that year, /.test(note) && owed(b, f.period) && "The Bureau estimated most of that debt itself.",
  ),
  as_of: bare(when(f)),
  f,
  covers: `${what ? `only ${what}, in ` : ""}one of two counts that don’t fit together`,
  ...(f.amount.exact === undefined
    ? { unchecked: true as const }
    : { big: f.amount.says, tells: `spent${what && ` on ${what}`}, by a count that another one contradicts` }),
});
/** The same for a property tax that is far from the one in the state's own table. */
const againstTheState = (question: string, f: Figure, note: string): Said => ({
  question,
  say: `The Census Bureau’s count says **${money(f.value)}**, ${when(f)}.`,
  line: note,
  as_of: bare(when(f)),
  f,
  covers: "one of two counts that don’t fit together",
  big: money(f.value),
  tells: "in property tax, by a count that another one contradicts",
});
const small = (a: number, b: number) =>
  Math.max(a, b) < 50 && "These are small numbers, so a few more or fewer change them a lot.";
const join = (...parts: (string | false | undefined | 0)[]) => parts.filter(Boolean).join(" ") || undefined;
/** The word for a way, or none. The rule for when there is one is in sure.ts, and the page prints it across the screen. */
const wordOf = (way: Exclude<Way, "lowest" | "highest">, up: string, down: string) =>
  ({ up, down, same: "About the same.", mixed: "It goes up and down.", "": undefined })[way];
/** Money over the years, in the last year's dollars. It is written down and not a matter of chance, so the rule for people
    holds. A sum that is half again as large in one step is a project, a loan or a new way of counting. */
function wayOfMoney(b: Book, t: { list: Figure[]; last: Figure }) {
  const real = t.list.map((f) => f.value * (b.worth(f.period, t.last.period) ?? 1));
  return jumpIn(real) > 0 ? "" : wayOfPeople(real);
}
const leapt = "A change this big in one step can be one project, a loan or a new way of counting.";
const between = (list: Figure[], says: (v: number) => string) =>
  list.length > 2 &&
  `Between them: ${listOf_(list.slice(1, -1).map((f) => `${says(f.value)} in ${plainYear(f)}`))}.`;
const listOf_ = (items: string[]) =>
  items.length > 1 ? `${items.slice(0, -1).join(", ")} and ${items.at(-1)}` : items[0];
/** Both amounts under a change, when inflation is taken out of it. */
const inSame = (t: { same: Figure[]; real?: number }, says: (v: number) => string) =>
  t.real !== undefined &&
  `That is ${says(t.same.at(-1)!.value)}, from ${says(t.same[0].value)} in the same dollars.`;
const month = (period: string) => `${months[+period.slice(5) - 1]} ${period.slice(0, 4)}`;
const cap = (text: string) => text[0].toUpperCase() + text.slice(1);

/* Money */

const spends_ = (on: string): [string, string, string] => [
  `spends more${on} for each resident`,
  `spend the most${on} for each resident`,
  `spend the least${on} for each resident`,
];
/** Money spent on one kind of service. */
function service(
  id: string,
  category: string,
  name: string,
  words: RegExp,
  more: Partial<Topic> & { least?: number } = {},
): Topic {
  const { least = 5, ...rest } = more;
  const question = (b: Book) => `How much does ${spends(b)} spend on ${name}?`;
  return {
    id,
    record: "spending",
    words,
    with: "department service services protection",
    subject: id === "water-spending" ? "water" : id,
    next: ["spending", "biggest", "tax-bill"],
    which: spends_(` on ${name}`),
    ...rest,
    tell(b) {
      const got = b.spends(category);
      if (!got) return noYear(b, question(b), "spending");
      if ("hole" in got) return hole(b, question(b), `${name} spending`, got.hole, "spending");
      const { f } = got;
      if (tooOld(b, f)) return dated(b, question(b), "it costs", f, "spending");
      const { amount } = f;
      if (amount.below) return below(question(b), f);
      if (amount.trust === "contradicted") return disagree(b, question(b), itemOf(category), name);
      const other = b.contradicted(f);
      // Two counts that don’t fit say nothing more about a number that nobody reported.
      if (other && !got.soft) return against(b, question(b), f, other, name);
      const people = b.residents(f);
      const each = people ? amount.each(people) : undefined;
      if (got.soft)
        return unsure(b, question(b), each ? `${each.says} for each resident` : amount.says, f);
      const by = `${when(f)}${amount.digits ? "" : `, ${COUNT}`}`;
      return {
        question: question(b),
        say: each
          ? each.tell((one, all) => `**${cap(one)}** for each resident, or ${plain(all)}, ${by}.`, amount)!
          : amount.tell((all) => `**${cap(all)}**, ${by}.`)!,
        line: join(
          b.parish(f) && `That is for all of ${b.parish(f)}, which it also governs.`,
          b.skipped(f),
          b.isLocal(money_ + "spending", category) &&
            f.status === "provisional" &&
            EARLY,
          each && !each.above(least) && "That is very little, and we don’t know why.",
        ),
        as_of: bare(when(f)),
        f,
        ...(each && { per: "resident" as const, shown: each }),
        ...(amount.exact === undefined
          ? { unchecked: true as const, covers: `only ${name}, ${nobody}` }
          : {
              big: (each ?? amount).says,
              tells: each ? `spent on ${name} for each resident` : `spent on ${name}`,
            }),
      };
    },
    over: (b) =>
      spentOver(b, category, `spending on ${name}`, `Is ${b.name} spending more or less on ${name}?`),
  };
}
/** Spending in two years. From 2022 the Census Bureau counts pensions another way, so nothing earlier can stand beside it. */
function spentOver(b: Book, category: string, what: string, question: string): Said | undefined {
  const measure = money_ + "spending";
  const local = b.isLocal(measure, category);
  const all = b.spent(category);
  // An estimate that another count contradicts is no year to tell.
  const doubted = all.findLast((f) => b.contradicted(f) && !filledIn(f));
  const list = all
    .filter((f) => !b.contradicted(f))
    .filter((f) =>
      local
        ? !["partial", "provisional"].includes(f.status)
        : f.status !== "estimated" && !b.guessed(f.period, "Spending"),
    );
  const cut = b.since(measure, category).from;
  const newest = list.at(-1);
  // Water rates go up and a new sewer plant opens, and "9.9% more" is about these, too.
  const pipes = local && !category && newest?.amount.exact !== undefined && utilities(b, newest, newest.amount.exact, b.residents(newest));
  // A change needs both of its years. If one of them isn't what the state counted, it has no direction.
  const wrong = (f: Spent): Said => ({
    question,
    say: `We can’t say. For ${plainYear(f)}, the Census Bureau’s count and the state’s own list don’t agree.`,
    covers: "nothing, because two counts don’t agree",
    lacks: "budget",
  });
  if ((newest ?? doubted)?.amount.below) return below(question, (newest ?? doubted)!);
  if (!newest)
    return doubted && (doubted.amount.says ? against(b, question, doubted, b.contradicted(doubted)!) : wrong(doubted));
  const later =
    doubted &&
    doubted.period > newest.period &&
    `The count for ${doubted.period.replace("FY", "")} isn’t here, because the Census Bureau’s count of jobs contradicts it.`;
  const same = list.filter((f) => f.period >= cut);
  const [first, last] = [same[0], same.at(-1)];
  if (first && last && first !== last) {
    const bad = [last, first].find((f) => !f.amount.says);
    if (bad) return wrong(bad);
    const worth = b.worth(first.period, last.period);
    const then = first.amount.worth(worth ?? 1);
    const moved = last.amount.since(then);
    // Each of the two years can be off by a quarter, so a smaller change may be no change at all.
    if (moved?.trust === "unchecked") {
      const far = Math.abs(moved.percent) >= 25;
      return {
        question,
        say: last.amount.tell(
          (now, before) =>
            far
              ? `**About ${rounded(Math.abs(moved.percent))}%** ${moved.percent > 0 ? "more" : "less"} ${when(last)} than ${when(first)}, ${COUNT}.`
              : `We can’t say. It was ${before} ${when(first)} and ${now} ${when(last)}, ${COUNT}.`,
          then,
        )!,
        line: join(
          worth && "Inflation is taken out.",
          far && `It was ${then.as("unchecked").says}, and then ${last.amount.as("unchecked").says}.`,
          later,
        ),
        as_of: bare(when(last)),
        f: last,
        unchecked: true,
        covers: `${what}, ${nobody}`,
      };
    }
  }
  const exact = same.flatMap((f): Figure[] => {
    const { amount, ...rest } = f;
    return amount.exact === undefined ? [] : [{ ...rest, value: amount.exact }];
  });
  const t = trend(b, { list: exact, what, says: money, usd: true });
  if (t) {
    const real = t.real ?? t.change;
    const way = wayOfMoney(b, t);
    return {
      question,
      word: wordOf(way, "More.", "Less."),
      say:
        way === "same" || t.real === undefined
          ? `**${money(t.last.value)}** ${when(t.last)}, and ${money(t.same[0].value)} ${when(t.first)}${t.real === undefined ? "" : ", in the same dollars"}.`
          : `**${percent(Math.abs(real))}** ${real > 0 ? "more" : "less"} ${when(t.last)} than ${when(t.first)}, with inflation taken out.`,
      line: join(
        way !== "same" && inSame(t, money),
        way === "mixed" && between(t.same, money),
        !way && leapt,
        pipes && `${cap(pipes.names)} ${/ and |s$/.test(pipes.names) ? "are" : "is"} in it.`,
        local && !category && NOT_IN,
        later,
      ),
      cannot:
        !local && list.some((f) => f.period < cut)
          ? "The count changed in 2022, so older years can’t stand beside these."
          : undefined,
      draw: t.draw,
      as_of: bare(when(t.last)),
      f: t.last,
      big: percent(Math.abs(real)),
      tells: `${real > 0 ? "more" : "less"} than ${when(t.first)}, after inflation`,
    };
  }
  const old = list.findLast((f) => f.period < cut);
  if (!old || newest.period < cut) return;
  const now = newest.amount.tell((says) => `These records can’t say. It was **${says}** ${when(newest)}.`);
  if (!now) return wrong(newest);
  return {
    question,
    say: now,
    line: join(
      old.amount.says && `It was ${old.amount.says} ${when(old)}, and it was counted another way in between.`,
      later,
    ),
    as_of: bare(when(newest)),
    f: newest,
    ...(newest.amount.exact === undefined
      ? { unchecked: true as const, covers: `${what}, ${nobody}` }
      : { big: newest.amount.says, tells: what }),
  };
}
/** "About 75%", because two numbers that nobody checked can't carry more. */
const rounded = (n: number) => (n < 100 ? Math.round(n) : Math.round(n / 10) * 10);
/** The second of two amounts, where the first has said "about" already. */
const plain = (says: string) => says.replace(/^about /, "");

const spending: Topic = {
  id: "spending",
  which: [
    "spends more for each resident",
    "spend the most for each resident",
    "spend the least for each resident",
  ],
  record: "spending",
  words: /\b(?:spending|budgets?|money)\b/,
  with: "total overall whole entire everything all",
  subject: "spending",
  next: ["biggest", "police", "debt"],
  tell(b) {
    const question = `How much does ${spends(b)} spend?`;
    const got = b.spends();
    if (!got) return noYear(b, question, "spending");
    if ("hole" in got) return hole(b, question, "total spending", got.hole, "spending");
    const { f } = got;
    if (tooOld(b, f)) return dated(b, question, "it spends", f, "spending");
    const { amount } = f;
    if (amount.below) return below(question, f);
    if (amount.trust === "contradicted") return disagree(b, question, "spending");
    const other = b.contradicted(f);
    if (other && !got.soft) return against(b, question, f, other);
    const people = b.kind !== "school" && b.kind !== "district" ? b.residents(f) : undefined;
    const each = people ? amount.each(people) : undefined;
    if (got.soft) return unsure(b, question, each ? `${each.says} for each resident` : amount.says, f);
    const runs =
      b.isLocal(money_ + "spending") || b.kind === "state" || b.kind === "school"
        ? []
        : Object.entries(extras)
            .filter(([c]) => (b.spent(c).find((x) => x.period === f.period)?.amount.over(amount) ?? 0) >= 0.1)
            .map(([, words]) => words);
    const sure = amount.exact !== undefined;
    const local = b.isLocal(money_ + "spending");
    const part = local ? "" : partOfIt(b.spentIn(f.period), f, each, b.place);
    const pipes = local && sure ? utilities(b, f, amount.exact!, people) : undefined;
    return {
      question,
      say: sure
        ? `**${amount.says}** ${when(f)}.`
        : each
          ? amount.tell((all, one) => `**${cap(all)}**, or ${plain(one)} for each resident, ${when(f)}, ${COUNT}.`, each)!
          : amount.tell((all) => `**${cap(all)}**, ${when(f)}, ${COUNT}.`)!,
      line: join(
        sure && each && `That is ${each.says} for each resident${pipes ? `, and ${pipes.without} without ${pipes.names}` : ""}.`,
        local && NOT_IN,
        local && f.status === "provisional" && EARLY,
        b.parish(f) && `That is for all of ${b.parish(f)}, which it also governs.`,
        b.skipped(f),
        part,
        !part && runs.length > 0 &&
          `It includes ${runs.length > 1 ? runs.slice(0, -1).join(", ") + " and " + runs.at(-1) : runs[0]}, which many places don’t pay for.`,
      ),
      as_of: bare(when(f)),
      f,
      ...(sure
        ? { big: amount.says, tells: `spent ${when(f)}` }
        : { unchecked: true as const, covers: `in all, ${nobody}` }),
    };
  },
  over: (b) => spentOver(b, "", "total spending", `Is ${b.name} spending more or less than before?`),
};

/** The same page of the auditor's file, only for what people pay for by a bill of their own. No subject of its own: the answer about
    spending has the same two amounts, and it is where this one leads. */
export const utilitySpending = (lines?: string[]): Topic => ({
  ...spending,
  over: undefined,
  tell(b) {
    const got = b.spends();
    if (!got || !("f" in got) || !b.isLocal(money_ + "spending") || got.f.amount.exact === undefined) return;
    const { f } = got;
    const u = utilities(b, f, got.f.amount.exact, b.residents(f), lines);
    if (!u) return;
    const { amount: _, ...rest } = f;
    const what = lines ? u.names : "utilities";
    return {
      question: `How much does ${b.name} spend on ${what}?`,
      say: `**${u.each}** for each resident, or ${money(u.value)}, ${when(f)}.`,
      line: join(`That is for ${u.names}.`, NOT_IN, f.status === "provisional" && EARLY),
      as_of: bare(when(f)),
      f: { ...rest, value: u.value, category: lines?.length === 1 ? lines[0] : UTILITIES },
      covers: `only ${u.names}`,
      worked_out: lines?.length === 1 ? undefined : `The state auditor’s file has a line for each: ${u.names}. The answer adds them up.`,
      big: u.each,
      tells: `spent on ${what} for each resident`,
    };
  },
});

/** What a place in Washington spent without the lines that somebody named, and nothing else left out. */
export const spendingWithout = (lines: string[]): Topic => ({
  ...spending,
  over: undefined,
  tell(b) {
    const got = b.spends();
    const total = got && "f" in got ? got.f.amount.exact : undefined;
    if (!got || !("f" in got) || !b.isLocal(money_ + "spending") || total === undefined) return;
    const { amount: _, ...f } = got.f;
    const people = b.residents(got.f);
    const u = utilities(b, f, total, people, lines);
    if (!u || !people) return;
    return {
      question: `How much does ${b.name} spend without ${u.names}?`,
      say: `**${u.without}** for each resident, or ${money(total - u.value)}, ${when(f)}, without ${u.names}.`,
      line: join(
        `With ${/ and /.test(u.names) ? "them" : u.names} it is ${usd(total / people)}, or ${money(total)}.`,
        u.mixed && "One line of its file holds several utilities together, and that one is still in here.",
        NOT_IN,
        f.status === "provisional" && EARLY,
      ),
      as_of: bare(when(f)),
      f: { ...f, value: total - u.value },
      covers: `in all, without ${u.names}`,
      worked_out: `The state auditor’s file has $${Math.round(total).toLocaleString("en-US")} in all. The answer leaves out ${u.parts}.`,
      big: u.without,
      tells: `spent for each resident, without ${u.names}`,
    };
  },
});

const income: Record<string, string> = {
  "Property tax": "property tax",
  "Sales tax": "sales taxes",
  "Income tax": "income tax",
  "Fees and charges": "fees and charges",
  "From the state": "the state",
  "From the federal government": "the federal government",
};
/** The property tax by the state's own count, as the place's page says it. */
const taxOfItsOwn = (b: Book) => {
  const fact = stateFact(b, "property-tax");
  return fact && sentences(fact.say)[0];
};
/** What it spent, beside a total of money in that can't hold. Only what the place's page tells, too. Spending near that total can have the
    same money for others in it, so it isn't told. */
const spentBeside = (b: Book, came: Figure) => {
  const got = b.spends();
  return (
    got &&
    "f" in got &&
    !got.soft &&
    !!b.fact("spending") &&
    !b.contradicted(got.f) &&
    !got.f.amount.above(came.value / 1.5) &&
    got.f.amount.says &&
    `It spent ${got.f.amount.says} ${when(got.f)}.`
  );
};
/** What a place takes in, and from whom. */
const moneyIn: Topic = {
  id: "money-in",
  record: "taxes",
  words:
    /\bwhere\b.*\b(?:money|revenue|budget|funding)\b.*\b(?:comes?|coming) from\b|\bwhere\b.*\b(?:gets?|getting)\b.*\bmoney\b|\bmoney\b.*\b(?:takes?|taking|took|brings?) in\b|\b(?:takes?|taking|took|brings?) in\b.*\bmoney\b|\brevenues?\b|\bsources? of (?:its |their |the )?(?:money|funding|budget)\b|\bwho funds\b/,
  not: /\b(?:schools?|students?|teachers?|property tax|sales tax|income tax)\b/,
  with: "where money comes come coming from take takes in bring brings source sources revenue total fund funds funded funding get gets",
  next: ["biggest", "property-tax", "spending"],
  tell(b) {
    if (b.kind === "school") return;
    const question = `Where does ${spends(b)} get its money?`;
    const got = b.took();
    if (!got) return;
    if ("hole" in got) return hole(b, question, "money coming in", got.hole, "taxes");
    const { f } = got;
    // An older year that is told as the last whole one can have this mark, too, so it is asked for first.
    const torn = b.contradicted(f);
    if (torn && !got.soft)
      return {
        question,
        say: `We can’t say what ${b.name} took in.`,
        line: join(sentences(torn)[0], spentBeside(b, f), taxOfItsOwn(b)),
        covers: "nothing, because the only total doesn’t fit another official count",
        lacks: "taxes",
      };
    if (tooOld(b, f)) return dated(b, question, "it takes in", f, "taxes");
    const people = b.kind === "district" ? undefined : b.residents(f);
    const each = people && f.value / people;
    if (got.soft)
      return unsure(b, question, each ? `about ${rough(each)} for each resident` : `about ${rough(f.value)}`, f, "taxes");
    // A state's own auditor can have a newer total. What it is made of is in the Census Bureau's count, and that says its own year.
    const theirs = !f.measure.startsWith("us/");
    const whole = theirs
      ? b.all(money_ + "revenue", "", b.rows).findLast((x) => !["partial", "estimated"].includes(x.status))
      : f;
    const of = (category: string) => whole && b.at(money_ + "revenue", whole.period, category, b.rows);
    const tax = of("Property tax");
    const wrong = whole && b.contradicted(whole);
    const doubt = tax && b.contradicted(tax);
    if (doubt && !theirs)
      return {
        question,
        say: `The Census Bureau’s count says it took in **${money(f.value)}** ${when(f)}.`,
        line: doubt.replace("fit this.", "fit the property tax in it."),
        as_of: bare(when(f)),
        f,
        covers: "one of two counts that don’t fit together",
        big: money(f.value),
        tells: `came in ${when(f)}, by a count that another one contradicts`,
      };
    // The Bureau's property tax is wrong too often for these places, so neither it nor its rank among the parts is told.
    const off = tooOften("property-tax", b.kind);
    const parts = Object.entries(income)
      .flatMap(([category, name]) => {
        const x = wrong || doubt || (off && category === "Property tax") ? undefined : of(category);
        return x && x.value > 0 ? [{ name, value: x.value }] : [];
      })
      .sort((x, y) => y.value - x.value);
    const share = (v: number) => percent((100 * v) / whole!.value);
    const named = parts.filter((x) => x.value >= whole!.value / 10).slice(0, 2);
    const from = named.map((x, i) => `${share(x.value)} ${i ? "" : "came "}from ${x.name}`).join(" and ");
    const state = off && taxOfItsOwn(b);
    return {
      question,
      say: `It took in **${money(f.value)}** ${when(f)}, by ${theirs ? `the count of the ${b.source(f.measure)?.publisher ?? "state"}` : "the Census Bureau’s count"}.${from && !theirs ? ` Of that, ${from}.` : ""}`,
      line: join(
        each && `That is ${usd(each)} for each resident.`,
        theirs && from && `${cap(when(whole!))}, ${from}, by the Census Bureau’s count.`,
        state ||
          (off &&
            tax &&
            tax.value > 0 &&
            "How much of it is property tax we can’t say, because the only count of that is often wrong."),
        named.some((x) => x.name === "fees and charges") &&
          "Fees and charges can be water, power and trash bills, tickets and permits.",
        b.parish(f) && `That is for all of ${b.parish(f)}, which it also governs.`,
      ),
      // Without the property tax, the bars would look like the whole.
      ...(!off &&
        parts.length > 1 && {
          draw: {
            as: "parts" as const,
            what: `Where its money comes from${theirs ? `, ${bare(when(whole!))}` : ""}`,
            rows: parts.slice(0, 6).map((x) => ({ name: cap(x.name), value: x.value, says: money(x.value) })),
          },
        }),
      as_of: bare(when(f)),
      f,
      big: money(f.value),
      tells: `came in ${when(f)}`,
    };
  },
};

/** What was bought to last: buildings, equipment and land. */
const building: Topic = {
  id: "building",
  which: spends_(" on buildings, equipment and land"),
  record: "spending",
  words:
    /\bconstruction\b|\bcapital (?:spending|projects?|improvements?|outlays?|investments?|costs?)\b|\binfrastructure\b|\bspending\b.*\b(?:new )?buildings\b/,
  not: /\b(?:jobs?|schedule|permits?|noise|traffic|when|company|companies)\b/,
  with: "construction capital projects project infrastructure improvements improvement outlay outlays investment new buildings building equipment land",
  next: ["spending", "roads", "debt"],
  tell(b) {
    const local = b.isLocal(money_ + "capital");
    const list = b.spent("", "capital").filter((f) => !["partial", "provisional"].includes(f.status) || !!b.asked);
    const f = b.pick(list.filter((x) => local || (!filledIn(x) && !b.guessed(x.period, "Spending"))));
    const question = `How much does ${spends(b)} spend on buildings, equipment and land?`;
    const newest = b.pick(list);
    if (!f && newest && filledIn(newest) && newest.amount.some)
      return unsure(b, question, newest.amount.says, newest);
    if (!f || (!f.amount.some && !f.amount.below)) return;
    const { amount } = f;
    if (amount.below) return below(question, f);
    const people = b.kind === "district" || b.kind === "school" ? undefined : b.residents(f);
    const each = people ? amount.each(people) : undefined;
    const sure = amount.exact !== undefined;
    return {
      question,
      say: sure
        ? `**${amount.says}** ${when(f)}.`
        : each
          ? amount.tell((all, one) => `**${cap(all)}**, or ${plain(one)} for each resident, ${when(f)}, ${COUNT}.`, each)!
          : amount.tell((all) => `**${cap(all)}**, ${when(f)}, ${COUNT}.`)!,
      line: join(
        sure && each && `That is ${each.says} for each resident.`,
        "One big project can make a year much higher than the next.",
      ),
      as_of: bare(when(f)),
      f,
      covers: `only buildings, equipment and land${sure ? "" : `, ${nobody}`}`,
      ...(sure
        ? { big: amount.says, tells: `spent on buildings, equipment and land ${when(f)}` }
        : { unchecked: true as const }),
    };
  },
};
const parts: Record<string, string> = {
  "Running the government": "running the offices",
  "Water and sewer": "water and sewers",
  "Public assistance": "help for people with low incomes",
  "Payments to other governments": "payments to other places",
  "Interest on debt": "interest on debt",
};
const biggest: Topic = {
  id: "biggest",
  record: "spending",
  words:
    /\bspending (?:the )?most\b|\bmost(?: of)?(?: its| the| our| my)? (?:money|spending|budget)\b|\b(?:biggest|largest|top) (?:bill|spending|part|share|item)s?\b|\bwhere (?:does|do|is|did)\b.*\b(?:money|taxes|dollars|spending|budget)\b.*\bgo(?:es|ing)?\b|\bwhat (?:does|do|are|is)\b.*\bspending (?:its |the |our |my )?(?:money )?on\b|\bmoney (?:goes?|spending on)\b/,
  not: /\bstates?\b.*\bmost\b|\bshare of (?:its|their) (?:people|residents|population)\b/,
  with: "priorities money tax taxes dollars gets get",
  read: { us: "what-cities-spend-most-on" },
  next: ["money-in", "spending", "police"],
  tell(b) {
    const question = `What does ${spends(b)} spend the most on?`;
    const got = b.spends();
    if (!got || "hole" in got || got.soft || b.kind === "school" || b.kind === "district") return;
    // The parts come from one file, so the whole has to be from the same one.
    const all = b.isLocal(money_ + "spending") ? b.spentIn(b.edition()).find((f) => !f.category) : got.f;
    if (!all || b.guessed(all.period, "Spending")) return;
    if (b.contradicted(all)) return;
    const doubted: string[] = [];
    const guesses: { name: string; amount: Amount }[] = [];
    const lines = b.spentIn(all.period).flatMap((f) => {
      const { category, amount } = f;
      const name = parts[category] ?? category.toLowerCase();
      if (!category) return [];
      if (filledIn(f)) {
        guesses.push({ name, amount });
        return [];
      }
      if (b.contradicted(f)) {
        doubted.push(name);
        return [];
      }
      return [{ category, name, amount, f }];
    });
    const largest = most(lines);
    // Only what is larger than every estimate has its place in the order. After that nobody can say what comes next.
    const before = (l: { amount: Amount }) => !guesses.some((g) => g.amount.over(l.amount) > 1);
    const [known, rest, sure] = [largest.parts.filter(before), largest.rest && before(largest.rest) ? largest.rest : undefined, largest.sure];
    const [top, next] = known;
    const guess = guesses.find((g) => !top || g.amount.over(top.amount) > 1);
    if (guess)
      return {
        question,
        say: `These records can’t say.`,
        line: `The Census Bureau estimated most of its number for ${guess.name} itself, and that could be the largest part.`,
        as_of: bare(when(all)),
        f: all,
        covers: "only what isn’t an estimate",
      };
    if (!top) return;
    // `biggest` in engine/facts.py decides if a number in doubt could be one of the largest. Then it names nothing.
    if (doubted.length && !b.fact("biggest"))
      return {
        question,
        say: `These records can’t say.`,
        line: `Two counts don’t fit together on ${inWords(doubted)}, so nobody can say how large that part is.`,
        as_of: bare(when(all)),
        f: all,
        covers: "only what the two counts agree on",
      };
    // Four things are decided one by one: which part is the largest, how much it is, the total, and every other row.
    const winner = trust(b.place, "biggest", all.period);
    if (winner === "contradicted") return disagree(b, question, "biggest");
    const drawn = [...known, ...(rest ? [rest] : [])]
      .sort((x, y) => (x.amount.over(y.amount) > 1 ? -1 : 1))
      .slice(0, 6);
    const lost = drawn.filter((l) => !l.amount.says).map((l) => l.name);
    const left = [...doubted, ...lost];
    const isnt =
      left.length > 0 &&
      `The number${left.length > 1 ? "s" : ""} for ${inWords(left)} ${left.length > 1 ? "aren’t" : "isn’t"} in this list, because another count contradicts ${left.length > 1 ? "them" : "it"}.`;
    const bars = drawn.flatMap((l) => (l.amount.bar ? [{ name: l === rest ? "Other costs" : cap(l.name), ...l.amount.bar }] : []));
    // Without the largest one, the next would look like it.
    const draw: Draw | undefined =
      drawn[0].amount.says && bars.length > 1
        ? {
            as: "parts",
            what: `What it spends the most on${drawn.some((l) => l.amount.trust === "unchecked") ? ". Nobody has checked the amounts with “about”" : ""}`,
            rows: bars,
          }
        : undefined;
    const comes = ({ name }: typeof top) => (name !== "police" && /^(?:help|running)|[^s]$/.test(name) ? "comes" : "come");
    const by = (a: Amount) => `${when(all)}${a.exact === undefined ? `, ${COUNT}` : ""}`;
    if (rest && !sure) {
      const share = rest.amount.of(all.amount);
      // What it spent in all is another question. That stood here for Brown County, as if it were what it spends the most on.
      if (!share.says) return { question, say: DISAGREE, covers: "nothing, because two counts don’t agree", lacks: "budget" };
      const second = next?.amount.says && !unnamed(next.f, b.kind) ? `, and ${next.name}, with ${next.amount.says}` : "";
      return {
        question,
        say: `We can’t say. The largest part, **${share.says}**, is ${OTHER}, ${INSIDE}.`,
        line: join(
          `That is ${rest.amount.says}, ${by(rest.amount)}.`,
          top.amount.says && !unnamed(top.f, b.kind) && `Then ${comes(top)} ${top.name}, with ${top.amount.says}${second}.`,
          share.exact === undefined && caution(b.kind, "spending"),
          draw && isnt,
        ),
        cannot: "Its own budget would say what is in that largest part.",
        draw,
        as_of: bare(when(all)),
        f: rest.f,
        covers: `only ${OTHER}, its largest part${share.exact === undefined ? `, ${nobody}` : ""}`,
        ...(share.exact === undefined
          ? { unchecked: true as const }
          : { big: share.says, tells: `of its money went to ${OTHER}, such as trash or an airport` }),
      };
    }
    const share = top.amount.of(all.amount);
    const off = winner === "unchecked" && unnamed(top.f, b.kind);
    if (off)
      return {
        question,
        say: `We can’t say. The largest number we have is for ${top.name}, and that one is wrong too often.`,
        line: join(top.amount.says && `It is ${top.amount.says} ${when(all)}.`, off),
        as_of: bare(when(all)),
        f: all,
        covers: "nothing, because the largest number is too often wrong",
        wrong: true,
        lacks: "budget",
      };
    if (winner === "unchecked" && !share.says) return disagree(b, question, "biggest");
    const even = !!next && sure > 1 && next.amount.over(top.amount) > 0.97;
    const open = winner === "unchecked";
    const exact = !open && share.exact !== undefined;
    const says = (open ? share.as("unchecked") : share).says;
    // Where the answer has its caution, what comes next can be "about" as well. Otherwise only what somebody has confirmed stands here.
    const warned = !!says && !exact;
    const told = ({ amount }: { amount: Amount }) => (warned || amount.exact !== undefined ? amount.says : undefined);
    return {
      question,
      word: even ? undefined : open ? `Probably ${top.name}.` : cap(top.name) + ".",
      say: says
        ? join(
            `**${cap(says)}** ${even ? `each on ${top.name} and ${next.name}` : "of its money"}, ${when(all)}${exact ? "" : `, ${COUNT}`}.`,
            !exact && caution(b.kind, open ? "biggest" : "spending"),
          )!
        : (top.amount.tell((x) => `**${cap(x)}**, ${by(top.amount)}.`) ??
          `The state’s own list ${even ? `has ${top.name} and ${next.name} in front, too` : "says so, too"}. It has another amount, so we can’t say how much.`),
      line: join(
        top.amount.says &&
          (says
            ? even && next.amount.says && next.amount.says !== top.amount.says
              ? `That is ${top.amount.says} and ${next.amount.says}.`
              : `That is ${top.amount.says}${even ? " each" : ""}.`
            : "What share of its money that is we can’t say, because the state’s own list has another total."),
        // Which one comes next is only sure when the first amount is.
        top.amount.says &&
          next &&
          told(next) &&
          !even &&
          !unnamed(next.f, b.kind) &&
          (rest && sure < 2
            ? told(rest) && `Next come ${OTHER}, with ${told(rest)}, and ${next.name}, with ${told(next)}.`
            : `Next ${comes(next)} ${next.name}, with ${told(next)}.`),
        draw && isnt,
      ),
      draw,
      as_of: bare(when(all)),
      f: top.f,
      covers: `only ${top.name}, its largest part${exact || !top.amount.says ? "" : `, ${nobody}`}`,
      ...(exact
        ? { big: share.says, tells: `of its money goes to ${top.name}` }
        : !says && top.amount.exact !== undefined
          ? { big: top.amount.says, tells: `spent on ${top.name}` }
          : top.amount.says && { unchecked: true as const }),
    };
  },
};

/** The rule of `unsaid` in engine/facts.py, by the newer table: only a county's fire and roads. */
const unnamed = (f: Dated, kind: string) =>
  tooWrong(f.category, { kind: kind as Kind }) ? caution(kind, itemOf(f.category)) : undefined;
const debt: Topic = {
  id: "debt",
  which: ["owes more for its income", "owe the most for their income", "owe the least for their income"],
  record: "audits",
  words: /\b(?:debt|bonds?|broke|bankrupt\w*)\b/,
  not: /\bdebt (?:ceiling|limit)\b/,
  subject: "debt",
  read: { us: "what-my-city-owes" },
  next: ["spending", "property-tax", "biggest"],
  tell(b) {
    const question = `How much does ${spends(b)} owe?`;
    const own = byState(b, "debt", question);
    if (own) return { ...own, cannot: "What it still has to pay into pensions isn’t in it." };
    const got = b.debt();
    if (!got) return;
    if ("hole" in got)
      return {
        ...hole(b, question, "debt", got.hole, "audits"),
        line: "Some places that owe money leave that line out, so ask the place itself.",
      };
    const { f } = got;
    const other = b.contradicted(f);
    const end = /^\d{4}-\d\d/.test(f.through)
      ? `${months[+f.through.slice(5, 7) - 1]} ${f.through.slice(0, 4)}`
      : f.period.replace("FY", "");
    if (other && !got.soft)
      return {
        question,
        say: `The Census Bureau’s count says **${money(f.value)}** at the end of ${end}.`,
        line: other,
        as_of: end,
        f,
        covers: "a debt that the interest paid on it doesn’t fit",
        big: money(f.value),
        tells: `owed at the end of ${end}, by a count that the interest doesn’t fit`,
      };
    if (got.soft) return unsure(b, question, `about ${rough(f.value)}`, f, "audits");
    const off = tooOften("debt", b.kind);
    if (off) return often(b, question, f, off, "audits");
    const people = b.residents(f);
    const income = b.at(money_ + "revenue", f.period, "", b.rows);
    const owed =
      income && income.value > 1e6 && income.status !== "estimated" && !b.guessed(f.period, "Money in")
        ? Math.round((12 * f.value) / income.value)
        : undefined;
    return {
      question,
      say: `**${money(f.value)}** at the end of ${end}.`,
      line: join(
        people && `That is ${usd(f.value / people)} for each resident.`,
        owed !== undefined &&
          `It is ${owed < 1 ? "less than one month" : `about ${many(owed, "month")}`} of its income.`,
      ),
      cannot: "What it still has to pay into pensions isn’t in it.",
      as_of: end,
      f,
      big: money(f.value),
      tells: `owed at the end of ${end}`,
    };
  },
  over(b) {
    if (tooOften("debt", b.kind)) return;
    const list = b
      .all(money_ + "debt")
      .filter((f) => f.status !== "estimated" && !b.guessed(f.period, "Debt") && !b.contradicted(f));
    const t = trend(b, { list, what: "debt at the end of the year", says: money, usd: true });
    if (!t) return;
    const real = t.real ?? t.change;
    const way = wayOfMoney(b, t);
    return {
      question: `Does ${spends(b)} owe more or less than before?`,
      word: wordOf(way, "More.", "Less."),
      say:
        way === "same" || t.real === undefined
          ? `**${money(t.last.value)}** in ${plainYear(t.last)}, and ${money(t.same[0].value)} in ${plainYear(t.first)}${t.real === undefined ? "" : ", in the same dollars"}.`
          : `**${percent(Math.abs(real))}** ${real > 0 ? "more" : "less"} in ${plainYear(t.last)} than in ${plainYear(t.first)}, with inflation taken out.`,
      line: join(
        way !== "same" && inSame(t, money),
        way === "mixed" && between(t.same, money),
        !way && leapt,
      ),
      draw: t.draw,
      as_of: bare(when(t.last)),
      f: t.last,
      big: percent(Math.abs(real)),
      tells: `${real > 0 ? "more" : "less"} debt than in ${plainYear(t.first)}, after inflation`,
    };
  },
};

/* Taxes */

/** The survey asks people about the home they own and live in. */
const rental: [RegExp, string] = [
  /\b(?:rent|second home|vacation|landlord)\b/,
  "This is for homes that their owners live in. Many states tax other homes more.",
];
const homes = "about-people-and-homes/";
const taxBill: Topic = {
  id: "tax-bill",
  parts: [rental],
  which: [
    "has higher property tax bills",
    "have the highest property tax bills",
    "have the lowest property tax bills",
  ],
  record: "about",
  words:
    /\b(?:property|real estate|home|house|homeowners?) tax(?:es)?\b|\btax bills?\b|\btax(?:es)? on (?:my |a |the )?(?:home|house|property)\b|\bmy tax(?:es)?\b|\btaxes\b|\bpay(?:ing)? in tax\b/,
  not: /\b(?:collect\w*|levy|levies|sales|income|state taxes|gas|take in|takes in|(?:they|city|town|county|village) (?:get|gets|make|makes|pull in) (?:from|in)|rais(?:e|es|ed|ing)|brings? in|bring|per resident|rate|rates|revenue)\b/,
  with: "tax taxes bill bills homeowner homeowners house houses home homes property owner owners own pay paying pays real estate a year middle median",
  subject: "tax-bill",
  read: { wa: "where-property-tax-goes" },
  next: ["property-tax", "biggest", "home-value"],
  tell(b) {
    const m = homes + "property_tax";
    // The survey of five years earlier is there too. A place that has only that one has no bill of today.
    const today = (measure: string, category = "") =>
      b.pick(b.all(measure, category).filter((x) => x.period >= "2024"));
    const f = today(m);
    const most = today(m + "_limit", "At least");
    const limit = most ?? today(m + "_limit", "Less than");
    const main = f ?? limit;
    if (!main) return;
    const all = b.forState(m, "2024");
    const says = f ? usd(f.value) : most ? "$10,000 or more" : "less than $200";
    return {
      question: `What does a typical homeowner in ${b.name} pay in property tax?`,
      say: `**${cap(says)}** a year, for a typical homeowner.`,
      line: join(
        all && `Across ${b.home!.place.name} it is ${usd(all.value)}.`,
        "That is the whole bill, for schools, county, city and others, as homeowners told the Census Bureau.",
        !f &&
          (most
            ? TOP
            : "The Census Bureau gives no closer number below $200."),
      ),
      cannot: "It can’t say what one home pays, or why a bill went up.",
      as_of: "2020 to 2024",
      f: main,
      big: f ? says : most ? "$10,000+" : "Under $200",
      tells: "a year in property tax, for a typical homeowner",
    };
  },
};
/** The place's own part of a bill. A bill has several, and nobody writes down why it went up. */
function collected(b: Book) {
  const m = money_ + "revenue";
  const local = b.isLocal(m, "Property tax");
  const list = b
    .all(m, "Property tax")
    .filter(
      (f) => local || (f.status !== "estimated" && !b.guessed(f.period, "Money in") && !b.contradicted(f)),
    );
  return trend(b, {
    // Washington keeps 24 years of it. Ten say more about a bill that just came.
    list: list.slice(-11),
    what: local ? "property tax billed" : "property tax collected",
    says: money,
    usd: true,
  });
}
const takes = (b: Book) => (b.isLocal(money_ + "revenue", "Property tax") ? "bill" : "collect");
const propertyTax: Topic = {
  id: "property-tax",
  which: [
    "collects more property tax for each resident",
    "collect the most property tax for each resident",
    "collect the least property tax for each resident",
  ],
  record: "taxes",
  words: /\bproperty tax(?:es)?\b|\blev(?:y|ies)\b|\btax(?:es)?\b/,
  not: /\b(?:sales|income|gas|rate|rates)\b/,
  with: "collect collects collected collecting levy levies raise raises raised raising take takes bring brings revenue in",
  subject: "property-tax",
  read: { wa: "where-property-tax-goes" },
  next: ["tax-bill", "spending", "biggest"],
  tell(b) {
    const local = takes(b) === "bill";
    const question = `How much property tax does ${spends(b)} ${takes(b)}?`;
    const own = local ? undefined : byState(b, "property-tax", question);
    if (own) return own;
    const got = b.took("Property tax");
    if (!got) return noYear(b, question, "taxes");
    if ("hole" in got) return hole(b, question, "property tax", got.hole, "taxes");
    const { f } = got;
    const off = local ? undefined : tooOften("property-tax", b.kind);
    if (off && !got.soft) return often(b, question, f, off, "taxes");
    if (tooOld(b, f)) return dated(b, question, "it collects", f, "taxes");
    const other = b.contradicted(f);
    if (other && !got.soft) return againstTheState(question, f, other);
    const people = b.kind !== "school" && b.kind !== "district" ? b.residents(f) : undefined;
    if (got.soft) return unsure(b, question, `about ${rough(f.value)}`, f, "taxes");
    return {
      question,
      say: `**${money(f.value)}** ${when(f)}.`,
      line: join(
        people && `That is ${usd(f.value / people)} for each resident.`,
        b.kind !== "state" &&
          `It is only what the ${noun(b)} itself ${local ? "bills" : "collects"}. ${b.kind === "school" ? "The city and the county" : "Schools and others"} ${local ? "bill" : "collect"} their own part.`,
      ),
      as_of: bare(when(f)),
      f,
      covers: `only the ${noun(b)}’s own part`,
      big: money(f.value),
      tells: `in property tax, ${when(f)}`,
    };
  },
  over(b) {
    if (takes(b) === "collect" && tooOften("property-tax", b.kind)) return;
    const t = collected(b);
    if (!t) return;
    const real = t.real ?? t.change;
    const way = wayOfMoney(b, t);
    return {
      // Two answers about the same tax can have two bases, so the question says which one this is.
      question: `Is ${b.name} ${takes(b)}ing more or less property tax than ${when(t.first)}?`,
      word: wordOf(way, "More.", "Less."),
      say:
        way === "same" || t.real === undefined
          ? `**${money(t.last.value)}** ${when(t.last)}, and ${money(t.same[0].value)} ${when(t.first)}${t.real === undefined ? "" : ", in the same dollars"}.`
          : `**${percent(Math.abs(real))}** ${real > 0 ? "more" : "less"} ${when(t.last)} than ${when(t.first)}, with inflation taken out.`,
      line: join(
        way !== "same" && inSame(t, money),
        !way && leapt,
        `It is only what the ${noun(b)} itself ${takes(b)}s.`,
      ),
      cannot: "The records don’t say why.",
      draw: t.draw,
      as_of: bare(when(t.last)),
      f: t.last,
      covers: `only the ${noun(b)}’s own part`,
      big: percent(Math.abs(real)),
      tells: `${real > 0 ? "more" : "less"} property tax than ${when(t.first)}, after inflation`,
    };
  },
};
/** "Why is my property tax going up?" The words for it are here, and the answer is in tax-up.ts. */
const taxWhy: Topic = {
  ...taxUp,
  parts: [rental],
  surely:
    /\bwhy\b.{0,60}?\b(?:property|real estate|house|home|school) tax(?:es)?\b.{0,40}?\b(?:go(?:es|ing)? up|went up|gone up|so high|jump\w*|increas\w*|higher|doubled?|ris\w+|rose)\b/,
  /* A bill, a levy, an assessment or the money a bank keeps for it: people name whichever letter came. */
  words: new RegExp(
    [
      /\bwhy\b.*\b(?:tax|taxes|tax bill|bill)\b/,
      /\b(?:tax|taxes|tax bills?|lev(?:y|ies)|assessments?|assessed values?)\b.*\b(?:going up|go up|goes up|went up|gone up|ris\w+|rose|raised|increas\w*|jump\w*|hikes?|so high|too high|higher|expensive|doubled?)\b/,
      /\bwho raised\b.*\btax/,
      /\braised (?:my|our|the)\b.*\btax/,
      /\bdid\b.*\braise\b.*\btax/,
      /\bescrow\b/,
      /\bmortgage payments?\b.*\btax/,
    ]
      .map((r) => r.source)
      .join("|"),
  ),
  not: /\b(?:sales|income|gas|payroll|social security|medicare)\b/,
  with: "bill bills homeowner homeowners home house property real estate tax taxes high higher expensive jump jumped so much raise raised raising increase paying pay double doubled hike hikes levy levies school schools county assessment assessments assessed value escrow shortage mortgage payment because come making responsible keep half percent",
};
const whoGets = "taxes-who-gets-it/rate";
/** The rate a place charges, as its state prints it. New Jersey prints one for the county, the schools and the town together.
    Some states only list who gets what in each place, and then it is the part of the city or town. */
function rateOf(b: Book) {
  const state = b.id.split("/")[0];
  const kept: [measure: string, category: string][] = [
    [`${state}/taxes/rate`, ""],
    ["wa/taxes-property/property_tax_own_rate", ""],
    [`${state}/taxes-schools/rate`, ""],
    [`${state}/${whoGets}`, "City or town"],
    [whoGets, "City or town"],
  ];
  const [measure, category] = kept.find(([m, c]) => b.all(m, c).length) ?? [];
  const f = measure && b.last(measure, category);
  if (!f) return;
  const has = (who: string) => !category || !!b.at(measure, f.period, who);
  const [schools, county] = [has("Schools"), has("County")];
  const others =
    b.kind === "school"
      ? "The city and the county have rates"
      : b.kind === "county"
        ? "Cities and schools have rates"
        : schools
          ? county
            ? "Schools and the county have rates"
            : "Schools have rates"
          : "";
  return {
    f,
    together: state === "nj",
    others: others
      ? `${others} of their own, on top of this.`
      : county && "The county has a rate of its own, on top of this.",
  };
}
/** Every place's rate in a few states, from the state's own list. The site's build finds the middle one (site/src/country/near.ts), so nobody has to
    read a thousand rows for it. */
const middles = keeping<NonNullable<Near["peers"]>>();
const rateLists = (env: Databases, state: string) =>
  middles(state, async () => {
    // The asset binding only uses the path.
    const file = await env.ASSETS.fetch(`http://localhost/near/${state}.json`);
    const { peers = {} } = file.ok ? await file.json<Near>() : {};
    return Object.fromEntries(Object.entries(peers).filter(([question]) => question.startsWith("Property tax rate")));
  });
/** For each $100, as most states write it. New York and Washington write it for each $1,000. */
const taxRate: Topic = {
  id: "tax-rate",
  record: "taxes",
  words: /\b(?:property )?(?:tax|levy|millage) rates?\b|\bmill(?:age|s| rate)\b/,
  not: /\bsales|income\b/,
  with: "rate rates property mill mills millage levy",
  fromState: "property tax rate",
  read: { wa: "where-property-tax-goes" },
  next: ["tax-bill", "property-tax", "biggest"],
  async load(env, b) {
    const { f } = rateOf(b) ?? {};
    const state = b.id.split("/")[0];
    b.middle = undefined;
    if (!f?.value || f.measure !== `${state}/taxes/rate`) return;
    const lists = await rateLists(env, state).catch(() => ({}) as NonNullable<Near["peers"]>);
    // Of the same year only.
    b.middle = Object.entries(lists).find(([question]) => question.endsWith(`, ${f.period}`))?.[1][b.kind as Kind];
  },
  tell(b) {
    const got = rateOf(b);
    if (!got) return;
    const { f, together, others } = got;
    const of = `for each ${f.unit === "percent" ? "$100" : "$1,000"} of a home’s taxable value, ${when(f)}`;
    const rate = f.unit === "percent" ? rated(f.value) : "$" + f.value.toFixed(2);
    const alike = { county: "counties", school: "school districts" }[b.kind as string] ?? "places like it";
    // "Is that high?" is what people ask next.
    // Somebody who looks it up on the state's list finds another one there, and should know why.
    const other = instead(b.id, f.measure, f.period, f.value);
    const middle = b.middle && f.value > 0 && `Of ${count(b.middle.n)} ${alike} in ${b.place.stateName}, the middle one ${together ? "has" : "charges"} ${b.middle.middle}.`;
    return {
      question: `What is the property tax rate in ${b.name}?`,
      say: f.value ? `**${rate}** ${of}.` : `The ${noun(b)} itself charged **nothing** ${when(f)}.`,
      line: together
        ? join(middle, `That is for the county, the schools and ${b.name} together. Special districts, such as one for fire, can add their own.`)
        : join(
            other?.said ?? nobodyCompared(b.id, f.measure, f.period),
            middle,
            f.value > 0 && `It is only what the ${noun(b)} itself charges.`,
            others,
            f.measure.startsWith("ny/") &&
              "It is worked out on what homes sell for, so the rate on a bill can differ.",
          ),
      as_of: f.period,
      f,
      ...(!together && { covers: `only the ${noun(b)}’s own rate` }),
      ...(f.value > 0 && { big: rate, tells: of }),
      ...(other && { source: { ...other.source, page: `${publicBase}/${f.measure.replace(/\/rate$/, "")}` } }),
    };
  },
};
/* The state's own taxes */
const stateTaxes: Topic = {
  id: "taxes",
  which: [
    "collects more in taxes for each resident",
    "collect the most in taxes for each resident",
    "collect the least in taxes for each resident",
  ],
  record: "taxes",
  words: /\b(?:state )?tax(?:es)?\b/,
  subject: "taxes",
  read: { wa: "are-taxes-high-in-washington" },
  next: ["tax-bill", "spending", "debt"],
  tell(b) {
    if (b.kind !== "state") return;
    const m = money_ + "revenue";
    const last = b.last(m);
    if (!last) return;
    const kinds = ["Income tax", "Sales tax", "Property tax"].flatMap((c) => {
      const f = b.at(m, last.period, c);
      return f && f.value > 0 ? [{ c: c.toLowerCase(), f }] : [];
    });
    if (!kinds.length) return;
    kinds.sort((a, b) => b.f.value - a.f.value);
    return {
      question: `Which taxes does ${governs(b)} live on?`,
      say: `The most came from ${kinds[0].c}: **${money(kinds[0].f.value)}** ${when(last)}.`,
      line:
        kinds
          .slice(1)
          .map((k) => `${cap(k.c)} brought ${money(k.f.value)}.`)
          .join(" ") || undefined,
      // The District is its own city and county, and collects for its schools.
      cannot: b.id === "dc" ? undefined : `It is only what ${noState.has(b.id) ? b.name : "the state government"} collects. Counties, cities and schools collect their own.`,
      draw: {
        as: "parts",
        what: `What ${noState.has(b.id) ? b.name : "the state"} collected`,
        rows: kinds.map((k) => ({ name: cap(k.c), value: k.f.value, says: money(k.f.value) })),
      },
      as_of: bare(when(last)),
      f: kinds[0].f,
      covers: `only ${kinds[0].c}, the largest`,
      big: money(kinds[0].f.value),
      tells: `in ${kinds[0].c} ${when(last)}`,
    };
  },
};

/* People and homes */

/** A share or a middle value from the Census Bureau's survey of homes. */
function home(
  id: string,
  measure: string,
  words: RegExp,
  question: (name: string) => string,
  say: (v: string) => string,
  form: (v: number) => string,
  tells: string,
  more: Partial<Topic> = {},
  line: (b: Book) => string | undefined = () => undefined,
): Topic {
  const m = homes + measure;
  return {
    id,
    record: "about",
    words,
    subject: measure.replaceAll("_", "-"),
    tell(b) {
      const f = b.last(m);
      if (!f) return;
      const all = b.forState(m, f.period);
      return {
        question: question(b.name),
        say: say(`**${form(f.value)}**`),
        line: join(
          all && `For all of ${b.home!.place.name} it is ${form(all.value)}.`,
          line(b),
          `People told ${survey}.`,
        ),
        as_of: "2020 to 2024",
        f,
        big: form(f.value),
        tells,
      };
    },
    ...more,
  };
}

const folk = "about-population/population";
const border = "A change this big can also come from a border that moved or a corrected count.";
const people: Topic = {
  id: "people",
  which: ["is growing faster", "are growing the fastest", "are losing the largest share of their people"],
  record: "about",
  words:
    /\bpopulation\b|\b(?:just|only) (?:one|1|a single) (?:person|people)\b|\bhow (?:big|many people|large)\b|\bpeople (?:live|living|are there|in)\b|\b(?:grow|growing|growth|grown|grew|shrink\w*|shrank|(?:losing|lost|lose|gaining|gained) (?:the )?(?:most |(?:largest|biggest) share of (?:its|their) )?people|people leaving|dying|booming|boom)\b/,
  not: /\b(?:schools?|students?|enrollment|work\w*|poverty|vote\w*|registered|jobs?|economy|debt|tax\w*|spending|moved?|moving|born|insurance|college|own|commute|unemployment|crime|incomes?|rent)\b/,
  with: "live lives living population big large size grow growing growth grown grew shrink shrinking shrank losing lost lose gaining gained leaving dying booming just",
  subject: "growth",
  read: { us: "is-my-town-shrinking" },
  next: ["biggest", "tax-bill", "income", "rent"],
  tell(b) {
    const lived = b.lived();
    if (!lived) return;
    const { now: f, then, big } = lived;
    const more = then ? f.value - then.value : 0;
    const month = f.measure.startsWith("wa/") ? "April" : "July";
    return {
      question: `How many people live in ${b.name}?`,
      say: `**${count(f.value)}** in ${month} ${f.period}.`,
      line: !then
        ? undefined
        : big
          ? `The estimate for ${then.period} was ${count(then.value)}. ${border}`
          : more
            ? `That is ${count(Math.abs(more))} ${more > 0 ? "more" : "fewer"} than in ${then.period}.`
            : `That is as many as in ${then.period}.`,
      as_of: `${month} ${f.period}`,
      f,
      big: count(f.value),
      tells: `${f.value === 1 ? "person" : "people"} lived there in ${month} ${f.period}`,
    };
  },
  over(b) {
    const t = trend(b, { list: b.all(folk), what: "people", says: count });
    const lived = b.lived();
    const from = lived?.then;
    if (!t || !from) return;
    const more = t.last.value - from.value;
    const share = from.value ? (100 * more) / from.value : 0;
    const month = t.last.measure.startsWith("wa/") ? "April" : "July";
    // Every count we have, so a town that grew for ten years and shrank for five isn't simply shrinking.
    const whole = wayOfPeople(t.list.map((f) => f.value));
    // The sentence starts in 2020, so a word about longer ago must not say the opposite.
    const against = (whole === "up" && more <= 0) || (whole === "down" && more >= 0);
    const way = !against ? whole : Math.abs(share) < 1 ? "same" : "mixed";
    if (lived.far)
      return {
        question: `Is ${b.name} growing or shrinking?`,
        say: `**${count(t.last.value)}** people in ${t.last.period}, and ${count(from.value)} in ${from.period}.`,
        line: lived.big
          ? border
          : "The count changed a lot in a single year, so it can also be a border that moved or a corrected count.",
        draw: t.draw,
        as_of: `${month} ${t.last.period}`,
        f: t.last,
        big: count(t.last.value),
        tells: `people lived there in ${month} ${t.last.period}`,
      };
    return {
      question: `Is ${b.name} growing or shrinking?`,
      // In a village of 40, one family is a tenth.
      word: t.last.value >= ENOUGH ? wordOf(way, "Growing.", "Shrinking.") : undefined,
      say: !more
        ? `**${count(t.last.value)}** people in ${t.last.period}, as many as in ${from.period}.`
        : `**${count(Math.abs(more))}** ${more > 0 ? "more" : "fewer"} people in ${t.last.period} than in ${from.period}.`,
      line: join(
        `${count(t.last.value)} people lived there in ${month} ${t.last.period}.`,
        way === "mixed" &&
          Math.abs(share) < 1 &&
          `Between them: ${listOf_(t.list.filter((f) => f.period > from.period && f !== t.last).map((f) => `${count(f.value)} in ${f.period}`))}.`,
        Math.abs(share) >= 0.05 &&
          `That is ${percent(Math.abs(share))} ${more > 0 ? "more" : "fewer"} than in ${from.period}${t.first.period < "2020" ? `, and ${percent(Math.abs(t.change))} ${t.change >= 0 ? "more" : "fewer"} than in ${t.first.period}` : ""}.`,
      ),
      cannot: "The records say how many, and not why people moved.",
      draw: t.draw,
      as_of: `${month} ${t.last.period}`,
      f: t.last,
      big: count(Math.abs(more)),
      tells: `${more >= 0 ? "more" : "fewer"} people in ${t.last.period} than in ${from.period}`,
    };
  },
};

/* Crime */

const crime = "results-crime/";
/** Whose count it is: the city's police, the county's, the sheriff's, or the FBI's estimate for a state. */
const force = (b: Book): "estimated" | "county_police" | "sheriff" | "police" =>
  b.kind === "state" || b.kind === "country"
    ? "estimated"
    : b.kind === "county"
      ? b.last(crime + "county_police_violent")
        ? "county_police"
        : "sheriff"
      : "police";
const heard = "Crimes that nobody reported aren’t in it.";
const counts = {
  estimated: "The FBI counted",
  sheriff: "The sheriff counted",
  county_police: "The county’s police counted",
  police: "Police counted",
};
function offense(
  id: string,
  what: "violent" | "property",
  words: RegExp,
  name: string,
  plain: string,
  more: Partial<Topic> = {},
  // One kind of it, such as "Murder". Too few for a rate that means something, so it is told as a count.
  only = "",
): Topic {
  const measure = (b: Book) => `${crime}${force(b)}_${what}`;
  const area = (b: Book) =>
    ["sheriff", "county_police"].includes(force(b)) && "Cities with their own police aren’t in it.";
  const list = (b: Book) =>
    b.all(measure(b), only).filter((f) => f.period >= "2022" && f.status !== "partial");
  /** The FBI's yearly tables leave a few departments out, and its file of monthly reports has them. */
  const monthly = (f: Figure) =>
    f.status === "provisional" &&
    "The FBI’s yearly tables leave this department out, so this comes from its file of monthly reports.";
  const rate = (b: Book, f: Figure) => {
    if (area(b)) return;
    const police = b.policed(f);
    const people =
      force(b) === "estimated"
        ? b.at(crime + "crime_population", f.period)?.value
        : police
          ? police.people
          : b.residents(f);
    return people && people >= 1000 ? (1000 * f.value) / people : undefined;
  };
  const asks = (b: Book) =>
    only ? `How many ${name} were there in ${b.name}?` : `How much ${plain} is there in ${b.name}?`;
  const told = (n: number) => (n ? many(n, name.replace(/s$/, ""), name) : `no ${name}`);
  /** A year that the FBI's file has only in part is told with its months, and with no rate. The last whole year comes after it. */
  function partly(b: Book, { f, cut }: NonNullable<ReturnType<Book["cut"]>>): Said {
    const whole = b.all(measure(b), only).findLast((x) => x.period >= "2022" && x.period < f.period);
    const each = whole && whole.value >= 20 && !only ? rate(b, whole) : undefined;
    const known = cut.months === undefined;
    return {
      question: asks(b),
      say: known ? `**${told(f.value)}** reported in ${f.period}.` : cutSays(cut, b.name, (s) => `**${s}**`),
      line: join(
        known
          ? `${cutSays(cut, b.name).replace(/\.$/, "")}, so we give no rate, and don’t compare it.`
          : cut.months
            ? `In those months, ${counts[force(b)].replace(/^The (.*) counted$/, "the $1").replace(/^Police counted$/, "police")} counted ${told(f.value)}. That isn’t the whole year, so we give no rate for it, and don’t compare it.`
            : "So we can’t say how many there were.",
        whole &&
          `${known ? "The year before that is whole" : "The last whole year"} is ${whole.period}, with ${each ? `${number(each)} for every 1,000 people` : told(whole.value)}.`,
        area(b),
      ),
      cannot: heard + " So a count can’t say how safe a place is.",
      as_of: f.period,
      f,
      covers: `only ${name}${cut.months ? `, in ${cut.months} of 12 months` : ""}`,
      big: known ? count(f.value) : `${cut.months} of 12`,
      tells: known ? `${name} reported in ${f.period}` : `months of ${f.period} ${cut.none ? "have crimes" : "are"} in the FBI’s file`,
    };
  }
  /** The years that aren't in a change, because the FBI's file has them only in part. */
  const without = (b: Book) => {
    const cuts = b.cuts(measure(b), only).filter(({ f }) => f.period >= "2022");
    return cuts.length > 0 && cutsSay(cuts.map(({ cut }) => cut), b.name);
  };
  return {
    id,
    record: "results",
    words,
    subject: what + "-crime",
    which: [
      `has more ${plain} for its size`,
      `have the most ${plain} for their size`,
      `have the least ${plain} for their size`,
    ],
    overFirst: true,
    with: "rate rates reported report safe safer dangerous place live crime police levels",
    next: ["police", what === "violent" ? "property-crime" : "crime", "police-staff"],
    ...more,
    tell(b) {
      const part = b.cut(measure(b), only);
      if (part) return partly(b, part);
      const f = b.last(measure(b), only);
      if (!f) return;
      const each = f.value >= 20 && !only ? rate(b, f) : undefined;
      const police = b.policed(f);
      const before = only ? b.at(measure(b), String(+f.period - 1), only) : undefined;
      // The state counts other things as violent than the FBI does.
      const all = b.isLocal(measure(b)) ? undefined : b.forState(`${crime}estimated_${what}`, f.period);
      const allPeople = b.home && b.forState(crime + "crime_population", f.period);
      return {
        question: asks(b),
        say: each
          ? `**${number(each)}** ${name} for every 1,000 people, reported in ${f.period}.`
          : `**${many(f.value, name.replace(/s$/, ""), name)}** reported in ${f.period}.`,
        line: join(
          each !== undefined && `That is ${count(f.value)} in all.`,
          each !== undefined &&
            all &&
            allPeople &&
            `For all of ${b.home!.place.name} it is ${number((1000 * all.value) / allPeople.value)}.`,
          before && `The year before there ${before.value === 1 ? "was" : "were"} ${count(before.value)}.`,
          area(b),
          police?.note,
          monthly(f),
        ),
        cannot: heard + " So a count can’t say how safe a place is.",
        as_of: f.period,
        f,
        ...(each && { per: "1,000 people" as const, shown: each }),
        covers: `only ${name}`,
        big: each ? number(each) : count(f.value),
        tells: each ? `${name} reported for every 1,000 people` : `${name} reported in ${f.period}`,
      };
    },
    over(b) {
      const t = trend(b, { list: list(b), what: `${name} reported to police`, says: count });
      if (!t) return;
      const counted = t.list.map((f) => f.value);
      const way = wayOfCounts(counted);
      const few = Math.max(...counted) < ENOUGH;
      const at = few || t.list.length < 3 ? -1 : jumpIn(counted);
      const others = b.policed(t.last);
      const which = t.change > 0 ? "more" : "fewer";
      const by = counts[force(b)];
      const record = way === "lowest" || way === "highest";
      const turned = record || way === "up" || way === "down";
      const newest = many(t.last.value, name.replace(/s$/, ""), name);
      return {
        question: `${plain.endsWith("s") ? "Are" : "Is"} ${plain} going up or down in ${b.name}?`,
        word: record ? recordOf(way, counted.length) : wordOf(way, "Up.", "Down."),
        say: turned
          ? `${by} **${percent(Math.abs(t.change))}** ${which} ${name} in ${t.last.period} than in ${t.first.period}.`
          : `${way ? by + " " : ""}**${count(t.last.value)}** ${newest.replace(/^\S+ /, "")} in ${t.last.period}, and ${count(t.first.value)} in ${t.first.period}.`,
        line: join(
          turned && `${count(t.last.value)} ${name}, from ${count(t.first.value)}.`,
          at > 0 &&
            `The count went from ${count(counted[at - 1])} in ${t.list[at - 1].period} to ${count(counted[at])} in ${t.list[at].period}. ${force(b) === "estimated" ? "A change this big in one year can be a new way of counting." : "Police departments change how they count, and the FBI’s file doesn’t say if this one did."}`,
          (record || way === "mixed") && between(t.list, count),
          few && "With so few, chance alone moves the number from one year to the next.",
          !few &&
            at < 0 &&
            !way &&
            (counted.length < 3
              ? "Two years are too few to say which way it goes."
              : "A difference this size can be chance."),
          without(b),
          area(b),
          others && !others.people && others.note,
          monthly(t.last),
        ),
        cannot: heard,
        draw: t.draw,
        as_of: t.last.period,
        f: t.last,
        covers: `only ${name}`,
        big: turned ? percent(Math.abs(t.change)) : way === "same" ? "About as many" : count(t.last.value),
        tells: turned
          ? `${which} ${name} in ${t.last.period} than in ${t.first.period}`
          : way === "same"
            ? `${name} in ${t.last.period} as in ${t.first.period}`
            : `${newest.replace(/^\S+ /, "")} in ${t.last.period}, and ${count(t.first.value)} in ${t.first.period}`,
      };
    },
  };
}

/** One kind of crime, with a number of its own. */
const kind = (id: string, what: "violent" | "property", only: string, words: RegExp, name: string): Topic =>
  offense(
    id,
    what,
    words,
    name,
    name,
    {
      overFirst: undefined,
      subject: undefined,
      which: undefined,
      not: /\bpolice (?:shot|killed|shooting|shootings)\b|\bsexual\b/,
      with: "murder murders homicide homicides robbery robberies robbed assault assaults aggravated serious burglary burglaries break ins car cars vehicle vehicles auto autos truck trucks theft thefts stolen stealing steal motor number crime rate reported police many",
      next: ["crime", "property-crime", "police"],
    },
    only,
  );

/* Work */

const jobs = "services-government-jobs/";
/** The page asks "How many people work for Cazenovia?", and so does its answer. Cazenovia is a village, and "the city of" would be wrong. */
const works = (b: Book) =>
  b.kind === "state"
    ? governs(b)
    : b.name.replace(/^(?=(?:Town|Village|City) of )/, "the ");
const staff: Topic = {
  id: "staff",
  which: [
    "has more people working for it",
    "have the most people working for them",
    "have the fewest people working for them",
  ],
  record: "services",
  words:
    /\bstaff\b|\bhow many people\b.*\b(?:work|works|working|employ\w*)\b|\bemploy(?:s|ed|ing)?\b|\bworkforce\b|\bheadcount\b/,
  not: /\b(?:work|working|works) (?:from home|remote\w*)\b|\bremote work\w*\b|\b(?:police|officers?|fire|teachers?|unemployment|pay|paid|salar\w*|wages?)\b/,
  with: "work works working employ employs employed workforce headcount full time part people city county",
  subject: "staff",
  next: ["pay", "spending", "biggest"],
  tell(b) {
    const every = b.all(jobs + "full_time");
    const list = reported(every).filter((x) => !b.guessed(x.period, "Employees", jobs));
    const { f, old, guess: filled } = counted(b, every, list);
    if (!f && filled)
      return {
        ...unsure(
          b,
          `How many people work for ${works(b)}?`,
          filled.value ? `about ${count(twoDigits(filled.value))} full time` : "nobody full time",
          filled,
          "services",
          old,
        ),
        as_of: month(filled.period),
      };
    if (!f) return;
    const part = b.at(jobs + "part_time", f.period);
    // A city or county that runs the schools has at least two fifths of its pay there. San Francisco has 16 school jobs of 34,000, and its district counts its own.
    const schools = ["school", "state", "district"].includes(b.kind) ? 0 : (b.at(jobs + "payroll", f.period, "Schools")?.value ?? 0) / (b.at(jobs + "payroll", f.period)?.value || Infinity);
    return {
      question: `How many people work for ${works(b)}?`,
      // A village can have a clerk for ten hours a week and nobody else.
      say: f.value
        ? `**${count(f.value)}** full time, in ${month(f.period)}.`
        : `The record shows **nobody** full time, in ${month(f.period)}.`,
      line: join(
        part && part.value > 0 && !filledIn(part) && `${f.value ? "Another " : ""}${count(part.value)} worked part time.`,
        schools >= 0.4 ? "That includes its schools." : schools >= 0.01 && "Some of them worked for schools.",
      ),
      as_of: month(f.period),
      f,
      covers: "only full-time jobs",
      big: count(f.value),
      tells: `people worked for it full time in ${month(f.period)}`,
    };
  },
  over(b) {
    const every = b.all(jobs + "full_time");
    const list = reported(every).filter((x) => !b.guessed(x.period, "Employees", jobs));
    const [first, last] = [list[0], list.at(-1)!];
    if (list.length < 2 || !first.value) return;
    if (counted(b, every, list).old) return noChange(`Do more or fewer people work for ${works(b)} than before?`, every.at(-1)!);
    const change = (100 * (last.value - first.value)) / first.value;
    return {
      question: `Do more or fewer people work for ${works(b)} than before?`,
      word:
        Math.max(first.value, last.value) < ENOUGH || jumpIn(list.map((f) => f.value)) > 0
          ? undefined
          : wordOf(wayOfPeople(list.map((f) => f.value)), "More.", "Fewer."),
      say: `**${count(last.value)}** full time in ${last.period.slice(0, 4)}, and ${count(first.value)} in ${first.period.slice(0, 4)}.`,
      line: small(first.value, last.value) || undefined,
      cannot: "A service that moved to another office, or came from one, changes this too.",
      draw: years(
        "people working full time",
        list.map((f) => ({ ...f, period: f.period.slice(0, 4) })),
        count,
      ),
      as_of: month(last.period),
      f: last,
      covers: "only full-time jobs",
      big: percent(Math.abs(change)),
      tells: `${change > 0 ? "more" : "fewer"} full-time workers than in ${first.period.slice(0, 4)}`,
    };
  },
};
/** Police and fire staff, from the newest year that counted them. */
const crew = (
  id: string,
  category: string,
  words: RegExp,
  ask: string,
  what: string,
  more: Partial<Topic>,
): Topic => ({
  id,
  record: "services",
  words,
  ...more,
  tell(b) {
    const officers = id === "police-staff" ? b.last("wa/results-crime/police_officers") : undefined;
    const every = officers ? [] : b.all(jobs + "employees", category);
    const { f = officers, old, guess } = counted(b, every);
    if (!f && guess?.value)
      return {
        ...unsure(b, `How many people work in ${whose(b.name)} ${ask}?`, `about ${count(twoDigits(guess.value))} ${guess.value === 1 ? "person" : "people"}`, guess, "services", old),
        as_of: month(guess.period),
      };
    if (!f || !f.value) return;
    const people = b.residents(f);
    const at = officers ? f.period : month(f.period);
    const each = people && people >= 1000 ? (1000 * f.value) / people : undefined;
    return {
      question: officers
        ? `How many police officers does ${b.name} have?`
        : `How many people work in ${whose(b.name)} ${ask}?`,
      say: officers
        ? `**${count(f.value)}** full-time ${f.value === 1 ? "officer" : "officers"} in ${at}.`
        : `**${count(f.value)}** ${f.value === 1 ? "person" : "people"} worked in ${what} in ${at}.`,
      line: join(
        each && `That is ${number(each)} for every 1,000 residents.`,
        !officers && "The record counts everybody there, also in the office.",
      ),
      as_of: at,
      f,
      covers: officers ? "only full-time officers" : `everybody in ${what}, not only officers`,
      big: count(f.value),
      tells: `${officers ? (f.value === 1 ? "full-time officer" : "full-time officers") : `${f.value === 1 ? "person" : "people"} worked in ${what}`} in ${at}`,
    };
  },
});
/** What is said in place of the pay of one person. The number under it is how many work there. */
const unshown = (b: Book, question: string, category = ""): Said | undefined => {
  const { f: near, old } = counted(b, b.all(jobs + "employees", category));
  // Where no payroll is held at all, an old count still says why.
  const f = near ?? (b.all(jobs + "payroll", category).length ? undefined : old);
  if (!f?.value || (f.value > 1 && b.at(jobs + "payroll", f.period, category))) return;
  return {
    question,
    say: unsaid(f.value, f.period),
    as_of: month(f.period),
    f,
    covers: "how many people work there, and not their pay",
  };
};
/** A month of pay that nobody reported. */
const paidOut = (b: Book, question: string, f: Figure, old?: Figure): Said => ({
  ...unsure(b, question, `about ${rough(f.value)} in one month`, f, "services", old),
  as_of: month(f.period),
});
/** How many jobs a payroll is for. Some places reported what they paid out and not to how many people. The Census Bureau filled that in, and nobody counted it. */
const forJobs = (all: Figure) => (filledIn(all) ? "" : `, for ${many(all.value, "job")}`);
/** So few that a payroll could be what one person earns, when even the count is a guess. */
const HANDFUL = 5;
const pay: Topic = {
  id: "pay",
  record: "services",
  words:
    /\bhow much (?:do|does|did|are|is|can) (?:\w+ ){0,4}(?:teachers?|police(?: officers?)?|fire|nurses?|staff|principals?)(?: \w+){0,2} (?:make|makes|earn|earning)\b|\bpayroll\b|\b(?:pay|paid|salar\w*|wages?|earn|earns|make|makes)\b.*\b(?:teachers?|police|officers?|fire|nurses?|staff|principals?)\b|\b(?:teachers?|police(?: officers?)?|fire|nurses?|staff|principals?|city|county|school district|schools?)(?: s)?\b.*\b(?:pay|paid|salar\w*|wages?|earn|earning)\b/,
  not: /\b(?:property|tax\w*|spending|water|house|home|rent)\b/,
  with: "teacher teachers police officers fire nurses staff principals pay paid salary salaries wage wages earn earns earning make makes payroll starting average",
  next: ["staff", "class-size", "per-student"],
  tell(b) {
    const question = `What does ${b.name} pay the people who work for it?`;
    const without = unshown(b, question);
    if (without) return without;
    const { f, old, guess } = counted(b, b.all(jobs + "payroll"));
    const all = f && b.at(jobs + "employees", f.period);
    if (!f && guess?.value) return paidOut(b, question, guess, old);
    if (!f || !all?.value || (filledIn(all) && all.value < HANDFUL)) return;
    return {
      question,
      say: `**${money(f.value)}** in one month, ${month(f.period)}${forJobs(all)}.`,
      line: join(
        `The record adds up full-time and part-time jobs of every kind, so it can’t say what one ${b.kind === "school" ? "teacher earns" : "job pays"}.`,
        b.contradicted(f),
      ),
      as_of: month(f.period),
      f,
      covers: "all jobs together, in one month",
      big: money(f.value),
      tells: `in pay in ${month(f.period)}${forJobs(all)}`,
      lacks: "services",
    };
  },
};
/** What the police or the fire department pays out in a month, for everybody in it. */
const crewPay = (id: string, category: string, words: RegExp, ask: string, next: string[]): Topic => ({
  id,
  record: "services",
  words: new RegExp(
    `\\b(?:how much|what)\\b.*(?:${words.source}).*\\b(?:make|makes|earn|earns|paid|pay)\\b|(?:${words.source})(?: \\w+)? \\b(?:pay|salar(?:y|ies)|wages?)\\b|\\b(?:pays?|paid|salar(?:y|ies)|wages?) (?:(?:of|for|to|the|its|their) )*(?:${words.source})`,
  ),
  not: /\b(?:property|tax\w*|spending|chief|fines?|tickets?)\b/,
  with: "police officers officer sheriff deputies fire staff department starting average pay paid salary salaries wage wages earn earns make makes",
  next,
  tell(b) {
    const question = `What does ${b.name} pay its ${ask}?`;
    const without = unshown(b, question, category);
    if (without) return without;
    const { f, old, guess } = counted(b, b.all(jobs + "payroll", category));
    const all = f && b.at(jobs + "employees", f.period, category);
    if (!f && guess?.value) return paidOut(b, question, guess, old);
    if (!f?.value || !all?.value || (filledIn(all) && all.value < HANDFUL)) return;
    return {
      question,
      say: `**${money(f.value)}** in one month, ${month(f.period)}${forJobs(all)}.`,
      line: "The record adds up full-time and part-time jobs of every kind, so it can’t say what one job pays.",
      as_of: month(f.period),
      f,
      covers: `all jobs in its ${ask} together, in one month`,
      big: money(f.value),
      tells: `in pay in ${month(f.period)}${forJobs(all)}`,
    };
  },
});
const work = "about-jobs/";
const unemployment: Topic = {
  id: "unemployment",
  which: ["has more unemployment", "have the most unemployment", "have the least unemployment"],
  record: "about",
  words: /\bunemployment\b|\bjobs?\b|\beconomy\b/,
  with: "rate jobs job lose losing lost find economy work looking",
  subject: "unemployment",
  up: "county",
  next: ["biggest", "tax-bill", "income", "weekly-pay", "poverty"],
  tell(b) {
    const f = b.last(work + "unemployment_rate");
    if (!f) return;
    const all = b.forState(work + "unemployment_rate", f.period);
    const now = !b.asked && b.last(work + "monthly_unemployment_rate");
    return {
      question: `How many people are out of work in ${b.name}?`,
      say: `**${tenth(f.value)}** of people who have a job or are looking for one, on average, in ${f.period}.`,
      line: join(
        all && `For all of ${b.home!.place.name} it was ${tenth(all.value)}.`,
        now && now.period > f.period && `In ${month(now.period)} it was ${tenth(now.value)}.`,
      ),
      as_of: f.period,
      f,
      big: tenth(f.value),
      tells: `unemployment, on average, in ${f.period}`,
    };
  },
  over(b) {
    const list = b.all(work + "unemployment_rate");
    const [before, last] = [list.at(-2), list.at(-1)];
    if (!before || !last) return;
    const d = last.value - before.value;
    return {
      question: `Is unemployment going up or down in ${b.name}?`,
      // It is worked out from a survey, and a few tenths are within what the survey can miss by.
      word: Math.abs(d) < 0.3 ? "About the same." : d > 0 ? "Up." : "Down.",
      say: `**${tenth(last.value)}** in ${last.period}, and ${tenth(before.value)} in ${before.period}.`,
      line: list[0] !== before ? `In ${list[0].period} it was ${tenth(list[0].value)}.` : undefined,
      draw: years("people out of work", list, tenth),
      as_of: last.period,
      f: last,
      big: tenth(last.value),
      tells: `unemployment, on average, in ${last.period}`,
    };
  },
};
const weeklyPay: Topic = {
  id: "weekly-pay",
  record: "about",
  words:
    /\b(?:average|typical|weekly|what do|what does)\b.*\b(?:pay|wages?|salar\w*)\b|\bjobs? pay\b|\bwages?\b/,
  not: /\b(?:teachers?|police|city|staff|minimum|tax\w*|homeowners?|mayor|council|superintendent)\b/,
  with: "pay wage wages salary average weekly job jobs week",
  up: "county",
  read: { wa: "taxes-and-paychecks" },
  next: ["pay", "tax-bill", "income", "unemployment", "rent"],
  tell(b) {
    const f = b.last(work + "weekly_pay");
    if (!f) return;
    const first = b.all(work + "weekly_pay")[0];
    const all = b.forState(work + "weekly_pay", f.period);
    const worth = first !== f ? b.worth(first.period, f.period) : undefined;
    const real = worth ? (100 * (f.value - first.value * worth)) / (first.value * worth) : undefined;
    return {
      question: `What does a job in ${b.name} pay?`,
      say: `**${usd(f.value)}** a week, on average, in ${f.period}.`,
      line: join(
        all && `For all of ${b.home!.place.name} it was ${usd(all.value)}.`,
        real !== undefined &&
          `That is ${percent(Math.abs(real))} ${real > 0 ? "more" : "less"} than in ${first.period}, after inflation.`,
      ),
      cannot:
        "It counts the jobs that are there, wherever people live. A few very high salaries pull an average up.",
      as_of: f.period,
      f,
      big: usd(f.value),
      tells: `a week, the average job in ${f.period}`,
    };
  },
};

/* Voting */

const elections = "elections-run/";
const voted: Topic = {
  id: "voted",
  which: ["has higher turnout", "have the highest turnout", "have the lowest turnout"],
  record: "elections",
  words: /\b(?:turnout|voted|voters?|voting|votes?)\b/,
  not: /\b(?:registered|register|council|congress|senat\w*|bill|who|act|law|for|result|results|won|win)\b/,
  with: "vote voted voters voting turnout election elections november presidential people",
  subject: "turnout",
  up: "county",
  next: ["registered", "how-people-vote", "congress"],
  tell(b) {
    const f = b.last(elections + "voted");
    if (!f) return;
    const share = b.at(elections + "turnout", f.period);
    const all = b.forState(elections + "turnout", f.period);
    return {
      question: `How many people vote in ${b.name}?`,
      say: share
        ? `**${percent(share.value)}** of adult citizens voted in November ${f.period}.`
        : `**${count(f.value)}** people voted in November ${f.period}.`,
      line: join(
        share && `That is ${count(f.value)} people.`,
        share && all && `For all of ${b.home!.place.name} it was ${percent(all.value)}.`,
      ),
      as_of: "November " + f.period,
      f: share ?? f,
      big: share ? percent(share.value) : count(f.value),
      tells: share
        ? `of adult citizens voted in November ${f.period}`
        : `people voted in November ${f.period}`,
    };
  },
  over(b) {
    const list = b.all(elections + "voted");
    const [first, last] = [list[0], list.at(-1)!];
    if (list.length < 2 || !first.value) return;
    const d = (100 * (last.value - first.value)) / first.value;
    return {
      question: `Are more or fewer people voting in ${b.name}?`,
      word:
        Math.max(first.value, last.value) < ENOUGH || jumpIn(list.map((f) => f.value)) > 0
          ? undefined
          : wordOf(wayOfPeople(list.map((f) => f.value)), "More.", "Fewer."),
      say: `**${count(last.value)}** voted in ${last.period}, and ${count(first.value)} in ${first.period}.`,
      line: "These are elections for president.",
      cannot: "The number of people who live there changed too.",
      draw: years("people who voted", list, count),
      as_of: "November " + last.period,
      f: last,
      big: percent(Math.abs(d)),
      tells: `${d > 0 ? "more" : "fewer"} people voted in ${last.period} than in ${first.period}`,
    };
  },
};
const registered: Topic = {
  id: "registered",
  record: "elections",
  words: /\bregistered\b|\bvoter (?:rolls?|registration)\b/,
  not: /\bhow (?:do|can) (?:i|you)\b|\bam i\b|\bdeadline\b/,
  with: "registered voter voters vote registration roll rolls people",
  up: "county",
  next: ["voted", "how-people-vote", "congress"],
  tell(b) {
    const f = b.last(elections + "registered");
    if (!f) return;
    const active = b.at(elections + "registered_active", f.period);
    // More than live there is no sign of anything by itself, so the sentence stands with it and names who says so.
    const [more, report] = b.contradicted(f)?.split(" Source: ") ?? [];
    return {
      question: `How many people are registered to vote in ${b.name}?`,
      say: `**${count(f.value)}** in November ${f.period}.`,
      line: join(
        active && active.value < f.value && `${count(active.value)} of them were listed as active.`,
        more?.replace(/^That is/, "The whole list is"),
        "The local election office has today’s number.",
      ),
      ...(report && {
        source: {
          name: "U.S. Election Assistance Commission",
          url: report,
          page: publicBase + "/us/elections-run",
        },
      }),
      as_of: "November " + f.period,
      f,
      big: count(f.value),
      tells: `people were registered to vote in November ${f.period}`,
    };
  },
};
const byMail: Topic = {
  id: "how-people-vote",
  record: "elections",
  words:
    /\b(?:vot\w*|ballots?)\b.*\b(?:by mail|mail|early|in person|absentee)\b|\b(?:mail|absentee|early)\b.*\b(?:vot\w*|ballots?)\b|\bhow do people\b.*\bvote\b/,
  not: /\b(?:drop|return|where|when|deadline|request|get my|track)\b/,
  with: "vote voted voting voters mail ballot ballots early person absentee people",
  up: "county",
  next: ["voted", "registered", "congress"],
  tell(b) {
    const year = b.last(elections + "voted")?.period ?? "2024";
    const ways = (
      [
        ["By mail", "by mail"],
        ["In person before election day", "early, in person"],
        ["In person on election day", "in person on election day"],
      ] as const
    )
      .flatMap(([c, says]) => {
        const f = b.at(elections + "voted_by_share", year, c);
        return f ? [{ says, f }] : [];
      })
      .sort((a, b) => b.f.value - a.f.value);
    if (!ways[0]) return;
    return {
      question: `How do people vote in ${b.name}?`,
      say: `${ways[0].f.value > 50 ? `Mostly ${ways[0].says}` : `The largest part voted ${ways[0].says}`}: **${percent(ways[0].f.value)}** in November ${year}.`,
      line:
        ways.length > 1
          ? ways
              .slice(1)
              .map((w) => `${percent(w.f.value)} voted ${w.says}`)
              .join(", and ") + "."
          : undefined,
      draw: {
        as: "parts",
        what: "How people voted",
        rows: ways.map((w) => ({ name: cap(w.says), value: w.f.value, says: percent(w.f.value) })),
      },
      as_of: "November " + year,
      f: ways[0].f,
      covers: `only voting ${ways[0].says}`,
      big: percent(ways[0].f.value),
      tells: `voted ${ways[0].says} in November ${year}`,
    };
  },
};
/** Who speaks for it in Congress, from the sentence on the place's page. */
const congress: Topic = {
  id: "congress",
  record: "officials",
  words: /\bcongress\w*\b|\brepresentatives?\b|\bsenators?\b|\bwho represents\b|\bhouse of representatives\b/,
  with: "congress congressman congresswoman congressperson representative representatives senator senators represents represent member members district name",
  next: ["voted", "federal-money", "people"],
  tell(b) {
    const f = b.fact("congress");
    if (!f) return;
    // From January 3, 2027 until we have its members. See site/src/country/seats.ts.
    if (f.say.includes(NEW)) {
      const [where, ...rest] = f.say.split(NEW).map((x) => x.trim());
      const senators = rest.join(" ");
      const both = b.kind === "state" && / senators are /.test(senators);
      return {
        question: `Who represents ${b.name} in Congress?`,
        say: both ? senators : `We don’t have the names yet. ${NEW.replace(", and we don't have its members yet", "")}`,
        line: join(
          both && NEW,
          where.replace(/ is in one U\.S\. House district: the (\w+)\./, " is in the $1 U.S. House district."),
          !both && senators,
          "The official lists are at house.gov and senate.gov.",
        ),
        covers: "where it is, and not who holds the seat",
      };
    }
    // The date stands in front, or with the senators when a place has several districts.
    const date = f.say.match(/As of ([A-Z][a-z]+ \d+, \d{4}), /)?.[1];
    const plain = f.say
      .replace(/^As of [A-Z][a-z]+ \d+, \d{4}, /, "")
      .replace(/\. As of [A-Z][a-z]+ \d+, \d{4}, /g, ". ");
    const [first, ...more] = sentences(plain);
    // "Who are the senators from Arizona" wants the two names, and not how many seats there are.
    const senators = b.kind === "state" && more.find((x) => /senators? (?:is|are) /.test(x));
    if (senators)
      return {
        question: `Who represents ${b.name} in Congress?`,
        say: cap(senators),
        line: join(cap(first), ...more.filter((x) => x !== senators)),
        as_of: date,
      };
    const one =
      /^(.+?) (?:represents all of|speaks for) /.exec(first)?.[1] ??
      /district: the [^(]*\(([^)]+)\)/.exec(first)?.[1];
    const [, split, parts] = /^(.* is split between \d+ U\.S\. House districts): (.*)$/.exec(first) ?? [];
    return {
      question: `Who represents ${b.name} in Congress?`,
      // "Robert F. Onder, Jr." has its period already.
      ...(one && one !== "empty seat" && { word: one.replace(/\.$/, "") + "." }),
      // Their name is the word, so the sentence doesn't say it again.
      say: cap(
        split
          ? split.replace(/(\d+) U\.S\. House/, "**$1** House") + "."
          : first
              .replace(
                / is in one U\.S\. House district: the (\w+) \([^)]*\)\./,
                " is in the **$1** U.S. House district.",
              )
              .replace(/^.+? represents (all of .+? in the U\.S\. House\.)$/, "They represent $1")
              .replace(/^.+? speaks for /, "They speak for "),
      ),
      line: join(parts && cap(parts), ...more),
      as_of: date,
    };
  },
};

/* Water */

const drink = "results-drinking-water/";
/** The EPA lists violations, and one rule can be broken many times: all 29 of Clarendon, Arkansas are for one operator without a certificate. */
const broken = (n: number) => (n === 1 ? "violation of a health rule" : "violations of health rules");
/** Only the EPA's map gives this place a system, and a neighbor's area can reach into a city. So what the system did is
 *  said about the system, and only where the record has it: in large places that are mostly in its area. */
function mayServe(b: Book) {
  const [first, ...more] = [...b.rows.figures.keys()]
    .filter((k) => k.startsWith(drink + "may_serve|"))
    .map((k) => b.last(drink + "may_serve", k.split("|")[1])!)
    .sort((x, y) => y.value - x.value);
  if (!first) return;
  const at = (f: Figure) => `**${f.category.replace(/ \(\w+\)$/, "")}**`;
  const [broke, still, missed] = ["violations", "open", "missed"].map((m) =>
    [first, ...more].map((f) => b.last(`${drink}may_serve_${m}`, f.category)).find(Boolean),
  );
  const tests =
    missed && `${many(missed.value, "test")} ${missed.value === 1 ? "wasn’t" : "weren’t"} ${AS_REQUIRED}`;
  return {
    question: `Has ${whose(b.name)} drinking water broken health rules?`,
    say: `The records can’t say if it is safe today, or for sure which water system serves ${b.name}. ${LEAD}`,
    report: REPORT,
    line: join(
      broke
        ? `On the EPA’s map, most of it is in the area of a water system called ${at({ ...first, category: broke.category })}.`
        : more.length
          ? `The EPA’s record points to water systems called ${[first, ...more]
              .map(at)
              .join(", ")
              .replace(/, ([^,]+)$/, " and $1")}, and doesn’t settle which one it is.`
          : `On the EPA’s map, it is in the area of a water system called ${at(first)}. Nothing else in its files says that.`,
      broke &&
        (broke.value
          ? `The EPA lists ${count(broke.value)} ${broken(broke.value)} there in five years${still ? (still.value ? `, and ${still.value === broke.value ? (broke.value === 1 ? "it is" : "all are") : count(still.value) + (still.value === 1 ? " is" : " are")} still open` : ", and none is still open") : ""}.${missed?.value ? ` Besides, ${tests}.` : ""}`
          : missed?.value
            ? `The EPA lists no broken health rule there in five years. ${cap(tests!)}. ${missing}`
            : "The EPA lists no broken health rule and no missed test there in five years."),
      "Your water bill says which system you have.",
    ),
    as_of: "October 2021 to September 2026",
    f: broke ?? first,
  };
}
const water: Topic = {
  id: "water",
  record: "results",
  words: /\bwater\b|\blead (?:pipes?|service lines?)\b/,
  not: /\b(?:spending|budget|bills?|rates?|waterfront|water park|flood\w*|shut ?off|department|sewer\w*)\b/,
  with: "pipe pipes service line lines drinking tap water safe drink clean quality violation violations broke broken break health rules rule lead tested test tests testing contaminated bad pfas",
  read: { us: "is-my-water-safe" },
  next: ["water-spending", "crime", "people"],
  // The record covers one stretch of five years. "Has it broken a rule since 2020?" has the same answer.
  over: (b) => water.tell(b),
  tell(b) {
    if (["state", "county", "country", "tribe"].includes(b.kind)) {
      const at = (m: string) => b.last(drink + m);
      const [all, broke, still, unsure] = [
        "systems",
        "systems_violating",
        "systems_open",
        "systems_unsure",
      ].map(at);
      if (!all || !broke) return;
      return {
        question:
          b.kind === "tribe"
            ? `Have the water systems of ${b.name} broken health rules?`
            : `Has drinking water in ${b.name} broken health rules?`,
        say: `${
          all.value === 1
            ? `Its **one** water system ${broke.value ? "broke a health rule" : "isn’t listed with a broken health rule"} in five years.`
            : broke.value
            ? `**${count(broke.value)}** of its ${count(all.value)} water systems broke a health rule in five years.`
            : `None of its **${count(all.value)}** water systems is listed with a broken health rule in five years.`
        } The records can’t say if it is safe today. ${LEAD}`,
        report: REPORT,
        line: join(
          !!still?.value && (all.value === 1 ? "One is still open." : `At ${count(still.value)}, one is still open.`),
          !!unsure?.value &&
            (all.value === 1
              ? "It didn’t do or report a test as required."
              : `Another ${count(unsure.value)} didn’t do or report a test as required.`),
          b.kind !== "tribe"
            ? "Ask about a town for its own system."
            : b.id === "tribes/navajo-nation"
              ? "The Navajo Nation watches over most of them itself, and the EPA over the rest."
              : `The EPA itself watches over ${all.value === 1 ? "it" : "them"}, and not a state.`,
        ),
        as_of: "October 2021 to September 2026",
        f: broke,
        big: count(broke.value),
        tells:
          all.value === 1
            ? broke.value
              ? "water system, and it broke a health rule in five years"
              : "broken health rules listed for its one water system in five years"
            : `of ${count(all.value)} water systems broke a health rule in five years`,
      };
    }
    const fact = b.fact("water");
    const names = [...b.rows.figures.keys()]
      .filter((k) => k.startsWith(drink + "health_violations|"))
      .map((k) => k.split("|")[1]);
    if (!names.length) return mayServe(b);
    const sum = (m: string) => names.reduce((n, name) => n + (b.last(drink + m, name)?.value ?? 0), 0);
    const [n, still, missed] = [sum("health_violations"), sum("still_open"), sum("missed_tests")];
    const several = names.length > 1;
    const wrong = !several && fact?.say.match(/What was wrong: .*?\.(?= [A-Z]|$)/)?.[0];
    // Which test it was, when, and how the EPA lists it. Without that, one late test made people afraid of their water.
    const late = missed ? lateTests(b.id, b.last(drink + "missed_tests", names[0])?.period ?? "") : undefined;
    const tests = `${many(missed, "test")} ${missed === 1 ? "wasn’t" : "weren’t"} ${AS_REQUIRED}`;
    const others = sum("other_violations");
    const kinds = [...b.rows.figures.keys()]
      .filter((k) => k.startsWith(drink + "other_violations|") && !names.includes(k.split("|")[1]))
      .map((k) => b.last(drink + "other_violations", k.split("|")[1])!)
      .filter((f) => f?.value)
      .sort((x, y) => y.value - x.value)
      .map(
        (f) =>
          f.category[0].toLowerCase() +
          f.category.slice(1) +
          (others > f.value ? ` (${count(f.value)})` : ""),
      );
    return {
      question: `Has ${whose(b.name)} drinking water broken health rules?`,
      // People ask if it is safe. What the tests found comes first, and then that no record can say today.
      say: `${
        n
          ? `**${count(n)}** ${broken(n)} in five years${still ? `, and ${still === n ? (n === 1 ? "it is" : "all are") : count(still) + (still === 1 ? " is" : " are")} still open` : ""}.`
          : missed
            ? `**No broken health rule** in five years. ${late?.first ?? `${cap(tests)}.`}`
            : "**No broken health rule** and no missed test in five years."
      } The records can’t say if it is safe today. ${LEAD}`,
      report: REPORT,
      line: join(
        wrong,
        n > 0 && missed > 0 && (late?.first ?? `Besides, ${tests}.`),
        missed > 0 && (late?.more ?? missing),
        !!others &&
          `The EPA also lists ${many(others, "violation")} of ${kinds.length === 1 ? "another kind" : "other kinds"}: ${kinds.join("; ")}.`,
        several
          ? `That is all ${count(names.length)} systems that serve the ${noun(b)}. The name on a water bill says which one is whose.`
          : `The EPA lists this for the system that serves ${b.name}. Your water bill says which system you have.`,
      ),
      as_of: "October 2021 to September 2026",
      f: b.last(drink + "health_violations", names[0]),
      big: n ? count(n) : missed ? count(missed) : "None",
      tells: n
        ? `${broken(n)} in five years`
        : missed
          ? `${missed === 1 ? "test" : "tests"} not ${AS_REQUIRED} in five years`
          : "violations of health rules in five years",
    };
  },
};

/* Schools */

const perStudent: Topic = {
  id: "per-student",
  which: ["spends more on each student", "spend the most on each student", "spend the least on each student"],
  record: "spending",
  words:
    /\bper student\b|\b(?:schools?|school district|students?)\b.*\b(?:spending|budgets?|money|fund\w*)\b|\b(?:spending|fund\w*|budgets?|money)\b.*\b(?:schools?|school district|students?)\b/,
  not: /\b(?:who|where)\b.*\b(?:spending|money|funding)\b.*\b(?:comes?|from|schools?)\b|\bteachers?\b|\bdebt\b/,
  with: "student students school schools district spending funding funded fund money budget education educating operating",
  subject: "per-student",
  up: "schools",
  read: { us: "who-pays-for-schools", wa: "school-spending-per-student" },
  next: ["school-money", "class-size", "students"],
  tell(b) {
    const m = "spending-schools/current";
    const local = b.isLocal(m);
    const list = b.all(m).filter((f) => f.period >= "2018-19" || b.asked);
    const question = `How much ${isDistrict(b) ? `does ${b.name} spend` : `do ${whose(b.name)} schools spend`} on each student?`;
    const asked = b.asked && list.findLast((f) => inYear(f, b.asked!));
    const f = asked ?? list.at(-1);
    if (!f) return;
    if (b.asked && !asked) b.missed = true;
    if (filledIn(f)) return { ...estimate(b, question, `about ${rough(f.value)}`, f), per: "student" };
    const all = b.forState(m, f.period);
    return {
      question,
      say: `**${usd(f.value)}** ${when(f)}.`,
      line: join(
        all && !local && `For all of ${b.home!.place.name} it was ${usd(all.value)}.`,
        "That is day-to-day spending. Buildings and debt are left out.",
      ),
      as_of: bare(when(f)),
      f,
      per: "student",
      shown: f.value,
      big: usd(f.value),
      tells: `spent on each student ${when(f)}`,
    };
  },
  over(b) {
    const question = `${isDistrict(b) ? `Is ${b.name}` : `Are ${whose(b.name)} schools`} spending more or less on each student?`;
    const every = b.all("spending-schools/current");
    if (every.length && filledIn(every.at(-1)!)) return noChange(question, every.at(-1)!);
    // The first year that is counted as today. See counted.ts.
    const list = reported(every).filter((f) => f.period >= b.since("spending-schools/current").from);
    const t = trend(b, { list, what: "spending for each student", says: usd, usd: true });
    if (!t) return;
    const real = t.real ?? t.change;
    const way = wayOfMoney(b, t);
    return {
      question,
      word: wordOf(way, "More.", "Less."),
      say: `**${percent(Math.abs(real))}** ${real > 0 ? "more" : "less"} than in ${t.first.period}, with inflation taken out.`,
      line: join(
        !way && leapt,
        inSame(t, usd) || `${usd(t.last.value)} ${when(t.last)}, and ${usd(t.first.value)} ${when(t.first)}.`,
      ),
      draw: t.draw,
      as_of: bare(when(t.last)),
      f: t.last,
      per: "student",
      shown: t.last.value,
      big: percent(Math.abs(real)),
      tells: `${real > 0 ? "more" : "less"} for each student than in ${t.first.period}, after inflation`,
    };
  },
};
/** The children who were there in fall, as the national count has them. */
const enrolled = "services-schools/students";
/** What Washington pays for: an average over the school year, where two half-time students are one. It is no count of children, so
    it stands in only where there is none, and under its own name. */
const averaged = "wa/spending-schools/school_enrollment_k12";
function pupils(b: Book, asked = b.asked): { list: Figure[]; average?: true } {
  const whole = (measure: string) => b.all(measure).filter((f) => f.status !== "partial");
  const [heads, average] = [whole(enrolled), whole(averaged)];
  const lacks = (list: Figure[]) => !!asked && !list.some((f) => inYear(f, asked));
  return average.length && (!heads.length || (lacks(heads) && !lacks(average)))
    ? { list: average, average: true }
    : { list: heads };
}
const notHeads =
  "That is Washington’s average for the school year, and two half-time students count as one. So there are usually more children.";
const students: Topic = {
  id: "students",
  which: [
    "gained more students",
    "gained the largest share of students",
    "lost the largest share of students",
  ],
  record: "services",
  words:
    /\benrollment\b|\benrolled\b|\bhow many students\b|\bnumber of students\b|\b(?:losing|lost|lose|fewer|gain\w*|more) students\b|\b(?:schools?|school district)\b.*\b(?:grow\w*|shrink\w*|losing)\b|\bstudents (?:are|go|attend)\b/,
  not: /\b(?:teachers?|poverty|college|graduat\w*|spending|better|scores?|math|reading)\b/,
  with: "student students enrollment enrolled attend attending go school schools district number losing lost gaining growing shrinking have",
  subject: "students",
  up: "schools",
  read: { us: "fewer-students", wa: "fewer-students-more-spending" },
  next: ["class-size", "per-student", "school-money"],
  tell(b) {
    const { list, average } = pupils(b);
    const f = b.pick(list);
    if (!f) return;
    if (average)
      return {
        question: `How many students ${isDistrict(b) ? `does ${b.name} have` : `go to school in ${b.name}`}?`,
        say: `The equivalent of **${count(f.value)}** full-time students, ${when(f)}.`,
        line: notHeads,
        as_of: bare(when(f)),
        f,
        covers: "as full-time students, on average over the school year",
        big: count(f.value),
        tells: `full-time students, on average ${when(f)}`,
      };
    const schools = b.at("services-schools/schools", f.period)?.value;
    return {
      question: `How many students ${isDistrict(b) ? `does ${b.name} have` : `go to school in ${b.name}`}?`,
      say: `**${count(f.value)}** in fall ${f.period.slice(0, 4)}${schools ? `, in ${many(schools, "public school")}` : ""}.`,
      // How the few schools that a county runs itself have changed says nothing about the county.
      line: b.few ? undefined : students.over!(b)?.say.replaceAll("**", ""),
      as_of: "fall " + f.period.slice(0, 4),
      f,
      big: count(f.value),
      tells: `students in fall ${f.period.slice(0, 4)}`,
    };
  },
  over(b) {
    // California counted many charter schools with their districts in 2015 and apart from them by 2020.
    const { list: all, average } = pupils(b, undefined);
    const list = all.filter((f) => f.period >= (b.since(enrolled).from || (b.place.state === "ca" ? "2020-21" : "2015-16")));
    const t = trend(b, { list, what: average ? "full-time students, on average" : "students", says: count });
    if (!t) return;
    const [now, then] = average
      ? [when(t.last), t.first.period]
      : ["in fall " + t.last.period.slice(0, 4), t.first.period.slice(0, 4)];
    const who = average ? "full-time students" : "students";
    const same = Math.abs(t.change) < 1;
    if (Math.abs(t.change) > 50)
      return {
        question: `${isDistrict(b) ? `Is ${b.name}` : `Are ${whose(b.name)} schools`} gaining or losing students?`,
        say: `**${count(t.last.value)}** ${who} ${now}, and ${count(t.first.value)} in ${then}.`,
        line: join("A change this big can also come from a merger, an online school or a new way of counting.", average && notHeads),
        draw: { ...t.draw, rows: t.draw.rows.map((r) => ({ ...r, name: r.name.slice(0, 4) })) },
        as_of: bare(now),
        f: t.last,
        big: count(t.last.value),
        tells: `${who} ${now}`,
      };
    return {
      question: `${isDistrict(b) ? `Is ${b.name}` : `Are ${whose(b.name)} schools`} gaining or losing students?`,
      word:
        Math.max(t.first.value, t.last.value) < ENOUGH
          ? undefined
          : wordOf(wayOfPeople(t.list.map((f) => f.value)), "Gaining.", "Losing."),
      say: same
        ? `**${count(t.last.value)}** ${who} ${now}, about as many as in ${then}.`
        : `**${percent(Math.abs(t.change))}** ${t.change > 0 ? "more" : "fewer"} ${who} ${now} than in ${then}.`,
      line: join(
        !same && `${count(t.last.value)} ${who}, and ${count(t.first.value)} then.`,
        wayOfPeople(t.list.map((f) => f.value)) === "mixed" &&
          t.list.length > 2 &&
          `Between them: ${listOf_(t.list.slice(1, -1).map((f) => `${count(f.value)} in ${f.period.slice(0, 4)}`))}.`,
        average && notHeads,
      ),
      draw: { ...t.draw, rows: t.draw.rows.map((r) => ({ ...r, name: r.name.slice(0, 4) })) },
      as_of: bare(now),
      f: t.last,
      big: percent(Math.abs(t.change)),
      tells: `${t.change > 0 ? "more" : "fewer"} ${who} ${now} than in ${then}`,
    };
  },
};
const schoolCount: Topic = {
  id: "schools",
  record: "services",
  words: /\b(?:how many|number of|count of) (?:public )?schools\b|\bschools (?:are|does|do)\b.*\bhave\b/,
  not: /\b(?:spending|private|charter|students|teachers?|closed|closing|better|best)\b/,
  with: "school schools public number count total many open are there have has district run runs city county",
  up: "schools",
  next: ["students", "class-size", "per-student"],
  tell(b) {
    const f = b.last("services-schools/schools");
    if (!f) return;
    const pupils = b.at(enrolled, f.period);
    const was = b.all("services-schools/schools").find((x) => x.period >= (b.since("services-schools/schools").from || "2015-16"))!;
    return {
      question: `How many public schools are there in ${b.name}?`,
      say: `**${count(f.value)}** in fall ${f.period.slice(0, 4)}.`,
      line: join(
        pupils && `They had ${count(pupils.value)} students.`,
        was.period !== f.period && `In fall ${was.period.slice(0, 4)} there were ${count(was.value)}.`,
      ),
      as_of: "fall " + f.period.slice(0, 4),
      f,
      covers: "only public schools that were open",
      big: count(f.value),
      tells: `public schools in fall ${f.period.slice(0, 4)}`,
    };
  },
};
const classSize: Topic = {
  id: "class-size",
  which: [
    "has more students for each teacher",
    "have the most students for each teacher",
    "have the fewest students for each teacher",
  ],
  record: "services",
  words:
    /\bclass(?:es|room|rooms)? ?sizes?\b|\bstudents\b.*\b(?:per|for each|for every|each|a|for|to a|to each) (?:teacher|class|classroom)\b|\bstudent teacher ratio\b|\bteachers?\b|\bcrowded\b/,
  not: /\brent\b|\b(?:pay|paid|salar\w*|earn|make|makes|wages?|strike|union|quit\w*)\b/,
  with: "student students teacher teachers class classes classroom classrooms size sizes ratio crowded each every for have",
  subject: "class-size",
  up: "schools",
  next: ["students", "per-student", "pay"],
  tell(b) {
    const m = "services-schools/";
    const f = b.last(m + "students_per_teacher");
    if (!f) return;
    const all = b.forState(m + "students_per_teacher", f.period);
    const teachers = b.at(m + "teachers", f.period);
    return {
      question: `How many students are there for each teacher in ${b.name}?`,
      say: `**${count(f.value)}** for each full-time teaching job, in fall ${f.period.slice(0, 4)}.`,
      line: join(
        all && `For all of ${b.home!.place.name} it was ${count(all.value)}.`,
        teachers && `There were ${count(teachers.value)} of these jobs.`,
        "Two teachers who each work half time count as one.",
      ),
      cannot:
        "It isn’t the size of a class. Some teachers work with small groups or have no class of their own.",
      as_of: "fall " + f.period.slice(0, 4),
      f,
      big: count(f.value),
      tells: "students for each full-time teaching job",
    };
  },
};
const teachers: Topic = {
  id: "teachers",
  record: "services",
  words: /\b(?:how many|number of) (?:\w+ )?teachers\b|\bteacher count\b/,
  not: /\b(?:students per|per teacher|for each teacher|ratio|pay|paid|credential\w*|certified)\b/,
  with: "teachers teacher number count have has work works working school schools employ employs district",
  up: "schools",
  next: ["class-size", "students", "per-student"],
  tell(b) {
    const f = b.last("wa/spending-schools/school_staff", "Teachers") ?? b.last("services-schools/teachers");
    if (!f || f.value < 1) return;
    const local = f.measure.startsWith("wa/");
    const when_ = local ? when(f) : `in fall ${f.period.slice(0, 4)}`;
    return {
      question: `How many teachers work in ${b.name}?`,
      say: `**${count(f.value)}** full-time jobs, ${when_}.`,
      line: "Two people who each work half time count as one.",
      as_of: bare(when_),
      f,
      covers: "only teachers, counted as full-time jobs",
      big: count(f.value),
      tells: `full-time teaching jobs ${when_}`,
    };
  },
};
const schoolMoney: Topic = {
  id: "school-money",
  which: [
    "gets more of its school money from the state",
    "get the largest share of their school money from the state",
    "get the smallest share of their school money from the state",
  ],
  record: "spending",
  words:
    /\bwho (?:pays|spending)\b.*\b(?:schools?|school district)\b|\b(?:schools?|school district|students)\b.*\bmoney\b.*\bcomes?\b|\bwhere\b.*\b(?:schools?|school district)\b.*\b(?:money|funding)\b|\bwhere\b.*\b(?:money|funding)\b.*\b(?:schools?|school district)\b.*\bcomes?\b|\bstate (?:aid|share|funding)\b|\bschool funding\b/,
  with: "who pays pay school schools district money funding fund funded comes come from state aid share sources source",
  subject: "state-share",
  up: "schools",
  read: { us: "who-pays-for-schools" },
  next: ["per-student", "students", "class-size"],
  tell(b) {
    const m = "spending-schools/";
    const y = b.last(m + "state")?.period;
    const got = (["state", "local", "federal"] as const).flatMap((k) => {
      const f = y && b.at(m + k, y);
      return f ? [{ k, f }] : [];
    });
    const all = got.reduce((n, g) => n + g.f.value, 0);
    if (!y || !all || got.length < 3) return;
    const who = {
      state: "the state",
      local: "local taxes and fees",
      federal: "the federal government",
    };
    const label = { state: "The state", local: "Local taxes and fees", federal: "The federal government" };
    const [top, ...rest] = got.sort((a, b) => b.f.value - a.f.value);
    const paid = Object.fromEntries(got.map((g) => [g.k, g.f.value])) as { state: number; local: number; federal: number };
    const part = schoolCents(paid);
    const share = ({ k, f }: (typeof got)[number]) => (part[k] || !f.value ? `${part[k]}%` : "less than 1%");
    // The Bureau's own count of the tax, also in Washington, where another office counts it for another year.
    const tax = b.at(money_ + "revenue", `FY20${y.slice(5)}`, "Property tax", b.rows);
    const mostly = b.kind === "school" && mostlyPropertyTax(tax && !filledIn(tax) ? tax.value : undefined, paid.local);
    const question = `Who pays for the schools in ${b.name}?`;
    const filled = got.find((g) => filledIn(g.f));
    if (filled)
      return estimate(b, question, `about ${Math.round((20 * top.f.value) / all) * 5}% from ${who[top.k]}`, filled.f);
    return {
      question,
      say: `${2 * top.f.value > all ? "Mostly" : "The largest part comes from"} ${who[top.k]}: **${share(top)}** in ${y}.`,
      line: join(
        rest.map((r) => `${share(r)} came from ${who[r.k]}`).join(", and ") + ".",
        `That is ${money(all)} in all.`,
        mostly && "The local part was mostly property tax.",
      ),
      draw: {
        as: "parts",
        what: "Where the schools’ money came from",
        rows: got.map((g) => ({ name: label[g.k], value: g.f.value, says: share(g) })),
      },
      as_of: y,
      f: top.f,
      covers: `only what came from ${top.k === "local" ? "local taxes and fees" : who[top.k]}, the largest part`,
      big: share(top),
      tells: `of the schools’ money came from ${top.k === "local" ? "local taxes and fees" : who[top.k]}`,
    };
  },
};
/** Reading and math. A state has a score on the national test. In Washington each district has the share that met the state's standard. */
const test = (id: string, measure: string, local: string, subject: string, words: RegExp): Topic => ({
  id,
  record: "results",
  words,
  with: "behind test tests testing score scores student students school schools good well do doing better worse improving learn learning getting standard standardized results",
  subject: measure,
  up: "schools",
  read: { us: "are-students-doing-better", wa: "are-students-doing-better" },
  next: [id === "reading" ? "math" : "reading", "graduation", "per-student"],
  tell(b) {
    const own = b.all(local);
    if (own.length) {
      const from = own.filter((f) => f.period >= b.since(local).from);
      const f = b.pick(own)!;
      const [first, last] = [from[0], from.at(-1)!];
      return {
        question: `How many students in ${b.name} meet the state’s standard in ${subject}?`,
        say: `**${percent(f.value)}** ${when(f)}.`,
        line:
          f === last && first !== last
            ? `It was ${percent(first.value)} in ${first.period}. Tests before that can’t stand beside these.`
            : undefined,
        cannot: "Only students who took the test are counted.",
        ...(f === last &&
          from.length > 1 && { draw: years(`Students who met the standard in ${subject}`, from, percent) }),
        as_of: f.period,
        f,
        big: percent(f.value),
        tells: `of students met the state’s standard in ${subject}, ${when(f)}`,
      };
    }
    const m = "results-schools/" + measure;
    const list = b.all(m).filter((f) => f.period >= "2003");
    const last = b.pick(list);
    if (!last) return;
    const us = b.at(m, last.period, "", b.country);
    const then = list.find((f) => f.period >= "2015") ?? list[0];
    const margin = b.at(m + "_margin", last.period)?.value ?? 2;
    const d = last.value - then.value;
    const grade = measure.endsWith("8") ? "Eighth" : "Fourth";
    return {
      question: `Are students in ${b.name} doing better in ${subject}?`,
      word: Math.abs(d) <= margin * 1.4 ? "About the same." : d > 0 ? "Better." : "Worse.",
      say: `${grade} graders scored **${count(last.value)}** in ${last.period}, and ${count(then.value)} in ${then.period}.`,
      line: join(
        us && b.kind === "state" && `The country’s average was ${count(us.value)}.`,
        "The scale ends at 500.",
      ),
      cannot: "It is a test that a sample of students takes. No district or school gets a score from it.",
      draw: years(`${grade}-grade ${subject} score`, list, count),
      as_of: last.period,
      f: last,
      covers: `only ${grade.toLowerCase()} graders`,
      big: count(last.value),
      tells: `the ${grade.toLowerCase()}-grade ${subject} score in ${last.period}`,
    };
  },
  over: (b) => (b.kind === "state" || b.kind === "country" ? topicOf.get(id)!.tell(b) : undefined),
});
const graduation: Topic = {
  id: "graduation",
  which: [
    "has a higher graduation rate",
    "have the highest graduation rates",
    "have the lowest graduation rates",
  ],
  record: "results",
  words: /\bgraduat\w*|\bfinish(?:ing)? high school\b|\bdrop ?outs?\b/,
  not: /\b(?:college|university|bachelors?|degrees?)\b/,
  with: "graduate graduates graduated graduating graduation rate student students high school schools finish finishing dropout dropouts drop senior seniors",
  subject: "graduation",
  up: "schools",
  read: { wa: "are-students-doing-better" },
  next: ["reading", "math", "per-student"],
  tell(b) {
    const wa = b.all("wa/results-schools/student_graduation");
    const local = wa.length ? wa : b.all("tx/results/graduation");
    const list = local.length ? local : b.kind === "state" ? b.all("results-schools/graduation") : [];
    const f = b.pick(list);
    if (!f) return;
    const first = list[0];
    const of = (x: Figure) => `the class of ${+x.period.slice(0, 4) + 1}`;
    return {
      question: `How many students in ${b.name} finish high school?`,
      say: `**${percent(f.value)}** graduated in four years, in ${of(f)}.`,
      line: join(first !== f && `It was ${percent(first.value)} in ${of(first)}.`),
      cannot: wa.length
        ? "The rules for a diploma changed for some of these classes."
        : "Each state sets its own rules for a diploma.",
      ...(list.length > 2 && { draw: years("Students who graduated in four years", list, percent) }),
      as_of: of(f).replace("the ", ""),
      f,
      big: percent(f.value),
      tells: "of high school students graduated in four years",
    };
  },
};

/* Everything else */

const districts: Topic = {
  id: "governments",
  record: "about",
  words:
    /\b(?:public )?bodies (?:that )?(?:tax|serve)\b|\bhow many (?:local )?(?:governments|taxing (?:districts|bodies)|special districts|districts|public bodies|cities|towns)\b|\bspecial districts?\b|\bwho taxes\b/,
  with: "governments taxing districts bodies special public cities towns local tax serve",
  up: "county",
  read: { us: "special-districts-where-i-live" },
  next: ["tax-bill", "property-tax", "spending"],
  tell(b) {
    const m = b.kind === "state" ? "about-governments/listed" : "about-governments/in_county";
    const kinds = [...b.rows.figures]
      .filter(([k]) => k.startsWith(m + "|") && !k.endsWith("|"))
      .map(([k, l]) => ({ c: k.split("|")[1].toLowerCase(), value: l.at(-1)!.value }))
      .filter((k) => k.value > 0);
    const all = b.last(m);
    if (!all) return;
    return {
      question: `How many public bodies tax or serve people in ${b.name}?`,
      say: `**${count(all.value)}** on the Census Bureau’s list of June ${all.period.slice(0, 4)}.`,
      line: kinds.length
        ? `That is ${kinds
            .map((k) => `${count(k.value)} ${k.c}`)
            .join(", ")
            .replace(/, ([^,]*)$/, " and $1")}.`
        : undefined,
      as_of: "June " + all.period.slice(0, 4),
      f: all,
      big: count(all.value),
      tells: "public bodies tax or serve people there",
    };
  },
};
const federal: Topic = {
  id: "federal-money",
  record: "about",
  words: /\bfederal (?:money|funding|grants?|aid|dollars|spending)\b|\b(?:social security|grants?)\b/,
  not: /\b(?:schools?|students?)\b/,
  with: "federal money funding grant grants aid dollars get receive receives social security spending",
  up: "county",
  next: ["spending", "congress", "income", "poverty"],
  tell(b) {
    const m = "about-federal-money/money";
    const kinds = [...b.rows.figures]
      .filter(([k]) => k.startsWith(m + "|"))
      .flatMap(([, l]) => l.filter((x) => x.period === "FY2025" && x.value > 0))
      .sort((a, b) => b.value - a.value);
    const all = kinds.reduce((n, k) => n + k.value, 0);
    if (!all) return;
    const each = b.at(folk, "2025", "", b.rows)?.value;
    const [top] = kinds;
    return {
      question: `How much federal money comes to ${b.name}?`,
      say: `**${money(all)}** in the year ending September 2025.`,
      line: join(
        each && `That is ${usd(all / each)} for each resident.`,
        `Most of it was ${/^Social/.test(top.category) ? top.category : top.category[0].toLowerCase() + top.category.slice(1)}: ${money(top.value)}.`,
      ),
      cannot:
        "It is what the records place there. Some money is written down where an office is, and spent elsewhere.",
      draw: {
        as: "parts",
        what: "Federal money recorded there",
        rows: kinds.slice(0, 6).map((k) => ({ name: k.category, value: k.value, says: money(k.value) })),
      },
      as_of: "the year ending September 2025",
      f: top,
      covers: `only ${top.category}, the largest part`,
      big: money(all),
      tells: "in federal money recorded there in a year",
    };
  },
};
const homeless: Topic = {
  id: "homeless",
  record: "results",
  words: /\b(?:homeless\w*|unsheltered|unhoused)\b/,
  not: /\bspending\b/,
  with: "homeless homelessness people unsheltered unhoused count counted street sleeping",
  up: "county",
  read: { wa: "homelessness-spending" },
  next: ["health", "biggest", "rent", "poverty", "income"],
  tell(b) {
    const list = b.all("wa/results-homelessness/homeless_pit");
    const f = b.pick(list);
    if (!f) return;
    const then = list.find((x) => x.period === "2019") ?? list[0];
    return {
      question: `How many people are homeless in ${b.name}?`,
      say: `**${count(f.value)}** ${f.value === 1 ? "was" : "were"} counted on one night in January ${f.period}.`,
      line: then !== f ? `In ${then.period} it was ${count(then.value)}.` : undefined,
      cannot: "A count on one night misses people, and the way of counting changed over the years.",
      as_of: "January " + f.period,
      f,
      big: count(f.value),
      tells: `people counted as homeless on one night in ${f.period}`,
    };
  },
};

const share = (v: number) => percent(v);
export const topics: Topic[] = [
  receiptTopic,
  taxWhy,
  taxRate,
  congress,
  registered,
  byMail,
  crew(
    "police-staff",
    "Police",
    /\bpolice officers\b|\bhow many (?:police|officers|sheriffs?|deputies)\b|\bnumber of (?:police|officers)\b|\bpolice staff\b|\b(?:work|works|working|worked|employed)\b (?:\w+ ){0,3}(?:police|sheriff)\b(?!.*\b(?:hours|apply|hiring)\b)/,
    "police",
    "its police",
    {
      with: "police officers officer staff number have sheriff deputies force does",
      not: /\b(?:pay|paid|salar\w*|earn|make|makes|wages?|spending|shot|killed|fired)\b/,
      next: ["police", "crime", "staff"],
    },
  ),
  crew(
    "fire-staff",
    "Fire",
    /\bhow many fire\b|\bfire staff\b|\bnumber of fire\b|\b(?:work|works|working|worked|employed)\b (?:\w+ ){0,3}fire(?: department| service)?\b(?!.*\b(?:hours|apply|hiring)\b)/,
    "fire department",
    "its fire department",
    {
      with: "fire staff number have department people",
      not: /\b(?:fires|pay|paid|salar\w*|earn|make|makes|wages?|spending|stations?)\b/,
      next: ["fire", "staff", "police"],
    },
  ),
  crewPay("police-pay", "Police", /\bpolice(?: officers)?\b|\bsheriffs?\b|\bdeputies\b/, "police", [
    "police-staff",
    "police",
    "pay",
  ]),
  crewPay("fire-pay", "Fire", /\bfire\b/, "fire department", ["fire-staff", "fire", "pay"]),
  pay,
  service(
    "water-spending",
    "Water and sewer",
    "water and sewers",
    /\bwater\b.*\bspending\b|\bspending\b.*\bwater\b|\bsewers?\b/,
    { with: "drinking water sewer sewers department services", next: ["water", "spending", "biggest"] },
  ),
  water,
  building,
  teachers,
  classSize,
  schoolMoney,
  graduation,
  test("math", "math8", "wa/results-schools/student_math", "math", /\bmath\b/),
  test(
    "reading",
    "reading4",
    "wa/results-schools/student_ela",
    "reading",
    /\b(?:reading|read|test(?:s|ed)?|scores?|naep|literacy|english)\b|\b(?:schools?|students)\b.*\b(?:better|worse|good|ok|okay|decent|failing|struggling|improving|learning)\b|\bhow (?:good|bad) (?:are|is)\b.*\bschools?\b/,
  ),
  homeless,
  home(
    "child-poverty",
    "child_poverty",
    /\bstudents\b.*\b(?:poor|poverty)\b|\bpoor students\b/,
    (n) => `How many children in ${n} live in poverty?`,
    (v) => `${v} of them.`,
    share,
    "of children live in poverty",
    {
      subject: undefined,
      with: "student students poor poverty live living in",
      next: ["students", "per-student", "poverty", "income"],
    },
  ),
  perStudent,
  students,
  schoolCount,
  kind("murder", "violent", "Murder", /\b(?:murders?|homicides?)\b/, "murders"),
  kind("robbery", "violent", "Robbery", /\brobber\w*\b|\brobbed\b/, "robberies"),
  kind("assault", "violent", "Aggravated assault", /\bassaults?\b/, "serious assaults"),
  kind("burglary", "property", "Burglary", /\bburglar\w*\b|\bbreak ?ins?\b/, "burglaries"),
  kind(
    "vehicle-theft",
    "property",
    "Vehicle theft",
    /\b(?:cars?|vehicles?|autos?|trucks?)\b.*\b(?:thefts?|stolen|stealing|steal)\b|\b(?:stolen|stealing|steal|thefts? of)\b.*\b(?:cars?|vehicles?|autos?|trucks?)\b/,
    "vehicle thefts",
  ),
  offense("property-crime", "property", /\bproperty crime\b/, "property crimes", "property crime", {
    with: "property crime rate reported",
  }),
  service("police", "Police", "police", /\bpolice\b|\bsheriffs?\b/, {
    least: 25,
    with: "police sheriff sheriffs department budget money public safety force service",
    read: { wa: "police-spending" },
  }),
  offense(
    "crime",
    "violent",
    /\b(?:sketchy|shady|rough (?:area|part|town|place|city)|ghetto|unsafe|bad (?:area|neighborhood))\b|\b(?:crime|criminals?|violen\w*|safe(?:r|st|ty)?|dangerous|assaults?)\b/,
    "violent crimes",
    "violent crime",
    {
      with: "violent violence crime crimes criminals safe safer safest safety dangerous assault assaults rate rates reported live place neighborhood",
      read: { us: "is-crime-going-up", wa: "is-crime-going-up" },
    },
  ),
  service("fire", "Fire", "fire protection", /\bfire\b/, {
    with: "fire protection department budget service services emergency medical ambulance",
  }),
  service("jails", "Jails and courts", "jails and courts", /\b(?:jails?|prisons?|courts?|corrections)\b/, {
    with: "jail jails court courts prison corrections together budget running county",
  }),
  service("roads", "Roads", "roads", /\broads\b/, {
    with: "roads road paving repair repairs maintenance maintaining fixing budget street bridge bridges sidewalk sidewalks",
    parts: [
      [
        /\b(?:gravel|dirt|paved|bridges?|paving|sidewalks?|snow|ice|plow\w*|alleys?|street ?lights?)\b/,
        "All roads, streets and bridges are one number here, with clearing snow.",
      ],
    ],
  }),
  service("libraries", "Libraries", "libraries", /\blibraries\b/, {
    with: "libraries library public budget",
  }),
  service("parks", "Parks and recreation", "parks and recreation", /\b(?:parks|recreation|playgrounds?)\b/, {
    with: "parks recreation playground playgrounds budget department",
  }),
  service("transit", "Transit", "buses and trains", /\b(?:transit|bus|buses|trains?|subway|light rail)\b/, {
    with: "transit bus buses train trains subway light rail public transportation",
  }),
  service(
    "health",
    "Health and hospitals",
    "health and hospitals",
    /\b(?:hospitals?|public health|health)\b/,
    { with: "health hospital hospitals public care department", not: /\b(?:insurance|insured|coverage)\b/ },
  ),
  biggest,
  taxBill,
  propertyTax,
  stateTaxes,
  moneyIn,
  service(
    "interest",
    "Interest on debt",
    "interest on its debt",
    /\binterest\b.*\b(?:debts?|bonds?|loans?|borrow\w*|owes?)\b|\b(?:debts?|bonds?|loans?|borrow\w*|owes?)\b.*\binterest\b/,
    {
      not: /\binterest rates?\b/,
      with: "interest debt debts bond bonds loan loans borrowed borrowing owe owes pay paid paying",
      next: ["debt", "spending", "biggest"],
    },
  ),
  debt,
  districts,
  federal,
  staff,
  home(
    "home-value",
    "home_value",
    /\b(?:home|house|housing|homes|houses) (?:values?|prices?|spending|worth)\b|\bspending (?:a |of )?(?:home|house|houses|homes)\b|\b(?:how much|what) (?:is|are|does|do) (?:a |the )?(?:homes?|houses?)\b|\bbuy (?:a )?(?:home|house)\b|\bhouses? expensive\b/,
    (n) => `What is a home worth in ${n}?`,
    (v) => `${v}, for the middle home, by what owners think.`,
    usd,
    "for the middle home, by what owners think",
    {
      with: "home homes house houses housing value values price prices worth cost buy buying expensive spending median",
      not: /\brent\b|\btax/,
      next: ["tax-bill", "property-tax", "rent", "income"],
    },
  ),
  home(
    "rent",
    "median_rent",
    /\brent\b|\brenters?\b|\bapartments?\b|\b(?:\d|one|two|three|four) (?:bed(?:room)?s?|br)\b(?! (?:home|house))/,
    (n) => `What does it cost to rent in ${n}?`,
    (v) => `${v} a month, for the middle renter, with utilities.`,
    usd,
    "a month for the middle renter, with utilities",
    {
      parts: [
        [
          /\b(?:\d|one|two|three|four) (?:bed(?:room)?s?|br)\b|\bstudios?\b/,
          "This is for homes of every size.",
        ],
      ],
      with: "rent renter renters apartment apartments cost month monthly spending pay paying median expensive utilities place afford",
      not: /\b(?:control|relief|help|assistance|raise|increase limit|vacan\w*)\b/,
      next: ["tax-bill", "biggest", "income", "home-value", "people"],
    },
    (b) => {
      const f = b.last(homes + "rent_burden");
      return f && `${Math.round(f.value)}% of renters spent at least 30% of their income on it.`;
    },
  ),
  home(
    "poverty",
    "poverty",
    /\bpoverty\b|\bpoor\b/,
    (n) => `How many people in ${n} live in poverty?`,
    (v) => `${v} of them.`,
    share,
    "of people live in poverty",
    {
      which: ["has more poverty", "have the most poverty", "have the least poverty"],
      with: "poverty poor people live living line below rate",
      next: ["biggest", "per-student", "income", "rent", "child-poverty"],
    },
  ),
  weeklyPay,
  home(
    "income",
    "median_income",
    /\b(?:median|middle|household) (?:pay|salar(?:y|ies)|wages?|earnings)\b|\b(?:incomes?|earn\w*|rich\w*|wealth\w*|affluent|make|salar\w*)\b/,
    (n) => `What is the typical household income in ${n}?`,
    (v) => `${v} a year, for the middle household.`,
    usd,
    "a year for the middle household",
    {
      which: ["has higher incomes", "have the highest incomes", "have the lowest incomes"],
      with: "income incomes earn earns earning people make household households median middle rich richer richest wealthy wealth affluent salary family families money",
      not: /\b(?:mayor|council|superintendent|teachers?|police|tax\w*|minimum|chief)\b/,
      next: ["tax-bill", "biggest", "rent", "poverty", "unemployment"],
    },
  ),
  unemployment,
  home(
    "health-insurance",
    "uninsured",
    /\b(?:uninsured|(?:health )?insurance|(?:health )?insured|health coverage)\b/,
    (n) => `How many people in ${n} have no health insurance?`,
    (v) => `${v} of them.`,
    share,
    "of people have no health insurance",
    {
      which: [
        "has more people without health insurance",
        "have the most people without health insurance",
        "have the fewest people without health insurance",
      ],
      subject: "uninsured",
      with: "uninsured insured health insurance people without no have coverage",
      next: ["health", "biggest", "income", "poverty"],
    },
  ),
  home(
    "own-home",
    "homeownership",
    /\bhome ?owners?(?:hip)?\b|\bown (?:their|a|the) homes?\b|\bown or rent\b|\bown their\b/,
    (n) => `How many households in ${n} own their home?`,
    (v) => `${v} of them.`,
    share,
    "of households own their home",
    {
      which: [
        "has more people who own their home",
        "have the most people who own their home",
        "have the fewest people who own their home",
      ],
      subject: "homeownership",
      with: "homeowners homeowner homeownership own owns home homes their households rent rate people",
      next: ["tax-bill", "property-tax", "home-value", "rent"],
    },
  ),
  home(
    "college",
    "bachelors",
    /\b(?:college|bachelors?|degrees?|educated|education level|graduates)\b/,
    (n) => `How many adults in ${n} finished college?`,
    (v) => `${v} have a bachelor’s degree or more.`,
    share,
    "of adults have a bachelor’s degree or more",
    {
      which: [
        "has more people with a college degree",
        "have the most people with a college degree",
        "have the fewest people with a college degree",
      ],
      subject: "bachelors",
      with: "college degree degrees bachelor bachelors educated education level people adults finished have",
      next: ["graduation", "per-student", "income", "unemployment"],
    },
  ),
  home(
    "internet",
    "broadband",
    /\b(?:broadband|internet|wi ?fi)\b/,
    (n) => `How many homes in ${n} have broadband?`,
    (v) => `${v} of them.`,
    share,
    "of homes have broadband",
    {
      which: [
        "has more homes with fast internet",
        "have the most homes with fast internet",
        "have the fewest homes with fast internet",
      ],
      subject: "broadband",
      with: "broadband internet wifi homes home access have households",
      next: ["libraries", "biggest", "income", "commute"],
    },
  ),
  home(
    "commute",
    "commute",
    /\bcommut\w*|\b(?:trip|drive|travel|get|getting|time|ride)\b.* to work\b/,
    (n) => `How long is the trip to work in ${n}?`,
    (v) => `${v} on average, one way.`,
    (v) => `${count(v)} minutes`,
    "to get to work, on average",
    {
      which: [
        "has a longer trip to work",
        "have the longest trips to work",
        "have the shortest trips to work",
      ],
      subject: "commute",
      with: "commute commuting commuters trip drive work time long minutes people take takes travel ride",
      next: ["roads", "transit", "income", "rent"],
    },
  ),
  home(
    "born-abroad",
    "foreign_born",
    /\b(?:immigrants?|born abroad|foreign born|foreigners?|immigration)\b/,
    (n) => `How many people in ${n} were born abroad?`,
    (v) => `${v} of them.`,
    share,
    "of people were born abroad",
    {
      subject: undefined,
      with: "immigrant immigrants born abroad foreign foreigners people immigration",
      next: ["biggest", "tax-bill", "people", "income"],
    },
  ),
  home(
    "age",
    "median_age",
    /\b(?:oldest|youngest|median age|how old|average age|older people|seniors?|elderly|retirees?|young)\b|\b(?:over|above|older than|under) (?:18|21|50|55|60|65|70|75|80)\b|\b(?:18|50|55|60|65|70|75|80) (?:and|or) (?:older|over|up)\b/,
    (n) => `How old are people in ${n}?`,
    (v) => `Half are older than ${v}.`,
    (v) => number(v, 1),
    "is the middle age",
    {
      subject: undefined,
      with: "age old older median people seniors senior elderly retirees retiree young population live",
      next: ["home-tax-seniors", "voted", "people", "income"],
    },
    (b) => {
      const [young, old] = ["under_18", "age_65_plus"].map((k) => b.last(homes + k));
      return young && old
        ? `${percent(young.value)} are under 18, and ${percent(old.value)} are 65 or older.`
        : undefined;
    },
  ),
  voted,
  people,
  spending,
];
export const topicOf = new Map([...topics, ...taxTopics].map((t) => [t.id, t]));

/** What a subject is called in a heading when we don't have it, and no table in subjects.ts names it. */
export const called: Record<string, string> = {
  "property-tax-why": "the property tax rate",
  receipt: "who gets the property tax",
  "tax-rate": "the property tax rate",
  congress: "the members of Congress",
  registered: "the number of registered voters",
  "how-people-vote": "how people vote",
  "police-staff": "the size of the police department",
  "fire-staff": "the size of the fire department",
  pay: "the pay of public workers",
  "police-pay": "the pay of the police",
  "fire-pay": "the pay of the fire department",
  water: "tests of the drinking water",
  building: "building projects",
  teachers: "the number of teachers",
  homeless: "the number of people without a home",
  "child-poverty": "child poverty",
  transit: "spending on buses and trains",
  biggest: "what the money goes to",
  "money-in": "where the money comes from",
  governments: "the number of local governments",
  "federal-money": "federal money",
  "weekly-pay": "weekly pay",
  "born-abroad": "the number of people born abroad",
  age: "the typical age",
  people: "the number of people",
  students: "the number of students",
  graduation: "the graduation rate",
  murder: "the number of murders",
  robbery: "the number of robberies",
  assault: "the number of serious assaults",
  burglary: "the number of burglaries",
  "vehicle-theft": "the number of vehicle thefts",
  schools: "the number of schools",
};
/** What is worth asking first about a place, by its kind, in the order of what people ask for: money, taxes, crime, schools, water and who
    decides. What is background stands last (site/src/country/civic.ts). */
export const first: Record<string, string[]> = {
  city: [
    "biggest",
    "tax-bill",
    "crime",
    "police",
    "per-student",
    "water",
    "congress",
    "debt",
    "staff",
    "people",
    "rent",
    "income",
    "unemployment",
  ],
  town: [
    "biggest",
    "tax-bill",
    "crime",
    "roads",
    "per-student",
    "water",
    "congress",
    "debt",
    "staff",
    "people",
    "income",
    "rent",
  ],
  county: [
    "biggest",
    "tax-bill",
    "property-tax",
    "police",
    "water",
    "voted",
    "debt",
    "governments",
    "staff",
    "people",
    "income",
    "unemployment",
  ],
  school: [
    "students",
    "per-student",
    "class-size",
    "school-money",
    "math",
    "graduation",
    "pay",
    "staff",
    "debt",
  ],
  state: [
    "biggest",
    "tax-bill",
    "taxes",
    "crime",
    "reading",
    "graduation",
    "per-student",
    "water",
    "debt",
    "people",
    "unemployment",
  ],
  district: ["spending", "debt", "staff", "property-tax"],
  country: ["crime", "reading", "math", "tax-bill", "water", "people", "income"],
};
