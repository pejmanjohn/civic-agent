/* The line that keeps going, and an example of what it does. The places are real and the numbers are made up, so the
   page calls it an example. The kinds of work are the ones ./civic next hands out. */
export const KEEP_GOING = 'Help build civic.sh. Take whatever is needed most, and keep going until I stop you. Start here: https://civic.sh/start';

export interface Job { place: string; what: string; /** After "Next: Toledo, Ohio," */ short: string; steps: string[]; found: string; end: string }
const add = (place: string, what: string, count: string): Job => ({ place, what, short: what.replace(/\.$/, '').replace(/^\w/, (c) => c.toLowerCase()), steps: ['Looking for the official page', 'Found it. Reading', `${count} checked`], found: `${count} checked`, end: 'Sent' });
export const RUN: Job[] = [
  add('Toledo, Ohio.', 'Budget.', '214 numbers'),
  { place: 'Duluth, Minnesota.', what: 'Somebody else’s budget, read again.', short: 'read somebody’s budget again', steps: ['Opening the document', 'Reading it cold', '3 of 3 rows match'], found: '3 of 3 rows match', end: 'Cleared' },
  add('Santa Fe County, New Mexico.', 'Council votes.', '41 votes'),
  add('Kentucky.', 'Tax rates of every county and city.', '1,906 rates'),
  { place: 'Boise, Idaho.', what: 'A new budget is out.', short: 'a new budget is out', steps: ['Opening the new book', 'Comparing it with last year', '38 numbers brought up to date'], found: '38 numbers brought up to date', end: 'Sent' },
  add('Lane County, Oregon.', 'Audits.', '12 findings'),
  add('Alabama.', 'Spending per student in every school system.', '152 school systems'),
  add('Macon, Georgia.', 'Election results.', '96 counts'),
];
