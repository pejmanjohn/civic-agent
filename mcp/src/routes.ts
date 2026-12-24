import { publicBase } from "./config.ts";

const slug = (name: string) =>
  name
    .normalize("NFKD")
    .replace(/[^\x00-\x7F]/g, "")
    .toLowerCase()
    .replaceAll("'", "")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "");

export const pages = {
  government(id: string) {
    return publicBase + "/" + id.split("/").map(encodeURIComponent).join("/");
  },
  vendor: (name: string, path?: string) =>
    name === "Name withheld (may be a person)"
      ? publicBase + "/wa/sources/payments"
      : publicBase + (path ? "/wa/payments/" + path : "/wa/payments?q=" + encodeURIComponent(name)),
  source: (id: string) => pages.government(id === "wa/payments" ? "wa/sources/payments" : id),
  answer: (name: string, state = "wa") => publicBase + "/" + state + "/answers/" + slug(name),
};

export async function vendorPaths(db: D1Database, names: string[]) {
  const paths = new Map<string, string>();
  if (!names.length) return { paths, reads: 0 };
  const result = await db
    .prepare("SELECT vendor,slug FROM vendor_pages WHERE vendor IN (SELECT value FROM json_each(?))")
    .bind(JSON.stringify(names))
    .all<{ vendor: string; slug: string }>();
  for (const { vendor, slug } of result.results) paths.set(vendor, slug);
  return { paths, reads: result.meta.rows_read };
}

type LinkKey = { government_id: string; measure_id: string; category: string };
export async function figurePages(db: D1Database, rows: LinkKey[]) {
  const names = rows.filter((f) => f.measure_id.endsWith("/state_payments_vendor")).map((f) => f.category);
  const { paths } = await vendorPaths(db, names);
  return rows.map((f) => figurePage(f, paths.get(f.category)));
}
function figurePage(f: LinkKey, path?: string) {
  return f.measure_id.endsWith("/state_payments_vendor")
    ? pages.vendor(f.category, path)
    : pages.government(f.government_id);
}
