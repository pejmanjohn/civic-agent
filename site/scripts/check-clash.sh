#!/bin/bash
# Style names in src/styles/country.css are global. This asks a browser whether any of its rules land on Washington's
# older pages, outside the parts those pages share with the rest. Needs agent-browser and npm run serve. PORT changes the port.
cd "$(dirname "$0")/.." || exit 1
port="${PORT:-4321}"; bad=0
curl -sf -o /dev/null "http://127.0.0.1:$port/" || { echo "No pages on port $port. Build the site first, then: npm run serve"; exit 1; }
script="(() => { const sheet = new CSSStyleSheet(), found = new Set(); sheet.replaceSync($(node -p 'JSON.stringify(require("fs").readFileSync("src/styles/country.css", "utf8"))'));
  const shared = 'header.mast, .place-top, .place-parts > section:not(.deep1), .handoff, .onebox, .state-map, .rows3, footer, .send-this';
  const walk = (rules) => { for (const r of rules) { if (r.cssRules?.length && !r.selectorText) { walk(r.cssRules); continue; } if (!r.selectorText || /^(:root|body|:is)/.test(r.selectorText)) continue;
    for (const s of r.selectorText.split(',')) { try { if ([...document.querySelectorAll(s.replace(/::?(before|after|hover|focus-visible)/g, ''))].some((e) => !e.closest(shared))) found.add(s.trim()); } catch {} } } };
  walk(sheet.cssRules); return [...found].join('  '); })()"
export AGENT_BROWSER_SESSION="${PM_SESSION:-civic-clash}"
for page in /wa/payments /wa/payments/largest /wa/compare /wa/spending /wa/places /wa/sources /wa/answers /wa/answers/why-washington-has-a-deficit /wa/answers/police-spending /wa/spokane /wa/king-county /wa/schools/seattle /wa/districts/$(basename "$(find dist/wa/districts -name '*.html' | head -1)" .html); do
  agent-browser open "http://127.0.0.1:$port$page" >/dev/null
  found=$(printf '%s' "$script" | agent-browser eval --stdin)
  [ "$found" = '""' ] || { bad=1; echo "$page: $found"; }
done
agent-browser close >/dev/null
[ $bad = 0 ] && echo "No style of the country's pages lands on an older one"
exit $bad
