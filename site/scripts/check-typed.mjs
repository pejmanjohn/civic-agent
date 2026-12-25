/* What the box does with words before it sends any: which questions it offers, and that no street ever leaves the page. And
   what the line to paste promises.
   npm run check:typed. Needs nothing built. */
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { holds, HOLDS } from '../src/country/holds.ts';
import { oneBox } from '../src/country/onebox.ts';
import { streetAddress, withoutStreet } from '../src/country/typed.ts';
import { ADDS, ANY, KEEP, LOOKS } from '../src/country/words.ts';

const bad = [], first = (typed) => holds(typed)[0]?.subject ?? '';
/* The first subject offered. '' is nothing, because we have nothing on it. */
for (const [typed, want] of Object.entries({ cri: 'crime', crime: 'crime', tax: 'property-tax-over-time', 'why did my property taxes go up again': 'property-tax-over-time', 'why is my rent so high': 'rent', 'how much we spend on cops': 'police', sch: 'students-over-time', 'are they closing any elementary schools': 'students-over-time', 'is dayton safe': 'crime', jobs: 'unemployment', 'where is all the money going': 'biggest', 'why are the roads so bad': 'roads', 'is the water safe to drink': 'water', 'trash day': '', 'when does the pool open': '', 'my homeowners insurance': '', 'is my town': '', auburn: '' })) if (first(typed) !== want) bad.push(`"${typed}" offers "${first(typed)}", not "${want}"`);
/* An address by itself, or with a question about who decides there, opens its own page. */
for (const typed of ['129 N 2nd St, Yakima WA', 'who represents 129 N 2nd St, Yakima WA?', 'my address is 200 Elm Street, Toledo, OH', /* the start of one */ '129 N 2nd', '4512 Maple', '88 School St', '12 Home Ave', '40 Schools Road, Toledo', '911 Calls Lane', /* and never a question with a street still in it */ '88 Oak Lane, Dayton OH, or 12 Elm St, Dayton OH']) if (!('address' in withoutStreet(typed))) bad.push(`"${typed}" does not go to the page of an address`);
for (const [typed, want] of Object.entries({ 'who fixes the road at 129 N 2nd St, Yakima WA': 'who fixes the road in Yakima WA', 'when is trash day at 4512 Maple Avenue Apt 3, Dayton, OH 45417': 'when is trash day in Dayton, OH 45417', 'is there lead in the water near 88 Oak Lane': 'is there lead in the water', 'why is rent high at 88 Oak Lane, Apt 4, Dayton OH': 'why is rent high', 'is it safe at 88 Oak Lane, 12 Elm St, Dayton OH': 'is it safe', '911 calls in Toledo': '911 calls in Toledo', 'why do schools only go 4 days a week': 'why do schools only go 4 days a week', '45417 why did my property taxes go up': '45417 why did my property taxes go up', 'crime in 2024 and 2025': 'crime in 2024 and 2025', 'pueblo school district 60 reading': 'pueblo school district 60 reading', 'why are there 40 kids in a class': 'why are there 40 kids in a class', 'how much was spent in 2024 on roads in Bend': 'how much was spent in 2024 on roads in Bend' })) { const got = withoutStreet(typed); if (got.words !== want) bad.push(`"${typed}" becomes "${got.words ?? got.address}", not "${want}"`); }
/* Whatever the box would send as a question has no street in it. */
for (const a of ['88 School St', '12 Home Ave', '1950 School Street', '4512 5th', '129 42nd', '12 Kids Court', '2024 Cops Way', '129 N 2nd St', '4512 Maple Avenue', '88 Oak Lane', 'W1234 County Road B', '200 The Embarcadero, San Francisco, CA', '12-34 Elm Ct, Fair Lawn, NJ']) for (const q of ['who fixes the road at', 'crime near', 'how much tax do i pay for', 'crime in', 'is it safe since', '']) for (const tail of ['', ', Yakima WA', ' apt 3, Yakima, WA 98901', ` and ${a}, Yakima WA`]) { const got = withoutStreet(`${q} ${a}${tail}`); if (got.words !== undefined && (streetAddress(got.words) || /\b(?:129|4512|88|1234|200|12-34|12|1950|2024)\b/.test(got.words))) bad.push(`"${q} ${a}${tail}" would be sent as "${got.words}"`); }
/* Only a look may promise that it runs nothing. */
if (oneBox({ line: 'Help me add a budget' }).includes('runs nothing') || !oneBox().includes('runs nothing')) bad.push('The promise stands under the wrong line');
if (/minute|hour/.test(ADDS)) bad.push('The sentence under a line that adds something names a time, and the heading over it can name another');
/* The box says that a look runs nothing and posts nothing. The page it sends an agent to has to say the same, or the box
   may not go out. */
const start = ['../../docs/start.md', '../public/start.md'].map((f) => join(import.meta.dirname, f)).find(existsSync), says = start ? readFileSync(start, 'utf8') : '';
if (!/^Show me what my town is missing on civic\.sh\. Just look, and post nothing\./.test(ANY) || !/runs nothing on your computer and posts nothing/.test(LOOKS)) bad.push('The line to paste or its promise has changed. Read docs/start.md again, and then this check');
for (const [must, why] of [[/Show me what my town is missing/, 'does not know the line that people paste'], [/What it runs: nothing/, 'does not say that a look runs nothing'], [/What is posted: nothing/, 'does not say that a look posts nothing'], [/Run nothing (?:of ours )?before they say yes/, 'does not tell the agent to wait for a yes']]) if (!must.test(says)) bad.push(`${start ? 'start.md' : 'There is no start.md, so it'} ${why}`);
/* It can offer to send us an address. That is no look any more, so it needs a yes of its own. */
if (/civic\.sh\/send"? -H|curl[^\n]*civic\.sh\/send/.test(says) && !/After their yes/.test(says)) bad.push('start.md sends us an address without asking first');
/* The other line has a page of its own, because its one yes counts for every record that follows. */
const page = /civic\.sh\/([a-z-]+)$/.exec(KEEP)?.[1], file = join(import.meta.dirname, `../../docs/${page}.md`), goes = existsSync(file) ? readFileSync(file, 'utf8') : '';
if (!goes) bad.push(`"Whatever is needed most" sends an agent to /${page}, and there is no docs/${page}.md`);
else for (const [must, why] of [[/You see the first record before it goes out/, 'that people see the first record'], [/each next one is posted without asking you again/, 'that one yes counts for all that follow'], [/your GitHub user name/, 'whose name is on it']]) if (!must.test(goes)) bad.push(`The box and docs/${page}.md disagree on ${why}`);
if (new Set(HOLDS.map((h) => h.id)).size !== HOLDS.length) bad.push('A subject is on the list twice');
/* Every subject has to be something we answer, for towns of every size. Without the packages in mcp/ this is left out. */
const { at, ready } = await import('./answers.mjs');
if (ready) {
  const towns = ['oh/columbus', 'ca/fresno', 'ga/macon-bibb', 'tx/amarillo', 'pa/scranton', 'wa/yakima', 'mt/billings', 'ny/utica', 'or/bend', 'nc/hickory', 'fl/lakeland', 'me/bangor'];
  for (const h of HOLDS) { const got = (await Promise.all(towns.map((t) => at(`/${t}/ask/${h.id}`).catch(() => undefined)))).filter((a) => a?.kind === 'answer').length; if (got < 8) bad.push(`${h.id}: only ${got} of ${towns.length} towns have an answer, so the box may not offer it`); }
}
for (const b of bad) console.error(b);
console.log(bad.length ? `${bad.length} wrong` : `The box offers what it should, sends no street, and all ${HOLDS.length} subjects are answered${ready ? '' : ' (not opened: npm ci in mcp/ first)'}`);
process.exit(bad.length ? 1 : 0);
