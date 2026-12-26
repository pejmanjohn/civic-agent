import { flat } from "../../site/src/country/help.ts";
import { isWord, shortNames, stateIn } from "./evidence.ts";
const CODES =
  /^(?:A[KLRZ]|C[AOT]|D[CE]|FL|GA|HI|I[ADLN]|K[SY]|LA|M[ADEINOST]|N[CDEHJMVY]|O[HKR]|P[AR]|RI|S[CD]|T[NX]|UT|V[AT]|W[AIVY])$/;
import { normalize } from "./lookup.ts";
import { periodOf } from "./wording.ts";

/* The one rule of the box: every word that carries a meaning has to be used by the answer. "How many people in Tampa have no
   car" and a number about homes: the car is left over, so it is no answer. A word that isn't in one of these lists carries a
   meaning. When in doubt, it does. */

const list = (words: string) => new Set(words.split(/\s+/).filter(Boolean));
/** These carry nothing: small words, politeness, who asks, and how somebody feels about asking. */
const EMPTY = list(`
  a an the this that these those there here it its one ones any some every each all both such own
  i im ive id ill me my mine we us our ours you your u ya yall he she they them their who whos whom
  is are am was were be been being isnt arent wasnt do does did doing done dont doesnt didnt has have had having havent
  can could would should will may might must cant couldnt gonna wanna gotta get gets got getting give gives given go goes going
  what whats which how hows when whens where wheres why whys if or and but so then than as at by for from in into of on onto off out over to up with about around
  please pls plz thanks thank thx hi hello hey yo ok okay yes yeah yep no nope well um uh oh lol lmao omg haha btw fyi tho though anyway anyways also too just really actually exactly literally honestly seriously basically even still ever only
  everything wise call calling contact alot nvm lsat know knows tell show find look looking see check wondering wonder curious question questions ask asking asked info information data stats statistics statistic figure figures number numbers amount total overall count
  much many lot lots few average typical typically median usual usually normal normally middle mean regular ordinary roughly approximately approx exact estimate estimated ballpark
  people person persons folks ppl peeps residents resident locals households household everybody everyone anybody anyone somebody someone
  mom mum mother dad father wife husband spouse sister brother son daughter grandma grandpa aunt uncle cousin friend neighbor neighbour neighbors boss landlord
  now today currently current nowadays days latest newest recent recently lately right moment hurts hurt sucks year years yr yrs annual annually month monthly
  say says said think guess trying try want wants need needs like kind sort thing things stuff way bit pretty very super quick quickly simple real
  whole entire within inside limits proper area place live lives living located moving move moved new
  according census official officially report reported reports source records record
  avg yearly amt mostly altogether combined sum roughly bout whatd hows
  going spend spends spent spending pay pays paid paying cost costs run runs running per
`);
/** Words about where something goes. They need an answer that says how it changed. */
const CHANGE = list(`
  up down rise rises rising rose risen increase increased increases increasing decrease decreased decreasing grow grows growing grew grown growth shrink shrinking shrank shrunk drop dropped dropping fall falls falling fell fallen climb climbing climbed jump jumped change changed changes changing trend trends trending better worse more less fewer higher lower since ago before earlier used been lost losing lose gained gaining gain faster slower fast gain lose bigger smaller
`);
/** Words that set it beside others. */
const BESIDE = list(
  `compare compared comparing comparison vs versus than against high highest low lowest most least best worst top rank ranking ranked above below similar other others nearby bigger smaller biggest largest smallest`,
);

/** What each answer uses, beside its own heading. Only words that ask for exactly this number. */
const USES: Record<string, string> = {
  receipt:
    "property tax taxes money dollar bill break breakdown share split school schools county city town goes",
  "property-tax-why":
    "property tax taxes bill house home homeowner homeowners raise raised hike hikes high higher expensive jump",
  "tax-rate":
    "property tax taxes rate rates mill mills millage levy house home real estate percent",
  "tax-bill":
    "property tax taxes bill bills house home homes homeowner homeowners homeowners real estate owner owners own",
  "property-tax":
    "property tax taxes levy collect collects collected take takes bring brings raise raises revenue",
  "money-in":
    "revenue revenues income money come comes coming source sources funding funded budget bring brings take takes",
  taxes: "tax taxes state",
  congress:
    "congress congressman congresswoman congressperson representative representatives rep reps senator senators represent represents member members house senate washington dc district vote voted votes voting bill bills act",
  registered: "registered register voter voters registration roll rolls vote",
  "how-people-vote":
    "vote voted voting mail ballot ballots early person absentee",
  voted:
    "vote voted voter voters voting turnout election elections presidential president 2024 november",
  "police-staff":
    "police cop cops officer officers sheriff deputies deputy department force staff size work works working employees employ employed hired",
  "fire-staff":
    "fire firefighter firefighters department staff size work works working employees employ employed",
  "police-pay": "police cop cops officer officers payroll department",
  "fire-pay": "fire firefighter firefighters payroll department",
  pay: "payroll wages salaries workers employees staff public",
  police:
    "police cop cops policing department budget money funding sheriff sheriffs law enforcement force pd tax taxpayer taxpayers",
  fire: "fire firefighter firefighters department protection budget money funding",
  jails: "jail jails court courts prison corrections budget money",
  roads:
    "road roads street streets highway highways paving pave repair repairs maintenance fix fixing budget money bridges",
  libraries: "library libraries budget money funding",
  parks: "park parks recreation rec budget money funding",
  transit:
    "transit bus buses train trains public transportation budget money funding",
  health: "health hospital hospitals public budget money care",
  "water-spending": "water sewer sewers budget money",
  building:
    "construction capital projects project infrastructure building buildings budget",
  biggest: "biggest largest most money budget priorities tax taxes goes",
  budget:
    "budget budgets budgeted total overall government plan plans planned planning approved adopted fiscal big large size next coming upcoming biggest largest expense part breakdown",
  spending:
    "budget budgets budgeted money total overall government tax taxpayer taxpayers dollars expenses expenditures",
  interest: "interest debt debts bonds loans payments",
  debt: "debt debts owe owes owed borrow borrowed bond bonds loans deep hole",
  staff:
    "employees employee workers staff work works working employ employs employed workforce government jobs payroll",
  governments:
    "tax serve governments government local districts taxing bodies public",
  "federal-money": "federal money funding grants grant aid receive receives",
  water:
    "pass passed water tap drinking drink safe clean quality violations violation broken rules rule health tested tests test lead contaminated",
  teachers: "teachers teacher",
  "class-size":
    "class classes size sizes student students teacher teachers ratio kids classroom classrooms",
  "school-money": "school schools funding funded money come comes state",
  graduation:
    "graduation graduate graduates graduated graduating grad rate high school hs finish kids students on time",
  math: "math score scores test tests testing grade level kids students",
  reading:
    "reading read score scores test tests testing grade level kids students",
  "per-student":
    "student students kid kids pupil pupils child school schools budget money each",
  students:
    "student students kid kids enrollment enrolled enroll attend attends school schools pupils total",
  schools: "school schools public open",
  homeless: "homeless homelessness unhoused street streets",
  "child-poverty": "child children kids poverty poor",
  poverty: "poverty poor rate line below",
  murder:
    "murder murders murdered homicide homicides killed killings rate crime",
  robbery: "robbery robberies robbed rate crime",
  assault: "assault assaults aggravated serious rate crime",
  burglary: "burglary burglaries break ins breakins rate crime",
  "vehicle-theft":
    "car cars vehicle vehicles auto truck stolen theft thefts stole steal rate crime",
  "property-crime": "property crime crimes theft thefts rate",
  crime: "crime crimes violent violence rate rates safe safety dangerous bad",
  "home-value":
    "home homes house houses housing value values price prices worth buy expensive real estate market",
  rent: "incl including included rent rents renting renter renters apartment apartments price prices expensive utilities bedroom",
  "own-home":
    "more own owns owned homeowners homeowner homeownership home homes house houses rate percent percentage share rent",
  income:
    "income incomes earn earns earning make makes salary rich family families money household",
  "weekly-pay": "wage wages salary job jobs weekly week earn make workers",
  unemployment: "unemployment unemployed jobless rate out work job jobs",
  "health-insurance":
    "health insurance uninsured insured without coverage percent percentage",
  college:
    "college degree degrees bachelor bachelors educated graduates education percent percentage",
  internet: "internet broadband wifi percent percentage",
  commute:
    "commute commutes commuting work drive trip long time minutes travel",
  "born-abroad":
    "immigrant immigrants foreign born abroad country percent percentage",
  age: "age old older young",
  people: "population big large size lives inhabitants headcount citizens",
  "sales-tax": "sales tax taxes rate percent combined local state",
  legislature:
    "legislature legislator legislators lawmaker lawmakers state senate senator senators house representative representatives represent represents assembly delegate district vote voted votes voting bill bills law laws budget",
  council:
    "council councilman councilwoman councilmember councilor councillors commissioner commissioners alderman aldermen mayor member members elected officials sits meeting meetings meet",
  "school-tax-plan":
    "school schools tax taxes levy plan planned raise raising budget",
  "home-tax-rules":
    "property tax taxes home homestead exemption exemptions appeal assessment law rules",
};
/** Whoever asks what something costs a town has many words for money. */
const MONEY =
  "money funding funds fund budget budgets budgeted dollars dough cash bucks expenditure expenditures expense expenses outlay outlays appropriation appropriations allocation allocated tab subsidy taxpayer taxpayers tax taxes shelling shell forking fork bankroll bankrolling drop dropping blow blowing invest investing investment throw throwing putting put dept department departments division agency";
for (const id of [
  "police",
  "fire",
  "jails",
  "roads",
  "libraries",
  "parks",
  "transit",
  "health",
  "water-spending",
  "building",
  "biggest",
  "spending",
  "budget",
  "interest",
  "per-student",
])
  USES[id] += " " + MONEY;
for (const [id, more] of Object.entries({
  fire: "firehouse fireman firemen firemans fires",
  police: "policing cops",
  jails: "lockup courthouse judges justice incarceration",
  libraries: "librarys system branches",
  health: "hhs clinic clinics medical",
  "water-spending": "wastewater pipes utility stormwater",
  biggest: "breakdown mostly items slice heaviest top expense",
  "money-in":
    "breakdown biggest main mostly collected collects raised raise intake receipts funded bring",
  receipt: "breakdown slice",
  "tax-bill": "owe owes burden buy bad high",
  "sales-tax":
    "buy buying goods purchase purchases shopping register checkout high charge charged",
  staff: "personnel headcount levels payroll job",
  pay: "compensation overtime paychecks job",
  "police-staff": "pd patrolmen manpower personnel sworn",
  "fire-staff": "personnel firemen",
  teachers: "educators schoolteachers educator",
  "class-size": "crowded packed pupils pupil teaching rooms small",
  "per-student": "pupil pupils educate educating head",
  students: "pupil pupils headcount enrollees scholars",
  "child-poverty": "kid youth minors rate share percent low income broke",
  poverty: "percent share percentage broke low income",
  unemployment: "share percent percentage hunting unemployed looking",
  "health-insurance": "share rate highest",
  college: "share finished finish 4 four year",
  "own-home": "share",
  income: "earnings good bring home",
  "home-value": "pricey cost expensive worth",
  rent: "pricey going lease",
  age: "demographics oldest youngest",
  people: "pop headcount bodies souls small",
  internet: "share good high speed",
  commute: "bad drive driving",
  debt: "add borrowing borrows",
  interest: "borrowing",
  voted: "big share percent",
  "vehicle-theft": "jacked swiped stealing",
  robbery: "mugged muggings armed",
  water: "watr okay",
}))
  USES[id] += " " + more;
for (const id of ["police", "fire", "parks", "libraries"])
  USES["budget-" + id] = `${USES.budget} ${USES[id]}`;
for (const id of [
  "share",
  "rise",
  "own",
  "seniors",
  "disability",
  "veterans",
  "appeal",
  "state",
])
  USES["home-tax-" + id] =
    USES["home-tax-rules"] +
    " senior seniors veteran veterans disabled disability break breaks discount freeze owner 65 cap limit deadline fight";

/** The same words, and another question. */
const NOT: Record<string, RegExp> = {
  college: /\b(?:in|attend\w*|go(?:es|ing)? to|enroll\w* in) college\b/,
  commute: /\b(?:headed|heading|going|way) to work\b/,
  transit:
    /\b(?:take|takes|ride|rides|riding|use|uses) (?:the |public )?(?:bus|buses|train|trains|transit)\b/,
  "health-insurance": /\binsurance card\b/,
  "class-size": /\bclass \d\b/,
};

/** One letter off, or two that changed places: "libary", "sherrif", "bugdet". Only for what is no word itself. */
function near(w: string, words: Iterable<string>): boolean {
  if (w.length < 5 || isWord(w)) return false;
  for (const x of words) {
    if (x[0] !== w[0] || Math.abs(x.length - w.length) > 1 || x.length < 5)
      continue;
    let i = 0;
    while (i < w.length && w[i] === x[i]) i++;
    const [a, b] = [w.slice(i), x.slice(i)];
    if (
      a.slice(1) === b.slice(1) ||
      a.slice(1) === b ||
      a === b.slice(1) ||
      (a[0] === b[1] && a[1] === b[0] && a.slice(2) === b.slice(2))
    )
      return true;
  }
  return false;
}
const stem = (w: string) =>
  w.length > 4 ? w.replace(/(?:ies|es|s|ing|ed)$/, "").slice(0, 7) : w;
const stems = (words: Iterable<string>) => new Set([...words].map(stem));

/** "What is Woodbine, NJ's budget": the state owns nothing there. */
export const owned = (typed: string) =>
  typed.replace(
    /((?!(?:Is|Are|What|Whats|How|Does|Do|Did|Has|Was)\b)\b[A-Z][\w.’'-]+,?\s+|,\s*)([A-Z]{2}|[A-Z][a-z]+(?: [A-Z][a-z]+)?)['’]s?\b/g,
    (all, before: string, state: string) =>
      CODES.test(state) || (before.includes(",") && stateIn(state))
        ? before + state
        : all,
  );
/** How somebody wants it said. "MPLS budget in plain English" asks for the city's budget, and "English" is no subject in school there. */
const MANNER =
  /,?\s*\b(?:(?:explain(?:ed)?|say it|put it)\s+(?:it\s+|that\s+|this\s+)?(?:to me\s+)?)?(?:in|with|using)\s+(?:very\s+)?(?:plain|simple|basic|normal|everyday|easy)\s+(?:english|words|terms|language)(?:\s+(?:please|pls|plz))?(?!\p{L})|,?\s*\benglish\s+(?:please|pls|plz)(?!\p{L})|,?\s*\b(?:explain(?:ed)?\s+(?:it\s+|that\s+|this\s+)?(?:to me\s+)?)?(?:like\s+i[\s'’]?a?m\s+(?:5|five|a kid|a child|dumb|stupid)|for\s+(?:a\s+)?dumm(?:y|ies))(?!\p{L})|\b(?:eli5|tl;?dr)\b/giu;
/** "Please" has the letters of the police, and the listener hears them. */
const POLITE = /,?\s*\b(?:please|pls|plz|thank you|thanks|thx|totally)\b/giu;
export const withoutManner = (typed: string) => {
  const rest = typed.replace(MANNER, " ").replace(POLITE, " ").replace(/\s+([,.;:!?])/g, "$1").replace(/\s+/g, " ").trim();
  return /\p{L}{2}/u.test(rest) ? rest : typed;
};
/** What somebody says about themselves beside a whole question: "Mine just went up 300." It asks nothing. */
export function core(typed: string): string {
  const text = typed
    .replace(
      /,? (?:it['’]?s )?for (?:a |an |my |the |our )?(?:(?:school|class|college|homework|history) )*(?:project|paper|report|essay|assignment|homework)\b/gi,
      " ",
    )
    .replace(
      /\b(?:like )?(?:the )?middle of the (?:pack|road)\b|\bfor the rest(?: of (?:them|us))?\b|\b(?:people|money|size|cost|price) ?wise\b/gi,
      " ",
    )
    .trim();
  const parts = text.match(/[^.?!]+[.?!]*/g) ?? [text];
  const asks = parts.filter(
    (p) =>
      p.includes("?") ||
      !/^\W*(?:i|im|i'm|i’m|ive|i've|my|mine|we|our|trying|asking|just curious|thanks|thank you|lol|sorry)\b/i.test(
        p,
      ),
  );
  return asks.some((p) => p.trim().split(/\s+/).length > 2)
    ? asks.join(" ")
    : text;
}
export type Place = {
  id: string;
  name: string;
  state?: string;
  county?: string;
  kind?: string;
};
export type Seen = {
  /** The answer's subject, and whether it says how it changed or how it compares. */
  topic?: string;
  /** Our own words: the heading, what is said first, and the answer. */
  said: string;
  /** What somebody wrote that a place was found by: "philly", "jax". */
  terms?: string[];
  place?: Place;
  /** The answer says that nobody can know it yet, that it was decided by somebody, or that no record says why. */
  open?: string;
};
const OPEN =
  /^(?:rais\w*|hik\w*|cut|cuts|cutting|approv\w*|pass(?:ed)?|decid\w*|vot\w*|plan\w*|propos\w*|expect\w*|forecast\w*|predict\w*|next|coming|future|tomorrow|reason|because|cause\w*|yet|soon)$/;
const KINDS: Record<string, RegExp> = {
  city: /^(?:city|cities|town|municipal|municipality)$/,
  town: /^(?:town|towns|township|twp|twsp|village|borough|boro|city)$/,
  county: /^(?:county|counties|co|cnty|cty|parish|countywide|borough)$/,
  state: /^(?:state|statewide|states)$/,
  school:
    /^(?:schools?|district|districts|isd|usd|csd|cusd|public|county|city|town|board|k12|[a-z]{0,3}ps|[a-z]{0,4}isd)$/,
  country:
    /^(?:us|usa|america|american|country|nation|national|nationally|united|states)$/,
};
/** The words that nothing in the answer uses. */
export function leftOver(typed: string, a: Seen): string[] {
  const words = flat(typed).trim().split(" ").filter(Boolean);
  const said = flat(a.said.replaceAll("**", ""));
  const uses = (USES[a.topic ?? ""] ?? "").split(" ");
  const own = stems([...said.split(" "), ...uses]);
  const state = a.place?.id.split("/")[0] ?? "";
  const names = stems(
    [
      a.place?.name,
      a.place?.state,
      ...(a.terms ?? []),
      ...(state ? shortNames(state) : []),
      state,
      ...(a.place?.county ?? "").split("|").map((c) =>
        c
          .split("/")[1]
          ?.replace(/-(?:county|parish)$/, "")
          .replaceAll("-", " "),
      ),
    ].flatMap((n) => normalize(n ?? "").split(" ")),
  );
  const kind =
    KINDS[a.place?.kind ?? "city"] ?? /^(?:district|tribe|nation|authority)$/;
  const period = periodOf(typed);
  const when = new Set(period ? flat(period.said).trim().split(" ") : []);
  // "Did they raise it" and "why is it so high" are answered by saying that no record knows that.
  const open = /^(?:ahead|decided|why)$/.test(a.open ?? "");
  // One year alone is no growth since 2020.
  const single =
    /\b(?:last|this|that|one|single|just the) (?:last )?year\b|\b20\d\d alone\b/.test(
      words.join(" "),
    );
  const changes =
    !(single && /since 20|than in 20/.test(a.said)) &&
    /up or down|more or less|gaining|losing|growing|shrinking|changed|than in|than before|going up|better or worse|since/i.test(
      a.said,
    );
  const beside =
    /\b(?:higher|lower|bigger|more|less|fewer)\b.* or | compare|more than|less than|most|least|the middle|of the \d|like it/i.test(
      a.said,
    );
  // "Not only the city", after a county, says once more that it is the county.
  const text =
    kind === KINDS.county
      ? words.filter(
          (w, i) =>
            !(
              KINDS.city.test(w) &&
              words
                .slice(Math.max(0, i - 4), i)
                .some((x) => /^(?:not|only|just|outside|beyond)$/.test(x))
            ),
        )
      : words;
  // "That last year" isn't since 2020, though the heading has the word for growing.
  if (single && /since 20|than in 20/.test(a.said)) return ["year"];
  // "We have the whole district, not one school" has answered for the name of the school.
  const named1 = /not one school/.test(a.said)
    ? words.findIndex((w) =>
        /^(?:high|middle|elementary|school|academy|jr|junior)$/.test(w),
      )
    : -1;
  const wrong = NOT[a.topic ?? ""]
    ?.exec(words.join(" "))?.[0]
    .split(" ")
    .at(-1);
  if (wrong) return [wrong];
  return text.filter((w, i) => {
    // "Paris, Lamar County, Texas" says which Paris, and asks about no county.
    if (KINDS.county.test(w) && i > 0 && names.has(stem(text[i - 1])))
      return false;
    if (named1 >= 0 && i >= named1 - 4 && i <= named1 + 2) return false;
    // "Class 2" and "300": a number that the answer doesn't say. A single letter is nothing.
    if (/^[a-z]$/.test(w)) return false;
    // "My mom is 70" asks about the break for older people.
    if (/^[5-9]\d$/.test(w) && /^home-tax-/.test(a.topic ?? "")) return false;
    if (/^\d{1,3}$/.test(w))
      return (
        !said.includes(` ${w} `) && !(period && flat(period.said).includes(w))
      );
    if (
      EMPTY.has(w) ||
      when.has(w) ||
      names.has(stem(w)) ||
      names.has(stem(w.replace(/s$/, ""))) ||
      own.has(stem(w)) ||
      kind.test(w)
    )
      return false;
    if (/^not$/.test(w)) return kind !== KINDS.county;
    if (/^(?:19|20)\d\d$/.test(w)) return !said.includes(w);
    if (/^\d{5}$/.test(w) && a.terms?.includes(w)) return false;
    if (
      near(w, uses) ||
      near(w, EMPTY) ||
      ((changes || beside) && (near(w, CHANGE) || near(w, BESIDE)))
    )
      return false;
    if (open && OPEN.test(w)) return false;
    if (CHANGE.has(w)) return !changes && !beside && !open;
    if (BESIDE.has(w)) return !beside && !changes && !open;
    return true;
  });
}
/** Whether they ask how it changed. */
export const asksChange = (typed: string) =>
  flat(typed)
    .trim()
    .split(" ")
    .some((w) => CHANGE.has(w));
/** How many of somebody's own words a subject uses. It chooses which of our questions to offer. */
export const shares = (typed: string, topic: string) => {
  const own = stems((USES[topic] ?? "").split(" "));
  return new Set(
    flat(typed)
      .trim()
      .split(" ")
      .filter((w) => !EMPTY.has(w) && own.has(stem(w)))
      .map(stem),
  ).size;
};
