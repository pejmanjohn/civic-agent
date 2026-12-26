import type { Aspect } from "./straight.ts";
import { askOf } from "./straight.ts";
import { budgetIn } from "./own-file.ts";
import type { Topic } from "./asks.ts";
import { asksChange } from "./change.ts";
import type { Databases } from "./data.ts";
import { isWord, shortNames, stateIn } from "./evidence.ts";
import { locate, normalize, type Hint, type Place, type Resolution } from "./lookup.ts";
import { unheld, type Unheld } from "./unheld.ts";
import { vocabulary } from "./vocabulary.ts";
import { asksAbout, chatter } from "./wording.ts";
import { zipAreas, zipIn } from "./zips.ts";

/* What somebody says after we answered, or after we asked which place they mean. "The one in Gloucester County" is one of the
   places we offered. "What about West Des Moines?" is the last question about another place, and "is that a lot?" the same
   number beside others. The page sends the address of its last answer, and never what was typed before. */

type Spot = {
  id: string;
  name: string;
  kind: string;
  county: string;
  does: string;
  people: number;
  state: string;
};
async function spots(env: Databases, ids: string[]): Promise<Spot[]> {
  const { results } = await env.DB_us.prepare(
    `SELECT p.id,p.name,p.kind,p.county,p.function does,p.population people,coalesce(s.name,'') state FROM json_each(?) w
      JOIN places p ON p.id=w.value LEFT JOIN places s ON s.id=p.state ORDER BY w.key`,
  )
    .bind(JSON.stringify(ids))
    .all<Spot>();
  return results;
}
const counties = (s: Pick<Spot, "id" | "kind" | "county">) =>
  s.kind === "county" ? [s.id] : (s.county ?? "").split("|").filter(Boolean);
/** These codes are words as well: "in", "or", "me". */
const wordy = new Set("in or me ok hi oh la id de as".split(" "));
const kinds: [RegExp, (s: Spot) => boolean][] = [
  [/\b(?:town(?:ship)?|twp)\b/, (s) => s.kind === "town" || /^town/i.test(s.does)],
  [/\bcity\b/, (s) => s.kind === "city" && !/^(?:village|borough|town)/i.test(s.does)],
  [/\bvillage\b/, (s) => /^village/i.test(s.does)],
  [/\bboro(?:ugh)?\b/, (s) => /^borough/i.test(s.does)],
  [/\bcounty\b/, (s) => s.kind === "county"],
];

const region =
  / (?:north|south|east|west|northern|southern|eastern|western|central|upstate|downstate|upper|lower) /;
const ofKind = new Set(
  "the a an one ones i mean meant no nope nah not is it its s that this in of just only actually sorry please ok yeah city town township twp village boro borough county side part itself instead".split(
    " ",
  ),
);
/** "The boro by harrisburg": the one of that name near there. "By how much" isn't. */
const beyond =
  /^ (?:no )?(?:the (?:one|1|city|town|township|twp|village|boro(?:ugh)?|county) |its |it s |thats )?(?:out |over |up |down )?(?:by|near|outside|next to|close to|with) (?!how |what |now |then |whom )/;
const landmark =
  /^(?:the |a )?(?:\w+ )?(?:lakes?|ocean|sea|beach|coast|river|bay|mountains?|border|airport|stadium|arena|mall|base|university|college|campus|casino|capitol|zoo|bridge)\b/;

/** Those of some places that somebody's words are about, or nothing when the words don't say. */
export async function among(env: Databases, ids: string[], said: string): Promise<string[] | undefined> {
  const all = await spots(env, ids);
  if (!all.length) return;
  // "Not that one, maine": what they don't mean was already said, and what they do mean comes after it.
  const text = ` ${normalize(said)} `
    .replace(/ (?:no |nope |nah )*not (?:that|this|it)(?: one| 1)? /, " ")
    .replace(/ (the|that) (\w+ )?1 /, " $1 $2one ")
    .trim();
  // "Ohio not Georgia" and "city, not the county": what is after the word is what they don't mean.
  const [mean, not = ""] = text.split(/\bnot\b/);
  const zip = zipIn(said);
  let left = all;
  const only = (test: (s: Spot) => boolean) => {
    const some = left.filter(test);
    if (!some.length) return false;
    left = some;
    return true;
  };
  let heard = false;
  if (zip) {
    const there = new Set((await zipAreas(env.DB_us, zip)).places.map((p) => p.id));
    heard = only((s) => there.has(s.id)) || heard;
  }
  const inState = (text: string) => (s: Spot) => {
    const code = s.id.split("/")[0];
    const words = text.trim().split(" ");
    return (
      ` ${text} `.includes(` ${normalize(s.state)} `) ||
      // "Western mass", and "the one in jersey".
      shortNames(code).some((short) => ` ${text} `.includes(` ${short} `)) ||
      (words.includes(code) && (!wordy.has(code) || words.length === 1))
    );
  };
  if (all.some(inState(mean))) heard = only(inState(mean)) || heard;
  else if (not && all.some(inState(not))) heard = only((s) => !inState(not)(s)) || heard;
  // "The one with the lake" isn't in Lake County.
  const dry = ` ${mean.replace(/\b(?:the|a) (?:\w+ )?(?:lakes?|ocean|sea|beach|coast|river|bay|mountains?)\b(?! county)/g, " ")} `;
  const inCounty = (s: Spot) =>
    counties(s).some((c) =>
      dry.includes(
        ` ${c
          .split("/")[1]
          .replace(/-(?:county|parish)$/, "")
          .replaceAll("-", " ")} `,
      ),
    );
  if (mean.trim() && all.some((s) => s.kind !== "county" && inCounty(s)))
    heard = only((s) => s.kind !== "county" && inCounty(s)) || heard;
  // "Jeff city" is a name with that word in it, and no word for what kind of place it is.
  const kindly = mean.replace(/\b(?:by|near|outside|next to|close to) .+$/, "").trim();
  const plainly = heard || kindly.split(" ").every((w) => ofKind.has(w));
  for (const [word, is] of plainly || not ? kinds : []) {
    // The county that a town is in is no kind of it.
    if (word.test(mean) && !(heard && String(word).includes("county"))) heard = only(is) || heard;
    else if (word.test(not)) heard = only((s) => !is(s)) || heard;
  }
  const [, near] = /\b(?:by|near|outside|next to|close to) (.+)$/.exec(mean) ?? [];
  // A lake, a beach and a stadium have no place in our lists, and Lake City isn't meant.
  if (near && left.length > 1 && !landmark.test(near))
    // "By Trenton" is New Jersey's, though Ohio has a small Trenton beside a Hamilton, too.
    for (const hint of [undefined, { state: left[0].id.split("/")[0] }]) {
      const [at] = (await locate(env.DB_us, near, false, hint)).places;
      const [there] = at ? await spots(env, [at.id]) : [];
      if (there && only((s) => counties(s).some((c) => counties(there).includes(c)))) {
        heard = true;
        break;
      }
    }
  // "The big one". In "which tax is the biggest" it is no town.
  if (
    /^(?:the )?(?:big|bigger|biggest|large|larger|largest|main)$|\b(?:big|bigger|biggest|large|larger|largest|main) (?:one|city|town|place)\b/.test(
      mean.trim(),
    )
  ) {
    left = [left.reduce((a, b) => (b.people > a.people ? b : a))];
    heard = true;
  }
  return heard && (left.length < all.length || all.length === 1) ? left.map((s) => s.id) : undefined;
}

/** The words of a question that say nothing about what it asks, side by side: "oxford" in "oxford rent". */
const namesIn = (asked: string) =>
  normalize(asked)
    .split(" ")
    .map((w) => (asksAbout(w) || vocabulary.has(w) || chatter.has(w) ? "|" : w))
    .join(" ")
    .split("|")
    .map((name) => name.trim())
    .filter((name) => name.length > 2)
    .slice(0, 4);

/** "The one out by st louis", "not the rich one" and "our side" say which of the places of that name they mean. They are no names,
    and St. Louis isn't the answer. */
export const describes = (said: string) =>
  /\b(?:one|1|side|not|nope|other|by|near|with|around|outside|over|out|upstate|downstate|actually)\b|^(?:no|nah)\b/.test(
    normalize(said),
  ) && !/^the (?:city|town|village|borough|township) of \w+/.test(normalize(said));
/** Which state a description is about: "the Connecticut one", or the state of a city it names, as in "out by st louis". */
async function stateOf(env: Databases, said: string): Promise<{ code: string; name: string } | undefined> {
  const mean = normalize(said).replace(
    /\b(?:and )?not (?!that\b|this\b|it\b)[a-z]+(?: [a-z]+)?(?=$| the | its | in )/,
    " ",
  );
  const named = stateIn(mean);
  if (named) return named;
  const [, near] = /\b(?:by|near|around|outside|next to|close to) (.+)$/.exec(mean) ?? [];
  if (!near || landmark.test(near)) return;
  const { places, missing, correction } = await locate(env.DB_us, near, false);
  const code = missing || correction ? undefined : places[0]?.id.split("/")[0];
  const [state] = code && code !== "us" ? await spots(env, [code]) : [];
  return state && { code: state.id, name: state.name };
}

export const isTown = (p?: Place) => !!p && p.kind !== "state" && p.kind !== "country";
/** Nobody can say which of these places is meant. Then the box asks, and never takes the largest. */
export const unclear = (at: Resolution) =>
  !at.pair &&
  (!at.correction || !!at.loose) &&
  (at.loose || at.missing
    ? at.places.length > 0
    : isTown(at.places[0]) && (at.small || (!at.sure && !at.clear && at.places.length > 1)));
/** What somebody picked or typed after we asked settles it: one of the places we offered, the one they describe, or exactly the
    place they name. Nothing at all when their words don't say it. */
export async function settle(
  env: Databases,
  asked: string,
  at: Resolution,
  { pick, said, hint }: { pick?: string; said?: string; hint: Hint },
): Promise<Resolution | undefined> {
  const choice = at.places.length ? at.places : (at.maybe ?? []);
  const offered = choice.map((p) => p.id);
  const by = (places: Place[]): Resolution => ({
    ...at,
    places,
    missing: undefined,
    small: undefined,
    maybe: undefined,
    several: undefined,
    correction: undefined,
    loose: undefined,
    runs: undefined,
    sure: true,
    by: "place",
  });
  const byId = (ids: string[]) => by(ids.flatMap((id) => choice.filter((p) => p.id === id)).slice(0, 1));
  const whole = (p: Spot) => by([{ id: p.id, name: p.name, kind: p.kind, county: p.county }]);
  // A tap on a name is plainer than any words, also than two names that would be compared. Nothing in the question says anything about the place
  // any more: not the city of that name, and no word that is a town somewhere.
  if (pick && offered.includes(pick)) return { ...byId([pick]), ...(!said && { pair: undefined }) };
  if (pick && !said) {
    const [tapped] = await spots(env, [pick]);
    return tapped && { ...whole(tapped), pair: undefined };
  }
  // "Lakeland, Florida" is that town, whatever we had offered or guessed. "Springfield ohio" is one of those that we offered.
  const name = said && !describes(said) ? await namedBy(env, asked, said, pick, hint, offered) : undefined;
  // Lafayette is a city in several states, and no way to say which Odessa. All of them are asked for then.
  if (name?.several) return;
  const [given] = name?.id ? await spots(env, [name.id]) : [];
  if (given && offered.includes(given.id)) return byId([given.id]);
  if (given && ["city", "town", "school"].includes(given.kind)) return whole(given);
  // "Placer County, California" is the county. The Roseville that lies in it stands beside it, for whoever only wanted to say which one.
  if (given?.kind === "county") {
    const inIt = choice.filter((p) => (p.county ?? "").split("|").includes(given.id));
    return { ...whole(given), places: [...whole(given).places, ...inIt.slice(0, 1)] };
  }
  const heard = said && offered.length > 1 ? await among(env, offered, said) : undefined;
  if (heard) return byId(heard);
  // "Oxford rent", and then "the college one in ohio" or only "Ohio": the name was in the question and the state in the reply. A word that is
  // also another one is no such name: "park an RV" and "Kentucky" aren't about Park, Kentucky.
  const state = !said
    ? undefined
    : describes(said)
      ? await stateOf(env, said)
      : offered.length
        ? undefined
        : stateIn(said);
  const bare = !given || given.kind === "state";
  for (const name of state && bare ? [...(at.terms ?? []), ...namesIn(asked).filter((n) => !isWord(n) && !n.split(" ").every((w) => isWord(w) || asksAbout(w)))] : []) {
    const there = await locate(env.DB_us, `${name}, ${state!.name}`, false, hint);
    if (there.places[0]?.id.startsWith(state!.code + "/"))
      return { ...there, said: asked, terms: [name], sure: true, by: "place" };
  }
  if (said && describes(said)) {
    // "The one in delco": a name for a county that has one of them.
    const [, where] = /\b(?:in|from) (.+)$/.exec(normalize(said)) ?? [];
    const [there] = where ? (await locate(env.DB_us, where, true, hint)).places : [];
    const inIt = there ? at.places.filter((p) => (p.county ?? "").split("|").includes(there.id)) : [];
    return inIt.length ? byId([inIt[0].id]) : undefined;
  }
  if (!given) return;
  // They typed only a state: the one of those we offered that is there.
  const within = choice.filter((p) => p.id.startsWith(given.id + "/"));
  return within.length ? byId([within[0].id]) : whole(given);
}
const ofSchools =
  /\b(?:schools?|students?|kids?|teachers?|class(?:es)?|graduat\w*|grad|enroll\w*|district)\b/i;
/** The place that a reply names. The page looks the words up, too (`pick`), and what it found counts only when it is a name and not
    the closest one, or the state beside a name that nobody knows. */
async function namedBy(env: Databases, asked: string, said: string, pick: string | undefined, hint: Hint, offered: string[]): Promise<{ id?: string; /** They said its state, too. */ state?: boolean; /** Towns of that name, and nobody said which. */ several?: true } | undefined> {
  const typed = await locate(env.DB_us, said, true, hint);
  // Ohio has many Green Townships, and Columbus is none of them.
  if (typed.missing && typed.places.length > 1 && ["city", "town"].includes(typed.places[0].kind ?? "") && offered.length && !typed.places.some((p) => offered.includes(p.id))) return { several: true };
  if (typed.correction || typed.loose || typed.missing) return;
  const names = typed.places;
  const ours = names.filter((p) => offered.includes(p.id));
  // "Washington Township" is one of many, and nobody has said which.
  const plainly = await locate(env.DB_us, said, false, hint);
  if (!pick && ours.length !== 1 && plainly.places.length > 1 && unclear(plainly)) return !offered.length || /\bcount(?:y|ies)\b|\bparish\b/i.test(said) || ours.length || !["city", "town"].includes(plainly.places[0].kind ?? "") ? undefined : { several: true };
  const found =
    names.find((p) => p.id === pick) ?? (ours.length === 1 ? ours[0] : undefined) ?? names[0] ?? (await locate(env.DB_us, said, false, hint)).places[0];
  if (!found) return;
  if (found.kind === "state") {
    const others = namesIn(said.replace(/,?\s*[a-z]{2}\s*$/i, ""));
    // "Washington, DC": what the list itself knows it by is its own, too.
    const its = [normalize(found.name), ...shortNames(found.id), ...(typed.terms ?? [])].join(" "), solid = (words: string) => words.replaceAll(" ", "");
    return others.some((name) => !solid(its).includes(solid(name))) ? undefined : { id: found.id };
  }
  // Whoever asks about taxes in Thief River Falls doesn't mean its school district, which comes first by the alphabet.
  const town = names.find((p) => p.kind === "city" || p.kind === "town");
  return { id: found.kind === "school" && town && !ofSchools.test(`${asked} ${said}`) ? town.id : found.id, state: typed.by === "state" };
}

/* After an answer */

export type Last = { place: string; topic?: Topic; aspect: Aspect; no?: Unheld };
/** What the last answer was about, from its address: /mi/dearborn/ask/police. */
export function lastOf(link?: string): Last | undefined {
  const [, place, id] =
    /^\/((?:[a-z]{2}|tribes)(?:\/[a-z0-9-]+){0,2})\/ask\/([a-z0-9-]+)(?:\/|$)/.exec(link ?? "") ?? [];
  if (!place) return;
  // After what a town plans to spend, "is that a lot?" is about what it spends.
  const plan = budgetIn(id);
  const asked = askOf(plan === "budget" ? "spending" : (plan ?? id));
  const no = asked ? undefined : unheld.find((u) => u.id === id);
  return asked || no ? { place, aspect: "level", ...asked, ...(no && { no }) } : undefined;
}
/** "Ok totally different question", "nvm" and "lol ok" come before what somebody really asks. */
const aside =
  /^\W*(?:(?:ok(?:ay)?|k|lol|lmao|wow|yikes|huh|hm+|wait|nvm|never ?mind|anyways?|also|so|and|but|unrelated|btw|forget (?:that|it|about it|\w+)|(?:totally |completely )?diff(?:e?re?nt)? (?:thing|topic|q(?:uestion)?)|(?:switching|changing) (?:gears|topics?|the subject)|new question|one more(?: thing)?|less depressing)\b[\s,.:;!-]*)+/i;
export const withoutAside = (q: string) => {
  const rest = q.replace(aside, "");
  return /\p{L}{2}/u.test(rest) ? rest : q;
};
/** Words of a second question as they come from a phone. They are too short for anything else to tell what was meant. */
const mended: [RegExp, string][] = [
  [/\b(?:lsat|alst)\b/g, "last"],
  [/\balot\b/g, "a lot"],
  [/\b(?:wrose|wores)\b/g, "worse"],
  [/\b(?:yrs?|yeras?|yaers?)\b/g, "years"],
  [/\b(?:grwoing|growin)\b/g, "growing"],
  [/\bdrop(?:p)?in(?:g)?\b/g, "dropping"],
  [/\bteh\b/g, "the"],
  [/\bwen\b/g, "when"],
  [/\bmontly\b/g, "monthly"],
  [/\bavg\b/g, "average"],
];
const than =
  /\b(?:more|less|fewer|higher|lower|bigger|smaller|better|worse|older|younger|richer|poorer|safer|cheaper|longer|shorter|than|vs|versus|compared?|against|beside)\b/;
const beside =
  /\b(?:is|are|isn t|isnt|was|seems?|sounds?|does) (?:that|it|this|they|those)\b.*\b(?:a lot|lot|high|low|much|many|normal|bad|good|typical|average|more|less|enough|compare\w*|expensive|cheap)\b|\bcompare[ds]?\b|\b(?:is|that s|thats) (?:that )?(?:a lot|high|low|bad|good|normal)\b|^ (?:that s|thats) (?:it|all)\b|^ (?:too (?:many|much|high|low)|enough|a lot|high|low|normal|good or bad) $|\b(?:places|cities|towns|counties|districts) like (?:it|this|that|them)\b|\bthan (?:most|others|usual|normal|average|the average)\b/;
const over =
  /\b(?:better|worse|before|used to be|over time|last year|year before|years? ago|growing|shrinking|(?:going|gone|went|go) (?:up|down)|up or down|changed?|trend|since when|by how much|up how much|how much (?:up|down|more|less)|lately|recently|dropping|cut|cuts|history|pandemic|covid|(?:19|20)\d\d)\b|\bwhen did (?:it|that|this|they)\b|\b(?:did|have|has) (?:they|it) (?:cut|raised?|drop|grow)\b/;
/** "Per person?", "a month?": the answer says it for each of them already, or it stays the same number. */
const each =
  /^ (?:(?:and|ok|so|wow|well|whats?|what s|is|how much is|that|thats|it|like) )*(?:per|a|an|each|every|for (?:each|every)|for one) ?(?:one|person|resident|head|capita|household|home|house|student|kid|child|month|monthly|year|yearly|week|day)?(?: (?:tho|though|then|again))? $|^ (?:monthly|yearly|annually|each) (?:tho|thoe|though)? ?$/;
const theState = /\b(?:the|whole|entire) (?:whole )?state\b/;
const goes =
  /^ (?:(?:and|ok|so|but) )*(?:where (?:does|did|do) (?:it|that|all that|the money|that money)(?: all)? (?:all )?go|(?:on|for) what|what (?:on|for)|what does (?:that|it) (?:pay for|include|cover))\b/;
export type Next = {
  place: string;
  aspect: Aspect;
  why?: true;
  moved?: true;
  /** "More than Denver?" sets the two beside each other. */
  pair?: string;
  /** "Where does it all go?" after what a town spends. */
  about?: string;
  /** They mean another one of that name, and nothing says which of these. */
  which?: string[];
};
/** What a short question after an answer means, when it has no subject of its own. */
export async function follow(
  env: Databases,
  q: string,
  at: Resolution,
  last: Last,
  clear: boolean,
  /** The state somebody is in. */
  state?: string,
): Promise<Next | undefined> {
  const text = mended.reduce((t, [from, to]) => t.replace(from, to), ` ${normalize(q)} `);
  const why = /\b(?:whys?|why s|how come|what s behind|reason)\b/.test(text) || undefined;
  if (!why && each.test(text)) return { place: last.place, aspect: "level" };
  if (last.topic && ["biggest", "money-in"].includes(last.topic.id) && nextMost.test(text))
    return { place: last.place, aspect: "level" };
  const [other] = clear ? at.places : [];
  const elsewhere =
    // "Bigger than Denver" isn't the bigger one of two with the same name.
    other && than.test(text) && !["state", "country"].includes(other.kind)
      ? other.id
      : ((than.test(text) ? await comparedTo(env, text, last, state) : undefined) ??
        (await movedTo(env, q, text, at, last, clear, state)));
  if (typeof elsewhere === "object") return { place: last.place, aspect: "level", which: elsewhere.which };
  const place = elsewhere ?? last.place;
  const moved = elsewhere ? (true as const) : undefined;
  if (why) return { place, aspect: "level", why };
  // "Was it bigger ten years ago" names no other place.
  if (
    elsewhere &&
    elsewhere !== last.place &&
    than.test(text) &&
    (other || / (?:than|to|with|vs|versus) |\bcounty\b/.test(text))
  )
    return { place: last.place, aspect: "pair", pair: elsewhere };
  if (theState.test(text))
    return { place: than.test(text) || beside.test(text) ? place : place.split("/")[0], aspect: "level" };
  if (last.topic && ["spending", "money-in"].includes(last.topic.id) && goes.test(text))
    return { place, aspect: "level", about: "biggest" };
  if (beside.test(text) || (than.test(text) && / than $/.test(text))) return { place, aspect: "compared" };
  // Idaho Falls isn't falling.
  const without = at.places[0] ? text.replaceAll(` ${normalize(at.places[0].name)} `, " ") : text;
  if (over.test(without) || asksChange(without)) return { place, aspect: "change" };
  return moved && { place, aspect: last.aspect, moved };
}
/** The answer about the most names what comes after it, and the one about income says where most of it is from. */
const nextMost =
  /\b(?:2nd|3rd|second|third|next|after that|from where|where from|who (?:pays|s paying|is paying|gives))\b/;
/** "Is that more than la junta": after "than" there can only be a name or a word like "most". */
async function comparedTo(env: Databases, text: string, last: Last, state?: string) {
  const [, name] =
    / (?:than|to|with|vs|versus) (?!be |do |have |see |go )([a-z][a-z .]+?) $/.exec(
      text.replace(/ per \w+ $/, " "),
    ) ?? [];
  if (!name || name.split(" ").length > 4) return;
  const { places, missing, correction } = await locate(env.DB_us, name, false, { place: last.place, state });
  const [there] = missing || correction ? [] : places;
  return there && !["state", "country"].includes(there.kind) ? there.id : undefined;
}
/** "What about Vernon?" names somewhere else. "The one by Trenton" says which one of the name they mean. */
const onward =
  /^ (?:and |ok |okay |so |now )*(?:what about|wat about|how about|how bout|hows|what of|now do|do|same for|whats it for|what is it for|and in|and) (?!the (?:city|town|village|borough|boro|one|other)\b)/;
const described =
  /^ (?:no |nope |nah |not |i mean(?:t)? )*(?:the|that) (?!last|first|next|same|new|old )(?:\w+ ){1,2}(?:one|1) (?:with .+)?$/;
async function movedTo(
  env: Databases,
  q: string,
  text: string,
  at: Resolution,
  last: Last,
  clear: boolean,
  state?: string,
): Promise<string | { which: string[] } | undefined> {
  const [first] = at.places;
  const named =
    first && clear && !["state", "country"].includes(first.kind)
      ? first.id
      : at.maybe?.find((p) => p.id.split("/")[0] === last.place.split("/")[0])?.id;
  if (named && onward.test(text)) return named;
  // "What about bend": by itself it can only be a name.
  if (onward.test(text)) {
    const rest = text
      .replace(onward, "")
      .replace(/\b(?:just|only|then|instead|next town over)\b/g, " ")
      .trim();
    const { places, missing } = await locate(env.DB_us, rest, false, { place: last.place });
    if (
      !missing &&
      places[0] &&
      !["state", "country"].includes(places[0].kind) &&
      places[0].id !== last.place
    )
      return places[0].id;
  }
  const [here] = await spots(env, [last.place]);
  if (!here) return named;
  if (
    / (?:the|my|our|whole|entire) (?:whole )?county /.test(text) &&
    here.kind !== "county" &&
    !/\bnot (?:the )?county\b/.test(text) &&
    // A city of Virginia is in no county, and Fairfax County is still what they mean.
    counties(here).length
  )
    return counties(here)[0];
  // "The Missouri side", "the town, not the city", "Illinois I mean": one of the same name, and it can be the one we took.
  const plain = normalize(here.name).replace(
    /^(?:town|city|village) of | (?:charter township|township|town|city|village|borough|county|school district)$/g,
    "",
  );
  const { results } = await env.DB_us.prepare(
    `SELECT DISTINCT p.id FROM name_index n JOIN places p ON p.id=n.id WHERE n.term IN (SELECT value FROM json_each(?)) AND p.active=1
      AND p.kind IN ('city','town','county') ORDER BY p.population DESC LIMIT 200`,
  )
    .bind(
      JSON.stringify([
        plain,
        `town of ${plain}`,
        ...["township", "charter township", "town", "city", "village", "borough", "county"].map(
          (k) => `${plain} ${k}`,
        ),
      ]),
    )
    .all<{ id: string }>();
  // The place we took and its own state come first, because most of what people add is about those.
  const ids = results.map((r) => r.id);
  const own = here.id.split("/")[0] + "/";
  const near = ids.filter((id) => id.startsWith(own));
  // "South burlington", after Burlington, has a name of its own. Mercer after one of two Lawrence Townships is a county that has
  // one of them, and says which.
  const theirs = normalize(first?.name ?? "").replace(
    / (?:charter township|township|town|city|village|borough|county)$/,
    "",
  );
  const tells = (await spots(env, ids)).some((s) =>
    counties(s).some(
      (c) =>
        c
          .split("/")[1]
          .replace(/-(?:county|parish)$/, "")
          .replaceAll("-", " ") === theirs,
    ),
  );
  if (
    named &&
    named !== here.id &&
    theirs &&
    theirs !== plain &&
    !tells &&
    text.includes(` ${theirs} `) &&
    !beyond.test(text)
  )
    return named;
  // "By pittsburgh": the one of that name near there, and never Pittsburgh itself.
  if (beyond.test(text)) {
    const those = await among(env, ids, q);
    if (those && those.length < ids.length) return those.includes(here.id) ? here.id : those[0];
    // Pittsburgh is in the state of the one we took. Nothing here knows where the Mayo Clinic is.
    return first?.id.startsWith(own) ? here.id : ids.length > 1 ? { which: ids.slice(0, 7) } : here.id;
  }
  // "Presidio County i guess", after Marfa. There is one Marfa, so the county doesn't say which one they meant.
  if (named && named !== here.id && ids.length < 2 && text.includes(` ${normalize(first?.name ?? "")} `))
    return named;
  // "Little washington, the town", after the state of that name: a dozen states have one, and theirs is the likeliest.
  if (here.kind === "state" && /\b(?:town|city|village)\b/.test(text)) {
    const theirs = (
      await spots(
        env,
        ids.filter((id) => id.startsWith(state + "/")),
      )
    ).filter((s) => s.kind !== "county");
    return theirs.length ? theirs.reduce((a, b) => (b.people > a.people ? b : a)).id : undefined;
  }
  // "Ohio, not Georgia" says the state itself.
  const says = (await spots(env, ids)).some((s) =>
    `${text.split(" not ")[0]} `.includes(` ${normalize(s.state)} `),
  );
  const heard = (says ? undefined : await among(env, near, q)) ?? (await among(env, ids, q));
  // "South jersey": New Jersey has five Franklin Townships, and no list here says which of them are in the south.
  if (heard && heard.length > 1 && region.test(text)) return { which: heard.slice(0, 7) };
  if (heard?.includes(here.id)) return here.id;
  if (heard) {
    const those = await spots(env, heard);
    return those.find((s) => s.kind === here.kind)?.id ?? heard[0];
  }
  // "The witch one", after one of seven Salems: nothing here knows which that is, so it is asked.
  if (!named && ids.length > 1 && described.test(text)) return { which: ids.slice(0, 7) };
  return named !== last.place ? named : undefined;
}
