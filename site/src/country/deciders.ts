/* Who decides the thing that a scene of scenes.ts is about, in one sentence that nobody at that office can call wrong. The names that differ from
   state to state are in registry/deciders.json, each with the page and the words that prove it. Where we don't hold the name of a board or a council, it's
   "the people elected to run the township", which is true everywhere. Where the law differs from town to town, nothing is said. Never a person's name.
   /who/<place> says who sits there. No Node, no Astro and no database. */
import table from '../../../registry/deciders.json' with { type: 'json' };
import { list, upper } from './words.ts';

type Named = Record<string, { name: string }>;
type Said = Record<string, { say: string }>;
const county = table.county as Named, town = table.town as Named, meeting = table.meeting as Record<string, { kind: string }>, bill = table.bill as Said, sales = table.sales as Said, other = table.other as Said, vote = table.school_vote as Said;

export interface Whose {
  /** "bill.high". */ kind: string; state: string;
  /** What the page is about, and whose number it is when it isn't the place's own. */ pool: 'city' | 'town' | 'county' | 'schools'; what: string; county?: boolean;
  /** "Fresno’s council", where we keep it. */ council?: string;
  /** It lies in no county: an independent city, one with its county in one, or any town of a state without counties. */ alone?: boolean;
  /** It has a property tax of its own, as far as we hold it. */ levies?: boolean;
  /** Who runs the schools when no school district with a tax of its own does: the place itself, its county, or another place. */ runs?: '' | 'itself' | 'county' | 'other'; runner?: string;
  /** Two bodies pay for these schools: a county and a city that lies in none, or two counties. */ joint?: boolean;
  /** An office of the EPA looks after this water system itself. */ epa?: boolean;
  /** A sales tax that changes: "county" where the state's own table prints one rate for a whole county, and "unsaid" where it prints what everything comes to. */ part?: 'county' | 'unsaid';
  /** "The Mid-MO Ambulance District added this tax.", by the state's notice of the change. mcp/src/sales-reasons.ts */ added?: string;
}
/** Boards that are more than one person in their name. */
const many = (name: string) => /(?:commissioners|trustees|trustee and board|^the people .*)$/.test(name);
/** Kansas City's and St. Louis's police answer to a board of the state. */
export const APART = new Set(['mo/kansas-city', 'mo/st-louis']);
/** Judges decide on the budget of a county in Vermont, and the county's members of the legislature in New Hampshire. Massachusetts has hardly any left. */
const ELSEWHERE = new Set(['vt', 'nh', 'ma']);
/** The six states where a town meeting, a council, a board of finance or a regional district can decide, and each place has its own way. */
const ENGLAND = new Set(['ct', 'ma', 'me', 'nh', 'ri', 'vt']);
const COUNTY: Record<string, string> = { la: 'parish', ak: 'borough' };

function boardOf(w: Whose): string {
  if (w.pool === 'county' || w.county) return county[w.state]?.name ?? `the people elected to run the ${COUNTY[w.state] ?? 'county'}`;
  return w.council ?? (w.pool === 'town' ? town[w.state]?.name : undefined) ?? `the people elected to run the ${w.what}`;
}
/** "The people elected to run the city decide on its budget." In a town with a town meeting the voters do. As short as it stays true: it stands on a phone's first screen. */
function decides(w: Whose, on: string, tax = false): string | undefined {
  const theirs = w.pool === 'county' || w.county, met = w.pool === 'town' && !w.county ? meeting[w.state]?.kind : undefined, name = boardOf(w);
  if (theirs ? ELSEWHERE.has(w.state) : w.state === 'ct' && (tax || w.pool === 'town')) return undefined;
  if (met === 'or people') return `The voters decide on ${tax ? 'this tax' : 'the budget'}, or the people they elect.`;
  if (met && tax) return met === 'or board' ? 'Voters decide at a town meeting, or leave it to the town board.' : 'Voters decide on this tax at a town meeting.';
  return `${upper(name)} ${many(name) ? 'decide' : 'decides'} on ${on}.`;
}
/** Who gets a part of one home's bill. */
function whole(w: Whose): string | undefined {
  if (w.state === 'ct') return undefined;
  if (bill[w.state]) return bill[w.state]!.say;
  const the = `the ${w.what}`, state = w.state in table.state_part ? ['the state'] : [], theirs = `the ${COUNTY[w.state] ?? 'county'}`;
  /* Where a county or a town runs the schools, they have no tax of their own. */
  if (w.runs === 'itself') return w.alone ? `It goes to ${the}, and pays for the schools, too.` : `${upper(the)}’s part pays for the schools, too.`;
  if (w.runs === 'county') return w.levies && w.pool !== 'county' ? `It goes to ${theirs}, ${the} and the schools.` : `${upper(theirs)}’s part pays for the schools, too.`;
  if (w.runs === 'other' || w.state === 'ak') return undefined;
  const all = ['schools', ...(w.pool === 'county' ? [theirs] : w.alone ? [] : [theirs]), ...(w.pool !== 'county' && w.levies ? [the] : []), ...state];
  const get = w.pool !== 'county' && w.levies ? all : [...all, 'others'];
  return `It goes to ${list(get.length > 3 ? get.map((g) => g.replace('the ', '')) : get)}.`;
}
/** The money of the schools. */
function money(w: Whose): string | undefined {
  if (!w.runs) return vote[w.state]?.say ?? (ENGLAND.has(w.state) ? undefined : 'The school board decides on this budget.');
  /* In New Jersey a board of the mayor, the council and the school board sets it. */
  return w.joint || w.state === 'nj' || (ENGLAND.has(w.state) && w.state !== 'ma') ? undefined : `The ${w.runner} decides how much of its own money the schools get.`;
}
/** Nothing is worked out here. All of Moniteau County, Missouri goes up by half a cent, and so does most of the next one: it is an ambulance district in both, and not the county.
    Most lists of rates don't say whose part changes, but the states' notices do. Where nobody has read them, nothing is said: "the list doesn't say" sounded as if something were hidden. */
const MOVES = { county: 'The whole county pays the change.', unsaid: undefined };

/** One sentence, or nothing where we can't stand behind one for this state. */
export function whoDecides(w: Whose): string | undefined {
  const m = w.kind.split('.')[0]!, its = 'its budget';
  switch (m) {
    case 'bill': case 'homerate': return whole(w);
    case 'cents': case 'tax': case 'levy': return decides(w, m !== 'cents' ? 'it' : w.pool === 'county' || w.county ? 'the county’s part'.replace('county', COUNTY[w.state] ?? 'county') : 'its part', true);
    case 'sales': return w.added ?? (w.part ? MOVES[w.part] : sales[w.state]?.say);
    case 'student': return money(w);
    case 'fed': return 'Congress decides how much federal money there is for schools.';
    case 'class': case 'pupils': case 'grad': return 'The school board runs these schools.';
    case 'votes': return 'The voters decided it.';
    case 'bus': return other[`bus.${w.state}`]?.say;
    case 'police': case 'theft': case 'violent': case 'cars': case 'burglary': case 'theft-few': case 'violent-few': return decides(w, 'the police budget');
    case 'staff': case 'jobs': case 'owe': case 'plan': case 'spend': case 'build': return decides(w, w.pool === 'county' || w.county ? 'the county’s budget'.replace('county', COUNTY[w.state] ?? 'county') : its);
    case 'water': return (w.epa || w.state === 'wy' || w.state === 'dc' ? other['water.epa'] : other.water)!.say;
    case 'bodies': return 'State law says which public bodies there can be.';
    case 'vote': case 'turnout': case 'polls': case 'early': case 'mail': case 'ways': return 'The state’s legislature decides how people can vote.';
  }
  return undefined;
}
