import { besideStreet, LEAD, streetAddress } from "../../site/src/country/typed.ts";
import { inSpanish, plainly } from "../../site/src/country/help.ts";
import { alarm } from "./alarm.ts";
import { isWord, stateNamed } from "./evidence.ts";
import { people } from "./everyday.ts";
import { normalize } from "./lookup.ts";
import { signs } from "./meanings.ts";

/* What may go to the Census Bureau: a house number, a street, a town, a state and a ZIP code, and never another word of a message. A page
   can be old, and somebody can send us an address without one, so this is held here.

   First the whole message is listened to. Then it is only cut at its two ends: what stands before the house number, and what stands after
   the state or the ZIP code. Nothing is taken out of the middle, because "527 St Charles Ave" is one street. And when something is left
   that is no address, nothing is sent. Asking somebody to type it again is better than guessing which of their words belong to it. */

export type Only =
  /** This goes to the bureau, and it is a piece of what they typed. */
  | { address: string }
  /** Somebody may be in danger, so nobody looks up where they are. */
  | { danger: true; es: boolean }
  /** `words` says that other words stand with it. Otherwise the town and the ZIP code are missing. */
  | { ask: "words" | "town" };

/** Phrases of danger. A street can be called Gunshot Lane or Suicide Hill, and none is called one of these. */
const PHRASE =
  /\b(?:shots? (?:were |are |was )?fired|shots? being fired|active shooter|shooting (?:at|here|now)|(?:please |pls |plz )?help (?:me|us|him|her|please|pls|now)|please help|pls help|plz help|need(?:s)? help|send (?:help|someone|somebody|police|the police|an ambulance|cops)|call (?:911|the police|the cops|an ambulance|cops|police)|come (?:quick|quickly|now|fast)|hurry|(?:has|with|got|pulled|pointed) (?:a |his |the )?(?:gun|knife|weapon)|kill(?:s|ed|ing)? (?:me|us|him|her|myself)|hurting (?:me|us|him|her|myself)|not breathing|cant breathe|can t breathe|bleeding|unconscious|overdos\w*|hay (?:disparos|un hombre armado|fuego|humo)|ayud(?:a|ame|enme|enos|en|eme) ?(?:me|por favor)?|llam(?:a|e|en) (?:al 911|a la policia)|(?:con|tiene|trae) (?:un |una |el |la )?(?:arma|pistola|cuchillo)|me (?:quiere|va a|quieren|van a) (?:matar|pegar|golpear)|me (?:pega|golpea|sigue|persigue)|no (?:respira|puedo respirar))\b/;
const HOTLINE = /(?<![\d-])(?:9\s?-?1\s?-?1|988)(?![\d-])/;

const WORD = /[\p{L}\d#][\p{L}\d.'’/&#-]*/gu;
/** Codes that are everyday words, too. In small letters they count only right after a town that is there. */
const WORDY = new Set("in or me ok hi oh la id de as pa ma al mo co mt".split(" "));

const KIND =
  /^(?:st|street|str|ave?|av|avenue|rd|road|blvd|boulevard|dr|drive|ln|lane|pl|place|ter|terr|terrace|cir|circle|hwy|highway|pkwy|parkway|sq|square|trl|trail|plz|plaza|broadway|routes?|rte|rt|pike|turnpike|tpke|alley|aly|xing|crossing|expy|expressway|fwy|freeway|cove|cv|calle|cll|c|avenida|carr|carretera|camino|paseo|via|vereda|callejon|ct|court|way|loop|row|run|path|walk|point|pt|bypass|causeway|cswy|hollow|holw|ridge|hill|hills|bend|glen|grove|heights|hts|landing|manor|mall|park|pass|ramp|spur|view|vista|vis|commons|green|gate|esplanade|line|pkway|hiway|frontage|service|access|interstate|i|us|sr|cr|fm|rr|hc|km|embarcadero|concourse|center|centre|ctr|plaza|quay|wharf|pier|beltway|speedway|raceway|thruway|cutoff|corner|corners|corso|promenade|alameda|rambla|ruta|urb|villa|campus|estates?|str[ae]+de|gade|garden|gardens|junction|jct|mews|oval|trace|trafficway|valley|village|walkway)$/;
/** What can come after the kind of street: a direction, a number, a letter, and the door or the building. */
const AFTER = /^(?:[nsew]|[ns][ew]|north|south|east|west|north(?:east|west)|south(?:east|west)|ext|extend|extension|rfd\d*|drawer|apt|apartment|unit|suite|ste|suit|rm|room|fl|flr|floors?|bldg|building|lot|trlr|trailer|spc|space|dept|pmb|mail|stop|ms|box|po|p|o|slip|hangar|wing|level|lower|upper|front|frnt|rear|entrance|townhouse|no|side|bsmt|basement|office|ofc|penthouse|ph|hall|annex|courthouse|city|town|county|municipal|center|complex|tower|stage|\d+(?:st|nd|rd|th)?|(?:\d+-?[a-z]{0,2})(?:-\d+)?|[a-z]-?\d*|#\S*|1st|2nd|3rd|first|second|third|fourth|fifth|bus|business|old|new|and|&)$/;
/** These kinds of street stand before the name: "Calle Luna", "Highway 61". */
const LEADS = /^(?:calle|cll|c|avenida|carr|carretera|camino|paseo|via|vereda|callejon|routes?|rte|rt|ruta|hwy|highway|hiway|plaza|interstate|us|sr|cr|fm|rr|hc|km|urb|villa|alameda|corso|rambla|estate)$/;
/** The plain ones, which end the name of a street. What stands after one of these is looked at closely. */
const HARD = /^(?:st|street|str|ave?|av|avenue|rd|road|blvd|boulevard|dr|drive|ln|lane|ter|terr|terrace|cir|circle|hwy|highway|pkwy|parkway|trl|trail|plz|route|rte|pike|turnpike|tpke|expy|fwy|ct|court|way|pl)$/;

/** In Puerto Rico an address begins with the road, and goes on with the neighborhood: "Carr 159 Km 9 Ramal 618 Bo Cuchillas". */
const SPANISH = /^(?:carr|carretera|calle|cll|urb|urbanizacion|avenida|bo|bda|barriada|barrio|sector|sect|sec|ramal|res|residencial|edif|edificio|cond|condominio|ext|parcelas?|parc|comunidad|pda|parada|km|hm|ruta|esq|esquina|int|reparto|repto|mansiones|jardines|villas?|alturas|estancias|hacienda)$/;
const FRONT = /(?:^|[\s,.;:])((?:carr|carretera|calle|cll|urb|urbanizaci[oó]n|ave|avenida|bo|bda|barriada|barrio|sector|ramal|res|residencial|edif|edificio|cond|condominio|ext|parcelas?|comunidad|pda|parada|ruta|esq|reparto|repto|camino|paseo|v[ií]a|villas?|jardines|alturas)\b\.?[^;:!?]*)$/iu;
/** "Highway 39" and "Rt. 3" have the road right before the number, in every state. */
const ROAD = /(?:^|[\s,.;:])((?:(?:north|south|east|west|[nsew]|old|state|us|u\.s\.|county)\s+)?(?:highway|hwy|route|rte|rt)\.?\s*)$/iu;

/** Whether a message sounds like danger, without asking the database. */
export const sounds = (typed: string) => PHRASE.test(` ${normalize(typed)} `) || HOTLINE.test(typed.replace(/^\s*\d+\s+/, "")) || grave(typed);

const DIRECTION = /^(?:[nsew]|north|south|east|west)$/;
type Token = { raw: string; from: number; to: number; w: string };
const token = (typed: string, from: number): Token => { const raw = typed.replace(/[.'’/&-]+$/, ""); return { raw, from, to: from + raw.length, w: normalize(raw) }; };
export async function onlyAddress(db: D1Database, typed: string): Promise<Only | undefined> {
  const flat = ` ${normalize(typed)} `, es = inSpanish(typed);
  const danger = { danger: true, es } as const;
  const whole = streetAddress(typed);
  // Nothing here is an address, and somebody may still need help.
  if (!whole) return PHRASE.test(flat) || grave(typed) ? danger : undefined;
  if (PHRASE.test(flat)) return danger;
  const at0 = typed.indexOf(whole), island = /\b(?:pr|puerto rico|00[679]\d\d)\b/i.test(whole);
  const front = ROAD.exec(typed.slice(0, at0))?.[1] ?? (island ? FRONT.exec(typed.slice(0, at0))?.[1] : undefined) ?? "";
  const lead = [...front.matchAll(WORD)].map((m) => token(m[0], m.index));
  /** Where the address begins: at the house number, or at the road before it. */
  const start = lead.length < 9 && !pleads(lead) ? at0 - front.length : at0;
  const words: Token[] = [...whole.matchAll(WORD)].map((m) => token(m[0], m.index)).filter((x) => x.w);
  const said = (from: number, n: number) => words.slice(from, from + n).map((x) => x.w).join(" ").trim();
  /** The state that begins at a word, and how many words it has. */
  const stateAt = (i: number) => {
    for (const n of [3, 2, 1]) {
      const code = i + n <= words.length ? stateNamed(said(i, n)) : undefined;
      if (code) return { code, n, short: said(i, n).length === 2 };
    }
    return undefined;
  };
  // "2920 W 14000 S, Bluffdale, UT" has the grid of a town in it, and no ZIP code.
  const isZip = (i: number) => i > 1 && /^\d{5}(?:-?\d{4})?$/.test(words[i]?.raw ?? "") && !DIRECTION.test(words[i + 1]?.w ?? "");
  const names = [...new Set(words.flatMap((_, i) => (i ? [1, 2, 3, 4].filter((n) => i + n <= words.length).map((n) => said(i, n)) : [])).filter((t) => /^[a-z]/.test(t)))];
  const { results: known } = await db
    .prepare(
      `SELECT n.term,p.state FROM json_each(?1) k CROSS JOIN name_index n CROSS JOIN places p WHERE n.term=k.value AND p.id=n.id AND p.active=1 AND p.kind IN ('city','town','county','state')
      UNION SELECT a.term,p.state FROM json_each(?1) k CROSS JOIN areas a CROSS JOIN places p WHERE a.term=k.value AND p.id=a.id`,
    )
    .bind(JSON.stringify(names))
    .all<{ term: string; state: string }>()
    .catch(() => ({ results: [] as { term: string; state: string }[] }));
  const comma = (i: number) => i > 0 && whole.slice(words[i - 1].to, words[i].from).includes(",");
  /** Where the town begins that ends before a word. One of our list, or else a name in the mail: after the last comma, or after the street. */
  const kind = words.findIndex((x, i) => i > 0 && KIND.test(x.w));
  const townAt = (end: number, code?: string, /** A state and a ZIP code stand right after it. */ letter = false): { from: number; ours: boolean } | undefined => {
    // Our list has Boulder City, Nevada, as Boulder.
    const same = (term: string, name: string) => term === name || term === name.replace(/ (?:city|town|village|township|twp|borough)$/, "");
    // Parkway is a town in California, and "Wildewood Parkway, California, MD" isn't about it.
    const n = [4, 3, 2, 1].find((k) => end - k > Math.max(0, kind) && ((code === "dc" && said(end - k, k) === "washington") || known.some((x) => same(x.term, said(end - k, k)) && (!code || x.state === code))));
    if (n) {
      // "Fort Huachuca" is a name in the mail, and our list has Huachuca City.
      let from = end - n;
      while (from > 1 && !comma(from) && end - from < 4 && words.slice(1, from).some((_, i) => comma(i + 1))) from--;
      return { from: comma(from) ? from : end - n, ours: true };
    }
    let from = end - 1;
    while (from > 1 && !comma(from)) from--;
    const parted = from > 1, last = words.findLastIndex((x, i) => i > 0 && i < end && KIND.test(x.w));
    if (!parted) {
      if (last < 0) return;
      from = last + 1;
      while (from < end && isAfter(words[from])) from++;
    }
    const its = words.slice(from, end);
    if (!its.length || its.length > (parted ? 5 : 4) || its.some((x) => !/^\p{L}[\p{L}.'’-]*$/u.test(x.raw)) ) return;
    const heardOf = known.some((x) => same(x.term, said(from, end - from)));
    if (!heardOf && pleads(its)) return;
    // "Near the school" is no town. Without a comma it has to be a name that some place has, or words that are only a name.
    return parted || heardOf || letter || !its.some(everyday) ? { from, ours: false } : undefined;
  };
  // "George Washington Highway" has a town and its state in it. So they count from the kind of street on.
  const spots = words.flatMap((_, i) => { const state = i > Math.max(1, kind) ? stateAt(i) : undefined; return state ? [{ i, state, town: townAt(i, state.code, isZip(i + state.n)) }] : []; });
  const zip = words.findIndex((_, i) => isZip(i));
  // The first state after one of its towns. Then the ZIP code, and then a state after a name in the mail. "Me" and "in" are words, except at the end.
  const last = (i: number, n: number) => i + n >= words.length || isZip(i + n);
  const at =
    spots.find((s) => s.town?.ours && (zip < 0 || s.i < zip)) ??
    spots.find((s) => zip > 0 && s.i + s.state.n === zip) ??
    (zip > 0 ? undefined : spots.find((s) => s.town && (!s.state.short || !WORDY.has(said(s.i, 1)) || last(s.i, s.state.n))));
  if (!at && zip < 0) return grave(typed) ? danger : { ask: "town" };
  const end = at ? at.i + at.state.n + (isZip(at.i + at.state.n) ? 1 : 0) : zip + 1;
  const town = at ? at.town : townAt(zip);
  const middle = words.slice(1, town?.from ?? (at ? at.i : zip));
  // A telephone number, or one that is only somebody's own, however it is written and wherever it stands: seven digits with nothing but
  // signs between them. Only the house number and the ZIP code stand by themselves.
  const long = (from: string) => /(?:\d[^\p{L}\d]*){7,}/u.test(from);
  const house = words[0].raw, next = words[1];
  const left =
    !isStreet(middle, start < at0) ||
    long(whole.slice(next?.from ?? 0, words[at ? at.i : zip].from)) ||
    long(typed.slice(start, at0)) ||
    house.replace(/\D/g, "").length > 6 ||
    (/^\d{3}$/.test(house) && /^\d{4}$/.test(next?.raw ?? "") && !DIRECTION.test(words[2]?.w ?? ""));
  const before = typed.slice(0, start), after = whole.slice(words[end - 1].to), sent = typed.slice(start, at0 + words[end - 1].to);
  // The name of a street and of a town can be anything. Every other word is listened to, with its numbers.
  if (HOTLINE.test(`${before} . ${left ? whole.slice(words[0].to) : after}`)) return danger;
  const extra = [...before.matchAll(WORD), ...after.matchAll(/\p{L}[\p{L}'’]*/gu)].map((m) => normalize(m[0])).filter(Boolean);
  if (left || extra.some((w) => !LEAD.has(w) && !/^\d|^(?:gate|code|buzzer|bell|door|intercom|lobby|zip)$/.test(w) && !AFTER.test(w))) return grave(typed) || grave(`${before} . ${after}`) ? danger : { ask: "words" };
  return { address: sent.trim() };
}
/** Whether it sounds like danger. Below that the answer has the numbers to call, too, because nobody has understood the words. */
const grave = (text: string) => !!plainly(text) || [text, besideStreet(text)].some((t) => { const h = alarm(t); return !!h && (h.sure || h.p >= 0.3); });
/** "Please come" and "he is here" stand where a town could stand, and they are somebody's words. Black River and Cold Spring are towns. */
const PLEA = new Set("zself zus zhe zshe zthey zlove zparent zstranger znobody zfear zhurt zrage zcontrol zleave znow zdie zdespair ztalk zsick zweapon znot zsecret zhow".split(" "));
const pleads = (its: Token[]) =>
  its.some(
    (x, _, all) =>
      // "Camino de la Placita"
      !((all.length < 5 || all.some((o) => SPANISH.test(o.w) || /^ave?$/.test(o.w))) && /^(?:el|la|los|las|de|del|si|san|santa|mora(?:l|les|da|n)?|moreno|i)$/.test(x.w)) &&
      (/^(?:please|pls|plz|help|here|there|come|send|stop|hurry|outside|inside|near|by|behind|with|but|because|i|im|me|my|mine|he|hes|she|shes|his|her|they|we|us|you|your|is|are|was|am|has|have|whats?|who|how|where|when|why|por|favor|aqui|ahi|hay|ven|vengan|el|ella|esta|estoy|alguien|auxilio)$/.test(x.w) ||
      (!/^stephens?$/.test(x.w) && signs(`${x.w} ${x.w} ${x.w}`).some((s) => PLEA.has(s)))),
  );
/** A word of every day that is nobody's name, either. */
const everyday = (x: Token) => isWord(x.w) && !people.has(x.w);
/** A door or a road has a short number. A telephone number has a long one, and nobody else's business is in it either. */
const isAfter = (x: Token) => !/\d{5}|\d{3}-\d{4}|\d-\d+-\d/.test(x.raw) && (x.w.split(" ").every((w) => AFTER.test(w)) || /^#[a-z]?-?\d{0,4}[a-z]?$|^[a-z]{0,2}-?\d{1,4}[a-z]?$/i.test(x.raw));
/** Whether everything between the house number and the town belongs to a street. */
function isStreet(middle: Token[], begun = false): boolean {
  // "Ave Ponce de Leon"
  if ((begun || /^(?:ave?|avenue)$/.test(middle.find((x) => !isAfter(x))?.w ?? "") || middle.some((x) => SPANISH.test(x.w))) && middle.length < 16) return !pleads(middle) && middle.every((x) => !/\d/.test(x.raw) || isAfter(x));
  if (!middle.length || middle.length > 10) return false;
  // "Dr Martin Luther King Jr Blvd" and "St Paul's Pl" begin with what is no kind of street there.
  const first = middle.findIndex((x) => !/^(?:[nsew]|[ns][ew]|north|south|east|west)$/.test(x.w));
  const hard = middle.findIndex((x, i) => i > first && HARD.test(x.w)), kind = middle.findLastIndex((x) => KIND.test(x.w));
  // "200 The Embarcadero" and "450 N 100 W" have no kind of street that we know.
  if (kind < 0) {
    const rest = middle.filter((x, i) => !isAfter(x) && !(/^\d{5}$/.test(x.raw) && DIRECTION.test(middle[i + 1]?.w ?? "")));
    return rest.length < 4 && rest.every((x) => !/\d/.test(x.raw)) && !pleads(middle);
  }
  // The name of a street can be anything, and after "St" there can only be the rest of one: "St Charles Ave", "Court House Rd".
  const from = hard < 0 ? kind : hard;
  // "12 5550 Oak St" has two numbers where a house has one. The grid of a town has its direction right after each.
  if (middle.slice(0, from).some((x, i) => /\d/.test(x.raw) && !isAfter(x) && !DIRECTION.test(middle[i + 1]?.w ?? ""))) return false;
  const rest = middle.slice(from + 1).filter((x) => !isAfter(x) && !KIND.test(x.w));
  if (!rest.length) return true;
  if (rest.some((x) => /\d/.test(x.raw))) return false;
  // "124 N St George"
  if (hard < 0 && kind === first && rest.length < 3) return !pleads(rest);
  if (rest.length > 3 || pleads(rest)) return false;
  const goesOn = kind > from && middle.indexOf(rest.at(-1)!) < kind;
  return goesOn || (LEADS.test(middle[kind].w) && !rest.every(everyday)) || (/^av/.test(middle[from].w) && rest[0].w === "of");
}
