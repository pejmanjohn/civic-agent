import { spawn, execFile, execFileSync } from "node:child_process";
import { constants, cpSync, readdirSync, rmSync } from "node:fs";
import { once } from "node:events";
import { availableParallelism } from "node:os";
import { promisify } from "node:util";

import { setTimeout as delay } from "node:timers/promises";
import assert from "node:assert/strict";

process.env.FIXTURE_TEST = "1";
process.env.SITE_DIR = ".local/assets";
delete process.env.CIVIC_LIVE;
execFileSync("python3", ["-B", "test/privacy_check.py"], { stdio: "inherit" });
execFileSync("npm", ["run", "fixture"], { stdio: "inherit" });
// Miniflare uses one client address for loopback and keeps its quota with the data. Each group gets its own copy.
const first = Number(process.env.MCP_TEST_PORT || 4641);
const groups = [
  [
    "test/protocol.test.mjs",
    "test/corrected.test.mjs",
    "test/reworded.test.mjs",
    "test/limits.test.mjs",
    "test/cents.test.mjs",
    "test/dollar.test.mjs",
    "test/holes.test.mjs",
    "test/meaning.test.mjs",
    "test/answer.test.mjs",
    "test/steady.test.mjs",
    "test/ears.test.mjs",
    "test/alarm.test.mjs",
    "test/late-tests.test.mjs",
    "test/whole.test.mjs",
    "test/pick.test.mjs",
    "test/sales-reasons.test.mjs",
    "test/careful.test.mjs",
    "test/scenes.test.mjs",
    "test/sky.test.mjs",
    "test/offices.test.mjs",
    "test/follow.test.mjs",
    "test/sql.test.mjs",
    "test/publish.test.mjs",
    "test/years.test.mjs",
    "test/hide.test.mjs",
    "test/people.test.mjs",
    "test/sync.test.mjs",
    "test/numbers.test.mjs",
    "test/last-words.test.mjs",
    "test/once.test.mjs",
  ],
  [
    "test/figures.test.mjs",
    "test/search.test.mjs",
    "test/rank.test.mjs",
    "test/neighbors.test.mjs",
    // Not in the next group, which already asks close to what one visitor may ask in a minute.
    "test/taxes.test.mjs",
    "test/tax-up.test.mjs",
    "test/middle-rate.test.mjs",
    "test/my-bill.test.mjs",
    "test/evidence.test.mjs",
    "test/pay.test.mjs",
    "test/state-numbers.test.mjs",
    "test/income.test.mjs",
    "test/most.test.mjs",
    "test/students.test.mjs",
    "test/small-truths.test.mjs",
    "test/charged.test.mjs",
    "test/checked.test.mjs",
    "test/own-total.test.mjs",
    "test/short-rules.test.mjs",
    "test/seats.test.mjs",
  ],
  [
    "test/grammar.test.mjs",
    "test/town.test.mjs",
    "test/own-page.test.mjs",
    "test/official.test.mjs",
    "test/explore.test.mjs",
    "test/lead.test.mjs",
    "test/new-words.test.mjs",
    "test/months.test.mjs",
    "test/counted.test.mjs",
    "test/teach.test.mjs",
    "test/estimates.test.mjs",
    "test/gate.test.mjs",
    "test/places.test.mjs",
    "test/zips.test.mjs",
    "test/names.test.mjs",
    "test/levels.test.mjs",
    "test/bills.test.mjs",
    "test/lost.test.mjs",
    "test/missing.test.mjs",
    "test/country.test.mjs",
    "test/compare.test.mjs",
    "test/congress.test.mjs",
    "test/council.test.mjs",
    "test/legislature.test.mjs",
    "test/share.test.mjs",
    // Not beside next.test.mjs, which empties the holds that a loop needs.
    "test/keep.test.mjs",
    "test/fit.test.mjs",
    "test/look.test.mjs",
    "test/top.test.mjs",
  ],
  ["test/next.test.mjs"],
  // Fifth, because it finds its pretend GitHub by counting from here.
  ["test/live.test.mjs"],
  // Sixth, because it finds its pretend Census Bureau the same way.
  ["test/address.test.mjs"],
  // Not beside next.test.mjs, which plays 950 people. On a small computer an answer here would run out of its four seconds.
  ["test/first-reply.test.mjs", "test/tap.test.mjs", "test/civic.test.mjs", "test/here.test.mjs"],
].map((files, i) => {
  const port = first + i;
  const state = ".local/test-state-" + i;
  const env = {
    ...process.env,
    // Without this the local server asks Cloudflare where this computer stands, and that state decides which Springfield
    // somebody means. GitHub's computers stand in several. Now every visitor of the tests is in Texas.
    CLOUDFLARE_CF_FETCH_ENABLED: "false",
    MCP_LOCAL_STATE: state,
    TEST_URL: `http://127.0.0.1:${port}/mcp`,
    // The box online shows questions to tap, and tap.test.mjs holds that. Every other group asks for the answers themselves.
    BOX: files.includes("test/tap.test.mjs") ? "tap" : "careful",
    // This stands in for GitHub. The test that needs it answers there.
    ...(files.includes("test/live.test.mjs") && { LIVE_FILE: `http://127.0.0.1:${first + 50}/live.json` }),
    ...(files.includes("test/address.test.mjs") && { BUREAU: `http://127.0.0.1:${first + 60}/geocoder` }),
  };
  return { files, port, state, env, log: "" };
});

// A test file that nobody runs protects nobody.
const lost = readdirSync("test").filter(
  (f) => f.endsWith(".test.mjs") && !groups.some((g) => g.files.includes("test/" + f)),
);
if (lost.length) throw new Error("In no group of test/run.mjs: " + lost.join(", "));

async function start(group) {
  rmSync(group.state, { recursive: true, force: true });
  cpSync(".local/test-state", group.state, { recursive: true, mode: constants.COPYFILE_FICLONE });
  group.server = spawn("cf", ["dev", "--port", String(group.port), "--bypass-lock"], {
    detached: true,
    stdio: ["ignore", "ignore", "pipe"],
    env: group.env,
  });
  group.server.stderr.on("data", (chunk) => {
    group.log = (group.log + chunk).slice(-40_000);
  });
  for (let i = 0; i < 1500; i++) {            // Up to five minutes. When it stops, we hear it at once.
    if (group.server.exitCode !== null) throw new Error("cf dev stopped. " + group.log);
    const up = await fetch(new URL("/", group.env.TEST_URL)).then(
      (r) => r.ok,
      () => false,
    );
    if (up) return;
    await delay(200);
  }
  throw new Error("cf dev did not start. " + group.log);
}

async function check(group) {
  const { files, env } = group;
  const run = promisify(execFile)(process.execPath, ["--test", "--test-concurrency=4", ...files], {
    env,
    maxBuffer: 64 * 1024 * 1024,
  });
  const { stdout, stderr } = await run.catch((error) => error);
  process.stdout.write(stdout + stderr);
  // What the Worker itself said when something broke, so that a test that fails once can be explained afterward.
  const said = group.log.split("\n").filter((line) => /error/i.test(line));
  if (run.child.exitCode) throw new Error("Failed: " + files.join(" ") + "\nThe Worker said:\n" + said.slice(-30).join("\n"));
  // One address gets 120 a minute. The minute can end halfway, and a slow computer needs long for 120, so it goes on until one is turned away.
  let statuses = [];
  for (let i = 0; i < 60 && !statuses.includes(429); i++)
    statuses = await Promise.all(Array.from({ length: 25 }, () => fetch(env.TEST_URL).then((r) => r.status)));
  assert.ok(statuses.includes(429));
}

async function stop(group) {
  const { server, state } = group;
  group.server = undefined;
  if (server && server.exitCode === null) {
    const gone = once(server, "exit");
    try {
      process.kill(-server.pid, "SIGTERM");
      await gone;
    } catch {
      // It stopped by itself.
    }
  }
  rmSync(state, { recursive: true, force: true });
}

// A question gets four seconds. On GitHub's four processors, all groups at once made one take longer, so there it's two groups at a time.
const atOnce = Math.max(2, Math.floor(Number(process.env.MCP_TEST_CPUS || availableParallelism()) / 2));
const failed = [];
const waiting = groups.values();
try {
  await Promise.all(
    Array.from({ length: atOnce }, async () => {
      for (const group of waiting) {
        try {
          await start(group);
          await check(group);
        } catch (error) {
          failed.push(error.message);
        }
        await stop(group);
      }
    }),
  );
} finally {
  await Promise.all(groups.map(stop));
}
if (failed.length) throw new Error(failed.join("\n"));
console.log(`Verified per-client rate limit, ${groups.length} groups, ${atOnce} at a time`);
