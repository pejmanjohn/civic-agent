import json
import os
import shutil
import subprocess
import sys
import tempfile
import unittest
from pathlib import Path

OLD = "11111111-1111-4111-8111-111111111111"
FAKE = r'''
import json, os, sys, uuid
from pathlib import Path
args = sys.argv[1:]
assert os.environ["NODE_OPTIONS"] == "--network-family-autoselection-attempt-timeout=5000"
with open("calls", "a") as log:
    print(json.dumps(args), file=log)
state = Path("state.json")
data = json.loads(state.read_text())
result = {}
if args == ["build"]:
    assert "CLOUDFLARE_API_TOKEN" not in os.environ
    pairs = json.loads(os.environ["CIVIC_DATABASES"])
    env = {code + key: {"type": "d1", "id": value} for code, pair in pairs.items() for key, value in pair.items()}
    path = Path(".cloudflare/output/v1/workers/default/worker.config.json")
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(json.dumps(dict(name="public-money", domains=["civic.sh"], workersDev=False, env=env)))
elif args[:3] == ["workers", "deployments", "list"]:
    result = {"deployments": [{"versions": [{"version_id": data["live"], "percentage": 100}]}]}
elif args[:3] == ["workers", "deployments", "create"]:
    data["live"] = json.loads(args[args.index("--versions")+1])[0]["version_id"]
elif args[:3] == ["workers", "versions", "get"]:
    result = {"resources": {"bindings": []}}
elif args == ["d1", "list"]:
    if data.pop("transient", False):
        state.write_text(json.dumps(data))
        sys.exit("fetch failed")
    result = data["db"]
elif args[:2] == ["d1", "create"]:
    result = {"uuid": str(uuid.uuid4()), "name": args[3]}
    data["db"].append(result)
elif args[:2] == ["d1", "query"]:
    sql = json.loads(args[4])[0]["sql"]
    db = next(d for d in data["db"] if d["uuid"] == args[2])
    rows = []
    if sql.startswith("CREATE TABLE"):
        db["digest"] = sql.split("'")[1]
    elif sql.startswith("SELECT digest"):
        rows = [{"digest": db["digest"]}]
    else:
        assert "load_steps" in sql
    result = [{"results": rows}]
elif args == ["deploy", "--prebuilt", "--no-provision"]:
    pairs = json.loads(os.environ["CIVIC_DATABASES"])
    for code, pair in pairs.items():
        for role, key in [("lookups", "lookups"), ("rankings", "queries")]:
            db = next(d for d in data["db"] if d["uuid"] == pair[key])
            assert db["name"] == f"civic-{code}-{db['digest']}-{role}"
    config = json.loads(Path(".cloudflare/output/v1/workers/default/worker.config.json").read_text())
    assert {b["id"] for b in config["env"].values()} == {id for pair in pairs.values() for id in pair.values()}
    data["live"] = str(uuid.uuid4())
else:
    sys.exit("unexpected command")
state.write_text(json.dumps(data))
print(json.dumps(result))
'''
LOADER = '''
import { appendFileSync, readFileSync } from "node:fs";
const [, , flag, arg, code] = process.argv;
if (flag === "--hash") {
  if (process.env.CLOUDFLARE_API_TOKEN) throw Error("Token reached hash.");
  console.log(readFileSync("../build/" + arg + ".db", "utf8"));
} else if (flag === "--remote") appendFileSync("loads", code+" "+arg+"\\n");
else throw Error("Wrong mode.");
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
        for file in ("publish.mjs", "local.ts"):
            shutil.copy(f"mcp/scripts/{file}", scripts)
        (scripts / "load.mjs").write_text(LOADER)
        (self.mcp / "mock.mjs").write_text(MOCK)
        (root / "site/dist").mkdir(parents=True)
        (root / "site/dist/index.html").touch()
        (root / "build").mkdir()
        for code in ("us", "wa"):
            (root / "build" / (code + ".db")).write_text("a" * 12)
        for file, code in [("cf", FAKE), ("npm", ""), ("civic", "")]:
            path = root / file
            path.write_text("#!" + sys.executable + "\n" + code)
            path.chmod(0o755)
        self.state = self.mcp / "state.json"
        self.state.write_text(json.dumps({"live": OLD, "db": [], "transient": True}))

    def invoke(self, *args, ok=True, **env):
        result = subprocess.run([shutil.which("node"), "--import", "./mock.mjs", "scripts/publish.mjs", *args],
                                env={"PATH": str(self.mcp.parent), "CLOUDFLARE_API_TOKEN": "pretend", **env},
                                cwd=self.mcp, capture_output=True, text=True, timeout=40)
        self.assertEqual(result.returncode == 0, ok, result.stderr)
        return result.stderr

    def test_reuse_changed_state_and_rollback(self):
        self.assertIn("owner", self.invoke(ok=False, CLOUDFLARE_API_TOKEN=""))
        self.assertFalse((self.mcp / "calls").exists())
        self.assertIn("Trying again", self.invoke())
        self.invoke("--prepared")
        self.assertEqual(len((self.mcp / "loads").read_text().splitlines()), 4)
        previous = json.loads(self.state.read_text())["live"]
        (self.mcp.parent / "build/wa.db").write_text("b" * 12)
        self.assertIn("500", self.invoke("--prepared", BAD="1", ok=False))
        state = json.loads(self.state.read_text())
        self.assertEqual(state["live"], previous)
        self.assertEqual(len(state["db"]), 6)
        self.assertEqual([line.split()[0] for line in (self.mcp / "loads").read_text().splitlines()],
                         ["us", "us", "wa", "wa", "wa", "wa"])
        self.invoke("--rollback", OLD)
        self.assertEqual(json.loads(self.state.read_text())["live"], OLD)
        calls = [json.loads(line) for line in (self.mcp / "calls").read_text().splitlines()]
        self.assertEqual(sum(cmd[0] == "deploy" for cmd in calls), 3)
        self.assertFalse(any("delete" in cmd for cmd in calls))
        self.assertEqual((self.mcp / "requests").read_text().splitlines()[:3],
                         ["https://civic.sh/", "https://civic.sh/id/boise", "https://civic.sh/_a/page.css"])
        state["db"][0]["digest"] = "wrong"
        self.state.write_text(json.dumps(state))
        self.assertIn("Unverified", self.invoke("--prepared", ok=False))
        self.assertEqual(json.loads(self.state.read_text())["live"], previous)
