import { compareAnything, type Asked, type Extra } from "./compare.ts";
import type { Databases } from "./data";
import { withMeaning, ofState } from "./find.ts";
import { ownFigure } from "./own-file.ts";
import { straight, subjectOf, holding, tell, type Straight } from "./straight.ts";
import { locate, normalize } from "./lookup.ts";
import { subjects } from "./subjects.ts";
import { plainly } from "./wording.ts";

/** compare for a place and a question: its own newest number first, the same one that find_data gives, and then how it stands
    beside others, which can only use a year that enough of them have. */
export async function changeAnything(env: Databases, asked: Asked, extra?: Extra) {
  const names = [asked.place, ...(asked.with ?? [])].filter((x): x is string => !!x);
  const words = new Set(names.flatMap((n) => normalize(n).split(" ")));
  const meant = asked.question
    ? subjectOf(plainly(asked.question, words), names.map(normalize), asked.kind ?? "city")
    : undefined;
  const topic = meant?.topic;
  // What the law says has no middle to stand beside. Each place that was named gets its own answer.
  if (topic?.law) {
    const all = await Promise.all(
      names.map(async (name) => {
        const [p] = (await locate(env.DB_us, name)).places;
        const { b } = p ? await holding(env, p.id, topic) : { b: undefined };
        return b && tell(b, topic, "level");
      }),
    );
    const [first, ...rest] = all.filter((t) => !!t);
    if (first)
      return {
        summary: [first, ...rest]
          .map((t) => [t.question, t.say.replaceAll("**", ""), t.line].filter(Boolean).join(" "))
          .join(" "),
        meaning: first.is,
        ...(rest.length && { others: rest.map((t) => t.is) }),
      };
  }
  const only = topic?.subject ? subjects.filter((s) => s.id === topic.subject) : undefined;
  // Something narrower than we hold has no number to set beside others.
  const narrow = meant?.no || meant?.leftover.length;
  const result = (await compareAnything(env, asked, extra, narrow ? undefined : only)) as Record<
    string,
    unknown
  > & { summary: string };
  const place = (result.place as { id: string } | undefined)?.id;
  if (!place || !topic || narrow) return result;
  const { b } = await holding(env, place, topic);
  const own = b && tell(b, topic, "level");
  // Where the national file has nothing, or a hole, the state's own file can have it. find_data says the same number.
  const state = b && (!own || own.lacks) ? await ofState(env, asked.question ?? "", b, topic) : undefined;
  if (state) return { ...result, ...state, summary: `${state.summary} ${result.summary}` };
  if (!own && b) {
    // Only the place's own file has it, so there is nothing to stand beside.
    const theirs = await ownFigure(env, b, { id: topic.id, record: topic.record });
    const { summary, meaning } = theirs ? withMeaning(theirs.found) : {};
    return meaning ? { ...result, summary: `${summary} ${result.summary}`, meaning } : result;
  }
  if (!own?.is.measure_id) return result;
  const [first] =
    (result.compared as { source?: { measure_id: string; period: string } }[] | undefined) ?? [];
  const same = first?.source?.measure_id === own.is.measure_id && first.source.period === own.is.period;
  return {
    ...result,
    summary: same
      ? result.summary
      : `${own.question} ${[own.instead, own.word, own.say.replaceAll("**", "")].filter(Boolean).join(" ")} ${first ? "Beside others: " : ""}${result.summary}`,
    meaning: own.is,
    ...(!same &&
      first && {
        why_two_numbers:
          "Its own number is the newest. The comparison uses a file and a year that enough other places are in.",
      }),
  };
}
export type { Straight };
export { straight };
