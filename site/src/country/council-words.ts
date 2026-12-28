/* The sentences about a council that depend on the day somebody reads them. The build runs this without a day
   and writes full dates, which stay true. The browser runs it again with today's date. No Node, no Astro and
   no database here. `npm run check:council` tries it on every kind of day. */
import { day, esc, list, marked, month } from './words.ts';

/* Use the precision the local roster gives. Only the change of wording has an exact day. */
export const termOver = (until: string, today: string) => !!until && until < today.slice(0, until.length);
export const termDate = (until: string) => until.length === 7 ? month(until) : day(until);
export const termWhen = (until: string) => (until.length === 7 ? 'in ' : 'on ') + termDate(until);
export const afterTerm = (until: string) => {
  const [y, m, d] = until.split('-').map(Number);
  return new Date(d ? Date.UTC(y, m - 1, d + 1) : Date.UTC(y, m, 1)).toISOString().slice(0, 10);
};
export const byTermEnd = (a: string, b: string) => a && b ? afterTerm(a).localeCompare(afterTerm(b)) : Number(!a) - Number(!b);

/** One meeting of the council that hasn't been cancelled, as the city lists it. */
export interface Next { date: string; /** "9 am". Nothing when the city gives no time. */ at: string; room: string; agenda?: 'out' | 'not yet'; items?: number; url: string }
export interface Facts {
  /** "ca/fresno" and "Fresno", for the rows on the page of the place. */
  id: string; name: string;
  /** "Fresno’s council", "Rutland’s Select Board". */
  who: string;
  /** "city", "town" or "county", whose calendar it is. */
  whose: string;
  zone: string;
  next: Next[];
  /** We read only its agendas and no calendar. A sooner meeting may have no agenda yet, so none of these is called the next one. */
  agendas?: true;
  /** The newest split vote, in our words. `id` is its line on /laws. */
  last?: { id: string; date: string; title: string; what: string; count: [yes: number, no: number] };
  /** Is there anything on /laws? */
  laws?: boolean;
}

const MONTHS = 'January February March April May June July August September October November December'.split(' '), DAYS = 'Sunday Monday Tuesday Wednesday Thursday Friday Saturday'.split(' ');
const noon = (date: string) => Date.parse(`${date}T12:00:00Z`);
export const daysBetween = (from: string, to: string) => Math.round((noon(to) - noon(from)) / 864e5);
export const weekday = (date: string) => DAYS[new Date(noon(date)).getUTCDay()];
/* A day keeps its month and an hour its half of the day when a line breaks. */
const plain = (date: string) => `${MONTHS[Number(date.slice(5, 7)) - 1]}\u00a0${Number(date.slice(8, 10))}`;
const at = (time: string) => (time ? ` at ${time.replace(' ', '\u00a0')}` : '');

/* Where most people of a state live. A state with two clocks can be an hour off, which matters only around midnight. */
const ZONES: Record<string, string> = {
  ...Object.fromEntries('al ar ia il ks la mn mo ms nd ne ok sd tn tx wi'.split(' ').map((s) => [s, 'America/Chicago'])), ...Object.fromEntries('co id mt nm ut wy'.split(' ').map((s) => [s, 'America/Denver'])),
  ...Object.fromEntries('ca nv or wa'.split(' ').map((s) => [s, 'America/Los_Angeles'])), az: 'America/Phoenix', ak: 'America/Anchorage', hi: 'Pacific/Honolulu', pr: 'America/Puerto_Rico', vi: 'America/Puerto_Rico', gu: 'Pacific/Guam', mp: 'Pacific/Guam', as: 'Pacific/Pago_Pago',
};
export const zoneOf = (state: string) => ZONES[state] ?? 'America/New_York';
/** The date in the city, whatever the clock of the reader says. */
export function todayIn(zone: string, now = new Date()): string {
  const part = Object.fromEntries(new Intl.DateTimeFormat('en-US', { timeZone: zone, year: 'numeric', month: '2-digit', day: '2-digit' }).formatToParts(now).map((p) => [p.type, p.value]));
  return `${part.year}-${part.month}-${part.day}`;
}

/** "Tuesday, December 29, 2026, at 9 am", which is right on any day. */
export const inFull = (date: string, time = '') => `${weekday(date)}, ${plain(date)}, ${date.slice(0, 4)}${time && `,${at(time)}`}`;
/** The same as somebody would say it today: "tomorrow at 9 am", "Tuesday at 9 am", "Wednesday, January 13, at 7 pm". */
export function spoken(date: string, today: string, time = ''): string {
  const days = daysBetween(today, date), evening = /pm$/.test(time) && Number.parseInt(time, 10) % 12 >= 5;
  if (days === 0) return `${evening ? 'tonight' : 'today'}${at(time)}`;
  if (days === 1 || days === -1) return `${days === 1 ? 'tomorrow' : 'yesterday'}${at(time)}`;
  if (days > 1 && days < 7) return weekday(date) + at(time);
  return Math.abs(days) > 300 ? inFull(date, time) : `${weekday(date)}, ${plain(date)}${time && `,${at(time)}`}`;
}
/** The day at the front of a line of the calendar. */
export const short = (date: string, today?: string): [day: string, date: string] => {
  const days = today ? daysBetween(today, date) : NaN;
  return [days === 0 ? 'Today' : days === 1 ? 'Tomorrow' : weekday(date).slice(0, 3), `${plain(date).replace(/^(\w{3})\w+/, '$1')}`];
};

export const agendaSays = ({ agenda, items }: Pick<Next, 'agenda' | 'items'>) => (agenda === 'out' ? `The agenda is out${items ? `, with ${items} items` : ''}.` : agenda ? 'The agenda isn’t out yet.' : '');

/** The line about the next meeting for whoever reads without a script, such as a search engine, from the day after that meeting. It is true on any day. */
export function onceOver(f: Facts): { 'data-here': string; 'data-then': string } | undefined {
  const dates = [...new Set(f.next.map((n) => n.date))];
  return dates.length ? { 'data-here': new Date(noon(dates[0]) + 864e5).toISOString().slice(0, 10), 'data-then': `We know of ${dates.length > 1 ? 'meetings' : 'a meeting'} on ${list(dates.slice(0, 3).map(day))}.` } : undefined;
}
/** A line of "This week in Fresno": a question, its answer with the number between ** marks, and where it leads. */
export interface Row { kind: 'meeting' | 'vote'; date: string; question: string; answer: string; then?: ReturnType<typeof onceOver>; more: string; href: string }
export interface Week { heading: string; rows: Row[]; all: { says: string; href: string }[]; calendar?: { says: string; href: string; /** For Apple's phones and computers, where it keeps itself up to date. */ live: string } }
/** At most two rows for the page of a place: when its council meets next, and the last vote that split. Nothing when there is neither. A meeting whose day has passed is never the next one. */
export function thisWeek(f: Facts, today?: string): Week | undefined {
  const [next] = f.next.filter((n) => !today || n.date >= today), { last } = f, council = f.who.replace(/^.*?[’']s? /, ''), rows: Row[] = [];
  if (next) rows.push({ kind: 'meeting', date: next.date, question: `When does the ${council} meet${f.agendas ? '' : ' next'}?`, answer: `**${(today ? spoken(next.date, today, next.at) : inFull(next.date, next.at)).replace(/^t/, 'T')}.**`, more: agendaSays(next), href: `/${f.id}/ask/minutes`, ...(!today && { then: onceOver(f) }) });
  if (last) rows.push({ kind: 'vote', date: last.date, question: `What did it split on last?`, answer: `${last.title}. ${last.what}, **${last.count.join(' to ')}**.`, more: `${plain(last.date)}${today && daysBetween(last.date, today) < 300 ? '' : `, ${last.date.slice(0, 4)}`}.`, href: `/${f.id}/ask/decisions/${last.id}` });
  if (!rows.length) return undefined;
  const near = !!today && rows.some((r) => Math.abs(daysBetween(today, r.date)) < 7);
  return {
    heading: near ? `This week in ${f.name}` : f.who, rows, all: [{ says: 'All meetings', href: `/${f.id}/meetings` }, ...(f.laws ? [{ says: 'All votes', href: `/${f.id}/laws` }] : [])],
    ...(next && { calendar: { says: 'Put it in my calendar', href: `/${f.id}/council.ics`, live: `webcal://civic.sh/${f.id}/council.ics` } }),
  };
}

/** The same as the page shows it. Each row opens an answer of its own, where it can be sent. */
export const weekHtml = (w: Week) => `<h2>${esc(w.heading)}</h2><ul class="rows3">${w.rows.map((r) => `<li><a href="${esc(r.href)}"><span class="q">${esc(r.question)}</span> <span class="a"${r.then ? ` data-here="${r.then['data-here']}" data-then="${esc(r.then['data-then'])}"` : ''}>${marked(r.answer)}</span>${r.more && ` <small>${esc(r.more)}</small>`}</a></li>`).join('')}</ul><p class="ways">${w.all.map((a) => `<a href="${esc(a.href)}">${esc(a.says)}</a>`).join('')}${w.calendar ? `<a href="${esc(w.calendar.href)}" data-live="${esc(w.calendar.live)}">${esc(w.calendar.says)}</a>` : ''}</p>`;

/** "Fresno’s council meets Tuesday at 9 am." Nothing when no coming meeting of its own is known. */
export function nextUp(f: Facts, today?: string): string | undefined {
  const next = f.next.find((n) => !today || n.date >= today);
  return next && `${f.who} meets ${today ? spoken(next.date, today, next.at) : inFull(next.date, next.at)}.`;
}

/** Over a list of what is on an agenda. Once the meeting is over, the page says that it doesn't have the result. */
export function agendaLine(date: string, looked: string, today?: string): [day: string, says: string] {
  if (!today) return [`${inFull(date)}.`, `Nothing here was decided when we last looked, on ${plain(looked)}.`];
  return date >= today ? [`${spoken(date, today).replace(/^t/, 'T')}.`, 'Nothing here is decided yet.'] : [`${plain(date)}.`, 'This meeting is over. What came of it isn’t here yet.'];
}
