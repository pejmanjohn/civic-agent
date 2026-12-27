import { keeping } from "./kept.ts";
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
  /** "confirm" is a council on a system we already read. */
  kind: "load" | "link" | "check" | "update" | "confirm";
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
  /** A program does it, in minutes. */
  easy?: true;
  pull?: number | null;
  topic?: string;
  /** Minutes it takes in the middle, from begun to sent. */
  minutes?: number;
  /** What a line of registry/wanted says about reading its file. */
  key?: string;
  table?: string;
  number?: string;
  totals?: string;
  like?: string;
  /** More addresses that the job takes, such as the same file of the year before, with a space between them. */
  also?: string;
  /** The years that this record lacks for the question it belongs to. */
  years?: number[];
  /** Changes when somebody makes that line better. */
  rev?: string;
  /** The result of this one is a better line in this file, and no folder. */
  row?: string;
  set?: Set;
  tried?: { word: string; times: number; last: string }[];
};
/** A question of registry/sets, and how far it is. */
export type Set = {
  id: string;
  title: string;
  /** In, and read by a second agent. */
  have: number;
  /** In, and not read yet. */
  unread: number;
  /** Sent, and not in yet. Only the Worker knows, from GitHub. */
  coming?: number;
  of: number;
  each: string;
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
  /** Records that a program can bring in from the council's own meeting system. */
  easy?: string[];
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

/** The same for one kind of place, to stand after its name: Marfa’s council votes, Lane County’s board votes. */
export function calls(record: string, kind: string) {
  if (record === "laws" && !hasCouncil({ kind }))
    return kind === "state" ? "legislators’ votes" : "board votes";
  if (record === "results" && kind === "school") return "graduation rates";
  if (record === "results" && (kind === "city" || kind === "town")) return "police results";
  if (record === "taxes") return "tax rates";
  return askFor(record).replace(/^the /, "");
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

/** The order in which a program's records are offered. A calendar asks nothing of its reader. */
const easiest = ["meetings", "officials", "laws"];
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
    // Minutes of work, and right every day after that. So it comes before anything that takes an hour. engine/wanted.py makes the same.
    const easy = card.easy?.includes(record) ?? false;
    const step = easiest.indexOf(record);
    const score =
      ((place.population ?? 0) * (easy ? 1 : known[sure]) * 0.5 * (dark ? (lit ? 2 : 3) : 1)) /
      (1 + (easy ? step / 10 : rank / 2));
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
      known: easy ? "opened" : sure,
      notes: easy
        ? `A program fills this from the place’s own meeting system, now and every day after that. There is no document to look for: ./civic new ${place.id}/${record}`
        : start.notes + (page ? found : ""),
      ...(easy && { easy: true as const }),
      asked: 0,
      score: Math.round(score * 10) / 10,
      minutes: easy ? (record === "laws" ? 15 : 5) : 10,
    };
  });
}

/** A county has commissioners, a township trustees and a school district a board. */
const hasCouncil = ({ kind }: Pick<Government, "kind">) => kind === "city" || kind === "tribe";
/** What a program brings in from a council's own meeting system. Only the calendar is done in minutes: on December 26, 2026, it came in from 17 councils
    in 20. A list of members has to be held against the council's own page, because around an election a system leaves out people who were elected
    again. Few systems have votes in a form that a program can read. */
export type Council = "meetings" | "officials" | "laws";
export function brings(page: string): Council[] {
  if (!URL.canParse(page)) return [];
  const { hostname, pathname } = new URL(page);
  if (/(?:^|\.)legistar\.com$/.test(hostname)) return ["meetings", "officials", "laws"];
  return /^\/agendacenter\b/i.test(pathname) ? ["meetings"] : [];
}
/** The minutes that it takes, whatever a list from an older build says. */
export const councilMinutes = (record: string) => (record === "meetings" ? 3 : 10);
function asks(place: Government, record: Council): Pick<Item, "title" | "why"> {
  const city = hasCouncil(place);
  const body = city ? whose(place.name) + " council" : "the board of " + place.name;
  if (record === "officials") return { title: `Who sits on ${body}`, why: `Who sits on ${body}, and since when?` };
  if (record === "meetings")
    return { title: `When ${body} meets`, why: `When does ${body} meet next, and what is on its agenda?` };
  return {
    title: city ? `${body}: who sits on it, and how each one voted` : `Who decides for ${place.name}, and how each one voted`,
    why: `What will ${city ? body : place.name} decide next, and how did each member vote?`,
  };
}
/** A council whose papers are on a system we already read. The same as `confirm` in engine/wanted.py. */
export const confirm = (place: Government, page: string, record: Council = "laws"): Item => ({
  id: `${place.id}/${record}`,
  place: place.id,
  record,
  kind: "confirm",
  ...asks(place, record),
  lights: 1,
  people: place.population ?? 0,
  where: page,
  file: "",
  format: "",
  known: "opened",
  notes:
    record === "laws"
      ? "Its papers are on a system we already read. Check that it is the right council, and the program does the rest."
      : "A program makes the whole record from its own meeting system, checks it, and brings it up to date every day. If it finds nothing there, let this one go." +
        (record === "officials" ? " Hold the names against the council's own page: around an election, a system can leave out people who were elected again." : ""),
  asked: 0,
  score: place.population ?? 0,
  minutes: councilMinutes(record),
});

/** What a program can read by itself, so that one agent brings it in. */
export const easy = new Set(["csv", "xlsx", "xls", "api"]);

// One release has one set of files, and an isolate serves one release.
const loaded = keeping<unknown>();
export const published = <T>(assets: Fetcher, path: string, empty: T) =>
  loaded(path, async () => {
    // The asset binding only uses the path.
    const r = await assets.fetch("http://localhost" + path);
    return r.ok ? r.json<T>() : empty;
  }) as Promise<T>;
export const listed = (assets: Fetcher, state: string) =>
  published<Item[]>(assets, "/wanted/" + state + ".json", []);
/** The kinds of place each statewide file is for and its format, the states with a light, and the councils that a program can read, with their page. */
export const aboutLists = (assets: Fetcher) =>
  published(assets, "/wanted/about.json", {
    covers: {} as Record<string, string[]>,
    formats: {} as Record<string, string>,
    lit: [] as string[],
    confirm: {} as Record<string, string>,
  });
