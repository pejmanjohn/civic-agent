/* A bill typed in beside a slip. It is divided on the screen it was typed on, and sent nowhere. Load it on a page that
   has a slip: <script> import '../../scripts/slip.ts' </script> */
/* ---------- your own bill on the slip ---------- */
document.querySelectorAll<HTMLFormElement>('.slip-mine').forEach((form) => {
  const paper = form.closest('.slip-in')?.querySelector('.slip'), cells = [...(paper?.querySelectorAll<HTMLElement>('li .amount') ?? [])], total = paper?.querySelector<HTMLElement>('.slip-total .amount'), each = paper?.querySelector<HTMLElement>('.slip-total small'), small = paper?.querySelector<HTMLElement>('.slip-small'), input = form.querySelector('input')!;
  if (!total || !each || !small || !cells.length) return;
  const was = [...cells, total, each, small].map((e) => e.textContent ?? ''), parts = cells.map((c) => Number((c.textContent ?? '').replace(/[$,]/g, ''))), whole = parts.reduce((a, b) => a + b, 0);
  form.hidden = false;
  /* On a phone the slip is out of sight while somebody types, so the answer stands under the box too. */
  const says = form.querySelector('p'), quiet = says?.textContent ?? '', hall = cells.findIndex((c) => c.closest('.hall'));
  form.addEventListener('submit', (e) => { e.preventDefault(); input.blur(); });
  input.addEventListener('input', () => {
    const mine = Math.round(Number(input.value.replace(/[$,\s]/g, '')));
    if (!(mine >= 10 && mine < 1e6)) { [...cells, total, each, small].forEach((e, i) => { e.textContent = was[i]; }); paper!.classList.remove('mine'); if (says) says.textContent = quiet; return; }
    /* The dollars left over go to the lines that lost the most to rounding, so the lines add up to the bill. */
    const exact = parts.map((p) => (p / whole) * mine), out = exact.map(Math.floor);
    exact.map((x, i) => [x - out[i], i]).sort((a, b) => b[0] - a[0]).slice(0, mine - out.reduce((a, b) => a + b, 0)).forEach(([, i]) => out[i]++);
    cells.forEach((c, i) => { c.textContent = `$${out[i].toLocaleString('en-US')}`; });
    if (says && hall >= 0) says.textContent = `City hall gets $${out[hall].toLocaleString('en-US')} of it, if it splits like the average bill. ${quiet}`;
    total.textContent = `$${mine.toLocaleString('en-US')}`; each.textContent = 'your bill, if it splits like the average one'; small.textContent = 'Discounts and where in town you live change how it splits. The number stays on your screen.'; paper!.classList.add('mine');
  });
});
export {};
