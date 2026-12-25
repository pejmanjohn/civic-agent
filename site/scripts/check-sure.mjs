/* The word in large type, tried on real cities. npm run check:sure */
import { wayOfBoth, wayOfCounts, wayOfPeople, wordFor } from '../src/country/sure.ts';

const TRIES = [
  ['Erie, violent crime', wayOfCounts([567, 472, 347, 290]), 'up', 'No.'],
  ['San Antonio, violent crime', wayOfCounts([12935, 10344, 8998, 8183]), 'up', 'No.'],
  ['Hickory, violent crime', wayOfCounts([232, 220, 182, 256]), 'up', 'It goes up and down.'],
  /* A hair short: 158 and 216 are 2.999 steps of chance apart, and the rule asks for 3. */
  ['La Crosse, violent crime', wayOfCounts([158, 137, 199, 216]), 'up', 'It goes up and down.'],
  ['a clear rise', wayOfCounts([400, 440, 470, 520]), 'up', 'Yes.'],
  ['Lafayette, a change in counting', wayOfCounts([582, 993, 1295, 1383]), 'up', ''],
  ['Huntsville, a change in counting', wayOfCounts([654, 292, 1105, 924]), 'up', ''],
  ['a small town', wayOfCounts([6, 9, 14, 22]), 'up', ''],
  ['232 and then 256', wayOfCounts([232, 240, 251, 256]), 'up', 'About the same.'],
  ['Chicago, violent crime', wayOfCounts([14321, 15948, 14245, 11417]), 'up', 'No. The lowest in four years.'],
  ['Chicago, asked the other way', wayOfCounts([14321, 15948, 14245, 11417]), 'down', 'Yes. The lowest in four years.'],
  ['the highest after a fall', wayOfCounts([1700, 2100, 1650, 2400]), 'up', 'Yes. The highest in four years.'],
  ['the lowest, and a hair is not enough', wayOfCounts([900, 610, 860, 600]), 'up', 'It goes up and down.'],
  /* 700 and 600 are 2.8 steps of chance apart. */
  ['a fall with one year up', wayOfCounts([900, 700, 860, 600]), 'up', 'It goes up and down.'],
  ['New Bedford, violent crime down and thefts the same', wayOfBoth(wayOfCounts([635, 508, 362, 347]), wayOfCounts([1582, 1570, 1561, 1565])), 'up', 'No.'],
  ['one down and one up', wayOfBoth('down', 'up'), 'up', ''],
  ['Toledo, people', wayOfPeople([270280, 268747, 266387, 265250, 264385, 263423]), 'up', 'About the same.'],
  ['Cleveland, students', wayOfPeople([39410, 34941, 32370]), 'down', 'Yes.'],
];
const bad = TRIES.filter(([, way, yes, want]) => wordFor(way, yes, 4) !== want);
for (const [name, way, yes, want] of bad) console.log(`${name}: wanted "${want}", got "${wordFor(way, yes, 4)}"`);
console.log(bad.length ? `${bad.length} wrong` : `The word is right in all ${TRIES.length}`);
process.exit(bad.length ? 1 : 0);
