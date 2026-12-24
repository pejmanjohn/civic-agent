#!/bin/bash
# What has to pass before a push. A local pre-push hook can call this. GitHub runs the same and more.
set -euo pipefail
cd "$(dirname "$0")/.."
# A hook runs with Git pointed at this repository. The tests make their own.
unset $(git rev-parse --local-env-vars)
python3 -I registry/test_registry.py
python3 -I records/test_records.py
python3 -m unittest discover -s engine/tests
python3 civic check
echo "All gates pass."
