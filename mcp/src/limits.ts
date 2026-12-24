// https://platform.claude.com/docs/en/api/ip-addresses lists two outbound connector ranges.
// Only use the edge-set address. A Worker subrequest can carry a rewritten client IP.
export function clientLimit(headers: Headers) {
  const ip = headers.get("CF-Connecting-IP") ?? "local";
  if (ip.includes(":")) {
    const canonical = new URL("http://[" + ip + "]").hostname.slice(1, -1);
    const [left, right] = canonical.split("::");
    const first = left ? left.split(":") : [];
    const last = right ? right.split(":") : [];
    const parts = [...first, ...Array(8 - first.length - last.length).fill("0"), ...last];
    return { key: parts.slice(0, 4).join(":") + "::/64", connector: false };
  }
  const [a, b, c] = ip.split(".").map(Number);
  const connector =
    !headers.has("CF-Worker") &&
    /^(?:\d{1,3}\.){3}\d{1,3}$/.test(ip) &&
    ip.split(".").every((octet) => Number(octet) <= 255) &&
    ((a === 160 && b === 79 && c >= 104 && c <= 111) || (a === 153 && b === 61 && c >= 216 && c <= 223));
  return { key: ip, connector };
}
