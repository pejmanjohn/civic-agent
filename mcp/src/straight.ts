import { linkTo as pageLink } from "../../site/src/country/send.ts";
import { whose } from "./also.ts";
import { plainYear, topicOf, topics, first, spendingWithout, utilitySpending, whose as its, type Said, type Topic } from "./asks.ts";
import { onlyTheFew, open, theFew, type Book } from "./book.ts";
import { cardFor } from "./cards.ts";
import { asksChange } from "./change.ts";
import { against, compares, manyOf, one, OnlyEstimates, together, which, whichOnes, type One } from "./compare.ts";
import { publicBase } from "./config.ts";
import type { Databases } from "./data.ts";
import { guard, rules } from "./guard.ts";
import { behindUnlisted, theOthers, toldAll } from "./levels.ts";
import { DISTRICT_OF, livedIn, mainCounty, locate, normalize, teachIn, type Place, type Resolution, ranBy } from "./lookup.ts";
import { runByCounty } from "./systems.ts";
import { anywhere, doorOf, type Door } from "./offices.ts";
import { onlyUtilities, onPower, onUtilities, stillIn, withoutThem } from "./own-spending.ts";
import { subjects, type Kind, type Subject } from "./subjects.ts";
import { asksPlan, itemOn, rateItem, planTopic, topicFor, type Asked as AboutTax } from "./taxes.ts";
import { unheld, type Unheld } from "./unheld.ts";
import type { Need } from "../../site/src/country/help.ts";
import { called } from "../../site/src/country/words.ts";
import { ahead, decided } from "./when.ts";
import { chatter, filler, inPlain, lacking, plainly, type Plain } from "./wording.ts";
import { gaps, heldYears } from "./years.ts";
import { nothing } from "./steady.ts";
import { partsOf, wordsOf } from "./listen.ts";
import { agree, type Read } from "./sense.ts";
import { unsure } from "./unsure.ts";
import { Amount, twoDigits } from "../../site/src/country/checked.ts";

/* A question has one meaning: a place, a subject, what is asked about it, a year and what it is counted for. It is worked
   out here once. find_data, compare and /answer all get their number from it, so the same question in other words gets the
   same number, and a reply can say in words what it answers. */

export type Aspect = "level" | "change" | "compared" | "list" | "pair";
/** What a reply answers, in the same fields everywhere. */
export type Is = {
  place: string;
  subject: string;
  asks: Aspect;
  measure_id?: string;
  /** "" is the whole. */
  category?: string;
  period?: string;
  period_type?: string;
  period_asked?: string;
  per?: string;
  value?: number;
  /** In the place of `value`, where nobody has confirmed what the place spent: two digits, and what has to be said with them. */
  about?: number;
  careful?: string;
  /** What we noted when we marked it as a likely mistake in its file. */
  may_be_wrong?: string;
  unit?: string;
  /** In words: "in all, for each student" or "only police, for each resident". */
  covers: string;
  /** How it comes from more than one line of the file. Then no single figure is this number. */
  worked_out?: string;
  inflation?: boolean;
};
export type Told = Omit<Said, "f" | "shown" | "per" | "covers" | "at"> & {
  is: Is;
  link: string;
  topic: Topic;
  aspect: Aspect;
  source?: { name: string; url: string; page: string };
  /** The year that was asked for isn't here. */
  gone?: true;
};
export type Straight = {
  kind: "answer" | "choose" | "missing" | "place" | "urgent";
  say?: string;
  /** What somebody in trouble needs, and whether they wrote in Spanish. */
  need?: Need;
  es?: boolean;
  told?: Told;
  book?: Book;
  /** Others with the same name. */
  others?: Place[];
  /** What we don't hold, and who does. */
  missing?: {
    record: string;
    /** Whoever has it, or that nobody can be named. */
    door: Door | undefined;
    near?: string;
    /** The number near it is about the same subject, and not only about the same word. */ fits?: true;
    what: string;
    id: string;
    /** The whole sentence, when "We don’t have ..." isn't it. */
    says?: string;
    say?: string;
    /** A program can bring it in, and `say` says so. */ easy?: true;
    /** The place's own file may have it. */ maybe?: true;
  };
  topic?: Topic;
  /** What we don't hold, when the place isn't clear yet either. */
  no?: Unheld;
  aspect?: Aspect;
  runs?: string;
  located?: Resolution;
  plain?: Plain;
  /** It holds a street address, which has a page of its own. */
  address?: true;
  leftover?: string[];
  /** The place's own file may have it. */
  maybe?: true;
  /** It asks which city or county in the whole country, and a list here is for one state. */
  perState?: true;
  /** What a question about the state's tax law asks. It can be more than one subject. */
  law?: AboutTax;
};

/* Which subject */

const kindOf: Record<string, string[]> = {
  taxes: ["state"],
  "tax-rate": ["city", "town", "county", "school", "district"],
};
/** Words of the place are gone from the text, so "Water Valley" isn't about water and "Reading" isn't about reading. */
function without(text: string, names: string[]) {
  let left = text;
  for (const name of [...new Set(names.flatMap((n) => (n.includes(" ") ? [n, inPlain(n)] : [n])))]
    .filter(Boolean)
    .sort((a, b) => b.length - a.length))
    left = left.replace(` ${name} `, "  ");
  return left.replace(/ +/g, " ");
}
export function subjectOf(plain: Plain, names: string[], kind: string): Read {
  const text = without(plain.text, names);
  if (plain.law) return { topic: topicFor(plain.law), text, leftover: [], law: plain.law };
  const surely = topics.find((t) => t.surely?.test(text) && !t.not?.test(text));
  if (surely) return { topic: surely, text, leftover: [], guess: rest(text, surely).length > 0 };
  const no = unheld.find((u) => u.words.test(text) && !u.not?.test(text));
  if (no) return { no, text, leftover: [] };
  const topic = topics.find(
    (t) => t.words.test(text) && !t.not?.test(text) && (!kindOf[t.id] || kindOf[t.id].includes(kind)),
  );
  if (!topic) return { text, leftover: rest(text, undefined) };
  return { topic, text, leftover: rest(text, topic) };
}
/** What is left when the subject and the small words are gone. It asks for something narrower than we hold. */
function rest(text: string, topic: Topic | undefined) {
  const own = new Set((topic?.with ?? "").split(" "));
  let left = text;
  for (const [part] of topic?.parts ?? []) left = left.replace(new RegExp(part.source, "g"), " ");
  if (topic)
    for (const m of text.matchAll(new RegExp(topic.words.source, "g")))
      if (m[0].trim().split(" ").length <= 3) left = left.replace(m[0], " ");
  return left
    .trim()
    .split(/ +/)
    .filter((w) => w.length > 2 && !filler.has(w) && !chatter.has(w) && !own.has(w) && !/^\d+$/.test(w));
}

const superlative =
  /\b(?:most|highest|biggest|largest|lowest|least|cheapest|safest|poorest|richest|fastest|best|worst|top|fewest|smallest)\b/;
/** "Which cities are losing people?" asks for a list without a word like most. */
const moving = /\b(?:losing|shrinking|gaining|growing)\b/;
const least = /\b(?:lowest|least|cheapest|fewest|smallest|poorest|slowest|safest)\b/;

function aspectOf(whole: string, plain: Plain, topic: Topic, names: string[]): Aspect {
  // Sioux Falls isn't falling, and Rising Sun isn't rising.
  const query = names
    .filter((n) => n.length > 2)
    .reduce(
      (q, n) =>
        q.replace(
          new RegExp(`\\b${n.replace(/[^a-z0-9 ]/g, "").replaceAll(" ", "[^a-z0-9]+")}\\b`, "gi"),
          " ",
        ),
      whole,
    );
  const said = query.toLowerCase();
  if (asksChange(query) && topic.id !== "property-tax-why") return "change";
  // A year by itself asks for the number of that year.
  if (topic.overFirst && plain.period) return "level";
  // The typical homeowner and the average rent are one place's own numbers. "Is that typical?" asks about others.
  const plainly = query.replace(
    /\b(?:typical|average|median|normal|usual) (?!for\b|or\b|here\b)(?=[a-z])/gi,
    " ",
  );
  // "Is it high?" can only be said beside others.
  const high =
    /\b(?:is|are|does|do|has|have)\b.*\b(?:high|low|expensive|cheap)\b/.test(said) &&
    !/\bhow (?:high|low)\b/.test(said);
  if ((compares(plainly) || high) && topic.subject && topic.id !== "property-tax-why") return "compared";
  if (
    topic.overFirst &&
    !/\bhow (?:much|many|bad)\b|\brates?\b|\bsafe\w*\b|\bdangerous\b|\bnumber of\b/.test(said)
  )
    return "change";
  return "level";
}

/* The addresses */

const ending: Partial<Record<Aspect, string>> = { change: "-over-time", compared: "-compared" };
export const askId = (topic: Topic, aspect: Aspect) =>
  topic.overFirst
    ? topic.id + ({ level: "-rate", change: "" }[aspect as string] ?? ending[aspect] ?? "")
    : topic.id + (ending[aspect] ?? "");
export function askOf(id: string): { topic: Topic; aspect: Aspect } | undefined {
  for (const [end, aspect] of [
    ["-over-time", "change"],
    ["-compared", "compared"],
    ["-rate", "level"],
  ] as const) {
    const topic = id.endsWith(end) ? topicOf.get(id.slice(0, -end.length)) : undefined;
    if (topic && (aspect !== "level" || topic.overFirst) && (aspect !== "compared" || topic.subject))
      return { topic, aspect };
  }
  const topic = topicOf.get(id);
  return topic && { topic, aspect: topic.overFirst ? "change" : "level" };
}
/** The page has the same rule. `tail` is what an answer is beside: another place, or a list. */
export const linkTo = (place: string, ask: string, tail = "") => pageLink(place, ask) + (tail && "/" + tail);

/* The answer */

const words = (s: Said, whole: boolean) =>
  [
    s.covers ??
      (whole
        ? "in all"
        : s.f?.category
          ? `only ${s.f.category[0].toLowerCase()}${s.f.category.slice(1)}`
          : ""),
    s.per && `for each ${s.per === "1,000 people" ? "1,000 people" : s.per}`,
  ]
    .filter(Boolean)
    .join(", ");

/** The number for a program. One that nobody has confirmed goes out as two digits and with its caution. */
function valueOf(told: number | Amount): Pick<Is, "value" | "about" | "careful"> {
  const kept = typeof told === "number" ? told : told.toJSON();
  return typeof kept === "number" ? { value: kept } : kept;
}
/** Every way in which a question about schools names a county, said of the few that it runs itself. A system with a name of its own, such as Atlantic County Vocational Schools,
    keeps it. */
const ofTheFew = (question: string, county: string) =>
  question
    .replace(`public schools are there in ${county}?`, `public schools does ${county} run itself?`)
    .replace(`go to school in ${county}?`, `go to ${theFew(county)}?`)
    .replace(`${its(county)} schools`, theFew(county))
    .replace(`the schools in ${county}?`, `${theFew(county)}?`)
    .replace(`in ${county}?`, `in ${theFew(county)}?`);
function finish(b: Book, topic: Topic, aspect: Aspect, said: Said, plain?: Plain): Told {
  const { f, shown, per, at, covers: _, worked_out, ...s } = said;
  // Its own few schools aren't the schools of the county, so whose they are comes first, whatever was asked about them.
  const county = topic.up === "schools" && b.few ? called(b.place.name) : "";
  if (county) s.question = ofTheFew(s.question, county);
  const source = f && !said.source && b.source(f.measure);
  const asked = b.asked?.said;
  // A year that was asked for and isn't there comes first.
  const years = f ? b.years(f).map((x) => plainYear(x)) : [];
  const gone =
    b.missed && asked && said.as_of
      ? `${lacking(asked)}${
          gaps(years) ? ` We have ${heldYears(years)}.` : ""
        }${s.say.includes(said.as_of) ? "" : ` The newest is from ${said.as_of}.`}`
      : "";
  const part = plain && topic.parts?.find(([words]) => words.test(plain.text))?.[1];
  const guess = plain?.guess && "We can’t say if that is the reason.";
  const few = county && onlyTheFew(county);
  const instead = [few, s.instead ? "" : gone, s.instead, part, guess].filter(Boolean).join(" ");
  let line = s.line;
  let inflation = false;
  const told = shown ?? (f && ("amount" in f ? f.amount : f.value));
  if (plain?.inflation && f?.unit === "usd" && told !== undefined && aspect === "level") {
    const newest = b
      .all("about-inflation/cpi_us", "", b.country)
      .filter((x) => x.period_type === "calendar_year")
      .at(-1);
    const year = /^\d{4}/.test(f.through) ? f.through.slice(0, 4) : f.period.replace("FY", "").slice(0, 4);
    const worth = newest && b.worth(year, newest.period);
    if (worth) {
      const v = typeof told === "number" ? told * worth : told.exact === undefined ? undefined : told.exact * worth;
      const says = v === undefined ? (told as Amount).worth(worth).says : `$${v >= 1e6 ? (v / 1e6).toFixed(1) + " million" : Math.round(v).toLocaleString("en-US")}`;
      line = [says && `In ${newest.period} dollars, that is ${says}.`, line].filter(Boolean).join(" ") || undefined;
      inflation = !!says;
    }
  }
  return {
    ...s,
    line,
    ...(instead && { instead }),
    ...(gone && { gone: true as const }),
    topic,
    aspect,
    is: {
      place: at ?? b.id,
      subject: topic.id,
      asks: aspect,
      ...(f && {
        measure_id: f.measure,
        category: f.category,
        period: f.period,
        period_type: f.period_type,
        // Nobody reported it, or it is wrong too often, so it isn't a number about this place.
        ...(!s.soft && !s.wrong && valueOf(told!)),
        unit: f.unit,
      }),
      ...(asked && { period_asked: asked }),
      ...(per && { per }),
      ...(plain?.inflation && { inflation }),
      // New York City's schools are a line of their own in the file, and all of what was asked.
      covers: county ? `only ${theFew(county)}` : words(said, !f?.category || f.category === b.system),
      ...(worked_out && { worked_out }),
    },
    link: b.main ? linkTo(b.id, askId(topic, aspect)) : "",
    ...(source && {
      source: { name: source.publisher, url: source.url, page: publicBase + "/" + source.id },
    }),
  };
}

const once = "We can’t say if it went up or down, because we have only one year that can be used.";
/** One subject for one place. Nothing here depends on how somebody put the question. */
export function tell(given: Book, topic: Topic, aspect: Aspect, plain?: Plain): Told | undefined {
  // What New York City spends isn't what its school district spends, though both are in one book.
  const b = given.system && topic.up !== "schools" ? given.itself() : given;
  b.missed = false;
  if (aspect === "change") {
    const said = topic.over?.(b);
    if (said) {
      b.missed = false;
      return finish(b, topic, aspect, said, plain);
    }
    const now = topic.tell(b);
    if (!now) return;
    return finish(
      b,
      topic,
      "level",
      {
        ...now,
        // "Is it going up?" hears this first. For crime it is only the usual way to tell it.
        ...(topic.overFirst
          ? { line: [once, now.line].filter(Boolean).join(" ") }
          : { instead: [once, now.instead].filter(Boolean).join(" ") }),
      },
      plain,
    );
  }
  const said = topic.tell(b);
  return said && finish(b, topic, "level", said, plain);
}

/** "It has lost **5%** of its people since 2020. That’s more than most: the middle one of 387 like it lost 1%." */
export function moved(
  { of, since, digits }: NonNullable<Subject["change"]>,
  {
    value,
    verdict,
    beside: others,
  }: { value: number; verdict: string; beside: { middle: number; how_many: number } },
  state: string,
) {
  const size = (v: number) => Math.abs(v).toLocaleString("en-US", { maximumFractionDigits: digits }) + "%";
  const still = (v: number) => size(v) === "0%";
  const did = (v: number) => (still(v) ? "stayed about the same" : `${v < 0 ? "lost" : "grew"} ${size(v)}`);
  const middle = `the middle one of ${others.how_many.toLocaleString("en-US")} like it`;
  const first = still(value)
    ? `It has about as many ${of} as in ${since(state)}.`
    : value < 0
      ? `It has lost **${size(value)}** of its ${of} since ${since(state)}.`
      : of === "people"
        ? `It has grown **${size(value)}** since ${since(state)}.`
        : `It has **${size(value)}** more ${of} than in ${since(state)}.`;
  const then =
    verdict === "near the middle"
      ? `That’s close to ${middle}, which ${did(others.middle)}.`
      : still(value) || still(others.middle) || value < 0 !== others.middle < 0
        ? `T${middle.slice(1)} ${did(others.middle)}.`
        : `That’s ${verdict.startsWith("far") ? "far " : ""}${Math.abs(value) > Math.abs(others.middle) ? "more" : "less"} than most: ${middle} ${did(others.middle)}.`;
  return { say: `${first} ${then}`, then, enough: still(value) || verdict === "near the middle" };
}
/** How a place stands beside places like it. */
export async function beside(env: Databases, b: Book, topic: Topic): Promise<Told | undefined> {
  const subject = subjects.find((s) => s.id === topic.subject);
  const place = subject && (await one(env.DB_us, b.id));
  if (!place) return;
  const got = await against(env, { ...place, city: b.system }, subject.id);
  if (!got) return;
  const question = subject.change
    ? `How has the number of ${subject.change.of} in ${got.name} changed, beside others like it?`
    : `How does ${got.name} compare on ${subject.name}?`;
  const s = got.standing;
  if (!s) {
    const { why, alone } = got.cannot ?? {};
    // The five largest cities stand beside each other, and nobody else is their size.
    if (alone)
      return finish(b, topic, "compared", {
        question,
        instead: alone.few,
        say: `${upper(got.name)} ${alone.did}.`.replace(
          /(?<= )-?\$?\d[\d.,]*\d(?:%| million)?|(?<= )\d+%?/,
          "**$&**",
        ),
        line: `${alone.when}. The largest others: ${alone.others.map((o) => `${o.name} with ${bar(subject, o.value)}`).join("; ")}.`,
        draw: {
          as: "places",
          what: drawn(subject),
          rows: [
            {
              id: b.id,
              name: got.name,
              value: alone.value,
              says: bar(subject, alone.value),
              here: true as const,
            },
            ...alone.others.map((o) => ({ ...o, says: bar(subject, o.value) })),
          ],
        },
      });
    return why
      ? finish(b, topic, "compared", {
          question,
          say: "We can’t compare it fairly.",
          line: why,
          unfair: true,
        })
      : undefined;
  }
  const [mine, middle] = [s.value, s.beside.middle].map((v) => bareAmount(subject, v));
  const higher = s.beside.below >= s.beside.above;
  const more = subject.more[higher ? 0 : 1];
  const word =
    s.verdict === "near the middle"
      ? "Close to the middle"
      : `${s.verdict.startsWith("far") ? more.replace(/^(?:a )?/, "$&far ") : more} than most`;
  const change = subject.change && moved(subject.change, s, place.state);
  const near = (s.closest_in_size ?? []).slice(0, 4);
  return finish(b, topic, "compared", {
    question,
    ...(!change && { word: `${word[0].toUpperCase() + word.slice(1).toLowerCase()}.` }),
    say:
      change?.say ??
      `${marked(subject, s.value)}, and ${middle} is the middle of ${s.beside.how_many} like it.`,
    line: `${change?.enough ? "" : s.where} ${s.year}`.trim(),
    cannot: s.careful?.join(" "),
    draw: {
      as: "places",
      what: drawn(subject),
      rows: [
        { id: b.id, name: got.name, value: s.value, says: bar(subject, s.value), here: true as const },
        {
          name: `The middle of ${s.beside.how_many} its size`,
          value: s.beside.middle,
          says: bar(subject, s.beside.middle),
          middle: true as const,
        },
        ...near.map((n) => ({
          id: n.id,
          name: n.name,
          value: n.value,
          says: bar(subject, n.value),
        })),
      ].slice(0, 6),
    },
    as_of: s.as_of,
    f: s.figure,
    shown: s.value,
    covers: `${subject.name}, beside places like it`,
    big: mine,
    tells: change?.enough ? change.then : s.where.replace(/^That is /, "").replace(/\.$/, ""),
  });
}

/* Two places, and the most and the least */

const verbs = /^(?:spent|had|collected|got|scored|owed) /;
/** The number by itself: "$446", and for growth "23.8% more people since 2020". */
const amount = (subject: Subject, value: number) => bareAmount(subject, value) + (after[subject.id] ?? "");
/** The same with ** around the number alone: "**19.2** for every 1,000 people". */
const marked = (subject: Subject, value: number) =>
  amount(subject, value).replace(/^-?\$?[\d.,]+(?:%| (?:thousand|million|billion|months?))?/, "**$&**");
/** What the bars of a drawing count, with the unit, so that each bar has only its number. */
const counts: Record<string, string> = {
  "property-tax": "Property tax, for each resident",
  taxes: "State taxes, for each resident",
  "tax-bill": "Property tax in a year, for a typical homeowner",
  debt: "What it owes, in months of its income",
  spending: "Spending, for each resident",
  "violent-crime": "Violent crimes for every 1,000 people",
  "property-crime": "Property crimes for every 1,000 people",
  growth: "People, against 2020",
  students: "Change in the number of students",
  staff: "Full-time jobs for every 1,000 residents",
  income: "What the middle household earns in a year",
  "home-value": "What the middle home is worth",
  rent: "Rent in a month, for the middle renter",
  poverty: "People below the poverty line",
  turnout: "Adult citizens who voted",
  graduation: "Students who graduate in four years",
};
const drawn = (subject: Subject) =>
  counts[subject.id] ??
  upper(subject.name) + (subject.name.endsWith(" spending") ? ", for each resident" : "");
const bar = (subject: Subject, value: number) => bareAmount(subject, value).replace(/ people$/, "");
const upper = (s: string) => s[0].toUpperCase() + s.slice(1);
const after: Record<string, string> = {
  debt: " of its income",
  "violent-crime": " for every 1,000 people",
  "property-crime": " for every 1,000 people",
};
const bareAmount = (subject: Subject, value: number) =>
  subject
    .short(value)
    .replace(verbs, "")
    .replace(
      /^(grew|shrank) (.+)$/,
      (_, did: string, share: string) => `${share} ${did === "grew" ? "more" : "fewer"} people`,
    );
/** Somebody who asks which is cheaper or safer must not see the name of the other one across the screen. */
const wantsLess = /\b(?:cheaper|cheapest|less|lower|fewer|safer|smaller|better|least)\b/i;
export async function pairOf(
  env: Databases,
  ids: string[],
  topic: Topic,
  less = false,
): Promise<Told | undefined> {
  const subject = subjects.find((s) => s.id === topic.subject);
  const places = (await Promise.all(ids.map((id) => one(env.DB_us, id)))).filter((p): p is One => !!p);
  if (!subject || places.length < 2) return;
  const { compared, cannot } = await together(env, places, "", [subject]);
  const [c] = compared;
  const names = places.map((p) => p.name);
  const same = names[0] === names[1];
  const called = (p: One) =>
    p.kind !== "state" && (same || p.state !== places[0].state) ? `${p.name}, ${p.stateName}` : p.name;
  const question = `Which ${topic.which?.[0] ?? `has ${subject.more[0].startsWith("a ") ? subject.more[0] + " of" : subject.more[0]} ${subject.name}`}: ${called(places[0])} or ${called(places[1])}?`;
  const link = linkTo(ids[0], topic.id, ids[1]);
  const is = { place: ids.join("|"), subject: topic.id, asks: "pair" as const, covers: subject.name };
  if (!c)
    return cannot[0]
      ? {
          question,
          say: "We can’t compare these two.",
          line: cannot[0].why,
          unfair: true as const,
          topic,
          aspect: "pair",
          is,
          link,
        }
      : undefined;
  const [top, next] = c.places;
  const at = (id: string) => called(places.find((p) => p.id === id)!);
  const [a, b] = [top, next].map((p) => amount(subject, p.value));
  const book = await open(env, ids[0]);
  const source = book?.source(c.source.measure_id);
  const soft = c.filled.length > 0;
  const each = c.each && !after[subject.id] ? " " + c.each : "";
  return {
    question,
    // The name goes across the screen, so it has to be the higher one for sure.
    ...(!soft &&
      !(less && !c.close && a !== b) && { word: c.close || a === b ? "About the same." : `${at(top.id)}.` }),
    say: soft
      ? `We can’t say. Nobody reported it for ${c.filled.map((p) => at(p.id)).join(" or ")}.`
      : `${marked(subject, top.value)}${each} in ${at(top.id)}, and ${b} in ${at(next.id)}.`,
    line: soft
      ? `${c.when.replace(/\.$/, "")}, the Census Bureau’s own estimate is ${c.places
          .filter((p) => c.filled.some((f) => f.id === p.id))
          .map((p) => `about ${amount(subject, twoDigits(p.value))} in ${at(p.id)}`)
          .join(" and ")}${c.places
          .filter((p) => !c.filled.some((f) => f.id === p.id))
          .map((p) => `. ${at(p.id)} reported ${amount(subject, p.value)}`)
          .join("")}${each}.`
      : [c.when, ...(c.careful ?? [])].filter(Boolean).join(" ") || undefined,
    // An estimate is told, and never drawn beside another number.
    ...(soft
      ? { soft: true as const }
      : {
          draw: {
            as: "places" as const,
            what: drawn(subject),
            rows: c.places.map((p) => ({
              id: p.id,
              name: at(p.id),
              value: p.value,
              says: bar(subject, p.value),
            })),
          },
          big: a,
          tells: `${subject.name} in ${at(top.id)}`,
        }),
    topic,
    aspect: "pair",
    is: {
      ...is,
      measure_id: c.source.measure_id,
      category: c.source.category,
      period: c.source.period,
      ...(!soft && { value: top.value }),
    },
    link,
    ...(source && {
      source: { name: source.publisher, url: source.url, page: publicBase + "/" + source.id },
    }),
  };
}
const many: Record<string, Kind> = {
  counties: "county",
  cities: "city",
  towns: "town",
  districts: "school",
  states: "state",
};
/** The sizes that a list has an address for. Any other size is answered, and has no page of its own. */
const sizes = new Set([1000, 2500, 5000, 10_000, 25_000, 50_000, 100_000, 250_000, 500_000, 1_000_000]);
/** `tail` is the end of an address, such as most-cities, least-big-counties or most-cities-over-100000. */
export async function listOf(
  env: Databases,
  place: string,
  topic: Topic,
  tail: string,
  size?: { min?: number; limit?: number },
): Promise<Told | undefined> {
  const [, order, big, kinds, over] =
    /^(most|least)-(big-)?(counties|cities|towns|districts|states)(?:-over-(\d{4,7}))?$/.exec(tail) ?? [];
  if (over && (big || !sizes.has(+over))) return;
  const min = size?.min ?? (over ? +over : undefined);
  const subject = subjects.find((s) => s.id === topic.subject);
  const kind = many[kinds];
  if (!subject || !kind || !subject.kinds.includes(kind) || (kind === "state") !== (place === "us")) return;
  const off = unsure(subject.id, kind);
  const none = (why: string) => noList(env, place, topic, kinds, order as "most" | "least", why);
  if (off) return none(`${off} So the first places on such a list would mostly be mistakes.`);
  let estimates: string | undefined;
  const listed = await which(env, subject, {
    kind,
    state: place === "us" ? undefined : place,
    order: order as "most" | "least",
    min,
    big: !!big,
    limit: size?.limit,
  }).catch((error: unknown) => {
    if (!(error instanceof OnlyEstimates)) return nothing(error);
    estimates = error.message;
  });
  if (estimates) return none(estimates);
  // Three places that happen to have a number aren't a list of the state.
  if (!listed || (listed.places.length < 5 && !listed.past?.length && !size?.limit)) return;
  const state = place === "us" ? undefined : await one(env.DB_us, place);
  const word = subject.more[order === "most" ? 0 : 1];
  const book = await open(env, place);
  const source = book?.source(listed.source.measure_id);
  const [top] = listed.places;
  const past = listed.past ?? [];
  const nexts = listed.places.slice(past.length ? 0 : 1, past.length ? 2 : 3);
  const short = (name: string) =>
    state && name.endsWith(`, ${state.name}`) ? name.slice(0, -state.name.length - 2) : name;
  return {
    question: `Which ${big ? "big " : ""}${kinds === "districts" ? "school districts" : kinds}${state ? ` in ${state.name}` : ""}${min ? ` with at least ${min.toLocaleString("en-US")} ${kinds === "districts" ? "students" : "people"}` : ""} ${topic.which?.[order === "most" ? 1 : 2] ?? `have the ${superl(word)} ${subject.name}`}?`,
    // Two that are nearly alike have no first.
    ...(!past.length &&
      (!nexts[0] || amount(subject, nexts[0].value) !== amount(subject, top.value)) && {
        word: `${short(top.name)}.`,
      }),
    say: past.length
      ? `${past.length > 3 ? `In **${past.length}** ${kinds} it is ${past[0].say}. The survey stops there, so it can’t say which is ${superl(word)}.` : `${past.map((p) => p.name).join(" and ")}: **${past[0].say}**.`}`
      : `${marked(subject, top.value)} in ${short(top.name)}${subject.id === "growth" ? " than in 2020" : listed.when ? `, ${listed.when}` : ""}.`,
    line:
      past.length > 3
        ? `They include ${list(past.slice(0, 4).map((p) => p.name))}.`
        : [
            past.length > 0 && "The survey stops there.",
            nexts.length > 0 &&
              `Next ${nexts.length > 1 ? "come" : "comes"} ${nexts.map((p) => `${short(p.name)} with ${bareAmount(subject, p.value)}`).join(" and ")}.`,
            !past.length && listed.among,
          ]
            .filter(Boolean)
            .join(" "),
    cannot: (listed.careful ?? []).join(" ") || undefined,
    draw: {
      as: "places",
      what: drawn(subject),
      rows: listed.places.slice(0, 6).map((p) => ({
        id: p.id,
        name: short(p.name),
        value: p.value,
        says: bar(subject, p.value),
      })),
    },
    big: past.length ? past[0].say : amount(subject, top.value),
    tells: past.length ? subject.name : `${subject.name} in ${short(top.name)}`,
    topic,
    aspect: "list",
    is: {
      place,
      subject: topic.id,
      asks: "list",
      measure_id: listed.source.measure_id,
      category: listed.source.category,
      period: listed.source.period,
      ...(!past.length && { value: top.value }),
      covers: subject.name,
    },
    link: size?.min === undefined || size.min === +over ? linkTo(place, topic.id, tail) : "",
    ...(source && {
      source: { name: source.publisher, url: source.url, page: publicBase + "/" + source.id },
    }),
  };
}
/** The top of a list is where the mistakes are: one place that is off by a hundred times stands first. */
async function noList(
  env: Databases,
  place: string,
  topic: Topic,
  kinds: string,
  order: "most" | "least",
  why: string,
): Promise<Told> {
  const state = place === "us" ? undefined : await one(env.DB_us, place);
  return {
    question: `Which ${kinds === "districts" ? "school districts" : kinds}${state ? ` in ${state.name}` : ""} ${topic.which?.[order === "most" ? 1 : 2]}?`,
    say: "We can’t say.",
    line: why,
    unfair: true,
    topic,
    aspect: "list",
    is: { place, subject: topic.id, asks: "list", covers: "nothing, because the count is too often wrong or an estimate" },
    link: linkTo(place, topic.id, `${order}-${kinds}`),
  };
}
/** The places of a state with the most people. */
export async function largestOf(
  env: Databases,
  state: string,
  kinds: "cities" | "counties",
): Promise<Told | undefined> {
  const topic = topicOf.get("people")!;
  const { results } = await env.DB_us.prepare(
    `SELECT p.id,p.name,f.value,f.period FROM places p JOIN figures f ON f.place=p.pk
      WHERE p.state=? AND p.kind=? AND p.active=1 AND f.measure=(SELECT pk FROM measures WHERE id='us/about-population/population')
      AND f.category='' AND f.period='2025' ORDER BY f.value DESC,p.id LIMIT 6`,
  )
    .bind(state, kinds === "cities" ? "city" : "county")
    .all<{ id: string; name: string; value: number; period: string }>();
  const book = await open(env, state);
  if (results.length < 3 || !book) return;
  const [top, second, third] = results;
  const n = (v: number) => v.toLocaleString("en-US");
  const source = book.source("us/about-population/population");
  return {
    question: `What are the largest ${kinds} in ${book.name}?`,
    word: `${top.name}.`,
    say: `**${n(top.value)}** people in July ${top.period}.`,
    line: `Next come ${second.name} with ${n(second.value)} and ${third.name} with ${n(third.value)}.`,
    draw: {
      as: "places",
      what: "People, July " + top.period,
      rows: results.map((p) => ({ id: p.id, name: p.name, value: p.value, says: n(p.value) })),
    },
    big: n(top.value),
    tells: `people live in ${top.name}`,
    as_of: "July " + top.period,
    topic,
    aspect: "list",
    is: {
      place: state,
      subject: "people",
      asks: "list",
      measure_id: "us/about-population/population",
      category: "",
      period: top.period,
      value: top.value,
      unit: "people",
      covers: "in all",
    },
    link: linkTo(state, "people", "largest-" + kinds),
    ...(source && {
      source: { name: source.publisher, url: source.url, page: publicBase + "/" + source.id },
    }),
  };
}
const list = (names: string[]) =>
  names.length > 1 ? `${names.slice(0, -1).join(", ")} and ${names.at(-1)}` : names[0];
const superl = (word: string) =>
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

/* From a question to its meaning */

/** The district that runs the schools of a city or a town. */
export async function schools(
  env: Databases,
  b: Book,
): Promise<{ id: string; city?: string; say?: string; shared?: true } | undefined> {
  if (b.all("services-schools/students").length || b.system) return { id: b.id };
  const county = await runByCounty(env.DB_us, b.place);
  if (county) return county;
  // Ohio has many Jackson Townships, so this goes by the place and not by its name.
  const teach = await teachIn(env.DB_us, b.id);
  if (!teach) return;
  const whole = !teach.length && DISTRICT_OF[b.id];
  if (whole) {
    const [name, theirs] = [b.place.name, (await env.DB_us.prepare("SELECT name FROM places WHERE id=? AND active=1").bind(whole).first<string>("name")) ?? ""];
    if (theirs) return { id: whole, ...(!normalize(theirs).startsWith(normalize(name) + " ") && { say: `The schools in ${b.name} are part of ${theirs}.` }) };
  }
  if (teach.length) {
    const name = normalize(b.place.name).replace(/ (?:charter )?township$/, "");
    const named = teach.filter((d) => normalize(d.name).startsWith(name + " "));
    const one = teach.length === 1 ? teach[0] : named.length === 1 ? named[0] : undefined;
    if (!one) return;
    const lived = await livedIn(env.DB_us, b.id);
    if (lived && behindUnlisted(lived, one.id)) return;
    return {
      id: one.id,
      say: lived ? theOthers(b.name, lived, one.id) : named.includes(one) ? undefined : `The schools in ${b.name} are part of ${one.name}.`,
    };
  }
  const found = await locate(env.DB_us, `${b.place.name}, ${b.place.stateName} schools`);
  const [first] = found.places;
  if (!first || !first.id.startsWith(b.place.state + "/") || first.id === b.id || found.missing) return;
  // The name can be another town's, in another corner of the state. Wisconsin has a Town of Franklin in several counties.
  const counties = (b.place.county ?? "").split("|").filter(Boolean);
  const theirs = first.kind === "county" ? [first.id] : (first.county ?? "").split("|").filter(Boolean);
  if (counties.length && theirs.length && !counties.some((c) => theirs.includes(c))) return;
  return { id: first.id, city: found.runs?.city, say: found.runs?.say };
}
/** "Mendota schools" is taken for the district of that name. Whoever asked by the town's name hears in which other ones its people live. */
async function besides(env: Databases, district: Place, query: string): Promise<string | undefined> {
  const name = normalize(district.name), said = ` ${normalize(query)} `, words = name.split(" ").slice(0, 4);
  if (district.kind !== "school" || said.includes(` ${name} `)) return;
  const ids = words.flatMap((_, i) => ["", "-town", "-township"].map((kind) => `${district.id.split("/")[0]}/${words.slice(0, i + 1).join("-")}${kind}`));
  const { results } = await env.DB_us.prepare(
    "SELECT id,name FROM places WHERE id IN (SELECT value FROM json_each(?)) AND kind IN ('city','town') AND active=1",
  )
    .bind(JSON.stringify(ids))
    .all<{ id: string; name: string }>();
  for (const town of results.filter((t) => said.includes(` ${normalize(t.name)} `)).sort((a, b) => b.id.length - a.id.length)) {
    const say = theOthers(town.name, (await livedIn(env.DB_us, town.id)) ?? [], district.id);
    if (say) return say;
  }
}
/** A town in New England can run its own schools up to the 6th or 8th grade, and belong to a district with its neighbors for the rest. */
export async function besideItsOwn(env: Databases, b: Book): Promise<string | undefined> {
  if (!["city", "town"].includes(b.kind) || b.system) return;
  const lived = await livedIn(env.DB_us, b.id, true);
  // Westlake in Texas has one school of its own, and its homes are in three districts.
  return lived && (lived.some((d) => d.id === b.id) ? theOthers(b.name, lived, b.id) : toldAll(b.name, lived))?.replace(/(?<=\b[Tt]he )town(?=’s own school system)/g, b.kind);
}
/** Opens the place that holds the number: its own, the district that runs its schools, or its county. */
export async function holding(env: Databases, id: string, topic: Topic, city = "", asked?: Plain["period"]) {
  const b = await open(env, id, city || (topic.up === "schools" ? "*" : ""), asked);
  if (b) await topic.load?.(env, b);
  if (!b) return { b };
  // One of New York City's five counties. The city runs nearly everything there, and it reports for all five at once.
  const own = tell(b, topic, "level");
  const run = b.fact("run-by");
  if (own && !(own.lacks && run)) return { b, runs: topic.up === "schools" ? await besideItsOwn(env, b) : undefined };
  b.missed = false;
  const runner = run && (await open(env, "ny/new-york", topic.up === "schools" ? "*" : "", asked));
  if (runner) await topic.load?.(env, runner);
  if (runner && tell(runner, topic, "level"))
    return { b: runner, runs: `${runner.name} runs this for ${b.name}. The number is for the whole city.` };
  if (topic.up === "schools" && ["city", "town", "county"].includes(b.kind)) {
    const other = await schools(env, b);
    const s = other && other.id !== b.id ? await open(env, other.id, other.city, asked) : undefined;
    // Even when it has no number here, the district is the one to ask.
    if (s) return { b: s, runs: other!.say };
  }
  if (topic.up === "county" && ["city", "town"].includes(b.kind) && b.place.county) {
    const county = mainCounty(b.id, b.place.county);
    const c = county ? await open(env, county, "", asked) : undefined;
    if (c && topic.tell(c)) return { b: c, runs: `This is counted for all of ${c.name}.` };
  }
  return { b };
}

/** What we do have on the same thing, when what was asked isn't here: for the place itself, or for its whole state. */
/** Who works for a town and what it owes says nothing about the state, nor the other way around. */
const ofItself = new Set("staff police-staff fire-staff pay police-pay fire-pay debt money-in".split(" "));
export async function closest(
  env: Databases,
  id: string,
  near: string,
  city = "",
): Promise<Told | undefined> {
  const topic = topicOf.get(near.replace(/-(?:over-time|now)$/, ""));
  if (!topic) return;
  const aspect =
    near.endsWith("-over-time") || (topic.overFirst && !near.endsWith("-now")) ? "change" : "level";
  const state = id.split("/")[0];
  // A state's scores say something about its schools. What a state spends on buses says nothing about a city's.
  const wide = id !== state && state !== "tribes" && topic.record !== "spending" && !ofItself.has(topic.id);
  for (const at of wide ? [id, state] : [id]) {
    const { b } = await holding(env, at, topic, city);
    const told = b && tell(b, topic, aspect);
    if (told && !told.lacks) return told;
  }
}

const kinds: [RegExp, string][] = [
  [/\b(?:school )?districts\b|\bschool systems\b/, "districts"],
  [
    /\bcounties\b|\bparishes\b|\b(?:which|what) (?:\w+ )?(?:county|parish)\b|\b(?:lowest income|highest income|largest|biggest|highest|lowest|most \w+) county\b/,
    "counties",
  ],
  [
    /\bcities\b|\bplaces\b|\bmunicipalities\b|\b(?:which|what|largest|biggest|most \w+) (?:(?:big|large|small|major|other|\w+ing) )?(?:city|place)\b/,
    "cities",
  ],
  [
    /\btowns\b|\btownships\b|\bvillages\b|\b(?:which|what) (?:(?:big|large|small) )?(?:town|township|village)\b/,
    "towns",
  ],
  [/\bstates\b|\b(?:which|what) state\b/, "states"],
];

/** For a number that isn't here, when no row says who has it. */
const uncounted = "We don’t know who counts it there.";
/** What we don't hold, when all we know about it is that it is narrower than something we do. */
export const narrower = "that for";
export type Asked = {
  id?: string;
  /** The place, when somebody has already looked for it. */
  located?: Resolution;
  /** The limit that rank and compare share. A list or a comparison reads thousands of rows, so it asks first. */
  analysis?: () => Promise<boolean>;
  /** The question box has no older search behind it, so it is told when a place's own page has the thing. */
  box?: true;
};
/** A levy is what the district itself decides to collect, and its plan says how much more that is. Why a bill rose is kept by town. */
const asksLevy = (query: string) => /\blev(?:y|ies)\b/i.test(query) && asksPlan(query) && !/\bwhy\b/i.test(query);
/** "Who represents Fargo in Washington DC" is about Fargo. */
export const aboutWhere = (typed: string) => {
  // "For a school project" says nothing about schools.
  const query = typed
    .replace(/\bst\.? joe county\b/i, "St. Joseph County")
    // "Out of reach for a teacher" says who somebody is, and asks about no school.
    .replace(/\b(?:for|as) an? (?:\w+ )?(?:teacher|nurse|cop)(?:['’]?s)?(?: salary| pay| wages?)?\b/i, " ")
    .replace(
      /,? (?:it['’]?s )?for (?:a |an |my |the |our )?(?:(?:school|class|college|homework|history|\w+ grade) )*(?:project|paper|report|essay|assignment|homework)\b/i,
      " ",
    );
  // How high the Mississippi is at Memphis says nothing about the state of that name.
  const wet = query.replace(waters, (_, river, lake) => river ?? lake);
  // The tax bill of a home in Philadelphia is about Philadelphia, also when somebody asks about the part for the schools.
  // "The college town" says which Athens, and asks about no degree.
  const wetter = wet.replace(/\bcollege town\b/gi, " ");
  const dry =
    /\bschools?\b/i.test(wetter) && homeBill(wetter) && !asksLevy(wetter) ? wetter.replace(/\bschools?\b/gi, " ") : wetter;
  return /\b(?:represent\w*|congress\w*|senators?)\b/i.test(dry)
    ? dry.replace(/(?<=\S )in (?:the )?(?:washington(?:,? d\.?c\.?)?|d\.?c\.?)(?![a-z])/i, " ")
    : dry;
};
/** "We're outside Marquette in the county": the city plows no road there. */
const outside =
  /\b(?:outside (?:of )?(?:the )?(?:city|town|village)(?: limits)?|unincorporated|not in (?:the )?(?:city|town) limits|(?:out |live |are |re |am )in the county|outside (?:of )?\w+(?: \w+)? in the county)\b/i;
async function inCounty(env: Databases, query: string, located: Resolution): Promise<Resolution> {
  const [town] = located.places;
  if (!town || !["city", "town"].includes(town.kind) || located.pair || !outside.test(normalize(query)))
    return located;
  const county = town.county ? mainCounty(town.id, town.county) : undefined;
  const place =
    county &&
    (await env.DB_us.prepare("SELECT id,name,kind,county FROM places WHERE id=?")
      .bind(county)
      .first<Place>());
  return place ? { ...located, places: [place], sure: true } : located;
}
/** Whether it asks where a home's property tax goes, or why it rose. Those are kept by town, and never by school district. */
const homeBill = (query: string) => {
  const { text } = plainly(query);
  return ["receipt", "property-tax-why"].some((id) => {
    const t = topicOf.get(id)!;
    return (t.surely?.test(text) || t.words.test(text)) && !t.not?.test(text);
  });
};
/** Rivers and lakes that are called like a state or a town. */
const waters =
  /\b(?:(?:the )?(?:mississippi|missouri|ohio|colorado|arkansas|connecticut|delaware|tennessee|kansas|illinois|iowa|wisconsin|minnesota|alabama|hudson|potomac|columbia|savannah|sacramento|susquehanna|rio grande|east|snake|platte) (river)|(lake) (?:michigan|superior|erie|huron|ontario|champlain|mead|powell|okeechobee|pontchartrain))\b(?! (?:county|falls|city|heights|beach|township|parish|school))/gi;
const oneSchools = unheld.find((u) => u.id === "one-school")!;
/** What a question is about, once its place is known. A few words after an answer, such as "the big one", are no question, so
    only the patterns read them. */
export function about(query: string, found: Resolution, { law = true, few = false } = {}) {
  const names = [
    ...(found.terms ?? []),
    ...found.places.slice(0, 2).flatMap((p) => [
      normalize(p.name),
      normalize(p.name.replace(/['’]s\b/g, "")),
      // "Big Sandy ISD in Upshur County" says which Big Sandy it is.
      ...(p.kind === "school"
        ? (p.county ?? "").split("|").map((c) => c.split("/").at(-1)!.replaceAll("-", " "))
        : []),
    ]),
  ].flatMap((n) => [n, n.replace(/ (?:schools?|school district|county|[iu]?sd|city)$/, "")]);
  const plain = plainly(found.said ?? query, new Set(names.flatMap((n) => n.split(" "))));
  if (!law) delete plain.law;
  const kind = found.places[0]?.kind ?? "";
  const seen = subjectOf(plain, names, kind);
  const said = found.said ?? query;
  const read =
    // "How many kids go to Mountain View High" is about one school, and the number of the whole district is what we have.
    few || !law || (found.school && seen.topic?.up === "schools")
      ? seen
      : agree(
          seen,
          [said, ...partsOf(said)].map((part) => {
            const words = wordsOf(part, names);
            // "Vincennes schools" is the name of a district, and without it "are they any good" lacks what it is about.
            return kind === "school" &&
              words.length > 1 &&
              words.length < 5 &&
              !words.some((w) => /^school/.test(w))
              ? [...words, "schools"]
              : words;
          }),
          kind,
          ahead(query) || decided(query),
        );
  if (read.guess) plain.guess = true;
  if (
    read !== seen &&
    (seen.leftover.length > 0 || (seen.topic ?? seen.no)?.id !== (read.topic ?? read.no)?.id)
  )
    plain.heard = true;
  if (read.law && law && !plain.law) {
    plain.law = read.law;
    read.topic = topicFor(read.law);
  }
  // Nothing here is about one school. What its whole district counts is still worth saying.
  return !found.school || read.no || read.topic?.up === "schools"
    ? { names, plain, ...read }
    : { names, plain, ...read, topic: undefined, leftover: [], no: oneSchools };
}
/** What a school district plans to raise is for one school year. Somebody who asks about 2024 or 2029 hears that first, and got the plan
    for 2026-27 without a word. Here, because a question gets to that plan in more than one way. */
export function ofItsYear(s: Straight | undefined): Straight | undefined {
  const [t, asked] = [s?.told, s?.plain?.period];
  if (!s || !t?.as_of || !asked || t.topic.id !== planTopic.id) return s;
  const [first, last] = t.as_of.split("-");
  if ([t.as_of, first, last && first.slice(0, 2) + last].includes(asked.year)) return s;
  const instead = `We don’t have a plan for ${asked.said}. This one is for ${t.as_of}.`;
  return { ...s, told: { ...t, instead: [instead, t.instead].filter(Boolean).join(" "), is: { ...t.is, period_asked: asked.said } } };
}
export async function straight(
  env: Databases,
  query: string,
  asked: Asked = {},
): Promise<Straight | undefined> {
  const s = ofItsYear(await read(env, query, asked));
  const runs = [ranBy(s?.located), s?.runs].filter(Boolean).join(" ");
  return s && { ...s, ...(runs && { runs }) };
}
/** When the place they were on decided, or their state, the others of that name are still offered. */
const othersOf = (found: Resolution) =>
  found.places.length < 2
    ? []
    : found.sure && found.home
      ? found.places.slice(1, 2)
      : found.sure && !["place", "visitor"].includes(found.by ?? "")
        ? []
        : found.places.slice(1);
async function read(env: Databases, query: string, asked: Asked): Promise<Straight | undefined> {
  const stop = asked.box ? rules(query) : guard(query);
  if (stop) return stop;
  const there = aboutWhere(query);
  const located = asked.located
    ? asked.located
    : asked.id
      ? { places: [{ id: asked.id, name: "", kind: "" }] as Place[] }
      : await locate(env.DB_us, there);
  const found = asked.id ? located : await inCounty(env, query, located);
  const sure = found.places[0];
  const less = sure && !sure.id.includes("/schools/") ? withoutThem(query) : undefined;
  if (less) {
    if (sure.id.startsWith("wa/")) {
      const { plain } = about(aboutWhere(less.rest), found);
      const told = await forPlace(env, sure.id, spendingWithout(less.lines), "level", { plain });
      if (told?.told) return { ...told, others: othersOf(found), located: found, plain };
    }
    const s = await read(env, less.rest, asked);
    const { value, about: roughly, careful } = s?.told?.is ?? {};
    const still = (value !== undefined || roughly || careful) && stillIn(less.names, s!.told!.line);
    return still ? { ...s!, told: { ...s!.told!, instead: [still, s!.told!.instead].filter(Boolean).join(" ") } } : s;
  }
  let meant = about(there, found);
  // "Seattle utilities" is only the name and the word.
  const power = onPower(query);
  if (sure?.id.startsWith("wa/") && (power || onUtilities(query) || onlyUtilities(meant.text))) {
    const told = await forPlace(env, sure.id, utilitySpending(power), "level", { plain: meant.plain });
    if (told?.told) return { ...told, others: othersOf(found), located: found, plain: meant.plain };
  }
  let { plain } = meant;
  const { names } = meant;
  // "How much is the Wantagh school tax levy going up": the district's own plan says it, before the reasons why a bill can rise.
  if (sure?.kind === "school" && asksLevy(query)) {
    const told = await forPlace(env, sure.id, planTopic, "level");
    if (told?.told) return { ...told, others: othersOf(found), located: found, plain };
    // Without a plan it is about the bill, and that is kept by town.
    const less = query.replace(/\bschools?\b/gi, " "), town = await locate(env.DB_us, aboutWhere(less));
    if (homeBill(query) && town.places.length && town.places[0].kind !== "school" && !town.missing) return read(env, less, { ...asked, located: town });
  }
  if (plain.law) {
    const told = await lawOf(env, query, plain.law, found);
    // What the law says now is known. Whether somebody raised it, or will, isn't.
    if (told?.told && (decided(query) || ahead(query)))
      told.told.instead = [
        decided(query)
          ? "We don’t have what was decided. This is what holds now."
          : "Nobody can say yet. This is what is known.",
        told.told.instead,
      ]
        .filter(Boolean)
        .join(" ");
    if (told) return { ...told, law: plain.law, others: othersOf(found), located: found, plain };
    // Nobody has read that state's law yet. Then it is one of the things we don't hold.
    meant = about(there, found, { law: false });
    ({ plain } = meant);
  }
  const { no, leftover, text } = meant;
  const kindSaid = kinds.find(([words]) => words.test(text))?.[1];
  // "Which big city spends the most" is about cities, and not about what one of them spends the most on.
  const topic = meant.topic?.id === "biggest" && kindSaid && !no ? topicOf.get("spending") : meant.topic;
  if (sure?.kind === "school" && asksPlan(query)) {
    const told = await forPlace(env, sure.id, planTopic, "level");
    if (told?.told) return { ...told, others: othersOf(found), located: found, plain };
  }

  const later = topic && !no && sure && !found.pair && (await notYet(env, query, topic, found, plain));
  if (later) return { ...later, located: found, plain };

  // The most and the least of something, in a state or in the country.
  const size = /\b(?:largest|biggest|most populous|most populated)\b/.test(query.toLowerCase());
  if (size && sure?.kind === "state" && kindSaid !== "states" && (!topic || topic.id === "people") && !no) {
    const told = await largestOf(env, sure.id, /\bcount(?:y|ies)\b/.test(text) ? "counties" : "cities");
    if (told) return { kind: "answer", told, topic: told.topic, aspect: "list", located: found, plain };
  }
  const listing =
    (superlative.test(query.toLowerCase()) ||
      (kindSaid && moving.test(query.toLowerCase()) && ["people", "students"].includes(topic?.id ?? ""))) &&
    topic?.subject &&
    (!sure || sure.kind === "state" || sure.kind === "country");
  const said = kindSaid;
  if (listing && (said || (sure?.kind === "state" && !/\bspending (?:the )?most\b/.test(text)))) {
    const place = sure?.kind === "state" && said !== "states" ? sure.id : "us";
    const heard = whichOnes(query);
    const lost =
      /\b(?:losing|shrinking)\b/i.test(query) ||
      (topic.subject === "growth" && /\b(?:lost|lose|shr[aiu]nk\w*|fewer|dying)\b/i.test(query));
    const order = lost || least.test(query.toLowerCase()) ? "least" : "most";
    const has = subjects.find((x) => x.id === topic.subject)!.kinds;
    const of =
      said ??
      (topic.id === "tax-bill"
        ? "counties"
        : has.includes("school")
          ? "districts"
          : has.includes("city")
            ? "cities"
            : "counties");
    const min = heard?.min;
    const tail = `${order}-${heard?.big && !min ? "big-" : ""}${of}${min && sizes.has(min) ? "-over-" + min : ""}`;
    if (asked.box && place === "us" && of !== "states")
      return { kind: "choose", topic, aspect: "list", located: found, plain, perState: true };
    // Over the limit the older search still has its plain answer.
    if (asked.analysis && !(await asked.analysis())) return;
    const told = await listOf(env, place, topic, tail, { min, limit: heard?.limit });
    if (told) return { kind: "answer", told, topic, aspect: "list", located: found, plain };
  }
  if (found.pair && topic?.subject) {
    const told = await pairOf(
      env,
      found.pair.map((p) => p.id),
      topic,
      wantsLess.test(query),
    );
    if (told) return { kind: "answer", told, topic, aspect: "pair", located: found, plain };
  }
  if (!sure || (found.missing && !found.correction)) {
    // What we don't hold, we hold for no place.
    if (no && !found.missing && !no.record)
      return {
        kind: "missing",
        located: found,
        plain,
        missing: { id: no.id, what: no.what, record: "", door: anywhere(no.id) },
      };
    return topic || no ? { kind: "choose", topic, no, located: found, plain } : undefined;
  }
  if (found.pair && !no && !leftover.length) {
    // A county's police don't serve the cities in it, so their crimes can't stand beside a city's. Each still has its own number.
    const one = asked.box && topic && (await forPlace(env, sure.id, topic, "level", { plain }));
    // "Keene's tax rate or Claremont's": a no about the first one says more than that we don't have that.
    if (one?.kind === "missing") return { ...one, located: { ...found, pair: undefined }, plain };
    if (!one || !one.told || one.told.lacks) return;
    one.told.instead = ["We can’t compare these two on that.", one.told.instead].filter(Boolean).join(" ");
    return { ...one, others: found.pair.slice(1), located: { ...found, pair: undefined }, plain };
  }

  const others = othersOf(found);
  if (no || (topic && leftover.length)) {
    const b = await open(env, sure.id, found.runs?.city);
    if (!b) return;
    // Washington and a few lit places do hold some of these, in files of their own.
    const own = no && (await lit(env, b, no));
    const item = await itemOn(env, b, query).catch(nothing);
    if (item) return { ...itself(b, item), located: found, plain };
    if (own === "entries" && !asked.box) return;
    if (no)
      return {
        ...(await notHeld(env, b, no, text)),
        ...(no.schools && found.runs && { runs: found.runs.say }),
        others,
        topic,
        located: found,
        plain,
        leftover: rest(text, undefined),
        ...(own && { maybe: true as const }),
      };
    return {
      kind: "missing",
      book: b,
      others,
      topic,
      located: found,
      plain,
      leftover,
      missing: {
        id: "narrower",
        what: narrower,
        record: "",
        near: topic!.id,
        ...(meant.near && { fits: true as const }),
        door: await doorOf(env, b, "narrower"),
      },
    };
  }
  if (!topic)
    return leftover.length
      ? undefined
      : { kind: "place", located: found, plain, others, runs: found.runs?.say ?? (await besides(env, sure, query)) };

  const told = await forPlace(env, sure.id, topic, aspectOf(query, plain, topic, names), {
    city: found.runs?.city,
    plain,
    analysis: asked.analysis,
  });
  if (found.school && told?.told)
    told.told.instead = ["We have the whole district, not one school.", told.told.instead]
      .filter(Boolean)
      .join(" ");
  return (
    told && {
      ...told,
      runs: found.runs?.say ?? told.runs ?? whose(sure, query, topic) ?? (topic.up === "schools" ? await besides(env, sure, query) : undefined),
      others,
      located: found,
      plain,
    }
  );
}

/** "Will rent go down?" and "did they raise the tax?": nobody has counted the one, and the other is a decision and no number.
    The newest number we have stands beside it, under its own question. */
async function notYet(
  env: Databases,
  query: string,
  topic: Topic,
  found: Resolution,
  plain: Plain,
): Promise<Straight | undefined> {
  const coming = ahead(query);
  // "Did the county raise my taxes?" asks what changed on one's own bill and who is on it, and that has an answer of its own.
  const raised =
    decided(query) && !(topic.id === "property-tax-why" && /\b(?:my|our)\b|^\W*who\b/i.test(query));
  if (!coming && !raised) return;
  // What voters did about borrowing is a record of its own.
  if (!coming && /\bvoters?\b/i.test(query)) return;
  const { b, runs } = await holding(env, found.places[0].id, topic, found.runs?.city);
  if (!b) return;
  const year =
    coming && plain.period && +plain.period.year.slice(0, 4) > new Date().getUTCFullYear()
      ? plain.period.said
      : "";
  const near = topic.id === "property-tax-why" || topic.id === "receipt" ? "tax-bill" : topic.id;
  return {
    kind: "missing",
    book: b,
    topic,
    aspect: "level",
    runs,
    others: ["place", "visitor"].includes(found.by ?? "") || !found.sure ? found.places.slice(1) : [],
    missing: {
      id: coming ? "ahead" : "decided",
      what: "",
      says: coming
        ? `${year ? `We don’t have ${year}, and nobody` : "Nobody"} can say yet.`
        : "We don’t have what was decided.",
      record: coming ? "" : "laws",
      near: near + "-now",
      door: coming ? undefined : await doorOf(env, b, "decisions", "laws"),
    },
  };
}

/** A dated item of the place's own file that answers by itself. Its title is ours, and it has no address of its own. */
function itself(b: Book, item: NonNullable<Awaited<ReturnType<typeof itemOn>>>): Straight {
  const topic = topicOf.get("property-tax")!;
  const told: Told = {
    question: `${item.title} in ${b.name}`,
    say: item.text,
    as_of: item.date.slice(0, 4),
    source: { name: item.publisher, url: item.url, page: publicBase + "/" + item.source },
    topic,
    aspect: "level",
    is: {
      place: b.id,
      subject: `taxes:${item.id}`,
      asks: "level",
      covers: `only ${item.title.toLowerCase()}`,
    },
    link: "",
  };
  return { kind: "answer", book: b, topic, aspect: "level", told };
}

/** What the state's law says, or the sales tax, for the place in a question. The law holds in every town of the state, so it
    also answers for one we don't know by name. Nothing, when nobody has read that state's law yet. */
async function lawOf(
  env: Databases,
  query: string,
  law: AboutTax,
  found: Resolution,
): Promise<Straight | undefined> {
  const topic = topicFor(law);
  const about = async (id: string) => {
    const s = await forPlace(env, id, topic, "level");
    return s?.told ? s : undefined;
  };
  if (found.pair) {
    const both = (await Promise.all(found.pair.map((p) => about(p.id)))).filter((s) => !!s);
    if (both.length < 2) return;
    const [a, b] = both.map((s) => s.told!);
    const names = both.map((s) => s.book!.name);
    const told: Told = {
      ...a,
      question: `${a.question.slice(0, -1)}, and in ${names[1]}?`,
      say: law.sales ? `${a.say} ${b.say}` : `${names[0]}: ${a.say} ${names[1]}: ${b.say}`,
      line: undefined,
      aspect: "pair",
      is: { place: `${a.is.place}|${b.is.place}`, subject: topic.id, asks: "pair", covers: a.is.covers },
      link: "",
    };
    return { kind: "answer", book: both[0].book, topic, aspect: "pair", told };
  }
  const [sure] = found.places;
  if (!sure || (found.missing && !found.correction)) {
    const { results } = await env.DB_us.prepare("SELECT id,name FROM places WHERE kind='state'").all<Place>();
    const text = ` ${normalize(query)} `;
    const [state] = results
      .filter((s) => text.includes(` ${normalize(s.name)} `))
      .sort((a, b) => b.name.length - a.name.length);
    const s = state && (await about(state.id));
    if (s)
      return {
        ...s,
        runs: `We don’t know a town by that name, so this is for all of ${state.name}.`,
      };
    return sure || found.missing ? undefined : { kind: "choose", topic };
  }
  const s = await about(sure.id);
  if (!s) return;
  // Two towns with one name in the same state have the same law. Their sales tax can differ.
  const others = found.sure
    ? []
    : found.places.slice(1).filter((p) => law.sales || p.id.split("/")[0] !== sure.id.split("/")[0]);
  return { ...s, others };
}

/** What a program can bring in needs only somebody to start it, and that is worth saying before who else has it. */
async function easy(env: Databases, id: string, record?: string) {
  if (!record || !["meetings", "officials", "laws"].includes(record)) return "";
  const card = await cardFor(env.ASSETS, id).catch(() => undefined);
  return card?.easy?.includes(record as never)
    ? `It can be here in ${record === "laws" ? "a quarter of an hour" : "five minutes"}. A program reads it from the place’s own meeting system, and an AI agent only has to start it.`
    : "";
}

/** One of the things we don't hold, for one place. */
const programs = new Set(["minutes", "decisions", "council"]);
export async function notHeld(env: Databases, given: Book, no: Unheld, text = ""): Promise<Straight> {
  // The district is the one to ask about schools, and a school board isn't the city's council.
  const board =
    ["minutes", "decisions", "council"].includes(no.id) && /\bschool (?:board|committee)\b/.test(text);
  const taught =
    (no.schools || board) && given.kind !== "state"
      ? await holding(env, given.id, topicOf.get("students")!, given.system)
      : undefined;
  // A state's law is the state's, also when somebody asks in a town of it.
  const lawful =
    no.id === "state-law" && given.kind !== "state" ? await open(env, given.id.split("/")[0]) : undefined;
  const b = taught?.b ?? lawful ?? given;
  // Somebody whose fence is too high isn't helped by a program that reads votes in a quarter of an hour.
  const soon = programs.has(no.id) ? await easy(env, b.id, no.record) : "";
  return {
    kind: "missing",
    book: b,
    ...(taught?.runs && { runs: taught.runs }),
    missing: {
      id: no.id,
      what: no.what,
      say:
        no.id === "council" && b.kind === "county" && /\bmayor\b/.test(text)
          ? "Most counties are led by an elected board, not a mayor."
          : soon || (no.id === "council" && b.fact("run-by")?.say) || no.say,
      ...(soon && { easy: true as const }),
      record: no.record ?? "",
      near: no.near,
      door: await doorOf(
        env,
        b,
        no.id,
        no.record,
        no.id === "everyday" ? undefined : "We don’t know whose job it is.",
      ),
    },
  };
}

/** One subject for one place. A typed question and an address both end here, so they can't differ. */
export async function forPlace(
  env: Databases,
  id: string,
  topic: Topic,
  aspect: Aspect,
  { city, plain, analysis }: { city?: string; plain?: Plain; analysis?: () => Promise<boolean> } = {},
): Promise<Straight | undefined> {
  const { b, runs } = await holding(env, id, topic, city, plain?.period);
  if (!b) return;
  const told =
    aspect === "compared" && (!analysis || (await analysis()))
      ? ((await beside(env, b, topic)) ?? tell(b, topic, "level", plain))
      : tell(b, topic, aspect === "compared" ? "level" : aspect, plain);
  const base = { book: b, topic, aspect, runs };
  if (!told && topic.up === "schools" && ["city", "town"].includes(b.kind) && !b.system) {
    const teach = await teachIn(env.DB_us, b.id);
    if (teach && (teach.length > 1 || (await livedIn(env.DB_us, b.id)))) return { kind: "choose", topic, located: { places: teach, city: b.id } };
  }
  if (!told && topic.law)
    return notHeld(
      env,
      b,
      unheld.find((u) => u.id === topic.id) ?? unheld.find((u) => u.id === "home-tax-rules")!,
    );
  // The two bills of one home say why, and no record does.
  if (!told && topic.id === "property-tax-why")
    return {
      ...base,
      kind: "missing",
      missing: {
        id: "why",
        what: "",
        says: "The records say how much, and not why.",
        record: "",
        near: "tax-bill-now",
        door: await doorOf(env, b, "home-tax-rules"),
      },
    };
  // Philadelphia prints its rate on its own page, and our record of it is a sentence and no number.
  if (!told && topic.id === "tax-rate") {
    const item = await rateItem(env, b.id).catch(nothing);
    if (item) return itself(b, { ...item, score: 1 });
  }
  if (!told) {
    return {
      ...base,
      kind: "missing",
      missing: {
        id: topic.id,
        near: topic.id,
        what: topic.id === "congress" ? "the members of Congress for" : "a number on this for",
        record: topic.record,
        door: await doorOf(env, b, topic.id, topic.record, uncounted),
      },
    };
  }
  // A line that isn't in the file, or that nobody reported, isn't an answer. It is something to ask for.
  if (told.lacks && !told.is.value)
    return {
      ...base,
      kind: "missing",
      told,
      missing: {
        id: topic.id,
        what: "",
        record: told.lacks,
        door: await doorOf(env, b, topic.id, told.lacks, uncounted),
      },
    };
  return { ...base, kind: "answer", told };
}

/** Says if this place's own file may hold what we usually don't: as entries, such as votes and names, which the older search
    reads, or as figures, which count only when that search has a use for every word. */
async function lit(env: Databases, b: Book, no: Unheld): Promise<"entries" | "figures" | undefined> {
  if (b.id === "wa" && ["one-tax", "sales-tax"].includes(no.id)) return "entries";
  if (b.place.state === "wa" && inWashington.has(no.id)) return "entries";
  if (!no.record) return;
  const card = await cardFor(env.ASSETS, b.id).catch(nothing);
  const own = (card?.squares as Record<string, { own?: string }> | undefined)?.[no.record]?.own === "loaded";
  return own
    ? ["laws", "officials", "meetings", "elections"].includes(no.record)
      ? "entries"
      : "figures"
    : undefined;
}
const inWashington = new Set(
  "traffic murder shootings vehicle-theft one-crime results drugs lawsuits vendors pensions budget governor audit decisions".split(
    " ",
  ),
);
export { first, manyOf, type Subject };
