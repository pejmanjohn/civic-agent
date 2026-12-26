/* Walks the paths people take, in a real Chrome: find a town and copy the words for it, open a missing record and send a link, move between
   states, use the keyboard, find where a number came from, report one, and ask. Needs a build, or BASE=<a running site>.
   SILENT=1 walks a site where nothing answers questions, so the box only finds places.   npm run check:paths */
import { EVERYWHERE, go, PHONE, site, wait, WIDE } from './walk.mjs';

const on = await site(), { base } = on;
/* With something that answers questions, the box offers questions. Without, it only finds places. */
const asks = await fetch(`${base}/answer`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: '{"q":"is crime going up in toledo ohio"}' }).then((r) => r.ok, () => false);
const PATH = 'location.pathname', text = (q) => `document.querySelector(${JSON.stringify(q)})?.innerText.replace(/\\s+/g, ' ').trim()`, words = (q) => `document.querySelector(${JSON.stringify(q)})?.textContent`, LIST = `[...document.querySelectorAll('.list:not([hidden]) li')].map((l) => l.innerText.replace(/\\s+/g, ' ')).join(' | ')`;
const is = (want) => (saw) => saw === want, has = (...want) => (saw) => want.every((w) => String(saw).includes(w));
const missing = (place, more = '') => `Show me what ${place} is missing on civic.sh${more}. Just look, and post nothing.`;

const town = async ({ type, until, key, tab, open }) => {
  await open('/'); await type('marfa', { enter: false }); await until('the box finds Marfa', LIST, has('Marfa')); await key('Enter');
  await until('lands on Marfa', PATH, is('/tx/marfa'));
  await until('its number can be sent', `document.querySelector('[data-share]')?.dataset.share`, is('/tx/marfa'));
  await until('one line asks for what is missing', words('#line-first'), has(missing('Marfa, Texas')));
  /* Before the page's script is there, a tap on it is a link like any other. */
  await until('the page is ready', `!document.querySelector('#find').readOnly`);
  await tab.run(`document.querySelector('[data-rec=audits]').click()`);
  await until('another document changes the line', words('#line-first'), has(missing('Marfa, Texas', ', starting with audits')));
  await until('and the page that sends a link', `document.querySelector('[data-send-page]')?.getAttribute('href')`, has('/send?place=tx/marfa&record=audits'));
  await open('/send?place=tx/marfa&record=budget&link=marfa.gov/budget');
  await until('the page to send a link is filled in', `['place', 'record', 'link'].map((x) => document.querySelector('#send-' + x).value).join(' ')`, is('Marfa, TX budget marfa.gov/budget'));
};
const header = async ({ type, until, key, open }) => {
  await open('/wa/spokane'); await type('boise, id', { enter: false }); await until('finds a city in another state', LIST, has('Boise'));
  await key('Escape'); await until('Escape closes the list', LIST, is(''));
  await type('zzzzqq', { enter: false }); await until('says so when nothing matches', LIST, has('No match'));
};
const search = async ({ type, until, key, open }) => {
  await open('/');
  const look = (typed) => type(typed, { enter: false });
  if (asks) { await look('tax'); await until('two letters offer what we can answer', LIST, has('Why is property tax going up?')); }
  await look('eugene oregon'); await until('a state needs no comma', LIST, has('Eugene, OR'));
  await look('spokane police'); await until('a place and a topic', LIST, has(asks ? 'How much does Spokane spend on police?' : 'Spokane, WA Police'));
  await look('houston texas'); await until('schools stand beside their city', LIST, has('Houston Independent School District'));
  await look('99201'); await until('a ZIP code is answered', LIST, has('Spokane'));
  await look('129 N 2nd St, Yakima'); await until('an address is noticed', LIST, has('Press Enter')); await wait(500);
  await until('and nothing goes out while somebody types it', `performance.getEntriesByType('resource').filter((r) => /2nd|129/.test(r.name)).length`, is(0));
  if (asks) return;
  await look('eugene budget'); await until('a topic is found', LIST, has('Eugene')); await key('Enter'); await until('a topic goes to its place', PATH, is('/or/eugene'));
  await until('and to its line', words('#line-first'), has(missing('Eugene, Oregon', ', starting with the budget')));
};
const state = async ({ type, until, key, tab, open }) => {
  await open('/oh'); await type('toledo', { enter: false, box: '#your-place' }); await until('a state knows its towns', LIST, has('Toledo')); await key('Enter');
  await until('and finds one', PATH, is('/oh/toledo'));
  await tab.run(`document.querySelector('.trail a[href="/oh"]').click()`); await until('and the way back up', words('[data-name]'), is('Ohio'));
};
const map = async ({ until, key, tab, open }) => {
  await open('/'); await tab.run(`document.querySelector('.usmap a[href="/or"]').focus()`); await until('a state says its name to the keyboard', text('.maptip'), has('Oregon'));
  await key('Enter'); await until('Enter goes closer, to its towns', text('.usmap'), has('Portland'));
};
const number = async ({ until, open }) => {
  await open('/wa/spokane'); await until('police spending is on the page', words('#police'), has('$')); await until('a number leads to its official page', `document.querySelector('.from1 a')?.href`, has('https://'));
  await until('a way to say it is wrong', `decodeURIComponent([...document.querySelectorAll('a')].find((a) => /correction/i.test(a.textContent))?.href ?? '')`, has('wa/spokane'));
};
/* The one box for helping: a tab for each line, and one button that copies the line that shows. */
const help = async ({ type, until, key, tab, open }) => {
  const start = async (path) => { await open(path); await tab.run(`navigator.clipboard.writeText = async (t) => { window.heard = t; }`); };
  const taken = async (what, line) => { await tab.run(`window.heard = '', document.querySelector('.ob-near').click()`); await until(what, `window.heard + ' ' + [...document.querySelectorAll('.onebox pre')].filter((p) => p.offsetParent).length`, (s) => s.includes(line) && s.endsWith(' 1')); };
  await start('/'); await taken('it opens on the reader’s town', `${missing('my town')} Start here: https://civic.sh/start`);
  await tab.run(`document.querySelector('.ob-tabs [value=most]').click()`); await taken('the other tab copies the other line', 'Take whatever is needed most, and keep going until I stop you. Start here: https://civic.sh/keep-going');
  await start('/build'); await type('marfa', { enter: false, box: '#your-place' }); await until('the box for a town finds it', LIST, has('Marfa')); await key('Enter'); await wait(400);
  await taken('a town picked on the page for helping goes into its line', missing('Marfa, TX')); await until('and the page stays', PATH, is('/build'));
  await start('/ne/monowi'); await tab.run(`document.querySelector('#add details').open = true`); await until('on a place’s page the tab has its name', text('.ob-tabs span'), is('Monowi')); await taken('and the line is about that place', missing('Monowi, Nebraska'));
};

/* ---------- the question box, as it is online: a question gets our questions to tap, and a tap gives the number ---------- */
const OFFERS = `[...document.querySelectorAll(':is(#sheet, .help-now) .ans-offers a')].map((a) => a.innerText.replace(/\\s+/g, ' '))`, SHEET = text('#sheet');
const none = (typed) => (all) => !all.includes(typed);
const starters = async ({ type, until, key, tap, back, open }) => {
  await open('/'); await until('the page opens on three questions we can answer', `document.querySelectorAll('.starts [data-blank]').length`, is(3));
  await tap('Is crime going up or down here?'); await until('a tap on one leaves only the town to ask', `${text('#first')} + document.querySelector('#sheet').getClientRects().length + document.activeElement.id`, is('Is crime going up or down here? Which town?0your-place'));
  await type('toledo oh', { enter: false }); await until('the town is found', LIST, has('Toledo')); await key('Enter');
  await until('and then the answer is there', `${PATH} + ' ' + ${text('#sheet .ans-q')}`, has('/oh/toledo/ask/crime Is violent crime going up or down in Toledo'));
  await back(); await until('Back asks for the town again', text('#first'), has('Which town?'));
  await back(); await until('and once more leads to the first screen', `${text('#first')} + document.querySelectorAll('.starts li').length`, is('How is your town doing?3'));
};
const question = async ({ type, until, tab, tap, back, open }) => {
  await open('/'); await type('is crime going up in toledo ohio');
  await until('a question gets our questions to tap, its own first', OFFERS, (o) => o.length > 1 && /^Is violent crime going up or down in Toledo\?$/.test(o[0]));
  await until('with the numbers to call over them, and none of ours', SHEET, (s) => s.startsWith('In danger? Call 911.') && !/\d/.test(s.replace(/911|988|211/g, '')));
  await until('and no address of an answer yet', PATH, is('/'));
  await tap('Is violent crime going up'); await until('a tap gives the answer its address', `${PATH} + document.querySelectorAll('#help').length`, is('/oh/toledo/ask/crime1'));
  await until('and shows it in place', SHEET, (s) => /Is violent crime going up or down in Toledo/.test(s) && /\d/.test(s) && !/911/.test(s));
  await until('the line to paste is about that place', words('#prompt'), has(missing('Toledo, Ohio')));
  await until('nothing typed is on the page, in an address or kept', EVERYWHERE, none('going up in toledo ohio'));
  const next = await tab.run(`document.querySelector('#nexts a').getAttribute('href')`);
  await tab.run(`document.querySelector('#nexts a').click()`); await until('a second question is one tap', PATH, is(next));
  await back(); await until('Back goes to the first', PATH, is('/oh/toledo/ask/crime'));
  await back(); await until('and then to what was offered', OFFERS, (o) => o.length > 1);
};
const lacking = async ({ type, until, tap, open }) => {
  await open('/ca/fresno/ask/homeless'); await until('what we don’t have asks for exactly that', `${text('.ans-big')} + ' ' + ${text('.ans-add h3')} + ' ' + ${words('#line-ask')}`, has('We don’t have it yet. Help us get the answer.'));
  /* Something we don't have, in words of their own. It is one tap away, links a search in our words, says where that goes, and passes on none of theirs. */
  await open('/'); await type('do i need a permit for a hot tub in bend oregon');
  await until('what we don’t have is said under the offers', SHEET, has('We don’t have this yet: Permits, zoning and inspections in Bend')); await tap('Permits, zoning');
  await until('a search says where it goes', text('#sheet a[href*=duckduckgo]'), has('for', 'permits, zoning', 'with DuckDuckGo'));
  await until('their own words are in no link and no address', EVERYWHERE, (all) => !/hot(\s|%20|\+)*tub/.test(all));
};
/* A question without its place. The page asks where, keeps the words in its memory only, and sends them again with the town. */
const where = async ({ type, until, key, open }) => {
  await open('/'); await type('when is trash day'); await until('a question without its place asks where', `${text('#first')} + ' ' + document.activeElement.id`, is('Where? your-place'));
  await until('and says what to type', SHEET, has('such as'));
  await type('toledo oh', { enter: false }); await until('the town is found', LIST, has('Toledo')); await key('Enter');
  await until('and goes on with the town they name', SHEET, (s) => /About Toledo/.test(s) && /Trash and recycling/i.test(s));
  await until('what they typed is kept nowhere', EVERYWHERE, none('when is trash day'));
};
const page = async ({ type, until, tap, open }) => {
  await open('/ok/tulsa'); await type('police', { box: '#find' });
  await until('on a place’s page the subject is enough', `${PATH} + ' ' + ${OFFERS}[0]`, is('/ok/tulsa How much does Tulsa spend on police?'));
  await tap('spend on police'); await until('and one tap gives the answer', PATH, is('/ok/tulsa/ask/police'));
};
await go([
  ['a town, on a computer', WIDE, town], ['a town, on a phone', PHONE, town], ['the box in the header', WIDE, header], ['the search', WIDE, search], ['a state', PHONE, state], ['the map', WIDE, map], ['a number', PHONE, number], ['the box for helping', WIDE, help],
  ...(asks ? [['a question we offer', PHONE, starters], ['a question', PHONE, question], ['something we don’t have', PHONE, lacking], ['a question without a town', PHONE, where], ['a question on a page', PHONE, page]] : []),
], on);
if (!asks) console.log('Nothing answers questions here, so the question box was left out.');
