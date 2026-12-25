import { gunzipSync } from "node:zlib";
import { Buffer } from "node:buffer";
import { bucket } from "./buckets.ts";
import { resolve } from "./lookup.ts";
import { pages } from "./routes.ts";
import { cardFor } from "./cards.ts";
import { machineCard } from "./machine.ts";
import { view, type Near } from "../../site/src/country/view";
import { slots, nameOnly } from "../../site/src/country/slots";

declare const __PLACE_NAMES__: string[];
declare const __BUILD__: string;
declare const __INDEX_PAGES__: Record<string, string>;

const escape = (s: string) =>
  s.replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;").replaceAll('"', "&quot;");
function anchor(p: { id: string; name: string }) {
  return '<a href="/' + escape(p.id) + '">' + escape(p.name) + "</a>";
}

async function pageSlots(db: D1Database, assets: Fetcher, url: URL, id: string) {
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
    await cardFor(assets, id),
  );
  return v && slots(v, near);
}

function render(template: Response, id: string, name: string, content?: ReturnType<typeof slots>) {
  const fields: Record<string, string> =
    content ?? nameOnly(id, name, names(id.split("/")[0])[id.split("/")[0]] ?? "");
  const { title, description } = fields,
    url = pages.government(id);
  const html = new HTMLRewriter()
    .on('body[class="night"]', {
      element(e) {
        if (!fields.ground) e.removeAttribute("class");
      },
    })
    .on("title", {
      element(e) {
        e.setInnerContent(title + " | civic.sh");
      },
    })
    .on('meta[name="robots"][content="noindex"]', {
      element(e) {
        e.replace('<link rel="canonical" href="' + escape(url) + '">', { html: true });
      },
    })
    .on('link[rel="canonical"]', {
      element(e) {
        e.setAttribute("href", url);
      },
    })
    .on("[data-place]", {
      element(e) {
        const field = e.getAttribute("data-place")!;
        if (field === "squares-section" && !fields.squares) e.remove();
        if (!Object.hasOwn(fields, field)) return;
        if (!fields[field]) e.remove();
        else e.setInnerContent(fields[field], { html: true });
      },
    });
  for (const [selector, value] of [
    ['meta[property="og:title"],meta[name="twitter:title"]', title],
    [
      'meta[property="og:description"],meta[name="description"],meta[name="twitter:description"]',
      description,
    ],
    ['meta[property="og:url"]', url],
    ['meta[property="og:image"]', new URL("/card/" + id + ".png", url).href],
    ['meta[property="og:image:alt"]', description],
  ])
    html.on(selector, {
      element(e) {
        e.setAttribute("content", value);
      },
    });
  const headers = new Headers(template.headers);
  for (const key of ["etag", "last-modified", "content-length", "content-encoding"]) headers.delete(key);
  headers.set("Cache-Control", content ? day : "no-store");
  return html.transform(new Response(template.body, { headers, status: content ? 200 : 503 }));
}

function names(id: string): Record<string, string> {
  return JSON.parse(gunzipSync(Buffer.from(__PLACE_NAMES__[bucket(id)], "base64")).toString());
}
// A browser asks again after five minutes. Our own copy lasts a day, or until the next publish.
const day = "public, max-age=300, s-maxage=86400";
function json(data: unknown, status = 200) {
  return Response.json(data, {
    status,
    headers: { "Access-Control-Allow-Origin": "*", "Cache-Control": status === 200 ? day : "no-store" },
  });
}

async function available<T>(operation: Promise<T>) {
  let timer: number | undefined;
  const timeout = new Promise<undefined>((accept) => {
    timer = setTimeout(accept, 1800);
  });
  return Promise.race([operation, timeout])
    .catch(() => undefined)
    .finally(() => clearTimeout(timer));
}

export async function site(request: Request, assets: Fetcher, db: D1Database, ctx: ExecutionContext) {
  const url = new URL(request.url);
  if (
    (request.method === "GET" || request.method === "HEAD") &&
    Object.hasOwn(__INDEX_PAGES__, url.pathname)
  ) {
    const page = gunzipSync(Buffer.from(__INDEX_PAGES__[url.pathname], "base64"));
    return new Response(request.method === "GET" ? page : null, {
      headers: { "Content-Type": "text/html; charset=utf-8" },
    });
  }
  const machine = url.pathname.endsWith(".json");
  const path = machine ? url.pathname.slice(0, -5) : url.pathname;
  if (request.method !== "GET" || !/^\/(?:[a-z]{2}|tribes)(?:\/[a-z0-9-]+){0,2}\/?$/.test(path))
    return assets.fetch(request);
  const id = path.slice(1).replace(/\/$/, "");
  // A page names the style files it was built with, and a publish replaces those files.
  const key = new Request(new URL("/_kept/" + __BUILD__ + "/" + id + (machine ? ".json" : ""), url.origin));
  const cached = await caches.default.match(key);
  if (cached) return cached;
  const original = await assets.fetch(request);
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
  let response: Response;
  if (machine) {
    // Washington's comparison picker already reads years from these URLs.
    const [card, comparison] = await Promise.all([
      available(machineCard(db, assets, id)),
      original.ok ? original.json<Record<string, unknown>>() : undefined,
    ]);
    if (!card)
      return json(
        { ...comparison, id, name: registry[id], error: "Records are unavailable right now." },
        503,
      );
    response = json({ ...comparison, ...card });
  } else {
    const template = await assets.fetch(new URL("/_place", url));
    if (!template.ok) return original;
    const content = await available(pageSlots(db, assets, url, id));
    response = render(template, id, registry[id], content);
  }
  if (response.ok) ctx.waitUntil(caches.default.put(key, response.clone()));
  return response;
}
