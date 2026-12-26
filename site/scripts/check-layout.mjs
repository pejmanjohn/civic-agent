/* Runs scripts/layout-check.js on every page given, or on the main pages, the answers and the sources in dist, at five widths, in a real
   Chrome: sideways scroll, words cut off or printed over others. About a minute for 180 pages, because twelve tabs work side by side.
   node scripts/check-layout.mjs [path ...]   DIST, WIDTHS and TABS change the defaults. BASE takes the pages from a server that runs. */
import { spawn } from 'node:child_process';
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { get } from 'node:http';
import { availableParallelism } from 'node:os';
import { join, resolve } from 'node:path';
import { chrome } from './chrome.mjs';

const here = import.meta.dirname, dist = resolve(here, '..', process.env.DIST ?? 'dist'), measure = readFileSync(join(here, 'layout-check.js'), 'utf8');
if (!existsSync(join(dist, 'index.html'))) { console.error(`There are no pages in ${dist}. Build the site first: npm run build`); process.exit(1); }
const html = (folder, deep) => readdirSync(join(dist, folder), { recursive: deep }).filter((f) => f.endsWith('.html')).map((f) => join(folder, f).slice(0, -5));
const RECORDS = /^wa\/(?:about|audits|budget|elections|laws|lawsuits|meetings|officials|payments|results|services|spending|taxes)-/;
const some = ['wa', 'wa/spending', 'wa/places', 'wa/compare', 'wa/payments', 'wa/payments/largest', 'wa/spokane', 'wa/king-county', 'wa/schools/seattle', 'or', 'tx', 'pr', 'oh/ask/reading'];
const all = () => [...html('.', false).filter((p) => !/^(?:..|_.*)$/.test(p)), ...some, ...['records', 'wa/answers', 'us'].flatMap((f) => html(f, true)), ...html('wa', false).filter((p) => RECORDS.test(p))];
const pages = (process.argv.length > 2 ? process.argv.slice(2) : [...new Set(all())]).map((p) => `/${p.replace(/^\//, '').replace(/(^|\/)index$/, '$1')}`), widths = (process.env.WIDTHS ?? '1440 1024 820 390 320').split(' ').map(Number);

const port = 4300 + (process.pid % 600), base = process.env.BASE ?? `http://127.0.0.1:${port}`, server = process.env.BASE ? undefined : spawn(process.execPath, [join(here, 'serve.mjs'), String(port)], { env: { ...process.env, DIST: dist }, stdio: 'ignore' });
/* fetch() can bring down the whole program when a server isn't there yet (setTypeOfService EINVAL in Node 24). */
const status = (url) => new Promise((done) => { get(url, { agent: false }, (r) => { r.resume(); done(r.statusCode); }).on('error', () => done(0)); });
for (let i = 0; i < 100 && (await status(base + '/')) !== 200; i++) await new Promise((done) => setTimeout(done, 100));
const browser = await chrome(), started = performance.now(), wrong = [], jobs = widths.flatMap((width) => pages.map((page) => ({ width, page })));
let looked = 0;
await Promise.all(Array.from({ length: Number(process.env.TABS ?? Math.min(12, 2 * availableParallelism())) }, async () => {
  const tab = await browser.tab();
  /* Without this a tab behind another sleeps: a map never begins, and its names stand where a wide screen has them. */
  await tab.ask('Emulation.setFocusEmulationEnabled', { enabled: true });
  for (let job; (job = jobs.shift());) {
    const { width, page } = job, at = `${page} at ${width}`;
    try {
      const code = await status(base + page);
      if (code !== 200) { wrong.push(`${at}: answered ${code}, so there is no page to check`); continue; }
      await tab.resize({ width, height: 900, deviceScaleFactor: 1, mobile: false });
      await tab.open(base + page);
      if (await tab.run(`!!document.querySelector('.state-map')`)) { await tab.run(`document.querySelector('.state-map').scrollIntoView({ block: 'center' }); 1`); await new Promise((done) => setTimeout(done, 700)); }
      const found = await tab.run(measure);
      if (found.length !== 0 && found !== '[]') wrong.push(`${at}: ${typeof found === 'string' ? found : JSON.stringify(found)}`);
      looked++;
    } catch (error) { wrong.push(`${at}: ${error.message.split('\n')[0]}`); }
  }
  await tab.close();
}));
await browser.close(); server?.kill();
for (const w of wrong.slice(0, 60)) console.error(w.slice(0, 600));
console.log(wrong.length ? `${wrong.length} with problems` : `No layout problems on ${pages.length} pages at ${widths.length} widths, ${looked} looked at in ${Math.round((performance.now() - started) / 1000)} seconds`);
process.exit(wrong.length || !looked ? 1 : 0);
