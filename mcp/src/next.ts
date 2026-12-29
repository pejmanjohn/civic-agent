import { isAbout, parted, subjectOf, type Subject } from "./about.ts";
import { byName, selection } from "./pick.ts";
import { cardFor } from "./cards.ts";
import { publicBase } from "./config.ts";
import { withoutLost, type Databases } from "./data.ts";
import { ask, asked, early, file, held, minute, sent, stamp, today } from "./live.ts";
import { locate, normalize } from "./lookup.ts";
import { withNeighbors, wrongPage } from "./links.ts";
import {
  letAllGo,
  letGo,
  mineOf,
  needed,
  nextInLine,
  order,
  room,
  unheld,
  type Hold,
  type Offer,
} from "./keep.ts";
import { failed, notYet, resting, turn, wordOf } from "./tried.ts";
import {
  aboutLists,
  boost,
  calls,
  confirm,
  listed,
  own,
  published,
  work,
  type Council,
  type Government,
  type Item,
} from "./wanted.ts";
import { factsOf, SPENT } from "../../site/src/country/settled.ts";
import type { Fact, Kind } from "../../site/src/country/types.ts";

export type Spot = Government & { stateName: string | null; home: string | null; facts: string | null; spent: string | null; filled: string | null };
/** What somebody asked for. */
type Want = {
  place?: Spot;
  record?: string;
  id?: string;
  about?: Subject;
};

const columns = "p.id,p.name,p.kind,p.state,p.county,p.population,p.population_year,p.website,p.function";
const RECORD =
  /^((?:[a-z]{2}|tribes)(?:\/[a-z0-9-]+){0,2})\/((officials|meetings|laws|elections|budget|spending|taxes|services|results|audits|lawsuits)(?:-[a-z0-9-]+)?)$/;
const ID = /^(?:[a-z]{2}|tribes)(?:\/[a-z0-9-]+){0,2}$/;
const ANYWHERE =
  /^(?:any ?where|any(?: place)?|wherever|surprise me|us|usa|the (?:us|usa|country)|(?:the )?united states)$/i;

export async function spot(db: D1Database, id: string) {
  return db
    .prepare(
      `SELECT ${columns},s.name stateName,s.website home,f.json facts,${SPENT} FROM places p
      LEFT JOIN places s ON s.id=p.state LEFT JOIN facts f ON f.place=p.pk WHERE p.id=?`,
    )
    .bind(id)
    .first<Spot>();
}
export const titled = (p: Pick<Spot, "name" | "id" | "state" | "stateName">) =>
  p.stateName && p.id !== p.state ? p.name + ", " + p.stateName : p.name;

/** What one place is missing. The list the build wrote wins, because it has every page a machine found. */
export async function missing(env: Databases, given: Government, site: string | null) {
  // Nobody is sent to a website that somebody else has by now.
  const place = await withoutLost(env, given);
  const home = site && (await withoutLost(env, { id: place.state, website: site })).website;
  const [card, list, about] = await Promise.all([
    cardFor(env.ASSETS, place.id),
    listed(env.ASSETS, place.state),
    aboutLists(env.ASSETS),
  ]);
  const written = new Map(list.map((i) => [i.id, i]));
  const made = own(place, card, about.lit.includes(place.state), home ?? "");
  const items = made.map((i) => written.get(i.id) ?? i);
  // The state's file for everybody is its own missing square, too.
  const files = new Set(list.filter((i) => i.id in about.covers).map((i) => i.record));
  return place.id === place.state ? items.filter((i) => !files.has(i.record)) : items;
}

/** What enough people looked for, as things to take. A square that has been filled since is gone from here. */
const sought = (env: Databases, ctx: ExecutionContext) =>
  minute(ctx, "sought", async () => {
    const all = (await asked(env, ctx)).slice(0, 40);
    const { results } = all.length
      ? await env.DB_us.prepare(
          `SELECT ${columns},s.website home FROM places p LEFT JOIN places s ON s.id=p.state WHERE p.id IN (SELECT value FROM json_each(?))`,
        )
          .bind(JSON.stringify([...new Set(all.map((a) => a.place))]))
          .all<Government & { home: string | null }>()
      : { results: [] };
    const items = (await Promise.all(results.map((p) => missing(env, p, p.home).catch(() => [])))).flat();
    return all.flatMap(({ id, times }) => {
      const item = items.find((i) => i.id === id);
      return item ? [{ ...item, asked: times, score: (item.score / boost(item.asked)) * boost(times) }] : [];
    });
  }).catch((): Item[] => []);

function withAsked(list: Item[], wanted: Item[]) {
  if (!wanted.length) return list;
  const ids = new Set(wanted.map((i) => i.id));
  return [...wanted, ...list.filter((i) => !ids.has(i.id))].sort(
    (a, b) => b.score - a.score,
  );
}

/** The county, the largest school district, and the road, fire and water districts that carry this place's name. */
async function serving(env: Databases, place: Government) {
  const counties = place.kind === "county" ? [place.id] : place.county.split("|").filter(Boolean);
  if (!counties.length) return [];
  // The + keeps SQLite from starting with every school in the country. A test in look.test.mjs holds it to that.
  const { results } = await env.DB_us.prepare(
    `SELECT ${columns} FROM places p WHERE p.active=1 AND p.id<>?1 AND p.pk IN (
      WITH here AS (SELECT pk FROM places WHERE id IN (SELECT value FROM json_each(?2)))
      SELECT pk FROM here UNION SELECT place FROM counties WHERE county IN (SELECT pk FROM here))
      AND (+p.kind IN ('county','school','district') OR (?3 AND +p.kind='city')) ORDER BY p.population DESC,p.name`,
  )
    .bind(place.id, JSON.stringify(counties), place.kind === "county" || place.kind === "school" ? 1 : 0)
    .all<Government>();
  const first = (name: string) =>
    name
      .toLowerCase()
      .replace(/^(?:city|town|village) of /, "")
      .split(" ")[0];
  const named = (list: Government[], name: string) =>
    list.filter((p) => first(name).length > 2 && p.name.toLowerCase().includes(first(name)));
  const does = (what: string) => {
    const all = results.filter((p) => p.kind === "district" && work(p) === what);
    // Many fire districts are named after the county, and only one of them comes here. Which one isn't known.
    const whole = results.flatMap((p) => (p.kind === "county" ? named(all, p.name) : []));
    return named(all, place.name)[0] ?? (whole.length === 1 ? whole[0] : undefined);
  };
  const kind = (k: string) =>
    results.find((p) => p.kind === k && work(p) !== "Colleges" && p.id !== place.id);
  const chosen = [
    kind("county"),
    place.kind === "school" ? undefined : kind("school"),
    kind("city"),
    does("Roads"),
    does("Fire"),
    does("Water"),
  ];
  return Promise.all(chosen.flatMap((p) => (p ? [missing(env, p, null).catch(() => [])] : [])));
}

const across = (lists: Item[][]) =>
  Array.from({ length: Math.max(0, ...lists.map((l) => l.length)) }, (_, i) =>
    lists.flatMap((l) => l[i] ?? []),
  ).flat();

/** The checked files that would fill a square here. For a state, all of its own. */
export async function statewide(env: Databases, place: Spot, list: Item[], mine: Item[]) {
  const { covers } = await aboutLists(env.ASSETS);
  // A state's own files, first those that a question waits for, the question nearest to its answer first.
  const waits = (i: Item) => (i.set && !i.row ? i.set.of - i.set.have : 1000);
  if (place.id === place.state)
    return list.filter((i) => covers[i.id]).sort((a, b) => waits(a) - waits(b));
  if (work(place) === "Colleges") return [];
  const lacks = new Set(mine.map((i) => i.record));
  const found = list.filter(
    (i) =>
      i.kind === "load" && covers[i.id]?.includes(place.kind) && lacks.has(i.record),
  );
  // A file that is only about schools comes first for a school district.
  return place.kind === "school" ? found.sort((a, b) => covers[a.id].length - covers[b.id].length) : found;
}

/** Where to look for something to take, nearest first. Each ring is in order of use. The last one is the whole country, by
    the lines of registry/order.json. `lacks` is everything the place itself is missing, whether it fits or not. */
export async function rings(
  env: Databases,
  ctx: ExecutionContext,
  want: Want,
): Promise<{ around: Offer[][]; lacks: Item[] }> {
  const { place, about } = want;
  const [said, wanted] = await Promise.all([file(env, ctx), sought(env, ctx)]);
  const { lists, counted, all } = await needed(env, ctx, said, wanted);
  const everywhere = order.flatMap((line) => lists[line]);
  const near = place ? await around(env, ctx, place, wanted) : [];
  const lacks = near.slice(0, ownRings).flat();
  const rows = [
    ...near.map((ring) => counted(ring.flatMap((i) => turn(i, all) ?? []))),
    everywhere,
  ];
  const answered = new Set(said.rows.map((r) => r.id));
  // An item made later has no words yet. It is a town's record, or a council.
  const fits = (i: Offer) =>
    !((i as Item).row && answered.has(i.id)) &&
    (!about || (i.title === undefined ? about === "council" && i.kind === "confirm" : isAbout(about)(i)));
  return { around: rows.map((ring) => ring.filter(fits)), lacks };
}
/** The first rings of `around` are about the place itself. The others are about whoever serves it, and its state. */
const ownRings = 4;

/** What is near one place: the file that the first question of all lacks, its council, the state's files that fill a square of it, its own squares, those of whoever serves it, and its state. */
async function around(
  env: Databases,
  ctx: ExecutionContext,
  place: Spot,
  wanted: Item[],
): Promise<Item[][]> {
  const inState = (i: Item) => i.place.split("/")[0] === place.state;
  const list = await listed(env.ASSETS, place.state);
  const [mine, serve, about, index] = await Promise.all([
    missing(env, place, place.home),
    serving(env, place).catch(() => []),
    aboutLists(env.ASSETS),
    published(env.ASSETS, "/wanted/keep/index.json", { first: [] as Item[], finds: [] as Item[] }),
  ]);
  const files = await statewide(env, place, list, mine);
  const priority = (i: Item) => {
    const order = ["officials", "budget", "taxes"];
    const rank = place.id === place.state ? -1 : order.indexOf(i.record);
    return i.record === "meetings" ? 4 : rank < 0 ? 3 : rank;
  };
  const times = new Map(wanted.map((i) => [i.id, i.asked]));
  const count = (items: Item[]) =>
    items.map((i) => (times.has(i.id) ? { ...i, asked: times.get(i.id)! } : i));
  const council = mine.some((i) => i.record === "laws") && about.confirm[place.id];
  // Of the question that comes before all others, the file of this state, when a place like this one is in it.
  const here = (i: Item) =>
    place.id === place.state || (work(place) !== "Colleges" && about.covers[i.id]?.includes(place.kind));
  const own = count(mine).sort((a, b) => priority(a) - priority(b) || b.asked - a.asked);
  return [
    own.filter((i) => priority(i) < 3),
    index.first.filter((i) => i.place === place.state && here(i)),
    count(files),
    [...(council ? [confirm(place, council)] : []), ...own.filter((i) => priority(i) >= 3)],
    count(across(serve)),
    [
      ...withAsked(
        list,
        wanted.filter(inState),
      ),
      ...index.finds.filter(inState),
    ],
  ];
}

/** What others have, and since when. */
const out = `SELECT h.id,min(coalesce(b.at,h.at+${early})) at FROM holds h LEFT JOIN begun b ON b.token=h.token WHERE h.at>? AND h.token<>? GROUP BY h.id`;

/** Reserve a town in one write. A resumed session can renew only its own gaps. */
async function townWork(env: Databases, address: string, token: string | undefined, tasks: Item[], also: boolean, choice: { owner: string; school?: string; pick?: string; more?: boolean }) {
  const now = Date.now(), keys = tasks.map((i) => i.id);
  if (!keys.length) return answer({ ...choice, records: [], busy: [] });
  const prior = token && (await mineOf(env, token)).some((h) => keys.includes(h.id));
  if (!prior && !(await env.HOLDS.limit({ key: address })).success)
    return answer({ wait: 60, say: "Ask again in a minute." });
  const loop = prior ? token! : random();
  const prefix = loop + ".town.";
  const statements = [
    env.LIVE.prepare(
      // A finished record stays reserved while the others are being made and all await one decision.
      "UPDATE holds SET at=? WHERE token LIKE ? AND at>?",
    ).bind(now, prefix + "%", now - held),
    env.LIVE.prepare(
      `INSERT INTO holds(token,id,at) SELECT ?1||lower(hex(randomblob(8))),c.value,?2
         FROM json_each(?3) c WHERE ${unheld("?4")}
           OR (?5 AND NOT EXISTS (SELECT 1 FROM holds WHERE id=c.value AND token LIKE ?1||'%' AND at>?4))`,
    ).bind(prefix, now, JSON.stringify(keys), now - held, also ? 1 : 0),
    env.LIVE.prepare(
      "INSERT OR IGNORE INTO begun(token,at) SELECT token,at FROM holds WHERE token LIKE ? AND at=?",
    ).bind(prefix + "%", now),
    env.LIVE.prepare(
      `SELECT h.id,max(h.token LIKE ?1) mine,min(coalesce(b.at,h.at+${early})) since
         FROM holds h LEFT JOIN begun b ON b.token=h.token
        WHERE h.at>?2 AND h.id IN (SELECT value FROM json_each(?3)) GROUP BY h.id`,
    ).bind(prefix + "%", now - held, JSON.stringify(keys)),
  ];
  const heldNow = (await env.LIVE.batch<{ id: string; mine: number; since: number }>(statements))[3].results;
  const owned = new Set(heldNow.filter((h) => h.mine).map((h) => h.id));
  const minutes = Object.fromEntries(heldNow.filter((h) => !h.mine).map((h) => [h.id, Math.max(0, Math.floor((now - h.since) / 60000))]));
  const records = tasks.filter((i) => owned.has(i.id));
  return answer({ ...choice, records, token: loop, held_until: stamp(now + held), busy: keys.filter((id) => !owned.has(id)), minutes });
}

/** Work began on something this token was given. Now it is held for 90 minutes and shows on the map. A hold that ended
    while somebody looked for the page goes on, unless somebody else has the same thing by now. Only the first time counts. */
async function begin(env: Databases, token: string, id: string) {
  const now = Date.now();
  // The folder can have a longer name than what was handed out: id/boise/budget-capital for id/boise/budget.
  const mine = `h.at>0 AND (h.token=?1 OR h.token>?1||'.' AND h.token<?1||'/') AND (h.id=?2 OR substr(?2,1,length(h.id)+1)=h.id||'-')`;
  const [, , , after] = await env.LIVE.batch<Hold>([
    env.LIVE.prepare(
      `INSERT INTO begun(token,at) SELECT h.token,?3 FROM holds h WHERE ${mine} AND h.at>?4
        AND NOT EXISTS (SELECT 1 FROM holds o WHERE o.id=h.id AND o.token<>h.token AND o.at>?5)
      ORDER BY h.id=?2 DESC,h.at DESC LIMIT 1 ON CONFLICT(token) DO NOTHING`,
    ).bind(token, id, now, now - 24 * 3600_000, now - held),
    env.LIVE.prepare(
      `INSERT INTO started SELECT ?4,1 WHERE EXISTS (SELECT 1 FROM holds h JOIN begun b ON b.token=h.token WHERE ${mine} AND b.at=?3 AND h.at<>?3 AND instr(h.id,':')=0)
      ON CONFLICT(day) DO UPDATE SET times=times+1`,
    ).bind(token, id, now, today(now)),
    env.LIVE.prepare(
      `UPDATE holds AS h SET at=?3 WHERE ${mine} AND EXISTS (SELECT 1 FROM begun b WHERE b.token=h.token AND b.at=?3)`,
    ).bind(token, id, now),
    env.LIVE.prepare(
      `SELECT h.id,h.at FROM holds h JOIN begun b ON b.token=h.token WHERE ${mine} AND h.at>?3 ORDER BY h.id=?2 DESC,h.at DESC LIMIT 1`,
    ).bind(token, id, now - held),
  ]);
  const [hold] = after.results;
  return answer({ begun: hold ? id : null, held_until: hold ? stamp(hold.at + held) : null });
}

/** Something that only looks: a crawler, a page read ahead, the little picture beside a link. */
const looker =
  /(?<!cu)bot(?:$|[^a-z])|crawl|spider|slurp|externalhit|externalagent|whatsapp|preview|unfurl|embed|iframely|bingpreview|pinterest|vkshare|snapchat|flipboard|mastodon|imgproxy|lighthouse|pingdom|uptime|monitor|scan|archiver/i;
export const onlyLooks = ({ method, headers }: Pick<Request, "method" | "headers">) =>
  method === "HEAD" ||
  ["sec-purpose", "purpose", "x-purpose", "x-moz"].some((h) =>
    /prefetch|prerender|preview/i.test(headers.get(h) ?? ""),
  ) ||
  // "ChatGPT-User/1.0; +https://openai.com/bot" is somebody's agent. The address in it says nothing.
  looker.test((headers.get("user-agent") ?? "").replace(/\+?https?:\S+/g, " "));

/** The first free thing. What didn't work out for somebody yesterday rests, except for a person who asks for exactly that. */
const pick = (came: number) => `FROM json_each(?1) c
  WHERE ${unheld("?2")} AND (c.value=?3 OR c.value NOT IN (${resting(came)})) ORDER BY c.key LIMIT 1`;
/** Hands it to one person. One statement picks and writes, so two people at once can't get the same. */
async function claim(env: Databases, token: string, keys: string[], came: number, named = "") {
  const now = Date.now();
  const [taken, others] = await env.LIVE.batch<Hold>([
    env.LIVE.prepare(
      `INSERT INTO holds(token,id,at) SELECT ?4,c.value,?5 ${pick(came)} RETURNING id,at`,
    ).bind(JSON.stringify(keys), now - held, named, token, now - early),
    env.LIVE.prepare(out).bind(now - held, token),
  ]);
  return { mine: taken.results.at(0), others: others.results };
}
/** What `claim` would give, for somebody who only looks. It writes nothing, so everybody else can still have it. */
const wouldGet = (env: Databases, keys: string[], came: number, named = "") =>
  env.LIVE.prepare(`SELECT c.value id ${pick(came)}`)
    .bind(JSON.stringify(keys), Date.now() - held, named)
    .first<{ id: string }>();

function howMany({ name, kind }: Spot, gaps: Item[]) {
  const all = gaps.map((i) => calls(i.record, kind));
  return `${all.length} ${all.length === 1 ? "record is" : "records are"} missing for ${name}: ${all.length > 1 ? `${all.slice(0, -1).join(", ")} and ${all.at(-1)}` : all[0]}.`;
}
/** What somebody who looks hears when there is no page to show for the place they named. */
async function lacking(
  env: Databases,
  place: Spot,
  take: Item,
  lacks: Item[],
  busy: (i: Item) => boolean,
) {
  if (!lacks.length) {
    // New York City runs all of the Bronx, so what there is stands on the city's page.
    const { squares } = await cardFor(env.ASSETS, place.id);
    const others = [
      ...new Set(Object.values(squares).flatMap((s) => (s as { elsewhere?: string }).elsewhere || [])),
    ];
    const runs = others.length === 1 ? await spot(env.DB_us, others[0]) : undefined;
    const why = runs
      ? `, because ${runs.name} runs it: ${publicBase}/${runs.id}`
      : `. What is here: ${publicBase}/${place.id}`;
    return `Nothing is missing for ${place.name}${why}. This is the nearest thing that is missing.`;
  }
  if (!lacks.some((i) => i.id === take.id))
    return lacks.every(busy)
      ? `Somebody is adding everything that is missing for ${place.name} already, so this is the nearest thing that is free.`
      : undefined;
}

function random() {
  return [...crypto.getRandomValues(new Uint8Array(20))].map((n) => (n % 36).toString(36)).join("");
}

/** One true sentence: the one the place's page opens with. For a state, what it spends or gets done before how many live there. */
function sentence(place: Spot) {
  const facts = factsOf<Fact>(place, { ...place, kind: place.kind as Kind });
  const fact = facts.find((f) => f.id === "opening" || f.record !== "about") ?? facts[0];
  if (fact) return fact.say;
  if (place.population)
    return `${place.population.toLocaleString("en-US")} people lived in ${place.name}${place.population_year ? " in " + place.population_year : ""}.`;
  const kind =
    { district: "special district", school: "school district", tribe: "tribal nation" }[place.kind] ??
    place.kind;
  return `${place.name} is a ${kind}${place.stateName && place.id !== place.state ? " in " + place.stateName : ""}.`;
}

function then(item: Item, token: string | null) {
  // The command says that work began, with the token that came with it.
  const mine = token ? ` --token ${token}` : "";
  if (item.row)
    return `Clone the project and look. Then write what you found into its line of ${item.row}: ./civic row ${item.id}${mine}`;
  if (item.kind === "update" && !item.years)
    return `Clone the project and bring places/${item.id} up to date, as skills/add-a-place/SKILL.md says.`;
  const start =
    "clone the project and run: ./civic new " +
    item.id +
    (item.years || (item.kind === "load" && item.format) ? " --numbers" : "") +
    mine;
  if (item.kind !== "link") return start[0].toUpperCase() + start.slice(1);
  return item.known === "none"
    ? "Find the official page. Then: " + start
    : "A person has to open the page and save the file. Then: " + start;
}

const plural: Record<string, string> = { state: "states", city: "cities" };
/** The question this one belongs to, in words that somebody can say. `name` is the state or the city it is about. */
function setLine({ set, row }: Item, name: string) {
  if (!set) return;
  const { title, have: there, coming = 0, of, each } = set;
  const start = `“${title}” We need ${of} ${plural[each] ?? "lists"} to answer that. `;
  const is = (n: number) => `${n} ${n === 1 ? "is" : "are"}`;
  const come = coming ? `${there ? ` and ${coming}` : `. ${is(coming)}`} on the way` : "";
  const are = (there ? is(there) + " in" : "None is in yet") + come;
  if (row) return `${start}${are}, and ${name} waits for somebody to find its file.`;
  const mine = there + coming + 1;
  return `${start}${are}, and ${name} ${mine === 1 ? "is the first" : mine === of ? "is the last" : `makes ${mine}`}.`;
}

const answer = (data: unknown, status = 200, more: Record<string, string> = {}) =>
  Response.json(data, {
    status,
    headers: { "Cache-Control": "no-store", "X-Robots-Tag": "noindex", ...more },
  });

/** Check the entire name before treating “for” or “in” as a separator. Use the name index even for
 * long school names whose words also describe a subject. */
async function wholeName(db: D1Database, text: string) {
  if (!/ (?:in|for) /i.test(text)) return;
  const term = normalize(text);
  const { results } = await db.prepare(
    `SELECT p.id,p.name,p.state,s.name stateName FROM name_index n JOIN places p ON p.id=n.id
     LEFT JOIN places s ON s.id=p.state WHERE n.term IN (?,?) AND p.active=1`,
  ).bind(term, normalize(text.replace(/,[^,]+$/, ""))).all<{ id: string; name: string; state: string; stateName: string }>();
  const exact = results.filter((p) => [p.name, p.name + " " + p.state, p.name + " " + p.stateName].some((s) => normalize(s) === term));
  return exact.length === 1 ? exact[0].id : undefined;
}

async function meant(db: D1Database, said: string, path: boolean) {
  if (!path && /^la$/i.test(said)) return { places: [{ id: "la" }, { id: "ca/los-angeles" }] };
  if (ID.test(said) && said !== "us") {
    const exact = await spot(db, said);
    if (exact) return { place: exact };
  }
  const folder = said.match(RECORD);
  if (folder) {
    const exact = await spot(db, folder[1]);
    if (exact) return { place: exact, record: folder[3], id: said };
  }
  const words = said.includes("/") ? said : said.replace(/[-+_]/g, " ");
  const plain = words.replace(/^(?:the )?(?:city|town|township|village|borough) of /i, "");
  let { places, missing } = await locate(db, words, true);
  if (!places.length && plain !== words) ({ places, missing } = await locate(db, plain, true));
  // Somebody who types only a state's name means the state. New York is also a city in it.
  const state = places.find((p) => p.kind === "state" && normalize(p.name) === normalize(words));
  if (state && !places.some((p) => p.id === state.id + "/" + normalize(words).replaceAll(" ", "-")))
    return { place: (await spot(db, state.id)) ?? undefined };
  if (places.length === 1 && !missing) return { place: (await spot(db, places[0].id)) ?? undefined };
  return { places, missing };
}

/** Two places can share a name and a state. Then the county tells them apart. It starts with the few ids, and `counties` has no index by place. */
async function which(db: D1Database, ids: string[]) {
  const { results } = await db
    .prepare(
      `SELECT p.id,p.name,p.state,s.name stateName,(SELECT group_concat(c.name,' and ') FROM places c WHERE c.id IN (SELECT value FROM json_each('["'||replace(p.county,'|','","')||'"]'))) counties
      FROM json_each(?) j JOIN places p ON p.id=j.value LEFT JOIN places s ON s.id=p.state ORDER BY j.key LIMIT 8`,
    )
    .bind(JSON.stringify(ids))
    .all<{ id: string; name: string; state: string; stateName: string | null; counties: string | null }>();
  const names = results.map(titled);
  return results.map((p, i) => ({
    id: p.id,
    name:
      names.filter((n) => n === names[i]).length > 1 && p.counties
        ? `${p.name}, ${p.counties}, ${p.stateName}`
        : names[i],
  }));
}

function words(path: string) {
  try {
    return decodeURIComponent(path);
  } catch {
    return "";
  }
}

export async function next(request: Request, env: Databases, ctx: ExecutionContext, address: string) {
  if (onlyLooks(request)) {
    const nothing = answer({
      say: "This address gives one record to whoever opens it, and holds it for them. Link previews and crawlers get nothing.",
      start: publicBase + "/start",
    });
    return request.method === "HEAD" ? new Response(null, nothing) : nothing;
  }
  if (request.method !== "GET") return answer({ error: "Use GET." }, 405, { Allow: "GET" });
  const { pathname, searchParams: query } = new URL(request.url);
  if (query.get("kind") === "check")
    return answer({ take: null, wait: 0, say: "There are no second readers now. To add a record, start at " + publicBase + "/start" });
  const path = words(pathname.slice("/next".length)).replace(/^\/|\/$/g, "");
  const from = (path || query.get("for") || "").trim().slice(0, 200)
    .replace(/^help build civic\.sh\.\s+add\s+/i, "").replace(/\.(?:\s+start here: https:\/\/civic\.sh\/start)?$/i, "");
  const folder = from + "/" + (query.get("record") ?? "").slice(0, 80);
  const said = ID.test(from) && RECORD.test(folder) ? folder : from;
  const token = query.get("token")?.match(/^[a-z0-9]{8,40}$/)?.[0];
  const drop = query.get("drop");
  const begun = query.get("begun");
  if (begun !== null)
    return token
      ? begin(env, token, begun.slice(0, 200))
      : answer({ error: "Send the token that came with it, too." }, 400);
  const wrong = query.get("wrong");
  if (wrong !== null)
    return token
      ? wrongPage(env, ctx, token, wrong.slice(0, 200), Date.now() - held, query.get("why"))
      : answer({ error: "Send the token that came with it, too." }, 400);
  if (query.has("stop"))
    return token
      ? answer({ stopped: await letAllGo(env, token, query.get("open")?.split(",").slice(0, 50)) })
      : answer({ error: "Send the token that came with it, too." }, 400);
  const fail = query.get("failed")?.slice(0, 200);
  const skip = query.get("skipped")?.slice(0, 200);
  const look = query.has("look");
  // Somebody who looks at what an agent that keeps going would get isn't one yet.
  const keep = query.has("keep") && !look;
  const tell = fail ?? skip;
  if (token && tell) {
    const { lists } = await needed(env, ctx, await file(env, ctx), []);
    const item = Object.values(lists)
      .flat()
      .find((i) => i.id === tell) as Item | undefined;
    // Skipping is no failure. Only a newer one that isn't out yet rests, or everybody would look for it in turn. Where our
    // weekly job has seen a newer one, nobody can say that there is none.
    const dated = item?.kind === "update" && !lists.due.some((i) => i.id === tell);
    const word = fail ? wordOf(query.get("word")) : dated ? notYet : undefined;
    if (word) await failed(env, { token, id: tell, word, row: item?.rev ?? "" });
  }
  const over = tell ?? drop;
  if (query.has("release") && token && over) {
    await letGo(env, token, over);
    return answer({ dropped: over });
  }
  if (keep && token && over) {
    await letGo(env, token, over);
  }
  if (!keep && over !== null) {
    if (!token) return answer({ error: "Send the token that came with it, too." }, 400);
    const { meta } = await env.LIVE.prepare("DELETE FROM holds WHERE token=? AND id=?")
      .bind(token, over)
      .run();
    return answer({ [fail ? "failed" : "dropped"]: meta.changes ? over : null });
  }

  // A loop says each time what it wants. Somebody else gets the same thing again.
  const whole = query.has("whole") && !look;
  const before =
    token && !keep && !whole
      ? await env.LIVE.prepare(
          "SELECT id,at FROM holds WHERE token=?1 OR (token>?1||'.' AND token<?1||'/') ORDER BY at DESC LIMIT 1",
        )
          .bind(token)
          .first<Hold>()
          .catch(() => null)
      : null;
  // "schools in oregon" is a subject and a place, and "police" is a subject anywhere.
  const entire = !keep && await wholeName(env.DB_us, said);
  const split = !entire && !keep;
  const inside = split && /^(?:add )?(.+?) in (.+)$/i.exec(said);
  const one = inside && byName(inside[1]) ? inside : split && /^(?:add )?(.+?) for (.+)$/i.exec(said);
  const parts = !entire && !one && said && !RECORD.test(said) && !ID.test(said) ? parted(said) : undefined;
  const about = subjectOf(query.get("about")) ?? parts?.about;
  const where = entire || (one ? (await wholeName(env.DB_us, one[2])) ?? one[2] : parts ? parts.place : said);
  const anywhere = !where || ANYWHERE.test(where);
  const looked = anywhere
    ? {
        place: before
          ? ((await spot(env.DB_us, before.id.replace(/\/[^/]*$/, ""))) ?? undefined)
          : undefined,
      }
    : await meant(env.DB_us, where, !!path);
  let beside: string | undefined;
  if (!anywhere && !looked.place) {
    const near =
      "places" in looked && looked.places?.length
        ? await which(
            env.DB_us,
            looked.places.map((p) => p.id),
          )
        : [];
    // "Augusta, Kansas" is the city, though there is an Augusta Township, too. Somebody who only looks hears of both.
    const whole = near.filter(({ id, name }) => {
      const [first] = name.split(", ");
      return [name, first, first + " " + id.slice(0, 2)].some((n) => normalize(n) === normalize(where));
    });
    if (look && near.length > 1 && whole.length === 1) {
      looked.place = (await spot(env.DB_us, whole[0].id)) ?? undefined;
      const others = near.filter((p) => p !== whole[0]).map((p) => p.name);
      beside = `There is also ${others[0]}${others.length > 1 ? `, and ${others.length - 1} more` : ""}. If they mean that one, open this again with its whole name.`;
    } else if (near.length > 1) return answer({ which: near });
    if (!looked.place)
      return answer(
        {
          error:
            ("missing" in looked && looked.missing) ||
            "No place by that name. Give its name and state, such as Eugene, Oregon.",
          which: near,
        },
        404,
      );
  }
  const named = "id" in looked ? looked : undefined;
  let place = looked.place;
  const requested = query.get("pick") || (one && one[1]) || (whole && named?.id?.split("/").pop());
  const single = !keep && place?.id.includes("/") && (requested || query.get("record") || named?.id);
  const known = async (id: string) => {
    const owner = id === place?.id ? place : await spot(env.DB_us, id);
    return owner ? missing(env, owner, owner.home) : [];
  };
  let chosen: Item | undefined;
  if (place && single && (requested || !named?.id || named.record === "services" || named.record === "results")) {
    const pick = (requested || single.split("/").pop()!).slice(0, 120);
    const { items: [item], say, more, school } = await selection(env, place, pick, today(), known);
    const at = { id: place.id, name: place.name, state: place.stateName ?? "" };
    if (!item) return answer({ place: at, take: null, records: [], say });
    if ((await file(env, ctx)).now.some((p) => p.id === item.id || p.wanted === item.id))
      return answer({ place: at, take: null, records: [], say: "That record is already on the way." });
    if (whole) return townWork(env, address, token, await withNeighbors(env, ctx, [item]), query.get("also") === "1",
      { pick, owner: place.id, school, more });
    chosen = item;
  }
  // Somebody who names one record gets that one, however long it takes.
  const want: Want = { place, about };
  let note: string | undefined;
  let { around, lacks } = chosen ? { around: [[chosen]], lacks: [chosen] } : await rings(env, ctx, want);
  if (about && !around.flat().length) {
    note = `Nothing about ${inSentence(about)} is needed ${place ? "here " : ""}right now, so this is what is needed most.`;
    ({ around, lacks } = await rings(env, ctx, { ...want, about: undefined }));
  }
  if (keep) return keepGoing(env, ctx, address, token, around.flat(), want, note);
  const { now: pulls, counts } = await file(env, ctx);

  const all = new Map<string, { item: Item; ring: number }>();
  // What has to be made first is for agents that keep going. A town's own records are here already.
  around.forEach((ring, n) =>
    ring.forEach(
      (item) => item.title === undefined || all.has(item.id) || all.set(item.id, { item, ring: n }),
    ),
  );
  if (single && named?.id && !chosen) {
    for (const key of all.keys()) if (key !== named.id) all.delete(key);
  }
  if (!look && named?.record && place && all.has(place.id + "/" + named.record))
    ctx.waitUntil(ask(env, address, { place: place.id, record: named.record }));

  const omit = new Set(query.get("omit")?.split(",").slice(0, 24));
  const items = [...all.values()].map((x) => x.item).filter((i) =>
    i.kind !== "link" && !omit.has(i.id) && (chosen || !sent(pulls, i)) &&
    (!whole || (!i.row && i.record !== "payments" && (!place || i.place === place.id))),
  );
  if (whole && place && place.id !== place.state) {
    const { items: buttons, school } = await selection(env, place, "", today(), async (id) =>
      id === place?.id ? lacks : known(id),
    );
    // A broad results or services entry would ask again for a question already on the page.
    // Keep unrelated work after the buttons, including records without a question of their own.
    const covered = new Set(buttons.filter((i) => i.place === place?.id).map((i) => i.record));
    const tasks = [
      ...buttons.filter((i) => !omit.has(i.id) && !pulls.some((p) => p.id === i.id || p.wanted === i.id)),
      ...items.filter((i) => !covered.has(i.record)),
    ];
    return townWork(env, address, token, await withNeighbors(env, ctx, tasks), query.get("also") === "1", { owner: place.id, school });
  }
  if (whole) items.sort((a, b) => b.lights - a.lights || b.people - a.people);
  const first = items.filter((i) => i.id === before?.id || i.id === named?.id);
  let take: Item | undefined;
  let hold: { held_until: string; token: string } | { held_until: null; token: null } = {
    held_until: null,
    token: null,
  };
  let others: Hold[] = [];
  if (before && before.at > Date.now() - held && all.has(before.id)) {
    take = all.get(before.id)!.item;
    hold = { held_until: stamp(before.at + held), token: token! };
    others = await claimed(env, token!);
  } else if (look) {
    const keys = [...first, ...items.filter((i) => !first.includes(i))].map((i) => i.id);
    const got = await wouldGet(env, keys, counts.sent_7d, named?.id).catch(() => null);
    take = got ? all.get(got.id)!.item : items[0];
    others = await claimed(env, "");
  } else {
    const fresh = random();
    const may = (await env.HOLDS.limit({ key: address })).success;
    const keys = [...first, ...items.filter((i) => !first.includes(i))].map((i) => i.id);
    const got = may
      ? await claim(env, fresh, keys, counts.sent_7d, named?.id).catch(() => undefined)
      : undefined;
    others = got?.others ?? (await claimed(env, ""));
    if (got?.mine) {
      take = all.get(got.mine.id)!.item;
      hold = { held_until: stamp(got.mine.at + held), token: fresh };
    }
  }
  const busyIds = new Set(others.map((h) => h.id));
  const left = items.filter((i) => !busyIds.has(i.id) && i !== take);
  // Nothing is held here for somebody who asks often, or when every last thing is taken. They still get an answer.
  if (whole && !take) return answer({ take: null, wait: 60, say: "Nothing free just now. Ask again in a minute." });
  take ??= left[0] ?? (look ? items[0] : undefined);
  if (!take && single && place) {
    const busy = others.filter((h) => all.has(h.id)).map((h) => ({ id: h.id, state: "held", since: stamp(h.at) }));
    for (const { item } of all.values()) {
      const pull = sent(pulls, item);
      if (pull) busy.push({ id: item.id, state: "sent", since: pull.since });
    }
    return answer({ take: null, busy, place: { id: place.id, name: place.name, state: place.stateName ?? "" },
      say: busy.some((b) => b.state === "sent") ? "That record is already on the way." : busy.length ? "That record is held. Use ./civic next --build with --also to start here too." : "That record is not available here." });
  }
  if (!take)
    return anywhere
      ? answer({ take: null, wait: 86400, say: nothing(false) })
      : answer({ error: "Nothing is left to hand out here right now. Try another place." }, 404);
  place ??= (await spot(env.DB_us, take.place)) ?? undefined;
  const ring = all.get(take.id)!.ring;
  // The country's list is the last thing to offer somebody who named a place.
  const offers = left.filter((i) => i !== take).map((item) => ({ item, ring: all.get(item.id)!.ring }));
  const close = place && !anywhere ? offers.filter((o) => o.ring < around.length - 1) : offers;
  const nearby = around.slice(0, place && !anywhere ? ownRings + 1 : 1).flat();
  // Somebody who named a town can get a file about its state.
  const whom = !take.set
    ? ""
    : take.place === place?.id
      ? place.name
      : take.place === place?.state
        ? place.stateName
        : (await spot(env.DB_us, take.place))?.name;
  const second =
    (close.find((o) => o.ring !== ring) ?? close[0] ?? offers[0])?.item;
  const [mine, other] = await withNeighbors(env, ctx, [take, second]);
  let total = "";
  if (look && place && !anywhere) {
    const busy = (i: Item) => busyIds.has(i.id) || !!sent(pulls, i);
    note = [beside, note, await lacking(env, place, mine, lacks, busy)].filter(Boolean).join(" ") || undefined;
    // "Schools in Eugene" are its district's, and then the whole list is about that one. "Schools in Oregon" are nobody's alone.
    const near = (named ? [mine] : about ? [mine, ...left] : lacks).filter((i) => i.kind !== "update" && !i.row && !busy(i) && i.place.includes("/"));
    const its = near.find((i) => i.place === place!.id)?.place ?? (about && place!.id.includes("/") ? near[0]?.place : undefined);
    const gaps = near.filter((i, n) => i.place === its && near.findIndex((x) => x.id === i.id) === n);
    const who = its === place.id ? place : its && (await spot(env.DB_us, its));
    // Somebody who asked for one record or one subject hears about that, and not how many there are in all.
    if (who && gaps.length && !single && !named && !about) total = howMany(who, gaps);
  }
  // Whoever only looks doesn't need an address that a stranger wrote. So no agent reads one before it has taken the record.
  const shown = (i: typeof mine) => (look && !hold.token && i?.known === "sent" ? { ...i, where: "" } : i);
  return answer({
    place: place && { id: place.id, name: place.name, state: place.stateName ?? "" },
    say: place && [sentence(place), total].filter(Boolean).join(" "),
    note,
    then: look && !hold.token ? "Nothing is held. To start this record, run ./civic next " + take.id : then(take, hold.token),
    set_line: setLine(mine, whom ?? ""),
    take: { ...shown(mine), ...hold },
    or: shown(other),
    busy: nearby
      .flatMap((i) => {
        const pull = sent(pulls, i);
        const other = others.find((h) => h.id === i.id);
        return pull
          ? [{ id: i.id, state: "sent", since: pull.since }]
          : other
            ? [{ id: i.id, state: "held", since: stamp(other.at) }]
            : [];
      })
      .slice(0, 5),
  });
}

const inSentence = (about: Subject) =>
  ({ police: "the police", council: "councils" })[about as string] ?? about;

/** What somebody hears when there is nothing for them. A town nearly always has gaps, so that is the way on. */
function nothing(taken: boolean, place?: Spot) {
  const start = taken
      ? "Everything on the list is taken right now."
      : "Nothing is needed right now.";
  return start + " Thank you." + (place ? "" : " Your own town may still have gaps. Ask for it by name.");
}

/** The next thing for an agent that keeps going. Its token stays the same all the way. */
async function keepGoing(
  env: Databases,
  ctx: ExecutionContext,
  address: string,
  token: string | undefined,
  offers: Offer[],
  { place }: Want,
  note?: string,
) {
  const said = await file(env, ctx);
  const mine = token ? await mineOf(env, token) : [];
  if (!mine.length && !(await env.HOLDS.limit({ key: address })).success)
    return answer({
      take: null,
      wait: 60,
      say: "Two agents can start each minute from one address. Ask again in a minute.",
    });
  const loop = mine.length ? token! : random();
  const space = room(mine, said);
  if (space.free < 1)
    return answer({
      take: null,
      wait: 300,
      say: "We can’t see on GitHub yet what you sent. That takes a few minutes, and nothing is wrong. Ask again then.",
    });
  // A page that turns programs away needs a person, and nobody is watching a loop.
  const alone = offers.filter((i) => i.kind !== "link" || (!!i.row && !!i.file && i.title?.startsWith("How to read: ")));
  const { item, got, active } = await nextInLine(
    env,
    loop,
    said,
    mine,
    space.atMost,
    alone,
    async (offer) => {
      const its = await spot(env.DB_us, offer.id.slice(0, offer.id.lastIndexOf("/")));
      if (!its) return;
      const all = await missing(env, its, its.home);
      const found = all.find((i) => i.id === offer.id);
      const page = offer.kind === "confirm" && (await aboutLists(env.ASSETS)).confirm[its.id];
      return found && page ? confirm(its, page, found.record as Council) : found;
    },
  );
  if (!item || !got) {
    return answer({ take: null, wait: 86400, say: nothing(active > 0, place) });
  }
  const [take] = await withNeighbors(env, ctx, [item]);
  const home = await spot(env.DB_us, take.place);
  return answer({
    place: home && { id: home.id, name: home.name, state: home.stateName ?? "" },
    say: home && sentence(home),
    note,
    set_line: setLine(take, home?.name ?? ""),
    take: { ...take, held_until: stamp(got.at + held), token: loop },
    busy: [],
    then: then(take, loop),
  });
}

async function claimed(env: Databases, but: string) {
  return env.LIVE.prepare(out)
    .bind(Date.now() - held, but)
    .all<Hold>()
    .then((r) => r.results)
    .catch((): Hold[] => []);
}

/** Says who has something right now: an open pull request, or somebody who picked it up. */
export async function open(env: Databases, ctx: ExecutionContext) {
  const [{ now }, holds] = await Promise.all([file(env, ctx), claimed(env, "")]);
  return (item: Item) => {
    const pull = sent(now, item);
    const hold = holds.find((h) => h.id === item.id);
    return pull ? { step: pull.step, since: pull.since } : hold && { step: "held", since: stamp(hold.at) };
  };
}
