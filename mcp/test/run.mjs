import { spawn, execFileSync } from "node:child_process";
import { once } from "node:events";

import { setTimeout as delay } from "node:timers/promises";
import assert from "node:assert/strict";

process.env.FIXTURE_TEST = "1";
process.env.SITE_DIR = ".local/assets";
delete process.env.PUBLIC_MONEY_LIVE;
execFileSync("python3", ["-B", "test/privacy_check.py"], { stdio: "inherit" });
execFileSync("npm", ["run", "fixture"], { stdio: "inherit" });
// Miniflare uses one client address for loopback. Keep each group within the real quota.
for (const files of [
  ["test/protocol.test.mjs", "test/limits.test.mjs", "test/sql.test.mjs"],
  ["test/figures.test.mjs", "test/search.test.mjs", "test/rank.test.mjs"],
  ["test/grammar.test.mjs", "test/places.test.mjs"],
]) {
  if (process.env.TEST_URL) await delay(61000);
  const port = Number(process.env.MCP_TEST_PORT || 4641);
  process.env.TEST_URL = `http://127.0.0.1:${port}/mcp`;
  const server = spawn("cf", ["dev", "--port", String(port), "--bypass-lock"], {
    detached: true,
    stdio: ["ignore", "ignore", "pipe"],
  });
  let startup = "";
  server.stderr.on("data", (chunk) => {
    startup = (startup + chunk).slice(-4000);
  });
  try {
    for (let i = 0; i < 150; i++) {
      if (server.exitCode !== null) throw new Error("cf dev stopped. " + startup);
      if (
        await fetch(new URL("/", process.env.TEST_URL))
          .then((r) => r.ok)
          .catch(() => false)
      )
        break;
      await delay(200);
    }
    execFileSync(process.execPath, ["--test", "--test-concurrency=4", ...files], { stdio: "inherit" });
    let status;
    for (let i = 0; i < 125 && status !== 429; i++) status = (await fetch(process.env.TEST_URL)).status;
    assert.equal(status, 429);
    console.log("Verified per-client rate limit");
  } finally {
    if (server.exitCode === null) {
      process.kill(-server.pid, "SIGTERM");
      await once(server, "exit");
    }
  }
}
