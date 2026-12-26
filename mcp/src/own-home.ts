/* The break for the home that somebody owns and lives in, for all 50 states, the District and Puerto Rico, to be read from top to bottom.

   say        The headline of /ask/home-tax-own. Its main limit is in it: a value from which it gets smaller, an income, years or months of
              living there, one city. Where that is too much for a headline, it names no amount.
   steps      Right under it, one short line each: on which day somebody has to own the home and live there, until when to apply, and if
              once or every year. Whoever misses one of them gets less, or nothing.
   then       What else decides who gets it, and how much. It never says the headline again. An example stands once.
   law, at    The words that show it, and the page they are on. They stand in places/<state>/taxes-rules/proof.json, too, where the engine
              looks for them on that page. `read` is there where they don't: then somebody read the page on that day.
   page       A place with a rule of its own hears that one, with its own page, and never the state's.
   more       What the record doesn't have, each with the page where it was read.
   off, from  As in short-rules.ts, which takes these lines in. So are `until`, `next` and `made`. */

import { countyOf, within, type Who } from "./counties.ts";
import type { Line, Version } from "./short-rules.ts";

type Said = string | ((who: Who) => string);
type Page = { url: string; by: string };
type Steps = { lives: Said; apply: Said; again: Said };
export type Home = Omit<Line, "next"> & {
  /** The three that decide if somebody gets it, one short line each under the headline. Where nobody has to apply it says so, and where a
      county or a town names the day it says whom to ask. They are missing only where we found no break at all. */
  steps?: Steps;
  then: Said;
  next?: (Version & { then?: Said; steps?: Steps })[];
  law: string[];
  at: string;
  read?: string;
  page?: (who: Who) => Page | undefined;
  /** What isn't in the state's record: a place's own rule, or a day. */
  more?: { of: string; law: string[]; at: string; read: string }[];
};

const philadelphia = (who: Who) => who.id === "pa/philadelphia" || within(who, ["philadelphia"]);
const newOrleans = (who: Who) => who.id === "la/new-orleans" || within(who, ["orleans-parish"]);
const island = (who: Who) => (who.kind === "state" ? "" : countyOf(who));

/** The most that comes off in Illinois, where the county is known. The law only says "contiguous", and the Department of Revenue names the
    five: "$8,000 is counties contiguous to Cook County (DuPage, Kane, Lake, McHenry, Will)". PTAX-1-BR of April 2026, page 122:
    https://tax.illinois.gov/content/dam/soi/en/web/tax/localgovernments/property/documents/ptax-1-br.pdf */
export const byCook = (who: Who): "cook" | "beside" | "elsewhere" | undefined => {
  // A school district can lie in two counties and names one.
  const county = who.kind === "county" || (who.county && ["city", "town"].includes(who.kind)) ? countyOf(who) : "";
  return !county ? undefined : county === "cook" ? "cook" : ["dupage", "kane", "lake", "mchenry", "will"].includes(county) ? "beside" : "elsewhere";
};
const illinois = (who: Who) => {
  const at = byCook(who);
  return at && { cook: "$10,000", beside: "$8,000", elsewhere: "$6,000" }[at];
};

export const OWN_HOME: Record<string, Home> = {
  ak: {
    off: "nothing", from: "We found no statewide break for living in your own home",
    say: "Some cities and boroughs have a break for the home you live in. We found none from the state",
    steps: { lives: "Your city or borough says.", apply: "Your city or borough names the last day. Ask its assessor.", again: "Ask there, too." },
    then: "Where voters agreed, up to $75,000 of a home’s value can be free of tax, and more as the cost of living goes up.",
    law: ["by ordinance ratified by the voters at an election", "may not exceed the assessed value of $75,000 for any one residence"],
    at: "https://www.akleg.gov/basis/statutes.asp?media=print&secStart=29.45.050&secEnd=29.45.050",
  },
  al: {
    off: "assessed value", from: "$4,000 of its assessed value is free of state property tax",
    say: "If you live there, $4,000 of your home’s assessed value is free of state property tax, and up to $2,000 of it is free of county tax",
    steps: { lives: "On October 1.", apply: "Between October 1 and December 31 for the tax of that year, at your county office. Later it counts for the next one.", again: "Ask there if it stays for the years after." },
    then: "Assessed value is a tenth of market value. County school tax still applies. From 65 on you pay no state property tax at all.",
    law: ["$4,000 assessed value state and $2,000 assessed value county", "Visit your local county office to apply for a homestead exemption"],
    at: "https://www.revenue.alabama.gov/property-tax/homestead-exemptions/",
    more: [{ of: "the day", law: ["as of the October 1 lien date", "between October 1 and December 31 for the exemption to be applied for the current year"], at: "https://admincode.legislature.state.al.us/api/rule/810-4-1-.23", read: "2026-12-26" }],
  },
  ar: {
    off: "bill", from: "a credit of up to $675 comes off the property tax for 2026, which you pay in 2027",
    say: "Up to $675 off the bill for the home you live in, for the tax of 2026 that you pay in 2027",
    steps: { lives: "Before January 1 of the year of the bill. For the bill of 2027 that is before January 1, 2027.", apply: "By October 15, 2027, with your county assessor. By then you also have to show that you live there.", again: "Once. It stays until you move." },
    then: "It is never more than the tax.",
    law: ["a homestead property tax credit of up to $675 per year", "Homeowners must apply for the credit with their County Assessor"],
    at: "https://www.arkleg.state.ar.us/Home/FTPDocument?path=%2FAssembly%2FMeeting+Attachments%2F000%2F27925%2FExhibit+H.08.b+-+DFA+-+ACD+-+2026+Annual+Report.pdf",
    more: [{ of: "the days", law: ["on or before October 15th of the year after the assessment"], at: "https://www.dfa.arkansas.gov/wp-content/uploads/faqs-2023.pdf", read: "2026-12-26" }],
  },
  az: {
    off: "one tax", from: "the state pays part of your basic school tax, up to $600 a year",
    say: "The state pays part of the school tax on the home you live in, up to $600 a year",
    steps: { lives: "Your county must have it listed as your main home.", apply: "You don’t have to apply.", again: "It comes off the bill by itself." },
    then: "Ask your county assessor how yours is listed. A rental doesn’t get it.",
    law: ["Fifty percent beginning from and after December 31, 2021", "shall not exceed $600"],
    at: "https://www.azleg.gov/ars/15/00972.htm",
  },
  ca: {
    off: "taxed value", from: "$7,000 of its taxable value isn’t taxed",
    say: "If you live there, $7,000 of your home’s taxable value isn’t taxed. That saves about $70 a year",
    steps: { lives: "On January 1.", apply: "By February 15, with your county assessor, to get all of it that year.", again: "Once. It stays until you sell or move out." },
    then: "When you move out, you have to tell the assessor.",
    law: ["The maximum exemption is $7,000 of the full value of the property", "occupied as the owner's principal place of residence"],
    at: "https://www.boe.ca.gov/proptaxes/homeexem.htm",
  },
  co: {
    off: "nothing", from: "We found no break that is only for people who live in their own home",
    say: "We found no break just for living in your own home",
    then: "But 10% comes off the value of a home for local taxes, at most $70,000 for 2026, also off a rented one. You don’t have to ask for it. School taxes count the full value.",
    law: ["The subtraction is equal to 10 percent of the actual value of the property, up to $70,000"],
    at: "https://content.leg.colorado.gov/sites/default/files/2026-12/dec2026-forecast-for-web-accessible.pdf",
  },
  ct: {
    off: "assessed value", from: "Your town may leave between 5% and 35% of the assessed value untaxed",
    say: "Only some towns give one, for homes of one or two units. There, 5% to 35% of the assessed value isn’t taxed if you live there",
    steps: { lives: "Your town says.", apply: "Your town names the last day. Ask its assessor.", again: "Ask there, too." },
    then: "A town can also ask how long you have lived there, or leave out homes of a high value. If you paid property tax on your main home, you can take up to $300 off your Connecticut income tax. It gets smaller as income goes up, and above a limit there is none.",
    law: ["Municipalities may exempt between 5% and 35% of the assessed value of owner-occupied single- family homes and duplexes"],
    at: "https://www.cga.ct.gov/2026/rpt/pdf/2026-R-0001.pdf",
  },
  dc: {
    off: "assessed value", from: "This takes $95,100 off your home’s assessed value for tax year 2027 and saves you $808.35",
    say: "If you live there, up to $95,100 of your home’s assessed value isn’t taxed in tax year 2027. You get all of it if you apply by March 31, and that saves $808.35",
    steps: { lives: "When you hand in the form.", apply: "October 1 to March 31 for all of it. From April 1 to September 30 you get half in the first year.", again: "Once. It counts for the years after, too." },
    then: "You can claim only one home. With a low income you can also get up to $1,425 back on your D.C. income tax.",
    law: ["reduces your real property's assessed value by $95,100.00 for tax year 2027", "This saves you $808.35 on your annual real property tax bill"],
    at: "https://otr.cfo.dc.gov/page/real-property-tax-reliefs-credits-and-deductions",
    more: [{ of: "the day", law: ["The property must be the principal residence (domicile) of the owner/applicant"], at: "https://otr.cfo.dc.gov/page/real-property-tax-reliefs-credits-and-deductions", read: "2026-12-26" }, { of: "once", law: ["the property will receive the Homestead Deduction for the entire tax year (and for all tax years in the future"], at: "https://otr.cfo.dc.gov/page/real-property-tax-reliefs-credits-and-deductions", read: "2026-12-26" }],
  },
  de: {
    off: "nothing", from: "We found no statewide property tax break just for living in the home you own",
    say: "We found no statewide break for living in your own home",
    then: "The breaks are for people 65 or older, for some veterans, and for people with a disability in the counties that offer one.",
    law: ["Homeowners age 65 or over are eligible for a tax credit"],
    at: "https://finance.delaware.gov/senior-relief/",
  },
  fl: {
    off: "value", from: "$25,000 of its value isn’t taxed", until: "2026-12-31",
    say: "If you live there, the first $25,000 of your home’s value isn’t taxed. In 2026 up to $26,411 of the value above $50,000 isn’t either, outside school taxes",
    steps: { lives: "On January 1.", apply: "By March 1, with your county property appraiser.", again: "Once. It ends when you move out or sell." },
    then: "For 2027 it is the first $150,000 outside school taxes, and $250,000 for 2028. Whoever moves to Florida after December 31, 2026 gets up to $50,000 until the fifth year of their exemption.",
    next: [
      {
        day: "2027-01-01", until: "2027-12-31",
        say: "If you lived in Florida by the end of 2026, the first $150,000 of your home’s value is free of all but school taxes in 2027, and $250,000 in 2028",
        then: "School taxes leave out $25,000. If you move to Florida after December 31, 2026, it is up to $50,000 until the fifth year of your exemption.",
      },
      {
        day: "2028-01-01", until: "2028-12-31",
        say: "If you lived in Florida by the end of 2026, the first $250,000 of your home’s value is free of all but school taxes in 2028",
        then: "School taxes leave out $25,000. If you moved to Florida after December 31, 2026, it is up to $50,000 until the fifth year of your exemption.",
      },
    ],
    law: [
      "an additional exemption of up to $25,000 on the assessed valuation greater than $50,000 for all levies other than school district levies",
      "exempting assessed value up to $150,000 in 2027 and up to $250,000 in 2028", "individuals who are not Florida residents as of December 31, 2026",
      "with eligibility for the increased exemption beginning with the fifth year of exemption",
    ],
    at: "https://floridarevenue.com/property/Documents/PTO_BUL_26-21.pdf",
  },
  ga: {
    off: "assessed value", from: "$2,000 of its assessed value is free of most county and county school taxes",
    say: "If you live there, $2,000 of your home’s assessed value is free of most county and county school taxes",
    steps: { lives: "On January 1.", apply: "By April 1, or before your 45 days to appeal the value end.", again: "Once." },
    then: "Many counties give more. For 2026 the state also pays for $18,000 off the assessed value, and that is on the bill by itself.",
    next: [
      {
        day: "2027-01-01",
        say: "If you live there, $2,000 of your home’s assessed value is free of most county and county school taxes",
        then: "Many counties give more.",
      },
    ],
    law: ["may be granted a $2,000 exemption from county and school taxes", "deducted from the 40% assessed value of the homestead", "up to the end of their 45-day window to appeal their notice of assessment"],
    at: "https://dor.georgia.gov/property-tax-homestead-exemptions",
  },
  hi: {
    off: "value", from: "$120,000 of its value isn’t taxed", until: "2027-06-30",
    say: (who) =>
      ({
        honolulu: "On Oahu, $120,000 of your home’s value isn’t taxed if you live there, or $160,000 from 65",
        maui: "In Maui County, $300,000 of your home’s value isn’t taxed if you live there, and the home gets a lower rate",
        kauai: "Kauai has a home exemption of its own. We don’t have its amount, so ask the county",
        hawaii: "Hawaii County has a home exemption of its own. We don’t have its amount, so ask the county",
      })[island(who)] ?? "Each county has its own amount for the home you live in. On Oahu $120,000 of the value isn’t taxed, and in Maui County $300,000",
    steps: {
      lives: (who) =>
        ({
          honolulu: "On October 1.",
          maui: "More than 270 days of the year. You also need a Hawaii tax return as a resident, with that address.",
          kauai: "The county says.", hawaii: "The county says.",
        })[island(who)] ?? "Each county says.",
      apply: (who) =>
        ({
          honolulu: "By September 30, for the tax year that starts the next July 1.",
          maui: "By December 31, for the tax year that starts the next July 1.",
          kauai: "The county names the last day, so ask.", hawaii: "The county names the last day, so ask.",
        })[island(who)] ?? "By September 30 on Oahu and December 31 on Maui, for the tax year that starts the next July 1.",
      again: (who) =>
        ({ honolulu: "Once.", maui: "Once. For the credit below every year.", kauai: "Ask there, too.", hawaii: "Ask there, too." })[island(who)] ?? "Once on Oahu and on Maui.",
    },
    then: (who) =>
      ({
        honolulu: "That is for the tax year from July 2026 to June 2027. From July 1, 2027 it is $140,000, or $180,000 from 65. With an income up to $80,000 you can also get money off if the tax is more than 3 percent of it.",
        maui: "If the tax is more than 2 percent of your income, and that is $126,000 or less, there is a credit as well. For that you need the home exemption in 5 of the last 6 years, or in 15 of the last 20.",
        kauai: "Kauai also has a credit if the tax is high for your income.",
        hawaii: "It has to be your main home.",
      })[island(who)] ?? "Kauai and the Big Island have a home exemption, too. From 65 it is $160,000 on Oahu.",
    next: [
      {
        day: "2027-07-01",
        say: (who) =>
          ({
            honolulu: "On Oahu, $140,000 of your home’s value isn’t taxed if you live there, or $180,000 from 65",
            maui: "In Maui County, $300,000 of your home’s value isn’t taxed if you live there, and the home gets a lower rate",
            kauai: "Kauai has a home exemption of its own. We don’t have its amount, so ask the county",
            hawaii: "Hawaii County has a home exemption of its own. We don’t have its amount, so ask the county",
          })[island(who)] ?? "Each county has its own amount for the home you live in. On Oahu $140,000 of the value isn’t taxed, and in Maui County $300,000",
        then: (who) =>
      ({
        honolulu: "With an income up to $80,000 you can also get money off if the tax is more than 3 percent of it.",
        maui: "If the tax is more than 2 percent of your income, and that is $126,000 or less, there is a credit as well. For that you need the home exemption in 5 of the last 6 years, or in 15 of the last 20.",
        kauai: "Kauai also has a credit if the tax is high for your income.",
        hawaii: "It has to be your main home.",
      })[island(who)] ?? "Kauai and the Big Island have a home exemption, too. From 65 it is $180,000 on Oahu.",
      },
    ],
    law: ["Under 65 $120,000 $140,000", "File by September 30 for the tax year beginning the following July 1", "gives the $300,000 reduction and the reclassification into the owner-occupied class", "credit for tax above 2 percent of household income, which may not exceed $126,000"],
    at: "https://realproperty.honolulu.gov/tax-relief-and-forms/exemptions/home-exemption/",
    page: (who) => (["maui", "kauai", "hawaii"].includes(island(who)) ? { url: "https://files.hawaii.gov/tax/stats/trc/docs2025/2026-11-24-UHERO-Final-Report-2026-11-21.pdf", by: "Hawaii Tax Review Commission" } : undefined),
    more: [{ of: "Oahu, the day to live there", law: ["Owners who occupy the property as their principal home as of October 1"], at: "https://realproperty.honolulu.gov/tax-relief-and-forms/exemptions/home-exemption/", read: "2026-12-26" }, { of: "Maui County. Its website lets no program in, so this is what a search engine shows of its pages", law: ["Circuit Breaker, Home Exemption applications by Dec. 31, December 31", "5 of the prior 6 tax years", "15 of the prior 20 tax years", "more than 270 days", "December 31"], at: "https://www.mauicounty.gov/m/newsflash/Home/Detail/19877", read: "2026-12-26" }],
  },
  ia: {
    // Assessment year 2026 is paid in September 2027 and March 2028. After that the most goes up with inflation.
    off: "taxed value", from: "10% of its taxable value isn’t taxed", until: "2028-03-31",
    say: "From the bills of September 2027 on, 10% of your home’s taxable value isn’t taxed if you live there. That is at least $5,500, and at most $20,000 for now",
    steps: { lives: "On July 1, and at least six months of the year.", apply: "By July 1, with your assessor, if you are new there.", again: "Once. It goes on by itself while you live there." },
    then: "From the 2027 assessment on, the most goes up with inflation each year. If you had the old homestead credit before July 1, 2026, you get it without asking.",
    law: ["exemption in the amount of 10% of the taxable value of the homestead", "The minimum amount of the exemption is $5,500 in taxable value. The maximum amount of the exemption is $20,000"],
    at: "https://revenue.iowa.gov/taxes/tax-guidance/property-tax/homestead-tax-credit-and-exemption",
    more: [{ of: "the day: §425.11", law: ["occupying as a home on July 1 of the year for which the credit or exemption is claimed and occupies as a home for at least six months"], at: "https://www.legis.iowa.gov/docs/code/425.11.pdf", read: "2026-12-26" }],
  },
  id: {
    off: "value", from: "half its value isn’t taxed, up to $125,000",
    say: "If you live there, half the value of your home isn’t taxed, with up to one acre of land and at most $125,000. A $200,000 home is taxed on $100,000",
    steps: { lives: "When you apply.", apply: "By the last business day of the year, with your county assessor.", again: "Once. It ends when you move out." },
    then: "Only the home you live in counts.",
    law: ["the first one hundred twenty-five thousand dollars ($125,000) of the market value", "fifty percent (50%) of the market value", "on or before the end of the county’s normal business hours on the last business day of the year"],
    at: "https://legislature.idaho.gov/statutesrules/idstat/title63/t63ch6/sect63-602g/",
    more: [{ of: "the day", law: ["The owner has certified to the county assessor that", "The homestead is his primary dwelling place"], at: "https://legislature.idaho.gov/statutesrules/idstat/title63/t63ch6/sect63-602g/", read: "2026-12-26" }, { of: "one acre", law: ["50% of the value of your home and up to one acre of land (maximum: $125,000)"], at: "https://tax.idaho.gov/taxes/property/homeowners/exemption/", read: "2026-12-26" }],
  },
  il: {
    off: "assessed value", from: "up to $10,000 comes off its assessed value in Cook County, $8,000 in counties that touch Cook, and $6,000 elsewhere",
    say: (who) => `If you live there, up to ${illinois(who) ? `${illinois(who)} comes off your home’s assessed value` : "$10,000 comes off your home’s assessed value in Cook County, $8,000 in counties that touch it, and $6,000 elsewhere"}`,
    steps: { lives: "On January 1.", apply: "Many counties give it without a form. Where yours wants one, it names the last day.", again: "Ask your county assessment office." },
    then: "That isn’t money off the bill.",
    law: ["up to a maximum of $10,000 in Cook County, $8,000 in counties contiguous to Cook County, and $6,000 in all other counties"],
    at: "https://tax.illinois.gov/localgovernments/property/taxrelief.html",
    more: [{ of: "the day", law: ["The property owner must occupy the residence on January 1 of the assessment year", "if the county requires an application, they will set the deadline"], at: "https://tax.illinois.gov/content/dam/soi/en/web/tax/localgovernments/property/documents/ptax-1-br.pdf", read: "2026-12-26" }],
  },
  in: {
    off: "assessed value", from: "the first $40,000 of your home’s assessed value isn’t taxed, and then 46% of the rest", until: "2027-12-31",
    say: "If you live there, the first $40,000 of your home’s assessed value isn’t taxed on bills in 2027, and 46% of the rest. A $240,000 home is taxed on $108,000",
    steps: { lives: "On December 31 before the year of the bill, as counties count it. For the bills of 2027 that is December 31, 2026.", apply: "By January 15 of the year of the bill, with your county auditor. For the bills of 2027 that is January 15, 2027.", again: "Once. Tell the auditor within 60 days if you move out." },
    then: "10% of the bill comes off as well, up to $300, but not off taxes that voters approved in a referendum.",
    next: [{ day: "2028-01-01", until: "2028-12-31", soon: "For bills in 2028 it is $30,000, and 52% of the rest", say: "If you live there, the first $30,000 of your home’s assessed value isn’t taxed on bills in 2028, and 52% of the rest", steps: { lives: "On December 31 before the year of the bill, as counties count it.", apply: "By January 15 of the year of the bill, with your county auditor.", again: "Once. Tell the auditor within 60 days if you move out." } }],
    law: ["for the 2026 assessment date, $40,000", "46%, for taxes due and payable in 2027", "within sixty (60) days of becoming ineligible"],
    at: "https://www.in.gov/dlgf/files/2026-memos/260527-Cockerill-Memo-Legislation-Affecting-Deductions-Credits-and-Exemptions.pdf",
    more: [{ of: "December 31, as Cass and Kosciusko counties have it. The state only names the day to file", law: ["December 31, 2026"], at: "https://www.in.gov/counties/cass/departments/auditor/", read: "2026-12-26" }, { of: "the day, for the whole state: IC 6-1.1-12-37(f)", law: ["on or before January 15 of the calendar year in which the property taxes are first due and payable"], at: "https://iga.in.gov/ic/2026/Title_6/Article_1.1/Chapter_12/2026_IC_6-1.1-12-37.html", read: "2026-12-26" }],
  },
  ks: {
    off: "one tax", from: "the first $75,000 of value is free of the statewide school tax",
    say: "The first $75,000 of every home’s value is free of the statewide school tax. Other taxes count all of it",
    steps: { lives: "It counts for every home, also a rented one.", apply: "You don’t have to apply.", again: "It is on the bill by itself." },
    then: "There is also up to $700 back for 2026, if you lived in Kansas all year and were 55 or older, or had a child under 18 with you all year. Your household income can be up to $44,431, and the home worth up to $350,000. File for that every year, by April 15.",
    law: ["Property used for residential purposes to the extent of $75,000 of its appraised valuation", "exempt from the property tax levied pursuant to the provisions of K.S.A. 72-5142"],
    at: "https://www.ksrevisor.gov/statutes/chapters/ch79/079_002_0001x.html",
  },
  ky: {
    off: "nothing", from: "We found no break for everybody who lives in their own home",
    say: "We found no break only for living in your own home",
    then: "The homestead exemption is for owners who are at least 65, or totally disabled. For them $49,100 of the value isn’t taxed in 2026, and $52,500 in 2027 and 2028.",
    law: ["least 65 years of age or who have been classified as totally disabled"],
    at: "https://revenue.ky.gov/Property/Residential-Farm-Commercial-Property/Pages/Homestead-Exemption.aspx",
  },
  la: {
    off: "value", from: "That is $75,000 of market value",
    say: (who) => `If you live there, the first $75,000 of your home’s market value isn’t taxed${newOrleans(who) ? "" : ". Most city taxes still count all of it"}`,
    steps: { lives: "By December 31 of that year.", apply: "Your parish assessor names the last day, so ask.", again: "Ask there, too." },
    then: "That is $7,500 of assessed value. In New Orleans it counts for the city’s taxes, too. You can have it for one home.",
    law: ["to the extent of seven thousand five hundred dollars of the assessed valuation", "This exemption shall not extend to municipal taxes"],
    at: "https://legis.la.gov/legis/Law.aspx?d=206550",
    more: [{ of: "the day", law: ["must own and occupy the homestead on or before December thirty-first of the calendar year in which the exemption is claimed, December 31"], at: "https://legis.la.gov/legis/Law.aspx?d=101333", read: "2026-12-26" }],
  },
  ma: {
    off: "value", from: "take part of the value off homes that owners live in",
    say: "Only some cities and towns give one. There, part of your home’s value isn’t taxed if you live there",
    steps: { lives: "Your city or town says which day counts.", apply: "In Boston by April 1, 2027. Elsewhere your assessors name the last day.", again: "Ask there, too." },
    then: "It is at most 35% of the average home value there. If yours has it and it isn’t on your bill, you have to apply.",
    next: [
      {
        day: "2027-04-02", say: "Only some cities and towns give one. There, part of your home’s value isn’t taxed if you live there",
        steps: { lives: "Your city or town says which day counts.", apply: "Your assessors name the last day, so ask.", again: "Ask there, too." },
      },
    ],
    law: ["not more than 35 per cent of the average assessed value of all Class One, residential, parcels", "shall be applied only to the principal residence of a taxpayer"],
    at: "https://malegislature.gov/Laws/GeneralLaws/PartI/TitleIX/Chapter59/Section5C",
    more: [{ of: "Boston, on its own page", law: ["April 1, 2027"], at: "https://content.boston.gov/departments/assessing/residential-exemption", read: "2026-12-26" }],
  },
  md: {
    off: "bill", from: "The break is the 10% limit on yearly rises",
    say: "A credit on the bill for the part of a yearly rise in your home’s taxed value above 10%. You have to apply for it once",
    steps: { lives: "At least six months of the year, July 1 among them.", apply: "The state’s page names no last day, so do it when you move in.", again: "Once, while you own the home." },
    then: "A home that changed owners in the last tax year doesn’t get it yet. Your county or city may set a lower limit for its own tax. A second credit is for household incomes up to $60,000 and less than $200,000 besides the home. You apply for that one every year, by October 1.",
    law: ["requires all homeowners to submit a one-time application to establish eligibility for the credit", "any assessment increase exceeding 10%", "The property was not transferred to new ownership"],
    at: "https://dat.maryland.gov/housing-affordability/tax-credits/homestead-tax-credit",
    more: [{ of: "six months", law: ["lived in it for at least six months of the year, including July 1 of the year for which the credit is applicable", "only needs to be filed once during your time in your property"], at: "https://dat.maryland.gov/housing-affordability/tax-credits/homestead-tax-credit", read: "2026-12-26" }],
  },
  me: {
    off: "value", from: "$10,000 of its value isn’t taxed, plus another $15,000",
    say: "If you live there and have owned a home in Maine for 12 months, up to $25,000 of your home’s value isn’t taxed",
    steps: { lives: "On April 1, after 12 months of owning a home in Maine.", apply: "By April 1, with your town’s assessor.", again: "Once." },
    then: "It is less where your town values homes below the market. A second home doesn’t count.",
    next: [
      {
        day: "2027-04-01",
        say: "Up to $25,000 of your home’s value isn’t taxed if you live there and have owned it for 12 months",
        steps: { lives: "On April 1, after 12 months of owning that home.", apply: "By April 1, with your town’s assessor.", again: "Once." },
        then: "Blind owners and veterans can get more on top. It is less where your town values homes below the market. A second home doesn’t count.",
      },
    ],
    law: ["the just value of $10,000 of the homestead of a permanent resident of this State", "$15,000 of the just value of the homestead for property tax years beginning on or after April 1, 2020", "for the preceding 12 months"],
    at: "https://legislature.maine.gov/statutes/36/title36sec683.html",
    more: [{ of: "the ratio of the town", law: ["the assessor shall multiply the amount of the exemption by the ratio of current just value upon which the assessment is based"], at: "https://legislature.maine.gov/statutes/36/title36sec683.html", read: "2026-12-26" }],
  },
  mi: {
    off: "one tax", from: "you don’t pay the local school operating tax on it",
    say: "The home you live in is free of the local school tax that pays for running schools. Other school tax stays",
    steps: { lives: "On the day you sign the form.", apply: "By June 1 for that summer’s bill, by November 1 for that winter’s, with your city or township.", again: "Once. It stays while the home is yours and you live there." },
    then: "That tax is up to $18 for each $1,000 of taxable value. Only your main home gets it. If your tax is high for your income, you can also claim a credit from the state.",
    law: ["from the local school operating millage, up to 18 mills", "the one place where an owner of the property has his or her true, fixed, and permanent home"],
    at: "https://www.michigan.gov/taxes/property/principal",
    more: [{ of: "the day: MCL 211.7cc", law: ["on or before June 1 for the immediately succeeding summer tax levy", "on or before November 1 for the immediately succeeding winter tax levy", "on the date that the affidavit is signed"], at: "https://www.michigan.gov/taxes/property/principal", read: "2026-12-26" }],
  },
  mn: {
    // $38,000 less nine percent of the $205,000 above $95,000.
    off: "value", from: "40% of the first $95,000 of its value isn’t taxed", made: ["$300,000", "$19,550"],
    say: "For the home you live in, 40% of the value up to $95,000 isn’t taxed, and less above that. For a $300,000 home it is $19,550, and from $517,200 on nothing",
    steps: { lives: "On December 31.", apply: "By December 31, with your county assessor. It counts for the taxes you pay the next year.", again: "Once." },
    then: "If your tax is high for your income, the state can also send part of it back, and you claim that every year.",
    law: ["For a homestead valued at $95,000 or less, the exclusion is 40 percent of market value", "the exclusion is $38,000 minus nine percent of the valuation over $95,000"],
    at: "https://www.revisor.mn.gov/statutes/cite/273.13",
    more: [{ of: "the day: §273.124", law: ["which was used for the purpose of a homestead on December 31 of a year", "by December 31 of the year of occupancy"], at: "https://www.revisor.mn.gov/statutes/cite/273.124", read: "2026-12-26" }, { of: "once", law: ["Once granted homestead classification, you do not need to reapply"], at: "https://www.revenue.state.mn.us/homestead-classification", read: "2026-12-26" }],
  },
  mo: {
    off: "nothing", from: "We found no statewide cut for living in your own home",
    say: "We found no break that everybody gets",
    steps: { lives: "Your county says.", apply: "Your county names the last day. Ask its collector.", again: "Ask there, too." },
    then: "In counties where voters approved the 2025 law, owners who live in their home get a credit that limits the rise in the bill. Ask if yours did.",
    law: ["requires certain counties to place on the ballot", "a question of whether to grant a property tax credit to eligible taxpayers residing in such county"],
    at: "https://documents.house.mo.gov/billtracking/bills253/sumpdf/SB0003T.pdf",
  },
  ms: {
    off: "bill", from: "you can get up to $300 a year off the tax bill",
    say: "If you are under 65 and live there, up to $300 a year off the bill. How much depends on the home’s value",
    steps: { lives: "On January 1.", apply: "Between January 1 and April 1, at the county Tax Assessor’s office.", again: "Once, until something changes, such as a move, a marriage or turning 65." },
    then: "A second home or a rental doesn’t count.",
    law: ["Eligible applicants can receive a tax credit of up to $300 (based on property value)", "Applicants must own and occupy their home as their primary residence on January 1"],
    at: "https://www.dor.ms.gov/county-services/homestead-exemption",
  },
  mt: {
    off: "a rate or a limit", from: "You get the lower rates if you own the home and live in it",
    say: "If you live there at least seven months a year, you can get lower tax rates. You have to sign up for them",
    steps: { lives: "At least seven months a year.", apply: "For 2027, by March 1, 2027.", again: "Once. If the state sent you its property tax rebate in 2025 and you still live in that home, you are signed up already." },
    then: "Your property taxes must be paid. If you bought a home that has the rate, you still have to sign up yourself.",
    next: [
      {
        day: "2027-03-02", say: "If you live there at least seven months a year, you can get lower tax rates. You have to sign up for them",
        steps: { lives: "At least seven months a year.", apply: "The last day for 2027 was March 1, 2027. The state names the next one, so ask.", again: "Once. If the state sent you its property tax rebate in 2025 and you still live in that home, you are signed up already." },
      },
    ],
    law: ["The property is your principal residence for at least seven months each year", "you must enroll as the new owner during the enrollment period, which closes on March 1, 2027"],
    at: "https://revenue.mt.gov/property/property-tax-changes/homestead-faqs",
    more: [{ of: "once", law: ["You do not need to enroll if you received a property tax rebate in 2025 and still own and live in the same home"], at: "https://revenue.mt.gov/property/property-tax-changes/homestead-faqs", read: "2026-12-26" }],
  },
  nc: {
    off: "nothing", from: "North Carolina has no break that every homeowner can get",
    say: "We found no general break for living in your own home",
    then: "The state’s three breaks are for owners who are 65 or older, owners who are fully disabled, and veterans who are fully disabled from their service.",
    law: ["The property tax homestead exclusion provided in this section, the property tax homestead circuit breaker provided in G.S. 105-277.1B, or the disabled veteran property tax homestead exclusion"],
    at: "https://www.ncleg.gov/EnactedLegislation/Statutes/HTML/BySection/Chapter_105/GS_105-277.1.html",
  },
  nd: {
    off: "bill", from: "The state takes up to $1,600 off the property tax",
    say: "Up to $1,600 off the bill for the home you live in. You have to ask every year",
    steps: { lives: "When you ask for it.", apply: "Between January 1 and April 1, online.", again: "Every year." },
    then: "It is never more than you owe. Age and income don’t matter. It is one per household, and mobile homes count, too.",
    law: ["may receive up to $1,600 against their property tax obligation", "There are no age restrictions or income limitations for this credit", "Only one Primary Residence Credit is available per household"],
    at: "https://www.tax.nd.gov/prc",
    more: [{ of: "the day: §57-02-01.2", law: ["the eligibility requirements to be considered a primary residence under this section as of the date of the application"], at: "https://ndlegis.gov/cencode/t57c02.pdf", read: "2026-12-26" }],
  },
  ne: {
    off: "a rate or a limit", from: "every property gets a credit against its school tax",
    say: "Every property gets a credit against its school tax. We found no break just for living there",
    steps: { lives: "It counts for every property.", apply: "You don’t have to apply.", again: "It is on the bill by itself." },
    then: "The more school tax you pay, the bigger it is. For 2027 the state puts at least $838 million into it, up from $808 million.",
    law: ["property tax credits which appear on property tax statements"],
    at: "https://nebraskalegislature.gov/laws/statutes.php?statute=77-7305",
  },
  nh: {
    off: "paid back", from: "the state can pay back part of its education tax",
    say: "Only with a household income of $37,000 or less, or $47,000 for a married couple or head of household. Then the state can pay back part of its education tax",
    steps: { lives: "On April 1.", apply: "Between May 1 and June 30, with the state.", again: "Every year." },
    then: "That is after the last tax bill of the year is due.",
    law: ["$37,000 or less if a single person", "$47,000 or less if a married person or head of a New Hampshire household", "Resided in such homestead on April 1 of the year for which the claim is made"],
    at: "https://gc.nh.gov/rsa/html/XV/198/198-57.htm",
    more: [{ of: "the days: RSA 198:57, VI", law: ["between May 1 and June 30 following the due date of the final tax bill"], at: "https://gc.nh.gov/rsa/html/XV/198/198-57.htm", read: "2026-12-26" }],
  },
  nj: {
    off: "paid back", from: "homeowners could get $1,500 with income up to $150,000",
    say: "With income up to $250,000 you could get $1,000 or $1,500 back for 2025. It is called ANCHOR and is paid to you",
    steps: { lives: "On October 1, 2025, as your main home.", apply: "The last day for 2025 was November 2, 2026. There are no dates for the next round yet, so look again in the first months of 2027.", again: "Every year." },
    then: "It was $1,500 with income up to $150,000.",
    law: ["$150,000 or less $1,500", "$150,001 - $250,000 $1,000"],
    at: "https://www.nj.gov/treasury/taxation/anchor/calculated.shtml",
    more: [{ of: "the day", law: ["You must file for the home that you owned on October 1 of the application year", "an eligible homeowner who died on or after October 1, 2025"], at: "https://www.nj.gov/treasury/taxation/anchor/eligibility.shtml", read: "2026-12-26" }],
  },
  nm: {
    off: "taxed value", from: "$2,000 of its taxable value isn’t taxed",
    say: "$2,000 of your home’s taxable value isn’t taxed if you head a family and live there",
    steps: { lives: "As your main home. Your county assessor says which day counts.", apply: "Within 30 days after your notice of value is mailed, usually around April 1, with your county assessor.", again: "Once. A buyer has to ask again." },
    then: "In Sandoval County it saves between $48 and $77 a year.",
    law: ["two thousand dollars ($2,000) reduction of the taxable value of residential property", "property tax savings between $48 and $77 per year"],
    at: "https://www.sandovalcountynm.gov/wp-content/uploads/2026/06/HeadofHouseholdFlyer.pdf",
    more: [{ of: "the day", law: ["no later than thirty days (30 days) after the mailing of the Assessor’s official “Notice of Value.” The “Notice” is typically mailed out on or around April 1"], at: "https://www.sandovalcountynm.gov/wp-content/uploads/2026/06/HeadofHouseholdFlyer.pdf", read: "2026-12-26" }],
  },
  nv: {
    off: "a rate or a limit", from: "the tax on your main home can’t rise more than 3 percent a year",
    say: "We found nothing that comes off. But once you have claimed it, the tax on the home you live in can’t rise by more than 3% a year, apart from new building or a new use",
    steps: { lives: "As your only main home in Nevada.", apply: "The county assessor names the last day, so ask.", again: "Once. A new owner has to claim it again." },
    then: "You lose it if you rent the home out.",
    law: ["A claim for a partial abatement of property taxes pursuant to this section must be submitted", "On a form provided by the county assessor of the county in which the property is located"],
    at: "https://www.leg.state.nv.us/nrs/nrs-361.html",
  },
  ny: {
    off: "one tax", from: "It covers the school tax on the first $30,000 of your home’s value",
    say: "STAR pays a part of your school tax, if the owners who live there and their spouses made $500,000 or less",
    steps: { lives: "As your main home.", apply: "As soon as you live there, says the state.", again: "Once." },
    then: "It comes as a check or a deposit each year. The state sets the amount for each city and town, with a top for each school district. If you have had the older exemption since 2015, with an income up to $250,000, it comes off the school tax bill instead.",
    law: ["STAR credit – a check or direct deposit you can use to pay your school taxes", "STAR exemption – a reduction on your school tax bill", "If you’ve been receiving the STAR exemption since 2015, you can continue to receive it for the same primary residence", "$250,000 or less for the STAR exemption"],
    at: "https://www.tax.ny.gov/pit/property/star/eligibility.htm", read: "2026-12-26",
    more: [{ of: "once, and the top amount", law: ["You only need to register once", "register as soon as your home becomes your primary residence", "See Maximum STAR exemption savings to find the maximum for your school district and municipality", "The STAR credit can rise by as much as 2% from one year to another"], at: "https://www.tax.ny.gov/pit/property/star/starcalculation.htm", read: "2026-12-26" }],
  },
  oh: {
    off: "bill", from: "It only comes off taxes that voters approved before late September 2013, their renewals, and taxes set without a vote", until: "2026-12-31",
    say: "5.7% off a part of the bill for the home you live in, for tax year 2026, paid in 2027",
    steps: { lives: "On January 1 of that tax year.", apply: "By December 31, with the county auditor.", again: "Once." },
    then: "It comes off taxes that voters approved before late September 2013, their renewals, and taxes set without a vote. Rentals don’t count. Mobile homes do, with another last day. For tax year 2027 it is 8.92%.",
    next: [
      {
        day: "2027-01-01", until: "2027-12-31",
        say: "5.7% off a part of the bill for the home you live in, for tax year 2026, and 8.92% for 2027",
        then: "It comes off taxes that voters approved before late September 2013, their renewals, and taxes set without a vote. You pay the tax of one year in the next. Rentals don’t count. Mobile homes do, with another last day.",
      },
      {
        day: "2028-01-01", until: "2028-12-31",
        say: "8.92% off a part of the bill for the home you live in, for tax year 2027, and 12.15% for 2028",
        then: "It comes off taxes that voters approved before late September 2013, their renewals, and taxes set without a vote. You pay the tax of one year in the next. Rentals don’t count. Mobile homes do, with another last day.",
      },
      {
        day: "2029-01-01",
        say: "12.15% off a part of the bill for the home you live in, for tax year 2028, and 15.38% from 2029",
        then: "It comes off taxes that voters approved before late September 2013, their renewals, and taxes set without a vote. You pay the tax of one year in the next. Rentals don’t count. Mobile homes do, with another last day.",
      },
    ],
    law: ["For the first tax year to which this amendment applies, 5.70%", "For the following tax year, 8.92%", "For the second following tax year, 12.15%", "For the third following tax year and every year thereafter, 15.38%"],
    at: "https://codes.ohio.gov/ohio-revised-code/section-323.152",
    more: [{ of: "the day, as the state’s form DTE 105C has it, too", law: ["you must own and occupy your home as your principal place of residence as of January 1 of the tax year for which you are applying"], at: "https://auditor.bcohio.gov/real_estate/owner_occupancy_credit/index.php", read: "2026-12-26" }],
  },
  ok: {
    off: "assessed value", from: "$1,000 comes off its assessed value, the small share that is taxed",
    say: "If you live there, $1,000 comes off your home’s assessed value, the small share that is taxed. With a tax rate of 10%, that saves $100 a year",
    steps: { lives: "On January 1.", apply: "By March 15, with the county assessor, or within 30 days of a notice that your value went up.", again: "Once." },
    then: "If everybody in the home together made $30,000 or less last year, another $1,000 comes off. Until 65 you ask for that every year. It can be less if you own only a part of the home.",
    law: ["The one-thousand dollar ($1,000) homestead exemption is deducted from the assessment"],
    at: "https://oklahoma.gov/content/dam/ok/en/tax/documents/resources/rules-and-policies/agency-rules/2026/Chapter_10_Ad_Valorem_2026.pdf",
  },
  or: {
    off: "nothing", from: "We found no break that every homeowner can get",
    say: "We found no general break for living in your own home",
    then: "For every home, the highest value it can be taxed on usually goes up by 3% a year at most, and new buildings or big remodeling add more. There is help for disabled veterans, and owners who are 62 or older or disabled can put off the tax.",
    law: ["The Oregon Constitution limits the rate of growth of property value subject to taxation"],
    at: "https://www.oregon.gov/dor/programs/property/pages/personal-property.aspx",
  },
  pa: {
    off: "taxed value", from: "a set amount comes off its taxed value for school tax",
    say: (who) =>
      philadelphia(who)
        ? "In Philadelphia, $100,000 of your home’s taxable value isn’t taxed if you live there. You have to apply once"
        : "For school tax, a set amount comes off the taxed value of the home you live in. Each school district has its own",
    steps: {
      lives: "As your main home.",
      apply: (who) => (philadelphia(who) ? "By December 1. Do it by October 1 to have it on your first bill." : "By March 1, with your county."),
      again: (who) => (philadelphia(who) ? "Once. When the deed changes, you apply again." : "Once, or when your county asks again, at most every three years."),
    },
    then: (who) =>
      philadelphia(who)
        ? "You can do it online at the Philadelphia Tax Center, or call (215) 686-9200. A home with a ten-year tax abatement doesn’t get it."
        : "The amount changes each year. Rentals don’t get it.",
    law: ["Homestead exclusion applications are due by March 1", "Homeowners cannot be required to resubmit their application more than once every three years"],
    at: "https://www.pa.gov/agencies/education/programs-and-services/schools/grants-and-funding/property-tax-relief",
    more: [
      {
        of: "Philadelphia",
        law: [
          "the property’s assessed value is reduced by $100,000", "The final deadline to apply for the Homestead Exemption is December 1 of each year",
          "Early filers should apply by October 1 to see the benefit reflected on their Real Estate Tax bill", "you never have to reapply for the exemption unless your deed changes",
          "Property owners with a 10-year residential tax abatement are not eligible", "To apply by phone, call the Homestead Hotline at (215) 686-9200",
        ],
        at: "https://www.phila.gov/services/payments-assistance-taxes/taxes/property-and-real-estate-taxes/get-real-estate-tax-relief/get-the-homestead-exemption/",
        read: "2026-12-26",
      },
    ],
    page: (who) => (philadelphia(who) ? { url: "https://www.phila.gov/services/payments-assistance-taxes/taxes/property-and-real-estate-taxes/get-real-estate-tax-relief/get-the-homestead-exemption/", by: "City of Philadelphia" } : undefined),
  },
  pr: {
    off: "assessed value", from: "you pay no tax on the first $15,000 of its assessed value, which is its 1957 value",
    say: "If you live there, the first $15,000 of your home’s assessed value, its value in 1957, isn’t taxed",
    steps: { lives: "As your main home, without paying rent. If your family lives there, that counts, too. CRIM says which day counts.", apply: "By January 31, before the tax year that starts July 1, with form AS-38 at CRIM. For a new home bought from the builder, within 30 days after the sale.", again: "Ask CRIM if it stays." },
    then: "If you use part of the home for something else, only the part you live in counts. You can’t owe tax on the home, unless you agree on a plan to pay.",
    law: ["utilizan dicha propiedad como su residencia principal", "hasta quince mil dólares ($15,000) de la valoración de la propiedad"],
    at: "https://portal.crim360.com/crimpr/CMS/DOCUMENTOS/download/166.pdf",
    more: [{ of: "a new home", law: ["Dentro de treinta (30) días inmediatamente siguientes a la fecha de la venta de la propiedad, 30 days"], at: "https://portal.crim360.com/crimpr/CMS/DOCUMENTOS/download/166.pdf", read: "2026-12-26" }],
  },
  ri: {
    off: "value", from: "Your city or town may take part of the value off",
    say: "It depends on your city or town. Some take part of your home’s value off if you live there, or charge a lower rate, and some don’t",
    steps: { lives: "Your city or town says.", apply: "It names the last day, too. Ask the local tax assessor.", again: "Ask there, too." },
    then: "The amounts differ. We found no break from the state itself.",
    law: ["any city or town may divide this class into non-owner and owner-occupied property and adopt separate tax rates"],
    at: "https://webserver.rilegislature.gov/Statutes/TITLE44/44-5/44-5-11.8.htm",
  },
  sc: {
    off: "one tax", from: "is free of the property tax that pays for running schools",
    say: "The home you live in, with up to five acres, is free of the school tax that pays for running schools",
    steps: { lives: "For some time of that tax year, as your legal residence.", apply: "Before the first late penalty on that year’s bill, with the county assessor.", again: "Once." },
    then: "You still pay for school building debt, the county and the city. Rentals and second homes don’t get it.",
    law: ["one hundred percent of the fair market value of owner-occupied residential property", "is exempt from all property taxes imposed for school operating purposes"],
    at: "https://www.scstatehouse.gov/code/t12c037.php",
    more: [{ of: "the day and the land: §12-43-220(c)", law: ["The legal residence and not more than five acres", "for some period during the applicable tax year"], at: "https://www.scstatehouse.gov/code/t12c043.php", read: "2026-12-26" }],
  },
  sd: {
    off: "one tax", from: "can get a lower tax rate for schools",
    say: "The home you live in can get a lower rate for school tax. You have to ask for it",
    steps: { lives: "As your main home.", apply: "By March 15, with your county director of equalization.", again: "Once. It stays until you sell the home or use it for something else." },
    then: "It counts for one home in the state only.",
    law: ["they may be eligible to qualify for a reduced property tax rate", "Any individual can only claim one owner-occupied property throughout the state"],
    at: "https://dor.sd.gov/individuals/taxes/property-tax/",
    more: [{ of: "once", law: ["Once approved for the owner-occupied classification, no further applications are needed"], at: "https://dor.sd.gov/media/3tvdp2wl/owner-occupied.pdf", read: "2026-12-26" }],
  },
  tn: {
    off: "nothing", from: "We found no property tax break that every homeowner gets",
    say: "We found no break just for living in your own home",
    then: "The state’s relief is for low-income owners who are 65 or older or disabled, for some disabled veterans, and for the widows or widowers of some veterans.",
    law: ["tax relief for low-income elderly and disabled"],
    at: "https://comptroller.tn.gov/content/dam/cot/pa/documents/tax-relief/TaxReliefBrochure.pdf",
  },
  tx: {
    off: "value", from: "School districts must take $140,000 off the value of the home you own and live in",
    say: "If you live there, $140,000 of your home’s value isn’t taxed for schools. With a full year, a $300,000 home is taxed for schools on $160,000",
    steps: { lives: "On January 1. If you move in later, you may get it for a part of that year.", apply: "Usually by April 30, at the appraisal district.", again: "The appraisal district says if you have to do it again." },
    then: "It lowers only the school part of your bill. Your city or county may take off up to 20 percent more. It can be less if you own only a part of the home.",
    law: ["requires school districts to provide a $140,000 exemption on a residence homestead", "up to 20 percent of a property's appraised value"],
    at: "https://comptroller.texas.gov/taxes/property-tax/exemptions/",
    more: [{ of: "the day", law: ["If the property owner acquires the property after Jan. 1, they may receive the general residence homestead exemption for the applicable portion of the tax year, January 1"], at: "https://comptroller.texas.gov/taxes/property-tax/exemptions/", read: "2026-12-26" }],
  },
  ut: {
    off: "value", from: "45% taken off its market value",
    say: "45% of your home’s market value, with up to one acre of land, isn’t taxed if somebody lives there as their main home. A $400,000 home is taxed on $220,000",
    steps: { lives: "If it is your main home for only a part of the year, at least 183 days in a row.", apply: "From January 1, 2027 a new owner has to file a form. The county names the last day, so ask.", again: "Ask there, too." },
    then: "A household gets it for one home of its own.",
    law: ["a residential exemption equal to a 45% reduction in the value of the property", "183 or more consecutive calendar days", "No more than one acre of land per residential unit", "limited to one primary residence per household"],
    at: "https://le.utah.gov/xcode/Title59/Chapter2/C59-2-S103_2025070120250507.html",
  },
  va: {
    off: "nothing", from: "We found no break that every homeowner gets",
    say: "We found no break just for living in your own home",
    then: "A county or city may help owners who are at least 65, or who are permanently and totally disabled.",
    law: ["The governing body of any locality may, by ordinance, provide for the exemption from, deferral of", "anyone at least 65 years of age"],
    at: "https://law.lis.virginia.gov/vacode/title58.1/chapter32/section58.1-3210/",
  },
  vt: {
    off: "one tax", from: "has its own school tax rate",
    say: "Tell the state each year that you live there. The home you live in has its own school tax rate, and without that you can pay the higher one",
    steps: { lives: "On April 1.", apply: "By April 15.", again: "Every year." },
    then: "If you don’t, there may be a penalty, too. No amount comes off for everybody, but below an income limit you can claim a credit by the same day.",
    law: ["You must file a Homestead Declaration annually by the April filing deadline", "You then must pay the higher of the two rates, a penalty"],
    at: "https://tax.vermont.gov/property/homestead-declaration",
    more: [{ of: "the day", law: ["You own and occupy a homestead as your domicile as of April 1, 2026"], at: "https://tax.vermont.gov/property/homestead-declaration", read: "2026-12-26" }],
  },
  wa: {
    off: "nothing", from: "We found no break every homeowner gets",
    say: "We found no break just for living in your own home",
    then: "With a low income you may pay less from 61, with a disability or as a disabled veteran. At any age, with income of $57,000 or less, five years as owner and enough of the home paid off, the state can pay the October half for now. For that you ask your county assessor every year, by September 1. You owe it back with interest.",
    law: ["combined disposable income of $57,000 or less", "Own home in Washington for five years"],
    at: "https://dor.wa.gov/taxes-rates/property-tax/property-tax-exemptions-and-deferrals",
    more: [{ of: "the day", law: ["to your county assessor by September 1. You must apply every year to keep the deferral"], at: "https://dor.wa.gov/taxes-rates/property-tax/property-tax-exemptions-and-deferrals/property-tax-deferral-homeowners-limited-income", read: "2026-12-26" }],
  },
  wi: {
    off: "one tax", from: "you pay no school tax on up to $29,900 of its value",
    say: "If you lived there on January 1, 2026, you pay no school tax on up to $29,900 of your home’s value. It is a credit on the bill",
    steps: { lives: "On January 1 of that year, as your main home.", apply: "If it isn’t on your bill, ask your town, village or city treasurer by January 31, and after that the state by October 1.", again: "Once. It goes on by itself." },
    then: "It is called the lottery and gaming credit. You can also take up to $300 off your Wisconsin income tax, or $150 if you are married and file apart.",
    law: ["the lottery and gaming maximum credit value is $29,900"],
    at: "https://www.revenue.wi.gov/Pages/SLF/COTVC-News/2026-11-20.aspx",
    more: [{ of: "married and filing apart", law: ["$150"], at: "https://www.revenue.wi.gov/TaxForms2026/2026-Form1-Inst.pdf", read: "2026-12-26" }, { of: "once", law: ["Once you receive the lottery and gaming credit, you do not have to reapply – it continues automatically in future years"], at: "https://www.revenue.wi.gov/Documents/LGC-Info.pdf", read: "2026-12-26" }],
  },
  wv: {
    off: "a rate or a limit", from: "is in Class II, which has a lower rate",
    say: "A home you live in and use only as a home has a lower tax rate than others. No amount comes off for everybody",
    steps: { lives: "Your county assessor says.", apply: "Ask your county assessor if you have to apply, and by when.", again: "Ask there, too." },
    then: "If you rent it out or run a business in it, it can lose that rate. If the tax was more than 4 percent of your income, and that is under a limit, you may get part of it back.",
    law: ["All property owned, used and occupied by the owner exclusively for residential purposes"],
    at: "https://code.wvlegislature.gov/11-8-5/",
  },
  wy: {
    off: "value", from: "It counts only for the first $1,000,000 of value",
    say: "If you live there at least 8 months a year, 25% of the first $1,000,000 of your home’s value isn’t taxed",
    steps: { lives: "At least 8 months of the year.", apply: "Between October 1 and March 1, online.", again: "Every year." },
    then: "It is for a house, condo, townhouse or mobile home that you own. You can’t have it together with the break at 65.",
    law: ["twenty-five percent (25%) of the fair market value of a single family residential structure", "first one million dollars ($1,000,000.00)", "not less than eight (8) months of the year"],
    at: "https://wyoleg.gov/statutes/compress/title39.pdf",
    more: [{ of: "every year, on the page of Teton County", law: ["FILING PERIOD: OCTOBER 1 THROUGH MARCH 1, EACH YEAR, October 1, March 1"], at: "https://www.tetoncountywy.gov/3035/Homeowner-Exemption", read: "2026-12-26" }],
  },
};
