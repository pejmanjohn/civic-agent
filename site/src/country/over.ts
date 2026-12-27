/* Everybody who decides something at one address, or in one town: the shape the Worker sends, and the same as finished
   HTML. The address itself is never in it, except once, as the Census Bureau read it, in the reply to whoever typed it.
   No Node, no Astro and no database here. */
import { calmHtml } from './help.ts';
import { asItStands, SEEN } from './look.ts';
import { sendThis } from './send.ts';
import { REPO } from './slots.ts';
import { COUNTRY, esc, inWords, list, marked, num, upper } from './words.ts';

type Kind = 'tribe' | 'city' | 'town' | 'county' | 'school' | 'legislature' | 'state' | 'house' | 'senate';
export interface Person { name: string; about: string; url: string }
export interface Body {
  kind: Kind;
  /** Our own id and page, when it is a place with one. */
  id?: string;
  name: string;
  /** "The city", or "Elementary schools". */
  what: string;
  /** The one number worth knowing, and what it counts: "$1,875", "spent for each resident, in 2023". */
  big?: string; says?: string;
  /** How long its bar is, out of 100, when all the ones close to home can be compared. */
  bar?: number;
  lines: string[];
  people?: Person[];
  /** Its council, when we keep it: the next meeting, with the official page, and everybody on it. */
  council?: { who: string; meets?: { date: string; time?: string; agenda: boolean; url: string; /** A sooner meeting may have no agenda yet. */ by_agendas?: boolean }; names?: { name: string; seat: string }[]; /** So many terms on its list have ended, and we don't know who came after. */ ended?: number };
  /** The official page that knows more. */
  see?: { says: string; url: string };
  /** Which one it is depends on the address: these are the ones it can be. */
  /** The districts that its lines name. Each has a page. */
  others?: { id: string; name: string }[];
  one_of?: { id: string; name: string; /** "for the lower grades" */ grades?: string }[];
}
export interface Over {
  ok: true;
  /** The town or county, for the title. */
  place: { id: string; name: string; state: string; what: string };
  /** The address as the Census Bureau has it. Only in the reply to who asked. */
  read_as?: string;
  /** The Bureau has another number, direction or ZIP code than the one that was typed. */
  check?: true;
  bodies: Body[];
  /** Which of the ones close to home spends the most for each resident. Only when all of them can be compared. */
  largest?: string;
  districts?: { county: string; name: string; n: number; kinds: string[] };
  /** Oklahoma's and Alaska's tribal areas, in a sentence. A reservation is one of the bodies. */
  tribal?: string;
  /** Outside every city and town. Many people don't know that they are. */
  outside?: string;
  notes: string[];
  /** The page to pass on. It names the places, and never the address. */
  link: string; link_names: string[];
}
export interface Refused {
  ok: false;
  why: 'empty' | 'box' | 'which' | 'unknown' | 'down' | 'often' | 'full' | 'origin' | 'help';
  say: string;
  /** With `help`: the message may come from somebody in danger. The numbers to call for an AI to pass on. */
  words?: string;
  /** They wrote in Spanish, and so are the numbers to call. */
  es?: boolean;
  /** What they typed, when we don't take it for an address. They can say that it is one, and then it goes out as it stands. */
  look?: string;
  /** Their town, when it can be told from what they typed. */
  town?: { id: string; name: string };
  /** The Bureau has more than one. */
  choose?: string[];
}
export type Reply = Over | Refused;

/** The one sentence people read before they type. */
export const PROMISE = 'Our server asks the Census Bureau’s public address lookup, and tells it nothing about you. The address is never saved, logged or put in a link.';
export const count = (o: Over) => o.bodies.length;
const plural = (n: number) => `${n === 1 ? 'part of government decides' : 'parts of government decide'}`;
/** `mine` is somebody's own address. Without it, the page is about a town. */
export const headline = (o: Over, mine: boolean) => `At least **${inWords(count(o))}** ${plural(count(o))} things ${mine ? 'at your front door' : `at every front door in ${o.place.name}`}.`;
export const second = (o: Over) => (o.largest ? `Of the ones close to home, ${o.largest} spends the most for each resident.` : '');
/** People add the numbers up and take them for their own bill. */
const NOT_A_BILL = 'The dollars are all the money each one spends, with state and federal aid in it, divided by everybody who lives there. They aren’t your tax bill.';

const web = (url: string) => (/^https:\/\//.test(url) ? esc(url) : '#');
const own = (id: string, name: string) => `<a href="/${esc(id)}">${esc(name)}</a>`;

/** Without a script there is no way to show the numbers to call while an address is looked up, so they stand at the end of the page from the start. */
export const CALLS = `<noscript>${calmHtml(false, true)}</noscript>`;
/** `change` is what they typed, back in the field. */
export const form = (again = false, change = '') => `<form class="ask-address" method="post" action="/address">
<label for="address">${change ? 'Or change it' : again ? 'Another address' : 'Type a street address. Yours, or a school or library near you.'}</label>
<div><input id="address" name="address" type="text" required maxlength="200" autocomplete="off" autocapitalize="words" spellcheck="false" enterkeyhint="go" placeholder="Number, street, city, state" aria-describedby="promise"${change && ` value="${esc(change)}"`} /><button>Look it up</button></div>
<p id="promise">${esc(PROMISE)} <a href="${REPO}/blob/main/mcp/src/address.ts">Read the code</a></p></form>`;

/** Past this many, the names open in place. */
const NAMES = 9;
/** "Fresno’s council meets next on Tuesday, December 29, at 9 am." */
function council({ who, meets, names = [], ended }: NonNullable<Body['council']>): string {
  const on = meets && new Date(`${meets.date}T12:00:00Z`).toLocaleDateString('en-US', { weekday: 'long', month: 'long', day: 'numeric', timeZone: 'UTC' });
  const next = meets ? `<p>${esc(who)} meets ${meets.by_agendas ? '' : 'next '}on <b>${on}</b>${meets.time ? `, at ${esc(meets.time)}` : ''}. <a href="${web(meets.url)}">${meets.agenda ? 'See the agenda' : 'Its own page'}</a></p>` : '';
  const all = names.map((p) => p.name), some = names.length > NAMES;
  const after = ended ? `<p>${ended === 1 ? 'One more term on its list has' : `${upper(inWords(ended))} more terms on its list have`} ended, and we don’t know yet who came after.</p>` : '';
  return next + (!all.length ? '' : some ? `<details><summary>See the ${all.length} people on it</summary><ul class="who">${names.map((p) => `<li>${esc(p.name)} <span>${esc(p.seat)}</span></li>`).join('')}</ul></details>` : `<p>${meets ? 'On it' : `On ${esc(who)}`}: ${esc(list(all))}${/\.$/.test(all.at(-1)!) ? '' : '.'}</p>`) + after;
}

/** Each district that a line names, with the way to its page. The longest name first, because "Riverside" is in "Riverside Brookfield". */
function withLinks(line: string, to: Body['others'] = []): string {
  const all = to.toSorted((a, b) => b.name.length - a.name.length), names = all.map((p) => esc(p.name).replace(/[.*+?^${}()|[\]\\]/g, '\\$&'));
  return names.length ? line.replace(new RegExp(names.join('|'), 'g'), (name) => own(all.find((p) => esc(p.name) === name)!.id, all.find((p) => esc(p.name) === name)!.name)) : line;
}
function row(b: Body, n: number): string {
  const far = ['legislature', 'state', 'house', 'senate'].includes(b.kind);
  const name = b.id && !b.one_of ? own(b.id, b.name) : esc(b.name);
  const which = b.one_of?.length ? `<details><summary>See all ${num(b.one_of.length)}</summary><ul>${b.one_of.map((p) => `<li>${p.id ? own(p.id, p.name) : esc(p.name)}${p.grades ? `, ${esc(p.grades)}` : ''}</li>`).join('')}</ul></details>` : '';
  const people = b.people?.length ? `<ul class="who">${b.people.map((p) => `<li><a href="${web(p.url)}">${esc(p.name)}</a> <span>${esc(p.about)}</span></li>`).join('')}</ul>` : '';
  return `<li class="${far ? 'night ' : ''}by-${b.kind}"><b class="no" aria-hidden="true">${n}</b><div><p class="kind">${esc(b.what)}</p><h2>${name}</h2></div><div>${b.big ? `<p class="worth"><span class="n">${esc(b.big)}</span> ${esc(b.says ?? '')}</p>${b.bar ? `<i class="bar" style="width:${b.bar}%"></i>` : ''}` : ''}${people}${b.lines.map((l) => `<p>${withLinks(marked(l), b.others)}</p>`).join('')}${b.council ? council(b.council) : ''}${which}${b.id && !b.one_of ? `<p><a href="/${esc(b.id)}">See its page</a></p>` : ''}${b.see ? `<p><a href="${web(b.see.url)}">${esc(b.see.says)}</a></p>` : ''}</div></li>`;
}
const extra = (kind: string, name: string, text: string) => `<li class="some"><b class="no" aria-hidden="true">+</b><div><p class="kind">${kind}</p><h2>${name}</h2></div><div><p>${text}</p></div></li>`;
const some = (o: Over) => (o.tribal ? extra('Not counted here', 'Maybe a tribe', `${esc(o.tribal)} <a href="/tribes">See the tribes</a>`) : '')
  + (o.districts ? extra('Not counted here', 'Special districts', `${own(o.districts.county, o.districts.name)} has ${num(o.districts.n)}, for ${esc(list(o.districts.kinds))}. ${o.districts.n === 1 ? 'It may' : 'Some may'} cover this address. No national list says where their borders are.`) : '');

/** The parts of /_who, one for each data-place in it. An empty part goes away. */
export type OverSlots = Record<'title' | 'description' | 'trail' | 'top' | 'list' | 'foot', string>;
export function overSlots(o: Over, mine: boolean): OverSlots {
  const first = o.bodies.findIndex((b) => ['legislature', 'state', 'house', 'senate'].includes(b.kind)), near = first < 0 ? o.bodies.length : first;
  const said = o.bodies.map((b, i) => row(b, i + 1)), full = o.place.id.includes('/') ? `${o.place.name}, ${o.place.state}` : o.place.name;
  const plain = headline(o, false).replaceAll('**', '');
  return {
    title: mine ? 'Who decides things at your address' : `Who decides things in ${full}?`,
    description: [plain, second(o)].filter(Boolean).join(' '),
    trail: o.place.id.includes('/') ? `<ol><li>${COUNTRY}</li><li>${own(o.place.id.split('/')[0], o.place.state)}</li><li class="here">${own(o.place.id, o.place.name)}</li></ol>` : `<ol><li class="here">${own(o.place.id, o.place.name)}</li></ol>`,
    top: `<h1 class="qa">${mine ? '' : `<span class="q">Who decides things in ${esc(full)}?</span> `}<span class="a">${marked(headline(o, mine))}</span></h1>
${o.outside ? `<p class="dek">${esc(o.outside)}</p>` : ''}${o.largest ? `<p class="dek">${esc(second(o))}</p>` : ''}${o.check ? `<p class="check"><b>Is this your address?</b> The closest the Census Bureau has is <b>${esc(o.read_as ?? '')}</b>. If that isn’t yours, this list may be wrong.</p>` : o.read_as ? /* People send a picture of the screen, so their address isn't on it. */ `<details class="read"><summary>Check the address we looked up</summary>${esc(o.read_as)}</details>` : ''}
${mine ? '' : form()}`,
    list: `<ol class="over">${said.slice(0, near).join('')}${some(o)}${said.slice(near).join('')}</ol>${o.bodies.some((b) => b.big?.startsWith('$')) ? `<p class="wrap bill">${NOT_A_BILL}</p>` : ''}`,
    foot: `<div>${mine ? `<h2 class="qa l"><span class="a">Send your neighbors this list.</span></h2><p>The link says ${esc(list(o.link_names))}, and nothing closer to you than that. Your address isn’t in it.</p>` : '<h2 class="qa l"><span class="a">Pass it on.</span></h2>'}
${sendThis({ link: o.link, title: full, text: `Who decides things in ${full}? ${plain}` })}<p class="pass"><a href="${esc(o.link)}">${esc(`civic.sh${o.link}`)}</a></p>${mine ? form(true) : ''}</div>
<div class="how"><h3>How we know</h3>${[...o.notes, mine ? 'The Census Bureau says which places an address is in. It finds a house by its number along the street, so one right on a border can come out on the wrong side. Your county’s election office knows for sure.' : ''].filter(Boolean).map((x) => `<p>${marked(x)}</p>`).join('')}</div>${CALLS}`,
  };
}

/** When there is no list: the numbers to call, because nobody can say who is asking, then what happened, and what to do now. */
export function refusedSlots(r: Refused): OverSlots {
  const again = r.choose?.length ? `<form class="pick" method="post" action="/address"><input type="hidden" name="${SEEN}" value="yes">${r.choose.map((a) => `<button name="address" value="${esc(a)}">${esc(a)}</button>`).join('')}</form>` : r.look ? asItStands(r.look) : '';
  return {
    title: 'Who decides things at your address', description: PROMISE, trail: '<ol></ol>', list: '', foot: '',
    top: `${calmHtml(r.es)}<h1 class="qa"><span class="a">${esc(r.say)}</span></h1>${again}${r.town ? `<p class="dek">Most of the list is the same for everybody in town. <a href="/who/${esc(r.town.id)}">See who decides things in ${esc(r.town.name)}</a></p>` : ''}${form(false, r.look)}`,
  };
}
