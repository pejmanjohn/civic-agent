/* The lights over a town's street: each stands at its own number, all of them are there, ours is the brightest and free, and the same places always make the
   same cloud, because the browser works it out again to say whose light somebody touched. */
import assert from 'node:assert/strict';
import test from 'node:test';
import { band, beside, BOXES, ends, lightsOf, printed, roomOf, scale, usualOf, paged } from '../../site/src/country/lights.ts';
import { LEAD } from '../../site/src/country/lead.ts';
import { also, calls, sky, turns } from '../../site/src/country/sky.ts';

const base = (values) => ({ v: 'e', state: 'Ohio', places: { city: values.map((_, i) => [`town-${i}`, `Town ${i}`, 50 * 1.02 ** i, 0]), town: [], county: [], schools: [] }, rows: { 'sales.city': { y: ['2026'], by: 'Ohio', r: Object.fromEntries(values.map((v, i) => [i, [v]])) } }, wide: {} });
const set = ['explore/oh', 'sales.city', '2026'], many = Array.from({ length: 900 }, (_, i) => 5 + (i % 37) / 8), scene = (more = {}) => ({ kind: 'sales.high', head: 'The sales tax here is **8%.**', line: 'In {W} it’s {V}.', set, me: 7, w: 3, own: '5.875%', unit: 'in a shop', from: 'Ohio', when: '2026', ...more });

test('every light stands at its number, inside of the picture', () => {
  const all = lightsOf(set, base(many));
  for (const box of Object.values(BOXES)) {
    const cloud = band(all, 7, box, 'city'), x = scale(ends(all, many[7]), box), own = cloud.find((s) => s.i === 7);
    assert.equal(cloud.length, 900);
    for (const s of cloud) { assert.ok(Math.abs(s.x - x(s.v)) < box.width * 0.016, `${s.name} stands ${s.x - x(s.v)} from its number`); assert.ok(s.x - s.r >= -0.01 && s.x + s.r <= box.width + 0.01 && s.y - s.r >= 0 && s.y + s.r <= box.height, `${s.name} sticks out`); }
    assert.equal(own.x, x(many[7]));
    assert.ok(cloud.every((s) => s === own || s.r < own.r));
    assert.deepEqual(band(all, 7, box, 'city'), cloud);
  }
});
test('a few places, all the same, and one far away', () => {
  for (const values of [[3], [3, 3, 3, 3, 3, 3, 3, 3], [1, 2, 3, 4, 5, 6, 7, 900]]) { const all = lightsOf(set, base(values)), cloud = band(all, 0, BOXES.phone, 'city'); assert.equal(cloud.length, values.length); assert.ok(cloud.every((s) => Number.isFinite(s.x + s.y + s.r) && s.x >= 0 && s.x <= BOXES.phone.width)); }
});
test('the words turn on their day, and a meeting that is over goes away', () => {
  const of = (today) => ({ base: base(many), id: 'oh/town-7', name: 'Town 7', today, holds: new Set(['sales-tax']) }), s = scene({ day: '2027-01-01', then: ['It **went up.**', 'Now.'], who: { say: 'The county decides it.', next: 'It meets on January 5.', until: '2027-01-05T19:00:00-05:00' } });
  assert.match(sky(s, of('2026-12-31')), /The sales tax here is/); assert.match(sky(s, of('2027-01-01')), /It <span class="n">went up/);
  assert.match(sky(s, of('2027-01-05')), /January 5/); assert.doesNotMatch(sky(s, of('2027-01-06')), /January 5/);
  assert.match(sky(s, of('2026-12-31')), /<b class="w2">Town 3<\/b> it’s <b>5\.375%<\/b>/);
  assert.match(sky(s, of('2027-01-05')), /data-until="2027-01-05" data-begins="2027-01-05T19:00:00-05:00"/); assert.deepEqual(turns([s]), ['2026-12-31', '2027-01-05']); assert.deepEqual(turns([{ kind: 'sales.up', day: '2027-01-01', until: '2027-01-31' }]), ['2026-12-31', '2027-01-31'], 'a tax that changed is news for thirty days');
});
test('a phone leaves out what the picture shows, and keeps how the others changed', () => { const of = { base: base(many), id: 'oh/x', name: 'X', today: '2026-12-26', holds: new Set() }, line = (l) => sky(scene({ line: l }), of); assert.match(line('It was $5. In the middle of Ohio’s cities it was $4.'), /<span class="lap2">In the middle of Ohio’s cities it was \$4\.<\/span>/); assert.match(line('One problem can count many times. 40 of the other 98 cities in Ohio had none.'), /times\. <span class="lap2">40 of the other 98 cities in Ohio had none\.<\/span>/); for (const w of ['5% more', '2% less', 'about the same']) assert.doesNotMatch(line(`It was $5. In the middle of Ohio’s cities it was ${w}.`), /<span class="lap2">In the middle/); });
test('the picture names the neighbors that the opening brings, and nobody for being large', () => { const of = { base: base(many), id: 'oh/x', name: 'X', today: '2026-12-26', holds: new Set() }, names = (html) => [...html.matchAll(/(Town \d+)\b/g)].map((m) => m[1]); const some = names(sky(scene({ near: [5, 40, 90] }), of)); assert.ok(some.includes('Town 3')); assert.ok(some.includes('Town 90')); assert.ok(!some.includes('Town 899'), 'the largest'); assert.deepEqual([...new Set(names(sky(scene(), of)))].filter((n) => n !== 'Town 3' && n !== 'Town 7'), []); });
test('the office and the time stand under both kinds of sentence', () => { const of = { base: base(many), id: 'oh/x', name: 'X', today: '2026-12-26', holds: new Set() }, s = scene({ from: 'Census Bureau survey', when: '2020 to 2024' }); for (const html of [sky(s, of), also(s, of)]) assert.match(html, /Census Bureau survey, 2020 to 2024\./); });
test('without its own light there is no sky, and no words about it either', () => { const of = { base: base(many), id: 'oh/x', name: 'X', today: '2026-12-26', holds: new Set() }; assert.equal(sky(scene({ me: 5000 }), of), ''); assert.equal(also(scene({ me: 5000 }), of), ''); });
test('lights of another year prove nothing, so there are none', () => { const year = (y) => ['explore/oh', 'sales.city', y]; assert.equal(lightsOf(year('2026'), base(many)).length, 900); assert.deepEqual(lightsOf(year('2025'), base(many)), []); assert.deepEqual(lightsOf(year('last'), base(many)), []); });
test('the end of a line of changes reads once', () => { const b = base(Array.from({ length: 400 }, (_, i) => -8 + (i % 41) / 1.6)); b.rows = { 'levy.city': { ...b.rows['sales.city'] } }; for (const [i, v] of [[0, -60], [1, 90]]) b.rows['levy.city'].r[i] = [v]; const html = sky(scene({ kind: 'levy.mid', set: ['explore/oh', 'levy.city', '2026'], w: undefined }), { base: b, id: 'oh/x', name: 'X', today: '2026-12-26', holds: new Set() }); assert.doesNotMatch(html, /more and more|less and less/); assert.match(html, /\d% and more/); });
test('where some lie past the end of the line, its end says so', () => { const at = (...far) => sky(scene(), { base: base([...many, ...far]), id: 'oh/x', name: 'X', today: '2026-12-26', holds: new Set() }); assert.doesNotMatch(at(), /and more/); assert.match(at(60), />\d[\d.]*% and more</); });
test('where the sentence is about a change, it says what the lights are', () => { const of = { base: base(many), id: 'oh/x', name: 'X', today: '2026-12-26', holds: new Set() }, b = base(many); b.rows['bill.city'] = b.rows['sales.city']; assert.match(sky(scene({ kind: 'bill.up', set: ['explore/oh', 'bill.city', '2026'] }), { ...of, base: b }), /, by its newest number/); b.rows['pupils.city'] = b.rows['sales.city']; assert.match(sky(scene({ kind: 'pupils.mid', set: ['explore/oh', 'pupils.city', '2026'] }), { ...of, base: b }), /, by its newest number/); assert.doesNotMatch(sky(scene(), of) + sky(scene({ kind: 'sales.up' }), of), /, by its newest number/); });
test('it leads to a view only where the page has one', () => { const s = scene({ more: 'sales-tax/in-2026/ohio' }), of = (...keys) => ({ base: base(many), id: 'oh/x', name: 'X', today: '2026-12-26', holds: new Set(keys) }); assert.match(sky(s, of('sales-tax')), /#sales-tax\/in-2026\/ohio/); assert.doesNotMatch(sky(s, of('water')) + also(s, of()), /#sales-tax/); assert.doesNotMatch(sky(scene({ more: 'sales-tax' }), of('sales-tax')), /#sales-tax/); });
test('a name with signs in it stays text', () => { const b = base(many); b.places.city[3][1] = 'A<b>&"'; assert.doesNotMatch(sky(scene(), { base: b, id: 'oh/x', name: '<i>X', today: '2026-12-26', holds: new Set() }), /A<b>|<i>X/); });
test('numbers read as in the sentences, and know their building', () => { assert.equal(printed('bill', 10000), '$10,000 or more'); assert.equal(printed('cents', 1), '1 cent'); assert.equal(printed('yes', 56.59), '57 of 100'); assert.equal(roomOf(['x', 'cars.city', '2025']), 'police'); assert.equal(roomOf(set), 'taxes'); });
test('a phone leaves out which part of an office it was, and nothing else of its name', () => { const from = (as) => sky(scene({ from: as }), { base: base(many), id: 'oh/x', name: 'X', today: '2026-12-26', holds: new Set() }); assert.match(from('Department of Community Affairs, Division of Local Services'), /Department of Community Affairs<span class="lap2">, Division of Local Services<\/span>, 2026\. /); assert.match(from('Washington’s school office and Secretary of State'), /Washington’s school office and Secretary of State, 2026\. /); });
test('who is left out of the sentence has no light either', () => { const all = lightsOf(set, { ...base(many), apart: { [set[1]]: [3, 5] } }); assert.equal(all.length, 898); assert.ok(!all.some((l) => l.i === 3 || l.i === 5)); assert.equal(lightsOf(set, { ...base(many), apart: { 'class.schools': [3] } }).length, 900); });
test('who has no number because it is so low counts in the usual one all the same', () => {
  const all = (values) => values.map((v, i) => ({ i, name: '', tail: '', v, size: 1 }));
  assert.equal(usualOf(all([300, 400, 500])), 400); assert.equal(usualOf(all([300, 400, 500]), 1), 350); assert.equal(usualOf(all([300, 400, 500]), 2), 300);
  assert.equal(usualOf(all([300, 400, 500]), 3), undefined, 'the middle one has no number'); assert.equal(usualOf([], 0), undefined);
  const b = base(Array.from({ length: 40 }, (_, i) => 300 + 10 * i)); b.rows = { 'bill.city': b.rows['sales.city'] }; b.below = { 'bill.city': 20 };
  const html = sky(scene({ kind: 'bill.mid', set: ['explore/oh', 'bill.city', '2026'] }), { base: b, id: 'oh/x', name: 'X', today: '2026-12-26', holds: new Set() });
  assert.match(html, />typical in Ohio \$395</); assert.match(html, /20 more had less than \$200/);
});
test('beside a share in percent no other share stands in cents', () => { assert.equal(beside('cents', '54%')(34), '34%'); assert.equal(beside('cents', '54 cents')(34), '34 cents'); assert.equal(beside('cents', 'about 9 cents')(1), '1 cent'); assert.equal(beside('cents', '54 cents')(0), 'under 1 cent'); assert.equal(beside('vote', '54%')(34), printed('vote', 34)); });
test('a light leads only to somebody with a page', () => { for (const tail of ['dayton', 'montgomery-county', 'schools/dayton-city', 'delran-township']) assert.equal(paged(tail), true, tail); for (const tail of ['orange-county/orange-county-schools', 'blount-county/alcoa-city-schools']) assert.equal(paged(tail), false, tail); });
test('a district keeps its whole name where a short one would fit two', () => {
  const names = ['Mercer Island School District', 'Weld County School District RE-1', 'Weld County School District RE-8', 'Lakeside School District', 'Lakeside School District', 'Weld County'], b = base([1]);
  b.places.schools = names.map((n, i) => [`schools/${i}`, n, 100, i % 2]); b.places.county = [['a', 'Garland County', 1, -1], ['b', 'Ashley County', 1, -1]];
  const say = (i, pool = 'schools') => calls(b)({ i, name: names[i] }, pool);
  assert.equal(say(0), 'Mercer Island'); assert.equal(say(1), 'Weld County RE-1'); assert.equal(say(2), 'Weld County RE-8');
  assert.equal(say(3), 'Lakeside, Ashley County'); assert.equal(say(4), 'Lakeside, Garland County');
  assert.equal(calls(b)({ i: 0, name: 'Weld County' }, 'county'), 'Weld County', 'a county is no district');
});
test('a name that has no room on a phone gives way to its number', () => {
  const at = (name) => sky(scene(), { base: base(many), id: 'oh/x', name, today: '2026-12-26', holds: new Set() }).split('band2 is-').slice(1).map((p) => /<p class="own2"><span[^>]*>(.*?)<\/span>/.exec(p)[1]);
  assert.deepEqual(at('Delphos'), Array(2).fill('<b>Delphos</b> <small>5.875%</small>'));
  assert.deepEqual(at('Pima County Joint Technological Education District Number 11'), Array(2).fill('<small>5.875%</small>'));
  assert.deepEqual(at('Tate Township, Clermont County'), ['<small>5.875%</small>', '<b>Tate Township, Clermont County</b> <small>5.875%</small>']);
});
test('where some have no number, the lights are those that were counted', () => { const b = base(many), of = { base: b, id: 'oh/x', name: 'X', today: '2026-12-26', holds: new Set() }; assert.match(sky(scene(), of), /Each light is one of 900 cities and villages in Ohio\b/); b.places.city.push(['quiet', 'Quiet', 10, 0]); assert.match(sky(scene(), of), /one of 900 cities and villages counted in Ohio\b/); });
test('who reads how many rules were broken reads about lead, without a press, and in what is sent', () => { const b = base(many), of = { base: b, id: 'oh/x', name: 'X', today: '2026-12-26', holds: new Set() }, s = scene({ kind: 'water.broken', head: '**2 health violations** at the water system in five years.', line: `One problem can count twice. ${LEAD}`, who: { say: 'The state enforces the EPA’s rules.' } });
  assert.match(also(s, of), /^<details class="also2" open>/); assert.match(also(scene(), of), /^<details class="also2"><summary>/); assert.match(sky(s, of), /<p class="who2"><span class="lap2">The state enforces/); assert.ok(sky(s, of).split(LEAD).length > 2, 'under the headline, and in the message'); });
