import { cardFor } from "./cards.ts";
import { publicBase, repository } from "./config.ts";
import type { Databases } from "./data.ts";
import { ask, asked, early, file, held, minute, sent, stamp, today, type Now } from "./live.ts";
import { locate, normalize } from "./lookup.ts";
import { withNeighbors, wrongPage } from "./links.ts";
import { bare, isReading, key, letGo, mineOf, nextInLine, room, type Hold } from "./keep.ts";
import { aboutLists, boost, listed, nameOf, own, whose, work, type Government, type Item } from "./wanted.ts";

export type Spot = Government & { stateName: string | null; home: string | null; facts: string | null };
type Waiting = Pick<Now, "id" | "place" | "name" | "record" | "since" | "pull"> & { step: string };

const columns = "p.id,p.name,p.kind,p.state,p.county,p.population,p.population_year,p.website,p.function";
const RECORD =
  /^((?:[a-z]{2}|tribes)(?:\/[a-z0-9-]+){0,2})\/((officials|meetings|laws|elections|budget|spending|taxes|services|results|audits|lawsuits)(?:-[a-z0-9-]+)?)$/;
const ID = /^(?:[a-z]{2}|tribes)(?:\/[a-z0-9-]+){0,2}$/;
const ANYWHERE =
  /^(?:any ?where|any(?: place)?|wherever|surprise me|us|usa|the (?:us|usa|country)|(?:the )?united states)$/i;
const easy = new Set(["csv", "xlsx", "xls", "api"]);

export async function spot(db: D1Database, id: string) {
  return db
    .prepare(
      `SELECT ${columns},s.name stateName,s.website home,f.json facts FROM places p
      LEFT JOIN places s ON s.id=p.state LEFT JOIN facts f ON f.place=p.pk WHERE p.id=?`,
    )
    .bind(id)
    .first<Spot>();
}
export const titled = (p: Pick<Spot, "name" | "id" | "state" | "stateName">) =>
  p.stateName && p.id !== p.state ? p.name + ", " + p.stateName : p.name;

/** What one place is missing. The list the build wrote wins, because it has every page a machine found. */
export async function missing(env: Databases, place: Government, home: string | null) {
  const [card, list, about] = await Promise.all([
    cardFor(env.ASSETS, place.id),
    listed(env.ASSETS, place.state),
    aboutLists(env.ASSETS),
  ]);
  const written = new Map(list.filter((i) => i.kind !== "check").map((i) => [i.id, i]));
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
  return [...wanted, ...list.filter((i) => i.kind === "check" || !ids.has(i.id))].sort(
    (a, b) => b.score - a.score,
  );
}

/** The county, the largest school district, and the road, fire and water districts that carry this place's name. */
async function serving(env: Databases, place: Government) {
  const counties = place.kind === "county" ? [place.id] : place.county.split("|").filter(Boolean);
  if (!counties.length) return [];
  const { results } = await env.DB_us.prepare(
    `SELECT ${columns} FROM places p WHERE p.active=1 AND p.id<>?1 AND p.pk IN (
      WITH here AS (SELECT pk FROM places WHERE id IN (SELECT value FROM json_each(?2)))
      SELECT pk FROM here UNION SELECT place FROM counties WHERE county IN (SELECT pk FROM here))
      AND (p.kind IN ('county','school','district') OR (?3 AND p.kind='city')) ORDER BY p.population DESC,p.name`,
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

/** A pull request that a machine has checked and nobody has read. */
const toRead = (n: Waiting): Item => ({
  id: n.id,
  place: n.place,
  record: n.record,
  kind: "check",
  title: whose(n.name.split(",")[0]) + " " + nameOf(n.record),
  why: "Are its numbers what the document says? It is waiting for a second reader.",
  lights: 1,
  people: 0,
  where: repository + "/pull/" + n.pull,
  file: "",
  format: "",
  known: "opened",
  notes: "",
  asked: 0,
  score: 0,
  pull: n.pull,
});

/** The checked files that would fill a square here. For a state, all of its own. */
export async function statewide(env: Databases, place: Spot, list: Item[], mine: Item[]) {
  const { covers } = await aboutLists(env.ASSETS);
  if (place.id === place.state) return list.filter((i) => i.kind !== "check" && covers[i.id]);
  if (work(place) === "Colleges") return [];
  const lacks = new Set(mine.map((i) => i.record));
  const found = list.filter(
    (i) =>
      i.kind === "load" && covers[i.id]?.includes(place.kind) && lacks.has(i.record) && easy.has(i.format),
  );
  // A file that is only about schools comes first for a school district.
  return place.kind === "school" ? found.sort((a, b) => covers[a.id].length - covers[b.id].length) : found;
}

/** Where to look for something to take, nearest first. Each ring is in order of use. */
export async function rings(
  env: Databases,
  ctx: ExecutionContext,
  place: Spot | undefined,
  reading: boolean,
): Promise<Item[][]> {
  const [said, country, wanted] = await Promise.all([
    file(env, ctx),
    listed(env.ASSETS, "us"),
    sought(env, ctx),
  ]);
  const waiting = said.now.filter((n) => n.step === "checked" && n.record !== "payments").map(toRead);
  const inState = (i: Item) => i.place.split("/")[0] === place?.state;
  const reads = (list: Item[]) => list.filter((i) => i.kind === "check" && !i.pull);
  const adds = (list: Item[]) => list.filter((i) => i.kind !== "check");
  if (!place) {
    if (reading) return [waiting, reads(country)];
    // The country's list holds 400 things. On a busy day somebody with no place in mind gets one from any state.
    const states = [...new Set(country.map((i) => i.place.split("/")[0]))];
    const any = states[Math.floor(Math.random() * states.length)];
    return [adds(withAsked(country, wanted)), waiting, any ? adds(await listed(env.ASSETS, any)) : []];
  }
  const list = await listed(env.ASSETS, place.state);
  const near = [...waiting.filter(inState), ...reads(list)];
  if (reading) return [near, waiting, reads(country)];
  const [mine, around] = await Promise.all([
    missing(env, place, place.home),
    serving(env, place).catch(() => []),
  ]);
  const files = await statewide(env, place, list, mine);
  // A page an agent found comes first, then one a neighbor sent, then what nobody has a page for.
  const sent = await withNeighbors(env, mine);
  const order = (i: Item) => ["opened", "found", "sent", "none"].indexOf(i.known);
  const own = sent.some((i) => i.known === "sent") ? [...sent].sort((a, b) => order(a) - order(b)) : mine;
  const times = new Map(wanted.map((i) => [i.id, i.asked]));
  const count = (items: Item[]) =>
    items.map((i) => (times.has(i.id) ? { ...i, asked: times.get(i.id)! } : i));
  return [
    count(files),
    count(own).sort((a, b) => b.asked - a.asked),
    count(across(around)),
    near,
    adds(withAsked(list, wanted.filter(inState))),
    adds(withAsked(country, wanted)),
  ];
}

/** What others have, and since when. */
const out = `SELECT h.id,min(coalesce(b.at,h.at+${early})) at FROM holds h LEFT JOIN begun b ON b.token=h.token WHERE h.at>? AND h.token<>? GROUP BY h.id`;

/** Work began on something this token was given. Now it is held for 90 minutes and shows on the map. A hold that ended
    while somebody looked for the page goes on, unless somebody else has the same thing by now. Only the first time counts. */
async function begin(env: Databases, token: string, id: string) {
  const now = Date.now();
  const bareId = "replace(replace(h.id,'check:',''),'again:','')";
  // The folder can have a longer name than what was handed out: id/boise/budget-capital for id/boise/budget.
  const mine = `(h.token=?1 OR h.token>?1||'.' AND h.token<?1||'/') AND (${bareId}=?2 OR substr(?2,1,length(${bareId})+1)=${bareId}||'-')`;
  const [, , , after] = await env.LIVE.batch<Hold>([
    env.LIVE.prepare(
      `INSERT INTO begun(token,at) SELECT h.token,?3 FROM holds h WHERE ${mine} AND h.at>?4
        AND NOT EXISTS (SELECT 1 FROM holds o WHERE o.id=h.id AND o.token<>h.token AND o.at>?5)
      ORDER BY ${bareId}=?2 DESC,h.at DESC LIMIT 1 ON CONFLICT(token) DO NOTHING`,
    ).bind(token, id, now, now - 24 * 3600_000, now - held),
    env.LIVE.prepare(
      `INSERT INTO started SELECT ?4,1 WHERE EXISTS (SELECT 1 FROM holds h JOIN begun b ON b.token=h.token WHERE ${mine} AND b.at=?3 AND h.at<>?3 AND instr(h.id,':')=0)
      ON CONFLICT(day) DO UPDATE SET times=times+1`,
    ).bind(token, id, now, today(now)),
    env.LIVE.prepare(
      `UPDATE holds AS h SET at=?3 WHERE ${mine} AND EXISTS (SELECT 1 FROM begun b WHERE b.token=h.token AND b.at=?3)`,
    ).bind(token, id, now),
    env.LIVE.prepare(
      `SELECT h.id,h.at FROM holds h JOIN begun b ON b.token=h.token WHERE ${mine} AND h.at>?3 ORDER BY ${bareId}=?2 DESC,h.at DESC LIMIT 1`,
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

/** Hands the first free thing to one person. One statement picks and writes, so two people at once can't get the same. */
async function claim(env: Databases, token: string, keys: string[]) {
  const now = Date.now();
  const [taken, others] = await env.LIVE.batch<Hold>([
    env.LIVE.prepare(
      `INSERT INTO holds(token,id,at) SELECT ?1,c.value,?2 FROM json_each(?3) c
      WHERE c.value NOT IN (SELECT id FROM holds WHERE at>?4) ORDER BY c.key LIMIT 1 RETURNING id,at`,
    ).bind(token, now - early, JSON.stringify(keys), now - held),
    env.LIVE.prepare(out).bind(now - held, token),
  ]);
  return { mine: taken.results.at(0), others: others.results };
}

function random() {
  return [...crypto.getRandomValues(new Uint8Array(20))].map((n) => (n % 36).toString(36)).join("");
}

/** One true sentence: the one the place's page opens with. For a state, what it spends or gets done before how many live there. */
function sentence(place: Spot) {
  const facts = JSON.parse(place.facts ?? "[]") as { id: string; record: string; say: string }[];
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
  if (item.kind === "check") return "Clone the project and run: ./civic read " + item.id + mine;
  if (item.kind === "update")
    return `Clone the project and bring places/${item.id} up to date, as skills/add-a-place/SKILL.md says.`;
  const start = "clone the project and run: ./civic new " + item.id + mine;
  if (item.kind !== "link") return start[0].toUpperCase() + start.slice(1);
  return item.known === "none"
    ? "Find the official page. Then: " + start
    : "A person has to open the page and save the file. Then: " + start;
}

const answer = (data: unknown, status = 200, more: Record<string, string> = {}) =>
  Response.json(data, {
    status,
    headers: { "Cache-Control": "no-store", "X-Robots-Tag": "noindex", ...more },
  });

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

/** Two places can share a name and a state. Then the county tells them apart. */
async function which(db: D1Database, ids: string[]) {
  const { results } = await db
    .prepare(
      `SELECT p.id,p.name,p.state,s.name stateName,(SELECT group_concat(c.name,' and ') FROM counties x JOIN places c ON c.pk=x.county WHERE x.place=p.pk) counties
      FROM places p LEFT JOIN places s ON s.id=p.state JOIN json_each(?) j ON j.value=p.id ORDER BY j.key LIMIT 8`,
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
  const path = words(pathname.slice("/next".length)).replace(/^\/|\/$/g, "");
  const from = (path || query.get("for") || "").trim().slice(0, 200);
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
      ? wrongPage(env, token, wrong.slice(0, 200), Date.now() - held)
      : answer({ error: "Send the token that came with it, too." }, 400);
  if (query.has("keep")) return keepGoing(env, ctx, address, token, drop, query.get("kind") === "check");
  if (drop !== null) {
    if (!token) return answer({ error: "Send the token that came with it, too." }, 400);
    const { meta } = await env.LIVE.prepare("DELETE FROM holds WHERE token=? AND id IN (?,?,?)")
      .bind(token, drop, "check:" + drop, "again:" + drop)
      .run();
    return answer({ dropped: meta.changes ? drop : null });
  }

  const before = token
    ? await env.LIVE.prepare(
        "SELECT id,at FROM holds WHERE token=?1 OR (token>?1||'.' AND token<?1||'/') ORDER BY at DESC LIMIT 1",
      )
        .bind(token)
        .first<Hold>()
        .catch(() => null)
    : null;
  const reading = before && !said ? isReading(before.id) : query.get("kind") === "check";
  const anywhere = !said || ANYWHERE.test(said);
  const looked = anywhere
    ? {
        place: before
          ? ((await spot(env.DB_us, bare(before.id).replace(/\/[^/]*$/, ""))) ?? undefined)
          : undefined,
      }
    : await meant(env.DB_us, said, !!path);
  if (!anywhere && !looked.place) {
    const near =
      "places" in looked && looked.places?.length
        ? await which(
            env.DB_us,
            looked.places.map((p) => p.id),
          )
        : [];
    if (near.length > 1) return answer({ which: near });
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
  const [around, { now: pulls }] = await Promise.all([rings(env, ctx, place, reading), file(env, ctx)]);

  const all = new Map<string, { item: Item; ring: number }>();
  around.forEach((ring, n) =>
    ring.forEach((item) => all.has(key(item)) || all.set(key(item), { item, ring: n })),
  );
  if (named?.record && place && all.has(place.id + "/" + named.record))
    ctx.waitUntil(ask(env, address, { place: place.id, record: named.record }));

  const free = [...all.values()].map((x) => x.item).filter((i) => i.kind === "check" || !sent(pulls, i));
  const first = free.filter((i) => key(i) === before?.id || i.id === named?.id);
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
  } else {
    const fresh = random();
    const may = (await env.HOLDS.limit({ key: address })).success;
    const got = may
      ? await claim(env, fresh, [...first, ...free.filter((i) => !first.includes(i))].map(key)).catch(
          () => undefined,
        )
      : undefined;
    others = got?.others ?? (await claimed(env, ""));
    if (got?.mine) {
      take = all.get(got.mine.id)!.item;
      hold = { held_until: stamp(got.mine.at + held), token: fresh };
    }
  }
  const busyIds = new Set(others.map((h) => h.id));
  const left = free.filter((i) => !busyIds.has(key(i)) && i !== take);
  // Nothing is held here for somebody who asks often, or when every last thing is taken. They still get an answer.
  take ??= left[Math.floor(Math.random() * Math.min(5, left.length))] ?? free[0];
  if (!take) return answer({ error: "Nothing is left to hand out here right now. Try another place." }, 404);
  place ??= (await spot(env.DB_us, take.place)) ?? undefined;
  const ring = all.get(key(take))!.ring;
  // The country's list is the last thing to offer somebody who named a place.
  const offers = left.filter((i) => i !== take).map((item) => ({ item, ring: all.get(key(item))!.ring }));
  const close = place && !anywhere ? offers.filter((o) => o.ring < around.length - 1) : offers;
  const nearby = around.slice(0, place && !anywhere ? 3 : 1).flat();
  const [mine, other] = await withNeighbors(env, [
    take,
    (close.find((o) => o.ring !== ring) ?? close[0] ?? offers[0])?.item,
  ]);
  return answer({
    place: place && { id: place.id, name: place.name, state: place.stateName ?? "" },
    say: place && sentence(place),
    take: { ...mine, ...hold },
    or: other,
    busy: nearby
      .flatMap((i) => {
        const pull = i.kind === "check" ? undefined : sent(pulls, i);
        const other = others.find((h) => h.id === key(i));
        return pull
          ? [{ id: i.id, state: "sent", since: pull.since }]
          : other
            ? [{ id: i.id, state: "held", since: stamp(other.at) }]
            : [];
      })
      .slice(0, 5),
    then: then(take, hold.token),
  });
}

/** The next thing for an agent that keeps going. Its token stays the same all the way. */
async function keepGoing(
  env: Databases,
  ctx: ExecutionContext,
  address: string,
  token: string | undefined,
  drop: string | null,
  reading: boolean,
) {
  const said = await file(env, ctx);
  if (token && drop) await letGo(env, token, drop);
  const mine = token ? await mineOf(env, token) : [];
  if (!mine.length && !(await env.HOLDS.limit({ key: address })).success)
    return answer({ take: null, wait: 60, say: "Two loops can start each minute from one address." });
  const loop = mine.length ? token! : random();
  const space = room(mine, said);
  if (space.free < 1)
    return answer({
      take: null,
      wait: 300,
      say: "What you took hasn't come back yet. Send one or let one go, and ask again.",
    });
  const waiting = said.now.filter((n) => n.step === "checked" && n.record !== "payments").map(toRead);
  const found = await nextInLine(env, loop, said, mine, space.atMost, waiting, reading, async (id) => {
    const place = await spot(env.DB_us, id.slice(0, id.lastIndexOf("/")));
    return place ? (await missing(env, place, place.home)).find((i) => i.id === id) : undefined;
  });
  if (!found) return answer({ take: null, wait: 3600, say: "Nothing is left that nobody has right now." });
  const [take] = await withNeighbors(env, [found.item]);
  const place = await spot(env.DB_us, take.place);
  return answer({
    place: place && { id: place.id, name: place.name, state: place.stateName ?? "" },
    say: place && sentence(place),
    take: { ...take, held_until: stamp(found.got.at + held), token: loop },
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
