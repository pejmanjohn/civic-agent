/* What leaves the page with a question, and what comes back too late. In a real Chrome, with a server that is slow or gone: no typed word
   stands in an address, a late answer never takes the numbers to call off the screen, and an address in a cry for help goes nowhere when
   nobody could listen. Needs a build, or BASE=<a running site>.   npm run check:asked */
import { spawn } from 'node:child_process';
import { createServer } from 'node:net';
import { join } from 'node:path';
import { chrome, PHONE } from './chrome.mjs';

const wait = (ms) => new Promise((done) => setTimeout(done, ms));
let base = process.env.BASE, server;
if (!base) {
  const port = await new Promise((done) => { const s = createServer().listen(0, '127.0.0.1', () => { const { port: p } = s.address(); s.close(() => done(p)); }); });
  base = `http://127.0.0.1:${port}`;
  server = spawn(process.execPath, [join(import.meta.dirname, 'serve.mjs'), String(port)], { stdio: 'ignore', env: { ...process.env, LIVE: '' } });
  for (let i = 0; !(await fetch(base).then((r) => r.ok, () => false)); i++) { if (i > 100) { server.kill(); console.error('No pages. Build the site first: npm run build:fast'); process.exit(1); } await wait(100); }
}
/** `slow` is how long an answer takes, by a word of the question. `gone` are the paths that don't answer. */
const between = ({ slow = {}, gone = [] }) => `{ const real = window.fetch; window.fetch = async (at, how) => { const path = new URL(String(at), location.href).pathname; if (${JSON.stringify(gone)}.includes(path)) throw new TypeError('Failed to fetch'); const reply = await real(at, how); for (const [word, ms] of Object.entries(${JSON.stringify(slow)})) if (String(how?.body ?? '').includes(word)) await new Promise((r) => setTimeout(r, ms)); return reply; }; }`;
const READY = `!!document.querySelector('#your-place:not([readonly]), #find:not([readonly])')`, SAYS = `document.querySelector('main, body').innerText.replace(/\\s+/g, ' ')`;
const browser = await chrome(), wrong = [];
async function walk(name, how, take) {
  const tab = await browser.tab(PHONE), asked = [];
  tab.hear((m) => { if (m.method === 'Network.requestWillBeSent') asked.push({ at: decodeURIComponent(m.params.request.url.replaceAll('+', ' ')).toLowerCase(), body: m.params.request.postData ?? '' }); });
  await tab.ask('Network.enable'); await tab.ask('Emulation.setFocusEmulationEnabled', { enabled: true });
  await tab.ask('Page.addScriptToEvaluateOnNewDocument', { source: between(how) });
  const until = async (what) => { for (let i = 0; i < 130; i++) { if (await tab.run(what).catch(() => false)) return true; await wait(60); } return false; };
  const type = async (words) => { await until(READY); await tab.run(`(() => { const i = document.querySelector('#your-place, #find'); i.focus(); i.value = ${JSON.stringify(words)}; i.dispatchEvent(new InputEvent('input', { bubbles: true })); })()`); await wait(how.pause ?? 0); await tab.run(`document.querySelector('#your-place, #find').dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true }))`); };
  const fail = (what) => wrong.push(`${name}: ${what}`);
  await take({ tab, asked, until, type, fail, says: () => tab.run(SAYS) });
  await tab.close();
}
const HELP = /911|988|799-7233/;
await Promise.all([
  walk('words after one of our questions', { pause: 700 }, async ({ tab, asked, until, type, fail }) => {
    await tab.open(base + '/'); await until(READY);
    if (!(await tab.run(`(() => { const a = document.querySelector('[data-blank], .starts a, .starts button'); a?.click(); return !!a; })()`))) fail('there is no question of ours to tap');
    await wait(300); await type('he waits outside my job'); await wait(1500);
    const out = asked.find((a) => /waits|outside/.test(a.at)); if (out) fail(`typed words stand in an address: ${out.at}`);
    if (!asked.some((a) => /waits/.test(a.body))) fail('the words never left the page, so this says nothing');
  }),
  walk('a name', { pause: 700 }, async ({ tab, asked, type, fail }) => {
    await tab.open(base + '/about'); await type('zebra springs'); await wait(1200);
    const out = asked.find((a) => /zebra/.test(a.at)); if (out) fail(`typed words stand in an address: ${out.at}`);
  }),
  walk('a late answer', { slow: { spend: 1800 } }, async ({ tab, until, type, fail, says }) => {
    await tab.open(base + '/'); await type('how much does tulsa oklahoma spend on police'); await wait(200); await type('i smell gas in my kitchen');
    if (!(await until(`/911/.test(${SAYS})`))) fail('the numbers to call never came');
    const before = await says(); await wait(2600); const after = await says();
    if (before !== after) fail(`a late answer took the help away. It says: ${after.slice(0, 160)}`);
  }),
  walk('an address and nobody who listens', { gone: ['/answer'] }, async ({ tab, asked, type, fail, says }) => {
    await tab.open(base + '/'); await type('12 Oak St Columbus OH, please send someone right now'); await wait(1500);
    if (asked.some((a) => /\/address$/.test(a.at))) fail('the message goes to the address search'); const now = await says();
    if (!HELP.test(now)) fail(`no number to call. It says: ${now.slice(0, 160)}`);
  }),
]);
await browser.close(); server?.kill();
for (const w of wrong) console.error(w);
console.log(wrong.length ? `${wrong.length} wrong` : 'No typed word stands in an address, no late answer takes the help away, and no address goes out when nobody listens');
process.exit(wrong.length ? 1 : 0);
