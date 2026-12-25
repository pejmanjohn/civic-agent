#!/bin/bash
# What somebody does at the end of an answer, on a phone: open how we know, follow it to a part, check a number, send it.
# Needs agent-browser and npm run serve. PORT changes the port.
port="${PORT:-4321}"; base="http://127.0.0.1:$port"; page=/wa/answers/why-washington-has-a-deficit bad=0
curl -sf -o /dev/null "$base/" || { echo "No pages on port $port. Build the site first, then: npm run serve"; exit 1; }
b() { agent-browser --session civic-answer "$@"; }
js() { b eval "$1" 2>/dev/null | sed 's/^"//; s/"$//'; }
want() { case "$2" in *"$3"*) echo "ok   $1" ;; *) bad=1; echo "FAIL $1. Wanted \"$3\", got \"${2:0:160}\"" ;; esac; }
shown() { js "String(document.querySelector('$1').checkVisibility({ contentVisibilityAuto: true }))"; }
b set viewport 390 844 >/dev/null; b open "$base$page" >/dev/null
want "at most one screen follows the story" "$(js 'String((document.querySelector("main").getBoundingClientRect().bottom - [...document.querySelectorAll("[data-telling]")].at(-1).getBoundingClientRect().bottom) / innerHeight <= 1)')" "true"
want "how we know is closed" "$(shown '#quote')" "false"
js 'document.querySelector("#how-we-know summary").click()' >/dev/null; want "one tap opens it" "$(shown '#quote')" "true"
js 'scrollBy(0, document.querySelector("#quote").getBoundingClientRect().top - 400)' >/dev/null; b wait 200 >/dev/null; want "its line stays in view" "$(js 'String(Math.round(document.querySelector("#how-we-know summary").getBoundingClientRect().top))')" "0"
js 'document.querySelector("#how-we-know .parts a").click()' >/dev/null; b wait 200 >/dev/null; want "its links open the list under a part" "$(js 'String(document.getElementById(location.hash.slice(1)).open)')" "true"
want "a number leads to where it came from" "$(js '(() => { const d = document.querySelector("#what-happened-during-the-pandemic .proof"); d.querySelector("summary").click(); return d.innerText; })()')" "Washington revenue forecast and budget outlooks"
js 'Object.defineProperty(navigator, "clipboard", { value: { writeText: async (t) => { window.sent = t; } } }); document.querySelector(".ask [data-share]").click()' >/dev/null; want "send this copies the address" "$(js 'window.sent')" "$page"
b open "$base/wa/answers/are-taxes-high-in-washington#quote" >/dev/null; b wait 300 >/dev/null; want "an address into the closed part opens it" "$(shown '#quote')" "true"
b close >/dev/null; exit $bad
