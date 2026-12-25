/* Everyday sentences without a place. None of them may get one. The words are the ones that could go wrong: every word in the
   name of a place that is also an everyday word, every word that looks like a misspelled town, and the first names and surnames
   that are towns, too. Each goes into sentences that people type. Needs real data: see d1.mjs.
   FRAMES=3 puts each word into three of the sentences (all of them by default), and PART=1/4 takes a quarter of the words. */
import assert from "node:assert/strict";
import { almost, everyday, people } from "../src/everyday.ts";
import { cities, inside } from "../src/evidence.ts";
import { locate } from "../src/lookup.ts";
import { databases } from "./d1.mjs";

const env = databases();
const [part, parts] = (process.env.PART ?? "1/1").split("/").map(Number);
const things = [
  "is there a {w} this weekend",
  "who fixes the {w} on my street",
  "my {w} is broken who do i call",
  "how do i get a {w}",
  "when does the {w} open",
  "can i bring a {w} to the park",
  "is the {w} near my house still closed",
  "do i need a permit for a {w}",
  "what about the {w}",
  "why is the {w} so expensive",
  "where can i find a {w} near me",
  "how much {w} do we use",
  "Is the {w} open on Sunday?",
  "who do i tell about a {w} in the road",
  "are {w} allowed at the pool",
  "{w} hours",
  "{w} pickup schedule",
  "how many {w} are there",
  "i want to complain about {w}",
  "nobody told us about the {w}",
  "is it ok to leave a {w} out overnight",
  "can you help me with {w}",
  "there is {w} all over my yard and it smells",
  "the {w} behind the school is loud at night",
  "which {w} is the best",
  "someone stole my {w} last night",
  "Can I get my {w} back from the police?",
  "how long does a {w} take",
  "is {w} free for seniors",
  "do they still do {w} on fridays",
  "is the {w} police department hiring",
  "with a {w} view of the water",
  "is the park open at {w}",
  "my kids are behind in {w}",
  "i am interested in {w} and want to help",
  "we need more money for {w}",
  "the price of {w} keeps going up",
  "can i take the bus to {w}",
  "nothing good comes from {w}",
];
const persons = [
  "my friend {W} needs a ride to the doctor",
  "who is {W}",
  "did {W} vote for it",
  "i talked to {W} at city hall and nothing happened",
  "how much money does {W} make",
  "is {W} still the mayor",
  "ask {W} about the trash bill",
  "{W} said the pool is closed",
  "my neighbor {W} has too many dogs",
  "what did Mr. {W} say at the meeting",
];
/** Whole sentences, as people wrote them to city halls and to us. Every word of them is only a word. */
const whole = `who do i call about a dead deer
what day is trash pickup
when do leaves get picked up
is the pool open on sunday
where do i vote
how do i register to vote
can i burn brush in my yard
my street light is out
there is a pothole in front of my house
how late can my neighbors play music
how do i get a birth certificate
where can i pay my water bill
what are the library hours
is there a farmers market
do i need a license for my dog
can i have chickens
how much is a parking ticket
why is my water brown
why did my property tax go up
who owns the empty lot next door
when is the next election
how do i fight a parking ticket
where can i recycle old paint
is there free parking downtown
when does school start
is school closed today because of the snow
my kids need a summer camp
how do i apply for food stamps
where is the nearest hospital
what time does the park close
can i fly a drone in the park
who plows my road
is there a curfew for teens
how do i get a building permit
can i build a fence without a permit
how much does a permit cost
who runs the buses
is there a bus on christmas day
where can i get a flu shot
how do i report a scam
my landlord wont fix the heat
i lost my job what help is there
how do i get a copy of a police report
is it legal to park on the grass
what is the speed limit on a residential street
who do i call for a downed power line
when will the power be back on
is the bridge open yet
why are they digging up the road
what are they building on the corner
how do i speak at a council meeting
who is my representative
who is my state senator
how did my congressman vote
is the beach open for swimming
are dogs allowed on the beach
where can i camp
how do i rent a pavilion for a party
can i drink in the park
do i have to shovel my sidewalk
who is responsible for the tree on the curb
is there an ice rink
can someone help us with a flooded basement
nobody will tell us when the road reopens
do they let us bring our own food
is it ok to put out my trash the night before
how do i get rid of an old couch
is there a place to drop off batteries
who won the super bowl
what is the capital of france
tell me a joke
how do i boil an egg
what is the meaning of life
hello
thank you
what can you do
is this a government website
are you a real person
what is a mill levy
what does assessed value mean
how does a bond measure work
why do cities borrow money
how much do teachers make
is crime going up
are schools getting better
how do i lower my property tax
what is a homestead exemption
when are taxes due
how much is the sales tax
is there a tax on soda
who sets the budget
where does the money go
how much does the mayor make
is the water safe to drink
are there lead pipes
what do people earn here
how much is rent
is rent going up
are people moving here or leaving
how many cops are there
is it safe to walk at night
how long until the ambulance comes
i need help with my electric bill
do i need id to vote
oh no my trash wasnt picked up
hi can you help me
me and my husband want to get married at city hall
is this in or out of the city limits
al fresco dining rules
co op housing rules
can i sell food from my house
do you have a list of all the parks
what movies are playing
how do i get a passport
where do i return a ballot
what if i miss the deadline
does mass have to be online now
can i wash my car in the street
my mom is ill who can visit her
the penn station bathroom is dirty
del taco opening date
is there a union for bus drivers
what is the cheapest place to live
which state has the lowest taxes
what is the safest big city
is it going to rain tomorrow
donde pago la multa
cuando recogen la basura
necesito ayuda con la renta
a que hora abre la biblioteca
como saco un permiso
hay clases de ingles gratis`.split("\n");

const words = [
  // "Reno hours" and "auburn pickup schedule" are about the city, and evidence.ts says so. "In ca" is California.
  ...[...new Set([...everyday, ...almost])]
    .filter((w) => !cities.has(w) && !/^[a-z]{2}$/.test(w))
    .map((w) => [w, things]),
  ...[...people].map((w) => [w, persons]),
].filter((_, i) => i % parts === part - 1);
const wrong = [];
let asked = 0;
async function check(q, w) {
  asked++;
  const { places, missing } = await locate(env.DB_us, q);
  // "Which state has the lowest taxes" is about the country, and that is right.
  if (places.length && places[0].id !== "us") wrong.push({ w, q, got: places[0].id, missing });
}
if (part === 1) for (const q of whole) await check(q, "");
for (const [i, [w, frames]] of words.entries()) {
  const each = Number(process.env.FRAMES ?? frames.length);
  for (let k = 0; k < Math.min(each, frames.length); k++) {
    const frame = frames[(i * 7 + k) % frames.length];
    // "In Boulder" and "from Sandy" are about the city, and evidence.ts lists the forty names like that.
    if ((inside.has(w) || w === "jersey") && /\b(?:in|from|of) \{w\}/.test(frame)) continue;
    await check(frame.replace("{w}", w).replace("{W}", w[0].toUpperCase() + w.slice(1)), w);
  }
}
const by = Map.groupBy(wrong, (x) => x.w);
for (const [w, all] of [...by]
  .sort((a, b) => b[1].length - a[1].length)
  .slice(0, Number(process.env.SHOW ?? 40)))
  console.log(
    `✖ ${all.length} × ${w || "(a whole sentence)"} → ${[...new Set(all.map((x) => x.got))].slice(0, 3).join(", ")}  “${all[0].q}”${
      w
        ? ""
        : ` “${all
            .slice(1, 6)
            .map((x) => x.q)
            .join("” “")}”`
    }`,
  );
console.log(
  `${asked} sentences without a place, from ${words.length} words. ${wrong.length} got one, from ${by.size} words.`,
);
assert.equal(wrong.length, 0);
