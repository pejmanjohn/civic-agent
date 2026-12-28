/* Tries the first lines of a council's page on every kind of day, and reads every meeting and decision that a program
   wrote in places/ to see that the page understands all of its words. CIVIC_PLACES reads another folder.
   node scripts/check-council.mjs */
import assert from 'node:assert/strict';
import * as words from '../src/country/council-words.ts';
import { calendarFile, utc } from '../src/country/council-ics.ts';
import { byDay, decision, make, meant, meeting, numbered, wentBy } from '../src/country/council.ts';
import { find, folders } from '../src/country/sources.ts';

const { nextUp, todayIn, zoneOf } = words;
/* A day and its month stay on one line, which nobody sees in a test. */
const flat = (x) => JSON.parse(JSON.stringify(x).replaceAll('\u00a0', ' ')), [agendaLine, short, spoken] = ['agendaLine', 'short', 'spoken'].map((f) => (...given) => flat(words[f](...given)));

const people = { place: 'vt/x', entries: [1, 2].map((n) => ({ place: 'vt/x', record: 'officials', title: `Council member, Ward ${n}`, date: '', until: '2028-02' })) };
assert.equal(numbered(people, new Date('2028-02-29T12:00Z')), true);
assert.equal(numbered(people, new Date('2028-03-01T12:00Z')), false);
assert.equal(words.afterTerm('2028-02'), '2028-03-01');
assert.equal(words.afterTerm('2027-12'), '2028-01-01');
assert.equal(words.termWhen('2028-02'), 'in February 2028');
assert.equal(words.termWhen('2028-02-29'), 'on February 29, 2028');

/* ---------- the same page on different days ---------- */
const next = (date, more = {}) => ({ date, at: '9 am', room: 'Council Chambers', agenda: 'out', items: 14, url: `https://x.gov/${date}`, ...more });
const fresno = { id: 'ca/fresno', name: 'Fresno', laws: true, last: { id: 'item-7', date: '2026-12-17', title: 'A new park', what: 'Passed', count: [5, 2] }, who: 'Fresno’s council', whose: 'city', zone: 'America/Los_Angeles', next: [next('2026-12-29'), next('2027-01-14', { at: '6:30 pm', agenda: 'not yet', items: undefined })] };
/* ---------- two rows for the page of a place ---------- */
{
  const said = (f, today) => { const w = words.thisWeek(f, today) && flat(words.thisWeek(f, today)); return w && [w.heading, ...w.rows.map((r) => `${r.question} ${r.answer} ${r.more} ${r.href}`), w.all.map((a) => a.says).join(', '), w.calendar?.href]; };
  assert.deepEqual(said(fresno, '2026-12-24'), ['This week in Fresno', 'When does the council meet next? **Tuesday at 9 am.** The agenda is out, with 14 items. /ca/fresno/ask/minutes', 'What did it split on last? A new park. Passed, **5 to 2**. December 17. /ca/fresno/ask/decisions/item-7', 'All meetings, All votes', '/ca/fresno/council.ics']);
  assert.deepEqual(said(fresno), ['Fresno’s council', 'When does the council meet next? **Tuesday, December 29, 2026, at 9 am.** The agenda is out, with 14 items. /ca/fresno/ask/minutes', 'What did it split on last? A new park. Passed, **5 to 2**. December 17, 2026. /ca/fresno/ask/decisions/item-7', 'All meetings, All votes', '/ca/fresno/council.ics']);
  assert.equal(said(fresno, '2026-12-29')[1].slice(0, 48), 'When does the council meet next? **Today at 9 am');
  assert.deepEqual(said({ ...fresno, last: undefined, laws: false, next: [] }), undefined);
  assert.equal(said(fresno, '2027-02-01')[0], 'Fresno’s council');
  assert.equal(said({ ...fresno, who: 'Rutland’s Select Board' }, '2026-12-24')[1].slice(0, 36), 'When does the Select Board meet next');
}
/* ---------- the calendar file ---------- */
{
  assert.deepEqual([utc('2026-12-29', '9 am', 'America/Los_Angeles'), utc('2026-07-07', '6:30 pm', 'America/Los_Angeles'), utc('2027-03-14', '12 pm', 'America/New_York'), utc('2026-12-29', '12 am', 'Pacific/Honolulu'), utc('2026-12-29', '', 'America/Chicago')], ['20261229T170000Z', '20260708T013000Z', '20270314T160000Z', '20261229T100000Z', undefined]);
  const file = calendarFile({ ...fresno, next: [next('2026-12-29', { room: 'Room 3; City Hall, 2600 Fresno Street, on the second floor, beside the stairs' }), next('2026-12-31', { at: '' })] }, new Date('2026-12-24T12:00:00Z')), lines = file.split('\r\n');
  assert.ok(lines.every((l) => Buffer.byteLength(l) <= 75) && file.endsWith('END:VCALENDAR\r\n') && !/[^\r]\n/.test(file));
  const whole = file.replaceAll('\r\n ', '');
  for (const part of ['DTSTART:20261229T170000Z', 'LOCATION:Room 3\\; City Hall\\, 2600 Fresno Street\\, on', 'SUMMARY:Fresno’s council meets', 'DTSTART;VALUE=DATE:20261231', 'DTEND;VALUE=DATE:20270101']) assert.ok(whole.includes(part), part);
  assert.equal(new Set(whole.match(/UID:.*/g)).size, 2);
}
const meets = (f, today) => flat(words.thisWeek(f, today) ?? { rows: [] }).rows.find((r) => r.kind === 'meeting')?.answer;
for (const [today, says] of [
  [undefined, '**Tuesday, December 29, 2026, at 9 am.**'], ['2026-12-20', '**Tuesday, December 29, at 9 am.**'], ['2026-12-22', '**Tuesday, December 29, at 9 am.**'], ['2026-12-23', '**Tuesday at 9 am.**'],
  ['2026-12-28', '**Tomorrow at 9 am.**'], ['2026-12-29', '**Today at 9 am.**'], ['2026-12-30', '**Thursday, January 14, at 6:30 pm.**'], ['2027-01-14', '**Tonight at 6:30 pm.**'], ['2027-01-15', undefined],
]) assert.equal(meets(fresno, today), says, `on ${today}`);
/* A meeting whose day has passed is never the next one, on any day of two years. */
for (let day = Date.parse('2026-06-01T12:00:00Z'); day < Date.parse('2028-06-01'); day += 864e5) {
  const today = new Date(day).toISOString().slice(0, 10), row = words.thisWeek(fresno, today)?.rows.find((r) => r.kind === 'meeting');
  assert.ok(row ? row.date >= today : today > '2027-01-14', today);
}
assert.deepEqual([short('2026-12-29', '2026-12-29'), short('2026-12-30', '2026-12-29'), short('2027-01-05')], [['Today', 'Dec 29'], ['Tomorrow', 'Dec 30'], ['Tue', 'Jan 5']]);
assert.deepEqual([undefined, '2026-12-28', '2026-12-29', '2026-12-30', '2027-01-15'].map((today) => flat(nextUp(fresno, today) ?? 'none')), ['Fresno’s council meets Tuesday, December 29, 2026, at 9 am.', 'Fresno’s council meets tomorrow at 9 am.', 'Fresno’s council meets today at 9 am.', 'Fresno’s council meets Thursday, January 14, at 6:30 pm.', 'none']);
assert.deepEqual([agendaLine('2026-12-29', '2026-12-24')[1], agendaLine('2026-12-29', '2026-12-24', '2026-12-28'), agendaLine('2026-12-29', '2026-12-24', '2026-12-30')], ['Nothing here was decided when we last looked, on December 24.', ['Tomorrow.', 'Nothing here is decided yet.'], ['December 29.', 'This meeting is over. What came of it isn’t here yet.']]);
assert.equal(spoken('2026-12-29', '2026-12-29', '12 pm'), 'today at 12 pm');
/* The day in the city counts, not the day of the reader. */
const late = new Date('2026-12-30T06:30:00Z');
assert.deepEqual(['ca', 'tx', 'ny', 'hi'].map((s) => todayIn(zoneOf(s), late)), ['2026-12-29', '2026-12-30', '2026-12-30', '2026-12-29']);

/* A city that hasn't answered for days. What was ahead is over now, and a board's meeting is still not the council's. */
const row = (id, date, title, text, status, where = '') => ({ id, date, title, text, status, where, url: 'https://x.gov/' });
const folder = (name, entries, votes = [], covers = '') => ({ id: `ca/x/${name}`, place: 'ca/x', name, entries, votes, meta: { adapter: 'legistar', title: name, retrieved: '2026-12-24', covers } });
const x = (day, more = {}) => make({ id: 'ca/x', name: 'X', kind: 'city', state: 'ca' }, { meetings: folder('meetings', [
  row('meeting-3', '2026-12-29', 'City Council', '9 am, Hall. The agenda is out.', 'planned'), row('meeting-9', '2026-12-28', 'Tree Board', "6 pm. The city says this meeting won't take place as planned.", 'cancelled'),
  row('meeting-2', '2026-12-17', 'City Council', '9 am, Hall. The council voted 12 times. No vote was split.', 'done'), row('meeting-1', '2026-12-03', 'City Council', '9 am, Hall. The council voted 9 times. 2 votes were split.', 'done'),
], [], 'Every meeting for 60 days, and past meetings of the City Council.'), ...more }, new Date(`${day}T20:00:00Z`));
assert.equal(meets(x('2026-12-24').facts, '2026-12-24'), '**Tuesday at 9 am.**');
assert.equal(meets(x('2027-01-02').facts, '2027-01-02'), undefined);
assert.deepEqual(x('2027-01-02').past.map((m) => m.date), ['2026-12-29', '2026-12-17', '2026-12-03']);
/* A town whose agendas we read, and no calendar. Nobody can say which meeting is next, and of two on one day the regular one comes first, with the other below. */
{
  const agenda = (id, date, text, status) => row(id, date, 'City Council', text, status), town = folder('meetings', [
    agenda('meeting-8', '2027-01-05', 'A work session. The agenda is out.', 'planned'), agenda('meeting-7', '2027-01-05', 'The agenda is out.', 'planned'),
    agenda('meeting-6', '2026-12-15', 'A work session. The agenda is out.', 'done'), agenda('meeting-5', '2026-12-15', 'The agenda is out, with minutes beside it.', 'done'),
  ], [], "Every board's meetings for the next 60 days with an agenda on the city's own site, and the City Council's last ones with their minutes.");
  town.meta.adapter = 'agendacenter';
  const c = make({ id: 'ca/x', name: 'X', kind: 'city', state: 'ca' }, { meetings: town }, new Date('2026-12-24T20:00:00Z')), week = flat(words.thisWeek(c.facts, '2026-12-24'));
  assert.deepEqual([week.rows[0].question, week.rows[0].answer, c.facts.next[0].url === c.coming.find((m) => m.id === 'meeting-7').url], ['When does the council meet?', '**Tuesday, January 5.**', true]);
  assert.deepEqual([c.past.length, byDay(c).map((m) => m.id), wentBy(c.past.find((m) => m.id === 'meeting-6'))], [2, ['meeting-5'], 'A work session. The agenda is out.']);
  assert.equal(wentBy(c.past.find((m) => m.id === 'meeting-5')), 'The agenda is out, with minutes beside it.');
}
/* "No vote was split" is said only where the city wrote down who voted how, and 0 to 7 is nobody's split. */
const laws = folder('laws', [row('item-1', '2026-12-17', 'Buy a bus', "Passed. The city's record doesn't say how each member voted.", 'done', 'meeting 2, item 1'), row('item-2', '2026-12-03', 'Sell a bus', 'Failed, 0 to 2. No: A, B.', 'done', 'meeting 1, item 2'), row('item-3', '2026-12-03', 'Paint a bus', 'Passed, 1 to 1. No: B.', 'done', 'meeting 1, item 3')],
  [['item-2', '1', 'no'], ['item-2', '2', 'no'], ['item-3', '1', 'yes'], ['item-3', '2', 'no']].map(([entry, member, vote]) => ({ entry, member, vote, name: member === '1' ? 'A' : 'B' })));
assert.deepEqual([x('2026-12-24', { laws }).facts.last?.id, ...x('2026-12-24', { laws }).past.map(wentBy)], ['item-3', '12 votes.', '9 votes, 1 of them split.']);

/* Four who said yes to turning a request down didn't say yes to the request. */
assert.deepEqual(['Passed', 'Failed on its first vote', 'Turned down', 'Put off', 'A try to put it off failed', 'A try to change it failed', 'A try to take it off the agenda failed', 'A try to let the veto stand failed', 'A motion "to delete Item 9 from the agenda" passed'].map((what) => meant({ what })),
  ['', '', 'turning it down', 'putting it off', 'putting it off', 'changing it', 'taking it off the agenda', 'letting the veto stand', '']);

/* ---------- every word the programs wrote ---------- */
const KNOWN = /^(?:The agenda (?:is out|and the minutes are out)(?:, with (?:\d+ items|minutes beside it))?\.|Minutes are out\.|The agenda isn.t out yet\.|The minutes (?:are out|aren.t final yet)\.|The city.s online list is final, and it shows no votes\.|We couldn.t see whether the agenda is out\.|None that we can read was split\.|How isn.t here, because the city.s own record of it doesn.t add up\.|(?:One vote is|\d+ votes are) left out here, because the city.s own record of (?:it|them) doesn.t add up\.|\d+ more things? (?:was|were) decided without a count of (?:its|their) own\.|The (?:council|board|commission) voted \d+ times?\.|The council decided \d+ things?\. The city.s record doesn.t say how each member voted\.|(?:No|One|\d+)(?: of the)? votes? (?:was|were) split\.|A list of \d+ items passed together, \d+ to \d+\.|(?:That vote is|One of these votes is|(?:\d+|All) of these votes are) from the clerk.s notes\.|The city says (?:this meeting|it) won.t take place as planned\.|\s)+$/;
assert.equal(wentBy(meeting({ id: 'm', date: '2026-12-01', title: 'City Council', text: "6 pm, City Hall. The council decided 12 things. The city's record doesn't say how each member voted.", status: 'done', url: '' }, true)), '12 decisions. The city’s record doesn’t say who voted how.');
const strange = [], held = folders('').filter((id) => /\/(meetings|laws)$/.test(id)).map(find).filter((s) => s?.meta.adapter);
for (const s of held) for (const e of s.entries) {
  if (s.name === 'meetings') {
    const m = meeting(e, true), rest = e.text.slice(Math.max(0, e.text.search(/\b(?:The (?:agenda|minutes|council voted|council decided|city says|city.s online)|No vote was|None that we|A list of \d|We couldn.t)/)));
    if (!KNOWN.test(rest) || m.room.includes('voted') || (/council voted/.test(e.text) && (m.votes === undefined || (m.split === undefined && !m.list && !/None that we can|How isn.t here/.test(e.text))))) strange.push(`${s.id} ${e.id}: ${e.text}`);
  } else if (e.status === 'done') {
    const d = decision(e, Map.groupBy(s.votes, (v) => v.entry)), of = (side) => d.votes.filter((v) => v.side === side).length;
    if (/\d+ to \d+/.test(e.text) !== !!d.count) strange.push(`${s.id} ${e.id}: ${e.text}`);
    if (d.votes.length && !meant(d) && !/^(Passed|Failed|Confirmed|Not confirmed|Passed with changes|Introduced|The city wrote ".+"$|A motion the city wrote down as ".+" failed$|A motion (?:".+"|about it) (?:passed|failed)$|A vote about it$|One (?:appointment|part of it) (?:passed|failed)$|Passed on its .+)/.test(d.what)) strange.push(`${s.id} ${e.id}: what was a yes for in "${d.what}"? Say it in FOR.`);
    if (d.votes.length && (of('yes') !== d.count[0] || of('no') !== d.count[1])) strange.push(`${s.id} ${e.id}: the marks would say ${of('yes')} to ${of('no')}, and the record says ${d.count.join(' to ')}`);
  }
}
if (strange.length) { console.error(`The page doesn't understand ${strange.length} of these. See meeting() and decision() in src/country/council.ts.\n${strange.slice(0, 20).join('\n')}`); process.exit(1); }
console.log(`A council's first lines are right on every day, and all ${held.reduce((n, s) => n + s.entries.length, 0).toLocaleString('en-US')} rows of ${new Set(held.map((s) => s.place)).size} councils are understood.`);
