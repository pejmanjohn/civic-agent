/* The question box as somebody uses it, in a real Chrome: they type, tap and ask a second question. The server's half is held by mcp/test. This
   holds what only the page can get wrong: which town it remembers, and what it says when there is nothing to tap. Going back and loading the
   page again isn't in here yet. Needs a build, or BASE=<a running site>.   npm run check:box */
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
    await type('richmond crime');
    await until('the same guess', (s) => s.question === 'About Richmond, Virginia we have:');
    await tap('Richmond, California');
    await until('and a tap answers it for that one', (s) => s.path.startsWith('/ca/richmond/ask/'));
    await type('do they pay a lot for police there');
    await until('the town that was tapped is kept', (s) => s.question === 'About Richmond, California we have:' && /police/.test(s.offers[0]));
  },
  'an address for a budget': async ({ tab, type, tap, until, note, kept }) => {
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
    await kept('zebra');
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
