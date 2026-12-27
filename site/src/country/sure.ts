/* Whether a list of yearly numbers has earned a word such as "Yes." in large type. The page prints the word across the
   screen, so it has to hold up. 232 crimes one year and 256 three years later can be chance, and then there is no yes. */

type Turn = 'up' | 'down' | 'same' | 'mixed' | '';
export type Way = Turn | 'lowest' | 'highest';
/** Fewer than this in every year, and one bad weekend makes a trend. */
export const ENOUGH = 100;
/** Half again as many in one year, or less than half. */
const JUMP = 1.5;
/** How far apart two counts are, in steps of what chance alone would do. */
const apart = (a: number, b: number) => (b - a) / Math.sqrt(Math.max(1, a + b));

/** The first place in the list that people alone don't explain, or -1, so that an answer can say which year it was. */
export const jumpIn = (years: number[]) => years.findIndex((y, i) => i > 0 && (y > years[i - 1] * JUMP || y * 2 < years[i - 1]));

/** A twentieth. In a city of millions a step of 2% is more than chance, and it is still no turn. */
const STEP = 0.05;
/** "About the same" is a claim, too. Beyond this, two counts that chance can explain are neither the same nor different. */
const SAME = 0.15;
/** Further apart than chance would bring two counts, and by a twentieth at least. */
export const beyond = (a: number, b: number): boolean => Math.abs(apart(a, b)) >= 3 && Math.abs(b / a - 1) >= STEP;
/** Counts of things that happen, such as crimes. The first and the last year have to differ by three times what chance does
    and by a twentieth, and no step in between may go the other way by half as much as the whole change. Memphis rose 6% once
    and then fell by a quarter, and that is down. Twice would do for one city, but we answer for
    thousands, and one in twenty of them would get a word by luck. '' is too little to say anything, or a jump in one year
    that people alone don't explain: Lafayette's count went from 582 to 993. Police change how they count.
    engine/sure.py is the same rule for the pages, and mcp/test/meaning.test.mjs holds the two together. */
export function wayOfCounts(years: number[]): Way {
  const [first, last] = [years[0], years.at(-1)!];
  if (years.length < 3 || Math.max(...years) < ENOUGH || jumpIn(years) > 0) return '';
  const way = Math.sign(last - first), back = years.slice(1).some((y, i) => beyond(years[i], y) && Math.sign(y - years[i]) === -way && Math.abs(y - years[i]) * 2 >= Math.abs(last - first));
  if (beyond(first, last) && !back) return way > 0 ? 'up' : 'down';
  /* Chicago went from 14,321 to 15,948, 14,245 and 11,417. It goes up and down, and what matters is that the last year is
     the lowest by far. That is true whichever year somebody compares with. */
  const before = years.slice(0, -1), least = Math.min(...before), most = Math.max(...before);
  if (last < least && beyond(least, last)) return 'lowest';
  if (last > most && beyond(most, last)) return 'highest';
  const [low, high] = [Math.min(...years), Math.max(...years)];
  if (beyond(low, high) && high / low >= 1.1) return 'mixed';
  return Math.abs(last / first - 1) <= SAME ? 'same' : '';
}
/** Numbers of people, where everybody was counted or the same office made each estimate the same way. Chance is no
    question here, and a change under 3% in all is still not worth a yes. */
export function wayOfPeople(years: number[]): Turn {
  const first = years[0], last = years.at(-1)!, change = last / first - 1, way = Math.sign(change);
  if (years.length < 2 || !(first > 0)) return '';
  /* Minot grew for ten years and has lost a little in each of five since. No single step shows that, and all of them do. */
  const back = years.some((y, i) => years.slice(i + 1).some((z) => (z / y - 1) * way <= -0.02));
  if (Math.abs(change) < 0.03) return Math.max(...years) / Math.min(...years) >= 1.05 ? 'mixed' : 'same';
  return back ? 'mixed' : way > 0 ? 'up' : 'down';
}
/** Two counts behind one question, such as violent crimes and thefts. One may stay the same while the other moves. When
    they go different ways, or one of them goes up and down, there is no one word for both. */
export function wayOfBoth(a: Way, b: Way): Way {
  if (a === b) return a;
  return a === 'same' && (b === 'up' || b === 'down') ? b : b === 'same' && (a === 'up' || a === 'down') ? a : '';
}
const NUMBERS = ['three', 'four', 'five', 'six', 'seven', 'eight', 'nine', 'ten'];
/** "The lowest in four years." The number is how many years we have, and the sentence under it names them all. */
export const recordOf = (way: 'lowest' | 'highest', years: number) => `The ${way} in ${NUMBERS[years - 3] ?? years} years.`;
/** What a question that begins with "Is" or "Are" gets for an answer. `yes` is the way that makes it true, and `years` how
    many years the numbers are from. */
export function wordFor(way: Way, yes: 'up' | 'down', years: number): string {
  const says = (is: 'up' | 'down') => (yes === is ? 'Yes.' : 'No.');
  return { '': '', same: 'About the same.', mixed: 'It goes up and down.', up: says('up'), down: says('down'), lowest: `${says('down')} ${recordOf('lowest', years)}`, highest: `${says('up')} ${recordOf('highest', years)}` }[way];
}
