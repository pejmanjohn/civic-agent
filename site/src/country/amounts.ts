/* Amounts in words, rounded the way engine/facts.py does, so that a page and an answer print the same. */

/** Making one takes longer than using it a hundred times. */
const formats = new Map<number, Intl.NumberFormat>();
/** A half goes to the even number. */
export function fixed(n: number, digits = 0): string {
  // Only x.5, and x.25 or x.75 for tenths, are halves that a computer holds exactly.
  const rest = Math.abs(n % 1);
  const half = digits ? digits === 1 && (rest === 0.25 || rest === 0.75) : rest === 0.5;
  const size = 10 ** digits;
  const even = half ? (2 * Math.round((n * size) / 2)) / size : +n.toFixed(digits);
  const format = formats.get(digits) ?? new Intl.NumberFormat('en-US', { minimumFractionDigits: digits, maximumFractionDigits: digits });
  formats.set(digits, format);
  return format.format(even);
}
/** $4.4 million, $387 */
export function money(value: number): string {
  const n = Math.abs(value);
  for (const [size, word] of [[1e12, 'trillion'], [1e9, 'billion'], [1e6, 'million']] as const)
    if (n >= size * 0.9995) return `$${n / size >= 99.5 ? fixed(n / size) : fixed(n / size, 1).replace(/\.0$/, '')} ${word}`;
  return '$' + (n < 10_000 ? fixed(n) : fixed(Math.round(n / 1000) * 1000));
}
export const percent = (n: number): string => (n < 10 && +fixed(n, 1) % 1 ? fixed(n, 1) : fixed(n)) + '%';
/** Dollars for one: $387, and $4.20. */
export const usd = (n: number): string => '$' + (n >= 10 ? fixed(n) : fixed(n, 2));
