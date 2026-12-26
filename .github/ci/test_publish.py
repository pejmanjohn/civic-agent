import json
import os
import shutil
import subprocess
import sys
import tempfile
import unittest
from pathlib import Path

OLD = "11111111-1111-4111-8111-111111111111"
# Stands in for Cloudflare's command line. Each database is a SQLite file, so the publisher's own SQL runs.
FAKE = r'''
import json, os, sqlite3, sys, uuid
from pathlib import Path
args = sys.argv[1:]
assert os.environ["NODE_OPTIONS"] == "--network-family-autoselection-attempt-timeout=5000"
with open("calls", "a") as log:
    print(json.dumps(args), file=log)
state = Path("state.json")
data = json.loads(state.read_text())
result = {}
config = Path(".cloudflare/output/v1/workers/default/worker.config.json")
if args == ["build"]:
    assert "CLOUDFLARE_API_TOKEN" not in os.environ
    pairs = json.loads(os.environ["CIVIC_DATABASES"])
    env = {("DB_" if key == "lookups" else "ANALYTICS_") + code: {"type": "d1", "id": value} for code, pair in pairs.items() for key, value in pair.items()}
    env["RELEASE"] = {"type": "text", "value": os.environ["CIVIC_RELEASE"]}
    config.parent.mkdir(parents=True, exist_ok=True)
    config.write_text(json.dumps(dict(name="public-money", domains=["civic.sh"], workersDev=False, env=env)))
elif args[:3] == ["workers", "deployments", "list"]:
    result = {"deployments": [{"versions": [{"version_id": data["live"], "percentage": 100}]}]}
elif args[:3] == ["workers", "deployments", "create"]:
    data["live"] = json.loads(args[args.index("--versions")+1])[0]["version_id"]
elif args[:3] == ["workers", "versions", "get"]:
    result = {"bindings": data["versions"].get(args[3], [])}
elif args == ["d1", "list"]:
    if data.pop("transient", False):
        state.write_text(json.dumps(data))
        sys.exit("fetch failed")
    result = data["db"]
elif args[:2] == ["d1", "create"]:
    result = {"uuid": str(uuid.uuid4()), "name": args[3], "created_at": "2026-12-25T00:00:%02d" % len(data["db"]), "file_size": 1}
    data["db"].append(result)
elif args[:2] == ["d1", "insights"]:
    result = [{"rows_written": data.get("used", 0)}]
elif args[:2] in (["d1", "query"], ["d1", "raw"]):
    batch = json.loads(Path(args[4]).read_text())
    db = sqlite3.connect(args[2] + ".sqlite", isolation_level=None)
    db.execute("PRAGMA foreign_keys=ON")
    db.execute("BEGIN")
    result = []
    for one in batch:
        before = db.total_changes
        cursor = db.execute(one["sql"], one.get("params", []))
        rows = [list(row) for row in cursor.fetchall()]
        meta = {"rows_read": len(rows), "rows_written": db.total_changes - before}
        result.append({"results": {"rows": rows} if args[1] == "raw" else rows, "meta": meta})
    db.execute("COMMIT")
elif args == ["deploy", "--prebuilt", "--no-provision"]:
    pairs = json.loads(os.environ["CIVIC_DATABASES"])
    env = json.loads(config.read_text())["env"]
    assert {b["id"] for b in env.values() if b["type"] == "d1"} == {id for pair in pairs.values() for id in pair.values()}
    assert env["RELEASE"]["value"] == os.environ["CIVIC_RELEASE"]
    # The databases come first: each one the new server will read holds this release already.
    for name, b in env.items():
        if b["type"] == "d1":
            marks = [row[0] for row in sqlite3.connect(b["id"] + ".sqlite").execute("SELECT digest FROM civic_release")]
            assert json.loads(os.environ["CIVIC_RELEASE"])[name[-2:]] in marks, name
    data["live"] = str(uuid.uuid4())
    data["versions"][data["live"]] = [{"name": name, "type": "plain_text" if b["type"] == "text" else b["type"], "id": b.get("id"), "text": b.get("value")} for name, b in env.items()]
else:
    sys.exit("unexpected command")
state.write_text(json.dumps(data))
print(json.dumps(result))
'''
# Stands in for the loader: one table whose rows are the lines of the build's file. The token must never reach it.
LOADER = '''
import { readFileSync, rmSync } from "node:fs";
import { DatabaseSync } from "node:sqlite";
import { seal } from "./sync.mjs";
const [, , flag, code, path] = process.argv;
if (flag !== "--file") throw Error("Wrong mode.");
if (process.env.CLOUDFLARE_API_TOKEN) throw Error("Token reached the loader.");
rmSync(path, { force: true });
const db = new DatabaseSync(path);
db.exec("CREATE TABLE lines(n INTEGER PRIMARY KEY, said TEXT)");
readFileSync("../build/" + code + ".db", "utf8").split("\\n").forEach((said, n) => db.prepare("INSERT INTO lines VALUES (?,?)").run(n, said));
db.close();
console.log(seal(path));
'''
MOCK = '''
import { appendFileSync } from "node:fs";
globalThis.fetch = async url => {
  appendFileSync("requests", url+"\\n");
  if (url.includes("grads.") && process.env.BAD) return new Response("", {status: 500});
  return new Response(url.endsWith("/mcp") ? '{"result":{"tools":[{"name":"place"}]}}' : '<html>Washington<link rel="stylesheet" href="/_a/page.css">');
};
'''


class Release(unittest.TestCase):
    def setUp(self):
        self.tmp = tempfile.TemporaryDirectory()
        self.addCleanup(self.tmp.cleanup)
        root = Path(self.tmp.name)
        self.mcp = root / "mcp"
        scripts = self.mcp / "scripts"
        scripts.mkdir(parents=True)
        for file in ("publish.mjs", "local.ts", "sync.mjs", "numbers.mjs", "reads.mjs"):
            shutil.copy(f"mcp/scripts/{file}", scripts)
        (self.mcp / "src").mkdir()
        (self.mcp / "src/index.ts").write_text('export const sql = "SELECT said FROM lines WHERE n=?";')
        (scripts / "load.mjs").write_text(LOADER)
        (self.mcp / "mock.mjs").write_text(MOCK)
        (root / "site/dist").mkdir(parents=True)
        (root / "site/dist/_a").mkdir()
        (root / "site/dist/index.html").write_text('<html>Washington<link rel="stylesheet" href="/_a/page.css">')
        (root / "site/dist/_a/page.css").touch()
        (root / "build").mkdir()
        for code in ("us", "wa"):
            (root / "build" / (code + ".db")).write_text("one\ntwo\nthree")
        for file, code in [("cf", FAKE), ("npm", ""), ("civic", "")]:
            path = root / file
            path.write_text("#!" + sys.executable + "\n" + code)
            path.chmod(0o755)
        self.state = self.mcp / "state.json"
        self.state.write_text(json.dumps({"live": OLD, "db": [], "versions": {}, "transient": True}))

    def invoke(self, *args, ok=True, **env):
        result = subprocess.run([shutil.which("node"), "--import", "./mock.mjs", "scripts/publish.mjs", *args],
                                env={"PATH": str(self.mcp.parent), "CLOUDFLARE_API_TOKEN": "pretend", "CIVIC_LOOK_PAUSE": "5", **env},
                                cwd=self.mcp, capture_output=True, text=True, timeout=120)
        self.assertEqual(result.returncode == 0, ok, result.stderr)
        return result.stdout + result.stderr

    def calls(self):
        return [json.loads(line) for line in (self.mcp / "calls").read_text().splitlines()]

    def written(self, since=0):
        """The databases that got a request that may write, in order."""
        return [cmd[2] for cmd in self.calls()[since:] if cmd[:2] == ["d1", "query"]]

    def test_only_what_changed_is_written_and_never_where_the_site_reads(self):
        self.assertIn("owner", self.invoke(ok=False, CLOUDFLARE_API_TOKEN=""))
        self.assertFalse((self.mcp / "calls").exists())
        self.assertIn("Trying again", self.invoke())
        state = json.loads(self.state.read_text())
        names = sorted(d["name"] for d in state["db"])
        self.assertEqual(names, ["civic-us-1", "civic-us-2", "civic-wa-1", "civic-wa-2"])
        first = state["live"]
        reads = {b["id"] for b in state["versions"][first] if b["type"] == "d1" and b["name"] != "LIVE"}

        # Nothing changed: the site is published again, and no database gets a request that could write.
        mark = len(self.calls())
        self.assertIn("Nothing to write", self.invoke("--prepared"))
        self.assertEqual(self.written(mark), [])
        previous = json.loads(self.state.read_text())["live"]

        # Washington changes and the release fails its check. Its new rows went into databases nobody reads.
        (self.mcp.parent / "build/wa.db").write_text("one\ntwo\nthree, corrected")
        self.invoke("--prepare")
        mark = len(self.calls())
        self.assertIn("500", self.invoke("--prepared", BAD="1", ok=False))
        state = json.loads(self.state.read_text())
        self.assertEqual(state["live"], previous)
        self.assertEqual(len(state["db"]), 6)
        self.assertFalse(set(self.written(mark)) & reads, "a database the site reads was written to")
        self.assertEqual({next(d["name"] for d in state["db"] if d["uuid"] == id) for id in self.written(mark)}, {"civic-wa-3", "civic-wa-4"})

        self.invoke("--rollback", OLD)
        self.assertEqual(json.loads(self.state.read_text())["live"], OLD)
        calls = self.calls()
        self.assertEqual(sum(cmd[0] == "deploy" for cmd in calls), 3)
        self.assertFalse(any("delete" in cmd for cmd in calls))
        self.assertEqual((self.mcp / "requests").read_text().splitlines()[:3],
                         ["https://civic.sh/", "https://civic.sh/id/boise", "https://civic.sh/_a/page.css?look=1"])

        # Past what the plan includes, nothing is written until the owner says so.
        state["used"] = 50_000_000
        state["live"] = previous
        self.state.write_text(json.dumps(state))
        (self.mcp.parent / "build/wa.db").write_text("one\ntwo\nthree, corrected again")
        self.invoke("--prepare")
        mark = len(self.calls())
        said = self.invoke("--prepared", ok=False)
        self.assertIn("Not published", said)
        self.assertEqual(self.written(mark), [])
        self.assertEqual(json.loads(self.state.read_text())["live"], previous)
