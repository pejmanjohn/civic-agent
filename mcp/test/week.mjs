// Plays a week of publishes against the local D1, which counts rows written as Cloudflare bills them.
// After each step every database the site would read is compared, table by table and row by row, with a
// file made from nothing.
//   node test/week.mjs <a finished build folder> <an empty work folder> [codes, default us,wa,id,tx]
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { constants, cpSync, existsSync, mkdirSync, readdirSync, statSync, writeFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { DatabaseSync } from "node:sqlite";
import { Miniflare } from "miniflare";
import { paired } from "../scripts/local.ts";
import { apply, digestOf, local, plan } from "../scripts/sync.mjs";

const [, , from, work, list = "us,wa,id,tx"] = process.argv;
if (!from || !work) throw new Error("Give a build folder and a work folder.");
const codes = list.split(","),
  build = resolve(work, "build"),
  files = resolve(work, "files"),
  held = join(resolve(work, "d1"), "d1", "miniflare-D1DatabaseObject");
const clone = (a, b) => cpSync(a, b, { mode: constants.COPYFILE_FICLONE, recursive: true });
mkdirSync(files, { recursive: true });
// The whole build, because Washington's file also needs its checked answers and its payee pages.
if (!existsSync(build)) clone(resolve(from), build);

const roles = (code) => (paired(code) ? ["lookups", "rankings"] : ["lookups"]);
const slots = codes.flatMap((code) => roles(code).flatMap((role) => ["a", "b"].map((set) => `${code}_${role}_${set}`)));
const mf = new Miniflare({
  resourcePersistencePath: resolve(work, "d1"),
  cf: false,
  enableDevRegistry: false,
  workers: [
    {
      config: {
        name: "week",
        compatibilityDate: "2026-12-17",
        manifest: { mainModule: "m.js", modules: { "m.js": { type: "esm", contents: "export default {}" } } },
        env: Object.fromEntries(slots.map((s, i) => [s, { type: "d1", id: "00000000-0000-4000-8000-" + String(i).padStart(12, "0") }])),
      },
    },
  ],
});
const d1 = Object.fromEntries(await Promise.all(slots.map(async (s) => [s, local(await mf.getD1Database(s))])));
// Which of each pair the site reads. A publish fills the other one and then moves the site to it.
const live = {},
  dirty = new Set(codes),
  table = [];
const other = (set) => (set === "a" ? "b" : "a");
const file = (code) => join(files, code + ".db");

function change(code, sql) {
  const db = new DatabaseSync(join(build, code + ".db"));
  db.exec("PRAGMA foreign_keys=OFF; BEGIN; " + sql + "; COMMIT");
  db.close();
  dirty.add(code);
}
// The engine writes sources and measures in the order of their folders, so a new one lands in the middle.
const sorted = (name) =>
  `CREATE TABLE sorted AS SELECT * FROM ${name} ORDER BY id; DELETE FROM ${name}; INSERT INTO ${name} SELECT * FROM sorted; DROP TABLE sorted`;
const town = (like, to) => `
  INSERT INTO sources SELECT '${to}/budget',title,publisher,url,retrieved_at,data_through,covers,leaves_out,update_cadence FROM sources WHERE id='${like}/budget';
  INSERT INTO measures SELECT replace(id,'${like}/','${to}/'),label,basis,unit,definition,'${to}/budget' FROM measures WHERE source_id='${like}/budget';
  INSERT INTO figures SELECT '${to}',replace(measure_id,'${like}/','${to}/'),category,period_type,period,round(value*0.4),status,data_through FROM figures WHERE measure_id LIKE '${like}/budget/%';
  ${sorted("sources")}; ${sorted("measures")}`;
const statewide = (state, id, years) => `
  INSERT INTO sources VALUES ('${state}/${id}','A statewide file','The state','https://example.gov','2026-12-24','2025-12-31','Every local government','','yearly');
  INSERT INTO measures VALUES ('${state}/${id}/rate','Rate','actual','percent','A rate','${state}/${id}'),('${state}/${id}/base','Base','actual','dollars','A base','${state}/${id}');
  INSERT INTO figures SELECT g.id,m.id,'','calendar_year',y.value,abs(random()%1000000)/7.0,'final','2025-12-31'
    FROM governments g, measures m, json_each('${JSON.stringify(years)}') y WHERE m.source_id='${state}/${id}';
  ${sorted("sources")}; ${sorted("measures")}`;
const gone = (source) => `
  DELETE FROM figures WHERE measure_id IN (SELECT id FROM measures WHERE source_id='${source}');
  DELETE FROM measures WHERE source_id='${source}'; DELETE FROM sources WHERE id='${source}'`;

const stored = () =>
  readdirSync(held)
    .filter((f) => f.endsWith(".sqlite") && f !== "metadata.sqlite")
    .reduce((n, f) => n + statSync(join(held, f)).size, 0);

/** One publish: make each file from nothing, write what differs into the set the site isn't reading, check it, move. */
async function publish(step, { stopAfter, again } = {}) {
  let started = Date.now();
  for (const code of dirty) execFileSync(process.execPath, ["scripts/load.mjs", "--file", code, file(code)], { env: { ...process.env, MCP_BUILD: build } });
  const row = { step, changed: [], written: 0, said: 0, read: 0, files: Math.round((Date.now() - started) / 1000) };
  dirty.clear();
  started = Date.now();
  let stopped = false;
  for (const code of codes) {
    const now = live[code];
    if (now && !again && (await plan(file(code), d1[`${code}_lookups_${now}`])).same) continue;
    const set = now ? other(now) : "a";
    for (const role of roles(code)) {
      const target = d1[`${code}_${role}_${set}`];
      let left = stopAfter ?? Infinity;
      const stops = {
        read: target.read,
        write: async (sql) => {
          if (left-- <= 0) throw new Error("stopped");
          const written = await target.write(sql);
          row.written += written;
          return written;
        },
      };
      const steps = await plan(file(code), stops);
      row.said += steps.written;
      row.read += steps.read;
      await apply(steps, stops).catch((error) => {
        if (error.message !== "stopped") throw error;
        stopped = true;
      });
    }
    if (!stopped) {
      live[code] = set;
      row.changed.push(code);
    }
  }
  Object.assign(row, { changed: row.changed.join(" ") || (stopped ? "stopped" : "nothing"), seconds: Math.round((Date.now() - started) / 1000), stored: stored() });
  table.push(row);
  console.log(JSON.stringify(row));
  if (!stopped) same(step, Object.fromEntries(codes.map((code) => [code, file(code)])));
}

// Each database the site reads now, opened as a plain file by another program, against a file made from nothing.
function same(step, wanted) {
  const digests = readdirSync(held)
    .filter((f) => f.endsWith(".sqlite") && f !== "metadata.sqlite")
    .map((f) => {
      const db = new DatabaseSync(join(held, f), { readOnly: true });
      try {
        return [join(held, f), db.prepare("SELECT digest FROM civic_release").get()?.digest];
      } catch {
        return [f, ""];
      } finally {
        db.close();
      }
    });
  for (const code of codes) {
    const copies = digests.filter(([, digest]) => digest === digestOf(wanted[code]));
    assert.ok(copies.length >= roles(code).length, `${step}: ${code} is not whole`);
    for (const [path] of copies) {
      const out = execFileSync(process.execPath, [join(import.meta.dirname, "same.mjs"), wanted[code], path], { encoding: "utf8" });
      assert.match(out, /^the same/m, `${step} ${code}: ${out}`);
    }
  }
  console.log("   the same as filled from nothing:", codes.join(" "));
}

await publish("The first publish. Everything is new");
await publish("Once more, to fill the second set", { again: true });
await publish("Nothing changed");

change("id", town("id/boise", "id/meridian"));
await publish("One town's budget is added (Meridian, Idaho)");

change("tx", statewide("tx", "taxes-rates", [2021, 2022, 2023, 2024, 2025]));
await publish("A statewide file is added (Texas), and stopped in the middle", { stopAfter: 9 });
await publish("The same publish, started again");

change("wa", "UPDATE figures SET value=value+1 WHERE (government_id,measure_id,category,period_type,period)=(SELECT government_id,measure_id,category,period_type,period FROM figures LIMIT 1 OFFSET 500000)");
change("us", "UPDATE observations SET value=value+1 WHERE (place,measure,category,period)=(SELECT place,measure,category,period FROM observations LIMIT 1 OFFSET 3000000)");
await publish("One number is corrected in Washington and one in the national data");

change("id", gone("id/boise/budget"));
await publish("A record is removed (Boise's budget)");
const before = Object.fromEntries(codes.map((code) => [code, join(files, code + "-before.db")]));
for (const code of codes) clone(file(code), before[code]);
const was = { ...live };

change("us", "ALTER TABLE places ADD COLUMN seat TEXT");
await publish("The national data changes shape (a new column for every place)");

Object.assign(live, was);
same("Rolled back", before);
table.push({ step: "Rolled back to the release before: the site reads the other set again", changed: "us", written: 0, said: 0, read: 0, files: 0, seconds: 0, stored: stored() });
dirty.add("us");
await publish("The new shape is published again");
await publish("Nothing changed");

await mf.dispose();
const say = (n) => n.toLocaleString("en-US");
const lines = [
  "| Step | Databases that moved | Rows written | Said beforehand | Seconds writing | Stored, both sets |",
  "| --- | --- | ---: | ---: | ---: | ---: |",
  ...table.map((r) => `| ${r.step} | ${r.changed} | ${say(r.written)} | ${say(r.said)} | ${r.seconds} | ${(r.stored / 1e9).toFixed(2)} GB |`),
];
writeFileSync(resolve(work, "week.md"), lines.join("\n") + "\n");
console.log(lines.join("\n"));
