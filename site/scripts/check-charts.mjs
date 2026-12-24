/* Tests the rules every chart shares: gaps for missing years, decimals, forecasts, dates and links in text.
   node scripts/check-charts.mjs */
import assert from 'node:assert/strict';
import { digits, label } from '../src/charts/base.ts';
import { chartHtml, chartTable } from '../src/charts/index.ts';
import { pace } from '../src/charts/pace-math.ts';
import { periodsOf, runs } from '../src/charts/timeline.ts';
import { dateWords, short, tick, words } from '../src/lib/format.ts';
import { rich, unlinked } from '../src/lib/text.ts';

const points = (values) => Object.entries(values).map(([l, value]) => ({ label: l, value })), series = (name, values) => ({ name, points: points(values) });
const chart = (kind, unit, ...all) => ({ kind, title: 'Test', unit, series: all });

/* A missing year keeps its place. A count made every second year has none missing. */
assert.deepEqual(periodsOf(['2019', '2021', '2022']), ['2019', '2020', '2021', '2022']);
assert.deepEqual(periodsOf(['2018-19', '2021-22', '2022-23']), ['2018-19', '2019-20', '2020-21', '2021-22', '2022-23']);
assert.deepEqual(periodsOf(['2015-17', '2017-19', '2021-23']), ['2015-17', '2017-19', '2019-21', '2021-23']);
assert.deepEqual(periodsOf(['June 2026', 'June 2027']), ['June 2026', 'June 2027']);
assert.deepEqual(periodsOf(['Before', 'After']), ['Before', 'After']);
const years = periodsOf(['2015', '2016', '2017', '2018', '2020', '2022', '2024']);
assert.equal(runs(points({ 2015: 1, 2016: 1, 2018: 1 }), years).length, 2);
assert.equal(runs(points({ 2020: 1, 2022: 1, 2024: 1 }), years).length, 1);

/* Nothing is drawn across a gap, and the table says there is no figure. */
const gap = chart('lines', 'count', series('Crimes', { 2018: 30, 2019: 31, 2021: 28, 2022: 27 }));
assert.equal((chartHtml(gap).match(/class="ln lead"/g) ?? []).length, 2);
assert.ok(chartHtml(gap).includes('No figure|2020'));
assert.deepEqual(chartTable(gap).rows[2], ['2020', 'No figure']);
const money = { ...chart('pace', 'usd', series('Spending', { 2018: 100e6, 2019: 110e6, 2021: 130e6, 2022: 150e6 })), prices: series('Prices', { 2018: 100, 2019: 102, 2020: 103, 2021: 108, 2022: 116 }) };
assert.equal((chartHtml(money).match(/class="ground"/g) ?? []).length, 2);
assert.equal(pace(money).years.length, 5);

/* A forecast is never the end point, and the money can be billed or paid. */
const ahead = { ...money, forecast: { from: '2022', note: 'staff projections' }, verb: 'billed' };
assert.equal(pace(ahead).to.period, '2021');
assert.equal(pace(ahead).basis, 'Dollars as billed');
assert.ok(chartHtml(ahead).includes('billed in 2021') && chartHtml(ahead).includes('2022 and later: staff projections'));
assert.throws(() => chartHtml({ ...gap, forecast: { from: '2030' } }), /not on the chart/);
assert.equal(pace({ ...money, prices: undefined, people: undefined, incomes: series('Incomes', { 2018: 1, 2019: 1, 2021: 1, 2022: 1 }), keep_up: ['incomes'] }).to.period, '2022');

/* Decimals are chosen once for a chart. */
const income = { ...chart('columns', 'count', series('Share', { 2014: 11.6, 2015: 11.7, 2026: 11.9 })), suffix: '%' };
assert.equal(digits(income), 1); assert.equal(label(income, 11.6), '11.6%');
assert.equal(label(chart('lines', 'count', series('Jobs', { 2008: 16.9, 2026: 16.4 })), 16.4), '16.4');
assert.equal(label(chart('lines', 'percent', series('Growth', { 2014: 0, 2026: 139.2 })), 139.2), '139%');
assert.equal(label(chart('bars', 'percent', series('Change', { a: 11.6, b: 11.9 })), 11.9), '11.9%');
assert.equal(label(chart('lines', 'count', series('Students', { 2014: 1002, 2026: 998.5 })), 1002), '1,002');
assert.equal(tick(0.5, 'count'), '0.5'); assert.equal(tick(2.5, 'usd'), '$2.50'); assert.equal(tick(20, 'count'), '20');
assert.equal(words(0.3, 'usd', true), '$0'); assert.equal(short(957_396), '$957,396');
/* So is the way large amounts are shortened. */
const town = chart('bars', 'usd', series('Spent', { a: 957_396, b: 119_547 })), household = chart('lines', 'usd', series('Income', { 2019: 99_089, 2025: 101_899 }));
assert.equal(label(town, 957_396), '$957K'); assert.equal(label(household, 101_899), '$101,899'); assert.equal(label(household, 99_089), '$99,089');

/* Dates, and links in the text of an answer. */
assert.equal(dateWords('2025-26'), '2025-26'); assert.equal(dateWords('FY2027'), 'FY2027'); assert.equal(dateWords('2026-11'), 'November 2026'); assert.equal(dateWords('2026-12-23'), 'December 23, 2026');
assert.equal(rich('See [police](/answers/police-spending#officers).'), 'See <a href="/answers/police-spending#officers">police</a>.');
for (const bad of ['[x](https://example.org)', '[x](javascript:alert(1))', '[x](//example.org)', '[x](/a" onclick="b)', '<a href="/x">x</a>']) assert.ok(!rich(bad).includes('<a'), bad);
assert.equal(unlinked('See [police](/answers/police-spending).'), 'See police.');
console.log('Gaps, forecasts, decimals, dates and links follow the rules.');
