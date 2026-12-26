/* How often we are wrong, in words that /about and /accuracy share: what a second table showed in our own, and then what our
   checks catch in a test. The newest hard test leads. The numbers are in tested.json. */
import tests from './tested.json';

interface Hard { on: string; /** What it was about, when that wasn't copies of all kinds of records. */ of?: string; /** How many copies of real documents. */ records?: number; serious: number; found: number; by: string; /** How many the checks alone would have let in, and how many of those had a serious mistake. */ let_in?: number; let_in_wrong?: number; /** How many were put there for the test. The rest were in the records already. */ planted?: number }
export const hard = tests.hard as Hard[], simple = tests.simple, again = tests.again, [latest] = hard;
/** What a visitor wants to know: how many of the answers are wrong. They were picked at random and checked by somebody else. What one
    hard look at our own tables found (`again`) counts tables with a mistake in them. As the answer to "How often is it wrong?" it read
    as if a fifth of the site were. */
export const seen = tests.answers;
export const found = [{ text: `${seen.wrong}`, n: true }, { text: ` of ${seen.checked} answers were wrong.` }];
