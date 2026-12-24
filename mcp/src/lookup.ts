import { vocabulary } from "./vocabulary.ts";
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
  if (kind === "school") {
    const base = normalize(name).replace(
      / (?:public |unified |independent |community |elementary |high |central )*schools?\b.*$/,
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
  "a about act actually again agency all already amount annual apple at average better big biggest bill board bond bonds bridge budget came camera cameras can care cash center change charter children city college commerce companies company congress contractors contracts costing costs council count country county court crime debt deficit district do during east education election emergency employees enough enrollment every farm federal fees few fire for force forecast funding gave general getting going government grade grades grant hall health healthcare help hi high hill home homeless homes homicides hope hospital how i id in income insurance into is issued it jail jobs justice la labor large last law levy liberty library living local long losing many may me minimum money monthly mount much my national need new north numbers of office ok or our park parks pass passed patrol pay paying payroll pension pensions people per permit person planning please police poorest population price prices program programs projects property protection public pupil question rate rates reading record register rent results revenue rising road roads safety savings school schools security service services shooting shootings social someone south speeding spend spending staff state station student students take tax taxes teacher teachers term the ticket tickets to town traffic troopers union value vendor vendors village violent vote voted voters wage wages was water we well west what where who why words work worst year years".split(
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
        (w === "la" && (codes.has(w) || words[i - 1] === "in")));
    const qualified =
      words[i - 1] === "in" || /^(city|town|county)$/.test(words[i + 1]) || codes.has(words[i + 1]);
    if (
      code ||
      w === "us" ||
      (distinctive(w) && w.length > 2 && (browse || words.length === 1 || !common.has(w) || qualified))
    )
      keys.add(w);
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

type Resolution = {
  places: Place[];
  missing?: string;
  correction?: string;
  terms?: string[];
  pair?: [Place, Place];
};

const directions = new Set(
  "north south west east upper lower greater big little mount lake port fort new san saint st".split(" "),
);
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
  for (const sep of text.matchAll(/ (?:or|and|vs|versus|than|compared to|compared with) /g)) {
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
    const a = onSide(left),
      b = onSide(right);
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

async function districtNames(db: D1Database, text: string, state?: string): Promise<Resolution | undefined> {
  const words = text.trim().split(" ");
  if (!words.some((w) => districtTypes.has(w))) return;
  const parts = words.filter(
    (w) => w.length > 2 && !weak.has(w) && (districtTypes.has(w) || directions.has(w) || isName(w)),
  );
  const anchor = parts.find((w) => !directions.has(w) && !districtTypes.has(w));
  if (!anchor || parts.length < 3) return;
  const { results: choices } = await db
    .prepare(
      columns +
        "n.term=? AND (? IS NULL OR p.state=?) AND lower(p.name) LIKE ? ORDER BY p.population DESC LIMIT 8",
    )
    .bind("@" + anchor, state ?? null, state ?? null, "%" + parts.join("%") + "%")
    .all<Match>();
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
  const results = possible.filter(
    (p) =>
      !unlikely.has(p.term) ||
      (p.term === "la" && (/\bLA\b/.test(query) || text.includes(" in la "))) ||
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
  const city = /\b(city|town|village|mayor|borough)\b/i.test(query);
  const explicitState = results.find(
    (r) =>
      r.kind === "state" &&
      r.term.length === 2 &&
      (" " + normalize(query) + " ").includes(" " + r.term + " ") &&
      results.some((o) => o.id.startsWith(r.id + "/") || o.term.endsWith(" " + r.term)),
  );
  const rows = results.filter(
    (p) => p.kind !== "school" || school || browse || p.term.endsWith("sd") || p.term.endsWith("ps"),
  );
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
      missing: "No matching district or sheriff’s office. The county is a different government.",
    };
  if (requested && !(local.length ? local : rows).some((p) => p.kind === requested)) {
    return {
      places: [],
      missing: "No matching " + requested + " government here. Check the jurisdiction or county.",
    };
  }
  if (
    !requested &&
    !rows.some((r) => (r.kind === "district" || r.kind === "school") && r.term.includes(" "))
  ) {
    const district = await districtNames(db, text, state?.id);
    if (district) return district;
  }
  const incomplete = text.match(/\b((?:[a-z]+ ){1,4}(?:fire|high school|parish sheriff|island))\b/)?.[1];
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
      missing: "I could not match the full government name. Which government and state do you mean?",
    };
  }
  const namedUnit = text.match(
    /\b([a-z]{3,}) (?:township|county|parish|village|city|school district)\b/,
  )?.[1];
  if (namedUnit && isName(namedUnit) && !rows.some((r) => r.term.split(" ").includes(namedUnit)))
    return { places: [], missing: "No government matches that full name. Give its official name and state." };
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
          : { missing: "Several names are close. Which government did you mean?" }),
      };
    }
    if (bad)
      return {
        places: [],
        missing: "No matching government in " + state!.name + ". Check the spelling or give its county.",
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
    if (r.kind === "school") n += school ? 8 : -7;
    if (["city", "town"].includes(r.kind) && city) n += 9;
    if (r.kind === "state") n += city ? -12 : /\bstate\b/i.test(query) || r.term === "washington" ? 12 : 3;
    if (r.kind === "country" || r.id === "dc") n += 10;
    if (ambiguousLA && r.term === "la") n += 5;
    return n;
  };
  pool.sort((a, b) => score(b) - score(a) || b.population - a.population || a.id.localeCompare(b.id));
  const best = pool[0];
  if (!browse && partialName(query, best.term) && !state)
    return {
      places: pool.slice(0, 4).map(short),
      missing: "Only part of the place name matched. Which government and state do you mean?",
    };
  return {
    terms: [best.term, ...(state ? [state.term] : [])],
    places: pool
      .filter((p) => p.term === best.term && score(p) >= score(best) - 6)
      .filter((p, i, a) => a.findIndex((o) => o.id === p.id) === i)
      .slice(0, 12)
      .map(short),
  };
}

export async function resolve(db: D1Database, query: string, browse = false) {
  return (await locate(db, query, browse)).places;
}
