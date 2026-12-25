/* The twelve records of a place: which are lit, which are missing, and how to light one. A missing one opens in
   place, right under its row, and says what it would answer, where it usually is, and the line that asks for it.
   No Node, no Astro and no database here, because the Worker runs this too. */
import { firstFor, order, record, rows, thing } from './records.ts';
import type { Card, Fact, Held, Kind, RecordId, Square, View } from './types.ts';
import { esc, full, inWords, its, noun, promptFor, sentences, TAKES, upper } from './words.ts';

const web = (url: string) => (/^https?:\/\//.test(url) ? esc(url) : '#'), host = (url: string) => { try { return new URL(url).hostname.replace(/^www\./, ''); } catch { return ''; } };
const NUMBERS = 'zero one two three four five six seven eight nine ten eleven twelve'.split(' ');

export const kinds = (card: Pick<Card, 'squares'>) => order.filter((r) => card.squares[r]);
const lit = (card: Pick<Card, 'squares'>) => kinds(card).filter((r) => card.squares[r]!.own === 'loaded');
/** "One of twelve is lit." */
export function count(card: Pick<Card, 'squares'>, verb = true): string {
  const all = kinds(card).length, n = lit(card).length;
  return n === all ? `All ${NUMBERS[all]}${verb ? ' are' : ''} lit.` : `${n ? upper(inWords(n)) : 'None'} of ${NUMBERS[all]}${verb ? (n === 1 ? ' is' : ' are') : ''} lit.`;
}
/** Twelve small marks under the headline of a page, which lead to the records themselves. */
export function marks(card: Pick<Card, 'squares'>): string {
  const on = new Set(lit(card)), all = kinds(card);
  if (!on.size) return `<a class="more" href="#twelve">See what its own records would add</a>`;
  return `<a class="marks" href="#twelve"><span class="m" aria-hidden="true">${all.map((r) => `<i${on.has(r) ? ' class="on"' : ''}></i>`).join('')}</span><span><b>${count(card, false)}</b> See what isn’t here yet</span></a>`;
}

/* ---------- what a missing one says ---------- */

/** Questions of their own, for governments that none of the ones in records/ suit. Not every state has a property tax. */
const OWN: Partial<Record<Kind, Partial<Record<RecordId, string[]>>>> = {
  state: { taxes: ['Which taxes bring in the most in {place}?', 'What did {place} owe at year end?', 'What does a driver pay in fees in {place}?'], spending: ['What does {place} spend the most on?', 'Did {place} spend what it approved?', 'How much grant money did {place} receive?'], services: ['Which roads did {place} repair?', 'How long does a permit take in {place}?'] },
};
/** What a kind of place doesn't do, so nobody asks a school district about its roads. */
const NOT_THEIRS: Partial<Record<Kind, RegExp>> = { state: /emergency|police|buses/, county: /student/, city: /student/, town: /student/, school: /police|roads|buses|emergency|drinking|permit/, district: /police|student|emergency/, tribe: /student/ };
/** What a national survey already answers, so a record doesn't promise it. */
const ANSWERED: Record<string, RegExp> = { police: /spend on police\?/, 'per-student': /per student/, 'property-tax': /much property tax/, debt: /owe at year end/, students: /students attend/, graduation: /graduated/, water: /drinking water/ };
const EMPTY = new Set('a an the of to in on for and or is are was did does do what how much many who which where when by from its it their with there here place each'.split(' '));
const says = (q: string) => new Set((q.toLowerCase().replaceAll('{place}', '').match(/[a-z]+/g) ?? []).filter((w) => !EMPTY.has(w)));
/** "What did the auditors tell Yakima to fix?" and "What did auditors ask Yakima to fix?" are one question. */
export const alike = (a: string, b: string) => { const [x, y] = [says(a), says(b)], both = [...x].filter((w) => y.has(w)).length; return both > 0 && both * 2 >= x.size + y.size - both; };
/** Three things anybody could ask once it is here. The first is the one a neighbor would. */
function asks(r: RecordId, { card, does, facts }: Pick<View, 'card' | 'does' | 'facts'>): string[] {
  const known = facts.flatMap((f) => ANSWERED[f.id] ?? []);
  const first = firstFor(card.kind, does).find((f) => f.record === r)?.asks, own = OWN[card.kind]?.[r];
  return [...new Set([...(first ? [first] : []), ...(own ?? record(r).opens.filter((q) => !(first && alike(first, q)) && ![NOT_THEIRS[card.kind] ?? /^$/, ...known].some((k) => k.test(q))))])].slice(0, 3).map((q) => q.replaceAll('{place}', card.name));
}
/** What a national survey already says. The record is still missing, because nobody has opened the place's own. */
const SAYS = ['police', 'per-student', 'property-tax', 'staff', 'graduation', 'spending', 'debt', 'voted', 'crime', 'students', 'congress', 'legislature'];
function today(r: RecordId, facts: Fact[]): string {
  const found = facts.filter((x) => x.record === r && SAYS.includes(x.id)).sort((a, b) => SAYS.indexOf(a.id) - SAYS.indexOf(b.id));
  /* Who sits in Congress and who sits in the legislature are both part of the answer. */
  const said = (r === 'officials' ? found : found.slice(0, 1)).map((f) => `<p>${esc(r === 'officials' ? f.say : sentences(f.say)[0])} <a href="${web(f.url)}">${esc(f.by)}</a></p>`);
  return said.length ? `<h4>What we can say today</h4>${said.join('')}` : '';
}
/** One file from the state that holds a record for many places at once. From registry/wanted/, by way of near.ts. */
export interface StateFile { title: string; where: string; lights: number; kinds: Kind[] }

type Place = Pick<View, 'card' | 'does' | 'facts' | 'stateName' | 'elsewhere'>;
const MANY = /s$|and/;
function opened(r: RecordId, v: Place, file?: StateFile): string {
  const { card } = v, t = record(r), name = thing(r), first = firstFor(card.kind, v.does).find((f) => f.record === r), site = card.website && host(card.website), s = card.squares[r]!, lead = card.leads.find((l) => l.record === r);
  const theirs = s.elsewhere && v.elsewhere?.[s.elsewhere], page = s.own === 'link' && card.sources?.find((x) => s.sources?.includes(x.id))?.url;
  if (theirs) return `<section class="opened short" id="open-${r}" hidden aria-label="${esc(t.name)}"><div class="o1"><h3 class="qa m"><span class="q">Who runs ${esc(its(card.name))} ${esc(name)}?</span> <span class="a">${esc(theirs)} does.</span></h3><p class="lead"><a href="/${esc(s.elsewhere!)}#${r}">See it there</a></p></div></section>`;
  const top = page
    ? `<h3 class="qa m"><span class="q">Here is <a href="${web(page)}" rel="nofollow">${esc(its(card.name))} official page</a> for its ${esc(name)}.</span> <span class="a">No agent has read it yet.</span></h3><p class="lead">Paste this line and yours will. Then anybody could ask:</p>`
    : `<h3 class="qa m"><span class="q">${esc(its(card.name))} ${esc(name)} ${MANY.test(name) && r !== 'spending' ? 'aren’t' : 'isn’t'} here yet.</span> <span class="a">You could add ${MANY.test(name) && r !== 'spending' ? 'them' : 'it'}.</span></h3><p class="lead">Then anybody could ask:</p>`;
  /* Most states publish everybody's audits in one place, so nobody has to look on city hall's pages. */
  const together = r === 'audits' && file?.kinds.includes(card.kind) ? ` Start at <a href="${web(file.where)}" rel="nofollow">${esc(host(file.where))}</a>, where the state keeps them together.` : '';
  const where = `${first?.look ?? t.usually}${together || (site ? ` Start at <a href="${web(card.website)}" rel="nofollow" class="whole-line">${esc(site)}</a>.` : '')}`;
  return `<section class="opened" id="open-${r}" hidden aria-label="${esc(t.name)}"><div class="o1">${top}<ul class="could">${asks(r, v).map((q) => `<li>${esc(q)}</li>`).join('')}</ul></div>
<div class="o2"><h4>Where it usually is</h4><p>${where}</p>${lead ? `<p class="look">A machine found this page, and nobody has checked it: <a href="${web(lead.url)}" rel="nofollow">${esc(lead.title)}</a></p>` : ''}${file && file.kinds.includes(card.kind) ? `<p class="look">Or light ${file.lights.toLocaleString('en-US')} places at once with one file from ${esc(v.stateName || card.name)}: <a href="${web(file.where)}" rel="nofollow">${esc(file.title)}</a></p>` : ''}<p class="look">Look for: ${esc(t.look_for.map((l) => l.name.toLowerCase()).join(', '))}.</p>${today(r, v.facts)}</div>
${r === 'payments' ? '<div class="o3"><h4>Who adds this one</h4><p>Lists of payments can hold the names of private people, so the people who run civic.sh add these themselves.</p></div>' : `<div class="o3"><h4>With Claude Code or Codex</h4><div class="handoff"><pre id="line-${r}" tabindex="0">${esc(promptFor(full(card, v.stateName), t.ask ?? (r === 'budget' ? 'the budget' : name)))}</pre><button type="button" data-copy="#line-${r}"><span data-words>Copy</span></button></div><p class="cost">${TAKES} Your GitHub name goes on it.</p>
<h4>No AI agent?</h4><form class="post" action="/send"><input type="hidden" name="place" value="${esc(card.id)}"><input type="hidden" name="record" value="${r}"><input type="text" inputmode="url" name="link" required aria-label="${esc(`Link to the official page with ${its(card.name)} ${name}`)}" placeholder="Paste the link to the page"><button>Send</button></form><p class="cost" role="status">An agent reads the page and adds it. You need no account.</p></div>`}</section>`;
}

/* ---------- what a lit one says ---------- */

/** The number on a lit record, and the few words under it. A long answer is cut at its first clause. */
function shown(r: RecordId, h: Held): [em: string, small: string] {
  const answer = h.answer.replaceAll('**', ''), [, label, year] = /^(.+), (?:fiscal year )?(\d{4}(?:-\d{2})?)$/.exec(h.question) ?? [];
  if (h.question === 'What is here:') return [answer, ''];
  if (label && answer.length < 48) return [`${answer} ${r === 'budget' ? 'for' : 'in'} ${year}`, `${label}.`];
  const [head, ...rest] = sentences(answer), clause = /^(?:Yes|No)\.$/.test(head) && rest[0] ? `${head} ${rest[0].trim()}` : head, comma = clause.indexOf(',', 12);
  return [clause.split(' ').length > 10 && comma > 0 ? `${clause.slice(0, comma)}.` : clause, h.question];
}
const span = (s: Square) => { const y = (p = '') => /\d{4}/.exec(p)?.[0] ?? '', a = y(s.first_period), b = y(s.last_period); return !a || a === b ? '' : ` ${a} to ${b}.`; };

/** The twelve, under their three questions. `picked` is the one to light next. */
export function twelve(v: Place, held: Partial<Record<RecordId, Held>>, files: Partial<Record<RecordId, StateFile>> = {}): string {
  const { card } = v, next = nextOne(v);
  return rows.map((row) => {
    const mine = row.records.filter((r) => card.squares[r]);
    /* A row with fewer than four holds the rest open, so the next question starts a row of its own. */
    const rest = '<i class="hole" aria-hidden="true"></i>'.repeat(4 - mine.length);
    return !mine.length ? '' : `<h3 class="g">${esc(row.question)}</h3>${mine.map((r) => {
      const t = record(r), s = card.squares[r]!, h = held[r];
      if (s.own === 'loaded' && h) {
        const [em, small] = shown(r, h);
        return `<a class="leaf on" href="${esc(h.href)}" data-rec="${r}"><i class="paper"${h.cover ? ` style="background-image:url('${esc(h.cover)}')"` : ''}></i><span class="t"><b>${esc(t.name)}</b><em${em.length > 34 ? ' class="long"' : ''}>${esc(em)}</em><small>${esc(small)}${small.endsWith('.') ? span(s) : ''}${h.by ? ` Added by ${esc(h.by)}.` : ''}</small></span><span class="st">Here</span></a>`;
      }
      return `<button type="button" class="leaf" data-rec="${r}" aria-expanded="false" aria-controls="open-${r}"><i class="paper"></i><span class="t"><b>${esc(t.name)}</b><small>${esc(t.line)}</small></span><span class="st">${s.elsewhere && v.elsewhere?.[s.elsewhere] ? 'Someone else’s job' : r === next ? '<u>Light this next</u>' : s.own === 'link' ? 'Only a link' : 'Not here yet'}</span></button>${opened(r, v, files[r])}`;
    }).join('')}${rest}`;
  }).join('');
}
/** The record that would answer what the opening of the page can't tell, or the first good one to begin with. */
export const wanted = (v: Pick<View, 'card' | 'does' | 'facts'>): RecordId | undefined => { const add = v.facts.find((f) => f.id === 'opening')?.add as RecordId | undefined; return add && v.card.squares[add] && v.card.squares[add]!.own !== 'loaded' ? add : nextOne(v); };
/** Those that nobody has added, the good ones to begin with for this kind of place first. The people who run civic.sh add payments. */
function begin({ card, does }: Pick<View, 'card' | 'does'>): RecordId[] {
  const gone = kinds(card).filter((r) => r !== 'payments' && card.squares[r]!.own !== 'loaded' && !card.squares[r]!.elsewhere);
  return [...new Set([...firstFor(card.kind, does).map((f) => f.record).filter((r) => gone.includes(r)), ...gone])];
}
export const nextOne = (v: Pick<View, 'card' | 'does'>): RecordId | undefined => begin(v)[0];
export function heading(v: Pick<View, 'card' | 'does' | 'facts' | 'stateName'>, name = v.card.name): string {
  const n = kinds(v.card).length, some = lit(v.card).length, what = noun(v.card, v.does), r = nextOne(v);
  if (some) return `<h2 class="qa l"><span class="q">What is here about ${esc(name)}?</span> <span class="a">${count(v.card)}</span></h2>${some === n ? '' : `<p class="dek">${v.card.kind === 'tribe' ? 'A tribe can publish' : `Every ${esc(what)} has`} these ${inWords(n)} kinds of record. Pick a dark one to see what it would answer, and how to light it.</p>`}`;
  const start = `<h2 class="qa l"><span class="q">What isn’t here yet?</span> <span class="a">${esc(its(name))} own records.</span></h2><p class="dek">They would say what was decided, what it cost and what came of it, this year and not in an old survey. ${v.card.kind === 'tribe' ? 'A tribe decides what to publish.' : 'Every state has a law that opens records like these.'}</p>`;
  if (!r) return start;
  const t = thing(r), its1 = r === 'budget' ? 'its budget' : `its ${t}`;
  return `${start}<div class="start" data-order="${begin(v).join(' ')}"><div><h3>Start with <span data-its>${esc(its1)}</span></h3><p>Paste this line into an AI agent, such as Claude Code or Codex. About ten minutes, free.</p><div class="handoff"><pre id="line-first" tabindex="0">${esc(promptFor(full(v.card, v.stateName), record(r).ask ?? t))}</pre><button type="button" data-copy="#line-first"><span data-words>Copy</span></button></div></div>
<div><h3>No AI agent? Send the page</h3><p>Paste the address of the page with <span data-its>${esc(its1)}</span>, and we add what is in it. You need no account. ${v.card.website && host(v.card.website) ? `It is often on <a href="${web(v.card.website)}" rel="nofollow">${esc(host(v.card.website))}</a>.` : 'Its clerk can tell you where it is.'}</p><form class="post" action="/send"><input type="hidden" name="place" value="${esc(v.card.id)}"><input type="hidden" name="record" value="${r}"><input type="text" inputmode="url" name="link" required aria-label="${esc(`Address of the page with ${its(v.card.name)} ${t}`)}" placeholder="https://"><button>Send</button></form><p class="cost" role="status"></p></div></div>
<h3 class="or">Or any of these</h3>`;
}

/* ---------- the people behind them ---------- */

/** A profile photo, from our own address. When it doesn't load it goes away, and the name stands alone. */
const face = (n: string) => `<img class="face" src="/people/${esc(n.toLowerCase())}" alt="" width="24" height="24" loading="lazy" onerror="this.remove()">`;
export const person = (n: string) => `<a class="who-is" href="https://github.com/${esc(n)}">${face(n)}@${esc(n)}</a>`, SHOWN = 6;
/** Names in one line. Past six, the rest are one tap away, so a line for one person and a line for forty look alike. */
function people(names: string[]): string {
  const some = names.slice(0, names.length > SHOWN + 1 ? SHOWN : names.length).map(person), rest = names.slice(some.length);
  return rest.length ? `${some.join(', ')}<details class="rest-of"><summary> and ${rest.length} others</summary><span>, ${rest.map(person).join(', ')}</span></details>` : some.length < 2 ? some.join('') : `${some.slice(0, -1).join(', ')} and ${some.at(-1)}`;
}
/** Who added and who read each record. The record comes first and the person after it, in the order of the records. */
export function credit(v: Pick<View, 'card' | 'hands'>): string {
  const { hands } = v, adders = [...new Set(hands.flatMap((h) => h.added))], all = [...new Set([...adders, ...hands.flatMap((h) => h.read)])];
  if (!all.length) return `<p>Whoever adds a record is named here, beside it. The first name could be yours.</p>`;
  const line = ({ record: r, added, read }: View['hands'][number]) => `<li><b>${esc(record(r).name)}</b> <span>${[added.length && `added by ${people(added)}`, read.length && `read again by ${people(read)}`].filter(Boolean).join(', ')}</span></li>`;
  const list = `<ul>${hands.map(line).join('')}</ul>`;
  if (hands.length === 1) return list;
  const lead = (adders.length ? adders : all).slice(0, all.length === 3 ? 3 : 2), more = all.length - lead.length;
  return `<details class="who"><summary>${adders.length ? 'Added' : 'Read'} by ${lead.map((n) => `<b class="who-is">${face(n)}@${esc(n)}</b>`).join(more ? ', ' : ' and ')}${more ? ` and ${more === 1 ? 'one other' : `${more} others`}` : ''}</summary>${list}</details>`;
}
