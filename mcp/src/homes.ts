import { percent, usd } from "./asks.ts";
import { open, type Book } from "./book.ts";
import type { Databases } from "./data.ts";
import { mainCounty, teachIn } from "./lookup.ts";
import { spokenOf } from "./spoken.ts";
import { askOf, schools, tell, type Told } from "./straight.ts";
import { CAREFUL } from "../../site/src/country/checked.ts";
import { lastOf } from "../../site/src/country/seats.ts";
import { called } from "../../site/src/country/words.ts";
import type { Fact, Named } from "../../site/src/country/types.ts";
import { asked, turns, type Home, type Lit, type Soon } from "../../site/src/country/home.ts";

/* Every short answer about one place at once, for the page of a town. It runs before the site is built and asks the same
   code as /answer, so nothing about a place is written down a second time. */

const asks = asked.map((id) => ({ id, ...askOf(id)! }));
for (const { id, topic } of asks) if (!topic) throw new Error(`The page of a town asks for ${id}, and no answer is called that.`);
/** "For all of Washington it is 15%." The answer says it, and the page draws it. */
const wide =
  /(?:For all of|Across) .+? it (?:is|was) (\$?\d[\d.,]*\d(?:%| minutes)?|\$?\d(?:%| minutes)?)(?=[.\s]|$)/;
/** "That is $2,509 for each resident." */
const divided = /That is (\$[\d,]+) for each resident\./;
/** What an answer says about a number of the Census Bureau's that nobody has confirmed, when it says it further down. */
const doubt = new RegExp(`(?:${CAREFUL}).*`);
/** "We can’t say" is honest at its own address, and no question that is answered. An amount below zero, after a refund, needs more than a line. Two rules of a state are worth a line only with their amount or their day. */
const answers = (ask: string, { say, question }: Told) =>
  !/^We (?:can’t say|don’t know)|\$-|-\$/.test(say) &&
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

/** On the day itself somebody else can sit there, and another rate holds. */
const dayBefore = (day: string) =>
  /^\d{4}-\d\d-\d\d$/.test(day) ? new Date(Date.parse(day) - 864e5).toISOString().slice(0, 10) : "";

export async function homeOf(env: Databases, id: string): Promise<Home | undefined> {
  const b = await open(env, id);
  if (!b) return;
  // A city or a county that runs its schools keeps them under a name of their own.
  const systems = [...b.rows.figures.keys()].some((k) => /^services-schools\/students\|./.test(k));
  const taught = systems ? await open(env, id, "*") : undefined;
  const a: Lit[] = [];
  let soon: Soon | undefined;
  for (const { id: ask, topic, aspect } of asks) {
    const book = topic.up === "schools" ? (taught ?? b) : b;
    await topic.load?.(env, book);
    const { told, looked } = on("", () => tell(book, topic, aspect));
    // An answer that begins with what it isn't, as a county's receipt in one of its towns, needs a page of its own to say so.
    if (!told?.say || told.lacks || told.unfair || told.instead || !answers(ask, told)) continue;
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
      [told.word, told.say].filter(Boolean).join(" "),
      told.as_of ?? "",
      spokenOf(told.source?.name ?? ""),
      wide.exec(told.line ?? "")?.[1] ?? (await ofState(env, book, told)),
      // Only a number that somebody has confirmed may stand under a building.
      told.unchecked ? "" : (divided.exec(told.line ?? "")?.[1] ?? ""),
      told.unchecked && !doubt.test(told.say) ? (doubt.exec(told.line ?? "")?.[0].trim() ?? "Nobody has checked that number.") : "",
      lasts.filter(Boolean).toSorted()[0] ?? "",
    ]);
    const [, now, then, day] = later.exec(told.say.replaceAll("**", "")) ?? [];
    if (day) soon = { id: ask, now, then, day: new Date(day + " UTC").toISOString().slice(0, 10) };
  }
  const money = b.rows.facts.filter((f) => f.id === "receipt" || f.id === "who-spends") as Fact[];
  const town = ["city", "town"].includes(b.kind);
  const run = town || b.kind === "county" ? await schools(env, b).catch(() => undefined) : undefined;
  const teach = town ? ((await teachIn(env.DB_us, id)) ?? []) : [];
  const counties = b.place.county.split("|").filter(Boolean);
  const county = mainCounty(id, b.place.county);
  const names = await named(env, [
    ...new Set([...(county ? [county] : []), ...counties, ...(run ? [run.id] : []), ...teach.map((d) => d.id)]),
  ]);
  const twin = town ? await twinOf(env, b) : undefined;
  return {
    a,
    names: names.filter((n) => n.id !== id),
    ...(run && run.id !== id && { s: run.id }),
    ...(town && county && { c: county }),
    ...(soon && { soon }),
    ...(money.length && { money }),
    ...(twin && { twin }),
    state: b.place.stateName,
    ...(b.place.function && { does: b.place.function }),
  };
}
async function named(env: Databases, ids: string[]): Promise<Named[]> {
  if (!ids.length) return [];
  const { results } = await env.DB_us.prepare(
    "SELECT id,name FROM places WHERE id IN (SELECT value FROM json_each(?)) AND active=1",
  )
    .bind(JSON.stringify(ids))
    .all<Named>();
  return ids.flatMap((id) => {
    const one = results.find((r) => r.id === id);
    return one ? [{ id, name: called(one.name) }] : [];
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
