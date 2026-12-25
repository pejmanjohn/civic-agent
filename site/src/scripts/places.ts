/* Any government in the country, asked of the server: /find?q=boise. */
import type { Item } from './find.ts';

const KIND: Record<string, string> = { state: 'State', county: 'County', city: 'City or town', town: 'Town or township', school: 'School district', district: 'Special district', tribe: 'Tribe' };
export const words = (id: string) => id.split('-').map((w) => (w === 'of' || w === 'and' ? w : w[0].toUpperCase() + w.slice(1))).join(' ');

/** What the server said about the last ZIP code: why it has no area, for one that only serves post office boxes. */
let zip = '';
/** Beside the towns of one ZIP code. */
let several = false;
export const hint = (typed: string) => (several && /^\s*\d{5}/.test(typed) ? 'A ZIP code follows mail routes, not town lines. Pick the one you live in.' : '');
export const none = (typed: string) => (/^\s*\d{5}/.test(typed) ? zip : /^\s*\d+\s*$/.test(typed) ? 'Type all five digits of the ZIP code.' : 'No match. Try fewer letters, or add the state.');

/* "Spokane police" is Spokane, and then police. Each word leads to one of the twelve records on the place's page. */
const ABOUT: [RegExp, string, string][] = [
  [/police|sheriff|cops?/, 'spending', 'Police'], [/crime|safety/, 'results', 'Crime'], [/graduation|test scores/, 'results', 'Results'], [/budget/, 'budget', 'Budget'], [/spending|salar(?:y|ies)|pay|costs?/, 'spending', 'Spending'],
  [/(?:property )?tax(?:es)?|debt|fees/, 'taxes', 'Taxes and debt'], [/council|mayor|commissioners?|school board|officials/, 'officials', 'People in office'], [/meetings?|agendas?/, 'meetings', 'Meetings'], [/votes?|laws?|ordinances?|minutes/, 'laws', 'Votes and laws'],
  [/elections?|ballot|turnout/, 'elections', 'Elections'], [/contracts?|payments|vendors/, 'payments', 'Who gets paid'], [/audits?/, 'audits', 'Audits'], [/lawsuits?|jail|courts?/, 'lawsuits', 'Courts and claims'], [/roads|streets|parks|buses|permits/, 'services', 'Services'],
];
const topic = (typed: string) => { for (const [words, id, says] of ABOUT) { const m = new RegExp(`^(.+?)[\\s,]+(?:${words.source})$`, 'i').exec(typed.trim()); if (m) return { rest: m[1], id, says }; } return undefined; };

interface Found { id: string; name: string; kind: string; county?: string }
/** `alone` when nearly all of a ZIP code's area is in one town. */
interface Reply { places: Found[]; zip?: { zip: string; alone: boolean; say: string } }
async function reply(typed: string): Promise<Reply> {
  const got = await fetch(`/find?q=${encodeURIComponent(typed)}`);
  if (!got.ok) throw new Error(String(got.status));
  return (await got.json()) as Reply;
}
const ask = async (typed: string) => (await reply(typed)).places;
/** The Census Bureau's word at the end of thirteen names in Massachusetts, which people there don't use. */
const called = (name: string) => name.replace(/(?<!^(?:Charles|New|Boys|Old)) Town$/, '');
function row({ id, name, kind, county }: Found, about?: { id: string; says: string }): Item {
  const st = id.split('/')[0].toUpperCase(), [near, ...more] = (county ?? '').split('|').filter(Boolean).map((c) => words(c.split('/')[1]));
  const where = kind === 'county' || !near ? KIND[kind] ?? '' : `${near}${more.length ? ` and ${more.length} more` : ''}`;
  /* Washington's cities tell the whole story of these two further down. */
  const at = about && (id.startsWith('wa/') && kind === 'city' ? { Police: 'police', 'Taxes and debt': 'property-tax' }[about.says] : undefined) || about?.id;
  return { label: kind === 'state' || kind === 'tribe' ? name : `${called(name)}, ${st}`, href: `/${id}${at ? `#${at}` : ''}`, sub: about ? about.says : where };
}
export async function places(typed: string): Promise<Item[]> {
  /* A ZIP code follows mail routes and not town lines, so each town it touches is offered, the likeliest first. */
  if (/^\s*\d+/.test(typed)) {
    if (!/^\s*\d{5}(?:-\d{4})?\s*$/.test(typed)) return [];
    const got = await reply(typed);
    zip = got.zip?.say ?? '';
    several = got.places.length > 1;
    return got.places.map((f) => ({ ...row(f), sub: got.zip?.alone ? `All of ${got.zip.zip}` : f.kind === 'county' ? `Outside a city or town` : `Part of ${got.zip?.zip}` }));
  }
  let about = topic(typed), found = await ask(about?.rest ?? typed);
  if (about && !found.length) { about = undefined; found = await ask(typed); }
  const first = found[0];
  /* Somebody who types a city may want its schools, which are a place of their own. */
  const schools = !about && first && /^(city|town)$/.test(first.kind) && !/school|isd/i.test(typed) ? (await ask(`${first.name} schools, ${first.id.slice(0, 2).toUpperCase()}`).catch(() => [])).filter((s) => s.kind === 'school' && s.id.startsWith(first.id.slice(0, 3))).slice(0, 2) : [];
  return [...found.slice(0, 1), ...schools, ...found.slice(1).filter((f) => !schools.some((s) => s.id === f.id))].map((f) => row(f, about));
}
