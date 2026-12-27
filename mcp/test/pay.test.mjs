import assert from "node:assert/strict";
import { test } from "node:test";
import { connect, url } from "./client.mjs";

/* One person is Marfa's police, and the database has no pay for it. In Anna it still has: that is one from before the rule. */
const { call, client } = await connect();
const jobs = "us/services-government-jobs/";
const unsaid = "One person worked there in March 2022, so we don’t show the pay.";
const secret = /4,?321|4\.3 ?(?:k|thousand)/i;

const box = async (path) => {
  const response = await fetch(new URL(path, url), { headers: { "CF-Connecting-IP": "10.41.0.9" } });
  return { status: response.status, text: await response.text() };
};
const raw = async (name, args) => JSON.stringify(await client.callTool({ name, arguments: args }));

test("the question box, find_data and the answer's own page say it plainly", async () => {
  for (const [q, id] of [
    ["what does Marfa Texas pay its police", "tx/marfa"],
    ["what is the payroll of Anna Texas", "tx/anna"],
  ]) {
    const { text } = await box("/answer?q=" + encodeURIComponent(q));
    assert.ok(JSON.parse(text).say.includes(unsaid), `${q}: ${text.slice(0, 300)}`);
    assert.doesNotMatch(text, secret);
    const said = await raw("find_data", { query: q });
    assert.ok(said.includes(unsaid), `${q}: ${said.slice(0, 400)}`);
    assert.doesNotMatch(said, secret);
    const page = await box(`/${id}/ask/${q.includes("police") ? "police-pay" : "pay"}`);
    assert.ok(page.text.includes("we don’t show the pay"), page.text.slice(0, 200));
    assert.doesNotMatch(page.text, secret);
  }
});
test("one person is one person, and not 1 people", async () => {
  const { text } = await box("/answer?q=" + encodeURIComponent("How many police officers does Marfa, Texas have?"));
  assert.match(JSON.parse(text).say, /^\*\*1\*\* person worked in its police in March 2022\.$/);
});
test("with more than one person it is the part that would give the other away", async () => {
  const parks = await raw("get_figures", { government_id: "tx/marfa", measure_id: jobs + "payroll", category: "Parks and libraries", period: "2022-03" });
  assert.match(parks, /With the rest it would tell what one person earns/);
  const whole = await raw("get_figures", { government_id: "tx/marfa", measure_id: jobs + "payroll", category: "", period: "2022-03" });
  assert.match(whole, /41300/);
});
test("no tool gives the amount, and the count stays", async () => {
  const key = (government_id) => ({ government_id, measure_id: jobs + "payroll", category: "Police", period: "2022-03" });
  for (const id of ["tx/marfa", "tx/anna"]) {
    const figure = await raw("get_figures", key(id));
    assert.ok(figure.includes(unsaid), figure);
    assert.doesNotMatch(figure, secret);
    const staff = await call("get_figures", { ...key(id), measure_id: jobs + "employees" });
    assert.equal(staff.value, 1);
  }
  // Another year of it: the one with three people is said, and the one before isn't, neither beside it nor in a list of years.
  const later = await raw("get_figures", { ...key("tx/anna"), period: "2025-03" });
  assert.match(later, /12700/);
  assert.doesNotMatch(later, secret);
  assert.doesNotMatch(await raw("get_figures", { ...key("tx/anna"), period: "2017-03" }), secret);
  const change = await raw("rank", { measure_id: jobs + "payroll", category: "Police", period: "2025-03", since: "2022-03", kind: "city" });
  assert.doesNotMatch(change, secret);
  assert.doesNotMatch(change, /"base":4321|8379/);
  const compared = await raw("compare", { items: [key("tx/anna"), key("ky/lexington")] });
  assert.ok(compared.includes(unsaid), compared);
  assert.doesNotMatch(compared, secret);
  const ranked = await raw("rank", { measure_id: jobs + "payroll", category: "Police", period: "2022-03", kind: "city", order: "bottom" });
  assert.match(ranked, /we don’t show what one person earns/);
  assert.match(ranked, /ky\/lexington/);
  assert.doesNotMatch(ranked, /tx\/anna/);
  for (const [name, args] of [
    ["place", { place: "tx/anna" }],
    ["find_data", { query: "Anna Texas police payroll March 2022 exact" }],
    ["find_data", { query: jobs + "payroll Anna Texas" }],
    ["search", { query: "Anna Texas police pay" }],
    ["compare", { place: "tx/anna", question: "what does it pay its police" }],
  ])
    assert.doesNotMatch(await raw(name, args), secret, name + JSON.stringify(args));
  for (const path of ["/tx/anna", "/tx/anna/services", "/tx/anna.json"]) assert.doesNotMatch((await box(path)).text, secret, path);
});
