import about from "../../records/about.json" with { type: "json" };
import audits from "../../records/audits.json" with { type: "json" };
import budget from "../../records/budget.json" with { type: "json" };
import elections from "../../records/elections.json" with { type: "json" };
import first from "../../records/first.json" with { type: "json" };
import laws from "../../records/laws.json" with { type: "json" };
import lawsuits from "../../records/lawsuits.json" with { type: "json" };
import meetings from "../../records/meetings.json" with { type: "json" };
import officials from "../../records/officials.json" with { type: "json" };
import results from "../../records/results.json" with { type: "json" };
import services from "../../records/services.json" with { type: "json" };
import spending from "../../records/spending.json" with { type: "json" };
import taxes from "../../records/taxes.json" with { type: "json" };

/** Something a person can take. engine/wanted.py writes most of them, and `own` makes the same for any other place. */
export type Item = {
  id: string;
  place: string;
  record: string;
  kind: "load" | "link" | "check" | "update";
  title: string;
  why: string;
  lights: number;
  people: number;
  where: string;
  file: string;
  format: string;
  /** "sent" is a page that a neighbor sent and nobody has opened. */
  known: "opened" | "found" | "sent" | "none";
  notes: string;
  asked: number;
  score: number;
  pull?: number | null;
};
export type Government = {
  id: string;
  name: string;
  kind: string;
  state: string;
  county: string;
  population: number | null;
  population_year: string;
  website: string;
  function: string;
};
type Squares = Record<string, { own?: string; elsewhere?: string; sources?: string[] }>;
export type Dark = {
  squares: Squares;
  leads: { record: string; url: string }[];
  sources: { id: string; url: string }[];
};

const files = [budget, officials, laws, meetings, spending, audits, elections, taxes, services, results];
// The site and the engine use these names. Payments is left out, because it is never offered.
const names: Record<string, string> = {
  ...Object.fromEntries([...files, lawsuits].map((r) => [r.id, r.name])),
  about: about.name,
};
/** The records that somebody can be asked for. Payments isn't one. */
export const starting = new Set([...files, lawsuits].map((r) => r.id));
export const nameOf = (record: string) => (names[record] ?? record).toLowerCase();
/** What a person would call it: council votes, tax rates. Empty until records/<record>.json has its `ask`. */
export const askFor = (record: string) =>
  ([...files, lawsuits] as { id: string; ask?: string }[]).find((r) => r.id === record)?.ask ?? "";
type Start = { record: string; asks: string; look: string };

// The same words as DOES in engine/show.py.
export const does: Record<string, string> = {
  highway: "Roads",
  fire: "Fire",
  librar: "Libraries",
  transit: "Transit",
  parks: "Parks",
  "park and": "Parks",
  "water supply": "Water",
  "water/sewer": "Water",
  sewer: "Sewers",
  hospital: "Hospitals",
  health: "Health",
  housing: "Housing",
  port: "Ports",
  airport: "Airports",
  "air transport": "Airports",
  electric: "Power",
  correction: "Jails",
  police: "Police",
  "law enforcement": "Police",
  elementary: "Schools",
  school: "Schools",
  secondary: "Schools",
  "post-secondary": "Colleges",
};
export function work(place: { kind: string; function: string }) {
  const said = place.function.toLowerCase();
  if (place.kind === "school") return said.includes("post-secondary") ? "Colleges" : "Schools";
  return Object.entries(does).find(([key]) => said.includes(key))?.[1] ?? "";
}

export const whose = (name: string) => name + (name.endsWith("s") ? "’" : "’s");

/** Every square this place can have, in the order to look for them. */
function starts(place: Government, squares: Squares) {
  const found = new Map<string, { why: string; notes: string }>();
  const here = (text: string) => text.replaceAll("{place}", place.name);
  const said: Start[] = [
    ...((first.does as Record<string, Start[]>)[work(place)] ?? []),
    ...((first.kinds as Record<string, Start[]>)[place.kind] ?? []),
  ];
  for (const { record, asks, look } of said)
    if (record !== "payments" && !found.has(record)) found.set(record, { why: here(asks), notes: look });
  for (const r of files)
    if (r.id in squares && !found.has(r.id))
      found.set(r.id, { why: here(r.opens[0]), notes: r.where_to_look });
  return found;
}

const known = { opened: 1, found: 0.5, none: 0.25 };
const found = " A machine or a neighbor found this page. Open it first to see that it is the right one.";
export const boost = (asked: number) => 1 + Math.min(asked, 90) / 10;

function ownSite(place: Government, home: string) {
  const host = (url: string) => url.toLowerCase().replace(/^https?:\/\/(?:www\.)?|[/?#].*$/g, "");
  const listed =
    /directo/i.test(place.website) ||
    (home && place.id !== place.state && host(home) === host(place.website));
  return listed ? "" : place.website;
}

/** What one place is missing, the most useful first. `lit` says if its state has a light, and `home` is the state's website. */
export function own(place: Government, card: Dark, lit: boolean, home = ""): Item[] {
  const missing = [...starts(place, card.squares)].filter(([r]) => {
    const square = card.squares[r];
    return square?.own !== "loaded" && !square?.elsewhere;
  });
  const dark = !Object.values(card.squares).some((s) => s.own === "loaded" || s.elsewhere);
  return missing.map(([record, start], rank) => {
    const square = card.squares[record];
    const page =
      (square?.own === "link" && card.sources.find((s) => square.sources?.includes(s.id))?.url) ||
      card.leads.find((l) => l.record === record)?.url ||
      "";
    const sure = page ? "found" : "none";
    const score = ((place.population ?? 0) * known[sure] * 0.5 * (dark ? (lit ? 2 : 3) : 1)) / (1 + rank / 2);
    return {
      id: place.id + "/" + record,
      place: place.id,
      record,
      kind: "load",
      title: whose(place.name) + " " + nameOf(record),
      why: start.why,
      lights: 1,
      people: place.population ?? 0,
      where: page || ownSite(place, home),
      file: "",
      format: "",
      known: sure,
      notes: start.notes + (page ? found : ""),
      asked: 0,
      score: Math.round(score * 10) / 10,
    };
  });
}

// One release has one set of files, and an isolate serves one release.
const loaded = new Map<string, Promise<unknown>>();
export function published<T>(assets: Fetcher, path: string, empty: T): Promise<T> {
  let held = loaded.get(path) as Promise<T> | undefined;
  if (!held) {
    // The asset binding only uses the path.
    held = assets.fetch("http://localhost" + path).then((r) => (r.ok ? r.json<T>() : empty));
    loaded.set(path, held);
    held.catch(() => loaded.delete(path));
  }
  return held;
}
export const listed = (assets: Fetcher, state: string) =>
  published<Item[]>(assets, "/wanted/" + state + ".json", []);
/** The kinds of place each statewide file is for, and the states with a light. */
export const aboutLists = (assets: Fetcher) =>
  published(assets, "/wanted/about.json", { covers: {} as Record<string, string[]>, lit: [] as string[] });
