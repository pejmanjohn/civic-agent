/* The comparisons. The reader's state fills them first. A place they pick fills the ones it can. */
import type { PlaceRow } from '../../lib/place.ts';
import { STATE, tell, TOWN } from '../../charts/say.ts';
import { sayParts } from '../../lib/place.ts';
import { marked, type Part } from '../../lib/text.ts';
import { changes, counted, crowd, pair, type County, type District, type Near } from '../../components/home/like.ts';
import { combo } from '../combo.ts';
import { say } from '../dom.ts';
import { none, places } from '../places.ts';

const get = (id: string) => document.getElementById(id)!, data = JSON.parse(get('like-data').textContent!) as Record<'towns' | 'districts' | 'counties', Record<string, string>> & { held: Record<string, string[]> };
const files = new Map<string, Promise<unknown>>();
const file = <T>(address: string): Promise<T> => (files.get(address) ?? files.set(address, fetch(address).then((r) => { if (!r.ok) throw new Error(String(r.status)); return r.json(); }).catch((error) => { files.delete(address); throw error; })).get(address)!) as Promise<T>;
const near = (state: string) => file<Near>(`/data/home/${state}.json`), COUNTY = / (?:County|Parish|Borough|Census Area|Municipality|Planning Region)$/, bare = (name: string) => name.replace(COUNTY, '');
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
  get('district-pic').innerHTML = crowd(changes(all.districts), change === null ? undefined : { name: name.replace(/ (?:(?:Independent|Unified|City|Local|Public|Community|Consolidated|Central|Union Free|Municipal|Exempted Village) )*School(?:s| District| Corporation)?(?: .*)?$/, ''), change });
  const rest = among.filter((d) => d !== mine).slice(0, 5);
  others('district', rest.length ? why : '', rest.map((d) => ({ name: d[1], go: () => showDistrict(all, d, among, why) })));
}
function showCounty(state: string, all: Near, mine: County, among: County[] = []) {
  const [, name, n, typical, text] = mine, { heavy, rest } = counted(name, text, n);
  words('county', heavy, n > 1 ? rest : 'Only the county itself is on the Census Bureau’s list.');
  get('county-pic').innerHTML = pair({ n, name }, typical ? { n: typical, name: 'A typical county its size' } : undefined);
  others('county', among.length > 1 ? 'It reaches into more than one county. See' : '', among.filter((c) => c !== mine).slice(0, 4).map((c) => ({ name: c[1], go: () => showCounty(state, all, c, among) })));
}

async function showState(state: string) {
  const mine = ++turn;
  if (!data.towns[state] && !data.districts[state]) return;
  if (data.towns[state]) sentence('town', data.towns[state]);
  if (data.districts[state]) sentence('district', data.districts[state]);
  const all = await near(state);
  if (mine !== turn) return;
  if (all.districts.length > 4) get('district-pic').innerHTML = crowd(changes(all.districts));
  others('district', '', []);
  others('county', '', []);
  const [low, ...more] = all.counties.toSorted((a, b) => a[2] - b[2]), high = more.at(-1);
  if (!low || !high || !data.counties[state]) return;
  words('county', [{ text: `From ${low[2].toLocaleString('en-US')} to ` }, { text: high[2].toLocaleString('en-US'), n: true }, { text: ', depending on the county.' }], data.counties[state].replaceAll('**', '').replace(/ local governments?,/, ' in all,'));
  get('county-pic').innerHTML = pair({ n: high[2], name: high[1] }, { n: low[2], name: low[1] });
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
  if (town) { sentence('town', town.say!); tell(TOWN, { id, name: town.name, at: town.at, value: town.value } as Parameters<typeof tell>[1]); }
  else tell(TOWN, { id, name });

  const own = all.districts.find((d) => d[0] === short), plain = name.replace(/, [A-Z]{2}$/, ''), holds = (d: District, county: string) => d[2].split(/, | and /).includes(county);
  /* A town's own district is the one with its name. Its county is the one that district is in. */
  const named = own ?? all.districts.filter((d) => d[1].startsWith(`${bare(plain)} `)).toSorted((a, b) => b[3] - a[3])[0];
  const about = (town?.sub ?? own?.[2] ?? plain).replace(/ (?:County|Parish|Borough|counties)$/, '').split(/, | and /), home = what === 'county' ? bare(plain) : (named && about.find((c) => holds(named, c))) ?? about[0];
  const beside = all.districts.filter((d) => holds(d, home)).toSorted((a, b) => b[3] - a[3]), chosen = (what === 'county' ? undefined : named) ?? beside[0];
  if (chosen) showDistrict(all, chosen, beside, own ? `Others in ${home} County:` : `This is ${chosen[1]}, ${chosen === named ? 'the one with the town’s name' : `the largest in ${home} County`}. Or see`);
  else { words('district', [{ text: 'We have no count we trust there.' }], 'It may be too small, or it may not have reported.'); others('district', '', []); }
  const counties = all.counties.filter((c) => about.includes(bare(c[1])) || c[0] === short), first = counties.find((c) => bare(c[1]) === home) ?? counties[0];
  if (first) showCounty(state, all, first, counties);
}

document.addEventListener(STATE, (e) => { showState((e as CustomEvent<string>).detail).catch(() => {}); });
combo(document.querySelector<HTMLInputElement>('#like')!, { items: [], ask: places, none, keep: false, pick: (hit) => { const id = hit.href!.slice(1).split('#')[0]; showPlace(id, hit.label).catch(() => { get('town-more').textContent = 'That did not load. Check your connection and pick it again.'; }); (get('like') as HTMLInputElement).value = hit.label; } });
