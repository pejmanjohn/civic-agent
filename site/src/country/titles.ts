/* The page of a state shows one rule of its tax law by its title and its first sentence (view.ts), and "The cut for your own home grows to
   15.38%" doesn't say off what. The title is in the record, which only new data can change. Until then these stand in its place, on that
   page and in the answers (mcp/src/short-rules.ts, which checks every amount against the record). `was` is the title of the record: with
   another one it is new data, and nothing is replaced. */
export const RETITLED: Record<string, { was: string; say: string }> = {
  'in coming-over-65': { was: 'The deductions change again for bills in 2028', say: 'For bills in 2028, $30,000 of the assessed value of the home you live in isn’t taxed, and 52% of the rest' },
  'ia coming-yearly-rise': { was: 'The most you can take off will follow inflation', say: 'How much of your home’s taxable value isn’t taxed will follow inflation' },
  'ky coming-own-home': { was: 'The exemption rises to $52,500', say: 'At 65, $52,500 of your home’s value isn’t taxed from 2027' },
  'me coming-own-home': { was: 'One exemption replaces three from April 2027', say: 'From April 2027 one exemption off your home’s value replaces three' },
  'oh coming-over-65': { was: 'The cut for your own home grows to 15.38%', say: 'More comes off a part of the bill for the home you live in' },
  'ut coming-value-taxed': { was: 'From 2027 a new owner has to ask for the 45 percent off', say: 'From 2027 a new owner has to ask the county for the 45% off the home’s value' },
};
/** The title of a rule as it may stand by itself. */
export const retitled = (source: string, title: string): string =>
  Object.entries(RETITLED).find(([key, t]) => source === `${key.slice(0, 2)}/taxes-rules` && t.was === title)?.[1].say ?? title;

/** What a state's own total has in it, in the words of its file. "Total spending" on the page of a town stood beside another total, and
    nobody could see why the two differ. */
export const LABELS: Record<string, [was: RegExp, say: string]> = {
  'wa/spending-cities-and-counties': [/^Total spending(?=, )/, 'Total spending, with any utilities'],
  'wi/spending': [/^Money spent(?=, )/, 'Money spent, without utilities'],
  'mn/spending-cities': [/^Money spent(?=, counted )/, 'Money spent, without utilities'],
  'mi/spending': [/^All spending reported(?=, )/, 'All spending reported, with money moved between accounts'],
  'ri/spending': [/^Spending by the city or town(?=, )/, 'Spending by the city or town, with schools and debt payments'],
};
/** The years that a file has only early reports for. places/<source>/source.json says so. */
export const EARLY: Record<string, string> = { 'wa/spending-cities-and-counties': '2025' };
/** The name of a number as it stands by itself on the page of a place. A special district has no utilities apart from what it does. */
export function labelled(source: string, label: string, kind: string): string {
  const [was, say] = LABELS[source] ?? [], early = EARLY[source];
  const name = was && kind !== 'district' ? label.replace(was, say!) : label;
  return early && label.startsWith('Total spending') && label.endsWith(early) ? `${name}, by an early report` : name;
}
