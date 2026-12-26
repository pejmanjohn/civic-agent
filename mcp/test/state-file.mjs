import { DatabaseSync } from "node:sqlite";

/** A made-up file of one state, with only what a test puts into it: `measures` are [id, label, unit, definition], and `figures` are
    [place, measure, category, period, value]. */
export function file(state, measures, figures, notes = []) {
  const db = new DatabaseSync(":memory:");
  db.exec(`CREATE TABLE sources(id TEXT,publisher TEXT,url TEXT); CREATE TABLE measures(id TEXT,label TEXT,unit TEXT,definition TEXT,source_id TEXT);
    CREATE TABLE figures(government_id TEXT,measure_id TEXT,category TEXT,period_type TEXT,period TEXT,value REAL,status TEXT,data_through TEXT DEFAULT '');
    CREATE TABLE notes(government_id TEXT,measure_id TEXT,category TEXT,period TEXT,kind TEXT,note TEXT)`);
  db.prepare("INSERT INTO sources VALUES(?,?,?)").run(state, "The state", "https://example.org");
  for (const m of measures) db.prepare("INSERT INTO measures VALUES(?,?,?,?,?)").run(...m, state);
  for (const f of figures)
    db.prepare("INSERT INTO figures VALUES(?,?,?,'fiscal_year',?,?,'final','')").run(...f);
  for (const n of notes) db.prepare("INSERT INTO notes VALUES(?,?,?,?,?,'')").run(...n);
  const prepare = (sql, args = []) => {
    const all = async () => ({ results: db.prepare(sql).all(...args) });
    return {
      bind: (...a) => prepare(sql, a),
      all,
      first: async (c) => (await all()).results[0]?.[c] ?? null,
    };
  };
  return { prepare, batch: (list) => Promise.all(list.map((s) => s.all())) };
}
