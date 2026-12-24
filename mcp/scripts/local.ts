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
  process.env.PUBLIC_MONEY_LIVE === "1"
    ? JSON.parse(process.env.CIVIC_DATABASES ?? "{}")
    : Object.fromEntries([...codes].map((code) => [code, localPair(code)]));
if (!databases.us || !databases.wa)
  throw new Error("Set CIVIC_DATABASES with lookups and queries ids for us and wa.");
for (const [code, pair] of Object.entries(databases))
  if (!/^[a-z]{2}$/.test(code) || ![pair.lookups, pair.queries].every((id) => /^[0-9a-f-]{36}$/.test(id)))
    throw new Error("Invalid database pair for " + code);
