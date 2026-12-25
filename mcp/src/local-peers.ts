import type { Databases } from "./data.ts";
import { around, titled, type One } from "./compare.ts";
import { localRecords } from "./place.ts";

const plural: Record<string, string> = {
  city: "cities",
  town: "towns",
  county: "counties",
  school: "school districts",
};
// Totals need a count of people from the same year. Rates and shares can stand beside each other as they are.
const rates = new Set(["percent", "index", "usd_per_1000_av", "minutes"]);
const shown = (value: number, unit: string) =>
  unit === "percent"
    ? value.toLocaleString("en-US", { maximumFractionDigits: Math.abs(value) < 3 ? 3 : 1 }) + "%"
    : unit.startsWith("usd")
      ? "$" + value.toFixed(2)
      : value.toLocaleString("en-US", { maximumFractionDigits: 1 });

/** A number from a file the state itself made for everybody, such as tax rates or graduation, beside the same number of
    places like this one. Only inside the state, because the next one counts another way. */
export async function localPeers(env: Databases, place: One, question: string) {
  const db = env[`DB_${place.state}`];
  if (!db || place.kind === "state" || !plural[place.kind]) return;
  const found = await localRecords(db, place, question);
  // "Graduation rate" is about graduation. A tax rate shares only the last word.
  const said = question.toLowerCase();
  const best = found.figures?.find((f) =>
    ((f.label + " " + f.category).toLowerCase().match(/[a-z]{3,}/g) ?? []).some(
      (w) =>
        !/^(?:the|and|for|per|of|all|in|by|rates?|shares?|totals?|numbers?|percent|schools?|districts?|city|county|town|year)$/.test(
          w,
        ) && said.includes(w.slice(0, 6)),
    ),
  );
  if (!best) return;
  const measure = await db
    .prepare(
      "SELECT m.unit,m.definition,s.publisher,s.url FROM measures m JOIN sources s ON s.id=m.source_id WHERE m.id=?",
    )
    .bind(best.measure_id)
    .first<{ unit: string; definition: string; publisher: string; url: string }>();
  if (!measure || !rates.has(measure.unit)) return;
  const near = await around(env.DB_us, place, place.state);
  const { results } = await db
    .prepare(
      `SELECT f.government_id id,f.value,g.kind FROM figures f JOIN governments g ON g.id=f.government_id
      WHERE f.measure_id=? AND f.category=? AND f.period=? AND f.period_type=? AND f.likely_error=0 AND f.status NOT IN ('estimated','partial') AND g.kind=?`,
    )
    .bind(best.measure_id, best.category, best.period, best.period_type, place.kind)
    .all<{ id: string; value: number }>();
  const mine = results.find((r) => r.id === place.id)?.value;
  if (mine === undefined) return;
  const values = new Map(results.filter((r) => r.id !== place.id).map((r) => [r.id, r.value]));
  const alike = near.filter((p) => values.has(p.id));
  const similar = alike.length >= 30;
  const list = similar ? alike.map((p) => values.get(p.id)!) : [...values.values()];
  if (list.length < 10) return;
  const sorted = [...list].sort((a, b) => a - b);
  const middle = sorted[Math.floor(sorted.length / 2)];
  const below = sorted.filter((v) => v < mine).length;
  const above = sorted.filter((v) => v > mine).length;
  const who = `${place.stateName} ${plural[place.kind]}${similar ? " of similar size" : ""}`;
  const say = (v: number) => shown(v, measure.unit);
  const share = below / list.length;
  return {
    what: best.label.toLowerCase(),
    say:
      `In ${best.period.replace("FY", "")}, “${best.label}” was ${say(mine)} in ${place.name}. ` +
      (share > 0.4 && share <= 0.6
        ? `That is close to the middle of ${list.length} ${who}.`
        : `That is ${below >= above ? "higher" : "lower"} than ${below >= above ? below : above} of ${list.length} ${who}.`) +
      ` The middle one was ${say(middle)}.`,
    value: mine,
    beside: { who, how_many: list.length, below, above, middle },
    closest_in_size: alike
      .sort((a, b) => Math.abs(a.size - place.size) - Math.abs(b.size - place.size))
      .slice(0, 5)
      .map((p) => ({ id: p.id, name: titled(p), size: Math.round(p.size), value: values.get(p.id)! })),
    definition: measure.definition,
    source: {
      measure_id: best.measure_id,
      category: best.category,
      period: best.period,
      publisher: measure.publisher,
      url: measure.url,
    },
  };
}
