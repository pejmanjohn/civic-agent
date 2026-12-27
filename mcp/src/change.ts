import { cutSays, cutYear } from "./months.ts";
import type { Databases } from "./data.ts";
import { studentsOf, type One } from "./compare.ts";
import { schooling, subjectsFor, dollars, recounted } from "./subjects.ts";
import { crosses } from "./counted.ts";
import { filledIn, unsure } from "./unsure.ts";

type Track = { measure: string; category: string; what: string; unit: "usd" | "count" | "percent" | "score" };
const spent = (category: string, what: string): Track => ({
  measure: "spending-governments/spending",
  category,
  what,
  unit: "usd",
});
/** What to follow over the years for each subject, when the total itself is what people ask about. */
const tracks: Record<string, Track | ((p: One) => Track)> = {
  police: spent("Police", "Spending on police"),
  fire: spent("Fire", "Spending on fire protection"),
  roads: spent("Roads", "Spending on roads"),
  parks: spent("Parks and recreation", "Spending on parks and recreation"),
  libraries: spent("Libraries", "Spending on libraries"),
  jails: spent("Jails and courts", "Spending on jails and courts"),
  spending: spent("", "Total spending"),
  debt: {
    measure: "spending-governments/debt",
    category: "",
    what: "Debt at the end of the year",
    unit: "usd",
  },
  "property-tax": {
    measure: "spending-governments/revenue",
    category: "Property tax",
    what: "Property tax collected",
    unit: "usd",
  },
  growth: { measure: "about-population/population", category: "", what: "People", unit: "count" },
  students: { measure: "services-schools/students", category: "", what: "Students", unit: "count" },
  "class-size": {
    measure: "services-schools/students_per_teacher",
    category: "",
    what: "Students for each teacher",
    unit: "score",
  },
  "per-student": {
    measure: "spending-schools/current",
    category: "",
    what: "Day-to-day spending for each student",
    unit: "usd",
  },
  unemployment: {
    measure: "about-jobs/unemployment_rate",
    category: "",
    what: "Unemployment",
    unit: "percent",
  },
  reading4: {
    measure: "results-schools/reading4",
    category: "",
    what: "Fourth-grade reading score",
    unit: "score",
  },
  math8: { measure: "results-schools/math8", category: "", what: "Eighth-grade math score", unit: "score" },
  "violent-crime": (p) => ({
    measure:
      "results-crime/" +
      (p.kind === "state" ? "estimated" : p.kind === "county" ? "county_police" : "police") +
      "_violent",
    category: "",
    what: "Violent crimes reported to police",
    unit: "count",
  }),
  "property-crime": (p) => ({
    measure:
      "results-crime/" +
      (p.kind === "state" ? "estimated" : p.kind === "county" ? "county_police" : "police") +
      "_property",
    category: "",
    what: "Property crimes reported to police",
    unit: "count",
  }),
};
const show = (v: number, unit: Track["unit"]) =>
  unit === "usd"
    ? Math.abs(v) >= 1e6
      ? "$" + (v / 1e6).toLocaleString("en-US", { maximumFractionDigits: v >= 1e8 ? 0 : 2 }) + " million"
      : dollars(v)
    : v.toLocaleString("en-US", { maximumFractionDigits: 1 }) + (unit === "percent" ? "%" : "");
const label = (period: string) => period.replace("FY", "");

export const asksChange = (question: string) =>
  /\b(?:go(?:es|ing|ne)? (?:up|down)|went (?:up|down)|ris(?:e|es|ing|en)|rose|fall(?:s|ing|en)?|fell|drop(?:s|ped|ping)?|increas\w*|decreas\w*|grow\w*|grew|shr[iau]nk\w*|chang\w*|used to|(?:more|less|fewer|higher|lower)\b.*\bthan (?:before|last year|(?:it|they|we) (?:was|were|did)|(?:in )?(?:19|20)\d\d|\w+ years ago)|(?:more|less|fewer|higher|lower)(?: \w+){0,3} this year|(?:spending|paying|collecting|borrowing|hiring) (?:\w+ )?(?:more|less|fewer)\b(?!.*\bthan\b)|(?:more or (?:less|fewer))|(?:are|is) (?:more|fewer) (?:people|students|kids|crimes?)\b|(?:gain|los)ing (?:\w+ )?(?:people|students|kids|pupils|children|residents)|fewer (?:students|kids|pupils|children|people)|since (?:19|20)\d\d|trend\w*|getting (?:better|worse|bigger|smaller)|(?:last|past) (?:couple|few|\w+) (?:of )?years|over (?:the years|time))\b/i.test(
    question,
  );

/** The first and the last year of what a question is about, for one place, and the years between that can stand beside
    them. A year that is counted another way, or that the publisher doubts, is left out or kept apart. */
export async function overTime(env: Databases, place: One, question: string) {
  // "Are the county's schools growing" is about students, not about everybody who lives there.
  const [subject] = subjectsFor(
    question,
    schooling(question) && place.kind !== "state" ? "school" : place.kind,
  ).filter((s) => tracks[s.id]);
  const found = subject && !unsure(subject.id, place.kind) && tracks[subject.id];
  if (!found) return;
  const track = typeof found === "function" ? found(place) : found;
  const id = "us/" + track.measure;
  // A county can keep its schools under the system's own name.
  const system =
    track.measure.includes("-schools/") && !["school", "state"].includes(place.kind)
      ? await studentsOf(env.DB_us, place)
      : undefined;
  const category = system?.schools ?? track.category;
  const [figures, notes] = await env.DB_us.batch<{
    period: string;
    value: number;
    status: string;
    kind: string;
    note: string;
  }>([
    env.DB_us.prepare(
      "SELECT f.period,f.value,f.status FROM figures f WHERE f.place=? AND f.measure=(SELECT pk FROM measures WHERE id=?) AND f.category=? AND f.period_type<>'month' ORDER BY f.period",
    ).bind(place.pk, id, category),
    env.DB_us.prepare(
      `SELECT n.period,n.kind,n.note FROM notes n WHERE (n.place=?1 OR n.place=(SELECT pk FROM places WHERE id='us') AND n.kind='series_break')
        AND (n.measure=(SELECT pk FROM measures WHERE id=?2) AND n.category=?3 AND n.kind IN ('series_break','likely_error','partial','contradicts')
          OR n.kind='jumps' AND ?2 LIKE 'us/spending-governments/%')`,
    ).bind(place.pk, id, category),
  ]);
  // An estimate of the Census Bureau describes places like this one, so no change can start or end there.
  const estimates = figures.results.filter((f) => filledIn({ measure: track.measure, status: f.status }));
  const left = new Map([
    ...estimates.map((f) => [f.period, "The Census Bureau estimated most of this number itself."] as const),
    ...notes.results.filter((n) => n.kind !== "series_break").map((n) => [n.period, n.note] as const),
    ...figures.results.flatMap((f) => {
      const cut = cutYear(place.id, id, f.period, f.value);
      return cut ? [[f.period, cutSays(cut, place.name)] as const] : [];
    }),
  ]);
  const asked = question.match(/\bsince ((?:19|20)\d\d)\b/)?.[1];
  let points = figures.results.filter((f) => !left.has(f.period));
  // Nothing before the newest change in how it is counted can stand beside what came after.
  const breaks = notes.results.filter((n) => n.kind === "series_break").map((n) => n.period);
  if (track.measure === "services-schools/students" && recounted(place.state)) breaks.push("2020-21");
  const anew = crosses(place.id, track.measure, points.map((p) => p.period));
  if (anew) breaks.push(anew.from);
  const from = breaks.sort().at(-1);
  const before = from ? points.filter((p) => p.period < from) : [];
  if (from) points = points.filter((p) => p.period >= from);
  if (asked) points = points.filter((p) => label(p.period).slice(0, 4) >= asked);
  if (points.length < 2 && before.length) {
    const last = points.at(-1);
    const first = before[0];
    if (!last) return;
    return {
      what: track.what,
      say: `${track.what} in ${system?.name ?? place.name}: ${show(first.value, track.unit)} in ${label(first.period)} and ${show(last.value, track.unit)} in ${label(last.period)}. Don't work out a change from these two, because it was counted another way in between.`,
      why: notes.results.find((n) => n.period === from)?.note ?? anew?.why,
      years: [...before, ...points].map((p) => ({ period: p.period, value: p.value })),
      source: { measure_id: id, category },
    };
  }
  if (points.length < 2) return;
  const [first, last] = [points[0], points.at(-1)!];
  const change = (100 * (last.value - first.value)) / Math.abs(first.value);
  const many = track.unit === "count" || track.unit === "usd";
  const moved =
    !first.value || Math.abs(change) < 0.5
      ? "about the same"
      : many
        ? `${Math.abs(change).toFixed(0)}% ${change > 0 ? "more" : track.unit === "usd" ? "less" : "fewer"}`
        : change > 0
          ? "higher"
          : "lower";
  return {
    what: track.what,
    say: `${track.what} in ${system?.name ?? place.name}: ${show(first.value, track.unit)} in ${label(first.period)} and ${show(last.value, track.unit)} in ${label(last.period)}. That is ${moved}.${
      many && Math.max(first.value, last.value) < 50 && track.unit === "count"
        ? " These are small numbers, so a few more or fewer change them a lot."
        : ""
    }${track.unit === "usd" ? " Inflation is not taken out." : ""}`,
    years: points.slice(-12).map((p) => ({ period: p.period, value: p.value })),
    ...(before.length && {
      earlier: {
        why_not: notes.results.find((n) => n.period === from)?.note ?? anew?.why ?? "Counted another way before.",
        years: before.slice(-3).map((p) => ({ period: p.period, value: p.value })),
      },
    }),
    ...(left.size && { left_out: [...left].map(([period, why]) => ({ period, why })) }),
    source: { measure_id: id, category },
  };
}
