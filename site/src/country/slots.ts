/* The parts of a place's page, as finished HTML. The template in src/pages/_place.astro has one element for
   each, marked data-place="…". An empty part means the element goes away. No Node, no Astro and no database
   here, because the Worker runs this too. */
import { order, record, thing } from './records.ts';
import { credit, heading, marks, twelve, wanted } from './twelve.ts';
import type { Card, Fact, Kind, Named, News, Other, RecordId, Square, View } from './types.ts';
import { called, esc, full, inWords, its, lead, list, marked, month, noun, num, TAKES } from './words.ts';
import { within, type Near, type Peers } from './view.ts';

export const REPO = 'https://github.com/pejmanjohn/civic-agent';
/** `around` stands beside the headline: the map, or the picture of the news. `acts` is what to do there. */
export type Slots = Record<'title' | 'description' | 'ground' | 'name' | 'trail' | 'headline' | 'lede' | 'notice' | 'around' | 'acts' | 'asking' | 'squares' | 'credit' | 'examples' | 'compare' | 'national' | 'leads' | 'other', string>;

const qa = (q: string, a: string) => `<span class="q">${esc(q)}</span> <span class="a">${marked(a)}</span>`;
const link = (id: string, name: string, cls = '') => `<a href="/${esc(id)}"${cls && ` class="${cls}"`}>${esc(name)}</a>`;
const web = (url: string) => (/^https?:\/\//.test(url) ? esc(url) : '#');

/* ---------- where am I ---------- */

const MENU = 14;
/** Up by the names, sideways by the menu on the last one. */
export function trail(card: Card, stateName: string, counties: Named[], beside: Named[], heading: string): string {
  const up = [card.id === 'us' ? '' : '<li><a href="/"><span class="long">United States</span><span class="brief">U.S.</span></a></li>', card.kind === 'state' || card.kind === 'tribe' || card.kind === 'country' ? '' : `<li>${link(card.state, stateName)}</li>`,
    ...(card.kind === 'county' ? [] : counties.slice(0, 1).map((c) => `<li>${link(c.id, c.name).replace(/( (?:County|Parish|Borough))<\/a>/, c.name.startsWith(`${card.name} `) ? '$1</a>' : '<span class="long">$1</span></a>')}</li>`))];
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
  const cut = /(?<!\b[A-Z])[.!?](?=\s+[A-Z0-9])/.exec(f.say), end = cut ? cut.index + 1 : f.say.length, first = f.say.slice(0, end);
  const [then, other] = against(f, f.say.slice(end).trim(), name);
  return `<div><p class="qa s"><span class="q">${esc(f.question)}</span> <span class="a">${blueIn(esc(first), esc(f.short))}</span></p>${other}${then ? `<p class="then">${esc(then)}</p>` : ''}<p class="note"><a href="${web(f.url)}">${esc(f.by)}</a></p></div>`;
}

/* The sentence a page without records opens with, from engine/opening.py. When it is about a year, the year stands under it. */
const YEAR = / in the year ending (\w+ \d{4})(?=[.,])/;
const opens = (v: View) => (v.news.length || v.edge ? undefined : v.facts.find((f) => f.id === 'opening'));
function headline(v: View): string {
  const { card, news: [news] } = v, first = opens(v);
  if (news) return qa(news.question, lead(news.answer)[0]);
  if (first) return `<span class="q">${esc(first.question)}</span> <span class="a">${blueIn(esc(lead(first.say)[0].replace(YEAR, '')), esc(first.short))}</span>`;
  if (card.kind === 'tribe') return qa(`What can you look up about ${card.name}?`, 'Nothing here yet.');
  return qa(`Can you look up what ${card.name} does with your money?`, v.edge ? `Not yet. The lights stop at ${v.edge}.` : `Not yet. Nobody has added ${card.name.length > 16 ? 'it' : card.name}.`);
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
  const n = v.neighbor, { card, news: [news] } = v;
  if (news) return `${lead(news.answer)[1] && `${marked(lead(news.answer)[1])} `}From <a href="${esc(news.href)}">${esc(news.title)}</a>.${news.printed ? `</p><p class="known">${news.printed}` : ''}`;
  const first = opens(v);
  if (first) {
    const year = YEAR.exec(lead(first.say)[0])?.[1], own = first.add && card.squares[first.add as RecordId] ? ` ${esc(its(card.name))} own ${thing(first.add as RecordId)} would say. <b>Nobody has added ${/s$|and/.test(thing(first.add as RecordId)) ? 'them' : 'it'} yet.</b>` : '';
    return `${[year && `That was in the year ending ${year}.`, lead(first.say)[1], first.beside].filter(Boolean).map((x) => esc(x as string)).join(' ')} <a class="from-whom" href="${web(first.url)}">${esc(first.by)}</a>${first.unknown ? `</p><p class="dek">What we can’t tell you: ${esc(first.unknown.replace(/^./, (c) => c.toLowerCase()))}${own}` : ''}`;
  }
  if (card.kind === 'tribe') return 'A tribe is a government of its own, and it decides what to publish. If its records are public, an AI agent can bring them here, with somebody who knows them.';
  const start = 'Its records are public. They are scattered, and hard to read.', what = esc(noun(card, v.does));
  return n && v.edge ? `${start} ${v.edge === 'the river' ? 'Across the river' : 'Just over the line'}, anyone in ${link(n.id, `${n.name}, ${n.stateName}`)} can look up ${n.spends ? `what their ${what} spends` : `some of what their ${what} does`}. Here, you could be the one who starts it.` : start;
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

const SHOWN = 6;
const national = (v: View) => {
  const site = v.card.website ? `<p class="links"><a class="more" href="${web(v.card.website)}">${esc(its(v.card.name))} own website</a></p>` : '';
  const facts = v.facts.filter((f) => f.id !== 'opening');
  if (!facts.length) return `<h2 class="qa l"><span class="q">What do national records say?</span> <span class="a">Nothing about ${esc(v.card.name)}.</span></h2><p class="dek">Only its own records can tell you what it does.</p>${site}`;
  return `<h2 class="qa l"><span class="q">What do national records say?</span> <span class="a">A few numbers, some of them old.</span></h2><div class="basics">${facts.slice(0, SHOWN).map((f) => said(f, v.card.name)).join('')}</div>${facts.length > SHOWN ? `<details class="more-basics"><summary>${facts.length - SHOWN} more</summary><div class="basics">${facts.slice(SHOWN).map((f) => said(f, v.card.name)).join('')}</div></details>` : ''}<p class="dek">These come from surveys that ask every place the same few questions. They can’t tell you how somebody voted, who got a contract or what changed last month. Only ${esc(its(v.card.name))} own records can.</p>${site}`;
};

const PLURAL: Partial<Record<Kind, string>> = { city: 'Cities and towns', town: 'Towns', county: 'Counties', school: 'School districts', district: 'Districts' };
/** What to do under the headline: light it up when nothing is here, and see which of the twelve are missing. */
const acts = (v: Pick<View, 'card' | 'does' | 'facts'>) => `<div class="acts">${v.card.lit ? '' : `<a class="btn lamp" href="#twelve" data-open="${wanted(v) ?? ''}">Light up ${esc(v.card.name.length > 22 ? `this ${noun(v.card, v.does)}` : v.card.name)}</a><span class="note">${TAKES}</span>`}${marks(v.card)}</div>`;

export function slots(v: View, near: Near): Slots {
  const { card, news: [news] } = v, where = full(card, v.stateName), county = card.kind === 'county' ? card.name : v.counties[0]?.name ?? '';
  const shot = news?.picture ? `<div class="shot">${news.picture}</div>` : news?.peers ? `<div class="shot">${stand(v, news, news.peers)}</div>` : '';
  const beside = v.others.filter((o) => o.kind === card.kind), around = map(v, near), lit = card.lit > 0;
  const fact = v.facts.find((f) => ['opening', 'police', 'per-student', 'spending'].includes(f.id))?.say.split(/(?<=[.])\s/)[0];
  return {
    title: `${where}: what is known and what is missing`,
    description: news ? `${news.question} ${news.answer.replaceAll('**', '')} From the official record of ${where}.` : `${fact || `Nobody has opened ${its(card.name)} records yet.`} See what national records say about ${where}, what is missing, and how to add it.`,
    ground: lit ? '' : 'night', name: esc(card.name), notice: '',
    trail: trail(card, v.stateName, v.counties, beside, `${PLURAL[card.kind] ?? 'Others'} in ${county}`),
    headline: headline(v), lede: lede(v), around: shot || around, acts: acts(v),
    compare: bars(v), asking: heading(v), squares: twelve(v, v.held, near.files), credit: credit(v),
    examples: lit ? '' : (near.examples ?? '').replaceAll('{place}', esc(card.name)),
    national: national(v), leads: leads(card), other: `${shot && around ? `<div class="spot-map">${around}</div>` : ''}${others(v.others, county, spans(v))}`,
  };
}

/** When the database can't be reached. The name comes from the registry, and the page says what is wrong. */
export function nameOnly(id: string, registered: string, stateName: string): Slots {
  const name = called(registered), card = { id, name, kind: 'city', state: id.split('/')[0], county: '', population: null, website: '', squares: {}, leads: [], lit: 0 } as Card, where = stateName && stateName !== name ? `${name}, ${stateName}` : name;
  return {
    title: where, description: `Public records for ${where}: what is known and what is missing.`, name: esc(name), ground: 'night', asking: '', notice: 'The numbers for this place are not available right now. Please try again in a few minutes.',
    trail: trail(card, stateName, [], [], ''), headline: qa(`What is known about ${where}?`, 'We can’t show it right now.'), lede: '', around: '', acts: '', compare: '', squares: '', credit: '', examples: '', national: '', leads: '', other: '',
  };
}
