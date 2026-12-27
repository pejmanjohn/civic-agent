/* A number to call or to write to that has stood on this page stays on it, whatever somebody types next: another danger, "ok thanks", a ZIP code, an
   address, or a question about their water bill. It is gone when the page opens afresh, goes back or is left (leaving.ts), because whoever takes the
   phone next can be the one that somebody is afraid of. */
import type { Answer } from '../country/answer.ts';
import { CALM, once, stoodHtml, together, type Group, type Need } from '../country/help.ts';

let needs: Need[] = [], /** Every way to call or write that stood here, with its words. */ had: Group[] = [], /** Whether they wrote in Spanish. */ spanish = false;
/** Whether a number to call has stood here. */
export const stood = () => had.length > 0;
export const forgetHelp = () => { needs = []; had = []; spanish = false; };
const ways = () => had.flatMap((g) => g.ways);
/** A number to call never stays in the way back. Whoever takes the phone next, and it can be the one somebody is afraid of, must
    not find it there. */
export const stays = (a: Answer) => (a.kind === 'unsure' || a.kind === 'answer') && !a.help && !a.first && !a.below && !a.stood;
/** The line with everything that stood here, for the moment before a reply. */
export const lineStood = () => (stood() ? stoodHtml(ways(), spanish) : '');
/** A screen on its way to the page, with everything that stood there before. */
export function withStood<A extends Answer>(reply: A): A {
  if (!reply.help) {
    if (!stood()) return reply;
    /* The short line has 911, 988 and 211 in it, whatever stood before. From then on they stood there, too. */
    had = once([...had, ...CALM[spanish ? 'es' : 'en'].map(({ says, way }) => ({ says, ways: [way] }))]);
    return { ...reply, stood: ways(), ...(spanish && { es: true as const }) };
  }
  spanish = reply.lang === 'es';
  const before = needs.filter((n) => n !== reply.help!.need), a = together(reply, before, spanish, had);
  needs = [...before, reply.help.need];
  had = once([...had, { says: a.question, ways: a.help!.ways }, ...a.help!.also]);
  return a;
}
/** The place that the words are, when they are nothing but its whole name: "toledo ohio", "toledo, oh", "new york city". One word is never enough. "Help" is the
    beginning of Helper, Utah, Lost and Paradise are places, and somebody who types that in such a moment means something else. */
export function onlyPlace(typed: string, { kind, place: at }: Answer): { name: string; link: string } | undefined {
  const words = (text: string) => text.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f'’.]/g, '').replace(/[^a-z0-9]+/g, ' ').trim(), said = words(typed);
  if (kind !== 'place' || !at || !said.includes(' ')) return;
  const name = words(at.name), whole = [/^the /.test(name) ? '' : name, `${name} ${words(at.state)}`, `${name} ${at.id.slice(0, 2)}`, ...(at.id === 'dc' ? ['washington dc'] : [])];
  return whole.includes(said) ? { name: at.name === at.state ? at.name : `${at.name}, ${at.state}`, link: at.link } : undefined;
}
/** Somebody names a place while a number to call is the whole screen. It stays as it is, and below it stands a link to the page of that place. */
export const withSpots = <A extends Answer>(on: A, spots: { name: string; link: string }[]): A => (on.help ? { ...on, help: { ...on.help, spots } } : on);
