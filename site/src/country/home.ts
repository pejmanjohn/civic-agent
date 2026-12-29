/* What the page of a place knows about it, and in which building of the picture each question lives. The answers are worked out before the
   site is built, by the code that writes /answer (mcp/src/homes.ts), so the page says what the answer says, word for word. Nothing here has a
   number. No Node, no Astro and no database, because the Worker runs this too. */
import type { Row } from './rows.ts';
import type { Card, Fact, Kind, Named, RecordId } from './types.ts';
import type { ExploreFile } from './explore.ts';
import { SCENES, scenesIn, type Scene, type ScenesFile } from './scenes.ts';
import type { MoreFile } from './lights.ts';
import { nextDay } from './gate.ts';
import { day, promptFor } from './words.ts';

/** One answer: its subject, the short answer with the number between ** marks, when it is from, who says it, the same number for the whole state,
    for a sum of money that somebody has confirmed what it is for each resident, what belongs right under it (how often such a number is wrong, what is in it,
    or what was counted), and the last day on which it holds. */
export type Lit = [id: string, say: string, when: string, by: string, state: string, each: string, under: string, until: string];
/** A change that has its day, read out of the answer that says so. Once the day is over the page doesn't tell it. */
export interface Soon { id: string; now: string; then: string; day: string }
/** A line of /homes/<state>/<nn>.json. Only what is the place's own: its schools and its county have lines of their own. */
export interface Home {
  a: Lit[];
  /** Local headlines, including records brought for a particular question. */
  picks?: Picked[];
  /** The questions behind the names under "Not here yet" that /ask was asked for this place, and had no answer to. Only these can be missing. */ none: string[];
  /** The district that runs its schools, and the county its other numbers are counted in. */ s?: string; c?: string;
  /** Its counties, the one it is mostly in first, and the districts that teach there. */ names: Named[];
  /** The other place of its name, such as the Town of Naples around the village. */ twin?: Named;
  /** Its receipt for property tax, and for a county who spends all the money there, as the tables have them. */ money?: Fact[];
  /** Who keeps some of its records, or all of them: New York City runs the Bronx. The card says which records (`elsewhere`), and this is what they are called. */ run?: Named[];
  soon?: Soon; /** The name of its state, and what it is in the Census Bureau's words. */ state: string; does?: string;
  /** The name of the school system that its answers about schools are from, where the county has two or three: "Asheville City Schools" on the page of Asheville, and the largest on
      the page of the county. */ system?: string; /** Where people of this town live in more than one school district, who
      teaches there, in the words of /ask: "Most people in Long View belong to Hickory Public Schools. Some belong to Burke County Schools." */ shared?: string;
  /** A county that runs only a few of the schools there (runsFew in mcp/src/book.ts). */ few?: true;
  /** Of a county that runs schools, its website: what a town's page has nothing on, it looks for there. */ web?: string;
  /** Answers whose number lies far from those of places like it, of the same kind and about its size. They never stand under a building. */ far?: string[];
  /** How much of its area is water, when that is a lot. Census Bureau, Gazetteer of 2024. */ water?: number;
}
/** A file has each office, and each sentence that several places share, once in `by`. An answer has its place in that list. `v` is the format, and `n` is how many
    answers the place has, so that a line with fewer shows it. */
type Told = string | number;
export interface HomeFile { v: string; by: string[]; places: Record<string, Omit<Home, 'a' | 'none'> & { n: number; /** With a space between them. */ none: Told; a: [string, Told, Told, number, string?, string?, Told?, string?][] }> }
const hash = (text: string) => { let h = 0x811c9dc5; for (const byte of new TextEncoder().encode(text)) h = Math.imul(h ^ byte, 0x01000193); return h >>> 0; };
/** The file that has a place's line. The same sixty-four that /cards uses. */
export const homeFile = (id: string): string => `/homes/${id.split('/')[0]}/${(hash(id) & 63).toString(16).padStart(2, '0')}.json`;

export type Room = 'hall' | 'taxes' | 'police' | 'schools' | 'water' | 'people';
interface Ask {
  id: string; /** In the words of somebody who lives there. */ q: string;
  /** What a bar is called when the state has the number, too. `rate` is the answer that has the number for a fair comparison. */ bar?: string; rate?: string; /** Its bar stands also where it is like the state's. City hall is open first, and has no other picture. */ still?: true;
  /** Counted for the whole county, or by the school district. */ from?: 'c' | 's';
}
interface Building {
  id: Room; name: string; /** Over its answers. */ title: string;
  /** The number under its name: the first of these that is here. One that says if things go well comes before one that only says how much. */
  sign: [ask: string, counts: string, /** On a phone, where six buildings stand in a row: two lines of about nine letters. The building itself says it exactly. */ word: string][];
  asks: Ask[];
}
/** What people pay to whoever governs them. Its picture is a house, because that is what most of it is charged on. */
const TAXES: Building = { id: 'taxes', name: 'Taxes', title: 'The taxes', sign: [['tax-bill', 'property tax a year', 'property|tax'], ['sales-tax', 'sales tax', 'sales|tax']], asks: [
  { id: 'tax-bill', q: 'What does a homeowner pay in property tax?', bar: 'Property tax on a home for a year' }, { id: 'receipt', q: 'Where does the property tax go?' }, { id: 'property-tax-why', q: 'Why is property tax going up?' }, { id: 'sales-tax', q: 'What is the sales tax?' }, { id: 'home-tax-seniors', q: 'Do older people pay less property tax?' }, { id: 'home-tax-appeal', q: 'How do I appeal what my home is valued at?' }, { id: 'tax-rate', q: 'What is the city’s own property tax rate?' }, { id: 'property-tax', q: 'How much property tax does the city bill?' }] };
/** What nobody in office decided stands last: who lives here, and what homes cost. */
const PEOPLE: Building = { id: 'people', name: 'People', title: 'Who lives here, and what homes cost', sign: [['people', 'live here', 'live here']], asks: [
  { id: 'income', q: 'What is the typical household income?', bar: 'Income of the middle household in a year' }, { id: 'rent', q: 'What does it cost to rent?', bar: 'Rent and utilities for a month' }, { id: 'home-value', q: 'What is a home worth?', bar: 'What owners think a home is worth' }, { id: 'own-home', q: 'How many households own their home?', bar: 'Households that own their home' }, { id: 'poverty', q: 'How many live in poverty?', bar: 'Live in poverty' }, { id: 'unemployment', q: 'How many are out of work?', bar: 'Looking for a job and have none', from: 'c' }, { id: 'college', q: 'How many adults finished college?', bar: 'Adults who finished college' }, { id: 'health-insurance', q: 'How many have no health insurance?', bar: 'No health insurance' },
  { id: 'born-abroad', q: 'How many were born abroad?', bar: 'Born abroad' }, { id: 'age', q: 'How old are people?', bar: 'Half are older than' }, { id: 'commute', q: 'How long is the trip to work?', bar: 'Trip to work, one way' }, { id: 'child-poverty', q: 'How many children live in poverty?', bar: 'Children in poverty' }, { id: 'weekly-pay', q: 'What does a job pay?', bar: 'What a job pays in a week', from: 'c' }, { id: 'people', q: 'How many people live here?' }, { id: 'homeless', q: 'How many people have no home?', from: 'c' }, { id: 'internet', q: 'How many homes have broadband?', bar: 'Homes with broadband' }] };
const WATER: Building = { id: 'water', name: 'Water', title: 'The water', sign: [['water', 'health violations', 'rule|breaks']], asks: [{ id: 'water', q: 'Has the drinking water broken health rules?' }, { id: 'water-spending', q: 'What is spent on water and sewers?' }] };
const SCHOOLS: Building = { id: 'schools', name: 'Schools', title: 'The schools', sign: [['math', 'meet the math standard', 'meet|math'], ['graduation', 'finish high school', 'finish|school'], ['per-student', 'for each student', 'for each|student'], ['class-size', 'students for each teacher', 'students|a teacher'], ['students', 'students', 'students']], asks: [
  { id: 'math', q: 'How many meet the state’s standard in math?', bar: 'Meet the standard in math', from: 's' }, { id: 'reading', q: 'How many meet the state’s standard in reading?', bar: 'Meet the standard in reading', from: 's' }, { id: 'graduation', q: 'How many finish high school?', bar: 'Finish high school in four years', from: 's' }, { id: 'per-student', q: 'What is spent on each student?', bar: 'Spent on each student', from: 's' }, { id: 'class-size', q: 'How many students are there for each teacher?', bar: 'Students for each teacher', from: 's' }, { id: 'teacher-pay', q: 'What do teachers earn?', from: 's' },
  { id: 'students', q: 'How many students are there?', from: 's' }, { id: 'school-money', q: 'Who pays for the schools?', from: 's' }, { id: 'teachers', q: 'How many teachers are there?', from: 's' }, { id: 'schools', q: 'How many schools are there?', from: 's' }] };
const POLICE: Building = { id: 'police', name: 'Police', title: 'Police and fire', sign: [['crime-rate', 'violent crimes per 1,000', 'violent|in 1,000'], ['property-crime-rate', 'property crimes per 1,000', 'thefts|in 1,000'], ['crime', 'violent crimes', 'violent|crimes'], ['police-staff', 'work in police', 'jobs']], asks: [
  { id: 'crime', q: 'How much violent crime is there?', bar: 'Violent crimes for every 1,000 people', rate: 'crime-rate' }, { id: 'property-crime', q: 'How much property crime is there?', bar: 'Property crimes for every 1,000 people', rate: 'property-crime-rate' }, { id: 'crimes-solved', q: 'How many violent crimes are solved?' }, { id: 'vehicle-theft', q: 'How many cars are stolen?' }, { id: 'burglary', q: 'How many burglaries are there?' }, { id: 'robbery', q: 'How many robberies are there?' }, { id: 'assault', q: 'How many serious assaults are there?' }, { id: 'murder', q: 'How many murders are there?' },
  { id: 'police', q: 'What do the police cost?' }, { id: 'police-staff', q: 'How many people work in the police?' }, { id: 'fire', q: 'What does the fire department cost?' }, { id: 'fire-staff', q: 'How many people work in the fire department?' }, { id: 'police-pay', q: 'What are the police paid?' }, { id: 'fire-pay', q: 'What is the fire department paid?' }] };
const HALL: Building = { id: 'hall', name: 'City hall', title: 'The city’s money, and who votes', sign: [['spending', 'spent for each resident', 'spent|a person'], ['voted', 'of adult citizens voted', 'voted'], ['staff', 'full time jobs', 'full time|jobs']], asks: [
  { id: 'spending', q: 'How much does the city spend?' }, { id: 'biggest', q: 'What does it spend the most on?' }, { id: 'debt', q: 'What does it owe?' }, { id: 'money-in', q: 'Where does its money come from?' }, { id: 'voted', q: 'How many people vote?', bar: 'Adult citizens who voted', still: true, from: 'c' }, { id: 'congress', q: 'Who represents us in Congress?' }, { id: 'roads', q: 'What does it spend on roads?' }, { id: 'parks', q: 'What does it spend on parks?' }, { id: 'staff', q: 'How many people work for the city?' },
  { id: 'libraries', q: 'What does it spend on libraries?' }, { id: 'transit', q: 'What does it spend on buses and trains?' }, { id: 'jails', q: 'What does it spend on jails and courts?' }, { id: 'health', q: 'What does it spend on health?' }, { id: 'building', q: 'What does it spend on building?' }, { id: 'interest', q: 'What does it pay in interest?' }, { id: 'pay', q: 'What does it pay its workers?' },
  { id: 'registered', q: 'How many are registered to vote?', from: 'c' }, { id: 'how-people-vote', q: 'How do people vote?', from: 'c' }, { id: 'federal-money', q: 'How much federal money comes here?', from: 'c' }, { id: 'governments', q: 'How many public bodies serve us?', from: 'c' }] };
/** A school district has an office of its own, taxes, and the people in it. */
const OFFICE: Building = { id: 'hall', name: 'Money', title: 'The district’s money', sign: [['school-money', 'from the state', 'from state'], ['spending', 'spent for each resident', 'spent|a person'], ['staff', 'full time jobs', 'jobs']], asks: [
  { id: 'school-money', q: 'Who pays for the schools?' }, { id: 'spending', q: 'How much does the district spend?' }, { id: 'debt', q: 'What does it owe?' }, { id: 'staff', q: 'How many people work for it?' }, { id: 'pay', q: 'What does it pay its workers?' }, { id: 'interest', q: 'What does it pay in interest?' }, { id: 'congress', q: 'Who represents us in Congress?' }] };
const only = (b: Building, but: string[]): Building => ({ ...b, asks: b.asks.filter((x) => !but.includes(x.id)) });
/** Who decides comes first, then what they charge and what they answer for. */
const TOWN = [HALL, TAXES, POLICE, SCHOOLS, WATER, PEOPLE];
const ROOMS: Partial<Record<Kind, Building[]>> = { city: TOWN, town: TOWN, county: TOWN, tribe: [HALL, WATER, PEOPLE], school: [only(SCHOOLS, ['school-money']), OFFICE, only(TAXES, ['property-tax-why', 'sales-tax', 'home-tax-seniors', 'home-tax-appeal', 'receipt']), PEOPLE] };
/** The kinds of place whose page is drawn like this. A special district does one job, and a state has a map. */
export const hasHome = (kind: Kind) => !!ROOMS[kind];
/** Every answer that a page can ask for. */
export const asked = [...new Set([...TOWN, OFFICE].flatMap((b) => b.asks.flatMap((x) => [x.id, ...(x.rate ? [x.rate] : [])])))];

/* What the reader below expects of a line. Whoever adds a field to Home or to Lit has to add it here, or the types don't fit, and with it the format gets a new
   name by itself. So does a new question. A file of another format goes unread, and the page is drawn from the tables. */
const LIT = ['id', 'say', 'when', 'by', 'state', 'each', 'under', 'until'] as const satisfies { readonly length: Lit['length'] };
type Check = 'true?' | 'told' | 'text' | 'text?' | 'number?' | 'list' | 'list?' | 'names' | 'names?' | 'name?' | 'soon?';
const LINE = { n: 'number?', a: 'list', none: 'told', names: 'names', state: 'text', s: 'text?', c: 'text?', twin: 'name?', run: 'names?', money: 'list?', soon: 'soon?', does: 'text?', web: 'text?', few: 'true?', system: 'text?', shared: 'text?', far: 'list?', water: 'number?', picks: 'list?' } as const satisfies Record<keyof Home | 'n', Check>;
const named = (x: unknown) => typeof (x as Named | null)?.id === 'string' && typeof (x as Named).name === 'string', soonIs = (x: unknown) => ['id', 'now', 'then', 'day'].every((k) => typeof (x as Record<string, unknown> | null)?.[k] === 'string');
const IS: Record<string, (x: unknown) => boolean> = { true: (x) => x === true, told: (x) => typeof x === 'string' || typeof x === 'number', text: (x) => typeof x === 'string', number: (x) => typeof x === 'number', list: Array.isArray, names: (x) => Array.isArray(x) && x.every(named), name: named, soon: soonIs };
const known = new Set(asked);
/** A place's line, when it is of this format and all of it is there: as many answers as it says it has, each of them once, for a window that the page has. It is ours, and
    still it can come cut off, from another version, or with a hole. Then there is none, and the page is drawn from the tables, which is plainer, and there. */
export function homeIn(file: HomeFile | undefined, id: string): Home | undefined {
  const h = file?.v === FORMAT ? file.places?.[id] : undefined, by = file?.by;
  if (!h || !Array.isArray(by) || !Object.entries(LINE).every(([k, is]) => { const x = h[k as keyof typeof h]; return x === undefined ? is.endsWith('?') : IS[is.replace('?', '')]!(x); })) return undefined;
  if (h.picks?.some((p) => !p || ![p.gap, p.href, p.question, p.answer].every((s) => typeof s === 'string') || (!p.gap && typeof p.record !== 'string') || (p.until !== undefined && !/^\d{4}-\d\d-\d\d$/.test(p.until)) || !p.href.startsWith(`/${id}/`))) return undefined;
  if (h.a.length !== h.n || new Set(h.a.map((l) => l?.[0])).size !== h.n) return undefined;
  const text = (t: Told) => (typeof t === 'number' ? by[t] : t), a: Lit[] = [];
  for (const line of h.a) {
    if (!Array.isArray(line)) return undefined;
    const [ask, say, when, who, state = '', each = '', under = '', until = ''] = line, whole = [ask, text(say), text(when), text(who), state, each, text(under), until];
    if (!known.has(ask) || whole.some((x) => typeof x !== 'string')) return undefined;
    a.push(whole as Lit);
  }
  /* Two answers need something that isn't in them: the receipt its amounts, for your own bill, and a seat in Congress the last day of its term. Puerto Rico's
     member stays for four years, so nothing ends there. */
  if (a.some(([ask, , , , , , , until]) => (ask === 'receipt' && !h.money) || (ask === 'congress' && !until && !id.startsWith('pr/')))) return undefined;
  const none = text(h.none);
  return typeof none === 'string' ? { ...h, a, none: none.split(' ').filter(Boolean) } : undefined;
}

/** The answers whose number can stand under a building. */
export const signs = new Set([...TOWN, OFFICE].flatMap((b) => b.sign.map(([id]) => id)));

/** What nobody has brought yet. `id` is its page, such as /wa/mercer-island/ask/council, which says who has it. */
export interface Gap { id: string; /** The button and the words after “Add”. Counts have neither. */ pick?: string; add?: string; /** What it is called in its building, in a word or three: "Not here yet: test results, graduation". */ name: string; /** What to type into a search on its own website. */ find: string; room: Room; record: RecordId; q: (what: string) => string; /** What a line of a state's own file says that says it, too: "Total school spending" stands in the same building. */ said?: RegExp; /** The questions behind it, when they aren't called like it. It is missing only where /ask has no answer to any of them. */ asks?: string[]; /** What fills it besides an answer. "held": its record is the thing itself, so nothing is missing where we have any of it, such as a budget. "brought": a document of that kind that people brought. Without either, a document of its record says something else: a list of services doesn't say how fast the police come. */ by?: 'held' | 'brought'; /** A count that nobody can send us for so small a place. Its county can have one. */ counted?: true; kinds?: Kind[] }
const LOCAL: Kind[] = ['city', 'town'], RUN: Kind[] = ['city', 'town', 'county'];
/** What people ask for first comes first, here and on the page. `record` is where records/<record>.json says that such a thing goes. An agent that
    reads the definition would otherwise make another folder, and the button would stay. */
export const GAPS: Gap[] = [
  /* Dayton has a commission, and others a board. Without its names here, nobody says what it is called. */
  { id: 'council', pick: 'People in office', add: 'the people in office', name: 'the people in office', find: 'elected officials', room: 'hall', record: 'officials', q: (w) => (w === 'school district' ? 'Who is on the school board?' : w === 'tribe' ? 'Who is on the tribal council?' : `Who runs the ${w}?`), by: 'held' },
  { id: 'tests', pick: 'Test results', add: 'test results', name: 'test results', find: 'state test results', room: 'schools', record: 'results', q: () => 'How do students do on tests?', asks: ['math', 'reading'], by: 'brought' },
  { id: 'spending', pick: 'Spending', add: 'spending', name: 'spending', find: 'annual financial report', room: 'hall', record: 'spending', q: (w) => `What did the ${w} spend its money on?`, asks: ['spending', 'biggest'], by: 'brought', said: /^(?!Budgeted|Approved|Planned).*\bspen(?:t|ding)\b/i },
  { id: 'budget', pick: 'Budget', add: 'the budget', name: 'the budget', find: 'adopted budget', room: 'hall', record: 'budget', q: (w) => `What does the ${w} plan to spend this year?`, by: 'held' },
  { id: 'minutes', pick: 'Meetings', add: 'meetings', name: 'meetings', find: 'council meeting calendar', room: 'hall', record: 'meetings', q: () => 'When is the next meeting, and when can I speak?', by: 'held' },
  { id: 'decisions', pick: 'Council votes', add: 'council votes', name: 'votes', find: 'council votes minutes', room: 'hall', record: 'laws', q: (w) => (w === 'school district' ? 'How did each member of the board vote?' : 'What was decided, and who voted for it?'), by: 'held' },
  { id: 'debt', pick: 'Audit', add: 'the audit', name: 'debt', find: 'audit financial statements', room: 'hall', record: 'audits', q: (w) => `What does the ${w} owe?`, by: 'brought', said: /^Bonds still to be repaid/ },
  { id: 'results', pick: 'Election results', add: 'election results', name: 'election results', find: 'election results', room: 'hall', record: 'elections', q: () => 'Who ran for office here, and who won?', by: 'held' },
  { id: 'crime', pick: 'Crime', add: 'crime statistics', name: 'crime', find: 'crime statistics', room: 'police', record: 'results', q: () => 'How much crime is there?', asks: ['crime', 'property-crime'], by: 'brought', said: /\bcrimes reported\b/i, kinds: RUN },
  { id: 'graduation', pick: 'Graduation', add: 'graduation rates', name: 'graduation', find: 'graduation rate', room: 'schools', record: 'results', q: () => 'How many finish high school?', by: 'brought', said: /\bgraduat/i },
  { id: 'rent', name: 'rent', find: 'rent', room: 'people', record: 'services', q: () => 'What does it cost to rent?', by: 'brought', counted: true, kinds: LOCAL },
  { id: 'water', name: 'drinking water rules', find: 'drinking water report', room: 'water', record: 'results', q: () => 'Has the drinking water broken health rules?', by: 'brought', counted: true, kinds: LOCAL },
  { id: 'police-conduct', pick: 'Police response times', add: 'police response times', name: 'how fast they come', find: 'police response times', room: 'police', record: 'results', q: () => 'How fast do the police come?', kinds: RUN },
  { id: 'crimes-solved', pick: 'Solved crimes', add: 'solved crimes', name: 'solved crimes', find: 'police annual report crimes solved', room: 'police', record: 'results', q: () => 'How many violent crimes are solved?', kinds: RUN },
  { id: 'teacher-pay', pick: 'Teacher pay', add: 'teacher pay', name: 'teacher pay', find: 'teacher salary schedule', room: 'schools', record: 'spending', q: () => 'What do teachers earn?' },
  { id: 'school-closings', pick: 'School closings', add: 'school closings', name: 'closings', find: 'school board votes', room: 'schools', record: 'laws', q: () => 'Will a school close?' },
  { id: 'utility-bill', pick: 'Water and trash rates', add: 'water and trash rates', name: 'what water and trash cost', find: 'water sewer trash rates', room: 'water', record: 'taxes', q: () => 'What do we pay for water, sewer and trash?', kinds: LOCAL },
  { id: 'permits', pick: 'Building permits', add: 'building permits', name: 'building permits', find: 'building permits', room: 'hall', record: 'services', q: () => 'What is being built here?', kinds: RUN },
];
/** The questions behind a name. Each is an address, such as /oh/dayton/ask/teacher-pay. */
export const questions = (g: Gap): string[] => g.asks ?? [g.id];
/** A district or a town can share a name even within one state. The registry distinguishes them by county in the
    address. A school system that belongs to a city or county can also go by a different name from its keeper. */
export function gapLine(g: Gap, place: string, id = '', kind = ''): string {
  const address = kind === 'town' || (kind !== 'county' && /-county(?:-\d+)?$/.test(id)) ||
    (g.room === 'schools' && id && !id.includes('/schools/')) || (kind === 'city' && id.endsWith('-village'));
  const where = address ? `${place} (${id})` : place;
  return g.add ? `Help build civic.sh. Add ${g.add} for ${where}. Start here: https://civic.sh/start` : promptFor(place);
}
export interface Picked { gap: string; record: RecordId; total?: true; until?: string; publisher?: string; href: string; question: string; answer: string }
/** Only for a loaded source. Remember even an incomplete pick so the ordinary card line can't take its button away. */
export function picked(record: RecordId, source: string, meta: { gap?: string; adapter?: string; publisher?: string; retrieved?: string; headline?: { asks?: string; answers?: string } }, shown?: 'entry' | 'total'): Picked[] {
  const g = GAPS.find((g) => g.id === meta.gap && g.record === record);
  const question = meta.headline?.asks?.trim() ?? '', answer = meta.headline?.answers?.trim() ?? '';
  if (!g && (meta.gap || meta.adapter || shown !== 'entry' || !question || !answer)) return [];
  const until = headlineDay(record, question, answer, meta.retrieved);
  return [{ gap: g?.id ?? '', record, ...(record === 'budget' && shown === 'total' && { total: true }), publisher: meta.publisher, href: `/${source}`, question, answer, until }];
}
export function picksOf(own: Home, schools: Home | undefined, today: string) {
  const shared = schools?.picks?.filter((p) => GAPS.some((g) => g.room === 'schools' && g.id === p.gap));
  return [...(own.picks ?? []), ...(shared ?? [])].filter((p) => !p.until || p.until >= today);
}
export const hasLine = (p: Picked) => !!(p.question && p.answer && p.href);
export const FORMAT = hash(JSON.stringify([LIT, LINE, asked, GAPS.map(questions)])).toString(16);
const here = (g: Gap, kind: Kind) => !!ROOMS[kind]?.some((b) => b.id === g.room) && (!g.kinds || g.kinds.includes(kind));
/** All that /ask has to be asked for a place of this kind, before its page may call anything missing. A place whose schools have a line of their own leaves theirs to it. */
export const behind = (kind: Kind, answered: Set<string>): string[] => { const teaches = kind === 'school' || SCHOOLS.asks.some((x) => answered.has(x.id)); return [...new Set(GAPS.filter((g) => here(g, kind) && (g.room !== 'schools' || teaches)).flatMap(questions))]; };
/** A district of colleges or for a trade has no state tests, and one for young children nobody who finishes high school. */
const taughtThere = (g: Gap, does = '') => !(g.id === 'tests' && /Post-Secondary|Vocational/.test(does)) && !(g.id === 'graduation' && /Post-Secondary|Vocational|Elementary Only/.test(does));

/** A line that isn't one of the answers: a document of its own that people `brought`, or what only its state's file or its county's receipt says. Each
    is a lit window, too. */
export type Paper = Row & { record: RecordId; brought?: true };
export interface Standing { b: Building; papers: Paper[]; lit: Lit[]; dark: Gap[]; /** How many windows are lit. */ on: number; /** The districts that share the town, when no single one runs its schools. */ teach?: Teaches[] }
/** A school district and what the page says about it: how many students it has, and what is spent on each. */
export interface Teaches { of: Named; lit: Lit[] }
/** So many of them stand with their numbers, and the others with their names. */
export const TEACH = 3;
/** The building of a line that isn't one of the answers, by its record, and where that says too little, by its words. */
function roomOf(kind: Kind, { record: r, question: q }: Paper): Room {
  if (r === 'taxes') return 'taxes';
  if (kind === 'school') return r === 'results' || r === 'services' ? 'schools' : 'hall';
  if (r !== 'results' && r !== 'services') return 'hall';
  return /crime|offens|police|officer|ticket|sheriff/i.test(q) ? 'police' : /without a home|homeless/i.test(q) ? 'people' : /student|school|graduat|English/i.test(q) ? 'schools' : /water/i.test(q) ? 'water' : 'hall';
}
/** Somebody else who keeps a place's records. `all` is for one who runs the place. */
export interface Keeper { by: Named; records: RecordId[]; all: boolean }
const keepersOf = ({ squares }: Pick<Card, 'squares'>, run: Named[] = []): Keeper[] => { const all = Object.keys(squares) as RecordId[]; return run.map((by) => { const records = all.filter((r) => squares[r]!.elsewhere === by.id); return { by, records, all: records.length === all.length }; }).filter((k) => k.records.length); };
/** Everything a page needs about a place, from its own line and those of its schools and its county. */
export interface Town { /** The ones that are far from those of places like it. */ far: Set<string>; /** Every answer by its subject, also the rates that only a bar needs. */ lit: Map<string, Lit>; rooms: Standing[]; count: number; gaps: Gap[]; /** Who keeps records of its, and which ones. */ keepers: Keeper[]; /** Whose answer it is, by its subject. */ whose: (id: string) => 'c' | 's' | undefined }
const MONTHS = 'January February March April May June July August September October November December'.split(' '), DAY = new RegExp(`(${MONTHS.join('|')}) (\\d{1,2}), (20\\d\\d)`, 'g');
/** Only a day the question is about expires. A vote's date in its answer stays true.
    Council calendars omit the year, so use the occurrence nearest the day the calendar was read. */
const ON = new RegExp(`\\b(${MONTHS.join('|')}) (\\d{1,2})\\b(?:, (\\d{4}))?`);
function headlineDay(record: RecordId, question: string, answer: string, retrieved?: string) {
  const match = ON.exec(question) ?? (record === 'meetings' && ON.exec(answer));
  if (!match) return;
  const [, month, day, year] = match, suffix = `-${String(MONTHS.indexOf(month!) + 1).padStart(2, '0')}-${day!.padStart(2, '0')}`;
  if (year) return year + suffix;
  if (!retrieved) return;
  const y = Number(retrieved.slice(0, 4)), distance = (d: string) => Math.abs(Date.parse(d) - Date.parse(retrieved));
  return [y, y - 1, y + 1].map((n) => n + suffix).sort((a, b) => distance(a) - distance(b))[0];
}
/** The day that a sentence waits for: "It goes to 10.41% on January 1, 2027." From then on it isn't true as it stands, so the page leaves it out. */
export const turns = (say: string): string => [...say.matchAll(DAY)].map(([, m, d, y]) => `${y}-${String(MONTHS.indexOf(m!) + 1).padStart(2, '0')}-${d!.padStart(2, '0')}`).toSorted()[0] ?? '';
/** An answer whose day is over, on a page that nobody has built again. A rule or a rate has a new one from that day on, and its answer at its own address knows it.
    Who sits in Congress changes at noon in Washington, so that line turns by itself (gate.ts). */
const turned = (l: Lit): Lit | undefined => (/^(?:home-tax-|sales-tax$)/.test(l[0]) ? [l[0], `This changed on ${day(nextDay(l[7]))}. The answer says what holds now.`, '', '', '', '', '', ''] : undefined);
export function compose(card: Pick<Card, 'kind' | 'squares'>, own: Home, schools: Home | undefined, county: Home | undefined, today: string, papers: Paper[] = [], /** What a sentence on the page answers, although no answer does: "debt". */ told: string[] = [], teach?: Teaches[]): Town {
  const far = new Set<string>(), lit = new Map<string, Lit>(), theirs = new Map<string, 'c' | 's'>(), at = (h: Home | undefined, id: string) => { const l = h?.a.find((x) => x[0] === id); return l && l[7] && l[0] !== 'congress' && l[7] < today ? turned(l) : l; };
  const find = (x: Ask, id: string) => { const mine = at(own, id), l = mine ?? (x.from && at(x.from === 's' ? schools : county, id)); if (l) { lit.set(id, l); if (!mine) theirs.set(id, x.from!); if ((mine ? own : x.from === 's' ? schools : county)?.far?.includes(id)) far.add(id); } return l; };
  const active = picksOf(own, schools, today), picks = active.filter((p) => p.gap);
  // A budget fills its gap like any other pick, but its total still opens the record.
  const replace = picks.filter((p) => !p.total || !papers.some((x) => x.href === p.href && x.record === p.record));
  if (replace.length) papers = papers.filter((p) => !replace.some((x) => x.href === p.href));
  const built = new Set((ROOMS[card.kind] ?? []).map((b) => b.id)), all = (ROOMS[card.kind] ?? []).map((b): Standing => ({ b, papers: papers.filter((p) => { const to = roomOf(card.kind, p); return (built.has(to) ? to : 'hall') === b.id; }), on: 0, lit: b.asks.flatMap((x) => { if (x.rate) find(x, x.rate); const l = find(x, x.id); return l ? [l] : []; }), dark: [] }));
  for (const p of replace.filter(hasLine)) {
    const g = GAPS.find((g) => g.id === p.gap);
    if (g) all.find((r) => r.b.id === g.room)?.papers.push({ ...p, id: g.id, record: g.record, when: '', brought: true });
  }
  const teaches = !!schools || card.kind === 'school' || (all.find((r) => r.b.id === 'schools')?.lit.length ?? 0) > 0;
  /* What somebody else keeps isn't missing here, and nobody is asked for it. */
  const gaps = GAPS.filter((g) => {
    const taught = g.room === 'schools', square = card.squares[g.record], { none } = (taught && schools) || own;
    if (!here(g, card.kind) || (taught && !schools && teach?.length) || (taught && !(teaches && taughtThere(g, (card.kind === 'school' ? own : schools)?.does)))) return false;
    const matching = picks.filter((p) => p.gap === g.id);
    if (matching.some(hasLine) || (!(taught && schools) && square?.elsewhere)) return false;
    // A vote on closing a school isn't the council's roll calls, even though both live under laws.
    const other = square?.sources?.some((id) => picks.some((p) => p.href === `/${id}`));
    if (!matching.length && !(taught && schools) && ((g.by === 'held' && square?.own === 'loaded' && !other) || papers.some((p) => (g.by && p.brought && p.record === g.record && g.record !== 'results') || g.said?.test(p.question) || (p.question.length < 12 && g.said?.test(p.answer))))) return false;
    return questions(g).every((id) => none.includes(id)) && !questions(g).some((id) => told.includes(id));
  });
  // Without a gap, replace only an existing entry in its own room. Leave the buttons alone.
  for (const p of active) {
    if (p.gap || !hasLine(p)) continue;
    for (const room of all) {
      const i = room.papers.findIndex((x) => x.href === p.href && x.record === p.record);
      if (i >= 0) room.papers[i] = { ...p, id: p.record, when: '', brought: true };
    }
  }
  for (const g of gaps) all.find((r) => r.b.id === g.room)!.dark.push(g);
  if (teach?.length) all.find((r) => r.b.id === 'schools')!.teach = teach;
  for (const r of all) r.on = r.lit.length + r.papers.length + (r.teach?.flatMap((d) => d.lit).length ?? 0);
  /* A building with nothing in it, not even something to ask for, isn't there. */
  const rooms = all.filter((r) => r.on + r.dark.length);
  return { far, lit, rooms, count: rooms.reduce((n, r) => n + r.on, 0), gaps, keepers: keepersOf(card, own.run), whose: (id) => theirs.get(id) };
}

/** The numbers of all places of a state, for the explorer. Without it a page has none. */
export const numbersFile = (id: string): string => `/homes/explore/${id.split('/')[0]}.json`;

/** The lines that a page needs: the place's own, and those of its schools and its county, where it names them. `load` gives a file of /homes, or nothing. When one of
    them isn't there, there is no such page, and the caller draws the plain one from the tables. A page that is a dozen answers short doesn't say so. */
/** What is different at a place, in the same groups as its answers, and the files with the lights that prove it. */
export const scenesFile = (id: string): string => homeFile(id).replace('/homes/', '/homes/scenes/');
export interface Lights { scenes?: Scene[]; more?: Record<string, MoreFile | undefined> }
async function lightsFor(id: string, load: <T = HomeFile>(path: string) => Promise<T | undefined>): Promise<Lights> {
  const file = await load<ScenesFile>(scenesFile(id)).catch(() => undefined), scenes = file?.v === SCENES ? scenesIn(file, id) : undefined, need = [...new Set((scenes ?? []).map((s) => s.set[0]))].filter((f) => !f.startsWith('explore/'));
  return { scenes, more: Object.fromEntries(await Promise.all(need.map(async (f) => [f, await load<MoreFile>(`/homes/${f}.json`).catch(() => undefined)] as const))) };
}
export async function linesOf(id: string, load: <T = HomeFile>(path: string) => Promise<T | undefined>): Promise<({ own: Home; schools?: Home; county?: Home; numbers?: ExploreFile; teach?: Teaches[] } & Lights) | undefined> {
  const line = async (of?: string) => (of ? homeIn(await load(homeFile(of)).catch(() => undefined), of) : undefined), [own, numbers, lights] = await Promise.all([line(id), load<ExploreFile>(numbersFile(id)).catch(() => undefined), lightsFor(id, load)]);
  if (!own) return undefined;
  const [schools, county] = await Promise.all([line(own.s), line(own.c)]);
  if ((own.s && !schools) || (own.c && !county)) return undefined;
  /* Where several districts teach and none of them for the whole town, each says for itself. */
  const share = own.s ? [] : own.names.filter((n) => n.id.includes('/schools/')), theirs = share.length > 1 ? await Promise.all(share.slice(0, TEACH).map(async (of) => ({ of, home: await line(of.id) }))) : [];
  if (theirs.some((d) => !d.home)) return undefined;
  const teach = theirs.map(({ of, home }): Teaches => ({ of, lit: home!.a.filter((l) => /^(?:students|per-student)$/.test(l[0]) && !home!.far?.includes(l[0])) })).filter((d) => d.lit.length);
  return { own, schools, county, numbers, ...(teach.length && { teach }), ...lights };
}
