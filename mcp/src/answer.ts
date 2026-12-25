import { called, first, topicOf, type Topic } from "./asks.ts";
import { open, type Book } from "./book.ts";
import { publicBase } from "./config.ts";
import { councilPlace, councilRecord } from "./council.ts";
import { councilAt, inCouncil } from "./council-answer.ts";
import type { Databases } from "./data.ts";
import { guard } from "./guard.ts";
import { askLine } from "./help.ts";
import { ask } from "./live.ts";
import { spanish, tokens } from "./evidence.ts";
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
import { fromOwnFile, fromState } from "./own-file.ts";
import { asksLegislature, legislatureAt, votedInCongress } from "./members-answer.ts";
import {
  askId,
  askOf,
  closest,
  forPlace,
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
import { trouble } from "./trouble.ts";
import { unheld } from "./unheld.ts";
import { vocabulary } from "./vocabulary.ts";
import { whoHas } from "./who.ts";
import { plainly } from "./wording.ts";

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
    for (const id of (mine.next ?? []).slice(0, 2)) add(id, usual(id));
    add(mine.id, aspect === "change" ? "level" : "change");
    const subject = subjects.find((s) => s.id === mine.subject);
    if (subject?.kinds.includes(b.kind as Kind) && aspect !== "compared")
      more.push({
        question: `How does ${b.name} compare on ${subject.name}?`,
        link: linkTo(b.id, askId(mine, "compared")),
      });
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
/** "Voter registration in Utica" without a place. */
const bare = (s: string) => s.replace(/ (?:in|of|for|against)$/, "");
const nameOf = (t: Topic) => `${called[t.id] ?? subjects.find((x) => x.id === t.subject)?.name ?? "that"} in`;
const theHouse = {
  name: "The U.S. House",
  url: "https://www.house.gov/representatives/find-your-representative",
};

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
const forTold = (t: Told) => ({
  question: t.question,
  ...(t.instead && { instead: t.instead }),
  ...(t.word && { word: t.word }),
  say: t.say,
  ...(t.line && { line: t.line }),
  ...(t.as_of && { as_of: t.as_of }),
  ...(t.source && { source: { ...t.source, name: spokenOf(t.source.name) } }),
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

/** Turns what a question means into what the page draws. */
export async function answerFrom(env: Databases, s: Straight, typed?: string): Promise<Answer> {
  if (s.kind === "urgent")
    return { kind: "urgent", question: "Is somebody in danger?", say: s.say!, more: [] };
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
  if (s.kind === "missing" && m) {
    const place = b && placeOf(b, s.located?.runs?.id);
    const title = b ? b.name : "any place";
    const aspect = told?.aspect ?? s.aspect ?? "level";
    // Their words aren't repeated, so a question that is narrower than anything here has only its place.
    const mine = m.what === narrower;
    const fits = !mine || (!!topic && askedFor(topic, typed ?? ""));
    const near = b && m.near && fits ? await closest(env, b.id, m.near, b.system.split(" ")[0]) : undefined;
    const link = !b?.main
      ? undefined
      : m.id === "narrower"
        ? undefined
        : linkTo(b.id, topicOf.has(m.id) ? askId(topicOf.get(m.id)!, aspect) : m.id);
    // What was asked is narrower than anything here, and their words aren't repeated.
    const no = unheld.find((u) => u.id === m.id);
    const what = no?.what ?? (topic && nameOf(topic)) ?? m.what;
    // Neither the national file's hole nor our own list says no while the state has the number.
    const theirs = b && (await fromState(env, typed, b, m));
    if (theirs) return theirs;
    // A place's own file can have what no national record does.
    const own = b && !told ? await fromOwnFile(env, typed, b, m, link) : undefined;
    if (own) return own;
    const itself = !told && (mine || no?.itself);
    const has = b
      ? await whoHas(
          env,
          b,
          no?.who ?? (m.id === "congress" ? theHouse : "place"),
          m.record,
          m.id,
          no?.schools,
        )
      : { who: m.keeper?.name ?? "", url: m.keeper?.url ?? "" };
    // Somebody was in one place of that name, so the others stay one step away.
    const instead = [s.runs, told?.instead].filter(Boolean).join(" ");
    const choose = b
      ? await options(env, (s.others ?? []).slice(0, 5), (id) =>
          topic ? linkTo(id, askId(topic, aspect)) : no ? linkTo(id, no.id) : "/" + id,
        )
      : [];
    return {
      kind: "missing",
      ...(told
        ? forTold(told)
        : {
            question: itself
              ? b
                ? `That’s one for ${b.kind === "country" ? "the federal government" : title} itself`
                : elsewhere.question
              : upper(b ? `${no?.title ?? what} ${title}` : bare(no?.title ?? what)),
            say: itself
              ? "We don’t have an answer to that."
              : no?.says
                ? no.says(b && title)
                : `We don’t have ${b ? `${what} ${title}` : bare(what)}.`,
          }),
      ...(instead && { instead }),
      missing: {
        record: m.record === "payments" ? "" : m.record,
        ...has,
        ...(b &&
          !told &&
          (!has.url || no?.seek) && {
            find: `${b.name} ${b.kind === "state" ? "" : b.place.stateName} ${itself ? "official website" : (no?.seek ?? bare(what).replace(/^the /, ""))}`.replace(
              /\s+/g,
              " ",
            ),
          }),
        ...(m.say && { note: m.say }),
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
  return aboutPlace(env, s.located?.places[0], s.others, s.runs);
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
  const teach = city ? await teachIn(env.DB_us, city) : [];
  // Without a list of who teaches there, the largest districts of the county.
  const near = teach.length
    ? teach
    : city
      ? (
          await env.DB_us.prepare(
            `SELECT p.id,p.name,p.kind FROM places p JOIN places c ON c.id=? WHERE p.kind='school' AND p.state=c.state AND p.active=1
            AND c.county<>'' AND instr('|'||p.county||'|','|'||(SELECT id FROM places WHERE id IN (SELECT value FROM json_each('["'||replace(c.county,'|','","')||'"]')) ORDER BY population DESC LIMIT 1)||'|')>0
            ORDER BY p.population DESC,p.id LIMIT 6`,
          )
            .bind(city)
            .all<Place>()
        ).results
      : [];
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
      say: teach.length
        ? "Each of these teaches in a part of it."
        : near.length
          ? "These are the largest in that county."
          : "More than one fits.",
      choose: list,
      more: [],
    };
  // A town that we don't know isn't the whole country.
  if (s.located?.missing)
    return {
      kind: "choose",
      question: "Which place do you mean?",
      say: "We don’t find a city, town, county or school district by that name.",
      line: "Some places that people know by name, such as The Villages in Florida, have no city government. Their county is here.",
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
  const { q, place, state, typing } = given ?? {};
  if (typeof q !== "string" || !q.trim() || q.length > 300) return;
  if (
    place !== undefined &&
    (typeof place !== "string" || !/^(?:[a-z]{2}|tribes)(?:\/[a-z0-9-]+){0,2}$/.test(place))
  )
    return;
  return {
    q: q.trim(),
    place: place as string | undefined,
    ...(typeof state === "string" && /^[a-z]{2}$/.test(state) && { state }),
    typing: [true, 1, "1"].includes(typing as never),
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
  const own = no && (await councilPlace(env, q).catch(() => undefined));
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

export async function answerTo(
  env: Databases,
  { q, place, state, typing }: Typed,
  analysis: () => Promise<boolean>,
): Promise<Answer> {
  const stop = guard(q);
  if (stop) return answerFrom(env, stop);
  if (notLocal(q)) return elsewhere;
  const hint = { place, state };
  if (typing) return whileTyping(env, q, hint);
  const at = picked(await locate(env.DB_us, aboutWhere(q), false, hint), place);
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
  const here = !at.places.length && !at.missing && place ? place : undefined;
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
  const ofNoPlace = !found.places.length;
  // Every word was a small one, and it still isn't only a name: "what do most people do for work in Lansing".
  if (s?.kind === "place" && asksMore(s))
    return answerFrom(env, narrow(await open(env, found.places[0].id), found), q);
  if (s && !(ofNoPlace && (s.kind === "choose" || (s.kind === "missing" && !s.missing?.keeper)))) {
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
  const said = ` ${normalize(q)} `;
  const itsName = [normalize(only.name), only.id].find((n) => said.includes(` ${n} `));
  const nameFirst = !!itsName && !!left.at(-1) && said.split(` ${itsName} `)[0].trim().endsWith(left.at(-1)!);
  if (nameFirst && left.length < 3 && tokens(q).length < 6)
    return choose(env, { kind: "choose", located: { places: [], missing: "unknown" } });
  const b = await open(env, found.places[0].id);
  if (!b) return where(env, q, at);
  // A ZIP code by itself asks for its town.
  if (/^\d{5}(?:-\d{4})?$/.test(q)) return aboutPlace(env, found.places[0], found.places.slice(1));
  return answerFrom(env, narrow(b, found), q);
}

/** Narrower than anything here. */
const narrow = (book: Book | undefined, located: Resolution): Straight => ({
  kind: "missing",
  book,
  located,
  ...(ranBy(located) && { runs: ranBy(located) }),
  others: ["place", "visitor"].includes(located.by ?? "") ? located.places.slice(1) : [],
  missing: { id: "narrower", what: narrower, record: "" },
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
  const has = b ? await whoHas(env, b, "place", "", "") : { who: "", url: "" };
  return {
    kind: "missing",
    lang: "es",
    question: "Por ahora solo entendemos inglés",
    say: b
      ? `Pregunte en inglés, o visite el sitio web de ${b.name}.`
      : "Pregunte en inglés, con el nombre de su ciudad y su estado.",
    missing: { record: "", ...has, ask: "" },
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
    if (a.kind === "missing" && a.missing?.record && a.place && !typed.typing)
      ctx.waitUntil(ask(env, key, { place: a.place.id, record: a.missing.record }));
    return reply(a, 200, "no-store", { "Referrer-Policy": "no-referrer" });
  } catch (error) {
    ctx.waitUntil(trouble(env.LIVE, "answer", error, typed.q));
    return reply({ error: "That didn’t work. Try again." }, 500, "no-store");
  }
}
