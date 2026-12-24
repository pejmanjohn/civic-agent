// These topics often look like the beginning of a vendor or town name.
export function topic(query: string, local: boolean) {
  const q = query.toLowerCase();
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

export function answerTopic(q: string) {
  if (/\bcrime\b/.test(q) && !/theft|burglary|murder|police spending|survey|unreported/.test(q))
    return "is-crime-going-up";
  if (/\b(tests?|scores?|student results)\b/.test(q) && !/national|naep|reading|math/.test(q))
    return "are-students-doing-better";
  if (/\b(homeless\w*|unhoused)\b/.test(q) && !/rent|exit|cities|counties/.test(q))
    return "homelessness-spending";
  if (/\b(tax|taxes)\b/.test(q) && /paychecks?|wages?|my pay/.test(q)) return "taxes-and-paychecks";
  if (/deficit/.test(q) && !/forecast|billion/.test(q)) return "why-washington-has-a-deficit";
  if (/lawsuit|settlement/.test(q) && !/\d{4}/.test(q)) return "what-lawsuits-cost-the-state";
  if (/spend|spent/.test(q) && /inflation|more on|used to/.test(q)) return "what-the-state-spends-more-on";
  if (/property tax/.test(q) && /raised|higher|going up|increas/.test(q) && !/limit/.test(q))
    return "who-raised-my-property-tax";
  if (/police|cops/.test(q) && /spend|spent|cost/.test(q) && !/cities|per resident/.test(q))
    return "police-spending";
}

export const levyResults = `WITH votes AS (
 SELECT government_id, category, value,
 lead(category) OVER (PARTITION BY government_id ORDER BY category) AS next_levy,
 lead(value) OVER (PARTITION BY government_id ORDER BY category) AS next_passed
 FROM figures WHERE measure_id='school_ballot_passed' AND category LIKE '%levy%' AND likely_error=0
) SELECT government_id,category,next_levy,next_passed FROM votes WHERE value=0 ORDER BY category DESC LIMIT 30`;
