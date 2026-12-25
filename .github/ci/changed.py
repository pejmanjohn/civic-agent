"""Which tests a change to the shared code needs. This runs on the pull request's own copy, without a secret, so nothing here has to be trusted."""
import os
import subprocess

ENGINE = {"engine", "registry", "records", "civic"}


def needs(names):
    parts = [n.split("/") for n in names]
    shared = {p[0] for p in parts if p[0] != "places" or {"answers", "stories"}.intersection(p[2:-1])}
    engine = bool(shared & ENGINE)
    # contribution.py leaves a maintainer's records to these jobs when shared files change with them, whichever files those are.
    records = bool(shared) and any(p[0] == "places" and not {"answers", "stories"}.intersection(p[2:-1]) for p in parts)
    return {"extract": not shared and any(p[-1] == "extract.py" for p in parts), "ci": ".github" in shared or "mcp/scripts/publish.mjs" in names,
            "engine": engine, "pages": engine or records or bool(shared & {"site", "places"}), "mcp": engine or bool(shared & {"mcp", "evals"})}


if __name__ == "__main__":
    changed = subprocess.check_output(["git", "diff", "--name-only", "--no-renames", "-z", "HEAD^1", "HEAD"]).decode().split("\0")[:-1]
    with open(os.environ["GITHUB_OUTPUT"], "a") as output:
        print("\n".join(f"{name}=yes" for name, needed in needs(changed).items() if needed), file=output)
