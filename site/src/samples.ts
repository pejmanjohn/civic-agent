/* SAMPLE NUMBERS, made up to show how charts look. Used only by the component gallery, which is not
   part of a normal build. Never import this file from a public page. */
import type { Chart, Series } from './charts/index.ts';

const YEARS = Array.from({ length: 21 }, (_, i) => String(2005 + i));
const along = (name: string, start: number, end: number, shape: (t: number) => number = (t) => t, wobble = 0): Series => ({
  name, points: YEARS.map((label, i) => { const t = i / (YEARS.length - 1); return { label, value: Math.round((start + (end - start) * shape(t)) * (1 + wobble * Math.sin(i * 2.1))) }; }),
});
const prices: Series = { name: 'Prices', points: YEARS.map((label, i) => ({ label, value: +(100 * 1.021 ** Math.min(i, 15) * 1.043 ** Math.max(0, i - 15)).toFixed(2) })) };
const people = along('People', 6_300_000, 8_100_000);

export const policing: Chart = { kind: 'pace', title: 'SAMPLE: police spending by all cities and counties', unit: 'usd', series: [along('Police spending', 1.35e9, 3.9e9, (t) => t ** 1.35, 0.008)], prices, people, note: 'Sample numbers, not real.' };
export const libraries: Chart = { kind: 'pace', title: 'SAMPLE: library spending', unit: 'usd', series: [along('Library spending', 310e6, 455e6, (t) => t ** 0.8, 0.006)], prices, people, note: 'Sample numbers, not real.' };
export const crossing: Chart = { kind: 'pace', title: 'SAMPLE: park spending, behind for years and then ahead', unit: 'usd', series: [along('Park spending', 400e6, 1010e6, (t) => t ** 2.3, 0.01)], prices, people, note: 'Sample numbers, not real.' };
export const recent: Chart = {
  ...policing, title: 'SAMPLE: police spending as columns, with a partial year', look: 'columns',
  series: [{ name: 'Police spending', points: policing.series[0].points.slice(-11).map((p, i, all) => (i === all.length - 1 ? { ...p, value: p.value * 0.45, partial: true, note: 'January through May only' } : p)) }],
};
export const students: Chart = {
  ...policing, title: 'SAMPLE: spending on schools', series: [along('School spending', 8.1e9, 21.7e9, (t) => t ** 1.4)], people: along('Students', 1_000_000, 1_060_000, (t) => Math.sin(t * 2)), people_words: { one: 'student', many: 'enrollment' },
};
export const paired: Chart = {
  ...policing, title: 'SAMPLE: police spending and reported crime',
  result: { title: 'SAMPLE: reported crimes for every 1,000 people', unit: 'count', series: [{ name: 'Reported crimes per 1,000', points: YEARS.map((label, i) => ({ label, value: +(52 - i * 1.15 + 5 * Math.sin(i / 2.4) + (i > 15 ? (i - 15) * 1.1 : 0)).toFixed(1) })) }] },
};
/** Two years with no figure, then two that have not happened. */
export const broken: Chart = {
  ...policing, title: 'SAMPLE: property tax, with two missing years and a forecast', verb: 'billed', forecast: { from: '2024', note: 'sample projections' },
  series: [{ name: 'Property tax', points: policing.series[0].points.filter((p) => p.label !== '2012' && p.label !== '2018') }],
};
export const survey: Chart = {
  kind: 'lines', title: 'SAMPLE: a yearly survey that skipped a year, and one that stopped', unit: 'count', lead: 'New survey', note: 'Sample numbers, not real.',
  series: [{ name: 'New survey', points: YEARS.slice(9).filter((y) => y !== '2020').map((label, i) => ({ label, value: 16.4 - i * 0.35 })) }, { name: 'Old survey', points: YEARS.slice(0, 9).map((label, i) => ({ label, value: 19 - i * 0.2 })) }],
};
export const whatGrew: Chart = {
  kind: 'grew', title: 'SAMPLE: what grew in city spending, 2015 to 2025', unit: 'usd', ref: { value: 38, label: 'Inflation was 38%' }, note: 'Sample numbers, not real.',
  series: [
    { name: '2015', points: [['Homeless services', 61e6], ['Police', 1.21e9], ['Fire and medical', 905e6], ['Streets', 640e6], ['Libraries', 188e6], ['Parks', 402e6], ['City halls and administration', 780e6], ['Jails', 96e6]].map(([label, value]) => ({ label: label as string, value: value as number })) },
    { name: '2025', points: [['Homeless services', 217e6], ['Police', 2.1e9], ['Fire and medical', 1.49e9], ['Streets', 885e6], ['Libraries', 231e6], ['Parks', 561e6], ['City halls and administration', 1.09e9], ['Jails', 88e6]].map(([label, value]) => ({ label: label as string, value: value as number })) },
  ],
};
