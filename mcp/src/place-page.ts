import { copyDay, dayAt, termDay } from "../../site/src/country/seats.ts";
import { gunzipSync } from "node:zlib";
import { Buffer } from "node:buffer";
import { bucket } from "./buckets.ts";
import { resolve } from "./lookup.ts";
import { publicBase } from "./config.ts";
import { pages } from "./routes.ts";
import { cardFor } from "./cards.ts";
import { withoutLost, type Databases, type Lost } from "./data.ts";
import { machineCard } from "./machine.ts";
import { fill } from "./template.ts";
import { view, type Near } from "../../site/src/country/view.ts";
import { slots, nameOnly } from "../../site/src/country/slots.ts";

declare const __PLACE_NAMES__: string[];
declare const __BUILD__: string;
declare const __INDEX_PAGES__: Record<string, string>;

const escape = (s: string) =>
  s.replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;").replaceAll('"', "&quot;");
function anchor(p: { id: string; name: string }) {
  return '<a href="/' + escape(p.id) + '">' + escape(p.name) + "</a>";
}

async function pageSlots(env: Databases, url: URL, id: string, sure: boolean) {
  const { DB_us: db, ASSETS: assets } = env;
  const state = id.split("/")[0];
  const response = await assets.fetch(new URL("/near/" + state + ".json", url));
  const near = response.ok
    ? await response.json<Near>()
    : ({
        map: { width: 0, height: 0, cone: [0, 0, 0, 0, 1, 0, 0] },
        places: {},
        homes: {},
        said: {},
      } as Near);
  // With the way to search for the website from the start, as site/src/scripts/place.ts puts it there later.
  const found = await cardFor(assets, id);
  const card = sure ? await withoutLost(env, found) : found;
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
    found.website && !card.website ? { ...card, website_lost: true } : card,
  );
  return v && slots(v, near);
}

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
// A browser asks again after five minutes. Our own copy lasts a day, or until the next publish.
const day = "public, max-age=300, s-maxage=86400";
/** Nobody could say which websites are lost. The page names the one in our list, as it did before, and the script takes it away when it is a
    stranger's. Kept for a day it would stand there long after the answer is back, and kept not at all every visit would draw it again. */
const minutes = "public, max-age=300, s-maxage=300";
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

/** A page that was finished before a term of office ended or a meeting was held still says what it said that day. Each such line stands
    in an element that knows what comes after it, and from which day: `data-from` by the clock of Congress, `data-here` by the clock of
    the place. */
function turned(page: Response, path: string) {
  const here = dayAt(path.slice(1));
  if (!page.ok || !/\bhtml\b/.test(page.headers.get("content-type") ?? "")) return page;
  const now = new HTMLRewriter()
    .on("[data-then]", {
      element(e) {
        const from = e.getAttribute("data-from");
        if (from ? termDay() >= from : here >= e.getAttribute("data-here")!)
          e.setInnerContent(e.getAttribute("data-then")!);
      },
    })
    .transform(page);
  const response = new Response(now.body, now);
  for (const name of ["ETag", "Last-Modified"]) response.headers.delete(name);
  return response;
}
/** The browser's own copy may be from before that day too, so it isn't asked for. */
async function finished(assets: Fetcher, request: Request, machine: boolean) {
  if (machine) return assets.fetch(request);
  const headers = new Headers(request.headers);
  for (const name of ["If-None-Match", "If-Modified-Since"]) headers.delete(name);
  return turned(await assets.fetch(new Request(request, { headers })), new URL(request.url).pathname);
}

/** On a copy: the places whose websites had to be theirs when it was drawn, and were. The place itself, its county and its state. */
const THEIRS = "X-Websites";
/** A copy lasts a day, and a website can be lost today. The list is kept for a minute, so asking it costs nothing. */
async function stillRight(env: Databases, copy: Response) {
  const ids = copy.headers.get(THEIRS)?.split(",").filter(Boolean) ?? [];
  const lost = ids.length ? await available(env.lost(), 1000) : undefined;
  return !lost || !!lost.unknown || !(await Promise.all(ids.map((id) => lost.has(id)))).some(Boolean);
}

export async function site(request: Request, env: Databases, ctx: ExecutionContext) {
  const { ASSETS: assets, DB_us: db } = env;
  const url = new URL(request.url);
  if (
    (request.method === "GET" || request.method === "HEAD") &&
    Object.hasOwn(__INDEX_PAGES__, url.pathname)
  ) {
    const page = new Response(
      request.method === "GET" ? gunzipSync(Buffer.from(__INDEX_PAGES__[url.pathname], "base64")) : null,
      { headers: { "Content-Type": "text/html; charset=utf-8" } },
    );
    return turned(page, url.pathname);
  }
  const machine = url.pathname.endsWith(".json");
  const path = machine ? url.pathname.slice(0, -5) : url.pathname;
  if (request.method !== "GET" || !/^\/(?:[a-z]{2}|tribes)(?:\/[a-z0-9-]+){0,2}\/?$/.test(path))
    return assets.fetch(request);
  const id = path.slice(1).replace(/\/$/, "");
  // A page names the style files it was built with, and a publish replaces those files. By day, because a term of office ends on one.
  const key = new Request(new URL("/_kept/" + copyDay(id) + "/" + __BUILD__ + "/" + id + (machine ? ".json" : ""), url.origin));
  const cached = await caches.default.match(key);
  if (cached && (await stillRight(env, cached))) return cached;
  const original = await finished(assets, request, machine);
  if (original.status !== 404 && (!machine || !original.ok)) return original;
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
  // A page doesn't wait long for it. Whoever comes in the next minute finds the answer.
  const asked = env.lost();
  ctx.waitUntil(asked.catch(() => {}));
  const lost: Lost = (await available(asked, 1000)) ?? { has: () => true, unknown: true };
  const theirs = new Set<string>();
  const noted: Lost = {
    ...lost,
    has: async (place, website) => {
      const gone = await lost.has(place, website);
      if (!gone) theirs.add(place);
      return gone;
    },
  };
  const now = { ...env, lost: async () => noted };
  const keep = lost.unknown ? minutes : day;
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
    response = json({ ...comparison, ...card }, 200, keep);
  } else {
    const template = await assets.fetch(new URL("/_place", url));
    if (!template.ok) return original;
    const content = await available(pageSlots(now, url, id, !lost.unknown));
    response = render(template, id, registry[id], keep, content);
  }
  if (theirs.size) {
    response = new Response(response.body, response);
    response.headers.set(THEIRS, [...theirs].join());
  }
  if (response.ok) ctx.waitUntil(caches.default.put(key, response.clone()));
  return response;
}
