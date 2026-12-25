/* The council's coming meetings as a calendar file. A calendar that was given its address asks again each day, so a meeting that moves,
   moves there too. No Node, no Astro and no database here. */
import { agendaSays, type Facts, type Next } from './council-words.ts';

/** RFC 5545 breaks a line after 75 bytes and marks commas, semicolons and backslashes. */
const text = (s: string) => s.replace(/[\\;,]/g, '\\$&').replace(/\s+/g, ' ').trim();
function folded(line: string): string {
  const out: string[] = [];
  let now = '', size = 0;
  for (const c of line) {
    const n = new TextEncoder().encode(c).length;
    if (size + n > 74) { out.push(now); now = ' '; size = 1; }
    now += c; size += n;
  }
  return [...out, now].join('\r\n');
}
/** 9 am in Fresno as the hour in Greenwich, whatever the season. Nothing when the city's hour can't be read. */
export function utc(date: string, time: string, zone: string): string | undefined {
  const [, h, m = '00', half] = /^(\d{1,2})(?::(\d{2}))? ([ap])m$/i.exec(time) ?? [];
  if (!h || Number(h) > 12) return undefined;
  const wanted = Date.parse(`${date}T${String((Number(h) % 12) + (half.toLowerCase() === 'p' ? 12 : 0)).padStart(2, '0')}:${m}:00Z`);
  const there = (at: number) => { const p = Object.fromEntries(new Intl.DateTimeFormat('en-US', { timeZone: zone, hourCycle: 'h23', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit' }).formatToParts(at).map((x) => [x.type, x.value])); return Date.parse(`${p.year}-${p.month}-${p.day}T${p.hour}:${p.minute}:00Z`); };
  let at = wanted;
  for (let i = 0; i < 2; i++) at += wanted - there(at);
  return stamp(at);
}
const stamp = (at: number) => new Date(at).toISOString().replace(/[-:]|\.\d{3}/g, '');
const dayAfter = (date: string) => new Date(Date.parse(`${date}T12:00:00Z`) + 864e5).toISOString().slice(0, 10).replaceAll('-', '');

function event(f: Facts, n: Next, made: string): string[] {
  const begins = utc(n.date, n.at, f.zone);
  return ['BEGIN:VEVENT', `UID:${f.id.replaceAll('/', '-')}-${n.date}-${(n.at || 'day').replace(/\W/g, '')}@civic.sh`, `DTSTAMP:${made}`,
    ...(begins ? [`DTSTART:${begins}`, 'DURATION:PT2H'] : [`DTSTART;VALUE=DATE:${n.date.replaceAll('-', '')}`, `DTEND;VALUE=DATE:${dayAfter(n.date)}`]),
    `SUMMARY:${text(`${f.who} meets`)}`, ...(n.room ? [`LOCATION:${text(n.room)}`] : []),
    `DESCRIPTION:${text([agendaSays(n), begins ? `The end is a guess. The ${f.whose} gives only the beginning.` : `The ${f.whose} gives no hour here.`, `Everything else: https://civic.sh/${f.id}`].filter(Boolean).join(' '))}`, `URL:${n.url}`, 'END:VEVENT'];
}
export function calendarFile(f: Facts, made: Date): string {
  const lines = ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//civic.sh//Councils//EN', 'CALSCALE:GREGORIAN', `X-WR-CALNAME:${text(f.who)}`, 'REFRESH-INTERVAL;VALUE=DURATION:P1D', 'X-PUBLISHED-TTL:P1D',
    ...f.next.flatMap((n) => event(f, n, stamp(made.getTime()))), 'END:VCALENDAR'];
  return `${lines.map(folded).join('\r\n')}\r\n`;
}
