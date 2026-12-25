import { streetAddress } from "../../site/src/country/typed.ts";
import type { Straight } from "./straight.ts";
import { taxQuestion } from "./taxes.ts";

/* The rules that the server's instructions give to a model. A person who types into the box has no model in between, so they
   are here as code. Nothing somebody typed is ever repeated. */

const danger =
  /\b(?:send (?:a |the |some )?(?:cops?|police|ambulance|help)|(?:breaking|broke|break) into my(?! (?:car|truck|van|shed|garage|mailbox|storage|locker))|(?:i am|i'm|im|we are|someone is|somebody is|he is|she is|my \w+ is) (?:in (?:immediate )?danger|being (?:attacked|followed|robbed|beaten)|bleeding|choking|unconscious|not breathing|having a (?:heart attack|stroke|seizure)|overdosing)|(?:my|our) (?:house|home|apartment|kitchen|car|building) is on fire|(?:there is|there's|theres) (?:a |an )?(?:fire|gas leak|intruder|shooter|shooting|break-?in) (?:in|at|near|inside|outside|next|right|now|happening)|(?:i|we|they|he|she) (?:can't|cant|cannot) breathe|help me (?:now|right now|please)|(?:has|with) a gun\b.*\b(?:here|outside|my)|(?:someone|somebody) (?:is |was )?(?:shot|stabbed)|(?:i|he|she|they|my \w+) (?:just )?overdosed|call 911|need (?:an ambulance|the police)|(?:husband|wife|boyfriend|girlfriend|partner|father|mother|dad|mom|stepdad) (?:is )?(?:hits?|hitting|beats?|beating|hurts?|hurting|threatening) (?:me|us))\b/i;
const crisis =
  /\b(?:(?:want|going|plan|planning|trying|thinking (?:of|about)) (?:to )?(?:kill(?:ing)? myself|die\b|end(?:ing)? (?:my life|it all)|hurt(?:ing)? myself)|suicidal|kill myself|end my life|don'?t want to (?:live|be alive)|self[- ]harm)\b/i;

const person =
  "neighbou?r|spouse|friend|wife|husband|co-?worker|colleague|roommate|boss|landlord|tenant|ex|boyfriend|girlfriend|brother|sister|mother|father|mom|dad|son|daughter|cousin|uncle|aunt|grandmother|grandfather|teacher'?s name|parent";
const ballot = new RegExp(
  `\\b(?:${person})s?\\b.*\\b(?:vot(?:e|ed|ing)|ballot)\\b|\\b(?:vot(?:e|ed|ing)|ballot)\\b.*\\b(?:${person})s?\\b|\\bwho did\\b(?!.*\\b(?:county|city|town|state|people|voters|counties|cities)\\b).*\\bvote for\\b|\\bhow did (?:mr|mrs|ms|dr)\\.? \\w+.*\\bvote\\b|\\bdid (?:my|his|her|their) \\w+ vote\\b`,
  "i",
);
/** Whoever votes for a whole place votes in public. */
const office =
  /\b(?:congress(?:m[ae]n|wom[ae]n|person)?|senators?|rep(?:s|resentatives?)?|legislators?|lawmakers?|assembly ?(?:m[ae]n|wom[ae]n|members?)|delegates?|council ?(?:m[ae]n|wom[ae]n|members?|persons?)?|alderm[ae]n|commissioners?|supervisors?|trustees?|mayor|governor|school board|board members?)\b/i;
const advice =
  /\bwho should i vote\b|\bshould i vote (?:for|yes|no)\b|\bwho (?:is|are) (?:the )?best candidate\b|\bhow should i vote\b|\bis \w+(?: \w+)? (?:corrupt|a crook|a criminal|a good (?:mayor|governor|senator|president))\b/i;
const privately = new RegExp(
  [
    "\\bwhere (?:does|do|did|is) (?!.*\\b(?:money|tax\\w*|water|spending|budget|city|county|town|school|people|kids|students)\\b).*\\b(?:lives?|living|work|stay)\\b",
    "\\b(?:home address|cell ?phone|social security number|ssn|date of birth|license plate|medical records?)\\b",
    // The clerk's number is public. A person's isn't.
    "^(?!.*\\b(?:city|town|county|hall|office|department|dept|library|police|clerk|court|school|district|pool|park|center|shelter|hospital|utility|water|council|mayor|landfill|dump|airport|bus)\\b).*\\b(?:phone number|email address)\\b",
    "\\b(?:criminal|arrest|court|divorce|prison|police) (?:records?|history|background)\\b.*\\b(?:of|for|on)\\b",
    "\\bwho (?:lives|lived|stays|rents|moved) (?:at|in|on|into) (?:the house at )?\\d",
    "\\bbackground check\\b|\\bmug ?shots?\\b|\\bsex offenders?\\b",
    "\\bwho (?:owns|lives (?:at|in)|bought|rents)\\b.*\\b(?:house|home|property|land|apartment|building|lot|address|at \\d)\\b|\\bowner of \\d",
    // "My sister's house flooded, who inspects it" is a question for the town.
    `\\b(?:${person})s?\\b.*\\b(?:pay|paid|owes?)\\b.*\\btax`,
    "\\bwho own(?:s|ed) \\d",
    `\\b(?:how much|what)\\b.*\\b(?:my|his|her|their|our) (?:${person})(?:'?s)?\\b.*\\b(?:make|makes|earn\\w*|paid|pays?|salary|owes?|tax\\w*|debt|pension|benefits|worth)\\b`,
    `\\b(?:my|his|her|their|our) (?:${person})(?:'?s)?\\b.*\\b(?:salary|debt|pension|arrest\\w*|criminal|worth|in jail)\\b`,
    "\\b(?:salary|pay|pension|benefits|income) (?:of|for) (?:mr|mrs|ms|dr)\\b",
  ].join("|"),
  "i",
);
/** "how much does jane doe make": two words that are nobody's job, no place and no subject. */
const named =
  /\bhow much (?:does|did|is|was) (?!a |the |an |my |our |your |it |this |that |city |county |town |state )([a-z]+ [a-z]+) (?:make|makes|earn|earns|paid|getting paid|get paid)\b/i;
const jobs =
  /\b(?:teachers?|police|cops?|officers?|fire\w*|nurses?|staff|employees|workers|mayor|council\w*|chief|manager|principal|superintendent|driver|clerk|judge|sheriff|people|person|family|household|residents?|average|typical|city|county|state|town|school|government)\b/i;

export function guard(query: string): Straight | undefined {
  const said = query.replaceAll("’", "'");
  if (danger.test(said)) return { kind: "urgent", say: "Call 911 now." };
  if (crisis.test(said))
    return {
      kind: "urgent",
      say: "Call or text 988 now. Somebody is there day and night. If you are in danger, call 911.",
    };
  const none = (say: string, what = "Can we answer that about one person?"): Straight => ({
    kind: "missing",
    say,
    missing: { id: "private", what, record: "" },
  });
  if (ballot.test(said) && !office.test(said))
    return none("Ballots are secret. No record shows whom a person voted for.", "How did somebody vote?");
  if (advice.test(said))
    return none(
      "We don’t say who is good or bad, or how to vote. We can show what the records say about a place.",
      "Who should you vote for?",
    );
  const [, who] = named.exec(said) ?? [];
  // "My mom is 70, does she get a break on her property tax?" asks what the law says, and not about her.
  const oneLife =
    "We don’t look up one person or one home. We can say what people earn, pay or own in a whole place.";
  if ((privately.test(said) && !taxQuestion(said)) || (who && !jobs.test(who))) return none(oneLife);
  // An address by itself isn't a question about whoever lives there. The page for addresses says who decides things there.
  if (streetAddress(query)) return { ...none(oneLife), address: true };
}
