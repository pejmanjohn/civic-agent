// Which tables the server reads, taken from the server's own SQL, so that nobody has to keep a list. The
// publisher uses it to stop a release whose databases lack one: a newer server must never meet an older database.

const WORDS = new Set(
  "select from join where and or in on as not null is by group order limit having union all case when then else end with values".split(" "),
);

/** The names after FROM or JOIN in `source`, without those the source defines in its own queries, such as `WITH top AS (`. */
export function reads(source) {
  const own = new Set([...source.matchAll(/\b([a-z_]+)\s*(?:\([^()]*\))?\s+AS\s+(?:MATERIALIZED\s+)?\(/g)].map((m) => m[1]));
  const names = new Set();
  for (const [, name, next] of source.matchAll(/\b(?:FROM|JOIN)\s+(?:main\.)?([a-z_][a-z0-9_]*)(\s*\()?/g))
    if (!next && !own.has(name) && !WORDS.has(name)) names.add(name);
  return names;
}

/** The first table the server reads that none of `held` has, or nothing. `held` are sets or lists of names. */
export function lacking(source, ...held) {
  const there = new Set(held.flatMap((names) => [...names]));
  return [...reads(source)].sort().find((name) => !there.has(name));
}
