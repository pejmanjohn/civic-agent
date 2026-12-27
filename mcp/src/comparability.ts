import { crosses } from "./counted.ts";

type Point = { measure_id: string; period: string; status: string; government_id: string; category: string };

export function series(id: string) {
  id = id.split("/").at(-1)!;
  if (/^fbi_us_/.test(id)) return id.replace("fbi_us_", "fbi_wa_");
  if (/^naep_(score|proficient)_us$/.test(id)) return id.slice(0, -3);
  return id;
}

export function invalidPeriod(f: Point, start: string, end: string) {
  const { period } = f;
  const id = f.measure_id.split("/").at(-1)!;
  if (id === "city_median_household_income" && start !== end && Number(end) - Number(start) < 5)
    return "Use nonoverlapping five-year Census estimates.";
  if (id.startsWith("fbi_us_") && period === "2021")
    return "US 2021 FBI estimates lack representative coverage.";
  if (/^fbi_(wa|us)_(rape|violent_crime)$/.test(id) && start < "2013" && end >= "2013")
    return "The FBI definition changed in 2013.";
  if (id.startsWith("ncvs_us_") && period === "2006") return "BJS excludes 2006 from comparisons.";
  if (/^student_(math|ela)$/.test(id) && period === "2020-21" && start !== end)
    return "The shorter fall 2021 tests cannot be compared to spring tests.";
  if (id === "median_household_income" && start <= "2010" && end > "2010")
    return "OFM changed its household income model after 2010.";
  if (
    id === "homeless_pit" &&
    ["wa", "wa/king-county"].includes(f.government_id) &&
    f.category !== "Sheltered" &&
    start < "2022" &&
    end >= "2022"
  )
    return "King County changed the unsheltered count in 2022.";
  if (id.startsWith("crime_") || id === "police_officers") {
    if (f.status === "partial") return "A partial police return lacks 12 verified months.";
    if (
      id.startsWith("crime_") &&
      period >= "2012" &&
      period <= "2018" &&
      /^(wa$|wa\/.*-county$)/.test(f.government_id)
    )
      return "Reporting agencies switched crime systems during 2012 to 2018. Use a stable reporting period.";
  }
}

/** From 2022 on, what a place spent includes what it paid into its own pension fund. The other changes are in counted.ts, each for its own places. */
export function recounted(items: { measure_id: string; period: string; government_id?: string }[]) {
  const years = items.filter((i) => i.measure_id === "us/spending-governments/spending").map((i) => i.period);
  if (years.some((y) => y < "FY2022") && years.some((y) => y >= "FY2022"))
    return "The Census Bureau changed what it counts as spending in 2022. It now adds payments into a place's own pension fund.";
  for (const { government_id: id, measure_id } of items) {
    const anew = id && crosses(id, measure_id, items.filter((i) => i.government_id === id && i.measure_id === measure_id).map((i) => i.period));
    if (anew) return anew.why;
  }
}

export function prohibitedBreak(note: string) {
  return /do not bridge|do not annualize or compare/i.test(note);
}

// Inspect actual input measures across all SQL scopes, including aliases and CTEs.
export function sqlConflict(ids: string[]) {
  ids = ids.map((id) => id.split("/").at(-1)!);
  const systems = new Set(
    ids.flatMap((id) => {
      if (/^crime_srs_early/.test(id)) return ["early"];
      if (/^crime_srs/.test(id)) return ["summary"];
      if (/^crime_nibrs/.test(id)) return ["incident"];
      if (/^fbi_/.test(id)) return ["FBI"];
      if (/^ncvs_/.test(id)) return [id.endsWith("_redesign") ? "new survey" : "original survey"];
      return [];
    }),
  );
  if (systems.size > 1) return "Use one crime counting system.";
  if (
    ids.some((id) => id.startsWith("homeless_person_exits")) &&
    ids.some((id) => id.startsWith("homeless_household_exits"))
  )
    return "Keep household and person exits separate.";
  if (ids.includes("median_household_income") && ids.some((id) => id.endsWith("_median_household_income")))
    return "Keep OFM and Census income estimates separate.";
  const national = ids.filter((id) => /^(fbi_us_|tax_us_|ncvs_us_|cpi_us$|naep_.+_us$)/.test(id));
  const domestic = ids.filter((id) => !national.includes(id));
  if (
    national.length &&
    domestic.length &&
    ids.some((id) => !ids.some((other) => id !== other && series(other) === series(id)))
  )
    return "Use matching Washington and US FBI or national test measures.";
}
