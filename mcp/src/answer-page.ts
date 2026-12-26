/* An answer at its own address, in three forms: the page at /ok/tulsa/ask/crime, the same as JSON with .json at the end,
   and what its link looks like in a message at /card/ok/tulsa/ask/crime.png. All three are made from answerAt(), and an
   address is only a place and a subject, so nobody can put words of their own on a page or in a picture. */
import { copyDay } from "../../site/src/country/seats.ts";
import { deflateSync } from "node:zlib";
import { answerAt, isAnswer, reply } from "./answer.ts";
import { publicBase } from "./config.ts";
import type { Databases } from "./data.ts";
import { fill } from "./template.ts";
import { trouble } from "./trouble.ts";
import { slipped } from "./steady.ts";
import { answerSlots, type Answer } from "../../site/src/country/answer";
import { answerPicture } from "../../site/src/country/answerpic";

declare const __BUILD__: string;

type Form = "page" | "json" | "picture";
/** Which answer an address is for and in which form, or nothing when it isn't the address of an answer. */
export function formOf(pathname: string): { path: string; form: Form } | undefined {
  const [, card, path, end] = /^(\/card)?(\/.+?)(\.json|\.png|\/)?$/.exec(pathname) ?? [];
  if (!path || !isAnswer(path) || !!card !== (end === ".png")) return;
  return { path, form: card ? "picture" : end === ".json" ? "json" : "page" };
}

const day = "public, max-age=300, s-maxage=86400";
/** Which meeting is next changes with the day, so a council's answer is kept for an hour. */
const lasts = (a: Answer) =>
  a.council || a.link?.endsWith("/ask/minutes") ? "public, max-age=300, s-maxage=3600" : day;
const open = { "Access-Control-Allow-Origin": "*" };

/** What the page says when there is no answer to put on it right now. */
const notNow = {
  429: { question: "That was a lot of questions.", say: "Try again in a minute." },
  503: { question: "That didn’t load.", say: "Try again in a minute." },
};

async function page(assets: Fetcher, path: string, a: Answer, status = 200, keeps = lasts(a)) {
  // The asset binding only uses the path. Vite also checks that the host is local.
  const template = await assets.fetch("http://localhost/_answer");
  if (!template.ok) throw new Error("The template of an answer is missing.");
  const filled = fill(template, answerSlots(a), {
    url: publicBase + (a.link ?? path),
    picture: publicBase + (a.picture ?? "/card" + path + ".png"),
    status,
    cache: status === 200 ? keeps : "no-store",
    // Somebody who follows a link should see who has it. Nobody who searches the web needs 90,000 such pages.
    hidden: a.kind === "missing" || status !== 200,
  });
  if (status === 429) filled.headers.set("Retry-After", "60");
  return filled;
}

/** The owner can hide a council's title at once, and a picture can't be searched for it. So no picture has one. */
const untitled = (a: Answer): Answer =>
  a.council?.as === "vote" && a.place ? { ...a, question: `How did the council of ${a.place.name} vote?` } : a;
const picture = (a: Answer, keeps = lasts(a)) =>
  new Response(answerPicture(untitled(a), (data) => deflateSync(data, { level: 6 })) as BufferSource, {
    headers: {
      "Content-Type": "image/png",
      "X-Content-Type-Options": "nosniff",
      "Cache-Control": keeps === day ? "public, max-age=3600, s-maxage=86400" : keeps,
    },
  });

const json = (path: string, a: Answer) =>
  reply(a, 200, lasts(a), { ...open, Link: `<${publicBase + (a.link ?? path)}>; rel="canonical"` });

export async function addressed(
  request: Request,
  env: Databases,
  ctx: ExecutionContext,
  { path, form }: { path: string; form: Form },
  /** Whether this visitor may ask for one more answer, and for one that reads many places. A kept copy costs neither. */
  { allowed, analysis }: { allowed: () => Promise<boolean>; analysis: () => Promise<boolean> },
) {
  const send = (response: Response) => (request.method === "HEAD" ? new Response(null, response) : response);
  // Without what follows a question mark, or anybody could have the same page made again and again. By day, because a term of
  // office ends on one, and so does a year of a tax. The day is the one on which the request came, or an answer worked out before
  // midnight would be kept as the new day's.
  const from = copyDay(path.slice(1));
  const key = (as: string) =>
    new Request(new URL("/_kept/" + from + "/" + __BUILD__ + "/" + as + path, new URL(request.url).origin));
  const keep = (as: string, response: Response) => {
    ctx.waitUntil(caches.default.put(key(as), response.clone()));
    return response;
  };
  const had = await caches.default.match(key(form));
  if (had) return send(had);
  const no = async (status: 404 | 429 | 503) => {
    if (form === "picture")
      return send(new Response(null, { status, headers: { "Cache-Control": "no-store" } }));
    if (form === "json")
      return status === 404
        ? reply({ error: "No such answer." }, 404, "no-store", open)
        : reply({ error: notNow[status].question + " " + notNow[status].say }, status, "no-store", {
            ...open,
            "Retry-After": "60",
          });
    if (status === 404) return env.ASSETS.fetch(request);
    return send(await page(env.ASSETS, path, { kind: "choose", ...notNow[status], more: [] }, status));
  };
  try {
    // The page, its picture and the JSON hold the same answer, so it is worked out once.
    const before = form === "json" ? undefined : await caches.default.match(key("json"));
    let a = before && (await before.json<Answer>());
    if (!a) {
      const found = (await allowed()) ? await answerAt(env, path, analysis) : "busy";
      if (!found) return await no(404);
      if (found === "busy") return await no(429);
      const slip = slipped();
      if (slip && found.kind !== "answer") return await no(slip === "busy" ? 429 : 503);
      a = found;
      // A copy is kept for a day, and this one lacks something that was only out of reach for a moment.
      if (slip)
        return send(
          form === "json"
            ? reply(a, 200, "no-store", open)
            : form === "page"
              ? await page(env.ASSETS, path, a, 200, "no-store")
              : picture(a, "no-store"),
        );
      const made = keep("json", json(path, a));
      if (form === "json") return send(made);
    }
    return send(keep(form, form === "page" ? await page(env.ASSETS, path, a) : picture(a)));
  } catch (error) {
    ctx.waitUntil(trouble(env.LIVE, "answer", error, path));
    return no(503);
  }
}
