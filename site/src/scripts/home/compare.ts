/* The comparisons. The reader's state fills them first. A place they pick fills the ones it can. */
import type { PlaceRow } from '../../lib/place.ts';
import { STATE, tell, TOWN } from '../../charts/say.ts';
import { sayParts } from '../../lib/place.ts';
import { called } from '../../country/words.ts';
import { marked, type Part } from '../../lib/text.ts';
import { changes, crowd, type District } from '../../components/home/like.ts';
import { combo } from '../combo.ts';
import { say } from '../dom.ts';
import { none, places } from '../places.ts';

const get = (id: string) => document.getElementById(id)!, data = JSON.parse(get('like-data').textContent!) as Record<'towns' | 'districts', Record<string, string>> & { held: Record<string, string[]>; near: string[] };
const files = new Map<string, Promise<unknown>>();
const file = <T>(address: string): Promise<T> => (files.get(address) ?? files.set(address, fetch(address).then((r) => { if (!r.ok) throw new Error(String(r.status)); return r.json(); }).catch((error) => { files.delete(address); throw error; })).get(address)!) as Promise<T>;
const WORD: Record<string, string> = { ak: 'borough', la: 'parish' };
const near = (state: string): Promise<District[]> => (data.near.includes(state) ? file<District[]>(`/data/home/${state}.json`) : Promise.resolve([])), COUNTY = / (?:County|Parish|Borough|Census Area|Municipality|Planning Region)$/, bare = (name: string) => name.replace(COUNTY, '');
const COUNTY_IS = (state: string) => (WORD[state] ?? 'county').replace(/^\w/, (c) => c.toUpperCase());
let turn = 0;

function words(what: 'town' | 'district', heavy: Part[], more: string) { say(get(`${what}-a`), heavy); get(`${what}-more`).textContent = more; }
function sentence(what: 'town' | 'district', text: string) { const { answer, more } = sayParts(text); words(what, marked(answer), more); }
/** A few more to choose from, one tap away. */
function others(lead: string, names: { name: string; go: () => void }[]) {
  const box = get('district-others');
  box.hidden = !names.length;
  box.replaceChildren(lead, document.createElement('br'), ...names.map(({ name, go }) => { const b = Object.assign(document.createElement('button'), { type: 'button', textContent: name }); b.addEventListener('click', go); return b; }));
}

function showDistrict(all: District[], mine: District, among: District[], why: string) {
  const [, name, , , change, text] = mine;
  sentence('district', text.replace(/^(Yes|Not really|No)\. (?:It|Its schools) (has|have)/, (_, yes, has) => `${yes}. ${name} ${has === 'have' ? 'schools have' : 'has'}`).replace(/^It has/, `${name} has`));
  get('district-pic').innerHTML = all.length < 5 ? '' : crowd(changes(all), change === null ? undefined : { name: name.replace(/ (?:(?:Independent|Unified|City|Local|Public|Community|Consolidated|Central|Union Free|Municipal|Exempted Village) )*School(?:s| District| Corporation)?(?: .*)?$/, ''), change });
  const rest = among.filter((d) => d !== mine).slice(0, 5);
  others(rest.length ? why : '', rest.map((d) => ({ name: d[1], go: () => showDistrict(all, d, among, why) })));
}

/** What is true of the whole state, so that nothing from the last place stays behind. */
function showWhole(state: string, all: District[]) {
  if (data.districts[state]) sentence('district', data.districts[state]);
  else words('district', [{ text: 'We have no count there yet.' }], '');
  get('district-pic').innerHTML = all.length < 5 ? '' : crowd(changes(all));
  others('', []);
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

  const own = all.find((d) => d[0] === short), plain = name.replace(/, [A-Z]{2}$/, ''), split = (list: string) => list.replace(/ (?:County|Parish|Borough|counties)$/, '').split(/, | and /).filter(Boolean), holds = (d: District, county: string) => split(d[2]).includes(county);
  /* A town's own district is the one with its name. Its county is the one that district is in. */
  const named = own ?? all.filter((d) => d[1].startsWith(`${bare(plain)} `)).toSorted((a, b) => b[3] - a[3])[0];
  const about = what === 'county' ? [bare(plain)] : split(town?.sub ?? own?.[2] ?? ''), home = (named && about.find((c) => holds(named, c))) ?? about[0];
  const beside = !home ? [] : all.filter((d) => holds(d, home)).toSorted((a, b) => b[3] - a[3]), chosen = (what === 'county' ? undefined : named) ?? beside[0];
  if (chosen) showDistrict(all, chosen, beside, own ? `Others in ${home} ${COUNTY_IS(state)}:` : `This is ${chosen[1]}, ${chosen === named ? 'the one with the town’s name' : `the largest in ${home} ${COUNTY_IS(state)}`}. Or see`);
  /* One school system for the whole state is already said. */
  else if (all.length || !data.districts[state]) words('district', [{ text: `We can’t tell which district ${plain} is in.` }], 'Type the name of the district instead.');
}

document.addEventListener(STATE, (e) => { showState((e as CustomEvent<string>).detail).catch(() => {}); });
combo(document.querySelector<HTMLInputElement>('#like')!, { items: [], ask: places, none, keep: false, pick: (hit) => { const id = hit.href!.slice(1).split('#')[0]; showPlace(id, hit.label).catch(() => { get('town-more').textContent = 'That did not load. Check your connection and pick it again.'; }); (get('like') as HTMLInputElement).value = hit.label; } });
