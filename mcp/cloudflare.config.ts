import { bindings, defineConfig } from "cf/config";
import { localId, sqlId } from "./scripts/local.ts";

// Two copies of the second 2026-12-23 snapshot. For new data, load two new databases and change both ids.
const live = {
  lookups: "bb21ca0c-82ed-4901-b860-4eebc9918146",
  queries: "8f4569e8-7f75-4ef1-a931-88cc57209ee8",
};
const data = process.env.PUBLIC_MONEY_LIVE === "1" ? live : { lookups: localId, queries: sqlId };

export default defineConfig({
  worker: {
    name: "public-money",
    // This one hostname only. Other civic.sh subdomains belong to other Workers.
    domains: ["civic.sh"],
    workersDev: false,
    entrypoint: "./src/index.ts",
    compatibilityDate: "2026-12-17",
    compatibilityFlags: ["nodejs_compat"],
    assets: {
      runWorkerFirst: ["/", "/mcp", "/mcp/"],
      htmlHandling: "drop-trailing-slash",
      notFoundHandling: "404-page",
    },
    env: {
      ASSETS: bindings.assets(),
      DB: bindings.d1({ id: data.lookups }),
      ANALYTICS: bindings.d1({ id: data.queries }),
      REQUESTS: bindings.rateLimit({ namespace: "82601", simple: { limit: 120, period: 60 } }),
      QUERIES: bindings.rateLimit({ namespace: "82602", simple: { limit: 30, period: 60 } }),
      CONNECTOR_REQUESTS: bindings.rateLimit({ namespace: "82603", simple: { limit: 240, period: 60 } }),
      CONNECTOR_QUERIES: bindings.rateLimit({ namespace: "82604", simple: { limit: 60, period: 60 } }),
      LARGE: bindings.rateLimit({ namespace: "82605", simple: { limit: 6, period: 60 } }),
      CONNECTOR_LARGE: bindings.rateLimit({ namespace: "82606", simple: { limit: 8, period: 60 } }),
    },
    limits: { cpuMs: 100 },
    observability: { enabled: false },
  },
});
