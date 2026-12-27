/* What the answers about the whole country say about one state. The sentences are the ones printed on those pages, so a
   state's page, its picture and the answers can't differ. */
import { has, load } from '../data.ts';
import type { PlaceBlock } from '../lib/place.ts';
import type { Pictured } from './sharepic.ts';
import type { Fact } from './types.ts';
import { stateSays } from './unsettled.ts';

export interface Line { slug: string; question: string; say: string }
/** The ones a neighbor would want first, and what is background last (civic.ts). */
const ORDER = ['who-gets-my-property-tax', 'what-cities-spend-most-on', 'is-crime-going-up', 'are-students-doing-better', 'who-pays-for-schools', 'fewer-students', 'is-my-water-safe', 'what-my-city-owes', 'special-districts-where-i-live', 'is-my-town-shrinking'];
const ASK: Record<string, string> = {
  'who-gets-my-property-tax': 'Where does property tax go?',
  'are-students-doing-better': 'Are kids doing better in school?', 'is-crime-going-up': 'Is crime going up?', 'is-my-town-shrinking': 'Are its towns growing or shrinking?', 'who-pays-for-schools': 'Who pays for the schools?', 'fewer-students': 'Are its school districts losing students?',
  'what-cities-spend-most-on': 'What do its cities spend the most on?', 'is-my-water-safe': 'What does the record say about the water?', 'what-my-city-owes': 'How much do its cities owe?', 'special-districts-where-i-live': 'How many special districts does it have?',
};
export function stateLines(id: string): Line[] {
  return ORDER.flatMap((slug) => {
    if (!has(`answers/us/${slug}.json`)) return [];
    const say = Object.values(load<{ places?: Record<string, PlaceBlock> }>(`answers/us/${slug}.json`).places ?? {}).flatMap((b) => b.states?.[id]?.say ?? [])[0];
    return say ? [{ slug, question: ASK[slug], say: stateSays(`us/${slug}`, say) }] : [];
  });
}

/** Reading scores, and what schools spent in those years, when both are there. The scores come first: whoever opens with the money is heard as somebody who wants less of it. */
export function schools(id: string, name: string): { question: string; answer: string; rest: string; picture: Pictured } | undefined {
  const line = stateLines(id).find((l) => l.slug === 'are-students-doing-better'), say = line?.say.replaceAll('**', '') ?? '', m = /reading scores in .+? (fell|rose) (\d+) points?/.exec(say), money = /spending on each student (rose|fell) (\d+%) after inflation, to (\$[\d,]+)/.exec(say), all = /Across the country they fell (\d+)\..+Across the country it rose (\d+%)\./.exec(say);
  if (!m || !money) return undefined;
  const way = m[1] === 'fell' ? 'lower' : 'higher';
  return {
    question: `Are kids doing better in school in ${name}?`,
    answer: `Fourth-grade reading ${m[1]} **${m[2]} points** from 2015 to 2024.`,
    rest: `${all ? `Across the country it fell ${all[1]}. ` : ''}In ten years, spending on each student ${money[1]} ${money[2]} after inflation, to ${money[3]}.${all ? ` Across the country it rose ${all[2]}.` : ''}`,
    picture: { name, state: '', big: `${m[2]} points ${way}`, tells: 'in fourth-grade reading than in 2015', more: `${all ? `Across the country it fell ${all[1]}. ` : ''}Spending on each student ${money[1]} ${money[2]} after inflation, to ${money[3]}.`, source: '2015 to 2024. National Center for Education Statistics.' },
  };
}
/** What the link to a state looks like in a message. */
export function statePictured(id: string, name: string, facts: Fact[]): Pictured {
  const known = schools(id, name)?.picture, bill = facts.find((f) => f.id === 'tax-bill'), people = facts.find((f) => f.id === 'people'), m = people && /That is ([\d,]+) (more|fewer) than in 2020/.exec(people.say);
  if (!known && bill) return { name, state: '', big: bill.short, tells: 'a typical property tax bill, for a year', source: `2020 to 2024. ${bill.by}.` };
  return known ?? (people ? { name, state: '', big: people.short, tells: m ? `people live there, ${m[1]} ${m[2]} than in 2020` : 'people live there', source: `${people.label.replace(/^people, /, '')}. ${people.by}.` } : { name, state: '', question: 'What would you ask about it?' });
}
