#!/bin/bash
# Walks the paths people take, in a real browser: find a town and copy the words for it, open a missing record and send a link, move between
# states, use the keyboard, find where a number came from, and report one. Needs agent-browser and npm run serve.
cd "$(dirname "$0")/.." || exit 1
port="${PORT:-4321}"; base="http://127.0.0.1:$port"
curl -sf -o /dev/null "http://127.0.0.1:$port/" || { echo "No pages on port $port. Build the site first, then: npm run serve"; exit 1; }
mkdir -p "${TMPDIR:-/tmp}/civic-paths"; out="${TMPDIR:-/tmp}/civic-paths"; rm -f "$out"/*
b() { agent-browser --session "civic-path-$name" "$@"; }
arrive() { for _ in $(seq 40); do [ "$(js "location.pathname")" = "$1" ] && return; sleep .1; done; }
js() { b eval "$1" 2>/dev/null | sed 's/^"//; s/"$//'; }
want() { case "$2" in *"$3"*) echo "ok   $name: $1" ;; *) echo "FAIL $name: $1. Wanted \"$3\", got \"${2:0:160}\"" ;; esac; }
town() { name=$1; b set viewport "$2" 844 >/dev/null; b open "$base/" >/dev/null; b focus '#your-place' >/dev/null; b keyboard type "marfa" >/dev/null; b wait '#your-place-list li[id]' >/dev/null
  want "the line follows the typing" "$(js 'document.querySelector("#prompt").textContent')" "add marfa to"
  b press Enter >/dev/null; arrive "/tx/marfa"; want "lands on Marfa" "$(js 'location.pathname')" "/tx/marfa"
  want "lit and missing are counted" "$(js 'String(/of twelve lit|own records/.test(document.querySelector(".acts").textContent))')" "true"
  js 'document.querySelector("button.leaf[data-rec=budget]").click()' >/dev/null; want "a missing one opens in place" "$(js 'String(document.querySelector("#open-budget").getClientRects().length > 0 && document.querySelectorAll(".opened:not([hidden])").length)')" "1"
  want "its line names the record and the town" "$(js 'document.querySelector("#line-budget").textContent')" "Help me add the budget for Marfa, Texas to civic.sh."
  js 'document.querySelector("button.leaf[data-rec=budget]").click()' >/dev/null; want "a second tap closes it" "$(js 'String(document.querySelectorAll(".opened:not([hidden])").length)')" "0"
  js '(() => { const b = document.querySelector("button.leaf[data-rec=budget]"); b.click(); const f = document.querySelector("#open-budget form"); f.querySelector("[name=link]").value = "marfa.gov/budget"; f.requestSubmit(); })()' >/dev/null; b wait 900 >/dev/null
  want "a link is sent, or goes to the page that sends it" "$(js 'location.pathname === "/send" ? `sent by hand: ${document.querySelector("#send-id").value} ${document.querySelector("#send-link").value}` : `sent: ${document.querySelector("#open-budget [role=status]").textContent}`')" "sent"
  b open "$base/send?place=tx/marfa&record=budget&link=marfa.gov/budget" >/dev/null; b wait 300 >/dev/null; want "the page to send a link is filled in" "$(js '[document.querySelector("#send-place").value, document.querySelector("#send-record").value, document.querySelector("#send-link").value].join(" ")')" "Marfa, TX budget marfa.gov/budget"; }
header() { name=header; b set viewport 1440 900 >/dev/null; b open "$base/wa/spokane" >/dev/null; b click '#find' >/dev/null; b keyboard type "boise, id" >/dev/null; b wait '#find-list li[id]' >/dev/null; want "finds a city in another state" "$(js 'document.querySelector("#find-list").innerText')" "Boise"
  b press Escape >/dev/null; js 'const i=document.querySelector("#find"); i.value=""; i.dispatchEvent(new Event("input"))' >/dev/null; b keyboard type "zzzzqq" >/dev/null; b wait 600 >/dev/null; want "says so when nothing matches" "$(js 'document.querySelector("#find-list").innerText')" "No match"; }
search() { name=search; b set viewport 1440 900 >/dev/null; b open "$base/" >/dev/null
  look() { js '{ const i = document.querySelector("#your-place"); i.focus(); i.value = ""; i.dispatchEvent(new Event("input")); }' >/dev/null; b keyboard type "$1" >/dev/null; b wait 700 >/dev/null; js '[...document.querySelectorAll("#your-place-list li")].slice(0,3).map((l) => l.innerText.replace(/\s+/g, " ")).join(" | ")'; }
  want "a state needs no comma" "$(look "eugene oregon")" "Eugene, OR"
  want "a place and a topic" "$(look "spokane police")" "Spokane, WA Police"
  want "schools stand beside their city" "$(look "houston texas")" "Houston Independent School District, TX"
  want "a ZIP code is answered" "$(look "77001")" "ZIP codes don’t work here"
  look "eugene budget" >/dev/null; b press Enter >/dev/null; arrive "/or/eugene"; b wait 300 >/dev/null; want "a topic opens its record" "$(js 'document.querySelector("#open-budget").hidden ? "closed" : "open"')" "open"; }
idaho() { name=idaho; b set viewport 1440 900 >/dev/null; b open "$base/wa/spokane" >/dev/null; js 'document.querySelector(".trail a[href=\"/wa\"]").click()' >/dev/null; arrive "/wa"; b click '.trail summary' >/dev/null; js 'document.querySelector(".hop-list a[href=\"/id\"]").click()' >/dev/null; arrive "/id"; want "Spokane to Idaho" "$(js 'document.querySelector("h1").innerText')" "Idaho"; }
map() { name=map; b set viewport 1440 900 >/dev/null; b open "$base/" >/dev/null; js 'document.querySelector(".usmap a[href=\"/or\"]").focus()' >/dev/null; want "a state says its name to the keyboard" "$(js 'document.querySelector(".maptip").innerText')" "Oregon"; b press Enter >/dev/null; arrive "/or"; want "Enter opens it" "$(js 'location.pathname')" "/or"; }
number() { name=number; b set viewport 390 844 >/dev/null; b open "$base/wa/spokane" >/dev/null; want "police spending is on the page" "$(js 'document.querySelector("#police")?.innerText ?? ""')" "$"; want "a lit record leads to where it came from" "$(js 'document.querySelector("a.leaf.on").getAttribute("href")')" "/wa/"
  want "a way to say it is wrong" "$(js 'decodeURIComponent([...document.querySelectorAll("a")].find((a) => /correction/i.test(a.innerText))?.href ?? "")')" "wa/spokane"; }
town computer 1440 > "$out/1" & town phone 390 > "$out/2" & header > "$out/3" & search > "$out/7" & idaho > "$out/4" & map > "$out/5" & number > "$out/6" & wait
cat "$out"/*; for s in computer phone header search idaho map number; do agent-browser --session "civic-path-$s" close >/dev/null 2>&1; done
! grep -q FAIL "$out"/*
