import { fewAmong, onlyTheFew, theFew } from "./book.ts";
import { defined, told as toldOf } from "./unsure.ts";
import { z } from "zod";
import { notOfOne, PAY, STAFF, unsaid } from "./alone.ts";
import { cutNote, cutSays, cutYear, mayBeCut } from "./months.ts";
import { HELD_BACK, heldRow } from "./corrected.ts";
import type { Databases } from "./data.ts";
import { database } from "./data.ts";
import { comparison, lookup, compare, getFigures, UserError } from "./figures.ts";
import { parishOf, policeCount, servesOthers, wholeParish, whyNot } from "./parish.ts";
import { pages } from "./routes.ts";
import { nearest } from "./suggestions.ts";
import { invalidPeriod, prohibitedBreak, recounted } from "./comparability.ts";
import { nationalSQL, changeWarning } from "./place.ts";
import { knownBy, untested } from "./water.ts";
import { heldYears } from "./years.ts";
import { sameBorders } from "./borders.ts";

/** A change in how the whole country is counted is noted once, on the United States. Its other notes are about its own total. */
export const everywhere =
  "(n.place=p.pk OR n.place=(SELECT pk FROM places WHERE id='us') AND n.kind='series_break')";

// Use the July 1 count nearest the middle of the reporting year, as in engine/national.py.
export function populationSQL(through: string, measure = "") {
  const year = "(CAST(substr(" + through + ",1,4) AS INTEGER)-(substr(" + through + ",6,2)<'06'))";
  const parishes = Object.keys(wholeParish).filter((id) => parishOf(id, measure));
  const own = parishes.length ? ` AND p.id NOT IN (${parishes.map((id) => `'${id}'`).join()})` : "";
  const police = policeCount.test(measure)
    ? ` AND NOT EXISTS (SELECT 1 FROM notes c WHERE c.place=p.pk AND c.measure=(SELECT pk FROM measures WHERE id='${measure}') AND c.kind='context' AND ${servesOthers("c.note")})`
    : "";
  return `(SELECT json_object('value',n.value,'period',n.period,'status',n.status,'distance',min(abs(cast(n.period as integer)-${year})))
    FROM figures n WHERE n.place=p.pk AND n.measure=(SELECT pk FROM measures WHERE id='us/about-population/population')
    AND n.category=''${own}${police} AND n.period BETWEEN CAST(${year}-2 AS TEXT) AND CAST(${year}+2 AS TEXT)
    HAVING count(*)>0 AND ${sameBorders("n.place", "n.period")})`;
}

export function checkResident(unit: string, id: string) {
  if (
    ["percent", "rate", "ratio", "index", "minutes"].includes(unit) ||
    /_rate$|_per_|about-people|spending-schools|about-jobs/.test(id)
  )
    throw new UserError("This is not a total. Omit per to read the published unit.");
}

/** Whether the FBI's file has this year of crimes only in part. Of murders alone, the whole count says which file it is. */
export async function cutOf(db: D1Database, id: string, measure: string, category: string, period: string, value: number) {
  if (!mayBeCut(id, measure, period)) return;
  const whole = category
    ? await db
        .prepare(
          "SELECT value FROM figures WHERE place=(SELECT pk FROM places WHERE id=?) AND measure=(SELECT pk FROM measures WHERE id=?) AND category='' AND period=?",
        )
        .bind(id, measure, period)
        .first<number>("value")
    : value;
  return cutYear(id, measure, period, whole ?? undefined);
}

type Lookup = z.infer<typeof lookup>;
export async function figure(env: Databases, k: Lookup) {
  if (!k.measure_id.startsWith("us/")) return getFigures(database(env, k.government_id), k);
  if (k.per === "student" || k.inflation || k.keep_up)
    throw new UserError("National figures use the published unit. Omit per, inflation and keep_up.");
  if (k.measure_id === PAY) {
    const { results } = await env.DB_us.prepare(
      `SELECT (SELECT id FROM measures WHERE pk=f.measure) id,f.value FROM figures f WHERE f.place=(SELECT pk FROM places WHERE id=?)
      AND f.measure IN (SELECT pk FROM measures WHERE id IN (?,?)) AND f.category=? AND f.period=?`,
    )
      .bind(k.government_id, PAY, STAFF, k.category, k.period)
      .all<{ id: string; value: number }>();
    const people = results.find((r) => r.id === STAFF)?.value;
    if (people && (people <= 1 || !results.some((r) => r.id === PAY)))
      throw new UserError(`${unsaid(people, k.period)} How many work there is in ${STAFF}.`);
  }
  const rows = await env.DB_us.prepare(
    nationalSQL +
      ` WHERE f.place=(SELECT pk FROM places WHERE id=?) AND m.id=? AND f.category=? AND f.period=? AND (? IS NULL OR f.period_type=?) LIMIT 2`,
  )
    .bind(k.government_id, k.measure_id, k.category, k.period, k.period_type ?? null, k.period_type ?? null)
    .all();
  if (rows.results.length !== 1) {
    // The number is here for other years: say which ones, not only the first and the last.
    const { results: held } = await env.DB_us.prepare(
      `SELECT f.period,f.period_type FROM figures f WHERE f.place=(SELECT pk FROM places WHERE id=?)
      AND f.measure=(SELECT pk FROM measures WHERE id=?) AND f.category=? AND (? IS NULL OR f.period_type=?)${notOfOne(k.measure_id, "f")} ORDER BY f.through`,
    )
      .bind(k.government_id, k.measure_id, k.category, k.period_type ?? null, k.period_type ?? null)
      .all<{ period: string; period_type: string }>();
    if (held.length && !held.some((f) => f.period === k.period))
      throw new UserError(
        // The years and no amounts: each of them has its own caution, and this is an error.
        `We don't have ${k.period} here. We have ${heldYears(held.map((f) => f.period))}. The newest: ${JSON.stringify(held.at(-1))}.` +
          (held.length > 1 ? " For the change between two of these years, use compare." : ""),
      );
    const options = await env.DB_us.prepare(
      `SELECT m.id measure_id,f.category,f.period_type,min(f.period) first,max(f.period) latest
      FROM figures f JOIN measures m ON m.pk=f.measure WHERE f.place=(SELECT pk FROM places WHERE id=?) AND instr(m.id,'/margin_')=0
      GROUP BY f.measure,f.category,f.period_type LIMIT 400`,
    )
      .bind(k.government_id)
      .all<{ measure_id: string; category: string }>();
    const name = (o: { measure_id: string; category: string }) => o.measure_id + " " + o.category;
    const close = nearest(k.measure_id + " " + k.category, options.results.map(name), 5);
    throw new UserError(
      options.results.length
        ? "No number here with exactly that key. The closest: " +
            JSON.stringify(close.map((c) => options.results.find((o) => name(o) === c)))
        : "We hold no national numbers for this place.",
    );
  }
  if (heldRow(k.government_id, rows.results[0] as Parameters<typeof heldRow>[1])) throw new UserError(HELD_BACK);
  const cut = await cutOf(env.DB_us, k.government_id, k.measure_id, k.category, k.period, Number(rows.results[0].value));
  if (cut && k.per) throw new UserError(`${cutSays(cut, "this place")} So there is no rate for the year. Omit per.`);
  let perResident;
  if (k.per) {
    const point = rows.results[0];
    checkResident(String(point.unit), k.measure_id);
    const row = await env.DB_us.prepare(
      `SELECT ${populationSQL("?1", k.measure_id)} AS count FROM places p WHERE id=?2`,
    )
      .bind(point.through || k.period.replace("FY", "") + "-12-31", k.government_id)
      .first<{ count: string }>();
    const count = JSON.parse(row?.count ?? "null");
    const parish = parishOf(k.government_id, k.measure_id);
    if (parish) throw new UserError(`${whyNot("This city", parish)} Omit per.`);
    if (!count?.value)
      throw new UserError(
        policeCount.test(k.measure_id)
          ? "Its police serve a different area than the place itself, or we have no count of its residents for that year. Omit per."
          : "No matching population within two years, or the place's borders have changed since. Omit per.",
      );
    perResident = { per: "resident", count };
  }
  const meta = await env.DB_us.prepare(
    `SELECT p.name,p.kind,p.population,m.definition,m.same_as,s.title,s.retrieved,s.covers,s.leaves_out,
    (SELECT json_object('value',x.value,'period',x.period,'status',x.status) FROM figures x WHERE x.place=p.pk AND x.measure=m.pk AND x.category=? AND x.period_type=? AND x.period<?${notOfOne(k.measure_id, "x")} ORDER BY x.period DESC LIMIT 1) before,
    (SELECT json_group_array(json_object('kind',kind,'note',note)) FROM notes n WHERE ${everywhere} AND measure=m.pk AND category=? AND period=?) source_notes
    FROM measures m JOIN sources s ON s.pk=m.source JOIN places p ON p.id=? WHERE m.id=?`,
  )
    .bind(
      k.category,
      rows.results[0].period_type,
      k.period,
      k.category,
      k.period,
      k.government_id,
      k.measure_id,
    )
    .first<{ kind: string; population: number | null; definition: string; before: string | null; source_notes: string }>();
  const who = { id: k.government_id, kind: meta?.kind ?? "", population: meta?.population };
  // The year before has its own word: confirmed, about, or contradicted. A contradicted one isn't here.
  const { before, population: _, ...about } = meta ?? { before: null, population: null };
  const earlier = JSON.parse(before ?? "null") as { value: number; period: string; status: string } | null;
  // Neither a year that is there in part nor the one before it says anything about the other.
  const old = earlier && !cut && !(await cutOf(env.DB_us, k.government_id, k.measure_id, k.category, earlier.period, earlier.value)) ? earlier : null;
  const was = old && toldOf({ value: old.value, status: old.status }, who, { ...k, period: old.period });
  const previous = was && (was.value ?? (was.about === undefined ? undefined : { about: was.about, careful: was.careful }));
  const point = { ...rows.results[0], unit: String(rows.results[0].unit), value: Number(rows.results[0].value) };
  const { careful, ...number } = toldOf(point, who, k);
  // Its own few schools aren't the schools of the county.
  const county = k.measure_id.includes("-schools/") && who.kind === "county" ? (await fewAmong(env.DB_us, [k.government_id])).get(k.government_id) : undefined;
  const one = perResident && toldOf({ value: point.value, status: String(rows.results[0].status) }, who, k, perResident.count.value);
  const warning =
    [
      cut && cutNote(cut, (meta as { name?: string } | null)?.name ?? "this place"),
      county && onlyTheFew(county),
      one?.careful ?? careful,
      changeWarning(Number(rows.results[0].value), old?.value ?? null),
      await untested(env.DB_us, k.government_id, k.measure_id, k.category, k.period),
    ]
      .filter(Boolean)
      .join(" ") || undefined;
  const { category, unit } = rows.results[0] as { category: string; unit: string };
  return {
    ...number,
    ...about,
    ...(meta && { definition: defined(meta.definition) }),
    ...(old && previous !== undefined && previous !== null && { previous, previous_period: old.period }),
    ...perResident,
    ...(one && {
      per_resident: one.value ?? one.about,
      ...(point.unit === "usd" && one.value !== undefined && { usd_per: one.value }),
    }),
    answers: county ? `only ${theFew(county)}` : cut?.months !== undefined ? `only ${cut.months} of 12 months${category ? `, and only ${category}` : ""}` : inWords(category, k.per, unit),
    warning,
    how_known: await knownBy(env.DB_us, k.government_id, k.measure_id, k.category),
    source_notes: [...JSON.parse(meta?.source_notes ?? "[]"), ...(cut ? [{ kind: "likely_error", note: cutSays(cut, (meta as { name?: string } | null)?.name ?? "this place") }] : [])],
    government_id: k.government_id,
    measure_id: k.measure_id,
    period: k.period,
    category: k.category,
    page: pages.government(k.government_id),
    source_page: rows.results[0].url,
  };
}

/** What a figure is, in words, so that a part is never passed on as the whole. */
export const inWords = (category: string, per?: string, unit = "") =>
  [category ? `only ${category}` : "in all", per && unit === "usd" ? `for each ${per}` : ""]
    .filter(Boolean)
    .join(", ");

export async function comparePlaces(env: Databases, input: z.infer<typeof comparison>) {
  const { items } = input;
  const codes = new Set(items.map((k) => k.government_id.split("/")[0]));
  if (codes.size === 1 && !items.some((k) => k.measure_id.startsWith("us/")))
    return compare(database(env, items[0].government_id), input);
  if (input.per === "student" || input.inflation || input.keep_up)
    throw new UserError("Compare the published units across states. Omit per, inflation and keep_up.");
  const ids = [...new Set(items.map((k) => k.measure_id))];
  if (!(ids.length === 1 && ids[0].startsWith("us/"))) {
    const links = await Promise.all(
      ids.map((id) => {
        const code = id.split("/")[0];
        const table = code === "us" ? "measures" : "measure_links";
        return env[`DB_${code}`]
          ?.prepare("SELECT same_as FROM " + table + " WHERE id=?")
          .bind(id)
          .first<string>("same_as");
      }),
    );
    if (!links[0] || links.some((link) => link !== links[0]))
      throw new UserError(
        "These records have no shared measure. Choose the same national measure or measures with the same same_as.",
      );
  }
  const figures = await Promise.all(items.map((k) => figure(env, { ...k, per: input.per })));
  // A number that nobody has confirmed stands beside no other place. Two years of one place can, each with its caution, and
  // never with one that another count contradicts.
  const places = new Set(items.map((k) => k.government_id)).size;
  for (const [i, k] of items.entries()) {
    const f = figures[i] as { value?: number; about?: number; warning?: string };
    if (k.measure_id.startsWith("us/") && f.value === undefined && (places > 1 || f.about === undefined))
      throw new UserError(`We don’t set these side by side. ${k.government_id}, ${k.period}: ${f.warning}`);
  }
  const recount = recounted(items);
  if (recount)
    throw new UserError(
      recount +
        " Give each number with its year and don't work out a change: " +
        (figures as Record<string, unknown>[])
          .map(
            (f, i) =>
              `${items[i].government_id} ${items[i].period} ${f.value === undefined && f.about !== undefined ? "about " : ""}${Math.round(Number(f.per_resident ?? f.value ?? f.about))}`,
          )
          .join(", ") +
        ".",
    );
  const rows: Record<string, unknown>[] = figures;
  for (const field of ["unit", "basis", "period_type", "category"])
    if (rows.some((f) => f[field] !== rows[0][field]))
      throw new UserError(field + " differs. Choose matching figures.");
  const ends = new Set(rows.map((f) => String(f.through || f.data_through || "").slice(4)).filter(Boolean));
  if (
    rows.some((f) => f.status === "partial") &&
    (ends.size !== 1 || rows.some((f) => f.status !== "partial"))
  )
    throw new UserError("Partial periods must cover the same dates.");
  const warnings = rows.flatMap((r) => (r.warning ? [String(r.warning)] : []));
  const span = items.map((k) => k.period).sort();
  for (const [i, f] of rows.entries()) {
    const problem = invalidPeriod({ ...items[i], status: String(f.status) }, span[0], span.at(-1)!);
    if (problem) throw new UserError(problem);
    for (const { kind, note } of (f.source_notes ?? f.notes ?? []) as { kind: string; note: string }[]) {
      if (kind === "likely_error" || kind === "contradicts" || (kind === "series_break" && prohibitedBreak(note)))
        throw new UserError("This filing cannot be compared. " + note);
      if (kind === "series_break") warnings.push(note);
    }
  }
  if (ends.size > 1) warnings.push("Reporting years end on different dates.");
  if (rows.some((f) => f.status !== "final"))
    warnings.push("Check status. Some figures are estimates or unfinished.");
  return { figures, warnings };
}

const told = [
  "label",
  "definition",
  "title",
  "url",
  "publisher",
  "covers",
  "leaves_out",
  "retrieved",
  "same_as",
  "source_page",
];
/** Says what a measure is and where it comes from once, not beside each of its numbers. */
export function once<T extends { figures: object[] }>(result: T) {
  const figures = result.figures as Record<string, unknown>[];
  const measures: Record<string, Record<string, unknown>> = {};
  for (const f of figures) {
    const about = (measures[String(f.measure_id)] ??= {});
    for (const field of told) if (f[field] !== undefined && f[field] !== "") about[field] ??= f[field];
  }
  return {
    ...result,
    figures: figures.map((f) =>
      Object.fromEntries(
        Object.entries(f).filter(
          ([field, value]) => !told.includes(field) || measures[String(f.measure_id)][field] !== value,
        ),
      ),
    ),
    measures,
  };
}
