import { recordFor } from "./vocabulary";
import { z } from "zod";
import { locate, normalize, type Place } from "./lookup";
import { stateSearch, type Result } from "./search";
import { pages } from "./routes";
import { UserError } from "./errors";
import type { Databases } from "./data";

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
    .describe("Place id such as tx/marfa, or a government name with state."),
  record: z.enum(records).optional(),
  date: date.describe("First date, inclusive. Use the same until for one day."),
  until: date,
  text: z.string().trim().min(1).max(100).optional(),
  offset: z.number().int().min(0).max(10000).optional(),
});
type Input = z.infer<typeof placeInput>;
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
  record: string;
  question: string;
  say: string;
  label: string;
  source: string;
  through: string;
  url: string;
  by: string;
};
type Card = Place & {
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
    f.status,f.through,s.id source_id,s.url,s.publisher,f.doc FROM figures f
    JOIN measures m ON m.pk=f.measure JOIN sources s ON s.pk=m.source`;

const topics: [(typeof records)[number], RegExp][] = [
  ["spending", /rent relief|jail.*(cost|spen)|spen.*jail/],
  ["meetings", /council.*vot|minutes|agenda|meetings?|roll call|council members voted|speak before/],
  ["lawsuits", /lawsuit|litigation|settlement/],
  [
    "laws",
    /ordinance|zoning|legal|duplex|rules?|laws?|allowed|power to|eviction|ban |district lines|bill do|who decides|justices/,
  ],
  ["officials", /who (is|are|serves|holds)|holds this seat|incumbent|roster|officials|mayor/],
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
    "here government federal new which after before public general other through share"
  ).split(" "),
);

function words(query: string) {
  return normalize(query)
    .replace(/population|residents/g, "people")
    .replace(/spen[dt]ing|spent/g, "spend")
    .replace(/taxes/g, "tax")
    .replace(/\b(cops|policing)\b/g, "police")
    .replace(/\b(kids?|pupils?)\b/g, "student")
    .replace(/\b(cameras|tickets|jails|levies|passed)\b/g, (w) =>
      w === "levies" ? "levy" : w === "passed" ? "pass" : w.slice(0, -1),
    )
    .replace(/pupils?|students/g, "student")
    .replace(/renters?/g, "rent")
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

export async function readPlace(db: D1Database, id: string, query = "", record?: string, filter = false) {
  const row = await db
    .prepare(
      `SELECT c.json,p.pk,p.population_year,t.json facts,(SELECT name FROM places WHERE id=p.state) stateName FROM cards c JOIN places p ON p.id=c.id
    LEFT JOIN facts t ON t.place=p.pk WHERE c.id=?`,
    )
    .bind(id)
    .first<{ json: string; pk: number; population_year: string; facts: string | null; stateName: string }>();
  if (!row) throw new UserError("Unknown government. Give a place name and state or an exact place id.");
  const card: Card = JSON.parse(row.json);
  const { pk, population_year } = row;
  const terms = new Set(words(query).filter((w) => !words(card.name).includes(w)));
  const score = (text: string, type: string) =>
    (record === type ? 1 : 0) + [...new Set(words(text))].filter((t) => terms.has(t)).length * 2;
  const year = query.match(/\b(?:FY)?(?:19|20)\d{2}(?:-\d{2})?\b/i)?.[0].toUpperCase();
  const factScore = (f: Fact) =>
    score([f.id, f.question, f.topic].join(" "), f.record) + (words(f.id).some((w) => terms.has(w)) ? 3 : 0);
  const matchWords = (text: string) =>
    words(text).filter(
      (t) =>
        terms.has(t) &&
        !["people", "work", "money", "put", "out", "per", "live", "help", "next", "own", "may"].includes(t),
    );
  const detailed =
    /jail|insurance|poverty|mortgage|rent burden|rent and|housing|broadband|birth|abroad|commute|transit|trip to work|instruction|margin|uninsured|homeowners/i.test(
      query,
    );
  const facts = (JSON.parse(row.facts ?? "[]") as Fact[])
    .map(({ id, record, topic, question, say, through, source, by, url, label }) => ({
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
    }))
    .filter((f) => !filter || !record || f.record === record)
    .filter((f) => !year || f.say.includes(year.replace("FY", "")))
    .sort((a, b) => factScore(b) - factScore(a))
    .slice(0, 2);
  const covered =
    facts.length > 0 &&
    (!query ||
      (!detailed &&
        (matchWords(facts[0].id + " " + facts[0].question).length > 0 ||
          (facts[0].id === "people" && /population|people live|how many residents/i.test(query))))) &&
    !/\b(exact|measure|rank|compare|trend)\b|us\//i.test(query);
  const [numbers, links, leads] = await db.batch<Record<string, string>>([
    db
      .prepare(
        `WITH series AS (SELECT f.*,lag(f.value) OVER (PARTITION BY f.measure,f.category,f.period_type ORDER BY f.period) previous
          FROM figures f WHERE f.place=? AND ?),
      recent AS (SELECT *,row_number() OVER (PARTITION BY measure,category,period_type ORDER BY period DESC) pos
          FROM series WHERE (? IS NULL OR period=? OR period=?))
      SELECT m.id measure_id,m.label,m.record,m.basis,m.unit,f.category,f.value,f.period_type,f.period,
        f.status,f.through,f.previous,s.id source_id,s.url,s.publisher FROM recent f
        JOIN measures m ON m.pk=f.measure JOIN sources s ON s.pk=m.source
        WHERE f.pos=1 ORDER BY (f.category='') DESC,f.period DESC,m.id,f.category LIMIT 160`,
      )
      .bind(pk, covered ? 0 : 1, year ?? null, year ?? null, year ? "FY" + year : ""),
    db
      .prepare(
        `SELECT l.record,s.id source_id,s.title,s.url,l.none,l.see FROM links l JOIN sources s ON s.pk=l.source
        WHERE l.place=? ORDER BY (l.record=?) DESC,(l.none<>'') DESC,l.record,s.id LIMIT 6`,
      )
      .bind(pk, record ?? ""),
    db
      .prepare(
        "SELECT record,title,url,updated FROM leads WHERE place=? AND (? IS NULL OR record=?) ORDER BY updated DESC,title LIMIT 4",
      )
      .bind(pk, record ?? null, record ?? null),
  ]);
  const evidence = (f: National) => [f.label, f.measure_id.split("/").at(-1), f.category].join(" ");
  const relevance = (f: National) =>
    score(evidence(f), f.record) +
    (query.includes(f.measure_id) ? 100 : 0) +
    (f.unit === "usd" && /cost|spend|paid|pay|money/i.test(query) ? 4 : 0);
  const national = (numbers.results as unknown as National[])
    .filter(
      (f) =>
        !f.measure_id.includes("/margin_") && (!f.category || words(f.category).some((t) => terms.has(t))),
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
    .map(({ previous, ...f }) => ({ ...f, government_id: id, warning: changeWarning(f.value, previous) }));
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
  const notes = (card.notes ?? [])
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
    source_notes: notes,
    squares,
    national_records,
    filed_through,
    ...(Object.keys(elsewhere).length && { elsewhere }),
    about,
    lit,
    official_links: links.results.map(({ none, title, source_id, record, url, see }) => ({
      source_id,
      record,
      url,
      see,
      source_note: { title, none },
    })),
    leads: leads.results.map(({ title, record, url, updated }) => ({
      record,
      url,
      updated,
      source_note: { title },
      status: "found by machine, not checked",
    })),
  };
}

async function entries(db: D1Database, id: string, input: Partial<Input>) {
  if (input.date && input.until && input.until < input.date)
    throw new UserError("until must be on or after date.");
  const where = ["e.place=(SELECT pk FROM places WHERE id=?)"];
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
  if (input.text) {
    where.push("instr(lower(e.title||' '||e.text),lower(?))>0");
    args.push(input.text);
  }
  const offset = input.offset ?? 0;
  const { results } = await db
    .prepare(
      `SELECT e.id,e.record,e.date,e.until,e.status,e.url,e.doc,e.location,s.id source_id,e.title,e.text
    FROM entries e JOIN sources s ON s.pk=e.source WHERE ${where.join(" AND ")}
    ORDER BY e.date DESC,e.source,e.id LIMIT 7 OFFSET ?`,
    )
    .bind(...args, offset)
    .all();
  return {
    entries: results
      .slice(0, 6)
      .map(({ title, text, ...item }) => ({ ...item, source_note: { title, text } })),
    next_offset: results.length > 6 ? offset + 6 : undefined,
  };
}

async function reported(db: D1Database | undefined, result?: Result) {
  if (!db || !result?.figures?.length || result.answer) return;
  const { results } = await db
    .prepare(
      `SELECT f.measure_id,f.category,f.value,m.label,m.unit,f.period,f.status,s.publisher,s.url
    FROM json_each(?) j JOIN figures f ON f.government_id=json_extract(j.value,'$.government_id')
      AND f.measure_id=json_extract(j.value,'$.measure_id') AND f.category=json_extract(j.value,'$.category')
      AND f.period=json_extract(j.value,'$.period') AND f.period_type=json_extract(j.value,'$.period_type')
    JOIN measures m ON m.id=f.measure_id JOIN sources s ON s.id=m.source_id ORDER BY j.key`,
    )
    .bind(JSON.stringify(result.figures.slice(0, 3)))
    .all();
  return results;
}

export async function place(env: Databases, input: Input) {
  const db = env.DB_us;
  const found = await locate(db, input.place, true);
  const [chosen, ...alternatives] = found.places;
  if (!chosen || found.missing)
    throw new UserError(found.missing ?? "No matching government. Try a shorter name and state.");
  const local = env["DB_" + chosen.id.split("/")[0]];
  const [report, items, available] = await Promise.all([
    readPlace(db, chosen.id, input.text, input.record, true),
    entries(db, chosen.id, input),
    input.record && local && chosen.id !== "us"
      ? localRecords(local, chosen, input.text ?? "", input.record, input.date?.slice(0, 4))
      : undefined,
  ]);
  return {
    summary: headline(
      report,
      input.record,
      !!(items.entries.length || available?.figures?.length),
      input.text ?? "",
    ),
    reported: await reported(local, available),
    ...available,
    ...report,
    alternatives,
    ...items,
  };
}

async function localRecords(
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
            ).size + Number(!category);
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
function headline(report: Report, record: string | undefined, matched: boolean, query: string) {
  const { name, state_name, kind } = report.place;
  const where = state_name && name !== state_name ? name + ", " + state_name : name;
  const topic = /crime|murder|homicide/i.test(query)
    ? "crime"
    : /unemployment/i.test(query)
      ? "unemployment"
      : /police|cops/i.test(query)
        ? "police"
        : record === "about"
          ? "population and income"
          : (record ?? "public");
  if (matched) return where + " has matching " + topic + " records.";
  if (
    report.national.some((n) => n.record === record) ||
    report.facts.some((f) => f.record === record && (topic !== "police" || f.id === "police"))
  )
    return "National records cover " + topic + " for " + where + ".";
  if (!record) return "Here are the records available for " + where + " (" + kind + ").";
  if (report.squares.in.includes(record))
    return where + " has " + topic + " records, but no exact match for this question.";
  return "No matching " + topic + " records for " + where + ".";
}

function inferredRecord(query: string) {
  const record = recordFor(words(query));
  return records.find((r) => r === record);
}

export async function findData(env: Databases, query: string) {
  const db = env.DB_us;
  const { places: matches, missing, correction } = await locate(db, query);
  const byState = /\b(by state|which state|what state|states? (have|has|with the|rank))\b/i.test(query);
  const stateMeasure = /unemployment/i.test(query)
    ? "us/about-jobs/unemployment_rate"
    : /violent crime/i.test(query)
      ? "us/results-crime/estimated_violent"
      : undefined;
  if (byState && stateMeasure && (!matches.length || matches[0].id === "us")) {
    const row = await db
      .prepare(
        `SELECT d.period,d.period_type,s.publisher,s.url FROM measures m JOIN sources s ON s.pk=m.source CROSS JOIN periods d
      WHERE m.id=? AND d.period_type='calendar_year' AND EXISTS (
        SELECT 1 FROM observations o INDEXED BY ranking JOIN places p ON p.pk=o.place
        WHERE o.measure=m.pk AND o.period=d.pk AND p.kind='state'
      ) ORDER BY d.period DESC LIMIT 1`,
      )
      .bind(stateMeasure)
      .first<{ period: string; period_type: string; publisher: string; url: string }>();
    if (row)
      return {
        summary: "National records cover the states. Use rank and check the status of each figure.",
        alternatives: [],
        unmatched: [],
        source: row,
        next: {
          name: "rank",
          arguments: {
            kind: "state",
            measure_id: stateMeasure,
            period_type: row.period_type,
            period: query.match(/\b20\d\d\b/)?.[0] ?? row.period,
          },
        },
      };
  }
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
    throw new UserError("Unknown government id. Try a place name and state.");
  if (missing || (!other && !stateOnly && !named)) {
    const summary = missing ?? "Which government do you mean? Give its name and state.";
    return {
      summary,
      clarify: summary,
      alternatives: matches,
      unmatched: words(query),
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
  const state = env["DB_" + code];
  const record =
    topics.find(([, pattern]) => pattern.test(query.toLowerCase()))?.[0] ?? inferredRecord(query);
  const [report, local, items] = await Promise.all([
    readPlace(db, id, query, record),
    code === "wa"
      ? (probe ??
        stateSearch(env.DB_wa, query.replace(/\bhand\b/i, "pay"), other && !comparison ? chosen : undefined))
      : state && code !== "us"
        ? localRecords(state, chosen, query, record)
        : undefined,
    record ? entries(db, id, { record }) : { entries: [] },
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
    const candidate = await localRecords(state, chosen, query, record);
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
      (!result.figures?.length || overlap(match) > overlap(result.figures[0]))
    )
      result = candidate;
  }
  if (other && !result.answer && result.figures?.length) {
    const first = result.figures[0];
    const fallback = /\/(operating_total_revised(_agency)?|sao_spending|school_spending)$/.test(
      first.measure_id,
    );
    const unrelated =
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
  const alternatives = matches.filter((m) => m.id !== id);
  const assumption = !other ? "Assuming Washington because this matches its state records." : undefined;
  const text = headline(
    report,
    record,
    !!(result.answer || result.figures?.length || result.payments || items.entries.length),
    query,
  );
  const nearby =
    record === "results" &&
    /crime|murder|homicide/i.test(query) &&
    !result.figures?.length &&
    !report.national.some((f) => f.measure_id.includes("/results-crime/")) &&
    !report.facts.some((f) => f.id.includes("crime")) &&
    code !== id &&
    code !== "tribes"
      ? (await readPlace(db, code, "violent crime exact", "results", true)).national.find((n) =>
          n.measure_id.endsWith("/estimated_violent"),
        )
      : undefined;
  const choices = alternatives.length
    ? (
        await db
          .prepare(
            `SELECT p.id,p.name,p.kind,p.state,json_extract(c.json,'$.lit') local_records,
      json_array_length(t.json) facts FROM places p JOIN cards c ON c.id=p.id LEFT JOIN facts t ON t.place=p.pk
      WHERE p.id IN (SELECT value FROM json_each(?))`,
          )
          .bind(JSON.stringify([chosen, ...alternatives].map((p) => p.id)))
          .all<{
            id: string;
            name: string;
            kind: string;
            state: string;
            local_records: number;
            facts: number;
          }>()
      ).results
    : [];
  const choice = (id: string) => {
    const c = choices.find((p) => p.id === id);
    return c
      ? c.name +
          " (" +
          c.kind +
          ", " +
          c.state.toUpperCase() +
          ", " +
          (c.local_records
            ? c.local_records + " local records"
            : c.facts
              ? "national facts"
              : "directory only") +
          ")"
      : id;
  };
  const ambiguity = alternatives.length
    ? "Which do you mean: " +
      [chosen, ...alternatives]
        .slice(0, 3)
        .map((p) => choice(p.id))
        .join(" or ") +
      "?"
    : undefined;
  const borough = /\b(bronx|brooklyn|queens|manhattan|staten island)\b/i.exec(query)?.[0];
  const summary =
    assumption ??
    (borough && id === "ny/new-york"
      ? borough + " is part of New York City. These records cover the city."
      : correction
        ? "Did you mean " + report.place.name + ", " + report.place.state_name + "?"
        : (ambiguity ??
          (nearby
            ? text + " The nearest record covers " + report.place.state_name + " in " + nearby.period + "."
            : text)));
  const note = result.figures?.[0]?.measure_id.endsWith("/school_ballot_passed")
    ? "A result of 100 means passed, 0 means failed. Check the status and yes vote needed."
    : result.figures?.[0]?.measure_id.includes("/results-crime/")
      ? "The state counts reports from participating police agencies. FBI estimates use a different count."
      : result.figures?.[0]?.measure_id.includes("/taxes-property/")
        ? "The local levy is billed. Census revenue is collected. Keep these amounts separate."
        : result.figures?.[0]?.measure_id.endsWith("/sao_spending")
          ? "The Washington State Auditor collects local filings. Census spending is a separate survey."
          : undefined;
  if (!result.figures?.length && report.national.length) result.unmatched = [];
  return {
    summary,
    assumption,
    reported: await reported(state, result),
    ...result,
    ...report,
    ...items,
    alternatives,
    record,
    note,
    ...(nearby && {
      broader_area: { note: "Statewide violent crime is a different measure and area.", ...nearby },
    }),
    ...((alternatives.length || correction) && {
      clarify: "Confirm the government before using these figures.",
    }),
  };
}
