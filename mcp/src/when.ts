/* Two kinds of question that no number of a past year answers. "Will rent go down?" is about a year that hasn't come, and "did
   they raise the tax?" is about what somebody decided. Both get the newest number under its own question, and never a "More."
   that was measured between two other years. */

const soon =
  /\b(?:next|the coming|upcoming) (?:year|fall|spring|summer|winter|month|week|term|budget|fiscal year|school year|yr)\b|\bin the (?:future|coming years)\b/i;
/** What comes after "going to", because "where is my tax money going to" is about today. */
const doing =
  "be|go|get|rise|raise|cut|drop|fall|increase|decrease|hire|fire|close|open|build|pay|cost|have|change|run|vote|pass|keep|stay|lose|gain|need|do|make|happen|end|start|spend|lower|hike|double|lay|shut|fix|replace|still|ever|actually|really|finally|stop|move|expand|finish|become|see|put|add|ban|allow|approve|charge";
/** "Will you tell me" asks us. "My will" is a paper. */
const will = new RegExp(
  String.raw`(?:^|[\s,])(?:will|won['’]?t|gonna|(?:is|are|am|r) (?:\w+ ){0,4}?(?:gonna|going to(?=\s+(?:${doing})\b))|about to|(?:is|are) (?:\w+ ){0,3}?(?:expected|projected|predicted|supposed|planning) to|ever going to|forecasts?|predictions?|projections?)\b(?! (?:you|u)\b)`,
  "i",
);
/** Whether a question is about a time that nobody has counted yet. */
export function ahead(query: string, now = new Date()): boolean {
  if (soon.test(query) || will.test(query)) return true;
  // The year that runs now has no yearly number yet, and somebody who asks for it hears which years we have.
  return (query.match(/\b20\d\d\b/g) ?? []).some((y) => +y > now.getUTCFullYear());
}

const verbs =
  "rais(?:e|ed|es|ing)|hik(?:e|ed|ing)|cut(?:s|ting)?|lower(?:ed|s|ing)?|slash(?:ed)?|increas(?:e|ed|ing)|decreas(?:e|ed)|pass(?:ed)?|approv(?:e|ed)|adopt(?:ed)?|reject(?:ed)?|freez(?:e|ing)|froze|doubl(?:e|ed)|defund(?:ed)?|end(?:ed)?|kill(?:ed)?|ok(?:ay)?(?:ed)?";
const things =
  "tax(?:es)?|lev(?:y|ies)|rates?|budgets?|fund(?:s|ing)?|spending|pay|salar(?:y|ies)|wages?|fees?|money|homestead|exemptions?|breaks?|debts?|bonds?|police|cops|teachers|librar(?:y|ies)|schools?";
/** Somebody did it, so somebody decided it: "did they raise the tax". "Did taxes rise" and "has rent increased" ask what a number did. */
const did = new RegExp(
  `\\b(?:did|has|have|had|didn['’]?t|hasn['’]?t|haven['’]?t)\\b(?! (?:the |our |my |their )?(?:${things})\\b)[^?.]*?\\b(?:${verbs})\\b(?: \\w+){0,4}? (?:${things})\\b|\\bwho (?:${verbs})\\b|\\b(?:they|council|mayor|city|county|commissioners?|board|legislature|governor|state) (?:just |really |actually |finally )?(?:raised|hiked|cut|lowered|slashed|approved|passed|voted)\\b|\\b(?:is|are) (?:they|the (?:city|county|state|council|mayor|board)|\\w+) (?:raising|hiking|cutting|lowering) \\b`,
  "i",
);
/** "How much has the city raised property taxes" asks for an amount, and the years have one. */
export const decided = (query: string): boolean =>
  did.test(query) && !/\bhow (?:much|many|often|far)\b/i.test(query);
