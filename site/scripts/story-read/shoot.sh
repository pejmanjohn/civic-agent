#!/bin/bash
# shoot.sh <slug> <folder>: every slide as a phone shows it, questions before their answers, and headlines.md
# Needs agent-browser and a server on a fresh build: npm run serve      PORT changes the default
slug=${1:?slug}; out=${2:?folder}; url="http://127.0.0.1:${PORT:-4321}/stories/$slug"; root=$(cd "$(dirname "$0")/../../.." && pwd); mkdir -p "$out"
one() {
  s=story-read-$1
  agent-browser --session $s set viewport 390 760 >/dev/null; agent-browser --session $s set device scale 2 >/dev/null 2>&1
  agent-browser --session $s open "$url#$1" >/dev/null; agent-browser --session $s wait 3600 >/dev/null
  if agent-browser --session $s eval "!!document.querySelector('.asking')" | grep -q true; then
    agent-browser --session $s screenshot "$out/$1-question.png" >/dev/null
    agent-browser --session $s eval "document.querySelector('[data-go=\"1\"]').click()" >/dev/null; agent-browser --session $s wait 5200 >/dev/null
  fi
  agent-browser --session $s screenshot "$out/$1.png" >/dev/null; agent-browser --session $s close >/dev/null
}
python3 - "$root/build/answers/$slug.json" "$out/headlines.md" <<'P'
import json, re, sys
a = json.load(open(sys.argv[1])); f = a["figures"]
say = lambda t: re.sub(r"\{(\w+)\}", lambda m: f[m[1]]["display"], t)
# On these two slides the amount is larger than the headline, so people who skim see it too.
big = lambda s: f" (and in giant type under it) {f[s['figure']]['display']} {say(s['label'])}" if s["show"] in ("level", "short") else ""
open(sys.argv[2], "w").write("\n".join(say(s["head"]) + big(s) for s in a["story"]["slides"]))
P
n=$(wc -l < "$out/headlines.md"); n=$((n + 1))
for ((i = 1; i <= n; i += 5)); do for ((k = i; k < i + 5 && k <= n; k++)); do one $k & done; wait; done
ls "$out"
