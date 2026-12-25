import type { Place } from "./lookup.ts";

export type Zip = {
  zip: string;
  /** The likeliest first, and counties last. Only the town when nearly all of the area is in one. */
  places: Place[];
  /** True when the ZIP code can open its town. */
  alone: boolean;
  say: string;
};

const WHOLE = /^\s*(\d{5})(?:-\d{4})?\s*$/;
/** In a question it has to stand where a place would: "schools in 43215", "zip code 43215", "Columbus, OH 43215". */
const INSIDE =
  /(?:\b(?:in|near|around|at|for|of|from|zip|zip ?code|[A-Z]{2})[\s:]+|,\s*)(\d{5})(?:-\d{4})?(?![\d,.]*\d)(?!\s*(?:people|students|dollars|residents|miles|%))/;
/** The ZIP code somebody typed, alone or in a question. A sum of money or a count isn't one. */
export const zipIn = (text: string) => WHOLE.exec(text)?.[1] ?? INSIDE.exec(text)?.[1];

/** Five digits anywhere else in a question: "trash day 80204". Whoever asks has to check that it is a ZIP code. */
const LOOSE =
  /(?<![\p{L}\p{N}_$#.,/-])(?<!\b(?:about|over|nearly|almost|only|under|than|least|most|earn|earns|make|makes|paid|pay|cost|costs|permit|case|ticket|invoice|number|no|route|highway|hwy|account|bill|or|to)\s+(?:is\s+)?)(\d{5})(?:-\d{4})?(?![\d,.]*\d)(?!\s*(?:people|students|dollars|residents|miles|bucks|feet|square|gallons|voters|homes|cars|%))/iu;
export const zipSomewhere = (text: string) => LOOSE.exec(text)?.[1];

const list = (names: string[]) =>
  names.length < 2 ? names.join("") : `${names.slice(0, -1).join(", ")} and ${names.at(-1)}`;
const SHOWN = 3;

/** What the Census Bureau's area for a ZIP code touches. A ZIP code is a set of mail routes, so it says so when there is a choice. */
export async function zipAreas(db: D1Database, zip: string): Promise<Zip> {
  const { results } = await db
    .prepare(
      `SELECT p.id,p.name,p.kind,p.county,z.alone,s.name AS state FROM zips z JOIN places p ON p.pk=z.place
      LEFT JOIN places s ON s.id=p.state WHERE z.zip=? AND p.active=1 ORDER BY z.n`,
    )
    .bind(zip)
    .all<Place & { alone: number; state: string }>();
  const places = results.map(({ id, name, kind, county }) => ({ id, name, kind, county }));
  if (!places.length)
    return {
      zip,
      places,
      alone: false,
      say: `The Census Bureau has no area for ZIP code ${zip}. Some ZIP codes only serve post office boxes or one building. Type the name of the town.`,
    };
  const named = (r: (typeof results)[number]) =>
    r.id === r.state || r.kind === "state" ? r.name : `${r.name}, ${r.state}`;
  if (results[0].alone)
    return {
      zip,
      places: places.slice(0, 1),
      alone: true,
      say: `ZIP code ${zip} is in ${named(results[0])}.`,
    };
  const towns = results.filter((r) => r.kind !== "county"),
    shown = (towns.length ? towns : results).slice(0, SHOWN),
    more = (towns.length || results.length) - shown.length,
    states = new Set(shown.map((r) => r.state));
  const names = shown.map((r, i) => (states.size > 1 || i === shown.length - 1 ? named(r) : r.name));
  const said = more ? `${names.join(", ")} and ${more} more` : list(names);
  if (!towns.length)
    return {
      zip,
      places,
      alone: false,
      say: `ZIP code ${zip} is in ${said}, outside any city or town we know.`,
    };
  return {
    zip,
    places,
    alone: false,
    say:
      towns.length > 1
        ? `ZIP code ${zip} covers parts of ${said}. A ZIP code follows mail routes, not town lines. Which one is yours?`
        : `ZIP code ${zip} covers ${said}, and homes outside it. A ZIP code follows mail routes, not town lines. Do you live inside ${shown[0].name}?`,
  };
}
