/* The five moments follow the scroll, up and down. Each picture is finished before its place on the screen is past the
   middle, so somebody who scrolls fast still sees it done. */
const thread = document.querySelector<HTMLElement>('#thread')!, moments = [...thread.querySelectorAll<HTMLElement>('.moment')], typed = document.querySelector('#typed')!, copied = document.querySelector('#copied')!, paper = document.querySelector<HTMLElement>('#paper')!;
const line = typed.textContent!, clamp = (v: number) => Math.min(1, Math.max(0, v)), calm = matchMedia('(prefers-reduced-motion: reduce)');
let waiting = false, near = false;

function draw() {
  waiting = false;
  const tall = innerHeight, still = calm.matches;
  moments.forEach((m, i) => {
    const r = m.querySelector('.mpic')!.getBoundingClientRect(), p = still ? 1 : clamp((tall * 0.92 - r.top) / Math.min(tall * 0.62, r.height * 0.7 + tall * 0.22));
    m.style.setProperty('--p', p.toFixed(3));
    if (i === 0) typed.textContent = line.slice(0, Math.round(line.length * Math.min(1, p * 1.15)));
    if (i === 2) copied.textContent = String(Math.round(151 * Math.min(1, p * 1.2)));
  });
  const r = thread.getBoundingClientRect();
  thread.style.setProperty('--run', still ? '1' : clamp((tall * 0.62 - r.top) / r.height).toFixed(4));
}
const soon = () => { if (near && !waiting) { waiting = true; requestAnimationFrame(draw); } };
new IntersectionObserver(([e]) => { near = e.isIntersecting; soon(); }, { rootMargin: '30% 0px' }).observe(thread);
addEventListener('scroll', soon, { passive: true });
addEventListener('resize', soon);
calm.addEventListener('change', soon);

/* The light over the page follows a pointer or a finger, and goes back to the airport when it leaves. */
const hold = (e: PointerEvent) => {
  const r = paper.getBoundingClientRect();
  paper.style.setProperty('--lx', `${(((e.clientX - r.left) / r.width) * 100).toFixed(1)}%`);
  paper.style.setProperty('--ly', `${(((e.clientY - r.top) / r.height) * 100).toFixed(1)}%`);
  paper.classList.add('held');
};
paper.addEventListener('pointermove', hold);
paper.addEventListener('pointerdown', hold);
for (const over of ['pointerleave', 'pointercancel'] as const) paper.addEventListener(over, () => paper.classList.remove('held'));
