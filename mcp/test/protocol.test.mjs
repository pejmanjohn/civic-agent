import assert from "node:assert/strict";
import { test } from "node:test";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StreamableHTTPClientTransport } from "@modelcontextprotocol/sdk/client/streamableHttp.js";
import { connect, spokane, seattle, url } from "./client.mjs";

const { client, requests, call } = await connect();
test("2026 discovery, no handshake or session, titled read-only tools", async () => {
  assert.equal(requests[0].method, "server/discover");
  assert.deepEqual((await client.discover()).supportedVersions, ["2026-07-28"]);
  const { tools } = await client.listTools();
  assert.deepEqual(tools.map((t) => t.name).sort(), [
    "compare",
    "fetch",
    "find_data",
    "get_figures",
    "place",
    "query",
    "rank",
    "search",
  ]);
  assert.ok(tools.every((t) => t.title));
  assert.match((await client.discover()).instructions, /find_data/);
  for (const tool of tools) assert.equal(tool.annotations.readOnlyHint, true);
  assert.ok(!requests.some((r) => r.method === "initialize"));
});
test("dictionary lists the actual columns", async () => {
  const { resources } = await client.listResources();
  const result = await client.readResource({ uri: resources[0].uri });
  assert.match(JSON.parse(result.contents[0].text).tables.payments, /vendor amount payments/);
});
test("2025 SDK initializes, lists and calls every tool without a session", async () => {
  const legacy = new Client({ name: "local-legacy", version: "1" });
  const transport = new StreamableHTTPClientTransport(url);
  try {
    await legacy.connect(transport);
    assert.equal(transport.sessionId, undefined);
    assert.equal((await legacy.listTools()).tools.length, 8);
    assert.match(legacy.getInstructions(), /find_data/);
    for (const [name, args] of [
      ["find_data", { query: "Spokane police" }],
      ["get_figures", spokane],
      ["compare", { items: [spokane, seattle] }],
      ["rank", { kind: "city", measure_id: "spending", period: "2024" }],
      ["query", { sql: "SELECT sum(amount) FROM payments" }],
    ]) {
      const result = await legacy.callTool({ name, arguments: args });
      assert.ok(!result.isError, result.content[0].text);
      assert.ok(Object.keys(JSON.parse(result.content[0].text)).length);
    }
  } finally {
    await legacy.close();
  }
});
test("one message per POST on both paths, with absent or exact connector origins", async () => {
  const ping = { jsonrpc: "2.0", method: "ping", id: 1 };
  for (const path of ["/mcp", "/mcp/"]) {
    const post = (body, origin) =>
      fetch(new URL(path, url), {
        method: "POST",
        body: JSON.stringify(body),
        headers: {
          "Content-Type": "application/json",
          Accept: "application/json, text/event-stream",
          ...(origin ? { origin } : {}),
        },
      });
    assert.equal((await post([ping, { ...ping, id: 2 }])).status, 400);
    for (const origin of [undefined, "https://claude.ai", "https://chatgpt.com"])
      assert.equal((await post(ping, origin)).status, 200);
    assert.equal((await post(ping, "https://claude.ai.example.net")).status, 403);
  }
});
test("citation tools round trip an exact reported figure", async () => {
  const invoke = async (name, args) => {
    const r = await client.callTool({ name, arguments: args });
    assert.deepEqual(r.structuredContent, JSON.parse(r.content[0].text));
    return r.structuredContent;
  };
  const { results } = await invoke("search", { query: "Spokane police 2024" });
  const doc = await invoke("fetch", { id: results[0].id });
  assert.equal(doc.url, results[0].url);
  assert.match(doc.url, /wa\/spokane$/);
  assert.equal(JSON.parse(doc.text).value, 200000);
  await call("fetch", { id: "unrecognized" }, /search/);
});
test("fetch reads an answer_page locally and keeps the source and limits", async () => {
  const found = await call("find_data", { query: "Bend, Oregon police spending" });
  const id = found.answer_page;
  assert.equal(id, "https://civic.sh/or/bend/ask/police");
  const doc = await call("fetch", { id });
  assert.equal(doc.id, id);
  assert.equal(doc.url, id);
  assert.equal(doc.title, found.question);
  const page = await (await fetch(new URL("/or/bend/ask/police.json", url))).json();
  const body = JSON.parse(doc.text);
  assert.equal(body.say, page.say);
  assert.deepEqual(body.source, page.source);
  assert.equal(body.cannot, page.cannot);
  assert.equal(body.more, undefined);
  for (const bad of [id + "?q=test", id.replace("civic.sh", "civic.sh.example.org"), id + "-unknown"])
    await call("fetch", { id: bad }, /search/);
});
test("static website responds on the same host", async () => {
  const response = await fetch(new URL("/", url));
  assert.equal(response.status, 200);
  assert.match(await response.text(), /<html/i);
});
test("origin, content type, body and method limits", async () => {
  const post = (body, headers = {}) =>
    fetch(url, { method: "POST", body, headers: { "Content-Type": "application/json", ...headers } });
  const response = await post("{}", { Origin: "https://example.net" });
  assert.equal(response.status, 403);
  assert.equal(response.headers.get("access-control-allow-origin"), null);
  assert.equal((await post("{}", { "Content-Type": "text/plain" })).status, 415);
  assert.equal((await post("x".repeat(17000))).status, 413);
  assert.equal((await fetch(url)).status, 405);
});
