import { bindings, defineConfig } from "cf/config";
import { localId, sqlId } from "./scripts/local.ts";

// Two copies of the third 2026-12-24 snapshot. For new data, load two new databases and change both ids.
const live = {
  lookups: "3d08fc3c-2a74-4b25-86b5-947534dc3881",
  queries: "128cbe68-d464-4e65-b603-92d7a9c81b3d",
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
