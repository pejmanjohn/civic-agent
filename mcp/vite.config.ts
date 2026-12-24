import { existsSync } from "node:fs";
import { cloudflare } from "@cloudflare/vite-plugin";
import { defineConfig } from "vite";
import { state } from "./scripts/local.ts";

export default defineConfig({
  cacheDir: process.env.FIXTURE_TEST
    ? ".local/test-cache"
    : process.env.MCP_LOCAL_STATE
      ? state + "/cache"
      : "node_modules/.vite",
  publicDir: process.env.SITE_DIR ?? (existsSync("../site/dist/index.html") ? "../site/dist" : "placeholder"),
  plugins: [
    cloudflare({
      persistState: { path: state },
      inspectorPort: process.env.MCP_LOCAL_STATE || process.env.FIXTURE_TEST ? false : undefined,
    }),
  ],
  server: { host: "127.0.0.1", port: 8797, strictPort: true, cors: false },
});
