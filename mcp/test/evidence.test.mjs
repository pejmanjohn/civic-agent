/* A small, fixed part of the two programs that prove how a place is found, and every word that ever went wrong. The whole of them
   is in noplace.mjs and everyplace.mjs, and needs real data. The names of all places are in the test data, too. */
import assert from "node:assert/strict";
import { execFile } from "node:child_process";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { promisify } from "node:util";
import { locate } from "../src/lookup.ts";
import { databases } from "./d1.mjs";

const run = async (program, more) => {
  const env = { ...process.env, MCP_BUILD: ".local", SHOW: "10", ...more };
  const { stdout } = await promisify(execFile)(process.execPath, ["test/" + program], { env }).catch(
    (e) => e,
  );
  return stdout.trim();
};
test("everyday words in everyday sentences are no place", async () => {
  const said = await run("noplace.mjs", { FRAMES: "1", PART: "1/3" });
  assert.match(said, / 0 got one, from 0 words\.$/, said);
});
test("a place with its state is found, however the state is written", async () => {
  const said = await run("everyplace.mjs", { PART: "1/16" });
  assert.match(said, /, 0 wrong /, said);
});
test("what went wrong once", async () => {
  const { DB_us } = databases();
  const at = async (q, hint) => (await locate(DB_us, q, false, hint)).places[0]?.id;
  for (const q of [
    "nobody told us about the land",
    "is there a marathon this spring",
    "is the pool open on sunday",
    "is there an energy rebate for new windows",
    "when does the farmers market open",
    "is the jersey near my house still closed",
    "do i need id to vote",
    "is the park open at sunrise",
    "can i take the bus to temple",
    "i am interested in independence and want to help",
    "are kids behind in reading",
    "i talked to Beverly at city hall",
    "como saco un permiso",
    "is lincoln elementary closed today",
    "the light at lincoln and washington is broken",
    "my husband houston lost his wallet",
    "Vancouver BC ferry",
    "Buffalo wings near me",
  ])
    assert.equal(await at(q), undefined, q);
  for (const [q, id] of [
    ["pothole on my block 80204 who fixes it", "co/denver"],
    ["is there overnight parking by the green in Lexington Mass?", "ma/lexington-town"],
    ["does the pool in Albany OR have lap swim on weekends?", "or/albany"],
    ["washington pa population", "pa/washington"],
    ["is the pool open in North High Shoals GA", "ga/north-high-shoals"],
    ["trash day in Central High Oklahoma", "ok/central-high"],
    ["property tax Central High Oklahoma", "ok/central-high"],
    ["Kings Park West, VA trash pickup", "va/fairfax-county"],
    ["police in charleston west va", "wv/charleston"],
    ["county of Jefferson CO parking ticket", "co/jefferson-county"],
    ["when is trash day in county of lincoln co", "co/lincoln-county"],
    ["is the pool in Parker School, Montana open yet", "mt/hill-county"],
    ["trash day in Why, AZ", "az/pima-county"],
    ["how many people live in the villages", "fl/sumter-county"],
    ["n las vegas trash", "nv/north-las-vegas"],
    ["trash day in Walton, KS", "ks/walton"],
    ["Cincinatti Ohio police", "oh/cincinnati"],
    ["im in Omaha visiting from Chicago where can i park my rv", "ne/omaha"],
    ["washington dc rats", "dc"],
    ["Utqiaġvik, Alaska", "ak/utqiagvik"],
    ["property tax Webster in Iowa", "ia/webster"],
    ["how many people work for tulsas police", "ok/tulsa"],
    ["nobody told us about the road closure in Yakima", "wa/yakima"],
    ["police in Barbour Co., Alabama", "al/barbour-county"],
    ["is dane co wi hiring", "wi/dane-county"],
    ["how much does Boone Co. in Nebraska spend on roads", "ne/boone-county"],
    ["property tax weld co. co", "co/weld-county"],
    ["trash day in boulder co", "co/boulder"],
    ["lunch at tiffany & co"],
    ["county of residence for my marriage license"],
    ["Port Saint Lucie, Florida police", "fl/port-st-lucie"],
    ["trash in Upper Darby Twp, PA", "pa/upper-darby-township"],
    ["who runs the township of Alton, Illinois", "il/alton-township"],
    ["taxes in Oakland Borough, New Jersey", "nj/oakland"],
    ["East Providence trash pickup", "ri/east-providence"],
    ["buffalo grove parking ticket", "il/buffalo-grove"],
    ["denver city council", "co/denver"],
    ["why does pueblo d60 only go 4 days a week and are kids behind in reading", "co/schools/pueblo-city"],
    ["wichita usd 259 teachers", "ks/schools/wichita"],
    ["route 60 in pueblo", "co/pueblo"],
    ["trash day in Town of Green Bay", "wi/green-bay-town"],
  ])
    assert.equal(await at(q), id, q);
  assert.equal(await at("trash day in Springfield", { state: "il" }), "il/springfield");
  assert.equal(await at("trash day in Springfield", { place: "or/bend", state: "il" }), "or/springfield");
});
test("a town's schools are the ones that teach there, and a name with Township is the town people mean", async () => {
  const { DB_us } = databases();
  const schools = async (where) => {
    const { places, city, runs } = await locate(DB_us, `how good are the schools in ${where}`);
    return { ids: places.map((p) => p.id.replace("/schools/", " ")), city, runs };
  };
  // Chicago's district touches the county of Naperville, and Portland's that of Gresham.
  const naperville = await schools("Naperville, Illinois");
  assert.deepEqual(
    [naperville.city, naperville.ids.slice(0, 2)],
    ["il/naperville", ["il naperville", "il indian-prairie"]],
  );
  assert.ok(!naperville.ids.includes("il chicago"));
  const gresham = await schools("Gresham, Oregon");
  assert.ok(gresham.ids.length > 1 && !gresham.ids.includes("or portland-school-district-1j"));
  // The district called Lakewood is in another corner of Washington.
  const lakewood = await schools("Lakewood, Washington");
  assert.deepEqual([lakewood.ids, lakewood.runs.id], [["wa clover-park"], "wa/lakewood"]);
  assert.equal(lakewood.runs.say, "Most people in Lakewood belong to Clover Park School District. Some belong to Steilacoom Historical School District or Tacoma Public Schools.");
  assert.equal(
    (await locate(DB_us, "Lakewood School District, Washington")).places[0].id,
    "wa/schools/lakewood",
  );
  const both = await locate(DB_us, "lakewood schools washington");
  assert.match(
    both.missing,
    /^Lakewood School District has that name\. More than one school district teaches in Lakewood: Clover Park School District, .+ Which one do you mean\?$/,
  );
  assert.equal((await schools("Austin, Texas")).ids[0], "tx austin");
  // Shelby Charter Township has 80,000 people, and the only plain Shelby Township has 4,000.
  const shelby = await locate(DB_us, "population of Shelby Township, Michigan");
  assert.deepEqual(
    [shelby.places.map((p) => p.id).slice(0, 2), !!shelby.sure],
    [["mi/shelby-township-macomb-county", "mi/shelby-township-oceana-county"], false],
  );
  assert.equal(
    (await locate(DB_us, "trash day in Commerce Township, Michigan")).places[0].id,
    "mi/commerce-township",
  );
});
test("a question that is cut off anywhere is still read", async () => {
  const { DB_us } = databases();
  const questions = readFileSync(new URL("where.tsv", import.meta.url), "utf8")
    .split("\n")
    .filter((l) => l && !l.startsWith("#"))
    .map((l) => l.split("\t")[0].split(" "));
  for (const words of questions)
    for (let i = 1; i <= words.length; i++)
      for (const part of [words.slice(0, i), words.slice(i - 1)]) await locate(DB_us, part.join(" "));
});
