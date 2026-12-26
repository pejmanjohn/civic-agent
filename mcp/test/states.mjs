import { test } from "node:test";
import assert from "node:assert/strict";
import { connect, url } from "./client.mjs";

const { call } = await connect();
test("the Amherst data center vote comes from town entries", async () => {
  // The Amherst in New York has three times as many people.
  const either = await call("find_data", { query: "how did Amherst vote on data centers" });
  assert.ok(either.clarify);
  assert.ok(either.alternatives.some((p) => p.id === "ma/amherst-town"));
  const r = await call("find_data", { query: "how did Amherst, Massachusetts vote on data centers" });
  assert.equal(r.place.id, "ma/amherst-town");
  const vote = r.entries.find((e) => e.date === "2026-11-16");
  assert.match(vote.source_note.text, /failed 1 to 12/i);
  const day = await call("place", {
    place: r.place.id,
    date: vote.date,
    until: vote.date,
    text: "committee",
  });
  assert.ok(day.entries.some((e) => e.id === vote.id));
});

for (const [query, id, measure, period, category, value] of [
  ["austin tx property tax rate", "tx/austin", "tx/taxes/rate", "2025", "", 0.574017],
  ["houston isd graduation rate", "tx/schools/houston", "tx/results/graduation", "2024-25", "", 82.8],
  ["boise police budget 2027", "id/boise", "id/boise/budget/general_fund", "FY2027", "Police", 105117980],
  ["boise budget 2027", "id/boise", "id/boise/budget/approved", "FY2027", "", 1234900395],
]) {
  test(query, async () => {
    const result = await call("find_data", { query });
    assert.equal(result.place.id, id);
    const key = result.next.arguments;
    assert.deepEqual([key.measure_id, key.period, key.category], [measure, period, category]);
    assert.equal(result.reported[0].value, value);
    const figure = await call("get_figures", key);
    assert.equal(figure.value, value);
    const card = await (await fetch(new URL("/" + id + ".json", url))).json();
    assert.ok(card.sources.some((s) => s.id === figure.source_id && s.url));
    const data = await call("query", {
      state: id.split("/")[0],
      sql: `SELECT value FROM figures WHERE government_id='${id}' AND measure_id='${measure}' AND period='${period}' AND category='${category}'`,
    });
    assert.equal(data.rows[0].value, value);
  });
}
