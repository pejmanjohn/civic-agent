import type { Book } from "./book.ts";
import type { Databases } from "./data.ts";
import { fits, newEngland } from "./help.ts";
import type { Unheld } from "./unheld.ts";
import { aboutLists, easy, listed } from "./wanted.ts";
import type { Answer } from "../../site/src/country/answer.ts";

/* Who to ask for what we don't have, for a person who reads "Ask the City of Saginaw". A link is there when somebody has
   opened that page. Otherwise it is the place's own website, which registry/websites.py opens once a month, or a search. */

export type Who = Pick<NonNullable<Answer["missing"]>, "who" | "url" | "page" | "lights" | "of" | "site">;
type Office = Book["place"];
const territories = new Set(["pr", "gu", "vi", "as", "mp"]);

/** "The City of Saginaw", "The Village of Alsip", "Cherry Hill Township", "Winneshiek County", "The Hickory school district" */
export function formal({ id, name, kind, function: does }: Office) {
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

/** The part of a state that keeps a kind of record. Their names differ, and this is true in all of them. */
function office(state: string, record: string, about: string) {
  const of = state === "District of Columbia" ? "D.C." : state;
  if (record === "taxes") return `The tax office of ${of}`;
  if (record === "elections") return `The elections office of ${of}`;
  if (record !== "audits" && fits.school.test(about)) return `The education department of ${of}`;
  return of === "D.C." ? "The District of Columbia" : `The state of ${of}`;
}
const many: Record<string, string> = {
  city: "cities",
  town: "towns",
  county: "counties",
  school: "school districts",
};

/** Its own website, for a thing that nobody has found the page of. `site` is where the page searches for what somebody typed. */
export function itsOwn({
  name,
  website,
}: {
  name: string;
  website: string;
}): Pick<Who, "url" | "page" | "site"> {
  // A few are a directory or somebody else's page.
  if (!website || /directo|\.pdf|agust\.com/i.test(website)) return { url: "" };
  const plain = name.replace(/^\((?:City|Town|Village) of\) /, "");
  const site = /^https?:\/\/(?:www\.)?([^/:?#]+)/i.exec(website)?.[1].toLowerCase();
  return {
    url: website,
    page: site === "usa.gov" ? "USA.gov" : `${plain}${plain.endsWith("s") ? "’" : "’s"} own website`,
    ...(site && { site }),
  };
}

export async function whoHas(
  env: Databases,
  b: Book,
  who: Unheld["who"],
  record: string,
  /** The subject or the thing that somebody asked for. */
  about: string,
  /** Whether it is about schools. Some towns have a district that isn't in our list. */
  schools = false,
): Promise<Who> {
  const { place } = b;
  if (typeof who === "object") return { who: who.name, url: who.url, ...(who.page && { page: who.page }) };
  if (record && place.state !== "tribes") {
    const [list, { covers }] = await Promise.all([listed(env.ASSETS, place.state), aboutLists(env.ASSETS)]);
    const seen = list.filter(
      (i) =>
        i.record === record &&
        i.kind !== "check" &&
        (i.known === "opened" || i.known === "found") &&
        i.where &&
        fits.holds(about, record, i.title),
    );
    const own = seen.find((i) => i.place === place.id);
    if (own && place.id !== place.state) return { who: formal(place), url: own.where, page: own.title };
    // One file of the state that has it for every place of this kind.
    const wide = seen.find((i) => i.place === place.state && covers[i.id]?.includes(place.kind));
    if (wide) {
      const of = covers[wide.id].filter((k) => many[k]);
      return {
        who: office(place.stateName || place.name, record, wide.title),
        url: wide.where,
        page: wide.title,
        // Only for a file that the line to paste leads to. See statewide() in next.ts.
        ...(wide.lights > 1 &&
          wide.kind === "load" &&
          easy.has(wide.format) && {
            lights: wide.lights,
            of: of.length === 1 ? many[of[0]] : "places",
          }),
      };
    }
  }
  const other = (id: string) =>
    env.DB_us.prepare(
      "SELECT name,website FROM places WHERE id IN (SELECT value FROM json_each(?)) ORDER BY population DESC LIMIT 1",
    )
      .bind(JSON.stringify(id.split("|")))
      .first<{ name: string; website: string }>();
  const state = place.stateName || place.name;
  if (who === "state") {
    const its = place.kind === "state" ? place : await other(place.state);
    return { who: office(state, record, ""), ...(its ? itsOwn(its) : { url: "" }) };
  }
  // In New England the towns do what counties do elsewhere, and some cities are in no county.
  if (who === "county" && place.kind !== "county" && place.county && !newEngland.has(place.state)) {
    const county = await other(place.county);
    if (county) return { who: county.name, ...itsOwn(county) };
  }
  // The county's website isn't the one of a district that it only counts.
  if (schools && b.system) return { who: b.name, ...(b.main ? itsOwn(place) : { url: "" }) };
  if (schools && ["city", "town"].includes(place.kind))
    return { who: `The ${place.name} school district`, url: "" };
  return { who: formal(place), ...itsOwn(place) };
}
