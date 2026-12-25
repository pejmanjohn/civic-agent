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
  ['a fall with one year up', wayOfCounts([900, 700, 860, 600]), 'up', 'It goes up and down.'],
  ['New Bedford, violent crime down and thefts the same', wayOfBoth(wayOfCounts([635, 508, 362, 347]), wayOfCounts([1582, 1570, 1561, 1565])), 'up', 'No.'],
  ['one down and one up', wayOfBoth('down', 'up'), 'up', ''],
  ['Toledo, people', wayOfPeople([270280, 268747, 266387, 265250, 264385, 263423]), 'up', 'About the same.'],
  ['Cleveland, students', wayOfPeople([39410, 34941, 32370]), 'down', 'Yes.'],
];
const bad = TRIES.filter(([, way, yes, want]) => wordFor(way, yes) !== want);
for (const [name, way, yes, want] of bad) console.log(`${name}: wanted "${want}", got "${wordFor(way, yes)}"`);
console.log(bad.length ? `${bad.length} wrong` : `The word is right in all ${TRIES.length}`);
process.exit(bad.length ? 1 : 0);
