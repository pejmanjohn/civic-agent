import type { Topic } from "./asks.ts";
import type { Databases } from "./data";
import { pages } from "./routes.ts";
import { published } from "./wanted.ts";

/* The written answers that go with a subject, as the longer read. People checked every one of them. */

let washington: Promise<Map<string, string>> | undefined;
const titles = (env: Databases) =>
  (washington ??= env.DB_wa
    ? env.DB_wa.prepare("SELECT slug,summary FROM answers")
        .all<{ slug: string; summary: string }>()
        .then(
          (r) =>
            new Map(r.results.map((a) => [a.slug, (JSON.parse(a.summary) as { question: string }).question])),
        )
        .catch(() => {
          washington = undefined;
          return new Map<string, string>();
        })
    : Promise.resolve(new Map()));

export async function reads(env: Databases, topic: Topic, place: string) {
  const state = place.split("/")[0];
  const wa = state === "wa" && topic.read?.wa;
  if (wa) {
    const question = (await titles(env)).get(wa);
    if (question) return { id: "answer:" + wa, question, page: pages.answer(wa) };
  }
  if (!topic.read?.us) return;
  const all = await published<{ slug: string; question: string }[]>(env.ASSETS, "/national/index.json", []);
  const found = all.find((a) => a.slug === "us/" + topic.read!.us);
  return (
    found && { id: "answer:" + found.slug, question: found.question, page: pages.answer(topic.read.us, "us") }
  );
}
