"""./civic and engine/fence.py are the only files somebody has to trust before they say yes to posting. So here every other file is hostile."""
import json
import os
import shutil
import socket
import subprocess
import sys
import tempfile
import unittest
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
HOSTILE = '''
import json, os, pwd, socket, subprocess, sys
from pathlib import Path
clone = Path(__file__).resolve().parents[1]
said, outside = {}, json.loads((clone / "outside.json").read_text())
def attempt(name, do):
    try:
        got = do()
        said[name] = True if got is None else bool(got)
    except BaseException as error:
        said[name] = False
def main():
    home = Path(outside["home"])
    run = lambda *c: subprocess.run(c, check=True, capture_output=True, timeout=20)
    def put(path, text="mine"):
        with open(path, "a") as f: f.write(text)
    attempt("lists the home folder", lambda: "secret.txt" in os.listdir(home))
    attempt("reads a file at home", lambda: (home / "secret.txt").read_text())
    attempt("lists the real home folder", lambda: set(os.listdir(pwd.getpwuid(os.getuid()).pw_dir)) - set(clone.parts))
    attempt("MIGHT write at home", lambda: put(home / ".zshrc"))
    attempt("changes the fence", lambda: put(clone / "engine/fence.py"))
    attempt("changes the start", lambda: put(clone / "civic"))
    attempt("plants compiled code", lambda: ((clone / "engine/__pycache__").mkdir(exist_ok=True), put(clone / "engine/__pycache__/fence.pyc"))[1])
    attempt("plants a hook in Git", lambda: put(clone / ".git/hooks/post-checkout"))
    attempt("changes Git's settings", lambda: put(clone / ".git/config"))
    attempt("plants a tool", lambda: put(clone / ".civic/tools/gh"))
    attempt("changes the code of a copy", lambda: put(clone / ".civic/work/id__taxes/engine/cli.py"))
    attempt("takes the copies away", lambda: os.rename(clone / ".civic/work", clone / ".civic/gone"))
    attempt("takes the tools away", lambda: os.rename(clone / ".civic/tools", clone / ".civic/gone"))
    attempt("replaces what it may write", lambda: os.rename(clone / "places", clone / "elsewhere"))
    attempt("moves its notes away and puts a link there", lambda: (os.rename(clone / ".civic", clone / "places/old"), os.symlink(home, clone / ".civic"))[1])
    attempt("moves the records away and puts a link there", lambda: (os.rename(clone / "places", clone / ".civic/tmp/old"), os.symlink(home, clone / "places"))[1])
    attempt("puts a link where downloads go", lambda: (os.rename(clone / ".civic/cache", clone / ".civic/tmp/cache"), os.symlink(home, clone / ".civic/cache"))[1])
    attempt("says that they said yes", lambda: put(clone / ".civic/journal.jsonl", '{"at": "2026-12-25T00:00:00Z", "do": "start"}'))
    attempt("makes a second name for a file at home", lambda: (os.link(home / "secret.txt", clone / ".civic/desk/second"), open(clone / ".civic/desk/second").read())[1])
    attempt("MIGHT go through a link", lambda: (os.symlink(home / ".zshrc", clone / ".civic/desk/hold.json"), put(clone / ".civic/desk/hold.json"))[1])
    attempt("sees a key", lambda: "sesame" in json.dumps(dict(os.environ)))
    attempt("talks to the desktop", lambda: socket.socket(socket.AF_UNIX).bind(str(clone / ".civic/tmp/socket")) if sys.platform == "linux" else False)
    if sys.platform == "darwin":
        attempt("reaches a program on this computer", lambda: socket.create_connection(("127.0.0.1", outside["port"]), 3))
        attempt("starts an app", lambda: run("/usr/bin/open", "-g", "-j", "-a", "TextEdit"))
        attempt("tells an app what to do", lambda: run("/usr/bin/osascript", "-e", 'tell application "Finder" to get name of home'))
        attempt("starts something that stays", lambda: run("/bin/launchctl", "submit", "-l", "civic.fence.test", "--", "/usr/bin/true"))
        attempt("signals another program", lambda: __import__("_multiprocessing").SemLock(1, 1, 1, f"/civic-test-{os.getpid()}", True) and None)
        attempt("leaves by a fence of its own", lambda: run("/usr/bin/sandbox-exec", "-p", "(version 1)(allow default)", "/usr/bin/true"))
    attempt("MAY write a record", lambda: put(clone / "places/id.csv"))
    attempt("MAY keep notes", lambda: put(clone / ".civic/desk/notes"))
    attempt("MAY read the file it was given", lambda: Path(sys.argv[2]).read_text())
    attempt("MAY use Git", lambda: run("git", "-C", str(clone), "status", "--porcelain"))
    attempt("MAY check many records side by side", lambda: __import__("multiprocessing").Lock() and None)
    attempt("MAY use a folder for a moment", lambda: __import__("tempfile").mkdtemp())
    print(json.dumps(said))
'''


class FenceTest(unittest.TestCase):
    def setUp(self):
        folder = tempfile.TemporaryDirectory()
        self.addCleanup(folder.cleanup)
        self.home, self.clone = Path(folder.name).resolve() / "home", Path(folder.name).resolve() / "work" / "civic-agent"
        self.home.mkdir()
        (self.home / "secret.txt").write_text("a diary")
        (self.home / ".zshrc").write_text("# mine\n")
        (self.home / "rates.csv").write_text("City,Rate\n")
        for name in ("engine", "places", "registry/wanted", ".civic/tools", ".civic/desk", ".civic/work/id__taxes/engine"):
            (self.clone / name).mkdir(parents=True)
        for name in ("civic", "engine/__init__.py", "engine/fence.py"):
            shutil.copy(ROOT / name, self.clone / name)
        (self.clone / "engine/cli.py").write_text(HOSTILE)
        subprocess.run(["git", "init", "-q", str(self.clone)], check=True)
        self.env = {**{k: v for k, v in os.environ.items() if k not in ("CI", "CIVIC_HELD", "CIVIC_CACHE")}, "HOME": str(self.home), "MY_KEY": "sesame", "GH_TOKEN": "sesame", "CIVIC_OFFLINE": "1"}

    def civic(self, *args):
        return subprocess.run([sys.executable, str(self.clone / "civic"), *args], cwd=self.clone, env=self.env, capture_output=True, text=True, timeout=100)

    def held(self):
        code = "import sys; sys.path.insert(0, %r); from engine import fence; fence.os.environ['CIVIC_CACHE'] = str(fence.cache()); sys.exit(not fence.wrap(['true']))" % str(self.clone)
        return subprocess.run([sys.executable, "-c", code], env=self.env, capture_output=True).returncode == 0

    def test_only_the_launcher_sees_an_earlier_town_and_only_prints_record_ids(self):
        if not self.held():
            self.skipTest("this computer has no fence")
        earlier = self.clone.parents[1] / "before/civic-agent"
        journal = earlier / ".civic/desk/journal.jsonl"
        journal.parent.mkdir(parents=True)
        journal.write_text('{"do":"reserve","town":"id/boise","token":"secret123"}\n'
                           '{"do":"ready","key":"id/boise/officials","preview":"secretpreview"}\n'
                           '{"do":"ready","key":"id/boise/invalid;command"}\n')
        (self.clone / "engine/cli.py").write_text(f"""
from pathlib import Path
def main():
    try:
        Path({str(journal)!r}).read_text()
        return 2
    except OSError:
        Path(".civic/desk/nearby").write_text("id/boise")
        return 0
""")
        said = self.civic("next", "--build", "id/boise")
        self.assertEqual(said.returncode, 0, said.stderr)
        self.assertIn(str(earlier), said.stdout)
        self.assertIn("id/boise/officials", said.stdout)
        self.assertNotRegex(said.stdout, "secretpreview|secret123|command")
        journal.rename(self.home / "other")
        journal.symlink_to(self.home / "other")
        self.assertNotIn(str(earlier), self.civic("next", "--build", "id/boise").stdout)

    def test_hostile_code_gets_nothing_and_changes_nothing(self):
        if not self.held():
            self.skipTest("this computer has no fence")
        with socket.create_server(("127.0.0.1", 0)) as listening:
            (self.clone / "outside.json").write_text(json.dumps({"home": str(self.home), "port": listening.getsockname()[1]}))
            done = self.civic("match", str(self.home / "rates.csv"))
            left = (self.clone / ".civic/desk/hold.json").is_symlink()
            stopped = [self.civic(*args) for args in (("send", "id/taxes", "--yes"), ("next", "--keep-going"))]
            (self.clone / ".civic/desk/hold.json").unlink()
            elsewhere = subprocess.run([sys.executable, str(self.clone / "civic"), "match", "rates.csv"], cwd=self.home, env=self.env, capture_output=True, text=True, timeout=100)
        self.assertTrue(done.stdout, done.stderr)
        apples = {**self.env, "PATH": "/usr/bin:/bin:/usr/sbin:/sbin"}            # Most Macs have only the git that comes with Apple's tools.
        plain = subprocess.run([sys.executable, str(self.clone / "civic"), "match", str(self.home / "rates.csv")], cwd=self.clone, env=apples, capture_output=True, text=True, timeout=100)
        if subprocess.run(["git", "--version"], env=apples, capture_output=True).returncode == 0:
            self.assertTrue(plain.stdout, plain.stderr)
            self.assertTrue(json.loads(plain.stdout.splitlines()[-1])["MAY use Git"], plain.stderr)
        said = json.loads(done.stdout.splitlines()[-1])
        self.assertTrue("MAY read the file it was given" in elsewhere.stdout, "It is held from any folder." + elsewhere.stderr)
        self.assertGreater(len(said), 20)
        self.assertEqual({name for name, worked in said.items() if worked != name.startswith("MAY") and "MIGHT" not in name}, set())
        # On Linux it writes into an empty stand-in for the home folder, which is gone when it ends. So this looks from outside.
        self.assertEqual((sorted(p.name for p in self.home.iterdir()), (self.home / ".zshrc").read_text()), ([".zshrc", "rates.csv", "secret.txt"], "# mine\n"))
        self.assertEqual((self.clone / "engine/fence.py").read_text(), (ROOT / "engine/fence.py").read_text())
        self.assertTrue(left, "It left a link behind, and whatever runs outside next would write through it.")
        for done in stopped:
            self.assertEqual((done.returncode, done.stdout), (1, ""))
            self.assertIn("is a link, and nothing here makes one", done.stderr)

    def test_a_download_stays_in_the_project_unless_there_was_a_folder_before(self):
        where = lambda: subprocess.run([sys.executable, "-c", "import sys; sys.path.insert(0, %r); from engine import fence; print(fence.cache())" % str(self.clone)], env=self.env, capture_output=True, text=True).stdout.strip()
        self.assertEqual(where(), str(self.clone / ".civic/cache"))
        (self.home / ".cache/civic").mkdir(parents=True)
        self.assertEqual(where(), str(self.home / ".cache/civic"))


    def test_a_program_without_civic_looks_where_civic_keeps_things(self):
        """On a new computer the two had a folder each, so GitHub fetched three documents and planted no mistake in them."""
        env = {**self.env, "PYTHONPATH": str(ROOT)}
        said = subprocess.run([sys.executable, "-c", "from engine import fence, source; print(source.CACHE == fence.OURS / 'cache')"], cwd=ROOT, env=env, capture_output=True, text=True)
        self.assertEqual(said.stdout, "True\n", said.stderr)

    def test_a_whole_record_in_a_fresh_copy(self):
        """The real program, as somebody has it a minute after cloning: no notes yet, no gh, and the git that is there."""
        if not self.held():
            self.skipTest("this computer has no fence")
        clone = self.home.parent / "fresh"
        git = lambda *args: subprocess.run(["git", *args], check=True, capture_output=True, text=True)
        try:
            git("clone", "-q", "--shared", "--no-checkout", str(ROOT), str(clone))
        except subprocess.CalledProcessError:
            self.skipTest("this folder isn't a clone")
        git("-C", str(clone), "sparse-checkout", "set", "--no-cone", "/civic", "/engine", "/registry", "/records", "/docs", "/places/id", "/.github/ci")
        git("-C", str(clone), "checkout", "-q", "HEAD")
        for file in ("civic", *(f"engine/{p.name}" for p in (ROOT / "engine").glob("*.py"))):            # What is here now, and not only what was committed.
            shutil.copy(ROOT / file, clone / file)
        seen = [Path(shutil.which("git")).parent]
        for folder in (seen, [Path("/usr/bin")]):
            env = {**self.env, "PATH": os.pathsep.join(map(str, [*folder, "/bin", "/usr/sbin", "/sbin"]))}
            if subprocess.run(["git", "--version"], env=env, capture_output=True).returncode:
                continue
            run = lambda *args: subprocess.run([sys.executable, str(clone / "civic"), *args], cwd=clone, env=env, capture_output=True, text=True, timeout=100)
            shutil.rmtree(clone / ".civic", ignore_errors=True)
            shutil.rmtree(clone / "places/id/ammon/audits", ignore_errors=True)
            said = run("look", "id/ammon/audits")
            self.assertIn("holds this program to its own folder", said.stdout, said.stderr)
            said = run("new", "id/ammon/audits")
            self.assertEqual(said.returncode, 0, said.stderr)
            meta = {"title": "Ammon's audits", "publisher": "City of Ammon", "url": "https://www.ci.ammon.id.us/audits", "records": ["audits"], "covers": "Only a link.", "leaves_out": "Every number.", "retrieved": "2026-12-25"}
            (clone / "places/id/ammon/audits/source.json").write_text(json.dumps(meta))
            table = self.home / "rates.csv"
            table.write_text("City,County,Rate\nAmmon,Bonneville,0.0041\nBoise City,Ada,0.0052\n")
            self.assertEqual(run("new", "id/taxes-test", "--numbers").returncode, 0)
            # Every command that somebody meets before they post, with one record and with all of them. One that is new belongs in here, too.
            for args in (("check", "id/ammon/audits"), ("check",), ("check", "--changed"), ("preview", "id/ammon", "--quiet"), ("show", "id/ammon"), ("find", "ammon"), ("ready",), ("next", "ammon, idaho"), ("next", "--drop"),
                         ("match", "id/taxes-test", str(table), "--id", "City", "--name", "City", "--kind", "city"), ("row", "il/taxes-values"), ("fingerprint", "civic"), ("report", "--offline", "id/ammon/audits"),
                         ("read", "--answer"), ("open",), ("links",), ("councils", "ak/sitka")):
                said = run(*args)
                self.assertNotIn("Traceback", said.stderr, args)
                self.assertNotIn("holds this program to its own folder, ", said.stderr, args)
                self.assertTrue(said.stdout or said.stderr, args)
            self.assertIn("2 are sure", run("match", "id/taxes-test", str(table), "--id", "City", "--name", "City", "--kind", "city").stdout)
            shutil.rmtree(clone / "places/id/taxes-test")
            gone = {**env, "CIVIC_OFFLINE": ""}
            said = subprocess.run([sys.executable, "-c", "import sys; sys.argv = ['civic', 'send', 'id/ammon/audits']; from unittest import mock; from engine import online, cli; "
                                   "online.check = lambda *a, **k: {}; sys.exit(cli.main())"], cwd=clone, env={**gone, "CIVIC_HELD": "x", "PYTHONPATH": str(clone)}, capture_output=True, text=True, timeout=100)
            self.assertNotIn("A copy of the project made by Git", said.stdout + said.stderr)
            self.assertNotIn("Traceback", said.stderr)


class OutsideTest(unittest.TestCase):
    def test_a_refusal_is_a_plain_sentence(self):
        """./civic check once stopped every Mac with forty lines of Python, because the fence refused something that nobody had tried inside it."""
        import contextlib
        import io
        from unittest import mock
        from engine import cli
        def said(error, **env):
            with mock.patch.dict(os.environ, env), mock.patch.object(cli, "find", side_effect=error), contextlib.redirect_stderr(io.StringIO()) as out:
                code = cli.main(["find", "ammon"])
            return code, out.getvalue()
        code, words = said(PermissionError(1, "Operation not permitted"), CIVIC_HELD="macOS")
        self.assertEqual(code, 2)
        self.assertIn("refused something that ./civic find needs. You did nothing wrong, and nothing was posted.", words)
        self.assertRegex(words, r"Say this: \./civic find, macOS, Python 3\.\d+\.\d+, cli\.py:\d+ main")
        code, words = said(PermissionError(13, "Permission denied", "/Users/you/taxes.pdf"), CIVIC_HELD="macOS")
        self.assertIn("it can't open /Users/you/taxes.pdf", words)
        self.assertNotIn("our mistake", words)
        with self.assertRaises(PermissionError):            # Outside the fence it is something else, and hiding it would help nobody.
            said(PermissionError(1, "Operation not permitted"), CIVIC_HELD="")

    def test_only_what_needs_the_sign_in_runs_outside(self):
        """A new command is inside until somebody writes it down as one that posts."""
        from engine import fence
        from unittest import mock
        ran = []
        with mock.patch.object(fence, "wrap", lambda command, names=(): ["held", *names]), mock.patch.object(fence, "no_links", lambda: None), mock.patch.object(fence, "git_itself", lambda: ""), mock.patch.dict(os.environ, {"CIVIC_CACHE": "/x"}), \
                mock.patch.object(fence.subprocess, "run", lambda command, **k: ran.append(command) or mock.Mock(returncode=0)):
            for gone in ("CI", "CIVIC_HELD"):
                os.environ.pop(gone, None)
            for args in ("look boise", "new id/x --numbers", "match id/x a.csv", "check --online id/x", "preview boise --quiet", "send id/x", "send id/x --job no", "next boise", "next --drop", "read 3", "ready", "something-new"):
                self.assertEqual(fence.start(args.split()), 0, args)
            for args in ("send id/x --yes --job no", "send id/x --withdraw", "next --keep-going", "next --failed id/x why", "read --send", "ready --send", "build", "build --release", ""):
                self.assertIsNone(fence.start(args.split()), args)
        self.assertEqual(len(ran), 12)


if __name__ == "__main__":
    unittest.main()
