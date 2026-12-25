/* What a place's page says while one of its records is on its way, step by step, from /live.json.
   No page and no database here, so the words can be read and tried on their own. */
import type { Live, Step } from './live.ts';

/** `in` is merged, and the site isn't published with it yet. `here` is published, and this copy of the page is older. */
export type Stage = Step | 'in' | 'here';
export interface Coming { record: string; stage: Stage; title: string; says: string; /** On its own square. */ short: string }

/** What a record is called after a place's name, and whether it is many things. */
const CALLED: Record<string, [name: string, many: boolean]> = {
  officials: ['list of people in office', false], meetings: ['meetings', true], laws: ['votes and laws', true], elections: ['election results', true],
  budget: ['budget', false], spending: ['spending', false], taxes: ['taxes', true], payments: ['payments', true],
  services: ['service records', true], results: ['results', true], audits: ['audits', true], lawsuits: ['claims and lawsuits', true],
};
export const calledAfter = (record: string) => CALLED[record]?.[0];

const HOUR = 36e5, LOGIN = /^[A-Za-z0-9](?:[A-Za-z0-9-]{0,37}[A-Za-z0-9])?$/;
export function ago(since: string, now = Date.now()): string {
  const m = Math.max(1, Math.round((now - Date.parse(since)) / 6e4)), h = Math.round(m / 60), many = (n: number, what: string) => `${n} ${what}${n === 1 ? '' : 's'} ago`;
  return m < 60 ? many(m, 'minute') : h < 48 ? many(h, 'hour') : many(Math.round(m / 1440), 'day');
}

function words(name: string, record: string, stage: Stage, since: string, by: string | null | undefined, lit: boolean, now: number): Coming {
  const [what, many] = CALLED[record] ?? ['new record', false], owner = `${name.replace(/^(?=(?:Town|Village|City) of )/, 'The ')}${name.endsWith('s') ? '’' : '’s'}`;
  const one = !many || lit, [are, their, them, they] = one ? ['is', 'its', 'it', 'It'] : ['are', 'their', 'them', 'They'], thing = lit ? `An update to ${owner.replace(/^The/, 'the')} ${what}` : `${owner} ${what}`;
  const when = ago(since, now), sent = `Sent ${when}${by && LOGIN.test(by) ? ` by @${by}` : ''}.`, coming = `${thing} ${are} on ${their} way in.`;
  const said: Record<Stage, Omit<Coming, 'record' | 'stage'>> = {
    held: { title: `${thing} ${are} being added right now.`, says: `An agent began ${when}. When it is done, a machine checks ${them} against the official page.`, short: `Being added, ${when}` },
    sent: { title: coming, says: `${sent} A machine is checking ${them} against the official page.`, short: `Sent ${when}` },
    checked: { title: coming, says: `${sent} A second agent reads ${them} next.`, short: 'Waiting for a reader' },
    ready: { title: coming, says: `${sent} The checks are done, and ${they.toLowerCase()} ${one ? 'goes' : 'go'} in next.`, short: 'Going in next' },
    in: { title: `${thing} ${are} in.`, says: `${they} ${one ? 'shows' : 'show'} here with the next update.`, short: 'In. Shows here soon' },
    here: { title: `${thing} ${are} here.`, says: `Load this page again to see ${them}.`, short: 'Load the page again' },
  };
  return { record, stage, ...said[stage] };
}

/** What is on its way for a place, the furthest along first. `lit` are the records that its page shows already. */
export function onTheWay(live: Partial<Pick<Live, 'now' | 'new'>>, place: string, name: string, lit: string[], now = Date.now()): Coming[] {
  const merged = (live.new ?? []).filter((n) => n.place === place && !lit.includes(n.record) && n.steps?.merged && (!n.steps.on || now - Date.parse(n.steps.on) < HOUR));
  const being = (live.now ?? []).filter((n) => n.place === place && !merged.some((m) => m.id === n.id)), order: Step[] = ['ready', 'checked', 'sent', 'held'];
  const all = [
    ...merged.map((n) => words(name, n.record, n.steps.on ? 'here' : 'in', n.steps.merged!, n.by, false, now)),
    ...order.flatMap((step) => being.filter((n) => n.step === step).map((n) => words(name, n.record, step, n.since, n.by, lit.includes(n.record), now))),
  ];
  /* A state can have two files for one record. The one that is furthest along speaks for both. */
  return all.filter((c, i) => all.findIndex((x) => x.record === c.record) === i);
}
