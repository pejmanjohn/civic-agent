import about from "../../records/about.json" with { type: "json" };
import audits from "../../records/audits.json" with { type: "json" };
import budget from "../../records/budget.json" with { type: "json" };
import elections from "../../records/elections.json" with { type: "json" };
import laws from "../../records/laws.json" with { type: "json" };
import lawsuits from "../../records/lawsuits.json" with { type: "json" };
import meetings from "../../records/meetings.json" with { type: "json" };
import officials from "../../records/officials.json" with { type: "json" };
import payments from "../../records/payments.json" with { type: "json" };
import results from "../../records/results.json" with { type: "json" };
import services from "../../records/services.json" with { type: "json" };
import spending from "../../records/spending.json" with { type: "json" };
import taxes from "../../records/taxes.json" with { type: "json" };
import topics from "../../records/topics.json" with { type: "json" };

const definitions = [
  about,
  audits,
  budget,
  elections,
  laws,
  lawsuits,
  meetings,
  officials,
  payments,
  results,
  services,
  spending,
  taxes,
];
export const vocabulary = new Set(topics);
const terms = new Map<string, Set<string>>();
for (const record of definitions) {
  const words =
    [
      record.name,
      record.question,
      ...record.opens,
      ...Object.values<{ id: string; label: string }>(record.measures ?? {}).flatMap((m) => [m.id, m.label]),
    ]
      .join(" ")
      .toLowerCase()
      .match(/[a-z]+/g) ?? [];
  for (const word of words) {
    vocabulary.add(word);
    if (!terms.has(word)) terms.set(word, new Set());
    terms.get(word)!.add(record.id);
  }
}

export function recordFor(words: string[]) {
  const scores = new Map<string, number>();
  for (const w of new Set(words)) {
    const matches = terms.get(w);
    if (!matches || matches.size > 3) continue;
    for (const rec of matches) scores.set(rec, (scores.get(rec) ?? 0) + 1 / matches.size);
  }
  const [best, second] = [...scores].sort((a, b) => b[1] - a[1]);
  return best && best[1] !== second?.[1] ? best[0] : undefined;
}
