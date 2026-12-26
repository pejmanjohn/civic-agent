import { offers, placeRow } from "./careful.ts";
import { locate, normalize } from "./lookup.ts";
import { shortNames } from "./evidence.ts";
import type { Databases } from "./data.ts";
import { periodOf } from "./wording.ts";
import { flat } from "../../site/src/country/help.ts";
import type { Answer } from "../../site/src/country/answer.ts";

type Offer = NonNullable<Answer["offers"]>[number];

/* BOX=tap: nothing that somebody typed gets a number straight. What would have been the answer is the first of up to four of
   our own questions, and a tap opens it. So a sentence that was read wrongly costs a tap and never tells anybody a wrong thing. */

/** What people ask most about such a place, in this order. The first four that have an answer are shown when nothing fits. */
const MOST: Record<string, string> = {
  school: "per-student class-size students graduation reading math school-money",
  state: "biggest crime people taxes per-student home-value unemployment",
  county: "tax-bill crime biggest people unemployment home-value rent",
  town: "tax-bill crime students biggest home-value rent people water income",
};
const most = (kind = "") => (MOST[kind] ?? MOST.town).split(" ");

/** A name alone opens its page, as it always did. A sentence with nothing in it but the name doesn't. */
const nameAlone = (q: string) =>
  q.length <= 40 && !/[?!]|\b(?:who|what|when|where|why|how|is|are|was|were|do|does|did|can|could|has|have|will|should|my|i|we|about|tell)\b/i.test(q);

const SAYS_SCHOOLS = / (?:schools?|isd|usd|school district) /;
const SAYS_COUNTY = / (?:county|parish) /;
const SAYS_NATION = / (?:nation|tribe|tribal|reservation|pueblo|rancheria|band of) /;
type Row = { id: string; name: string; kind: string; state: string };
const rowOf = (env: Databases, id: string) =>
  env.DB_us.prepare(
    "SELECT p.id,p.name,p.kind,(SELECT s.name FROM places s WHERE s.id=substr(p.id,1,2)) state FROM places p WHERE p.id=? AND p.active=1",
  )
    .bind(id)
    .first<Row>();
const asChoice = (r: Row) => ({ id: r.id, name: `${r.name}, ${r.state}`, link: "/" + r.id });

/** The county, the school district or the nation of the same name, when that is what stands in the words and the place that was
    found is another one: "Fairfax County schools" and the City of Fairfax, the Cherokee Nation and the town of Cherokee. */
async function others(env: Databases, q: string, id: string): Promise<Row[]> {
  const text = flat(q);
  const p = await placeRow(env, id);
  if (!p || !id.includes("/")) return [];
  const [state] = id.split("/");
  const found: (Row | null | undefined)[] = [];
  const named = async (words: string, kind: RegExp) => {
    const { places, missing } = await locate(env.DB_us, words, false, { state }).catch(() => ({ places: [], missing: "" }));
    return !missing && kind.test(places[0]?.kind ?? "") ? rowOf(env, places[0].id) : undefined;
  };
  const county = SAYS_COUNTY.test(text) && p.kind !== "county" ? / ((?:[a-z]+ ){1,3})(?:county|parish) /.exec(text)?.[1].trim().split(" ") : undefined;
  if (county)
    for (let i = 0; i < county.length; i++) {
      const name = county.slice(i).join("-");
      const own = (await rowOf(env, `${state}/${name}-county`)) ?? (await rowOf(env, `${state}/${name}-parish`));
      if (!own) continue;
      // The district that runs the schools of that whole county.
      if (SAYS_SCHOOLS.test(text)) found.push(await rowOf(env, `${state}/schools/${name}-county`), await named(`${county.slice(i).join(" ")} county public schools`, /^school$/));
      found.push(own);
      break;
    }
  if (SAYS_NATION.test(text) && !/tribe|nation/.test(p.kind ?? "")) found.push(await named(`${p.name} nation`, /tribe|nation/));
  const seen = new Set([id]);
  return found.filter((r): r is Row => !!r && !seen.has(r.id) && !!seen.add(r.id));
}
/** The district and the county of the towns that fit, when the words are about schools or a county. */
async function besideTowns(env: Databases, q: string, a: Answer): Promise<Answer> {
  const text = flat(q), list = a.choose ?? [];
  if (!list.length || !(SAYS_SCHOOLS.test(text) || SAYS_COUNTY.test(text))) return a;
  const more: Row[] = [];
  for (const { id } of list.slice(0, 3)) {
    const p = await placeRow(env, id);
    if (!p || !["city", "town"].includes(p.kind ?? "")) continue;
    const county = SAYS_COUNTY.test(text) && p.county ? await rowOf(env, p.county.split("|")[0]) : undefined;
    const { places } = SAYS_SCHOOLS.test(text)
      ? await locate(env.DB_us, `${p.name} schools`, false, { state: id.split("/")[0] }).catch(() => ({ places: [] }))
      : { places: [] };
    const school = places[0]?.kind === "school" && places[0].id.split("/")[0] === id.split("/")[0] ? await rowOf(env, places[0].id) : undefined;
    for (const r of [school, county]) if (r && ![...list, ...more].some((x) => x.id === r.id)) more.push(r);
  }
  return more.length ? { ...a, choose: [...list.slice(0, 7 - Math.min(more.length, 3)), ...more.slice(0, 3).map(asChoice)] } : a;
}

/** "Township in Essex County, 8,204 people" tells two of them apart by the county, and "Where?" comes without the whole
    country's number. No number stands on these screens but a ZIP code that somebody typed. */
const bare = ({ line, word, draw, near, as_of, source, ...a }: Answer): Answer => ({
  ...(a.kind === "choose" ? {} : { line, near }),
  ...a,
  ...(a.kind === "choose" && /\d/.test(a.say.replace(/\b\d{5}\b/, "")) && { say: "Type a town and its state, or a ZIP code." }),
  ...(a.choose && { choose: a.choose.map(({ say, ...c }) => ({ ...c, ...(say && !/\d/.test(say.replace(/,? ?[\d,]+ people$/, "")) && { say: say.replace(/,? ?[\d,]+ people$/, "") }) })) }),
});
/** Places elsewhere with the name that somebody typed without its state, the largest first. Home wins, and says so. */
async function namesakes(env: Databases, q: string, p: { id: string; state: string; name: string }, names: string[]): Promise<Known[]> {
  if (!p.id.includes("/") || /\b\d{5}\b/.test(q)) return [];
  // "Richmond TX" and "Texas, Richmond" have said it. "In" and "or" are words first, so a code has to follow the name.
  const [state] = p.id.split("/"), states = [p.state, ...shortNames(state)].map(normalize).filter((n) => n.length > 2);
  const text = ` ${normalize(q)} `, mine = normalize(p.name);
  const own = [mine, ...names.map(normalize)].filter((n) => n.length > 2 && (n === mine || !states.includes(n)) && text.includes(` ${n} `));
  const called = own.sort((a, b) => b.length - a.length)[0];
  if (!called || states.some((n) => n !== called && text.includes(` ${n} `)) || text.includes(` ${called} ${state} `)) return [];
  const { results } = await env.DB_us.prepare(
    `SELECT p.id,p.name,p.kind,p.population,(SELECT s.name FROM places s WHERE s.id=substr(p.id,1,2)) state
     FROM name_index n JOIN places p ON p.id=n.id WHERE n.term=? AND p.active=1 AND p.kind IN ('city','town') AND p.id<>? AND p.population>=10000
     ORDER BY p.population DESC LIMIT 3`,
  )
    .bind(called, p.id)
    .all<Known>();
  return results;
}
type Known = Row & { population: number };
/** What the careful box would have shown, as questions to tap. */
export async function toTap(
  env: Databases,
  { q, pick }: { q: string; pick?: string },
  a: Answer,
  names: string[],
): Promise<Answer> {
  if (a.kind === "urgent" || a.lang) return a;
  if (a.kind === "choose") return bare(await besideTowns(env, q, a));
  const p = a.place;
  if (!p || (a.kind === "place" && a.link === "/address")) return a;
  const same = pick ? [] : await namesakes(env, q, p, names);
  if (a.kind === "place" && (a.instead || nameAlone(q))) {
    // The page opens at once, unless far more people mean another one.
    const size = await env.DB_us.prepare("SELECT population FROM places WHERE id=?").bind(p.id).first<number>("population");
    const far = same.some((s) => s.population >= 50_000 && (s.population >= 5 * (size ?? 0) || !normalize(q).includes(normalize(p.name))));
    const own = far ? await rowOf(env, p.id) : undefined;
    if (!own) return bare(a);
    return { kind: "choose", question: "Which place do you mean?", say: "More than one has that name.", choose: [own, ...same].map(asChoice), more: [] };
  }
  const beside = pick ? [] : await others(env, q, p.id);
  if (beside.length) {
    const own = await rowOf(env, p.id);
    return {
      kind: "choose",
      question: "Which place do you mean?",
      say: "More than one has that name.",
      choose: [...beside, ...(own ? [own] : [])].map(asChoice),
      more: [],
    };
  }
  // "SD city budget": they said that it is a city, and South Dakota is none.
  const kind = a.kind === "unsure" && !p.id.includes("/") && p.id !== "us" ? / (city|town|county) /.exec(flat(q))?.[1] : undefined;
  if (kind)
    return { kind: "choose", question: `Which ${kind} do you mean?`, say: "Type its name and its state.", choose: [], more: [] };
  const row = await placeRow(env, p.id);
  const topic = /\/ask\/([a-z0-9-]+)$/.exec(a.link ?? "")?.[1];
  const top = a.kind === "answer" ? a : a.kind === "missing" && a.near ? ({ ...a.near, kind: "answer", place: p, more: [] } as Answer) : undefined;
  // A number from a place's own file has no address of its own, only the place's, and the page of a subject shows its newest
  // year. So those offers bring their answer along, and a tap shows exactly that one.
  const first: Offer[] = top
    ? [{ question: top.question, link: top.link || p.link, ...((!top.link?.includes("/ask/") || periodOf(q)) && { answer: top }) }]
    : [];
  const near =
    a.kind === "unsure" ? (a.offers ?? []) : await offers(env, p.id, q, [...names, p.name], [topic?.replace(/-(?:now|over-time)$/, "")]);
  let list = [...first, ...near.filter((o) => o.question !== top?.question && o.link !== top?.link)].slice(0, 4);
  if (!list.length) list = await offers(env, p.id, "", [], most(row?.kind), false, true);
  // "Marion or Indianapolis?" becomes the question without the comparison, or Indianapolis would stand beside itself.
  const on = /\/ask\/[^/]+/.exec(first[0]?.link ?? list[0]?.link ?? "")?.[0] ?? "";
  const several = same.length ? same.map((r) => ({ ...asChoice(r), link: `/${r.id}${on}` })) : a.kind === "place" ? undefined : a.choose;
  const run = a.instead?.match(/^[^.]* has no [^.]*government\.[^.]*\.|^This is counted for all of [^.]*\./)?.[0];
  return {
    kind: "unsure",
    ...(run && { instead: run }),
    question: `About ${p.name}${several?.length && p.id.includes("/") ? `, ${p.state}` : ""} we have:`,
    say: list.length ? "" : `${p.name} has a page with everything we know about it.`,
    offers: list,
    ...(several?.length && { choose: several.slice(0, 3).map(({ id, name, link }) => ({ id, name, link })) }),
    // What we know that we don't have, and who does. It is no promise, so it doesn't stand among the questions.
    ...(a.kind === "missing" && a.link?.includes("/ask/") && { lacks: { question: a.question, link: a.link, ...(a.missing?.record && { record: a.missing.record }) } }),
    ...(a.kind === "missing" && a.missing?.url && !a.link && { site: { name: a.missing.page ?? `${p.name}’s website`, url: a.missing.url } }),
    more: [],
    place: p,
  };
}
