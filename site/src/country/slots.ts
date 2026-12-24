/* The parts of a place's page, as finished HTML. The template in src/pages/_place.astro has one element for
   each, marked data-place="…". An empty part means the element goes away. No Node, no Astro and no database
   here, because the Worker runs this too. */
import { firstFor, order, record, rows } from './records.ts';
import type { Card, Fact, Held, Kind, Named, Other, RecordId, Square, View } from './types.ts';
import { esc, full, its, list, marked, month, noun, promptFor } from './words.ts';
import { within, type Near } from './view.ts';

export const REPO = 'https://github.com/pejmanjohn/civic-agent';
export type Slots = Record<'title' | 'description' | 'ground' | 'name' | 'trail' | 'headline' | 'lede' | 'notice' | 'map' | 'prompt' | 'send' | 'point' | 'compare' | 'neighbor' | 'asking' | 'squares' | 'national' | 'leads' | 'other', string>;

const qa = (q: string, a: string) => `<span class="q">${esc(q)}</span> <span class="a">${marked(a)}</span>`;
const link = (id: string, name: string, cls = '') => `<a href="/${esc(id)}"${cls && ` class="${cls}"`}>${esc(name)}</a>`;
const web = (url: string) => (/^https?:\/\//.test(url) ? esc(url) : '#');

/* ---------- where am I ---------- */

const MENU = 14;
/** Up by the names, sideways by the menu on the last one. */
export function trail(card: Card, stateName: string, counties: Named[], beside: Named[], heading: string): string {
  const up = [card.id === 'us' ? '' : '<li><a href="/"><span class="long">United States</span><span class="brief">U.S.</span></a></li>', card.kind === 'state' || card.kind === 'tribe' || card.kind === 'country' ? '' : `<li>${link(card.state, stateName)}</li>`,
    ...(card.kind === 'county' ? [] : counties.slice(0, 1).map((c) => `<li>${link(c.id, c.name).replace(/( (?:County|Parish|Borough))<\/a>/, '<span class="long">$1</span></a>')}</li>`))];
  const here = beside.length ? `<details class="hop"><summary aria-current="page">${esc(card.name)}</summary><div class="hop-list"><p>${esc(heading)}</p><ul>${beside.slice(0, MENU).map((p) => `<li>${link(p.id, p.name)}</li>`).join('')}</ul></div></details>` : `<span aria-current="page">${esc(card.name)}</span>`;
  return `<ol>${up.join('')}<li class="here">${here}</li></ol>`;
}

/* ---------- the twelve squares ---------- */

/** What a square says about itself, in words. */
export function status(s: Square, name: string): string {
  if (s.own === 'loaded') return `From ${its(name)} own records${s.first_period ? `, ${span(year(s.first_period), year(s.last_period!))}` : ''}`;
  if (s.own === 'link') return 'We have the link. Nobody has added what is in it';
  return s.elsewhere ? 'Somebody else does this' : 'Not here yet';
}
const span = (a: string, b: string) => (a === b ? a : `${a} to ${b}`);
/** "2024" from FY2024, 2023-24 or 2026-03. */
const year = (period: string) => { const [, a, b] = /(\d{4})(?:-(\d{2})$)?/.exec(period) ?? []; return b && Number(b) === (Number(a) + 1) % 100 ? a.slice(0, 2) + b : a ?? period; };

/** The question a dark square asks, when the first one in records/ does not suit this kind of government. */
const ASKS: Partial<Record<Kind, Partial<Record<RecordId, number>>>> = {
  state: { spending: 2, services: 1, results: 1 }, county: { services: 1 }, city: { services: 1 }, town: { spending: 2, services: 1 },
  school: { spending: 1, results: 1 }, district: { spending: 2, services: 1 }, tribe: { services: 1 },
};
/** What national records already say on the page. A square must not ask for it again. */
const ANSWERED: Record<string, RegExp> = { police: /police/, 'per-student': /per student/, 'property-tax': /property tax/, debt: /owe/, students: /students attend/, graduation: /graduated/, water: /drinking water/ };
/** What a kind of government doesn't do, so nobody asks a school district about its roads. */
const NOT_THEIRS: Partial<Record<Kind, RegExp>> = { state: /emergency|police/, county: /student/, city: /student/, town: /student/, school: /police|roads|buses|emergency|drinking/, district: /police|student|emergency/ };
const answered = (facts: Fact[]) => facts.flatMap((f) => ANSWERED[f.id] ?? []);
function asks(r: RecordId, kind: Kind, name: string, facts: Fact[]): string {
  const all = record(r).opens, first = ASKS[kind]?.[r] ?? 0, order = [all[first], ...all.filter((_, i) => i !== first)], known = [...answered(facts), NOT_THEIRS[kind] ?? /^$/];
  return (order.find((q) => !known.some((k) => k.test(q))) ?? record(r).question).replaceAll('{place}', name);
}

/** The wall. An empty square is a question. A filled one holds its answer. With `pick`, an empty one is a button that writes the prompt. */
export function wall(card: Card, name: string, filled: Partial<Record<RecordId, Held>>, pick: boolean, facts: Fact[] = []): string {
  return rows.map((row) => {
    const mine = row.records.filter((r) => card.squares[r]);
    if (!mine.length) return '';
    return `<div class="wall-row"><h3>${esc(row.question)}</h3><ul>${mine.map((id) => {
      const r = record(id), s = card.squares[id]!, got = filled[id], loaded = s.own === 'loaded';
      const top = `<span class="top"><b>${esc(r.name)}</b>${loaded ? '<span>On</span>' : ''}</span>`;
      if (loaded) return `<li class="sq in" data-record="${id}"><a href="${esc(got!.href)}">${top}<span class="say">${qa(got!.question, got!.answer)}</span><span class="foot">${esc(status(s, name))}</span></a></li>`;
      const ask = `<span class="say"><span class="q">${esc(asks(id, card.kind, name, facts))}</span></span>`, foot = `<span class="foot">${s.own === 'link' || s.elsewhere ? `${esc(status(s, name))}.` : `Not here yet. Look for ${esc(list(r.look_for.slice(0, 2).map((l) => l.name.toLowerCase())))}.`}</span>`;
      return pick ? `<li class="sq" data-record="${id}"><button type="button" aria-pressed="false" data-pick="${esc(r.name)}">${top}${ask}${foot}</button></li>` : `<li class="sq" data-record="${id}"><a href="/records/${id}">${top}${ask}${foot}</a></li>`;
    }).join('')}</ul></div>`;
  }).join('');
}

/** The same twelve squares as a small mark, for lists. */
export function mark(card: Pick<Card, 'squares'>): string {
  const cells = (fits: (s: Square) => boolean) => order.map((id, i) => { const s = card.squares[id]; return s && fits(s) ? `M${(i % 4) * 9 + 0.5} ${Math.floor(i / 4) * 9 + 0.5}h7v7h-7z` : ''; }).join('');
  const lit = cells((s) => s.own === 'loaded'), found = cells((s) => s.own === 'link');
  return `<svg class="mark12" viewBox="0 0 35 26" aria-hidden="true"><path d="${cells((s) => s.own !== 'loaded')}"/>${found && `<path class="half" d="${found}"/>`}${lit && `<path class="in" d="${lit}"/>`}</svg>`;
}
export const count = (card: Pick<Card, 'squares' | 'lit'>) => `${card.lit} of ${Object.keys(card.squares).length} squares`;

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
export function others(all: Other[], county: string, own: boolean): string {
  if (!all.length) return '';
  const left = new Set(all), groups = GROUPS.map(([name, fits]) => { const mine = [...left].filter(fits); mine.forEach((p) => left.delete(p)); return { name, mine }; }).filter((g) => g.mine.length);
  const item = (p: Other) => `<li>${link(p.id, p.name)}</li>`;
  return `<h2 class="qa l"><span class="q">Who else governs here?</span> <span class="a">${own ? '' : 'There are '}<span class="n">${all.length.toLocaleString('en-US')}</span> ${own ? '' : 'other '}governments in ${esc(county)}.</span></h2>
<p class="dek">Roads, water, schools and jails often belong to somebody else. If a record is not here, one of these may have it.</p>
<div class="bodies">${groups.map((g) => `<section><h3>${esc(g.name)}</h3><ul>${g.mine.slice(0, FEW).map(item).join('')}</ul>${g.mine.length > FEW ? `<details><summary>${g.mine.length - FEW} more</summary><ul>${g.mine.slice(FEW).map(item).join('')}</ul></details>` : ''}</section>`).join('')}</div>`;
}

/* ---------- the rest ---------- */

const BARS: Record<string, string> = { police: 'Police, for each resident', 'per-student': 'A year of school, for each student' };
/** Three plain numbers, for a place with nothing to compare. */
const shorts = (v: View) => (v.facts.length < 2 ? '' : `<h2>What national records say</h2><dl class="shorts">${v.facts.slice(0, 3).map((f) => `<div><dt>${esc(f.short)}</dt><dd>${esc(f.label)}</dd></div>`).join('')}</dl><p class="note">${[...new Set(v.facts.slice(0, 3).map((f) => f.by))].map(esc).join(', ')}. There is more further down.</p>`);
function bars(v: View): string {
  const fact = v.facts.find((f) => f.bars && f.bars.length > 1);
  if (!fact) return shorts(v);
  const all = fact.bars!, most = Math.max(...all.map((b) => b.value)), ends = [...new Set(all.map((b) => b.through))].sort();
  const row = (b: (typeof all)[number]) => `<li${b.id === v.card.id ? ' class="here"' : ''}><span class="who">${b.id === v.card.id ? esc(b.name) : link(b.id, b.name)}</span><span class="bar"><i style="width:${((b.value / most) * 100).toFixed(1)}%"></i><b>$${b.value.toLocaleString('en-US')}</b></span></li>`;
  return `<h2>${v.card.kind === 'county' && fact.id === 'police' ? 'Sheriff and police, for each resident' : BARS[fact.id] ?? esc(fact.question)}</h2><ul class="barlist">${all.slice().sort((a, b) => b.value - a.value).map(row).join('')}</ul>
<p class="note">${ends.length > 1 ? `Each place’s own year, ending between ${month(ends[0])} and ${month(ends.at(-1)!)}.` : `The year ending ${month(ends[0])}.`} <a href="${web(fact.url)}">${esc(fact.by)}</a>.</p>`;
}

/** The first sentence is the answer, with its number in blue. Whatever follows is plain text. */
export function said(f: Fact): string {
  const cut = /[.!?](?=\s+[A-Z0-9])/.exec(f.say), end = cut ? cut.index + 1 : f.say.length, first = f.say.slice(0, end);
  return `<div><p class="qa s"><span class="q">${esc(f.question)}</span> <span class="a">${esc(first).replace(esc(f.short), (x) => `<span class="n">${x}</span>`)}</span></p>${end < f.say.length ? `<p class="then">${esc(f.say.slice(end).trim())}</p>` : ''}<p class="note"><a href="${web(f.url)}">${esc(f.by)}</a></p></div>`;
}

function neighbor(v: View): string {
  const n = v.neighbor;
  if (!n?.said.length) return '';
  const whole = v.card.kind === 'state', same = n.state === v.card.state || whole, there = same ? n.name : `${n.name}, ${n.stateName}`, close = n.miles <= 150;
  const how = whole ? 'the nearest state with records' : v.edge === 'the river' ? 'across the river' : n.miles < 1 ? 'next door' : close ? `${n.miles} ${n.miles === 1 ? 'mile' : 'miles'} away` : 'about the same size';
  return `<h2 class="qa l"><span class="q">What would you know if ${esc(v.card.name)} had its records here?</span> <span class="a">What people in ${esc(n.name)} can look up.</span></h2>
<div class="pairs"><p class="hd l">${esc(v.card.name)}</p><p class="hd r">${link(n.id, there)}, ${how}</p>
${n.said.map((s) => `<div class="l"><p class="qa s"><span class="q">${esc(s.question.replaceAll(n.name, v.card.name))}</span></p><span class="noanswer" role="img" aria-label="No answer yet"></span></div><div class="r"><p class="who">${esc(there)}, ${how}</p><p class="qa s">${qa(s.question, s.answer)}</p></div>`).join('')}</div>`;
}

const lights = (n: number, of: number) => `**${n}** of its ${of} squares ${n === 1 ? 'is' : 'are'} on.`;

function headline(v: View): string {
  const { card } = v;
  if (card.lit) return qa(`What do you want to know about ${card.name}?`, lights(card.lit, Object.keys(card.squares).length));
  if (card.kind === 'tribe') return qa(`What can you look up about ${card.name}?`, 'Nothing here yet.');
  return qa(`Can you look up what ${card.name} does with your money?`, v.edge ? `Not yet. The lights stop at ${v.edge}.` : `Not yet. Nobody has added ${card.name}.`);
}
function lede(v: View): string {
  const n = v.neighbor, them = n && (n.state === v.card.state ? n.name : `${n.name}, ${n.stateName}`), names = order.filter((r) => v.card.squares[r]?.own === 'loaded').map((r) => record(r).name.toLowerCase());
  if (names.length) return `Here so far: ${esc(list(names))}, with links to where it came from. The rest is waiting, and you could add the next one.`;
  if (v.card.kind === 'tribe') return 'A tribe is a government of its own, and it decides what to publish. If its records are public, an AI agent can bring them here, with somebody who knows them.';
  const start = 'Its records are public. They are scattered, and hard to read.';
  if (n && v.edge) return `${start} ${v.edge === 'the river' ? 'Across the river' : 'Just over the line'}, anyone in <a href="/${esc(n.id)}">${esc(them!)}</a> can look up ${/spend/.test(n.said[0]?.question ?? '') ? `what their ${esc(noun(v.card))} spends` : `some of what their ${esc(noun(v.card))} does`}. Here, you could be the one who starts it.`;
  return `${start} An AI agent can do the reading. It needs somebody who knows ${esc(v.card.name)}, and that could be you.`;
}
/** Three good ones to begin with, for this kind of government. They say where to look, and pick their square. */
export function firsts({ card, does, facts }: Pick<View, 'card' | 'does' | 'facts'>): string {
  const known = answered(facts), seen = new Set<string>();
  const three = firstFor(card.kind, does).filter((f) => card.squares[f.record] && card.squares[f.record]!.own !== 'loaded' && !known.some((k) => k.test(f.asks)) && !seen.has(f.record) && seen.add(f.record)).slice(0, 3);
  return three.length ? `<ol class="firsts">${three.map((f) => `<li><button type="button" aria-pressed="false" data-pick="${esc(record(f.record).name)}"><b>${esc(record(f.record).name)}</b><span class="qa s"><span class="q">${esc(f.asks.replaceAll('{place}', card.name))}</span></span><span class="look">${esc(f.look)}</span></button></li>`).join('')}</ol>` : '';
}
const asking = (v: View) => (v.card.lit
  ? `<h2 class="qa l"><span class="q">What is here so far?</span> <span class="a">Open a yellow square, or pick one that is missing.</span></h2><p class="dek">Each square is one kind of public record. A yellow one is on, and opens what is here. Pick any other, and the words for your agent change with it.</p>${firsts(v) && `<p class="give">Good ones to add next</p>${firsts(v)}`}`
  : `<h2 class="qa l"><span class="q">Which question would you ask first?</span> <span class="a">Good places to start:</span></h2><p class="dek">Pick one, and the words for your agent change with it. One is enough to turn the light on.</p>${firsts(v)}<p class="give">Or any of these. Each square is one kind of public record, and none of them is here yet.</p>`);

function map(v: View, near: Near): string {
  if (!v.crop) return '';
  const spot = (lat: number, lon: number) => within(v.crop!, near.map, lon, lat);
  const n = v.edge && v.neighbor ? near.said[v.neighbor.id] : undefined, here = v.spot && spot(v.spot.lat, v.spot.lon), there = n && spot(n.lat, n.lon);
  /* Two names close together step apart, one up and one down. */
  const step = (p: [number, number], other?: [number, number]) => (other ? (p[1] <= other[1] ? ' up' : ' down') : '');
  const at = (p: [number, number], cls: string, name: string, says: string) => (p[0] > 2 && p[0] < 98 && p[1] > 2 && p[1] < 98 ? `<span class="pin ${cls}${p[0] > 58 ? ' flip' : ''}" style="left:${p[0]}%;top:${p[1]}%"><b>${esc(name)}</b>${says}</span>` : '');
  const [x, y, w, h] = v.crop, share = (n: number, of: number) => `${Math.round((n / of) * 1e4) / 100}%`;
  return `<div class="crop" style="aspect-ratio:${w}/${h}"><img src="/map/${v.card.state}.svg" alt="" style="width:${share(near.map.width, w)};left:-${share(x, w)};top:-${share(y, h)}"></div>${there && n ? at(there, `on${step(there, here)}`, n.name, 'On') : ''}${here ? at(here, `${v.card.lit ? 'on' : 'off'}${step(here, there)}`, v.card.name, v.card.lit ? `${v.card.lit} of ${Object.keys(v.card.squares).length} on` : 'Off') : ''}`;
}

const leads = (card: Card) => (card.leads.length ? `<h2 class="qa l"><span class="q">Where would your agent look?</span> <span class="a">Start with ${esc(its(card.name))} own pages.</span></h2><ul class="rows">${card.leads.map((l) => `<li><a href="${web(l.url)}" rel="nofollow">${esc(l.title)}</a> <span>${esc(l.record in card.squares ? record(l.record as RecordId).name : 'About the place')}</span></li>`).join('')}</ul><p class="note">Found by machine. Nobody has checked them.</p>` : '');

const SHOWN = 6;
const national = (v: View) => {
  const site = v.card.website ? `<p class="links"><a class="more" href="${web(v.card.website)}">${esc(its(v.card.name))} own website</a></p>` : '';
  if (!v.facts.length) return `<h2 class="qa l"><span class="q">What do national records say?</span> <span class="a">Nothing about ${esc(v.card.name)}.</span></h2><p class="dek">Only its own records can tell you what it does.</p>${site}`;
  return `<h2 class="qa l"><span class="q">What do national records say?</span> <span class="a">A few numbers, some of them old.</span></h2><div class="basics">${v.facts.slice(0, SHOWN).map(said).join('')}</div>${v.facts.length > SHOWN ? `<details class="more-basics"><summary>${v.facts.length - SHOWN} more</summary><div class="basics">${v.facts.slice(SHOWN).map(said).join('')}</div></details>` : ''}<p class="dek">These come from surveys that ask every place the same few questions. They can’t tell you how somebody voted, who got a contract or what changed last month. Only ${esc(its(v.card.name))} own records can.</p>${site}`;
};

const PLURAL: Partial<Record<Kind, string>> = { city: 'Cities and towns', town: 'Towns', county: 'Counties', school: 'School districts', district: 'Districts' };
/** Words for the button that sends the page to somebody. The script adds the address. */
const send = (where: string) => `<button class="btn" type="button" data-send="${esc(where)}"><span data-words>Send this to someone who can</span></button>`;
export const point = (card: Pick<Card, 'id' | 'name'>) => `<a href="${REPO}/issues/new?template=link.yml&amp;place=${esc(encodeURIComponent(card.id))}">Know where ${esc(card.name)} posts its budget? Point us to it</a>`;
export function slots(v: View, near: Near): Slots {
  const { card } = v, where = full(card, v.stateName), county = card.kind === 'county' ? card.name : v.counties[0]?.name ?? '';
  const beside = v.others.filter((o) => o.kind === card.kind);
  return {
    title: `${where}: what is known and what is missing`,
    description: `${card.lit ? `${Object.keys(v.held).length} of its ${Object.keys(card.squares).length} kinds of record ${card.lit === 1 ? 'is' : 'are'} here.` : v.facts.find((f) => f.id === 'police' || f.id === 'per-student' || f.id === 'spending')?.say.split(/(?<=[.])\s/)[0] || `Nobody has opened ${its(card.name)} records yet.`} See what national records say about ${where}, what is missing, and how to add it.`,
    ground: card.lit ? '' : 'night', name: esc(card.name), notice: '',
    trail: trail(card, v.stateName, v.counties, beside, `${PLURAL[card.kind] ?? 'Others'} in ${county}`),
    headline: headline(v), lede: lede(v), map: map(v, near), prompt: esc(promptFor(where, card.lit > 0)), send: send(where), point: point(card),
    compare: bars(v), neighbor: neighbor(v), asking: asking(v), squares: wall(card, card.name, v.held, true, v.facts),
    national: national(v), leads: leads(card), other: others(v.others, county, card.kind === 'county'),
  };
}

/** When the database can't be reached. The name comes from the registry, and the page says what is wrong. */
export function nameOnly(id: string, name: string, stateName: string): Slots {
  const card = { id, name, kind: 'city', state: id.split('/')[0], county: '', population: null, website: '', squares: {}, leads: [], lit: 0 } as Card, where = stateName && stateName !== name ? `${name}, ${stateName}` : name;
  return {
    title: where, description: `Public records for ${where}: what is known and what is missing.`, name: esc(name), ground: 'night', asking: '', notice: 'The numbers for this place are not available right now. Please try again in a few minutes.',
    trail: trail(card, stateName, [], [], ''), headline: qa(`What is known about ${where}?`, 'We can’t show it right now.'), lede: '', map: '', prompt: esc(promptFor(where)), send: send(where), point: point(card), compare: '', neighbor: '', squares: '', national: '', leads: '', other: '',
  };
}
