/* Number and date words. Safe in the browser.
   words() gives the same strings as display() in engine/answers.py, and
   scripts/check-data.mjs compares the two for every figure in the answers.
   Use a ready-made display string when the data has one. */

export type Unit = 'usd' | 'usd_price' | 'usd_per_person' | 'usd_per_student' | 'usd_per_1000_av' | 'cents' | 'percent' | 'count' | 'times' | 'index';

/** Units with no sign of their own. */
const BARE = new Set<Unit>(['count', 'times', 'index']);
const MINUS = '\u2212';

/* Python rounds exact ties to even. JavaScript rounds them up. */
function fixed(value: number, digits: number): string {
  const power = 10 ** digits, scaled = value * power;
  const rounded = Math.abs(scaled % 1) === 0.5 && scaled / power === value ? (2 * Math.round(scaled / 2)) / power : value;
  const [whole, part] = rounded.toFixed(digits).split('.');
  const grouped = whole.replace(/\B(?=(\d{3})+(?!\d))/g, ',');
  return part ? `${grouped}.${part}` : grouped;
}

/** A property tax rate for each $100: "52 cents", "$3.78". `printed` in engine/build.py says it the same way. */
export const rated = (v: number) => (Math.round(100 * v) >= 100 ? `$${v.toFixed(2)}` : `${Number((100 * v).toFixed(100 * v >= 10 ? 0 : 1))} cents`.replace(/^1 cents$/, '1 cent'));

/* A change that rounds to nothing has no direction. */
const signed = (value: number, text: string, plus = false) => (!/[1-9]/.test(text) ? '' : value < 0 ? MINUS : plus && value > 0 ? '+' : '') + text;

/* A price keeps cents, including the zero in $0.10. A fraction of a cent mustn't become zero. */
const cents = new Intl.NumberFormat('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 10 });
export const price = (v: number) => '$' + (v > 0 && v < 1e-10 ? String(v) : cents.format(v));

/** As a reader would say it: "$6.0 billion", "$2,784", "56%". */
export function words(value: number, unit: Unit = 'usd', plus = false): string {
  const v = Math.abs(value);
  const text = () => {
    if (unit === 'percent') return fixed(v, v < 2 ? 1 : 0) + '%';
    if (unit === 'times') return fixed(v, 1) + ' times';
    if (unit === 'count') return fixed(v, 0);
    if (unit === 'index') return fixed(v, 1);
    if (unit === 'usd_price') return price(v);
    if (unit === 'usd_per_1000_av') return '$' + fixed(v, 2);
    if (unit === 'cents') return fixed(v, v < 10 && v % 1 ? 1 : 0) + '¢';
    if (unit === 'usd' && v >= 999_500_000) return `$${fixed(v / 1e9, 1)} billion`;
    if (unit === 'usd' && v >= 1e6) return `$${fixed(v / 1e6, v < 9_950_000 ? 1 : 0)} million`;
    return '$' + fixed(v, 0);
  };
  return signed(value, text(), plus);
}

/** For chart labels: "$6.0B", "$278M", "$2,784". With `thousands`, "$957K". A chart asks for that only when
    all its amounts are that large, so "$99,089" and "$102K" never meet. */
export function short(value: number, unit: Unit = 'usd', { plus = false, digits, thousands = false }: { plus?: boolean; digits?: number; thousands?: boolean } = {}): string {
  if (unit === 'percent' && digits !== undefined) return signed(value, fixed(Math.abs(value), digits) + '%', plus);
  if (unit === 'count' && digits !== undefined) return signed(value, fixed(Math.abs(value), digits), plus);
  const v = Math.abs(value);
  // Statewide totals still fit on a chart. The tooltip keeps the full amount.
  if (unit === 'usd_price' && v >= 1e6) unit = 'usd';
  if (thousands && unit === 'usd' && v < 999_500) return signed(value, `$${fixed(v / 1000, 0)}K`, plus);
  return words(value, unit, plus).replace(' billion', 'B').replace(' million', 'M');
}

/** Every digit, for tables and tooltips: "$5,973,439,377". */
export function exact(value: number, unit: Unit = 'usd', plus = false): string {
  const v = Math.abs(value);
  if (unit === 'percent') return signed(value, fixed(v, 1) + '%', plus);
  if (unit === 'count' && v % 1) return signed(value, fixed(v, 1), plus);
  if (unit === 'usd') return signed(value, '$' + fixed(v, 0), plus);
  return words(value, unit, plus);
}

/** Round numbers on an axis: "$1.5B", "$20,000", "10%", "0.5". A step under 1 keeps its decimals. */
export function tick(value: number, unit: Unit = 'usd', plus = false): string {
  if (value === 0) return unit === 'percent' ? '0%' : BARE.has(unit) ? '0' : unit === 'cents' ? '0¢' : '$0';
  const v = Math.abs(value), trim = (n: number) => String(Math.round(n * 100) / 100);
  if (unit === 'percent') return signed(value, trim(v) + '%', plus);
  if (unit !== 'cents' && v < 1000 && v % 1) return signed(value, BARE.has(unit) ? trim(v) : '$' + fixed(v, 2), plus);
  if (unit === 'usd_price' && v >= 1e6) unit = 'usd';
  if (unit === 'usd' && v >= 1e9) return signed(value, `$${trim(v / 1e9)}B`, plus);
  if (unit === 'usd' && v >= 1e6) return signed(value, `$${trim(v / 1e6)}M`, plus);
  return words(value, unit, plus);
}

/** What a value in this unit is counted against. */
export const per: Record<Unit, string> = {
  usd: '', usd_price: '', usd_per_person: ' per resident', usd_per_student: ' per student', usd_per_1000_av: ' per $1,000 of taxable value', cents: '', percent: '', count: '', times: '', index: '',
};

const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];

/** "2026-11" becomes "November 2026". "2026-12-23" becomes "December 23, 2026". A school year such as
    "2025-26" and a fiscal year such as "FY2027" are already words. */
export function dateWords(date: string): string {
  const [year, month, day] = date.split('-').map(Number);
  if (!year || !MONTHS[month - 1]) return date;
  return day ? `${MONTHS[month - 1]} ${day}, ${year}` : `${MONTHS[month - 1]} ${year}`;
}

/** A period on a narrow axis: "FY2014" becomes "’14", "2019-20" becomes "’19-20", "June 2028" becomes "’28". */
export function shortPeriod(label: string): string {
  return label.replace(/^(?:FY|[A-Z][a-z]+ )?(?:20|19)(\d\d)/, '\u2019$1');
}

/** Years such as 2025-26 and amounts such as $6.0 billion, which must not break across two lines.
    src/middleware.ts keeps them together on every page. Scripts use wordsIn() in src/scripts/dom.ts. */
export const TOGETHER = /(?<![\d-])\d{4}-\d{2}(?![\d-])|\$[\d.,]*\d (?:billion|million)\b/g;

/** "Seattle, Tacoma and Spokane" */
export function list(items: string[]): string {
  return items.length < 2 ? items.join('') : `${items.slice(0, -1).join(', ')} and ${items.at(-1)}`;
}

/** Whole sentences. "K-12" and "U.S." do not end one. */
export function sentences(text: string): string[] {
  return text.split(/(?<=[a-z0-9%}\])"][.?!]"?)(?<!\b(?:St|Ste|Mt|Ft|Dr|Jr|Sr|No|Mr|Ms|Mrs)\.)\s+(?=[A-Z{"$])/);
}
