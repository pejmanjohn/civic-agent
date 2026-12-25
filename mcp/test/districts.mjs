/* Every city and town whose school districts registry/evidence/town-schools.tsv knows, asked about its schools with its state, and
   then at its own address. A question has to get a district that teaches there, or the choice between such districts, or between
   towns of that name. "The schools in Naperville are part of Chicago Public School District 299" was once an answer. Needs real
   data: see d1.mjs. PART=1/4 takes a quarter of the towns, and EVERY=5 a fifth of the smaller ones. */
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { alsoCalled } from "../src/also.ts";
import { answerAt } from "../src/answer.ts";
import { locate, normalize } from "../src/lookup.ts";
import { databases } from "./d1.mjs";

const env = databases();
const [part, parts] = (process.env.PART ?? "1/1").split("/").map(Number);
const every = Number(process.env.EVERY ?? 1);
const teach = new Map(
  readFileSync("../registry/evidence/town-schools.tsv", "utf8")
    .trim()
    .split("\n")
    .slice(1)
    .map((line) => line.split("\t"))
    .map(([town, all]) => [town, all.split(" ").map((s) => `${town.slice(0, 2)}/schools/${s}`)]),
);
const listed = new Set([...teach.values()].flat());
const frames = [
  "how good are the schools in {p}",
  "How much is spent on each student in {p}?",
  "how many kids go to school in {p}",
  "teacher pay in {p}",
];
const { results: towns } = await env.DB_us.prepare(
  "SELECT p.id,p.name,p.population,s.name whole FROM places p JOIN places s ON s.id=p.state WHERE p.active=1 AND p.kind IN ('city','town') AND (p.population>=25000 OR p.pk%?=0) ORDER BY p.id",
)
  .bind(every)
  .all();
const plain = (name) =>
  normalize(name).replace(/ (?:charter|civil|consolidated) township$| (?:city|town|village)$/, (m) =>
    /township/.test(m) ? " township" : "",
  );
const named = new Map();
for (const t of towns) {
  const key = t.id.slice(0, 3) + plain(t.name);
  named.set(key, [...(named.get(key) ?? []), t.id]);
}
const counts = {};
const wrong = [];
const say = (what) => (counts[what] = (counts[what] ?? 0) + 1);
for (const [i, t] of towns.filter((x, i) => teach.has(x.id) && i % parts === part - 1).entries()) {
  const theirs = teach.get(t.id);
  // The Village and the Town of Naples, New York, have one name, and either is right.
  const either = named.get(t.id.slice(0, 3) + plain(t.name)).flatMap((id) => teach.get(id) ?? []);
  const q = frames[i % frames.length].replace(
    "{p}",
    `${t.name.replace(/^\((City|Town|Village) of\) /, "$1 of ")}, ${t.whole}`,
  );
  const found = await locate(env.DB_us, q);
  const [first] = found.places;
  const sure = found.places.length === 1 || found.sure;
  if (!first) say("no place");
  // Two towns of one name, or a district and a town: it asks which one.
  else if (!sure && !found.city)
    say(
      found.places.some((p) => p.id === t.id) || found.missing ? "asked which place" : "asked about others",
    );
  else if (first.kind !== "school") say("the town");
  // Billings runs its own schools and nobody counts the people in it. Others have closed since the data was built.
  else if (!listed.has(first.id)) say("a district on nobody's list");
  else if (!found.places.every((p) => p.kind !== "school" || either.includes(p.id)))
    wrong.push(`“${q}” got ${found.places.map((p) => p.id)}, not ${theirs[0]}`);
  else say(found.city ? "asked which district" : "a district");
  const at = await answerAt(env, `/${t.id}/ask/students`, async () => true);
  const opened = at?.kind === "choose" ? at.choose.map((c) => c.id) : [at?.place?.id ?? t.id];
  if (opened.some((id) => id.includes("/schools/") && !theirs.includes(id)))
    wrong.push(`/${t.id}/ask/students opens ${opened}, not ${theirs[0]}`);
  else
    say(
      at?.kind === "choose"
        ? "address: a choice"
        : opened[0] === t.id
          ? "address: the town"
          : "address: a district",
    );
}
// And every district by its own full name. One that has joined another since opens that one, which says so.
const { results: districts } = await env.DB_us.prepare(
  "SELECT p.id,p.name,s.name whole FROM places p JOIN places s ON s.id=p.state WHERE p.active=1 AND p.kind='school' AND p.population>0 ORDER BY p.id",
).all();
for (const d of districts.filter((_, i) => i % (parts * every) === part - 1)) {
  const { places, sure } = await locate(env.DB_us, `teacher pay in ${d.name}, ${d.whole}`);
  const [first] = places;
  if (first?.id === d.id) say("name: the district");
  else if (!first) say("name: nothing");
  else if (places.some((p) => p.id === d.id)) say("name: offered");
  else if (alsoCalled(first.id).some((n) => normalize(n) === normalize(d.name)))
    say("name: the one it joined");
  else if (places.length > 1 && !sure) say("name: asked about others");
  // Northside in San Antonio has a hundred times the people of the other Northside in Texas.
  else if (normalize(first.name) === normalize(d.name)) say("name: a far larger one of that name");
  else wrong.push(`“${d.name}, ${d.whole}” got ${first.id}, not ${d.id}`);
}
for (const line of wrong.slice(0, Number(process.env.SHOW ?? 15))) console.log("✖ " + line);
console.log(JSON.stringify(counts), wrong.length, "wrong");
assert.equal(wrong.length, 0);
