import { offers, placeRow } from "./careful.ts";
import { locate, normalize } from "./lookup.ts";
import { shortNames } from "./evidence.ts";
import { countiesCalled, doubt, MORE, NAMES, noCounty, rowOf, SAYS_COUNTY, SAYS_SCHOOLS, stateSaid, strangers, toAdd, townsCalled, townshipsCalled, type Row } from "./namesakes.ts";
import { open } from "./book.ts";
import { asksBudget, budgetIn, ownBudget, saysNoBudget } from "./own-file.ts";
import type { Databases } from "./data.ts";
import { periodOf, type Period } from "./wording.ts";
import { topicOf } from "./asks.ts";
import { flat } from "../../site/src/country/help.ts";
import type { Answer } from "../../site/src/country/answer.ts";
import type { Found } from "./careful.ts";
import { describes } from "./follow.ts";
import { aboutWhere } from "./straight.ts";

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

const asChoice = (r: Pick<Row, "id" | "name" | "state">) => ({ id: r.id, name: r.state ? `${r.name}, ${r.state}` : r.name, link: "/" + r.id });
/** "warren county" from "oh/warren-county": Ohio has eight called Salem Township. */
const countyOf = (r: Row) => (r.county ?? "").split("|")[0]?.split("/")[1]?.replace(/(?:^|-)[a-z]/g, (c) => c.replace("-", " ").toUpperCase());
function ask(say: string, places: Row[], on = ""): Answer {
  const list = places.filter((r, i, a) => a.findIndex((o) => o.id === r.id) === i).slice(0, 7);
  const twice = (r: Row) => list.some((o) => o !== r && o.name === r.name && o.state === r.state);
  return {
    kind: "choose",
    question: "Which place do you mean?",
    say,
    choose: list.map((r) => ({ ...asChoice(r), ...(twice(r) && countyOf(r) && { say: `In ${countyOf(r)}` }), link: `/${r.id}${on}` })),
    more: [],
  };
}
const CLOSEST = "We don’t know that name. This is the closest.";
/** The district and the county of the towns that fit, when the words are about schools or a county. */
async function besideTowns(env: Databases, q: string, a: Answer, names: string[]): Promise<Answer> {
  const text = flat(q), list = a.choose ?? [];
  if (!list.length || !(SAYS_SCHOOLS.test(text) || SAYS_COUNTY.test(text))) return a;
  const more: Row[] = [];
  // "Fairfax schools" is the name of a district in Missouri, and most people who say it mean the city or the county in Virginia.
  if (list.every((c) => c.id.includes("/schools/")) && !list.some((c) => stateSaid(q, c.id, "")))
    more.push(...(await townsCalled(env, names.map(normalize), 2)), ...(await countiesCalled(env, `${names.map(normalize).find((n) => !/ schools?$/.test(n)) ?? ""} county`)).filter((r) => r.population >= 100_000).slice(0, 1));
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
  const added = more.filter((r, i) => more.findIndex((o) => o.id === r.id) === i).slice(0, 3);
  return added.length ? { ...a, choose: [...list.slice(0, 7 - added.length), ...added.map(asChoice)] } : a;
}

/** All counties of a name: "Orange County schools" can be in eight states. With a state in the words, only the one there. */
async function anyCounty(env: Databases, q: string): Promise<Row[]> {
  if (!SAYS_COUNTY.test(flat(q))) return [];
  const all = await countiesCalled(env, q), said = all.filter((r) => stateSaid(q, r.id, r.state));
  return said.length ? said : all;
}
/** "Township in Essex County, 8,204 people" tells two of them apart by the county, and "Where?" comes without the whole
    country's number. No number stands on these screens but a ZIP code that somebody typed. */
const bare = ({ line, word, draw, near, as_of, source, ...a }: Answer): Answer => ({
  ...(a.kind === "choose" ? {} : { line, near }),
  ...a,
  ...(a.kind === "choose" && /\d/.test(a.say.replace(/\b\d{5}\b/, "")) && { say: (a.choose?.length ?? 0) > 1 ? NAMES : "Type a town and its state, or a ZIP code." }),
  ...(a.choose && { choose: a.choose.map(({ say, ...c }) => ({ ...c, ...(say && !/\d/.test(say.replace(/,? ?[\d,]+ people$/, "")) && { say: say.replace(/,? ?[\d,]+ people$/, "") }) })) }),
});
/** The city of a school district is no rival of it. */
const ownCity = (school: string, town: string) => school.includes("/schools/") && school.split("/")[0] === town.split("/")[0];
/** Places elsewhere with the name that somebody typed without its state, the largest first. */
async function namesakes(env: Databases, q: string, p: { id: string; state: string; name: string }, names: string[]): Promise<Row[]> {
  if (!p.id.includes("/") || /\b\d{5}\b/.test(q)) return [];
  // "Richmond TX" and "Texas, Richmond" have said it. "In" and "or" are words first, so a code has to follow the name.
  const [state] = p.id.split("/"), states = [p.state, ...shortNames(state)].map(normalize).filter((n) => n.length > 2);
  const text = ` ${normalize(q)} `, mine = normalize(p.name);
  const own = [mine, ...names.map(normalize)].filter((n) => n.length > 2 && (n === mine || !states.includes(n)) && text.includes(` ${n} `));
  // "Burlington schools" are those of a Burlington.
  const full = own.sort((a, b) => b.length - a.length)[0], called = full?.replace(/ (?:public )?(?:schools?|school district)$/, "");
  if (!called || states.some((n) => n !== called && text.includes(` ${n} `)) || text.includes(` ${called} ${state} `)) return [];
  // "Houston schools" says that it is the district. After "teachers in Houston" the city is worth a line.
  return (await townsCalled(env, [called], 4)).filter((r) => r.id !== p.id && !(called !== full && ownCity(p.id, r.id))).slice(0, 3);
}
/** The places to choose from when the one that was found isn't surely meant, and otherwise those with its name to offer beside it. */
async function otherPlaces(
  env: Databases,
  { q, state }: { q: string; state?: string },
  p: NonNullable<Answer["place"]>,
  names: Found,
  /** Nothing but a name was typed, and its page would open at once. */
  alone: boolean,
): Promise<{ ask?: Answer; same: Row[] }> {
  const row = await placeRow(env, p.id);
  if (!row) return { same: [] };
  const counties = stateSaid(q, p.id, p.state) ? [] : await anyCounty(env, q);
  if (counties.length > 1 || (counties[0] && counties[0].id !== p.id && row.kind !== "county")) {
    const others = counties.filter((r) => r.id !== p.id && r.id.split("/")[0] !== p.id.split("/")[0]);
    const mine = counties.find((r) => r.id === p.id);
    // They are in that state, or nearly everybody means this one.
    const sure = mine && (p.id.startsWith(state + "/") || (row.kind === "county" && others.every((r) => mine.population >= 10 * r.population)));
    if (sure) return { same: others.filter((r) => 10 * r.population > mine.population).slice(0, 3) };
    const own = mine ? undefined : await rowOf(env, p.id);
    const all = [...counties, ...(own ? [own] : [])].sort((a, b) => Number(b.id.startsWith(state + "/")) - Number(a.id.startsWith(state + "/")));
    return { ask: ask(all.length > 7 ? MORE : NAMES, all), same: [] };
  }
  const not = await doubt(env, q, row, names);
  if (not) return { ask: ask(not.say, not.places), same: [] };
  if (names.corrected) {
    // "Tempe, Pennsylvania" was read as Temple. Whoever means the one in Arizona finds it here.
    const exact = (await strangers(env, q, p.id.split("/")[0], p.state)).filter((r) => r.id !== p.id);
    const own = exact.length || alone ? await rowOf(env, p.id) : undefined;
    if (own) return { ask: ask(exact.length ? "We don’t find that name there. These are the closest." : CLOSEST, [own, ...exact]), same: [] };
  }
  return { same: await namesakes(env, q, p, names) };
}
/** The place's own newest budget, for whoever says "budget", whatever else stands in the words. `whole` when the question is about all
    of it, and not about one service. */
async function planOf(env: Databases, id: string, topic: string | undefined, asked?: Period) {
  const b = await open(env, id);
  const about = topic ? (budgetIn(topic) ?? topic) : "budget";
  const all = b && b.kind !== "school" ? !topicOf.has(about) || ["spending", "biggest"].includes(about) : true;
  // What a town plans to spend says nothing about schools that somebody else runs.
  if (!b || (b.kind !== "school" && topicOf.get(about)?.up === "schools")) return;
  const own = (await ownBudget(env, b, all ? "budget" : about, asked)) ?? (await ownBudget(env, b, "budget", asked));
  return own && { question: own.answer.question, link: own.answer.link!, whole: all || own.answer.link!.includes("/ask/budget-") };
}
/** An answer as a question to tap. Its address opens exactly this one. What an address can't say comes along, and a tap shows it: a line
    from a town's own minutes, or that we don't have the year they asked for. */
const offerOf = (q: string, a: Answer, page: string): Offer => ({
  question: a.question,
  link: a.link || page,
  ...((!a.link?.includes("/ask/") || (periodOf(q) && a.instead)) && { answer: a }),
});
/** The whole country, a list of states, or a vote in Congress. They have no place to name, and their number waits for a tap, too. */
async function ofNoTown(env: Databases, q: string, a: Answer): Promise<Answer> {
  const top = a.kind === "answer" ? a : a.near;
  if (!top) return a;
  const us = /^\/us\/ask\/([^/]+)/.exec(a.link ?? top.link ?? "")?.[1];
  const more = us ? await offers(env, "us", q, ["us", "usa", "america", "united states", "country", "nation"], [us.replace(/-(?:rate|over-time|compared)$/, "")]) : [];
  const first = offerOf(q, { ...top, kind: "answer", more: a.more }, "/us/answers");
  return {
    kind: "unsure",
    question: us ? "About the United States we have:" : "We have:",
    say: "",
    offers: [first, ...more.filter((o) => o.link !== first.link && o.question !== first.question)].slice(0, 4),
    ...(a.kind === "missing" && a.link?.includes("/ask/") && { lacks: { question: a.question, link: a.link } }),
    more: [],
  };
}
type Asked = { q: string; pick?: string; state?: string };
/** What the careful box would have shown, as questions to tap. */
export async function toTap(env: Databases, asked: Asked, a: Answer, names: Found): Promise<Answer> {
  return allSaid(env, asked.q, names, await tapped(env, asked, a, names));
}
/** A list that doesn't show every place of the name says so, and what to add. */
async function allSaid(env: Databases, q: string, names: string[], a: Answer): Promise<Answer> {
  if (!a.choose?.length || a.lang || !(a.kind === "unsure" || [NAMES, "More than one fits."].includes(a.say))) return a;
  const shown = a.kind === "unsure" && a.place ? [...a.choose, a.place] : a.choose;
  const add = await toAdd(env, q, names, shown);
  return !add ? a : a.kind === "unsure" ? { ...a, add } : { ...a, say: `${a.say} ${add}` };
}
async function tapped(env: Databases, { q, pick, state }: Asked, a: Answer, names: Found): Promise<Answer> {
  if (a.kind === "urgent" || a.lang) return a;
  const none = pick ? undefined : await noCounty(env, q);
  // Each place leads to the same question there.
  const on = /\/ask\/[^/]+/.exec(a.link ?? a.choose?.[0]?.link ?? "")?.[0];
  if (none) return ask(none.say, none.places, on);
  if (a.kind === "choose") {
    const towns = pick ? [] : await townshipsCalled(env, q);
    const all = pick ? [] : towns.length > 1 ? towns : await anyCounty(env, q);
    if (all.length > 1) return ask(all.length > 7 ? MORE : NAMES, all, on);
    const list = await besideTowns(env, q, a, names);
    // "Salt Lake County" is one, and no Lake County.
    // "Crime" by itself: the whole country is one place to tap, and no number stands there.
    if (!list.choose?.length && list.link) return { kind: "choose", question: "Where?", say: "", choose: [{ id: "us", name: "The whole country", link: list.link }], more: [] };
    if (all.length && list.choose?.length) return bare({ ...list, choose: [asChoice(all[0]), ...(list.choose ?? []).filter((c) => c.id !== all[0].id)].slice(0, 7) });
    return bare(list);
  }
  const p = a.place;
  if (!p) return ofNoTown(env, q, a);
  if (a.kind === "place" && a.link === "/address") return a;
  const { ask: which, same } = pick ? { ask: undefined, same: [] } : await otherPlaces(env, { q, state }, p, names, a.kind === "place");
  if (which) return { ...which, choose: which.choose!.map((c) => ({ ...c, link: c.link + (on ?? "") })) };
  if (a.kind === "place" && (a.instead || nameAlone(q))) {
    // The page opens at once, unless far more people mean another one.
    const own = await rowOf(env, p.id);
    // "Burlington schools" are run by a county in North Carolina. Vermont's Burlington is as likely, and "Dallas schools" are in Texas.
    const schools = SAYS_SCHOOLS.test(flat(q)) && !normalize(q).includes(normalize(p.name));
    const elsewhere = (r: Row) => r.id.split("/")[0] !== p.id.split("/")[0] && 10 * r.population > (own?.population ?? 0);
    const far = schools ? same.some(elsewhere) : same.some((s) => s.population >= 50_000 && (s.population >= 5 * (own?.population ?? 0) || !normalize(q).includes(normalize(p.name))));
    return own && far ? ask(NAMES, [own, ...same]) : bare(a);
  }
  // "SD city budget": they said that it is a city, and South Dakota is none.
  const kind = a.kind === "unsure" && !p.id.includes("/") && p.id !== "us" ? / (city|town|county) /.exec(flat(q))?.[1] : undefined;
  if (kind)
    return { kind: "choose", question: `Which ${kind} do you mean?`, say: `${p.name} is a state.`, choose: [], more: [], place: p };
  const row = await placeRow(env, p.id);
  const topic = /\/ask\/([a-z0-9-]+)(?:\/\d{4}(?:-\d\d)?)?$/.exec(a.link ?? "")?.[1];
  const top = a.kind === "answer" ? a : a.kind === "missing" && a.near ? ({ ...a.near, kind: "answer", place: p, more: [] } as Answer) : undefined;
  const plan = asksBudget(q) ? await planOf(env, p.id, topic ?? a.missing?.subject, periodOf(q)) : undefined;
  const first: Offer[] = top ? [offerOf(q, top, p.link)] : [];
  // The police of a town that doesn't list them apart: what they cost comes first, and then the whole budget.
  if (plan && !first.some((o) => o.question === plan.question)) first.splice(top && !plan.whole ? 1 : 0, 0, { question: plan.question, link: plan.link });
  const near =
    a.kind === "unsure" && (a.offers?.length || !plan) ? (a.offers ?? []) : await offers(env, p.id, q, [...names, p.name], [topic?.replace(/-(?:now|over-time)$/, ""), plan && "spending"]);
  let list = [...first, ...near.filter((o) => !first.some((f) => f.question === o.question || f.link === o.link))].slice(0, 4);
  if (!list.length) list = await offers(env, p.id, "", [], most(row?.kind), false, true);
  // "Marion or Indianapolis?" becomes the question without the comparison, or Indianapolis would stand beside itself.
  const there = /\/ask\/[^/]+/.exec(first[0]?.link ?? list[0]?.link ?? "")?.[0] ?? "";
  const several = same.length ? same.map((r) => ({ ...asChoice(r), link: `/${r.id}${there}` })) : a.kind === "place" ? undefined : a.choose;
  const closest = !pick && names.corrected && CLOSEST;
  const run = [closest, a.instead?.match(/^[^.]* has no [^.]*government\.[^.]*\.|^This is counted for all of [^.]*\./)?.[0], a.instead?.match(saysNoBudget)?.[0]]
    .filter(Boolean)
    .join(" ");
  // Dallas is the one in Texas for nearly everybody. The one in Oregon is offered, and nobody is asked twice about it.
  const mine = same.length ? (await rowOf(env, p.id))?.population : undefined, rivals = same.filter((r) => !ownCity(p.id, r.id));
  const guess = p.id.includes("/") && !!(closest || (mine ? rivals.some((r) => 50 * r.population > mine) || (rivals.length && p.id.startsWith(state + "/")) : several?.length));
  return {
    kind: "unsure",
    ...(run && { instead: run }),
    // Whoever didn't type a state sees which one we took.
    question: `About ${p.name}${p.state && p.state !== p.name && p.id.includes("/") && (several?.length || !stateSaid(q, p.id, p.state)) ? `, ${p.state}` : ""} we have:`,
    say: list.length ? "" : `${p.name} has a page with everything we know about it.`,
    offers: list,
    ...(several?.length && { choose: several.slice(0, 3).map(({ id, name, link }) => ({ id, name, link })) }),
    // What we know that we don't have, and who does. It is no promise, so it doesn't stand among the questions.
    ...(a.kind === "missing" && a.link?.includes("/ask/") && { lacks: { question: a.question, link: a.link, ...(a.missing?.record && { record: a.missing.record }) } }),
    ...(a.kind === "missing" && a.missing?.url && !a.link && { site: { name: a.missing.page ?? `${p.name}’s website`, url: a.missing.url } }),
    more: [],
    place: p,
    ...(guess && { guess: true as const }),
  };
}
/** The next question after a town that the box had only guessed. When it names no place, it is asked which one, the guess first, and a tap
    settles it. `about` answers it for the guess, to see what it asks. Nothing when it names one, or asks about none. */
export async function afterGuess(
  env: Databases,
  { q, maybe, state }: { q: string; maybe: string; state?: string },
  about: (place: string) => Promise<Answer>,
): Promise<Answer | undefined> {
  const at = await locate(env.DB_us, aboutWhere(q), false, { state });
  if (at.places.length || at.missing) return;
  const a = await about(maybe);
  if (!a.place || a.help || a.first || a.kind === "urgent" || a.kind === "choose" || describes(q)) return a;
  const own = await rowOf(env, maybe);
  if (!own) return;
  // Howard County was the guess for "Howard" or for "Howard County", so the towns and the counties are both offered.
  const county = own.kind === "county", name = normalize(own.name).replace(county ? / (?:county|parish)$/ : /$^/, "");
  const [towns, counties] = await Promise.all([townsCalled(env, [name], 7), county ? countiesCalled(env, own.name) : []]);
  const others = !county ? towns : towns.some((r) => r.id === own.id) ? [...towns, ...counties].sort((a, b) => b.population - a.population) : counties;
  const places = [own, ...others.filter((r) => r.id !== own.id)];
  return allSaid(env, "", [name], ask(places.length > 1 ? NAMES : "Tap it, or type another town and its state.", places, /\/ask\/[^/]+/.exec(a.link ?? a.offers?.[0]?.link ?? "")?.[0]));
}
