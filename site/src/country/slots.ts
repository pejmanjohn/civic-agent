/* The parts of a place's page, as finished HTML. The template in src/pages/_place.astro has one element for
   each, marked data-place="…". An empty part means the element goes away. No Node, no Astro and no database
   here, because the Worker runs this too. */
import { order, thing } from './records.ts';
import { against, alike, answered, best, dated, numbers, type Num } from './numbers.ts';
import { documents, firstOf, rows, type Row } from './rows.ts';
import { isSheet, officialPage } from './official.ts';
import { MINE, ofThe, passed, slip, slipOf, spendsOf, spent, whose as says, worked, type Slip } from './receipt.ts';
import { background, civicFirst } from './civic.ts';
import { linkTo, sendThis } from './send.ts';
import type { Pictured } from './sharepic.ts';
import { thisWeek, weekHtml, type Facts } from './council-words.ts';
import { missing } from './twelve.ts';
import type { Card, Fact, Kind, Named, News, Other, View } from './types.ts';
import { called, COUNTRY, esc, full, inWords, its, lead, list, marked, month, noun, num, search, sentences, upper, whole } from './words.ts';
import type { Near, Peers } from './view.ts';

export const REPO = 'https://github.com/pejmanjohn/civic-agent';
/** The page in the order it is read. First what everybody sees: the receipt of the place's property tax, or whose page it
    is, a question, its answer, what to hold it against and where it comes from. And a button to send it. Then this week, what people ask, who decides, and what is missing. */
export type Slots = Record<'title' | 'description' | 'ground' | 'trail' | 'name' | 'notice' | 'headline' | 'receipt' | 'against' | 'from' | 'send' | 'chart' | 'week' | 'asks' | 'here' | 'missing', string> & { /** The page of a town, whole, from town.ts. Then nothing else of this is on it, and `plain` is empty. */ town?: string; plain?: string };

const link = (id: string, name: string) => `<a href="/${esc(id)}">${esc(name)}</a>`;
const web = (url: string) => (/^https?:\/\//.test(url) ? esc(url) : '#');

/* ---------- where am I ---------- */

/** Up by the names. The page says its own name itself, so the trail of a place stops above it. An answer about Ocala ends in Ocala,
    so Ocala's page ends in Florida. With the county there, people wondered which place they were on. */
export function trail(card: Pick<Card, 'id' | 'kind' | 'state' | 'name'>, stateName: string): string {
  const up = [card.id === 'us' ? '' : `<li>${COUNTRY}</li>`, card.kind === 'state' || card.kind === 'tribe' || card.kind === 'country' ? '' : `<li>${link(card.state, stateName)}</li>`];
  return `<ol>${up.join('')}</ol>`;
}

/* ---------- who else decides ---------- */

const GROUPS: [name: string, fits: (p: Other) => boolean][] = [
  ['Cities and towns', (p) => p.kind === 'city' || p.kind === 'town'],
  ['Schools', (p) => p.kind === 'school'],
  ['Fire and ambulance', (p) => /fire|emergency/i.test(p.function)],
  ['Water and sewer', (p) => /water supply|sewer|gas supply/i.test(p.function)],
  ['Roads, buses, ports and airports', (p) => /highway|transit|transport|port|airport|parking/i.test(p.function)],
  ['Homes', (p) => /housing|mortgage/i.test(p.function)],
  ['Health and hospitals', (p) => /health|hospital|welfare/i.test(p.function)],
  ['Parks and libraries', (p) => /park|librar|recreation/i.test(p.function)],
  ['Land, farms and floods', (p) => /soil|conservation|drainage|irrigation|flood|reclamation|natural resource|mosquito|pest|diking/i.test(p.function)],
  ['Everything else', () => true],
];
/** Everybody in a county, by what they do. */
function bodies(all: Other[]): string {
  const left = new Set(all), groups = GROUPS.map(([name, fits]) => { const mine = [...left].filter(fits); mine.forEach((p) => left.delete(p)); return { name, mine }; }).filter((g) => g.mine.length);
  return `<div class="bodies">${groups.map((g) => `<section><h3>${esc(g.name)}</h3><ul>${g.mine.map((p) => `<li>${link(p.id, p.name)}</li>`).join('')}</ul></section>`).join('')}</div>`;
}
const plain = (name = '') => name.toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
/** The website of the place itself. A record about it can come from somebody else: its audit from the state's auditor, its elections from the county. */
export function publisherSite(card: Pick<Card, 'id' | 'name' | 'website' | 'website_unsure' | 'sources'>) {
  const own = card.sources?.find((s) => s.id.startsWith(card.id + '/') && plain(s.publisher).includes(plain(card.name)) && /^https:\/\/(?:[a-z0-9-]+\.)+gov(?:\/|$)/i.test(s.url ?? ''));
  return own?.url || (card.website_unsure ? '' : card.website);
}

/** The way to a place's own website, or to a search for it. The gate makes a search out of it where the website isn't known to be theirs (gate.ts). */
export function ownSite(card: Card, stateName: string): string {
  const site = publisherSite(card), address = site && site !== card.website ? new URL(site).origin + '/' : card.website;
  const sought = esc(search(`${full(card, stateName)} official website`)), theirs = `${esc(its(card.name))} ${card.website_unsure ? '' : 'own '}website`;
  return address ? ` <a data-website="known" data-search="${sought}" href="${web(address)}" rel="nofollow">${theirs}</a>` : card.population || card.kind === 'school' ? ` <a data-website href="${sought}" rel="nofollow">Search the web for ${esc(its(card.name))} own website</a>` : '';
}
const SOME = 4;
/** Who else decides things here: a sentence or two, with the way to each. On a county's page the map names its towns, and the closed list has everybody in it. */
export function here(v: View): string {
  const { card, others, counties, schools, taught } = v, site = ownSite(card, v.stateName);
  if (card.kind === 'tribe') return site && `<h2>Who decides here</h2><p>${site}</p>`;
  if (card.kind === 'county') {
    return `<h2>What is in ${esc(card.name)}</h2>${site && `<p>${site.trim()}</p>`}<div class="state-map" data-state="${card.state}" data-name="${esc(v.stateName)}" data-county="${esc(card.id.slice(card.id.indexOf('/') + 1))}"><div class="stage" style="aspect-ratio:1.16"></div></div>${others.length ? `<details class="fold"><summary>${others.length === 1 ? 'The one town, school or district in it' : `All ${num(others.length)} towns, schools and districts`}</summary>${bodies(others)}</details>` : ''}`;
  }
  const [home] = counties, first = !home ? '' : counties.length > 1 ? `${esc(card.name)} is in ${inWords(counties.length)} counties: ${listed(counties.slice(0, SOME))}${counties.length > SOME ? ' and more' : ''}.` : `${esc(card.name)} is in ${link(home.id, home.name)}.`;
  const teach = schools.length ? ` ${first ? 'Its' : esc(its(card.name))} schools are ${listed(schools)}.` : taught ? ` ${upper(inWords(taught))} school districts teach here.` : '', town = card.kind === 'city' || card.kind === 'town';
  const more = others.length && home ? ` ${upper(inWords(others.length))} other towns, schools and districts are in ${counties.length > 1 ? esc(home.name) : 'the county'}.`.replace(/^ One other towns, schools and districts are/, ' One other town, school or district is') : '';
  const all = `${first}${teach}${more}${twin(v)}`.trim();
  return all || site ? `<h2>Who decides here</h2><p>${all}</p><p class="ways">${town ? `<a href="/who/${esc(card.id)}">Who decides things in ${esc(card.name)}?</a>` : ''}${site}</p>` : '';
}
const listed = (all: Named[]) => { const each = all.map((p) => link(p.id, p.name)); return each.length < 3 ? each.join(' and ') : `${each.slice(0, -1).join(', ')} and ${each.at(-1)}`; };

/* How a page without records opens. Where something stands out that people wouldn't guess, with that sentence, from
   engine/opening.py. Everywhere else with the number that is furthest from places like it. With no number at all, with
   the question its own records would answer. How many people came or left opens a page only where nothing civic can. */
const YEAR = / in the year ending (\w+ \d{4})(?=[.,])/, MUCH = 10;
function opens(v: View): Fact | undefined {
  const first = v.news.length ? undefined : v.facts.find((f) => f.id === 'opening');
  /* A few percent more or fewer people is no news to the people who live there. */
  if (first?.rule === 'people' && Number.parseFloat(first.short) < MUCH) return undefined;
  const n = best(numbers(v.card, v.facts, v.does));
  return first && (first.rule === 'runs' || !n || (first.rule === 'people' && background(n.id))) && first.through >= '2020' ? first : undefined;
}
const leading = (v: View): Num | undefined => (v.news.length || opens(v) ? undefined : best(numbers(v.card, v.facts, v.does)));
/** "It spent 36 cents of every dollar on electricity or gas": the name is in the question already. A long sentence stops at its first turn, and the rest goes under it. */
function crisp(v: View, first: Fact): [heavy: string, rest: string] {
  const [one, more] = lead(first.say), said = one.replace(YEAR, '').replace(/ tax or serve people in [^:]+:/, ':'), short = first.question.includes(v.card.name) && said.startsWith(`${v.card.name} `) ? `It ${said.slice(v.card.name.length + 1)}` : said;
  const turn = short.split(' ').length > 16 || /^\d+ public bodies:/.test(short) ? short.search(/: |, (?=a (?:bigger|smaller)|more than|less than)/) : -1;
  return turn < 0 ? [short, more] : [`${short.slice(0, turn)}.`, `${upper(short.slice(turn).replace(/^[:,] /, ''))} ${more}`.trim()];
}
/** Two places can share a name. New York has a Town of Naples around the village called Naples, and Vermont a town and a city that are both called Rutland. */
function twin(v: View): string {
  const { card } = v, other = v.others.find((o) => (o.kind === 'city' || o.kind === 'town') && o.id !== card.id && (o.name === `Town of ${card.name}` || `Town of ${o.name}` === card.name || (o.name === card.name && o.kind !== card.kind)));
  return other ? ` This is the ${esc(noun(card, v.does))}. The ${link(other.id, other.name === card.name ? `${other.kind === 'town' ? 'Town' : 'City'} of ${other.name}` : other.name)} has a page of its own.` : '';
}

/* ---------- what everybody sees first ---------- */

const NOTHING = 'Nothing yet.';
/** A tribal nation, or Guam, has no number that could open its page, and still has an answer further down. Then "Nothing yet" would be wrong. */
const HAS: [id: string, says: string][] = [['water-systems', 'Its drinking water.'], ['voted', 'How many people vote.'], ['congress', 'Who speaks for it in Congress.']];
export interface Lead { question: string; /** The number is between ** marks. */ answer: string; against: string; /** Finished HTML. */ from: string }
const page = (url: string) => { const to = officialPage(url); return to ? ` <a href="${web(to)}">Official ${isSheet(to) ? 'file' : 'page'}</a>` : ''; };
/** The county's list and the Census Bureau's name for what it does are all that is known about most special districts. */
const FOR: [RegExp, string][] = [[/fire protection and water/i, 'fires and water'], [/fire/i, 'fires'], [/sewerage and water|water\/sewer/i, 'water and sewers'], [/natural resources and water/i, 'land and water'], [/water supply/i, 'water'], [/sewer/i, 'sewers'], [/housing/i, 'housing'], [/soil and water|conservation/i, 'soil and water'], [/drainage|diking/i, 'draining land'], [/cemeter/i, 'cemeteries'], [/librar/i, 'libraries'], [/park(?!ing)/i, 'parks'], [/highway/i, 'roads'], [/irrigation/i, 'irrigation'], [/hospital/i, 'hospitals'], [/^health/i, 'health'], [/flood/i, 'floods'], [/solid waste/i, 'trash'], [/air transport/i, 'airports'], [/transit/i, 'buses and trains'], [/electric/i, 'electricity'], [/gas supply/i, 'gas'], [/port facilities/i, 'ports'], [/parking/i, 'parking'], [/police|law enforcement/i, 'police'], [/correction/i, 'jails']];
/** "A special district for water." and "One of 55 in Lane County." */
function district(v: View): [what: string, where: string] {
  const job = FOR.find(([test]) => test.test(v.does))?.[1], many = /is one of ([\d,]+) special districts in (.+?)\./.exec(v.facts.find((f) => f.id === 'opening')?.say ?? '');
  return [`A special district${job ? ` for ${job}` : ''}.`, many ? `One of ${many[1]} in ${many[2]}.` : ''];
}
/** From the same count as the answer to how many live here. */
const people = ({ facts }: View) => { const n = /^([\d,]+)(?: p|$)/.exec(facts.find((f) => f.id === 'people')?.short ?? '')?.[1]; return n ? `${n === '1' ? 'One person lives' : `${n} people live`} here.` : ''; };

/** The number that opens the page, and the one thing it takes to read it right. */
function byNumber(v: View, n: Num): Lead {
  const beside = against(n), most = n.id === 'spending' && /^(.+?) took the most/.exec(n.note)?.[1];
  const says = v.card.kind === 'district' ? district(v) : [n.id === 'tax-bill' && `That includes schools${v.counties.length ? ' and the county' : ''}.`, beside, n.id === 'police' && v.card.kind !== 'county' ? 'Sheriff and state patrols aren’t counted.' : most ? `${most} took the most.` : n.id === 'biggest' && n.note ? n.note : n.id === 'students' ? n.note : '', !beside && n.id !== 'people' && n.id !== 'students' && people(v)];
  return { ...sourced(v, n), question: n.question, answer: answered(n), against: says.filter(Boolean).slice(0, 2).join(' ') };
}
/** "Census Bureau, year ending June 2022. Its newest count." The Bureau asks every town once in five years, so an old number can be the newest there is. */
function sourced(v: View, n: Num): Pick<Lead, 'from'> {
  return { from: `${esc(n.by)}, ${esc(n.when.replace(/^the (?=year|end)/, ''))}.${/^20(?:19|20|21)|2022-0/.test(n.through) && /Census/.test(n.by) && n.id !== 'tax-bill' && v.card.kind !== 'district' ? ' Its newest count.' : ''}${page(n.url)}` };
}
/** What stands out: "It has 11.8% fewer people than in 2020." and "Texas cities its size grew 1.8%." */
function byFact(v: View, f: Fact): Lead {
  const [heavy, rest] = crisp(v, f), all = /(?:9 of 10|of the \d+) (.+?) (?:of similar size|closest in size)/.exec(f.say)?.[1], middle = /The middle one ((?:grew|shrank|stayed)[^.]*(?:\.\d[^.]*)?)\./.exec(f.say)?.[1];
  const when = YEAR.exec(f.say)?.[1] ?? (/^\d{4}-/.test(f.through) ? month(f.through) : f.through);
  const told = { question: f.question, answer: heavy.replace(f.short, `**${f.short}**`), from: `${esc(f.by)}, ${/^\w+ \d{4}$/.test(when) && f.rule === 'runs' ? `year ending ${when}` : esc(when)}.${page(f.url)}` };
  /* Without this, people take what a city sells for what it wastes. */
  const few = /Fewer than 1 in 5 (.+?) of similar size/.exec(f.say)?.[1], own = / on (electricity or gas|water and sewers|hospitals|schools)\b/.exec(f.say)?.[1];
  if (f.rule === 'runs' && few) return { ...told, against: own ? `It has its own ${own === 'electricity or gas' ? 'service' : own}. Few ${few} its size do.` : `Few ${few} its size spend even a tenth on that.` };
  return { ...told, against: all && middle ? `${alike(`${all} its size`)} ${middle}.` : rest || f.beside || '' };
}
/** Few people know what a tax rate means for them, and everybody knows their bill. So where the newest document is the rate, the typical
    bill opens the page, and the rate stands next. */
const RATE = /own property tax rate\?$/;
const rateOf = (v: View): News | undefined => { const n = v.news.find((x) => x.question.endsWith('?') && /\d/.test(x.answer)); return n && RATE.test(n.question) ? n : undefined; };
const typical = (v: View): Num | undefined => (rateOf(v) ? numbers(v.card, v.facts, v.does).find((n) => n.id === 'tax-bill' && n.through >= '2020') : undefined);
/** What the place's own newest document says, when it asks a question and answers it with a number. A label and an amount never open a page. */
export function byNews(v: View, near: Near): Lead | undefined {
  for (const n of v.news) {
    const [heavy, rest] = lead(n.answer, 12), own = n.printed ?? '', peers = n.peers ?? (n.asked ? near.peers?.[n.asked]?.[v.card.kind] : undefined);
    if (!n.question.endsWith('?') || !/\d/.test(n.answer) || (!own && !peers)) continue;
    const at = /<a href="[^"]*">[^<]*<\/a>/.exec(own)?.[0].replace(/>(Page|The) /, (_, w: string) => `>${w.toLowerCase()} `);
    return { question: n.question, answer: heavy, against: lead(rest, 14)[0].replaceAll('**', '') || (peers && !own ? `${middling(v, peers, n.question)}${RATE.test(n.question) ? ' Schools and others charge theirs on top.' : ''}` : ''), from: at ? `From ${at.replace('>the official document<', () => `>${esc(n.title)}<`)}.` : `From <a href="${esc(n.href)}">${esc(n.title)}</a>.` };
  }
  return undefined;
}
const MANY: Partial<Record<Kind, string>> = { city: 'cities', town: 'towns', county: 'counties', school: 'school districts' };
const middling = ({ card, stateName }: View, { n, middle }: Peers, question: string) => `Of ${num(n)} ${stateName} ${MANY[card.kind] ?? 'places'}, the middle one ${/tax rate/.test(question) ? 'charges' : 'has'} ${middle}.`;

export function opening(v: View, near: Near): Lead {
  const bill = typical(v), own = byNews(v, near);
  if (bill) return byNumber(v, bill);
  if (own) return own;
  const quiet = { ...v, news: [] }, first = opens(quiet), n = leading(quiet);
  if (first && v.card.kind === 'district') { const [what, where] = district(v); return { question: `What is ${v.card.name}?`, answer: what, against: `${where} We don’t have its numbers yet.`.trim(), from: '' }; }
  if (first) return byFact(quiet, first);
  if (n) return byNumber(v, n);
  const { card } = v;
  return { question: `What can you look up about ${card.name}?`, answer: HAS.find(([id]) => v.facts.some((f) => f.id === id))?.[1] ?? NOTHING, from: '', against: card.kind === 'tribe' ? 'A tribe is a government of its own, and it decides what it publishes.' : people(v) };
}
/** Which of its numbers the page opens with, so that nothing stands on it twice. */
const opened = (v: View, near: Near): string | undefined => { if (printed(v) || typical(v)) return 'tax-bill'; if (byNews(v, near)) return undefined; const quiet = { ...v, news: [] }, first = opens(quiet); return first ? { people: 'people', runs: 'biggest' }[first.rule ?? ''] : leading(quiet)?.id; };

/** What the receipts need of a place. */
export type Money = Pick<View, 'card' | 'facts' | 'stateName' | 'counties' | 'countySlips' | 'stateSlip'>;
/** The receipt of its own, when it is printed from real figures. A blank one, or its county's, never opens a page. Nor does one with a
    single line: it says that everything goes to one place. */
export function printed(v: Money): Slip | undefined { const s = slipOf(v); return s && !s.asked && s.receipt.lines.length > 1 ? s : undefined; }
/** What comes after the slip for whoever wants more: their own bill, and who spends the money there. */
function aboutBill(v: View, s: Slip): string {
  const more = spendsOf(v);
  return `${s.receipt.of === 'town' ? MINE : ''}${more ? spent(more) : ''}`;
}
/** The slip says whose it is, what it is and what it comes to, so nothing beside it says so again. "Is that a lot for city hall?" stood here, and nothing like it beside the
    schools, who take the larger part. That leans, so it is asked about no part. A county's has no bill of one's own to type in. */
function receipt(v: View, s: Slip): string {
  const r = s.receipt;
  return `<div class="slip-in">${slip(s)}<div class="slip-beside"><div>${sendThis({ link: `/${v.card.id}`, title: v.card.name, text: passed(s) })}<p class="from1">${esc(r.by)}, ${esc(r.year)}.${page(r.url)}</p></div>${worked(s)}${r.of === 'town' ? `<details class="slip-how"><summary>Type in my own bill</summary>${aboutBill(v, s)}</details>` : ''}</div></div>`;
}

/** A short answer stands larger. One with more words than these is no headline, and stands smaller. */
const FEW = 5, LARGE = 12, WIDE = 9;
export const headline = ({ question, answer }: Lead) => { const n = answer.replaceAll('**', '').split(' ').length, wide = (/\*\*(.+?)\*\*/.exec(answer)?.[1].length ?? 0) > WIDE; return `<span class="q">${esc(question)}</span> <span class="a${n > LARGE ? ' long' : n <= FEW && !wide ? ' few' : ''}">${marked(answer).replace(/\w+-\w+/g, '<span class="whole1">$&</span>')}</span>`; };
/** Beside the number goes what to hold it against. Without "places its size spend $51", nobody can tell if $109 is a lot. */
export const send = ({ question, answer, against }: Lead, id: string, name: string) => (/\d/.test(answer) ? sendThis({ link: `/${id}`, title: name, text: [question, answer.replaceAll('**', ''), sentences(against).find((s) => /\d/.test(s))].filter(Boolean).join(' ') }) : '');

/* ---------- what people ask ---------- */

const SHOWN = 3;
export const row = ({ question, answer, when, href, then, until }: Row) => `<li${until ? ` data-until="${esc(until)}"` : ''}><a href="${esc(href)}"><span class="q">${esc(question)}</span> <span class="a"${then ? ` data-from="${esc(then.from)}" data-then="${esc(then.says)}"` : ''}>${marked(answer)}</span>${when && ` <small>${esc(when)}</small>`}</a></li>`;
/** The rate of a place whose typical bill opens the page, beside the middle one of its state. */
function rateRow(v: View, near: Near): Row[] {
  const n = typical(v) && rateOf(v), peers = n && (n.peers ?? (n.asked ? near.peers?.[n.asked]?.[v.card.kind] : undefined)), when = n && / in (\d{4})\.$/.exec(n.answer)?.[1];
  return n ? [{ id: 'taxes', question: n.question, answer: `${n.answer.replace(/ in \d{4}\.$/, '.')}${peers ? ` ${middling(v, peers, n.question)}` : ''}`, when: when ?? '', href: n.href }] : [];
}
/** A town without a slip of its own still has its county's, on the county's page. One that gets every cent itself has a line. */
export function countySlip(v: Money): Row[] {
  const s = slipOf(v), r = s?.receipt, [county] = v.counties;
  if (s && r && !s.asked && r.lines.length === 1) return [{ id: 'receipt', question: `Who gets the property tax in ${s.name}?`, answer: r.foot.replace('every cent', '**$&**'), when: r.year, href: linkTo(v.card.id, 'receipt') }];
  return s?.asked && r?.of === 'county' && county ? [{ id: 'county-slip', question: `Who gets the property tax in ${s.name}?`, answer: r.foot.replace(/\d+ cents?|less than a cent|nothing/, '**$&**'), when: r.year, href: `/${county.id}` }] : [];
}
/** All of a place's rows, with its county's slip right after its own typical bill. */
function every(v: View, but?: string): Row[] {
  const all = rows(v, but), at = all.findIndex((r) => r.id === 'tax-bill') + 1;
  return all.toSpliced(at || Math.min(1, all.length), 0, ...countySlip(v));
}
function asks(v: View, near: Near): string {
  const paper = printed(v);
  /* What most of the money went to is said beside what is spent. */
  const lead = opened(v, near), quiet = { ...v, news: [] }, next = printed(v) && !opens(quiet) ? leading(quiet)?.id : undefined, told = every(v, lead).filter((r) => lead !== 'spending' || r.id !== 'biggest'), all = [...documents(v), ...every(v)];
  if (!told.length && !all.length) return '';
  /* The number that would open the page without a receipt stands first. */
  const rate = rateRow(v, near), shown = [...rate, ...firstOf(civicFirst(told.toSorted((a, b) => Number(b.id === next) - Number(a.id === next)), (r) => r.id), SHOWN - rate.length)], seen = new Set(shown.map((r) => r.id)), others = all.filter((r) => !seen.has(r.id)), more = others.length > Number(!!lead);
  return `${shown.length ? `<h2>Ask about ${esc(v.card.name)}</h2><ul class="rows3">${shown.map(row).join('')}</ul>` : ''}${more ? `<details class="fold"><summary>More about ${esc(v.card.name)} (${others.length})</summary><ul class="rows3">${others.map(row).join('')}</ul>${paper && paper.receipt.of !== 'town' ? `<div class="about-bill">${aboutBill(v, paper)}</div>` : ''}</details>` : ''}`;
}

/** What the share picture says: the number the page opens with. */
export function pictured(v: View): Pictured {
  const paper = printed(v);
  if (paper) return { name: paper.name, state: paper.state, slip: paper };
  const { card } = v, all = numbers(card, v.facts, v.does), bill = typical(v), first = bill ? undefined : opens({ ...v, news: [] }), top = bill ?? (first ? undefined : best(all)), n = top && /^(people|students|staff)$/.test(top.id) && /^[\d,]+$/.test(top.big) ? undefined : top, at = { name: card.name, state: card.kind === 'town' && v.counties[0] ? `${v.counties[0].name}, ${v.stateName}` : v.stateName };
  if (n) return { ...at, big: n.big, tells: n.tells, other: n.other, source: `${upper(n.when)}. ${n.by}.` };
  if (first) return { ...at, big: upper(first.short).replace('.0%', '%'), tells: first.label.replace(/, in the year ending .+$|, in \d{4}$/, ''), more: [crisp(v, first)[1], first.beside].filter(Boolean).join(' '), source: `${/^\d{4}-12-31$/.test(first.through) ? first.through.slice(0, 4) : month(first.through)}. ${first.by}.` };
  if (card.kind === 'tribe') return { ...at, question: `What would you ask ${card.name.length > 40 ? 'about it' : `about ${card.name}`}?`, more: 'Its page is ready for its own records.' };
  const what = noun(card, v.does);
  return { ...at, question: `What does this ${what} do with your money?`, more: 'See what we know, and help add its records.' };
}

/** New York has a Town of Naples and a village called Naples. In a sentence it is "the Town of Naples". */
function withThe(name: string, parts: Slots): Slots {
  if (!/^(?:Town|Village|City|District) of /.test(name)) return parts;
  const n = esc(name), the = n.replace(/^./, 'the $&'), start = new RegExp(`(^|>|[.!?:] )${n}`, 'g'), inside = new RegExp(`(?<![Tt]he )${n}`, 'g');
  const say = (html: string) => html.replace(start, (_, before: string) => `${before}${before.endsWith(': ') ? the : upper(the)}`).replace(inside, the);
  return { ...parts, ...Object.fromEntries((['headline', 'against', 'send', 'asks', 'here', 'missing'] as const).map((k) => [k, say(parts[k])])) };
}

/* What a search engine and a message show. Whole sentences, with the year of every number, and only what the page has. */
const ABOUT: Record<string, string> = { biggest: 'spending', spending: 'spending', 'per-student': 'spending', police: 'police', 'tax-bill': 'property tax', 'property-tax': 'property tax', water: 'drinking water', students: 'students', teachers: 'teachers', debt: 'debt' };
/** Up to three things the page tells, its own records first. */
function topics(v: View): string[] {
  const own = order.filter((r) => v.held[r]).map((r) => (r === 'taxes' ? 'taxes' : thing(r)));
  return [...new Set([...own, ...numbers(v.card, v.facts, v.does).flatMap((n) => ABOUT[n.id] ?? [])])].filter((t) => t !== 'property tax' || !own.includes('taxes')).slice(0, 3);
}
/** Many townships of a state share a name, so a town says its county. So does a city whose address had to. */
function placed({ card, counties: [county], stateName }: View): string {
  const twins = county && (card.kind === 'town' || card.id.endsWith(`-${county.id.split('/')[1]}`)) && !card.name.endsWith(county.name);
  return full(card, twins ? `${county.name}, ${stateName}` : stateName);
}
/** As many topics as a search engine shows of a title. */
const TITLE = 60, LONGEST = 160;
function titled(v: View, first?: string): string {
  const where = placed(v), all = first ? [first] : topics(v), fits = [3, 2, 1].map((n) => `${where}: ${list(all.slice(0, n))}`).find((t) => t.length <= TITLE);
  return all.length && fits ? fits : where;
}
function described(v: View, news: News | undefined, n: Num | undefined): string {
  const { card } = v, fact = v.facts.find((f) => f.id === 'opening'), where = placed(v), withState = (text: string) => (text.includes(` in ${v.stateName}`) ? text : /^['’]/.test(text.split(card.name)[1] ?? '') ? `${where}. ${text.replace(`${card.name}’s`, 'its').replace(`${card.name}'s`, 'its').replace(`${card.name}’`, 'its')}` : text.replace(card.name, () => where)).replace(/^(?:Town|Village|City) of /.test(card.name) ? /(?<=[a-z] )(?<![Tt]he )(?=(?:Town|Village|City) of )/ : /(?!)/, 'the ');
  /* "Boise. Approved spending, fiscal year 2027: $1.2 billion" goes the other way around, because the number is the news. */
  const [answer, about] = news ? [whole(news.answer.replaceAll('**', '')), news.question.startsWith(`${card.name}. `) ? news.question.slice(card.name.length + 2) : ''] : ['', ''];
  const says = news ? (!about ? withState(`${news.question} ${answer}`) : /^(?:\$|[\d.,]+%)/.test(answer) ? `${where}: ${answer} ${whole(about.replace(/:$/, ''))}` : `${where}: ${about} ${answer}`)
    : n ? withState(`${n.question} ${dated(n)}`) : fact ? withState(fact.say) : `${upper(where)}: what is here, and what its own records would add.`;
  const tells = topics(v), beside = numbers(card, v.facts, v.does).some((x) => x.other) || !!news?.peers, county = card.kind === 'county' ? '' : v.counties[0]?.name;
  const more = [beside && tells.length > 1 && `See its ${list(tells)}, beside places like it.`, beside && 'See it beside places like it.', !tells.length && 'Nobody has added its own records yet.', county && `See who else serves ${county}.`].filter((x) => x && says.length + x.length < LONGEST)[0];
  if (more) return `${says} ${more}`;
  /* Whole sentences from the front, as many as are shown. */
  const all = sentences(says), fits = all.map((_, i) => all.slice(0, all.length - i).join(' ')).find((x) => x.length <= LONGEST);
  return fits && !fits.endsWith('?') ? fits : says;
}

/** "Boise, Idaho. City." A township has the word in its name already. */
function whose(v: View): string {
  const { card } = v, what = card.kind === 'school' ? ({ 'Post-Secondary': 'college', 'Charter school': 'charter school', 'Tribal compact school': 'tribal school' }[v.does] ?? 'school district') : noun(card, v.does), rest = placed(v).slice(card.name.length);
  return `<b><span data-name>${esc(card.name)}</span>${esc(rest)}.</b>${card.id === 'dc' || card.kind === 'district' || new RegExp(what.split(' ')[0], 'i').test(card.name) ? '' : ` ${upper(what)}.`}`;
}

/** When its council meets next, and the last vote that split. The full dates are right on any day, and scripts/week.ts says "Tuesday". */
export function week(facts?: Facts): string {
  const w = facts && thisWeek(facts);
  return w ? `<div data-week>${weekHtml(w)}</div><script type="application/json" data-council>${JSON.stringify(facts).replaceAll('<', '\\u003c')}</script>` : '';
}

export function slots(v: View, near: Near): Slots {
  const { card, news: [news] } = v, first = opening(v, near), bill = typical(v), quiet = !bill && byNews(v, near) ? news : undefined, paper = printed(v);
  return withThe(card.name, {
    title: titled(v, paper && 'where property tax goes'), description: paper ? `${passed(paper)} From ${ofThe(paper.receipt.by)}${paper.receipt.by}, ${paper.receipt.year}.` : described(v, quiet, bill ?? leading(quiet ? v : { ...v, news: [] })),
    /* A light that is on: the page opens with an answer. */
    ground: [card.lit > 0 ? '' : 'night', paper || first.answer !== NOTHING ? 'lamplit' : ''].filter(Boolean).join(' '), trail: trail(card, v.stateName), notice: '',
    /* A page has one heading. Here the slip shows it, and this one is for those who listen. */
    ...(paper ? { name: '', headline: `<span class="sr">Property tax in <span data-name>${esc(card.name)}</span>. ${esc(says(paper))}</span>`, receipt: receipt(v, paper), against: '', from: '', send: '', chart: '' }
      : { name: whose(v), headline: headline(first), receipt: '', against: esc(first.against), from: first.from, send: send(first, card.id, card.name), chart: quiet?.picture ?? '' }),
    week: week(v.council), asks: asks(v, near), here: here(v), missing: missing(v), town: '',
  });
}

/** When the database can't be reached. The name comes from the registry, and the page says what is wrong. */
export function nameOnly(id: string, registered: string, stateName: string): Slots {
  const name = called(registered), card = { id, name, kind: 'city', state: id.split('/')[0] } as const, where = stateName && stateName !== name ? `${name}, ${stateName}` : name;
  return {
    title: where, description: `The numbers of ${where}, beside places like it.`, ground: 'night', trail: trail(card, stateName), name: `<b><span data-name>${esc(name)}</span>${esc(where.slice(name.length))}.</b>`, notice: 'The numbers for this place are not available right now. Please try again in a few minutes.',
    headline: `<span class="q">${esc(`What is known about ${where}?`)}</span> <span class="a">We can’t show it right now.</span>`, receipt: '', against: '', from: '', send: '', chart: '', week: '', asks: '', here: '', missing: '', town: '',
  };
}
