import { inOne, pageOf, shortOf, textOf, thenOf } from "./short-rules.ts";
import { onDay, over } from "./rule-years.ts";
import type { Said, Topic } from "./asks.ts";
import { dayAt } from "../../site/src/country/seats.ts";
import type { Databases } from "./data.ts";
import { normalize, type Place } from "./lookup.ts";
import { noticesOf, whatFor } from "./sales-reasons.ts";

/* The tax rules of a state, and the sales tax of its cities and counties. `<state>/taxes-rules` has one entry for each rule,
   and the start of its id says what it answers. `<state>/taxes-sales-rates` has the rates. straight.ts asks here first, so every tool says the same. */

const other =
  /\b(?:income|estate|inheritance|gas|gasoline|fuel|soda|wage|payroll|capital gains|cigarette|tobacco|hotel|lodging|vehicle|car|corporate|business|social security|pension)s? tax|\blev(?:y|ies)\b|\b(?:ballot|vote[ds]?|voting|election|lawsuit|collect(?:ed|ion|ions)?|revenues?|raised|brought in|brings? in)\b|\brais(?:e|es|ing) (?:with|from|in|by|through) (?:\w+ )?tax/;
const aHome =
  /\b(?:propert(?:y|ies)|homes?|houses?|homeowners?|homestead\w*|assess\w*|apprais\w*|real estate|school tax\w*)\b/;
const aTax = /\b(?:tax\w*|valuations?|assess\w*|apprais\w*|homestead\w*|exempt\w*)\b/;
const people: [string, RegExp][] = [
  ["veterans", /\bveterans?\b|\bmilitary\b|\bva (?:rating|disab\w*)/],
  ["disability", /\bdisab\w*|\bblind\b|\bwheelchair\b/],
  [
    "over-65",
    /\bseniors?\b|\bolder\b|\belderly\b|\bretire\w*|\b(?:im|i'm|i’m|i am|age|aged|over|turn\w*|at|is|are|when|be)\s+(?:i'?m |i am )?(?:6\d|7\d|8\d|9\d)\b(?!%|,\d|\.\d| percent)|\b(?:6\d|7\d|8\d)\b (?:years?|and|or) (?:old|older|over)|\b(?:what|which|at what) age\b|\bhow old\b|\bmy (?:mom|dad|mother|father|parents|grand\w+)\b/,
  ],
];
const rises =
  /\bhow (?:fast|much|high|far|quickly)\b.*\b(?:rais\w*|ris(?:e|es|ing)|go(?:es|ing)? up|increas\w*|grow\w*|jump\w*|climb\w*)|\b(?:can|could|may|allowed|will)\b.*\b(?:rais\w*|increas\w*|go up|jump|double)\b|\b(?:cap|caps|capped|maximum)\b|\blimit\w*\b/;
const subjects: [string, RegExp][] = [
  [
    "appeal",
    /\bappeal\w*|\bfight\w*|\bprotest\w*|\bcontest\w*\b|\bdisput\w*|\bchalleng\w*|\bgriev\w*|\bwho (?:decides|sets|determines|figures|values|assesses|appraises)\b|\bhow often\b|\breassess\w*|\b(?:assess\w*|valu\w*|apprais\w*)\b.*\b(?:too high|wrong|unfair)\b/,
  ],
  ["yearly-rise", rises],
  [
    "value-taxed",
    /\b(?:part|share|percent\w*|portion|fraction|how much)\b.*\b(?:values?|valued|worth)\b.*\btax|\btax\w*\b.*\b(?:full|whole|entire|market|percent\w*|part|share)\b.*\b(?:value|price|worth)\b|\b(?:full|whole|entire|market) (?:value|price)\b.*\btax|\bassess\w* (?:ratio|rate|level|percent\w*)|\bassessed at\b|\btaxable value\b|\b(?:values?|worth)\b.*\bgets? taxed/,
  ],
  [
    "state-part",
    /\bstate property tax|\bstate\b.*\b(?:takes?|gets?|keeps?|charges?|share|cut)\b.*\bproperty tax|\bproperty tax\w*\b.*\bstate\b.*\b(?:takes?|gets?|keeps?|collects?|share|cut)\b/,
  ],
  [
    "own-home",
    /\bhomestead\w*|\bexempt\w*|\bbreaks?\b|\bdiscounts?\b|\brelief\b|\bfreez\w*|\bprimary residence\b|\bliv(?:e|ing) in (?:it|my|the)\b/,
  ],
];
const inGeneral =
  /\b(?:rules?|law|laws) (?:for|on|about|of)\b.*\btax|\bhow (?:are|is|do|does)\b.*\b(?:taxe[ds]|property tax(?:es)? work)/;

export type Asked = { sales?: true; about: string[] };
/** What a question wants to know about a home's taxes or the sales tax, or nothing when it is about something else. */
export function taxQuestion(query: string): Asked | undefined {
  const q = query.toLowerCase();
  if (other.test(q)) return;
  if (/\bsales (?:and use |& use )?tax/.test(q)) return { sales: true, about: ["sales-tax"] };
  if (!aHome.test(q) || !aTax.test(q)) return;
  const who = people.filter(([, words]) => words.test(q)).map(([id]) => id);
  if (who.length) return { about: who.includes("veterans") ? who.filter((w) => w !== "disability") : who };
  const about = subjects.filter(([, words]) => words.test(q)).map(([id]) => id);
  // "How much can they raise my assessed value?" isn't about the part that is taxed.
  if (about.includes("yearly-rise"))
    return { about: about.filter((a) => a !== "value-taxed" && a !== "own-home") };
  if (about.length) return { about };
  return inGeneral.test(q) ? { about: ["value-taxed", "yearly-rise", "own-home"] } : undefined;
}

type Rule = {
  id: string;
  title: string;
  text: string;
  url: string;
  location: string;
  date: string;
  until: string;
  status: string;
  publisher: string;
  page: string;
  retrieved: string;
  leaves_out: string;
};
const day = (iso: string) =>
  new Date(iso + "T12:00:00Z").toLocaleDateString("en-US", {
    month: "long",
    day: "numeric",
    year: "numeric",
    timeZone: "UTC",
  });
const percent = (v: number) => v.toLocaleString("en-US", { maximumFractionDigits: 4 }) + "%";
const quarter = (iso: string) => iso.slice(0, 4) + "-Q" + Math.ceil(Number(iso.slice(5, 7)) / 3);
const MONTHS = ["January to March", "April to June", "July to September", "October to December"];
/** "October to December 2026", the three months that a list of rates is for. */
const monthsOf = (q: string) => `${MONTHS[Number(q.slice(6)) - 1]} ${q.slice(0, 4)}`;
const begins = (q: string) => `${q.slice(0, 4)}-${String(Number(q.slice(6)) * 3 - 2).padStart(2, "0")}-01`;

type Rate = {
  id: string;
  name: string;
  measure: string;
  /** Blank, or the part of a city that lies in one county. */
  part: string;
  kind: string;
  period: string;
  value: number;
  url: string;
  publisher: string;
  retrieved: string;
};
/** The newest rate that has started, and one that is already decided. A city's own rate comes first. Where one holds for a
    whole county, the county's answers for the towns in it. Florida prints what a county adds to the state's rate. */
async function rates(db: D1Database, place: Place, today: string) {
  const state = place.id.split("/")[0];
  const counties = (place.county ?? "").split("|").filter(Boolean);
  const { results } = await db
    .prepare(
      `SELECT f.government_id id,g.name,f.measure_id measure,f.category part,substr(f.measure_id,?) kind,f.period,f.value,s.url,s.publisher,s.retrieved_at retrieved
    FROM figures f JOIN measures m ON m.id=f.measure_id JOIN sources s ON s.id=m.source_id JOIN governments g ON g.id=f.government_id
    WHERE f.government_id IN (SELECT value FROM json_each(?)) AND s.id=? ORDER BY f.period DESC,f.value DESC`,
    )
    .bind(
      state.length + "/taxes-sales-rates/".length + 1,
      JSON.stringify([place.id, ...counties, state]),
      state + "/taxes-sales-rates",
    )
    .all<Rate>();
  const now = quarter(today);
  const base = results.find((r) => r.kind === "state_rate" && r.period <= now)?.value;
  const of = (id: string) =>
    results.filter((r) => r.id === id && r.kind !== "state_rate" && (id === place.id || r.kind !== "total"));
  // Rates change on the first day of a quarter. A list that ends before this one says what a rate was.
  const old = !results.some((r) => r.period >= now);
  const holders = of(place.id).length ? [place.id] : counties;
  return holders.flatMap((id) => {
    const all = of(id);
    const latest = all.find((r) => r.period <= now)?.period;
    return all
      .filter((r) => r.period === latest)
      .map((r) => {
        const later = all.find((l) => l.period > now && l.part === r.part && l.value !== r.value);
        const added = r.kind === "added_all_county" ? base : undefined;
        const whole = (v: number) => Math.round((v + (added ?? 0)) * 1e6) / 1e6;
        return {
          ...r,
          value: whole(r.value),
          old,
          next: later && { period: later.period, value: whole(later.value) },
          made_of: added === undefined ? undefined : { state: added, county: r.value },
        };
      });
  });
}

/** What a school district planned to raise in property tax, and how much more that is than the year before. New York asks every
    district for both before its voters decide. */
export type Plan = {
  period: string;
  value: number;
  change: number;
  before?: number;
  url: string;
  publisher: string;
};
export async function planOf(env: Databases, id: string): Promise<Plan | undefined> {
  const state = id.split("/")[0];
  const db = env[`DB_${state}`];
  if (!db) return;
  const { results } = await db
    .prepare(
      `SELECT f.measure_id,f.period,f.value,s.url,s.publisher FROM figures f
    JOIN measures m ON m.id=f.measure_id JOIN sources s ON s.id=m.source_id
    WHERE f.government_id=? AND s.id=? AND f.category='' ORDER BY f.period DESC LIMIT 6`,
    )
    .bind(id, state + "/taxes-schools-planned")
    .all<{ measure_id: string; period: string; value: number; url: string; publisher: string }>();
  const [now, before] = results.filter((r) => r.measure_id.endsWith("/levy"));
  const change = results.find((r) => r.measure_id.endsWith("/levy_change"));
  if (!now || !change || change.period !== now.period) return;
  return { ...now, change: change.value, before: before?.value };
}
/** Asks what a district is going to raise, and not what it raised. */
export const asksPlan = (query: string) =>
  /\b(?:tax\w*|lev(?:y|ies))\b/i.test(query) &&
  /\b(?:this|next) (?:school )?year\b|\b(?:going|go|goes) up\b|\b(?:rais|increas|plan|propos)\w*/i.test(
    query,
  );

/** "Does Tennessee have income tax" isn't about its break on property tax for people with a low income. When a question names one tax,
    an item has to name it, too. */
export function oneTax(query: string) {
  const [, kind] =
    /\b(income|sales|gas|fuel|hotel|lodging|cigarette|tobacco|estate|capital gains|payroll|business|vehicle) tax/i.exec(
      query,
    ) ?? [];
  return kind ? new RegExp(`\\b${kind} tax`, "i") : undefined;
}

const small = new Set(
  "a an and are at by did do does for from get has have how i if in is it its much my of on or rid still that the their there this to tax taxes city rate was we what when where which who why will with you your".split(
    " ",
  ),
);
const telling = (text: string) =>
  new Set(
    normalize(text)
      .split(" ")
      .filter((w) => w.length > 1 && !small.has(w)),
  );
/** A tax of one city, such as the one on soda, is a dated item with a sentence. The one that shares the most telling words with
    the question answers it. */
export async function itemOn(env: Databases, place: { id: string; name: string }, query: string) {
  const db = env[`DB_${place.id.split("/")[0]}`];
  if (!db || !/\btax/i.test(query)) return;
  const { results } = await db
    .prepare(
      `SELECT e.id,e.title,e.text,e.url,e.date,s.id source,s.publisher FROM entries e JOIN sources s ON s.id=e.source_id
    WHERE e.government_id=? AND e.record='taxes' AND e.source_id=?`,
    )
    .bind(place.id, place.id + "/taxes")
    .all<Record<"id" | "title" | "text" | "url" | "date" | "source" | "publisher", string>>();
  const about = oneTax(query);
  const names = telling(place.name);
  const asked = [...telling(query)].filter((w) => !names.has(w));
  const score = (r: (typeof results)[number]) => {
    const [title, text] = [telling(r.title), telling(r.text)];
    return asked.reduce((n, w) => n + 2 * Number(title.has(w)) + Number(text.has(w)), 0);
  };
  const [best] = results
    .filter((r) => !about || about.test(r.title + " " + r.text))
    .map((r) => ({ ...r, score: score(r) }))
    .sort((a, b) => b.score - a.score);
  return best?.score > 1 ? best : undefined;
}
/** The sentence of a place's own tax page that has its rate, as Philadelphia's: "1.3998% of what the city says". */
export async function rateItem(env: Databases, id: string) {
  const db = env[`DB_${id.split("/")[0]}`];
  if (!db) return;
  return (
    (await db
      .prepare(
        `SELECT e.id,e.title,e.text,e.url,e.date,s.id source,s.publisher FROM entries e JOIN sources s ON s.id=e.source_id
      WHERE e.government_id=?1 AND e.record='taxes' AND e.source_id=?1||'/taxes' AND lower(e.title) LIKE '%property tax rate%' ORDER BY e.date DESC LIMIT 1`,
      )
      .bind(id)
      .first<Record<"id" | "title" | "text" | "url" | "date" | "source" | "publisher", string>>()) ?? undefined
  );
}

/** `taxes:ca/firebaugh:yearly-rise` */
export function taxId(id: string) {
  const [, place = "", topics = ""] = id.split(":");
  const about = topics.split("+").filter((t) => /^[a-z0-9-]+$/.test(t));
  return { place, asked: { about, ...(about.includes("sales-tax") && { sales: true as const }) } };
}
export type TaxRules = NonNullable<Awaited<ReturnType<typeof taxRules>>>;

/** The rate as a sentence. A city in several counties has one for each, the county it is mostly in first. A county can have one
    for each transit area outside its cities, the highest first. */
function spoken(found: Awaited<ReturnType<typeof rates>>, place: Place, stateName: string) {
  const [first] = found;
  if (first?.old)
    return `From ${monthsOf(first.period)}, ${ratesOf(found, place, stateName, "was").replace(/^The /, "the ")} We don’t have the list of the new rates yet.`;
  return ratesOf(found, place, stateName, "is");
}
function ratesOf(found: Awaited<ReturnType<typeof rates>>, place: Place, stateName: string, is: "is" | "was") {
  const later = (r: (typeof found)[number], say: (rate: string, from: string) => string) =>
    r.next ? say(percent(r.next.value), day(begins(r.next.period))) : "";
  const parts = found.filter((r) => r.part);
  if (parts.length) {
    const main = (place.county ?? "").split("|").map((id) => id.split("/")[1]);
    const rank = (r: (typeof found)[number]) =>
      main.indexOf(
        r.part
          .replace(/^In /, "")
          .toLowerCase()
          .replace(/[^a-z]+/g, "-"),
      ) >>> 0;
    const each = parts
      .sort((a, b) => rank(a) - rank(b))
      .map(
        (r) =>
          `${percent(r.value)} ${r.part[0].toLowerCase() + r.part.slice(1)}${later(r, (v, from) => ` (${v} from ${from})`)}`,
      );
    const all = `sales tax in ${place.name}, ${stateName}, state and local together, ${is === "is" ? "depends" : "depended"} on`;
    return parts.some((r) => r.part.endsWith("County"))
      ? `The ${all} the county: ${each.join(", ")}.`
      : `Outside its cities, the ${all} the transit area: ${each.join(", ")}. In a transit area, part of the tax pays for buses or trains.`;
  }
  return found
    .map((r) => {
      const where = r.name + (r.id === place.id ? `, ${stateName}` : "");
      const county = r.name.endsWith("County");
      const reach = !county
        ? ""
        : r.kind.endsWith("_all_county")
          ? ", the same in the whole county"
          : " outside its cities";
      const of = r.made_of
        ? ` That is the state’s ${percent(r.made_of.state)} and ${percent(r.made_of.county)} for the county.`
        : "";
      return `The sales tax in ${where}, state and local together, ${is} ${percent(r.value)}${reach}.${of}${later(r, (v, from) => ` It goes to ${v} on ${from}.`)}`;
    })
    .join(" ");
}

/** All the rules of a state's law, and the sales tax of one place in it, read once for every question about them. */
export type Laws = {
  place: Place;
  stateName: string;
  all: Rule[];
  sales: Awaited<ReturnType<typeof rates>>;
  today: string;
};
export async function lawsOf(
  env: Databases,
  place: Place,
  stateName: string,
  today = dayAt(place.id),
): Promise<Laws | undefined> {
  const state = place.id.split("/")[0];
  const db = env[`DB_${state}`];
  if (!db || state === "us" || state === "tribes") return;
  const [{ results: all }, sales] = await Promise.all([
    db
      .prepare(
        `SELECT e.id,e.title,e.text,e.url,e.location,e.date,e.until,e.status,s.publisher,s.url page,s.retrieved_at retrieved,s.leaves_out
      FROM entries e JOIN sources s ON s.id=e.source_id WHERE e.source_id=? ORDER BY e.id`,
      )
      .bind(state + "/taxes-rules")
      .all<Rule>(),
    rates(db, place, today),
  ]);
  return all.length || sales.length ? { place, stateName, all, sales, today } : undefined;
}
export const taxRules = async (env: Databases, place: Place, stateName: string, asked: Asked) => {
  const laws = await lawsOf(env, place, stateName);
  return laws && rulesOn(laws, asked);
};

/** The rules a state's law sets for everybody in it, or its sales tax with the rate of one place. */
export function rulesOn({ place, stateName, all, sales, today }: Laws, asked: Asked) {
  const state = place.id.split("/")[0];
  const found = asked.sales ? sales : [];
  const is = (r: Rule, id: string) => r.id === id || r.id.startsWith(id + "-");
  const held = onDay(all, state, today);
  const chosen = asked.about.flatMap((id) => held.filter((r) => is(r, id) && r.date <= today));
  if (!chosen.length && !found.length) return;
  // A change that is already decided, when it is about the same thing. After its first day it stays, until the rule itself is new.
  const coming = held.filter((r) =>
    asked.about.some((id) => (r.date > today ? is(r, id) : false) || (r.id.startsWith("coming-" + id) && (!r.until || r.until >= today))),
  );
  // "… This isn't tax advice. Your county assessor takes the forms."
  const whole = place.kind === "state";
  const who = { id: place.id, kind: place.kind, county: place.county ?? "" };
  // In Philadelphia it isn't the county's assessment office that takes the form. Washington's counties keep the state's rule and its offices.
  const local = state !== "wa" && !!chosen[0] && !!pageOf(chosen[0], who);
  const advice = (local ? undefined : all.at(0)?.leaves_out.match(/This isn.t tax advice\..*/)?.[0]) ?? "This isn’t tax advice.";
  const named = state === "dc" ? "Washington, D.C." : stateName;
  // The year of a rule that has run out stands in front of its text, when the text doesn't name it.
  const lastYear = (r?: Rule) => (r && over(r, today) && !textOf(r, who, all, today).includes(r.until.slice(0, 4)) ? r.until.slice(0, 4) : "");
  const told = (r: Rule, i = 0, among: Rule[] = []) => {
    const year = lastYear(r);
    return (year && year !== lastYear(among[i - 1]) ? `We last read this for ${year}. ` : "") + textOf(r, who, all, today);
  };
  const rate = spoken(found, place, stateName);
  // What a new rate is for, where the state says it. A city in two counties has two rates, and nothing is said.
  const next = found.length === 1 && found[0].id === place.id && !found[0].old ? found[0].next : undefined;
  const why = next && whatFor(place.id, next.period);
  // For the home somebody lives in there is a text for reading: who gets it, then what to do. The rules at length are in `rules`.
  const home = chosen[0] && !found.length ? thenOf(chosen[0], who, all, today) : undefined;
  const law = home ? inOne(home) : [
    ...chosen
      .slice(0, found.length ? 1 : 3)
      .map((r, i, among) => told(r, i, among) + (r.id === "sales-tax-look-up" ? ` It is at ${r.url}.` : "")),
    ...coming.slice(0, 1).map((r) => r.text),
  ].join(" ");
  const lead = found.length
    ? ""
    : whole || (chosen[0] && pageOf(chosen[0], who)) ? `In ${whole ? named : place.name}: ` : `In ${named}, and so in ${place.name}: `;
  const read = chosen[0]?.retrieved ?? found[0].retrieved;
  // The answer by itself: the rate, or the rule in a few words. The question box shows it, and every tool starts with it.
  const title = chosen[0] && shortOf(chosen[0], who, all, today);
  const short = rate || (/[.!?]$/.test(title) ? title : title + ".");
  const say = [short, why, lead + law, asked.sales ? "" : advice, `Read on ${day(read)}.`]
    .filter(Boolean)
    .join(" ");
  return {
    id: `taxes:${place.id}:${asked.about.join("+")}`,
    say,
    short,
    ...(home?.steps && { steps: { rows: home.steps, rest: home.then } }),
    line: home ? (local ? "" : lead) + inOne(home) : [
      why,
      lead +
        chosen
          .slice(0, found.length ? 1 : 2)
          .map(told)
          .join(" "),
      coming[0]?.text,
    ]
      .filter(Boolean)
      .join(" "),
    advice: asked.sales ? undefined : advice,
    as_of: (found[0] ? found[0].period : over(chosen[0], today) ? chosen[0].until : today).slice(0, 4),
    rules: [...chosen, ...coming].map((r) => ({
      title: shortOf(r, who, all, today),
      text: told(r),
      law: pageOf(r, who) ? undefined : r.location,
      link: pageOf(r, who)?.url ?? r.url,
      by: pageOf(r, who)?.by,
      from: r.date,
      until: r.until || undefined,
      ...(r.date > today && { not_yet: true }),
    })),
    rates: found.map((r) => ({
      id: r.id,
      name: r.name,
      measure_id: r.measure,
      category: r.part,
      part: r.part || undefined,
      period: r.period,
      old: r.old,
      percent: r.value,
      made_of: r.made_of,
      next: r.next && {
        period: r.next.period,
        percent: r.next.value,
        ...(why && { why, notices: noticesOf(place.id, r.next.period).map((n) => n.url) }),
      },
      link: r.url,
    })),
    source: chosen[0]
      ? { publisher: chosen[0].publisher, url: chosen[0].page }
      : { publisher: found[0].publisher, url: found[0].url },
    read_on: read,
    page: `https://civic.sh/${state}/taxes-rules`,
  };
}

/* The same rules as subjects, each with a question of ours and an address, such as /oh/columbus/ask/home-tax-seniors. A
   person's words are read by taxQuestion, so `words` never fits here. */

const never = /(?!)/;
/** The number that matters stands between ** and **. */
const bold = (text: string) =>
  text.replace(/\$\d[\d,.]*\d(?: million)?|\$\d|\d[\d,.]*(?:%| percent\b)/, "**$&**");
const topic = (id: string, about: string[], question: (name: string) => string, next: string[]): Topic => ({
  id,
  record: "taxes",
  words: never,
  law: about,
  next,
  async load(env, b) {
    b.laws = await lawsOf(env, b.place, b.place.stateName || b.place.name);
  },
  tell(b): Said | undefined {
    const sales = id === "sales-tax" && { sales: true as const };
    const law = b.laws && rulesOn(b.laws, { about, ...sales });
    if (!law) return;
    const [rate] = law.rates;
    const [rule] = law.rules;
    // One rate for the whole place is a number to look up. One for each county in it, or a part of one, isn't.
    const one = law.rates.length === 1 && !rate.part && !rate.made_of ? rate : undefined;
    const where = (of: string) => `https://civic.sh/${b.id.split("/")[0]}/${of}`;
    return {
      question: question(b.name),
      say: bold(law.short),
      line: law.line || undefined,
      ...(law.steps && { steps: law.steps }),
      cannot: law.advice,
      as_of: law.as_of,
      covers: rate
        ? "state and local together"
        : rule.by
          ? `the rule of ${rule.by}`
          : `the rule for everybody in ${b.laws!.stateName || b.name}`,
      ...(one && {
        at: one.id,
        f: {
          measure: one.measure_id,
          category: one.category,
          period: one.period,
          period_type: "quarter",
          value: one.percent,
          unit: "percent",
          status: "final",
          through: "",
        },
      }),
      source: rate
        ? { name: b.laws!.sales[0].publisher, url: rate.link, page: where("taxes-sales-rates") }
        : { name: rule.by ?? law.source.publisher, url: rule.link, page: where("taxes-rules") },
      ...(rate && {
        big: percent(rate.percent),
        tells: `in sales tax, state and local together${rate.old ? `, ${monthsOf(rate.period)}` : ""}`,
      }),
    };
  },
});
const plan: Topic = {
  id: "school-tax-plan",
  record: "taxes",
  words: never,
  next: ["property-tax", "school-money", "per-student"],
  async load(env, b) {
    b.plan = await planOf(env, b.id);
  },
  tell(b) {
    const p = b.plan;
    if (!p) return;
    const dollars = (v: number) => "$" + v.toLocaleString("en-US", { maximumFractionDigits: 0 });
    const way = p.change
      ? `**${percent(Math.abs(p.change))}** ${p.change > 0 ? "more" : "less"} than`
      : "**The same** as";
    return {
      question: `How much property tax does ${b.name} plan to raise for ${p.period}?`,
      say: `${way} the year before: ${dollars(p.value)}${p.before ? `, ${p.change < 0 ? "down" : "up"} from ${dollars(p.before)}` : ""}.`,
      line: "That is the budget the district put to its voters.",
      cannot: "Your own bill can change by another amount.",
      as_of: p.period,
      covers: "all the property tax of the school district, as planned",
      big: percent(Math.abs(p.change)),
      tells: `${p.change < 0 ? "less" : "more"} school tax planned for ${p.period}`,
      source: {
        name: p.publisher,
        url: p.url,
        page: `https://civic.sh/${b.id.split("/")[0]}/taxes-schools-planned`,
      },
    };
  },
};
export const planTopic = plan;
export const taxTopics: Topic[] = [
  plan,
  topic("sales-tax", ["sales-tax"], (x) => `What is the sales tax in ${x}?`, ["home-tax-rules", "tax-bill"]),
  topic(
    "home-tax-rules",
    ["value-taxed", "yearly-rise", "own-home"],
    (x) => `What are the rules for taxing a home in ${x}?`,
    ["home-tax-rise", "home-tax-own", "home-tax-seniors", "tax-bill"],
  ),
  topic("home-tax-share", ["value-taxed"], (x) => `How much of a home’s value is taxed in ${x}?`, [
    "home-tax-rise",
    "home-tax-own",
    "tax-bill",
  ]),
  topic("home-tax-rise", ["yearly-rise"], (x) => `How fast can the tax on a home go up in ${x}?`, [
    "home-tax-appeal",
    "home-tax-own",
    "tax-bill",
  ]),
  topic("home-tax-own", ["own-home"], (x) => `Is there a tax break for living in your own home in ${x}?`, [
    "home-tax-seniors",
    "home-tax-veterans",
    "tax-bill",
  ]),
  topic("home-tax-seniors", ["over-65"], (x) => `Do older people get a break on property tax in ${x}?`, [
    "home-tax-own",
    "home-tax-disability",
    "tax-bill",
  ]),
  topic(
    "home-tax-disability",
    ["disability"],
    (x) => `Is there a break on property tax with a disability in ${x}?`,
    ["home-tax-seniors", "home-tax-veterans", "tax-bill"],
  ),
  topic("home-tax-veterans", ["veterans"], (x) => `Do veterans get a break on property tax in ${x}?`, [
    "home-tax-disability",
    "home-tax-own",
    "tax-bill",
  ]),
  topic(
    "home-tax-appeal",
    ["appeal"],
    (x) => `Who decides what a home is worth in ${x}, and how do you appeal?`,
    ["home-tax-share", "home-tax-rise", "tax-bill"],
  ),
  topic("home-tax-state", ["state-part"], (x) => `Does the state take a part of the property tax in ${x}?`, [
    "home-tax-share",
    "tax-bill",
    "property-tax",
  ]),
];
/** The subject that a question is mostly about. */
export const topicFor = ({ about }: Asked): Topic =>
  taxTopics.find((t) => t.law?.join() === about.join()) ?? taxTopics.find((t) => t.law?.join() === about[0])!;
