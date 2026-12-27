/* Years of crimes that the FBI's file has only in part. The FBI's yearly tables should hold departments with twelve months, and its own file of monthly reports
   says that some of them have fewer: Fairfax County, Virginia has no December 2025, and Tucson no crime at all from January to April 2022. Such a count is true and
   isn't the year. So every answer, list and page says how many months there are, gives no rate, and holds nobody against it. registry/crime_months.py finds these
   years, and registry/crime_told.py writes the file that is read here. No database and no Node, because the Worker and the site both ask.
   Each one hangs on the exact two counts that were published. A new file with other counts ends it by itself. */
import file from "../../registry/crime-months.json" with { type: "json" };

/** How many months the FBI's file has. `none`: the others are in it, with no crime in them. Without months, crimes are missing from months that it has: in Jackson,
    Mississippi somebody else counted far more. */
export type Cut = { year: string; months?: number; none?: true };
type Row = [months: number | null, violent: number, property: number, none?: string];
const all = file as unknown as Record<string, Record<string, Row>>;
const COUNT = /^(?:us\/)?results-crime\/(?:county_)?police_(violent|property)$/;

/** `total` is the whole count of that year and kind as the data has it, also where somebody asks for murders alone. */
export function cutYear(id: string, measure: string, period: string, total: number | undefined): Cut | undefined {
  const row = all[id]?.[period];
  const what = row && COUNT.exec(measure)?.[1];
  if (!row || !what || total !== row[what === "violent" ? 1 : 2]) return;
  return { year: period, ...(row[0] !== null && { months: row[0] }), ...(row[3] && { none: true as const }) };
}
/** Whether a place has such a year at all, for whoever would have to read the whole count first. */
export const mayBeCut = (id: string, measure: string, period: string) => !!all[id]?.[period] && COUNT.test(measure);

export const months = (n: number) => (n === 1 ? "1 month" : `${n} months`);
/** "The FBI’s file has only 11 months of 2025 for Fairfax County." `b` can make the months bold. */
export function cutSays({ year, months: n, none }: Cut, name: string, b = (s: string) => s): string {
  if (n === undefined) return `Crimes of ${year} are missing from the FBI’s file for ${name}.`;
  if (!n) return `The FBI’s file has ${b("no month")} of ${year} for ${name}.`;
  return `The FBI’s file has ${none ? "crimes in " : ""}only ${b(months(n))} of ${year} for ${name}.`;
}
/** Several of them in one sentence: "crimes in only 8 months of 2022 and 9 months of 2023 for Tucson". It says that they aren't in a change. */
export function cutsSay(cuts: Cut[], name: string): string {
  const [first] = cuts;
  if (!first) return "";
  const out = `${cuts.length === 1 ? "that year isn’t" : "those years aren’t"} in it.`;
  if (cuts.length > 1 && cuts.every((c) => c.months && c.none === first.none)) {
    const parts = cuts.map((c) => `${months(c.months!)} of ${c.year}`);
    return `The FBI’s file has ${first.none ? "crimes in " : ""}only ${parts.slice(0, -1).join(", ")} and ${parts.at(-1)} for ${name}, so ${out}`;
  }
  return `${cuts.map((c) => cutSays(c, name)).join(" ").replace(/\.$/, "")}, so ${out}`;
}
/** Why it stands beside nobody. */
export const cutWhy = (cut: Cut, name: string) => `${cutSays(cut, name).replace(/\.$/, "")}, so we don’t compare it.`;
/** For a list, behind "Left out: 3". */
export const CUT_FEW = "whose count of crimes isn’t a whole year";
/** For an agent, beside the number. */
export const cutNote = (cut: Cut, name: string) =>
  `${cutSays(cut, name)} The count is what was reported${cut.months === undefined ? "" : " in those months"}. Don’t work out a rate or a change with it, and don’t compare it.`;

/** The same for a query. In it a place is called p, and `whole(year)` is the whole count of a year in words of SQL. */
export function cutSQL(measure: string, years: string[], whole: (year: string) => string): string {
  const what = COUNT.exec(measure)?.[1];
  if (!what) return "";
  const keys = Object.entries(all).flatMap(([id, of]) =>
    Object.entries(of).map(([year, row]) => `${id}|${year}|${row[what === "violent" ? 1 : 2]}`),
  );
  const list = `(SELECT value FROM json_each('${JSON.stringify(keys)}'))`;
  return `(${years.map((y) => `p.id||'|'||${y}||'|'||CAST(${whole(y)} AS INTEGER) IN ${list}`).join(" OR ")})`;
}

const sentences = (say: string) => say.split(/(?<=\.) (?=[A-Z])/);
const plain = (n: number) => n.toLocaleString("en-US");
const or = (n: number) => (n ? plain(n) : "no");
type Told = { id: string; say: string; through?: string; short?: string; label?: string; bars?: unknown };
/** The ready-made fact about crime. engine/facts.py wrote it before anybody looked at the months. */
export function cutFact<F extends Told>(id: string, f: F): F {
  const of = f.id === "crime" ? all[id] : undefined;
  if (!of) return f;
  const newest = f.through?.slice(0, 4) ?? "";
  const row = of[newest];
  const counts = row && new RegExp(`\\b${or(row[1])} violent crimes? and ${or(row[2])} property crimes? in ${newest}\\.`).test(f.say);
  // A sentence that names another such year would hold this one against it.
  const others = Object.keys(of).filter((y) => y !== newest);
  const kept = sentences(f.say).filter((s) => !others.some((y) => s.includes(y)));
  if (!row || !counts) return kept.length === sentences(f.say).length ? f : { ...f, say: kept.join(" "), bars: undefined };
  const cut = cutYear(id, "results-crime/police_violent", newest, row[1])!;
  const [first = ""] = kept;
  const name = /^(?:Police in )?(.+?)(?:['’]s? police department)? reported /.exec(first)?.[1] ?? "this place";
  const area = kept.find((s) => /Cities with their own police/.test(s));
  return {
    ...f,
    say: [cutSays(cut, name), cut.months === 0 ? "" : first.replace(/ in \d{4}\.$/, cut.months === undefined ? "$&" : " in those months."), area, cut.months === 0 ? "So we can’t say how many there were." : "So there is no rate for the year."].filter(Boolean).join(" "),
    short: cut.months === undefined ? plain(row[1]) : `${cut.months} of 12`,
    label: cut.months === undefined ? `violent crimes reported, ${newest}` : `months of ${newest} ${cut.none ? "have crimes" : "are"} in the FBI’s file`,
    bars: undefined,
  };
}

/** A line of the national story about crime: "Police counted 26% fewer violent crimes in 2025 than in 2022." */
export function cutLine<R extends { id?: string; name: string; say: string }>(row: R): R {
  const of = row.id ? all[row.id] : undefined;
  const cuts = Object.entries(of ?? {}).filter(([y]) => row.say.includes(y));
  if (!cuts.length) return row;
  const said = cuts.map(([y, r]) => cutSays({ year: y, ...(r[0] !== null && { months: r[0] }), ...(r[3] && { none: true }) }, row.name));
  return { ...row, say: `We can’t say. ${said.join(" ")}`, bars: undefined, beside: undefined };
}
