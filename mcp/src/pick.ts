/** Resolve one question and Everything from the same page. A district's questions belong to
 * its own folder even when they are picked from a town's page. */
import { GAPS, linesOf, type Gap } from "../../site/src/country/home.ts";
import { townOf } from "../../site/src/country/town.ts";
import { noun } from "../../site/src/country/words.ts";
import { cardFor } from "./cards.ts";
import { withoutLost, type Databases } from "./data.ts";
import { normalize } from "./lookup.ts";
import { firstRecords, type Item } from "./wanted.ts";
import type { Spot } from "./next.ts";

const plain = (s: string) => normalize(s).replace(/^the /, "");
export const byName = (words: string) => GAPS.find((g) => g.add && [g.add, g.pick!].some((s) => plain(s) === plain(words)));

/** Choose addresses before filtering out anything held, done, or not picked. A second services
 * question can be picked first, and still gets the same address in every session. */
function folder(id: string, sources: { id: string }[], gaps: Gap[], g: Gap) {
  const base = id + "/" + g.record;
  const used = sources.some((s) => s.id === base || s.id.startsWith(base + "-"));
  return used || gaps.find((q) => q.record === g.record) !== g ? base + "-" + g.id : base;
}

export async function selection(
  env: Databases, place: Spot, words: string, today: string, known: (id: string) => Promise<Item[]>,
) {
  const load = async <T>(path: string) => {
    const r = await env.ASSETS.fetch("http://localhost" + path);
    return r.ok ? r.json<T>() : undefined;
  };
  const [card, lines] = await Promise.all([cardFor(env.ASSETS, place.id), linesOf(place.id, load)]);
  if (!lines) return { items: [], say: "I couldn't read the list for this place. Try again in a minute." };
  const gaps = townOf({ card, ...lines, today }).gaps.filter((g) => g.add);
  const matches = gaps.filter((g) => g.record === words || g.record + "-" + g.id === words);
  const gap = byName(words) ?? (matches.length === 1 ? matches[0] : undefined);
  if (words && (!gap || !gaps.includes(gap))) return { items: [], say: gaps.length
    ? `That isn't on the list for ${place.name}. What's missing: ${gaps.map((g) => g.pick).join(", ")}.`
    : `Nothing is missing from the list for ${place.name}.` };
  const chosen = words && gap ? [gap] : gaps;
  const school = chosen.some((g) => g.room === "schools") ? lines.own.s : undefined;
  const [here, district, local, theirs] = await Promise.all([
    withoutLost(env, card),
    school ? cardFor(env.ASSETS, school).then((c) => withoutLost(env, c)) : undefined,
    known(card.id), school ? known(school) : [],
  ]);
  const mine = lines.own.s ? gaps.filter((g) => g.room !== "schools") : gaps;
  const taught = district && lines.schools ? townOf({ card: district, own: lines.schools, today }).gaps.filter((g) => g.add) : [];
  const items = chosen.map((g): Item => {
    const other = g.room === "schools" && district;
    const owner = other || here;
    const id = folder(owner.id, owner.sources, other ? taught : mine, g);
    const what = owner.kind === "school" ? "school district" : noun(owner, other ? lines.schools?.does : lines.own.does);
    // An address is assigned by order. It says nothing about which of several questions
    // the old lead was for. Keep the permit report with permits even on a suffixed folder.
    const document = firstRecords(other ? { kind: owner.kind, function: "" } : place)
      .find((r) => r.record === g.record)?.document;
    const previous = (other ? theirs : local).find((i) => {
      if (i.place !== owner.id || i.record !== g.record || i.kind !== "load") return false;
      if (i.gap) return i.gap === g.id;
      if (g.record === "services" || g.record === "results")
        return i.id === owner.id + "/" + g.record && document === (g.id === "police-conduct" ? "response" : g.id);
      return i.id === id;
    });
    return {
      kind: "load", lights: 1, people: owner.population ?? 0, where: owner.website_unsure ? "" : owner.website,
      file: "", format: "", known: "none", asked: 0, score: 0, ...previous,
      id, gap: g.id, button: g.pick, place: owner.id, record: g.record, title: g.add!, why: g.q(what),
      notes: [`Look for ${g.find}.`, previous?.notes].filter(Boolean).join(" "),
    };
  });
  return { items, school, more: gaps.length > 1 };
}
