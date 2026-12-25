import { alsoCalled } from "./also.ts";
import { ordinary } from "./ordinary.ts";
import { starting } from "./like.ts";
import { vocabulary } from "./vocabulary.ts";
import { asksAbout } from "./wording.ts";
import { zipAreas, zipIn } from "./zips.ts";
export type Place = { id: string; name: string; kind: string; county?: string };
type Match = Place & { term: string; population: number };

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

export function names(id: string, name: string, kind: string) {
  const terms = new Set([normalize(name)]);
  if (kind === "city") terms.add(normalize(name).replace(/ (?:city|town|village)$/, ""));
  // Village of Minnetonka Beach, and City of Creede. Branch and Pines would be found in other questions.
  const short = normalize(name).replace(/^(?:city|town|village) of (?:the )?/, "");
  if (kind === "city" && !ordinary.has(short)) terms.add(short);
  for (const other of alsoCalled(id)) terms.add(normalize(other));
  // San Buenaventura (Ventura) has two names, and so has Haines Borough.
  const [, outer, inner] = /^(.+) \((.+)\)$/.exec(name) ?? [];
  if (inner && ["city", "town"].includes(kind)) for (const n of [outer, inner]) terms.add(normalize(n));
  if (kind === "county" && id.startsWith("ak/"))
    terms.add(normalize(name).replace(/(?: city and)? (?:borough|municipality)$/, ""));
  if (["city", "town", "county"].includes(kind))
    for (const term of [...terms])
      for (const [short, long] of [
        ["st", "saint"],
        ["mt", "mount"],
        ["ft", "fort"],
      ]) {
        if (term.startsWith(short + " ")) terms.add(long + term.slice(short.length));
        if (term.startsWith(long + " ")) terms.add(short + term.slice(long.length));
      }
  if (kind === "school") {
    const base = normalize(name).replace(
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
  const codes = new Set((text.match(/\b[A-Z]{2}\b/g) ?? []).map((s) => s.toLowerCase()));
  const keys = new Set<string>();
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
  places: Place[];
  missing?: string;
  correction?: string;
  terms?: string[];
  pair?: [Place, Place];
  /** The first is so much bigger than the rest that people mean it, unless they say otherwise. */
  sure?: boolean;
  /** Who runs the schools of the city somebody named, when it isn't the city's own district. */
  runs?: { city: string; say: string };
  /** The city whose schools somebody asked about, when we can't tell which district they mean. */
  city?: string;
};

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
  const between = / from .* to /.test(text)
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
function short({ id, name, kind, county }: Place): Place {
  return { id, name, kind, county };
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

async function similar(db: D1Database, words: string[], state?: string) {
  const terms = words
    .filter((w) => /^[a-z]{5,32}$/.test(w) && !common.has(w) && !weak.has(w) && !vocabulary.has(w))
    .slice(0, 5);
  if (!terms.length) return [];
  const groups = await db.batch<Match>(
    terms.map((t) => {
      const prefix = t.slice(0, 2);
      return db
        .prepare(
          columns +
            "n.term>=? AND n.term<? AND p.kind IN ('city','town','state') AND (? IS NULL OR p.state=?) AND length(n.term) BETWEEN ? AND ? ORDER BY p.population DESC LIMIT 100",
        )
        .bind(prefix, prefix + "~", state ?? null, state ?? null, t.length - 2, t.length + 2);
    }),
  );
  return groups
    .flatMap((g, i) => g.results.map((p) => ({ ...p, d: distance(terms[i], p.term), word: terms[i] })))
    .filter((p) => p.d <= (p.word.length >= 7 || p.term.startsWith(p.word) ? 2 : 1))
    .sort((a, b) => a.d - b.d || b.population - a.population)
    .filter((p, i, a) => a.findIndex((r) => r.id === p.id) === i)
    .slice(0, 6);
}

/** The school districts somebody means by a city's name: its own, one with a longer name, or the county's. */
async function districtsOf(
  db: D1Database,
  first: Match,
  pool: Match[],
  state?: string,
): Promise<Resolution | undefined> {
  // "Miami schools" is a name too. The city in it is Miami.
  const best = { ...first, term: first.term.replace(/ (?:public )?(?:schools?|school district)$/, "") };
  // Philly's schools are kept under Philadelphia's name.
  if (first.kind === "city" && !normalize(first.name).includes(best.term)) best.term = normalize(first.name);
  // Davis Joint Unified and Kansas City 33 are what people call the Davis schools and the Kansas City schools.
  const { results: longer } = await db
    .prepare(
      columns +
        "n.term>=? AND n.term<? AND p.kind='school' AND (? IS NULL OR p.state=?) ORDER BY p.population DESC LIMIT 60",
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
  const city = pool
    .filter((p) => ["city", "town"].includes(p.kind) && (p.term === best.term || p.id === first.id))
    .sort((a, b) => b.population - a.population)[0];
  const home = city?.id.split("/")[0];
  if (
    city?.population >= 25_000 &&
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
        SELECT p.id,p.name,p.kind,p.population,p.county FROM places p LEFT JOIN home ON 1 WHERE p.state=?3 AND p.active=1 AND (
          p.id=?2 AND p.pk IN (SELECT place FROM counted)
          OR p.kind='school' AND instr('|'||p.county||'|','|'||home.id||'|')>0 AND p.population*2>home.population
          OR ?4 AND p.id=home.id AND p.pk IN (SELECT place FROM counted)) ORDER BY p.id=?2 DESC,p.kind='school' DESC,p.population DESC LIMIT 1`,
      )
      .bind(JSON.stringify((city.county ?? "").split("|")), city.id, home, runsSchools.has(home) ? 1 : 0)
      .first<Match>();
    if (system) {
      // Asheville's own schools are counted inside Buncombe County's.
      const own =
        system.kind === "county"
          ? await db
              .prepare(
                `SELECT DISTINCT category FROM figures WHERE place=(SELECT pk FROM places WHERE id=?) AND measure=(SELECT pk FROM measures WHERE id='us/services-schools/students') AND category LIKE ? LIMIT 1`,
              )
              .bind(system.id, starting(city.name))
              .first<string>("category")
          : undefined;
      return {
        places: [system, ...places].slice(0, 4).map(short),
        sure: true,
        ...(system.id !== city.id && {
          runs: {
            city: best.term,
            say: own
              ? `The schools in ${city.name} are ${own}.`
              : system.kind === "school"
                ? `The schools in ${city.name} are part of ${system.name}.`
                : `${system.name} runs the schools in ${city.name}.`,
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
        runs: { city: best.term, say: `The schools in ${city.name} are part of ${district.name}.` },
      };
    if (city.population >= 100_000)
      return {
        places: places.slice(0, 4).map(short),
        missing: `We don’t know which school district you mean in ${city.name}. Give the district’s name and its state.`,
        city: city.id,
      };
  }
  if (places.some((p) => p.term !== best.term) && places[0].population >= best.population / 20)
    return { places: places.map(short) };
}

export async function locate(db: D1Database, query: string, browse = false): Promise<Resolution> {
  const input = query.trim().toLowerCase();
  const id = input.match(/(?:^|\s)((?:[a-z]{2}|tribes)(?:\/[a-z0-9-]+)+)(?=$|[\s,.:?])/i)?.[1];
  if (id || /^[a-z]{2}$/.test(input)) {
    const p = await db
      .prepare("SELECT id,name,kind,county FROM places WHERE id=?")
      .bind(id ?? input)
      .first<Place>();
    if (p || id) return { places: p ? [p] : [], terms: [normalize(id ?? input)] };
  }
  const zip = zipIn(query);
  if (zip) {
    // "Columbus, OH 43215" names its place. Only without a name does the ZIP code have to find one.
    const rest = query.replace(new RegExp(`\\b(?:zip ?(?:code)?\\s*)?${zip}(?:-\\d{4})?`, "i"), " ");
    const named = /[a-z]{2}/i.test(rest) ? await locate(db, rest, browse) : undefined;
    if (
      named?.places.length &&
      !named.correction &&
      named.places.some((p) => p.kind !== "state" && p.kind !== "country")
    )
      return named;
    const area = await zipAreas(db, zip);
    return {
      places: area.places.slice(0, 8),
      terms: [zip],
      ...(area.alone ? { sure: true } : { missing: area.say }),
    };
  }
  const prefix = query.split(":")[0];
  if (query.includes(":") && prefix.trim()) {
    const place = await locate(db, prefix, browse);
    if (place.places.length || place.missing) return place;
  }
  const subjectQuery = query.replace(
    /\b(?:gov\.?|governor|senator|rep\.?|representative|president)\s+(?!of\b)[a-z'-]+/gi,
    " ",
  );
  const keys = phrases(subjectQuery, browse);
  if (subjectQuery !== query) keys.push(...phrases(query, browse).filter((k) => k.includes(" ")));
  const { results: possible } = await db
    .prepare(
      columns +
        "n.term IN (SELECT value FROM json_each(?)) ORDER BY length(n.term) DESC,p.population DESC LIMIT 220",
    )
    .bind(JSON.stringify(keys))
    .all<Match>();
  const text = " " + normalize(query) + " ";
  // "What is on the agenda" isn't about Agenda, Kansas. A name that is also an ordinary word is a place only when the
  // sentence uses it as one: after "in" or "of", before its state, with a capital letter, or as the first word.
  const used = (p: Match) => {
    // "How old is the average person in Maine" isn't about Old Town.
    const plain = ordinary.has(p.term) || asksAbout(p.term);
    if (p.kind === "state" || p.kind === "country" || !plain || browse) return 2;
    // Congress is a village in Ohio, and nobody means it without its state.
    const known = p.term === "congress";
    let best = 0;
    for (let at = text.indexOf(` ${p.term} `); at >= 0; at = text.indexOf(` ${p.term} `, at + 1)) {
      const back = text.slice(0, at).trim().split(" ").at(-1) ?? "";
      const [next = "", after = ""] = text
        .slice(at + p.term.length + 2)
        .trim()
        .split(" ");
      if (
        /^(?:the|a|an|this|that|these|those|my|our|your|its|his|her|their|each|every|any|no|some|next|last|first|new|public|local|more|less|fewer|most|on)$/.test(
          back,
        )
      )
        continue;
      const home = p.id.split("/")[0];
      const state =
        next === home ||
        possible.some(
          (o) => o.kind === "state" && o.id === home && (o.term === next || o.term === `${next} ${after}`),
        );
      const capital =
        /[a-z]/.test(query) &&
        /[A-Z]/.test(query) &&
        new RegExp(`(?:[a-z,] )${p.term[0].toUpperCase()}${p.term.slice(1)}\\b`).test(query);
      // "Chandler or Gilbert" are two places.
      // "Close or combine any schools" isn't about Combine, Texas.
      const verb = /^(?:any|the|a|an|all|some|my|our|your|their|its|these|those|more)$/.test(next);
      // "Mesa public schools" is a name.
      const schools =
        /^(?:unified|isd)$/.test(next) ||
        `${next} ${after}` === "public schools" ||
        (next === "schools" && !/^(?:to|and|or|will|can|not|they)$/.test(back));
      const beside =
        /^(?:or|and|vs|versus)$/.test(next) &&
        possible.some(
          (o) => o.id !== p.id && o.kind === p.kind && text.includes(` ${p.term} ${next} ${o.term} `),
        );
      const cue =
        beside ||
        schools ||
        /^(?:in|of|for|at|near|from|to|around|outside)$/.test(back) ||
        (/^(?:and|or|vs|versus|than|with|like)$/.test(back) && !verb) ||
        // "Does Mobile spend" names a city, and "does early voting start" doesn't.
        (/^(?:does|did|is|are|was|has|have)$/.test(back) &&
          /^(?:spend|spends|owe|owes|have|has|pay|pays|collect|get|gets|growing|shrinking|losing|safe|broke|in|a|an|the|more|less|still)$/.test(
            next,
          ));
      best = Math.max(
        best,
        state || (capital && !known) ? 3 : known ? 0 : cue ? 2 : !back || p.population >= 50_000 ? 1 : 0,
      );
    }
    return best;
  };
  // Only a sizable city can stand behind a missing apostrophe. "Scores" isn't about a district called SCORE.
  const written = (p: Match) =>
    text.includes(" " + p.term + " ") ||
    /['’]/.test(query) ||
    !text.includes(" " + p.term + "s ") ||
    p.kind === "state" ||
    (p.kind === "city" && p.population >= 20_000);
  // Another name that is surely a place. "Phoenix schools" is no rival of Phoenix.
  const rival = (p: Match) =>
    possible.some(
      (o) =>
        o.kind !== "state" &&
        o.kind !== "country" &&
        !` ${o.term} `.includes(` ${p.term} `) &&
        used(o) > 1 &&
        written(o),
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
    .filter((p) => written(p) && !nameless(p) && !cutOff(p) && (used(p) > 1 || (used(p) === 1 && !rival(p))))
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
  const school = /\b(schools?|students?|kids|math|superintendent|pupils?|teachers?|enrollment|isd)\b/i.test(
    query,
  );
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
    .filter((p) => p.kind !== "school" || school || browse || p.term.endsWith("sd") || p.term.endsWith("ps"));
  const pair = pairOfPlaces(query, rows, school);
  if (pair && !browse)
    return {
      places: pair.map(short),
      terms: pair.map((p) => p.term),
      pair: [short(pair[0]), short(pair[1])],
    };
  if (
    /\b(tribe|tribal|nation)\b/i.test(query) &&
    !/\b(the nation|nationwide|nation.s report)\b/i.test(query)
  ) {
    const tribe = rows.filter((p) => p.kind === "tribe");
    if (tribe.length)
      return { places: tribe.filter((p) => p.term === tribe[0].term).map(short), terms: [tribe[0].term] };
    if (/\b(tribe|tribal|nation)\b/i.test(query) && !rows.some((p) => p.kind === "country"))
      return { places: [], missing: "No matching tribal government. Give the nation’s full name." };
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
  const state =
    explicitState ?? states.find((p) => !comparing || subject.includes(" " + p.term + " ")) ?? states[0];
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
  const unknown =
    beforeState &&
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
  if (requested && !(local.length ? local : rows).some((p) => p.kind === requested)) {
    return {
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
    return { places: [], missing: "Nothing matches that full name. Give its official name and state." };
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
    const close = await similar(
      db,
      normalize(unknown && !foreign ? beforeState : subjectQuery)
        .split(" ")
        .filter((w) => !state?.term.includes(w)),
      state?.id,
    );
    if (close.length) {
      const best = close[0];
      const sure = close.length === 1 || best.d < close[1].d || best.population > 5 * close[1].population;
      return {
        places: close.filter((p) => p.word === best.word).map(short),
        terms: [best.word],
        ...(sure
          ? { correction: best.word }
          : { missing: "Several names are close. Which place did you mean?" }),
      };
    }
    if (bad)
      return {
        places: [],
        missing: "No matching place in " + state!.name + ". Check the spelling or give its county.",
      };
    if (browse && input.length >= 2) {
      const prefix = normalize(input);
      const options = await db
        .prepare(columns + "n.term>=? AND n.term<? ORDER BY n.term LIMIT 20")
        .bind(prefix, prefix + "~")
        .all<Match>();
      return {
        places: options.results
          .filter((p, i, a) => a.findIndex((r) => r.id === p.id) === i)
          .slice(0, 12)
          .map(short),
      };
    }
    return { places: [] };
  }
  const pool = (local.length ? local : rows).filter((r) => !requested || r.kind === requested);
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
    if (["city", "town"].includes(r.kind) && typed) n += 9;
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
    if (r.kind === "country" || r.id === "dc") n += 10;
    if (ambiguousLA && r.term === "la") n += 5;
    return n;
  };
  pool.sort((a, b) => score(b) - score(a) || b.population - a.population || a.id.localeCompare(b.id));
  // "New York City schools" isn't about the York City School District.
  const whole = pool.filter((p) => !partialName(query, p.term));
  if (pool[0].kind === "school" && partialName(query, pool[0].term) && whole[0]?.term.includes(" "))
    pool.splice(0, pool.length, ...whole);
  const best = pool[0];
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
  if (
    !browse &&
    ["city", "town", "school"].includes(best.kind) &&
    /\b(?:schools?|students?|pupils?|teachers?|enrollment|superintendent)\b/i.test(query)
  ) {
    const found = await districtsOf(db, best, pool, state?.id);
    if (found)
      return {
        ...found,
        terms: [best.term, best.term.replace(/ schools?$/, ""), ...(state ? [state.term] : [])],
      };
  }
  // Boonton and Boonton Township are two places next to each other, and people say Boonton for both.
  const twins =
    ["city", "town"].includes(best.kind) && !/\b(?:township|twp|town|village|borough|city) of\b/i.test(query)
      ? (
          // The + keeps SQLite from starting with every town of the state.
          await db
            .prepare(
              columns +
                "n.term IN (SELECT value FROM json_each(?)) AND +p.state=? AND +p.kind IN ('city','town') AND p.id<>? ORDER BY +p.population DESC LIMIT 3",
            )
            .bind(
              JSON.stringify(
                ["township", "town", "village", "borough", "city"].map((w) => best.term + " " + w),
              ),
              best.id.split("/")[0],
              best.id,
            )
            .all<Match>()
        ).results.filter((p) => !text.includes(" " + p.term + " ") && p.population * 10 > best.population)
      : [];
  const second = [...pool, ...twins]
    .filter((p) => p.id !== best.id && (p.term === best.term || twins.includes(p)))
    .sort((a, b) => b.population - a.population)[0];
  return {
    // People who say Kansas mean the state, not the village in Illinois. New York is both.
    sure:
      ["city", "county", "town", "state"].includes(best.kind) &&
      best.population >= 25_000 &&
      (!second || best.population >= (best.kind === "state" ? 50 : 10) * second.population),
    terms: [best.term, ...(state ? [state.term] : [])],
    places: pool
      .filter((p) => p.term === best.term && score(p) >= score(best) - 6)
      .filter((p, i, a) => a.findIndex((o) => o.id === p.id) === i)
      .slice(0, 12)
      .concat(twins)
      .map(short),
  };
}

export async function resolve(db: D1Database, query: string, browse = false) {
  return (await locate(db, query, browse)).places;
}
