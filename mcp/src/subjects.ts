/** What can be compared across places, and how to say it. Each one turns published totals into something two places can
    share, such as dollars for each resident, and knows which places it isn't fair to. */
import { schoolCents } from "./cents.ts";
import { runsFew } from "./book.ts";
import { filledIn } from "./unsure.ts";

export type Kind = "state" | "county" | "city" | "town" | "school";
/** measure without "us/", category, period */
export type Series = [measure: string, category: string, period: string];
export type Row = { value: number; status: string; through?: string; unit?: string; period_type?: string };
export type Home = { size: number; state: string };
/** Whose number is read, and of which year, so that a missing one can be called by its name. */
export type Whose = { kind: Kind; people: number; state: string; name: string; year: string; does: string };
type Got<K extends string> = Partial<Record<K, Row>>;

export type Subject = {
  id: string;
  name: string;
  kinds: Kind[];
  asks: RegExp;
  /** The record of a place's own that would say more. */
  record: string;
  /** Newest first. The first one that this place has is used. */
  years: string[];
  series: (year: string) => Record<string, Series>;
  /** The number to compare, or why this place has none that is fair. `beside` is the place that this one is to
      stand beside. Then the rule is the one in engine/facts.py, so that a page and an answer never name two middles. */
  value: (got: Got<string>, place: Whose, beside?: Home) => number | Why | undefined;
  /** "spent $446 on police for each resident". `when` stands before the name: "In 2022, Eugene spent…" */
  did: (value: number, kind: Kind, state?: string) => string;
  /** The middle place in the same words, shorter: "spent $366" */
  short: (value: number) => string;
  when: (year: string) => string;
  /** A bigger number is "more", "higher" or "longer". */
  more: [string, string];
  /** What else belongs in the answer about one place. */
  rest?: (got: Got<string>) => string;
  /** When "more than" needs other words, such as a bigger loss. */
  than?: (mine: number, higher: boolean) => string;
  /** A change over years. An answer says first what happened and then how that compares: "less than most" beside a loss is read
      the wrong way around. `since` is the year it is counted from. */
  change?: { of: "people" | "students"; since: (state: string) => string; digits: number };
  careful?: string | ((kind: Kind) => string | undefined);
  size?: "students";
  /** A change from here on is more likely a new way of counting. */
  strange?: (mine: number, middle: number) => boolean;
  /** The category of the survey's margin of error, in the same unit. */
  margin?: Series[0];
};
/** `few` says how to put the places left out: "that leave policing to somebody else". `value` is a number that exists and
    isn't fair to compare. `beyond` is a number past the end of the scale: nobody knows it, and it still stands above or
    below all the others. */
export type Why = { why: string; few?: string; value?: number; /** It is an estimate of the Census Bureau, and is told with two digits. */ estimate?: true; beyond?: { most: boolean; say: string } };
export const isWhy = (v: unknown): v is Why => typeof v === "object" && v !== null && "why" in v;

/** The District of Columbia and the territories are kept beside the states, and are none. What is counted for them is told of them. */
export const noState = new Set(["dc", "pr", "gu", "vi", "as", "mp"]);
const local: Kind[] = ["city", "town", "county"];
const all: Kind[] = [...local, "state"];
const money = "spending-governments/";
const people = "about-population/population";
const homes = "about-people-and-homes/";
const crime = "results-crime/";
const scores = "results-schools/";

export const dollars = (v: number) =>
  (v < 0 ? "-$" : "$") +
  Math.abs(v).toLocaleString(
    "en-US",
    v > -10 && v < 10 ? { minimumFractionDigits: 2, maximumFractionDigits: 2 } : { maximumFractionDigits: 0 },
  );
const percent = (v: number) => v.toLocaleString("en-US", { maximumFractionDigits: 1 }) + "%";
const number = (v: number, digits = 1) => v.toLocaleString("en-US", { maximumFractionDigits: digits });
const calendar = (year: string) => "In " + year.replace("FY", "");
const year = (period: string) => period.replace("FY", "");
const survey = () => "In a survey from 2020 to 2024";

const guess: Why = {
  why: "The Census Bureau filled in most of this number itself, so it describes places like this one, not this one.",
  few: "whose number the Census Bureau mostly filled in",
  estimate: true,
};
const guessed = (value: number): Why => ({ ...guess, value });
const filled = (share: Row | undefined) => (share?.value ?? 0) > 50;
/** Too few people to stand beside a place of 2,500 or more, where one loan or one truck changes the number. */
const tiny = (people: Row | undefined, beside?: Home) =>
  !!beside && beside.size >= 2500 && (people?.value ?? 0) < 2500;
const half = (m: number, middle: number) => middle > 0 && (m < middle / 4 || m > middle * 4);

/** A line that isn't in the file says nothing about the place. In 2022 the Census Bureau filled in all of Toledo's spending
    and gave no line for its police, who have 671 people. So this is the most anybody can say. */
const hole = (what: string, { name, year }: Whose, total?: Row): Why => ({
  why: `The Census Bureau’s file has no ${what} for ${name} in ${year}, and we don’t know why.${filled(total) ? ` The Bureau filled in most of ${name}’s total itself.` : ""}`,
  few: `with no ${what} in the file`,
});
/** A year that doesn't look like all it spent isn't in the spending. See extract.py in places/us/spending-governments. */
const notWhole = (y: string): Record<string, Series> => ({
  part: [money + "not_whole", "Spent, probably only a part", y],
  off: [money + "not_whole", "Spent, far from what came in", y],
});
const unfit = ({ part, off }: Record<string, Row | undefined>, { name, year }: Whose): Why | undefined =>
  part || off
    ? {
        why: part
          ? `The Census Bureau’s file for ${year} seems to have only part of what ${name} spent, so we don’t compare it.`
          : `In the Census Bureau’s file for ${year}, what goes out for ${name} and what comes in are far apart, so we don’t compare it.`,
        few: "whose file for that year doesn’t look whole",
      }
    : undefined;
/** Dollars for each resident on one kind of service. */
function service(
  id: string,
  category: string,
  name: string,
  asks: RegExp,
  kinds: Kind[],
  careful?: Subject["careful"],
): Subject {
  return {
    id,
    name: name + " spending",
    kinds,
    asks,
    record: "budget",
    years: ["FY2024", "FY2022"],
    series: (y) => ({
      spent: [money + "spending", category, y],
      people: [people, "", year(y)],
      filled: [money + "estimated_share", "Spending", y],
      total: [money + "spending", "", y],
      ...notWhole(y),
    }),
    value: ({ spent, people, filled: share, total, part, off }, whose, beside) => {
      if (!people?.value) return;
      // In most years the Census Bureau asks only some places. One that it didn't ask has no hole.
      if (!spent) return total ? hole(name + " spending", whose, share) : unfit({ part, off }, whose);
      const each = spent.value / people.value;
      // One line can be the place's own number when most of the total isn't.
      if (filled(share) && (beside !== undefined || spent.status === "estimated")) return guessed(each);
      if (tiny(people, beside)) return;
      // So little is a contract, a grant or a mistake. It isn't what the service costs.
      if (each < (whose.kind === "state" ? 1 : id === "police" ? 25 : 5))
        return {
          why: `The Census Bureau’s file ${each > 0 ? `has only ${dollars(each)} for each resident of ${whose.name} on ${name} in ${whose.year}` : `says $0 on ${name} for ${whose.name} in ${whose.year}`}, and we don’t know why it is so low.`,
          few: `with very little ${name} spending in the file`,
        };
      return each;
    },
    did: (v) => `spent ${dollars(v)} on ${name} for each resident`,
    short: (v) => "spent " + dollars(v),
    when: calendar,
    more: ["more", "less"],
    careful,
    strange: half,
  };
}

/** California's change in students starts in another year, so only its own districts stand beside each other. */
export const recounted = (state: string) => state === "ca";

/** A school that mostly teaches students of other districts, who are counted there. A number for each student says little about it, here and in the explorer. */
export const sharesStudents = (does: string) => does === "Special Or Vocational Education";

/** Services that one city runs and the next one leaves to somebody else. With them, totals can't be compared. */
export const extras: Record<string, string> = {
  Schools: "schools",
  "Electricity and gas": "electricity or gas",
  "Health and hospitals": "hospitals and health care",
  Transit: "transit",
  Colleges: "a college",
};

/** A share or a middle value that the Census Bureau's survey of homes prints as it is. */
function home(
  measure: string,
  name: string,
  asks: RegExp,
  did: (v: number) => string,
  short: (v: number) => string,
  more: [string, string],
  margin: string,
): Subject {
  return {
    id: measure.replaceAll("_", "-"),
    name,
    kinds: all,
    asks,
    record: "about",
    years: ["2024"],
    series: () => ({ value: [homes + measure, "", "2024"] }),
    value: ({ value }) => value?.value,
    did,
    short,
    when: survey,
    more,
    margin,
  };
}

function score(id: string, name: string, asks: RegExp): Subject {
  return {
    id,
    name: name + " scores",
    kinds: ["state"],
    asks,
    record: "results",
    years: ["2024"],
    series: () => ({ value: [scores + id, "", "2024"], margin: [scores + id + "_margin", "", "2024"] }),
    value: ({ value }) => value?.value,
    did: (v) => `scored ${number(v, 0)} in ${name} on the national test`,
    short: (v) => "scored " + number(v, 0),
    when: calendar,
    more: ["higher", "lower"],
    margin: scores + id + "_margin",
    careful: "A gap of two or three points can be chance.",
  };
}

const offense = (what: "violent" | "property", asks: RegExp): Subject => ({
  id: what + "-crime",
  name: what + " crime",
  kinds: ["city", "town", "state"],
  asks,
  record: "results",
  years: ["2025", "2024"],
  series: (y) => ({
    police: [crime + "police_" + what, "", y],
    state: [crime + "estimated_" + what, "", y],
    counted: [crime + "crime_population", "", y],
    people: [people, "", y],
  }),
  value: ({ police, state, counted, people }, { kind, name, year }) => {
    if (kind === "state") return state && counted ? (state.value / counted.value) * 1000 : undefined;
    if (!police)
      return {
        why: `The FBI’s file has no full year from the police of ${name} for ${year}, and we don’t know why.`,
        few: "with no full year in the FBI’s file",
      };
    if (police.status === "others")
      return {
        why: `The police of ${name} serve a different area than ${name} itself, so we don’t divide what they count by its residents.`,
        few: "whose police serve a different area",
      };
    return people?.value ? (police.value / people.value) * 1000 : undefined;
  },
  did: (v) => `had ${number(v)} ${what} crimes reported for every 1,000 people`,
  short: (v) => "had " + number(v),
  when: calendar,
  more: ["more", "fewer"],
  careful:
    "These are crimes people reported and police wrote down. The FBI warns against ranking places by them, because visitors, workers from out of town and how people report all change the number.",
});

/** The first one that fits a question is used, so a narrow one stands before a wide one. */
export const subjects: Subject[] = [
  service(
    "police",
    "Police",
    "police",
    /\b(?:police|policing|cops?|sheriffs?|law enforcement|public safety)\b/,
    all,
  ),
  service("fire", "Fire", "fire protection", /\bfire(?:fight\w*| department| protection| service)?\b/, all),
  service(
    "jails",
    "Jails and courts",
    "jails and courts",
    /\b(?:jails?|prisons?|courts?|corrections)\b/,
    all,
  ),
  service("roads", "Roads", "roads", /\b(?:roads?|streets?|highways?|potholes?)\b/, all),
  service("parks", "Parks and recreation", "parks and recreation", /\b(?:parks?|recreation)\b/, all),
  service("libraries", "Libraries", "libraries", /\blibrar\w*\b/, all),
  service(
    "water",
    "Water and sewer",
    "water and sewers",
    /\b(?:water|sewers?|sewage)\b.*\b(?:spen\w*|cost\w*|budget)\b|\b(?:spen\w*|cost\w*|budget)\b.*\b(?:water|sewers?)\b/,
    local,
  ),
  service(
    "housing",
    "Housing",
    "housing",
    /\bhousing\b.*\b(?:spen\w*|budget|program\w*)\b|\b(?:spen\w*|budget)\b.*\bhousing\b/,
    all,
  ),
  service(
    "health",
    "Health and hospitals",
    "health and hospitals",
    /\b(?:hospitals?|public health|health (?:care |department )?spending)\b/,
    ["county", "state"],
  ),
  {
    id: "debt",
    name: "debt",
    kinds: all,
    asks: /\b(?:debts?|owes?|owed|owing|borrow\w*|bonds?)\b/,
    record: "audits",
    years: ["FY2024", "FY2022"],
    series: (y) => ({
      owed: [money + "debt", "", y],
      income: [money + "revenue", "", y],
      filled: [money + "estimated_share", "Debt", y],
      guessed: [money + "estimated_share", "Money in", y],
      people: [people, "", year(y)],
    }),
    value: ({ owed, income, filled: a, guessed: b, people }, whose, beside) => {
      if (tiny(people, beside)) return;
      if (!income) return owed ? hole("income", whose, b) : undefined;
      if (income.value < 1e6)
        return {
          why: "It takes in less than a million dollars a year, and one loan changes the picture.",
          few: "that take in very little",
        };
      // Some places that owe money leave the line out.
      if (!owed || owed.value <= 0) return hole("debt", whose, a);
      if (filled(a) || filled(b)) return guessed((12 * owed.value) / income.value);
      return (12 * owed.value) / income.value;
    },
    did: (v) =>
      `owed ${number(v, 0) === "0" ? "less than one month" : number(v, 0) + (Math.round(v) === 1 ? " month" : " months")} of its income`,
    short: (v) => `owed ${number(v, 0)} months`,
    when: calendar,
    more: ["more", "less"],
    strange: half,
  },
  {
    id: "property-tax",
    name: "property tax",
    kinds: local,
    // What a homeowner pays is another number. Nobody's bill is the county's total divided by its people.
    asks: /^(?!.*\b(?:bills?|homeowners?|house|my home|homes)\b).*(?:\bproperty tax\w*|\blev(?:y|ies)\b)/,
    record: "taxes",
    years: ["FY2024", "FY2022"],
    series: (y) => ({
      tax: [money + "revenue", "Property tax", y],
      people: [people, "", year(y)],
      filled: [money + "estimated_share", "Money in", y],
      total: [money + "revenue", "", y],
    }),
    value: ({ tax, people, filled: share, total }, whose) => {
      if (!people?.value || (!tax && !total)) return;
      if (filled(share) && tax?.status === "estimated") return guessed(tax.value / people.value);
      return tax?.value ? tax.value / people.value : hole("property tax", whose, share);
    },
    did: (v) => `collected ${dollars(v)} in property tax for each resident`,
    short: (v) => "collected " + dollars(v),
    when: calendar,
    more: ["more", "less"],
    careful:
      "This is what it collected for itself, not anybody's bill. Schools and others collect their own, and shops, offices and factories pay a share.",
    strange: half,
  },
  {
    id: "taxes",
    name: "taxes",
    kinds: ["state"],
    asks: /\btax(?:es|ed)?\b/,
    record: "taxes",
    years: ["FY2024", "FY2022"],
    series: (y) => ({
      property: [money + "revenue", "Property tax", y],
      sales: [money + "revenue", "Sales tax", y],
      income: [money + "revenue", "Income tax", y],
      people: [people, "", year(y)],
    }),
    value: ({ property, sales, income, people }) =>
      people?.value
        ? ((property?.value ?? 0) + (sales?.value ?? 0) + (income?.value ?? 0)) / people.value
        : undefined,
    did: (v, _, state = "") =>
      `${noState.has(state) ? "" : "state government "}collected ${dollars(v)} in property, sales and income tax for each resident`,
    short: (v) => "collected " + dollars(v),
    when: calendar,
    more: ["more", "less"],
    careful:
      "This is only what the state itself collects. Where the state takes less, cities, counties and schools often take more.",
  },
  {
    id: "per-student",
    name: "spending for each student",
    kinds: ["school", "city", "town", "county", "state"],
    asks: /^(?!.*\bwhere\b.*\bcomes?\b).*(?:\b(?:per|each|every|a) (?:student|pupil|kid|child)\b|\bschools?\b.*\b(?:spen\w*|cost\w*|budget|money|fund\w*)\b|\b(?:spen\w*|fund\w*)\b.*\bschools?\b)/,
    record: "budget",
    years: ["2023-24"],
    series: (y) => ({ each: ["spending-schools/current", "", y], students: ["services-schools/students", "", "2025-26"] }),
    value: ({ each, students }, { kind, people, name, does }, beside) =>
      runsFew(kind, students?.value, people)
        ? {
            why: `${name} runs only a few schools itself, and school districts run most of the others. So this number isn’t about the schools in the county.`,
            few: "that run only a few schools themselves",
          }
        : beside && beside.size >= 300 && people < 300
        ? undefined
        : each && sharesStudents(does)
          ? {
              why: "It mostly teaches students of other districts, who are counted there. So a number for each student says little here.",
              few: "that mostly teach students of other districts",
            }
          : each && filledIn({ measure: "spending-schools/current", ...each })
            ? guessed(each.value)
            : each?.value,
    did: (v) => `spent ${dollars(v)} on each student`,
    short: (v) => "spent " + dollars(v),
    when: (y) => "In " + y,
    more: ["more", "less"],
    careful:
      "This is day-to-day spending. Buildings and debt are left out. Pay and living costs differ from one region to the next. The Census Bureau fills in part of some districts’ numbers itself.",
    size: "students",
    strange: half,
  },
  {
    id: "students",
    name: "change in students",
    kinds: ["school"],
    asks: /\benrollment\b|\bhow many (?:students|kids|pupils)\b(?! (?:per|for|to|does|do each|each))|\b(?:los\w+|lost|fewer|gain\w*|more) (?:students|kids|pupils)\b|\b(?:grow\w*|shrink\w*)\b/,
    record: "budget",
    years: ["2025-26"],
    series: () => ({
      now: ["services-schools/students", "", "2025-26"],
      ten: ["services-schools/students", "", "2015-16"],
      five: ["services-schools/students", "", "2020-21"],
    }),
    // California counted many charter schools with their districts in 2015 and apart from them by 2020.
    value: ({ now, ten, five }, { state }, beside) => {
      if (beside && recounted(beside.state) !== recounted(state)) return;
      const then = recounted(state) ? five : ten;
      if (!now || !then || then.value < 300)
        return {
          why: "It has too few students, or no count from both years.",
          few: "with too few students, or no count from both years",
        };
      return 100 * (now.value / then.value - 1);
    },
    did: (v, _, state) =>
      `had ${number(Math.abs(v), 0)}% ${v < 0 ? "fewer" : "more"} students than ${recounted(state ?? "") ? "five" : "ten"} years before`,
    short: (v) => `had ${number(Math.abs(v), 0)}% ${v < 0 ? "fewer" : "more"}`,
    when: () => "In fall 2025",
    more: ["more", "less"],
    than: (v, higher) =>
      higher ? (v >= 0 ? "a bigger gain" : "a smaller loss") : v < 0 ? "a bigger loss" : "a smaller gain",
    change: { of: "students", since: (state) => (recounted(state) ? "2020" : "2015"), digits: 0 },
    rest: ({ now }) => (now ? `That is ${number(now.value, 0)} students.` : ""),
    size: "students",
    strange: (mine) => Math.abs(mine) > 50,
  },
  {
    id: "class-size",
    name: "students for each teacher",
    kinds: ["school"],
    asks: /\bteachers?\b|\bclass(?:es|room)? sizes?\b/,
    record: "services",
    years: ["2025-26"],
    series: (y) => ({ each: ["services-schools/students_per_teacher", "", y] }),
    value: ({ each }) => (each && each.value > 0 && each.value < 60 ? each.value : undefined),
    did: (v) => `had ${number(v)} students for each teacher`,
    short: (v) => "had " + number(v),
    when: () => "In fall 2025",
    more: ["more", "fewer"],
    careful:
      "This isn't the size of a class. Some teachers work with small groups or have no class of their own.",
    size: "students",
  },
  {
    id: "state-share",
    name: "the state's share of school money",
    kinds: ["school"],
    asks: /\b(?:state (?:aid|money|funding|share)|where\b.*\bmoney\b.*\bcomes?\b|federal (?:money|funding|aid)|local (?:taxes|share))\b/,
    record: "budget",
    years: ["2023-24"],
    series: (y) => ({
      state: ["spending-schools/state", "", y],
      local: ["spending-schools/local", "", y],
      federal: ["spending-schools/federal", "", y],
    }),
    value: ({ state, local, federal }) => {
      if (!state || !local || !federal || state.value + local.value + federal.value <= 0) return;
      const share = (100 * state.value) / (state.value + local.value + federal.value);
      return [state, local, federal].some((f) => filledIn({ measure: "spending-schools/", ...f }))
        ? guessed(share)
        : share;
    },
    rest: ({ state, local, federal }) => {
      if (!state || !local || !federal || state.value + local.value + federal.value <= 0) return "";
      const part = schoolCents({ state: state.value, local: local.value, federal: federal.value });
      const little = federal.value > 0 && !part.federal;
      return `The rest: ${part.local}% from local taxes and fees, and ${little ? "less than 1" : part.federal}% from the federal government.`;
    },
    did: (v) => `got ${number(v, 0)}% of its money from the state`,
    short: (v) => `got ${number(v, 0)}%`,
    when: (y) => "In " + y,
    more: ["more", "less"],
    size: "students",
  },
  score(
    "reading4",
    "fourth-grade reading",
    /\b(?:reading|test(?:s|ed)?|scores?|naep|learn\w*|doing in school)\b/,
  ),
  score("math8", "eighth-grade math", /\bmath\b/),
  {
    id: "graduation",
    name: "graduation",
    kinds: ["state"],
    asks: /\bgraduat\w*/,
    record: "results",
    years: ["2021-22"],
    series: (y) => ({ value: [scores + "graduation", "", y] }),
    value: ({ value }) => value?.value,
    did: (v) => `had ${percent(v)} of its students graduate in four years`,
    short: (v) => "had " + percent(v),
    when: () => "In the class of 2022",
    more: ["a higher share", "a lower share"],
    careful: "Each state sets its own rules for a diploma.",
  },
  {
    id: "turnout",
    name: "turnout",
    kinds: ["state", "county", "city"],
    asks: /\bturnout\b|\bvoted\b|\bvoters?\b/,
    record: "elections",
    years: ["2024"],
    series: (y) => ({ value: ["elections-run/turnout", "", y] }),
    value: ({ value }) => value?.value,
    did: (v) => `had ${percent(v)} of its adult citizens vote`,
    short: (v) => "had " + percent(v),
    when: () => "In November 2024",
    more: ["a higher share", "a lower share"],
  },
  offense("property", /\b(?:property crimes?|thefts?|burglar\w*|stolen|car thefts?)\b/),
  offense("violent", /\b(?:crimes?|violen\w*|safe(?:r|st|ty)?|dangerous|murders?|homicides?|assaults?)\b/),
  {
    id: "unemployment",
    name: "unemployment",
    kinds: ["state", "county", "city", "town"],
    asks: /\b(?:unemploy\w*|jobless\w*|out of work)\b/,
    record: "about",
    years: ["2025", "2024"],
    series: (y) => ({ value: ["about-jobs/unemployment_rate", "", y] }),
    value: ({ value }) => value?.value,
    did: (v) => `had ${percent(v)} unemployment`,
    short: (v) => "had " + percent(v),
    when: calendar,
    more: ["higher", "lower"],
  },
  home(
    "median_rent",
    "rent",
    /\brents?\b|\brenters?\b/,
    (v) => `had a middle rent of ${dollars(v)} a month`,
    (v) => "had " + dollars(v),
    ["higher", "lower"],
    "margin_usd|Median monthly rent with utilities",
  ),
  {
    ...home(
      "property_tax",
      "homeowners' property tax bills",
      /\b(?:property|real estate|home) tax\w*\b.*\b(?:bills?|homeowners?|houses?|homes?)\b|\b(?:bills?|homeowners?|houses?|homes?)\b.*\b(?:property|real estate) tax\w*\b|\btax bills?\b/,
      (v) => `had a middle property tax bill of ${dollars(v)} a year`,
      (v) => "had " + dollars(v),
      ["higher", "lower"],
      "margin_usd|Typical yearly property tax bill",
    ),
    id: "tax-bill",
    series: () => ({
      value: [homes + "property_tax", "", "2024"],
      over: [homes + "property_tax_limit", "At least", "2024"],
      under: [homes + "property_tax_limit", "Less than", "2024"],
    }),
    value: ({ value, over, under }) =>
      value?.value ??
      (over
        ? {
            why: "The Census Bureau says only that the middle bill here is $10,000 or more.",
            few: "whose middle bill is $10,000 or more",
            beyond: { most: true, say: "$10,000 or more" },
          }
        : under
          ? {
              why: "The survey says only that the middle bill is less than $200.",
              few: "whose middle bill is less than $200",
              beyond: { most: false, say: "less than $200" },
            }
          : undefined),
  },
  home(
    "home_value",
    "home values",
    /\b(?:home|house|housing) (?:values?|prices?|costs?)\b|\bcost of (?:a )?(?:home|house)\b/,
    (v) => `had a middle home value of ${dollars(v)}`,
    (v) => "had " + dollars(v),
    ["higher", "lower"],
    "margin_usd|Median value of owner-occupied homes",
  ),
  home(
    "median_income",
    "household income",
    /\b(?:incomes?|earn\w*|rich\w*|wealth\w*|poor(?:er|est)?|paid|salar\w*)\b/,
    (v) => `had a middle household income of ${dollars(v)} a year`,
    (v) => "had " + dollars(v),
    ["higher", "lower"],
    "margin_usd|Median household income",
  ),
  home(
    "poverty",
    "poverty",
    /\bpoverty\b/,
    (v) => `had ${percent(v)} of people below the poverty line`,
    (v) => "had " + percent(v),
    ["a higher share", "a lower share"],
    "margin_percent|People below the poverty line",
  ),
  home(
    "uninsured",
    "people without health insurance",
    /\b(?:uninsured|health insurance)\b/,
    (v) => `had ${percent(v)} of people without health insurance`,
    (v) => "had " + percent(v),
    ["a higher share", "a lower share"],
    "margin_percent|People without health insurance",
  ),
  home(
    "homeownership",
    "homeownership",
    /\bhome ?owners?(?:hip)?\b|\bown their homes?\b/,
    (v) => `had ${percent(v)} of households that own their home`,
    (v) => "had " + percent(v),
    ["a higher share", "a lower share"],
    "margin_percent|Households that own their home",
  ),
  home(
    "bachelors",
    "college degrees",
    /\b(?:college|bachelor'?s|degrees?|educated)\b/,
    (v) => `had ${percent(v)} of adults with a bachelor's degree`,
    (v) => "had " + percent(v),
    ["a higher share", "a lower share"],
    "margin_percent|Adults 25 and older with a bachelor's degree or higher",
  ),
  home(
    "broadband",
    "homes with broadband",
    /\b(?:broadband|internet)\b/,
    (v) => `had ${percent(v)} of homes with broadband`,
    (v) => "had " + percent(v),
    ["a higher share", "a lower share"],
    "margin_percent|Households with a broadband subscription",
  ),
  home(
    "commute",
    "the trip to work",
    /\bcommut\w*|\btrip to work\b/,
    (v) => `had an average trip to work of ${number(v, 0)} minutes`,
    (v) => `had ${number(v, 0)} minutes`,
    ["longer", "shorter"],
    "margin_minutes|Average one-way trip to work",
  ),
  {
    id: "growth",
    name: "growth",
    kinds: all,
    asks: /\b(?:grow\w*|grew|shr[iau]nk\w*|population|losing people|gain\w* people|people mov\w*)\b/,
    record: "budget",
    years: ["2025"],
    series: () => ({
      now: [people, "", "2025"],
      then: [people, "", "2020"],
      ...Object.fromEntries(
        ["2021", "2022", "2023", "2024"].map((y) => ["in" + y, [people, "", y] as Series]),
      ),
    }),
    rest: ({ now }) => (now ? `That is ${number(now.value, 0)} people.` : ""),
    value: ({ now, then, ...between }) => {
      if (!now || !then) return;
      if (then.value < 1000)
        return {
          why: "It has fewer than 1,000 people, where one family changes the number.",
          few: "with fewer than 1,000 people",
        };
      const change = 100 * (now.value / then.value - 1);
      // A big change in one year is often a border, a corrected count, a dorm or a prison, and not people who came or left.
      // In 2020 students were away, and some towns look half empty that July. The rule of `jumped` and `lived` in engine/facts.py.
      const each = ["2021", "2022", "2023", "2024"].flatMap((y) => between["in" + y]?.value || []);
      const steps = [...each, now.value].slice(1).map((v, i) => Math.abs(v / each[i] - 1));
      const most = Math.max(0, ...steps);
      const whole = each.length ? Math.abs(now.value / each[0] - 1) : 0;
      const first = between.in2021?.value;
      if (
        most > 0.1 ||
        (most > 0.05 && most > 0.7 * whole) ||
        (first && Math.abs(first / then.value - 1) > 0.05)
      )
        return {
          why: "The count changed a lot in a single year, as can happen when a border moves or a count is corrected. So we don’t set it beside others.",
          few: "whose count changed a lot in a single year",
          value: change,
        };
      return change;
    },
    did: (v) =>
      Math.abs(v) < 0.05
        ? "had as many people as in 2020"
        : `had ${number(Math.abs(v))}% ${v < 0 ? "fewer" : "more"} people than in 2020`,
    short: (v) =>
      Math.abs(v) < 0.05 ? "stayed the same" : `${v < 0 ? "shrank" : "grew"} ${number(Math.abs(v))}%`,
    when: () => "In July 2025",
    more: ["more", "less"],
    than: (v, higher) =>
      higher ? (v >= 0 ? "a bigger gain" : "a smaller loss") : v < 0 ? "a bigger loss" : "a smaller gain",
    change: { of: "people", since: () => "2020", digits: 1 },
    strange: (mine) => Math.abs(mine) > 25,
  },
  {
    id: "staff",
    name: "staff",
    kinds: ["city", "town", "county", "state"],
    asks: /\b(?:staff|employees|workers|workforce)\b/,
    record: "spending",
    years: ["2022-03"],
    series: (y) => ({
      jobs: ["services-government-jobs/fte", "", y],
      people: [people, "", "2022"],
    }),
    value: ({ jobs, people }) =>
      jobs && people?.value && filledIn({ measure: "services-government-jobs/fte", ...jobs })
        ? guessed((1000 * jobs.value) / people.value)
        : jobs?.value && people?.value
          ? (1000 * jobs.value) / people.value
          : undefined,
    did: (v) => `had ${number(v)} full-time jobs for every 1,000 residents`,
    short: (v) => "had " + number(v),
    when: () => "In March 2022",
    more: ["more", "fewer"],
    careful: "A place that runs its own schools or power company has their staff in this number.",
    strange: half,
  },
  {
    id: "spending",
    name: "spending",
    kinds: all,
    asks: /\b(?:spen[dt]\w*|budgets?|costs?|expens\w*|money|big government)\b/,
    record: "budget",
    years: ["FY2024", "FY2022"],
    series: (y) => ({
      total: [money + "spending", "", y],
      people: [people, "", year(y)],
      filled: [money + "estimated_share", "Spending", y],
      ...Object.fromEntries(Object.keys(extras).map((c) => [c, [money + "spending", c, y] as Series])),
      ...notWhole(y),
    }),
    value: (got, whose, beside) => {
      const { kind } = whose;
      if (!got.total) return unfit(got, whose);
      if (!got.people?.value || tiny(got.people, beside)) return;
      const apart =
        kind === "state" ? 0 : Object.keys(extras).reduce((sum, c) => sum + (got[c]?.value ?? 0), 0);
      const each = (got.total.value - apart) / got.people.value;
      if (filled(got.filled)) return guessed(each);
      return each > 0 ? each : undefined;
    },
    did: (v, kind, state = "") => `${kind === "state" && !noState.has(state) ? "state government " : ""}spent ${dollars(v)} for each resident`,
    short: (v) => "spent " + dollars(v),
    when: calendar,
    more: ["more", "less"],
    careful: (kind) =>
      kind === "state"
        ? "In some states the state pays for what counties and cities pay for elsewhere."
        : "Schools, power companies, hospitals, transit and colleges are left out for everybody, because some places run them and others don't.",
    strange: half,
  },
];

/** What to show when somebody only asks how a place compares. */
export const overview: Record<Kind, string[]> = {
  city: ["spending", "police", "tax-bill", "growth", "median-rent"],
  town: ["spending", "roads", "tax-bill", "growth", "median-income"],
  county: ["spending", "police", "tax-bill", "growth", "median-income"],
  school: ["per-student", "class-size", "students", "state-share"],
  state: ["spending", "taxes", "per-student", "reading4", "math8", "violent-crime", "median-income"],
};

export const schooling = (question: string) =>
  /\b(?:schools?|students?|pupils?|teachers?|enrollment)\b/i.test(question);

/** The subjects a question is about, for this kind of place. */
export function subjectsFor(question: string, kind: Kind): Subject[] {
  const said = question.toLowerCase().replaceAll("’", "'");
  const fits = subjects.filter((s) => s.kinds.includes(kind) && s.asks.test(said));
  // "How do our schools compare?" names no number, so it gets the ones a state has.
  if (!fits.length && kind === "state" && /\b(?:schools?|education|students?|kids)\b/.test(said))
    return ["per-student", "reading4", "math8", "graduation"].map((id) => subjects.find((s) => s.id === id)!);
  // "Police spending" is about police. The wide ones are for when nothing narrower fits.
  const wide = new Set(["spending", "growth", "taxes"]);
  const narrow = fits.filter((s) => !wide.has(s.id));
  return (narrow.length ? narrow : fits).slice(0, 3);
}
