import { z } from "zod";
import { key, UserError } from "./figures";
import { findData, readPlace } from "./place";
import { figure } from "./national";
import type { Databases } from "./data";
import type { Visit } from "./help";
import { pages } from "./routes";

const citation = z.object({ id: z.string(), title: z.string(), url: z.string() });
export const listOutput = z.object({
  results: z.array(
    citation.extend({
      question: z.string().optional(),
      answer: z.string().optional(),
      inputs: z
        .array(
          z.union([
            z.object({ measure_id: z.string(), period_type: z.string(), period: z.string() }),
            z.object({ measure_id: z.string(), period_type: z.string(), periods: z.array(z.string()) }),
            z.object({
              table: z.literal("payments"),
              column: z.string(),
              fiscal_year: z.number(),
              period_type: z.string(),
              period: z.string(),
            }),
          ]),
        )
        .optional(),
    }),
  ),
});
export const documentOutput = citation.extend({ text: z.string() });
export const documentInput = z.strictObject({ id: z.string().min(1).max(1600) });

export async function searchFigures(db: Databases, query: string, visit: Visit) {
  const data = await findData(db, query, visit);
  if (!("place" in data))
    return {
      results: (data.alternatives ?? []).map((p) => ({
        id: "place:" + p.id,
        title: p.name,
        url: pages.government(p.id),
      })),
    };
  return {
    results: [
      ...(!data.answer && !data.figures?.length
        ? [
            {
              id: "place:" + data.place.id,
              title: data.not_here ? data.summary : data.place.name,
              url: data.place.page,
            },
          ]
        : []),
      ...(data.answer
        ? [
            {
              id: data.answer.id,
              title: data.answer.question,
              question: data.answer.question,
              url: data.answer.page,
              answer: data.answer.answer,
              inputs: data.answer.inputs,
            },
          ]
        : []),
      ...(data.figures ?? []).map(({ label, basis, status, ...fields }, i) => {
        const k = key.parse(fields);
        return {
          id: JSON.stringify(k),
          title: [k.government_id, label, k.category, k.period, status].filter(Boolean).join(" · "),
          url: data.pages![i],
        };
      }),
      ...data.national.map(({ government_id, measure_id, period_type, period, category, label, status }) => ({
        id: JSON.stringify({ government_id, measure_id, period_type, period, category }),
        title: [government_id, label, category, period, status].filter(Boolean).join(" · "),
        url: data.place.page,
      })),
      ...data.alternatives.map((p) => ({
        id: "place:" + p.id,
        title: p.name + " (" + p.id + ")",
        url: pages.government(p.id),
      })),
    ],
  };
}

/** The lists that a long answer hands out in pieces. */
const parts = ["body", "outside", "notes"] as const;
type Part = (typeof parts)[number];

export async function fetchFigure(db: Databases, id: string) {
  if (id.startsWith("place:")) {
    const report = await readPlace(db, id.slice(6));
    return { id, title: report.place.name, url: report.place.page, text: JSON.stringify(report) };
  }
  if (id.startsWith("answer:")) {
    const [, slug = "", part, number] = id.split(":");
    const row = await db.DB_wa.prepare("SELECT document,body,outside,notes FROM answers WHERE slug=?")
      .bind(slug)
      .first<{ document: string } & Record<Part, string | null>>();
    const pieces = parts.includes(part as Part) ? row?.[part as Part] : null;
    const piece = pieces ? (JSON.parse(pieces) as unknown[][])[Number(number) - 1] : undefined;
    if (!row || (part !== undefined && !piece))
      throw new UserError("Unknown answer. Use the exact id from search.");
    const { summary, ...detail } = JSON.parse(row.document);
    return {
      id,
      title: summary.question,
      url: pages.answer(slug),
      text: JSON.stringify(piece ?? { ...summary, ...detail }),
    };
  }
  let k;
  try {
    k = key.parse(JSON.parse(id));
  } catch {
    throw new UserError(
      "Use the exact id returned by search, not a page URL or source id. For a source, query SELECT * FROM sources WHERE id='wa/budget-operating'. For a school, use find_data with its name.",
    );
  }
  const f = await figure(db, k);
  return {
    id,
    title: [k.government_id, f.measure_id, f.category, f.period].filter(Boolean).join(" · "),
    url: f.page,
    text: JSON.stringify(f),
  };
}
