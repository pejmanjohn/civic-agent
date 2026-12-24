import { figurePages, pages, vendorPaths } from "./routes";
import { z } from "zod";
import { answerTopic, levyResults, topic } from "./topics";

export const search = z.strictObject({ query: z.string().trim().min(1).max(400) });
const privacy =
  "Only identifiable organizations are searchable. Other payments share the label 'Name withheld (may be a person)'. A missing name tells you nothing about whether anyone was paid.";
const scope =
  "Washington public finances and outcomes only. No individual incidents, calls for service, permits, transit trips or individual salaries. Only reported governments and periods are available.";
const synonyms: Record<string, string> = {
  spend: "spending",
  spent: "spending",
  expenditures: "spending",
  expenses: "spending",
  cops: "police",
  policing: "police",
  residents: "population",
  people: "population",
  taxes: "tax",
  schools: "school",
  students: "student",
  highways: "transportation",

  cities: "city",
  counties: "county",
  levies: "levy",
};

function words(s: string) {
  return (
    s
      .toLowerCase()
      .normalize("NFKD")
      .match(/[a-z0-9]+/g) ?? []
  ).map((w) => (Object.hasOwn(synonyms, w) ? synonyms[w] : w));
}

function near(a: string, b: string) {
  if (a.length < 4 || Math.abs(a.length - b.length) > 1) return false;
  if (a.length < b.length) return near(b, a);
  let n = 0;
  while (n < b.length && a[n] === b[n]) n++;
  return a.length === b.length
    ? a.slice(n + 1) === b.slice(n + 1) ||
        (a[n] === b[n + 1] && b[n] === a[n + 1] && a.slice(n + 2) === b.slice(n + 2))
    : a.slice(n + 1) === b.slice(n);
}

function rank<T>(items: T[], label: (item: T) => string, terms: string[]) {
  return items
    .map((item) => {
      const tokens = words(label(item));
      const scores = terms.map((q) =>
        Math.max(
          0,
          ...tokens.map((t) => (t === q ? 10 : q.length >= 3 && t.startsWith(q) ? 7 : near(q, t) ? 5 : 0)),
        ),
      );
      return { item, scores, score: scores.reduce((a, b) => a + b, 0) - tokens.length / 100 };
    })
    .filter((x) => x.score > 0)
    .sort((a, b) => b.score - a.score);
}

type Gov = { id: string; name: string; kind: string };
type Agency = { code: string; name: string };
type Entry = {
  measure_id: string;
  category: string;
  period_type: string;
  period: string;
  status: string;
  label: string;
  basis: string;
};
type Hit = Entry & { government_id: string };
type Answer = {
  slug: string;
  question: string;
  answer: string;
  inputs: ({ period_type: string; period: string } & (
    { measure_id: string } | { table: "payments"; column: string; fiscal_year: number }
  ))[];
};

function matchAnswer(query: string, rows: { summary: string }[], local: boolean) {
  const raw = words(query).join(" ");
  const subject = local ? undefined : answerTopic(query.toLowerCase());
  const ignored = new Set(
    "a an the by to and on in of for how much what which is with did does was who are do has from washington state wa s my it or its".split(
      " ",
    ),
  );
  const terms = [...new Set(words(query).filter((t) => !ignored.has(t)))];
  const matches = rows
    .map(({ summary }) => {
      const item: Answer = JSON.parse(summary);
      const title = words(item.question).join(" ");
      const tokens = new Set(words(item.question + " " + item.slug));
      const hits = terms.filter((t) => tokens.has(t)).length;
      const shortfall =
        (item.slug === "state-shortfall" || item.slug === "why-washington-has-a-deficit") &&
        /\b(shortfall|budget (gap|deficit)|budget short|staff ending|ofm shortfall)\b/.test(raw) &&
        !/\b(school|city|county|district|transportation)\b/.test(raw);
      const score =
        raw === title || raw === words(item.slug).join(" ")
          ? 100
          : item.slug === subject
            ? 95
            : shortfall
              ? 90
              : !local && hits >= 2 && hits >= terms.length * 0.65
                ? hits
                : 0;
      return { item, score };
    })
    .sort((a, b) => b.score - a.score);
  if (!matches[0]?.score) return;
  const { item } = matches[0];
  return { id: "answer:" + item.slug, ...item, page: pages.answer(item.slug) };
}

type Result = {
  answer?: ReturnType<typeof matchAnswer>;
  vendor_privacy?: string;
  figures?: Hit[];
  pages?: string[];
  governments?: Gov[];
  agencies?: Agency[];
  vendors?: { vendor: string; page: string; raw_names?: string[] }[];
  payments?: { fiscal_years: number[]; hint: string };
  next?:
    | { name: "query"; arguments: { sql: string } }
    | { name: "get_figures"; arguments: ReturnType<typeof figureKey> };
  coverage?: string;
  unmatched: string[];
};
function figureKey({ government_id, measure_id, period_type, period, category }: Hit) {
  return { government_id, measure_id, period_type, period, category };
}

// Words in place names that questions also use for other things. "Do school bonds pass?" has not named White Pass School District,
// and "Where does the health care money go?" has not named Vashon Health Care District.
const ordinary = new Set("school district county city town pass health care long term federal".split(" "));

const filler = new Set(
  "a an the by to and on in of for how much many what which is with last did does was who are do has from show me work get per resident capita year years annual most top biggest largest department total cost costs spending budget washington state wa city county district school payments payment pay paid vendor vendors contracts contractors agency agencies checkbook s".split(
    " ",
  ),
);
const codes: Record<string, string> = { wsdot: "405", dshs: "300", hca: "107" };
const service: Record<string, string> = {
  jail: "jail",
  corrections: "jail",
  homelessness: "homeless",
  sheriffs: "sheriff",
  library: "libraries",
  park: "parks",
  road: "roads",
  teacher: "teachers",
  transport: "transportation",
  ferries: "ferry",
};
// Washington is left out: a question that names it is about this data. "Washington, DC" is not.
const otherStates =
  /\b(alabama|alaska|arizona|arkansas|california|colorado|connecticut|delaware|florida|georgia|hawaii|idaho|illinois|indiana|iowa|kansas|kentucky|louisiana|maine|maryland|massachusetts|michigan|minnesota|mississippi|missouri|montana|nebraska|nevada|new hampshire|new jersey|new mexico|new york|north carolina|north dakota|ohio|oklahoma|oregon|pennsylvania|rhode island|south carolina|south dakota|tennessee|texas|utah|vermont|virginia|west virginia|wisconsin|wyoming|puerto rico|district of columbia|washington,? d\.?c\b)/i;
/** The other state a question is about, unless it sets that state beside Washington. */
function elsewhere(query: string) {
  const found = query.match(otherStates)?.[0].toLowerCase();
  if (!found || found.startsWith("washington")) return found && "Washington, DC";
  if (/\b(washington|our|ours|us|we|here|my|than|versus|vs|compared?|comparison)\b/i.test(query)) return;
  return found.replace(/\b(?!of\b)[a-z]/g, (c) => c.toUpperCase());
}

const quote = (s: string) => "'" + s.replaceAll("'", "''") + "'";

function government(govs: Gov[], terms: string[], school: boolean) {
  const candidates = govs.filter(
    (g) =>
      (school ? g.kind === "school" : g.kind !== "school") &&
      (!g.id.startsWith("special:police-") ||
        terms.some((t) => ["tribal", "university", "port", "campus", "tribe"].includes(t))),
  );
  const ranked = rank(candidates, (g) => g.name.replace(/\s*\(.+\)$/, "") + " " + g.kind, terms);
  for (const x of ranked) {
    const { name, kind } = x.item;
    const tokens = words(name.replace(/\s*\(.+\)$/, "")).filter(
      (t) =>
        !["the", "of", "public", "school", "district", "county", "city", "state", "department"].includes(t),
    );
    const hits = tokens.filter((t) =>
      terms.some((q) => q === t || (!filler.has(q) && q.length >= 4 && (near(q, t) || t.startsWith(q)))),
    ).length;
    if (
      !hits ||
      (kind === "special" && hits < tokens.length && (hits === 1 || terms.includes("washington"))) ||
      (kind === "county" && terms.includes("ferry") && !terms.includes("county"))
    ) {
      x.score = -1;
      continue;
    }
    x.score =
      hits * 20 -
      (tokens.length - hits) * 12 +
      (terms.includes(kind) ? 9 : 0) +
      (kind === "city" ? 3 : 0) +
      (kind === "state" && terms.some((t) => t === "state" || t === "washington") ? 5 : 0) +
      x.scores.reduce((a, b) => a + b, 0) / 10;
  }
  return ranked.filter((x) => x.score > 0).sort((a, b) => b.score - a.score);
}

function preferred(kind: string, terms: string[], plain: string) {
  const has = (...ts: string[]) => ts.some((t) => terms.includes(t));
  if (has("population")) return has("unincorporated") ? "population_unincorporated" : "population";
  if (has("assessed", "valuation")) return "assessed_value";
  if (has("property", "levy", "levies") && !has("revenue") && kind !== "state") {
    if (has("rate", "rates"))
      return kind === "county" && !has("own") ? "property_tax_average_rate" : "property_tax_own_rate";
    return kind === "county" && !has("own", "levy") ? "property_tax_billed" : "property_tax_own_levy";
  }
  if (kind === "school") {
    if (has("teachers", "staff", "fte", "principals")) return "school_staff";
    if (has("enrollment", "enrolled") || (has("student") && !has("per", "spending", "revenue")))
      return "school_enrollment";
    if (has("balance", "savings")) return "school_fund_balance";
    return (
      (has("revenue", "income") ? "school_revenue" : "school_spending") +
      (/per (student|pupil)/i.test(plain) ? "_per_student" : "")
    );
  }
  if (kind === "state") {
    if (has("forecast")) return "erfc_revenue";
    if (has("shortfall", "gap")) return "ofm_shortfall";
    if (has("revenue", "tax")) return has("tax") ? "general_fund_tax_actual" : "general_fund_actual";
    if (has("ferry", "transportation", "highway")) return "transportation_budget";
    if (has("capital")) return "capital_new";
    if (has("checkbook", "payments", "payment")) return "state_payments_total";
    return "operating_total_" + (has("original") ? "original" : has("proposed") ? "proposed" : "revised");
  }
  if (has("debt")) return has("load", "share") ? "sao_debt_load" : "sao_debt_payments";
  if (has("capital")) return "sao_capital";
  return has("revenue", "income", "tax") ? "sao_revenue" : "sao_spending";
}
const equivalents: Record<string, string> = {
  spending: "sao_spending",
  income: "sao_revenue",
  students: "school_enrollment",
  education: "school_spending",
  budget: "operating_total_revised",
  outlook: "erfc_revenue",
  levy: "property_tax_own_levy",
  capital: "sao_capital",
};

function scoreEntries(entries: Entry[], wanted: string, terms: string[]) {
  // A word that selected the measure is not evidence for a narrower line inside it.
  const measureTerms = new Set(words(wanted));
  const subject = terms.filter(
    (t) =>
      !filler.has(t) &&
      !measureTerms.has(t) &&
      ![
        "revenue",
        "income",
        "original",
        "revised",
        "proposed",
        "operating",
        "per",
        "student",
        "tax",
        "rate",
        "levy",
        "property",
        "protection",
      ].includes(t),
  );
  if (wanted === "sao_revenue" && terms.includes("property")) subject.push("property");
  if (terms.includes("light")) subject.push("electric");
  if (terms.includes("sales") && wanted === "general_fund_tax_actual" && !terms.includes("liquor"))
    subject.push("retail");
  if (terms.includes("university") && terms.includes("washington")) subject.push("washington");
  if (wanted === "operating_total_revised" && terms.includes("education") && !terms.includes("higher"))
    subject.push("public", "school");
  if (terms.includes("ferry") && !terms.includes("capital")) subject.push("operations");
  const ranked = entries.map((item) => {
    const id = equivalents[item.measure_id] ?? item.measure_id;
    const cat = words(item.category),
      label = words(item.label + " " + id);
    const match = (q: string, ts: string[]) => ts.some((t) => t === q || near(q, t));
    const hits = subject.filter((q) => match(q, cat));
    let score = id === wanted ? 35 : id === wanted + "_agency" ? 31 : 0;
    if (!item.category) score += 10;
    else if (!hits.length) score -= 12;
    score += hits.length * 18 - cat.length / 10;
    if (item.category && cat.filter((t) => t !== "of").length === hits.length) score += 4;
    if (id === "sao_revenue" && terms.includes("utility") && item.category === "Utility charges") score += 5;
    if (wanted === "general_fund_tax_actual" && id === "general_fund_actual" && !item.category) score += 20;
    if (id === "operating_total_revised" && item.category === "Public Schools" && terms.includes("education"))
      score += 4;
    score += subject.filter((q) => match(q, label)).length * 3;
    if (id.includes("_revised")) score += 2;
    if (item.basis === "filed_actual") score += 1;
    if (item.period_type === "calendar_year" && !wanted.startsWith("homeless_")) score += 1;
    return { item, score, matched: [...cat, ...label, ...hits] };
  });
  return ranked.sort((a, b) => b.score - a.score || b.item.period.localeCompare(a.item.period));
}

async function vendorMatches(db: D1Database, names: string[]) {
  const q = names[0];
  if (!q)
    return (
      await db
        .prepare("SELECT vendor FROM vendor_totals ORDER BY amount DESC LIMIT 5")
        .all<{ vendor: string }>()
    ).results;
  // Prefix probes use vendor_search. A miss must never scan the statewide vendor list.
  const lookup = async (prefix: string) =>
    (
      await db
        .prepare(
          `SELECT vendor,amount FROM vendor_totals WHERE vendor LIKE ? ORDER BY vendor COLLATE NOCASE LIMIT 100`,
        )
        .bind(prefix + "%")
        .all<{ vendor: string; amount: number }>()
    ).results;
  let candidates = await lookup(q);
  if (!candidates.length && q.length >= 5) candidates = await lookup(q.slice(0, 4));
  return rank(candidates, (v) => v.vendor, names)
    .sort((a, b) => Math.round(b.score) - Math.round(a.score) || b.item.amount - a.item.amount)
    .slice(0, 5)
    .map((x) => ({ vendor: x.item.vendor }));
}

export async function findData(db: D1Database, query: string): Promise<Result> {
  const datePattern = /\b(?:FY\s*)?(?:19|20)\d\d(?:-\d\d)?\b/i;
  const date = query.match(datePattern)?.[0].toUpperCase().replace(/\s/g, "");
  const plain = query.replace(datePattern, "").replace(/\bper (resident|capita)\b/gi, "");
  const terms = [...new Set(words(plain).map((w) => (Object.hasOwn(service, w) ? service[w] : w)))].slice(
    0,
    20,
  );
  const has = (...ts: string[]) => ts.some((t) => terms.includes(t));
  const messages: string[] = [];
  if (/\b(arrests?|311|permits?|ridership|trips?)\b/i.test(query))
    return { coverage: scope, vendor_privacy: privacy, unmatched: terms.filter((t) => !filler.has(t)) };
  const [gov, agency, years, answers] = await db.batch([
    db.prepare("SELECT places FROM directory"),
    db.prepare("SELECT code,name FROM agencies"),
    db.prepare("SELECT fiscal_year FROM payment_periods ORDER BY 1 DESC LIMIT 30"),
    db.prepare("SELECT summary FROM answers ORDER BY slug"),
  ]);
  const page = answerTopic(query.toLowerCase());
  if (!page && has("levy", "bond") && /fail|lost|reject|defeat|vot|pass/i.test(query)) {
    return {
      unmatched: [],
      coverage:
        "Latest 30 failed school levies. Next is the district's next recorded levy of any type, not necessarily a rerun. 100 means passed, 0 failed, null unknown.",
      next: { name: "query", arguments: { sql: levyResults } },
    };
  }
  const broad = topic(query, false);
  const school =
    (has("school", "teachers", "enrollment", "student", "pupil", "enrolled") ||
      !!broad?.measure.startsWith("student_")) &&
    !has("state");
  const places = JSON.parse((gov.results[0] as { places: string }).places) as Gov[];
  const locations = government(places, terms, school).filter(
    ({ item }) =>
      (!broad && !page) ||
      item.kind === "state" ||
      words(item.name).some((w) => w.length > 2 && !filler.has(w) && !ordinary.has(w) && terms.includes(w)),
  );
  const local = !!locations[0] && locations[0].item.kind !== "state";
  const subject = topic(query, local);
  const other = elsewhere(query);
  const answer = other ? undefined : matchAnswer(query, answers.results as { summary: string }[], local);
  const result: Result = { answer, unmatched: [] };
  const state = places.find((g) => g.id === "wa")!;
  const code = terms.map((t) => (Object.hasOwn(codes, t) ? codes[t] : t)).find((t) => /^\d{3}$/.test(t));
  const pay =
    !subject &&
    has(
      "agency",
      "agencies",
      "pay",
      "paid",
      "payments",
      "payment",
      "contractors",
      "contracts",
      "vendors",
      "vendor",
    );
  const names = terms.filter((t) => !filler.has(t));
  const agencyMatches = code
    ? (agency.results as Agency[]).filter((a) => a.code === code)
    : has("agency", "agencies")
      ? rank(agency.results as Agency[], (a) => a.name, names).map((x) => x.item)
      : [];
  const year = date?.replace(/^FY/, "");
  const filter = year && /^\d{4}$/.test(year) ? "fiscal_year=" + year : "";
  const ranking = pay && !names.length && !has("checkbook");
  const needsVendor = pay && !has("checkbook", "debt") && !agencyMatches.length && (names.length || ranking);
  const candidate = locations[0]?.item;
  const wantsState =
    !!subject ||
    /\b[a-z]+_[a-z_0-9]+\b/i.test(query) ||
    has(
      "state",
      "washington",
      "forecast",
      "ferry",
      "operating",
      "capital",
      "education",
      "checkbook",
      "transportation",
      "shortfall",
      "staff",
      "governor",
      "outlook",
      "revenue",
      "tax",
      "budget",
    );
  const vendors =
    needsVendor || (!candidate && !wantsState && !school && !code && names.length)
      ? await vendorMatches(db, names)
      : [];
  if (pay || vendors.length || !answer) result.vendor_privacy = privacy;
  if (agencyMatches.length || vendors.length || ranking) {
    result.payments = {
      fiscal_years: (years.results as { fiscal_year: number }[]).map((y) => y.fiscal_year),
      hint: "State payments only. Recipients include agencies and intermediaries. A payment does not prove a contract. Vendor names group reviewed spellings.",
    };
    let sql: string;
    if (agencyMatches.length) {
      result.agencies = agencyMatches.slice(0, 4);
      sql = `SELECT * FROM payments_by_agency WHERE agency_code=${quote(agencyMatches[0].code)}${filter ? " AND " + filter : ""} ORDER BY fiscal_year DESC`;
    } else {
      const aliases = vendors.length
        ? (
            await db
              .prepare(
                `SELECT * FROM vendor_aliases WHERE vendor IN (${vendors.map(() => "?")}) ORDER BY raw_vendor`,
              )
              .bind(...vendors.map((v) => v.vendor))
              .all<{ vendor: string; raw_vendor: string }>()
          ).results
        : [];
      const { paths } = await vendorPaths(
        db,
        vendors.map((v) => v.vendor),
      );
      result.vendors = vendors.map(({ vendor }) => ({
        vendor,
        page: pages.vendor(vendor, paths.get(vendor)),
        raw_names: aliases.filter((r) => r.vendor === vendor).map((r) => r.raw_vendor),
      }));
      sql = ranking
        ? `SELECT vendor,amount FROM ${filter ? "payments_by_vendor WHERE " + filter : "vendor_totals"} ORDER BY amount DESC LIMIT 10`
        : `SELECT * FROM payments_by_vendor WHERE vendor=${quote(vendors[0].vendor)}${filter ? " AND " + filter : ""} ORDER BY fiscal_year DESC`;
      if (!ranking)
        result.unmatched = names.filter(
          (t) => !words(vendors[0].vendor).some((w) => w.startsWith(t) || near(t, w)),
        );
    }
    if (filter && !result.payments.fiscal_years.includes(Number(year)))
      result.coverage = "No payments for that fiscal year.";
    else result.next = { name: "query", arguments: { sql } };
    // Only the published top 100 and agency series have matching figure documents.
    const recipient = !ranking && vendors[0]?.vendor;
    if (recipient || agencyMatches.length) {
      const rows = await db
        .prepare(
          `SELECT f.government_id,f.measure_id,f.period_type,f.period,f.status,f.category,m.label,m.basis
        FROM figures f JOIN measures m ON f.measure_id=m.id
        WHERE government_id='wa' AND measure_id=? AND category=? AND period_type='fiscal_year'
        ${filter ? "AND period=?" : ""} ORDER BY period DESC LIMIT 5`,
        )
        .bind(
          recipient ? "state_payments_vendor" : "state_payments_agency",
          recipient || agencyMatches[0].name,
          ...(filter ? ["FY" + year] : []),
        )
        .all<Hit>();
      result.figures = rows.results;
      result.pages = await figurePages(db, result.figures);
    }
    return result;
  }
  const notHere: Result = {
    coverage: `This covers Washington State. ${other} is not in here yet.`,
    unmatched: names,
  };
  if (other && !broad) return notHere;
  const schools = places.filter((g) => g.kind === "school");
  const g =
    candidate ?? (school && schools.length === 1 && !subject ? schools[0] : wantsState ? state : undefined);
  if (!g)
    return {
      ...result,
      coverage: answer ? undefined : scope + " Include the government or school district name.",
      unmatched: answer ? [] : names,
    };
  result.governments = [g, ...locations.slice(1, 4).map((x) => x.item)];
  if (g.kind !== "state" && has("budget"))
    messages.push("Local budgets are not in this data. Filed actual spending is available.");
  let wanted =
    subject?.measure ??
    (g.kind === "state" &&
    (answer?.slug === "state-shortfall" || answer?.slug === "why-washington-has-a-deficit")
      ? "ofm_shortfall"
      : preferred(g.kind, terms, plain));
  const periods = [date];
  if (year && /^\d{4}$/.test(year) && !date?.startsWith("FY")) {
    const y = Number(year),
      start = y % 2 ? y : y - 1;
    periods.push(
      "FY" + year,
      `${start}-${String(start + 2).slice(-2)}`,
      `${year}-${String(y + 1).slice(-2)}`,
    );
  }
  const specific = subject
    ? [wanted]
    : [wanted, wanted + "_agency", ...Object.keys(equivalents).filter((k) => equivalents[k] === wanted)];
  if (wanted === "general_fund_tax_actual") specific.push("general_fund_actual");
  const exactId = query.toLowerCase().match(/\b[a-z]+_[a-z_0-9]+\b/)?.[0];
  if (exactId) specific.push(exactId);
  const available = date
    ? (
        await db
          .prepare(
            `SELECT f.measure_id,category,period_type,period,status,m.label,m.basis
    FROM figures f JOIN measures m ON m.id=f.measure_id WHERE government_id=?
    AND f.measure_id IN (SELECT value FROM json_each(?)) AND period IN (${periods.map(() => "?")})`,
          )
          .bind(g.id, JSON.stringify(specific), ...periods)
          .all<Entry>()
      ).results
    : (
        await db
          .prepare(
            `SELECT c.entries,c.measure_id,m.label,m.basis FROM catalogue c JOIN measures m ON m.id=c.measure_id
      WHERE c.government_id=? AND c.measure_id IN (SELECT value FROM json_each(?))`,
          )
          .bind(g.id, JSON.stringify(specific))
          .all<Pick<Entry, "measure_id" | "basis" | "label"> & { entries: string }>()
      ).results.flatMap(({ entries, ...m }) =>
        (JSON.parse(entries) as string[][]).map(([category, period_type, period, status]) => ({
          ...m,
          category,
          period_type,
          period,
          status,
        })),
      );
  if (exactId && available.some((e) => e.measure_id === exactId)) wanted = equivalents[exactId] ?? exactId;
  else if (g.kind === "state") {
    const text = " " + words(plain).join(" ") + " ";
    const measures = new Set(available.map((e) => e.measure_id));
    const exact = [...measures]
      .sort((a, b) => b.length - a.length)
      .find((id) => text.includes(" " + id.replaceAll("_", " ") + " "));
    if (exact) wanted = equivalents[exact] ?? exact;
  }
  const ranked = scoreEntries(
    subject?.category !== undefined ? available.filter((e) => e.category === subject.category) : available,
    wanted,
    terms.filter((t, i) => !locations[0]?.scores[i] || filler.has(t)),
  );
  const best = ranked[0];
  if (!best || best.score < 15) {
    result.unmatched = names.filter((t, i) => !locations[0]?.scores[terms.indexOf(t)]);
    result.coverage = [
      ...messages,
      "No matching figure for this period and subject. Try another period or search the government alone.",
    ].join(" ");
    return result;
  }
  if (other && !best.item.category.includes(other)) return notHere;
  const hit = { ...best.item, government_id: g.id };
  const aliases = [
    "light",
    "enrollment",
    "student",
    "teachers",
    "pupil",
    "fte",
    "staff",
    "checkbook",
    "original",
    "revised",
    "operating",
  ];
  result.unmatched = terms.filter(
    (q, i) =>
      !filler.has(q) &&
      !locations[0]?.scores[i] &&
      !best.matched.some((t) => t === q || near(q, t)) &&
      !aliases.includes(q),
  );
  if (wanted === "homeless_operations" && has("state", "county")) {
    result.unmatched.push(has("county") ? "county" : "state");
    messages.push(
      "Project costs include public and private funding. The location does not identify which government paid.",
    );
  }
  if (
    wanted === "crime_nibrs" &&
    !has("violent", "property", "theft", "murder", "assault", "burglary", "robbery")
  )
    messages.push(
      "Showing violent crime first. Also check Property crime separately, using the same reporting system and years.",
    );
  if (result.unmatched.length)
    messages.push("Partial match. The figure may cover more than the requested topic.");
  if (date && hit.period_type === "biennium" && year !== hit.period)
    messages.push("Showing the full " + hit.period + " biennium, not a single year.");
  if (messages.length) result.coverage = messages.join(" ");
  result.figures = ranked.slice(0, 5).map((x) => ({ ...x.item, government_id: g.id }));
  result.pages = await figurePages(db, result.figures);
  const per =
    /per (resident|capita|person)/i.test(query) &&
    ["calendar_year", "fiscal_year"].includes(hit.period_type) &&
    !hit.measure_id.includes("_per_") &&
    hit.basis === "filed_actual"
      ? { per: "resident" as const }
      : {};
  const inflation =
    /after inflation|inflation.adjusted|real dollars/i.test(query) && hit.basis === "filed_actual"
      ? { inflation: true }
      : {};
  result.next = { name: "get_figures", arguments: { ...figureKey(hit), ...per, ...inflation } };
  return result;
}
