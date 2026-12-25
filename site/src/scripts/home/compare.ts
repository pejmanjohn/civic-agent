/* The comparisons. The reader's state fills them first. A place they pick fills the ones it can. */
import type { PlaceRow } from '../../lib/place.ts';
import { STATE, tell, TOWN } from '../../charts/say.ts';
import { sayParts } from '../../lib/place.ts';
import { called } from '../../country/words.ts';
import { marked, type Part } from '../../lib/text.ts';
import { changes, counted, crowd, pair, type County, type District, type Near } from '../../components/home/like.ts';
import { combo } from '../combo.ts';
import { say } from '../dom.ts';
import { none, places } from '../places.ts';

const get = (id: string) => document.getElementById(id)!, data = JSON.parse(get('like-data').textContent!) as Record<'towns' | 'districts' | 'counties', Record<string, string>> & { held: Record<string, string[]>; near: string[] };
const files = new Map<string, Promise<unknown>>();
const file = <T>(address: string): Promise<T> => (files.get(address) ?? files.set(address, fetch(address).then((r) => { if (!r.ok) throw new Error(String(r.status)); return r.json(); }).catch((error) => { files.delete(address); throw error; })).get(address)!) as Promise<T>;
const WORD: Record<string, string> = { ak: 'borough', la: 'parish' };
const near = (state: string): Promise<Near> => (data.near.includes(state) ? file<Near>(`/data/home/${state}.json`) : Promise.resolve({ districts: [], counties: [] })), COUNTY = / (?:County|Parish|Borough|Census Area|Municipality|Planning Region)$/, bare = (name: string) => name.replace(COUNTY, '');
const COUNTY_IS = (state: string) => (WORD[state] ?? 'county').replace(/^\w/, (c) => c.toUpperCase());
let turn = 0;

function words(what: 'town' | 'district' | 'county', heavy: Part[], more: string) { say(get(`${what}-a`), heavy); get(`${what}-more`).textContent = more; }
function sentence(what: 'town' | 'district' | 'county', text: string) { const { answer, more } = sayParts(text); words(what, marked(answer), more); }
/** A few more to choose from, one tap away. */
function others(what: 'district' | 'county', lead: string, names: { name: string; go: () => void }[]) {
  const box = get(`${what}-others`);
  box.hidden = !names.length;
  box.replaceChildren(lead, document.createElement('br'), ...names.map(({ name, go }) => { const b = Object.assign(document.createElement('button'), { type: 'button', textContent: name }); b.addEventListener('click', go); return b; }));
}

function showDistrict(all: Near, mine: District, among: District[], why: string) {
  const [, name, , , change, text] = mine;
  sentence('district', text.replace(/^(Yes|Not really|No)\. (?:It|Its schools) (has|have)/, (_, yes, has) => `${yes}. ${name} ${has === 'have' ? 'schools have' : 'has'}`).replace(/^It has/, `${name} has`));
  get('district-pic').innerHTML = all.districts.length < 5 ? '' : crowd(changes(all.districts), change === null ? undefined : { name: name.replace(/ (?:(?:Independent|Unified|City|Local|Public|Community|Consolidated|Central|Union Free|Municipal|Exempted Village) )*School(?:s| District| Corporation)?(?: .*)?$/, ''), change });
  const rest = among.filter((d) => d !== mine).slice(0, 5);
  others('district', rest.length ? why : '', rest.map((d) => ({ name: d[1], go: () => showDistrict(all, d, among, why) })));
}
function showCounty(state: string, all: Near, mine: County, among: County[] = []) {
  const [, name, n, typical, text] = mine, { heavy, rest } = counted(name, text, n);
  words('county', heavy, n > 1 ? rest : 'Only the county itself is on the Census Bureau’s list.');
  get('county-pic').innerHTML = pair({ n, name }, typical ? { n: typical, name: 'A typical county its size' } : undefined);
  others('county', among.length > 1 ? 'It reaches into more than one county. See' : '', among.filter((c) => c !== mine).slice(0, 4).map((c) => ({ name: c[1], go: () => showCounty(state, all, c, among) })));
}

/** What is true of the whole state, so that nothing from the last place stays behind. */
function showWhole(state: string, all: Near) {
  if (data.districts[state]) sentence('district', data.districts[state]);
  else words('district', [{ text: 'We have no count there yet.' }], '');
  get('district-pic').innerHTML = all.districts.length < 5 ? '' : crowd(changes(all.districts));
  others('district', '', []);
  others('county', '', []);
  const [low, ...more] = all.counties.toSorted((x, y) => x[2] - y[2]), high = more.at(-1), whole = data.counties[state]?.replaceAll('**', '');
  if (low && high && whole) {
    words('county', [{ text: `From ${low[2].toLocaleString('en-US')} to ` }, { text: high[2].toLocaleString('en-US'), n: true }, { text: `, depending on the ${WORD[state] ?? 'county'}.` }], whole.replace(/ local governments?,/, ' in all,'));
    get('county-pic').innerHTML = pair({ n: high[2], name: high[1] }, { n: low[2], name: low[1] });
  } else noCounty(state);
}
/** Some states have no counties that run anything, and some cities belong to none. */
function noCounty(state: string, name = '') {
  const [, where, n, rest] = /^(.+?) has \*\*([\d,]+)\*\* local governments?, (.+)$/.exec(data.counties[state] ?? '') ?? [];
  words('county', n ? [{ text: n, n: true }, { text: ` in all of ${where}.` }] : [{ text: 'We have no count there yet.' }], `${rest ? `${rest.charAt(0).toUpperCase()}${rest.slice(1)} ` : ''}${n && name ? `We have no ${WORD[state] ?? 'county'} for ${name}.` : ''}`.trim());
  get('county-pic').innerHTML = '';
}

async function showState(state: string) {
  const mine = ++turn;
  if (!data.towns[state] && !data.districts[state]) return;
  if (data.towns[state]) sentence('town', data.towns[state]);
  const all = await near(state);
  if (mine === turn) showWhole(state, all);
}

/** Which kind of place an address is. */
const kind = (id: string) => (id.includes('/schools/') ? 'school' : id.includes('/districts/') ? 'district' : !id.includes('/') ? 'state' : /-(?:county|parish|borough|census-area|municipality)(?:-\w+)?$/.test(id) ? 'county' : 'town');

async function showPlace(id: string, name: string) {
  const state = id.split('/')[0], what = kind(id), short = id.slice(state.length + 1);
  tell(STATE, state);
  if (what === 'state') return;
  const mine = ++turn, firsts = data.held[state], at = firsts ? Math.max(0, firsts.findLastIndex((first) => first <= id)) : -1;
  const [all, town] = await Promise.all([near(state), what === 'school' || at < 0 ? undefined : file<{ rows: PlaceRow[] }>(`/data/your-place/us/is-my-town-shrinking/${state}-${at}.json`).then((f) => f.rows.find((r) => r.id === id), () => undefined)]);
  if (mine !== turn) return;
  showWhole(state, all);
  if (town) { sentence('town', town.say!.replaceAll(town.name, called(town.name))); tell(TOWN, { id, name: called(town.name), at: town.at, value: town.value } as Parameters<typeof tell>[1]); }
  else tell(TOWN, { id, name });

  const own = all.districts.find((d) => d[0] === short), plain = name.replace(/, [A-Z]{2}$/, ''), split = (list: string) => list.replace(/ (?:County|Parish|Borough|counties)$/, '').split(/, | and /).filter(Boolean), holds = (d: District, county: string) => split(d[2]).includes(county);
  /* A town's own district is the one with its name. Its county is the one that district is in. */
  const named = own ?? all.districts.filter((d) => d[1].startsWith(`${bare(plain)} `)).toSorted((a, b) => b[3] - a[3])[0];
  const about = what === 'county' ? [bare(plain)] : split(town?.sub ?? own?.[2] ?? ''), home = (named && about.find((c) => holds(named, c))) ?? about[0];
  const beside = !home ? [] : all.districts.filter((d) => holds(d, home)).toSorted((a, b) => b[3] - a[3]), chosen = (what === 'county' ? undefined : named) ?? beside[0];
  if (chosen) showDistrict(all, chosen, beside, own ? `Others in ${home} ${COUNTY_IS(state)}:` : `This is ${chosen[1]}, ${chosen === named ? 'the one with the town’s name' : `the largest in ${home} ${COUNTY_IS(state)}`}. Or see`);
  /* One school system for the whole state is already said. */
  else if (all.districts.length || !data.districts[state]) words('district', [{ text: `We can’t tell which district ${plain} is in.` }], 'Type the name of the district instead.');
  const counties = all.counties.filter((c) => about.includes(bare(c[1])) || c[0] === short), first = counties.find((c) => bare(c[1]) === home) ?? counties[0];
  if (first) showCounty(state, all, first, counties);
  else noCounty(state, plain);
}

document.addEventListener(STATE, (e) => { showState((e as CustomEvent<string>).detail).catch(() => {}); });
combo(document.querySelector<HTMLInputElement>('#like')!, { items: [], ask: places, none, keep: false, pick: (hit) => { const id = hit.href!.slice(1).split('#')[0]; showPlace(id, hit.label).catch(() => { get('town-more').textContent = 'That did not load. Check your connection and pick it again.'; }); (get('like') as HTMLInputElement).value = hit.label; } });
