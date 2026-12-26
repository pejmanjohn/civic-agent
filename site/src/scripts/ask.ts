/* The box that takes a question or a place, on the home page and in every header. A question is sent in the body of a
   request and never put in an address, so it can't end up in a history or a log. /find gets its words the same way: when
   somebody changes the place of an answer, or when /answer doesn't answer and the words can't be a question. A street address is a home.
   Nothing is sent while somebody types one, and Enter only shows what would be sent. */
import type { Answer } from '../country/answer.ts';
import { onLeaving } from './leaving.ts';
import { looksUp } from '../country/look.ts';
import { PROMISE } from '../country/over.ts';
import { exactly, holds, KNOWS } from '../country/holds.ts';
import { helpNow, inSpanish, plainly } from '../country/help.ts';
import { besideStreet, hasStreet, isName, withoutStreet } from '../country/typed.ts';
import { combo } from './combo.ts';
import type { Item } from './find.ts';
import './over.ts';
import { hint as beside, lives, locate, none, places, words } from './places.ts';
import { begin, newName, onTurn, still } from './screen.ts';

const kept = new Map<string, Promise<Answer>>();
/** The answer at an address, such as /oh/toledo/ask/crime. Asked for once. */
export const answerAt = (link: string): Promise<Answer> => kept.get(link) ?? kept.set(link, fetch(`${link}.json`).then((r) => { if (!r.ok) throw new Error(String(r.status)); return r.json() as Promise<Answer>; }).catch((error) => { kept.delete(link); throw error; })).get(link)!;
/** What goes along with a question: the place somebody picked after we asked which one, what they typed then, and the address
    of the last answer, so that "is that a lot?" has something to be about. */
export interface Along { /** The place of the last answer, when the box had only guessed it. */ maybe?: string; pick?: string; said?: string; last?: string; /** What the help on the screen is for. It stays until somebody asks something else. */ helped?: Answer }
/** Somebody plainly needs help. The page knows the numbers itself, so nothing is sent, and it works without a connection. */
const needs = (typed: string): Answer | undefined => { const need = plainly(typed); return need && helpNow(need, inSpanish(typed)); };
/** The one way a question leaves the page. An address is stopped here too, whatever the box did before. */
export async function ask(typed: string, place?: string, typing = false, { maybe, pick, said, last, helped }: Along = {}, /** What they typed before a street was taken out. */ whole = typed): Promise<Answer> {
  const near = needs(said ? `${whole}. ${said}` : whole);
  if (near) return near;
  const safe = withoutStreet(typed), also = said ? withoutStreet(said) : undefined;
  if ('address' in safe || (also && 'address' in also)) throw new Error('address');
  const q = safe.words, along = { ...(maybe && { maybe }), ...(pick && { pick }), ...(also && 'words' in also && { said: also.words.slice(0, 80) }), ...(last && { last }), ...(helped?.help && { helped: helped.help.need, ...(helped.lang && { spoke: helped.lang }) }) };
  const reply = await fetch('/answer', { signal: AbortSignal.timeout?.(20_000), method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ q: q.slice(0, 300), ...(place && { place }), ...(lives() && { state: lives() }), ...(typing && { typing: true }), ...((whole.length > 300 || whole !== typed) && { all: besideStreet(whole).slice(0, 1500) }), ...along }) });
  if (!reply.ok) throw new Error(String(reply.status));
  const answer = (await reply.json()) as Answer;
  /* The line with numbers to call belongs to the words, and not to the page of the answer. */
  if (answer.link?.includes('/ask/') && !typing && !answer.instead) kept.set(answer.link, Promise.resolve({ ...answer, first: undefined, below: undefined }));
  return answer;
}

/** What the next question goes on with: the place of the last answer, and its address. */
export function thread(about?: { id: string; name?: string }, last?: string) {
  /** The box had guessed the place from several of one name, and nobody has said since that it is right. */
  let guess = false;
  return {
    place: () => (guess ? undefined : about), maybe: () => (guess ? about?.id : undefined), last: () => last,
    get guess() { return guess; }, set guess(is) { guess = is; },
    /** `offered` when it came by a tap on one of our questions. About a town that the box had guessed, that doesn't say that it is the right one.
        `link` is what was asked. The students of Richmond are in a district with another name, and the next question is about Richmond. */
    heard(a: Answer, offered = false, link = '') {
      const town = a.place?.id.includes('/schools/') ? /^\/([a-z]{2}\/(?!schools\/)[a-z0-9-]+)\/ask\//.exec(link)?.[1] : undefined, place = town ? { id: town, name: words(town.slice(3)) } : a.place;
      guess = place ? !!a.guess || (offered && guess && about?.id === place.id) : guess;
      about = place ?? about;
      last = [a.link, a.near?.link].find((l) => l?.includes('/ask/')) ?? (a.place && !last?.startsWith(`${a.place.link}/ask/`) ? undefined : last);
    },
    /** They said which one, by a tap or in the list. Whatever we had guessed is over, also when the reply has no place in it. */
    meant(id?: string) { if (about?.id !== id) about = id ? { id } : undefined; guess = false; last = undefined; },
    /** "Which place do you mean?" What was asked before is about another town. If they ask something else now, it is about one of these. */
    among({ choose = [] }: Answer) {
      const name = choose[0]?.name.split(', ')[0];
      guess = !!name && choose.every((c) => c.name.startsWith(name));
      about = guess ? { id: choose[0].id, name } : undefined;
      last = undefined;
    },
  };
}

const question = (q: { question: string; link: string }, head?: string): Item => ({ label: q.question, href: q.link, sub: '', head });
const spot = (p: { id: string; name: string; link: string }, sub = '', head?: string): Item => ({ label: p.id.includes('/') && !/, /.test(p.name) ? `${p.name}, ${p.id.slice(0, 2).toUpperCase()}` : p.name, href: p.link, sub, head });
/** Nothing came back. The numbers to call stand over it, because nobody has read what they wrote. */
export const failed = ({ message }: Error, es = false): Answer => ({ kind: 'choose', ...(es && { es: true as const }), ...(message === '429' ? { question: 'That was a lot of questions.', say: 'Try again in a minute.' } : /^50\d$/.test(message) ? { question: 'That didn’t work just now.', say: 'Try again.' } : { question: 'That didn’t load.', say: 'Check your connection, and ask again.' }), more: [] });
/** The last line when we don't have it. A tap on it does what Enter does. */
const ELSE: Item = { label: 'We don’t have exactly that. See where to look', sub: '', enter: true };
/** The line for what was typed, then questions about the place, then other places. */
export function lines(reply: Answer): Item[] {
  const p = reply.place, first = <T>(all: T[] | undefined, most: number, head: string, make: (x: T, head?: string) => Item) => (all ?? []).slice(0, most).map((x, i) => make(x, i ? undefined : head));
  if ((reply.kind === 'answer' || reply.kind === 'missing') && reply.link) return [question({ question: reply.question, link: reply.link }), ...first(reply.more, 2, p ? `Also about ${p.name}` : 'Also', question), ...first(reply.choose, 2, 'The same question in', (c, head) => ({ label: c.name, href: c.link, sub: '', head, place: c.id }))];
  if (reply.kind === 'place' && p) return [spot(p, 'Its page', reply.instead), ...first(reply.more, 3, `Ask about ${p.name}`, question), ...first(reply.choose, 3, 'Other places', (c, head) => spot(c, c.say ?? '', head))];
  /* "Which school district am I in?" needs an address. Picking the line says so, and then there is the page for it. */
  if (reply.kind === 'place' && reply.link === '/address') return [{ label: reply.question, sub: '', enter: true }];
  if (reply.kind === 'unsure' && reply.offers?.length) return first(reply.offers, 4, reply.question.replace(/:$/, ''), question);
  if (reply.help) return reply.help.ways.map((w, i) => ({ label: w.says, href: w.href, sub: '', ...(!i && { head: reply.question }) }));
  return reply.kind !== 'urgent' && reply.choose?.length ? reply.choose.map((c, i) => ({ ...spot(c, c.say ?? '', i ? undefined : reply.question), place: c.id })) : [reply.kind === 'missing' ? ELSE : { label: reply.say.replaceAll('**', ''), sub: '' }];
}

const isZip = (typed: string) => /^\s*\d+(?:-\d*)?\s*$/.test(typed);

interface Box { /** Somebody pressed Enter, whatever they typed: the numbers to call. */ asked(typed: string): void; /** The answer on the screen, when it is a number to call. */ helped?: () => Answer | undefined; /** The address of the last answer on this page. */ last?: () => string | undefined; /** The place they chose, before anything comes back. */ meant?: (id?: string) => void; /** The place this page is about, or on the home page the place of the last answer, so that "and the schools?" is enough. */ place?: () => { id: string; name?: string } | undefined; /** The place of the last answer, when the box had guessed it from several of one name. */ maybe?: () => string | undefined; /** Somebody chose a question, and the next name is its place. */ which?: (subject: string, n: string) => void; /** Their own question needs a place. It says so in our words, with the places it could be, if there are some. `n` finds it again. */ where?: (reply: Answer, n: string) => void; /** Somebody asked, and the answer is on its way. */ busy?: (on: boolean) => void; more?: () => Promise<Item[]>; open(link: string): void; show(reply: Answer): void; go(hit: Item): void }
export function askbox(input: HTMLInputElement, { asked, place, maybe, last, meant, helped, more, open, show, go, which, where, busy = () => {} }: Box) {
  const hint = input.closest('.combo')!.querySelector<HTMLElement>('.hint span'), other = hint?.nextElementSibling;
  let was = '', said = '', /** Their own words wait for a place, and not one of our questions. */ theirs = false, /** Nothing answers questions here, so the box only finds places. */ silent = false;
  /** What to do with the next place somebody names: one of our questions, or their own words again. Those stay in this page's memory
      and nowhere else, so that Back leads to "Which place do you mean?" and a tap there still works. They are never printed, put in an
      address or stored, and whoever leaves the page takes them along. */
  type Next = { then: (at: string, said?: string) => void; words: string; /** The state it has to be in, when they said so. */ within: string; theirs: boolean };
  let next: Next['then'] | undefined, within = '';
  const waits = new Map<string, Next>();
  const held = (w: Next) => { const n = newName(); waits.set(n, w); return n; };
  let rest: (() => void) | undefined;
  /** Somebody types on while an answer is on its way. */
  let on = false;
  input.addEventListener('input', () => { on = true; });
  /** What comes back never takes away what they are typing by then. */
  const tell = (reply: Answer, how: (reply: Answer) => void = show) => { const more = on ? input.value : ''; how(reply); if (more) { input.value = more; input.focus(); } };
  onTurn(() => busy(false));
  /** The same words once more. They stay here, in this variable, and "Try again" is on the screen as long as it is about them. */
  let repeat: (() => void) | undefined;
  onTurn(() => { repeat = undefined; document.querySelectorAll('.once-more').forEach((x) => x.remove()); });
  const onceMore = (says: string, then: () => void) => { repeat = then; document.querySelector(says ? '#sheet > .ans-calm, .help-now > .ans-calm' : '#sheet > .ans, .help-now')?.insertAdjacentHTML(says ? 'afterend' : 'beforeend', `<p class="once-more">${says}<button type="button" data-again>Try again</button></p>`); };
  const say = (words: string) => { for (const h of [hint, other]) if (h) h.textContent = words; };
  const forget = () => { if (next) say(was); next = undefined; within = ''; };
  const resume = (n: string) => { const w = waits.get(n); if (!w) return; if (!next) was = hint?.textContent ?? ''; next = w.then; within = w.within; theirs = w.theirs; say(w.words); };
  /** The number is how the way back finds it again. */
  const wait = (then: Next['then'], words: string, state = '') => { const n = held({ then, words, within: state, theirs }); resume(n); input.focus(); return n; };
  const give = (at: string, said?: string) => { const then = next; forget(); then?.(at, said); };
  const blank = (id: string, words: string) => { begin(); theirs = false; const n = wait((at) => open(`/${at}/ask/${id}`), words); which?.(id, n); };
  const isPlace = (typed: string) => isName(typed) || isZip(typed);
  const towns = async (typed: string): Promise<Item[]> => (await places(typed, within)).filter((p) => !p.href!.includes('#')).map((p) => ({ ...p, place: p.href!.slice(1) }));
  /** Sends a question, and again with its place when that is what is missing. */
  function send(words: string, at = place?.()?.id, along: Along = { last: last?.(), helped: helped?.(), maybe: maybe?.() }, whole = words) {
    const now = begin(), more = () => send(words, at, along, whole);
    busy(true);
    /* The numbers to call are there already. Whoever waits hears that it takes long, and can ask again. */
    setTimeout(() => { if (now() && waiting) onceMore('This takes longer than it should. ', more); }, 4000);
    let waiting = true;
    const take = (reply: Answer) => {
      /* Somebody may be in danger. What else we have for their words waits for a tap on "Ask something else", here and nowhere else. */
      rest = reply.rest && (() => take(reply.rest!));
      if (reply.kind === 'choose') {
        const some = !!reply.choose?.length, typing = some ? 'Type the town and its state' : 'Type your town or ZIP code';
        theirs = true;
        /* "Is that a lot?" stays about the last answer, at the town they tap now. */
        const mine = reply.anew && along.said ? along.said : words, then = (id: string) => (along.maybe && along.last ? { last: along.last.replace(/^\/.+?(?=\/ask\/)/, `/${id}`) } : {});
        const n = wait((id, said) => { if (id) meant?.(id); send(mine, id || undefined, id ? { pick: id, ...then(id), said } : { said }); }, where || some ? typing : 'Where? Type your town', /^[a-z]{2}$/.test(reply.place?.id ?? '') ? reply.place!.id : '');
        tell(reply, where && ((a) => where(a, n)));
      /* "Bethesda has no city government. Montgomery County runs it." Whoever typed Bethesda reads that first. */
      } else if (reply.kind === 'place' && reply.place && !reply.instead && isName(words)) go({ label: reply.place.name, sub: '', href: reply.place.link });
      else tell(reply);
    };
    ask(words, at, false, along, whole).then((reply) => { if (!now()) return; waiting = false; busy(false); repeat = undefined; take(reply); }, (error: Error) => {
      if (!now()) return;
      waiting = false;
      busy(false);
      /* They named a town, and nobody could say which it is. The one before isn't meant any more. */
      if (isPlace(words) && !along.pick) meant?.();
      const help = helped?.();
      tell(help ?? failed(error, inSpanish(whole)));
      if (!help) onceMore('', more);
    });
  }
  /** Shows the address in what they typed, and nothing of it leaves the page. What stands around it is listened to, without a street and
      without a number, and nobody waits for that. */
  function look(typed: string, screen: Answer) {
    begin();
    forget();
    show(screen);
    const words = besideStreet(typed), now = still();
    if (/\p{L}{2}/u.test(words)) ask(words, undefined, false, {}, typed).then((reply) => { if (now() && (reply.help || reply.first)) tell(reply.help ? reply : { ...screen, first: reply.first }); }, () => {});
  }
  const own = (typed: string) => { const at = place?.(); return holds(typed, at?.name, at?.id); };
  input.addEventListener('focus', () => { locate(); }, { once: true });
  const list = combo(input, {
    asked,
    items: more ?? [],
    none: (typed) => (next || isName(typed) || /^\s*\d/.test(typed) ? none(typed) : KNOWS),
    now: (typed) => (next || silent || hasStreet(typed) || isZip(typed) ? [] : own(typed)),
    hint: (typed) => (hasStreet(typed) ? PROMISE : beside(typed)),
    ask: async (typed) => {
      const now = still();
      if (hasStreet(typed)) return [{ label: 'address' in withoutStreet(typed) ? 'Press Enter to see who decides at this address.' : 'Press Enter. We leave the street out of it.', sub: '', enter: true }];
      if (next && isPlace(typed)) { const found = await towns(typed); if (found.length) return found; }
      said = typed;
      if (isZip(typed)) return places(typed);
      let nobody = false;
      const reply = await ask(typed, place?.()?.id, true).catch((error: Error) => { nobody = /^40[45]$/.test(error.message); return undefined; }), mine = reply ? own(typed) : [];
      if (!now()) return [];
      silent = !reply && nobody;
      const theirs = reply ? lines(reply) : isName(typed) ? await places(typed) : [];
      /* The server knows the place and the subject, so its line is exactly what was asked. With only one of the two, what we
         hold comes first, and then the places. "tax" and "cri" are no towns. */
      if (reply?.place && (reply.kind === 'answer' || reply.kind === 'missing')) return reply.kind === 'missing' ? [...mine.filter((m) => m.href), ELSE] : theirs;
      return mine.length ? [...mine, ...theirs.filter((t) => t.href && isName(typed)).slice(0, 2)] : theirs.some((t) => t.href) ? theirs : [{ label: KNOWS, sub: '' }];
    },
    /* The server decides whether the words are a place or a question, and says so when its answer is only close. Only a name
       leads to a place's page. Whoever asked something reads the reply where they asked it. */
    enter: (typed) => {
      on = false;
      const near = needs(typed), home = looksUp(typed), safe = withoutStreet(typed);
      if (near) { begin(); forget(); show(near); return true; }
      if (home) { look(typed, home); return true; }
      const whole = typed;
      if ('words' in safe) typed = safe.words;
      if (next && isPlace(typed)) {
        /* The first line of the list, also when it isn't there yet. Words that are no place are a new question. */
        const now = begin();
        busy(true);
        towns(typed).catch(() => []).then(([first]) => { if (!now()) return; busy(false); /* "The one in Gloucester County" is no name of a place, and the server knows which ones it offered. */
          if (first) give(first.place!, typed); else if (theirs) give('', typed); else { forget(); send(typed); } });
        return true;
      }
      forget();
      if (silent || isZip(typed)) return false;
      const at = place?.(), known = exactly(typed, at?.id, at?.name);
      if (known) open(known); else send(typed, undefined, undefined, whole);
      return true;
    },
    pick: (hit) => {
      if (hit.subject) { blank(hit.subject, which ? 'Type your town or ZIP code' : `${hit.about}: in which town?`); return; }
      /* A line of the page's own list has only the address of a place, and it is the town we asked for as well. */
      const town = hit.place ?? /^\/((?:[a-z]{2}|tribes)(?:\/(?!ask\b)[a-z0-9-]+){0,2})$/.exec(hit.href ?? '')?.[1];
      if (town && next) { give(town); return; }
      forget();
      /* The page of a place would lose the question. */
      if (hit.place && !hit.href!.includes('/ask/')) send(said, hit.place); else if (hit.href!.includes('/ask/')) open(hit.href!); else go(hit);
    },
  });
  input.dataset.asks = '';
  onLeaving(() => { said = ''; rest = undefined; waits.clear(); forget(); list.clear(); });
  /* In a header, whoever leaves the box has given up on it. On the home page the whole screen asks which town, and a phone's
     keyboard can be closed without giving up. */
  if (!which) input.addEventListener('blur', () => setTimeout(() => { if (!document.querySelector('.help-now [data-at]')) forget(); }, 200));
  /* The place in an answer's question can be changed right there. The next name that is picked gets the same question. */
  document.addEventListener('click', (e) => {
    if ((e.target as Element).closest('[data-again]')) { repeat?.(); return; }
    if ((e.target as Element).closest('[data-rest]')) { const then = rest; rest = undefined; begin(); if (then) then(); else input.focus(); return; }
    /* The address on the screen, back in the box. The screen stays, with its numbers to call. */
    const again = (e.target as Element).closest('[data-retype]')?.closest('.ans-look')?.querySelector('.look-at');
    if (again) { input.value = again.textContent!; input.focus(); input.setSelectionRange(input.value.length, input.value.length); return; }
    const change = (e.target as Element).closest<HTMLElement>('[data-change], [data-blank], [data-at]');
    if (!change || (change.dataset.at && !next)) return;
    e.preventDefault();
    if (change.dataset.at) { give(change.dataset.at); return; }
    if (change.dataset.blank) blank(change.dataset.blank, 'Type your town or ZIP code'); else blank(change.dataset.change!.split('/ask/')[1], 'Same question, where?');
    input.closest('.combo')!.scrollIntoView({ block: 'nearest' });
  });
  return {
    forget,
    /** Back at "Which place do you mean?". When its words are gone, because somebody had left the page, the next town gets our own question. */
    resume: (n: string, ask?: string) => { if (waits.has(n)) resume(n); else if (ask) { theirs = false; resume(held({ then: (at) => open(`/${at}/ask/${ask}`), words: 'Type your town or ZIP code', within: '', theirs })); } },
  };
}
/* Whoever takes the line for a missing record sees what it would light. */
document.addEventListener('click', (e) => { (e.target as Element).closest('.ans-add [data-copy], .ans-add [data-send]')?.closest('.ans-add')?.classList.add('taken'); });
