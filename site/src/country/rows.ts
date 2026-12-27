/* The questions people ask about a place, each with its answer in a line or two. The first three stand on its page, and
   the rest behind "All of Toledo's numbers". Each opens the page of its own answer, /oh/toledo/ask/crime. The sentences
   come from engine/facts.py. No Node, no Astro and no database here, because the Worker runs this too. */
import { civicFirst } from './civic.ts';
import { numbers, told } from './numbers.ts';
import { order, record } from './records.ts';
import { turns } from './home.ts';
import { LEAD } from './lead.ts';
import { NEXT, NOBODY, seated, termDay } from './seats.ts';
import { linkTo } from './send.ts';
import type { Fact, Kind, View } from './types.ts';
import { inWords, list, sentences, upper } from './words.ts';

export interface Row { id: string; question: string; /** The number is between ** marks. */ answer: string; /** "2025", small, after the answer. */ when: string; href: string; /** Two official numbers for it contradict each other. */ doubt?: true; /** The last day on which it holds. */ until?: string; /** What stands there from this day on, for a page that was finished before it. No number is marked in it. */ then?: { from: string; says: string } }

const year = (through: string) => through.slice(0, 4);
const whole = (say: string) => { const m = /For all of (.+?) it was (\$?[\d,.]*\d%?)/.exec(say); return m ? ` For all of ${m[1]} it was ${m[2]}.` : ''; };
/** Everybody a place has in the House. "The 9th (Marcy Kaptur)" names one, "with 69.6% of its land" doesn't. */
function speaks(say: string): string | undefined {
  if (/we don't have its members yet/.test(say)) return NOBODY;
  const mute = /\d{4}, (.+?) speaks for .+? in the U\.S\. House, and can't vote/.exec(say)?.[1], all = /\d{4}, (.+?) represents all of/.exec(say)?.[1], senate = / senators are (.+)\.$/.exec(sentences(say).find((s) => / senators are /.test(s)) ?? '')?.[1], seats = /has (\d+) seats in the U\.S\. House/.exec(say)?.[1], house = say.split(/ That term| Those terms|'s senators|’s senators/)[0];
  const names = all ? [all] : [...house.matchAll(/ the (?:\d+\w\w|at-large)[^(]*\(([^()]+)\)/g)].map((m) => m[1]).filter((n) => !/empty/.test(n));
  if (mute) return `**${mute}**, in the U.S. House, without a vote on bills.`;
  if (seats) return `**${senate}** in the Senate, and ${seats} members in the House.`;
  if (!names.length && /\(empty seat\)/.test(say)) return '**Nobody** right now. Its seat in the U.S. House is empty.';
  return names.length ? `**${list(names)}**, in the U.S. House.` : undefined;
}

/** The government of a state, apart from the people who live in it. */
const itself = (n: string) => (n.startsWith('the ') ? n : `the state of ${n}`);

type Make = (f: Fact, name: string, kind: Kind) => [question: string, answer: string | undefined];
/** What numbers.ts doesn't tell, because none of it opens a page. */
const MAKE: Record<string, Make> = {
  crime: ({ say }, n) => {
    const now = /(?:reported|heard about) ([\d,]+|no) violent crimes?/.exec(say)?.[1], at = / in (\d{4})\./.exec(say)?.[1], before = /In (\d{4}) there (?:was|were) ([\d,]+|no) violent/.exec(say) ?? /as many violent crimes in (\d{4}): ([\d,]+)/.exec(say) ?? /from (\d{4}), when there were ([\d,]+)/.exec(say), shape = /violent crimes was the (lowest|highest) in (\w+ years)/.exec(say), turns = /violent crimes goes up and down/.test(say), guess = /estimates/.test(say);
    return [`How much violent crime is there in ${n}?`, now && at && `${now === 'no' ? '**None** reported' : guess ? `The FBI estimates **${now}** crimes` : `**${now}** ${now === '1' ? 'crime' : 'crimes'} reported`} in ${at}.${shape ? ` The ${shape[1]} in ${shape[2]}.` : turns ? ' It goes up and down.' : before ? ` In ${before[1]} there ${before[2] === '1' ? 'was 1' : `were ${before[2] === 'no' ? 'none' : before[2]}`}.` : ''}${/Cities with their own police/.test(say) ? ' Cities with their own police aren’t in it.' : ''}`];
  },
  water: ({ say }, n) => {
    const broke = / (\d+|no) health violations?/.exec(say)?.[1], late = / (\d+) (?:violations? for )?missed or late tests?/.exec(say)?.[1] ?? / (\d+) violations? for missed or late tests?/.exec(say)?.[1];
    return [`Has the drinking water in ${n} broken health rules?`, broke === 'no' ? `**No**, none in five years.${late ? ` But ${late} ${late === '1' ? 'test wasn’t' : 'tests weren’t'} done or reported as required.` : ''} ${LEAD}` : broke && `**${broke === '1' ? 'Once' : broke === '2' ? 'Twice' : `${upper(inWords(Number(broke)))} times`}** in five years${/still (?:open|lists as open)/.test(say) ? (broke === '1' ? ', and it isn’t settled yet' : ', and not all of them are settled') : ''}. ${LEAD}`];
  },
  /* Only the EPA's map gives this place a system. */
  'water-system': ({ say }, n) => {
    const [, many, called] = /water system(s?) called (.+?)\. (?:The EPA lists|Nothing else|Its map)/.exec(say.replace(` for ${n}.`, '.')) ?? [];
    return [`Which water system serves ${n}?`, called && `The record doesn’t say for sure. The EPA’s ${/files point/.test(say) ? 'files point to' : 'map has'} ${many ? called : `**${called}**`}.`];
  },
  'water-systems': ({ say }, n) => {
    const all = / has ([\d,]+) water systems?/.exec(say)?.[1], broke = /\. (None of them|It has not|All of them|It|[\d,]+ of them) broken? a health rule/.exec(say)?.[1];
    return [`Have the water systems of ${n} broken health rules?`, all && broke && (all === '1' ? `**${broke === 'It' ? 'Yes' : 'No'}**. It has one, and it ${broke === 'It' ? 'did' : 'didn’t'} in five years. ${LEAD}` : /^None/.test(broke) ? `**No**, none of ${all} in five years. ${LEAD}` : `**${/^\d/.test(broke) ? broke.replace(' of them', '') : all}** of ${all} did in five years. ${LEAD}`)];
  },
  legislature: ({ say }, n) => { const all = [...say.matchAll(/In the ([^,]+), (.+?) represents? /g)].map((m) => `**${m[2]}** in the ${m[1]}`); return [`Who speaks for ${n} in the legislature?`, all.length && all.join(', and ').length < 150 ? `${all.join(', and ')}.` : undefined]; },
  congress: ({ say }, n) => [`Who speaks for ${n} in Congress?`, speaks(say)],
  income: ({ say, short }, n) => [`What is the typical household income in ${n}?`, `**${short}** a year, for the middle household.${whole(say)}`],
  rent: ({ short }, n) => [`What does it cost to rent in ${n}?`, `**${short}** a month, with utilities.`],
  unemployment: ({ say, short }, n) => [`How many people in ${n} are out of work?`, `**${short}** of people who have a job or are looking for one.${whole(say)}`],
  graduation: ({ say, short }, n) => [`How many finish high school in ${n}?`, `**${short}** in four years, in the class of ${/class of (\d{4})/.exec(say)?.[1]}.`],
  reading: ({ say, short }, n) => [`How well do children in ${n} read?`, `Fourth graders scored **${short}** out of 500 in ${/in (\d{4})\./.exec(say)?.[1]}.${/ The national average was \d+\./.exec(say)?.[0] ?? ''}`],
  biggest: ({ say }, n, kind) => { const m = /(\d+%), went to (.+?): (\$[\d,.]+(?: (?:million|billion))?)/.exec(say); return [`What does ${kind === 'state' ? itself(n) : n} spend the most on?`, m ? `${upper(m[2])}. **${m[3]}**, or ${m[1].replace('%', '')} cents of every dollar.` : undefined]; },
  staff: ({ short }, n) => [`How many people work for ${n}?`, `**${short.replace(/ people$/, '')}** full time.`],
  'property-tax': ({ say, short }, n) => [`How much property tax does ${n} collect?`, `**${/(?:collected|billed) (\$[\d,.]+(?: (?:thousand|million|billion))?)/.exec(say)?.[1] ?? short}** in a year.`],
  'per-student': ({ say, short }, n) => [`What do schools in ${n} spend on each student?`, `**${/spent (\$[\d,]+) on each/.exec(say)?.[1] ?? short}** a year, without buildings and debt.`],
  spending: ({ say, short }, n) => [`What does ${itself(n)} spend?`, `**${/spent (\$[\d,.]+(?: (?:million|billion))?)/.exec(say)?.[1] ?? short}** in a year.`],
  debt: ({ say, short }, n) => [`What does ${itself(n)} owe?`, `**${/owed (\$[\d,.]+(?: (?:million|billion))?)/.exec(say)?.[1] ?? short}**.`],
  people: ({ say, short }, n) => { const m = /That is ([\d,]+) (more|fewer) than in (\d{4})/.exec(say); return [`How many people live in ${n}?`, `**${short.replace(/ people$/, '')}**${m ? `, ${m[1]} ${m[2]} than in ${m[3]}` : ''}.`]; },
  'tax-bill': ({ short }, n) => [`What is a typical property tax bill in ${n}?`, `**${short.replace(/ a year$/, '')}** a year.`],
  voted: ({ say, short }, n) => { const m = /That is (\d+%) of the adult citizens/.exec(say); return [`How many people in ${n} vote?`, `**${m?.[1] ?? short}**${m ? ' of adult citizens' : ' people'} in November 2024.`]; },
};
/** The ones people ask first: money, taxes, crime, schools, water, who decides. What is background comes after everything else (civic.ts). */
const FIRST: Partial<Record<Kind, string[]>> = {
  city: ['spending', 'biggest', 'tax-bill', 'crime', 'police', 'water', 'voted', 'debt', 'property-tax', 'staff', 'people', 'income', 'rent', 'unemployment'],
  county: ['spending', 'biggest', 'tax-bill', 'police', 'crime', 'voted', 'debt', 'property-tax', 'staff', 'people', 'income', 'rent', 'unemployment'],
  school: ['per-student', 'students', 'teachers', 'debt', 'staff'], district: ['spending', 'debt', 'property-tax', 'staff'],
  state: ['spending', 'tax-bill', 'crime', 'per-student', 'graduation', 'biggest', 'voted', 'debt', 'people', 'income', 'unemployment'],
};
/** What has an answer page of its own, by the names in mcp/src/asks.ts. Anything else leads to the official page. npm run check:asks opens them. */
const ANSWERED = new Set(['crime', 'water', 'water-system', 'water-systems', 'congress', 'income', 'rent', 'unemployment', 'graduation', 'reading', 'police', 'spending', 'biggest', 'tax-bill', 'property-tax', 'per-student', 'students', 'teachers', 'people', 'debt', 'staff', 'voted']);
/** The row says how many students there are for each teacher, and the answer called "teachers" says how many teachers. */
const CALLED: Record<string, string> = { teachers: 'class-size', 'water-system': 'water', 'water-systems': 'water' };
/** The Census Bureau counts these every few years. One from before its last full count is too old to say what is spent now. */
const DATES = new Set(['police', 'spending', 'biggest', 'property-tax']), LAST = '2020';
/** The file for a newer year holds only part of the money, so an older year stands here, and the row says why. The words are from engine/facts.py. */
const older = (f: Fact) => (f.id === 'spending' ? /^The Census Bureau's file for \d{4} .*?\.(?= (?:In|About) )/.exec(f.say)?.[0].replaceAll("'", '’') : undefined);
/** Who sits in a state's legislature holds until the day their term ends. On that day it can be somebody else. For Congress seats.ts has the new words. */
export const dayBefore = (day: string) => new Date(Date.parse(day) - 864e5).toISOString().slice(0, 10);
const ends = (f: Fact) => (f.id === 'legislature' && /^\d{4}-\d\d-\d\d$/.test(f.through) ? { until: dayBefore(f.through) } : {});
/** Without a year in the answer itself. */
const undated = (when: string) => upper(when.replace(/^the (?=year|end)/, ''));

/** Everything that can be answered about a place, the ones people ask first in front. `but` opens the page already. */
export function rows(v: Pick<View, 'card' | 'facts' | 'does'>, but?: string): Row[] {
  const { card, facts, does } = v, nums = numbers(card, facts, does), first = FIRST[card.kind === 'town' ? 'city' : card.kind] ?? [], at = (id: string) => (first.indexOf(id) + 1 || 90) + ((facts.find((f) => f.id === id)?.through ?? '') < '2020' ? 50 : 0);
  const all = facts.flatMap((f): Row[] => {
    if (f.id === 'opening' || f.id === 'receipt' || f.id === 'who-spends' || f.id === 'tax-up' || f.id === 'governments' || f.id === but || (DATES.has(f.id) && f.through < LAST && !older(f))) return [];
    const n = nums.find((x) => x.id === f.id), href = ANSWERED.has(f.id) ? linkTo(card.id, CALLED[f.id] ?? f.id) : /^https:/.test(f.url) ? f.url : `/${f.source}`;
    const why = older(f);
    if (n && why) return [{ id: f.id, question: n.question, answer: `**${/spent (\$[\d,.]*\d(?: (?:million|billion))?)/.exec(f.say)?.[1] ?? f.short}** in ${n.when}. ${why.replace(/, so this is an older year/, '')}`, when: '', href }];
    if (n && f.id !== 'water') return [{ id: f.id, question: n.question, answer: told(n).replace('** or ', '**, or '), when: undated(n.when), href }];
    /* Two numbers that don't fit together: the row says so before the number. */
    if (f.apart) {
      const [question, why] = f.id === 'debt' ? [`What does ${card.kind === 'state' ? itself(card.name) : card.name} owe?`, 'The interest it paid doesn’t fit the count of its debt, which says']
        : [f.id === 'police' ? `What does ${card.name} spend on ${card.kind === 'county' ? 'its sheriff and police' : 'police'}?` : f.id === 'property-tax' ? `How much property tax does ${card.name} collect?` : `What does ${card.name} spend in a year?`, 'Two counts don’t fit together, and one says'];
      return [{ id: f.id, question, answer: `We can’t say. ${why} **${f.short}**.`, when: year(f.through), href, doubt: true }];
    }
    /* Another count says something else, so ours isn't on the page. The answer at its own address says that, or has the state's number. */
    if (f.trust === 'contradicted') return [];
    /* Nobody has confirmed it, so it says how often that count is off, and it is no first answer. */
    if (f.trust) return [{ id: f.id, question: f.id === 'police' ? `What does ${card.name} spend on ${card.kind === 'county' ? 'its sheriff and police' : 'police'}?` : f.id === 'biggest' ? `What does ${card.name} spend the most on?` : `What does ${card.name} spend in a year?`, answer: f.short ? f.say.replace(new RegExp(f.short.replace('$', '\\$').replace(/^about /, '(?:about )?'), 'i'), '**$&**') : f.say, when: '', href, doubt: true }];
    /* numbers.ts leaves out what is too small to mean anything. */
    if (f.id === 'police') return [];
    const [question, answer] = MAKE[f.id]?.(f, card.id === 'dc' ? `the ${card.name}` : card.name, card.kind) ?? [f.question, undefined];
    /* A sentence nobody planned for is told as it is. */
    return [{ id: f.id, ...ends(f), question, answer: answer ?? (f.short ? sentences(f.say)[0].replace(f.short, `**${f.short}**`) : sentences(f.say)[0]), when: f.id === 'congress' || f.id === 'legislature' || /in (?:\w+ )?\d{4}/.test(answer ?? f.say) || /class of/.test(answer ?? '') ? '' : /^(?:income|rent|tax-bill)$/.test(f.id) ? '2020 to 2024' : /^water/.test(f.id) ? 'To September 2026' : year(f.through), href, ...(/^We can’t say/.test(f.say) && { doubt: true as const }), ...(f.id === 'congress' && termDay() < NEXT.from && seated(f, card.state || card.id, NEXT.from) !== f && { then: { from: NEXT.from, says: NOBODY } }) }];
  }).sort((a, b) => at(a.id) - at(b.id));
  return civicFirst(all, (r) => r.id);
}
/** What people see before they open the rest. A number that another one contradicts is no first answer, and a broken rule for healthy water is always there. */
export function firstOf(all: Row[], many: number): Row[] {
  const known = all.filter((r) => !r.doubt), sure = known.length ? known : all.filter((r) => !r.answer.startsWith('We can’t say')), broke = sure.find((r) => r.id === 'water' && !r.answer.startsWith('**No**')), first = sure.slice(0, many);
  return broke && !first.includes(broke) ? [...first.slice(0, many - 1), broke] : first;
}
/** The documents a place has here, each as what its number is, and the way to it. */
export const documents = ({ held }: Pick<View, 'held'>): Row[] => order.flatMap((r): Row[] => {
  const h = held[r];
  return h ? [{ id: r, question: h.question === 'What is here:' ? record(r).name : h.question.replace(/:$/, ''), answer: h.answer, when: '', href: h.href, ...(r === 'meetings' && turns(h.answer) ? { until: turns(h.answer) } : {}) }] : [];
});
