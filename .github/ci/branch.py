"""The two branches that workflows write: `live`, replaced each time, and `ledger`, only ever added to. Git isn't counted against the 1,000 requests an hour."""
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


def fetch(name, folder):
    """The newest files of a branch. An empty folder when the branch isn't there yet."""
    git(folder, "init", "-q", "-b", name)
    if git(folder, "ls-remote", "--exit-code", "--heads", remote(), name, ok=(0, 2), token=True).returncode == 0:
        git(folder, "fetch", "-q", "--depth=1", "--no-tags", remote(), f"refs/heads/{name}", token=True)
        git(folder, "reset", "-q", "--hard", "FETCH_HEAD")
    return Path(folder)


def save(name, folder, message, alone=False):
    """Push what is in the folder. False when somebody else pushed first. alone=True keeps no history."""
    git(folder, "add", "-A")
    if alone:
        tree = git(folder, "write-tree").stdout.decode().strip()
        commit = git(folder, "commit-tree", tree, "-m", message).stdout.decode().strip()
        git(folder, "push", "-q", "--force", remote(), f"{commit}:refs/heads/{name}", token=True)
        return True
    if git(folder, "diff", "--cached", "--quiet", ok=(0, 1)).returncode == 0:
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
