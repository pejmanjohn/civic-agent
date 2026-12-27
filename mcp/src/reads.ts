import type { Topic } from "./asks.ts";
import type { Databases } from "./data";
import { keeping } from "./kept.ts";
import { inNewWords } from "./new-words.ts";
import { pages } from "./routes.ts";
import { published } from "./wanted.ts";

/* The written answers that go with a subject, as the longer read. People checked every one of them. */

const lists = keeping<Map<string, string>>();
const titles = (env: Databases) =>
  lists("wa", async () => {
    const { results } = await env.DB_wa.prepare("SELECT slug,summary FROM answers").all<{
      slug: string;
      summary: string;
    }>();
    return new Map(results.map((a) => [a.slug, (JSON.parse(inNewWords(a.summary)) as { question: string }).question]));
  }).catch(() => new Map<string, string>());

export async function reads(env: Databases, topic: Topic, place: string) {
  const state = place.split("/")[0];
  const wa = state === "wa" && topic.read?.wa;
  if (wa && env.DB_wa) {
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
