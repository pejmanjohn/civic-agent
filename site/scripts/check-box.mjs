/* The question box as somebody uses it, in a real Chrome: they type, tap, ask a second question and go back. The server's half is held by
   mcp/test. This holds what only the page can get wrong: which town it remembers, and what stands on the screen after Back.
   Needs a build, or BASE=<a running site>.   npm run check:box */
import { EVERYWHERE, go, PHONE, site, wait, WIDE } from './walk.mjs';

/* The visitor is in Virginia, so "Richmond" is taken for the one there. */
const on = await site({ STATE: 'va' }), { base } = on;
/** What stands on the first screen, in one look. */
/** What the reply says: on the sheet of the home page, and under the header of every other. */
const SEEN = `(() => { const s = document.querySelector('#sheet, .help-now') ?? document.createElement('i'), all = (q) => [...s.querySelectorAll(q)], text = (e) => e.innerText.replace(/\\s+/g, ' ').trim(); return {
  head: text(document.querySelector('#first') ?? s), asks: !!document.querySelector('.opening.which'), question: s.querySelector('.ans-q') ? text(s.querySelector('.ans-q')) : '',
  sheet: s.getClientRects().length ? text(s) : '', offers: all('.ans-offers a').map(text), which: all('.ans-which a').map((a) => a.childNodes[0].textContent.trim()), starts: all('.starts a').length,
  hint: text(document.querySelector('.lede .hint, .mast .hint') ?? s), typed: document.querySelector('#your-place, #find').value, map: [...document.querySelectorAll('#usmap .yours')].filter((e) => !e.hidden).map((e) => e.textContent).join(), path: location.pathname, state: JSON.stringify(history.state) }; })()`;

/** The visitor's own state, which the map outlines until a place is marked. With BASE it is another one than Virginia. */
const home = async (until) => (await until('the visitor’s own state is outlined', (s) => s.starts === 3 && s.map)).map;

const walks = {
  'a guessed town': async ({ type, tap, until }) => {
    await type('richmond crime');
    await until('Virginia is taken for somebody there, and the others are offered', (s) => s.question === 'About Richmond, Virginia we have:' && /Not this one\?.*Richmond, California.* If yours isn’t here, add its state\./.test(s.sheet));
    await tap('in Richmond?');
    await until('an offer opens its answer', (s) => /\/va\/richmond\/ask\//.test(s.path));
    await type('what about schools');
    await until('the next question goes on with it, says which one it is, and offers the others', (s) => /^About Richmond.*, Virginia we have:$/.test(s.question) && s.offers.some((o) => /student|school/i.test(o)) && /Not this one\?.*Richmond, California.*add its state\./.test(s.sheet));
    await tap('Richmond, California');
    await until('and a tap answers it for that one', (s) => s.path.startsWith('/ca/') && /student/.test(s.question));
    await type('do they pay a lot for police there');
    await until('the town that was tapped is kept', (s) => s.question === 'About Richmond, California we have:' && /police/.test(s.offers[0]));
  },
  'a question instead of a town': async ({ type, until }) => {
    await type('tulsa oklahoma rent');
    await until('Tulsa was named in full', (s) => s.question === 'About Tulsa we have:');
    await type('aurora crime');
    await until('several have the name', (s) => s.asks && s.which.includes('Aurora, Colorado'));
    await type('how much do they spend on roads and is it a lot');
    await until('the next question is about the likeliest Aurora, and not about Tulsa', (x) => x.question === 'About Aurora, Colorado we have:' && /roads/.test(x.offers[0]) && /Not this one\?.*Aurora, Illinois/.test(x.sheet));
  },
  'back from a town that was tapped': async ({ type, tap, back, until, kept }) => {
    const own = await home(until);
    await type('aurora zebra crossing crime');
    const list = (s) => s.asks && s.which.length > 3 && s.which.includes('Aurora, Illinois') && s.head === 'Which place do you mean?';
    await until('several have the name', list);
    await tap('Aurora, Illinois');
    await until('the offers for that one, and the map marks it', (s) => /^About Aurora/.test(s.question) && s.offers.length > 1 && s.map === 'Aurora');
    await tap('crime');
    await until('and an answer', (s) => /\/il\/aurora\/ask\//.test(s.path));
    await back();
    await until('Back leads to the offers', (s) => /^About Aurora/.test(s.question) && s.offers.length > 1 && s.path === '/');
    await back();
    await until('and then to the places to choose from, with none of them marked on the map', (s) => list(s) && s.map === own);
    await kept('zebra');
    /* The words are still in the page's memory, so another town gets the offers for them, and no number. */
    await tap('Aurora, Colorado');
    await until('another one can be tapped there', (s) => /^About Aurora, Colorado/.test(s.question) && s.offers.length > 1);
    await back(); await until('and back once more', list);
    await back(); await until('to the first screen at last', (s) => s.starts === 3 && !s.asks && s.head === 'How is your town doing?' && s.map === own);
    await kept('zebra');
  },
  'back from the whole country': async ({ type, tap, back, until, open }) => {
    const own = await home(until);
    await type('tulsa oklahoma rent');
    await until('the map marks Tulsa', (s) => s.map === 'Tulsa');
    await type('how much does the whole country owe');
    await until('the country has no spot on it', (s) => /United States/.test(s.question) && s.map === own);
    await open('/');
    await type('crime');
    const asked = (s) => s.asks && s.head === 'Where?' && s.which[0] === 'The whole country';
    await until('it asks where', asked);
    await tap('The whole country');
    await until('the country has offers, and no town is marked', (s) => s.question === 'About the United States we have:' && s.offers.length > 1 && s.map === own);
    await tap('violent crime');
    await until('and an answer', (s) => s.path.startsWith('/us/ask/'));
    await back(); await until('Back leads to its offers', (s) => s.question === 'About the United States we have:');
    await back(); await until('and to the question where', asked);
  },
  'back from a town for our own question': async ({ type, key, tap, back, until }) => {
    await until('the page is ready', (s) => s.starts === 3);
    await tap('Is crime going up or down here?');
    await until('it asks for the town', (s) => s.asks && /Which town\?$/.test(s.head));
    await type('tulsa ok', { enter: false }); await wait(900); await key('Enter');
    await until('the answer for Tulsa', (s) => s.path === '/ok/tulsa/ask/crime');
    await back(); await until('Back asks for the town again', (s) => s.asks && /^Is crime going up or down here\? Which town\?$/.test(s.head));
    await back(); await until('and then the first screen', (s) => s.starts === 3 && !s.asks);
  },
  'back from what we do not have': async ({ type, back, until }) => {
    await type('who won the super bowl');
    await until('nobody here knows', (s) => s.question === 'That isn’t something we know');
    await type('tulsa rent');
    await until('another question', (s) => /^About Tulsa/.test(s.question));
    await back(); await until('Back leads to what stood there', (s) => s.question === 'That isn’t something we know');
  },
  'an address for every answer': async ({ tab, type, tap, back, until, note, kept }) => {
    /* What "Share this" passes on, and whether that address says the same as the screen. */
    const same = async (path) => {
      const { share, sheet } = await tab.run(`({ share: document.querySelector('#sheet [data-share]')?.dataset.share, sheet: document.querySelector('#sheet').innerText.replace(/\\s+/g, ' ') })`);
      const there = await fetch(`${base}${path}.json`).then((r) => r.json()), number = /\*\*(.+?)\*\*/.exec(there.say)?.[1];
      if (share !== path || !number || !sheet.includes(number)) note(`"Share this" leads to ${share}, and ${path} says ${there.say}`, sheet);
    };
    await type('zebra farm hoboken nj budget');
    await until('the own budget comes first', (s) => /^How much does Hoboken plan to spend in \d{4}\?$/.test(s.offers[0]));
    await tap('plan to spend');
    await until('its address stands in the bar', (s) => s.path === '/nj/hoboken/ask/budget');
    await same('/nj/hoboken/ask/budget');
    await type('boise idaho police budget 2026');
    await until('the year they asked for', (s) => s.offers[0] === 'How much does Boise plan to spend on police in 2026?');
    await tap('on police in 2026');
    await until('and its own address', (s) => s.path === '/id/boise/ask/budget-police/2026');
    await same('/id/boise/ask/budget-police/2026');
    await type('tulsa oklahoma population 2023'); await until('an older year', (s) => s.offers.length > 0 && /Tulsa/.test(s.question)); await tap('How many people live');
    await until('has one, too', (s) => s.path === '/ok/tulsa/ask/people/2023');
    await same('/ok/tulsa/ask/people/2023');
    await type('tulsa oklahoma population 1987'); await until('a year that nobody has', (s) => s.offers.length > 0 && s.path === '/'); await tap('How many people live');
    const says = (s) => s.path === '/ok/tulsa/ask/people' && /We don’t have 1987\./.test(s.sheet);
    await until('is said, and its address has no year', says);
    await back(); await until('Back leads to the offers', (s) => s.offers.length > 0);
    await tab.run('history.forward()'); await until('and Forward says it again', says);
    await kept('zebra');
  },
  'danger, and nobody is sure': async ({ tab, type, tap, back, until, note, kept }) => {
    const alone = (s) => s.sheet === 'In danger? Call 911. Need to talk to somebody? 988. A safe place, food or heat? 211. Ask something else' && !s.offers.length && s.hint.startsWith('Type your town');
    await type('my brother stopped answering his phone, crime in tulsa oklahoma');
    const s = await until('nothing but the numbers to call and one way on', alone);
    if (s.state !== 'null') note('it is on the way back', s.state);
    await tap('Ask something else');
    await until('one tap brings the offers for the same words', (x) => x.question === 'About Tulsa we have:' && x.offers.length > 1);
    await kept('brother');
    await back(); await until('Back never leads to the numbers', (x) => x.starts === 3 && !/911/.test(x.sheet));
    await tab.run('history.forward()'); await until('nor does Forward', (x) => x.question === 'About Tulsa we have:');
    /* Without a town the tap asks for one, and their words still wait. */
    await tab.open(`${base}/about`); await tab.open(`${base}/`);
    await type('the lady next door cries every night, what do i do'); await until('again only the numbers', alone);
    await tap('Ask something else'); await until('then it asks where', (x) => x.asks && /such as/.test(x.sheet));
    await kept('cries');
    /* The box in the header of another page. */
    await tab.open(`${base}/oh/toledo`);
    await type('the lady next door cries every night, how much crime is there', { box: '#find' });
    let there; for (let i = 0; i < 80 && !there; i++) { await wait(60); there = await tab.run(`document.querySelector('.help-now .ans-alone')?.innerText.replace(/\\s+/g, ' ')`); }
    if (!/^In danger\? .*211\. Ask something else$/.test(there ?? '')) note('the page of a place shows the same', there);
    if (await tab.run(`sessionStorage.length + ' ' + location.pathname`) !== '0 /oh/toledo') note('and nothing of it is stored');
    await tab.run(`document.querySelector('[data-rest]').click()`);
    await until('and there, too, one tap brings the offers', (x) => /^About Toledo/.test(x.question) && x.offers.length > 1);
  },
  'nothing to tap': async ({ tab, type, until }) => {
    const own = await home(until);
    await type('when is trash day');
    await until('it says what to type, with one example from their own state', (s) => s.asks && new RegExp(`Type a town and its state, such as [A-Z][a-z]+.*, ${own}, or a ZIP code\\.$`).test(s.sheet));
    /* The box in the header of every other page. Its list of names comes late here, as on a slow connection, and must not take the line away. */
    await tab.ask('Page.addScriptToEvaluateOnNewDocument', { source: `{ const real = window.fetch; window.fetch = async (at, how) => { if (String(at).includes('search.json')) { await new Promise((r) => setTimeout(r, 1500)); window.late = true; } return real(at, how); }; }` });
    await tab.open(`${base}/about`);
    await type('when is trash day', { box: '#find' });
    const under = `document.querySelector('.help-now')?.innerText ?? ''`; let says = '';
    for (let i = 0; i < 60 && !/such as/.test(says); i++) { await wait(80); says = await tab.run(under); }
    for (let i = 0; i < 60 && !(await tab.run('!!window.late')); i++) await wait(80);
    await wait(400); says = await tab.run(under);
    if (!/^In danger\?[^]*Type a town and its state, such as/.test(says)) throw new Error(`the header's box says nothing about what to type: ${says}`);
  },
  'our own question, word for word': async ({ type, until }) => {
    await type('richmond california crime'); await until('the town is named in full', (s) => s.question === 'About Richmond we have:');
    await type('What do people earn?'); await until('our own question opens its number at once', (s) => s.path === '/ca/richmond/ask/income');
    await type('what do folks there earn'); await until('and other words wait for a tap', (s) => s.path === '/' && /^About Richmond/.test(s.question) && /earn/.test(s.offers[0]));
  },
  'our own question, and a town that was guessed': async ({ type, tap, until }) => {
    await type('richmond crime'); await until('Virginia is a guess', (s) => s.question === 'About Richmond, Virginia we have:');
    await type('What do people earn?'); await until('about a guess the same words wait for a tap, too', (s) => s.path === '/' && s.question === 'About Richmond, Virginia we have:' && /earn/.test(s.offers[0]));
    await tap('Richmond, California'); await until('and the other one is one tap away', (s) => s.path === '/ca/richmond/ask/income');
  },
  'a town named in full': async ({ type, until, kept }) => {
    await type('richmond california crime');
    await until('it is taken', (s) => s.question === 'About Richmond we have:');
    await type('what does it cost to rent a zebra barn');
    await until('and kept for the next question', (s) => /^About Richmond, California we have/.test(s.question));
    await kept('zebra');
  },
};
await go(Object.entries(walks).flatMap(([name, take]) => [['phone', PHONE], ['computer', WIDE]].map(([on, size]) => [`${name}, ${on}`, size, async (t) => {
  await t.open('/');
  await take({ ...t, until: (what, is) => t.until(what, SEEN, is), kept: async (words) => { if ((await t.tab.run(EVERYWHERE)).includes(words)) t.note(`"${words}" is kept somewhere`); } });
}])), on);
