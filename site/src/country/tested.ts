/* How often we are wrong, in words that /about and /accuracy share: what a second table showed in our own, and then what our
   checks catch in a test. The newest hard test leads. The numbers are in tested.json. */
import tests from './tested.json';

interface Hard { on: string; /** What it was about, when that wasn't copies of all kinds of records. */ of?: string; /** How many copies of real documents. */ records?: number; serious: number; found: number; by: string; /** How many the checks alone would have let in, and how many of those had a serious mistake. */ let_in?: number; let_in_wrong?: number; /** How many were put there for the test. The rest were in the records already. */ planted?: number }
export const hard = tests.hard as Hard[], simple = tests.simple, again = tests.again, [latest] = hard;
/** What one hard look at our own tables found. It counts tables with a mistake in them, and not answers that are wrong. Said as
    the answer to "How often is it wrong?", it read as if a fifth of the site were. So /about says it as what we did, and
    /accuracy says that nobody has measured the answers yet. */
export const found = [{ text: String(again.mistakes), n: true }, { text: ` serious mistakes in ${again.wrong} of ${again.tables} tables` }];
/** Says that all are corrected only when they are. */
export const corrected = again.corrected === again.mistakes ? 'All of them are corrected.' : again.corrected ? `${again.corrected} of them are corrected so far.` : 'We are correcting them now.';
