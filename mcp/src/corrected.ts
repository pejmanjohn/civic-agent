import compared from "../../registry/compared/tx-taxes-2025.json" with { type: "json" };
import { reworded } from "./reworded.ts";

/* Tax rates in Texas that the state's own list of 2025 has wrong. Some were turned down by voters on November 4, 2025: a rate that a council or a
   school board wants above what the law allows without a vote falls back when the vote fails. Others are the rate of the year before, or a neighbor's,
   or not what the county's own list says. The databases keep the state's list as it was read until the data is published again, so what is known since
   stands in front of them: every answer, list, page and query gets the rate that was charged, or none where no official paper says which one it was.
   A row that isn't the old one any more is left alone, so the next publish ends this by itself, and then this file can go. */
const MEASURE = "tx/taxes/rate";
const YEAR = "2025";
const VOTED = "November 4, 2025";
/** `voters`: they turned it down. `older`: the state's list still has the rate of that year. `whose`: it has that neighbor's rate, by the same list of the
    county. With none of them nobody knows why the two differ, so nothing is said about it. */
type Fix = { was: number; now?: number; by?: string; url?: string; voters?: true; older?: number; whose?: string };
// prettier-ignore
const fixes: Record<string, Fix> = {
  // Voters said no to these.
  "tx/austin": { was: 0.574017, now: 0.524017, voters: true, by: "City of Austin, Ordinance 20251120-006",
    url: "https://services.austintexas.gov/edims/document.cfm?id=463632" },
  "tx/schools/coupland": { was: 1.1922, now: 1.1622, voters: true, by: "Travis County Tax Office",
    url: "https://www.traviscountytx.gov/tax-rates" },
  "tx/schools/coahoma": { was: 0.9169, now: 0.8869, voters: true, by: "Howard County Appraisal District",
    url: "https://howardcad.org/tax-rates/" },
  "tx/schools/maypearl": { was: 0.9698, now: 0.9403, voters: true, by: "Ellis County Tax Office",
    url: "https://ellistaxoffice.com/wp-content/uploads/2025/11/2025-Tax-Rates-Exemption-Collections.xlsx" },
  // The county’s own list has another rate, or the place’s own order.
  "tx/cameron-county": { was: 0.474158, now: 0.424393, by: "Cameron Appraisal District",
    url: "https://www.cameroncad.org/cad/PDF_files/Tax_Rates/2025TaxRates.pdf" },
  "tx/brazos-county": { was: 0.423059, now: 0.4197, by: "Brazos Central Appraisal District",
    url: "https://brazoscad.org/wp-content/uploads/2025/12/2025-TAX-RATES.pdf" },
  "tx/bell-county": { was: 0.3317, now: 0.3327, by: "Tax Appraisal District of Bell County, 0.3128 and 0.0199 for roads",
    url: "https://bellcad.org/wp-content/uploads/2025/09/2025-Tax-Rate-Chart.pdf" },
  "tx/hardin-county": { was: 0.480106, now: 0.496965, by: "Hardin County, order of August 26, 2025",
    url: "https://www.hardincountytx.gov/upload/page/0119/Order%20Adopting%202025%20Tax%20Rate.pdf" },
  "tx/robertson-county": { was: 0.66505, now: 0.454, by: "Robertson Central Appraisal District",
    url: "https://robertsoncad.com/wp-content/uploads/2025/10/2025-Tax-Rate-Table.pdf" },
  "tx/shackelford-county": { was: 0.6963, now: 0.6978, by: "Shackelford County Appraisal District",
    url: "https://shackelfordcad.com/wp-content/uploads/2025/10/2025-Tax-Rates-and-Exemptions-Table.xlsx" },
  "tx/runnels-county": { was: 0.820718, now: 0.579778, by: "Runnels County, order of September 9, 2025",
    url: "https://www.runnelscounty.org/upload/page/6004/2025%20County%20of%20Runnels%20Rate%20Adoption.pdf" },
  "tx/presidio-county": { was: 0.47586, now: 0.49037, by: "Presidio County, order of August 27, 2025",
    url: "https://www.co.presidio.tx.us/upload/page/4717/presidio_countv_commissioners_court_tax_rate_order.pdf" },
  "tx/concho-county": { was: 0.552565, now: 0.460418, by: "Concho County, order of August 19, 2025",
    url: "https://www.conchocounty.gov/page/Tax.Rate" },
  "tx/live-oak-county": { was: 0.61474, now: 0.55474, by: "Live Oak County, order of September 26, 2025",
    url: "https://www.co.live-oak.tx.us/upload/page/1234/Order%20Setting%20Tax%20Rate%20of%200.55474%20on%2009.26.2025.pdf" },
  "tx/frio-county": { was: 0.443, now: 0.62, by: "Frio County, budget of September 30, 2025",
    url: "https://www.co.frio.tx.us/upload/page/0052/docs/Adopted%20Budget%20FY%202025-2026%20-%20website.pdf" },
  "tx/abilene": { was: 0.7542, now: 0.7506, by: "Central Appraisal District of Taylor County",
    url: "https://taylor-cad.org/wp-content/uploads/2025/10/2025-tax-rates-1.pdf" },
  "tx/waxahachie": { was: 0.5906, now: 0.61, by: "Ellis County Tax Office",
    url: "https://ellistaxoffice.com/wp-content/uploads/2025/11/2025-Tax-Rates-Exemption-Collections.xlsx" },
  "tx/silsbee": { was: 0.309006, now: 0.449171, whose: "Kountze’s", by: "Hardin County Appraisal District",
    url: "https://hardin-cad.org/wp-content/uploads/2026/01/2025-TAX-RATES.pdf" },
  "tx/kountze": { was: 0.1969, now: 0.309006, by: "Hardin County Appraisal District",
    url: "https://hardin-cad.org/wp-content/uploads/2026/01/2025-TAX-RATES.pdf" },
  "tx/sour-lake": { was: 0.449171, now: 0.430033, whose: "Silsbee’s", by: "Hardin County Appraisal District",
    url: "https://hardin-cad.org/wp-content/uploads/2026/01/2025-TAX-RATES.pdf" },
  "tx/rose-hill-acres": { was: 0.18038, now: 0.061411, by: "Hardin County Appraisal District",
    url: "https://hardin-cad.org/wp-content/uploads/2026/01/2025-TAX-RATES.pdf" },
  "tx/crane": { was: 0.3718, now: 0.3849, by: "Crane County, Truth in Taxation Summary",
    url: "https://www.co.crane.tx.us/upload/page/0591/docs/Financial/Tax/T-N-T%20Summary%202025.pdf" },
  "tx/poteet": { was: 0.9481, now: 0.995801, by: "Atascosa Central Appraisal District",
    url: "https://atascosacad.com/wp-content/uploads/2025/10/Tax-Rate-2025-1.pdf" },
  "tx/lowry-crossing": { was: 0.2, now: 0.149683, by: "Collin Central Appraisal District",
    url: "https://data.texas.gov/d/6jr2-fr7b" },
  "tx/woodloch": { was: 0.25, now: 0.23, by: "Town of Woodloch, Ordinance 2025-004",
    url: "https://0n.b5z.net/i/u/10247430/f/ORD%20and%20RES/2025/ORD/ORD_2025-004_Tax_Rate_Levy.pdf" },
  "tx/cumby": { was: 0.349107, now: 0.350572, by: "Hopkins County Appraisal District",
    url: "https://iswdataclient.azurewebsites.net/webTaxRates.aspx?dbkey=HOPKINSCAD" },
  "tx/moran": { was: 0.5298, now: 0.6787, by: "Shackelford County Appraisal District",
    url: "https://shackelfordcad.com/wp-content/uploads/2025/10/2025-Tax-Rates-and-Exemptions-Table.xlsx" },
  "tx/charlotte": { was: 0.383954, now: 0.386776, older: 2024, by: "Atascosa Central Appraisal District",
    url: "https://atascosacad.com/wp-content/uploads/2025/10/Tax-Rate-2025-1.pdf" },
  "tx/seven-points": { was: 0.24, now: 0.274383, older: 2024, by: "Henderson County Appraisal District",
    url: "https://henderson-cad.org/wp-content/uploads/2025/11/2025-Entity-Tax-Rates_Updated.pdf" },
  "tx/trinidad": { was: 0.478944, now: 0.481501, older: 2024, by: "Henderson County Appraisal District",
    url: "https://henderson-cad.org/wp-content/uploads/2025/11/2025-Entity-Tax-Rates_Updated.pdf" },
  "tx/schools/huffman": { was: 1.0737, now: 1.0637, older: 2024, by: "Harris County Tax Office",
    url: "https://www.hctax.net/Property/JurisdictionTaxRates" },
  "tx/schools/stockdale": { was: 0.9745, now: 0.9265, older: 2024, by: "Wilson County Appraisal District",
    url: "https://wilson-cad.org/wp-content/uploads/2025/11/2025-TAX-RATES.pdf" },
  "tx/schools/jourdanton": { was: 1.0198, now: 1.0659, older: 2024, by: "Atascosa Central Appraisal District",
    url: "https://atascosacad.com/wp-content/uploads/2025/10/Tax-Rate-2025-1.pdf" },
  "tx/schools/lytle": { was: 1.1899, now: 1.2902, older: 2024, by: "Atascosa Central Appraisal District",
    url: "https://atascosacad.com/wp-content/uploads/2025/10/Tax-Rate-2025-1.pdf" },
  "tx/schools/lasara": { was: 1.0962, now: 1.2551, whose: "Lyford’s", by: "Willacy County Appraisal District",
    url: "https://willacycad.org/wp-content/uploads/2025/10/2024-Tax-Rates.xlsx" },
  "tx/schools/raymondville": { was: 1.1272, now: 0.9856, whose: "San Perlita’s", by: "Willacy County Appraisal District",
    url: "https://willacycad.org/wp-content/uploads/2025/10/2024-Tax-Rates.xlsx" },
  "tx/schools/west-hardin-county": { was: 1.1152, now: 0.893724, whose: "Warren’s", by: "Hardin County Appraisal District",
    url: "https://hardin-cad.org/wp-content/uploads/2026/01/2025-TAX-RATES.pdf" },
  "tx/schools/leakey": { was: 0.6669, now: 0.8269, by: "Real County Appraisal District",
    url: "https://realcad.org/wp-content/uploads/2025/10/2025-TAX-RATES.pdf" },
  "tx/schools/dhanis": { was: 0.81374, now: 0.9203, by: "Medina County Appraisal District",
    url: "https://medinacad.org/wp-content/uploads/2025/11/2025-Tax-Rates.pdf" },
  "tx/schools/gustine": { was: 0.7552, now: 0.81699, by: "Comanche Central Appraisal District",
    url: "https://comanchecad.org/wp-content/uploads/2025/11/2025-TAX-RATES.docx" },
  "tx/schools/crane": { was: 0.8454, now: 0.9323, by: "Crane County, Truth in Taxation Summary",
    url: "https://www.co.crane.tx.us/upload/page/0591/docs/Financial/Tax/T-N-T%20Summary%202025.pdf" },
  "tx/schools/wildorado": { was: 1.37655, now: 1.3755, by: "Oldham County Appraisal District, 0.6822 and 0.6933 for debt",
    url: "https://oldhamcad.org/wp-content/uploads/2025/12/TAX-RATES-2025-NO-TOTALS-AT-BOTTOM.pdf" },
  // The Texas Education Agency works with these, and no list of the county was to be had.
  "tx/schools/barbers-hill": { was: 1.0631, now: 1.0523, by: "Texas Education Agency, Summary of Finances 2025-26",
    url: "https://tealprod.tea.state.tx.us/fsp/Reports/CrystalReportViewer.aspx?rpt=6&year=2026&run=47660&charters=N&format=pdf&cdn=036902" },
  "tx/schools/bastrop": { was: 1.07, now: 1.0679, by: "Texas Education Agency, Summary of Finances 2025-26",
    url: "https://tealprod.tea.state.tx.us/fsp/Reports/CrystalReportViewer.aspx?rpt=6&year=2026&run=47660&charters=N&format=pdf&cdn=011901" },
  "tx/schools/broaddus": { was: 0.832745, now: 1.1489, by: "Texas Education Agency, Summary of Finances 2025-26",
    url: "https://tealprod.tea.state.tx.us/fsp/Reports/CrystalReportViewer.aspx?rpt=6&year=2026&run=47660&charters=N&format=pdf&cdn=203902" },
  "tx/schools/chillicothe": { was: 0.8247, now: 1.0239, by: "Texas Education Agency, Summary of Finances 2025-26",
    url: "https://tealprod.tea.state.tx.us/fsp/Reports/CrystalReportViewer.aspx?rpt=6&year=2026&run=47660&charters=N&format=pdf&cdn=099902" },
  // Two offices of the state disagree, and no paper settles it.
  "tx/schools/presidio": { was: 0.9515 },
  "tx/schools/shamrock": { was: 0.7352 },
  // Voters decided about this one on November 4, 2025, and no official count was to be found.
  "tx/schools/aransas-pass": { was: 0.8088 },
};

/** Who says what a place charges instead of the rate on the state's list, and one true sentence about that list, for the answer that has it. */
export function instead(id: string, measure: string, period: string, value: number) {
  const f = measure === MEASURE && period === YEAR ? fixes[id] : undefined;
  if (!f?.by || !f.url || f.now !== value) return;
  const was = `$${f.was}`;
  const said = f.voters
    ? `Voters turned down ${was} on ${VOTED}. The state’s own list still has that rate.`
    : `The state’s own list has ${was}${f.older ? `, the rate of ${f.older}` : f.whose ? `, which is ${f.whose} rate` : ""}. This one is from ${/^(?:\w+ ){1,2}County,/.test(f.by) ? "" : "the "}${f.by}.`;
  return { was: f.was, said, source: { name: f.by, url: f.url } };
}
const same = new Set(compared.ids);
/** For a rate that is only on the state's list. The schools' were all held against the Texas Education Agency. Of the others, those that somebody held
    against the county's own paper are in registry/compared. Whoever compares one more adds it there, and then this is gone. */
export const nobodyCompared = (id: string, measure: string, period: string) =>
  measure !== MEASURE || id in fixes || (period === compared.period && (id.startsWith("tx/schools/") || same.has(id)))
    ? undefined
    : "This is the state’s list. We haven’t compared it with the county’s own.";
/** The same for an agent, as a note on the number. */
export function noteOn(id: string, measure: string, period: string, value: number) {
  const f = instead(id, measure, period, value);
  const note = f ? `${f.said} Source: ${f.source.name}, ${f.source.url}` : nobodyCompared(id, measure, period);
  return note ? [{ kind: "context" as const, note }] : [];
}

/** What these nine charged in 2024 can't be right. The state makes the amount from its rate, and in the county's own paper of that year the rate is
    another one. In eight of them the state adds something to the county's whole rate, such as the road rate once more, and in Frio County it leaves the
    roads out. So nobody gets the amount, nor the share of each dollar that is made with it. `levied`, `says` and `share` are what the databases still
    have, and anything else is left alone. */
const LEVIED = "us/taxes-who-gets-it/levied";
const LEVIED_IN = "2024";
// prettier-ignore
const held: Record<string, { levied: number; says: string; share: string }> = {
  // https://www.cameroncountytx.gov/wp-content/uploads/2026/04/FINAL-VERSION_2025-FY-CAMERON-COUNTY-ONLINE.pdf, page 72
  "tx/cameron-county": { levied: 152741350, says: "$153 million", share: "26 cents" }, // 0.426893, not 0.476658
  // https://hardin-cad.org/wp-content/uploads/2026/01/2025-TAX-RATES.pdf
  "tx/hardin-county": { levied: 29837053, says: "$29.8 million", share: "37 cents" }, // 0.502473, not 0.575623
  // https://runnelscad.org/wp-content/uploads/2026/11/5yr_tax_rates_corrected_compressed.pdf
  "tx/runnels-county": { levied: 6660282, says: "$6.7 million", share: "34 cents" }, // 0.579778, not 0.610186
  // https://www.webbcountytx.gov/ArchiveCenter/ViewFile/Item/360
  "tx/webb-county": { levied: 133402334, says: "$133 million", share: "24 cents" }, // 0.385, not 0.399417
  // https://coloradocad.org/wp-content/uploads/2025/10/Current-Historical-Tax-Rate2025.pdf
  "tx/colorado-county": { levied: 20949467, says: "$20.9 million", share: "39 cents" }, // 0.464913, not 0.588413
  // https://www.co.morris.tx.us/page/morris.Tax.Rate
  "tx/morris-county": { levied: 5641521, says: "$5.6 million", share: "37 cents" }, // 0.424513, not 0.535856
  // https://libertycad.com/wp-content/uploads/2024/11/2024TAXRATES.pdf
  "tx/liberty-county": { levied: 63852241, says: "$63.9 million", share: "31 cents" }, // 0.47, not 0.4843
  // https://www.co.live-oak.tx.us/upload/page/1234/2025_Notice%20of%20Meeting%20to%20Vote_Live%20Oak%20County.pdf
  "tx/live-oak-county": { levied: 24707705, says: "$24.7 million", share: "37 cents" }, // 0.48109, not 0.49104
  // https://www.co.frio.tx.us/upload/page/0052/docs/Adopted%20Budget%20FY%202025-2026%20-%20website.pdf
  "tx/frio-county": { levied: 12877728, says: "$12.9 million", share: "25 cents" }, // 0.62, not 0.4396
};
export const HELD_BACK = "The state’s own list has another tax rate for that year than the county’s own paper, so the amount can’t be right, and we don’t give it.";
/** Is this what a page would say about such a county? */
export const heldBack = (id: string, fact: { id: string; short?: string; through?: string }) =>
  held[id] !== undefined &&
  fact.through === `${LEVIED_IN}-12-31` &&
  ((fact.id === "property-tax" && fact.short === held[id].says) || (fact.id === "receipt" && fact.short === held[id].share));
/** The same for a row of the national table. */
export const heldRow = (id: string, f: { measure_id: string; category: string; period: string; value: number }) =>
  f.measure_id === LEVIED && f.category === "County" && f.period === LEVIED_IN && f.value === held[id]?.levied;
/** The same for a query on one measure. In it a place is called p, a year d, a category c and the number o. */
export const heldSQL = (measure: string) =>
  measure === LEVIED
    ? `c.category='County' AND d.period='${LEVIED_IN}' AND (p.id,o.value) IN (VALUES ${Object.entries(held)
        .map(([id, h]) => `('${id}',${h.levied})`)
        .join()})`
    : "";

/** The receipt of all of Texas is what stands in a town where neither the town nor its county has one. It was added up from 243 of the 254 counties, with
    those nine in it. Here it is without them, by the same table and the same rule (whole_states in engine/receipts.py). No whole cent changes. It has the
    form of registry/bills-right.json, and bills.ts puts it in the same way: all of it, or nothing where one part isn't the old one any more. */
const covers = "234 of the state’s 254 counties";
const before = "All property tax charged in the state in 2024, cut down to $100. Homes, stores and farms all pay it.";
const after = " Part of the value of a home you live in isn’t taxed for schools, so a home pays the schools less than this.";
export const wholeState = {
  tx: {
    receipt: [
      [["receipt", "lines", 0, "amount"], 48.53, 48.61],
      [["receipt", "lines", 1, "amount"], 18.7, 18.71],
      [["receipt", "lines", 2, "amount"], 17.46, 17.26],
      [["receipt", "lines", 3, "amount"], 10.91, 11.04],
      [["receipt", "lines", 4, "amount"], 4.4, 4.38],
      [["receipt", "lines", 2, "who"], "All of them", "The 234 counted here"],
      [["receipt", "small"], "All property tax in the state. One town can be very different.", `All property tax in ${covers}. One town can be very different.`],
      [["receipt", "how"], before + after, `All property tax charged in ${covers} in 2024, cut down to $100. For the other 20 we have no number we can be sure of. Homes, stores and farms all pay it.${after}`],
      [["receipt", "within"], undefined, covers],
    ] as [path: (string | number)[], was: unknown, now: unknown][],
  },
};

const text = (s: string) => `'${s.replaceAll("'", "''")}'`;
const rows = Object.entries(fixes);
const ours = `measure_id=${text(MEASURE)} AND period=${text(YEAR)} AND category=''`;
const old = ([id, v]: [string, Fix]) => `(government_id=${text(id)} AND value=${v.was})`;
const right = rows.filter(([, v]) => v.now !== undefined).map((r) => `WHEN ${old(r)} THEN ${r[1].now}`);
const gone = rows.filter(([, v]) => v.now === undefined).map(old);
/** The table of figures as it should be, looked up by the same indexes as before. Only the loader adds the last column. */
const figures = (last: string) => `figures AS NOT MATERIALIZED (SELECT government_id,measure_id,category,period_type,period,
    CASE WHEN ${ours} THEN CASE ${right.join(" ")} ELSE value END ELSE value END value,status,data_through${last}
    FROM main.figures WHERE NOT(${ours} AND (${gone.join(" OR ")})))`;
const views = { loaded: figures(",likely_error"), built: figures("") };
/** A question to the Texas database, asked of that table. Whoever brings a table of the same name gets their own. */
export function seen(sql: string, from: keyof typeof views = "loaded"): string {
  if (!/\b(?:FROM|JOIN)\s+figures\b/i.test(sql)) return sql;
  if (/\bfigures\s+AS\s*(?:NOT\s+)?(?:MATERIALIZED\s*)?\(/i.test(sql)) return sql;
  const begins = /^\s*WITH(\s+RECURSIVE)?\s/i.exec(sql);
  return begins
    ? `WITH${begins[1] ?? ""} ${views[from]},${sql.slice(begins[0].length)}`
    : `WITH ${views[from]} ${sql}`;
}
/** The same bindings in today's words (reworded.ts), with the Texas database behind that. "built" is for the files in build/, which the site's build and its checks read. */
export function corrected<E extends object>(published: E, from?: keyof typeof views): E {
  const env = reworded(published);
  const db = (env as { DB_tx?: D1Database }).DB_tx;
  if (!db) return env;
  const prepare = (sql: string) => db.prepare(seen(sql, from));
  return { ...env, DB_tx: { prepare, batch: (list: D1PreparedStatement[]) => db.batch(list) } };
}

/** The rows of a source's own file, for its page and for what the site counts from them: how many places there are, and which is the middle one. A row
    that was put right has the state's old number as `was`, and one that nobody can settle is left out. */
export const ownRows = <R extends Record<string, string>>(source: string, all: R[]): (R & { was?: string })[] =>
  `${source}/rate` !== MEASURE
    ? all
    : all.flatMap((r) => {
        const f = r.measure === "rate" && r.period === YEAR && !r.category ? fixes[r.place] : undefined;
        if (!f || Number(r.value) !== f.was) return [r];
        return f.now === undefined ? [] : [{ ...r, value: String(f.now), was: r.value }];
      });

const cents = (v: number) => (v < 1 ? `${Math.round(v * 100)} cents` : `$${v.toFixed(2)}`);
const TAIL = " for each $100 of taxable value";
type Line = { say?: { question: string; answer: string } };
/** The one line of a place's card about its taxes. */
export function correctCard<C extends { id: string; squares: { taxes?: Line } }>(card: C): C {
  const v = fixes[card.id];
  const taxes = card.squares.taxes;
  if (!v || taxes?.say?.answer !== cents(v.was) + TAIL || !taxes.say.question.endsWith(YEAR)) return card;
  const { say, ...rest } = taxes;
  const now = v.now === undefined ? rest : { ...rest, say: { ...say, answer: cents(v.now) + TAIL } };
  return { ...card, squares: { ...card.squares, taxes: now } };
}
