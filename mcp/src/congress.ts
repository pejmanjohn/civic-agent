/* Who represents a place in Congress, and how they voted. Districts are Census Bureau figures, seats and votes are
   entries, and people are joined to their votes by official number, never by name. */
import { locate, normalize, type Place } from "./lookup.ts";

const SEATS = "us/officials-congress",
  LAWS = "us/laws-congress",
  LAND = "us/officials-house-districts/land";
export const LOOK_UP = {
  house_member: "https://www.house.gov/representatives/find-your-representative",
  senators: "https://www.senate.gov/senators/senators-contact.htm",
  house_votes: "https://clerk.house.gov/Votes",
  senate_votes: "https://www.senate.gov/legislative/votes_new.htm",
};

type Seat = {
  id: string;
  name: string;
  title: string;
  since: string;
  until: string;
  url: string;
  numbers: string[];
};
type Part = { district: string; seat: string; land: number; share: string; redrawn?: boolean };
type Vote = { entry: string; seat: string; member: string; name: string; vote: string };
type Entry = { id: string; date: string; title: string; text: string; url: string };
type Bill = { bill: string; name: string; law?: Entry; votes: Entry[] };

const months = "January February March April May June July August September October November December".split(
  " ",
);
export const day = (iso: string) => `${months[+iso.slice(5, 7) - 1]} ${+iso.slice(8)}, ${iso.slice(0, 4)}`;
export const list = (items: string[]) =>
  items.length < 3 ? items.join(" and ") : items.slice(0, -1).join(", ") + " and " + items.at(-1);
/** They send a delegate, who can't vote when the House passes a bill, and no senators. */
const DELEGATES = new Set(["dc", "pr", "gu", "vi", "as", "mp"]);
export function nth(category: string, state = "") {
  const n = Number(/\d+$/.exec(category)?.[0]);
  if (!n) return state === "dc" ? "whole district" : DELEGATES.has(state) ? "whole territory" : "whole state";
  const end = [11, 12, 13].includes(n % 100) ? "th" : (["th", "st", "nd", "rd"][n % 10] ?? "th");
  return n + end + " District";
}
export function share(part: number, whole: number) {
  const p = (100 * part) / whole;
  return p < 0.1 ? "under 0.1%" : p > 99.9 && p < 100 ? "over 99.9%" : `${Number(p.toFixed(1))}%`;
}

/* What a question is about */

const ELSEWHERE =
  /\bstate (?:senat|rep|house|legislat|assembl)|\blegislat(?:ure|or)|\bassembly|\bcouncil|\bmayor|\bschool board|(?<!resident )\bcommissioner|\bsheriff|\bgovernor|\blobby|\belections?\b|\belected\b|\bturnout|\bballots?\b|\bvoters?\b|\bcandidates?\b|\bprimary\b|\brunning for\b|\bcampaign/i;
const SENATE = /\bsenat(?:e|ors?)\b|\bsen\./i;
const HOUSE =
  /\brepresentatives?\b|\breps?\b|\bcongress ?(?:man|men|woman|women|person|people)\b|\bcongress(?:ional)? (?:member|district|rep)|\bmembers? of (?:the )?(?:congress|house)\b|\bu\.? ?s\.? house\b|\bhouse (?:of rep|members?|districts?|seats?|votes?)|\bdelegate\b|\bresident commissioner\b|\b(?:in|by) the house\b/i;
const WHO = /\bcongress\b|\bwho(?:'s| is| are)? represent/i;
const VOTED = /\b(?:vote[ds]?|voting|for or against|roll call)\b/i;
/** Words for Congress itself. Some are also places: Congress, Ohio. */
const ITSELF =
  /\b(?:(?:in|to|of|for|by) )?(?:the )?(?:u\.? ?s\.? |united states )?(?:house of representatives|congressional districts?|congress ?(?:man|men|woman|women|person|people|members?)|congress|representatives?|house(?: members?| districts?| seats?)?|reps?|senators?|senate|delegate|resident commissioner)\b/gi;

/** Is this about the U.S. Congress, and not a city council, an election or a state's own senate? */
export const aboutCongress = (query: string) =>
  !ELSEWHERE.test(query) && (SENATE.test(query) || HOUSE.test(query) || WHO.test(query));

/* Bills */

const PLAIN = new Set(
  "act acts a an and the of to for in on at by with from that this other purposes bill law laws one or it its us u s our no not vote voted votes voting did do does how who what when my their both".split(
    " ",
  ),
);
const terms = (text: string) => [
  ...new Set(
    normalize(text)
      .split(" ")
      .filter((w) => !PLAIN.has(w) && !/^(?:19|20)\d\d$/.test(w)),
  ),
];
const NUMBERED = /\b(h\.? ?j\.? ?res|s\.? ?j\.? ?res|h\.? ?r|s)\b\.? ?(\d{1,5})\b/i;

/** Every bill we hold, with its law and its votes, newest first. */
export function bills(entries: Entry[]): Bill[] {
  const held = new Map<string, Bill>();
  for (const e of entries) {
    const [, bill, name] = /((?:H\.R\.|S\.|H\.J\.Res\.|S\.J\.Res\.) \d+), (.+)$/.exec(e.title) ?? [];
    if (!bill) continue;
    const b = held.get(bill) ?? { bill, name, votes: [] };
    if (/^\d/.test(e.id)) Object.assign(b, { law: e, name });
    else b.votes.push(e);
    held.set(bill, b);
  }
  return [...held.values()];
}

/** The bill a question names, or the ones it may mean. A name counts when most of its telling words are there. */
export function findBill(all: Bill[], query: string): { bill?: Bill; close: Bill[]; words: string[] } {
  const [, kind, number] = NUMBERED.exec(query) ?? [];
  const plain = (s: string) => s.toLowerCase().replace(/[^a-z0-9]/g, "");
  if (number) {
    const bill = all.find((b) => plain(b.bill) === plain(kind + number));
    return { bill, close: [], words: [] };
  }
  const law = /\b119-\d{1,3}\b/.exec(query)?.[0];
  if (law) return { bill: all.find((b) => b.law?.id === law), close: [], words: [law] };
  const names = all.map((b) =>
    [b.name, ...b.votes.map((v) => v.title.split(b.bill + ", ").at(-1)!)]
      .flatMap((n) => n.split(/, (?:the|a bill) /))
      .map(terms)
      .filter((t) => t.length),
  );
  const times = new Map<string, number>();
  for (const n of names) for (const t of new Set(n.flat())) times.set(t, (times.get(t) ?? 0) + 1);
  const weight = (t: string) => Math.log(1 + all.length / (times.get(t) ?? all.length));
  const asked = new Set(terms(query));
  const text = ` ${normalize(query)} `;
  const scored = all
    .map((bill, i) => {
      let best = { bill, score: 0, words: [] as string[] };
      for (const name of names[i]) {
        const hit = name.filter((t) => asked.has(t));
        const sum = (ts: string[]) => ts.reduce((n, t) => n + weight(t), 0);
        // One word is a name only when the question calls it one: "the GENIUS Act".
        if (hit.length === 1 && !new RegExp(` ${hit[0]} (?:\\w+ )?(?:act|law|bill)\\b`).test(text)) continue;
        const score = sum(hit) / sum(name);
        if (score > best.score) best = { bill, score, words: hit };
      }
      return best;
    })
    .filter((b) => b.score > 0.2)
    .sort((a, b) => b.score - a.score || b.words.length - a.words.length);
  const [first, second] = scored;
  if (first?.score >= 0.6 && !(second?.score === first.score && second.words.length === first.words.length))
    return { bill: first.bill, close: [], words: first.words };
  // One word in common isn't close: the SAVE Act has nothing to do with Save Our Seas.
  const close = scored.filter((b) => b.words.length > 1 || b.score >= 0.5);
  return { close: close.slice(0, 5).map((b) => b.bill), words: first?.words ?? [] };
}

/* What the records hold */

const entriesOf = (db: D1Database, source: string, more = "", ...values: string[]) =>
  db
    .prepare(
      "SELECT id,date,until,title,text,url,location FROM entries WHERE source=(SELECT pk FROM sources WHERE id=?)" +
        more +
        " ORDER BY date DESC,id",
    )
    .bind(source, ...values)
    .all<Entry & { until: string; location: string }>()
    .then((r) => r.results);

const seat = (e: Entry & { until: string; location: string }): Seat => ({
  id: e.id,
  name: e.text,
  title: e.title,
  since: e.date,
  until: e.until,
  url: e.url,
  numbers: e.location.match(/\b(?:[A-Z]\d{6}|S\d{3})\b/g) ?? [],
});
export const vacant = (s: { name: string }) => s.name === "Vacant";
export const seatId = (state: string, category: string) =>
  `house-${state}-${(/\d+$/.exec(category)?.[0] ?? "0").padStart(2, "0")}`;

/** The House districts of a place for each Congress, the largest part of its land first. */
async function districts(db: D1Database, place: Place) {
  const { results } = await db
    .prepare(
      `SELECT f.category,f.value,f.period,f.through,f.doc FROM figures f JOIN places p ON p.pk=f.place
      WHERE p.id=? AND f.measure=(SELECT pk FROM measures WHERE id=?) ORDER BY f.through,f.value DESC`,
    )
    .bind(place.id, LAND)
    .all<{ category: string; value: number; period: string; through: string; doc: string }>();
  const found = new Map<string, { from: string; until: string; parts: Part[] }>();
  for (const r of results) {
    const held = found.get(r.period) ?? {
      from: r.period.slice(0, 4) + "-01-03",
      until: r.through,
      parts: [],
    };
    held.parts.push({
      district: r.category,
      seat: seatId(place.id.split("/")[0], r.category),
      land: r.value,
      share: "",
      // Only the states that drew new districts have figures from the Bureau's list of blocks.
      redrawn: r.doc.startsWith("blocks"),
    });
    found.set(r.period, held);
  }
  for (const { parts } of found.values()) {
    const whole = parts.reduce((n, p) => n + p.land, 0);
    for (const p of parts) p.share = share(p.land, whole);
  }
  return [...found.values()];
}

/** The place's own districts, or its county's when the county is in one district. New cities have no row of their own. */
async function located(db: D1Database, place: Place) {
  const own = await districts(db, place);
  if (own.length || !place.county) return { maps: own };
  for (const id of place.county.split("|")) {
    const maps = await districts(db, { ...place, id });
    if (maps.length && maps.every((m) => m.parts.length === 1)) return { maps, by: id };
  }
  return { maps: [] };
}

export async function members(db: D1Database, place: Place, today: string) {
  const state = place.id.split("/")[0];
  const [seats, { maps, by }, info] = await Promise.all([
    entriesOf(db, SEATS, " AND place=(SELECT pk FROM places WHERE id=?)", state).then((r) => r.map(seat)),
    place.kind === "state" ? Promise.resolve({ maps: [], by: undefined }) : located(db, place),
    db
      .prepare(
        "SELECT (SELECT retrieved FROM sources WHERE id=?) as_of,(SELECT name FROM places WHERE id=?) state",
      )
      .bind(SEATS, state)
      .first<{ as_of: string; state: string }>(),
  ]);
  const serving = seats.filter((s) => s.since <= today && today < s.until);
  const at = (when: string) => maps.find((m) => m.from <= when && when < m.until);
  const one = seats.find((s) => s.id === `house-${state}-00`);
  const now: Part[] =
    place.kind === "state"
      ? seats
          .filter((s) => s.id.startsWith("house-"))
          .map((s) => ({
            district: s === one ? "at large" : "Congressional District " + Number(s.id.slice(-2)),
            seat: s.id,
            land: 0,
            share: "",
          }))
      : (at(today)?.parts ?? (one ? [{ district: "at large", seat: one.id, land: 1, share: "100%" }] : []));
  return { state, stateName: info!.state, asOf: info!.as_of, serving, maps, by, at, now };
}
type Members = Awaited<ReturnType<typeof members>>;

const same = (a: Part[], b: Part[]) =>
  a.length === b.length && a.every((p, i) => p.district === b[i].district && p.land === b[i].land);

/* The answers */

function describe(place: Place, m: Members, today: string) {
  const name = place.name + (place.id === m.state ? "" : ", " + m.stateName);
  const holder = (p: Part) => m.serving.find((s) => s.id === p.seat);
  const senators = m.serving.filter((s) => s.id.startsWith("senate-"));
  const split = m.now.length > 1;
  const map = m.at(today);
  const next = m.maps.find((x) => x.from > today);
  const redrawn = next?.parts.some((p) => p.redrawn);
  const lines: string[] = [];
  const people = m.now.map((p) => {
    const s = holder(p);
    return !s
      ? { ...p, who: "" }
      : { ...p, who: vacant(s) ? `nobody (the seat has been empty since ${day(s.since)})` : s.name };
  });
  const known = people.length > 0 && people.every((p) => p.who);
  if (!m.now.length)
    lines.push(`The records here don't say which U.S. House district ${name} is in. Look it up by address.`);
  else if (place.kind === "state" && split)
    lines.push(`${name} has ${m.now.length} seats in the U.S. House.`);
  else if (!known)
    lines.push(
      `${name} is in ${split ? `${m.now.length} U.S. House districts` : "one U.S. House district"}: ${list(m.now.map((p) => nth(p.district) + (split ? ` (${p.share} of its land)` : "")))}. A new Congress started on January 3, ${today.slice(0, 4)}, and the records here don't have its members yet.`,
    );
  else if (split)
    lines.push(
      `${name} is split between ${m.now.length} U.S. House districts. ${people.map((p) => `${nth(p.district)}, with ${p.share} of its land: ${p.who}`).join(". ")}. Land isn't people, so go by the address to be sure.`,
    );
  else {
    const p = people[0];
    const s = holder(p)!;
    lines.push(
      vacant(s)
        ? `${name} is in the ${nth(p.district)}, and nobody represents it in the U.S. House now. The seat has been empty since ${day(s.since)}.`
        : /District$/.test(nth(p.district))
          ? `${s.name} represents ${name} in the U.S. House, for the ${nth(p.district)}${m.state === m.stateName ? "" : " of " + m.stateName}.`
          : senators.length
            ? `${s.name} represents all of ${m.stateName} in the U.S. House.`
            : `${s.name} speaks for ${m.state === "dc" ? "the " : ""}${m.stateName} in the U.S. House, and can't vote when it passes a bill.`,
    );
  }
  if (m.by)
    lines.push(
      `${place.name} has no row of its own, so this goes by its county, which is all in one district.`,
    );
  if (senators.length)
    lines.push(
      senators.length > 1
        ? `${m.stateName}'s senators are ${list(senators.map((s) => s.name))}.`
        : `${senators[0].name} is one of ${m.stateName}'s senators. The records here don't have the other yet.`,
    );
  if (known)
    lines.push(
      `That is as of ${day(m.asOf)}. ${map || m.now.length ? `This Congress ends on ${day(map?.until ?? "2027-01-03")}.` : ""}`.trim(),
    );
  if (redrawn)
    lines.push(
      next && map && same(next.parts, map.parts)
        ? `${m.stateName} drew new districts for the next Congress. ${place.name} stays in ${list(next.parts.map((p) => "the " + nth(p.district)))}.`
        : `${m.stateName} drew new districts. From ${day(next!.from)}, ${place.name} is in ${next!.parts.length === 1 ? "" : `${next!.parts.length} districts: `}${list(next!.parts.map((p) => "the " + nth(p.district) + (next!.parts.length === 1 ? "" : ` (${p.share} of its land)`)))}. The November 2026 election was for those districts.`,
    );
  else if (next && known)
    lines.push(
      `${split ? "Its districts stay" : "Its district stays"} the same in the next one. The records here don't say who won in November 2026.`,
    );
  const person = (s: Seat) => ({
    name: s.name,
    about: s.title,
    ...(vacant(s) ? {} : { term_ends: s.until }),
    url: s.url,
  });
  return {
    summary: lines.join(" "),
    house: m.now.slice(0, 60).map((p) => ({
      district: nth(p.district),
      ...(p.share && split && { share_of_land: p.share }),
      ...(holder(p) && person(holder(p)!)),
    })),
    senators: senators.map(person),
    ...(redrawn && {
      next_congress: {
        from: next!.from,
        house: next!.parts.map((p) => ({ district: nth(p.district), share_of_land: p.share })),
      },
    }),
  };
}

type Said = { name: string; seat: string; share_of_land?: string; vote: string; note?: string };
const chair = (id: string) =>
  id.startsWith("senate-") ? "Senate" : nth("District " + Number(id.slice(-2)), id.split("-")[1]);

/** One vote, by the people who represent the place now, or by whoever held the seat that day. */
function cast(entry: Entry, rows: Vote[], m: Members, chamber: "House" | "Senate"): Said[] {
  const mine = rows.filter((r) => r.entry === entry.id);
  const serves = (r: Vote) => m.serving.some((s) => s.numbers.includes(r.member));
  const now: { id: string; share?: string; holder?: Seat }[] =
    chamber === "Senate"
      ? m.serving.filter((s) => s.id.startsWith("senate-")).map((s) => ({ id: s.id, holder: s }))
      : (m.at(entry.date)?.parts ?? m.now).map((p) => ({
          id: p.seat,
          share: p.share === "100%" ? "" : p.share,
          holder: m.serving.find((s) => s.id === p.seat),
        }));
  // Senators who sat that day and don't now, one for each new one.
  const left = mine.filter((r) => r.seat === "Senate" && !serves(r));
  return now.map(({ id, share, holder: s }) => {
    const seat = { seat: chair(id), ...(share && { share_of_land: share }) };
    const own = s && mine.find((r) => s.numbers.includes(r.member));
    if (own) return { name: s.name, ...seat, vote: own.vote };
    const held =
      chamber === "Senate"
        ? left.shift()
        : mine.find((r) => r.seat !== "Senate" && seatId(m.state, r.seat) === id);
    if (held)
      return {
        name: held.name,
        ...seat,
        vote: held.vote,
        note: !s
          ? "Held the seat then."
          : vacant(s)
            ? `Held the seat then. It has been empty since ${day(s.since)}.`
            : `Held the seat then. ${s.name} took office on ${day(s.since)}.`,
      };
    if (!s || vacant(s))
      return {
        name: "Empty seat",
        ...seat,
        vote: "nobody",
        ...(s && { note: `Empty since ${day(s.since)}.` }),
      };
    const note =
      s.since > entry.date
        ? `Took office on ${day(s.since)}, after this vote. The seat was empty then.`
        : chamber === "House" && !m.serving.some((x) => x.id.startsWith("senate-"))
          ? "Delegates and the Resident Commissioner can't vote when the House passes a bill."
          : "The official list for this vote doesn't have this name.";
    return { name: s.name, ...seat, vote: "not on the list", note };
  });
}

const WORD: Record<string, string> = {
  yes: "voted yes",
  no: "voted no",
  present: "voted present",
  absent: "didn't vote",
};
const speak = (s: Said, whose = "") =>
  `${s.name}${s.seat === "Senate" ? "" : ` (${s.seat}${s.share_of_land ? `, ${s.share_of_land}${whose}` : ""})`} ${WORD[s.vote] ?? "isn't on the list"}.${s.note ? ` ${s.note}` : ""}`;

async function rollCalls(db: D1Database, votes: Entry[], state: string) {
  if (!votes.length) return [];
  const { results } = await db
    .prepare(
      `SELECT entry,seat,member,name,vote FROM votes WHERE source=(SELECT pk FROM sources WHERE id=?)
      AND entry IN (SELECT value FROM json_each(?)) AND place=(SELECT pk FROM places WHERE id=?)`,
    )
    .bind(LAWS, JSON.stringify(votes.map((v) => v.id)), state)
    .all<Vote>();
  return results;
}

const chamberOf = (e: Entry) => (e.id.startsWith("house-") ? "House" : "Senate");
const wanted = (query: string): ("House" | "Senate")[] => {
  const senate = SENATE.test(query),
    house = HOUSE.test(query);
  return senate === house ? ["House", "Senate"] : senate ? ["Senate"] : ["House"];
};
const everyday = (name: string) => {
  const said = name.split(/, (?:the|a bill|which would) /)[0];
  return /\bAct\b/.test(said) ? "the " + said : said;
};
const became = (law: Entry) => `It became Public Law ${law.id} on ${day(law.date)}.`;
const what = (e: Entry) => {
  const did = e.title.replace(/^\w+: /, "");
  return /^Accept/.test(did)
    ? `The vote was to accept ${/the \w+'s changes/.exec(did)?.[0] ?? "the final version"}.`
    : "";
};

const HOLDS = "They hold every law since January 2025 and the ten newest votes on bills in each chamber.";
/** Words that ask for votes and don't say on what. */
const ANY = new Set(
  "newest latest recent recently last month year week today lately bill bills record records history new far key major big important show list tell me us they he she has have had been member members person people about house senate passed pass".split(
    " ",
  ),
);
/** The question didn't name one bill we hold. `place` is the name of the place in it. */
function unnamed(query: string, close: Bill[], place = "") {
  const past = /\b(?:19\d\d|20(?:[01]\d|2[0-4]))\b/.exec(query)?.[0];
  if (past)
    return {
      summary: `The records here start in January 2025, so they don't have a vote from ${past}. The official lists in look_up do. Don't guess a vote from a party.`,
      not_held: true,
      votes: [],
    };
  if (close.length)
    return {
      summary: `The records here have no bill by exactly that name. The closest: ${close.map((b) => `${b.bill}, ${b.name}`).join(". ")}. ${HOLDS} Don't guess a vote from a party.`,
      bills: close.map((b) => ({ bill: b.bill, name: b.name })),
      votes: [],
    };
  const names = new Set(normalize(place).split(" "));
  const on = terms(query.replace(ITSELF, " ").replace(VOTED, " ")).filter(
    (w) => !ANY.has(w) && !names.has(w.replace(/s$/, "")) && !names.has(w),
  );
  if (on.length || /\b(?:act|bill|law|resolution|amendment)\b/i.test(query) || NUMBERED.test(query))
    return {
      summary: `The records here don't have a vote on that bill. ${HOLDS} Use the official lists of votes in look_up. Don't guess a vote from a party.`,
      not_held: true,
      votes: [],
    };
}

const newest = (votes: Entry[], most: number) =>
  [...votes]
    .sort((a, b) => b.date.localeCompare(a.date) || b.id.localeCompare(a.id, "en", { numeric: true }))
    .slice(0, most);
const about = (bill: Bill) => ({
  bill: bill.bill,
  name: bill.name,
  ...(bill.law && { law: "Public Law " + bill.law.id, url: bill.law.url }),
});
const shown = (e: Entry) => ({
  chamber: chamberOf(e),
  date: e.date,
  question: e.title.replace(/^\w+: /, ""),
  result: e.text,
  url: e.url,
});

async function votesOn(
  db: D1Database,
  query: string,
  m: Members,
  found: ReturnType<typeof findBill>,
  all: Bill[],
  name: string,
) {
  const { bill, close } = found;
  const unsure = bill ? undefined : unnamed(query, close, `${name} ${m.stateName} ${m.state}`);
  if (unsure) return unsure;
  if (DELEGATES.has(m.state)) {
    const who = m.serving.find((s) => s.id.startsWith("house-"));
    const none = `${m.state === "dc" ? "The " : ""}${m.stateName} has no vote when the House passes a bill, and it has no senators. ${who && !vacant(who) ? `${who.name} speaks for it in the House.` : ""}`;
    return {
      summary: [
        none.trim(),
        bill && `${everyday(bill.name).replace(/^t/, "T")} (${bill.bill}):`,
        ...(bill?.votes ?? []).slice(0, 2).map((v) => `${chamberOf(v)}, ${day(v.date)}: ${v.text}`),
        bill?.law && became(bill.law),
      ]
        .filter(Boolean)
        .join(" "),
      ...(bill && { bill: about(bill) }),
      votes: (bill?.votes ?? []).map(shown),
    };
  }
  const chambers = wanted(query);
  const entries = newest(
    (bill ? bill.votes : all.flatMap((b) => b.votes)).filter((v) => chambers.includes(chamberOf(v))),
    6,
  );
  const rows = await rollCalls(db, entries, m.state);
  const votes = entries.map((e) => ({ ...shown(e), members: cast(e, rows, m, chamberOf(e)) }));
  if (!bill)
    return {
      summary: `The newest votes on bills, by the people who represent ${name}, are in votes.`,
      votes: votes.map((v) => ({ ...v, members: v.members.slice(0, 12) })),
    };
  const lines: string[] = [];
  let silent = false;
  for (const chamber of chambers) {
    const mine = entries
      .map((e, i) => ({ e, said: votes[i].members }))
      .filter(({ e }) => chamberOf(e) === chamber);
    const [last, ...earlier] = mine;
    if (!last) {
      silent = true;
      lines.push(
        `The ${chamber} took no recorded vote on ${everyday(bill.name)} (${bill.bill}), so nobody can look up how a member of the ${chamber} voted.`,
      );
      continue;
    }
    lines.push(
      `${chamber} vote on ${everyday(bill.name)} (${bill.bill}), ${day(last.e.date)}: ` +
        (last.said.length > 6
          ? `${tally(last.said)}. Each one is in votes.`
          : last.said.map((s, i) => speak(s, i ? "" : ` of ${name}'s land`)).join(" ")),
      what(last.e),
    );
    for (const { e, said } of earlier)
      lines.push(
        `On an earlier ${chamber} vote, ${day(e.date)}: ${said.length > 6 ? tally(said) : said.map((s) => `${s.name} ${WORD[s.vote] ?? "isn't on the list"}`).join(", ")}.`,
      );
  }
  if (bill.law) lines.push(silent ? bill.law.text : became(bill.law));
  return { summary: lines.filter(Boolean).join(" "), bill: about(bill), votes };
}

/** How one person voted, in either chamber, by their official numbers. */
async function votesOf(
  db: D1Database,
  query: string,
  s: Seat,
  found: ReturnType<typeof findBill>,
  all: Bill[],
) {
  const { bill, close } = found;
  const unsure = bill ? undefined : unnamed(query, close, s.name + " " + s.title);
  if (unsure) return unsure;
  const entries = newest(bill ? bill.votes : all.flatMap((b) => b.votes), bill ? 6 : 20);
  const rows = (await rollCalls(db, entries, s.id.split("-")[1])).filter((r) => s.numbers.includes(r.member));
  const votes = entries.flatMap((e) => {
    const row = rows.find((r) => r.entry === e.id);
    return row ? [{ ...shown(e), vote: row.vote }] : [];
  });
  if (!bill)
    return { summary: `The newest votes on bills by ${s.name} are in votes.`, votes: votes.slice(0, 8) };
  const [last, ...earlier] = votes;
  const none = bill.votes.length
    ? `${s.name} isn't on the official list of any recorded vote that passed ${everyday(bill.name)} (${bill.bill}). This term in the ${s.id.startsWith("house-") ? "House" : "Senate"} began on ${day(s.since)}.`
    : `Nobody's vote on ${everyday(bill.name)} (${bill.bill}) was recorded.`;
  return {
    summary: [
      last
        ? `${s.name} ${WORD[last.vote]} on ${everyday(bill.name)} (${bill.bill}) in the ${last.chamber} on ${day(last.date)}.`
        : none,
      ...earlier.map((v) => `On an earlier vote in the ${v.chamber}, ${day(v.date)}: ${WORD[v.vote]}.`),
      bill.law ? (last ? became(bill.law) : bill.law.text) : "",
    ]
      .filter(Boolean)
      .join(" "),
    bill: about(bill),
    votes,
  };
}
const tally = (said: Said[]) =>
  list(
    Object.entries(WORD)
      .map(([v, word]) => [said.filter((s) => s.vote === v).length, word.replace("voted ", "")] as const)
      .filter(([n]) => n)
      .map(([n, word]) => `${n} ${word}`),
  );

/** A member somebody asks about by name. Two with the same last name both come back. */
function named(seats: Seat[], query: string) {
  const text = ` ${normalize(query)} `;
  const words = (s: Seat) => normalize(s.name.replace(/\b(?:Jr|Sr|II|III|IV)\b\.?/g, "")).split(" ");
  const full = seats.filter((s) => !vacant(s) && text.includes(` ${words(s)[0]} ${words(s).at(-1)} `));
  if (full.length) return full;
  const [, last] =
    /\b(?:rep|representative|congressman|congresswoman|sen|senator)\.? ([a-z'’-]+)/i.exec(query) ?? [];
  return last ? seats.filter((s) => !vacant(s) && words(s).at(-1) === normalize(last)) : [];
}

/** Charlotte is North Carolina's unless somebody says otherwise. Lebanon could be any of a dozen. */
export async function dwarfs(db: D1Database, place: Place, others: Place[]) {
  const { results } = await db
    .prepare("SELECT id,population FROM places WHERE id IN (SELECT value FROM json_each(?))")
    .bind(JSON.stringify([place, ...others].map((p) => p.id)))
    .all<{ id: string; population: number | null }>();
  const size = (id: string) => results.find((r) => r.id === id)?.population ?? 0;
  return others.every((o) => size(place.id) > 10 * size(o.id));
}

const sources = (votes: boolean) => [
  { id: "us/officials-house-districts", publisher: "U.S. Census Bureau", what: "which district" },
  { id: SEATS, publisher: "Clerk of the U.S. House and the U.S. Senate", what: "who holds the seat" },
  ...(votes
    ? [{ id: LAWS, publisher: "Clerk of the U.S. House and the U.S. Senate", what: "how each member voted" }]
    : []),
];

/** Who represents one place, for the place tool. */
export async function represented(
  db: D1Database,
  place: Place,
  today = new Date().toISOString().slice(0, 10),
) {
  if (!["city", "town", "county", "school", "state"].includes(place.kind)) return;
  const m = await members(db, place, today);
  return { as_of: m.asOf, ...describe(place, m, today), look_up: LOOK_UP };
}

/** The whole answer, or nothing when the question isn't about Congress. */
export async function congress(db: D1Database, query: string, today = new Date().toISOString().slice(0, 10)) {
  const voting = VOTED.test(query) && !ELSEWHERE.test(query);
  if (!voting && !aboutCongress(query)) return;
  const all = voting ? bills(await entriesOf(db, LAWS)) : [];
  const found = findBill(all, query);
  // "How did Boise vote on the SAVE Act?" asks about its members, whether we hold that bill or not.
  const law = /\bon (?:the )?(?:[\w'’-]+ ){1,6}act\b/i.test(query);
  if (!found.bill && !law && !aboutCongress(query)) return;
  // "Laken Riley Act" holds the name of a county, and "Save" is a town.
  const rest = found.bill
    ? found.words.reduce((q, w) => q.replace(new RegExp(`\\b${w}\\b`, "gi"), " "), query)
    : query;
  const seats = (await entriesOf(db, SEATS)).map(seat).filter((s) => s.since <= today && today < s.until);
  const people = named(seats, rest);
  if (people.length && people.length < 5 && voting) {
    const answers = await Promise.all(people.map((s) => votesOf(db, query, s, found, all)));
    return {
      summary: answers
        .map((a, i) => (people[1] ? `${people[i].id.split("-")[1].toUpperCase()}: ` : "") + a.summary)
        .join(" "),
      record: "laws",
      answers: answers.map(({ summary, ...a }, i) => ({
        member: {
          name: people[i].name,
          about: people[i].title,
          state: people[i].id.split("-")[1],
          url: people[i].url,
        },
        ...a,
      })),
      sources: sources(true),
      look_up: LOOK_UP,
    };
  }
  const { places, missing, correction } = await locate(
    db,
    rest.replace(ITSELF, " ").replace(VOTED, " ").replace(/\s+/g, " ").trim() || rest,
  );
  const [place, ...others] = places;
  if (!place || place.id === "us") {
    if (voting && found.bill)
      return {
        summary:
          `${found.bill.bill}, ${found.bill.name}. ${found.bill.law?.text ?? ""} ${found.bill.votes.map((v) => `${v.title.replace(/, .*/, "")}, ${day(v.date)}: ${v.text}`).join(" ")} Name a place to see how the people who represent it voted.`.replace(
            / +/g,
            " ",
          ),
        votes: found.bill.votes.map(({ date, title, text, url }) => ({ date, title, text, url })),
        sources: sources(true),
        look_up: LOOK_UP,
      };
    const unsure = voting && unnamed(query, found.close);
    if (unsure) return { ...unsure, look_up: LOOK_UP };
    if (!missing) return;
    return {
      summary: missing,
      clarify: missing,
      alternatives: places.filter((p) => p.id !== "us"),
      look_up: LOOK_UP,
    };
  }
  const far = others.filter((o) => o.id.split("/")[0] !== place.id.split("/")[0]);
  if (correction || (far.length && !(await dwarfs(db, place, far)))) {
    const clarify = `Which place do you mean? ${[place, ...others]
      .slice(0, 8)
      .map((p) => `${p.name}, ${p.id.split("/")[0].toUpperCase()} (${p.kind})`)
      .join(", ")}. Each has its own members of Congress.`;
    return { summary: clarify, clarify, alternatives: [place, ...others].slice(0, 12), look_up: LOOK_UP };
  }
  if (!["city", "town", "county", "school", "state"].includes(place.kind)) return;
  const m = await members(db, place, today);
  const who = describe(place, m, today);
  const said = voting ? await votesOn(db, query, m, found, all, place.name) : undefined;
  const { summary, ...current } = who;
  const assumed =
    far.length && place.kind !== "state"
      ? `This is ${place.name}, ${m.stateName}. Say if you mean another ${place.name}. `
      : "";
  const split = m.now.length > 1 && place.kind !== "state" && wanted(query).includes("House");
  return {
    summary:
      assumed +
      (said
        ? `${said.summary}${split ? ` ${place.name} is split between ${m.now.length} House districts. Land isn't people, so go by the address to be sure.` : ""} Seats are as of ${day(m.asOf)}.`
        : summary),
    record: said ? "laws" : "officials",
    place: { id: place.id, name: place.name, kind: place.kind, state: m.stateName },
    as_of: m.asOf,
    ...(said && (({ summary: _, ...v }) => v)(said)),
    ...current,
    ...(others.length && { alternatives: others }),
    sources: sources(voting),
    look_up: LOOK_UP,
  };
}
