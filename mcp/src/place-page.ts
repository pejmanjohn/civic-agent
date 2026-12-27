import { copyDay, dayAt, termDay } from "../../site/src/country/seats.ts";
import { gunzipSync } from "node:zlib";
import { Buffer } from "node:buffer";
import { bucket } from "./buckets.ts";
import { resolve } from "./lookup.ts";
import { publicBase } from "./config.ts";
import { pages } from "./routes.ts";
import { cardFor } from "./cards.ts";
import type { Databases, Lost } from "./data.ts";
import { machineCard } from "./machine.ts";
import { fill } from "./template.ts";
import { view, type Near } from "../../site/src/country/view.ts";
import { asBuilt, onDay, sitesIn, withoutSites, type Known, type Site } from "../../site/src/country/gate.ts";
import { hasHome, linesOf } from "../../site/src/country/home.ts";
import { here, slots, nameOnly, trail } from "../../site/src/country/slots.ts";
import { townSlots } from "../../site/src/country/town.ts";
import type { Card } from "../../site/src/country/types.ts";
import { called } from "../../site/src/country/words.ts";

declare const __PLACE_NAMES__: string[];
declare const __BUILD__: string;
declare const __INDEX_PAGES__: Record<string, string>;

const escape = (s: string) =>
  s.replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;").replaceAll('"', "&quot;");
function anchor(p: { id: string; name: string }) {
  return '<a href="/' + escape(p.id) + '">' + escape(p.name) + "</a>";
}

async function pageSlots(env: Databases, url: URL, id: string, sites: Websites, days: Clocks) {
  const { DB_us: db, ASSETS: assets } = env;
  const file = async <T>(path: string) => {
    const response = await assets.fetch(new URL(path, url));
    return response.ok ? response.json<T>() : undefined;
  };
  // Every answer about a town is worked out before the site is built, so its page asks the database nothing. A county also
  // lists everybody in it. The files are ours and near. When one isn't there at once, or is damaged, the tables still have
  // time to give a plainer page, as they do for every other place. That one is kept for a minute only: each of these places has its lines, and all but the
  // tribes have numbers to explore, so something was missing for a moment. It happened to Hereford, Texas, three seconds after a publish.
  const [card, answers] = await Promise.all([cardFor(assets, id), available(linesOf(id, file), 600)]);
  if (hasHome(card.kind) && !(answers && (answers.numbers || card.kind === "tribe"))) sites.unsure = true;
  const lines = answers && hasHome(card.kind) ? answers : undefined;
  // A county that runs the schools is on the page with a website of its own.
  const county = lines?.schools?.web && lines.own.s ? [{ id: lines.own.s, website: lines.schools.web }] : [];
  const mine = [...(card.website ? [{ id, website: card.website }] : []), ...county];
  if (lines && card.kind !== "county") {
    const drawn = whole(() => town(card, lines, days.here));
    if (drawn) return leave(drawn, mine, sites, days);
  }
  const near = (await file<Near>("/near/" + id.split("/")[0] + ".json")) ?? {
    map: { width: 0, height: 0, cone: [0, 0, 0, 0, 1, 0, 0] },
    places: {},
    homes: {},
    said: {},
  } as Near;
  const v = await view(
    {
      all: (sql, ...args) =>
        db
          .prepare(sql)
          .bind(...args)
          .all()
          .then((r) => r.results as never),
    },
    id,
    near,
    card,
  );
  const parts = (lines && whole(() => town(card, lines, days.here, here(v)))) || (v && slots(v, near));
  return parts && leave(parts, mine, sites, days);
}
/** The tables can be older than the day, too, so a drawn page goes through the same as a built one. */
async function leave<T extends object>(parts: T, mine: Site[], sites: Websites, { here, term }: Clocks) {
  const all = Object.entries(parts).map(async ([k, v]) => [k, typeof v === "string" ? await sites.leave(onDay(v, here, term), mine) : v]);
  return Object.fromEntries(await Promise.all(all)) as T;
}
/** What a hole in a line breaks costs the street and never the page. */
function whole<T>(draw: () => T): T | undefined {
  try {
    return draw();
  } catch {
    return;
  }
}
type Lines = NonNullable<Awaited<ReturnType<typeof linesOf>>>;
const town = (card: Card, lines: Lines, today: string, inside = "") => {
  const named = { ...card, name: called(card.name) };
  return {
    ...nameOnly(card.id, card.name, lines.own.state),
    ...townSlots({ ...lines, card: named, today, inside }),
    trail: trail(named, lines.own.state),
  };
};

function render(template: Response, id: string, name: string, keep: string, content?: ReturnType<typeof slots>) {
  const [state] = id.split("/");
  return fill(template, content ?? nameOnly(id, name, names(state)[state] ?? ""), {
    url: pages.government(id),
    picture: publicBase + "/card/" + id + ".png",
    status: content ? 200 : 503,
    cache: content ? keep : "no-store",
  });
}

function names(id: string): Record<string, string> {
  return JSON.parse(gunzipSync(Buffer.from(__PLACE_NAMES__[bucket(id)], "base64")).toString());
}
/** The one address of a page about a place, when somebody asks for it by the name of its file or with a slash at the end. Cloudflare's own redirect does
    the same online, and a file that went out by its own name would go past everything below. A folder has an index.html, and Index is
    also a town and a school district. */
export function plainPath(path: string): string | undefined {
  if (!/^\/(?:[a-z]{2}|tribes)(?:\/[a-z0-9-]+)*(?:\/|\.html)+$/.test(path)) return;
  const file = path.replace(/(?:\/|\.html)+$/, "");
  const folder = /\.html/.test(path) && file.endsWith("/index") && !Object.hasOwn(names(file.slice(1)), file.slice(1));
  return folder ? file.slice(0, -"/index".length) : file;
}

// A browser asks again after five minutes. Our own copy lasts a day, or until the next publish.
const day = "public, max-age=300, s-maxage=86400";
/** Something was missing for a moment: nobody could say if its website is lost, so the page leaves it out, or the file it is drawn from wasn't there. Kept for
    a day it would stay so long after that is over, and kept not at all every visit would draw it again. */
const minute = "public, max-age=60, s-maxage=60";
function json(data: unknown, status = 200, keep = day) {
  return Response.json(data, {
    status,
    headers: { "Access-Control-Allow-Origin": "*", "Cache-Control": status === 200 ? keep : "no-store" },
  });
}

async function available<T>(operation: Promise<T>, most = 1800) {
  let timer: number | undefined;
  const timeout = new Promise<undefined>((accept) => {
    timer = setTimeout(accept, most);
  });
  return Promise.race([operation, timeout])
    .catch(() => undefined)
    .finally(() => clearTimeout(timer));
}

/** On a copy: the places whose websites were checked when it was made, and were theirs. The place itself, its county and its state. */
const THEIRS = "X-Websites";
/** Who can say if a website is still a place's own. It is asked once for each request, and has one second for everything that somebody wants to know. */
function websites(env: Databases, ctx: ExecutionContext) {
  const until = Date.now() + 1000;
  // Whoever comes in the next minute finds an answer that was late.
  const asked = Promise.resolve().then(() => {
    const list = env.lost();
    ctx.waitUntil(list.catch(() => {}));
    return list;
  });
  // A page without any website asks nothing, and then nobody else hears that the list broke.
  asked.catch(() => {});
  const theirs = new Set<string>();
  const w = {
    theirs,
    /** Something was asked that nobody could say in time. */
    unsure: false,
    async known(id: string, website?: string): Promise<Known> {
      const said = asked.then(async (lost) => (lost.unknown ? undefined : !!(await lost.has(id, website))));
      const lost = await available(said, Math.max(1, until - Date.now()));
      if (lost === undefined) w.unsure = true;
      if (lost === false) theirs.add(id);
      return lost;
    },
    /** For code that only wants to know if it may name one. What nobody can say isn't named. */
    lost: async (): Promise<Lost> => ({ has: async (id, website) => (await w.known(id, website)) !== false }),
    /** The parts of a page, or a whole one, by the rule in gate.ts. */
    async leave(html: string, sites: Site[]) {
      return withoutSites(html, await Promise.all(sites.map(async (s) => ({ ...s, lost: await w.known(s.id, s.website) }))));
    },
  };
  return w;
}
type Websites = ReturnType<typeof websites>;
/** A copy lasts a day, and a website can be lost today. While nobody can say, a copy that was checked stays. */
async function stillRight(copy: Response, sites: Websites) {
  const ids = copy.headers.get(THEIRS)?.split(",").filter(Boolean) ?? [];
  return !(await Promise.all(ids.map((id) => sites.known(id)))).includes(true);
}

/** The two clocks that a page goes by: the day where the place is, and the day of Congress, which begins at noon in Washington. */
const clocks = (id: string, now?: number) => ({ here: dayAt(id, now), term: termDay(now) });
type Clocks = ReturnType<typeof clocks>;

/** A page that the site's build made, as it is right now: with the line that holds today where a day has ended or a term is over, and without a
    website that isn't known to be theirs. A browser asks for it again each time, so nothing is kept. */
async function built(request: Request, page: Response, id: string, sites: Websites, days = clocks(id)) {
  if (!page.ok || !/\bhtml\b/.test(page.headers.get("content-type") ?? "")) return page;
  const file = await page.text();
  const html = await sites.leave(onDay(file, days.here, days.term), sitesIn(file, id));
  const headers = new Headers(page.headers);
  const mark = headers.get("etag")?.replace(/^W\/|"/g, "");
  for (const old of ["etag", "last-modified", "content-length", "content-encoding"]) headers.delete(old);
  // A browser that has this page already gets no second copy of it. One that says something else than its file has no mark, because the
  // browser's copy can be from before.
  const tag = mark && html === asBuilt(file) ? `W/"${__BUILD__}.${mark}"` : "";
  if (tag) headers.set("ETag", tag);
  const theirs = request.headers.get("If-None-Match")?.split(",").map((t) => t.trim());
  if (tag && theirs?.includes(tag)) return new Response(null, { status: 304, headers });
  return new Response(request.method === "HEAD" ? null : html, { status: page.status, headers });
}
/** An asset answers "you have it already" for its file, and a page isn't only its file. */
function unconditional(request: Request) {
  const headers = new Headers(request.headers);
  for (const when of ["if-none-match", "if-modified-since", "range"]) headers.delete(when);
  return new Request(request, { headers });
}

export async function site(request: Request, env: Databases, ctx: ExecutionContext) {
  const { ASSETS: assets, DB_us: db } = env;
  const url = new URL(request.url);
  if (
    (request.method === "GET" || request.method === "HEAD") &&
    Object.hasOwn(__INDEX_PAGES__, url.pathname)
  ) {
    const page = gunzipSync(Buffer.from(__INDEX_PAGES__[url.pathname], "base64"));
    const response = new Response(page, { headers: { "Content-Type": "text/html; charset=utf-8" } });
    return built(request, response, url.pathname.slice(1), websites(env, ctx));
  }
  const machine = url.pathname.endsWith(".json");
  const path = machine ? url.pathname.slice(0, -5) : url.pathname;
  // A document of a school district lies one step deeper than any other, and leads to the same websites.
  if (request.method === "GET" && !machine && /^\/(?:[a-z]{2}|tribes)(?:\/[a-z0-9-]+){3,}$/.test(path))
    return built(request, await assets.fetch(unconditional(request)), path.slice(1), websites(env, ctx));
  if (request.method !== "GET" || !/^\/(?:[a-z]{2}|tribes)(?:\/[a-z0-9-]+){0,2}\/?$/.test(path))
    return assets.fetch(request);
  const id = path.slice(1).replace(/\/$/, "");
  // What is true at the start of the request goes for all of it, so that no copy has the words of one day under the name of another.
  const began = Date.now();
  const days = clocks(id, began);
  // A page names the style files it was built with, and a publish replaces those files. By day, because a rate or a term of office ends on one.
  const key = new Request(new URL("/_kept/" + copyDay(id, began) + "/" + __BUILD__ + "/" + id + (machine ? ".json" : ""), url.origin));
  const sites = websites(env, ctx);
  const cached = await caches.default.match(key);
  if (cached && (await stillRight(cached, sites))) return cached;
  const original = await assets.fetch(machine ? request : unconditional(request));
  if (original.status !== 404 && (!machine || !original.ok))
    return original.ok && !machine ? built(request, original, id, sites, days) : original;
  const registry = names(id);
  if (!Object.hasOwn(registry, id)) {
    if (original.ok) return original;
    const prefix = id.split("/").at(-1)!.replaceAll("-", " ");
    const matches =
      (await available(resolve(db, prefix.slice(0, Math.max(2, prefix.length - 2)), true))) ?? [];
    if (machine) return json({ error: "Unknown place.", suggestions: matches.slice(0, 4) }, 404);
    if (!matches.length) return original;
    const message = "<p>Did you mean " + matches.slice(0, 4).map(anchor).join(", ") + "?</p>";
    return new HTMLRewriter()
      .on("body", {
        element(e) {
          e.append(message, { html: true });
        },
      })
      .transform(original);
  }
  // What the old copy asked for says nothing about the new page.
  sites.theirs.clear();
  const now = { ...env, lost: sites.lost };
  let response: Response;
  if (machine) {
    // Washington's comparison picker already reads years from these URLs.
    const [card, comparison] = await Promise.all([
      available(machineCard(now, id)),
      original.ok ? original.json<Record<string, unknown>>() : undefined,
    ]);
    if (!card)
      return json(
        { ...comparison, id, name: registry[id], error: "Records are unavailable right now." },
        503,
      );
    response = json({ ...comparison, ...card }, 200, sites.unsure ? minute : day);
  } else {
    const template = await assets.fetch(new URL("/_place", url));
    if (!template.ok) return original;
    const content = await available(pageSlots(now, url, id, sites, days));
    response = render(template, id, registry[id], sites.unsure ? minute : day, content);
  }
  if (sites.theirs.size) {
    response = new Response(response.body, response);
    response.headers.set(THEIRS, [...sites.theirs].join());
  }
  if (response.ok) ctx.waitUntil(caches.default.put(key, response.clone()));
  return response;
}
