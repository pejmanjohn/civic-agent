/* Which county somebody asks from. A town can lie in several, and a county is its own. */

export type Who = { id: string; kind: string; county: string };
const strip = (id: string) => id.replace(/^[a-z]{2}\/|-county$/g, "");

/** The one county of a place, or "" where it has several. */
export function countyOf({ id, kind, county }: Who) {
  const all = kind === "county" ? [id] : county.split("|").filter(Boolean);
  // Philadelphia is its own county.
  return all.length > 1 ? "" : strip(all[0] ?? id);
}
/** All of it lies in these counties. */
export const within = (who: Who, counties: string[]) => {
  const own = (who.kind === "county" ? [who.id] : who.county.split("|")).filter(Boolean).map(strip);
  return own.length > 0 && own.every((c) => counties.includes(c));
};
