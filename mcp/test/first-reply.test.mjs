import assert from "node:assert/strict";
import { test } from "node:test";
import { setTimeout as delay } from "node:timers/promises";
import { liveDb } from "./live-db.mjs";

// An address, and so a quota, of its own. The questions come from residents, as they typed them.
process.env.TEST_ADDRESS = "10.7.0.1";
const { connect } = await import("./client.mjs");
const { client, call } = await connect();
const ask = (query) => call("find_data", { query });
const instructions = client.getInstructions();

test("a long question gets an answer, whatever words are in it", async () => {
  for (const query of [
    "Idaho drinking water quality violations public water systems",
    "Kentucky 1st Congressional District representative James Comer",
    "Marion County, Kentucky U.S. House representative congressional district",
    "Maryland municipal elected officials governing body size how council members are elected",
    "Chicago Public Library operating expenditures, Public Libraries Survey, Illinois",
    "has Eaton, Colorado drinking water broken any health rules lately",
  ])
    assert.ok((await ask(query)).summary.length > 20, query);
});
test("an error is counted by day and tool, without a word of the question", async () => {
  const { trouble } = await import("../src/trouble.ts").catch(() => ({}));
  if (trouble) {
    const kept = [];
    const db = {
      prepare: () => ({ bind: (...row) => ({ run: async () => void kept.push(row) }) }),
    };
    const quiet = console.error;
    console.error = () => {};
    await trouble(db, "find_data", new Error("D1_ERROR: near zebra: LIKE too complex 'my street 12'"), {
      query: "Zebra crossing on My Street 12",
    });
    console.error = quiet;
    assert.match(kept[0][0], /^\d{4}-\d\d-\d\d$/);
    assert.equal(kept[0][1], "find_data");
    assert.match(kept[0][2], /^D1_ERROR: near …: LIKE too complex …$/);
  }
  await ask("Boise, Idaho zebra crossing");
  await delay(200);
  const db = liveDb();
  assert.deepEqual(
    db
      .prepare("SELECT name FROM pragma_table_info('trouble')")
      .all()
      .map((c) => c.name),
    ["day", "tool", "error", "times"],
  );
  assert.doesNotMatch(JSON.stringify(db.prepare("SELECT * FROM trouble").all()), /zebra/i);
  db.close();
});
test("a question about water gets water, even when it asks about rules", async () => {
  for (const query of [
    "Has the drinking water in Grangeville, Idaho broken any rules lately?",
    "is the tap water in Grangeville Idaho safe?",
  ]) {
    const r = await ask(query);
    assert.equal(r.record, "results", query);
    // Tests were missed there, so "none" can't stand alone.
    assert.match(
      r.summary,
      /^No broken health rule in five years\. Tests of five kinds, for byproducts of disinfecting among them, weren’t done or reported as required, 5 times in all\. The EPA lists the last one from January to December 2025\. The records can’t say if it is safe today\./,
    );
  }
  assert.match(
    (await ask("violent crime in Grangeville Idaho")).summary,
    /^\d+ violent crimes reported in 20\d\d\./,
  );
});
test("a kind of crime has its own number, and New York City answers for Brooklyn", async () => {
  assert.match(
    (await ask("How many murders were there in Grangeville, Idaho?")).summary,
    /^2 murders reported in 2024\./,
  );
  assert.match(
    (await ask("How much does Brooklyn spend on police?")).summary,
    /^New York City runs this for Kings County \(Brooklyn\)\. The number is for the whole city\. \$/,
  );
  const people = await ask("How many people live in Brooklyn?");
  assert.equal(people.place.id, "ny/kings-county");
  assert.match(people.summary, /^[\d,]+ in July 2025\./);
});
test("crimes aren't divided by people whom the police don't serve", async () => {
  const count = { measure_id: "us/results-crime/police_violent", category: "", period: "2025" };
  const anna = (await ask("How much violent crime is there in Anna, Texas?")).summary;
  // 200 crimes and 23,541 people.
  assert.match(anna, /^8\.5 violent crimes for every 1,000 people/);
  assert.match(anna, /The FBI puts 23,541 people in this department's area\./);
  const terrebonne = (await ask("How much violent crime is there in Terrebonne, Louisiana?")).summary;
  assert.match(terrebonne, /^200 violent crimes reported in 2025\./);
  assert.match(terrebonne, /This is the Houma police department\./);
  assert.match(
    (await ask("Is crime going up in Terrebonne, Louisiana?")).summary,
    /This is the Houma police department\./,
  );
  for (const government_id of ["tx/anna", "la/terrebonne"])
    await call(
      "get_figures",
      { ...count, government_id, per: "resident" },
      /Its police serve a different area/,
    );
  assert.match(
    (await ask("is there more violent crime in Terrebonne, Louisiana or Anna, Texas")).summary,
    /The police of Terrebonne serve a different area/,
  );
});
test("two counts that don't fit together are told as that, and never compared", async () => {
  const police = { measure_id: "us/spending-governments/spending", category: "Police", period: "FY2022" };
  const told = (await ask("How much does Louisville, Kentucky spend on police?")).summary;
  assert.match(told, /^The Census Bureau’s count of spending says about \$[\d.]+ (?:million|billion) on police/);
  assert.match(told, /Its count of jobs doesn’t fit this: \$.+ of pay for police in March 2022/);
  assert.match(told, /Spending includes pay, so it should be the larger one, and we don’t know why it isn’t\./);
  // The two are of different years, or of one month and a year, so nothing says that one is wrong.
  assert.doesNotMatch(told, /is off/);
  assert.doesNotMatch(told, /for each resident/);
  assert.match((await ask("police spending in Lexington, Kentucky")).summary, /for each resident/);
  const pair = await ask("does Louisville, Kentucky spend more on police than Lexington, Kentucky");
  assert.match(JSON.stringify(pair), /off by a quarter or more for about 1 city in 13/);
  const beside = await ask("How does police spending in Louisville, Kentucky compare?");
  assert.doesNotMatch(beside.summary, /than (?:most|in)/);
  const raw = await call("get_figures", { ...police, government_id: "ky/louisville" });
  assert.match(JSON.stringify(raw.source_notes), /doesn't fit this/);
  // The engine decides if a number in doubt could be one of the largest parts. The answer only looks if it named one.
  const most = (city) => ask(`What does ${city}, Kentucky spend the most on?`);
  assert.match((await most("Louisville")).summary, /of its money/);
  assert.match((await most("Owensboro")).summary, /^These records can’t say\. Two counts don’t fit together on interest on debt/);
});
test("a city answers for the county it runs, and says whose number it is", async () => {
  for (const [query, id, says] of [
    [
      "How many people live in Marion County, Indiana?",
      "in/indianapolis",
      /Indianapolis runs Marion County\. This is the number for Indianapolis\./,
    ],
    ["population of Lafayette Parish, Louisiana", "la/lafayette", /Lafayette runs Lafayette Parish\./],
    ["Houma, Louisiana population", "la/terrebonne", /runs Houma too, so this is for all of the parish\./],
    [
      "How many people live in South New Castle, Pennsylvania?",
      "pa/shenango-township-lawrence-county",
      /became part of Shenango Township/,
    ],
    ["How many people live in Terrebonne Parish, Louisiana?", "la/terrebonne", /^[\d,]+ in July 2025\./],
    [
      "How many people live in Minnetonka Beach, Minnesota?",
      "mn/village-of-minnetonka-beach",
      /^[\d,]+ in July 2025\./,
    ],
    ["How many people live in Brookhaven, New York?", "ny/brookhaven-town", /^[\d,]+ in July 2025\./],
    ["How many people live in Overland Park, Kansas?", "ks/overland-park", /^[\d,]+ in July 2025\./],
    ["police spending in College Park, Maryland", "md/college-park", /for each resident/],
  ]) {
    const r = await ask(query);
    assert.match(r.summary, says, query);
    assert.match(JSON.stringify(r), new RegExp(`"${id}"`), query);
  }
});
test("money isn't divided by people who came with new borders", async () => {
  const police = { measure_id: "us/spending-governments/spending", category: "Police", period: "FY2022" };
  // Minnesota's own list confirms what Stacy spent on parks that year, and has another number for its police.
  const stacy = { ...police, category: "Parks and recreation", government_id: "mn/stacy" };
  assert.ok((await call("get_figures", stacy)).value > 0);
  const other = await call("get_figures", { ...stacy, category: "Police" });
  assert.deepEqual([other.value, other.about], [undefined, undefined]);
  assert.match(other.warning, /don’t agree/);
  await call("get_figures", { ...stacy, per: "resident" }, /borders have changed since/);
  assert.doesNotMatch((await ask("police spending in Stacy, Minnesota")).summary, /for each resident/);
  assert.match((await ask("police spending in Bend, Oregon")).summary, /for each resident/);
});
test("a year that isn't here comes with the years that are", async () => {
  const police = {
    government_id: "or/bend",
    measure_id: "us/spending-governments/spending",
    category: "Police",
  };
  const text = await call("get_figures", { ...police, period: "FY2019" }, /We don't have FY2019 here/);
  assert.match(text, /We have FY2017 and FY2022\./);
});
test("a clean water record never stands alone when tests were missed", async () => {
  const key = { measure_id: "us/results-drinking-water/health_violations", period: "2026-09" };
  const { value, warning } = await call("get_figures", { government_id: "id/grangeville", ...key });
  assert.equal(value, 0);
  assert.match(
    warning,
    /27 violations for tests that weren’t done or reported as required\. Where a test was missed, the record can’t say/,
  );
  const county = await ask("is the drinking water safe in Ada County, Idaho?");
  assert.match(
    county.summary,
    /^2 of its 37 water systems broke a health rule in five years\. The records can’t say if it is safe today\. Too much lead or copper isn’t counted as a broken rule, so look for it in the water system’s yearly report\. Another 5 didn’t do or report a test as required\./,
  );
  const list = await call("rank", { ...key, kind: "city", order: "bottom" });
  assert.match(list.warnings.join(" "), /a zero doesn't show clean water/);
  // Nobody can rank tap water by its violations.
  assert.ok(
    !(
      "comparison" in (await ask("is the drinking water in Grangeville Idaho worse than in similar cities?"))
    ),
  );
});
test("what only a map says about a city's water is said about the system, and every number says how we know it", async () => {
  const large = await ask("is the tap water in Post Falls Idaho safe?");
  assert.match(
    large.summary,
    /^The records can’t say if it is safe today, or for sure which water system serves Post Falls\. Too much lead or copper isn’t counted as a broken rule, so look for it in the water system’s yearly report\. On the EPA’s map, most of it is in the area of a water system called Upper Valley Water District\. The EPA lists 3 violations of health rules there in five years, and 1 is still open\./,
  );
  assert.match(large.summary, /Your water bill says which system you have\./);
  const small = (await ask("has the drinking water in Kellogg, Idaho broken any rules")).summary;
  assert.match(
    small,
    /On the EPA’s map, it is in the area of a water system called Lower Valley Water\. Nothing else in its files says that\. Your water bill says which system you have\./,
  );
  assert.doesNotMatch(small, /broken health rule|violation/);
  const at = (government_id, measure, category = "") =>
    call("get_figures", {
      government_id,
      measure_id: "us/results-drinking-water/" + measure,
      category,
      period: "2026-09",
    });
  const map = await at("id/post-falls", "may_serve_violations", "Upper Valley Water District (ID9000001)");
  assert.equal(map.value, 3);
  assert.match(map.how_known, /^Only EPA's map links this system to the place/);
  assert.match((await at("id/orofino", "health_violations")).how_known, /EPA lists this place among those/);
  assert.match((await at("id/grangeville", "health_violations")).how_known, /^By its name/);
  assert.equal((await at("id/ada-county", "systems")).how_known, undefined);
});
test("a tribal nation's water systems have an answer, and it says who watches over them", async () => {
  assert.match(
    (await ask("has the drinking water of the Navajo Nation broken any health rules")).summary,
    /1 of its 2 water systems broke a health rule in five years\..* The Navajo Nation watches over most of them itself, and the EPA over the rest\./,
  );
});
test("what homeowners pay has a number, and the rules behind it are the state's", async () => {
  const last = / Anyone can add it\. The line to paste is in help\.$/;
  for (const [query, first] of [
    [
      "im 66 and own my home in Ravenswood WV. do I get a break on property tax",
      /^We don’t have the rules for taxing homes in Ravenswood, West Virginia\. State law/,
    ],
    [
      "I own a house in Firebaugh. how much can they raise my assessed value this year?",
      /^We don’t have the rules for taxing homes in/,
    ],
    [
      "what part of my homes value actually gets taxed in Society Hill SC",
      /^We don’t have the rules for taxing homes in/,
    ],
    [
      "what is the sales tax in Pasadena TX",
      /^We don’t have the sales tax rate of Pasadena, Texas\. Texas has one page for the whole state\./,
    ],
  ]) {
    const r = await ask(query);
    assert.match(r.summary, first);
    assert.match(r.summary, last);
    assert.equal(r.not_here, "taxes", query);
  }
  const { summary, ranking } = await ask(
    "which michigan counties have the highest property tax bills for homeowners",
  );
  assert.match(
    summary,
    /^Oakland County: \$10,000 or more\. The survey stops there\. Next come .* with \$[\d,]+ and .* with \$[\d,]+\./,
  );
  assert.ok(ranking.places.every((p, i, a) => !i || p.value <= a[i - 1].value));
  const bill = await ask("whats a typical property tax bill for a house in Ingham County Michigan");
  assert.match(bill.summary, /^\$[\d,]+ a year, for a typical homeowner\./);
});
test("nobody's member of Congress, mayor or vote is guessed", async () => {
  const { summary, look_up } = await ask("who is the congressman for Lebanon Kentucky");
  assert.match(
    summary,
    /^We don’t have the members of Congress for Lebanon, Kentucky\. The U\.S\. House finds the member/,
  );
  assert.equal(look_up.house_member, "https://www.house.gov/representatives/find-your-representative");
  assert.match(instructions, /Never name a place’s member of Congress, or say how one voted, from memory/);
  const mayor = await ask("who is the mayor of Yuma County?");
  assert.match(
    mayor.summary,
    /^We don’t have the names of the people who hold office in Yuma County, Arizona\..*elected board, not a mayor/,
  );
  const vote = await ask(
    "did the paid family leave bill pass the New Mexico house in 2025? what was the vote",
  );
  assert.match(vote.summary, /^We don’t have the votes on bills in the legislature of New Mexico\./);
  assert.equal(vote.place.id, "nm");
  const council = await ask("how did the milwaukee common council vote on the city sales tax");
  assert.match(council.summary, /^We don’t have votes in public meetings in Milwaukee, Wisconsin\./);
});
test("the place somebody means comes first, and two that fit are both offered", async () => {
  const first = async (query) => (await ask(query)).place?.id;
  assert.equal(await first("how much does Omaha spend on its police"), "ne/omaha");
  assert.equal((await ask("how much does Omaha spend on its police")).assumed, "ne/omaha");
  assert.equal(await first("which Kansas cities spend the most on police"), "ks");
  assert.equal(await first("is Kansas growing"), "ks");
  const boonton = await ask("whats the population of Boonton NJ");
  assert.match(
    boonton.summary,
    /^Boonton, New Jersey: [\d,]+ in July 2025\. .*Boonton Township, New Jersey: [\d,]+ in July 2025\. .*Which one do you mean\?$/,
  );
  assert.ok(boonton.clarify);
  const sandy = await ask("how much does Big Sandy ISD in Texas spend per student?");
  assert.match(sandy.summary, /Texas, in Upshur County and Wood County: \$.* Texas, in Polk County: \$/);
  const york = await ask("New York spending");
  assert.match(york.summary, /New York City, New York: About \$.*Which one do you mean\?$/);
});
test("a city's schools are found under whatever name they have", async () => {
  const both = await ask("how much does Kansas City public schools spend per kid");
  assert.match(
    both.summary,
    /^Kansas City 33 School District, Missouri: \$[\d,]+ in the 2023-24 school year\..*Kansas City Unified School District 500, Kansas: \$[\d,]+ in the 2023-24 school year\..*Which one do you mean\?$/,
  );
  assert.match(
    (await ask("where does Davis school districts money come from?")).summary,
    /Davis Joint Unified/,
  );
  const vegas = await ask("Las Vegas schools spending per student");
  assert.equal(vegas.place.id, "nv/schools/clark-county");
  assert.match(
    vegas.summary,
    /^The schools in Las Vegas are part of Clark County School District\. \$[\d,]+ in the 2023-24 school year\./,
  );
  const raleigh = await ask("students per teacher in Raleigh schools");
  assert.match(
    raleigh.summary,
    /^Most people in Raleigh belong to Wake County Schools\. Some belong to Durham Public Schools\. 15 for each full-time teaching job, in fall 2025\./,
  );
  const asheville = await ask("is Asheville schools enrollment growing");
  assert.match(
    asheville.summary,
    /^Homes in Asheville are in two school systems: Buncombe County Schools and Asheville City Schools\. This is about Asheville City Schools\. Gaining\. 11% more students in fall 2025 than in 2015\./,
  );
  assert.match(
    (await ask("Phoenix schools spending per student")).summary,
    /^Most people in Phoenix live in two school districts: Washington Elementary District, .* for the lower grades, and Phoenix Union High School District.* for the upper grades\. Some belong to Paradise Valley Unified District, .* for all grades\. Which one do you mean\?/,
  );
  // Two that lie on top of each other are no choice between two parts of a town.
  assert.match(
    (await ask("Montclair, California schools spending per student")).summary,
    /^Every home in Montclair is in two school districts: Ontario-Montclair School District for the lower grades, and Chaffey Joint Union High School District for the upper grades\. Which one do you mean\?/,
  );
  const list = await ask("which North Carolina school districts have the most students per teacher");
  assert.match(list.summary, /Among 2 North Carolina school districts/);
});
test("going up or down gets the first and the last year, and never across a change in counting", async () => {
  const { summary, over_time } = await ask("is the population of Bend, Oregon going up");
  assert.match(
    over_time.say,
    /^People in Bend: [\d,]+ in 2020 and [\d,]+ in 2025\. That is \d+% (?:more|fewer)\./,
  );
  assert.ok(over_time.years.length >= 2 && summary);
  const police = await ask("how much more is Eugene Oregon paying for police than it used to");
  assert.match(
    police.summary,
    /^These records can’t say\. It was \$[\d.]+ million .*2022\. Where somebody checked, the Census Bureau’s count was off by a quarter .* It was about \$[\d.]+ million in 2017, and it was counted another way in between\./,
  );
  assert.equal(police.over_time, undefined, "two unchecked numbers make no change");
});
test("registered voters are the ones who signed up, not the ones who voted", async () => {
  const { summary } = await ask("how many registered voters are there in Orange County California");
  assert.match(summary, /^2,190,802 in November 2024\. 1,902,064 of them were listed as active\./);
});
test("more registered than residents is told with what a voter list is", async () => {
  const { summary } = await ask("how many registered voters are there in Brunswick, Maine");
  assert.match(summary, /^23,376 in November 2024\. 18,807 of them were listed as active\./);
  assert.match(summary, /The whole list is more than the 22,631 people who lived here in July 2024/);
  assert.match(summary, /A voter list isn’t a count of residents\..*U\.S\. Election Assistance Commission/);
  assert.doesNotMatch(summary, /contradict|fraud|Source:/);
  assert.doesNotMatch((await ask("registered voters in Topsham, Maine")).summary, /voter list/);
  const count = { measure_id: "us/elections-run/registered", period: "2024" };
  const raw = await call("get_figures", { ...count, government_id: "me/brunswick-town" });
  assert.match(JSON.stringify(raw.source_notes), /2024_EAVS_Report_508\.pdf/);
  // Per resident, a list like this one would lead every ranking, and it says nothing about who votes.
  const top = await call("rank", { ...count, kind: "town", state: "me", per: "resident" });
  assert.equal(top.excluded.contradicts, 1);
});
test("a debt that its own interest doesn't fit is told as that, and never compared", async () => {
  const { summary } = await ask("How much does Owensboro, Kentucky owe?");
  assert.match(summary, /^The Census Bureau’s count says \$2(?:\.0)? million at the end of June 2022\./);
  assert.match(summary, /The interest paid that year doesn’t fit this: \$3(?:\.0)? million, which is 1\.5 times the debt\./);
  assert.match(summary, /We don’t know which\./);
  assert.doesNotMatch(summary, /for each resident|of its income/);
});
test("what a place owes is its state's own number, or a number with how often it is wrong", async () => {
  const { summary } = await ask("How much does Bowling Green, Kentucky owe?");
  assert.match(summary, /^We can’t say\. The only count we have is wrong too often\. The Census Bureau’s file has \$90(?:\.0)? million/);
  assert.match(summary, /off by two times or more for 1 city in 6\./);
  const hereford = await ask("How much does Hereford, Texas owe?");
  assert.match(hereford.summary, /^Hereford owed \$2\.8 million in bonds and similar long-term debt at the end of August 2025/);
  assert.doesNotMatch(JSON.stringify(hereford.summary), /923/);
  for (const place of ["ky/bowling-green", "tx/hereford"])
    assert.match(JSON.stringify(await call("compare", { place, question: "debt" })), /1 city in 6/);
});
test("a list of who owes the most would be a list of mistakes", async () => {
  const debt = { measure_id: "us/spending-governments/debt", period: "FY2022", kind: "city" };
  await call("rank", debt, /We don't rank this\..*1 city in 6/);
  await call("rank", { ...debt, state: "tx" }, /tx\/taxes-debt\/owed/);
  const money = { measure_id: "us/spending-governments/revenue", category: "Property tax", period: "FY2022" };
  await call("rank", { ...money, kind: "city" }, /1 city in 3/);
  await call("rank", { ...money, measure_id: "us/spending-governments/spending", category: "Fire", kind: "town" }, /right for nearly all towns\. Nobody has checked most of these numbers/);
  const { summary } = await ask("which cities in Texas owe the most");
  assert.match(summary, /^We can’t say\..*1 city in 6.*mostly be mistakes/);
});
test("a year that holds only part of the money is never the whole", async () => {
  const { summary } = await ask("How much does Boone, North Carolina spend?");
  assert.match(summary, /^The Census Bureau’s file for 2022 seems to have only part of what Boone spent\./);
  assert.match(summary, /In the year ending June 2017 it was about \$25 million, by the Census Bureau’s count\. .* That is too old to say what it spends now/);
  assert.doesNotMatch(summary, /5\.8|for each resident/);
  const beside = JSON.stringify(await call("compare", { place: "nc/boone", question: "spending" }));
  assert.doesNotMatch(beside, /5,?832|5\.8/);
  assert.match(beside, /off by a quarter or more for about 1 city in 4/);
});
test("a wrong key gets the closest ones, and a definition is said once", async () => {
  await call(
    "get_figures",
    { government_id: "or/eugene", measure_id: "us/spending-governments/spendng", period: "FY2022" },
    /us\/spending-governments\/spending/,
  );
  const row = { measure_id: "us/about-population/population", period: "2025" };
  const { measures, figures } = await call("compare", {
    items: ["or/eugene", "or/bend"].map((government_id) => ({ government_id, ...row })),
  });
  assert.equal(figures.length, 2);
  assert.equal(Object.keys(measures).length, 1);
  const once = Object.values(measures)[0];
  for (const key of Object.keys(once))
    assert.ok(
      figures.every((r) => !(key in r)),
      key,
    );
});
test("each graduation figure links to the state's file for its year", async () => {
  const { fileOf } = await import("../src/files.ts");
  const at = (period) => fileOf("wa/results-schools/student_graduation", period, "x").split("/").at(-1);
  assert.deepEqual(["2014-15", "2020-21", "2021-22", "2022-23", "2023-24", "2024-25", "2025-26"].map(at), [
    "9dvy-pnhx",
    "9dvy-pnhx",
    "i23g-ymbg",
    "kigx-4b2d",
    "76iv-8ed4",
    "isxb-523t",
    "j8mi-eris",
  ]);
  assert.equal(fileOf("us/about-jobs/jobs", "2024", "https://example.org"), "https://example.org");
});
test("nothing an agent repeats calls a place a government", async () => {
  const texts = [instructions];
  for (const query of [
    "Eugene, Oregon",
    "What is the budget of Marfa, Texas?",
    "How does Bend, Oregon compare?",
  ])
    texts.push((await ask(query)).summary);
  for (const { description } of (await client.listTools()).tools) texts.push(description);
  for (const text of texts)
    assert.doesNotMatch(text, /\b(?:a|this|the|your|their) (?:local )?governments?\b/i);
});
test("comparing shares the limit of rank, and a question over it still gets an answer", async () => {
  process.env.TEST_ADDRESS = "10.7.0.2";
  const busy = await connect();
  const question = { place: "Bend, Oregon", question: "police" };
  const limited = (reply) => reply.isError && /Analysis rate limit reached/.test(reply.content[0].text);
  // Four at a time, because ten at once run out of time on a small computer. A turn of the minute gives a second lot.
  let refused = false;
  for (let i = 0; i < 24 && !refused; i++) {
    const replies = await Promise.all(
      Array.from({ length: 4 }, () => busy.client.callTool({ name: "compare", arguments: question })),
    );
    refused = replies.some(limited);
    assert.ok(i > 4 || !refused, "refused after " + 4 * (i + 1));
  }
  assert.ok(refused);
  const plain = await busy.call("find_data", { query: "Is that a lot to spend on police in Bend, Oregon?" });
  assert.equal(plain.place.id, "or/bend");
  assert.ok(!("comparison" in plain) && plain.summary);
  assert.notEqual(plain.meaning?.asks, "compared");
});
test("a list in find_data asks the same limit, once for each question, and over it nobody hears that something is missing", async () => {
  process.env.TEST_ADDRESS = "10.7.0.3";
  const busy = await connect();
  const question = { name: "find_data", arguments: { query: "which Texas cities spend the most on police" } };
  let over = false;
  for (let i = 0; i < 24 && !over; i++) {
    const replies = await Promise.all(Array.from({ length: 4 }, () => busy.client.callTool(question)));
    for (const r of replies)
      if (r.isError) {
        assert.equal(r.content[0].text, "That was a lot of questions. Try again in a minute.");
        over = true;
      } else assert.equal(JSON.parse(r.content[0].text).meaning?.asks, "list");
    // 30 a minute. Asking twice for each question would stop it after 15.
    assert.ok(i > 4 || !over, "over the limit after " + 4 * (i + 1));
  }
  assert.ok(over);
});
test("the first reply holds what belongs to the question, and nothing else that the place has", async () => {
  const r = await ask("How much does Bend, Oregon spend on police?");
  assert.equal(Object.keys(r)[0], "summary");
  assert.equal(Object.keys(r).at(-1), "next");
  for (const key of [
    "facts",
    "squares",
    "about",
    "leads",
    "official_links",
    "national_records",
    "filed_through",
  ])
    assert.ok(!(key in r), key);
  // The unit and what it is counted for, the period and the day it ends, the agency, one link and the exact key.
  assert.deepEqual(
    [r.meaning.unit, r.meaning.per, r.place.name, r.place.state_name],
    ["usd", "resident", "Bend", "Oregon"],
  );
  assert.ok(r.national[0].through && r.national[0].status && r.source.name && r.place.population);
  assert.match(r.answer_page, /\/or\/bend\/ask\/police$/);
  assert.equal(r.next.arguments.measure_id, r.meaning.measure_id);
  assert.ok(JSON.stringify(r).length < 2400, String(JSON.stringify(r).length));
  // Everything else is one call away.
  assert.ok((await call("place", { place: "or/bend" })).squares);
});
