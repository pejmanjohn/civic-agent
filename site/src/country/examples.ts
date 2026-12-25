/* One real thing people can already look up, for every page that has nothing of its own yet. It is worked out once
   per build and travels in the small file each state has. */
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
let made: { small: string; large: string } | undefined;
export function examples(): { small: string; large: string } {
  const where = (id: string) => { const [p] = rows<{ name: string; state: string }>('SELECT p.name, s.name AS state FROM places p JOIN places s ON s.id = p.state WHERE p.id = ?', id); return `${called(p.name)}, ${p.state}`; };
  const show = (e?: Example) => (!e ? '' : `<div><h3>What would that look like?</h3><p>This is what the page of <a href="/${e.place}">${esc(where(e.place))}</a> can say, from its own records:</p><p class="qa m"><span class="q">${esc(e.question)}</span> <span class="a">${marked(e.answer)}</span></p><p class="note"><a href="${esc(e.href)}">See where this comes from</a></p></div>${e.picture}`), large = [...own('id/boise'), ...own('or/portland'), ...grew('spokane')];
  return (made ??= { small: show([...own('tx/marfa'), ...large][0]), large: show(large[0]) });
}
