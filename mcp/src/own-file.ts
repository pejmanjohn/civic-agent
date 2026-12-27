import { next, placeOf, type Answer } from "./answer.ts";
import { called, count, money, topicOf } from "./asks.ts";
import type { Book } from "./book.ts";
import { cardFor } from "./cards.ts";
import { publicBase } from "./config.ts";
import { day } from "./congress.ts";
import type { Databases } from "./data.ts";
import { settled, type Loose } from "./find.ts";
import { normalize } from "./lookup.ts";
import { month, sentences } from "../../site/src/country/words.ts";
import { searched } from "./place.ts";
import {
  bondVotes,
  byName,
  plannedFor,
  stateNumber,
  type StateNumber,
  type Votes,
} from "./state-numbers.ts";
import { linkTo } from "./straight.ts";
import { oneTax } from "./taxes.ts";
import { filler, lacking, type Period } from "./wording.ts";
import { nothing } from "./steady.ts";

/* Some places have a file of their own, with more in it than the national records: Seattle's murders, a vote in Amherst. The
   older search finds it, as it does for find_data. In the box it becomes one number, or the newest entry that fits.

   That search is made to offer whatever is near, and a page can't say "here is something near". So this takes only the
   place's own file, of the kind that was asked for, whose own name has a word of the question. A budget line about shelters
   isn't a count of homeless people, and a senator isn't the governor. Where we have a name for the thing, the search gets that
   name and not the person's words, so every way of asking finds the same number, and so does its address. */

type Row = {
  measure_id: string;
  category: string;
  period: string;
  period_type: string;
  value: number;
  unit: string;
  label: string;
  publisher: string;
  url: string;
  /** What we noted when we marked it as a likely mistake. */
  may_be_wrong?: string;
};
type Entry = {
  record: string;
  date: string;
  url: string;
  source_id: string;
  source_note: { title: string; text: string };
};
const upper = (s: string) => s[0].toUpperCase() + s.slice(1);

/** The kinds of record that can hold each thing. "How did Amherst vote on data centers" can be about its council. */
const kinds: Record<string, string[]> = {
  results: ["elections", "laws"],
  shootings: ["results"],
};
/** Our name for a thing, as the places' own files call it. Without one, the question itself is searched for. */
const names: Record<string, string> = {
  murder: "murder",
  shootings: "murder",
  budget: "approved budget",
  graduation: "graduation rate",
  math: "math",
  reading: "reading",
  "tax-rate": "property tax rate",
};
export const nameFor = (id: string) =>
  names[id] ?? (topicOf.has(id) ? called[id]?.replace(/^the /, "") : undefined);

/** These are in the name of every amount. "What do schools spend on each student" isn't about "Fire spending". */
const anyMoney =
  /^(?:spen[dt]\w*|cost\w*|paid|pays?|paying|fund\w*|amount\w*|bills?|taxe?s?)$/;
type Missing = {
  id: string;
  record: string;
  /** The year that somebody asked for. */
  asked?: Period;
};
/** What comes can be known: a state publishes a forecast. A budget for a coming year is found by its own line (`ofThatYear`). */
export const foretold = (query: string, asked?: Period) =>
  !asked && /\b(?:forecast\w*|projected|projections?|outlook)\b/i.test(query);
async function look(
  env: Databases,
  typed: string | undefined,
  b: Book,
  missing: Missing,
) {
  const coming = missing.id === "ahead";
  const records = coming
    ? ["budget", missing.record]
    : (kinds[missing.id] ?? (missing.record ? [missing.record] : []));
  // Why it rose and who gets it are no single line of a file. D.C.'s has a tax break for people over 65, and that answers neither.
  if (
    !records.length ||
    ["narrower", "property-tax-why", "receipt"].includes(missing.id)
  )
    return;
  const name = nameFor(missing.id);
  const words = name
    ? `${name} ${b.id}`
    : // The names that the records have for them.
      typed
        ?.replace(/\bbreak[- ]?ins?\b/gi, "burglary")
        .replace(
          /\b(?:car|auto) thefts?\b|\bstolen cars?\b/gi,
          "motor vehicle theft",
        );
  if (!words) return;
  const card = await cardFor(env.ASSETS, b.id).catch(nothing);
  const squares = (card?.squares ?? {}) as Record<string, { own?: string }>;
  if (!records.some((r) => squares[r]?.own === "loaded")) return;
  const itself = new Set(
    normalize(`${b.place.name} ${b.place.stateName} ${b.name} ${b.id}`).split(
      " ",
    ),
  );
  const asked = normalize(words)
    .split(" ")
    .filter(
      (w) =>
        w.length > 3 && !filler.has(w) && !itself.has(w) && !anyMoney.test(w),
    );
  const tax = oneTax(typed ?? "");
  const says = (text: string) => {
    if (tax && !tax.test(text)) return false;
    const all = normalize(text).split(" ");
    return asked.some((w) => all.some((x) => x.startsWith(w.slice(0, 5))));
  };
  // The question is counted once, where it is answered, and not by this search too.
  const quiet = {
    ...env,
    ASKS: { limit: async () => ({ success: false }) },
  } as Databases;
  // Nor does it compare anything, because that shares a limit and isn't used here.
  const ctx = {
    waitUntil: (p: Promise<unknown>) => void p?.catch?.(() => {}),
  } as ExecutionContext;
  const found = (await searched(quiet, words, {
    ctx,
    address: "",
    analysis: async () => false,
  }).catch(nothing)) as Loose | undefined;
  if (!found) return;
  const key = settled(found);
  const row = (found.reported as Row[] | undefined)?.find(
    (r) =>
      key &&
      r.measure_id === key.measure_id &&
      r.category === key.category &&
      r.period === key.period,
  );
  const fits =
    row &&
    // A number alone on a screen has no room for a doubt.
    !row.may_be_wrong &&
    !row.measure_id.startsWith("us/") &&
    row.measure_id
      .split("/")
      .slice(1, -1)
      .some((part) => records.some((r) => part.startsWith(r))) &&
    says(`${row.category} ${row.label}`) &&
    (!coming || foretold(typed ?? "", missing.asked)) &&
    // The city's part of a tax rate isn't the rate, and dollars are no rate at all.
    (!row.category ||
      /^(?:all|total|overall)\b/i.test(row.category) ||
      says(row.category)) &&
    !(
      missing.id === "tax-rate" &&
      row.unit === "usd" &&
      !/\brate\b|for each|per \$/i.test(row.label)
    );
  // A law about taxes isn't the rate either.
  const entry =
    fits || coming || missing.id === "tax-rate"
      ? undefined
      : ((found.entries as Entry[] | undefined) ?? []).find(
          (e) =>
            records.includes(e.record) &&
            !e.source_id.startsWith("us/") &&
            says(e.source_note.title),
        );
  return { found, named: !!name, row: fits ? row : undefined, entry };
}

/** Its first sentences say what is counted, and what isn't. As many as fit in a line. */
function meant(definition: string) {
  let said = "";
  for (const s of definition.split(/(?<=[.?!]) (?=[A-Z“"])/)) {
    if (said && said.length + s.length >= 200) break;
    said += (said && " ") + s;
  }
  return said;
}
const shown = (r: { unit: string }, v: number) =>
  r.unit === "usd"
    ? money(v)
    : r.unit === "percent"
      ? `${v}%`
      : r.unit === "index"
        ? String(v)
        : count(v);
const yearOf = (period: string) => period.replace("FY", "");
const titles: Record<string, (b: Book) => string> = {
  "school-score": (b) => `How does the state rate ${b.name}?`,
  "school-deficit": (b) => `Do the schools in ${b.name} have a deficit?`,
  "crimes-solved": (b) => `Violent crimes solved in ${b.name}`,
};
/** "How much does Boise plan to spend on police in 2027?" is what somebody taps. "The police budget in Boise" is a heading. */
function planned(b: Book, r: StateNumber, on = "") {
  const year = /\d{4}/.exec(r.period)?.[0];
  const past = year && +year < new Date().getFullYear();
  return `How much ${past ? "did" : "does"} ${b.name} plan to spend${on && ` on ${on}`}${year ? ` in ${year}` : ""}?`;
}
const THINGS: Record<string, string> = {
  police: "police",
  fire: "the fire department",
  parks: "parks",
  libraries: "libraries",
};
function told(id: string, r: StateNumber) {
  const [now, when] = [shown(r, Math.abs(r.value)), yearOf(r.period)];
  if (id === "school-deficit")
    return {
      word: r.value < 0 ? "Yes." : "No.",
      say: `They took in **${now}** ${r.value < 0 ? "less" : "more"} than they spent, in ${when}.`,
    };
  const before =
    r.before &&
    `, and ${shown(r, r.before.value)} in ${yearOf(r.before.period)}`;
  return {
    say: `**${now}**${r.unit === "index" ? " out of 100" : ""} in ${when}${before ?? ""}.`,
  };
}

/** The same number for an agent, with the key that finds it again. */
export async function stateFigure(
  env: Databases,
  typed: string,
  b: Book,
  missing: Missing,
) {
  const id = byName(missing.id, typed, b);
  const said = await fromState(env, typed, b, missing);
  if (!said) return;
  return figure(
    b,
    id,
    said,
    id === "bond-vote"
      ? undefined
      : await stateNumber(env, b, id, missing.asked),
  );
}
function figure(b: Book, id: string, said: Answer, r?: StateNumber) {
  const {
    definition: _,
    before: __,
    missed: ___,
    ...row
  } = r ?? ({} as Partial<StateNumber>);
  return {
    subject: id,
    question: said.question,
    summary: [
      said.instead,
      said.word,
      said.say?.replaceAll("**", ""),
      said.line,
      said.cannot,
    ]
      .filter(Boolean)
      .join(" "),
    ...(r && {
      reported: [{ government_id: b.id, ...row }],
      next: {
        name: "get_figures",
        arguments: {
          government_id: b.id,
          measure_id: r.measure_id,
          category: r.category,
          period_type: r.period_type,
          period: r.period,
        },
      },
    }),
    answer_page: publicBase + said.link,
  };
}

/** The number of exactly the year that somebody asked for, from the place's own budget or its state's file, when the country's
    file has only other years. The address of its subject shows another year, so it leads to the place. */
export async function budgetOf(env: Databases, b: Book, asked?: Period) {
  const r = await plannedFor(env, b, "budget", asked);
  if (!r || r.missed || !r.measure_id.startsWith(b.id + "/")) return;
  const answer = numberFrom(b, "budget", r, linkTo(b.id, "budget"));
  answer.line = [`Adopted budget. ${r.label}.`, answer.line].filter(Boolean).join(" ");
  return { answer, figure: figure(b, "budget", answer, r) };
}

export const asksBudget = (query: string) =>
  /\bbudget\b/i.test(query) && !/\b(?:proposed|draft|gap|deficit|cuts?|hearing|shortfall|per|versus|vs|compared|change|increase|decrease)\b/i.test(query);

export async function ofThatYear(
  env: Databases,
  b: Book,
  id: string,
  asked: Period,
) {
  const line = await plannedFor(env, b, id, asked);
  const r = line ?? (await stateNumber(env, b, id, asked));
  if (!r || r.missed) return;
  const answer: Answer = {
    ...numberFrom(b, id, r, `/${b.id}`),
    ...(line?.category && {
      question: planned(b, line, THINGS[id] ?? line.category.toLowerCase()),
      line: `Counted under “${line.label}”.`,
    }),
  };
  return { answer, figure: figure(b, id, answer, r) };
}

/** What a state's own file has for exactly this thing, in the box and at its address. */
export async function fromState(
  env: Databases,
  typed: string | undefined,
  b: Book,
  missing: Missing,
): Promise<Answer | undefined> {
  const id = byName(missing.id, typed, b);
  const votes = id === "bond-vote" ? await bondVotes(env, b) : undefined;
  if (votes)
    return {
      ...baseFor(b, missing.id, linkTo(b.id, id)),
      ...tellVotes(votes, b, typed),
    };
  const r = await stateNumber(env, b, id, missing.asked);
  return (
    r && {
      ...numberFrom(b, id, r, linkTo(b.id, id)),
      ...(r.missed && { instead: lacking(missing.asked!.said) }),
    }
  );
}
function baseFor(b: Book, id: string, link: string) {
  const place = placeOf(b);
  return {
    kind: "answer" as const,
    about: id,
    more: next(b, id, undefined, { related: true }),
    ...(place && { place }),
    link,
    picture: `/card${link}.png`,
  };
}
function numberFrom(b: Book, id: string, r: StateNumber, link: string): Answer {
  return {
    ...baseFor(b, id, link),
    question:
      titles[id]?.(b) ??
      (r.label === "Budgeted spending" ? planned(b, r) : `${r.label} in ${b.name}`),
    ...told(id, r),
    line: [
      r.reported &&
        `${count(r.reported)} were reported in ${yearOf(r.period)}.`,
      r.measure_id.includes("/sheriff_") &&
        "Cities with their own police aren’t in it.",
      meant(r.definition),
    ]
      .filter(Boolean)
      .join(" "),
    source: {
      name: r.publisher,
      url: r.url,
      page: `${publicBase}/${r.measure_id.split("/").slice(0, -1).join("/")}`,
    },
    as_of: yearOf(r.period),
  };
}
/** "Last month" and "on Tuesday" are about one vote, and ours can be an older one. */
const lately =
  /\b(?:last|this) (?:night|week|month|tuesday|spring|summer|fall|winter)\b|\byesterday\b|\btoday\b|\bjust (?:voted|passed|failed)\b|\bin (?:january|february|march|april|may|june|july|august|september|october|november|december)\b/i;
function tellVotes(
  { period, approved, down, publisher, url }: Votes,
  b: Book,
  typed = "",
) {
  const sum = (list: Votes["approved"]) =>
    money(list.reduce((n, p) => n + p.value, 0));
  const when = month(period);
  const all = [...approved, ...down];
  const [one] = all;
  // Somebody who asks about "the bond" means one of the last few years.
  const old = +period.slice(0, 4) < new Date().getFullYear() - 4;
  const other =
    !old &&
    lately.test(typed) &&
    Date.now() - Date.parse(`${period.slice(0, 7)}-28`) > 100 * 86400_000;
  return {
    question: `Did voters approve borrowing in ${b.name}?`,
    ...(old && { instead: `We have no vote on borrowing after ${when}.` }),
    ...(other && {
      instead: `We don’t have a vote from then. The newest we have is from ${when}.`,
    }),
    ...(!old &&
      !other &&
      (!approved.length || !down.length) && {
        word: approved.length ? "Yes." : "No.",
      }),
    say:
      approved.length && down.length
        ? `They approved up to **${sum(approved)}** and turned down ${sum(down)}, in ${when}.`
        : `They ${approved.length ? "approved" : "turned down"} up to **${sum(all)}**, in ${when}.`,
    line: [
      all.length > 3
        ? `There were ${all.length} questions.`
        : `It was for: ${all.map((p) => p.what).join("; ")}.`,
      all.length === 1 &&
        one.yes !== undefined &&
        one.no !== undefined &&
        `${count(one.yes)} voted for it and ${count(one.no)} against.`,
    ]
      .filter(Boolean)
      .join(" "),
    cannot:
      "It is the most that can be borrowed, and not money borrowed or spent.",
    source: { name: publisher, url, page: `${publicBase}/tx/elections` },
    as_of: when,
  };
}

const titleOf = (row: Row, b: Book) =>
  `${upper(row.category || row.label)} in ${b.name}`;
/** The number in the place's own file, for find_data. */
export async function ownFigure(env: Databases, b: Book, missing: Missing) {
  const got = nameFor(missing.id)
    ? await look(env, undefined, b, missing)
    : undefined;
  return got?.row && { found: got.found, question: titleOf(got.row, b) };
}

/** The same for the box and for an address, where there is no question that somebody typed. */
export async function fromOwnFile(
  env: Databases,
  typed: string | undefined,
  b: Book,
  missing: Missing,
  /** Its own address, when we have a name for it. */
  link?: string,
): Promise<Answer | undefined> {
  if (missing.id === "budget" && (!typed || asksBudget(typed))) {
    const budget = await budgetOf(env, b, missing.asked);
    if (budget) return budget.answer;
  }
  const { row, entry, named } = (await look(env, typed, b, missing)) ?? {};
  if (!row && !entry) return;
  const place = placeOf(b);
  const at = (named && link) || place?.link;
  const base = {
    kind: "answer" as const,
    about: missing.id,
    more: next(b, missing.id, undefined, { related: true }),
    ...(place && { place }),
    ...(at && { link: at, picture: `/card${at}.png` }),
  };
  if (row) {
    const value =
      row.unit === "usd"
        ? money(row.value)
        : row.unit === "percent"
          ? `${row.value}%`
          : count(row.value);
    const when = row.period.replace("FY", "");
    return {
      ...base,
      question: titleOf(row, b),
      say: `**${value}** in ${when}.`,
      ...(row.category && { line: `Counted under “${row.label}”.` }),
      source: {
        name: row.publisher,
        url: row.url,
        page: `${publicBase}/${row.measure_id.split("/").slice(0, -1).join("/")}`,
      },
      as_of: when,
    };
  }
  const [first] = sentences(entry!.source_note.text);
  return {
    ...base,
    question: entry!.source_note.title,
    say: first || `It is in the records of ${b.name}.`,
    line: `${b.name}, ${day(entry!.date)}.`,
    source: {
      name: `The records of ${b.name}`,
      url: entry!.url,
      page: `${publicBase}/${entry!.source_id}`,
    },
    as_of: day(entry!.date),
  };
}
