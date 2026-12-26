import { called, first, topicOf, type Topic } from "./asks.ts";
import { open, type Book } from "./book.ts";
import { publicBase } from "./config.ts";
import { councilPlace, councilRecord } from "./council.ts";
import { councilAt, inCouncil } from "./council-answer.ts";
import type { Databases } from "./data.ts";
import { denied, kindAlone, kindOf } from "./not.ts";
import { andNow, butNot, instead, ofKind, replyNot, toTap } from "./tap.ts";
import { inFull, leftIn, newPlace, offers, placeRow, maybeTown, strangeTown, townshipOrCounty, wider, type Found } from "./careful.ts";
import { rules } from "./guard.ts";
import { homeOf, MORE, NAMES, rowOf, strangers, whatToType } from "./namesakes.ts";
import { askLine } from "./help.ts";
import { doorOf, website, countyOf } from "./offices.ts";
import { ask } from "./live.ts";
import { alarm, asksAnew, FIRST, troubled } from "./alarm.ts";
import {
  asksCount,
  helpNow,
  HELP_LINE,
  inSpanish as spanishIn,
  isNeed,
  plainly as plainNeed,
  type Need,
} from "../../site/src/country/help.ts";
import { isWord, spanish, tokens } from "./evidence.ts";
import {
  locate,
  normalize,
  SCHOOLS_OF,
  teachIn,
  type Hint,
  type Place,
  type Resolution,
  ranBy,
} from "./lookup.ts";
import { asksBudget, budgetIn, fromOwnFile, fromState, noBudget, ofBudget, ofThatYear, ownBudget } from "./own-file.ts";
import { asksLegislature, legislatureAt, votedInCongress } from "./members-answer.ts";
import {
  schools,
  askId,
  askOf,
  closest,
  forPlace,
  holding,
  largestOf,
  linkTo,
  listOf,
  narrower,
  notHeld,
  pairOf,
  about,
  aboutWhere,
  straight,
  tell,
  type Aspect,
  type Straight,
  type Told,
} from "./straight.ts";
import { oursIn } from "./ours.ts";
import { subjects, type Kind } from "./subjects.ts";
import type { Answer } from "../../site/src/country/answer.ts";
import { listen, wordsOf } from "./listen.ts";
import { describes, follow, isTown, lastOf, settle, unclear, withoutAside, type Last } from "./follow.ts";
import { trouble } from "./trouble.ts";
import { nothingOn, unheld } from "./unheld.ts";
import { vocabulary } from "./vocabulary.ts";
import { once } from "./once.ts";
import { owned, withoutManner } from "./used.ts";
import { asksAbout, periodOf, plainly } from "./wording.ts";
import { AGAIN, LATER, nothing, slipped } from "./steady.ts";
import { unsure } from "./unsure.ts";

export type { Answer };

/* The question box, and the address of each answer. Both come from the same code as find_data. Nothing somebody typed is
   shown, kept, counted or put in an address: an answer has our question, and its address is a place and a subject. */

/** `city` stands in for a district that has no address of its own. */
export const placeOf = (b: Book, city = ""): Answer["place"] =>
  b.kind === "country"
    ? undefined
    : !b.main
      ? { id: city || b.id, name: b.name, state: b.place.stateName, link: "/" + (city || b.id) }
      : { id: b.id, name: b.name, state: b.place.stateName || b.name, link: "/" + b.id };
const pictureOf = (link: string) => "/card" + link + ".png";

/** What else is worth asking here, best first: what goes with this subject, the same one another way, and then what people
    ask first about a place of this kind. Only what has an answer. `related` leaves out what people ask first anywhere: under a
    question about a missing cat, property tax and crime are noise. */
export function next(
  b: Book,
  topic?: string,
  aspect?: Aspect,
  { most = 9, schools = false, related = false } = {},
): Answer["more"] {
  const asked = b.asked;
  b.asked = undefined;
  const more: Answer["more"] = [];
  // Its county's answers aren't about it.
  if (!b.main) return more;
  const seen = new Set<string>();
  const add = (id: string, as: Aspect) => {
    const t = topicOf.get(id);
    if (!t || more.length >= most || (id === topic && as === aspect)) return;
    // Its county's receipt answers it, too. Only the page itself reads that one, so there is nothing to say about it here.
    if (id === "receipt" && b.county)
      return void more.push({ question: `Where does property tax go in ${b.name}?`, link: linkTo(b.id, id) });
    const told = tell(b, t, as);
    // A subject with one year has no "over time" of its own.
    if (!told || told.lacks || told.aspect !== as || seen.has(told.link)) return;
    seen.add(told.link);
    more.push({ question: told.question, say: told.say, link: told.link });
  };
  const usual = (id: string): Aspect => (topicOf.get(id)?.overFirst ? "change" : "level");
  const mine = topic ? topicOf.get(topic) : undefined;
  if (mine) {
    // "Is that a lot?" is what people ask next, so that comes first. The page shows three.
    const subject = subjects.find((s) => s.id === mine.subject);
    if (subject?.kinds.includes(b.kind as Kind) && !unsure(subject.id, b.kind) && aspect !== "compared")
      more.push({
        question: `How does ${b.name} compare on ${subject.name}?`,
        link: linkTo(b.id, askId(mine, "compared")),
      });
    for (const id of (mine.next ?? []).slice(0, 2)) add(id, usual(id));
    add(mine.id, aspect === "change" ? "level" : "change");
    for (const id of (mine.next ?? []).slice(2)) add(id, usual(id));
  }
  // After a question about schools, schools come first. Charlotte's are run by its county.
  const taught = b.kind !== "school" && !!b.system && (schools || mine?.up === "schools");
  if (!related)
    for (const id of [...(taught ? first.school : []), ...(first[b.kind] ?? first.city)]) add(id, usual(id));
  b.asked = asked;
  return more;
}

const upper = (s: string) => s[0].toUpperCase() + s.slice(1);
const lower = (s: string) => s[0].toLowerCase() + s.slice(1);
/** "Voter registration in Utica" without a place. */
const bare = (s: string) => s.replace(/ (?:in|of|for|from|near|against|into or out of)$/, "");
/** What people call a subject: "property tax", "rent". */
const labelOf = (t: Topic) =>
  (["property-tax-why", "receipt", "tax-bill"].includes(t.id) ? "property tax" : undefined) ??
  called[t.id] ??
  subjects.find((x) => x.id === t.subject)?.name ??
  t.id.replaceAll("-", " ");
const nameOf = (t: Topic) => `${called[t.id] ?? subjects.find((x) => x.id === t.subject)?.name ?? "that"} in`;
const crimes: Record<string, string> = {
  crime: "violent crimes",
  "property-crime": "property crimes",
  murder: "murders",
  robbery: "robberies",
  assault: "serious assaults",
  burglary: "burglaries",
  "vehicle-theft": "vehicle thefts",
};
/** The question above it names the subject. "We don't have violent crime in Rochester" says that Rochester has none. */
const lacksIt = (t: Topic, place: string) =>
  crimes[t.id]
    ? `We don’t have a count of ${crimes[t.id]} for ${place}`
    : `We don’t have that for ${place} yet`;

/** An agency as people say it: "How we know: FBI, 2025". An agent gets its full name from find_data. */
const agencies: [RegExp, string][] = [
  [
    /^U\.S\. Census Bureau and National Center for Education Statistics$/,
    "Census Bureau and U.S. Department of Education",
  ],
  [/^National Center for Education Statistics$/, "U.S. Department of Education"],
  [/^Federal Bureau of Investigation$/, "FBI"],
  [/^U\.S\. Environmental Protection Agency$/, "EPA"],
  [/^U\.S\. Department of the Treasury\b.*$/, "U.S. Treasury"],
  [/^Clerk of the U\.S\. House\b.*$/, "U.S. House and Senate"],
  [/^U\.?S\.? (?=(?:Census )?Bureau\b|Election\b)/, ""],
  [/ \([A-Z]+\)$/, ""],
];
const spokenOf = (name: string) => agencies.reduce((n, [from, to]) => n.replace(from, to), name);
/** The Census Bureau's page that a person can read, for numbers that come from a file for programs. An agent gets the file. */
const readable: [RegExp, string][] = [
  [
    /census\.gov\/data\/datasets\/\d{4}\/econ\/local\//,
    "https://www.census.gov/programs-surveys/gov-finances.html",
  ],
  [/census\.gov\/data\/datasets\/\d{4}\/econ\/gus\//, "https://www.census.gov/programs-surveys/gus.html"],
  [/census\.gov\/programs-surveys\/(?:acs|popest)\/data\//, "https://data.census.gov/"],
  [/census\.gov\/programs-surveys\/apes\/data/, "https://www.census.gov/programs-surveys/apes.html"],
  [/nces\.ed\.gov\/ccd\/files/, "https://nces.ed.gov/ccd/districtsearch/"],
];
const pageFor = (url: string) => readable.find(([file]) => file.test(url))?.[1] ?? url;
const forTold = (t: Told) => ({
  question: t.question,
  ...(t.instead && { instead: t.instead }),
  ...(t.word && { word: t.word }),
  say: t.say,
  ...(t.line && { line: t.line }),
  ...(t.as_of && { as_of: t.as_of }),
  ...(t.source && { source: { ...t.source, name: spokenOf(t.source.name), url: pageFor(t.source.url) } }),
  ...(t.rise && { rise: t.rise }),
  ...(t.slip && { slip: t.slip }),
});

/** Whether somebody asked about a subject or only used a word of it. A skate rental isn't rent, the court in a park isn't a
    jail, and "how old is city hall" isn't about anybody's age. */
const askedFor = (topic: Topic, typed: string) =>
  (literal[topic.id] ?? (topic.record === "spending" ? money : number)).test(` ${typed.toLowerCase()} `);
const money =
  /\b(?:spen[dt]\w*|wast(?:e|es|ed|ing)|budgets?|taxpayers?|tax money|tax dollars|pays? for|paid for|money (?:for|on|to|go|goes)|costs? (?:us|the (?:city|county|town|state))|fund(?:s|ed|ing)?)\b/;
const number =
  /\b(?:how (?:much|many|big|high|low|bad|good)|rates?|average|typical|median|numbers?|percent\w*|highest|lowest|expensive|cheap|afford\w*|per (?:person|resident|kid|student)|(?:go|goes|going|gone|went) (?:up|down|for)|rais\w*|more|less|fewer|worse|better)\b/;
const literal: Record<string, RegExp> = {
  rent: /^(?!.*\brent (?:a|an|the|my|out)\b)(?=.*\b(?:rents?|renters?|apartments?|bedrooms?|studios?)\b).*\b(?:how much|average|typical|median|cost|costs|expensive|cheap|afford\w*|high|low|go(?:es|ing)? (?:up|down|for)|rais\w*|prices?)\b/,
  "tax-bill": /\btax/,
  "property-tax": /\btax/,
  taxes: /\btax/,
  "home-value": /\b(?:worth|values?|prices?|cost|costs|going for|market)\b/,
  age: /\b(?:median|average|typical) age\b|\bhow old (?:are|is) (?:the )?(?:\w+ )?(?:people|residents|population)\b/,
  people:
    /\bpopulation\b|\bpeople (?:live|living)\b|\bhow many (?:people|residents)\b(?!.*\b(?:came|come|went|go|attend\w*|show\w*|fit|drive|work|visit\w*)\b)|\b(?:growing|shrinking)\b/,
  staff: /\b(?:employees|staff|payroll|city workers|work for the (?:city|county|town|state|district))\b/,
  crime:
    /\bcrimes?\b|\bviolen\w*|\bdangerous\b|\b(?:un)?safe(?:r|st)?\b.*\b(?:walk|live|living|night|neighbou?rhood|area|city|town|downtown|alone|part)\b/,
  water: /\b(?:drink\w*|tap|safe|clean|contaminat\w*|quality|violations?|tested|tests?)\b/,
  debt: /\b(?:debts?|owes?|owed|borrow\w*|bonds?|loans?)\b/,
};

/** What somebody gets who asks for a budget: the place's own newest one. Where we hold none, what was spent, if that is known and it is
    said, or else a plain no. Nothing when the question is about something else than the amount. */
async function itsBudget(env: Databases, b: Book, s: Straight, id: string): Promise<Answer | undefined> {
  const { told, topic, missing: m } = s;
  if (b.kind === "country" || ["compared", "list", "pair"].includes(told?.aspect ?? "")) return;
  const own = await ownBudget(env, b, id, s.plain?.period);
  if (own) {
    const { answer } = own;
    const choose = await options(env, (s.others ?? []).slice(0, 5), (one) => linkTo(one, "budget"));
    // "Next year's budget", and the newest is this year's.
    const late = m?.id === "ahead" && !s.plain?.period && +/\d{2}$/.exec(answer.as_of!)![0] <= new Date().getFullYear() % 100;
    const instead = [s.runs, answer.instead, late && "We don’t have next year’s budget yet."].filter(Boolean).join(" ");
    return { ...answer, ...(instead && { instead }), ...(choose.length && { choose }) };
  }
  if (s.kind === "answer" && told?.as_of && topic?.record === "spending") {
    // The state's file can have what was spent in the year that somebody asked for.
    const then = told.gone && s.plain?.period && (await ofThatYear(env, b, topic.id, s.plain.period))?.answer;
    if (then) return { ...then, instead: noBudget(b, id, then.as_of!) };
    told.instead = [noBudget(b, id, told.as_of), !told.gone && told.instead].filter(Boolean).join(" ");
  } else if (s.kind === "missing" && topic?.id === "spending" && ofBudget(b, id))
    return answerFrom(env, { ...(await notHeld(env, b, unheld.find((u) => u.id === "budget")!)), located: s.located, plain: s.plain });
}

const NO_ZIP = "We don’t find a place with that ZIP code.";
const UNKNOWN_ONE = "We don’t know which one that is. Its county or a ZIP code says it.";
/** Turns what a question means into what the page draws. */
export async function answerFrom(env: Databases, s: Straight, typed?: string): Promise<Answer> {
  if (s.kind === "urgent")
    return helpNow(s.need ?? "danger", s.es);
  if (s.address)
    return {
      kind: "place",
      question: "What can we say about an address?",
      say: "Who decides things there, from city hall to Congress. Type it on the page for addresses.",
      line: "We don’t look up who lives in a home, what it is worth or what it owes.",
      more: [],
      link: "/address",
    };
  if (s.missing?.id === "which-place") return byAddress;
  if (s.missing?.id === "private")
    return { kind: "missing", question: s.missing.what, say: s.say!, more: [] };
  const { book: b, told, topic, missing: m } = s;
  const plan = b && asksBudget(typed) && (await itsBudget(env, b, s, topic?.id ?? (m?.id === "budget" ? "budget" : "")));
  if (plan) return plan;
  if (s.kind === "missing" && m) {
    const place = b && placeOf(b, s.located?.runs?.id);
    const title = b ? b.name : "any place";
    const aspect = told?.aspect ?? s.aspect ?? "level";
    // Their words aren't repeated, so a question that is narrower than anything here has only its place.
    const narrow = ["narrower", "everyday"].includes(m.id);
    const later = m.says && topic ? labelOf(topic) : undefined;
    const fits = !narrow || (!!topic && (m.fits || typed === undefined || askedFor(topic, typed)));
    const near = b && m.near && fits ? await closest(env, b.id, m.near, b.system.split(" ")[0]) : undefined;
    const link =
      !b?.main || narrow || m.says
        ? undefined
        : linkTo(b.id, topicOf.has(m.id) ? askId(topicOf.get(m.id)!, aspect) : m.id);
    const no = unheld.find((u) => u.id === m.id);
    const what = no?.what ?? (topic && nameOf(topic)) ?? m.what;
    // Neither the national file's hole nor our own list says no while the state has the number.
    const asked = s.plain?.period;
    const theirs =
      b &&
      (m.id === "ahead"
        ? topic && asked && (await ofThatYear(env, b, topic.id, asked, typed))?.answer
        : await fromState(env, typed, b, { ...m, asked }));
    if (theirs) return theirs;
    // A place's own file can have what no national record does.
    const kept = m.id === "ahead" ? { id: m.id, record: topic?.record ?? "", asked } : m;
    const own = b && !told ? await fromOwnFile(env, typed, b, kept, link) : undefined;
    if (own) return own;
    const {
      say: whose,
      seek,
      proof: _,
      ...door
    } = { seek: "", proof: "", ...(m.door ?? { who: "", say: "", url: "" }) };
    // Somebody was in one place of that name, so the others stay one step away.
    const instead = [s.runs, told?.instead].filter(Boolean).join(" ");
    const choose = b
      ? await options(env, (s.others ?? []).slice(0, 5), (id) =>
          topic ? linkTo(id, askId(topic, aspect)) : no ? linkTo(id, no.id) : "/" + id,
        )
      : [];
    const lacks = narrow
      ? `We don’t have ${near ? "exactly that" : "that"}`
      : b && topic && !no
        ? lacksIt(topic, title)
        : `We don’t have ${b ? `${nothingOn(what)} ${title}` : nothingOn(bare(what))}`;
    // An office only when a row names one. Otherwise it is said that we don't know.
    const unsure = !door.who && !!whose && !near && !no?.says;
    const words = no?.seek ?? bare(what).replace(/^the /, "");
    return {
      kind: "missing",
      ...(told
        ? forTold(told)
        : {
            question:
              m.says && later
                ? `What ${m.id === "ahead" ? "comes next for" : m.id === "why" ? "is behind" : "was decided on"} ${later} in ${title}?`
                : narrow || m.says
                  ? `Your question about ${title}`
                  : upper(
                      b
                        ? `${no?.title ?? (topic?.id === "homeless" ? "People without a home in" : what)} ${title}`
                        : bare(no?.title ?? what),
                    ),
            say: m.says
              ? m.says
              : no?.says
                ? no.says(b && title)
                : unsure
                  ? `${lacks}, and ${lower(whose)}`
                  : `${lacks}.`,
          }),
      ...(instead && { instead }),
      missing: {
        about: m.id,
        ...(topic && { subject: topic.id }),
        record: m.record === "payments" ? "" : m.record,
        ...door,
        ...(m.says && m.id !== "decided"
          ? {}
          : seek
            ? { find: seek }
            : b &&
              !told &&
              (!door.url || no?.seek || m.id === "decided") && {
                find: [
                  b.name,
                  b.kind !== "state" && b.place.stateName,
                  m.id === "decided" ? "council votes" : narrow ? "official website" : words,
                ]
                  .filter(Boolean)
                  .join(" "),
              }),
        ...((note) => note && { note })(m.say || (door.who ? whose : "")),
        ...(m.easy && { easy: true as const }),
        ask:
          b && b.id !== "us" && m.record && m.record !== "payments"
            ? askLine(
                b.id,
                b.kind === "state" ? b.name : `${b.name}, ${b.place.stateName}`,
                m.record,
                no?.ask,
              ).paste
            : "",
      },
      ...(near && { near: { ...forTold(near), link: near.link || place?.link || "" } }),
      ...(choose.length && { choose }),
      more:
        b && fits
          ? next(b, topic?.id ?? near?.topic.id, aspect, { related: true }).filter(
              (m) => m.link !== near?.link,
            )
          : [],
      ...(place && { place }),
      ...(link && { link, picture: pictureOf(link) }),
    };
  }
  if (s.kind === "answer" && told?.unfair) {
    // The number itself is the closest thing. Of two places, one can have it.
    const books = await Promise.all(told.is.place.split("|").map((id) => (id === b?.id ? b : open(env, id))));
    const [near] = books.flatMap((x) => {
      const t = x && tell(x, told.topic, "level");
      return t && !t.lacks && !t.soft ? [t] : [];
    });
    const [home] = books;
    const place = home && placeOf(home);
    return {
      kind: "missing",
      question: told.question,
      say: [told.say, told.line].filter(Boolean).join(" "),
      missing: { record: "", who: "", url: "", ask: "" },
      ...(near && { near: { ...forTold(near), link: near.link || place?.link || "" } }),
      more: home ? next(home, told.topic.id, told.aspect) : [],
      ...(place && { place }),
      link: told.link,
      picture: pictureOf(told.link),
    };
  }
  if (s.kind === "answer" && b && topic && told?.gone && told.aspect === "level" && s.plain?.period) {
    const then = await ofThatYear(env, b, topic.id, s.plain.period, typed);
    const choose = then && (await options(env, (s.others ?? []).slice(0, 5), (id) => "/" + id));
    if (then) return { ...then.answer, ...(choose?.length && { choose }) };
  }
  if (s.kind === "answer" && told) {
    const home = b ?? (await open(env, told.is.place.split("|")[0]));
    const place = home && placeOf(home, s.located?.runs?.id);
    const whole = told.aspect === "list" || told.aspect === "pair";
    const choose = await options(env, (s.others ?? []).slice(0, 5), (id) =>
      linkTo(id, askId(told.topic, told.aspect)),
    );
    return {
      kind: "answer",
      ...forTold(told),
      ...((t) => t && { instead: t })([told.instead, s.runs].filter(Boolean).join(" ")),
      ...(told.cannot && { cannot: told.cannot }),
      ...(told.soft && { soft: true as const }),
      ...(told.draw && { draw: told.draw }),
      more: home ? next(home, told.topic.id, whole ? undefined : told.aspect) : [],
      ...(place && { place }),
      ...(choose.length && { choose }),
      ...(told.link && { link: told.link, picture: pictureOf(told.link) }),
    };
  }
  if (s.kind === "choose") return choose(env, s);
  // "Houston Texas" can also be its school district or its county, as in the list while somebody types.
  const [only] = s.located?.places ?? [];
  const near =
    only && !s.others?.length && !s.runs ? (await asTyped(env, [only])).slice(1) : (s.others ?? []);
  return aboutPlace(env, only, near, s.runs);
}

const KIND: Record<string, string> = { tribe: "Native nation", county: "County", school: "School district", state: "State" };
/** Places to choose from, with a few words that tell them apart: "Village, 18,500 people". Two with one name in one state are
    told apart by their county. */
export async function options(
  env: Databases,
  places: Pick<Place, "id" | "area">[],
  link: (id: string) => string,
): Promise<NonNullable<Answer["choose"]>> {
  if (!places.length) return [];
  const { results } = await env.DB_us.prepare(
    `SELECT p.id,p.name,p.kind,p.function does,p.population people,coalesce(s.name,'') state,coalesce(c.name,'') county FROM places p
      LEFT JOIN places s ON s.id=p.state AND s.id<>p.id LEFT JOIN places c ON c.id=substr(p.county,1,instr(p.county||'|','|')-1) AND c.id<>p.id
      WHERE p.id IN (SELECT value FROM json_each(?))`,
  )
    .bind(JSON.stringify(places.map((p) => p.id)))
    .all<{
      id: string;
      name: string;
      kind: string;
      does: string;
      people: number;
      state: string;
      county: string;
    }>();
  return places.flatMap(({ id, area }) => {
    const p = results.find((r) => r.id === id);
    if (!p) return [];
    if (area)
      return [
        {
          id,
          name: `${area.name}, ${p.state || p.name}`,
          say: area.say.replace(/^.*? government\. /, ""),
          link: link(id),
        },
      ];
    const name = p.state ? `${p.name}, ${p.state}` : p.name;
    const twice = results.some((r) => r !== p && r.name === p.name && r.state === p.state);
    const kind = KIND[p.kind] ?? (/^[A-Z][a-z]+(?: Township)?$/.test(p.does) ? p.does : "City");
    const where = p.county && (twice || p.kind === "school") ? ` in ${p.county}` : "";
    const people =
      p.people && p.kind !== "school"
        ? `, ${(p.people < 10_000 ? p.people : Math.round(p.people / 1000) * 1000).toLocaleString("en-US")} people`
        : "";
    return [{ id, name, say: kind + where + people, link: link(id) }];
  });
}

/** The subject is clear and the place isn't: the places it could be, or the whole country while they type one. */
async function choose(env: Databases, s: Straight): Promise<Answer> {
  const city = s.located?.city;
  const near = (city && (await teachIn(env.DB_us, city))) || [];
  const places = (near.length ? near : (s.located?.places ?? []))
    .filter((p) => p.kind !== "country")
    .slice(0, 6);
  const aspect = s.topic?.overFirst ? "change" : "level";
  const list = await options(env, places, (id) =>
    s.topic ? linkTo(id, askId(s.topic, aspect)) : s.no ? linkTo(id, s.no.id) : "/" + id,
  );
  if (list.length)
    return {
      kind: "choose",
      question: near.length ? "Which school district do you mean?" : "Which place do you mean?",
      say: near.length ? "Each of these teaches in a part of it." : "More than one fits.",
      choose: list,
      more: [],
    };
  // A town that we don't know isn't the whole country.
  if (s.located?.missing)
    return {
      kind: "choose",
      question: "Which place do you mean?",
      ...(city
        ? { say: s.located.missing }
        : {
            say: s.located.missing.startsWith("We don’t find") ? s.located.missing : "We don’t find a city, town, county or school district by that name.",
            line: "Some places that people know by name, such as The Villages in Florida, have no city government. Their county is here.",
          }),
      choose: [],
      more: [],
    };
  const us = s.topic && (await open(env, "us"));
  const told = us && tell(us, s.topic!, aspect);
  return told && !told.lacks
    ? {
        kind: "choose",
        ...forTold(told),
        ...(told.draw && { draw: told.draw }),
        choose: [],
        more: [],
        link: told.link,
        picture: pictureOf(told.link),
      }
    : {
        kind: "choose",
        question: "Which place do you mean?",
        say: "Type its name and its state.",
        choose: [],
        more: [],
      };
}

/** Only a place: what people ask first about it. */
async function aboutPlace(
  env: Databases,
  place?: Place,
  others: Place[] = [],
  runs = place?.area?.say,
): Promise<Answer> {
  const b = place && (await open(env, place.id));
  if (!b)
    return {
      kind: "choose",
      question: "Which place do you mean?",
      say: "Type its name and its state.",
      choose: [],
      more: [],
    };
  const more = next(b, undefined, undefined, { most: 6 });
  return {
    kind: "place",
    question: `What do you want to know about ${b.name}?`,
    ...(runs && { instead: runs }),
    // A number here would be one that nobody asked for.
    say: more.length ? "Here is what people ask first." : "We hold little about it so far.",
    more,
    ...(placeOf(b) && { place: placeOf(b) }),
    ...(others.length && { choose: await options(env, others.slice(0, 7), (i) => "/" + i) }),
    link: "/" + b.id,
    picture: `/card/${b.id}.png`,
  };
}

/* By address: /ok/tulsa/ask/crime, /nj/ask/tax-bill/most-counties, /nc/raleigh/ask/roads/nc/durham and /id/boise/ask/budget */

const ADDRESS =
  /^\/((?:[a-z]{2}|tribes)(?:\/[a-z0-9-]+){0,2})\/ask\/([a-z-]{2,40})(?:\/([a-z0-9/-]{2,120}))?$/;
export const isAnswer = (path: string) => ADDRESS.test(path);
/** The answer at an address, or nothing when the place or the subject is made up. "busy" is over the limit. */
export async function answerAt(
  env: Databases,
  path: string,
  analysis?: () => Promise<boolean>,
): Promise<Answer | "busy" | undefined> {
  const [, id, name, tail] = ADDRESS.exec(path) ?? [];
  if (!id) return;
  const asked = askOf(name);
  const no = unheld.find((u) => u.id === name);
  const elected = name === "legislature";
  const plan = budgetIn(name);
  if (!asked && !no && !elected && !plan) return;
  const known = await env.DB_us.prepare("SELECT id FROM places WHERE id=? AND active=1")
    .bind(id)
    .first<string>("id");
  if (!known) return;
  if (elected) return tail ? undefined : legislatureAt(env, id);
  if (plan && !tail) {
    const b = await open(env, id);
    const own = b && (await ownBudget(env, b, plan));
    if (own) return own.answer;
    if (!no) return;
  }
  const sits = no && !asked && (await councilAt(env, id, name, tail));
  if (sits) return sits;
  if (no && !asked && tail) return;
  if (no && !asked) {
    const b = await open(env, id);
    return b && answerFrom(env, await notHeld(env, b, no));
  }
  const { topic, aspect } = asked!;
  const heavy = aspect === "compared" || /^(?:most|least)-/.test(tail ?? "");
  if (heavy && analysis && !(await analysis())) return "busy";
  if (tail) {
    // A list or a second place goes with the plain subject only, so each answer has one address.
    if (name !== topic.id || !topic.subject) return;
    const largest = /^largest-(cities|counties)$/.exec(tail)?.[1] as "cities" | "counties" | undefined;
    if (largest) {
      const told =
        topic.id === "people" && !id.includes("/") && id !== "us"
          ? await largestOf(env, id, largest)
          : undefined;
      return told && answerFrom(env, { kind: "answer", told, topic, aspect: "list" });
    }
    const list = /^(?:most|least)-/.test(tail);
    if (
      !list &&
      (tail === id ||
        !(await env.DB_us.prepare("SELECT 1 FROM places WHERE id=? AND active=1").bind(tail).first()))
    )
      return;
    const told = list ? await listOf(env, id, topic, tail) : await pairOf(env, [id, tail], topic);
    return told && answerFrom(env, { kind: "answer", told, topic, aspect: told.aspect });
  }
  const s = await forPlace(env, id, topic, aspect);
  return s && answerFrom(env, s);
}

/** While somebody types "Tole", the largest place comes first, then its own school district and its county, and then the
    other towns that begin the same. */
async function asTyped(env: Databases, fits: Place[], hint: Hint = {}): Promise<Place[]> {
  if (!fits.length) return [];
  const { results: rows } = await env.DB_us.prepare(
    "SELECT id,name,kind,county,population people FROM places WHERE id IN (SELECT value FROM json_each(?)) ORDER BY id",
  )
    .bind(JSON.stringify(fits.map((p) => p.id)))
    .all<Place & { people: number }>();
  const results = fits
    .flatMap((p) => {
      const row = rows.find((r) => r.id === p.id);
      return row ? [{ ...row, ...(p.area && { area: p.area, people: p.area.people }) }] : [];
    })
    .sort(
      (a, b) =>
        Number(a.kind === "school") - Number(b.kind === "school") ||
        b.people - a.people ||
        (a.id < b.id ? -1 : 1),
    );
  // Their own state first.
  const near = hint.state ?? hint.place?.split("/")[0];
  if (near) results.sort((a, b) => Number(b.id.startsWith(near + "/")) - Number(a.id.startsWith(near + "/")));
  const [one, ...others] = results;
  if (!one || one.area || !["city", "town"].includes(one.kind)) return results;
  const [state, name] = one.id.split("/");
  const schools = `${state}/schools/${name}`;
  // An id that isn't in the list is left out when their names are read.
  const first = [SCHOOLS_OF[one.id] ?? schools, schools + "-city", one.county?.split("|")[0]].filter(
    (x) => !!x,
  );
  return [
    one,
    ...first.map((id) => ({ id, name: "", kind: "" }) as Place),
    ...others.filter((p) => !first.includes(p.id)),
  ];
}

/* What somebody typed */

type Typed = {
  q: string;
  /** The place of the last answer, or of the page the box is on. It decides when the question names none. */
  place?: string;
  /** The state somebody is in, as Cloudflare guesses it. It only decides between places of one name. */
  state?: string;
  typing?: boolean;
  /** What the help on their screen is for, and its language. */
  helped?: Need;
  spoke?: "es";
  /** Everything they typed, without a street. Only `alarm` reads it: the point of a long story often comes last. */
  all?: string;
  /** The place that somebody picked after we asked which one, or what they typed then. It settles the question. */
  pick?: string;
  said?: string;
  /** The address of the last answer, so that "is that a lot?" has something to be about. */
  last?: string;
  /** `helpFirst` has heard the whole message already. */
  heard?: true;
};
/** Reads the question from a POST, or from an address for whoever has no other way. */
export function typedIn(url: URL, body?: Uint8Array): Typed | undefined {
  let given: Record<string, unknown> = Object.fromEntries(url.searchParams);
  if (body)
    try {
      given = JSON.parse(new TextDecoder().decode(body)) as Record<string, unknown>;
    } catch {
      return;
    }
  const { q, place, state, typing, pick, said, last, all, helped, spoke } = given ?? {};
  if (typeof q !== "string" || !q.trim() || q.length > 300) return;
  const id = (v: unknown) => typeof v === "string" && /^(?:[a-z]{2}|tribes)(?:\/[a-z0-9-]+){0,2}$/.test(v);
  if ([place, pick].some((v) => v !== undefined && !id(v))) return;
  return {
    q: q.trim(),
    place: place as string | undefined,
    ...(typeof state === "string" && /^[a-z]{2}$/.test(state) && { state }),
    typing: [true, 1, "1"].includes(typing as never),
    ...(typeof all === "string" && { all: all.slice(0, 2000) }),
    ...(isNeed(helped) && { helped }),
    ...(spoke === "es" && { spoke }),
    ...(typeof pick === "string" && { pick }),
    ...(typeof said === "string" && said.trim() && said.length <= 80 && { said: said.trim() }),
    ...(typeof last === "string" && last.length <= 200 && { last }),
  };
}

/** Whoever was asked which place they mean sends the same words again, with the one they picked. And whoever is on a page means that place
    or the county around it, when one of those has the name. */
function picked(at: Resolution, home: string[]): Resolution {
  const on = unclear(at) ? home.flatMap((id) => at.places.filter((p) => p.id === id))[0] : undefined;
  return on
    ? {
        ...at,
        places: [on, ...at.places.filter((p) => p !== on)],
        missing: undefined,
        small: undefined,
        sure: true,
        by: "place",
      }
    : at;
}
/** A question about a council that we don't have yet. */
async function darkCouncil(
  env: Databases,
  q: string,
  place: string | undefined,
  at: Resolution,
): Promise<Answer | undefined> {
  const record = councilRecord(q);
  const no =
    record &&
    unheld.find(
      (u) => u.id === { officials: "council", meetings: "minutes", laws: "decisions" }[record as string],
    );
  const own = no && (await councilPlace(env, q).catch(nothing));
  // "The mayor of the woodlands" isn't about a small place called Woodlands.
  const id = own && (!at.maybe || at.maybe.some((p) => p.id === own)) ? own : place;
  // Several towns have the name, and the largest isn't taken for granted.
  if (no && unclear(at) && (!id || at.places.some((p) => p.id === id))) return which(env, q, at);
  const b = id ? await open(env, id) : undefined;
  if (!no || !b || !["city", "town", "county"].includes(b.kind)) return;
  const others =
    at.places[0]?.id === b.id && ["place", "visitor"].includes(at.by ?? "") ? at.places.slice(1) : [];
  return answerFrom(env, { ...(await notHeld(env, b, no, q.toLowerCase())), others });
}

/** Only a question with one of these words in it can say what somebody doesn't mean. */
const NOT = /\b(?:not|n['’]?t|neither|never|\w+n['’]?t|other|another|different|rather|instead|but|except|besides|apart|wrong|no|otr[oa]|else)\b/iu;
/** Whoever is in trouble gets a number to call before anything else. In doubt it stands over the answer, and then nothing there
    says "We don't have it". An answer that uses every word of a question stands first, with one line below it when the subject
    is close: "how many people are homeless". And an answer that leaves a word over is none (careful.ts). */
export async function answerTo(
  env: Databases,
  asked: Typed,
  analysis: () => Promise<boolean>,
): Promise<Answer> {
  const now = asked.heard ? undefined : await helpFirst(env, asked, analysis);
  // From here on it is about places. What they don't mean is taken out first.
  const before = asked.place ?? lastOf(asked.last)?.place;
  const no = now || asked.typing || !NOT.test(asked.q) ? undefined : await denied(env.DB_us, asked.q, before ? ((await rowOf(env, before)) ?? undefined) : undefined);
  const reply = !now && asked.said && !asked.pick && NOT.test(asked.said) ? await denied(env.DB_us, asked.said, before ? ((await rowOf(env, before)) ?? undefined) : undefined) : undefined;
  const all = asked.all ?? asked.q, plain = !!(no || reply) && !!plainNeed([all, asked.said].filter(Boolean).join(". "));
  // The words were heard as a whole, so a part of them isn't heard again.
  const run = (more: Partial<Typed>) => answerTo(env, { ...asked, ...more, all, heard: true }, analysis);
  const other = before && !now && !asked.said && !asked.typing ? await instead(env, asked, run) : undefined;
  if (!now && asked.said && !asked.pick && !reply && !plain) {
    const whole = await inOne(env, asked);
    const x = whole && (await answerTo(env, { ...asked, q: whole, said: undefined, all: `${all}. ${asked.said}`, heard: true }, analysis));
    // Only what the reply itself can mean counts. "Medical card weed" and "fontana" isn't about Weed, California.
    const own = whole ? (await locate(env.DB_us, asked.said, true, { state: asked.state })).places.map((p) => p.id) : [];
    const theirs = (id: string) => id !== "us" && (!own.length || own.includes(id) || (/\/schools\//.test(id) && own.some((o) => o.split("/")[0] === id.split("/")[0])) || id.startsWith("tribes/"));
    const county = async (id: string) => own.length > 0 && !!(await rowOf(env, own[0]))?.county?.split("|").includes(id);
    if (x && (x.help || (x.place && (theirs(x.place.id) || (await county(x.place.id)))) || (!x.place && x.choose?.some((c) => theirs(c.id))))) return x;
  }
  let got = now ?? other ?? (
    reply && !plain
      ? await replyNot(env, { ...asked, said: asked.said! }, reply, run, () => careful(env, { ...asked, all }, analysis))
      : no && !plain
        ? await butNot(env, asked, no, run, (q, place) => careful(env, { ...asked, q, all, place, last: undefined }, analysis))
        : asked.said && !asked.pick && !plain && kindAlone(asked.said) && kindOf(asked.said)
          ? await ofKind(env, asked, kindOf(asked.said)!, await careful(env, asked, analysis))
          : await careful(env, asked, analysis));
  if (before && !asked.typing) got = await andNow(env, got, before);
  // Nobody is asked for a town without one to tap or an example to type. The country's own number isn't such a question.
  const typing = async (x: Answer): Promise<Answer> =>
    x.kind === "choose" && !x.choose?.some((c) => c.id.includes("/")) && !x.link ? { ...x, say: await whatToType(env, x, x.place?.id ?? x.choose?.[0]?.id, asked.state) } : x;
  const a: Answer = {
    ...(await typing(got)),
    // Straight answers have the others of that name beside them, too.
    ...(!asked.pick && got.kind !== "unsure" && got.kind !== "choose" && got.place?.id.includes("/") && got.choose?.length && { guess: true as const }),
  };
  // Without an answer the screen begins with the numbers to call, in the language of the message.
  return a.kind !== "answer" && !a.lang && spanishIn(asked.all ?? asked.q) ? { ...a, es: true } : a;
}
/** "Springfield", "washington dc" and "Albuqerque", as the reply to "Where?": they are read like the same words in the question, with the
    others of that name to tap. Nothing when the reply is exactly one place, or when the question had named one. */
async function inOne(env: Databases, { q, said = "", place, state }: Typed): Promise<string | undefined> {
  const { topic, no } = about(said, { places: [] }, { few: true });
  if (describes(said) || topic || no || tokens(said).length > 6) return;
  const named = await locate(env.DB_us, aboutWhere(q), false, {});
  if (named.places.length || named.maybe?.length || named.missing) return;
  const at = await locate(env.DB_us, said, false, { place, state });
  if (at.places.length === 1 && !at.correction && !at.loose && !at.missing) return;
  return `${q.replace(/[\s?!.,]+$/, "")}${/\b(?:in|for|of|at)$/i.test(q) || /^\W*(?:in|at|for)\b/i.test(said) ? "" : " in"} ${said}`;
}
/** How much the box says by itself: "free", "careful" (careful.ts), and otherwise nothing but questions to tap (tap.ts). */
const boxOf = (env: Databases) => {
  const { BOX } = env as { BOX?: string };
  return BOX === "free" || BOX === "careful" ? BOX : "tap";
};
/** What the live version decides about help, all of it and in its order, on the whole message as it was typed and with everything it knows by then:
    the help on their screen, the place before and the question before. It runs once, before anything else reads the message. When it gives a number to
    call, that goes out as it is. No rule about places, corrections or politeness may stand before it or change the words that it hears. */
async function helpFirst(env: Databases, asked: Typed, analysis: () => Promise<boolean>): Promise<Answer | undefined> {
  const typed = { ...asked, q: owned(asked.q) }, words = typed.all ?? typed.q, message = [words, typed.said].filter(Boolean).join(". "), plain = plainNeed(message);
  // "Ok we are outside, what was the number": the help stays until somebody clearly asks something else.
  if (typed.helped && !plain && !asksAnew(typed.q)) return helpNow(typed.helped, typed.spoke === "es" || spanishIn(words));
  const heard = alarm(message), tap = boxOf(env) === "tap";
  // With questions to tap, every other screen begins with the calm line. So the ear speaks up only when it is sure: at 0.9 it
  // was wrong once in 900 ordinary questions.
  if (heard?.sure && (plain || heard.p >= (typed.typing ? (tap ? 0.9 : 0) : 0.97))) return helpNow(heard.need, heard.es);
  const stop = rules(typed.q);
  if (stop?.kind === "urgent") return answerFrom(env, stop);
  if (!tap || typed.typing || !heard || heard.p < 0.9) return;
  // Only an answer that uses every one of these words shows that it was an ordinary question.
  const terms: Found = [], got = await answered(env, typed, analysis, terms);
  if (got.kind === "urgent") return got;
  return (await onlyUsed(env, typed, got, terms, true)).clean ? undefined : helpNow(heard.need, heard.es);
}
/** Everything after the help: `helpFirst` has seen the message, and has nothing to say to it. */
async function careful(env: Databases, asked: Typed, analysis: () => Promise<boolean>): Promise<Answer> {
  // The ear for danger hears the words as they are. How somebody wants it said, and "please", are left out of the question only.
  const typed = { ...asked, q: owned(withoutManner(asked.q)) }, whole = owned(asked.q);
  const words = typed.all ?? whole;
  const heard = alarm([words, typed.said].filter(Boolean).join(". "));
  const tap = boxOf(env) === "tap";
  const terms: Found = [];
  const got = await answered(env, typed, analysis, terms);
  if (typed.typing || got.kind === "urgent") return got;
  const { a, clean } = await onlyUsed(env, typed, got, terms, !!heard);
  if (tap) {
    // A reply that settled which place it is counts like a tap on it. After "the township" the others stay beside it.
    return toTap(env, { ...typed, pick: typed.pick ?? (typed.said && !terms.anew && !terms.open && !kindAlone(typed.said) ? a.place?.id : undefined) }, a, terms);
  }
  const es = heard?.es ?? spanishIn(words);
  if (clean) return heard ? { ...a, below: HELP_LINE[es ? "es" : "en"] } : a;
  if (heard && heard.p >= 0.9) return helpNow(heard.need, heard.es);
  // Under it there is only "Where?" or nothing that fits. Then help is all there is to say.
  const empty =
    a.kind === "choose" ? !a.choose?.length : a.kind === "unsure" ? !a.offers?.length : a.kind === "missing" && !a.near;
  if (heard && empty && heard.p >= 0.6) return helpNow(heard.need, heard.es);
  // Words are left over that can mean danger, and somebody writes about themselves or somebody close.
  const line = HELP_LINE[es ? "es" : "en"];
  if ((heard && heard.p >= FIRST) || (empty && troubled(words) && !asksCount(words))) return { ...a, first: line };
  return heard ? { ...a, below: line } : a;
}
/** Lets only an answer through that uses every word that carries a meaning. */
async function onlyUsed(
  env: Databases,
  { q, pick, said, last }: Typed,
  a: Answer,
  terms: string[],
  /** The ear for danger heard something, however faintly. */
  wary = false,
): Promise<{ a: Answer; clean: boolean }> {
  // BOX=free lets what the listener hears stand, though a word is left over. Anything else is careful.
  if (boxOf(env) === "free") return { a, clean: false };
  if (a.kind === "answer" && oursIn(q)) return { a, clean: true };
  if (a.kind === "choose" || a.lang || !a.place) return { a, clean: false };
  const { left, place, topic } = await leftIn(env, q, a, terms, !!pick);
  const office = a.kind === "missing" && !!a.missing?.who;
  const known = a.kind === "answer" || office || (a.kind === "missing" && a.missing?.about !== "narrower" && a.missing?.about !== "everyday");
  if (!left.length && known) return { a, clean: true };
  if (a.kind === "place" && !left.length) return { a, clean: false };
  // Both hear the same thing that somebody else has, and a row proves who. A few words more don't change whose it is.
  if (a.kind === "missing" && unheld.some((u) => u.id === topic) && listen(wordsOf(q, terms))[0]?.id === topic && left.length < 4)
    return { a, clean: false };
  if (!place) return { a, clean: false };
  // "Denver, Ohio": the ones of that name elsewhere. "The most dangerous city in Ohio" names no town.
  const elsewhere = place.kind === "state" && !pick && !said ? await strangers(env, q, place.id, place.name) : [];
  // A state in passing isn't what they ask about: "how long do i have to pay a ticket in ohio". Only live's own rule says when the town is asked for.
  if (place.kind === "state" && !pick && !said && (elsewhere.length || maybeTown(q, left, place.id, place.name))) {
    // "Oak pk IL"
    const full = inFull(q);
    if (full !== q) {
      const names: string[] = [];
      const again = await answered(env, { q: full, last }, async () => false, names);
      if (again.place && again.place.id !== place.id) return onlyUsed(env, { q: full, last }, again, names);
    }
    if (!elsewhere.length)
      return { clean: false, a: { kind: "choose", question: `Which town in ${place.name} do you mean?`, say: strangeTown(q, left, place.id, place.name) && !wary ? `We don’t find one by that name in ${place.name}.` : "Type its name in full, or a ZIP code.", choose: wary ? [] : [{ id: place.id, name: `All of ${place.name}`, link: "/" + place.id }], more: [], ...(wary && { place: a.place }) } };
    return {
      clean: false,
      a: {
        kind: "choose",
        question: `Which ${elsewhere.some((r) => r.kind === "county") ? "place" : "town"} in ${place.name} do you mean?`,
        say: elsewhere.some((r) => r.id.startsWith(place.id + "/")) ? "More than one fits." : `We don’t find one by that name in ${place.name}.`,
        choose: [...(await options(env, elsewhere, (id) => "/" + id)), { id: place.id, name: `All of ${place.name}`, link: "/" + place.id }],
        more: [],
      },
    };
  }
  const was = lastOf(last);
  const moved = was && place.id === was.place ? await newPlace(env, q, left, was.place) : undefined;
  const at = moved ? ((await placeRow(env, moved)) ?? place) : place;
  const list = await offers(env, at.id, q, [...terms, at.name], [topic, was?.topic?.id, asksBudget(q) ? "spending" : undefined], was?.aspect === "change");
  return {
    clean: false,
    a: {
      kind: "unsure",
      question: "We’re not sure what you’re asking.",
      say: list.length ? `About ${at.name} we have:` : `${at.name} has a page with everything we know about it.`,
      offers: list,
      more: [],
      place: moved ? { id: at.id, name: at.name, state: at.state ?? "", link: "/" + at.id } : a.place,
    },
  };
}
const UNITS = "city|town|township|twp|village|borough|county|parish|island|fire|high school|school district|sheriffs? office";
/** "Finish high school" and "red county" name no place, and "house fire in cleveland" names Cleveland. That we don't have a place is said
    when its name is written like one or stands where one does: "Blorville County", "rent in blorville county". */
async function nowhere(env: Databases, q: string, at: Resolution, hint: Hint): Promise<Resolution> {
  // "Who do I call in DC if I live in Albuquerque": Washington is also where Congress is.
  const text = ` ${normalize(q)} `;
  // "DC as in Washington": the other word is only the rest of its name.
  if (/ d ?c /.test(text) && / washington /.test(text) && at.places[0]?.id === "wa") return locate(env.DB_us, "dc", false, hint).then((dc) => ({ ...dc, terms: ["dc", "washington"], said: q }));
  const rest = text.replace(new RegExp(` (?:${UNITS})(?= )| (?:in|to|from) (?:washington|(?:washington )?d ?c)(?= )`, "g"), " ");
  // The town is known, and which of its districts they mean isn't: they are offered.
  if (!at.missing || at.city || at.places.length || rest === text) return at;
  const there = await locate(env.DB_us, rest, false, hint);
  // "Okalahoma city" is close to the state and to its largest city, and they said which.
  const own = there.correction ? there.places.filter((p) => normalize(p.name).endsWith(" city") && / city /.test(text)) : [];
  if (own.length) return { ...there, places: own };
  if (there.places.length && !there.missing) return there;
  const named = [...text.matchAll(new RegExp(` (?:in|of|for|near|at|around) (?:(\\w+) ){1,2}(?:${UNITS})(?= )| (?:${UNITS}) of (\\w+)`, "g"))].map((m) => m[1] ?? m[2]);
  return / \p{Lu}\w+ (?:City|Town|Township|Village|Borough|County|Parish|Island|Fire|High School|School District)\b/u.test(` ${q}`) || named.some((w) => !isWord(w) && !asksAbout(w) && !vocabulary.has(w)) ? at : { places: [], said: q };
}
async function answered(
  env: Databases,
  { q, place, state, typing, pick, said, last }: Typed,
  analysis: () => Promise<boolean>,
  terms: Found = [],
): Promise<Answer> {
  const stop = rules(q);
  if (stop) return answerFrom(env, stop);
  if (notLocal(q) || notPublic(q)) return elsewhere;
  const hint = { place, state };
  if (typing) return whileTyping(env, q, hint);
  const looked = (await townshipOrCounty(env, q)) ?? (await nowhere(env, q, await locate(env.DB_us, aboutWhere(q), false, hint), hint));
  const settling = !!(pick || said);
  const taken = (settling && (await settle(env, q, looked, { pick, said, hint }))) || picked(looked, await homeOf(env, place));
  // "APS", and then "Albuquerque": its schools are that place as well.
  const at = await wider(env, q, taken, hint);
  terms.push(...(looked.terms ?? []), ...(at.terms ?? []));
  if (at.correction) terms.corrected = at.correction;
  if (at.open) terms.open = true;
  if (said && taken.by !== "place") {
    // "The witch one" and "Knob Lick, KY": it isn't asked again as if they had said nothing. Any other words are a new question.
    const more = about(said, { places: [] }, { few: true });
    const reply = describes(said)
      ? tokens(said).length < 12
      : tokens(said).length < 7 && !more.topic && !more.no;
    // "Albuqerque" is close to one that we have. "Hell, Michigan" is no question about Michigan.
    const heard = await locate(env.DB_us, said, false, hint);
    const near = reply && !describes(said) ? heard.places.filter((p) => p.kind !== "state") : [];
    if (near.length && !unclear(heard)) return answered(env, { q, place, state, pick: near[0].id, last }, analysis, terms);
    if (reply && !near.length && (unclear(looked) || looked.maybe?.length))
      return {
        ...(await which(env, q, unclear(looked) ? looked : { ...looked, places: looked.maybe! })),
        say: UNKNOWN_ONE,
      };
    if (reply)
      return describes(said)
        ? { ...(await where(env, q, looked)), say: UNKNOWN_ONE }
        : near.length
          ? which(env, q, { ...heard, places: near })
          : choose(env, { kind: "choose", located: { places: [], missing: /^\W*\d{5}(?:-\d{4})?\W*$/.test(said) ? NO_ZIP : "unknown" } });
    terms.anew = true;
    return answered(env, { q: said, place, state, last }, analysis, terms);
  }
  const was = lastOf(last);
  // "Is that a lot?", and then a tap on the town: the page sends the last answer as it is for that one.
  const again = !!pick && !said && was?.place === pick;
  const before = settling && !again ? undefined : was;
  if (before && withoutAside(q) !== q)
    return answered(env, { q: withoutAside(q), place, state, last }, analysis, terms);
  const next = before && !spanish(tokens(q)) ? await after(env, q, again ? { places: [] } : at, before, analysis, state) : undefined;
  if (next) return next;
  if (spanish(tokens(q))) return inSpanish(env, unclear(at) ? undefined : (at.places[0]?.id ?? place));
  if (whichPlace.words.test(plainly(q).text)) return byAddress;
  // The records of a council and of people in office look for the place themselves, so they get it as an id when the words
  // don't settle it.
  const ran = ranBy(at);
  const noted = (a: Answer): Answer =>
    ran && a.place?.id === at.places[0].id
      ? { ...a, instead: [ran, a.instead].filter(Boolean).join(" ") }
      : a;
  const given =
    isTown(at.places[0]) && !at.pair && (at.places[0].area || (at.by && at.by !== "state"))
      ? at.places[0].id
      : "";
  // "Denver City Council" is Denver's, and Texas has a Denver City. A council's own reading knows that.
  const sits = await inCouncil(env, given ? `${q} in ${given}` : q, place);
  // An empty list of others says that it took one of several. They lead to the same question about their own councils.
  if (sits && !(sits.choose && unclear(at))) {
    const what = /\/ask\/([a-z-]+)/.exec(sits.link ?? "")?.[1];
    const others = sits.choose && what && sits.place?.id === at.places[0]?.id ? at.places.slice(1, 6) : [];
    return noted(
      others.length ? { ...sits, choose: await options(env, others, (id) => linkTo(id, what!)) } : sits,
    );
  }
  const dark = await darkCouncil(env, given ? `${q} in ${given}` : q, place, at);
  if (unclear(at)) return dark ?? which(env, q, at);
  // The place somebody was on, when the question names none.
  const page = !at.places.length && !at.missing && place ? place : undefined;
  // "Whats the county spend", on Cherry Hill's page or after an answer about it.
  const town = page && /\b(?:the|my|our|whole) county\b/i.test(q) ? await open(env, page) : undefined;
  const here = (town && (await countyOf(env, town.place))?.id) ?? page;
  const from = async (id: string) => ({
    ...(await locate(env.DB_us, id)),
    said: at.said,
    by: "place" as const,
    ...(at.school && { school: true as const }),
  });
  const found = here ? await from(here) : at;
  const settled = here ?? given;
  const elected =
    (await asksLegislature(env, settled ? `${q} in ${settled}` : q)) ??
    (await votedInCongress(env, settled ? `${q} in ${settled}` : q));
  if (elected) return noted(elected);
  if (dark) return noted(dark);
  const s = await straight(env, q, { analysis, box: true, located: found });
  if (s?.offer) terms.offer = true;
  if (s?.perState)
    return {
      kind: "choose",
      question: "In which state?",
      say: "We list places for one state at a time. Type a state.",
      choose: [],
      more: [],
    };
  const ofNoPlace = !found.places.length;
  // "And the schools?" after an answer about Tulsa is about Tulsa's schools.
  if (s?.kind === "place" && here && /\bschools?\b/i.test(q)) {
    const town = await open(env, here);
    const district = town && (await schools(env, town));
    if (district && district.id !== here)
      return aboutPlace(env, (await from(district.id)).places[0], [], district.say);
  }
  // Every word was a small one, and it still isn't only a name: "what do most people do for work in Lansing".
  if (s?.kind === "place" && asksMore(s))
    return answerFrom(env, await narrow(env, await open(env, found.places[0].id), found), q);
  if (s && !(ofNoPlace && (s.kind === "choose" || (s.kind === "missing" && !s.missing?.door)))) {
    if (s.kind === "missing" && isLocal(s)) {
      // "Trash pickup in Ohio", and they are in Toledo.
      const town = place?.startsWith(s.book!.id + "/") ? await from(place) : undefined;
      const there = town && (await straight(env, q, { analysis, box: true, located: town }));
      return there ? answerFrom(env, there, q) : whereIn(env, s.book!);
    }
    return answerFrom(env, s, q);
  }
  // "Crime" and "police spending" by themselves get the country's number, with a place to add.
  if (ofNoPlace && s?.topic && !at.maybe && !at.missing && q.split(/\s+/).length < 4) return choose(env, { ...s, located: at });
  if (ofNoPlace) return at.missing ? choose(env, { kind: "choose", located: at }) : where(env, q, at);
  // Hell, Michigan, is a place that people know and no list has. It isn't a question about Michigan.
  const [only] = found.places;
  const left =
    only.kind === "state" && only.id !== "dc" && !s
      ? about(aboutWhere(q), found).leftover.filter((w) => !vocabulary.has(w))
      : [];
  // The unknown name stands right before the state. In "Washington state ferry schedule" nothing does.
  const spoken = ` ${normalize(q)} `;
  const itsName = [normalize(only.name), only.id].find((n) => spoken.includes(` ${n} `));
  const nameFirst =
    !!itsName && !!left.at(-1) && spoken.split(` ${itsName} `)[0].trim().endsWith(left.at(-1)!);
  if (nameFirst && left.length < 3 && tokens(q).length < 6)
    return choose(env, { kind: "choose", located: { places: [], missing: "unknown" } });
  const b = await open(env, found.places[0].id);
  if (!b) return where(env, q, at);
  // A ZIP code by itself asks for its town.
  if (/^\d{5}(?:-\d{4})?$/.test(q)) return aboutPlace(env, found.places[0], found.places.slice(1));
  return answerFrom(env, await narrow(env, b, found), q);
}

/** A short question after an answer: the same subject somewhere else, beside others or over the years. A question with a subject
    of its own is no such question. */
async function after(
  env: Databases,
  q: string,
  at: Resolution,
  last: Last,
  analysis: () => Promise<boolean>,
  state?: string,
) {
  // "How did they vote on the budget?" after who represents Macon.
  if (last.topic?.id === "congress" && /\bvot(?:e|ed|es|ing)\b/i.test(q) && !at.places.length) {
    const who = q.replace(/\b(?:they|them|he|she)\b/i, "the representatives in Congress");
    if (who !== q) return (await votedInCongress(env, `${who} in ${last.place}`)) ?? undefined;
  }
  const heard = about(aboutWhere(q), at, { few: true });
  // "Is it safe for a baby?" and "what did they test for" after the water are about the water, and not about crime or schools.
  const ofWater = last.topic?.id === "water" && /\b(?:safe|drink|test\w*)\b/i.test(q);
  // "The college one in Missouri" says which Columbia, and asks about no college.
  const which = /\b(?:the|that) (?:\w+ ){0,2}(?:one|1)\b/i.test(q);
  const topic = ofWater || which || heard.topic?.id === last.topic?.id ? undefined : heard.topic;
  const { no } = heard;
  const size = tokens(q).length;
  // "Per person?" has the word for all spending in it, and still it is about what was asked before.
  const then =
    size > 16 || (no && no.id !== "everyday") || (topic && size > 5)
      ? undefined
      : await follow(env, q, at, last, !unclear(at), state);
  if (size > 16 || (topic && !(then && /^\W*(?:\w+ ){0,3}per \w+\W*$/i.test(q)))) return;
  if (no && no.id !== "everyday") return;
  // "Unemployment for the whole county" is a whole question again.
  if (!then && heard.topic && !ofWater) return;
  if (then?.which) {
    const ids = then.which;
    const ask = last.topic ? askId(last.topic, last.aspect) : last.no?.id;
    const places = ids.map((one) => ({ id: one, name: "", kind: "" })) as Place[];
    return {
      kind: "choose" as const,
      question: "Which place do you mean?",
      say: UNKNOWN_ONE,
      choose: await options(env, places, (one) => (ask ? linkTo(one, ask) : "/" + one)),
      more: [],
    };
  }
  const id = then?.place ?? last.place;
  if (last.no) {
    // "Who do I call?" after a question about the water is about the water.
    const fresh = !then && size > 4 ? about(aboutWhere(q), at) : undefined;
    if (fresh?.topic) return;
    const b = then?.moved || !at.places.length ? await open(env, id) : undefined;
    return b && answerFrom(env, { ...(await notHeld(env, b, last.no)), others: [] });
  }
  if (!last.topic) return;
  if (!then) {
    if (at.places.length || (/\bschools?\b/i.test(q) && last.topic.up !== "schools")) return;
    // A whole sentence can be a new question that the patterns don't know, and so can "grad rate?". "To who" can't.
    const [heard] = listen(wordsOf(q));
    const fresh = !ofWater && (size > 4 || heard.sure > 0.95) ? about(aboutWhere(q), at) : undefined;
    if ((fresh?.topic && fresh.topic.id !== last.topic.id) || (fresh?.no && fresh.no.id !== "everyday"))
      return;
    // "When are they due?" after a property tax bill, and "is it safe for a baby?" after the water.
    if (size > 8 && !/\b(?:it|its|they|them|that|those|this|there)\b/i.test(q)) return;
    const { b, runs } = await holding(env, id, last.topic);
    if (!b) return;
    const thing = about(`${labelOf(last.topic)} ${q}`, { places: [] }, { few: true }).no;
    if (thing) return answerFrom(env, { ...(await notHeld(env, b, thing)), others: [] });
    return answerFrom(env, {
      kind: "missing",
      book: b,
      topic: last.topic,
      runs,
      missing: {
        id: "narrower",
        what: narrower,
        record: "",
        near: last.topic.id + "-now",
        door: await doorOf(env, b, "narrower"),
      },
    });
  }
  if (then.why) {
    const { b, runs } = await holding(env, id, last.topic);
    return (
      b &&
      answerFrom(env, {
        kind: "missing",
        book: b,
        topic: last.topic,
        runs,
        missing: {
          id: "why",
          what: "",
          says: "The records say how much, and not why.",
          record: "",
          near: last.topic.id + "-now",
          door: undefined,
        },
      })
    );
  }
  if (then.pair) {
    // "Bigger than Denver?" asks how many live there, and the two beside each other would say which one grows faster.
    const size = last.topic.id === "people";
    const told = size ? undefined : await pairOf(env, [id, then.pair], last.topic);
    if (told) return answerFrom(env, { kind: "answer", told, topic: last.topic, aspect: "pair" }, q);
    const theirs = await forPlace(env, then.pair, last.topic, "level", { analysis });
    if (!theirs?.told || theirs.told.lacks || size) return theirs && answerFrom(env, theirs, q);
    theirs.told.instead = ["We can’t compare these two on that.", theirs.told.instead]
      .filter(Boolean)
      .join(" ");
    return answerFrom(env, theirs, q);
  }
  const s = await forPlace(env, id, then.about ? topicOf.get(then.about)! : last.topic, then.aspect, {
    analysis,
  });
  return s && answerFrom(env, s, q);
}

/** Narrower than anything here. */
const narrow = async (env: Databases, book: Book | undefined, located: Resolution): Promise<Straight> => ({
  kind: "missing",
  book,
  located,
  ...(ranBy(located) && { runs: ranBy(located) }),
  others: ["place", "visitor"].includes(located.by ?? "") ? located.places.slice(1) : [],
  missing: {
    id: "narrower",
    what: narrower,
    record: "",
    door: book && (await doorOf(env, book, "narrower")),
  },
});
/** "What do most people do for work in Lansing" has only small words in it, and still asks for more than Lansing. "Tell me
    about Macon" and "hows Boise doing" don't. */
const asksMore = ({ plain }: Straight) =>
  /\b(?:work|working|get|gets|getting|got|gives?|makes?|made|keeps?|call|takes?|turn|uses?|used|happen\w*|need|want|today|tonight|soon|month|week|who|when|why)\b/.test(
    plain?.text ?? "",
  );

/** Everybody's own town has these, and a state doesn't: "trash pickup in Ohio". */
const local = new Set(
  "ballot-return tax-dates repairs permits trash utility-bill traffic school-days school-closings everyday vital-records".split(
    " ",
  ),
);
const isLocal = (s: Straight) =>
  s.book?.kind === "state" && s.book.id !== "dc" && local.has(s.missing?.id ?? "");
const whereIn = (env: Databases, b: Book): Answer => ({
  kind: "choose",
  question: `Where in ${b.name}?`,
  say: "Each town does that itself. Type yours.",
  choose: [],
  more: [],
  ...(placeOf(b) && { place: placeOf(b) }),
});
/** The same question at another place. */
function sameThere(q: string, at: Resolution): (id: string) => string {
  const heard = about(aboutWhere(q), at), { no } = heard;
  // "How fast do police get to Harlan" has no number, and it still is about the police.
  const topic = heard.topic ?? (no ? undefined : normalize(q).split(" ").map((w) => topicOf.get(w)).find((t) => t?.record === "spending"));
  if (topic) return (id) => linkTo(id, askId(topic, topic.overFirst ? "change" : "level"));
  return (id) => (no ? linkTo(id, no.id) : "/" + id);
}
/** A question about a town, and nobody said which. A town whose name is here as a word is offered. */
async function where(env: Databases, q: string, at: Resolution): Promise<Answer> {
  const maybe = at.maybe ?? [];
  const one = at.school && !at.missing;
  return {
    kind: "choose",
    question: one ? "Which town is that school in?" : "Where?",
    say:
      at.missing ??
      (one
        ? "We have the whole district, not one school. Type its town and state."
        : "Type a town and its state, or a ZIP code."),
    choose: maybe.length ? await options(env, maybe, sameThere(q, at)) : [],
    more: [],
  };
}
/** Several places have the name, and nothing says which. Each leads to the same question there. */
async function which(env: Databases, q: string, at: Resolution): Promise<Answer> {
  return {
    kind: "choose",
    question: "Which place do you mean?",
    say:
      at.missing ??
      (at.several
        ? "Your question names more than one."
        : at.loose
          ? "We don’t know that name. This is the closest."
          : at.places.length > 1
            ? at.places.length > 7
              ? MORE
              : NAMES
            : "We know one by that name. If it isn’t yours, add the state."),
    // A county that people call by its bare name takes no other place's room.
    choose: await options(env, at.places.slice(0, 7 + at.places.slice(0, 7).filter((p) => p.kind === "county" && !p.area).length), sameThere(q, at)),
    more: [],
  };
}

/** Questions that no town has an answer to. They get no place, wherever somebody was. */
const notLocal = (q: string) =>
  /\b(?:super bowl|world series|world cup|recipe|joke|poem|song|lyrics|capital of|meaning of life|translate|homework|bitcoin|stock price|who are you|are you (?:a |an )?(?:real|human|robot|bot|ai|person)|what can you do|chatgpt|boil an egg|square root)\b|^\W*(?:hi|hello|hey|yo|thanks|thank you|test|testing|ok|okay|good (?:morning|evening|afternoon))\W*$|^[\d\s+*/().=-]+$/i.test(
    q,
  ) && !/^\W*\d{5}(?:-\d{4})?\W*$/.test(q);
/** Trips, tickets, games and dinner. A town's name is often in them, and still City Hall has nothing to do with it. What a town
    spends on its stadium is another matter. */
const notPublic = (q: string) =>
  /\b(?:flights?|airfares?|airlines?|greyhound|amtrak|megabus|flixbus|train to|bus (?:from|to) [a-z]+|ferry to|hotels?|motels?|airbnbs? (?:in|near)|pizza|deep dish|burgers?|tacos? place|brunch|menu|good (?:place|restaurant|bar)s? to|best (?:restaurants?|bars?|pizza|coffee|bbq|beach|hotel)|museum (?:hours|tickets)|concerts?|movies?|showtimes?|nfl|nba|mlb|nhl|grammys?|grammy|oscars?|kentucky derby|tickets? (?:go )?on sale|(?:browns|panthers|cowboys|lakers|yankees|nationals|bears|eagles|chiefs|packers|steelers) (?:win|won|lose|lost|game|score|tickets?|parking|play)|what time is it|how far (?:is|away|from)|how long is (?:route|the drive)|elevation of|directions to|how do i get to (?!the (?:city|county|town|clerk|court))|fishing good|good fishing|texted (?:me )?back|name for (?:a|an|my) (?:\w+ )?(?:cat|dog|baby|band)|charging cord|wont charge|won.t charge)\b|\bdid (?:the )?(?:\w+ ){1,3}win\b|\bwho won the (?!election|race|vote|primary|mayor|seat|council|county|city|state|governor|bond|levy)|^\W*u up\W*$/i.test(
    q,
  ) &&
  !/\b(?:spen[dt]|spending|budget|tax(?:es|payer\w*)?|cost (?:the )?(?:city|county|taxpayers)|revenue|council|vote[ds]?|permits?|licen[cs]es?|inspect\w*|crimes?|laws?|legal|allowed|ban(?:ned)?|noise|loud)\b/i.test(
    q,
  );
const elsewhere: Answer = {
  kind: "missing",
  question: "That isn’t something we know",
  say: "We know about places: what a town spends, its taxes, its crime, its water and its schools. Ask about yours.",
  missing: { record: "", who: "", url: "", ask: "" },
  more: [],
};

/** The page for addresses says which city, town, village, county and school district a home is in. */
const whichPlace = unheld.find((u) => u.id === "which-place")!;
const byAddress: Answer = {
  kind: "place",
  question: "Which places is your home in?",
  say: "Type your address. The page says which city, town or village, which county and which school district it is in.",
  more: [],
  link: "/address",
};

/** We understand no Spanish yet. So this says that in Spanish and opens the same door. */
async function inSpanish(env: Databases, id?: string): Promise<Answer> {
  const b = id && id !== "us" ? await open(env, id) : undefined;
  return {
    kind: "missing",
    lang: "es",
    question: "Por ahora solo entendemos inglés",
    say: b
      ? `Pregunte en inglés, o visite el sitio web de ${b.name}.`
      : "Pregunte en inglés, con el nombre de su ciudad y su estado.",
    missing: { record: "", who: "", ...(b ? website(b.place) : { url: "" }), ask: "" },
    more: [],
    ...(b && placeOf(b) && { place: placeOf(b) }),
  };
}

/** Half a name or half a question. Nothing slow runs, and nothing is guessed. */
async function whileTyping(env: Databases, q: string, hint: Hint): Promise<Answer> {
  // Only words about a council look there. Otherwise the box would say that we don't have what we have.
  const sits = councilRecord(q) ? await inCouncil(env, q, hint.place) : undefined;
  if (sits) return sits;
  const at = await locate(env.DB_us, aboutWhere(q), false, hint);
  if (at.places.length && !unclear(at) && !at.correction) {
    const s = await straight(env, q, { analysis: async () => false, box: true, located: at });
    if (s?.told) return answerFrom(env, s);
  }
  // "Tole" is the beginning of a name. A sentence isn't.
  const words = tokens(q).length;
  const begun =
    at.places.length || words > 4 ? undefined : await locate(env.DB_us, q, true, hint).catch(() => undefined);
  const order = ["state", "city", "town", "county", "school"];
  const fits = ((begun ?? at).places ?? []).filter((p) => order.includes(p.kind));
  // Three letters are the beginning of too many names. A whole one counts, and so does one in the reader's state.
  const short = q.replace(/[^\p{L}]/gu, "").length < 4;
  const shown = short
    ? fits.filter(
        (p) => normalize(p.name) === normalize(q) || (hint.state && p.id.startsWith(hint.state + "/")),
      )
    : fits;
  const [largest, ...rest] = await asTyped(env, shown, hint);
  return aboutPlace(env, largest, rest);
}

/** Whatever went wrong here, somebody gets a screen, and it begins with the numbers to call. */
const BROKE: Answer = { kind: "unsure", question: "That didn’t work just now.", say: "Try again.", offers: [], more: [] };
const headers = { "Content-Type": "application/json; charset=utf-8", "X-Content-Type-Options": "nosniff" };
export const reply = (data: unknown, status: number, cache: string, more: Record<string, string> = {}) =>
  new Response(JSON.stringify(data), { status, headers: { ...headers, "Cache-Control": cache, ...more } });

/** GET and POST /answer. What somebody typed may be in the address of a GET, so no copy is kept anywhere. */
export async function answer(
  request: Request,
  env: Databases,
  ctx: ExecutionContext,
  { key, analysis }: { key: string; analysis: () => Promise<boolean> },
  body?: Uint8Array,
  /** The state that Cloudflare guesses, for a page that didn't send one. */
  state?: string,
) {
  if (request.method !== "GET" && request.method !== "POST")
    return reply({ error: "Use GET or POST." }, 405, "no-store", { Allow: "GET, POST" });
  const typed = typedIn(
    new URL(request.url),
    request.method === "POST" ? (body ?? new Uint8Array()) : undefined,
  );
  if (!typed) return reply({ error: "Give q with 1 to 300 characters." }, 400, "no-store");
  try {
    const a = await answerTo({ ...env, DB_us: once(env.DB_us) }, { state, ...typed }, analysis);
    const slip = slipped();
    if (slip && a.kind !== "answer" && a.kind !== "urgent")
      return slip === "busy"
        ? reply({ error: LATER }, 429, "no-store", { "Retry-After": "60" })
        : reply({ error: AGAIN }, 503, "no-store");
    // What people ask for and nobody has is counted, also when it only stands under the questions to tap.
    const record = a.kind === "missing" ? a.missing?.record : a.lacks?.record;
    if (record && a.place && !typed.typing) ctx.waitUntil(ask(env, key, { place: a.place.id, record }));
    return reply(a, 200, "no-store", { "Referrer-Policy": "no-referrer" });
  } catch (error) {
    // Everything that came with the question can hold their words, so all of it is taken out of the message.
    ctx.waitUntil(trouble(env.LIVE, "answer", error, typed));
    return reply(BROKE, 200, "no-store", { "Referrer-Policy": "no-referrer" });
  }
}
