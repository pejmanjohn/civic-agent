/* One question, said five ways. All five have to mean the same thing. {p} is a place, as people call it. The first way is
   plain, and the others use other words, no question mark, and the spelling mistakes that people make. "Budget" isn't among them:
   it is what a place plans to spend, and test/budget.test.mjs holds it. */

const cities =
  "Tulsa, Oklahoma=ok/tulsa|Butte, Montana=mt/butte-silver-bow|Tacoma, WA=wa/tacoma|NYC=ny/new-york|Haines, Alaska=ak/haines-borough|Philly=pa/philadelphia|Boise=id/boise|Columbus Ohio=oh/columbus|St. Louis=mo/st-louis|Anaconda, Montana=mt/anaconda-deer-lodge|Baton Rouge=la/baton-rouge|Fargo ND=nd/fargo|Cook County, Illinois=il/cook-county|King County, Washington=wa/king-county|Yakima=wa/yakima|Macon, Georgia=ga/macon-bibb|Marfa, Texas=tx/marfa|Buffalo, New York=ny/buffalo";
const schools =
  "Seattle=wa/schools/seattle|Tulsa=ok/schools/tulsa|Buffalo, New York=ny/buffalo|Mobile, Alabama=al/schools/mobile-county|Butte, Montana=mt/schools/butte|Boston=ma/boston|Houston=tx/schools/houston|Las Vegas=nv/schools/clark-county";
const list = (text) =>
  text.split("|").map((x) => {
    const [name, id] = x.split("=");
    return { name, id };
  });
const some = (from, ...at) => at.map((i) => list(from)[i]);

export const wordings = [
  {
    topic: "police",
    says: [
      "How much does {p} spend on police?",
      "what do the cops cost in {p}",
      "{p} police spending",
      "price of policing per person in {p}",
      "how much money goes to law enforcment in {p}",
    ],
    places: some(cities, 0, 1, 2, 3, 4, 5, 7, 8, 12, 14, 15),
  },
  {
    topic: "police",
    asks: "change",
    says: [
      "Is {p} spending more or less on police?",
      "has police spending gone up in {p}",
      "{p} cops spending over time",
      "are we paying more for police than before in {p}",
      "is the polise spending growing in {p}?",
    ],
    places: some(cities, 0, 3, 6, 7, 11),
  },
  {
    topic: "fire",
    says: [
      "How much does {p} spend on fire protection?",
      "what does the fire department cost {p}",
      "{p} firefighters spending",
      "cost of firefighting per resident {p}",
      "how much is spent on the fire deparment in {p}",
    ],
    places: some(cities, 0, 1, 2, 6, 10),
  },
  {
    topic: "roads",
    says: [
      "How much does {p} spend on roads?",
      "street spending in {p}",
      "what do streets cost {p} per person",
      "{p} road spending",
      "how much does {p} pay for its raods",
    ],
    places: some(cities, 0, 5, 7, 11, 12, 13),
  },
  {
    topic: "libraries",
    says: [
      "How much does {p} spend on libraries?",
      "what does the library cost in {p}",
      "{p} library spending",
      "cost of the public library per person, {p}",
      "money for the libary in {p}",
    ],
    places: some(cities, 0, 7, 10, 17),
  },
  {
    topic: "parks",
    says: [
      "How much does {p} spend on parks?",
      "what do parks and rec cost in {p}",
      "{p} parks and recreation spending",
      "how much goes to parks per resident in {p}",
      "park spendng {p}",
    ],
    places: some(cities, 0, 2, 6, 11),
  },
  {
    topic: "spending",
    says: [
      "How much does {p} spend?",
      "what is the total spending of {p}",
      "total spending in {p}",
      "how much money does {p} spend in all",
      "overall expenditures {p}",
    ],
    places: some(cities, 0, 1, 2, 3, 6, 13, 16),
  },
  {
    topic: "biggest",
    says: [
      "What does {p} spend the most on?",
      "where does the money go in {p}",
      "{p} biggest expense",
      "what is the largest part of the spending in {p}",
      "where do our tax dollars go in {p}",
    ],
    places: some(cities, 0, 5, 6, 7, 12),
  },
  {
    topic: "money-in",
    says: [
      "where does {p} get its money",
      "Where does the money for {p} come from?",
      "how much money does {p} take in",
      "{p} revenue",
      "sources of revenue in {p}",
    ],
    places: some(cities, 0, 1, 2, 5, 9, 13),
  },
  {
    topic: "interest",
    says: [
      "how much interest does {p} pay on its debt",
      "interest on debt in {p}",
      "What does {p} pay in interest on its bonds?",
      "{p} debt interest",
      "how much interest is {p} paying on loans",
    ],
    places: some(cities, 0, 1, 3, 5, 9, 12),
  },
  {
    topic: "debt",
    says: [
      "How much does {p} owe?",
      "{p} debt",
      "how much debt does {p} have",
      "is {p} in debt",
      "how deep in debt is {p} right now",
    ],
    places: some(cities, 0, 1, 3, 7, 11, 16),
  },
  {
    topic: "tax-bill",
    says: [
      "What does a typical homeowner in {p} pay in property tax?",
      "property taxes in {p}",
      "how much are property taxes in {p}",
      "average property tax bill {p}",
      "{p} proprety tax on a house",
    ],
    places: some(cities, 0, 1, 2, 6, 7, 12, 13, 16),
  },
  {
    topic: "property-tax",
    says: [
      "How much property tax does {p} collect?",
      "property tax revenue {p}",
      "how much does {p} take in from property taxes",
      "{p} property tax collected",
      "how much money does {p} raise with property tax",
    ],
    places: some(cities, 0, 2, 6, 12),
  },
  {
    topic: "receipt",
    says: [
      "Where does my property tax go in {p}?",
      "who gets my property tax in {p}",
      "what does my property tax pay for in {p}",
      "where do property taxes go {p}",
      "property tax breakdown {p}",
    ],
    places: some(cities, 0, 2, 6),
  },
  {
    topic: "receipt",
    says: [
      "how much of my property tax goes to schools in {p}",
      "where does the money from property tax go {p}",
      "who gets the property tax money in {p}",
      "what are property taxes used for in {p}",
      "where does my house tax go {p}",
    ],
    places: some(cities, 5, 7),
  },
  {
    topic: "property-tax-why",
    says: [
      "Why is my property tax going up in {p}?",
      "why did my property taxes go up in {p}",
      "why are property taxes so high in {p}",
      "who raised my property tax in {p}",
      "why did my tax bill jump {p}",
    ],
    places: some(cities, 0, 2, 6, 7),
  },
  {
    topic: "property-tax-why",
    says: [
      "my taxes went up {p}",
      "taxes keep rising in {p}",
      "property taxes went up {p}",
      "why is my tax bill higher than last year {p}",
      "is property tax going up in {p}",
    ],
    places: some(cities, 1, 8),
  },
  {
    topic: "property-tax-why",
    says: [
      "why did my escrow go up {p}",
      "escrow shortage because of property tax {p}",
      "my mortgage payment went up because of taxes {p}",
      "my escrow doubled {p}",
      "why is my escrow so high {p}",
    ],
    places: some(cities, 3, 6),
  },
  {
    topic: "property-tax-why",
    says: [
      "why did my assessment go up {p}",
      "my assessed value went up why {p}",
      "why did the school levy go up in {p}",
      "why is my school tax going up {p}",
      "is the property tax rate going up in {p}",
    ],
    places: some(cities, 5, 7),
  },
  {
    topic: "property-tax-why",
    says: [
      "propery tax increase {p}",
      "why are my proprety taxes going up so much {p}",
      "property tax hike {p}",
      "how come my property tax doubled {p}",
      "whats making property taxes rise in {p}",
    ],
    places: some(cities, 0, 11),
  },
  {
    topic: "property-tax-why",
    says: [
      // Not "did the county raise property taxes": that asks what was decided. See when.ts.
      "did they raise my property taxes {p}",
      "county raised my taxes {p}",
      "why are they raising my taxes {p}",
      "who is responsible for my property tax increase {p}",
      "real estate taxes went up {p}",
    ],
    places: some(cities, 4, 13),
  },
  {
    topic: "murder",
    asks: "level",
    says: [
      "How many murders were there in {p}?",
      "{p} homicides",
      "number of murders in {p}",
      "how many homicides did {p} have",
      "murders reported in {p}",
    ],
    places: list(
      "North Little Rock, Arkansas=ar/north-little-rock|Clayton County, Georgia=ga/clayton-county|Columbus, Ohio=oh/columbus",
    ),
  },
  {
    topic: "vehicle-theft",
    asks: "level",
    says: [
      "How many cars were stolen in {p}?",
      "{p} car thefts",
      "number of vehicle thefts in {p}",
      "how many vehicles are stolen in {p}",
      "auto theft in {p}",
    ],
    places: list(
      "North Little Rock, Arkansas=ar/north-little-rock|Clayton County, Georgia=ga/clayton-county|Glendale, Wisconsin=wi/glendale",
    ),
  },
  {
    topic: "burglary",
    asks: "level",
    says: [
      "How many burglaries were there in {p}?",
      "{p} burglaries",
      "number of break-ins in {p}",
      "burglary in {p}",
      "how many break ins were reported in {p}",
    ],
    places: list("North Little Rock, Arkansas=ar/north-little-rock|Eugene, Oregon=or/eugene"),
  },
  {
    topic: "schools",
    asks: "level",
    says: [
      "How many public schools are there in {p}?",
      "how many schools does {p} have",
      "number of schools in {p}",
      "{p} how many public schools",
      "count of public schools in {p}",
    ],
    places: list(
      "Prince George's County, Maryland=md/prince-georges-county|New York City=ny/new-york|Houston ISD, Texas=tx/schools/houston",
    ),
  },
  {
    topic: "crime",
    asks: "change",
    says: [
      "Is crime going up or down in {p}?",
      "is violent crime rising in {p}",
      "{p} crime trend",
      "is there more crime in {p} than before",
      "has crime increased in {p}",
    ],
    places: some(cities, 0, 2, 3, 6, 7, 10),
  },
  {
    topic: "crime",
    asks: "level",
    says: [
      "How much crime is there in {p}?",
      "what is the violent crime rate in {p}",
      "{p} crime rate",
      "is {p} safe",
      "how many violent crimes in {p}",
    ],
    places: some(cities, 0, 5, 6, 8, 11),
  },
  {
    topic: "police-staff",
    says: [
      "How many police officers does {p} have?",
      "number of cops in {p}",
      "how many cops work in {p}",
      "{p} police force size",
      "how many police oficers are there in {p}",
    ],
    places: some(cities, 0, 2, 3, 7),
  },
  {
    topic: "staff",
    says: [
      "How many people work for the city of {p}?",
      "how many employees does {p} have",
      "number of city workers in {p}",
      "{p} city staff size",
      "how many poeple does the city of {p} employ",
    ],
    places: some(cities, 0, 7, 11, 17),
  },
  {
    topic: "people",
    says: [
      "How many people live in {p}?",
      "population of {p}",
      "{p} population",
      "how big is {p}",
      "what is the popluation of {p}",
    ],
    places: [
      ...some(cities, 0, 1, 2, 3, 4, 9, 14, 15, 16),
      { name: "Monowi, Nebraska", id: "ne/monowi" },
      { name: "Vermont", id: "vt" },
    ],
  },
  {
    topic: "people",
    asks: "change",
    says: [
      "Is {p} growing or shrinking?",
      "is {p} losing people",
      "population growth in {p}",
      "how fast is {p} growing",
      "has the popluation of {p} gone down",
    ],
    places: some(cities, 0, 1, 5, 8, 9, 14),
  },
  {
    topic: "income",
    says: [
      "What does a typical household in {p} earn?",
      "median income {p}",
      "household income in {p}",
      "how much money do people make in {p}",
      "average househould income {p}",
    ],
    places: some(cities, 0, 1, 2, 7, 12, 16),
  },
  {
    topic: "rent",
    says: [
      "What is the typical rent in {p}?",
      "how much is rent in {p}",
      "median rent {p}",
      "cost of renting in {p}",
      "what does an apartment cost in {p}",
    ],
    places: some(cities, 0, 2, 3, 6, 14),
  },
  {
    topic: "home-value",
    says: [
      "What is a typical home worth in {p}?",
      "home prices in {p}",
      "median home value {p}",
      "how much does a house cost in {p}",
      "what are houses worth in {p}",
    ],
    places: some(cities, 0, 1, 2, 6, 7),
  },
  {
    topic: "poverty",
    says: [
      "How many people live in poverty in {p}?",
      "poverty rate {p}",
      "{p} poverty",
      "what share of people are poor in {p}",
      "how many poor people are in {p}",
    ],
    places: some(cities, 0, 5, 7, 12),
  },
  {
    topic: "unemployment",
    says: [
      "What is the unemployment rate in {p}?",
      "{p} unemployment",
      "how many people are out of work in {p}",
      "jobless rate {p}",
      "unemploymnet in {p}",
    ],
    places: some(cities, 0, 6, 12, 13),
  },
  {
    topic: "commute",
    says: [
      "How long is the commute in {p}?",
      "average commute time {p}",
      "how long does it take to get to work in {p}",
      "{p} commute",
      "travel time to work in {p}",
    ],
    places: some(cities, 0, 2, 3),
  },
  {
    topic: "voted",
    says: [
      "How many people vote in {p}?",
      "voter turnout {p}",
      "{p} turnout last election",
      "what share of people voted in {p}",
      "how many poeple voted in {p}",
    ],
    places: some(cities, 12, 13, 0, 6),
  },
  {
    topic: "congress",
    says: [
      "Who represents {p} in Congress?",
      "who is the congressman for {p}",
      "{p} representative in congress",
      "who are our senators in {p}",
      "congresswoman for {p}",
    ],
    places: some(cities, 0, 2, 6),
  },
  {
    topic: "water",
    says: [
      "Is the drinking water safe in {p}?",
      "can i drink the tap water in {p}",
      "{p} water quality",
      "water violations in {p}",
      "has the watr in {p} broken health rules",
    ],
    places: [
      ...some(cities, 0, 1, 7),
      { name: "Jackson, Mississippi", id: "ms/jackson" },
      { name: "Flint, Michigan", id: "mi/flint" },
    ],
  },
  {
    topic: "per-student",
    says: [
      "How much do the schools in {p} spend on each student?",
      "spending per kid in {p} schools",
      "{p} schools cost per pupil",
      "how much is spent per child in {p} public schools",
      "what do {p} schools spend per studnet",
    ],
    places: some(schools, 0, 1, 2, 3, 4, 5, 6, 7),
  },
  {
    topic: "students",
    says: [
      "How many students are in {p} schools?",
      "{p} school enrollment",
      "how many kids go to school in {p}",
      "number of pupils in {p} schools",
      "how many childen are in {p} public schools",
    ],
    places: some(schools, 0, 1, 2, 3, 5, 6),
  },
  {
    topic: "students",
    asks: "change",
    says: [
      "Are {p} schools losing students?",
      "is school enrollment going down in {p}",
      "{p} school enrollment trend",
      "are there fewer kids in {p} schools",
      "has enrolment dropped in {p} schools",
    ],
    places: some(schools, 0, 1, 2, 6),
  },
  {
    topic: "class-size",
    says: [
      "How many students are there for each teacher in {p} schools?",
      "student teacher ratio {p} schools",
      "how many kids per teacher in {p} schools",
      "class size in {p} schools",
      "pupils per teacher {p} schools",
    ],
    places: some(schools, 0, 1, 2, 6),
  },
  {
    topic: "graduation",
    says: [
      "How many students graduate in {p}?",
      "graduation rate {p} schools",
      "{p} high school graduation rate",
      "what share of kids finish high school in {p}",
      "graduaton rate in {p}",
    ],
    places: some(schools, 1, 2, 6),
  },
  {
    topic: "sales-tax",
    says: [
      "What is the sales tax in {p}?",
      "{p} sales tax rate",
      "how much is sales tax in {p}",
      "whats the total sales tax {p}",
      "sales tax percentage in {p}",
    ],
    places: some(cities, 3, 7, 8, 16, 17),
  },
  {
    topic: "home-tax-seniors",
    says: [
      "Do seniors get a break on property tax in {p}?",
      "property tax exemption for seniors in {p}",
      "im 67, do i get money off my property tax in {p}",
      "{p} senior citizen property tax discount",
      "my mom is 70, does she get a property tax freeze in {p}",
    ],
    places: some(cities, 0, 1, 6, 7, 10, 11, 16),
  },
  {
    topic: "home-tax-rise",
    says: [
      "How much can my property tax go up in {p}?",
      "how much can they raise my assessed value in {p}",
      "is there a cap on property tax increases in {p}",
      "{p} limit on property tax increases",
      "how fast can the taxable value of my house rise in {p}",
    ],
    places: some(cities, 0, 1, 6, 7, 10, 11, 16),
  },
];

/** What sounds like something we hold and isn't. None of these may get a number as its answer. */
export const others = [
  ["where can i drop off my ballot in {p}", "ballot-return"],
  ["ballot drop box locations {p}", "ballot-return"],
  ["minimum wage in {p}", "minimum-wage"],
  ["how do i report a pothole in {p}", "repairs"],
  ["who fixes potholes in {p}", "repairs"],
  ["when is the next city council meeting in {p}", "minutes"],
  ["what is on the agenda in {p}", "minutes"],
  ["who is the mayor of {p}", "council"],
  ["when are property taxes due in {p}", "tax-dates"],
  ["how much is my water bill in {p}", "utility-bill"],
  ["how many shootings in {p}", "shootings"],
  ["did the school levy pass in {p}", "results"],
  ["how many people moved to {p}", "moved"],
  ["car crashes in {p}", "traffic"],
  ["how do i get a building permit in {p}", "permits"],
  // Another tax or another bill that went up.
  ["why did income tax go up {p}", "income-tax"],
  ["why is gas tax going up {p}", "one-tax"],
  ["hotel tax increase {p}", "one-tax"],
  ["why are cigarette taxes so high in {p}", "one-tax"],
  ["why did my water bill go up {p}", "utility-bill"],
  ["why did my electric bill go up {p}", "power-bill"],
  ["car registration went up {p}", "licenses"],
];
export const otherPlaces = list(
  "Tulsa, Oklahoma=ok/tulsa|Boise=id/boise|Butte, Montana=mt/butte-silver-bow|Buffalo, New York=ny/buffalo",
);
