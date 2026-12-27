/* What people can ask about nearly every town, offered while they type. Two letters are enough, and nothing is sent for it.
   The words are the ones 280 readers used for their own questions. `npm run check:holds` opens every subject for towns of
   every size and stops when one of them is a promise we don't keep. No Node, no page and no database here. */
import type { Item } from '../scripts/find.ts';

/** `asks` has {} where the place goes. `words` are what somebody types for it, and need not be in the question. */
interface Hold { id: string; about: string; asks: string; words: string; /** As somebody would say it about their own town, for the first screen. */ here?: string }
/** Two that fit somebody's words equally well come in this order, so what is background comes after what is civic (civic.ts). Congress stands
    last, because a house is a home to most people who type it. */
export const HOLDS: Hold[] = [
  { id: 'property-tax-why', about: 'Property tax', asks: 'Why is property tax going up{}?', words: 'property taxes levy levies house raised increase assessment' },
  { id: 'tax-bill', about: 'Property tax', asks: 'What does a typical homeowner pay in property tax{}?', words: 'property taxes house', here: 'What do people here pay in property tax?' },
  { id: 'biggest', about: 'Spending', asks: 'What gets the most money{}?', words: 'money taxes spend spending budget most biggest' },
  { id: 'spending-over-time', about: 'Spending', asks: 'Is more or less being spent than before{}?', words: 'spend spending budget money cuts total' },
  { id: 'crime', about: 'Crime', asks: 'Is violent crime going up or down{}?', words: 'crime crimes criminals violent violence safe safer safety dangerous murders shootings guns robbery assault', here: 'Is crime going up or down here?' },
  { id: 'property-crime', about: 'Theft', asks: 'Is property crime going up or down{}?', words: 'crime theft thefts stolen stealing burglary break ins cars broken' },
  { id: 'police', about: 'Police', asks: 'How much is spent on police{}?', words: 'police cops sheriff officers budget spending' },
  { id: 'students-over-time', about: 'Schools', asks: 'Are the schools{} gaining or losing students?', words: 'schools students kids enrollment losing closing close shrinking', here: 'Are our schools losing students?' },
  { id: 'per-student', about: 'Schools', asks: 'How much do the schools{} spend on each student?', words: 'schools students kids funding' },
  { id: 'class-size', about: 'Schools', asks: 'How many students are there for each teacher{}?', words: 'schools class classes size teachers students kids' },
  { id: 'school-money', about: 'Schools', asks: 'Who pays for the schools{}?', words: 'schools funding levy' },
  { id: 'water', about: 'Water', asks: 'Has the drinking water{} broken health rules?', words: 'water drinking tap safe lead boil notice clean' },
  { id: 'water-spending', about: 'Water', asks: 'How much is spent on water and sewers{}?', words: 'water sewers utility pipes' },
  { id: 'roads', about: 'Roads', asks: 'How much is spent on roads{}?', words: 'roads streets potholes paving plow plowed plowing snow sidewalks bridges fix' },
  { id: 'fire', about: 'Fire', asks: 'How much is spent on fire protection{}?', words: 'fire firefighters station department' },
  { id: 'parks', about: 'Parks', asks: 'How much is spent on parks and recreation{}?', words: 'parks recreation' },
  { id: 'pay', about: 'City workers', asks: 'What do public workers earn{}?', words: 'city workers employees salaries pay staff wages' },
  { id: 'voted', about: 'Voting', asks: 'How many people vote{}?', words: 'vote votes voted voting voters turnout elections election' },
  { id: 'people-over-time', about: 'People', asks: 'Are more or fewer people living{}?', words: 'population people growing shrinking moving leaving town size' },
  { id: 'rent', about: 'Rent', asks: 'What does it cost to rent{}?', words: 'rents rental renting apartment apartments landlord tenant housing' },
  { id: 'home-value', about: 'Homes', asks: 'What is a home worth{}?', words: 'home homes house houses housing prices value worth' },
  { id: 'income', about: 'Income', asks: 'What is the typical household income{}?', words: 'income earn salary wages money pay median' },
  { id: 'unemployment', about: 'Work', asks: 'How many people are out of work{}?', words: 'jobs job unemployment unemployed work hiring layoffs economy' },
  { id: 'weekly-pay', about: 'Work', asks: 'What does a job pay{}?', words: 'jobs wages pay salary work' },
  { id: 'poverty', about: 'Poverty', asks: 'How many people live in poverty{}?', words: 'poverty poor hungry' },
  { id: 'health-insurance', about: 'Health', asks: 'How many people have no health insurance{}?', words: 'health uninsured medicaid' },
  { id: 'congress', about: 'Congress', asks: 'Who represents people{} in Congress?', words: 'congress congressman representative representatives senators who represents house' },
];
/** The three on the first screen. Only what we answer today for nearly every town: a question we can't answer never stands
    there. "Why is my property tax going up?" is what most people
    tap, and it comes first as soon as its answer is good. The list below has it. */
export const FIRST = ['tax-bill', 'crime', 'students-over-time'].map((id) => HOLDS.find((h) => h.id === id)!);
/** Said when nothing we hold fits what somebody typed. */
export const KNOWS = 'No match. We know about spending, taxes, crime, schools, water, votes, homes and jobs.';

const SMALL = new Set('a an and are be can do does did for from get gets go has have how i if in is it its me my now of on or our so still than that the they this to too us was we were what when where which who why will with you your yall much many more less there about again always really even just city town county state high higher low bill bills cost costs so damn dang day each per year last next'.split(' '));
const clean = (s: string) => s.toLowerCase().replace(/[’']/g, '').split(/[^a-z]+/).filter(Boolean);
const sets = HOLDS.map((h) => ({ h, words: clean(`${h.words}`) }));
/** The question somebody typed or picked word for word, with or without its place. */
export function exactly(typed: string, place = '', name = ''): string | undefined {
  const said = clean(typed).join(' '), h = HOLDS.find((x) => [x.asks.replace('{}', ''), x.asks.replace('{}', name && ` in ${name}`), x.here ?? ''].some((q) => q && clean(q).join(' ') === said));
  return h && place ? `/${place}/ask/${h.id}` : undefined;
}
/** The questions that fit, best first. The last word may be half typed. With a place, they are about it. The list is the same for every town and nobody has asked what this one
    has, so its heading promises no answer: for a word like "parks", 4 in 10 towns have none. */
export function holds(typed: string, name = '', place = '', most = 3): Item[] {
  const all = clean(typed), said = all.filter((w, i) => !SMALL.has(w) && (w.length > 2 || i === all.length - 1) && w.length > 1), last = all.at(-1);
  if (!said.length) return [];
  /* The first thing somebody names is what they ask about, and what comes after it only narrows it. */
  const fits = sets.map(({ h, words }, order) => {
    const hits = said.map((w) => words.some((x) => x === w || x === `${w}s` || w === `${x}s` || (w === last ? w.length > 1 && x.startsWith(w) : x.length > 4 && w.length > 4 && (x.startsWith(w) || w.startsWith(x)))));
    return { h, first: hits.indexOf(true), many: hits.filter(Boolean).length, order };
  }).filter((f) => f.first >= 0).sort((a, b) => b.many - a.many || a.first - b.first || a.order - b.order);
  return fits.slice(0, most).map(({ h }, i) => ({ head: i ? undefined : `Ask about ${(place && name) || 'your town'}`, label: h.asks.replace('{}', name && ` in ${name}`), sub: '', ...(place ? { href: `/${place}/ask/${h.id}` } : { subject: h.id, about: h.about }) }));
}
