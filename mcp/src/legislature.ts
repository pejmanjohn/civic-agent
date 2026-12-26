/* Who represents a place in its state's legislature. Which districts a place is in is a Census Bureau figure in the national
   database. Who holds each seat is an entry in the state's own. The Census number of the district joins them. */
import chambers from "../../registry/legislatures.json" with { type: "json" };
import { day, dwarfs, list, share, vacant } from "./congress.ts";
import { partyCount } from "../../site/src/country/words.ts";
import type { Databases } from "./data";
import finders from "./finders.json" with { type: "json" };
import { today as now } from "./live.ts";
import { locate, normalize, type Place } from "./lookup.ts";
import { nothing } from "./steady.ts";

const LAND = "us/officials-legislative-districts";
const HALVES = ["upper", "lower"] as const;
export type Half = (typeof HALVES)[number];
type Chamber = { name: string; seats: number };
const chamber = (state: string, half: Half) =>
  (chambers as Record<string, Partial<Record<Half, Chamber>>>)[state]?.[half];
export const finder = (state: string) => (finders as Record<string, string>)[state] ?? "";
/** The Council does a legislature's work. */
const body = (state: string, name: string) =>
  state === "dc" ? "the D.C. Council" : `the ${name} legislature`;

export type Seat = {
  half: Half;
  /** The Census number of its district. Blank for a seat that a whole state or several districts share. */
  district: string;
  /** "State Representative" */
  office: string;
  /** "District 14, Seat A" */
  seat: string;
  name: string;
  party: string;
  since: string;
  until: string;
  url: string;
};
type Row = { id: string; date: string; until: string; title: string; text: string; url: string };

/** `upper-16014`, `lower-16014-a`, `lower-50A-1-smith`, `upper-72-at-large-smith`: the format is in docs/legislatures.md. */
export function seat(e: Row): Seat {
  const [first, party = ""] = e.title.split(". "),
    [office, ...where] = first.replace(/\.$/, "").split(", ");
  return {
    half: e.id.startsWith("upper") ? "upper" : "lower",
    district: e.id[8] === "-" ? "" : e.id.slice(6, 11),
    office,
    seat: where.join(", "),
    name: e.text,
    party: e.text === "Vacant" ? "" : party.replace(/\.$/, ""),
    since: e.date,
    until: e.until,
    url: e.url,
  };
}

export type Roster = { state: string; asOf: string; url: string; serving: Seat[]; over: Seat[] };
/** Everybody in office on that day. `over` holds the terms that ran out since, where our records don't have who came next. */
export async function roster(env: Databases, state: string, today = now()): Promise<Roster | undefined> {
  const db = env[`DB_${state}`],
    source = state + "/officials-legislature";
  if (!db) return;
  const [{ results }, about] = await Promise.all([
    db
      .prepare(
        "SELECT id,date,until,title,text,url FROM entries WHERE government_id=? AND record='officials' AND source_id=? ORDER BY id",
      )
      .bind(state, source)
      .all<Row>(),
    db
      .prepare("SELECT retrieved_at retrieved,url FROM sources WHERE id=?")
      .bind(source)
      .first<{ retrieved: string; url: string }>(),
  ]);
  if (!results.length || !about) return;
  const seats = results.map(seat);
  return {
    state,
    asOf: about.retrieved,
    url: about.url,
    serving: seats.filter((s) => s.since <= today && today < s.until),
    over: seats.filter((s) => s.until <= today),
  };
}

/** `until` is the day new lines replace these. */
export type Part = { district: string; share: string; until: string };
type Parts = Record<Half, Part[]>;
/** The districts of a place, the largest part of its land first. Where new lines came, people sit for the older ones until the
    day in `through`. */
async function parts(db: D1Database, id: string, today: string): Promise<Parts> {
  const { results } = await db
    .prepare(
      `SELECT m.id measure,f.category,f.value,f.period,f.through FROM figures f JOIN places p ON p.pk=f.place JOIN measures m ON m.pk=f.measure
      WHERE p.id=? AND f.measure IN (SELECT pk FROM measures WHERE id IN (?,?)) AND (f.through='' OR f.through>?) ORDER BY f.period,f.value DESC`,
    )
    .bind(id, `${LAND}/upper`, `${LAND}/lower`, today)
    .all<{ measure: string; category: string; value: number; period: string; through: string }>();
  return Object.fromEntries(
    HALVES.map((half) => {
      const rows = results.filter((r) => r.measure.endsWith("/" + half)),
        held = rows.filter((r) => r.period === rows[0].period);
      const whole = held.reduce((n, r) => n + r.value, 0);
      return [half, held.map((r) => ({ district: r.category, share: share(r.value, whole), until: r.through }))];
    }),
  ) as Parts;
}
/** A city formed since 2020 has no row. Its county's does, when the whole county is in one district. */
export async function located(db: D1Database, place: Place, today: string): Promise<{ in: Parts; by?: string }> {
  const own = await parts(db, place.id, today);
  if (own.upper.length || own.lower.length || !place.county) return { in: own };
  for (const id of place.county.split("|")) {
    const county = await parts(db, id, today);
    if (county.upper.length === 1 && county.lower.length < 2) return { in: county, by: id };
  }
  return { in: own };
}

export const plain = (code: string) => "District " + code.slice(2).replace(/^0+(?=.)/, "");
/** "District 14" for its two seats, "Seat A" and "Seat B". */
export const whereIs = (seats: Seat[], code: string) =>
  seats.length ? (seats.length > 1 ? shared(seats.map((s) => s.seat)) : seats[0].seat) : plain(code);
function shared(names: string[]) {
  const words = names.map((n) => n.split(", "));
  let n = 0;
  while (words[0][n] && words.every((w) => w[n] === words[0][n])) n++;
  return words[0].slice(0, n).join(", ") || names[0];
}
/** The people of one district, or of the whole state for the seats everybody elects. */
export const holding = (r: Roster, half: Half, district: string) =>
  r.serving.filter((s) => s.half === half && s.district === district);

function who(seats: Seat[]) {
  const people = seats.filter((s) => !vacant(s)).map((s) => s.name),
    gaps = seats.length - people.length;
  const gone = !gaps ? "" : gaps === 1 ? "an empty seat" : `${gaps} empty seats`;
  return list([...people, ...(gone ? [gone] : [])]);
}
const person = (s: Seat, of?: string) => ({
  name: vacant(s) ? "Empty seat" : s.name,
  seat: s.seat,
  ...(s.party && { party: s.party }),
  ...(of && of !== "100%" && { share_of_land: of }),
  ...(!vacant(s) && { term_ends: s.until }),
  url: s.url,
});
type Person = Partial<ReturnType<typeof person>>;

const MOST = 24;
/** "George Brown Jr." at the end of a sentence has one period. */
const joined = (lines: string[]) => lines.filter(Boolean).join(" ").replace(/\b([JS]r)\.\.(?=\s|$)/g, "$1.");
type Known = { r: Roster; in: Parts; by?: string; stateName: string };

/** One chamber, in a sentence: who sits there for this place. */
function sentence(place: Place, k: Known, half: Half) {
  const c = chamber(k.r.state, half),
    mine = k.in[half];
  if (!c || !mine.length) return "";
  const held = mine.map((p) => ({ ...p, seats: holding(k.r, half, p.district) }));
  if (held.length === 1) {
    const [{ seats, district }] = held,
      where = whereIs(seats, district);
    if (!seats.length) return `${place.name} is in ${where} of the ${c.name}.`;
    const people = seats.filter((s) => !vacant(s));
    if (!people.length)
      return `Nobody represents ${place.name} in the ${c.name} now. Its seat, ${where}, is empty${seats[0].since ? ` since ${day(seats[0].since)}` : ""}.`;
    return `${list(people.map((s) => s.name))} ${people.length > 1 ? "represent" : "represents"} ${place.name} in the ${c.name}, for ${where}.${people.length < seats.length ? " Another seat there is empty." : ""}`;
  }
  // Nobody reads thirty of them. All are in chambers.
  const most = held.length > 9 ? 8 : 9;
  const shown = held.slice(0, most).map((p, i) => {
    const seats = p.seats.length ? `: ${who(p.seats)}` : "";
    return `${whereIs(p.seats, p.district)}, with ${p.share}${i ? "" : " of its land"}${seats}`;
  });
  return `${place.name} is split between ${held.length} districts of the ${c.name}. ${shown.join(". ")}.${held.length > most ? ` The other ${held.length - most} have less of its land.` : ""}`;
}

/** Terms that end soon, and terms that are over with nobody here to follow. `asked` says which seats it is about. */
function terms(r: Roster, seats: Seat[], today: string, asked: (s: Seat) => boolean) {
  const ends = [...new Set(seats.filter((s) => !vacant(s)).map((s) => s.until))].sort(),
    over = r.over.filter(asked).map((s) => s.until);
  const lines = [`That is as of ${day(r.asOf)}.`];
  const late = over.length
    ? `New members started on ${day(over.sort().at(-1)!)}, and the records here don’t have ${ends.length ? "all of them" : "them"} yet. The state’s own site does: ${finder(r.state) || r.url}.`
    : "";
  if (!ends.length) return late ? [late] : lines;
  lines.push(
    ends.length > 1
      ? `Their terms end on ${list(ends.map(day))}.`
      : `${seats.length > 1 ? "Those terms end" : "That term ends"} on ${day(ends[0])}.`,
  );
  if (late) lines.push(late);
  else if (Date.parse(ends[0]) - Date.parse(today) < 90 * 86_400_000)
    lines.push(
      `Whoever won the last election starts on ${day(ends[0])}. The names here change when the state’s own list does.`,
    );
  return lines;
}

function describe(place: Place, k: Known, today: string, halves: readonly Half[]) {
  const mine = halves.flatMap((half) => k.in[half].flatMap((p) => holding(k.r, half, p.district)));
  const wide = halves.flatMap((half) => holding(k.r, half, ""));
  const everybody = wide.filter((s) => /at large|chair/i.test(s.seat) && !vacant(s));
  const lines = halves.map((half) => sentence(place, k, half)).filter(Boolean);
  if (!lines.length)
    lines.push(
      `The records here don’t say which districts of ${body(k.r.state, k.stateName)} ${place.name} is in.`,
    );
  if (halves.some((half) => k.in[half].length > 1))
    lines.push("Land isn’t people, so go by the address to be sure.");
  const redrawn = halves.flatMap((half) => k.in[half].map((p) => p.until)).find(Boolean);
  if (redrawn)
    lines.push(
      `${k.stateName} drew new districts. They start on ${day(redrawn)}, and they divide ${place.name} differently.`,
    );
  if (k.by) lines.push(`${place.name} has no row of its own, so this goes by its county.`);
  if (everybody.length)
    lines.push(
      `${everybody.length} more ${everybody.length === 1 ? "is" : "are"} elected by all of ${k.stateName}: ${list(everybody.map((s) => s.name))}.`,
    );
  if (k.r.state === "nh" && halves.includes("lower"))
    lines.push(
      "Some New Hampshire towns also share a House seat with their neighbors. The state’s own list has it.",
    );
  return {
    summary: joined([
      ...lines,
      ...terms(k.r, mine, today, (s) => halves.includes(s.half) && k.in[s.half].some((p) => p.district === s.district)),
    ]),
    chambers: halves.flatMap((half) => {
      const c = chamber(k.r.state, half),
        people = k.in[half].flatMap((p): Person[] => {
          const seats = holding(k.r, half, p.district);
          return seats.length
            ? seats.map((s) => person(s, p.share))
            : [{ name: "Not in our records", seat: plain(p.district), share_of_land: p.share }];
        });
      return c && people.length
        ? [
            {
              chamber: c.name,
              members: people.slice(0, MOST),
              ...(people.length > MOST && { more: people.length - MOST }),
            },
          ]
        : [];
    }),
    ...(everybody.length && { elected_by_everybody: everybody.map((s) => person(s)) }),
  };
}

/** The chambers of a state: how many sit there, and from which party. */
function whole(k: Known, today: string, halves: readonly Half[]) {
  const lines: string[] = [];
  for (const half of halves) {
    const c = chamber(k.r.state, half),
      // Half a chamber says nothing about the parties in it.
      seats = k.r.over.some((s) => s.half === half) ? [] : k.r.serving.filter((s) => s.half === half);
    if (!c) continue;
    const times = new Map<string, number>();
    for (const s of seats)
      times.set(vacant(s) ? "empty" : s.party, (times.get(vacant(s) ? "empty" : s.party) ?? 0) + 1);
    const said = [...times]
      .sort((a, b) => Number(a[0] === "empty") - Number(b[0] === "empty") || b[1] - a[1])
      .map(([party, n]) => (party === "empty" ? `${n} empty` : partyCount(n, party)));
    lines.push(
      times.size === 1 && k.r.state === "ne"
        ? `The ${c.name} has ${c.seats} seats. It is the only chamber, and its members are elected without a party label.`
        : `The ${c.name} has ${c.seats} seats${seats.length ? `: ${list(said)}` : ""}.`,
      c.seats <= 15 && seats.length
        ? `They are ${list(seats.filter((s) => !vacant(s)).map((s) => `${s.name} (${/^Chair/.test(s.office) ? "chair" : s.seat})`))}.`
        : "",
    );
  }
  return {
    summary: joined([
      ...lines,
      ...terms(k.r, k.r.serving.filter((s) => halves.includes(s.half)), today, (s) => halves.includes(s.half)),
    ]),
    chambers: halves.flatMap((half) => {
      const c = chamber(k.r.state, half),
        seats = k.r.serving.filter((s) => s.half === half);
      return c
        ? [
            {
              chamber: c.name,
              seats: c.seats,
              // One chamber fits in a reply, or two small ones. The rest would be cut off in the middle.
              ...((halves.length === 1 || k.r.serving.length <= 60) && {
                members: seats.slice(0, 60).map((s) => person(s)),
                ...(seats.length > 60 && { more: seats.length - 60 }),
              }),
            },
          ]
        : [];
    }),
  };
}

/* What a question is about */

const STATES =
  "alabama|alaska|arizona|arkansas|california|colorado|connecticut|delaware|florida|georgia|hawaii|idaho|illinois|indiana|iowa|kansas|kentucky|louisiana|maine|maryland|massachusetts|michigan|minnesota|mississippi|missouri|montana|nebraska|nevada|new hampshire|new jersey|new mexico|new york|north carolina|north dakota|ohio|oklahoma|oregon|pennsylvania|rhode island|south carolina|south dakota|tennessee|texas|utah|vermont|virginia|washington|west virginia|wisconsin|wyoming|puerto rico";
const UPPER = /\bsenat(?:e|ors?)\b|\bunicameral\b/i,
  LOWER = /\bhouse\b|\brep(?:s|resentatives?)?\b|\bassembly ?(?:m[ae]n|wom[ae]n|members?|person)?\b|\bdelegates?\b/i;
const OURS = new RegExp(
  `\\bstate['’]?s? (?:senat\\w*|reps?\\b|representatives?|house|legislat\\w*|assembl\\w*|delegates?|lawmakers?)|\\blegislat(?:ure|ors?|ive districts?)\\b|\\bassembly ?(?:m[ae]n|wom[ae]n|members?|person|districts?|seats?)\\b|\\b(?:house of delegates|general assembly|general court|unicameral|statehouse)\\b|\\b(?:${STATES})(?:['’]s)? (?:state )?(?:house|senate|assembly|legislature)\\b`,
  "i",
);
const COUNCIL = /\b(?:d\.? ?c\.?|district of columbia|washington)\b.*\bcouncil|\bcouncil\b.*\b(?:d\.? ?c\.?|district of columbia)(?:\W|$)/i;
/** It has to ask about the people. What a legislature passed or spent is another record. */
const PEOPLE =
  /\bwho\b|\brepresent(?:s|ed|ing)?\b|\bmy\b|\bour\b|\bnames?\b|\bmembers?\b|\bhow many\b|\bpart(?:y|ies)\b|\brepublicans?\b|\bdemocrats?\b|\bmajority\b|\bcontrols?\b|\bseats?\b|\bdistricts?\b|\bvacan\w+|\bempty\b|\blist\b|\blegislators?\b|\b(?:senators?|rep(?:s|resentatives?)?|delegates?|assembly ?(?:m[ae]n|wom[ae]n|members?|person))\b/i;
const OTHER =
  /\b(?:pass(?:ed|es)?|bills?|laws?|budget|spen[dt]\w*|fund\w*|tax\w*|elections?|elected|running|candidates?|ballots?|campaign|primary|turnout|salar\w*|paid|pay)\b/i;
const VOTED = /\b(?:vote[ds]?|voting|roll call)\b/i;
/** How one person voted. How a chamber voted on a bill is another record. */
const MEMBER =
  /\b(?:my|our|who|state senators?|state rep(?:s|resentatives?)?|legislators?|delegates?|assembly ?(?:m[ae]n|wom[ae]n|members?))\b/i;
export const aboutLegislature = (query: string) =>
  VOTED.test(query)
    ? (OURS.test(query) || COUNCIL.test(query)) && MEMBER.test(query)
    : !OTHER.test(query) && (COUNCIL.test(query) || (OURS.test(query) && PEOPLE.test(query)));
export const asksVotes = (query: string) => VOTED.test(query);
/** The words for a legislature itself. What is left names the place. */
const ITSELF =
  /\b(?:(?:in|to|of|for|by|on) )?(?:the |my |our )?(?:state['’]?s? )?(?:house of (?:representatives|delegates)|general (?:assembly|court)|state ?house|legislat(?:ure|ors?|ive)|unicameral|senat(?:e|ors?)|house|reps?|representatives?|assembly ?(?:m[ae]n|wom[ae]n|members?|person)?|delegates?|lawmakers?|council ?(?:members?)?|districts? \d+[a-z]?|wards? \d|districts?|seats?|members?|majority|republicans?|democrats?|part(?:y|ies))\b/gi;

const sources = (state: string) => [
  { id: LAND, publisher: "U.S. Census Bureau", what: "which district" },
  { id: state + "/officials-legislature", publisher: "The state’s own list", what: "who holds the seat" },
];
const look = (state: string, r?: Roster) => ({
  look_up: { state_legislators: finder(state) || r?.url || "" },
});

async function known(env: Databases, place: Place, today: string): Promise<Known | undefined> {
  const state = place.id.split("/")[0];
  const [r, at, stateName] = await Promise.all([
    roster(env, state, today),
    place.kind === "state"
      ? Promise.resolve({ in: { upper: [], lower: [] } as Parts, by: undefined })
      : located(env.DB_us, place, today),
    env.DB_us.prepare("SELECT name FROM places WHERE id=?").bind(state).first<string>("name"),
  ]);
  return r && { r, ...at, stateName: stateName ?? "" };
}
const HAS = new Set(["city", "town", "county", "school", "state"]);

/** Who represents one place, for the place tool. */
export async function inLegislature(env: Databases, place: Place, today = now()) {
  if (!HAS.has(place.kind)) return;
  const k = await known(env, place, today);
  if (!k) return;
  const said = place.kind === "state" ? whole(k, today, HALVES) : describe(place, k, today, HALVES);
  return { as_of: k.r.asOf, ...said, ...look(k.r.state, k.r) };
}

/** The whole answer, or nothing when the question isn't about a state's legislature. */
export async function legislature(env: Databases, query: string, today = now()) {
  if (!aboutLegislature(query)) return;
  const text = COUNCIL.test(query) ? query.replace(/\bwashington,? (?=d)/i, "") : query;
  const { places, missing, correction } = await locate(
    env.DB_us,
    text.replace(ITSELF, " ").replace(VOTED, " ").replace(/\s+/g, " ").trim() || text,
  );
  const [place, ...others] = places;
  if (!place || place.id === "us") {
    const clarify =
      missing ??
      "Which town or state do you mean? Every state has its own legislature, and which members are yours depends on where you live.";
    return { summary: clarify, clarify, alternatives: places.filter((p) => p.id !== "us"), ...look("") };
  }
  const far = others.filter((o) => o.id.split("/")[0] !== place.id.split("/")[0]);
  if (correction || (far.length && !(await dwarfs(env.DB_us, place, far)))) {
    const clarify = `Which place do you mean? ${[place, ...others]
      .slice(0, 8)
      .map((p) => `${p.name}, ${p.id.split("/")[0].toUpperCase()} (${p.kind})`)
      .join(", ")}. Each state has its own legislature.`;
    return { summary: clarify, clarify, alternatives: [place, ...others].slice(0, 12), ...look("") };
  }
  if (!HAS.has(place.kind)) return;
  const state = place.id.split("/")[0],
    upper = UPPER.test(query),
    lower = LOWER.test(query);
  const halves = HALVES.filter(
    (half) => chamber(state, half) && (upper === lower || (half === "upper" ? upper : lower)),
  );
  const asked = halves.length ? halves : HALVES;
  const k = await known(env, place, today);
  const base = {
    record: "officials",
    place: { id: place.id, name: place.name, kind: place.kind, state: k?.stateName },
    ...(others.length && { alternatives: others }),
  };
  if (!k)
    return {
      summary: `The records here don’t have the members of ${body(state, state === place.id ? place.name : (await stateOf(env.DB_us, state)))} yet. The state’s own site finds them: ${finder(state)}.`,
      not_held: true,
      ...base,
      ...look(state),
    };
  const one = asksOne(k.r, query, asked);
  const said = one
    ? { summary: joined([one.say, ...terms(k.r, one.seats, today, () => false)]), members: one.seats.map((s) => person(s)) }
    : place.kind === "state"
      ? whole(k, today, asked)
      : describe(place, k, today, asked);
  const { summary, ...rest } = said;
  const votes = VOTED.test(query)
    ? `The records here don’t have votes in ${body(state, k.stateName)} yet. Don’t guess a vote from a party. `
    : "";
  const assumed =
    far.length && place.kind !== "state"
      ? `This is ${place.name}, ${k.stateName}. Say if you mean another ${place.name}. `
      : "";
  return {
    summary: votes + assumed + summary,
    ...base,
    as_of: k.r.asOf,
    ...rest,
    sources: sources(state),
    ...look(state, k.r),
  };
}
const stateOf = (db: D1Database, id: string) =>
  db.prepare("SELECT name FROM places WHERE id=?").bind(id).first<string>("name").then((n) => n ?? "state");

/** "District 14 in the Idaho Senate", or a member somebody asks about by name. */
function asksOne(r: Roster, query: string, halves: readonly Half[]) {
  const pool = r.serving.filter((s) => halves.includes(s.half));
  const [, number] = /\b(?:district|ward) (\d+[a-z]?)\b/i.exec(query) ?? [];
  if (number) {
    const same = new RegExp(`\\b(?:Subd|D)istrict 0*${number}\\b|\\bWard ${number}\\b`, "i"),
      seats = pool.filter((s) => same.test(s.seat));
    if (!seats.length) return;
    const say = halves.flatMap((half) => {
      const mine = seats.filter((s) => s.half === half),
        c = chamber(r.state, half);
      return mine.length && c ? [`${whereIs(mine, "")} of the ${c.name}: ${who(mine)}.`] : [];
    });
    return { seats, say: say.join(" ") };
  }
  const text = ` ${normalize(query)} `;
  const seats = pool.filter((s) => {
    const words = normalize(s.name.replace(/\b(?:Jr|Sr|II|III|IV)\b\.?/g, "")).split(" ");
    return !vacant(s) && words.length > 1 && text.includes(` ${words[0]} ${words.at(-1)} `);
  });
  if (!seats.length) return;
  return {
    seats,
    say: seats
      .map((s) => `${s.name} sits in the ${chamber(r.state, s.half)?.name} for ${s.seat}${s.party ? `. ${s.party}` : ""}.`)
      .join(" "),
  };
}

/** "Who represents Boise?" is about Congress and the state's legislature. This adds the second to the answer about the first. */
export async function both<T extends { summary: string }>(
  env: Databases,
  query: string,
  found: T,
): Promise<T> {
  const place = (found as { place?: Place }).place;
  if (!place || place.kind === "state" || !/\brepresents?\b/i.test(query) || /\b(?:congress\w*|house|senat\w*|rep(?:s|resentatives?)?)\b/i.test(query) || VOTED.test(query))
    return found;
  const more = await inLegislature(env, place).catch(nothing);
  if (!more) return found;
  const { summary, ...state_legislature } = more;
  return { ...found, summary: `${found.summary} In the state’s own legislature: ${summary}`, state_legislature };
}
