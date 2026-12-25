#!/bin/bash
# Run scripts/layout-check.js on every page given, or on the main pages, the answers and the sources in dist,
# at five widths. Needs agent-browser and a server: npm run serve
# scripts/check-layout.sh [path ...]     DIST, PORT, WIDTHS and PM_SESSION change the defaults
cd "$(dirname "$0")/.." || exit 1
port="${PORT:-4321}"; session="${PM_SESSION:-pm-layout}"; bad=0 dist="${DIST:-dist}"
pages=("$@")
[ ${#pages[@]} -eq 0 ] && while IFS= read -r f; do pages+=("/$(echo "${f#"$dist"/}" | sed 's/index\.html$//; s/\.html$//')"); done < <(find "$dist" -maxdepth 1 -name '*.html' ! -name '??.html' ! -name _place.html ! -name _who.html; printf '%s\n' wa wa/spending wa/places wa/compare wa/payments wa/payments/largest wa/spokane wa/king-county wa/schools/seattle or tx pr | sed "s#^#$dist/#; s#\$#.html#"; find "$dist/records" "$dist/wa/answers" "$dist/us" -name '*.html'; find "$dist/wa" -maxdepth 1 -name '*-*.html' | grep -E "/(about|audits|budget|elections|laws|lawsuits|meetings|officials|payments|results|services|spending|taxes)-")
[ ${#pages[@]} -eq 0 ] && { echo "There are no pages in $dist. Build the site first: npm run build"; exit 1; }
curl -s -o /dev/null "http://127.0.0.1:$port/" || { echo "Nothing answers on port $port. Build the site first, then: npm run serve"; exit 1; }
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
