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
  who: "place" | "county" | "state" | { name: string; url: string };
  /** The kind of record that would hold it, when somebody can add it. */
  record?: string;
  /** What is true about it everywhere, before the address. */
  say?: string;
  /** Something we do hold that helps with the same question. It is offered last. */
  near?: string;
};

const vote = { name: "vote.gov, the government’s own site for voters", url: "https://vote.gov" };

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
    what: "voter registration for",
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
      name: "The Bureau of Economic Analysis compares prices between states and large metro areas",
      url: "https://www.bea.gov/data/prices-inflation/regional-price-parities-state-and-metro-area",
    },
    near: "rent",
  },
  {
    id: "minimum-wage",
    words: /\bminimum wage\b/,
    what: "the minimum wage of",
    who: {
      name: "The U.S. Department of Labor lists it for every state",
      url: "https://www.dol.gov/agencies/whd/minimum-wage/state",
    },
    near: "weekly-pay",
  },
  {
    id: "income-tax",
    words: /\bincome tax\b/,
    not: /\bstate (?:collect\w*|budget)\b/,
    what: "income tax rates for",
    who: "state",
    record: "taxes",
  },
  {
    id: "one-tax",
    words:
      /\b(?:capital gains|cigarettes?|tobacco|soda|hotel|lodging|tourist|carbon|estate|inheritance|gas|fuel|diesel|vehicle|car|excise|alcohol|liquor|cannabis|marijuana|b and o|business|payroll|corporate|corporation|wealth|luxury)\b(?: \w+)? tax(?:es)?\b/,
    not: /\breal estate\b/,
    what: "that tax by itself for",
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
      /\b(?:potholes?|street ?lights?|sidewalk repair|graffiti|snow ?plow\w*|plowed|report a|illegal dumping|missed pickup)\b/,
    what: "repairs and complaints for",
    who: "place",
    near: "roads",
  },
  {
    id: "permits",
    words: /\b(?:permits?|licen[cs]es?|inspections?|variance|building code|zon(?:ed|ing))\b/,
    not: /\bliquor revenue\b/,
    what: "permits and zoning for",
    who: "place",
    record: "laws",
  },
  {
    id: "trash",
    words: /\b(?:trash|garbage|recycling|compost|yard waste|bulk pick ?up)\b/,
    what: "trash pickup for",
    who: "place",
  },
  {
    id: "utility-bill",
    words:
      /\b(?:water|electric\w*|utility|sewer|gas|power) (?:bills?|rates?|shut ?offs?|outages?)\b|\bpay my (?:water|utility)\b/,
    what: "utility bills and rates for",
    who: "place",
    near: "water",
  },
  {
    id: "moved",
    words:
      /\b(?:how many|people|who|everyone|anyone|families)\b.*\b(?:moved|moving|move|relocat\w*|migrat\w*)\b(?:.*\b(?:to|in|into|from|out|away|there|here)\b)?|\bwhere\b.*\bpeople\b.*\bmoving\b|\bnewcomers\b|\barrivals\b/,
    what: "a count of the people who moved into or out of",
    who: {
      name: "The Census Bureau counts moves between counties and states",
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
    words: /\b(?:murders?|homicides?|killings?|killed|shootings?|shot)\b/,
    not: /\bpolice (?:shot|killed|shooting|shootings)\b/,
    what: "a count of murders by itself for",
    who: "place",
    near: "crime",
  },
  {
    id: "theft",
    words:
      /\b(?:thefts?|burglar\w*|break ?ins?|stolen|stealing|robb\w+|car ?jack\w*|shoplift\w*|rapes?|sexual assaults?|arson|gangs?)\b/,
    what: "a count of that crime by itself for",
    who: "place",
    record: "results",
    near: "property-crime",
  },
  {
    id: "police-conduct",
    words:
      /\bpolice\b.*\b(?:misconduct|complaints?|brutality|shootings?|killed|shot|body ?cam\w*|use of force|response times?|chief|union|contract)\b|\bresponse times?\b|\b(?:misconduct|body ?cam\w*|use of force)\b/,
    what: "records of police conduct, response times and contracts for",
    who: "place",
    record: "services",
    near: "police",
  },
  {
    id: "arrests",
    words: /\b(?:arrests?|arrested|mug ?shots?|inmates?|jail roster|warrants?)\b/,
    what: "arrest records for",
    who: "county",
    near: "crime",
  },
  {
    id: "traffic",
    words:
      /\b(?:crash(?:es)?|car accidents?|accidents?|traffic deaths?|traffic jams?|traffic|speeding|tickets?|red light cameras?|speed cameras?|cameras?|parking)\b/,
    what: "traffic, crashes and tickets for",
    who: "place",
    record: "results",
  },
  {
    id: "drugs",
    words: /\b(?:overdos\w*|fentanyl|opioids?|drugs?)\b/,
    what: "drug deaths in",
    who: {
      name: "The CDC keeps counts by county",
      url: "https://www.cdc.gov/nchs/nvss/vsrr/prov-county-drug-overdose.htm",
    },
    record: "results",
  },
  {
    id: "minutes",
    words:
      /\b(?:agendas?|minutes)\b|\b(?:next|last|upcoming|when|time|where)\b.*\b(?:council|board|commission|commissioners|town|public) (?:meetings?|hearings?)\b|\b(?:council|board|commission|commissioners|public) (?:meetings?|hearings?)\b|\bmeetings?\b/,
    what: "council and board meetings for",
    who: "place",
    record: "meetings",
  },
  {
    id: "decisions",
    words:
      /\b(?:council|board|commission|commissioners|aldermen|selectmen)\b.*\b(?:vot\w*|decid\w*|pass\w*|approv\w*|reject\w*)\b|\b(?:vot\w*|decid\w*|pass\w*|approv\w*)\b.*\b(?:council|board|commission|commissioners)\b|\b(?:ordinances?|bylaws?|local laws?|city code|new law)\b|\b(?:legal|illegal|allowed|banned?)\b/,
    what: "council votes and local laws for",
    who: "place",
    record: "laws",
  },
  {
    id: "council",
    words:
      /\b(?:mayors?|city manager|council ?(?:members?|men|women|people|persons?)?|aldermen|alderman|selectmen|commissioners?|supervisors?|sheriff s name|who runs|school board|board members?|superintendent|treasurer|clerk|assessor|elected officials?|who is in charge)\b/,
    not: /\bspending\b|\bstaff\b/,
    what: "the names of the people who hold office in",
    who: "place",
    record: "officials",
  },
  {
    id: "governor",
    words:
      /\b(?:governor|attorney general|state senat\w*|state rep\w*|state legislat\w*|legislature|lawmakers)\b/,
    what: "the state’s own officials and votes for",
    who: "state",
    record: "officials",
  },
  {
    id: "results",
    words:
      /\bwho (?:won|is running|ran|lost)\b|\belection results?\b|\bcandidates?\b|\bon the ballot\b|\bnext election\b|\bwhen is the\b.*\belection\b|\b(?:levy|bond|measure|proposition|referendum)\b.*\b(?:pass\w*|fail\w*|vote\w*|results?)\b/,
    what: "election results and candidates for",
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
    what: "lists of payments and contracts for",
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
    id: "school-days",
    words:
      /\b(?:school (?:calendar|holidays?|closings?|closures?|start|lunch menu|boundar\w*|bus)|snow day|first day of school|spring break|best schools?|school ratings?|private schools?|charter schools?|bully\w*)\b/,
    what: "school calendars, ratings and rules for",
    who: "place",
    near: "students",
  },
  {
    id: "weather",
    words:
      /\b(?:weather|temperature|rain|snow|forecast|air quality|earthquake|hurricane|wildfires?|flood\w*)\b/,
    not: /\b(?:revenue|fund|budget|economic|spending|population|enrollment|plow\w*)\b/,
    what: "weather and hazards for",
    who: { name: "The National Weather Service has the forecast", url: "https://www.weather.gov" },
  },
  {
    id: "everyday",
    words:
      /\b(?:restaurants?|hotels?|things to do|events?|parade|fireworks|farmers market|stores?|gas prices?|airport|flights?|zip codes?|area code|phone number|address of|open today|hours|closed today|dmv|driver s license|passport|birth certificate|marriage license|pool hours|dog park|jobs openings?|hiring|now hiring|internships?|volunteer)\b/,
    what: "opening hours, jobs, events and phone numbers for",
    who: "place",
  },
];
