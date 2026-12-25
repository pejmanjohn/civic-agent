/* The form for an address. The page works without this. */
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
