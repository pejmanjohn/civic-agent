import { inNewWords } from "./new-words.ts";
import { z } from "zod";
import { answerAt } from "./answer.ts";
import { publicBase } from "./config.ts";
import { key, UserError } from "./figures.ts";
import { findData } from "./find.ts";
import { findAnswers, readPlace } from "./place.ts";
import type { Is } from "./straight.ts";
import { congress } from "./congress.ts";
import { legislature } from "./legislature.ts";
import { figure } from "./national.ts";
import { countryDocument } from "./country.ts";
import { citedCouncil, councilText } from "./council-answer.ts";
import type { Databases } from "./data.ts";
import type { Visit } from "./help.ts";
import { pages } from "./routes.ts";
import { taxId, taxRules } from "./taxes.ts";
import { nothing } from "./steady.ts";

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

type Cited = { id: string; question: string; answer: string; page: string; here?: string; inputs?: object[] };
const cite = (a: Cited) => ({
  id: a.id,
  title: a.question,
  question: a.question,
  url: a.page,
  answer: a.here ?? a.answer,
  inputs: a.inputs as z.infer<typeof listOutput>["results"][number]["inputs"],
});

export async function searchFigures(db: Databases, query: string, visit: Visit) {
  const council = await citedCouncil(db, query);
  if (council) return { results: council };
  const [data, found] = await Promise.all([
    findAnswers(db, query, visit),
    // The same figure as find_data comes first here, too.
    findData(db, query, visit).catch((error) => nothing(error) ?? {}) as Promise<{
      meaning?: Is;
      question?: string;
      answer_page?: string;
      not_here?: string;
      summary?: string;
      tax_rules?: { id: string };
    }>,
  ]);
  const { meaning: is } = found;
  const first =
    is?.measure_id && is.period && is.period_type && !is.place.includes("|") && is.asks !== "list"
      ? {
          id: JSON.stringify({
            government_id: is.place,
            measure_id: is.measure_id,
            period_type: is.period_type,
            period: is.period,
            category: is.category ?? "",
          }),
          title: [is.place, found.question ?? is.covers, is.category, is.period].filter(Boolean).join(" · "),
          url: found.answer_page ?? pages.government(is.place),
        }
      : undefined;
  if ("look_up" in data) {
    const { look_up } = data;
    const [kind, title, page] =
      "state_legislators" in look_up
        ? ["legislature:", "State legislature: ", look_up.state_legislators || "https://civic.sh"]
        : ["congress:", "Congress: ", look_up.house_member];
    return {
      results: [
        {
          id: kind + query,
          title: title + query,
          answer: data.summary,
          url: ("votes" in data && data.votes?.[0]?.url) || page,
        },
      ],
    };
  }
  if (found.tax_rules)
    return {
      results: [
        {
          id: found.tax_rules.id,
          title: found.question!,
          answer: found.summary,
          url: found.answer_page!,
        },
      ],
    };
  const answers = [
    ...("answer" in data && data.answer ? [data.answer] : []),
    ...("country_answer" in data ? [data.country_answer] : []),
  ].map(cite);
  if (!("place" in data))
    return {
      results: [
        ...answers,
        ...(("alternatives" in data && data.alternatives) || []).map((p) => ({
          id: "place:" + p.id,
          title: p.name,
          url: pages.government(p.id),
        })),
      ],
    };
  const results = [
    ...answers,
    ...(first ? [first] : []),
    ...(!answers.length && !data.figures?.length && !first
      ? [
          {
            id: "place:" + data.place.id,
            title: found.not_here ? found.summary! : data.not_here ? data.summary : data.place.name,
            url: data.place.page,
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
  ];
  return { results: results.filter((r, i, all) => all.findIndex((o) => o.id === r.id) === i) };
}

/** The lists that a long answer hands out in pieces. */
const parts = ["body", "outside", "notes"] as const;
type Part = (typeof parts)[number];

export async function fetchFigure(db: Databases, id: string, analysis: () => Promise<boolean>) {
  if (id.startsWith(publicBase + "/")) {
    const page = await answerAt(db, id.slice(publicBase.length), analysis);
    if (page === "busy") throw new UserError("Analysis rate limit reached. Retry in one minute.");
    if (!page) throw new UserError("Unknown answer page. Use answer_page from find_data or an id from search.");
    const { more, draw, picture, near, ...answer } = page;
    return { id, title: page.question, url: id, text: JSON.stringify(answer) };
  }
  if (id.startsWith("congress:")) {
    const said = await congress(db.DB_us, id.slice(9));
    if (!said) throw new UserError("Unknown answer. Use the exact id from search.");
    return {
      id,
      title: "Congress: " + id.slice(9),
      url: ("votes" in said && said.votes?.[0]?.url) || said.look_up.house_member,
      text: JSON.stringify(said),
    };
  }
  if (id.startsWith("taxes:")) {
    const { place, asked } = taxId(id);
    const { place: p } = await readPlace(db, place);
    const said = await taxRules(db, p, p.state_name ?? p.name, asked);
    if (!said) throw new UserError("Unknown answer. Use the exact id from search.");
    return { id, title: "Tax rules: " + p.name, url: said.page, text: JSON.stringify(said) };
  }
  if (id.startsWith("council:")) {
    const said = await councilText(db, id);
    if (!said) throw new UserError("Unknown answer. Use the exact id from search.");
    return said;
  }
  if (id.startsWith("legislature:")) {
    const said = await legislature(db, id.slice(12));
    if (!said) throw new UserError("Unknown answer. Use the exact id from search.");
    return {
      id,
      title: "State legislature: " + id.slice(12),
      url: said.look_up.state_legislators || "https://civic.sh",
      text: JSON.stringify(said),
    };
  }
  if (id.startsWith("place:")) {
    const report = await readPlace(db, id.slice(6));
    return { id, title: report.place.name, url: report.place.page, text: JSON.stringify(report) };
  }
  if (id.startsWith("answer:")) {
    const [, slug = "", part, number] = id.split(":");
    if (slug.startsWith("us/")) return { id, ...(await countryDocument(db, slug, part, number)) };
    const row = await db.DB_wa.prepare("SELECT document,body,outside,notes FROM answers WHERE slug=?")
      .bind(slug)
      .first<{ document: string } & Record<Part, string | null>>();
    const pieces = parts.includes(part as Part) ? row?.[part as Part] : null;
    const piece = pieces ? (JSON.parse(inNewWords(pieces)) as unknown[][])[Number(number) - 1] : undefined;
    if (!row || (part !== undefined && !piece))
      throw new UserError("Unknown answer. Use the exact id from search.");
    const { summary, ...detail } = JSON.parse(inNewWords(row.document));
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
      "Use the exact id returned by search, or answer.id or answer_page from find_data.",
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
