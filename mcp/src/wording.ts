import { normalize } from "./lookup.ts";
import { taxQuestion, type Asked } from "./taxes.ts";

/* The same question in other words is the same question. Before anything looks for a subject, a question is put into one
   set of words here: kids, children and pupils are students, cops are police, and price and cost are spending. */

const same: [RegExp, string][] = [
  [
    /\b(?:per capita|per person|per head|per inhabitant|per citizen|(?:for )?(?:each|every) (?:person|resident|citizen|inhabitant)|a (?:person|head)|(?:for )?each of (?:its|the) (?:people|residents))\b/g,
    "per resident",
  ],
  [
    /\b(?:police force (?:size|headcount|strength)|(?:size|strength) of (?:the |its )?police (?:force|department)|how (?:big|large) is (?:the |its )?police (?:force|department))\b/g,
    "number of police officers",
  ],
  [/\b(?:law enforcement|police department|police dept|police force|cops?|policing|the pd)\b/g, "police"],
  [/\b(?:policemen|policewomen|police ?officers?|patrol officers?)\b/g, "police officers"],
  [/\b(?:pupils?|kids?|child(?:ren)?|schoolkids?|schoolchild(?:ren)?|youngsters?)\b/g, "students"],
  [/\bstudent\b/g, "students"],
  [/\bper students\b|\b(?:for )?(?:each|every|a) students\b/g, "per student"],
  [/\b(?:isds?|school systems?|school dist)\b/g, "school district"],
  [
    /\b(?:expenditures?|expenses?|outlays?|spends?|spent|spendings?|costs?|costing|prices? of|pays? for|paid for|paying for|shells? out|budgets? for|drop on|throws? at|puts? into|goes? (?:to|toward|into)(?= (?:the )?(?:police|fire|roads|streets|parks|libraries|schools)))\b/g,
    "spending",
  ],
  [/\bspend\b/g, "spending"],
  [/\b(?:firefighters?|firemen|fire ?fighting|fire dept|fire department|ems)\b/g, "fire"],
  [/\b(?:streets?|roadways?|highways?|roadwork|street paving|road)\b/g, "roads"],
  [/\blibrary\b/g, "libraries"],
  [/\bpark\b(?! (?:city|county|district|ridge|hills|forest|rapids))/g, "parks"],
  [/\bpa(?:y|ys|ying|id) (?=(?:more|less|too much|so much|extra|a lot) (?:for|on)\b)/g, "spending "],
  [/\bdose\b/g, "does"],
  [/\bpopulation (?:loss|decline|drop)\b/g, "population shrinking"],
  [/\bpoorest\b/g, "lowest income"],
  [/\b(?:richest|wealthiest)\b/g, "highest income"],
  [/\bparks and rec\b/g, "parks and recreation"],
  [/\b(?:watr|wter|watter|wateer)\b/g, "water"],
  [/\b(?:enrolment|enrolement|enrollement)\b/g, "enrollment"],
  [/\b(?:townspeople|inhabitants|folks|ppl|persons|residents|citizens(?! vot))\b/g, "people"],
  [/\bpopulation (?:size|count|of)\b/g, "population "],
  [/\b(?:owes?|owed|owing|in the red|indebted|indebtedness|debts|borrowed|borrowing|liabilities)\b/g, "debt"],
  [/\b(?:jobless(?:ness)?|out of work|unemployed)\b/g, "unemployment"],
  [/\b(?:earnings|wages of households|household pay)\b/g, "income"],
  [/\b(?:renting|rental|rents|apartments?|flats?)\b/g, "rent"],
  [/\b(?:lawbreaking|offen[cs]es|criminal activity)\b/g, "crime"],
  [/\bcrimes\b/g, "crime"],
  [/\b(?:employees|staffers|workers|personnel|people on staff|on (?:the )?payroll)\b/g, "staff"],
  [/\b(?:drinking|tap|faucet|city|town|municipal|public) water\b/g, "drinking water"],
];

/** Words that a question about a subject can hold, spelled right. A word one or two letters off is taken for one of these. */
const spelled =
  "police enforcement officers spending property population students student teachers teacher schools school district enrollment graduation unemployment income household poverty homeowner homeowners library libraries roads streets highways parks recreation firefighters firefighting department employees employment residents people childhood expenses crime violent murder burglary theft drinking water sewer violations debt taxes collected collect rent median commute broadband internet insurance uninsured registered voters turnout voted election congress representative senator budget federal college degree salary payroll pupils children classroom shrinking growing hospital transit".split(
    " ",
  );
const known = new Set(spelled);
/** Words of their own, one or two letters from one of those. A computer isn't a commute, and policies aren't police. */
const right = new Set(
  "burglars chime climb collages colleague collector collects commune communes compress compute computed computer computes connected corrected decrees departments destruct distinct distract distracts distrust draining drifting drilling dripping ejection elective electron elevation employed employer employers endorsement erection eviction evictions excesses execution exertion expressed freighters glowing gradation grading grooming grossing grouping hospitable inherent instance insurable interact intercept interest interests internal internist interpret intersect issuance librarian librarians literary media meridian offered offices packs pairs parts perks policies policy polite properly prosperity reads reception recitation regiments registers representation residence residences residency sending sever sewed shedding shrieking skewer sledding sounding speaking speeding spelling spinning sponging spreading springing sprinkling sprinting standing strident striking stringing suspending tales tapes taxed taxis teaches thatcher trackers transmit transmits uninjured uninspired vibrations violators violence violet vocations voter votes vowed wader wager waiter waiver walker waste waster".split(
    " ",
  ),
);
/** Says if a word belongs to a question and not to a place. */
export const asksAbout = (word: string) =>
  known.has(word) ||
  filler.has(word) ||
  /^(?:rural|urban|safest|dangerous|expensive|poorest|richest|fastest|cheapest|affordable)$/.test(word);

function apart(a: string, b: string) {
  // Letters added, lost, swapped or two that changed places.
  const d = Array.from({ length: a.length + 1 }, (_, i) => [i, ...Array(b.length).fill(0)]);
  for (let j = 1; j <= b.length; j++) d[0][j] = j;
  for (let i = 1; i <= a.length; i++)
    for (let j = 1; j <= b.length; j++) {
      d[i][j] = Math.min(d[i - 1][j] + 1, d[i][j - 1] + 1, d[i - 1][j - 1] + Number(a[i - 1] !== b[j - 1]));
      if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1])
        d[i][j] = Math.min(d[i][j], d[i - 2][j - 2] + 1);
    }
  return d[a.length][b.length];
}
/** "polise" and "popluation", as they are written. `names` holds the words of the place, which stay as they are. */
export function spell(word: string, names: Set<string>) {
  if (
    word.length < 5 ||
    known.has(word) ||
    right.has(word) ||
    names.has(word) ||
    filler.has(word) ||
    !/^[a-z]+$/.test(word)
  )
    return word;
  let best = word;
  let far = word.length >= 8 ? 2 : 1;
  for (const w of spelled) {
    if (Math.abs(w.length - word.length) > far || w.length < 5 || w[0] !== word[0]) continue;
    // An ending isn't a mistake.
    if (w.startsWith(word) || word.startsWith(w)) continue;
    const d = apart(word, w);
    if (d <= far && (d < far || best === word)) [best, far] = [w, d];
  }
  return best;
}

/** Words that say nothing about what is asked. Whatever is left when these, the place and the subject are gone makes the
    question narrower than what we hold. */
export const filler = new Set(
  (
    "run running mass calif penn fla tenn ariz colo conn mich minn okla tex wis rural urban system adjusted adjusting adjust inflation terms todays cities counties towns states a about above actual actually again ago all almost already also altogether always am amount amounts an and annual annually another any anyone anything approximately are area around as ask at average avg away back bad be been before being below best better between big bigger biggest bit both but by can cant care check city compare compared comparing considered could county curious current currently day days deep deeply did didnt different do does doesnt doing dollar dollars dont down each easy else end enough even ever every everyone exact exactly far fast few fewer figure figures find first folks follow for from full general get getting give given go goes going gone good got government governments great had half happen happened happening has have having hear heard help her here hey hi high higher highest him his hold home how however huge i id if im in info information inside is isnt it its itself ive just keep kind know known largest last lately later least less let level levels like line list little live lived lives living local long look looking lot lots low lower lowest made main make makes many matter may maybe me mean middle might mine moment month months more most much must my near nearly need neighborhood new newest next no normal not now number numbers of off officially often ok okay old older on once one ones only or order other others our out outside over overall own part past people percent percentage percentages person place places plain please point possible pretty probably public put quite rate rates rather real really reason recent recently region reported resident residents right roughly said same say says see seem seems set share should show similar simple since single situation size small so some someone something somewhere soon standard state states statistic statistics stats status still such sure take taken takes tell than thank thanks that thats the their them then there these they thing things think this those though through time times to today together told too top total totals toward town towns true try trying turn two type typical typically under understand until up updated upon us use used usual usually value very village want wanted wants was way ways we week well went were what whats when where whether which while who whole whose why will wish with within without wondering work working works worry worse worst would wouldnt wow year yearly years yes yet you your yours " +
    "resident residents per student students spending money budget budgets part largest fiscal school schools district districts anymore currently statistics exactly wanna gonna gotta lemme pls plz u r ur ya yall hows whos thru btw idk fyi inc llc greater metro metropolitan proper limits downtown up down rising falling increase increased increasing decrease decreased decreasing change changed changes changing trend trends rise rose fall fell drop dropped growing shrinking gotten worse better versus vs compare stack beside against than"
  ).split(" "),
);

/** How people talk around a question. None of it asks for something narrower: "does Gilbert owe a ton of money", "that's insane". */
export const chatter = new Set(
  "reach afford ton tons bunch loads heaps crazy nuts insane insanely ridiculous ridiculously wild eyeballs eyeball freakin freaking friggin frickin damn dang darn heck gosh omg lol lmao smh wtf tho thou honestly literally seriously basically totally super way hella mad sick tiny little teeny bitty huge massive enormous gigantic outrageous absurd obscene stupid dumb awful terrible horrible bad scary shocking unbelievable unreal through roof sky sudden suddenly lately nowadays days anyways anyway guys folks buddy bro dude man hey yo hiya sir maam please kindly quick quickly simple question questions wonder wonders curious heard hear hearing friend friends said told somebody someone something mean means meant deal story truth true fact facts real honest honestly come comes came coming back bill bills tab price tag total grand whopping whole entire shape doing holding compared nearby around locally here there everybody everyone anybody nobody stuff thing things kinda sorta sort kind type gotta gonna wanna aint dont doesnt isnt wasnt cant wont whats whos hows thats theres heres".split(
    " ",
  ),
);

export type Plain = {
  /** The question in one set of words, with spaces at both ends. */
  text: string;
  words: string[];
  period?: Period;
  per?: "resident" | "student" | "household" | "day";
  inflation?: true;
  /** What it asks about the state's tax law or the sales tax. Read from the question as it was put. */
  law?: Asked;
  /** Somebody added a reason of their own. */
  guess?: true;
  /** The patterns alone didn’t hear all of it. A place’s own file can hold exactly what was asked. */
  heard?: true;
};
export type Period = { said: string; year: string; school?: true };

/** That a year isn't here. */
export const lacking = (said: string) =>
  `We don’t have ${said === "last year" || said === "this year" ? said + " yet" : said}.`;
/** The year somebody asked for. "Last year" is one, too. */
export function periodOf(query: string, now = new Date()): Period | undefined {
  const said = query.toLowerCase();
  const school = said.match(/\b((?:19|20)\d\d)\s*(?:-|–|\/|to)\s*((?:19|20)?\d\d)\b/);
  if (school && +school[2].slice(-2) === (+school[1] + 1) % 100)
    return {
      said: `${school[1]}-${school[2].slice(-2)}`,
      year: school[1] + "-" + school[2].slice(-2),
      school: true,
    };
  // "Since 2020" starts a change, and says nothing about which year to give.
  const year = said.match(
    /\b(?:fy|fiscal(?: year)?|in|for|during|of|year|school year)?\s*'?((?:1[89]\d|20[0-4])\d)\b/,
  );
  if (
    year &&
    !new RegExp(`\\b(?:since|from|after|before|until|than in|between)\\s+(?:fy\\s*)?${year[1]}`).test(said) &&
    (said.match(/\b(?:1[89]\d|20[0-4])\d\b/g) ?? []).length === 1
  )
    return { said: year[1], year: year[1] };
  if (
    /\blast (?:school |fiscal )?year\b/.test(said) &&
    !/\b(?:since|than|from|compared (?:to|with)|over the) last\b/.test(said)
  )
    return { said: "last year", year: String(now.getUTCFullYear() - 1) };
  if (/\bthis (?:school |fiscal )?year\b/.test(said))
    return { said: "this year", year: String(now.getUTCFullYear()) };
}

/** One word for each thing, whichever of its words was used. */
const reworded = (text: string) => same.reduce((t, [from, to]) => t.replace(from, to), text);
/** A place's name as it is in the plain text of a question, where Overland Park has become "overland parks". */
export const inPlain = (name: string) => reworded(` ${name} `).trim();
export function plainly(query: string, names: Set<string> = new Set()): Plain {
  const period = periodOf(query);
  const bare = normalize(
    query.replace(/(\w)['’](?:s|re|ve|ll|d|t)\b/gi, (m, a) => (/n['’]t/i.test(m) ? m : a)),
  )
    .replace(/\b(?:fy)?(?:18|19|20)\d\d(?: \d\d)?\b/g, " ")
    .replace(/\s+/g, " ")
    .trim();
  const text = reworded(
    ` ${bare
      .split(" ")
      .map((w) => spell(w, names))
      .join(" ")} `,
  ).replace(/\s+/g, " ");
  const per = /\bper resident\b/.test(text)
    ? "resident"
    : /\bper student\b/.test(text)
      ? "student"
      : /\b(?:per|each|every|a) household\b/.test(text)
        ? "household"
        : /\b(?:per|a|each|every) day\b|\bdaily\b/.test(text)
          ? "day"
          : undefined;
  const law = taxQuestion(query);
  return {
    text,
    words: text.trim().split(" "),
    period,
    ...(law && { law }),
    ...(per && { per }),
    ...(/\binflation\b|\breal (?:dollars|terms)\b|\btoday s dollars\b/.test(text) && {
      inflation: true as const,
    }),
  };
}
