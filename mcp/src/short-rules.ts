/* A rule of the law in a few words, for the box and for the first line of an answer. The titles in <state>/taxes-rules leave out what
   decides. "$4,000 off county taxes" was $4,000 of the assessed value, and "appeal by July 1" is wrong for whoever has 60 days from a
   letter. So each line here says three things:

   off     What an amount comes off: the bill, the home's value, its assessed or taxed value, one body's tax, an income tax.
   from    The record's own words for it. The test looks for them in places/<state>/taxes-rules/entries.csv, which has the page and
           the day it was read.
   until   The last day it holds, when that isn't the one of the record. `next` has what comes after, with its first day.

   Every amount and date has to stand in the state's rules, too. If their text changes, the title is said again. A line that has run
   out says so, and never stands there as if it were today's. */

import { RETITLED } from "../../site/src/country/titles.ts";
import { countyOf, type Who } from "./counties.ts";
import { byCook, OWN_HOME, type Home } from "./own-home.ts";
import { ALSO, OWN, type Rule } from "./rule-years.ts";

/** What an amount comes off. */
export type Off =
  | "bill" | "value" | "assessed value" | "taxed value" | "one tax" | "paid back" | "income tax" | "put off" | "frozen" | "a rate or a limit" | "a day" | "nothing";
type Say = string | ((who: Who) => string);
export type Version = {
  say: Say;
  /** Its first day, for what comes after the first. */
  day?: string;
  until?: string;
  /** What changes, in one sentence, for the last three months before it. */
  soon?: Say;
};
export type Line = Version & {
  off: Off; from: string; next?: Version[]; /** Worked out here from two amounts of the record. */ made?: string[] };

const usd = (n: number) => "$" + n.toLocaleString("en-US");
const table = (text: string) =>
  Object.fromEntries(
    text
      .replaceAll("\n", "")
      .split(",")
      .map((x) => x.trim().split(" "))
      .map(([county, n]) => [county, +n]),
  ) as Record<string, number>;

/** The highest income for the lower tax, by county: threshold 3 of the Washington State Department of Revenue. Read on December 26, 2026.
    2024 to 2026: https://dor.wa.gov/sites/default/files/2023-08/Income_ThreshTY24-26.pdf
    2027 to 2029: https://dor.wa.gov/taxes-rates/property-tax/senior-citizens-and-people-disabilities-exemption-and-deferred-income-thresholds/income-thresholds-senior-citizen-and-disabled-persons-property-tax-exemption-and-deferral-tax-years */
export const WASHINGTON = [
  {
    taxes: "2026",
    until: "2026-12-31",
    of: table(`adams 41000,asotin 42000,benton 56000,chelan 48000,clallam 46000,clark 62000,columbia 43000,cowlitz 54000,douglas 46000,
ferry 40400,franklin 61000,garfield 47000,grant 46000,grays-harbor 40400,island 54000,jefferson 45000,king 84000,kitsap 65000,
kittitas 43000,klickitat 47000,lewis 48000,lincoln 48000,mason 55000,okanogan 41000,pacific 43000,pend-oreille 40400,pierce 64000,
san-juan 49000,skagit 48000,skamania 58000,snohomish 75000,spokane 50000,stevens 45000,thurston 59000,wahkiakum 48000,
walla-walla 47000,whatcom 52000,whitman 40400,yakima 45000`),
  },
  {
    taxes: "2027 to 2029",
    until: "2029-12-31",
    of: table(`adams 56000,asotin 61000,benton 77000,chelan 68000,clallam 63000,clark 85000,columbia 57000,cowlitz 65000,douglas 64000,
ferry 51000,franklin 67000,garfield 57000,grant 61000,grays-harbor 53000,island 75000,jefferson 71000,king 101000,kitsap 93000,
kittitas 67000,klickitat 62000,lewis 67000,lincoln 51000,mason 70000,okanogan 49000,pacific 58000,pend-oreille 58000,pierce 85000,
san-juan 72000,skagit 78000,skamania 76000,snohomish 91000,spokane 74000,stevens 58000,thurston 83000,wahkiakum 66000,
walla-walla 61000,whatcom 72000,whitman 50000,yakima 62000`),
  },
] as const;

/** So many days from the value notice to appeal, by the county's own page. Each was opened on December 26, 2026. Where a county isn't
    here, its page says no number, or its website lets no program read it, and the answer says what the state says. */
export const DAYS: Record<string, [days: 30 | 60, page: string]> = {
  asotin: [30, "https://www.asotincountywa.gov/m/faq?cat=16"],
  benton: [30, "https://www.bentoncountywa.gov/government/boards_and_commissions/board_of_equalization.php"],
  chelan: [30, "https://co.chelan.wa.us/assessor/pages/appeals"],
  clallam: [30, "https://www.clallamcountywa.gov/675/Board-of-Equalization"],
  clark: [60, "https://clark.wa.gov/internal-services/board-equalization"],
  cowlitz: [30, "https://www.co.cowlitz.wa.us/m/faq?cat=52"],
  douglas: [30, "https://www.douglascountywa.gov/376/Board-of-Equalization"],
  franklin: [30, "https://www.franklincountywa.gov/160/Appeal-of-Valuation"],
  grant: [30, "https://www.grantcountywa.gov/m/faq?cat=18"],
  "grays-harbor": [30, "https://www.graysharbor.us/government/board_of_equalization/index.php"],
  island: [30, "https://www.islandcountywa.gov/289/Appealing-An-Assessed-Valuation"],
  jefferson: [30, "https://www.co.jefferson.wa.us/543/Board-of-Equalization"],
  king: [60, "https://kingcounty.gov/en/independents/governance-and-leadership/government-oversight/board-appeals-equalization/appeal-property-tax"],
  kitsap: [60, "https://www.kitsap.gov/BOC_p/Pages/BOE.aspx"],
  kittitas: [30, "https://www.co.kittitas.wa.us/cds/boe/default.aspx"],
  klickitat: [30, "http://www.klickitatcounty.gov/156/Board-of-Equalization"],
  lewis: [30, "https://lewiscountywa.gov/offices/commissioners/board-of-equalization/"],
  lincoln: [30, "https://www.co.lincoln.wa.us/348/Board-Of-Equalization"],
  mason: [30, "https://www.masoncountywa.gov/departments/board_of_equalization/faqs.php"],
  okanogan: [30, "https://www.okanogancounty.gov/178/Board-of-Equalization"],
  "pend-oreille": [30, "https://www.pendoreille.gov/board-equalization/page/property-assessment-appeals-process"],
  pierce: [60, "https://www.piercecountywa.gov/679/Appeals"],
  "san-juan": [30, "https://www.sanjuancountywa.gov/2100/Appealing-Your-Value"],
  skagit: [30, "https://www.skagitcountywa.gov/government/boards-and-committees/board-of-equalization/"],
  snohomish: [60, "https://snohomishcountywa.gov/134/Board-of-Equalization"],
  stevens: [30, "https://www.stevenscountywa.gov/20837/board-of-equalization"],
  thurston: [60, "https://www.thurstoncountywa.gov/departments/board-equalization/appeal-process"],
  wahkiakum: [60, "https://www.co.wahkiakum.wa.us/405/Helpful-Info-Forms-and-Links"],
  "walla-walla": [30, "https://www.wwcowa.gov/government/commissioners/board_of_equalization.php"],
  whatcom: [30, "https://www.whatcomcounty.us/180/Board-of-Equalization-Appeal-Property-As"],
  whitman: [30, "https://whitmancounty.gov/777/Prior-Assessors-Notices"],
  yakima: [60, "https://www.yakimacounty.us/805/Board-of-Equalization"],
};
/** The other seven, from the state's own list of assessors: https://dor.wa.gov/about/contact-us/county-assessor-and-treasurer-websites */
const ASSESSORS: Record<string, string> = {
  adams: "https://co.adams.wa.us/159/Assessor",
  columbia: "https://columbiaco.com/index.aspx?nid=15",
  ferry: "https://www.ferry-county.com/departments/assessor/index.php",
  garfield: "https://www.co.garfield.wa.us/assessor",
  pacific: "http://www.co.pacific.wa.us/assessor/index.htm",
  skamania: "https://www.skamaniacounty.org/departments-offices/assessment-and-gis",
  spokane: "https://www.spokanecounty.org/219/Assessor",
};

/** Its one county, "king" from wa/king-county. A town in two of them has none. */
const named = (county: string) =>
  county.replace(/(^|-)(\w)/g, (_, dash, c) => (dash ? " " : "") + c.toUpperCase()) + " County";
const oahu = (who: Who) => countyOf(who) === "honolulu";

/** Washington's program for older owners, people who can't work and veterans. What it asks for is called combined disposable income. */
const lower = (heads: [string, string]): Line => {
  const say = (i: 0 | 1) => (who: Who) => {
    const { taxes, of } = WASHINGTON[i];
    const limit = of[countyOf(who)];
    const all = Object.values(of);
    return `${heads[i]} if your “combined disposable income” is ${
      limit
        ? `${usd(limit)} or less. That is ${named(countyOf(who))}’s limit for taxes in ${taxes}`
        : `under your county’s limit, from ${usd(Math.min(...all))} to ${usd(Math.max(...all))} for taxes in ${taxes}`
    }`;
  };
  return {
    off: "bill",
    from: "under your county’s limit",
    say: say(0),
    until: WASHINGTON[0].until,
    next: [
      {
        day: "2027-01-01",
        until: WASHINGTON[1].until,
        say: say(1),
        soon: (who) => {
          const limit = WASHINGTON[1].of[countyOf(who)];
          return limit ? `For taxes in 2027 to 2029 it is ${usd(limit)}` : "For taxes in 2027 to 2029 the limits are higher";
        },
      },
    ],
  };
};
const YEAR = { until: "2026-12-31" };
const NEXT = { day: "2027-01-01" };

export const LINES: Record<string, Line> = {
  ...Object.fromEntries(Object.entries(OWN_HOME).map(([state, line]) => [`${state} own-home`, line])),
  /* At 65 */
  "ak over-65": { off: "value", from: "the first $150,000 of its value is free of local property tax", say: "At 65, the first $150,000 of your home’s value is free of local property tax" },
  "al over-65": { off: "one tax", from: "you pay no state property tax on it", say: "At 65 you stop paying the state’s part of the tax on your home. County, city and school taxes stay" },
  "az over-65": {
    off: "frozen", from: "you can have its taxable value frozen", ...YEAR,
    say: "At 65, after two years in the home, its taxable value can be frozen, if your income over three years averaged $47,712 or less as the only owner, or $59,640 with two or more, for 2026",
    next: [{ ...NEXT, until: "2027-12-31", soon: "For 2027 the limits are $49,392 and $61,740", say: "At 65, after two years in the home, its taxable value can be frozen, if your income over three years averaged $49,392 or less as the only owner, or $61,740 with two or more, for 2027" }],
  },
  "co over-65": { off: "value", from: "half of the first $200,000 of its value isn’t taxed", say: "At 65, after ten years in the home, half of the first $200,000 of its value isn’t taxed" },
  "ct over-65": { off: "bill", from: "up to $1,250 comes off the bill for a couple and up to $1,000 for a single person", say: "At 65, after a year in the state, up to $1,000 off the bill if your income is $46,300 or less, or up to $1,250 for a couple with $56,500 or less" },
  "dc over-65": { off: "bill", from: "your tax is cut by 50 percent", say: "At 65, your property tax is cut in half, if you own at least half of the home and everyone in the household together, without tenants who pay a fair rent under a written lease, had less than $169,050 of income in 2025" },
  "dc disability": { off: "bill", from: "It cuts the tax by 50 percent", say: "With a disability, your property tax is cut in half, if you own half of the home and your household’s income in 2025, without tenants who pay a fair rent under a written lease, was under $169,050" },
  "de over-65": { off: "one tax", from: "half of the regular school property tax on your main home comes off, but never more than $500", say: "At 65, half of your school tax comes off, up to $500" },
  "fl over-65": { off: "value", from: "may take up to $50,000 more off its own tax", say: "At 65, up to $50,000 more of your home’s value can be free of county or city tax, where they chose it and your household income is $38,686 or less for 2026" },
  "ga over-65": { off: "assessed value", from: "$4,000 of your home’s assessed value is free of county taxes", made: ["$76,000"], say: "At 65, $4,000 of your home’s assessed value is free of county taxes, with an income of $10,000 or less. A $200,000 home is assessed at $80,000, so before any other breaks the county taxes $76,000 of it" },
  "ga over-65-school": { off: "assessed value", from: "up to $10,000 of your home’s assessed value is free of school taxes", made: ["$70,000"], say: "From 62, up to $10,000 of your home’s assessed value is free of school taxes, with an income of $10,000 or less. A $200,000 home is assessed at $80,000, so before any other breaks schools tax $70,000 of it" },
  "hi over-65": {
    off: "value", from: "$160,000 of your home’s value isn’t taxed instead of $120,000",
    say: (who) => (oahu(who) ? "On Oahu, $160,000 of your home’s value isn’t taxed at 65, instead of $120,000" : "Your county has its own ages and amounts for older owners, so ask it. On Oahu, $160,000 of a home’s value isn’t taxed at 65"),
    next: [{ day: "2027-07-01", soon: "On Oahu it is $180,000 from July 1, 2027", say: (who) => (oahu(who) ? "On Oahu, $180,000 of your home’s value isn’t taxed at 65, instead of $140,000" : "Your county has its own ages and amounts for older owners, so ask it. On Oahu, $180,000 of a home’s value isn’t taxed at 65") }],
  },
  "ia over-65": { off: "taxed value", from: "another $6,500 of its taxable value isn’t taxed", say: "At 65, another $6,500 of your home’s taxable value isn’t taxed" },
  "id over-65": {
    off: "bill", from: "up to $1,500 can come off your bill", ...YEAR,
    say: "At 65, up to $1,500 off your bill for 2026, if your income in 2025 was $39,130 or less",
    next: [{ ...NEXT, until: "2027-12-31", soon: "For 2027 your income in 2026 can be up to $40,030", say: "At 65, up to $1,500 off your bill for 2027, if your income in 2026 was $40,030 or less" }],
  },
  "il over-65": { off: "assessed value", from: "up to $8,000 more comes off its assessed value in Cook County and counties that touch it, or $5,000 elsewhere", say: (who) => { const at = byCook(who); return `At 65, up to ${at ? (at === "elsewhere" ? "$5,000" : "$8,000") : "$5,000"} more comes off your home’s assessed value${at ? "" : ", or up to $8,000 in Cook County and counties that touch it"}. That isn’t money off the bill`; } },
  "in over-65": { off: "bill", from: "up to $150 comes off for the home you live in", say: "At 65, after a year as the owner, up to $150 off the bill, if your income is $60,000 or less, or $70,000 as a couple" },
  "ks over-65": { off: "paid back", from: "the state pays back 75% of the property tax", say: "At 65 the state pays back 75% of your property tax, if your household income for 2026 was $25,968 or less and the home is worth no more than $350,000" },
  "ky over-65": {
    off: "value", from: "$49,100 of its value isn’t taxed in 2026", ...YEAR,
    say: "At 65, $49,100 of your home’s value isn’t taxed in 2026. A $200,000 home is taxed on $150,900",
    next: [{ ...NEXT, until: "2028-12-31", soon: "From 2027, $52,500 isn’t taxed", say: "At 65, $52,500 of your home’s value isn’t taxed in 2027 and 2028. A $200,000 home is taxed on $147,500" }],
  },
  "la over-65": {
    off: "frozen", from: "its assessed value can be frozen", ...YEAR,
    say: "At 65 your home’s assessed value can be frozen, with an income up to $102,700 for 2026",
    next: [{ ...NEXT, until: "2027-12-31", soon: "From January 1, 2027, your income can be up to $150,000", say: "At 65 your home’s assessed value can be frozen, with an income up to $150,000 in 2027" }],
  },
  "ma over-65": { off: "income tax", from: "you can get a credit on your state income tax return", say: "At 65, a credit on your state income tax when property tax takes more than 10% of your income. Your income and the home’s value have limits" },
  "me over-65": { off: "paid back", from: "you can get up to $2,000 back", say: "At 65, up to $2,000 back from the state when property tax takes more than 4% of your income" },
  "mi over-65": { off: "paid back", from: "the state’s yearly homestead credit counts more for a senior with household resources of $30,000 or less", say: "The state’s yearly credit for homeowners pays back more at 65, with household resources of $30,000 or less. The home’s value has a limit, too" },
  "mn over-65": { off: "put off", from: "the state lends you the rest, with interest", say: "At 65, after five years in the home, you can put off part of the tax as a loan from the state, if your household income is $96,000 or less" },
  "mo over-65": { off: "paid back", from: "you can get back up to $1,550", say: "At 65, up to $1,550 back from the state for 2026, if your household income is $42,200 or less, or $53,800 for a married couple" },
  "ms over-65": { off: "value", from: "That is $75,000 of market value", say: "At 65, the first $75,000 of your home’s market value isn’t taxed" },
  "mt over-65": { off: "paid back", from: "the state can pay back part of your property tax", say: "We found no cut at 65. From 62 the state can pay back part of your property tax, if your household’s income is under $45,000" },
  "nc over-65": {
    off: "value", from: "half of your home’s value isn’t taxed, or $25,000 if that is more", ...YEAR,
    say: "At 65, half of your home’s value isn’t taxed for 2026, if your income in 2025 was $38,800 or less",
    next: [{ ...NEXT, until: "2027-12-31", soon: "For 2027 your income in 2026 can be up to $39,900", say: "At 65, half of your home’s value isn’t taxed for 2027, if your income in 2026 was $39,900 or less" }],
  },
  "nd over-65": { off: "value", from: "the first $200,000 of your home’s value isn’t taxed", say: "At 65, the first $200,000 of your home’s value isn’t taxed with an income up to $40,000. Up to $70,000 it is half the value, at most $100,000" },
  "ne over-65": { off: "value", from: "part or all of your home’s value can be free of tax", say: "At 65, part or all of your home’s value can be tax-free for 2026, with 2025 income under $54,301, or $64,501 as a couple, unless it’s worth far more than others" },
  "nh over-65": { off: "assessed value", from: "part of your home’s assessed value can be free of tax", say: "At 65, part of your home’s assessed value can be free of tax. Your town decides if, how much, and up to what income and savings" },
  "nj over-65": { off: "bill", from: "you can get $250 a year off your bill", say: "At 65, $250 a year off the bill, if your income is $10,000 or less without Social Security" },
  "nm over-65": { off: "frozen", from: "its assessed value can stay where it is", say: "At 65 your home’s assessed value can be frozen for 2026, if your household’s income in 2025 was $44,200 or less" },
  "ny over-65": {
    off: "one tax", from: "the state’s help with school tax is bigger",
    say: "At 65, the state helps more with your school tax in 2026-27, if the owners who live there made $110,750 or less",
    next: [{ day: "2027-07-01", until: "2028-06-30", soon: "For 2027-28 the limit is $113,550", say: "At 65, the state helps more with your school tax in 2027-28, if the owners who live there made $113,550 or less" }],
  },
  "ny over-65-local": { off: "taxed value", from: "may take up to 50% off your home’s taxed value at 65", say: "At 65, up to 50% off your home’s taxed value, where your county, town or school district chose it, and up to the income it sets" },
  "oh over-65": {
    off: "value", from: "you pay no tax on the first $29,700 of your home’s value for 2026", ...YEAR,
    say: "At 65, the first $29,700 of your home’s value isn’t taxed for 2026, if your income in 2025 was $41,000 or less",
    next: [{ ...NEXT, until: "2027-12-31", soon: "For 2027 your income in 2026 can be up to $42,100", say: "At 65, part of your home’s value isn’t taxed for 2027, if your income in 2026 was $42,100 or less. For 2026 it was the first $29,700" }],
  },
  "ok over-65": { off: "frozen", from: "your home’s value for tax is frozen", say: "At 65 your home’s value for tax can be frozen, if your household’s income isn’t above the middle one of your county" },
  "or over-65": { off: "put off", from: "the state can pay your property tax for you", say: "We found no cut at 65. From 62 the state can pay your property tax as a loan, if your household’s income is $70,000 or less for 2026" },
  "pa over-65": { off: "paid back", from: "the state pays back up to $1,000 of last year’s property tax", say: "At 65, the state pays back up to $1,000 of last year’s property tax, if your household income in 2025 was $48,110 or less" },
  "ri over-65": { off: "paid back", from: "the state gives you back part of your property tax, at most $715", say: "At 65, up to $715 of your property tax back from the state, if your household’s income for 2026 is $41,425 or less" },
  "sc over-65": { off: "value", from: "the first $50,000 of your home’s market value isn’t taxed", say: "At 65, after a year in the state, the first $50,000 of your home’s market value isn’t taxed" },
  "sc over-65-extra": { off: "value", from: "another $25,000 of your home’s value isn’t taxed", say: "For 2026 only, another $25,000 of your home’s value isn’t taxed" },
  "sd over-65": { off: "frozen", from: "your home’s value for tax can be frozen", say: "At 65, after five years in the home, its value for tax can be frozen for 2026, if it is worth at most $514,500 and your income was under $56,595 living alone, or $66,885 in a larger household" },
  "tn over-65": { off: "paid back", from: "The state pays back the tax on up to $33,600 of the home’s value", say: "At 65, the state pays back the tax on up to $33,600 of your home’s value for 2026, if your income in 2025 was $38,470 or less" },
  "tx over-65": { off: "value", from: "school districts take $60,000 more off, on top of the $140,000", made: ["$100,000"], say: "At 65, school districts take another $60,000 off your home’s value, on top of $140,000. A $300,000 home is then taxed for schools on $100,000" },
  "ut over-65": { off: "bill", from: "It takes up to $1,412 off, plus the tax on 20 percent of the home’s value", say: "At 67, up to $1,412 off the bill for 2026, and the tax on 20% of your home’s value, if your household income in 2025 was under $44,221" },
  "ut over-65-half": { off: "bill", from: "your county can take off half of the tax, up to $1,412", say: "From 67 your county can also take off half of the tax, up to $1,412 for 2026, if your income in 2025 was under $44,221" },
  "wa over-65": lower(["At 61, a lower tax", "At 61, a lower tax"]),
  "wi over-65": { off: "paid back", from: "The homestead credit is for owners with a household income under $24,680 in 2026", say: "At 62, the state’s homestead credit pays you up to $1,168, if your household income is under $24,680 in 2026" },
  "wv over-65": { off: "assessed value", from: "$20,000 comes off its assessed value", made: ["$100,000"], say: "At 65, $20,000 comes off your home’s assessed value. A $200,000 home is assessed at $120,000, and then taxed on $100,000" },
  "wy over-65": { off: "value", from: "At 65, half of your home’s value may not be taxed", say: "At 65, half of the first $3,000,000 of your home’s value isn’t taxed, if you paid property tax on a home in Wyoming for 25 years" },

  /* The home somebody lives in has a table of its own, own-home.ts. Here is what a state gives beside it. */

  "ga own-home-grant": { off: "assessed value", from: "the state also pays for $18,000 off the assessed value", say: "For 2026 only, the state pays for $18,000 off your home’s assessed value" },

  "hi own-home-maui": { off: "value", from: "$300,000 of the value isn’t taxed if you live in the home you own", say: "In Maui County, $300,000 of your home’s value isn’t taxed if you live there" },

  "in own-home-credit": { off: "bill", from: "10% of your bill comes off, up to $300", say: "10% of your bill comes off, up to $300" },

  "in coming-over-65": { off: "assessed value", from: "the second grows to 52% of the rest", say: RETITLED["in coming-over-65"].say },
  "ia coming-yearly-rise": { off: "taxed value", from: "the $20,000 limit on the 10% break", say: RETITLED["ia coming-yearly-rise"].say },
  "ky coming-own-home": { off: "value", from: "$52,500 of your home’s value won’t be taxed if you are 65 or older", say: RETITLED["ky coming-own-home"].say },
  "me coming-own-home": { off: "value", from: "the break for living in your own home is up to $25,000 in one amount", say: RETITLED["me coming-own-home"].say },
  "me coming-veterans": { off: "value", from: "This is on top of the $25,000", say: "From April 2027 up to $50,000 more of a home’s value isn’t taxed for disabled veterans" },
  "ct coming-own-home": { off: "value", from: "a town may leave $50,000 untaxed", say: "From October 1, 2027 a town can leave $50,000 of a home’s value untaxed for whoever lives in it" },
  "oh coming-over-65": { off: "bill", from: "It counts for the same taxes as today: older levies", say: RETITLED["oh coming-over-65"].say },
  "oh own-home-all-houses": { off: "bill", from: "Every house also gets 7.5% off the same taxes for 2026", say: "Every house gets another 7.5% off the same part of the bill for tax year 2026. It gets smaller each year and ends in 2029" },
  "wv over-65-when": { off: "a day", from: "File with your county assessor after July 1 and by December 1", say: "When to apply for the break at 65: after July 1 and by December 1" },
  "pr own-home-when": { off: "a day", from: "Send form AS-38 to CRIM by January 31", say: "When to ask for the break for the home you live in: by January 31" },

  "ok own-home-low-income": { off: "assessed value", from: "another $1,000 comes off the assessed value of your home", say: "Another $1,000 comes off your home’s assessed value, with a household income of $30,000 or less" },
  "ut coming-value-taxed": { off: "value", from: "didn’t have the 45% off the year before", say: RETITLED["ut coming-value-taxed"].say },

  /* With a disability */
  "hi disability": { off: "value", from: "$25,000 of your property’s value isn’t taxed", say: "On Oahu, another $25,000 of your property’s value isn’t taxed with some disabilities. The other counties have their own rules" },
  "in disability": { off: "bill", from: "$125 comes off the bill", say: "$125 off the bill if you are blind, or have a disability that keeps you from working" },
  "ky disability": {
    off: "value", from: "$49,100 of the value of the home you live in isn’t taxed in 2026", ...YEAR,
    say: "If you are totally disabled, $49,100 of your home’s value isn’t taxed in 2026",
    next: [{ ...NEXT, until: "2028-12-31", soon: "From 2027, $52,500 isn’t taxed", say: "If you are totally disabled, $52,500 of your home’s value isn’t taxed in 2027 and 2028" }],
  },
  "ma disability": { off: "bill", from: "$437.50 or a little more comes off your bill", say: "$437.50 off the bill if you are legally blind" },
  "md disability": { off: "assessed value", from: "$40,000 of its assessed value isn’t taxed", say: "$40,000 of your home’s assessed value isn’t taxed if you are legally blind" },
  "me disability": {
    off: "value", from: "$4,000 of the value of the home you live in isn’t taxed",
    say: "$4,000 of your home’s value isn’t taxed if you are legally blind",
    next: [{ day: "2027-04-01", soon: "From April 1, 2027 it is up to $5,000", say: "Up to $5,000 more of your home’s value isn’t taxed if you are legally blind" }],
  },
  "nc disability": {
    off: "value", from: "half of your home’s value isn’t taxed, or $25,000 if that is more", ...YEAR,
    say: "If you are fully disabled, half of your home’s value isn’t taxed for 2026, if your income in 2025 was $38,800 or less",
    next: [{ ...NEXT, until: "2027-12-31", soon: "For 2027 your income in 2026 can be up to $39,900", say: "If you are fully disabled, half of your home’s value isn’t taxed for 2027, if your income in 2026 was $39,900 or less" }],
  },
  "nj disability": { off: "bill", from: "you can get $250 a year off the bill", say: "$250 a year off the bill with a disability, if your income is very low" },
  "ny disability": { off: "taxed value", from: "may take up to 50% off your home’s taxed value", say: "With a disability and a low income, up to 50% off your home’s taxed value, where your county, town or school district chose it" },
  "oh disability": {
    off: "value", from: "you pay no tax on the first $29,700 of your home’s value for 2026", ...YEAR,
    say: "If you are fully disabled, the first $29,700 of your home’s value isn’t taxed for 2026, if your income in 2025 was $41,000 or less",
    next: [{ ...NEXT, until: "2027-12-31", soon: "For 2027 your income in 2026 can be up to $42,100", say: "If you are fully disabled, part of your home’s value isn’t taxed for 2027, if your income in 2026 was $42,100 or less. For 2026 it was the first $29,700" }],
  },
  "ri disability-blind": { off: "value", from: "$6,000 of your home’s value isn’t taxed in most places", say: "$6,000 of your home’s value isn’t taxed in most places if you are legally blind" },
  "sc disability": { off: "value", from: "the first $50,000 of your home’s market value isn’t taxed", say: "The first $50,000 of your home’s market value isn’t taxed if you are fully disabled or legally blind" },
  "tx disability": { off: "value", from: "School districts take $60,000 more off", say: "With a disability, school districts take another $60,000 off your home’s value, and your school tax stops going up" },
  "wa disability": lower(["If a disability keeps you from working, a lower tax", "If a disability keeps you from working, a lower tax"]),

  /* Veterans */
  "ak veterans": { off: "value", from: "the first $150,000 of the value of the home you own and live in is free of local property tax", say: "For veterans rated 50% or more, the first $150,000 of your home’s value is free of local property tax" },
  "co veterans": { off: "value", from: "half of the first $200,000 of your main home’s value isn’t taxed", say: "For veterans rated 100%, half of the first $200,000 of your home’s value isn’t taxed" },
  "ia veterans-other": { off: "taxed value", from: "$4,000 of your home’s taxable value isn’t taxed", say: "For other veterans, $4,000 of your home’s taxable value isn’t taxed" },
  "id veterans": { off: "bill", from: "up to $1,500 comes off the tax on the home you live in", say: "For veterans rated 100%, up to $1,500 off the bill for the home you live in" },
  "il veterans": { off: "assessed value", from: "decides what comes off your home’s assessed value", say: "For disabled veterans, $2,500 to $250,000 comes off the home’s assessed value, by the VA rating" },
  "in veterans-credit": { off: "bill", from: "$350 comes off your bill", say: "$350 or $250 off the bill for other disabled veterans, by service and age" },
  "la veterans": { off: "assessed value", from: "$2,500 more of your home’s assessed value isn’t taxed", say: "From a VA rating of 50%, another $2,500 of your home’s assessed value isn’t taxed. From 70% it is $4,500, and at 100% nearly all of it" },
  "ma veterans": { off: "bill", from: "at least $400 comes off the bill for the home you live in", say: "For disabled veterans who lived in the state for two years, or before they served, at least $400 off the bill, and at least $1,000 with a rating of 100%" },
  "me veterans": {
    off: "value", from: "$6,000 of your home’s value isn’t taxed",
    say: "For many veterans, $6,000 of your home’s value isn’t taxed",
    next: [{ day: "2027-04-01", soon: "New amounts start on April 1, 2027", say: "For veterans, another $5,000 of your home’s value isn’t taxed, $6,000 from age 62, and up to $50,000 with a rating of 100%" }],
  },
  "nc veterans": { off: "value", from: "the first $45,000 of your home’s value isn’t taxed", say: "For veterans fully disabled from service, the first $45,000 of your home’s value isn’t taxed" },
  "nh veterans-disabled": { off: "bill", from: "you get $700 off the tax on the home you live in", say: "For veterans with a total disability, $700 off the tax on their home, or more where the town chose it" },
  "nj veterans-deduction": { off: "bill", from: "you can get $250 a year off your property tax", say: "$250 a year off the bill for other veterans" },
  "nm veterans": { off: "taxed value", from: "at least $10,000 of your home’s taxable value isn’t taxed", say: "For every veteran, at least $10,000 of your home’s taxable value isn’t taxed" },
  "nm veterans-disabled": { off: "taxed value", from: "your rating is the share of your home’s taxable value that isn’t taxed", say: "With a permanent disability from service, your rating is the share of your home’s taxable value that isn’t taxed" },
  "nv veterans": { off: "assessed value", from: "part of your home’s assessed value isn’t taxed", say: "For veterans rated 60% or more, $18,200 to $36,400 of your home’s assessed value isn’t taxed" },
  "oh veterans": { off: "value", from: "you pay no tax on the first $59,400 of your home’s value for 2026", say: "For veterans 100% disabled from service, the first $59,400 of your home’s value isn’t taxed for 2026" },
  "or veterans": { off: "taxed value", from: "$27,092 comes off your home’s taxed value", say: "For veterans rated 40% or more, $27,092 comes off your home’s taxed value, or $32,512 if the disability is from service" },
  "pr veterans": { off: "assessed value", from: "Any veteran gets up to $5,000 off the assessed value", say: "For veterans, up to $5,000 more off the assessed value of the main home" },
  "pr veterans-disabled": { off: "assessed value", from: "the first $50,000 of assessed value isn’t taxed", say: "For veterans rated 50% or more, the first $50,000 of the home’s assessed value isn’t taxed" },
  "sd veterans": { off: "value", from: "the first $200,000 of your home’s value isn’t taxed", say: "For veterans fully disabled from service, the first $200,000 of your home’s value isn’t taxed" },
  "wa veterans": lower(["For veterans rated 80% or more, a lower tax", "For veterans rated 40% or more, a lower tax"]),

  /* Whoever says the value is wrong. Where the state's law sets the day for everybody, its title stands. These are the ones where a
     county or a town decides, or where the day also runs from a letter. */
  "co appeal": { off: "a day", from: "From 2027 it is June 1", ...YEAR, say: "Protest to your county assessor by June 8, and from 2027 by June 1", next: [{ ...NEXT, say: "Protest to your county assessor by June 1" }] },
  "ct appeal": { off: "a day", from: "in some years a town gets more time and the date moves", say: "Appeal in writing by February 20. In some years a town gets more time, so ask yours which day counts" },
  "hi appeal": { off: "a day", from: "Other counties have other dates", say: (who) => (oahu(who) ? "On Oahu you can appeal from December 15 to January 15" : "Your county has its own dates to appeal, and your notice says which. On Oahu it is December 15 to January 15") },
  "nj appeal": {
    off: "a day", from: "In Burlington, Gloucester and Monmouth counties the last day is January 15",
    say: (who) =>
      /^(?:burlington|gloucester|monmouth)$/.test(countyOf(who))
        ? `Appeal to the county tax board by January 15. That is the day in ${named(countyOf(who))}`
        : "Appeal to the county tax board by April 1, or by May 1 if your town has just renewed all values",
  },
  "de appeal": {
    off: "a day", from: "In New Castle County, write to the Board of Assessment Review before March 15",
    say: (who) =>
      countyOf(who) === "new-castle"
        ? "In New Castle County, write to the Board of Assessment Review before March 15"
        : countyOf(who)
          ? "The board of your county hears appeals from March 1 to May 31, so ask there early in the year how to file"
          : "The day depends on your county. In New Castle County it is before March 15. The boards of the other two hear appeals from March 1 to May 31",
  },
  "la appeal": {
    off: "a day", from: "from July 15 to August 15 in New Orleans",
    say: (who) =>
      who.id === "la/new-orleans" || countyOf(who) === "orleans-parish"
        ? "In New Orleans the lists are open from July 15 to August 15. Check your value and talk to the assessor then"
        : "The lists are open for 15 days between August 15 and September 15. Check your value and talk to the assessor then",
  },
  "nc appeal": { off: "a day", from: "It starts between the first Monday in April and the first Monday in May", say: "Ask the county board of equalization in spring, before it closes. Each county has its own day" },
  "oh appeal": { off: "a day", from: "If the first half of the tax is due later than that, you have until then", say: "File a complaint by March 31, or by the day the first half of the tax is due, if that is later" },
  "pa appeal": { off: "a day", from: "Counties may set an earlier date, from August 1 on", say: "Each county sets its last day to appeal, between August 1 and September 1. Ask your county’s assessment office which one counts" },
  "tx appeal": { off: "a day", from: "within 30 days of when the notice was mailed, whichever is later", say: "The appraisal district sets the value. Protest by May 15, or within 30 days of when your notice was mailed, whichever is later" },
  "ut appeal": { off: "a day", from: "within 45 days of the notice, whichever is later", say: "The county assessor sets the value. Appeal by September 15, or within 45 days of your notice, whichever is later" },
  "wa appeal": {
    off: "a day", from: "Some counties give you 60 days",
    say: (who) => {
      const own = DAYS[countyOf(who)];
      return own
        ? `The county assessor sets the value. Appeal by July 1, or within ${own[0]} days of your value notice, whichever is later. That is ${named(countyOf(who))}’s own rule`
        : "The county assessor sets the value. Appeal by July 1, or within 30 days of your value notice, or up to 60 in some counties. Your notice says which, so look there or ask your county";
    },
  },
};

const facts =
  /\$\d[\d,.]*\d|\b\d[\d.]*%|\b\d+ days\b|\b(?:January|February|March|April|May|June|July|August|September|October|November|December) \d+\b/g;
const plain = (text: string) => text.replaceAll(" percent", "%");
const said = (say: Say, who: Who) => (typeof say === "string" ? say : say(who));
const homeOf = (rule: Rule, place: Who) => (rule.id === "own-home" ? OWN_HOME[place.id.split("/")[0]] : undefined);
const before = (day: string, days: number) => new Date(Date.parse(day) - days * 86_400_000).toISOString().slice(0, 10);

/** What to say for a rule in a few words on one day. `all` are the state's rules, where the text of another one can hold the amount. */
export function shortOf(rule: Rule, place: Who, all: Rule[], today = new Date().toISOString().slice(0, 10)): string {
  const state = place.id.split("/")[0];
  const here = OWN[`${state} ${rule.id}`]?.(place);
  if (here) return here.say;
  const line = LINES[`${state} ${rule.id}`];
  const text = plain(all.map((r) => `${r.title} ${r.text}`).join(" "));
  // The county's own limits and days stand in the lists above, and the state's text names only the highest and the lowest.
  const own = state === "wa" ? WASHINGTON.flatMap(({ of }) => [...Object.values(of).map(usd)]) : [];
  const home = homeOf(rule, place);
  const law = plain([...(home?.law ?? []), ...(home?.more ?? []).flatMap((l) => l.law)].join(" "));
  const known = (words: string) =>
    (words.match(facts) ?? []).every((x) => text.includes(x) || own.includes(x) || law.includes(x) || !!line?.made?.includes(x));
  const versions: Version[] = line
    ? [{ ...line, until: line.until ?? rule.until }, ...(line.next ?? [])]
    : [{ say: rule.title, until: rule.until }];
  const at = versions.findLastIndex((v) => !v.day || v.day <= today);
  const [now, next] = [versions[at], versions[at + 1]];
  const words = said(now.say, place);
  if (line && !known(words)) return rule.title;
  const soon = next?.soon && today >= before(next.day!, 92) ? said(next.soon, place) : "";
  // It has run out, and nobody has brought the new one. Only what names an amount can have run out. A credit for 2026 is claimed in
  // spring 2027, so the old year keeps its name and isn't called over.
  if (now.until && now.until < today && plain(words).replace(/\b(?:rated|rating of) \d+%/g, "").match(facts)) {
    const year = now.until.slice(0, 4);
    const after = `${+year + 1}`;
    return `${words}${/[.!?]$/.test(words) ? "" : "."} ${
      new RegExp(`${year} only`).test(words)
        ? `We don’t know yet if it is there for ${after}`
        : words.includes(year)
          ? `We don’t have the numbers for ${after} yet`
          : `Those numbers are for ${year}, and we don’t have the ones for ${after} yet`
    }`;
  }
  return soon && known(soon) ? `${words}. ${soon}` : words;
}
/** What comes right under the headline about one's own home: who gets it, and what to do. Nothing where the record has changed since. */
export function thenOf(rule: Rule, place: Who, all: Rule[], today: string): { steps?: { what: string; say: string }[]; then: string } | undefined {
  const home = homeOf(rule, place);
  if (!home) return;
  const now = [home, ...(home.next ?? [])].findLast((v) => !v.day || v.day <= today)!;
  const steps = now.steps ?? home.steps;
  // The headline has gone back to the title of the record, because an amount of ours isn't in it any more.
  if (shortOf(rule, place, all, today) === rule.title && said(now.say, place) !== rule.title) return;
  return {
    steps: steps && [
      { what: "Own it and live there", say: said(steps.lives, place) },
      { what: "Apply", say: said(steps.apply, place) },
      { what: "How often", say: said(steps.again, place) },
    ],
    then: said(now.then ?? home.then, place),
  };
}
/** The same in one piece, for whoever reads only text. */
export const inOne = ({ steps = [], then }: { steps?: { what: string; say: string }[]; then: string }) => [...steps.map((s) => `${s.what}: ${s.say}`), then].join(" ");
const appeals = (rule: Rule, place: Who) => (place.id.startsWith("wa") && rule.id === "appeal" ? countyOf(place) : "");
/** The rule at length. Washington's text only knows that some counties give 60 days. */
export function textOf(rule: Rule, place: Who, all: Rule[] = [rule], today = new Date().toISOString().slice(0, 10)): string {
  const here = OWN[`${place.id.split("/")[0]} ${rule.id}`]?.(place);
  if (here) return here.text;
  // A place with a rule of its own never hears the state's.
  if (homeOf(rule, place)?.page?.(place)) {
    const then = thenOf(rule, place, all, today);
    return `${shortOf(rule, place, all, today)}. ${then ? inOne(then) : ""}`.trim();
  }
  const county = appeals(rule, place);
  const [own, office] = [DAYS[county], ASSESSORS[county]];
  return own
    ? rule.text.replace(
        /within 30 days of the date on your value notice, whichever is later\. Some counties give you 60 days\./,
        `within ${own[0]} days of the date on your value notice, whichever is later. ${own[0] === 60 ? "Most counties give 30" : "Some counties give 60"}.`,
      )
    : office
      ? `${rule.text} Ask ${named(county)}’s assessor: ${office.replace(/^https?:\/\//, "")}`
      : [rule.text, ALSO[`${place.id.split("/")[0]} ${rule.id}`]?.(place)].filter(Boolean).join(" ");
}
/** The county's own page, where that is what the answer stands on. */
export function pageOf(rule: Rule, place: Who): { url: string; by: string } | undefined {
  const here = OWN[`${place.id.split("/")[0]} ${rule.id}`]?.(place);
  if (here) return here.page;
  const local = homeOf(rule, place)?.page?.(place);
  if (local) return local;
  const county = appeals(rule, place);
  return DAYS[county] && { url: DAYS[county][1], by: named(county) };
}
