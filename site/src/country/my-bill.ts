/* Two bills on the table: what of the change is the tax rate, what is the home's taxed value, and what is neither? A bill prints
   the value it taxes, so the first two are plain arithmetic: last year's value at this year's rate, and the rest of the value at this
   year's rate. Whatever is left is everything else: credits, fees, a fire district. It gets a line of its own, because once, without
   the value, a fire district came out as "your home's taxed value, up 2.9%".

   Everything here happens on the reader's screen. This file and scripts/my-bill.ts may never send, store or link a number that
   somebody typed. site/scripts/check-bills.mjs and mcp/test/my-bill.test.mjs fail when they do. */
import { esc } from './words.ts';

/** What the page knows before anybody types. */
export interface Mine {
  name: string;
  /** The bill years of what we know: "2025", "2026". Without them the boxes say last year and this year. */
  was?: string; now?: string;
  /** Both whole tax rates in dollars for each $100, where the state prints one for everybody. Without them the boxes ask. */
  printed?: [number, number];
  /** The rates that make up the printed one: who, last year, this year. */
  who?: [string, number, number][];
  /** How much more all taxed values in town are together: 0.05. */
  town?: number;
  /** Indiana prints the tax before credits on a line of its own, so nobody has to type a rate. */
  lines?: { value: string; tax: string; paid: string };
  /** What else can stand in the total here: "a fire district". */
  also?: string;
}
/** For last year and this year: the taxed value, the rate or the tax before credits, and what is paid in all. */
export interface Typed { valueWas: number; valueNow: number; rateWas?: number; rateNow?: number; taxWas?: number; taxNow?: number; paidWas: number; paidNow: number }
export interface Part { what: 'rate' | 'value' | 'rest'; dollars: number; /** 0.07 for 7% more. The rest has none. */ change?: number }
export type Split =
  | { ok: true; total: number; parts: Part[]; /** How much more each body gets, as somebody finds it on the two bills. */ who: [string, number][] }
  | { ok: false; why: 'empty' | 'half' | 'fit' | 'order' };

const good = (n: number | undefined): n is number => n !== undefined && Number.isFinite(n) && n > 0 && n < 1e9;

/** "$6,929.40", "6929.4" or "6 929,40"? Only what can't be misread. Nothing for the rest. */
export function amount(text: string): number | undefined {
  const t = text.replace(/[\s$%¢]/g, '');
  return /^(?:\d{1,3}(?:,\d{3})+|\d+)?(?:\.\d+)?$/.test(t) && /\d/.test(t) ? Number(t.replaceAll(',', '')) : undefined;
}

/** The parts are whole dollars and add up to the change of the whole bill exactly. */
export function split(m: Mine, t: Typed): Split {
  const asked = m.printed ? [] : m.lines ? [t.taxWas, t.taxNow] : [t.rateWas, t.rateNow];
  if (![t.valueWas, t.valueNow, t.paidWas, t.paidNow, ...asked].every(good)) return { ok: false, why: 'empty' };
  /* A bill may print its rate for each $100 or for each $1,000, and in percent. Value times rate comes close to the total in only one. */
  const tax = (per: number): [number, number] => (m.printed ? [t.valueWas * m.printed[0] / 100, t.valueNow * m.printed[1] / 100] : m.lines ? [t.taxWas!, t.taxNow!] : [t.valueWas * t.rateWas! / per, t.valueNow * t.rateNow! / per]);
  /* Indiana's lines stand under each other in one table, and its cap can take off more than half. */
  const near = (a: number, b: number) => Boolean(m.lines) || (a / b > 0.62 && a / b < 1.6), fits = [100, 1000].map(tax).find(([a, b]) => near(a, t.paidWas) && near(b, t.paidNow));
  if (!fits) {
    /* A payment for half a year, or one of four, is the mistake that is made most. */
    const parts = (a: number, b: number) => [2, 4].some((n) => Math.abs(a / b / n - 1) < 0.12), some = [100, 1000].map(tax).some(([a, b]) => parts(a, t.paidWas) || parts(b, t.paidNow));
    return { ok: false, why: some ? 'half' : 'fit' };
  }
  const [was, now] = fits;
  if (m.lines && (t.paidWas > was + 1 || t.paidNow > now + 1)) return { ok: false, why: 'order' };
  const grew = t.valueNow / t.valueWas, rate = now / was / grew, total = Math.round(t.paidNow - t.paidWas), all = Math.round(now - was);
  let rest = total - all;
  /* A dollar or two is rounding, on the bills or here. */
  const small = Math.abs(rest) <= 2, byRate = Math.round(was * (rate - 1)), byValue = all - byRate + (small ? rest : 0);
  if (small) rest = 0;
  const parts: Part[] = [{ what: 'rate', dollars: byRate, change: rate - 1 }, { what: 'value', dollars: byValue, change: grew - 1 }];
  if (rest) parts.push({ what: 'rest', dollars: rest });
  return { ok: true, total, parts, who: (m.who ?? []).map(([name, a, b]) => [name, Math.round((t.valueNow * b - t.valueWas * a) / 100)]) };
}

const dollars = (n: number) => `$${Math.abs(n).toLocaleString('en-US')}`, signed = (n: number) => `${n < 0 ? '−' : n > 0 ? '+' : ''}${dollars(n)}`;
const percent = (n: number) => { const p = Math.abs(n) * 100; return `${p < 9.95 ? String(Math.round(p * 10) / 10) : Math.round(p)}%`; };
const way = (n: number) => (Math.abs(n) < 0.0005 ? 'the same' : `${n > 0 ? 'up' : 'down'} ${percent(n)}`);

/** The home beside all of the town, with both numbers. Under 1% a town stayed about the same, and half a point apart is no difference. */
function beside(name: string, mine: number, town: number): string {
  const yours = Math.abs(mine) < 0.0005 ? 'stayed the same' : `went ${mine > 0 ? 'up' : 'down'} ${percent(mine)}`, whole = `${Math.round(Math.abs(town) * 100)}%`, same = mine > 0 === town > 0 && Math.abs(mine) >= 0.0005;
  const went = Math.abs(town) < 0.01 ? 'stayed about the same' : same && Math.abs(mine - town) < 0.005 ? `went ${town > 0 ? 'up' : 'down'} about as much` : `went ${town > 0 ? 'up' : 'down'}${same ? ` ${Math.abs(town) > Math.abs(mine) ? 'more' : 'less'}:` : ''} ${whole}`;
  return `Your home’s value ${yours}. ${name} as a whole ${went}, new homes included.`;
}
/** The words under the boxes. Every number in it is worked out here, from what stands in the boxes. */
export function told(m: Mine, t: Typed): string {
  const s = split(m, t);
  if (!s.ok) return `<p>${{
    empty: 'Type every number as it stands on the bill, such as 6,929.40.',
    half: 'One of the totals looks like a payment for half a year or for a quarter. Type the total for the whole year.',
    fit: 'Value times rate should come close to the total, and here it doesn’t. Are they from the same bill? Take the value that the rate is charged on, and the total of all rates. If it also prints an “effective rate”, try that one.',
    order: 'What you pay can’t be more than the tax before credits. Are the two lines the right way round?',
  }[s.why]}</p>`;
  const less = s.parts.some((p) => p.what === 'rest' && p.dollars < 0), extra = m.lines ? `${less ? 'more' : 'less'} taken off by credits, lines 4a to 4g` : `something else on the bill: ${m.also ?? 'another tax'}, a fee or a credit`;
  const rows = s.parts.map((p) => `<tr><td>${signed(p.dollars)}</td><th scope="row">${p.what === 'rate' ? `the tax rate, ${Math.abs(p.change!) < 0.005 ? 'about the same' : way(p.change!)}` : p.what === 'value' ? `your home’s taxable value, ${way(p.change!)}` : esc(extra)}</th></tr>`).join('');
  const town = m.town;
  return `<p class="bills-say">${s.total === 0 ? 'Your bill stayed the same.' : `Your bill ${s.total > 0 ? 'rose' : 'fell'} ${dollars(s.total)}.`}</p><table class="bills-parts"><tbody>${rows}</tbody></table>${s.who.length > 1 ? `<p>${esc(`Who gets it: ${s.who.map(([name, d]) => `${name} ${signed(d)}`).join(', ')}.`)}</p>` : ''}${town === undefined ? '' : `<p>${esc(beside(m.name, s.parts[1].change!, town))}</p>`}`;
}

/** The closed line and what is behind it. No form and no names, so that no browser can send it or keep it, with a script or without. */
export function mineHtml(m: Mine): string {
  const [was, now] = m.was && m.now ? [m.was, m.now].map((y) => (m.lines ? `Pay ${y}` : y)) : ['Last year', 'This year'];
  const box = (is: keyof Typed, says: string) => `<input data-is="${is}" type="text" inputmode="decimal" autocomplete="off" autocorrect="off" autocapitalize="off" spellcheck="false" maxlength="14" aria-label="${esc(says)}">`;
  const row = (says: string, a: keyof Typed, b: keyof Typed) => `<span>${esc(says)}</span>${box(a, `${says}, ${was}`)}${box(b, `${says}, ${now}`)}`;
  const rows = [row(m.lines?.value ?? 'Taxable value', 'valueWas', 'valueNow'), m.printed ? '' : m.lines ? row(m.lines.tax, 'taxWas', 'taxNow') : row('Total tax rate', 'rateWas', 'rateNow'), row(m.lines?.paid ?? 'Total bill for the year', 'paidWas', 'paidNow')].join('');
  const hint = m.lines ? 'Table 1 on this year’s bill has both years.' : `“Taxable value” is what the rate is charged on. Take the same lines from both bills, as they are printed.`;
  return `<details class="bills" data-mine="${esc(JSON.stringify(m))}"><summary>Have ${m.lines ? 'this year’s bill' : 'last year’s bill and this year’s'}? <b>See what changed.</b></summary><div class="bills-in"><p>${esc(hint)}</p><div class="bills-grid"><span></span><b>${esc(was)}</b><b>${esc(now)}</b>${rows}</div><p class="bills-safe">What you type stays on your screen. Nothing is sent or kept.</p><button type="button" class="btn" data-mine-go>See what changed</button><div class="bills-out" role="status"></div></div></details>`;
}
