/* Questions that sound like something we hold and are about something else. A ballot drop box isn't a count of ballots, a
   sales tax rate isn't revenue, a minimum wage isn't average pay, and a pothole isn't road spending. Each says plainly that
   we don't have it. Whose job it is stands in offices.ts, by the same ids. The patterns are for the one set of words of wording.ts. */

/** "Utica’s laws", and "Texas’ laws". */
const its = (name: string) => name + (name.endsWith("s") ? "’" : "’s");

export type Unheld = {
  id: string;
  words: RegExp;
  not?: RegExp;
  /** "We don’t have ... ." */
  what: string;
  /** The kind of record that would hold it, when somebody can add it. */
  record?: string;
  /** What is true about it everywhere, before the address. */
  say?: string;
  /** What its heading says, when the words after "We don’t have" don't stand by themselves. */
  title?: string;
  /** The whole sentence, when "We don’t have the laws of Utica" isn't how anybody says it. */
  says?: (name?: string) => string;
  /** About schools, so the district is the one to ask. */
  schools?: true;
  /** What to search the web for beside the place, when its own website isn't enough. */
  seek?: string;
  /** The words of the line that asks an agent to add it, when the record's own are wider. */
  ask?: string;
  /** Something we do hold that helps with the same question. It is offered last. */
  near?: string;
};

/** "We don't have anything on post offices in El Paso". Without those words it says that El Paso has none. */
export const nothingOn = (what: string) =>
  /^(?:records|the|an?|one|tests|lists|readings|copies|votes in|election|audits|police|that|anything|your)\b/.test(
    what,
  )
    ? what
    : "anything on " + what;

/** A town’s own laws, in the words of whoever asks. */
const lawsOf = {
  id: "laws",
  what: "the laws of",
  title: "Local laws in",
  says: (name) => `We don’t have ${name ? its(name) : "local"} laws.`,
  seek: "code of ordinances",
  record: "laws",
} satisfies Omit<Unheld, "words">;

export const unheld: Unheld[] = [
  {
    id: "which-place",
    words:
      /\b(?:which|what) (?:\w+ )?(?:town|village|city|township|school district|county|district|ward)\b.*\b(?:am i|do i live|do we live|is my (?:house|home|address|street))\b|\b(?:am i|are we|do i live|is my (?:house|home|address|street|property))\b(?!.*\b(?:allowed|have|keep|raise|build|burn|shoot|hunt)\b).*\b(?:in|inside|outside|within) (?:the )?(?:city|town|village) limits\b|\b(?:village|city|town) (?:taxes|tax)\b.*\bor\b.*\b(?:village|city|town|county)\b|\bam i in (?:the )?(?:city|town|village|county)\b|\b(?:am i|are we|do i live|is my (?:house|home)) in (?:[a-z]+ ){1,3}or (?:in )?[a-z]+/,
    what: "the borders of",
    say: "The page for addresses says which city, town, county and school district a home is in: https://civic.sh/address.",
  },
  // Things of everyday life that belong to somebody else than the town, most of them. They come first, because a nurse's
  // license isn't a building permit and a jail's visiting hours aren't a park's.
  {
    id: "nurse",
    words:
      /\b(?:nurs(?:e|es|ing)|rn|lpn|cna)\b.*\blicen[cs]\w*|\blicen[cs]\w*\b.*\b(?:nurs(?:e|es|ing)|rn|lpn|cna)\b/,
    what: "nurses’ licenses in",
    title: "Nurses’ licenses in",
  },
  {
    id: "trade-license",
    words:
      /\b(?:barbers?|hairdressers?|hair stylists?|cosmetolog\w*|nail tech\w*|massage|tattoo\w*|electricians?|plumbers?|contractors?|handym[ae]n|realtors?|real estate agents?|notary|notaries|therapists?|dentists?|doctors?|pharmacists?|lawyers?|teachers?|teaching|welders?|insurance agents?|security guards?|cdl)\b.*\b(?:licen[cs]\w*|certificat\w*|certified|legit)\b|\blicen[cs]\w* (?:for|as|to be|to become) an? (?:\w+ )?(?:barber|electrician|plumber|contractor|realtor|teacher|therapist|dentist|doctor)\b|\b(?:is|check) (?:my|this|a|the) \w+ (?:even )?licensed\b/,
    not: /\b(?:marriage|birth|death|spending|driver|driving|liquor)\b/,
    what: "licenses for people’s jobs in",
    title: "Licenses for people’s jobs in",
  },
  {
    id: "wildlife",
    words:
      /\b(?:hunting|fishing|deer|duck|turkey|elk|trapping|bow) (?:licen[cs]es?|tags?|seasons?|permits?)\b|\blicen[cs]es? to (?:hunt|fish)\b|\bfishing licen[cs]e\b/,
    what: "hunting and fishing licenses in",
  },
  {
    id: "licenses",
    words:
      /\b(?:dmv|driver s? ?licen[cs]es?|drivers? licen[cs]es?|licen[cs]e (?:plates?|expired|renewal|renew\w*|suspended|back)|(?:my|suspended|expired|lost) licen[cs]e|car registration|vehicle registration|registration sticker|car tags?|license tags?|temp tags?|learners? s? ?permit|driving test|driver s test|road(?:s)? test|state id|real id)\b|\b(?:title|register|registration)\b.*\b(?:my|a|the) (?:car|truck|vehicle|motorcycle|trailer|van|boat)\b|\b(?:car|truck|vehicle|motorcycle|trailer) title\b/,
    not: /\b(?:marriage|business|liquor|contractor|barber|dog|pet|gun|firearm|fishing|hunting|building|vending|food|medical)\b/,
    what: "driver’s licenses, titles and plates in",
  },
  {
    id: "social-security",
    words:
      /\b(?:social security|ssi|ssdi|disability (?:benefits|claim|checks?|office|hearing|payments?)|(?:denied|apply for|applied for|get|on|filed for) disability)\b/,
    not: /\b(?:number|tax(?:es|ed)?|school)\b/,
    what: "Social Security offices in",
  },
  {
    id: "veterans",
    words:
      /\bva (?:claims?|paperwork|benefits|office|disability|loan|clinic)\b|\bveterans?\b.*\b(?:benefits?|office|claims?|paperwork|services|help)\b|\b(?:im|i am) a vet(?:eran)?\b|\bvet(?:eran)?s?\b.*\bva\b/,
    not: /\btax(?:es)?\b|\bhomeless\w*\b|\bspending\b/,
    what: "help for veterans in",
  },
  {
    id: "immigration",
    words:
      /\b(?:picked up by ice|(?:by|from) ice\b|ice (?:agents?|raids?|detention|detained|arrest\w*|facility)|immigration (?:court|lawyer|office|papers?|status|judge)|green card|deport\w*|asylum|uscis|apply for citizenship|citizenship test|naturaliz\w*)\b/,
    not: /\b(?:spending|council|vote\w*)\b/,
    what: "immigration cases in",
  },
  {
    id: "border",
    words:
      /\bpassports?\b.*\b(?:canada|mexico|cross|border|cruise|drive)\b|\bborder (?:crossing|wait)\b|\bcross(?:ing)? (?:the border|into (?:canada|mexico))\b/,
    what: "the rules at the border for",
    title: "The rules at the border for",
  },
  {
    id: "work-safety",
    words:
      /\bosha\b|\b(?:harness|scaffold\w*|hard hats?)\b|\bunsafe\b.*\b(?:work|job|boss|warehouse|factory|site)\b|\b(?:hurt|injured) (?:at work|on the job)\b/,
    what: "safety at work in",
    title: "Safety at work in",
  },
  {
    id: "unpaid-wages",
    words:
      /\b(?:boss|employer|job|manager|they|company|restaurant)\b.*\b(?:aint|haven t|havent|hasn t|hasnt|didn t|didnt|won t|wont|not|never|refus\w*|still)\b.*\b(?:paid|pay|paying|paycheck|wages?|overtime|my tips)\b(?=.*\b(?:me|my|us|weeks?|hours?|check|paycheck|overtime|tips)\b)|\b(?:last|final|missing|unpaid|short on my) (?:paychecks?|wages?|overtime)\b|\bwage theft\b|\bpaychecks? (?:is|was|bounced|never)\b/,
    not: /\b(?:tax(?:es)?|mayor|council|city employees?|teachers?|rent)\b/,
    what: "unpaid wages in",
    title: "Unpaid wages in",
  },
  {
    id: "phone-company",
    words:
      /\b(?:spectrum|comcast|xfinity|verizon|at and t|t mobile|centurylink|optimum|cox cable|cable company|(?:internet|phone|cell) (?:company|provider|bill|service)|robo ?calls?|spam calls?|telemarketers?)\b/,
    not: /\b(?:how many|percent|households?|people have)\b/,
    what: "complaints about phone and internet companies in",
    title: "Phone and internet companies in",
  },
  {
    id: "plane-noise",
    words:
      /\b(?:planes?|airplanes?|aircraft|jets?|helicopters?)\b.*\b(?:nois\w*|loud|flying|fly|flies|over (?:the|my|our))\b|\bflight paths?\b|\bnois\w*\b.*\b(?:planes?|airplanes?|airport|jets?)\b/,
    what: "noise from planes in",
    title: "Noise from planes in",
  },
  {
    id: "river-level",
    words:
      /\b(?:river|creek|lake|bayou|reservoir)\b.*\b(?:levels?|stage|crest\w*|how high|depth|rising|over its banks)\b|\b(?:how high|how deep|levels?)\b.*\b(?:river|creek|lake|bayou|reservoir)\b/,
    what: "the height of rivers and lakes near",
    title: "Rivers and lakes near",
  },
  {
    id: "beach",
    words:
      /\b(?:swim\w*|beach(?:es)?)\b.*\b(?:safe|ok|okay|clos(?:ed|ures?)|bacteria|advisor\w*|red tide|water|dirty|clean)\b|\b(?:safe|ok|okay|clos(?:ed|ures?)|bacteria|advisor\w*|clean)\b.*\b(?:swim\w*|beach(?:es)?)\b/,
    not: /\b(?:leash|dogs?|pool|crime|spending|parking)\b/,
    what: "tests of the water at the beaches near",
    title: "Water at the beach near",
  },
  {
    id: "recalls",
    words: /\b(?:recalls?|recalled)\b/,
    not: /\b(?:mayor|council\w*|election|petition|governor|sheriff|vote\w*|board|signatures?|effort)\b/,
    what: "food that was called back in",
    title: "Food that was called back in",
  },
  {
    id: "state-refund",
    words:
      /\bstate (?:income )?(?:tax )?refunds?\b|\brefunds?\b.*\bstate (?:income )?tax\w*|\bstate (?:income )?tax\w*\b.*\brefunds?\b/,
    what: "tax refunds of",
    title: "Tax refunds in",
  },
  {
    id: "food-help",
    words: /\b(?:food stamps?|snap (?:benefits?|office|card|application)|ebt|apply for snap)\b/,
    what: "food stamps in",
    title: "Food stamps in",
  },
  {
    id: "medicaid",
    words: /\b(?:medicaid|chip insurance|medi cal|tenncare|masshealth|badgercare)\b/,
    not: /\b(?:spending|how many|percent|budget|expan\w*)\b/,
    what: "what Medicaid pays for in",
    title: "Medicaid in",
  },
  {
    id: "child-support",
    words: /\b(?:child|students) support\b/,
    not: /\bspending\b/,
    what: "child support cases in",
    title: "Child support in",
  },
  {
    id: "foster",
    words:
      /\bfoster (?:parents?|care|homes?|students|families|family|a students)\b|\badopt(?:ing|ion)? (?:a )?(?:students|baby)\b/,
    not: /\b(?:how many|spending)\b/,
    what: "how to become a foster parent in",
    title: "Foster homes in",
  },
  {
    id: "elder-abuse",
    words:
      /\b(?:elderly|elder|senior|seniors|grandma|grandpa|grandmother|grandfather|(?:in|is) (?:her|his|their|like) (?:[789]\d ?s|eighties|nineties)|old (?:man|woman|lady|neighbor))\b.*\b(?:abuse\w*|neglect\w*|(?:isn t|isnt|not|never) (?:being|getting) (?:fed|cared|looked)|mistreat\w*|starv\w*|left alone)\b|\b(?:neighbor|mother|father|mom|dad|aunt|uncle|lady|man|woman)\b.*\b(?:isn t|isnt|not|never) (?:being|getting) (?:fed|cared for|looked after|bathed)\b|\badult protective\b|\belder abuse\b/,
    what: "reports about older people in",
    title: "Older people who aren’t cared for in",
  },
  {
    id: "eviction",
    words:
      /\bevict\w*\b|\b(?:paper|notice|summons)\b.*\bdoor\b|\bdoor\b.*\b(?:paper|notice)\b|\b\d+ days? to (?:leave|get out|move out|vacate)\b|\bsheriff\b.*\bdoor\b|\bkick(?:ed|ing)? (?:me|us) out\b/,
    not: /\b(?:how many|rate|spending)\b/,
    what: "eviction cases in",
    title: "Eviction in",
  },
  {
    id: "tenant",
    words:
      /\b(?:landlord|landlady|property manager|slumlord|super|building manager)\b.*\b(?:heat|heating|hot water|repairs?|fix\w*|mold|leak\w*|broken|roach\w*|bed ?bugs?|rats?|mice|refus\w*|ignor\w*|deposit|lock\w*|answer|pick up|harass\w*)\b|\b(?:no|without|lost|got no) (?:heat|hot water|ac|a c|air conditioning)\b|\b(?:heat|heater|furnace|hot water|ac|a c|air conditioning) (?:is |has been |been |was )?(?:out|off|broke\w*|busted|not working|isn t working|dead)\b|\bsecurity deposits?\b|\bbreak (?:my|a|the) lease\b/,
    not: /\b(?:roads|spending)\b/,
    what: "help with a landlord in",
    title: "Help with a landlord in",
  },
  {
    id: "court",
    words:
      /\b(?:divorc\w*|small claims|jury|juror|(?:court|hearing) (?:date|records?)|restraining order|protective order|custody|probate|expunge\w*|traffic court|warrants?|arraign\w*|public defender)\b|\b(?:sue|suing|take (?:him|her|them) to court)\b|\b(?:pay|fight|contest|got|paid|lost|missed|beat|dispute)\b.*\b(?:speeding|traffic|red light|parking|camera) tickets?\b|\b(?:speeding|traffic|parking|camera) tickets?\b.*\b(?:pay|fight|contest|beat|dispute|online|court|hearing|judge|how|where)\b|\bgot a ticket\b.*\b(?:pay|fight|contest|beat|dispute|court|hearing|judge)\b/,
    not: /\bsu(?:e|ing) (?:the )?(?:city|county|town|state|school|police|mayor)\b|\bspending\b|\bhow many\b/,
    what: "court cases in",
    title: "Court cases in",
  },
  {
    id: "jail",
    words:
      /\b(?:jails?|inmates?|detention center|lock ?up|locked up|bail|bond out|visiting hours|commissary)\b/,
    not: /\b(?:spending|budget|build\w*|new|vote\w*|voting|roads|hospital|how many|percent|population|deaths?|bonds?)\b/,
    what: "who is in jail and when to visit in",
    title: "The jail in",
  },
  {
    id: "food-safety",
    words:
      /\bfood poison\w*\b|\b(?:restaurants?|buffet|diner|food trucks?|cafes?|takeout|kitchen|deli|bakery)\b.*\b(?:inspect\w*|sick|roach\w*|health (?:scores?|ratings?|grades?|department)|dirty|rats?|mouse|mice|gross)\b|\b(?:sick|inspect\w*|health (?:scores?|ratings?|grades?))\b.*\b(?:restaurants?|buffet|diner|food trucks?|cafes?|deli|bakery)\b/,
    what: "inspections of restaurants in",
    title: "Inspections of restaurants in",
  },
  {
    id: "consumer",
    words:
      /\b(?:contractor|roofer|mechanic|plumber|landscaper|mover|movers|dealership|car dealer|gym|store|seller|builder|repairman|electrician)\b.*\b(?:took|ripped|scam\w*|ghosted|refund|overcharg\w*|never (?:came|finished|showed)|disappear\w*|fraud|won t (?:give|fix|return))\b|\bscam(?:s|med|mer|mers)?\b|\bripped (?:me|us) off\b|\bgot ripped off\b/,
    not: /\b(?:city|council|mayor) (?:scam|fraud)\b/,
    what: "complaints about a business in",
    title: "Complaints about a business in",
  },
  {
    id: "day-care",
    words: /\b(?:day ?cares?|child ?care|students ?care|pre ?school|pre k|prek|head start|baby ?sitter)\b/,
    not: /\b(?:spending|how many)\b/,
    what: "child care in",
    title: "Child care in",
  },
  {
    id: "marriage",
    words: /\bmarriage (?:licen[cs]es?|papers?|certificates?)\b|\bget(?:ting|tin)? (?:legally )?married\b/,
    what: "marriage licenses in",
    title: "Marriage licenses in",
    seek: "marriage license",
  },
  {
    id: "vital-records",
    words:
      /\b(?:birth|death) (?:certificates?|certs?|records?)\b|\bcopy of (?:a |my |his |her |the )?(?:birth|death)\b/,
    what: "birth and death certificates from",
    title: "Birth and death certificates in",
  },
  {
    id: "highway",
    words:
      /\b(?:interstates?|freeways?|expressways?|i \d{1,3}(?! (?:years?|days?|months?|weeks?|hours?|people|students|times|percent))|us \d{1,3}|(?:route|rte|rt|hwy|sr|us roads|state route|state roads|roads) \d{1,3}|state roads|mountain pass|(?:on|off|exit) ramps?|ramps?|overpass|roads? (?:closures?|conditions))\b/,
    not: /\b(?:spending|how many|crimes?)\b/,
    what: "repairs and closures on the highways near",
    title: "Highways near",
  },
  {
    id: "state-parks",
    words: /\b(?:state|national) (?:parks?|forests?|monuments?)\b|\b(?:camp ?sites?|camp ?grounds?)\b/,
    not: /\bspending\b/,
    what: "campsites and big parks near",
    title: "Campsites and big parks near",
    seek: "state parks reservations",
  },
  {
    id: "library",
    words:
      /\blibraries\b.*\b(?:cards?|hours?|open|opens|closed?|closes|late fees?|fees?|fines?|overdue|renew|holds?|branch)\b|\b(?:cards?|hours?|open|closed?|late fees?|fines?|overdue|renew)\b.*\blibraries\b/,
    not: /\bspending\b|\bbudget\b/,
    what: "library hours, cards and fees in",
    title: "The library in",
  },
  {
    id: "animals",
    words:
      /\b(?:stray|loose|lost|found|biting|bit|bitten|aggressive|vicious|rabid)\b.*\b(?:dogs?|cats?|pit ?bulls?|pits?|animals?|raccoons?|coyotes?|puppy|kittens?)\b|\banimal (?:control|shelter)\b|\b(?:dogs?|cats?|pets?)\b.*\b(?:tags?|licen[cs]es?|register\w*|registration)\b|\b(?:adopt\w*|surrender|spay|neuter)\b.*\b(?:dogs?|cats?|pets?|puppy|kittens?)\b|\bhumane society\b/,
    not: /\bspending\b/,
    what: "animal control and pet licenses in",
    title: "Animal control and pets in",
    seek: "animal control",
  },
  {
    id: "park-hours",
    words:
      /\b(?:parks?|pools?|playgrounds?|dog parks?|tennis courts?|golf course|rec(?:reation)? center|splash pad|trails?|pavilion)\b.*\b(?:hours?|open|opens|closed?|closes|gates?|locks?|reserv\w*|rent|dogs?|schedule|swim lessons?)\b|\b(?:hours?|open|reserv\w*|locks?|gates?)\b.*\b(?:parks|pools?|playgrounds?|dog parks?|splash pad|pavilion)\b/,
    not: /\b(?:spending|budget|parking|leash|legal|allowed)\b/,
    what: "the hours and rules of parks and pools in",
    title: "Parks and pools in",
  },
  {
    id: "bus",
    words:
      /\b(?:bus(?:es)?|subways?|trolley|street ?cars?|light rail|metro rail)\b.*\b(?:late|schedules?|times?|routes?|stops?|shows? up|fares?|pass(?:es)?|run|runs|running|leaves?|arriv\w*|how much|tickets?|today|tomorrow|drivers?)\b|\b(?:late|schedules?|fares?|routes?|how much)\b.*\b(?:bus(?:es)?|subways?|trolley|street ?cars?|light rail)\b/,
    not: /\bschools?\b|\bspending\b|\bgreyhound\b/,
    what: "bus and train times and fares in",
    title: "Buses and trains in",
    seek: "bus schedule",
  },
  {
    id: "sewer",
    words:
      /\b(?:sewage|sewers? (?:back\w*|smell\w*|line)|septic|storm drains?|water main|burst pipe|low water pressure|no water|(?:brown|yellow|orange|cloudy) water|water (?:pressure|(?:in \w+ )?(?:smells?|looks?|tastes?)|is (?:brown|yellow|off|out|shut|cloudy)))\b|\bbasement\b.*\b(?:sewage|flood\w*)\b|\bwater\b.*\b(?:smells?|tastes?|looks?) (?:\w+ )?(?:weird|funny|bad|like|brown|off|gross)\b/,
    not: /\b(?:sewers?|water) spending\b|\bspending (?:\w+ ){0,3}(?:sewers?|water)\b/,
    what: "what is wrong with water or sewers today in",
    title: "Trouble with water or sewers in",
    near: "water",
  },
  {
    id: "power-bill",
    words:
      /\b(?:power|electricity|electric|gas) (?:bills?|rates?|shut ?offs?|outages?|company|has been out|been out|is out|went out|out|off|down)\b|\bno (?:power|electricity)\b|\blights? (?:are|is|been|went|going) out\b|\bblackouts?\b|\bbrownouts?\b/,
    not: /\bspending\b|\broads\b|\bgas (?:price|station)s?\b/,
    what: "power outages and bills in",
    title: "Power and gas in",
    seek: "power outage",
  },
  {
    id: "police-report",
    words:
      /\b(?:somebody|someone|they|some guy|some dude|people|neighbor) (?:just )?(?:broke|smashed|stole|robbed|keyed|hit|is stealing|keeps stealing)\b|\b(?:i |we |got |was |been |were |just )(?:got )?(?:robbed|mugged|burglari\w*|broken into)\b|\b(?:file|make|get|copy of) (?:a |the |my )?police report\b|\breport (?:a |the )?(?:crime|theft|robbery|break ?in|stolen)\b|\bmy (?:car|truck|bike|package|catalytic converter)\b.*\b(?:stolen|stole|broken into)\b|\bstole my\b/,
    what: "police reports in",
    title: "Reporting a crime in",
    near: "property-crime",
  },
  {
    id: "jobs",
    words:
      /\b(?:hir(?:e|es|ed|ing)|layoffs?|lay(?:ing)? off|jobs? (?:openings?|with the|at the)|job applications?|city jobs?|county jobs?|civil service)\b/,
    not: /\b(?:how many|spending|percent|lost my|got laid off)\b/,
    what: "who will be hired or let go in",
    title: "Hiring in",
  },
  {
    id: "projects",
    words:
      /\b(?:stadium|arena|casino|data centers?|warehouse|light rail (?:extension|line)|rail extension|new (?:bridge|jail|librar\w+|schools?|parks?|roads|hospital|airport|courthouse|city hall|police station)|being built|build(?:ing)? a new|under construction|redevelop\w*|fix(?:ing)? the bridge|bridge (?:repair|replacement|closed))\b/,
    not: /\b(?:spending|bonds?|levy|district|students|how many|vot\w*|council|congress)\b/,
    what: "what is being built in",
    title: "What is being built in",
  },
  {
    id: "state-law",
    words:
      /\b(?:conceal\w*|open carry|permit\w* to carry|carry (?:a )?(?:gun|permit|pistol|weapon|knife)|kind of permit to carry|gun (?:permits?|licen[cs]es?|laws?)|window tint\w*|tint\w*|drinking age|driving age|helmet laws?|seat ?belt laws?|car seat laws?|minimum age)\b/,
    what: "the laws of",
    title: "State laws in",
    says: (name) => `We don’t have ${name ? its(name) : "state"} laws.`,
  },
  {
    id: "ballot-return",
    words:
      /\bballots?\b.*\b(?:drop|return|box|boxes|deadline|track|mail in|send)\b|\b(?:drop|return|turn in|mail)\b.*\bballots?\b|\bdrop ?box\w*\b|\bwhere (?:do|can|to)\b.*\bvote\b|\bpolling (?:place|location|station)s?\b|\bvoting (?:location|place|center)s?\b|\b(?:id|identification) to vote\b|\b(?:when|where|how do i|how can i|can i|do i|deadline|start|starts|request|apply)\b.*\b(?:early voting|absentee|vote early|vote by mail)\b|\b(?:early voting|absentee|vote by mail)\b.*\b(?:when|where|deadline|starts?|request|apply|hours|dates?|sites?|places?)\b/,
    what: "the places and dates to vote or return a ballot in",
    title: "Where and when to vote in",
  },
  {
    id: "register",
    words:
      /\b(?:how|where) (?:do|can|to)\b.*\bregister\w*\b|\b(?:am|are|is|if) (?:i|we|my \w+) (?:still )?registered\b|\bregister(?:ed)? to vote\b(?=.*\b(?:my|i|we|address|moved?|moving)\b)|\bregister to vote\b/,
    what: "the steps for registering to vote in",
    title: "Registering to vote in",
  },
  {
    id: "tax-help",
    words:
      /\b(?:tax help|help with (?:my |the )?(?:income )?taxes|tax returns?|tax refunds?|(?:do|file|filing) my taxes|w ?2|1099)\b/,
    not: /\b(?:property|home|house) tax/,
    what: "help with a tax return in",
    title: "Help with a tax return in",
  },
  {
    id: "sales-tax",
    words: /\bsales tax\b/,
    not: /\bstate budget\b|\bvote\w*\b|\bpass(?:ed)?\b/,
    what: "the sales tax rate of",
    title: "Sales tax in",
    record: "taxes",
  },
  {
    id: "cost-of-living",
    words:
      /\b(?:cost of living|spending living|expensive to live|afford to live|afford living|living spending|spending of living)\b/,
    what: "one number for the cost of living in",
    near: "rent",
  },
  {
    id: "minimum-wage",
    words: /\bminimum wage\b/,
    what: "the minimum wage of",
    title: "The minimum wage in",
  },
  {
    // Some cities have one, and nobody but the city itself knows its rules.
    id: "city-income-tax",
    words: /\b(?:city|local|municipal|town|village) (?:income|earnings|wage) tax(?:es)?\b/,
    what: "the city’s own income tax in",
    title: "The city’s own income tax in",
    seek: "city income tax",
  },
  {
    id: "income-tax",
    words: /\bincome tax\b/,
    not: /\bstate (?:collect\w*|budget)\b/,
    what: "the income tax rates in",
    record: "taxes",
  },
  {
    id: "school-desk",
    words:
      /\b(?:enroll|enrolling|sign (?:(?:my|our|his|her|a|the|up) )?(?:\w+ ){0,2}up for school|sign up for school|register (?:(?:my|our|a) )?(?:\w+ ){0,2}for (?:school|kindergarten)|start (?:my|our) (?:\w+ )?(?:in|at) school|open enrollment|transfer (?:to|schools|out)|school lunch\w*|lunch (?:account|money|balance|debt)|bully\w*|bullied|gifted|iep|504 plan|special ed\w*|school boundar\w*|above the principal|superintendent s office|truancy|suspended from school|expelled)\b|\bschool bus(?:es)?\b.*\b(?:late|stops?|blew|passed|missed|never|routes?|drivers?|times?)\b/,
    not: /\bspending\b|\bhow many\b|\bper student\b|\benrollment (?:number|total|count)\b/,
    what: "what the school office decides in",
    title: "The school office in",
    schools: true,
  },
  {
    id: "school-score",
    words:
      /\b(?:state|school|district|accountability) (?:ratings?|grades?|report cards?)\b|\b(?:ratings?|grades?|report cards?) (?:of|for) (?:the |our |my |its )?schools?\b|\bschools?\b.*\brated\b|\brated\b.*\bschools?\b|\bstate rates?\b.*\bschools?\b/,
    not: /\b(?:bond|credit|third|fourth|eighth|[1-8](?:st|nd|rd|th))\b/,
    what: "the state’s rating of the schools in",
    title: "The state’s rating of the schools in",
    record: "results",
    schools: true,
  },
  {
    id: "school-deficit",
    words:
      /\bschools?\b.*\b(?:deficits?|shortfalls?|surplus(?:es)?|in the red)\b|\b(?:deficits?|shortfalls?|surplus(?:es)?)\b.*\bschools?\b/,
    what: "what the schools have left over or short in",
    title: "School deficits in",
    record: "budget",
    schools: true,
  },
  {
    id: "school-bus",
    words: /\bschool bus(?:es)?\b|\bbus(?:es)? to school\b/,
    not: /\b(?:drivers?|jobs?|late|times?|schedules?|stops?|routes?|calendars?)\b/,
    what: "how many students ride a school bus in",
    title: "School buses in",
    record: "services",
    schools: true,
  },
  {
    id: "teacher-pay",
    words:
      /\bteachers?\b.*\b(?:underpaid|overpaid|pay|paid|salar(?:y|ies)|makes?|earns?|wages?|raises?)\b|\b(?:pay|salar(?:y|ies)|wages?|raises?) (?:of|for) (?:\w+ )?teachers?\b/,
    not: /\bper student\b/,
    what: "teacher pay in",
    record: "services",
    ask: "teacher pay",
    schools: true,
  },
  {
    id: "official-pay",
    words:
      /\b(?:mayor|manager|chief|superintendent|governor|council\w*|commissioners?|sheriff|judge|president)\b.*\b(?:pay|paid|salary|make|makes|earn|earns)\b|\b(?:pay|salary) (?:of|for) (?:the |a |our )?(?:mayor|\w+ manager|chief|superintendent|governor|sheriff)\b/,
    what: "what one official is paid in",
    title: "The pay of officials in",
    record: "budget",
  },
  {
    id: "debt-for",
    words: /\bwhat\b.*\bdebt\b.*\bfor\b|\bwhy\b.*\bdebt\b|\bdebt spending on\b/,
    what: "what the money was borrowed for in",
    title: "Reasons for borrowing in",
    record: "audits",
    near: "debt",
  },
  {
    id: "cash",
    words:
      /\bhow much money (?:does|do|did|is|has)\b.*\b(?:have|got|left|saved?)\b|\b(?:reserves?|rainy day|surplus|savings)\b/,
    not: /\bspending\b/,
    what: "how much money is saved in",
    title: "Savings and reserves in",
    record: "audits",
  },
  {
    id: "safest",
    words: /\b(?:safest|(?:most|least) (?:dangerous|safe|violent))\b/,
    what: "a ranking of safe places in",
    title: "Safe places in",
    near: "crime",
  },
  {
    id: "pfas",
    words: /\b(?:pfas|forever chemicals?)\b/,
    what: "tests for PFAS in the water of",
    near: "water",
  },
  {
    id: "air",
    words:
      /\b(?:air quality|smog|wildfire smoke|smok(?:e|y) (?:outside|in the air|today|from|so bad)|smok(?:e|y) (?:\w+ ){1,3}(?:today|outside)|air pollution|pollution|aqi)\b/,
    what: "readings of the air in",
  },
  {
    id: "president",
    words:
      /\b(?:trump|biden|harris|obama|clinton|republicans?|democrats?|red state|blue state|red or blue|electoral)\b/,
    what: "how people voted for each party in",
    record: "elections",
  },
  {
    id: "one-tax",
    words:
      /\b(?:capital gains|cigarettes?|tobacco|soda|hotel|lodging|tourist|carbon|estate|inheritance|gas|fuel|diesel|vehicle|car|excise|alcohol|liquor|cannabis|marijuana|b and o|business|payroll|corporate|corporation|wealth|luxury)\b(?: \w+)? tax(?:es)?\b/,
    not: /\breal estate\b/,
    what: "that tax by itself in",
    title: "Taxes on gas, hotels, cars and the like in",
    record: "taxes",
  },
  {
    id: "home-tax-rules",
    words:
      /\b(?:fight|appeal|dispute|protest|challenge|contest)\b.*\b(?:value|assess\w*|worth)\b|\b(?:value|worth|assess\w*)\b.*\b(?:fight|appeal|dispute|protest|challenge|contest|way more than|too high)\b|\b(?:tax|taxes|assess\w*)\b.*\b(?:exempt\w*|homestead|lower my|reduce my|dispute my|fight my|breaks?|discounts?|freeze|deferral|appeal|protest|relief|cap)\b|\b(?:exempt\w*|homestead|lower my|reduce my|dispute my|fight my|breaks?|discounts?|freeze|deferral|appeal\w*|protest|relief|cap)\b.*\b(?:tax|taxes|assess\w*)\b|\b(?:re)?assess(?:ed|ment|ments|or)?\b|\b(?:home|house)s? value\b.*\btax/,
    // "Why did my assessment go up" is about the bill, and asks.ts has it.
    not: /\btax breaks\b.*\b(?:state|spending)\b|\bassess\w*\b.*\b(?:go up|goes up|going up|went up|gone up|jump\w*|higher|doubled?|increas\w*)\b/,
    what: "the rules for taxing homes in",
    record: "taxes",
    near: "tax-bill",
  },
  {
    id: "tax-dates",
    words:
      /\b(?:when|where|how|who) (?:do|can|should) i (?:pay|send|mail|make)\b.*\btax(?:es)?\b|\btax(?:es)?\b.*\b(?:due|deadline|payment date|pay online|pay my|late fee|penalty|installments?)\b|\bwhen (?:are|is|do)\b.*\btax(?:es)?\b.*\b(?:due|out|sent|mailed)\b|\bpay(?:ing)?\b.*\btax(?:es)? (?:bill )?online\b|\b(?:can ?t (?:pay|afford)|cannot pay|behind on|help (?:with|paying)|spending)\b(?! (?:more|less)).*\bmy (?:property |home |house )?tax(?:es)?\b/,
    what: "the due dates and ways to pay property tax in",
    title: "Paying property tax in",
  },
  {
    id: "passports",
    words: /\bpassports?\b/,
    what: "the places to apply for a passport in",
    title: "Passports in",
  },
  {
    id: "housing-help",
    words:
      /\bevict\w*|\b(?:rent(?:al)?|housing) (?:assistance|help|relief|vouchers?)\b|\bhelp (?:with|paying|to pay|spending)(?: \w+)? rent\b|\brent\b.*\bhelp (?:with|paying|spending)\b|\bsection 8\b|\bpublic housing\b|\b(?:can ?t|cannot|behind on)(?: \w+){0,2} rent\b/,
    what: "help with rent and housing in",
  },
  {
    id: "lost-work",
    words:
      /\b(?:lost|losing|laid off from|fired from) my jobs?\b|\b(?:laid off|got fired)\b|\bunemployment (?:benefits?|checks?|claims?|office|insurance|card)\b|\bunemployment\b.*\b(?:pending|denied|appeal|stopped|approved|still waiting|never (?:came|paid)|my (?:claim|check|card))\b|\b(?:apply|file|sign up|filing|applying) (?:for|to get) unemployment\b/,
    what: "help for people who lost a job in",
  },
  {
    id: "benefits",
    words:
      /\b(?:food stamps|snap benefits?|ebt|welfare office|tanf|wic)\b|\b(?:apply|sign up|enroll|qualify|eligible|renew|get|need|lost my|takes?|accepts?|office)\b.*\bmedicaid\b|\bmedicaid (?:office|card|application)\b/,
    what: "help with food and health care in",
  },
  {
    id: "rent-rules",
    words: /\b(?:rent (?:control|increase|cap|limit|stabili\w*)|rent laws?|rent rules?)\b/,
    what: "the laws of",
    title: "Local laws in",
    says: (name) => `We don’t have ${name ? its(name) : "local"} laws.`,
    seek: "code of ordinances",
    record: "laws",
    near: "rent",
  },
  {
    ...lawsOf,
    words:
      /\b(?:landlords?|security deposits?|tenants?|break (?:my|a) lease|ordinances?|bylaws?|local laws?|city code|municipal code|town code|new law|curfew|leash|noise|quiet hours|legal|illegal|allow(?:s|ed)?|ban(?:s|ned|ning)?|prohibit\w*|against the law|airbnb|short term rentals?|vacation rentals?|weed|cannabis|marijuana|dispensar\w*|vap(?:e|es|ing)|smoking|chickens?|hens?|roosters?|goats?|beehives?|bees|pigs?|livestock|pit ?bulls?|exotic pets?|dangerous dogs?|barking|fire ?pits?|bonfires?|open burn\w*|burn ban|burn (?:leaves|brush|trash|yard)|burning (?:leaves|brush|trash|yard|rules?)|leaf burning|fireworks?|drones?|camp(?:ing)? (?:on|in|overnight)|sleep in (?:my|a) (?:car|van|truck)|rvs?|panhandl\w*|loiter\w*|jaywalk\w*|(?:overnight|street) parking|no parking|parking (?:rules?|ban|on the street)|open container|property lines?|setbacks?|mow (?:my|the) (?:lawn|grass)|tall grass|shovel (?:my|the) (?:sidewalk|walk)|idling)\b|\b(?:did|has|does|do|will|can) (?:the |our )?(?:\w+ ){0,3}(?:pass|ban|outlaw|legalize)\b|\bcan (?:i|we|you) (?:legally )?(?:keep|have|own|raise|parks?|burn|fly|camp|smoke in|drink in|hunt|fish|shoot|set off|ride|dump|sell|paint|build|put up|cut down)\b|\bdo (?:i|we|you) have to (?:shovel|mow|cut|trim|scoop)\b|\brules? (?:for|about|on)\b/,
    not: /\b(?:permits?|licen[cs]es?|spending|revenue|crimes?|tax(?:es)?|levy|bond|measure|proposition|referendum|budget|bill|schools?|students|votes?|voting|watch|fireworks? (?:show|display))\b/,
  },
  {
    ...lawsOf,
    words:
      /\bhow (?:tall|high|loud|late|close|many|long)\b.*\b(?:fences?|walls?|grass|weeds|hedges?|cats|dogs|pets|camper|trailer|boat|rv|music|cars|yard sales?|garage sales?|too (?:high|tall|many|loud|late|long|close))\b(?=.*\b(?:can|allowed|legal|before|too|in (?:front|my|the|one|a))\b)|\b(?:fence|yard sign|political sign|sign in my yard|shed|tree|oak|camper|trailer|tiny (?:house|home)|container (?:house|home)|food trucks?|clothesline|treehouse)\b.*\b(?:permission|allowed|can i|can the|legal|stop me|too (?:high|close|many)|live in it|main roads)\b|\b(?:can i|can we|can the|allowed to|legal to|permission to)\b.*\b(?:fence|yard sign|political sign|sign in my yard|tree|oak|camper|trailer|tiny (?:house|home)|food trucks?|clothesline|treehouse)\b|\b(?:blasting|loud) music\b|\bstomping\b|\bdrink(?:ing)? (?:beer |alcohol )?(?:in|on) (?:the )?(?:roads|sidewalks?|public)\b|\bgrass\b.*\b(?:notice|fined?|too (?:high|tall)|how (?:high|tall))\b|\bnoisy neighbou?rs?\b|\bshut up by\b|\bbann?(?:ing|ed|s)?\b.*\b(?:vapes?|vaping|smoke|smoking|plastic bags?|leaf blowers?|gas stoves?|shops?|stores?|trucks?|camping)\b|\b(?:get|got|getting) rid of\b.*\b(?:minimum parking|parking (?:minimums?|spaces|rules?)|rule|rules|zoning|single family)\b/,
    not: /\b(?:spending|budget|tax(?:es)?|revenue|crimes?|votes?|voting)\b/,
  },
  {
    id: "repairs",
    words:
      /\bdead (?:deer|animal|raccoon|skunk|possum)\b.*\broads?\b|\b(?:traffic (?:light|signal)s?|stop signs?|manholes?|sinkholes?|fallen trees?)\b|\btree (?:fell|down|is down|blocking)\b.*\broads\b|\b(?:potholes?|street ?lights?|sidewalk repair|graffiti|(?:snow ?)?plow\w*|report a|illegal dumping|missed pickup)\b/,
    what: "records of repairs, plowing and complaints in",
    title: "Repairs, plowing and complaints in",
  },
  {
    id: "permits",
    words: /\b(?:permits?|licen[cs]es?|inspect\w*|variance|building code|zon(?:ed|ing))\b/,
    not: /\bliquor revenue\b/,
    what: "permit and zoning rules in",
    title: "Permits, zoning and inspections in",
    record: "services",
    ask: "permits",
  },
  {
    id: "trash",
    words: /\b(?:trash(?! talk)|garbage|recycling|compost|yard waste|bulk pick ?up)\b/,
    what: "the days and rules for trash and recycling in",
    title: "Trash and recycling in",
  },
  {
    id: "utility-bill",
    words:
      /\b(?:water|electric\w*|utility|sewer|gas|power) (?:bills?|rates?|shut ?offs?|outages?)\b|\bpay my (?:water|utility)\b/,
    what: "utility bills and rates in",
  },
  {
    id: "moved",
    words:
      /\b(?:how many|people|who|everyone|anyone|families)\b.*\b(?:moved|moving|move|relocat\w*|migrat\w*)\b(?:.*\b(?:to|in|into|from|out|away|there|here)\b)?|\bwhere\b.*\bpeople\b.*\bmoving\b|\bnewcomers\b|\barrivals\b/,
    what: "a count of the people who moved into or out of",
    near: "people-over-time",
  },
  {
    id: "business",
    words: /\b(?:compan(?:y|ies)|business(?:es)?|corporations?|employers?)\b/,
    not: /\b(?:power|electric|water|gas|cable|internet|phone|trash|moving) compan(?:y|ies)\b|\bstate (?:paid|pays|payments?)\b|\bpayments?\b|\bcontract\w*\b|\bpaid\b/,
    what: "records about companies in",
    title: "Companies in",
  },
  {
    id: "rail",
    words: /\b(?:high ?speed rail|bullet train)\b/,
    what: "the spending on the high-speed rail of",
  },
  {
    id: "shootings",
    words: /\b(?:killings?|killed|shootings?|shot|gun (?:deaths?|violence|crimes?))\b/,
    not: /\bpolice (?:shot|killed|killings?|shootings?)\b|\bby (?:the )?police\b/,
    what: "the number of shootings in",
    near: "murder",
  },
  {
    id: "crimes-solved",
    words:
      /\b(?:crimes?|murders?|homicides?|cases)\b.*\b(?:solved?|solving|cleared|unsolved)\b|\b(?:solved?|solves|solving|cleared|unsolved)\b.*\b(?:crimes?|murders?|homicides?|cases)\b|\bclearance rates?\b/,
    what: "how many crimes are solved in",
    title: "Crimes solved in",
    record: "results",
    near: "crime",
  },
  {
    id: "one-crime",
    words: /\b(?:thefts?|stolen|stealing|car ?jack\w*|shoplift\w*|rapes?|sexual assaults?|arson|gangs?)\b/,
    not: /\b(?:cars?|vehicles?|autos?|trucks?)\b/,
    what: "that crime by itself in",
    title: "Thefts, sexual assaults and the like in",
    record: "results",
    near: "property-crime",
  },
  {
    id: "police-conduct",
    words:
      /\bpolice\b.*\b(?:misconduct|complaints?|brutality|shootings?|killings?|killed|shot|body ?cam\w*|use of force|response times?|union|contract)\b|\bresponse(?: times?)?\b|\b911\b|\b(?:misconduct|body ?cam\w*|use of force)\b/,
    what: "records of police conduct, response times and contracts in",
    title: "Police conduct, response times and contracts in",
    record: "services",
  },
  {
    id: "arrests",
    words: /\b(?:arrests?|arrested|mug ?shots?|inmates?|jail roster|warrants?)\b/,
    what: "arrest records in",
  },
  {
    id: "traffic",
    words:
      /\b(?:crash(?:es)?|car accidents?|accidents?|traffic deaths?|traffic jams?|traffic|speeding|(?:parking|speeding|traffic) (?:tickets?|fines?)|tickets? for (?:parking|speeding)|got a ticket|pay (?:my|a|the) ticket|red light cameras?|speed cameras?|cameras?)\b/,
    what: "records of traffic, crashes and tickets in",
    title: "Traffic, crashes and tickets in",
    record: "results",
  },
  {
    id: "drugs",
    words:
      /\b(?:overdos\w*|fentanyl|opioids?|heroin|meth|drugs|drug (?:deaths?|use|abuse|problems?|crisis|epidemic))\b/,
    what: "a count of drug deaths in",
    title: "Drug deaths in",
    record: "results",
  },
  {
    id: "minutes",
    words:
      /\b(?:agendas?|minutes)\b|\b(?:next|last|upcoming|when|time|where)\b.*\b(?:council|board|commission|commissioners|town|public) (?:meetings?|hearings?)\b|\b(?:council|board|commission|commissioners|public) (?:meetings?|hearings?)\b|\bmeetings?\b/,
    not: /\b(?:aa|na|alcoholics|narcotics|support group|prayer|scouts?|club)\b/,
    // Dayton has a commission, and of most places we don't know what theirs is called. So nothing here says "council".
    what: "public meetings in",
    title: "Public meetings in",
    says: () => "We don’t have its meetings yet.",
    record: "meetings",
  },
  {
    id: "decisions",
    words:
      /\b(?:council|board|commission|commissioners|aldermen|selectmen)\b.*\b(?:vot\w*|decid\w*|pass\w*|approv\w*|reject\w*)\b|\b(?:vot\w*|decid\w*|pass\w*|approv\w*)\b.*\b(?:council|board|commission|commissioners)\b|\b(?:they|county|city|council|town) (?:are |is )?voting on\b|\bvote\b.*\b(?:go|went|gone) (?:thru|through)\b/,
    not: /\bcongress\b/,
    what: "votes in public meetings in",
    title: "Votes in public meetings in",
    says: () => "We don’t have its votes yet.",
    record: "laws",
  },
  {
    id: "council",
    words:
      /\b(?:mayors?|(?:police|fire) chief|chief of police|city manager|council ?(?:members?|men|women|people|persons?)?|aldermen|alderman|selectmen|commissioners?|supervisors?|sheriff s name|who runs(?!.*\b(?:company|power|electric|water|bus|buses|library|pool|airport|hospital|jail|zoo)\b)|school board|board members?|superintendent|treasurer|clerk|assessor|elected officials?|who is in charge)\b/,
    not: /\bspending\b|\bstaff\b|\b(?:won|race|running|elections?|campaign)\b/,
    what: "the names of the people who hold office in",
    title: "People in office in",
    record: "officials",
  },
  {
    id: "governor",
    words:
      /\b(?:governor|attorney general|state senat\w*|state rep\w*|state legislat\w*|legislature|lawmakers)\b/,
    what: "the names and votes of the state’s own officials in",
    title: "The state’s own officials in",
    record: "officials",
  },
  {
    id: "bond-vote",
    words:
      /\bbonds?\b.*\b(?:vote[sd]?|voters|pass(?:ed)?|approved?|elections?|ballot|measures?|fail(?:ed)?)\b|\b(?:vote[sd]?|voters|pass(?:ed)?|approved?)\b.*\bbonds?\b/,
    not: /\b(?:council|congress|senat\w*|representatives?|next|upcoming|coming|when)\b/,
    what: "votes on bonds in",
    record: "elections",
    near: "debt",
  },
  {
    id: "results",
    words:
      /\bwho (?:won|is running|ran|lost)\b|\belection results?\b|\belections\b|\bcandidates?\b|\bon the ballot\b|\bnext election\b|\belections?\b.*\b(?:coming|upcoming|when|soon|this year)\b|\b(?:upcoming|when) (?:\w+ ){0,3}elections?\b|\bwhen is the\b.*\belection\b|\bhow did (?:\w+ ){0,4}vote\b(?!.*\b(?:mail|early|person|absentee)\b)|\b(?:levy|bond|measure|proposition|referendum)\b.*\b(?:pass\w*|fail\w*|vote\w*|results?)\b/,
    not: /\bhow many\b|\bturnout\b|\bregister\w*\b/,
    what: "election results and candidates in",
    record: "elections",
  },
  {
    id: "budget",
    words:
      /\b(?:adopted|approved|proposed|next year s|draft|this year s) budget\b|\bbudget (?:book|for next year|hearing|shortfall|deficit|gap|cuts?)\b|\b(?:shortfall|deficit)\b/,
    what: "the approved budget of",
    record: "budget",
    near: "spending",
  },
  {
    id: "audit",
    words: /\baudit\w*\b|\bfraud\b|\bembezzl\w*\b/,
    what: "audits of",
    record: "audits",
  },
  {
    id: "lawsuits",
    words: /\b(?:lawsuits?|sued|settlements?|legal costs?|court cases?)\b/,
    what: "lawsuits against",
    record: "lawsuits",
  },
  {
    id: "vendors",
    words:
      /\b(?:vendors?|contractors?|contracts?|bids?|no bid|payments? to|who (?:gets|got) paid|checkbook)\b/,
    what: "lists of payments and contracts in",
    title: "Payments and contracts in",
    record: "payments",
  },
  {
    id: "pensions",
    words: /\bpensions?\b|\bretirement (?:fund|system|benefits)\b/,
    what: "pension debts of",
    record: "audits",
  },
  {
    id: "school-closings",
    words:
      /\bschools?\b.*\b(?:clos(?:e|es|ed|ing|ings|ure|ures)|combin\w*|consolidat\w*|merg\w*|shut\w*)\b|\b(?:clos(?:e|es|ed|ing|ings|ure|ures)|combin\w*|consolidat\w*|merg\w*|shut\w*)\b.*\bschools?\b/,
    not: /\b(?:snow|weather|today|tomorrow|holidays?|monday|tuesday|wednesday|thursday|friday)\b/,
    what: "what the school board decides about closing schools in",
    title: "School closings in",
    record: "laws",
    ask: "school board votes",
    near: "students-over-time",
    schools: true,
  },
  {
    id: "one-school",
    words:
      /\b(?:elementary|middle|high|primary|junior high|academy|school)\b.*\b(?:principal|any good|ap classes|bell|get out|gets out|lets? out|start time|overcrowded|accredit\w*|rating|ratings|rated|ranking|reviews?|sports|football|report card|safe|uniforms?|dress code|for lunch|test scores|good|bad)\b|\b(?:principal|rating|ratings|report card|ap classes|accredit\w*|bell schedule) (?:at|of|for|in)\b(?=.*\b(?:elementary|middle|high|primary|school|academy)\b)|\bbest (?:elementary|middle|high|primary)\b|\b(?:best|good|better|top|worst|bad|nice|highest rated)(?: \w+){0,2} school\b|\b(?:best|top|worst|highest rated)(?: \w+){0,2} schools\b|\bwhich(?: \w+){0,2} schools?\b.*\b(?:good|best|better|top|bad)\b|\bschools? (?:ratings?|rankings?|reviews?|scores? for)\b|\b(?:my|our) (?:kids?|students|childs?|sons?|daughters?|childrens?) s? ?school\b/,
    // What is left of "Yakima school test scores" is about the whole district.
    not: /\b(?:clos\w+|combin\w+|merg\w+)\b|^ ?(?:the )?school (?:test )?scores/,
    what: "single schools in",
    says: () => "We have school districts, not single schools.",
    near: "class-size",
    schools: true,
  },
  {
    id: "school-days",
    words:
      /\b(?:school (?:calendar|holidays?|closings?|closures?|starts?|lunch menu|boundar\w*|bus)|snow day|school (?:gonna |going to )?start|first day of school|spring break|private schools?|charter schools?|bully\w*)\b/,
    what: "school calendars and rules in",
    schools: true,
  },
  {
    id: "flood-zone",
    words: /\bflood (?:zones?|maps?|plains?|risk|insurance)\b|\bfloodplains?\b/,
    what: "the flood map of",
  },
  {
    id: "weather",
    words: /\b(?:weather|temperature|rain|snow|forecast|earthquake|hurricane|wildfires?|flood\w*)\b/,
    not: /\b(?:revenue|fund|budget|economic|spending|population|enrollment|plow\w*)\b/,
    what: "weather reports for",
  },
  {
    id: "post-office",
    words:
      /\b(?:post office|mailbox|usps|my mail|mail (?:delivery|carrier|man)|mailman)\b|\bpackages?\b.*\b(?:deliver\w*|missing|lost|never came|not here|tracking)\b|\b(?:deliver\w*|missing|lost)\b.*\bpackages?\b/,
    what: "post offices in",
  },
  {
    id: "everyday",
    words:
      /\b(?:restaurants?|hotels?|things to do|events?|parade|fireworks|farmers market|stores?|gas prices?|airport|flights?|zip codes?|area code|phone number|address of|open today|hours|what time|closed today|pool hours|dog park|(?:get|find|need|want|apply for|looking for) (?:a |the |any )?(?:\w+ )?jobs?|jobs? (?:openings?|with|at|fair|applications?)|hiring|internships?|volunteer|day ?care|child ?care|babysitter|pre ?school|pre k|smoke (?:detectors?|alarms?)|(?:internet|wifi|cable|phone|power|signal) (?:is |has been |keeps going )?(?:out|down|off|slow)|bus (?:fares?|pass(?:es)?|schedules?|routes?|stops?|tickets?|times?)|how much (?:is|are) (?:the|a) (?:bus|train|subway|pool|zoo|ferry)|parking|tickets?)\b/,
    what: "that for",
  },
];
