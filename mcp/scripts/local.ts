import { existsSync, readdirSync } from "node:fs";

export const state =
  process.env.MCP_LOCAL_STATE ?? (process.env.FIXTURE_TEST ? ".local/test-state" : ".cloudflare/state");
export type Pair = { lookups: string; queries: string };
const folder = process.env.MCP_BUILD ?? "../build";
const files =
  existsSync(folder) && !process.env.FIXTURE_TEST
    ? readdirSync(folder).filter((name) => /^[a-z]{2}\.db$/.test(name))
    : [];
const codes = new Set(["wa", "us", ...files.map((file) => file.slice(0, 2))]);

export function paired(code: string) {
  return code === "us" || code === "wa";
}
export function localPair(code: string): Pair {
  const id = (role: number) =>
    "00000000-0000-4000-8000-" + Buffer.from(code).toString("hex").padStart(11, "0") + role;
  return { lookups: id(1), queries: paired(code) ? id(2) : id(1) };
}
export const databases: Record<string, Pair> =
  process.env.CIVIC_LIVE === "1"
    ? JSON.parse(process.env.CIVIC_DATABASES ?? "{}")
    : Object.fromEntries([...codes].map((code) => [code, localPair(code)]));
if (!databases.us || !databases.wa)
  throw new Error("Set CIVIC_DATABASES with lookups and queries ids for us and wa.");
for (const [code, pair] of Object.entries(databases))
  if (!/^[a-z]{2}$/.test(code) || ![pair.lookups, pair.queries].every((id) => /^[0-9a-f-]{36}$/.test(id)))
    throw new Error("Invalid database pair for " + code);

/** The one database people change: what is held, what was asked for and links to official pages. Never who. */
export const liveName = "civic-live";
export const liveId =
  process.env.CIVIC_LIVE === "1" ? (process.env.CIVIC_LIVE_DB ?? "") : "00000000-0000-4000-8000-000000000001";
if (!/^[0-9a-f-]{36}$/.test(liveId)) throw new Error("Set CIVIC_LIVE_DB with the id of " + liveName + ".");
/** Run at every publish. A change here may only add. */
export const liveTables = [
  "CREATE TABLE IF NOT EXISTS holds(token TEXT PRIMARY KEY, id TEXT NOT NULL, at INTEGER NOT NULL) WITHOUT ROWID",
  "CREATE INDEX IF NOT EXISTS held ON holds(at, id)",
  "CREATE TABLE IF NOT EXISTS begun(token TEXT PRIMARY KEY, at INTEGER NOT NULL) WITHOUT ROWID",
  "CREATE TABLE IF NOT EXISTS started(day TEXT PRIMARY KEY, times INTEGER NOT NULL) WITHOUT ROWID",
  "CREATE TABLE IF NOT EXISTS asked(place TEXT NOT NULL, record TEXT NOT NULL, day TEXT NOT NULL, times INTEGER NOT NULL, PRIMARY KEY(place, record, day)) WITHOUT ROWID",
  // What an agent ran into, in one word. `loop` is a random name that it was given here, and `row` says which version of the line it had.
  "CREATE TABLE IF NOT EXISTS tried(id TEXT NOT NULL, loop TEXT NOT NULL, day TEXT NOT NULL, word TEXT NOT NULL, row TEXT NOT NULL, PRIMARY KEY(id, loop)) WITHOUT ROWID",
  "CREATE INDEX IF NOT EXISTS tried_by_day ON tried(day)",
  // How many answers a record was cited in. Never the question, and never who asked.
  "CREATE TABLE IF NOT EXISTS served(source TEXT NOT NULL, day TEXT NOT NULL, times INTEGER NOT NULL, PRIMARY KEY(source, day)) WITHOUT ROWID",
  "CREATE TABLE IF NOT EXISTS links(place TEXT NOT NULL, record TEXT NOT NULL, url TEXT NOT NULL, day TEXT NOT NULL, gone INTEGER NOT NULL, UNIQUE(place, record, url))",
  "CREATE INDEX IF NOT EXISTS links_by_day ON links(day)",
  // Pages on a website that we don't know, for the program that looks if the place's own website leads there. See links.ts.
  "CREATE INDEX IF NOT EXISTS links_asked ON links(day) WHERE gone=3",
  // One row for each thing that people gave, so that a page can say so and a loop can take the oldest without reading all links. `at` is a minute, and nothing says who.
  // `said` is empty while it waits. For a town's own website it can be the address, when the federal list of .gov names says that it is theirs.
  "CREATE TABLE IF NOT EXISTS given(place TEXT NOT NULL, record TEXT NOT NULL, at INTEGER NOT NULL, said TEXT NOT NULL, PRIMARY KEY(place, record)) WITHOUT ROWID",
  "CREATE INDEX IF NOT EXISTS given_records ON given(at,place,record) WHERE record<>'website'",
  "CREATE INDEX IF NOT EXISTS given_websites ON given(at,place) WHERE record='website' AND said=''",
  // One row for each count of a day, so that nobody has to count.
  "CREATE TABLE IF NOT EXISTS tally(name TEXT PRIMARY KEY, day TEXT NOT NULL, n INTEGER NOT NULL) WITHOUT ROWID",
  "CREATE TABLE IF NOT EXISTS trouble(day TEXT NOT NULL, tool TEXT NOT NULL, error TEXT NOT NULL, times INTEGER NOT NULL, PRIMARY KEY(day, tool, error)) WITHOUT ROWID",
  // How many addresses were looked up on a day. Never which.
  "CREATE TABLE IF NOT EXISTS looked_up(day TEXT PRIMARY KEY, times INTEGER NOT NULL) WITHOUT ROWID",
  // Lines that are off the site at once: a source, such as wi/milwaukee/laws, and the line in it. Never its words. See hide.ts.
  "CREATE TABLE IF NOT EXISTS hidden(source TEXT NOT NULL, line TEXT NOT NULL, PRIMARY KEY(source, line)) WITHOUT ROWID",
  "CREATE TABLE IF NOT EXISTS kept(name TEXT PRIMARY KEY, json TEXT NOT NULL, at TEXT NOT NULL) WITHOUT ROWID",
];

/** Cloudflare takes 1,200 requests in five minutes from one account, and says so when that is used up. */
export const tooFast = (error: unknown) =>
  /"status":\s*429|code: (?:971|10500)\b/.test(String((error as { stderr?: unknown } | undefined)?.stderr));
