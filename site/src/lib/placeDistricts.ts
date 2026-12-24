/* The kinds of special district in the Auditor's list, in plain words, and which ones are where. */
import { readdirSync } from 'node:fs';
import { resolve } from 'node:path';
import { load } from '../data.ts';
import type { DistrictFile } from './placeData.ts';

interface Words { one: string; many: string; does: string }
export const KINDS: Record<string, Words> = {
  'Fire Protection District': { one: 'fire district', many: 'fire districts', does: 'fights fires and answers medical calls, mostly where no city fire department does' },
  'Water/Sewer District': { one: 'water and sewer district', many: 'water and sewer districts', does: 'supplies drinking water, takes away sewage, or does both, for the homes and businesses in its area' },
  'Diking/Drainage District': { one: 'diking or drainage district', many: 'diking and drainage districts', does: 'keeps up the dikes, ditches and drains that hold water off land' },
  'Irrigation and Reclamation District': { one: 'irrigation district', many: 'irrigation districts', does: 'brings water to farms and other land through canals and pipes' },
  'Cemetery District': { one: 'cemetery district', many: 'cemetery districts', does: 'runs one or more public cemeteries' },
  'Port/Airport District': { one: 'port or airport district', many: 'port and airport districts', does: 'owns docks, airports, marinas or industrial land, and uses them to bring in trade and jobs' },
  'Transportation Benefit District': { one: 'transportation benefit district', many: 'transportation benefit districts', does: 'raises money for local roads, sidewalks and transit, often with a sales tax or a car tab fee' },
  'Park and Recreation District': { one: 'park district', many: 'park districts', does: 'runs parks, pools, trails or recreation programs' },
  'Hospital District': { one: 'hospital district', many: 'hospital districts', does: 'runs or supports hospitals, clinics and other health care' },
  Miscellaneous: { one: 'public agency of its own kind', many: 'agencies of mixed kinds', does: "does a job that fits none of the State Auditor's other groups" },
  'Conservation District': { one: 'conservation district', many: 'conservation districts', does: 'helps landowners protect soil, water and wildlife' },
  'Library District': { one: 'library district', many: 'library districts', does: 'runs public libraries' },
  'Public Development Authority': { one: 'public development authority', many: 'public development authorities', does: 'is set up by a city or county to run one project or program, such as a historic building or an arts center' },
  'Mosquito/Pest/Weed District': { one: 'mosquito, pest or weed district', many: 'mosquito, pest and weed districts', does: 'controls mosquitoes, weeds or other pests' },
  'Housing Authority': { one: 'housing authority', many: 'housing authorities', does: 'provides lower-cost rental homes and helps people pay rent' },
  'Emergency Management Service': { one: 'emergency services agency', many: 'emergency services agencies', does: 'handles a part of emergency response, such as ambulances, 911 calls or disaster planning' },
  'Public Utility District': { one: 'public utility district', many: 'public utility districts', does: 'sells electricity, water or internet service to the area it covers' },
  'Public Facilities District': { one: 'public facilities district', many: 'public facilities districts', does: 'builds and runs places such as arenas, convention centers and theaters' },
  'Transportation Authority': { one: 'transit agency', many: 'transit agencies', does: 'runs buses and other public transit' },
  'Regional Planning Council': { one: 'regional planning council', many: 'regional planning councils', does: 'brings local governments together to plan roads, transit and growth' },
  'Industrial Development Corporation': { one: 'industrial development corporation', many: 'industrial development corporations', does: 'can issue bonds for private business projects, which the businesses repay' },
  'Flood Control District': { one: 'flood control district', many: 'flood control districts', does: 'works to limit flood damage along rivers and streams' },
  'Water Conservancy Board': { one: 'water conservancy board', many: 'water conservancy boards', does: 'reviews requests to change or transfer water rights' },
  'Risk Pool': { one: 'insurance pool', many: 'insurance pools', does: 'lets public agencies insure themselves together instead of one at a time' },
  'Health District': { one: 'health district', many: 'health districts', does: 'runs public health work such as disease control and food safety' },
  'Local/Regional Trauma Care Council': { one: 'trauma care council', many: 'trauma care councils', does: 'plans how ambulances and hospitals in its region handle serious injuries' },
  'Air Pollution District': { one: 'clean air agency', many: 'clean air agencies', does: 'sets and enforces rules on air pollution' },
  'Area Agency on Aging': { one: 'agency on aging', many: 'agencies on aging', does: 'arranges services for older people, such as help at home' },
  'Behavioral Health Organization': { one: 'behavioral health agency', many: 'behavioral health agencies', does: 'arranges publicly paid mental health and addiction treatment' },
  'TV Reception District': { one: 'television reception district', many: 'television reception districts', does: 'runs the equipment that brings broadcast television to remote areas' },
  'Stadium Authority': { one: 'stadium authority', many: 'stadium authorities', does: 'looks after a stadium that the public owns' },
};
export const kindOf = (type: string): Words => {
  if (!KINDS[type]) throw new Error(`No words for the district type "${type}". Add it to src/lib/placeDistricts.ts.`);
  return KINDS[type];
};
/** "A fire district", "An irrigation district". */
export const withArticle = (one: string, capital = true) => `${/^[aeio]/.test(one) ? (capital ? 'An' : 'an') : capital ? 'A' : 'a'} ${one}`;

export interface District { name: string; mcag: string; county: string; type: string; year?: string; spending: number | null }
let all: District[] | undefined;
/** Every special district, with what it spent in its last final year. */
export function districts(): District[] {
  return (all ??= readdirSync(resolve(process.env.SITE_DATA ?? '../build/site', 'districts')).filter((f) => f.endsWith('.json')).map((f) => {
    const d = load<DistrictFile>(`districts/${f}`), last = Object.entries(d.years).filter(([, y]) => y.status === 'final' && y.spending !== null).at(-1);
    return { name: d.name, mcag: d.mcag, county: d.county, type: d.type, year: last?.[0], spending: last?.[1].spending ?? null };
  }).sort((a, b) => a.name.localeCompare(b.name, 'en', { numeric: true })));
}
const counties = (d: { county: string }) => d.county.split(', ');
export const inCounty = (county: string) => districts().filter((d) => counties(d).includes(county));

/** Services a city often leaves to a separate government. */
const SEPARATE = [
  { service: 'Fire and emergency medical services', type: 'Fire Protection District', say: 'fire service' },
  { service: 'Libraries', type: 'Library District', say: 'libraries' },
  { service: 'Parks', type: 'Park and Recreation District', say: 'parks' },
  { service: 'Transit and other transportation', type: 'Transportation Authority', say: 'buses' },
  { service: 'Water', type: 'Water/Sewer District', say: 'water' },
];
/** Services with nothing in the filing, and the districts in the same counties that do that work. */
export const elsewhere = (reported: { name: string; each: number }[], county: string, since: string) =>
  SEPARATE.filter((s) => !reported.some((r) => r.name === s.service && r.each >= 1)).map((s) => ({
    ...s, districts: [...new Set(county.split(', ').flatMap(inCounty))].filter((d) => d.type === s.type && (d.year ?? '').replace('FY', '') >= since),
  }));
