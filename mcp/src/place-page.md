# Place responses

The Worker fills the site’s `/_place` template ([template.ts](template.ts)) with [the shared view](../../site/src/country/view.ts) and [HTML slots](../../site/src/country/slots.ts). The state’s `/near/<code>.json` supplies the nearby map. When a known place cannot load within 1.8 seconds, the bundled registry supplies its name. The response is 503 with no caching. Successful pages and machine cards are cached separately for a day.

`GET /find?q=Marfa` uses the MCP place index and returns up to twelve matches. `GET /tx/marfa.json` includes the unabridged national facts, related governments and source details. The Washington comparison picker also uses these paths, so its existing fields stay in the JSON. An unknown address returns 404 with suggestions when available.

`GET /find?q=43215` returns the places that ZIP code's area touches, the likeliest first and counties last, and `zip: { zip, alone, say }`. `alone` is true when at least 90% of the area is in one town. Then `places` holds only that one and a page can open it. Otherwise `say` ends with a question, and the person picks. A ZIP code is a set of mail routes and has no border. The Census Bureau draws areas that come close, from the 2020 count, and `registry/zips.py` joins them to our places. About 33,700 have one. A ZIP code that only serves post office boxes or one building has none, and `say` tells the person that.

`zipIn(text)` and `zipAreas(db, zip)` in `src/zips.ts` do this for any question. `locate` in `src/lookup.ts` uses them already, so `find_data`, `place`, `compare`, `/next` and `/answer` take "schools in 43215" like a town's name. A ZIP code that touches several places comes back as `places` with `missing`, the same as a name that several towns share.
