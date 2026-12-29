import { headlines } from "./headlines.ts";
import { termDate, termOver, termWhen } from "../../site/src/country/council-words.ts";
import { dayAt, termDay } from "../../site/src/country/seats.ts";
import { withoutPayOfOne } from "./alone.ts";
import { cutNote, cutYear } from "./months.ts";
import { heldRow } from "./corrected.ts";
import { cardFor } from "./cards.ts";
import { immediate, paired, stateRank } from "./questions.ts";
import { early } from "./own-spending.ts";
import { recordFor } from "./vocabulary.ts";
import { z } from "zod";
import { locate, normalize, weak, type Place, ranBy } from "./lookup.ts";
import { stateSearch, type Result } from "./search.ts";
import { knownBy, untested, waterIn } from "./water.ts";
import { pages } from "./routes.ts";
import { UserError } from "./errors.ts";
import { stillTheirs, withoutLost, type Databases } from "./data.ts";
import {
  answerFor,
  compares,
  countyName,
  forEach,
  justThis,
  manyOf,
  one,
  which,
  whichOnes,
} from "./compare.ts";
import { schooling, subjectsFor, type Kind } from "./subjects.ts";
import { countryAnswer } from "./country.ts";
import { fileOf } from "./files.ts";
import { localPeers } from "./local-peers.ts";
import { asksChange, overTime } from "./change.ts";
import { notHere, wantedHere, type Visit, type Gap } from "./help.ts";
import { aboutCongress, congress, represented } from "./congress.ts";
import { councilRecord, placeInCouncil } from "./council.ts";
import { itemOn, taxQuestion, taxRules } from "./taxes.ts";
import { both, inLegislature, legislature } from "./legislature.ts";
import { nothing as gone } from "./steady.ts";
import { filledIn, told as toldOf, unsureLine } from "./unsure.ts";
import { background, factId } from "../../site/src/country/civic.ts";
import { factsOf, SPENT } from "../../site/src/country/settled.ts";

const records = [
  "officials",
  "meetings",
  "laws",
  "elections",
  "budget",
  "spending",
  "taxes",
  "payments",
  "services",
  "results",
  "audits",
  "lawsuits",
  "about",
] as const;
const date = z.iso.date().optional();
export const placeInput = z.strictObject({
  place: z
    .string()
    .trim()
    .min(1)
    .max(240)
    .optional()
    .describe("Place id such as tx/marfa, or a city, county, school district or state by name."),
  address: z
    .string()
    .trim()
    .min(5)
    .max(200)
    .optional()
    .describe(
      "Street, city and state. Only when the person gave it for this and said yes to sending it to the Census Bureau. Never kept.",
    ),
  record: z.enum(records).optional(),
  date: date.describe("First date, inclusive. Use the same until for one day."),
  until: date,
  text: z.string().trim().min(1).max(100).optional(),
  offset: z.number().int().min(0).max(10000).optional(),
});
type Input = Omit<z.infer<typeof placeInput>, "address" | "place"> & { place: string };
type Square = {
  own?: "loaded" | "link" | "none";
  first_period?: string;
  last_period?: string;
  sources?: string[];
  national?: boolean;
  elsewhere?: string;
};
type SourceNote = { measure: string; category: string; period: string; note: string; kind: string };
type Fact = {
  topic?: string;
  id: string;
  rule?: string;
  record: string;
  question: string;
  say: string;
  label: string;
  source: string;
  through: string;
  url: string;
  by: string;
  /** Only the opening has these: how places like it did, what it leaves open, and the record that would say. */
  beside?: string;
  unknown?: string;
  add?: string;
};
export type Card = Omit<import("../../site/src/country/types").Card, "sources" | "leads"> & {
  county: string;
  sources: { id: string; title: string; publisher: string; url: string; none?: string; see?: string }[];
  leads: { record: string; title: string; url: string; updated: string }[];
  notes: SourceNote[];
  state: string;
  website: string;
  population: number | null;
  squares: Record<string, Square>;
  about: Square;
  lit: number;
};
type National = {
  previous: number | null;
  source_title: string;
  measure_id: string;
  label: string;
  category: string;
  period_type: string;
  period: string;
  value: number;
  unit: string;
  basis: string;
  status: string;
  through: string;
  source_id: string;
  url: string;
  record: string;
  publisher: string;
};
export const nationalSQL = `SELECT m.id measure_id,m.label,m.record,m.basis,m.unit,f.category,f.value,f.period_type,f.period,
    f.status,f.through,s.id source_id,s.url,s.publisher,s.title source_title,f.doc FROM figures f
    JOIN measures m ON m.pk=f.measure JOIN sources s ON s.pk=m.source`;

const topics: [(typeof records)[number], RegExp][] = [
  // "Has our water broken any rules?" is about water, not about laws.
  [
    "results",
    /\b(?:drinking|tap|city|town|our|my) water\b(?! (?:bills?|rates?|districts?|towers?|departments?|meters?))|\bwater\b.*\b(?:safe\w*|quality|violat\w*|test\w*|rules?|drink\w*|lead|clean)\b|\b(?:safe|clean)\b.*\bwater\b/,
  ],
  ["taxes", /assessed value|\bget a break\b.*\btax|homes? value.*\btaxed|\btaxed\b.*\bhomes? value/],
  ["budget", /police budget|approved budget/],
  ["spending", /rent relief|jail.*(cost|spen)|spen.*jail/],
  // Who sits in Congress, and how they voted, isn't about how many people here voted.
  ["officials", /\b(?:senators?|congress(?:man|woman|person|ional)?|representatives?)\b/],
  ["laws", /council\b.*\bvot|\bvot\w*\b.*\bcouncil|roll call/],
  ["meetings", /minutes|agenda|meetings?|speak before/],
  ["lawsuits", /lawsuit|litigation|settlement/],
  ["laws", /\b(?:data centers?|farm bill|legislation|bill (?:pass|in congress|vote))\b/],
  ["officials", /delegate|represents?|speaks for .*congress/],
  ["taxes", /wa cares|property tax revenue/],
  ["services", /troopers?|state patrol/],
  ["results", /shooting|overdose|graduat/],
  [
    "laws",
    /ordinance|zoning|legal|duplex|\brules?\b|\blaws?\b|allowed|power to|eviction|ban |district lines|bill do|who decides|justices/,
  ],
  ["officials", /who (is|are|serves|holds)|holds this seat|incumbent|roster|officials|mayor/],
  [
    "officials",
    /\b(?:on|members? of|seats? on|picked for|size of) (?:the |our )?(?:\w+ ){0,2}(?:council|board|commission)\b|\bcouncil ?(?:members?|seats?|wom[ae]n|m[ae]n)\b|\bcommissioners?\b/,
  ],
  ["audits", /audit/],
  ["elections", /(?:levy|bond).*pass|elect|ballot|campaign|vot(e|ing)|candidate|registered|ads? about/],
  [
    "results",
    /math|murder|homicide|crime|graduat|outcome|scores?|complaints|completions|finish|promised|tree cover/,
  ],
  [
    "about",
    /poverty|insurance|commute|households?|renters? |rent and|mortgage|born abroad|moved here|labor force|speak english|trip to work|inflation|food stamps/,
  ],
  [
    "services",
    /camera|tickets?|services?|library|jail|run the|buses|bus free|counselor|teaching|credentials|who provides|who comes|trash|social security/,
  ],
  ["payments", /paid|payments?|contracts?|vendors?|payees?|\bpay\b/],
  ["spending", /spen[dt]|expenditure|debt|revenue|police|cops|cost per|per student/],
  ["taxes", /tax|levy|levies|assessment/],
  ["budget", /budget|approv|deficit|shortfall|funding|earns?|cost to/],
  ["about", /unemployment|population|people live|ppl live|income|residents?|broadband|earnings/],
];

const stop = new Set(
  (
    "the for who what that how many from are this state where when does about city county school district united states " +
    "did have was has were their each our and with its much last year get they than most into all more any would can could " +
    "here government federal new which after before public general other through share lately recently now"
  ).split(" "),
);

function words(query: string) {
  return normalize(query)
    .replace(/\b(population|residents|ppl)\b/g, "people")
    .replace(/\bconstruction\b/g, "construction capital")
    .replace(/\b(operating expenses|outlays|expenses|expenditures)\b/g, "spending")
    .replace(/\b(farm|agricultural|agriculture)\b/g, "agricultur")
    .replace(/spen[dt]ing|spent/g, "spend")
    .replace(/taxes/g, "tax")
    .replace(/\b(cops|policing)\b/g, "police")
    .replace(/\b(kids?|pupils?)\b/g, "student")
    .replace(/\b(cameras|tickets|jails|levies|passed)\b/g, (w) =>
      w === "levies" ? "levy" : w === "passed" ? "pass" : w.slice(0, -1),
    )
    .replace(/pupils?|students/g, "student")
    .replace(/renters?/g, "rent")
    .replace(/\b(streets?|highways?|roads?)\b/g, "roads")
    .replace(/\bhospital\b/g, "hospitals")
    .replace(/\b(shootings?|murders?|homicides?)\b/g, "crime")
    .replace(/\b(troopers|officers)\b/g, (w) => w.slice(0, -1))
    .split(" ")
    .filter((t) => t.length > 2 && !stop.has(t));
}

export function changeWarning(value: number, previous: number | null) {
  if (previous === null) return;
  const a = Math.abs(value),
    b = Math.abs(previous);
  if (Math.max(a, b) > 4 * Math.min(a, b))
    return "The reported value changed by more than a factor of four. Check the previous period and source before comparing.";
}

export async function readPlace(env: Databases, id: string, query = "", record?: string, filter = false) {
  const db = env.DB_us;
  const [found, row] = await Promise.all([
    cardFor(env.ASSETS, id),
    db
      .prepare(
        `SELECT p.pk,p.population_year,t.json facts,${SPENT},(SELECT name FROM places WHERE id=p.state) stateName
        FROM places p LEFT JOIN facts t ON t.place=p.pk WHERE p.id=?`,
      )
      .bind(id)
      .first<{
        pk: number;
        population_year: string;
        facts: string | null;
        spent: string | null;
        filled: string | null;
        stateName: string;
      }>(),
  ]);
  if (!row) throw new UserError("Unknown place. Give its name and state, or its exact id.");
  const card = await withoutLost(env, { ...found, id });
  const near = [id, card.state, ...(card.county ?? "").split("|")];
  const theirs = async <T extends { url: string }>(list: T[]) =>
    (await Promise.all(list.map(async (x) => ((await stillTheirs(env, x.url, ...near)) ? [x] : [])))).flat();
  const { pk, population_year } = row;
  const terms = new Set(words(query).filter((w) => !words(card.name).includes(w)));
  const score = (text: string, type: string) =>
    (record === type ? 1 : 0) + [...new Set(words(text))].filter((t) => terms.has(t)).length * 2;
  const year = query.match(/\b(?:FY)?(?:19|20)\d{2}(?:-\d{2})?\b/i)?.[0].toUpperCase();
  const meant = meantBy(query, card.kind);
  const factScore = (f: Fact) =>
    (f.id === meant ? 20 : 0) +
    score([f.id, f.question, f.topic].join(" "), f.record) +
    (words(f.id).some((w) => terms.has(w)) ? 3 : 0);
  const matchWords = (text: string) =>
    words(text).filter(
      (t) =>
        terms.has(t) &&
        !["people", "work", "money", "put", "out", "per", "live", "help", "next", "own", "may"].includes(t),
    );
  const detailed =
    /capital|spen[dt]|revenue|income|street|road|highway|hospital|construction|rent|average|avg|crime|shooting|murder|homicide|fees|jail|insurance|poverty|mortgage|rent burden|rent and|housing|broadband|birth|abroad|commute|transit|trip to work|instruction|margin|uninsured|homeowners/i.test(
      query,
    );
  const fits = [...factsOf<Fact>(row, card), ...((card.facts ?? []) as Fact[])]
    .filter((f) => !filter || !record || f.record === record)
    .filter((f) => f.id !== "congress" || !query || aboutCongress(query))
    .filter((f) => !year || f.say.includes(year.replace("FY", "")))
    .sort((a, b) => factScore(b) - factScore(a));
  // Without a question nothing is nearer than the rest, so something civic is said first, and then what the page is known by.
  const civic = query ? undefined : fits.find((f) => !background(factId(f)));
  const facts = [...(civic ? [civic] : []), ...fits.filter((f) => f !== civic)]
    .slice(0, 2)
    .map(({ id, record, topic, question, say, through, source, by, url, label, beside, unknown, add }) => ({
      id,
      record,
      topic,
      question,
      say,
      through,
      source,
      by,
      url,
      label,
      beside,
      unknown,
      add,
    }));
  const covered =
    facts.length > 0 &&
    (!query ||
      (!detailed &&
        (matchWords(facts[0].id + " " + facts[0].question).length > 0 ||
          (facts[0].id === "people" && /population|people live|how many residents/i.test(query))))) &&
    !/\b(exact|measure|rank|compare|trend)\b|us\//i.test(query);
  const numbers = await db
    .prepare(
      `WITH series AS (SELECT f.*,lag(f.value) OVER (PARTITION BY f.measure,f.category,f.period_type ORDER BY f.period) previous
          FROM figures f WHERE f.place=? AND ?
          AND f.measure IS NOT (SELECT pk FROM measures WHERE id='us/officials-house-districts/land')),
      recent AS (SELECT *,row_number() OVER (PARTITION BY measure,category,period_type ORDER BY period DESC) pos
          FROM series WHERE (? IS NULL OR period=? OR period=?))
      SELECT m.id measure_id,m.label,m.record,m.basis,m.unit,f.category,f.value,f.period_type,f.period,
        f.status,f.through,f.previous,s.id source_id,s.url,s.publisher,s.title source_title FROM recent f
        JOIN measures m ON m.pk=f.measure JOIN sources s ON s.pk=m.source
        WHERE f.pos=1 ORDER BY (f.category='') DESC,f.period DESC,m.id,f.category LIMIT 160`,
    )
    .bind(pk, covered ? 0 : 1, year ?? null, year ?? null, year ? "FY" + year : "")
    .all<National>();
  const sources = new Map(card.sources.map((s) => [s.id, s]));
  const official = Object.entries({ ...card.squares, about: card.about })
    .flatMap(([kind, square]) =>
      (square.sources ?? []).flatMap((source_id) => {
        const source = sources.get(source_id);
        return source ? [{ ...source, source_id, record: kind }] : [];
      }),
    )
    .sort(
      (a, b) =>
        Number(b.record === record) - Number(a.record === record) || Number(!!b.none) - Number(!!a.none),
    )
    .slice(0, 6);
  const [links, leads] = await Promise.all([
    theirs(official),
    theirs(card.leads.filter((l) => !record || l.record === record).slice(0, 4)),
  ]);
  /** Of murders alone, the whole count of that year says which file it is. */
  const wholeOf = (f: Pick<National, "measure_id" | "category" | "period" | "value">) => (f.category ? numbers.results.find((x) => x.measure_id === f.measure_id && !x.category && x.period === f.period)?.value : f.value);
  const evidence = (f: National) => [f.label, f.measure_id.split("/").at(-1), f.category].join(" ");
  const relevance = (f: National) =>
    score(evidence(f), f.record) +
    (f.category && matchWords(f.category).length ? 8 : 0) +
    (f.measure_id.endsWith("/capital") && terms.has("capital") ? 10 : 0) +
    (f.measure_id.endsWith("/construction") && terms.has("construction") ? 12 : 0) +
    (f.measure_id.endsWith("/estimated_share") ? -5 : 0) +
    (query.includes(f.measure_id) ? 100 : 0) +
    (f.unit === "usd" && /cost|spend|paid|pay|money/i.test(query) ? 4 : 0);
  const national = withoutPayOfOne(numbers.results, (f) => f.measure_id)
    .filter(
      (f) =>
        !f.measure_id.includes("/margin_") && !heldRow(id, f) && (!f.category || words(f.category).some((t) => terms.has(t))),
    )
    .filter((f) => !filter || !record || f.record === record)
    .filter((f) => !facts.length || !/police|cops/i.test(query) || /police|sheriff/i.test(evidence(f)))
    .filter(
      (f) =>
        !facts.length ||
        matchWords(evidence(f)).length > 0 ||
        query.includes(f.measure_id) ||
        (/population/i.test(query) && f.measure_id.endsWith("/population")),
    )
    .sort((a, b) => relevance(b) - relevance(a))
    .slice(0, 4)
    .map(({ previous, ...f }) => {
      const { careful, ...number } = toldOf(f, card, f);
      const cut = cutYear(id, f.measure_id, f.period, wholeOf(f));
      return {
        ...number,
        government_id: id,
        warning: [cut ? cutNote(cut, card.name) : careful, !cut && changeWarning(f.value, previous)].filter(Boolean).join(" ") || undefined,
        how_known: undefined as string | undefined,
      };
    });
  for (const f of national)
    if (f.record === "results") {
      f.warning = (await untested(db, id, f.measure_id, f.category, f.period)) ?? f.warning;
      f.how_known = await knownBy(db, id, f.measure_id, f.category);
    }
  const surveys = [
    ...new Set(
      national.filter((f) => f.source_id === "us/about-people-and-homes").map((f) => f.source_title),
    ),
  ];
  const local = Object.entries(card.squares);
  const squares = {
    in: local.filter(([, s]) => s.own === "loaded").map(([k]) => k),
    not_in: local.filter(([, s]) => s.own !== "loaded").map(([k]) => k),
  };
  const national_records = local.filter(([, s]) => s.national).map(([k]) => k);
  const filed_through = Object.fromEntries(
    local.filter(([, s]) => s.own === "loaded").map(([k, s]) => [k, s.last_period]),
  );
  const elsewhere = Object.fromEntries(
    local.filter(([, s]) => s.elsewhere).map(([k, s]) => [k, s.elsewhere]),
  );
  const { name, kind, website, state, county, population, about, lit } = card;
  const changed = national.length
    ? (
        await db
          .prepare(
            `SELECT m.id measure,n.category,n.period,n.kind,n.note FROM notes n JOIN measures m ON m.pk=n.measure
        WHERE n.place=(SELECT pk FROM places WHERE id='us') AND n.kind='series_break'`,
          )
          .all<SourceNote>()
      ).results
    : [];
  const notes = [...(card.notes ?? []), ...(id === "us" ? [] : changed)]
    .filter(
      (n) =>
        national.some(
          (f) => n.measure === f.measure_id && n.category === f.category && n.period === f.period,
        ) || facts.some((f) => n.measure.startsWith(f.source + "/") && n.kind !== "context"),
    )
    .slice(0, 8);
  return {
    place: {
      id,
      name,
      kind,
      state,
      county,
      website,
      state_name: row.stateName,
      ...(!facts.some((f) => f.id === "people") && { population, population_year }),
      page: pages.government(id),
    },
    facts,
    national,
    ...(surveys.length && { surveys }),
    source_notes: notes,
    squares,
    national_records,
    filed_through,
    ...(Object.keys(elsewhere).length && { elsewhere }),
    about,
    lit,
    official_links: links.map(({ none, title, source_id, record, url, see, publisher }) => ({
      source_id,
      record,
      url,
      see,
      source_note: { title, none, publisher },
    })),
    leads: leads.map(({ title, record, url, updated }) => ({
      record,
      url,
      updated,
      source_note: { title },
      status: "found by machine, not checked",
    })),
  };
}

type EntryResult = {
  entries: { source_note: { title: string; text: string }; [key: string]: unknown }[];
  entry_coverage?: { first: string; last: string; total: number; note: string };
  next_offset?: number;
};
async function entries(
  env: Databases,
  id: string,
  input: Partial<Input>,
  national = false,
): Promise<EntryResult> {
  const state = env[("DB_" + id.split("/")[0]) as `DB_${string}`];
  const local = !national && state && id !== "us";
  const db = local ? state : env.DB_us;
  const key = local ? "e.government_id=?" : "e.place=(SELECT pk FROM places WHERE id=?)";
  if (input.date && input.until && input.until < input.date)
    throw new UserError("until must be on or after date.");
  const where = [key];
  const args = [id];
  for (const [col, value] of [
    ["record=", input.record],
    ["date>=", input.date],
    ["date<=", input.until],
  ] as const)
    if (value) {
      where.push("e." + col + "?");
      args.push(value);
    }
  const range = await db
    .prepare(
      "SELECT min(e.date) first,max(e.date) last,count(*) total FROM entries e WHERE " +
        key +
        " AND (? IS NULL OR e.record=?)",
    )
    .bind(id, input.record ?? null, input.record ?? null)
    .first<{ first: string; last: string; total: number }>();
  if (local && !range?.total) return entries(env, id, input, true);
  if (input.text) {
    const text = input.text.replace(/\bfarm bill\b/gi, "agricultural").replace(/\bfarm\b/gi, "agricultur");
    for (const token of text.split(/\s+/).slice(0, 10)) {
      where.push("instr(lower(e.title||' '||e.text),lower(?))>0");
      args.push(token);
    }
  }
  // A term on a council has a last day. One in Congress ends at noon of the day that stands there.
  const here = dayAt(id),
    ended = (until: string) => (local ? termOver(until, here) : until <= termDay());
  const offset = input.offset ?? 0;
  const { results } = await db
    .prepare(
      `SELECT e.id,e.record,e.date,e.until,e.status,e.url,e.doc,e.location,s.id source_id,e.title,e.text
    FROM entries e JOIN sources s ON ${local ? "s.id=e.source_id" : "s.pk=e.source"} WHERE ${where.join(" AND ")}
    ORDER BY e.date DESC,s.id,e.id LIMIT 7 OFFSET ?`,
    )
    .bind(...args, offset)
    .all<{ title: string; text: string; record: string; until: string }>();
  return {
    entry_coverage: range?.total
      ? { ...range, note: "These entries are a selection. Other votes or meetings may be missing." }
      : undefined,
    entries: results
      .slice(0, 6)
      .map(({ title, text, ...item }) => ({
        ...item,
        ...(item.record === "officials" && item.until.length === 7 && { term: `until ${termDate(item.until)}` }),
        // Who held the seat stays true, and that somebody holds it now doesn't.
        ...(item.record === "officials" &&
          item.until &&
          ended(item.until) && {
            ended: `This term ended ${item.until.length === 7 ? termWhen(item.until) : "on " + item.until}. The record doesn't say who holds the seat now.`,
          }),
        source_note: { title, text },
      })),
    next_offset: results.length > 6 ? offset + 6 : undefined,
  };
}

/** The numbers of the newest figures. One that we marked as a likely mistake when its file was read brings what we noted then, and is never told without it. */
async function reported(db: D1Database | undefined, result?: Result) {
  if (!db || !result?.figures?.length || result.answer) return;
  const { results } = await db
    .prepare(
      `SELECT f.measure_id,f.category,f.value,m.label,m.unit,f.period,f.status,s.publisher,s.url,
      (SELECT n.note FROM notes n WHERE n.government_id=f.government_id AND n.measure_id=f.measure_id AND n.category IN ('',f.category) AND n.period=f.period AND n.kind='likely_error' LIMIT 1) may_be_wrong
    FROM json_each(?) j JOIN figures f ON f.government_id=json_extract(j.value,'$.government_id')
      AND f.measure_id=json_extract(j.value,'$.measure_id') AND f.category=json_extract(j.value,'$.category')
      AND f.period=json_extract(j.value,'$.period') AND f.period_type=json_extract(j.value,'$.period_type')
    JOIN measures m ON m.id=f.measure_id JOIN sources s ON s.id=m.source_id ORDER BY j.key`,
    )
    .bind(JSON.stringify(result.figures.slice(0, 3)))
    .all<{ measure_id: string; period: string; value: number; url: string; may_be_wrong: string | null }>();
  // California prints a rate a second time without charter schools. Where there are none it is the same number, and only one of the two has the mark.
  const doubt = (f: (typeof results)[number]) => results.find((x) => x.may_be_wrong && x.period === f.period && x.value === f.value)?.may_be_wrong;
  return results.map((f) => {
    const { may_be_wrong: _, ...row } = f, why = doubt(f);
    return { ...row, url: fileOf(f.measure_id, f.period, f.url), ...(why && { may_be_wrong: why }) };
  });
}

/** A square with nothing of the place's own. */
const empty = (report: Report, record?: string) => !!record && report.squares.not_in.includes(record);
/** The fact that answers a question about each subject. */
const factFor: Record<string, string> = {
  police: "police",
  spending: "spending",
  "property-tax": "property-tax",
  debt: "debt",
  "per-student": "per-student",
  "class-size": "teachers",
  students: "students",
  "violent-crime": "crime",
  "median-income": "income",
  "median-rent": "rent",
  "tax-bill": "tax-bill",
  unemployment: "unemployment",
  growth: "people",
  graduation: "graduation",
  reading4: "reading",
  turnout: "voted",
};
const aboutWater = topics[0][1];
/** A county that runs schools is asked about them the way a district is. */
const about = (query: string, kind: string) =>
  (schooling(query) && kind !== "state" ? "school" : kind) as Kind;
const meantBy = (query: string, kind: string) =>
  aboutWater.test(query.toLowerCase())
    ? "water"
    : factFor[subjectsFor(query, about(query, kind))[0]?.id ?? ""];
/** Words too wide to say what a question is about. */
const wide = new Set(
  "spend cost money number total results records public report reported local people year first most services".split(
    " ",
  ),
);
/** Says if a text is about the same thing as the question, by a word they share that isn't the place's name. */
function shares(query: string, place: string) {
  const names = new Set(words(place));
  const asked = new Set(words(query).filter((w) => !names.has(w)));
  const narrow = [...asked].some((w) => !wide.has(w));
  return (text: string) => words(text).some((w) => asked.has(w) && (!narrow || !wide.has(w)));
}
/** What we hold on this record that is about the question. With no question, all of it. */
function answers(report: Report, record: string | undefined, query = "") {
  const about = shares(query, report.place.name);
  const facts = report.facts.filter(
    (f) => f.record === record && (!query || about([f.id, f.question, f.label, f.topic].join(" "))),
  );
  const national = report.national.filter(
    (f) =>
      f.record === record &&
      (!query || about([f.label, f.category, f.measure_id.split("/").at(-1)].join(" "))),
  );
  const meant = meantBy(query, report.place.kind);
  const exact = report.facts.find((f) => f.id === meant);
  const fact = exact ?? facts.at(0);
  // What the Census Bureau filled in describes places like this one, so it is never the answer about this one.
  const counted = national.filter(
    (f) =>
      !filledIn({ measure: f.measure_id, status: f.status }) &&
      !unsureLine(f.measure_id, f.category, report.place.kind),
  );
  return { exact, fact, number: counted.at(0), any: !!fact || national.length > 0 };
}

export async function place(env: Databases, input: Input, visit: Visit) {
  const notice = immediate(input.place + " " + (input.text ?? ""));
  if (notice) return { summary: notice };
  const db = env.DB_us;
  const found = await locate(db, input.place, true);
  const [chosen, ...alternatives] = found.places;
  if (!chosen || found.missing)
    throw new UserError(found.missing ?? "No matching place. Try a shorter name and its state.");
  const local = env[`DB_${chosen.id.split("/")[0]}`];
  const [report, items, available, needs, inCongress, inState, picked] = await Promise.all([
    readPlace(env, chosen.id, input.text, input.record, true),
    entries(env, chosen.id, input),
    input.record && local && chosen.id !== "us"
      ? localRecords(local, chosen, input.text ?? "", input.record, input.date?.slice(0, 4))
      : undefined,
    wantedHere(env, visit, chosen.id).catch(() => undefined),
    input.record === "officials" && !input.text ? represented(db, chosen) : undefined,
    input.record === "officials" && !input.text ? inLegislature(env, chosen).catch(gone) : undefined,
    input.date || input.until || input.text ? [] : headlines(env, chosen.id, input.record),
  ]);
  // What the state's law says about homes holds in every town of it.
  const law =
    input.record === "taxes" && !input.text
      ? await taxRules(
          env,
          { ...chosen, county: report.place.county },
          report.place.state_name ?? chosen.name,
          {
            about: ["value-taxed", "yearly-rise", "own-home", "over-65", "appeal", "sales-tax"],
            sales: true,
          },
        ).catch(gone)
      : undefined;
  const missed =
    !inState &&
    !picked.length &&
    empty(report, input.record) &&
    !items.entries.length &&
    !available?.figures?.length &&
    !answers(report, input.record).any
      ? await notHere(env, visit, { place: chosen.id, record: input.record! }).catch(gone)
      : undefined;
  const summary = missed
    ? missed.say
    : input.text && !items.entries.length
      ? "No matching entries for this text in " + chosen.name + "."
      : inState || (inCongress && !items.entries.length)
        ? [inCongress?.summary, inState?.summary].filter(Boolean).join(" In the state’s own legislature: ")
        : headline(
            report,
            input.record,
            !!(picked.length || items.entries.length || available?.figures?.length),
            input.text ?? "",
          );
  return {
    summary: [ranBy(found), summary].filter(Boolean).join(" "),
    ...needs,
    ...(missed && { help: missed.help }),
    reported: await reported(local, available),
    ...available,
    ...report,
    ...(picked.length && { headlines: picked }),
    alternatives,
    ...items,
    ...(inCongress && { congress: inCongress }),
    ...(law && { tax_rules: { rates: law.rates, rules: law.rules, page: law.page, read_on: law.read_on } }),
    ...(inState && { state_legislature: inState }),
  };
}

export async function localRecords(
  db: D1Database,
  place: Place,
  query: string,
  record?: string,
  year?: string,
): Promise<Result> {
  const terms = new Set(words(query));
  const date = year ?? query.match(/\b(?:FY)?(?:19|20)\d{2}(?:-\d{2})?\b/i)?.[0].toUpperCase();
  const { results } = await db
    .prepare(
      `SELECT c.government_id,c.measure_id,m.label,m.basis,c.entries
    FROM catalogue c JOIN measures m ON m.id=c.measure_id
    WHERE c.government_id=? AND m.source_id NOT LIKE 'us/%' AND m.source_id LIKE ? AND length(c.entries)<120000 ORDER BY c.measure_id LIMIT 100`,
    )
    .bind(place.id, record ? "%/" + record + "%" : "%")
    .all<{ government_id: string; measure_id: string; label: string; basis: string; entries: string }>();
  const hits = results
    .flatMap(({ entries, ...row }) =>
      (JSON.parse(entries) as string[][])
        .filter(([, , period]) => !date || date === period || "FY" + date === period)
        .map(([category, period_type, period, status]) => {
          const score =
            new Set(
              words([row.measure_id.split("/").at(-1), row.label, category].join(" ")).filter((w) =>
                terms.has(w),
              ),
            ).size + (words(category).some((w) => terms.has(w)) ? 3 : Number(!category));
          return {
            ...row,
            category,
            period_type,
            period,
            status,
            score: score + (record && row.measure_id.includes("/" + record) ? 1 : 0),
          };
        }),
    )
    .sort(
      (a, b) =>
        b.score - a.score ||
        b.period.localeCompare(a.period) ||
        a.measure_id.length - b.measure_id.length ||
        a.category.localeCompare(b.category),
    )
    .slice(0, 5);
  if (!hits.length) return { unmatched: [] };
  if (hits[0].measure_id.endsWith("/school_ballot_passed")) {
    const winner = hits[0];
    const paired = results
      .filter((r) => /\/school_ballot_(yes|threshold)$/.test(r.measure_id))
      .flatMap(({ entries, ...row }) =>
        (JSON.parse(entries) as string[][])
          .filter(([category, , period]) => category === winner.category && period === winner.period)
          .map(([category, period_type, period, status]) => ({
            ...row,
            category,
            period_type,
            period,
            status,
            score: winner.score,
          })),
      );
    hits.splice(1, paired.length, ...paired);
  }
  const figures = hits.map(({ score, ...f }) => f);
  const { government_id, measure_id, category, period_type, period } = figures[0];
  return {
    figures,
    governments: [place],
    pages: figures.map(() => pages.government(place.id)),
    unmatched: [],
    next: { name: "get_figures", arguments: { government_id, measure_id, category, period_type, period } },
  };
}

type Report = Awaited<ReturnType<typeof readPlace>>;
/** A figure as a sentence: "Graduating in four years in University Place School District: 96% in 2025-26." */
function counted(f: Record<string, unknown>, place: string) {
  const value = Number(f.value);
  const unit = String(f.unit);
  const shown =
    unit === "usd"
      ? money(value)
      : unit.startsWith("usd")
        ? "$" + value.toLocaleString("en-US", { maximumFractionDigits: 2 })
        : value.toLocaleString("en-US", { maximumFractionDigits: 3 }) + (unit === "percent" ? "%" : "");
  const label = String(f.label)
    .replace("this government bills", "billed")
    .replace("Tax rate this government charges", "Property tax rate");
  return `${label}${f.category ? `, only ${f.category}` : ""} in ${place}: ${shown} in ${String(f.period).replace("FY", "fiscal ")}.${f.may_be_wrong ? ` This can be a mistake in the file. ${String(f.may_be_wrong)}` : ""}`;
}

const within = (f: Record<string, unknown> | undefined, place: string) => f && counted(f, place);

/** How many people are signed up to vote, which isn't how many voted. */
async function registered(db: D1Database, id: string, name: string) {
  const { results } = await db
    .prepare(
      nationalSQL +
        " WHERE f.place=(SELECT pk FROM places WHERE id=?) AND m.id IN ('us/elections-run/registered','us/elections-run/registered_active') AND f.category='' ORDER BY f.period DESC,m.id LIMIT 2",
    )
    .bind(id)
    .all<{ measure_id: string; value: number; period: string }>();
  const [all, active] = results;
  if (!all?.measure_id.endsWith("/registered")) return;
  const count = (v: number) => v.toLocaleString("en-US");
  // More than live there is easily read as something it isn't, so the note of registry/pairs.json stands with it.
  const above = await db
    .prepare(
      "SELECT note FROM notes WHERE place=(SELECT pk FROM places WHERE id=?) AND measure=(SELECT pk FROM measures WHERE id='us/elections-run/registered') AND category='' AND period=? AND kind='contradicts'",
    )
    .bind(id, all.period)
    .first<{ note: string }>();
  return `${name} had ${count(all.value)} registered voters in November ${all.period}${
    active?.period === all.period && active.measure_id.endsWith("_active")
      ? `, and ${count(active.value)} of them were listed as active`
      : ""
  }.${above ? ` ${above.note}` : ""} The county’s election office has today’s number.`;
}

function headline(
  report: Report,
  record: string | undefined,
  matched: boolean,
  query: string,
  unmatched: string[] = [],
  number = "",
) {
  const { name, state_name, kind } = report.place;
  const where = state_name && name !== state_name ? name + ", " + state_name : name;
  const topic = /crime|murder|homicide|shooting/i.test(query)
    ? "crime"
    : /unemployment/i.test(query)
      ? "unemployment"
      : /police|cops/i.test(query)
        ? "police"
        : record === "about"
          ? "population and income"
          : (record ?? "public");
  if (
    /\b(?:avg|average)\b/i.test(query) &&
    report.national.some((n) => n.measure_id.endsWith("/median_rent"))
  )
    return "The survey reports median rent for " + where + ". It does not give the average.";
  if (/shootings?/i.test(query))
    return "No separate shooting count for " + where + ". Check any wider crime figures below.";
  if (record === "budget" && matched && !report.squares.in.includes("budget"))
    return where + " has spending records. These do not show an approved budget.";
  if (matched)
    return (
      (unmatched.length
        ? `We don’t have anything on “${unmatched.slice(0, 4).join(" ")}” for ${where}. The closest: `
        : "") + (number || where + " has matching " + topic + " records.")
    );
  if (
    report.national.some(
      (n) => n.record === record || (topic === "crime" && n.measure_id.includes("/results-crime/")),
    ) ||
    report.facts.some((f) => f.record === record && (topic !== "police" || f.id === "police"))
  )
    return "National records cover " + topic + " for " + where + ".";
  if (!record && query && unmatched.length)
    return `We don’t have anything on “${unmatched.slice(0, 4).join(" ")}” for ${where}.${report.place.website ? ` Its website is ${report.place.website}.` : ""} Here is what we do have.`;
  if (!record) return "Here are the records available for " + where + " (" + kind + ").";
  if (report.squares.in.includes(record))
    return where + " has " + topic + " records, but no exact match for this question.";
  return "No matching " + topic + " records for " + where + ".";
}

function inferredRecord(query: string) {
  const record = recordFor(words(query));
  return records.find((r) => r === record);
}

/** One state's database can be down while the national one answers. Then the rest is still worth saying. */
function broken(error: unknown): Result {
  if (error instanceof UserError) throw error;
  gone(error);
  console.error("state database", error instanceof Error ? error.message : error);
  return { unmatched: [] };
}

/** The rules behind a homeowner's bill. The bill itself is in the survey of homes. */
const aboutHomeTax = (query: string) =>
  /\b(?:tax|taxed|taxes|assess\w*)\b/i.test(query) &&
  /\b(?:(?:home|house)s? value|homestead|exempt\w*|assess\w*|(?:tax )?breaks?|discounts?|freeze)\b/i.test(
    query,
  );

const gapIn = (query: string): Gap | undefined =>
  /\b(?:congress\w*|senators?|u\.? ?s\.? house|house of representatives|represents?|representative)\b/i.test(
    query,
  )
    ? "congress"
    : aboutHomeTax(query)
      ? "home tax"
      : /\bsales tax/i.test(query)
        ? "sales tax"
        : /\bmayor\b/i.test(query)
          ? "mayor"
          : undefined;

/** Two places fit about as well, so somebody has to say which. */
const unclear = (found: object) => "clarify" in found && !("assumed" in found);
/** $7.7 billion, $193 million, $85,200 */
const money = (v: number) =>
  Math.abs(v) >= 1e9
    ? "$" + (v / 1e9).toLocaleString("en-US", { maximumFractionDigits: 1 }) + " billion"
    : Math.abs(v) >= 1e6
      ? "$" + (v / 1e6).toLocaleString("en-US", { maximumFractionDigits: 1 }) + " million"
      : "$" + v.toLocaleString("en-US", { maximumFractionDigits: 0 });

/** What a question finds. When it sets places beside each other, that comes first. */
export async function searched(env: Databases, query: string, visit: Visit) {
  const found = await findAnswers(env, query, visit);
  if (!("alternatives" in found)) return found;
  const beside = await compared(env, query, found, visit).catch(gone);
  if (beside) return beside;
  if (!("place" in found)) return found;
  if (!asksChange(query)) {
    const others = found.alternatives as Place[];
    if (!unclear(found) || !others.length || others.length > 3 || "answer" in found) return found;
    const each = await forEach(env, [found.place.id, ...others.map((p) => p.id)], query).catch(gone);
    return each ? { ...found, summary: each } : found;
  }
  const place = await one(env.DB_us, found.place.id);
  const { runs } = found as { runs?: { city: string } };
  const over_time = place && (await overTime(env, { ...place, city: runs?.city }, query).catch(gone));
  if (!over_time) return found;
  const own = "answer" in found ? found.answer : undefined;
  return {
    ...found,
    // A page's line about this place already says how it changed.
    summary: unclear(found)
      ? over_time.say +
        " " +
        String((found as { summary: string }).summary).replace(own ? own.answer + " " : "", "")
      : own && !runs && (!("here" in own) || own.here)
        ? found.summary
        : over_time.say,
    over_time,
  };
}

/** The records of the place a question names, and the page about the country that answers it. */
export async function findAnswers(env: Databases, query: string, visit: Visit) {
  const notice = immediate(query);
  if (notice) return { summary: notice };
  // "Who represents me on the county commission" isn't about a legislature. Neither is "I live in the house", nor "does the state take part".
  const sits = !!councilRecord(query);
  const taxes = taxQuestion(query);
  const legislators = sits || taxes ? undefined : await legislature(env, query);
  if (legislators && "not_held" in legislators) {
    const state = legislators.place.id.split("/")[0];
    const missed = await notHere(env, visit, { place: state, record: "officials" }).catch(gone);
    if (!missed) return legislators;
    return {
      ...legislators,
      summary: legislators.summary + " Anyone can add them. The line to paste is in help.",
      help: missed.help,
    };
  }
  if (legislators) return legislators;
  const members = sits || taxes ? undefined : await congress(env.DB_us, query);
  if (members) return both(env, query, members);
  const found = await findRecords(env, query, visit);
  const told = "told" in found ? found.told : undefined;
  if ("told" in found) delete found.told;
  const place = "place" in found ? found.place : undefined;
  // "Which cities spend the most on police?" asks for a list. "What does my city spend the most on?" has a page.
  const country = whichOnes(query) ? undefined : await countryAnswer(env.ASSETS, query, place).catch(gone);
  if (!country) return found;
  if ("answer" in found && found.answer) return { ...found, country_answer: country };
  if (place && !unclear(found)) {
    const { not_here, help, ...rest } = found as typeof found & { not_here?: string; help?: unknown };
    const subject = (question: string) => subjectsFor(question, about(question, place.kind))[0]?.id;
    // The sentence about its water says what the EPA found and what nobody tested.
    const other =
      told &&
      (aboutWater.test(query.toLowerCase()) ||
        (subject(query) && subject(query) !== subject(country.question)));
    return { ...rest, summary: other ? told : (country.here ?? found.summary), answer: country };
  }
  // "Is my town shrinking?" has an answer before anybody says which town.
  return { ...found, summary: country.answer + " " + found.summary, answer: country };
}

/** The same find, when the question sets places beside each other: its answer first, and the rest cut down. */
async function compared(
  env: Databases,
  query: string,
  found: Awaited<ReturnType<typeof findAnswers>>,
  visit: Visit,
) {
  const answered = "answer" in found && found.answer;
  // Washington's own pages already set the state beside others.
  if (answered && !answered.id.startsWith("answer:us/")) return;
  const place = "place" in found ? found.place : undefined;
  const next = "next" in found ? found.next : undefined;
  const list = whichOnes(query);
  if (list && aboutHomeTax(query)) return;
  if (list && !answered && (!place || place.kind === "state" || place.id === "us")) {
    const state = place?.kind === "state" ? place.id : undefined;
    // Over the limit the plain answer still comes.
    if (!(await visit.analysis())) return;
    const ranking = await which(env, list.subject, { ...list, state }).catch((error) => {
      if (error instanceof UserError) return { say: error.message, places: [] };
      throw error;
    });
    // Washington's own records are newer than the national ones.
    if (state === "wa") return { ...found, ranking };
    return { summary: ranking.say, ranking, ...(place && { place }), alternatives: [], unmatched: [], next };
  }
  const pair = "places" in found ? (found.places as Place[]) : undefined;
  if (pair) {
    const ones = (await Promise.all(pair.map((p) => one(env.DB_us, p.id)))).filter((p) => !!p);
    const comparison = await answerFor(env, ones, query);
    return comparison.compared.length || comparison.cannot.length
      ? { ...found, summary: comparison.summary, comparison }
      : undefined;
  }
  if (!place || place.id === "us" || !compares(query)) return;
  // Nobody can rank tap water by its violations: a system that didn't test has none.
  if (aboutWater.test(query.toLowerCase()) && !subjectsFor(query, place.kind as Kind).length) return;
  // "How does Ohio compare with other states?" says which Ohio.
  const kind = manyOf.find(([, words]) => words.test(query.toLowerCase()))?.[0];
  const said =
    unclear(found) && "alternatives" in found
      ? [place, ...(found.alternatives as Place[])].filter((p) => p.kind === kind)
      : [place];
  if (said.length !== 1) return;
  const chosen = await one(env.DB_us, said[0].id);
  if (!chosen || !(await visit.analysis())) return;
  const { runs } = found as { runs?: { city: string; say: string } };
  if (runs) chosen.city = runs.city;
  const asked = runs ? query.replace(new RegExp(runs.city, "gi"), " ") : query;
  const comparison = await answerFor(env, [chosen], asked, (p, q) => localPeers(env, p, q));
  // "Average rent" asks for a number. "Is that a lot?" asks for the places beside it.
  if (
    answered ||
    !/\b(?:compar\w*|versus|vs|than|size|sized|similar|like|stack|lot|much|normal|other)\b/i.test(query)
  )
    return { ...found, comparison };
  const { record } = found as { record?: string };
  return {
    summary: comparison.summary,
    place: said[0] === place || !("place" in comparison) ? place : comparison.place,
    comparison,
    alternatives: [],
    unmatched: [],
    record,
    next,
  };
}

async function findRecords(env: Databases, query: string, visit: Visit) {
  const db = env.DB_us;
  const farm = /\bfarm bill\b/i.test(query);
  // "The US House" isn't the country.
  const asked = placeInCouncil(query.replace(/\b(?:the )?u\.? ?s\.? (?=house|senat|congress|rep)/gi, ""));
  const { places: matches, missing, correction, terms = [], pair, sure, runs } = await locate(db, asked);
  if (pair && !(pair[0].id === "wa" && /\b(?:tax|shortfall|deficit)/i.test(query)))
    return paired(env, query, pair);
  if (!matches.length || matches[0].id === "us" || correction) {
    const ranking = await stateRank(db, query);
    if (ranking) return ranking;
  }
  if (farm && !matches.length) matches.push({ id: "us", name: "United States", kind: "country" });
  let other = matches.at(0);
  const probe =
    (!other || (correction && !query.includes(" "))) && !missing
      ? await stateSearch(env.DB_wa, query)
      : undefined;
  if (correction && probe?.vendors?.length) other = undefined;
  const stateOnly =
    /\b(the state|our state|state budget|state payments|wsdot|ofm|ospi|interstate bridge|state checkbook|wa\/|state patrol)\b/i.test(
      query,
    );
  const named =
    probe?.answer ||
    probe?.agencies?.length ||
    probe?.vendors?.length ||
    probe?.payments ||
    probe?.next?.name === "query";
  if (!other && /\b(?:[a-z]{2}|tribes)\/[a-z0-9-]+/i.test(query))
    throw new UserError("Unknown place id. Try a name and state.");
  if (missing || (!other && !stateOnly && !named)) {
    const summary = missing ?? "Which place do you mean? Give its name and state.";
    return {
      summary,
      clarify: summary,
      alternatives: matches,
      unmatched: normalize(query)
        .split(" ")
        .filter((w) => !weak.has(w)),
      coverage: summary,
      vendor_privacy: probe?.vendor_privacy,
    };
  }
  const comparison =
    /\b(washington|wa)\b.*\b(than|versus|vs|compared? to|compared? with)\b/i.test(query) &&
    other?.kind === "state";
  const chosen = comparison || !other ? { id: "wa", name: "Washington", kind: "state" } : other;
  const id = chosen.id;
  const code = id.split("/")[0];
  const state = env[`DB_${code}`];
  const record =
    councilRecord(query) ??
    topics.find(([, pattern]) => pattern.test(query.toLowerCase()))?.[0] ??
    inferredRecord(query);
  const [report, local, items] = await Promise.all([
    readPlace(env, id, query, record),
    code === "wa"
      ? (probe ??
        stateSearch(env.DB_wa, query.replace(/\bhand\b/i, "pay"), other && !comparison ? chosen : undefined))
      : state && code !== "us"
        ? localRecords(state, chosen, query, record).catch(broken)
        : undefined,
    record
      ? entries(env, id, {
          record,
          text: farm
            ? "farm bill"
            : /data cent(?:ers?|res?)/i.test(query)
              ? "data center"
              : query.match(/\b(?:H\.?R\.?|S\.?)\s*\d{2,6}\b/i)?.[0].match(/\d+/)?.[0],
        })
      : { entries: [] },
  ]);
  let result: Result = local ?? { unmatched: [] };
  if (
    state &&
    code === "wa" &&
    other &&
    other.kind !== "state" &&
    record &&
    !result.answer &&
    (!result.figures?.length ||
      result.unmatched.length ||
      !result.figures[0].measure_id.includes("/" + record + "-"))
  ) {
    const candidate = await localRecords(state, chosen, query, record).catch(broken);
    const overlap = (f: NonNullable<Result["figures"]>[number]) =>
      new Set(
        words(f.label + " " + f.category + " " + f.measure_id.split("/").at(-1)).filter((w) =>
          words(query).includes(w),
        ),
      ).size;
    const match = candidate.figures?.[0];
    if (
      match &&
      overlap(match) > 0 &&
      (!/project/i.test(match.label) ||
        !match.category ||
        words(match.category).some((w) => words(query).includes(w))) &&
      (!result.figures?.length || overlap(match) > overlap(result.figures[0]))
    )
      result = candidate;
  }
  // Another number about the place doesn't answer a question about its tap water or a homeowner's bill.
  const only = meantBy(query, chosen.kind);
  if (
    (only === "water" && !/water/i.test(result.figures?.[0]?.label ?? "water")) ||
    (only === "tax-bill" && !result.answer)
  )
    for (const key of ["figures", "next", "pages"] as const) delete result[key];
  if (other && !result.answer && result.figures?.length) {
    const first = result.figures[0];
    const fallback = /\/(operating_total_revised(_agency)?|sao_spending|school_spending)$/.test(
      first.measure_id,
    );
    const unrelated =
      (/overdose|fentanyl/i.test(query) && !first.measure_id.includes("overdose")) ||
      (/schools?.*(?:spen[td]|debt|revenue)|per (?:student|pupil)/i.test(query) &&
        /^wa\/(?:budget-|taxes-debt)/.test(first.measure_id)) ||
      (record === "about" && first.measure_id.includes("/") && !first.measure_id.includes("/about-")) ||
      (record === "about" &&
        first.measure_id.endsWith("/population") &&
        !/population|how many (people|residents)|number of residents/i.test(query)) ||
      (["laws", "meetings", "officials"].includes(record ?? "") &&
        !first.measure_id.includes("/" + record + "-"));
    if (
      unrelated ||
      (fallback &&
        (!first.category || first.measure_id.endsWith("_agency")) &&
        !/spen[dt]|budget|funding|cost|expenditure|police|sheriff|fire|money|education|revenue|operating|appropriat/i.test(
          query,
        ))
    ) {
      delete result.figures;
      delete result.next;
      delete result.pages;
    }
  }
  if (
    !result.answer &&
    !result.figures?.length &&
    !result.next &&
    !items.entries.length &&
    !report.facts.some((f) => record === f.record) &&
    !report.national.some((f) => record === f.record)
  ) {
    result.coverage ??=
      "No exact answer here. Check the dated national figures, missing records and official links.";
  }
  const others = matches.filter((m) => m.id !== id);
  // People who say Omaha mean the one in Nebraska, not the one with 900 people. It still says which one this is.
  const alternatives = sure && other ? [] : others;
  // A city's own taxes are dated items with a sentence each.
  const item =
    record === "taxes" && !alternatives.length ? await itemOn(env, chosen, query).catch(gone) : undefined;
  const itself = item && `${chosen.name}, ${item.title}: ${item.text}`;
  if (itself) for (const key of ["figures", "next", "pages"] as const) delete result[key];
  // A question that could mean two places says nothing about what either one is missing.
  // A record can hold plenty about a place and still not what was asked.
  const gap = gapIn(query);
  const aboutTax =
    (gap === "home tax" || gap === "sales tax") &&
    !["laws", "meetings", "elections", "lawsuits"].includes(record ?? "");
  const known = ["sales", "homestead", "exempt", "assessed value"].some(
    (word) =>
      query.toLowerCase().includes(word) &&
      (result.figures ?? [])
        .slice(0, 1)
        .some((f) => (f.label + " " + f.category).toLowerCase().includes(word)),
  );
  // The number itself, when nothing says it in a sentence yet.
  const number =
    other &&
    !itself &&
    !["laws", "meetings", "officials", "lawsuits"].includes(record ?? "") &&
    !alternatives.length &&
    !aboutTax &&
    !result.answer &&
    !result.figures?.length &&
    (!items.entries.length || aboutWater.test(query.toLowerCase()))
      ? (answers(report, record, query).exact?.say ??
        (only === "water" ? await waterIn(db, id, report.place.name) : undefined) ??
        (only === "water" && report.place.kind === "state"
          ? `We have the EPA’s drinking water records for each town and county, not for all of ${report.place.name}. Which town?`
          : undefined) ??
        (only === "water"
          ? undefined
          : await one(db, id)
              .then((p) => p && justThis(env, { ...p, city: runs?.city }, query))
              .catch(gone)) ??
        answers(report, record, query).fact?.say)
      : undefined;
  const missed =
    other &&
    !number &&
    !alternatives.length &&
    !correction &&
    (aboutTax
      ? !known
      : empty(report, record) && !answers(report, record, query).any && !result.figures?.length) &&
    !result.answer &&
    !result.payments &&
    !result.vendors?.length &&
    !items.entries.length
      ? await notHere(
          env,
          visit,
          { place: id, record: aboutTax ? "taxes" : record! },
          !aboutTax && gap?.endsWith("tax") ? undefined : gap,
        ).catch(gone)
      : undefined;
  const assumption = !other ? "Assuming Washington because this matches its state records." : undefined;
  const evidence = [
    ...terms,
    chosen.name,
    id,
    correction,
    record,
    ...(record === "officials" ? ["congress", "speaks", "represents"] : []),
    ...report.national.flatMap((f) => [f.measure_id, f.label, f.category]),
    ...report.facts.flatMap((f) => [f.id, f.question, f.label, f.topic]),
    ...(result.figures ?? []).flatMap((f) => [f.measure_id, f.label, f.category]),
    ...(result.vendors ?? []).map((v) => v.vendor),
    ...(result.agencies ?? []).map((a) => a.name),
    result.answer?.question,
    ...items.entries.flatMap((e) => [e.source_note.title, e.source_note.text]),
  ];
  const explained = new Set(words(evidence.join(" ")));
  // "Colorados" is Colorado, with the mark left out.
  const whose = normalize(report.place.name + " " + (report.place.state_name ?? ""))
    .split(" ")
    .map((w) => w + "s");
  const unknown = normalize(query)
    .split(" ")
    .filter(
      (w) =>
        !whose.includes(w) &&
        !weak.has(w) &&
        !stop.has(w) &&
        w.length > 2 &&
        !/^(?:fy)?\d+$|^(?:please|exact|per|live|give|actually|really|over|each|now|would|about|better|more)$/.test(
          w,
        ) &&
        !words(w).every((t) => explained.has(t)),
    );
  const ignored = (result.unmatched ?? []).filter(
    (w) => w === "state" || w === "county" || (!weak.has(w) && !words(w).every((t) => explained.has(t))),
  );
  result.unmatched = [...new Set([...ignored, ...unknown])];

  const numbers = result.answer ? undefined : await reported(state, result);
  const dull =
    /^(?:rates?|numbers?|percent|typical|fast|come|total|much|many|exact|current|latest|year|years)$/;
  const nothing = result.unmatched.filter((w) => !dull.test(w));
  const text = headline(
    report,
    record,
    !!(result.answer || result.figures?.length || result.payments || items.entries.length),
    query,
    nothing,
    numbers?.[0] && counted(numbers[0], report.place.name) + early(numbers[0]),
  );
  const nearby =
    record === "results" &&
    /crime|murder|homicide/i.test(query) &&
    !result.figures?.length &&
    !report.national.some((f) => f.measure_id.includes("/results-crime/")) &&
    !report.facts.some((f) => f.id.includes("crime")) &&
    code !== id &&
    code !== "tribes"
      ? (await readPlace(env, code, "violent crime exact", "results", true)).national.find((n) =>
          n.measure_id.endsWith("/estimated_violent"),
        )
      : undefined;
  const choices = alternatives.length
    ? await Promise.all(
        [chosen, ...alternatives.slice(0, 2)].map(async (p) => {
          const c = p.id === id ? report : await cardFor(env.ASSETS, p.id);
          const national =
            "national_records" in c
              ? c.facts.length || c.national_records.length
              : Object.values(c.squares).some((s) => s.national) || c.about.national;
          const county =
            p.county && matches.some((m) => m.id !== p.id && m.id.split("/")[0] === p.id.split("/")[0])
              ? ", " + p.county.split("|").slice(0, 2).map(countyName).join(" and ")
              : "";
          return (
            p.name +
            " (" +
            p.kind +
            ", " +
            p.id.split("/")[0].toUpperCase() +
            county +
            ", " +
            (c.lit
              ? c.lit + " local record" + (c.lit === 1 ? "" : "s")
              : national
                ? "national facts"
                : "directory only") +
            ")"
          );
        }),
      )
    : [];
  const ambiguity = alternatives.length ? "Which do you mean: " + choices.join(" or ") + "?" : undefined;
  const borough = /\b(bronx|brooklyn|queens|manhattan|staten island)\b/i.exec(query)?.[0];
  // The sentence that answers it, when a national record does.
  const told =
    !result.figures?.length && (!items.entries.length || !!number) && !alternatives.length
      ? ((/\bregistered\b/i.test(query) ? await registered(db, id, report.place.name) : undefined) ??
        number ??
        within(answers(report, record, query).number, report.place.name))
      : undefined;
  const summary =
    assumption ??
    (borough && id === "ny/new-york"
      ? borough + " is part of New York City. These records cover the city."
      : correction
        ? "Did you mean " + report.place.name + ", " + report.place.state_name + "?"
        : (ambiguity ??
          (nearby
            ? text + " The nearest record covers " + report.place.state_name + " in " + nearby.period + "."
            : [runs?.say, itself ?? missed?.say ?? told ?? text].filter(Boolean).join(" "))));
  const note = result.figures?.[0]?.measure_id.endsWith("/school_ballot_passed")
    ? "A result of 100 means passed, 0 means failed. Check the status and yes vote needed."
    : result.figures?.[0]?.measure_id.includes("/results-crime/")
      ? "The state counts reports from participating police agencies. FBI estimates use a different count."
      : result.figures?.[0]?.measure_id.includes("/taxes-property/")
        ? "The local levy is billed. Census revenue is collected. Keep these amounts separate."
        : result.figures?.[0]?.measure_id.endsWith("/sao_spending")
          ? "The Washington State Auditor collects local filings. Census spending is a separate survey."
          : undefined;

  return {
    summary:
      /\bybor city\b/i.test(query) && id === "fl/tampa"
        ? "Ybor City is in Tampa. The records cover the whole city."
        : [ranBy({ places: matches }), summary].filter(Boolean).join(" "),
    assumption,
    reported: numbers,
    ...result,
    ...report,
    ...items,
    alternatives: others,
    // It goes on with the big one, and still says that there are others.
    ...(sure && others.length && { assumed: report.place.id }),
    record,
    runs,
    told,
    note,
    ...(missed && { not_here: aboutTax ? "taxes" : record, look_for: missed.look_for, help: missed.help }),
    ...(nearby && {
      broader_area: { note: "Statewide violent crime is a different measure and area.", ...nearby },
    }),
    ...((others.length || correction) && {
      clarify: runs
        ? runs.say + " Say so."
        : sure && !correction && report.place.kind === "state"
          ? "This is the state. Say so."
          : sure && !correction
            ? `This is ${report.place.name}, ${report.place.state_name}, by far the largest with this name. Say so.`
            : "Confirm the place before using these figures.",
    }),
  };
}
