/* Whoever takes the phone next must not find what somebody typed, nor a number to call. A browser keeps the page that is left
   and shows it again after Back or Forward, so this leaves every kind of page with a box, in a real Chrome that keeps pages, and
   comes back. Needs a build, or BASE=<a running site>.
   npm run check:leaving */
import { spawn } from 'node:child_process';
import { createServer } from 'node:net';
import { join } from 'node:path';
import { chrome } from './chrome.mjs';

const here = import.meta.dirname;
let base = process.env.BASE, server;
if (!base) {
  const port = await new Promise((done) => { const s = createServer().listen(0, '127.0.0.1', () => { const { port: p } = s.address(); s.close(() => done(p)); }); });
  base = `http://127.0.0.1:${port}`;
  server = spawn(process.execPath, [join(here, 'serve.mjs'), String(port)], { stdio: 'ignore', env: { ...process.env, LIVE: '' } });
  for (let i = 0; !(await fetch(base).then((r) => r.ok, () => false)); i++) { if (i > 100) { server.kill(); console.error('No pages. Build the site first: npm run build:fast'); process.exit(1); } await new Promise((done) => setTimeout(done, 100)); }
}
const DANGER = 'he hits me when he drinks and im scared to go home', DOUBT = 'is the creek up over the road in toledo ohio this morning, im trying to get to work', PLAIN = 'zebra crossing by the bakery', OTHER = '/us/answers';
const PAGES = ['/', '/oh/toledo', '/oh/toledo/ask/crime', '/oh', '/about', '/wa/spending-cities-and-counties'];
const wait = (ms) => new Promise((done) => setTimeout(done, ms)), wrong = new Set(), TRIES = 4;
/** THROTTLE=6 makes the processor six times slower, as on a small or a busy computer. */
const SLOW = Number(process.env.THROTTLE ?? 1);
/** What stands on the page: a hotline, the words themselves, and whether either was there when the page came back. */
const SEEN = `(() => { const box = document.querySelector('#your-place, #find'); return { at: location.pathname, hotline: /799-7233/.test(document.body.innerText), calls: [...document.querySelectorAll('.ans-help, .ans-alone, .help-now')].length, typed: box?.value ?? '', offered: [...document.querySelectorAll('.list')].map((l) => l.textContent).join(''), kept: window.back?.kept, flash: window.back?.flash }; })()`;
const WATCH = `addEventListener('pageshow', (e) => { const box = document.querySelector('#your-place, #find'); window.back = { kept: e.persisted, flash: !!document.querySelector('.ans-help, .ans-alone, .help-now') || /799-7233/.test(document.body.innerText) || !!box?.value }; })`;
/** A page is there when its box can be typed in: the script takes the "readonly" away. */
const READY = `document.readyState === 'complete' && !!document.querySelector('#your-place:not([readonly]), #find:not([readonly])')`;

const browser = await chrome();
/** How often each kind of look saw a page that Chrome had kept. Only such a look proves anything. */
const looks = new Map(), why = new Map();
let all = 0, kept = 0;
/** Does one thing on one page. Says whether that is settled: something is wrong, or Chrome kept the page and nothing came back. */
async function visit(name, path, work) {
  const tab = await browser.tab();
  let settled = true;
  await tab.ask('Emulation.setFocusEmulationEnabled', { enabled: true });
  if (SLOW > 1) await tab.ask('Emulation.setCPUThrottlingRate', { rate: SLOW });
  tab.hear((m) => { if (m.method === 'Page.backForwardCacheNotUsed') for (const { reason } of m.params.notRestoredExplanations) why.set(reason, (why.get(reason) ?? 0) + 1); });
  let opened = () => {};
  tab.hear((m) => { if (m.method === 'Page.frameNavigated' && !m.params.frame.parentId) opened(new URL(m.params.frame.url).pathname); });
  /** Waits for something on the page, and not for a time that is too short on a small computer. */
  const until = async (what, most = 10000) => { for (const end = performance.now() + most; performance.now() < end; await wait(60)) if (await tab.run(what).catch(() => false)) return true; return false; };
  const type = async (words, enter = true) => { await until(READY); await tab.run(`(async () => { const i = document.querySelector('#your-place, #find'); i.focus(); i.value = ${JSON.stringify(words)}; i.dispatchEvent(new InputEvent('input', { bubbles: true })); await new Promise((r) => setTimeout(r, 250)); ${enter ? "i.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true }));" : ''} })()`); };
  /* Chrome throws a page away when anything reaches it while it is kept: a question of ours, or the cursor that is still in the
     box. So nothing is asked until the other page is there, and the cursor goes first, as when somebody taps a link. */
  const go = async (what, at) => {
    const there = new Promise((done) => { opened = (now) => { if (now === at) done(true); }; });
    tab.run(`document.activeElement?.blur(); ${what}`).catch(() => {});
    if (!(await Promise.race([there, wait(15000)])) || !(await until(READY))) throw new Error(`${at} never opened`);
    await wait(150);
  };
  const gone = async (how) => {
    const now = await tab.run(SEEN), look = `${path}, ${name}, ${how}`;
    all++;
    if (now.kept) { kept++; looks.set(look, (looks.get(look) ?? 0) + 1); } else settled = false;
    if (now.hotline || now.calls) wrong.add(`${look}: a number to call stands there again`);
    if (now.typed || now.offered.includes('zebra')) wrong.add(`${look}: what was typed is in the box again: ${now.typed}`);
    if (now.flash) wrong.add(`${look}: it was there for a moment`);
  };
  const helps = async (how) => { await until(`/799-7233/.test(document.body.innerText)`, 6000); const now = await tab.run(SEEN); if (!now.hotline || !now.calls) wrong.add(`${path}, ${name}, ${how}: no number to call`); if (now.typed) wrong.add(`${path}, ${name}, ${how}: the words are still in the box`); if (now.at !== path) throw new Error(`${how}, and it led to ${now.at}`); };
  try { await tab.open(base + OTHER); await tab.open(base + path); await tab.run(WATCH); await work({ tab, type, go, gone, helps, until }); } catch (error) { settled = true; wrong.add(`${path}, ${name}: ${error.message.split('\n')[0]}`); } finally { await tab.close(); }
  return settled;
}
const AWAY = '/oh/dayton', LEAVE = `location.href = '${AWAY}'`;
const CRY = 'a cry for help', MAYBE = 'a message in doubt', UNSENT = 'words that were never sent', WAITING = 'words that wait for a town';
const jobs = PAGES.flatMap((path) => [
  [CRY, path, async ({ type, go, gone, helps }) => {
    await type(DANGER); await helps('asked');
    await go(LEAVE, AWAY); await go('history.back()', path); await gone('back from a link');
  }],
  [CRY, path, async ({ type, go, gone, helps }) => {
    await type(DANGER); await helps('asked');
    await go('history.back()', OTHER); await go('history.forward()', path); await gone('back and forward');
  }],
  [MAYBE, path, async ({ tab, type, go, gone, until }) => {
    await type(DOUBT);
    if (!(await until(`!!document.querySelector('.ans-alone a[href="tel:911"]')`, 6000))) wrong.add(`${path}, ${MAYBE}: no screen with only the numbers to call`);
    await go(LEAVE, AWAY); await go('history.back()', path); await gone('back from a link');
    /* The way on is gone with it, so nothing of their words can be brought back. */
    if (await tab.run(`!!document.querySelector('[data-rest]')`)) wrong.add(`${path}, ${MAYBE}: "Ask something else" still stands there`);
  }],
  [UNSENT, path, async ({ type, go, gone }) => {
    await type(PLAIN, false); await go(LEAVE, AWAY); await go('history.back()', path); await gone('back from a link');
  }],
  [UNSENT, path, async ({ type, go, gone, until }) => {
    await type(DANGER, false); await until(`/799-7233|88788/.test(document.querySelector('.list')?.textContent)`, 3000);
    await go(LEAVE, AWAY); await go('history.back()', path); await gone('back, with a number in the list');
  }],
  ['a call', path, async ({ tab, type, go, gone, helps }) => {
    await type(DANGER); await helps('asked');
    /* Some phones say that the page is left when a call begins. Chrome doesn't, so this says it. */
    await tab.run(`(() => { const a = document.querySelector('.ans-help a[href^="tel:"]'); a.addEventListener('click', (e) => e.preventDefault()); a.click(); dispatchEvent(new PageTransitionEvent('pagehide', { persisted: true })); })()`);
    await helps('back from the phone');
    await tab.run(`document.dispatchEvent(new Event('visibilitychange'))`);
    await go(LEAVE, AWAY); await go('history.back()', path); await gone('left after the call');
  }],
  ['no connection', path, async ({ tab, type, helps, until }) => {
    await tab.ask('Network.enable'); await tab.ask('Network.emulateNetworkConditions', { offline: true, latency: 0, downloadThroughput: 0, uploadThroughput: 0 });
    await type(PLAIN);
    if (!(await until(`location.pathname === ${JSON.stringify(path)} && !!document.querySelector('.ans-calm a[href="tel:911"]')`, 6000))) wrong.add(`${path}, no connection, other words: no screen with the three numbers`);
    await type(DANGER); await helps('asked');
    /* "Ok we are outside, what was the number": the help stays. */
    await type(PLAIN); await wait(600); await helps('asked something unclear after it');
  }],
]);
/* "Which place do you mean?" stays on the way back, and the words that wait for it only as long as nobody leaves the page. A tap after that
   may send none of them. */
jobs.push([WAITING, '/', async ({ tab, type, go, gone, until }) => {
  const sent = [];
  tab.hear((m) => { if (m.method === 'Network.requestWillBeSent') sent.push(`${m.params.request.url} ${m.params.request.postData ?? ''}`); });
  await tab.ask('Network.enable');
  await type('zebra crossing crime aurora');
  if (!(await until(`document.querySelectorAll('.ans-which a').length > 1`, 6000))) wrong.add('/, words that wait for a town: it never asked which town');
  sent.length = 0;
  await go(LEAVE, AWAY); await go('history.back()', '/'); await gone('back from a link');
  /* Back and forward inside the page put the question there once more. */
  await tab.run('history.back()'); await wait(400); await tab.run('history.forward()'); await until(`document.querySelectorAll('.ans-which a').length > 1`, 3000);
  await tab.run(`document.querySelector('.ans-which a')?.click()`).catch(() => {});
  await wait(1200);
  if (sent.some((s) => /zebra/i.test(decodeURIComponent(s)))) wrong.add(`/, words that wait for a town: they went out again after somebody had left`);
}]);
const started = performance.now();
/* Chrome doesn't keep every page, least of all on a busy computer. A look at one that opened anew proves nothing, so it is done
   again, four times at most. */
try { await Promise.all(Array.from({ length: 6 }, async () => { for (let job; (job = jobs.shift());) for (let i = 0; i < TRIES && !(await visit(...job)); i++); })); } finally { await browser.close(); server?.kill(); }
for (const path of PAGES) for (const name of path === '/' ? [CRY, MAYBE, UNSENT, WAITING] : [CRY, MAYBE, UNSENT]) if (![...wrong].some((w) => w.startsWith(`${path}, ${name}`)) && ![...looks.keys()].some((l) => l.startsWith(`${path}, ${name}, `))) wrong.add(`${path}, ${name}: Chrome never kept this page in ${TRIES} tries, so nothing is proven. ${[...why].map(([reason, n]) => `${reason} ${n} times`).join(', ')}`);
const said = `${all} times back to ${PAGES.length} kinds of pages, ${kept} of them out of the browser's memory, in ${Math.round((performance.now() - started) / 1000)} seconds`;
console.log(wrong.size ? `${[...wrong].join('\n')}\n${wrong.size} wrong, ${said}` : `Nothing typed and no number to call comes back: ${said}`);
if (process.env.WHY) console.log([...why].map(([reason, n]) => `not kept: ${reason}, ${n} times`).join('\n') || 'Every page was kept');
process.exit(wrong.size ? 1 : 0);
