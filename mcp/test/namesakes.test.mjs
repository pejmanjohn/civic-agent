/* A word that doesn't belong to the place we found: a nation, a county, the schools, a township, another state. Then the right place stands
   among the choices, or the box says that we don't have it. The places are the real ones, from the registry. */
import assert from "node:assert/strict";
import { test } from "node:test";
import { DatabaseSync } from "node:sqlite";
import { answerTo } from "../src/answer.ts";
import { locate } from "../src/lookup.ts";
import { nationIn } from "../src/nations.ts";
import { answerHtml } from "../../site/src/country/answer.ts";
import { databases } from "./d1.mjs";

const env = { ...databases(process.env.MCP_LOCAL_STATE, ".local/assets"), BOX: "tap" };
const ask = (q, more = {}) => answerTo(env, { q, ...more }, async () => true);
/** The place that was taken, or those to choose from. */
const got = async (q, more) => { const a = await ask(q, more); return a.kind === "choose" ? a.choose.map((c) => c.id) : a.place?.id; };

test("a nation is found by the word that people use for it, and never a town of that name", async () => {
  for (const [q, id] of [
    ["osage nation budget", "tribes/the-osage-nation"],
    ["acoma pueblo crime", "tribes/pueblo-of-acoma"],
    ["yakama tribe", "tribes/confederated-tribes-and-bands-of-the-yakama-nation"],
    ["muscogee creek nation jobs", "tribes/the-muscogee"],
    ["how many people live on the blackfeet reservation", "tribes/blackfeet-tribe-of-the-blackfeet-indian-reservation-of-montana"],
    ["absentee shawnee tribe", "tribes/absentee-shawnee-tribe-of-indians-of-oklahoma"],
  ])
    assert.equal(await got(q), id, q);
  assert.deepEqual(await got("cherokee tribe taxes"), ["tribes/cherokee-nation", "tribes/eastern-band-of-cherokee-indians", "tribes/united-keetoowah-band-of-cherokee-indians-in-oklahoma"]);
  // One that we don't know is said plainly.
  const none = await ask("dayton nation");
  assert.deepEqual([none.kind, none.choose, none.say], ["choose", [], "We don’t find a tribal nation by that name. Type its full name, such as Navajo Nation."]);
  // These words are about something else.
  for (const [q, id] of [["Menominee Indian School District, Wisconsin", "wi/schools/menominee-indian"], ["tribal casinos in tulsa ok", "ok/tulsa"], ["pueblo colorado crime", "co/pueblo"], ["how does boise idaho compare to the nation", "id/boise"], ["make a reservation at a park in boise idaho", "id/boise"], ["bad nation township sd taxes", "sd/bad-nation-township"], ["an old couch near indian head park il", "il/indian-head-park"]])
    assert.equal(await got(q), id, q);
});
test("a nation stands beside the town of the same name, to tap", async () => {
  for (const [q, nation, town] of [
    ["cherokee", "tribes/cherokee-nation", "ia/cherokee"],
    ["cherokee crime", "tribes/cherokee-nation", "ia/cherokee"],
    ["how many people live in comanche", "tribes/comanche-nation", "tx/comanche"],
    ["seminole rent", "tribes/seminole-tribe-of-florida", "ok/seminole"],
    // Nobody but the nation has a government there: the box had only the county around it.
    ["navajo crime", "tribes/navajo-nation", "nm/mckinley-county"],
    ["warm springs crime", "tribes/confederated-tribes-of-the-warm-springs-reservation-of-oregon", "ga/warm-springs"],
  ]) {
    const a = await ask(q), ids = a.choose.map((c) => c.id);
    assert.deepEqual([a.kind, ids.includes(nation), ids.includes(town)], ["choose", true, true], `${q}: ${ids}`);
  }
  // Nearly everybody means the large city, and the nation is one tap away. The next question still says that it was a guess.
  for (const [q, city, nation] of [["miami crime", "fl/miami", "tribes/miami-tribe-of-oklahoma"], ["omaha police", "ne/omaha", "tribes/omaha-tribe-of-nebraska"], ["miami", "fl/miami", "tribes/miami-tribe-of-oklahoma"]]) {
    const a = await ask(q);
    assert.deepEqual([a.place.id, a.choose.some((c) => c.id === nation), a.guess], [city, true, true], q);
  }
  // Whoever says which one it is isn't asked, and a state is what everybody means by its name.
  for (const [q, id] of [["seminole county florida crime", "fl/seminole-county"], ["cherokee iowa crime", "ia/cherokee"], ["city of omaha police", "ne/omaha"], ["iowa crime", "ia"], ["delaware taxes", "de"], ["sioux city crime", "ia/sioux-city"], ["boise crime", "id/boise"]]) {
    const a = await ask(q);
    assert.deepEqual([a.place?.id, (a.choose ?? []).some((c) => c.id.startsWith("tribes/"))], [id, false], q);
  }
  for (const q of ["how fast can a crow fly", "crime", "eagle on my roof", "is my water safe to drink"]) assert.ok(!((await ask(q)).choose ?? []).some((c) => c.id.startsWith("tribes/")), q);
  // The one that they tapped is taken.
  assert.equal((await ask("cherokee crime", { pick: "tribes/cherokee-nation" })).place?.id, "tribes/cherokee-nation");
});
test("whoever asks for a chief sees the nations first, also in a state with a county of that name", async () => {
  for (const state of [undefined, "tx"]) assert.equal((await got("who is the chief for cherokee", state && { state }))[0], "tribes/cherokee-nation", state);
});
test("every nation in the registry is found by its own main word", async () => {
  const other = /\b(?:the|of|and|in|on|indians?|nations?|tribes?|tribal|bands?|reservations?|rancheria|community|village|native|traditional|council|confederated|association|pueblo|organized)\b/g;
  const { results } = await env.DB_us.prepare("SELECT id,name FROM places WHERE state='tribes' AND active=1").all();
  let asked = 0;
  for (const { id, name } of results) {
    const [word] = name.toLowerCase().normalize("NFD").replace(/[\u0300-\u036f’']/g, "").replace(/[^a-z0-9 ]+/g, " ").replace(/\s+/g, " ").replace(other, "|").split("|").map((w) => w.trim()).filter(Boolean);
    if (!word || word.split(" ").length > 3) continue;
    asked++;
    const { places } = (await nationIn(env.DB_us, `${word} tribe`)) ?? { places: [] };
    assert.ok(places.length && places.every((p) => p.kind === "tribe"), `${name}: ${word}`);
    // A name that ten of them share is one of the ten.
    if (places.length < 7) assert.ok(places.some((p) => p.id === id) || places.some((p) => p.name.toLowerCase().includes(word)), `${name}: ${places.map((p) => p.id)}`);
  }
  assert.ok(asked > 450, `only ${asked}`);
});
test("a nickname means the city, unless they say school, however they want it said", async () => {
  for (const [q, id] of [
    ["mpls budget for 2026 in plain english pls", "mn/minneapolis"], ["boise budget in plain english", "id/boise"], ["nola budget 2026 english please", "la/new-orleans"], ["tulsa spending on police explained like im 5", "ok/tulsa"], ["philly budget for dummies", "pa/philadelphia"], ["phoenix budget in simple terms", "az/phoenix"],
    ["philly schools budget in simple terms", "pa/schools/philadelphia-city"], ["mpls schools budget", "mn/schools/minneapolis"],
    // English is a subject in school when it isn't the way to say it.
    ["english test scores in tulsa ok", "ok/schools/tulsa"], ["how many people speak english in tulsa ok", "ok/tulsa"],
    // In California a school district is called so without the word.
    ["los angeles unified budget", "ca/schools/los-angeles"], ["la unified", "ca/schools/los-angeles"], ["oakland unified enrollment", "ca/schools/oakland"], ["clovis unified california budget", "ca/schools/clovis"], ["los angeles budget", "ca/los-angeles"],
  ])
    assert.equal(await got(q), id, q);
});
test("the schools of a county that many states have are asked for, and a state settles it", async () => {
  const a = await ask("orange county schools");
  assert.equal(a.say, "More than one has that name. If yours isn’t here, add its state.");
  const ids = a.choose.map((c) => c.id);
  assert.ok(ids.includes("ca/orange-county") && ids.includes("fl/schools/orange-county"), ids.join());
  // Whoever is in North Carolina finds that one first.
  assert.equal((await got("orange county schools", { state: "nc" }))[0], "nc/orange-county");
  assert.equal(await got("orange county florida schools"), "fl/schools/orange-county");
  assert.equal(await got("orange county schools", { pick: "ny/orange-county" }), "ny/orange-county");
});
test("the schools of a town that many states have are asked for, also when a county runs one of them", async () => {
  const ids = await got("burlington schools");
  assert.ok(Array.isArray(ids) && ids.some((id) => id.startsWith("vt/")) && ids.some((id) => id.startsWith("nc/")), String(ids));
  // Nearly everybody means these, and they open at once.
  assert.equal(await got("chicago public schools"), "il/schools/chicago");
  assert.equal(await got("dallas schools"), "tx/schools/dallas");
  // The city is no other place than its own district.
  const houston = await ask("how many kids are in houston schools");
  assert.deepEqual([houston.place.id, houston.choose, houston.guess], ["tx/schools/houston", undefined, undefined]);
  const boise = await ask("school spending per kid in boise");
  assert.deepEqual([boise.place.id, boise.choose?.map((c) => c.id), boise.guess], ["id/schools/boise-city", ["id/boise"], undefined]);
});
test("a county that doesn't exist is said, and the one that the city is in is offered", async () => {
  const a = await ask("sioux falls county crime");
  assert.deepEqual([a.say, a.choose.map((c) => c.id)], ["We don’t find a county by that name.", ["sd/minnehaha-county", "sd/sioux-falls"]]);
  assert.ok((await got("fort smith county crime")).includes("ar/sebastian-county"));
  // A real one is taken as before.
  assert.equal(await got("tulsa county oklahoma crime"), "ok/tulsa-county");
});
test("a state that doesn't fit, and half of a longer name", async () => {
  const a = await ask("denver ohio crime");
  assert.equal(a.say, "We don’t find one by that name in Ohio.");
  assert.deepEqual(a.choose.map((c) => c.id), ["co/denver", "oh"]);
  assert.equal(a.choose[1].name, "All of Ohio");
  assert.equal(await got("denver ohio crime", { pick: "oh" }), "oh");
  assert.ok((await got("buena park kentucky crime")).includes("ca/buena-park"));
  // The closest name is never taken in silence.
  const near = await ask("tempe pennsylvania crime");
  assert.deepEqual([near.kind, near.choose.map((c) => c.id).includes("az/tempe")], ["choose", true]);
  assert.match(near.say, /^We don’t find that name there\./);
});
test("a misspelled name alone opens its town, and the name of a state is no nation", async () => {
  for (const [q, id] of [["seatle", "wa/seattle"], ["boisie idaho", "id/boise"], ["cleavland ohio", "oh/cleveland"], ["okalahoma city", "ok/oklahoma-city"]]) {
    const a = await ask(q);
    assert.deepEqual([a.kind, a.place?.id, a.link], ["place", id, "/" + id], q);
  }
  for (const q of ["losa ngeles, california", "zzyzzx nevada crime", "sa juan, puerto rico", "santa na"]) assert.ok(!JSON.stringify(await ask(q)).includes("tribes/"), q);
});
test("townships of one name are told apart by their county", async () => {
  const a = await ask("salem township schools");
  // Behind them stand the districts that the words alone had led to.
  const own = a.choose.filter((c) => c.name.startsWith("Salem Township"));
  assert.ok(own.length > 4 && a.choose.slice(own.length).every((c) => c.id.includes("/schools/")));
  const names = a.choose.map((c) => c.name + (c.say ?? ""));
  assert.equal(new Set(names).size, names.length, names.join("; "));
});
test("whoever types no state sees which one was taken", async () => {
  assert.equal((await ask("toledo crime")).question, "About Toledo, Ohio we have:");
  assert.equal((await ask("toledo ohio crime")).question, "About Toledo we have:");
});

test("a town that the box took by itself says which it is and offers the others, until somebody settles it", async () => {
  const guessed = await ask("richmond crime", { state: "va" });
  assert.deepEqual([guessed.place.id, guessed.guess], ["va/richmond", true]);
  assert.ok(guessed.choose.some((c) => c.id === "ca/richmond"));
  // The same words again with the one that was tapped, and nothing more to guess.
  const tapped = await ask("how much is spent on police", { place: "ca/richmond", pick: "ca/richmond" });
  assert.deepEqual([tapped.place.id, tapped.guess], ["ca/richmond", undefined]);
  const kept = await ask("whats the rent", { place: "ca/richmond" });
  assert.deepEqual([kept.place.id, kept.choose, kept.guess], ["ca/richmond", undefined, undefined]);
  // Named in full, or with a name that is nobody else's, it is no guess.
  for (const q of ["richmond virginia crime", "toledo crime", "tulsa rent"]) assert.equal((await ask(q)).guess, undefined, q);
  // Texas has the Dallas that nearly everybody means. The one in Oregon is offered, and nobody is asked.
  const dallas = await ask("dallas crime");
  assert.deepEqual([dallas.place.id, dallas.choose.some((c) => c.id === "or/dallas"), dallas.guess], ["tx/dallas", true, true]);
  // A closest name is a guess.
  assert.equal((await ask("crime rate in indianopolis")).guess, true);
});
test("a short question at the town that somebody taps is about the last answer", async () => {
  const tapped = await ask("is that a lot?", { place: "ca/richmond", pick: "ca/richmond", last: "/ca/richmond/ask/police" });
  assert.equal(tapped.place.id, "ca/richmond");
  assert.match(JSON.stringify(tapped.offers), /police/);
});
test("the answers that go straight say that they guessed, too", async () => {
  const a = await answerTo({ ...env, BOX: "careful" }, { q: "how many people live in richmond", state: "va" }, async () => true);
  assert.deepEqual([a.kind, a.place.id, a.guess], ["answer", "va/richmond", true]);
});
test("words that say which one settle it", async () => {
  assert.equal((await ask("richmond crime")).kind, "choose");
  assert.equal(await got("richmond crime", { said: "the one in california" }), "ca/richmond");
});
/* Arlington, Virginia, has no city. The county is the only local government there, and people call it by the bare name. */
test("a county that is the only local government is found by its bare name, and Orange County isn't", async () => {
  const a = await ask("arlington crime");
  assert.equal(a.say, "More than one has that name. If yours isn’t here, add its state.");
  assert.deepEqual(a.choose.slice(0, 3).map((c) => c.name), ["Arlington, Texas", "Arlington County, Virginia", "Arlington, Massachusetts"]);
  for (const [q, id] of [
    ["henrico crime", "va/henrico-county"], ["maui rent", "hi/maui-county"], ["st bernard crime", "la/st-bernard-parish"], ["prince george's crime", "md/prince-georges-county"], ["prince george crime", "va/prince-george-county"],
    // The city has the name first in its own state, and so has Hawaii.
    ["baltimore crime", "md/baltimore"], ["hawaii crime", "hi"], ["nantucket rent", "ma/nantucket-town"],
  ])
    assert.equal(await got(q), id, q);
  // Three million people live in California's Orange County, so it is offered, and none of the other seven.
  for (const q of ["orange crime", "orange", "crime in orange"]) assert.ok([await got(q)].flat().every((id) => !/orange-county/.test(id ?? "") || id === "ca/orange-county"), q);
  // Whoever is in Virginia gets theirs first.
  const guess = await ask("arlington crime", { state: "va" });
  assert.deepEqual([guess.place.id, guess.guess, guess.add], ["va/arlington-county", true, "If yours isn’t here, add its state."]);
  assert.match(answerHtml(guess), /Not this one\?.*Arlington, Texas.*\. If yours isn’t here, add its state\.<\/p>/);
});
test("with its state, every county is found by its bare name", async () => {
  for (const [q, id] of [
    ["henrico virginia crime", "va/henrico-county"], ["loudoun virginia crime", "va/loudoun-county"], ["tarrant texas schools", "tx/tarrant-county"], ["lackawanna pa taxes", "pa/lackawanna-county"], ["seneca oh schools", "oh/seneca-county"], ["chesterfield va crime", "va/chesterfield-county"],
    // 439 people live in a spot called Pinal, in another county.
    ["pinal arizona taxes", "az/pinal-county"],
    // A town of that name comes first.
    ["orange virginia crime", "va/orange"], ["harrisonburg virginia crime", "va/harrisonburg"],
  ])
    assert.equal(await got(q), id, q);
  assert.deepEqual(await got("clay florida rent"), ["fl/clay-county", "fl"]);
  assert.deepEqual(await got("montgomery ga crime"), ["ga/montgomery-county", "ga/chatham-county"]);
});
test("a list that doesn't show every place of the name says what to add", async () => {
  const says = async (q, more) => { const a = await ask(q, more); return a.add ?? a.say; };
  assert.match(await says("richmond crime"), /If yours isn’t here, add its state\.$/);
  assert.match(await says("jackson township ohio crime"), /^More than one has that name\. If yours isn’t here, add its county\.$/);
  // All of them stand there.
  assert.equal(await says("franklin township nj crime"), "More than one has that name.");
});
test("the example of what to type exists, wherever somebody is", async () => {
  const states = (await env.DB_us.prepare("SELECT id FROM places WHERE kind='state' AND active=1 ORDER BY id").all()).results.map((r) => r.id);
  assert.ok(states.length > 54, String(states.length));
  for (const state of [...states, undefined, "xx", "on"]) {
    const { say } = await ask("when is trash day", { state }), example = /such as (.+?)(?:, or a ZIP code)?\.$/.exec(say)?.[1];
    // No ZIP code of these is in the list, so none is asked for.
    assert.equal(/ZIP code/.test(say), !["gu", "vi", "as", "mp"].includes(state), `${state}: ${say}`);
    assert.ok(example, `${state}: ${say}`);
    // Typed as it stands there, it leads to exactly one place, and that is in their state.
    const a = await ask(`crime in ${example}`);
    assert.ok(a.place && !a.guess, `${state}: "${example}" leads to ${a.question} ${JSON.stringify(a.choose?.slice(0, 2))}`);
    if (states.includes(state)) assert.equal(a.place.id.split("/")[0], state, `${state}: ${example}`);
  }
});
test("that a place isn't in the list is said only when somebody named one, and it isn't there", async () => {
  const says = async (q, more) => (await ask(q, more)).say ?? "", never = /We don’t find/;
  // Each word of these is an ordinary one, and together they are a town's whole name.
  assert.equal(await got("crime in traverse city"), "mi/traverse-city");
  assert.equal(await got("crime in town of red hook"), "ny/red-hook-town");
  assert.deepEqual((await got("crime in junction city")).slice(0, 2), ["ks/junction-city", "or/junction-city"]);
  // Nobody named a town here, or the town is another word of the sentence.
  for (const q of ["finish high school", "swing county", "is this a poor county", "blocked fire exit", "suicide rate montana", "what does a motel license cost in illinois", "can a landlord raise rent during the lease in florida"])
    assert.doesNotMatch(await says(q), never, q);
  const fire = await ask("house fire in eugene last night");
  assert.equal((fire.rest ?? fire).place?.id, "or/eugene");
  assert.equal(await got("who do i call in dc if i live in eugene"), "or/eugene");
  // These are names, and nobody has them.
  for (const q of ["Blorville County taxes", "rent in blorville county", "town of blorville budget", "cowtown tx", "zork hills ohio police", "Hell Michigan parks"]) assert.match(await says(q), never, q);
});
test("a town that is taken by itself has the others of its size beside it", async () => {
  const beside = async (q) => { const a = await ask(q); return [a.place?.id, ...(a.choose ?? []).map((c) => c.id)]; };
  assert.deepEqual(await beside("ocean city crime"), ["nj/ocean-city", "md/ocean-city"]);
  // Two small ones beside a city of 170,000 are no question.
  assert.deepEqual(await beside("crime in eugene"), ["or/eugene"]);
});
test("a word that somebody repeats many times costs no more than any other", async () => {
  const { strangeTown } = await import("../src/careful.ts");
  const words = Array(200).fill("zork"), started = performance.now();
  assert.equal(strangeTown(`${words.join(" ")} x`, words, "oh", "Ohio"), false);
  assert.equal(strangeTown(`${words.join(" ")} hills ohio`, words, "oh", "Ohio"), true);
  assert.ok(performance.now() - started < 100);
});
test("a county after a town says where the town is, and a state after a misspelled one says so too", async () => {
  for (const [q, id] of [
    ["Washington township morris county nj budget", "nj/washington-township-morris-county"], ["washington twp, morris county, nj", "nj/washington-township-morris-county"], ["washington township warren co nj", "nj/washington-township-warren-county"],
    ["jackson township stark county oh taxes", "oh/jackson-township-stark-county"], ["chester borough morris county nj", "nj/chester"], ["City of Springfield, Greene County", "mo/springfield"], ["Flushing, Genesee County budget", "mi/flushing"],
    // The county itself, where no town stands before it, and one that is the city.
    ["how much does Harris County spend", "tx/harris-county"], ["police morris county nj", "nj/morris-county"], ["Miami Dade County", "fl/miami-dade-county"], ["New Albany-Floyd County Consolidated Schools, Indiana", "in/schools/new-albany-floyd-county"], ["Gallup-McKinley County Schools, New Mexico", "nm/schools/gallup-mckinley-county"],
    ["quincey mass", "ma/quincy"], ["madisen wisc", "wi/madison"], ["woster mass population", "ma/worcester"], ["fireworks Ohio", "oh"], ["warrant ohio", "oh"], ["boson, massachusetts", "ma/boston"], ["whitier, california", "ca/whittier"],
    ["springfeild massachusetts", "ma/springfield"], ["bakersfeild calif", "ca/bakersfield"],
  ])
    assert.equal(await got(q), id, q);
  // Ohio's Wooster is still there to tap, below the town of the state that they typed.
  assert.deepEqual(await got("Wooster mass"), ["ma/worcester", "oh/wooster"]);
  assert.deepEqual(await got("berkley calif"), ["ca/berkeley", "mi/berkley"]);
  // One town of a hundred, each with its county: at least 95 of 100 open at once.
  const { results } = await env.DB_us.prepare("SELECT p.id,p.name,c.name county FROM places p JOIN places c ON c.id=substr(p.county,1,instr(p.county||'|','|')-1) WHERE p.active=1 AND p.kind IN ('city','town') ORDER BY p.id").all();
  const some = results.filter((_, i) => i % 100 === 7);
  let right = 0;
  for (const p of some) { const { places } = await locate(env.DB_us, `${p.name}, ${p.county} ${p.id.slice(0, 2)} budget`); if (places.length === 1 && places[0].id === p.id) right++; }
  assert.ok(some.length > 300 && right >= 0.95 * some.length, `${right} of ${some.length}`);
});
test("whoever asks for the school district of a town gets those that teach there, at once or after they said which town", async () => {
  const six = ["phoenix-union", "deer-valley", "paradise-valley", "tempe-union", "glendale-union", "washington"].map((d) => `az/schools/${d}`);
  for (const q of ["Phoenix AZ school district", "phoenix arizona school district"]) assert.deepEqual((await got(q)).slice(0, 6), six, q);
  assert.deepEqual(await got("Columbia SC school district"), ["richland-school-district-2", "richland-school-district-1", "lexington-school-district-5"].map((d) => `sc/schools/${d}`));
  assert.equal(await got("Toledo Ohio school district"), "oh/schools/toledo-city");
  // Two townships have the name, so the box asks which one, and the districts of the first come last. The tap leads to the districts of that one, and
  // not to property tax.
  for (const q of ["Johnstown Township school district", "Johnstown Township schools"]) {
    assert.deepEqual((await got(q)).slice(0, 2), ["mi/johnstown-township", "nd/johnstown-township"], q);
    const then = await ask(q, { pick: "mi/johnstown-township" });
    assert.deepEqual([then.question, then.choose.map((c) => c.id)], ["Which school district do you mean?", ["mi/schools/hastings", "mi/schools/delton-kellogg"]], q);
  }
  // The districts of Phoenix stood there already, and they tapped the city.
  assert.equal(await got("Phoenix schools", { pick: "az/phoenix" }), "az/phoenix");
});
test("a county as the reply says which town is meant, and never takes its place", async () => {
  for (const said of ["in Morris County", "Morris County", "the one in morris county", "morris"]) assert.equal(await got("Washington township NJ budget", { said }), "nj/washington-township-morris-county", said);
  // The page finds the county in its own list and sends it along.
  assert.equal(await got("Washington township NJ budget", { said: "Morris County", pick: "nj/morris-county" }), "nj/washington-township-morris-county");
  assert.equal(await got("crime in springfield", { said: "Lane County, Oregon" }), "or/springfield");
  // None of the towns lies in it, so it is the county.
  assert.equal(await got("crime in springfield", { said: "King County, Washington" }), "wa/king-county");
});
test("the state after a nation's name says where it is, and doesn't make it another nation", async () => {
  for (const q of ["cherokee nation in oklahoma. where do i get the photo id", "cherokee nation oklahoma"]) assert.equal((await ask(q)).place?.id, "tribes/cherokee-nation", q);
  // The other one there stays one tap away.
  assert.ok((await ask("cherokee nation in oklahoma. photo id")).choose.some((c) => c.id.startsWith("tribes/united-keetoowah")));
  for (const [q, id] of [["choctaw tribe oklahoma", "tribes/the-choctaw-nation-of-oklahoma"], ["choctaw tribe mississippi", "tribes/mississippi-band-of-choctaw-indians"], ["eastern band of cherokee north carolina", "tribes/eastern-band-of-cherokee-indians"]]) assert.equal((await ask(q)).place?.id, id, q);
  // By its own name alone, and never a river or somebody's pueblo.
  assert.equal(await got("standing rock sioux"), "tribes/standing-rock-sioux-tribe-of-north-south-dakota");
  for (const q of ["can you raft the colorado river near moab in march", "gila river water level", "la biblioteca del pueblo"]) assert.ok(!JSON.stringify(await got(q) ?? "").includes("tribes/"), q);
  // A town, a spot and a district have such a name as well.
  for (const [q, id] of [["how many people live in fetters hot springs-agua caliente california", "ca/sonoma-county"], ["Big Valley Joint Unified School District, California", "ca/schools/big-valley"]]) assert.equal(await got(q), id, q);
  assert.ok(!JSON.stringify(await got("is it legal to burn leaves in Town of Lac du Flambeau")).includes("tribes/"));
  // After an answer about a nation, "the nation" isn't the country.
  assert.equal(await got("the nation. who is chair of budget and finance", { place: "tribes/navajo-nation" }), "tribes/navajo-nation");
});
test("a name that lacks its last letter is the city, and a ZIP code says which Richmond", async () => {
  for (const [q, id] of [["des moine", "ia/des-moines"], ["fort collin rent", "co/fort-collins"], ["23220 does richmond pick up the trash or the county", "va/richmond"]]) assert.equal(await got(q), id, q);
  // Nearly everybody means Florida's.
  assert.equal(await got("dade county schools"), "fl/schools/dade-county");
});
test("a county that a city runs is that city, and the state of the place before settles which county", async () => {
  // Wyandotte County has no office of its own. It is no county that doesn't exist.
  for (const [q, id] of [["property tax wyandotte county", "ks/kansas-city"], ["broomfield county", "co/broomfield"], ["clarke county georgia crime", "ga/athens"]]) assert.equal(await got(q), id, q);
  assert.equal(await got("no all of franklin county. more births than deaths?", { place: "oh/franklin" }), "oh/franklin-county");
  assert.equal(await got("old dade county i mean. how many students now", { place: "fl/schools/dade-county" }), "fl/schools/dade-county");
  assert.equal(await got("dc as in washington. how much did we budget"), "dc");
  // The Bellevue that lies in the county they named, and that county.
  assert.deepEqual(await got("how much is it to ride a king county metro bus in bellevue"), ["wa/bellevue", "wa/king-county"]);
  assert.equal(await got("oak pk IL how can our tax go up"), "il/oak-park");
  // A place to camp isn't a reservation of the Chippewa Cree.
  assert.ok(!JSON.stringify(await got("which rocky reservation do i need to drive up bear lake road") ?? "").includes("tribes/"));
  assert.equal(await got("hopi reservation water"), "tribes/hopi-tribe-of-arizona");
});
