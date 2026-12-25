/* The parts of a place's page, as finished HTML. The template in src/pages/_place.astro has one element for
   each, marked data-place="…". An empty part means the element goes away. No Node, no Astro and no database
   here, because the Worker runs this too. */
import { order, record, thing } from './records.ts';
import { best, dated, five, numbers, shown, since, told, type Num } from './numbers.ts';
import type { Pictured } from './sharepic.ts';
import { credit, heading, marks, twelve } from './twelve.ts';
import type { Card, Fact, Kind, Named, News, Other, RecordId, Square, View } from './types.ts';
import { called, esc, full, inWords, its, lead, list, marked, month, noun, num, sentences, upper, whole } from './words.ts';
import { within, type Near, type Peers } from './view.ts';

export const REPO = 'https://github.com/pejmanjohn/civic-agent';
/** `around` stands beside the headline: the map, or the picture of the news. `acts` is what to do there. */
export type Slots = Record<'title' | 'description' | 'ground' | 'name' | 'trail' | 'headline' | 'lede' | 'notice' | 'around' | 'acts' | 'numbers' | 'rest' | 'asking' | 'squares' | 'credit' | 'examples' | 'compare' | 'national' | 'leads' | 'other', string>;

const qa = (q: string, a: string) => `<span class="q">${esc(q)}</span> <span class="a">${marked(a)}</span>`;
const link = (id: string, name: string, cls = '') => `<a href="/${esc(id)}"${cls && ` class="${cls}"`}>${esc(name)}</a>`;
const web = (url: string) => (/^https?:\/\//.test(url) ? esc(url) : '#');

/* ---------- where am I ---------- */

/** A county called Indiana, in Pennsylvania, keeps its last word. */
const STATES = /^(?:Arkansas|Colorado|Delaware|Hawaii|Idaho|Indiana|Iowa|Mississippi|Nevada|New York|Ohio|Oklahoma|Oregon|Texas|Utah|Washington|Wyoming) County$/;
const MENU = 14;
/** Up by the names, sideways by the menu on the last one. */
export function trail(card: Card, stateName: string, counties: Named[], beside: Named[], heading: string): string {
  const up = [card.id === 'us' ? '' : '<li><a href="/"><span class="long">United States</span><span class="brief">U.S.</span></a></li>', card.kind === 'state' || card.kind === 'tribe' || card.kind === 'country' ? '' : `<li>${link(card.state, stateName)}</li>`,
    ...(card.kind === 'county' ? [] : counties.slice(0, 1).map((c) => `<li>${link(c.id, c.name).replace(/( (?:County|Parish|Borough))<\/a>/, c.name.startsWith(`${card.name} `) || STATES.test(c.name) ? '$1</a>' : '<span class="long">$1</span></a>')}</li>`))];
  const here = beside.length ? `<details class="hop"><summary aria-current="page">${esc(card.name)}</summary><div class="hop-list"><p>${esc(heading)}</p><ul>${beside.slice(0, MENU).map((p) => `<li>${link(p.id, p.name)}</li>`).join('')}</ul></div></details>` : `<span aria-current="page">${esc(card.name)}</span>`;
  return `<ol>${up.join('')}<li class="here">${here}</li></ol>`;
}

/* ---------- the twelve records ---------- */

/** The same twelve as a small mark, for lists. */
export function mark(card: Pick<Card, 'squares'>): string {
  const cells = (fits: (s: Square) => boolean) => order.map((id, i) => { const s = card.squares[id]; return s && fits(s) ? `M${(i % 4) * 9 + 0.5} ${Math.floor(i / 4) * 9 + 0.5}h7v7h-7z` : ''; }).join('');
  const lit = cells((s) => s.own === 'loaded'), found = cells((s) => s.own === 'link');
  return `<svg class="mark12" viewBox="0 0 35 26" aria-hidden="true"><path d="${cells((s) => s.own !== 'loaded')}"/>${found && `<path class="half" d="${found}"/>`}${lit && `<path class="in" d="${lit}"/>`}</svg>`;
}

/* ---------- who else is here ---------- */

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
const FEW = 8;
/** A city in several counties is listed under the one its center is in, and says so. */
const spans = (v: View) => (v.counties.length < 2 || v.card.kind === 'county' ? '' : ` ${esc(v.card.name)} is in ${inWords(v.counties.length)} counties: ${esc(list(v.counties.map((c) => c.name.replace(/ (County|Parish)$/, ''))))}. These are in ${esc(v.counties[0].name)}, where its center is.`);
export function others(all: Other[], county: string, more = ''): string {
  if (!all.length) return '';
  const left = new Set(all), groups = GROUPS.map(([name, fits]) => { const mine = [...left].filter(fits); mine.forEach((p) => left.delete(p)); return { name, mine }; }).filter((g) => g.mine.length);
  const item = (p: Other) => `<li>${link(p.id, p.name)}</li>`;
  return `<h2 class="qa l"><span class="q">Who else decides things here?</span> <span class="a"><span class="n">${all.length.toLocaleString('en-US')}</span> ${all.length === 1 ? 'other' : 'others'} in ${esc(county)}.</span></h2>
<p class="dek">Roads, water, schools and jails often belong to somebody else. If a record is not here, one of these may have it.${more}</p>
<p class="mine"><a class="btn" href="/address">See which are yours, by address</a></p>
<div class="bodies">${groups.map((g) => `<section><h3>${esc(g.name)}</h3><ul>${g.mine.slice(0, FEW).map(item).join('')}</ul>${g.mine.length > FEW ? `<details><summary>${g.mine.length - FEW} more</summary><ul>${g.mine.slice(FEW).map(item).join('')}</ul></details>` : ''}</section>`).join('')}</div>`;
}

/* ---------- the rest ---------- */

const BARS: Record<string, string> = { police: 'Police, for each resident', 'per-student': 'A year of school, for each student' };
function bars(v: View): string {
  const fact = v.facts.find((f) => f.bars && f.bars.length > 1);
  if (!fact) return '';
  const all = fact.bars!, most = Math.max(...all.map((b) => b.value)), ends = [...new Set(all.map((b) => b.through))].sort();
  const row = (b: (typeof all)[number]) => `<li${b.id === v.card.id ? ' class="here"' : ''}><span class="who">${b.id === v.card.id ? esc(b.name) : link(b.id, b.name)}</span><span class="bar"><i style="width:${((b.value / most) * 100).toFixed(1)}%"></i><b>$${b.value.toLocaleString('en-US')}</b></span></li>`;
  return `<h2>${v.card.kind === 'county' && fact.id === 'police' ? 'Sheriff and police, for each resident' : BARS[fact.id] ?? esc(fact.question)}</h2><ul class="barlist">${all.slice().sort((a, b) => b.value - a.value).map(row).join('')}</ul>
<p class="note">${ends.length > 1 ? `Each place’s own year, ending between ${month(ends[0])} and ${month(ends.at(-1)!)}.` : `The year ending ${month(ends[0])}.`} <a href="${web(fact.url)}">${esc(fact.by)}</a>.</p>`;
}

/** The number of a sentence, in blue. The 0 of "0 violations" is not the 0 in 2021. */
const blueIn = (html: string, short: string) => { const at = html.search(new RegExp(`(?<![\\d.,$])${short.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}(?![\\d%]|[.,]\\d)`)); return at < 0 ? html : `${html.slice(0, at)}<span class="n">${short}</span>${html.slice(at + short.length)}`; };

/** "The middle among U.S. cities of similar size was $374." is drawn, so the place can be held against it. What is left is said. */
const OTHER = /\s*(?:(The middle) among (.+?)|For all of (.+?) it) was (-?\$?[\d,.]*\d%?)\.(?=\s|$)/;
function against(f: Fact, then: string, name: string): [then: string, other: string] {
  const m = OTHER.exec(then), value = (s: string) => Number(s.replace(/[$,%]/g, '')), a = value(f.short), b = m ? value(m[4]) : NaN, sign = (s: string) => /^-?\$/.test(s) ? '$' : s.endsWith('%') ? '%' : '';
  if (!m || !name || !(a > 0) || !(b > 0) || sign(f.short) !== sign(m[4])) return [then, ''];
  const bar = (who: string, says: string, v: number, mine: boolean) => `<li${mine ? ' class="here"' : ''}><span class="who">${esc(who)}</span><i style="width:${((v / Math.max(a, b)) * 100).toFixed(1)}%"></i><b>${esc(says)}</b></li>`;
  return [then.replace(OTHER, '').trim(), `<ul class="against">${bar(name, f.short, a, true)}${bar(m[1] ? `The middle of ${m[2]}` : `All of ${m[3]}`, m[4], b, false)}</ul>`];
}

/** The first sentence is the answer, with its number in blue. Whatever follows is plain text. */
export function said(f: Fact, name = ''): string {
  const [first] = sentences(f.say), [then, other] = against(f, f.say.trim().slice(first.length).trim(), name);
  return `<div><p class="qa s"><span class="q">${esc(f.question)}</span> <span class="a">${blueIn(esc(first), esc(f.short))}</span></p>${other}${then ? `<p class="then">${esc(then)}</p>` : ''}<p class="note"><a href="${web(f.url)}">${esc(f.by)}</a></p></div>`;
}

/* How a page without records opens. Where something stands out that people wouldn't guess, with that sentence, from
   engine/opening.py. Everywhere else with the number that is furthest from places like it. With no number at all, with
   the question its own records would answer. */
const YEAR = / in the year ending (\w+ \d{4})(?=[.,])/, STANDS_OUT = new Set(['people', 'runs']), MUCH = 10;
function opens(v: View): Fact | undefined {
  const first = v.news.length ? undefined : v.facts.find((f) => f.id === 'opening');
  /* A few percent more or fewer people is no news to the people who live there. */
  if (first?.rule === 'people' && Number.parseFloat(first.short) < MUCH) return undefined;
  return first && (STANDS_OUT.has(first.rule ?? '') || !best(numbers(v.card, v.facts, v.does))) && first.through >= '2020' ? first : undefined;
}
const leads0 = (v: View): Num | undefined => (v.news.length || opens(v) ? undefined : best(numbers(v.card, v.facts, v.does)));
/** "It spent 36 cents of every dollar on electricity or gas": the name is in the question already. A long sentence stops at its first turn, and the rest goes under it. */
function crisp(v: View, first: Fact): [heavy: string, rest: string] {
  const [one, more] = lead(first.say), said = one.replace(YEAR, '').replace(/ tax or serve people in [^:]+:/, ':'), short = first.question.includes(v.card.name) && said.startsWith(`${v.card.name} `) ? `It ${said.slice(v.card.name.length + 1)}` : said;
  const turn = short.split(' ').length > 16 || /^\d+ public bodies:/.test(short) ? short.search(/: |, (?=a (?:bigger|smaller)|more than|less than)/) : -1;
  return turn < 0 ? [short, more] : [`${short.slice(0, turn)}.`, `${upper(short.slice(turn).replace(/^[:,] /, ''))} ${more}`.trim()];
}
function headline(v: View): string {
  const { card, news: [news] } = v, first = opens(v), n = leads0(v);
  if (news) return qa(news.question, lead(news.answer)[0]);
  if (first) return `<span class="q">${esc(first.question)}</span> <span class="a">${blueIn(esc(crisp(v, first)[0]), esc(first.short))}</span>`;
  if (n) return qa(n.question, told(n));
  if (card.kind === 'tribe') return qa(`What can you look up about ${card.name}?`, 'Nothing here yet.');
  return qa(`What does ${card.name} do with your money?`, 'We can’t say yet. Nobody has added its records.');
}
/** Two places can share a name. New York has a Town of Naples around the village called Naples. */
function twin(v: View): string {
  const { card } = v, other = v.others.find((o) => (o.kind === 'city' || o.kind === 'town') && o.name !== card.name && (o.name === `Town of ${card.name}` || `Town of ${o.name}` === card.name));
  return other ? ` This is the ${esc(noun(card, v.does))}. ${link(other.id, other.name)} has a page of its own.` : '';
}
const MANY: Partial<Record<Kind, string>> = { city: 'cities', town: 'towns', county: 'counties', school: 'school districts' };
/** Where a place stands among all the others of its kind in the state: how many are at each step, and which step is its own. */
function stand({ card, stateName }: View, news: News, { n, middle, low, high, steps }: Peers): string {
  const own = Number(/[\d,.]*\d/.exec(news.answer)?.[0].replaceAll(',', '')), step = (x: number) => Math.min(steps.length - 1, Math.max(0, Math.floor(((x - low) / (high - low || 1)) * steps.length)));
  if (!Number.isFinite(own)) return '';
  const most = Math.max(...steps), at = step(own), mid = step(Number(middle.replace(/[$,%]/g, ''))), value = /\*\*(.+?)\*\*/.exec(news.answer)?.[1] ?? '', side = (i: number) => (i > steps.length * 0.6 ? ' flip' : ''), left = (i: number) => `left:${(((i + 0.5) / steps.length) * 100).toFixed(1)}%`;
  return `<figure class="fig small"><figcaption>${esc(card.name)} among ${num(n)} ${esc(stateName)} ${MANY[card.kind] ?? 'places'}</figcaption>
<div class="stand" role="img" aria-label="${esc(`${card.name}: ${value}. The middle of ${num(n)}: ${middle}.`)}"><p class="mine${side(at)}" style="${left(at)}">${esc(card.name)} <b>${esc(value)}</b></p><div class="stacks">${steps.map((c, i) => `<i${i === at ? ' class="own"' : ''} style="height:${((c / most) * 100).toFixed(1)}%"></i>`).join('')}</div><p class="mid${side(mid)}" style="${left(mid)}">The middle one, <b>${esc(middle)}</b></p></div>
<div class="src"><p>Each column is a step from low to high. The taller it is, the more ${MANY[card.kind] ?? 'places'} are there.</p></div></figure>`;
}

function lede(v: View): string {
  const { card, news: [news] } = v;
  if (news) return `${lead(news.answer)[1] && `${marked(lead(news.answer)[1])} `}From <a href="${esc(news.href)}">${esc(news.title)}</a>.${news.printed ? `</p><p class="known">${news.printed}` : ''}`;
  const first = opens(v), num = leads0(v), by = (url: string, who: string) => ` <a class="from-whom" href="${web(url)}">${esc(who)}</a>${twin(v)}`;
  if (first) {
    const year = YEAR.exec(lead(first.say)[0])?.[1];
    return `${[year && `That was in the year ending ${year}.`, crisp(v, first)[1], first.beside, first.rule === 'where' && 'Nobody has added its own records yet.'].filter(Boolean).map((x) => esc(x as string)).join(' ')}${by(first.url, first.by)}`;
  }
  if (num) return `${esc([`${upper(since(num.when).replace(/^[, ]+/, ''))}.`, num.other?.means, num.note, /^(police|spending|biggest)$/.test(num.id) && num.through < '2022-10' && v.card.kind !== 'school' ? five(v.card.kind) : ''].filter(Boolean).join(' '))}${by(num.url, num.by)}`;
  if (card.kind === 'tribe') return 'A tribe is a government of its own, and it decides what to publish. If its records are public, an AI agent can bring them here, with somebody who knows them.';
  return `They would say what it spends, who decided and what came of it.${twin(v)}`;
}
function map(v: View, near: Near): string {
  if (!v.crop) return '';
  const spot = (lat: number, lon: number) => within(v.crop!, near.map, lon, lat);
  const n = v.neighbor && near.said[v.neighbor.id], here = v.spot && spot(v.spot.lat, v.spot.lon), there = n && spot(n.lat, n.lon);
  /* Two names close together step apart, one up and one down. */
  const step = (p: [number, number], other?: [number, number]) => (other ? (p[1] <= other[1] ? ' up' : ' down') : '');
  const at = (p: [number, number], cls: string, name: string, says: string) => (p[0] > 2 && p[0] < 98 && p[1] > 2 && p[1] < 98 ? `<span class="pin ${cls}${p[0] > 58 ? ' flip' : ''}" style="left:${p[0]}%;top:${p[1]}%"><b>${esc(name)}</b>${says}</span>` : '');
  const [x, y, w, h] = v.crop, share = (n: number, of: number) => `${Math.round((n / of) * 1e4) / 100}%`;
  return `<div class="crop" style="aspect-ratio:${w}/${h}"><img src="/map/${v.card.state}.svg" alt="" style="width:${share(near.map.width, w)};left:-${share(x, w)};top:-${share(y, h)}"></div>${there ? at(there, `on${step(there, here)}`, v.neighbor!.name, 'On') : ''}${here ? at(here, `${v.card.lit ? 'on' : 'off'}${step(here, there)}`, v.card.name, v.card.lit ? 'On' : 'Off') : ''}`;
}

const leads = (card: Card) => (card.leads.length ? `<h2 class="qa l"><span class="q">Where would your agent look?</span> <span class="a">Start with ${esc(its(card.name))} own pages.</span></h2><ul class="rows">${card.leads.map((l) => `<li><a href="${web(l.url)}" rel="nofollow">${esc(l.title)}</a> <span>${esc(l.record in card.squares ? record(l.record as RecordId).name : 'About the place')}</span></li>`).join('')}</ul><p class="note">Found by machine. Nobody has checked them.</p>` : '');

/** Three numbers beside the headline of a place without records, or under the news of one with them. */
const CARDS = 3;
function cards(v: View): Num[] {
  const n = leads0(v), said = opens(v), all = numbers(v.card, v.facts, v.does).filter((x) => x.id !== n?.id && !(said && { people: 'people', runs: 'biggest' }[said.rule ?? ''] === x.id));
  /* Police can be what most of the money goes to. Once is enough. */
  const police = n?.id === 'police' || all[0]?.id === 'police';
  return all.filter((x) => !(police && x.id === 'biggest' && x.label === 'Police')).slice(0, CARDS);
}
const three = (v: View) => { const all = cards(v); return all.length ? `<div class="nums">${all.map((n) => shown(n, v.card.name)).join('')}</div>` : ''; };
/* What people here would ask next, before what they know about themselves: income, rent and Congress. */
const NEXT = ['water', 'crime', 'spending', 'biggest', 'police', 'property-tax', 'debt', 'staff', 'voted', 'teachers', 'per-student', 'tax-bill'], SHOWN = 3, turn = (f: Fact) => (NEXT.indexOf(f.id) + 1 || 99) + (f.through < '2020' ? 50 : 0);
/** Everything else federal records say, once the best is told. */
const rest = (v: View) => {
  const { card } = v, told = new Set([...cards(v).map((n) => n.id), leads0(v)?.id, 'opening']), facts = v.facts.filter((f) => !told.has(f.id)).toSorted((a, b) => turn(a) - turn(b)), site = card.website ? `<p class="links"><a class="more" href="${web(card.website)}">${esc(its(card.name))} own website</a></p>` : '';
  if (!facts.length) return '';
  return `<h2 class="qa l"><span class="a">More about ${esc(card.name)}</span></h2><div class="basics">${facts.slice(0, SHOWN).map((f) => said(f, card.name)).join('')}</div>${facts.length > SHOWN ? `<details class="more-basics"><summary>${facts.length - SHOWN} more, such as ${facts.slice(SHOWN).some((f) => f.id === 'income') ? 'what people earn' : facts[SHOWN].question.replace(/\?$/, '').replace(/^./, (c) => c.toLowerCase())}</summary><div class="basics">${facts.slice(SHOWN).map((f) => said(f, card.name)).join('')}</div></details>` : ''}${site}`;
};

/** A small town is shown what another small town knows. */
const SMALL = 20_000;
const PLURAL: Partial<Record<Kind, string>> = { city: 'Cities and towns', town: 'Towns', county: 'Counties', school: 'School districts', district: 'Districts' };
/** Under the headline: how many of the twelve are here, and the way to them. */
const acts = (v: Pick<View, 'card'>) => `<div class="acts">${marks(v.card)}</div>`;

/** What the share picture says: the number the page opens with. */
export function pictured(v: View): Pictured {
  const { card } = v, all = numbers(card, v.facts, v.does), first = opens({ ...v, news: [] }), top = first ? undefined : best(all), n = top && /^(people|students|staff)$/.test(top.id) && /^[\d,]+$/.test(top.big) ? undefined : top, at = { name: card.name, state: card.kind === 'town' && v.counties[0] ? `${v.counties[0].name}, ${v.stateName}` : v.stateName };
  if (n) return { ...at, big: n.big, tells: n.tells, other: n.other, more: n.id === 'water' && n.note.length < 150 ? n.note : undefined, source: `${upper(n.when)}. ${n.by}.` };
  if (first) return { ...at, big: upper(first.short).replace('.0%', '%'), tells: first.label.replace(/, in the year ending .+$|, in \d{4}$/, ''), more: [crisp(v, first)[1], first.beside].filter(Boolean).join(' '), source: `${/^\d{4}-12-31$/.test(first.through) ? first.through.slice(0, 4) : month(first.through)}. ${first.by}.` };
  if (card.kind === 'tribe') return { ...at, question: `What would you ask ${card.name.length > 40 ? 'about it' : `about ${card.name}`}?`, more: 'Its page is ready for its own records.' };
  const what = noun(card, v.does);
  return { ...at, question: `What does this ${what} do with your money?`, more: 'See what we know, and help add its records.' };
}

/** New York has a Town of Naples and a village called Naples. In a sentence it is "the Town of Naples". */
function withThe(name: string, parts: Slots): Slots {
  if (!/^(?:Town|Village|City) of /.test(name)) return parts;
  const n = esc(name), the = n.replace(/^./, 'the $&'), start = new RegExp(`(^|>|[.!?:] )${n}`, 'g'), inside = new RegExp(`(?<![Tt]he )${n}`, 'g');
  const say = (html: string) => html.replace(start, (_, before: string) => `${before}${before.endsWith(': ') ? the : upper(the)}`).replace(inside, the);
  return { ...parts, ...Object.fromEntries((['headline', 'lede', 'around', 'numbers', 'rest', 'asking', 'squares', 'examples', 'national', 'other'] as const).map((k) => [k, say(parts[k])])) };
}

/* What a search engine and a message show. Whole sentences, with the year of every number, and only what the page has. */
const ABOUT: Record<string, string> = { biggest: 'spending', spending: 'spending', 'per-student': 'spending', police: 'police', 'tax-bill': 'property tax', water: 'drinking water', students: 'students', teachers: 'teachers', debt: 'debt' };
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
function titled(v: View): string {
  const where = placed(v), all = topics(v), fits = [3, 2, 1].map((n) => `${where}: ${list(all.slice(0, n))}`).find((t) => t.length <= TITLE);
  return all.length && fits ? fits : where;
}
function described(v: View, news: News | undefined, n: Num | undefined): string {
  const { card } = v, fact = v.facts.find((f) => f.id === 'opening'), where = placed(v), withState = (text: string) => (text.includes(` in ${v.stateName}`) ? text : /^['’]/.test(text.split(card.name)[1] ?? '') ? `${where}. ${text.replace(`${card.name}’s`, 'its').replace(`${card.name}'s`, 'its').replace(`${card.name}’`, 'its')}` : text.replace(card.name, () => where)).replace(/(?<=[a-z] )(?<![Tt]he )(?=(?:Town|Village|City) of )/, 'the ');
  /* "Boise. Approved spending, fiscal year 2027: $1.2 billion" goes the other way around, because the number is the news. */
  const [answer, about] = news ? [whole(news.answer.replaceAll('**', '')), news.question.startsWith(`${card.name}. `) ? news.question.slice(card.name.length + 2) : ''] : ['', ''];
  const says = news ? (!about ? withState(`${news.question} ${answer}`) : /^(?:\$|[\d.,]+%)/.test(answer) ? `${where}: ${answer} ${whole(about.replace(/:$/, ''))}` : `${where}: ${about} ${answer}`)
    : n?.id === 'water' ? withState(dated(n).replace('its water system', `the water system of ${card.name}`)) : n ? withState(`${n.question} ${dated(n)}`) : fact ? withState(fact.say) : `${upper(where)}: what is here, and what its own records would add.`;
  const tells = topics(v), beside = numbers(card, v.facts, v.does).some((x) => x.other) || !!news?.peers, county = card.kind === 'county' ? '' : v.counties[0]?.name;
  const more = [beside && tells.length > 1 && `See its ${list(tells)}, beside places like it.`, beside && 'See it beside places like it.', !tells.length && 'Nobody has added its own records yet.', county && `See who else serves ${county}.`].filter((x) => x && says.length + x.length < LONGEST)[0];
  if (more) return `${says} ${more}`;
  /* Whole sentences from the front, as many as are shown. */
  const all = sentences(says), fits = all.map((_, i) => all.slice(0, all.length - i).join(' ')).find((x) => x.length <= LONGEST);
  return fits && !fits.endsWith('?') ? fits : says;
}

export function slots(v: View, near: Near): Slots {
  const { card, news: [news] } = v, county = card.kind === 'county' ? card.name : v.counties[0]?.name ?? '';
  const shot = news?.picture ? `<div class="shot">${news.picture}</div>` : news?.peers ? `<div class="shot">${stand(v, news, news.peers)}</div>` : '';
  const beside = v.others.filter((o) => o.kind === card.kind), around = map(v, near), lit = card.lit > 0;
  const n = leads0(v), first = opens(v), nums = three(v);
  return withThe(card.name, {
    title: titled(v), description: described(v, news, n),
    ground: lit ? '' : 'night', name: esc(card.name), notice: '',
    trail: trail(card, v.stateName, v.counties, beside, `${PLURAL[card.kind] ?? 'Others'} in ${county}`),
    headline: headline(v), lede: lede(v), around: lit ? shot || around : nums, acts: acts(v), numbers: lit && nums ? `<h2 class="qa l"><span class="q">What else would you tell a neighbor?</span></h2>${nums}` : '',
    compare: bars(v), rest: lit ? '' : rest(v), asking: heading(v), squares: twelve(v, v.held, near.files), credit: credit(v),
    examples: lit ? '' : near.examples?.[(card.population ?? 0) < SMALL && (card.kind === 'city' || card.kind === 'town') ? 'small' : 'large'] ?? '',
    national: lit ? rest(v) : '', leads: leads(card), other: `${around && (shot || !lit) ? `<div class="spot-map">${around}</div>` : ''}${others(v.others, county, spans(v))}`,
  });
}

/** When the database can't be reached. The name comes from the registry, and the page says what is wrong. */
export function nameOnly(id: string, registered: string, stateName: string): Slots {
  const name = called(registered), card = { id, name, kind: 'city', state: id.split('/')[0], county: '', population: null, website: '', squares: {}, leads: [], lit: 0 } as Card, where = stateName && stateName !== name ? `${name}, ${stateName}` : name;
  return {
    title: where, description: `The numbers of ${where}, beside places like it.`, name: esc(name), ground: 'night', asking: '', notice: 'The numbers for this place are not available right now. Please try again in a few minutes.',
    trail: trail(card, stateName, [], [], ''), headline: qa(`What is known about ${where}?`, 'We can’t show it right now.'), lede: '', around: '', acts: '', numbers: '', compare: '', rest: '', squares: '', credit: '', examples: '', national: '', leads: '', other: '',
  };
}
