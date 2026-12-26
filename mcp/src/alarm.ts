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

   It errs on the side of help. When it is sure, a number to call is the whole answer. When it isn't, the number stands over
   the answer. The limits were chosen on messages it had not learned (test/alarm.test.mjs). */

export const SURE = 0.7;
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
function heard(typed: string): { need: Need; p: number } {
  const hear = (text: string) => {
    const all = listen(signs(text), ears());
    return {
      need: all.find((h) => h.id !== "none")!.id as Need,
      p: 1 - all.find((h) => h.id === "none")!.sure,
    };
  };
  const parts = partsOf(typed).filter((part) => part.split(" ").length > 3);
  return [
    hear(typed),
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

export function alarm(typed: string): Alarm | undefined {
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
/** The three numbers that stand over every screen without an answer. */
export const calmInWords = (typed: string) =>
  CALM[inSpanish(typed) ? "es" : "en"].map(({ says, way }) => `${says} ${way.says}`).join(" ");
export const lineInWords = (es: boolean) => {
  const { says, ways } = HELP_LINE[es ? "es" : "en"];
  return `${says} ${ways.map((w) => w.says).join("; ")}.`;
};
