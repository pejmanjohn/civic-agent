import { changeAnything } from "./compare-call.ts";
import { sideOf } from "./compare.ts";
import { publicBase } from "./config.ts";
import { aboutCongress } from "./congress.ts";
import type { Book } from "./book.ts";
import type { Databases } from "./data";
import { normalize } from "./lookup.ts";
import { askLine, type Visit } from "./help.ts";
import { ask } from "./live.ts";
import { searched } from "./place.ts";
import { reads } from "./reads.ts";
import { filler } from "./wording.ts";
import {
  closest,
  holding,
  narrower,
  straight,
  tell,
  type Is,
  type Straight,
  type Told,
} from "./straight.ts";

/* find_data: the one meaning of a question first, with the number it stands on, and then what the older search finds around
   it. Whatever that finds about something else stays out, or an agent could pass on the wrong number. */

export { changeAnything };
export const plainText = (text: string | undefined) =>
  (text ?? "").replaceAll("**", "");
const said = (t: Told, runs?: string) =>
  [runs, plainText(t.say), plainText(t.line), t.cannot]
    .filter(Boolean)
    .join(" ");

/** The same number again, for get_figures. */
export function lookUp(is: Is) {
  if (!is.measure_id || !is.period || is.place.includes("|")) return;
  return {
    name: "get_figures",
    arguments: {
      government_id: is.place,
      measure_id: is.measure_id,
      category: is.category ?? "",
      ...(is.period_type && { period_type: is.period_type }),
      period: is.period,
      ...(is.per === "resident" && is.unit === "usd" && { per: "resident" }),
      ...(is.inflation &&
        is.measure_id.startsWith("wa/") && { inflation: true }),
    },
  };
}

type Loose = Record<string, unknown>;
/** What the older search found, without any number that isn't the one asked for. */
function around(old: Loose, s: Straight, is: Is | undefined) {
  const same = (list: unknown) =>
    Array.isArray(list)
      ? list.filter(
          (f: Loose) =>
            f.measure_id === is?.measure_id &&
            (f.category ?? "") === (is?.category ?? ""),
        )
      : undefined;
  const {
    summary: _,
    unmatched: __,
    next: ___,
    not_here: ____,
    help: _____,
    ...rest
  } = old;
  const kept: Loose = { ...rest };
  for (const key of ["figures", "reported", "national"]) {
    if (!(key in kept)) continue;
    const list = same(kept[key]);
    if (list?.length) kept[key] = list;
    else if (key === "national") kept[key] = [];
    else delete kept[key];
  }
  delete kept.pages;
  if (is?.asks !== "compared" && is?.asks !== "pair") delete kept.comparison;
  if (
    s.kind === "answer" &&
    !s.others?.length &&
    !(kept.alternatives as unknown[] | undefined)?.length
  )
    delete kept.clarify;
  return kept;
}

type Key = {
  government_id: string;
  measure_id: string;
  category: string;
  period_type: string;
  period: string;
};
/** The figure that the older search settled on, when it has a use for every word of the question that means something. */
function settled(before: Loose, topic?: { with?: string }) {
  const next = before.next as { name: string; arguments: Key } | undefined;
  const small = new Set(topic?.with?.split(" "));
  const left = ((before.unmatched ?? []) as string[]).filter(
    (w) => !filler.has(w) && !small.has(w),
  );
  return next?.name === "get_figures" && !left.length
    ? next.arguments
    : undefined;
}
/** What that figure answers, in the same fields as everywhere. */
function withMeaning(before: Loose) {
  const next = before.next as { name: string; arguments: Key } | undefined;
  if (next?.name !== "get_figures") return before;
  const k = next.arguments;
  const left = ((before.unmatched ?? []) as string[]).filter(
    (w) => !filler.has(w),
  );
  const rows = [before.reported, before.national]
    .flat()
    .filter(Boolean) as (Key & {
    value: number;
    unit: string;
  })[];
  const row = rows.find(
    (r) =>
      r.measure_id === k.measure_id &&
      r.category === k.category &&
      r.period === k.period,
  );
  const meaning: Is = {
    place: k.government_id,
    subject: k.measure_id.split("/").at(-1)!,
    asks: "level",
    measure_id: k.measure_id,
    category: k.category,
    period: k.period,
    period_type: k.period_type,
    ...(row && { value: row.value, unit: row.unit }),
    covers:
      (k.category ? `only ${k.category}` : "in all") +
      (left.length ? `, and nothing on “${left.join(" ")}”` : ""),
  };
  return { ...before, meaning };
}

/** The closest thing is worth saying when it shares a word with the question. The city's whole budget says nothing about
    mobile homes. */
function useful(before: Loose, query: string) {
  const [no, closest] = String(before.summary ?? "").split(" The closest: ");
  if (!closest) return before;
  const next = before.next as { arguments?: Partial<Key> } | undefined;
  const about = normalize(
    `${closest.split(" in ")[0]} ${next?.arguments?.measure_id ?? ""} ${next?.arguments?.category ?? ""}`,
  ).split(" ");
  const asked = normalize(query)
    .split(" ")
    .filter((w) => w.length > 3 && !filler.has(w));
  if (asked.some((w) => about.some((a) => a.startsWith(w.slice(0, 5)))))
    return before;
  const { next: _, figures: __, reported: ___, ...rest } = before;
  return { ...rest, summary: no, national: [] };
}

export async function findData(env: Databases, query: string, visit: Visit) {
  // How somebody voted on a law is a question for the roll calls.
  const roll =
    /\bvot(?:e|ed|es|ing)\b/i.test(query) &&
    (aboutCongress(query) || /\b(?:act|bill|h\.? ?r\.?|law)\b/i.test(query));
  const meant = roll
    ? undefined
    : straight(env, query, { analysis: visit.analysis }).catch(
        (error) => (visit.failed?.(error), undefined),
      );
  const [s, had] = await Promise.all([
    meant,
    searched(env, query, visit).catch((error) => {
      // The older search can fail to find a place that the question didn't need.
      return { failed: error as unknown };
    }),
  ]);
  if (!s) {
    if ("failed" in had) throw had.failed;
    return withMeaning(useful(had, query));
  }
  if ("failed" in had && s.kind !== "urgent" && !s.missing && !s.told)
    throw had.failed;
  const before = "failed" in had ? {} : (had as Loose);
  if (s.kind === "urgent" || s.missing?.id === "private")
    return { summary: s.say };
  // The state's legislature has its own list of members. A question about it is answered there, and "who represents my town?"
  // is about both.
  const seats = before.look_up as { state_legislators?: string } | undefined;
  if (seats?.state_legislators !== undefined) return before;
  if (before.state_legislature)
    return s.kind === "answer" && s.told
      ? {
          ...before,
          question: s.told.question,
          meaning: s.told.is,
          ...(s.told.link && { answer_page: publicBase + s.told.link }),
        }
      : before;
  // Washington's written answers were checked by people. They come first, and so does a question about two that fit.
  const page = before.answer as { id: string } | undefined;
  const lists = s.told?.aspect === "list" || s.told?.aspect === "pair";
  if (page && !page.id.startsWith("answer:us/") && !lists) return before;
  // A place's own file can hold something narrower, a later year, or a thing that no national record has.
  const own = settled(before, s.topic);
  const its = own && !own.measure_id.startsWith("us/");
  if (s.kind === "missing" && s.maybe && its) return withMeaning(before);
  if (
    own &&
    s.kind === "missing" &&
    (s.leftover?.length ? s.missing!.id === "narrower" : its && s.topic)
  ) {
    const wide =
      s.leftover?.length && s.missing!.near
        ? await closest(env, s.book!.id, s.missing!.near)
        : undefined;
    if (
      !wide ||
      wide.is.measure_id !== own.measure_id ||
      (wide.is.category ?? "") !== own.category
    )
      return withMeaning(before);
  }
  if (
    its &&
    s.kind === "answer" &&
    s.told &&
    (s.told.gone || s.book?.id === "wa")
  )
    return withMeaning(before);
  if (s.kind === "missing") return missing(env, s, before, visit);
  if (s.kind !== "answer" || !s.told) return withMeaning(before);
  const { told } = s;
  const { is } = told;
  if (s.others?.length) return each(env, s, before);
  const place = before.place as { id?: string } | undefined;
  const several = told.aspect === "list" || told.aspect === "pair";
  // "Which cities my size spend less?" asks for the others, and the comparison names them.
  if (told.aspect === "compared" && sideOf(query) && before.comparison)
    return {
      ...before,
      question: told.question,
      meaning: is,
      answer_page: publicBase + told.link,
    };
  const here = !place || place.id === is.place || several;
  const read = await reads(env, told.topic, is.place);
  const old = before.next as { name: string } | undefined;
  const next = !several
    ? lookUp(is)
    : old && ["compare", "rank"].includes(old.name)
      ? old
      : { name: "compare", arguments: { question: told.question } };
  return {
    summary: said(told, s.runs),
    question: told.question,
    meaning: is,
    ...(told.link && { answer_page: publicBase + told.link }),
    ...(read && { longer_read: read }),
    ...(next && next.name !== "place" && { next }),
    ...(told.source && { source: told.source }),
    ...around(before, s, is),
    ...(!here && {
      place: s.book && {
        id: s.book.id,
        name: s.book.name,
        kind: s.book.kind,
        state_name: s.book.place.stateName,
      },
      asked_about: place,
    }),
    unmatched: [],
  };
}

const titleOf = (b: Book) =>
  b.kind === "state" && b.id !== "dc"
    ? `${b.name} (the state)`
    : `${b.name}, ${b.place.stateName}`;
/** Two districts called Big Sandy are both in Texas, so each gets its county. */
const countiesOf = (b: Book) =>
  b.place.county
    .split("|")
    .map((id) =>
      id
        .split("/")
        .at(-1)!
        .replace(
          /(^|-)([a-z])/g,
          (_, dash, c) => (dash ? " " : "") + c.toUpperCase(),
        ),
    )
    .join(" and ");
type Named = { t: Told; b: Book };
const forOne = ({ t, b }: Named, all: Book[]) =>
  `${titleOf(b)}${all.some((o) => o.id !== b.id && titleOf(o) === titleOf(b)) ? `, in ${countiesOf(b)}` : ""}: ${[plainText(t.say), plainText(t.line)].filter(Boolean).join(" ")}`;
/** The same question for the other places with the name somebody gave. */
async function theOthers(
  env: Databases,
  s: Straight,
): Promise<{ t?: Told; b: Book }[]> {
  if (!s.topic || !s.others?.length) return [];
  const found = await Promise.all(
    s.others.slice(0, 2).map(async (p) => {
      const { b } = await holding(env, p.id, s.topic!);
      const t =
        b && tell(b, s.topic!, s.aspect === "change" ? "change" : "level");
      return b && { b, ...(t && !t.lacks && { t }) };
    }),
  );
  return found.filter((r) => !!r);
}
/** Two or three places have the name somebody gave. Each gets its own answer, the largest first. */
async function each(env: Databases, s: Straight, before: Loose) {
  const told = s.told!;
  const more = (await theOthers(env, s)).filter((r): r is Named => !!r.t);
  const all = [s.book!, ...more.map((r) => r.b)];
  return {
    summary: [
      ...[{ t: told, b: s.book! }, ...more].map((r) => forOne(r, all)),
      "Which one do you mean?",
    ].join(" "),
    question: told.question,
    meaning: told.is,
    ...(more.length && { others: more.map((r) => r.t.is) }),
    answer_page: publicBase + told.link,
    ...(lookUp(told.is) && { next: lookUp(told.is) }),
    ...(told.source && { source: told.source }),
    ...around(before, s, told.is),
    ...(!before.clarify && {
      clarify: `Which do you mean: ${all.map(titleOf).join(" or ")}?`,
    }),
    unmatched: [],
  };
}

/** What we don't hold: that, who does, and only then how to add it. What we do have on something close comes last. */
async function missing(
  env: Databases,
  s: Straight,
  before: Loose,
  visit: Visit,
) {
  const m = s.missing!;
  const b = s.book;
  const title = !b
    ? "any place"
    : ["state", "country"].includes(b.kind)
      ? b.name
      : `${b.name}, ${b.place.stateName}`;
  if (b && m.record && m.record !== "payments")
    visit.ctx.waitUntil(
      ask(env, visit.address, { place: b.id, record: m.record }),
    );
  const [near, others] = await Promise.all([
    b && m.near ? closest(env, b.id, m.near) : undefined,
    m.id === s.topic?.id ? theOthers(env, s) : ([] as { t?: Told; b: Book }[]),
  ]);
  const more = others.filter((r): r is Named => !!r.t);
  const words =
    m.what === narrower ? (s.leftover ?? []).slice(0, 4).join(" ") : "";
  const what = words ? `anything on “${words}” for` : m.what;
  return {
    summary: [
      s.told ? said(s.told, s.runs) : `We don’t have ${what} ${title}.`,
      m.say,
      m.keeper?.say ?? (b && "We don’t know its official site either."),
      m.record === "payments"
        ? "Lists of payments can hold private names, so only maintainers add them."
        : b && m.record && "Anyone can add it. The line to paste is in help.",
      ...more.map((r) => forOne(r, [r.b])),
      more.length > 0
        ? "Which one do you mean?"
        : others.length > 0 &&
          `Or do you mean ${others.map((r) => titleOf(r.b)).join(" or ")}?`,
    ]
      .filter(Boolean)
      .join(" "),
    not_here: m.record || m.id,
    ...(s.told
      ? {
          question: s.told.question,
          meaning: s.told.is,
          answer_page: publicBase + s.told.link,
        }
      : b &&
        !words &&
        s.topic && {
          meaning: {
            place: b.id,
            subject: s.topic.id,
            asks: s.aspect,
            covers: "nothing, because we don’t have it",
          },
        }),
    ...(m.keeper && { official: { name: m.keeper.name, url: m.keeper.url } }),
    search:
      "We don’t hold this. Search the web for it, starting with the official address.",
    ...(near && {
      closest: {
        question: near.question,
        say: plainText(near.say),
        page: publicBase + near.link,
        meaning: near.is,
        ...(lookUp(near.is) && { next: lookUp(near.is) }),
      },
    }),
    ...(b &&
      m.record &&
      m.record !== "payments" && { help: askLine(b.id, title, m.record) }),
    ...(b && around(before, s, undefined)),
    unmatched: s.leftover ?? [],
  };
}
