type Card = { id: string; name: string; kind: string; county: string };

export async function machineCard(db: D1Database, id: string) {
  const row = await db
    .prepare(
      `SELECT c.json,p.pk,t.json facts FROM cards c JOIN places p ON p.id=c.id
    LEFT JOIN facts t ON t.place=p.pk WHERE c.id=?`,
    )
    .bind(id)
    .first<{ json: string; pk: number; facts: string | null }>();
  if (!row) return;
  const card: Card = JSON.parse(row.json);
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
      WHERE pk IN (SELECT source FROM coverage WHERE place=?) ORDER BY id`,
      )
      .bind(row.pk),
  ]);
  return { ...card, facts: JSON.parse(row.facts ?? "[]"), other: other.results, sources: sources.results };
}
