/* What the site says about each source in plain words, and what it can work out about one from the data:
   how far back it goes, its known problems and which answers use it. Build time only. */
import { readdirSync } from 'node:fs';
import { resolve } from 'node:path';
import { find } from '../country/sources.ts';
import { onItsDay } from '../country/words.ts';
import { answers, load, nationalAnswers, sources, type Answer, type Source } from '../data.ts';

interface About {
  /** One or two sentences for someone who has never heard of it. No numbers. */
  what: string;
  /** Where the site shows it, besides the answers. */
  see?: { href: string; label: string };
}

export const GROUPS: { name: string; ids: string[] }[] = [
  { name: 'The state budget and state spending', ids: ['wa/spending-state-history', 'wa/spending-state', 'wa/spending-agencies', 'wa/budget-operating', 'wa/budget-funding', 'wa/budget-transportation', 'wa/budget-capital', 'wa/budget-revenue', 'wa/budget-outlook', 'wa/taxes-debt', 'wa/taxes-bonds', 'wa/taxes-local-debt', 'wa/taxes-pensions', 'wa/taxes-city-pensions'] },
  { name: 'Who the state pays', ids: ['wa/payments', 'wa/lawsuits-payouts', 'wa/spending-health-plans', 'wa/spending-home-care', 'wa/spending-care', 'wa/budget-health', 'wa/spending-medicaid', 'wa/payments-contracts', 'wa/lawsuits-claims', 'wa/lawsuits-forecast'] },
  { name: 'Taxes', ids: ['wa/taxes-property', 'wa/taxes-state-rankings', 'wa/taxes-property-votes', 'wa/taxes-homeowners', 'wa/taxes-comparison', 'wa/taxes-households', 'wa/taxes-paychecks', 'wa/taxes-law-estimates', 'wa/taxes-exemptions', 'wa/taxes-rules', 'wa/taxes-sales-rates'] },
  { name: 'Cities, counties and special districts', ids: ['wa/spending-cities-and-counties', 'wa/spending-local-services', 'wa/spending-local-accounts', 'wa/spending-local-homelessness', 'wa/spending-police', 'wa/spending-seattle-and-king-county', 'wa/services-fire', 'wa/about-city-workers', 'wa/taxes-city-services'] },
  { name: 'Schools', ids: ['wa/spending-schools', 'wa/audits-schools', 'wa/spending-teachers', 'wa/elections-schools', 'wa/budget-school-construction', 'wa/spending-school-construction', 'wa/results-schools', 'wa/results-student-groups', 'wa/results-college-enrollment', 'wa/results-national-tests', 'wa/results-tests-by-state', 'wa/spending-school-comparisons', 'wa/spending-schools-by-state', 'wa/spending-school-programs', 'wa/spending-school-pay', 'wa/results-disability'] },
  { name: 'People, inflation and pay', ids: ['wa/about-population', 'wa/about-income-and-inflation', 'wa/about-seattle-inflation', 'wa/about-pay', 'wa/about-wages', 'wa/about-city-locations'] },
  { name: 'What the money was for', ids: ['wa/budget-road-projects', 'wa/results-road-projects', 'wa/spending-homelessness', 'wa/results-homelessness', 'wa/results-children-in-care', 'wa/results-housing-outcomes', 'wa/services-homelessness', 'wa/about-housing', 'wa/results-crime', 'wa/results-other-offenses', 'wa/results-theft', 'wa/results-federal-crime-counts', 'wa/results-crime-by-state', 'wa/results-recent-crime', 'wa/results-crime-survey', 'wa/spending-police-pay', 'wa/results-state-crime-surveys', 'wa/results-deaths', 'wa/results-traffic', 'wa/services-court-tickets', 'wa/services-traffic-cameras', 'wa/seattle/services', 'wa/services-city-cameras', 'wa/services-state-patrol'] },
];

const ABOUT: Record<string, About> = {
  'wa/spending-state-history': { what: "What the state really spent and took in each year, from its audited yearly reports and the Legislature's records. It also counts state workers and the people served by large programs.", see: { href: '/wa', label: 'The state on one page' } },
  'wa/spending-state': { what: "The Legislature's records of what each state agency spent from the main account each year, and what kinds of things all state operating money paid for, such as pay, contracts and grants." },
  'wa/spending-agencies': { what: "The Legislature's records of how many people work at each state agency, which agencies hire outside experts, and what the children's department and the health coverage agency spend on each program." },
  'wa/budget-operating': { what: 'The plan lawmakers pass for day-to-day services such as health care, schools and prisons. It covers two years at a time.', see: { href: '/wa', label: 'The state on one page' } },
  'wa/budget-funding': { what: 'Which accounts pay for the budget for day-to-day services, how much of it is federal money, and what each big state tax is expected to bring in.', see: { href: '/wa', label: 'The state on one page' } },
  'wa/budget-transportation': { what: 'The separate plan for highways, ferries and most of the State Patrol.', see: { href: '/wa', label: 'The state on one page' } },
  'wa/budget-capital': { what: 'The separate plan for building and repairing things, such as schools, parks and state offices.', see: { href: '/wa/places', label: 'Projects in your county' } },
  'wa/budget-revenue': { what: "Money coming into the General Fund, federal money included, next to what the state planned for." },
  'wa/budget-outlook': { what: "The official forecasts of the state's money, and the estimates that legislative staff and the governor's office made for the next budget." },
  'wa/taxes-debt': { what: 'What the state owes on bonds and leases, and how much of what it promised in pensions is already set aside.', see: { href: '/wa', label: 'The state on one page' } },
  'wa/taxes-bonds': { what: "What the state's bonds paid for, how much it borrowed last year and how much lawmakers have approved, from the State Treasurer. It also has what the state expects to pay for retiree health care, legal claims and injured workers." },
  'wa/taxes-local-debt': { what: 'A Census Bureau survey of what state and local governments owe in every state. It shows how Washington compares, and which local governments here owe the most.' },
  'wa/taxes-pensions': { what: "What the state's pension plans hold and have promised, how many people are paid and how much, who pays in, and what the investments earned. It also has the State Actuary's estimates for two new pension laws." },
  'wa/taxes-city-pensions': { what: 'How much Seattle, Tacoma and Spokane have set aside for the pensions they promised their own workers, from the Census Bureau. It also has the share of workers who are offered a pension.' },
  'wa/payments': { what: "The state's online checkbook. It lists payments to companies, nonprofits, local governments and other state agencies.", see: { href: '/wa/payments', label: 'Search who got paid' } },
  'wa/lawsuits-payouts': { what: 'What the state paid to settle claims against it and to pay court judgments, and what it cost to defend itself.' },
  'wa/lawsuits-claims': { what: 'How many claims people filed against the state, how many cost a lot, and when the harm happened in the largest ones. We keep no names.' },
  'wa/lawsuits-forecast': { what: 'What the state expects old and waiting claims to cost, the money lawmakers added in 2026 to pay them, and what the governor proposes.' },
  'wa/results-children-in-care': { what: 'How many children were abused or neglected while in the care of the state, by where they were placed.' },
  'wa/spending-health-plans': { what: 'What the five insurers that run most Apple Health plans took in, spent on care, and made or lost. It also counts the people in their plans.' },
  'wa/spending-home-care': { what: 'What the state pays for an hour of home care, what caregivers earn, and what different kinds of long-term care cost for a month.' },
  'wa/spending-care': { what: "How many people get care the state helps pay for, what lawmakers set aside to expand it, and how much of Medicaid the federal government pays. It comes from the Legislature's budget notes, the federal Medicaid agency and the governor's budget book." },
  'wa/budget-health': { what: "What health and long-term care cost in all money each year, and what the bigger raises and new programs since 2019 were budgeted for a year. It comes from the Legislature's spending records, its budget notes and the budget law." },
  'wa/spending-medicaid': { what: 'What Medicaid spends on drugs, Medicare bills and offices in Washington and in other states, what auditors found, how long people wait in jail for a hospital bed, and what is expected next. It comes from federal and state agencies.' },
  'wa/payments-contracts': { what: "The contract the state uses to have a company hand out money from its Medicaid projects. It comes from the state's yearly list of agency contracts." },
  'wa/taxes-rules': { what: 'What state law says about the tax on your home: how much of its value is taxed, how fast the tax can grow, who gets a break and how to appeal. It also has the rules for the sales tax.' },
  'wa/taxes-sales-rates': { what: 'The total sales tax you pay in each city and county, from the Department of Revenue. A county’s rate is for places outside its cities.' },
  'wa/taxes-property': { what: 'Every property tax that every local government and the state billed, district by district.', see: { href: '/wa/places', label: 'Property tax where you live' } },
  'wa/taxes-property-votes': { what: 'Which property taxes voters had to approve, how fast the rest were allowed to grow, what houses and other property are worth, and what relief for seniors and people with disabilities saved them.' },
  'wa/taxes-homeowners': { what: 'What homeowners across the state and the country told the Census Bureau they pay in property tax each year.' },
  'wa/taxes-comparison': { what: "How Washington's state and local taxes compare with other states, from Census Bureau records that the state Department of Revenue puts together." },
  'wa/taxes-state-rankings': { what: "Where Washington ranked among the 50 states for state and local taxes in 2023, the newest count, from the state's budget office." },
  'wa/taxes-households': { what: "Official estimates of what households with different incomes pay in taxes. Two come from the state's own models and one from the District of Columbia, which compares an example family in the largest city of each state. We use Seattle, Portland and Boise." },
  'wa/taxes-paychecks': { what: "What comes out of pay for two state insurance programs, Paid Family and Medical Leave and WA Cares. The state does not count these premiums as taxes." },
  'wa/taxes-law-estimates': { what: "What the state's forecasters expected the largest tax increases of 2025 to bring in, from when the laws passed." },
  'wa/taxes-exemptions': { what: "The state's study of what its tax exemptions are worth, and the reports that companies must file when they use certain tax breaks." },
  'wa/spending-cities-and-counties': { what: 'The financial report that each city, county and special district files with the State Auditor every year.', see: { href: '/wa/places', label: 'Look up a place' } },
  'wa/spending-local-accounts': { what: 'A closer look at a few kinds of income in those same reports, such as fines and money the state shares with cities and counties.', see: { href: '/wa/places', label: 'Look up a place' } },
  'wa/spending-local-services': { what: 'What cities, counties and fire districts told the State Auditor their money paid for, sorted by purpose, without water, sewer, garbage and power. It also shows the federal pandemic aid they got.', see: { href: '/wa/places', label: 'Look up a place' } },
  'wa/spending-seattle-and-king-county': { what: 'What Seattle and King County spent on each kind of service over ten years, from the yearly reports that outside auditors check.' },
  'wa/services-fire': { what: 'How many calls fire departments told the state they answered, and how many firefighters and police officers belong to the state pension plan for them.' },
  'wa/spending-police': { what: 'What cities and counties told the State Auditor their police money was used for, what they were paid for policing other places, and what they spent on large purchases such as cars.' },
  'wa/spending-schools': { what: 'What every school district took in, spent and saved, how many students it had, and how many people it employed.', see: { href: '/wa/places', label: 'Look up a school district' } },
  'wa/audits-schools': { what: "The state's letters to school districts that could not balance their budgets, with the reasons each letter gives and which districts are still under the state's rules." },
  'wa/spending-teachers': { what: "The state's yearly count of what full-time classroom teachers are paid on average, with and without extra contracts, and what their benefits cost." },
  'wa/elections-schools': { what: 'The levies and bonds that school districts asked voters to approve, and how the votes came out.' },
  'wa/budget-school-construction': { what: 'Where the money for new schools and major repairs comes from across the state, such as bonds, local taxes and the state.' },
  'wa/spending-school-construction': { what: 'How fast the price of putting up a new school building has risen across the country. It is national because nobody publishes one for Washington.' },
  'wa/results-schools': { what: "The state's own numbers on test scores, attendance and graduation for each district." },
  'wa/results-national-tests': { what: 'A national test given to a sample of students in every state, sometimes called the Nation\'s Report Card. It lets you compare Washington with the country.' },
  'wa/results-student-groups': { what: "The state's own test scores for each grade and for groups such as girls, boys and children learning English. It also counts students who missed a lot of school." },
  'wa/results-college-enrollment': { what: "The state's count of how many high school graduates started at a college within a year." },
  'wa/results-tests-by-state': { what: 'Scores from the same national test in every state, so Washington can be set beside states such as Mississippi and Louisiana.' },
  'wa/spending-school-comparisons': { what: 'What the Census Bureau says public schools spend per student each year, worked out the same way in every state.' },
  'wa/spending-schools-by-state': { what: 'What the Census Bureau says it costs to run public schools for a year, per student, in all fifty states.' },
  'wa/spending-school-programs': { what: "What each school district spent on special education, how much state levy help it got, and how much it used from technology levies." },
  'wa/spending-school-pay': { what: 'How much extra the state adds to school salaries in each district, mostly because homes there cost more.' },
  'wa/results-disability': { what: 'How many of the students in each school district have a disability and qualify for special education.' },
  'wa/about-population': { what: "The state's official count or estimate of how many people live in each city and county every April." },
  'wa/about-income-and-inflation': { what: 'Inflation, which is how fast prices rise, and how much people here earn. We use it to tell whether a bigger number is really bigger.' },
  'wa/about-seattle-inflation': { what: 'How fast different everyday costs, such as groceries, housing and gasoline, rose in the Seattle area. It is the only part of Washington that the Bureau of Labor Statistics surveys by itself.' },
  'wa/about-pay': { what: 'What jobs in Washington pay, from the records employers file for unemployment insurance.' },
  'wa/about-wages': { what: 'All the wages and salaries paid at jobs in Washington, added together, from the U.S. Bureau of Economic Analysis.' },
  'wa/about-city-locations': { what: 'Where each city and town is, so we can put it on the map.' },
  'wa/budget-road-projects': { what: 'The lists of highway and ferry projects that lawmakers attach to each transportation budget, with what each project was expected to cost.' },
  'wa/results-road-projects': { what: "The federal government's index of what highway construction costs, and dated estimates, bids and plans for some of Washington's largest road, bridge, culvert and ferry projects." },
  'wa/spending-homelessness': { what: 'What each county and its service providers say they spent on shelter, housing and prevention, and who paid for it.' },
  'wa/results-homelessness': { what: 'Two counts of people without a home. One is made by volunteers on a single night. The other comes from state records of people who used services.' },
  'wa/results-housing-outcomes': { what: 'How many people came to homeless programs for the first time each year, left them for housing, and came back.' },
  'wa/services-homelessness': { what: 'What homeless programs offer and which funds pay for them, how many people were homeless at some point in a year, and what homeless adults need.' },
  'wa/spending-local-homelessness': { what: 'What cities and counties say their homeless services money paid for, such as their own staff or groups they hired.' },
  'wa/about-housing': { what: 'What renters in Washington typically pay, and how many rentals stand empty, from two Census Bureau surveys.' },
  'wa/results-crime': { what: 'Crimes reported to police in Washington, and how many officers each department has.' },
  'wa/results-other-offenses': { what: 'Drug crimes, vandalism, fraud and simple assaults that each police department recorded, from 2019 on.' },
  'wa/results-theft': { what: 'What kinds of theft were reported in Washington each year, such as shoplifting, and what share of reported crimes the police solved.' },
  'wa/results-federal-crime-counts': { what: "The FBI's yearly estimate of crime in Washington and the whole country. It fills in for police departments that did not report." },
  'wa/results-crime-survey': { what: 'A yearly survey that asks households across the country whether they were victims of a crime. It counts crimes that nobody reported to the police.' },
  'wa/results-crime-by-state': { what: "The FBI's yearly estimate of crime in every state. It shows how Washington compares with the others." },
  'wa/results-recent-crime': { what: "Crimes that police in Washington's largest cities have reported to the FBI, month by month, next to the same months a year earlier." },
  'wa/results-state-crime-surveys': { what: 'What households in Washington and other large states told a federal survey about crimes against them, and whether police heard about them.' },
  'wa/results-deaths': { what: 'How many Washington residents were killed and how many died of a drug overdose, from death certificates.' },
  'wa/spending-police-pay': { what: 'A Census Bureau survey of how many police officers work for state and local governments in every state, and what they were paid in March.' },
  'wa/about-city-workers': { what: 'How many people work in each city, wherever they live. It comes from a Census Bureau survey taken over five years.' },
  'wa/taxes-city-services': { what: 'What the city and its separate fire, library and pool districts each charge in property tax, in Spokane, Spokane Valley, Tukwila and Burien.' },
  'wa/results-traffic': { what: 'Deaths and serious injuries on the road, and the traffic tickets filed in court.' },
  'wa/services-court-tickets': { what: 'How many traffic tickets officers filed in court each year, across the state and in each city. It leaves out parking and camera tickets.' },
  'wa/services-traffic-cameras': { what: 'The first statewide report on the cameras that ticket drivers for running red lights and speeding: where they are, how many tickets they sent and what a camera costs and brings in.' },
  'wa/seattle/services': { what: "How many tickets each of Seattle's school zone cameras sent out every year since 2013, and how much was paid in fines." },
  'wa/services-city-cameras': { what: 'What cities themselves say about their traffic cameras: what they cost, what the camera companies are paid, where the ticketed cars come from and how many drivers get a second ticket.' },
  'wa/services-state-patrol': { what: 'How many State Patrol trooper jobs are filled, how many drivers troopers stop, and who gets a ticket. It also counts speeding tickets across the state.' },
};
/* A council that a program keeps up to date says what it covers itself. */
const councils = sources().flatMap((s) => { const f = find(s.id); return f?.meta.adapter ? [f] : []; });
for (const f of councils) ABOUT[f.id] = { what: onItsDay(f.meta.covers, f.meta.retrieved), see: { href: `/${f.place}`, label: 'The council on the page of its place' } };
if (councils.length) GROUPS.push({ name: 'City and county councils', ids: councils.map((f) => f.id) });
/* A new source needs words before the site can be built. This names every one that is missing them. */
{
  const listed = GROUPS.flatMap((g) => g.ids), lost = sources().filter((s) => !ABOUT[s.id] || !listed.includes(s.id));
  if (lost.length) throw new Error(`${lost.length === 1 ? 'A source has' : `${lost.length} sources have`} no description on the site. Open site/src/lib/source-words.ts and do two things for each:
${lost.map((s) => `
  ${s.id} ("${s.title}", ${s.publisher})
${ABOUT[s.id] ? '' : `    - Add it to ABOUT:   ${s.id}: { what: 'One or two sentences for someone who has never heard of it. No numbers.' },\n`}${listed.includes(s.id) ? '' : `    - Add '${s.id}' to the group it belongs to in GROUPS.\n`}`).join('')}
If its address in the data opens a raw file or code, also add the page for people to READER_URL in site/src/data.ts.`);
}
export const about = (id: string): About => ABOUT[id];

/* ---------- what a measure means ---------- */

const ALL_FUNDS = 'It covers nearly everything the state runs with taxes, fees and federal money. It leaves out parts that pay their own way, such as the lottery, and money held for others, such as pensions.';
const STATE_SHARE = 'It leaves out federal money.';
/** Plain words for measures whose own definition is written in accounting codes. The page shows both. */
const MEANS: Record<string, string> = {
  'wa/spending-cities-and-counties/sao_spending': 'Everything the government spent in a year to run its services. It leaves out construction, debt payments and transfers between its own accounts.',
  'wa/spending-cities-and-counties/sao_revenue': 'Everything the government took in during a year, such as taxes, fees, utility bills and grants. Borrowed money is not counted.',
  'wa/spending-cities-and-counties/sao_capital': 'What it spent on building and buying things that last, such as streets, pipes and trucks. This is not part of total spending.',
  'wa/spending-cities-and-counties/sao_debt_payments': 'What it paid on its loans and bonds in the year. This is not part of total spending.',
  'wa/spending-cities-and-counties/sao_debt_load': 'Out of all the money it took in, the share that went to debt payments.',
  'wa/spending-cities-and-counties/sao_general_coverage': 'How long the main account could keep paying its costs if no more money came in. We show it in days on this site.',
  'wa/spending-cities-and-counties/sao_governmental_coverage': 'The same test for all of its tax-supported accounts together.',
  'wa/spending-cities-and-counties/sao_enterprise_coverage': 'The same test for each service that charges its customers, such as water or garbage.',
  'wa/spending-cities-and-counties/sao_enterprise_debt_load': "For each service that charges its customers, the share of that service's income that goes to debt payments.",
  'wa/spending-cities-and-counties/sao_margin': 'What was left of the money it took in after paying its costs and its debt, as a share of that money.',
  'wa/spending-local-accounts/local_fines': 'Money from traffic tickets, parking tickets, court fines and late fees, one line for each kind.',
  'wa/spending-local-accounts/local_shared_state': 'Money the state collects and passes on to cities and counties, such as part of the gas tax.',
  'wa/spending-local-accounts/local_utilities': 'What customers paid for city or county services such as water, sewer, garbage and power.',
  'wa/taxes-debt/debt_total': 'Everything the state owed on bonds, leases and similar deals on June 30. It is a balance, so do not add one year to the next.',
  'wa/taxes-debt/debt_per_person': "The state's debt divided by the number of people who live here.",
  'wa/taxes-debt/debt_income_share': "The state's debt compared with the income of everyone who lives here.",
  'wa/taxes-debt/debt_payments': 'What the state paid in a year on what it owes, both the amount borrowed and the interest.',
  'wa/taxes-debt/debt_limit': 'The most the law lets the state pay in one year on the bonds the limit covers.',
  'wa/taxes-debt/debt_peak': 'The largest payment the state expects to make in any one year on the bonds it already has.',
  'wa/taxes-debt/debt_available': 'How much room is left under the limit.',
  'wa/taxes-debt/debt_used': 'How much of the limit is taken up by the bonds the state already has.',
  'wa/taxes-debt/debt_rate': 'The limit is a share of what the state usually takes in. This is that share.',
  'wa/spending-state-history/governmental_spending': `What the state spent in a year. ${ALL_FUNDS}`,
  'wa/spending-state-history/governmental_revenue': `What the state took in during a year, not counting borrowed money. ${ALL_FUNDS}`,
  'wa/spending-state-history/governmental_taxes': `State taxes collected in a year, by kind. ${ALL_FUNDS}`,
  'wa/spending-state-history/acfr_general_spending': "What the state spent from its General Fund, including the federal money that passes through it.",
  'wa/spending-state-history/acfr_general_revenue': 'What came into the General Fund, including federal money.',
  'wa/spending-state-history/acfr_general_taxes': 'The taxes that went into the General Fund, by kind.',
  'wa/spending-state-history/gfs_spending': `What the state spent from its own share of the General Fund. ${STATE_SHARE}`,
  'wa/spending-state-history/gfs_cash_revenue': `What came into the state's own share of the General Fund. ${STATE_SHARE}`,
  'wa/spending-state-history/gfs_fte': "State jobs paid from the state's own share of the General Fund.",
  'wa/spending-state-history/outlook_actual_spending': `What the state spent from its main account: its own share of the General Fund and a few related funds, with no federal money. This is what most people mean by "the state budget." ${STATE_SHARE}`,
  'wa/spending-state-history/outlook_cash_revenue': `What came into its main account: its own share of the General Fund and a few related funds. ${STATE_SHARE}`,
  'wa/spending-state-history/budgeted_spending': 'What agencies really spent from every account that a state budget controls, including federal money, construction and roads.',
  'wa/spending-state-history/state_fte': 'State jobs, counted as full-time. Two half-time jobs count as one. Teachers and others who work for school districts are not included.',
  'wa/spending-state-history/budget_stabilization': "What was in the state's rainy day fund on June 30.",
  'wa/about-income-and-inflation/cpi_us': 'Inflation across the country, from the prices of everyday things. This is what we use to take inflation out of a number.',
  'wa/about-income-and-inflation/cpi_seattle': 'The same measure for the Seattle area only.',
  'wa/about-income-and-inflation/pce_ipd': 'Another measure of inflation, which the state uses in its own budget work.',
  'wa/about-income-and-inflation/personal_income': 'All the income of everyone who lives here, including wages, business income, interest and benefits such as Social Security.',
  'wa/payments/state_payments_total': 'Every payment in the checkbook for the year, added up.',
  'wa/about-pay/average_annual_pay': 'All wages paid divided by the number of jobs. A few very high salaries pull it up, so most jobs pay less.',
  'wa/about-pay/covered_jobs': 'How many jobs there are, not how many people work. Someone with two jobs counts twice.',
};
export const means = (id: string) => MEANS[id];

/* ---------- how far back ---------- */

/** The year a period starts or ends in, to put different kinds of year in order. */
const year = (p: string) => Number(p.match(/\d{4}/)?.[0] ?? 0);
const ends = (periods: string[]): [string, string] | undefined => {
  const sorted = periods.filter((p) => year(p)).sort((a, b) => year(a) - year(b));
  return sorted.length ? [sorted[0], sorted.at(-1)!] : undefined;
};
/** The first and last period of one measure. */
export const span = (m: Source['measures'][number]) => ends([m.first_period, m.last_period].filter((p) => p !== undefined && p !== null));
/** The first and last period of anything in a source. */
export const reach = (s: Source): [string, string] | undefined => ends(s.measures.flatMap((m) => span(m) ?? []));
export const spanWords = (e?: [string, string]) => (!e ? undefined : e[0] === e[1] ? e[0] : `${e[0]} to ${e[1]}`);

/* ---------- known problems ---------- */

interface Note { measure_id: string; period: string; category: string; kind: 'series_break' | 'likely_error' | 'context'; note: string }
export interface Problem { text: string; kind: Note['kind']; when: string; count: number; about?: string }
let filed: Map<string, Note[]> | undefined;
function everyNote(): Map<string, Note[]> {
  if (filed) return filed;
  filed = new Map();
  const of = new Map(sources().flatMap((s) => s.measures.map((m) => [m.id, s.id] as const)));
  const root = resolve(process.env.SITE_DATA ?? '../build/site');
  const all = [...load<{ notes: Note[] }>('state.json').notes, ...['places', 'schools', 'districts'].flatMap((d) => readdirSync(resolve(root, d)).filter((f) => f.endsWith('.json')).flatMap((f) => load<{ notes?: Note[] }>(`${d}/${f}`).notes ?? []))];
  for (const n of all) { const id = of.get(n.measure_id); if (id) { if (!filed.has(id)) filed.set(id, []); filed.get(id)!.push(n); } }
  return filed;
}
/** Each different note once, the ones about the state first. Notes that differ only in a year are one. */
export function problems(id: string): Problem[] {
  const seen = new Map<string, { text: string; kind: Note['kind']; years: Set<string>; parts: Set<string>; count: number }>();
  for (const n of everyNote().get(id) ?? []) {
    const text = n.note.replace(/changed more than (\w+) from (?:FY)?\d{4}\b/, 'changed more than $1 from one year to the next'), key = `${n.kind}|${text}`;
    const row = seen.get(key) ?? { text, kind: n.kind, years: new Set<string>(), parts: new Set<string>(), count: 0 };
    row.count++; row.years.add(n.period); row.parts.add(n.category); seen.set(key, row);
  }
  return [...seen.values()].map((r) => { const e = ends([...r.years]); const [part] = r.parts; return { text: r.text, kind: r.kind, count: r.count, about: r.parts.size === 1 && part && !r.text.includes(part) ? part.replace(/ \([^)]*\d{3,}[^)]*\)$/, '') : undefined, when: e ? spanWords(e)! : [...r.years][0] ?? '' }; });
}

/* ---------- who uses it ---------- */

const usedBy = (a: Answer) => new Set([...Object.values(a.figures).map((f) => f.source_id), ...Object.values(a.places ?? {}).flatMap((p) => p.chart.source_ids ?? []), ...Object.values(a.charts).flatMap((c) => [...(c.source_ids ?? []), ...(c.result?.source_ids ?? [])])]);
export const usedIn = (id: string) => (id.startsWith('us/') ? nationalAnswers() : answers()).filter((a) => usedBy(a).has(id));

const BASIS: Record<string, string> = {
  enacted_budget: 'An approved budget', proposed_budget: 'A proposed budget', filed_actual: 'Reported after the year ended', forecast: 'A forecast or estimate', payment: 'Payments made', levy: 'Amounts billed', count: 'A count', context: 'For comparison',
};
/** What kind of figure it is. A budget, a payment and a forecast are never mixed. */
export const basis = (id?: string) => (id && BASIS[id] ? BASIS[id] : undefined);

const OURS = /(?<![\w/@.:])[a-z]+_[a-z_]+\b/g;
let labels: Map<string, string> | undefined;
/** A definition may point to another measure by the name it has in our files. A reader gets its label, and a sentence that points to something without one is left out. */
export function readable(text: string): string {
  labels ??= new Map(sources().flatMap((s) => (s.measures ?? []).map((m) => [m.id.slice(m.id.lastIndexOf('/') + 1), m.label])));
  return text.split(/(?<=[.!?])\s+/).flatMap((sentence) => {
    const plain = sentence.replace(OURS, (id) => (labels!.has(id) ? `“${labels!.get(id)}”` : id)).replace(/ in [a-z]+_[a-z_]+\b/g, '');
    return new RegExp(OURS.source).test(plain) ? [] : [plain];
  }).join(' ');
}
