import { isJoined } from "./also.ts";
import { shortNames, stateIn, stateNamed } from "./evidence.ts";
import { bareCounties, LARGE, normalize, weak, townsInCounty } from "./lookup.ts";
import type { Databases } from "./data.ts";
import { keeping } from "./kept.ts";
import { flat } from "../../site/src/country/help.ts";
import type { Place } from "./used.ts";

/* Words that don't belong to the place we found: a county, a township, the schools, another state, or one more word of a longer name.
   Then the place that was meant stands among the choices, or the box says that we don't have it. A near name is never taken in silence. */

export type Row = { id: string; name: string; kind: string; state: string; population: number; county?: string };
const columns = "p.id,p.name,p.kind,p.population,p.county,coalesce((SELECT s.name FROM places s WHERE s.id=p.state AND s.id<>p.id),'') state";
export const rowOf = (env: Databases, id: string) =>
  env.DB_us.prepare(`SELECT ${columns} FROM places p WHERE p.id=? AND p.active=1`).bind(id).first<Row>();
/** The page somebody is on, and the county around it. */
export const homeOf = async (env: Databases, place?: string) => (place ? [place, ...((await rowOf(env, place))?.county?.split("|") ?? [])].filter(Boolean) : []);
const called = async (env: Databases, terms: string[], where: string, most: number) =>
  (
    await env.DB_us.prepare(
      `SELECT DISTINCT ${columns} FROM name_index n CROSS JOIN places p ON p.id=n.id WHERE n.term IN (SELECT value FROM json_each(?)) AND p.active=1 AND ${where}
       ORDER BY p.population DESC LIMIT ${most}`,
    )
      .bind(JSON.stringify(terms))
      .all<Row>()
  ).results;
/** Cities and towns of these names, and the counties that people call so, the largest first. */
export async function townsCalled(env: Databases, terms: string[], most = 3, least = LARGE): Promise<Row[]> {
  if (!terms.length) return [];
  const [towns, counties] = await Promise.all([called(env, terms, `p.kind IN ('city','town') AND p.population>=${Math.round(Math.min(LARGE, least))}`, most), bareCounties(env.DB_us, terms)]);
  const more = await Promise.all(counties.map((c) => rowOf(env, c.id)));
  return [...towns, ...more.filter((r) => !!r)].sort((a, b) => b.population - a.population).slice(0, most);
}

/** Every town of exactly this name, the small ones too. */
export const townsNamed = (env: Databases, name: string) => called(env, [name], "p.kind IN ('city','town')", 4);
/** The largest city of a county. */
export const cityOf = async (env: Databases, county: string) => {
  const id = await env.DB_us.prepare("SELECT t.id FROM places c CROSS JOIN counties x ON x.county=c.pk CROSS JOIN places t ON t.pk=x.place WHERE c.id=? AND t.kind='city' AND t.active=1 ORDER BY t.population DESC LIMIT 1").bind(county).first<string>("id");
  return id ? rowOf(env, id) : undefined;
};
/** The name of a place without its kind: "columbus", for the city, the township and the county. */
export const bareName = (name: string) => normalize(name).replace(/^(?:town|city|village) of | (?:charter township|township|town|city|village|borough|county|parish)$/g, "");
/** Which places share a name. This is the only place that says so: "the other one", "not the city", "the township", a county as the reply and the
    list below an answer all ask here. The index has Northville Charter Township only by its whole name, so every form that a name has is looked
    for. The largest come first. */
export const sharing = (env: Databases, name: string): Promise<Row[]> => {
  const bare = bareName(name);
  return called(env, [bare, `town of ${bare}`, ...["township", "charter township", "town", "city", "village", "borough", "county"].map((k) => `${bare} ${k}`)], "p.kind IN ('city','town','county')", 200);
};
/** Every other one of them, and the counties that people call by the bare name. Those in one of these states come first, and then the largest. */
export async function othersCalled(env: Databases, own: Row, ...states: (string | undefined)[]): Promise<Row[]> {
  const [same, counties, more] = await Promise.all([sharing(env, own.name), bareCounties(env.DB_us, [bareName(own.name)]), own.kind === "county" ? countiesCalled(env, own.name) : []]);
  const rows = [...same, ...(await Promise.all(counties.map((c) => rowOf(env, c.id)))), ...more].filter((r): r is Row => !!r && r.id !== own.id);
  const home = (r: Row) => { const at = states.indexOf(r.id.split("/")[0]); return at < 0 ? 0 : states.length - at; };
  return rows.filter((r, i) => rows.findIndex((o) => o.id === r.id) === i).sort((a, b) => home(b) - home(a) || b.population - a.population);
}
/** Of many, the ones to show: up to two in the first one's own state, and then the seven largest, whichever they are. */
export const shown = (rows: Row[], state?: string) => {
  const near = rows.filter((r) => state && r.id.startsWith(state + "/")).slice(0, 2), large = [...rows].sort((a, b) => b.population - a.population).slice(0, 7);
  return [...near, ...large.filter((r) => !near.includes(r))];
};

export const SAYS_SCHOOLS = / (?:schools?|isd|usd|school district) /;
export const SAYS_COUNTY = / (?:county|parish) /;
/** "orange", from "how much do orange county schools spend", with the words before it: the longest first. */
function beforeCounty(q: string): { names: string[]; kind: string } | undefined {
  const [, words, kind] = / ((?:[a-z]+ ){1,3})(county|parish) /.exec(flat(q)) ?? [];
  if (!words) return;
  const all = words.trim().split(" ");
  while (all.length && weak.has(all[0])) all.shift();
  return { names: all.map((_, i) => all.slice(i).join(" ")).filter((n) => !weak.has(n.split(" ")[0])), kind };
}
/** Codes that are words, too: "in", "or", "me". They count right after a name's own "county", after a comma, or at the end. */
const wordy = new Set("in or me ok hi oh la id de as pa ma al mo co mt".split(" "));
/** Whether they typed the state of a place, in any form that people write. */
export function stateSaid(q: string, id: string, state: string) {
  const code = id.split("/")[0], text = ` ${normalize(q)} `;
  return (
    [normalize(state), ...shortNames(code)].some((n) => n.length > 2 && text.includes(` ${n} `)) ||
    (!wordy.has(code) && text.includes(` ${code} `)) ||
    text.endsWith(` ${code} `) ||
    new RegExp(` (?:county|parish|township|city) ${code} `).test(text) ||
    new RegExp(`,\\s*${code}\\b`, "i").test(q) ||
    new RegExp(`\\b${code.toUpperCase()}\\b`).test(q)
  );
}

/** "Sioux Falls county": there is none, and the city is in Minnehaha County. So that one is offered, and the city. "Fort Smith county"
    isn't one of the Smith Counties either. */
export async function noCounty(env: Databases, q: string): Promise<Doubt | undefined> {
  const said = beforeCounty(q);
  if (said?.names.some((name) => isJoined(`${name} ${said.kind}`))) return;
  for (const name of said?.names ?? []) {
    if ((await called(env, [`${name} ${said!.kind}`], "p.kind IN ('county','school')", 1)).length) return;
    const towns = await townsCalled(env, [name], 20);
    const there = towns.filter((r) => stateSaid(q, r.id, r.state));
    const some = (there.length ? there : towns).slice(0, 3);
    if (!some.length) continue;
    const counties = await Promise.all(some.map((r) => (r.county ?? "").split("|")[0]).filter((id) => id && !some.some((r) => r.id === id)).map((id) => rowOf(env, id)));
    return { say: "We don’t find a county by that name.", places: [...counties.filter((r) => !!r), ...some] };
  }
}
const WORDS = new Set("in or me ok hi oh la id de as so no al ma pa us to".split(" "));
/** Only in the state that the words name. The index has the names in the order of their ids, so nothing else is read. */
const here = (q: string, names: string[]) => {
  // "Washington Township, NJ" isn't in Washington. "In", "or" and "me" are words first.
  const text = names.reduce((t, n) => t.replaceAll(` ${n} `, " "), ` ${normalize(q)} `).trim();
  const code = stateIn(text)?.code ?? text.split(" ").map((w) => (w.length === 2 && !weak.has(w) && !WORDS.has(w) ? stateNamed(w) : undefined)).find(Boolean);
  return code && /^[a-z]{2}$/.test(code) ? ` AND n.id>='${code}/' AND n.id<'${code}0'` : "";
};
/** Every township of a name, when the words are about its schools. Its districts would be offered, and nobody could tell of which one. */
export async function townshipsCalled(env: Databases, q: string): Promise<Row[]> {
  const text = flat(q), [, words] = / ((?:[a-z]+ ){1,3})(?:township|twp) /.exec(text) ?? [];
  if (!words || !SAYS_SCHOOLS.test(text)) return [];
  const all = words.trim().split(" ");
  for (let i = 0; i < all.length; i++) {
    const name = [`${all.slice(i).join(" ")} township`], near = here(q, name), there = near ? await called(env, name, `p.kind='town'${near}`, 40) : [];
    if (there.length) return there;
    const rows = await called(env, name, "p.kind='town'", 40), said = rows.filter((r) => stateSaid(q, r.id, r.state));
    if (rows.length) return said.length ? said : rows;
  }
  return [];
}

/** Every county of the name that stands in the words. When they are about schools, it is the district of that name where there is one. */
export async function countiesCalled(env: Databases, q: string): Promise<Row[]> {
  const said = beforeCounty(q);
  for (const name of said?.names ?? []) {
    const term = `${name} ${said!.kind}`;
    const rows = await called(env, [term, `${term} schools`], "p.kind IN ('county','school')", 80);
    const counties = rows.filter((r) => r.kind === "county");
    if (!rows.length) continue;
    if (!SAYS_SCHOOLS.test(flat(q))) return counties;
    const taught = rows.filter((r) => r.kind === "school");
    const states = new Set(rows.map((r) => r.id.split("/")[0]));
    const size = (st: string) => (counties.find((c) => c.id.startsWith(st + "/")) ?? taught.find((c) => c.id.startsWith(st + "/")))!.population;
    return [...states]
      .sort((a, b) => size(b) - size(a))
      .flatMap((st) => {
        const own = taught.filter((r) => r.id.startsWith(st + "/"));
        return own.length ? own.slice(0, 1) : counties.filter((r) => r.id.startsWith(st + "/")).slice(0, 1);
      });
  }
  return [];
}

export type Doubt = { say: string; places: Row[] };
export const NAMES = "More than one has that name.";
const ADD = { state: "If yours isn’t here, add its state.", county: "If yours isn’t here, add its county." };
export const MORE = `${NAMES} ${ADD.state}`;
/** What to add when more places have the name than the list shows. Where they said the state already, its county tells them apart. */
export async function toAdd(env: Databases, q: string, names: string[], shown: { id: string; name: string }[]): Promise<string | undefined> {
  const terms = [...new Set(names.map(normalize))].filter((t) => t.length > 2);
  if (!terms.length || !shown.length) return;
  const schools = shown.some((c) => c.id.includes("/schools/"));
  const look = async (near: string) =>
    (
      await env.DB_us.prepare(
        `SELECT DISTINCT x.term,x.id,coalesce((SELECT s.name FROM places s WHERE s.id=p.state AND s.id<>p.id),'') state
     FROM (SELECT n.term,n.id FROM json_each(?1) k CROSS JOIN name_index n WHERE n.term=k.value${near} UNION SELECT n.term,n.id FROM json_each(?1) k CROSS JOIN areas n WHERE n.term=k.value${near}) x
     CROSS JOIN places p ON p.id=x.id WHERE p.active=1 AND p.kind IN ('city','town','county'${schools ? ",'school'" : ""})`,
      )
        .bind(JSON.stringify(terms))
        .all<{ term: string; id: string; state: string }>()
    ).results;
  // Washington is the name of 200 townships. With a state in the words, those there are enough.
  const near = here(q, terms), some = near ? await look(near) : [], results = some.some((r) => shown.some((c) => c.id === r.id)) ? some : await look("");
  const listed = (id: string) => shown.some((c) => c.id === id);
  // Only the name that the list is about, and not another word of the question that is a town, too.
  const theirs = results.filter((r) => results.some((o) => o.term === r.term && listed(o.id)));
  const said = theirs.filter((r) => stateSaid(q, r.id, r.state));
  return (said.length ? said : theirs).some((r) => !listed(r.id)) ? ADD[said.length ? "county" : "state"] : undefined;
}
/** Whether they typed the county that a town is in, right after its name. */
export const inTheirCounty = (q: string, { county }: { county?: string }, names: string[]) =>
  !!county && townsInCounty(q).some((w) => names.some((n) => n === w.town || n.startsWith(`${w.town} `)) && county.split("|").some((c) => c.endsWith(`/${w.county.replaceAll(" ", "-")}`)));
/** What the words say about a place and isn't true of the one that was found: the places it can be, the likeliest first. */
export async function doubt(env: Databases, q: string, p: Place, names: string[]): Promise<Doubt | undefined> {
  const text = flat(q), [state] = p.id.split("/");
  if (!p.id.includes("/") || p.id.startsWith("tribes/")) return;
  const itself = () => rowOf(env, p.id);
  const list = (rows: (Row | null | undefined)[]) => rows.filter((r, i, a): r is Row => !!r && a.findIndex((o) => o?.id === r.id) === i);
  if (SAYS_COUNTY.test(text) && p.kind !== "county") {
    const all = await countiesCalled(env, q);
    const here = all.filter((r) => r.id.startsWith(state + "/"));
    // The county of that name, and the district that runs the schools of all of it.
    if (here.length && !here.some((r) => r.id === p.id)) {
      const county = SAYS_SCHOOLS.test(text) ? await env.DB_us.prepare(`SELECT ${columns} FROM places p WHERE p.id=? AND p.active=1`).bind(`${state}/${beforeCounty(q)!.names.at(-1)!.replaceAll(" ", "-")}-county`).first<Row>() : undefined;
      return { say: NAMES, places: list([...here, county, await itself()]) };
    }
  }
  if (!["city", "town"].includes(p.kind ?? "")) return;
  // "Buena Park" isn't a town called Park, and "Springfield Township" isn't Springfield.
  const words = normalize(q).split(" ");
  const longer = names.map(normalize).flatMap((name) => {
    const n = name.split(" "), at = words.findIndex((_, i) => n.every((w, j) => words[i + j] === w));
    if (at < 0) return [];
    const [left, right] = [words[at - 1], words[at + n.length]];
    return [left && !weak.has(left) && `${left} ${name}`, right && !weak.has(right) && `${name} ${right}`].filter((x): x is string => !!x);
  });
  const whole = (await townsCalled(env, longer)).filter((r) => r.id !== p.id && !names.map(normalize).includes(normalize(r.name)));
  return whole.length ? { say: NAMES, places: list([...whole, await itself()]) } : undefined;
}
/** A name that no place in the state has, right before it: "tempe pennsylvania". The largest towns of that name elsewhere, or the one
    in the state after all, when the rest of the sentence hid it. */
export async function strangers(env: Databases, q: string, state: string, name: string): Promise<Row[]> {
  // "Washington, D.C." is one name.
  if (state === "dc") return [];
  const words = flat(q).trim().split(" ");
  const forms = [state, normalize(name), ...shortNames(state)].map((f) => f.split(" ")[0]);
  const names = words.flatMap((w, i) => (i && forms.includes(w) ? [1, 2, 3].map((n) => words.slice(Math.max(0, i - n), i).join(" ")) : []));
  const there = names.length ? await called(env, [...new Set(names)], `p.kind IN ('city','town') AND p.state='${state}'`, 3) : [];
  // "Clay Florida rent" can be about Clay County.
  const counties = names.length ? await bareCounties(env.DB_us, names, [state], true) : [];
  if (there.length || counties.length) return [...there, ...(await Promise.all(counties.map((c) => rowOf(env, c.id)))).filter((r) => !!r)];
  const elsewhere = await townsCalled(env, [...new Set(names)], 20);
  // The longest name that is one: "buena park" before "park".
  const best = names.filter((n) => elsewhere.some((r) => normalize(r.name) === n)).sort((a, b) => b.length - a.length)[0];
  return elsewhere.filter((r) => !best || normalize(r.name) === best).slice(0, 3);
}

const kept = keeping<string>();
/** The largest city of a state, as an example of what to type. "Virginia Beach, Virginia" would say it twice. */
const cityIn = (env: Databases, state: string) =>
  kept(state, async () => (await env.DB_us.prepare("SELECT name FROM places WHERE state=?1 AND kind='city' AND active=1 AND instr(name,(SELECT s.name FROM places s WHERE s.id=?1))=0 ORDER BY population DESC LIMIT 1").bind(state).first<string>("name")) ?? undefined!);
/** What stands under "Which place do you mean?" when there is nothing to tap: why, and then what to type, with one example. The example is
    from the state that the question is about, or from theirs. */
export async function whatToType(env: Databases, { question, say }: { question: string; say: string }, about?: string, theirs?: string): Promise<string> {
  if (/, such as [A-Z]/.test(say)) return say;
  const why = say.replace(/(?:^|(?<=[.?!]) )(?:Type|Give|Check)\b[^.]*\./g, "").trim();
  const inside = about && /^[a-z]{2}$/.test(about) && about !== "us" ? about : "";
  const state = inside || (/^[a-z]{2}$/.test(theirs ?? "") ? theirs! : "oh");
  const name = (code: string) => rowOf(env, code).then((r) => r?.name ?? "Ohio");
  if (/\bstate\?$/.test(question)) return `${why} Type a state, such as ${await name(state)}.`.trim();
  const city = await cityIn(env, state);
  // D.C. and four territories have no town of their own in the list, so the example is the place itself. We have no ZIP codes of those four.
  const itself = !city && state !== "dc" && (await rowOf(env, state)) ? await name(state) : undefined;
  if (itself) return `${why} Type a town and its state, such as ${itself}.`.trim();
  if (!city) return `${why} Type a town and its state, such as ${state === "dc" ? "Washington, D.C." : "Columbus, Ohio"}, or a ZIP code.`.trim();
  return `${why} ${inside ? `Type a town, such as ${city},` : `Type a town and its state, such as ${city}, ${await name(state)},`} or a ZIP code.`.trim();
}
