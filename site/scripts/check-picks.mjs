/* The actual lines on towns, counties, school districts and tribes through ./civic and the local Worker.
   Needs ../build, the homes made for the site, and mcp's dependencies. No network or real reservations. */
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { createInterface } from 'node:readline';
import { at } from './answers.mjs';
import { world } from '../../mcp/test/world.mjs';
import { missing, spot } from '../../mcp/src/next.ts';
import { cardFile } from '../../mcp/src/cards.ts';
import { picked, GAPS, linesOf, questions } from '../src/country/home.ts';
import { townOf, townSlots } from '../src/country/town.ts';
import { called, esc } from '../src/country/words.ts';

const places = ['wa/seattle', 'wa/mercer-island', 'mo/licking', 'oh/dayton', 'wa/king-county', 'wa/schools/seattle', 'mo/lupus', 'tribes/cherokee-nation', 'ak/buckland', 'il/lake-in-the-hills', 'ar/schools/harmony-grove-school-district-saline-county', 'nc/asheville', 'nc/buncombe-county', 'oh/washington-township-montgomery-county', 'tribes/wyandotte-nation'];
const root = join(import.meta.dirname, '../..'), build = join(root, 'build');
const w = world({ assets: join(build, 'site'), us: join(build, 'us.db') }), read = w.file;
w.file = (path) => {
  const file = join(path.startsWith('/homes/') ? join(root, 'site/.astro') : build, path);
  return existsSync(file) ? JSON.parse(readFileSync(file, 'utf8')) : read(path);
};
const cli = spawn('python3', ['scripts/check-picks.py'], { cwd: join(root, 'site'), stdio: ['pipe', 'pipe', 'inherit'], env: { ...process.env, CIVIC_OFFLINE: '1' } });
const replies = createInterface({ input: cli.stdout })[Symbol.asyncIterator](), write = (x) => cli.stdin.write(JSON.stringify(x) + '\n');
const loadedAt = (home, record, id, gap) => ({ ...home, picks: [...(home.picks ?? []), ...picked(record, id, { gap, headline: { asks: 'What changed?', answers: 'The new answer.' } })] });
const tested = new Set();
let count = 0, asked = 0, total = 0;
const decode = (s) => s.replaceAll('&#39;', "'").replaceAll('&quot;', '"').replaceAll('&amp;', '&');
const reserve = (name, pick = '') => w.next(new URLSearchParams({ whole: '1', for: name, pick }));
const stop = (token) => w.next('stop=1&token=' + token);
async function everything(id, v, picks, html) {
  const name = decode(/value="" data-line="Help build civic\.sh for (.+?)\. Start here:/.exec(html)[1]);
  const whole = await reserve(id), { records, school } = whole;
  assert.equal(whole.owner, id);
  assert.equal(school, picks.some((g) => g.room === 'schools') ? v.own.s : undefined);
  assert.equal(new Set(records.map((i) => i.id)).size, records.length);
  assert.deepEqual(records.slice(0, picks.length).map((i) => [i.gap, i.record, i.place]),
    picks.map((g) => [g.id, g.record, (g.room === 'schools' && school) || id]), id);
  for (const keeper of [id, school].filter(Boolean)) {
    const place = await spot(w.env.DB_us, keeper);
    for (const previous of await missing(w.env, place, place.home)) {
      const item = records.find((r) => r.gap && r.id === previous.id);
      if (!item || previous.kind !== 'load' || ['services', 'results'].includes(previous.record)) continue;
      assert.equal(item.where, previous.where, item.id);
      assert.equal(item.known, previous.known, item.id);
      assert.ok(item.notes.includes(previous.notes), item.id);
    }
  }
  const extra = records.slice(picks.length).map((i) => i.record);
  assert.ok(extra.every((r) => !records.some((i) => i.gap && i.place === id && i.record === r)));
  if (id === 'mo/licking') {
    assert.deepEqual(extra, ['spending']);
    const pick = (gap) => records.find((r) => r.gap === gap);
    assert.equal(pick('teacher-pay').record, 'spending');
    assert.equal(pick('police-conduct').record, 'results');
    assert.doesNotMatch(pick('police-conduct').notes, /building department/);
    assert.match(pick('police-conduct').notes, /police or fire department/);
    assert.equal(pick('crimes-solved').button, 'Solved crimes');
    assert.match(pick('permits').notes, /building department/);
  }
  if (id === 'wa/king-county') assert.deepEqual(extra, ['lawsuits']);
  if (id === 'tribes/cherokee-nation') assert.deepEqual(extra.sort(), ['results', 'services', 'taxes']);
  assert.equal((await stop(whole.token)).stopped, records.length);

  const loaded = { ...v };
  for (const i of records) {
    const key = i.place === id ? 'own' : 'schools', home = loaded[key];
    loaded[key] = loadedAt(home, i.record, i.id, i.gap);
  }
  assert.deepEqual(townOf(loaded).gaps.filter((g) => g.add), [], id);
  const others = [];
  if (id === 'mo/licking') {
    // Reserve the first town and district questions from their own pages.
    for (const i of records.slice(0, 2)) others.push(await reserve(i.place, i.title));
  }
  write([name, id, records, others.length]);
  let renew = false;
  for (;;) {
    const response = await replies.next();
    assert.ok(!response.done, name);
    const request = JSON.parse(response.value);
    if (request.finished) break;
    if (request.whole && request.token && !renew) {
      w.at += 60 * 60000;
      renew = true;
    }
    const answer = await w.next(new URLSearchParams(request));
    if (request.whole && !request.token && !request.also) {
      assert.deepEqual(answer.busy, records.slice(0, others.length).map((i) => i.id));
    }
    write(answer);
  }
  assert.ok(renew);
  for (const held of others) assert.equal((await stop(held.token)).stopped, 1);
  assert.deepEqual(w.live.prepare('SELECT id, at FROM holds WHERE at>?').all(w.at - 90 * 60000), []);
  total += records.length;
  return records;
}
try {
  for (const id of places) {
    const card = w.file(cardFile(id))[id], lines = await linesOf(id, async (p) => w.file(p));
    const v = { card: { ...card, name: called(card.name) }, ...lines, today: '2026-12-28' };
    const html = townSlots(v).town, picks = townOf(v).gaps.filter((g) => !g.counted);
    const labels = [...html.matchAll(/name="missing" value="([a-z-]+)" data-line="([^"]+)"/g)];
    assert.deepEqual(labels.map((m) => m[1]), picks.map((g) => g.id), id);
    if (id === 'wa/mercer-island' && picks.some((g) => g.id === 'budget')) {
      // Its original budget has four citywide totals, a partial breakdown and no assigned gap.
      const squares = { ...card.squares, budget: { ...card.squares.budget, own: 'loaded', partial: true } };
      const after = townOf({ ...v, card: { ...card, squares } }).gaps;
      assert.deepEqual(picks.filter((g) => !after.includes(g)).map((g) => g.id), ['budget']);
    }
    const whole = await everything(id, v, picks, html);
    for (const [, gap, prompt] of labels) {
      const g = picks.find((g) => g.id === gap), owner = (g.room === 'schools' && lines.own.s) || id;
      const words = decode(/^Help build civic\.sh\. Add (.*)\. Start here: https:\/\/civic\.sh\/start$/.exec(prompt)[1]);
      assert.ok(esc(words).startsWith(esc(g.add + ' for ')));
      for (const q of questions(g)) {
        asked++;
        const answer = await at(`/${id}/ask/${q}`);
        assert.equal(esc(answer.missing?.ask ?? ''), prompt, `${id}/ask/${q}`);
      }
      write([words, owner, g.record, gap]);
      for (;;) {
        const response = await replies.next();
        assert.ok(!response.done, words);
        const request = JSON.parse(response.value);
        if (request.made) {
          assert.equal(request.made, whole.find((i) => i.gap === gap).id, words);
          const key = owner === id ? 'own' : 'schools', home = v[key];
          const loaded = loadedAt(home, request.record, request.made, request.gap);
          const after = townOf({ ...v, [key]: loaded }).gaps;
          assert.deepEqual(picks.filter((before) => !after.includes(before)), [g], request.made);
          break;
        }
        if (request.whole) assert.equal(request.for, owner, words);
        write(await w.next(new URLSearchParams(request)));
      }
      tested.add(gap);
      count++;
    }
  }
  const { results: names } = await w.env.DB_us.prepare(`
    SELECT p.id,p.name,s.name state FROM places p LEFT JOIN places s ON s.id=p.state
    WHERE p.active=1 AND (p.name LIKE '% in %' OR p.name LIKE '% for %')`).all();
  assert.ok(names.length);
  for (const { id, name, state } of names) {
    for (const before of ['', 'teacher pay for ', 'teacher pay in ']) {
      const line = before + name + (state ? ', ' + state : '');
      const result = await reserve(line);
      assert.equal(result.owner ?? result.place?.id, id, line + ' ' + (result.error ?? result.say ?? ''));
      if (result.token) await stop(result.token);
    }
  }
  console.log(`${names.length} names containing in or for, alone and with a pick. ${total} records from Everything. All buttons closed.`);
  assert.deepEqual(tested, new Set(GAPS.filter((g) => !g.counted).map((g) => g.id)));
  console.log(`${count} choices from ${places.length} places, all ${tested.size} selectable questions. ${asked} matching /ask lines. Each held and opened only its own source, and only its button disappeared.`);
} finally { cli.stdin.end(); }
