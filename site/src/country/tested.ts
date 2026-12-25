/* How often we are wrong, in words that /about and /accuracy share: what a second table showed in our own, and then what our
   checks catch in a test. The newest hard test leads. The numbers are in tested.json. */
import tests from './tested.json';

interface Hard { on: string; /** What it was about, when that wasn't copies of all kinds of records. */ of?: string; /** How many copies of real documents. */ records?: number; serious: number; found: number; by: string; /** How many the checks alone would have let in, and how many of those had a serious mistake. */ let_in?: number; let_in_wrong?: number; /** How many were put there for the test. The rest were in the records already. */ planted?: number }
export const hard = tests.hard as Hard[], simple = tests.simple, again = tests.again, [latest] = hard;
/** The answer to "How often is it wrong?" It is about our own tables. A test says how well we catch mistakes, and not how many
    are here, so it can't answer this: two readers took "we missed 6 of 21" for a site that is wrong a quarter of the time. */
export const worst = [{ text: `When we made ${again.tables} of our tables a second time, ` }, { text: String(again.wrong), n: true }, { text: ' had a serious mistake.' }];
/** Says that all are corrected only when they are. */
export const corrected = again.corrected === again.mistakes ? 'All of them are corrected.' : again.corrected ? `${again.corrected} of them are corrected so far.` : 'We are correcting them now.';
