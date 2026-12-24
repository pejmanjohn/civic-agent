/* Tests the arithmetic and the sentences of the money-over-time chart against figures worked out by
   hand. node scripts/check-pace.mjs */
import assert from 'node:assert/strict';
import { gapWords, modes, pace, paceWords } from '../src/charts/pace-math.ts';

const series = (name, values, partial) => ({ name, points: Object.entries(values).map(([label, value]) => ({ label, value, partial: label === partial })) });
const near = (a, b) => assert.ok(Math.abs(a - b) < 1e-6 * Math.max(1, Math.abs(b)), `${a} is not ${b}`);
/* Prices rise by half and people by a fifth, so keeping up takes 1.5 x 1.2 = 1.8 times as much. */
const chart = {
  kind: 'pace', title: 'Test', unit: 'usd', series: [series('Police spending', { 2010: 1000e6, 2020: 2000e6 })],
  prices: series('Prices', { 2010: 100, 2020: 150 }), people: series('People', { 2010: 10e6, 2020: 12e6 }),
};
let p = pace(chart, 'spent');
near(p.to.keep, 1800e6); near(p.gap, 200e6); near(p.rose, 100); near(p.needed, 80); assert.equal(p.against, 'inflation and population growth');
assert.equal(gapWords(p, chart).amount + gapWords(p, chart).rest, '$200 million more than inflation and population growth explain');
assert.equal(paceWords(p, chart), 'Police spending rose 100% from 2010 to 2020. Inflation and population growth together explain 80 points of that.');

/* In 2020 dollars the start is 1,500 million, and only people are left to keep up with. */
p = pace(chart, 'real');
near(p.from.actual, 1500e6); near(p.to.actual, 2000e6); near(p.to.keep, 1800e6); near(p.gap, 200e6); near(p.needed, 20); assert.equal(p.against, 'population growth'); assert.equal(p.basis, '2020 dollars');
assert.equal(paceWords(p, chart), 'After inflation, police spending rose 33% from 2010 to 2020. Population growth explains 20 points of that.');
assert.equal(gapWords(p, chart).amount + gapWords(p, chart).rest, '$200 million more than population growth explains');

/* Per person, keeping up is a flat line at 150 dollars. */
p = pace(chart, 'person');
near(p.from.actual, 150); near(p.to.keep, 150); near(p.from.keep, 150); near(p.to.actual, 2000e6 / 12e6); assert.equal(p.basis, '2020 dollars per person');
assert.equal(gapWords(p, chart).amount + gapWords(p, chart).rest, '$17 more per person than inflation explains');

/* The amount over what it takes to keep up is the same in every view. */
for (const m of ['spent', 'real', 'person']) { const q = pace(chart, m); near(q.to.actual / q.to.keep, 2 / 1.8); }

/* Falling short, and falling outright. */
const behind = { ...chart, series: [series('Library spending', { 2010: 100e6, 2020: 120e6 })] };
p = pace(behind); near(p.gap, -60e6);
assert.equal(gapWords(p, behind).amount + gapWords(p, behind).rest, '$60 million less than it takes to keep up with inflation and population growth');
assert.equal(paceWords(p, behind), 'Library spending rose 20% from 2010 to 2020. Inflation and population growth together would have raised it 80%.');

/* A partial year is never the end point, and a year with no price figure has no keep-up value. */
const partial = { ...chart, series: [series('Police spending', { 2010: 1000e6, 2015: 1500e6, 2020: 2000e6, 2021: 900e6 }, '2021')] };
p = pace(partial); assert.equal(p.to.period, '2020'); assert.equal(p.years[1].keep, undefined); assert.equal(p.years[3].keep, undefined);

/* Students instead of people, and incomes instead of prices. */
const school = { ...chart, people: series('Students', { 2010: 1e6, 2020: 1e6 }), people_words: { one: 'student', many: 'enrollment' } };
assert.deepEqual(modes(school).map((m) => m.label), ['As spent', 'After inflation', 'Per student']);
assert.equal(pace(school).against, 'inflation and enrollment growth');
assert.equal(pace({ ...school, people: series('Students', { 2010: 1e6, 2020: 9e5 }) }).against, 'inflation and enrollment change');
const pay = { ...chart, people: undefined, incomes: series('Incomes', { 2010: 50, 2020: 90 }), keep_up: ['incomes'] };
p = pace(pay); near(p.to.keep, 1800e6); assert.equal(p.against, 'incomes'); assert.deepEqual(modes(pay).map((m) => m.id), ['spent', 'real']);
/* Held against incomes, the view after inflation still compares both lines in the same dollars. */
p = pace(pay, 'real'); near(p.gap, 200e6);
assert.throws(() => pace({ ...chart, prices: undefined, people: undefined }), /nothing to keep up with/);
console.log('The keep-up arithmetic and its sentences are right.');
