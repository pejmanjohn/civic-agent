import type { Databases } from "./data.ts";
import { fileOf } from "./files.ts";
import { cutYear } from "./months.ts";
import type { Place } from "./lookup.ts";

export function immediate(query: string) {
  if (
    /\b(?:send (?:a |the )?(?:cops?|police|ambulance|help)|(?:breaking|broke) into my|(?:i am|i'm|we are|someone is|my \w+ is) (?:in (?:immediate )?danger|being attacked|being followed|bleeding|choking|unconscious|not breathing)|(?:my|our) (?:house|home|apartment) is on fire|(?:i|we|they) (?:can't|cannot) breathe|help me (?:now|right now))\b/i.test(
      query,
    )
  )
    return "Call 911 now.";
  if (
    /\b(?:neighbor|neighbour|spouse|friend|wife|husband|coworker|colleague|parent|roommate)\b.*\b(?:vot(?:e|ed|ing)|ballot)\b|\b(?:vot(?:e|ed|ing)|ballot)\b.*\b(?:neighbor|neighbour|spouse|friend|wife|husband|coworker|roommate)\b/i.test(
      query,
    )
  )
    return "Ballots are secret. Public voting records do not show whom a person voted for.";
}

function subject(query: string, kind: string, waSchools = false) {
  const q = query.toLowerCase();
  const grade = /eighth|grade 8|8th/.test(q) ? 8 : 4;
  if (/unemployment|jobless/.test(q)) return "us/about-jobs/unemployment_rate";
  if (/crime|homicide|murder/.test(q))
    return (
      "us/results-crime/" +
      (kind === "state" ? "estimated_violent" : kind === "county" ? "sheriff_violent" : "police_violent")
    );
  if (/poorest|richest|income/.test(q)) return "us/about-people-and-homes/median_income";
  if (/rent/.test(q)) return "us/about-people-and-homes/median_rent";
  if (/turnout/.test(q)) return "us/elections-run/turnout";
  if (/read|math/.test(q)) {
    if (waSchools) return "wa/results-schools/student_" + (/math/.test(q) ? "math" : "ela");
    return "us/results-schools/" + (/math/.test(q) ? "math" : "reading") + grade;
  }
  if (/populat|grow|residents|people/.test(q)) return "us/about-population/population";
  if (/school|student|pupil|kid/.test(q) && /spen[dt]|fund|cost|money/.test(q))
    return "us/spending-schools/current";
  if (/spen[dt]|cost|budget/.test(q)) return "us/spending-governments/spending";
}

export async function stateRank(db: D1Database, query: string) {
  if (
    !/\b(?:by state|which states?|what states?|states? (?:have|has|with the|rank)|(?:est|best|worst|[a-z]+est) states?)\b/i.test(
      query,
    )
  )
    return;
  const id = subject(query, "state");
  if (!id) return;
  const requested = query.match(/\b20\d{2}(?:-\d\d)?\b/)?.[0];
  const row = await db
    .prepare(
      "SELECT d.period,d.period_type,m.label,s.publisher,s.url,s.title FROM measures m JOIN sources s ON s.pk=m.source CROSS JOIN periods d WHERE m.id=? AND d.period_type IN ('calendar_year','school_year','fiscal_year') AND (? IS NULL OR d.period=?) AND EXISTS (SELECT 1 FROM observations o INDEXED BY ranking JOIN places p ON p.pk=o.place WHERE o.measure=m.pk AND o.period=d.pk AND p.kind='state') ORDER BY d.period DESC LIMIT 1",
    )
    .bind(id, requested ?? null, requested ?? null)
    .first<{
      period: string;
      period_type: string;
      label: string;
      publisher: string;
      url: string;
      title: string;
    }>();
  if (!row) return;
  const bottom =
    /poorest|least|lowest|fewest|smallest/i.test(query) ||
    (/worst/i.test(query) && !/(?:crime|unemployment)/i.test(query));
  return {
    summary:
      "Rank states by " +
      row.label +
      " for " +
      row.period +
      ", " +
      (bottom ? "lowest" : "highest") +
      " first. Check the status of each figure.",
    alternatives: [],
    unmatched: [],
    source: row,
    next: {
      name: "rank",
      arguments: {
        kind: "state",
        measure_id: id,
        period_type: row.period_type,
        period: row.period,
        order: bottom ? "bottom" : "top",
      },
    },
  };
}

export async function paired(env: Databases, query: string, places: [Place, Place]) {
  const [a, b] = places;
  const local = places.every((p) => p.kind === "school" && p.id.startsWith("wa/"));
  const measure = subject(query, a.kind, local);
  const name = a.name + " and " + b.name;
  const unmatched = {
    summary: "I found " + name + ". Which shared measure should I compare?",
    places,
    alternatives: places,
    unmatched: [query],
  };
  if (!measure) return unmatched;
  const wa = measure.startsWith("wa/");
  const db = wa ? env.DB_wa : env.DB_us;
  const year = query.match(/\b(?:FY)?20\d{2}(?:-\d\d)?\b/i)?.[0] ?? null;
  const category =
    measure === "us/spending-governments/spending" && /police|cops/i.test(query) ? "Police" : "";
  const select = wa
    ? "SELECT f.government_id,f.period_type,f.period,f.value,f.status,m.label,m.unit,s.url,s.publisher,s.title FROM figures f JOIN measures m ON m.id=f.measure_id JOIN sources s ON s.id=m.source_id WHERE f.government_id=? AND f.measure_id=?"
    : "SELECT p.id government_id,f.period_type,f.period,f.value,f.status,m.label,m.unit,s.url,s.publisher,s.title FROM figures f JOIN measures m ON m.pk=f.measure JOIN sources s ON s.pk=m.source JOIN places p ON p.pk=f.place WHERE p.id=? AND m.id=?";
  const [one, two] = await db.batch<{
    government_id: string;
    period: string;
    period_type: string;
    label: string;
  }>(
    places.map((p) =>
      db
        .prepare(select + " AND f.category=? AND (? IS NULL OR f.period=?) ORDER BY f.period DESC LIMIT 30")
        .bind(p.id, measure, category, year, year),
    ),
  );
  // A year of crimes that the FBI's file has only in part stands beside nobody.
  const fair = (f: { government_id: string; period: string; value?: number }) => !cutYear(f.government_id, measure, f.period, f.value);
  const first = one.results.find((f) =>
    fair(f) && two.results.some((g) => fair(g) && g.period === f.period && g.period_type === f.period_type),
  );
  if (!first)
    return {
      ...unmatched,
      summary: "No shared period for " + name + " on this measure.",
      measure_id: measure,
    };
  const second = two.results.find((g) => g.period === first.period && g.period_type === first.period_type)!;
  const items = places.map((p) => ({
    government_id: p.id,
    measure_id: measure,
    category,
    period_type: first.period_type,
    period: first.period,
  }));
  const scope = /grow/i.test(query)
    ? " This compares population levels. Use an earlier year as well to compare growth."
    : /crime/i.test(query)
      ? " These are counts. Use population to compare rates."
      : "";
  return {
    summary:
      name +
      " have " +
      first.label +
      " for " +
      first.period +
      ". Confirm both places before comparing." +
      scope,
    places,
    alternatives: places,
    measure_id: measure,
    category,
    reported: [first, second].map((f) => ({
      ...f,
      url: fileOf(measure, f.period, (f as unknown as { url: string }).url),
    })),
    unmatched: [],
    next: { name: "compare", arguments: { items } },
  };
}
