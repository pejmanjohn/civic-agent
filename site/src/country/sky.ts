/* What is different here: a sentence, and the lights that prove it. Each light is a place like this one, from the least to the most, and ours is the
   brightest. Over the street they are its only stars. The words and whose light is whose come from scenes.ts, and the numbers from the files of the
   explorer, so no part of the page can disagree with another. No Node, no Astro and no database: the Worker draws it. */
import { fixed } from './amounts.ts';
import type { ExploreFile, One, Pool } from './explore.ts';
import { clusters, dollar, lightOf, signed } from './dollar.ts';
import type { Room } from './home.ts';
import { things } from './middle.ts';
import { band, beside, BOXES, ends, keyOf, lightsOf, poolOf, scale, usualOf, type Box, type Light, type MoreFile, type Spot } from './lights.ts';
import { inPicture, heavy, lines, type Scene } from './scenes.ts';
import { sendThis } from './send.ts';
import { withLead } from './lead.ts';
import { esc, marked, num } from './words.ts';

/* ---------- the picture ---------- */

const LAMP = '#ffe29a', NAMES = { phone: 3, wide: 8 }, /** Pixels on the screen for one unit, on the narrowest screen of each kind, and on one where all names have room. */ NARROW = { phone: 0.398, wide: 0.45 }, ROOMY = { phone: 0.44, wide: 0.75 }, /** So many letters' heights has the label over our own light, on 320 and on 761 pixels. */ ROOM = { phone: 14.5, wide: 27 };
const dots = (all: Spot[]) => { let [a, b] = [0, 0]; return all.toSorted((p, q) => p.x - q.x).map((s, i) => { const x = Math.round(s.x), y = Math.round(s.y), d = `${i ? 'm' : 'M'}${i ? x - a : x}${(i ? y - b : y) < 0 ? '' : ' '}${i ? y - b : y}h0`; [a, b] = [x, y]; return d; }).join(''); };
const pct = (n: number, of: number) => `${Math.round((1000 * n) / of) / 10}%`, wideOf = (t: string, size = 14) => t.length * size * 0.54;
/** A label over or under its light. Near an edge of the screen it stops half its width away from it, so it is never cut. `wide` is in letters' heights, and a little more than it takes. */
const label = (cls: string, x: number, box: Box, wide: number, html: string, more = '') => { const half = `${fixed(wide * 0.54 + 0.5, 1)}em`; return `<span${cls ? ` class="${cls}"` : ''} style="left:clamp(${half},${pct(x, box.width)},100% - ${half})"${more}>${html}</span>`; };

const bare = (name: string) => name.replace(/ (?:Community |Consolidated |Unified |Independent |Public |City |Local |Township High )*School (?:District|System)\b.*$/, '').replace(/ Public Schools$/, '');
const many = new WeakMap<One[], Map<string, number>>();
/** "Weld County RE-8", for Weld County School District No. RE-8. */
const coded = (name: string) => `${bare(name)} ${/ School (?:District|System)\b(?: No\.?| Number)?\s*(.*)$/.exec(name)?.[1]?.replace(/^,.*/, '') ?? ''}`.trim();
/** "Mercer Island School District" is known as Mercer Island. But Weld County in Colorado has the districts RE-1, RE-3J and RE-8, and two in Arkansas are Lakeside: where another one
    in the state would be called the same, its number stands there, or its whole name, and its county where that is the same, too. */
export function calls(base: ExploreFile): (l: Pick<Light, 'i' | 'name'>, pool: Pool | undefined) => string {
  const all = base.places.schools, count = many.get(all) ?? new Map<string, number>();
  if (!many.has(all)) { many.set(all, count); for (const [, name] of all) for (const n of new Set([name, bare(name), coded(name)])) count.set(n, (count.get(n) ?? 0) + 1); }
  return ({ i, name }, pool) => {
    if (pool !== 'schools') return name;
    const county = base.places.county[all[i]?.[3] ?? -1]?.[1], alone = [bare(name), coded(name), name].find((n) => count.get(n) === 1);
    return alone ?? (county && !name.endsWith(county) ? `${count.get(bare(name)) === count.get(name) ? bare(name) : name}, ${county}` : name);
  };
}
/** The smallest are faint, and the largest have a white heart. */
const FAINT = [0.62, 0.74, 0.88, 1, 1];

function picture(s: Scene, as: 'phone' | 'wide', all: Light[], id: string, of: Sky): string {
  const box = BOXES[as], key = keyOf(s.set), said = beside(key, s.own), pool = poolOf(s.set), vote = !pool, call = calls(of.base), below = of.base.below?.[s.set[1]] ?? 0, spots = band(all, s.me, box, pool), me = spots.find((p) => p.i === s.me), k = ROOMY[as], tight = NARROW[as];
  if (!me) return '';
  const range = ends(all, me.v), [lo, , hi] = range, mid = usualOf(all, below) ?? range[1], x = scale(range, box), other = spots.find((p) => p.i === s.w), mark = vote ? x(60) : undefined;
  const tone = vote ? `<stop offset="${pct(mark!, box.width)}" stop-color="#8fb5a2"/><stop offset="${pct(mark!, box.width)}" stop-color="#ffdc8c"/>` : '<stop stop-color="#6fa38d"/><stop offset=".5" stop-color="#d6e2c1"/><stop offset="1" stop-color="#ffd884"/>';
  const sorts = FAINT.flatMap((_, rank) => { const some = spots.filter((p) => p !== me && p !== other && p.rank === rank); return some.length ? [{ rank, r: some[0]!.r, one: `${id}-${rank}`, d: dots(some) }] : []; });
  /* A wide glow, the light itself with a soft edge, and a heart in the large ones. Each path is in the page once. */
  const lights = `<g filter="url(#${id}-g)">${sorts.map((t) => `<path id="${t.one}" d="${t.d}" stroke-width="${fixed(t.r * 3.1, 1)}" opacity="${FAINT[t.rank]! * 0.5}"/>`).join('')}</g><g filter="url(#${id}-e)">${sorts.map((t) => `<path d="${t.d}" stroke-width="${fixed(t.r * 1.9, 1)}" opacity="${FAINT[t.rank]}"/>`).join('')}</g>${sorts.filter((t) => t.rank > 2).map((t) => `<path class="heart2" d="${t.d}" stroke-width="${fixed(t.r * 0.8, 1)}"/>`).join('')}`;
  /* The names under the cloud: the town in the sentence first, then its neighbors of about our size, as many as fit beside each other. The largest in the state would
     make each place look small or strange, so nobody is named for being large (scenes.mjs). */
  const near = (s.near ?? []).flatMap((i) => spots.find((p) => p.i === i) ?? []);
  const row: { p: Spot; from: number; to: number; text: string }[] = [];
  for (const p of vote ? [] : [...(other ? [other] : []), ...near.filter((q) => q !== me && q !== other)]) { const text = `${call(p, pool)} ${said(p.v)}`, w = wideOf(text) + 14, c = Math.min(box.width * k - w / 2 - 8, Math.max(w / 2 + 8, p.x * k)); if (row.length < NAMES[as] && row.every((o) => c + w / 2 < o.from || c - w / 2 > o.to)) row.push({ p, from: c - w / 2, to: c + w / 2, text }); }
  /* On the narrowest screens only those that still fit. */
  const kept: [number, number][] = [], fits = new Set(row.filter(({ p, text }) => { const w = wideOf(text) + 14, c = Math.min(box.width * tight - w / 2 - 8, Math.max(w / 2 + 8, p.x * tight)); const free = kept.every(([a, b]) => c + w / 2 < a || c - w / 2 > b); if (free) kept.push([c - w / 2, c + w / 2]); return free; }).map((o) => o.p));
  const line = (a: number, y1: number, y2: number, cls: string) => `<path class="${cls}" d="M${Math.round(a)} ${Math.round(y1)}V${Math.round(y2)}"/>`, called = pool && !['city', 'town'].includes(pool) ? call(me, pool) : of.name, wideOwn = (n: string) => heavy(n) + s.own.length * 0.44 + 0.4,
    /* Where the name has no room on the narrowest screen, the number stands there alone, and the sentence above has the name. */ own = wideOwn(called) * 1.08 + 1 <= ROOM[as] ? called : '';
  const round = (v: number, up: boolean) => { const p = 10 ** (Math.floor(Math.log10(Math.abs(v) || 1)) - 1); return (up ? Math.ceil(v / p - 1e-9) : Math.floor(v / p + 1e-9)) * p; }, lo1 = Math.min(mid, round(lo, true)), hi1 = Math.max(mid, round(hi, false));
  /* What matters most comes first, and what would touch it stays away. */
  const past = (v: number, way: string, some: boolean) => { const t = said(v); return !some || (key === 'bill' && v >= 10_000) ? t : / less$/.test(t) ? `${t}, and lower` : `${t.replace(/ more$/, '')} and ${way}`; };
  const ticks: [number, string][] = vote ? [[60, '60 needed'], [50, 'half']] : [/* Of a change only those with both years have a light. Their middle one isn't the one on the door, which counts all. */ ...(s.since ? [] : [[mid, `typical in ${of.base.state} ${said(mid)}`] as [number, string]]), [lo1, past(lo1, 'less', all.some((l) => l.v < lo))], ...(Math.abs(x(hi1) - me.x) > 60 ? [[hi1, past(hi1, 'more', all.some((l) => l.v > hi))] as [number, string]] : [])], taken: [number, number][] = [];
  const put = ticks.filter(([v, t]) => { const w = wideOf(t) + 10, c = Math.min(box.width * tight - w / 2 - 8, Math.max(w / 2 + 8, x(v) * tight)), free = taken.every(([a, b]) => c + w / 2 < a || c - w / 2 > b); if (free) taken.push([c - w / 2, c + w / 2]); return free; }).map(([v, t]) => label('', x(v), box, t.length * 0.56, esc(t)));
  const area = `filterUnits="userSpaceOnUse" x="-20" y="-20" width="${box.width + 40}" height="${box.height + 40}"`, [glow, edge] = as === 'wide' ? [4.5, 0.45] : [5.5, 0.6];
  return `<div class="band2 is-${as}" data-drawn data-one><p class="own2">${label('', me.x, box, wideOwn(own), `${own && `<b>${esc(own)}</b> `}<small>${esc(s.own)}</small>`)}</p><svg viewBox="0 0 ${box.width} ${box.height}" aria-hidden="true"><defs><linearGradient id="${id}-t" gradientUnits="userSpaceOnUse" x2="${box.width}">${tone}</linearGradient><filter id="${id}-g" ${area}><feGaussianBlur stdDeviation="${glow}"/></filter><filter id="${id}-e" ${area}><feGaussianBlur stdDeviation="${edge}"/></filter><radialGradient id="${id}-w"><stop stop-color="#fff"/><stop offset=".2" stop-color="#cfd6ff"/><stop offset=".32" stop-color="#97a6ff" stop-opacity=".85"/><stop offset=".5" stop-color="#8496ff" stop-opacity=".3"/><stop offset="1" stop-color="#8496ff" stop-opacity="0"/></radialGradient><radialGradient id="${id}-h"><stop stop-color="#fff"/><stop offset=".17" stop-color="#fff6d8"/><stop offset=".25" stop-color="${LAMP}" stop-opacity=".72"/><stop offset=".48" stop-color="${LAMP}" stop-opacity=".2"/><stop offset="1" stop-color="${LAMP}" stop-opacity="0"/></radialGradient></defs>${mark === undefined ? '' : line(x(50), 0, box.height, 'to2') + line(mark, 0, box.height, 'mark2')}<g class="lights2" stroke="url(#${id}-t)">${lights}</g>${row.map(({ p }) => line(p.x, p.y + p.r + 2, box.height, fits.has(p) ? 'to2' : 'to2 far2')).join('')}${other ? `<circle cx="${Math.round(other.x)}" cy="${Math.round(other.y)}" r="${fixed(box.own * 2, 1)}" fill="url(#${id}-w)"/>` : ''}${line(me.x, 0, me.y - box.own, 'to2 mine')}<circle cx="${Math.round(me.x)}" cy="${Math.round(me.y)}" r="${box.own * 3.6}" fill="url(#${id}-h)"/></svg>${row.length ? `<p class="names2">${row.map(({ p, text }) => label([p === other ? 'w2' : '', fits.has(p) ? '' : 'far2'].filter(Boolean).join(' '), p.x, box, text.length * 0.56, `${esc(call(p, pool))} <i>${esc(said(p.v))}</i>`, ` title="${esc(text)}"`)).join('')}</p>` : ''}<p class="ticks2">${put.join('')}</p></div>`;
}

/** "1,266 cities and villages in Illinois" */
function kind(pool: Pool | undefined, all: Light[], { state, places }: ExploreFile): string {
  /* Missouri has 114 counties, and 109 of them have a count of voters. */
  return `${num(all.length)} ${things(pool, all, state)}${pool && all.length < places[pool].length ? ' counted' : ''} in ${state}`;
}

export interface Sky { base: ExploreFile; more?: Record<string, MoreFile | undefined>; /** The place, for links. */ id: string; name: string; today: string; /** It has a page that says who decides what there. Only cities and towns do. */ who?: boolean; /** The numbers that the explorer on this page has, by the name in an address. Counties and school districts have no explorer. */ holds: Set<string> }
/** A meeting begins at a moment on the clock of its place, "2027-01-04T19:00:00-05:00". The Worker goes by its day, and the browser by the moment. */
const dayOf = (moment: string) => moment.slice(0, 10);
/** The words of a sentence for the day, who decides about it, and its light and the other one. */
function words(s: Scene, { base, more, id, today, who: page }: Sky, first = false) {
  const past = !!s.day && !!s.then && today >= s.day, all = lightsOf(s.set, base, more?.[s.set[0]], s.since), other = all.find((l) => l.i === s.w), head = past ? s.then![0] : s.head;
  /* What the picture shows, too, a phone leaves out. How the others changed isn't in it (scenes.ts). */
  const line = (past ? s.then![1] : s.line).split(/(?<=\.) (?=[A-Z{*$\d])/).map((t, i) => (i && inPicture(t) ? `<span class="lap2">${marked(t)}</span>` : marked(t))).join(' ').replace('{W}', other ? `<b class="w2">${esc(calls(base)(other, poolOf(s.set)))}</b>` : '').replace('{V}', other ? `<b>${esc(beside(keyOf(s.set), s.own)(other.v))}</b>` : '');
  const says = s.who && (page ? `<a href="/who/${esc(id)}">${esc(s.who.say)}</a>` : esc(s.who.say)), next = s.who?.next && (!s.who.until || dayOf(s.who.until) >= today) ? ` <span${s.who.until ? ` data-until="${dayOf(s.who.until)}" data-begins="${esc(s.who.until)}"` : ''}>${esc(s.who.next)}</span>` : '', /* The words about lead take the room on a phone, and they say what somebody can do. */ quiet = first && s.kind.startsWith('water'), who = says ? `<p class="who2">${quiet ? `<span class="lap2">${says}</span>` : `${says}${next}`}</p>` : '';
  return { all, head, line, who };
}
/** Is there a view of exactly this number on the page? */
const leads = (s: Scene, { holds }: Sky) => !!s.more?.includes('/') && holds.has(s.more.split('/')[0]!);
/** It is about how a number changed, and the lights stand by what it is. A phone shows that alone: the amount stands over our light, and the usual one below. The tax against the year before, and building work against six years before, are changes themselves. */
const changes = (s: Scene) => /\.(?:up|down)$|^pupils\./.test(s.kind) && !['levy', 'build', 'sales'].includes(keyOf(s.set));
/** ", 2020 to 2024", behind the office. A survey, a list of five years and a change have their time only here. */
const whenOf = (s: Scene) => (/^\d{4}-\d\d$|\d{4}$/.test(s.when) ? `, ${s.when}` : '');
/** The sentence that opens the page, and its sky. `doors` are the buildings of the street from the left, because the light of a dollar falls on them. */
export function sky(s: Scene, of: Sky, doors: Room[] = []): string {
  if (s.dollar) {
    /* A tax that changes on a day has other words from that day on. */
    const [head, line] = s.day && s.then && of.today >= s.day ? s.then : [s.head, s.line];
    /* One short line stands over the picture: what is new, what a light is, and who decides. Where the numbers are from, and what the windows of the street are, comes with a press. */
    /* Where the line says already who added a tax, it leads to the page about it itself. */
    const told = s.who?.link && line.includes(s.who.say.replace(/^The | added this tax\.$/g, '')), who = s.who && !told && (s.who.link || of.who ? `<a href="${esc(s.who.link ?? `/who/${of.id}`)}">${esc(s.who.say)}</a>` : esc(s.who.say)), sent = sendThis({ link: `/${of.id}`, title: of.name, text: `${head.replaceAll('**', '')}: ${s.dollar.parts.map((p) => `${p.name} ${signed(p)}`).join(', ')}.`, label: 'Send this' });
    const how = `<details class="how3"><summary>How we know</summary><div>${s.how ? `<p>${marked(s.how)}</p>` : ''}${s.dollar.parts.some((p) => p.set) ? `<p>Press a part to see it beside other places in ${esc(of.base.state)}.</p>` : ''}<p>From: ${esc(s.from)}${esc(whenOf(s))}.</p></div></details>`;
    return `<div class="wrap told2 told3"><p class="head2${lines(head, 38, 340) > 3 ? ' long2' : ''}" style="--long:${fixed(heavy(head.replaceAll('**', '')), 1)}">${marked(head)}</p><div class="by3"><p class="line2">${[line && (told ? `<a href="${esc(s.who!.link!)}">${marked(line)}</a>` : marked(line)), who, `<span class="one3">Each light is ${lightOf(s.dollar)}.</span>`].filter(Boolean).join(' ')}</p><div class="go2">${how}${sent}</div></div></div><figure class="sky2 sum2">${dollar(s.dollar, doors)}</figure>`;
  }
  const { all, head, line, who } = words(s, of, true), when = whenOf(s);
  if (!all.some((l) => l.i === s.me)) return '';
  const long = lines(head, 38, 340) > 3;
  const send = sendThis({ link: `/${of.id}`, title: of.name, text: `${of.name}: ${s.kind.startsWith('water') ? withLead(head.replaceAll('**', '')) : head.replaceAll('**', '')}`, label: 'Send this' }), on = leads(s, of) ? ` <a href="#${esc(s.more!)}">Explore</a>` : '';
  return `<div class="wrap told2"><p class="head2${long ? ' long2' : ''}">${marked(head)}</p><p class="line2">${line}</p>${who}</div><figure class="sky2" data-set="${esc(s.set.join(' '))}" data-me="${s.me}"${s.since ? ` data-since="${esc(s.since)}"` : ''}><figcaption class="wrap">Each light is one of ${kind(poolOf(s.set), all, of.base)}${changes(s) ? '<span class="lap2">, by its newest number, not by the change</span>' : ''}${poolOf(s.set) ? `<span class="lap2">${changes(s) ? '. A' : ', and a'} larger one has more ${poolOf(s.set) === 'schools' ? 'students' : 'people'}${of.base.below?.[s.set[1]] ? `. ${num(of.base.below[s.set[1]]!)} more had less than $200` : ''}</span>` : ''}. ${esc(s.from).replace(/, Division of [^,]+/, '<span class="lap2">$&</span>')}${esc(when)}. <span class="go2">${send}${on}</span></figcaption>${(['phone', 'wide'] as const).map((as) => picture(s, as, all, `sky${as[0]}`, of)).join('')}</figure>`;
}
/** Another one, in the building of its subject. Its headline is the fact, and what stands behind it opens with a press. */
export function also(s: Scene, of: Sky): string {
  if (s.dollar) return `<div class="also2 whole3"><p class="ask3">${marked(s.head)}</p><p>${marked([s.line, s.how].filter(Boolean).join(' '))}</p>${clusters(s.dollar)}<p class="more2">Each light is ${lightOf(s.dollar)}. ${esc(s.from)}${esc(whenOf(s))}.</p></div>`;
  const { all, head, line, who } = words(s, of);
  return all.some((l) => l.i === s.me) ? `<details class="also2"${/* Whoever reads how many rules were broken reads about lead, too. */ s.kind.startsWith('water') ? ' open' : ''}><summary>${marked(head)}</summary><p>${line}</p>${who}<p class="more2">${esc(s.from)}${esc(whenOf(s))}.${leads(s, of) ? ` <a href="#${esc(s.more!)}">See it beside others</a>` : ''}</p></details>` : '';
}
/** The days after which a sentence says something else. */
export const turns = (all: Scene[]): string[] => all.flatMap((s) => [s.day ? new Date(Date.parse(s.day) - 864e5).toISOString().slice(0, 10) : '', dayOf(s.who?.until ?? ''), s.until ?? '']).filter(Boolean);
