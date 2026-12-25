import { called, first, topicOf, type Topic } from "./asks.ts";
import { open, type Book } from "./book.ts";
import { publicBase } from "./config.ts";
import { councilPlace, councilRecord } from "./council.ts";
import { councilAt, inCouncil } from "./council-answer.ts";
import type { Databases } from "./data.ts";
import { guard } from "./guard.ts";
import { askLine } from "./help.ts";
import { ask } from "./live.ts";
import { locate, normalize, SCHOOLS_OF, type Place } from "./lookup.ts";
import { fromOwnFile } from "./own-file.ts";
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
import { whoHas } from "./who.ts";
import { vocabulary } from "./vocabulary.ts";
import { asksAbout, filler } from "./wording.ts";
import { zipIn } from "./zips.ts";

export type { Answer };

/* The question box, and the address of each answer. Both come from the same code as find_data. Nothing somebody typed is
   shown, kept, counted or put in an address: an answer has our question, and its address is a place and a subject. */

export const placeOf = (b: Book): Answer["place"] =>
  b.kind === "country"
    ? undefined
    : { id: b.id, name: b.name, state: b.place.stateName || b.name, link: "/" + b.id };
const pictureOf = (link: string) => "/card" + link + ".png";

/** What else is worth asking here, best first: what goes with this subject, the same one another way, and then what people
    ask first about a place of this kind. Only what has an answer. */
export function next(b: Book, topic?: string, aspect?: Aspect, most = 9, schools = false): Answer["more"] {
  const asked = b.asked;
  b.asked = undefined;
  const more: Answer["more"] = [];
  const seen = new Set<string>();
  const add = (id: string, as: Aspect) => {
    const t = topicOf.get(id);
    if (!t || more.length >= most || (id === topic && as === aspect)) return;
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

const forTold = (t: Told) => ({
  question: t.question,
  ...(t.instead && { instead: t.instead }),
  ...(t.word && { word: t.word }),
  say: t.say,
  ...(t.line && { line: t.line }),
  ...(t.as_of && { as_of: t.as_of }),
  ...(t.source && { source: t.source }),
});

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
  if (s.missing?.id === "private")
    return { kind: "missing", question: "Can we answer that about one person?", say: s.say!, more: [] };
  const { book: b, told, topic, missing: m } = s;
  if (s.kind === "missing" && m) {
    const place = b && placeOf(b);
    const title = b ? b.name : "any place";
    const aspect = told?.aspect ?? s.aspect ?? "level";
    const near = b && m.near ? await closest(env, b.id, m.near, b.system.split(" ")[0]) : undefined;
    const link = !b
      ? undefined
      : m.id === "narrower"
        ? undefined
        : linkTo(b.id, topicOf.has(m.id) ? askId(topicOf.get(m.id)!, aspect) : m.id);
    // What was asked is narrower than anything here, and their words aren't repeated.
    const no = unheld.find((u) => u.id === m.id);
    const what = no?.what ?? (topic && nameOf(topic)) ?? m.what;
    // A place's own file can have what no national record does.
    const own = b && !told ? await fromOwnFile(env, typed, b, m, link) : undefined;
    if (own) return own;
    // Their words aren't repeated, so a question that is narrower than anything here has only its place.
    const mine = m.what === narrower;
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
    return {
      kind: "missing",
      ...(told
        ? forTold(told)
        : {
            question: mine
              ? `Your question about ${title}`
              : upper(b ? `${no?.title ?? what} ${title}` : bare(no?.title ?? what)),
            say: mine
              ? `We don’t have an answer to that for ${title}.`
              : `We don’t have ${b ? `${what} ${title}` : bare(what)}.`,
          }),
      missing: {
        record: m.record === "payments" ? "" : m.record,
        ...has,
        ...(b &&
          !mine &&
          !told &&
          !has.url && { find: `${b.name} ${b.place.stateName} ${bare(what).replace(/^the /, "")}`.trim() }),
        ...(m.say && { note: m.say }),
        ...(m.easy && { easy: true as const }),
        ask:
          b && m.record && m.record !== "payments"
            ? askLine(
                b.id,
                b.kind === "state" ? b.name : `${b.name}, ${b.place.stateName}`,
                m.record,
                no?.ask,
              ).paste
            : "",
      },
      ...(near && { near: { ...forTold(near), link: near.link } }),
      more: b ? next(b, topic?.id, aspect, 9, no?.schools) : [],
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
      ...(near && { near: { ...forTold(near), link: near.link } }),
      more: home ? next(home, told.topic.id, told.aspect) : [],
      ...(place && { place }),
      link: told.link,
      picture: pictureOf(told.link),
    };
  }
  if (s.kind === "answer" && told) {
    const home = b ?? (await open(env, told.is.place.split("|")[0]));
    const place = home && placeOf(home);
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
  return aboutPlace(env, s.located?.places[0]?.id, s.others);
}

const KIND: Record<string, string> = { county: "County", school: "School district", state: "State" };
/** Places to choose from, with a few words that tell them apart: "Village, 18,500 people". Two with one name in one state are
    told apart by their county. */
export async function options(
  env: Databases,
  places: { id: string }[],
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
  return places.flatMap(({ id }) => {
    const p = results.find((r) => r.id === id);
    if (!p) return [];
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
  // The largest districts of the county come first, because a big city is often in several.
  const near = city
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
  const list = await options(env, places, (id) => (s.topic ? linkTo(id, askId(s.topic, aspect)) : "/" + id));
  if (list.length)
    return {
      kind: "choose",
      question: near.length ? "Which school district do you mean?" : "Which place do you mean?",
      say: near.length ? "These are the largest in that county." : "More than one fits.",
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
async function aboutPlace(env: Databases, id = "", others: Place[] = []): Promise<Answer> {
  const b = id ? await open(env, id) : undefined;
  if (!b)
    return {
      kind: "choose",
      question: "Which place do you mean?",
      say: "Type its name and its state.",
      choose: [],
      more: [],
    };
  const more = next(b, undefined, undefined, 6);
  return {
    kind: "place",
    question: `What do you want to know about ${b.name}?`,
    say: more[0]?.say ?? "We hold little about it so far.",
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
async function asTyped(env: Databases, fits: Place[]): Promise<Place[]> {
  if (!fits.length) return [];
  const { results } = await env.DB_us.prepare(
    "SELECT id,name,kind,county FROM places WHERE id IN (SELECT value FROM json_each(?)) ORDER BY kind='school',population DESC,id",
  )
    .bind(JSON.stringify(fits.map((p) => p.id)))
    .all<Place>();
  const [one, ...others] = results;
  if (!one || !["city", "town"].includes(one.kind)) return results;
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

type Typed = { q: string; place?: string; typing?: boolean };
/** Reads the question from a POST, or from an address for whoever has no other way. */
export function typedIn(url: URL, body?: Uint8Array): Typed | undefined {
  let given: Record<string, unknown> = Object.fromEntries(url.searchParams);
  if (body)
    try {
      given = JSON.parse(new TextDecoder().decode(body)) as Record<string, unknown>;
    } catch {
      return;
    }
  const { q, place, typing } = given ?? {};
  if (typeof q !== "string" || !q.trim() || q.length > 300) return;
  if (
    place !== undefined &&
    (typeof place !== "string" || !/^(?:[a-z]{2}|tribes)(?:\/[a-z0-9-]+){0,2}$/.test(place))
  )
    return;
  return { q: q.trim(), place: place as string | undefined, typing: typing === true || typing === "1" };
}

/** A question about a council that we don't have yet. */
async function darkCouncil(env: Databases, q: string, place?: string): Promise<Answer | undefined> {
  const record = councilRecord(q);
  const no = record && unheld.find((u) => u.id === { officials: "council", meetings: "minutes", laws: "decisions" }[record as string]);
  const id = no && ((await councilPlace(env, q).catch(() => undefined)) ?? place);
  const b = id ? await open(env, id) : undefined;
  if (!no || !b || !["city", "town", "county"].includes(b.kind)) return;
  return answerFrom(env, await notHeld(env, b, no, q.toLowerCase()));
}

export async function answerTo(
  env: Databases,
  { q, place, typing }: Typed,
  analysis: () => Promise<boolean>,
): Promise<Answer> {
  // While somebody types, nothing slow runs.
  const slow = typing ? async () => false : analysis;
  const stop = guard(q);
  if (stop) return answerFrom(env, stop);
  // A council has names and dates of its own, and so do the people who are elected.
  // While somebody types, only words about a council look there. Otherwise the box says that we don't have what we have.
  const sits = typing && !councilRecord(q) ? undefined : await inCouncil(env, q, place);
  if (sits) return sits;
  const elected = typing
    ? undefined
    : ((await asksLegislature(env, q, place)) ?? (await votedInCongress(env, q, place)));
  if (elected) return elected;
  const about = typing ? undefined : await darkCouncil(env, q, place);
  if (about) return about;
  let s = await straight(env, q, { analysis: slow, box: true });
  // On a place's own page, a question that names no place is about that one.
  if (place && (!s || s.kind === "choose") && !s?.located?.places.length)
    s = (await straight(env, `${q} ${place}`, { analysis: slow, box: true })) ?? s;
  if (s && !(typing && (s.kind === "choose" || s.kind === "place")))
    return answerFrom(env, s, typing ? undefined : q);
  const found = await locate(env.DB_us, q, typing || !zipIn(q)).catch(() => undefined);
  // Half a name is more often the town than its school district or its sewer district.
  const order = ["state", "city", "town", "county", "school"];
  const fits = (found?.places ?? []).filter((p) => !typing || order.includes(p.kind));
  const [one, ...others] = fits;
  // "Hell, Michigan" is a place that people know and no list has. It isn't a question about Michigan.
  const named = new Set([
    "",
    ...(found?.terms ?? []).flatMap((t) => t.split(" ")),
    ...normalize(one?.name ?? "").split(" "),
  ]);
  const left = normalize(q)
    .split(" ")
    .filter((w) => !named.has(w) && w !== one?.id && !filler.has(w));
  const known = left.some((w) => vocabulary.has(w) || asksAbout(w));
  if (!typing && one?.kind === "state" && left.length && left.length < 4 && !known)
    return choose(env, { kind: "choose", located: { places: [], missing: "unknown" } });
  if (typing) {
    const [largest, ...rest] = await asTyped(env, fits);
    return aboutPlace(env, largest?.id, rest);
  }
  if (!one && !place) return choose(env, { kind: "choose" });
  // A ZIP code can cover several towns.
  if (found?.missing && others.length && !/^\d{5}(?:-\d{4})?$/.test(q))
    return {
      kind: "choose",
      question: "Which place do you mean?",
      say: found.missing,
      choose: await options(env, fits.slice(0, 6), (id) => "/" + id),
      more: [],
    };
  const b = await open(env, one?.id ?? place!);
  if (!b) return choose(env, { kind: "choose" });
  // A ZIP code by itself asks for its town.
  if (/^\d{5}(?:-\d{4})?$/.test(q)) return aboutPlace(env, b.id, others);
  return answerFrom(env, {
    kind: "missing",
    book: b,
    missing: { id: "narrower", what: narrower, record: "" },
  });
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
) {
  if (request.method !== "GET" && request.method !== "POST")
    return reply({ error: "Use GET or POST." }, 405, "no-store", { Allow: "GET, POST" });
  const typed = typedIn(
    new URL(request.url),
    request.method === "POST" ? (body ?? new Uint8Array()) : undefined,
  );
  if (!typed) return reply({ error: "Give q with 1 to 300 characters." }, 400, "no-store");
  try {
    const a = await answerTo(env, typed, analysis);
    if (a.kind === "missing" && a.missing?.record && a.place && !typed.typing)
      ctx.waitUntil(ask(env, key, { place: a.place.id, record: a.missing.record }));
    return reply(a, 200, "no-store", { "Referrer-Policy": "no-referrer" });
  } catch (error) {
    ctx.waitUntil(trouble(env.LIVE, "answer", error, typed.q));
    return reply({ error: "That didn’t work. Try again." }, 500, "no-store");
  }
}
