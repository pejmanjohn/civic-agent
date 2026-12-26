/* What a page about a place goes through on its way out, whoever drew it and whenever: the site's build weeks ago, the Worker just now, or the Worker
   yesterday, kept since. Plain text in and out, so that the Worker, the local server and the checks run the same lines. No Node, no Astro and no database here.

   The website of a place, and the same for its JSON (mcp/src/place-page.ts asks, and this takes out):
   1. Known to be lost: its link and every search on that address never leave. What to take out stands in the page itself, so no other file has to be read for it.
   2. Nobody can say within a second: a page that is drawn or handed out finished leaves the website out, and is kept for minutes only. A copy that was checked when it
      was made stays, for a day at the most. An answer that comes later than that second changes nothing, also when it is "lost".
   3. Known to be fine: the link stands.
   It is about addresses that somebody else can own. Only the federal registry gives out .gov names, so a document on one keeps its link, also when the place has lost
   its own website (stillTheirs in mcp/src/data.ts). And a source always keeps its name, even where its link goes.

   And the day: a page that is built can't know on what day it is read. What is over leaves, and what holds from then on comes forward. */

/** Where the element that begins at `from` ends. Elements of one name can stand inside each other. */
function endOf(html: string, tag: string, from: number): number {
  const each = new RegExp(`<(/?)${tag}\\b[^<>]*>`, 'g');
  each.lastIndex = from;
  for (let deep = 0, m; (m = each.exec(html)); ) { deep += m[1] ? -1 : 1; if (!deep) return each.lastIndex; }
  return -1;
}

export const nextDay = (day: string) => new Date(Date.parse(day) + 864e5).toISOString().slice(0, 10), dayBefore = (day: string) => new Date(Date.parse(day) - 864e5).toISOString().slice(0, 10);
/** One part of a page, drawn once for each stretch of days on which it says something else: today's, and those after some of `ends`, the days after which
    it could. Its first line, its rows, its windows and its counts belong together, so they change together. Only today's is there to see. */
export function inTime(today: string, ends: Iterable<string>, draw: (day: string) => string): string {
  const all = [{ from: today, html: draw(today) }];
  for (const from of [...new Set(ends)].filter((d) => d >= today).toSorted().map(nextDay)) { const html = draw(from); if (html !== all.at(-1)!.html) all.push({ from, html }); }
  return all.length === 1 ? all[0]!.html : all.map(({ from, html }, i) => { const tag = i ? 'template' : 'div', next = all[i + 1]?.from; return `<${tag} data-days="${i ? from : ''}..${next ? dayBefore(next) : ''}">${html}</${tag}>`; }).join('');
}

const VERSION = /<(div|template) data-days="([\d-]*)\.\.([\d-]*)">/g, OPEN = /<([a-z][a-z0-9]*)\b[^<>]*?\sdata-until="(\d{4}-\d\d-\d\d)"[^<>]*>/g;
/** Cuts elements out of a page. `kept` says what of an element stays: nothing, or the part of it from one place to another. */
function cut(html: string, find: RegExp, kept: (m: RegExpExecArray, at: number, end: number) => string | undefined): string {
  let out = '', at = 0;
  find.lastIndex = 0;
  for (let m; (m = find.exec(html)); ) {
    const end = endOf(html, m[1]!, m.index), stays = end < 0 ? undefined : kept(m, m.index, end);
    /* Half a page is worse than an old line. */
    if (stays === undefined) continue;
    out += html.slice(at, m.index) + stays;
    at = find.lastIndex = end;
  }
  return out + html.slice(at);
}
const THEN = /<([a-z][a-z0-9]*)\b(?=[^<>]*?\sdata-(from|here)="(\d{4}-\d\d-\d\d)")(?=[^<>]*?\sdata-then="([^"]*)")[^<>]*>/g;
/** The page as it is on that day: of each part that has several versions the one for the day, no line of which `data-until`, the last day on which it holds, is
    over, and in each element with `data-then` those words, from the day in `data-here` or `data-from` on. `today` is the day where the place is. A term in
    Congress ends at noon in Washington, so `term` is a day that begins then, and `data-from` goes by it (seats.ts). */
export function onDay(html: string, today: string, term = today): string {
  const whole = cut(html, VERSION, ([open, tag, from, to], at, end) => ((!from || from <= today) && (!to || today <= to) ? html.slice(at + open.length, end - tag!.length - 3) : ''));
  const now = cut(whole, OPEN, ([, , day]) => (day! < today ? '' : undefined));
  return cut(now, THEN, ([open, tag, clock, from, then]) => (from! <= (clock === 'from' ? term : today) ? `${open}${then}</${tag}>` : undefined));
}

const attribute = (tag: string, name: string) => new RegExp(`\\s${name}="([^"]*)"`).exec(tag)?.[1];
const plain = (host: string) => host.toLowerCase().replace(/^www\./, ''), hostOf = (url: string) => (URL.canParse(url) ? plain(new URL(url).hostname) : ''), decoded = (s: string) => s.replace(/&(?:#(\d+)|#x([\da-f]+)|(amp|quot|lt|gt|apos));/gi, (_, ten, hex, name) => (name ? { amp: '&', quot: '"', lt: '<', gt: '>', apos: "'" }[(name as string).toLowerCase()]! : String.fromCodePoint(Math.min(0x10ffff, parseInt(ten ?? hex, ten ? 10 : 16)))));

export interface Site { id: string; website: string }
/** The websites that a page can lead to and somebody else can have by now: of its place, its county and its state. The build writes them into the head of every
    page about a place (components/Head.astro), each with its id, and they never leave. */
const NAMED = /<meta name="websites" content="([^"]*)">/;
const undone = (s: string) => { try { return decodeURIComponent(s); } catch { return s; } };
export const sitesLine = (sites: Site[]): string => sites.filter((s) => s.website).map((s) => `${s.id} ${encodeURIComponent(s.website)}`).join(' ');
export function sitesIn(html: string, id: string): Site[] {
  const line = (NAMED.exec(html)?.[1] ?? '').split(' ').filter(Boolean), all: Site[] = [];
  /* The address is encoded, so that it comes back letter for letter, however a template escapes what it writes. One other letter, and nobody would know it as the lost one. */
  for (let i = 0; i + 1 < line.length; i += 2) all.push({ id: line[i]!, website: undone(line[i + 1]!) });
  /* The one that the page calls the place's own is there also when the head doesn't have it. */
  for (const [tag] of html.matchAll(/<a\b[^<>]*\sdata-website="[^"][^<>]*>/g)) { const website = decoded(attribute(tag, 'href') ?? ''); if (!all.some((s) => s.website === website || (hostOf(website) && hostOf(s.website) === hostOf(website)))) all.push({ id, website }); }
  return all;
}
/** What is known of a website: `true` when somebody else has it, and `undefined` when nobody can say in time. */
export type Known = boolean | undefined;
/** Rule 1 and rule 2. Every link to such a website, and every search on it, becomes a search of the whole web. A document that was there isn't theirs any more, so its words
    stay and the link goes. One on a .gov address keeps it. */
export function withoutSites(html: string, sites: (Site & { lost: Known })[]): string {
  const out = sites.filter((s) => s.lost !== false).map((s) => ({ website: s.website, host: hostOf(s.website) })), bare = html.replace(NAMED, '');
  if (!out.length) return bare;
  return bare.replace(/<a\b[^<>]*>[\s\S]*?<\/a>/g, (link) => {
    const [open] = /^<a\b[^<>]*>/.exec(link)!, inside = link.slice(open.length, -4), sought = attribute(open, 'data-search'), own = /\sdata-website="[^"]/.test(open), look = /\sdata-look="/.test(open);
    const to = decoded(attribute(open, 'href') ?? ''), there = URL.canParse(to) ? new URL(to) : undefined, theirs = plain(there?.hostname ?? '');
    const hit = out.some(({ website, host }) => {
      /* An address that isn't one can still be the link that the page calls theirs. */
      if (own && to === website) return true;
      if (!host) return false;
      if (theirs === host || theirs.endsWith(`.${host}`)) return own || look || !theirs.endsWith('.gov');
      const on = new RegExp(`(?:^|\\s)site:(?:www\\.)?${host.replaceAll('.', '\\.')}(?:\\s|$)`, 'i');
      return [...(there?.searchParams.values() ?? [])].some((v) => on.test(v));
    });
    if (!hit) return link;
    if (!sought) return inside;
    return `${(own ? open.replace(/\sdata-search="[^"]*"/, '') : open).replace(/\shref="[^"]*"/, () => ` href="${sought}"`).replace(/\sdata-website="[^"]*"/, ' data-website')}${own ? `Search the web for ${inside}` : look ? 'Search the web' : inside}</a>`;
  });
}
/** The page as its file says it, before any day in it is over, with every website still its own. */
export const asBuilt = (html: string): string => withoutSites(onDay(html, ''), []);
