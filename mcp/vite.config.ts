import { cpSync, existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { execFileSync } from "node:child_process";
import { randomUUID } from "node:crypto";
import { gzipSync } from "node:zlib";
import { bucket } from "./src/buckets.ts";
import { cloudflare } from "@cloudflare/vite-plugin";
import { defineConfig } from "vite";
import { state } from "./scripts/local.ts";

const names: Record<string, string>[] = Array.from({ length: 512 }, () => ({}));
const registry = execFileSync("python3", ["-I", "scripts/registry.py"], {
  encoding: "utf8",
  maxBuffer: 32 * 1024 * 1024,
});
const publicDir =
  process.env.SITE_DIR ?? (existsSync("../site/dist/index.html") ? "../site/dist" : "placeholder");
// The Worker reads these beside the pages: what is wanted, and the answers about the country.
const built = process.env.FIXTURE_TEST ? ".local" : (process.env.MCP_BUILD ?? "../build");
for (const folder of ["wanted", "national"])
  if (existsSync(built + "/site/" + folder))
    cpSync(built + "/site/" + folder, publicDir + "/" + folder, { recursive: true });
mkdirSync(publicDir + "/wanted", { recursive: true });
// cpSync deletes a file before it copies over it, and the tests start several servers on one folder at the same time.
if (existsSync(built + "/site/sets.json"))
  writeFileSync(publicDir + "/sets.json", readFileSync(built + "/site/sets.json"));
// Which .gov name the federal list gives to which place, for POST /send. registry/websites.py writes it.
writeFileSync(
  publicDir + "/wanted/gov.json",
  JSON.stringify(
    Object.fromEntries(
      readFileSync("../registry/websites/gov.csv", "utf8")
        .trim()
        .split("\n")
        .slice(1)
        .map((line) => line.split(",")),
    ),
  ),
);
// Static assets redirect /index to its parent. Index is also a town and a school district.
const indexes: Record<string, string> = {};
for (const [id, name] of JSON.parse(registry)) {
  names[bucket(id)][id] = name;
  const path = publicDir + "/" + id + ".html";
  if (id.endsWith("/index") && existsSync(path))
    indexes["/" + id] = gzipSync(readFileSync(path)).toString("base64");
}

export default defineConfig({
  define: {
    __BUILD__: JSON.stringify(randomUUID()),
    __INDEX_PAGES__: JSON.stringify(indexes),
    __PLACE_NAMES__: JSON.stringify(names.map((group) => gzipSync(JSON.stringify(group)).toString("base64"))),
  },
  cacheDir: process.env.MCP_LOCAL_STATE
    ? state + "/cache"
    : process.env.FIXTURE_TEST
      ? ".local/test-cache"
      : "node_modules/.vite",
  publicDir,
  plugins: [
    cloudflare({
      persistState: { path: state },
      inspectorPort: process.env.MCP_LOCAL_STATE || process.env.FIXTURE_TEST ? false : undefined,
    }),
  ],
  server: { host: "127.0.0.1", port: 8797, strictPort: true, cors: false },
});
