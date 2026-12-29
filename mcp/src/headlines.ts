/** Read the same lines as the town page, including the district that teaches there. A record
 * can answer one question even when none of its prices is a total for the whole town. */
import { GAPS, hasLine, homeFile, homeIn, picksOf, questions, type HomeFile } from "../../site/src/country/home.ts";
import type { Answer } from "../../site/src/country/answer.ts";
import { called } from "../../site/src/country/words.ts";
import { publicBase } from "./config.ts";
import type { Databases } from "./data.ts";
import { locate, names, normalize } from "./lookup.ts";

async function read(env: Databases, id: string) {
  const file = await env.ASSETS.fetch("http://localhost" + homeFile(id));
  if (file.ok) return homeIn(await file.json<HomeFile>(), id);
}

async function lines(env: Databases, id: string, record?: string) {
  if (!id.includes("/")) return [];
  const own = await read(env, id).catch(() => undefined);
  if (!own) return [];
  const taught = !record || GAPS.some((g) => g.record === record && g.room === "schools");
  const schools = taught && own.s ? await read(env, own.s).catch(() => undefined) : undefined;
  return picksOf(own, schools).filter(hasLine).flatMap((p) => {
    const g = GAPS.find((g) => g.id === p.gap);
    if (!g || (record && g.record !== record)) return [];
    return [{ ...p, record: g.record, state: own.state }];
  });
}

export async function headlines(env: Databases, id: string, record?: string) {
  return (await lines(env, id, record)).map(({ question, answer, href, record }) => ({
    question, answer, record, link: publicBase + href,
  }));
}

type Line = Awaited<ReturnType<typeof lines>>[number];
function answer(line: Line, place: { id: string; name: string }) {
  const { question, answer, href, publisher, state } = line;
  const page = publicBase + href;
  return {
    kind: "answer", question, say: answer, more: [], link: href,
    place: { id: place.id, name: called(place.name), state, link: "/" + place.id },
    source: { name: publisher || called(place.name), url: page, page },
  } satisfies Answer;
}

export async function atHeadline(env: Databases, id: string, name: string) {
  const g = GAPS.find((g) => g.id === name || questions(g).includes(name));
  if (!g) return;
  const line = (await lines(env, id, g.record)).find((p) => p.gap === g.id);
  if (!line) return;
  const place = await env.DB_us.prepare("SELECT id,name FROM places WHERE id=? AND active=1").bind(id).first<{ id: string; name: string }>();
  if (place) return answer(line, place);
}

// A shared word ("water") doesn't tell a price from a health violation. Match the whole
// question or button and require every other word to belong to the place.
const kinds = ["city", "town", "county", "school district", "tribe", "village", "borough", "township", "parish", "municipality", "plantation"];
const wording = GAPS.flatMap((g) =>
  [...new Set([g.pick, ...kinds.map(g.q)].filter((s): s is string => !!s).map(normalize))]
    .map((words) => ({ words, gap: g.id, record: g.record })),
);
export async function askedHeadline(env: Databases, text: string, here?: string) {
  const q = normalize(text);
  const address = /\b(?:[a-z]{2}|tribes)(?:\/[a-z0-9-]+){1,2}\b/i.exec(text)?.[0].toLowerCase();
  for (const { words, gap, record } of wording) {
    const where = q === words ? here
      : q.startsWith(words + " ") ? q.slice(words.length + 1).replace(/^(?:in|for|of) /, "")
      : q.endsWith(" " + words) ? q.slice(0, -words.length - 1) : "";
    if (!where) continue;
    const target = address && normalize(address) === where ? address : where;
    const found = await locate(env.DB_us, target, true);
    const [place] = found.places;
    if (!place || found.missing || found.several || found.loose || (found.places.length > 1 && !found.sure && !found.by)) continue;
    const line = (await lines(env, place.id, record)).find((p) => p.gap === gap);
    if (!line) continue;
    const town = names(place.id, place.name, place.kind);
    const states = ["", " " + place.id.split("/")[0], " " + normalize(line.state)];
    if (target === place.id || states.some((s) => where.endsWith(s) && town.has(where.slice(0, where.length - s.length))))
      return answer(line, place);
  }
}
