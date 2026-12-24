import { bindings, defineConfig } from "cf/config";
import { localId, sqlId } from "./scripts/local.ts";

if (
  process.env.D1_DATABASE_ID &&
  (!process.env.D1_SQL_ID || process.env.D1_SQL_ID === process.env.D1_DATABASE_ID)
)
  throw new Error("Set distinct D1_DATABASE_ID and D1_SQL_ID for the same snapshot.");

export default defineConfig({
  worker: {
    name: "itemized",
    entrypoint: "./src/index.ts",
    compatibilityDate: "2026-12-17",
    compatibilityFlags: ["nodejs_compat"],
    assets: { runWorkerFirst: ["/mcp", "/mcp/"], htmlHandling: "drop-trailing-slash", notFoundHandling: "404-page" },
    env: {
      ASSETS: bindings.assets(),
      DB: bindings.d1({ id: process.env.D1_DATABASE_ID || localId }),
      ANALYTICS: bindings.d1({ id: process.env.D1_SQL_ID || sqlId }),
      REQUESTS: bindings.rateLimit({ namespace: "1001", simple: { limit: 120, period: 60 } }),
      QUERIES: bindings.rateLimit({ namespace: "1002", simple: { limit: 30, period: 60 } }),
      CONNECTOR_REQUESTS: bindings.rateLimit({ namespace: "1003", simple: { limit: 240, period: 60 } }),
      CONNECTOR_QUERIES: bindings.rateLimit({ namespace: "1004", simple: { limit: 60, period: 60 } }),
      LARGE: bindings.rateLimit({ namespace: "1005", simple: { limit: 6, period: 60 } }),
      CONNECTOR_LARGE: bindings.rateLimit({ namespace: "1006", simple: { limit: 8, period: 60 } }),
    },
    limits: { cpuMs: 100 },
    observability: { enabled: false },
  },
});
