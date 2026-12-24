import { bindings, defineConfig } from "cf/config";
import { databases, paired } from "./scripts/local.ts";

const data = Object.fromEntries(
  Object.entries(databases).flatMap(([code, pair]) => [
    ["DB_" + code, bindings.d1({ id: pair.lookups })],
    ...(paired(code) ? [["ANALYTICS_" + code, bindings.d1({ id: pair.queries })]] : []),
  ]),
);

export default defineConfig({
  worker: {
    // The name this Worker was first published under. A new name would be a new Worker without the domain.
    name: "public-money",
    // This one hostname only. Other civic.sh subdomains belong to other Workers.
    domains: ["civic.sh"],
    workersDev: false,
    entrypoint: "./src/index.ts",
    compatibilityDate: "2026-12-17",
    compatibilityFlags: ["nodejs_compat"],
    assets: {
      runWorkerFirst: true,
      htmlHandling: "drop-trailing-slash",
      notFoundHandling: "404-page",
    },
    env: {
      ASSETS: bindings.assets(),
      ...data,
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
