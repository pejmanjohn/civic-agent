import type { Loose } from "./find.ts";

/* The first reply of find_data, as a model reads it. Forty questions with three sizes of model showed what they need: the answer, the
   exact place, the unit and what it is counted for, the period, the agency, one link, and the key to go deeper. Two thirds of the
   reply was about other things that we hold for the place. `place` still gives all of that. */

/** Shows what a gap means, and nothing else needs it in the first reply. */
const aboutThePlace = [
  "about",
  "squares",
  "lit",
  "national_records",
  "filed_through",
  "surveys",
  "governments",
  "facts",
  "leads",
  "official_links",
  "source_notes",
];
const order = "summary clarify question place meaning others source answer_page".split(" ");
const empty = (v: unknown) =>
  v === undefined ||
  v === null ||
  v === "" ||
  (Array.isArray(v) ? !v.length : typeof v === "object" && !Object.keys(v as object).length);
const pick = (o: Loose, keys: string[]) =>
  Object.fromEntries(keys.filter((k) => !empty(o[k])).map((k) => [k, o[k]]));
const list = (v: unknown) => (Array.isArray(v) ? (v as Loose[]) : []);
/** "2025", "$1,446" and "October 17": what a sentence says exactly. */
const exact = (v: unknown) => String(v ?? "").match(/\d[\d,.]*\d|\d/g) ?? [];

export function brief(reply: unknown): unknown {
  if (!reply || typeof reply !== "object") return reply;
  const r = reply as Loose;
  const meaning = r.meaning as Loose | undefined;
  // Only what the one meaning of a question settled. The older search has no single answer, and what is around it is its answer.
  if (!r.question && !r.not_here) return Object.fromEntries(Object.entries(r).filter(([, v]) => !empty(v)));
  const measure = String(meaning?.measure_id ?? "").replace(/^us\//, "");
  const same = (x: Loose, key: string) => !!measure && String(x[key]).replace(/^us\//, "") === measure;
  const [fact] = list(r.facts).filter((f) => f.id === meaning?.subject);
  const said = new Set(exact(r.summary));
  const notes = list(r.source_notes).filter(
    (n) => same(n, "measure") && (n.category ?? "") === (meaning?.category ?? ""),
  );
  const links = list(r.official_links).filter((l) => l.record === r.not_here);
  const kept: Loose = {
    ...r,
    ...(!empty(r.place) && {
      place: pick(
        r.place as Loose,
        "id name kind state_name county population population_year page".split(" "),
      ),
    }),
    // The number, its unit, place and source stand in `meaning` and `source` already.
    national: list(r.national).map((f) =>
      r.source
        ? // An empty category is the total, and a part of the exact key.
          {
            category: "",
            ...pick(
              f,
              "measure_id category label value unit period_type period through status how_known url".split(" "),
            ),
          }
        : f,
    ),
  };
  for (const key of aboutThePlace) delete kept[key];
  Object.assign(kept, {
    // The dates of each event, or what nobody knows, when the summary has no room for them.
    ...(fact &&
      exact(fact.say).some((x) => !said.has(x)) && { detail: pick(fact, ["say", "through", "unknown"]) }),
    ...(notes.length && { source_notes: notes.slice(0, 3).map((n) => pick(n, ["period", "kind", "note"])) }),
    ...(links.length && { official_links: links.slice(0, 2) }),
  });
  const { next, ...rest } = kept;
  return Object.fromEntries(
    [
      ...order.map((k) => [k, rest[k]] as const),
      ...Object.entries(rest).filter(([k]) => !order.includes(k)),
      ["next", next] as const,
    ].filter(([, v]) => !empty(v)),
  );
}
