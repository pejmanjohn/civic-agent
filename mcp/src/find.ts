import { askedHeadline } from "./headlines.ts";
import { changeAnything } from "./compare-call.ts";
import { sideOf } from "./compare.ts";
import { publicBase } from "./config.ts";
import { aboutCongress } from "./congress.ts";
import { askCouncil, bySeat, councilPlace, councilRecord } from "./council.ts";
import type { Book } from "./book.ts";
import { UserError } from "./errors.ts";
import type { Databases } from "./data";
import { normalize } from "./lookup.ts";
import { askLine, notHere, type Visit } from "./help.ts";
import { fits, spokenDoor } from "./offices.ts";
import { alarm, calmInWords, inWords, lineInWords, personal } from "./alarm.ts";
import { ask } from "./live.ts";
import { asksBudget, budgetOf, foretold, ofThatYear, ownFigure, stateFigure } from "./own-file.ts";
import { fitsIn } from "./own-spending.ts";
import { searched } from "./place.ts";
import { immediate } from "./questions.ts";
import { reads } from "./reads.ts";
import { oneTax, rulesOn, taxQuestion } from "./taxes.ts";
import { owned } from "./used.ts";
import { filler } from "./wording.ts";
import { closest, holding, narrower, straight, tell, type Is, type Straight, type Told } from "./straight.ts";
import { nothing } from "./steady.ts";
import { nothingOn } from "./unheld.ts";

/* find_data: the one meaning of a question first, with the number it stands on, and then what the older search finds around
   it. Whatever that finds about something else stays out, or an agent could pass on the wrong number. */

export { changeAnything };
export const plainText = (text: string | undefined) => (text ?? "").replaceAll("**", "");
/** The word and the sentence it stands in front of. */
const spoken = (t: Told) => [t.word, plainText(t.say)].filter(Boolean).join(" ");
const said = (t: Told, runs?: string) =>
  [t.instead, runs, spoken(t), plainText(t.line), t.cannot].filter(Boolean).join(" ");

/** Where the people of a place stand beside the number: in the national file, and in Washington's. A school district has none. */
const divides = (is: Is) => /^(?:us|wa)\//.test(is.measure_id!) && !is.place.includes("/schools/");
/** The same number again, for get_figures. Nothing where no single figure is this number. */
export function lookUp(is: Is) {
  if (!is.measure_id || !is.period || is.place.includes("|") || is.worked_out) return;
  return {
    name: "get_figures",
    arguments: {
      government_id: is.place,
      measure_id: is.measure_id,
      category: is.category ?? "",
      ...(is.period_type && { period_type: is.period_type }),
      period: is.period,
      ...(is.per === "resident" && is.unit === "usd" && divides(is) && { per: "resident" }),
      ...(is.inflation && is.measure_id.startsWith("wa/") && { inflation: true }),
    },
  };
}

export type Loose = Record<string, unknown>;
/** What the older search found, without any number that isn't the one asked for. */
function around(old: Loose, s: Straight, is: Is | undefined) {
  const same = (list: unknown) =>
    Array.isArray(list)
      ? list.filter(
          (f: Loose) => f.measure_id === is?.measure_id && (f.category ?? "") === (is?.category ?? ""),
        )
      : undefined;
  const { summary: _, unmatched: __, next: ___, not_here: ____, help: _____, ...rest } = old;
  const kept: Loose = { ...rest };
  for (const key of ["figures", "reported", "national"]) {
    if (!(key in kept)) continue;
    // The file's own total of that year stays, with what was taken off it. Without a word it is a second total.
    const list = is?.worked_out
      ? same(kept[key])?.filter((f: Loose) => f.period === is.period).map((f: Loose) => ({ ...f, ...(key === "reported" && { note: is.worked_out }) }))
      : same(kept[key]);
    if (list?.length) kept[key] = list;
    else if (key === "national") kept[key] = [];
    else delete kept[key];
  }
  delete kept.pages;
  if (is?.asks !== "compared" && is?.asks !== "pair") delete kept.comparison;
  if (s.kind === "answer" && !s.others?.length && !(kept.alternatives as unknown[] | undefined)?.length)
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
/** The words of a question that the figure has no use for. Burglaries are its "Burglary". */
function stray(before: Loose, key: Key, small?: Set<string>) {
  const own = normalize(key.category).split(" ");
  return ((before.unmatched ?? []) as string[]).filter(
    (w) =>
      !filler.has(w) &&
      !small?.has(w) &&
      !(w.length > 4 && own.some((x) => x.length > 4 && x.slice(0, 5) === w.slice(0, 5))),
  );
}
/** The figure that the older search settled on, when it has a use for every word of the question that means something. */
export function settled(before: Loose, topic?: { with?: string }) {
  const next = before.next as { name: string; arguments: Key } | undefined;
  if (next?.name !== "get_figures") return;
  return stray(before, next.arguments, new Set(topic?.with?.split(" "))).length ? undefined : next.arguments;
}
/** What that figure answers, in the same fields as everywhere. */
export function withMeaning(before: Loose): Loose {
  const next = before.next as { name: string; arguments: Key } | undefined;
  if (next?.name !== "get_figures") return before;
  const k = next.arguments;
  const left = stray(before, k);
  const rows = [before.reported, before.national].flat().filter(Boolean) as (Key & {
    value: number;
    unit: string;
    may_be_wrong?: string;
  })[];
  const row = rows.find(
    (r) => r.measure_id === k.measure_id && r.category === k.category && r.period === k.period,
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
    ...(row?.may_be_wrong && { may_be_wrong: row.may_be_wrong }),
    covers:
      (k.category ? `only ${k.category}` : "in all") +
      (left.length ? `, and nothing on “${left.join(" ")}”` : ""),
  };
  // It found the thing itself, only by another form of the word.
  const [no, closest] = String(before.summary ?? "").split(" The closest: ");
  const exact = closest && !left.length && no.startsWith("We don’t have");
  return { ...before, ...(exact && { summary: closest }), meaning };
}

/** The number that only a state's own file has, under the subject's own name and not the file's. compare says it, too. */
export async function ofState(
  env: Databases,
  query: string,
  b: Book,
  missing: { id: string; record: string },
) {
  const got = await stateFigure(env, query, b, missing);
  if (!got) return;
  const { subject, ...found } = got;
  const said = withMeaning(found) as Loose & { summary: string; meaning?: Is };
  return said.meaning ? { ...said, meaning: { ...said.meaning, subject } } : said;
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
  if (asked.some((w) => about.some((a) => a.startsWith(w.slice(0, 5))))) return before;
  const { next: _, figures: __, reported: ___, ...rest } = before;
  return { ...rest, summary: no, national: [] };
}

/** How somebody voted on a law is a question for the roll calls. */
export const asksHowTheyVoted = (query: string) =>
  /\bvot(?:e|ed|es|ing)\b/i.test(query) &&
  (aboutCongress(query) || /\b(?:act|bill|h\.? ?r\.?|law)\b/i.test(query));
export async function findData(env: Databases, query: string, visit: Visit) {
  // An AI passes on what somebody wrote to it. Whoever is in trouble hears a number to call, and nothing else.
  const heard = alarm(query);
  if (heard?.sure) return { summary: inWords(heard) };
  const found = await dataFor(env, owned(query), visit);
  if (heard) return { if_somebody_needs_help: lineInWords(heard.es), ...found };
  // The ear can miss somebody. So whoever writes about a person and gets nothing gets the numbers all the same.
  return foundNothing(found) && personal(query) ? { if_somebody_needs_help: calmInWords(query), ...found } : found;
}
const foundNothing = ({ meaning, answer, entries }: Loose) =>
  (meaning as Is | undefined)?.value === undefined && !answer && !(entries as unknown[] | undefined)?.length;
async function dataFor(env: Databases, query: string, visit: Visit): Promise<Loose> {
  const picked = await askedHeadline(env, query);
  if (picked) return { summary: picked.say, question: picked.question, answer_page: picked.source.page };
  // A council's own record answers with names and dates, where the rest of this looks for one number.
  if (!immediate(query) && (!aboutCongress(query) || councilRecord(query) || bySeat(query))) {
    const council = await askCouncil(env, query).catch((error) => (visit.failed?.(error), undefined));
    if (council) return council;
  }
  const roll = asksHowTheyVoted(query);
  const meant = roll
    ? undefined
    : straight(env, query, { analysis: visit.analysis }).catch((error) => (visit.failed?.(error), undefined));
  // What the law says has its own files, and nothing that the older search finds belongs beside it.
  const rules = taxQuestion(query) && (await meant);
  if (rules && rules.law && rules.told) return byLaw(env, rules);
  const [s, had] = await Promise.all([
    meant,
    searched(env, query, visit).catch((error) => {
      // The older search can fail to find a place that the question didn't need. Anything else is ours to know about.
      if (!(error instanceof UserError)) visit.failed?.(error);
      return { failed: error as unknown };
    }),
  ]);
  if (!s) {
    if ("failed" in had) throw had.failed;
    return withMeaning(useful(had, query));
  }
  if ("failed" in had && s.kind !== "urgent" && !s.missing && !s.told) throw had.failed;
  const before = "failed" in had ? {} : (had as Loose);
  if (s.kind === "urgent" || s.missing?.id === "private") return { summary: s.say };
  // The state's legislature has its own list of members. A question about it is answered there, and "who represents my town?"
  // is about both.
  const seats = before.look_up as { state_legislators?: string } | undefined;
  if (seats?.state_legislators !== undefined) return before;
  if (before.state_legislature) {
    const t = s.kind === "answer" ? s.told : undefined;
    return {
      ...before,
      ...(t && { question: t.question, meaning: t.is, ...(t.link && { answer_page: publicBase + t.link }) }),
    };
  }
  if (s.book && asksBudget(query) && ((s.topic?.id === "spending" && s.told?.aspect === "level") || s.missing?.id === "budget")) {
    const budget = await budgetOf(env, s.book, s.plain?.period);
    if (budget) return budget.figure;
  }
  // Washington's written answers were checked by people. They come first, and so does a question about two that fit.
  const page = before.answer as { id: string } | undefined;
  const lists = s.told?.aspect === "list" || s.told?.aspect === "pair";
  if (page && !page.id.startsWith("answer:us/") && !lists) return before;
  // A place's own file can hold something narrower, a later year, or a thing that no national record has.
  const narrow = (f: ReturnType<typeof settled>) => (f && fitsIn(query, f, s.told?.is) ? f : undefined);
  const own = narrow(settled(before, s.topic));
  const its = own && !own.measure_id.startsWith("us/");
  if (
    s.kind === "missing" &&
    s.maybe &&
    its &&
    fits.holds(s.missing!.id, s.missing!.record, `${own.measure_id} ${own.category}`)
  )
    return withMeaning(before);
  // "How did Amherst vote on data centers" is about its council, when its votes are here and one of them fits.
  const entries = before.entries as { record: string; source_id: string }[] | undefined;
  if (
    s.missing?.id === "results" &&
    entries?.some((e) => e.record === "laws" && !e.source_id.startsWith("us/"))
  )
    return withMeaning(before);
  const state = s.kind === "missing" && s.book ? await ofState(env, query, s.book, s.missing!) : undefined;
  if (state) return { ...around(before, s, undefined), ...state };
  if (s.kind === "missing" && s.book && !s.told) {
    const theirs = await ownFigure(env, s.book, s.missing!);
    if (theirs) return { ...withMeaning(theirs.found), question: theirs.question };
  }
  // "Tacoma utility revenue": each word is in the name of that number, and only the listener heard something wider. And a
  // budget that was approved for next year is known already.
  // Buffalo's file has the property tax of its schools, and that is no income tax.
  const exactly = narrow(settled(before));
  const tax = oneTax(query);
  const named = ((before.reported ?? []) as { measure_id: string; label: string }[]).find(
    (r) => r.measure_id === exactly?.measure_id,
  );
  if (
    ((s.plain?.heard || s.kind === "missing") &&
      exactly &&
      !exactly.measure_id.startsWith("us/") &&
      (!tax || tax.test(named?.label ?? ""))) ||
    (s.missing?.id === "ahead" && its && foretold(query, s.plain?.period))
  )
    return withMeaning(before);
  if (own && s.kind === "missing" && s.leftover?.length && s.missing!.id === "narrower") {
    const wide = s.missing!.near ? await closest(env, s.book!.id, s.missing!.near) : undefined;
    if (!wide || wide.is.measure_id !== own.measure_id || (wide.is.category ?? "") !== own.category)
      return withMeaning(before);
  }
  // The year that somebody asked for is in the place's own budget or its state's file, though the country's has others.
  const year = s.plain?.period;
  if (s.book && s.topic && year && (s.missing?.id === "ahead" || s.told?.gone)) {
    const then = await ofThatYear(env, s.book, s.topic.id, year);
    if (then) return { ...around(before, s, undefined), ...withMeaning(then.figure) };
  }
  if (its && s.kind === "answer" && s.told && (s.told.gone || s.book?.id === "wa"))
    return withMeaning(before);
  // A council that isn't here. Which record that is counts, and not whose name was in the question.
  const sits = councilRecord(query);
  if (s.kind === "missing" && s.book && sits && (!s.missing?.record || s.missing.id === "results")) {
    const id = (await councilPlace(env, query).catch(nothing)) ?? s.book.id;
    const no = await notHere(env, visit, { place: id, record: sits }).catch(nothing);
    if (no) return { ...around(before, s, undefined), summary: no.say, not_here: sits, help: no.help };
  }
  if (s.kind === "missing") return missing(env, s, before, visit);
  if (s.kind !== "answer" || !s.told) return withMeaning(before);
  const { told } = s;
  const { is } = told;
  // Bethesda is the one in Maryland, and its answer begins with who runs it.
  if (s.others?.length && !s.located?.places[0]?.area) return each(env, s, before);
  const place = before.place as { id?: string } | undefined;
  const several = told.aspect === "list" || told.aspect === "pair";
  // "Which cities my size spend less?" asks for the others, and the comparison names them.
  if (told.aspect === "compared" && sideOf(query) && before.comparison)
    return { ...before, question: told.question, meaning: is, answer_page: publicBase + told.link };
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
    ...(told.report && { report: told.report }),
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

/** What the state's law says: the answer that the question box gives, then the text of each rule and where it stands. */
async function byLaw(env: Databases, s: Straight) {
  const told = s.told!;
  const b = s.book!;
  if (s.others?.length) return each(env, s, {});
  const law = told.aspect === "pair" ? undefined : rulesOn(b.laws!, s.law!);
  const next = told.aspect === "pair" ? undefined : lookUp(told.is);
  return {
    summary: [s.runs, law?.say ?? plainText(told.say)].filter(Boolean).join(" "),
    question: told.question,
    meaning: told.is,
    ...(told.link && { answer_page: publicBase + told.link }),
    ...(next && { next }),
    source: told.source,
    ...(law && {
      tax_rules: { id: law.id, rates: law.rates, rules: law.rules, page: law.page, read_on: law.read_on },
    }),
    place: {
      id: b.id,
      name: b.name,
      kind: b.kind,
      state_name: b.place.stateName,
      page: publicBase + "/" + b.id,
    },
    record: "taxes",
    unmatched: [],
  };
}

const titleOf = (b: Book) =>
  b.kind === "state" && b.id !== "dc" ? `${b.name} (the state)` : `${b.name}, ${b.place.stateName}`;
/** Two districts called Big Sandy are both in Texas, so each gets its county. */
const countiesOf = (b: Book) =>
  b.place.county
    .split("|")
    .map((id) =>
      id
        .split("/")
        .at(-1)!
        .replace(/(^|-)([a-z])/g, (_, dash, c) => (dash ? " " : "") + c.toUpperCase()),
    )
    .join(" and ");
type Named = { t: Told; b: Book };
/** Its name and state, and its county when another one here is called the same. */
const apart = (b: Book, all: Book[]) =>
  `${titleOf(b)}${all.some((o) => o.id !== b.id && titleOf(o) === titleOf(b)) ? `, in ${countiesOf(b)}` : ""}`;
const forOne = ({ t, b }: Named, all: Book[]) =>
  `${apart(b, all)}: ${[spoken(t), plainText(t.line)].filter(Boolean).join(" ")}`;
/** The same question for the other places with the name somebody gave. */
async function theOthers(env: Databases, s: Straight): Promise<{ t?: Told; b: Book }[]> {
  if (!s.topic || !s.others?.length) return [];
  const found = await Promise.all(
    s.others.slice(0, 2).map(async (p) => {
      const { b } = await holding(env, p.id, s.topic!);
      const t = b && tell(b, s.topic!, s.aspect === "change" ? "change" : "level");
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
      // "We can’t take water out of this total", or that there is nothing for the year somebody asked for.
      told.instead,
      ...[{ t: told, b: s.book! }, ...more].map((r) => forOne(r, all)),
      "Which one do you mean?",
    ].filter(Boolean).join(" "),
    question: told.question,
    meaning: told.is,
    ...(more.length && { others: more.map((r) => r.t.is) }),
    answer_page: publicBase + told.link,
    ...(lookUp(told.is) && { next: lookUp(told.is) }),
    ...(told.source && { source: told.source }),
    ...around(before, s, told.is),
    ...(!before.clarify && { clarify: `Which do you mean: ${all.map((b) => apart(b, all)).join(" or ")}?` }),
    unmatched: [],
  };
}

/** What we don't hold: that, who does, and only then how to add it. What we do have on something close comes last. */
async function missing(env: Databases, s: Straight, before: Loose, visit: Visit) {
  const m = s.missing!;
  const b = s.book;
  if (b && m.record && m.record !== "payments")
    visit.ctx.waitUntil(ask(env, visit.address, { place: b.id, record: m.record }));
  const [near, others] = await Promise.all([
    b && m.near ? closest(env, b.id, m.near, b.system) : undefined,
    m.id === s.topic?.id ? theOthers(env, s) : ([] as { t?: Told; b: Book }[]),
  ]);
  const more = others.filter((r): r is Named => !!r.t);
  const same = b ? [b, ...others.map((r) => r.b)] : [];
  const title = !b ? "any place" : ["state", "country"].includes(b.kind) ? b.name : apart(b, same);
  const words = m.what === narrower ? (s.leftover ?? []).slice(0, 4).join(" ") : "";
  const what = words ? `anything on “${words}” for` : m.what;
  return {
    summary: [
      s.told
        ? said(s.told, s.runs)
        : [s.runs, m.says ?? `We don’t have ${nothingOn(what)} ${title}.`].filter(Boolean).join(" "),
      m.say,
      m.door && spokenDoor(m.door),
      m.record === "payments"
        ? "Lists of payments can hold private names, so only maintainers add them."
        : b && m.record && "Anyone can add it. The line to paste is in help.",
      ...more.map((r) => forOne(r, [r.b])),
      more.length > 0
        ? "Which one do you mean?"
        : others.length > 0 && `Or do you mean ${others.map((r) => apart(r.b, same)).join(" or ")}?`,
    ]
      .filter(Boolean)
      .join(" "),
    not_here: m.record || m.id,
    ...(s.told
      ? { question: s.told.question, meaning: s.told.is, answer_page: publicBase + s.told.link }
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
    ...(m.door?.who && m.door.url && { official: { name: m.door.who, url: m.door.url } }),
    search:
      m.door?.who && !m.door.url
        ? `We don’t hold this. Search the web for it, starting with the official website of ${m.door.who.replace(/^The /, "the ")}.`
        : m.door?.who
          ? "We don’t hold this. Search the web for it, starting with the official address."
          : "We don’t hold this, and we don’t know whose job it is. Search the web for it, and say so if you can’t find out.",
    ...(near && {
      closest: {
        question: near.question,
        say: spoken(near),
        page: publicBase + near.link,
        meaning: near.is,
        ...(lookUp(near.is) && { next: lookUp(near.is) }),
      },
    }),
    ...(b && m.record && m.record !== "payments" && { help: askLine(b.id, title, m.record) }),
    ...(b && around(before, s, undefined)),
    unmatched: s.leftover ?? [],
  };
}
