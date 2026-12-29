import { askedHeadline, atHeadline } from "./headlines.ts";
import { called, first, topicOf, type Topic } from "./asks.ts";
import { open, type Book } from "./book.ts";
import { publicBase } from "./config.ts";
import { councilPlace, councilRecord } from "./council.ts";
import { councilAt, inCouncil } from "./council-answer.ts";
import type { Databases } from "./data.ts";
import { toTap } from "./tap.ts";
import { inFull, leftIn, newPlace, offers, placeRow, strangeTown, subjectIn, townshipOrCounty, usual, wider, type Offer } from "./careful.ts";
import { rules } from "./guard.ts";
import { GAPS, gapLine, questions } from "../../site/src/country/home.ts";
import { askLine } from "./help.ts";
import { doorOf, website, countyOf } from "./offices.ts";
import { askedOnce } from "./once.ts";
import { ask } from "./live.ts";
import { alarm, asksAnew, FIRST, troubled } from "./alarm.ts";
import { officialPage } from "../../site/src/country/official.ts";
import {
  asksCount,
  helpNow,
  HELP_LINE,
  inSpanish as spanishIn,
  isNeed,
  plainly as plainNeed,
  together,
  type Need,
} from "../../site/src/country/help.ts";
import { isWord, spanish, tokens } from "./evidence.ts";
import {
  begun as nameBegins,
  locate,
  normalize,
  SCHOOLS_OF,
  livedIn,
  teachIn,
  type Hint,
  type Place,
  type Resolution,
  ranBy,
} from "./lookup.ts";
import { asksBudget, budgetOf, fromOwnFile, fromState, ofThatYear } from "./own-file.ts";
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
import { subjects, type Kind } from "./subjects.ts";
import type { Answer } from "../../site/src/country/answer.ts";
import { background, civicFirst } from "../../site/src/country/civic.ts";
import { HOLDS } from "../../site/src/country/holds.ts";
import { counted, listen, wordsOf, type Heard } from "./listen.ts";
import { describes, follow, lastOf, settle, withoutAside, type Last } from "./follow.ts";
import { grades, toldNames, toldShort } from "./levels.ts";
import { trouble } from "./trouble.ts";
import { nothingOn, unheld } from "./unheld.ts";
import { vocabulary } from "./vocabulary.ts";
import { owned, shares } from "./used.ts";
import { periodOf, plainly } from "./wording.ts";
import { spokenOf } from "./spoken.ts";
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
    // "About 22% of its money" is no answer without the word before it.
    more.push({ question: told.question, say: [told.word, told.say].filter(Boolean).join(" "), link: told.link });
  };
  const usual = (id: string): Aspect => (topicOf.get(id)?.overFirst ? "change" : "level");
  const mine = topic ? topicOf.get(topic) : undefined;
  // After a question about schools, schools come first. Charlotte's are run by its county.
  const taught = b.kind !== "school" && !!b.system && (schools || mine?.up === "schools");
  const usually = related ? [] : [...(taught ? first.school : []), ...(first[b.kind] ?? first.city)];
  if (mine) {
    // Nobody in office decides the rent, so the way on from it leads to what somebody does decide.
    if (background(mine.id))
      for (const id of [...(mine.next ?? []), ...usually]) if (!more.length && !background(id)) add(id, usual(id));
    // "Is that a lot?" is what people ask next, so that comes first. The page shows three.
    const subject = subjects.find((s) => s.id === mine.subject);
    if (subject?.kinds.includes(b.kind as Kind) && !unsure(subject.id, b.kind) && aspect !== "compared")
      more.push({
        question: `How does ${b.name} compare on ${subject.name}?`,
        link: linkTo(b.id, askId(mine, "compared")),
      });
    for (const id of (mine.next ?? []).slice(0, 2)) add(id, usual(id));
    add(mine.id, aspect === "change" ? "level" : "change");
  }
  for (const id of civicFirst([...(mine?.next ?? []).slice(2), ...usually], (id) => id)) add(id, usual(id));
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

/** A person gets a page that they can read: the office's own, or else ours about the record. An agent gets the file. */
const pageFor = (source: { url: string; page: string }) => officialPage(source.url) ?? source.page;
const forTold = (t: Told) => ({
  question: t.question,
  ...(t.instead && { instead: t.instead }),
  ...(t.word && { word: t.word }),
  say: t.say,
  ...(t.line && { line: t.line }),
  ...(t.as_of && { as_of: t.as_of }),
  ...(t.unchecked && { unchecked: true as const }),
  ...(t.source && { source: { ...t.source, name: spokenOf(t.source.name), url: pageFor(t.source) } }),
  ...(t.rise && { rise: t.rise }),
  ...(t.steps && { steps: t.steps }),
  ...(t.slip && { slip: t.slip }),
  ...(t.report && { report: t.report }),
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

const UNKNOWN_ONE = "We don’t know which one that is. Its county or a ZIP code says it.";
/** Turns what a question means into what the page draws. */
export async function answerFrom(env: Databases, s: Straight, typed?: string, at?: string): Promise<Answer> {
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
  if (b && typed && topic?.id === "spending" && told?.aspect === "level" && asksBudget(typed)) {
    const budget = await budgetOf(env, b, s.plain?.period);
    if (budget) return budget.answer;
  }
  if (s.kind === "missing" && m) {
    const place = b && placeOf(b, s.located?.runs?.id);
    const title = b ? b.name : "any place";
    const aspect = told?.aspect ?? s.aspect ?? "level";
    // Their words aren't repeated, so a question that is narrower than anything here has only its place.
    const narrow = ["narrower", "everyday"].includes(m.id);
    const later = m.says && topic ? labelOf(topic) : undefined;
    const fits = !narrow || (!!topic && (m.fits || typed === undefined || askedFor(topic, typed)));
    const near = b && m.near && fits ? await closest(env, b.id, m.near, b.system) : undefined;
    const link =
      !b?.main || narrow || m.says
        ? undefined
        : linkTo(b.id, topicOf.has(m.id) ? askId(topicOf.get(m.id)!, aspect) : m.id);
    const no = unheld.find((u) => u.id === m.id);
    const gap = b?.id.includes("/") && GAPS.find((g) => questions(g).includes(m.id));
    const picked = gap && gap.add ? gap : undefined;
    // A county can report several school systems. The smaller one has its own line on the town’s page,
    // so a contribution there must not replace the county-wide one (Asheville and Buncombe County).
    const owner = b && !b.main && picked?.room === "schools" ? at ?? s.located?.places[0]?.id ?? b.id : b?.id;
    const what = no?.what ?? (topic && nameOf(topic)) ?? m.what;
    // Neither the national file's hole nor our own list says no while the state has the number.
    const asked = s.plain?.period;
    const theirs =
      b &&
      (m.id === "ahead"
        ? topic && asked && (await ofThatYear(env, b, topic.id, asked))?.answer
        : await fromState(env, typed, b, { ...m, asked }));
    if (theirs) return theirs;
    // A place's own file can have what no national record does.
    const kept = m.id === "ahead" ? { id: m.id, record: topic?.record ?? "", asked } : { ...m, asked };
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
        record: picked?.record ?? (m.record === "payments" ? "" : m.record),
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
          b && picked ? gapLine(picked, b.kind === "tribe" ? b.name : `${b.name}, ${b.place.stateName}`, owner, b.kind) :
          b && !gap && b.id !== "us" && m.record && m.record !== "payments"
            ? askLine(
                b.id,
                b.kind === "state" ? b.name : `${b.name}, ${b.place.stateName}`,
                m.record,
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
    const then = await ofThatYear(env, b, topic.id, s.plain.period);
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

const KIND: Record<string, string> = { county: "County", school: "School district", state: "State" };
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
    const kind = p.kind === "school" ? ["School district", grades(p)].filter(Boolean).join(" ") : KIND[p.kind] ?? (/^[A-Z][a-z]+(?: Township)?$/.test(p.does) ? p.does : "City");
    const where = p.county && (twice || p.kind === "school") ? ` in ${p.county}` : "";
    const people =
      p.people && p.kind !== "school"
        ? `, ${(p.people < 10_000 ? p.people : Math.round(p.people / 1000) * 1000).toLocaleString("en-US")} people`
        : "";
    return [{ id, name, say: kind + where + people, link: link(id) }];
  });
}

/** Those that have a page here, each once. */
const withPage = <T extends { id: string }>(lived: T[]) => lived.filter((d, i) => d.id.includes("/schools/") && lived.findIndex((o) => o.id === d.id) === i);
/** The subject is clear and the place isn't: the places it could be, or the whole country while they type one. */
async function choose(env: Databases, s: Straight): Promise<Answer> {
  const city = s.located?.city;
  const lived = city ? await livedIn(env.DB_us, city) : undefined, main = (city && (await teachIn(env.DB_us, city))) || [];
  // Every one in which somebody of the town lives. A family in a small one would call the wrong office.
  // The children of Monroe, Massachusetts, go to Florida and to North Adams. Those are towns that run their schools, so the numbers are on their pages.
  const pages = lived ? withPage(lived) : main, near = pages.length || !lived ? pages : lived.filter((d) => d.id && (d.kind === "town" || d.kind === "city"));
  const without = lived?.filter((d) => !near.some((n) => n.id === d.id)) ?? [];
  const places = near.length ? near : (s.located?.places ?? []).filter((p) => p.kind !== "country").slice(0, 6);
  const aspect = s.topic?.overFirst ? "change" : "level";
  const list = await options(env, places, (id) =>
    s.topic ? linkTo(id, askId(s.topic, aspect)) : s.no ? linkTo(id, s.no.id) : "/" + id,
  );
  if (list.length)
    return {
      kind: "choose",
      question: near.length ? "Which school district do you mean?" : "Which place do you mean?",
      say: !near.length ? "More than one fits." : lived ? toldShort(lived) : "Each of these teaches in a part of it.",
      ...(without.length && { line: `Some homes are in ${toldNames(without, "or")}, which ${without.length > 1 ? "have" : "has"} no page here.` }),
      choose: list,
      more: [],
    };
  if (lived)
    return { kind: "choose", question: "Which school district is it?", say: toldShort(lived), line: `They are ${toldNames(lived)}. We have no numbers for them yet.`, choose: [], more: [] };
  // A town that we don't know isn't the whole country.
  if (s.located?.missing)
    return {
      kind: "choose",
      question: "Which place do you mean?",
      ...(city
        ? { say: s.located.missing }
        : {
            say: "We don’t find a city, town, county or school district by that name.",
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

/* By address: /ok/tulsa/ask/crime, /nj/ask/tax-bill/most-counties and /nc/raleigh/ask/roads/nc/durham */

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
  const result = await fromTables(env, path, analysis);
  if (!id || tail || result === "busy" || result?.kind === "answer") return result;
  return (await atHeadline(env, id, name)) ?? result;
}

/** Building the town pages starts with the tables. A previous build's headlines are never evidence. */
export async function fromTables(env: Databases, path: string, analysis?: () => Promise<boolean>): Promise<Answer | "busy" | undefined> {
  const [, id, name, tail] = ADDRESS.exec(path) ?? [];
  if (!id) return;
  const asked = askOf(name);
  const no = unheld.find((u) => u.id === name);
  const elected = name === "legislature";
  if (!asked && !no && !elected) return;
  const known = await env.DB_us.prepare("SELECT id FROM places WHERE id=? AND active=1")
    .bind(id)
    .first<string>("id");
  if (!known) return;
  if (elected) return tail ? undefined : legislatureAt(env, id);
  const sits = no && !asked && (await councilAt(env, id, name, tail));
  if (sits) return sits;
  if (no && !asked && tail) return;
  if (no && !asked) {
    const b = await open(env, id);
    return b && answerFrom(env, await notHeld(env, b, no), undefined, id);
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
  return s && answerFrom(env, s, undefined, id);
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
  /** The box stands on the page of `place`, and the reply stays there. */
  here?: boolean;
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
  const { q, place, state, typing, here, pick, said, last, all, helped, spoke } = given ?? {};
  if (typeof q !== "string" || !q.trim() || q.length > 300) return;
  const id = (v: unknown) => typeof v === "string" && /^(?:[a-z]{2}|tribes)(?:\/[a-z0-9-]+){0,2}$/.test(v);
  if ((place !== undefined && !id(place)) || (pick !== undefined && !id(pick))) return;
  return {
    q: q.trim(),
    place: place as string | undefined,
    ...(typeof state === "string" && /^[a-z]{2}$/.test(state) && { state }),
    typing: [true, 1, "1"].includes(typing as never),
    ...(here === true && place !== undefined && { here }),
    ...(typeof all === "string" && { all: all.slice(0, 2000) }),
    ...(isNeed(helped) && { helped }),
    ...(spoke === "es" && { spoke }),
    ...(typeof pick === "string" && { pick }),
    ...(typeof said === "string" && said.trim() && said.length <= 80 && { said: said.trim() }),
    ...(typeof last === "string" && last.length <= 200 && { last }),
  };
}

const isTown = (p?: Place) => !!p && p.kind !== "state" && p.kind !== "country";
/** Nobody can say which of these places is meant. Then the box asks, and never takes the largest. */
const unclear = (at: Resolution) =>
  !at.pair &&
  (!at.correction || !!at.loose) &&
  (at.loose || at.missing
    ? at.places.length > 0
    : isTown(at.places[0]) && (at.small || (!at.sure && !at.clear && at.places.length > 1)));
/** Whoever was asked which place they mean sends the same words again, with the one they picked. */
function picked(at: Resolution, id?: string): Resolution {
  const on = unclear(at) ? at.places.find((p) => p.id === id) : undefined;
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

/** While "Which place do you mean?" is on the screen, somebody may type anything. The old question in front of it waters it down: after
    "crime in springfield", half of the people in danger got no number of their own. So a reply is heard by itself, too, exactly as if
    it were a new question, and whatever help that brings goes out. A reply that is only the name of a place isn't a cry for help. */
async function heardAlone(env: Databases, asked: Typed, analysis: () => Promise<boolean>): Promise<Answer | undefined> {
  if (asked.typing) return;
  // On a town's page and after an answer the box knows the place, and "someone is breaking in right now" looked like a question about its burglaries.
  if (!asked.said) {
    if ((!asked.place && !asked.last) || !alarm(asked.all ?? asked.q)) return;
    const nowhere = await careful(env, { ...asked, place: undefined, last: undefined, pick: undefined }, analysis);
    return nowhere.kind === "urgent" ? nowhere : undefined;
  }
  // The page may send a place that it guessed from the words. A place that somebody tapped comes without any.
  const alone = { q: asked.said, state: asked.state, helped: asked.helped, spoke: asked.spoke };
  if (!alarm(asked.said) && !rules(asked.said) && !plainNeed(asked.said)) return;
  // "The other one in Maine" only says where.
  const where = asked.said.replace(/^\W*(?:no\W+|i (?:mean|meant)\W+)?(?:the\s+)?(?:(?:other|big|little|small)\s+)?(?:(?:one|city|town|township|village|county)\s+)?(?:(?:in|near|by|from|of)\s+)?/i, "");
  if (!where || (await nameBegins(env.DB_us, where, asked.state)).whole) return;
  const a = await careful(env, alone, analysis);
  return a.kind === "urgent" ? a : undefined;
}

/** Whoever is in trouble gets a number to call before anything else. In doubt it stands over the answer, and then nothing there
    says "We don't have it". An answer that uses every word of a question stands first, with one line below it when the subject
    is close: "how many people are homeless". And an answer that leaves a word over is none (careful.ts). */
export async function answerTo(
  env: Databases,
  asked: Typed,
  analysis: () => Promise<boolean>,
): Promise<Answer> {
  env = askedOnce(env);
  const a = await lastWords(env, asked, analysis, (await heardAlone(env, asked, analysis)) ?? (await careful(env, asked, analysis)));
  // Without an answer the screen begins with the numbers to call, in the language of the message.
  return a.kind !== "answer" && !a.lang && spanishIn(asked.all ?? asked.q) ? { ...a, es: true } : a;
}
/** A number to call stands on the screen, and somebody writes about another danger: "theres a guy w a gun", after their husband. What the last words
    say by themselves comes first, and no number from before gets lost. "Ok thanks" says nothing, so the help stays as it was. */
async function lastWords(env: Databases, asked: Typed, analysis: () => Promise<boolean>, a: Answer): Promise<Answer> {
  const { helped } = asked;
  if (!helped || asked.typing || !a.help) return a;
  const alone = { ...asked, helped: undefined, spoke: undefined };
  const own = a.help.need !== helped ? a : ((await heardAlone(env, alone, analysis)) ?? (await careful(env, alone, analysis)));
  return own.help && own.help.need !== helped ? together(own, [helped], own.lang === "es") : a;
}
/** How much the box says by itself: "free", "careful" (careful.ts), and otherwise nothing but questions to tap (tap.ts). */
const boxOf = (env: Databases) => {
  const { BOX } = env as { BOX?: string };
  return BOX === "free" || BOX === "careful" ? BOX : "tap";
};
async function careful(env: Databases, asked: Typed, analysis: () => Promise<boolean>): Promise<Answer> {
  const typed = { ...asked, q: owned(asked.q) };
  const words = typed.all ?? typed.q;
  const plain = plainNeed([words, typed.said].filter(Boolean).join(". "));
  // "Ok we are outside, what was the number": the help stays until somebody clearly asks something else.
  if (typed.helped && !plain && !asksAnew(typed.q))
    return helpNow(typed.helped, typed.spoke === "es" || spanishIn(words));
  const heard = alarm([words, typed.said].filter(Boolean).join(". "));
  // With questions to tap, every other screen begins with the calm line. So the ear speaks up only when it is sure: at 0.9 it
  // was wrong once in 900 ordinary questions.
  const tap = boxOf(env) === "tap";
  if (heard?.sure && (plain || heard.p >= (typed.typing ? (tap ? 0.9 : 0) : 0.97))) return helpNow(heard.need, heard.es);
  if ((tap || !typed.typing) && !typed.said && (!heard || heard.p < 0.9)) {
    const picked = await askedHeadline(env, typed.q, typed.pick ?? typed.place);
    if (picked && tap) return toTap(env, { q: typed.q, pick: picked.place.id }, picked, [], typed.typing);
    if (picked) return heard ? { ...picked, below: HELP_LINE[heard.es ? "es" : "en"] } : picked;
  }
  if (!typed.typing && !typed.said && !typed.pick) typed.q = await finished(env, typed.q, typed.state);
  const terms: string[] = [];
  if (typed.here && !(heard && heard.p >= 0.9)) return onItsPage(env, typed, analysis, !heard);
  const got = await answered(env, typed, analysis, terms);
  if (typed.typing || got.kind === "urgent") return got;
  const { a, clean } = await onlyUsed(env, typed, got, terms);
  if (tap) return heard && !clean && heard.p >= 0.9 ? helpNow(heard.need, heard.es) : toTap(env, typed, a, terms);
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
/** What half a word on the page of a place is the beginning of: "polic", "who is on the counc". */
const SUBJECTS = [...new Set([...HOLDS.flatMap((h) => h.words.split(" ")), ..."council mayor elections trash garbage permits library minutes meetings debt graduation".split(" ")])];
function whole(q: string): string {
  const last = /[a-z]{3,}$/i.exec(q)?.[0].toLowerCase();
  const word = last && !SUBJECTS.includes(last) && !isWord(last) && SUBJECTS.find((w) => w.startsWith(last));
  return word ? q.slice(0, -last!.length) + word : q;
}
/** Whom to hold a sentence to on the page of a place, when a name in it could be a town elsewhere and nothing says which: "does anyone plow tipp hill" in
    Syracuse isn't about Tipp City in Ohio, and "the southside" of Paducah isn't in Alabama. Only in a whole sentence and only for a small town, because
    "is hartford broke" on the page of Bend never gets Bend's numbers. That town is offered below. */
async function heldTo(env: Databases, q: string, at: Resolution, place?: string): Promise<string | undefined> {
  // Whoever may need help is heard once without any place (heardAlone).
  // And "moving to Mendota" on the page of Mendota names nobody else.
  if (!place || at.places[0]?.id === place || at.pair || at.loose || at.correction) return;
  // "What are they filming by forsyth" is a park in Savannah, and Forsyth is a town 160 miles away. A name after such a word is a spot in this town,
  // or where somebody says they would go: "or do i just move to belgrade".
  const spot = at.by === "place" && at.places.length && (at.terms ?? []).some((t) => new RegExp(`\\b(?:by|near|at|to|past|off|around|behind|under|along|next to) (?:the )?${normalize(t)}\\b`).test(normalize(q)));
  // "Average rent reno 2019 compared to now. need to show my brother in vegas he is wrong" names the town of this page.
  const [state, tail = ""] = place.split("/"), name = tail.replaceAll("-", " ").replace(/ (?:town|township|village|borough)$/, "");
  if (name && at.by !== "state" && tokens(q).length > 6 && ` ${normalize(q)} `.includes(` ${name} `) && at.places.length && !at.places.some((p) => p.id.startsWith(place) || normalize(p.name).includes(name))) return place;
  if (!spot && (at.by || at.sure || at.clear)) return;
  // "Does the township do anything about deer" names none, and "crime in Xyzville" does.
  // "What year did they tear down Buick City" doesn't say in which town, either.
  const names = /\b(?:in|of|for|from) (?!the\b|my\b|our\b|this\b|an?\b|here\b)[a-z]{4}/i.test(q);
  if (!at.places.length) return at.missing && (/\bthe (?:city|town|village|township|borough|county)\b/i.test(q) || (tokens(q).length > 6 && !names)) ? place : undefined;
  // "Can the kids read in dayton schools": four states have them, and one is this town's.
  const own = at.places.find((p) => p.kind === "school" && p.id.startsWith(state + "/") && ` ${normalize(p.name)} `.startsWith(` ${name} `));
  if (own) return own.id;
  if (tokens(q).length < 7 || !at.places.every((p) => p.kind === "city" || p.kind === "town" || p.area)) return;
  // "Lincoln Park" is also a corner of a county in Colorado, and then only the people of that corner count.
  const towns = at.places.filter((p) => !p.area).map((p) => p.id), most = await env.DB_us.prepare("SELECT max(population) n FROM places WHERE id IN (SELECT value FROM json_each(?))").bind(JSON.stringify(towns)).first<number>("n");
  return Math.max(most ?? 0, ...at.places.map((p) => p.area?.people ?? 0)) < 50_000 ? place : undefined;
}
/** How near what we hold is to somebody's words: 2 is what they asked, 1 the closest we have, and 0 something else. One shared word, such as "street", once
    brought up four questions about other things, and nothing said that we don't have an answer. The numbers are from 916 written questions with a known
    subject. Of 275 that we hold, 4 aren't heard, and of 641 that we lack, 12 are taken for one we hold. */
function nearness(q: string, words: string[], heard: Heard[], { topic, no, leftover }: ReturnType<typeof about>, other: number): 0 | 1 | 2 {
  const mine = heard.filter((h) => counted.has(h.id)), [most] = mine;
  // "Population of Dayton going up?" and "what can you tell me about Dayton": nothing but the name is left over.
  const all = !no && !leftover.some((w) => words.includes(w)), agree = !no && !!topic && most.id === topic.id;
  // What we hold is from last year, and "is the water ok to drink today or are we still boiling" isn't answered by it, however well it is heard.
  if (most.sure >= 0.9 && !(most.id === "water" && TODAY.test(q))) return 2;
  // A pattern for all spending can hide what the ear hears, "budget for paving".
  if (!TODAY.test(q) && !no && (all || most.sure >= 0.7 || (agree && most.sure >= 0.35) || (WIDE.test(topic?.id ?? "") && most.sure >= 0.4))) return 2;
  if (most.sure >= (no ? 0.6 : 0.25) || all) return 1;
  if (no) return 0;
  return (!!topic && other < 0.5 && mine.reduce((n, h) => n + h.sure, 0) >= 0.05) || (most.sure >= 0.08 && (agree || shares(q, most.id) > 0)) ? 1 : 0;
}
const WIDE = /^(?:spending|biggest|property-tax|people|debt)$/;
const TODAY = /\b(?:today|tonight|tonite|right now|this morning|last nite|last night|tomorrow|yesterday)\b/i;
/** True also where we have it and didn't hear it. */
export const NO_ANSWER = "We found no answer to that here.";
export const CLOSEST = "We don’t have exactly that.";
const VOTES = /\b(?:vot(?:e[ds]?|ing)|council|commission\w*|decid\w*|approv\w*|pass(?:ed|es)?)\b/i;
/** The reply for the box on the page of a place, which stays there: our own questions, what we don't have, and the one page that has exactly
    what they asked. The list shows what Enter would, so the same reading makes both. */
async function onItsPage(env: Databases, typed: Typed, analysis: () => Promise<boolean>, calm: boolean): Promise<Answer> {
  const { typing } = typed, place = typed.place!, q = whole(typed.q);
  const words = normalize(q).split(" "), terms: string[] = [], asked = { ...typed, q, typing: false, state: undefined }, { pick } = typed;
  const names = typing && tokens(q).length < 5 ? whileTyping(env, typed.q, { state: place.split("/")[0] }) : undefined;
  // "Council" is a town in Idaho, and "Parks" one in Arizona. Here they are the ones of this place.
  const plain = about(q, { places: [] }, { few: true }), subject = plain.leftover.length ? undefined : (plain.topic ?? plain.no);
  const bare = words.every((w) => SUBJECTS.includes(w) || /^(?:the|our|my|city|town|county|local)$/.test(w));
  // The page says where they are asking about. Where the reader seems to be doesn't: from Ohio, "tipp hill" on the page of Paducah was Tipp City, Ohio.
  const at = await locate(env.DB_us, aboutWhere(q), false, { place }), hear = (pick?: string) => answered(env, { ...asked, pick }, typing ? async () => false : analysis, terms);
  let to = pick ?? (await heldTo(env, q, at, place)), a = await hear(to), clean = false;
  const bared = bare && subject && a.place?.id !== place && /^(?:place|choose)$/.test(a.kind) ? await fromTables(env, linkTo(place, subject.id)) : undefined;
  if (bared && bared !== "busy") [a, clean] = [bared, true];
  else if (a.kind !== "urgent") {
    ({ a, clean } = await onlyUsed(env, { ...asked, pick: to }, a, terms));
    // "Can u get a job at 15 in idaho", on the page of Boise.
    if (a.kind === "choose" && !to && at.places[0] && at.places[0].id === place?.split("/")[0]) ({ a, clean } = await onlyUsed(env, { ...asked, pick: (to = place) }, await hear(place), terms));
  }
  // "Schools" is a whole district, and its page would lead away from here.
  const taught = a.kind === "place" && /^(?:the |our |my )?schools?$/i.test(q) ? a.place : undefined;
  const shown: Answer = taught
    ? { kind: "unsure", question: `About ${taught.name} we have:`, say: "", offers: await usual(env, taught.id, "school"), more: [], place: taught }
    : await toTap(env, { q, pick: to }, a, terms, typing);
  if (shown.kind !== "unsure" || !shown.place) return shown;
  // "Police" by itself can be their number, their pay or what they cost, so it gets the questions. When there are none, it opens what says that.
  const near = shown.offers?.length && !(shown.lacks && (await toTap(env, { q, pick: to }, a, terms, true)).offers?.length === 0);
  const own = (link?: string) => (link?.includes("/ask/") && !periodOf(q) && (!near || tokens(q).length > 1) ? link : undefined);
  let fits = calm && clean && (a.kind === "answer" || a.kind === "missing") ? own(a.link) : undefined;
  let { lacks } = shown;
  // "City council" on the page of a county that has the names of its board.
  const held = lacks && (await fromTables(env, lacks.link));
  const kept = held && held !== "busy" && held.kind === "answer" ? held : undefined;
  if (kept) {
    shown.offers = [{ question: kept.question, link: lacks!.link }, ...(near ? shown.offers! : [])].slice(0, 4);
    lacks = undefined;
    if (calm) fits = own(kept.link);
  }
  // "When is the next election": the ear heard voting, and the words themselves say what we don't have.
  const no = a.kind === "unsure" && !lacks ? plain.no : undefined;
  const gone = no && unheld.includes(no) ? await fromTables(env, linkTo(shown.place.id, no.id)) : undefined;
  if (gone && gone !== "busy" && gone.kind === "missing" && gone.link) {
    lacks = { question: gone.question, link: gone.link };
    if (calm && !(await leftIn(env, q, gone, terms)).left.length) fits = own(gone.link);
  }
  // Nothing we have is near their words. What says that we don't have it claims nothing, so it opens.
  if (!fits && calm && lacks && !near) fits = own(lacks.link);
  const here = shown.place, left = wordsOf(q, [...terms, here.name]), all = listen(left), ear = all.find((h) => !counted.has(h.id) && h.id !== "none")!;
  const first = (o: Offer) => { shown.offers = [o, ...(shown.offers ?? []).filter((x) => x.link !== o.link)].slice(0, 4); };
  // What their words name for sure stands first: "do I still have to pay property taxes", asked by a disabled veteran, is about veterans.
  const about1 = plain.topic && !plain.no ? shown.offers?.find((o) => subjectIn(o.link) === plain.topic!.id) : undefined;
  const direct = !about1 && plain.topic && !plain.no ? await fromTables(env, linkTo(here.id, plain.topic.id)) : undefined;
  const named = about1 ?? (direct && direct !== "busy" && direct.kind === "answer" && direct.link ? { question: direct.question, link: direct.link } : undefined);
  if (named && !clean) first(named);
  // The ear alone. What isn't a subject of ours can be here, too: council votes in Seattle.
  const ears = ear.sure >= 0.6 && (ear.id === "decisions" ? VOTES.test(q) : !named) && !lacks?.link.endsWith("/" + ear.id) ? await fromTables(env, linkTo(here.id, ear.id)) : undefined;
  const there = ears && ears !== "busy" && ears.link ? { question: ears.question, link: ears.link, held: ears.kind === "answer" } : undefined;
  if (there?.held) {
    // Fresno's one vote about the budget stays before all of its votes.
    if (!shown.offers?.some((o) => o.link.startsWith(there.link))) first({ question: there.question, link: there.link });
    if (calm && !fits) fits = own(there.link);
  }
  const how = taught || there?.held || kept || (clean && a.kind === "answer") ? 2 : Math.min(nearness(q, left, all, plain, ear.sure), plain.topic && !plain.no && !named ? 1 : 2);
  if (how === 1 && !typing) Object.assign(shown, { question: CLOSEST, say: `The closest about ${here.name}:` });
  if (!how) {
    // "Local laws" is true for a limit on rents, and "Rent rules" says it better. Where every word was used, the words stand.
    if (there && !fits && ear.sure >= (lacks ? 0.85 : 0.9)) lacks = { question: there.question, link: there.link };
    // It opens by itself where the words and the ear agree on what we don't have.
    if (!fits && calm && lacks?.link.endsWith("/" + ear.id) && (plain.no || ear.sure >= 0.95) && tokens(q).length > 1 && !periodOf(q)) fits = lacks.link;
    // What shares a word with theirs stays, and then comes what people ask first.
    const close = (shown.offers ?? []).filter((o) => shares(q, subjectIn(o.link) ?? "") > 0).slice(0, 2), most = typing ? [] : await usual(env, here.id, (await placeRow(env, here.id))?.kind);
    Object.assign(shown, { none: true, question: NO_ANSWER, say: `About ${here.name} we have:`, offers: typing ? [] : [...close, ...most.filter((o) => !close.some((c) => c.link === o.link))].slice(0, 4) });
  }
  // The town elsewhere that the name could be. An answer about this one doesn't open by itself then.
  if (to && to === place && !pick && at.places.length && isTown(at.places[0])) {
    if (fits !== lacks?.link) fits = undefined;
    shown.choose = (await options(env, at.places.slice(0, 3), (id) => "/" + id)).map(({ id, name, link }) => ({ id, name, link }));
  }
  const found = await names, begins = (name: string) => normalize(name).startsWith(normalize(typed.q));
  const towns = (found?.kind === "place" && found.place ? [{ ...found.place, say: "" }, ...(found.choose ?? [])] : [])
    .filter((p) => p.id !== place && begins(p.name) && !(bare && p.id.includes("/schools/")))
    .slice(0, 4);
  return { ...shown, lacks, ...(fits && { fits }), ...(towns.length && { towns }) };
}
/** Lets only an answer through that uses every word that carries a meaning. */
async function onlyUsed(
  env: Databases,
  { q, pick, said, last }: Typed,
  a: Answer,
  terms: string[],
): Promise<{ a: Answer; clean: boolean }> {
  // BOX=free lets what the listener hears stand, though a word is left over. Anything else is careful.
  if (boxOf(env) === "free") return { a, clean: false };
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
  if (place.kind === "state" && !pick && !said && strangeTown(q, left, place.id, place.name)) {
    // "Oak pk IL"
    const full = inFull(q);
    if (full !== q) {
      const names: string[] = [];
      const again = await answered(env, { q: full, last }, async () => false, names);
      if (again.place && again.place.id !== place.id) return onlyUsed(env, { q: full, last }, again, names);
    }
    return {
      clean: false,
      a: {
        kind: "choose",
        question: `Which town in ${place.name} do you mean?`,
        say: "Type its name in full, or a ZIP code.",
        choose: [],
        more: [],
      },
    };
  }
  const was = lastOf(last);
  const moved = was && place.id === was.place ? await newPlace(env, q, left, was.place) : undefined;
  const at = moved ? ((await placeRow(env, moved)) ?? place) : place;
  const list = await offers(env, at.id, q, [...terms, at.name], [topic, was?.topic?.id], was?.aspect === "change");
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
async function answered(
  env: Databases,
  { q, place, state, typing, pick, said, last }: Typed,
  analysis: () => Promise<boolean>,
  /** What the place was found by, for whoever weighs the words afterwards. */
  terms: string[] = [],
): Promise<Answer> {
  const stop = rules(q);
  if (stop) return answerFrom(env, stop);
  if (notLocal(q) || notPublic(q)) return elsewhere;
  const hint = { place, state };
  if (typing) return whileTyping(env, q, hint);
  const looked = (await townshipOrCounty(env, q)) ?? (await locate(env.DB_us, aboutWhere(q), false, hint));
  const settling = !!(pick || said);
  const at = await wider(
    env,
    q,
    (settling && (await settle(env, q, looked, { pick, said, hint }))) || picked(looked, place),
    hint,
  );
  terms.push(...(looked.terms ?? []), ...(at.terms ?? []));
  if (said && at.by !== "place") {
    // "The witch one" and "Knob Lick, KY": it isn't asked again as if they had said nothing. Any other words are a new question.
    const more = about(said, { places: [] }, { few: true });
    const reply = describes(said)
      ? tokens(said).length < 12
      : tokens(said).length < 7 && !more.topic && !more.no;
    if (reply && (unclear(looked) || looked.maybe?.length))
      return {
        ...(await which(env, q, unclear(looked) ? looked : { ...looked, places: looked.maybe! })),
        say: UNKNOWN_ONE,
      };
    if (reply)
      return describes(said)
        ? { ...(await where(env, q, looked)), say: UNKNOWN_ONE }
        : choose(env, { kind: "choose", located: { places: [], missing: "unknown" } });
    return answered(env, { q: said, place, state, last }, analysis, terms);
  }
  const before = settling ? undefined : lastOf(last);
  if (before && withoutAside(q) !== q)
    return answered(env, { q: withoutAside(q), place, state, last }, analysis, terms);
  const next = before && !spanish(tokens(q)) ? await after(env, q, at, before, analysis, state) : undefined;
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
  if (ofNoPlace && s?.topic && !at.maybe && !at.missing && q.split(/\s+/).length < 4) return choose(env, s);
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
  const { topic, no } = about(aboutWhere(q), at);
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
  // The schools of a town that several districts share: all of them, and who lives in which in one line.
  const lived = at.city ? await livedIn(env.DB_us, at.city) : undefined, near = lived && withPage(lived);
  if (lived && near?.length)
    return { kind: "choose", question: "Which school district do you mean?", say: toldShort(lived), choose: await options(env, near, sameThere(q, at)), more: [] };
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
            ? "More than one has that name."
            : "We know one by that name. If it isn’t yours, add the state."),
    choose: await options(env, at.places.slice(0, 7), sameThere(q, at)),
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
      ? `Por eso no podemos responder a su pregunta. Pregunte en inglés, o visite el sitio web de ${b.name}.`
      : "Por eso no podemos responder a su pregunta. Pregunte en inglés, con el nombre de su ciudad y su estado.",
    missing: { record: "", who: "", ...(b ? website(b.place) : { url: "" }), ask: "" },
    more: [],
    ...(b && placeOf(b) && { place: placeOf(b) }),
  };
}

/** Somebody pressed Enter before the name was finished: "mercer islan". Only a few words that are nothing but the beginning of a
    name count, so "school b" and "help me" stay what they are. */
async function finished(env: Databases, q: string, state?: string): Promise<string> {
  const words = normalize(q).split(" ");
  if (words.length < 2 || words.length > 4 || lettersIn(q) < 6 || /[?\d]/.test(q)) return q;
  const { places, whole } = await nameBegins(env.DB_us, q, state), [first] = places;
  if (whole || !first || !normalize(first.area?.name ?? first.name).startsWith(words.join(" "))) return q;
  return `${first.area?.name ?? first.name}, ${first.id.slice(0, 2).toUpperCase()}`;
}
const lettersIn = (q: string) => q.replace(/[^\p{L}]/gu, "").length;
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
  // "Mercer islan" has Mercer in it, and is the beginning of Mercer Island.
  // "The co" and "why a" begin a question more often than a name, and "city" and "count" are no names at all.
  const vague = /^(?:(?:the|why|what|who|how|is|are|my|our) \S{0,3}|city|coun\w*|town\w*)$/.test(normalize(q));
  const starts = words > 4 || vague || at.by === "state" ? undefined : await nameBegins(env.DB_us, q, hint.state ?? hint.place?.split("/")[0]);
  const towns = starts?.whole || lettersIn(q) < 4 ? [] : (starts?.places ?? []).filter((p) => p.kind !== "district");
  // "Seattle public" can go on with schools, and with a library.
  if (towns.length && towns[0].kind !== "school") {
    const [first, ...more] = towns, own = await asTyped(env, [first], hint);
    return aboutPlace(env, own[0], [...own.slice(1), ...more.filter((p) => !own.some((o) => o.id === p.id))]);
  }
  const begun =
    at.places.length || words > 4 ? undefined : await locate(env.DB_us, q, true, hint).catch(() => undefined);
  const order = ["state", "city", "town", "county", "school"];
  const fits = ((begun ?? at).places ?? []).filter((p) => order.includes(p.kind));
  // Three letters are the beginning of too many names. A whole one counts, and so does one in the reader's state.
  const short = lettersIn(q) < 4;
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
    const a = await answerTo(env, { state, ...typed }, analysis);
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
