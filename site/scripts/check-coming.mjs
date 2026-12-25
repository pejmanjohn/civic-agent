/* Opens a place's page at every step of a record's way in, with a made-up /live.json for each, and reads what it says.
   Needs a build and agent-browser: npm run check:coming     SHOTS=<folder> keeps a picture of every step. */
import { execFileSync, spawn } from 'node:child_process';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const port = Number(process.env.PORT ?? 4660), shots = process.env.SHOTS, folder = mkdtempSync(join(tmpdir(), 'civic-coming-')), file = join(folder, 'live.json');
const [dark, name] = (process.env.DARK ?? 'mt/walkerville Walkerville').split(' '), ago = (minutes) => new Date(Date.now() - minutes * 6e4).toISOString();
const now = (step, record = 'taxes', more = {}) => ({ id: `${dark}/${record}`, place: dark, name, record, step, since: ago(12), lat: null, lon: null, pull: 1, ...more });
const merged = (on = null, record = 'taxes') => ({ id: `${dark}/${record}`, place: dark, name, record, lights: 1, says: '', by: null, steps: { started: null, sent: ago(60), checked: ago(50), read: ago(20), merged: ago(5), on }, lat: null, lon: null });
const its = `${name}’s taxes`, coming = `${its} are on their way in. Sent 12 minutes ago.`;

const TRIES = [
  ['nothing', {}, { top: '', blink: '', on: '', pin: 'Off' }],
  ['held', { now: [now('held')] }, { top: `${its} are being added right now. An agent began 12 minutes ago. When it is done, a machine checks them against the official page.`, blink: 'taxes', on: '', pin: 'On its way', tile: 'Being added, 12 minutes ago' }],
  ['sent', { now: [now('sent')] }, { top: `${coming} A machine is checking them against the official page.`, blink: 'taxes', on: '', pin: 'On its way', tile: 'Sent 12 minutes ago' }],
  ['sent-by', { now: [now('sent', 'taxes', { by: 'octocat' })] }, { top: `${coming.replace(/\.$/, ' by @octocat.')} A machine is checking them against the official page.`, blink: 'taxes', on: '', pin: 'On its way' }],
  ['sent-by-nobody-real', { now: [now('sent', 'taxes', { by: '<b>x</b>' })] }, { top: `${coming} A machine is checking them against the official page.`, blink: 'taxes', on: '', pin: 'On its way' }],
  ['checked', { now: [now('checked')] }, { top: `${coming} A second agent reads them next.`, blink: 'taxes', on: '', pin: 'On its way', tile: 'Waiting for a reader' }],
  ['ready', { now: [now('ready')] }, { top: `${coming} The checks are done, and they go in next.`, blink: 'taxes', on: '', pin: 'On its way', tile: 'Going in next' }],
  ['in', { new: [merged()] }, { top: `${its} are in. They show here with the next update.`, blink: '', on: 'taxes', pin: 'On', tile: 'In. Shows here soon' }],
  ['here', { new: [merged(ago(2))] }, { top: `${its} are here. Load this page again to see them.`, blink: '', on: 'taxes', pin: 'On', tile: 'Load the page again' }],
  ['here-long-ago', { new: [merged(ago(300))] }, { top: '', blink: '', on: '', pin: 'Off' }],
  ['budget', { now: [now('checked', 'budget')] }, { top: `${name}’s budget is on its way in. Sent 12 minutes ago. A second agent reads it next.`, blink: 'budget', on: '', pin: 'On its way' }],
  ['two', { now: [now('sent', 'laws')], new: [merged()] }, { top: `${its} are in. They show here with the next update. ${name}’s votes and laws are on their way in. Sent 12 minutes ago. A machine is checking them against the official page.`, blink: 'laws', on: 'taxes', pin: 'On' }],
  ['two-files-for-one-record', { now: [{ ...now('held'), id: `${dark}/taxes-values` }], new: [merged()] }, { top: `${its} are in. They show here with the next update.`, blink: '', on: 'taxes', pin: 'On' }],
  ['another-place', { now: [{ ...now('sent'), id: 'mt/butte/taxes', place: 'mt/butte' }] }, { top: '', blink: '', on: '', pin: 'Off' }],
];
const READ = `(async () => { await new Promise((r) => setTimeout(r, 250)); const recs = [...document.querySelectorAll('.leaf')].map((x) => x.dataset.rec), sq = [...document.querySelectorAll('.coming .m i')], pick = (c) => sq.flatMap((x, i) => (x.classList.contains(c) ? [recs[i]] : [])).join(' '), box = document.querySelector('.coming'), busy = document.querySelector('.leaf.busy .st');
  return { top: box ? box.querySelector('div').textContent.replace(/([.])(?=[A-Z])/g, '$1 ') : '', blink: pick('blink'), on: pick('on'), pin: [...document.querySelectorAll('.pin')].find((p) => p.querySelector('b').textContent === ${JSON.stringify(name)})?.lastChild.textContent ?? 'none', tile: busy?.textContent ?? '', start: document.querySelector('.start pre')?.textContent ?? '', wide: document.documentElement.scrollWidth > innerWidth, seen: box ? box.getBoundingClientRect().bottom < innerHeight : true }; })()`;

const server = spawn(process.execPath, ['scripts/serve.mjs', String(port)], { env: { ...process.env, LIVE: file }, stdio: 'ignore' });
let bad = 0;
const run = (session, ...args) => execFileSync('agent-browser', ['--session', session, ...args], { encoding: 'utf8' });
try {
  writeFileSync(file, '{}');
  for (let i = 0; i < 50; i++) if (await fetch(`http://127.0.0.1:${port}/live.json`).then((r) => r.ok, () => false)) break; else await new Promise((r) => setTimeout(r, 100));
  const session = 'civic-coming';
  for (const [width, height] of [[390, 844], [1440, 900]]) {
    run(session, 'set', 'viewport', String(width), String(height));
    for (const [step, live, want] of TRIES) {
      writeFileSync(file, JSON.stringify({ now: [], new: [], ...live }));
      run(session, 'open', `http://127.0.0.1:${port}/${dark}`);
      const got = JSON.parse(run(session, 'eval', READ)), wrong = Object.entries(want).filter(([k, v]) => got[k] !== v);
      if (step === 'budget' && /add (the )?budget/.test(got.start)) wrong.push(['start', 'a record nobody has']);
      if (got.wide) wrong.push(['wide', false]);
      if (!got.seen) wrong.push(['seen', 'on the first screen']);
      if (shots) run(session, 'screenshot', join(shots, `${step}-${width}.png`));
      for (const [k, v] of wrong) { bad++; console.log(`FAIL ${step} at ${width}: ${k} should be "${v}" and is "${got[k]}"`); }
    }
  }
  run(session, 'close');
} finally { server.kill(); rmSync(folder, { recursive: true }); }
console.log(bad ? `${bad} wrong` : `A record on its way in is told right at ${TRIES.length} steps, on a phone and a wide screen`);
process.exit(bad ? 1 : 0);
