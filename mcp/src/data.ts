import { UserError } from "./errors.ts";

/** Whether somebody else has a place's website by now. `website` is the one that our database gives the place, and is looked up when it isn't given. */
export type Lost = { has(id: string, website?: string): boolean | Promise<boolean>; /** Nobody can say right now, so every place counts as one that lost its website. */ unknown?: true };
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
  /** Places whose website somebody else has by now, so that nothing names it. Without this list nothing names any website. */
  lost: () => Promise<Lost>;
};
/** Read as a browser reads it, so that nothing before or after the host can look like one. */
function onGovernmentSite(url: string) {
  if (!URL.canParse(url)) return false;
  const { protocol, username, password, hostname } = new URL(url);
  return /^https?:$/.test(protocol) && !username && !password && /(?:^|\.)[a-z0-9-]+\.gov$/.test(hostname);
}
/** Whether a page can be named for these places. Nobody else can get a .gov address. When one of them has lost its website, every
    other address could be the one that somebody else has now. */
export async function stillTheirs(env: Databases, url: string, ...ids: string[]): Promise<boolean> {
  if (onGovernmentSite(url)) return true;
  const lost = await env.lost();
  for (const id of ids) if (id && (await lost.has(id))) return false;
  return true;
}
/** The place with no website, when somebody else has its address by now. */
export async function withoutLost<P extends { id: string; website: string }>(
  env: Databases,
  place: P,
): Promise<P> {
  return place.website && (await (await env.lost()).has(place.id, place.website)) ? { ...place, website: "" } : place;
}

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
/** The file of one state. The country's database is called like one, `DB_us`, and has other tables. */
export const stateDb = (env: Databases, state: string): D1Database | undefined => (state === "us" ? undefined : env[`DB_${state}`]);
