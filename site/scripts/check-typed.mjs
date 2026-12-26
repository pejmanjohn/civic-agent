/* What the box does with words before it sends any: which questions it offers, and that no street ever leaves the page. That
   no link in an answer holds a word somebody typed. And what the line to paste promises.
   npm run check:typed. Needs nothing built. */
import { existsSync, globSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { answerHtml, nextHtml } from '../src/country/answer.ts';
import { holds, HOLDS } from '../src/country/holds.ts';
import { oneBox } from '../src/country/onebox.ts';
import { besideStreet, homeIn, isName, justAddress, streetAddress, withoutStreet } from '../src/country/typed.ts';
import { ADDS, ANY, KEEP, LOOKS } from '../src/country/words.ts';

const bad = [], first = (typed) => holds(typed)[0]?.subject ?? '';
/* The first subject offered. '' is nothing, because we have nothing on it. */
for (const [typed, want] of Object.entries({ cri: 'crime', crime: 'crime', tax: 'property-tax-why', 'why did my property taxes go up again': 'property-tax-why', 'why is my rent so high': 'rent', 'how much we spend on cops': 'police', sch: 'students-over-time', 'are they closing any elementary schools': 'students-over-time', 'is dayton safe': 'crime', jobs: 'unemployment', 'where is all the money going': 'biggest', 'why are the roads so bad': 'roads', 'is the water safe to drink': 'water', 'trash day': '', 'when does the pool open': '', 'my homeowners insurance': '', 'is my town': '', auburn: '' })) if (first(typed) !== want) bad.push(`"${typed}" offers "${first(typed)}", not "${want}"`);
/* An address by itself, or with a question about who decides there, opens its own page. */
for (const typed of ['129 N 2nd St, Yakima WA', /* a street can be called like a public thing */ '60614 Library', '60614 Library Lane', '60614 Water Tower', '10425 Maple', 'who represents 129 N 2nd St, Yakima WA?', 'my address is 200 Elm Street, Toledo, OH', /* the start of one */ '129 N 2nd', '4512 Maple', '88 School St', '12 Home Ave', '40 Schools Road, Toledo', '911 Calls Lane', /* and never a question with a street still in it */ '88 Oak Lane, Dayton OH, or 12 Elm St, Dayton OH']) if (!('address' in withoutStreet(typed))) bad.push(`"${typed}" does not go to the page of an address`);
for (const [typed, want] of Object.entries({ '60614 library late fees': '60614 library late fees', '2027 property tax rate nassau county': '2027 property tax rate nassau county', 'my neighbor in her 80s isnt eating in scranton': 'my neighbor in her 80s isnt eating in scranton', '455 N Main St Apt 3 Wichita KS is there parking nearby': 'Wichita KS is there parking nearby', 'who fixes the road at 129 N 2nd St, Yakima WA': 'who fixes the road in Yakima WA', 'when is trash day at 4512 Maple Avenue Apt 3, Dayton, OH 45417': 'when is trash day in Dayton, OH 45417', 'is there lead in the water near 88 Oak Lane': 'is there lead in the water', 'why is rent high at 88 Oak Lane, Apt 4, Dayton OH': 'why is rent high', 'is it safe at 88 Oak Lane, 12 Elm St, Dayton OH': 'is it safe', '911 calls in Toledo': '911 calls in Toledo', 'why do schools only go 4 days a week': 'why do schools only go 4 days a week', '45417 why did my property taxes go up': '45417 why did my property taxes go up', 'crime in 2024 and 2025': 'crime in 2024 and 2025', 'pueblo school district 60 reading': 'pueblo school district 60 reading', 'why are there 40 kids in a class': 'why are there 40 kids in a class', 'how much was spent in 2024 on roads in Bend': 'how much was spent in 2024 on roads in Bend' })) { const got = withoutStreet(typed); if (got.words !== want) bad.push(`"${typed}" becomes "${got.words ?? got.address}", not "${want}"`); }
/* Whatever the box would send as a question has no street in it. */
for (const a of ['88 School St', '12 Home Ave', '1950 School Street', '4512 5th', '129 42nd', '12 Kids Court', '2024 Cops Way', '129 N 2nd St', '4512 Maple Avenue', '88 Oak Lane', 'W1234 County Road B', '200 The Embarcadero, San Francisco, CA', '12-34 Elm Ct, Fair Lawn, NJ']) for (const q of ['who fixes the road at', 'crime near', 'how much tax do i pay for', 'crime in', 'is it safe since', '']) for (const tail of ['', ', Yakima WA', ' apt 3, Yakima, WA 98901', ` and ${a}, Yakima WA`]) { const got = withoutStreet(`${q} ${a}${tail}`); if (got.words !== undefined && (streetAddress(got.words) || /\b(?:129|4512|88|1234|200|12-34|12|1950|2024)\b/.test(got.words))) bad.push(`"${q} ${a}${tail}" would be sent as "${got.words}"`); }
/* A name after the number can be a street without its kind. Then the number never goes out, whatever is asked after it. */
for (const a of ['10425 Maple crime rate', '10425 Maplewood permits', '10425 Oak trash pickup', '2027 Oak tax rate', '2027 Birch property taxes', '60614 Water Tower crime', '10425 Library Oaks hours', '2027 Park permits', '2010 Park crime rate', '1950 School permits', '10425 Park permits', '10425 School crime', '60614 Water taxes', '2027 Property Ln tax', '10425 Trash Can Alley permits']) { const got = withoutStreet(a), out = 'words' in got ? got.words : ''; if (/\d{4,}/.test(out)) bad.push(`"${a}": the number of a home is sent: ${out}`); }
/* A page hands an address on only when nothing else was typed. Whatever stands with it is listened to first. */
for (const a of ['129 N 2nd St, Yakima WA', '4512 Maple', '200 The Embarcadero, San Francisco, CA', '12 Oak St, Bangor ME', 'who represents 129 N 2nd St, Yakima WA?', 'my address is 200 Elm Street, Toledo, OH']) if (!justAddress(a)) bad.push(`"${a}" is an address, and the box doesn't take it for one`);
const cries = readFileSync(join(import.meta.dirname, '../../mcp/test/alarm.tsv'), 'utf8').split('\n').filter((l) => l && !l.startsWith('harmless')).map((l) => l.split('\t')[1]);
for (const q of [...cries, 'help me', 'PLEASE HELP ME', 'he has a gun', 'call 911', 'shots fired', 'me quiere matar', 'come quick']) for (const typed of [`12 Oak St, ${q}`, `12 Oak St, Columbus OH ${q}`, `${q} 12 Oak St, Columbus OH`, `12 Oak St ${q} Columbus OH`]) if (justAddress(typed)) bad.push(`"${typed}" would go to the page for addresses before anybody has listened`);
/* The screen shows an address with whatever stands in it, from the number on. What is listened to has no number of a house in it. */
for (const [typed, want] of Object.entries({ '9 he found us Willow Ct, Bangor, ME 04401': '9 he found us Willow Ct, Bangor, ME 04401', 'who decides at 84 Cedar Rd, child choking Toledo, OH 43604?': '84 Cedar Rd, child choking Toledo, OH 43604', '12  Oak\u00a0St,  Toledo': '12 Oak St, Toledo', 'PO Box 12, Marfa TX': 'PO Box 12, Marfa TX', 'top 10 cities by police spending': undefined, 'I am 80 and live alone, who can help with snow': undefined, '2027 property tax rate nassau county': undefined, '98101': undefined })) {
  if (homeIn(typed) !== want) bad.push(`The screen for "${typed}" shows ${JSON.stringify(homeIn(typed))}`);
  if (want && /\b(?:9|84|12)\b/.test(besideStreet(typed))) bad.push(`The number of a house is still in what is listened to: ${besideStreet(typed)}`);
}
/* "Canóvanas" doesn't begin with "can", and "Doña Ana County" not with "do". */
for (const name of ['Canóvanas, PR', 'Doña Ana County, NM', 'Boise']) if (!isName(name)) bad.push(`${name} is no name`);
for (const asks of ['can i park here', 'do they plow', 'is it safe?']) if (isName(asks)) bad.push(`"${asks}" is taken for a name`);
/* One counter for the page. Only screen.ts opens another page, because a new turn has to be able to stop one that is on its way. A story
   is a page without a box. */
for (const file of globSync('src/scripts/**/*.ts', { cwd: join(import.meta.dirname, '..') })) if (!/(?:screen|story)\.ts$/.test(file) && /\blocation\.(?:href\s*=(?!=)|assign\(|replace\()/.test(readFileSync(join(import.meta.dirname, '..', file), 'utf8'))) bad.push(`${file} opens a page past screen.ts. Call leave()`);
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
const { at, to, ready } = await import('./answers.mjs');
if (ready) {
  const towns = ['oh/columbus', 'ca/fresno', 'ga/macon-bibb', 'tx/amarillo', 'pa/scranton', 'wa/yakima', 'mt/billings', 'ny/utica', 'or/bend', 'nc/hickory', 'fl/lakeland', 'me/bangor'];
  for (const h of HOLDS) { const got = (await Promise.all(towns.map((t) => at(`/${t}/ask/${h.id}`).catch(() => undefined)))).filter((a) => a?.kind === 'answer').length; if (got < 8) bad.push(`${h.id}: only ${got} of ${towns.length} towns have an answer, so the box may not offer it`); }
}
/* We never pass on what somebody typed. So no link in an answer, and no address the server sends, may hold a word of theirs.
   Each question here has words that are not ours: "hot tub", where our name for it is "permits, zoning and inspections". */
const links = (a) => [...`${answerHtml(a)}${answerHtml(a, { whole: true })}${nextHtml(a)}`.matchAll(/\s(?:href|src|action|value|data-[\w-]+)="([^"]*)"/g), ...JSON.stringify(a).matchAll(/"(?:url|site|find|link|picture|page|id)":"([^"]*)"/g)].map((m) => { try { return decodeURIComponent(m[1].replace(/\+/g, ' ')); } catch { return m[1]; } });
const passedOn = (a, theirs) => links(a).filter((l) => theirs.some((w) => l.toLowerCase().includes(w)));
if (ready) {
  const asked = [['do i need a permit for a hot tub in bend oregon', 'or/bend', ['hot', 'tub']], ['can i keep chickens in my backyard in hickory nc', 'nc/hickory', ['chicken', 'backyard']], ['did they pass the camping ban in boise idaho', 'id/boise', ['camping']], ['is the mystery novel corner of the library open late in omaha', 'ne/omaha', ['mystery', 'novel']],
    ['is lincoln elementary in mesa az a good school', 'az/mesa', ['lincoln']], ['is my daughters school closing in mesa az', 'az/mesa', ['daughter']], ['when do they empty my green bin in tampa fl', 'fl/tampa', ['green', 'empty', 'bin']], ['my husband lost his job can we get medicaid in ohio', 'oh', ['husband', 'lost']], ['cuando es el dia de basura en toledo ohio', 'oh/toledo', ['basura']],
    ['did my neighbor pay the water bill in springfield', undefined, ['neighbor']], ['is there rent control in pueblo co for my mother', 'co/pueblo', ['mother']], ['is crime going up near the old mill in toledo ohio', 'oh/toledo', ['mill']]];
  let searches = 0;
  for (const [q, place, theirs] of asked) for (const box of ['tap', 'careful']) for (const body of [{ q }, { q, typing: true }, ...(place ? [{ q, place }] : [])]) {
    const a = await to(JSON.stringify(body), box), out = passedOn(a, theirs);
    if (out.length) bad.push(`"${q}": their own words are in a link: ${out[0]}`);
    if (links(a).some((l) => l.startsWith('https://duckduckgo.com/')) && !/with DuckDuckGo<\/a>/.test(answerHtml(a))) bad.push(`"${q}": a search doesn't say where it goes`);
    searches += links(a).some((l) => l.startsWith('https://duckduckgo.com/'));
    /* The check itself: the same answer with their words let into the search has to be caught. */
    if (a.missing?.who && !a.lang && !passedOn({ ...a, missing: { ...a.missing, find: q } }, theirs).some((l) => l.startsWith('https://duckduckgo.com/'))) bad.push(`"${q}": the check for their words in a link sees nothing`);
  }
  /* On its own page the drawing says the numbers, so a line that only says them again is left out. */
  const crime = await at('/oh/toledo/ask/crime');
  if (!crime.line || !crime.draw || answerHtml(crime, { whole: true }).includes('class="ans-line"') || !answerHtml(crime).includes('class="ans-line"')) bad.push('The numbers of the drawing stand beside it a second time, or are gone where there is no drawing');
  if (searches < 8) bad.push(`Only ${searches} of these answers have a search, so the check for their words says little`);
}
for (const b of bad) console.error(b);
console.log(bad.length ? `${bad.length} wrong` : `The box offers what it should, sends no street, puts no typed word in a link, and all ${HOLDS.length} subjects are answered${ready ? '' : ' (not opened: npm ci in mcp/ first)'}`);
process.exit(bad.length ? 1 : 0);
