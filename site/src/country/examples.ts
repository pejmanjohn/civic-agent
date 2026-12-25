/* Three real things people can already look up, the same three on every page that has nothing yet. They are worked
   out once per build and travel in the small file each state has, so the Worker only puts the name in. */
import { chartHtml, describe, type Chart } from '../charts/index.ts';
import { answer } from '../data.ts';
import { rows } from './db.ts';
import { newsOf } from './news.ts';
import { called, esc, marked } from './words.ts';

interface Example { place: string; question: string; answer: string; href: string; picture: string }
const small = (c: Chart) => `<figure class="fig small"><figcaption>${esc(c.title)}</figcaption><div class="plot" data-chart="${c.kind}" role="group" aria-label="${esc(describe(c))}">${chartHtml({ ...c, compact: true })}</div></figure>`;
type Row = { id: string; name: string; say?: string; bars?: { label: string; value: number }[] };
const row = (slug: string, id: string) => { const block = Object.values(answer(slug).places ?? {})[0]; return (block?.rows as unknown as Row[] | undefined)?.find((r) => r.id === id); };

function own(place: string): Example[] {
  const [n] = newsOf(place, true);
  return n?.picture ? [{ place, question: n.question, answer: n.answer, href: n.href, picture: n.picture }] : [];
}
/** What a Washington city spends, held against inflation. */
function grew(id: string): Example[] {
  const slug = 'what-cities-and-counties-spend-more-on', r = row(slug, id), [, more, since] = /\$([\d,]+) more than in (\d{4}) after inflation/.exec(r?.say ?? '') ?? [];
  const most = (r?.bars ?? []).filter((b) => b.value > 0).slice(0, 4);
  if (!r || !more || most.length < 3) return [];
  return [{ place: `wa/${id}`, question: `Did spending in ${r.name} grow faster than inflation?`, answer: `Yes. **$${more}** more for each resident than in ${since}.`, href: `/wa/answers/${slug}`,
    picture: small({ kind: 'bars', unit: 'usd_per_person', plus: true, noun: 'Service', title: 'What grew most for each resident, after inflation', series: [{ name: 'Change', points: most.map((b, i) => ({ label: b.label, value: b.value, highlight: i === 0 })) }] }) }];
}
/** For a copy of the site that has only Washington. */
function bars(slug: string, id: string, question: string, title: string): Example[] {
  const r = row(slug, id), first = /^(?:Yes\.|No\.|[^.]*?(?:\$[\d,.]+[^.]*)?)[^.]*\./.exec(r?.say ?? '')?.[0], most = (r?.bars ?? []).slice(0, 5);
  return !r || !first || most.length < 2 ? [] : [{ place: `wa/${id}`, question, answer: first, href: `/wa/answers/${slug}`, picture: small({ kind: 'bars', unit: 'usd', noun: 'Place', title, series: [{ name: title, points: most.map((b) => ({ label: b.label, value: b.value, highlight: b.label === r.name })) }] }) }];
}

let made: string | undefined;
export function examples(): string {
  if (made !== undefined) return made;
  const three = [...own('id/boise'), ...own('ma/amherst-town'), ...grew('spokane'), ...bars('city-spending-per-resident', 'tacoma', 'What does Tacoma spend, not counting utilities?', 'For each resident, beside the cities most like it'), ...grew('vancouver')].slice(0, 3);
  const where = (id: string) => { const [p] = rows<{ name: string; state: string }>('SELECT p.name, s.name AS state FROM places p JOIN places s ON s.id = p.state WHERE p.id = ?', id); return `${called(p.name)}, ${p.state}`; };
  return (made = three.length < 3 ? '' : `<h2 class="qa l"><span class="q">What could you know about {place}?</span> <span class="a">What people already know about these three.</span></h2>
<div class="three-up known3">${three.map((e) => `<section><p class="who"><a href="/${e.place}">${esc(where(e.place))}</a></p><p class="qa s"><span class="q">${esc(e.question)}</span> <span class="a">${marked(e.answer)}</span></p>${e.picture}<p class="note"><a href="${esc(e.href)}">See where this comes from</a></p></section>`).join('')}</div>`);
}
