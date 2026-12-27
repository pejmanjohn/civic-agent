import { topicOf, topics } from "./asks.ts";
import { open } from "./book.ts";
import type { Databases } from "./data.ts";
import { isWord, shortNames, stateIn } from "./evidence.ts";
import { locate, normalize, type Resolution } from "./lookup.ts";
import { flat } from "../../site/src/country/help.ts";
import { counted, listen, wordsOf, type Heard } from "./listen.ts";
import { askOf, forPlace, linkTo } from "./straight.ts";
import { unheld } from "./unheld.ts";
import { plainly } from "./wording.ts";
import { background, civicFirst } from "../../site/src/country/civic.ts";
import {
  asksChange,
  core,
  leftOver,
  shares,
  type Place,
  type Seen,
} from "./used.ts";

/* What the box does when a word is left over: it stops guessing. It says which place it understood and offers up to four of our
   own questions, and which four matters more than anything else here, because the right one is then one tap away. */

type Row = {
  id: string;
  name: string;
  kind: string;
  county: string;
  state: string;
};
export async function placeRow(
  env: Databases,
  id: string,
): Promise<Place | undefined> {
  const p = await env.DB_us.prepare(
    "SELECT p.id,p.name,p.kind,p.county,coalesce(s.name,'') state FROM places p LEFT JOIN places s ON s.id=p.state WHERE p.id=?",
  )
    .bind(id)
    .first<Row>();
  return p ?? undefined;
}
/** The subject of an answer, from its own address. */
export const subjectIn = (link?: string) => {
  const id = /\/ask\/([^/?#]+)/.exec(link ?? "")?.[1];
  return id && (askOf(id)?.topic?.id ?? id);
};
/** The words of a thing we don't hold: what its pattern found, its heading, and what a search for it says. */
export function thingWords(id: string | undefined, typed: string): string {
  const no = unheld.find((u) => u.id === id);
  if (!no) return "";
  const text = flat(typed);
  const found = [...text.matchAll(new RegExp(no.words.source, "g"))].map(
    (m) => m[0],
  );
  // What a council does has five names, and one record.
  const council =
    /^(?:council|minutes|decisions|results|bond-vote|governor)$/.test(no.id)
      ? "council councils commission board mayor minutes vote votes voted voting meeting meetings agenda decide decided decision approve approved pass passed result results"
      : "";
  return [no.what, no.title, no.seek, council, ...found]
    .filter(Boolean)
    .join(" ");
}

/** Whether somebody asks about rent, income or the like. "Is it well run?" doesn't, though the ear hears a little of income in it. */
function aboutBackground(heard: Heard[], words: string, likely: (string | undefined)[]) {
  const text = plainly(words).text;
  const says = topics.some((t) => background(t.id) && t.words.test(text) && !t.not?.test(text));
  if (says || likely.some((t) => t && background(t))) return true;
  const [loudest] = heard.filter((h) => counted.has(h.id));
  if (loudest?.sure >= 0.5) return background(loudest.id);
  const named = (is: boolean) =>
    Math.max(...[...topicOf.keys()].filter((t) => background(t) === is).map((t) => shares(words, t)));
  return named(true) > named(false);
}
/** What people ask most about such a place, in this order. The first four that have an answer are shown when nothing fits. */
const MOST: Record<string, string> = {
  school: "per-student class-size students graduation reading math school-money",
  state: "biggest taxes crime per-student congress people home-value unemployment",
  county: "biggest tax-bill crime police water congress people unemployment home-value rent",
  town: "biggest tax-bill crime students water congress people home-value rent income",
};
export const usual = (env: Databases, id: string, kind = "") =>
  offers(env, id, "", [], (MOST[kind] ?? MOST.town).split(" "), false, true);

export type Offer = { question: string; link: string };
/** Up to four of our own questions about this place that are nearest to somebody's words, and only those that have an answer. */
export async function offers(
  env: Databases,
  id: string,
  typed: string,
  names: string[],
  /** What the box took it for, and what the last answer was about. */
  likely: (string | undefined)[],
  /** The last answer said how it changed. */
  changed = false,
  /** Nothing in the words fits, so `likely` is all there is, in its own order. */
  only = false,
): Promise<Offer[]> {
  const heard = listen(wordsOf(typed, names));
  const score = new Map<string, number>();
  const add = (topic: string, n: number) =>
    topicOf.has(topic) && score.set(topic, (score.get(topic) ?? 0) + n);
  for (const { id: topic, sure } of heard)
    if (counted.has(topic)) add(topic, 3 * sure);
  for (const topic of topicOf.keys()) add(topic, 0.8 * shares(typed, topic));
  likely.forEach((topic, i) => topic && add(topic, only ? 10 - i : 1));
  for (const [topic, more] of only ? [] : Object.entries(FAMILY)) {
    const n = score.get(topic) ?? 0;
    if (n > 0.5) for (const other of more.split(" ")) add(other, 0.35 * n);
  }
  const best = [...score]
    .filter(([, n]) => n >= 0.25)
    .sort((a, b) => b[1] - a[1])
    .slice(0, only ? likely.length : 9);
  const change = asksChange(typed) || changed;
  const all = await Promise.all(
    best.map(async ([topic]) => {
      const s = await forPlace(
        env,
        id,
        topicOf.get(topic)!,
        change ? "change" : "level",
      ).catch(() => undefined);
      return s?.kind === "answer" && s.told && !s.told.lacks && s.told.link
        ? { question: s.told.question, link: s.told.link }
        : undefined;
    }),
  );
  const seen = new Set<string>();
  const told = all
    .filter(
      (o): o is Offer => !!o && !seen.has(o.question) && !!seen.add(o.question),
    )
    .slice(0, 4);
  if (only || aboutBackground(heard, wordsOf(typed, names).join(" "), likely)) return told;
  // The same four, and what is civic in front.
  const subject = (o: Offer) => subjectIn(o.link) ?? "";
  if (!told.length || !told.every((o) => background(subject(o)))) return civicFirst(told, subject);
  // Nothing civic is near their words. Then what people ask first goes before the nearest of these, because they may have meant that one.
  const front = await usual(env, id, (await placeRow(env, id))?.kind);
  return [...front.filter((o) => o.link !== told[0].link).slice(0, 3), told[0]];
}
/** Whoever asks for one of these may mean the other. */
const FAMILY: Record<string, string> = {
  "tax-bill": "tax-rate property-tax receipt property-tax-why",
  "tax-rate": "tax-bill receipt property-tax",
  "property-tax": "tax-bill money-in tax-rate",
  receipt: "tax-rate tax-bill property-tax",
  "money-in": "property-tax spending biggest",
  spending: "biggest money-in debt building",
  police: "police-staff crime police-pay",
  "police-staff": "police crime",
  fire: "fire-staff",
  "fire-staff": "fire",
  crime: "property-crime murder police",
  "property-crime": "crime burglary vehicle-theft",
  burglary: "property-crime vehicle-theft robbery",
  "vehicle-theft": "property-crime burglary",
  rent: "own-home home-value income",
  "own-home": "rent home-value",
  "home-value": "rent tax-bill own-home",
  income: "poverty weekly-pay unemployment",
  poverty: "child-poverty income",
  "child-poverty": "poverty students",
  people: "age born-abroad",
  age: "people",
  students: "per-student class-size graduation",
  "per-student": "students class-size teachers",
  "class-size": "teachers students",
  teachers: "class-size students pay",
  graduation: "math reading students college",
  reading: "math graduation",
  math: "reading graduation",
  staff: "pay spending police-staff",
  pay: "staff police-pay teachers",
  debt: "interest spending",
  interest: "debt",
  commute: "transit",
  transit: "commute",
  college: "graduation income",
  water: "water-spending",
  voted: "registered how-people-vote",
  registered: "voted",
};

/** "Newton spend more?" after an answer about Brookline: a word that is left over and is a town of the same state. */
export async function newPlace(
  env: Databases,
  typed: string,
  left: string[],
  was: string,
): Promise<string | undefined> {
  const words = flat(typed).trim().split(" ");
  for (const w of left.filter((x) => x.length > 3)) {
    const at = words.indexOf(w);
    for (const name of [words.slice(at, at + 2).join(" "), w]) {
      const { places, missing, correction, loose } = await locate(
        env.DB_us,
        name,
        false,
        { place: was },
      );
      const [p] = places;
      if (
        p &&
        !missing &&
        !correction &&
        !loose &&
        ["city", "town", "county"].includes(p.kind ?? "") &&
        p.id !== was &&
        p.id.split("/")[0] === was.split("/")[0]
      )
        return p.id;
    }
  }
}
/** Short ways to write a part of a name. */
const SHORT: Record<string, string> = {
  pk: "park",
  hts: "heights",
  hgts: "heights",
  spgs: "springs",
  spngs: "springs",
  rpds: "rapids",
  bch: "beach",
  vly: "valley",
  jct: "junction",
  grv: "grove",
  hls: "hills",
  hlls: "hills",
  lk: "lake",
  isl: "island",
  vlg: "village",
  crk: "creek",
  brk: "brook",
  ctr: "center",
  mtn: "mountain",
  ft: "fort",
  mt: "mount",
  pt: "point",
  rvr: "river",
  frk: "fork",
  gdns: "gardens",
};
export const inFull = (typed: string) =>
  typed.replace(/\b[a-z]{2,5}\b/gi, (w) => SHORT[w.toLowerCase()] ?? w);

/** What is left over from somebody's words after this answer. `terms` is what the place was found by. */
export async function leftIn(
  env: Databases,
  typed: string,
  a: {
    about?: string;
    question: string;
    instead?: string;
    say: string;
    line?: string;
    as_of?: string;
    link?: string;
    place?: { id: string };
    missing?: { about?: string; subject?: string };
  },
  terms: string[] = [],
  /** They were asked which place it is, so a word that is none in English was its name: "barrow alaska". */
  picked = false,
): Promise<{ left: string[]; place?: Place; topic?: string }> {
  const place = a.place && (await placeRow(env, a.place.id));
  const seats = /\blegislature\b/.test(a.question)
    ? "legislature"
    : /\bCongress\b/.test(a.question)
      ? "congress"
      : undefined;
  const topic =
    subjectIn(a.link) ??
    a.about ??
    a.missing?.subject ??
    a.missing?.about ??
    seats;
  const seen: Seen = {
    topic,
    said: [a.question, a.instead, a.say, a.as_of, thingWords(topic, typed)]
      .filter(Boolean)
      .join(" . "),
    terms,
    place,
    open: a.missing?.about,
  };
  const left = leftOver(core(typed), seen);
  return {
    left: picked ? left.filter((w) => isWord(w) && !WAY.test(w)) : left,
    place,
    topic,
  };
}
const WAY =
  /^(?:north|south|east|west|northeast|northwest|southeast|southwest|across|near|by)\w*$/;

/* ---------- which place, when the kind of place is said ---------- */

const sure = (
  p: { id: string; name: string; kind: string; county: string },
  words: string,
): Resolution => ({
  places: [
    { id: p.id, name: p.name, kind: p.kind, county: p.county },
  ] as Resolution["places"],
  sure: true,
  terms: [words],
});
/** "Wayne twp marion co indiana" is that township, and never the big city of the county. "Erie co pa" is Erie County in
    Pennsylvania, though "co" is Colorado, too. */
export async function townshipOrCounty(
  env: Databases,
  typed: string,
): Promise<Resolution | undefined> {
  const text = flat(typed).trim();
  const town =
    /\b((?:[a-z]+ ){1,3})(?:twp|twsp|township)(?: in)? ((?:[a-z]+ ){1,3}?)(?:co|cnty|cty|county) (.+)$/.exec(
      text,
    );
  if (town) {
    const [, name, county, rest] = town;
    const state = stateFirst(rest);
    const names = name.trim().split(" ");
    if (state)
      for (let i = 0; i < names.length; i++) {
        const own = names.slice(i).join(" ");
        const [town, main] = [own, county.trim()].map((n) =>
          n.replaceAll(" ", "-"),
        );
        // Its county stands in its id when several of them have the name.
        const found = await env.DB_us.prepare(
          `SELECT id,name,kind,county FROM places WHERE active=1 AND (id IN (?1||'-'||?2,?3||'-'||?2)
            OR id IN (?1,?3) AND instr('|'||county||'|',?4)>0) LIMIT 2`,
        )
          .bind(
            `${state}/${town}-township`,
            `${main}-county`,
            `${state}/${town}-charter-township`,
            `|${state}/${main}-county|`,
          )
          .all<{ id: string; name: string; kind: string; county: string }>();
        if (found.results.length === 1)
          return sure(
            found.results[0],
            `${own} twp township ${county}co county ${rest.split(" ").slice(0, 2).join(" ")}`,
          );
      }
  }
  const wide = /\b((?:[a-z]+ ){1,3})(?:co|cnty|cty) (.+)$/.exec(text);
  const state = wide && stateFirst(wide[2]);
  if (!wide || !state || state === "co") return;
  const names = wide[1].trim().split(" ");
  for (let i = 0; i < names.length; i++) {
    const own = names.slice(i).join(" ");
    const p = await env.DB_us.prepare(
      "SELECT id,name,kind,county FROM places WHERE id=? AND active=1",
    )
      .bind(`${state}/${own.replaceAll(" ", "-")}-county`)
      .first<{ id: string; name: string; kind: string; county: string }>();
    if (p)
      return sure(
        p,
        `${own} co county ${wide[2].split(" ").slice(0, 2).join(" ")}`,
      );
  }
}
/** The state that words begin with. */
function stateFirst(rest: string): string | undefined {
  const words = rest.split(" ");
  return stateIn(words.slice(0, 2).join(" "))?.code ?? stateIn(words[0])?.code;
}
/** "The whole county, not just town" is the county, and "tulsa tps" are Tulsa's public schools. */
export async function wider(
  env: Databases,
  typed: string,
  at: Resolution,
  hint: { place?: string; state?: string },
): Promise<Resolution> {
  const [p] = at.places;
  if (!p || !["city", "town"].includes(p.kind ?? "") || at.pair || at.several)
    return at;
  const text = flat(typed);
  const letter = normalize(p.name)[0];
  const schools = text
    .trim()
    .split(" ")
    .find((w) => /^[a-z]ps$/.test(w) && w[0] === letter);
  if (schools) {
    const found = await locate(
      env.DB_us,
      `${p.name} public schools, ${stateName(p.id)}`,
      false,
      hint,
    );
    if (found.places[0]?.kind === "school")
      return { ...found, sure: true, terms: [...(at.terms ?? []), schools] };
  }
  if (
    !/ (?:the|whole|entire|all|our|this|that|full|total) (?:(?:whole|entire) )?(?:county|parish) | (?:county|parish) ?wide | countywide /.test(
      text,
    )
  )
    return at;
  const [state, name] = p.id.split("/");
  const same = await env.DB_us.prepare(
    "SELECT id,name,kind,county FROM places WHERE id=? AND active=1",
  )
    .bind(`${state}/${name}-county`)
    .first<{ id: string; name: string; kind: string; county: string }>();
  const main = (p.county ?? "").split("|")[0];
  const county =
    same ??
    (main
      ? await env.DB_us.prepare(
          "SELECT id,name,kind,county FROM places WHERE id=? AND active=1",
        )
          .bind(main)
          .first<{ id: string; name: string; kind: string; county: string }>()
      : undefined);
  return county
    ? sure(county, (at.terms ?? []).join(" ") + " county wide")
    : at;
}
const stateName = (id: string) => id.split("/")[0].toUpperCase();
/** "Cowtown tx": a name that nobody here knows stands before the state. */
export function strangeTown(
  typed: string,
  left: string[],
  state: string,
  name: string,
): boolean {
  const words = flat(typed).trim().split(" ");
  const names = [state, normalize(name), ...shortNames(state)];
  return left.some((w) => {
    const next = words
      .slice(words.indexOf(w) + 1, words.indexOf(w) + 4)
      .join(" ");
    return names.some((n) => ` ${next} `.includes(` ${n} `));
  });
}
export { linkTo };
