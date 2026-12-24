#!/bin/bash
# Run scripts/layout-check.js on every page given, or on every page in dist outside the big folders,
# at five widths. Needs agent-browser and a server: npm run serve
# scripts/check-layout.sh [path ...]     DIST, PORT, WIDTHS and PM_SESSION change the defaults
cd "$(dirname "$0")/.." || exit 1
port="${PORT:-4321}"; session="${PM_SESSION:-pm-layout}"; bad=0 dist="${DIST:-dist}"
pages=("$@")
[ ${#pages[@]} -eq 0 ] && while IFS= read -r f; do pages+=("/$(echo "${f#"$dist"/}" | sed 's/index\.html$//; s/\.html$//')"); done < <(find "$dist" -maxdepth 1 -name '*.html'; find "$dist/answers" "$dist/sources" -name '*.html')
for width in ${WIDTHS:-1440 1024 820 390 320}; do
  agent-browser --session "$session" set viewport "$width" 900 >/dev/null
  for page in "${pages[@]}"; do
    code=$(curl -s -o /dev/null -w '%{http_code}' "http://127.0.0.1:$port$page")
    [ "$code" = 200 ] || { bad=$((bad + 1)); echo "$page at $width: answered $code, so there is no page to check"; continue; }
    agent-browser --session "$session" open "http://127.0.0.1:$port$page" >/dev/null
    agent-browser --session "$session" eval 'document.fonts.ready.then(() => 1)' >/dev/null
    found=$(agent-browser --session "$session" eval --stdin < scripts/layout-check.js)
    [ "$found" = "[]" ] || { bad=$((bad + 1)); echo "$page at $width: $found"; }
  done
done
agent-browser --session "$session" close >/dev/null
[ $bad -eq 0 ] && echo "No layout problems on ${#pages[@]} pages" || { echo "$bad with problems"; exit 1; }
