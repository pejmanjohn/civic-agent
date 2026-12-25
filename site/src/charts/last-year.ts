/* The last year a chart shows, from its title and the names of its points: 2025 from "2020 to 2025", 2026 from "2025-26".
   A year something is measured from, as in "since 2015", is not the last one. Undefined when nothing names the last. */
import type { Chart } from './types.ts';

const START = /\b(?:since|after|before|than in|compared with|as in)\s+(?:[A-Z][a-z]+ )?(?:FY)?\d{4}(?:-\d\d)?(?! (?:to|through|and)\b)/gi;
const YEAR = /(?<![\d,.$])(?:FY)?((?:19|20)\d\d)(?:-(\d\d))?(?![\d%]|[,.]\d)/g;
export function lastYear({ title, series }: Pick<Chart, 'title' | 'series'>): number | undefined {
  const years = [title.replace(START, ''), ...series.flatMap((s) => [s.name, ...s.points.map((p) => p.label)])].flatMap((t) => [...t.matchAll(YEAR)].map(([, year, end]) => (end ? Number(year.slice(0, 2) + end) : Number(year))));
  return years.length ? Math.max(...years) : undefined;
}
