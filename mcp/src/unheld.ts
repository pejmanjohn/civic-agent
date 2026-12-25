/* Questions that sound like something we hold and are about something else. A ballot drop box isn't a count of ballots, a
   sales tax rate isn't revenue, a minimum wage isn't average pay, and a pothole isn't road spending. Each says plainly that
   we don't have it and who does. The patterns are for the one set of words of wording.ts. */

/** "Utica’s laws", and "Texas’ laws". */
const its = (name: string) => name + (name.endsWith("s") ? "’" : "’s");

export type Unheld = {
  id: string;
  words: RegExp;
  not?: RegExp;
  /** "We don’t have ... ." */
  what: string;
  /** Who has it: the place itself, its county, its state, or one address for the whole country. */
  who: "place" | "county" | "state" | { name: string; does?: string; url: string; page?: string };
  /** The kind of record that would hold it, when somebody can add it. */
  record?: string;
  /** What is true about it everywhere, before the address. */
  say?: string;
  /** What its heading says, when the words after "We don’t have" don't stand by themselves. */
  title?: string;
  /** The whole sentence, when "We don’t have the laws of Utica" isn't how anybody says it. */
  says?: (name?: string) => string;
  /** An everyday thing with no name of its own here: "That’s one for Provo itself". */
  itself?: true;
  /** About schools, so the district is the one to ask. */
  schools?: true;
  /** What to search the web for beside the place, when its own website isn't enough. */
  seek?: string;
  /** The words of the line that asks an agent to add it, when the record's own are wider. */
  ask?: string;
  /** Something we do hold that helps with the same question. It is offered last. */
  near?: string;
};

const vote = { name: "vote.gov", does: "is the government’s own site for voters", url: "https://vote.gov" };

export const unheld: Unheld[] = [
  {
    id: "which-place",
    words:
      /\b(?:which|what) (?:\w+ )?(?:town|village|city|township|school district|county|district|ward)\b.*\b(?:am i|do i live|do we live|is my (?:house|home|address|street))\b|\b(?:am i|are we|do i live|is my (?:house|home|address|street|property))\b.*\b(?:in|inside|outside|within) (?:the )?(?:city|town|village) limits\b|\b(?:village|city|town) (?:taxes|tax)\b.*\bor\b.*\b(?:village|city|town|county)\b|\bam i in (?:the )?(?:city|town|village|county)\b/,
    what: "the borders of",
    say: "The page for addresses says which city, town, county and school district a home is in: https://civic.sh/address.",
    who: "county",
  },
  {
    id: "ballot-return",
    words:
      /\bballots?\b.*\b(?:drop|return|box|boxes|deadline|track|mail in|send)\b|\b(?:drop|return|turn in|mail)\b.*\bballots?\b|\bdrop ?box\w*\b|\bwhere (?:do|can|to)\b.*\bvote\b|\bpolling (?:place|location|station)s?\b|\bvoting (?:location|place|center)s?\b|\b(?:id|identification) to vote\b|\b(?:when|where|how do i|how can i|can i|do i|deadline|start|starts|request|apply)\b.*\b(?:early voting|absentee|vote early|vote by mail)\b|\b(?:early voting|absentee|vote by mail)\b.*\b(?:when|where|deadline|starts?|request|apply|hours|dates?|sites?|places?)\b/,
    what: "the places and dates to vote or return a ballot in",
    title: "Where and when to vote in",
    who: "county",
  },
  {
    id: "register",
    words: /\b(?:how|where) (?:do|can|to)\b.*\bregister\w*\b|\bam i registered\b|\bregister to vote\b/,
    what: "the steps for registering to vote in",
    title: "Registering to vote in",
    who: vote,
  },
  {
    id: "tax-help",
    words:
      /\b(?:tax help|help with (?:my |the )?(?:income )?taxes|tax returns?|tax refunds?|(?:do|file|filing) my taxes|w ?2|1099)\b/,
    not: /\b(?:property|home|house) tax/,
    what: "help with a tax return in",
    title: "Help with a tax return in",
    who: {
      name: "The IRS",
      does: "helps for free when a household earns little or somebody is 60 or older",
      url: "https://www.irs.gov/individuals/free-tax-return-preparation-for-qualifying-taxpayers",
      page: "Free tax return preparation",
    },
  },
  {
    id: "sales-tax",
    words: /\bsales tax\b/,
    not: /\bstate budget\b|\bvote\w*\b|\bpass(?:ed)?\b/,
    what: "the sales tax rate of",
    title: "Sales tax in",
    say: "The tax office of the state publishes it.",
    who: "state",
    record: "taxes",
  },
  {
    id: "cost-of-living",
    words:
      /\b(?:cost of living|spending living|expensive to live|afford to live|afford living|living spending|spending of living)\b/,
    what: "one number for the cost of living in",
    who: {
      name: "The Bureau of Economic Analysis",
      does: "compares prices between states and large metro areas",
      url: "https://www.bea.gov/data/prices-inflation/regional-price-parities-state-and-metro-area",
    },
    near: "rent",
  },
  {
    id: "minimum-wage",
    words: /\bminimum wage\b/,
    what: "the minimum wage of",
    title: "The minimum wage in",
    who: {
      name: "The U.S. Department of Labor",
      does: "lists it for every state",
      url: "https://www.dol.gov/agencies/whd/minimum-wage/state",
    },
  },
  {
    id: "income-tax",
    words: /\bincome tax\b/,
    not: /\bstate (?:collect\w*|budget)\b/,
    what: "the income tax rates in",
    who: "state",
    record: "taxes",
  },
  {
    id: "school-score",
    words:
      /\b(?:state|school|district|accountability) (?:ratings?|grades?|report cards?)\b|\b(?:ratings?|grades?|report cards?) (?:of|for) (?:the |our |my |its )?schools?\b|\bschools?\b.*\brated\b|\brated\b.*\bschools?\b|\bstate rates?\b.*\bschools?\b/,
    not: /\b(?:bond|credit|third|fourth|eighth|[1-8](?:st|nd|rd|th))\b/,
    what: "the state’s rating of the schools in",
    title: "The state’s rating of the schools in",
    who: "state",
    record: "results",
    schools: true,
  },
  {
    id: "school-deficit",
    words:
      /\bschools?\b.*\b(?:deficits?|shortfalls?|surplus(?:es)?|in the red)\b|\b(?:deficits?|shortfalls?|surplus(?:es)?)\b.*\bschools?\b/,
    what: "what the schools have left over or short in",
    title: "School deficits in",
    who: "place",
    record: "budget",
    schools: true,
  },
  {
    id: "school-bus",
    words: /\bschool bus(?:es)?\b|\bbus(?:es)? to school\b/,
    not: /\b(?:drivers?|jobs?|late|times?|schedules?|stops?|routes?|calendars?)\b/,
    what: "how many students ride a school bus in",
    title: "School buses in",
    who: "place",
    record: "services",
    schools: true,
  },
  {
    id: "teacher-pay",
    words:
      /\bteachers?\b.*\b(?:pay|paid|salar(?:y|ies)|makes?|earns?|wages?|raises?)\b|\b(?:pay|salar(?:y|ies)|wages?|raises?) (?:of|for) (?:\w+ )?teachers?\b/,
    not: /\bper student\b/,
    what: "teacher pay in",
    who: "place",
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
    who: "place",
    record: "budget",
  },
  {
    id: "debt-for",
    words: /\bwhat\b.*\bdebt\b.*\bfor\b|\bwhy\b.*\bdebt\b|\bdebt spending on\b/,
    what: "what the money was borrowed for in",
    title: "Reasons for borrowing in",
    who: "place",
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
    who: "place",
    record: "audits",
  },
  {
    id: "safest",
    words: /\b(?:safest|(?:most|least) (?:dangerous|safe|violent))\b/,
    what: "a ranking of safe places in",
    title: "Safe places in",
    say: "The FBI warns against one. Places count and report crime in their own way, and visitors aren’t in the count of residents.",
    who: {
      name: "The FBI",
      does: "has the counts for each police department",
      url: "https://cde.ucr.cjis.gov",
    },
    near: "crime",
  },
  {
    id: "pfas",
    words: /\b(?:pfas|forever chemicals?)\b/,
    what: "tests for PFAS in the water of",
    who: {
      name: "The EPA",
      does: "publishes them",
      url: "https://www.epa.gov/dwucmr/fifth-unregulated-contaminant-monitoring-rule",
    },
    near: "water",
  },
  {
    id: "air",
    words:
      /\b(?:air quality|smog|wildfire smoke|smok(?:e|y) (?:outside|in the air|today|from)|air pollution|pollution|aqi)\b/,
    what: "readings of the air in",
    who: { name: "AirNow", does: "is the government’s own site for it", url: "https://www.airnow.gov" },
  },
  {
    id: "president",
    words:
      /\b(?:trump|biden|harris|obama|clinton|republicans?|democrats?|red state|blue state|red or blue|electoral)\b/,
    what: "how people voted for each party in",
    who: "state",
    record: "elections",
  },
  {
    id: "one-tax",
    words:
      /\b(?:capital gains|cigarettes?|tobacco|soda|hotel|lodging|tourist|carbon|estate|inheritance|gas|fuel|diesel|vehicle|car|excise|alcohol|liquor|cannabis|marijuana|b and o|business|payroll|corporate|corporation|wealth|luxury)\b(?: \w+)? tax(?:es)?\b/,
    not: /\breal estate\b/,
    what: "that tax by itself in",
    title: "Taxes on gas, hotels, cars and the like in",
    who: "state",
    record: "taxes",
  },
  {
    id: "home-tax-rules",
    words:
      /\b(?:tax|taxes|assess\w*)\b.*\b(?:exempt\w*|homestead|lower my|reduce my|dispute my|fight my|breaks?|discounts?|freeze|deferral|appeal|protest|relief|cap)\b|\b(?:exempt\w*|homestead|lower my|reduce my|dispute my|fight my|breaks?|discounts?|freeze|deferral|appeal\w*|protest|relief|cap)\b.*\b(?:tax|taxes|assess\w*)\b|\bassess(?:ed|ment|ments|or)?\b|\b(?:home|house)s? value\b.*\btax/,
    // "Why did my assessment go up" is about the bill, and asks.ts has it.
    not: /\btax breaks\b.*\b(?:state|spending)\b|\bassess\w*\b.*\b(?:go up|goes up|going up|went up|gone up|jump\w*|higher|doubled?|increas\w*)\b/,
    what: "the rules for taxing homes in",
    say: "State law sets the rules, and in most states the county works out each bill.",
    who: "county",
    record: "taxes",
    near: "tax-bill",
  },
  {
    id: "tax-dates",
    words:
      /\b(?:when|where|how|who) (?:do|can|should) i (?:pay|send|mail|make)\b.*\btax(?:es)?\b|\btax(?:es)?\b.*\b(?:due|deadline|payment date|pay online|pay my|late fee|penalty|installments?)\b|\bwhen (?:are|is|do)\b.*\btax(?:es)?\b.*\b(?:due|out|sent|mailed)\b|\bpay(?:ing)?\b.*\btax(?:es)? (?:bill )?online\b|\b(?:can ?t (?:pay|afford)|cannot pay|behind on|help (?:with|paying)|spending)\b(?! (?:more|less)).*\bmy (?:property |home |house )?tax(?:es)?\b/,
    what: "the due dates and ways to pay property tax in",
    title: "Paying property tax in",
    who: "county",
  },
  {
    id: "wildlife",
    words: /\b(?:hunting|fishing|deer|duck|trapping) (?:licen[cs]es?|tags?|seasons?|permits?)\b/,
    what: "hunting and fishing licenses in",
    who: "state",
  },
  {
    id: "licenses",
    words:
      /\b(?:dmv|driver s? ?licen[cs]e|car registration|license plates?|vehicle registration|state id|real id)\b/,
    what: "driver’s licenses and car registration in",
    who: "state",
  },
  {
    id: "passports",
    words: /\bpassports?\b/,
    what: "the places to apply for a passport in",
    title: "Passports in",
    who: {
      name: "USA.gov",
      does: "says where to apply",
      url: "https://www.usa.gov/passport",
    },
  },
  {
    id: "vital-records",
    words: /\b(?:birth|death) certificates?\b|\bmarriage licen[cs]es?\b|\bget married\b/,
    what: "birth, death and marriage papers from",
    title: "Birth, death and marriage papers in",
    who: "county",
  },
  {
    id: "housing-help",
    words:
      /\bevict\w*|\b(?:rent(?:al)?|housing) (?:assistance|help|relief|vouchers?)\b|\bhelp (?:with|paying|to pay|spending)(?: \w+)? rent\b|\bsection 8\b|\bpublic housing\b|\b(?:can ?t|cannot|behind on)(?: \w+){0,2} rent\b/,
    what: "help with rent and housing in",
    who: {
      name: "USA.gov",
      does: "says who helps in every state",
      url: "https://www.usa.gov/housing-help",
      page: "Housing help",
    },
  },
  {
    id: "lost-work",
    words:
      /\b(?:lost|losing|laid off from|fired from) my jobs?\b|\b(?:laid off|got fired)\b|\bunemployment (?:benefits?|checks?|claims?|office|insurance)\b|\b(?:apply|file|sign up|filing|applying) (?:for|to get) unemployment\b/,
    what: "help for people who lost a job in",
    who: {
      name: "USA.gov",
      does: "finds the office in every state",
      url: "https://www.usa.gov/unemployment-benefits",
      page: "Unemployment benefits",
    },
  },
  {
    id: "benefits",
    words:
      /\b(?:food stamps|snap benefits?|ebt|welfare office|tanf|wic)\b|\b(?:apply|sign up|enroll|qualify|eligible|renew|get|need|lost my|takes?|accepts?|office)\b.*\bmedicaid\b|\bmedicaid (?:office|card|application)\b/,
    what: "help with food and health care in",
    who: {
      name: "USA.gov",
      does: "finds the office in every state",
      url: "https://www.usa.gov/benefits",
      page: "Government benefits",
    },
  },
  {
    id: "rent-rules",
    words: /\b(?:rent (?:control|increase|cap|limit|stabili\w*)|rent laws?|rent rules?)\b/,
    what: "the laws of",
    title: "Local laws in",
    says: (name) => `We don’t have ${name ? its(name) : "local"} laws.`,
    seek: "code of ordinances",
    who: "place",
    record: "laws",
    near: "rent",
  },
  {
    id: "laws",
    words:
      /\b(?:landlords?|security deposits?|tenants?|break (?:my|a) lease|ordinances?|bylaws?|local laws?|city code|municipal code|town code|new law|curfew|leash|noise|quiet hours|legal|illegal|allow(?:s|ed)?|ban(?:s|ned|ning)?|prohibit\w*|against the law|airbnb|short term rentals?|vacation rentals?|weed|cannabis|marijuana|dispensar\w*|vap(?:e|es|ing)|smoking|chickens?|hens?|roosters?|goats?|beehives?|bees|pigs?|livestock|pit ?bulls?|exotic pets?|dangerous dogs?|barking|fire ?pits?|bonfires?|open burn\w*|burn ban|burn (?:leaves|brush|trash|yard)|burning (?:leaves|brush|trash|yard|rules?)|leaf burning|fireworks?|drones?|camp(?:ing)? (?:on|in|overnight)|sleep in (?:my|a) (?:car|van|truck)|rvs?|panhandl\w*|loiter\w*|jaywalk\w*|(?:overnight|street) parking|no parking|parking (?:rules?|ban|on the street)|open container|property lines?|setbacks?|mow (?:my|the) (?:lawn|grass)|tall grass|shovel (?:my|the) (?:sidewalk|walk)|idling)\b|\b(?:did|has|does|do|will|can) (?:the |our )?(?:\w+ ){0,3}(?:pass|ban|outlaw|legalize)\b|\bcan (?:i|we|you) (?:legally )?(?:keep|have|own|raise|parks?|burn|fly|camp|smoke in|drink in|hunt|fish|shoot|set off|ride|dump|sell|paint|build|put up|cut down)\b|\bdo (?:i|we|you) have to (?:shovel|mow|cut|trim|scoop)\b|\brules? (?:for|about|on)\b/,
    not: /\b(?:permits?|licen[cs]es?|spending|revenue|crimes?|tax(?:es)?|levy|bond|measure|proposition|referendum|budget|bill|schools?|students|votes?|voting|watch|fireworks? (?:show|display))\b/,
    what: "the laws of",
    title: "Local laws in",
    says: (name) => `We don’t have ${name ? its(name) : "local"} laws.`,
    seek: "code of ordinances",
    who: "place",
    record: "laws",
  },
  {
    id: "repairs",
    words:
      /\b(?:potholes?|street ?lights?|sidewalk repair|graffiti|(?:snow ?)?plow\w*|report a|illegal dumping|missed pickup)\b/,
    what: "records of repairs, plowing and complaints in",
    title: "Repairs, plowing and complaints in",
    who: "place",
  },
  {
    id: "permits",
    words: /\b(?:permits?|licen[cs]es?|inspect\w*|variance|building code|zon(?:ed|ing))\b/,
    not: /\bliquor revenue\b/,
    what: "permit and zoning rules in",
    title: "Permits, zoning and inspections in",
    who: "place",
    record: "services",
    ask: "permits",
  },
  {
    id: "trash",
    words: /\b(?:trash|garbage|recycling|compost|yard waste|bulk pick ?up)\b/,
    what: "the days and rules for trash and recycling in",
    title: "Trash and recycling in",
    who: "place",
  },
  {
    id: "utility-bill",
    words:
      /\b(?:water|electric\w*|utility|sewer|gas|power) (?:bills?|rates?|shut ?offs?|outages?)\b|\bpay my (?:water|utility)\b/,
    what: "utility bills and rates in",
    who: "place",
  },
  {
    id: "moved",
    words:
      /\b(?:how many|people|who|everyone|anyone|families)\b.*\b(?:moved|moving|move|relocat\w*|migrat\w*)\b(?:.*\b(?:to|in|into|from|out|away|there|here)\b)?|\bwhere\b.*\bpeople\b.*\bmoving\b|\bnewcomers\b|\barrivals\b/,
    what: "a count of the people who moved into or out of",
    who: {
      name: "The Census Bureau",
      does: "counts moves between counties and states",
      url: "https://www.census.gov/topics/population/migration.html",
    },
    near: "people-over-time",
  },
  {
    id: "business",
    words: /\b(?:compan(?:y|ies)|business(?:es)?|corporations?|employers?)\b/,
    not: /\b(?:power|electric|water|gas|cable|internet|phone|trash|moving) compan(?:y|ies)\b|\bstate (?:paid|pays|payments?)\b|\bpayments?\b|\bcontract\w*\b|\bpaid\b/,
    what: "records about companies in",
    title: "Companies in",
    who: "state",
  },
  {
    id: "rail",
    words: /\b(?:high ?speed rail|bullet train)\b/,
    what: "the spending on the high-speed rail of",
    who: "state",
  },
  {
    id: "shootings",
    words: /\b(?:killings?|killed|shootings?|shot|gun (?:deaths?|violence|crimes?))\b/,
    not: /\bpolice (?:shot|killed|killings?|shootings?)\b|\bby (?:the )?police\b/,
    what: "the number of shootings in",
    who: "place",
    near: "murder",
  },
  {
    id: "crimes-solved",
    words:
      /\b(?:crimes?|murders?|homicides?|cases)\b.*\b(?:solved?|solving|cleared|unsolved)\b|\b(?:solved?|solves|solving|cleared|unsolved)\b.*\b(?:crimes?|murders?|homicides?|cases)\b|\bclearance rates?\b/,
    what: "how many crimes are solved in",
    title: "Crimes solved in",
    who: "place",
    record: "results",
    near: "crime",
  },
  {
    id: "one-crime",
    words: /\b(?:thefts?|stolen|stealing|car ?jack\w*|shoplift\w*|rapes?|sexual assaults?|arson|gangs?)\b/,
    not: /\b(?:cars?|vehicles?|autos?|trucks?)\b/,
    what: "that crime by itself in",
    title: "Thefts, sexual assaults and the like in",
    who: "place",
    record: "results",
    near: "property-crime",
  },
  {
    id: "police-conduct",
    words:
      /\bpolice\b.*\b(?:misconduct|complaints?|brutality|shootings?|killings?|killed|shot|body ?cam\w*|use of force|response times?|union|contract)\b|\bresponse(?: times?)?\b|\b911\b|\b(?:misconduct|body ?cam\w*|use of force)\b/,
    what: "records of police conduct, response times and contracts in",
    title: "Police conduct, response times and contracts in",
    who: "place",
    record: "services",
  },
  {
    id: "arrests",
    words: /\b(?:arrests?|arrested|mug ?shots?|inmates?|jail roster|warrants?)\b/,
    what: "arrest records in",
    who: "county",
  },
  {
    id: "traffic",
    words:
      /\b(?:crash(?:es)?|car accidents?|accidents?|traffic deaths?|traffic jams?|traffic|speeding|(?:parking|speeding|traffic) (?:tickets?|fines?)|tickets? for (?:parking|speeding)|got a ticket|pay (?:my|a|the) ticket|red light cameras?|speed cameras?|cameras?)\b/,
    what: "records of traffic, crashes and tickets in",
    title: "Traffic, crashes and tickets in",
    who: "place",
    record: "results",
  },
  {
    id: "drugs",
    words:
      /\b(?:overdos\w*|fentanyl|opioids?|heroin|meth|drugs|drug (?:deaths?|use|abuse|problems?|crisis|epidemic))\b/,
    what: "a count of drug deaths in",
    title: "Drug deaths in",
    who: {
      name: "The CDC",
      does: "keeps counts by county",
      url: "https://www.cdc.gov/nchs/nvss/vsrr/prov-county-drug-overdose.htm",
    },
    record: "results",
  },
  {
    id: "minutes",
    words:
      /\b(?:agendas?|minutes)\b|\b(?:next|last|upcoming|when|time|where)\b.*\b(?:council|board|commission|commissioners|town|public) (?:meetings?|hearings?)\b|\b(?:council|board|commission|commissioners|public) (?:meetings?|hearings?)\b|\bmeetings?\b/,
    not: /\b(?:aa|na|alcoholics|narcotics|support group|prayer|scouts?|club)\b/,
    what: "council and board meetings in",
    who: "place",
    record: "meetings",
  },
  {
    id: "decisions",
    words:
      /\b(?:council|board|commission|commissioners|aldermen|selectmen)\b.*\b(?:vot\w*|decid\w*|pass\w*|approv\w*|reject\w*)\b|\b(?:vot\w*|decid\w*|pass\w*|approv\w*)\b.*\b(?:council|board|commission|commissioners)\b/,
    what: "council votes in",
    who: "place",
    record: "laws",
  },
  {
    id: "council",
    words:
      /\b(?:mayors?|(?:police|fire) chief|chief of police|city manager|council ?(?:members?|men|women|people|persons?)?|aldermen|alderman|selectmen|commissioners?|supervisors?|sheriff s name|who runs(?!.*\b(?:company|power|electric|water|bus|buses|library|pool|airport|hospital|jail|zoo)\b)|school board|board members?|superintendent|treasurer|clerk|assessor|elected officials?|who is in charge)\b/,
    not: /\bspending\b|\bstaff\b|\b(?:won|race|running|elections?|campaign)\b/,
    what: "the names of the people who hold office in",
    title: "People in office in",
    who: "place",
    record: "officials",
  },
  {
    id: "governor",
    words:
      /\b(?:governor|attorney general|state senat\w*|state rep\w*|state legislat\w*|legislature|lawmakers)\b/,
    what: "the names and votes of the state’s own officials in",
    title: "The state’s own officials in",
    who: "state",
    record: "officials",
  },
  {
    id: "bond-vote",
    words:
      /\bbonds?\b.*\b(?:vote[sd]?|voters|pass(?:ed)?|approved?|elections?|ballot|measures?|fail(?:ed)?)\b|\b(?:vote[sd]?|voters|pass(?:ed)?|approved?)\b.*\bbonds?\b/,
    not: /\b(?:council|congress|senat\w*|representatives?|next|upcoming|coming|when)\b/,
    what: "votes on bonds in",
    who: "county",
    record: "elections",
    near: "debt",
  },
  {
    id: "results",
    words:
      /\bwho (?:won|is running|ran|lost)\b|\belection results?\b|\belections\b|\bcandidates?\b|\bon the ballot\b|\bnext election\b|\belections?\b.*\b(?:coming|upcoming|when|soon|this year)\b|\b(?:upcoming|when) (?:\w+ ){0,3}elections?\b|\bwhen is the\b.*\belection\b|\bhow did (?:\w+ ){0,4}vote\b(?!.*\b(?:mail|early|person|absentee)\b)|\b(?:levy|bond|measure|proposition|referendum)\b.*\b(?:pass\w*|fail\w*|vote\w*|results?)\b/,
    not: /\bhow many\b|\bturnout\b|\bregister\w*\b/,
    what: "election results and candidates in",
    who: "county",
    record: "elections",
  },
  {
    id: "budget",
    words:
      /\b(?:adopted|approved|proposed|next year s|draft|this year s) budget\b|\bbudget (?:book|for next year|hearing|shortfall|deficit|gap|cuts?)\b|\b(?:shortfall|deficit)\b/,
    what: "the approved budget of",
    who: "place",
    record: "budget",
    near: "spending",
  },
  {
    id: "audit",
    words: /\baudit\w*\b|\bfraud\b|\bembezzl\w*\b/,
    what: "audits of",
    who: "place",
    record: "audits",
  },
  {
    id: "lawsuits",
    words: /\b(?:lawsuits?|sued|settlements?|legal costs?|court cases?)\b/,
    what: "lawsuits against",
    who: "place",
    record: "lawsuits",
  },
  {
    id: "vendors",
    words:
      /\b(?:vendors?|contractors?|contracts?|bids?|no bid|payments? to|who (?:gets|got) paid|checkbook)\b/,
    what: "lists of payments and contracts in",
    title: "Payments and contracts in",
    who: "place",
    record: "payments",
  },
  {
    id: "pensions",
    words: /\bpensions?\b|\bretirement (?:fund|system|benefits)\b/,
    what: "pension debts of",
    who: "place",
    record: "audits",
  },
  {
    id: "school-closings",
    words:
      /\bschools?\b.*\b(?:clos(?:e|es|ed|ing|ings|ure|ures)|combin\w*|consolidat\w*|merg\w*|shut\w*)\b|\b(?:clos(?:e|es|ed|ing|ings|ure|ures)|combin\w*|consolidat\w*|merg\w*|shut\w*)\b.*\bschools?\b/,
    not: /\b(?:snow|weather|today|tomorrow|holidays?|monday|tuesday|wednesday|thursday|friday)\b/,
    what: "what the school board decides about closing schools in",
    title: "School closings in",
    who: "place",
    record: "laws",
    ask: "school board votes",
    near: "students-over-time",
    schools: true,
  },
  {
    id: "one-school",
    words:
      /\b(?:best|good|better|top|worst|bad|nice|highest rated)(?: \w+){0,2} school\b|\b(?:best|top|worst|highest rated)(?: \w+){0,2} schools\b|\bwhich(?: \w+){0,2} schools?\b.*\b(?:good|best|better|top|bad)\b|\bschools? (?:ratings?|rankings?|reviews?|scores? for)\b|\b(?:my|our) (?:kids?|childs?|sons?|daughters?|childrens?) s? ?school\b/,
    not: /\b(?:clos\w+|combin\w+|merg\w+)\b/,
    what: "single schools in",
    says: () => "We have school districts, not single schools.",
    who: {
      name: "The U.S. Department of Education",
      does: "has a page for each public school",
      url: "https://nces.ed.gov/ccd/schoolsearch/",
      page: "Look up any public school",
    },
    near: "class-size",
    schools: true,
  },
  {
    id: "school-days",
    words:
      /\b(?:school (?:calendar|holidays?|closings?|closures?|starts?|lunch menu|boundar\w*|bus)|snow day|first day of school|spring break|private schools?|charter schools?|bully\w*)\b/,
    what: "school calendars and rules in",
    who: "place",
    schools: true,
  },
  {
    id: "flood-zone",
    words: /\bflood (?:zones?|maps?|plains?|risk|insurance)\b|\bfloodplains?\b/,
    what: "the flood map of",
    who: {
      name: "FEMA",
      does: "has a flood map for each address",
      url: "https://msc.fema.gov/portal/home",
      page: "Flood Map Service Center",
    },
  },
  {
    id: "weather",
    words: /\b(?:weather|temperature|rain|snow|forecast|earthquake|hurricane|wildfires?|flood\w*)\b/,
    not: /\b(?:revenue|fund|budget|economic|spending|population|enrollment|plow\w*)\b/,
    what: "weather reports for",
    who: { name: "The National Weather Service", does: "has the forecast", url: "https://www.weather.gov" },
  },
  {
    id: "post-office",
    words: /\b(?:post office|mailbox|usps|my mail|mail (?:delivery|carrier))\b/,
    what: "post offices in",
    who: {
      name: "The Postal Service",
      does: "finds one near you",
      url: "https://tools.usps.com/find-location.htm",
    },
  },
  {
    id: "everyday",
    words:
      /\b(?:restaurants?|hotels?|things to do|events?|parade|fireworks|farmers market|stores?|gas prices?|airport|flights?|zip codes?|area code|phone number|address of|open today|hours|what time|closed today|pool hours|dog park|(?:get|find|need|want|apply for|looking for) (?:a |the |any )?(?:\w+ )?jobs?|jobs? (?:openings?|with|at|fair|applications?)|hiring|internships?|volunteer|day ?care|child ?care|babysitter|pre ?school|pre k|smoke (?:detectors?|alarms?)|(?:internet|wifi|cable|phone|power|signal) (?:is |has been |keeps going )?(?:out|down|off|slow)|bus (?:fares?|pass(?:es)?|schedules?|routes?|stops?|tickets?|times?)|how much (?:is|are) (?:the|a) (?:bus|train|subway|pool|zoo|ferry)|parking|tickets?)\b/,
    what: "that for",
    itself: true,
    who: "place",
  },
];
