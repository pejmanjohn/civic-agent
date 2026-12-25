/* What somebody types from their tax bill stays on their screen. A real Chrome opens three answers, types two bills into each with
   ordinary key presses and lets the page work them out. Then this looks everywhere a number could have gone: every request, every
   socket, every kind of storage, the address, the title, each link, and what "Share this" passes on. From the first key on, the
   page may not send anything at all.
   First it plants leaks of its own, and stops when one of them isn't found.
   Needs a build. npm run check:bills. BASE=https://civic.sh looks at a site that is up. */
import { spawn } from 'node:child_process';
import { createServer } from 'node:net';
import { join } from 'node:path';
import { chrome } from './chrome.mjs';

const LAKEWOOD = { valueWas: '300237', valueNow: '312419', paidWas: '7391.47', paidNow: '8313.83' }, TOLEDO = { valueWas: '61237', valueNow: '64719', rateWas: '8.4193', rateNow: '8.6871', paidWas: '5193.29', paidNow: '5631.61' };
const FISHERS = { valueWas: '162371', valueNow: '171983', taxWas: '3554.37', taxNow: '3772.49', paidWas: '3341.83', paidNow: '3471.29' };
const PAGES = [['/nj/lakewood-township', LAKEWOOD], ['/oh/toledo', TOLEDO], ['/in/fishers', FISHERS]].map(([place, typed]) => ({ path: `${place}/ask/property-tax-why`, typed }));
/** Each sends or keeps what is typed, one way each, and where it has to be found. */
const LEAKS = [
  ["fetch('/x?q=' + v)", /^sent: GET .*\/x\?q=/], ["navigator.sendBeacon('/beacon', v)", /^sent: POST .*\/beacon/], ["new Image().src = '/x.png?' + v", /^sent: GET .*x\.png/], ["localStorage.setItem('x', v)", /^in local storage/], ["sessionStorage.setItem('x', v)", /^in session storage/],
  ["document.cookie = 'x=' + v", /^in cookies/], ["history.replaceState(null, '', '#' + v)", /^in address/], ["history.replaceState({ v }, '')", /^in history/], ['document.title = v', /^in title/], ["indexedDB.open('x' + v)", /^in databases/], ["document.querySelector('a').href = '/x?' + v", /^in links/],
  ["for (const b of document.querySelectorAll('[data-share], [data-send]')) b.dataset.text = v", /^in what is passed on|^in links/],
];

const free = () => new Promise((done) => { const s = createServer().listen(0, '127.0.0.1', () => { const { port } = s.address(); s.close(() => done(port)); }); });
let base = process.env.BASE, server;
if (!base) {
  const port = await free();
  base = `http://127.0.0.1:${port}`;
  server = spawn(process.execPath, [join(import.meta.dirname, 'serve.mjs'), String(port)], { stdio: 'ignore', env: { ...process.env, LIVE: '' } });
  for (let i = 0; !(await fetch(`${base}/_answer`).then((r) => r.ok, () => false)); i++) { if (i > 100) { server.kill(); console.error('No pages. Build the site first: npm run build:fast'); process.exit(1); } await new Promise((done) => setTimeout(done, 100)); }
}
const wait = (ms) => new Promise((done) => setTimeout(done, ms));

/** Types two bills on one page and says where any of it turned up. */
async function look(browser, { path, typed }, leak) {
  const tab = await browser.tab(), sent = [];
  let typing = false;
  tab.hear(({ method, params }) => {
    if (method === 'Network.requestWillBeSent') sent.push({ typing, says: `${params.request.method} ${params.request.url} ${params.request.postData ?? ''} ${JSON.stringify(params.request.headers)}` });
    if (method === 'Network.webSocketFrameSent') sent.push({ typing: false, says: `socket ${params.response.payloadData}` });
  });
  await tab.ask('Network.enable');
  /* "Share this" hands its words to the phone or to the clipboard. Both are caught here. */
  await tab.ask('Page.addScriptToEvaluateOnNewDocument', { source: `window.passed = []; navigator.share = async (x) => { passed.push(JSON.stringify(x)); }; Object.defineProperty(navigator, 'clipboard', { value: { writeText: async (x) => { passed.push(x); } } });${leak ? `addEventListener('input', (e) => { const v = e.target.value; ${leak}; });` : ''}` });
  await tab.open(base + path);
  await wait(400);
  const found = await tab.run("(() => { const d = document.querySelector('.bills'); if (!d) return 0; d.querySelector('summary').click(); return d.querySelectorAll('input').length; })()");
  const boxes = Object.keys(typed).length, wrong = found === boxes ? [] : [`${found} boxes, and it should have ${boxes}`];
  await wait(200);
  typing = true;
  for (const [is, text] of Object.entries(typed)) {
    if (!(await tab.run(`(() => { const i = document.querySelector('.bills input[data-is="${is}"]'); i?.focus(); return !!i; })()`))) continue;
    for (const key of text) await tab.ask('Input.insertText', { text: key });
  }
  for (const type of ['keyDown', 'keyUp']) await tab.ask('Input.dispatchKeyEvent', { type, key: 'Enter', code: 'Enter', windowsVirtualKeyCode: 13 });
  const byKey = await tab.run("document.querySelector('.bills-out')?.innerText ?? ''");
  await tab.run("document.querySelector('.bills-out').innerHTML = ''; document.querySelector('[data-mine-go]').click()");
  const says = await tab.run("document.querySelector('.bills-out')?.innerText ?? ''");
  if (!/^Your bill rose \$\d/.test(says) || says !== byKey) wrong.push(`it says "${says.slice(0, 80)}", and after Enter "${byKey.slice(0, 80)}"`);
  await tab.run("document.querySelector('[data-send], [data-share]')?.click()");
  /* Some pages send what they gathered when somebody looks away. */
  await tab.run("Object.defineProperty(document, 'visibilityState', { value: 'hidden', configurable: true }); document.dispatchEvent(new Event('visibilitychange')); dispatchEvent(new Event('pagehide'))");
  await wait(500);
  const kept = await tab.run(`(async () => ({ address: location.href, title: document.title, name: window.name, cookies: document.cookie, 'local storage': JSON.stringify({ ...localStorage }), 'session storage': JSON.stringify({ ...sessionStorage }), history: JSON.stringify(history.state), databases: JSON.stringify(await indexedDB.databases()), caches: JSON.stringify(await caches.keys().catch(() => [])), 'what is passed on': passed.join(' '), links: [...document.querySelectorAll('[href], [src], [action]')].map((e) => [e.getAttribute('href'), e.getAttribute('src'), e.getAttribute('action')].join(' ')).join(' ') }))()`);
  /* Any three digits in a row of what was typed would give it away: "739" of 7391.47. Only whole numbers are looked for, so that a year isn't one. */
  const marks = Object.values(typed).flatMap((v) => [v, v.replace('.', ''), v.split('.')[0]]).filter((v) => v.length >= 4), holds = (text) => marks.some((m) => String(text).includes(m));
  for (const [where, text] of Object.entries(kept)) if (holds(text)) wrong.push(`in ${where}: ${String(text).slice(0, 120)}`);
  for (const s of sent) if (s.typing || holds(s.says)) wrong.push(`sent: ${s.says.slice(0, 160)}`);
  await tab.close();
  return wrong;
}

let bad = 0;
/** One browser for the planted leaks and a fresh one for the pages, because what a leak keeps would still be there. */
async function using(each) { const browser = await chrome(); try { return await each(browser); } finally { await browser.close(); } }
try {
  const missed = await using((browser) => Promise.all(LEAKS.map(async ([code, where]) => ((await look(browser, PAGES[0], code)).some((w) => where.test(w)) ? '' : code))));
  if (missed.some(Boolean)) { bad++; console.error(`This check is blind to:\n  ${missed.filter(Boolean).join('\n  ')}`); }
  await using(async (browser) => { for (const page of PAGES) { const wrong = await look(browser, page); if (wrong.length) { bad++; console.error(`${page.path}\n  ${wrong.join('\n  ')}`); } } });
  if (!bad) console.log(`${PAGES.length} pages keep what is typed to themselves. All ${LEAKS.length} planted leaks were found, each in its own place.`);
} finally { server?.kill(); }
process.exit(bad ? 1 : 0);
