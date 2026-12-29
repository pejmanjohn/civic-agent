import { percent, usd } from "./asks.ts";
import { open, type Book } from "./book.ts";
import type { Databases } from "./data.ts";
import { toldAll } from "./levels.ts";
import { livedIn, mainCounty, normalize, teachIn } from "./lookup.ts";
import { spokenOf } from "./spoken.ts";
import { teaching } from "./teach.ts";
import { askOf, besideItsOwn, schools, tell, type Told } from "./straight.ts";
import { CAREFUL } from "../../site/src/country/checked.ts";
import { lastOf } from "../../site/src/country/seats.ts";
import { fromTables as answerAt, type Answer } from "./answer.ts";
import { fromOwnFile, fromState, nameFor } from "./own-file.ts";
import { unheld } from "./unheld.ts";
import { called, sentences, upper } from "../../site/src/country/words.ts";
import type { Fact, Kind, Named } from "../../site/src/country/types.ts";
import { asked, behind, turns, type Home, type Lit, type Soon } from "../../site/src/country/home.ts";

/* Every short answer about one place at once, for the page of a town. It runs before the site is built and asks the same
   code as /answer, so nothing about a place is written down a second time. */

const asks = asked.map((id) => ({ id, ...askOf(id) }));
const known = (id: string) => !!askOf(id) || unheld.some((u) => u.id === id);
for (const id of [...asked, ...behind("city", new Set(asked)), ...behind("school", new Set())])
  if (!known(id)) throw new Error(`The page of a town asks for ${id}, and no answer is called that.`);
/** "For all of Washington it is 15%." The answer says it, and the page draws it. */
const wide =
  /(?:For all of|Across) .+? it (?:is|was) (\$?\d[\d.,]*\d(?:%| minutes)?|\$?\d(?:%| minutes)?)(?=[.\s]|$)/;
/** "That is $2,509 for each resident, and $1,753 without sewers, water and storm drains." */
const divided = /That is (\$[\d,]+) for each resident(?=[.,])/;
/** Of a year of crimes that the FBI's file has only in part, the answer says first how many months there are, and the count comes after it. A row with the first sentence
    alone answers nothing. Where crimes are missing from a whole count, the row says that, too, or people take the number for all of them. See months.ts. */
export function inPart(say: string, line = ""): string {
  const all = sentences(line);
  if (/^The FBI’s file has /.test(say)) return [say, all[0]].filter(Boolean).join(" ");
  const gone = all.find((s) => /^Crimes of \d{4} are missing from the FBI’s file /.test(s));
  return gone ? `${say} ${gone.replace(/, so we [^.]*\.$/, ".")}` : say;
}
/** As many whole sentences as fit under a number. */
const inside = (line: string) => sentences(line).reduce((all, s) => (`${all} ${s}`.trim().length <= FITS ? `${all} ${s}`.trim() : all), "");
/** "These records can’t say. It was **35** in 2025." has a number, and is one. */
const NO_ANSWER = /^We (?:can’t say|don’t (?:know|have))|^These records can’t say\.$/;
/** What an answer says about a number of the Census Bureau's that nobody has confirmed, when it says it further down. */
const doubt = new RegExp(`(?:${CAREFUL}).*`);
/** "We can’t say" and "These records can’t say" are honest at their own address, and no question that is answered. An amount below zero, after a refund, needs more than a line. Two rules of a state are worth a line only with their amount or their day. */
const answers = (ask: string, { say, question }: Told) =>
  !NO_ANSWER.test(say) &&
  !/\$-|-\$/.test(say) &&
  (ask !== "property-tax-why" || question.startsWith("Why")) &&
  (ask !== "home-tax-seniors" || /[$%]/.test(say)) &&
  (ask !== "home-tax-appeal" ||
    /\b(?:January|February|March|April|May|June|July|August|September|October|November|December) \d/.test(say));
const later = /is ([\d.]+%)\. It goes to ([\d.]+%) on (\w+ \d{1,2}, \d{4})\./;

/** What is said on another day, and if it looked at the clock at all. The code behind /answer asks the clock, and here, before the site is built, the clock is
    ours for a moment. */
function on<T>(day: string, say: () => T): { told: T; looked: boolean } {
  const real = globalThis.Date;
  const noon = day ? real.parse(day + "T12:00:00Z") : real.now();
  let looked = false;
  globalThis.Date = class extends real {
    constructor(...a: unknown[]) {
      super(...((a.length ? a : [noon]) as [number]));
      looked ||= !a.length;
    }
    static now() {
      looked = true;
      return noon;
    }
  } as DateConstructor;
  try {
    return { told: say(), looked };
  } finally {
    globalThis.Date = real;
  }
}
/** A limit of the law, a rate or a deadline changes on the first of a month, most often in January. These are the next twelve. */
const firsts = Array.from({ length: 12 }, (_, i) => {
  const now = new Date();
  return new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() + 1 + i, 1)).toISOString().slice(0, 10);
});
/** Any answer that looks at the clock can change with the year. Only the rules of a state change at other times. */
const yearly = firsts.filter((d) => d.endsWith("-01-01"));
const BY_LAW = new Set(["home-tax-seniors", "home-tax-appeal"]);
/** The rules of a state are loaded for a day, so these don't look at the clock again. */
const LOADED = new Set(["sales-tax", "property-tax-why"]);

/** The same number for the whole state, from the state's own file, where the answer has it from there and doesn't say it. */
async function ofState(env: Databases, b: Book, { is, say }: Told) {
  const state = b.id.split("/")[0];
  const db = (env as unknown as Record<string, D1Database | undefined>)["DB_" + state];
  if (!db || is.place === state || !is.measure_id?.startsWith(state + "/")) return "";
  const row = await db
    .prepare("SELECT value FROM figures WHERE government_id=? AND measure_id=? AND category=? AND period=?")
    .bind(state, is.measure_id, is.category ?? "", is.period ?? "")
    .first<{ value: number }>();
  const here = /\*\*(.+?)\*\*/.exec(say)?.[1] ?? "";
  if (!row) return "";
  return /^[\d.]+%$/.test(here) ? percent(row.value) : /^\$[\d,]+$/.test(here) ? usd(row.value) : "";
}

/** What /answer finds in a state's own file, when no national record has it: the results of students, debts, what was spent, what teachers earn and how many crimes are
    solved. A plan isn't spending, and is left out. Asked only where the state's file has such a list and this place is in it. */
const SECOND: Record<string, RegExp> = { math: /\bmath/i, reading: /\b(?:english|reading|ela)\b/i, graduation: /graduat/i, debt: /\bdebts?\b/i, spending: /\b(?:spent|spending|expenditures?)\b/i, staff: /\b(?:employees|staff)\b/i, "teacher-pay": /\bteacher salary\b/i, "crimes-solved": /\bviolent crimes solved\b/i };
const lists = new Map<string, { asks: string[]; places: Set<string>; entries: Set<string> }>();
async function listsOf(env: Databases, state: string) {
  const had = lists.get(state);
  if (had) return had;
  const db = (env as unknown as Record<string, D1Database | undefined>)["DB_" + state];
  const ids = (table: string) => db!.prepare(`SELECT DISTINCT government_id id FROM ${table}`).all<{ id: string }>();
  const [labels, places, entries] = db
    ? await Promise.all([db.prepare("SELECT label FROM measures").all<{ label: string }>(), ids("figures"), ids("entries")])
    : [{ results: [] }, { results: [] }, { results: [] }];
  const made = {
    asks: Object.keys(SECOND).filter((ask) => labels.results.some((m) => SECOND[ask].test(m.label))),
    places: new Set(places.results.map((p) => p.id)),
    entries: new Set(entries.results.map((p) => p.id)),
  };
  lists.set(state, made);
  return made;
}
/** What /ask says, asked once for each place. */
let asking = { id: "", said: new Map<string, ReturnType<typeof answerAt>>() };
function ask(env: Databases, id: string, name: string) {
  if (asking.id !== id) asking = { id, said: new Map() };
  const had = asking.said.get(name) ?? answerAt(env, `/${id}/ask/${name}`);
  asking.said.set(name, had);
  return had;
}
/** The titles of all that the state's file has about a place. An entry or a number there answers only what has a word of its name in it (own-file.ts), so
    a place without such a title needs no search. */
let titles = { id: "", words: "" };
async function mentions(env: Databases, id: string, name: string) {
  const state = id.split("/")[0];
  const { places, entries } = await listsOf(env, state);
  if (!places.has(id) && !entries.has(id)) return false;
  if (titles.id !== id) {
    const { results } = await (env as unknown as Record<string, D1Database>)["DB_" + state]
      .prepare("SELECT DISTINCT m.label || ' ' || f.category title FROM figures f JOIN measures m ON m.id = f.measure_id WHERE f.government_id = ?1 UNION SELECT title FROM entries WHERE government_id = ?1")
      .bind(id)
      .all<{ title: string }>();
    titles = { id, words: " " + normalize(results.map((r) => r.title).join(" ")) };
  }
  return normalize(nameFor(name) ?? "").split(" ").some((w) => w.length > 3 && titles.words.includes(" " + w.slice(0, 5)));
}
/** So much of a sentence fits right under a number. */
const FITS = 170;
async function fromFile(env: Databases, id: string, name: string): Promise<Lit | undefined> {
  const { asks, places } = await listsOf(env, id.split("/")[0]);
  if (!asks.includes(name) || !places.has(id)) return;
  const a = await ask(env, id, name);
  if (!answered(a) || !a.link?.startsWith(`/${id}/`)) return;
  if (/\$-|-\$/.test(a.say!) || /\bplan(?:s|ned)?\b/i.test(`${a.question} ${a.line ?? ""}`)) return;
  // "Graduated in four years, without charter schools in Anaheim" says what was counted, and so does the first sentence after the number.
  const but = /, (without [^,?]+?) in /.exec(a.question)?.[1];
  // A sheriff's count leaves out the cities with police of their own, and that belongs to the number, too.
  const first = sentences(a.line ?? "").filter((s, i) => !i || s.endsWith("aren’t in it.")).join(" ");
  return [name, [a.word, a.say].filter(Boolean).join(" "), a.as_of ?? "", spokenOf(a.source?.name ?? ""), "", "", but ? `${upper(but)}.` : first.length <= FITS ? first : "", ""];
}
const answered = (a: Awaited<ReturnType<typeof answerAt>>): a is Answer =>
  !!a && a !== "busy" && a.kind === "answer" && !!a.say && !NO_ANSWER.test(a.say);

/** Whether /ask has nothing to say here. An answer that isn't among the national numbers can come from three places: what the state's file has about the council, a
    number there, and the place's own records there. The code behind /ask looks into them with the place that is open already. Where it finds anything, and
    where somebody else answers for this place, /ask itself decides. */
async function silent(env: Databases, b: Book, name: string, told?: Told): Promise<boolean> {
  const topic = askOf(name)?.topic;
  const no = unheld.find((u) => u.id === name);
  const theirs = b.fact("run-by") || ((topic ? topic.up : no?.schools) && b.kind !== "school");
  const { entries } = await listsOf(env, b.id.split("/")[0]);
  if (!theirs && !(told && !(told.lacks && !told.is.value)) && !(COUNCIL.has(name) && entries.has(b.id))) {
    const missing = { id: name, record: told?.lacks ?? topic?.record ?? no?.record ?? "" };
    const own = async () => ((name === "budget" || await mentions(env, b.id, name)) ? fromOwnFile(env, undefined, b, missing) : undefined);
    if (!(await fromState(env, undefined, b, missing)) && !(await own())) return true;
  }
  return !answered(await ask(env, b.id, name));
}
const COUNCIL = new Set(["council", "minutes", "decisions"]);

/** On the day itself somebody else can sit there, and another rate holds. */
const dayBefore = (day: string) =>
  /^\d{4}-\d\d-\d\d$/.test(day) ? new Date(Date.parse(day) - 864e5).toISOString().slice(0, 10) : "";

export async function homeOf(env: Databases, id: string): Promise<Home | undefined> {
  const b = await open(env, id);
  if (!b) return;
  // A city or a county that runs its schools keeps them under a name of their own.
  const systems = (of: Book) => [...of.rows.figures.keys()].filter((k) => /^services-schools\/students\|./.test(k)).length;
  const town = ["city", "town"].includes(b.kind);
  const run = town || b.kind === "county" ? await schools(env, b).catch(() => undefined) : undefined;
  // Where a county has several systems and another one than its largest runs the schools here, as in Asheville or Hillsborough, the answers are that one's and stand on this page.
  const theirs = town && run && run.id !== id && run.city ? await open(env, run.id, run.city) : undefined;
  const apart = theirs && !theirs.main ? theirs : undefined;
  const taught = apart ?? (systems(b) ? await open(env, id, "*") : undefined);
  // Where people live in more than one district, the page says it in the words of /ask, and names them all.
  const lived = town && teaching(id).length && !run ? await livedIn(env.DB_us, id) : undefined;
  const shared = lived ? toldAll(called(b.place.name), lived) : town && teaching(id).length ? (run?.id === id ? await besideItsOwn(env, b) : run?.say) : undefined;
  const whole = b.kind === "county" && systems(b) > 1 && !b.few ? taught : undefined;
  const a: Lit[] = [];
  const first = new Map<string, Told | undefined>();
  let soon: Soon | undefined;
  for (const { id: ask, topic, aspect } of asks) {
    if (!topic || !aspect) {
      const own = await fromFile(env, id, ask);
      if (own) a.push(own);
      continue;
    }
    const book = topic.up === "schools" ? (taught ?? b) : b;
    await topic.load?.(env, book);
    const { told, looked } = on("", () => tell(book, topic, aspect));
    first.set(ask, told);
    // An answer that begins with what it isn't, as a county's receipt in one of its towns, needs a page of its own to say so.
    // Whose schools they are stands over the building.
    const few = topic.up === "schools" && book.few;
    if (!told?.say || told.lacks || told.unfair || (told.instead && !few) || !answers(ask, told)) {
      const own = await fromFile(env, id, ask);
      if (own) a.push(own);
      continue;
    }
    const said = [told.word, told.say].join();
    const changes = (BY_LAW.has(ask) ? firsts : looked || LOADED.has(ask) ? yearly : []).find((day) => {
      const { laws } = book;
      // The rules of a state were loaded for today.
      if (laws) book.laws = { ...laws, today: day };
      const { told: then } = on(day, () => tell(book, topic, aspect));
      book.laws = laws;
      return [then?.word, then?.say].join() !== said;
    });
    const lasts = [ask === "congress" ? lastOf(b.fact("congress")!, id.split("/")[0]) : dayBefore(turns(told.say)), changes ? dayBefore(changes) : ""];
    a.push([
      ask,
      // "Adam Smith." and "Water and sewers." are the answer, and what comes after says more about it.
      [told.word, inPart(told.say, told.line)].filter(Boolean).join(" "),
      told.as_of ?? "",
      spokenOf(told.source?.name ?? ""),
      // An estimate describes places like this one, so it is held against nothing.
      told.soft ? "" : (wide.exec(told.line ?? "")?.[1] ?? (await ofState(env, book, told))),
      // Only a number that somebody has confirmed may stand under a building.
      told.unchecked ? "" : (divided.exec(told.line ?? "")?.[1] ?? ""),
      // How often it is wrong, or for a confirmed total what it is for each resident and what is in it, in the answer's words.
      told.unchecked && !doubt.test(told.say)
        ? (doubt.exec(told.line ?? "")?.[0].trim() ?? "Nobody has checked that number.")
        : ask === "spending" && divided.test(told.line ?? "")
          ? inside(told.line!)
          : told.soft
            ? (sentences(told.line ?? "")[0] ?? "")
            : "",
      lasts.filter(Boolean).toSorted()[0] ?? "",
    ]);
    const [, now, then, day] = later.exec(told.say.replaceAll("**", "")) ?? [];
    if (day) soon = { id: ask, now, then, day: new Date(day + " UTC").toISOString().slice(0, 10) };
  }
  const lit = new Set(a.map(([ask]) => ask));
  const none: string[] = [];
  for (const ask of behind(b.kind as Kind, lit)) {
    const book = taught && (askOf(ask)?.topic.up ?? unheld.find((u) => u.id === ask)?.schools) ? taught : b;
    if (!lit.has(ask) && (await silent(env, book, ask, first.get(ask)))) none.push(ask);
  }
  const money = b.rows.facts.filter((f) => f.id === "receipt" || f.id === "who-spends") as Fact[];
  const teach = town ? ((await teachIn(env.DB_us, id)) ?? []) : [];
  const counties = b.place.county.split("|").filter(Boolean);
  const county = mainCounty(id, b.place.county);
  const near = [...(county ? [county] : []), ...counties, ...(run ? [run.id] : []), ...teach.map((d) => d.id)];
  const names = await named(env, [...new Set(near)], called(b.place.name));
  const twin = town ? await twinOf(env, b) : undefined;
  return {
    a,
    none,
    names: names.filter((n) => n.id !== id),
    ...(run && run.id !== id && !apart && { s: run.id }),
    ...((apart ?? whole) && { system: (apart ?? whole)!.name }),
    ...(shared && { shared }),
    ...(town && county && { c: county }),
    ...(soon && { soon }),
    ...(money.length && { money }),
    ...(twin && { twin }),
    state: b.place.stateName,
    ...(b.place.function && { does: b.place.function }),
    ...(b.few && { few: true as const }),
  };
}
async function named(env: Databases, ids: string[], beside: string): Promise<Named[]> {
  if (!ids.length) return [];
  const { results } = await env.DB_us.prepare(
    "SELECT id,name,kind FROM places WHERE id IN (SELECT value FROM json_each(?)) AND active=1",
  )
    .bind(JSON.stringify(ids))
    .all<Named & { kind: string }>();
  return ids.flatMap((id) => {
    const one = results.find((r) => r.id === id);
    if (!one) return [];
    const name = called(one.name);
    // The Town of Groton runs the schools of the city inside it, and both are called Groton.
    return [{ id, name: name === beside && ["city", "town"].includes(one.kind) ? `the ${upper(one.kind)} of ${name}` : name }];
  });
}
/** Two places can share a name. New York has a Town of Naples around the village called Naples, and Vermont a town and a city
    that are both called Rutland. */
async function twinOf(env: Databases, { place }: Book) {
  const name = called(place.name);
  const { results } = await env.DB_us.prepare(
    "SELECT id,name,kind,county FROM places WHERE state=? AND kind IN ('city','town') AND name IN (?,?,?) AND id<>? AND active=1",
  )
    .bind(place.state, name, "Town of " + name, name.replace(/^Town of /, ""), place.id)
    .all<Named & { kind: string; county: string }>();
  const mine = place.county.split("|");
  const one = results.find((r) => r.county.split("|").some((c) => c && mine.includes(c)));
  return one && { id: one.id, name: one.name === place.name ? `${one.kind === "town" ? "Town" : "City"} of ${name}` : called(one.name) };
}
