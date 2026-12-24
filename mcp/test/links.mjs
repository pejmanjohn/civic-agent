import assert from "node:assert/strict";
import { existsSync, globSync, readFileSync, readdirSync } from "node:fs";
import { DatabaseSync } from "node:sqlite";
import { pages } from "../src/routes.ts";
import { publicBase } from "../src/config.ts";

const served = process.env.TEST_SITE ?? "http://127.0.0.1:8797";
const site = process.argv[2] ?? process.env.SITE_DIR ?? "../site/dist";
const paths = new Map();
const files = globSync((process.env.MCP_LOCAL_STATE ?? ".cloudflare/state") + "/v3/d1/*/*.sqlite").filter(
  (f) => !f.endsWith("metadata.sqlite"),
);
const db = files
  .map((f) => new DatabaseSync(f, { readOnly: true }))
  .find(
    (d) =>
      d.prepare("SELECT 1 FROM sqlite_schema WHERE name='answers'").get() &&
      d.prepare("SELECT 1 FROM answers LIMIT 1").get(),
  );
assert.ok(db, "Load the Washington snapshot first.");
const checks = {};
const verify = (type, link) => {
  const url = new URL(link);
  assert.equal(url.origin, publicBase);
  checks[type] = (checks[type] ?? 0) + 1;
  paths.set(url.pathname, url);
};
for (const { id, kind } of db
  .prepare(
    "SELECT id,kind FROM governments WHERE id IN (SELECT government_id FROM figures WHERE measure_id LIKE 'wa/%') OR id='wa'",
  )
  .iterate())
  verify(kind, pages.government(id));
for (const { id } of db.prepare("SELECT id FROM sources WHERE id LIKE 'wa/%'").iterate())
  verify("sources", pages.source(id));
for (const { slug } of db.prepare("SELECT slug FROM answers").iterate())
  verify("answers", pages.answer(slug));
const slugs = new Map();
for (const f of readdirSync("../build/site/payments").filter((f) => f.endsWith(".json"))) {
  const page = JSON.parse(readFileSync("../build/site/payments/" + f));
  slugs.set(page.name, page.slug);
}
const vendors = db.prepare(
  "SELECT t.vendor,p.slug FROM vendor_totals t LEFT JOIN vendor_pages p ON p.vendor=t.vendor",
);
let hashed = 0;
for (const { vendor, slug } of vendors.iterate()) {
  assert.equal(slug, slugs.get(vendor) ?? null);
  const link = pages.vendor(vendor, slug);
  if (slug) {
    verify("payee", link);
    if (/-[0-9a-f]{10}$/.test(slug)) hashed++;
  } else if (vendor === "Name withheld (may be a person)") assert.equal(link, pages.source("wa/payments"));
  else {
    verify("search", link);
    assert.equal(new URL(link).searchParams.get("q"), vendor);
  }
}
assert.equal(checks.payee, slugs.size);
verify("directory", publicBase + "/wa/places");
const errors = [];
let dynamic = 0;
const queue = [...paths.values()];
async function check() {
  while (queue.length) {
    const url = queue.pop();
    try {
      const response = await fetch(served + url.pathname + url.search, { redirect: "manual" });
      assert.equal(response.status, 200);
      const actual = Buffer.from(await response.arrayBuffer());
      const filename = site + url.pathname + ".html";
      if (
        !existsSync(filename) &&
        url.pathname.startsWith("/wa/districts/") &&
        !existsSync("../build/site" + url.pathname.slice(3) + ".json")
      ) {
        const html = actual.toString();
        assert.ok(html.includes('href="' + url.href + '"'));
        assert.match(response.headers.get("cache-control"), /86400/);
        dynamic++;
        continue;
      }
      const file = readFileSync(filename);
      if (!actual.equals(file)) throw new Error("content mismatch");
    } catch (e) {
      errors.push([url.pathname, e.message.slice(0, 100)]);
    }
  }
}
await Promise.all(Array.from({ length: 3 }, check));
const missing = await fetch(served + "/unknown/address-for-link-check");
assert.equal(missing.status, 404);
assert.ok(Buffer.from(await missing.arrayBuffer()).equals(readFileSync(site + "/404.html")));
console.log({
  checks,
  hashed,
  dynamic,
  paths: paths.size,
  errors: errors.length,
  examples: errors.slice(0, 5),
  unknown: missing.status,
});
assert.equal(errors.length, 0);
