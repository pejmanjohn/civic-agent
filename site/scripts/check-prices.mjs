/* Prices from the Mercer Island rehearsal. Keep the chart, table and exact figures together. */
import assert from 'node:assert/strict';
import { exact, figureUnit, said } from '../src/country/sources.ts';
import { short, tick } from '../src/lib/format.ts';
import { picture } from '../src/country/news.ts';

const water = ['6.60', '11.17', '13.40', '18.03', '0.10', '0.30', '10.37'];
const fixed = ['55.55', '138.88', '125.32', '62.22', '12.14', '53.15', '12.26'];
const trash = ['20.57', '21.32', '38.41', '39.97', '61.27', '63.95', '77.37', '80.95'];
const county = ['0.59', '0.79', '1.01', '1.35', '1.91', '2.56', '2.69', '3.60'];
const rates = { record: 'taxes', label: 'Trash rate per month', unit: 'usd', definition: '' };
const unit = (values, m = rates) => figureUnit(m, values.map((value) => ({ value })));
for (const values of [water, fixed, trash, county]) {
  for (const value of values) for (const format of [said, exact]) assert.equal(format(Number(value), unit(values)), '$' + value);
}
const place = 'wa/mercer-island';
const chart = picture({
  id: place + '/taxes', place, entries: [],
  meta: { headline: { asks: 'What does trash pickup cost?', answers: 'A weekly cart is $39.97 a month.' }, measures: { trash: rates } },
  figures: trash.map((value, i) => ({ place, measure: 'trash', period: String(2026 + i % 2), value, category: 'Cart ' + Math.floor(i / 2) })),
});
for (const price of trash.filter((_, i) => i % 2)) assert.ok(chart.includes('$' + price), price);
const salaries = unit(['101562', '119785'], { ...rates, record: 'spending' });
assert.equal(said(101562, salaries), '$101,562');
const budget = unit(['112797187', '9925207', '10000'], { ...rates, record: 'budget' });
assert.equal(said(112797187, budget), '$113 million');
assert.equal(exact(9925207, budget), '$9,925,207');
assert.equal(said(0.55644, unit(['0.55644'], { ...rates, unit: 'percent' })), '0.556%');
assert.equal(said(5, unit(['5', '12'])), '$5.00');
assert.equal(said(1200.5, unit(['1200.50', '2400'])), '$1,200.50');
const total = unit(['0.10', '0.30', '6.60', '1250000.40']);
assert.equal(said(1250000.40, total), '$1,250,000.40');
assert.equal(exact(0.1, total), '$0.10');
assert.equal(said(0.001, total), '$0.001');
assert.equal(tick(2.5e9, total), '$2.5B');
assert.equal(short(37.6e9, total), '$37.6B');
assert.equal(said(158000507.08, unit(['158000507.08'], { ...rates, record: 'budget' })), '$158 million');
console.log('All 30 rates keep their cents. Pay, budget totals, tax rates and chart labels keep their scale.');
