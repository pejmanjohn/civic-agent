import { bindings, defineConfig } from "cf/config";
import { databases, liveId, paired } from "./scripts/local.ts";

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
      // Pages go through the Worker, which fills in a place and sends http to https.
      // Files that only a page asks for don't, so they cost nothing. An exception wins over "/*".
      runWorkerFirst: [
        "/*",
        // The numbers behind the explorer and behind the lights over a street are for everybody. What else is in /homes is the Worker's own, and it answers 404.
        ...["_a", "video", "share", "map", "near", "data", "homes/explore", "homes/scenes/numbers"].map((folder) => `!/${folder}/*`),
      ],
      htmlHandling: "drop-trailing-slash",
      notFoundHandling: "404-page",
    },
    env: {
      ASSETS: bindings.assets(),
      ...data,
      LIVE: bindings.d1({ id: liveId }),
      // The fingerprint of each database this version was built to read. The publisher checks it before going back to a version.
      RELEASE: bindings.text(process.env.CIVIC_RELEASE ?? ""),
      // How the question box answers. "tap" gives no number to typed words, only our own questions to tap (src/tap.ts).
      // "careful" gives one when every word of a question is used (src/used.ts). "free" lets what the listener hears stand.
      BOX: bindings.text(process.env.BOX ?? "tap"),
      // A workflow writes this file. A local server reads it only when told where it is.
      LIVE_FILE: bindings.text(
        process.env.CIVIC_LIVE === "1"
          ? "https://raw.githubusercontent.com/pejmanjohn/civic-agent/live/live.json"
          : (process.env.LIVE_FILE ?? ""),
      ),
      REQUESTS: bindings.rateLimit({ namespace: "82601", simple: { limit: 120, period: 60 } }),
      QUERIES: bindings.rateLimit({ namespace: "82602", simple: { limit: 30, period: 60 } }),
      CONNECTOR_REQUESTS: bindings.rateLimit({ namespace: "82603", simple: { limit: 240, period: 60 } }),
      CONNECTOR_QUERIES: bindings.rateLimit({ namespace: "82604", simple: { limit: 60, period: 60 } }),
      LARGE: bindings.rateLimit({ namespace: "82605", simple: { limit: 6, period: 60 } }),
      CONNECTOR_LARGE: bindings.rateLimit({ namespace: "82606", simple: { limit: 8, period: 60 } }),
      HOLDS: bindings.rateLimit({ namespace: "82607", simple: { limit: 2, period: 60 } }),
      ASKS: bindings.rateLimit({ namespace: "82609", simple: { limit: 1, period: 60 } }),
      LINKS: bindings.rateLimit({ namespace: "82610", simple: { limit: 2, period: 60 } }),
      // The same form, from one whole network. That is 8,640 a day, and a day has room for more.
      LINK_NETWORKS: bindings.rateLimit({ namespace: "82614", simple: { limit: 6, period: 60 } }),
      // Street addresses: from one visitor, from one network of an AI company, and from everybody in one location.
      ADDRESSES: bindings.rateLimit({ namespace: "82611", simple: { limit: 5, period: 60 } }),
      CONNECTOR_ADDRESSES: bindings.rateLimit({ namespace: "82612", simple: { limit: 60, period: 60 } }),
      EVERYBODY: bindings.rateLimit({ namespace: "82613", simple: { limit: 240, period: 60 } }),
      // The only place an address is ever sent. The tests put a pretend one here.
      BUREAU: bindings.text(
        (process.env.CIVIC_LIVE !== "1" && process.env.BUREAU) ||
          "https://geocoding.geo.census.gov/geocoder/geographies/onelineaddress",
      ),
    },
    triggers: [{ type: "scheduled", schedule: "17 * * * *" }],
    limits: { cpuMs: 100 },
    observability: { enabled: false },
  },
});
