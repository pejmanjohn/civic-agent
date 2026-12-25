/* What a council does next, as somebody would say it today: "Tuesday at 9 am". A meeting that is over goes away. */
import { thisWeek, todayIn, weekHtml, type Facts } from '../country/council-words.ts';

const f = JSON.parse(document.querySelector('[data-council]')!.textContent!) as Facts, box = document.querySelector<HTMLElement>('[data-week]')!, w = thisWeek(f, todayIn(f.zone));
if (w) box.innerHTML = weekHtml(w);
else box.closest('section')!.remove();
/* On Apple's phones and computers the calendar keeps itself up to date. */
const live = box.querySelector<HTMLAnchorElement>('[data-live]');
if (live && /iPhone|iPad|Macintosh/.test(navigator.userAgent)) live.href = live.dataset.live!;
