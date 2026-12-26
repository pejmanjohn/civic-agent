import { almost, everyday, people } from "./everyday.ts";
import { isOrdinary } from "./ordinary.ts";
import { normalize, weak, type Place } from "./lookup.ts";
import { vocabulary } from "./vocabulary.ts";
import { asksAbout } from "./wording.ts";

/* When a word in a sentence is a place. A wrong place is the worst thing an answer can have, so nothing is one without evidence:
   its state beside it in any form, a word like "in" or "near" before it, or a name that means nothing else. Marathon, Black and
   Energy are towns, and hardly anybody who types those words means them. */

export type Named = Place & { term: string; population: number };

/* The sentence, word by word */

type Token = {
  word: string;
  /** "Toledo's" is about Toledo, and "St. Mary's" is a name. */
  owner?: string;
  /** "Clevelands population" has lost its mark. */
  lost?: string;
  raw: string;
  start: number;
  end: number;
  /** What stands between this word and the one before it. */
  before: string;
};
/** "N.J." is one word here, and "Winston-Salem" is two, as in the names that normalize() writes. */
export function tokens(query: string): Token[] {
  const out: Token[] = [];
  let last = 0;
  for (const m of query.matchAll(/[\p{L}\p{N}](?:['’.]?[\p{L}\p{N}\p{M}])*\.?/gu)) {
    const raw = m[0];
    const joined = /^(?:\p{L}\.){1,2}\p{L}{0,3}\.?$/u.test(raw) ? raw.replaceAll(".", "") : raw;
    const parts = normalize(joined).split(" ");
    for (const [i, word] of parts.entries()) {
      if (!word) continue;
      const owner = i === parts.length - 1 && /['’]s$/.test(raw) ? word.replace(/s$/, "") : undefined;
      out.push({
        word,
        ...(owner && { owner }),
        ...(!owner && /^[a-z]{5,}s$/.test(word) && !word.endsWith("ss") && { lost: word.slice(0, -1) }),
        raw,
        start: m.index,
        end: m.index + raw.length,
        before: i ? " " : query.slice(last, m.index),
      });
    }
    last = m.index + raw.length;
  }
  return out;
}
const shouts = (query: string) => !/\p{Ll}/u.test(query);
/** "Is There a Pool in Bend Or Not" has a capital on every longer word, so a capital says nothing. */
const title = (all: Token[]) =>
  all.length > 3 &&
  !/^\p{Ll}/u.test(all[0].raw) &&
  all.every((t) => t.word.length < 4 || !/^\p{Ll}/u.test(t.raw));

/* The states, in every form that people write */

const written: Record<string, string> = {
  al: "Alabama|ala",
  ak: "Alaska",
  az: "Arizona|ariz",
  ar: "Arkansas|ark",
  ca: "California|calif|cali|cal",
  co: "Colorado|colo",
  ct: "Connecticut|conn",
  de: "Delaware|del",
  fl: "Florida|fla",
  ga: "Georgia",
  hi: "Hawaii|hawai i",
  id: "Idaho|ida",
  il: "Illinois|ill|ills",
  in: "Indiana|ind",
  ia: "Iowa",
  ks: "Kansas|kans|kan",
  ky: "Kentucky|ken",
  la: "Louisiana",
  me: "Maine",
  md: "Maryland",
  ma: "Massachusetts|mass",
  mi: "Michigan|mich",
  mn: "Minnesota|minn",
  ms: "Mississippi|miss",
  mo: "Missouri",
  mt: "Montana|mont",
  ne: "Nebraska|nebr|neb",
  nv: "Nevada|nev",
  nh: "New Hampshire|n h",
  nj: "New Jersey|n j",
  nm: "New Mexico|n mex|new mex|n m",
  ny: "New York|n y",
  nc: "North Carolina|n carolina|n c",
  nd: "North Dakota|n dakota|n dak|n d",
  oh: "Ohio",
  ok: "Oklahoma|okla",
  or: "Oregon|oreg|ore",
  pa: "Pennsylvania|penna|penn",
  ri: "Rhode Island|r i",
  sc: "South Carolina|s carolina|s c",
  sd: "South Dakota|s dakota|s dak|s d",
  tn: "Tennessee|tenn",
  tx: "Texas|tex",
  ut: "Utah",
  vt: "Vermont",
  va: "Virginia",
  wa: "Washington|washington state|wash",
  wv: "West Virginia|w virginia|w va|wva|west va",
  wi: "Wisconsin|wisc|wis",
  wy: "Wyoming|wyo",
  dc: "District of Columbia|d c",
  pr: "Puerto Rico|p r",
  gu: "Guam",
  vi: "U.S. Virgin Islands|virgin islands|usvi",
  as: "American Samoa",
  mp: "Northern Mariana Islands|cnmi",
};
type Form = { state: string; full: string; form: string };
const forms = new Map<string, Form>();
for (const [state, all] of Object.entries(written)) {
  const full = all.split("|")[0];
  for (const form of [...all.split("|").map(normalize), state]) forms.set(form, { state, full, form });
}
/** The shorter ways to write a state that aren't its code: "mass", "penn", "calif". */
export const shortNames = (code: string) => [
  ...(written[code] ?? "").split("|").slice(1).map(normalize),
  ...(code === "nj" ? ["jersey"] : []),
];
/** The state that exactly these words are: "georgia", "ga", "n carolina", "jersey". */
export const stateNamed = (words: string) => forms.get(words)?.state ?? (words === "jersey" ? "nj" : undefined);
/** The state that a few words name, such as "the college one in ohio". */
export function stateIn(said: string): { code: string; name: string } | undefined {
  const text = ` ${normalize(said)} `;
  // West Virginia before Virginia.
  for (const [code, all] of Object.entries(written).sort(([, a], [, b]) => b.indexOf(" ") - a.indexOf(" "))) {
    const [name] = all.split("|");
    if (text.includes(` ${normalize(name)} `) || shortNames(code).some((s) => text.includes(` ${s} `)))
      return { code, name };
  }
}
/** These are words, too. They mean a state only where a state stands: after a name, and written like one or at the end. */
const words = new Set(
  "al ala ark as cal co de del hi id ida ill in ind ken la ma mass md me mi miss mo mont ms mt oh ok or ore pa penn va vi wash".split(
    " ",
  ),
);
/** These are the plainest words of all. After an everyday name in small letters, they need more: "how much did it bend or". */
const risky = new Set("as de hi id in la me oh ok or".split(" "));
/** Does a state come next? "Barbour Co., Alabama", "dane co wi" and "Boone Co. in Nebraska" have one, and "boulder co or
    denver" doesn't. */
export function stateNext(rest: string): boolean {
  const inside = /^\s*in\s+(?=\p{L})/iu.exec(rest);
  if (inside && stateNext(rest.slice(inside[0].length))) return true;
  const [, comma, first] = /^\s*(,?)\s*([\p{L}.]+)/u.exec(rest) ?? [];
  if (!first) return false;
  const next = normalize(rest).split(" ");
  const n = [3, 2, 1].find((n) => next.length >= n && forms.has(next.slice(0, n).join(" ")));
  if (!n) return false;
  return n > 1 || !words.has(next[0]) || !!comma || next.length === 1 || /^\p{Lu}/u.test(first);
}
/** What follows when it is the word after all: mass transit, wash the car, Penn State. */
const notState: Record<string, RegExp> = {
  mass: /^(?:transit|shoot|produc|market|gather|casualt|times?$|schedule|appraisal|vaccin|layoff|evict|text|email|notif|arrest|mail|graves?$)/,
  wash: /^(?:the|my|your|their|his|her|our|an?|cars?|dogs?|windows?|clothes|up|out|away|off|it|them|and|day|station|bays?|racks?)$/,
  miss: /^(?:the|my|an?|it|out|your|our|their|this|that|trash|pickup|work|school)$/,
  ill: /^(?:with|and|from|be|get|have|call|take|go|pay|need|if|people|patients?)$/,
  penn: /^(?:state|station|ave|avenue|st|street|relays|medicine)$/,
  del: /^(?:rio|mar|norte|sol|city|monte|taco)$/,
  cal: /^(?:state|poly|fire|trans|osha|fresh)$/,
  buffalo: /^(?:wings?|sauce|chicken|plaid|nickels?|meat|burgers?)$/,
  boston: /^(?:market|cream|terriers?|butt|baked)$/,
  philadelphia: /^(?:cream|cheesesteaks?)$/,
  manhattan: /^(?:clam|cocktail)$/,
  denver: /^(?:boot|boots|omelet)$/,
  cheyenne: /^mountain$/,
  chicago: /^(?:style|dogs?)$/,
};
/** After a name, these say that it isn't in this country: "Vancouver BC", "Birmingham, England". */
const abroad =
  /^(?:bc|canada|ontario|quebec|alberta|england|uk|scotland|ireland|france|italy|germany|spain|greece|australia|japan|china|india|brazil|cuba|philippines)$/;

export type Spelled = {
  /** The question with each state after a name written out, and without an "us" that means the people who ask. */
  query: string;
  /** The names that have their state beside them, each with the places it can be in that state. */
  explicit: { term: string; state: string; full: string; places: Named[] }[];
  /** A word with a state after it that has no such name: "Wooster mass", "berkley calif". It may be a misspelled town of that state. */
  strange?: { word: string; state: string; full: string };
};
/** Before these, a word that is also a town stays a word: "a marathon in Florida", "how much energy Illinois uses". */
const article =
  /^(?:the|a|an|this|that|these|those|my|our|your|its|his|her|their|each|every|any|no|some|much|many|more|less|fewer|most|all|next|last|first|new|public|local|what|which|own|same|another|other|only|like)$/;
const LONGEST = 12;

export async function spelledOut(
  query: string,
  /** The places with one of these names in one of these states. */
  find: (terms: string[], states: string[]) => Promise<Named[]>,
): Promise<Spelled> {
  const all = tokens(query);
  const loud = shouts(query);
  const cuts: { start: number; end: number; text: string }[] = [];
  type Mention = Form & {
    at: number;
    size: number;
    bare: boolean;
    names: { term: string; from: number; apart: boolean }[];
  };
  const mentions: Mention[] = [];
  for (let i = 1; i < all.length; i++) {
    const joined = (n: number) =>
      all
        .slice(i, i + n)
        .map((t) => t.word)
        .join(" ");
    const size = [3, 2, 1].find((n) => i + n <= all.length && forms.has(joined(n)));
    if (!size) continue;
    const said = forms.get(joined(size))!;
    const sure = !words.has(said.form);
    // "Salem in Oregon", but not "Salem in or".
    const apart = all[i - 1].word === "in" && sure;
    const to = apart ? i - 1 : i;
    const names = [];
    for (let from = to - 1; from >= Math.max(0, to - LONGEST); from--) {
      const term = all
        .slice(from, to)
        .map((t) => t.word)
        .join(" ");
      if (term.length > 1) names.push({ term, from, apart });
      // A name doesn't run over the end of a sentence. "St. Paul" and "Ft. Worth" do have a stop inside.
      if (/[;:?!]|\.\s/.test(all[from].before)) break;
    }
    const way = sure || stands(all, i, size, said, loud);
    if (way) mentions.push({ ...said, at: i, size, names, bare: way === "bare" });
    // Kings Park West is in Virginia, so "west virginia" can also end a name.
    i += /^west v/.test(said.form) ? 0 : size - 1;
  }
  const terms = [...new Set(mentions.flatMap((m) => m.names.map((n) => n.term)))];
  const rows = terms.length ? await find(terms, [...new Set(mentions.map((m) => m.state))]) : [];
  const found: { m: Mention; best: { term: string; from: number; places: Named[] } }[] = [];
  for (const m of mentions) {
    const hits = m.names
      .map((n) => ({
        ...n,
        // The Hill Country is a part of Texas, and Hill Country Village is a town of 900 people.
        places: rows.filter(
          (r) =>
            r.term === n.term &&
            stateOf(r.id) === m.state &&
            !(
              r.kind === "city" &&
              r.population < 5000 &&
              isWord(r.term) &&
              / village$/i.test(r.name) &&
              normalize(r.name) !== r.term
            ),
        ),
      }))
      // Why, Arizona, is a town. "Why Arizona has no water" isn't about it.
      .filter(
        (n) =>
          n.places.length &&
          n.term !== "state" &&
          (!weak.has(n.term) ||
            (before.has(all[n.from - 1]?.word ?? "") && /^\p{Lu}/u.test(all[n.from].raw))),
      );
    const best = hits
      .filter(({ term, from, apart }) => {
        const plain = isWord(term) && !(units.test(term) && term.includes(" "));
        // "washington pa population" has a small "pa" in the middle, so the name has to be one for sure.
        // At the beginning, as in "troy mi water shut off", there is nothing else that it could belong to. "Co" can be a county.
        const begins = !from && !risky.has(m.form) && m.form !== "co";
        if (m.bare && !begins && (plain || people.has(term)) && !before.has(all[from - 1]?.word ?? ""))
          return false;
        if (!plain) return true;
        const back = all[from - 1]?.word ?? "";
        if (from && article.test(back)) return false;
        if (!apart && !risky.has(m.form)) return true;
        // "a marathon in Florida" and "is it normal in": the name needs a word like "in" before it, or a capital.
        return (
          !from ||
          before.has(back) ||
          vocabulary.has(back) ||
          (/^\p{Lu}/u.test(all[from].raw) && !loud && from > 0)
        );
      })
      .sort((a, b) => b.term.length - a.term.length)[0];
    if (best) found.push({ m, best });
  }
  // "Lake Michigan Beach, Mich." isn't a Lake in Michigan: that state is a part of a longer name with a state of its own.
  const whole = found.filter(
    ({ m }) =>
      !found.some(
        (o) =>
          (o.best.from <= m.at && m.at + m.size <= o.m.at) ||
          (o.m !== m && o.m.at < m.at && m.at < o.m.at + o.m.size),
      ),
  );
  const [odd] = found.length ? [] : mentions.filter((m) => {
    const at = m.at - (m.names[0]?.apart ? 2 : 1), word = all[at]?.word ?? "", back = all[at - 1]?.word ?? "";
    // Where a town stands: at the beginning, after "in", or in a question of a few words. "Fireworks Ohio" is about a thing.
    return /^[a-z]{5,32}$/.test(word) && !isWord(word) && !weak.has(word) && !asksAbout(word) && !forms.has(word) &&
      // "Boson, Massachusetts" and nothing else can only be a town.
      ((!at && all.length === m.at + m.size && all[m.at].before.includes(",")) || (!vocabulary.has(word) && !people.has(word) && !almost.has(word) && !isOrdinary(word))) && (!at || before.has(back) || all.length < 6);
  });
  const strange = odd && { word: all[odd.at - (odd.names[0].apart ? 2 : 1)].word, state: odd.state, full: odd.full };
  const explicit = whole.map(({ m, best }) => ({
    term: best.term,
    state: m.state,
    full: m.full,
    places: best.places,
  }));
  for (const { m } of whole)
    cuts.push({ start: all[m.at].start, end: all[m.at + m.size - 1].end, text: m.full });
  for (const [i, t] of all.entries())
    if (t.word === "us" && isPronoun(all, i, loud)) cuts.push({ start: t.start, end: t.end, text: " " });
  let out = query;
  for (const c of cuts.sort((a, b) => b.start - a.start))
    out = out.slice(0, c.start) + c.text + out.slice(c.end);
  return { query: out, explicit, ...(strange && { strange }) };
}
const stateOf = (id: string) => id.split("/")[0];

/** Whether "or", "Mass" or "me" stands where a state stands. The name before it is checked by whoever asks. */
function stands(all: Token[], i: number, size: number, { form }: Form, loud: boolean): boolean | "bare" {
  const { raw, before } = all[i];
  if (/['’]/.test(raw)) return false;
  const next = all[i + size];
  const ends = !next || /[.?!;:,)\n]/.test(next.before) || /^\d{5}$/.test(next.word) || /\.$/.test(raw);
  const comma = before.includes(",");
  // "Ashland, Miss. trash pickup" is written like a state.
  const meant =
    (comma && /\.$/.test(raw)) ||
    (/^(?:ill|miss|wash)$/.test(form) && /^\p{Lu}/u.test(raw) && !loud && !title(all));
  if (next && !meant && notState[form]?.test(next.word)) return false;
  const letters = raw.replaceAll(".", "");
  if (!loud && /^\p{Lu}{2,}$/u.test(letters)) return true;
  if (ends) return true;
  if (form.length < 3) {
    if (/^\p{Lu}\p{Ll}$/u.test(letters)) return !risky.has(form) || !title(all);
    // "Boise id taxes" can only be Idaho. "Gary in January", "Albany or Troy" and "is Tulsa ok with it" can be something else.
    if (
      /^(?:in|or|as)$/.test(form) ||
      (form === "ok" && /^(?:with|to|for|if|now|today|after)$/.test(next.word))
    )
      return false;
    return "bare";
  }
  return comma || /^\p{Lu}\p{Ll}/u.test(letters) || !article.test(next.word);
}
/** "Nobody told us" isn't about the United States. "US" and "the us" are. */
function isPronoun(all: Token[], i: number, loud: boolean) {
  const { raw } = all[i];
  if (!loud && /^U\.?S\.?$/.test(raw)) return false;
  const [back, next] = [all[i - 1]?.word ?? "", all[i + 1]?.word ?? ""];
  if (!back) return /^(?:all|both|guys|folks|locals|people|residents|renters|homeowners|seniors)$/.test(next);
  // "How many people are there in us", and "nobody has faith in us".
  if (back === "in")
    return !all.some((t) =>
      /^(?:many|average|population|highest|lowest|most|rate|states|cities)$/.test(t.word),
    );
  return !/^(?:the|across|entire|whole|continental|vs|versus)$/.test(back);
}

/* A name without its state */

export const before = new Set(
  "in of near for at from around outside to by toward towards through throughout within".split(" "),
);
const municipal = new Set("city town village borough township municipality county parish".split(" "));
/** The words that can follow a name. After "mobile" in "in mobile homes" comes a thing, so that isn't Alabama. */
const follows = new Set(
  "is are was were be has have had do does did can could will would should may might must and or but to for from on at by with that this these those who what when where why how please now today tonight tomorrow yesterday last next since before after during about if because without it they we i you he she my our your the a an not so than vs versus compared as per each every any still just also yet right near thanks again all over city county state schools school police proper area public".split(
    " ",
  ),
);
const does = /^(?:does|did|is|was|has|can|could|will|should|would|do|why|when)$/;
const verb =
  /^(?:have|has|allow|allows|spend|spends|owe|owes|pay|pays|collect|get|gets|need|needs|offer|charge|charges|use|own|run|runs|tax|plow|pick|fix|keep|still|even|growing|shrinking|losing|safe|broke|in|a|an|the|more|less|require|requires|provide|provides|make|let|accept|do|take|sell|ban|go|raise|vote|compare|compares|pass|approve|cut|close|decide|lose|poor|rich|growing)$/;
/** Large cities with an everyday name that nearly always mean the city, unless "a" or "the" stands before them. */
export const cities = new Set(
  "queens phoenix mesa aurora anchorage reno buffalo pueblo davenport redding champaign troy auburn flagstaff waterloo billings quincy tupelo bossier".split(
    " ",
  ),
);
/** After "in" or "near", these mean the city, too. "In reading", "at sunrise" and "to temple" don't. */
export const inside = new Set(
  "bend boulder bowie bristol buckeye canton centennial chandler chino concord corona draper fishers flint franklin garland gilbert grapevine greenwood highland kyle largo meridian mesquite midland mobile newton oceanside palatine paramount parker ponce portage providence revere riverside rogers sandy sparks upland vista warren wellington bellflower".split(
    " ",
  ),
);
const kin =
  /^(?:mr|mrs|ms|dr|miss|sir|uncle|aunt|cousin|named|called|friend|friends|neighbor|neighbors|neighbour|brother|sister|boss|judge|officer|senator|president|governor|mayor|congressman|congresswoman|representative|rep|justice|coach|pastor|saint|st)$/;
const family =
  /^(?:husband|wife|son|sons|daughter|daughters|kid|mom|mum|dad|mother|father|nephew|niece|grandson|granddaughter|grandma|grandpa|boyfriend|girlfriend|fiance|partner|roommate|baby|toddler|dog|cat|puppy|uncle|aunt|cousin|brother|sister|friend|named|mr|mrs|ms|dr|miss)$/;
const streets =
  /^(?:street|st|ave|avenue|road|rd|blvd|boulevard|lane|ln|drive|dr|hwy|highway|pkwy|parkway|pike|terrace)$/;
/** "On Clinton Street" and "the light at Lincoln and Washington" name streets. */
function onStreet(all: Token[], at: number, size: number) {
  const word = (i: number) => all[i]?.word ?? "";
  const back = word(at - 1);
  if (streets.test(word(at + size)) && /^(?:on|off|down|along|at|near|to|the|and|of)$/.test(back))
    return true;
  // "At Riverside Park in Moline" is about Moline.
  if (back === "at" && /^(?:park|mall|church|hospital|cemetery|school|plaza)$/.test(word(at + size)))
    return true;
  const met = (i: number) =>
    word(i) === "at" ||
    (/^(?:of|on)$/.test(word(i)) && /^(?:corner|intersection|light|sign|signal)$/.test(word(i - 1)));
  if (word(at + size) === "and" && at + size + 1 < all.length && met(at - 1)) return true;
  return back === "and" && [3, 4].some((n) => met(at - n));
}
/** Before a name, these speak of a person. */
const spoken =
  /^(?:is|are|was|were|ask|asks|asked|tell|call|calls|told|about|with|and|or|did|does|do|to|by|for|from|of|says?|said|know|knows|met|meet|see|saw|like|love|hate|miss|thank|thanks|vote|voted|against|who|whos)$/;
const wordsOfSpanish =
  /^(?:q|tan|cuantos|cuantas|bomberos|policias?|escuelas?|peligros[oa]|crimen|casero|calefaccion|prende|llamo|aqui|corte|carta|jurado|hablo|ingles|llego|estoy|bien|impuestos?|venta|dinero|paga|pagan|cobran|vivo|vivir|segur[oa]|licencia|manejar|sacar?|dia|esta|estan|hace|hacer|sin|con|sobre|mas|menos|mucho|mucha|puede|puedo|tomar|el|la|los|las|un|una|de|del|en|que|como|cuando|donde|cual|quien|por|para|con|mi|mis|su|es|son|esta|hay|necesito|quiero|puedo|tengo|abre|abren|cuanto|cuanta|cuesta|basura|calle|ciudad|escuela|agua|pagar|pago|multa|permiso|ayuda|renta|se|le|lo|al|y|o|si|muy|donde|dónde|cuándo|cómo|qué)$/;
export const spanish = (all: { word: string }[]) =>
  all.length > 2 && all.filter((t) => wordsOfSpanish.test(t.word)).length >= Math.max(2, all.length * 0.4);
/** What a town has, and a person doesn't: "Wilson's budget", "Duncan's crime rate". */
const asked =
  /^(?:council|budget|police|schools?|crime|taxes|population|water|mayor|city|debt|state|representatives?|senators?|on|spending|streets|roads|parks|library|libraries|trash|public|fire|downtown|property|sales|unemployment|median|average)$/;
const units = /\b(?:county|parish|borough|township)$/;
/** After a name at the beginning, the question begins here. */
const opens =
  /^(?:what|whats|how|hows|who|whos|when|whens|why|pay|pays|spends?|owes?|taxes|crime|rents?|budget)$/;

/** The state that stands at this word, when it can be nothing else. Without one, any state will do. */
function stateAt(all: Token[], i: number, own?: string) {
  if (!all[i]) return own;
  const two = all[i + 1] && forms.get(`${all[i].word} ${all[i + 1].word}`);
  const said = two ?? forms.get(all[i].word);
  return said && !words.has(said.form) ? said.state : own;
}

/** Whether every word of a name is one that people also use for other things. */
export function isWord(term: string) {
  const own = term.replace(/ (?:schools?|school district|isd)$/, "");
  return own.split(" ").every((w) => everyday.has(w) || w.length === 1 || /^\d+$/.test(w) || weak.has(w));
}

/** 3 is certain, 2 is enough, 1 could be offered and never taken, and 0 is only a word. */
export function evidence(all: Token[], query: string, p: Named): 0 | 1 | 2 | 3 {
  const loud = shouts(query);
  const name = p.term.split(" ");

  let best: 0 | 1 | 2 | 3 = 0;
  for (let at = 0; at + name.length <= all.length; at++) {
    const last = all[at + name.length - 1];
    if (
      !name.every(
        (w, i) =>
          all[at + i].word === w ||
          (i === name.length - 1 &&
            (last.owner === w ||
              (last.lost === w && !isWord(p.term) && !people.has(last.word)) ||
              // "Flints water": nobody has several of them before something that a city has.
              (last.lost === w && p.population >= 50_000 && asked.test(all[at + name.length]?.word ?? "")))),
      )
    )
      continue;
    const back = all[at - 1]?.word ?? "";
    const next = all[at + name.length];
    const grade = one(all, p, name.length, at, back, next, loud || title(all));
    if (grade > best) best = grade;
  }
  return best;
}
/** The state of a question that ends with its code: "Lawrence Township unemployment nj". "Is it safe for me" ends with a word. */
export function codeAtEnd(all: Token[], query: string): string | undefined {
  const last = all.at(-1);
  if (!last || all.length < 3 || !/^[a-z]{2}$/.test(last.word)) return;
  if (risky.has(last.word) && (shouts(query) || !/^\p{Lu}{2}$/u.test(last.raw))) return;
  return forms.get(last.word)?.state;
}
function one(
  all: Token[],
  p: Named,
  size: number,
  at: number,
  back: string,
  next: Token | undefined,
  noCapitals: boolean,
): 0 | 1 | 2 | 3 {
  // The name by itself, or with a word like "the" or "please".
  if (
    all.every(
      (t, i) =>
        (i >= at && i < at + size) || /^(?:the|city|town|of|village|county|please|in|hi|hello)$/.test(t.word),
    )
  )
    return 3;
  if (back === "of" && municipal.has(all[at - 2]?.word ?? "")) return 3;
  const capital =
    !noCapitals &&
    at > 0 &&
    all.slice(at, at + size).every((t) => /^\p{Lu}/u.test(t.raw) || weak.has(t.word));
  const led = before.has(back);
  const ends = !next || /[.?!;:,)]/.test(next.before);
  if (onStreet(all, at, size)) return 0;
  // Washington, D.C., is a city, too, and nothing else is called that.
  if (p.id === "dc" && p.term === "dc") return 2;
  if (p.kind === "state" || p.kind === "country") {
    // "Is the jersey near my house" is about a shirt.
    if (p.term.length > 2 && p.kind === "state" && isWord(p.term))
      return /^(?:in|near|from|outside|around)$/.test(back) ? 2 : 0;
    if (p.term.length > 2) return led ? 3 : 2;
    // A code by itself: "in TX", "TX population". "Do i need id" isn't Idaho.
    // "LA crime" and "pa taxes" begin with one, too.
    if (!at && next && !risky.has(p.term === "la" ? "" : p.term) && asksAbout(next.word)) return 2;
    // The state's own insurance for long-term care.
    if (p.term === "wa" && next?.word === "cares") return 2;
    // "Hamptons ny": the word before it can only be a name.
    const named = /^[a-z]{4,}$/.test(back) && !isWord(back) && !asksAbout(back) && !vocabulary.has(back);
    if (!words.has(p.term))
      return led ||
        named ||
        (!noCapitals && /^\p{Lu}+$/u.test(all[at].raw)) ||
        (!at && next && asksAbout(next.word))
        ? 2
        : 0;
    return led && !noCapitals && /^\p{Lu}+$/u.test(all[at].raw) ? 2 : 0;
  }
  if (next && (notState[p.term]?.test(next.word) || (abroad.test(next.word) && !stateAt(all, at + size + 1))))
    return 0;
  // "Hamptons NY" isn't Hampton, Virginia. A name with its own state beside it never comes here.
  if (next && stateAt(all, at + size, stateOf(p.id)) !== stateOf(p.id)) return 0;
  // Texas Township, Michigan, and Nevada, Missouri, need their own state after them.
  const alike = forms.get(p.term);
  if (alike && p.term === normalize(alike.full) && p.term !== "new york") return 0;
  // In Spanish, "saco" and "casa" are words. A name comes after "en".
  if (spanish(all)) return back === "en" && (capital || !isWord(p.term)) ? 2 : 0;
  const word = isWord(p.term);
  // "Saint cloud population": nobody writes that and means a cloud.
  if (size > 1 && /^(?:saint|st) /.test(p.term)) return led || capital ? 3 : 2;
  // "My husband Houston" and "Charlotte is 5, can she start kindergarten". Any name can be somebody's.
  if (
    size === 1 &&
    (family.test(back) ||
      (!at &&
        /^(?:is|was|needs|wants|got|lost|has)$/.test(next?.word ?? "") &&
        all.some((t) => /^(?:she|he|her|him|his|hers)$/.test(t.word))))
  )
    return 0;
  if (!word && !(size === 1 && people.has(p.term))) return led || capital ? 3 : 2;
  // Orange County is a name, and "what county" isn't.
  if (units.test(p.term) && size > 1) return /^(?:what|which|my|our|your|any|every|each)$/.test(back) ? 0 : 2;
  const first = at === 0;
  const last = at + size === all.length;
  // People in Cherry Hill Township say Cherry Hill.
  const whole = normalize(p.area?.name ?? p.name);
  const itsName =
    whole === p.term || whole.replace(/^town of | (?:charter township|township|town)$/g, "") === p.term;
  // "Whats the property tax like, phoenix": what stands alone behind the comma, or before it, is where they are.
  if (
    itsName &&
    p.population >= (size > 1 ? 10_000 : 25_000) &&
    all.length > size + 2 &&
    !/^(?:reading|surprise|independence)$/.test(p.term) &&
    ((last && /,/.test(all[at].before)) || (first && !!next && /,/.test(next.before)))
  )
    return 2;
  if (article.test(back) || kin.test(back)) return 0;
  const asks = does.test(back) && !!next && verb.test(next.word);
  if (!word) {
    // "I talked to Beverly", "ask Allen about it" and "how much does Floyd make" are about people.
    if (/^(?:in|near|outside|within|throughout|around)$/.test(back)) return 2;
    if (asks && !/^(?:make|makes|go|take|let|still|even|need|needs|own|vote|in|a|an|the)$/.test(next!.word))
      return 2;
    const large = p.population >= 100_000;
    if (next && /^(?:public|schools?|police|city|council|county|isd)$/.test(next.word)) return 2;
    if (all[at + size - 1].owner && asked.test(next?.word ?? "")) return 2;
    if (
      large &&
      first &&
      !/^(?:is|was|says?|said|has|had|wants?|and|will|did|didnt|doesnt|wont|can|told|thinks?|never|always|came|showed|called|left|took|keeps|gave|went|works|lives|needs|the|from|at)$/.test(
        next?.word ?? "is",
      )
    )
      return 2;
    return large && last && !spoken.test(back) ? 2 : 1;
  }
  // Reading is a subject, and what is left of a district's name is often one, too.
  if (
    p.term === "reading" ||
    asksAbout(p.term) ||
    p.term.split(" ").every((w) => vocabulary.has(w) || weak.has(w))
  )
    return led ? 1 : 0;
  // "Sound Transit spending": the second capital says that it is a name.
  if (p.kind === "district" || p.kind === "tribe")
    return capital || (first && size > 1 && !noCapitals && /^\p{Lu}/u.test(all[at + 1].raw)) ? 2 : 0;
  // "Hickory public schools" is the name of a district, whatever hickory is.
  const after = all
    .slice(at + size, at + size + 2)
    .map((t) => t.word)
    .join(" ");
  if (/^(?:public schools|school district|isd\b)/.test(after)) return 2;
  const stops =
    ends || follows.has(next!.word) || /^(?!parking|housing|building|zoning|funding)\w+ing$/.test(next!.word);
  const large = p.population >= 100_000;
  // "Mesa public schools" and "Orange police": the name of a large city before something that a city has.
  if (
    (large || (first && p.population >= 60_000)) &&
    next &&
    !p.term.startsWith("the ") &&
    /^(?:public|schools?|police|city|council|county|isd)$/.test(next.word)
  )
    return 2;
  // Salt Lake City and Long Beach are words together that nobody says by accident.
  // "The Land" is a name for Cleveland, and nearly always two words.
  if (size > 1 && (capital || (large && !p.term.startsWith("the ")))) return 2;
  // "In silver spring" and "of the villages". The Land is only what some people call Cleveland.
  if (
    size > 1 &&
    itsName &&
    p.population >= 25_000 &&
    stops &&
    /^(?:in|near|of|from|around|outside)$/.test(back)
  )
    return 2;
  // "Bowling green water", "fall river how much is rent" and "did traverse city raise it": two such words together, where a
  // name stands.
  if (
    size > 1 &&
    itsName &&
    (p.kind === "city" || p.kind === "town" || !!p.area) &&
    p.population >= 10_000 &&
    ((first && !!next && (asksAbout(next.word) || opens.test(next.word))) || asks)
  )
    return 2;
  if (cities.has(p.term) && (led || first || last || asks || capital)) return 2;
  if (led && stops) {
    if (capital) return 2;
    return inside.has(p.term) && /^(?:in|near|of|from|around|outside)$/.test(back) ? 2 : 1;
  }
  if (asks && p.population >= 50_000) return 2;
  // "How did Reading's council vote" has a name in it.
  return capital && (large || (!!all[at + size - 1].owner && asked.test(next?.word ?? ""))) ? 2 : 0;
}
/** One school, by its own name: "Lincoln Elementary", "John F. Kennedy Middle School", "Central High". Its name says nothing about
    where it is. A district, such as the Lincoln Elementary School District, isn't one. */
export function oneSchool(query: string): { start: number; end: number } | undefined {
  const all = tokens(query);
  for (let i = 1; i < all.length; i++) {
    const kind = all[i].word;
    if (!/^(?:elementary|middle|intermediate|primary|high|junior)$/.test(kind)) continue;
    const junior = kind === "junior" && all[i + 1]?.word === "high" ? 1 : 0;
    const school = all[i + junior + 1]?.word === "school" ? 1 : 0;
    if (kind === "junior" && !junior) continue;
    // "Is crime high in Tulsa" has no school in it, and "Kennedy High" is written with capitals.
    const named = /^\p{Lu}/u.test(all[i].raw) && /^\p{Lu}/u.test(all[i - 1].raw) && !shouts(query);
    // "My kid is bullied at washington high in sioux city". Rent can be high in Sioux City as well.
    const talked =
      ofSchool.test(query) &&
      /^(?:in|at|near)$/.test(all[i + 1]?.word ?? "") &&
      !asksAbout(all[i - 1].word) &&
      !between.test(all[i - 1].word);
    if (kind !== "elementary" && !school && !junior && !named && !talked) continue;
    // "Tulsa high school graduation rate" is about all of them.
    if (
      /^(?:schools|district|isd|grad\w*|diplomas?|drop\w*|students?|degrees?|education|tests?|math|reading|teachers?|scores?|enrollment)$/.test(
        all[i + junior + school + 1]?.word ?? "",
      )
    )
      continue;
    let from = i;
    while (from > 0 && i - from < 4 && !between.test(all[from - 1].word) && !/[,;:?!]/.test(all[from].before))
      from--;
    if (from === i) continue;
    return { start: all[from].start, end: all[i + junior + school].end };
  }
}
const ofSchool =
  /\b(?:principal|kids?|son|daughter|child|teachers?|class(?:es)?|students?|freshm[ae]n|seniors?|bull(?:y|ied|ying)|coach|football|graduat\w*|accredit\w*|overcrowded|rating|report card|attend|enroll\w*)\b/i;
const between =
  /^(?:is|are|was|were|be|does|did|do|has|have|had|will|can|could|should|would|the|a|an|to|at|in|of|for|from|by|on|near|about|with|and|or|but|my|our|your|his|her|their|this|that|which|what|when|where|how|who|why|i|we|they|there|it|if|public|good|best|local|new|old|say|says|call|like|every|any|all|only|finish\w*|start\w*|attend\w*|graduat\w*|complet\w*|leav\w*|skip\w*|kids|children|students?|people|teachers?|go|goes|went|get|gets|through|after|before|during|private|charter|nearest|closest|per|each|average|typical|many|much|more|most|no|not|into|open|close|closing|build|building|spending|into|enter\w*|than)$/;
/** Whether a place is expected here, so that a word nobody knows can be a misspelled one: "in Tuledo", "Tuledo Ohio". */
export const expected = (all: Token[], at: number, state: boolean) =>
  !/[^\p{ASCII}’]/u.test(all[at]?.raw ?? "") &&
  (before.has(all[at - 1]?.word ?? "") || all.length <= 2 || state);
