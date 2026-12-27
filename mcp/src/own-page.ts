/* One number for one thing: what the page about who decides says of a place is what stands on that place's own page. No database here. */
import type { Home } from "../../site/src/country/home.ts";
import type { Body } from "../../site/src/country/over.ts";

/** What one of them spends for each resident, and the day its year ended. */
export interface Each {
  each?: { usd: number; through: string };
}
/** The number that stands on its own page, so that nobody meets another one here. A state's own auditor has newer totals than the Census Bureau in some
    states, and the page has those. Without its line it keeps what the tables say. */
export function asOnItsPage<T extends Body & Each>(body: T, home: Home | undefined): T {
  const line = (id: string) => home?.a.find((l) => l[0] === id && !home.far?.includes(id));
  if (body.one_of || !home) return body;
  if (body.kind === "school") {
    const [, big, when] = /^\*\*(\$[\d,]+)\*\* (in the [\d-]+ school year)/.exec(line("per-student")?.[1] ?? "") ?? [];
    return big && big !== body.big ? { ...body, big, says: `spent for each student, ${when}.` } : body;
  }
  const spending = line("spending"),
    big = spending?.[5];
  if (!spending || !big || !/^\$[\d,]+$/.test(big) || big === body.big) return body;
  const [, , year, by] = spending,
    ends = /^\d{4}$/.test(year) ? year + "-12-31" : new Date(`${/ending (.+)$/.exec(year)?.[1]} 28 UTC`);
  const through = typeof ends === "string" ? ends : Number.isNaN(+ends) ? undefined : ends.toISOString().slice(0, 10);
  return {
    ...body,
    each: through ? { usd: Number(big.replace(/[$,]/g, "")), through } : undefined,
    big,
    says: `spent for each resident, in ${year}, by the ${by.replace(/^(?:the|The) /, "")}.`,
    // What was the largest is from the Bureau's older count.
    lines: body.lines.map((l) => (/^The largest share, /.test(l) ? l.replace(/\.$/, `, by the Census Bureau’s older count.`) : l)),
  };
}
