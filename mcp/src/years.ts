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

/** Our questions in the past, each with the verb that turns. */
const THEN: [RegExp, string][] = [
  [/^(How much|How many .+?|How|What|Where) (?:does|do) /, "$1 did "],
  [/^(How many .+?) are /, "$1 were "],
  [/^(What|How old) (?:is|are) /, "$1 was "],
  [/^(How many .+?) live in /, "$1 lived in "],
  [/^(How many .+?) work in /, "$1 worked in "],
  [/^(How many .+?) go to /, "$1 went to "],
  [/^(How many .+?) vote in /, "$1 voted in "],
  [/^(How many .+?) finish /, "$1 finished "],
  [/^(How many .+?) own their /, "$1 owned their "],
  [/^(How much .+?) comes to /, "$1 came to "],
  [/^Who pays /, "Who paid "],
  [/^(How many .+? were there .+)$/, "$1"],
];
/** "How many people lived in Portland in 2020?" An address with a year opens the number of that year, so its question says which one it is:
    the year that the number has, "fall 2020" for whoever typed 2021 about a school. Nothing when the number is of another time, as the
    members of Congress of today are, and then the address has no year either. */
export function inThatYear(question: string, year: string, asOf = ""): string | undefined {
  const [, fall, own] = /^(fall |class of )?(?:(?:January|February|March|April|May|June|July|August|September|October|November|December) )?(\d{4})$/.exec(asOf) ?? [];
  const [, school] = /^(?:the )?(\d{4}-\d\d)(?: school year)?$/.exec(asOf) ?? [];
  const near = Math.abs(Number((own ?? school ?? "0").slice(0, 4)) - Number(year.slice(0, 4)));
  if (near > (fall || school ? 1 : 0)) return;
  if (question.includes(` ${year}`)) return question;
  const [was, by] = THEN.find(([was]) => was.test(question)) ?? [];
  return was && `${question.replace(was, by!).replace(/\?$/, "")} in ${school ? `the ${school} school year` : `${fall === "fall " ? fall : ""}${own}`}?`;
}
