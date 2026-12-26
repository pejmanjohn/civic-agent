/* GET /card/<id>.png: what the link to a place looks like in a message. The site decides what is on it and draws it,
   in about 10 ms, so that 90,000 places can each have their own without 90,000 files. */
import { copyDay } from "../../site/src/country/seats.ts";
import { deflateSync } from "node:zlib";
import { cardFor } from "./cards.ts";
import { NOWHERE, view } from "../../site/src/country/view";
import { pictured } from "../../site/src/country/slots";
import { sharePicture } from "../../site/src/country/sharepic";

declare const __BUILD__: string;

const PATH = /^\/card\/((?:[a-z]{2}|tribes)(?:\/[a-z0-9-]+){1,2})\.png$/;

export async function shareCard(request: Request, assets: Fetcher, db: D1Database, ctx: ExecutionContext) {
  const url = new URL(request.url);
  const id = PATH.exec(url.pathname)?.[1];
  if (!id || (request.method !== "GET" && request.method !== "HEAD"))
    return new Response(null, { status: 404 });
  // Without what follows a question mark, or anybody could have the same picture drawn again and again. A new version may say
  // something else, and so may a new day.
  const key = new Request(`${url.origin}/_kept/${copyDay(id)}/${__BUILD__}${url.pathname}`);
  const before = await caches.default.match(key);
  if (before) return before;
  const known = await db.prepare("SELECT 1 FROM places WHERE id=? AND active=1").bind(id).first();
  if (!known)
    return new Response(null, { status: 404, headers: { "Cache-Control": "public, max-age=3600" } });
  const sql = {
    all: (text: string, ...values: (string | number)[]) =>
      db
        .prepare(text)
        .bind(...values)
        .all()
        .then((r) => r.results as never),
  };
  const picture = sharePicture(pictured(await view(sql, id, NOWHERE, await cardFor(assets, id))), (data) =>
    deflateSync(data, { level: 6 }),
  );
  const answer = new Response(picture as BufferSource, {
    headers: {
      "Content-Type": "image/png",
      "X-Content-Type-Options": "nosniff",
      "Cache-Control": "public, max-age=3600, s-maxage=86400",
    },
  });
  ctx.waitUntil(caches.default.put(key, answer.clone()));
  return answer;
}
