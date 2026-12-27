#!/bin/bash
# Walks the paths people take, in a real browser: find a town and copy the words for it, open a missing record and send a link, move between
# states, use the keyboard, find where a number came from, and report one. Needs agent-browser and npm run serve.
cd "$(dirname "$0")/.." || exit 1
port="${PORT:-4321}"; base="http://127.0.0.1:$port"
curl -sf -o /dev/null "http://127.0.0.1:$port/" || { echo "No pages on port $port. Build the site first, then: npm run serve"; exit 1; }
# With something that answers questions, the box offers questions. Without, it only finds places.
curl -sf -o /dev/null -X POST -H 'content-type: application/json' -d '{"q":"is crime going up in toledo ohio"}' "$base/answer" && asks=1 || asks=
mkdir -p "${TMPDIR:-/tmp}/civic-paths"; out="${TMPDIR:-/tmp}/civic-paths"; rm -f "$out"/*
b() { agent-browser --session "civic-path-$name" "$@"; }
arrive() { for _ in $(seq 40); do [ "$(js "location.pathname")" = "$1" ] && return; sleep .1; done; }
js() { b eval "$1" 2>/dev/null | sed 's/^"//; s/"$//'; }
want() { case "$2" in *"$3"*) echo "ok   $name: $1" ;; *) echo "FAIL $name: $1. Wanted \"$3\", got \"${2:0:160}\"" ;; esac; }
town() { name=$1; b set viewport "$2" 844 >/dev/null; b open "$base/" >/dev/null; b focus '#your-place' >/dev/null; b keyboard type "marfa" >/dev/null; b wait '#your-place-list li[id]' >/dev/null
  b press Enter >/dev/null; arrive "/tx/marfa"; want "lands on Marfa" "$(js 'location.pathname')" "/tx/marfa"
  want "its number can be sent" "$(js 'document.querySelector("[data-share]").dataset.share')" "/tx/marfa"
  want "one line asks for what is missing" "$(js 'document.querySelector("#line-first").textContent')" "Show me what Marfa, Texas is missing on civic.sh. Just look, and post nothing."
  js 'document.querySelector("[data-rec=audits]").click()' >/dev/null; want "another document changes the line" "$(js 'document.querySelector("#line-first").textContent')" "Show me what Marfa, Texas is missing on civic.sh, starting with audits."
  want "and the page that sends a link" "$(js 'document.querySelector("[data-send-page]").getAttribute("href")')" "/send?place=tx/marfa&record=audits"
  b open "$base/send?place=tx/marfa&record=budget&link=marfa.gov/budget" >/dev/null; b wait 300 >/dev/null; want "the page to send a link is filled in" "$(js '[document.querySelector("#send-place").value, document.querySelector("#send-record").value, document.querySelector("#send-link").value].join(" ")')" "Marfa, TX budget marfa.gov/budget"; }
header() { name=header; b set viewport 1440 900 >/dev/null; b open "$base/wa/spokane" >/dev/null; b click '#find' >/dev/null; b keyboard type "boise, id" >/dev/null; b wait '#find-list li[id]' >/dev/null; want "finds a city in another state" "$(js 'document.querySelector("#find-list").innerText')" "Boise"
  b press Escape >/dev/null; js 'const i=document.querySelector("#find"); i.value=""; i.dispatchEvent(new Event("input"))' >/dev/null; b keyboard type "zzzzqq" >/dev/null; b wait 600 >/dev/null; [ "$asks" ] || want "says so when nothing matches" "$(js 'document.querySelector("#find-list").innerText')" "No match"; }
search() { name=search; b set viewport 1440 900 >/dev/null; b open "$base/" >/dev/null
  look() { js '{ const i = document.querySelector("#your-place"); i.focus(); i.value = ""; i.dispatchEvent(new Event("input")); }' >/dev/null; b keyboard type "$1" >/dev/null; b wait 700 >/dev/null; js '[...document.querySelectorAll("#your-place-list li")].map((l) => l.innerText.replace(/\s+/g, " ")).join(" | ")'; }
  [ "$asks" ] && want "two letters offer what we can answer" "$(look "tax")" "Why is property tax going up?"
  want "a state needs no comma" "$(look "eugene oregon")" "Eugene, OR"
  want "a place and a topic" "$(look "spokane police")" "$([ "$asks" ] && echo "How much does Spokane spend on police?" || echo "Spokane, WA Police")"
  want "schools stand beside their city" "$(look "houston texas")" "Houston Independent School District"
  want "a ZIP code is answered" "$(look "99201")" "Spokane"
  want "nothing goes out while somebody types an address" "$(look "129 N 2nd St, Yakima"; js 'performance.getEntriesByType("resource").filter((r) => /2nd|129/.test(r.name)).length + " sent"')" "0 sent"
  [ "$asks" ] && return
  look "eugene budget" >/dev/null; b press Enter >/dev/null; arrive "/or/eugene"; b wait 300 >/dev/null; want "a topic goes to its line" "$(js 'document.querySelector("#line-first").textContent')" "Show me what Eugene, Oregon is missing on civic.sh, starting with the budget."; }
state() { name=state; b set viewport 390 844 >/dev/null; b open "$base/oh" >/dev/null; b focus '#your-place' >/dev/null; b keyboard type "toledo" >/dev/null; b wait '#your-place-list li[id]' >/dev/null; b press Enter >/dev/null; arrive "/oh/toledo"; want "a state finds a town in it" "$(js 'location.pathname')" "/oh/toledo"
  js 'document.querySelector(".trail a[href=\"/oh\"]").click()' >/dev/null; arrive "/oh"; want "and the way back up" "$(js 'document.querySelector("[data-name]").textContent')" "Ohio"; }
map() { name=map; b set viewport 1440 900 >/dev/null; b open "$base/" >/dev/null; js 'document.querySelector(".usmap a[href=\"/or\"]").focus()' >/dev/null; want "a state says its name to the keyboard" "$(js 'document.querySelector(".maptip").innerText')" "Oregon"; b press Enter >/dev/null; b wait 900 >/dev/null; want "Enter goes closer, to its towns" "$(js 'document.querySelector(".usmap").innerText.replace(/\s+/g, " ")')" "Portland"; }
number() { name=number; b set viewport 390 844 >/dev/null; b open "$base/wa/spokane" >/dev/null; want "police spending is on the page" "$(js 'document.querySelector("#police")?.textContent ?? ""')" "$"; want "a number leads to its official page" "$(js 'document.querySelector(".from1 a").href')" "https://"
  want "a way to say it is wrong" "$(js 'decodeURIComponent([...document.querySelectorAll("a")].find((a) => /correction/i.test(a.textContent))?.href ?? "")')" "wa/spokane"; }
# The one box for helping: a tab for each line, and one button that copies the line that shows.
help() { name=help; b set viewport 1440 900 >/dev/null; b open "$base/" >/dev/null; hear='navigator.clipboard.writeText = async (t) => { window.heard = t; }'; js "$hear" >/dev/null
  taken() { js 'document.querySelector(".ob-near").click()' >/dev/null; b wait 100 >/dev/null; js 'window.heard + " " + [...document.querySelectorAll(".onebox pre")].filter((p) => p.offsetParent).length'; }
  want "it opens on the reader's town" "$(taken)" "Show me what my town is missing on civic.sh. Just look, and post nothing. Start here: https://civic.sh/start 1"
  js 'document.querySelector(".ob-tabs [value=most]").click()' >/dev/null; want "the other tab copies the other line" "$(taken)" "Take whatever is needed most, and keep going until I stop you. Start here: https://civic.sh/keep-going 1"
  b open "$base/build" >/dev/null; js "$hear" >/dev/null; b focus '#your-place' >/dev/null; b keyboard type "marfa" >/dev/null; b wait '#your-place-list li[id]' >/dev/null; b press Enter >/dev/null; b wait 300 >/dev/null
  want "a town picked on the page for helping goes into its line" "$(js 'location.pathname') $(taken)" "/build Show me what Marfa, TX is missing on civic.sh. Just look, and post nothing."
  b open "$base/ne/monowi" >/dev/null; js "$hear" >/dev/null; js 'document.querySelector("#add details").open = true' >/dev/null; want "on a place's page it is about that place" "$(js 'document.querySelector(".ob-tabs span").innerText') $(taken)" "Monowi Show me what Monowi, Nebraska is missing on civic.sh."; }
# Only where something answers questions. SILENT=1 npm run serve is a site where nothing does.
ask() { name=ask; [ "$asks" ] || { echo "ok   ask: nothing answers questions here, so this was left out"; return; }
  b set viewport 390 844 >/dev/null; b open "$base/" >/dev/null; b wait 1200 >/dev/null
  want "the page opens on three questions we can answer" "$(js 'document.querySelectorAll(".starts [data-blank]").length')" "3"
  js 'document.querySelectorAll(".starts [data-blank]")[1].click()' >/dev/null; b wait 200 >/dev/null; want "a tap on one leaves only the town to ask" "$(js 'document.querySelector("#first").innerText.replace(/\s+/g, " ") + " " + document.querySelector("#sheet").getClientRects().length + document.activeElement.id')" "Which town? 0your-place"
  b keyboard type "toledo oh" >/dev/null; b wait '#your-place-list li[id]' >/dev/null; b press Enter >/dev/null; arrive "/oh/toledo/ask/crime"; want "and then the answer is there" "$(js 'location.pathname + " " + document.querySelector("#sheet .ans-q").innerText.replace(/\s+/g, " ")')" "/oh/toledo/ask/crime Is violent crime going up or down in Toledo"
  js 'history.back()' >/dev/null; b wait 400 >/dev/null; js 'history.back()' >/dev/null; b wait 400 >/dev/null; want "Back leads to the first screen" "$(js 'document.querySelector("#first").innerText.replace(/\s+/g, " ") + document.querySelectorAll(".starts li").length')" "America, on the record.3"
  b open "$base/" >/dev/null; b wait 500 >/dev/null
  b focus '#your-place' >/dev/null; b keyboard type "is crime going up in toledo ohio" >/dev/null; b press Enter >/dev/null; arrive "/oh/toledo/ask/crime"
  want "a question is answered in place" "$(js 'document.querySelector("#sheet .ans-q").innerText.replace(/\s+/g, " ")')" "going up or down in Toledo"; want "it has an address of its own" "$(js 'location.pathname + document.querySelectorAll("#help").length')" "/oh/toledo/ask/crime1"
  want "the line to paste is about that place" "$(js 'document.querySelector("#prompt").textContent')" "Show me what Toledo, Ohio is missing on civic.sh."; want "nothing typed is on the page" "$(js 'String(/going up in toledo ohio/i.test(document.body.innerText))')" "false"
  want "nothing typed is in an address" "$(js 'performance.getEntriesByType("resource").map((r) => r.name).filter((n) => /going|crime.*up/.test(n)).length + " of them"')" "0 of them"
  js 'document.querySelector("#nexts a").click()' >/dev/null; for _ in $(seq 40); do [ "$(js 'location.pathname')" != "/oh/toledo/ask/crime" ] && break; sleep .1; done
  want "a second question is one tap" "$(js 'location.pathname')" "/ask/"; js 'history.back()' >/dev/null; arrive "/oh/toledo/ask/crime"; want "back goes to the first" "$(js 'location.pathname')" "/oh/toledo/ask/crime"
  b open "$base/ca/fresno/ask/homeless" >/dev/null; want "what we don't have asks for exactly that" "$(js 'document.querySelector(".ans-big").innerText.replace(/\s+/g, " ") + " " + document.querySelector(".ans-add h3").innerText + " " + document.querySelector("#line-ask").textContent')" "We don’t have it yet. Help us get the answer."
  # Something we don't have, in words of their own. The page links a search in our words, says where it goes, and passes on none of theirs.
  b open "$base/" >/dev/null; b wait 500 >/dev/null; b focus '#your-place' >/dev/null; b keyboard type "do i need a permit for a hot tub in bend oregon" >/dev/null; b press Enter >/dev/null; b wait '#sheet .ans[data-kind=missing]' >/dev/null
  want "a search says where it goes" "$(js 'document.querySelector("#sheet a[href*=duckduckgo]").innerText')" "for permits, zoning and inspections, with DuckDuckGo"
  want "their own words are in no link and no address" "$(js '[...document.querySelectorAll("*")].flatMap((e) => [...e.attributes].map((a) => a.value)).concat(location.href, JSON.stringify(history.state), performance.getEntriesByType("resource").map((r) => r.name)).filter((s) => /hot(\s|%20|[+])*tub/i.test(s)).length + " of them"')" "0 of them"
  # A question without its place. The page asks where, keeps the words in its memory only, and sends them again with the town.
  # Only a server that asks back can be walked this way.
  if curl -s -X POST -H 'content-type: application/json' -d '{"q":"when is trash day"}' "$base/answer" | grep -q '"kind":"choose"'; then
  b open "$base/" >/dev/null; b wait 600 >/dev/null; b focus '#your-place' >/dev/null; b keyboard type "when is trash day" >/dev/null; b press Enter >/dev/null; b wait 1500 >/dev/null
  want "a question without its place asks where" "$(js 'document.querySelector(".opening").className + " " + document.activeElement.id')" "which your-place"
  js 'document.activeElement.blur()' >/dev/null; b wait 400 >/dev/null; b focus '#your-place' >/dev/null; b keyboard type "toledo oh" >/dev/null; b wait 900 >/dev/null; b press Enter >/dev/null; arrive "/oh/toledo/ask/trash"
  want "and answers it for the town they name" "$(js 'location.pathname')" "/oh/toledo/ask/trash"
  want "what they typed is kept nowhere" "$(js 'String([document.documentElement.outerHTML, decodeURIComponent(location.href), JSON.stringify(history.state), JSON.stringify(sessionStorage), JSON.stringify(localStorage), ...[...document.querySelectorAll("input")].map((i) => i.value)].some((s) => s.toLowerCase().includes("when is trash day")))')" "false"
  else echo "ok   ask: this server doesn't ask back where, so that was left out"; fi
  b open "$base/oh/toledo" >/dev/null; b focus '#find' >/dev/null; b keyboard type "police" >/dev/null; b press Enter >/dev/null; arrive "/oh/toledo/ask/police"; want "on a place's page the subject is enough" "$(js 'location.pathname + " " + document.querySelector("h1").innerText')" "/oh/toledo/ask/police"; }
ask > "$out/8" & help > "$out/9" & town computer 1440 > "$out/1" & town phone 390 > "$out/2" & header > "$out/3" & search > "$out/7" & state > "$out/4" & map > "$out/5" & number > "$out/6" & wait
cat "$out"/*; for s in ask help computer phone header search state map number; do agent-browser --session "civic-path-$s" close >/dev/null 2>&1; done
! grep -q FAIL "$out"/*
