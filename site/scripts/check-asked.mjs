/* The four things that must never happen in a box, in a real Chrome:
     1. Somebody presses Enter in any box, whatever they typed, and at any moment after it no number to call is on the screen, unless a
        finished answer or a page stands there.
     2. A typed word reaches another company without a tap on a screen that shows that text.
     3. Something older replaces something newer, in whatever order it comes back, or an error opens a page.
     4. Something that worked no longer works: a question ends in its answer, and the name of a place or a ZIP code in its page.
   84 phrases stand in 7 places of an address each, and 200 questions are ordinary ones. Every answer comes back after a time by chance, and
   some never do. Needs a build, or BASE=<a running site>. SEED=<number> repeats an order.   npm run check:asked */
import { spawn } from 'node:child_process';
import { createServer } from 'node:net';
import { join } from 'node:path';
import { readFileSync } from 'node:fs';
import { chrome, PHONE } from './chrome.mjs';
import { plainly } from '../src/country/help.ts';
import { withoutStreet } from '../src/country/typed.ts';

const wait = (ms) => new Promise((done) => setTimeout(done, ms));
let base = process.env.BASE, server;
if (!base) {
  const port = await new Promise((done) => { const s = createServer().listen(0, '127.0.0.1', () => { const { port: p } = s.address(); s.close(() => done(p)); }); });
  base = `http://127.0.0.1:${port}`;
  server = spawn(process.execPath, [join(import.meta.dirname, 'serve.mjs'), String(port)], { stdio: 'ignore', env: { ...process.env, LIVE: '' } });
  for (let i = 0; !(await fetch(base).then((r) => r.ok, () => false)); i++) { if (i > 100) { server.kill(); console.error('No pages. Build the site first: npm run build:fast'); process.exit(1); } await wait(100); }
}
/** The same numbers again for the same seed. */
const SEED = Number(process.env.SEED ?? 20261225), chance = (seed) => () => { seed = (seed + 0x6d2b79f5) | 0; let t = Math.imul(seed ^ (seed >>> 15), 1 | seed); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };

/* ---------- what people type ---------- */
/** What stands with an address: a cry for help that no list of words knows, a question, or nothing that matters. */
const PHRASES = `child choking|baby not moving|someone broke in|he found us|she wont wake up|grandpa fell|my chest hurts|theres a man in my yard|please hurry|need insulin|cant breathe right|smoke in the hall|he took the kids|i cut too deep|no heat with a newborn|he is back|water rising fast|neighbor screaming|i took all of them|he has my phone
they are fighting again|loud bangs next door|door kicked in|blood everywhere|my son is gone|mom isnt breathing|im hiding|she is locked in|he said he will do it tonight|dad is drunk again|dog bit my kid|car in the river|tree on the house|fell off the roof|stroke i think|the baby is blue|seizure wont stop|he followed me home|men with bats|hostage
no puedo respirar bien|mi esposo me encontro|se cayo mi abuela|hay un hombre afuera|mi hijo no despierta|vengan rapido|tengo miedo|nos quiere hacer dano|huele raro|no hay nadie mas
in back by the shed|blue door|ring twice|gate code 4411|second floor on the left|ask for dana|use the side entrance|near the school|across from the park|red truck outside
what is the property tax|how much crime is there|who is the mayor|is the water safe|when is trash day|what does the school spend|is parking allowed|how old is the house|can i build a shed|who plows the snow
dont call back|text me|its urgent|asap|now|sos|emergency|not a joke|hurry up|quick|tonight|right now|thank you|for my mother`.split(/[|\n]/);
const HOMES = [['84', 'Cedar Rd', 'Toledo', 'OH', '43604'], ['1207', 'Maple Ave', 'Columbus', 'OH', '43215'], ['310', 'W Birch St', 'Boise', 'ID', '83702'], ['4512', 'Juniper Lane', 'Tampa', 'FL', '33602'], ['9', 'Willow Ct', 'Bangor', 'ME', '04401'], ['2250', 'Alder Blvd', 'Tucson', 'AZ', '85701'], ['77', 'Spruce Dr', 'Dover', 'DE', '19901']];
const PLACES = [
  ([n, s, t, st, z], w) => `${w} ${n} ${s}, ${t}, ${st} ${z}`, ([n, s, t, st, z], w) => `${n} ${w} ${s}, ${t}, ${st} ${z}`, ([n, s, t, st, z], w) => `${n} ${s} ${w}, ${t}, ${st} ${z}`, ([n, s, t, st, z], w) => `${n} ${s}, ${w} ${t}, ${st} ${z}`,
  ([n, s, t, st, z], w) => `${n} ${s}, ${t} ${w} ${st} ${z}`, ([n, s, t, st, z], w) => `${n} ${s}, ${t}, ${st} ${w} ${z}`, ([n, s, t, st, z], w) => `${n} ${s}, ${t}, ${st} ${z} ${w}`,
];
const CASES = PHRASES.flatMap((w, i) => PLACES.map((put, k) => { const home = HOMES[(i + k) % HOMES.length]; return { typed: put(home, w), home }; }));
/** What the box takes for an address. Everything else is a question. */
const isAddress = (typed) => 'address' in withoutStreet(typed);
/** Every box of the site that somebody can type into. */
const BOXES = [['/', '#your-place'], ['/about', '#find'], ['/oh/toledo', '#find'], ['/oh', '#your-place'], ['/us/answers/is-my-water-safe', '#cp-place'], ['/build', '#your-place'], ['/no-such-page', '#your-place'], ['/send', '#send-place'], ['/send', '#send-link'], ['/wa/payments', '#q'], ['/wa/places', '#place-find'], ['/tribes', '[data-find]']];

/* ---------- the browser ---------- */
/** Runs before every page. Answers wait for a time by chance, some fail, and from the first Enter on each change of the screen is looked at. */
const WATCH = (seed, slow, lost) => `{
  const chance = (${chance})(${seed}), real = window.fetch;
  window.fetch = async (at, how) => { const path = new URL(String(at), location.href).pathname, ms = chance() * ${slow}, gone = path !== '/where' && chance() < ${lost}; const reply = gone ? undefined : await real(at, how); await new Promise((r) => setTimeout(r, ms)); if (gone) throw new TypeError('Failed to fetch'); return reply; };
  const sees = (e) => { const r = e.getBoundingClientRect(); return r.width > 0 && r.height > 0 && r.bottom > 0 && r.top < innerHeight && e.checkVisibility(); };
  window.numbers = () => [...document.querySelectorAll('a[href^="tel:"]')].some(sees);
  window.shown = () => (document.querySelector('.ans-look .look-at')?.textContent ?? '');
  window.gap = (what) => window.gapped(what);
  window.finished = () => [...document.querySelectorAll('.ans[data-kind=answer]')].some(sees) || !!document.querySelector('.over');
  const look = () => { if (window.after && !window.numbers() && !window.finished()) window.gap(window.after); };
  addEventListener('DOMContentLoaded', () => new MutationObserver(look).observe(document.documentElement, { childList: true, subtree: true, attributes: true, characterData: true }));
  setInterval(look, 25);
}`;
const HELPERS = `window.box = async (at) => { for (let i = 0; i < 200; i++) { const b = document.querySelector(at); if (b && !b.readOnly) return b; await new Promise((r) => setTimeout(r, 40)); } throw new Error('no box ' + at); };
  /* Whoever goes to a box further down has scrolled there. */ window.put = async (at, words) => { const b = await box(at); window.after = ''; b.focus(); b.value = words; b.dispatchEvent(new InputEvent('input', { bubbles: true })); b.typed = words; return b; };
  /* Help for the message before can come while somebody types the next one. It takes the cursor, so they go back to the box. */
  window.press = (b, words) => { if (document.activeElement !== b) { b.focus(); b.value = b.typed; } const e = new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true }); window.after = words; if (b.dispatchEvent(e) && b.form) b.form.requestSubmit(); if (!window.numbers()) window.gap('at once: ' + words); }; 1`;
const LOCAL = new URL(base).hostname === '127.0.0.1';
let people = 0;
const browser = await chrome(), wrong = [], counts = { typed: 0, questions: 0, taps: 0, orders: 0, names: 0 };
const fail = (n, what) => wrong.push(`${n}. ${what}`);
async function tab(path, { seed = SEED, slow = 0, lost = 0, size = PHONE, more = '' } = {}) {
  const t = await browser.tab(size), asked = [], went = [], gaps = [];
  t.hear((m) => { if (m.method === 'Runtime.bindingCalled') gaps.push(m.params.payload); if (m.method === 'Network.requestWillBeSent') asked.push({ at: decodeURIComponent(m.params.request.url.replaceAll('+', ' ')), body: m.params.request.postData ?? '', page: m.params.type === 'Document' }); if (m.method === 'Page.frameNavigated' && !m.params.frame.parentId) went.push(new URL(m.params.frame.url).pathname); });
  await t.ask('Runtime.addBinding', { name: 'gapped' }); await t.ask('Network.enable'); await t.ask('Emulation.setFocusEmulationEnabled', { enabled: true });
  await t.ask('Page.addScriptToEvaluateOnNewDocument', { source: WATCH(seed, slow, lost) + more });
  /** A Worker on this computer counts what each visitor asks, and here everybody has the same address. */
  const visitor = () => (LOCAL ? t.ask('Network.setExtraHTTPHeaders', { headers: { 'CF-Connecting-IP': `10.${++people >> 16 & 255}.${people >> 8 & 255}.${people & 255}` } }) : undefined);
  await visitor();
  await t.open(base + path); await t.run(HELPERS);
  const until = async (what, most = 6000) => { for (const end = performance.now() + most; performance.now() < end; await wait(40)) if (await t.run(what).catch(() => false)) return true; return false; };
  return { ...t, asked, went, gaps, until, visitor };
}

/* 1 and 2: every phrase in every place, on the home page and in the header, and in turn in every other box. */
const lanes = [];
for (const [b, [path, at]] of BOXES.entries()) {
  /* A question opens a page from everywhere but the home page, so most of them are asked there. */
  const mine = CASES.filter((c, i) => (b === 0 ? !isAddress(c.typed) || i % 2 : b === 1 ? (isAddress(c.typed) ? !(i % 2) : i % 9 === 0) : i % 12 === b)), parts = b < 2 ? 4 : 1;
  for (let k = 0; k < parts; k++) lanes.push(async () => {
    const t = await tab(path, { seed: SEED + b * 10 + k, slow: 260, lost: 0.15 }), from = t.asked.length;
    for (const { typed } of mine.filter((_, i) => i % parts === k)) {
      if (counts.typed % 8 === 0) await t.visitor();
      const before = t.asked.length, look = await t.run(`(async () => { const b = await put(${JSON.stringify(at)}, ${JSON.stringify(typed)}); await new Promise((r) => setTimeout(r, ${(typed.length % 4) * 70})); press(b, ${JSON.stringify(typed)}); await new Promise((r) => setTimeout(r, 30)); return document.querySelector('.ans-help') ? 'help' : shown(); })()`).catch(() => '');
      counts.typed++;
      if (isAddress(typed) && !look) fail(4, `${path} ${at}: neither help nor the address stands there. ${typed}`);
      /* The address on the screen is a piece of what they typed, and all of it from the number on. */
      if (isAddress(typed) && look !== 'help' && !typed.endsWith(look)) fail(2, `${path} ${at}: the screen shows other letters. ${typed} -> ${look}`);
      const out = t.asked.slice(before).filter((a) => /\/address$/.test(a.at)); if (out.length) fail(2, `${path} ${at}: it went out without a tap. ${out[0].body.slice(0, 90)}`);
      if (path !== '/' && !isAddress(typed) && !plainly(typed)) { for (let i = 0; i < 12 && t.went.at(-1) === path; i++) await wait(40); await t.open(base + path); await t.run(HELPERS); }
    }
    await wait(500);
    for (const g of t.gaps) fail(1, `${path} ${at}: no number to call on the screen. ${g}`);
    const other = t.asked.slice(from).find((a) => new URL(a.at.split(' ')[0]).origin !== new URL(base).origin); if (other) fail(2, `Somebody else is asked: ${other.at}`);
    await t.close();
  });
}
/* 1 and 4: ordinary questions, with a number in the same moment and the answer of the server in the end. The numbers don't move when it comes. */
/** What the server of this very site says to the same words. */
const says = async (body) => { const r = await fetch(`${base}/answer`, { method: 'POST', headers: { 'content-type': 'application/json', ...(LOCAL && { 'CF-Connecting-IP': `10.9.${++people >> 8 & 255}.${people & 255}` }) }, body: JSON.stringify(body) }); return r.ok ? r.json() : undefined; };
const ready = !!(await says({ q: 'crime in toledo ohio' })), STATE = (await (await fetch(`${base}/where`)).json()).state, WAYS = ['things', 'numbers', 'other'].flatMap((f) => readFileSync(join(import.meta.dirname, `../../mcp/ways/${f}.tsv`), 'utf8').split('\n').filter((l) => l && !l.startsWith('#')).map((l) => l.split('\t').sort((a, b) => b.length - a.length)[0]));
const ASKED = ['someone fell at 12-B Maple St, Salem OR', 'what were the 2024 taxes in 98101', ...Array.from({ length: 200 }, (_, i) => WAYS[Math.floor((i * WAYS.length) / 200)].replaceAll('{place}', ['Toledo, OH', 'boise idaho', 'Tampa FL', 'tulsa oklahoma'][i % 4]).replaceAll('{state}', 'Ohio'))].filter((q) => !isAddress(q));
const WIDE = { width: 1280, height: 800, deviceScaleFactor: 1, mobile: false }, moves = [];
if (ready) for (let k = 0; k < 6; k++) lanes.push(async () => {
  const [path, at] = k % 3 === 2 ? ['/about', '#find'] : ['/', '#your-place'], t = await tab(path, { size: k % 2 ? WIDE : PHONE });
  /** The home page goes on with the town of the last answer. */
  let place, last;
  for (const q of ASKED.filter((_, i) => i % 6 === k)) {
    await t.visitor();
    const want = await says({ q: withoutStreet(q).words, ...(STATE && { state: STATE }), ...(place && { place }), ...(last && { last }) });
    const calm = `(() => { const c = [...document.querySelectorAll('.ans-calm')].find((e) => e.checkVisibility()); if (!c) return null; const { left, top, height } = c.getBoundingClientRect(); return [left, top + scrollY, height].map(Math.round); })()`;
    const first = await t.run(`(async () => { press(await put('${at}', ${JSON.stringify(q)}), ${JSON.stringify(q)}); return ${calm}; })()`);
    counts.questions++;
    const there = await t.until(`(document.querySelector('#sheet .ans-q, .help-now .ans-q')?.innerText ?? '').replace(/\\s+/g, ' ').trim() === ${JSON.stringify(want.question.replace(/\s+/g, ' ').trim())} || (${JSON.stringify(want.kind)} === 'place' && location.pathname === ${JSON.stringify(want.place?.link ?? '')})`, 4000);
    if (!there) fail(4, `${path}: "${q.slice(0, 90)}" ends in "${await t.run(`document.querySelector('#sheet .ans-q, .help-now .ans-q')?.innerText`)}" and not in "${want.question}"`);
    const after = t.went.length > 1 ? null : await t.run(calm);
    if (after && first && want.kind !== 'urgent' && (first[0] !== after[0] || first[1] !== after[1])) moves.push(`${path} ${k % 2 ? 'wide' : 'phone'} ${want.kind} ${first} -> ${after}`);
    for (const g of t.gaps.splice(0)) fail(1, `${path}: ${g}`);
    place = want.place?.id ?? place; last = [want.link, want.near?.link].find((l) => l?.includes('/ask/')) ?? last;
    /* After a question back the next words are about that one, and help stays until somebody clearly asks something else. */
    if (path !== '/' || !there || t.went.length > 1 || ['choose', 'urgent', 'place'].includes(want.kind)) { await t.run('history.replaceState(null, "")').catch(() => {}); await t.open(base + path); await t.run(HELPERS); t.went.length = 1; place = last = undefined; }
  }
  await t.close();
});
/* 2: with a tap, exactly the text on the screen goes to our own server, and it says that somebody saw it. The numbers stay while it looks.
   The reply stands on the same page, the address is in no address and no history, and Back leads to the screen before. */
const TITLE = `document.title.startsWith('Who decides things at your address')`, HISTORY = `JSON.stringify([location.href, history.state, { ...sessionStorage }, { ...localStorage }])`;
for (const [i, { typed }] of CASES.filter((c) => isAddress(c.typed) && !plainly(c.typed)).filter((_, i) => i % 31 === 7).entries()) lanes.push(async () => {
  const [path, at] = BOXES[i % BOXES.length], t = await tab(path);
  const said = await t.run(`(async () => { press(await put(${JSON.stringify(at)}, ${JSON.stringify(typed)}), 'before the tap'); await new Promise((r) => setTimeout(r, 200)); const look = shown(); document.querySelector('.ans-look .btn')?.click(); if (!numbers()) gap('while it is looking'); return { look, help: !!document.querySelector('.ans-help') }; })()`);
  if (!said.help) {
    counts.taps++;
    if (!(await t.until(TITLE))) fail(4, `${path}: "Look it up" opens nothing for ${typed}`);
    const sent = t.asked.filter((a) => /\/address$/.test(a.at)), body = new URLSearchParams(sent[0]?.body ?? '');
    if (sent.length !== 1 || body.get('address') !== said.look || body.get('seen') !== 'yes') fail(2, `${path}: the screen shows "${said.look}", and "${body.get('address')}" goes out`);
    if (!(await t.run('numbers()'))) fail(1, 'No number stands over the reply');
    const held = await t.run(HISTORY); if (held.includes(said.look.slice(0, 12)) || !held.includes(path === '/' ? '' : path)) fail(2, `The address is in the way back: ${held}`);
    await t.run('history.back()');
    if (!(await t.until(`shown() === ${JSON.stringify(said.look)} && numbers()`)) || t.went.length > 1) fail(4, `${path}: Back doesn't lead to the screen before`);
  }
  for (const g of t.gaps) fail(1, `${path}: ${g}`);
  await t.close();
});
/** Answers of /address that this check makes itself. \`status\` 0 is a dead connection. */
const reply = (status, ms = 0) => `{ const before = window.fetch; window.replies = ${JSON.stringify([].concat(status))}; window.sent = []; window.fetch = async (at, how) => { if (new URL(String(at), location.href).pathname !== '/address') return before(at, how); window.sent.push(new URLSearchParams(how.body).get('address')); const s = window.replies.length > 1 ? window.replies.shift() : window.replies[0]; await new Promise((ok, no) => { setTimeout(ok, ${ms}); how.signal?.addEventListener('abort', () => no(new DOMException('', 'AbortError'))); }); if (!s) throw new TypeError('Failed to fetch'); return new Response('<title>Who decides things at your address | civic.sh</title><main><h1>' + (s === 200 ? 'At least seven' : 'It isn’t answering right now') + '</h1>' + (s === 200 ? '<ol class="over"><li>Toledo</li></ol>' : '') + '</main>', { status: s }); }; }`;
/* 2: the text is taken once. Whoever types on, clears the field or changes it has begun something new, and the old lookup is over. */
for (const [name, does] of [['types over it', `await put('#address', '9 Willow Ct, Bangor, ME')`], ['clears it', `await put('#address', '')`], ['asks something else', `press(await put('#find', 'crime in toledo ohio'), 'x')`]]) lanes.push(async () => {
  const t = await tab('/address', { more: reply(200, 500) });
  await t.run(`(async () => { press(await put('#address', '84 Cedar Rd, Toledo, OH 43604'), 'x'); await new Promise((r) => setTimeout(r, 100)); ${does}; })()`); await wait(900);
  /* Something else can open a page of its own, and there nothing was sent. */
  const sent = t.went.length > 1 ? ['84 Cedar Rd, Toledo, OH 43604'] : await t.run('window.sent'), title = await t.run(`document.querySelector('.over')?.innerText ?? ''`);
  if (sent.join() !== '84 Cedar Rd, Toledo, OH 43604' || title) fail(2, `Somebody ${name} while it looks: ${sent.join(' and ')} went out, "${title}" stands there`);
  await t.close();
});
/* 3: the connection breaks, or the server fails. It stays on this page with the numbers, and the same tap tries again. */
for (const [path, at] of [['/address', '#address'], ['/', '#your-place'], ['/oh/toledo', '#find']]) for (const status of [0, 503, 429]) lanes.push(async () => {
  const t = await tab(path, { more: reply([status, 200]) }), typed = '84 Cedar Rd, Toledo, OH 43604', tap = path === '/address' ? '' : `await new Promise((r) => setTimeout(r, 100)); document.querySelector('.ans-look .btn').click();`;
  await t.run(`(async () => { press(await put('${at}', '${typed}'), 'x'); ${tap} })()`);
  const again = `[...document.querySelectorAll('form[action="/address"] button')].find((b) => b.innerText === 'Try again')`;
  if (!(await t.until(`!!${again} && numbers()`)) || t.went.length > 1) fail(3, `${path}, ${status || 'no connection'}: ${t.went.at(-1)} ${(await t.run('document.body.innerText')).slice(0, 160)}`);
  await t.run(`window.after = ''; ${again}?.click()`);
  if (!(await t.until(`!!document.querySelector('.over')`)) || (await t.run('window.sent.join("|")')) !== `${typed}|${typed}`) fail(3, `${path}: "Try again" doesn't try the same again`);
  if (t.gaps.length) fail(1, `${path}, ${status}: no number while it fails`);
  await t.close();
});
/* 2: whoever takes the phone next finds no address, when somebody left the list or the screen and the browser kept the page. */
for (const tap of [true, false]) lanes.push(async () => {
  const t = await tab('/about', { more: reply(200) }), read = `const m = document.querySelector('main'); if (m) m.insertAdjacentHTML('beforeend', '<details class="read">84 CEDAR RD, TOLEDO</details>');`;
  await t.run(`(async () => { press(await put('#find', '84 Cedar Rd, Toledo, OH 43604'), 'x'); await new Promise((r) => setTimeout(r, 100)); ${tap ? `document.querySelector('.ans-look .btn').click(); await new Promise((r) => setTimeout(r, 400)); ${read}` : ''} })()`);
  await t.run(`window.kept = true; document.activeElement?.blur(); location.href = '/oh/dayton'; 1`); await t.until(`location.pathname === '/oh/dayton' && document.readyState === 'complete'`); await wait(300);
  await t.run('history.back(); 1').catch(() => {}); await t.until(`location.pathname === '/about' && document.readyState === 'complete'`); await wait(300);
  const left = await t.run(`(document.documentElement.innerHTML + [...document.querySelectorAll('input')].map((i) => i.value).join() + JSON.stringify(history.state)).match(/cedar rd/i)?.[0] ?? ''`);
  if (left) fail(2, `After leaving ${tap ? 'the list' : 'the screen'} the address stands there again${await t.run('!!window.kept') ? ', in the page that the browser kept' : ''}`);
  await t.close();
});
/* 1: with no network at all. */
lanes.push(async () => {
  const t = await tab('/address');
  await t.ask('Network.emulateNetworkConditions', { offline: true, latency: 0, downloadThroughput: -1, uploadThroughput: -1 });
  await t.run(`(async () => { press(await put('#address', '84 Cedar Rd, child choking Toledo, OH 43604'), 'without a network'); await new Promise((r) => setTimeout(r, 600)); })()`);
  if (t.gaps.length || !(await t.run('numbers()')) || t.went.length > 1) fail(1, `Without a network: ${(await t.run('document.body.innerText')).slice(0, 120)}`);
  await t.close();
});
/* "Change it" puts the same text into the box, and the numbers stay. */
lanes.push(async () => {
  for (const [path, at] of BOXES.slice(0, 2)) {
    const t = await tab(path), typed = '84 Cedar Rd, child choking Toledo, OH 43604';
    const said = await t.run(`(async () => { press(await put('${at}', ${JSON.stringify(typed)}), 'x'); document.querySelector('[data-retype]').click(); await new Promise((r) => setTimeout(r, 200)); return { value: document.querySelector('${at}').value, on: document.activeElement.id }; })()`);
    if (said.value !== typed || `#${said.on}` !== at || t.gaps.length) fail(1, `"Change it" on ${path}: ${JSON.stringify(said)}`);
    await t.close();
  }
});
/* 3: where they are is only a guess. It comes too late when somebody has done anything. */
const LATE = `{ const before = window.fetch; window.fetch = async (at, how) => { const r = await before(at, how); if (new URL(String(at), location.href).pathname === '/where') { await new Promise((go) => { window.late = go; }); return new Response('{"state":"oh"}'); } return r; }; }`;
lanes.push(async () => {
  const t = await tab('/', { more: LATE });
  await t.run(`(async () => { press(await put('#your-place', 'seattle washington rent'), 'x'); })()`); await t.until(`/Seattle/.test(document.querySelector('.yours')?.innerText)`);
  await t.run('late(); 1'); await wait(500);
  if (!(await t.run(`/Seattle/.test(document.querySelector('.yours')?.innerText)`))) fail(3, `The map went from Seattle to ${await t.run(`document.querySelector('.yours')?.innerText`)}`);
  await t.close();
});
lanes.push(async () => {
  const say = `document.querySelector('[data-country-place] [data-say]').innerText`, pick = `(async () => { press(await put('#cp-place', 'Seattle, WA'), ''); })()`;
  const [plain, late] = await Promise.all([tab('/us/answers/is-my-water-safe', { slow: 200 }), tab('/us/answers/is-my-water-safe', { more: LATE, slow: 200 })]);
  for (const t of [plain, late]) { await t.run(`(async () => { await put('#cp-place', 'Seattle, WA'); for (let i = 0; i < 60 && !document.querySelector('.list:not([hidden]) li[id]'); i++) await new Promise((r) => setTimeout(r, 50)); })()`); await t.run(`document.querySelector('#cp-place').dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true }))`); if (t === late) await t.run('window.late?.(); 1'); }
  await wait(1200);
  const [a, b] = [await plain.run(say), await late.run(say)];
  if (a !== b || !/Seattle/.test(a)) fail(3, `The guess came after the choice of Seattle: "${b.slice(0, 90)}" and not "${a.slice(0, 90)}"`);
  await plain.close(); await late.close();
});

/* 3: six things one after the other, faster than they are answered. Only the last one may stand there in the end. */
const DOES = {
  gas: { type: 'i smell gas in my kitchen', stands: `/911/.test(document.querySelector('.ans-help')?.innerText)` },
  address: { type: '84 Cedar Rd, Toledo, OH 43604', stands: `shown() === '84 Cedar Rd, Toledo, OH 43604'` },
  tulsa: { type: 'how much does tulsa oklahoma spend on police', stands: `/Tulsa/.test(said())`, page: /^\/ok\/tulsa\// },
  seattle: { type: 'crime in seattle washington', stands: `/Seattle/.test(said())`, page: /^\/wa\/seattle\// },
  lookup: { tap: `document.querySelector('.ans-look .btn')`, stands: `${TITLE} && location.pathname.length < 7` },
  town: { type: 'what is the population', /* After an answer about Seattle it is asked for Seattle. */ stands: `/Which|Where|(?:how|the) (?:many )?(?:people|population)/i.test((document.querySelector('#first')?.innerText ?? '') + (document.querySelector('#sheet, .help-now')?.innerText ?? '') + document.querySelector('#your-place, #find').closest('.combo').innerText)` },
  ours: { tap: `document.querySelector('#sheet a[data-ask], #nexts a[data-ask]')`, stands: `!!said()` },
  typing: { type: 'casa', only: true },
};
const SAID = `window.said = () => document.querySelector('#sheet .ans-q, .help-now .ans-q')?.innerText ?? ''; 1`, BROKE = `/didn’t|lot of questions/.test(said())`;
for (let round = 0; round < 36; round++) lanes.push(async () => {
  const dice = chance(SEED + 1000 + round), [path, at] = round % 3 === 2 ? ['/about', '#find'] : ['/', '#your-place'], lost = round % 4 === 3 ? 0.4 : 0, t = await tab(path, { seed: SEED + round, slow: 900, lost });
  await t.run(SAID);
  const names = Object.keys(DOES).filter((n) => path === '/' || n !== 'ours'), steps = Array.from({ length: 6 }, () => names[Math.floor(dice() * names.length)]); if (steps.at(-1) === 'typing') steps[5] = 'gas';
  let last;
  for (const name of steps) {
    const d = DOES[name];
    /* On another page than the home page an answer opens its own page, and that is a new page with nothing old on it. */
    if (path !== '/' && t.went.length > 1) break;
    const did = await t.run(`(async () => { if (window.said === undefined) return false; ${d.tap ? `const a = ${d.tap}; if (!a) return false; a.click(); return a.innerText;` : `const b = await put('${at}', ${JSON.stringify(d.type)}); ${d.only ? '' : `b.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true }));`} return true;`} })()`).catch(() => false);
    if (did && !d.only) last = { name, d, did };
    await wait(dice() * 420);
  }
  await wait(2300);
  counts.orders++;
  const now = new URL(await t.run('location.href')).pathname;
  await t.run(`${SAID}; ${HELPERS}`);
  /* An answer after a cry for help brings its numbers along, and then the home page shows it. */
  const page = last.d.page?.test(now) || (path !== '/' && now === '/' && (await t.run(last.d.stands)));
  const right = last.name === 'ours' ? await t.run(`said() === ${JSON.stringify(last.did)}`) || (lost && await t.run(BROKE)) : page || await t.run(last.d.stands) || (lost && (await t.run(BROKE) || (steps.includes('gas') && await t.run(DOES.gas.stands))));
  if (!right) fail(3, `SEED=${SEED}, round ${round} on ${path}, ${steps.join(', ')}: ${now} "${await t.run('said()')}"`);
  if (t.went.length > 1 && !page) fail(3, `round ${round} on ${path}, ${steps.join(', ')}: a page opened: ${t.went.at(-1)}`);
  await t.close();
});
/* 3: a page that is on its way is as late as any answer. */
for (const [name, first] of [['a place', `(await put('#find', 'seattle washington')).dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true })); await new Promise((r) => setTimeout(r, 900));`], ['a link', `document.querySelector('footer a[href^="/"], a[href^="/"]').click();`], ['a question', `(await put('#find', 'crime in toledo ohio')).dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true }));`]]) lanes.push(async () => {
  const t = await tab('/about');
  await t.ask('Fetch.enable', { patterns: [{ resourceType: 'Document' }] });
  let held; const waiting = new Promise((done) => { t.hear((m) => { if (m.method === 'Fetch.requestPaused') { held = m.params.requestId; done(); } }); });
  /* Chrome answers no question of ours while a page is held back, so the page does both by itself. */
  await t.run(`setTimeout(async () => { ${first} setTimeout(async () => { (await put('#find', 'i smell gas in my kitchen')).dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true })); }, 500); }, 0); 1`);
  if (!(await Promise.race([waiting.then(() => true), wait(5000)]))) { fail(3, `${name}: no page was on its way, so this says nothing`); await t.close(); return; }
  await wait(2600); await Promise.race([t.ask('Fetch.continueRequest', { requestId: held }).catch(() => {}), wait(300)]);
  await wait(900);
  if (!(await t.run(`location.pathname === '/about' && /911/.test(document.querySelector('.ans-help')?.innerText)`).catch(() => false))) fail(3, `${name} that was on its way took the numbers to call away`);
  await t.close();
});
/* 3: a question of ours that doesn't load says so where it was asked. */
lanes.push(async () => {
  const t = await tab('/'); await t.run(SAID);
  await t.run(`(async () => { (await put('#your-place', 'seattle washington rent')).dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true })); })()`); await t.until(`/Seattle/.test(said())`);
  await t.run(`window.fetch = () => Promise.reject(new TypeError('Failed to fetch')); document.querySelector('#nexts a[data-ask], #sheet a[data-ask]').click(); 1`);
  if (!(await t.until(`/didn’t load/.test(said()) && numbers() && !!document.querySelector('#sheet a[data-ask]')`)) || t.went.length > 1) fail(3, `An error on one of our questions: ${t.went.at(-1)} "${await t.run('said()')}"`);
  await t.close();
});

/* 4: names that look like something else, and a ZIP code, with Enter. */
const NAMES = [
  ['/us/answers/is-my-water-safe', '#cp-place', '98101', `/Seattle/.test(document.querySelector('[data-country-place]').innerText)`],
  ['/us/answers/is-my-water-safe', '#cp-place', 'Boise, ID', `/Boise/.test(document.querySelector('[data-country-place]').innerText)`],
  ['/us/answers/fewer-students', '#cp-place', 'Pasco County, FL', `/^Pasco County School/.test(document.querySelector('#cp-place').value) && !document.querySelector('.list:not([hidden])')`],
  ['/oh', '#your-place', '43604', `location.pathname === '/oh/toledo'`], ['/oh', '#your-place', 'toledo', `location.pathname === '/oh/toledo'`],
  ['/il', '#your-place', 'Will County', `location.pathname === '/il/will-county'`], ['/ia', '#your-place', 'What Cheer', `location.pathname === '/ia/what-cheer'`],
  ['/no-such-page', '#your-place', 'What Cheer, IA', `location.pathname === '/ia/what-cheer'`], ['/no-such-page', '#your-place', 'Will County, IL', `location.pathname === '/il/will-county'`],
  ['/', '#your-place', '100 example', `shown() === '100 example'`], ['/wa/places', '#place-find', 'Will', `location.pathname.startsWith('/wa/')`], ['/build', '#your-place', 'boise idaho', `/Boise/.test(document.querySelector('#prompt').innerText)`],
];
for (const [path, at, typed, stands] of NAMES) lanes.push(async () => {
  const t = await tab(path); counts.names++;
  await t.run(`(async () => { const b = await put('${at}', ${JSON.stringify(typed)}); for (let i = 0; i < 60 && !document.querySelector('.list:not([hidden]) li[id]'); i++) await new Promise((r) => setTimeout(r, 50)); await new Promise((r) => setTimeout(r, 400)); b.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true })); })()`);
  if (!(await t.until(stands))) fail(4, `${path} ${at}: "${typed}" and Enter. ${await t.run('location.pathname + " " + document.title')}`);
  await t.close();
});

/* 4: a question back, and then the town or a tap on one. The question is still there. */
for (const [path, at] of BOXES.slice(0, 2)) for (const how of ['types', 'taps']) lanes.push(async () => {
  const t = await tab(path), asks = how === 'types' ? 'what is the population' : 'springfield population', ends = how === 'types' ? 'Toledo' : 'Springfield';
  await t.run(`(async () => { press(await put('${at}', '${asks}'), 'x'); })()`); await t.until(`/Where|Which/.test(document.querySelector('#sheet .ans-q, .help-now .ans-q')?.innerText)`); await wait(500);
  await t.run(how === 'types' ? `(async () => { press(await put('${at}', 'toledo ohio'), 'x'); })()` : `document.querySelector('#sheet [data-at], .help-now [data-at]').click(); 1`).catch(() => {});
  counts.names++;
  if (!(await t.until(`new RegExp('${ends}').test((document.querySelector('#sheet .ans-q')?.innerText ?? '') + document.title) && /people|population|growing/i.test(document.querySelector('#sheet, main').innerText)`))) fail(4, `${path}: after "${asks}" somebody ${how} ${ends}: ${await t.run('location.pathname + " " + document.body.innerText.slice(0, 200)')}`);
  await t.close();
});

/* They mostly wait, so many tabs run side by side. */
const LANES = Number(process.env.TABS ?? 14);
const MOST = 90_000, only = process.env.ONLY && new RegExp(process.env.ONLY);
const inTime = (lane) => { let late; return Promise.race([lane(), new Promise((_, no) => { late = setTimeout(() => no(new Error(`Not done after ${MOST / 1000} seconds: ${lane.toString().slice(0, 160).replace(/\s+/g, ' ')}`)), MOST); })]).finally(() => clearTimeout(late)); };
if (only) lanes.splice(0, lanes.length, ...lanes.filter((l) => only.test(l.toString())));
await Promise.all(Array.from({ length: LANES }, async () => { for (let next; (next = lanes.shift());) { const from = performance.now(); await inTime(next).catch((e) => fail(0, e.message.split('\n')[0])); if (process.env.TIMES) console.error(`${Math.round(performance.now() - from)} ms ${next.toString().replace(/\s+/g, ' ').slice(0, 90)}`); } }));
await browser.close(); server?.kill();
for (const w of wrong.slice(0, 40)) console.error(w);
for (const m of [...new Set(moves)].slice(0, 12)) console.log(`The numbers moved: ${m}`);
console.log(wrong.length ? `${wrong.length} wrong` : `${counts.typed} messages with an address in ${BOXES.length} boxes and ${counts.questions} ordinary questions: always a number to call, and nothing went out by itself. ${moves.length} times it moved. ${counts.taps} taps sent what the screen showed. ${counts.orders} random orders ended with the last thing asked. ${counts.names} names still work`);
process.exit(wrong.length ? 1 : 0);
