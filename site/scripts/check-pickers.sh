#!/bin/bash
# Run scripts/picker-check.js on the pages with a blank to fill in, on a wide screen and a phone.
# Needs agent-browser and a server: npm run serve
# scripts/check-pickers.sh [path ...]     PORT and PM_SESSION change the defaults
cd "$(dirname "$0")/.." || exit 1
port="${PORT:-4321}"; name="${PM_SESSION:-pm-pickers}"
pages=("$@"); [ ${#pages[@]} -eq 0 ] && pages=(/ /wa/compare /wa/answers/is-crime-going-up /wa/answers/police-spending /wa/answers/school-spending-per-student)
curl -sf -o /dev/null "http://127.0.0.1:$port/" || { echo "No pages on port $port. Build the site first, then: npm run serve"; exit 1; }
check() {
  local width=$1 session="$name-$1" bad=0 page found
  agent-browser --session "$session" set viewport "$width" 800 >/dev/null
  for page in "${pages[@]}"; do
    agent-browser --session "$session" open "http://127.0.0.1:$port$page" >/dev/null
    found=$(agent-browser --session "$session" eval --stdin < scripts/picker-check.js)
    [ "$found" = "[]" ] || { bad=1; echo "$page at $width: $found"; }
  done
  agent-browser --session "$session" close >/dev/null
  return $bad
}
check 1280 & wide=$!
check 390 & phone=$!
wait $wide; bad=$?
wait $phone || bad=1
[ $bad -eq 0 ] && echo "Every picker works on ${#pages[@]} pages"
exit $bad
