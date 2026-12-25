import { topicOf, topics, first, type Said, type Topic } from "./asks.ts";
import { open, type Book } from "./book.ts";
import { cardFor } from "./cards.ts";
import { asksChange } from "./change.ts";
import { against, compares, manyOf, one, together, which, whichOnes, type One } from "./compare.ts";
import { publicBase } from "./config.ts";
import type { Databases } from "./data.ts";
import { guard } from "./guard.ts";
import { keeper, type Keeper } from "./help.ts";
import { locate, normalize, type Place, type Resolution } from "./lookup.ts";
import { ordinary } from "./ordinary.ts";
import { subjects, type Kind, type Subject } from "./subjects.ts";
import { unheld, type Unheld } from "./unheld.ts";
import { filler, plainly, type Plain } from "./wording.ts";

/* A question has one meaning: a place, a subject, what is asked about it, a year and what it is counted for. It is worked
   out here once. find_data, compare and /answer all get their number from it, so the same question in other words gets the
   same number, and a reply can say in words what it answers. */

export type Aspect = "level" | "change" | "compared" | "list" | "pair";
/** What a reply answers, in the same fields everywhere. */
export type Is = {
  place: string;
  subject: string;
  asks: Aspect;
  measure_id?: string;
  /** "" is the whole. */
  category?: string;
  period?: string;
  period_type?: string;
  period_asked?: string;
  per?: string;
  value?: number;
  unit?: string;
  /** In words: "in all, for each student" or "only police, for each resident". */
  covers: string;
  inflation?: boolean;
};
export type Told = Omit<Said, "f" | "shown" | "per" | "covers"> & {
  is: Is;
  link: string;
  topic: Topic;
  aspect: Aspect;
  source?: { name: string; url: string; page: string };
  /** The year that was asked for isn't here. */
  gone?: true;
};
export type Straight = {
  kind: "answer" | "choose" | "missing" | "place" | "urgent";
  say?: string;
  told?: Told;
  book?: Book;
  /** Others with the same name. */
  others?: Place[];
  /** What we don't hold, and who does. */
  missing?: {
    record: string;
    keeper?: Keeper;
    near?: string;
    what: string;
    id: string;
    say?: string;
    /** The place's own file may have it. */ maybe?: true;
  };
  topic?: Topic;
  aspect?: Aspect;
  runs?: string;
  located?: Resolution;
  plain?: Plain;
  leftover?: string[];
  /** The place's own file may have it. */
  maybe?: true;
};

/* Which subject */

const kindOf: Record<string, string[]> = {
  taxes: ["state"],
  "tax-rate": ["city", "town", "county", "school", "district"],
};
/** Words of the place are gone from the text, so "Water Valley" isn't about water and "Reading" isn't about reading. */
function without(text: string, names: string[]) {
  let left = text;
  for (const name of [...new Set(names)].filter(Boolean).sort((a, b) => b.length - a.length))
    left = left.replace(` ${name} `, "  ");
  return left.replace(/ +/g, " ");
}
export function subjectOf(plain: Plain, names: string[], kind: string) {
  const text = without(plain.text, names);
  const no = unheld.find((u) => u.words.test(text) && !u.not?.test(text));
  if (no) return { no, text, leftover: [] as string[] };
  const topic = topics.find(
    (t) => t.words.test(text) && !t.not?.test(text) && (!kindOf[t.id] || kindOf[t.id].includes(kind)),
  );
  if (!topic) return { text, leftover: rest(text, undefined) };
  return { topic, text, leftover: rest(text, topic) };
}
/** What is left when the subject and the small words are gone. It asks for something narrower than we hold. */
function rest(text: string, topic: Topic | undefined) {
  const own = new Set((topic?.with ?? "").split(" "));
  let left = text;
  if (topic)
    for (const m of text.matchAll(new RegExp(topic.words.source, "g")))
      if (m[0].trim().split(" ").length <= 3) left = left.replace(m[0], " ");
  return left
    .trim()
    .split(/ +/)
    .filter((w) => w.length > 2 && !filler.has(w) && !own.has(w) && !/^\d+$/.test(w));
}

const superlative =
  /\b(?:most|highest|biggest|largest|lowest|least|cheapest|safest|poorest|richest|fastest|best|worst|top|fewest|smallest)\b/;
const least = /\b(?:lowest|least|cheapest|fewest|smallest|poorest|slowest|safest)\b/;

function aspectOf(query: string, plain: Plain, topic: Topic): Aspect {
  const said = query.toLowerCase();
  if (asksChange(query) && topic.id !== "property-tax-why") return "change";
  // A year by itself asks for the number of that year.
  if (topic.overFirst && plain.period) return "level";
  // The typical homeowner and the average rent are one place's own numbers. "Is that typical?" asks about others.
  const plainly = query.replace(
    /\b(?:typical|average|median|normal|usual) (?!for\b|or\b|here\b)(?=[a-z])/gi,
    " ",
  );
  if (compares(plainly) && topic.subject) return "compared";
  if (
    topic.overFirst &&
    !/\bhow (?:much|many)\b|\brates?\b|\bsafe\w*\b|\bdangerous\b|\bnumber of\b/.test(said)
  )
    return "change";
  return "level";
}

/* The addresses */

const ending: Partial<Record<Aspect, string>> = { change: "-over-time", compared: "-compared" };
export const askId = (topic: Topic, aspect: Aspect) =>
  topic.overFirst
    ? topic.id + ({ level: "-rate", change: "" }[aspect as string] ?? ending[aspect] ?? "")
    : topic.id + (ending[aspect] ?? "");
export function askOf(id: string): { topic: Topic; aspect: Aspect } | undefined {
  for (const [end, aspect] of [
    ["-over-time", "change"],
    ["-compared", "compared"],
    ["-rate", "level"],
  ] as const) {
    const topic = id.endsWith(end) ? topicOf.get(id.slice(0, -end.length)) : undefined;
    if (topic && (aspect !== "level" || topic.overFirst) && (aspect !== "compared" || topic.subject))
      return { topic, aspect };
  }
  const topic = topicOf.get(id);
  return topic && { topic, aspect: topic.overFirst ? "change" : "level" };
}
export const linkTo = (place: string, ask: string, tail = "") => `/${place}/ask/${ask}${tail && "/" + tail}`;

/* The answer */

const words = (s: Said, whole: boolean) =>
  [
    s.covers ??
      (whole
        ? "in all"
        : s.f?.category
          ? `only ${s.f.category[0].toLowerCase()}${s.f.category.slice(1)}`
          : ""),
    s.per && `for each ${s.per === "1,000 people" ? "1,000 people" : s.per}`,
  ]
    .filter(Boolean)
    .join(", ");

function finish(b: Book, topic: Topic, aspect: Aspect, said: Said, plain?: Plain): Told {
  const { f, shown, per, covers: _, ...s } = said;
  const source = f && b.source(f.measure);
  const asked = b.asked?.said;
  // A year that was asked for and isn't there comes first.
  const gone =
    b.missed && asked && said.as_of
      ? `We don’t have ${asked === "last year" || asked === "this year" ? asked + " yet" : asked}. ${
          s.say.includes(said.as_of) ? "The newest: " : `The newest is from ${said.as_of}. `
        }`
      : "";
  let line = s.line;
  let inflation = false;
  if (plain?.inflation && f?.unit === "usd" && aspect === "level") {
    const newest = b
      .all("about-inflation/cpi_us", "", b.country)
      .filter((x) => x.period_type === "calendar_year")
      .at(-1);
    const year = /^\d{4}/.test(f.through) ? f.through.slice(0, 4) : f.period.replace("FY", "").slice(0, 4);
    const worth = newest && b.worth(year, newest.period);
    if (worth) {
      const v = (shown ?? f.value) * worth;
      line =
        `In ${newest.period} dollars, that is $${v >= 1e6 ? (v / 1e6).toFixed(1) + " million" : Math.round(v).toLocaleString("en-US")}. ${line ?? ""}`.trim();
      inflation = true;
    }
  }
  return {
    ...s,
    line,
    say: gone + s.say,
    ...(gone && { gone: true as const }),
    topic,
    aspect,
    is: {
      place: b.id,
      subject: topic.id,
      asks: aspect,
      ...(f && {
        measure_id: f.measure,
        category: f.category,
        period: f.period,
        period_type: f.period_type,
        // Nobody reported it, so it isn't a number about this place.
        ...(!s.soft && { value: shown ?? f.value }),
        unit: f.unit,
      }),
      ...(asked && { period_asked: asked }),
      ...(per && { per }),
      ...(plain?.inflation && { inflation }),
      covers: words(said, !f?.category),
    },
    link: linkTo(b.id, askId(topic, aspect)),
    ...(source && {
      source: { name: source.publisher, url: source.url, page: publicBase + "/" + source.id },
    }),
  };
}

/** One subject for one place. Nothing here depends on how somebody put the question. */
export function tell(b: Book, topic: Topic, aspect: Aspect, plain?: Plain): Told | undefined {
  b.missed = false;
  if (aspect === "change") {
    const said = topic.over?.(b);
    if (said) {
      b.missed = false;
      return finish(b, topic, aspect, said, plain);
    }
    const now = topic.tell(b);
    if (!now) return;
    return finish(
      b,
      topic,
      "level",
      {
        ...now,
        line: ["We have one year of this that can be used, so we can’t say if it went up or down.", now.line]
          .filter(Boolean)
          .join(" "),
      },
      plain,
    );
  }
  const said = topic.tell(b);
  return said && finish(b, topic, "level", said, plain);
}

const leads: [string, string][] = [
  ["far above most", "Far "],
  ["above most", ""],
  ["below most", ""],
  ["far below most", "Far "],
];
/** How a place stands beside places like it. */
export async function beside(env: Databases, b: Book, topic: Topic): Promise<Told | undefined> {
  const subject = subjects.find((s) => s.id === topic.subject);
  const place = subject && (await one(env.DB_us, b.id));
  if (!place) return;
  const got = await against(env, { ...place, city: b.system.split(" ")[0] }, subject.id);
  if (!got) return;
  const question = `How does ${got.name} compare on ${subject.name}?`;
  const s = got.standing;
  if (!s)
    return (
      got.cannot &&
      finish(b, topic, "compared", { question, say: "We can’t compare it fairly.", line: got.cannot.why })
    );
  const [mine, middle] = [s.value, s.beside.middle].map((v) => bareAmount(subject, v));
  const higher = s.beside.below >= s.beside.above;
  const word =
    s.verdict === "near the middle"
      ? "Close to the middle"
      : `${leads.find(([v]) => v === s.verdict)?.[1] ?? ""}${subject.more[higher ? 0 : 1]} than most`;
  const near = (s.closest_in_size ?? []).slice(0, 4);
  return finish(b, topic, "compared", {
    question,
    say: `${word[0].toUpperCase() + word.slice(1).toLowerCase().replace(/^ar /, "ar ")}. **${mine}**, and ${middle} in the middle one.`,
    line: `${s.where} ${s.year}`.trim(),
    cannot: s.careful?.join(" "),
    draw: {
      as: "places",
      what: subject.name[0].toUpperCase() + subject.name.slice(1),
      rows: [
        { id: b.id, name: got.name, value: s.value, says: mine, here: true as const },
        { name: "The middle one", value: s.beside.middle, says: middle, middle: true as const },
        ...near.map((n) => ({
          id: n.id,
          name: n.name,
          value: n.value,
          says: bareAmount(subject, n.value),
        })),
      ].slice(0, 6),
    },
    as_of: s.as_of,
    f: s.figure,
    shown: s.value,
    covers: `${subject.name}, beside places like it`,
    big: mine,
    tells: `${s.where.replace(/^That is /, "").replace(/\.$/, "")}`,
  });
}

/* Two places, and the most and the least */

const verbs = /^(?:spent|had|collected|got|scored|owed) /;
/** The number by itself: "$446", and for growth "23.8% more people since 2020". */
const amount = (subject: Subject, value: number) => bareAmount(subject, value) + (after[subject.id] ?? "");
const after: Record<string, string> = {
  debt: " of its income",
  "violent-crime": " for every 1,000 people",
  "property-crime": " for every 1,000 people",
};
const bareAmount = (subject: Subject, value: number) =>
  subject
    .short(value)
    .replace(verbs, "")
    .replace(
      /^(grew|shrank) (.+)$/,
      (_, did: string, share: string) => `${share} ${did === "grew" ? "more" : "fewer"} people`,
    );
export async function pairOf(env: Databases, ids: string[], topic: Topic): Promise<Told | undefined> {
  const subject = subjects.find((s) => s.id === topic.subject);
  const places = (await Promise.all(ids.map((id) => one(env.DB_us, id)))).filter((p): p is One => !!p);
  if (!subject || places.length < 2) return;
  const { compared, cannot } = await together(env, places, "", [subject]);
  const [c] = compared;
  const names = places.map((p) => p.name);
  const same = names[0] === names[1];
  const called = (p: One) =>
    p.kind !== "state" && (same || p.state !== places[0].state) ? `${p.name}, ${p.stateName}` : p.name;
  const question = `Which ${topic.which?.[0] ?? `has ${subject.more[0].startsWith("a ") ? subject.more[0] + " of" : subject.more[0]} ${subject.name}`}: ${called(places[0])} or ${called(places[1])}?`;
  const link = linkTo(ids[0], topic.id, ids[1]);
  const is = { place: ids.join("|"), subject: topic.id, asks: "pair" as const, covers: subject.name };
  if (!c)
    return cannot[0]
      ? {
          question,
          say: "We can’t compare these two.",
          line: cannot
            .map((x) => x.why)
            .slice(0, 2)
            .join(" "),
          topic,
          aspect: "pair",
          is,
          link,
        }
      : undefined;
  const [top, next] = c.places;
  const at = (id: string) => called(places.find((p) => p.id === id)!);
  const [a, b] = [top, next].map((p) => amount(subject, p.value));
  const book = await open(env, ids[0]);
  const source = book?.source(c.source.measure_id);
  const soft = c.filled.length > 0;
  const each = c.each && !after[subject.id] ? " " + c.each : "";
  return {
    question,
    say: soft
      ? `We can’t say. Nobody reported it for ${c.filled.map((p) => at(p.id)).join(" or ")}.`
      : a === b
        ? `They are about the same: **${a}**${each}.`
        : `${at(top.id)}. **${a}**${each}, and ${b} in ${at(next.id)}.`,
    line: soft
      ? `${c.when.replace(/\.$/, "")}, the Census Bureau’s own estimate is ${c.places
          .filter((p) => c.filled.some((f) => f.id === p.id))
          .map((p) => `${amount(subject, p.value)} in ${at(p.id)}`)
          .join(" and ")}${c.places
          .filter((p) => !c.filled.some((f) => f.id === p.id))
          .map((p) => `. ${at(p.id)} reported ${amount(subject, p.value)}`)
          .join("")}${each}.`
      : [c.when, ...(c.careful ?? [])].filter(Boolean).join(" ") || undefined,
    ...(soft && { soft: true as const }),
    draw: {
      as: "places",
      what: subject.name[0].toUpperCase() + subject.name.slice(1),
      rows: c.places.map((p) => ({
        id: p.id,
        name: at(p.id),
        value: p.value,
        says: amount(subject, p.value),
      })),
    },
    big: a,
    tells: `${subject.name} in ${at(top.id)}`,
    topic,
    aspect: "pair",
    is: {
      ...is,
      measure_id: c.source.measure_id,
      category: c.source.category,
      period: c.source.period,
      value: top.value,
    },
    link,
    ...(source && {
      source: { name: source.publisher, url: source.url, page: publicBase + "/" + source.id },
    }),
  };
}
const many: Record<string, Kind> = {
  counties: "county",
  cities: "city",
  towns: "town",
  districts: "school",
  states: "state",
};
/** The sizes that a list has an address for. Any other size is answered, and has no page of its own. */
const sizes = new Set([1000, 2500, 5000, 10_000, 25_000, 50_000, 100_000, 250_000, 500_000, 1_000_000]);
/** `tail` is the end of an address, such as most-cities, least-big-counties or most-cities-over-100000. */
export async function listOf(
  env: Databases,
  place: string,
  topic: Topic,
  tail: string,
  size?: { min?: number; limit?: number },
): Promise<Told | undefined> {
  const [, order, big, kinds, over] =
    /^(most|least)-(big-)?(counties|cities|towns|districts|states)(?:-over-(\d{4,7}))?$/.exec(tail) ?? [];
  if (over && (big || !sizes.has(+over))) return;
  const min = size?.min ?? (over ? +over : undefined);
  const subject = subjects.find((s) => s.id === topic.subject);
  const kind = many[kinds];
  if (!subject || !kind || !subject.kinds.includes(kind) || (kind === "state") !== (place === "us")) return;
  const listed = await which(env, subject, {
    kind,
    state: place === "us" ? undefined : place,
    order: order as "most" | "least",
    min,
    big: !!big,
    limit: size?.limit,
  }).catch(() => undefined);
  // Three places that happen to have a number aren't a list of the state.
  if (!listed || (listed.places.length < 5 && !listed.past?.length && !size?.limit)) return;
  const state = place === "us" ? undefined : await one(env.DB_us, place);
  const word = subject.more[order === "most" ? 0 : 1];
  const book = await open(env, place);
  const source = book?.source(listed.source.measure_id);
  const [top] = listed.places;
  const past = listed.past ?? [];
  const nexts = listed.places.slice(past.length ? 0 : 1, past.length ? 2 : 3);
  const short = (name: string) =>
    state && name.endsWith(`, ${state.name}`) ? name.slice(0, -state.name.length - 2) : name;
  return {
    question: `Which ${big ? "big " : ""}${kinds === "districts" ? "school districts" : kinds}${state ? ` in ${state.name}` : ""}${min ? ` with at least ${min.toLocaleString("en-US")} ${kinds === "districts" ? "students" : "people"}` : ""} ${topic.which?.[order === "most" ? 1 : 2] ?? `have the ${superl(word)} ${subject.name}`}?`,
    say: past.length
      ? `${past.length > 3 ? `In **${past.length}** ${kinds} it is ${past[0].say}. The survey stops there, so it can’t say which is ${superl(word)}.` : `${past.map((p) => p.name).join(" and ")}: **${past[0].say}**.`}`
      : `${short(top.name)}. **${amount(subject, top.value)}**${subject.id === "growth" ? " than in 2020" : listed.when ? `, ${listed.when}` : ""}.`,
    line:
      past.length > 3
        ? `They include ${list(past.slice(0, 4).map((p) => p.name))}.`
        : [
            past.length > 0 && "The survey stops there.",
            nexts.length > 0 &&
              `Next ${nexts.length > 1 ? "come" : "comes"} ${nexts.map((p) => `${short(p.name)} with ${bareAmount(subject, p.value)}`).join(" and ")}.`,
            !past.length && listed.among,
          ]
            .filter(Boolean)
            .join(" "),
    cannot: (listed.careful ?? []).join(" ") || undefined,
    draw: {
      as: "places",
      what: subject.name[0].toUpperCase() + subject.name.slice(1),
      rows: listed.places.slice(0, 6).map((p) => ({
        id: p.id,
        name: short(p.name),
        value: p.value,
        says: amount(subject, p.value),
      })),
    },
    big: past.length ? past[0].say : amount(subject, top.value),
    tells: past.length ? subject.name : `${subject.name} in ${short(top.name)}`,
    topic,
    aspect: "list",
    is: {
      place,
      subject: topic.id,
      asks: "list",
      measure_id: listed.source.measure_id,
      category: listed.source.category,
      period: listed.source.period,
      ...(!past.length && { value: top.value }),
      covers: subject.name,
    },
    link: size?.min === undefined || size.min === +over ? linkTo(place, topic.id, tail) : "",
    ...(source && {
      source: { name: source.publisher, url: source.url, page: publicBase + "/" + source.id },
    }),
  };
}
const list = (names: string[]) =>
  names.length > 1 ? `${names.slice(0, -1).join(", ")} and ${names.at(-1)}` : names[0];
const superl = (word: string) =>
  ({
    more: "most",
    less: "least",
    fewer: "fewest",
    higher: "highest",
    lower: "lowest",
    longer: "longest",
    shorter: "shortest",
    "a higher share": "highest share of",
    "a lower share": "lowest share of",
  })[word] ?? word;

/* From a question to its meaning */

/** The district that runs the schools of a city or a town. */
async function schools(
  env: Databases,
  b: Book,
): Promise<{ id: string; city?: string; say?: string } | undefined> {
  if (b.all("services-schools/students").length || b.system) return { id: b.id };
  const found = await locate(env.DB_us, `${b.place.name}, ${b.place.stateName} schools`);
  const [first] = found.places;
  if (!first || !first.id.startsWith(b.place.state + "/") || first.id === b.id || found.missing) return;
  return { id: first.id, city: found.runs?.city, say: found.runs?.say };
}
const largest = async (env: Databases, counties: string) =>
  (
    await env.DB_us.prepare(
      "SELECT id FROM places WHERE id IN (SELECT value FROM json_each(?)) ORDER BY population DESC LIMIT 1",
    )
      .bind(JSON.stringify(counties.split("|")))
      .first<{ id: string }>()
  )?.id;

/** Opens the place that holds the number: its own, the district that runs its schools, or its county. */
export async function holding(env: Databases, id: string, topic: Topic, city = "", asked?: Plain["period"]) {
  const b = await open(env, id, city, asked);
  if (!b || topic.tell(b)) return { b };
  b.missed = false;
  if (topic.up === "schools" && ["city", "town", "county"].includes(b.kind)) {
    const other = await schools(env, b).catch(() => undefined);
    const s = other && other.id !== b.id ? await open(env, other.id, other.city, asked) : undefined;
    // Even when it has no number here, the district is the one to ask.
    if (s) return { b: s, runs: other!.say };
  }
  if (topic.up === "county" && ["city", "town"].includes(b.kind) && b.place.county) {
    const county = await largest(env, b.place.county);
    const c = county ? await open(env, county, "", asked) : undefined;
    if (c && topic.tell(c)) return { b: c, runs: `This is counted for all of ${c.name}.` };
  }
  return { b };
}

/** What we do have on the same thing, when what was asked isn't here: for the place itself, or for its whole state. */
export async function closest(env: Databases, id: string, near: string): Promise<Told | undefined> {
  const topic = topicOf.get(near.replace(/-over-time$/, ""));
  if (!topic) return;
  const aspect = near.endsWith("-over-time") || topic.overFirst ? "change" : "level";
  const state = id.split("/")[0];
  for (const at of id === state || state === "tribes" ? [id] : [id, state]) {
    const { b } = await holding(env, at, topic);
    const told = b && tell(b, topic, aspect);
    if (told && !told.lacks) return told;
  }
}

const kinds: [RegExp, string][] = [
  [/\b(?:school )?districts\b|\bschool systems\b/, "districts"],
  [/\bcounties\b|\bparishes\b/, "counties"],
  [/\bcities\b|\bplaces\b|\bmunicipalities\b/, "cities"],
  [/\btowns\b|\btownships\b|\bvillages\b/, "towns"],
  [/\bstates\b|\b(?:which|what) state\b/, "states"],
];

const house = "https://www.house.gov/representatives/find-your-representative";
/** What we don't hold, when all we know about it is that it is narrower than something we do. */
export const narrower = "that for";
export type Asked = {
  id?: string;
  /** The limit that rank and compare share. A list or a comparison reads thousands of rows, so it asks first. */
  analysis?: () => Promise<boolean>;
};
export async function straight(
  env: Databases,
  query: string,
  asked: Asked = {},
): Promise<Straight | undefined> {
  const stop = guard(query);
  if (stop) return stop;
  const located = asked.id
    ? { places: [{ id: asked.id, name: "", kind: "" }] as Place[] }
    : await locate(env.DB_us, query);
  const found: Resolution = located;
  const sure = found.places[0];
  const names = [...(found.terms ?? []), ...found.places.slice(0, 2).map((p) => normalize(p.name))].flatMap(
    (n) => [n, n.replace(/ (?:schools?|school district|county|[iu]?sd|city)$/, "")],
  );
  const plain = plainly(query, new Set(names.flatMap((n) => n.split(" "))));
  const kind = found.places[0]?.kind ?? "";
  const { topic, no, leftover, text } = subjectOf(plain, names, kind);

  // The most and the least of something, in a state or in the country.
  const listing =
    superlative.test(query.toLowerCase()) &&
    topic?.subject &&
    (!sure || sure.kind === "state" || sure.kind === "country");
  const said = kinds.find(([words]) => words.test(text))?.[1];
  if (listing && (said || (sure?.kind === "state" && !/\bspending (?:the )?most\b/.test(text)))) {
    const place = sure?.kind === "state" && said !== "states" ? sure.id : "us";
    const heard = whichOnes(query);
    const order = least.test(query.toLowerCase()) ? "least" : "most";
    const has = subjects.find((x) => x.id === topic.subject)!.kinds;
    const of =
      said ??
      (topic.id === "tax-bill"
        ? "counties"
        : has.includes("school")
          ? "districts"
          : has.includes("city")
            ? "cities"
            : "counties");
    const min = heard?.min;
    const tail = `${order}-${heard?.big && !min ? "big-" : ""}${of}${min && sizes.has(min) ? "-over-" + min : ""}`;
    // Over the limit the older search still has its plain answer.
    if (asked.analysis && !(await asked.analysis())) return;
    const told = await listOf(env, place, topic, tail, { min, limit: heard?.limit });
    if (told) return { kind: "answer", told, topic, aspect: "list", located: found, plain };
  }
  if (found.pair && topic?.subject) {
    const told = await pairOf(
      env,
      found.pair.map((p) => p.id),
      topic,
    );
    if (told) return { kind: "answer", told, topic, aspect: "pair", located: found, plain };
  }
  if (!sure || (found.missing && !found.correction)) {
    // What we don't hold, we hold for no place.
    if (no && !found.missing && !no.record)
      return {
        kind: "missing",
        located: found,
        plain,
        missing: {
          id: no.id,
          what: no.what,
          record: "",
          keeper:
            typeof no.who === "object"
              ? { name: no.who.name, url: no.who.url, say: `${no.who.name}: ${no.who.url}.` }
              : undefined,
        },
      };
    return topic || no ? { kind: "choose", topic, located: found, plain } : undefined;
  }
  if (found.pair && !no && !leftover.length) return;

  const others = found.sure || found.places.length < 2 ? [] : found.places.slice(1);
  if (no || (topic && leftover.length)) {
    const b = await open(env, sure.id);
    if (!b) return;
    // Washington and a few lit places do hold some of these, in files of their own.
    const own = no && (await lit(env, b, no));
    if (own === "entries") return;
    if (no)
      return {
        ...(await notHeld(env, b, no, text)),
        others,
        topic,
        located: found,
        plain,
        leftover: rest(text, undefined),
        ...(own && { maybe: true as const }),
      };
    return {
      kind: "missing",
      book: b,
      others,
      topic,
      located: found,
      plain,
      leftover,
      missing: {
        id: "narrower",
        what: narrower,
        record: "",
        near: topic!.id,
        keeper: await keeper(env, b.place, "place"),
      },
    };
  }
  if (!topic) return leftover.length ? undefined : { kind: "place", located: found, plain, others };

  const told = await forPlace(env, sure.id, topic, aspectOf(query, plain, topic), {
    city: found.runs?.city,
    plain,
    analysis: asked.analysis,
  });
  return told && { ...told, runs: found.runs?.say ?? told.runs, others, located: found, plain };
}

/** One of the things we don't hold, for one place. */
export async function notHeld(env: Databases, b: Book, no: Unheld, text = ""): Promise<Straight> {
  return {
    kind: "missing",
    book: b,
    missing: {
      id: no.id,
      what: no.what,
      say:
        no.id === "council" && b.kind === "county" && /\bmayor\b/.test(text)
          ? "Most counties are led by an elected board, not a mayor."
          : no.say,
      record: no.record ?? "",
      near: no.near,
      keeper: await keeper(env, b.place, no.who, no.record, no.id),
    },
  };
}

/** One subject for one place. A typed question and an address both end here, so they can't differ. */
export async function forPlace(
  env: Databases,
  id: string,
  topic: Topic,
  aspect: Aspect,
  { city, plain, analysis }: { city?: string; plain?: Plain; analysis?: () => Promise<boolean> } = {},
): Promise<Straight | undefined> {
  const { b, runs } = await holding(env, id, topic, city, plain?.period);
  if (!b) return;
  const told =
    aspect === "compared" && (!analysis || (await analysis()))
      ? ((await beside(env, b, topic)) ?? tell(b, topic, "level", plain))
      : tell(b, topic, aspect === "compared" ? "level" : aspect, plain);
  const base = { book: b, topic, aspect, runs };
  if (!told) {
    return {
      ...base,
      kind: "missing",
      missing: {
        id: topic.id,
        near: topic.id,
        what: topic.id === "congress" ? "the members of Congress for" : "a number on this for",
        record: topic.record,
        keeper:
          topic.id === "congress"
            ? {
                name: "The U.S. House",
                url: house,
                say: `The U.S. House finds the member for an address: ${house}.`,
              }
            : await keeper(env, b.place, "place", topic.record, topic.id),
      },
    };
  }
  // A line that isn't in the file, or that nobody reported, isn't an answer. It is something to ask for.
  if (told.lacks && !told.is.value)
    return {
      ...base,
      kind: "missing",
      told,
      missing: {
        id: topic.id,
        what: "",
        record: told.lacks,
        keeper: await keeper(env, b.place, "place", told.lacks, topic.id),
      },
    };
  return { ...base, kind: "answer", told };
}

/** Says if this place's own file may hold what we usually don't: as entries, such as votes and names, which the older search
    reads, or as figures, which count only when that search has a use for every word. */
async function lit(env: Databases, b: Book, no: Unheld): Promise<"entries" | "figures" | undefined> {
  if (b.id === "wa" && ["one-tax", "sales-tax"].includes(no.id)) return "entries";
  if (b.place.state === "wa" && inWashington.has(no.id)) return "entries";
  if (!no.record) return;
  const card = await cardFor(env.ASSETS, b.id).catch(() => undefined);
  const own = (card?.squares as Record<string, { own?: string }> | undefined)?.[no.record]?.own === "loaded";
  return own
    ? ["laws", "officials", "meetings", "elections"].includes(no.record)
      ? "entries"
      : "figures"
    : undefined;
}
const inWashington = new Set(
  "traffic murder theft results drugs lawsuits vendors pensions budget governor audit decisions".split(" "),
);
export { first, manyOf, ordinary, type Subject };
