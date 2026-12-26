/* Walks through the site as a person takes them, in a real Chrome: a site to walk on, a few tabs side by side, and a keyboard. For
   check-paths.mjs and check-box.mjs. Needs a build, or BASE=<a running site>. ONLY=<a word> walks a part. */
import { spawn } from 'node:child_process';
import { createServer } from 'node:net';
import { join } from 'node:path';
import { chrome, PHONE } from './chrome.mjs';

export const WIDE = { width: 1280, height: 900, deviceScaleFactor: 1, mobile: false };
export { PHONE };
export const wait = (ms) => new Promise((done) => setTimeout(done, ms));

/** The pages and the box as they are online. `env` is for the server, such as the state that the visitor is in. */
export async function site(env = {}) {
  if (process.env.BASE) return { base: process.env.BASE, close() {} };
  const port = await new Promise((done) => { const s = createServer().listen(0, '127.0.0.1', () => { const { port: p } = s.address(); s.close(() => done(p)); }); }), base = `http://127.0.0.1:${port}`;
  const server = spawn(process.execPath, [join(import.meta.dirname, 'serve.mjs'), String(port)], { stdio: 'ignore', env: { ...process.env, LIVE: '', BOX: 'tap', ...env } });
  for (let i = 0; !(await fetch(base).then((r) => r.ok, () => false)); i++) { if (i > 100) { server.kill(); console.error('No pages. Build the site first: npm run build:fast'); process.exit(1); } await wait(100); }
  return { base, close: () => server.kill() };
}

/** `walks` are [name, size, steps], and four of them go side by side. A walk ends at its first fault, because what comes after one says nothing. */
export async function go(walks, { base, close }) {
  const browser = await chrome(), wrong = [], only = process.env.ONLY, jobs = walks.filter(([name]) => !only || name.includes(only)), many = jobs.length, started = performance.now();
  let steps = 0;
  async function walk([name, size, take]) {
    const tab = await browser.tab(size), note = (what, saw) => { throw new Error(`${what}${saw === undefined ? '' : `. It says: ${JSON.stringify(saw).slice(0, 420)}`}`); };
    await tab.ask('Emulation.setFocusEmulationEnabled', { enabled: true });
    /** Waits until `look`, an expression in the page, gives what it should, and says what it gave when it never did. */
    const until = async (what, look, is = Boolean, most = 8000) => { let saw; steps++; for (const end = performance.now() + most; performance.now() < end; await wait(60)) { saw = await tab.run(look).catch(() => undefined); if (saw !== undefined && saw !== null && is(saw)) return saw; } return note(what, saw ?? 'nothing'); };
    const key = async (name) => { const code = { Enter: 13, Escape: 27 }[name]; for (const type of ['keyDown', 'keyUp']) await tab.ask('Input.dispatchKeyEvent', { type, key: name, code: name, windowsVirtualKeyCode: code, ...(type === 'keyDown' && name === 'Enter' && { text: '\r' }) }); };
    /** Types into a box as fingers do. A box is there when its script has taken the "readonly" away. */
    const type = async (words, { box = '#your-place, #find', enter = true } = {}) => {
      const at = `[...document.querySelectorAll(${JSON.stringify(box)})].find((i) => !i.readOnly)`;
      for (let i = 0; i < 130 && !(await tab.run(`!!${at}`).catch(() => false)); i++) await wait(60);
      await tab.run(`(() => { const i = ${at}; i.focus(); i.value = ''; i.dispatchEvent(new InputEvent('input', { bubbles: true })); })()`);
      await tab.ask('Input.insertText', { text: words });
      if (enter) await key('Enter');
    };
    /** Taps the first thing with these words in it. */
    const tap = async (text, within = '#sheet, #nexts, .help-now') => { if (!(await tab.run(`(() => { const a = [...document.querySelectorAll(${JSON.stringify(within)})].flatMap((p) => [...p.querySelectorAll('a, button')]).find((x) => x.innerText.replace(/\\s+/g, ' ').includes(${JSON.stringify(text)})); a?.click(); return !!a; })()`))) note(`nothing to tap with "${text}"`); };
    try { await take({ base, tab, note, until, key, type, tap, back: () => tab.run('history.back()'), open: (path) => tab.open(base + path) }); } catch (error) { wrong.push(`${name}: ${error.message.split('\n')[0]}`); } finally { await tab.close(); }
  }
  try { await Promise.all(Array.from({ length: 4 }, async () => { for (let job; (job = jobs.shift());) await walk(job); })); } finally { await browser.close(); close(); }
  const time = Math.round((performance.now() - started) / 1000);
  console.log(wrong.length ? `${wrong.join('\n')}\n${wrong.length} of ${many} walks end at something wrong, in ${time} seconds` : `${many} walks, ${steps} screens looked at, and each is right, in ${time} seconds`);
  process.exitCode = wrong.length ? 1 : 0;
}

/** Everything that a page holds, its addresses and what the browser keeps for it, in small letters. No typed word may be in it. */
export const EVERYWHERE = `[document.documentElement.outerHTML, decodeURIComponent(location.href), JSON.stringify(history.state), JSON.stringify(sessionStorage), JSON.stringify(localStorage), ...[...document.querySelectorAll('input')].map((i) => i.value), ...performance.getEntriesByType('resource').map((r) => decodeURIComponent(r.name))].join(' ').toLowerCase()`;
