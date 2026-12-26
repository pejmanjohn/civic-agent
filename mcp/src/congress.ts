/* Who represents a place in Congress, and how they voted. Districts are Census Bureau figures, seats and votes are
   entries, and people are joined to their votes by official number, never by name. */
import { EVE, NEXT, termDay } from "../../site/src/country/seats.ts";
import { locate, normalize, type Place } from "./lookup.ts";

const SEATS = "us/officials-congress",
  LAWS = "us/laws-congress",
  EARLIER = "us/laws-congress-before",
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
type Entry = { id: string; date: string; title: string; text: string; url: string };
/** Somebody's seat in one Congress. The votes name people by number. */
type Term = { member: string; period: string; name: string; seat: string };
type Chamber = "House" | "Senate";
/** Something people voted on in one Congress: a bill or resolution, a person for an office, or an amendment. */
type Matter = {
  kind: "bill" | "person" | "amendment";
  bill: string;
  name: string;
  period: string;
  law?: Entry;
  votes: Entry[];
};

const months = "January February March April May June July August September October November December".split(
  " ",
);
export const day = (iso: string) => `${months[+iso.slice(5, 7) - 1]} ${+iso.slice(8)}, ${iso.slice(0, 4)}`;
export const list = (items: string[]) =>
  items.length < 3 ? items.join(" and ") : items.slice(0, -1).join(", ") + " and " + items.at(-1);
/** They send a delegate, who votes on amendments and not when the House passes a bill. They have no senators. */
const DELEGATES = new Set(["dc", "pr", "gu", "vi", "as", "mp"]);
export function nth(category: string, state = "") {
  const n = Number(/\d+$/.exec(category)?.[0]);
  if (!n) return state === "dc" ? "whole district" : DELEGATES.has(state) ? "whole territory" : "whole state";
  const end = [11, 12, 13].includes(n % 100) ? "th" : (["th", "st", "nd", "rd"][n % 10] ?? "th");
  return n + end + " District";
}
const atLarge = (category: string) => !/\d+$/.test(category);
const AT_LARGE = "at large";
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
const VOTED =
  /\b(?:vote[ds]?|voting|for or against|roll call|(?:house|senate|congress) (?:ever )?pass(?:ed)?|pass(?:ed)? (?:in )?(?:the )?(?:u\.?s\.? )?(?:house|senate|congress))\b/i;
/** Words for Congress itself. Some are also places: Congress, Ohio. */
const ITSELF =
  /\b(?:(?:in|to|of|for|by) )?(?:the )?(?:u\.? ?s\.? |united states )?(?:house of representatives|congressional districts?|congress ?(?:man|men|woman|women|person|people|members?)|congress|representatives?|house(?: members?| districts?| seats?)?|reps?|senators?|senate|delegate|resident commissioner)\b/gi;

/** Is this about the U.S. Congress, and not a city council, an election or a state's own senate? */
export const aboutCongress = (query: string) =>
  !ELSEWHERE.test(query) && (SENATE.test(query) || HOUSE.test(query) || WHO.test(query));

/* What was voted on */

const IDLE =
  "a an and the of to for in on at by with from that this these those other it its us u s our we i you no not yes nay yea aye vote voted votes voting did do does how who what when where why which my their them they he she his her both all any was were is are be been has have had about against favor support supported oppose opposed back backed pass passed passing passage approve approved approving confirm confirmed confirming confirmation nominee nominees nomination nominated lately recently recent latest last newest now ago week month year session far so ever often many times much miss missed misses missing skip skipped attendance live lives living here record records show tell me please act acts bill bills law laws legislation resolution measure decision roll call or and then one";
const idle = new Set(IDLE.split(" "));
const stem = (w: string) =>
  w.length < 5
    ? w
    : w
        .replace(/ies$/, "y")
        .replace(/(ss|sh|ch|x)es$/, "$1")
        .replace(/([^s])s$/, "$1");
const terms = (text: string) => [
  ...new Set(
    normalize(text)
      .split(" ")
      .filter((w) => w && !idle.has(w) && !/^(?:19|20)\d\d$/.test(w))
      .map(stem),
  ),
];
/** "tariff" is in "tariffs", and "impeachment" and "impeaching" start alike. */
function alike(a: string, b: string) {
  if (a === b) return true;
  let n = 0;
  while (n < a.length && a[n] === b[n]) n++;
  return n >= Math.max(5, Math.min(a.length, b.length) - 2);
}
const has = (words: string[], w: string) => words.some((x) => alike(x, w));

/** A Congress starts on January 3 of an odd year. */
function periodOf(iso: string) {
  const y = +iso.slice(0, 4);
  const from = y % 2 ? (iso.slice(5) < "01-03" ? y - 2 : y) : y - 1;
  return `${from}-${String(from + 2).slice(2)}`;
}
const BILL = /\b((?:H\.R|S|H\.J\.Res|S\.J\.Res|H\.Con\.Res|S\.Con\.Res|H\.Res|S\.Res)\. \d+)\b/;
const MANNER =
  /, with more changes|,? by adopting H\.Res\. \d+|, without a vote on it| to a committee, instead of voting on it| over the President's veto| worked out by both chambers| out of committee| can't get a fast vote/g;

/** Everything we hold a vote on, newest first. */
export function matters(entries: Entry[]): Matter[] {
  const held = new Map<string, Matter>();
  for (const e of entries) {
    const said = e.title.replace(/^[\w ]+: /, "");
    const period = periodOf(e.date);
    const person = /^Confirm (.+)$/.exec(said);
    const change =
      /^(?:Adopt|Set aside|Waive a budget rule so) (the .+? amendment) to (.+?)(?: could be adopted)?, (.+)$/.exec(
        said,
      );
    if (person || change) {
      held.set(e.id, {
        kind: person ? "person" : "amendment",
        bill: change?.[2] ?? "",
        name: person?.[1] ?? `${change![1]} to ${change![2]}, ${change![3]}`,
        period,
        votes: [e],
      });
      continue;
    }
    const plain = said.replace(MANNER, "");
    const bill = BILL.exec(plain)?.[1] ?? "";
    const name = bill ? plain.slice(plain.indexOf(bill) + bill.length).replace(/^, /, "") : plain;
    const key = bill ? bill + period : e.id;
    const m: Matter = held.get(key) ?? { kind: "bill", bill, name, period, votes: [] };
    if (/^\d/.test(e.id)) Object.assign(m, { law: e, name });
    else m.votes.push(e);
    held.set(key, m);
  }
  return [...held.values()];
}

const titles = new WeakMap<Matter, string[]>();
/** The words of a matter's title, worked out once. */
function titleOf(m: Matter) {
  const held = titles.get(m) ?? terms(names(m).join(" "));
  titles.set(m, held);
  return held;
}
/** The names of a matter, apart: "GENIUS Act", and "Guiding and Establishing National Innovation for ... Act". */
const names = (m: Matter) => [
  ...new Set(
    [m.name, ...m.votes.map((v) => v.title.slice(v.title.indexOf(m.bill) + m.bill.length))].flatMap((n) =>
      n.replace(MANNER, "").split(/, (?=the |a bill |a resolution |to |making |which )/),
    ),
  ),
];
const NUMBERED =
  /\b(h\.? ?j\.? ?res|s\.? ?j\.? ?res|h\.? ?con\.? ?res|s\.? ?con\.? ?res|h\.? ?res|s\.? ?res|h\.? ?r|s)\b\.? ?(\d{1,5})\b/i;
const WRITTEN = ["H.R.", "S.", "H.J.Res.", "S.J.Res.", "H.Con.Res.", "S.Con.Res.", "H.Res.", "S.Res."];
const squeeze = (s: string) => s.toLowerCase().replace(/[^a-z0-9]/g, "");
const LATELY =
  /\b(?:lately|recently|these days|this (?:week|month|year)|(?:last|past|latest|newest|recent) (?:\w+ )?(?:votes?|weeks?|months?|days?)|miss(?:ed|es|ing)?|attendance)\b/i;
/** The words after "voted for", or the whole question when nothing comes after them. */
function subject(query: string) {
  const cut =
    /^.*\b(?:vote[ds]?|voting)\b(?: (?:yes|no|yea|nay))?(?: (?:for|against|on|to|in favor of|about))?/is.exec(
      query,
    );
  const after = cut ? query.slice(cut[0].length) : "";
  return LATELY.test(query) ? "" : terms(after).length ? after : query.replace(ITSELF, " ");
}
/** Nothing follows "voted", so the place is still among the words. */
const unsure = (query: string) => !terms(query.replace(/^.*\b(?:vote[ds]?|voting)\b/is, "")).length;

/** `titled` are the hits whose own title has the words. The others only have them in the official summary. */
type Found = {
  hits: Matter[];
  words: string[];
  how: "exact" | "topic";
  asked: string;
  titled?: Set<Matter>;
  alone?: string[];
  /** The name in the question belongs to a part of this bill. */
  part?: string;
  /** A year in the question that is before the first vote here. */
  before?: string;
};
/** What the records hold, and what the source itself says is still missing from the Senate's votes. */
type Scope = { since: string; holds: string; gap: string };
async function scopeOf(db: D1Database, all: Matter[]): Promise<Scope> {
  const { results } = await db
    .prepare("SELECT id,leaves_out FROM sources WHERE id IN (?,?)")
    .bind(LAWS, EARLIER)
    .all<{ id: string; leaves_out: string }>();
  const oldest = all.flatMap((m) => m.votes).reduce((a, v) => (v.date < a ? v.date : a), "9999-01");
  const since = `${months[+oldest.slice(5, 7) - 1]} ${oldest.slice(0, 4)}`;
  const older = results.some((r) => r.id === EARLIER);
  const gap = /^Senate votes after [^.]+\./.exec(results.find((r) => r.id === LAWS)?.leaves_out ?? "")?.[0];
  return {
    since,
    holds: `The records hold the votes in Congress that decided something, starting in ${since}${older ? ", and before January 2025 only those on passing bills" : ""}.${gap ? " Not here yet: " + gap : ""}`,
    gap: gap ? "Not here yet: " + gap : "",
  };
}
/** A year in the question that is older than every vote here. */
const tooEarly = (query: string, since: string) =>
  query
    .replace(NUMBERED, " ")
    .match(/\b(?:19|20)\d\d\b/g)
    ?.find((y) => y < since.slice(-4));
export async function find(
  all: Matter[],
  query: string,
  look: {
    summaries: (words: string[]) => Promise<Map<string, string[]>>;
    parts: (name: string[]) => Promise<Map<string, string>>;
  },
  before?: string,
): Promise<Found> {
  const years: string[] = query.match(/\b20\d\d\b/g) ?? [];
  const inYear = (ms: Matter[]) => {
    // A newer vote on the same subject is no answer to a question about 2023.
    if (before) return ms.filter((m) => names(m).some((n) => n.includes(before)));
    const those = ms.filter((m) => m.votes.some((v) => years.includes(v.date.slice(0, 4))));
    return those.length ? those : ms;
  };
  const [, kind, number] = NUMBERED.exec(query) ?? [];
  if (number) {
    const same = inYear(all.filter((m) => m.kind === "bill" && squeeze(m.bill) === squeeze(kind + number)));
    const bill = `${WRITTEN.find((k) => squeeze(k) === squeeze(kind)) ?? kind} ${number}`;
    return { hits: same.slice(0, 1), words: [bill], how: "exact", asked: bill, before };
  }
  const law = /\b1\d\d-\d{1,3}\b/.exec(query)?.[0];
  if (law) return { hits: all.filter((m) => m.law?.id === law), words: [law], how: "exact", asked: law };
  const about = subject(query);
  const words = terms(about);
  if (!words.length) return { hits: [], words, how: "topic", asked: "", before };
  // The House elects its Speaker by calling out a name, so there is no yes or no to look up.
  if (words.length === 1 && words[0] === "speaker") return { hits: [], words, how: "exact", asked: SPEAKER };
  const called = /([\p{L}\d.'’ -]+?) (act|law|bill)\b/iu.exec(about);
  if (called) {
    const name = terms(called[1]);
    const whole = all.filter((m) => m.kind === "bill" && names(m).some((n) => same(terms(n), name)));
    const part = all.filter(
      (m) =>
        name.length > 1 &&
        m.kind === "bill" &&
        names(m).some((n) => name.every((w) => terms(n).includes(w)) && name.length * 3 >= terms(n).length),
    );
    const hits = inYear(whole.length ? whole : part);
    if (hits.length)
      return {
        hits: hits.length > 1 && whole.length ? hits.slice(0, 1) : hits.slice(0, 3),
        words: name,
        how: "exact",
        asked: called[1].trim(),
      };
    const inside = name.length ? await look.parts(name) : new Map<string, string>();
    const whose = inYear(all.filter((m) => m.kind === "bill" && inside.has(m.bill + m.period)));
    if (whose.length)
      return {
        hits: whose.slice(0, 3),
        words: name,
        how: "exact",
        asked: called[1].trim() + " Act",
        part: inside.get(whose[0].bill + whose[0].period),
      };
    if (/act/i.test(called[2]))
      return { hits: [], words: name, how: "exact", asked: `${called[1].trim()} Act`, before };
  }
  const people = all.filter((m) => {
    if (m.kind !== "person") return false;
    const who = terms(m.name.split(",")[0]).filter((w) => w !== "jr" && w !== "iii" && w !== "ii");
    const more = [...who, ...terms(m.name)];
    return (
      words.includes(who.at(-1)!) &&
      words.every((w) => has(more, w) || who.some((x) => x.slice(0, 3) === w.slice(0, 3)))
    );
  });
  const told = await look.summaries(words);
  const fits = (some: string[], inTitle = false) =>
    all.filter((m) => {
      if (m.kind === "person") return false;
      const title = titleOf(m);
      const summary = m.kind === "bill" && !inTitle ? (told.get(m.bill + m.period) ?? []) : [];
      return some.every((w) => has(title, w) || has(summary, w));
    });
  let used = words;
  let topic = fits(words);
  // "troops" isn't in the resolutions on Iran. With three words or more, one may be missing. With two, never: "Ukraine aid"
  // would bring back the No Aid for Ghost Students Act.
  if (!topic.length && !people.length && words.length > 2) {
    const looser = words
      .map((w) => words.filter((x) => x !== w))
      .map((some) => ({ some, hits: fits(some) }))
      .filter((x) => x.hits.length && x.hits.length <= 20)
      .sort((a, b) => a.hits.length - b.hits.length)[0];
    if (looser) [used, topic] = [looser.some, looser.hits];
  }
  // Amendments come only when nothing bigger fits, or when somebody asks for one.
  const big = topic.filter((m) => m.kind === "bill");
  let kept = /\bamendment/i.test(query) ? topic : big.length ? big : topic;
  if (people.length && /\bconfirm|\bnomin/i.test(query)) kept = [];
  const titled = new Set(fits(used, true));
  if (kept.length > 12 && kept.some((m) => titled.has(m))) kept = kept.filter((m) => titled.has(m));
  const spoken = (some: string[]) => [
    ...new Set(
      normalize(about)
        .split(" ")
        .filter((w) => some.includes(stem(w))),
    ),
  ];
  const alone =
    kept.length || people.length
      ? []
      : words.flatMap((w) => {
          const n = fits([w]).length;
          return n && n <= 40 ? [`“${spoken([w])[0]}” alone fits ${n} vote${n === 1 ? "" : "s"}`] : [];
        });
  return {
    hits: inYear([...people, ...kept]),
    words,
    how: people.length && !kept.length ? "exact" : "topic",
    asked: spoken(used).join(" "),
    titled,
    alone,
    before,
  };
}
/** The other chamber's own measures that say nearly the same. The House's resolutions name the War Powers Resolution, and
    the Senate's say "direct the removal of United States Armed Forces from hostilities". */
function kin(all: Matter[], hits: Matter[], chamber: Chamber) {
  const told = hits.filter((h) => h.kind === "bill" && !/\bAct\b/.test(h.name)).map((h) => terms(h.name));
  return all.filter((m) => {
    if (m.kind !== "bill" || /\bAct\b/.test(m.name) || !m.votes.some((v) => chamberOf(v) === chamber))
      return false;
    const mine = terms(m.name);
    return told.some(
      (t) => mine.filter((w) => has(t, w)).length >= Math.max(6, 0.45 * Math.min(t.length, mine.length)),
    );
  });
}
const same = (a: string[], b: string[]) => a.length === b.length && a.every((w) => b.includes(w));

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

/** `over` says that these are the members of the last Congress, for the votes they cast. */
export async function members(db: D1Database, place: Place, today: string, over = false) {
  const state = place.id.split("/")[0];
  const [seats, { maps, by }, info, terms] = await Promise.all([
    entriesOf(db, SEATS, " AND place=(SELECT pk FROM places WHERE id=?)", state).then((r) => r.map(seat)),
    place.kind === "state" ? Promise.resolve({ maps: [], by: undefined }) : located(db, place),
    db
      .prepare(
        "SELECT (SELECT retrieved FROM sources WHERE id=?) as_of,(SELECT name FROM places WHERE id=?) state",
      )
      .bind(SEATS, state)
      .first<{ as_of: string; state: string }>(),
    db
      .prepare(
        "SELECT DISTINCT member,period,name,seat FROM members WHERE source IN (SELECT pk FROM sources WHERE id IN (?,?)) AND place=(SELECT pk FROM places WHERE id=?)",
      )
      .bind(LAWS, EARLIER, state)
      .all<Term>()
      .then((r) => r.results),
  ]);
  const serving = seats.filter((s) => s.since <= today && today < s.until);
  const at = (when: string) => maps.find((m) => m.from <= when && when < m.until);
  const one = seats.find((s) => s.id === `house-${state}-00`);
  const now: Part[] =
    place.kind === "state"
      ? seats
          .filter((s) => s.id.startsWith("house-"))
          .map((s) => ({
            district: s === one ? AT_LARGE : "Congressional District " + Number(s.id.slice(-2)),
            seat: s.id,
            land: 0,
            share: "",
          }))
      : (at(today)?.parts ?? (one ? [{ district: AT_LARGE, seat: one.id, land: 1, share: "100%" }] : []));
  const senators = serving.filter((s) => s.id.startsWith("senate-"));
  const everywhere = place.kind === "state";
  return {
    state,
    stateName: info!.state,
    asOf: info!.as_of,
    serving,
    senators,
    terms,
    everywhere,
    maps,
    by,
    at,
    now,
    over,
  };
}
type Members = Awaited<ReturnType<typeof members>>;
const whoSpeak = (m: Members, name: string, now = "") =>
  m.over
    ? `the people who represented ${name} in the last Congress`
    : `the people who represent ${name}${now}`;
const begun = `A new Congress began on ${day(NEXT.from)}, and the records here don't have its`;

const unmoved = (a: Part[], b: Part[]) =>
  a.length === b.length && a.every((p, i) => p.district === b[i].district && p.land === b[i].land);

/* The answers */

function describe(place: Place, m: Members, today: string) {
  const name = place.name + (place.id === m.state ? "" : ", " + m.stateName);
  const holder = (p: Part) => m.serving.find((s) => s.id === p.seat);
  const { senators } = m;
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
      split
        ? `${name} is split between ${m.now.length} U.S. House districts: ${list(m.now.map((p) => `the ${nth(p.district, m.state)} (${p.share} of its land)`))}. Land isn't people, so go by the address to be sure.`
        : !atLarge(m.now[0].district)
          ? `${name} is in one U.S. House district, the ${nth(m.now[0].district, m.state)}.`
          : DELEGATES.has(m.state)
            ? `${m.state === "dc" ? "The " : ""}${m.stateName} has one member in the U.S. House, who can't vote when it passes a bill.`
            : `All of ${m.stateName} is one U.S. House district.`,
    );
  else if (split)
    lines.push(
      `${name} is split between ${m.now.length} U.S. House districts. ${people.map((p) => `${nth(p.district, m.state)}, with ${p.share} of its land: ${p.who}`).join(". ")}. Land isn't people, so go by the address to be sure.`,
    );
  else {
    const p = people[0];
    const s = holder(p)!;
    lines.push(
      vacant(s)
        ? `${name} is in the ${nth(p.district, m.state)}, and nobody represents it in the U.S. House now. The seat has been empty since ${day(s.since)}.`
        : /District$/.test(nth(p.district, m.state))
          ? `${s.name} represents ${name} in the U.S. House, for the ${nth(p.district, m.state)}${m.state === m.stateName ? "" : " of " + m.stateName}.`
          : senators.length
            ? `${s.name} represents all of ${m.stateName} in the U.S. House.`
            : `${s.name} speaks for ${m.state === "dc" ? "the " : ""}${m.stateName} in the U.S. House, and can't vote when it passes a bill.`,
    );
  }
  if (!known && m.now.length && today >= NEXT.from) lines.push(`${begun} members yet.`);
  if (m.by)
    lines.push(
      `${place.name} has no row of its own, so this goes by its county, which is all in one district.`,
    );
  if (senators.length)
    lines.push(
      senators.length > 1
        ? `${m.stateName}'s senators are ${list(senators.map((s) => s.name))}.`
        : `${senators[0].name} is one of ${m.stateName}'s senators. ${today < NEXT.from ? "The records here don't have the other yet." : `The other seat began a new term on ${day(NEXT.from)}, and the records here don't have the name yet.`}`,
    );
  if (known)
    lines.push(
      `That is as of ${day(m.asOf)}. ${map || m.now.length ? `This Congress ends on ${day(map?.until ?? (today < NEXT.from ? NEXT.from : `${Number(NEXT.from.slice(0, 4)) + 2}-01-03`))}.` : ""}`.trim(),
    );
  if (redrawn)
    lines.push(
      next && map && unmoved(next.parts, map.parts)
        ? `${m.stateName} drew new districts for the next Congress. ${place.name} stays in ${list(next.parts.map((p) => "the " + nth(p.district, m.state)))}.`
        : `${m.stateName} drew new districts. From ${day(next!.from)}, ${place.name} is in ${next!.parts.length === 1 ? "" : `${next!.parts.length} districts: `}${list(next!.parts.map((p) => "the " + nth(p.district, m.state) + (next!.parts.length === 1 ? "" : ` (${p.share} of its land)`)))}. The November 2026 election was for those districts.`,
    );
  // Puerto Rico's commissioner serves four years.
  else if (next && known && !people.some((p) => (holder(p)?.until ?? "") > next.from))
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
      district: nth(p.district, m.state),
      ...(p.share && split && { share_of_land: p.share }),
      ...(holder(p) && person(holder(p)!)),
    })),
    senators: senators.map(person),
    ...(redrawn && {
      next_congress: {
        from: next!.from,
        house: next!.parts.map((p) => ({ district: nth(p.district, m.state), share_of_land: p.share })),
      },
    }),
  };
}

type Said = { name: string; seat?: string; share_of_land?: string; vote: string; note?: string };
type Roll = Map<string, string>;
const sat = (seat: string) => (seat === "Senate" || atLarge(seat) ? undefined : nth(seat));
const since = (s: Seat) => /since (\d{4})/.exec(s.title)?.[1] ?? s.since.slice(0, 4);

/** One vote, by whoever held the seats of this place that day, and by the people who hold them now. */
function cast(entry: Entry, roll: Roll, m: Members, chamber: Chamber): Said[] {
  const voted = m.terms.filter(
    (t) =>
      t.period === periodOf(entry.date) &&
      roll.has(t.member) &&
      (t.seat === "Senate") === (chamber === "Senate"),
  );
  const holder = (t: Term) => m.serving.find((s) => s.numbers.includes(t.member));
  const now =
    chamber === "Senate" ? m.senators : m.now.flatMap((p) => m.serving.find((s) => s.id === p.seat) ?? []);
  const away = now.filter((s) => !vacant(s) && !voted.some((t) => s.numbers.includes(t.member)));
  const theirs = (t: Term) => ({
    name: holder(t)?.name ?? t.name,
    ...(sat(t.seat) && { seat: sat(t.seat) }),
    vote: roll.get(t.member)!,
  });
  if (chamber === "Senate") {
    const waiting = [...away];
    return voted.map((t) => {
      if (holder(t)) return theirs(t);
      const next = waiting.shift();
      return {
        ...theirs(t),
        note: `Was a senator then.${next ? ` ${next.name} ${m.over ? "was one when that Congress ended" : `has been one since ${since(next)}`}.` : ""}`,
      };
    });
  }
  const seats = m.everywhere
    ? voted.map((t) => ({ district: t.seat, share: "" }))
    : (m.at(entry.date)?.parts ??
      (voted.length && voted.every((t) => atLarge(t.seat)) ? [{ district: voted[0].seat, share: "" }] : []));
  const said: Said[] = seats.flatMap((p) => {
    const land = p.share && p.share !== "100%" ? { share_of_land: p.share } : {};
    const t = voted.find((v) => v.seat === p.district);
    const id = seatId(m.state, p.district);
    const current =
      m.now.some((n) => n.seat === id) || m.everywhere ? m.serving.find((s) => s.id === id) : undefined;
    if (!t) {
      const why = !current
        ? "Nobody from this district is on the official list for this vote."
        : vacant(current)
          ? m.over
            ? `Empty from ${day(current.since)} until that Congress ended.`
            : `Empty since ${day(current.since)}.`
          : current.since > entry.date
            ? `Took office on ${day(current.since)}, after this vote. The seat was empty then.`
            : "The official list for this vote doesn't have this name.";
      return [
        {
          name: !current || vacant(current) ? "Empty seat" : current.name,
          ...(sat(p.district) && { seat: sat(p.district) }),
          ...land,
          vote: "not on the list",
          note: why,
        },
      ];
    }
    const s = holder(t);
    const elsewhere = current && voted.some((v) => current.numbers.includes(v.member));
    const note =
      s && now.includes(s)
        ? ""
        : !current || current === s || elsewhere
          ? "Held the seat then."
          : vacant(current)
            ? `Held the seat then. It ${m.over ? `was empty from ${day(current.since)} until that Congress ended` : `has been empty since ${day(current.since)}`}.`
            : `Held the seat then. ${current.name} ${current.since > "2025-01-03" ? `took office on ${day(current.since)}` : m.over ? "had it when that Congress ended" : `has been in the House since ${since(current)}`}.`;
    return [{ ...theirs(t), ...land, ...(note && { note }) }];
  });
  // Somebody who represents this place now and had another district that day.
  for (const t of voted) {
    const s = holder(t);
    if (s && now.includes(s) && !seats.some((p) => p.district === t.seat))
      said.push({ ...theirs(t), note: `Had that district then, and ${m.over ? "represented this place later" : "represents this place now"}.` });
  }
  return said;
}

const WORD: Record<string, string> = {
  yes: "voted yes",
  no: "voted no",
  present: "voted present",
  absent: "didn't vote",
};
const speak = (s: Said, whose = "") => {
  const where = [s.seat, s.share_of_land && s.share_of_land + whose].filter(Boolean).join(", ");
  return `${s.name}${where ? ` (${where})` : ""} ${WORD[s.vote] ?? "isn't on the list"}.${s.note ? ` ${s.note}` : ""}`;
};
const tally = (said: Said[]) =>
  list(
    Object.entries(WORD)
      .map(([v, word]) => [said.filter((s) => s.vote === v).length, word.replace("voted ", "")] as const)
      .filter(([n]) => n)
      .map(([n, word]) => `${n} ${word}`),
  );

/** A big state's fifty names fit in a reply for one vote. For a list of votes it gets the counts. */
const compact = <T extends { members: Said[] }>(votes: T[], full = 0) =>
  votes.map(({ members, ...v }, i) =>
    members.length > 12 && i >= full ? { ...v, counts: tally(members) } : { ...v, members },
  );

async function rollCalls(db: D1Database, votes: Entry[]) {
  const held = new Map<string, Roll>();
  if (!votes.length) return held;
  const { results } = await db
    .prepare(
      "SELECT entry,vote,members FROM votes WHERE source IN (SELECT pk FROM sources WHERE id IN (?,?)) AND entry IN (SELECT value FROM json_each(?))",
    )
    .bind(LAWS, EARLIER, JSON.stringify(votes.map((v) => v.id)))
    .all<{ entry: string; vote: string; members: string }>();
  for (const { entry, vote, members } of results) {
    const roll = held.get(entry) ?? new Map<string, string>();
    for (const member of members.split(" ")) roll.set(member, vote);
    held.set(entry, roll);
  }
  return held;
}
/** The list of matters is read without its texts. This adds them for the few that are shown. */
async function told(db: D1Database, votes: Entry[]) {
  const { results } = await db
    .prepare(
      "SELECT id,text FROM entries WHERE source IN (SELECT pk FROM sources WHERE id IN (?,?)) AND id IN (SELECT value FROM json_each(?))",
    )
    .bind(LAWS, EARLIER, JSON.stringify(votes.map((v) => v.id)))
    .all<{ id: string; text: string }>();
  const texts = new Map(results.map((r) => [r.id, r.text]));
  return (e: Entry) => ({ ...e, text: texts.get(e.id) ?? "" });
}

const chamberOf = (e: Entry): Chamber => (e.id.startsWith("house-") ? "House" : "Senate");
const wanted = (query: string): Chamber[] => {
  const senate = SENATE.test(query),
    house = HOUSE.test(query);
  return senate === house ? ["House", "Senate"] : senate ? ["Senate"] : ["House"];
};
/** What a yes vote was for, when it wasn't simply to pass it. A yes to set aside an impeachment is a vote against it. */
const DOING: [RegExp, string][] = [
  [/^Set aside/, "setting aside, and so ending, "],
  [/^Send .* to a committee/, "sending to a committee, and so ending, "],
  [/^Rule that/, "refusing a fast vote, and so ending, "],
  [/^Take .* out of committee/, "bringing out of committee "],
  [/^Start work/, "starting work on "],
  [/^End debate/, "ending debate on "],
  [/^Keep/, "keeping part of "],
  [/^Waive a budget rule/, "waiving a budget rule for "],
  [/over the President's veto/, "passing, over the President's veto, "],
];
const on = (e: Entry, m: Matter) => (DOING.find(([test]) => test.test(asked(e)))?.[1] ?? "") + everyday(m);
const everyday = (m: Matter) => {
  if (m.kind === "person") return "confirming " + m.name;
  const short = names(m)[0].replace(/^, /, "");
  const name = /\bAct\b/.test(short)
    ? "the " + short
    : /^(?:a|an|the|which) /.test(m.name)
      ? m.name.replace(/^which would cancel/, "a resolution to cancel")
      : /^[A-Z]/.test(m.name)
        ? m.name
        : "the resolution " + m.name;
  return m.kind === "amendment" ? m.name : m.bill ? `${name} (${m.bill})` : name;
};
/** "passed", "failed", "was confirmed" */
const came = (text: string) =>
  ({
    Passed: "passed",
    Failed: "failed",
    Confirmed: "was confirmed",
    Rejected: "was rejected",
    Adopted: "was adopted",
    Agreed: "was agreed to",
  })[/^\w+/.exec(text)?.[0] ?? ""] ?? "was decided";
const newest = (votes: Entry[]) =>
  [...votes].sort(
    (a, b) => b.date.localeCompare(a.date) || b.id.localeCompare(a.id, "en", { numeric: true }),
  );
const asked = (e: Entry) => e.title.replace(/^\w+: /, "");
const shown = (e: Entry) => ({
  chamber: chamberOf(e),
  date: e.date,
  question: asked(e),
  result: e.text,
  url: e.url,
});
const matter = (m: Matter) => ({
  ...(m.bill && { bill: m.bill }),
  name: m.name,
  ...(m.law && { law: "Public Law " + m.law.id, url: m.law.url }),
});
/** The part of an entry that a reader needs beside the vote: how it came out, and what kind of vote it was. */
const outcome = (e: Entry) =>
  e.text
    .replace(/ (?:\d+ did not vote|Nobody is listed as absent|\d+ voted present)\./g, "")
    .replace(/It needed two thirds\. (?=.*passed)/, "")
    .trim();
const SPEAKER = "the election of the Speaker";
const notHeld = ({ how, asked: what, alone = [], before }: Found, scope: Scope) => ({
  summary: `${
    what === SPEAKER
      ? "The House elects its Speaker by calling out a name, so there is no yes or no to show here. The vote of January 3, 2025, is roll call 2 of that year: https://clerk.house.gov/Votes/20252."
      : before
        ? `The votes here start in ${scope.since}, so they don't have a vote from ${before}. Don't give a newer vote instead.`
        : how === "exact"
          ? `No vote here is on something called “${what}”.`
          : `Nothing voted on here has “${what}” in its official title or summary. It may go by another name.${alone.length ? ` Here ${list(alone)}. Ask again with that word if it fits the question.` : " The bill's number would settle it."}`
  } ${scope.holds} Use the official lists of votes in look_up. Don't guess a vote from a party, and don't offer a bill with a similar name.`,
  not_held: true,
  votes: [],
});

function delegate(m: Members) {
  const who = m.serving.find((s) => s.id === `house-${m.state}-00` && !vacant(s));
  return `${m.state === "dc" ? "The " : ""}${m.stateName} has no vote when the House passes a bill, only on amendments, and it has no senators.${who ? ` ${who.name} ${m.over ? "spoke for it in the last Congress" : "speaks for it in the House"}.` : ""}`;
}

async function votesOn(
  db: D1Database,
  query: string,
  m: Members,
  found: Found,
  all: Matter[],
  name: string,
  scope: Scope,
) {
  const chambers = wanted(query);
  if (
    found.how === "topic" &&
    chambers.length === 1 &&
    !found.hits.some((h) => h.votes.some((v) => chamberOf(v) === chambers[0]))
  )
    found = { ...found, hits: [...found.hits, ...kin(all, found.hits, chambers[0])] };
  const mine = found.hits.map((hit) => ({
    hit,
    votes: newest(hit.votes.filter((v) => chambers.includes(chamberOf(v)))),
  }));
  const some = mine.filter((p) => p.votes.length);
  const many = some.length > 1;
  const most = many ? 10 : 6;
  const picked = (some.length ? some : mine.slice(0, 1)).sort(
    (a, b) =>
      Number(found.titled?.has(b.hit) ?? 0) - Number(found.titled?.has(a.hit) ?? 0) ||
      (b.votes[0]?.date ?? "").localeCompare(a.votes[0]?.date ?? ""),
  );
  if (!picked.length)
    return {
      ...notHeld(found, scope),
      summary: `The records here have no ${chambers.join(" or ")} vote on “${found.asked}”. ${scope.holds}`,
    };
  const kept = picked.flatMap((p) => (many ? p.votes.slice(0, chambers.length) : p.votes)).slice(0, most);
  const [text, rolls] = await Promise.all([
    told(db, [...kept, ...picked.flatMap((p) => p.hit.law ?? [])]),
    rollCalls(db, kept),
  ]);
  const votes = kept.map((e) => ({
    ...shown(text(e)),
    members: cast(e, rolls.get(e.id) ?? new Map(), m, chamberOf(e)),
  }));
  const lines: string[] = [];
  if (DELEGATES.has(m.state)) {
    lines.push(delegate(m));
    votes.forEach((v, i) => {
      const { hit } = picked.find((p) => p.votes.includes(kept[i]))!;
      lines.push(
        `${v.chamber}, ${day(v.date)}, ${on(kept[i], hit)}: ${outcome({ ...kept[i], text: v.result })}`,
      );
      v.members = [];
    });
  } else if (many) {
    const left = picked.length - new Set(kept.map((e) => picked.find((p) => p.votes.includes(e)))).size;
    const mixed =
      found.titled &&
      picked.some((p) => found.titled!.has(p.hit)) &&
      picked.some((p) => !found.titled!.has(p.hit));
    lines.push(
      `${picked.length} votes here are about “${found.asked}”. The newest first${mixed ? ", those with the words in their title before those with them in the official summary" : ""}${left ? `. ${left} more are left out` : ""}.`,
    );
    votes.forEach((v, i) => {
      const hit = picked.find((p) => p.votes.includes(kept[i]))!.hit;
      lines.push(
        `${v.chamber}, ${day(v.date)}, ${on(kept[i], hit)}: ${v.members.length > 6 ? tally(v.members) : v.members.map((s) => `${s.name} ${WORD[s.vote] ?? "isn't on the list"}`).join(", ") || "nobody on the list"}.`,
      );
    });
  } else {
    const [{ hit }] = picked;
    let silent = false;
    if (found.part)
      lines.push(`The ${found.part} is a part of ${everyday(hit)}, and nobody voted on it by itself.`);
    else if (found.how === "topic" && hit.kind !== "person")
      lines.push(`One vote here is about “${found.asked}”.`);
    for (const chamber of chambers) {
      const [last, ...earlier] = votes.filter((v) => v.chamber === chamber);
      if (!last) {
        if (hit.kind !== "bill") continue;
        silent = true;
        lines.push(
          hit.law
            ? `The ${chamber} took no recorded vote that decided ${everyday(hit)}, so nobody can look up how a member of the ${chamber} voted.`
            : noVote(chamber, hit, scope),
        );
        continue;
      }
      const people = last.members;
      lines.push(
        `${chamber} vote on ${on(kept[votes.indexOf(last)], hit)}, ${day(last.date)}: ` +
          (!people.length
            ? `none of ${whoSpeak(m, name, " now")} was in the ${chamber} that day.`
            : people.length > 6
              ? `${tally(people)}. Each one is in votes.`
              : people.map((s, i) => speak(s, i ? "" : ` of ${name}'s land`)).join(" ")),
        /^Accept/.test(last.question)
          ? `The vote was to accept ${/the \w+'s changes/.exec(last.question)?.[0] ?? "the final version"}.`
          : "",
        outcome({ ...kept[0], text: last.result }),
      );
      for (const v of earlier)
        lines.push(
          `On an earlier ${chamber} vote, ${day(v.date)}: ${v.members.length > 6 ? tally(v.members) : v.members.map((s) => `${s.name} ${WORD[s.vote] ?? "isn't on the list"}`).join(", ")}.`,
        );
    }
    if (hit.law && silent) lines.push(text(hit.law).text);
  }
  const unmapped =
    chambers.includes("House") &&
    !m.everywhere &&
    kept.some((e) => chamberOf(e) === "House" && !m.at(e.date)) &&
    !DELEGATES.has(m.state);
  if (unmapped && m.maps.length)
    lines.push(
      `The records here don't say which district this place was in before ${m.maps[0].from.slice(0, 4)}${votes.some((v) => v.members.length) ? `, so this gives the votes of ${whoSpeak(m, "it", " now")}` : ""}.`,
    );
  return {
    summary: lines.filter(Boolean).join(" "),
    ...(many
      ? { matters: picked.slice(0, most).map((p) => matter(p.hit)) }
      : { bill: matter(picked[0].hit) }),
    votes: compact(votes, many ? 0 : 1),
  };
}

/** A law says how it passed. For anything else, a vote that isn't here may only be missing. */
const noVote = (chamber: Chamber, hit: Matter, { gap }: Scope) =>
  chamber === "Senate" && gap && !hit.law
    ? `The records here have no Senate vote that decided ${everyday(hit)}. ${gap}`
    : `The ${chamber} took no recorded vote that decided ${everyday(hit)}.`;

const COUNTS = "Only votes that decided something are counted, not votes on procedure.";
/** How many of this Congress's votes somebody missed, out of those that list them. */
async function missed(db: D1Database, s: Seat) {
  const { results } = await db
    .prepare(
      `SELECT v.vote,count(*) n FROM votes v WHERE v.source=(SELECT pk FROM sources WHERE id=?) AND (${s.numbers.map(() => "instr(v.members,?)>0").join(" OR ")}) GROUP BY v.vote`,
    )
    .bind(LAWS, ...s.numbers)
    .all<{ vote: string; n: number }>();
  const n = (vote?: string) => results.filter((r) => !vote || r.vote === vote).reduce((a, r) => a + r.n, 0);
  return { name: s.name, missed: n("absent"), of: n() };
}
const attended = (a: { name: string; missed: number; of: number }) =>
  `${a.name} missed ${a.missed} of the ${a.of} votes here`;

/** The newest votes that decided something. */
const recent = (all: Matter[], chambers: Chamber[]) =>
  chambers.flatMap((c) =>
    newest(
      all
        .filter((x) => x.kind !== "amendment")
        .flatMap((x) => x.votes)
        .filter((v) => chamberOf(v) === c),
    ).slice(0, chambers.length > 1 ? 5 : 10),
  );

const MISSED = /\bmiss(?:ed|es|ing)?\b|\battendance\b|\bskip/i;
/** The newest votes that any of these people missed. */
async function absences(db: D1Database, people: Seat[], all: Matter[]) {
  const numbers = people.flatMap((s) => s.numbers).slice(0, 24);
  const { results } = await db
    .prepare(
      `SELECT entry FROM votes WHERE source=(SELECT pk FROM sources WHERE id=?) AND vote='absent' AND (${numbers.map(() => "instr(members,?)>0").join(" OR ")})`,
    )
    .bind(LAWS, ...numbers)
    .all<{ entry: string }>();
  const ids = new Set(results.map((r) => r.entry));
  return newest(all.flatMap((x) => x.votes).filter((v) => ids.has(v.id))).slice(0, 10);
}

async function lately(db: D1Database, query: string, m: Members, all: Matter[], name: string, scope: Scope) {
  const chambers = wanted(query);
  const speaks = DELEGATES.has(m.state) && m.serving.find((s) => s.id === `house-${m.state}-00`);
  if (speaks) {
    // Delegates vote on amendments, and only there.
    const changes = newest(
      all
        .filter((x) => x.kind === "amendment")
        .flatMap((x) => x.votes)
        .filter((v) => chamberOf(v) === "House"),
    ).slice(0, 10);
    const [text, rolls] = await Promise.all([told(db, changes), rollCalls(db, changes)]);
    const votes = changes.flatMap((e) => {
      const vote = speaks.numbers.map((n) => rolls.get(e.id)?.get(n)).find(Boolean);
      return vote ? [{ ...shown(text(e)), members: [{ name: speaks.name, vote }] }] : [];
    });
    return {
      summary:
        `${delegate(m)} ${votes.length ? `The newest votes on amendments: ${votes.map((v) => `${day(v.date)}, ${v.question.replace(/^(?:Adopt|Set aside) /, "").replace(/, .*/, "")}: ${WORD[v.members[0].vote].replace("voted ", "")}`).join(". ")}.` : ""}`.trim(),
      votes,
    };
  }
  const now = chambers
    .flatMap((c) =>
      c === "Senate" ? m.senators : m.now.flatMap((p) => m.serving.find((s) => s.id === p.seat) ?? []),
    )
    .filter((s) => !vacant(s));
  if (!now.length) {
    const empty = m.now.flatMap((p) => m.serving.find((s) => s.id === p.seat && vacant(s)) ?? [])[0];
    return {
      summary: empty
        ? m.over
          ? `The seat for ${name} in the U.S. House was empty from ${day(empty.since)} until the last Congress ended, so nobody voted for it then.`
          : `Nobody represents ${name} in the U.S. House now, so nobody has voted for it lately. The seat has been empty since ${day(empty.since)}.`
        : `The records here don't have the people who represent ${name} now, so they can't say how they voted.`,
      votes: [],
    };
  }
  const missing = MISSED.test(query);
  const kept = missing ? await absences(db, now, all) : recent(all, chambers);
  const [text, rolls, away] = await Promise.all([
    told(db, kept),
    rollCalls(db, kept),
    m.everywhere && now.length > 4 ? [] : Promise.all(now.slice(0, 12).map((s) => missed(db, s))),
  ]);
  const votes = kept.map((e) => ({
    ...shown(text(e)),
    members: cast(e, rolls.get(e.id) ?? new Map(), m, chamberOf(e)),
  }));
  const byEntry = new Map(all.flatMap((x) => x.votes.map((v) => [v.id, x] as const)));
  const counted = away.length ? `Since January 2025, ${list(away.map(attended))}. ${COUNTS}` : "";
  return {
    summary: [
      missing ? counted : "",
      missing
        ? kept.length
          ? "The newest ones they missed:"
          : ""
        : `The newest votes here that decided something, with those of ${whoSpeak(m, name)}.`,
      ...votes.map(
        (v, i) =>
          `${day(v.date)}, ${v.chamber}, ${on(kept[i], byEntry.get(kept[i].id)!)}: ${v.members.length > 6 ? tally(v.members) : v.members.map((s) => `${s.name} ${WORD[s.vote]?.replace("voted ", "") ?? "not on the list"}`).join(", ")}. It ${came(v.result)}.`,
      ),
      missing ? "" : counted,
      chambers.includes("Senate") ? scope.gap : "",
    ]
      .filter(Boolean)
      .join(" "),
    votes: compact(votes),
    ...(away.length && { missed: away, missed_counts: COUNTS }),
  };
}

/** How one person voted, in either chamber, by their official numbers. */
async function votesOf(db: D1Database, s: Seat, found: Found, all: Matter[], missing: boolean, scope: Scope) {
  const about = found.hits.length > 0;
  if (!about && (found.words.length || found.before)) return notHeld(found, scope);
  const pool = about
    ? newest(found.hits.flatMap((h) => h.votes)).slice(0, 40)
    : missing
      ? await absences(db, [s], all)
      : recent(all, [s.id.startsWith("house-") ? "House" : "Senate"]);
  const [rolls, text, away] = await Promise.all([
    rollCalls(db, pool),
    told(db, pool),
    about ? undefined : missed(db, s),
  ]);
  const byEntry = new Map(all.flatMap((x) => x.votes.map((v) => [v.id, x] as const)));
  const votes = pool
    .flatMap((e) => {
      const vote = s.numbers.map((n) => rolls.get(e.id)?.get(n)).find(Boolean);
      return vote ? [{ ...shown(text(e)), vote, on: on(e, byEntry.get(e.id)!) }] : [];
    })
    .slice(0, 10);
  const first = found.hits[0];
  if (!votes.length && away)
    return { summary: `Since January 2025, ${attended(away)}. ${COUNTS}`, votes: [], missed: away };
  if (!votes.length)
    return {
      summary: first?.votes.length
        ? `${s.name} isn't on the official list of any recorded vote on ${everyday(first)}. This term in the ${s.id.startsWith("house-") ? "House" : "Senate"} began on ${day(s.since)}.`
        : `Nobody's vote on ${first ? everyday(first) : "that"} was recorded.`,
      votes: [],
    };
  const lines = votes.map(
    (v, i) =>
      `${i && about && found.hits.length === 1 ? "On an earlier vote" : s.name} ${i && about && found.hits.length === 1 ? `in the ${v.chamber}, ${day(v.date)}: ${WORD[v.vote]}` : `${WORD[v.vote]} on ${v.on} in the ${v.chamber} on ${day(v.date)}`}.`,
  );
  if (about && found.hits.length === 1) lines.splice(1, 0, outcome({ ...pool[0], text: votes[0].result }));
  if (away) lines[missing ? "unshift" : "push"](`Since January 2025, ${attended(away)}. ${COUNTS}`);
  if (away && scope.gap && s.id.startsWith("senate-")) lines.push(scope.gap);
  return { summary: lines.join(" "), votes: votes.map(({ on, ...v }) => v), ...(away && { missed: away }) };
}

/** When no place is named: how it came out, and who was on the smaller side when that is a short list. */
async function results(db: D1Database, found: Found, query: string, scope: Scope) {
  const one: Chamber[] = [
    ...(/\bsenat/i.test(query) ? ["Senate" as const] : []),
    ...(/\bhouse\b|\brepresentatives?\b/i.test(query) ? ["House" as const] : []),
  ];
  const silent = one.length === 1 && !found.hits.some((h) => h.votes.some((v) => chamberOf(v) === one[0]));
  const kept = newest(found.hits.flatMap((h) => h.votes)).slice(0, 8);
  const laws = found.hits.length === 1 && found.hits[0].law ? [found.hits[0].law] : [];
  const [text, rolls, people] = await Promise.all([
    told(db, [...kept, ...laws]),
    rollCalls(db, kept),
    db
      .prepare(
        "SELECT DISTINCT m.member,m.period,m.name,p.id place FROM members m JOIN places p ON p.pk=m.place WHERE m.source IN (SELECT pk FROM sources WHERE id IN (?,?))",
      )
      .bind(LAWS, EARLIER)
      .all<{ member: string; period: string; name: string; place: string }>()
      .then(
        (r) => new Map(r.results.map((p) => [p.member + p.period, `${p.name} (${p.place.toUpperCase()})`])),
      ),
  ]);
  const byEntry = new Map(found.hits.flatMap((x) => x.votes.map((v) => [v.id, x] as const)));
  const votes = kept.map((e) => {
    const roll = [...(rolls.get(e.id) ?? [])];
    const side = (vote: string) =>
      roll.filter(([, v]) => v === vote).map(([n]) => people.get(n + periodOf(e.date)) ?? n);
    const few = (["yes", "no"] as const).filter((v) => side(v).length && side(v).length <= 25);
    return { ...shown(text(e)), ...Object.fromEntries(few.map((v) => [`voted_${v}`, side(v)])) };
  });
  return {
    summary: [
      silent ? noVote(one[0], found.hits[0], scope) : "",
      ...votes.map((v, i) => {
        const sides = v as { voted_yes?: string[]; voted_no?: string[] };
        const small = (["yes", "no"] as const).flatMap((w) =>
          (sides[`voted_${w}`]?.length ?? 99) <= 6 ? [` Voting ${w}: ${list(sides[`voted_${w}`]!)}.`] : [],
        );
        return `${v.chamber}, ${day(v.date)}, ${on(kept[i], byEntry.get(kept[i].id)!)}: ${outcome({ ...kept[i], text: v.result })}${small.join("")}`;
      }),
      ...laws.map((l) => text(l).text),
      "Name a place to see how its members of Congress voted.",
    ]
      .filter(Boolean)
      .join(" "),
    ...(found.hits.length === 1 && { bill: matter(found.hits[0]) }),
    votes,
  };
}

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
  today = termDay(),
) {
  if (!["city", "town", "county", "school", "state"].includes(place.kind)) return;
  const m = await members(db, place, today);
  return { as_of: m.asOf, ...describe(place, m, today), look_up: LOOK_UP };
}

/** The whole answer, or nothing when the question isn't about Congress. */
export async function congress(db: D1Database, query: string, today = termDay()) {
  const voting = VOTED.test(query) && !ELSEWHERE.test(query);
  const about = aboutCongress(query);
  if (!voting && !about) return;
  const everybody =
    /\bwho\b.*\bvote[ds]?\b|\b(?:did|has|have) (?:the |congress)/i.test(query) && !/\bmy\b/i.test(query);
  const all = voting
    ? matters(
        (
          await db
            .prepare(
              "SELECT id,date,title,url FROM entries WHERE source IN (SELECT pk FROM sources WHERE id IN (?,?)) ORDER BY date DESC,id DESC",
            )
            .bind(LAWS, EARLIER)
            .all<Entry>()
        ).results,
      )
    : [];
  const summaries = async (words: string[]) => {
    const { results } = await db
      .prepare(
        `SELECT bill,period,words FROM words WHERE ${words.map(() => "instr(' '||words,?)>0").join(" OR ")}`,
      )
      .bind(...words.map((w) => " " + w.slice(0, 7)))
      .all<{ bill: string; period: string; words: string }>();
    return new Map(results.map((r) => [r.bill + r.period, r.words.split(" ")]));
  };
  /** Acts with this name that stand inside a bigger bill. */
  const parts = async (name: string[]) => {
    const longest = [...name].sort((a, b) => b.length - a.length)[0];
    const { results } = await db
      .prepare("SELECT bill,period,parts FROM words WHERE instr(lower(parts),?)>0")
      .bind(longest)
      .all<{ bill: string; period: string; parts: string }>();
    return new Map(
      results.flatMap((r) => {
        const part = r.parts.split("; ").find((x) => same(terms(x), name));
        return part ? [[r.bill + r.period, part] as const] : [];
      }),
    );
  };
  const scope = await scopeOf(db, all);
  const before = tooEarly(query, scope.since);
  const look = (q: string) => find(all, q, { summaries, parts }, before);
  const nothing: Found = {
    hits: [],
    words: [],
    how: "topic",
    asked: "",
    before,
  };
  let found = unsure(query) && !NUMBERED.test(query) ? nothing : await look(query);
  // "on the debt ceiling in Burlington, Vermont": the place isn't part of what they voted on.
  if (voting && !found.hits.length && found.how === "topic" && found.words.length) {
    const cut = query.replace(/ (?:in|for|from|of) (?!.*\b(?:in|for|from|of) )[^?]*\??$/i, "");
    const shorter = unsure(cut) ? nothing : await look(cut);
    if (shorter.hits.length) found = shorter;
  }
  // Somebody's votes stay theirs after the term. Whether they still hold a seat is said with them.
  const seats = (await entriesOf(db, SEATS)).map(seat).filter((s) => s.since <= today);
  if (
    !about &&
    !/\bon (?:the )?(?:[\w'’-]+ ){1,6}act\b/i.test(query) &&
    !(found.hits.length && (found.how === "exact" || everybody)) &&
    !named(seats, query).length
  )
    return;
  // "Laken Riley Act" holds the name of a county, and Iran is a town in Texas.
  let rest = found.words.reduce(
    (q, w) => (found.hits.length ? q.replace(new RegExp(`\\b${w}\\w*`, "gi"), " ") : q),
    query.replace(NUMBERED, " "),
  );
  const people = named(seats, rest);
  if (people.length && people.length < 5 && voting) {
    const unnamed = people.reduce(
      (q, s) => s.name.split(" ").reduce((x, w) => x.replace(new RegExp(`\\b${w}\\b`, "gi"), " "), q),
      query,
    );
    const theirs = found.hits.length || (unsure(query) && LATELY.test(query)) ? found : await look(unnamed);
    if (!theirs.hits.length && theirs.words.length)
      return { ...notHeld(theirs, scope), record: "laws", look_up: LOOK_UP };
    const answers = await Promise.all(
      people.map(async (s) => {
        const said = await votesOf(db, s, theirs, all, MISSED.test(query), scope);
        if (today < s.until) return said;
        const summary = `${said.summary} That term ended on ${day(s.until)}. The records here don't say who holds the seat now.`;
        return { ...said, summary, term_ended: s.until };
      }),
    );
    const state = (s: Seat) => s.id.split("-")[1];
    return {
      summary: answers
        .map((a, i) => (people[1] ? `${state(people[i]).toUpperCase()}: ` : "") + a.summary)
        .join(" "),
      record: "laws",
      answers: answers.map(({ summary, ...a }, i) => ({
        member: {
          name: people[i].name,
          about: today < people[i].until ? people[i].title : `Until ${day(people[i].until)}: ${people[i].title}`,
          state: state(people[i]),
          url: people[i].url,
        },
        ...a,
      })),
      sources: sources(true),
      look_up: LOOK_UP,
    };
  }
  rest =
    rest
      .replace(/['’]s\b/g, "")
      .replace(ITSELF, " ")
      .replace(VOTED, " ")
      .replace(/\b(?:lately|recently|last|week|month|year|20\d\d)\b/gi, " ")
      .replace(/\s+/g, " ")
      .trim() || query;
  let spot = await locate(db, rest);
  // "Delawares senators"
  if (!spot.places.length) spot = await locate(db, rest.replace(/\b(\w{4,})s\b/g, "$1"));
  const { places, missing, correction } = spot;
  const [place, ...others] = places;
  if (voting && !found.hits.length && !LATELY.test(query) && place && place.id !== "us") {
    const words = [place.name, ...normalize(place.id.replaceAll("/", " ")).split(" ")];
    const state = await db
      .prepare("SELECT name FROM places WHERE id=?")
      .bind(place.id.split("/")[0])
      .first<{ name: string }>();
    const bare = [...words, ...(state?.name.split(" ") ?? [])]
      .flatMap((w) => w.split(" "))
      .reduce((q, w) => q.replace(new RegExp(`\\b${w}(?:'?s)?\\b`, "gi"), " "), query);
    found = await look(bare);
  }
  if (!place || place.id === "us" || correction) {
    if (voting && found.hits.length && (everybody || !place || place.id === "us"))
      return {
        ...(await results(db, found, query, scope)),
        record: "laws",
        sources: sources(true),
        look_up: LOOK_UP,
      };
    if (voting && found.words.length && !found.hits.length && !missing && !place)
      return { ...notHeld(found, scope), look_up: LOOK_UP };
  }
  if (!place || place.id === "us") {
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
  const current = await members(db, place, today);
  const who = describe(place, current, today);
  // The votes here are those of the last Congress until newer ones come, and so are the people who cast them.
  const over = voting && today >= NEXT.from && !all.some((x) => x.votes.some((v) => v.date >= NEXT.from));
  const m = over ? await members(db, place, EVE, true) : current;
  const said = !voting
    ? undefined
    : found.hits.length
      ? await votesOn(db, query, m, found, all, place.name, scope)
      : found.words.length || found.before
        ? notHeld(found, scope)
        : await lately(db, query, m, all, place.name, scope);
  const { summary, ...rest_of } = who;
  // A big state has fifty people in the House, and their votes are the answer here.
  const now = said && m.everywhere ? {} : rest_of;
  const assumed =
    far.length && place.kind !== "state"
      ? `This is ${place.name}, ${m.stateName}. Say if you mean another ${place.name}. `
      : "";
  const split = m.now.length > 1 && !m.everywhere && wanted(query).includes("House");
  return {
    summary:
      assumed +
      (said
        ? `${said.summary}${split ? ` ${place.name} ${over ? "was" : "is"} split between ${m.now.length} House districts. Land isn't people, so go by the address to be sure.` : ""} ${over ? `${begun} members or votes yet.` : `Seats are as of ${day(m.asOf)}.`}`
        : summary),
    record: said ? "laws" : "officials",
    place: { id: place.id, name: place.name, kind: place.kind, state: m.stateName },
    as_of: m.asOf,
    ...(said && (({ summary: _, ...v }) => v)(said)),
    ...now,
    ...(over && { last_congress: true }),
    ...(others.length && { alternatives: others }),
    sources: sources(voting),
    look_up: LOOK_UP,
  };
}
