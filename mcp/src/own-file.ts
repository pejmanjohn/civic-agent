import { next, placeOf, type Answer } from "./answer.ts";
import { called, count, money, topicOf } from "./asks.ts";
import type { Book } from "./book.ts";
import { cardFor } from "./cards.ts";
import { publicBase } from "./config.ts";
import { day } from "./congress.ts";
import type { Databases } from "./data.ts";
import { settled, type Loose } from "./find.ts";
import { normalize } from "./lookup.ts";
import { its, month } from "../../site/src/country/words.ts";
import { searched } from "./place.ts";
import {
  bondVotes,
  byName,
  plannedFor,
  type Plan,
  stateNumber,
  type StateNumber,
  type Votes,
} from "./state-numbers.ts";
import { askId, linkTo, tell } from "./straight.ts";
import { oneTax } from "./taxes.ts";
import { filler, lacking, spell, type Period } from "./wording.ts";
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
};
type Entry = {
  record: string;
  date: string;
  url: string;
  source_id: string;
  source_note: { title: string; text: string };
};
const upper = (s: string) => s[0].toUpperCase() + s.slice(1);
const lower = (s: string) => s[0].toLowerCase() + s.slice(1);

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
const nameFor = (id: string) =>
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
/** "How much does Boise plan to spend on police in 2027?" is what somebody taps. "The police budget in Boise" is a heading. One fund
    of a city has the name that the city gives it: "How much is Portland’s General Fund budget for 2027?" */
function planned(b: Book, r: StateNumber & { whole?: boolean }, on = "") {
  const year = yearsIn(b)(r.period);
  const now = new Date().getFullYear();
  const past = +year.slice(0, 4) < now && +year.slice(-2) < now % 100;
  const name = r.label.replace(/ by (?:area|agency|department)\b.*$/, "");
  if (r.whole === false && !on)
    return `How much ${past ? "was" : "is"} ${its(b.name)} ${/^[A-Z]\w* [A-Z]/.test(name) ? name : lower(name)} for ${year}?`;
  return `How much ${past ? "did" : "does"} ${b.name} plan to spend${on && ` on ${on}`} in ${year}?`;
}
/** A school's money year 2027 is its school year 2026-27, and that is what people call it. */
const yearsIn = (b: Book) => (period: string) =>
  b.kind === "school" && /^FY\d{4}$/.test(period) ? `${+period.slice(2) - 1}-${period.slice(4)}` : yearOf(period);
const THINGS: Record<string, string> = {
  police: "police",
  fire: "the fire department",
  parks: "parks",
  libraries: "libraries",
};
function told(id: string, r: StateNumber, years = yearOf) {
  const [now, when] = [shown(r, Math.abs(r.value)), years(r.period)];
  if (id === "school-deficit")
    return {
      word: r.value < 0 ? "Yes." : "No.",
      say: `They took in **${now}** ${r.value < 0 ? "less" : "more"} than they spent, in ${when}.`,
    };
  const before =
    r.before &&
    `, and ${shown(r, r.before.value)} in ${years(r.before.period)}`;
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
function figure(b: Book, id: string, said: Answer, r?: StateNumber | Plan) {
  const {
    definition: _,
    before: __,
    missed: ___,
    whole: ____,
    most: _____,
    ...row
  } = (r ?? {}) as Partial<Plan>;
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

/* A budget is what a place plans to spend, and spending is what it spent. Whoever says "budget" gets the place's own newest one, and
   whoever says "spent" gets what was spent. */

/** Whether somebody says "budget" or asks what is planned. A budget hotel is a cheap one. */
export function asksBudget(typed = "") {
  const words = normalize(typed)
    .split(" ")
    .map((w) => spell(w, new Set()))
    .join(" ");
  return (
    /\bbudget(?:s|ed|ing)?\b|\bspending plans?\b|\bappropriations?\b|\bplan(?:s|ned|ning)? (?:to|on) (?:spend|spending)\b/.test(words) &&
    !/\bon an? (?:\w+ )?budget\b|\b(?:my|our|family|household|personal) budget\b|\bbudget (?:friendly|hotels?|motels?|inn|cars?|trucks?|rentals?|airlines?|travel|trip|wedding|meals?)\b/.test(words)
  );
}
/** The subjects that a budget answers as a whole. A part of it, such as the police, has a line of its own or none. */
const whole = new Set(["spending", "biggest", "budget"]);
export const ofBudget = (b: Book, id: string) =>
  whole.has(id) || (id === "per-student" && b.kind === "school") ? "budget" : Object.hasOwn(THINGS, id) ? `budget-${id}` : undefined;
/** At /id/boise/ask/budget-police: what it is about. */
export const budgetIn = (ask: string) =>
  ask === "budget" ? "budget" : ask.startsWith("budget-") && Object.hasOwn(THINGS, ask.slice(7)) ? ask.slice(7) : undefined;
/** What a definition says about the other numbers of its file, and nothing about this one. */
const aside = /^(?:Same funds as|Latest enacted version|Total appropriations for)\b[^.]*\. /;
/** The place's own newest budget, or the one of the year that somebody asked for. */
export async function ownBudget(env: Databases, b: Book, id: string, asked?: Period) {
  const ask = ofBudget(b, id);
  if (!ask) return;
  // Their school year 2026-27 is the money year 2027.
  const want = asked?.school && b.kind === "school" ? { said: asked.said, year: asked.year.slice(0, 2) + asked.year.slice(-2) } : asked;
  const then = want && (await plannedFor(env, b, id, want));
  const r = then ?? (await plannedFor(env, b, id));
  // What gets the most is only answered by a budget that lists its parts.
  if (!r || (id === "biggest" && !r.most)) return;
  const years = yearsIn(b);
  const link = linkTo(b.id, ask, then ? years(r.period) : "");
  const spent = tell(b, topicOf.get(ask === "budget" ? "spending" : id)!, "level");
  const answer: Answer = {
    ...baseFor(b, "budget", link),
    more: [
      ...(spent && !spent.lacks ? [{ question: spent.question, say: spent.say, link: spent.link }] : []),
      ...next(b, ask === "budget" ? "spending" : id, undefined, { related: true }),
    ],
    ...(asked && !then && { instead: lacking(asked.said) }),
    question: planned(b, r, r.category && (THINGS[id] ?? r.category.toLowerCase())),
    ...told(id, r, years),
    line: r.category
      ? `Counted under “${r.label}”.`
      : [r.most && `The largest part is “${r.most.name}”, with ${money(r.most.value)}.`, meant(r.definition.replace(aside, ""))].filter(Boolean).join(" "),
    source: sourceOf(r),
    as_of: years(r.period),
  };
  return { answer, figure: figure(b, "budget", answer, r), then: !!then };
}
/** Said over what was spent, when somebody asks for a budget that we don't have. The offers say it, too. */
export const noBudget = (b: Book, id: string, year: string) =>
  `We don’t have ${whole.has(id) ? `${its(b.name)} budget` : `what ${b.name} plans to spend on that`}. We have what was spent in ${year}.`;
export const saysNoBudget = /We don’t have [^.]*(?:budget|plans to spend on that)\. We have what was spent in [^.]*\./;

/** The number of exactly the year that somebody asked for, from the place's own budget or its state's file, when the country's
    file has only other years. A plan for a year that is over isn't what was spent in it. */
export async function ofThatYear(
  env: Databases,
  b: Book,
  id: string,
  asked: Period,
  typed?: string,
) {
  const coming = +asked.year.slice(0, 4) > new Date().getFullYear();
  if (coming || asksBudget(typed)) {
    const plan = await ownBudget(env, b, id, asked);
    if (plan?.then) return plan;
  }
  const r = await stateNumber(env, b, id, asked);
  if (!r || r.missed || isPlan(r)) return;
  const answer = numberFrom(b, id, r, linkTo(b.id, askFor(id), yearOf(r.period)));
  return { answer, figure: figure(b, id, answer, r) };
}

/** "crime-rate" is the address of how much crime there is. A thing without a subject of its own has its own name. */
const askFor = (id: string) => ((t) => (t ? askId(t, "level") : id))(topicOf.get(id));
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
      ...numberFrom(b, id, r, linkTo(b.id, id, missing.asked && !r.missed ? yearOf(r.period) : "")),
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
      (isPlan(r) ? planned(b, r) : `${r.label} in ${b.name}`),
    ...told(id, r),
    ...(isPlan(r) && { instead: "We don’t have what was spent. This is what is planned." }),
    line: [
      r.reported &&
        `${count(r.reported)} were reported in ${yearOf(r.period)}.`,
      r.measure_id.includes("/sheriff_") &&
        "Cities with their own police aren’t in it.",
      meant(r.definition),
    ]
      .filter(Boolean)
      .join(" "),
    source: sourceOf(r),
    as_of: yearOf(r.period),
  };
}
const sourceOf = (r: StateNumber) => ({
  name: r.publisher,
  url: r.url,
  page: `${publicBase}/${r.measure_id.split("/").slice(0, -1).join("/")}`,
});
/** New Jersey's list has what its towns plan. Where nobody counted what one spent, that is the closest there is. */
const isPlan = (r: StateNumber) => r.label === "Budgeted spending";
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
  const { row, entry, named } = (await look(env, typed, b, missing)) ?? {};
  if (!row && !entry) return;
  const place = placeOf(b);
  // Without a name for it, the page of its record shows it: /ma/amherst-town/laws.
  const record = row ? row.measure_id.split("/").slice(0, -1).join("/") : entry!.source_id;
  const at = (named && link) || `/${record}`;
  const base = {
    kind: "answer" as const,
    about: missing.id,
    more: next(b, missing.id, undefined, { related: true }),
    ...(place && { place }),
    link: at,
    picture: `/card${named && link ? link : (place?.link ?? "")}.png`,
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
  const [first] = entry!.source_note.text.split(/(?<=[a-z\d)]\.) (?=[A-Z])/);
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
