/* One answer, from GET /answer and at its own address. The shape the Worker sends, and the same answer as finished
   HTML. The home page draws it in the browser and the Worker puts it in the template at /_answer, so an answer looks the
   same in both. No Node, no Astro and no database here. */
import { isSheet } from './official.ts';
import { councilHtml, type CouncilDraw } from './council-votes.ts';
import { calmHtml, helpHtml, stoodHtml, unbroken, way, type Help, type Way } from './help.ts';
import type { Report } from './lead.ts';
import { lookHtml } from './look.ts';
import { oneBox } from './onebox.ts';
import { slip, type Slip } from './receipt.ts';
import { riseHtml, type Rise } from './rise.ts';
import { sendThis } from './send.ts';
import { COUNTRY, its, esc as escaped, marked as markedUp, sentences } from './words.ts';

export interface Row { id?: string; name: string; value: number; /** The number as people read it: "$318". */ says: string; here?: true; middle?: true }
export interface Drawing { as: 'years' | 'places' | 'parts'; what: string; rows: Row[] }
export interface More { question: string; say?: string; link: string }
export interface Answer {
  kind: 'answer' | 'choose' | 'missing' | 'place' | 'urgent' | 'unsure';
  /** The question was in Spanish, and so are `question` and `say`. */
  lang?: 'es';
  /** Our own name for its subject, when its address leads somewhere else. */
  about?: string;
  /** Always our words, never what somebody typed. */
  question: string;
  /** "Yes.", "No.", "About the same." or "It goes up and down.", only when the numbers have earned it. See sure.ts. */
  word?: string;
  /** The answer by itself, about 14 words, with ** around the number that matters. Without the word. */
  say: string;
  line?: string;
  /** Said before the answer when it isn't quite what was asked: "The records don’t say why." */
  instead?: string;
  /** Its number is told with how often that count is off, and never on a picture. See checked.ts. */
  unchecked?: true;
  cannot?: string;
  /** Nobody counted this here. The Census Bureau worked it out from places like it. */
  soft?: true;
  draw?: Drawing;
  /** The receipt, when the question is where property tax goes. The page prints it, and `say` says whose it is. */
  slip?: Slip;
  /** Where the answer is that these records can't give: a water system's yearly report has its lead results. */
  report?: Report;
  /** Who is on a tax bill, what changed, and what to look for at home. It stands in the place of `line`. */
  rise?: Rise;
  /** On which day to live there, until when to apply, and how often: one short line each, in the place of `line`. */
  steps?: { rows: { what: string; say: string }[]; rest: string };
  /** What a council answers with: a day, a vote or names. */
  council?: CouncilDraw;
  more: More[];
  place?: { id: string; name: string; state: string; link: string };
  /** Added by the page and never sent: every way to call or write that stood on it before, for a screen without any (scripts/stood.ts). */
  stood?: Way[];
  source?: { name: string; url: string; page: string };
  as_of?: string;
  choose?: { id: string; name: string; say?: string; link: string }[];
  /** What we don't hold. Without a record, nobody should add it, and there is no line to paste. */
  missing?: {
    /** Our own name for what it is. "narrower" is what nothing here understands. */
    about?: string;
    /** Which of our subjects it is about, when there is one. */
    subject?: string;
    record: string;
    /** Whoever really keeps it, so that "Ask …" is right: "The Florida Department of Revenue". */
    who: string; url: string;
    /** What that page is, when we know more than the front door: "Property tax rate and tax of every city". */
    page?: string;
    /** What is true about it everywhere: "State law sets the rules, and the county works out each bill." */
    note?: string;
    /** A program can bring it in, in minutes. Then `note` says that, and it is the heading over the line to paste. */
    easy?: true;
    ask: string;
    /** The one official file that would answer it for many places at once, and for how many of what. */
    lights?: number; of?: string;
    /** The place's own website, without the rest of its address. The page can search it for our name of the thing. What
        somebody typed never goes into that link: we don't pass it on to anybody. */
    site?: string;
    /** Without a page to open: the words that find it in a web search. */
    find?: string;
  };
  /** With `unsure`: what we know that we don't have, on its own page with who has it. */
  lacks?: { question: string; link: string; record?: string };
  /** On the page of a place only: the one page that has exactly this, or that says we don't have exactly this. Every word was used, so Enter opens it. */
  fits?: string;
  /** While somebody types there: other places that begin with the same letters. */
  towns?: { id: string; name: string; say?: string; link: string }[];
  /** With `unsure`: none of the questions below is what somebody asked, and the first line says so. */
  none?: true;
  /** With `unsure`: where the place itself is on the web. */
  site?: { name: string; url: string };
  /** The words were Spanish, so the numbers to call are said in Spanish. */
  es?: true;
  /** The box only: the address somebody typed, exactly as it would be sent. Nothing leaves the page before they tap. The Worker never
      sends this, and it is in no history and no storage. */
  look?: string;
  /** With `missing`: the closest thing we do know, whole. */
  near?: Pick<Answer, 'question' | 'word' | 'say' | 'line' | 'source' | 'as_of'> & { link: string };
  /** Somebody needs help now: the numbers to call. It is the whole screen. */
  help?: Help;
  /** It isn't clear that somebody does, so the numbers stand over the answer. */
  first?: { says: string; ways: Way[] };
  /** The same line below an answer that stands by itself and is about something close. */
  below?: { says: string; ways: Way[] };
  /** When it isn't clear what somebody asks: up to four of our own questions about the place. */
  offers?: { question: string; link: string; /** The answer itself, when no page has exactly this one. It is shown when somebody taps it, and not before. */ answer?: Answer }[];
  /** Under that, nothing says that we don't have it. */
  quiet?: true;
  link?: string;
  picture?: string;
}

/** The server writes a plain apostrophe. People read a curved one. */
const curved = (s: string) => s.replace(/(?<=\w)'(?=\w|\s|$)/g, '’'), esc = (s: string) => escaped(curved(s)), marked = (s: string) => markedUp(curved(s));
const web = (url: string) => (/^https?:\/\//.test(url) ? esc(url) : '#'), plain = (s: string) => s.replaceAll('**', '');
const own = (path: string) => (/^\/(?!\/)/.test(path) ? esc(path) : '#');
const host = (url: string) => { try { return new URL(url).hostname.replace(/^www\./, ''); } catch { return ''; } };

/* What the sign says when we don't have it. It has to be about us and never about the place: under "Will schools close?",
   a sign that said "Not yet." was read as the answer. "Yet" is only for what somebody can add. */
const dark = (m: Answer['missing']) => (m?.ask ? 'We don’t have it yet.' : 'We don’t have it.');
export const HELP = 'Help us get the answer';
/** "We don’t have the days for trash pickup in Toledo." says what the sign and the heading say, so it isn't said twice. What
    comes after it does stay: "and we don’t know whose job it is. City Hall may." */
const more = (say: string) => { const [, rest] = /^\W*we don[’']t have\b.*?, and (.+)$/is.exec(say) ?? []; return rest ? rest[0].toUpperCase() + rest.slice(1) : /^\W*(?:not yet|we don[’']t have)\b/i.test(say) ? '' : say; };
/** What goes across the screen, and the sentence under it. A word that the numbers have earned, or else the number. When
    we don't have it, the words are a sign that isn't lit. */
export function verdict(a: Pick<Answer, 'word' | 'say'> & Partial<Pick<Answer, 'kind' | 'missing' | 'place' | 'lang'>>): { big: string; rest: string; off?: true } {
  /* "Who won the super bowl?" No town has it, so there is nothing we don't have yet. */
  if (a.kind === 'missing' && (a.lang || (!a.place && !a.missing?.who && !a.missing?.ask))) return { big: '', rest: a.say };
  if (a.kind === 'missing') return { big: dark(a.missing), rest: a.missing?.ask ? `${HELP}.` : more(a.say), off: true };
  if (a.word) return { big: a.word, rest: a.say };
  /* Only a number that the sentence begins with. "Tulsa is split between 3 districts" is not answered by a 3, and a name in
     the same marks is no number. */
  const [, number, after] = /^(\*\*(?=[^*]*\d)[^*]{1,13}\*\*)\s+(.+)$/s.exec(a.say) ?? [];
  return number ? { big: number, rest: after } : { big: '', rest: a.say };
}
/** A long word stands on two lines, so that it stays as large as a short one: "About / the same." */
export function twoLines(big: string): string[] {
  const words = big.split(' ');
  if (big.length < 10 || words.length < 2) return [big];
  const cuts = words.slice(1).map((_, i) => [words.slice(0, i + 1).join(' '), words.slice(i + 1).join(' ')]);
  return cuts.toSorted((x, y) => Math.max(...x.map((l) => l.length)) - Math.max(...y.map((l) => l.length)))[0];
}
const size = (text: string) => { const n = plain(text).length; return n < 48 ? 'short' : n < 92 ? '' : 'long'; };

/** What gets passed on: the answer, and what it stands beside, because that is what people write when they send one. */
export const passed = (a: Answer) => [a.question, a.instead, a.word, plain(a.say), a.line && a.line.length <= 150 ? plain(a.line) : ''].filter(Boolean).join(' ');
/** Our own page of the record. */
const ours = (page: string) => page.replace(/^https:\/\/civic\.sh(?=\/)/, '');
/** What an answer can't say: the first sentence stands on the page when it is short, because "It isn’t the size of a class"
    is no use to somebody who has read it as one. The rest is one tap away. */
function warns({ cannot = '' }: Answer): [string, string] {
  const [first = '', ...rest] = sentences(plain(cannot));
  return first.split(' ').length <= 14 ? [first, rest.join(' ')] : ['', plain(cannot)];
}
/** Who counted it stands on the page. The official page and all we have from it are one tap away. */
function how(a: Answer): string {
  const s = a.source, page = s && ours(s.page), [, more] = warns(a), worked = a.slip?.receipt.how ?? a.rise?.how;
  if (!s && !more) return '';
  return `<details class="ans-how"><summary>How we know${s ? `: ${esc(s.name)}${a.as_of ? `, ${esc(a.as_of)}` : ''}` : ''}</summary>${s ? `<p>${ours(s.url) === page ? `<a href="${own(page!)}">Everything we have from it</a>` : `<a href="${web(s.url)}">The official ${isSheet(s.url) ? 'file, a spreadsheet' : 'page'}</a>${/^\/(?!\/)/.test(page!) ? ` and <a href="${own(page!)}">everything we have from it</a>` : ''}`}</p>` : ''}${worked ? `<p>${esc(worked)}</p>` : ''}${more && `<p>${esc(more)}</p>`}</details>`;
}
/** What belongs to a number and isn't the answer: how sure it is, and what a rule makes of one home. It is said with it wherever the
    answer goes. On the page it stands right under it, in the size of a sentence. */
const SMALL = /^(.+?[.!?]) ((?:For each resident that is at least (?:twice|10 times) |Where somebody checked,|Nobody has checked |A \$[\d,]+ home |Too much lead or copper ).+)$/s;
function told(a: Answer): string {
  if (a.quiet) return '';
  const { big, rest, off } = verdict(a), set = twoLines(plain(big)), hot = big.startsWith('**');
  /* The sign says that we don't have it. What the server says about it stands under it only when it adds something: "Bend’s
     permit office decides that." */
  /* "City Hall may" and "Try Fresno’s website" say one thing twice. */
  const under = off ? (a.missing?.url && !a.missing.who ? more(a.say).replace(/ (?:City Hall|The \w+|USA\.gov) may\.$/, '') : more(a.say)) : rest;
  const [, main, small] = SMALL.exec(under) ?? ['', under, ''];
  return `<p class="ans-say ${size(small ? main : rest)}">${big ? `<span class="ans-big${/[gjpqy]/.test(set.at(-1)!) ? ' deep' : ''}${off ? ' off' : ''}" style="--c:${Math.max(...set.map((l) => l.length))}">${set.map((l) => (hot ? `<span class="n">${esc(l)}</span>` : esc(l))).join('<br />')}</span> ` : ''}${main && `<span class="ans-rest">${marked(unbroken(main))}</span>`}</p>${small && `<p class="ans-care">${esc(plain(small))}</p>`}`;
}
/** A picture that is the answer: the receipt of a property tax bill. It stands beside the words on a wide screen and under them
    on a phone. */
const art = (a: Answer): string => (a.slip ? slip(a.slip) : '');
/** "permits, zoning and inspections", from the server's own heading "Permits, zoning and inspections in Bend". Also "Lawsuits
    against Bend" and "The approved budget of Bend". */
function thing({ question, place }: Answer): string {
  const end = place && [' in ', ' of ', ' for ', ' from ', ' against '].map((w) => w + place.name).find((e) => question.endsWith(e));
  return end ? question.slice(0, -end.length).replace(/^The /, 'the ').replace(/^[A-Z](?=[a-z])/, (c) => c.toLowerCase()) : '';
}
const OWN = /[’'](?:s)? website$/;
/** A search for what we don't have, in our words and never in theirs. It says where it goes before anybody taps it. */
function search(a: Answer): string {
  const { find = '', site = '', page = '' } = a.missing!, ours = thing(a), at = /^[a-z0-9.-]+$/.test(site) ? site : '';
  const [words, says] = find ? [find, `Search the web for “${find}”`] : at && ours ? [`site:${at} ${ours.replace(/,| and\b/g, '')}`, `Search ${page || at} for ${ours}`] : [];
  return words ? `<p class="ans-who"><a href="https://duckduckgo.com/?q=${encodeURIComponent(words)}" rel="noreferrer">${esc(says!)}, with DuckDuckGo</a></p>` : '';
}
/** Whoever has it: the page itself where we know it, and a search for exactly that. It stands above the line that asks for
    help, because 24 people who walked the site wanted to be helped first. */
function keeps(a: Answer): string {
  const m = a.missing;
  if (!m || (!m.who && !m.url && !m.find)) return '';
  if (a.lang) return m.url ? `<p class="ans-who"><a href="${web(m.url)}">Sitio web de ${esc(a.place?.name ?? host(m.url))}</a></p>` : '';
  /* "Fresno’s website" says already whose that is. Without somebody to name, it is only where the town is on the web. */
  const link = m.url && `<a href="${web(m.url)}">${esc(m.page ?? host(m.url))}</a>`, who = esc(m.who.replace(/^The /, 'the ')), note = m.note && !m.easy ? `${esc(m.note)} ` : '';
  /* "Florida has one page for the whole state. Ask Florida’s tax office: …" is one sentence for somebody who reads it here. */
  const whole = ' has one page for the whole state';
  if (who && link && note.endsWith(`${whole}. `)) return `<p class="ans-who">${who.replace(/^the /, 'The ')}${whole}: ${link}</p>${search(a)}`;
  const ask = !m.who || (link && OWN.test(m.page ?? '')) ? link && `Try ${link}.` : `Ask ${who}${link ? `: ${link}` : '.'}`;
  return `${note || ask ? `<p class="ans-who">${note}${ask}</p>` : ''}${search(a)}`;
}
/** The closest thing we do know, whole, with its own question and its year, and the way on from here. It is the one light on the page. */
function closest({ near: n }: Answer): string {
  return n ? `<aside class="ans-near lamplit"><p class="ans-h">What we do know</p><a href="${own(n.link)}" data-ask><span class="ans-near-q">${esc(n.question)}</span> <span class="ans-near-say">${n.word ? `${esc(n.word)} ` : ''}${marked(unbroken(n.say))}${n.as_of && !n.say.includes(n.as_of) && !/\b(?:19|20)\d\d\b/.test(n.say) ? ` From ${esc(n.as_of)}.` : ''}</span></a></aside>` : '';
}
/** One light for each place that one file would answer for, all of them off but the reader's. They come on when somebody
    takes the line. A pattern draws them, so 5,000 weigh as much as fifty. */
function field(n: number): string {
  const across = Math.max(12, Math.ceil(Math.sqrt(n * 3.4))), rows = Math.ceil(n / across), full = Math.floor(n / across), left = n % across;
  const all = `M0 0H${across * 10}V${full * 10}H0Z${left ? `M0 ${full * 10}H${left * 10}v10H0Z` : ''}`, x = Math.floor(across * 0.42) * 10 + 5, y = Math.max(0, Math.floor((full - 1) / 2)) * 10 + 5, dots = (id: string) => `<pattern id="${id}" width="10" height="10" patternUnits="userSpaceOnUse"><circle cx="5" cy="5" r="3" /></pattern>`;
  return `<svg class="ans-field" viewBox="0 0 ${across * 10} ${rows * 10}" aria-hidden="true" style="--x:${((x / (across * 10)) * 100).toFixed(1)}%;--y:${((y / (rows * 10)) * 100).toFixed(1)}%"><defs>${dots('dots-off')}${dots('dots-on')}</defs><path d="${all}" fill="url(#dots-off)" /><path class="on" d="${all}" fill="url(#dots-on)" /><circle class="me" cx="${x}" cy="${y}" r="3.6" /><circle class="ring" cx="${x}" cy="${y}" r="9" /></svg>`;
}
/** The one job of the page for what we don't have: the line for exactly this, and one tap away the way to help without an agent. */
function add(a: Answer): string {
  const { record = '', ask = '', lights = 0, of = '' } = a.missing ?? {};
  if (!record || !ask) return '';
  const many = lights > 1 && of, [soon, ...how] = a.missing?.easy ? (a.missing.note ?? '').split(/(?<=\.) /) : [];
  return `<section class="ans-add"><h3>${soon ? esc(soon.replace(/\.$/, '')) : HELP}${many ? ` for <span class="lights">${lights.toLocaleString('en-US')}</span> ${esc(of)}` : ''}.</h3>${how.length ? `<p class="soon-how">${esc(how.join(' '))}</p>` : ''}${many ? field(lights) : ''}${oneBox({ id: 'line-ask', tab: 'This answer', line: ask })}
${a.place && !soon ? `<details class="no-agent"><summary>No AI agent?</summary><p><b>You asked, and that counts.</b> Agents add what people ask for most. If you know the page that has it, paste its address here. You need no account.</p><form class="ans-link" action="/send"><input type="hidden" name="place" value="${esc(a.place.id)}" /><input type="hidden" name="record" value="${esc(record)}" /><input name="link" type="text" inputmode="url" required placeholder="https://" aria-label="The address of the page" /><button>Send</button></form></details>` : ''}</section>`;
}

/** The question, with its place as something to change. Without a script it leads to the place. */
function asked(a: Answer): string {
  const q = esc(a.question), name = a.place && esc(a.place.name);
  if (!name || !a.link?.includes('/ask/') || !q.includes(name) || (a.kind === 'missing' && !a.choose?.length)) return q;
  /* "Cleveland’s" is one word, and the mark that says it can be changed comes after it. */
  const at = q.indexOf(name), end = at + name.length + (/^’s?/.exec(q.slice(at + name.length))?.[0].length ?? 0);
  return `${q.slice(0, at)}<a class="ans-place" href="${own(a.place!.link)}" data-change="${own(a.link)}" title="Change the place">${q.slice(at, end).replace(/\S+$/, '<span>$&</span>')}</a>${q.slice(end)}`;
}
/** The places a question could be about. A tap asks the same words again for that one, so nobody has to type them twice. */
export const choices = ({ choose = [] }: Answer) => (choose.length ? `<ul class="ans-which">${choose.slice(0, 7).map((c) => `<li><a href="${own(c.link)}" data-at="${esc(c.id)}">${esc(c.name)}${c.say ? `<small>${esc(plain(c.say))}</small>` : ''}</a></li>`).join('')}</ul>` : '');
/** Nothing is claimed: up to four of our own questions, one tap each, and the ways on. */
function unsure(a: Answer, level: string): string {
  const list = a.offers ?? [], p = a.place, lacks = a.lacks ? `<p class="ans-who">We don’t have this yet: <a href="${own(a.lacks.link)}" data-ask>${esc(a.lacks.question)}</a></p>` : '';
  return `<div class="ans ans-unsure" data-kind="unsure">${a.instead ? `<p class="ans-instead">${esc(a.instead)}</p>` : ''}<${level} class="ans-q" tabindex="-1">${esc(a.question)}</${level}>${a.none ? lacks : ''}${a.say ? `<p class="ans-say long">${esc(a.say)}</p>` : ''}
${list.length ? `<ul class="ans-offers">${list.map((o, i) => `<li><a href="${own(o.link)}"${o.answer ? ` data-offer="${i}"` : o.link.includes('/ask/') ? ' data-ask' : ''}>${esc(o.question)}</a></li>`).join('')}</ul>` : ''}${a.choose?.length ? `<p class="ans-who">Not this one? ${a.choose.map((c) => `<a href="${own(c.link)}"${c.link.includes('/ask/') ? ' data-ask' : ''}>${esc(c.name)}</a>`).join(' · ')}</p>` : ''}
${a.none ? '' : lacks}${a.site ? `<p class="ans-who">Something else? Try <a href="${web(a.site.url)}">${esc(a.site.name)}</a>.</p>` : ''}${p ? `<p class="ans-who"><a href="${own(p.link)}">Everything about ${esc(p.name)}</a></p>` : ''}</div>`;
}
/** Pages that somebody opens who needs help, for themselves or for somebody close. */
const HELPS = /\/ask\/(?:homeless|food-help|housing-help|eviction|tenant|benefits|lost-work|elder-abuse)$/;
/** The three numbers to call stand over every reply to somebody's words, because nobody can say who is asking. A page of its own is no such reply, so they
    stand at its end, unless it is about help. */
const calmFirst = (a: Answer, whole: boolean) => a.kind !== 'answer' && !a.first && !(whole && !HELPS.test(a.link ?? ''));
/** The question, the answer and what to do with it. `whole` is its own page. */
export function answerHtml(a: Answer, { whole = false } = {}): string {
  if (a.help) return helpHtml(a, whole ? 'h1' : 'h2');
  return `${a.stood ? stoodHtml(a.stood, a.es ?? a.lang === 'es') : calmFirst(a, whole) ? calmHtml(a.es ?? a.lang === 'es') : ''}${screen(a, whole)}`;
}
function screen(a: Answer, whole: boolean): string {
  if (a.below) { const { below, ...rest } = a; return `${screen(rest, whole)}<aside class="ans-below">${esc(below.says)} <span>${below.ways.map((w) => way(w)).join(' ')}</span></aside>`; }
  if (a.kind === 'unsure') return unsure(a, whole ? 'h1' : 'h2');
  /* Over an answer, in doubt. Then no sign says "We don't have it", and nobody is asked to help us. */
  if (a.first) {
    const { first, ...rest } = a, bare: Answer = rest.kind === 'missing' ? { ...rest, say: '', missing: rest.missing && { ...rest.missing, record: '', ask: '' }, quiet: true } : rest;
    return `<aside class="ans-first">${esc(first.says)} <span>${first.ways.map((w) => way(w)).join(' ')}</span></aside>${screen(bare, whole)}`;
  }
  if (a.look) return lookHtml(a.question, a.look);
  const missing = a.kind === 'missing', level = whole ? 'h1' : 'h2';
  const which = a.kind === 'choose' ? choices(a) : '';
  /* A name that isn't quite the place it leads to, and the page for addresses. Both are said first, and then there is a way on. */
  const on = a.kind === 'place' && a.link ? `<p class="send-this"><a class="btn" href="${own(a.link)}">${a.place ? `${esc(its(a.place.name))} page` : 'Type your address'}</a></p>` : '';
  /* Several places have this name, and this is the one it took. The name in the question changes it. */
  /* On its own page the drawing stands beside it, so a line that only says the drawing's numbers again goes. */
  const drawn = whole ? a.draw?.rows.flatMap((r) => [r.says, r.name]) : undefined, inIt = (text: string) => !!drawn && (text.match(/\$?\d[\d,.]*\d|\d/g) ?? []).every((n) => drawn.includes(n));
  /* So does a list of places with their numbers. */
  const more = drawn && a.line ? sentences(a.line).filter((s) => !(s.includes('; ') && inIt(s))).join(' ') : a.line, said = !!more && more.length < 60 && inIt(more);
  const line = missing || said || a.rise ? '' : a.steps?.rest ?? more, where = a.choose?.length && a.place ? `This is ${a.place.name}, ${a.place.state}. ` : '';
  const [warning] = warns(a), does = a.kind === 'answer' ? `${warning && `<p class="ans-warn">${esc(warning)}</p>`}${how(a)}${a.link && own(a.link) !== '#' ? sendThis({ link: a.link, title: a.place?.name ?? 'civic.sh', text: curved(passed(a)) }) : ''}` : '';
  return `<div class="ans" data-kind="${a.kind}"${a.lang === 'es' ? ' lang="es"' : ''}>${a.instead ? `<p class="ans-instead">${esc(a.instead)}</p>` : ''}<${level} class="ans-q" tabindex="-1">${asked(a)}</${level}>${told(a)}
<div class="ans-side">${a.rise ? riseHtml(a.rise) : ''}${a.steps && !missing ? `<div class="rise-home"><ul>${a.steps.rows.map((r) => `<li><b>${esc(r.what)}:</b> ${esc(r.say)}</li>`).join('')}</ul></div>` : ''}${line || where ? `<p class="ans-line">${esc(where + plain(line ?? ''))}</p>` : ''}${a.report && !missing ? `<p class="ans-who">${esc(a.report.says)} <a href="${web(a.report.url)}">${esc(a.report.name)}</a></p>` : ''}${a.soft ? `<p class="ans-soft">Nobody counted this here. The Census Bureau worked it out from places like ${esc(a.place?.name ?? 'it')}.</p>` : ''}${does}${which}${on}</div>${art(a) && `<div class="ans-art">${art(a)}</div>`}${missing ? `${closest(a)}<div class="ans-else">${keeps(a)}</div>${add(a)}` : ''}</div>`;
}

/** The next questions: two and the way to the place, or three without a place, once on a page, at the end. After what we don't have, none, because the closest thing we
    do know is the way on. Without one, a single question. Those in `seen` come last, so nobody gets the same ones every time. */
export function nextHtml(a: Answer, seen = new Set<string>()): string {
  if (a.kind === 'urgent' || a.near) return '';
  const all = a.more.filter((m) => m.link !== a.link && m.question !== a.question), fresh = [...all.filter((m) => !seen.has(m.link)), ...all.filter((m) => seen.has(m.link))];
  /* One answer isn't the town. The way to its own page stands last, in the room of one question. An answer without a next one
     gets no band of its own for it. */
  const home = fresh.length && a.place && a.place.id !== 'us' && own(a.place.link) !== '#' ? `<p class="ans-all"><a href="${own(a.place.link)}">Everything about ${esc(a.place.name)}</a></p>` : '';
  const next = fresh.slice(0, (a.kind === 'missing' ? 1 : 3) - (home ? 1 : 0));
  return fresh.length ? `<nav class="ans-next night" aria-label="Ask next">${next.length ? `<p class="ans-h">Ask next</p><ul>${next.map((m) => `<li><a href="${own(m.link)}" data-ask>${esc(m.question)}</a></li>`).join('')}</ul>` : ''}${home}</nav>` : '';
}

/** The place among places like it, the years, or the parts, as bars that start at zero. */
export function drawHtml(a: Answer): string {
  if (a.council) return councilHtml(a.council);
  const d = a.draw;
  if (!d || d.rows.length < 2) return '';
  const most = Math.max(...d.rows.map((r) => r.value)), share = (r: Row) => `${((Math.max(0, r.value) / most) * 100).toFixed(1)}%`;
  /* Seven columns have no room for "$454 million" each, so the word stands over them once. */
  const unit = d.as === 'years' && d.rows.length > 4 ? ['million', 'billion', 'thousand'].find((u) => d.rows.every((r) => r.says.endsWith(` ${u}`))) : undefined;
  const head = `<p class="ans-what">${esc(d.what)}${unit ? `, in ${unit}s` : ''}</p>`;
  /* A narrow drawing has room for the words of seven columns, so from eight on every second one stands there without them. */
  if (d.as === 'years') return `${head}<ol class="ans-years" style="--n:${d.rows.length}">${d.rows.map((r, i, { length }) => `<li${i === length - 1 ? ' class="here"' : length > 7 && (length - 1 - i) % 2 ? ' class="between"' : ''}><b>${esc(unit ? r.says.slice(0, -unit.length - 1) : r.says)}</b><i style="height:${share(r)}"></i><span>${esc(r.name)}</span></li>`).join('')}</ol>`;
  return `${head}<ul class="ans-bars">${d.rows.map((r, i) => `<li class="${r.here || (d.as === 'parts' && !i) ? 'here' : r.middle ? 'middle' : ''}"><span>${esc(r.name)}</span><i style="width:${share(r)}"></i><b>${esc(r.says)}</b></li>`).join('')}</ul>`;
}

/** The parts of /_answer, one for each data-place in it. `ground` is the class of the body. An empty part goes away. */
export type AnswerSlots = Record<'title' | 'description' | 'ground' | 'trail' | 'answer' | 'draw' | 'nexts', string>;
export function answerSlots(a: Answer): AnswerSlots {
  const p = a.place;
  return {
    title: [a.question, a.word].filter(Boolean).join(' '),
    description: [a.kind === 'missing' ? `${dark(a.missing)} ${a.missing?.ask ? `${HELP}.` : plain(more(a.say))}`.trim() : plain(a.say), a.line && plain(a.line)].filter(Boolean).join(' '),
    ground: a.kind === 'answer' ? 'lamplit' : 'night',
    trail: p ? `<ol><li>${COUNTRY}</li>${p.id.includes('/') ? `<li><a href="/${esc(p.id.split('/')[0])}">${esc(p.state)}</a></li>` : ''}<li class="here"><a href="${own(p.link)}">${esc(p.name)}</a></li></ol>` : '<ol><li class="here"><a href="/us/answers">United States</a></li></ol>',
    answer: answerHtml(a, { whole: true }),
    draw: drawHtml(a),
    nexts: nextHtml(a) + (a.kind === 'answer' || a.help || a.first || a.stood || calmFirst(a, true) ? '' : calmHtml(a.es ?? a.lang === 'es', true)),
  };
}
