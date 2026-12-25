/* How often we miss a mistake, in words that /about and /accuracy share. The newest hard test leads. The numbers are in tested.json. */
import tests from './tested.json';

interface Hard { on: string; /** How many copies of real documents it was about. */ records?: number; serious: number; found: number; by: string; /** How many were put there for the test. The rest were in the records already. */ planted?: number }
export const hard = tests.hard as Hard[], simple = tests.simple, [latest] = hard;
const missed = (t: Hard) => t.serious - t.found;
/** The answer to "How often is it wrong?" The number says how well we catch mistakes, and not how many are here, so it can't stand alone:
    two readers took "we missed 6 of 21" for a site that is wrong a quarter of the time. */
export const worst = [{ text: `We don’t know yet. In a test, our checks caught ${latest.found} of ${latest.serious} serious mistakes and ` }, { text: `missed ${missed(latest)}`, n: true }, { text: '.' }];
