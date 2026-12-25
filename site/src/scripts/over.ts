/* The form for an address, and the button that passes the list on. Both pages work without this. */
/** For the question boxes: opens the list for an address. In the body of a form, so it is in nobody's history. */
export function hand(address: string) {
  const form = Object.assign(document.createElement('form'), { method: 'post', action: '/address', hidden: true });
  form.append(Object.assign(document.createElement('input'), { name: 'address', value: address }));
  document.body.append(form);
  form.submit();
}
document.querySelectorAll<HTMLFormElement>('form[action="/address"]').forEach((form) => {
  form.addEventListener('submit', (e) => { const button = (e.submitter ?? form.querySelector('button')) as HTMLButtonElement | null; if (button && !button.value) button.textContent = 'Looking it up'; form.classList.add('busy'); });
});
/* Back from the list, the browser shows the page as it was left. */
addEventListener('pageshow', () => document.querySelectorAll('form.busy').forEach((f) => { f.classList.remove('busy'); const b = f.querySelector<HTMLButtonElement>('button:not([value])'); if (b) b.textContent = 'Look it up'; }));

document.querySelectorAll<HTMLButtonElement>('[data-pass]').forEach((button) => {
  const words = button.querySelector('[data-words]')!, was = words.textContent;
  button.addEventListener('click', async () => {
    const url = new URL(button.dataset.pass!, location.origin).href;
    try {
      if (navigator.share && matchMedia('(pointer: coarse)').matches) { await navigator.share({ title: button.dataset.title, url }); return; }
      await navigator.clipboard.writeText(url);
      words.textContent = 'Link copied';
    } catch (error) { if ((error as Error).name === 'AbortError') return; words.textContent = 'Not copied'; }
    setTimeout(() => { words.textContent = was; }, 2200);
  });
});
