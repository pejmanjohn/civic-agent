import assert from "node:assert/strict";
import { test } from "node:test";
import { clientLimit } from "../src/limits.ts";
test("IPv6 shares a normalized /64 and only Cloudflare's client address selects connector limits", () => {
  const check = (ip, headers = {}) => clientLimit(new Headers({ "CF-Connecting-IP": ip, ...headers }));
  assert.deepEqual(check("2001:DB8:0:0::1"), check("2001:db8::42"));
  assert.notEqual(check("2001:db8::1").key, check("2001:db8:0:1::1").key);
  for (const ip of ["160.79.104.0", "160.79.111.255", "153.61.216.0", "153.61.223.255"])
    assert.ok(check(ip).connector);
  for (const ip of ["160.79.103.255", "160.79.112.0", "153.61.215.255", "153.61.224.0"])
    assert.ok(
      !check(ip, { "X-Forwarded-For": "160.79.104.1", "User-Agent": "Claude", Origin: "https://claude.ai" })
        .connector,
    );
  assert.ok(!check("160.79.104.1", { "cf-worker": "example.org" }).connector);
});
