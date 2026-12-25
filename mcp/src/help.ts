import { cardFor } from "./cards.ts";
import { publicBase } from "./config.ts";
import type { Databases } from "./data.ts";
import { ask, enough, asked, type Miss } from "./live.ts";
import { missing, open, spot, statewide, titled, type Spot } from "./next.ts";
import { ANY, KEEP, promptFor } from "../../site/src/country/words.ts";
import { aboutLists, askFor, listed, nameOf } from "./wanted.ts";

/** The request a tool is answering. The address only meets Cloudflare's limiter. */
export type Visit = {
  ctx: ExecutionContext;
  address: string;
  /** Says if this address may still run something that reads many places. Without an answer, nothing like that runs. */
  analysis: () => Promise<boolean>;
  /** Counts an error that isn't the caller's, and lets the rest of the answer go on. */
  failed?: (error: unknown) => void;
};

export const askLine = (id: string, name: string, record?: string, words?: string) =>
  help(id, name, record, words);
function help(id: string, name: string, record?: string, words?: string) {
  const ask = words ?? (record ? askFor(record) : "");
  return {
    // The site prints the same line. It only looks, and it posts nothing.
    paste: id === "us" ? ANY : promptFor(name, ask),
    keep_going: KEEP,
    next: `${publicBase}/next/${id}${record && record !== "payments" ? "/" + record : ""}`,
    send: `${publicBase}/send?place=${id}&record=${record ?? "RECORD"}&link=OFFICIAL_ADDRESS`,
  };
}

/** Three things this place still needs, and what an agent does to add one. */
export async function wantedHere(env: Databases, { ctx }: Visit, id: string) {
  const place = await spot(env.DB_us, id);
  if (!place || id === "us") return;
  const [mine, list, holds, counts] = await Promise.all([
    missing(env, place, place.home),
    listed(env.ASSETS, place.state),
    open(env, ctx),
    asked(env, ctx),
  ]);
  const files = await statewide(env, place, list, mine);
  const times = (i: { id: string; asked: number }) => counts.find((a) => a.id === i.id)?.times ?? i.asked;
  mine.sort((a, b) => times(b) - times(a));
  const chosen = [...files.slice(0, place.id === place.state ? 3 : 1), ...mine].filter(
    (i, n, all) => all.findIndex((x) => x.id === i.id) === n,
  );
  return {
    wanted: chosen.slice(0, 3).map((i) => {
      const now = holds(i);
      return {
        id: i.id,
        title: i.title,
        why: i.why,
        where: i.where,
        known: i.known,
        ...(i.lights > 1 && { lights: i.lights }),
        ...(times(i) >= enough && { asked_in_30_days: times(i) }),
        ...(now ? { state: now.step, since: now.since } : { state: "nobody has it" }),
      };
    }),
    help: help(id, titled(place)),
  };
}

/** Who has a record that we don't: the official page we know, the county that certifies elections, or the place itself. */
async function holder(env: Databases, place: Spot, record: string, page: string, sure: boolean, about?: Gap) {
  if (about === "home tax") {
    const county = await biggest(env.DB_us, place.kind === "county" ? place.id : place.county);
    return `State law sets the rules, and in most states the county works out each bill.${county?.website ? ` ${county.name}: ${county.website}.` : ""}`;
  }
  if (about === "sales tax") {
    const state = await spot(env.DB_us, place.state);
    return `The tax office of the state publishes it.${state?.website ? ` The state’s site is ${state.website}.` : ""}`;
  }
  if (about === "congress")
    return "The U.S. House finds the member for an address: https://www.house.gov/representatives/find-your-representative.";
  if (page && sure) return `The official record is at ${page}.`;
  const county = record === "elections" && (await biggest(env.DB_us, place.county));
  // In New England the towns count the votes.
  if (county && ["city", "town", "school"].includes(place.kind) && !newEngland.has(place.state)) {
    return `${county.name} certifies the results${county.website ? `: ${county.website}` : ""}.`;
  }
  const site = place.website && !/directo/i.test(place.website) ? place.website : "";
  const own = site ? `Its own site is ${site}.` : "";
  const board =
    about === "mayor" && place.kind === "county"
      ? " Most counties are led by an elected board, not a mayor."
      : "";
  // Many states keep one kind of record for every place in them. Audits are at the state auditor, not at city hall.
  const [list, { covers }] = await Promise.all([listed(env.ASSETS, place.state), aboutLists(env.ASSETS)]);
  const wide =
    place.id !== place.state &&
    list.find(
      (i) => i.record === record && i.kind !== "check" && i.where && covers[i.id]?.includes(place.kind),
    );
  if (wide)
    return `${place.stateName} has one address for the whole state: ${wide.where}.${own ? " " + own : ""}${board}`;
  if (page) return `A machine found this page, and nobody has opened it yet: ${page}. ${own}`.trim();
  if (record === "audits" && place.id !== place.state)
    return `Places that spend a lot of federal money file their audit with the Federal Audit Clearinghouse: https://www.fac.gov. ${own}`.trim();
  return (own || "We don’t have a working address for its site.") + board;
}
/** Whoever has a record. `url` is empty when no address of theirs is known to open. Then a page offers a search for exactly them. */
export type Keeper = { name: string; url: string; say: string };
const unknown = (name: string, say = "") => ({
  name,
  url: "",
  say: `${say}We don’t have a working address for its site.`,
});
/** One record holds several things, and a state keeps each at its own address. Its crime counts don't have its test scores. */
const schoolish = /school|student|test|graduat|score|report card|education/i;
const crimes = /crime|offen[sc]e|police/i;
const homeTax = /property|levy|levies|mill|assess/i;
const only: Record<string, RegExp> = {
  // The list of a legislature's members doesn't have the governor, and no state's file has every mayor.
  governor: /governor|statewide/i,
  council: /mayor|council|local officials/i,
  reading: schoolish,
  math: schoolish,
  graduation: schoolish,
  crime: crimes,
  "property-crime": crimes,
  murder: crimes,
  robbery: crimes,
  assault: crimes,
  burglary: crimes,
  "vehicle-theft": crimes,
  shootings: crimes,
  "one-crime": crimes,
  homeless: /homeless|shelter/i,
  staff: /staff|employee|payroll|salar|pay\b/i,
  pay: /staff|employee|payroll|salar|pay\b/i,
  "police-conduct": /use of force|complaint|response time/i,
  teachers: schoolish,
  students: schoolish,
  "class-size": schoolish,
  "teacher-pay": /salar|teacher pay/i,
  traffic: /crash|traffic/i,
  drugs: /death|overdose|health/i,
  water: /water/i,
  "sales-tax": /sales/i,
  "income-tax": /income/i,
  "tax-bill": homeTax,
  "tax-rate": homeTax,
  "property-tax": homeTax,
  "property-tax-why": homeTax,
  receipt: homeTax,
  // A file of tax rates doesn’t say who gets a homestead exemption.
  "home-tax-rules": /exempt|homestead|relief/i,
};
/** Whether a state's file has what somebody asked for. Results and services hold many things, so an address counts there only
    when we know that it has this one. */
export const fits = {
  school: schoolish,
  holds: (about: string, record: string, title: string) =>
    only[about] ? only[about].test(title) : !["results", "services"].includes(record),
};
/** Who really has what we don't, with an official address when we know one. `about` is the subject somebody asked for. */
export async function keeper(
  env: Databases,
  place: {
    id: string;
    name: string;
    kind: string;
    state: string;
    stateName: string;
    county: string;
    website: string;
  },
  who: "place" | "county" | "state" | { name: string; does?: string; url: string },
  record?: string,
  about = "",
): Promise<Keeper | undefined> {
  if (typeof who === "object")
    return { name: who.name, url: who.url, say: `${who.name}${who.does ? " " + who.does : ""}: ${who.url}.` };
  if (record && place.id !== place.state) {
    const [list, { covers }] = await Promise.all([listed(env.ASSETS, place.state), aboutLists(env.ASSETS)]);
    const wide = list.find(
      (i) =>
        i.record === record &&
        i.kind !== "check" &&
        i.where &&
        covers[i.id]?.includes(place.kind) &&
        fits.holds(about, record, i.title),
    );
    if (wide)
      return {
        name: place.stateName,
        url: wide.where,
        say: `${place.stateName} has one address for the whole state: ${wide.where}.`,
      };
  }
  if (who === "state") {
    const state = await spot(env.DB_us, place.state);
    if (!state) return;
    return state.website
      ? { name: state.name, url: state.website, say: `Ask the state. Its site is ${state.website}.` }
      : unknown(state.name, "Ask the state. ");
  }
  if (who === "county" && place.kind !== "county" && place.county) {
    const county = await biggest(env.DB_us, place.county);
    // Without an address it is still the county's. The city's own site would be the wrong door.
    if (county)
      return county.website
        ? {
            name: county.name,
            url: county.website,
            say: `${county.name} has it. Its site is ${county.website}.`,
          }
        : unknown(county.name, `${county.name} has it. `);
  }
  if (place.website && !/directo/i.test(place.website))
    return { name: place.name, url: place.website, say: `Its own site is ${place.website}.` };
  return unknown(place.name);
}
/** A city in two counties is mostly in the one with more people. */
const biggest = (db: D1Database, counties: string) =>
  db
    .prepare(
      "SELECT name,website FROM places WHERE id IN (SELECT value FROM json_each(?)) ORDER BY population DESC LIMIT 1",
    )
    .bind(JSON.stringify(counties.split("|")))
    .first<{ name: string; website: string }>();
export const newEngland = new Set(["ct", "ma", "me", "nh", "ri", "vt"]);

/** What a question is about, when that is narrower than a record. */
export type Gap = "congress" | "home tax" | "sales tax" | "mayor";

/** For a record we don't hold: that we don't, who does, and only then how to add it. An agent can stop looking here. */
export async function notHere(env: Databases, { ctx, address }: Visit, miss: Miss, about?: Gap) {
  const place = await spot(env.DB_us, miss.place);
  if (!place) return;
  ctx.waitUntil(ask(env, address, miss));
  const { squares } = await cardFor(env.ASSETS, miss.place);
  const item = (await missing(env, place, place.home)).find((i) => i.record === miss.record);
  const link = (squares as Record<string, { own?: string }>)[miss.record]?.own === "link";
  const page = item && item.known !== "none" ? item.where : "";
  const what =
    about === "home tax"
      ? "We don’t have the rules for taxing homes in"
      : about === "sales tax"
        ? "We don’t have the sales tax rate of"
        : about === "congress"
          ? "We can’t say yet which member of Congress serves"
          : miss.record === "officials"
            ? "We don’t know yet who holds office in"
            : miss.record === "budget"
              ? "We don’t have the budget of"
              : place.kind === "state" && miss.record === "laws"
                ? "We don’t have the votes on bills in the legislature of"
                : `We don’t have ${askFor(miss.record) || nameOf(miss.record)} for`;
  const add =
    miss.record === "payments"
      ? "Lists of payments can hold private names, so only maintainers add them."
      : item?.easy
        ? "A program can bring it in from the place’s own meeting system, in minutes. An agent only has to start it. The line to paste is in help."
        : "Anyone can add it. The line to paste is in help.";
  return {
    say: `${what} ${titled(place)}. ${await holder(env, place, miss.record, page, link, about)} ${add}`,
    look_for: item?.notes,
    help: help(place.id, titled(place), miss.record),
  };
}
