/* Everybody who decides something at a street address. The address is somebody's home. It is in the body of the request and
   in the body of ours to the Census Bureau, and nowhere else: never in an address of ours, a log, a cache, an error or a
   database. What people pass on is /who/<town>, which names places and never an address. */
import { copyDay, NEXT, termDay } from "../../site/src/country/seats.ts";
import { deflateSync } from "node:zlib";
import { LOOK_UP, day, members, nth, seatId, vacant } from "./congress.ts";
import { councilsOf } from "./council-answer.ts";
import type { Databases } from "./data.ts";
import { grades, groups, forLinks, homesOf, livedOf, ours, upper1, type Lived } from "./levels.ts";
import { teaching } from "./teach.ts";
import finders from "./finders.json";
import { holding, located, roster, whereIs, type Half, type Roster, type Seat } from "./legislature.ts";
import { today } from "./live.ts";
import { locate } from "./lookup.ts";
import { alarm, inWords as helpInWords } from "./alarm.ts";
import { onlyAddress, sounds } from "./only-address.ts";
import { published } from "./wanted.ts";
import {
  overSlots,
  refusedSlots,
  type Body,
  type Over,
  type OverSlots,
  type Person,
  type Refused,
  type Reply,
} from "../../site/src/country/over.ts";
import { inSpanish } from "../../site/src/country/help.ts";
import { SEEN } from "../../site/src/country/look.ts";
import { asSent, LONGEST, postBox, streetAddress } from "../../site/src/country/typed.ts";
import { asOnItsPage, type Each } from "./own-page.ts";
import { type HomeFile, homeFile, homeIn } from "../../site/src/country/home.ts";
import { factsOf, SPENT } from "../../site/src/country/settled.ts";
import { sharePicture } from "../../site/src/country/sharepic.ts";
import { called, inWords, list, month, noun } from "../../site/src/country/words.ts";
import type { Fact as PageFact, Kind } from "../../site/src/country/types.ts";

/** Lookups on one day, from everybody together. Each asks the Bureau once or twice. */
export const mostInADay = 50_000;

/* What the Census Bureau says */

type Area = { GEOID: string; NAME: string; FUNCSTAT: string };
type Match = { matchedAddress: string; geographies: Record<string, Area[]> };
class Silent extends Error {}

/** Its older set of districts, from before the 2026 elections. */
const EARLIER = "ACS2025_Current";
/** These drew new House districts for the 120th Congress. The Bureau says nobody else did:
    https://www.census.gov/programs-surveys/decennial-census/about/rdo/congressional-districts.html */
const REDRAWN = new Set(["al", "ca", "fl", "la", "nc", "oh", "tn", "tx", "ut"]);
/** The Bureau's address service still has the map that Missouri passed in 2025. The Supreme Court kept it out of the 2026
    election on September 23, 2026, so Missouri's districts are the ones it had. */
const NEVER_USED = new Set(["mo"]);

/** One request, with the address in its body. Nothing about it is kept, also not by Cloudflare, and it follows no redirect. */
async function bureau(
  env: Databases,
  address: string,
  vintage: string,
  signal: AbortSignal,
): Promise<Match[]> {
  const url = new URL(env.BUREAU);
  if (url.hostname !== "geocoding.geo.census.gov" && url.hostname !== "127.0.0.1") throw new Silent();
  try {
    const reply = await fetch(url, {
      method: "POST",
      headers: { "User-Agent": "civic-data-client/1.0" },
      body: new URLSearchParams({
        address,
        benchmark: "Public_AR_Current",
        vintage,
        layers: "all",
        format: "json",
      }),
      redirect: "manual",
      cache: "no-store",
      signal,
    });
    const said = reply.ok ? await reply.json<{ result?: { addressMatches?: Match[] } }>() : undefined;
    if (!Array.isArray(said?.result?.addressMatches)) throw new Silent();
    return said.result.addressMatches;
  } catch {
    // Whatever went wrong, the message could hold the address.
    throw new Silent();
  }
}

const layer = (m: Match, name: RegExp) =>
  Object.entries(m.geographies).flatMap(([k, areas]) => (name.test(k) ? areas : []));
const district = (m: Match | undefined, congress: number) =>
  m && layer(m, new RegExp(`^${congress}th Congressional Districts$`))[0]?.GEOID.slice(2);

const PLACES: [layer: RegExp, kinds: string[]][] = [
  [/^Incorporated Places$|^Consolidated Cities$/, ["city"]],
  [/^County Subdivisions$/, ["town", "city"]],
  [/^Counties$/, ["county", "city"]],
  [/ School Districts$/, ["school"]],
];
/** A city and a school district can share a number, so the kind goes with it. */
const keys = (m: Match) =>
  PLACES.flatMap(([name, kinds]) => layer(m, name).flatMap((a) => kinds.map((k) => k + ":" + a.GEOID)));
const same = (a: Match, b: Match) =>
  JSON.stringify([keys(a), district(a, NEXT.congress)]) ===
  JSON.stringify([keys(b), district(b, NEXT.congress)]);

const WORDS: Record<string, string> = {
  north: "n",
  south: "s",
  east: "e",
  west: "w",
  northeast: "ne",
  northwest: "nw",
  southeast: "se",
  southwest: "sw",
};
const parts = (text: string) => {
  const words = text
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, " ")
    .trim()
    .split(" ")
    .map((w) => WORDS[w] ?? w);
  return {
    number: words[0].replace(/\D/g, ""),
    ways: words.filter((w) => /^(?:[ns]?[ew]|[ns])$/.test(w)),
    zip: words
      .slice(1)
      .filter((w) => /^\d{5}$/.test(w))
      .at(-1),
  };
};
/** The Bureau takes the closest address it has. 200 N Spring St comes back as 200 S Spring St, a mile away. */
export function moved(typed: string, read: string) {
  const [a, b] = [parts(typed), parts(read)];
  return (
    a.number !== b.number || a.ways.some((w) => !b.ways.includes(w)) || !!(a.zip && b.zip && a.zip !== b.zip)
  );
}

/* What we hold about each place */

type Row = {
  pk: number;
  id: string;
  geoid: string;
  name: string;
  kind: Kind;
  does: string;
  county: string;
  population: number | null;
  facts: string | null;
  spent: string | null;
  filled: string | null;
};
type Fact = Pick<PageFact, "id" | "say" | "short" | "label" | "through" | "trust" | "careful">;
type Local = Body & Each;

const COLUMNS = `p.pk,p.id,p.geoid,p.name,p.kind,p.function does,p.county,p.population,t.json facts,${SPENT} FROM places p LEFT JOIN facts t ON t.place=p.pk`;
const when = (through: string) =>
  through.slice(5) === "12-31" ? "in " + through.slice(0, 4) : "in the year ending " + month(through);
const usd = (n: number) => "$" + Math.round(n).toLocaleString("en-US");

function local(p: Row): Local {
  const facts = factsOf<Fact>(p, p);
  const fact = (id: string) => facts.find((f) => f.id === id);
  const spending = fact("spending"),
    biggest = fact("biggest"),
    lines: string[] = [];
  const body: Local = {
    kind: p.kind as Body["kind"],
    id: p.id,
    name: called(p.name),
    lines,
    what:
      p.kind === "school"
        ? ["The school district", grades(p)].filter(Boolean).join(", ")
        : "The " + noun({ id: p.id, kind: p.kind, name: p.name }, p.does),
  };
  if (p.kind === "school") {
    const students = fact("students"),
      each = fact("per-student");
    if (each ?? students)
      Object.assign(
        body,
        each
          ? { big: each.short, says: `spent ${each.label}.` }
          : { big: students!.short, says: students!.label + "." },
      );
    return body;
  }
  const shown = [spending, ...["property-tax", "staff", "people"].map(fact)].find(
    (f) => f && f.trust !== "contradicted",
  );
  if (shown)
    Object.assign(body, {
      big: shown.short.replace(/^about/, "About"),
      says: `${shown === spending && !/^spent/.test(shown.label) ? "spent " : ""}${shown.label}.${shown.careful ? ` ${shown.careful}` : ""}`,
    });
  // Only a number that somebody has confirmed stands beside the others.
  if (spending && !spending.trust && /^for each resident/.test(spending.label))
    body.each = { usd: Number(spending.short.replace(/[$,]/g, "")), through: spending.through };
  if (spending && biggest?.short && biggest.trust !== "contradicted")
    lines.push(
      `The largest share, ${biggest.short}, ${biggest.label.replace(/^of spending /, "").replace(/ police$/, p.kind === "county" ? " the sheriff and police" : " police")}.`,
    );
  return body;
}

async function onTheirPages(env: Databases, bodies: Local[]) {
  const homes = await Promise.all(
    // These files are large and many, so none of them is kept.
    bodies.map(async ({ id, one_of }) => {
      if (!id || one_of) return;
      const file = await env.ASSETS.fetch("http://localhost" + homeFile(id)).then((r) => (r.ok ? r.json<HomeFile>() : undefined), () => undefined).catch(() => undefined);
      return homeIn(file, id);
    }),
  );
  return bodies.map((b, i) => asOnItsPage(b, homes[i]));
}

/** Names the one that spends the most, and gives each a bar. Only when every one of them has a number of its own, for about
    the same year. The name also needs a clear lead. */
function largest(bodies: Local[]) {
  if (bodies.length < 2 || bodies.some((b) => !b.each || b.one_of)) return;
  const ends = bodies.map((b) => Date.parse(b.each!.through));
  if (Math.max(...ends) - Math.min(...ends) > 366 * 86_400_000) return;
  const [first, second] = bodies.toSorted((a, b) => b.each!.usd - a.each!.usd);
  for (const b of bodies) b.bar = Math.max(1, Math.round((100 * b.each!.usd) / first.each!.usd));
  if (first.each!.usd < 1.1 * second.each!.usd) return;
  const alike = bodies.filter((b) => b.kind === first.kind);
  return alike.length > 1 ? first.name : first.what.replace(/^The /, "the ").replace(/,.*/, "");
}

const FOR: [RegExp, string][] = [
  [/fire|emergency/i, "fire"],
  [/water supply|water\/sewer/i, "water"],
  [/sewer/i, "sewers"],
  [/drain|flood|dik/i, "drainage"],
  [/housing/i, "housing"],
  [/hospital|health/i, "health"],
  [/librar/i, "libraries"],
  [/park|recreation/i, "parks"],
  [/soil|conservation/i, "soil conservation"],
  [/irrigation|reclamation/i, "irrigation"],
  [/cemeter/i, "cemeteries"],
  [/highway|road/i, "roads"],
  [/transit|air trans|port/i, "transport"],
];
/** The special districts of the county this address is in, counted as on the county's own page. No national list says which
    land each one covers. */
async function districtsOf(
  db: D1Database,
  county?: { id: string; name: string },
): Promise<Over["districts"]> {
  if (!county) return;
  const { results } = await db
    .prepare(
      `SELECT p.function does,count(*) n FROM counties c JOIN places p ON p.pk=c.place
      WHERE c.county=(SELECT pk FROM places WHERE id=?) AND p.kind='district' AND p.active=1 AND p.census_id<>'' GROUP BY p.function`,
    )
    .bind(county.id)
    .all<{ does: string; n: number }>();
  const times = new Map<string, number>();
  for (const { does, n } of results) {
    const word = FOR.find(([fits]) => fits.test(does))?.[1];
    if (word) times.set(word, (times.get(word) ?? 0) + n);
  }
  const n = results.reduce((sum, r) => sum + r.n, 0);
  const kinds = [...times].sort((a, b) => b[1] - a[1]).map(([word]) => word);
  if (!n || !kinds.length) return;
  return {
    county: county.id,
    name: called(county.name),
    n,
    kinds: kinds.length > 3 ? [...kinds.slice(0, 3), "more"] : kinds,
  };
}

/** One body for a city and its county: Honolulu, Denver, Juneau, Baton Rouge. */
const BOTH = /county|and borough|parish|consolidated|unified|metro/i;
const COUNTY: Record<string, string> = { la: "parish", ak: "borough" };
/** The state itself runs every public school in these. */
const STATE_RUNS = new Set(["hi", "dc", "pr", "gu", "vi", "as", "mp"]);
const isTerritory = (id: string) => STATE_RUNS.has(id) && id !== "hi";
/** Some cities and counties run the schools, so the schools have no page of their own. Whose they are, if we know. */
async function runs(db: D1Database, own: Row[], state: Row) {
  if (STATE_RUNS.has(state.id)) return state.id;
  return db
    .prepare(
      `SELECT p.id FROM places p CROSS JOIN figures f ON f.place=p.pk WHERE p.id IN (SELECT value FROM json_each(?))
      AND f.measure=(SELECT pk FROM measures WHERE id='us/services-schools/students') ORDER BY p.kind='county' LIMIT 1`,
    )
    .bind(JSON.stringify(own.map((p) => p.id)))
    .first<string>("id");
}

/* The state and Congress */

const seatName = (name: string) =>
  name
    .replace(
      /^(?:State |Legislative )?(?:\((?:Senate|House)\) |Senate |House |Legislative |Assembly |Representative |Delegate )?(?=District)/,
      "",
    )
    .replace(/ State House District$/, "")
    .replace(/ Senatorial District$/, " District")
    .replace(/^District (?=[A-Z][a-z])/, "")
    .replace(/\b0+(?=\d)/, "");

const HALVES = ["upper", "lower"] as const;
/** One district in each chamber, with the Census number and what to call it. */
type In = Partial<Record<Half, { code: string; name: string }>>;
const LEVEL = { upper: /State Legislative Districts - Upper$/, lower: /State Legislative Districts - Lower$/ };
const districtsAt = (m: Match): In =>
  Object.fromEntries(
    HALVES.flatMap((half) =>
      layer(m, LEVEL[half])
        .slice(0, 1)
        .map((a) => [half, { code: a.GEOID, name: seatName(a.NAME) }]),
    ),
  );
/** Until that day the people elected on the older lines sit, and only the older set of districts says who they are. */
const OLDER_LINES: Record<string, string> = { mi: "2027-01-01", mn: "2027-01-04" };
const member = (s: Seat): Person => ({ name: s.name, about: `${s.office}, ${s.seat}. Until ${day(s.until)}.`, url: s.url });

function legislature(state: Row, now: string, r: Roster | undefined, at: In | undefined, next?: In): Body {
  const url = (finders as Record<string, string>)[state.id],
    called_ = (half: Half) => (half === "upper" ? (state.id === "ne" ? "Its only house" : "State Senate") : `State ${ASSEMBLY.has(state.id) ? "Assembly" : "House"}`);
  const seats = HALVES.flatMap((half) => (r && at?.[half] ? holding(r, half, at[half].code) : []));
  const people = seats.filter((s) => !vacant(s)).map(member),
    ends = [...new Set(seats.map((s) => s.until))].sort()[0];
  const says = (d: In) =>
    d.upper && d.lower && d.upper.name === d.lower.name
      ? `State Senate and ${ASSEMBLY.has(state.id) ? "Assembly" : "House"}: **${d.upper.name}**.`
      : HALVES.flatMap((half) => (d[half] ? [`${called_(half)}: **${d[half].name}**.`] : [])).join(" ");
  const lines = [
    at ? says(at) : "Which district it is depends on the address.",
    ...seats
      .filter(vacant)
      .map((s) => `The seat for ${s.seat} ${s.since ? `has been empty since ${day(s.since)}` : "is empty"}.`),
    at && next && says(at) !== says(next) ? `From ${day(OLDER_LINES[state.id])}: ${says(next)}` : "",
    // Terms that end within three months. Whoever won in November starts then.
    ends && Date.parse(ends) - Date.parse(now) < 90 * 86_400_000
      ? `Whoever won the last election starts on ${day(ends)}. The names here change when the state’s own list does.`
      : "",
    at && r?.over.some((s) => at[s.half]?.code === s.district)
      ? "New members have started, and not all of their names are in our records yet."
      : "",
    at && state.id === "nh" ? "Some towns share a second House seat with their neighbors. The state’s own list has both." : "",
    at && r && state.id === "pr" ? "All of Puerto Rico elects more members, who aren’t listed here." : "",
  ].filter(Boolean);
  return {
    kind: "legislature",
    name: `The ${called(state.name)} legislature`,
    what: "State laws",
    ...(people.length && { people }),
    lines,
    ...(url && {
      see: { says: people.length ? "Check it on the state’s own site" : "See who holds these seats, on the state’s own site", url },
    }),
  };
}
const ASSEMBLY = new Set(["ca", "ny", "nv", "nj", "wi"]);
/** The people of one ward and the ones everybody elects. D.C.'s Council does a legislature's work. */
const council = (r: Roster | undefined, ward: string): Person[] =>
  (r ? [...holding(r, "upper", ward), ...holding(r, "upper", "")] : []).filter((s) => !vacant(s)).map(member);
/** The districts of a town, when every address in it has the same ones. */
async function sameForAll(db: D1Database, town: Row, now: string, r?: Roster): Promise<In | undefined> {
  const { in: found } = await located(db, town, now);
  if (!found.upper.length || found.upper.length > 1 || found.lower.length > 1) return;
  return Object.fromEntries(
    HALVES.flatMap((half) =>
      found[half].map(({ district }) => [half, { code: district, name: whereIs(r ? holding(r, half, district) : [], district) }]),
    ),
  );
}

function theState(state: Row): Body {
  const { each: _, ...body } = local(state);
  const what =
    state.id === "dc"
      ? "The city, which does a state’s work too"
      : isTerritory(state.id)
        ? "The territory"
        : "The governor and the state’s agencies";
  return { ...body, kind: "state", what };
}

type Seats = Awaited<ReturnType<typeof members>>;
const WINNER =
  "Whoever won it in November 2026 holds the seat from then on. We add the name when the official list has it.";
type Codes = { code: string; share?: string }[];
/** `now` and `next` are the districts: one for an address, and maybe several for a town. */
function congress(seats: Seats, state: Row, now: Codes, next: Codes | undefined, now_day: string): Body[] {
  const seat = (code: string) => seatId(state.id, code === "98" ? "0" : code);
  const called_ = (code: string) =>
    nth("District " + Number(code === "98" ? 0 : code)).replace(
      "whole state",
      "whole " + (state.id === "dc" ? "district" : isTerritory(state.id) ? "territory" : "state"),
    );
  const people: Person[] = [],
    lines: string[] = [];
  for (const { code, share } of now) {
    const s = seats.serving.find((x) => x.id === seat(code));
    const from = `${called_(code)}${share ? `, ${share} of the land` : ""}`;
    if (s && vacant(s)) lines.push(`The seat for the ${from} has been empty since ${day(s.since)}.`);
    else if (s) people.push({ name: s.name, about: `${from}. Until ${day(s.until)}.`, url: s.url });
    else lines.push(`${from.replace(/^\w/, (c) => c.toUpperCase())}.`);
  }
  if (!now.length) lines.push("The records here don’t say which district this is.");
  if (now.length > 1) lines.unshift("Which one it is depends on the address.");
  const waiting = !seats.serving.some((s) => s.id.startsWith("house-"));
  if (waiting && now.length)
    lines.push(`A new Congress began on ${day(NEXT.from)}. We don’t have its members yet.`);
  // Puerto Rico's commissioner serves four years.
  const later = now.some(({ code }) =>
    seats.serving.some((s) => s.id === seat(code) && !vacant(s) && s.until > NEXT.from),
  );
  const whole = now.every(({ code }) => !Number(code) || code === "98");
  if (later || !next?.length) {
    // Nobody new comes in.
  } else if (
    next
      .map((d) => d.code)
      .sort()
      .join() !==
    now
      .map((d) => d.code)
      .sort()
      .join()
  )
    lines.push(
      `From ${day(NEXT.from)}: ${next.length > 1 ? "" : "**"}${list(next.map((d) => "the " + called_(d.code)))}${next.length > 1 ? "" : "**"}. ${state.name} drew new districts for the 2026 election. ${WINNER}`,
    );
  else
    lines.push(
      `${whole ? "" : `The district${now.length > 1 ? "s stay" : " stays"} the same after that. `}${WINNER}`,
    );
  const delegate = isTerritory(state.id);
  if (delegate) lines.push("The member can’t vote when the House passes a bill.");
  const senators = seats.serving.filter((s) => s.id.startsWith("senate-"));
  const house: Body = {
    kind: "house",
    name: "U.S. House",
    what: "Federal laws and taxes",
    people,
    lines,
    see: { says: "Check it on the House’s own site", url: LOOK_UP.house_member },
  };
  if (delegate) {
    lines.push(`${state.id === "dc" ? "Washington, D.C.," : state.name} has no senators.`);
    return [house];
  }
  return [
    house,
    {
      kind: "senate",
      name: "U.S. Senate",
      what: "Federal laws and judges",
      lines: !senators.length
        ? ["The names aren’t in our records yet."]
        : now_day < NEXT.from && senators.some((s) => !vacant(s) && s.until === NEXT.from)
          ? [`One term ends on ${day(NEXT.from)}. ${WINNER}`]
          : senators.length < 2
            ? [`The other seat began a new term on ${day(NEXT.from)}. We don’t have the name yet.`]
            : [],
      people: senators.map((s) =>
        vacant(s)
          ? { name: "Empty seat", about: `Since ${day(s.since)}.`, url: s.url }
          : { name: s.name, about: `Until ${day(s.until)}.`, url: s.url },
      ),
      ...(senators.length < 2 && { see: { says: "See them on the Senate’s own site", url: LOOK_UP.senators } }),
    },
  ];
}

/** Land where a tribe decides things too. The Bureau draws a border for each reservation, and an area for each tribe in
    Oklahoma and each Native village in Alaska. */
async function tribe(db: D1Database, m: Match): Promise<Body | undefined> {
  const [on] = layer(m, /^Federal American Indian Reservations$|^Off-Reservation Trust Lands$/);
  if (!on) return;
  const words = on.NAME.replace(
    /\b(?:Reservation|and|Off-Reservation Trust Land|Indian|Nation|Pueblo|Community|Colony|Rancheria|Tribe|of|the)\b/gi,
    " ",
  )
    .trim()
    .split(/\s+/)
    .filter((w) => w.length > 3);
  const { results } = words.length
    ? await db
        .prepare(
          "SELECT id,name FROM places WHERE kind='tribe' AND active=1 AND (SELECT count(*) FROM json_each(?1) WHERE instr(lower(name),lower(value)))=json_array_length(?1) LIMIT 2",
        )
        .bind(JSON.stringify(words))
        .all<{ id: string; name: string }>()
    : { results: [] };
  // Only when the name fits one tribe. Several can share a reservation.
  const [one, two] = results,
    sure = !!one && !two;
  return {
    kind: "tribe",
    ...(sure ? { id: one!.id } : {}),
    name: sure ? one!.name : on.NAME,
    what: "The tribal nation",
    lines: [`This address is on the ${on.NAME}, where the tribe has a council and laws of its own.`],
  };
}
function tribal(m: Match): string | undefined {
  const [area] = layer(m, /^Oklahoma Tribal Statistical Areas$|^Alaska Native Village Statistical Areas$/);
  return (
    area &&
    `The Census Bureau puts this address in the ${area.NAME.replace(/ (?:OTSA|ANVSA)$/, "")} tribal area. A tribe may decide things here too.`
  );
}

/* One address */

const served = (env: Databases, state: string) =>
  published<Record<string, string[]>>(env.ASSETS, `/near/schools-${state}.json`, {});
const tail = (id: string) => id.slice(id.lastIndexOf("/") + 1);
const refuse = (why: Refused["why"], say: string, more: Partial<Refused> = {}): Refused => ({
  ok: false,
  why,
  say,
  ...more,
});

/** The town in an address the Bureau doesn't have: what comes after the street. Looked up in our own list of places. */
async function townIn(db: D1Database, address: string): Promise<Refused["town"]> {
  const after = address.includes(",")
    ? address.slice(address.indexOf(",") + 1)
    : address.split(" ").slice(2).join(" ");
  const text = after
    .replace(/\b\d{5}(?:-\d{4})?\b/g, " ")
    .replace(/\b(?:apt|unit|suite|ste|#)\s*\S+/gi, " ")
    .trim();
  if (!text) return;
  const { places, missing, correction } = await locate(db, text, true).catch(() => ({
    places: [],
    missing: "",
    correction: undefined,
  }));
  const p =
    !missing && !correction ? places.find((x) => ["city", "town", "county"].includes(x.kind)) : undefined;
  if (!p) return;
  const row = await db
    .prepare("SELECT s.name FROM places p JOIN places s ON s.id=p.state WHERE p.id=?")
    .bind(p.id)
    .first<string>("name");
  return { id: p.id, name: `${called(p.name)}, ${row}` };
}

export type Allow = {
  key: string;
  connector: boolean;
  signal: AbortSignal;
  /** They asked too often. They are still listened to. */
  busy?: true;
  /** They saw this text on the screen, letter by letter, and tapped to send it. */
  seen?: boolean;
};
/** Counts this lookup, or says no. The visitor's network meets Cloudflare's limiter and is never kept, so the day has one count for everybody. */
async function allowed(env: Databases, { key, connector, busy }: Allow): Promise<Refused | undefined> {
  const mine = busy ? { success: false } : await (connector ? env.CONNECTOR_ADDRESSES : env.ADDRESSES).limit({ key });
  if (!mine.success || !(await env.EVERYBODY.limit({ key: "everybody" })).success)
    return refuse("often", "That was quick. Wait a minute, then try again.");
  const counted = await env.LIVE.prepare(
    "INSERT INTO looked_up VALUES(?1,1) ON CONFLICT(day) DO UPDATE SET times=times+1 WHERE times<?2 RETURNING times",
  )
    .bind(today(), mostInADay)
    .first();
  if (!counted)
    return refuse(
      "full",
      "So many people looked up their address today that we stopped. Try again tomorrow.",
    );
}

const TOWNLESS =
  "The town and its state are missing, or the ZIP code. Type them after a comma: 12 Oak St, Toledo, OH 43604.";
/** `on` is a day for the tests. Without one, Congress goes by its own clock and each council by the clock of its place. */
export async function lookUp(env: Databases, typed: string, allow: Allow, on?: string): Promise<Reply> {
  // The page shows the same letters, so what somebody saw is what goes out.
  const all = asSent(typed.slice(0, 2000)),
    spanish = inSpanish(all),
    es = spanish ? { es: true } : {};
  const no = (why: Refused["why"], say: string, more: Partial<Refused> = {}) =>
    refuse(why, say, { ...es, ...more });
  // Whoever may be in danger gets a number to call, and nobody looks up where they are. That goes for whoever asks too often, too, and
  // costs no question to the database.
  const help = () =>
    no("help", "We didn’t look up that address.", {
      words: helpInWords(alarm(all) ?? { need: "danger", sure: true, es: spanish, p: 1 }),
    });
  if (allow.busy) return sounds(all) ? help() : { ...((await allowed(env, allow)) as Refused), ...es };
  const long = all.length > LONGEST;
  const only = !long ? await onlyAddress(env.DB_us, all) : sounds(all) ? { danger: true } : { ask: "words" };
  if (only && "danger" in only) return help();
  if (postBox(all))
    return no("box", "A post office box isn’t where you live. Try the street address of your home.");
  // Nobody can tell for sure which words belong to an address. So what doesn't look like one goes back to them, and it only goes out
  // when they say that it is one. Then it goes as it stands, and nothing is cut.
  const seen = !!allow.seen && !long && !!all;
  if (!seen && (!only || "ask" in only)) {
    const start = all.slice(0, LONGEST);
    return no(
      "empty",
      !only
        ? "That doesn’t look like a street address. Give the number, the street, the city and the state."
        : only.ask === "words"
          ? "Type only the address: number, street, town, state."
          : TOWNLESS,
      {
        town: await townIn(env.DB_us, only ? (streetAddress(start) ?? start) : "," + start),
        ...(!long && /\d/.test(all) && { look: all }),
      },
    );
  }
  const address = !seen && only && "address" in only ? only.address : all;
  const full = await allowed(env, allow);
  if (full) return { ...full, ...es, ...(full.why === "full" && { town: await townIn(env.DB_us, address) }) };
  try {
    const matches = await bureau(env, address, "Current_Current", allow.signal);
    const kinds = matches.filter((m, i) => matches.findIndex((o) => same(o, m)) === i);
    const choose = [...new Set(matches.map((m) => m.matchedAddress))].slice(0, 6);
    if (kinds.length > 1 && choose.length > 1)
      return no("which", "The Census Bureau has more than one address like that. Which one is it?", {
        choose,
      });
    if (kinds.length > 1)
      return no(
        "unknown",
        "The Census Bureau has that address in two places, and we can’t tell which is yours.",
        { town: await townIn(env.DB_us, address) },
      );
    if (!kinds.length)
      return no(
        "unknown",
        only && "ask" in only && only.ask === "town"
          ? TOWNLESS
          : "The Census Bureau doesn’t have that address. It often misses new houses and rural roads.",
        { town: await townIn(env.DB_us, address) },
      );
    return await at(env, address, kinds[0], allow.signal, on);
  } catch (error) {
    if (!(error instanceof Silent)) throw error;
    return no(
      "down",
      "The Census Bureau isn’t answering right now, and only it can look up an address. Try again in a few minutes.",
      { town: await townIn(env.DB_us, address) },
    );
  }
}

async function at(
  env: Databases,
  address: string,
  m: Match,
  signal: AbortSignal,
  on?: string,
): Promise<Reply> {
  const db = env.DB_us,
    now = on ?? termDay(),
    code = layer(m, /^States$/)[0]?.GEOID;
  const [state] = (
    await db
      .prepare(`SELECT ${COLUMNS} WHERE p.kind='state' AND p.geoid=?`)
      .bind(code ?? "")
      .all<Row>()
  ).results;
  if (!state) throw new Silent();
  const before = now < NEXT.from,
    older = NEVER_USED.has(state.id) || (before && REDRAWN.has(state.id)),
    olderLines = now < (OLDER_LINES[state.id] ?? "");
  const [{ results: own }, earlier, seats, towns, sits] = await Promise.all([
    db
      .prepare(
        `SELECT ${COLUMNS} WHERE p.state=? AND p.kind IN ('city','town','county','school') AND p.active=1 AND p.kind||':'||p.geoid IN (SELECT value FROM json_each(?))`,
      )
      .bind(state.id, JSON.stringify(keys(m)))
      .all<Row>(),
    // Without the older districts we say nothing about the district, which is better than the wrong one.
    older || olderLines
      ? bureau(env, address, EARLIER, signal).then(
          (all) => all.find((o) => o.matchedAddress === m.matchedAddress),
          () => undefined,
        )
      : undefined,
    members(db, { id: state.id, name: state.name, kind: "state" }, now),
    served(env, state.id),
    roster(env, state.id, now).catch(() => undefined),
  ]);
  const order = ["city", "town", "county", "school"];
  const near = own.toSorted(
    (a, b) => order.indexOf(a.kind) - order.indexOf(b.kind) || a.does.localeCompare(b.does),
  );
  const schools = near.filter((p) => p.kind === "school"),
    others = near.filter((p) => p.kind !== "school"),
    county = near.find((p) => p.kind === "county");
  const [districts, nation] = await Promise.all([districtsOf(db, county), tribe(db, m)]);
  const bodies: Local[] = await onTheirPages(env, near.map(local)),
    last = theState(state);

  // The schools the Bureau names and we have no page for.
  const names = layer(m, / School Districts$/)
    .filter((a) => !schools.some((s) => s.geoid === a.GEOID))
    .map((a) => a.NAME);
  const system = names.length ? await runs(db, others, state) : undefined;
  if (names.length)
    ([...bodies, last].find((b) => b.id === system) ?? bodies[0] ?? last).lines.push(
      system
        ? `Its budget also covers public schools here: ${list(names)}.`
        : `This address is also in ${list(names)}, which has no page here yet.`,
    );
  const area = layer(m, /^Counties$/)[0],
    closest = bodies.find((b) => b.kind === "city" || b.kind === "town");
  const outside =
    closest || !county
      ? undefined
      : `This address isn’t in a city or town.${nation ? "" : ` The ${COUNTY[state.id] ?? "county"} is the closest.`}`;
  if (closest && !county && area)
    closest.lines.push(
      area.FUNCSTAT === "C" || BOTH.test(near[0].does)
        ? `It does the ${COUNTY[state.id] ?? "county"}’s work here too.`
        : area.FUNCSTAT === "F"
          ? `${closest.name} isn’t part of any county.`
          : area.FUNCSTAT === "N"
            ? "There is no county council here."
            : "",
    );
  for (const b of bodies) b.lines = b.lines.filter(Boolean);
  await withCouncils(env, bodies, on);

  const here = districtsAt(m);
  if (state.id === "dc" && here.upper) {
    last.lines.unshift(`On its council, this address is in **${here.upper.name}**.`);
    const people = council(sits, here.upper.code);
    if (people.length) last.people = people;
  }
  const newer = NEVER_USED.has(state.id) ? undefined : district(m, NEXT.congress),
    old = district(earlier, NEXT.congress - 1);
  const current = older ? old : newer,
    after = NEVER_USED.has(state.id) ? old : newer;
  const line = (d?: string): Codes => (d ? [{ code: d }] : []);

  // A link names a school district only when enough of the town's people live in it, so that it never points at a few homes.
  const town =
    others.find((p) => p.kind === "city") ?? others.find((p) => p.kind === "town") ?? county ?? state;
  const serves = mayName(town.id) ?? towns[tail(town.id)] ?? [];
  const told =
    // All of the address's districts or none. One name alone would say that the other is one of the small ones.
    serves.length > 1 && town.kind !== "county" && schools.every((s) => serves.includes(tail(s.id))) ? schools : [];
  const most = names.length && !system ? undefined : largest(bodies);
  return {
    ok: true,
    place: { id: town.id, name: called(town.name), state: state.name, what: local(town).what },
    read_as: m.matchedAddress,
    ...(moved(address, m.matchedAddress) && { check: true as const }),
    bodies: [
      ...(nation ? [nation] : []),
      ...bodies.map(plain),
      ...(state.id === "dc" ? [last] : [legislature(state, now, sits, olderLines ? earlier && districtsAt(earlier) : here, here), last]),
      ...congress(seats, state, line(current), before ? line(after) : undefined, now),
    ],
    largest: most,
    districts,
    tribal: tribal(m),
    ...(outside && { outside }),
    notes: sources(seats),
    link: "/who/" + [town.id, ...told.map((s) => "schools/" + tail(s.id))].join("/"),
    link_names: [called(town.name), ...told.map((s) => called(s.name))],
  };
}
const plain = ({ each: _, ...b }: Local): Body => b;
/** Says when the councils close to home meet, and who is on them. Only the ids of the places are looked up, never the address. */
async function withCouncils(env: Databases, bodies: Local[], on?: string) {
  const near = bodies.flatMap((b) =>
    b.id && !b.one_of && ["city", "town", "county"].includes(b.kind) ? [{ id: b.id, name: b.name, kind: b.kind }] : [],
  );
  const councils = await councilsOf(env, near, on);
  for (const b of bodies) if (b.id && councils.has(b.id)) b.council = councils.get(b.id);
}
const sources = (seats: Seats) => [
  "What each one spends is the number on its own page. Most are from the Census Bureau, which doesn’t check a single place’s answers. Open a name to see the source.",
  `Members of Congress are from the lists of the House and the Senate, as of ${day(seats.asOf)}.`,
];

/* One town, for the page people pass on */

const PATH = /^(?:\/card)?\/who\/([a-z]{2}(?:\/[a-z0-9-]+)?)((?:\/schools\/[a-z0-9-]+){0,3})(?:\/|\.png)?$/;

/** What we know about a district without a page here: its name. */
const NO_PAGE = { kind: "school", does: null, facts: null, spent: null, filled: null } as unknown as Row;
/** The school districts of a town that a link may name, by the ends of their addresses. Nothing where everybody has the same one. */
function mayName(town: string): string[] | undefined {
  const rows = teaching(town);
  return rows.length ? forLinks(rows).map(tail) : undefined;
}
/** The same list for a town, without anybody's address. What depends on the address says so. */
export async function around(
  env: Databases,
  id: string,
  picked: string[],
  on?: string,
): Promise<Over | undefined> {
  const db = env.DB_us,
    now = on ?? termDay(),
    code = id.slice(0, 2);
  const { results } = await db
    .prepare(`SELECT ${COLUMNS} WHERE p.id IN (?,?) AND p.active=1`)
    .bind(id, code)
    .all<Row>();
  const town = results.find((p) => p.id === id),
    state = results.find((p) => p.id === code);
  // D.C. and Guam have no towns.
  const alone = town?.kind === "state" && isTerritory(id) && id !== "pr";
  if (!town || !state || !(alone || ["city", "town", "county"].includes(town.kind))) return;
  const serves = town.kind === "county" || alone ? [] : ((await served(env, code))[tail(id)] ?? []);
  const rows = town.kind === "county" || alone ? [] : teaching(id), counted = ours(rows) ? rows : undefined;
  // A link that was passed on earlier still opens.
  if (picked.some((s) => !serves.includes(s) && !mayName(id)?.includes(s))) return;
  const [{ results: near }, seats, inside, [sits, same_]] = await Promise.all([
    db
      .prepare(
        `SELECT ${COLUMNS} WHERE p.active=1 AND p.id IN (SELECT value FROM json_each(?)) ORDER BY p.name`,
      )
      .bind(
        JSON.stringify([
          ...town.county.split("|").filter(Boolean),
          ...(counted?.map((d) => d.id).filter(Boolean) ?? serves.map((s) => `${code}/schools/${s}`)),
          ...picked.map((s) => `${code}/schools/${s}`),
        ]),
      )
      .all<Row>(),
    members(db, town, now),
    // A county's districts are the ones in our list that touch it, and that teach.
    town.kind === "county"
      ? db
          .prepare(
            `SELECT ${COLUMNS} JOIN counties c ON c.place=p.pk WHERE c.county=? AND p.kind='school' AND p.active=1 AND p.function IN ('Elementary Only','Secondary Only','Elementary and Secondary') ORDER BY p.name`,
          )
          .bind(town.pk)
          .all<Row>()
          .then((r) => r.results)
      : [],
    roster(env, code, now)
      .catch(() => undefined)
      .then(async (r) => [r, r && (await sameForAll(db, town, now, r))] as const),
  ]);
  const counties = near.filter((p) => p.kind === "county"),
    listed = near.filter((p) => p.kind === "school"),
    // Who lives in which, with the ones that have no page here.
    lived = counted && livedOf(id, counted, [...near, town].map((p) => ({ ...p, name: called(p.name) })))?.map((d): Row & Lived => (d.id.includes("/schools/") ? d : { ...NO_PAGE, id: "", name: d.name, people: d.people, level: d.level })),
    one = counties.length === 1 ? counties[0] : undefined;
  const exact = picked.length
    ? listed.filter((s) => picked.includes(tail(s.id)))
    : listed.length === 1 && !lived
      ? listed
      : [];
  const pool = exact.length ? [] : town.kind === "county" ? inside : listed;
  const last = theState(state);
  const several = (kind: "county" | "school", what: string, all: Row[]): Local => ({
    kind,
    name: `One of ${all.length.toLocaleString("en-US")}`,
    what,
    lines: ["Which one it is depends on the address."],
    one_of: all.map((p) => ({ id: p.id, name: called(p.name), ...(grades(p) && { grades: grades(p) }) })),
  });
  const taught = (all: Row[]): Local[] =>
    (lived && !picked.length ? homesOf(lived) : groups(all)).map(({ of, what, name, lines }) => {
      const [only] = of;
      if (of.length > 1) return { ...several("school", what, of), ...(name && { name }), lines };
      // The others are named in its lines, and each has a page of its own.
      const others = lived?.filter((d) => d.id && d !== (only as Row) && lines.some((l) => l.includes(d.name))).map((d) => ({ id: d.id, name: d.name })) ?? [];
      const body = { ...local(only), name: upper1(called(only.name)), ...(others.length && { others }) };
      return { ...body, lines: [...body.lines, ...lines] };
    });
  const bodies: Local[] = alone
    ? []
    : await onTheirPages(env, [
        local(town),
        ...(one ? [local(one)] : counties.length ? [several("county", "The county", counties)] : []),
        ...(picked.length ? exact.map((s) => local(s)) : taught(exact.length ? exact : pool)),
      ]);
  const system = !exact.length && !pool.length ? await runs(db, [town, ...counties], state) : undefined;
  if (system)
    [...bodies, last]
      .find((b) => b.id === system)
      ?.lines.push("Its budget also covers the public schools here.");
  const parts = (all?: Seats["now"]): Codes =>
    (all ?? []).map((p) => ({
      code: /\d+$/.exec(p.district)?.[0] ?? "00",
      ...(all!.length > 1 && { share: p.share }),
    }));
  const most = exact.length || system ? largest(bodies) : undefined;
  await withCouncils(env, bodies, on);
  return {
    ok: true,
    place: { id, name: called(town.name), state: state.name, what: local(town).what },
    bodies: [
      ...bodies.map(plain),
      ...(id === "dc" ? [last] : [legislature(state, now, sits, same_), last]),
      ...congress(
        seats,
        state,
        parts(seats.now),
        now < NEXT.from ? parts(seats.at(NEXT.from)?.parts) : undefined,
        now,
      ),
    ],
    largest: most,
    districts: await districtsOf(db, town.kind === "county" ? town : one),
    notes: sources(seats),
    link: "/who/" + [id, ...picked.map((s) => "schools/" + s)].join("/"),
    link_names: [called(town.name), ...exact.map((s) => called(s.name))],
  };
}

/* The pages */

async function filled(
  env: Databases,
  url: URL,
  slots: OverSlots,
  link: string,
  status: number,
  headers: Record<string, string>,
) {
  const template = await env.ASSETS.fetch(new URL("/_who", url));
  if (!template.ok) return new Response("Request failed", { status: 503 });
  const html = new HTMLRewriter()
    .on("title", { element: (e) => void e.setInnerContent(slots.title + " | civic.sh") })
    .on("[data-place]", {
      element(e) {
        const text = slots[e.getAttribute("data-place") as keyof OverSlots];
        if (text) e.setInnerContent(text, { html: true });
        else e.remove();
      },
    });
  for (const [selector, value] of [
    ['meta[property="og:title"],meta[name="twitter:title"]', slots.title],
    [
      'meta[property="og:description"],meta[name="description"],meta[name="twitter:description"]',
      slots.description,
    ],
    ['meta[property="og:url"]', new URL(link, "https://civic.sh").href],
    [
      'meta[property="og:image"]',
      `https://civic.sh${link.startsWith("/who/") ? `/card${link}` : "/share/place"}.png`,
    ],
    ['meta[property="og:image:alt"]', slots.description],
  ])
    html.on(selector, { element: (e) => void e.setAttribute("content", value) });
  return html.transform(
    new Response(template.body, {
      status,
      headers: {
        "Content-Type": "text/html; charset=utf-8",
        "X-Robots-Tag": "noindex",
        "X-Content-Type-Options": "nosniff",
        ...headers,
      },
    }),
  );
}

const STATUS: Record<Refused["why"], number> = {
  empty: 422,
  box: 422,
  which: 200,
  unknown: 404,
  down: 503,
  help: 200,
  often: 429,
  full: 429,
  origin: 403,
};
/** POST /address, from the form on our own pages or as JSON. The reply is never kept, by us or by the browser. */
export async function address(
  request: Request,
  env: Databases,
  visitor: Omit<Allow, "signal">,
  body: Uint8Array | undefined,
) {
  const url = new URL(request.url),
    wantsJson = /\bjson\b/.test(request.headers.get("accept") ?? "");
  const reply = async (r: Reply) => {
    const headers = {
      "Cache-Control": "no-store",
      "Referrer-Policy": "same-origin",
      ...(!r.ok && r.why === "often" && { "Retry-After": "60" }),
    };
    const status = r.ok ? 200 : STATUS[r.why];
    if (wantsJson) return Response.json(r, { status, headers: { ...headers, "X-Robots-Tag": "noindex" } });
    return filled(env, url, r.ok ? overSlots(r, true) : refusedSlots(r), "/address", status, headers);
  };
  const from = request.headers.get("origin");
  if (
    (from !== null && from !== url.origin) ||
    /^(?:cross-site|same-site)$/.test(request.headers.get("sec-fetch-site") ?? "")
  )
    return reply(refuse("origin", "Addresses can only be looked up from civic.sh."));
  const type = request.headers.get("content-type")?.split(";")[0].trim().toLowerCase();
  let typed: unknown, seen: unknown;
  try {
    const text = new TextDecoder("utf-8", { fatal: true }).decode(body ?? new Uint8Array());
    const form =
      type === "application/json"
        ? (JSON.parse(text) as Record<string, unknown> | null)
        : type === "application/x-www-form-urlencoded"
          ? Object.fromEntries(new URLSearchParams(text))
          : undefined;
    typed = form?.address;
    seen = form?.[SEEN];
  } catch {
    // Not JSON, or not text.
  }
  try {
    return await reply(
      await lookUp(env, typeof typed === "string" ? typed : "", {
        ...visitor,
        seen: seen === "yes",
        signal: AbortSignal.timeout(7000),
      }),
    );
  } catch {
    return reply(refuse("down", "Something broke on our side. Try again in a minute."));
  }
}

/** What the link looks like in a message. */
const picture = (o: Over) =>
  new Response(
    sharePicture(
      {
        name: o.place.name,
        state: o.place.id.includes("/") ? o.place.state : "",
        question: "Who decides things at your front door?",
        more: `At least ${inWords(o.bodies.length)} parts of government. See the list.`,
      },
      (data) => deflateSync(data, { level: 6 }),
    ) as BufferSource,
    {
      headers: {
        "Content-Type": "image/png",
        "X-Content-Type-Options": "nosniff",
        "Cache-Control": "public, max-age=3600, s-maxage=86400",
      },
    },
  );

/** GET /who/<town>, with the school districts that were picked behind it. /card/who/<town>.png is its picture. */
export async function who(request: Request, env: Databases, ctx: ExecutionContext) {
  const url = new URL(request.url),
    [, id, more = ""] = PATH.exec(url.pathname) ?? [];
  const nowhere = async () =>
    new Response((await env.ASSETS.fetch(new URL("/404", url))).body, {
      status: 404,
      headers: { "Content-Type": "text/html; charset=utf-8" },
    });
  const drawn = url.pathname.startsWith("/card/");
  if (
    !id ||
    drawn !== url.pathname.endsWith(".png") ||
    (request.method !== "GET" && request.method !== "HEAD")
  )
    return nowhere();
  // Without what follows a question mark, and by day, because a term of office ends on one.
  const key = new Request(
    `${url.origin}/_kept/who/${copyDay(id)}/${__BUILD__}${url.pathname.replace(/\/$/, "")}`,
  );
  const before = await caches.default.match(key);
  if (before) return before;
  const o = await around(env, id, more.split("/schools/").filter(Boolean));
  if (!o) return nowhere();
  const page = drawn
    ? picture(o)
    : await filled(env, url, overSlots(o, false), o.link, 200, {
        "Cache-Control": "public, max-age=300, s-maxage=86400",
      });
  if (page.ok) ctx.waitUntil(caches.default.put(key, page.clone()));
  return page;
}
declare const __BUILD__: string;

/* For AI agents */

/** The place tool with `address`. It gives back places and districts, and says what was looked up so the person can check it. */
export async function placeAt(env: Databases, typed: string, visitor: Omit<Allow, "signal">) {
  const r = await lookUp(env, typed, { ...visitor, signal: AbortSignal.timeout(3300) });
  if (!r.ok)
    return {
      summary: (r.words ? `${r.words} ` : "") + r.say + (r.town ? ` We can answer for ${r.town.name}.` : ""),
      why: r.why,
      ...(r.choose && { which: r.choose }),
      ...(r.town && { next: { name: "place", arguments: { place: r.town.id } } }),
    };
  const names = r.bodies.map(
    (b) => `${b.name}${b.people?.length ? ` (${b.people.map((p) => p.name).join(", ")})` : ""}`,
  );
  return {
    summary: `${r.check ? `Check the address first. The closest the Census Bureau has is ${r.read_as}. ` : ""}At least ${r.bodies.length} parts of government decide things at this address: ${list(names)}.${r.largest ? ` Of the local ones, ${r.largest} spends the most for each resident.` : ""}${r.districts ? ` Some of the ${r.districts.n} special districts in ${r.districts.name} do too. The records don’t say which.` : ""}`,
    read_as: r.read_as,
    ...(r.check && { check: "Ask the person if this is their address." }),
    bodies: r.bodies,
    districts: r.districts,
    notes: r.notes,
    page: "https://civic.sh" + r.link,
    next: { name: "place", arguments: { place: r.place.id } },
    privacy:
      "The address went to the Census Bureau and was not kept. Don’t put it in another tool or a search without asking.",
  };
}
