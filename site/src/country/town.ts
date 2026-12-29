/* The page of a town, a county, a school district or a tribe, as finished HTML: its name, one true sentence, the place at night, the answers of
   the building that is open, what we have, and what is missing. home.ts says what belongs where, and street.ts draws. The Worker runs this
   too: no Node, no Astro and no database here. */
import { compose, gapLine, type Teaches, type Gap, type Home, type Lit, type Paper, type Standing, type Town } from './home.ts';
import { CAREFUL } from './checked.ts';
import { explorer, FORMAT, opensIn, PAGES, shows, stands, type Answered, type ExploreFile, type Pool, type Who } from './explore.ts';
import { nextDay } from './gate.ts';
import { LEAD, lateTimes } from './lead.ts';
import { forBill, MINE, passed, slip, spendsOf, spent, worked } from './receipt.ts';
import { thing } from './records.ts';
import { documents, rows as factRows } from './rows.ts';
import { NOBODY } from './seats.ts';
import { linkTo, sendThis } from './send.ts';
import { countySlip, ownSite, publisherSite, printed, row as line, type Money } from './slots.ts';
import { roomOf, type MoreFile } from './lights.ts';
import type { Scene } from './scenes.ts';
import { also, sky, turns, type Sky } from './sky.ts';
import { pieces, street } from './street.ts';
import { oneLine } from './onebox.ts';
import { gone } from './twelve.ts';
import type { Card, Kind, Named } from './types.ts';
import { holds } from './view.ts';
import { day, esc, full, inWords, its, list, marked, noun, num, promptFor, search, sentences, upper } from './words.ts';

export interface TownView {
  card: Card; own: Home; schools?: Home; county?: Home; /** The numbers of every place of its state. */ numbers?: ExploreFile; /** The districts that share it. */ teach?: Teaches[];
  /** What is different here, by rule, and the files of the lights that prove it. */ scenes?: Scene[]; more?: Record<string, MoreFile | undefined>;
  /** The day on which it is drawn, as 2026-12-26. */ today: string;
  /** Finished HTML: when its council meets, and the towns of a county. */ week?: string; inside?: string;
  /** What people brought for this place itself, what its newest document says, and who brought it (finished HTML). */ papers?: Paper[]; news?: One; credit?: string;
}
const bold = (say: string) => /\*\*(.+?)\*\*/.exec(say)?.[1] ?? '', value = (s: string) => Number(/[\d,]*\.?\d+/.exec(s)?.[0].replaceAll(',', '') ?? '') || 0;
/** What to call it in a sentence: "village", "county", "school district". */
const kindOf = ({ card, own }: TownView) => (card.kind === 'school' ? 'school district' : noun(card, own.does ?? ''));
/** The questions are written for a city. A village asks about the village. */
const local = (text: string, what: string) => (what === 'city' ? text : text.replace(/\b(the |The )?(city)(’s)?\b/g, (_, the = '', __, own = '') => `${the}${what}${own}`));
/** The answer as it stands at its own address. When a term in Congress ends isn't what anybody asked. */
export const short = (l: Lit) => l[1].replace(/ (?:That term ends|Those terms end) on [^.]+\.$/, '');
const counties = (v: TownView) => v.own.names.filter((n) => !n.id.includes('/schools/')), districts = (v: TownView) => v.own.names.filter((n) => n.id.includes('/schools/'));
/** Who runs its schools, when that is no school district: a county, in Maryland and four other states. Its numbers are for all of it, so its name stands with every one of them. */
const system = (v: TownView): Named | undefined => { const by = v.own.s && !v.own.s.includes('/schools/') ? v.own.names.find((n) => n.id === v.own.s) : undefined; return by && v.schools?.system ? { ...by, name: v.schools.system } : by; };
/** The body that an answer is from, when it isn't the place itself and has no line of its own over the building, as a school district has. */
const bodyOf = (v: TownView, t: Town, id: string): Named | undefined => (t.whose(id) === 'c' ? counties(v).find((c) => c.id === v.own.c) : t.whose(id) === 's' ? system(v) : undefined);
/** The same view of its receipts that the plain page has, so both print the same. */
const money = (v: TownView): Money => ({ card: v.card, facts: v.own.money ?? [], stateName: v.own.state, counties: counties(v), countySlips: v.county?.money ?? [] });
/** What a file of the whole state says about this place, and an answer that says the same. The Census Bureau's count of money is another one than the state's, so
    there both stay. */
const TWICE: [RegExp, string][] = [[/^Sales tax/, 'sales-tax'], [/^(?:Property tax(?:es)? (?:billed|levied|levy)|Its own property tax|School property taxes levied)/, 'property-tax'], [/^Property tax rate, /, 'tax-rate'], [/^Graduat/, 'graduation'], [/^Students(?: enrolled|,)/, 'students'], [/^Full-time commissioned/, 'police-staff'], [/^Violent crimes/, 'crime'], [/ in English/, 'reading'], [/^(?:Money spent|All spending|Total (?:school )?spending|Spending by the|Spent, not)/, 'spending'], [/^Money (?:the township took|taken) in/, 'money-in'], [/^Spending per student/, 'per-student'], [/^People without a home/, 'homeless']];
export const sameAs = (question: string): string | undefined => TWICE.find(([test]) => test.test(question))?.[1];
/** What both the state's own file and the Census Bureau count, each in its own way. The state's row says what it counts, and so the question over the other one says whose count it is. */
const doubled = (v: TownView): Set<string> => new Set(filesOf(v).flatMap((r) => sameAs(r.question) ?? []).filter((id) => v.own.a.some((l) => l[0] === id && l[3] === 'Census Bureau')));
const filesOf = ({ card, own, county, papers }: TownView): Paper[] => documents({ held: holds(card) }).filter((r) => {
  if (papers && r.href.startsWith(`/${card.id}/`)) return false;
  if (/\/taxes-who-gets-it$/.test(r.href) && (own.money?.length || county?.money?.length)) return false;
  const same = sameAs(r.question), there = same && [...own.a, ...(county?.a ?? [])].find((l) => l[0] === same), number = /\$?\d[\d,.]*\d%?/.exec(r.answer)?.[0] ?? '';
  return !(there && (there[3] !== 'Census Bureau' || !/^(?:spending|money-in|property-tax)$/.test(same))) && !(number.length > 4 && own.a.some((l) => l[1].includes(number)));
}).map((r): Paper => ({ ...r, record: r.id as Paper['record'], ...(r.href.startsWith(`/${card.id}/`) && { brought: true as const }) }));
/** What isn't one of the answers: the documents that people brought, what a file of the whole state says about the place, who sits for it in the legislature, and
    whose receipt it has when it has none. */
const papersOf = (v: TownView): Paper[] => [...(v.papers ?? []), ...filesOf(v), ...factRows({ card: v.card, facts: v.card.facts ?? [], does: v.own.does ?? '' }).map((r): Paper => ({ ...r, record: 'officials' })), ...countySlip(money(v)).filter((r) => r.id !== 'receipt' || !v.own.a.some((l) => l[0] === 'receipt')).map((r): Paper => ({ ...r, record: 'taxes' }))].filter((p) => !p.until || p.until >= v.today);
const from = ([, , when, by]: Lit) => [by, when].filter(Boolean).join(', ');

/** "New York City", with the way to its page. */
const way = ({ id, name }: Named, says = name) => `<a href="/${esc(id)}">${esc(says)}</a>`;
/** Whoever has some of a place's records: "Lucas County has its budget and audits." One who runs all of it stands under the name of the place. */
const kept = (t: Town) => t.keepers.filter((k) => !k.all).map((k) => `${way(k.by)} has its ${esc(list(k.records.map(thing)))}. `).join('');

/* ---------- one true sentence ---------- */

/** So many days before a change it opens the page. */
const SOON = 92, daysTo = (a: string, b: string) => (Date.parse(b) - Date.parse(a)) / 864e5;
/** How a number is said that somebody in office decided, pays for or answers for. What the market decides, such as rent, doesn't open the page of a town. `body` is whose number it
    is, when it isn't the place's own. */
type Say = (here: string, all: string, state: string, body?: string, when?: string) => string;
const TOLD: Record<string, Say> = {
  'tax-bill': (a, b, s) => `The typical property tax here is **${a}** a year. In all of ${s} it is ${b}.`,
  'crime-rate': (a, b, s) => `There were **${a}** violent crimes here for every 1,000 people. In all of ${s} there were ${b}.`, 'property-crime-rate': (a, b, s) => `There were **${a}** property crimes here for every 1,000 people. In all of ${s} there were ${b}.`,
  math: (a, b, s, d) => `**${a}** of the students tested ${d ? `in ${d}` : 'here'} meet the standard in math. In all of ${s} it is ${b}.`, reading: (a, b, s, d) => `**${a}** of the students tested ${d ? `in ${d}` : 'here'} meet the standard in reading. In all of ${s} it is ${b}.`,
  graduation: (a, b, s, d) => `**${a}** of the students ${d ? `in ${d}` : 'here'} finish high school in four years. In all of ${s} it is ${b}.`, voted: (a, b, s, d, when) => `**${a}** of adult citizens ${d ? `in ${d}` : 'here'} voted in ${when}. In all of ${s} it was ${b}.`,
  'per-student': (a, b, s, d) => `${d ? `${upper(d)} ${/schools$/i.test(d) ? 'spend' : 'spends'}` : 'The schools here spend'} **${a}** on each student. In all of ${s} it is ${b}.`,
};
/** Only what nobody has to be ashamed of opens a page: less crime than in the state, better results, more voters. What is charged and spent may be either. */
const LESS = new Set(['crime-rate', 'property-crime-rate']), MORE = new Set(['math', 'reading', 'graduation', 'voted']);
const fair = (l: Lit) => (LESS.has(l[0]) ? value(bold(l[1])) < value(l[4]) : !MORE.has(l[0]) || value(bold(l[1])) > value(l[4]));
/** Four times what the state spends on a student, or a fourth, can be true, or a slip in the file. It stands in the building, and doesn't open a page. */
const wild = (l: Lit) => /^(?:per-student|class-size)$/.test(l[0]) && apart(l) > Math.log(4);
/** Twice as much or half is far enough. Beyond that the first in TOLD wins, or a town with hardly any crime would never say anything else. */
const FAR = Math.log(2);
/** The town's own rate, and not what its state charges before the town adds something. */
const ownRate = (l: Lit) => /^The sales tax(?: in [^.]+, state and local together,)? is \*\*[\d.]+%\*\*(?! outside|, and)/.test(l[1]) && !/The sales tax.+The sales tax/.test(l[1]);
const TAUGHT: Record<string, Say> = {
  math: (a, b, s) => `**${a}** of the students tested here meet the standard in math. In all of ${s} it is ${b}.`, reading: (a, b, s) => `**${a}** of the students tested here meet the standard in reading. In all of ${s} it is ${b}.`, graduation: (a, b, s) => `**${a}** of the students here finish high school in four years. In all of ${s} it is ${b}.`,
  'per-student': (a, b, s) => `The schools spend **${a}** on each student. In all of ${s} it is ${b}.`, 'class-size': (a, b, s) => `There are **${a}** students here for each teacher. In all of ${s} there are ${b}.`,
};
/** A share is a bar between 0 and 100. More than that stays in words. */
const drawn = (l: Lit) => ![bold(l[1]), l[4]].some((s) => /%$/.test(s) && value(s) > 100);
/** How far a number is from the one of the state, in either direction. */
const apart = (l: Lit) => { const x = value(bold(l[1])), y = value(l[4]); return x && y ? Math.abs(Math.log(x / y)) : 0; };
export interface One { /** What it answers, when it isn't clear without. */ ask?: string; say: string; /** Finished HTML. */ from: string; link: string; /** The last day on which it is news. */ until?: string }
export function one(v: TownView): One | undefined {
  const { own: { soon, state, names }, card, today, news } = v, now = (h: Home | undefined) => (h?.a ?? []).filter((l) => !l[7] || l[7] >= today), a = now(v.own), at = (id: string) => a.find((l) => l[0] === id), away = soon ? daysTo(today, soon.day) : -1, change = soon && at(soon.id), said = (say: string, l: Lit) => ({ say, from: esc(from(l)), link: linkTo(card.id, l[0]) });
  if (soon && change && away > 0 && away <= SOON) return { ...said(`On ${day(soon.day).replace(/, \d{4}$/, '')}, the sales tax here goes from ${soon.now} to **${soon.then}**.`, change), until: change[7] };
  if (news) return news;
  const words = card.kind === 'school' ? TAUGHT : TOLD, order = Object.keys(words), named = (id: string | undefined) => names.find((n) => n.id === id);
  /* Its own numbers, those of its schools, and who voted in its county. One that lies far from those of places like it is left out. */
  const all = [{ of: undefined, h: v.own }, ...(card.kind === 'school' ? [] : [{ of: named(v.own.s), h: v.schools }, { of: named(v.own.c), h: v.county }])].flatMap(({ of, h }, i) => (i && !of ? [] : now(h).filter((l) => words[l[0]] && !h!.far?.includes(l[0]) && (!i || (i === 1 ? !/^(?:tax-bill|voted)$|crime/.test(l[0]) : l[0] === 'voted'))).map((l) => ({ l, of }))));
  /* What is the town's own says more about it than what is its school district's. */
  const weight = ({ l, of }: (typeof all)[number]) => Math.min(FAR, apart(l)) / (of ? 2 : 1);
  /* "$10,000 or more" is more than the state's, and nobody knows by how much. Any other tax bill can be told, too, but one like the state's comes after everything else. */
  const best = all.filter(({ l, of }) => !(v.own.few && !of && /^(?:per-student|math|reading|graduation)$/.test(l[0])) && l[4] && fair(l) && !wild(l) && (!/ or more/.test(l[1]) || (l[0] === 'tax-bill' && value(bold(l[1])) > value(l[4]))) && (apart(l) >= 0.03 || l[0] === 'tax-bill')).toSorted((p, q) => weight(q) - weight(p) || order.indexOf(p.l[0]) - order.indexOf(q.l[0]))[0];
  if (best) return { ...said(words[best.l[0]]!(bold(best.l[1]), best.l[4], state, best.of?.name, best.l[2]), best.l), link: linkTo(best.of?.id ?? card.id, best.l[0]) };
  const sales = at('sales-tax');
  if (card.kind !== 'school') {
    if (sales && ownRate(sales)) return said(`The sales tax here is **${bold(sales[1])}**.`, sales);
  }
  const many = (card.kind === 'school' && at('students')) || at('people'), n = many && bold(many[1]);
  if (!many || !n) return undefined;
  return said(many[0] === 'students' ? `**${n}** ${n === '1' ? 'student goes' : 'students go'} to school here.` : n === '0' ? '**Nobody** lives here, by the newest count.' : `**${n}** ${n === '1' ? 'person lives' : 'people live'} here.`, many);
}

/* ---------- the picture ---------- */

/** "$219K", because "$219,069" doesn't fit under a building. The exact number stands in the bar. On a phone that begins at $10,000. */
const brief = (n: string, from = 1e5): string => { if (/^\$[\d,]+\+$/.test(n)) return `${brief(n.slice(0, -1), from)}+`; const x = value(n); if (/^[\d,]+$/.test(n) && x >= 1e6) return `${(x / 1e6).toFixed(1)}M`; return !/^\$[\d,]+$/.test(n) || x < from ? n : x >= 999_500 ? `$${(x / 1e6).toFixed(1)}M` : `$${Math.round(x / 1000)}K`; };
/** What stands under the name of a building: a number, and in two lines what it counts and what to hold it against. On a phone there is room only for what it
    counts, and the bars of the open building hold it against the state. Without a number that can be stood behind, it is how much of the building is lit. */
interface Sign { n: string; full: string[]; brief: string[]; /** The answer that has it. */ ask?: string }
/** On a phone there is room for two lines, and one of them says that a number is the county's. */
const SHARED: Record<string, string> = { math: 'meet math', graduation: 'graduate', 'per-student': 'a student', 'class-size': 'a teacher', students: 'students' };
function sign(v: TownView, t: Town, r: Standing): Sign {
  if (r.teach) return { n: String(districts(v).length), full: ['school districts', 'teach here'], brief: ['school', 'districts'] };
  /* What the explorer shows comes first, with its number, so a press opens what stands on the door. Beside it stands the typical one of those that the sentence under it names. The number of the state is another yardstick: "state $5,298" stood over "close to the middle". */
  const x = explores(v);
  for (const one of x ? begins(v, r.b) : []) {
    const has = stands(x!.file, x!.who, r.b.id, one[0], v.today, x!.answered), made = has && written(v, t, r, one);
    if (!has) continue;
    if (one[0] === 'voted') return { n: has.n, full: [has.rows.active ? 'of active voters' : 'of registered voters', `voted${has.county ? ' in the county' : ''}`], brief: [...(has.rows.active ? ['of active'] : []), 'voted', ...(has.county ? ['in county'] : [])], ask: one[0] };
    if (/staff$/.test(one[0])) return { n: has.n, full: [`${one[0] === 'staff' ? 'full-time' : 'police'} ${has.rows.officers ? 'officers' : 'jobs'} per 1,000${has.older ? `, ${has.year}` : ''}`], brief: [has.rows.officers ? 'officers' : 'jobs', 'in 1,000'], ask: one[0] };
    /* "$10,000 or more", and the bill in the county of a town that is too small for a survey: where the page opens with a tax they stand on the door, too, because the sentence under it has them. */
    if (!made && one[0] === 'tax-bill' && !t.far.has(one[0]) && taxed(scenesOf(v)[0])) return { n: has.n, full: [one[1], ...(has.county ? ['in the county'] : []), ...(has.typical ? [has.typical] : [])], brief: [...one[2].split('|').slice(0, has.county ? 0 : 2), ...(has.county ? ['tax in', 'county'] : [])], ask: one[0] };
    if (!made) continue;
    return { ...made, ...(!/^(?:water|sales-tax)$/.test(one[0]) && { n: brief(has.n) }), full: made.full.flatMap((s) => (s.startsWith('state ') ? (has.typical ? [has.typical] : []) : [s])), ask: one[0] };
  }
  for (const one of r.b.sign.filter(([ask]) => ask !== 'voted' || !voters(v))) { const made = written(v, t, r, one); if (made) return { ...made, ask: one[0] }; }
  return { n: `${r.on} of ${r.on + r.dark.length}`, full: ['answers'], brief: ['answers'] };
}
function written(v: TownView, t: Town, r: Standing, [id, counts, word]: Standing['b']['sign'][number]): Sign | undefined {
  const l = t.lit.get(id), n = l && bold(l[1]), body = bodyOf(v, t, id), theirs = body && (body.id === v.own.c ? 'county' : 'town'), few = theirs && SHARED[id] ? [SHARED[id]!] : word.split('|');
  if (!l || !n || t.far.has(id) || (r.b.id === 'schools' && id !== 'students' && v.own.few)) return undefined;
  /* Nobody counts it for the town alone. */
  const full = theirs ? `in the ${theirs}` : l[4] ? `state ${brief(l[4])}` : '';
  if (id === 'water') {
    const missed = lateTimes(l[1]), late = missed ? num(missed) : undefined, of = / of its ([\d,]+) water systems/.exec(l[1])?.[1], in5 = 'in five years';
    if (late) return { n: late, full: [late === '1' ? 'test lapse' : 'test lapses', in5], brief: ['test', late === '1' ? 'lapse' : 'lapses'] };
    /* "No rule broken" over the water reads as "safe", and too much lead isn't counted as a broken rule (lead.ts). So the door says how much is answered, and the answer says the rest. */
    if (/^\**No|^Its .+ isn’t/.test(l[1])) return undefined;
    if (/^Its /.test(l[1])) return { n: '1 of 1', full: ['water system', `broke a rule ${in5}`], brief: ['broke', 'a rule'] };
    if (of) return { n: `${n} of ${of}`, full: ['water systems', `broke a rule ${in5}`], brief: ['broke', 'a rule'] };
    if (/^\*\*[\d,]+\*\* violation/.test(l[1])) return { n, full: [n === '1' ? 'health violation' : counts, in5], brief: n === '1' ? ['rule', 'break'] : few };
    return undefined;
  }
  if (id === 'sales-tax' && !ownRate(l)) return undefined;
  if (id === 'school-money') { const who = /state|federal/.exec(l[1])?.[0]; return { n, full: [who === 'state' ? counts : who ? 'federal money' : 'local taxes and fees'], brief: who === 'state' ? [word] : who ? ['federal', 'money'] : ['local', 'money'] }; }
  if (id === 'spending') { if (!l[5]) return undefined; const at = `in ${/\d{4}(?!.*\d{4})/.exec(l[2])?.[0] ?? l[2]}`; return { n: l[5], full: [counts, at], brief: few }; }
  if (id === 'crime') { const then = /, and ([\d,]+) in (\d{4})/.exec(l[1]); if (!/^[\d,]+$/.test(n)) return undefined; const was = then ? [`${then[1]} in ${then[2]}`] : []; return { n, full: [n === '1' ? 'violent crime' : counts, ...was], brief: n === '1' ? ['violent', 'crime'] : few }; }
  /* A sheriff's officers who work for a city are counted there, so what is left says nothing about the size of the sheriff's office. */
  if ((/-rate$/.test(id) && !full) || (id === 'voted' && !n.endsWith('%')) || (id === 'police-staff' && v.card.kind === 'county')) return undefined;
  if (/^\$?[\d,.]+%?$/.test(n)) { const officers = id === 'police-staff' && /officers/.test(l[1]); return { n: brief(n), full: [officers ? 'officers' : counts, full].filter(Boolean), brief: [...(officers ? ['officers'] : few), ...(theirs && few.length < 2 ? [`in ${theirs}`] : [])] }; }
  return undefined;
}
/** It opens with a day on which a sales tax changes, or with a property tax dollar. */
const taxed = (s?: Scene): boolean => !!s && (!!s.day || s.kind === 'dollar.tax');
/** What a building begins with, on its door and in the sentence right under the picture. It goes by the kind of opening, and never by whether a number looks good or bad: what the page has just said
    isn't said again. Readers heard "taxes are high here" when "8.8%, more than in 8 of 10" followed a new sales tax, and "still spending more" when "$20,963" followed who pays for the schools
    (December 27, 2026). Under who pays for the schools stands how many students there are. Under a day on which a tax changes, and under a property tax dollar, it is the bill of a home. */
function begins(v: TownView, { id, sign: all }: Standing['b']): Standing['b']['sign'] {
  const [about] = scenesOf(v), into = about?.dollar?.into === 'schools' && id === 'schools', last = into ? 'per-student' : about?.ask, first = into && 'students';
  return all.toSorted((a, b) => Number(b[0] === first) - Number(a[0] === first) || Number(a[0] === last) - Number(b[0] === last));
}
const nameOf = (v: TownView, r: Standing) => { const what = kindOf(v); return r.b.id === 'hall' && r.b.name === 'City hall' ? (v.card.kind === 'county' ? 'County' : v.card.kind === 'tribe' ? 'Council' : /town/.test(what) ? 'Town hall' : what === 'village' ? 'Village hall' : what === 'city' ? 'City hall' : 'Council') : r.b.id === 'police' && v.card.kind === 'county' ? 'Sheriff' : r.b.name; };
/** One for a wide screen, and a shorter one for a phone. */
const both = (wide: string, phone: string) => (wide === phone ? esc(wide) : `<span class="lap">${esc(wide)}</span><span class="pho">${esc(phone)}</span>`);
function picture(v: TownView, t: Town, open: string, /** Not where the lights of the other places are its stars. */ stars: boolean): string {
  const scene = { houses: t.rooms.map((r) => ({ id: r.b.id, lit: r.on, dark: r.dark.map((g) => g.id) })), stars, people: v.card.population ?? 0, water: !!v.own.water, seed: v.card.id }, all = t.rooms.length, [first] = pieces(t.rooms);
  const door = (r: Standing) => { const { n, full, brief: few, ask } = sign(v, t, r), name = nameOf(v, r), lines = (some: string[], as: string) => some.map((x) => `<small class="${as}">${esc(x)}</small>`).join(' '); return `<label><input type="radio" name="room" value="${r.b.id}"${ask ? ` data-ask="${ask}"` : ''} aria-label="${esc(`${name}: ${n} ${full.join(', ')}`)}"${r.b.id === open ? ' checked' : ''}><span class="door"><b>${/^(?:Village|Town) hall$/.test(name) ? both(name, name.split(' ')[0]!) : esc(name)}</b> <span class="num1">${both(n, brief(n, 1e4))}</span> ${lines(few, 'pho')} ${lines(full, 'lap')}</span></label>`; };
  /* Between the houses and their doors: what a lit window is. In the page it comes after them, so that a keyboard gets to the buildings first. Behind a press, ten of ten readers missed it. */
  const lit = `<p class="lit1">A lit window is a question we can answer: <b>${num(t.count)}</b> lit${t.gaps.length ? `, <a href="#add">${num(t.gaps.length)} dark</a>` : ''}.</p>`;
  /* One group of six doors for whoever listens or uses the keyboard: one stop, and the arrows go from door to door. */
  return `<div class="stage1" style="--n:${all};--first:${first!.length}" role="radiogroup" aria-label="What to look at" data-drawn data-one>${street(scene, 'broad')}${pieces(t.rooms).map((some, i) => `<div class="piece" style="--m:${some.length}">${street({ ...scene, houses: scene.houses.filter((h) => some.some((r) => r.b.id === h.id)), seed: `${scene.seed} ${i}` }, 'narrow', all)}${some.map(door).join('')}</div>`).join('')}${lit}</div>${FIT}`;
}
/** Large numbers or large letters: three buildings in a row, and then one. It runs before the street is drawn for the first time, so nothing under it moves. scripts/place.ts
    does the same when the window changes. */
const FIT = "<script>(s=>{for(const c of['rows1','ones1'])if([...s.querySelectorAll('.door b,.door .num1,.door small')].some(e=>e.offsetParent&&e.scrollWidth>Math.ceil(e.getBoundingClientRect().width))||(l=>l&&l.scrollHeight>l.clientHeight+1)(s.querySelector('.lit1')))s.classList.add(c)})(document.currentScript.previousElementSibling)</script>";

/* ---------- the building that is open ---------- */

/** Answers that have nothing more to say than the number in the explorer. How many crimes there were, all the money and the tests of the water stay. */
const ONCE = new Set(['voted', 'tax-bill', 'per-student', 'students', 'class-size', 'graduation']);
const BARS = 4, ROWS = 4, CARE = new RegExp(`^(.+?\\.) ((?:${CAREFUL}|${LEAD}).*)$`);
/** Where the bars say a lot already, fewer questions follow at once, and so where people brought a council and its votes. City hall has one less, because its answers are longer. */
const shown = (bars: number, room: Standing['b']['id'], brought: number) => Math.max(1, Math.min(ROWS - (room === 'hall' ? 1 : 0) - Math.max(0, bars - 2), ROWS - brought));
/** An answer that has to say first which number we don't use comes after those that say something. */
const UNUSED = /so we don’t use it/;
interface Bar { use: Lit; name: string; link: string }
/** A share stands on a bar from 0 to 100, so that 96% is longer than 81%, and the upright line is the state's share. Anything else has no such end: there the state
    stands at the same place in every bar, so one look says more or less. What all of them have in common is said once, above them. */
const AT = 44;
function chart(v: TownView, bars: Bar[]): string {
  const same = (i: 2 | 3) => (bars.every((x) => x.use[i] === bars[0]!.use[i]) ? bars[0]!.use[i] : ''), by = same(3), when = by && same(2);
  const bar = ({ use: l, name, link }: Bar) => {
    const here = bold(l[1]), share = /%$/.test(here) && /%$/.test(l[4]), line = share ? value(l[4]) : AT, wide = share ? value(here) : (value(here) / value(l[4])) * AT, most = / or more/.test(here), over = most || wide > 97;
    return `<li><a href="${link}"><span class="bar-top"><span class="bar-name">${esc(name)}</span> <b class="bar-here">${esc(here)}</b></span><span class="bar-row${over ? ' over' : ''}" style="--at:${line.toFixed(1)}%"><i style="width:${+Math.min(100, wide).toFixed(2)}%"></i></span><small class="bar-state${line > 55 ? ' before' : ''}" style="--at:${line.toFixed(1)}%">${esc(v.own.state)} ${esc(l[4])}</small>${by && when ? '' : `<small>${esc(upper([by ? '' : l[3], when ? '' : l[2]].filter(Boolean).join(', ')))}</small>`}${most ? `<small class="most1">The Census Bureau says only that it is ${esc(here)}.</small>` : ''}</a></li>`;
  };
  return `<div data-drawn><p class="line1"><i></i><span>The upright line is all of ${esc(v.own.state)}.${by ? ` ${esc([by, when].filter(Boolean).join(', '))}.` : ''}</span></p><ul class="bars2">${bars.map(bar).join('')}</ul></div>`;
}
/** "How many people vote in Moniteau County?" Nobody counts it for the town, and in a town of 31 people "8,567 people voted" is taken for the town's. */
const inAll = (q: string, body: string) => (/ comes here\?$/.test(q) ? q.replace(/ here\?$/, ` to ${body}?`) : / serve us\?$/.test(q) ? q.replace(/ us\?$/, ` ${body}?`) : q.replace(/(?: here)?\?$/, ` in ${body}?`));
/** Money that is the place's own. */
const MONEY = new Set(['spending', 'biggest', 'debt', 'money-in', 'roads', 'parks', 'libraries', 'transit', 'jails', 'health', 'building', 'interest', 'pay', 'school-money', 'property-tax', 'tax-rate']), moneyIn = (r: Standing) => r.lit.some((l) => MONEY.has(l[0])) || r.papers.some((p) => /^(?:budget|spending|payments|audits|taxes)$/.test(p.record));
/** Over the answers of a city hall. It promises no money where there is none. */
function hallTitle(v: TownView, r: Standing, what: string): string {
  const has = (id: string) => r.lit.some((l) => l[0] === id), votes = has('voted') || has('registered');
  if (moneyIn(r)) return local(votes || v.card.kind === 'school' ? r.b.title : 'The city’s money', what);
  return votes ? `Who votes${has('staff') ? ', and who works here' : ''}` : has('staff') ? `Who works for the ${what}` : `Who runs the ${what}`;
}
const told = (v: TownView) => (v.numbers?.v === FORMAT ? (v.scenes ?? []).flatMap((s) => s.fills ?? []) : []);
/** What the sentences need, when the numbers behind them are there. `shown` is the explorer of the page. */
const lights = (v: TownView, shown: string): Sky | undefined => (v.numbers?.v === FORMAT ? { base: v.numbers, more: v.more, id: v.card.id, name: v.card.name, today: v.today, who: TWINS.includes(v.card.kind), holds: new Set([...shown.matchAll(/ data-key="([a-z-]+)"/g)].map(([, key]) => key!)) } : undefined);
/** The other things that are different here, without those whose number an answer in the same building says already. Each stands in the building of its subject, or in the first one when that isn't in the picture. */
function different(v: TownView, t: Town, r: Standing, of: Sky | undefined): string {
  const home = (s: Scene) => t.rooms.find((x) => x.b.id === (s.dollar ? s.dollar.into ?? 'taxes' : roomOf(s.set))) ?? t.rooms[0];
  return of ? scenesOf(v).slice(1).filter((s) => home(s) === r && !r.lit.some((l) => l[0] === s.ask)).map((s) => also(s, of)).join('') : '';
}

/** "1,006 students in fall 2025. $15,892 was spent on each in the 2023-24 school year." */
function teaches({ of, lit }: Teaches, grades = ''): string {
  const some = (id: string, how: RegExp, say: (n: string, when: string) => string) => { const l = lit.find((x) => x[0] === id), m = l && how.exec(l[1]); return m ? { l: l!, say: say(m[1]!, m[2]!) } : undefined; };
  const all = [some('students', /^\*\*([\d,]+)\*\* (in fall \d{4})/, (n, when) => `**${n}** students ${when}.`), some('per-student', /^\*\*(\$[\d,]+)\*\* (in the [\d-]+ school year)/, (n, when) => `**${n}** was spent on each ${when}.`)].flatMap((x) => x ?? []), by = [...new Set(all.map((x) => x.l[3]).filter(Boolean))];
  return `<li><a href="/${esc(of.id)}"><span class="q">${esc(of.name)}${grades && `, ${grades}`}</span> <span class="a">${all.map((x) => marked(x.say)).join(' ')}</span> <small>${esc(by.filter((x) => !by.some((y) => y !== x && y.includes(x))).join(', '))}</small></a></li>`;
}

/** Who teaches in a town that several school districts share, in the words of /ask, with the way to each. Houston has 21: then the first sentence is in sight, and all the names are one
    touch away. */
function shares(say: string, by: Named[]): string {
  const linked = (text: string) => by.toSorted((a, b) => b.name.length - a.name.length).reduce((all, n) => all.replace(esc(n.name), (name, at: number) => (/<a [^>]*>[^<]*$/.test(all.slice(0, at)) ? name : way(n))), esc(text));
  const all = say.length > SHARES ? sentences(say) : [say], [first, ...rest] = all[0]!.length > SHARES ? ['Several school districts teach here.', ...all] : all as [string, ...string[]];
  return `<p class="of1">${linked(first)}</p>${rest.length ? `<details class="fold"><summary>${first === 'Several school districts teach here.' ? 'All of them' : 'Who else teaches here'}</summary><p>${linked(rest.join(' '))}</p></details>` : ''}`;
}
const SHARES = 170;
/** "Every home in Mendota is in two school districts", when each that the sentence names has a row of its own under it, with the grades it is for. Any other sentence stays whole. */
function rowed(say: string, rows: Named[]): { head: string; grades: Map<string, string> } | undefined {
  const [, head, rest] = /^((?:Every home in .+? is in two school districts)|(?:More than one school district teaches in .+?)): (.+)\.$/.exec(say) ?? [], grades = new Map<string, string>();
  if (!head || !rest) return undefined;
  const left = rows.toSorted((a, b) => b.name.length - a.name.length).reduce((t, { id, name }) => { const at = t.indexOf(name); if (at < 0) return t; const [, for_ = ''] = /^ (for the (?:lower|upper) grades)/.exec(t.slice(at + name.length)) ?? []; grades.set(id, for_); return t.slice(0, at) + t.slice(at + name.length + (for_ ? for_.length + 1 : 0)); }, rest);
  return grades.size === rows.length && !/[^\s,]/.test(left.replace(/\band\b/g, '')) ? { head: `${head}.`, grades } : undefined;
}

function room(v: TownView, t: Town, r: Standing, open: string, of: Sky | undefined): string {
  const { b, lit } = r, what = kindOf(v), asks = new Map(b.asks.map((x) => [x.id, x])), at = (id: string) => (t.whose(id) === 's' ? v.own.s! : t.whose(id) === 'c' ? v.own.c! : v.card.id), taught = districts(v), runner = b.id === 'schools' ? system(v) : undefined, school = taught.find((d) => d.id === v.own.s);
  /* A bar stands only where it says something, and the furthest from the state comes first. */
  const there = explores(v), told_ = there ? shows(there.file, there.who, there.answered) : new Set(voters(v) ? ['voted'] : []);
  const bars = lit.flatMap((l) => { if (told_.has(l[0])) return []; const x = asks.get(l[0])!, use = (x.rate && t.lit.get(x.rate)) || l; const body = bodyOf(v, t, l[0]); return x.bar && use[4] && drawn(use) && (x.still ? /%$/.test(use[4]) : apart(use) >= 0.06) ? [{ use, name: body ? `${x.bar} in ${body.name}` : x.bar, link: linkTo(at(l[0]), use[0]) }] : []; }).toSorted((p, q) => apart(q.use) - apart(p.use)).slice(0, BARS);
  /* A number that stands as a bar isn't said again. The rate of a crime leaves room for how many there were, and none for "44% fewer than in 2022", because
     that hangs on the year it begins with. */
  const many = shown(bars.length, b.id, r.papers.filter((p) => p.brought).length), rows = lit.filter((l) => !(told_.has(l[0]) && ONCE.has(l[0])) && !bars.some((x) => x.use === l || (x.use[0] === `${l[0]}-rate` && bold(l[1]).endsWith('%')))).toSorted((p, q) => Number(UNUSED.test(p[1])) - Number(UNUSED.test(q[1])));
  /* Right under a row of the same office, the year is enough. */
  const said = (l: Lit, over?: Lit) => (over && over[3] === l[3] ? upper(l[2]) : from(l));
  const twice = doubled(v), older = (id: string) => !!there && /^(?:police-)?staff$/.test(id) && !!stands(there.file, there.who, b.id, id, v.today, there.answered)?.older;
  const question = (l: Lit) => { const body = bodyOf(v, t, l[0]), q = asks.get(l[0])!.q, asked = body ? inAll(q, body.name) : local(q, what); return twice.has(l[0]) ? asked.replace(/\?$/, ', by the Census Bureau’s count?') : older(l[0]) ? asked.replace(/\?$/, ', by the newest count?') : asked; };
  /* How often such a number is wrong belongs to it, and stands right under it. */
  const row = (l: Lit, i: number, some: Lit[]) => { const [, say, care = l[6]] = CARE.exec(short(l)) ?? [, short(l)]; const seat = l[0] === 'congress' && l[7], turns = (then: string) => (seat ? ` data-from="${nextDay(seat)}" data-then="${esc(then)}"` : ''); return `<li${l[7] && !seat ? ` data-until="${l[7]}"` : ''}><a href="${linkTo(at(l[0]), l[0])}"><span class="q">${esc(question(l))}</span> <span class="a"${turns(NOBODY)}>${marked(say!)}</span> <small${turns('')}>${care ? `${esc(care)} ` : ''}${esc(said(l, some[i - 1]))}</small></a></li>`; };
  /* What people brought for this place itself stands first, and what only another file says comes last. */
  const lines = (some: Paper[]) => (some.length ? `<ul class="rows3">${some.map(line).join('')}</ul>` : ''), papers = lines(r.papers.filter((p) => p.brought)), more = lines(r.papers.filter((p) => !p.brought));
  const rowsOf = (some: Lit[]) => `<ul class="rows3">${some.map(row).join('')}</ul>`;
  const short_ = r.teach && v.own.shared ? rowed(v.own.shared, r.teach.map((d) => d.of)) : undefined;
  const others = taught.filter((d) => d !== school), whose = short_ ? `<p class="of1">${esc(short_.head)}</p>` : b.id === 'schools' && v.own.few ? '<p class="of1">School districts run most of the others.</p>' : b.id === 'schools' && v.own.shared ? shares(v.own.shared, [...taught, ...(runner ? [runner] : [])]) : b.id === 'schools' && v.own.system ? `<p class="of1">${esc(v.own.system)} ${v.card.kind === 'county' ? 'is the largest school system in the county. It isn’t the only one.' : 'runs the schools here.'}</p>` : runner ? `<p class="of1">${way(runner, upper(runner.name))} runs the schools here.</p>` : b.id === 'schools' && school ? `<p class="of1">${way(school)}${others.length ? `. ${list(others.map((d) => way(d)))} ${others.length > 1 ? 'teach' : 'teaches'} here, too.` : ''}</p>` : r.teach ? `<p class="of1">${upper(inWords(taught.length))} districts teach here.</p>` : '';
  /* Each with its own two numbers, and those that have no room for them with their names, unless the sentence above has all of them. */
  const rest = v.own.shared ? [] : taught.filter((d) => !r.teach?.some((x) => x.of.id === d.id)), shared = r.teach ? `<ul class="rows3">${r.teach.map((d) => teaches(d, short_?.grades.get(d.of.id))).join('')}</ul>${rest.length ? `<details class="fold"><summary>${upper(inWords(rest.length))} more</summary><p>${rest.map((d) => way(d)).join(', ')}</p></details>` : ''}` : '';
  const runs = b.id === 'hall' ? t.keepers.find((k) => k.all) : undefined, theirs = runs ? `<p class="of1">${way(runs.by)} runs this ${esc(what)}. What it decides, plans and spends is on ${way(runs.by, `${its(runs.by.name)} page`)}.</p>` : '';
  const none = r.on ? '' : '<p class="of1">We can’t answer anything about this yet.</p>';
  /* What people look for in this building and we don't have, by name. City hall is open first, and in most towns it has more of these than answers, so they come after. */
  const gone = r.dark.length ? `<p class="none1"><i></i><span>Not here yet: ${esc(list(r.dark.map((g) => g.name)))}</span></p>` : '';
  /* Its own receipt, with the box for one's own bill, was what readers liked most of all. A county's divides $100, and nobody has a bill like that. */
  const slip_ = b.id === 'taxes' ? printed(money(v)) : undefined, bill = lit.find((l) => l[0] === 'tax-bill'), own = slip_ && forBill(slip_, bill?.[1], bill?.[2]), spends = b.id === 'hall' ? spendsOf(money(v)) : undefined;
  const paper = own ? `<details class="fold"><summary>${own.receipt.of === 'town' ? 'See the receipt, and type in your own bill' : 'See the receipt for property tax'}</summary><div class="slip-in">${slip(own)}<div class="slip-beside">${own.receipt.of === 'town' ? MINE : ''}${sendThis({ link: `/${v.card.id}`, title: v.card.name, text: passed(own) })}${worked(own)}</div></div></details>` : '';
  return `<section class="room1" data-room="${b.id}"${b.id === open ? ' data-first' : ''}><div class="wrap"><div><h2>${esc(runs ? 'Who runs it, and who votes' : b.id === 'hall' ? hallTitle(v, r, what) : b.id === 'schools' && (v.own.system ?? v.schools?.system) ? b.title : runner ? `${b.title} of ${runner.name}` : b.id === 'schools' && v.own.few ? 'The few schools that the county runs' : local(b.title, what))}</h2>${whose}${theirs}${none}${bars.length ? chart(v, bars) : ''}${different(v, t, r, of)}</div>${rows.length || paper || papers || more || spends || shared ? `<div class="asks1">${papers}${paper}${shared}${rowsOf(rows.slice(0, many))}${rows.length > many ? `<details class="fold"><summary>${upper(inWords(rows.length - many))} more</summary>${rowsOf(rows.slice(many))}${more}</details>` : more}${spends ? spent(spends) : ''}</div>` : ''}${gone}</div></section>`;
}

/* ---------- the numbers beside others and over the years ---------- */

const POOLS: Partial<Record<Kind, Pool>> = { city: 'city', town: 'town', county: 'county', school: 'schools' };
/** How many voted has two fair bases, registered voters and adult citizens. A page keeps to one: the registered ones, where its explorer has them or a sentence of its own tells of them. */
const voters = (v: TownView): boolean => { const x = explores(v); return (x ? shows(x.file, x.who, x.answered).has('voted') : false) || !!v.scenes?.some((s) => s.set[1].startsWith('vote.')); };
/** The sentences that fit the rest of the page. One about how many work there in another year than the explorer has, or about the county's bill beside the town's own, would be a second
    number for one thing. */
function scenesOf(v: TownView): Scene[] {
  const x = explores(v), votes = voters(v);
  return (v.scenes ?? []).filter(({ set: [, row, year], until }) => {
    if (until && until < v.today) return false;
    const [id, pool] = row.split('.') as [string, string | undefined];
    if (id === 'turnout') return !votes;
    if (row === 'bill.county' && v.card.kind !== 'county') return !v.own.a.some((l) => l[0] === 'tax-bill');
    return !(x && pool === x.who.pool && /^(?:jobs|police)$/.test(id)) || year === (opensIn(x.file, x.who, id, v.today) ?? year);
  });
}
/** Where the explorer has the school system of a town whose county has several. */
const systemIn = (file: ExploreFile, id: string, name?: string) => { const [tail] = (name && file.places.schools.find((p) => p[1] === name)) || []; return tail && `${id.split('/')[0]}/${tail}`; };
/** What the explorer of this page needs. A file of another format, or none, leaves it out, and the page is as it was. */
function explores(v: TownView): { file: ExploreFile; who: Who; answered: Answered } | undefined {
  const { card, own, schools, county, numbers: file } = v, pool = POOLS[card.kind];
  if (!pool || !PAGES.includes(pool) || file?.v !== FORMAT) return undefined;
  const lines: [string | undefined, Home | undefined][] = [[card.id, own], [own.s, schools], [own.c, county]];
  return { file, who: { id: card.id, pool, name: card.name, s: own.s ?? systemIn(file, card.id, own.system), c: own.c ?? counties(v)[0]?.id }, answered: (ask, id) => !!lines.find(([of]) => of === id)?.[1]?.a.some((l) => l[0] === ask) };
}
function numbers(v: TownView, t: Town, open: string): string {
  const x = explores(v);
  return x ? explorer(x.file, x.who, v.today, x.answered, open, (room) => { const r = t.rooms.find((y) => y.b.id === room); return r && sign(v, t, r).ask; }) : '';
}

/* ---------- what we have, and what is missing ---------- */

const years = (l: Lit) => [...`${short(l)} ${l[2]}`.matchAll(/(?<![\d$,.])(?:19|20)\d\d(?![\d,%])/g)].map((m) => m[0]);
/** An office in two or three words. Its whole name stands with each answer. */
const OFFICES: [RegExp, string][] = [
  [/Public Instruction|Education Agency/, 'State school office'], [/Department of Education/, 'U.S. Dept. of Education'], [/Sheriffs/, 'Sheriffs and police chiefs'], [/^U\.S\. |^FBI|^EPA|^Census/, ''], [/Bureau of Labor/, 'U.S. Dept. of Labor'], [/^Election/, 'Election commission'],
  [/County|^City of/, 'County'], [/Auditor/, 'State Auditor'], [/Comptroller|Controller/, 'State Comptroller'], [/Bond Review/, 'State bond board'], [/Revenue|Tax|Equalization|Assessment|Treasury|Recaudaci/, 'State tax office'], [/./, 'State'],
];
const nick = (who: string) => OFFICES.find(([test]) => test.test(who))?.[1] || who;
/** One line has room for so many letters beside the name of a building and its years. */
const ROOM = 24;
/** One line for each building: from whom most of it is, and the years of that. */
function have(v: TownView, t: Town): string {
  return `<h2>What we have</h2><ul class="have1">${t.rooms.filter((r) => r.on).map((r) => {
    const by = new Map<string, Lit[]>();
    /* Who counts the votes says nothing about the money. */
    const about = r.b.id === 'hall' && moneyIn(r) && r.lit.some((l) => MONEY.has(l[0]) && l[3]) ? r.lit.filter((l) => MONEY.has(l[0])) : r.teach?.flatMap((d) => d.lit) ?? r.lit;
    for (const l of about) if (l[3]) by.set(nick(l[3]), [...(by.get(nick(l[3])) ?? []), l]);
    /* What people brought for this place itself comes before everything that is counted for all places. */
    const hall = r.b.id === 'hall', money = hall && moneyIn(r), brought = r.papers.filter((p) => p.brought), who = brought.length ? [`its own ${list([...new Set(brought.map((p) => thing(p.record)))])}`] : [], from: Lit[] = [];
    for (const [name, some] of [...by].toSorted(([, p], [, q]) => q.length - p.length)) if (!who.length || [...who, name].join(', ').length <= ROOM) { who.push(name); from.push(...some); }
    const y = from.flatMap(years).filter((x) => x <= v.today.slice(0, 4)).toSorted(), span = !y.length ? '' : y[0] === y.at(-1) ? y[0]! : `${y[0]} to ${y.at(-1)}`;
    return `<li><b>${esc(hall ? (money ? 'Money' : 'Voting') : nameOf(v, r))}</b> <span>${esc(upper(who.join(', ')))}</span> <small>${span}</small></li>`;
  }).join('')}</ul>`;
}
/** One address in five is written in capital letters. */
const hostOf = (site: string) => /^https?:\/\/(?:www\.)?([^/]+)/i.exec(site)?.[1]?.toLowerCase() ?? '';
function missing(v: TownView, t: Town): string {
  const { card } = v, what = kindOf(v), site = publisherSite(card), host = hostOf(site), where = full(card, v.own.state);
  /* Somebody else can have the town's address by now. The Worker leaves out the ones on our list, and for a page that was kept from before, scripts/place.ts
     goes by `data-look` and takes every one of these links away from it. */
  const look = (g: Gap) => `<a data-look="${esc(g.find)}" data-search="${esc(search(`${where} ${g.find}`))}" href="${esc(search(`${host ? `site:${host}` : where} ${g.find}`))}" rel="nofollow noreferrer">${host ? `Search ${esc(host)}` : 'Search the web'}</a>`;
  /* The schools aren't the town's, and their results aren't on its website. */
  const runner = system(v), school = card.kind === 'school' ? undefined : (runner ?? districts(v).find((d) => d.id === v.own.s)), theirs = (runner && v.schools?.web && hostOf(v.schools.web)) || '';
  const web = (g: Gap) => {
    if (!school || g.room !== 'schools') return look(g);
    const wide = search(`${school.name}, ${v.own.state} ${g.find}`);
    return theirs ? `<a data-look="${esc(g.find)}" data-of="${esc(school.id)}" data-search="${esc(wide)}" href="${esc(search(`site:${theirs} ${g.find}`))}" rel="nofollow noreferrer">Search ${esc(theirs)}</a>` : `<a href="${esc(wide)}" rel="nofollow noreferrer">Search the web</a>`;
  };
  const [county] = counties(v), near = (g: Gap) => (county && v.county?.a.some((l) => l[0] === g.id) ? ` <a href="${linkTo(county.id, g.id)}">See ${esc(county.name)}</a>.` : '');
  const left = gone({ card, does: v.own.does ?? '' }), partial = left.filter((r) => card.squares[r]?.partial);
  const picks = t.gaps.filter((g) => g.add), counted = t.gaps.filter((g) => g.counted);
  const to = (g: Gap) => {
    const schools = g.room === 'schools', by = schools && school ? school : card;
    const name = schools && !school && v.own.system ? v.own.system : by.name;
    const place = by === card && name === card.name ? where : `${name}, ${v.own.state}`;
    return gapLine(g, place, by.id, by === card ? card.kind : 'school');
  };
  const question = (g: Gap) => runner && g.room === 'schools' ? inAll(g.q(what), runner.name) : g.q(what);
  const all = promptFor(where);
  const choices = picks.map((g) => `<li id="no-${g.id}"><label><input type="radio" name="missing" value="${g.id}" data-line="${esc(to(g))}" data-question="${esc(question(g))}"><span>${esc(g.pick!)}</span></label></li>`).join('');
  const choose = picks.length ? `<p class="mi-lead">Your AI agent can add it. Pick one, or take everything.</p>
<ul class="mi-chips" data-one role="radiogroup" aria-label="What to add"><li><label><input type="radio" name="missing" value="" data-line="${esc(all)}" checked><span>Everything</span></label></li>${choices}</ul>
<p class="mi-q" role="status" hidden></p>` : '';
  const searches = picks.map((g) => `<p class="mi-self" data-for="${g.id}" hidden>No AI agent? ${web(g)}.</p>`).join('');
  const counts = counted.length ? `<ul class="mi-count">${counted.map((g) => `<li id="no-${g.id}"><b>${esc(question(g))}</b> We don’t have that for ${esc(card.name)}.${near(g)}</li>`).join('')}</ul>` : '';
  return `<h2>What’s missing</h2><div data-give="${left.join(' ')}">${choose}${picks.length || partial.length ? oneLine('line-first', all) : ''}${searches}</div>${counts}${partial.length ? `<p>We still need the rest of the records on ${esc(list(partial.map(thing)))}.</p>` : ''}${v.credit ?? ''}`;
}

/** The days after which this page can say something else: a term or a rate ends, a change comes near, or a year begins. */
export const ends = (v: TownView): string[] => [...[v.own, v.schools, v.county].flatMap((h) => h?.a.map((l) => (l[0] === 'congress' ? '' : l[7])) ?? []), ...[v.own, v.schools].flatMap((h) => h?.picks?.map((p) => p.until ?? '') ?? []), ...papersOf(v).map((p) => p.until ?? ''), ...(v.news?.until ? [v.news.until] : []), ...turns(v.scenes ?? []), ...(v.own.soon ? [new Date(Date.parse(v.own.soon.day) - (SOON + 1) * 864e5).toISOString().slice(0, 10)] : []), `${v.today.slice(0, 4)}-12-31`].filter(Boolean);

/** Longer names stand smaller, so that they fit a phone in two lines. */
const LONG = 17, TWINS: Kind[] = ['city', 'town'];
export const townOf = (v: TownView) => compose(v.card, v.own, v.schools, v.county, v.today, papersOf(v), told(v), v.teach);
export function townPage(v: TownView): string {
  const { card } = v, t = townOf(v), lit = (id: string) => t.rooms.find((r) => r.b.id === id && r.on > 1), first = one(v), what = kindOf(v), [county] = counties(v), { twin } = v.own;
  /* A dollar in the sky opens the building that it is about: the schools that get it, or the taxes, where the whole bill stands. So does a tax that changes on a day. */
  const scenes = scenesOf(v), [about] = scenes, open = ((about?.dollar || about?.day ? lit(about.dollar?.into ?? 'taxes') : undefined) ?? lit(card.kind === 'school' ? 'schools' : 'hall') ?? t.rooms.find((r) => r.on) ?? t.rooms[0]!).b.id;
  const many = card.kind === 'school' ? t.lit.get('students') : t.lit.get('people'), n = many && bold(many[1]), one1 = n === '1', who = card.kind === 'school' ? (one1 ? 'student' : 'students') : one1 ? 'person' : 'people';
  const line = card.kind === 'tribe' ? 'A tribe is a government of its own, and it decides what it publishes.' : `${/^[aeiou]/.test(what) ? 'An' : 'A'} ${what}${n && /^[\d,]+$/.test(n) && n !== '0' ? ` ${card.kind === 'school' ? 'with' : 'of'} ${n} ${who}` : ''}${county && card.kind !== 'county' ? ` in <a href="/${esc(county.id)}">${esc(county.name)}</a>` : ''}.${t.keepers.filter((k) => k.all).map((k) => ` ${way(k.by)} runs it.`).join('')}`;
  const also = v.own.names.filter((p) => p.id !== county?.id), near = also.slice(0, also.length > 3 ? 2 : 3), rest = also.length - near.length, other = twin ? `This is the ${esc(what)}. The <a href="/${esc(twin.id)}">${esc(twin.name)}</a> has a page of its own. ` : '', decides = TWINS.includes(card.kind) ? ` <a href="/who/${esc(card.id)}">Who decides what here?</a>` : '';
  const site = v.inside ? '' : ownSite(card, v.own.state);
  const says = (o: One) => `<div class="one1"${o.until ? ` data-until="${o.until}"` : ''}><p class="say1"><a href="${esc(o.link)}">${o.ask ? `<span class="q">${esc(o.ask)}</span> ` : ''}${marked(o.say)}</a></p><div class="src1"><span>${o.from}</span>${sendThis({ link: `/${card.id}`, title: card.name, text: `${card.name}: ${o.ask ? `${o.ask} ` : ''}${o.say.replaceAll('**', '')}`, label: 'Send this' })}</div></div>`;
  const shown = numbers(v, t, open), of = lights(v, shown), top = of && scenes.length ? sky(scenes[0]!, of, t.rooms.map((r) => r.b.id)) : '';
  return `<div class="town1"><section class="sky1"><div class="wrap"><div><h1${card.name.length > LONG ? ' class="long"' : ''}><span data-name>${esc(card.name)}</span></h1><p class="is1">${line}</p></div>${top || !first ? '' : says(first)}</div>${top}${picture(v, t, open, !top)}</section>${shown}${t.rooms.map((r) => room(v, t, r, open, of)).join('')}<div class="wrap after1">${v.week ? `<section data-part="week">${v.week}</section>` : ''}<section>${have(v, t)}${near.length || decides || other || site || kept(t) ? `<p class="near1">${other}${kept(t)}${near.length ? `Also here: ${near.map((p) => way(p)).join(', ')}${rest ? ` and ${inWords(rest)} more` : ''}.` : ''}${decides}${site}</p>` : ''}</section>${t.gaps.length || Object.values(card.squares).some((s) => s.partial) ? `<section id="add">${missing(v, t)}</section>` : ''}${v.inside ? `<section data-wide data-part="here">${v.inside}</section>` : ''}</div></div>`;
}

/* ---------- what a search engine and a message show ---------- */

const ABOUT: [room: string, says: string][] = [['hall', 'spending'], ['taxes', 'taxes'], ['police', 'crime'], ['schools', 'schools'], ['water', 'water']], TITLE = 60;
/** The parts of the page, for the template of the site. `plain` is the other way to draw a place, and goes away. */
export function townSlots(v: TownView): Record<'title' | 'description' | 'ground' | 'town' | 'plain', string> {
  const { card } = v, t = townOf(v), [county] = counties(v), twins = county && (card.kind === 'town' || card.id.endsWith(`-${county.id.split('/')[1]}`)) && !card.name.endsWith(county.name);
  const where = full(card, twins ? `${county.name}, ${v.own.state}` : v.own.state), all = ABOUT.filter(([id]) => (card.kind !== 'school' || id !== 'schools') && t.rooms.some((r) => r.b.id === id && (r.lit.length || r.teach) && (id !== 'hall' || moneyIn(r)))).map(([, says]) => says);
  const title = [4, 3, 2, 1].map((n) => `${where}: ${list(all.slice(0, n))}`).find((x) => all.length && x.length <= TITLE) ?? where, steady = one({ ...v, own: { ...v.own, soon: undefined } });
  return { title, description: `${steady ? `${where}. ${steady.ask ? `${steady.ask} ` : ''}${steady.say.replaceAll('**', '')} ` : `${where}. `}Answers from official records, and what is missing.`, ground: 'at-night', town: townPage(v), plain: '' };
}
