#!/bin/bash
# What has to pass before a push. A local pre-push hook can call this. GitHub runs the same and more.
set -euo pipefail
cd "$(dirname "$0")/.."
# A hook runs with Git pointed at this repository. The tests make their own.
unset $(git rev-parse --local-env-vars)
python3 -I registry/test_registry.py
python3 -I records/test_records.py
# These don't depend on each other, so they run side by side.
logs=$(mktemp -d)
trap 'rm -rf "$logs"' EXIT
python3 scripts/side_by_side.py engine/tests 4 > "$logs/engine tests" 2>&1 & tests=$!
python3 scripts/side_by_side.py .github/ci 5 > "$logs/comment and publishing tests" 2>&1 & ci=$!
python3 civic check > "$logs/every source" 2>&1 & sources=$!
types=""     # A fast build of the website doesn't look at types, and GitHub does. Without its packages there is nothing to run.
if test -d site/node_modules; then (cd site && npx --no-install astro check) > "$logs/types of the website" 2>&1 & types=$!; fi
failed=0
wait $tests || { cat "$logs/engine tests"; failed=1; }
wait $ci || { cat "$logs/comment and publishing tests"; failed=1; }
wait $sources || { cat "$logs/every source"; failed=1; }
test -z "$types" || wait $types || { cat "$logs/types of the website"; failed=1; }
# How many planted mistakes the checks catch. It takes four processors by itself, and skips sources that aren't here.
python3 -I engine/tests/mutations.py || failed=1
test $failed = 0 && echo "All gates pass."
