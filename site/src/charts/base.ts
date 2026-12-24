/* What the chart renderers share. No DOM and no Node here: every renderer is a plain
   function from data to an HTML string, so the same code runs in the build and in the browser. */
import { exact, per, short, shortPeriod } from '../lib/format.ts';
import { measure } from './measure.ts';
import type { Chart, Point } from './types.ts';

export const esc = (text: unknown) =>
  String(text).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]!);

/** Class names, skipping the empty ones. */
export const cls = (...names: (string | false | undefined | null)[]) => names.filter(Boolean).join(' ');

/** A mark's tooltip. The first line is the value, in bold. */
export const tip = (...lines: (string | undefined | false)[]) => ` data-tip="${esc(lines.filter(Boolean).join('|'))}"`;

export const pct = (fraction: number) => +(fraction * 100).toFixed(3) + '%';

/* Charts are drawn once and must fit any width, so positions are percentages and
   anything that depends on pixels is worked out for a few container widths.
   Each width has a letter, used as a class prefix. See charts.css. */
export const TIERS = [
  { key: 's', width: 326, height: 210 },
  { key: 'm', width: 540, height: 250 },
  { key: 'w', width: 860, height: 300 },
] as const;

/** Evenly spaced round numbers that cover the range. */
export function ticks(min: number, max: number, count = 4): number[] {
  const raw = (max - min || 1) / count, power = 10 ** Math.floor(Math.log10(raw));
  const step = [1, 2, 2.5, 5, 10].map((m) => m * power).find((s) => s >= raw * 0.999)!;
  const out: number[] = [];
  for (let i = Math.ceil(min / step - 1e-9); i * step <= max + step * 1e-6; i++) out.push(+(i * step).toPrecision(12));
  return out;
}

/** The values a chart writes out. A long line or a long row of columns names only a few. */
function printed(chart: Chart): number[] {
  const each = chart.series.map((s) => s.points);
  if (chart.kind === 'lines' || chart.kind === 'multiples') return each.flatMap((ps) => ps.filter((p, i) => i === 0 || i === ps.length - 1 || p.highlight).map((p) => p.value));
  if (chart.kind === 'columns' && each[0].length > 14) {
    const ps = each[0], all = ps.map((p) => p.value);
    return [...ps.filter((p, i) => i === 0 || i === ps.length - 1 || p.highlight || p.partial).map((p) => p.value), Math.max(...all), Math.min(...all)];
  }
  if (chart.kind === 'dots' || chart.kind === 'scatter' || chart.kind === 'map') return [...each.flat().filter((p) => p.highlight || p.second || p.named).map((p) => p.value), ...(chart.ref ? [chart.ref.value] : [])];
  return each.flat().map((p) => p.value);
}

const chosen = new WeakMap<Chart, number | undefined>();
/** How many decimals every label on this chart gets. Chosen once, from the values it writes out: enough
    that none reads as zero and that no two different ones read the same. Undefined leaves it to the unit. */
export function digits(chart: Chart): number | undefined {
  if (!chosen.has(chart)) chosen.set(chart, choose(chart));
  return chosen.get(chart);
}
function choose(chart: Chart): number | undefined {
  if (chart.unit !== 'percent' && chart.unit !== 'count') return undefined;
  const none = chart.unit === 'percent' ? 0 : undefined, values = printed(chart).map(Math.abs).filter((v) => v > 1e-9);
  if (values.every((v) => Math.abs(v - Math.round(v)) < 1e-6)) return none;
  const most = Math.max(...values), least = Math.min(...values);
  if (least < 0.095 && most < 2) return 2;
  /* Rates such as 16.4 for every 1,000 people. */
  if (chart.unit === 'count') return most < 100 ? 1 : none;
  const alike = values.some((a, i) => values.slice(i + 1).some((b) => Math.round(a) === Math.round(b) && Math.abs(a - b) > most * 0.02));
  return least < 1.95 || alike ? 1 : none;
}

/** Amounts small enough to write out in full stay that way unless every one is over $100,000. */
export const inThousands = (values: number[]) => values.length > 0 && values.every((v) => Math.abs(v) >= 99_950);
const large = new WeakMap<Chart, boolean>();
export function label(chart: Chart, value: number, places = digits(chart)): string {
  if (!large.has(chart)) large.set(chart, chart.unit === 'usd' && inThousands(printed(chart).filter((v) => v)));
  return short(value, chart.unit, { plus: chart.plus, digits: places, thousands: large.get(chart) }) + (chart.suffix ?? '');
}

export const full = (chart: Chart, value: number) => exact(value, chart.unit, chart.plus) + (chart.suffix ?? per[chart.unit]);

/** Whether a percent sign or another short mark goes on the scale as well as on the values. */
export const scaleSuffix = (chart: Chart) => ((chart.suffix?.length ?? 0) <= 2 ? chart.suffix ?? '' : '');

export const partialWords = (p: Point) => (p.partial ? (p.note ? `Partial: ${p.note}` : 'Partial, not a full period') : '');

/** Period labels under columns and lines. Long labels where they fit, short ones where they do not,
    and every second or third one where even those would touch. The last label always shows. */
export function periodLabels(labels: string[], slotAt: (tierWidth: number) => number): { html: string[]; className: string } {
  const abbreviated = labels.map(shortPeriod), differ = abbreviated.some((a, i) => a !== labels[i]);
  const widest = (texts: string[]) => Math.max(...texts.map((t) => measure(t, 13, false))) + 9;
  const plan = TIERS.map((tier) => {
    const slot = slotAt(tier.width), long = widest(labels) <= slot;
    return { key: tier.key, long, step: long ? 1 : Math.max(1, Math.ceil(widest(abbreviated) / slot)) };
  });
  return {
    className: plan.filter((p) => !p.long && differ).map((p) => `${p.key}-short`).join(' '),
    html: labels.map((text, i) => {
      const hidden = plan.filter((p) => (labels.length - 1 - i) % p.step).map((p) => `${p.key}-x`);
      const inner = differ ? `<span class="long">${esc(text)}</span><span class="abbr">${esc(abbreviated[i])}</span>` : esc(text);
      return `<span class="${cls('lb', ...hidden)}">${inner}</span>`;
    }),
  };
}
