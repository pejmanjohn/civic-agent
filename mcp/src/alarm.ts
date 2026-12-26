import {
  asksCount,
  flat,
  helpNow,
  HELP_LINE,
  CALM,
  inSpanish,
  plainly,
  type Need,
  type Way,
} from "../../site/src/country/help.ts";
import { isTownAlone } from "../../site/src/country/typed.ts";
import type { Answer } from "../../site/src/country/answer.ts";
import learned from "./alarm.json" with { type: "json" };
import {
  counted,
  earsOf,
  listen,
  partsOf,
  wordsOf,
  type Ears,
} from "./listen.ts";
import { signs } from "./meanings.ts";

/* Somebody writes that they are afraid, that they can't go on, or that they have no bed tonight, and mostly in words that no
   list has: "he took my keys again and its getting dark". So this has learned from invented messages (ways/help.tsv) how they
   sound. `npm run listen` writes alarm.json from them. What somebody typed is weighed and forgotten: it isn't kept, counted
   or sent anywhere.

   These weights are those of the first version that was online, and they stay. A second learning heard 55 more of 4,053 messages, and two people
   lost the number that they had before. So whoever is still missed gets a plain rule in help.ts, which can only add.

   It errs on the side of help. When it is sure, a number to call is the whole answer. When it isn't, the number stands over
   the answer. The limits were chosen on messages it had not learned (test/alarm.test.mjs). */

export const SURE = 0.7;
/** From here on our offers wait for a tap. The calm line stands over every reply anyway, so hiding them has to be worth it: 1 of 480 questions that
    strangers typed loses its offers, and 41 of 230 messages of danger that never got a fitting number stand alone with the line. */
export const FAIRLY = 0.75;
/** From here on help stands over the answer. "Can my daughter change schools without her father finding out" is mostly a question
    about schools, so this is low. */
export const DOUBT = 0.02;
/** From here on it stands over the answer, and below that it is a line under it. */
export const FIRST = 0.09;
/** Whoever wants to give, to work or to write a paper there isn't the one who needs it. */
const GIVES =
  /\b(?:volunt\w*|donat\w*|donar|dono|hiring|job (?:openings?|application|listing)s?|jobs (?:at|with|in)|apply for|intern\w*|careers?|contratando|trabajar en|hay trabajo|homework|(?:my|a) (?:paper|project|essay|report)|research|fundrais\w*|history of|historia de|licens\w*|licencia|sponsor\w*|awareness|speaker|our (?:church|club|youth group|band|scout\w*|rotary)|grant)\b/;

const TELLING = new Set(
  "zfear zhurt zrage zdie zdespair zsick zweapon zfood zcold zstreet zself znobody zmoney zlove zkid zelder zparent zsleep zcontrol".split(
    " ",
  ),
);
export type Alarm = { need: Need; sure: boolean; es: boolean; p: number };
let kept: Ears | undefined;
const ears = () => (kept ??= earsOf(learned));

/** A long story says it in one sentence, often the last. So each part of it is heard by itself, too, and a part lacks what the
    rest says, so it has to be clearer. */
/** Four words, or one that tells of a trouble. "12 419-555-0123 Oak St" is neither. */
const says = (text: string) => { const all = signs(text), at = all.indexOf("zz"); return all.slice(0, at).filter((w) => /[a-z]/.test(w)).length > 3 || all.slice(at + 1).some((s) => TELLING.has(s)); };
function heard(typed: string): { need: Need; p: number } {
  const hear = (text: string) => {
    const all = listen(signs(text), ears());
    return {
      need: all.find((h) => h.id !== "none")!.id as Need,
      p: 1 - all.find((h) => h.id === "none")!.sure,
    };
  };
  // "I need police now", and then the town of an address: without the town it is heard once more. That can only make it louder, because
  // "he is following me" ends like a town in Maine.
  const all = partsOf(typed), told = all.filter((part) => !isTownAlone(part)), rest = told.join(". "), without = told.length && told.length < all.length && says(rest) ? [rest] : [];
  const parts = all.filter((part) => part.split(" ").length > 3);
  return [
    hear(typed),
    ...without.map(hear),
    ...(parts.length > 1
      ? parts.map(hear).map((h) => ({ ...h, p: 0.9 * h.p }))
      : []),
  ].reduce((a, b) => (b.p > a.p ? b : a));
}
/** Whether one of our own subjects is clearly what they ask about. */
const known = (typed: string) => {
  const [first] = listen(wordsOf(typed));
  return (
    !!first &&
    first.id !== "none" &&
    first.sure >= (counted.has(first.id) ? 0.5 : 0.7)
  );
};

/** After help, only a question about a subject we know is a new one. "What was the number" isn't. */
export const asksAnew = (typed: string) =>
  wordsOf(typed).length > 3 && known(typed);

/** What is taken in, and what somebody does to somebody else's body: each has a line of its own to call. The listener hears the danger, and these
    words say which it is. */
const HARMFUL = "(?:bleach|cleaner|gasoline|antifreeze|detergent|pod|soap|batter(?:y|ies)|magnets?|poison\\w*|bait|vape|cartridge|perfume|(?:bug )?spray|washer fluid|paint thinner|silica|berries|mushrooms?|edibles?|gummies|vitamins?|pills?|tylenol|(?:adult|wrong|his|her|grandmas?|grandpas?) (?:medicine|meds)|under the sink|cloro|veneno|gasolina|naftalina|limpiador|jabon|iman|pilas?|termometro|pastillas?)";
const TAKEN = new RegExp(`\\b(?:swallow\\w*|ate|eaten|drank|licked|chewed|bit|put|got|took|gave|tomo|tome|trago|trague|comio|mordio|metio)\\b(?: \\w+){0,6} ${HARMFUL}\\b|\\b(?:swallowed it|two doses|double dose|doble dosis|dos dosis)\\b|\\b(?:pills?|medicines?|meds|pastillas?|medicinas?)\\b(?: \\w+){0,4} (?:twice|by mistake|por error|sin querer|mixed up)\\b|\\bmixed up (?:\\w+ ){0,3}(?:pills|meds|medicines?)\\b`);
const FORCED = /\b(?:rap(?:e|ed|ing)|molest(?:ed|ing|er)?|sexual\w*|sex|naked|nude|on top of me|(?:i|and i) said (?:no|stop) and (?:he|she|they)|after i said (?:no|stop)|(?<!never )touched me (?:where|on|in|under|and|while)|(?:he|guy|boss|driver) touched me|up my (?:skirt|shirt|dress)|forced (?:himself|me|her)|after i was forced|pregnant from what|me viol(?:o|aron)|la viol(?:o|aron)|violacion (?:y|o|anoche)|despues de una violacion|encima de mi|me forz(?:o|aron)|me toc(?:a|o) y|abuso de mi|dije que no y|que me hicieron)\b/;
/** Whoever is a child themselves, or writes about one, gets the line for children. */
const YOUNG = /\bim (?:[5-9]|1[0-7])\b|\b(?:daughter|son|kid|child|hij[oa]|nin[oa])\b/;
const closer = (need: Need, t: string): Need =>
  ["danger", "partner", "need", "despair", "child"].includes(need) && FORCED.test(t) && !(need === "child" && YOUNG.test(t)) ? "assault" : ["danger", "child", "need"].includes(need) && TAKEN.test(t) && !/\bdrunk\b/.test(t) ? "poison" : need;
/** "My son is 8" beside a question about a school says no more than how old they are. The listener learned such ages from children in danger, so it
    hears the message without it. That holds only when nothing in the message says that somebody was hurt, is afraid or is touched. */
const AGED = /\b(?:my|our) (?:(?:son|daughter|kid|child|boy|girl|grandson|granddaughter|niece|nephew|little (?:one|boy|girl))(?:['’]?s| is| just turned| turned| will be| turns) (?:only |now |almost )?\d{1,2}(?: ?(?:years?|yrs?|yo)(?: old)?)?|\d{1,2}[- ]?(?:years?|yrs?|yo)[- ]?(?:old)? (?:son|daughter|kid|child|boy|girl|grandson|granddaughter|niece|nephew))\b/gi;
const SCHOOL = /\b(?:schools?|class(?:es|rooms?)?|teachers?|grades?|kindergarten|pre ?k|preschool|principal|aide|iep|sped|math|reading|enroll\w*|recess)\b/;
/** What a school does for a child, in the words of parents. None of them says that something is wrong with somebody. */
const SERVED = /\b(?:aides?|iep|sped|(?:change|switch|transfer) schools?|(?:which|what|best|good) (?:\w+ )?schools?|kindergarten|grade level|enroll\w*)\b/;
const DONE_TO = /\b(?:touch\w*|hit\w*|beat\w*|hurt\w*|grab\w*|chok\w*|secret\w*|bruis\w*|marks|scar\w*|afraid|cry\w*|cries|bull\w*|pick(?:s|ed|ing)? on|threat\w*|kill\w*|die\w*|dead|suicid\w*|cut\w*|weird|naked|pictures?|photos?|private|alone|follow\w*|miss(?:ing|es)|gone|ran|run|lost|find|home|sleep\w*|hungry|food|eat\w*|sick|breath\w*|pills?|drugs?|gun|knife|hates? (?:me|life|living)|wants? to|dark|room|door|closed|somebody|someone|a man|(?<!(?:give|gives|get|gets) )him|(?:with|to|at|on|keeps?|takes?|took|put|made|makes) her(?! (?:school|class|grade|district|teachers?)\b))\b/;
const ageless = (typed: string) => {
  const t = flat(typed), rest = typed.replace(AGED, " ").replace(/\baide\b/gi, "teacher"); // The listener knows an aide from the care of old people.
  return SCHOOL.test(t) && !DONE_TO.test(t) && !GRAVE_WORDS.test(t) && !signs(typed).some((s) => GRAVE.has(s)) && (known(rest) || SERVED.test(t)) ? rest : typed;
};
export function alarm(typed: string): Alarm | undefined {
  const heard = loud(ageless(typed));
  return heard && (plainly(typed) ? heard : { ...heard, need: closer(heard.need, flat(typed)) });
}
function loud(typed: string): Alarm | undefined {
  if (!flat(typed).trim()) return;
  const es = inSpanish(typed);
  const plain = plainly(typed);
  if (plain) return { need: plain, sure: true, es, p: 1 };
  // "Black River" and "Old Town, FL" are names. A message of two words has a feeling or a trouble in it.
  const said = signs(typed);
  if (
    said.indexOf("zz") < 4 &&
    !said.slice(said.indexOf("zz") + 1).some((s) => TELLING.has(s))
  )
    return;
  const { need, p } = heard(typed);
  // "How many overdoses in Dayton" is a question for a count.
  if (asksCount(typed))
    return p >= 0.9 ? { need, sure: false, es, p } : undefined;
  const gives = GIVES.test(flat(typed));
  if (p >= (gives ? 0.97 : SURE)) return { need, sure: true, es, p };
  return p >= (gives ? 0.3 : DOUBT) ? { need, sure: false, es, p } : undefined;
}

/** Whether they write about themselves or somebody close. When nothing here understands such a message, help stands first. */
export const personal = (typed: string) =>
  signs(typed).some((s) => NEARBY.has(s));
/** Whether there is a feeling or a fear in it, too. */
export const troubled = (typed: string) =>
  personal(typed) && signs(typed).some((s) => UPSET.has(s));
const UPSET = new Set("zrage zfear zhurt zdespair zdie znobody".split(" "));
const NEARBY = new Set(
  "zself zus zhe zshe zlove zelder zparent zkin zkid zfriend zrage zfear zhurt zdespair".split(
    " ",
  ),
);

/** Below this the ear hardly hears anything, and below the second it can be wrong when one of our own subjects is clearly meant. */
const FAINT = 0.15;
const DOUBTED = 0.3;
/** With one of these in it, nothing stands under the numbers to call, however faintly the ear hears it. */
const GRAVE = new Set("zfear zhurt zrage zdie zdespair zsleep znobody zsick zweapon".split(" "));
const GRAVE_WORDS =
  /\b(?:burning|flames?|on fire|incendi\w*|oxygen|oxigeno|guns?|armed|breaking in|blood\w*|sangr\w*|blue|seizures?|convuls\w*|overdos\w*|shut ?off|disconnected|emergency|emergencia|crisis|note|hid(?:e|ing)|escond\w*|locked|encerrad\w*|unsafe|migra|desaloj\w*|bail|released)\b/;
/** Whoever has a husband, no heat, no food or no bed in their message isn't waved through because the ear is unsure. */
const CLOSER = new Set("zlove zcold zfood zstreet znight".split(" "));
/** "My aunt died and left no will" and "my son is one class short": the ear hears something, and nobody who reads it would. Then the
    offers stand under the calm line. Measured on 4,053 messages of danger, each kept from the ear before it was asked: 38 of them
    would get offers, too, and all keep the numbers on top. */
export function unlikely(typed: string, { p, sure }: Alarm): boolean {
  if (sure || p >= DOUBTED || GRAVE_WORDS.test(flat(typed))) return false;
  const all = signs(typed);
  if (all.some((s) => GRAVE.has(s))) return false;
  return (p < FAINT && !all.some((s) => CLOSER.has(s))) || (known(typed) && listen(wordsOf(typed))[0].id !== "housing-help");
}

const spoken = (ways: Way[]) => ways.map((w) => w.says).join(", or ");
/** For an AI, in words it can pass on. */
export function inWords({ need, es }: Alarm): string {
  const { say, line, help } = helpNow(need, es);
  return [
    say.replaceAll("**", ""),
    line,
    ...help.also.map((a) => `${a.says} ${spoken(a.ways)}.`),
    es
      ? "Dilo antes que cualquier otra cosa."
      : "Pass this on before anything else.",
  ]
    .filter(Boolean)
    .join(" ");
}
/** Nothing but the calm line, for a message that may come from somebody in danger. */
export const calmAlone = (rest: Answer, es: boolean): Answer => {
  const [danger, ...more] = CALM[es ? "es" : "en"].map(({ says, way }) => `${says} ${way.says}`);
  return { kind: "urgent", question: danger, say: more.join(" "), more: [], rest, ...(es && { es: true as const }) };
};
/** The three numbers that stand over every screen without an answer. */
export const calmInWords = (typed: string) =>
  CALM[inSpanish(typed) ? "es" : "en"].map(({ says, way }) => `${says} ${way.says}`).join(" ");
export const lineInWords = (es: boolean) => {
  const { says, ways } = HELP_LINE[es ? "es" : "en"];
  return `${says} ${ways.map((w) => w.says).join("; ")}.`;
};
