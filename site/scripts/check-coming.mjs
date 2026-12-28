/* Opens a place's page at every step of a record's way in, with a made-up /live.json for each, and reads what it says.
   Needs a build: npm run check:coming */
import { spawn } from 'node:child_process';
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { chrome } from './chrome.mjs';

const port = Number(process.env.PORT ?? 4660), folder = mkdtempSync(join(tmpdir(), 'civic-coming-')), file = join(folder, 'live.json');
/** A town that nobody has sent anything for and whose website we don't have. A name written here gets a website some day: Walkerville did. */
const nobody = () => readFileSync(join(import.meta.dirname, '../../registry/mt.csv'), 'utf8').split('\n').map((l) => [l, ...l.split(',')])
  .find(([line, id, called, kind]) => kind === 'city' && /^[A-Z][a-z]+$/.test(called) && !line.includes('://') && !existsSync(join(import.meta.dirname, '../../places', id)));
const [dark, name] = process.env.DARK?.split(' ') ?? nobody().slice(1, 3), ago = (minutes) => new Date(Date.now() - minutes * 6e4).toISOString();
const now = (step, record = 'taxes', more = {}) => ({ id: `${dark}/${record}`, place: dark, name, record, step, since: ago(12), lat: null, lon: null, pull: 1, ...more });
const merged = (on = null, record = 'taxes') => ({ id: `${dark}/${record}`, place: dark, name, record, lights: 1, says: '', by: null, steps: { started: null, sent: ago(60), checked: ago(50), read: ago(20), merged: ago(5), on }, lat: null, lon: null });
const receipt = process.env.RECEIPT ?? 'nc/surf-city', [known, knownName] = (process.env.KNOWN ?? 'id/ammon Ammon').split(' ');
const gave = (record, state, minutes, more = {}) => ({ record, state, since: ago(minutes), ...more });
const sameTime = ago(2), its = `${name}’s taxes`, coming = `${its} are on their way in. Sent 12 minutes ago.`;

/* The line to paste asks for the budget first, and never for what somebody has already. */
const TRIES = [
  ['nothing', {}, { says: '', line: 'the budget' }],
  ['held', { now: [now('held')] }, { says: `${its} are being added right now. An agent began 12 minutes ago. When it is done, a machine checks them against the official page.` }],
  ['sent', { now: [now('sent')] }, { says: `${coming} A machine is checking them against the official page.` }],
  ['sent-by', { now: [now('sent', 'taxes', { by: 'octocat' })] }, { says: `${coming.replace(/\.$/, ' by @octocat.')} A machine is checking them against the official page.` }],
  ['sent-by-nobody-real', { now: [now('sent', 'taxes', { by: '<b>x</b>' })] }, { says: `${coming} A machine is checking them against the official page.` }],
  ['checked', { now: [now('checked')] }, { says: `${coming} A machine found every number in the document.` }],
  ['ready', { now: [now('ready')] }, { says: `${coming} The checks are done, and they go in next.` }],
  ['in', { new: [merged()] }, { says: `${its} are in. They show here with the next update.` }],
  ['here', { new: [merged(ago(2))] }, { says: `${its} are here. Load this page again to see them.` }],
  ['here-long-ago', { new: [merged(ago(300))] }, { says: '', line: 'the budget' }],
  ['budget', { now: [now('checked', 'budget')] }, { says: `${name}’s budget is on its way in. Sent 12 minutes ago. A machine found every number in the document.`, line: 'council votes' }],
  ['two', { now: [now('sent', 'laws')], new: [merged()] }, { says: `${its} are in. They show here with the next update.` }],
  ['two-files-for-one-record', { now: [{ ...now('held'), id: `${dark}/taxes-values` }], new: [merged()] }, { says: `${its} are in. They show here with the next update.` }],
  ['page-sent', { given: [gave('budget', 'waiting', 2)] }, { gave: [`Somebody sent a page for ${name}’s budget 2 minutes ago. An agent takes it from here.`], line: 'the budget' }],
  ['two-sent', { given: [gave('website', 'waiting', 2), gave('budget', 'waiting', 9)] }, { gave: [`Two addresses came in, the last one 2 minutes ago: ${name}’s own website and a page for its budget. Each is checked before anything is shown here.`] }],
  /* Its address belongs to somebody else by now, and this page was written before. KNOWN is a place with a website in our list. */
  ['website-lost', { website_lost: true }, { gave: [], link: /^Search the web for .+ website$/, to: /duckduckgo\.com\/\?q=/, at: known }],
  ['website-lost-and-found', { website_lost: true, given: [gave('website', 'shown', 60, { website: 'https://www.the-right-one.example/', by: 'program' })] },
    { gave: [`${knownName}’s own website is here now, thanks to somebody who sent an address. A program could tell that it is theirs: the-right-one.example`], link: /^[^ ]+’s own website$/, to: 'https://www.the-right-one.example/', at: known }],
  /* They said yes to one address, so the page speaks of one. */
  ['page-on-a-new-website', { given: [gave('budget', 'waiting', 2, { since: sameTime, needs: 'website' }), gave('website', 'waiting', 2, { since: sameTime })] },
    { gave: [`Somebody sent a page for ${name}’s budget 2 minutes ago. A program checks if the website it is on is ${name}’s own. Then an agent takes it from there.`] }],
  ['page-on-a-website-that-is-not-theirs', { given: [gave('website', 'unsure', 1), gave('budget', 'waiting', 60, { needs: 'website' })] },
    { gave: [`Somebody sent a page for ${name}’s budget. We couldn’t confirm that the website it is on is ${name}’s own, so nothing from it is shown.`] }],
  ['page-and-their-website', { given: [gave('website', 'shown', 1, { website: 'https://www.walkerville.example/', by: 'program' }), gave('budget', 'waiting', 60, { needs: 'website' })] },
    { gave: [`Somebody sent a page for ${name}’s budget 1 hour ago. An agent takes it from here. ${name}’s own website is here now, too: walkerville.example`] }],
  ['two-pages-and-their-website', { given: [gave('website', 'shown', 1, { website: 'https://www.walkerville.example/', by: 'program' }), gave('budget', 'waiting', 2), gave('audits', 'waiting', 9)] },
    { gave: [`Two addresses wait to be checked: a page for ${name}’s budget and a page for its audits. ${name}’s own website is here now, too: walkerville.example`] }],
  ['page-and-a-website-that-is-not-theirs', { given: [gave('website', 'unsure', 30), gave('budget', 'waiting', 2)] },
    { gave: [`Somebody sent a page for ${name}’s budget 2 minutes ago. An agent takes it from here. We couldn’t confirm an address for ${name}’s own website, so it isn’t shown.`] }],
  ['an-old-page-and-their-new-website', { given: [gave('website', 'shown', 60, { website: 'https://www.walkerville.example/', by: 'program' }), gave('budget', 'waiting', 20 * 1440)] },
    { gave: [`${name}’s own website is here now, thanks to somebody who sent an address. A program could tell that it is theirs: walkerville.example`, `Somebody sent a page for ${name}’s budget 20 days ago. An agent takes it from here.`] }],
  ['with-github', { given: [gave('budget', 'waiting', 2, { with: 'github', who: 'octocat' })] }, { gave: [`@octocat sent a page for ${name}’s budget 2 minutes ago. An agent takes it from here.`] }],
  ['with-github-on-a-strange-website', { given: [gave('website', 'unsure', 30), gave('budget', 'waiting', 2, { with: 'github', who: 'octocat', needs: 'website' })] },
    { gave: [`@octocat sent a page for ${name}’s budget 2 minutes ago. We don’t know yet if the website it is on is ${name}’s own, so it waits.`] }],
  ['with-github-and-no-name', { given: [gave('budget', 'waiting', 2, { with: 'github' })] }, { gave: [`Somebody sent a page for ${name}’s budget 2 minutes ago. An agent takes it from here.`] }],
  ['a-name-that-is-none', { given: [gave('budget', 'waiting', 2, { who: 'Call 555-0100 <b>now</b>' })] }, { gave: [`Somebody sent a page for ${name}’s budget 2 minutes ago. An agent takes it from here.`] }],
  ['website-sent', { given: [gave('website', 'waiting', 2)] }, { gave: [`Somebody sent the address of ${name}’s own website 2 minutes ago. A program checks that it is theirs. Only then is it shown here.`], link: /^Search the web/ }],
  ['website-unsure', { given: [gave('website', 'unsure', 60)] }, { gave: [`Somebody sent an address for ${name}’s own website. We couldn’t confirm that it is ${name}’s own, so it isn’t shown.`], link: /^Search the web/ }],
  ['website-proven', { given: [gave('website', 'shown', 60, { website: 'https://www.walkerville.example/', by: 'program' })] },
    { gave: [`${name}’s own website is here now, thanks to somebody who sent an address. A program could tell that it is theirs: walkerville.example`], link: /^[^ ]+’s own website$/, to: 'https://www.walkerville.example/' }],
  ['website-that-is-none', { given: [gave('website', 'shown', 60, { website: 'javascript:alert(1)', by: 'program' })] }, { gave: [], link: /^Search the web/ }],
  ['another-place', { now: [{ ...now('sent'), id: 'mt/butte/taxes', place: 'mt/butte' }] }, { says: '', line: 'the budget' }],
];
/* "2 minutes ago" counts from when a page opens, and not from when this began. */
const began = Date.now(), write = (live) => { const late = Date.now() - began; /* Once for all of them: two addresses of one moment were a millisecond apart now and then, and the page spoke of two. */ writeFileSync(file, JSON.stringify(live, (_, v) => (typeof v === 'string' && /^\d{4}-\d\d-\d\dT.*Z$/.test(v) ? new Date(Date.parse(v) + late).toISOString() : v))); };
const READ = `(async () => { await new Promise((r) => setTimeout(r, 200)); const site = document.querySelector('[data-website]'); return { says: document.querySelector('.now1')?.textContent ?? '', gave: [...document.querySelectorAll('.gave1')].map((p) => p.textContent), top: document.querySelectorAll(':is(.place-top, .sky1) .gave1').length, link: site?.textContent ?? '', to: site?.href ?? '', line: document.getElementById('line-first').textContent, wide: document.documentElement.scrollWidth > innerWidth }; })()`;

const server = spawn(process.execPath, ['scripts/serve.mjs', String(port)], { env: { ...process.env, LIVE: file }, stdio: 'ignore' });
let bad = 0;
const browser = await chrome();
try {
  writeFileSync(file, '{}');
  for (let i = 0; i < 50; i++) if (await fetch(`http://127.0.0.1:${port}/live.json`).then((r) => r.ok, () => false)) break; else await new Promise((r) => setTimeout(r, 100));
  const tab = await browser.tab();
  for (const [width, height] of [[390, 844], [1440, 900]]) {
    await tab.resize({ width, height, deviceScaleFactor: 1, mobile: width < 700 });
    for (const [step, live, want] of TRIES) {
      write({ now: [], new: [], ...live });
      await tab.open(`http://127.0.0.1:${port}/${want.at ?? dark}`);
      const got = await tab.run(READ), line = `Show me what ${name}, Montana is missing on civic.sh${want.line && want.line !== 'the budget' ? `, starting with ${want.line}` : '. Just look'}`;
      if (JSON.stringify(got.gave) !== JSON.stringify(want.gave ?? [])) { bad++; console.log(`FAIL ${step} at ${width}: it should say ${JSON.stringify(want.gave ?? [])} and says ${JSON.stringify(got.gave)}`); }
      if (got.top > 1) { bad++; console.log(`FAIL ${step} at ${width}: ${got.top} paragraphs stand above the place's own answer`); }
      if (want.link && !want.link.test(got.link) || want.to && !(want.to instanceof RegExp ? want.to.test(got.to) : got.to === want.to)) { bad++; console.log(`FAIL ${step} at ${width}: the link to its own website is "${got.link}", ${got.to}`); }
      if (got.says !== (want.says ?? '')) { bad++; console.log(`FAIL ${step} at ${width}: it should say "${want.says}" and says "${got.says}"`); }
      if (!want.at && !got.line.startsWith(line)) { bad++; console.log(`FAIL ${step} at ${width}: the line should begin "${line}", and is "${got.line}"`); }
      if (got.wide) { bad++; console.log(`FAIL ${step} at ${width}: the page is wider than the screen`); }
    }
    /* On a town with a receipt of its own, too, it stands above everything the page says. */
    write({ now: [], new: [], given: [gave('website', 'waiting', 2)] });
    await tab.open(`http://127.0.0.1:${port}/${receipt}`);
    const above = await tab.run(`(async () => { await new Promise((r) => setTimeout(r, 200)); const says = document.querySelector('.gave1'), slip = document.querySelector('.slip'), first = document.querySelector('.town1 h1') ?? slip; return says && slip ? says.getBoundingClientRect().bottom <= first.getBoundingClientRect().top : \`\${says ? '' : 'nothing is said'} \${slip ? '' : 'no receipt'}\`; })()`);
    if (above !== true) { bad++; console.log(`FAIL ${receipt} at ${width}: what somebody sent should stand above the receipt. ${above}`); }
  }
} finally { await browser.close(); server.kill(); rmSync(folder, { recursive: true }); }
console.log(bad ? `${bad} wrong` : `A record on its way in is told right at ${TRIES.length} steps, on a phone and a wide screen`);
process.exit(bad ? 1 : 0);
