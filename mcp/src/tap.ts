import { offers, placeRow } from "./careful.ts";
import { locate, normalize, teachIn, weak } from "./lookup.ts";
import { isWord, shortNames, stateIn, stateNamed } from "./evidence.ts";
import { nationsCalled, small } from "./nations.ts";
import { bareName, countiesCalled, doubt, homeOf, inTheirCounty, MORE, NAMES, noCounty, othersCalled, rowOf, SAYS_COUNTY, SAYS_SCHOOLS, stateSaid, strangers, toAdd, townsCalled, townshipsCalled, townsNamed, type Row } from "./namesakes.ts";
import { open } from "./book.ts";
import { asksBudget, budgetIn, ownBudget, saysNoBudget } from "./own-file.ts";
import type { Databases } from "./data.ts";
import { periodOf, type Period } from "./wording.ts";
import { topicOf } from "./asks.ts";
import { askOf } from "./straight.ts";
import { flat } from "../../site/src/country/help.ts";
import type { Answer } from "../../site/src/country/answer.ts";
import type { Found } from "./careful.ts";
import { among } from "./follow.ts";
import { isOut, type Denied, type Kind } from "./not.ts";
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
  // Ocean City in Maryland is more than half as large as the one in New Jersey. A small one beside a large one is only noise.
  const size = (await rowOf(env, p.id))?.population;
  return (await townsCalled(env, [called], 4, size && size / 4)).filter((r) => r.id !== p.id && !(called !== full && ownCity(p.id, r.id))).slice(0, 3);
}
/** The places to choose from when the one that was found isn't surely meant, and otherwise those with its name to offer beside it. */
async function otherPlaces(
  env: Databases,
  { q, state, place }: { q: string; state?: string; place?: string },
  p: NonNullable<Answer["place"]>,
  names: Found,
): Promise<{ ask?: Answer; same: Row[] }> {
  const row = await placeRow(env, p.id);
  if (!row || (row.kind !== "county" && inTheirCounty(q, row, names.map(normalize)))) return { same: [] };
  const counties = stateSaid(q, p.id, p.state) ? [] : await anyCounty(env, q);
  if (counties.length > 1 || (counties[0] && counties[0].id !== p.id && row.kind !== "county")) {
    const others = counties.filter((r) => r.id !== p.id && r.id.split("/")[0] !== p.id.split("/")[0]);
    const mine = counties.find((r) => r.id === p.id);
    // They are in that state, or nearly everybody means this one.
    const sure = mine && ((await homeOf(env, place)).includes(p.id) || p.id.startsWith(state + "/") || (row.kind === "county" && others.every((r) => mine.population >= 10 * r.population)));
    if (sure) return { same: others.filter((r) => 10 * r.population > mine.population).slice(0, 3) };
    const own = mine ? undefined : await rowOf(env, p.id);
    const all = [...counties, ...(own ? [own] : [])].sort((a, b) => Number(b.id.startsWith(state + "/")) - Number(a.id.startsWith(state + "/")));
    return { ask: ask(all.length > 7 ? MORE : NAMES, all), same: [] };
  }
  const not = await doubt(env, q, row, names);
  if (not) return { ask: ask(not.say, not.places), same: [] };
  if (names.corrected) {
    // "Tempe, Pennsylvania" was read as Temple. Whoever means the one in Arizona finds it here. "Seatle" is only Seattle, and its page says
    // that name at the top.
    const exact = (await strangers(env, q, p.id.split("/")[0], p.state)).filter((r) => r.id !== p.id);
    const own = exact.length ? await rowOf(env, p.id) : undefined;
    if (own) return { ask: ask("We don’t find that name there. These are the closest.", [own, ...exact]), same: [] };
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
type Asked = { q: string; pick?: string; state?: string; /** The page they are on. */ place?: string; /** They may be in trouble. */ doubt?: boolean };
/** What the careful box would have shown, as questions to tap. */
export async function toTap(env: Databases, asked: Asked, a: Answer, names: Found): Promise<Answer> {
  return allSaid(env, asked.q, names, await besideNation(env, asked, await tapped(env, asked, a, names), names));
}
/** "Richmond population 2020" stays about 2020 in the other Richmond. One that doesn't have that year says which it has. */
export function forYear(q: string, a: Answer): Answer {
  if (a.rest) return { ...a, rest: forYear(q, a.rest) };
  const year = periodOf(q)?.year;
  if (!a.choose || !/^(?:19|20)/.test(year ?? "")) return a;
  const on = (link: string) => { const name = /\/ask\/([a-z-]+)$/.exec(link)?.[1]; return name && (budgetIn(name) || askOf(name)?.aspect === "level") ? `${link}/${year}` : link; };
  return { ...a, choose: a.choose.map((c) => ({ ...c, link: on(c.link) })) };
}
/** People there: from so many on, nearly everybody who types the name means the town. */
const LARGE = 100_000;
/** "Cherokee" is a town in Iowa, and it is a nation. When a nation has the name that somebody typed, it stands there to tap. */
async function besideNation(env: Databases, { q, pick }: Asked, a: Answer, names: Found): Promise<Answer> {
  const id = a.place?.id ?? a.choose?.[0]?.id, text = ` ${normalize(q)} `;
  if (pick || a.lang || !["choose", "unsure", "place"].includes(a.kind) || a.link === "/address" || /^tribes|\/schools\//.test(id ?? "")) return a;
  const own = id?.includes("/") ? await rowOf(env, id) : null;
  // A whole state is what everybody means by its name. "Seminole County", "city of Seminole" and "Seminole, Florida" say which one it is.
  if ((id && id !== "us" && !own) || (own && stateSaid(q, own.id, own.state))) return a;
  // Two words or three are a name by themselves, such as "warm springs". One has to be a name that the box knew, or no other word.
  const words = text.trim().split(" "), some = [3, 2].flatMap((n) => words.map((_, i) => words.slice(i, i + n)).filter((w) => w.length === n && !small.has(w[0]) && !small.has(w[n - 1])).map((w) => w.join(" ")));
  const said = [...(own ? [bareName(own.name), ...names.map(normalize)] : words.filter((w) => w.length > 3 && !isWord(w) && !weak.has(w))), ...some].filter(
    // The Washoe Tribe of Nevada & California isn't meant by "losa ngeles, california".
    (n, i, all) => n && all.indexOf(n) === i && text.includes(` ${n} `) && !stateNamed(n) && !new RegExp(` (?:(?:city|town|village|township|county) of ${n}|${n} (?:city|town|village|township|twp|borough|county|parish|schools?|school district)) `).test(text),
  );
  const all = await Promise.all(said.map((n) => nationsCalled(env.DB_us, n))), at = all.findIndex((found) => found.length);
  const nations = (all[at] ?? []).filter((n) => !a.choose?.some((c) => c.id === n.id));
  if (!nations.length) return a;
  const rows = (await Promise.all(nations.map((n) => rowOf(env, n.id)))).filter((r): r is Row => !!r), mine = rows.map(asChoice);
  // "Warm Springs crime": the box had found no place, and there are towns of that name, too.
  if (!own) {
    const towns = await townsNamed(env, said[at]);
    return ask(rows.length + towns.length > 1 ? NAMES : NO_MORE, [...rows, ...towns]);
  }
  // The county around a spot of that name isn't what most people mean, however many live in it.
  const large = own.population >= LARGE && text.includes(` ${bareName(own.name)} `);
  if (a.kind === "choose") return { ...a, choose: large ? [...a.choose!.slice(0, 7 - mine.length), ...mine] : [...mine, ...a.choose!].slice(0, 7) };
  // The page of a small town doesn't open by itself, because there would be nothing to tap.
  if (a.kind === "place" && !large) return ask(NAMES, [...rows, own]);
  // A nation has a page, and hardly any answers of its own yet.
  return { ...a, choose: [mine[0], ...(a.choose ?? [])].slice(0, 3), ...(a.kind === "unsure" && { guess: true as const }) };
}
/** A list that doesn't show every place of the name says so, and what to add. */
async function allSaid(env: Databases, q: string, names: string[], a: Answer): Promise<Answer> {
  if (!a.choose?.length || a.lang || !(a.kind === "unsure" || [NAMES, "More than one fits."].includes(a.say))) return a;
  const shown = a.kind === "unsure" && a.place ? [...a.choose, a.place] : a.choose;
  const add = await toAdd(env, q, names, shown);
  return !add ? a : a.kind === "unsure" ? { ...a, add } : { ...a, say: `${a.say} ${add}` };
}
/** What nobody in trouble wants to read under the numbers to call, unless they asked for it. */
const MONEY = /\/ask\/(?:tax|property-tax|home-tax|sales-tax|school-tax|receipt|spending|biggest|budget|money-in|debt|interest|vendors|home-value)/, SAYS_MONEY = /\b(?:tax\w*|budget\w*|spend\w*|spent|money|bill|bills|debt|owe\w*|cost\w*|pay\w*|worth|value|impuestos?|presupuesto)\b/i;
async function tapped(env: Databases, { q, pick, state, place, doubt }: Asked, a: Answer, names: Found): Promise<Answer> {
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
  const { ask: which, same } = pick ? { ask: undefined, same: [] } : await otherPlaces(env, { q, state, place }, p, names);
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
  // The number of 2020 and the newest one are the same subject.
  const noYear = (link: string) => link.replace(/\/\d{4}(?:-\d\d)?$/, "");
  let list = [...first, ...near.filter((o) => !first.some((f) => f.question === o.question || noYear(f.link) === noYear(o.link)))].slice(0, 4);
  // They said which town, and asked about its schools: whoever teaches there, unless those stood beside it a moment ago.
  if (pick && !top && ["city", "town"].includes(row?.kind ?? "") && SAYS_SCHOOLS.test(flat(q)) && !list.some((o) => o.link.includes("/schools/"))) {
    const teach = (await teachIn(env.DB_us, p.id)) ?? [];
    if (teach.length && ((await locate(env.DB_us, aboutWhere(q))).city !== p.id || (await townshipsCalled(env, q)).length > 1))
      return { kind: "choose", question: "Which school district do you mean?", say: teach.length > 1 ? "Each of these teaches in a part of it." : "This one teaches there.", choose: teach.slice(0, 7).map((d) => ({ id: d.id, name: `${d.name}, ${p.state}`, link: `/${d.id}${on ?? ""}` })), more: [] };
  }
  if (doubt && !SAYS_MONEY.test(q)) list = list.filter((o) => !MONEY.test(o.link));
  else if (!list.length) list = await offers(env, p.id, "", [], most(row?.kind), false, true);
  // "Marion or Indianapolis?" becomes the question without the comparison, or Indianapolis would stand beside itself.
  const there = /\/ask\/[^/]+/.exec(first[0]?.link ?? list[0]?.link ?? "")?.[0] ?? "";
  const several = same.length ? same.map((r) => ({ ...asChoice(r), link: `/${r.id}${there}` })) : a.kind === "place" ? undefined : a.choose;
  const closest = !pick && names.corrected && CLOSEST;
  const run = [closest, a.instead?.match(/^[^.]* has no [^.]*government\.[^.]*\.|^This is counted for all of [^.]*\./)?.[0], a.instead?.match(saysNoBudget)?.[0]]
    .filter(Boolean)
    .join(" ");
  // Dallas is the one in Texas for nearly everybody. The one in Oregon is offered, also with the next question, until somebody has said it.
  // Whoever named it themselves isn't guessed at.
  const guess = !pick && p.id.includes("/") && !!(closest || (same.length ? same.some((r) => !ownCity(p.id, r.id)) : several?.length));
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
/** The next question after a town that the box took by itself, because it is the likeliest of its name. It goes on with that one, the
    heading says which it is, and the others stay there to tap until somebody taps one or names it in full. */
export async function goOn(env: Databases, q: string, a: Answer, maybe: string, state?: string): Promise<Answer> {
  if (a.rest) return { ...a, rest: await goOn(env, q, a.rest, maybe, state) };
  if (!a.place || a.choose?.length || a.help || !["unsure", "answer", "missing", "place"].includes(a.kind) || maybe.includes("/schools/")) return a;
  // "What about schools" is about the district that teaches in the town, when the words name no place themselves.
  const taught = a.place.id.includes("/schools/") && a.place.id.split("/")[0] === maybe.split("/")[0] && !(await locate(env.DB_us, aboutWhere(q), false, {})).places.length;
  if (a.place.id !== maybe && !taught) return a;
  const own = await rowOf(env, maybe);
  if (!own || stateSaid(q, own.id, own.state)) return a;
  const others = await othersCalled(env, own, state);
  if (!others.length) return a;
  const on = /\/ask\/[^/]+/.exec(a.link ?? a.offers?.[0]?.link ?? "")?.[0] ?? "";
  const choose = others.slice(0, 3).map((r) => ({ ...asChoice(r), link: `/${r.id}${on}` }));
  const add = await toAdd(env, "", [bareName(own.name)], [...choose, own]);
  return { ...withState(a), choose, ...(add && { add }), guess: true };
}
/** "About Columbus, Ohio we have:" */
function withState(a: Answer): Answer {
  const p = a.place;
  return p && p.id.includes("/") && a.question === `About ${p.name} we have:` ? { ...a, question: `About ${p.name}, ${p.state} we have:` } : a;
}
/** After Columbus in Georgia, the one in Ohio is said with its state, also when they typed it: two of one name were on the screen. */
export async function andNow(env: Databases, a: Answer, before: string): Promise<Answer> {
  if (a.rest) return { ...a, rest: await andNow(env, a.rest, before) };
  if (!a.place || a.place.id === before) return a;
  const was = await rowOf(env, before);
  return was && bareName(was.name) === bareName(a.place.name) ? withState(a) : a;
}
/** "Not the city, the county": the county around Boise is Ada County, and its schools have a name of their own, too. */
async function besideIt(env: Databases, own: Row, kind: Kind, called: Row[]): Promise<Row | undefined> {
  const home = own.id.split("/")[0], town = (k: string) => k === "city" || k === "town";
  const same = called.filter((r) => (town(kind) ? town(r.kind) : r.kind === kind)), here = same.find((r) => r.id.startsWith(home + "/"));
  if (here) return here;
  // Fairfax is a city outside every county, and Fairfax County lies around it.
  if (kind === "county") return (own.county && (await rowOf(env, own.county.split("|")[0]))) || ((await rowOf(env, `${own.id}-county`)) ?? same[0]);
  const name = own.name.replace(/ (?:Independent|Unified|Consolidated|Community|Public|City|Union|Central|Area)?(?: (?:Independent|Unified|Public|School|City))* ?(?:Schools?|School District|District|ISD)(?: No\.? ?\d+| \d+\w*)?$/i, "");
  const { places } = kind === "school" || own.kind === "school" ? await locate(env.DB_us, `${name}${kind === "school" ? " schools" : ""}, ${own.state}`, false, {}) : { places: [] };
  const found = places.find((p) => (town(kind) ? town(p.kind) : p.kind === kind));
  return (found && (await rowOf(env, found.id))) ?? same[0];
}
const NO_MORE = "Tap it, or type another town and its state.";

type Asks = Asked & { place?: string; maybe?: string; last?: string; said?: string };
const OF_KIND: [RegExp, Kind][] = [[/\bthe county\b/i, "county"], [/\bthe (?:city|village)\b/i, "city"], [/\bthe town(?:ship)?\b/i, "town"], [/\bthe (?:schools?|school district)\b/i, "school"]];
/** "Not Georgia. How late is the library open?" What they don't mean is out (not.ts), and the rest is the question: about the place that it
    names, about another one of the name they used before, or about a place that they are asked for. `run` answers a question, and `see`
    says what the rest asks when it is about the place before. */
export async function butNot(env: Databases, asked: Asks, d: Denied, run: (more: Asks) => Promise<Answer>, see: (q: string, place: string) => Promise<Answer>): Promise<Answer> {
  const before = asked.maybe ?? asked.place ?? /^\/((?:[a-z]{2}|tribes)(?:\/[a-z0-9-]+)*?)\/ask\//.exec(asked.last ?? "")?.[1];
  const own = before ? await rowOf(env, before) : null, lost = !!own && isOut(d, own);
  // After "not that one" it is another Franklin Township in New Jersey, and after "not Georgia" it can be anywhere.
  const others = async () => (own ? (await othersCalled(env, own, ...(d.states.size ? [] : [own.id.split("/")[0]]), asked.state)).filter((r) => !isOut(d, r)) : []);
  const which = (list: Row[], on = "", called = own): Promise<Answer> => allSaid(env, "", called ? [bareName(called.name)] : [], ask(list.length > 1 ? NAMES : list.length ? NO_MORE : "", list, on));
  /** Nothing that they ruled out is taken or offered. */
  const tidy = async (a: Answer): Promise<Answer> => {
    if (a.rest) return { ...a, rest: await tidy(a.rest) };
    const row = a.place && (await rowOf(env, a.place.id));
    // "Columbus, not Ohio" names it, and the largest is out.
    // And "crime in Boise, not the city" is about what lies around it: the county, whatever its name is.
    const around = row && isOut(d, row) && d.kinds.has("city") && !d.kinds.has("county") && !d.ids.size && !d.states.size ? await besideIt(env, row, "county", []) : undefined;
    if (row && isOut(d, row)) return which([...(around ? [around] : []), ...(await othersCalled(env, row, asked.state))].filter((r) => !isOut(d, r) && (!around || r.id.split("/")[0] === row.id.split("/")[0])), /\/ask\/[^/]+/.exec(a.link ?? a.offers?.[0]?.link ?? "")?.[0], row);
    if (!a.choose) return a;
    const kept = await Promise.all(a.choose.map(async (c) => ({ c, row: d.kinds.size ? await rowOf(env, c.id) : undefined })));
    return { ...a, choose: kept.filter(({ c, row }) => !isOut(d, row ?? c)).map(({ c }) => c) };
  };
  const lastOn = /\/ask\/[^/]+/.exec(asked.last ?? "")?.[0];
  // What they tapped is what they mean. "Instead of reading it" had ruled out Reading, and they had said Reading.
  if (asked.pick) return run({ ...asked, q: d.rest || "what about it" });
  const at = d.rest ? await locate(env.DB_us, aboutWhere(d.rest), false, { state: asked.state }) : { places: [], missing: undefined };
  const named = at.places.filter((p) => !["state", "country"].includes(p.kind));
  const kind = d.kinds.size ? OF_KIND.find(([r]) => r.test(d.rest)) : undefined;
  if (named.length || (at.missing && !kind)) {
    // "Not Dallas, Houston" after the crime in Dallas asks for the crime in Houston.
    const only = !!lastOn && nameAlone(d.rest) && normalize(d.rest).split(" ").length < 5;
    return tidy(await run({ ...asked, q: only ? `what about ${d.rest}` : d.rest, ...(lost && { place: undefined, maybe: undefined }) }));
  }
  if (!lost) return d.rest ? tidy(await run({ ...asked, q: d.rest })) : which(await others());
  const list = await others();
  // "Not Georgia, Ohio" and "not the county, the city" say which one of the name it is.
  const state = stateIn(d.rest);
  const meant = state ? list.find((r) => r.id.startsWith(state.code + "/")) : kind && (await besideIt(env, own, kind[1], list.filter((r) => !isOut(d, r))));
  if (meant) {
    const left = (state ? [normalize(state.name), ...shortNames(state.code), state.code] : []).reduce((t, n) => t.replace(new RegExp(`\\b(?:in |from |the one in )?${n.replace(/ /g, "\\s+")}\\b`, "i"), " "), kind ? d.rest.replace(kind[0], " ") : d.rest).replace(/^[\s,.;:!?-]+/, "").replace(/\s+/g, " ").trim();
    const last = asked.last?.replace(/^\/.+?(?=\/ask\/)/, `/${meant.id}`);
    return tidy(await run(/\p{L}{3}/u.test(left) ? { ...asked, q: left, place: meant.id, maybe: undefined, last } : { ...asked, q: `what about ${meant.name}, ${meant.state}`, place: undefined, maybe: undefined }));
  }
  const look = d.rest ? await see(d.rest, own.id) : undefined;
  if (look?.help) return look;
  const asks: Answer = await which(list, /\/ask\/[^/]+/.exec(look?.rest?.offers?.[0]?.link ?? look?.link ?? look?.offers?.[0]?.link ?? "")?.[0] ?? (d.rest ? "" : lastOn));
  const said = state && list.length ? { ...asks, say: `We don’t find one in ${state.name}. These have that name.` } : asks;
  return look?.rest ? { ...look, rest: said } : said;
}
/** "Ohio", as the reply to "Which place do you mean?" after a question without a name: the one of the name before that is there. */
export async function replyIn(env: Databases, { q, maybe, said, state }: { q: string; maybe: string; said: string; state?: string }): Promise<string | undefined> {
  if ((await locate(env.DB_us, aboutWhere(q), false, {})).places.length) return;
  // "Lakeland, Florida" and "Gregg County, Texas" turn the guess down. Only a state, or a county without one, can still be about the name before.
  const [named] = (await locate(env.DB_us, said, true, {})).places;
  if (named && named.kind !== "state" && !/^\W*(?:the )?\w+(?: \w+)? (?:county|parish)\W*$/i.test(said)) return;
  const own = await rowOf(env, maybe);
  const ids = own ? [own.id, ...(await othersCalled(env, own, state)).map((r) => r.id)] : [];
  return ids.length > 1 ? (await among(env, ids, said))?.[0] : undefined;
}
/** The same, as the reply to "Which place do you mean?": the others stay to choose from, and one that is named in the rest is taken. */
export async function replyNot(env: Databases, asked: Asks & { said: string }, d: Denied, run: (more: Asks) => Promise<Answer>): Promise<Answer> {
  const first = await run({ ...asked, said: undefined });
  const before = asked.maybe ?? first.place?.id ?? first.choose?.[0]?.id;
  const own = before ? await rowOf(env, before) : null;
  const all = first.kind === "choose" && first.choose?.length ? (await Promise.all(first.choose.map((c) => rowOf(env, c.id)))).filter((r): r is Row => !!r) : own ? [own, ...(await othersCalled(env, own, asked.state))] : [];
  const left = all.filter((r) => !isOut(d, r));
  if (d.rest || !left.length) {
    const a = await run({ ...asked, said: d.rest || undefined });
    return a.choose ? { ...a, choose: a.choose.filter((c) => !isOut(d, c)) } : a;
  }
  if (left.length === 1) return run({ ...asked, said: undefined, pick: left[0].id, maybe: undefined });
  const on = /\/ask\/[^/]+/.exec(first.choose?.[0]?.link ?? first.link ?? first.offers?.[0]?.link ?? "")?.[0];
  return allSaid(env, "", own ? [bareName(own.name)] : [], ask(NAMES, left, on));
}
