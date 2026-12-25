/* Two bills, worked out on the screen they were typed on. One listener for all of them, because an answer can come after the
   page is there. Nothing in here may send, store or link what somebody typed: site/scripts/check-bills.mjs looks. */
import { amount, told, type Mine, type Typed } from '../country/my-bill.ts';

function work(box: HTMLElement) {
  const typed: Partial<Record<keyof Typed, number>> = {};
  for (const input of box.querySelectorAll<HTMLInputElement>('input[data-is]')) typed[input.dataset.is as keyof Typed] = amount(input.value);
  box.querySelector('.bills-out')!.innerHTML = told(JSON.parse(box.dataset.mine!) as Mine, { valueWas: NaN, valueNow: NaN, paidWas: NaN, paidNow: NaN, ...typed });
}
document.addEventListener('click', (e) => { const box = (e.target as Element).closest?.('[data-mine-go]')?.closest<HTMLElement>('.bills'); if (box) work(box); });
document.addEventListener('keydown', (e) => { const box = e.key === 'Enter' && (e.target as Element).closest?.<HTMLElement>('.bills-grid input')?.closest<HTMLElement>('.bills'); if (box) { e.preventDefault(); work(box); } });
