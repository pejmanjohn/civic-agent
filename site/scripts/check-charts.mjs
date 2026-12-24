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

/* Words on a chart. The list always has all of them, for a phone and for anyone who listens to the page. */
const left = { ...chart('columns', 'usd', series('Left', { 2019: 2e9, 2020: 1.4e9, 2021: 4.2e9, 2022: 6.3e9, 2023: 5.3e9, 2024: 4.9e9, 2025: 2.5e9, 2026: 1.8e9, 2027: 0.4e9, 2028: -1.5e9 })), forecast: { from: '2027' } };
const told = chartHtml({ ...left, callouts: [{ from: '2021', to: '2022', text: 'Money poured in. People bought more things.' }, { from: '2028', text: 'The deficit in the news.' }] });
assert.ok(told.includes('<b>2021 to 2022</b> <span class="head">Money poured in.</span> People bought more things.'));
assert.ok(told.includes('class="told low right"'), 'words about an amount below zero sit under the line');
assert.ok(/class="cols[^"]*s-brief/.test(told) && !/class="cols[^"]*w-brief/.test(told), 'a phone gets the headlines and a wide chart all of it');
/* A headline with no room steps down to the list. It never makes the chart taller. */
const tight = chartHtml({ ...left, callouts: [{ from: '2021', to: '2022', text: 'Money poured in.' }, { from: '2023', text: 'Lawmakers set some of the money aside for later years.' }, { from: '2024', to: '2026', text: 'Spent more than it collected.' }] });
assert.ok(/<p class="told s-off[^>]*><b>Lawmakers/.test(tight) && !/<p class="told s-off[^>]*><b>Money/.test(tight));
assert.ok([...tight.matchAll(/--s-up:(\d+)px/g)].every(([, v]) => Number(v) < 120));

/* A column chart drops its scale only when every column says its own value. */
assert.ok(/class="cols[^"]*s-clean/.test(told) && told.includes('Billions of dollars') && told.includes('<span class="unit-out">0.4</span>'));
const crowd = chartHtml(chart('columns', 'usd', series('Spent', Object.fromEntries(Array.from({ length: 24 }, (_, i) => [2002 + i, 120 + i * 4])))));
assert.ok(!crowd.includes('s-clean') && crowd.includes('$200'));

/* Lines are named where they end, even on a phone. */
const two = { ...chart('lines', 'usd', series('Spent', { 2022: 3e10, 2023: 3.3e10, 2024: 3.6e10 }), series('Collected', { 2022: 3.2e10, 2023: 3.3e10, 2024: 3.4e10 })), lead: 'Spent' };
assert.ok(chartHtml(two).includes('ends-named'));

/* A total is added up from its parts, stands above them and is in the table too. */
const parts = chart('bars', 'percent', { name: 'Share', points: [{ label: 'Health', value: 13, part_of: 'Care', highlight: true }, { label: 'Child care', value: 9, part_of: 'Care', highlight: true }, { label: 'Schools', value: 27 }] });
assert.deepEqual([...chartHtml(parts).matchAll(/<span class="nm">([^<]+)<\/span>/g)].map((m) => m[1]), ['Care', 'Health', 'Child care', 'Schools']);
assert.deepEqual(chartTable(parts).rows[0], ['Care, all together', '22.0%']);

/* An amount to hold the columns against is on the scale, and its words are on the plot or right under it. */
const held = chartHtml({ ...chart('columns', 'usd', series('Savings', { 2019: 1.6e9, 2020: 1.7e9, 2021: 0.02e9, 2022: 0.3e9, 2023: 0.7e9, 2024: 1e9, 2025: 1.2e9, 2026: 1.4e9 })), ref: { value: 1.9e9, label: 'Needed' } });
assert.ok(/class="level[^"]*"/.test(held) && held.includes('$1.9B') && held.includes('Needed'));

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
assert.equal(rich('See [police](/wa/answers/police-spending#officers).'), 'See <a href="/wa/answers/police-spending#officers">police</a>.');
for (const bad of ['[x](https://example.org)', '[x](javascript:alert(1))', '[x](//example.org)', '[x](/a" onclick="b)', '<a href="/x">x</a>']) assert.ok(!rich(bad).includes('<a'), bad);
assert.equal(unlinked('See [police](/wa/answers/police-spending).'), 'See police.');
console.log('Gaps, forecasts, decimals, dates and links follow the rules.');
