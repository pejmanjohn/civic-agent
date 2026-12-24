/* The parts of a place's page, as finished HTML. The template in src/pages/_place.astro has one element for
   each, marked data-place="…". An empty part means the element goes away. No Node, no Astro and no database
   here, because the Worker runs this too. */
import { firstFor, order, record, rows, thing } from './records.ts';
import type { Card, Fact, Held, Kind, Named, News, Other, RecordId, Square, View } from './types.ts';
import { AGENT, called, esc, full, inWords, its, lead, list, marked, month, noun, num, promptFor, TAKES, upper } from './words.ts';
import { within, type Near, type Peers } from './view.ts';

export const REPO = 'https://github.com/pejmanjohn/civic-agent';
/** `around` stands beside the headline: the map, or the picture of the news. `ask` is how to add the first record. */
export type Slots = Record<'title' | 'description' | 'ground' | 'name' | 'trail' | 'headline' | 'lede' | 'notice' | 'around' | 'ask' | 'compare' | 'asking' | 'squares' | 'prompt' | 'examples' | 'national' | 'leads' | 'other', string>;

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

/** What a record says about itself, in words. */
export function status(s: Square, name: string): string {
  if (s.own === 'loaded') return `From ${its(name)} own records${s.first_period ? `, ${span(year(s.first_period), year(s.last_period!))}` : ''}`;
  if (s.own === 'link') return 'We have the link. Nobody has added what is in it';
  return s.elsewhere ? 'Somebody else does this' : 'Missing';
}
const span = (a: string, b: string) => (a === b ? a : `${a} to ${b}`);
/** "2024" from FY2024, 2023-24 or 2026-03. */
const year = (period: string) => { const [, a, b] = /(\d{4})(?:-(\d{2})$)?/.exec(period) ?? []; return b && Number(b) === (Number(a) + 1) % 100 ? a.slice(0, 2) + b : a ?? period; };

/** The question a missing record asks, when the first one in records/ does not suit this kind of government. */
const ASKS: Partial<Record<Kind, Partial<Record<RecordId, number>>>> = {
  state: { spending: 2, services: 1, results: 1 }, county: { services: 1 }, city: { services: 1 }, town: { spending: 2, services: 1 },
  school: { spending: 1, results: 1 }, district: { spending: 2, services: 1 }, tribe: { services: 1 },
};
/** Questions of their own, for governments that none of the ones in records/ suit. Not every state has a property tax. */
const OWN: Partial<Record<Kind, Partial<Record<RecordId, string>>>> = {
  state: { taxes: 'Which taxes bring in the most in {place}?', spending: 'What does {place} spend the most on?', services: 'Which roads did {place} repair?' },
};
/** What national records already say on the page. A record must not ask for it again. */
const ANSWERED: Record<string, RegExp> = { police: /police/, 'per-student': /per student/, 'property-tax': /property tax/, debt: /owe/, students: /students attend/, graduation: /graduated/, water: /drinking water/ };
/** What a kind of government doesn't do, so nobody asks a school district about its roads. */
const NOT_THEIRS: Partial<Record<Kind, RegExp>> = { state: /emergency|police/, county: /student/, city: /student/, town: /student/, school: /police|roads|buses|emergency|drinking/, district: /police|student|emergency/ };
const answered = (facts: Fact[]) => facts.flatMap((f) => ANSWERED[f.id] ?? []);
function asks(r: RecordId, kind: Kind, name: string, facts: Fact[]): string {
  const mine = OWN[kind]?.[r];
  if (mine) return mine.replaceAll('{place}', name);
  const all = record(r).opens, first = ASKS[kind]?.[r] ?? 0, order = [all[first], ...all.filter((_, i) => i !== first)], known = [...answered(facts), NOT_THEIRS[kind] ?? /^$/];
  return (order.find((q) => !known.some((k) => k.test(q))) ?? record(r).question).replaceAll('{place}', name);
}

/** What a national survey says about a record that is missing. It stands there in quiet type, because the record itself is still missing. */
const QUIET = ['police', 'per-student', 'property-tax', 'staff', 'graduation', 'spending', 'debt', 'voted', 'crime', 'students'];
function nationally(r: RecordId, facts: Fact[]): string {
  const f = facts.filter((x) => x.record === r && QUIET.includes(x.id)).sort((a, b) => QUIET.indexOf(a.id) - QUIET.indexOf(b.id))[0];
  return f ? `<span class="nat"><b>Known already:</b> ${esc(f.short)} ${esc(f.label)}, says the ${esc(f.by)}.</span>` : '';
}

/** The twelve kinds of record. A missing one is a question. One that is here holds its answer. With `pick`, a missing one is a button that writes the prompt. */
export function wall(card: Card, name: string, filled: Partial<Record<RecordId, Held>>, pick: boolean, facts: Fact[] = []): string {
  return rows.map((row) => {
    const mine = row.records.filter((r) => card.squares[r]);
    if (!mine.length) return '';
    return `<div class="wall-row"><h3>${esc(row.question)}</h3><ul>${mine.map((id) => {
      const r = record(id), s = card.squares[id]!, got = filled[id], loaded = s.own === 'loaded', top = `<span class="top"><b>${esc(r.name)}</b><span>${loaded ? 'Here' : 'Missing'}</span></span>`;
      if (loaded) return `<li class="sq in" data-record="${id}"><a href="${esc(got!.href)}">${top}<span class="say">${qa(got!.question, got!.answer)}</span><span class="foot">${esc(status(s, name))}</span></a></li>`;
      const inside = `${top}<span class="say"><span class="q">${esc(asks(id, card.kind, name, facts))}</span></span>${nationally(id, facts)}<span class="foot">${s.own === 'link' || s.elsewhere ? `${esc(status(s, name))}.` : `Look for ${esc(list(r.look_for.slice(0, 2).map((l) => l.name.toLowerCase())))}.`}</span>`;
      return pick ? `<li class="sq" data-record="${id}"><button type="button" aria-pressed="false" data-pick="${esc(r.name)}">${inside}</button></li>` : `<li class="sq" data-record="${id}"><a href="/records/${id}">${inside}</a></li>`;
    }).join('')}</ul></div>`;
  }).join('');
}

/** "Boise’s budget. Eleven records are missing." */
export function hereIs(card: Pick<Card, 'name' | 'squares'>, whose = its(card.name)): string {
  const all = order.filter((r) => card.squares[r]), here = all.filter((r) => card.squares[r]!.own === 'loaded'), gone = all.length - here.length;
  const has = here.length > 4 ? `${upper(inWords(here.length))} of ${its(card.name)} ${inWords(all.length)} records` : `${whose} ${list(here.map(thing))}`;
  return `${has}. ${!gone ? 'Nothing is missing.' : gone === 1 ? 'One record is missing.' : `${upper(inWords(gone))} records are missing.`}`;
}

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
export function others(all: Other[], county: string): string {
  if (!all.length) return '';
  const left = new Set(all), groups = GROUPS.map(([name, fits]) => { const mine = [...left].filter(fits); mine.forEach((p) => left.delete(p)); return { name, mine }; }).filter((g) => g.mine.length);
  const item = (p: Other) => `<li>${link(p.id, p.name)}</li>`;
  return `<h2 class="qa l"><span class="q">Who else decides things here?</span> <span class="a"><span class="n">${all.length.toLocaleString('en-US')}</span> ${all.length === 1 ? 'other' : 'others'} in ${esc(county)}.</span></h2>
<p class="dek">Roads, water, schools and jails often belong to somebody else. If a record is not here, one of these may have it.</p>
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
  const cut = /[.!?](?=\s+[A-Z0-9])/.exec(f.say), end = cut ? cut.index + 1 : f.say.length, first = f.say.slice(0, end);
  const [then, other] = against(f, f.say.slice(end).trim(), name);
  return `<div><p class="qa s"><span class="q">${esc(f.question)}</span> <span class="a">${esc(first).replace(esc(f.short), (x) => `<span class="n">${x}</span>`)}</span></p>${other}${then ? `<p class="then">${esc(then)}</p>` : ''}<p class="note"><a href="${web(f.url)}">${esc(f.by)}</a></p></div>`;
}

function headline(v: View): string {
  const { card, news: [news] } = v;
  if (news) return qa(news.question, lead(news.answer)[0]);
  if (card.kind === 'tribe') return qa(`What can you look up about ${card.name}?`, 'Nothing here yet.');
  return qa(`Can you look up what ${card.name} does with your money?`, v.edge ? `Not yet. The lights stop at ${v.edge}.` : `Not yet. Nobody has added ${card.name}.`);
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
  if (news) return `${lead(news.answer)[1] && `${marked(lead(news.answer)[1])} `}From <a href="${esc(news.href)}">${esc(news.title)}</a>.${news.printed ? ` ${news.printed}` : ''}`;
  if (card.kind === 'tribe') return 'A tribe is a government of its own, and it decides what to publish. If its records are public, an AI agent can bring them here, with somebody who knows them.';
  const start = 'Its records are public. They are scattered, and hard to read.', what = esc(noun(card, v.does));
  return n && v.edge ? `${start} ${v.edge === 'the river' ? 'Across the river' : 'Just over the line'}, anyone in ${link(n.id, `${n.name}, ${n.stateName}`)} can look up ${n.spends ? `what their ${what} spends` : `some of what their ${what} does`}. Here, you could be the one who starts it.` : start;
}
/** Three good ones to begin with, for this kind of government. They say where to look, and pick their record. */
export function firsts({ card, does, facts }: Pick<View, 'card' | 'does' | 'facts'>): string {
  const known = answered(facts), seen = new Set<string>();
  const three = firstFor(card.kind, does).filter((f) => card.squares[f.record] && card.squares[f.record]!.own !== 'loaded' && !known.some((k) => k.test(f.asks)) && !seen.has(f.record) && seen.add(f.record)).slice(0, 3);
  return three.length ? `<ol class="firsts">${three.map((f) => `<li><button type="button" aria-pressed="false" data-pick="${esc(record(f.record).name)}"><b>${esc(record(f.record).name)}</b><span class="qa s"><span class="q">${esc(f.asks.replaceAll('{place}', card.name))}</span></span><span class="look">${esc(f.look)}</span></button></li>`).join('')}</ol>` : '';
}
const asking = (v: View) => (v.card.lit
  ? `<h2 class="qa l"><span class="q">What is here?</span> <span class="a">${esc(hereIs(v.card))}</span></h2><p class="dek">Know where one of the others is? Pick it, and the line below asks for it.</p>${firsts(v) && `<p class="give">Good ones to add next</p>${firsts(v)}`}`
  : `<h2 class="qa l"><span class="q">Which question would you ask first?</span> <span class="a">Good places to start:</span></h2><p class="dek">Pick one, and the line below asks for it. One is enough to begin.</p>${firsts(v)}<p class="give">Or any of these. All ${inWords(Object.keys(v.card.squares).length)} records are missing.</p>`);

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
  if (!v.facts.length) return `<h2 class="qa l"><span class="q">What do national records say?</span> <span class="a">Nothing about ${esc(v.card.name)}.</span></h2><p class="dek">Only its own records can tell you what it does.</p>${site}`;
  return `<h2 class="qa l"><span class="q">What do national records say?</span> <span class="a">A few numbers, some of them old.</span></h2><div class="basics">${v.facts.slice(0, SHOWN).map((f) => said(f, v.card.name)).join('')}</div>${v.facts.length > SHOWN ? `<details class="more-basics"><summary>${v.facts.length - SHOWN} more</summary><div class="basics">${v.facts.slice(SHOWN).map((f) => said(f, v.card.name)).join('')}</div></details>` : ''}<p class="dek">These come from surveys that ask every place the same few questions. They can’t tell you how somebody voted, who got a contract or what changed last month. Only ${esc(its(v.card.name))} own records can.</p>${site}`;
};

const PLURAL: Partial<Record<Kind, string>> = { city: 'Cities and towns', town: 'Towns', county: 'Counties', school: 'School districts', district: 'Districts' };
/** A line to copy. On a phone, where no agent runs, it is sent to a computer instead. */
export const line = (text: string, id: string) => `<div class="handoff"><pre id="${id}" tabindex="0">${esc(text)}</pre><button type="button" data-copy="#${id}"><span data-words>Copy</span></button><button type="button" class="far" data-send="#${id}"><span data-words>Send this line to my computer</span></button></div>`;
/** The easy way first, for somebody who knows where the record is and has no agent. */
export const ask = (card: Pick<Card, 'id' | 'name'>, where: string) => `<div class="easy"><p class="give">Know where ${esc(card.name)} posts its budget?</p><p><a class="btn" href="${REPO}/issues/new?template=link.yml&amp;place=${esc(encodeURIComponent(card.id))}">Send the link</a> <span class="note">Opens a form on GitHub, which needs a free account.</span></p></div>
<p class="give">Or light up ${esc(card.name)}. Paste this line into an AI agent.</p>${line(promptFor(where), 'prompt')}<p class="note">${TAKES} ${AGENT} <a href="/build">What happens next?</a></p>`;

export function slots(v: View, near: Near): Slots {
  const { card, news: [news] } = v, where = full(card, v.stateName), county = card.kind === 'county' ? card.name : v.counties[0]?.name ?? '';
  const shot = news?.picture ? `<div class="shot">${news.picture}</div>` : news?.peers ? `<div class="shot">${stand(v, news, news.peers)}</div>` : '';
  const beside = v.others.filter((o) => o.kind === card.kind), around = map(v, near), lit = card.lit > 0;
  const fact = v.facts.find((f) => f.id === 'police' || f.id === 'per-student' || f.id === 'spending')?.say.split(/(?<=[.])\s/)[0];
  return {
    title: `${where}: what is known and what is missing`,
    description: news ? `${news.question} ${news.answer.replaceAll('**', '')} From the official record of ${where}.` : `${fact || `Nobody has opened ${its(card.name)} records yet.`} See what national records say about ${where}, what is missing, and how to add it.`,
    ground: lit ? '' : 'night', name: esc(card.name), notice: '',
    trail: trail(card, v.stateName, v.counties, beside, `${PLURAL[card.kind] ?? 'Others'} in ${county}`),
    headline: headline(v), lede: lede(v), around: shot || around, ask: lit ? '' : ask(card, where), prompt: esc(promptFor(where, lit)),
    compare: bars(v), asking: asking(v), squares: wall(card, card.name, v.held, true, v.facts),
    examples: lit ? '' : (near.examples ?? '').replaceAll('{place}', esc(card.name)),
    national: national(v), leads: leads(card), other: `${shot && around ? `<div class="spot-map">${around}</div>` : ''}${others(v.others, county)}`,
  };
}

/** When the database can't be reached. The name comes from the registry, and the page says what is wrong. */
export function nameOnly(id: string, registered: string, stateName: string): Slots {
  const name = called(registered), card = { id, name, kind: 'city', state: id.split('/')[0], county: '', population: null, website: '', squares: {}, leads: [], lit: 0 } as Card, where = stateName && stateName !== name ? `${name}, ${stateName}` : name;
  return {
    title: where, description: `Public records for ${where}: what is known and what is missing.`, name: esc(name), ground: 'night', asking: '', notice: 'The numbers for this place are not available right now. Please try again in a few minutes.',
    trail: trail(card, stateName, [], [], ''), headline: qa(`What is known about ${where}?`, 'We can’t show it right now.'), lede: '', around: '', ask: ask(card, where), prompt: esc(promptFor(where)), compare: '', squares: '', examples: '', national: '', leads: '', other: '',
  };
}
