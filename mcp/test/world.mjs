import { readFileSync } from "node:fs";
import { DatabaseSync } from "node:sqlite";
import { liveTables } from "../scripts/local.ts";
import { indexNames } from "../scripts/names.mjs";
import { next } from "../src/next.ts";

export const minute = 60000;
export const day = 24 * 60 * minute;
/** Enough of D1 for the real handler to run here, where the clock can move. */
export function d1(db) {
  const kept = new Map();
  const prepare = (sql, args = []) => {
    const statement = () => kept.get(sql) ?? kept.set(sql, db.prepare(sql)).get(sql);
    const all = async () => {
      const before = db.prepare("SELECT total_changes() n").get().n;
      const results = statement().all(...args);
      return { results, meta: { changes: db.prepare("SELECT total_changes() n").get().n - before } };
    };
    return {
      bind: (...given) => prepare(sql, given),
      all,
      first: async () => (await all()).results[0] ?? null,
      run: all,
    };
  };
  return {
    prepare,
    batch: async (list) => {
      const done = [];
      for (const s of list) done.push(await s.all());
      return done;
    },
  };
}
/** The code keeps what it read of the lists, as it does between two releases. So every world here shares them, and a test that
    changes something in them puts it back. */
const files = new Map();
const nationals = new Map();
/** The national database, with the index of names that loading it adds. */
function national(path) {
  if (nationals.has(path)) return nationals.get(path);
  const db = new DatabaseSync(":memory:");
  db.prepare("ATTACH ? AS us").run(path);
  if (!db.prepare("SELECT 1 FROM us.sqlite_schema WHERE name='name_index'").get())
    indexNames(db, db.prepare("SELECT id,name,kind,population FROM places").all().map(Object.values));
  nationals.set(path, db);
  return db;
}
const parent = (id) => id.slice(0, id.lastIndexOf("/"));
const firsts = new Map();
/** One pretend civic.sh, with its own clock, its own GitHub and its own database. `assets` has the lists the build wrote.
    The question that comes before all others is left out, because it would hide what most tests are about. `first` puts it in. */
export function world({ assets = ".local/assets", us = ".local/us.db", reads = 40, first = false } = {}) {
  const live = new DatabaseSync(":memory:");
  for (const sql of liveTables) live.exec(sql);
  const w = {
    at: Date.parse("2026-12-26T00:00:00Z"),
    live,
    /** What the build wrote, to read and to change. */
    file: (path) => {
      if (!files.has(path)) {
        let data;
        try {
          data = JSON.parse(readFileSync(assets + path, "utf8"));
        } catch {
          // Most small places have no card in the made-up country.
        }
        // The made-up country has one published record. A reader needs more to go through.
        if (data?.reads?.length === 1)
          for (let i = 0; i < reads; i++) data.reads.push({ ...data.reads[0], id: "id/boise/budget-" + i });
        files.set(path, data);
      }
      return files.get(path);
    },
    pulls: new Map(),
    merged: new Map(),
    rows: new Map(),
    github: { at: 0, now: [], new: [] },
    limited: new Map(),
  };
  w.index = w.file("/wanted/keep/index.json");
  if (!firsts.has(w.index)) firsts.set(w.index, [...w.index.first]);
  w.index.first.splice(0, Infinity, ...(first ? firsts.get(w.index) : []));
  w.env = {
    lost: async () => new Set(),
    LIVE: d1(live),
    DB_us: d1(national(us)),
    LIVE_FILE: "https://example.org/live.json",
    ASSETS: {
      fetch: async (path) => {
        const data = w.file(new URL(path).pathname);
        return { ok: !!data, json: async () => data };
      },
    },
    HOLDS: { limit: async () => ({ success: true }) },
    ASKS: { limit: async () => ({ success: true }) },
    LINKS: { limit: async () => ({ success: true }) },
    LINK_NETWORKS: { limit: async () => ({ success: true }) },
  };
  w.ctx = { waitUntil: () => {} };
  const cache = new Map();
  globalThis.caches = {
    default: {
      match: async ({ url }) =>
        cache.get(url)?.until > w.at ? { json: async () => cache.get(url).data } : undefined,
      put: async ({ url }, response) => cache.set(url, { until: w.at + minute, data: await response.json() }),
    },
  };
  Date.now = () => w.at;
  const iso = (at) => new Date(at).toISOString();
  // The workflow writes its file every five minutes.
  globalThis.fetch = async () => {
    if (w.at - w.github.at > 5 * minute)
      w.github = {
        at: w.at,
        now: [...w.pulls].map(([id, p]) => ({
          id,
          place: parent(id),
          name: "A place",
          record: id.split("/").at(-1).split("-")[0],
          step: p.step === "sent" && w.at - p.at > 2 * minute ? (p.step = "checked") : p.step,
          since: iso(p.at),
          pull: p.number,
          wanted: p.wanted,
        })),
        new: [...w.merged].map(([id, m]) => ({
          id,
          name: "A place",
          wanted: m.wanted,
          steps: { sent: iso(m.sent ?? m.at), read: m.read ? iso(m.read) : null, merged: iso(m.at) },
        })),
      };
    const lately = [...w.pulls.values(), ...w.merged.values(), ...w.rows.values()];
    const sent_7d = lately.filter((p) => (p.sent ?? p.at) > w.at - 7 * day).length;
    const counts = { lit: 0, states: 0, sources: 0, people: 0, sent_7d, merged_7d: 0, hours_to_merge: null };
    const rows = [...w.rows].map(([id, r]) => ({ id, merged: iso(r.at) }));
    const said = { at: iso(w.at), counts, now: w.github.now, new: w.github.new, fixed: [], rows, readers_wanted: 0 };
    return { ok: true, json: async () => said };
  };
  const get = async (path) =>
    (await next(new Request("https://civic.sh" + path), w.env, w.ctx, "10.0.0.1")).json();
  /** Somebody opens the address of one thing, such as or/eugene/budget. */
  w.openAt = (path) => get("/next/" + path);
  /** One person asks. */
  w.next = (query = "") => get("/next?" + query);
  /** A loop asks. */
  w.ask = (query = "") => get("/next?keep=1" + query);
  /** What ./civic new and ./civic read tell civic.sh. */
  w.begin = ({ id, token }) => get(`/next?token=${token}&begun=${id}`);
  return w;
}

const real = { now: Date.now, fetch: globalThis.fetch };
export const back = () => {
  Date.now = real.now;
  globalThis.fetch = real.fetch;
  delete globalThis.caches;
};
