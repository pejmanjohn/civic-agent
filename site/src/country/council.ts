/* A council that a program copies from the city's own meeting system every day: who is on it, when it meets, what it
   decided and who voted how. Its three folders have `adapter` in source.json, and engine/council.py writes their
   sentences. They are taken apart here, once, while the site is built. */
import { AGAIN, asked, meant, plainly, result, SAYS, SIDES, tally, voters, type Decision, type Side } from './council-votes.ts';
import { todayIn, zoneOf, type Facts, type Next } from './council-words.ts';
import { card } from './db.ts';
import { find, web, type Source } from './sources.ts';
import type { Card, Held, RecordId } from './types.ts';
import { called, closed, day, esc, inWords, its, list, noun } from './words.ts';
export { asked, meant, plainly, result, SAYS, SIDES, tally, voters, type Decision, type Side };

export interface Meeting extends Next { id: string; body: string; /** The council's own, not a board's or a commission's. */ own: boolean; state: 'planned' | 'done' | 'cancelled'; /** "A special meeting", when the city says so. */ sort: string; votes?: number; split?: number; /** The city didn't write down how everybody voted, so there can be more split votes than we know of. */ unsure?: boolean; /** A list passed together, when somebody was against it. */ list?: { items: number; yes: number; no: number }; /** What to say about it when it is over. */ after: string }
export interface Member { id: string; name: string; seat: string; until: string; votes: { side: Side; on: Decision }[] }
export interface Council {
  id: string; name: string; /** "Fresno’s council". */ who: string; /** "council", "board" or "commission". */ group: string; whose: string; zone: string;
  /** Some cities put a calendar out. Others only put out agendas, and then a meeting shows up when its agenda does. */
  from: 'calendar' | 'agendas';
  /** The first day and the last day with something new. */
  since: string; changed: string;
  /** What most of its meetings are called: "City Council". */
  main: string;
  /** Soonest first, from the day the site is built. */
  coming: Meeting[]; /** The council's own, newest first. */ past: Meeting[];
  split: Decision[]; others: Decision[]; planned: Decision[]; members: Member[]; /** How many seats it has, when the city’s list names fewer people. */ seats?: number;
  facts: Facts; has: Partial<Record<RecordId, Source>>;
}

const SORT = /^(An? [a-z -]+)\.\s*/;
const TIME = /^(\d{1,2}(?::\d\d)? [ap]m)\b[,.]?\s*/i, NUMBER: Record<string, number> = { no: 0, one: 1 };
/** Where the room ends and what the program says about the meeting begins. */
const SENTENCE = /\b(?:Minutes are out|The (?:agenda|minutes|council voted|council decided|city says|city.s online)|No vote was|None that we|How isn.t here|A list of \d|We couldn.t)/;
export function meeting(e: Record<string, string>, own: boolean): Meeting {
  const sort = SORT.exec(e.text)?.[1] ?? '', at = TIME.exec(e.text)?.[1] ?? '', rest = e.text.replace(SORT, '').replace(TIME, ''), cut = rest.search(SENTENCE), room = (cut < 0 ? rest : rest.slice(0, cut)).replace(/[\s.,]+$/, ''), says = cut < 0 ? '' : rest.slice(cut);
  const voted = /voted (\d+) times?/.exec(says), told = /decided (\d+) things?\. The city.s record doesn.t say/.exec(says), split = /\b(No|One|\d+)(?: of the)? votes? (?:was|were) split/.exec(says), list = /list of (\d+) items passed together, (\d+) to (\d+)/.exec(says), items = /agenda is out, with (\d+) items/.exec(says);
  return {
    id: e.id, date: e.date, body: curl(e.title), own, sort, state: e.status as Meeting['state'], at, room: curl(room), url: web(e.url) ?? '',
    agenda: /The agenda (?:is out|and the minutes are out)/.test(says) ? 'out' : /agenda isn.t out/.test(says) ? 'not yet' : undefined, items: items ? Number(items[1]) : undefined,
    votes: voted ? Number(voted[1]) : undefined, split: split ? NUMBER[split[1].toLowerCase()] ?? Number(split[1]) : undefined, list: list ? { items: Number(list[1]), yes: Number(list[2]), no: Number(list[3]) } : undefined,
    after: voted ? '' : told ? `${told[1]} ${told[1] === '1' ? 'decision' : 'decisions'}. The city’s record doesn’t say who voted how.` : /minutes aren.t final/.test(says) ? 'The minutes aren’t final yet.' : /shows no votes/.test(says) ? 'The city’s online list shows no votes.' : /with minutes beside it/.test(says) ? 'The agenda is out, with minutes beside it.' : /[Mm]inutes are out/.test(says) ? 'Minutes are out.' : e.status === 'done' && /agenda is out/.test(says) ? 'The agenda is out.' : '',
  };
}

const COUNT = /^([^.]+?), (\d+) to (\d+)\./, NAMES = /\b(?:No|Abstained|Recused|Absent): /;
export function decision(e: Record<string, string>, votes: Map<string, Record<string, string>[]>): Decision {
  const [whole, what, yes, no] = COUNT.exec(e.text) ?? [], tail = whole ? e.text.slice(whole.length) : '', names = tail.search(NAMES), over = /More voted yes, .+$/.exec(tail)?.[0] ?? '';
  return {
    id: e.id, at: `meeting-${/^meeting (\d+)/.exec(e.where)?.[1] ?? ''}`, date: e.date, title: curl(closed(e.title)), url: web(e.url), text: curl(e.text), what: what ?? e.text, count: whole ? [Number(yes), Number(no)] : undefined, more: curl(`${(names < 0 ? tail : tail.slice(0, names)).replace(over, '').trim()} ${over}`.trim()),
    votes: (votes.get(e.id) ?? []).filter((v) => (SIDES as string[]).includes(v.vote)).map((v) => ({ member: v.member, name: curl(v.name), side: v.vote as Side })),
  };
}

/** An apostrophe as it is printed. */
const curl = (s: string) => s.replace(/(\w)'/g, '$1’');
/** A vote on the way to the one that counts. On the same day it stands after those that decided something. */
/* A vote on a motion about the thing. The vote on the thing itself comes before it on the page. */
const STEP = /before the final vote|^(?:A (?:motion|try|vote)|The city wrote|Put off|Sent to|Taken off|Received|Put on file|One (?:part|appointment))\b|vote on it again/;
const newest = (a: { date: string }, b: { date: string }) => b.date.localeCompare(a.date), clock = (at: string) => { const [, h, m = '0', half] = /^(\d+)(?::(\d+))? ([ap])/.exec(at) ?? []; return h ? (Number(h) % 12) * 60 + Number(m) + (half === 'p' ? 720 : 0) : 0; };
const GROUP: [RegExp, string][] = [[/council/i, 'council'], [/assembly/i, 'assembly'], [/board/i, 'board'], [/commission(?!er)/i, 'commission'], [/court/i, 'court']];

/** "past meetings of the City Council." or "and the Select Board's last ones", as the two programs write it. */
const BODY = /past meetings of the (.+?)\.(?:\s|$)|and the ([^,.]+?)['’]s last ones/;
const made = new Map<string, Council | undefined>();
/** The council of a place, or nothing when no program keeps one for it. */
export function numbered(s: Source, now: Date): boolean {
  const day = now.toISOString().slice(0, 10);
  return s.entries.length > 1 && s.entries.every((e) => e.record === 'officials' && e.place === s.place && /\bcouncil\b/i.test(e.title)
    && /\b(?:position|seat|ward|district|place)\s*(?:no\.?\s*|#)?\d+/i.test(e.title) && e.date <= day && (!e.until || e.until >= day))
    && new Set(s.entries.map((e) => e.title)).size === s.entries.length;
}
export function councilOf(id: string, now = new Date()): Council | undefined {
  if (!made.has(id)) {
    const has = Object.fromEntries((['officials', 'meetings', 'laws'] as const).flatMap((r) => { const s = find(`${id}/${r}`); return s && (s.meta.adapter || (r === 'officials' && numbered(s, now))) ? [[r, s]] : []; })) as Council['has'];
    made.set(id, Object.keys(has).length ? make(card(id)!, has, now) : undefined);
  }
  return made.get(id);
}
export function make(c: Pick<Card, 'id' | 'kind' | 'name' | 'state'>, has: Council['has'], now: Date): Council {
  const { id } = c, about = Object.values(has), name = called(c.name), zone = zoneOf(c.state), today = todayIn(zone, now), rows = has.meetings?.entries ?? [];
  /* The record names the body it is about. Only that body's meetings are kept once they are over, so their names count too: "Special City Council Meeting". */
  const main = curl(has.meetings?.meta.body ?? BODY.exec(has.meetings?.meta.covers ?? '')?.slice(1).find(Boolean) ?? ''), names = new Set([main, ...rows.filter((e) => e.status === 'done').map((e) => curl(e.title))]);
  const all = rows.map((e) => meeting(e, names.has(curl(e.title)))), first = (m: Meeting) => (m.body === main ? 0 : 1);
  const coming = all.filter((m) => m.date >= today && m.state !== 'done').sort((a, b) => a.date.localeCompare(b.date) || clock(a.at) - clock(b.at) || a.body.localeCompare(b.body)), past = all.filter((m) => m.own && m.date < today).sort((a, b) => newest(a, b) || clock(b.at) - clock(a.at));
  const off = new Set(all.filter((m) => m.state === 'cancelled').map((m) => m.id)), cast = Map.groupBy(has.laws?.votes ?? [], (v) => v.entry), laws = (has.laws?.entries ?? []).map((e) => ({ status: e.status, d: decision(e, cast) })), done = laws.filter((l) => l.status === 'done').map((l) => l.d);
  /* "It needs another one" stops being true on the day that one is held. */
  for (const d of done) if (AGAIN.test(d.text)) d.later = done.filter((x) => x.title === d.title && x.date > d.date).sort(newest)[0];
  /* The program counts a vote as split when somebody said no. When everybody did, nobody was on the other side. And where the
     city wrote no names down, "no vote was split" is more than anybody knows. */
  for (const m of all) if (m.split !== undefined) {
    const mine = done.filter((d) => d.at === m.id);
    m.split = Math.max(0, m.split - mine.filter((d) => d.count?.[0] === 0 && d.count[1] > 0).length); m.unsure = mine.some((d) => !d.count);
  }
  const split = done.filter((d) => d.count && d.count[0] > 0 && d.count[1] > 0 && d.votes.length).sort((a, b) => newest(a, b) || Number(STEP.test(a.what)) - Number(STEP.test(b.what)) || a.count![0] - a.count![1] - (b.count![0] - b.count![1]));
  const members = (has.officials?.entries ?? []).map((e): Member => { const number = e.id.replace(/^member-/, ''); return { id: e.id, name: curl(e.text), seat: curl(e.title), until: e.until, votes: split.flatMap((on) => { const v = on.votes.find((x) => x.member === number); return v ? [{ side: v.side, on }] : []; }) }; });
  const group = GROUP.find(([test]) => test.test(main || (has.laws ?? about[0]).meta.title))?.[1] ?? 'council', who = `${its(name)} ${/council|assembly/.test(group) || !main || main.length > 32 ? group : main}`, whose = noun(c), from = about[0].meta.adapter === 'agendacenter' ? 'agendas' : 'calendar';
  return {
    id, name, who, group, whose, zone, from, main, coming, past, split, members, since: done.map((d) => d.date).sort()[0] ?? '', changed: about.map((s) => s.meta.retrieved).sort().at(-1)!, has,
    seats: Number(/\bIt has (\d+) seats, and the list names/.exec(has.officials?.meta.covers ?? '')?.[1]) || undefined,
    others: done.filter((d) => !split.includes(d)).sort(newest), planned: laws.filter((l) => l.status === 'planned' && !off.has(l.d.at)).map((l) => l.d).sort((a, b) => a.date.localeCompare(b.date)),
    facts: {
      id, name, who, whose, zone,
      next: coming.filter((m) => m.own && m.state === 'planned').sort((a, b) => a.date.localeCompare(b.date) || first(a) - first(b) || (from === 'agendas' ? Number(!!a.sort) - Number(!!b.sort) : 0)).map(({ date, at, room, agenda, items, url }) => ({ date, at, room, agenda, items, url })), ...(from === 'agendas' && { agendas: true as const }),
      last: split[0] && { id: split[0].id, date: split[0].date, title: split[0].title, what: split[0].what, count: split[0].count! }, laws: done.length > 0,
    },
  };
}

/* ---------- the words ---------- */

/** "35 votes, 1 of them split. 28 more items passed together, 6 to 1." */
export const wentBy = (m: Meeting) => (m.votes === undefined ? [m.sort && `${m.sort}.`, m.after].filter(Boolean).join(' ') : `${m.votes} ${m.votes === 1 ? 'vote' : 'votes'}${m.split === undefined || (!m.split && m.unsure) ? '' : m.split ? (m.votes === 1 ? ', and it was split' : `, ${m.unsure ? 'at least ' : ''}${m.split} of them split`) : m.votes === 1 ? ', not split' : ', none of them split'}.${m.list ? ` ${m.list.items} more items passed together, ${m.list.yes} to ${m.list.no}.` : ''}`);
export const monthOf = (date: string, brief = false) => day(date).replace(/ \d+,/, '').replace(brief ? /^(\w{3})\w+/ : /^$/, '$1');
/** One line when every term ends together. */
export const sameEnd = (members: Member[]) => { const ends = new Set(members.map((m) => m.until)); return members.length > 1 && ends.size === 1 ? [...ends][0] : ''; };

/** One line for each day. A council can meet twice in a day, and the meeting that voted is the one to show, or else the regular one before a work session. */
export const byDay = (c: Council) => [...Map.groupBy(c.past, (m) => m.date).values()].map((day) => day.toSorted((a, b) => Number(b.votes !== undefined) - Number(a.votes !== undefined) || Number(b.body === c.main) - Number(a.body === c.main) || Number(!!a.sort) - Number(!!b.sort))[0]);

export const facts = (c: Council) => `<script type="application/json" data-council>${JSON.stringify(c.facts).replaceAll('<', '\\u003c')}</script>`;
/** What the three lit records say in the list of twelve. Nothing in them depends on the day. */
export function squares(c: Council): Partial<Record<RecordId, Held>> {
  const say = (r: RecordId, answer: string, question: string) => (c.has[r] ? { [r]: { question, answer, href: `/${c.id}/${r}`, title: c.has[r]!.meta.title } satisfies Held } : {}), boards = new Set(c.coming.filter((m) => !m.own).map((m) => m.body)).size;
  return {
    ...say('officials', c.seats ? `${c.members.length} of ${c.seats} members` : `${c.members.length} members`, `Who is on the ${c.group}${c.split.length ? ', and how each one voted' : ''}`),
    ...say('meetings', 'Its calendar', `When the ${c.group}${boards ? ` and ${boards === 1 ? 'one board' : `${inWords(boards)} boards`} meet` : ' meets'}, where, and the agenda`),
    ...say('laws', c.split.length ? `${c.split.length} split ${c.split.length === 1 ? 'vote' : 'votes'}` : c.others.length ? `${c.others.length} ${c.others.length === 1 ? 'decision' : 'decisions'}` : 'The next agenda', c.split.length && c.others.length ? `And ${c.others.length} other ${c.others.length === 1 ? 'decision' : 'decisions'}` : `What the ${c.group} ${c.others.length || c.split.length ? 'decided' : 'votes on next'}`),
  };
}
