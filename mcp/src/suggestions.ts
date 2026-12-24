import type { Read } from "./plan";
import type { Budget } from "./slices";

function distance(a: string, b: string) {
  const costs = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i++) {
    let diagonal = costs[0];
    costs[0] = i;
    for (let j = 1; j <= b.length; j++) {
      const before = costs[j];
      costs[j] = Math.min(before + 1, costs[j - 1] + 1, diagonal + Number(a[i - 1] !== b[j - 1]));
      diagonal = before;
    }
  }
  return costs[b.length];
}

export function nearest(q: string, values: string[]) {
  const text = q.toLowerCase().replace(/[%_]+/g, " ").trim().slice(0, 60);
  return [...new Set(values)]
    .map((value) => {
      const lower = value.toLowerCase().replaceAll("_", " ");
      const score = lower === text ? 0 : lower.includes(text) ? 1 : distance(text, lower.slice(0, 60)) + 1;
      return { value, score };
    })
    .sort((a, b) => a.score - b.score || a.value.length - b.value.length)
    .slice(0, 4)
    .map((o) => o.value);
}

export async function vendorSuggestions(b: Budget, value: string) {
  const text = value.replace(/[%_]/g, "").trim();
  if (!text) return [];
  const exact = await b.rows<{ vendor: string }>(
    "SELECT vendor FROM vendor_totals WHERE vendor=? COLLATE NOCASE LIMIT 4",
    text,
  );
  if (exact.length) return exact.map((v) => v.vendor);
  for (const length of [9, 4, 2]) {
    const options = await b.rows<{ vendor: string }>(
      "SELECT vendor FROM vendor_totals WHERE vendor LIKE ? ORDER BY vendor COLLATE NOCASE LIMIT 40",
      text.slice(0, length) + "%",
    );
    if (options.length)
      return nearest(
        text,
        options.map((r) => r.vendor),
      );
  }
  return [];
}

// Use compact catalogues or indexed prefix ranges, never a second fact-table scan.
export async function suggestions(b: Budget, reads: Read[]) {
  const hints: string[] = [];
  const literal = (str: string) => str.slice(1, -1).replaceAll("''", "'");
  for (const read of reads) {
    const filters = read.filters;
    const measure = filters.get("measure_id")?.values[0];
    for (const [field, { op, values }] of filters) {
      if (!["=", "like"].includes(op)) continue;
      const value = values[0].startsWith("'") ? literal(values[0]) : values[0];
      if (!value) continue;
      let options: string[] = [];
      if (field === "vendor") {
        options = await vendorSuggestions(b, value);
      } else if (field === "fiscal_year") {
        options = (await b.rows<{ fiscal_year: number }>("SELECT fiscal_year FROM payments_by_year")).map(
          (r) => String(r.fiscal_year),
        );
      } else if (field === "agency" || field === "agency_code") {
        options = (
          await b.rows<{ v: string }>(`SELECT ${field === "agency" ? "name" : "code"} v FROM agencies`)
        ).map((r) => r.v);
      } else if (field === "measure_id" || (read.table === "measures" && field === "id")) {
        options = (await b.rows<{ id: string }>("SELECT id FROM measures")).map((m) => m.id);
      } else if (field === "category" && measure?.startsWith("'")) {
        options = (
          await b.rows<{ category: string }>(
            "SELECT DISTINCT category FROM category_sizes WHERE measure_id=? AND category<>'' LIMIT 300",
            literal(measure),
          )
        ).map((r) => r.category);
      } else if (["category", "subcategory"].includes(field) && read.table.startsWith("payments")) {
        options = (await b.rows<{ v: string }>(`SELECT DISTINCT ${field} v FROM payment_kinds`)).map(
          (r) => r.v,
        );
      } else if (read.table === "governments" && ["county", "detail"].includes(field)) {
        options = (
          await b.rows<{ v: string }>(`SELECT DISTINCT ${field} v FROM governments WHERE ${field}<>''`)
        ).map((r) => r.v);
      } else if (field === "period") {
        options = (
          await b.rows<{ value: string }>(
            "SELECT value FROM figure_sizes WHERE field='period' AND measure=?",
            measure?.startsWith("'") ? literal(measure) : "",
          )
        ).map((r) => r.value);
      } else if (
        field === "government_id" ||
        (read.table === "governments" && ["id", "name", "kind"].includes(field))
      ) {
        const [row] = await b.rows<{ places: string }>("SELECT places FROM directory");
        const places = JSON.parse(row.places) as { id: string; name: string; kind: string }[];
        options = places.map((g) => (field === "name" ? g.name : field === "kind" ? g.kind : g.id));
      }
      if (options.length && !options.includes(value)) {
        hints.push(`For ${field} try ${nearest(value, options).join(", ")}.`);
        break;
      }
    }
    if (hints.length >= 2) break;
  }
  return ["No matching rows for these filters. Check the exact spelling and period.", ...hints];
}
