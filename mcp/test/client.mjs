import assert from "node:assert/strict";
import { after } from "node:test";
import { Client, StreamableHTTPClientTransport } from "@modelcontextprotocol/client";

export const url = new URL(process.env.TEST_URL ?? "http://127.0.0.1:8797/mcp");
export const spokane = { government_id: "wa/spokane", measure_id: "spending", period: "2024" };
export const seattle = { ...spokane, government_id: "wa/seattle" };
export const school = { government_id: "wa/schools/spokane", measure_id: "education", period: "2023-24" };

export async function connect() {
  const requests = [];
  const client = new Client(
    { name: "local-check", version: "1.0.0" },
    {
      versionNegotiation: { mode: { pin: "2026-07-28" } },
    },
  );
  const transport = new StreamableHTTPClientTransport(url, {
    // Suites that run side by side against one server each take an address, and so a quota, of their own.
    requestInit: {
      headers: process.env.TEST_ADDRESS ? { "CF-Connecting-IP": process.env.TEST_ADDRESS } : {},
    },
    fetch: async (url, options) => {
      const response = await fetch(url, options);
      assert.equal(response.headers.get("mcp-session-id"), null);
      requests.push({
        method: JSON.parse(options.body).method,
        bytes: (await response.clone().arrayBuffer()).byteLength,
      });
      return response;
    },
  });
  await client.connect(transport);
  after(() => client.close());
  async function call(name, args, error) {
    const result = await client.callTool({ name, arguments: args });
    const text = result.content[0].text;
    if (error) {
      assert.equal(result.isError, true, text);
      assert.match(text, error);
      assert.doesNotMatch(text, /rate limit|unavailable|stack|D1_ERROR|timed out/i);
      return text;
    }
    assert.ok(!result.isError, text);
    return JSON.parse(text);
  }
  return { client, call, requests };
}
