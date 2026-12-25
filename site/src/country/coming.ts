/* What a place's page says while one of its records is on its way, step by step, from /live.json.
   No page and no database here, so the words can be read and tried on their own. */
import type { Given, Live, Step } from './live.ts';

/** `in` is merged, and the site isn't published with it yet. `here` is published, and this copy of the page is older. */
export type Stage = Step | 'in' | 'here';
export interface Coming { record: string; stage: Stage; title: string; says: string }

/** What a record is called after a place's name, and whether it is many things. */
const CALLED: Record<string, [name: string, many: boolean]> = {
  officials: ['list of people in office', false], meetings: ['meetings', true], laws: ['votes and laws', true], elections: ['election results', true],
  budget: ['budget', false], spending: ['spending', false], taxes: ['taxes', true], payments: ['payments', true],
  services: ['service records', true], results: ['results', true], audits: ['audits', true], lawsuits: ['claims and lawsuits', true],
};
export const RECORDS = Object.keys(CALLED);

const HOUR = 36e5, LOGIN = /^[A-Za-z0-9](?:[A-Za-z0-9-]{0,37}[A-Za-z0-9])?$/;
export function ago(since: string, now = Date.now()): string {
  const m = Math.max(1, Math.round((now - Date.parse(since)) / 6e4)), h = Math.round(m / 60), many = (n: number, what: string) => `${n} ${what}${n === 1 ? '' : 's'} ago`;
  return m < 60 ? many(m, 'minute') : h < 48 ? many(h, 'hour') : many(Math.round(m / 1440), 'day');
}

/** "The Town of Naples’s", "Marfa’s", "Yellow Springs’" */
const whose = (name: string) => `${name.replace(/^(?=(?:Town|Village|City) of )/, 'The ')}${name.endsWith('s') ? '’' : '’s'}`;
const WEEK = 7 * 24 * HOUR;
/** What a page says of the addresses that people gave for its place. `fresh` stands at its top, for whoever comes to see if it arrived, and the rest beside the line to paste. No time is
    promised, because nobody knows when the program gets to it. An address stands here only when it is the place's own. */
export function gave(given: Given[], name: string, now = Date.now()): { fresh: boolean; says: string; website?: string }[] {
  const said: { fresh: boolean; says: string; website?: string }[] = [], owner = whose(name), its = owner.replace(/^The/, 'the');
  const fresh = (g: Given) => now - Date.parse(g.since) < WEEK, page = (g: Given, whose: string) => (g.record === 'website' ? `${whose} own website` : `a page for ${whose} ${CALLED[g.record]?.[0] ?? 'records'}`);
  const list = (all: Given[]) => all.map((g, i) => `${i ? (i < all.length - 1 ? ', ' : all.length > 2 ? ', and ' : ' and ') : ''}${page(g, i ? 'its' : its)}`).join('');
  const site = given.find((g) => g.record === 'website'), pages = given.filter((g) => g.needs && !g.with);
  /* Whoever sent one page sent one thing. The website that it is on is only a part of what happens next. */
  const part = site?.state === 'waiting' && pages.some((g) => g.since === site.since);
  /* What happens next with one of them. Nobody has opened it yet, so it is a page for the budget, and not the page where the budget is. */
  const next = (g: Given) =>
    g.record === 'website' ? 'A program checks that it is theirs. Only then is it shown here.'
    : g.needs && g.with === 'github' ? `We don’t know yet if the website it is on is ${its} own, so it waits.`
    : g.needs && site?.state !== 'shown' ? `A program checks if the website it is on is ${its} own. Then an agent takes it from there.`
    : 'An agent takes it from here.';
  /* One paragraph at most stands above the place's own answer. So a page that waits speaks, and the website gets a few words after it. */
  for (const now of [true, false]) {
    const wait = given.filter((g) => g.state === 'waiting' && fresh(g) === now && !(part && g === site)), [g] = wait;
    let says = '';
    if (wait.length === 1) {
      const who = g.who && LOGIN.test(g.who) ? `@${g.who}` : 'Somebody', what = g.record === 'website' ? `the address of ${its} own website` : page(g, its);
      says = g.needs && !g.with && site?.state === 'unsure' ? `${who} sent ${what}. We couldn’t confirm that the website it is on is ${its} own, so nothing from it is shown.` : `${who} sent ${what} ${ago(g.since)}. ${next(g)}`;
    }
    const also = !!site && fresh(site) === now && (site.state === 'shown' || (site.state === 'unsure' && now)), many = ['Two', 'Three', 'Four', 'Five'][wait.length - 2] ?? wait.length;
    if (wait.length > 1) says = also ? `${many} addresses wait to be checked: ${list(wait)}.` : `${many} addresses came in, the last one ${ago(g.since)}: ${list(wait)}. Each is checked before anything is shown here.`;
    if (site?.state === 'shown' && site.website && fresh(site) === now)
      said.push({ fresh: now, says: says ? `${says} ${owner} own website is here now, too:` : `${owner} own website is here now, thanks to somebody who sent an address. ${site.by === 'list' ? 'The federal list of .gov names says that it is theirs' : 'A program could tell that it is theirs'}:`, website: site.website });
    else if (site?.state === 'unsure' && now && fresh(site) && !(wait.length === 1 && g.needs))
      said.push({ fresh: now, says: says ? `${says} We couldn’t confirm an address for ${its} own website, so it isn’t shown.` : `Somebody sent an address for ${its} own website. We couldn’t confirm that it is ${its} own, so it isn’t shown.` });
    else if (says) said.push({ fresh: now, says });
  }
  return said;
}

function words(name: string, record: string, stage: Stage, since: string, by: string | null | undefined, lit: boolean, now: number): Coming {
  const [what, many] = CALLED[record] ?? ['new record', false], owner = whose(name);
  const one = !many || lit, [are, their, them, they] = one ? ['is', 'its', 'it', 'It'] : ['are', 'their', 'them', 'They'], thing = lit ? `An update to ${owner.replace(/^The/, 'the')} ${what}` : `${owner} ${what}`;
  const when = ago(since, now), sent = `Sent ${when}${by && LOGIN.test(by) ? ` by @${by}` : ''}.`, coming = `${thing} ${are} on ${their} way in.`;
  const said: Record<Stage, Omit<Coming, 'record' | 'stage'>> = {
    held: { title: `${thing} ${are} being added right now.`, says: `An agent began ${when}. When it is done, a machine checks ${them} against the official page.` },
    sent: { title: coming, says: `${sent} A machine is checking ${them} against the official page.` },
    checked: { title: coming, says: `${sent} A machine found every number in the document.` },
    ready: { title: coming, says: `${sent} The checks are done, and ${they.toLowerCase()} ${one ? 'goes' : 'go'} in next.` },
    in: { title: `${thing} ${are} in.`, says: `${they} ${one ? 'shows' : 'show'} here with the next update.` },
    here: { title: `${thing} ${are} here.`, says: `Load this page again to see ${them}.` },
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
