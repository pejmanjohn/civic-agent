/* Questions that sound like something we hold and are about something else. A ballot drop box isn't a count of ballots, a
   sales tax rate isn't revenue, a minimum wage isn't average pay, and a pothole isn't road spending. Each says plainly that
   we don't have it and who does. The patterns are for the one set of words of wording.ts. */

export type Unheld = {
  id: string;
  words: RegExp;
  not?: RegExp;
  /** "We don’t have ... ." */
  what: string;
  /** Who has it: the place itself, its county, its state, or one address for the whole country. */
  who: "place" | "county" | "state" | { name: string; does?: string; url: string };
  /** The kind of record that would hold it, when somebody can add it. */
  record?: string;
  /** What is true about it everywhere, before the address. */
  say?: string;
  /** What its heading says, when the words after "We don’t have" don't stand by themselves. */
  title?: string;
  /** About schools, so the district is the one to ask. */
  schools?: true;
  /** The words of the line that asks an agent to add it, when the record's own are wider. */
  ask?: string;
  /** Something we do hold that helps with the same question. It is offered last. */
  near?: string;
};

const vote = { name: "vote.gov", does: "is the government’s own site for voters", url: "https://vote.gov" };

export const unheld: Unheld[] = [
  {
    id: "ballot-return",
    words:
      /\bballots?\b.*\b(?:drop|return|box|boxes|deadline|track|mail in|send)\b|\b(?:drop|return|turn in|mail)\b.*\bballots?\b|\bdrop ?box\w*\b|\bwhere (?:do|can|to)\b.*\bvote\b|\bpolling (?:place|location|station)s?\b|\bvoting (?:location|place|center)s?\b/,
    what: "the places and dates to vote or return a ballot in",
    who: "county",
    near: "voted",
  },
  {
    id: "register",
    words: /\b(?:how|where) (?:do|can|to)\b.*\bregister\w*\b|\bam i registered\b|\bregister to vote\b/,
    what: "the steps for registering to vote in",
    who: vote,
    near: "registered",
  },
  {
    id: "sales-tax",
    words: /\bsales tax\b/,
    not: /\bstate budget\b|\bvote\w*\b|\bpass(?:ed)?\b/,
    what: "the sales tax rate of",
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
    who: {
      name: "The U.S. Department of Labor",
      does: "lists it for every state",
      url: "https://www.dol.gov/agencies/whd/minimum-wage/state",
    },
    near: "weekly-pay",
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
    id: "teacher-pay",
    words:
      /\bteachers?\b.*\b(?:pay|paid|salar(?:y|ies)|makes?|earns?|wages?|raises?)\b|\b(?:pay|salar(?:y|ies)|wages?|raises?) (?:of|for) (?:\w+ )?teachers?\b/,
    not: /\bper student\b/,
    what: "teacher pay in",
    who: "place",
    record: "services",
    ask: "teacher pay",
    near: "per-student",
    schools: true,
  },
  {
    id: "official-pay",
    words:
      /\b(?:mayor|manager|chief|superintendent|governor|council\w*|commissioners?|sheriff|judge|president)\b.*\b(?:pay|paid|salary|make|makes|earn|earns)\b|\b(?:pay|salary) (?:of|for) (?:the |a |our )?(?:mayor|\w+ manager|chief|superintendent|governor|sheriff)\b/,
    what: "what one official is paid in",
    who: "place",
    record: "budget",
    near: "pay",
  },
  {
    id: "debt-for",
    words: /\bwhat\b.*\bdebt\b.*\bfor\b|\bwhy\b.*\bdebt\b|\bdebt spending on\b/,
    what: "what the money was borrowed for in",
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
    who: "place",
    record: "audits",
    near: "spending",
  },
  {
    id: "safest",
    words: /\b(?:safest|(?:most|least) (?:dangerous|safe|violent))\b/,
    what: "a ranking of safe places in",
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
    words: /\b(?:air quality|smog|smoke|pollution|aqi)\b/,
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
    near: "voted",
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
      /\b(?:tax|taxes|assess\w*)\b.*\b(?:exempt\w*|homestead|breaks?|discounts?|freeze|deferral|appeal|protest|relief|cap)\b|\b(?:exempt\w*|homestead|breaks?|discounts?|freeze|deferral|appeal\w*|protest|relief|cap)\b.*\b(?:tax|taxes|assess\w*)\b|\bassess(?:ed|ment|ments|or)?\b|\b(?:home|house)s? value\b.*\btax/,
    not: /\btax breaks\b.*\b(?:state|spending)\b/,
    what: "the rules for taxing homes in",
    say: "State law sets the rules, and in most states the county works out each bill.",
    who: "county",
    record: "taxes",
    near: "tax-bill",
  },
  {
    id: "tax-dates",
    words:
      /\btax(?:es)?\b.*\b(?:due|deadline|payment date|pay online|pay my|late fee|penalty|installments?)\b|\bwhen (?:are|is|do)\b.*\btax(?:es)?\b.*\b(?:due|out|sent|mailed)\b|\bpay(?:ing)?\b.*\btax(?:es)? (?:bill )?online\b/,
    what: "the due dates and ways to pay property tax in",
    who: "county",
    near: "tax-bill",
  },
  {
    id: "repairs",
    words:
      /\b(?:potholes?|street ?lights?|sidewalk repair|graffiti|(?:snow ?)?plow\w*|report a|illegal dumping|missed pickup)\b/,
    what: "records of repairs, plowing and complaints in",
    who: "place",
    near: "roads",
  },
  {
    id: "permits",
    words: /\b(?:permits?|licen[cs]es?|inspections?|variance|building code|zon(?:ed|ing))\b/,
    not: /\bliquor revenue\b/,
    what: "records of permits and zoning in",
    who: "place",
    record: "laws",
  },
  {
    id: "trash",
    words: /\b(?:trash|garbage|recycling|compost|yard waste|bulk pick ?up)\b/,
    what: "the days for trash pickup in",
    who: "place",
  },
  {
    id: "utility-bill",
    words:
      /\b(?:water|electric\w*|utility|sewer|gas|power) (?:bills?|rates?|shut ?offs?|outages?)\b|\bpay my (?:water|utility)\b/,
    what: "utility bills and rates in",
    who: "place",
    near: "water",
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
    not: /\bstate (?:paid|pays|payments?)\b|\bpayments?\b|\bcontract\w*\b|\bpaid\b/,
    what: "records about companies in",
    who: "state",
  },
  {
    id: "rail",
    words: /\b(?:high ?speed rail|bullet train)\b/,
    what: "the spending on the high-speed rail of",
    who: "state",
  },
  {
    id: "murder",
    words: /\b(?:killings?|killed|shootings?|shot|gun (?:deaths?|violence|crimes?))\b/,
    not: /\bpolice (?:shot|killed|killings?|shootings?)\b|\bby (?:the )?police\b/,
    what: "the number of shootings in",
    who: "place",
    near: "murder",
  },
  {
    id: "theft",
    words:
      /\b(?:thefts?|stolen|stealing|car ?jack\w*|shoplift\w*|rapes?|sexual assaults?|arson|gangs?)\b/,
    not: /\b(?:cars?|vehicles?|autos?|trucks?)\b/,
    what: "that crime by itself in",
    title: "Thefts, sexual assaults and the like, each by itself, in",
    who: "place",
    record: "results",
    near: "property-crime",
  },
  {
    id: "police-conduct",
    words:
      /\bpolice\b.*\b(?:misconduct|complaints?|brutality|shootings?|killings?|killed|shot|body ?cam\w*|use of force|response times?|union|contract)\b|\bresponse(?: times?)?\b|\b911\b|\b(?:misconduct|body ?cam\w*|use of force)\b/,
    what: "records of police conduct, response times and contracts in",
    who: "place",
    record: "services",
    near: "police",
  },
  {
    id: "arrests",
    words: /\b(?:arrests?|arrested|mug ?shots?|inmates?|jail roster|warrants?)\b/,
    what: "arrest records in",
    who: "county",
    near: "crime",
  },
  {
    id: "traffic",
    words:
      /\b(?:crash(?:es)?|car accidents?|accidents?|traffic deaths?|traffic jams?|traffic|speeding|tickets?|red light cameras?|speed cameras?|cameras?|parking)\b|\bcan (?:i|we|you) parks?\b/,
    what: "records of traffic, crashes and tickets in",
    who: "place",
    record: "results",
  },
  {
    id: "drugs",
    words: /\b(?:overdos\w*|fentanyl|opioids?|drugs?)\b/,
    what: "a count of drug deaths in",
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
    what: "council and board meetings in",
    who: "place",
    record: "meetings",
  },
  {
    id: "decisions",
    words:
      /\b(?:council|board|commission|commissioners|aldermen|selectmen)\b.*\b(?:vot\w*|decid\w*|pass\w*|approv\w*|reject\w*)\b|\b(?:vot\w*|decid\w*|pass\w*|approv\w*)\b.*\b(?:council|board|commission|commissioners)\b|\b(?:ordinances?|bylaws?|local laws?|city code|new law)\b|\b(?:legal|illegal|allowed|banned?)\b/,
    what: "council votes and local laws in",
    who: "place",
    record: "laws",
  },
  {
    id: "council",
    words:
      /\b(?:mayors?|(?:police|fire) chief|chief of police|city manager|council ?(?:members?|men|women|people|persons?)?|aldermen|alderman|selectmen|commissioners?|supervisors?|sheriff s name|who runs|school board|board members?|superintendent|treasurer|clerk|assessor|elected officials?|who is in charge)\b/,
    not: /\bspending\b|\bstaff\b|\b(?:won|race|running|elections?|campaign)\b/,
    what: "the names of the people who hold office in",
    who: "place",
    record: "officials",
  },
  {
    id: "governor",
    words:
      /\b(?:governor|attorney general|state senat\w*|state rep\w*|state legislat\w*|legislature|lawmakers)\b/,
    what: "the names and votes of the state’s own officials in",
    who: "state",
    record: "officials",
  },
  {
    id: "results",
    words:
      /\bwho (?:won|is running|ran|lost)\b|\belection results?\b|\belections\b|\bcandidates?\b|\bon the ballot\b|\bnext election\b|\belections?\b.*\b(?:coming|upcoming|when|soon|this year)\b|\b(?:upcoming|when) (?:\w+ ){0,3}elections?\b|\bwhen is the\b.*\belection\b|\bhow did (?:\w+ ){0,4}vote\b(?!.*\b(?:mail|early|person|absentee)\b)|\b(?:levy|bond|measure|proposition|referendum)\b.*\b(?:pass\w*|fail\w*|vote\w*|results?)\b/,
    not: /\bhow many\b|\bturnout\b|\bregister\w*\b/,
    what: "election results and candidates in",
    who: "county",
    record: "elections",
    near: "voted",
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
    who: "place",
    record: "payments",
  },
  {
    id: "pensions",
    words: /\bpensions?\b|\bretirement (?:fund|system|benefits)\b/,
    what: "pension debts of",
    who: "place",
    record: "audits",
    near: "debt",
  },
  {
    id: "school-closings",
    words:
      /\bschools?\b.*\b(?:clos(?:e|es|ed|ing|ings|ure|ures)|combin\w*|consolidat\w*|merg\w*|shut\w*)\b|\b(?:clos(?:e|es|ed|ing|ings|ure|ures)|combin\w*|consolidat\w*|merg\w*|shut\w*)\b.*\bschools?\b/,
    not: /\b(?:snow|weather|today|tomorrow|holidays?|monday|tuesday|wednesday|thursday|friday)\b/,
    what: "what the school board decides about closing schools in",
    who: "place",
    record: "laws",
    ask: "school board votes",
    near: "students-over-time",
    schools: true,
  },
  {
    id: "school-days",
    words:
      /\b(?:school (?:calendar|holidays?|closings?|closures?|start|lunch menu|boundar\w*|bus)|snow day|first day of school|spring break|best schools?|school ratings?|private schools?|charter schools?|bully\w*)\b/,
    what: "school calendars, ratings and rules in",
    who: "place",
    schools: true,
    near: "students",
  },
  {
    id: "weather",
    words: /\b(?:weather|temperature|rain|snow|forecast|earthquake|hurricane|wildfires?|flood\w*)\b/,
    not: /\b(?:revenue|fund|budget|economic|spending|population|enrollment|plow\w*)\b/,
    what: "weather reports for",
    who: { name: "The National Weather Service", does: "has the forecast", url: "https://www.weather.gov" },
  },
  {
    id: "everyday",
    words:
      /\b(?:restaurants?|hotels?|things to do|events?|parade|fireworks|farmers market|stores?|gas prices?|airport|flights?|zip codes?|area code|phone number|address of|open today|hours|what time|closed today|dmv|driver s license|passport|birth certificate|marriage license|pool hours|dog park|jobs openings?|hiring|now hiring|internships?|volunteer)\b/,
    what: "opening hours, jobs, events and phone numbers in",
    who: "place",
  },
];
