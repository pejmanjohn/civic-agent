/* What a rule of the law says at length, on one day and for one place. The records in <state>/taxes-rules were read in 2026. A rule that
   changes on January 1 stands in them twice: the old one, and a "coming" one with the new amounts. Said together, they give a reader two
   limits for one year. And the state's day to appeal isn't the day in New York City. So the headline, the text and the example of a rule
   all come from here or all from the record:

   TURNED  What the record says from a day on, out of the words of the record that announced it. "" when another record has it now.
   OWN     The day to appeal in a place that has its own, from that place's page. Without a page we could read, no day.

   Every amount in TURNED stands in the state's records too. When new data has the new text, `was` isn't in it any more, and the record
   speaks for itself again. */

import { countyOf, within, type Who } from "./counties.ts";
export type { Who };

export type Rule = { id: string; title: string; text: string; url?: string; date?: string; until?: string };
type Page = { url: string; by: string };

type Turn = {
  /** Words of the old text. Without them it is new data, and nothing is replaced. */
  was: string;
  day: string;
  until?: string;
  title?: string;
  text?: string;
};
const Y27 = { day: "2027-01-01", until: "2027-12-31" };
const JAN = { day: "2027-01-01" };
const gone = (was: string, day = JAN.day): Turn[] => [{ was, day, text: "" }];

export const TURNED: Record<string, Turn[]> = {
  "az over-65-income": [{ was: "For 2026 the income limit is $47,712", ...Y27, text: "For 2027 the income limit is $49,392 if one person owns the home and $61,740 if two or more do. All income counts, also untaxed income, as an average of the last three years." }],
  "az veterans": [{ was: "That limit ends with 2027 taxes", ...JAN, text: "If the VA rates your disability from service at 100%, or counts you as totally disabled because you can’t work, your main home is free of property tax. A lower rating takes off a share of a small amount. From 2027 taxes on there is no income limit. Ask your county assessor." }],
  "az coming-veterans": gone("This starts with tax year 2027"),
  "ca veterans": [{ was: "isn’t taxed in 2026", ...JAN, title: "Veterans rated 100 percent can have half of the home’s value taken off", text: "If the VA rates you 100 percent disabled from service, or pays you at that rate, you can choose to have half of your home’s value taken off, or all of it if the household earns $83,474 or less. It is new, runs from January 1, 2027 to 2031, and counts on a value of up to $1,000,000. The older break took $180,671 off the taxable value in 2026, or $271,009 with household income of $81,131 or less, and we don’t have its amounts for 2027. Blindness or the loss of two limbs counts too. Ask your county assessor." }],
  "ca coming-veterans": gone("They can choose to have half of the value taken off"),
  "co over-65-moved": gone("the last day to apply was July 15, 2026"),
  "co veterans": [{ was: "For 2026 you had to ask your county assessor by July 1", ...JAN, text: "If the VA rates your disability from service as 100 percent permanent, or pays you as unemployable, half of the first $200,000 of your main home’s value isn’t taxed. For 2027, ask your county assessor by July 15, or late until August 15. Lower ratings don’t count." }],
  "co coming-veterans": gone("moves from June 8 to June 1"),
  "co appeal": [{ was: "For 2026 the last day was June 8", ...JAN, text: "Your county assessor sets the value. If you think it is wrong, tell the assessor in writing or in person. For 2027 the last day is June 1. After that you can go to the county board of equalization." }],
  "fl yearly-rise-other": [{ was: "by 10% a year in 2026", ...JAN, title: "Second homes and rentals: 5% a year at most", text: "For a home that isn’t your main home, the taxable value can rise by 5% a year since January 1, 2027, because voters approved Amendment 3. Before that it was 10%. This limit doesn’t count for school taxes." }],
  "fl own-home": [{ was: "up to $26,411 more comes off the value above $50,000 in 2026", ...Y27, title: "The first $150,000 isn’t taxed if you live there, outside school taxes", text: "If you own and live in your home on January 1, the first $150,000 of its value is free of all but school taxes in 2027, and $250,000 in 2028. School taxes leave out $25,000. If you move to Florida after December 31, 2026, it is up to $50,000 until your fifth year. Ask your county property appraiser by March 1. It ends when you move out or sell." }],
  "fl own-home-amount": gone("This is its last year in this form"),
  "fl coming-own-home": gone("the first $150,000 of your main home’s value isn’t taxed in 2027"),
  "ga yearly-rise": [{ was: "for 2026 a county, city or school district could stay out of this rule", ...JAN, title: "The taxable value of your main home rises only with inflation", text: "If you have the homestead exemption, the taxable value of your home can go up only with inflation, everywhere in Georgia, starting from its value in 2026. No county, city or school district can stay out of it any more. It was 2.7% in 2026, and we don’t have the number for 2027 yet. It ends when you sell, and additions count in full." }],
  "ga coming-yearly-rise": gone("no county, city or school district can stay out of the limit any more"),
  "hi own-home": [{ was: "$120,000 of its value isn’t taxed from July 2026 to June 2027", day: "2027-07-01", title: "On Oahu $140,000 of your home’s value isn’t taxed", text: "If you own and live in your home on Oahu and are under 65, $140,000 of its value isn’t taxed since July 1, 2027. You ask the city once. File by September 30 for the year that starts the next July 1. The other counties have their own amounts." }],
  "hi over-65": [{ was: "$160,000 of your home’s value isn’t taxed instead of $120,000", day: "2027-07-01", title: "On Oahu the exemption is $180,000 at 65", text: "On Oahu, $180,000 of your home’s value isn’t taxed since July 1, 2027, instead of $140,000, if you were 65 by June 30 before the tax year. Your date of birth must be on file by the September 30 before it. There is no income limit. The other counties have their own ages and amounts." }],
  "hi coming-own-home": gone("$140,000 of the value of your home on Oahu", "2027-07-01"),
  "id over-65": [{ was: "your 2025 income had to be $39,130 or less", ...Y27, text: "If you were 65 or older on January 1 and live in a home you own, up to $1,500 can come off your bill. For 2027, your 2026 income has to be $40,030 or less, after medical costs. You have to apply every year, between January 1 and April 15." }],
  "id coming-yearly-rise": gone("For 2027 taxes, the money off at 65"),
  "il over-65-freeze": [{ was: "your household income is $75,000 or less", ...Y27, text: "If you are 65 or older and your household income is $77,000 or less, the assessed value of your home can be frozen. This limit is for tax year 2027. For 2028 and later it can be up to $79,000. You have to apply every year. Your bill can still rise if tax rates go up." }],
  "il coming-over-65": gone("your household income can be up to $77,000 for tax year 2027"),
  // Both are about the bills of 2027.
  "in own-home": [
    { was: "For bills in 2027, the first $40,000", ...Y27 },
    { was: "For bills in 2027, the first $40,000", day: "2028-01-01", until: "2028-12-31", title: "The first $30,000 and 52% of the rest aren’t taxed", text: "For bills in 2028, the first $30,000 of your home’s assessed value isn’t taxed, and then 52% of the rest. You have to file once with your county auditor, and tell them within 60 days if you move out." },
  ],
  "in over-65-cap": [{ was: "the 2027 bill for the home you live in", ...Y27 }],
  "in coming-over-65": [{ was: "The first deduction for the home you live in drops to $30,000", day: "2026-01-01", text: "For bills in 2028, the first deduction for the home you live in drops to $30,000, and the second grows to 52% of the rest. This goes on each year until bills in 2031, when only the second is left, at 66.7%." }],
  "ky over-65": [{ was: "$49,100 of its value isn’t taxed in 2026", ...JAN, until: "2028-12-31", title: "$52,500 of your home’s value is free at 65", text: "If you are 65 or older and live in a home you own, $52,500 of its value isn’t taxed in 2027 and 2028. A $200,000 home is taxed on $147,500. There is no income limit. You have to apply once with your county’s property valuation administrator." }],
  "ky disability": [{ was: "$49,100 of the value of the home you live in isn’t taxed in 2026", ...JAN, until: "2028-12-31", title: "$52,500 of your home’s value is free if you are totally disabled", text: "If you are totally disabled and have been paid for it the whole year, $52,500 of the value of the home you live in isn’t taxed in 2027 and 2028. It is for any age. Most people have to apply again every year with their county’s property valuation administrator." }],
  "ky coming-own-home": gone("won’t be taxed if you are 65 or older, or totally disabled"),
  "la over-65": [{ was: "For 2026, your income can be up to $102,700", ...Y27, text: "If you are 65 or older and live in a home you own, its assessed value can be frozen. Since January 1, 2027, your income can be up to $150,000. Your bill can still rise if tax rates go up. You have to ask your parish assessor." }],
  // The law itself: https://legislature.maine.gov/statutes/36/title36sec683-A.html and title36sec684.html.
  "me own-home": [{ was: "$10,000 of its value isn’t taxed, plus another $15,000", day: "2027-04-01", title: "Up to $25,000 off for living in your own home", text: "If you live in your home and have owned it for 12 months, up to $25,000 of its value isn’t taxed since April 1, 2027. Blind owners and veterans can get more on top. Apply once to your town’s assessor by April 1. A second home doesn’t count." }],
  "me disability": [{ was: "$4,000 of the value of the home you live in isn’t taxed", day: "2027-04-01", title: "Up to $5,000 more off if you are legally blind", text: "If you are legally blind, up to $5,000 more of the value of the home you live in isn’t taxed since April 1, 2027, on top of the break for living in your own home, and only with it. A doctor has to confirm it. Apply once to your town’s assessor by April 1. Maine has no exemption for other disabilities that we found, but you may be able to put off the tax if you can’t work." }],
  "me veterans": [{ was: "$6,000 of your home’s value isn’t taxed", day: "2027-04-01", title: "More off for veterans, up to $50,000 with a rating of 100%", text: "Since April 1, 2027, a veteran rated 60% gets up to $10,000 more off, rising to $50,000 at 100%. Other veterans get $5,000 more, or $6,000 from age 62. With a federal grant for a specially adapted home, it is $50,000. You get one of these, on top of the $25,000 for living in your own home, and only if you qualify for that. War service is no longer needed. Apply to your town with proof by April 1." }],
  "me coming-own-home": gone("The old separate breaks for veterans and blind people end", "2027-04-01"),
  "me coming-veterans": gone("a veteran rated 60% gets up to $10,000 more off", "2027-04-01"),
  "mi yearly-rise-2026": gone("at most 2.7%"),
  "ms veterans": [{ was: "an honorably discharged veteran who is 90 or older", ...JAN, text: "You pay no property tax on the home you live in if you were honorably discharged and have a total disability from service. Since January 1, 2027, the same holds for an honorably discharged veteran who is 85 or older. You have to apply. A husband or wife who outlives them and doesn’t remarry can keep it." }],
  "ms coming-veterans": gone("Until then the age is 90"),
  "nc over-65": [{ was: "your income last year was $38,800 or less", ...Y27, text: "If you were 65 on January 1 and your income in 2026 was $39,900 or less, half of your home’s value isn’t taxed for 2027, or $25,000 if that is more. A couple’s incomes count together. It is only for the home you live in. Apply to the county assessor by June 1, 2027." }],
  // Both limits stand in the form for 2027: https://www.ncdor.gov/2027-av-9-securedpdf/open, part 4.
  "nc over-65-delay": [{ was: "if you made between $38,800 and $58,200", ...Y27, text: "Instead of that break, you can pay at most 4% of your income, or 5% if you made between $39,900 and $59,850. That is for 2027, by your income in 2026. The rest is put off, not forgiven. When you sell, move or die, the last three years of it are due with interest. You need five years in the home. Apply every year." }],
  "nc disability": [{ was: "your income last year was $38,800 or less", ...Y27, text: "If you are totally and permanently disabled and your income in 2026 was $39,900 or less, half of your home’s value isn’t taxed for 2027, or $25,000 if that is more. You can be any age. Apply to the county assessor by June 1, 2027, with a form signed by a doctor or an agency." }],
  "nc coming-yearly-rise": gone("with income of up to $39,900"),
  // The law gives 15 more days after a letter: https://www.ncleg.gov/EnactedLegislation/Statutes/HTML/BySection/Chapter_105/GS_105-322.html, (g)(2)a.
  "nc appeal": [{ was: "You must ask before it closes, so check your county’s date", day: "2026-01-01", text: "The county assessor values your home. If you disagree, ask the assessor first, then the county board of equalization and review. It starts between the first Monday in April and the first Monday in May, and can close weeks later. Ask before it closes, so check your county’s date. If the board itself decides about your home and mails you that less than 15 days before it closes, you have 15 days from the mailing." }],
  "nh veterans": [{ was: "Your town can make it as much as $750", day: "2027-04-01", title: "$50 off the bill, or up to $1,000 in some towns", text: "If you served at least 90 days in one of the wars the law lists, you get $50 off your tax bill. Since April 1, 2027, your town can make it as much as $1,000. Veterans of other times get it only where the town has chosen that. File with your town by April 15." }],
  "nh coming-veterans": gone("as high as $1,000 instead of $750", "2027-04-01"),
  "ny over-65": [{ was: "the owners there made $110,750 or less", day: "2027-07-01", until: "2028-06-30", text: "If one owner who lives in the home is 65 by December 31, and the owners there made $113,550 or less, the state’s help with school tax is bigger. That limit is for the school year 2027-28. It only covers school tax. Register with the state’s tax department." }],
  "ny coming-over-65": gone("made $113,550 or less", "2027-07-01"),
  "oh own-home": [
    { was: "gets 5.7% off for tax year 2026", ...Y27, title: "8.92% off a part of the bill for the home you live in", text: "The home you own and live in gets 8.92% off for tax year 2027, up from 5.7% for 2026. It is 12.15% for 2028 and 15.38% from 2029. It only comes off taxes that voters approved before late September 2013, their renewals, and taxes set without a vote. Ask the county auditor once, by December 31. Mobile homes count. Rentals don’t." },
    { was: "gets 5.7% off for tax year 2026", day: "2028-01-01", until: "2028-12-31", title: "12.15% off a part of the bill for the home you live in", text: "The home you own and live in gets 12.15% off for tax year 2028, up from 8.92% for 2027. It is 15.38% from 2029. It only comes off taxes that voters approved before late September 2013, their renewals, and taxes set without a vote. Ask the county auditor once, by December 31. Mobile homes count. Rentals don’t." },
    { was: "gets 5.7% off for tax year 2026", day: "2029-01-01", title: "15.38% off a part of the bill for the home you live in", text: "The home you own and live in gets 15.38% off from tax year 2029, up from 12.15% for 2028. It only comes off taxes that voters approved before late September 2013, their renewals, and taxes set without a vote. Ask the county auditor once, by December 31. Mobile homes count. Rentals don’t." },
  ],
  "oh coming-over-65": gone("goes up to 8.92% for tax year 2027"),
  "oh over-65": [{ was: "the first $29,700 of your home’s value for 2026", ...Y27, title: "Part of your home’s value isn’t taxed from 65, with an income limit", text: "If you are 65 or older, you pay no tax on a first part of your home’s value. For 2026 it was $29,700, and we don’t have the amount for 2027 yet. For 2027, your income in 2026, with your spouse’s, must have been $42,100 or less. It is only for the home you live in. Apply once to the county auditor, by December 31." }],
  "oh disability": [{ was: "the first $29,700 of your home’s value for 2026", ...Y27, title: "Part of your home’s value isn’t taxed if you are fully disabled, with an income limit", text: "If you are permanently and totally disabled, you pay no tax on a first part of your home’s value, at any age. For 2026 it was $29,700, and we don’t have the amount for 2027 yet. For 2027, your income in 2026, with your spouse’s, must have been $42,100 or less. Apply once to the county auditor, by December 31." }],
  "oh coming-yearly-rise": gone("an income of up to $42,100"),
  "tx yearly-rise-other": gone("This limit ends on December 31, 2026"),
  "wa over-65-amounts": gone("on $60,000 or 60 percent of the home’s value"),
  "wa over-65-income": [{ was: "For taxes in 2026 the highest limit is $84,000", ...JAN, until: "2029-12-31", text: "For taxes in 2027 to 2029 the highest limit is $101,000, in King County. Below lower limits you save more. Some costs, such as medicine and care, can be taken off your income first, or $7,500 without a list of them, and $7,500 for a spouse or partner." }],
  "wa veterans": [{ was: "From 2027 taxes, 40% is enough", ...JAN, text: "You need a VA rating of 40% or more, or pay at the 100% rate. For 2026 taxes it was 80%. Your income must be under your county’s limit. There is no age limit. Apply by December 31." }],
  "wa coming-yearly-rise": gone("The highest limit goes to $101,000 in King County"),
};

/* The day to appeal */

type Own = { say: string; text: string; page: Page };
/** The state's list of who has another day than most towns, read on December 26, 2026. */
const NEW_YORK: Page = { url: "https://www.tax.ny.gov/pit/property/contest/grievproced.htm", by: "New York State Department of Taxation and Finance" };
const COMPLAIN = "The assessor of your city or town values your home. To object, file a complaint by Grievance Day.";
const NYC: Own = {
  say: "New York City has dates of its own. Its Tax Commission must have your form by March 15 for class 1, which is most homes with up to three units, or by March 1 for every other class",
  text: "The city’s Department of Finance values your home, and your Notice of Property Value names its tax class. The Tax Commission must have your form by the last day, and gives nobody more time. If a new notice after February 1 raises the value, or lowers or takes away an exemption, you have 20 days from its date.",
  page: { url: "https://www.nyc.gov/site/taxcommission/about/challenging-notice-of-property-value.page", by: "New York City Tax Commission" },
};
const newYork = (who: Who): Own => {
  if (who.id === "ny/new-york" || within(who, ["new-york", "kings", "queens", "bronx", "richmond"])) return NYC;
  // A village can set values of its own, beside its town's.
  if (within(who, ["nassau"]))
    return {
      say: `In Nassau County, complain to the county’s Assessment Review Commission by March 1${who.kind === "city" ? ". A city or village that sets values of its own has another day for those, so ask its clerk" : ""}`,
      text: "The county values your home, and its Assessment Review Commission takes the complaint, not your town.",
      page: NEW_YORK,
    };
  if (who.kind === "city")
    return {
      say: "Cities and villages have days of their own to contest a value. In many villages it is in February, so ask your assessor or clerk early in the year",
      text: `${COMPLAIN} We don’t have the day of every city and village. A village can set values of its own, beside its town’s. Then each has its own form and its own day.`,
      page: NEW_YORK,
    };
  const [when, where] = within(who, ["suffolk"]) ? ["the third Tuesday in May", "the towns of Suffolk County"] : within(who, ["westchester"]) ? ["the third Tuesday in June", "the towns of Westchester County"] : ["the fourth Tuesday in May", "most towns"];
  return {
    say: `Contest your value by Grievance Day. In ${where} that is ${when}, so ask your assessor to confirm it${who.kind === "town" ? "" : ". Cities, villages, New York City and Nassau County have other days, some as early as February"}`,
    text: `${COMPLAIN} If you mail the form, it must be there by that day. Towns that share an assessor can choose a later one.`,
    page: NEW_YORK,
  };
};

/* The break at 65 that a county, a town or a school district gives in New York. "In most places by March 1" is true of the towns, and most
   people there don't live in one of them. The state's list, read on December 26, 2026: https://www.tax.ny.gov/pdf/current_forms/orpts/rp467i.pdf */
const RP467: Page = { url: "https://www.tax.ny.gov/pdf/current_forms/orpts/rp467i.pdf", by: "New York State Department of Taxation and Finance" };
/** "Exemption applications for the 2027-28 property tax year must be filed with the Nassau County Department of Assessment by January 4, 2027."
    The county's website lets no program in, so this is what a search engine shows of its form. Its page for veterans says January 2. */
const NASSAU: Page = { url: "https://www.nassaucountyny.gov/DocumentCenter/View/48752/2027-2028-Senior-New-Senior-Exemption-Application", by: "Nassau County Department of Assessment" };
const AT65 = "Your county, town or school district may take up to 50% off your home’s taxed value at 65, and a few take off up to 65%. Each sets its own income limit, between $3,000 and $50,000. With a bit more income you may get a smaller cut.";
const newYorkAt65 = (who: Who): Own | undefined => {
  if (who.kind === "state") return;
  if (who.id === "ny/new-york" || within(who, ["new-york", "kings", "queens", "bronx", "richmond"]))
    return {
      say: "At 65, up to 50% off the assessed value of your home in New York City, with an income of $58,399 or less",
      text: "New York City takes part of a home’s assessed value off at 65. It is called SCHE. With an income of $50,000 or less it is 50%, and above that it gets smaller, up to $58,399. The owners’ and their spouses’ income counts together. You must have owned the home for 12 months. Apply by March 15 for the tax year that starts July 1, and renew every two years.",
      page: { url: "https://www.nyc.gov/site/finance/property/landlords-sche.page", by: "New York City Department of Finance" },
    };
  const say = "At 65, up to 50% off your home’s taxed value, where your county, town or school district chose it, and up to the income it sets";
  if (within(who, ["nassau"]))
    return { say, text: `${AT65} In Nassau County the form for the tax year 2027-28 has to be there by January 4, 2027. In other years it is around January 2.`, page: NASSAU };
  if (within(who, ["westchester"]))
    return { say, text: `${AT65} In the towns of Westchester County the last day is May 1 or June 1, so ask your assessor which. A city there has a day of its own.`, page: RP467 };
  if (who.kind === "city")
    return { say, text: `${AT65} Cities have a day of their own, and in most villages with an assessor it is January 1. So ask your assessor or clerk early. In most towns it is March 1.`, page: RP467 };
};
/** Hawaii's counties make their own rules, and the state's records only have Oahu's. Nobody on Maui hears those as theirs. */
const COUNTIES: Page = { url: "https://files.hawaii.gov/tax/stats/trc/docs2025/2026-11-24-UHERO-Final-Report-2026-11-21.pdf", by: "Hawaii Tax Review Commission" };
const notOahu = (what: string) => (who: Who): Own | undefined =>
  who.kind === "state" || !["maui", "kauai", "hawaii"].includes(countyOf(who))
    ? undefined
    : {
        say: `Your county has its own rule ${what}. We don’t have it, so ask the county`,
        text: "In Hawaii each county decides about its own property tax. Ask your county’s real property tax office how much it is, who gets it, and what the last day for the form is.",
        page: COUNTIES,
      };

/** One more sentence for a place, after what the state's record says. */
export const ALSO: Record<string, (who: Who) => string | undefined> = {
  "ny disability": (who) => (within(who, ["nassau"]) ? "In Nassau County the form for the tax year 2027-28 has to be there by January 4, 2027." : undefined),
  "ny veterans": (who) => (within(who, ["nassau"]) ? "In Nassau County, hand in the form for the tax year 2027-28 by January 2, 2027. Its other forms have until January 4." : undefined),
};

/** The day of a place that has its own. A rule of the state isn't said there. */
export const OWN: Record<string, (who: Who) => Own | undefined> = {
  "ny appeal": newYork,
  "ny over-65-local": newYorkAt65,
  "hi over-65": notOahu("for older owners"),
  "hi disability": notOahu("for a disability"),
  "hi veterans": notOahu("for veterans"),
  "pa appeal": (who) =>
    who.id === "pa/philadelphia" || within(who, ["philadelphia"])
      ? {
          say: "In Philadelphia, appeal by the first Monday of October, for the next year’s tax",
          text: "The city’s Office of Property Assessment values your home. The Board of Revision of Taxes must have your appeal by the first Monday of October of the year before the tax. If your notice is dated after that day, you have 30 days from its date.",
          page: { url: "https://www.phila.gov/departments/board-of-revision-of-taxes/property-assessment-appeals/", by: "Philadelphia Board of Revision of Taxes" },
        }
      : within(who, ["allegheny"])
        ? {
            say: "Allegheny County has its own last day to appeal, so ask its board of assessment appeals",
            text: "The county assessment office values your home. We couldn’t read its page, so we don’t name the day. If you get a notice of a change, it says how long you have.",
            page: { url: "https://www.alleghenycounty.us/Services/Property-Assessments-and-Real-Estate/Appeals", by: "Allegheny County" },
          }
        : undefined,
  // May 15 is a Saturday in 2027.
  "tx appeal": (who) =>
    who.id === "tx/dallas" || within(who, ["dallas"])
      ? {
          say: "The appraisal district sets the value. In Dallas County, protest by May 17 in 2027, or within 30 days of when your notice was mailed, whichever is later",
          text: "The Dallas Central Appraisal District values your home. If you disagree, file a protest with its appraisal review board. The day is May 15, and where that is on a weekend or a holiday, the next business day.",
          page: { url: "https://www.dallascad.org/Forms/Protest_Process.pdf", by: "Dallas Central Appraisal District" },
        }
      : undefined,
  "wi appeal": (who) =>
    who.id === "wi/milwaukee"
      ? {
          say: "In Milwaukee, object in writing by 4:45 pm on the third Monday in May",
          text: "The city’s assessor sets the value. Talk to the assessor first, from the fourth Monday in April on. Then ask for the form and hand it in by the last day. When the tax bill comes in December, it is too late.",
          page: { url: "https://city.milwaukee.gov/assessor/appealsandassistance", by: "City of Milwaukee" },
        }
      : undefined,
};

/** The state's records as they hold on one day. */
export function onDay<R extends Rule>(rules: R[], state: string, today: string): R[] {
  return rules.flatMap((r) => {
    const turn = TURNED[`${state} ${r.id}`]?.findLast((t) => t.day <= today && r.text.includes(t.was));
    if (!turn) return [r];
    if (turn.text === "") return [];
    return [{ ...r, title: turn.title ?? r.title, text: turn.text ?? r.text, until: turn.until ?? "" }];
  });
}
/** It has run out, and nobody has brought the new one. */
export const over = (r: Rule, today: string) => !!r.until && r.until < today;
