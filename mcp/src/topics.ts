// These topics often look like the beginning of a vendor or town name.
export function topic(query: string, local: boolean) {
  const q = query.toLowerCase();
  if (!local && /\bwa cares\b/.test(q)) return { measure: "wa_cares_rate" };
  if (!local && /troopers?|state patrol.*jobs/.test(q)) return { measure: "trooper_jobs_filled" };
  if (!local && /medicaid|apple health/.test(q) && /spen[dt]|cost|funding/.test(q))
    return { measure: "medicaid_spending" };
  if (/\b(ncvs|crime survey|unreported crime|victimization)\b/.test(q))
    return {
      measure: /report/.test(q)
        ? "ncvs_us_reported"
        : /property/.test(q)
          ? "ncvs_us_property_rate"
          : "ncvs_us_person_rate",
    };
  if (/\b(taxes|tax)\b/.test(q) && /other states|tax rank|tax burden/.test(q))
    return { measure: /income/.test(q) ? "tax_rank_per_1000_income" : "tax_rank_per_person" };
  if (/\b(road|highway) projects?\b/.test(q)) return { measure: "road_project_list" };
  if (local && /\b(fines?|penalties)\b/.test(q)) return { measure: "local_fines" };
  if (local && /police|sheriff/.test(q) && /salaries|benefits|supplies/.test(q))
    return { measure: "local_police_spending" };
  if (local && /shared state|state shared/.test(q)) return { measure: "local_shared_state" };
  if (/\b(naep|national test|national reading|national math|nation.s report card)\b/.test(q))
    return {
      measure: /proficient/.test(q) ? "naep_proficient" : "naep_score",
      category: `Grade ${/eighth|8/.test(q) ? 8 : 4} ${/reading/.test(q) ? "reading" : "math"}`,
    };
  if (/\b(traffic|road|crash\w*|car accident\w*)\b/.test(q) && /death|died|killed|fatal|injur/.test(q))
    return {
      measure: /injur/.test(q)
        ? "traffic_serious_injuries"
        : local
          ? "traffic_deaths_fars"
          : "traffic_deaths",
    };
  if (/\b(police officers?|officer count|cops on the force)\b/.test(q)) return { measure: "police_officers" };
  if (
    /\b(crimes?|thefts?|burglar\w*|murders?|homicides?|robber\w*|stolen cars?|car thefts?|assaults?)\b/.test(
      q,
    )
  ) {
    const offense = /car|vehicle|auto/.test(q)
      ? "Motor vehicle theft"
      : /murder|homicide/.test(q)
        ? "Murder"
        : /burglar/.test(q)
          ? "Burglary"
          : /robber/.test(q)
            ? "Robbery"
            : /assault/.test(q)
              ? "Aggravated assault"
              : /property/.test(q)
                ? "Property crime"
                : /theft|larceny/.test(q)
                  ? "Larceny"
                  : "Violent crime";
    if (local || /\b(summary|srs|nibrs)\b/.test(q))
      return {
        measure: /summary|\bsrs\b|\b(19\d\d|200\d|201[01])\b/.test(q) ? "crime_srs" : "crime_nibrs",
        category: offense,
      };
    const prefix = /\b(national|us|united states)\b/.test(q) ? "fbi_us_" : "fbi_wa_";
    return {
      measure: prefix + (offense === "Murder" ? "homicide" : offense.toLowerCase().replaceAll(" ", "_")),
    };
  }
  if (/\brent(al)?\b/.test(q)) return { measure: "homeless_rent_relief" };
  if (/\b(homeless\w*|unsheltered|unhoused|sleep\w* outside)\b/.test(q)) {
    if (/exit|permanent housing/.test(q))
      return { measure: /household/.test(q) ? "homeless_household_exits" : "homeless_person_exits" };
    if (/spend|spent|cost|funding|budget/.test(q))
      return local && !/county/.test(q) ? undefined : { measure: "homeless_operations" };
    return { measure: "homeless_pit", category: /outside|unsheltered/.test(q) ? "Unsheltered" : "" };
  }
  if (/\b(graduat\w*|graduation rate)\b/.test(q)) return { measure: "student_graduation" };
  if (/attendance|absen/.test(q)) return { measure: "student_attendance" };
  if (/\b(test\w*|scores?|math|reading|english)\b/.test(q))
    return { measure: /english|reading|ela\b/.test(q) ? "student_ela" : "student_math" };
  if (/tax (breaks?|incentives?|exemptions?|preferences?)\b/.test(q))
    return {
      measure: /microsoft|claim|companies|company|businesses/.test(q)
        ? "tax_break_claimed"
        : "tax_break_state_savings",
    };
  if (/\b(bridge|interstate bridge)\b/.test(q))
    return {
      measure: "ibr_cost",
      category: /core/.test(q)
        ? "I-5 Interstate Bridge, core projects"
        : "I-5 Interstate Bridge, full five miles",
    };
  if (/\b(lawsuits?|settlements?|payouts?)\b/.test(q)) return { measure: "lawsuit_payouts" };
  if (/\b(household income|median income)\b/.test(q))
    return {
      measure:
        local && !q.includes("county")
          ? "city_median_household_income"
          : /census|acs\b/.test(q)
            ? "acs_median_household_income"
            : "median_household_income",
    };
  if (/\b(wages?|average pay|earnings|salaries)\b/.test(q))
    return { measure: /hour|median/.test(q) ? "median_hourly_wage" : "average_annual_pay" };
  if (/\b(prices?|inflation|cpi)\b/.test(q)) {
    if (/spend|spent/.test(q)) return local ? undefined : { measure: "governmental_spending" };
    if (!/tax|budget|levy|payments/.test(q)) return { measure: "cpi_us" };
  }
  if (/rainy.day/.test(q)) return { measure: "budget_stabilization" };
  if (!local && /\b(debt|owe|owes|bonds?)\b/.test(q))
    return {
      measure: /per (person|capita|resident)/.test(q)
        ? "debt_per_person"
        : /payments/.test(q)
          ? "debt_payments"
          : "debt_total",
    };
}

// Everyday questions and the page that answers them. The first row that fits wins.
// The figures the question matches come back too, so a page never hides them.
const pages: { page: string; about: RegExp; asks?: RegExp; not?: RegExp }[] = [
  {
    page: "why-school-bonds-fail",
    about: /\b(bonds?|levy|levies)\b/,
    asks: /\bwhy\b|\b60\b|majority|how often/,
    not: /\bstate (debt|bonds?)\b/,
  },
  {
    page: "school-reserves",
    about: /\bschools?\b/,
    asks: /\b(broke|clos(e|es|ed|ing|ures?)|run(ning)? (out|low)|insolven\w*|binding conditions|financial trouble|layoffs?|laying off)\b/,
  },
  {
    page: "is-there-enough-for-public-pensions",
    about:
      /\b(pensions?|retirement (plans?|system)|leoff|(pers|trs) ?[123]?)\b|\bretired (state workers?|teachers?|troopers?|firefighters?|police)\b/,
    not: /social security|per (person|capita|resident)/,
  },
  {
    page: "what-the-state-owes",
    about: /\b(debt|owes?|owed|bankrupt\w*|credit rating|borrow\w*)\b/,
    not: /\b(schools?|districts?|cit(y|ies)|count(y|ies)|lawsuits?|claims|per (person|capita|resident)|payments?)\b/,
  },
  {
    page: "are-taxes-high-in-washington",
    about: /\btax(es)?\b/,
    asks: /\b(other states|oregon|idaho|california|rank\w*|tax burden)\b|\btaxes (are )?(high|higher|highest|too high)\b/,
    not: /property tax|tax breaks?/,
  },
  {
    page: "are-traffic-cameras-about-safety-or-money",
    about:
      /\b(red.light|speed|speeding|traffic|school.zone|photo) (enforcement )?cameras?\b|\bcameras? (tickets?|fines?)\b/,
    not: /\bbody cameras?\b/,
  },
  {
    page: "are-police-writing-fewer-tickets",
    about: /\b(traffic|speeding) tickets?\b/,
    not: /\b(money|revenue|fines?)\b/,
  },
  {
    page: "why-road-projects-cost-more",
    about: /\b(highways?|roads?|freeways?|bridges?|construction projects?)\b/,
    asks: /\bwhy\b|over budget|so (much|expensive)|overruns?/,
    not: /death|crash|killed|toll/,
  },
  {
    page: "what-tax-breaks-cost",
    about: /\btax (breaks?|incentives?|exemptions?|preferences?)\b|\bloopholes?\b/,
    not: /\b(microsoft|boeing|amazon|claim\w*)\b/,
  },
  {
    page: "is-crime-going-up",
    about: /\b(crime|safer|less safe|more dangerous)\b/,
    not: /theft|burglary|murder|police spending|survey|unreported/,
  },
  {
    page: "are-students-doing-better",
    about: /\b(tests?|scores?|student results)\b/,
    not: /national|naep|reading|math/,
  },
  { page: "homelessness-spending", about: /\b(homeless\w*|unhoused)\b/, not: /rent|exit|cities|counties/ },
  { page: "taxes-and-paychecks", about: /\btax(es)?\b/, asks: /paychecks?|wages?|my pay/ },
  {
    page: "city-spending-per-resident",
    about: /\bmy (city|town)\b/,
    asks: /spen[dt]|savings|trouble|broke|wast(e|ing)/,
  },
  {
    page: "what-cities-and-counties-spend-more-on",
    about: /\b(cities|counties|my county|local governments?)\b/,
    asks: /spend\w* more|spending (going )?up|more money|costs? (rise|rising|more)/,
  },
  { page: "why-washington-has-a-deficit", about: /deficit/, not: /forecast|billion/ },
  {
    page: "why-state-health-costs-are-rising",
    about:
      /\b(medicaid|medicare|apple health|health ?care|health (costs?|spending|money|budget)|long.term care|nursing homes?)\b/,
    asks: /\bwhy\b|\bwhere\b|cost|spen[dt]|expensive|fraud|wast(e|ed|ing)|insurers|profit|immigrants?|federal|other states|\bcuts?\b|going up|ris(e|es|ing)/,
    not: /deficit|shortfall|\bmost\b|\d{4}|counties|cities|\bcounty\b|\bcity\b|employees|retire/,
  },
  { page: "what-lawsuits-cost-the-state", about: /lawsuit|settlement/, not: /\d{4}/ },
  { page: "what-the-state-spends-more-on", about: /spend|spent/, asks: /inflation|more on|used to/ },
  {
    page: "who-raised-my-property-tax",
    about: /property tax/,
    asks: /raised|higher|going up|increas/,
    not: /limit/,
  },
  { page: "where-property-tax-goes", about: /property tax/, asks: /\bwhere\b|\bgo(es)?\b|pays? for/ },
  { page: "police-spending", about: /police|cops/, asks: /spend|spent|cost/, not: /cities|per resident/ },
  {
    page: "who-the-state-pays-most",
    about: /\bstate\b/,
    asks: /\b(gets?|paid|pays?|receives?)\b.*\bmost\b/,
    not: /tax|county|counties|cities|per (person|resident)/,
  },
  {
    page: "state-budget-what-it-pays-for",
    about: /\btax (money|dollars)\b/,
    asks: /spen[dt]|used|\bgo(es)?\b/,
    not: /property/,
  },
  {
    page: "state-budget-what-it-pays-for",
    about: /\bstate('s)? (budget|money)\b/,
    asks: /\bwhere\b|\bgo(es)?\b|pays? for|come from/,
  },
];

export const answerTopic = (q: string) =>
  pages.find((p) => p.about.test(q) && (!p.asks || p.asks.test(q)) && !p.not?.test(q))?.page;

export const levyResults = `WITH votes AS (
 SELECT government_id, category, value,
 lead(category) OVER (PARTITION BY government_id ORDER BY category) AS next_levy,
 lead(value) OVER (PARTITION BY government_id ORDER BY category) AS next_passed
 FROM figures WHERE measure_id='wa/elections-schools/school_ballot_passed' AND category LIKE '%levy%' AND likely_error=0
) SELECT government_id,category,next_levy,next_passed FROM votes WHERE value=0 ORDER BY category DESC LIMIT 30`;
