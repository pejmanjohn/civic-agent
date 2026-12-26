import { alsoCalled } from "./also.ts";
import {
  codeAtEnd,
  before,
  evidence,
  expected,
  isWord,
  oneSchool,
  spanish,
  spelledOut,
  stateNext,
  tokens,
  type Named,
  stateIn,
  stateNamed,
} from "./evidence.ts";
import { almost, people } from "./everyday.ts";
import { starting } from "./like.ts";
import { nationIn } from "./nations.ts";
import { unheld } from "./unheld.ts";
import { vocabulary } from "./vocabulary.ts";
import { asksAbout } from "./wording.ts";
import { zipAreas, zipIn, zipSomewhere } from "./zips.ts";
/** What people call a place that has no government, such as Bethesda. Its id and its name are those of whoever runs the ground
    there. `say` is "Bethesda has no city government. Montgomery County runs it." */
export type Area = { name: string; people: number; say: string };
export type Place = { id: string; name: string; kind: string; county?: string; area?: Area };
type Match = Named & { really?: string };

export function normalize(text: string) {
  return text
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/['’]/g, "")
    .replace(/&/g, " and ")
    .replace(/[^a-z0-9]+/g, " ")
    .trim();
}

/** Shelby Charter Township has 80,000 people, and everybody calls it Shelby Township. */
const everyday = (name: string) =>
  normalize(name).replace(/ (?:charter|civil|consolidated) township$/, " township");
export function names(id: string, name: string, kind: string) {
  const terms = new Set([normalize(name)]);
  if (kind === "town") terms.add(everyday(name));
  // "D.C. Everest" is typed with its first letters together.
  terms.add(normalize(name.replace(/(?<=\b\p{L})\.(?=\p{L}\.)/gu, "")));
  if (kind === "city") terms.add(normalize(name).replace(/ (?:city|town|village)$/, ""));
  // Village of Minnetonka Beach, and City of Creede. Branch and Pines would be found in other questions.
  const short = normalize(name).replace(/^(?:the )?(?:city|town|village) of (?:the )?/, "");
  if (kind === "city" && !isWord(short)) terms.add(short);
  for (const other of alsoCalled(id)) terms.add(normalize(other));
  // San Buenaventura (Ventura) has two names, and so has Haines Borough.
  const [, outer, inner] = /^(.+) \((.+)\)$/.exec(name) ?? [];
  if (inner && ["city", "town"].includes(kind)) for (const n of [outer, inner]) terms.add(normalize(n));
  if (kind === "county" && id.startsWith("ak/"))
    terms.add(normalize(name).replace(/(?: city and)? (?:borough|municipality)$/, ""));
  if (["city", "town", "county"].includes(kind))
    for (const term of [...terms])
      // Anywhere in the name: people write Port Saint Lucie, East Saint Louis and Rocky Mt.
      for (const [short, long] of [
        ["st", "saint"],
        ["ste", "sainte"],
        ["mt", "mount"],
        ["ft", "fort"],
      ])
        for (const [one, other] of [
          [short, long],
          [long, short],
        ])
          terms.add(term.replace(new RegExp(`\\b${one}\\b`), other));
  if (kind === "school")
    for (const said of [name, ...alsoCalled(id)]) {
      const base = normalize(said).replace(
        / (?:public |unified |independent |community |elementary |high |central |union free )*schools?\b.*$/,
        "",
      );
      terms.add(base);
      terms.add(base + " schools");
      terms.add(base + " school district");
    }
  if (kind === "state") {
    terms.add(id);
    terms.add(normalize(name) + " state");
    terms.add("state of " + normalize(name));
  }
  if (kind === "tribe") terms.add(normalize(name.split(",")[0]));
  if (id === "dc") terms.add("washington dc");
  if (id === "ny/new-york") {
    terms.add("nyc");
    terms.add("new york city");
  }
  if (id === "us")
    for (const term of ["usa", "us", "nationwide", "united states of america"]) terms.add(term);
  return terms;
}

const common = new Set(
  "a about act actually again agency all already amount annual apple at average better big biggest bill board bond bonds bridge budget came camera cameras can care cash center change charter children city college commerce companies company congress contractors contracts costing costs council count country county court crime debt deficit district do during east education election emergency employees enough enrollment every farm federal fees few fire for force forecast funding gave general getting going government grade grades grant hall health healthcare help hi high hill home homeless homes homicides hope hospital house how i id in income insurance into is issued it jail jobs justice la labor large last law levy liberty library living local long losing many may me minimum money monthly mount much my national need new north numbers of office ok or our park parks pass passed patrol pay paying payroll pension pensions people per permit person planning please police poorest population price prices program programs projects property protection public pupil question rate rates reading record register rent results revenue rising road roads safety savings school schools security senate service services shooting shootings social someone south speeding spend spending staff state station student students take tax taxes teacher teachers term the ticket tickets to town traffic troopers union value vendor vendors village violent vote voted voters wage wages was water we well west what where who why words work worst year years".split(
    " ",
  ),
);
export const weak = new Set(
  "a an and are at be by can city could county did do does for from give had has have here hi how i if in is it its me my of on or our should show tell that the their them there these they this to town village was we were what whats when where which who whose why will would you your".split(
    " ",
  ),
);
const postal = new Set(
  "ak al ar az ca co ct dc de fl ga hi ia id il in ks ky la ma md me mi mn mo ms mt nc nd ne nh nj nm nv ny oh ok or pa pr ri sc sd tn tx ut va vt wa wi wv wy".split(
    " ",
  ),
);
const unlikely = new Set("hi id in me or ok la".split(" "));
const distinctive = (term: string) => term.split(" ").some((w) => !weak.has(w));

function phrases(query: string, browse: boolean) {
  const text = query
    .replace(/\b(?:town|city|village) of (?=[a-z])/gi, "")
    .replace(/\btwp\b/gi, "township")
    .replace(/\b([du])\.([cs])\.?/gi, "$1$2");
  const words = normalize(text).split(" ");
  // The Town of Green Bay stands beside the city, and its name begins with "Town of". "My town of Washington" is no name.
  const ofTowns = [
    ...` ${normalize(query)} `.matchAll(/(?<= )(?<!\bmy )(?:town|city|village) of (?=[a-z])/g),
  ].flatMap((m) => {
    const name = normalize(query)
      .slice(m.index - 1 + m[0].length)
      .split(" ");
    return [1, 2, 3, 4].map((n) => m[0] + name.slice(0, n).join(" "));
  });
  const codes = new Set((text.match(/\b[A-Z]{2}\b/g) ?? []).map((s) => s.toLowerCase()));
  const keys = new Set<string>(ofTowns);
  for (const [i, w] of words.entries()) {
    const suffix =
      i > 0 &&
      !weak.has(words[i - 1]) &&
      !common.has(words[i - 1]) &&
      (i === words.length - 1 || common.has(words[i + 1]));
    const code =
      postal.has(w) &&
      (!unlikely.has(w) ||
        text.toLowerCase().includes(", " + w) ||
        (suffix && (w !== "in" || codes.has(w))) ||
        (w === "la" && (codes.has(w) || words[i - 1] === "in" || i === 0)));
    const qualified =
      words[i - 1] === "in" || /^(city|town|county)$/.test(words[i + 1]) || codes.has(words[i + 1]);
    if (
      code ||
      w === "us" ||
      ((w === "sf" || w === "kc") && !/^(?:\d+|sq|per|a|the)$/.test(words[i - 1] ?? "")) ||
      (w === "dc" && !codes.has(w)) ||
      (distinctive(w) && w.length > 2 && (browse || words.length === 1 || !common.has(w) || qualified))
    )
      keys.add(w);
    // "Clevelands population" is Cleveland's.
    const one = w.slice(0, -1);
    if (/^[a-z]{5,}s$/.test(w) && isName(w) && isName(one) && !w.endsWith("ss")) keys.add(one);
    if (
      w.endsWith("s") &&
      text
        .toLowerCase()
        .replaceAll("’", "'")
        .includes(w.slice(0, -1) + "'s") &&
      distinctive(w.slice(0, -1))
    )
      keys.add(w.slice(0, -1));
    for (let j = i + 2; j <= Math.min(words.length, i + 12); j++) {
      const phrase = words.slice(i, j).join(" ");
      if (distinctive(phrase)) keys.add(phrase);
    }
  }
  return [...keys];
}

export type Resolution = {
  /** It names one school, such as Central High. Nothing here is about one school. */
  school?: true;
  places: Place[];
  missing?: string;
  correction?: string;
  /** The question names more than one place, and nothing says which it is about. */
  several?: true;
  /** Two letters are different, so it can be another name that isn't here: "lackland" and Lakeland. */
  loose?: true;
  terms?: string[];
  pair?: [Place, Place];
  /** The first is so much bigger than the rest that people mean it, unless they say otherwise. */
  sure?: boolean;
  /** What decided between places of one name: its state or ZIP code in the question, the place somebody was on, or the state
      they are in. Without it, and without `sure`, nobody knows which one they mean. */
  by?: "state" | "zip" | "place" | "visitor";
  /** Only a town beside it has the same name: Bemidji and Bemidji Township. */
  clear?: boolean;
  /** The second is in the state they are in. The first is so much larger that it is meant, and theirs is still offered. */
  home?: true;
  /** Few people live there and its state wasn't typed. Bethesda is a village in Ohio, and most people who write it mean the one in
      Maryland, which has no government of its own and isn't in any list here. So it is offered and not taken. */
  small?: boolean;
  /** The question as it was read: each state written out, and no "us" for the people who ask. */
  said?: string;
  /** Towns whose names are here as words. They can be offered, and are never taken. */
  maybe?: Place[];
  /** Who runs the schools of the city somebody named, when it isn't the city's own district. */
  runs?: { city: string; say: string; id?: string };
  /** The city whose schools somebody asked about, when we can't tell which district they mean. */
  city?: string;
  /** Their reply fits this one and doesn't settle it, so the others stay beside it. */
  open?: true;
};

/** The county that a city is mostly in: the one of its name, as Durham's, and otherwise the first in the registry, which was the
    main one for 9 of 10 cities that cross a line. The one with the most people was often next door. */
export const mainCounty = (id: string, counties: string) => {
  const all = counties.split("|").filter(Boolean);
  return all.find((c) => c.startsWith(id + "-")) ?? all[0];
};
/** "Bethesda has no city government. Montgomery County runs it." Said before anything about Montgomery County. */
export const ranBy = (found?: Resolution) =>
  [...new Set((found?.pair ?? found?.places.slice(0, 1) ?? []).map((p) => p.area?.say))]
    .filter(Boolean)
    .join(" ");

/** Cities that became one with their county or parish. The school district kept the old name, and no file says so. */
export const SCHOOLS_OF: Record<string, string> = {
  "fl/jacksonville": "fl/schools/duval-county",
  "ga/athens": "ga/schools/clarke-county",
  "ga/augusta": "ga/schools/richmond-county",
  "ga/columbus": "ga/schools/muscogee-county",
  "ga/macon-bibb": "ga/schools/bibb-county",
  "ky/lexington": "ky/schools/fayette-county",
  "ky/louisville": "ky/schools/jefferson-county",
  "la/baton-rouge": "la/schools/east-baton-rouge-parish",
  "la/lafayette": "la/schools/lafayette-parish",
  "la/new-orleans": "la/schools/orleans-parish",
  "la/terrebonne": "la/schools/terrebonne-parish",
};
/** The states where cities and towns are both governments and often share a name. */
const townsRun = new Set("ct me ma mi mn nh nj ny pa ri vt wi".split(" "));
const runsSchools = new Set("ak ct hi ma md me nc nh ri tn va vt".split(" "));
const directions = new Set(
  "north south west east upper lower greater big little mount lake port fort new san saint st".split(" "),
);
/** What a school district's name has after the place it serves. */
const tail =
  /^(?:(?:joint|unified|independent|consolidated|city|municipal|metropolitan|public|community|usd|isd|cusd|r|\w?\d+\w?|[ivx]+)(?: |$))+(?:(?:school|district).*)?$/;
const isName = (w: string) => /^[a-z]+$/.test(w) && !weak.has(w) && !vocabulary.has(w) && !common.has(w);
function partialName(query: string, term: string) {
  const [before, after] = (" " + normalize(query) + " ").split(" " + term + " ");
  if (after === undefined) return false;
  const prev = before.trim().split(" ").at(-1) ?? "";
  const next = after.trim().split(" ")[0];
  return (
    directions.has(prev) ||
    (term.split(" ").length === 1 &&
      ((isName(prev) &&
        /^(?:parish|island|metro|heights|falls|springs|point|creek|valley|beach|grove|park|hills|lake|harbor|bay|view)$/.test(
          term,
        )) ||
        (isName(next) && /^(city|county|town|township|island|parish|fire|district|village)$/.test(term))))
  );
}

function pairOfPlaces(query: string, rows: Match[], school: boolean): [Match, Match] | undefined {
  const text = " " + normalize(query) + " ";
  // "We moved from Denver to Boise" compares nothing.
  const between =
    / from .* to /.test(text) &&
    / (?:compar\w*|differen\w*|which|more|less|cheaper|higher|lower|better|worse) /.test(text)
      ? / (?:or|and|vs|versus|than|compared? to|compared? with|to) /g
      : / (?:or|and|vs|versus|than|compared? to|compared? with) /g;
  for (const sep of text.matchAll(between)) {
    const [left, right] = [text.slice(0, sep.index + 1), text.slice(sep.index + sep[0].length - 1)];
    if (rows.some((r) => (" " + r.term + " ").includes(sep[0]))) continue;
    const onSide = (side: string) => {
      const candidates = rows.filter(
        (r) => r.term.length > 2 && side.includes(" " + r.term + " ") && !common.has(r.term),
      );
      const state = candidates.find((r) => r.kind === "state");
      const local =
        state && candidates.filter((r) => r.id.startsWith(state.id + "/") && r.term !== state.term);
      const pool = local?.length ? local : candidates;
      const best = pool[0];
      if (!best) return;
      const peers = pool.filter((p) => p.term === best.term);
      return (
        peers.find((p) => p.kind === "state") ??
        (school ? peers.find((p) => p.kind === "school") : undefined) ??
        best
      );
    };
    let a = onSide(left),
      b = onSide(right);
    // "Lake County or St. Joseph County, Indiana" means both in Indiana. "Miami or Cleveland, Texas" doesn't: the Miami in
    // Texas has 500 people.
    const alike = (p: Match | undefined, side: string, other: Match | undefined) => {
      if (!p || !other || p.id.includes("/") === false || p.id.split("/")[0] === other.id.split("/")[0])
        return p;
      if (rows.some((r) => r.kind === "state" && side.includes(" " + r.term + " "))) return p;
      const near = rows.find((r) => r.term === p.term && r.id.startsWith(other.id.split("/")[0] + "/"));
      return near && near.population * 10 >= p.population ? near : p;
    };
    [a, b] = [alike(a, left, b), alike(b, right, a)];
    if (a && b && a.id !== b.id && !partialName(left, a.term) && !partialName(right, b.term)) return [a, b];
  }
}

const columns =
  "SELECT n.term,p.id,p.name,p.kind,p.population,p.county FROM name_index n JOIN places p ON p.id=n.id WHERE p.active=1 AND ";
/** Places without a government compete by size, like a city. So here each is one, until somebody means it. */
const areas =
  "SELECT n.term,p.id,n.name,'city' kind,n.people population,iif(p.kind='county',p.id,p.county) county,p.name runs,p.kind really,n.whole FROM areas n JOIN places p ON p.id=n.id WHERE p.active=1 AND ";
type Row = Match & { runs?: string; whole?: number };
/** "Montgomery County", "The Town of Hempstead", "Bristol Township" */
const runner = ({ runs = "", really }: Row) =>
  /^(?:town|village|city|township) of /i.test(runs)
    ? `The ${runs}`
    : really !== "town" || /\b(?:township|town|borough|village)\b/i.test(runs)
      ? runs
      : `The Town of ${runs}`;
const asArea = (r: Row): Match => ({
  term: r.term,
  id: r.id,
  name: r.runs!,
  kind: "city",
  population: r.population,
  county: r.county,
  area: {
    name: r.name,
    people: r.population,
    say: `${r.name} has no city government. ${runner(r)} runs ${r.whole ? "it" : "most of it"}.`,
  },
  really: r.really,
});
/** The places that some names belong to, and with them the ones that have no government. */
async function matching(db: D1Database, where: string, given: unknown[], order = "", areaOrder = "") {
  const [own, without] = await db.batch<Row>([
    db.prepare(columns + where + order).bind(...given),
    db.prepare(areas + where + areaOrder).bind(...given),
  ]);
  return [...own.results, ...without.results.map(asArea)];
}
/** From this size on a place is worth a choice when only its name was typed. */
export const LARGE = 10_000;
/** Counties by their bare name, as people say Arlington, Henrico and Los Alamos: those where no city and no town governs anywhere, so that
    the county is the only local government there. Orange County has cities, and "Orange" isn't one of the eight. With a state beside the
    name, any county counts: "Loudoun Virginia". So does Prince George's, a name that nothing else has. A city, a town or a state of that name has it first in its own state, so "Baltimore" is the
    city. The counties without a town in New York are the five of its largest city. */
export async function bareCounties(db: D1Database, terms: string[], states?: string[], /** Also when the name is a word. */ words = false): Promise<Match[]> {
  const some = [...new Set(terms)].filter((t) => /^[a-z][a-z ]{2,}$/.test(t) && !weak.has(t));
  if (!some.length) return [];
  const { results } = await db
    .prepare(
      `SELECT *,c.population>=${LARGE} AND NOT EXISTS (SELECT 1 FROM counties x CROSS JOIN places t ON t.pk=x.place WHERE x.county=c.pk AND t.kind IN ('city','town') AND t.active=1) only
      FROM (SELECT k.value term,p.pk,p.id,p.name,p.kind,p.population,p.county,p.state FROM json_each(?1) k CROSS JOIN name_index n CROSS JOIN places p
        WHERE n.term IN (k.value||' county',k.value||' parish') AND p.id=n.id AND p.kind='county' AND p.active=1 AND p.state<>'ny'
          AND iif(?2 IS NULL,p.population>=${LARGE},p.state IN (SELECT value FROM json_each(?2)))
          AND NOT EXISTS (SELECT 1 FROM name_index m CROSS JOIN places o ON o.id=m.id WHERE m.term=k.value AND m.id>=p.state AND m.id<p.state||'0' AND o.active=1 AND o.kind IN ('city','town','state'))) c`,
    )
    .bind(JSON.stringify(some), states ? JSON.stringify(states) : null)
    .all<Match & { only: number }>();
  // "Clear lake Florida" isn't about Lake County.
  return results.filter((c) => ((c.only || /['’]s /.test(c.name)) && c.population >= LARGE) || (states && (words || !isWord(c.term))));
}
/** Those counties among the places. The county is what "Arlington" means in Virginia, and not a spot in it without a government. Who
    teaches there is known by that spot, so it stays for a question about schools. */
const withCounties = (rows: Match[], counties: Match[], schools: boolean) => {
  const both = (a: Match, b: Match) => a.id === b.id && a.term === b.term;
  return schools
    ? [...rows, ...counties.filter((c) => !rows.some((r) => both(c, r)))]
    : [...counties, ...rows.filter((r) => !counties.some((c) => both(c, r)))];
};
function short({ id, name, kind, county, area, really }: Match | (Place & { really?: string })): Place {
  if (!area) return { id, name, kind, county };
  return { id, name, kind: really ?? kind, ...(really !== "county" && { county }), area };
}

const districtTypes = new Set(
  "water sewer sanitary utility municipal transportation transit airport rescue fire protection mosquito control irrigation conservation port authority parks recreation rapid ferry health hospital library power public district drainage waste housing".split(
    " ",
  ),
);

/** Who does one job, by the last words of its name. */
const UNIT =
  /\b((?:hospital|health|fire|water|sewer|sanitary|library|park|transit|port|airport|utility|drainage|flood control|housing|irrigation|cemetery|ambulance|emergency services|improvement|toll road) (?:district|authority))\b/;

async function districtNames(db: D1Database, text: string, state?: string): Promise<Resolution | undefined> {
  const words = text.trim().split(" ");
  if (!words.some((w) => districtTypes.has(w))) return;
  const parts = words.filter(
    (w) => w.length > 2 && !weak.has(w) && (districtTypes.has(w) || directions.has(w) || isName(w)),
  );
  const anchor = parts.find((w) => !directions.has(w) && !districtTypes.has(w));
  if (!anchor || parts.length < 3) return;
  // "Dallas spends on fire protection" isn't the name of a district there: in a name the words stand side by side.
  const from = words.indexOf(anchor), last = words.findLastIndex((w) => parts.includes(w));
  if (words.slice(from, last).some((w) => weak.has(w) && !/^(?:of|the|and|for)$/.test(w))) return;
  // D1 refuses a LIKE pattern over 50 bytes, and the words of a long question make one. So the words are matched here.
  const { results } = await db
    .prepare(columns + "n.term=? AND (? IS NULL OR p.state=?) ORDER BY p.population DESC LIMIT 2000")
    .bind("@" + anchor, state ?? null, state ?? null)
    .all<Match>();
  const inOrder = (name: string) => {
    let from = 0;
    return parts.every((w) => {
      const at = name.indexOf(w, from);
      from = at + w.length;
      return at >= 0;
    });
  };
  const choices = results.filter((p) => inOrder(p.name.toLowerCase()));
  if (!choices.length) return;
  const places = choices.slice(0, 8).map(short);
  return {
    places,
    terms: parts,
    ...(places.length > 1 && {
      missing: "Several districts fit this name. Which district and state do you mean?",
    }),
  };
}

function distance(a: string, b: string) {
  let row = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i++) {
    const prev = row;
    row = [i];
    for (let j = 1; j <= b.length; j++)
      row.push(Math.min(row[j - 1] + 1, prev[j] + 1, prev[j - 1] + Number(a[i - 1] !== b[j - 1])));
  }
  return row[b.length];
}

/** "Springfeild": two letters that changed places are one mistake. */
const swapped = (a: string, b: string) => a.length === b.length && [...a].some((_, i) => a.slice(0, i) + a[i + 1] + a[i] + a.slice(i + 2) === b);

async function similar(
  db: D1Database,
  words: string[],
  state?: string,
  atLeast = 0,
  /** Words at the edge of a short question, such as "police cincinatti". Only a large city is close enough. */
  alone = new Set<string>(),
) {
  const terms = words
    .filter((w) => /^[a-z]{5,32}$/.test(w) && !common.has(w) && !weak.has(w) && !vocabulary.has(w))
    .slice(0, 5);
  if (!terms.length) return [];
  const close = await near(2);
  // "Tuledo, Ohio": with a state there are few names, so then only the first letter has to be right.
  return close.length || !state ? close : near(1);

  async function near(letters: number) {
    const groups = await Promise.all(
      terms.map((t) => {
        const prefix = t.slice(0, letters);
        const where = (people: string) =>
          `n.term>=? AND n.term<? AND p.kind IN ('city','town','state','county') AND (? IS NULL OR p.state=?) AND length(n.term) BETWEEN ? AND ? AND (p.kind='state' OR ${people}>=?) ORDER BY ${people} DESC LIMIT 100`;
        const given = [
          prefix,
          prefix + "~",
          state ?? null,
          state ?? null,
          t.length - 2,
          t.length + 2,
          alone.has(t) ? 100_000 : atLeast,
        ];
        return db.batch<Row>([
          db.prepare(columns + where("p.population").replace(",'county')", ")")).bind(...given),
          db.prepare(areas + where("n.people")).bind(...given),
        ]);
      }),
    );
    return groups
      .flatMap(([own, without], i) =>
        [...own.results, ...without.results.map(asArea)].map((p) => ({
          ...p,
          d: distance(terms[i], p.term),
          word: terms[i],
        })),
      )
      .filter((p) => p.d <= (p.word.length >= 7 || p.term.startsWith(p.word) ? 2 : 1))
      .sort((a, b) => a.d - b.d || b.population - a.population)
      .filter((p, i, a) => a.findIndex((r) => r.id === p.id) === i)
      .slice(0, 6);
  }
}

/** The districts that cover nearly all of a town, or share about 1,000 people or more with it. The one with the most of its
    land comes first. From registry/evidence/town-schools.tsv. Nothing at all means that the table isn't here, and then nobody
    knows who teaches in any town. Any other trouble is an error. */
export async function teachIn(db: D1Database, town: string): Promise<Match[] | undefined> {
  const list = await db
    .prepare("SELECT schools FROM town_schools WHERE id=?")
    .bind(town)
    .first<string>("schools")
    .catch((error: unknown) => {
      if (/no such table/.test(String(error))) return undefined;
      throw error;
    });
  if (list === undefined) return;
  if (!list) return [];
  const ids = list.split(" ").map((s) => `${town.split("/")[0]}/schools/${s}`);
  const { results } = await db
    .prepare(
      "SELECT '' term,id,name,kind,population,county FROM places WHERE id IN (SELECT value FROM json_each(?)) AND active=1",
    )
    .bind(JSON.stringify(ids))
    .all<Match>();
  return results.sort((a, b) => ids.indexOf(a.id) - ids.indexOf(b.id));
}
/** A city whose schools are part of the city has their students in its own numbers. */
const runsItsSchools = (db: D1Database, id: string) =>
  db
    .prepare(
      "SELECT 1 one FROM figures WHERE place=(SELECT pk FROM places WHERE id=?) AND measure=(SELECT pk FROM measures WHERE id='us/services-schools/students') LIMIT 1",
    )
    .bind(id)
    .first("one");

/** The school districts somebody means by a city's name: its own, one with a longer name, or the county's. */
async function districtsOf(
  db: D1Database,
  first: Match,
  pool: Match[],
  query: string,
  state?: string,
): Promise<Resolution | undefined> {
  // "Miami schools" is a name too. The city in it is Miami.
  const best = { ...first, term: first.term.replace(/ (?:public )?(?:schools?|school district)$/, "") };
  // Philly's schools are kept under Philadelphia's name.
  if (first.kind === "city" && !first.area && !normalize(first.name).includes(best.term))
    best.term = normalize(first.name);
  // Davis Joint Unified and Kansas City 33 are what people call the Davis schools and the Kansas City schools.
  const { results: longer } = await db
    .prepare(
      columns +
        "n.term>=? AND n.term<? AND +p.kind='school' AND (? IS NULL OR p.state=?) ORDER BY +p.population DESC LIMIT 60",
    )
    .bind(best.term + " ", best.term + " ~", state ?? null, state ?? null)
    .all<Match>();
  const named = [
    ...pool.filter((p) => p.kind === "school" && [best.term, first.term].includes(p.term)),
    ...longer.filter((p) => {
      const rest = p.term.slice(best.term.length + 1);
      // Denver is its own county, and its schools are Denver County's.
      const alone = pool.some(
        (c) =>
          c.kind === "city" && c.term === best.term && !c.county && c.id.split("/")[0] === p.id.split("/")[0],
      );
      return tail.test(rest) || (alone && /^county(?: (?:public )?school.*)?$/.test(rest));
    }),
  ]
    .filter((p, i, a) => a.findIndex((o) => o.id === p.id) === i)
    .sort((a, b) => b.population - a.population);
  const places = named.filter((p) => p.population * 100 > named[0].population).slice(0, 6);
  let city = pool
    .filter((p) => ["city", "town"].includes(p.kind) && (p.term === best.term || p.id === first.id))
    .sort((a, b) => b.population - a.population)[0];
  // "Lakewood schools" is the name of one district and what the people of another Lakewood say.
  if (!city && first.kind === "school" && best.term !== first.term)
    city = (
      await db
        .prepare(
          columns +
            "n.term=? AND +p.kind IN ('city','town') AND +p.state=? ORDER BY +p.population DESC LIMIT 1",
        )
        .bind(best.term, first.id.split("/")[0])
        .all<Match>()
    ).results[0];
  const home = city?.id.split("/")[0];
  const called = city?.area?.name ?? city?.name;
  const said = ` ${normalize(query)} `;
  // "Lakewood School District" and "Bethany Public Schools" are names, and not a question about whoever teaches in the city.
  const byName =
    named.some((p) => said.includes(` ${normalize(p.name)} `)) ||
    new RegExp(` ${best.term} (?:\\w+ ){0,3}(?:school district|isd|usd) `).test(said);
  const teach = city && !city.area && !byName ? await teachIn(db, city.id) : [];
  // Without the table there is no other rule. The largest district of a county once gave Naperville the schools of Chicago.
  if (!teach && !(await runsItsSchools(db, city.id)))
    return {
      places: [],
      missing: `We don’t know which school district covers ${called}. Give the district’s name and its state.`,
      city: city.id,
    };
  let known = false;
  if (teach?.length && !(await runsItsSchools(db, city.id))) {
    const near = named.filter((p) => p.id.startsWith(home + "/"));
    // Nobody counts the people in Billings's own district, so it isn't on the list.
    const theirs = near.filter(
      (p) =>
        teach.some((t) => t.id === p.id && p.population * 3 > city.population) ||
        (!p.population && [best.term, first.term].includes(p.term)),
    );
    // "Lakewood schools" can be the district of that name in another corner of the state.
    const namesake =
      said.includes(` ${best.term} schools `) || said.includes(` ${best.term} public schools `);
    const strangers = near.filter((p) => !theirs.includes(p) && !teach.some((t) => t.id === p.id));
    known = theirs.length > 0 && !strangers.length;
    if (!known && (theirs.length || (teach.length === 1 && !(namesake && strangers.length)))) {
      const [one, ...more] = theirs.length ? theirs : teach;
      return {
        places: [one, ...more, ...(namesake ? strangers : [])].slice(0, 6).map(short),
        // Without its state, a small town isn't the only one of its name.
        ...(!more.length &&
          !(namesake && strangers.length) &&
          (state || city.population >= 25_000) && { sure: true }),
        ...(!theirs.length && {
          runs: { city: best.term, id: city.id, say: `The schools in ${called} are part of ${one.name}.` },
        }),
      };
    }
    if (!known) {
      const all = [...teach, ...(namesake ? strangers : [])].slice(0, 6);
      const names = (list: Match[], or: string) =>
        list.map((p, i) => (i ? (i < list.length - 1 ? ", " : ` ${or} `) : "") + p.name).join("");
      return {
        places: all.map(short),
        missing: all.some((p) => strangers.includes(p))
          ? `${names(strangers, "and")} ${strangers.length > 1 ? "have" : "has"} that name. The schools in the city of ${called} are part of ${names(teach, "or")}. Which one do you mean?`
          : `More than one school district teaches in ${called}: ${names(all, "and")}. Which one do you mean?`,
        city: city.id,
      };
    }
  }
  if (
    !known &&
    // Where counties run the schools, a town on no district's list goes to its county's.
    (city?.area || city?.population >= 25_000 || (city && !teach?.length && runsSchools.has(home ?? ""))) &&
    !named.some(
      (p) =>
        p.id.startsWith(home + "/") &&
        // Billings runs its own, and nobody counts the people in it.
        (p.population * 3 > city.population || (!p.population && p.term === best.term)),
    )
  ) {
    // Las Vegas goes to Clark County's schools, Charlotte's are the county's own, and Richmond runs its schools itself.
    const system = await db
      .prepare(
        `WITH home AS (SELECT id,population FROM places WHERE id IN (SELECT value FROM json_each(?1)) ORDER BY population DESC LIMIT 1),
        counted AS (SELECT DISTINCT place FROM figures WHERE measure=(SELECT pk FROM measures WHERE id='us/services-schools/students') AND place IN (SELECT pk FROM places WHERE id=?2 OR id=(SELECT id FROM home)))
        SELECT p.id,p.name,p.kind,p.population,p.county FROM places p LEFT JOIN home ON 1
        WHERE p.pk IN (SELECT pk FROM places WHERE id=?2 OR id=(SELECT id FROM home) UNION ALL SELECT pk FROM places WHERE ?5 AND state=?3 AND kind='school') AND +p.state=?3 AND p.active=1 AND (
          p.id=?2 AND p.pk IN (SELECT place FROM counted)
          OR ?5 AND p.kind='school' AND p.county=home.id AND p.population*10>=home.population*9
          OR ?4 AND p.id=home.id AND p.pk IN (SELECT place FROM counted)) ORDER BY p.id=?2 DESC,p.kind='school' DESC,p.population DESC LIMIT 1`,
      )
      .bind(
        JSON.stringify([mainCounty(city.id, city.county ?? "") ?? ""]),
        city.area ? "" : city.id,
        home,
        runsSchools.has(home) ? 1 : 0,
        // A name without a government is on no list of towns. Where one district is the whole county, it is theirs.
        city.area ? 1 : 0,
      )
      .first<Match>();
    if (system) {
      // Asheville's own schools are counted inside Buncombe County's.
      const own =
        system.kind === "county"
          ? await db
              .prepare(
                `SELECT DISTINCT category FROM figures WHERE place=(SELECT pk FROM places WHERE id=?) AND measure=(SELECT pk FROM measures WHERE id='us/services-schools/students') AND category LIKE ? LIMIT 1`,
              )
              .bind(system.id, starting(called))
              .first<string>("category")
          : undefined;
      return {
        places: [system, ...places].slice(0, 4).map(short),
        sure: true,
        ...((system.id !== city.id || city.area) && {
          runs: {
            city: best.term,
            id: city.id,
            say: own
              ? `The schools in ${called} are ${own}.`
              : system.kind === "school"
                ? `The schools in ${called} are part of ${system.name}.`
                : `${system.name} runs the schools in ${called}.`,
          },
        }),
      };
    }
    const known = SCHOOLS_OF[city.id];
    const district =
      known &&
      (await db
        .prepare(
          columns
            .replace("n.term,", "'' term,")
            .replace("name_index n JOIN places p ON p.id=n.id", "places p") + "p.id=?",
        )
        .bind(known)
        .first<Match>());
    if (district)
      return {
        places: [short(district)],
        sure: true,
        runs: { city: best.term, say: `The schools in ${called} are part of ${district.name}.` },
      };
    if (city.area || city.population >= 100_000)
      return {
        places: places.slice(0, 4).map(short),
        missing: `We don’t know which school district you mean in ${called}. Give the district’s name and its state.`,
        city: city.id,
      };
  }
  if (places.some((p) => p.term !== best.term) && places[0].population >= best.population / 20)
    return { places: places.map(short) };
}

const SMALL = 10_000;
/** What helps to choose between places of one name: the place somebody was on, and the state they are in. */
/** Towns that are written far from how they are said. */
const SPOKEN: Record<string, Record<string, string>> = { ma: { wooster: "worcester", woster: "worcester", wooste: "worcester", wuster: "worcester", woostah: "worcester", wusta: "worcester", gloster: "gloucester", glosta: "gloucester", lester: "leicester" } };
const KIND = /^(?:township|twp|town|borough|boro|village|city)$/;
/** The towns that may be named right before a county: "Washington Township, Morris County", "City of Springfield, Greene County", "Chester,
    Morris County". Every way to cut the words in two, because either name can be of several words. */
export function townsInCounty(asked: string): { town: string; kind?: string; county: string; after: string }[] {
  const words = normalize(asked).split(" "), at = words.findIndex((w, i) => i > 1 && /^(?:county|parish|co|cnty|cty)$/.test(w)), all: ReturnType<typeof townsInCounty> = [];
  for (let k = 1; at > 0 && k <= 3 && at - k > 0; k++) {
    let end = at - k;
    if (end > 1 && /^(?:in|of)$/.test(words[end - 1])) end--;
    const last = KIND.test(words[end - 1]) ? words[end - 1] : undefined;
    for (let n = 1; n <= 4 && end - (last ? 1 : 0) - n >= 0; n++) {
      const from = end - (last ? 1 : 0) - n, town = words.slice(from, from + n).join(" "), first = words[from - 1] === "of" && KIND.test(words[from - 2] ?? "") ? words[from - 2] : undefined;
      all.push({ town, kind: last ?? first, county: `${words.slice(at - k, at).join(" ")} ${words[at] === "parish" ? "parish" : "county"}`, after: words.slice(at + 1).join(" ") });
    }
  }
  return all;
}
/** Of forty towns called Washington, the one in the county that somebody typed. Nobody who writes both means the county. */
async function inItsCounty(db: D1Database, asked: string): Promise<Resolution | undefined> {
  // Flushing is a town in Genesee County, and a word. With a comma after it, it is the town.
  const comma = asked.toLowerCase().split(",").slice(0, -1).map((part) => ` ${normalize(part)}`);
  const ways = townsInCounty(asked).filter((w) => w.kind || (!weak.has(w.town) && !isWord(w.town)) || comma.some((part) => part.endsWith(` ${w.town}`)));
  if (!ways.length) return;
  const terms = ways.flatMap((w) => [w.town, ...(w.kind ? [`${w.town} ${ofKind(w.kind)}`] : [])]), state = stateIn(ways[0].after)?.code ?? stateNamed(ways[0].after.split(" ")[0]);
  const rows = await matching(db, "n.term IN (SELECT value FROM json_each(?)) AND +p.kind IN ('city','town') AND p.county IS NOT NULL", [JSON.stringify([...new Set(terms)])]);
  const fits = ways.flatMap((w) => rows.filter((p) => {
    const kind = w.kind && ofKind(w.kind);
    return (p.term === w.town || p.term === `${w.town} ${kind}`) && (p.county ?? "").split("|").some((c) => c.endsWith(`/${w.county.replaceAll(" ", "-")}`)) && (!state || p.id.startsWith(state + "/")) && (!/^town/.test(kind ?? "") || p.kind === "town");
  }).map((p) => ({ p, w })));
  const long = Math.max(...fits.map(({ p }) => p.term.length));
  const best = fits.filter(({ p }, i) => p.term.length === long && fits.findIndex((o) => o.p.id === p.id && o.p.term === p.term) === i);
  if (!best.length) return;
  const one = best.length === 1, [{ p, w }] = best;
  // "New Albany-Floyd County Consolidated Schools" is the name of a district.
  const whole = `${w.town} ${w.county}`;
  if (SCHOOL.test(asked) && (await matching(db, "n.term>=? AND n.term<? AND +p.kind='school'", [whole, whole + "~"])).length) return;
  return { places: best.map((b) => short(b.p)), terms: [p.term, w.county, ...(state ? [state] : [])], said: asked, by: "state", sure: one, ...(one && { clear: true }) };
}
export type Hint = { place?: string; state?: string };
/** "A splash pad for kids" isn't about their schools. */
const learning = "read|reading|learn\\w*|grades?|class\\w*|graduat\\w*|tests?|scores?|behind|smart|doing";
const SCHOOL = new RegExp(
  `\\b(?:schools?|students?|math|superintendent|pupils?|teachers?|enrollment|isd)\\b|\\b(?:per|each|a) kid\\b|\\bkids\\b.*\\b(?:${learning})\\b|\\b(?:${learning})\\b.*\\bkids\\b`,
  "i",
);

const compass: Record<string, string> = {
  n: "north",
  s: "south",
  e: "east",
  w: "west",
  no: "north",
  so: "south",
  mc: "mc",
};
/** "N Las Vegas" and "So. San Francisco" are cities of their own. Only a name that is in the list is written out, so "s main st"
    and "vitamin e" stay as they are. */
async function writtenOut(db: D1Database, asked: string): Promise<string> {
  const found = [
    ...asked.matchAll(
      /(?<![\p{L}\d'’.])(?:([nsew]|mc)(?:\.\s*|\s+)|(no|so)\.\s*)(?=(\p{L}{2,}(?:\.?\s+\p{L}+){0,2}))/giu,
    ),
  ].slice(0, 3);
  if (!found.length) return asked;
  const names = found.map((m) => {
    const words = normalize(m[3]).split(" ");
    const way = compass[(m[1] ?? m[2]).toLowerCase()];
    const glue = way === "mc" ? "" : " ";
    return { m, way: way + glue, terms: words.map((_, i) => way + glue + words.slice(0, i + 1).join(" ")) };
  });
  const { results } = await db
    .prepare(
      "SELECT DISTINCT n.term FROM name_index n JOIN places p ON p.id=n.id WHERE n.term IN (SELECT value FROM json_each(?)) AND p.active=1 AND p.kind IN ('city','town','county')",
    )
    .bind(JSON.stringify(names.flatMap((n) => n.terms)))
    .all<{ term: string }>();
  const known = new Set(results.map((r) => r.term));
  let out = asked;
  for (const { m, way, terms } of names.reverse()) {
    const term = terms.findLast((t) => known.has(t));
    const rest =
      term &&
      normalize(asked.slice(m.index + m[0].length))
        .slice(term.length - way.length)
        .split(" ")[0];
    if (
      term &&
      !/^(?:st|street|ave|avenue|rd|road|blvd|dr|drive|ln|lane|way|court|hwy|pkwy)$/.test(rest ?? "")
    )
      out = out.slice(0, m.index) + way + out.slice(m.index + m[0].length);
  }
  return out;
}

/** These stand beside any name: "Denver city council", "Akron police", "Austin schools". */
const partOfAny =
  /^(?:the|of|city|town|village|county|township|borough|parish|state|schools?|district|police|park|center)$/;
const kindWords: Record<string, string> = {
  twp: "township",
  twsp: "township",
  township: "township",
  boro: "borough",
};
const ofKind = (word: string) => kindWords[word] ?? (/^co|^c[nt]/.test(word) ? "county" : word);
/** "Barbour Co., Alabama", "Upper Dublin Twp" and "township of Alton" as the list has them, when it does. "Boulder Co" can be
    in Colorado, so without a state after it that stays. */
async function kindsOut(db: D1Database, asked: string): Promise<string> {
  const word = String.raw`\p{L}[\p{L}'’.-]*`;
  // The words before each of them, one by one, because "Weld Co. CO" has two.
  const after = [
    ...asked.matchAll(/(?<=[\p{L}'’.-]\s+)(twp|twsp|co|cnty|cty|boro)(\.?)(?![\p{L}\d'’])/giu),
  ].map((m) => ({
    m,
    said: new RegExp(`(?:${word}\\s+){1,4}$`, "u").exec(asked.slice(0, m.index))?.[0] ?? "",
  }));
  const before = [
    ...asked.matchAll(
      new RegExp(
        `(?<![\\p{L}\\d])(township|twp|county|borough|boro)\\.?\\s+of\\s+(${word}(?:\\s+${word}){0,3})`,
        "giu",
      ),
    ),
  ];
  // "Oakland Borough, New Jersey" is called Oakland there.
  const boroughs = [
    ...asked.matchAll(
      new RegExp(
        `((?:${word}\\s+){1,4})boro(?:ugh)?\\b\\.?(?=,?\\s+(?:in\\s+)?(?:(n\\.?j\\b|new jersey)|(p\\.?a\\b|penn)|(c\\.?t\\b|conn)))`,
        "giu",
      ),
    ),
  ]
    .slice(0, 2)
    .map((m) => {
      const words = normalize(m[1]).split(" ");
      const names = words.map((_, i) => words.slice(i).join(" "));
      return {
        m,
        state: m[2] ? "nj" : m[3] ? "pa" : "ct",
        names,
        terms: names.flatMap((n) => [`${n} borough`, `${n} boro`]),
      };
    });
  if (!after.length && !before.length && !boroughs.length) return asked;
  const ends = after.slice(0, 4).map(({ m, said }) => {
    const words = normalize(said).split(" ");
    const kind = ofKind(m[1].toLowerCase());
    const names = words.map((_, i) => words.slice(i).join(" "));
    // "County of Jefferson CO" has said what kind of place it is.
    const [, whole] = /\b(?:county|cnty|cty) of (.+)$/.exec(words.join(" ")) ?? [];
    return { m, kind, names, terms: names.map((n) => `${n} ${kind}`), whole };
  });
  const starts = before.slice(0, 3).map((m) => {
    const words = m[2].split(/\s+/);
    const kind = ofKind(m[1].toLowerCase());
    return {
      m,
      kind,
      words,
      terms: words.map((_, i) => `${normalize(words.slice(0, i + 1).join(" "))} ${kind}`),
    };
  });
  const wanted = [
    ...ends.flatMap((e) => [...e.terms, ...e.names]),
    ...starts.flatMap((s) => s.terms),
    ...boroughs.flatMap((b) => [...b.names, ...b.terms]),
  ];
  // Some districts have such a word in their own name: County of Woodford School, and Washington Co. Schools.
  const spans = SCHOOL.test(asked)
    ? [...ends, ...starts].map(({ m }) => {
        const [back, on] = [asked.slice(0, m.index), asked.slice(m.index)].map((x) =>
          normalize(x).split(" "),
        );
        const from = (b: number, n: number) => [...(b ? back.slice(-b) : []), ...on.slice(0, n)].join(" ");
        return { m, terms: [0, 1, 2].flatMap((b) => [2, 3, 4, 5, 6, 7, 8].map((n) => from(b, n))) };
      })
    : [];
  const own = spans.length
    ? new Set(
        (
          await db
            .prepare(
              "SELECT n.term FROM name_index n JOIN places p ON p.id=n.id WHERE n.term IN (SELECT value FROM json_each(?)) AND p.active=1 AND p.kind='school'",
            )
            .bind(JSON.stringify(spans.flatMap((s) => s.terms)))
            .all<{ term: string }>()
        ).results.map((r) => r.term),
      )
    : new Set<string>();
  const named = new Set(spans.filter((s) => s.terms.some((t) => own.has(t))).map((s) => s.m));
  const { results } = wanted.length
    ? await db
        .prepare(
          `SELECT n.term,p.state FROM name_index n JOIN places p ON p.id=n.id WHERE n.term IN (SELECT value FROM json_each(?1)) AND p.active=1 AND p.kind IN ('city','town','county')
          UNION SELECT a.term,p.state FROM areas a JOIN places p ON p.id=a.id WHERE a.term IN (SELECT value FROM json_each(?1))`,
        )
        .bind(JSON.stringify(wanted))
        .all<{ term: string; state: string }>()
    : { results: [] };
  const known = new Set(results.map((r) => r.term));
  const inState = new Set(results.map((r) => `${r.state} ${r.term}`));
  const edits: { from: number; to: number; text: string }[] = [];
  for (const { m, kind, terms, names, whole } of ends) {
    if (named.has(m) || !terms.some((t) => known.has(t))) continue;
    const state = stateNext(asked.slice(m.index + m[0].length));
    if (m[1].toLowerCase() === "co" && !state) {
      // Boulder is in Colorado, and nothing there is called Baltimore. "Power co" is a company.
      if (names.some((n) => inState.has(`co ${n}`)) || (whole && inState.has(`co ${whole} county`))) {
        if (!m[2]) edits.push({ from: m.index, to: m.index + m[0].length, text: "Colorado" });
        continue;
      }
      if (!m[2] && names.some((n) => isWord(n) && known.has(`${n} county`))) continue;
    }
    edits.push({ from: m.index, to: m.index + m[0].length, text: kind });
  }
  for (const { m, kind, words, terms } of starts) {
    const n = terms.findLastIndex((t) => known.has(t)) + 1;
    if (!n || named.has(m)) continue;
    const name = words.slice(0, n).join(" ");
    const length =
      m[0].length - m[2].length + m[2].match(new RegExp(`^(?:\\S+\\s*){${n}}`))![0].trimEnd().length;
    const end = /[,.?!]+$/.exec(name)?.[0] ?? "";
    edits.push({
      from: m.index,
      to: m.index + length,
      text: `${name.slice(0, name.length - end.length)} ${kind}${end}`,
    });
  }
  for (const { m, state, names, terms } of boroughs) {
    if (terms.some((t) => inState.has(`${state} ${t}`)) || !names.some((n) => inState.has(`${state} ${n}`)))
      continue;
    const from = m.index + m[1].trimEnd().length;
    if (!edits.some((e) => e.to > from)) edits.push({ from, to: m.index + m[0].length, text: "" });
  }
  let out = asked;
  for (const { from, to, text } of edits.sort((a, b) => b.from - a.from))
    out = out.slice(0, from) + text + out.slice(to);
  return out;
}

/** In California a school district is "Oakland Unified", without the words "school district". */
async function unified(db: D1Database, asked: string): Promise<string> {
  const m = /(?<![\p{L}\d])((?:\p{L}[\p{L}'’.-]*\s+){1,3})unified(?!\s+(?:schools?|government|district|port|command)|[\p{L}\d])/iu.exec(asked);
  if (!m) return asked;
  const words = m[1].trim().split(/\s+/);
  for (let i = 0; i < words.length; i++) {
    const name = `${normalize(words.slice(i).join(" "))} unified`;
    const { results } = await db
      .prepare("SELECT DISTINCT p.id,p.name,s.name whole FROM name_index n CROSS JOIN places p ON p.id=n.id CROSS JOIN places s ON s.id=p.state WHERE n.term>=? AND n.term<? AND p.kind='school' AND p.active=1 LIMIT 2")
      .bind(name, name + "~")
      .all<{ name: string; whole: string }>();
    if (results.length !== 1) continue;
    const from = m.index + words.slice(0, i).join(" ").length + (i ? 1 : 0), after = asked.slice(m.index + m[0].length);
    return `${asked.slice(0, from)}${results[0].name}${stateNext(after) ? "" : `, ${results[0].whole},`}${after}`;
  }
  return asked;
}
/** "Pueblo d60", "Colorado Springs D11" and "Wichita USD 259" are districts by the number that people there use. */
async function byNumber(db: D1Database, asked: string): Promise<string> {
  const m =
    /(?<![\p{L}\d])((?:\p{L}[\p{L}'’.-]*\s+){1,3})(?:d|sd|usd|isd|cusd)[ -]?(\d{1,4})(?![\p{L}\d])/iu.exec(
      asked,
    );
  if (!m) return asked;
  const words = m[1].trim().split(/\s+/);
  for (let i = 0; i < words.length; i++) {
    const name = normalize(words.slice(i).join(" "));
    const { results } = await db
      .prepare(
        "SELECT DISTINCT p.id,p.name,s.name whole FROM name_index n CROSS JOIN places p ON p.id=n.id CROSS JOIN places s ON s.id=p.state WHERE n.term>=? AND n.term<? AND p.kind='school' AND p.active=1 AND p.name LIKE ? LIMIT 2",
      )
      .bind(name + " ", name + " ~", `% ${m[2]}`)
      .all<{ name: string; whole: string }>();
    if (results.length !== 1) continue;
    const from = m.index + words.slice(0, i).join(" ").length + (i ? 1 : 0);
    if (stateNext(asked.slice(m.index + m[0].length))) return asked;
    return `${asked.slice(0, from)}${results[0].name}, ${results[0].whole},${asked.slice(m.index + m[0].length)}`;
  }
  return asked;
}

export async function locate(
  db: D1Database,
  asked: string,
  browse = false,
  hint?: Hint,
  /** The rest of a question whose ZIP code or school is set aside. It isn't looked at for another one, so this ends. */
  rest = false,
): Promise<Resolution> {
  // Lewis & Clark is in the list with its "and", and "Washington Township's police" isn't about the state.
  asked = await unified(db, await byNumber(db, await kindsOut(db, await writtenOut(db, asked.replace(/ & /g, " and ").replace(/\b(township|twp)['’]s\b/gi, "$1")))));
  const theirs = browse || rest ? undefined : await inItsCounty(db, asked);
  if (theirs) return theirs;
  const input = asked.trim().toLowerCase();
  // After an answer about the Navajo Nation, "the nation" isn't the country.
  const theNation = !rest && hint?.place?.startsWith("tribes/") && /\b(?:the|our|this|my) (?:nation|tribe|reservation|rez)\b/i.test(asked) ? await db.prepare("SELECT id,name,kind,county FROM places WHERE id=? AND active=1").bind(hint.place).first<Place>() : undefined;
  if (theNation) return { places: [theNation], terms: ["the nation"], said: asked, sure: true, by: "place" };
  const nation = rest ? undefined : await nationIn(db, asked);
  if (nation) return nation;
  const id = input.match(/(?:^|\s)((?:[a-z]{2}|tribes)(?:\/[a-z0-9-]+)+)(?=$|[\s,.:?])/i)?.[1];
  if (id || /^[a-z]{2}$/.test(input)) {
    const p = await db
      .prepare("SELECT id,name,kind,county FROM places WHERE id=?")
      .bind(id ?? input)
      .first<Place>();
    if (p || id) return { places: p ? [p] : [], terms: [normalize(id ?? input)] };
  }
  // Rutland City, Vermont, is the city. Its school district is meant when the question is about schools or says district.
  const ofSchools = SCHOOL.test(asked) || browse;
  const { query, explicit, strange } = await spelledOut(asked, async (terms, states) =>
    withCounties(
      ...(await Promise.all([
        matching(
          db,
          // The + keeps SQLite from starting with every place of the state.
          "n.term IN (SELECT value FROM json_each(?)) AND +p.state IN (SELECT value FROM json_each(?)) AND +p.kind NOT IN ('state','country')",
          [JSON.stringify(terms), JSON.stringify(states)],
        ),
        bareCounties(db, terms, states),
      ])),
      ofSchools,
    ).filter(
      (p) => p.kind !== "school" || ofSchools || /\b(?:schools?|district|unified|\w*sd|\w*ps)\b/.test(p.term),
    ),
  );
  // The state that somebody typed counts, also when the town before it is misspelled. "Wooster mass" isn't in Ohio.
  if (strange && !browse) {
    const said = SPOKEN[strange.state]?.[strange.word] ?? strange.word;
    const close = await similar(db, [said], strange.state, 1000), [best, next] = close;
    // Berkley is in Michigan, so it is a name. Any other word has to be nearly right, and the town of some size.
    const slip = best && !best.area && best.population >= 5000 && (best.d < 2 || said.length > 8 || swapped(said, best.term));
    if (best && (slip || (await matching(db, "n.term=? AND +p.kind IN ('city','town')", [said])).length)) {
      const sure = !best.d || !next || best.d < next.d || best.population > 5 * next.population;
      return { places: (best.d ? close : close.slice(0, 1)).map(short), terms: [strange.word, normalize(strange.full)], said: query, ...(sure ? { correction: strange.word, ...(best.d > 1 && strange.word.length < 9 && { loose: true }) } : { missing: "Several names are close. Which place did you mean?" }) };
    }
  }
  // "Is Lincoln Elementary in Mesa a good school" is about Mesa.
  const one = browse || rest ? undefined : oneSchool(asked);
  // Central High, Oklahoma, is a town.
  if (
    one &&
    !explicit.some(
      (e) =>
        ` ${normalize(asked.slice(one.start, one.end))} `.includes(` ${e.term} `) ||
        e.term.startsWith(normalize(asked.slice(one.start, one.end))),
    )
  ) {
    const without = `${asked.slice(0, one.start)}school${asked.slice(one.end)}`;
    const found = await locate(db, without, false, hint, true);
    if (found.places.length || found.missing) return { ...found, school: true };
    const [first] = asked.slice(one.start, one.end).split(" ");
    const maybe = (await locate(db, first, false, hint, true)).places;
    const towns = maybe.filter((p) => p.kind === "city" || p.kind === "town").slice(0, 6);
    return { places: [], said: without, school: true, ...(towns.length && { maybe: towns }) };
  }
  const zip = rest ? undefined : (zipIn(query) ?? (browse ? undefined : zipSomewhere(query)));
  if (zip) {
    const area = await zipAreas(db, zip);
    const towns = area.places.filter((p) => p.kind !== "county");
    // A name with its state beside it is what somebody typed on purpose: "Columbus, OH 43215".
    if (explicit.length || area.places.length || zipIn(query)) {
      const others = query.replace(/\b(?:zip ?(?:code)?\s*)?\d{5}(?:-\d{4})?\b/gi, " ");
      const named = /[a-z]{2}/i.test(others) ? await locate(db, others, browse, hint, true) : undefined;
      if (explicit.length && named?.places.length) return { ...named, said: query };
      // Any other name counts only when the ZIP code is there, too. "On my block 80204" isn't about Black, Alabama.
      const same = named?.correction ? undefined : area.places.find((p) => named?.places[0]?.id === p.id);
      if (same || (browse && named?.places.length && !named.correction && !area.places.length))
        return { ...named!, by: "zip", sure: true, missing: undefined, said: others };
      return {
        places: area.places.slice(0, 8),
        terms: [zip],
        said: query,
        ...(area.alone || (!browse && normalize(asked) !== zip && towns.length === 1)
          ? { sure: true, by: "zip" as const }
          : { missing: area.say }),
      };
    }
  }
  const prefix = query.split(":")[0];
  if (query.includes(":") && prefix.trim()) {
    const place = await locate(db, prefix, browse, hint);
    if (place.places.length || place.missing) return place;
  }
  const subjectQuery = query.replace(
    /\b(?:gov\.?|governor|senator|rep\.?|representative|president)\s+(?!of\b)[a-z'-]+/gi,
    " ",
  );
  const keys = phrases(subjectQuery, browse);
  // "Salt Lake City's budget" is about Salt Lake City.
  const bare = subjectQuery.replace(/(?<=\p{L})['’]s(?!\p{L})/gu, "");
  if (bare !== subjectQuery) keys.push(...phrases(bare, browse));
  if (subjectQuery !== query) keys.push(...phrases(query, browse).filter((k) => k.includes(" ")));
  const possible = withCounties(
    ...(await Promise.all([
      matching(
        db,
        "n.term IN (SELECT value FROM json_each(?))",
        [JSON.stringify(keys)],
        " ORDER BY length(n.term) DESC,p.population DESC LIMIT 220",
        " ORDER BY length(n.term) DESC,n.people DESC LIMIT 100",
      ),
      bareCounties(db, keys),
    ])),
    ofSchools,
  ).sort((a, b) => b.term.length - a.term.length || b.population - a.population);
  const text = " " + normalize(query) + " ";
  const all = tokens(query);
  const grades = new Map<string, number>();
  const byItself = (p: Match) => {
    const key = p.id + " " + p.term;
    const had = grades.get(key);
    if (had !== undefined) return had;
    const grade = evidence(all, query, p);
    grades.set(key, grade);
    return grade;
  };
  // "Chandler or Gilbert": two names side by side make each other names. One of them has to be one for sure, or both are large.
  const beside = (p: Match) =>
    ["city", "town", "school"].includes(p.kind) &&
    possible.some(
      (o) =>
        ["city", "town", "school"].includes(o.kind) &&
        o.term !== p.term &&
        ["or", "vs", "versus", "than", "compared to", "compared with", "compare to"].some(
          (w) => text.includes(` ${p.term} ${w} ${o.term} `) || text.includes(` ${o.term} ${w} ${p.term} `),
        ) &&
        (byItself(o) > 1
          ? p.population >= 20_000 || p.kind === "school"
          : p.population >= 100_000 && o.population >= 100_000),
    );
  // "East Providence trash pickup" isn't about Providence, nor "Buffalo Grove parking" about Buffalo. When a part of the name
  // is a place for sure, the whole is. Only "Denver city council" isn't about Denver City, Texas.
  const wholes = new Map<string, boolean>();
  const complete = (p: Match) => {
    if (!["city", "town", "county"].includes(p.kind) || !p.term.includes(" ")) return false;
    const had = wholes.get(p.term);
    if (had !== undefined) return had;
    const is =
      text.includes(` ${p.term} `) &&
      possible.some(
        (o) =>
          o.term !== p.term &&
          o.kind !== "district" &&
          ` ${p.term} `.includes(` ${o.term} `) &&
          byItself(o) > 1 &&
          !` ${p.term} `
            .replace(` ${o.term} `, " ")
            .trim()
            .split(" ")
            .every((w) => partOfAny.test(w)),
      );
    wholes.set(p.term, is);
    return is;
  };
  const used = (p: Match) => (browse ? 2 : Math.max(byItself(p), beside(p) || complete(p) ? 2 : 0));
  // Only a sizable city can stand behind a missing apostrophe. "Scores" isn't about a district called SCORE.
  const written = (p: Match) =>
    text.includes(" " + p.term + " ") ||
    /['’]/.test(query) ||
    !text.includes(" " + p.term + "s ") ||
    p.kind === "state" ||
    (p.kind === "city" && p.population >= 20_000);
  // A name that is also a word gives way to one that isn't: "a phoenix statue in Tulsa".
  const rival = (p: Match) =>
    used(p) < 3 &&
    p.kind !== "district" &&
    !beside(p) &&
    isWord(p.term) &&
    p.population < 100_000 &&
    possible.some(
      (o) =>
        !["state", "country", "school", "district"].includes(o.kind) &&
        !isWord(o.term) &&
        !` ${o.term} `.includes(` ${p.term} `) &&
        used(o) > 1 &&
        written(o),
    );
  // "Denver city budget" is about Denver, and "Boise city council" isn't about Boise City, Oklahoma, with 1,000 people.
  const ofLarge = (p: Match) =>
    !browse &&
    p.kind === "city" &&
    p.term.endsWith(" city") &&
    possible.some(
      (o) => o.kind === "city" && `${o.term} city` === p.term && o.population > 20 * p.population,
    );
  // "Public schools" isn't the name of the Public Schools of Petoskey.
  const nameless = (p: Match) =>
    p.kind === "school" && p.term.split(" ").every((w) => common.has(w) || weak.has(w));
  // "Buffalo, New York schools" isn't about York, and "Buffalo, New York city staff" isn't about New York City.
  const named = possible.filter((p) => p.kind === "state" && p.term.length > 2);
  const cutOff = (p: Match) =>
    p.kind !== "state" &&
    named.some((state) => {
      const [first, second] = state.term.split(" ");
      if (second && (p.term === second || p.term.startsWith(second + " ")))
        return !text.replaceAll(` ${first} ${p.term} `, " ").includes(` ${p.term} `);
      return (
        p.term.startsWith(state.term + " ") &&
        possible.some(
          (o) =>
            o.id.startsWith(state.id + "/") &&
            !o.term.startsWith(state.term) &&
            text.includes(` ${o.term} ${p.term} `),
        )
      );
    });
  const results = possible
    .filter((p) => written(p) && !nameless(p) && !ofLarge(p) && !cutOff(p) && used(p) > 1 && !rival(p))
    .filter(
      (p) =>
        !unlikely.has(p.term) ||
        (p.term === "la" && (/\bLA\b/.test(query) || / in la |^ la /.test(text))) ||
        possible.some(
          (other) =>
            other.term.length > 2 &&
            other.id.startsWith(p.term + "/") &&
            text.includes(" " + other.term + " " + p.term + " "),
        ),
    );
  const school = SCHOOL.test(query);
  const cityWord = /\b(city|town|village|mayor|borough)\b/i;
  const city = cityWord.test(query);
  const explicitState = results.find(
    (r) =>
      r.kind === "state" &&
      r.term.length === 2 &&
      (" " + normalize(query) + " ").includes(" " + r.term + " ") &&
      results.some((o) => o.id.startsWith(r.id + "/") || o.term.endsWith(" " + r.term)),
  );
  // "Ohio schools" are the schools of the state, and "Kansas" isn't short for Kansas City. New York is both.
  const ofState = (p: Match) => {
    const same = results.find(
      (r) =>
        r.kind === "state" &&
        r.id !== p.id.split("/")[0] &&
        r.term.length > 2 &&
        r.term === p.term.replace(/ (?:public )?(?:schools?|school district)$/, ""),
    );
    const own = results.some((r) => r.kind === "state" && r.id === p.id.split("/")[0]);
    return p.kind === "school" ? !!same && !own : false;
  };
  const shortened = (p: Match) =>
    p.kind === "city" &&
    p.term !== "new york" &&
    p.name.toLowerCase() === p.term + " city" &&
    results.some((r) => r.kind === "state" && r.term === p.term);
  const rows = results
    .filter((p) => !ofState(p) && !shortened(p))
    // "We moved to Raleigh from Ohio" is about Raleigh.
    .filter(
      (p) =>
        p.kind !== "state" ||
        !text.includes(` from ${p.term} `) ||
        !results.some(
          (o) => ["city", "town", "county"].includes(o.kind) && !text.includes(` from ${o.term} `),
        ),
    )
    .filter((p) => p.kind !== "school" || school || browse || p.term.endsWith("sd") || p.term.endsWith("ps"))
    // Hamilton County runs the schools of Chattanooga, and a village in Oklahoma has a district of that name with 250 students. Among several
    // districts of one name, such as Columbus, a small one stays in the list.
    .filter((p, _, all) => p.kind !== "school" || explicitState || all.some((o) => o.kind === "school" && o.term === p.term && o.population > p.population) || !results.some((o) => o.kind === "city" && p.term.startsWith(o.term) && o.population >= 100 * Math.max(p.population, 100) && o.id.split("/")[0] !== p.id.split("/")[0]));
  const pair = pairOfPlaces(query, rows, school);
  if (pair && !browse)
    return {
      places: pair.map(short),
      terms: pair.map((p) => p.term),
      pair: [short(pair[0]), short(pair[1])],
    };
  if (explicit.length) return explicitly(db, query, explicit[0], school);
  // "LA" is a city to most people and a state to the post office. "L.A." is only the city.
  const la = all.findIndex(
    (t, i) => t.word === "la" && (!i || before.has(all[i - 1].word) || /^L\.?A/.test(t.raw)),
  );
  if (
    la >= 0 &&
    !spanish(all) &&
    !browse &&
    !rows.some((p) => p.term !== "la" && p.kind !== "state" && p.kind !== "country")
  ) {
    const { results: both } = await db
      .prepare("SELECT id,name,kind,county FROM places WHERE id IN ('ca/los-angeles','la') ORDER BY id")
      .all<Place>();
    const city = /\./.test(all[la].raw);
    if (both.length === 2)
      return {
        places: city ? both.slice(0, 1) : both,
        terms: ["la"],
        said: query,
        ...(city && { sure: true }),
      };
  }
  const subject =
    " " + normalize(query.split(/\b(?:vs|versus|than|compared? to|compared? with)\b/i)[0]) + " ";
  const comparing = subject !== text;
  const states = rows.filter(
    (p) =>
      p.kind === "state" &&
      !rows.some(
        (o) =>
          o.term !== p.term &&
          (" " + o.term + " ").includes(" " + p.term + " ") &&
          !text.replace(" " + o.term + " ", " ").includes(" " + p.term + " "),
      ),
  );
  // "Lawrence Township unemployment nj": the state is typed, only not beside the name.
  const ending = browse ? undefined : codeAtEnd(all, query);
  const state =
    explicitState ??
    states.find((p) => !comparing || subject.includes(" " + p.term + " ")) ??
    states[0] ??
    (ending && rows.some((r) => r.id.startsWith(ending + "/"))
      ? possible.find((p) => p.kind === "state" && p.id === ending)
      : undefined);
  const local = state
    ? rows.filter(
        (p) => p.id.startsWith(state.id + "/") && !(" " + state.term + " ").includes(" " + p.term + " "),
      )
    : [];
  const foreign =
    state &&
    !comparing &&
    rows.find(
      (p) =>
        p.kind !== "state" &&
        p.kind !== "country" &&
        !(" " + state.term + " ").includes(" " + p.term + " ") &&
        !common.has(p.term),
    );
  const ambiguousLA = state?.term === "la" && !local.length && !foreign;
  const beforeState = state
    ? text
        .split(" " + state.term + " ")[0]
        .trim()
        .split(" ")
        .at(-1)
    : undefined;
  const capital = (word: string) =>
    /\p{Ll}/u.test(query) && all.some((t, i) => i > 0 && t.word === word && /^\p{Lu}/u.test(t.raw));
  // "Tuledo Ohio taxes" begins with a misspelled name, and "Fireworks Ohio" doesn't. Only a town that is close decides.
  const opening = !browse && !!beforeState && all[0]?.word === beforeState;
  const unknown =
    beforeState &&
    (browse ||
      opening ||
      expected(
        all,
        all.findIndex((t) => t.word === beforeState),
        false,
      ) ||
      // "in The Villages, Florida"
      new RegExp(`\\b(?:in|of|near|for|at) the ${beforeState}\\b`, "i").test(query) ||
      capital(beforeState)) &&
    /^[a-z]{5,32}$/.test(beforeState) &&
    !weak.has(beforeState) &&
    !common.has(beforeState) &&
    !vocabulary.has(beforeState) &&
    // "Poverty New Mexico" and "rural Mississippi" name no town.
    !asksAbout(beforeState) &&
    !rows.some((r) => r.id === state?.id && r.term.endsWith(beforeState));
  const requested =
    /\btown of\b|\btownship\b|\btwp\b|\btown [a-z]+ county\b/i.test(query) && !/\bmy town of\b/i.test(query)
      ? "town"
      : /\bcity of\b/i.test(query)
        ? "city"
        : undefined;
  if (
    /\b(?:law enforcement district|sheriff(?:s)? office)\b/i.test(normalize(query)) &&
    !rows.some((p) => p.kind === "district")
  )
    return {
      places: [],
      missing: "No matching district or sheriff’s office. The county is separate.",
    };
  // "Traverse city" and "town of red hook": each word is an ordinary one, and together they are a name in the list.
  const full = possible
    .filter((p) => ["city", "town"].includes(p.kind) && (!state || p.id.startsWith(state.id + "/")) && /^(?:city|town|township|village) | (?:city|village|township)(?: beach)?$/.test(p.term) && text.includes(` ${p.term} `))
    .sort((a, b) => b.term.length - a.term.length || b.population - a.population);
  const inFull = (): Resolution | undefined => {
    const [best] = full;
    if (!best) return;
    const places = full.filter((p) => p.term === best.term).map(short);
    // "Our gas city bill" could be about the gas. After "in" it is a place.
    return browse || new RegExp(`(?:^| (?:in|of|for|at|near|to|from|around)) ${best.term} `).test(text) ? { places, terms: [best.term], said: query } : { places: [], maybe: places, said: query };
  };
  if (requested && !(local.length ? local : rows).some((p) => p.kind === requested || p.area)) {
    return inFull() ?? {
      places: [],
      missing: "No matching " + requested + " here. Check the name or the county.",
    };
  }
  // Santa Fe's clean water is the city's, though a water authority has the same words in its name.
  const plainly =
    !/\b(?:districts?|authority|port|agency|board|commission|control|fire|sheriff|parish)\b/.test(text) &&
    rows.some((r) => ["city", "town", "county"].includes(r.kind) && used(r) > 1 && r.population >= 1000);
  if (
    !requested &&
    !plainly &&
    !rows.some((r) => (r.kind === "district" || r.kind === "school") && r.term.includes(" "))
  ) {
    const district = await districtNames(db, text, state?.id);
    if (district) return district;
  }
  // "Harris County Hospital District" isn't Harris County. Somebody who asks for a place by its full name is told so.
  const unit = browse && UNIT.exec(text)?.[1];
  if (unit && !rows.some((p) => p.kind === "district" || UNIT.test(" " + p.term + " "))) {
    const near = (local.length ? local : rows).find((p) => p.kind === "county");
    return {
      places: near ? [short(near)] : [],
      missing:
        `No ${unit} here has that name. ` +
        (near
          ? `Ask for ${near.name} instead, which may run it or list it.`
          : "Give its official name and state."),
    };
  }
  const incomplete = text
    .replace(
      / high school (?=(?:grad|diploma|drop|student|degree|education|test|math|reading|read|teacher)\w*)/,
      " ",
    )
    .match(/\b((?:[a-z]+ ){1,4}(?:fire|high school|parish sheriff|island))\b/)?.[1];
  if (
    incomplete &&
    !rows.some((p) => p.term.includes(" ") && incomplete.endsWith(p.term)) &&
    // Angel Fire and Treasure Island are whole names of towns. Big Island is Hawaii's, and not the hamlet in Virginia.
    !possible.some(
      (p) =>
        ["city", "town"].includes(p.kind) &&
        p.population >= 1000 &&
        p.term.includes(" ") &&
        incomplete.endsWith(p.term),
    ) &&
    !rows.some((p) => incomplete === p.term + " fire" || incomplete.endsWith(" " + p.term + " fire")) &&
    !incomplete.split(" ").some((w) => weak.has(w) || /^(?:spend|spent|budget|cost|police)$/.test(w))
  ) {
    const { results } = await db
      .prepare(
        columns + "n.term>=? AND n.term<? AND (? IS NULL OR p.state=?) ORDER BY p.population DESC LIMIT 8",
      )
      .bind(incomplete + " ", incomplete + "~", state?.id ?? null, state?.id ?? null)
      .all<Match>();
    return {
      places: results.map(short),
      missing: "I could not match the full name. Which place and state do you mean?",
    };
  }
  const namedUnit = text.match(
    /\b([a-z]{3,}) (?:township|county|parish|village|city|school district)\b/,
  )?.[1];
  // "The safest city in Texas" isn't called Safest.
  const kindOnly = new RegExp(
    `\\b${namedUnit} (?:township|county|parish|village|city|school district) (?:in|of|for)\\b`,
  );
  if (
    namedUnit &&
    isName(namedUnit) &&
    !asksAbout(namedUnit) &&
    !kindOnly.test(text) &&
    !rows.some((r) => r.term.split(" ").includes(namedUnit))
  )
    return inFull() ?? { places: [], missing: "Nothing matches that full name. Give its official name and state." };
  const bad =
    !!state &&
    !comparing &&
    !local.length &&
    (!!foreign || !!unknown) &&
    !state.term.includes("state") &&
    !text.includes(" of " + state.term + " ") &&
    !rows.some((p) => p.id === state.id && p.term.length > state.term.length);
  if (!rows.length || bad) {
    if (!bad && /\b(the state|our state|vendors?|payments?|paid|pay|contractors?)\b/i.test(query))
      return { places: [] };
    /** Every name that begins with these letters. */
    const begins = async (): Promise<Resolution> => {
      const prefix = normalize(input);
      const by = " ORDER BY n.term LIMIT 20";
      const options = await matching(db, "n.term>=? AND n.term<?", [prefix, prefix + "~"], by, by);
      return {
        places: options
          .sort((a, b) => (a.term < b.term ? -1 : a.term > b.term ? 1 : b.population - a.population))
          .filter((p, i, a) => a.findIndex((r) => r.id === p.id && r.area?.name === p.area?.name) === i)
          .slice(0, 12)
          .map(short),
      };
    };
    // "Thief river" is the beginning of Thief River Falls, and no misspelled Riner.
    if (browse && !state && input.length >= 4) {
      const begun = await begins();
      if (begun.places.length) return begun;
    }
    // "Des moine" and "fort collin" lack only their last letter.
    const nearly = keys.filter((k) => k.includes(" ")).map((k) => k + "s"), whole = nearly.length && !browse ? (await matching(db, "n.term IN (SELECT value FROM json_each(?)) AND +p.kind='city' AND (?2 IS NULL OR p.state=?2)", [JSON.stringify(nearly), state?.id ?? null])).filter((p) => p.population >= LARGE).sort((a, b) => b.term.length - a.term.length || b.population - a.population) : [];
    if (whole[0]) return { places: whole.filter((p) => p.term === whole[0].term).slice(0, 6).map(short), terms: [whole[0].term.slice(0, -1)], said: query, correction: whole[0].term.slice(0, -1) };
    // Only where a place is expected can a word that nobody knows be a misspelled one.
    const alone = new Set<string>();
    const close = await similar(
      db,
      browse
        ? normalize(unknown && !foreign ? beforeState : subjectQuery)
            .split(" ")
            .filter((w) => !state?.term.includes(w))
        : all
            .filter((t, i) => {
              const ends = all.length < 5 && (i === 0 || i === all.length - 1);
              if (ends && !expected(all, i, t.word === beforeState)) alone.add(t.word);
              return (
                !state?.term.includes(t.word) &&
                !/[^\p{ASCII}’]/u.test(t.raw) &&
                (ends || expected(all, i, t.word === beforeState))
              );
            })
            .map((t) => t.word)
            .filter((w) => !almost.has(w) && !isWord(w) && !people.has(w))
            // A name as it is written is no misspelling. What stands around it said already that it isn't one here.
            .filter(
              // "Lynwood WA" is Lynnwood, though California has a Lynwood.
              (w) => !possible.some((p) => p.term === w && (!state || p.id.startsWith(state.id + "/"))),
            ),
      state?.id,
      browse ? 0 : state ? 1000 : 10_000,
      alone,
    );
    if (close.length) {
      const best = close[0];
      const sure = close.length === 1 || best.d < close[1].d || best.population > 5 * close[1].population;
      return {
        places: close.filter((p) => p.word === best.word).map(short),
        terms: [best.word, ...(state ? [state.term] : [])],
        ...(sure
          ? { correction: best.word, ...(best.d > 1 && best.word.length < 9 && { loose: true }) }
          : { missing: "Several names are close. Which place did you mean?" }),
      };
    }
    // "Nowhereville Nevada mayor" names a town that we don't know. "Fireworks Ohio" names a thing.
    const stranger =
      opening &&
      /^\p{Lu}\p{Ll}+$/u.test(all[0].raw) &&
      !/ing$|^(?:north|south|east|west)|^(?:up|down)state$|^(?:central|coastal|greater|metro)$/.test(
        beforeState,
      ) &&
      !unheld.some((u) => u.words.test(` ${beforeState} `));
    if (bad && (!opening || stranger))
      return {
        places: [],
        missing: "No matching place in " + state!.name + ". Check the spelling or give its county.",
      };
    if (browse && input.length >= 2) return begins();
    const maybe = possible
      .filter((p) => ["city", "town", "county"].includes(p.kind) && used(p) === 1)
      .filter((p, i, a) => a.findIndex((r) => r.id === p.id) === i)
      // The one in their own state is always among them.
      .sort((a, b) => Number(b.id.startsWith(hint?.state + "/")) - Number(a.id.startsWith(hint?.state + "/")))
      .slice(0, 6)
      .map(short);
    if (!rows.length) return { places: [], said: query, ...(maybe.length && { maybe }) };
  }
  const pool = (local.length ? local : rows)
    .filter((r) => !requested || r.kind === requested || r.area)
    // Three states have a Town of Chesterfield. Michigan's is a township.
    .filter(
      (r, _, all) =>
        !/ town of /.test(text) ||
        !/ township\b/i.test(r.name) ||
        !all.some((o) => o.kind === "town" && !/ township\b/i.test(o.name)),
    )
    // "Brighton Boston": Massachusetts has no town of that name, so it is a part of the city that comes after it.
    .filter(
      (p, _, all) =>
        !["city", "town"].includes(p.kind) ||
        !all.some(
          (o) =>
            o.kind === "city" &&
            o.population >= 100_000 &&
            o.term !== p.term &&
            text.includes(` ${p.term} ${o.term} `) &&
            !all.some((x) => x.term === p.term && x.id.split("/")[0] === o.id.split("/")[0]),
        ),
    );
  const score = (r: Match) => {
    let n = r.term.length + 12 * r.term.split(" ").length;
    if (comparing && subject.includes(" " + r.term + " ")) n += 35;
    // "How much does Kansas spend on schools" is about the state, not about a district called Kansas.
    if (r.kind === "school")
      n +=
        school && !states.some((p) => r.term.replace(/ schools?$/, "") === p.term)
          ? 8
          : r.kind === "school" && school
            ? -30
            : -7;
    // The city in "Kansas City" is part of the name.
    const typed = city && cityWord.test(text.replace(" " + r.term + " ", " "));
    // Indianapolis runs one Marion County, and in Tennessee another has a mayor of its own.
    if (["city", "town"].includes(r.kind) && typed && !/ (?:county|parish)$/.test(r.term)) n += 9;
    // "Which Michigan counties" is about the state, not about Michigan City.
    if (
      r.kind === "state" &&
      new RegExp(` ${r.term} (?:counties|cities|towns|(?:school )?districts|places) `).test(text)
    )
      n += 30;
    else if (r.kind === "state")
      n += typed ? -12 : /\bstate\b/i.test(query) || r.term === "washington" ? 12 : 3;
    // "Which city in Florida" is about the state, and not about a town called Florida.
    if (
      r.kind === "state" &&
      new RegExp(` (?:city|town|village|county|place|district) in ${r.term} `).test(text)
    )
      n += 40;
    // "How many people work for the federal government in Boise" is about Boise.
    if (r.term === "federal government") n -= 40;
    else if (r.kind === "country" || r.id === "dc") n += 10;
    if (ambiguousLA && r.term === "la") n += 5;
    return n;
  };
  // "I'm in Omaha, visiting from Chicago": where somebody is counts before where they come from. Two places on the same footing
  // are both offered, because nobody can say which one has the pool that they ask about.
  const mentioned = state || browse ? [] : mentions(pool, text, used);
  const footing = Math.max(...mentioned.map((m) => m.footing));
  const meant = mentioned.filter((m) => m.footing === footing);
  if (
    mentioned.length > 1 &&
    meant.length > 1 &&
    !meant.some((m) => meant.some((o) => o !== m && inside(o.place, m.place)))
  )
    return {
      places: meant.map((m) => short(m.place)),
      terms: meant.map((m) => m.place.term),
      said: query,
      several: true,
    };
  if (mentioned.length > 1 && meant.length === 1) {
    const others = new Set(mentioned.filter((m) => m !== meant[0]).map((m) => m.place.term));
    // "warren buffett in warren county": the one that was meant can begin with the other word, and it always stays.
    const left = pool.filter(
      (p) =>
        p.term === meant[0].place.term || ![...others].some((t) => p.term === t || p.term.startsWith(t + " ")),
    );
    pool.splice(0, pool.length, ...left);
  }
  pool.sort((a, b) => score(b) - score(a) || b.population - a.population || a.id.localeCompare(b.id));
  // "New York City schools" isn't about the York City School District.
  const whole = pool.filter((p) => !partialName(query, p.term));
  if (pool[0].kind === "school" && partialName(query, pool[0].term) && whole[0]?.term.includes(" "))
    pool.splice(0, pool.length, ...whole);
  const first = pool[0];
  const same = pool.filter((p) => p.term === first.term);
  const near =
    state || browse
      ? undefined
      : chosen(first, same, hint, /\b(?:here|my|our|near me|around me|i live|we live)\b/i.test(query));
  const pick = near && "place" in near ? near : undefined;
  const own = near && "offer" in near ? near.offer : undefined;
  const best = pick?.place ?? first;
  // In some states the county or the town runs the schools. Then its schools have no name of their own here, and a small
  // district elsewhere would take their place.
  const runs =
    best.kind === "school" && !state
      ? rows.filter(
          (r) =>
            ["county", "city", "town"].includes(r.kind) &&
            runsSchools.has(r.id.split("/")[0]) &&
            r.term.split(" ").length > 1 &&
            r.population > 3 * best.population,
        )
      : [];
  if (runs.length)
    return {
      terms: [best.term],
      places: [...runs, best]
        .filter((p, i, a) => a.findIndex((o) => o.id === p.id) === i)
        .slice(0, 4)
        .map(short),
    };
  if (!browse && partialName(query, best.term) && !state)
    return {
      places: pool.slice(0, 4).map(short),
      missing: "Only part of the place name matched. Which place and state do you mean?",
    };
  // The schools of Houston are those of the Houston that everybody knows.
  const base = best.term.replace(/ (?:public )?(?:schools?|school district|isd)$/, "");
  const [town, other] = rows
    .filter((p) => ["city", "town"].includes(p.kind) && p.term === base)
    .sort((a, b) => b.population - a.population);
  const known =
    town?.population >= 25_000 && (!other || town.population >= 10 * other.population)
      ? town.id.split("/")[0] + "/"
      : undefined;
  if (
    !browse &&
    ["city", "town", "school"].includes(best.kind) &&
    // School Creek Township has a name, and asks about no school.
    /\b(?:schools?|students?|pupils?|teachers?|enrollment|superintendent)\b/.test(
      best.kind === "school" ? text : text.replace(` ${best.term} `, " "),
    )
  ) {
    const there = await districtsOf(db, best, pool, query, state?.id);
    // "Fairfax city schools" from Virginia is about the Fairfax there, and California's district of that name isn't what they mean.
    const home = best.id.split("/")[0] + "/";
    const found =
      there && pick && best.kind !== "school" && !there.places.some((p) => p.id.startsWith(home))
        ? { ...there, places: [short(best), ...there.places], runs: undefined }
        : there;
    // "Peru schools" is the name of a district in Indiana, and in New York it is what people call the one of their own Peru.
    const theirs =
      !state && !pick && !known && !found?.places.some((p) => p.id.startsWith(hint?.state + "/"))
        ? rows.find(
            (r) => ["city", "town"].includes(r.kind) && r.term === base && r.id.startsWith(hint?.state + "/"),
          )
        : undefined;
    if (found)
      return {
        ...found,
        // Somebody in New York who says "Peru schools" was taken to mean the Peru there, so its district comes first.
        ...(pick && {
          places: found.places.toSorted(
            (a, b) =>
              Number(b.id.startsWith(best.id.split("/")[0] + "/")) -
              Number(a.id.startsWith(best.id.split("/")[0] + "/")),
          ),
        }),
        // Cairo's schools are Georgia's, and somebody in Illinois can mean the Cairo there.
        ...(own &&
          !found.places.some((p) => p.id.startsWith(own.id.split("/")[0] + "/")) && {
            places: [...found.places, short(own)],
            home: true as const,
          }),
        ...(known && found.places[0]?.id.startsWith(known) && { clear: true }),
        ...(theirs && {
          places: [short(theirs), ...found.places.filter((p) => p.id !== theirs.id)],
          sure: undefined,
          clear: undefined,
        }),
        terms: [best.term, best.term.replace(/ schools?$/, ""), ...(state ? [state.term] : [])],
        said: query,
        ...(pick && { by: pick.by, sure: true }),
      };
  }
  // Westchester is a village of 17,000 in Illinois, and a million people live in the county that is called the same.
  // York County, Virginia, is called York by itself, and Pennsylvania's is still six times as large.
  const ofTown = best.kind === "county" ? same.find((p) => ["city", "town"].includes(p.kind)) : best;
  const county =
    state || pick?.by === "place" || browse || !ofTown ? undefined : await countyCalled(db, ofTown, text, hint?.state);
  if (county && county.id !== best.id && (!pick || county.id.split("/")[0] === best.id.split("/")[0]))
    return {
      places: [county, ...pool.filter((p) => p.term === best.term)]
        .filter((p, i, a) => a.findIndex((o) => o.id === p.id) === i)
        .slice(0, 8)
        .map(short),
      terms: [best.term],
      said: query,
    };
  const twins = await twinsOf(db, best, text);
  const second = [...pool, ...twins]
    .filter((p) => p.id !== best.id && (p.term === best.term || twins.includes(p)))
    .sort((a, b) => b.population - a.population)[0];
  // People who say Kansas mean the state, not the village in Illinois. New York is both.
  const sizable = ["city", "county", "town", "state"].includes(best.kind) && best.population >= 25_000;
  const far =
    sizable && (!second || best.population >= (best.kind === "state" ? 50 : 10) * second.population);
  // Dayton is the city in Ohio, though 16,000 people live in a Dayton in Nevada that has no government. That one is still offered.
  const nearly = sizable && !far && !best.area && !!second?.area && best.population >= 4 * second.population;
  // Most of the Las Vegas Strip is in Paradise, and few people know it by that name. So the others are offered there, too.
  // New Jersey has two called Lawrence Township. Somebody who gave only the state is told so, and the smaller one stays offered.
  const shared = !!state && second?.id.split("/")[0] === best.id.split("/")[0] && second.kind === best.kind;
  const sure = !!pick || (far && !(best.area && second) && !shared);
  return {
    sure,
    ...((nearly || (far && (best.area || shared))) && { clear: true }),
    ...(pick && { by: pick.by }),
    ...(own && own !== best && { home: true as const }),
    ...(known && best.kind === "school" && best.id.startsWith(known) && { clear: true }),
    ...(!state &&
    !pick &&
    !browse &&
    ["city", "town"].includes(best.kind) &&
    best.population < SMALL &&
    all.length > 1
      ? { small: true }
      : {}),
    ...(second &&
      twins.includes(second) &&
      !pool.some((p) => p.term === best.term && p.id !== best.id) && { clear: true }),
    ...(state && best.kind !== "state" && { by: "state" as const }),
    said: query,
    terms: [best.term, ...(state ? [state.term] : [])],
    places: [best, ...(own ? [own] : []), ...pool]
      .filter((p) => p === own || (p.term === best.term && score(p) >= score(best) - 6))
      // A name without a government that few people use says nothing about a large city.
      .filter((p) => p === best || p === own || !p.area || !sure || !!pick)
      .filter((p, i, a) => a.findIndex((o) => o.id === p.id) === i)
      .slice(0, 12)
      .concat(twins)
      .map(short),
  };
}

/** Boonton and Boonton Township are two places next to each other, and people say Boonton for both. */
async function twinsOf(db: D1Database, best: Match, text: string) {
  if (!["city", "town"].includes(best.kind) || / (?:township|twp|town|village|borough|city) of /.test(text))
    return [];
  const { results } = await db
    .prepare(
      columns +
        "n.term IN (SELECT value FROM json_each(?)) AND +p.state=? AND +p.kind IN ('city','town') AND p.id<>? ORDER BY +p.population DESC LIMIT 3",
    )
    .bind(
      JSON.stringify(["township", "town", "village", "borough", "city"].map((w) => best.term + " " + w)),
      best.id.split("/")[0],
      best.id,
    )
    .all<Match>();
  return results.filter((p) => !text.includes(" " + p.term + " ") && p.population * 10 > best.population);
}

/** A county that people call by its first word, when it is so much larger than any town of that name that they may well mean it. */
async function countyCalled(db: D1Database, best: Match, text: string, theirs?: string) {
  if (
    !(best.area || ["city", "town"].includes(best.kind)) ||
    / (?:city|town|village|township|borough) of /.test(text)
  )
    return;
  if (new RegExp(` ${best.term} (?:city|town|village|township|borough|county) `).test(text)) return;
  const { results } = await db
    .prepare(columns + "n.term=? AND +p.kind='county' ORDER BY +p.population DESC LIMIT 40")
    .bind(best.term + " county")
    .all<Match>();
  // Somebody in Georgia who says Coweta may mean the county there, and not 10,000 people in Oklahoma.
  const near = best.id.startsWith(theirs + "/")
    ? undefined
    : results.find((c) => c.id.startsWith(theirs + "/") && c.population >= best.population);
  if (near) return near;
  const [county] = results;
  return county?.population >= 300_000 && county.population >= 10 * (best.area?.people ?? best.population)
    ? county
    : undefined;
}

/** A county and a city in it, or a city and a county of its name. */
const inside = (a: Place, b: Place) =>
  (a.county ?? "").split("|").includes(b.id) || (b.county ?? "").split("|").includes(a.id);
/** Each city, town or county that a question names, the largest of its name, and how firmly it stands there: after "in" and the
    like, by itself, or only after "from". */
function mentions(pool: Match[], text: string, used: (p: Match) => number) {
  const found: { place: Match; footing: number }[] = [];
  const named = pool
    .filter((p) => ["city", "town", "county"].includes(p.kind) && used(p) > 1)
    .sort((a, b) => b.term.length - a.term.length || b.population - a.population);
  let left = text;
  for (const place of named) {
    if (found.some((f) => f.place.term === place.term)) continue;
    const at = left.indexOf(` ${place.term} `);
    if (at < 0) continue;
    const back = text.slice(0, at).trim().split(" ").at(-1) ?? "";
    // The name goes, so that Miami isn't found again in Miami Beach. The rest keeps its position.
    left = left.slice(0, at + 1) + "_".repeat(place.term.length) + left.slice(at + 1 + place.term.length);
    found.push({
      place,
      footing: back === "from" ? 0 : /^(?:in|at|near|outside|around|to|of)$/.test(back) ? 2 : 1,
    });
  }
  return found;
}

/** The place they were on decides between places of one name, and then the one in the state they are in. A name that nearly
    everybody knows for one city stays that city: Boston is also a town of 8,000 in New York. */
function chosen(
  first: Match,
  same: Match[],
  hint?: Hint,
  /** They say "here" or "my", so it is where they are. */
  theirs = false,
): { place: Match; by: "place" | "visitor" } | { offer: Match } | undefined {
  if (!hint || first.kind === "state" || first.kind === "country") return;
  const on = same.find((p) => p.id === hint.place);
  if (on) return { place: on, by: "place" as const };
  const large = same.reduce((a, b) => (b.population > a.population ? b : a));
  for (const [state, by] of [
    [hint.place?.split("/")[0], "place"],
    [hint.state, "visitor"],
  ] as const) {
    const here = state && same.find((p) => p.id.startsWith(state + "/") && p.kind === first.kind);
    const near = here || (state && same.find((p) => p.id.startsWith(state + "/")));
    if (!near) continue;
    // Portland is the one in Maine for somebody there, though Oregon's is nine times as large. Newark is the one in New
    // Jersey, also for somebody in New York, where 9,000 people live in another.
    const sure = by === "place" || theirs;
    if ((sure && large.population < 100_000) || large.population < (sure ? 50 : 10) * near.population)
      return { place: near, by };
    if (by === "visitor") return { offer: near };
  }
}

const rank: Record<string, number> = { city: 0, town: 0, county: 1, tribe: 2, school: 3, district: 4 };
/** A name with its state beside it. Nothing else in the sentence counts any more. */
async function explicitly(
  db: D1Database,
  query: string,
  { term, state, full, places }: { term: string; state: string; full: string; places: Match[] },
  asksSchool: boolean,
): Promise<Resolution> {
  const text = " " + normalize(query) + " ";
  // Parker School, Montana, is a place where people live.
  const school =
    asksSchool && (places.every((p) => p.kind === "school") || SCHOOL.test(text.replace(` ${term} `, " ")));
  const want = / (?:town|township|twp) of | township | twp /.test(text)
    ? "town"
    : / city of /.test(text)
      ? "city"
      : "";
  // Where cities and towns are both governments, the Town of Madison, Wisconsin, isn't Madison.
  if (
    want === "town" &&
    !/\btown/.test(term) &&
    townsRun.has(state) &&
    !places.some((p) => p.kind === "town" || p.area)
  ) {
    // New York's town of Rye is in the list by its whole name, beside the city of Rye.
    const towns = await matching(
      db,
      "n.term IN (SELECT value FROM json_each(?)) AND +p.state=? AND +p.kind='town'",
      [JSON.stringify([`town of ${term}`, `${term} town`, `${term} township`]), state],
    );
    if (!towns.length) return { places: [], missing: "No matching town here. Check the name or the county." };
    return {
      places: towns.filter((p, i, a) => a.findIndex((o) => o.id === p.id) === i).map(short),
      terms: [term, normalize(full)],
      said: query,
      by: "state",
      sure: towns.length < 2,
    };
  }
  // 655,000 people live in Arapahoe County, Colorado, and 90 in a spot called Arapahoe that has no government. They compete by size.
  const counties = places.some((p) => p.kind === "county");
  const level = (p: Match) => (counties && p.area ? rank.county : rank[p.kind]);
  const [best, ...rest] = places
    .filter((p, i, a) => a.findIndex((o) => o.id === p.id) === i)
    .sort(
      (a, b) =>
        Number(b.kind === want) - Number(a.kind === want) ||
        // Webster, Iowa, isn't Webster City.
        Number(!counties && rank[a.kind] === rank[b.kind] && everyday(b.area?.name ?? b.name) === term) -
          Number(!counties && rank[a.kind] === rank[b.kind] && everyday(a.area?.name ?? a.name) === term) ||
        level(a) - level(b) ||
        b.population - a.population ||
        a.id.localeCompare(b.id),
    );
  const terms = [term, term.replace(/ schools?$/, ""), normalize(full)];
  // Ohio has 39 called Jackson Township, and people add the county.
  const countyOf = (p: Match) => (p.county ?? "").split("|").map((c) => normalize(c.split("/").at(-1) ?? ""));
  const inIts = (p: Match) => countyOf(p).some((c) => c && text.includes(` ${c} `));
  const own = school
    ? places.filter((p, i, a) => p.kind === "school" && a.findIndex((o) => o.id === p.id) === i)
    : [];
  if (school && ["city", "town", "school"].includes(best.kind)) {
    const namesakes = best.kind === "school" ? [] : [best, ...rest.filter((p) => p.kind === best.kind)];
    const there = namesakes.filter(inIts);
    // Whose schools it is about depends on which of them is meant.
    if (namesakes.length > 1 && there.length !== 1) {
      const all = [...own, ...(there.length ? there : namesakes)];
      return {
        places: all.slice(0, 60).map(short),
        terms,
        said: query,
        by: "state",
        ...(all.length > 6 && {
          missing: `${full} has ${namesakes.length} places called ${best.name}. Which county is yours in?`,
        }),
      };
    }
    const [mine] = there.length ? there : [best];
    const pool = places.filter((p) => p === mine || !namesakes.includes(p));
    const found = await districtsOf(db, mine, pool, query, state);
    if (found)
      return {
        ...found,
        terms: [...terms, ...(there.length ? countyOf(mine) : [])],
        said: query,
        by: "state",
      };
  }
  if (own.length) return { places: own.map(short), sure: own.length < 2, terms, said: query, by: "state" };
  // Two with the very same name in one state are two answers. A township beside a town of its name is only offered.
  const equals = [
    best,
    ...rest.filter((p) => level(p) === level(best) && (!want || p.kind === want)),
  ];
  const there = equals.filter(inIts);
  const [mine, ...others] = there.length ? there : equals;
  const twins = await twinsOf(db, mine, text);
  const far = mine.kind === "county" && others.every((p) => p.area && mine.population >= 50 * p.area.people);
  return {
    places: [mine, ...others, ...twins].slice(0, 60).map(short),
    terms: [...terms, ...(there.length ? countyOf(mine) : [])],
    said: query,
    by: "state",
    sure: far || (!others.length && !twins.length),
    ...((far || !others.length) && { clear: true }),
    ...(others.length > 6 && {
      missing: `${full} has ${equals.length} places called ${mine.name}. Which county is yours in?`,
    }),
  };
}

export async function resolve(db: D1Database, query: string, browse = false) {
  return (await locate(db, query, browse)).places;
}
