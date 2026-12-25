import { today } from "./live.ts";

/** Counts an error that isn't the caller's: the day, the tool and what broke, never the question. Every word the caller
    sent is taken out of the message first, because a database can repeat what it was given. */
export async function trouble(db: D1Database, tool: string, error: unknown, input: unknown) {
  let said = (error instanceof Error ? error.message : String(error))
    .slice(0, 300)
    .replace(/(['"`“]).*?\1/g, "…");
  for (const word of new Set(JSON.stringify(input ?? "").match(/[\p{L}\p{N}]{2,}/gu) ?? []))
    said = said.replaceAll(new RegExp("(?<![\\p{L}\\p{N}])" + word + "(?![\\p{L}\\p{N}])", "giu"), "…");
  console.error(tool, said);
  await db
    .prepare("INSERT INTO trouble VALUES(?,?,?,1) ON CONFLICT(day,tool,error) DO UPDATE SET times=times+1")
    .bind(today(), tool, said.slice(0, 160))
    .run()
    .catch(() => {});
}
