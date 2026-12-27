import { cutYear, type Cut } from "./months.ts";
import type { Receipt } from "../../site/src/country/receipt.ts";
import type { RiseFact } from "../../site/src/country/rise.ts";
import { Amount, trust } from "../../site/src/country/checked.ts";
import { lines, settled } from "../../site/src/country/settled.ts";
import { withoutPayOfOne } from "./alone.ts";
import { billsRight } from "./bills.ts";
import { withoutLost, type Databases } from "./data.ts";
import { called } from "../../site/src/country/words.ts";
import { spoken, systemOf } from "./systems.ts";
import { keeping } from "./kept.ts";
import { termDay } from "../../site/src/country/seats.ts";
import { parishOf, served } from "./parish.ts";
import type { Kind } from "./subjects.ts";
import type { Laws, Plan } from "./taxes.ts";
import type { Period } from "./wording.ts";
import { nothing } from "./steady.ts";
import { countedAnew } from "./counted.ts";
import { filledIn } from "./unsure.ts";
import type { Charges } from "./charged.ts";
import { ownSpending } from "./own-spending.ts";

/* Everything the records say about one place, read once, so that an answer, the next questions and every tool get the same
   numbers by the same rules. The rules for which year to trust are the ones of engine/facts.py, which writes the pages. */

export type Figure = {
  period: string;
  value: number;
  status: string;
  through: string;
  /** Where it is kept, so that anybody can look up the same number. */
  measure: string;
  category: string;
  period_type: string;
  unit: string;
};
/** Everything about a number but the number. */
export type Dated = Omit<Figure, "value">;
/** A line of what a place spent. It has no `value`, because nobody reviews the national file for a single place: its Amount says what
    may be told. See site/src/country/checked.ts. */
export type Spent = Dated & { amount: Amount };
export type Fact = {
  id: string;
  rule?: string;
  record: string;
  question: string;
  say: string;
  short?: string;
  label?: string;
  source: string;
  by: string;
  url: string;
  through: string;
  beside?: string;
  rise?: RiseFact;
  receipt?: Receipt;
  /** So many letters of `say` are the first sentence of a receipt. */
  lead?: number;
};
export type Office = {
  pk: number;
  id: string;
  name: string;
  kind: Kind;
  state: string;
  stateName: string;
  county: string;
  website: string;
  function: string;
  population: number;
};
/** `add` is true when one of the two years is here already, and `years` are those that aren't. */
export type MissingFile = { id: string; publisher: string; years: number[]; add: boolean };
type Note = { measure: string; category: string; period: string; kind: string; note: string };
type Rows = { place: Office; figures: Map<string, Figure[]>; spent: Map<string, Spent[]>; notes: Note[]; facts: Fact[] };
export type Source = { id: string; publisher: string; title: string; url: string };

const key = (measure: string, category = "") => measure + "|" + category;
const money = "spending-governments/";
const people = "about-population/population";
/** What a place spent, and what of it went into buildings, equipment and land. */
const SPENT = new Set([money + "spending", money + "capital"]);

/** Washington's own files are newer than the national ones. Each stands for the national number that means the same. */
const sao = "wa/spending-cities-and-counties/sao_spending";
const washington: Record<string, [measure: string, category: string]> = {
  [key(money + "spending")]: [sao, ""],
  [key(money + "spending", "Police")]: [sao, "Police and sheriff"],
  [key(money + "spending", "Fire")]: [sao, "Fire and emergency medical services"],
  [key(money + "spending", "Roads")]: [sao, "Streets and roads"],
  [key(money + "spending", "Libraries")]: [sao, "Libraries"],
  [key(money + "spending", "Parks and recreation")]: [sao, "Parks"],
  [key(money + "spending", "Jails and courts")]: [sao, "Courts and jail"],
  [key(money + "capital")]: ["wa/spending-cities-and-counties/sao_capital", ""],
  [key(money + "revenue")]: ["wa/spending-cities-and-counties/sao_revenue", ""],
  [key(money + "revenue", "Property tax")]: ["wa/taxes-property/property_tax_own_levy", ""],
  [key("spending-schools/current")]: ["wa/spending-schools/school_spending_per_student", ""],
  [key("results-crime/police_violent")]: ["wa/results-crime/crime_nibrs", "Violent crime"],
  [key("results-crime/police_property")]: ["wa/results-crime/crime_nibrs", "Property crime"],
  [key("results-crime/sheriff_violent")]: ["wa/results-crime/crime_nibrs_sheriff", "Violent crime"],
  [key("results-crime/sheriff_property")]: ["wa/results-crime/crime_nibrs_sheriff", "Property crime"],
  [key(people)]: ["wa/about-population/population", ""],
};
/** What only Washington has for each place. */
const own = [
  "wa/results-crime/police_officers",
  "wa/results-schools/student_graduation",
  "wa/results-schools/student_math",
  "wa/results-schools/student_ela",
  "wa/results-schools/student_attendance",
  "wa/taxes-property/property_tax_own_rate",
  "wa/results-homelessness/homeless_pit",
  "wa/results-traffic/traffic_deaths_fars",
  "wa/spending-schools/school_enrollment_k12",
  "wa/spending-schools/school_spending_per_student",
  "wa/spending-schools/school_spending",
  "wa/spending-schools/school_staff",
];
/** What each state's own file adds: numbers that stand for a national one, and numbers that only it has. */
const states: Record<string, { as: typeof washington; own: string[] }> = {
  wa: { as: washington, own },
  tx: { as: {}, own: ["tx/results/graduation"] },
};
/** Every state's file keeps a property tax rate under one of these names, so the next state's is found by itself. */
const ofState = (state: string) => ({
  as: states[state]?.as ?? {},
  own: [
    ...(states[state]?.own ?? []),
    ...ownSpending(state),
    ...["taxes", "taxes-who-gets-it", "taxes-schools"].map((file) => `${state}/${file}/rate`),
  ],
});

/** A county that runs only a few schools itself, while school districts run the others: Harris County, Texas has 299 students of its own among five million people.
    What is held for such a county says nothing about the schools in it. Where a county does run the schools, 4 in 100 people or more are students. The one rule
    for every answer, every comparison and the page of the county. */
export const runsFew = (kind: string, students: number | undefined, people: number) =>
  kind === "county" && students !== undefined && people > 0 && students / people < 0.03;
export const theFew = (county: string) => `the few schools that ${county} runs itself`;
export const onlyTheFew = (county: string) => `This is only about ${theFew(county)}. School districts run most of the others.`;
/** Those of some places that are such counties, by their id, each with its name. For whoever asks by the name of a measure and opens no place. */
export async function fewAmong(db: D1Database, ids: string[]): Promise<Map<string, string>> {
  const { results } = await db
    .prepare(
      `SELECT p.id,p.name,p.kind,p.population people,c.category,o.value FROM places p JOIN observations o ON o.place=p.pk AND o.measure=(SELECT pk FROM measures WHERE id='us/services-schools/students')
      JOIN categories c ON c.pk=o.category JOIN periods d ON d.pk=o.period WHERE p.id IN (SELECT value FROM json_each(?)) AND p.kind='county' ORDER BY d.period`,
    )
    .bind(JSON.stringify(ids))
    .all<{ id: string; name: string; kind: string; people: number; category: string; value: number }>();
  const found = new Map<string, string>();
  for (const id of new Set(results.map((r) => r.id))) {
    const mine = results.filter((r) => r.id === id);
    // Each of its systems with its newest count.
    const newest = new Map(mine.map((r) => [r.category, r.value]));
    if (runsFew(mine[0].kind, [...newest.values()].reduce((a, b) => a + b, 0), mine[0].people)) found.set(id, called(mine[0].name));
  }
  return found;
}

export class Book {
  /** The year somebody asked for, and whether an answer had to do without it. */
  asked?: Period;
  missed = false;
  /** What the state's law says about taxes here. Only a question about that reads it. */
  laws?: Laws;
  /** The one file that would say what happened to the tax rate here. From build/site/sets.json. */
  file?: MissingFile;
  /** The receipt of its county, when a town has none. Only the question about that asks. */
  county?: { name: string; fact: Fact };
  /** The middle property tax rate of the places like it in its state, and how many they are. Only the question about its rate reads it. */
  middle?: { n: number; middle: string };
  /** The property tax that a school district put to its voters. */
  plan?: Plan;
  /** What each one on the bill charges here, now and some years before. Only the question why it goes up reads it. */
  charges?: Charges;
  readonly rows: Rows;
  readonly home: Rows | undefined;
  readonly country: Rows;
  readonly sources: Map<string, Source>;
  /** The state's own file, by the same keys as the national one. */
  readonly local: Rows | undefined;
  /** The name a county keeps its schools under, as in "Wake County Schools". */
  readonly system: string;
  /** False for a district that shares its county's file with a larger one, as Hickory's does with Catawba County's. An address
      such as /nc/catawba-county/ask/students opens the larger one, so this one has none. */
  readonly main: boolean;
  /** The name of the one school system that a county or a city runs. Nobody has to say it: New York City's schools are its own. */
  readonly schools: string;
  constructor(
    rows: Rows,
    home: Rows | undefined,
    country: Rows,
    sources: Map<string, Source>,
    local: Rows | undefined = undefined,
    system = "",
    schools = system,
    main = true,
  ) {
    this.rows = rows;
    this.home = home;
    this.country = country;
    this.sources = sources;
    this.local = local;
    this.system = system;
    this.main = main;
    this.schools = system || schools;
  }
  /** The place itself, without the name its schools are kept under. */
  itself() {
    const b = new Book(this.rows, this.home, this.country, this.sources, this.local);
    b.asked = this.asked;
    return b;
  }
  get place() {
    return this.rows.place;
  }
  /** Whether its schools are only a few of those in the county. All of its systems count together, whichever of them is open. */
  get few() {
    const lists = [...this.rows.figures].filter(([k]) => k.startsWith("services-schools/students|"));
    const students = lists.length ? lists.reduce((n, [, list]) => n + list.at(-1)!.value, 0) : undefined;
    return runsFew(this.kind, students, this.place.population);
  }
  get id() {
    return this.rows.place.id;
  }
  get kind() {
    return this.rows.place.kind as Kind | "country" | "district" | "tribe";
  }
  get name() {
    // "Crime in United States" is nobody's sentence.
    const the = ["us", "dc"].includes(this.id) ? "the " : "";
    return spoken(this.system) || the + called(this.rows.place.name);
  }
  /** Says if a number comes from the state's own file. */
  isLocal(measure: string, category = "") {
    return !!this.local?.figures.has(key(measure, category));
  }
  /** Every year we have, the oldest first. A number its own source note doubts isn't in it. */
  all(measure: string, category = "", of?: Rows): Figure[] {
    if (SPENT.has(measure)) throw new Error("Spending has its own way out, with what is known about it: ask spent().");
    const from = of ?? (this.isLocal(measure, category) ? this.local! : this.rows);
    const kept =
      (this.schools && from === this.rows && !category && measure.includes("-schools/")
        ? from.figures.get(key(measure, this.schools))
        : undefined) ??
      from.figures.get(key(measure, category)) ??
      [];
    const bad = this.doubts(measure, category, from);
    return bad.size ? kept.filter((f) => !bad.has(f.period)) : kept;
  }
  /** The same for what it spent, each with whether somebody has confirmed it. What a state's own office counts is confirmed. */
  spent(category = "", name: "spending" | "capital" = "spending", of?: Rows): Spent[] {
    const measure = money + name;
    const from = of ?? (this.isLocal(measure, category) ? this.local! : this.rows);
    const theirs = from.figures.get(key(measure, category));
    const kept =
      theirs?.map(({ value, ...f }) => ({ ...f, amount: new Amount(value, "confirmed") })) ??
      from.spent.get(key(measure, category)) ??
      [];
    const bad = this.doubts(measure, category, from);
    return bad.size ? kept.filter((f) => !bad.has(f.period)) : kept;
  }
  /** Every line of one year of the national file, the total too. */
  spentIn(period: string): Spent[] {
    return [...this.rows.spent]
      .filter(([k]) => k.startsWith(money + "spending|"))
      .flatMap(([, list]) => list.filter((f) => f.period === period));
  }
  /** The years that a number is here for. */
  years({ measure, category }: Dated): Dated[] {
    const id = measure.replace(/^us\//, "");
    return SPENT.has(id) ? this.spent(category, id === money + "capital" ? "capital" : "spending") : this.all(id, category);
  }
  private doubts(measure: string, category: string, of: Rows) {
    // A year that is doubted in one of a department's two counts is out of both, as on the place's page.
    const crimes = /^(results-crime\/\w+_)(?:violent|property)$/.exec(measure)?.[1];
    const doubted = crimes ? [crimes + "violent", crimes + "property"] : [measure];
    // So is one that the FBI's file has only in part. It has a way out of its own: ask cut().
    const parts = crimes ? doubted.flatMap((m) => (of.figures.get(key(m)) ?? []).filter((f) => cutYear(of.place.id, m, f.period, f.value))) : [];
    return new Set([
      ...parts.map((f) => f.period),
      ...of.notes
        .filter(
          (n) =>
            n.kind === "likely_error" &&
            doubted.includes(n.measure) &&
            (n.category === category || !n.category),
        )
        .map((n) => n.period),
    ]);
  }
  /** The years of crimes that the FBI's file has only in part, the oldest first, each with its count. See months.ts. */
  cuts(measure: string, category = ""): { f: Figure; cut: Cut }[] {
    if (this.isLocal(measure, category)) return [];
    const whole = this.rows.figures.get(key(measure)) ?? [];
    return (this.rows.figures.get(key(measure, category)) ?? []).flatMap((f) => {
      const cut = cutYear(this.id, measure, f.period, whole.find((x) => x.period === f.period)?.value);
      return cut ? [{ f, cut }] : [];
    });
  }
  /** Such a year, where it is the newest one or the one that was asked for. */
  cut(measure: string, category = "") {
    const newest = this.all(measure, category).at(-1)?.period ?? "";
    return this.cuts(measure, category).findLast(({ f }) => (this.asked ? inYear(f, this.asked) : f.period > newest));
  }
  /** The newest, or the year that was asked for. */
  last(measure: string, category = "", of?: Rows) {
    return this.pick(this.all(measure, category, of));
  }
  pick<T extends Dated>(list: T[]): T | undefined {
    if (!this.asked || !list.length) return list.at(-1);
    const found = list.findLast((f) => inYear(f, this.asked!));
    if (!found) this.missed = true;
    return found ?? list.at(-1);
  }
  at(measure: string, period: string, category = "", of?: Rows) {
    return this.all(measure, category, of).find((f) => f.period === period);
  }
  /** The same number for the whole state. */
  forState(measure: string, period: string, category = "") {
    return this.home && this.kind !== "state" ? this.at(measure, period, category, this.home) : undefined;
  }
  /** The first year that can stand beside the newest, and the reason nothing earlier can. */
  since(measure: string, category = "") {
    const from = this.isLocal(measure, category)
      ? this.local!.notes
      : [...this.country.notes, ...this.rows.notes];
    const last = from
      .filter((n) => n.kind === "series_break" && n.measure === measure && n.category === category)
      .sort((a, b) => a.period.localeCompare(b.period))
      .at(-1);
    // Two marks can be on one count: the publisher's, and the day on which another district joined. One after the newest number changes nothing yet.
    const anew = countedAnew(this.id, measure);
    if (anew && anew.from > (last?.period ?? "") && this.all(measure, category).some((f) => f.period >= anew.from)) return anew;
    return { from: last?.period ?? "", why: last?.note ?? "" };
  }
  fact(id: string) {
    return this.rows.facts.find((f) => f.id === id);
  }
  /** What a dollar of one year was worth in another. */
  worth(from: string, to: string) {
    const at = (period: string) => this.at("about-inflation/cpi_us", period, "", this.country)?.value;
    const [a, b] = [at(from), at(to)];
    return a && b ? b / a : undefined;
  }
  /** The people who lived there on the July 1 nearest the middle of the year that ended then. The rule of `people` in
      engine/facts.py and of populationSQL in national.ts. */
  residents(f: Dated) {
    if (this.parish(f)) return;
    const list = this.all(
      people,
      "",
      this.isLocal(people) && f.measure.startsWith("wa/") ? this.local : this.rows,
    );
    const end = /^\d{4}-\d\d/.test(f.through) ? f.through : f.period.replace("FY", "").slice(0, 4) + "-12-31";
    const year = +end.slice(0, 4) - Number(+end.slice(5, 7) < 6);
    if (!list.length) return this.place.population >= 50 ? this.place.population : undefined;
    const best = [...list].sort((a, b) => Math.abs(+a.period - year) - Math.abs(+b.period - year))[0];
    // Counted inside borders that came later, so they aren't the people this money was for. See borders.ts.
    const moved = this.rows.notes.some(
      (n) => n.measure === people && n.kind === "restated" && n.period === best?.period,
    );
    return !moved && best && Math.abs(+best.period - year) <= 2 && best.value >= 50 ? best.value : undefined;
  }
  /** The parish that a city's money is spent on, when the city governs all of it. */
  parish(f: Dated) {
    return parishOf(this.id, f.measure);
  }
  /** What another official number says against this one. Then it is told with that sentence, and never compared.
      registry/pairs.json has the pairs, and engine/contradict.py puts the note there. */
  contradicted(f: Dated) {
    return this.rows.notes
      .find(
        (n) =>
          n.kind === "contradicts" &&
          "us/" + n.measure === f.measure &&
          n.category === f.category &&
          n.period === f.period,
      )
      ?.note.replaceAll("'", "’");
  }
  /** The people its police serve and what the source says of them, when they aren't the city's own. */
  policed(f: Dated) {
    return this.rows.notes
      .filter(
        (n) => n.kind === "context" && n.measure === f.measure.replace(/^us\//, "") && n.period === f.period,
      )
      .map((n) => served(n.note))
      .find(Boolean);
  }
  /** The newest count of residents, and the one its change starts from. `far` says that the change is too big, or came too much
      in one year, to be only people who came or left. The rules of `lived` and `jumped` in engine/facts.py. */
  lived() {
    const list = this.all(people).filter((f) => f.period <= "2099");
    const now = this.pick(list);
    if (!now) return;
    const since = (year: string) => list.find((f) => f.period.startsWith(year));
    const [first, second] = [since("2020"), since("2021")];
    // In 2020 students and others were away, so some towns look half empty that July.
    const then =
      first && second && first.value && Math.abs(second.value / first.value - 1) > 0.05 ? second : first;
    if (!then || then.period >= now.period || !then.value) return { now };
    const big = then.value >= 100 && Math.abs(now.value / then.value - 1) > 0.25;
    const years = list.filter((f) => f.period >= "2021" && f.period <= now.period);
    const steps = years.slice(1).map((f, i) => (years[i].value ? Math.abs(f.value / years[i].value - 1) : 0));
    const most = Math.max(0, ...steps);
    const whole = years[0]?.value ? Math.abs(years.at(-1)!.value / years[0].value - 1) : 0;
    return { now, then, big, far: big || most > 0.1 || (most > 0.05 && most > 0.7 * whole) };
  }
  /** What the source says beside a number, such as who pays a debt back. */
  beside(f: Dated) {
    return this.rows.notes.find(
      (n) =>
        n.kind === "context" && n.measure === f.measure && n.category === f.category && n.period === f.period,
    )?.note;
  }
  /** Did the Census Bureau fill in more than half of this total? */
  guessed(period: string, what: string, file = money) {
    return (
      (this.rows.figures.get(key(file + "estimated_share", what))?.find((f) => f.period === period)?.value ??
        0) > 50
    );
  }
  private kept?: string;
  /** The newest year of money that hangs together with the one before it. Some federal files miss whole lines: Cuyahoga
      County's property tax falls from $386 million to $14 million. The rule of `edition` in engine/facts.py. */
  edition(): string {
    if (this.kept !== undefined) return this.kept;
    const spent = (category: string) => (period: string) =>
      this.rows.spent.get(key(money + "spending", category))?.find((f) => f.period === period)?.amount;
    const taxed = (period: string) => {
      const f = this.rows.figures.get(key(money + "revenue", "Property tax"))?.find((x) => x.period === period);
      return f && new Amount(f.value, "confirmed");
    };
    const jumps = (after?: Amount, before?: Amount) => {
      const times = after && before?.some ? after.over(before) : 0;
      if (!before?.above(999_999)) return !!after?.above(4e6) && times > 20;
      return !after?.some || times < 0.25 || times > 4;
    };
    const periods = [
      ...new Set(
        [...this.rows.spent]
          .filter(([k]) => k.startsWith(money + "spending|"))
          .flatMap(([, l]) => l.map((f) => f.period)),
      ),
    ]
      .sort()
      .reverse();
    const steady = [spent(""), spent("Police"), taxed];
    const at = periods.findIndex(
      (p, i) => i === periods.length - 1 || !steady.some((of) => jumps(of(p), of(periods[i + 1]))),
    );
    // A total the Census Bureau mostly filled in says little when the place reported the year before.
    const [now, then] = [periods[at], periods[at + 1]];
    this.newest = now ?? "";
    const reported = then >= "FY2022" && this.guessed(now, "Spending") && !this.guessed(then, "Spending");
    return (this.kept = (reported ? then : now) ?? "");
  }
  /** Says that a newer total exists and that nobody reported it. */
  skipped(f: Dated) {
    if (this.asked || !f.measure.startsWith("us/") || !this.guessed(this.newest, "Spending")) return;
    if (f.period >= this.newest) return;
    return `A number for ${this.newest.replace("FY", "")} exists, but the Census Bureau filled in most of it.`;
  }
  private newest = "";
  /** One line of what a place collected: the number, the number the Census Bureau filled in, or a hole. */
  took(category = "") {
    return this.line("revenue", category, this.all(money + "revenue", category), (f) => f.value > 0);
  }
  /** The same for one line of what it spent. */
  spends(category = "") {
    // An amount below zero isn't a hole. The answer says what it can be.
    return this.line("spending", category, this.spent(category), (f) => f.amount.some || f.amount.below);
  }
  private line<T extends Dated>(
    name: "spending" | "revenue",
    category: string,
    all: T[],
    some: (f: T) => boolean,
  ): { f: T; soft?: true } | { hole: string } | undefined {
    const measure = money + name;
    if (this.isLocal(measure, category)) {
      // The newest year can still change, and many places haven't sent it yet. Washington's own pages wait for it, too.
      const list = all.filter((x) => x.status !== "partial");
      const done = list.filter((x) => x.status !== "provisional");
      const f = this.asked ? this.pick(list) : (done.at(-1) ?? list.at(-1));
      return f && { f };
    }
    const list = all;
    const asked = this.asked && list.findLast((f) => inYear(f, this.asked!));
    if (this.asked && !asked) this.missed = true;
    const year = asked?.period ?? this.edition();
    if (!year) return;
    const f = list.find((x) => x.period === year);
    if (!f || !some(f)) return { hole: year };
    // One line can be reported inside a total that mostly wasn't, and the other way around. Each has its own mark.
    return filledIn(f) ? { f, soft: true } : { f };
  }
  debt(): { f: Figure; soft?: true } | { hole: string } | undefined {
    const measure = money + "debt";
    const doubted = this.doubts(measure, "", this.rows).size > 0;
    const rows = this.all(measure).filter((f) => !doubted || f.period > "FY2017");
    let f = this.pick(rows);
    const before = f && rows[rows.indexOf(f) - 1];
    if (
      f &&
      !this.asked &&
      before &&
      before.value >= 1e6 &&
      !(before.value / 4 <= f.value && f.value <= before.value * 4)
    )
      f = before;
    const year = f?.period ?? this.edition();
    if (!year) return;
    if (!f || f.value < 1000) return { hole: year };
    return filledIn(f) ? { f, soft: true } : { f };
  }
  source(measure: string): Source | undefined {
    const id = measure.split("/").slice(0, 2).join("/");
    return this.sources.get(id) ?? this.sources.get("us/" + measure.split("/")[0]);
  }
}
/** "2024" is the year a fiscal year ended in, or a school year began or ended in. */
export function inYear(f: Pick<Dated, "period" | "through">, asked: Period) {
  if (asked.school) return f.period === asked.year;
  if (/^\d{4}-\d\d$/.test(f.period) && !f.through.startsWith(f.period))
    return f.period.startsWith(asked.year) || f.period.endsWith("-" + asked.year.slice(2));
  return f.period.startsWith("FY") && /^\d{4}/.test(f.through)
    ? f.through.startsWith(asked.year)
    : f.period.replace("FY", "").startsWith(asked.year);
}

const placeSQL = `SELECT p.pk,p.id,p.name,p.kind,p.state,p.county,p.website,p.function,p.population,coalesce(s.name,'') stateName
  FROM places p LEFT JOIN places s ON s.id=p.state WHERE p.id=? AND p.active=1`;
const figuresSQL = `SELECT substr(m.id,4) k,m.id measure,m.unit,c.category,d.period,d.period_type,o.value,e.status,e.through FROM observations o
  JOIN measures m ON m.pk=o.measure JOIN categories c ON c.pk=o.category JOIN periods d ON d.pk=o.period JOIN editions e ON e.pk=o.edition
  WHERE o.place=(SELECT pk FROM places WHERE id=?) ORDER BY o.measure,c.category,d.period`;
const notesSQL = `SELECT substr(m.id,4) measure,n.category,n.period,n.kind,n.note FROM notes n JOIN measures m ON m.pk=n.measure
  WHERE n.place=(SELECT pk FROM places WHERE id=?) AND (n.kind<>'context' OR m.id='us/spending-governments/debt' OR m.id LIKE 'us/results-crime/police_%')`;
const factsSQL = "SELECT json FROM facts WHERE place=(SELECT pk FROM places WHERE id=?)";

function sorted<T extends Dated>(rows: (T & { k: string })[]) {
  const held = new Map<string, T[]>();
  for (const { k, ...f } of rows) {
    const at = key(k, f.category);
    (held.get(at) ?? held.set(at, []).get(at)!).push(f as unknown as T);
  }
  return held;
}
async function rows(db: D1Database, id: string): Promise<Rows | undefined> {
  const [place, figures, notes, facts] = await db.batch<Office & Figure & Note & { k: string; json: string }>(
    [placeSQL, figuresSQL, notesSQL, factsSQL].map((sql) => db.prepare(sql).bind(id)),
  );
  if (!place.results[0]) return;
  const who = place.results[0];
  const spent = figures.results.filter((f) => f.k === money + "spending");
  const built = figures.results
    .filter((f) => f.k === money + "capital")
    .map(({ value, ...f }) => ({ ...f, amount: new Amount(value, trust(who, undefined, f.period), who.kind) }));
  return {
    place: who,
    figures: sorted(withoutPayOfOne(figures.results.filter((f) => !SPENT.has(f.k)), (f) => f.measure)),
    spent: sorted<Spent>([...lines(spent, who), ...built]),
    notes: notes.results,
    facts: settled<Fact>(
      JSON.parse(billsRight(id, facts.results[0]?.json ?? "[]")),
      spent,
      who,
      figures.results.filter(filledIn).map((f) => `${f.measure}|${f.category}|${f.through}`),
    ),
  };
}
/** The state's own numbers under the national names, and what only it has under its own. */
async function local(
  db: D1Database,
  place: Office,
  { as, own }: ReturnType<typeof ofState>,
): Promise<Rows | undefined> {
  const wanted = JSON.stringify([...new Set([...Object.values(as).map(([m]) => m), ...own])]);
  const [figures, notes] = await db.batch<Figure & Note>([
    db
      .prepare(
        `SELECT f.measure_id measure,m.unit,f.category,f.period,f.period_type,f.value,f.status,
        CASE WHEN f.data_through<>'' THEN f.data_through WHEN f.period_type IN ('calendar_year','tax_year') THEN f.period||'-12-31' ELSE '' END through
        FROM figures f JOIN measures m ON m.id=f.measure_id WHERE f.government_id=? AND f.measure_id IN (SELECT value FROM json_each(?))
        ORDER BY f.measure_id,f.category,f.period`,
      )
      .bind(place.id, wanted),
    db
      .prepare(
        "SELECT measure_id measure,category,period,kind,note FROM notes WHERE government_id=? AND kind<>'context' AND measure_id IN (SELECT value FROM json_each(?))",
      )
      .bind(place.id, wanted),
  ]);
  if (!figures.results.length) return;
  const held = new Map<string, Figure[]>();
  const said: Note[] = [];
  const names = [
    ...Object.entries(as).map(([k, [m, c]]) => ({ to: k, m, c })),
    ...[...new Set(figures.results.map((f) => key(f.measure, f.category)))].map((k) => {
      const at = k.indexOf("|");
      return { to: k, m: k.slice(0, at), c: k.slice(at + 1) };
    }),
  ];
  for (const { to, m, c } of names) {
    const list = figures.results.filter((f) => f.measure === m && f.category === c);
    if (!list.length) continue;
    held.set(to, list);
    const [measure, category] = [to.slice(0, to.indexOf("|")), to.slice(to.indexOf("|") + 1)];
    said.push(
      ...notes.results
        .filter((n) => n.measure === m && n.category === c)
        .map((n) => ({ ...n, measure, category })),
    );
  }
  return { place, figures: held, spent: new Map(), notes: said, facts: [] };
}

/** Washington's police also report to the state, which calls more kinds of crime violent and can count one crime twice. The
    pages and the comparisons have the FBI's counts, so the answers do too, unless the state's are newer or the only ones. */
function countedByFbi(national: Rows, state: Rows) {
  for (const who of ["police", "sheriff"]) {
    const pair = ["violent", "property"].map((what) => key(`results-crime/${who}_${what}`));
    const newest = (from: Rows) =>
      pair.map((k) => from.figures.get(k)?.at(-1)?.period ?? "").reduce((a, b) => (a < b ? a : b));
    if (newest(national) >= newest(state)) for (const k of pair) state.figures.delete(k);
  }
}

// The states and the country are beside almost every answer. An isolate serves one release, so it can keep them for the day of
// Congress, because their facts name its members.
const wideRows = keeping<Rows | undefined>(termDay);
const keep = (db: D1Database, id: string) => wideRows(id, () => rows(db, id));
const sourceLists = keeping<Map<string, Source>>();
const sourcesOf = (db: D1Database, state: string) =>
  sourceLists(state, async () => {
    const { results } = await db
      .prepare("SELECT id,publisher,title,url FROM sources WHERE id>=? AND id<?")
      .bind(state + "/", state + "0")
      .all<Source>();
    return new Map(results.map((s) => [s.id, s]));
  });

/** `city` is who somebody asked about, when the county runs its schools and keeps them under several names, or "*" for the
    largest of them. Without it, the book is about the place itself. */
export async function open(env: Databases, id: string, city = "", asked?: Period): Promise<Book | undefined> {
  const db = env.DB_us;
  const state = id.split("/")[0];
  const wide = id === state;
  const [mine, home, country, sources] = await Promise.all([
    wide ? keep(db, id) : rows(db, id),
    wide || state === "tribes" ? undefined : keep(db, state),
    keep(db, "us"),
    sourcesOf(db, "us"),
  ]);
  if (!mine || !country) return;
  // The state is kept for the whole life of an isolate, and a website can be lost any day.
  const here = { ...mine, place: await withoutLost(env, mine.place) };
  const file = wide ? undefined : (env as unknown as Record<string, D1Database | undefined>)["DB_" + state];
  const [theirs, its] = file
    ? await Promise.all([
        local(file, here.place, ofState(state)).catch(nothing),
        sourcesOf(file, state).catch(nothing),
      ])
    : [];
  if (theirs) countedByFbi(mine, theirs);
  const systems = [...mine.figures]
    .filter(([k]) => k.startsWith("services-schools/students|") && !k.endsWith("|"))
    .map(([k, list]) => ({ name: k.split("|")[1], size: list.at(-1)!.value }))
    .sort((a, b) => b.size - a.size);
  const system =
    mine.figures.has("services-schools/students|") || wide
      ? undefined
      : systems.find((s) => s.name === systemOf(systems.map((x) => x.name), city, here.place.id));
  const book = new Book(
    here,
    home,
    country,
    its ? new Map([...sources, ...its]) : sources,
    theirs,
    // "New York City School District" and "Guilford County School" are how the file writes them.
    city && system && /\bschools?(?: district)?$/i.test(system.name) ? system.name : "",
    systems.length === 1 ? system?.name : "",
    !system || system === systems[0],
  );
  book.asked = asked;
  return book;
}
