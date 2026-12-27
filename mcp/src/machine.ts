import { civicFirst, factId } from "../../site/src/country/civic.ts";
import { factsOf, SPENT } from "../../site/src/country/settled.ts";
import type { Fact } from "../../site/src/country/types.ts";
import { onItsDay } from "../../site/src/country/words.ts";
import { cardFor } from "./cards.ts";
import { stillTheirs, withoutLost, type Databases } from "./data.ts";

/** Everything about a place as JSON. No script takes a stranger's address out of it later, so nothing here leads to a website that is lost, and
    to none at all while nobody can say which are. */
export async function machineCard(env: Databases, id: string) {
  const { DB_us: db, ASSETS: assets } = env;
  const found = await cardFor(assets, id);
  const near = [id, found.state, ...(found.county ?? "").split("|")];
  const theirs = async (url = "") => !url || (await stillTheirs(env, url, ...near));
  const card = { ...(await withoutLost(env, found)), leads: (await Promise.all(found.leads.map(async (l) => ((await theirs(l.url)) ? [l] : [])))).flat() };
  const row = await db
    .prepare(
      `SELECT p.pk,t.json facts,${SPENT} FROM places p
    LEFT JOIN facts t ON t.place=p.pk WHERE p.id=?`,
    )
    .bind(id)
    .first<{ pk: number; facts: string | null; spent: string | null; filled: string | null }>();
  if (!row) return;
  const sourceIds = Object.values({ ...card.squares, about: card.about }).flatMap((s) => s.sources ?? []);
  const counties = card.kind === "county" ? [id] : card.county.split("|").filter(Boolean);
  const [other, sources] = await db.batch([
    db
      .prepare(
        `WITH district AS (SELECT pk FROM places WHERE id IN (SELECT value FROM json_each(?)))
      SELECT id,name,kind,function FROM places WHERE active=1 AND id<>? AND pk IN (
        SELECT pk FROM district UNION SELECT place FROM counties WHERE county IN (SELECT pk FROM district)
      ) ORDER BY kind,name,id`,
      )
      .bind(JSON.stringify(counties), id),
    db
      .prepare(
        `SELECT id,title,publisher,url,retrieved,covers,leaves_out,updates FROM sources
      WHERE id IN (SELECT value FROM json_each(?)) ORDER BY id`,
      )
      .bind(JSON.stringify(sourceIds)),
  ]);
  // What a number is from stays named, also when its page is gone.
  type From = { url?: string; covers?: string | null; retrieved?: string };
  const from = await Promise.all(
    [...(card.sources as From[]), ...(sources.results as From[])].map(async (s) => ({
      ...s,
      ...(s.covers && s.retrieved && { covers: onItsDay(s.covers, s.retrieved) }),
      ...(!(await theirs(s.url)) && { url: "" }),
    })),
  );
  return {
    ...card,
    facts: civicFirst(factsOf<Fact>(row, card), factId),
    other: other.results,
    sources: from,
  };
}
