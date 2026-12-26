import { isWord, stateNamed } from "./evidence.ts";
import { bareCounties, normalize, weak } from "./lookup.ts";

/* "Not Georgia" says which one somebody does not mean. The place, the state or the kind of place after the "not" is out, everywhere: it
   isn't taken, and it isn't among the choices. What is left of the words is the question. */

export type Kind = "city" | "town" | "county" | "school" | "state";
export type Denied = {
  /** The question without what they don't mean. It can be empty. */
  rest: string;
  states: Set<string>;
  ids: Set<string>;
  kinds: Set<Kind>;
  /** "Wrong one", "not that Columbus" and "the other one": the place that we had taken. */
  here: boolean;
};
type Spot = { id: string; kind?: string };
export const isOut = (d: Pick<Denied, "states" | "ids" | "kinds">, p: Spot) =>
  d.ids.has(p.id) || d.states.has(p.id.split("/")[0]) || (!!p.kind && d.kinds.has(p.kind as Kind) && !(p.kind === "state" && !p.id));

/** Before the name: "not in", "not the one in", "not talking about", "not the city of". */
const LEAD = String.raw`(?:(?:in|from|for|about|at|of|to)\s+)?(?:(?:the|that|this)\s+)?(?:(?:one|1|ones|city|town|village|state|county|place)\s+(?:in|of|from|called|named)\s+)?(?:the\s+)?`;
const TALK = String.raw`(?:(?:talking|asking|looking|speaking|interested|living|located)\s+(?:about|for|of|in)?\s*)?`;
const APOS = "['’]?";
const SAYS = [
  // "Why not raise taxes", "true or not that Dallas" and "if not Dallas" deny no place.
  String.raw`(?<!\b(?:why|or|if|whats|what${APOS}s|whether|but|and\/or)\s)(?:\b(?:i${APOS}m|we${APOS}re|it${APOS}s|that${APOS}s|this is|that is|it is|i am|we are)\s+)?\b(?:not|neither|nor)\s+${TALK}${LEAD}`,
  String.raw`\bbut\s+not\s+${TALK}${LEAD}`,
  // "Isn't Dallas raising taxes" is about Dallas. "It isn't Dallas" isn't.
  String.raw`\b(?:it|this|that|thats|that${APOS}s|mine|ours|i|we|they|he|she|city|town|place|state|one|1)\s+(?:isn${APOS}t|ain${APOS}t|wasn${APOS}t|aren${APOS}t|weren${APOS}t|am not|is not)\s+${TALK}${LEAD}`,
  String.raw`(?:^|[.,;!?]\s*|\b(?:no|nope|nah|wrong)\s+)(?:isn${APOS}t|ain${APOS}t|wasn${APOS}t)\s+${LEAD}`,
  String.raw`(?:\b(?:i|we|you)\s+)?\b(?:don${APOS}t|do not|didn${APOS}t|did not|never)\s+(?:mean|meant|say|said|ask(?:ed)?(?:\s+(?:about|for))?|want|live|need|care about)\s+${LEAD}`,
  String.raw`\b(?:other than|rather than|instead of|anything but|anywhere but|everywhere but|except(?:\s+(?:for|in))?|besides|apart from)\s+${LEAD}`,
  String.raw`\bwrong\s+(?=\p{L})`,
  String.raw`\bno\s+(?:es|era|en|de|quise decir|dije|digo|hablo de|hablaba de|me refiero a|me refer[ií]a a|soy de|vivo en|estoy en|quiero|busco)\s+(?:(?:el|la|los|las|lo)\s+)?(?:(?:de|en|del)\s+)?(?:(?:ciudad|pueblo|estado|condado)\s+de\s+)?`,
  String.raw`\bno\s+(?:el|la|lo|los|las)\s+(?:de|del|en)\s+(?:(?:ciudad|pueblo|estado|condado)\s+de\s+)?`,
  String.raw`\bque no sea\s+(?:(?:el|la)\s+(?:de|en)\s+)?`,
].map((r, i) => ({ way: new RegExp(r, "giu"), /** Only right before the end of a clause: "isn't Georgia." */ ends: i === 3 }));
const ANY = /\b(?:not|neither|nor|isn['’]?t|ain['’]?t|wasn['’]?t|aren['’]?t|weren['’]?t|don['’]?t|do not|didn['’]?t|never|other|another|different|rather|instead|but|except|besides|apart|wrong|no|que no sea|otr[oa]|else)\b/iu;
/** The name can stand first: "Georgia isn't what I meant", "Georgia? No." Only where we had taken one. */
const AFTER = new RegExp(
  String.raw`\s+(?:(?:is|was|s)\s+not|(?:isn|wasn|ain)${APOS}t)\s+(?:it|right|correct|mine|(?:what|where|who|the\s+(?:one|1|place|city|town|state))\s+(?:i|we)\s+\p{L}+(?:\s+(?:about|for))?|(?:the\s+)?(?:right|correct|same)\s+(?:one|1|place|city|town|state))\b|\s+(?:is|was|s)\s+(?:wrong|(?:the\s+)?wrong\s+(?:one|1|place|city|town|state))\b|\s*[?,]?\s+(?:no|nope|nah)(?=\s*(?:[.,;!?]|$))`,
  "giu",
);
/** "Not the county" is a kind of place, and "not the county jail" is no such thing. */
const THING = String.raw`(?!\s+(?:budgets?|spending|money|tax\w*|debt|income|limits?|councils?|halls?|managers?|commission\w*|clerks?|jail|court\w*|line|seat|fair|board|attorney|offices?|website|employees?|workers?|police|parks?|buses|hospital|assessor|sheriff|of|house|senate|legislat\w*|government)\b)`;
const KINDS: [RegExp, Kind][] = (
  [
    [String.raw`county|parish`, "county"],
    [String.raw`school district|schools?|district`, "school"],
    [String.raw`city|village`, "city"],
    [String.raw`town(?:ship)?|twp|borough|boro`, "town"],
    [String.raw`state`, "state"],
  ] as [string, Kind][]
).map(([words, kind]) => [new RegExp(String.raw`^(?:the\s+)?(?:whole\s+|entire\s+)?(?:${words})\b${THING}`, "iu"), kind]);
/** The one that we took, without a name: "wrong one", "not that one", "the other one", "a different Columbus". */
const HERE = /\b(?:wrong|not\s+(?:that|this|the\s+(?:same|right|correct)|my|our))\s+(?:one|1|place|city|town|state|county|village)\b|\b(?:the\s+)?(?:other|another|different)\s+(?:one|1|place|city|town|state)\b|\bsomewhere\s+else\b|\b(?:not|isn['’]?t)\s+where\s+(?:i|we)\s+(?:live|am|are|mean|meant|asked)\b|\b(?:el|la|en)?\s*otr[oa]\b(?:\s+(?:ciudad|pueblo|estado|lugar))?/iu;
/** What stands before a question when the "not" is gone. */
const LEFT = /^(?:[\s,.;:!?-]+|(?:no|nope|nah|naw|wrong|sorry|oops|actually|ugh|umm?|hey|wait|but|and|so|i\s+(?:said|mean|meant|asked)|it['’]?s|it\s+is|that['’]?s|make\s+that|the\s+one|one|digo|quise\s+decir|perd[oó]n)(?=[\s,.;:!?-]|$))+/iu;

/** "I mean the township" after an answer about the city: the kind of place that they want, and the question without it. */
const WANTS = new RegExp(String.raw`(?:^|[.,;!?]\s*|\b)(?:(?:no|nope|sorry|actually)[\s,]+)*(?:i\s+(?:mean|meant|said|want(?:ed)?)|(?:talking|asking)\s+about)\s+(the\s+(?:${KINDS.map(([, k]) => k).join("|")}|village|township|twp|parish|borough|schools|school\s+district))\b`, "iu");
export function wanted(typed: string): { kind: Kind; rest: string } | undefined {
  const m = WANTS.exec(typed), kind = m && KINDS.find(([r]) => r.test(typed.slice(m.index + m[0].length - m[1].length)));
  return kind ? { kind: kind[1], rest: `${typed.slice(0, m.index)} ${typed.slice(m.index + m[0].length)}`.replace(/\s+/g, " ").trim().replace(/^[\s,.;:!?-]+/, "") } : undefined;
}
/** "No the little one in delaware. what about robbery", "the other one in ohio", "i mean indiana" and "the township in jersey. ...": after a town,
    whoever names a state means a town there, and never the state, unless they say so. `bare` is the name of a state and nothing else. */
const LEADS = String.raw`(?:(?:no|nope|nah|yeah|yes|just|only|actually|sorry|oops|wait|not that one|wrong one|i\s+(?:mean|meant|said)|it['’]?s|that['’]?s|it is|that is)[\s,.!]+)*`;
const ONE = String.raw`(?:(?:the|that)\s+(?:(?:whole|entire|little|small|smaller|big|bigger|large|other|same|right)\s+)?(?:(one|1|city|town|township|twp|village|borough|county|parish)\s+)?(?:(?:(?:down|up|over|out|back)\s+)?(?:in|from|of)\s+)?)?(?:(?:in|from)\s+)?`;
const THERE = new RegExp(String.raw`^\W*(${LEADS})(${ONE})([\p{L} .]+?)((?:\s+(?:one|1|side|sorry|instead|please|i mean|i meant))*)\s*(?:[.,;!?]+\s*|$)`, "iu");
export function thereIn(typed: string): { state: string; rest: string; kind?: Kind; bare: boolean } | undefined {
  if (/\b(?:the state|statewide|(?:whole|entire) state|all (?:of|over))\b/iu.test(typed)) return;
  // The dots of "U.S. Virgin Islands" end no sentence.
  typed = typed.replace(/\bu\.?\s?s\.?\s+(?=virgin)/iu, "");
  const m = THERE.exec(typed), state = m && stateNamed(normalize(m[4]));
  if (!m || !state) return;
  const kind = m[3] ? KINDS.find(([r]) => r.test(m[3]))?.[1] : undefined, rest = typed.slice(m[0].length).trim();
  return { state, rest, ...(kind && { kind }), bare: !m[1] && !m[2] && !m[5] && !rest };
}

/** "The township" or "not the city" and nothing else: a kind of place, and no word that says which one. */
export const kindOf = (typed: string) => KINDS.find(([r]) => r.test(typed.replace(/^\W*(?:i\s+(?:mean|meant|said)\s+)?(?:a\s+|that\s+)?/iu, "")))?.[1];
export const kindAlone = (typed: string) => new RegExp(String.raw`^\W*(?:(?:i\s+(?:mean|meant|said)|it['’]?s|that['’]?s)\s+)?(?:not\s+)?(?:(?:the|a|that)\s+)?(?:${KINDS.map(([, k]) => k).join("|")}|village|township|twp|borough|parish|schools?|school\s+district)(?:\s+(?:one|1))?\W*$`, "iu").test(typed);

type Row = { term: string; id: string; kind: string; state: string };
/** What somebody says they don't mean, or nothing. `before` is the place that they were just on. */
export async function denied(db: D1Database, typed: string, before?: { id: string; name: string }): Promise<Denied | undefined> {
  if (!ANY.test(typed)) return;
  const d: Denied = { rest: "", states: new Set(), ids: new Set(), kinds: new Set(), here: false };
  const cuts: [number, number][] = [];
  const own = before && normalize(before.name).replace(/ (?:county|parish|township|town|city|village)$/, "");
  const starts = SAYS.flatMap(({ way, ends }) => [...typed.matchAll(way)].map((m) => ({ from: m.index, at: m.index + m[0].length, said: m[0], ends })));
  for (const { from, at, said, ends } of starts.sort((a, b) => b.at - b.from - (a.at - a.from))) {
    if (cuts.some(([a, b]) => from >= a && from < b)) continue;
    // "Township not city" and "not county, i want ...": without "the", nothing else may follow. "Not city hall" is no kind of place.
    const next = KINDS.find(([r]) => r.test(typed.slice(at))), alone = next && /\bnot\b/iu.test(said) && /^\s*(?:[.,;!?]|$)/u.test(typed.slice(at + next[0].exec(typed.slice(at))![0].length));
    const kind = alone || /\bthe\s+$/iu.test(said) || /^the\s/iu.test(typed.slice(at)) ? next : undefined;
    if (kind) {
      d.kinds.add(kind[1]);
      cuts.push([from, at + kind[0].exec(typed.slice(at))![0].length]);
      continue;
    }
    let to = at;
    for (let next: number | undefined = at; next !== undefined; ) {
      const hit = await nameAt(db, typed, next, { sure: /\b(?:in|from|of|en|de|del)\s+(?:the\s+)?$|\b(?:one|1)\s+\p{L}+\s+$/iu.test(said), own, before });
      if (!hit || (ends && !/^\s*(?:[.,;!]|$)/u.test(typed.slice(hit.to)))) break;
      for (const s of hit.states) d.states.add(s);
      for (const id of hit.ids) d.ids.add(id);
      to = hit.to;
      // "Not Georgia or Alabama"
      const more: RegExpExecArray | null = /^\s*,?\s*(?:or|nor|ni|o)\s+(?:in\s+|the\s+)?/iu.exec(typed.slice(to));
      next = more ? to + more[0].length : undefined;
    }
    if (to > at) cuts.push([from, to]);
  }
  for (const m of before ? typed.matchAll(AFTER) : []) {
    if (cuts.some(([a, b]) => m.index >= a && m.index < b)) continue;
    const first = [...typed.slice(0, m.index).matchAll(/(?<=^|[\s,.;:!?])\p{L}/gu)].slice(-5).map((w) => w.index);
    for (const at of first) {
      const hit = await nameAt(db, typed, at, { sure: true, own, before });
      if (!hit || hit.to !== m.index) continue;
      for (const s of hit.states) d.states.add(s);
      for (const id of hit.ids) d.ids.add(id);
      cuts.push([at, m.index + m[0].length]);
      break;
    }
  }
  // "Another Columbus", "the right Columbus" and "that isn't my Columbus"
  const its = own && new RegExp(String.raw`\b(?:(?:that|this|it)\s+(?=(?:not|isn))|the\s+|el\s+|la\s+)?(?:other|another|different|right|correct|otr[oa]|(?:not|isn['’]?t)\s+(?:my|our|this|the\s+same))\s+${own.replace(/ /g, "\\s+")}\b`, "iu").exec(typed);
  const here = before ? (its || HERE.exec(typed)) : null;
  if (here && !cuts.some(([a, b]) => here.index >= a && here.index < b)) {
    d.here = true;
    if (/\bstate\b/i.test(here[0])) d.states.add(before!.id.split("/")[0]);
    cuts.push([here.index, here.index + here[0].length]);
  }
  if (!cuts.length) return;
  if (d.here && before) d.ids.add(before.id);
  let rest = typed;
  for (const [a, b] of cuts.sort((x, y) => y[0] - x[0])) rest = `${rest.slice(0, a).replace(/\s(?:in|from|of|at|en|de)\s+$/iu, " ")} ${rest.slice(b)}`;
  d.rest = rest.replace(/[,;:]\s*\)/g, ")").replace(/\(\s*\)/g, " ").replace(/\s+([,.;:!?])/g, "$1").replace(/([,.;:!?])(?:\s*[,;:])+/g, "$1").replace(/\s+/g, " ").trim().replace(LEFT, "").trim();
  if (!/\p{L}{2}|\d{5}/u.test(d.rest)) d.rest = "";
  return d;
}

/** The longest name that begins here: a town with its state, a state, or any place of our list. */
async function nameAt(db: D1Database, typed: string, at: number, { sure, own, before }: { sure: boolean; own?: string; before?: { id: string } }) {
  const clause = /^[^.;:!?()\n]*/u.exec(typed.slice(at))![0];
  const words = [...clause.matchAll(/[\p{L}\d][\p{L}\d.'’-]*/gu)].slice(0, 6).map((m) => ({ raw: m[0].replace(/[.'’-]+$/, ""), from: m.index, to: m.index + m[0].replace(/[.'’-]+$/, "").length }));
  // "Not Tulsa's fault" is no other town.
  if (!words.length || /['’]s$/iu.test(words[0].raw)) return;
  /** Words that stand side by side. A comma ends a name, except before the state of a town. */
  const comma = (i: number) => clause.slice(words[i - 1].to, words[i].from).includes(",");
  const text = (from: number, n: number) => normalize(words.slice(from, from + n).map((w) => w.raw).join(" "));
  const run = (() => { let n = 1; while (n < Math.min(4, words.length) && !comma(n)) n++; return n; })();
  const stateAt = (i: number) => {
    for (const n of [3, 2, 1]) {
      if (i + n > words.length || Array.from({ length: n - 1 }, (_, k) => comma(i + k + 1)).some(Boolean)) continue;
      const said = text(i, n), form = stateNamed(said);
      // "In", "or" and "me" are words. So is "ok".
      if (form && (said.length > 2 || !["in", "or", "me", "ok", "hi", "oh", "la", "id", "de", "as", "so", "no"].includes(said) || /^\p{Lu}{2}$/u.test(words[i].raw)) && !(i && comma(i) && words[i + n] && text(i + n, 1) === "state")) return { code: form, n };
    }
    return undefined;
  };
  const terms = Array.from({ length: run }, (_, i) => text(0, i + 1)).filter((t) => t && !weak.has(t));
  const [{ results }, counties] = await Promise.all([
    db
      .prepare(
        `SELECT n.term,p.id,p.kind,p.state FROM name_index n JOIN places p ON p.id=n.id WHERE n.term IN (SELECT value FROM json_each(?1)) AND p.active=1 AND p.kind IN ('city','town','county','tribe')
        UNION SELECT a.term,p.id,p.kind,p.state FROM areas a JOIN places p ON p.id=a.id WHERE a.term IN (SELECT value FROM json_each(?1))`,
      )
      .bind(JSON.stringify(terms))
      .all<Row>(),
    bareCounties(db, terms),
  ]);
  const rows: Row[] = [...results, ...counties.map((c) => ({ term: c.term, id: c.id, kind: c.kind, state: c.id.split("/")[0] }))];
  const end = (n: number) => { const one = /^\s+(?:one|1|state)\b/iu.exec(clause.slice(words[n - 1].to)); return at + words[n - 1].to + (one?.[0].length ?? 0); };
  /** "Not Bend, Redmond": a word that is a name here, because it is written like one and nothing goes on after it. */
  const said = (n: number) => /^\p{Lu}/u.test(words[0].raw) && /^\s*(?:[.,;!]|$)/u.test(clause.slice(words[n - 1].to));
  for (let n = run; n > 0; n--) {
    const name = text(0, n), its = rows.filter((r) => r.term === name);
    // "Not Columbus, Georgia" is one name, and "not Georgia, Ohio" names two states.
    // Georgia is a town in Vermont, too, and still nobody names it with "not Georgia, Vermont".
    const whole = stateAt(0), state = its.length && n < words.length && !(whole?.n === n && comma(n)) ? stateAt(n) : undefined;
    const there = state && its.filter((r) => r.state === state.code);
    if (there?.length) return { ids: there.map((r) => r.id), states: [], to: end(n + state!.n) };
    if (whole?.n === n) return { ids: [], states: [whole.code], to: end(n) };
    // Normal is a town in Illinois, and "not normal" isn't about it.
    if (its.length && (sure || name === own || !isWord(name) || said(n))) return { ids: name === own && before ? [before.id] : its.map((r) => r.id), states: [], to: end(n) };
  }
}
