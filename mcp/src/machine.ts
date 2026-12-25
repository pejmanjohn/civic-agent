import { cardFor } from "./cards.ts";

export async function machineCard(db: D1Database, assets: Fetcher, id: string) {
  const card = await cardFor(assets, id);
  const row = await db
    .prepare(
      `SELECT p.pk,t.json facts FROM places p
    LEFT JOIN facts t ON t.place=p.pk WHERE p.id=?`,
    )
    .bind(id)
    .first<{ pk: number; facts: string | null }>();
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
  return {
    ...card,
    facts: JSON.parse(row.facts ?? "[]"),
    other: other.results,
    sources: [...card.sources, ...sources.results],
  };
}
