import type { Databases } from "./data.ts";
import { file, minute } from "./live.ts";
import { aboutLists } from "./wanted.ts";

/** This many have to be there before we believe them. Until then an item says what our own test agents needed. */
const enough = 10;

/** How long each kind of file takes agents, in the middle: from when they began until their pull request was there. */
export const measured = (env: Databases, ctx: ExecutionContext) =>
  minute(ctx, "minutes", async (): Promise<Record<string, number>> => {
    const [said, { formats }] = await Promise.all([file(env, ctx), aboutLists(env.ASSETS)]);
    const came = [
      ...said.now.map((n) => [n.wanted ?? n.id, n.since]),
      ...said.new.map((n) => [n.wanted ?? n.id, (n.steps as { sent?: string } | undefined)?.sent ?? ""]),
    ].filter(([id, at]) => formats[id] && Date.parse(at));
    if (came.length < enough) return {};
    const { results } = await env.LIVE.prepare(
      "SELECT h.id,b.at FROM holds h JOIN begun b ON b.token=h.token WHERE h.id IN (SELECT value FROM json_each(?))",
    )
      .bind(JSON.stringify(came.map(([id]) => id)))
      .all<{ id: string; at: number }>();
    const took: Record<string, number[]> = {};
    for (const [id, at] of came)
      for (const r of results) {
        const minutes = (Date.parse(at) - r.at) / 60_000;
        // Somebody else began it before and gave up, or came back to it the next day.
        if (r.id === id && minutes > 0 && minutes < 90) (took[formats[id]] ??= []).push(minutes);
      }
    return Object.fromEntries(
      Object.entries(took)
        .filter(([, all]) => all.length >= enough)
        .map(([format, all]) => [
          format,
          Math.max(1, Math.round(all.sort((a, b) => a - b)[Math.floor(all.length / 2)])),
        ]),
    );
  }).catch((): Record<string, number> => ({}));
