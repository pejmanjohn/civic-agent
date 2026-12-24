import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import { test } from "node:test";
import { setTimeout as delay } from "node:timers/promises";
import { connect } from "./client.mjs";

const { call, requests } = await connect();
// The server allows 120 requests a minute, and every page here needs up to seven.
let counted = 0;
async function stayUnderLimit() {
  if (requests.length - counted < 112) return;
  await delay(61000);
  counted = requests.length;
}
function inputs(doc, figure) {
  if (!doc.input_key) return figure.inputs;
  const expanded = doc.inputs.flatMap((i) =>
    i.periods
      ? i.periods.map((period) => ({ measure_id: i.measure_id, period_type: i.period_type, period }))
      : [i],
  );
  return figure.inputs.map((index) => expanded[index]);
}
async function whole(doc, name) {
  if (!doc[name + "_ids"]) return doc[name];
  const pieces = [];
  for (const id of doc[name + "_ids"]) pieces.push(...JSON.parse((await call("fetch", { id })).text));
  return pieces;
}
for (const file of readdirSync("../build/answers").filter((name) => name.endsWith(".json"))) {
  const page = JSON.parse(readFileSync("../build/answers/" + file));
  test("checked answer " + page.slug, async () => {
    await stayUnderLimit();
    const query = page.question;
    const { answer } = await call("find_data", { query });
    const first = (await call("search", { query })).results[0];
    assert.equal(first.id, "answer:" + page.slug);
    assert.equal(answer.id, first.id);
    assert.equal(first.url, answer.page);
    const text = page.answer.replace(/\{(\w+)\}/g, (_, key) => page.figures[key].display);
    assert.equal(first.answer, text);
    assert.equal(answer.answer, text);
    const doc = JSON.parse((await call("fetch", { id: first.id })).text);
    const body = await whole(doc, "body");
    for (const block of page.body) {
      for (const k of ["heading", "answer", "text"])
        if (block[k])
          assert.ok(body.includes(block[k].replace(/\{(\w+)\}/g, (_, key) => page.figures[key].display)));
    }
    assert.equal(doc.answer, text);
    assert.doesNotMatch(JSON.stringify(doc), /\{\w+\}/);
    const outside = await whole(doc, "outside");
    // Which section a source supports is for the website only.
    assert.deepEqual(
      outside,
      page.outside.map(({ section, ...source }) => source),
    );
    assert.equal(doc.leaves_out.length, page.leaves_out.length);
    assert.equal((await whole(doc, "notes")).length, page.body.flatMap((block) => block.notes ?? []).length);
    assert.deepEqual(first.inputs, doc.inputs);
    for (const [key, figure] of Object.entries(page.figures)) {
      assert.equal(doc.figures[key].value, figure.value);
      assert.ok(doc.sources[figure.source_id].url);
      assert.ok(doc.figures[key].inputs.length || doc.figures[key].calculation);
      for (const ref of inputs(doc, doc.figures[key])) assert.ok(ref?.period);
    }
  });
}
test("the client's original shortfall query leads to both FY2028 estimates", async () => {
  const r = await call("find_data", { query: "state budget shortfall forecast" });
  const doc = JSON.parse((await call("fetch", { id: r.answer.id })).text);
  for (const [key, measure_id] of [
    ["staff", "wa/budget-outlook/staff_ending"],
    ["ofm", "wa/budget-outlook/ofm_shortfall"],
  ])
    assert.deepEqual(inputs(doc, doc.figures[key]), [
      { measure_id, period_type: "fiscal_year", period: "FY2028" },
    ]);
  assert.equal(doc.figures.staff.value, 1527000000);
  assert.equal(doc.figures.ofm.value, 4000000000);
  assert.ok((doc.outside_ids?.length || doc.outside.length) && doc.leaves_out.length);
});
