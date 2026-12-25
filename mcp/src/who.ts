import type { Book } from "./book.ts";
import type { Databases } from "./data.ts";
import { fits, newEngland } from "./help.ts";
import type { Unheld } from "./unheld.ts";
import { aboutLists, listed } from "./wanted.ts";
import type { Answer } from "../../site/src/country/answer.ts";

/* Who to ask for what we don't have, for a person who reads "Ask the City of Saginaw". A link is only there when somebody has
   opened that page. The site of a town, as the Census Bureau has it, is often old, so without a page there is no link. */

export type Who = Pick<NonNullable<Answer["missing"]>, "who" | "url" | "page" | "lights" | "of">;
type Office = Book["place"];
const territories = new Set(["pr", "gu", "vi", "as", "mp"]);

/** "The City of Saginaw", "The Village of Alsip", "Cherry Hill Township", "Winneshiek County", "The Hickory school district" */
export function formal({ id, name, kind, function: does }: Office) {
  const plain = name.replace(/^\((?:City|Town|Village) of\) /, "").replace(/^the /i, "");
  // The Census Bureau's name for Amherst, Massachusetts, is "Amherst Town city".
  if (/^ma\/.*-town$/.test(id)) return `The Town of ${plain.replace(/ Town$/, "")}`;
  if (id === "dc") return "The District of Columbia";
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
  if (typeof who === "object") return { who: who.name, url: who.url };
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
        ...(wide.lights > 1 && {
          lights: wide.lights,
          of: of.length === 1 ? many[of[0]] : "places",
        }),
      };
    }
  }
  const state = place.stateName || place.name;
  if (who === "state") return { who: office(state, record, ""), url: "" };
  // In New England the towns do what counties do elsewhere, and some cities are in no county.
  if (who === "county" && place.kind !== "county" && place.county && !newEngland.has(place.state)) {
    const county = await env.DB_us.prepare(
      "SELECT name FROM places WHERE id IN (SELECT value FROM json_each(?)) ORDER BY population DESC LIMIT 1",
    )
      .bind(JSON.stringify(place.county.split("|")))
      .first<string>("name");
    if (county) return { who: county, url: "" };
  }
  if (schools && b.system) return { who: b.name, url: "" };
  if (schools && ["city", "town"].includes(place.kind))
    return { who: `The ${place.name} school district`, url: "" };
  return { who: formal(place), url: "" };
}
