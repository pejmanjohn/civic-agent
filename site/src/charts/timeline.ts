/* Periods in order, with the missing ones kept, so a chart can leave a gap where there is no figure.
   No DOM and no Node here. */
import type { Point } from './types.ts';

/* "2015", "FY2015", "June 2026", "2025-26" (a school year) and "2025-27" (a two-year budget). */
const PERIOD = /^(FY|[A-Z][a-z]+ )?(\d{4})(?:-(\d{2}))?$/;
interface Read { before: string; year: number; length: number }
function read(label: string): Read | undefined {
  const m = label.match(PERIOD);
  return m ? { before: m[1] ?? '', year: Number(m[2]), length: m[3] ? (Number(m[3]) - (Number(m[2]) % 100) + 100) % 100 : 0 } : undefined;
}
const write = (r: Read, year: number) => `${r.before}${year}${r.length ? `-${String((year + r.length) % 100).padStart(2, '0')}` : ''}`;

/** Every period from the first label to the last. Years nobody has a figure for are filled in when the
    others come at a steady pace. Labels that are not years stay as they are, in their own order. */
export function periodsOf(labels: string[]): string[] {
  const names = [...new Set(labels)], all = names.map(read), first = all[0];
  if (names.length < 2 || !first || all.some((r) => !r || r.before !== first.before || r.length !== first.length)) return names;
  const years = all.map((r) => r!.year).sort((a, b) => a - b), step = Math.min(...years.slice(1).map((y, i) => y - years[i]));
  if (years.some((y) => (y - years[0]) % step)) return years.map((y) => write(first, y));
  return Array.from({ length: (years.at(-1)! - years[0]) / step + 1 }, (_, i) => write(first, years[0] + i * step));
}

/** The points of one line, split wherever a period is missing. A count made every second year has none
    missing, so its points stay joined. */
export function runs<P extends Pick<Point, 'label'>>(points: P[], periods: string[]): P[][] {
  const at = points.map((p) => periods.indexOf(p.label)), steps = at.slice(1).map((n, i) => n - at[i]);
  const usual = steps.length > 1 ? Math.min(...steps) : 1, out: P[][] = [];
  points.forEach((p, i) => { if (!i || steps[i - 1] > usual) out.push([p]); else out.at(-1)!.push(p); });
  return out;
}

/** Whether a period has not happened yet. */
export const isAhead = (chart: { forecast?: { from: string } }, label: string, periods: string[]) => {
  if (!chart.forecast) return false;
  const from = periods.indexOf(chart.forecast.from);
  if (from < 0) throw new Error(`The forecast starts in ${chart.forecast.from}, which is not on the chart`);
  return periods.indexOf(label) >= from;
};
