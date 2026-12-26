/* A number to call has stood on the page, and somebody types on, in a real Chrome: another danger, thanks, a ZIP code, a town, an address, a question
   about their water bill, and a question that gets no answer. No number that stood there may be gone, on the home page and under the header of any other,
   over an ordinary answer all of them are on the first screen of a small phone, and the name of a place goes out without a word about help.
   The server's half and every order of dangers are in mcp/test/last-words.test.mjs. Needs a build, or BASE=<a running site>.   npm run check:box */
import { go, PHONE, site, wait, WIDE } from './walk.mjs';

const on = await site({ STATE: 'va' });
/** What the reply says, on the sheet of the home page or under the header of any other, and every way to call or write that can be tapped there. */
const SEEN = `(() => { const s = document.querySelector('#sheet, .help-now') ?? document.createElement('i'), text = (e) => e.innerText.replace(/\\s+/g, ' ').trim(), q = s.querySelector('.ans-q'), ways = [...s.querySelectorAll('a[href^="tel:"], a[href^="sms:"]')].filter((a) => a.getClientRects().length); return { question: q ? text(q) : '', sheet: s.getClientRects().length ? text(s) : '', path: location.pathname, helps: !!s.querySelector('.ans-help'),
  leads: [...s.querySelectorAll('.ans-also a[href^="/"]')].map(text).join(), sent: (window.sent ?? []).splice(0).join(' '), numbers: ways.map((a) => a.getAttribute('href').replace(/\\?.*/, '')), below: ways.filter((a) => a.closest('.ans-calm') && a.getBoundingClientRect().bottom > innerHeight).length }; })()`;
const PARTNER = 'tel:18007997233', CHILD = 'tel:18004224453', TEXTS = ['sms:88788', 'sms:18004224453', 'sms:988'];

const PLACE = (s) => s.helps && /Toledo, O/.test(s.leads);
/** Each line is typed into the box of the page. `waits`: a second and a half for the list below it, and then Enter. `fails`: no answer comes. `place`: nothing goes out about help. */
const TYPED = [
  ['coach says its our secret', { is: (s) => s.numbers.includes(CHILD) }],
  ['my husband hit me', { is: (s) => /afraid of somebody close/i.test(s.question) }],
  ['mi esposo me pega', { is: (s) => /miedo a alguien cercano/i.test(s.question) }],
  ['theres a guy w a gun', { is: (s) => /in danger right now/i.test(s.question) }],
  ['ok thanks'], ['43604', { waits: true, place: true, is: PLACE }], ['toledo ohio', { waits: true, place: true, is: PLACE }], ['toledo', { is: (s) => s.helps && !s.leads }], ['no', { is: (s) => s.helps && !s.leads }], ['hungry', { waits: true, is: (s) => s.helps && !s.leads }],
  ['how do I pay my water bill', { is: (s) => !s.helps }], ['43604', { waits: true, place: true, is: (s) => /Toledo/.test(s.sheet) }],
  ['theres a guy w a gun', { is: (s) => s.helps }], ['123 main st toledo ohio', { is: (s) => /address|look/i.test(s.sheet) }],
  ['how much is rent in toledo ohio', { is: (s) => /Toledo/.test(s.question) }], ['crime in toledo ohio', { fails: true }], ['boise', { waits: true, place: true }], ['theres a guy w a gun', { is: (s) => s.helps }],
];
const walk = (path) => async ({ tab, open, type, key, until, note }) => {
  await open(path);
  await tab.run(`{ window.sent = []; const real = window.fetch; window.fetch = (at, how) => { if (how?.body) window.sent.push(how.body); return real(at, how); }; }`);
  const had = new Set();
  for (const [typed, { is = () => true, waits, fails, place } = {}] of TYPED) {
    if (fails) await tab.run(`{ const real = window.fetch; window.fetch = (at, how) => { if (String(at).endsWith('/answer') && !JSON.parse(how.body).typing) { window.fetch = real; return Promise.reject(new Error('no connection')); } return real(at, how); }; }`);
    await type(typed, { enter: false });
    if (waits) await wait(1500);
    await key('Enter');
    await wait(900);
    let sent = '';
    const seen = await until(`an answer to "${typed}"`, SEEN, (s) => { sent += s.sent; return s.sheet && is(s); });
    if (seen.path !== path) note(`"${typed}" opened ${seen.path}`);
    if (place && /helped|spoke/.test(sent)) note(`"${typed}" went out with ${sent}`);
    const gone = [...had].filter((n) => !seen.numbers.includes(n));
    if (gone.length) note(`${gone} is gone after "${typed}"`, seen.sheet);
    if (!seen.helps && new Set(seen.numbers).size !== seen.numbers.length) note(`a number stands there twice after "${typed}"`, seen.sheet);
    if (!seen.helps && seen.below) note(`${seen.below} ways to call are below the first screen after "${typed}"`);
    for (const n of seen.numbers) had.add(n);
  }
  if (![PARTNER, CHILD, 'tel:911', 'tel:988', 'tel:211', ...TEXTS].every((n) => had.has(n))) note(`only ${[...had]} stood there`);
};
const SMALL = { ...PHONE, width: 320, height: 568 };
/** The answer itself, tapped below the numbers: once it doesn't come, and then it does. It stays where the numbers are, and they don't change. */
const answer = (path) => async ({ tab, open, type, tap, until, note }) => {
  const all = (s) => [PARTNER, 'tel:911', 'tel:988', 'tel:211', 'sms:88788'].every((n) => s.numbers.includes(n)) && (s.path === path || s.path === '/oh/toledo/ask/rent');
  await open(path);
  await tab.run(`{ window.sent = []; const real = window.fetch; window.fetch = (at, how) => { if (String(at).endsWith('.json') && String(at).includes('/ask/') && window.cut !== false) return Promise.reject(new Error('no connection')); return real(at, how); }; }`);
  await type('my husband hit me'); await until('the hotline', SEEN, (s) => s.helps);
  await type('how much is rent in toledo ohio'); await until('its questions, below the numbers', SEEN, (s) => all(s) && /What does it cost to rent in Toledo\?/.test(s.sheet));
  await tap('cost to rent'); await until('that it didn’t load, and the numbers', SEEN, (s) => all(s) && /didn’t load/.test(s.sheet) && /Try again/.test(s.sheet));
  await tab.run('window.cut = false'); await tap('Try again');
  const seen = await until('the answer, and the numbers', SEEN, (s) => all(s) && /\$[\d,]+/.test(s.sheet));
  if (seen.below) note(`${seen.below} ways to call are below the first screen`);
};
await go([['/', 'home'], ['/oh/toledo', 'the page of a town'], ['/about', 'a page about something else']].flatMap(([path, name]) => [['phone', PHONE], ['small phone', SMALL], ['computer', WIDE]].map(([on, size]) => [[`${name}, ${on}`, size, walk(path)], [`an answer on ${name}, ${on}`, size, answer(path)]]).flat()), on);
