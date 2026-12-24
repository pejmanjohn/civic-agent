/* Picking places on /wa/compare. The address holds every choice. Each place is one small file. */
import { chartHtml, chartTable, describe, tableHtml } from '../charts/index.ts';
import { addressOf, bestYear, compare, type CompareKind, type ComparePlace } from '../lib/compareTable.ts';
import { combo } from './combo.ts';
import { say as fill } from './dom.ts';

const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;
const { all, first, total } = JSON.parse($('compare-data').textContent!) as { all: Record<CompareKind, [string, string, string][]>; first: ComparePlace[]; total: string };
const START: Record<CompareKind, string[]> = { city: first.map((p) => p.slug), county: ['king-county', 'pierce-county'], school: ['seattle', 'spokane'] };
const ORDER = ['First', 'Second', 'Third', 'Fourth'], MOST = 4;

const files = new Map<string, Promise<ComparePlace>>(first.map((p) => [`city/${p.slug}`, Promise.resolve(p)]));
const get = (kind: CompareKind, slug: string) => {
  const key = `${kind}/${slug}`;
  if (!files.has(key)) files.set(key, fetch(`/wa/${kind === 'school' ? 'schools/' : ''}${slug}.json`).then((r) => { if (!r.ok) throw new Error(String(r.status)); return r.json() as Promise<ComparePlace>; }).catch((e) => { files.delete(key); throw e; }));
  return files.get(key)!;
};

/* ---------- the choice ---------- */
interface State { kind: CompareKind; slugs: string[]; year?: string; utilities: boolean; show: string }
function fromAddress(): State {
  const q = new URLSearchParams(location.search), kind = (['city', 'county', 'school'] as const).find((k) => k === q.get('kind')) ?? 'city', known = new Set(all[kind].map((c) => c[1]));
  const slugs = [...new Set((q.get('with') ?? '').split(','))].filter((s) => known.has(s)).slice(0, MOST);
  /* One place on its own gets a partner, so the page always has something to compare. */
  for (const s of START[kind]) if (slugs.length < 2 && !slugs.includes(s)) slugs.push(s);
  return { kind, slugs, year: q.get('year') ?? undefined, utilities: q.get('utilities') === 'in' && kind !== 'school', show: q.get('show') ?? total };
}
let state = fromAddress(), turn = 0;

/* ---------- drawing ---------- */
async function draw(keep = true) {
  const mine = ++turn, { kind, slugs } = state;
  let places: ComparePlace[];
  try { places = await Promise.all(slugs.map((s) => get(kind, s))); }
  catch { if (mine === turn) { fill($('answer'), [{ text: 'Those figures did not load. Check your connection and try again.' }]); $('said').textContent = $('answer').textContent; } return; }
  if (mine !== turn) return;
  const years = [...new Set(places.flatMap((p) => p.years.map((y) => y.year)))].sort(), year = state.year && years.includes(state.year) ? state.year : bestYear(places) ?? years.at(-1)!;
  if (state.year !== year) state.year = undefined;
  const services = compare({ kind, places, year, utilities: state.utilities, show: total }).services;
  if (state.show !== total && !services.includes(state.show)) state.show = total;
  const result = compare({ kind, places, year, utilities: state.utilities, show: state.show });

  fill($('answer'), result.answer);
  $('said').textContent = result.answer.map((p) => p.text).join('');
  $('notes').replaceChildren(...result.notes.map((n) => Object.assign(document.createElement('li'), { textContent: n })));
  $('services').hidden = result.refused;
  $('instead').hidden = !result.instead;
  if (result.instead) { $('instead').textContent = `Show ${result.instead}`; $('instead').dataset.year = result.instead; }
  if (!result.refused) {
    fill($('widest'), result.widest ?? [{ text: 'No single service stands out.' }]);
    $('table').innerHTML = result.table!;
  }
  $('time').hidden = !result.chart;
  if (result.chart) {
    $('chart-title').textContent = result.chart.title;
    $('plot').innerHTML = chartHtml(result.chart);
    $('plot').setAttribute('aria-label', describe(result.chart));
    $('chart-table').innerHTML = tableHtml(chartTable(result.chart));
  }
  const option = (value: string, now: string) => new Option(value, value, value === now, value === now);
  $<HTMLSelectElement>('year').replaceChildren(...[...years].reverse().map((y) => option(y, year)));
  $<HTMLSelectElement>('show').replaceChildren(...[total, ...services].map((s) => option(s, state.show)));
  $('utilities').hidden = kind === 'school';
  document.querySelector<HTMLInputElement>(`#utilities input[value="${state.utilities ? 'in' : 'out'}"]`)!.checked = true;
  document.querySelector<HTMLInputElement>(`#tools input[value="${kind}"]`)!.checked = true;
  const address = addressOf({ ...state, slugs });
  $('copy').dataset.copy = location.origin + address;
  if (keep) history.replaceState(null, '', address);
}

/* ---------- the blanks in the question ---------- */
const spoken: Element[] = [];
const label = (slug: string) => all[state.kind].find((n) => n[1] === slug)![0];
function drops() {
  $('drops').replaceChildren(...(state.slugs.length > 2 ? state.slugs : []).map((slug, i) => {
    const drop = Object.assign(document.createElement('button'), { type: 'button', className: 'plain', textContent: `Remove ${label(slug).replace(/ School District$/, '')}` });
    drop.addEventListener('click', () => { state.slugs.splice(i, 1); blanks(); draw(); ($('add') as HTMLButtonElement).focus(); });
    return drop;
  }));
}
function blanks(focus?: number) {
  const names = all[state.kind], items = names.map(([name, , county]) => ({ label: name, sub: state.kind === 'county' ? '' : county.includes(',') ? county : `${county} County` }));
  const what = { city: 'city or town', county: 'county', school: 'school district' }[state.kind];
  /* Each box adds a line for screen readers to the page. Take away the ones from the last set. */
  spoken.splice(0).forEach((s) => s.remove());
  const before = new Set(document.querySelectorAll('body > .sr'));
  $('blanks').replaceChildren(...state.slugs.flatMap((slug, i) => {
    const box = Object.assign(document.createElement('span'), { className: 'combo blank' }), ghost = Object.assign(document.createElement('span'), { className: 'ghost', textContent: label(slug) });
    ghost.setAttribute('aria-hidden', 'true');
    const input = Object.assign(document.createElement('input'), { id: `pick-${i}`, type: 'text', size: 1, value: label(slug) });
    input.setAttribute('aria-label', `${ORDER[i]} ${what}`);
    box.append(ghost, input);
    return [i === 0 ? '' : i === state.slugs.length - 1 ? ' and ' : ', ', box];
  }));
  drops();
  const boxes = state.slugs.map((_, i) => combo($<HTMLInputElement>(`pick-${i}`), { items, keep: true, none: `No ${what} by that name.`, pick: (hit) => {
    const next = names.find((n) => n[0] === hit.label)![1], twin = state.slugs.indexOf(next);
    /* Picking a place that is already there swaps the two. */
    if (twin >= 0 && twin !== i) { state.slugs[twin] = state.slugs[i]; boxes[twin].set(label(state.slugs[i])); }
    state.slugs[i] = next;
    drops();
    draw();
  } }));
  spoken.push(...[...document.querySelectorAll('body > .sr')].filter((s) => !before.has(s)));
  $('add').hidden = state.slugs.length >= MOST;
  if (focus !== undefined) $(`pick-${focus}`).focus();
}

/* ---------- controls ---------- */
$('tools').addEventListener('change', (e) => { const kind = (e.target as HTMLInputElement).value as CompareKind; state = { kind, slugs: [...START[kind]], utilities: false, show: total }; blanks(); draw(); });
$('utilities').addEventListener('change', (e) => { state.utilities = (e.target as HTMLInputElement).value === 'in'; draw(); });
$('year').addEventListener('change', (e) => { state.year = (e.target as HTMLSelectElement).value; draw(); });
$('instead').addEventListener('click', () => { state.year = $('instead').dataset.year; draw(); $('year').focus(); });
$('show').addEventListener('change', (e) => { state.show = (e.target as HTMLSelectElement).value; draw(); });
$('add').addEventListener('click', () => {
  /* Start the new blank on the place closest in the list that is not here yet. The reader changes it. */
  const names = all[state.kind], at = names.findIndex((n) => n[1] === state.slugs.at(-1)), next = [...names.slice(at + 1), ...names].find((n) => !state.slugs.includes(n[1]));
  if (!next) return;
  state.slugs.push(next[1]);
  blanks(state.slugs.length - 1);
  $(`pick-${state.slugs.length - 1}`).click();
  draw();
});
for (const id of ['tools', 'options', 'over']) $(id).addEventListener('submit', (e) => e.preventDefault());
addEventListener('popstate', () => { state = fromAddress(); blanks(); draw(false); });

blanks();
if (location.search) draw(false); else $('copy').dataset.copy = location.origin + addressOf(state);
