/* GET /people/<github-name>: the profile photo of somebody who added or read a record, so that a visitor's browser
   never talks to GitHub. It answers only for the names it is given, so nobody can fetch other pictures through us. */

/** GitHub's own rule for a name. */
const NAME = /^[a-z0-9](?:[a-z0-9]|-(?=[a-z0-9])){0,38}$/i;
const TYPES = new Set(["image/png", "image/jpeg", "image/gif", "image/webp"]);
const LARGEST = 200_000;
const day = 86_400;
const safe = {
  "X-Content-Type-Options": "nosniff",
  "Content-Security-Policy": "default-src 'none'",
  "Cross-Origin-Resource-Policy": "same-origin",
};
const none = (seconds: number) =>
  new Response(null, { status: 404, headers: { ...safe, "Cache-Control": `public, max-age=${seconds}` } });

type Get = (url: string, init: RequestInit) => Promise<Response>;

/** The photo, or nothing when GitHub sends anything we didn't expect. */
async function photo(name: string, get: Get) {
  const ask = {
    redirect: "manual",
    headers: { "User-Agent": "civic-data-client/1.0" },
    signal: AbortSignal.timeout(4000),
  } as const;
  const first = await get(`https://github.com/${name}.png?size=96`, ask);
  const next = first.headers.get("location");
  if (first.status < 300 || first.status > 399 || !next) return;
  const to = new URL(next, "https://github.com");
  if (to.protocol !== "https:" || to.host !== "avatars.githubusercontent.com") return;
  const found = await get(to.href, ask);
  const type = found.headers.get("content-type")?.split(";")[0].trim().toLowerCase() ?? "";
  if (found.status !== 200 || !found.body || !TYPES.has(type)) return;
  if (Number(found.headers.get("content-length") ?? 0) > LARGEST) return;
  const parts: Uint8Array[] = [];
  let size = 0;
  for await (const part of found.body as unknown as AsyncIterable<Uint8Array>) {
    size += part.length;
    if (size > LARGEST) return;
    parts.push(part);
  }
  const body = new Uint8Array(size);
  let at = 0;
  for (const part of parts) {
    body.set(part, at);
    at += part.length;
  }
  return { type, body };
}

export async function person(
  asked: string,
  method: string,
  known: () => Promise<string[]>,
  ctx: Pick<ExecutionContext, "waitUntil">,
  get: Get = (url, init) => fetch(url, init),
): Promise<Response> {
  if (method !== "GET" && method !== "HEAD")
    return new Response(null, { status: 405, headers: { ...safe, Allow: "GET, HEAD" } });
  if (!NAME.test(asked)) return none(day);
  const name = asked.toLowerCase();
  const key = new Request("https://civic.sh/_kept/people/" + name);
  const before = await caches.default.match(key);
  if (before) return before;
  if (!(await known()).some((n) => n.toLowerCase() === name)) return none(60);
  const found = await photo(name, get).catch(() => undefined);
  const answer = found
    ? new Response(found.body, {
        headers: { ...safe, "Content-Type": found.type, "Cache-Control": `public, max-age=${day}` },
      })
    : none(3600);
  ctx.waitUntil(caches.default.put(key, answer.clone()));
  return answer;
}
