/** Whole cents of a dollar, or percents of a whole, that add up to 100. The part at `first` is rounded by itself, because people quote it and other answers tell it alone. The rest take
    up the slack, the one that lost the most first. It is the rule of `cents` in engine/receipts.py, and mcp/test/cents.json holds both to the same cases. */
export function cents(amounts: number[], first?: number): number[] {
  const whole = amounts.reduce((n, a) => n + a, 0);
  const exact = amounts.map((a) => (100 * a) / whole);
  const out = exact.map(Math.floor);
  if (first !== undefined) out[first] = Math.floor(exact[first] + 0.5);
  const lost = (i: number) => exact[i] - out[i];
  const rest = amounts.map((_, i) => i).filter((i) => i !== first).sort((a, b) => lost(b) - lost(a));
  const left = 100 - out.reduce((n, c) => n + c, 0);
  for (const i of [...rest, ...rest].slice(0, Math.max(0, left))) out[i]++;
  if (left < 0) out[rest.reduce((a, b) => (out[b] > out[a] ? b : a))] += left;
  return out;
}
/** Who paid for the schools, out of a dollar. The state's part is the one that lists and comparisons tell alone. */
export const schoolCents = (paid: { state: number; local: number; federal: number }) => {
  const [state, local, federal] = cents([paid.state, paid.local, paid.federal], 0);
  return { state, local, federal };
};
/** Whether most of the local part is property tax, by the same Census Bureau file. In Alabama and Louisiana it often isn't. A town that runs its schools has the tax of the whole town
    there, which says nothing about them. */
export const mostlyPropertyTax = (tax: number | undefined, local: number) => tax !== undefined && tax > local / 2 && tax <= local * 1.02;
