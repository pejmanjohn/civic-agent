import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import { createServer } from "node:http";
import { join } from "node:path";
import { after, test } from "node:test";
import { asSent, postBox, startsLikeAddress, streetAddress } from "../../site/src/country/typed.ts";
import { connect, url } from "./client.mjs";
import { liveDb } from "./live-db.mjs";
import { databases } from "./d1.mjs";
import { onlyAddress } from "../src/only-address.ts";

/* A pretend Census Bureau. Every address in here is a public building. */
const area = (GEOID, NAME, FUNCSTAT = "A") => [{ GEOID, NAME, FUNCSTAT }];
const ohio = (matchedAddress, school, now, next) => ({
  matchedAddress,
  geographies: {
    States: area("39", "Ohio"),
    Counties: area("39049", "Franklin County"),
    "Incorporated Places": area("3918000", "Columbus city"),
    "Unified School Districts": school,
    "2026 State Legislative Districts - Upper": area("39016", "State Senate District 16", "N"),
    "2026 State Legislative Districts - Lower": area("39008", "State House District 8", "N"),
    "120th Congressional Districts": area(next, "New"),
    "119th Congressional Districts": area(now, "Old"),
  },
});
const worthington = area("3904513", "Worthington City School District", "E");
const school = ohio("100 EXAMPLE RD, COLUMBUS, OH, 43235", worthington, "3903", "3915");
const missouri = {
  matchedAddress: "414 E 12TH ST, KANSAS CITY, MO, 64106",
  geographies: {
    States: area("29", "Missouri"),
    Counties: area("29095", "Jackson County"),
    "Incorporated Places": area("2938000", "Kansas City city"),
  },
};
const known = {
  "100 example rd": () => [school],
  "90 w broad st": () => [
    ohio(
      "90 W BROAD ST, COLUMBUS, OH, 43215",
      area("3904380", "Columbus City School District", "E"),
      "3915",
      "3915",
    ),
  ],
  "414 e 12th st": (vintage) => [
    {
      ...missouri,
      geographies: {
        ...missouri.geographies,
        ...(vintage === "Current_Current"
          ? { "120th Congressional Districts": area("2904", "Blocked map") }
          : { "119th Congressional Districts": area("2905", "The one in use") }),
      },
    },
  ],
  "200 n spring st": () => [ohio("200 S SPRING ST, COLUMBUS, OH, 43215", worthington, "3903", "3903")],
  "1 main st": () => [
    school,
    ohio(
      "1 N MAIN ST, COLUMBUS, OH, 43215",
      area("3904380", "Columbus City School District", "E"),
      "3915",
      "3915",
    ),
  ],
  "1350 pennsylvania ave nw": () => [
    {
      matchedAddress: "1350 PENNSYLVANIA AVE NW, WASHINGTON, DC, 20004",
      geographies: {
        States: area("11", "District of Columbia"),
        Counties: area("11001", "District of Columbia", "F"),
        "Unified School Districts": area("1100030", "District of Columbia Public Schools", "E"),
        "2026 State Legislative Districts - Upper": area("11002", "Ward 2", "N"),
        "120th Congressional Districts": area("1198", "Delegate District (at Large)", "N"),
      },
    },
  ],
};
known["401 fort rd"] = () => [
  {
    matchedAddress: "401 FORT RD, TOPPENISH, WA, 98948",
    geographies: {
      States: area("53", "Washington"),
      Counties: area("53077", "Yakima County"),
      "Unified School Districts": area("5308970", "Toppenish School District", "E"),
      "Federal American Indian Reservations": area("4690R", "Yakama Nation Reservation"),
      "120th Congressional Districts": area("5304", "District 4", "N"),
    },
  },
];
known["808 w spokane falls blvd"] = () => [
  {
    matchedAddress: "808 W SPOKANE FALLS BLVD, SPOKANE, WA, 99201",
    geographies: {
      States: area("53", "Washington"),
      Counties: area("53063", "Spokane County"),
      "Incorporated Places": area("5367000", "Spokane city"),
      "2026 State Legislative Districts - Upper": area("53006", "Legislative (Senate) District 6", "N"),
      "2026 State Legislative Districts - Lower": area("53006", "Legislative (House) District 6", "N"),
    },
  },
];
known["111 s cherokee ave"] = () => [
  {
    matchedAddress: "111 S CHEROKEE AVE, TAHLEQUAH, OK, 74464",
    geographies: {
      States: area("40", "Oklahoma"),
      Counties: area("40021", "Cherokee County"),
      "Oklahoma Tribal Statistical Areas": area("5550R", "Cherokee OTSA", "S"),
    },
  },
];
const heard = [];
let broken;
const bureau = createServer(async (request, response) => {
  let body = "";
  for await (const chunk of request) body += chunk;
  const asked = new URLSearchParams(body);
  heard.push({ method: request.method, url: request.url, body: asked, headers: request.headers });
  if (broken) return broken(response);
  const [, reply] =
    Object.entries(known).find(([start]) => asked.get("address")?.toLowerCase().startsWith(start)) ?? [];
  response
    .writeHead(200, { "Content-Type": "application/json" })
    .end(JSON.stringify({ result: { addressMatches: reply?.(asked.get("vintage")) ?? [] } }));
}).listen(Number(url.port) - 5 + 60, "127.0.0.1");
after(() => bureau.close());

let visitor = 0;
const post = (
  address,
  { ip = `10.20.0.${++visitor}`, accept = "application/json", ...headers } = {},
  body = JSON.stringify({ address }),
) =>
  fetch(new URL("/address", url), {
    method: "POST",
    redirect: "manual",
    headers: { "CF-Connecting-IP": ip, "Content-Type": "application/json", Accept: accept, ...headers },
    body,
  });
const look = async (address, more) => (await post(address, more)).json();
const of = (r, kind) => r.bodies.find((b) => b.kind === kind);

test("an address gives its places, from the closest to the farthest", async () => {
  const r = await look("100 Example Rd, Columbus, OH 43235");
  assert.equal(r.ok, true, JSON.stringify(r));
  assert.deepEqual(
    r.bodies.map((b) => b.kind),
    ["city", "county", "school", "legislature", "state", "house", "senate"],
  );
  assert.deepEqual(
    r.bodies.slice(0, 3).map((b) => b.id),
    ["oh/columbus", "oh/franklin-county", "oh/schools/worthington-city"],
  );
  assert.match(
    of(r, "legislature").lines[0],
    /State Senate: \*\*District 16\*\*\. State House: \*\*District 8\*\*/,
  );
  assert.equal(r.read_as, "100 EXAMPLE RD, COLUMBUS, OH, 43235");
  assert.equal(r.check, undefined);
  assert.equal(r.largest, undefined, "nothing here has a number to compare");
});

test("the people who sit in the legislature for this address, and the seat nobody holds", async () => {
  const body = of(await look("808 W Spokane Falls Blvd, Spokane, WA 99201"), "legislature");
  assert.deepEqual(
    body.people.map((p) => [p.name, p.about]),
    [
      ["Di Upper", "State Senator, District 6. Until January 3, 2099."],
      ["Ed Lower", "State Representative, District 6, Position 1. Until January 3, 2099."],
    ],
  );
  assert.match(body.lines[0], /^State Senate and House: \*\*District 6\*\*\.$/);
  assert.match(body.lines[1], /^The seat for District 6, Position 2 has been empty since October 3, 2026\.$/);
  assert.match(body.see.says, /^Check it/);
  // A state whose list isn't here still sends people to the state's own site.
  const ohio = of(await look("100 Example Rd, Columbus, OH 43235"), "legislature");
  assert.equal(ohio.people, undefined);
  assert.match(ohio.see.says, /^See who holds these seats/);
});

test("a town's page names the members only when everybody there has the same ones", async () => {
  const page = async (town) => (await fetch(new URL("/who/" + town, url))).text();
  assert.match(await page("wa/bellevue"), /Ana Upper/);
  const split = await page("wa/spokane");
  assert.doesNotMatch(split, /Ana Upper/);
  assert.match(split, /Which district it is depends on the address/);
});

test("a state that drew new districts gets today's, and the new one with its day", async () => {
  if (new Date().toISOString() > "2027-01-03") return;
  const before = heard.length;
  const house = of(await look("100 Example Rd, Columbus, OH 43235"), "house").lines.join(" ");
  assert.match(house, /^3rd District\./);
  assert.match(house, /From January 3, 2027: \*\*the 15th District\*\*\. Ohio drew new districts/);
  assert.deepEqual(
    heard.slice(before).map((h) => h.body.get("vintage")),
    ["Current_Current", "ACS2025_Current"],
  );
});

test("Missouri keeps its old districts, whatever the Bureau's address service says", async () => {
  const house = of(await look("414 E 12th St, Kansas City, MO 64106"), "house").lines.join(" ");
  assert.match(house, /5th District/);
  assert.doesNotMatch(house, /4th|drew new/);
});

test("when the older districts don't come, no district is named", async () => {
  if (new Date().toISOString() > "2027-01-03") return;
  broken = (r) =>
    heard.at(-1).body.get("vintage") === "Current_Current"
      ? r.writeHead(200).end(JSON.stringify({ result: { addressMatches: [school] } }))
      : r.writeHead(500).end();
  const house = of(await look("100 Example Rd, Columbus, OH 43235"), "house");
  broken = undefined;
  assert.match(house.lines[0], /don’t say which district/);
  assert.match(house.see.url, /house\.gov/);
});

test("the closest address the Bureau has isn't always the one that was typed", async () => {
  assert.equal((await look("200 N Spring St, Columbus, OH")).check, true);
  const r = await look("1 Main St, Columbus, OH");
  assert.deepEqual([r.ok, r.why, r.choose.length], [false, "which", 2]);
});

test("no address, a post office box, one the Bureau doesn't have, and a silent Bureau", async () => {
  const before = heard.length;
  for (const [typed, why] of [
    ["", "empty"],
    ["Columbus, Ohio", "empty"],
    ["What did Columbus spend in 2024?", "empty"],
    ["PO Box 12, Marfa, TX 79843", "box"],
  ])
    assert.equal((await look(typed)).why, why, typed);
  assert.equal(heard.length, before, "none of these goes to the Bureau");
  assert.equal((await look("Columbus, Ohio")).town.id, "oh/columbus");
  const unknown = await post("12345 New Rd, Columbus, OH 43215");
  assert.equal(unknown.status, 404);
  assert.deepEqual((await unknown.json()).town, { id: "oh/columbus", name: "Columbus, Ohio" });
  for (const how of [
    (r) => r.writeHead(503).end("no"),
    (r) => r.end("<html>"),
    (r) => r.end('{"result":{}}'),
    (r) => r.writeHead(302, { Location: "https://example.org/" }).end(),
    (r) => r.destroy(),
  ]) {
    broken = how;
    const down = await post("100 Example Rd, Columbus, OH 43235");
    assert.equal(down.status, 503);
    const said = await down.json();
    assert.deepEqual([said.why, said.town.id], ["down", "oh/columbus"]);
  }
  broken = undefined;
});

test("the Bureau gets the address in a body, and nothing about who asked", async () => {
  await look("100 Example Rd, Columbus, OH 43235", {
    ip: "203.0.113.77",
    Cookie: "a=b",
    "User-Agent": "Somebody's phone",
  });
  const { method, url: path, headers, body } = heard.at(-1);
  assert.equal(method, "POST");
  assert.equal(path, "/geocoder");
  assert.equal(headers["user-agent"], "civic-data-client/1.0");
  assert.equal(headers.cookie, undefined);
  assert.doesNotMatch(JSON.stringify(headers), /203\.0\.113|phone/);
  assert.deepEqual([...body.keys()].sort(), ["address", "benchmark", "format", "layers", "vintage"]);
});

/* The whole message is listened to first. Then it is only cut at its two ends, and when something is left that is no address, nothing goes out. */
const read = (file) => readFileSync(`test/${file}`, "utf8").split("\n").filter((l) => l.trim() && !l.startsWith("#")).map((l) => l.split("\t"));
const official = read("official-addresses.tsv"), names = databases(process.env.MCP_LOCAL_STATE, ".local/assets").DB_us;
const plain = (t) => t.toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();
test("the addresses of schools in every state go to the Bureau whole, however they are typed", async () => {
  for (const form of [([st, a, c, z]) => `${a}, ${c}, ${st} ${z}`, ([st, a, c]) => `${a}, ${c}, ${st}`, ([st, a, c, z]) => `who represents ${a} ${c} ${st} ${z}?`]) {
    const asked = [], wrong = [];
    let whole = 0;
    for (const row of official) {
      const typed = form(row), from = streetAddress(typed), r = await onlyAddress(names, typed);
      // "Ukudu Village Rt. 3" doesn't begin with a number, and after "who represents" nobody can tell that it is one.
      if (!from || (/^who/.test(typed) && !/^\d/.test(row[1]))) continue;
      whole++;
      if (r?.danger) wrong.push(typed);
      else if (r?.ask) asked.push(typed);
      // From the number on, and in Puerto Rico from the road on that stands before it.
      else if (!plain(r.address).endsWith(plain(from.replace(/\?$/, "")))) wrong.push(`${typed} -> ${r.address}`);
    }
    assert.ok(whole > 550, String(whole));
    assert.deepEqual(wrong, []);
    // The name of a school or a building stands in some, and those people are asked for the address alone.
    assert.ok(asked.length <= 0.012 * whole, `${asked.length} of ${whole}: ${asked.slice(0, 8).join(" | ")}`);
  }
});
test("no message from somebody in danger goes out, wherever the address stands in it", async () => {
  const danger = read("alarm.tsv").filter(([is]) => is !== "harmless").map(([, q]) => q), sent = [];
  for (const [i, q] of danger.entries()) {
    const [st, a, c, z] = official[(i * 7) % official.length];
    for (const typed of [`${a}, ${c}, ${st} ${z} ${q}`, `${q} ${a}, ${c}, ${st}`, `${a} ${q} ${c}, ${st} ${z}`, `${a}, ${q}, ${c}, ${st}`.toUpperCase(), `${a}, ${q}`]) if ((await onlyAddress(names, typed))?.address) sent.push(typed);
  }
  assert.deepEqual(sent, []);
});
test("whoever may be in danger gets the numbers to call, and other words are no address", async () => {
  const before = heard.length;
  for (const typed of ["12 Oak St, please send someone right now", "100 Example Rd, Columbus, OH 43235 please hurry he is outside", "he took my keys, im at 100 Example Rd Columbus OH", "12 Oak St, PLEASE HELP ME", "12 shots fired St, Columbus, OH", "12 Oak St call 911 Columbus OH", "12 Oak St me quiere matar Columbus OH", "12 Oak St, Toledo OH 911", "active shooter 12 Oak St Toledo OH", "he has a gun PO Box 12, Marfa TX"]) {
    const r = await look(typed);
    assert.deepEqual([r.ok, r.why, /911/.test(r.words)], [false, "help", true], typed);
    assert.doesNotMatch(JSON.stringify(r), /oak|example rd|hurry|my keys/i, typed);
  }
  const page = async (typed) => (await post(typed, { accept: "text/html" })).text();
  assert.match(await page("12 Oak St, please send someone right now"), /<p class="ans-calm">.*href="tel:911".*<\/p><h1/);
  // Nobody has understood the other words, so the numbers stand there, too.
  assert.match(await page("12 Oak St by the blue mailbox, Columbus OH"), /<p class="ans-calm">.*href="tel:911".*<\/p><h1[^>]*>.*Type only the address: number, street, town, state\./);
  // A telephone number, somebody's number, words before the road and a long story are no part of an address.
  for (const typed of ["12 Oak St 419-555-0123, Toledo, OH", "12 Oak St 5550123 Toledo OH", "12 Oak St 123-45-6789 Toledo OH", "12 Oak St 419.555.0123 Toledo OH", "12 Oak St (419) 555 0123, Toledo OH", "12 Oak St 419 555 0123 Toledo OH", "12 Oak St 123 45 6789 Toledo OH", "12 419-555-0123 Oak St, Toledo OH", "12 5550123 Oak St, Toledo OH", "555-0123 Oak St, Toledo OH", "road trip friends 12 Oak St, Toledo OH", "ave maria choir 12 Oak St, Toledo OH", `12 Oak St, Toledo OH ${"blue door ".repeat(30)}`])
    // They get the same letters back, to look at them, unless it is as long as no address is.
    assert.deepEqual([(await look(typed)).why, (await look(typed)).look], ["empty", typed.length > 200 ? undefined : typed], typed);
  // One look at all of it catches every other way to write a number, too.
  for (const typed of ["12 Oak St 419–555–0123 Toledo OH", "12 Oak St 419·555·0123 Toledo OH", "12 Oak St 419,555,0123 Toledo OH", "12 Oak St 419_555_0123 Toledo OH", "419-555-0123 Oak St, Toledo OH", "555 0123 Oak St, Toledo OH", "12 Oak St, 419 555 0123 Toledo OH", "Carr 4195550123 Km 9, San Juan PR"])
    assert.equal((await look(typed)).why, "empty", typed);
  assert.equal((await look("100 Example Rd")).why, "empty");
  assert.equal(heard.length, before, "none of these goes to the Bureau");
});
const saw = (address, more) => post(address, more, JSON.stringify({ address, seen: "yes" })).then((r) => r.json());
test("what somebody saw and tapped goes out as it stands, letter by letter, and danger still doesn't", async () => {
  // A street that our lists don't know, and other words that they left in on purpose.
  for (const typed of ["Residencial Las Flores 3, San Juan PR", "12 Oak St by the blue mailbox, Columbus OH", "  12 Oak   St by the\u00a0blue mailbox, Columbus OH ", "100 Example Rd"]) {
    const before = heard.length, r = await saw(typed);
    // A second time for the older districts, when it is found. The page shows what the server would send: both use one function for that.
    const sent = new Set(heard.slice(before).map((h) => h.body.get("address")));
    assert.deepEqual([...sent], [typed.replace(/\s+/g, " ").trim()], typed);
    assert.deepEqual([...sent], [asSent(typed)], typed);
    assert.deepEqual([r.ok, r.why], typed === "100 Example Rd" ? [true, undefined] : [false, "unknown"], typed);
  }
  assert.match((await saw("12 Oak St")).say, /town and its state are missing/);
  const before = heard.length;
  for (const typed of ["12 Oak St, please send someone right now", "12 Oak St, Columbus OH shots fired", "he took my keys, im at 100 Example Rd Columbus OH", "12 Oak St, Toledo OH 911"])
    assert.equal((await saw(typed)).why, "help", typed);
  assert.equal((await saw(`12 Oak St, Toledo OH ${"blue door ".repeat(30)}`)).why, "empty");
  assert.equal((await saw("PO Box 12, Marfa, TX 79843")).why, "box");
  assert.equal((await saw("")).why, "empty");
  assert.equal(heard.length, before, "none of these goes to the Bureau");
});
test("a number to call stands over every reply that is no finished page for the address", async () => {
  const form = (address, seen, ip) => post(address, { accept: "text/html", "Content-Type": "application/x-www-form-urlencoded", ...(ip && { ip }) }, new URLSearchParams({ address, ...(seen && { seen }) }).toString());
  const calm = async (reply, what, says = /./) => { const text = await reply.text(), top = text.slice(text.indexOf('data-place="top"')); assert.match(top, /^[^>]*><p class="ans-calm"[^>]*>.{0,40}<a href="tel:911">.*?<\/p><h1/, what); assert.match(top, says, what); return text; };
  for (const typed of ["", "Columbus, Ohio", "What did Columbus spend in 2024?", "PO Box 12, Marfa, TX 79843", "12345 New Rd, Columbus, OH 43215", "1 Main St, Columbus, OH", "100 Example Rd", "12 Oak St by the blue mailbox, Columbus OH", "12 Oak St, please send someone right now", "x".repeat(400)])
    await calm(await form(typed), typed);
  await calm(await form("¿quién decide en 12345 New Rd, Columbus, OH 43215?"), "Spanish", /lang="es"/);
  await calm(await post("100 Example Rd, Columbus, OH", { accept: "text/html", Origin: "https://example.org" }), "from another website");
  broken = (r) => r.writeHead(503).end("no");
  await calm(await form("100 Example Rd, Columbus, OH 43235"), "the Bureau is down", /isn’t answering/);
  broken = undefined;
  const often = (await Promise.all(Array.from({ length: 9 }, () => form("100 Example Rd, Columbus, OH 43235", "", "10.22.0.1")))).filter((x) => x.status === 429);
  assert.ok(often.length);
  await calm(often[0], "too often", /That was quick/);
  // What isn't sent by itself comes back whole, and one tap sends it. What the Bureau offers was seen, too.
  const back = await calm(await form('12 Oak St by the "blue" mailbox, Columbus OH'), "other words");
  assert.match(back, /<p class="look-at">12 Oak St by the &quot;blue&quot; mailbox, Columbus OH<\/p><form class="look" method="post" action="\/address"[^>]*><input type="hidden" name="address" value="12 Oak St by the &quot;blue&quot; mailbox, Columbus OH"><input type="hidden" name="seen" value="yes"><button class="btn">It is only an address\. Look it up as it stands/);
  assert.match(await (await form("1 Main St, Columbus, OH")).text(), /<form class="pick"[^>]*><input type="hidden" name="seen" value="yes"><button name="address"/);
  // The finished page has none, because it is what they asked for.
  assert.doesNotMatch(await (await form("100 Example Rd, Columbus, OH 43235")).text(), /<p class="ans-calm">[^]*<h1/);
});
test("an odd name of a street is no emergency, and only the two ends are cut", async () => {
  for (const [typed, sent] of [
    ["527 St Charles Ave, New Orleans, LA"], ["12 Calle Luna, San Juan, PR"], ["4512 County Road 12 NE, Rochester, MN"], ["964 College Way Unit B, Dover, DE"], ["88 Gunshot Lane, Dover, DE"], ["12 Battle Road, Dover, DE"], ["5 Suicide Hill Rd, Dover, DE"], ["10 Paseo de Diego, San Juan, PR"], ["200 The Embarcadero, San Francisco, CA"], ["3 George Washington Highway, Clayville, RI"], ["911 Elm St, Toledo, OH"], ["1350 Pennsylvania Ave NW, Washington, DC 20004"],
    // A name in the mail that is no place in our list.
    ["4512 Maple Avenue, Van Nuys, CA"],
    ["who represents 100 Example Rd, Columbus, OH 43235?", "100 Example Rd, Columbus, OH 43235"],
    ["100 Example Rd, Columbus, OH 43235 gate code 4411", "100 Example Rd, Columbus, OH 43235"],
    ["my address is 200 Elm Street, Toledo, OH", "200 Elm Street, Toledo, OH"],
  ]) {
    const before = heard.length;
    await look(typed);
    assert.equal(heard[before]?.body.get("address"), sent ?? typed, typed);
  }
});
test("whoever asks too often is still listened to", async () => {
  const ip = "10.20.9.9", hurry = () => post("12 Oak St, please send someone right now", { ip });
  let busy;
  for (let i = 0; i < 12 && busy !== 429; i++) busy = (await Promise.all(Array.from({ length: 20 }, () => post("100 Example Rd, Columbus, OH 43235", { ip })))).at(-1).status;
  assert.equal(busy, 429);
  const r = await hurry();
  assert.deepEqual([r.status, (await r.json()).why], [200, "help"]);
});

test("nothing keeps the address: no cache, no database, no log, no link", async () => {
  const typed = "100 Example Rd, Columbus, OH 43235",
    first = await post(typed, { accept: "text/html" });
  assert.equal(first.headers.get("cache-control"), "no-store");
  const page = await first.text();
  assert.equal(page.match(/example rd/gi).length, 1, "once, as the Bureau reads it");
  assert.match(
    page,
    /<details class="read"><summary>[^<]*<\/summary>100 EXAMPLE RD/,
    "and closed, because people send a picture of the screen",
  );
  assert.doesNotMatch(page.match(/(?:href|value|data-\w+)="[^"]*"/g).join(" "), /hard|43235/i);
  const r = await look(typed);
  assert.equal(r.link, "/who/oh/columbus/schools/worthington-city");
  assert.doesNotMatch(JSON.stringify({ ...r, read_as: "" }), /example rd|43235/i);
  const before = heard.length;
  await look(typed);
  assert.ok(heard.length > before, "asked again, because the answer wasn't kept");
  const db = liveDb();
  assert.ok(db.prepare("SELECT times FROM looked_up").get().times > 0);
  for (const { name } of db
    .prepare("SELECT name FROM sqlite_schema WHERE type='table' AND name NOT LIKE '\\_%' ESCAPE '\\'")
    .all())
    assert.doesNotMatch(
      JSON.stringify(db.prepare(`SELECT * FROM "${name}"`).all()),
      /example rd|100 example|43235/i,
      name,
    );
  const files = (folder) =>
    readdirSync(folder, { withFileTypes: true, recursive: true })
      .filter((f) => f.isFile() && !/d1/.test(f.parentPath))
      .map((f) => join(f.parentPath, f.name));
  let read = 0;
  for (const file of files(process.env.MCP_LOCAL_STATE)) {
    let text;
    try {
      text = readFileSync(file, "latin1");
    } catch (error) {
      if (error.code === "ENOENT") continue;            // SQLite took it away since it was listed, so it keeps nothing.
      throw error;
    }
    read++;
    assert.doesNotMatch(text, /100 example/i, file);
  }
  assert.ok(read, "no file was read");
});

test("an address can't be put in a link, and another website can't ask with somebody's browser", async () => {
  const before = heard.length;
  for (const path of [
    "/address?address=100+Example+Rd,+Columbus,+OH",
    "/who/oh/100-example-rd",
    "/who/oh/columbus/schools/nowhere",
    "/who/oh/columbus/schools/toledo-city",
  ]) {
    const page = await fetch(new URL(path, url));
    assert.doesNotMatch(await page.text(), /100 EXAMPLE/);
  }
  for (const headers of [
    { Origin: "https://example.org" },
    { Origin: "null" },
    { "Sec-Fetch-Site": "cross-site" },
    { "Sec-Fetch-Site": "same-site" },
  ])
    assert.equal((await post("100 Example Rd, Columbus, OH", headers)).status, 403);
  assert.equal((await post("x", { "Content-Type": "text/plain" }, "100 Example Rd, Columbus, OH")).status, 422);
  assert.equal((await post("100 Example Rd, Columbus, OH " + "x".repeat(3000))).status, 422);
  assert.equal(heard.length, before);
});

test("what comes back is text, not a page of somebody else's", async () => {
  known["7 evil st"] = () => [ohio('7 EVIL ST <script>alert(1)</script>"', worthington, "3903", "3903")];
  const page = await (await post("7 Evil St, Columbus, OH", { accept: "text/html" })).text();
  assert.match(page, /&lt;script&gt;/);
  assert.doesNotMatch(page, /<script>alert/);
});

test("five a minute for one visitor, and a day has an end", async () => {
  const said = await Promise.all(
    Array.from({ length: 12 }, () =>
      post("100 Example Rd, Columbus, OH", { ip: "10.21.0.1" }).then((r) => r.status),
    ),
  );
  assert.equal(said.filter((s) => s === 200).length, 5, said.join());
  assert.equal(said.filter((s) => s === 429).length, 7);
  const db = liveDb(),
    day = new Date().toISOString().slice(0, 10),
    was = db.prepare("SELECT times FROM looked_up WHERE day=?").get(day).times;
  db.prepare("UPDATE looked_up SET times=50000 WHERE day=?").run(day);
  const before = heard.length,
    full = await look("100 Example Rd, Columbus, OH");
  db.prepare("UPDATE looked_up SET times=? WHERE day=?").run(was, day);
  assert.deepEqual([full.why, full.town.id], ["full", "oh/columbus"]);
  assert.equal(heard.length, before);
});

test("the page to pass on is about the town", async () => {
  const get = (path) => fetch(new URL(path, url), { redirect: "manual" });
  const one = await get("/who/oh/columbus");
  assert.equal(one.status, 200);
  assert.match(one.headers.get("cache-control"), /s-maxage/);
  assert.equal(one.headers.get("x-robots-tag"), "noindex");
  const page = await one.text();
  assert.match(page, /at every front door in Columbus/);
  assert.match(page.replace(/<[^>]+>/g, ""), /Most people here belong to this one\.\s*Some belong to [^.]*Worthington City/);
  assert.match(page, /href="\/oh\/schools\/worthington-city"/);
  assert.match(await (await get("/who/oh/columbus/schools/worthington-city")).text(), /Worthington City/);
  // Everybody in Mendota has both, the grade school district and the high school district. The page said "One of 2" until people there read it.
  const mendota = (await (await get("/who/il/mendota")).text()).replace(/<[^>]+>/g, " ").replace(/\s+/g, " ");
  assert.doesNotMatch(mendota, /One of 2/);
  assert.match(mendota, /The school district, for the lower grades Mendota Community Consolidated School District 289 .*Every home here is in two school districts, one for the lower grades and one for the upper\. .*The school district, for the upper grades Mendota Township High School District 280/);
  // In Tempe most homes are in two, and the page names the ones for everybody else.
  const tempe = (await (await get("/who/az/tempe")).text()).replace(/<\/?a\b[^>]*>/g, "").replace(/<[^>]+>/g, " ").replace(/\s+/g, " ");
  assert.match(tempe, /for the lower grades Tempe School District Most people here live in two school districts, .+ Some belong to [^.]*Mesa Unified District[^.]*, for all grades\. .+for the upper grades Tempe Union High School District/);
  for (const path of [
    "/who/oh",
    "/who/zz/nowhere",
    "/who/oh/schools/columbus-city",
    "/who/",
    "/who/oh/columbus/schools/columbus-city/schools/worthington-city/schools/a/schools/b",
  ])
    assert.equal((await get(path)).status, 404, path);
});

test("D.C. is a city and a state, with a delegate who can't vote and no senators", async () => {
  const r = await look("1350 Pennsylvania Ave NW, Washington, DC 20004");
  assert.deepEqual(
    r.bodies.map((b) => b.kind),
    ["state", "house"],
  );
  assert.match(r.bodies[0].lines.join(" "), /Ward 2.*public schools/);
  assert.match(r.bodies[1].lines.join(" "), /can’t vote.*no senators/);
  assert.equal(r.link, "/who/dc");
});

test("on a reservation the tribe comes first, and outside a town the page says so", async () => {
  const r = await look("401 Fort Rd, Toppenish, WA 98948");
  assert.deepEqual(
    r.bodies.slice(0, 3).map((b) => b.id),
    ["tribes/confederated-tribes-and-bands-of-the-yakama-nation", "wa/yakima-county", "wa/schools/toppenish"],
  );
  assert.equal(r.outside, "This address isn’t in a city or town.");
  assert.equal(r.link, "/who/wa/yakima-county");
  // The Census Bureau's area in Oklahoma isn't a border that says who decides.
  const area = await look("111 S Cherokee Ave, Tahlequah, OK 74464");
  assert.match(area.tribal, /Cherokee tribal area\. A tribe may decide/);
  assert.equal(of(area, "tribe"), undefined);
});

test("the place tool takes an address, and says what to ask first", async () => {
  const { client, call } = await connect();
  const tool = (await client.listTools()).tools.find((t) => t.name === "place");
  assert.match(tool.description, /Ask the person before you send it/);
  const said = await call("place", { address: "100 Example Rd, Columbus, OH 43235" });
  assert.match(said.summary, /At least 7 parts of government/);
  assert.equal(said.page, "https://civic.sh/who/oh/columbus/schools/worthington-city");
  await call("place", { address: "100 Example Rd, Columbus, OH", place: "oh/columbus" }, /address alone/);
  await call("place", {}, /Give place/);
  assert.match(
    (await call("place", { address: "12345 New Rd, Columbus, OH" })).summary,
    /doesn’t have that address.*Columbus, Ohio/,
  );
});

test("a box can tell an address from a question", () => {
  for (const text of [
    "129 N 2nd St Yakima WA",
    "1 Centre Street",
    "200 The Embarcadero, San Francisco, CA",
    "who represents 129 N 2nd St, Yakima WA?",
    "N2345 County Road K, Montello WI",
    "2020 K St NW Washington DC",
    "100 Broadway, New York",
  ])
    assert.ok(streetAddress(text), text);
  for (const text of [
    "2024 spending on road repairs in Yakima",
    "100 largest cities",
    "3 cities run their own schools",
    "2024 budget, Yakima",
    "98901",
    "Yakima, WA",
    "1 in 5 students",
    "how did 2 counties run out of money",
    "why did 20 teachers walk out",
  ])
    assert.equal(streetAddress(text), undefined, text);
  assert.equal(streetAddress("who represents 129 N 2nd St, Yakima WA?"), "129 N 2nd St, Yakima WA");
  assert.ok(startsLikeAddress("129 N") && !startsLikeAddress("98901") && postBox("P.O. Box 12"));
});

/* The same code on another day, with the Bureau's reply as it is. The Worker can't be told the date, so this loads its module. */
test("on January 3, 2027, the new district is the only one", async () => {
  const { DatabaseSync } = await import("node:sqlite");
  const { createServer: vite } = await import("vite");
  const server = await vite({
    configFile: false,
    logLevel: "silent",
    appType: "custom",
    // Its socket has one port for the whole computer, and an open one keeps a failed test from ending.
    server: { middlewareMode: true, watch: null, hmr: false, ws: false },
  });
  const file = new DatabaseSync(".local/us.db", { readOnly: true });
  const bound = (sql, values = []) => {
    const run = (how) => file.prepare(sql)[how](...values);
    return {
      bind: (...v) => bound(sql, v),
      all: async () => ({ results: run("all") }),
      first: async (column) => {
        const row = run("get");
        return row ? (column ? row[column] : row) : null;
      },
    };
  };
  const yes = { limit: async () => ({ success: true }) };
  const env = {
    DB_us: { prepare: (sql) => bound(sql) },
    LIVE: { prepare: () => ({ bind: () => ({ first: async () => ({ times: 1 }) }) }) },
    ASSETS: { fetch: async () => new Response("{}") },
    ADDRESSES: yes,
    EVERYBODY: yes,
    BUREAU: `http://127.0.0.1:${bureau.address().port}/geocoder`,
  };
  try {
    const { lookUp } = await server.ssrLoadModule("/src/address.ts");
    const on = async (address, now) =>
      (
        await lookUp(env, address, { key: "x", connector: false, signal: AbortSignal.timeout(5000) }, now)
      ).bodies
        .find((b) => b.kind === "house")
        .lines.join(" ");
    assert.match(
      await on("100 Example Rd, Columbus, OH", "2027-01-02"),
      /^3rd District\..*From January 3, 2027: \*\*the 15th District/,
    );
    const before = heard.length,
      after = await on("100 Example Rd, Columbus, OH", "2027-01-03");
    assert.match(after, /^15th District\. A new Congress began on January 3, 2027\. We don’t have its members yet/);
    assert.doesNotMatch(after, /3rd District|From January/);
    assert.equal(heard.length, before + 1, "and nobody asks for the old map any more");
    // The Bureau's address service may keep the blocked map, so Missouri still goes by the older one.
    assert.match(await on("414 E 12th St, Kansas City, MO", "2027-02-01"), /^5th District/);
  } finally {
    file.close();
    await server.close();
  }
});
