/* What people come to do, in a real Chrome: find a town and copy the words for it, move between states, ask, come back, find where
   a number came from, and say that one is wrong. Nothing typed gets a number straight (mcp/src/tap.ts), so a question is Enter and one tap.
   The map has check:map, and the numbers to call have check:box. Needs a build, or BASE=<a running site>.   npm run check:paths */
import { EVERYWHERE, go, PHONE, site, WIDE } from './walk.mjs';

const AT = 'location.pathname', LIST = `[...document.querySelectorAll('#your-place-list li, #find-list li')].map((l) => l.innerText).join(' | ').replace(/\\s+/g, ' ')`, SHEET = `document.querySelector('#sheet').innerText.replace(/\\s+/g, ' ')`;
/** The box opens when the script of the page has run. Before that the page is always as it opens. */
const FRESH = `document.querySelector('#your-place').readOnly ? '' : ${AT} + ' ' + document.querySelectorAll('.starts [data-blank]').length + ' ' + (document.querySelector('#first').getBoundingClientRect().height > 9)`, OPENS = (s) => s === '/ 3 true';
const text = (css) => `document.querySelector(${JSON.stringify(css)}).textContent`, has = (...words) => (s) => words.every((w) => s.includes(w));

const town = async ({ tab, open, type, until }) => {
  await open('/'); await type('marfa'); await until('the page of Marfa', AT, (s) => s === '/tx/marfa');
  await until('a button to send its number', `document.querySelector('[data-share]').dataset.share`, has('/tx/marfa'));
  await until('the line for what is missing', text('#line-first'), has('Help build civic.sh for Marfa, Texas. Start here:'));
  await until('the script of the page', `[...document.querySelectorAll('.mast .hint span')].map((e) => e.textContent).join()`, has('Marfa'));
  await open('/send?link=marfa.gov/budget'); await until('the retired form leads to the guide', text('#prompt'), has('Help build civic.sh. Start here: https://civic.sh/start'));
};
const search = async ({ open, type, until }) => {
  await open('/');
  for (const [typed, ...found] of [['tax', 'Why is property tax going up?'], ['eugene oregon', 'Eugene, OR'], ['spokane police', 'spend on police'], ['houston texas', 'Houston Independent School District'], ['99201', 'Spokane']]) { await type(typed, { enter: false }); await until(`"${typed}" in the list`, LIST, has(...found)); }
  await type('129 N 2nd St, Yakima', { enter: false }); await until('what happens to an address', LIST, has('who decides at this address')); await until('no street sent', `performance.getEntriesByType('resource').filter((r) => /2nd|129/.test(r.name)).length`, (n) => n === 0);
  await open('/wa/spokane'); await type('boise, id', { enter: false }); await until('a city in another state', LIST, has('Boise'));
};
const state = async ({ tab, open, type, until }) => {
  await open('/oh'); await type('toledo', { box: '#your-place' }); await until('the page of Toledo', AT, (s) => s === '/oh/toledo');
  await tab.run(`document.querySelector('.trail a[href="/oh"]').click()`); await until('the way back up', `${AT} + ' ' + ${text('[data-name]')}`, has('/oh Ohio'));
};
const number = async ({ tab, open, until }) => {
  await open('/wa/spokane'); await until('a way to say that it is wrong', `decodeURIComponent([...document.querySelectorAll('a')].find((a) => /correction/i.test(a.textContent)).href)`, has('wa/spokane'));
  await tab.run(`document.querySelector('main a[href="/wa/spokane/ask/spending"]').click()`); await until('the answer behind a number', `${AT} + ' ' + ${text('.ans-q')}`, has('/wa/spokane/ask/spending', 'Spokane'));
  await until('the official page it is from', `[...document.querySelectorAll('main .ans a[href^="https://"]')].map((a) => a.href).join(' ')`, (s) => /^https:\/\/[^ ]+\.gov\//.test(s));
};
const HEAR = 'navigator.clipboard.writeText = async (t) => { window.heard = t; }', SHOWN = `[...document.querySelectorAll('.onebox pre')].filter((p) => p.getClientRects().length).length + ' ' + window.heard`;
const help = async ({ tab, open, type, until }) => {
  const take = (what, ...words) => tab.run(`window.heard = ''; document.querySelector('.ob-near').click()`).then(() => until(what, SHOWN, has('1 ', ...words)));
  await open('/'); await tab.run(HEAR); await take('the line for my town', 'Help build civic.sh. Start here: https://civic.sh/start');
  await tab.run(`document.querySelector('.ob-tabs [value=most]').click()`); await take('the other line', 'Take whatever is needed most, and keep going until I stop you. Start here: https://civic.sh/keep-going');
  await open('/build'); await tab.run(HEAR); await type('marfa', { enter: false, box: '#your-place' }); await until('Marfa in the list', LIST, has('Marfa')); await tab.run(`document.querySelector('#your-place').dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }))`); await until('Marfa in the line', text('.onebox pre'), has('Marfa, TX')); await take('the line for Marfa', 'Help build civic.sh for Marfa, TX. Start here:');
  await open('/ne/monowi'); await tab.run(HEAR); await take('the line for Monowi', 'Help build civic.sh for Monowi, Nebraska. Start here:');
  await open('/wa/seattle#no-budget'); await tab.run(HEAR);
  await until('the budget already picked', text('.mi-q'), has('What does the city plan to spend this year?'));
  await take('just the budget', 'Help build civic.sh. Add the budget for Seattle, Washington. Start here: https://civic.sh/start');
  await tab.run(`document.querySelector('#no-teacher-pay input').click()`);
  await take('the district’s record', 'Help build civic.sh. Add teacher pay for Seattle Public Schools, Washington. Start here: https://civic.sh/start');
  await tab.run(`document.querySelector('.mi-chips input').click()`);
  await take('everything again', 'Help build civic.sh for Seattle, Washington. Start here: https://civic.sh/start');
};
const blank = async ({ tab, open, type, back, until }) => {
  await open('/'); await until('the page as it opens', FRESH, OPENS);
  await tab.run(`document.querySelector('.starts [data-blank=crime]').click()`); await until('only the town to ask', `document.querySelector('#first').innerText + ' ' + document.querySelector('#sheet').getClientRects().length + document.activeElement.id`, has('Which town?', ' 0your-place'));
  await type('toledo oh'); await until('the answer', `${AT} + ' ' + ${SHEET}`, has('/oh/toledo/ask/crime Is violent crime going up or down in Toledo'));
  await back(); await until('the way back to the question', AT, (s) => s === '/'); await back(); await until('the page as it opened', FRESH, OPENS);
};
const ask = async ({ tab, open, type, tap, back, until, note }) => {
  await open('/'); await type('is crime going up in toledo ohio'); await until('questions to tap, and no number', SHEET, (s) => has('About Toledo we have:', 'Is violent crime going up or down in Toledo?')(s) && !/\d%/.test(s));
  await tap('Is violent crime going up'); await until('the answer, one tap on', `${AT} + ' ' + ${SHEET}`, has('/oh/toledo/ask/crime ', 'Police counted')); await until('the line to paste', text('#prompt'), has('Help build civic.sh for Toledo, Ohio. Start here:'));
  if ((await tab.run(EVERYWHERE)).includes('going up in toledo ohio')) note('what they typed is still on the page');
  await tab.run(`document.querySelector('#nexts a').click()`); await until('a second answer', AT, (s) => /^\/oh\/toledo\/ask\/(?!crime$)/.test(s)); await back(); await until('the first one again', AT, (s) => s === '/oh/toledo/ask/crime');
};
/** The box on the page of a place never leaves that place. The list shows what Enter would, and Back goes one step at a time. */
const HERE = `location.pathname + location.hash + ' ' + (document.querySelector('.help-now')?.innerText ?? '').replace(/\\s+/g, ' ')`;
const stay = async ({ tab, open, type, key, tap, back, until, note }) => {
  await open('/wa/mercer-island');
  const roster = await tab.run("!!document.querySelector('a[href*=\"mercer-island/officials\"]')");
  await type('who is on the council', { enter: false }); await until('its own council first', LIST, (s) => s.startsWith(roster ? 'Who is on Mercer Island’s council?' : 'People in office in Mercer Island'));
  await key('Enter'); await until('the council answer', `${AT} + ' ' + (document.querySelector('main')?.innerText ?? '').replace(/\\s+/g, ' ')`, has('/wa/mercer-island/ask/council ', roster ? 'David Rosenbaum' : 'We don’t have it')); await back(); await until('the way back', HERE, (s) => s.trim() === '/wa/mercer-island');
  await type('police'); const reply = has('/wa/mercer-island#asked ', 'About Mercer Island we have:', 'spend on police?'); await until('the questions, under the box', HERE, reply); await tap('spend on police'); await until('the answer', AT, (s) => s === '/wa/mercer-island/ask/police');
  await back(); await until('the questions again', HERE, reply); await back(); await until('the page without them', HERE, (s) => s.trim() === '/wa/mercer-island');
  for (const [page, typed, at] of [['/wa/mercer-island', 'why is my tax going up', '/wa/mercer-island/ask/property-tax-why'], ['/il/cook-county', 'council', '/il/cook-county'], ['/wa/schools/seattle', 'when is the next election', '/wa/schools/seattle/ask/results'], ['/oh', 'is crime going up', '/oh/ask/crime'], ['/oh/toledo', 'marfa', '/tx/marfa']]) { await open(page); await type(typed, { box: '#find' }); await until(`${at} for "${typed}" on ${page}`, HERE, (s) => new RegExp(`^${at}(?:#asked)? `).test(s)); }
  await open('/oh/toledo'); await type('potholes on my street', { box: '#find' }); await until('a reply about Toledo', HERE, (s) => /^\/oh\/toledo(?:#asked|\/ask\/)/.test(s)); if ((await tab.run(EVERYWHERE)).includes('potholes on my street')) note('what they typed is still on the page');
};
const missing = async ({ tab, open, type, tap, until, note }) => {
  await open('/ca/fresno/ask/homeless'); await until('that we don’t have it', `document.querySelector('.ans-big').innerText.replace(/\\s+/g, ' ') + ' ' + document.querySelector('.ans-add h3').innerText`, has('We don’t have it yet. Help us get the answer.'));
  await open('/'); await type('do i need a permit for a hot tub in bend oregon'); await until('what is missing, by its name', SHEET, has('We don’t have this yet:', 'Permits, zoning and inspections in Bend'));
  await tap('Permits, zoning'); await until('a search that says where it goes', `document.querySelector('#sheet a[href*=duckduckgo]').innerText`, has('for permits, zoning and inspections, with DuckDuckGo'));
  if (/hot(\s|\+)*tub/.test(await tab.run(EVERYWHERE))) note('what they typed is still on the page');
};
const where = async ({ tab, open, type, tap, until, note }) => {
  await open('/'); await type('when is trash day'); await until('the question where', `document.querySelector('.opening').classList.contains('which') + ' ' + document.activeElement.id + ' ' + ${SHEET}`, has('true your-place', 'Where?'));
  await tab.run('document.activeElement.blur()'); await type('toledo oh'); await until('their question, for Toledo', SHEET, has('About Toledo we have:', 'Trash and recycling in Toledo'));
  if ((await tab.run(EVERYWHERE)).includes('when is trash day')) note('what they typed is still on the page');
  await tap('Trash and recycling'); await until('its page', AT, (s) => s === '/oh/toledo/ask/trash');
};
/** The browser hands the last reply to whatever opens the same address. Only Back and a reload may show it again. */
const home = async ({ tab, open, type, until }) => {
  const asked = async () => { await type('is the water safe in bend oregon'); await until('a reply', SHEET, has('About Bend we have:')); };
  await open('/'); await asked(); await tab.run(`window.old = true; document.querySelector('.name').click()`); await until('the page as it opens, after a click on the name of the site', `window.old ? '' : ${FRESH}`, OPENS);
  await asked(); await open('/'); await until('the page as it opens, from its address', FRESH, OPENS);
  await asked(); await tab.run('window.old = true; location.reload()'); await until('the reply again, after a reload', `window.old ? '' : ${SHEET}`, has('About Bend we have:'));
};
const quiet = async ({ open, type, until }) => {
  await open('/wa/spokane'); await type('zzzzqq', { enter: false }); await until('that nothing matches', LIST, has('No match'));
  await open('/'); await type('eugene budget', { enter: false }); await until('Eugene in the list', LIST, has('Eugene')); await type('eugene budget'); await until('its line for Eugene', `${AT} + ' ' + ${text('#line-first')}`, has('/or/eugene ', 'Help build civic.sh for Eugene, Oregon. Start here: https://civic.sh/start'));
};
const on = await site(), both = (name, take) => [[`${name}, phone`, PHONE, take], [`${name}, computer`, WIDE, take]];
await go([...both('a town', town), ['the list under the box', WIDE, search], ['a state and back', PHONE, state], ['a number', PHONE, number], ['helping', WIDE, help], ...both('one of our questions', blank), ...both('a question of their own', ask), ...both('the box on the page of a place', stay), ...both('what we don’t have', missing), ...both('a question without its place', where), ...both('the name of the site', home)], on);
if (!process.env.BASE) await go([['a site where nothing answers', WIDE, quiet]], await site({ SILENT: '1' }));
