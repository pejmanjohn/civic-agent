/* Who sits on a council, what it decided and what comes next. A program reads this from the city's own meeting system
   every day. Members are joined to their votes by number, and a decision is told in the words of its own text. */
import { byTermEnd, termDate, termOver, termWhen } from "../../site/src/country/council-words.ts";
import type { Databases } from "./data.ts";
import { locate, normalize, weak, type Place } from "./lookup.ts";

type Row = {
  id: string;
  record: "officials" | "meetings" | "laws";
  date: string;
  until: string;
  title: string;
  text: string;
  status: "planned" | "done" | "cancelled";
  url: string;
  location: string;
  source_id: string;
};
type Source = {
  id: string;
  title: string;
  publisher: string;
  url: string;
  retrieved_at: string;
  covers: string;
};
type Side = "yes" | "no" | "abstained" | "recused" | "absent";
type Ballot = { entry: string; member: string; name: string; seat: string; vote: Side };
type Person = { number: string; name: string; seat: string; since: string; until: string; now: boolean };
type Decision = Row & { yes?: number; no?: number; named: Record<Side, string[]>; meeting: string };
type Days = { from: string; until: string };
type Held = Awaited<ReturnType<typeof load>>;

/** What the prepared answer is made of. `summary` is ready to read as it is, and `question` is never the person's own words. */
export type CouncilAnswer = {
  question: string;
  summary: string;
  record: Row["record"];
  place: { id: string; name: string; kind: string; state?: string };
  as_of: string;
  link: string;
  source: { id: string; publisher: string; url: string };
  clarify?: string;
  /** The id of the place, when others have the same name and nobody said which. */
  assumed?: string;
  /** "Fresno's council", as every sentence here says it. */
  group: string;
  /** Which of its three records we hold, by the addresses of their answers. */
  has: ("council" | "minutes" | "decisions")[];
  /** The one member it is about, and their id. */
  person?: string;
  member?: string;
  /** It is about one vote. Without it, the first of several. */
  /** The council has this many, and the city's own list names fewer people. */
  seats?: number;
  exact?: true;
  /** We read only its agendas and no calendar, so we know no day without one, and nobody can say which meeting is next. */
  by_agendas?: true;
  /** It is about what a council did, though only its meetings are here. */
  happened?: true;
  /** We hold this council, and nothing like what was asked. */
  none?: true;
  members?: { name: string; seat: string; term_ends?: string; over?: true }[];
  /** How many terms on the list have ended since, and the last day of the newest of them. */
  ended?: { terms: number; last: string };
  meetings?: {
    id: string;
    date: string;
    body: string;
    status: string;
    about: string;
    url: string;
    time?: string;
    room?: string;
    agenda?: "out" | "not yet";
    items?: number;
  }[];
  decisions?: {
    id: string;
    what: string;
    yes?: number;
    no?: number;
    /** What a yes was for, when it wasn't for the thing itself. */
    motion?: string;
    sides: Record<Side, string[]>;
    date: string;
    title: string;
    status: string;
    result: string;
    url: string;
    votes?: Record<string, string>;
  }[];
};

/** As much as a person reads. Everything else is in the lists beside it. */
const LONGEST = 1200;

const STATES = Object.fromEntries(
  `al Alabama Chicago|ak Alaska Anchorage|az Arizona Phoenix|ar Arkansas Chicago|ca California Los_Angeles|co Colorado Denver|ct Connecticut New_York|de Delaware New_York|dc District of Columbia New_York|fl Florida New_York|ga Georgia New_York|gu Guam Guam|hi Hawaii Honolulu|id Idaho Boise|il Illinois Chicago|in Indiana New_York|ia Iowa Chicago|ks Kansas Chicago|ky Kentucky New_York|la Louisiana Chicago|me Maine New_York|md Maryland New_York|ma Massachusetts New_York|mi Michigan New_York|mn Minnesota Chicago|ms Mississippi Chicago|mo Missouri Chicago|mt Montana Denver|ne Nebraska Chicago|nv Nevada Los_Angeles|nh New Hampshire New_York|nj New Jersey New_York|nm New Mexico Denver|ny New York New_York|nc North Carolina New_York|nd North Dakota Chicago|oh Ohio New_York|ok Oklahoma Chicago|or Oregon Los_Angeles|pa Pennsylvania New_York|pr Puerto Rico Puerto_Rico|ri Rhode Island New_York|sc South Carolina New_York|sd South Dakota Chicago|tn Tennessee Chicago|tx Texas Chicago|ut Utah Denver|vt Vermont New_York|va Virginia New_York|wa Washington Los_Angeles|wv West Virginia New_York|wi Wisconsin Chicago|wy Wyoming Denver`
    .split("|")
    .map((line) => [
      line.slice(0, 2),
      {
        name: line.slice(3, line.lastIndexOf(" ")),
        zone: { Honolulu: "Pacific/", Guam: "Pacific/" }[line.split(" ").at(-1)!] ?? "America/",
        city: line.split(" ").at(-1)!,
      },
    ]),
);
const stateOf = (id: string) => STATES[id.slice(0, 2)];

/* Days */

/** The day it is there, by the clock most of its state goes by. In the evening it is already tomorrow in UTC. */
export function dayIn(place: string, at = new Date()) {
  const state = stateOf(place);
  return at.toLocaleDateString("en-CA", { timeZone: state ? state.zone + state.city : "America/Chicago" });
}
const MONTHS = "January February March April May June July August September October November December".split(
  " ",
);
const WEEK = "Sunday Monday Tuesday Wednesday Thursday Friday Saturday".split(" ");
const at = (day: string) => Date.parse(day + "T00:00:00Z");
const plus = (day: string, n: number) => new Date(at(day) + n * 864e5).toISOString().slice(0, 10);
const weekday = (day: string) => new Date(at(day)).getUTCDay();
const lastOf = (month: string) =>
  new Date(Date.UTC(+month.slice(0, 4), +month.slice(5, 7), 0)).toISOString().slice(0, 10);
const far = (day: string, today: string) =>
  day.slice(0, 4) !== today.slice(0, 4) && Math.abs(at(day) - at(today)) > 90 * 864e5;
/** "Tuesday, January 6". The year is there only when somebody could take it for another one. */
const told = (day: string, today: string, named = true) =>
  `${named ? WEEK[weekday(day)] + ", " : ""}${MONTHS[+day.slice(5, 7) - 1]} ${+day.slice(8)}${far(day, today) ? ", " + day.slice(0, 4) : ""}`;
const full = (day: string) => told(day, day, false) + ", " + day.slice(0, 4);
function between({ from, until }: Days, today: string) {
  if (from === until)
    return from === today
      ? "today, " + told(from, today)
      : from === plus(today, 1)
        ? "tomorrow, " + told(from, today)
        : "on " + told(from, today);
  if (from.slice(8) === "01" && until === lastOf(from)) {
    const year = from.slice(0, 4);
    return `in ${MONTHS[+from.slice(5, 7) - 1]}${year === today.slice(0, 4) ? "" : " " + year}`;
  }
  return `from ${told(from, today, false)} to ${from.slice(0, 7) === until.slice(0, 7) ? +until.slice(8) : told(until, today, false)}`;
}

const MONTH = "jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec";
const COUNTED: Record<string, number> = { a: 1, one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, ten: 10 };
/** The days a question names, counted from today, and the question without them. */
function daysIn(query: string, today: string, past: boolean | undefined): { days?: Days; rest: string } {
  const monday = plus(today, -((weekday(today) + 6) % 7));
  const month = (n: number) =>
    new Date(Date.UTC(+today.slice(0, 4), +today.slice(5, 7) - 1 + n, 1)).toISOString().slice(0, 10);
  const one = (day: string): Days => ({ from: day, until: day });
  const nearest = (monthDay: string, year?: string) => {
    const here = (year ?? today.slice(0, 4)) + "-" + monthDay;
    if (year) return here;
    // "Minutes, December 15" is about the nearest one when nothing says if it is over.
    const other = +today.slice(0, 4) + (here > today ? -1 : 1) + "-" + monthDay;
    if (past === undefined)
      return Math.abs(at(here) - at(today)) <= Math.abs(at(other) - at(today)) ? here : other;
    return here === today || past === here < today ? here : other;
  };
  const pad = (n: string) => n.padStart(2, "0");
  const number = (name: string) => pad(String(MONTH.split("|").indexOf(name.slice(0, 3).toLowerCase()) + 1));
  const rules: [RegExp, (m: RegExpExecArray) => Days | undefined][] = [
    [/\b(20\d\d)-(\d\d)-(\d\d)\b/, (m) => one(m[0])],
    [
      /\b(\d{1,2})\/(\d{1,2})(?:\/(?:20)?(\d\d))?\b/,
      (m) => one(nearest(`${pad(m[1])}-${pad(m[2])}`, m[3] && "20" + m[3])),
    ],
    [
      new RegExp(`\\b(${MONTH})[a-z]*\\.? (\\d{1,2})(?:st|nd|rd|th)?\\b(?:,? (20\\d\\d))?`, "i"),
      (m) => one(nearest(`${number(m[1])}-${pad(m[2])}`, m[3])),
    ],
    [
      new RegExp(
        `\\b(?:in|during|for|since) (?:last |this |next )?(${MONTH})(?:uary|ruary|ch|il|e|y|ust|t|tember|ober|ember)?\\b(?:,? (20\\d\\d))?`,
        "i",
      ),
      (m) => {
        const from = nearest(number(m[1]) + "-01", m[2]);
        return { from, until: /^since/i.test(m[0]) ? today : lastOf(from) };
      },
    ],
    [/\b(?:today|tonight|this (?:morning|afternoon|evening))\b/i, () => one(today)],
    [/\b(?:yesterday|last night)\b/i, () => one(plus(today, -1))],
    [/\btomorrow\b/i, () => one(plus(today, 1))],
    [
      /\b(?:(?:in|over|during|for) )?(?:the )?(?:last|past|previous|next) (\d+|a|one|two|three|four|five|six|ten|few|couple(?: of)?) (day|week|month)s?\b/i,
      (m) => {
        const n =
          (Number(m[1]) || COUNTED[m[1].toLowerCase()] || 3) *
          { day: 1, week: 7, month: 30 }[m[2].toLowerCase()]!;
        return / ?next /i.test(m[0])
          ? { from: today, until: plus(today, n) }
          : { from: plus(today, -n), until: today };
      },
    ],
    [
      /\b(?:in|over|during) the (?:last|past) week\b|\bpast week\b/i,
      () => ({ from: plus(today, -7), until: today }),
    ],
    [/\b(?:last|previous) week\b/i, () => ({ from: plus(monday, -7), until: plus(monday, -1) })],
    [/\bnext week\b/i, () => ({ from: plus(monday, 7), until: plus(monday, 13) })],
    [
      /\bthis (?:coming )?week(?:end)?\b/i,
      // On a Sunday, whoever asks about what is coming this week means the days ahead.
      () => ({ from: monday, until: plus(monday, !past && weekday(today) === 0 ? 13 : 6) }),
    ],
    [/\b(?:last|previous|past) month\b/i, () => ({ from: month(-1), until: plus(month(0), -1) })],
    [/\bthis month\b/i, () => ({ from: month(0), until: plus(month(1), -1) })],
    [/\bnext month\b/i, () => ({ from: month(1), until: plus(month(2), -1) })],
    [/\b(?:this year|so far this year)\b/i, () => ({ from: today.slice(0, 4) + "-01-01", until: today })],
    [
      /\b(?:last year|(?:in|during) (20\d\d))\b/i,
      (m) => {
        const year = m[1] ?? String(+today.slice(0, 4) - 1);
        return { from: year + "-01-01", until: year + "-12-31" };
      },
    ],
    [
      new RegExp(`\\b(?:(on|last|next|this|coming|past) )*(${WEEK.join("|")})(?: night)?\\b`, "i"),
      (m) => {
        const day = WEEK.findIndex((w) => w.toLowerCase() === m[2].toLowerCase());
        const back = /\b(?:last|past)\b/i.test(m[0]) || (past && !/\b(?:next|coming)\b/i.test(m[0]));
        const ahead = (day - weekday(today) + 7) % 7;
        if (back) return one(plus(today, ahead - 7));
        return one(plus(today, ahead || (/\bnext\b/i.test(m[0]) ? 7 : 0)));
      },
    ],
  ];
  for (const [pattern, days] of rules) {
    const m = pattern.exec(query);
    const found = m && days(m);
    if (m && found && Number.isFinite(at(found.from))) return { days: found, rest: query.replace(m[0], " ") };
  }
  return { rest: query };
}

/* What a question is about */

const BODY =
  /\b(?:council\w*|alder\w*|select ?boards?|select(?:man|men|woman|women|person)|supervisors?|commissioners?|(?:county|town|village)(?:['’]s)? board|(?:county|city|town)(?:['’]s)? commission|board of (?:supervisors|commissioners|aldermen|selectmen|trustees))\b/i;
const MEETS =
  /\bagendas?\b|\b(?:public|city|town|village|county|next|last|board|commission|committee|authority) meetings?\b|\bmeetings? (?:in|today|tonight|tomorrow|next|this|on|of)\b|\b(?:commission|committee|board|authority) (?:next )?meets?\b/i;
const MAYOR = /\b(?:vice |deputy )?mayor\b/i;
const VOTED =
  /\b(?:put off|postpon\w*|delay\w*|vote[ds]?|voting|roll call|split|decid\w+|decisions?|pass(?:ed|es)?|approv\w+|reject\w*|adopt(?:ed|s)?|oppos\w+|against|turn(?:ed)? down|overr[iou]d\w+|veto\w*|abstain\w*|recus\w+|absent|ban(?:ned)?|den(?:y|ied)|fail(?:ed)?|kill(?:ed)?|tie[ds]?)\b/i;
const PAST =
  /\b(?:did|was|were|voted|passed|approved|decided|rejected|adopted|happened|last|yesterday|ago|recent\w*|latest|has|have)\b/i;
const COMING =
  /\b(?:agendas?|upcoming|coming up|next|tonight|tomorrow|will|going to|schedule\w*|when (?:is|are|does|do|will)|what time|where (?:is|are|does|do)|meets?|meetings?)\b/i;
const TERM = /\bterms? (?:ends?|expires?|limits?|(?:is |are )?up|over)\b/i;
const SITS =
  /\bwho(?:'s|’s)? (?:is|are|sits?|serves?|represents?|runs?|else)\b|\bwho(?:'s|’s) (?:on|my|the|our)\b|\b(?:members|roster|names)\b|\bhow many (?:people|members|seats|council\w*|alder\w*|commissioners|supervisors)\b|\brepresents? (?:me|us|my|ward|district)\b|\bmy (?:council ?\w+|alder\w*|commissioner|supervisor|representative)\b/i;
/** Other questions that hold the same words: who wins an election, who runs the schools, and what somebody is paid. */
const ELSEWHERE =
  /\bcongress\w*|\bsenat(?:e|ors?)\b|\bu\.? ?s\.? house\b|\bschool (?:board|district)|\bboard of education|\bstudent council|\bneighborhood council/i;
const OTHERS =
  /\belections?\b|\belected\b|\bballots?\b|\bcandidates?\b|\brunning for\b|\bturnout\b|\bvoters?\b|\bregistered\b|\bstate (?:senat|rep|house|legis|assembl)|\blegislat(?:ure|ors?)\b|\bgovernor|\bpresidential\b|\bsalar|\bpaid\b|\bhow much (?:do|does|did|is|are)\b/i;
/** Says who voted, so a council can have voted on an election, on a salary or on what to ask the legislature for. */
const CAST = /\b(?:alder\w*|council\w*|commissioners?|supervisors?|mayor)\b.*\bvot(?:e|ed)\b/i;
const another = (query: string) => ELSEWHERE.test(query) || (OTHERS.test(query) && !CAST.test(query));
/** "Who represents district 3 in Milwaukee?" In a city that is a seat on its council, when somebody there has it. */
export const bySeat = (query: string) =>
  /\bwho (?:represents?|is)\b/i.test(query) &&
  /\b(?:district|ward) \d+\b|\b\d+(?:st|nd|rd|th) (?:district|ward)\b/i.test(query) &&
  !another(query);
/** Questions that are about a council only when they name somebody who sits on one, or something it decided. */
const maybe = (query: string) =>
  bySeat(query) ||
  (VOTED.test(query) && PAST.test(query)) ||
  TERM.test(query) ||
  /\bwho(?: is|['’]s) (?!(?:the|on|in|my|our)\b)/i.test(query);
/** Council Bluffs is a city. */
const TOWNS = /\bcouncil (?:bluffs|grove|hill|, idaho)\b/gi;

const clear = (query: string) => query.replace(TOWNS, " ");
/** Says itself that it is about a council or a meeting. */
const plainly = (query: string) =>
  /\bwho (?:all )?voted (?:no|against)\b/i.test(query) ||
  BODY.test(clear(query)) ||
  MEETS.test(clear(query)) ||
  MAYOR.test(query);

const OVER = /\b(?:did|was|were|voted|passed|approved|decided|rejected|adopted|happened|ago|minutes)\b/i;
const tense = (query: string) => (OVER.test(query) ? true : COMING.test(query) ? false : undefined);

/** The record that would answer a question about a council, or nothing when the question isn't about one. */
export function councilRecord(query: string, today = dayIn("")): Row["record"] | undefined {
  if (another(query) || TURNOUT.test(query) || !plainly(query)) return;
  const about = aim(clear(query), daysIn(query, today, tense(query)).days, today);
  // "Can the mayor change zoning alone?" isn't about who the mayor is.
  if (about === "all" || (about === "people" && !SITS.test(query) && !TERM.test(query))) return;
  return about === "coming" ? "meetings" : about === "people" ? "officials" : "laws";
}

/** "What share of people voted in Cook County?" is about everybody, and not about its board. */
const TURNOUT =
  /\b(?:turnout|(?:share|percent(?:age)?|how many|how much|number|most|what part) (?:of )?(?:the )?(?:people|voters|adults|citizens|residents|folks|us|registered)\b.*\bvot(?:e|ed|es|ing))\b/i;
type Aim = "people" | "coming" | "votes" | "all";
function aim(query: string, days: Days | undefined, today: string): Aim {
  const ahead = days && days.until >= today && days.from >= plus(today, -6);
  if ((SITS.test(query) || TERM.test(query)) && !/\bvot(?:e|ed|es|ing)\b|\bagendas?\b/i.test(query))
    return "people";
  if (VOTED.test(query) && PAST.test(query) && !(ahead && /\b(?:will|going to|agenda|coming)\b/i.test(query)))
    return "votes";
  if (days && days.until < today) return "votes";
  if (/\blast (?:met|meet\w*)\b|\bminutes\b(?! (?:from|away))/i.test(query)) return "votes";
  if (days && days.from > today) return "coming";
  if ((OVER.test(query) || /\blast\b/i.test(query)) && !/\bnext\b/i.test(query)) return "votes";
  if (COMING.test(query)) return "coming";
  if (MAYOR.test(query)) return "people";
  if (VOTED.test(query) || PAST.test(query)) return "votes";
  return "all";
}

/* What the records hold */

const TALLY = /(\d+) to (\d+)/;
const LABELS = "Yes|No|Abstained|Recused|Absent";
/** "No: Hart, Lee. Absent: Gary St. Vil." Names hold points of their own, so a list ends where the next label starts. */
function namedIn(text: string): Record<Side, string[]> {
  const named: Record<Side, string[]> = { yes: [], no: [], abstained: [], recused: [], absent: [] };
  for (const part of text.split(new RegExp(` (?=(?:${LABELS}): )`)).slice(1)) {
    const [, label, names] = new RegExp(`^(${LABELS}): (.*)$`, "s").exec(part)!;
    named[label.toLowerCase() as Side] = names
      .split(/\. (?=(?:The|More|It) )/)[0]
      .replace(/\.$/, "")
      .replace(/, (?=(?:Jr|Sr|II|III|IV)\b)/g, " ")
      .split(", ");
  }
  return named;
}
function decision(row: Row): Decision {
  const [, yes, no] = TALLY.exec(row.text) ?? [];
  return {
    ...row,
    ...(yes && { yes: +yes, no: +no }),
    named: namedIn(row.text),
    meeting: "meeting-" + /\bmeeting (\d+)/.exec(row.location)?.[1],
  };
}
const split = (d: Decision) => !!d.yes && !!d.no;
/** "A try to put it off failed", without the count and the names. */
const outcome = (d: Decision) => /^(.*?)(?:, \d+ to \d+\.|\. |\.?$)/.exec(d.text)![1];
const failed = (d: Decision) => /^(?:Failed|Not |The council didn't)|\bfailed$/.test(outcome(d));
/** Split votes come first, the closest one before the others. Then what failed with nobody for it. */
const heat = (d: Decision) =>
  split(d) ? 2 - Math.abs(d.yes! - d.no!) / (d.yes! + d.no!) : failed(d) ? 0.5 : 0;

const voted = (m: Row) => /\bThe council voted\b/.test(m.text);
/** The minutes say what was decided, and not by how many. */
const unlisted = (m: Row) => /\bThe council decided\b/.test(m.text);
const waiting = (m: Row) => m.status === "done" && /\bminutes aren['’]t final\b/.test(m.text);
const LESSER = /ceremon|briefing|workshop|work session|study|retreat|committee|swearing|open house/i;

/** "Council", or the name that people know it by: Board of Commissioners, City Commission. */
function noun(main: string, people: Person[], place: string) {
  if (/council/i.test(main)) return "council";
  if (main)
    return (
      main
        .replace(new RegExp(`\\b(?:the )?${place.replace(/ County$/, "")}(?: County)?\\b ?`, "i"), "")
        .trim() || main
    );
  return people.some((p) => /commissioner|supervisor/i.test(p.seat)) ? "board" : "council";
}

async function load(db: D1Database, place: Place, today: string) {
  const [{ results }, { results: sources }] = await Promise.all([
    db
      .prepare(
        `SELECT id,record,date,until,title,text,status,url,location,source_id FROM entries
        WHERE government_id=? AND record IN ('officials','meetings','laws') ORDER BY date DESC,id LIMIT 6000`,
      )
      .bind(place.id)
      .all<Row>(),
    db
      .prepare("SELECT id,title,publisher,url,retrieved_at,covers FROM sources WHERE id LIKE ?")
      .bind(place.id + "/%")
      .all<Source>(),
  ]);
  // Several votes on one thing stand in the order they were taken, and the numbers of the items don't.
  const line = (r: Row) => +(/\bline (\d+)/.exec(r.location)?.[1] ?? 0);
  results.sort((a, b) => (a.date === b.date ? line(a) - line(b) : a.date < b.date ? 1 : -1));
  const of = (record: Row["record"]) => results.filter((r) => r.record === record);
  const officials = of("officials");
  // Where a person made the list, it can hold every office in town.
  const seats = officials.some((r) => /^member-\d+$/.test(r.id))
    ? officials.filter((r) => /^member-\d+$/.test(r.id))
    : officials.filter(
        (r) => BODY.test(r.title) || MAYOR.test(r.title) || /\b(?:chair|president)/i.test(r.title),
      );
  const people = seats
    .map(
      (r): Person => ({
        number: r.id.replace("member-", ""),
        name: r.text,
        seat: r.title,
        since: r.date,
        until: r.until,
        now: r.date <= today && !termOver(r.until, today),
      }),
    )
    .sort((a, b) => rank(a.seat) - rank(b.seat) || lastName(a).localeCompare(lastName(b)));
  const byAgendas = / with an agenda on the /.test(sources.find((s) => s.id === `${place.id}/meetings`)?.covers ?? "");
  // Of two on one day, the regular meeting stands for the council. The other one has a name, such as "A work session".
  const meetings = of("meetings").sort((a, b) => b.date.localeCompare(a.date) || (byAgendas ? +!!when(a).sort - +!!when(b).sort : 0));
  const votes = meetings.filter(voted);
  // Where no meeting is past yet, the program's own sentence says whose meetings these are: "and the Select Board's last ones".
  const calls = /past meetings of the (.+?)\.(?:\s|$)|and the ([^,.]+?)['’]s last ones/.exec(
    sources.find((s) => s.id === `${place.id}/meetings`)?.covers ?? "",
  );
  const main =
    (votes[0] ?? meetings.find((m) => m.status === "done" && !LESSER.test(m.title)))?.title ??
    calls?.slice(1).find(Boolean);
  const past = new Set(meetings.filter((m) => m.status === "done").map((m) => m.title));
  const isCouncil = (m: Row) =>
    past.has(m.title) ||
    (main
      ? m.title.includes(main)
      : BODY.test(m.title) && !/committee|advisory|commission on/i.test(m.title));
  const decisions = of("laws")
    .filter((r) => /^item-\d+$/.test(r.id) || TALLY.test(r.text))
    .map(decision);
  const done = decisions.filter((d) => d.status === "done");
  const known = [...votes.map((m) => m.date), ...done.map((d) => d.date)].sort();
  return {
    db,
    place,
    today,
    people,
    meetings,
    isCouncil,
    decisions,
    done,
    /** Whose calendar and whose page it is. */
    hall: place.kind === "county" ? "county" : place.kind === "town" ? "town" : "city",
    /** A program read this one. What a person wrote down is a choice of theirs. */
    whole: decisions.some((d) => d.id.startsWith("item-")),
    /** How many seats it has, when the city's own list names fewer people. The program writes that sentence. */
    seats: Number(
      /\bIt has (\d+) seats, and the list names/.exec(
        sources.find((s) => s.id === `${place.id}/officials`)?.covers ?? "",
      )?.[1] ?? 0,
    ),
    byAgendas,
    noun: noun(main ?? "", people, place.name),
    /** The first and the last day whose votes we hold. */
    covers: known.length ? { from: known[0], until: known.at(-1)! } : undefined,
    source: (record: Row["record"]) =>
      sources.find((s) => s.id === `${place.id}/${record}`) ??
      sources.find((s) => s.id === results.find((r) => r.record === record)?.source_id),
  };
}
const lastName = (p: Person) => normalize(p.name).replace(SUFFIX, "").trim().split(" ").at(-1)!;
const rank = (seat: string) =>
  /^(?:mayor|chair|president|county judge)/i.test(seat)
    ? 0
    : /mayor|chair|president/i.test(seat)
      ? 1
      : 2 + Number(/\d+/.exec(seat)?.[0] ?? 0) / 1000;

async function ballots(h: Held, entries: Decision[]) {
  if (!entries.length) return [];
  return h.db
    .prepare(
      "SELECT entry,member,name,seat,vote FROM votes WHERE government_id=? AND entry IN (SELECT value FROM json_each(?))",
    )
    .bind(h.place.id, JSON.stringify(entries.map((e) => e.id)))
    .all<Ballot>()
    .then(
      (r) => r.results,
      (error) => {
        // A state's database from before councils has no such table. Then the text still names everybody who wasn't a yes.
        if (/no such table/i.test(String(error))) return [];
        throw error;
      },
    );
}

/** Some cities write "Commissioner Santiago" as the name, and start a new record for the same person as Vice Mayor. */
const bare = (name: string) =>
  normalize(name)
    .replace(SUFFIX, " ")
    .replace(
      /^(?:(?:vice|deputy) )?(?:mayor|commissioner|council ?(?:member|man|woman)|alder\w*|supervisor) (?:pro tem )?/,
      "",
    )
    .replace(/ +/g, " ")
    .trim();

/** Everybody we hold a vote of, also those who left since. */
async function everybody(h: Held): Promise<Person[]> {
  const kept = new Map(h.people.map((p) => [bare(p.name), p]));
  const add = (name: string, number = "", seat = "") => {
    const key = bare(name);
    if (key && !kept.has(key)) kept.set(key, { number, name, seat, since: "", until: "", now: false });
  };
  for (const b of await ballots(
    h,
    h.done.filter((d) => d.no || failed(d)),
  )) {
    if (!h.people.some((p) => p.number === b.member)) add(b.name, b.member, b.seat);
  }
  for (const d of h.done) for (const names of Object.values(d.named)) for (const n of names) add(n);
  // A list by last name only is about the people we already have.
  return [...kept.values()].filter(
    (p) => p.number || !h.people.some((o) => bare(o.name).endsWith(" " + bare(p.name))),
  );
}

/* Whom a question names */

const TITLES = new Set(
  "alder alderman alderwoman alderperson ald councilmember councilman councilwoman councilperson councilor councillor member person woman man commissioner supervisor mayor president chair chairman chairwoman chairperson mr ms mrs mx dr selectman selectwoman selectperson".split(
    " ",
  ),
);
const VERBS = new Set(
  "vote votes voted voting say said support supported supports oppose opposed opposes abstain abstained recuse recused stand back backed".split(
    " ",
  ),
);
const NOT_NAMES = new Set([
  ...weak,
  ..."council city town county village board commission common all any anybody anyone both each every everybody everyone members councilmembers councilors councillors alders aldermen alderpersons commissioners supervisors trustees legislators my nobody no not our own pro residents she he somebody they tem than vice deputy who yes against and as at because but by did done else ever has have how in into just last latest least most new next now off or over per so still then to up was were when with without district ward seat place position number first second third".split(
    " ",
  ),
]);
const HELPERS = new Set("did does do has have is was would will and or".split(" "));
const SUFFIX = /\b(?:jr|sr|ii|iii|iv)\b/g;

type Named = { people: Person[]; words: string[]; asked: boolean; loose?: boolean; district?: boolean };
/** The members a question names. A last name counts where a name would stand: after a title, or before "vote". King Street
    isn't about a member called King. */
function named(everyone: Person[], query: string, skip: Set<string>): Named {
  const words = normalize(query.replace(/['’]s\b/g, " s ")).split(" ");
  const name = (w: string | undefined) =>
    !!w &&
    /^[a-z]+$/.test(w) &&
    !NOT_NAMES.has(w) &&
    !TITLES.has(w) &&
    !VERBS.has(w) &&
    !skip.has(w) &&
    w !== "s";
  const slot = new Set<string>();
  const take = (from: number, step: number, fits = (_: string) => true) => {
    let i = from;
    while (Math.abs(i - from) < 4 && name(words[i])) i += step;
    if (fits(words[i] ?? "")) for (let k = from; k !== i; k += step) slot.add(words[k]);
  };
  words.forEach((w, i) => {
    if (TITLES.has(w) || (w === "is" && words[i - 1] === "who")) take(i + 1, 1);
    // "The arena vote" isn't about a member called Arena, and "did Hart vote" is about Hart.
    if (VERBS.has(w)) take(i - 1, -1, (b) => /(?:ed|said)$/.test(w) || HELPERS.has(b) || TITLES.has(b));
    if (w === "s" && /^(?:votes?|voting|terms?|seat|district|ward|record)$/.test(words[i + 1] ?? ""))
      take(i - 1, -1);
  });
  const text = ` ${words.join(" ")} `;
  const scored = everyone.map((p) => {
    const [first, ...rest] = bare(p.name).split(" ");
    const last = rest.filter((w) => w.length > 2);
    const whole =
      rest.length > 0 &&
      (text.includes(` ${first} ${rest.at(-1)} `) || text.includes(` ${first} ${rest.join(" ")} `));
    const byLast = last.some((w) => slot.has(w)) || (!rest.length && slot.has(first));
    return {
      p,
      words: [first, ...rest],
      score: whole ? 4 : (byLast ? 2 : 0) + (slot.has(first) && first.length > 1 ? 1 : 0),
    };
  });
  const best = Math.max(0, ...scored.map((s) => s.score));
  const hits = best ? scored.filter((s) => s.score === best) : [];
  const used = new Set(hits.flatMap((s) => s.words));
  if (hits.length)
    return {
      people: hits.map((s) => s.p),
      words: [...slot, ...(best === 4 ? used : [])],
      asked: true,
      loose: hits.some((s) => {
        const before = words[words.indexOf(s.words.at(-1)!) - 1];
        return s.words.length > 1 && slot.has(before) && !used.has(before);
      }),
    };
  // "How did the mayor vote", "how did the alder for the 4th district vote".
  const district =
    /\b(\d+)(?:st|nd|rd|th)? (?:district|ward)\b|\b(?:district|ward|place|position|seat) (?:number |no )?(\d+)\b/.exec(
      normalize(query),
    );
  const office = district
    ? new RegExp(`\\b${district[1] ?? district[2]}(?:st|nd|rd|th)?\\b`, "i")
    : /\b(?:did|does|has|is|who(?:['’]s)?) (?:the |our |my )?mayor\b(?! pro)/i.test(query)
      ? /^mayor\b(?! pro)/i
      : /\b(?:council|board) (president|chair)/i.test(query)
        ? /^(?:council |board )?(?:president|chair)/i
        : undefined;
  const seated = office && !slot.size ? everyone.filter((p) => p.now && office.test(p.seat)) : [];
  return {
    people: seated,
    words: [...slot, ...(district ? district[0].split(" ") : []), ...(seated.length ? ["mayor"] : [])],
    asked: slot.size > 0,
    district: !!district,
  };
}

/* Which decision a question means */

const EMPTY = new Set([
  ...weak,
  ...NOT_NAMES,
  ...TITLES,
  ...VERBS,
  ..."about after agenda ago approve approved approves approving ban banned before behind big case coming date day days deal decide decided decides decision decisions denied deny detail details does down during ever fail failed final for further happen happened happening idea issue item items kill killed law laws local made make many matter measure meet meeting meetings meets minutes month motion motions name named names night one ones only ordinance ordinances outcome override overrode pass passed passes passing people plan plans please proposal proposed question recent recently reject rejected resolution resolutions result results roll call same say schedule scheduled show since some something split splits take taken tell there thing things tie tied tight close closest time today tonight tomorrow turn turned until veto vetoed voted votes special regular session week what year yesterday contested divided disagree disagreed fight fought argue argued important major interesting controversial biggest miss missed misses skip skipped attend attended any fall spring summer winter adopt adopted wanted want wants oppose opposed support supported absent abstain abstained recused s u re ve ll d".split(
    " ",
  ),
]);
// "Mayor pro tem" is something a council votes on.
for (const word of ["mayor", "pro", "tem"]) EMPTY.delete(word);
const SAME: Record<string, string> = {
  cop: "police",
  garbage: "waste",
  trash: "waste",
  rubbish: "waste",
  apartment: "multifamily",
  airbnb: "rental",
  weed: "cannabi",
  marijuana: "cannabi",
  hike: "increase",
};
const root = (word: string) => {
  const w = word.length > 4 ? word.replace(/(?:ies|es|s|ing|ed)$/, "") : word.replace(/s$/, "");
  return SAME[w] ?? w;
};
const roots = (text: string) =>
  normalize(text)
    .split(" ")
    .filter((w) => w.length > 1)
    .map(root);
const ENDING = /^(?:e|e?s|e?d|e?rs?|ings?|ions?|ations?|al|ment|ly|y|age|or|able)$/;
/** A street isn't a streetcar, and "desal" is short for desalination. */
const alike = (title: string, asked: string) =>
  title === asked ||
  (asked.length > 4 && (title.startsWith(asked) || title.endsWith(asked))) ||
  (title.length > 3 && asked.startsWith(title) && ENDING.test(asked.slice(title.length))) ||
  (asked.length > 3 && title.startsWith(asked) && ENDING.test(title.slice(asked.length)));

type Found = { hits: Decision[]; close: Decision[]; words: string[] };
const nothing = (words: string[]): Found => ({ hits: [], close: [], words });
/** The decisions a question may mean. All of its telling words count, the rare ones most. */
function findDecisions(all: Decision[], query: string, skip: Set<string>): Found {
  const words = [
    ...new Set(
      normalize(query.replace(/['’]s\b/g, ""))
        .split(" ")
        .filter((w) => w.length > 1 && !EMPTY.has(w) && !skip.has(w) && !/^(?:19|20)\d\d$/.test(w)),
    ),
  ].map(root);
  if (!words.length) return nothing(words);
  const titles = all.map((d) => roots(d.title));
  const has = (title: string[], w: string) => title.some((t) => alike(t, w));
  const weight = new Map(
    words.map((w) => [w, Math.log(1 + (all.length + 1) / (titles.filter((t) => has(t, w)).length || 0.5))]),
  );
  const sum = (ws: string[]) => ws.reduce((n, w) => n + weight.get(w)!, 0);
  const scored = all
    .map((d, i) => ({ d, score: sum(words.filter((w) => has(titles[i], w))) / sum(words) }))
    .filter((s) => s.score > 0)
    .sort((a, b) => b.score - a.score || b.d.date.localeCompare(a.d.date));
  const best = scored[0]?.score ?? 0;
  const hits = best >= 0.55 ? scored.filter((s) => s.score >= best - 0.05).map((s) => s.d) : [];
  const close = scored.filter((s) => s.score >= 0.25 && !hits.includes(s.d)).map((s) => s.d);
  return { hits, close: close.slice(0, 3), words };
}

/* Sentences */

const ended = (text: string) => (/[.!?…]["”]?$/.test(text) ? text : text + ".");
export function short(title: string, most = 150) {
  const text = title.trim().replace(/[,;:]$/, "");
  if (text.length <= most) return ended(text);
  return text.slice(0, most).replace(/[\s,;:(]+\S*$/, "") + "…";
}
const list = (items: string[]) =>
  items.length < 3 ? items.join(" and ") : items.slice(0, -1).join(", ") + " and " + items.at(-1);
const NUMBERS = "No One Two Three Four Five Six Seven Eight Nine".split(" ");
const some = (n: number, one: string, many = one + "s") => `${NUMBERS[n] ?? n} ${n === 1 ? one : many}`;
/** Takes lines while they fit, and says how many of the ones in the middle didn't. */
function fit(first: string[], items: string[], last: (left: number) => string[]) {
  const room = (kept: number) =>
    [...first, ...items.slice(0, kept), ...last(items.length - kept)].filter(Boolean).join("\n");
  let kept = items.length;
  while (kept > 0 && room(kept).length > LONGEST) kept--;
  return room(kept);
}
const whose = (h: Held) => {
  const name = h.place.name.replace(/^(?:Town|City|Village) of /, "");
  return `${name}${name.endsWith("s") ? "’" : "'s"}`.replace("’", "'");
};
const group = (h: Held) => `${whose(h)} ${h.noun}`;
const inOwnWords = (h: Held, text: string) =>
  h.noun === "council" ? text : text.replaceAll("The council", "The " + h.noun);
const say = (h: Held, d: Decision, most?: number) =>
  `${short(d.title, most)} ${d.status === "done" ? inOwnWords(h, d.text) : pending(h, d)}`;
const pending = (h: Held, d: Decision) =>
  d.date >= h.today
    ? `It's on the agenda for ${told(d.date, h.today)}. Nothing is decided yet.`
    : `It was on the agenda for ${told(d.date, h.today)}. The minutes aren't final yet, so what happened doesn't show.`;
const pageOf = (h: Held, url: string) => (url ? `The ${h.hall}'s page: ${url}` : "");
/** Everyday votes are left out of the records, so a count here is never a count of all votes. */
const coverage = (h: Held) =>
  h.covers?.from === h.covers?.until && h.covers
    ? `The only votes we have so far are from ${full(h.covers.from)}.`
    : h.covers
      ? `We have ${h.whole ? "its" : "some of its"} votes from ${h.covers.from.slice(0, 4) === h.covers.until.slice(0, 4) ? told(h.covers.from, h.covers.from, false) : full(h.covers.from)} to ${full(h.covers.until)}${h.whole ? ", without everyday ones that nobody opposed" : ". Others may be missing"}.`
      : "We don't have any of its votes yet. They show once the minutes are final.";

/** What a yes was for, when the vote wasn't on passing the thing itself. */
const MOTIONS: [RegExp, string][] = [
  [/^(?:Turned down|A (?:motion|try) to turn it down)/, "turn it down"],
  [/^(?:Taken off|A (?:motion|try) to take it off)/, "take it off the agenda"],
  [/^(?:Put off|A (?:motion|try) to put it off)/, "put it off"],
  [/^(?:Sent to|A (?:motion|try) to send it back)/, "send it to a committee or a later meeting"],
  [/^(?:The council agreed to vote on it again|A (?:motion|try) to vote on it again)/, "vote on it again"],
  [/^(?:Changed before|A (?:motion|try) to change it)/, "change it"],
  [/^(?:Put on file|A (?:motion|try) to put it on file)/, "put it on file without passing it"],
  [/^The council (?:overrode|didn't override)/, "override the veto"],
  [/^(?:The veto stands|A (?:motion|try) to let the veto stand)/, "let the veto stand"],
];
/** What the vote was on, after "whether to". The clerk's own words stand in quotes: A motion "to delete Item 9 from the agenda" passed. */
const motionOf = (d: Decision) =>
  /^A motion "to (.+)" (?:passed|failed)$/.exec(outcome(d))?.[1] ?? MOTIONS.find(([p]) => p.test(d.text))?.[1];
const meant = (d: Decision) => {
  const motion = motionOf(d);
  if (motion) return `The vote was on whether to ${motion}.`;
  if (/^One (?:appointment|part)\b/.test(d.text)) return "The vote was on one of several things under that title.";
  return /^(?:A motion|The city wrote)\b/.test(d.text)
    ? "It was a vote on a motion, and we can't say that the thing itself passed or failed."
    : "";
};

const answer = (
  h: Held,
  record: Row["record"],
  question: string,
  summary: string,
  link: string,
  more: Partial<CouncilAnswer> = {},
): CouncilAnswer => {
  const source = h.source(record)!;
  const { id, name, kind } = h.place;
  return {
    question,
    summary,
    record,
    place: { id, name, kind, state: stateOf(id)?.name },
    as_of: source.retrieved_at,
    link: link || source.url,
    source: { id: source.id, publisher: source.publisher, url: source.url },
    group: group(h),
    has: [
      ...(h.source("meetings") ? (["minutes"] as const) : []),
      ...(h.source("laws") && h.decisions.length ? (["decisions"] as const) : []),
      ...(h.source("officials") ? (["council"] as const) : []),
    ],
    ...(record === "meetings" && h.byAgendas && { by_agendas: true as const }),
    ...more,
  };
};
const shownMeeting = (h: Held, m: Row) => {
  const { time, room, out, items } = when(m);
  return {
    ...bareMeeting(h, m),
    ...(m.status === "planned" &&
      m.date >= h.today && { agenda: out ? ("out" as const) : ("not yet" as const) }),
    ...(time && { time }),
    ...(room && { room: room.replace(/\.+$/, "") }),
    ...(items && { items }),
  };
};
const bareMeeting = (h: Held, m: Row) => ({
  id: m.id,
  date: m.date,
  body: m.title,
  status: m.status === "planned" && m.date < h.today ? "past, and we don't know yet what happened" : m.status,
  about: m.text,
  url: m.url,
});
const shown = (d: Decision, rows: Ballot[] = []) => {
  const mine = rows.filter((r) => r.entry === d.id);
  const names = (side: Side) =>
    mine.length ? mine.filter((r) => r.vote === side).map((r) => r.name) : d.named[side];
  const motion = motionOf(d);
  return {
    id: d.id,
    what: /^(.+?)(?:, \d+ to \d+)?\./.exec(d.text)?.[1] ?? d.text,
    ...(d.yes !== undefined && { yes: d.yes, no: d.no }),
    ...(motion && { motion }),
    sides: {
      yes: names("yes"),
      no: names("no"),
      abstained: names("abstained"),
      recused: names("recused"),
      absent: names("absent"),
    },
    date: d.date,
    title: d.title,
    status: d.status === "done" ? "decided" : "on an agenda, nothing decided",
    result: d.text,
    url: d.url,
    ...(mine.length && { votes: Object.fromEntries(mine.map((r) => [r.name, r.vote])) }),
  };
};
const MOST = 10;

/* Who sits there */

const seatOf = (p: Person) =>
  p.seat.replace(/^(?:council ?member|commissioner|supervisor|alder\w*), (?=.*\d|at.large)/i, "");
const PLAIN =
  /^(?:council ?(?:member|or)|town council\w*|councill?or|commissioner|supervisor|alder\w*|member|trustee)$/i;
const called = (p: Person) => p.name + (PLAIN.test(p.seat) || !p.seat ? "" : ` (${seatOf(p)})`);

function sits(h: Held, query: string, who: Named): CouncilAnswer | undefined {
  const now = h.people.filter((p) => p.now);
  const source = h.source("officials");
  if (!source) return;
  const link = pageOf(h, source.url);
  const gone = h.people.filter((p) => !p.now && termOver(p.until, h.today));
  const ended = gone.length ? { ended: { terms: gone.length, last: gone.map((p) => p.until).sort(byTermEnd).at(-1)! } } : {};
  if (!now.length) {
    if (!gone.length) return;
    const over = `${gone.length > 1 ? "All the terms" : "The one term"} on the list of ${group(h)} ended by ${termDate(ended.ended!.last)}, and we don't know yet who came after.`;
    return answer(h, "officials", `Who is on ${group(h)}?`, `${over}\n${link}`, source.url, ended);
  }
  const asked = `Who is on ${group(h)}?`;
  const asOf = `That is the ${h.hall}'s own list as of ${full(source.retrieved_at)}.`;
  const members = (of: Person[]) => ({
    members: of
      .slice(0, 60)
      .map((p) => ({
        name: p.name,
        seat: p.seat,
        ...(p.until && { term_ends: p.until }),
        ...(gone.includes(p) && { over: true as const }),
      })),
  });
  const mayors = MAYOR.test(query) && !BODY.test(query);
  const mayor = now.find((p) => /^mayor$/i.test(p.seat));
  const people = who.people.length || !mayors ? who.people : mayor ? [mayor] : [];
  if (mayors && !people.length)
    return answer(
      h,
      "officials",
      `Who is the mayor of ${h.place.name}?`,
      `We don't have the mayor of ${h.place.name}. The list we have names only the people on the ${h.noun}, and no mayor is on it. City hall's own site says who it is.\n${link}`,
      source.url,
    );
  if (people.length) {
    const term = (until: string) => !until ? "" : until.length === 7 ? ` until ${termDate(until)}` : `. The term ends on ${full(until)}`;
    const lines = people
      .slice(0, 6)
      .map((p) =>
        p.now
          ? /^mayor$/i.test(p.seat)
            ? `${p.name} is the mayor of ${h.place.name}${term(p.until)}.`
            : `${p.name} is on ${group(h)}${PLAIN.test(p.seat) ? "" : `, as ${seatOf(p)}`}${term(p.until)}.`
          : termOver(p.until, h.today)
            ? `${p.name}'s term on ${group(h)} ended ${termWhen(p.until)}.`
            : `${p.name} isn't on ${group(h)} now.`,
      );
    return answer(h, "officials", asked, [...lines, asOf, link].join("\n"), source.url, members(people));
  }
  const districts = now.filter((p) => /\d/.test(p.seat)).length > now.length / 2;
  const ends = [...new Set(now.map((p) => p.until))].sort(byTermEnd);
  const same = ends.length === 1;
  const groups = same
    ? [list(now.map(called)) + "."]
    : ends.map((end) => {
        const mine = now.filter((p) => p.until === end);
        const one = mine.length === 1 ? "Term ends" : "Terms end";
        return `${end ? `${one} ${termDate(end)}` : "No end of the term on the list"}: ${mine.map(called).join(", ")}.`;
      });
  return answer(
    h,
    "officials",
    asked,
    fit(
      [
        who.asked ? `Nobody by that name is on the list of ${group(h)}.` : "",
        who.district ? "The list doesn't say who has which district." : "",
        h.seats > now.length
          ? `The ${h.hall}'s own list names ${now.length} of the ${h.seats} members of ${group(h)}${same ? ": " + groups[0] : "."} The other seats may be empty, or the list is behind.`
          : `${gone.length ? `The records here know ${now.length} of the ${now.length + gone.length} people on ${group(h)}` : `The list of ${group(h)} has ${now.length} people`}${same ? ": " + groups[0] : "."}`,
        same && ends[0] ? `All of their terms end ${termWhen(ends[0])}.` : "",
      ],
      same ? [] : groups,
      (left) => [
        left ? "The others are in members." : "",
        gone.length ? `${some(gone.length, "more term")} on it ended since, and we don't know yet who came after.` : "",
        districts && /\b(?:my|me|represents?|our)\b/i.test(query)
          ? "Which one is yours goes by your address."
          : "",
        asOf,
        link,
      ],
    ),
    source.url,
    { ...members(now), ...ended, ...(h.seats > now.length && { seats: h.seats }) },
  );
}

/* What comes next */

/** "A special meeting. 9 am, Council Chambers. The agenda is out, with 14 items." */
function when(m: Row) {
  const [kind = "", sort = ""] = /^(An? [a-z -]+)\. */.exec(m.text) ?? [];
  const rest = m.text.slice(kind.length) + " ";
  const first =
    /^(.*?)\.? (?=(?:The (?:agenda|city|county|council|minutes)|Minutes are|A list|We couldn't) )/.exec(rest)?.[1] ?? "";
  const [, time, room] = /^(\d[\d:]* [ap]m)?(?:, )?(.*)$/i.exec(first.replace(/\.+$/, ""))!;
  const [, items] = /\bwith (\d+) items\b/.exec(m.text) ?? [];
  return { sort, time, room, out: /\bagenda is out\b/.test(m.text), not: /\bagenda isn['’]t out\b/.test(m.text), items: items ? +items : 0 };
}
const GENERIC = new Set(
  "advisory agency authority board city commission committee council county district joint local of on public regular special task force the town village and for".split(
    " ",
  ),
);
/** That we know of no meeting of theirs. A town that only puts out agendas has a calendar somewhere, and we haven't read it. */
const noneThen = (h: Held, who: string, then: string) =>
  h.byAgendas ? `We know of no agenda for a meeting of ${who} ${then}.` : `${who} has no meeting on the ${h.hall}'s calendar ${then}.`;
/** Another body that a question names, by all the words that tell it from the others. */
function bodies(h: Held, query: string, skip: Set<string>) {
  const asked = new Set(roots(query));
  return [...new Set(h.meetings.filter((m) => !h.isCouncil(m)).map((m) => m.title))].filter((title) => {
    const own = normalize(title.replace(/\bmeeting\b/i, ""))
      .split(" ")
      .filter((w) => !GENERIC.has(w) && !skip.has(w) && w.length > 1);
    return own.length > 0 && own.every((w) => asked.has(root(w)));
  });
}
const OTHER_BODY =
  /\b(?:planning|zoning|parks?|library|housing|historic\w*|transit|water|arts?|police|ethics|budget|finance|health|airport|public safety|public works|utilit\w+|appeals|adjustment)\b(?: \w+){0,3} (?:commission|committee|board|authority)\b/i;

function lastMeeting(h: Held) {
  const m = h.meetings.find((x) => voted(x) && x.date <= h.today);
  if (!m) return;
  const n = splitsIn(m.text);
  const together = passedTogether(m.text);
  const later = h.meetings.some(
    (x) => h.isCouncil(x) && waiting(x) && !LESSER.test(x.title) && x.date > m.date,
  );
  const which = later
    ? `on ${told(m.date, h.today, false)}, the last meeting with final minutes`
    : `at its last meeting, on ${told(m.date, h.today, false)}`;
  if (!n && together) return `${together.replace(/\.$/, "")}, ${which}.`;
  return `${splitting(n)} ${which}.`;
}
const splitting = (n: number) => (n ? some(n, "vote was", "votes were") : "No vote was") + " split";
/** Many cities pass their everyday items as one list. A no to the list is a no to all of it. */
const passedTogether = (text: string) =>
  /\bA list of \d+ items passed together, \d+ to [1-9]\d*\./.exec(text)?.[0] ?? "";
const splitsIn = (text: string) => {
  const [, n] = /\b(One|\d+) (?:of the )?votes? (?:was|were) split\b/.exec(text) ?? [];
  return n === "One" ? 1 : Number(n ?? 0);
};

function coming(
  h: Held,
  query: string,
  days: Days | undefined,
  skip: Set<string>,
): CouncilAnswer | undefined {
  const source = h.source("meetings");
  if (!source) return;
  const { today } = h;
  const other = bodies(h, query, skip);
  const wanted = other.length ? (m: Row) => other.includes(m.title) : h.isCouncil;
  const who =
    other.length === 1 ? `${whose(h)} ${other[0].replace(new RegExp(`^${h.place.name} `), "")}` : group(h);
  if (!other.length && OTHER_BODY.test(query))
    return answer(
      h,
      "meetings",
      `When does ${group(h)} meet next?`,
      `${h.byAgendas ? "No agenda for a coming meeting of that body is out" : `No coming meeting of that body is on ${whose(h)} calendar`} as of ${full(source.retrieved_at)}.\n${pageOf(h, source.url)}`,
      source.url,
    );
  const open = h.meetings.filter((m) => m.date >= today && m.status !== "done");
  const ahead = h.byAgendas ? open.toSorted((a, b) => a.date.localeCompare(b.date)) : open.toReversed();
  const mine = ahead.filter(wanted);
  const planned = mine.filter((m) => m.status === "planned");
  const real = planned.some((m) => !LESSER.test(m.title))
    ? planned.filter((m) => !LESSER.test(m.title))
    : planned;
  const within = (m: Row) => !days || (m.date >= days.from && m.date <= days.until);
  const next = real.find(within) ?? real[0];
  const off = mine.filter(
    (m) => m.status === "cancelled" && (days ? within(m) : !next || m.date <= next.date),
  );
  const items = next ? h.decisions.filter((d) => d.status === "planned" && d.meeting === next.id) : [];
  const said = next && when(next);
  const day = (m: Row) =>
    m.date === today
      ? `today, ${told(m.date, today)}`
      : m.date === plus(today, 1)
        ? `tomorrow, ${told(m.date, today)}`
        : told(m.date, today);
  const first: string[] = [];
  const last = other.length ? undefined : lastMeeting(h);
  const agenda = /\bagendas?\b|\bwhat(?:'s|’s| is| will)\b/i.test(query);
  const met =
    days && h.meetings.find((m) => m.status === "done" && wanted(m) && within(m) && !LESSER.test(m.title));
  if (met)
    first.push(
      `${h.byAgendas ? `An agenda of ${who} is out for ${told(met.date, today)}` : `${who} met on ${told(met.date, today)}`}.${waiting(met) ? ` Its votes don't show until the ${h.hall} makes the minutes final.` : ""}`,
    );
  else if (days && !(next && within(next)))
    first.push(noneThen(h, who, between(days, today)));
  const called = off
    .slice(0, 2)
    .map((m) => `The ${h.hall} says the meeting on ${told(m.date, today)} won't take place as planned.`);
  if (!next || !within(next)) first.push(...called.splice(0));
  if (next && said) {
    const line = `${first.length && !within(next) ? `The next one is ${day(next)}` : `${who} meets ${day(next)}`}${said.time ? `, at ${said.time}` : ""}.`;
    first.push(
      line + (last && !agenda ? " " + last : ""),
      said.sort && h.byAgendas ? `${said.sort}.` : "",
      said.room ? `Where: ${ended(said.room)}` : "",
      said.out
        ? `The agenda is out${said.items ? `, with ${said.items} items` : ""}.${h.byAgendas ? " A sooner meeting may not have one yet." : ""}`
        : said.not
          ? "The agenda isn't out yet."
          : "",
    );
    if (items.length) first.push("On it, with nothing decided yet:");
  } else {
    first.push(
      `${
        h.byAgendas
          ? `No agenda for ${first.length ? "another one" : `a coming meeting of ${who}`} is out`
          : `${first.length ? "No other one" : `No coming meeting of ${who}`} is on the ${h.hall}'s calendar`
      } as of ${full(source.retrieved_at)}.${last ? " " + last : ""}`,
    );
  }
  const others = ahead.filter((m) => !wanted(m) && m.status === "planned" && days && within(m));
  const total = Math.max(said?.items ?? 0, items.length);
  const text = fit(
    first,
    items.slice(0, 8).map((d) => short(d.title, 130)),
    (left) => {
      const shownItems = Math.min(8, items.length) - left;
      return [
        items.length && total > shownItems ? `And ${total - shownItems} more on the ${h.hall}'s page.` : "",
        ...called,
        others.length && !other.length
          ? `Also ${between(days!, today)}: ${others
              .slice(0, 4)
              .map((m) => `${m.title}, ${told(m.date, today)}${when(m).time ? ` at ${when(m).time}` : ""}`)
              .join(". ")}.${others.length > 4 ? ` And ${others.length - 4} more.` : ""}`
          : "",
        pageOf(h, next?.url ?? source.url),
      ];
    },
  );
  return answer(
    h,
    "meetings",
    agenda ? `What is on the next agenda of ${who}?` : `When does ${who} meet next?`,
    text,
    next?.url ?? source.url,
    {
      meetings: [...new Set([...(next ? [next] : []), ...off, ...others, ...real])]
        .slice(0, MOST)
        .map((m) => shownMeeting(h, m)),
      ...(items.length && { decisions: items.slice(0, MOST).map((d) => shown(d)) }),
    },
  );
}

/* What it decided */

const SPLIT =
  /\bsplit\w*|\bclose(?:st)? votes?|\bcontested|\bdivided|\bdisagree\w*|\bnot unanimous|\bcontroversial|\btie[ds]?\b/i;
const REFUSED = /\b(?:turn(?:ed)? down|vot(?:e|ed) down|reject\w*|fail(?:ed)?|den(?:y|ied)|kill(?:ed)?)\b/i;
const newest = (a: Decision, b: Decision) => b.date.localeCompare(a.date);

/** A day's decisions, the split ones first, with what the meeting's own line says about how often it voted. */
function happened(h: Held, days: Days | undefined, query: string): CouncilAnswer | undefined {
  const source = h.source("laws") ?? h.source("meetings");
  if (!source) return;
  const { today } = h;
  const record = h.source("laws") ? "laws" : "meetings";
  const past = h.meetings.filter((m) => h.isCouncil(m) && m.date <= today);
  const last = past.find(voted)?.date ?? h.covers?.until;
  const asked = days ?? (last ? { from: last, until: last } : undefined);
  const within = (d: { date: string }) => !!asked && d.date >= asked.from && d.date <= asked.until;
  const held = past.filter((m) => within(m) && voted(m));
  const counted = new Set(past.filter(voted).map((m) => m.date));
  const silent = past.filter((m) => waiting(m) && !counted.has(m.date) && !LESSER.test(m.title));
  const first: string[] = [];
  const met = past.find((m) => m.status === "done" && !LESSER.test(m.title));
  if (/\blast (?:met|meet)\b/i.test(query) && met)
    first.push(`${group(h)} last met on ${told(met.date, today)}.`);
  let mine = h.done.filter(within);
  let link = source.url;
  const count = (ms: Row[], who = group(h)) => {
    const n = ms.reduce((sum, m) => sum + Number(/\bvoted (\d+) times?/.exec(m.text)?.[1] ?? 0), 0);
    const s = ms.reduce((sum, m) => sum + splitsIn(m.text), 0);
    const together = ms.length === 1 ? passedTogether(ms[0].text) : "";
    const days = [...new Set(ms.map((m) => m.date))];
    const span = { from: days.at(-1)!, until: days[0] };
    return `${who} voted ${n === 1 ? "once" : n + " times"} ${between(span, today)}${days.length > 1 ? `, on ${days.length} days` : ""}. ${splitting(s)}${together && !s ? " by itself" : ""}. ${together}`.trim();
  };
  const plain = past.filter((m) => within(m) && unlisted(m));
  if (held.length) {
    first.push(count(held));
    if (held.length === 1) link = held[0].url;
  } else if (plain.length) {
    const n = plain.reduce((sum, m) => sum + Number(/\bdecided (\d+) things?/.exec(m.text)?.[1] ?? 0), 0);
    first.push(
      `${group(h)} decided ${n} ${n === 1 ? "thing" : "things"} ${between(asked!, today)}. The ${h.hall}'s record doesn't say how each member voted.`,
    );
    link = plain[0].url;
  } else if (mine.length)
    first.push(
      `${group(h)} made ${some(mine.length, "decision").toLowerCase()} that we have ${between(asked!, today)}.`,
    );
  const before =
    held.length || mine.length
      ? undefined
      : (past.find((m) => voted(m) && (!days || m.date < days.from)) ?? past.find(voted));
  const wait = silent.filter((m) =>
    days ? within(m) || (before && m.date > before.date && m.date <= days.until) : !last || m.date > last,
  );
  const during = !days || wait.some(within);
  const waits = () => {
    const met = list([...new Set(wait.map((m) => told(m.date, today, false)))].slice(0, 4).toReversed());
    first.push(
      `${first.length ? "It" : group(h)} ${held.length ? "also " : ""}met on ${met}. Those votes don't show until the ${h.hall} makes the minutes final.`,
    );
  };
  if (wait.length && during) waits();
  if (!held.length && !mine.length) {
    const off = past.filter((m) => days && within(m) && m.status === "cancelled");
    if (!wait.length || !during) {
      first.push(
        off.length
          ? `The ${h.hall} says the ${h.noun} meeting on ${told(off[0].date, today)} didn't take place as planned.`
          : days && h.covers && days.until < h.covers.from
            ? `The votes we have start on ${full(h.covers.from)}.`
            : days
              ? `${group(h)} has no meeting on the ${h.hall}'s calendar ${between(days, today)}.`
              : "",
      );
      if (wait.length) waits();
    }
    if (before) {
      first.push(count([before], "The newest votes we have are from before that. It"));
      mine = h.done.filter((d) => d.meeting === before.id || (d.date === before.date && !d.location));
      link = before.url;
    }
  }
  if (!h.source("laws") && !first.length && met)
    first.push(
      `We don't have how ${group(h)} votes. It last met on ${told(met.date, today)}, and the ${/\bminutes are out\b/.test(met.text) ? "minutes are" : "agenda is"} on the ${h.hall}'s own page.`,
    );
  if (!h.source("laws") && met && !held.length) link = met.url;
  const agenda =
    wait.length && !mine.length
      ? h.decisions.filter((d) => d.status === "planned" && wait.some((m) => m.id === d.meeting))
      : [];
  if (agenda.length) first.push("On the agenda was:");
  const order = [...mine].sort((a, b) => heat(b) - heat(a) || newest(a, b));
  const hot = order.filter((d) => heat(d) > 0);
  const calm = order.filter((d) => !heat(d));
  const several = new Set(mine.map((d) => d.date)).size > 1;
  const lines = agenda.length
    ? agenda.slice(0, 5).map((d) => short(d.title, 120))
    : [...hot.map((d) => dated(h, d, several)), ...calm.slice(0, 4).map((d) => dated(h, d, several, 110))];
  const total = agenda.length || order.length;
  return answer(
    h,
    record,
    `What did ${group(h)} vote on?`,
    fit(first.filter(Boolean), lines, (left) => {
      const more = total - (lines.length - left);
      return [more > 0 ? `And ${more} more that we have.` : "", coverage(h), pageOf(h, link)];
    }),
    link,
    {
      ...(total && { decisions: (agenda.length ? agenda : order).slice(0, MOST).map((d) => shown(d)) }),
      happened: true,
      meetings: [...held, ...wait].slice(0, 6).map((m) => shownMeeting(h, m)),
    },
  );
}
const dated = (h: Held, d: Decision, day = true, most = 130) =>
  (day && d.status === "done" ? `${told(d.date, h.today, false)}: ` : "") + say(h, d, most);

function splits(h: Held, days: Days | undefined, query: string): CouncilAnswer | undefined {
  const source = h.source("laws");
  if (!source) return;
  const tied = /\btie[ds]?\b/i.test(query);
  const close = /\b(?:close|closest|narrow\w*)\b/i.test(query);
  const refused = REFUSED.test(query);
  const all = h.done
    .filter((d) =>
      tied
        ? d.yes !== undefined && d.yes === d.no
        : refused
          ? failed(d) || /^Turned down/.test(d.text)
          : split(d),
    )
    .filter((d) => !days || (d.date >= days.from && d.date <= days.until))
    .sort((a, b) => (close ? heat(b) - heat(a) || newest(a, b) : newest(a, b) || heat(b) - heat(a)));
  const what = tied ? "tie" : refused ? "vote" : "split vote";
  const which = refused ? " that failed or turned something down" : "";
  const span = days ? ` ${between(days, h.today)}` : "";
  return answer(
    h,
    "laws",
    `What did ${group(h)} split on?`,
    fit(
      [
        all.length
          ? `We have ${some(all.length, what).toLowerCase()} of ${group(h)}${which}${span}, the ${close ? "closest" : "newest"} first.`
          : `We have no ${what} of ${group(h)}${which}${span}.`,
      ],
      all.slice(0, 8).map((d) => dated(h, d)),
      (left) => {
        const more = all.length - Math.min(8, all.length) + left;
        return [more ? `And ${more} more.` : "", coverage(h), pageOf(h, all[0]?.url ?? source.url)];
      },
    ),
    all[0]?.url ?? source.url,
    { decisions: all.slice(0, MOST).map((d) => shown(d)) },
  );
}

/** How one person voted on one thing. Whoever isn't on a list isn't said to have voted. */
function how(p: Person, d: Decision, rows: Ballot[]) {
  const roll = rows.filter((r) => r.entry === d.id);
  const own = bare(p.name);
  const row = roll.find((r) => r.member === p.number) ?? roll.find((r) => bare(r.name) === own);
  const side =
    row?.vote ??
    (Object.keys(d.named) as Side[]).find((s) =>
      d.named[s].some((n) => bare(n) === own || own.endsWith(" " + bare(n))),
    );
  if (side)
    return {
      yes: `${p.name} voted yes.`,
      no: `${p.name} voted no.`,
      abstained: `${p.name} abstained, which is neither yes nor no.`,
      recused: `${p.name} stepped aside from this vote.`,
      absent: `${p.name} was absent and didn't vote.`,
    }[side];
  // Somebody who was elected again has a new term, so the list can't say that they weren't there before it.
  const later =
    p.since > d.date ? ` Their term on the list started on ${full(p.since)}, after this vote.` : "";
  if (roll.length) return `${p.name} isn't on the official list for this vote.${later}`;
  if (d.yes === undefined) return `So we can't say how ${p.name} voted.`;
  if (!p.now) return `${p.name} isn't on the list of members now, and isn't named in this vote.`;
  if (later) return `We can't say if ${p.name} was there.${later}`;
  if (d.no) return `${p.name} isn't among those named as a no, absent, abstaining or stepping aside.`;
  return `The vote was ${d.yes} to 0, and ${p.name} isn't listed as absent, abstaining or stepping aside.`;
}

/** The same matter can come back for a second reading. Its votes belong together. */
function matters(found: Decision[]) {
  const groups = new Map<string, Decision[]>();
  // The vote on the thing itself comes before the ones on changing it that day.
  const itself = (d: Decision) => Number(!meant(d));
  for (const d of [...found].sort((a, b) => newest(a, b) || itself(b) - itself(a) || heat(b) - heat(a))) {
    // A person's own list can give one file of minutes for many decisions.
    const key = d.id.startsWith("item-") ? d.url : d.title;
    groups.set(key, [...(groups.get(key) ?? []), d]);
  }
  return [...groups.values()];
}

const AGAINST = /\b(?:against|oppos\w+|voted? no|no votes?|said no|dissent\w*)\b/i;

function decided(h: Held, query: string, found: Found, who: Named, rows: Ballot[]): CouncilAnswer {
  const source = h.source("laws")!;
  const { people } = who;
  const nobody =
    who.asked && !people.length ? `Nobody by that name is on ${group(h)} or in the votes we have.` : "";
  const question =
    people.length === 1 ? `How did ${people[0].name} vote?` : `What did ${group(h)} decide on this?`;
  if (!found.hits.length)
    return answer(
      h,
      "laws",
      question,
      fit(
        [
          nobody,
          found.close.length
            ? `We don't have a vote of ${group(h)} on exactly that. These share a word with it:`
            : `We don't have a vote of ${group(h)} on that.`,
        ],
        found.close.map((d) => dated(h, d)),
        () => [
          coverage(h),
          `The ${h.hall}'s own words can be different from the ones people use.`,
          pageOf(h, source.url),
        ],
      ),
      source.url,
      { none: true, ...(found.close.length && { decisions: found.close.map((d) => shown(d)) }) },
    );
  const fitting = matters(found.hits);
  // Many titles are alike, and "A claim or a lawsuit" is what a hundred of them say. What somebody opposed comes first.
  const groups = [...fitting.filter((g) => g.some(heat)), ...fitting.filter((g) => !g.some(heat))];
  const mixed = groups.length > 1 && groups[0].some(heat) && !groups.at(-1)!.some(heat);
  // What is on an agenda may have been voted on before in other words.
  const before = found.hits.some((d) => d.status === "done")
    ? []
    : found.close.filter((d) => d.status === "done");
  if (people.length > 1 && groups.length > 1) return which(h, people);
  const one = groups.length === 1;
  const vote = (d: Decision, title: boolean) =>
    [
      d.status === "done" ? `${told(d.date, h.today, false)}:` : "",
      title ? short(d.title, one ? 260 : 130) : "",
      ...(d.status === "done"
        ? [...people.slice(0, 4).map((p) => how(p, d, rows)), meant(d), inOwnWords(h, d.text)]
        : [pending(h, d)]),
    ]
      .filter(Boolean)
      .join(" ");
  const [first] = groups[0];
  const lead =
    one && !people.length && AGAINST.test(query) && first.status === "done" && first.yes !== undefined
      ? first.named.no.length
        ? `${list(first.named.no)} voted no.`
        : "Nobody voted no."
      : "";
  return answer(
    h,
    "laws",
    question,
    fit(
      [
        nobody,
        people.length > 1 ? `${NUMBERS[people.length] ?? people.length} members fit that name.` : "",
        who.loose && people.length === 1
          ? ended(`The one on the list with that name is ${people[0].name}`)
          : "",
        one
          ? lead
          : `${some(groups.length, "matter")} fit. ${mixed ? "The ones that somebody voted against come first." : "The newest comes first."}`,
      ],
      [
        ...(one
          ? groups[0].map((d, i) => vote(d, !i))
          : groups
              .slice(0, 5)
              .map(
                (g) =>
                  vote(g[0], true) +
                  (g[1] ? ` ${some(g.length - 1, "other vote was", "other votes were")} about it too.` : ""),
              )),
        ...(before.length ? ["Voted on before, and like it:", ...before.map((d) => vote(d, true))] : []),
      ],
      (left) => {
        const more = one ? left : groups.length - Math.min(5, groups.length) + left;
        return [more ? `And ${more} more.` : "", pageOf(h, first.url)];
      },
    ),
    first.url,
    {
      ...(one && { exact: true as const }),
      ...(people.length === 1 && { person: people[0].name, member: "member-" + people[0].number }),
      decisions: [...groups.flat(), ...before].slice(0, 6).map((d) => shown(d, rows)),
    },
  );
}

function which(h: Held, people: Person[]) {
  const clarify = `${NUMBERS[people.length] ?? people.length} people on ${group(h)} fit that name: ${list(people.map(called))}. Which one do you mean?`;
  return answer(h, "laws", `Who is on ${group(h)}?`, clarify, "", { clarify });
}

/** How one member votes when others disagree. Only votes that somebody opposed are kept with every name. */
async function record(h: Held, p: Person, query: string, days: Days | undefined) {
  const source = h.source("laws")!;
  const all = h.done
    .filter((d) => split(d) && (!days || (d.date >= days.from && d.date <= days.until)))
    .sort((a, b) => newest(a, b) || heat(b) - heat(a));
  const rows = await ballots(h, all);
  const side = (d: Decision) => {
    const row = rows.find((r) => r.entry === d.id && r.member === p.number)?.vote;
    return (
      row ??
      (Object.keys(d.named) as Side[]).find((s) => d.named[s].some((n) => normalize(n) === normalize(p.name)))
    );
  };
  const votes = all.flatMap((d) => (side(d) ? [{ d, side: side(d)! }] : []));
  const n = (s: Side) => votes.filter((v) => v.side === s).length;
  const span = days ? ` ${between(days, h.today)}` : "";
  const only: Side | undefined = /\b(?:miss\w*|absent|skip\w*|attend\w*)\b/i.test(query)
    ? "absent"
    : /\babstain\w*/i.test(query)
      ? "abstained"
      : AGAINST.test(query)
        ? "no"
        : undefined;
  const mine = only ? votes.filter((v) => v.side === only) : votes;
  const words: Record<Side, string> = {
    yes: "yes",
    no: "no",
    abstained: "abstained",
    recused: "stepped aside",
    absent: "absent",
  };
  const counts = (Object.keys(words) as Side[]).filter(n).map((s) => `${words[s]} ${n(s)}`);
  return answer(
    h,
    "laws",
    `How did ${p.name} vote?`,
    fit(
      [
        p.now ? "" : `${p.name} isn't on the list of ${group(h)} now.`,
        votes.length
          ? `We have ${p.name} in ${some(votes.length, "split vote").toLowerCase()} of ${group(h)}${span}: ${counts.join(", ")}.`
          : `We have no split vote of ${group(h)}${span} with ${p.name} in it.`,
        mine.length ? "The newest first:" : only ? `None of those has them down as ${words[only]}.` : "",
      ],
      mine
        .slice(0, 6)
        .map(({ d, side }) =>
          `${told(d.date, h.today, false)}, ${words[side]}: ${short(d.title, 110)} ${inOwnWords(h, /^.*?\d+ to \d+/.exec(d.text)?.[0] ?? d.text)}. ${meant(d)}`.trim(),
        ),
      (left) => {
        const more = mine.length - Math.min(6, mine.length) + left;
        return [more ? `And ${more} more.` : "", coverage(h), pageOf(h, source.url)];
      },
    ),
    source.url,
    {
      person: p.name,
      member: "member-" + p.number,
      decisions: mine
        .slice(0, MOST)
        .map(({ d, side }) => ({ ...shown(d, rows), votes: { [p.name]: side } })),
    },
  );
}

/** "Milwaukee city council", and nothing else: when it meets, and who is on it. */
function overview(h: Held, next: CouncilAnswer | undefined, people: CouncilAnswer | undefined) {
  if (!next || !people) return next ?? people;
  const summary = [...next.summary.split("\n").slice(0, -1), ...people.summary.split("\n")].join("\n");
  return { ...next, members: people.members, ...(summary.length <= LONGEST && { summary }) };
}

/* The answers */

/** The whole answer about one place's council, or nothing: when the question isn't about it, or when we don't hold the
    record that would say. `db` is the database of the place's own state. */
export async function council(
  db: D1Database | undefined,
  place: Place,
  query: string,
  today = dayIn(place.id),
): Promise<CouncilAnswer | undefined> {
  const text = clear(query);
  if (!db || ELSEWHERE.test(text) || !(plainly(text) || maybe(text))) return;
  const h = await load(db, place, today);
  if (!h.people.length && !h.meetings.length && !h.decisions.length) return;
  const { days, rest } = daysIn(text, today, tense(text));
  const state = stateOf(place.id);
  // "Ann Arbors mayor" is about Ann Arbor, not about somebody called Arbors.
  const skip = new Set(
    normalize(`${place.name} ${state?.name ?? ""} ${place.id.split("/")[0]}`)
      .split(" ")
      .flatMap((w) => [w, w + "s"]),
  );
  const about = aim(text, days, today);
  let who = named(h.people, rest, skip);
  // Somebody who left can have the name of somebody who is there now.
  if (who.asked && (about === "votes" || !who.people.length)) who = named(await everybody(h), rest, skip);
  if (another(text) && !(who.people.length && /\bvot(?:e|ed)\b/i.test(text))) return;
  const sure = plainly(text) || who.people.length > 0;
  if (about === "people") return sure ? sits(h, text, who) : undefined;
  if (about === "coming") return sure ? coming(h, rest, days, skip) : undefined;
  if (about === "all")
    return overview(h, coming(h, rest, days, skip), sits(h, text, who)) ?? happened(h, days, text);
  if (!h.source("laws")) return;
  if (!sure && /\bhow (?:did|does|do|has|have)\b.*\bvot/i.test(text)) return;
  const drop = new Set([...skip, ...who.words, ...who.people.flatMap((p) => normalize(p.name).split(" "))]);
  const inside = days && h.decisions.filter((d) => d.date >= days.from && d.date <= days.until);
  let found = findDecisions(inside ?? h.decisions, rest, drop);
  if (inside && found.words.length && !found.hits.length) found = findDecisions(h.decisions, rest, drop);
  if (found.hits.length || (found.words.length && sure))
    return decided(h, text, found, who, await ballots(h, [...found.hits, ...found.close]));
  if (who.people.length > 1) return which(h, who.people);
  if (who.people.length && !found.words.length) return record(h, who.people[0], text, days);
  if (!sure) return;
  if (who.asked) return decided(h, text, nothing([]), who, []);
  if (SPLIT.test(text) || AGAINST.test(text) || REFUSED.test(text)) return splits(h, days, text);
  return happened(h, days, text);
}

/** One vote by its id, for the address of its answer. */
export async function decisionOf(db: D1Database, place: Place, id: string, today = dayIn(place.id)) {
  const h = await load(db, place, today);
  const d = h.decisions.find((x) => x.id === id);
  if (!d || !h.source("laws")) return;
  const nobody: Named = { people: [], words: [], asked: false };
  return decided(h, "", { hits: [d], close: [], words: [] }, nobody, await ballots(h, [d]));
}

const NOT_PLACES =
  /^(?:the|on|did|does|do|has|is|are|was|will|what|who|when|how|of|in|for|at|my|our|a|with|by|about|from|and)$/i;
const STATE_CITY = new RegExp(
  `([\\p{L}.'’-]+)(,? (?:${Object.values(STATES)
    .map((s) => s.name)
    .join("|")}|[a-z]{2})) (?:city|town) (?=council|commission|board)`,
  "giu",
);
/** "The Tulsa, Oklahoma city council" is Tulsa's, not Oklahoma City's. */
/** "How many" asks for a number. Many is a town in Louisiana. */
export const placeInCouncil = (query: string) =>
  query.replace(/\bhow (?:many|much|often|long|come)\b/gi, "how").replace(STATE_CITY, (whole, before: string, state: string) =>
    NOT_PLACES.test(before) ? whole : before + state + " ",
  );

/** The words of a question that name its place, the surest first. "Who voted for the Washington Park plan in Milwaukee?" is
    about Milwaukee, and there is a Washington Park in Illinois. */
function placeWords(query: string) {
  if (/\b[a-z]{2}\/[a-z0-9-]+/.test(query)) return [query];
  const after = [...query.matchAll(/\b(?:in|of|for) (?:the )?(?:(?:city|town|village) of )?/gi)].map((m) =>
    query
      .slice(m.index + m[0].length)
      .split(
        /[?!;]|\.\s*$|\b(?:next|last|this|today|tonight|tomorrow|yesterday|on|at|vote[ds]?|voting|about|when|and|meet\w*|did|do|does|is|are|council|board|over|since|in|for)\b/i,
      )[0]
      .trim(),
  );
  const before = [
    ...query.matchAll(
      /((?:[\p{L}.'’-]+,? ){1,6})(?:(?:common|municipal|city|town|county|village|borough) )?(?:council|board|alder\w*|commission\w*|supervisors|mayor)\b/giu,
    ),
  ].map((m) => {
    const words = m[0]
      .replace(/ (?:common |municipal )?(?:council|board|alder\w*|commission\w*|supervisors|mayor)$/i, "")
      .split(" ");
    const start = words.findLastIndex((w) => NOT_PLACES.test(w));
    return words
      .slice(start + 1)
      .join(" ")
      .replace(/['’]s\b/g, "");
  });
  // "Ann Arbors mayor" has lost its mark.
  const bare = before.filter((w) => /[^s]s$/.test(w)).map((w) => w.slice(0, -1));
  return [...new Set([...before, ...bare, ...after.toReversed()])]
    .filter((w) => /\p{L}{3}/u.test(w))
    .slice(0, 4);
}

const GOVERNS = ["city", "town", "county"];
/** "Denver City Council" is Denver's, though Texas has a Denver City. "Kansas City Council" is Kansas City's: the other Kansas is a
    state. So the shorter name counts only when it is a far bigger city. */
async function meantBy(db: D1Database, words: string) {
  const whole = await locate(db, words);
  const bare = words.replace(/ (?:city|town|village)$/i, "");
  if (bare === words || /\b(?:city|town|village) of\b/i.test(words)) return whole;
  const less = await locate(db, bare);
  const [a, b] = [whole, less].map((x) => (x.missing || x.correction ? undefined : x.places[0]));
  if (!b || !["city", "town"].includes(b.kind)) return whole;
  return !a || (await farBigger(db, b.id, a.id)) ? less : whole;
}
/** Five times as many people. */
const farBigger = async (db: D1Database, one: string, other: string) =>
  !!(await db
    .prepare(
      "SELECT 1 FROM places a JOIN places b ON b.id=?2 WHERE a.id=?1 AND a.population>5*coalesce(b.population,0)",
    )
    .bind(one, other)
    .first());

/** The one place whose council a question is about, whether we hold it or not. Nothing when two could be meant. */
export async function councilPlace(env: Databases, query: string): Promise<string | undefined> {
  const asked = placeInCouncil(query);
  for (const words of placeWords(asked)) {
    const { places, missing, correction, sure } = await meantBy(env.DB_us, words);
    if (missing || correction || !GOVERNS.includes(places[0]?.kind)) continue;
    const near = places.filter((p) => GOVERNS.includes(p.kind));
    if (sure || near.length === 1 || (await farBigger(env.DB_us, near[0].id, near[1].id)))
      return near[0].id;
    return;
  }
}

/** Finds the place a question names, and answers when we hold its council. */
export async function askCouncil(env: Databases, query: string, today?: string) {
  const text = clear(query);
  if (ELSEWHERE.test(text) || TURNOUT.test(text) || !(plainly(text) || maybe(text))) return;
  const db = (p: Place): D1Database | undefined => env[`DB_${p.id.split("/")[0]}`];
  const asked = placeInCouncil(query);
  for (const words of [...placeWords(asked), asked]) {
    const { places, missing, correction, sure } = await meantBy(env.DB_us, words);
    if (missing || correction || !places.length || !GOVERNS.includes(places[0].kind)) continue;
    const near = places.filter((p) => GOVERNS.includes(p.kind)).slice(0, 8);
    if (sure || near.length === 1) {
      const said = await council(db(near[0]), near[0], query, today);
      return plainly(text) || !bySeat(text) || said?.members?.length === 1 ? said : undefined;
    }
    const held = await Promise.all(
      near.map(async (p) =>
        Boolean(
          await db(p)
            ?.prepare(
              "SELECT 1 FROM entries WHERE government_id=? AND record IN ('officials','meetings','laws') LIMIT 1",
            )
            .bind(p.id)
            .first(),
        ),
      ),
    );
    // Only the biggest one is taken for granted, and only when no other council with this name is here. The answer says so.
    if (!held[0] || held.slice(1).some(Boolean)) return;
    const said = await council(db(near[0]), near[0], query, today);
    const [place] = near;
    return (
      said && {
        ...said,
        assumed: place.id,
        summary: `This is ${place.name}, ${stateOf(place.id)?.name}. Say if you mean another ${place.name}.\n${said.summary}`,
      }
    );
  }
}
