/* Opens answers at their own addresses on a server with real data: the page, the same as JSON, and the picture. It begins with
   the questions in typed.txt and follows every link that an answer offers, as somebody would. The page also has to be the one
   that the site's preview draws, so nobody looks at words that the site won't have.

   TEST_SITE=http://127.0.0.1:8797 SITE_DIR=../site/dist US_DB=../build/us.db node test/addresses.mjs [how many] */
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { answerPage } from "../../site/scripts/place.mjs";

const base = process.env.TEST_SITE ?? "http://127.0.0.1:8797";
const most = Number(process.argv[2] ?? 900);
const template = readFileSync((process.env.SITE_DIR ?? "../site/dist") + "/_answer.html", "utf8");
let visitor = 0;
/** Everybody comes from somewhere else, so that this doesn't use up one visitor's minute. */
const get = (path, init = {}) => {
  visitor++;
  const ip = `10.${40 + ((visitor >> 16) & 7)}.${(visitor >> 8) & 255}.${visitor & 255}`;
  return fetch(base + path, { ...init, headers: { "CF-Connecting-IP": ip, ...init.headers } });
};

const typed = readFileSync(new URL("typed.txt", import.meta.url), "utf8")
  .split("\n")
  .filter((l) => l && !l.startsWith("#"))
  .map((l) => l.split("\t").at(-1));
const waiting = [];
const seen = new Set();
const add = (from, link) => {
  if (!link?.includes("/ask/") || seen.has(link) || seen.size >= most) return;
  seen.add(link);
  waiting.push({ from, link });
};
const wrong = [];
const slow = [];
const kinds = {};

async function open({ from, link }) {
  const say = (what) => wrong.push(`${link}  ${what}  (from ${from})`);
  const json = await get(link + ".json");
  if (json.status !== 200) return say("JSON " + json.status);
  const a = await json.json();
  kinds[a.kind] = (kinds[a.kind] ?? 0) + 1;
  // A number that is only counted for the county is the county's answer, and it says so first.
  // A city's question about its schools is its district's, and the heading has the district's name.
  if (a.link !== link && !a.instead && !(a.link.includes("/schools/") && a.question.includes(a.place.name)))
    say(`calls itself ${a.link}`);
  for (const next of [...a.more, ...(a.choose ?? []), a.near ?? {}]) add(link, next.link);
  const began = performance.now();
  const [page, picture] = await Promise.all([get(link), get("/card" + link + ".png")]);
  slow.push(performance.now() - began);
  const html = await page.text();
  if (page.status !== 200) return say("page " + page.status);
  if (html !== answerPage(a, template)) say("isn’t the page that the preview draws");
  const text = html.replace(/<(script|style)[\s\S]*?<\/\1>/g, "").replace(/<[^>]*>/g, " ");
  for (const bad of ["undefined", "NaN", "[object", "**", "&amp;amp;", " null "])
    if (text.includes(bad)) say(`says ${bad}`);
  if (html.match(/<h1/g)?.length !== 1) say("needs one h1");
  if (!html.includes(`<link rel="canonical" href="https://civic.sh${a.link}">`)) say("names another page");
  if (html.includes('content="noindex"') !== (a.kind === "missing")) say("is wrong about search engines");
  const png = Buffer.from(await picture.arrayBuffer());
  if (picture.status !== 200 || png.subarray(1, 4).toString() !== "PNG") say("picture " + picture.status);
}

const few = async (list, work) =>
  Promise.all(
    Array.from({ length: 5 }, async () => {
      for (;;) {
        const one = list.shift();
        if (one === undefined) return;
        await work(one);
      }
    }),
  );
await few([...typed], async (q) => {
  const said = await get("/answer", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ q }),
  });
  const a = await said.json();
  for (const next of [a, ...(a.more ?? []), ...(a.choose ?? []), a.near ?? {}]) add(q, next.link);
});
while (waiting.length) await few(waiting, open);

slow.sort((a, b) => a - b);
console.log(
  `${seen.size} addresses: ${Object.entries(kinds)
    .map(([k, n]) => `${n} ${k}`)
    .join(", ")}.`,
  `A page and its picture took ${slow[slow.length >> 1]?.toFixed(0)} ms, the slowest ${slow.at(-1)?.toFixed(0)}.`,
);
for (const line of wrong.slice(0, 40)) console.log(line);
console.log(`${wrong.length} wrong.`);
assert.equal(wrong.length, 0);
