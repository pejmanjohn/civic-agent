/* The numbers a resident would tell a neighbor, from the national sentences engine/facts.py makes: what a place spends
   on police, where most of its money goes, a typical tax bill, each beside places like it. The first one opens the page
   and stands on its share picture. No Node, no Astro and no database here, because the Worker runs this too. */
import type { Card, Fact, Kind } from './types.ts';
import { esc, inWords, month, noun, sentences, upper } from './words.ts';

export interface Num {
  id: string;
  /** "Police", over the number on a card. */
  label: string;
  /** "What does Clermont spend on police?", when it opens the page. */
  question: string;
  /** "$109" */
  big: string;
  /** "for each resident", after the number. */
  unit: string;
  /** The answer in a sentence, when it isn't the number and its unit. The number is between ** marks. */
  answer?: string;
  /** "spent on police for each resident", under the number on a picture. */
  tells: string;
  /** What it is held against: the middle of places like it, or the whole state. */
  other?: { name: string; says: string; means: string };
  /** "2021", or "the year ending June 2022". */
  when: string;
  /** What a reader has to know to take it right. */
  note: string;
  by: string; url: string; through: string;
}

const value = (s: string) => Number(/[\d,.]*\d/.exec(s)?.[0].replaceAll(',', '') ?? NaN) * (/billion/.test(s) ? 1e9 : /million/.test(s) ? 1e6 : 1);
/** How far a number is from what it is held against. 0 is the same. */
const gap = ({ big, other }: Num) => (other ? Math.log(value(big) / value(other.says)) : 0);
/** Older ones are true, and nobody would tell a neighbor. */
const FRESH = '2020';
/** Under this many people, one car or one road makes a number for each resident large, and a few people more are no growth. */
const SMALL = 1000;
const PEERS = /The middle among (.+?) was (\$[\d,.]*\d(?: (?:million|billion))?)/, WHOLE = /For all of (.+?) it was (\$?[\d,.]*\d%?)/;
const one = (many: string) => many.replace(/\bcities\b/, 'city').replace(/\b(town|township|district|village)s\b/, '$1').replace(/\bcounties\b/, 'county');
const peers = (f: Fact): Num['other'] => { const m = PEERS.exec(f.say); return m && !/far from places like it/.test(f.say) ? { name: m[1].replace(' of similar size', ' its size'), says: m[2], means: `That is the middle ${one(m[1])}.` } : undefined; };
const whole = (f: Fact): Num['other'] => { const m = WHOLE.exec(f.say); return m ? { name: `All of ${m[1]}`, says: m[2], means: '' } : undefined; };
/** The count of every town's money comes once in five years, so its numbers are old and still the newest. */
export const five = (kind: string) => `The Census Bureau counts every ${/county|district/.test(kind) ? kind : 'town'}’s money once in five years, and this is its newest count.`;
/** "2021", or "the year ending June 2022", from the day the books closed. */
const books = (f: Fact) => (/^\d{4}-12-31$/.test(f.through) ? f.through.slice(0, 4) : `the year ending ${month(f.through)}`);

/** Where the city and the county are one, the sheriff is in its own number. The same rule as MERGED in engine/facts.py. */
const MERGED = /Consolidated|Unified|Metro|Urban County|City and|City-Parish|^County$/;
type Make = (f: Fact, name: string, card: Card, does: string) => Omit<Partial<Num>, 'id'> | undefined;
const MAKE: Record<string, Make> = {
  police: (f, n, c, does) => { const each = /for each resident/.test(f.label), who = c.kind === 'county' ? 'the sheriff and police' : 'police', left = c.kind === 'county' || MERGED.test(does) ? '' : ' Patrols by a sheriff or the state aren’t in it.'; return value(f.short) >= 25 ? { label: c.kind === 'county' ? 'Sheriff and police' : 'Police', question: `What does ${n} spend on ${who.replace('the', 'its')}?`, unit: each ? 'for each resident' : '', tells: `spent on ${who}${each ? ' for each resident' : ''}`, other: peers(f), when: books(f), note: `It is only what ${n} itself paid.${left}` } : undefined; },
  spending: (f, n) => { const each = /for each resident/.test(f.label), big = /(?:spent|government spent) (\$[\d,.]*\d(?: (?:million|billion))?)/.exec(f.say)?.[1]; return { label: 'Everything it spends', question: `What does ${n} spend in a year?`, unit: each ? 'for each resident' : '', tells: each ? 'spent for each resident' : 'spent in a year', other: peers(f), when: books(f), note: [each && big && `That is ${big} in all.`, /That includes .+?\./.exec(f.say)?.[0], /That is for all of .+?\./.exec(f.say)?.[0], each && 'Places do different jobs, so high or low isn’t good or bad by itself.'].filter(Boolean).join(' ') }; },
  biggest: (f, n, c) => { const m = /, (\d+)%, went to (.+?): (\$[\d,.]*\d(?: (?:million|billion))?)/.exec(f.say); if (m) m[2] = m[2].replace('running the government', `running the ${noun(c, '')}`); return m ? { label: upper(m[2]), question: `What does ${n} spend the most on?`, big: m[3], unit: `${m[1]} cents of every dollar it spent`, answer: `${upper(m[2])}. **${m[3]}**, or ${m[1]} cents of every dollar.`, tells: `went to ${m[2]}, ${m[1]} cents of every dollar`, when: books(f), note: '' } : undefined; },
  'tax-bill': (f, n) => ({ label: 'A typical property tax bill', question: `What is a typical property tax bill in ${n}?`, unit: 'a year', tells: 'a typical property tax bill, for a year', other: whole(f), when: '2020 to 2024', note: 'The middle homeowner’s whole bill, for schools, the county and everybody else, as owners told a survey.' }),
  'per-student': (f, n) => ({ label: 'Spent on each student', question: `What does ${n} spend on each student?`, unit: '', tells: 'spent on each student', other: peers(f), when: '2023-24', note: 'Buildings and debt aren’t counted.' }),
  students: (f, n) => { const m = /That is (.+?) (more|fewer) than in (\d{4})/.exec(f.say), fall = /fall \d{4}/.exec(f.label)?.[0] ?? ''; return m ? { label: 'Students', question: m[2] === 'more' ? `Is ${n} growing?` : `Is ${n} losing students?`, big: `${m[1]} ${m[2]}`, unit: `students than in ${m[3]}`, tells: `students than in ${m[3]}`, when: fall, note: `It has ${f.short} students.` } : { label: 'Students', question: `How many students does ${n} have?`, unit: 'students', tells: 'students', when: fall, note: '' }; },
  teachers: (f) => ({ label: 'Students for each teacher', question: 'How many students for each teacher?', unit: '', tells: 'students for each full-time teacher', when: /fall \d{4}/.exec(f.label)?.[0] ?? '', note: 'Classes can be larger or smaller.' }),
  water: (f, n) => {
    const count = value(f.short), open = /still (?:open|lists as open)/.test(f.say);
    if (!/^\d/.test(f.short) || !(count > 0) || !/^health violation/.test(f.label)) return undefined;
    const wrong = /What was wrong: (.+?)\.(?=\s|$)/.exec(f.say)?.[1];
    return { label: 'Drinking water', question: `Is anything wrong with the water in ${n}?`, big: `${count} broken ${count === 1 ? 'rule' : 'rules'}`, unit: `for healthy water in five years${open ? `, and ${count === 1 ? 'it is' : 'one is'} still open` : ''}`, answer: `The EPA lists **${inWords(count)} broken health ${count === 1 ? 'rule' : 'rules'}** at its water system in five years, and it still calls ${count === 1 ? 'it' : 'one'} open.`, tells: `for healthy drinking water in five years${open ? `. The EPA still calls ${count === 1 ? 'it' : 'one'} open` : ''}`, when: 'five years to September 2026', note: wrong ? `What was wrong: ${wrong}.` : '' };
  },
  people: (f, n) => { const m = value(f.short) >= SMALL ? /That is ([\d,]+ (?:more|fewer) than in \d{4})/.exec(f.say)?.[1] : ''; return { label: 'People', question: `How many people live in ${n}?`, unit: m ? `people, ${m}` : f.short === '1' ? 'person' : 'people', tells: `${f.short === '1' ? 'person lives' : 'people live'} there${m ? `, ${m}` : ''}`, when: 'July 2025', note: '' }; },
  debt: (f, n) => { const m = /or (\$[\d,.]*\d) for each/.exec(f.say); return { label: 'What it owes', question: `What does ${n} owe?`, unit: m ? `or ${m[1]} for each resident` : '', tells: m ? `owed, or ${m[1]} for each resident` : 'owed', when: `the end of ${month(f.through)}`, note: [...sentences(f.say).slice(1), 'Pensions are left out.'].join(' ') }; },
  staff: (f, n) => ({ label: 'People who work for it', question: `How many people work for ${n}?`, unit: 'full time', tells: `${f.short === '1' ? 'person works' : 'people work'} for it full time`, when: /\w+ \d{4}$/.exec(f.label)?.[0] ?? '', note: '' }),
  voted: (f, n) => { const share = /of adult citizens/.test(f.label); return { label: 'Voters', question: `How many people in ${n} vote?`, unit: share ? 'of adult citizens' : 'people voted', tells: share ? 'of adult citizens voted' : 'people voted', other: whole(f), when: 'November 2024', note: '' }; },
};
/** What a neighbor would want to hear first, by the kind of place. */
const ORDER: Partial<Record<Kind, string[]>> = {
  city: ['police', 'biggest', 'tax-bill', 'spending', 'water', 'people', 'debt', 'staff'], town: ['biggest', 'police', 'tax-bill', 'spending', 'water', 'people', 'debt', 'staff'],
  county: ['police', 'biggest', 'tax-bill', 'voted', 'spending', 'people', 'debt'], school: ['students', 'per-student', 'teachers', 'debt', 'staff'], district: ['spending', 'debt', 'staff'], tribe: [],
};

/** Every number that can be told, the ones a neighbor would want first. Old ones come last. */
export function numbers(card: Card, facts: Fact[], does = ''): Num[] {
  const share = facts.find((x) => x.id === 'biggest'), includes = /That includes .*?\b(electricity or gas)\b.*?, which/.exec(facts.find((x) => x.id === 'spending')?.say ?? '')?.[1];
  const all = (ORDER[card.kind] ?? []).flatMap((id) => {
    const f = facts.find((x) => x.id === id), made = f && MAKE[id](f, card.name, card, does);
    return f && made ? [{ id, label: '', question: '', big: f.short, unit: '', tells: '', when: '', note: '', by: f.by, url: f.url, through: f.through, ...made } satisfies Num] : [];
  });
  /* The survey puts villages and towns with cities, and townships with towns. Here each is called what it is. */
  const own = noun(card), what = noun(card, does), many = card.kind === 'city' && what !== 'city' ? 'places' : card.kind === 'town' && what === 'township' ? 'townships' : '';
  if (many) for (const n of all) if (n.other) n.other = { ...n.other, name: n.other.name.replace(own === 'city' ? 'cities' : /towns(?: and townships)?/, many), means: n.other.means.replace(new RegExp(` ${own}\\b`), ` ${many.replace(/s$/, '')}`) };
  if (['city', 'town', 'county'].includes(card.kind) && (card.population ?? 0) < SMALL) for (const n of all) if (n.id === 'police' || n.id === 'spending') n.other = undefined;
  /* What most of the money went to says why a place spends more, and a power company says why so much goes to power. */
  const most = share && MAKE.biggest(share, card.name, card, does);
  for (const n of all) {
    if (n.id === 'spending' && most?.label) n.note = `${most.label} took the most: ${most.big}${/^That is .+? in all\./.test(n.note) ? n.note.replace(/^That is (.+?) in all\./, (_, all: string) => ` of ${all}.`) : `. ${n.note}`}`.trim();
    if (n.id === 'biggest' && includes && /electric|power/i.test(n.label + includes)) n.note = `It has its own service for ${includes}.`;
  }
  return [...all.filter((n) => n.through >= FRESH), ...all.filter((n) => n.through < FRESH)];
}

/** The one that opens the page: the furthest from places like it, or where most of the money goes. */
export function best(all: Num[]): Num | undefined {
  const now = all.filter((n) => n.through >= FRESH), by = (id: string) => now.find((n) => n.id === id), far = (id: string, least: number) => { const n = by(id); return n?.other && Math.abs(gap(n)) >= least ? n : undefined; };
  const water = by('water'), most = by('biggest'), grew = by('students');
  const twice = far('spending', 0.45);
  return (water && /still open/.test(water.unit) && !/^What was wrong: a list of lead pipes[^;]*$/.test(water.note) ? water : undefined) ?? (grew && value(grew.big) >= 8 && /%/.test(grew.big) ? grew : undefined) ?? far('police', 0.2) ?? twice ?? (most && Number(/^\d+/.exec(most.unit)?.[0]) >= 40 ? most : undefined) ?? far('tax-bill', 0.15) ?? far('per-student', 0.12) ?? far('spending', 0.2) ?? most ?? by('tax-bill') ?? now.find((n) => n.id !== 'staff' || value(n.big) >= 5);
}
/** "$109 for each resident. Places like it spend $51." The number is between ** marks. */
export function told(n: Num): string {
  const against = !n.other ? '' : / its size$/.test(n.other.name) ? ` ${n.other.name.replace(/^U\.S\. (.)/, (_, c: string) => c.toUpperCase())} spend ${n.other.says}.` : ` For ${n.other.name.replace(/^All/, 'all')} it is ${n.other.says}.`;
  return n.answer ?? `**${upper(n.big)}**${n.unit && ` ${n.unit}`}.${against}`;
}
/** "in 2021", "at the end of June 2024", or ", fall 2025", to go on after a number. */
export const since = (when: string) => (/^\d{4}$|^the year/.test(when) ? ` in ${when}` : /^the end/.test(when) ? ` at ${when}` : when && `, ${when}`);
const inYear = (when: string) => (/^\d{4} to \d{4}$/.test(when) ? `, owners told a survey from ${when}` : /^(?:\d{4}-\d\d|fall \d{4}|[A-Z][a-z]+ \d{4})$/.test(when) ? ` in ${when}` : since(when));
/** The same with its year, for a link that somebody sees without the page. */
export function dated(n: Num): string {
  if (n.id === 'water') return told(n).replaceAll('**', '');
  if (n.id === 'students' && n.note) return `${told(n)} ${n.note.replace(/^It has (.+)\.$/, `It had $1${inYear(n.when)}.`)}`.replaceAll('**', '');
  return told({ ...n, unit: `${n.unit}${inYear(n.when)}`, answer: n.answer?.replace(/\.$/, `${inYear(n.when)}.`) }).replaceAll('**', '').replace(/ {2,}/g, ' ').replaceAll(' ,', ',');
}

/** A number with its bars: this place, and what it is held against. */
export function shown(n: Num, name: string): string {
  const [a, b] = [value(n.big), n.other ? value(n.other.says) : 0], most = Math.max(a, b), bar = (who: string, says: string, v: number, own: boolean) => `<li${own ? ' class="here"' : ''}><span class="who">${esc(who)}</span><i style="width:${((v / most) * 100).toFixed(1)}%"></i><b>${esc(says)}</b></li>`;
  return `<div class="num"><h3>${esc(n.label)}</h3><p class="big-n"><b>${esc(upper(n.big))}</b>${n.unit && ` ${esc(n.unit)}`}</p>${n.other ? `<ul class="against">${bar(name, n.big, a, true)}${bar(n.other.name, n.other.says, b, false)}</ul>` : ''}<p class="note">${esc(upper(n.when))}.${n.note && ` ${esc(n.note)}`}</p></div>`;
}

