import { first, topicOf, type Draw } from "./asks.ts";
import { open, type Book } from "./book.ts";
import { publicBase } from "./config.ts";
import type { Databases } from "./data.ts";
import { askLine } from "./help.ts";
import { ask } from "./live.ts";
import { locate, type Place } from "./lookup.ts";
import {
  askId,
  askOf,
  closest,
  forPlace,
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
import { trouble } from "./trouble.ts";
import { unheld } from "./unheld.ts";

/* The question box, and the address of each answer. Both come from the same code as find_data. Nothing somebody typed is
   shown, kept, counted or put in an address: an answer has our question, and its address is a place and a subject. */

/** The shape that the home page draws. The same type is in site/src/country/answer.ts. */
export type Answer = {
  kind: "answer" | "choose" | "missing" | "place" | "urgent";
  question: string;
  say: string;
  line?: string;
  instead?: string;
  cannot?: string;
  soft?: true;
  draw?: Draw;
  more: { question: string; say?: string; link: string }[];
  place?: { id: string; name: string; state: string; link: string };
  source?: { name: string; url: string; page: string };
  as_of?: string;
  choose?: { id: string; name: string; say?: string; link: string }[];
  missing?: { record: string; who: string; url: string; note?: string; ask: string };
  near?: {
    question: string;
    say: string;
    line?: string;
    as_of?: string;
    source?: Told["source"];
    link: string;
  };
  link?: string;
  picture?: string;
};

const placeOf = (b: Book): Answer["place"] =>
  b.kind === "country"
    ? undefined
    : { id: b.id, name: b.name, state: b.place.stateName || b.name, link: "/" + b.id };
const pictureOf = (link: string) => "/card" + link + ".png";

/** What else is worth asking here, best first: what goes with this subject, the same one another way, and then what people
    ask first about a place of this kind. Only what has an answer. */
export function next(b: Book, topic?: string, aspect?: Aspect, most = 9): Answer["more"] {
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
  for (const id of first[b.kind] ?? first.city) add(id, usual(id));
  b.asked = asked;
  return more;
}

const forTold = (t: Told) => ({
  question: t.question,
  say: t.say,
  ...(t.line && { line: t.line }),
  ...(t.as_of && { as_of: t.as_of }),
  ...(t.source && { source: t.source }),
});

/** Turns what a question means into what the page draws. */
export async function answerFrom(env: Databases, s: Straight): Promise<Answer> {
  if (s.kind === "urgent")
    return { kind: "urgent", question: "Is somebody in danger?", say: s.say!, more: [] };
  if (s.missing?.id === "private")
    return { kind: "missing", question: "Can we answer that about one person?", say: s.say!, more: [] };
  const { book: b, told, topic, missing: m } = s;
  if (s.kind === "missing" && m) {
    const place = b && placeOf(b);
    const title = b ? b.name : "any place";
    const aspect = told?.aspect ?? s.aspect ?? "level";
    const near = b && m.near ? await closest(env, b.id, m.near) : undefined;
    const link = !b
      ? undefined
      : m.id === "narrower"
        ? undefined
        : linkTo(b.id, topicOf.has(m.id) ? askId(topicOf.get(m.id)!, aspect) : m.id);
    // What was asked is narrower than anything here, and their words aren't repeated.
    const some = m.what === narrower;
    return {
      kind: "missing",
      ...(told
        ? forTold(told)
        : {
            question: some ? `Do we have exactly that for ${title}?` : `Do we have ${m.what} ${title}?`,
            say: "**Not yet.** We don’t hold it.",
          }),
      ...(m.keeper && { line: [told?.line, m.keeper.say].filter(Boolean).join(" ") }),
      missing: {
        record: m.record === "payments" ? "" : m.record,
        who: m.keeper?.name ?? "",
        url: m.keeper?.url ?? "",
        ...(m.say && { note: m.say }),
        ask:
          b && m.record && m.record !== "payments"
            ? askLine(b.id, b.kind === "state" ? b.name : `${b.name}, ${b.place.stateName}`, m.record).paste
            : "",
      },
      ...(near && { near: { ...forTold(near), link: near.link } }),
      more: b ? next(b, topic?.id, aspect) : [],
      ...(place && { place }),
      ...(link && { link, picture: pictureOf(link) }),
    };
  }
  if (s.kind === "answer" && told) {
    const home = b ?? (await open(env, told.is.place.split("|")[0]));
    const place = home && placeOf(home);
    const whole = told.aspect === "list" || told.aspect === "pair";
    const choose = await Promise.all(
      (s.others ?? []).slice(0, 5).map(async (p) => ({
        id: p.id,
        name: await titled(env, p),
        link: linkTo(p.id, askId(told.topic, told.aspect)),
      })),
    );
    return {
      kind: "answer",
      ...forTold(told),
      ...(s.runs && { instead: s.runs }),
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

async function titled(env: Databases, p: Place) {
  const [state] = p.id.split("/");
  if (p.id === state) return p.name;
  const name = await env.DB_us.prepare("SELECT name FROM places WHERE id=?")
    .bind(state)
    .first<string>("name");
  return name ? `${p.name}, ${name}` : p.name;
}

/** The subject is clear and the place isn't: the places it could be, or the whole country while they type one. */
async function choose(env: Databases, s: Straight): Promise<Answer> {
  const places = (s.located?.places ?? []).filter((p) => p.kind !== "country").slice(0, 6);
  const aspect = s.topic?.overFirst ? "change" : "level";
  const options = await Promise.all(
    places.map(async (p) => ({
      id: p.id,
      name: await titled(env, p),
      link: s.topic ? linkTo(p.id, askId(s.topic, aspect)) : "/" + p.id,
    })),
  );
  if (options.length)
    return {
      kind: "choose",
      question: "Which place do you mean?",
      say: "More than one fits.",
      choose: options,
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
    ...(others.length && {
      choose: await Promise.all(
        others.slice(0, 5).map(async (p) => ({ id: p.id, name: await titled(env, p), link: "/" + p.id })),
      ),
    }),
    link: "/" + b.id,
    picture: `/card/${b.id}.png`,
  };
}

/* By address: /ok/tulsa/ask/crime, /nj/ask/tax-bill/most-counties and /nc/raleigh/ask/roads/nc/durham */

const ADDRESS =
  /^\/((?:[a-z]{2}|tribes)(?:\/[a-z0-9-]+){0,2})\/ask\/([a-z-]{2,40})(?:\/([a-z0-9/-]{2,120}))?$/;
export const isAnswer = (path: string) => /\/ask\//.test(path) && ADDRESS.test(path.replace(/\.json$/, ""));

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
  if (!asked && (!no || tail)) return;
  const known = await env.DB_us.prepare("SELECT id FROM places WHERE id=? AND active=1")
    .bind(id)
    .first<string>("id");
  if (!known) return;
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

export async function answerTo(
  env: Databases,
  { q, place, typing }: Typed,
  analysis: () => Promise<boolean>,
): Promise<Answer> {
  // While somebody types, nothing slow runs.
  const slow = typing ? async () => false : analysis;
  let s = await straight(env, q, { analysis: slow });
  // On a place's own page, a question that names no place is about that one.
  if (place && (!s || s.kind === "choose") && !s?.located?.places.length)
    s = (await straight(env, `${q} ${place}`, { analysis: slow })) ?? s;
  if (s && !(typing && s.kind === "choose")) return answerFrom(env, s);
  const found = await locate(env.DB_us, q, true).catch(() => undefined);
  // Half a name is more often the town than its school district or its sewer district.
  const order = ["state", "city", "town", "county", "school"];
  const fits = (found?.places ?? []).filter((p) => !typing || order.includes(p.kind));
  if (typing) fits.sort((a, b) => Number(a.kind === "school") - Number(b.kind === "school"));
  const [one, ...others] = fits;
  if (typing) return aboutPlace(env, one?.id, others);
  if (!one && !place) return choose(env, { kind: "choose" });
  const b = await open(env, one?.id ?? place!);
  if (!b) return choose(env, { kind: "choose" });
  // The older search may know more about it. Its page has all of that.
  const here = await aboutPlace(env, b.id);
  return {
    ...here,
    question: `Do we have exactly that for ${b.name}?`,
    say: "**Not that we can find.** Here is what people ask first.",
    picture: here.picture,
  };
}

const headers = { "Content-Type": "application/json; charset=utf-8", "X-Content-Type-Options": "nosniff" };
const reply = (data: unknown, status: number, cache: string, more: Record<string, string> = {}) =>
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

/** The answer at an address, as JSON. It holds nothing personal, so a copy is kept for a day. */
export async function answerJson(
  request: Request,
  env: Databases,
  ctx: ExecutionContext,
  analysis: () => Promise<boolean>,
  build: string,
) {
  const url = new URL(request.url);
  const path = url.pathname.replace(/\.json$/, "");
  const key = new Request(new URL("/_kept/" + build + path + ".json", url.origin));
  const had = await caches.default.match(key);
  if (had) return had;
  const a = await answerAt(env, path, analysis);
  const open_ = { "Access-Control-Allow-Origin": "*" };
  if (a === "busy")
    return reply({ error: "Too many requests." }, 429, "no-store", { ...open_, "Retry-After": "60" });
  if (!a) return reply({ error: "No such answer." }, 404, "no-store", open_);
  const response = reply(a, 200, "public, max-age=300, s-maxage=86400", {
    ...open_,
    Link: `<${publicBase + (a.link ?? path)}>; rel="canonical"`,
  });
  ctx.waitUntil(caches.default.put(key, response.clone()));
  return response;
}
