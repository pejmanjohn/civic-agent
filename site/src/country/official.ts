/* Which address of an office a person can read. Many numbers come from a file for programs, and such an address opens a screen of code or a download. It never stands under "The
   official page": the office's own page on it does, or else our page about that record, which names the file. No Node, no Astro and no database. */

/** The page that a person can read, for a file that a program reads. Each was opened on the day it was written down here. */
const PAGES: [RegExp, string][] = [
  [/census\.gov\/data\/datasets\/\d{4}\/econ\/local\//, 'https://www.census.gov/programs-surveys/gov-finances.html'],
  [/census\.gov\/data\/datasets\/\d{4}\/econ\/gus\//, 'https://www.census.gov/programs-surveys/gus.html'],
  [/census\.gov\/programs-surveys\/(?:(?:acs|popest)\/data|acs\/summary_file)\//, 'https://data.census.gov/'],
  [/census\.gov\/programs-surveys\/apes\/data/, 'https://www.census.gov/programs-surveys/apes.html'],
  [/nces\.ed\.gov\/ccd\/files/, 'https://nces.ed.gov/ccd/districtsearch/'],
  /* December 27, 2026 */
  [/^https:\/\/portal\.sao\.wa\.gov\/FIT\/api\//, 'https://portal.sao.wa.gov/FIT/'],
  [/^https:\/\/cde\.ucr\.cjis\.gov\/LATEST\/s3\//, 'https://cde.ucr.cjis.gov/'],
  [/^https:\/\/ofm\.wa\.gov\/.*april1.*\.xlsx/, 'https://ofm.wa.gov/data-research/population-demographics/estimates/april-1-official/'],
  [/^https:\/\/apps\.bea\.gov\/regional\/zip\//, 'https://www.bea.gov/data/income-saving/personal-income-by-state'],
  [/^https:\/\/dor\.wa\.gov\/.*Comparative_\d{4}\.xlsx/, 'https://dor.wa.gov/about/statistics-reports/business-and-sales-taxes/comparative-state-and-local-taxes'],
];
/** An address that answers a program, or a file that only one can read. A law can have "api" in its address and be a page all the same. */
export const isCode = (url: string): boolean => !/\.(?:html?|pdf|aspx)(?:$|[?#])/i.test(url) && /\/api\/|\/\/api\.|\/publicAPI\/|\.(?:json|csv|xml|dat|gz|zip)\b|\/time\.series\/|\/signedurl\?|FeatureServer|box_download/i.test(url);
/** A spreadsheet opens, but it is no page. */
export const isSheet = (url: string): boolean => /\.xlsx?\b/i.test(url);
/** The page to offer, or nothing where the office has none that we know. */
export const officialPage = (url: string): string | undefined => PAGES.find(([file]) => file.test(url))?.[1] ?? (isCode(url) ? undefined : url || undefined);
