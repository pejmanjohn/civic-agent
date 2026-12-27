import { CUT_FEW, cutWhy, cutYear } from "./months.ts";
import { sameBorders } from "./borders.ts";
import { runsFew, theFew } from "./book.ts";
import type { Databases } from "./data.ts";
import { UserError } from "./errors.ts";
import { locate, normalize } from "./lookup.ts";
import { parishOf, servesOthers, whyNot } from "./parish.ts";
import { pages } from "./routes.ts";
import { noun as ownNoun } from "../../site/src/country/words.ts";
import {
  extras,
  isWhy,
  overview,
  recounted,
  subjects,
  schooling,
  subjectsFor,
  type Home,
  type Kind,
  type Row,
  type Series,
  type Subject,
  type Why,
} from "./subjects.ts";
import { spoken, systemOf } from "./systems.ts";
import { unsure } from "./unsure.ts";
import { twoDigits } from "../../site/src/country/checked.ts";

export type One = {
  pk: number;
  id: string;
  name: string;
  kind: Kind;
  state: string;
  stateName: string | null;
  /** Residents, or students for a school district. */
  size: number;
  lat: number | null;
  lon: number | null;
  /** What its state calls it, such as "Village". */
  function?: string;
  /** A city, town or county that runs the schools itself, beside every school system with as many students. */
  system?: boolean;
  /** The name the school system has inside its county, as in "Wake County Schools". Most have none of their own. */
  schools?: string;
  /** The city somebody asked about, when the county runs its schools. */
  city?: string;
  /** A county that runs only a few schools itself. They stand beside nobody's. */
  few?: true;
  /** Of a county in a list of school systems, everybody who lives there. */
  people?: number;
};
type Values = Map<number, Record<string, Row>>;

const kinds = new Set<string>(["state", "county", "city", "town", "school"]);
const territories = "'dc','pr','gu','vi','as','mp'";
const students: Series = ["services-schools/students", "", "2025-26"];
// Where a town is called a town. Elsewhere it is a township. The same list as TOWNS in engine/facts.py.
const towns = new Set(["ct", "ma", "me", "nh", "ny", "ri", "vt", "wi"]);
const plural: Record<Kind, string> = {
  state: "states",
  county: "counties",
  city: "cities",
  town: "towns",
  school: "school districts",
};
const called = (p: { kind: Kind; system?: boolean }, state: string) =>
  p.system
    ? "school systems"
    : p.kind === "town" && !towns.has(state)
      ? state
        ? "townships"
        : "towns and townships"
      : plural[p.kind];
/** Who it stands beside. The Census Bureau's cities are also villages and boroughs, and a village stands beside places. */
const like = (p: One, state: string) =>
  p.kind === "city" && !p.system && ownNoun(p, p.function) !== "city" ? "places" : called(p, state);
const noun: Record<Kind, string> = {
  state: "state",
  county: "county",
  city: "city",
  town: "town",
  school: "school district",
};
const count = (n: number) => n.toLocaleString("en-US");
/** Hardly anybody in a state has a number that somebody counted, so it has no list. */
export class OnlyEstimates extends UserError {}
const mostlyEstimated = (s: Subject, stateName?: string | null) =>
  `The Census Bureau filled in most of the numbers for ${s.name}${stateName ? " in " + stateName : ""} itself, so we don’t rank them.`;
export const titled = (p: One) => (p.kind === "state" || !p.stateName ? p.name : p.name + ", " + p.stateName);

/** Every number the subjects need, for the places a query chooses. `chosen` is SQL that gives `pk`. */
async function load(
  db: D1Database,
  wanted: Map<string, Series>,
  chosen: string,
  args: unknown[],
): Promise<Values> {
  if (!wanted.size) return new Map();
  const list = [...wanted].map(([key, [measure, category, period]]) => ({
    key,
    measure: "us/" + measure,
    category,
    period,
  }));
  const { results } = await db
    .prepare(
      `WITH chosen AS MATERIALIZED (${chosen}), want AS MATERIALIZED (
        SELECT json_extract(w.value,'$.key') key,m.pk measure,c.pk category,d.pk period,c.category name,d.period year,m.unit,d.period_type kind FROM json_each(?) w
        JOIN measures m ON m.id=json_extract(w.value,'$.measure') JOIN categories c ON c.category=json_extract(w.value,'$.category')
        JOIN periods d ON d.period=json_extract(w.value,'$.period'))
      SELECT chosen.pk,json_group_object(want.key,json_array(o.value,CASE WHEN EXISTS (SELECT 1 FROM notes n WHERE n.place=o.place AND n.measure=o.measure
        AND n.category IN ('',want.name) AND n.period=want.year AND n.kind='likely_error') THEN 'likely_error'
        WHEN EXISTS (SELECT 1 FROM notes n WHERE n.place=o.place AND n.measure=o.measure AND n.category=want.name AND n.period=want.year AND n.kind='contradicts') THEN 'contradicts'
        WHEN want.key LIKE 'spending-governments/%' AND EXISTS (SELECT 1 FROM notes n WHERE n.place=o.place AND n.measure=(SELECT pk FROM measures
          WHERE id='us/spending-governments/spending') AND n.category='' AND n.period=want.year AND n.kind='jumps') THEN 'jumps'
        WHEN want.measure=(SELECT pk FROM measures WHERE id='us/${folk}')
        AND NOT ${sameBorders("o.place", "want.year")} THEN 'restated'
        WHEN want.key LIKE 'results-crime/police_%' AND EXISTS (SELECT 1 FROM notes n WHERE n.place=o.place AND n.measure=o.measure AND n.category='' AND n.period=want.year
        AND n.kind='context' AND ${servesOthers("n.note")}) THEN 'others' ELSE e.status END,e.through,want.unit,want.kind)) got FROM chosen CROSS JOIN want
      CROSS JOIN observations o ON o.place=chosen.pk AND o.measure=want.measure AND o.category=want.category AND o.period=want.period
      JOIN editions e ON e.pk=o.edition GROUP BY chosen.pk`,
    )
    .bind(...args, JSON.stringify(list))
    .all<{ pk: number; got: string }>();
  return new Map(
    results.map(({ pk, got }) => [
      pk,
      Object.fromEntries(
        Object.entries(JSON.parse(got) as Record<string, [number, string, string, string, string]>).map(
          ([k, [value, status, through, unit, period_type]]) => [
            k,
            { value, status, through, unit, period_type },
          ],
        ),
      ),
    ]),
  );
}

/** The numbers of a county's schools that are kept under the system's own name. */
async function loadSystems(db: D1Database, wanted: Map<string, Series>, places: One[]): Promise<Values> {
  const list = [...wanted].flatMap(([key, [measure, category, period]]) =>
    measure.includes("-schools/") && !category ? [{ key, measure: "us/" + measure, period }] : [],
  );
  const mine = places.flatMap((p) => (p.schools ? [[p.pk, p.schools]] : []));
  if (!list.length || !mine.length) return new Map();
  const { results } = await db
    .prepare(
      `WITH mine AS MATERIALIZED (SELECT json_extract(value,'$[0]') pk,json_extract(value,'$[1]') name FROM json_each(?)),
      want AS MATERIALIZED (SELECT json_extract(w.value,'$.key') key,m.pk measure,d.pk period FROM json_each(?) w
        JOIN measures m ON m.id=json_extract(w.value,'$.measure') JOIN periods d ON d.period=json_extract(w.value,'$.period'))
      SELECT mine.pk,want.key,o.value,e.status FROM mine JOIN categories c ON c.category=mine.name CROSS JOIN want
      CROSS JOIN observations o ON o.place=mine.pk AND o.measure=want.measure AND o.category=c.pk AND o.period=want.period
      JOIN editions e ON e.pk=o.edition`,
    )
    .bind(JSON.stringify(mine), JSON.stringify(list))
    .all<{ pk: number; key: string; value: number; status: string }>();
  const values: Values = new Map();
  for (const { pk, key, value, status } of results)
    values.set(pk, { ...values.get(pk), [key]: { value, status } });
  return values;
}
/** Every number for some places, their schools' too, whichever name those are kept under. */
async function loadAll(db: D1Database, wanted: Map<string, Series>, places: One[]): Promise<Values> {
  const [all, schools] = await Promise.all([
    load(db, wanted, inList, [pks(places)]),
    loadSystems(db, wanted, places),
  ]);
  for (const [pk, mine] of schools) all.set(pk, { ...all.get(pk), ...mine });
  return all;
}

const slot = (s: Series) => s.join("|");
const folk = "about-population/population";
const before = ([measure, category, period]: Series): Series => [measure, category, String(+period - 1)];
/** The series of several subjects, each named once. */
function series(list: Subject[], years = (s: Subject) => s.years) {
  const wanted = new Map<string, Series>();
  for (const s of list) {
    for (const y of years(s))
      for (const one of Object.values(s.series(y))) {
        wanted.set(slot(one), one);
        // A year that ended in December 2021 is part of the Census Bureau's 2022, and has the people of 2021.
        if (one[0] === folk && y.startsWith("FY")) wanted.set(slot(before(one)), before(one));
      }
    if (s.margin?.includes("|")) {
      const [measure, category] = s.margin.split("|");
      wanted.set("margin|" + s.id, ["about-people-and-homes/" + measure, category, "2024"]);
    }
  }
  return wanted;
}
/** One place's number for one subject in one year, or why it has none. */
const doubted: Why = {
  why: "The number its source printed is probably a mistake. The note beside it says why.",
  few: "whose number is probably a mistake",
};
/** Two official numbers that can't both be right, from registry/pairs.json. */
const contradicted: Why = {
  why: "The Census Bureau’s two counts contradict each other here: a year of pay for the people who do this comes to more than the spending. We don’t know which is off, so we don’t compare it.",
  few: "where the Census Bureau’s two counts contradict each other",
};
/** See `jumps` in engine/facts.py. */
const jumps: Why = {
  why: "The Census Bureau’s file for that year and the one before it don’t fit together here, so we don’t compare it.",
  few: "whose file for that year doesn’t fit the one before it",
};
const unfitDebt: Why = {
  why: "The interest it paid doesn’t fit the count of its debt. We don’t know which of the two is off, so we don’t compare it.",
  few: "whose debt doesn’t fit the interest they paid",
};
const redrawn: Why = {
  why: "Its borders have changed since then. The Census Bureau counts residents inside today’s borders, so the money of that year can’t be divided by them.",
  few: "whose borders have changed since then",
};
function valueOf(s: Subject, year: string, got: Record<string, Row> | undefined, place: One, beside?: Home) {
  const off = unsure(s.id, place.kind);
  if (off) return { why: off, few: "whose number is too often wrong" };
  if (!got) return;
  const mine = Object.fromEntries(Object.entries(s.series(year)).map(([k, one]) => [k, got[slot(one)]]));
  const cut = Object.entries(s.series(year)).map(([k, [measure, , period]]) => cutYear(place.id, measure, period, mine[k]?.value)).find((x) => x);
  if (cut) return { why: cutWhy(cut, place.name), few: CUT_FEW };
  if (Object.values(mine).some((row) => row?.status === "likely_error")) return doubted;
  if (Object.values(mine).some((row) => row?.status === "jumps")) return jumps;
  // The total beside one purpose only says if that purpose has a hole, so it doesn't count there.
  const [main] = Object.keys(s.series(year));
  if (Object.entries(mine).some(([k, row]) => row?.status === "contradicts" && (k === main || k !== "total")))
    return s.id === "debt" ? unfitDebt : contradicted;
  // The people of the July nearest the middle of the year, as on the place's page and in get_figures.
  const people = year.startsWith("FY") && Object.entries(s.series(year)).find(([, one]) => one[0] === folk);
  const ended = Object.entries(s.series(year))
    .map(([, one]) => (one[0].startsWith("spending-") ? got[slot(one)]?.through : undefined))
    .find((x) => x);
  if (people && ended && +ended.slice(0, 4) - Number(+ended.slice(5, 7) < 6) < +people[1][2])
    mine[people[0]] = got[slot(before(people[1]))] ?? mine[people[0]];
  const divided = Object.entries(s.series(year)).find(([, one]) => s.id !== "growth" && one[0] === folk);
  if (divided && mine[divided[0]]?.status === "restated") return redrawn;
  const shown = year.startsWith("FY") ? year.slice(2) : year;
  const [part] = Object.values(s.series(year));
  const parish = people && s.id !== "debt" ? parishOf(place.id, part[0]) : undefined;
  if (parish && mine[Object.keys(s.series(year))[0]])
    return { why: whyNot(place.name, parish), few: "whose money is a whole parish’s" };
  return s.value(
    mine,
    {
      kind: place.kind,
      people: place.size,
      state: place.state,
      name: place.name,
      year: shown,
      does: place.function ?? "",
    },
    beside,
  );
}

const fields = "p.pk,p.id,p.name,p.kind,p.state,p.lat,p.lon,p.function";
const named = "(SELECT name FROM places WHERE id=p.state) stateName";
/** Places by residents, or by students for school systems, as a table with `size`. */
const byStudents = (p: One) => p.kind === "school" || !!p.system;
// The plus keeps "more than nobody" out of the index, which has room for one lower end: the half of a size, and not every place down to one person.
const sized = (bySchool: boolean) =>
  bySchool
    ? `SELECT ${fields},o.value size FROM observations o INDEXED BY ranking JOIN places p ON p.pk=o.place
      WHERE o.measure=(SELECT pk FROM measures WHERE id='us/${students[0]}') AND o.category=(SELECT pk FROM categories WHERE category='')
      AND o.period=(SELECT pk FROM periods WHERE period='${students[2]}') AND p.active=1`
    : `SELECT ${fields},p.population size FROM places p WHERE p.active=1 AND +p.population>0`;

/** Places like this one, nearest in size first on each side: the same kind, half to twice the size, at most 200 on each
    side. First the state's, then the country's. The rule of `peers` in engine/facts.py. */
export async function around(db: D1Database, place: One, state: string): Promise<One[]> {
  // Written out for this one, because "(?4 OR kind=?1)" keeps the index out, and then the statement reads every place in the country.
  const from = `SELECT * FROM (${sized(byStudents(place))}) WHERE ${place.system ? "?1<>''" : "kind=?1"} AND ${state ? "state=?2" : "?2=''"}`;
  const { results } = await db
    .prepare(
      `SELECT x.*,s.name stateName FROM (
        SELECT * FROM (${from} AND size<?3 AND size>=?3*0.5 ORDER BY size DESC,pk DESC LIMIT 200)
        UNION ALL SELECT * FROM (${from} AND size>=?3 AND size<?3*2 ORDER BY size,pk LIMIT 200)) x
      LEFT JOIN places s ON s.id=x.state`,
    )
    .bind(place.kind, state, place.size)
    .all<One>();
  return results.filter((p) => p.pk !== place.pk);
}
async function largest(db: D1Database, place: One): Promise<One[]> {
  const { results } = await db
    .prepare(
      `SELECT x.*,s.name stateName FROM (SELECT * FROM (${sized(byStudents(place))}) WHERE ${place.system ? "?1<>''" : "kind=?1"} ORDER BY size DESC,pk DESC LIMIT 90) x
      LEFT JOIN places s ON s.id=x.state`,
    )
    .bind(place.kind)
    .all<One>();
  return results;
}
const inList = "SELECT value pk FROM json_each(?)";
const pks = (list: One[]) => JSON.stringify(list.map((p) => p.pk));

const enough = 30;
type Point = One & { value: number };
type Beside = { who: string; list: Point[]; leftOut?: string };

/** The places that have a fair number for this subject, how many were left out, by the reason, and the largest of those
    whose number exists and isn't their own. */
function fair(s: Subject, year: string, list: One[], values: Values, beside?: One) {
  const points: Point[] = [];
  const guesses: Point[] = [];
  const past: (One & { most: boolean; say: string })[] = [];
  const left = new Map<string, number>();
  for (const p of list) {
    const value = valueOf(s, year, values.get(p.pk), p, beside);
    if (typeof value === "number") points.push({ ...p, value });
    else if (isWhy(value) && value.few) {
      left.set(value.few, (left.get(value.few) ?? 0) + 1);
      if (value.value !== undefined) guesses.push({ ...p, value: value.estimate ? twoDigits(value.value) : value.value });
      if (value.beyond) past.push({ ...p, ...value.beyond });
    }
  }
  const words = [...left].sort((a, b) => b[1] - a[1]).map(([few, n]) => `${count(n)} ${few}`);
  return {
    points,
    guesses,
    past,
    /** With those that two counts contradict. They are out, and that never sends a place to a wider group. */
    held: points.length + (left.get(contradicted.few!) ?? 0) + (left.get(unfitDebt.few!) ?? 0),
    leftOut: words.length ? "Left out: " + words.join(", and ") + "." : undefined,
  };
}

/** Which of the groups to stand beside: the state's when 30 of them have the number, then the country's, then for one of
    the largest the 30 closest in size. Nothing is close to New York City. */
function choose(
  place: One,
  groups: {
    state: ReturnType<typeof fair>;
    country?: ReturnType<typeof fair>;
    top?: { all: One[]; held: ReturnType<typeof fair> };
  },
): Beside | undefined {
  const similar = " of similar size";
  if (groups.state.points.length >= enough)
    return {
      who: `${place.stateName} ${like(place, place.state)}${similar}`,
      list: groups.state.points,
      leftOut: groups.state.leftOut,
    };
  if (groups.state.held >= enough) return;
  if (groups.country && groups.country.points.length >= enough)
    return {
      who: `U.S. ${like(place, "")}${similar}`,
      list: groups.country.points,
      leftOut: groups.country.leftOut,
    };
  if (
    !groups.top ||
    groups.top.all.findIndex((p) => p.size <= place.size) >= 60 ||
    groups.top.all.at(-1)!.size > place.size
  )
    return;
  const held = groups.top.held.points
    .filter((p) => p.pk !== place.pk)
    .sort((a, b) => a.size - b.size || a.pk - b.pk);
  const at = held.findIndex((p) => p.size >= place.size);
  const start = Math.max(0, Math.min((at < 0 ? held.length : at) - 15, held.length - enough));
  const list = held.slice(start, start + enough);
  if (list.length === enough && list[0].size >= place.size / 4)
    return {
      who: `the 30 U.S. ${like(place, "")} closest in size`,
      list,
      leftOut: groups.top.held.leftOut,
    };
}

const round = (v: number) => (Math.abs(v) >= 1000 ? Math.round(v) : Number(v.toPrecision(4)));
const show = (list: Point[], most: number, s: Subject) =>
  list.slice(0, most).map((p) => ({
    id: p.id,
    name: titled(p),
    // "762,234" alone could be anything.
    [s.size === "students" && p.kind !== "state" ? "students" : "people"]: Math.round(p.size),
    value: round(p.value),
  })) as { id: string; name: string; people?: number; students?: number; value: number }[];
/** "spent about $29,000 on each student" */
const about = (words: string) => words.replace(/\$?\d/, "about $&");
const line = (s: Subject, p: One, value: number, year: string, name = p.name, estimate = false) =>
  estimate
    ? `${s.when(year)}, by the Census Bureau’s own estimate, ${name} ${about(s.did(twoDigits(value), p.kind, p.state))}.`
    : `${s.when(year)}, ${name} ${s.did(value, p.kind, p.state)}.`;

/** Crimes are counted, so a rate moves by chance alone, and the more so the smaller the place. Two rates for every 1,000
    people are apart when that isn't enough to explain them. */
const counted = new Set(["violent-crime", "property-crime"]);
const byChance = (s: Subject, a: number, sizeA: number, b: number, sizeB = Infinity) => {
  if (!counted.has(s.id)) return false;
  const [m, e] = [(a * sizeA) / 1000, (b * sizeA) / 1000];
  const spread = m + e * (sizeB === Infinity ? 0 : sizeA / sizeB);
  return Math.abs(m - e) <= 2 * Math.sqrt(Math.max(1, spread));
};
/** Under a twentieth apart isn't more or less, whatever the order is. */
const alike = (a: number, b: number) => Math.abs(a - b) <= 0.05 * Math.max(Math.abs(a), Math.abs(b));
const steps: [number, string][] = [
  [0.9, "far above most"],
  [0.6, "above most"],
  [0.4, "near the middle"],
  [0.1, "below most"],
  [-1, "far below most"],
];

type Wants = "less" | "more" | undefined;
/** Where one place stands among the places beside it, in words somebody can repeat. */
function standing(
  place: One,
  s: Subject,
  year: string,
  mine: number,
  beside: Beside,
  wants: Wants,
  got: Record<string, Row>,
  full: boolean,
) {
  const sorted = beside.list.map((p) => p.value).sort((a, b) => a - b);
  const n = sorted.length;
  const at = (share: number) => sorted[Math.min(n - 1, Math.floor(n * share))];
  const middle = at(0.5);
  const below = sorted.filter((v) => v < mine).length;
  const above = sorted.filter((v) => v > mine).length;
  const share = below / n;
  const margin =
    got["margin|" + s.id]?.value ??
    (s.margin && !s.margin.includes("|") ? got[slot([s.margin, "", year])]?.value : undefined);
  // "More than most" has to be more than the survey, or chance, can be off by.
  const unclear =
    (s.id !== "growth" && s.id !== "students" && alike(mine, middle)) ||
    byChance(s, mine, place.size, middle) ||
    (!!margin && Math.abs(mine - middle) <= margin);
  const verdict = unclear
    ? "near the middle"
    : steps.find(([from]) => share > from || (from === 0.9 && share >= 0.9))![1];
  const higher = below >= above;
  const than = s.than?.(mine, higher) ?? s.more[higher ? 0 : 1];
  const of = beside.who.startsWith("the ") ? beside.who : `${count(n)} ${beside.who}`;
  const where =
    share > 0.4 && share <= 0.6
      ? `That is close to the middle of ${of}.`
      : (higher ? below : above) === n
        ? `That is ${than} than ${beside.who.startsWith("the ") ? "all of " + beside.who : `all ${count(n)} ${beside.who}`}.`
        : `That is ${than} than ${count(higher ? below : above)} of ${of}.`;
  const careful = [
    typeof s.careful === "function" ? s.careful(place.kind) : s.careful,
    s.strange?.(mine, middle) &&
      "This is far from places like it. It may count something different, and we don't know why yet.",
    margin && Math.abs(mine - middle) <= margin && "The survey can't tell it apart from the middle one.",
  ].filter((x): x is string => !!x);
  const near = [...beside.list].sort(
    (a, b) => Math.abs(a.size - place.size) - Math.abs(b.size - place.size) || a.pk - b.pk,
  );
  const there = (list: Point[]) =>
    place.lat === null || place.lon === null
      ? []
      : list
          .filter((p) => p.state === place.state && p.lat !== null && p.lon !== null)
          .map((p) => ({
            p,
            far: Math.hypot(
              p.lat! - place.lat!,
              (p.lon! - place.lon!) * Math.cos((place.lat! * Math.PI) / 180),
            ),
          }))
          .filter((x) => x.far < 1.5)
          .sort((a, b) => a.far - b.far)
          .map((x) => x.p);
  const side = wants && near.filter((p) => (wants === "less" ? p.value < mine : p.value > mine));
  return {
    what: s.name,
    say: `${line(s, place, mine, year)} ${where} The middle one ${s.short(middle)}.`,
    where,
    when: s.when(year),
    verdict,
    value: round(mine),
    beside: {
      who: beside.who,
      how_many: n,
      below,
      above,
      middle: round(middle),
      one_in_ten_below: round(at(0.1)),
      one_in_ten_above: round(at(0.9)),
    },
    ...(side && {
      [wants === "less" ? "with_less" : "with_more"]: {
        how_many: side.length,
        closest_in_size: show(side, 10, s),
      },
    }),
    ...(!side && full && { closest_in_size: show(near, 5, s) }),
    ...(place.kind !== "state" && !side && full && { near_here: show(there(beside.list), 3, s) }),
    ...(careful.length && { careful }),
    ...(beside.leftOut && full && { left_out: beside.leftOut }),
    source: Object.values(s.series(year))
      .slice(0, 1)
      .map(([measure, category, period]) => ({ measure_id: "us/" + measure, category, period }))[0],
  };
}
type Standing = ReturnType<typeof standing>;

export async function one(db: D1Database, id: string): Promise<One | undefined> {
  const row = await db
    .prepare(`SELECT ${fields},p.population size,${named} FROM places p WHERE p.id=?`)
    .bind(id)
    .first<One>();
  return row ?? undefined;
}

/** Why its whole spending can't be set beside others', when it runs something most of them don't. */
function apart(place: One, got: Record<string, Row>): Why | undefined {
  const total = got[slot(["spending-governments/spending", "", "FY2022"])]?.value;
  if (!total || place.kind === "state") return;
  const runs = Object.entries(extras)
    .map(([category, words]) => ({
      words,
      cents: Math.round(
        (100 * (got[slot(["spending-governments/spending", category, "FY2022"])]?.value ?? 0)) / total,
      ),
    }))
    .filter((x) => x.cents >= 5)
    .sort((a, b) => b.cents - a.cents);
  if (!runs.length) return;
  const list = runs.map((r) => `${r.words} (${r.cents} cents of every dollar)`);
  return {
    why: `${place.name} pays for ${list.join(" and ")}. Many ${called(place, "")} don't, so its whole budget is bigger for that reason. We compare the rest.`,
  };
}

type Missing = {
  what: string;
  why: string;
  add?: string;
  /** Too large for a group of its own: its number, and the largest others. */
  alone?: {
    did: string;
    when: string;
    value: number;
    few: string;
    others: { id: string; name: string; value: number }[];
  };
};

/** "How do Norfolk's schools compare" is about the schools that Norfolk runs, not about Norfolk's police. */
const kindAsked = (question: string, place: One): Kind =>
  schooling(question) && place.kind !== "state" ? "school" : place.kind;

/** One place beside places like it. */
export async function beside(env: Databases, place: One, question: string, wants?: Wants, only?: Subject[]) {
  const db = env.DB_us;
  const kind = kindAsked(question, place);
  const asked = only ?? subjectsFor(question, kind);
  const list = asked.length ? asked : overview[kind].map((id) => subjects.find((s) => s.id === id)!);
  const cannot: Missing[] = [];
  const unknown = asked.length ? [] : leftover(question, place);
  if (unknown.length)
    cannot.push({
      what: unknown.join(" ")[0].toUpperCase() + unknown.join(" ").slice(1),
      why: "We hold no number on this for every place, so nobody can be set beside others on it here. This is what can be compared.",
    });
  const schools = list.filter((s) => s.size === "students" && place.kind !== "state");
  const others = list.filter((s) => !schools.includes(s));
  const found = schools.length ? await studentsOf(db, place) : undefined;
  const system = found?.few ? undefined : found;
  if (schools.length && !system)
    cannot.push({
      what: "Schools",
      why:
        found?.few
          ? `${place.name} runs only a few schools itself, and school districts run most of the others. Ask about one of those by name.`
          : place.kind === "school"
          ? `We have no count of the students of ${place.name} for this year, so we can’t tell which districts are its size.`
          : `We have no count of students for ${place.name} itself. Ask about its school district by name.`,
    });
  const groups = await Promise.all([
    others.length ? standings(db, place, others, wants, asked.length > 0) : undefined,
    system ? standings(db, system, schools, wants, asked.length > 0) : undefined,
  ]);
  const compared = groups.flatMap((g) => g?.compared ?? []);
  compared.sort(
    (a, b) => list.findIndex((s) => s.name === a.what) - list.findIndex((s) => s.name === b.what),
  );
  return {
    name: system && !others.length ? system.name : place.name,
    compared,
    cannot: [...cannot, ...groups.flatMap((g) => g?.cannot ?? [])],
  };
}

/** The same for subjects that share one way of being its size. */
async function standings(db: D1Database, home: One, list: Subject[], wants: Wants, full: boolean) {
  const isState = home.kind === "state";
  const near = isState
    ? (
        await db
          .prepare(
            `SELECT ${fields},p.population size,NULL stateName FROM places p WHERE p.kind='state' AND p.active=1 AND p.id NOT IN (${territories}) AND p.id<>?`,
          )
          .bind(home.id)
          .all<One>()
      ).results
    : await around(db, home, home.state);
  const first = await loadAll(db, series(list), [home, ...near]);
  const got = first.get(home.pk) ?? {};
  const cannot: Missing[] = [];
  const title = (s: Subject) => s.name[0].toUpperCase() + s.name.slice(1);

  // The years this place has a fair number of its own for.
  const open = list.flatMap((s) => {
    const mine = s.years.map((y) => ({ y, value: valueOf(s, y, got, home) }));
    // The newest one that would do for the others, too, as on its page.
    const same = (y: string) => typeof valueOf(s, y, got, home, home) === "number";
    const years = mine
      .flatMap((m) => (typeof m.value === "number" ? [m.y] : []))
      .sort((a, b) => Number(same(b)) - Number(same(a)));
    if (years.length) return [{ s, years }];
    const at = mine.find((m) => isWhy(m.value));
    const why = at && (at.value as Why);
    const said = why?.value ? `${line(s, home, why.value, at!.y, home.name, why.estimate)} ` : "";
    cannot.push({
      what: title(s),
      why: said + (why?.why ?? `No national record has this number for ${home.name}.`),
      add: s.record,
    });
    return [];
  });
  // One number for a place: its newest, beside whoever has one for that year. An older one only when nobody stands beside that.
  const inState = open.map(({ s, years }) => ({
    s,
    years,
    here: (isState ? years : years.slice(0, 1))
      .map((y) => ({ y, held: fair(s, y, near, first, home) }))
      .find((a) => a.held.points.length >= (isState ? 10 : enough)),
  }));
  // Too few in the state have the number. Then the country's, and for one of the largest the thirty closest.
  const short = isState
    ? []
    : inState.filter((h) => !h.here && !(h.s.id === "students" && recounted(home.state)));
  const wide = short.length ? await around(db, home, "") : [];
  const second: Values = short.length
    ? await load(db, series(short.map((h) => h.s)), inList, [pks(wide)])
    : new Map();
  const tooFew = short
    .filter(({ s, years }) => fair(s, years[0], wide, second, home).points.length < enough)
    .map((h) => h.s);
  const top = tooFew.length ? await largest(db, home) : [];
  const third: Values = tooFew.length ? await load(db, series(tooFew), inList, [pks(top)]) : new Map();

  const compared = inState.flatMap(({ s, years, here }) => {
    for (const y of here ? [here.y] : years) {
      const group: Beside | undefined = isState
        ? here && { who: `the other ${here.held.points.length} states`, list: here.held.points }
        : choose(home, {
            state: fair(s, y, near, first, home),
            country: fair(s, y, wide, second, home),
            top: top.length ? { all: top, held: fair(s, y, top, third, home) } : undefined,
          });
      if (group) return [standing(home, s, y, valueOf(s, y, got, home) as number, group, wants, got, full)];
    }
    const mine = valueOf(s, years[0], got, home) as number;
    // Not too few, and nobody can say. In New Jersey many towns have two counts that can't both be true.
    const torn = !isState && fair(s, years[0], near, first, home).held >= enough;
    const few = torn
      ? `For too many ${like(home, home.state)} of its size, ${s.id === "debt" ? "the debt doesn’t fit the interest they paid" : "the Census Bureau’s two counts contradict each other"}. So we can’t say if that is a lot.`
      : `Too few ${called(home, "")} are close to its size to say if that is a lot.`;
    const biggest = fair(s, years[0], top, third, home)
      .points.filter((p) => p.pk !== home.pk)
      .sort((a, b) => b.size - a.size)
      .slice(0, 3);
    cannot.push({
      what: title(s),
      why:
        `${line(s, home, mine, years[0])} ${few}` +
        (biggest.length && !torn
          ? ` The largest others: ${biggest.map((p) => `${titled(p)} ${s.short(p.value)}`).join("; ")}.`
          : ""),
      ...(biggest.length &&
        !torn && {
          alone: {
            did: s.did(mine, home.kind as Kind, home.state),
            when: s.when(years[0]),
            value: mine,
            few,
            others: biggest.map((p) => ({ id: p.id, name: titled(p), value: p.value })),
          },
        }),
    });
    return [];
  });
  const whole = list.some((s) => s.id === "spending") && apart(home, got);
  if (whole) cannot.push({ what: "Its whole budget", why: whole.why });
  return { compared, cannot };
}

const small = new Set(
  "a about above against all am an and any are as at average be been below better big bigger can cities city close come compare compared comparable comparison compares counties county country did different district districts do does doing else every fair far for from get good group had has have high higher how i if in is it its kind large like list lot low lower many me mine more most much my near nearby next normal not of on one or other others our ours out over per place places put rank right same school schools see set should show similar size sized small so stack stand state states still than that the their them there these they this to too town towns township townships typical up us usual vs versus was we well were what when where which who why with worse would you your".split(
    " ",
  ),
);
/** The words of a question that say what it is about, when it isn't only "how do we compare?". */
function leftover(question: string, place: One) {
  const names = new Set(normalize(titled(place) + " " + place.id).split(" "));
  return normalize(question)
    .split(" ")
    .filter((w) => w.length > 3 && !small.has(w) && !names.has(w))
    .slice(0, 6);
}

/** A place as a school system, sized by its students. A county in North Carolina keeps its schools under their own name,
    and can have a city's beside them. */
export async function studentsOf(db: D1Database, place: One): Promise<One | undefined> {
  const { results } = await db
    .prepare(
      `SELECT c.category name,o.value size FROM observations o JOIN categories c ON c.pk=o.category WHERE o.place=?
      AND o.measure=(SELECT pk FROM measures WHERE id=?) AND o.period=(SELECT pk FROM periods WHERE period=?) ORDER BY o.value DESC`,
    )
    .bind(place.pk, "us/" + students[0], students[2])
    .all<{ name: string; size: number }>();
  const mine =
    results.find((r) => !r.name) ??
    results.find((r) => r.name === systemOf(results.map((x) => x.name), place.city ?? "", place.id));
  if (results.length && runsFew(place.kind, results.reduce((n, r) => n + r.size, 0), place.size))
    return { ...place, size: mine?.size ?? 0, system: true, few: true, name: theFew(place.name), ...(mine?.name && { schools: mine.name }) };
  if (!mine?.size) return;
  return {
    ...place,
    size: mine.size,
    system: place.kind !== "school",
    ...(mine.name && { schools: mine.name, name: /schools$/i.test(spoken(mine.name)) ? spoken(mine.name) : place.name }),
  };
}

/** The number a question asks for, for one place, in its newest year. */
export async function justThis(env: Databases, place: One, question: string, brief = false) {
  const [s] = subjectsFor(question, kindAsked(question, place));
  if (!s) return;
  const home = s.size === "students" && place.kind !== "state" ? await studentsOf(env.DB_us, place) : place;
  if (!home) return;
  const got = (await loadAll(env.DB_us, series([s]), [home])).get(home.pk);
  if (!got) return;
  const values = [...s.years]
    .sort()
    .reverse()
    .map((y) => [y, valueOf(s, y, got, home)] as const);
  // A number that somebody counted, even an older one, before one that the Census Bureau filled in.
  for (const [y, value] of values)
    if (typeof value === "number") {
      const parts = Object.fromEntries(Object.entries(s.series(y)).map(([k, one]) => [k, got[slot(one)]]));
      const careful = brief ? "" : typeof s.careful === "function" ? s.careful(home.kind) : s.careful;
      return [line(s, home, value, y), s.rest?.(parts), careful].filter(Boolean).join(" ");
    }
  for (const [y, value] of values)
    if (isWhy(value) && value.value) return `${line(s, home, value.value, y, home.name, value.estimate)} ${value.why}`;
  // Better to say that the file has a hole than to give the next number that looks alike.
  const gap = values.find(([, value]) => isWhy(value))?.[1];
  if (isWhy(gap)) return gap.why;
}

/** Two or three places share the name somebody gave, and each has the number. Then the number for each says more than
    asking which one, and it is still asked. */
export async function forEach(env: Databases, ids: string[], question: string) {
  const places = (await Promise.all(ids.map((id) => one(env.DB_us, id)))).filter((p) => !!p);
  const counties = (
    await env.DB_us.prepare("SELECT id,county FROM places WHERE id IN (SELECT value FROM json_each(?))")
      .bind(JSON.stringify(ids))
      .all<{ id: string; county: string }>()
  ).results;
  const label = (p: One) => {
    const same = places.filter((o) => o.id !== p.id && o.name === p.name);
    if (!same.some((o) => o.state === p.state))
      return places.every((o) => o.state === p.state) ? p.name : titled(p);
    const [first, ...more] = (counties.find((c) => c.id === p.id)?.county ?? "")
      .split("|")
      .filter(Boolean)
      .map(countyName);
    return first ? `${p.name} in ${[first, ...more.slice(0, 1)].join(" and ")}` : titled(p);
  };
  const said = await Promise.all(places.map((p) => justThis(env, { ...p, name: label(p) }, question, true)));
  if (said.length < 2 || said.some((x) => !x)) return;
  return `${said.join(" ")} Which one do you mean?`;
}
/** tx/polk-county: Polk County */
export const countyName = (id: string) =>
  id
    .split("/")
    .at(-1)!
    .split("-")
    .map((w) => w[0].toUpperCase() + w.slice(1))
    .join(" ");

/** One subject for one place, beside places like it, with the number it stands on. */
export async function against(env: Databases, place: One, id: string) {
  const s = subjects.find((x) => x.id === id);
  const home = s?.size === "students" && place.kind !== "state" ? await studentsOf(env.DB_us, place) : place;
  if (
    !s ||
    !home ||
    home.few ||
    !s.kinds.includes(s.size === "students" && place.kind !== "state" ? "school" : place.kind)
  )
    return;
  const { compared, cannot } = await standings(env.DB_us, home, [s], undefined, true);
  const standing = compared.at(0);
  if (!standing) return { name: home.name, standing: undefined, cannot: cannot.at(0) };
  const { measure_id, category, period } = standing.source;
  const row = (await loadAll(env.DB_us, series([s]), [home])).get(home.pk)?.[
    slot([measure_id.slice(3), category, period])
  ];
  return {
    name: home.name,
    cannot: undefined,
    standing: {
      ...standing,
      closest_in_size:
        "closest_in_size" in standing ? (standing.closest_in_size as ReturnType<typeof show>) : [],
      as_of: standing.when.replace(/^In /, ""),
      year: standing.when.startsWith("In a survey") ? "" : `${standing.when}.`,
      figure: {
        measure: measure_id,
        category,
        period,
        period_type: row?.period_type ?? "",
        value: row?.value ?? standing.value,
        unit: row?.unit ?? "",
        status: row?.status ?? "",
        through: row?.through ?? "",
      },
    },
  };
}

/** Up to eight places that somebody named, side by side. */
/** Some places beside each other. `apart` is for whoever works with the numbers: a number that the Census Bureau estimated itself is told as one, with two digits, and stands in no
    order and beside nobody. The answer for people says the same in its own words (pairOf). */
export async function together(env: Databases, places: One[], question: string, only?: Subject[], apart = false) {
  const shared = new Set(places.map((p) => p.kind));
  const fits = (s: Subject) => [...shared].every((k) => s.kinds.includes(k));
  const asked = (only ?? subjectsFor(question, places[0].kind)).filter(fits);
  if (only && !asked.length) return { compared: [], cannot: [] };
  const list = asked.length
    ? asked
    : overview[places[0].kind].map((id) => subjects.find((s) => s.id === id)!).filter(fits);
  const values = await load(env.DB_us, series(list), inList, [pks(places)]);
  const cannot: Missing[] = [];
  const compared = list.flatMap((s) => {
    // Somebody named these, so a number that the Census Bureau filled in is still worth saying, with the warning.
    const at = (p: One, y: string) => {
      const value = valueOf(s, y, values.get(p.pk), p);
      return isWhy(value) ? value.value : value;
    };
    // A year that all of them reported comes before a newer one that the Census Bureau filled in.
    const year =
      s.years.find((y) => places.every((p) => typeof valueOf(s, y, values.get(p.pk), p) === "number")) ??
      s.years.find((y) => places.every((p) => at(p, y) !== undefined));
    if (!year) {
      for (const p of places) {
        const mine = s.years.map((y) => valueOf(s, y, values.get(p.pk), p));
        if (typeof mine[0] === "number") continue;
        // The newest year can have no number and no reason, and the one before it a reason.
        const value = mine.find(isWhy) ?? mine[0];
        if (typeof value === "number") continue;
        cannot.push({
          what: `${s.name[0].toUpperCase()}${s.name.slice(1)} in ${titled(p)}`,
          // With two places, "this one" could be either.
          why: isWhy(value)
            ? value.why
                .replace("most of this number", `most of the number for ${titled(p)}`)
                .replace("places like this one, not this one", `places like ${p.name}, not ${p.name}`)
            : `No national record has this number for ${titled(p)}.`,
          add: s.record,
        });
      }
      return [];
    }
    const why = (p: One) => valueOf(s, year, values.get(p.pk), p);
    const estimated = apart ? places.filter((p) => ((w) => isWhy(w) && w.estimate)(why(p))) : [];
    const here = places.filter((p) => !estimated.includes(p));
    for (const p of estimated)
      cannot.push({
        what: `${s.name[0].toUpperCase()}${s.name.slice(1)} in ${titled(p)}`,
        why: [
          `The Census Bureau estimated most of this number itself, so we don’t set it beside others.`,
          `${s.when(year)}, by that estimate, ${p.name} ${about(s.short(twoDigits(at(p, year)!)))}.`,
          here.length === 1 && `${titled(here[0])} ${s.short(at(here[0], year)!)}, as it reported.`,
        ]
          .filter(Boolean)
          .join(" "),
        add: s.record,
      });
    if (here.length < 2) return [];
    const points = here.map((p) => ({ ...p, value: at(p, year)! })).sort((a, b) => b.value - a.value);
    const filled = here.filter((p) => isWhy(why(p)) && s.id !== "growth");
    const moved = here.filter((p) => isWhy(why(p)) && s.id === "growth");
    const guess = (p: One) => filled.some((f) => f.id === p.id);
    const [most, ...rest] = points;
    const margins = points.map((p) => values.get(p.pk)?.["margin|" + s.id]?.value ?? 0);
    const close =
      points.length === 2 &&
      ((margins.some(Boolean) && Math.abs(points[0].value - points[1].value) <= Math.hypot(...margins)) ||
        byChance(s, points[0].value, points[0].size, points[1].value, points[1].size));
    const careful = [
      typeof s.careful === "function" ? s.careful(most.kind) : s.careful,
      close &&
        (counted.has(s.id)
          ? "These two are so close that chance alone can explain it."
          : "The survey can't tell these two apart."),
      filled.length &&
        `The Census Bureau filled in most of the number for ${filled.map(titled).join(" and ")} itself, so treat it as an estimate.`,
      moved.length &&
        `In ${moved.map(titled).join(" and ")}, the count changed a lot in a single year, as can happen when a border moves.`,
      shared.size > 1 && "These are different kinds of place, and they don't do the same jobs.",
    ].filter((x): x is string => !!x);
    return [
      {
        what: s.name,
        say: [
          line(s, most, most.value, year, titled(most), guess(most)),
          ...rest.map((p) => `${titled(p)} ${guess(p) ? about(s.short(twoDigits(p.value))) : s.short(p.value)}.`),
          ...(estimated.length ? [`${estimated.map(titled).join(" and ")} ${estimated.length > 1 ? "aren’t" : "isn’t"} in this, because the Census Bureau estimated most of that number itself.`] : []),
        ].join(" "),
        when: `${s.when(year)}.`,
        filled: filled.map((p) => ({ id: p.id, name: titled(p) })),
        close: close || (points.length === 2 && alike(points[0].value, points[1].value)),
        each:
          s
            .did(most.value, most.kind, most.state)
            .match(/ for (?:each resident|every 1,000 people)| on each student/)?.[0]
            .trim() ?? "",
        places: points.map((p) => ({
          id: p.id,
          name: titled(p),
          [p.kind === "school" ? "people_in_the_district" : "people"]: Math.round(p.size),
          value: round(p.value),
        })),
        ...(careful.length && { careful }),
        source: Object.values(s.series(year))
          .slice(0, 1)
          .map(([measure, category, period]) => ({ measure_id: "us/" + measure, category, period }))[0],
      },
    ];
  });
  return { compared, cannot };
}

export type Which = {
  kind: Kind;
  state?: string;
  order: "most" | "least";
  min?: number;
  big?: boolean;
  limit?: number;
};
const floors: Record<"people" | "students", number[]> = {
  people: [1_000_000, 500_000, 100_000, 50_000, 25_000, 10_000, 5000, 2500, 1000],
  students: [50_000, 25_000, 10_000, 5000, 2500, 1000, 500],
};
/** Which places in a state, or in the country, have the most or the least of something. */
export async function which(
  env: Databases,
  of: Subject,
  { kind, state, order, min, big, limit = 10 }: Which,
) {
  const db = env.DB_us;
  // Whoever asks for every place gets every place, also one with 400 people.
  const every = of.id === "growth" && min !== undefined && min < 1000;
  const s: Subject = every
    ? {
        ...of,
        value: ({ now, then }) => (now && then?.value ? 100 * (now.value / then.value - 1) : undefined),
      }
    : of;
  const bySchool = kind === "school";
  const stateName =
    state && (await db.prepare("SELECT name FROM places WHERE id=?").bind(state).first<string>("name"));
  // Across the country a village of ten people would top every list.
  const least =
    state || kind === "state"
      ? (min ?? 0)
      : Math.max(min ?? (bySchool ? 1000 : 25_000), bySchool ? 500 : 2500);
  const { results } = await db
    .prepare(
      `SELECT x.*,s.name stateName${bySchool ? ",CASE WHEN x.kind='county' THEN (SELECT population FROM places WHERE pk=x.pk) END people" : ""} FROM (SELECT * FROM (${sized(bySchool)}) WHERE ${bySchool ? "kind<>'state' AND ?<>''" : "kind=?"} AND (?='' OR state=?) AND size>=?) x LEFT JOIN places s ON s.id=x.state`,
    )
    .bind(kind, state ?? "", state ?? "", least)
    .all<One>();
  if (bySchool) {
    // Maryland's and North Carolina's systems are kept under their own names, the largest in each county here.
    const { results: named } = await db
      .prepare(
        `SELECT ${fields},max(o.value) size,p.population people,c.category schools,s.name stateName FROM observations o JOIN categories c ON c.pk=o.category
        JOIN places p ON p.pk=o.place LEFT JOIN places s ON s.id=p.state WHERE o.measure=(SELECT pk FROM measures WHERE id=?)
        AND o.period=(SELECT pk FROM periods WHERE period=?) AND c.category<>'' AND p.kind IN ('county','city','town') AND p.active=1
        AND (?='' OR p.state=?) GROUP BY p.pk HAVING size>=?`,
      )
      .bind("us/" + students[0], students[2], state ?? "", state ?? "", least)
      .all<One>();
    const held = new Set(results.map((p) => p.pk));
    results.push(...named.filter((p) => !held.has(p.pk)));
    for (const p of results) if (p.schools && /schools$/i.test(p.schools)) p.name = p.schools;
  }
  // "Fresno County has the fewest students for each teacher" would be about the few schools that the county runs itself.
  let list = results.filter((p) =>
    kind === "state" ? !territories.includes(`'${p.id}'`) : !(bySchool && runsFew(p.kind, p.size, p.people ?? 0)),
  );
  let floor = least;
  if (
    !big &&
    min === undefined &&
    state &&
    (kind === "city" || kind === "town") &&
    !s.asks.test("population")
  ) {
    // In a village of 300, one truck doubles the number.
    const enough = list.filter((p) => p.size >= 2500);
    if (enough.length >= 10) [list, floor] = [enough, 2500];
  }
  if (bySchool && !big && min === undefined && state) {
    // One charter school with 60 students isn't a district.
    const enough = list.filter((p) => p.size >= 500);
    if (enough.length >= 10) [list, floor] = [enough, 500];
  }
  if (big && min === undefined) {
    // "Big" is the highest round number that still leaves twenty places to choose from.
    floor =
      floors[bySchool ? "students" : "people"].find((n) => list.filter((p) => p.size >= n).length >= 20) ??
      least;
    list = list.filter((p) => p.size >= floor);
  }
  // Three families moving in are a tenth of a place with 90 people. Whoever asks for every place gets every place.
  if (s.id === "growth" && min === undefined && floor < 1000) floor = 1000;
  const values = await loadAll(db, series([s]), list);
  const year = s.years
    .map((y) => ({ y, held: fair(s, y, list, values) }))
    .sort(
      (a, b) =>
        Number(b.held.points.length * 2 > a.held.points.length * 3) -
        Number(a.held.points.length * 2 > b.held.points.length * 3),
    )[0];
  const points = year.held.points
    .filter((p) => !(s.id === "growth" && min === undefined && p.size < 1000))
    .sort((a, b) => (order === "most" ? b.value - a.value : a.value - b.value) || b.size - a.size);
  // One district that reported its own number, among hundreds that didn’t, is no list.
  if (points.length < 5 && year.held.guesses.length > points.length) throw new OnlyEstimates(mostlyEstimated(s, stateName));
  if (!points.length)
    throw new UserError(`No ${plural[kind]}${stateName ? " in " + stateName : ""} have a fair number for ${s.name}.`);
  const where = stateName ? `${stateName} ${called({ kind }, state!)}` : `U.S. ${called({ kind }, "")}`;
  const those = `${count(points.length)} ${where}${floor ? ` with at least ${count(floor)} ${bySchool ? "students" : "people"}` : ""}`;
  const short = (p: Point) => (state ? p.name : titled(p));
  const [first, ...rest] = points;
  // Somebody who knows Austin will look for it, so say where it would have stood.
  const guesses = year.held.guesses
    .filter((p) =>
      order === "most"
        ? p.value > points.at(Math.min(9, points.length - 1))!.value
        : p.value < points.at(Math.min(9, points.length - 1))!.value,
    )
    .sort((a, b) => b.size - a.size);
  // The Census Bureau prints nothing closer than $10,000 or more, so Bergen County has no number and still comes before every county that has one.
  const past = year.held.past.filter((p) => p.most === (order === "most")).sort((a, b) => b.size - a.size);
  const names = past.slice(0, 8).map((p) => (state ? p.name : titled(p)));
  return {
    say: `${past.length ? `In ${past.length === 1 ? "one" : count(past.length)} ${stateName ?? "U.S."} ${past.length === 1 ? noun[kind] : called({ kind }, state ?? "")}, it is ${past[0].say}, and the survey gives no closer number: ${names.join(", ")}${past.length > 8 ? " and others" : ""}. ` : ""}Among ${past.length ? "the other " : ""}${those}: ${line(s, first, first.value, year.y, short(first))}${past.length ? "" : ` ${s.more[0] === "higher" ? "None there is" : "Nobody there has"} ${order === "most" ? s.more[0] : s.more[1]}.`} ${
      rest.length
        ? `Next: ${rest
            .slice(0, 2)
            .map((p) => `${short(p)} ${s.short(p.value)}`)
            .join(", and ")}.`
        : ""
    }${guesses.length ? ` The Census Bureau estimates that ${short(guesses[0])} ${s.id === "growth" ? s.short(guesses[0].value) : about(s.short(guesses[0].value))}, so it isn't in this list.` : ""}`.trim(),
    what: s.name,
    order,
    among: `Among ${past.length ? "the other " : ""}${those}.`.replace(
      "Among the other",
      "Beside those, among the other",
    ),
    when: s.when(year.y).replace(/^In/, "in"),
    past: past.map((p) => ({ id: p.id, name: state ? p.name : titled(p), say: p.say })),
    middle: round([...points].sort((a, b) => a.value - b.value)[Math.floor(points.length / 2)].value),
    places: show(points, limit, s),
    ...(s.careful && {
      careful: [typeof s.careful === "function" ? s.careful(kind) : s.careful].filter(Boolean),
    }),
    ...(year.held.leftOut && { left_out: year.held.leftOut }),
    ...(guesses.length && { estimates_left_out: show(guesses, 5, s) }),
    source: Object.values(s.series(year.y))
      .slice(0, 1)
      .map(([measure, category, period]) => ({ measure_id: "us/" + measure, category, period }))[0],
  };
}

// What people say

export const manyOf: [Kind, RegExp][] = [
  ["school", /\b(?:school )?districts\b|\bschool systems\b/],
  ["county", /\b(?:counties|parishes)\b/],
  ["city", /\b(?:cities|places|municipalities)\b/],
  ["town", /\b(?:towns|townships)\b/],
  ["state", /\bstates\b|\b(?:which|what) state\b/],
];
const most =
  /\b(?:most|highest|biggest|largest|greatest|top|best|fastest|more|higher|richest|priciest|expensive|longest)\b/;
const fewest =
  /\b(?:least|lowest|smallest|fewest|cheapest|worst|slowest|less|lower|fewer|poorest|shortest|shrank|shrinking|losing)\b/;
const mine =
  /\b(?:my|our|its|their|this|similar|the same)\b[^?]*\b(?:size|sized)\b|\bsize of\b|(?<!\b(?:home|house|property|bill) )\b(?:like|similar to) (?:mine|ours|us|it|this|my|our)\b|\bplaces like\b/;

/** "Which big Texas cities spend the most on police?" as something to look up. */
export function whichOnes(question: string): (Omit<Which, "state"> & { subject: Subject }) | undefined {
  const said = question
    .toLowerCase()
    .replaceAll("’", "'")
    // "Which big city spends the most" asks for all of them, like "which big cities".
    .replace(
      /\b(which|what) ((?:big|large|small|major) )?(city|county|town)\b/g,
      (_, w, big, kind) => `${w} ${big ?? ""}${kind.replace(/y$/, "ie")}s`,
    );
  if (mine.test(said) || !/\b(?:which|what|where|top|list|rank|name)\b/.test(said)) return;
  const kind = manyOf.find(([, words]) => words.test(said))?.[0];
  if (!kind || !(most.test(said) || fewest.test(said))) return;
  const [subject] = subjectsFor(said.replace(/\bstate\b/, " "), kind);
  if (!subject) return;
  const over = said.match(
    /\b(?:over|above|at least|more than|bigger than|larger than)\s+([\d,.]+)\s*(k|thousand|million|m)?\b/,
  );
  const times = over?.[2]?.startsWith("m") ? 1e6 : over?.[2] ? 1e3 : 1;
  const top = said.match(
    /\b(?:top|the)?\s*(\d{1,2})\s+(?:\w+\s+){0,2}(?:cities|counties|states|districts|towns)\b/,
  );
  return {
    subject,
    kind,
    order: fewest.test(said) && !/\bmost\b/.test(said) ? "least" : "most",
    min: over ? Number(over[1].replaceAll(",", "")) * times : undefined,
    big: /\b(?:big|bigger|biggest|large|larger|major)\b/.test(said),
    limit: top ? Math.max(3, Math.min(50, Number(top[1]))) : 10,
  };
}

/** Says if a question sets a place beside others. */
export const compares = (question: string) =>
  /\b(?:compar\w*|versus|vs\.?|stack up|than (?:other|most|average|similar|places|cities|counties|districts|states|towns|its|our|my|the average)|other (?:cities|counties|districts|states|towns|places|schools)|a lot|too much|normal|typical|average|(?:above|below) average|unusual|how do(?:es)? .*\b(?:rank|measure up))\b/i.test(
    question,
  ) || mine.test(question.toLowerCase());

export const sideOf = (question: string): Wants => {
  const said = question.toLowerCase();
  if (!/\b(?:which|what|who|list|name|any)\b/.test(said)) return;
  return fewest.test(said) ? "less" : most.test(said) ? "more" : undefined;
};

async function meant(db: D1Database, said: string) {
  const { places, missing } = await locate(db, said, true);
  if (!places.length || missing)
    throw new UserError(missing ?? `No place found for “${said}”. Give its name and state.`);
  return places;
}

export type Asked = {
  place?: string;
  with?: string[];
  question?: string;
  state?: string;
  kind?: Kind;
  order?: "most" | "least";
  min_size?: number;
  limit?: number;
};
/** One call for every kind of comparison. */
/** Something a state's own file can add for one place. */
export type Extra = (place: One, question: string) => Promise<{ say: string; what: string } | undefined>;
export async function compareAnything(env: Databases, asked: Asked, extra?: Extra, only?: Subject[]) {
  const question = asked.question ?? "";
  const db = env.DB_us;
  const names = [asked.place, ...(asked.with ?? [])].filter((x): x is string => !!x);
  if (!names.length) {
    const heard = whichOnes(question);
    const kind = asked.kind ?? heard?.kind;
    const subject = kind && (only?.[0] ?? subjectsFor(question, kind)[0]);
    const found = heard?.kind === kind ? heard : kind && subject && { kind, subject, order: "most" as const };
    if (!found)
      throw new UserError(
        "Say which place, such as Eugene, Oregon, or ask which cities, counties, districts or states have the most or least of something.",
      );
    const state = asked.state ?? (await locate(db, question)).places.find((p) => p.kind === "state")?.id;
    const listed = await which(env, found.subject, {
      ...found,
      state,
      order: asked.order ?? found.order,
      min: asked.min_size ?? found.min,
      limit: asked.limit ?? found.limit,
    });
    return { summary: listed.say, ...listed };
  }
  const found = await Promise.all(names.map((n) => meant(db, n)));
  const unclear = found.findIndex((f) => f.length > 1 && !names[0].includes("/"));
  const chosen = (await Promise.all(found.map((f) => one(db, f[0].id)))).filter((p): p is One => !!p);
  const other =
    unclear >= 0
      ? {
          which_place: `“${names[unclear]}” fits more than one place. This is ${titled(chosen[unclear])}. Others: ${found[
            unclear
          ]
            .slice(1, 5)
            .map((p) => p.id)
            .join(", ")}.`,
        }
      : {};
  return { ...(await answerFor(env, chosen, question, extra, only)), ...other };
}

/** The words for one or several places, ready to repeat. */
export async function answerFor(
  env: Databases,
  chosen: One[],
  question: string,
  extra?: Extra,
  only?: Subject[],
) {
  const odd = chosen.find((p) => !kinds.has(p.kind));
  if (odd) {
    const why =
      (odd.kind as string) === "tribe"
        ? "Tribal nations set their own rules and keep their own records, so there are no others to set it beside."
        : "Special districts do different jobs and have no count of the people they serve, so there is no fair group to set it beside.";
    return {
      summary: `${odd.name} can't be compared. ${why}`,
      places: chosen.map(card),
      compared: [],
      cannot: [{ what: odd.name, why }],
    };
  }
  if (chosen.length > 1) {
    const { compared, cannot } = await together(env, chosen, question, only, true);
    return {
      summary: compared.length
        ? compared
            .slice(0, 2)
            .map((c) => c.say)
            .join(" ")
        : cannot
            .map((c) => `${c.what}: ${c.why}`)
            .slice(0, 2)
            .join(" "),
      places: chosen.map(card),
      compared,
      cannot,
    };
  }
  const [place] = chosen;
  const asked = !!only?.length || subjectsFor(question, kindAsked(question, place)).length > 0;
  const [{ name, compared, cannot }, local] = await Promise.all([
    beside(env, place, question, sideOf(question), only),
    extra?.(place, question).catch(() => undefined),
  ]);
  const summary = summed({ ...place, name }, compared, cannot, asked);
  return {
    // The state's own file is about exactly what was asked, when nothing national is.
    summary: local && !(asked && compared.length) ? local.say : summary,
    place: card(place),
    ...(local && { from_the_state: local }),
    compared,
    cannot: local && !asked ? cannot.slice(1) : cannot,
  };
}
const card = (p: One) => ({
  id: p.id,
  name: titled(p),
  kind: noun[p.kind] ?? p.kind,
  page: pages.government(p.id),
});

function summed(place: One, compared: Standing[], cannot: Missing[], asked: boolean) {
  const [first] = cannot;
  const unknown = first?.why.startsWith("We hold no number") ? `${first.what}: ${first.why} ` : "";
  if (!compared.length)
    return cannot[0]
      ? `${cannot[0].what}: ${cannot[0].why}`
      : `There is nothing fair to set ${place.name} beside.`;
  if (asked) {
    const [first] = compared;
    const side = "with_less" in first ? first.with_less : "with_more" in first ? first.with_more : undefined;
    const names = side ? (side as { how_many: number; closest_in_size: { name: string }[] }) : undefined;
    return (
      first.say +
      (names
        ? ` ${count(names.how_many)} of them have ${"with_less" in first ? "less" : "more"}. The closest in size: ${
            names.closest_in_size
              .slice(0, 3)
              .map((p) => p.name)
              .join("; ") || "none"
          }.`
        : "")
    );
  }
  const by = (words: string) => compared.filter((c) => c.verdict === words).map((c) => c.what);
  const list = (names: string[]) =>
    names.length > 1 ? names.slice(0, -1).join(", ") + " and " + names.at(-1) : names[0];
  const parts = steps.flatMap(([, words]) => (by(words).length ? [`${words} on ${list(by(words))}`] : []));
  return `${unknown}Beside ${place.kind === "state" ? "the other states" : "places like it"}, ${place.name} is ${parts.length > 1 ? parts.slice(0, -1).join("; ") + "; and " + parts.at(-1) : parts[0]}.`;
}
