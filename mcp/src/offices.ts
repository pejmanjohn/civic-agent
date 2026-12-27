import table from "../../registry/offices.json" with { type: "json" };
import usa from "../../registry/state-offices.json" with { type: "json" };
import { open, type Book } from "./book.ts";
import { stillTheirs, type Databases } from "./data.ts";
import { OFFICE } from "./tax-up.ts";
import { teaching } from "./teach.ts";
import { aboutLists, easy, listed } from "./wanted.ts";
import type { Answer } from "../../site/src/country/answer.ts";

/* Whose job a thing is. An office is named only when a row says that this kind of thing belongs to that level of government in
   that state, with an address that proves it. The rows are in registry/offices.json, and registry/state_offices.py --check
   opens every proof. Whether a town or its county looks after something stands in its own budget. Without a row nobody is
   named, and nobody is guessed: we say that we don't know. */

type Row = {
  level: "federal" | "state" | "budget" | "own" | "schools";
  /** "The motor vehicle office of {state}" */
  who?: string;
  /** True wherever the row is, and only what its proof says. */
  say: string;
  /** The office in registry/state-offices.json, and the one that takes its place where a state has none. */
  office?: string;
  instead?: string;
  url?: string;
  page?: string;
  /** What to look for on the web beside the state's name, when no page of the office is known. */
  seek?: string;
  budget?: string;
  of?: string[];
  proof?: string;
  words?: string;
};
export const offices = table as Record<string, Row[]>;
const states = usa.states as Record<
  string,
  { page: string; offices: Record<string, { name: string; url: string; proof?: string }> }
>;

declare const proven: unique symbol;
type Shown = Pick<NonNullable<Answer["missing"]>, "url" | "page" | "lights" | "of" | "site">;
/** Whoever a thing belongs to. Only this file can make one, so nothing else can name an office. */
export type Office = Shown & {
  who: string;
  say: string;
  seek?: string;
  proof: string;
  readonly [proven]: true;
};
/** Nobody is in the table. What is left is where the place itself is on the web. */
export type Nobody = Shown & { who: ""; say: string };
export type Door = Office | Nobody;
const made = (office: Omit<Office, typeof proven>) => office as Office;

type Place = Book["place"];
const territories = new Set(["pr", "gu", "vi", "as", "mp"]);
/** "The City of Saginaw", "The Village of Alsip", "Cherry Hill Township", "Winneshiek County", "The Hickory school district" */
export function formal({ id, name, kind, function: does }: Place) {
  const plain = name.replace(/^\((?:City|Town|Village) of\) /, "").replace(/^the /i, "");
  // The Census Bureau's name for Amherst, Massachusetts, is "Amherst Town city".
  if (/^ma\/.*-town$/.test(id)) return `The Town of ${plain.replace(/ Town$/, "")}`;
  if (id === "dc") return "The District of Columbia";
  if (id === "us") return "The federal government";
  if (kind === "state") return territories.has(id) ? plain : `The state of ${plain}`;
  if (kind === "school")
    return /\b(?:district|system|unit)\b/i.test(plain)
      ? `The ${plain}`
      : /\b(?:schools?|academy|isd)\b/i.test(plain)
        ? plain
        : `The ${plain} school district`;
  if (/^(?:City|Town|Village|Borough|Township)\b.* of /.test(plain)) return `The ${plain}`;
  const [title] = /^(?:City|Town|Village|Borough|Township|Plantation)$/.exec(does ?? "") ?? [];
  return !["city", "town"].includes(kind) || !title || new RegExp(`\\b${title}$`, "i").test(plain)
    ? plain
    : `The ${title} of ${plain}`;
}
const possessive = (name: string) => name + (name.endsWith("s") ? "’" : "’s");

/** "Florida’s tax office", and "the state of Florida". */
const named = (who: string, its: string, state: string) =>
  who.replace("{state}’s", its).replace("{state}", state);

/** Where a place is on the web, and nothing when somebody else has that address by now. `site` is where the page searches for
    what we call the thing. */
export function website({ name, website: url }: { name: string; website: string }): Shown {
  // A few are a directory or somebody else's page.
  if (!url || /directo|\.pdf|agust\.com|rootsweb/i.test(url)) return { url: "" };
  const site = /^https?:\/\/(?:www\.)?([^/:?#]+)/i.exec(url)?.[1].toLowerCase();
  const plain = name.replace(/^\((?:City|Town|Village) of\) /, "");
  return {
    url,
    page: site === "usa.gov" ? "USA.gov" : `${possessive(plain)} website`,
    ...(site && { site }),
  };
}
const nobody = (place: Place, say = "We don’t know who has it."): Nobody => ({
  who: "",
  say,
  ...website(place),
});

/** Whether a state's file has what somebody asked for. One record holds several things, and a state keeps each at its own
    address: its crime counts don't have its test scores. */
const schoolish = /school|student|test|graduat|score|report card|education/i;
const crimes = /crime|offen[sc]e|police/i;
const homeTax = /property|levy|levies|mill|assess/i;
const only: Record<string, RegExp> = {
  // The list of a legislature's members doesn't have the governor, and no state's file has every mayor.
  governor: /governor|statewide/i,
  council: /mayor|council|local officials/i,
  "school-score": /rating|report card|accountab|grade/i,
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
  "crimes-solved": /clear|solv/i,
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
  "one-tax": /hotel|lodging|fuel|gas|excise|tobacco/i,
  "tax-bill": homeTax,
  "tax-rate": homeTax,
  "property-tax": homeTax,
  "property-tax-why": homeTax,
  // A file of tax rates doesn’t say who gets a homestead exemption.
  "home-tax-rules": /exempt|homestead|relief/i,
};
export const fits = {
  school: schoolish,
  holds: (about: string, record: string, title: string) =>
    only[about] ? only[about].test(title) : !["results", "services"].includes(record),
};
const many: Record<string, string> = {
  city: "cities",
  town: "towns",
  county: "counties",
  school: "school districts",
};

/** The part of a state that has such a page. Their names differ, and this is true in all of them. */
function keeps(state: string, record: string, title: string) {
  if (state === "District of Columbia") return "The District of Columbia";
  if (record === "taxes") return `${possessive(state)} tax office`;
  if (record === "elections") return `${possessive(state)} election office`;
  return record !== "audits" && schoolish.test(title)
    ? `${possessive(state)} education department`
    : `The state of ${state}`;
}
/** An official page that a person or a program has opened, and that has this record: the place's own, or one of its state for
    every place of its kind. */
async function opened(
  env: Databases,
  place: Place,
  record: string,
  about: string,
): Promise<Office | undefined> {
  if (!record || place.state === "tribes") return;
  const [list, { covers }] = await Promise.all([listed(env.ASSETS, place.state), aboutLists(env.ASSETS)]);
  const seen = list.filter(
    (i) =>
      i.record === record &&
      i.kind !== "check" &&
      i.known === "opened" &&
      i.where &&
      fits.holds(about, record, i.title),
  );
  const own = seen.find((i) => i.place === place.id);
  if (
    own &&
    place.id !== place.state &&
    (await stillTheirs(env, own.where, place.id, ...place.county.split("|")))
  )
    return made({ who: formal(place), say: "", url: own.where, page: own.title, proof: own.where });
  const wide = seen.find((i) => i.place === place.state && covers[i.id]?.includes(place.kind));
  if (!wide || !(await stillTheirs(env, wide.where, place.state))) return;
  const of = covers[wide.id].filter((k) => many[k]);
  const state = place.stateName || place.name;
  return made({
    who: keeps(state, record, wide.title),
    say: `${state} has one page for the whole state.`,
    url: wide.where,
    page: wide.title,
    proof: wide.where,
    // Only for a file that the line to paste leads to. See statewide() in next.ts.
    ...(wide.lights > 1 &&
      wide.kind === "load" &&
      easy.has(wide.format) && { lights: wide.lights, of: of.length === 1 ? many[of[0]] : "places" }),
  });
}

/** Whether a place's own budget pays for something, by the newest year the Census Bureau has. */
export function pays(b: Book, part: string) {
  return !!b.spent(part).at(-1)?.amount.some;
}
/** A city in two counties is mostly in the one with more people. */
export const countyOf = async (env: Databases, place: Place) => {
  if (!place.county || place.kind === "county") return;
  const first = await env.DB_us.prepare(
    "SELECT id FROM places WHERE id IN (SELECT value FROM json_each(?)) ORDER BY population DESC LIMIT 1",
  )
    .bind(JSON.stringify(place.county.split("|")))
    .first<{ id: string }>();
  return first ? open(env, first.id) : undefined;
};

async function byRow(env: Databases, b: Book, r: Row): Promise<Office | undefined> {
  const { place } = b;
  const proof = r.proof ?? "";
  const plain = place.name.replace(/^\((?:City|Town|Village) of\) /, "");
  if (r.level === "federal") return made({ who: r.who!, say: r.say, url: r.url!, page: r.page, proof });
  if (r.level === "own" && r.of && !r.of.includes(place.kind)) return;
  if (r.level === "own") return made({ who: formal(place), say: r.say, ...website(place), proof });
  // Virginia Beach runs its schools itself, and has no district with a name of its own.
  if (
    r.level === "schools" &&
    place.kind !== "school" &&
    !b.system &&
    b.all("services-schools/students").length
  )
    return made({ who: `${possessive(plain)} public schools`, say: r.say, ...website(place), proof });
  if (r.level === "schools")
    // The county's website isn't the one of a district that it only counts.
    return place.kind === "school" || b.system
      ? made({
          who: b.system ? b.name : formal(place),
          say: r.say,
          ...(b.system && !b.main ? { url: "" } : website(place)),
          proof,
        })
      : undefined;
  if (r.level === "budget") {
    const at = r.of!.includes("place") && pays(b, r.budget!) ? b : undefined;
    const county =
      !at && r.of!.includes("county")
        ? place.kind === "county"
          ? b
          : await countyOf(env, place)
        : undefined;
    const it = at ?? (county && pays(county, r.budget!) ? county : undefined);
    return (
      it &&
      made({
        who: formal(it.place),
        say: r.say.replace("{place}", it.name),
        ...website(it.place),
        proof: it.source("spending-governments/spending")?.url ?? "",
      })
    );
  }
  if (place.state === "tribes" || place.id === "us") return;
  const state = place.state === "dc" ? "D.C." : place.stateName || place.name;
  const own = states[place.state]?.offices;
  const its = r.office ? (own?.[r.office] ?? (r.instead ? own?.[r.instead] : undefined)) : undefined;
  const who = named(r.who!, possessive(state), state);
  if (its)
    return made({ who, say: r.say, url: its.url, page: its.name.replace(/ \(in Spanish\)$/, ""), proof });
  if (r.url) return made({ who, say: r.say, url: r.url, page: r.page, proof });
  const home = place.kind === "state" ? b : await open(env, place.state);
  // It is the front door of the whole state, and not a page of the office.
  return made({
    who,
    say: r.say,
    url: home ? website(home.place).url : "",
    ...(r.seek && { seek: `${state} ${r.seek}` }),
    proof,
  });
}

/** Who sets the value of a home there and takes the forms, by the state's own page behind <state>/taxes-rules. Their job is the
    state's, the county's or the town's, and the name says which. */
async function valuer(env: Databases, b: Book): Promise<Office | undefined> {
  const { place } = b;
  const who = OFFICE[place.state];
  if (!who) return;
  const at =
    /^your county/.test(who) || /^your parish/.test(who)
      ? place.kind === "county"
        ? b
        : await countyOf(env, place)
      : /city|town/.test(who) && ["city", "town"].includes(place.kind)
        ? b
        : undefined;
  const proof = `https://civic.sh/${place.state}/taxes-rules`;
  const tax = states[place.state]?.offices.taxes;
  const say = "State law sets the rules for taxing homes.";
  return /^(?:your|the assessor)/.test(who)
    ? made({ who, say, ...(at ? website(at.place) : { url: "" }), proof })
    : made({ who, say, url: tax?.url ?? "", page: tax?.name, proof });
}
const valued = new Set(["home-tax-rules", "property-tax-why"]);

/** The door for a thing that we don't have. */
export async function doorOf(
  env: Databases,
  b: Book,
  /** The subject, or the thing in unheld.ts. */
  thing: string,
  record = "",
  /** What is true when nobody can be named. */
  otherwise?: string,
): Promise<Door> {
  const values = valued.has(thing) && (await valuer(env, b));
  if (values) return values;
  for (const r of offices[thing] ?? []) {
    // What a page is known to have beats whoever has it in general, and never what the federal government keeps by itself.
    const page = r.level !== "federal" && record ? await opened(env, b.place, record, thing) : undefined;
    const office = page ?? (await byRow(env, b, r));
    if (office) return office;
  }
  const page = record && (await opened(env, b.place, record, thing));
  if (page) return page;
  // The town's own site isn't the door for a school when nobody knows which district teaches there.
  // Anderson County in Tennessee runs its schools itself, and the towns with several have been told them by name.
  const taught = b.kind !== "county" && !teaching(b.id).length && offices[thing]?.some((r) => r.level === "schools");
  return nobody(
    b.place,
    taught
      ? "We don’t know which school district covers it."
      : otherwise
        ? otherwise
        : undefined,
  );
}
/** What a model reads: who has it and where, or that we don't know. */
export const spokenDoor = (d: Door) =>
  [
    d.say,
    d.who
      ? d.url
        ? `${d.who}: ${d.url}.`
        : `It is with ${d.who.replace(/^The /, "the ")}. We don’t have a working address for its website.`
      : d.url && `Its website is ${d.url}.`,
  ]
    .filter(Boolean)
    .join(" ");
/** The door that is the same everywhere, for a question without a place. */
export function anywhere(thing: string): Office | undefined {
  const r = offices[thing]?.find((r) => r.url && (r.level === "federal" || r.level === "state"));
  return (
    r &&
    made({
      who: named(r.who!, "Your state’s", "your state"),
      say: r.say,
      url: r.url!,
      page: r.page,
      proof: r.proof ?? "",
    })
  );
}
