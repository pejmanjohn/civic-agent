/** The years a record has, in words. One with gaps names each stretch: "2016, 2021 and 2023", "1990 to 2008 and 2010 to 2024". */
export function heldYears(periods: string[]): string {
  const school = periods.every((p) => /^\d{4}-\d\d$/.test(p) && (Number(p.slice(0, 4)) + 1) % 100 === Number(p.slice(5)));
  const next = (p: string) => {
    const month = /^(\d{4})-(\d\d)$/.exec(p);
    if (month && !school)
      return month[2] === "12" ? Number(month[1]) + 1 + "-01" : month[1] + "-" + String(Number(month[2]) + 1).padStart(2, "0");
    return p.replace(/\d+/g, (d) => String(Number(d) + 1).padStart(d.length, "0").slice(-d.length));
  };
  const spans: string[][] = [];
  for (const p of [...new Set(periods)].sort()) {
    const last = spans.at(-1);
    if (last && next(last.at(-1)!) === p) last.push(p);
    else spans.push([p]);
  }
  const said = spans.flatMap((s) => (s.length > 2 ? [s[0] + " to " + s.at(-1)] : s));
  return said.length > 1 ? said.slice(0, -1).join(", ") + " and " + said.at(-1) : (said[0] ?? "");
}

/** Is a year missing between the first and the last? Then the two ends don't say what is here. */
export const gaps = (years: string[]) =>
  years.some((y, i) => i > 0 && +y.slice(0, 4) > +years[i - 1].slice(0, 4) + 1);
