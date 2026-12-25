import { UserError } from "./errors.ts";

export type Databases = Record<`DB_${string}` | `ANALYTICS_${string}`, D1Database> & {
  ASSETS: Fetcher;
  LIVE: D1Database;
  LIVE_FILE: string;
  HOLDS: RateLimit;
  ASKS: RateLimit;
  LINKS: RateLimit;
  ADDRESSES: RateLimit;
  CONNECTOR_ADDRESSES: RateLimit;
  EVERYBODY: RateLimit;
  BUREAU: string;
};

export function database(env: Databases, id: string, analysis = false) {
  const code = id.split("/")[0];
  const db = (analysis ? env[`ANALYTICS_${code}`] : undefined) ?? env[`DB_${code}`];
  if (!db)
    throw new UserError(
      "No state database for this source. Available states: " +
        Object.keys(env)
          .filter((k) => /^DB_[a-z]{2}$/.test(k) && k !== "DB_us")
          .map((k) => k.slice(3))
          .join(", ") +
        ". Use find_data for national records.",
    );
  return db;
}
