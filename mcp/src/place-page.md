# Place responses

The Worker fills the site’s `/_place` template with [the shared view](../../site/src/country/view.ts) and [HTML slots](../../site/src/country/slots.ts). The state’s `/near/<code>.json` supplies the nearby map. When a known place cannot load within 1.8 seconds, the bundled registry supplies its name. The response is 503 with no caching. Successful pages and machine cards are cached separately for a day.

`GET /find?q=Marfa` uses the MCP place index and returns up to twelve matches. `GET /tx/marfa.json` includes the unabridged national facts, related governments and source details. The Washington comparison picker also uses these paths, so its existing fields stay in the JSON. An unknown address returns 404 with suggestions when available.
