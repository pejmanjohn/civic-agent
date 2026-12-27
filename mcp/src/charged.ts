import type { Book } from "./book.ts";
import type { Databases } from "./data.ts";
import { everyHomes } from "./levels.ts";
import { livedIn, teachIn } from "./lookup.ts";
import { nothing } from "./steady.ts";
import { money } from "../../site/src/country/amounts.ts";

/* What each one on a property tax bill charged, and how much more than some years before. The tax rate doesn't say it: it goes down
   whenever the homes are worth more and the charges don't grow as fast.

   Every amount here is one that the state printed for that one body and that year. Nothing is worked out from a rate, nothing is
   averaged, and two bodies are never added up. What a body charged is from everybody it serves, so two of them don't compare in
   dollars, and nobody is called the one that grew the most. Read only for "Why is my property tax going up?". */

const LEVY: Record<string, string> = {
  wa: "wa/taxes-property/property_tax_own_levy",
  in: "in/taxes/levy",
  il: "il/taxes/billed",
  /** One amount for the county, the schools and the town together. New Jersey prints no parts of it. */
  nj: "nj/taxes/levy",
};
/** What Washington's counties and the state charged in one county. A county's own levy has the road tax in it, and homes in cities don't
    pay that. */
const BILLED = "wa/taxes-property/property_tax_billed";
const ASSESSED = "wa/taxes-property/assessed_value";
const BALLOTS = "wa/elections-schools/school_ballot_passed";
/** Five years, as in the survey of the typical bill. */
const SPAN = 5;
/** A bill of more years ago than this isn't the one somebody asks about. */
const OLD = 3;

export type Part = { name: string; was: number; now: number; cents?: number; some?: true };
export type Lack = { name: string; cents?: number; why?: string };
export type Charges = {
  was: string;
  now: string;
  parts: Part[];
  /** Who else is on the bill here, and can't be told. */
  lacks: Lack[];
  /** New Jersey: the one part is everybody together, and all of it is from this place. */
  whole?: true;
  /** How much more all that is taxed in the place is worth, new homes and all, where the state prints it. */
  value?: number;
  /** Washington: the county that the state's part is of. */
  county?: string;
  /** What voters last approved for the schools: "enrichment levy in February 2022". */
  voted?: string;
};
type Row = { id: string; measure: string; category: string; period: string; value: number };
type Body = { name: string; id: string; measure?: string; category?: string; some?: true };

const MONTHS =
  "January February March April May June July August September October November December".split(" ");
/** "2022-02-08 Capital levy (Tech)" */
function ballot(categories: string[], before: number) {
  const last = categories.filter((c) => /^\d{4}-\d\d-\d\d /.test(c) && +c.slice(0, 4) < before).sort().at(-1);
  if (!last) return;
  const what = last.slice(11).replace(/ \(.*$/, "");
  return `${what[0].toLowerCase()}${what.slice(1)} in ${MONTHS[+last.slice(5, 7) - 1]} ${last.slice(0, 4)}`;
}
const count = (n: number) =>
  ["", "one", "two", "three", "four", "five", "six", "seven", "eight", "nine", "ten"][n] ?? String(n);
const SCHOOLS = "The school districts";

export async function charges(env: Databases, b: Book): Promise<Charges | undefined> {
  const r = b.fact("tax-up")?.rise?.rates;
  const state = b.id.split("/")[0];
  const db = (env as unknown as Record<string, D1Database | undefined>)["DB_" + state];
  if (r?.of !== "rate" || !LEVY[state] || !db) return;
  const name = b.place.name;
  const town = ["city", "town"].includes(b.kind);
  const last = +r.now - (r.later ? 1 : 0);
  // North River's schools charge nothing of their own since 2008, and nobody asks about that year.
  if (last < new Date().getUTCFullYear() - OLD) return;
  const bodies: Body[] = [{ name, id: b.id }];
  const lacks: Lack[] = [];
  const row = (who: string) => r.rows.find((x) => x.name === who);
  let teach: { id: string; name: string; does?: string | null }[] = [];
  let county: { id: string; name: string } | undefined;
  if (town && state !== "nj") {
    const ids = b.place.county.split("|");
    const [found, { results: counties }] = await Promise.all([
      teachIn(env.DB_us, b.id),
      env.DB_us
        .prepare("SELECT id,name FROM places WHERE id IN (SELECT value FROM json_each(?))")
        .bind(JSON.stringify(ids))
        .all<{ id: string; name: string }>(),
    ]);
    teach = found ?? [];
    const both = row(SCHOOLS);
    const cents = (both ?? r.rows.find((x) => teach.some((t) => t.name === x.name)))?.cents;
    // One or two districts are told one by one. More of them share the place, and nobody knows what homes here pay to each.
    const lived = teach.length === 2 && !both ? await livedIn(env.DB_us, b.id) : undefined;
    if (teach.length === 2 || (teach.length === 1 && !both))
      for (const { id, name: school } of teach) {
        const mine = both ?? row(school);
        const some = teach.length === 2 && !mine ? !(lived && everyHomes(lived, id)) : mine?.some;
        bodies.push({ name: school, id, ...(some && { some }) });
      }
    else
      lacks.push({
        name: SCHOOLS,
        ...(cents && { cents }),
        ...(teach.length > 2
          ? { why: `${count(teach.length)} school districts share ${name}` }
          : teach.length === 1 && { why: `more than one school district has homes in ${name}` }),
      });
    // A place in two counties has the one where most of its people live, when the page names it.
    county = counties.length > 1 ? counties.find((c) => row(c.name)) : counties[0];
    const some = counties.length > 1 && ({ some: true } as const);
    if (!county) lacks.push({ name: "The county", ...(some && { why: `${name} is in ${count(ids.length)} counties` }) });
    else if (state !== "wa") bodies.push({ ...county, ...some });
    else
      bodies.push(
        { ...county, measure: BILLED, category: "County government", ...some },
        { id: county.id, name: "The state", measure: BILLED, category: "State schools", ...some },
      );
  }
  const { results } = await db
    .prepare(
      `SELECT government_id id,measure_id measure,category,period,value FROM figures
        WHERE government_id IN (SELECT value FROM json_each(?1)) AND measure_id IN (SELECT value FROM json_each(?2)) AND period>=?3`,
    )
    .bind(
      JSON.stringify([...new Set(bodies.map((x) => x.id))]),
      JSON.stringify([LEVY[state], ...(state === "wa" ? [BILLED, ASSESSED, BALLOTS] : [])]),
      String(last - SPAN),
    )
    .all<Row>();
  const at = (id: string, measure: string, category: string, year: number) =>
    results.find((x) => x.id === id && x.measure === measure && x.category === category && +x.period === year)?.value;
  const levy = (x: Body, year: number) => at(x.id, x.measure ?? LEVY[state], x.category ?? "", year);
  // A place that charges nothing isn't missing.
  const charged = bodies.filter((x) => levy(x, last) !== 0 || levy(x, last - 1) !== 0);
  const known = charged.filter((x) => levy(x, last) && levy(x, last - 1));
  const years = Array.from({ length: SPAN }, (_, i) => last - SPAN + i);
  const first = years.find((y) => known.every((x) => levy(x, y)));
  if (!known.length || first === undefined) return;
  // One district's cents of the dollar aren't known where the page has them for two together.
  const apart = known.some((x) => teach.length === 2 && teach.some((t) => t.id === x.id));
  const parts: Part[] = [];
  for (const x of charged) {
    const [was, now] = [levy(x, first), levy(x, last)];
    const cents = apart ? undefined : row(x.name)?.cents;
    // More than twice as much is mostly another way of counting. Washington names each levy, and there it is a vote.
    if (was && now && known.includes(x) && (state === "wa" || (now <= 2 * was && was <= 2 * now)))
      parts.push({ name: x.name, was, now, ...(cents && { cents }), ...(x.some && { some: true as const }) });
    else lacks.push({ name: x.name, ...(cents && { cents }) });
  }
  // What the county charged alone is a small part of any bill.
  if (!parts.some((p) => p.name === name || teach.some((t) => t.name === p.name))) return;
  const [before, after] = [at(b.id, ASSESSED, "", first), at(b.id, ASSESSED, "", last)];
  const value = before && after ? after / before - 1 : undefined;
  // Twice the value is a new neighborhood or new borders, and says nothing about one bill.
  if (value !== undefined && value > 1) return;
  const school = teach.length === 1 ? teach[0].id : b.kind === "school" ? b.id : undefined;
  const voted = ballot(
    results.filter((x) => x.measure === BALLOTS && x.id === school && x.value === 100).map((x) => x.category),
    last,
  );
  const said = (y: number) => String(r.later ? y + 1 : y);
  const every = parts.every((p) => p.cents);
  const adds = (p: Part) => change(p) * (every ? p.cents! : 1);
  return {
    was: said(first),
    now: said(last),
    // Whoever adds more to a bill comes first, where the page knows how the dollar is split.
    parts: parts.sort((x, y) => adds(y) - adds(x)),
    lacks,
    ...(state === "nj" && town && { whole: true as const }),
    ...(value !== undefined && { value }),
    ...(state === "wa" && county && { county: county.name }),
    ...(voted && { voted }),
  };
}

const change = (p: { was: number; now: number }) => p.now / p.was - 1;
/** Under one percent nobody sees it on a bill. */
const SAME = 0.01;
const size = (v: number) => `${Math.round(Math.abs(v) * 100)}%`;
const inside = (name: string) => (/^The /.test(name) ? "the " + name.slice(4) : name);
const joined = (list: string[]) =>
  list.length < 2 ? list.join("") : `${list.slice(0, -1).join(", ")} and ${list.at(-1)}`;
/** Whoever is on the bill and isn't in the numbers belongs beside them. */
const without = (list: Lack[]) =>
  list.length
    ? ` We can’t say it for ${joined(list.map((x) => (x.name === SCHOOLS ? "the schools" : inside(x.name))))}${list[0].why ? `, because ${list[0].why}` : ""}.`
    : "";

/** What went up, or that nothing did. `inflation` is how much a dollar lost in the same years. */
export function told(c: Charges, name: string, later?: true, inflation?: number) {
  const on = later
    ? { now: `on the ${c.now} bills`, was: `on the ${c.was} bills` }
    : { now: `in ${c.now}`, was: `in ${c.was}` };
  const ups = c.parts.filter((p) => change(p) >= SAME);
  const [first, ...more] = ups;
  const alone = c.parts.length === 1;
  const [one] = c.parts;
  const who = c.whole ? `The county, the schools and ${name} together` : one.name;
  if (!first) {
    const did = change(one);
    return {
      say: `${
        !alone
          ? c.parts.some((p) => change(p) > 0)
            ? `The ${count(c.parts.length)} we know on the bill here charged about as much ${on.now} as ${on.was}${c.parts.some((p) => change(p) <= -SAME) ? ", or less" : ""}`
            : `${c.parts.length === 2 ? "Neither of the two" : `None of the ${count(c.parts.length)}`} we know on the bill here charged more ${on.now} than ${on.was}`
          : `${who} charged ${did > -SAME ? `about as much ${on.now} as ${on.was}` : `**${size(did)} less** ${on.now} than ${on.was}`}`
      }.${without(c.lacks)}`,
    };
  }
  return {
    up: true as const,
    say: `${
      alone
        ? `${who} charged ${money(first.now)} ${on.now}, **${size(change(first))} more** than ${on.was}.`
        : `${first.name} charged **${size(change(first))} more** ${on.now} than ${on.was}${more.length ? `, ${more.length > 1 ? "" : "and "}${joined(more.map((p, i) => `${inside(p.name)} ${size(change(p))}${i ? "" : " more"}`))}` : ""}.`
    }${without(c.lacks)}`,
    note: [
      c.whole
        ? `That is from all owners in ${name}, and new homes pay a part of it. A fire district’s tax isn’t in it.`
        : alone
          ? "New homes pay a part of that. Others on the bill have charges of their own."
          : "That is from everybody each one serves, and new homes pay a part of it.",
      inflation !== undefined && `Inflation was ${size(inflation)}.`,
      c.voted && `Voters approve what the schools charge, such as the ${c.voted}.`,
    ]
      .filter(Boolean)
      .join(" "),
    big: size(change(first)),
    tells: `more property tax for ${c.whole ? `the county, the schools and ${name}` : inside(first.name)} ${on.now} than ${on.was}`,
  };
}
/** The rows of the table on the page. Whoever can't be told keeps a row, so that nobody takes the others for all of it. */
export const rowsOf = (c: Charges) => [
  ...c.parts.map((p) => ({ name: p.name, change: change(p), cents: p.cents, some: p.some })),
  ...c.lacks.map((x) => ({ name: x.name, change: undefined, cents: x.cents, some: undefined })),
];
/** Where the amounts come from, in front of who counted them. */
export const printed = (c: Charges) =>
  [
    `What each one charged is the amount the state prints for it, for ${c.was} and ${c.now}.`,
    c.county &&
      `For the state it is what it charged in all of ${c.county}. For the county it is without the road tax, which homes in a city don’t pay.`,
  ]
    .filter(Boolean)
    .join(" ");
/** Without the table the answer is the one of the page. */
export const chargesOr = (env: Databases, b: Book) => charges(env, b).catch(nothing);
