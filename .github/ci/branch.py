"""The two branches that workflows write: `live`, replaced each time, and `ledger`, only ever added to. Git isn't counted against the 1,000 requests an hour,
but GitHub asks for no more than 6 pushes a minute, so one job writes and it pushes once for everything it did."""
import base64
import os
import random
import subprocess
import tempfile
import time
from pathlib import Path

BOT = "41898282+github-actions[bot]@users.noreply.github.com"


def remote():
    return f"{os.environ.get('GITHUB_SERVER_URL', 'https://github.com')}/{os.environ['GITHUB_REPOSITORY']}.git"


def git(folder, *args, ok=(0,), token=False):
    env = {**os.environ, "GIT_TERMINAL_PROMPT": "0", "GIT_AUTHOR_NAME": "civic.sh", "GIT_COMMITTER_NAME": "civic.sh",
           "GIT_AUTHOR_EMAIL": BOT, "GIT_COMMITTER_EMAIL": BOT}
    if token and os.environ.get("GH_TOKEN"):
        # In the environment and not in the command, where any other program on the computer could read it.
        key = base64.b64encode(f"x-access-token:{os.environ['GH_TOKEN']}".encode()).decode()
        env.update(GIT_CONFIG_COUNT="1", GIT_CONFIG_KEY_0="http.extraheader", GIT_CONFIG_VALUE_0=f"AUTHORIZATION: basic {key}")
    done = subprocess.run(["git", "-C", str(folder), *args], env=env, stdout=subprocess.PIPE, stderr=subprocess.PIPE, timeout=120)
    if done.returncode not in ok:
        raise OSError(f"git {args[0]} failed: {done.stderr.decode(errors='replace')[-300:]}")
    return done


def tip(name):
    """The newest commit of a branch, or "" when it isn't there yet."""
    return git(".", "ls-remote", remote(), f"refs/heads/{name}", token=True).stdout.decode().partition("\t")[0]


def fetch(name, folder):
    """The newest commit of a branch, with none of its files written out yet. See files()."""
    git(folder, "init", "-q", "-b", name)
    git(folder, "remote", "add", "origin", remote())
    if tip(name):
        git(folder, "fetch", "-q", "--depth=1", "--no-tags", "--filter=blob:none", "origin", f"+refs/heads/{name}:refs/remotes/origin/{name}", token=True)
        git(folder, "update-ref", "HEAD", f"refs/remotes/origin/{name}")
        git(folder, "read-tree", "HEAD")
    return Path(folder)


def listed(folder):
    """The names of all its files."""
    return git(folder, "ls-files", "-z").stdout.decode().split("\0")[:-1]


def files(folder, names):
    """Write these files out, and get them from GitHub in one go. The ones that aren't there are left out."""
    there = set(listed(folder))
    wanted = [n for n in dict.fromkeys(names) if n in there and not (Path(folder) / n).exists()]
    for n in range(0, len(wanted), 500):
        git(folder, "checkout", "-q", "HEAD", "--", *wanted[n:n + 500], token=True)
    return Path(folder)


def save(name, folder, message, alone=False):
    """Push the files that were written out. False when somebody else pushed first. alone=True keeps no history, and only what is in the folder."""
    if alone:
        git(folder, "read-tree", "--empty")
    git(folder, "add", "-f", "--ignore-removal", ".")
    if alone:
        tree = git(folder, "write-tree").stdout.decode().strip()
        commit = git(folder, "commit-tree", tree, "-m", message).stdout.decode().strip()
        git(folder, "push", "-q", "--force", remote(), f"{commit}:refs/heads/{name}", token=True)
        return True
    if git(folder, "rev-parse", "-q", "--verify", "HEAD", ok=(0, 1)).returncode == 0 and git(folder, "diff", "--cached", "--quiet", ok=(0, 1)).returncode == 0:
        return True
    git(folder, "commit", "-q", "-m", message)
    return git(folder, "push", "-q", remote(), f"HEAD:refs/heads/{name}", ok=(0, 1), token=True).returncode == 0


def add(name, message, change, tries=10):
    """Read the branch, let `change` decide and write, and push. Starts over from the newest files when somebody else was faster."""
    for n in range(tries):
        with tempfile.TemporaryDirectory() as folder:
            said = change(fetch(name, folder))
            if save(name, folder, message):
                return said
        time.sleep(random.uniform(0.2, 1 + n))
    raise OSError(f"The branch {name} was too busy.")
