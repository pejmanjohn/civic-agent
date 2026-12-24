import { bindings, defineConfig } from "cf/config";
import { localId, sqlId } from "./scripts/local.ts";

// Two copies of the 2026-12-23 snapshot. For new data, load two new databases and change both ids.
const live = {
  lookups: "dff4e029-0000-47bf-b222-0519875a9873",
  queries: "e5f02251-d56b-45ad-a641-5b7276b95c27",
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
