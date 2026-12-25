import { compareAnything, type Asked, type Extra } from "./compare.ts";
import type { Databases } from "./data";
import { straight, subjectOf, holding, tell, type Straight } from "./straight.ts";
import { normalize } from "./lookup.ts";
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
  if (!own?.is.measure_id) return result;
  const [first] =
    (result.compared as { source?: { measure_id: string; period: string } }[] | undefined) ?? [];
  const same = first?.source?.measure_id === own.is.measure_id && first.source.period === own.is.period;
  return {
    ...result,
    summary: same
      ? result.summary
      : `${own.question} ${own.say.replaceAll("**", "")} ${first ? "Beside others: " : ""}${result.summary}`,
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
